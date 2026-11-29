import { z } from 'zod';
import { passwordSchema } from './password.service';
import { CLIENTS } from './token.service';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const token = z.string().min(20).max(200);
const phone = z
  .string()
  .trim()
  .regex(
    /^\+?[0-9 ()-]{6,20}$/,
    'Enter a phone number, for example +65 9123 4567.',
  );

export const registerSchema = z.object({
  email,
  password: passwordSchema,
  fullName: z.string().trim().min(1).max(100),
  acceptTerms: z.literal(true, { error: 'You must accept the terms.' }),
});
export const verifyEmailSchema = z.object({ token });
export const loginSchema = z.object({
  email,
  // Length is capped only to bound hashing work; the rules apply when a password is set.
  password: z.string().min(1).max(1024),
  client: z.enum(CLIENTS),
});
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  token,
  newPassword: passwordSchema,
});
export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(1).max(100).optional(),
    phone: phone.nullable().optional(),
  })
  .refine((v) => v.fullName !== undefined || v.phone !== undefined, {
    error: 'Send at least one field to change.',
  });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: passwordSchema,
});

const mfaToken = z.string().min(20).max(200);
const totpCode = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.');
export const mfaSetupSchema = z.object({ mfaToken });
export const mfaConfirmSchema = z.object({ mfaToken, code: totpCode });
export const mfaVerifySchema = z
  .object({
    mfaToken,
    code: totpCode.optional(),
    recoveryCode: z.string().min(8).max(32).optional(),
  })
  .refine((v) => (v.code === undefined) !== (v.recoveryCode === undefined), {
    error: 'Send either code or recoveryCode.',
  });
export const mfaSetupResponseSchema = z.object({
  otpauthUri: z.string(),
  secret: z.string(),
});
export const recoveryCodesSchema = z.object({
  recoveryCodes: z.array(z.string()).length(10),
});
export const sessionsSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      current: z.boolean(),
      client: z.enum(CLIENTS),
      userAgent: z.string().nullable(),
      ipPrefix: z.string().nullable(),
      createdAt: z.iso.datetime(),
      lastUsedAt: z.iso.datetime(),
    }),
  ),
});
export const sessionScopeSchema = z.literal('others');

export const providersSchema = z.object({ google: z.boolean() });

export const registeredUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  emailVerified: z.literal(false),
});
export const userSummarySchema = z.object({
  id: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  emailVerified: z.boolean(),
  roles: z.array(z.string()),
});
export const loginResponseSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresIn: z.literal(900),
  user: userSummarySchema,
});
export const profileSchema = userSummarySchema.extend({
  phone: z.string().nullable(),
});
export const contactSchema = z.object({
  email: z.string(),
  fullName: z.string(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type UserSummary = z.infer<typeof userSummarySchema>;
export type Profile = z.infer<typeof profileSchema>;
