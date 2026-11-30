import { z } from 'zod';

const none = z.strictObject({});
const link = z.strictObject({ link: z.url({ protocol: /^https?$/ }) });
const blocked = z.strictObject({ unblockAt: z.iso.datetime() });

const base = {
  sourceId: z.uuid(),
  recipientUserId: z.uuid(),
};
// The invitee has no account yet, so invitation emails carry the address itself. It is used once to
// send and never stored or logged. Strict objects make "exactly one of recipientUserId and
// recipientEmail" and "recipientEmail only for invitations" hold by construction.
const invitee = {
  sourceId: z.uuid(),
  recipientEmail: z.email().max(254),
};
const invitation = z.strictObject({
  link: z.url({ protocol: /^https?$/ }),
  operatorName: z.string().min(1).max(200),
  role: z.enum(['OPERATOR_ADMIN', 'OPERATOR_STAFF']),
  expiresAt: z.iso.datetime(),
});

/** The request body: an unknown template or bad `data` fails validation (422). */
export const sendEmailSchema = z.discriminatedUnion('template', [
  z.strictObject({ ...base, template: z.literal('verify-email'), data: link }),
  z.strictObject({
    ...base,
    template: z.literal('password-reset'),
    data: link,
  }),
  z.strictObject({
    ...base,
    template: z.literal('password-changed'),
    data: none.default({}),
  }),
  z.strictObject({
    ...base,
    template: z.literal('refresh-token-reuse'),
    data: none.default({}),
  }),
  z.strictObject({
    ...base,
    template: z.literal('sign-in-blocked'),
    data: blocked,
  }),
  z.strictObject({
    ...invitee,
    template: z.literal('operator-invitation'),
    data: invitation,
  }),
  z.strictObject({
    ...invitee,
    template: z.literal('staff-invitation'),
    data: invitation,
  }),
]);

export type SendEmailRequest = z.infer<typeof sendEmailSchema>;
export type TemplateKey = SendEmailRequest['template'];

/** Bump when a template's wording changes; stored on each notification. */
export const TEMPLATE_VERSION = 1;

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface Content {
  subject: string;
  paragraphs: string[];
  button?: { label: string; link: string };
}

const utc = (d: Date | string): string =>
  `${new Date(d).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

const ROLE_LABEL = {
  OPERATOR_ADMIN: 'an operator admin',
  OPERATOR_STAFF: 'a staff member',
} as const;

function content(req: SendEmailRequest, at: Date): Content {
  switch (req.template) {
    case 'verify-email':
      return {
        subject: 'Confirm your email',
        paragraphs: [
          'Confirm your email address to finish setting up your FleetOS account. The link is valid for 24 hours.',
          'If you did not create a FleetOS account, you can ignore this email.',
        ],
        button: { label: 'Confirm your email', link: req.data.link },
      };
    case 'password-reset':
      return {
        subject: 'Reset your password',
        paragraphs: [
          'We received a request to reset your FleetOS password. The link is valid for 30 minutes.',
          'If you did not ask, ignore this email. Your password will not change.',
        ],
        button: { label: 'Reset your password', link: req.data.link },
      };
    case 'password-changed':
      return {
        subject: 'Your password was changed',
        paragraphs: [
          `Your FleetOS password was changed on ${utc(at)}.`,
          'If this was you, nothing more is needed. If it was not, use "Forgot password" on the sign-in page to set a new password now.',
        ],
      };
    case 'refresh-token-reuse':
      return {
        subject: 'Security alert: sign-in reuse detected',
        paragraphs: [
          `On ${utc(at)} a sign-in token for your FleetOS account was used again after it had already been replaced. This can happen when a token has been copied.`,
          'We ended the sessions that token belonged to. Sign in again to continue. If you do not recognise this, use "Forgot password" on the sign-in page to set a new password.',
        ],
      };
    case 'sign-in-blocked':
      return {
        subject: 'Sign-in blocked on your account',
        paragraphs: [
          `On ${utc(at)} there were too many failed sign-in attempts on your FleetOS account from one network address. Sign-ins from that address are blocked until ${utc(req.data.unblockAt)}.`,
          'If this was you, wait until then and try again. If it was not, use "Forgot password" on the sign-in page to set a new password.',
        ],
      };
    case 'operator-invitation':
    case 'staff-invitation': {
      const { operatorName, role, link, expiresAt } = req.data;
      const by =
        req.template === 'operator-invitation'
          ? 'The FleetOS team'
          : `An admin at ${operatorName}`;
      return {
        subject: `You are invited to join ${operatorName} on FleetOS`,
        paragraphs: [
          `${by} invited you to join ${operatorName} on FleetOS as ${ROLE_LABEL[role]}.`,
          `The invitation is valid for 72 hours, until ${utc(expiresAt)}, and can be used once.`,
          'If you were not expecting this, ignore this email. Nothing happens unless you accept.',
        ],
        button: { label: 'Accept the invitation', link },
      };
    }
  }
}

const esc = (s: string): string =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const NAVY = '#0D2147';
const FONT =
  "Manrope, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/** Renders the HTML and plain-text versions of one email (FR-NTF-013). */
export function renderEmail(
  req: SendEmailRequest,
  fullName: string | null,
  at: Date,
): RenderedEmail {
  const c = content(req, at);
  const greeting = fullName ? `Hi ${fullName},` : 'Hello,';
  const text = [
    greeting,
    ...c.paragraphs,
    ...(c.button ? [`${c.button.label}: ${c.button.link}`] : []),
    'FleetOS',
  ].join('\n\n');
  const p = (s: string): string =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:${NAVY}">${esc(s)}</p>`;
  const button = c.button
    ? `<p style="margin:24px 0"><a href="${esc(c.button.link)}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 24px;border-radius:16px">${esc(c.button.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;line-height:20px;color:${NAVY}">If the button does not work, copy this link into your browser:<br>${esc(c.button.link)}</p>`
    : '';
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;font-family:${FONT}">
<div style="max-width:520px;margin:0 auto">
<h1 style="margin:0 0 24px;font-size:22px;line-height:28px;color:${NAVY}">${esc(c.subject)}</h1>
${p(greeting)}
${c.paragraphs.map(p).join('\n')}
${button}
<p style="margin:24px 0 0;font-size:13px;color:${NAVY}">FleetOS</p>
</div></body></html>`;
  return { subject: c.subject, html, text };
}
