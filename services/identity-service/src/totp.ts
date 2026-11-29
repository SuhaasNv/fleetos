import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/** TOTP per RFC 6238 on HOTP per RFC 4226: HMAC-SHA1, 6 digits, 30-second steps. */
export const STEP_SECONDS = 30;
const DIGITS = 6;

export const stepOf = (nowMs: number): number =>
  Math.floor(nowMs / 1000 / STEP_SECONDS);

export function hotp(secret: Buffer, counter: number, digits = DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(message).digest();
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const binary = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * The step a code belongs to, accepting one step either side of `nowMs` for clock drift, and only
 * steps after `lastUsedStep` so a code never works twice. Null when nothing matches.
 */
export function matchStep(
  secret: Buffer,
  code: string,
  nowMs: number,
  lastUsedStep: number | null,
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const given = Buffer.from(code);
  let found: number | null = null;
  // No early exit: every candidate is compared, so timing does not reveal which one matched.
  for (const step of [stepOf(nowMs) - 1, stepOf(nowMs), stepOf(nowMs) + 1]) {
    const same = timingSafeEqual(given, Buffer.from(hotp(secret, step)));
    if (same && (lastUsedStep === null || step > lastUsedStep)) found = step;
  }
  return found;
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(bytes: Buffer): string {
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    out += BASE32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  }
  return out;
}

export const newTotpSecret = (): Buffer => randomBytes(20);

export function otpauthUri(secret: Buffer, account: string): string {
  const issuer = 'FleetOS';
  return (
    `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}` +
    `?secret=${base32(secret)}&issuer=${issuer}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`
  );
}

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** AES-256-GCM. Stored as IV, tag, ciphertext. */
export function encrypt(key: Buffer, plain: Buffer): Uint8Array<ArrayBuffer> {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), body]));
}

export function decrypt(key: Buffer, stored: Buffer): Buffer {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    stored.subarray(0, IV_BYTES),
  );
  decipher.setAuthTag(stored.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(stored.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]);
}
