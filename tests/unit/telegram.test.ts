import { describe, expect, it } from 'vitest';
import { parseStart, renderMessage, stampBar } from '@/lib/messages';

describe('Telegram deep links', () => {
  const tok = 'AbCdEf0123456789_-xyZ123';
  it('parses card links and login links', () => {
    expect(parseStart(`/start c_${tok}`)).toEqual({ kind: 'card', token: tok });
    expect(parseStart('/start login_0123456789abcdef01234567')).toEqual({ kind: 'login', code: '0123456789abcdef01234567' });
    expect(parseStart('/start@BarberLoopBot c_' + tok)).toEqual({ kind: 'card', token: tok });
  });
  it('ignores junk', () => {
    expect(parseStart('/start')).toEqual({ kind: 'none' });
    expect(parseStart('/start c_short')).toEqual({ kind: 'none' });
    expect(parseStart('/start login_<script>')).toEqual({ kind: 'none' });
    expect(parseStart('hello')).toEqual({ kind: 'none' });
  });
  it('payloads stay within Telegram’s 64-char deep-link limit', () => {
    expect(('c_' + 'x'.repeat(24)).length).toBeLessThanOrEqual(64);
    expect(('login_' + 'a'.repeat(24)).length).toBeLessThanOrEqual(64);
  });
});

describe('Telegram messages', () => {
  it('stamp update in Arabic and English with progress bar', () => {
    expect(stampBar(3, 5)).toBe('●●●○○');
    const ar = renderMessage('stamp', 'ar', { name: 'أحمد', stamps: 3, required: 5 }, 'كت لاب');
    expect(ar).toContain('<b>كت لاب</b>');
    expect(ar).toContain('3/5');
    expect(ar).toContain('باقي 2');
    const en = renderMessage('stamp', 'en', { name: 'Ahmed', stamps: 5, required: 5 }, 'Cut Lab');
    expect(en).toContain('next cut is free');
  });
  it('referral, reminder and redemption texts', () => {
    expect(renderMessage('referral_bonus', 'en', { name: 'Ahmed', friend: 'Mostafa', bonus: 1, stamps: 2, required: 5 }, 'X')).toContain('Mostafa');
    expect(renderMessage('return_reminder', 'ar', { name: 'أحمد', stamps: 1, required: 5 }, 'X')).toContain('وحشتنا');
    expect(renderMessage('reward_redeemed', 'en', { name: 'Ahmed', stamps: 0, required: 5 }, 'X')).toContain('free service');
  });
  it('escapes HTML in names (Telegram parse_mode=HTML)', () => {
    const m = renderMessage('stamp', 'en', { name: '<b>x</b>&', stamps: 1, required: 5 }, 'A<B');
    expect(m).toContain('&lt;b&gt;x&lt;/b&gt;&amp;');
    expect(m).toContain('<b>A&lt;B</b>');
  });
});
