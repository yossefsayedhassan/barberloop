'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { normalizePhone, toAsciiDigits } from '@/lib/loyalty';

type D = Record<'phone' | 'phoneHint' | 'sendCode' | 'code' | 'verify' | 'codeSent' | 'changeNumber' | 'invalidPhone' | 'unknown', string>;

/** Phone-number authentication via Supabase SMS OTP. */
export function PhoneLogin({ d, next }: { d: D; next: string }) {
  const [phone, setPhone] = useState('');
  const [e164, setE164] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sb = supabaseBrowser();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const n = normalizePhone(phone);
    if (!n) return setError(d.invalidPhone);
    setBusy(true);
    const { error } = await sb.auth.signInWithOtp({ phone: n });
    setBusy(false);
    if (error) return setError(error.message || d.unknown);
    setE164(n);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const { error } = await sb.auth.verifyOtp({ phone: e164!, token: toAsciiDigits(code).trim(), type: 'sms' });
    setBusy(false);
    if (error) return setError(error.message || d.unknown);
    window.location.href = next;
  }

  return e164 ? (
    <form onSubmit={verify} className="mt-5 space-y-4">
      <p className="text-sm text-ink-500">{d.codeSent} <span dir="ltr" className="font-medium text-ink">{e164}</span></p>
      <div>
        <label className="label" htmlFor="code">{d.code}</label>
        <input id="code" className="field text-center text-xl tracking-[.5em]" inputMode="numeric" autoComplete="one-time-code"
          maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} autoFocus required />
      </div>
      {error && <p className="text-sm text-rose">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || code.length < 6}>{d.verify}</button>
      <button type="button" className="btn-ghost w-full text-sm" onClick={() => { setE164(null); setCode(''); }}>{d.changeNumber}</button>
    </form>
  ) : (
    <form onSubmit={send} className="mt-5 space-y-4">
      <div>
        <label className="label" htmlFor="phone">{d.phone}</label>
        <input id="phone" className="field" dir="ltr" type="tel" inputMode="tel" autoComplete="tel" placeholder={d.phoneHint}
          value={phone} onChange={(e) => setPhone(e.target.value)} required />
      </div>
      {error && <p className="text-sm text-rose">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>{d.sendCode}</button>
    </form>
  );
}
