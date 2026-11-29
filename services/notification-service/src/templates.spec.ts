import {
  renderEmail,
  sendEmailSchema,
  type SendEmailRequest,
} from './templates';

const ids = {
  sourceId: '0190a000-0000-7000-8000-000000000001',
  recipientUserId: '0190a000-0000-7000-8000-000000000002',
};
const at = new Date('2026-11-29T10:05:30Z');
const link = 'http://localhost:5173/verify-email?token=abc&x=<1>';

function parse(body: unknown): SendEmailRequest {
  return sendEmailSchema.parse(body);
}

describe('renderEmail', () => {
  it('verify-email: button link, 24 hours, HTML escaped, plain text', () => {
    const mail = renderEmail(
      parse({ ...ids, template: 'verify-email', data: { link } }),
      'Ana <b>',
      at,
    );
    expect(mail.subject).toBe('Confirm your email');
    expect(mail.html).toContain('background:#0D2147');
    expect(mail.html).toContain(
      'href="http://localhost:5173/verify-email?token=abc&amp;x=&lt;1&gt;"',
    );
    expect(mail.html).toContain('Hi Ana &lt;b&gt;,');
    expect(mail.html).toContain('24 hours');
    expect(mail.text).toContain(`Confirm your email: ${link}`);
    expect(mail.text).toContain('24 hours');
    expect(mail.text).not.toContain('<html');
  });

  it('password-reset: 30 minutes and the ignore line', () => {
    const mail = renderEmail(
      parse({ ...ids, template: 'password-reset', data: { link } }),
      'Ana',
      at,
    );
    expect(mail.subject).toBe('Reset your password');
    expect(mail.text).toContain('30 minutes');
    expect(mail.text).toContain('If you did not ask, ignore this email.');
    expect(mail.html).toContain('30 minutes');
  });

  it.each(['password-changed', 'refresh-token-reuse'] as const)(
    '%s: states when in UTC, no button',
    (template) => {
      const mail = renderEmail(parse({ ...ids, template }), 'Ana', at);
      expect(mail.text).toContain('2026-11-29 10:05 UTC');
      expect(mail.html).toContain('2026-11-29 10:05 UTC');
      expect(mail.html).not.toContain('<a ');
    },
  );

  it('sign-in-blocked: both times in UTC', () => {
    const mail = renderEmail(
      parse({
        ...ids,
        template: 'sign-in-blocked',
        data: { unblockAt: '2026-11-29T10:20:30Z' },
      }),
      'Ana',
      at,
    );
    expect(mail.text).toContain('2026-11-29 10:05 UTC');
    expect(mail.text).toContain('until 2026-11-29 10:20 UTC');
  });
});

describe('sendEmailSchema', () => {
  it.each([
    ['unknown template', { ...ids, template: 'nope', data: {} }],
    [
      'verify-email without link',
      { ...ids, template: 'verify-email', data: {} },
    ],
    [
      'verify-email with a non-http link',
      {
        ...ids,
        template: 'verify-email',
        data: { link: 'javascript:alert(1)' },
      },
    ],
    ['password-reset without data', { ...ids, template: 'password-reset' }],
    [
      'sign-in-blocked without unblockAt',
      { ...ids, template: 'sign-in-blocked', data: {} },
    ],
    [
      'sign-in-blocked with a bad date',
      { ...ids, template: 'sign-in-blocked', data: { unblockAt: 'tomorrow' } },
    ],
    [
      'password-changed with unexpected data',
      { ...ids, template: 'password-changed', data: { link } },
    ],
    ['bad sourceId', { ...ids, sourceId: 'x', template: 'password-changed' }],
  ])('rejects %s', (_name, body) => {
    expect(sendEmailSchema.safeParse(body).success).toBe(false);
  });

  it('accepts templates without data when data is omitted', () => {
    expect(parse({ ...ids, template: 'password-changed' }).data).toEqual({});
  });
});
