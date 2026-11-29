import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ZodValidationPipe } from '@fleetos/nest-kit';
import { EmailsService } from './emails.service';
import { sendEmailSchema, type SendEmailRequest } from './templates';

@Controller('internal/v1/emails')
export class EmailsController {
  constructor(private readonly emails: EmailsService) {}

  @Post()
  @HttpCode(202)
  async send(
    @Body(new ZodValidationPipe(sendEmailSchema)) body: SendEmailRequest,
  ): Promise<void> {
    await this.emails.accept(body);
  }
}
