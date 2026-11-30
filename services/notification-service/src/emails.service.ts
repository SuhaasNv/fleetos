import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { getCorrelationId, logger } from '@fleetos/nest-kit';
import { createTransport, type Transporter } from 'nodemailer';
import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';
import { CONFIG, type Config } from './config';
import { PrismaService } from './prisma.service';
import {
  renderEmail,
  TEMPLATE_VERSION,
  type SendEmailRequest,
} from './templates';

const contactSchema = z.object({ email: z.string(), fullName: z.string() });

class ContactLookupError extends Error {}

/** Only a short code is stored or logged: error messages can contain the address. */
function errorCode(err: unknown): string {
  if (err instanceof ContactLookupError) return err.message;
  // Duck-typed: errors raised by Node internals can fail `instanceof Error` under Jest.
  if (typeof err === 'object' && err !== null) {
    if ('code' in err && typeof err.code === 'string') return err.code;
    if ('name' in err && typeof err.name === 'string') return err.name;
  }
  return 'UNKNOWN';
}

@Injectable()
export class EmailsService implements OnApplicationShutdown {
  private readonly inflight = new Set<Promise<void>>();
  private readonly mailer: Transporter;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    this.mailer = createTransport({
      host: config.SMTP_HOST,
      port: config.SMTP_PORT,
      connectionTimeout: 15000,
      socketTimeout: 15000,
    });
  }

  /** Stores the row, then sends in the background. A repeated `sourceId` does nothing. */
  async accept(req: SendEmailRequest): Promise<void> {
    const id = uuidv7();
    const { count } = await this.prisma.notification.createMany({
      data: [
        {
          id,
          recipientUserId:
            'recipientUserId' in req ? req.recipientUserId : null,
          templateKey: req.template,
          templateVersion: TEMPLATE_VERSION,
          sourceEventId: req.sourceId,
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0) return;
    const job: Promise<void> = this.deliver(id, req, new Date()).finally(() =>
      this.inflight.delete(job),
    );
    this.inflight.add(job);
  }

  /** Resolves when every email accepted so far has been sent or has failed. */
  async drain(): Promise<void> {
    await Promise.all(this.inflight);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.drain();
    this.mailer.close();
  }

  private async deliver(
    id: string,
    req: SendEmailRequest,
    at: Date,
  ): Promise<void> {
    try {
      const contact =
        'recipientEmail' in req
          ? { email: req.recipientEmail, fullName: null }
          : await this.contact(req.recipientUserId);
      const mail = renderEmail(req, contact.fullName, at);
      const info = await this.mailer.sendMail({
        from: this.config.MAIL_FROM,
        to: contact.email,
        ...mail,
      });
      await this.prisma.notification.update({
        where: { id },
        data: {
          status: 'SENT',
          attempts: 1,
          providerMessageId: info.messageId,
          sentAt: new Date(),
        },
      });
    } catch (err) {
      const lastError = errorCode(err);
      logger.error(
        { notificationId: id, template: req.template, error: lastError },
        'email failed',
      );
      await this.prisma.notification
        .update({
          where: { id },
          data: { status: 'FAILED', attempts: 1, lastError },
        })
        .catch((e: unknown) =>
          logger.error(
            { notificationId: id, error: errorCode(e) },
            'could not record email failure',
          ),
        );
    }
  }

  private async contact(
    userId: string,
  ): Promise<z.infer<typeof contactSchema>> {
    const correlationId = getCorrelationId();
    const res = await fetch(
      `${this.config.IDENTITY_URL}/internal/v1/users/${userId}/contact`,
      {
        signal: AbortSignal.timeout(2000),
        headers: correlationId ? { 'x-correlation-id': correlationId } : {},
      },
    );
    if (!res.ok) {
      throw new ContactLookupError(`CONTACT_LOOKUP_${res.status}`);
    }
    return contactSchema.parse(await res.json());
  }
}
