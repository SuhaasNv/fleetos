import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stringify } from 'yaml';
import { z } from 'zod';
import { sendEmailSchema } from '../src/templates';

const problem = {
  description: 'RFC 9457 problem details',
  content: {
    'application/problem+json': {
      schema: { $ref: '#/components/schemas/ProblemDetails' },
    },
  },
};

const doc = {
  openapi: '3.1.0',
  info: {
    title: 'FleetOS Notification Service (internal)',
    version: '0.0.0',
    description:
      'Sprint 3 only: a direct internal call from Identity. Events replace it in Sprint 7. Never routed by the gateway.',
  },
  paths: {
    '/internal/v1/emails': {
      post: {
        summary: 'Queue an email; the same sourceId sends it once',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/SendEmailRequest' },
            },
          },
        },
        responses: {
          '202': { description: 'Accepted (also for a repeated sourceId)' },
          '422': problem,
        },
      },
    },
  },
  components: {
    schemas: {
      SendEmailRequest: z.toJSONSchema(sendEmailSchema, { io: 'input' }),
      ProblemDetails: {
        type: 'object',
        required: [
          'type',
          'title',
          'status',
          'code',
          'correlationId',
          'errors',
        ],
        properties: {
          type: { type: 'string' },
          title: { type: 'string' },
          status: { type: 'integer' },
          code: { type: 'string' },
          detail: { type: 'string' },
          correlationId: { type: 'string' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              required: ['field', 'code', 'message'],
              properties: {
                field: { type: 'string' },
                code: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
};

writeFileSync(join(__dirname, '..', 'openapi.yaml'), stringify(doc));
