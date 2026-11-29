import type { RedisService } from './infra';
import { hashToken, newOpaqueToken } from './token.service';

/** Proves a password was just accepted for an admin. Random, 5 minutes, only its hash is in Redis. */
export const MFA_TOKEN_SECONDS = 300;

/** `verify`: MFA is set up, the next step is a code. `setup`: MFA is not set up yet. */
export type MfaTokenKind = 'verify' | 'setup';

const keyOf = (token: string): string => `mfa-token:${hashToken(token)}`;

export async function issueMfaToken(
  redis: RedisService,
  userId: string,
  kind: MfaTokenKind,
): Promise<string> {
  const { token } = newOpaqueToken();
  await redis.set(
    keyOf(token),
    JSON.stringify({ userId, kind }),
    'EX',
    MFA_TOKEN_SECONDS,
  );
  return token;
}

export async function peekMfaToken(
  redis: RedisService,
  token: string,
): Promise<{ userId: string; kind: MfaTokenKind } | null> {
  const raw = await redis.get(keyOf(token));
  return raw
    ? (JSON.parse(raw) as { userId: string; kind: MfaTokenKind })
    : null;
}

/** Single use: true for exactly one caller. */
export async function consumeMfaToken(
  redis: RedisService,
  token: string,
): Promise<boolean> {
  return (await redis.getdel(keyOf(token))) !== null;
}
