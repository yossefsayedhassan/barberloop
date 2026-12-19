import { describe, expect, it } from 'vitest';
import { afterRedemption, maskPhone, normalizePhone, parseCardToken, progress, rpcErrorCode, ScanDebouncer, slugify, toAsciiDigits } from '@/lib/loyalty';

describe('progress', () => {
  it('default 5-stamp cycle', () => {
    expect(progress(0, 5)).toMatchObject({ remaining: 5, ready: false, filled: 0, ratio: 0 });
    expect(progress(3, 5)).toMatchObject({ remaining: 2, ready: false, filled: 3 });
    expect(progress(5, 5)).toMatchObject({ remaining: 0, ready: true, ratio: 1, surplus: 0 });
  });
  it('surplus beyond one cycle (e.g. referral bonus) is kept and shown', () => {
    expect(progress(7, 5)).toMatchObject({ filled: 5, surplus: 2, ready: true });
  });
  it('guards bad input', () => {
    expect(progress(-3, 0)).toMatchObject({ current: 0, required: 1 });
  });
  it('redemption resets the cycle but keeps surplus', () => {
    expect(afterRedemption(5, 5)).toBe(0);
    expect(afterRedemption(6, 5)).toBe(1);
    expect(() => afterRedemption(4, 5)).toThrow('not_enough_stamps');
  });
});

describe('Egyptian phone normalisation (mirrors SQL normalize_phone)', () => {
  it.each([
    ['01001234567', '+201001234567'],
    ['0100 123 4567', '+201001234567'],
    ['+20 100 123 4567', '+201001234567'],
    ['00201001234567', '+201001234567'],
    ['201551234567', '+201551234567'],
    ['1221234567', '+201221234567'],
    ['٠١٠٠١٢٣٤٥٦٧', '+201001234567'],
    ['+971501234567', '+971501234567'],
  ])('%s → %s', (input, out) => expect(normalizePhone(input)).toBe(out));
  it.each(['12345', '01301234567', '', 'abc'])('rejects %s', (input) => expect(normalizePhone(input)).toBeNull());
  it('converts Arabic-Indic and Persian digits', () => expect(toAsciiDigits('٤٥۶')).toBe('456'));
  it('masks phones', () => expect(maskPhone('+201001234567')).toBe('+2010•••567'));
});

describe('QR token parsing', () => {
  const tok = 'AbCdEf0123456789_-xyZ123';
  it('accepts raw tokens and card URLs', () => {
    expect(parseCardToken(tok)).toBe(tok);
    expect(parseCardToken(`https://barberloop.app/c/${tok}`)).toBe(tok);
    expect(parseCardToken(`https://barberloop.app/c/${tok}?utm=card`)).toBe(tok);
  });
  it('rejects foreign QR codes', () => {
    expect(parseCardToken('https://example.com/menu')).toBeNull();
    expect(parseCardToken('WIFI:S:shop;T:WPA;P:1234;;')).toBeNull();
    expect(parseCardToken('<script>')).toBeNull();
  });
});

describe('scan debouncer (camera reads the same QR ~8×/s)', () => {
  it('accepts once per window per token', () => {
    let t = 0;
    const d = new ScanDebouncer(4000, () => t);
    expect(d.accept('a')).toBe(true);
    t = 500; expect(d.accept('a')).toBe(false);
    expect(d.accept('b')).toBe(true);
    t = 4100; expect(d.accept('a')).toBe(true);
  });
});

describe('misc', () => {
  it('maps RPC exceptions to stable codes', () => {
    expect(rpcErrorCode({ message: 'duplicate_scan' })).toBe('duplicate_scan');
    expect(rpcErrorCode({ message: 'something odd' })).toBe('unknown');
  });
  it('slugifies shop names', () => {
    expect(slugify('Cut Lab — Maadi!')).toBe('cut-lab-maadi');
    expect(slugify('كت لاب')).toMatch(/^shop-/);
  });
});
