import { beforeAll, describe, expect, it } from 'vitest';
import { signPinSession, verifyPinSession } from '@/lib/pin-session';
import { rateLimit } from '@/lib/rate-limit';
import { LookupBody, RegisterBody, StampBody } from '@/lib/schemas';

beforeAll(() => { process.env.PIN_SESSION_SECRET = 'test-secret-that-is-long-enough'; });

describe('scanner PIN session cookie', () => {
  it('verifies for the same shop+user before expiry', async () => {
    const c = await signPinSession('shop-1', 'user-1', 12, 1_000);
    expect(await verifyPinSession(c, 'shop-1', 'user-1', 2_000)).toBe(true);
  });
  it('rejects other shops, other users, expiry and tampering', async () => {
    const c = await signPinSession('shop-1', 'user-1', 1, 0);
    expect(await verifyPinSession(c, 'shop-2', 'user-1', 10)).toBe(false);
    expect(await verifyPinSession(c, 'shop-1', 'user-2', 10)).toBe(false);
    expect(await verifyPinSession(c, 'shop-1', 'user-1', 3_600_001)).toBe(false);
    const [p, sig] = c.split('.');
    const forged = Buffer.from('shop-1.user-1.99999999999999').toString('base64url');
    expect(await verifyPinSession(`${forged}.${sig}`, 'shop-1', 'user-1', 10)).toBe(false);
    expect(await verifyPinSession(`${p}.${sig.slice(0, -2)}xx`, 'shop-1', 'user-1', 10)).toBe(false);
    expect(await verifyPinSession(undefined, 'shop-1', 'user-1')).toBe(false);
  });
});

describe('rate limiter', () => {
  it('allows N per window then blocks', () => {
    for (let i = 0; i < 3; i++) expect(rateLimit('k', 3, 1000, 100 + i)).toBe(true);
    expect(rateLimit('k', 3, 1000, 200)).toBe(false);
    expect(rateLimit('k', 3, 1000, 1500)).toBe(true);
  });
});

describe('input validation', () => {
  it('stamp needs exactly one of token / customerId and a safe idempotency key', () => {
    expect(StampBody.safeParse({ token: 'x'.repeat(24), idempotencyKey: 'abcd1234' }).success).toBe(true);
    expect(StampBody.safeParse({ idempotencyKey: 'abcd1234' }).success).toBe(false);
    expect(StampBody.safeParse({ token: 'x'.repeat(24), customerId: '7c9e6679-7425-40de-944b-e07fc1f90ae7', idempotencyKey: 'abcd1234' }).success).toBe(false);
    expect(StampBody.safeParse({ token: 'x'.repeat(24), idempotencyKey: "'; drop table--" }).success).toBe(false);
  });
  it('register strips HTML brackets from names', () => {
    const r = RegisterBody.parse({ fullName: '<b>Ali</b> Hassan', phone: '01001234567' });
    expect(r.fullName).toBe('bAli/b Hassan');
    expect(r.notifyOptIn).toBe(true);
  });
  it('lookup rejects tiny tokens', () => expect(LookupBody.safeParse({ token: 'abc' }).success).toBe(false));
});
