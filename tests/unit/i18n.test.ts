import { describe, expect, it } from 'vitest';
import { dictionaries, errText } from '@/lib/i18n';
import { RPC_ERRORS } from '@/lib/loyalty';

describe('i18n', () => {
  it('Arabic and English have identical keys', () => {
    expect(Object.keys(dictionaries.ar).sort()).toEqual(Object.keys(dictionaries.en).sort());
  });
  it('every RPC error has a translated message in both languages', () => {
    for (const code of RPC_ERRORS) {
      expect(errText(dictionaries.en, code)).not.toBe(dictionaries.en.err_unknown);
      expect(errText(dictionaries.ar, code)).not.toBe(dictionaries.ar.err_unknown);
    }
  });
  it('Arabic strings are actually Arabic', () => {
    expect(dictionaries.ar.addStamp).toMatch(/[\u0600-\u06FF]/);
    expect(dictionaries.ar.stampsOf(3, 5)).toContain('3 من 5');
  });
});
