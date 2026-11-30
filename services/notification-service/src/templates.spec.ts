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

const invite = {
  sourceId: ids.sourceId,
  recipientEmail: 'new.person@example.com',
  data: {
    link: 'http://localhost:5174/accept-invitation?token=abc',
    operatorName: 'Lion <City> Rentals',
    role: 'OPERATOR_STAFF',
    expiresAt: '2026-12-02T10:05:30.000Z',
  },
};

describe('invitation emails', () => {
  it('staff-invitation: company, role, 72 hours, expiry, button, plain text', () => {
    const mail = renderEmail(
      parse({ ...invite, template: 'staff-invitation' }),
      null,
      at,
    );
    expect(mail.subject).toBe(
      'You are invited to join Lion <City> Rentals on FleetOS',
    );
    expect(mail.html).toContain('Hello,');
    expect(mail.html).toContain('An admin at Lion &lt;City&gt; Rentals');
    expect(mail.html).toContain('a staff member');
    expect(mail.html).toContain('72 hours, until 2026-12-02 10:05 UTC');
    expect(mail.html).toContain(
      'href="http://localhost:5174/accept-invitation?token=abc"',
    );
    expect(mail.text).toContain(
      'Accept the invitation: http://localhost:5174/accept-invitation?token=abc',
    );
    expect(mail.text).not.toContain('<html');
  });

  it('operator-invitation: sent by the FleetOS team, as an operator admin', () => {
    const mail = renderEmail(
      parse({
        ...invite,
        template: 'operator-invitation',
        data: { ...invite.data, role: 'OPERATOR_ADMIN' },
      }),
      null,
      at,
    );
    expect(mail.text).toContain('The FleetOS team invited you');
    expect(mail.text).toContain('an operator admin');
  });

  it.each([
    [
      'recipientUserId on an invitation',
      {
        ...invite,
        template: 'staff-invitation',
        recipientUserId: ids.recipientUserId,
      },
    ],
    [
      'no recipient at all',
      {
        sourceId: ids.sourceId,
        template: 'staff-invitation',
        data: invite.data,
      },
    ],
    [
      'recipientEmail on verify-email',
      {
        ...ids,
        recipientEmail: 'a@example.com',
        template: 'verify-email',
        data: { link },
      },
    ],
    [
      'recipientEmail instead of recipientUserId on password-changed',
      {
        sourceId: ids.sourceId,
        recipientEmail: 'a@example.com',
        template: 'password-changed',
      },
    ],
    [
      'an invalid address',
      { ...invite, template: 'staff-invitation', recipientEmail: 'nope' },
    ],
    [
      'an unknown role',
      {
        ...invite,
        template: 'staff-invitation',
        data: { ...invite.data, role: 'CUSTOMER' },
      },
    ],
  ])('rejects %s', (_name, body) => {
    expect(sendEmailSchema.safeParse(body).success).toBe(false);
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
