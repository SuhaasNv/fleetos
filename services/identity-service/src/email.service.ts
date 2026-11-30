import { Inject, Injectable } from '@nestjs/common';
import { getCorrelationId, logger } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import { CONFIG, type Config } from './config';

export type EmailTemplate =
  | 'verify-email'
  | 'password-reset'
  | 'password-changed'
  | 'refresh-token-reuse'
  | 'sign-in-blocked';
export type InvitationTemplate = 'operator-invitation' | 'staff-invitation';
type Recipient = { recipientUserId: string } | { recipientEmail: string };

/**
 * Asks the notification service to send an email (Sprint 3 contract). Fire and forget: a failed
 * email is logged and never fails the user's request; the user can ask for a new link.
 */
@Injectable()
export class EmailService {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  send(
    template: EmailTemplate,
    recipientUserId: string,
    data: Record<string, string> = {},
  ): void {
    void this.post(template, { recipientUserId }, data);
  }

  /** The invitee has no account yet: the address goes in the request (used once, never stored or logged). */
  sendInvitation(
    template: InvitationTemplate,
    recipientEmail: string,
    data: Record<string, string>,
  ): void {
    void this.post(template, { recipientEmail }, data);
  }

  linkTo(path: string, token: string): string {
    return `${this.config.WEB_BASE_URL}${path}?token=${token}`;
  }

  private async post(
    template: EmailTemplate | InvitationTemplate,
    recipient: Recipient,
    data: Record<string, string>,
  ): Promise<void> {
    try {
      const response = await fetch(
        `${this.config.NOTIFICATION_URL}/internal/v1/emails`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-correlation-id': getCorrelationId() ?? '',
          },
          body: JSON.stringify({
            sourceId: uuidv7(),
            template,
            ...recipient,
            data,
          }),
          signal: AbortSignal.timeout(2000),
        },
      );
      if (!response.ok) {
        logger.warn(
          { template, status: response.status },
          'email request rejected',
        );
      }
    } catch (error) {
      logger.warn({ template, err: error }, 'email request failed');
    }
  }
}
