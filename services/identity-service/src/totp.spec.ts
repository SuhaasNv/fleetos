import { randomBytes } from 'node:crypto';
import {
  base32,
  decrypt,
  encrypt,
  hotp,
  matchStep,
  otpauthUri,
  stepOf,
} from './totp';

// RFC 6238 appendix B, SHA-1, 8 digits, secret "12345678901234567890".
const RFC_SECRET = Buffer.from('12345678901234567890');
const VECTORS: [seconds: number, code: string][] = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

describe('TOTP (RFC 6238, HMAC-SHA1)', () => {
  it.each(VECTORS)('matches the RFC vector at t=%i', (seconds, code) => {
    expect(hotp(RFC_SECRET, stepOf(seconds * 1000), 8)).toBe(code);
  });

  it('the 6-digit code is the last 6 digits of the 8-digit one', () => {
    expect(hotp(RFC_SECRET, stepOf(59_000))).toBe('287082');
  });

  const now = 1_700_000_010_000;
  const code = (offset: number) => hotp(RFC_SECRET, stepOf(now) + offset);

  it('accepts the current step and one step of drift either way', () => {
    expect(matchStep(RFC_SECRET, code(0), now, null)).toBe(stepOf(now));
    expect(matchStep(RFC_SECRET, code(-1), now, null)).toBe(stepOf(now) - 1);
    expect(matchStep(RFC_SECRET, code(1), now, null)).toBe(stepOf(now) + 1);
  });

  it('refuses two steps of drift, wrong codes and malformed input', () => {
    expect(matchStep(RFC_SECRET, code(2), now, null)).toBeNull();
    expect(matchStep(RFC_SECRET, code(-2), now, null)).toBeNull();
    expect(matchStep(RFC_SECRET, '000000', now, null)).toBeNull();
    expect(matchStep(RFC_SECRET, '12345', now, null)).toBeNull();
    expect(matchStep(RFC_SECRET, 'abcdef', now, null)).toBeNull();
  });

  it('refuses a code from a step that was already used', () => {
    const step = matchStep(RFC_SECRET, code(0), now, null);
    expect(step).toBe(stepOf(now));
    expect(matchStep(RFC_SECRET, code(0), now, step)).toBeNull();
    // An older step is refused too, a newer one still works.
    expect(matchStep(RFC_SECRET, code(-1), now, step)).toBeNull();
    expect(matchStep(RFC_SECRET, code(1), now, step)).toBe(stepOf(now) + 1);
  });
});

describe('otpauth URI and base32', () => {
  it('encodes the RFC 4648 test vector', () => {
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('describes a SHA-1, 6-digit, 30-second token for the authenticator app', () => {
    const uri = new URL(otpauthUri(RFC_SECRET, 'ada@example.com'));
    expect(uri.protocol).toBe('otpauth:');
    expect(uri.searchParams.get('secret')).toBe(base32(RFC_SECRET));
    expect(Object.fromEntries(uri.searchParams)).toMatchObject({
      issuer: 'FleetOS',
      algorithm: 'SHA1',
      digits: '6',
      period: '30',
    });
    expect(decodeURIComponent(uri.pathname)).toBe('/FleetOS:ada@example.com');
  });
});

describe('AES-256-GCM', () => {
  const key = randomBytes(32);

  it('round-trips and never encrypts the same input the same way twice', () => {
    const secret = randomBytes(20);
    const a = Buffer.from(encrypt(key, secret));
    expect(decrypt(key, a).equals(secret)).toBe(true);
    expect(a.equals(Buffer.from(encrypt(key, secret)))).toBe(false);
    expect(a.includes(secret)).toBe(false);
  });

  it('fails on the wrong key or a tampered value', () => {
    const stored = Buffer.from(encrypt(key, randomBytes(20)));
    expect(() => decrypt(randomBytes(32), stored)).toThrow();
    stored[stored.length - 1] = (stored[stored.length - 1] ?? 0) ^ 1;
    expect(() => decrypt(key, stored)).toThrow();
  });
});
