'use client';
import { useCallback, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ScanDebouncer, parseCardToken, progress, maskPhone } from '@/lib/loyalty';
import { errText, type Dict, type Locale } from '@/lib/i18n';
import { StampRow, Logo } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';
import { useQrCamera } from './useQrCamera';

type Customer = {
  id: string; full_name: string; phone: string; member_code: string;
  current_stamps: number; total_visits: number; last_visit_at: string | null;
};
type View =
  | { kind: 'scan' }
  | { kind: 'customer'; customer: Customer; serial?: string; flash?: 'stamp' | 'redeem' | null }
  | { kind: 'register'; cardToken: string | null; serial?: string }
  | { kind: 'error'; code: string };

const newKey = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/[^A-Za-z0-9_-]/g, '');

async function call<T = any>(url: string, body?: unknown): Promise<T & { ok: boolean; error?: string; detail?: number }> {
  const res = await fetch(url, body === undefined ? { cache: 'no-store' } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return res.json().catch(() => ({ ok: false, error: 'unknown' }));
}

function buzz(ok = true) {
  try { navigator.vibrate?.(ok ? 40 : [60, 40, 60]); } catch { /* iOS ignores */ }
}

export function ScannerApp(props: {
  locale: Locale; initialUnlocked: boolean; shopName: string; staffName: string; canManage: boolean; stampsRequired: number; d: Dict;
}) {
  const { d, locale } = props;
  const ar = locale === 'ar';
  const stampsOf = (a: number, b: number) => (ar ? `${a} من ${b} أختام` : `${a} of ${b} stamps`);
  const remaining = (n: number) => (ar ? `باقي ${n} للخدمة المجانية` : `${n} more to a free service`);

  const [unlocked, setUnlocked] = useState(props.initialUnlocked);
  const [view, setView] = useState<View>({ kind: 'scan' });
  const [busy, setBusy] = useState(false);
  const [required, setRequired] = useState(props.stampsRequired);
  const debouncer = useMemo(() => new ScanDebouncer(4000), []);
  const pendingKey = useRef<string | null>(null);   // one idempotency key per intended action, reused on retry

  const handleCode = useCallback(async (text: string) => {
    if (busy || view.kind !== 'scan') return;
    const token = parseCardToken(text);
    if (!token) return;
    if (!debouncer.accept(token)) return;
    setBusy(true);
    const r = await call<{ card: { status: string; serial: string; token: string }; customer: Customer | null; stamps_required: number }>(
      '/api/scanner/lookup', { token });
    setBusy(false);
    if (!r.ok) { buzz(false); if (r.error === 'pin_required') setUnlocked(false); return setView({ kind: 'error', code: r.error ?? 'unknown' }); }
    buzz();
    setRequired(r.stamps_required);
    if (r.card.status === 'unassigned') return setView({ kind: 'register', cardToken: token, serial: r.card.serial });
    if (r.card.status !== 'active' || !r.customer) return setView({ kind: 'error', code: 'card_inactive' });
    pendingKey.current = null;
    setView({ kind: 'customer', customer: r.customer, serial: r.card.serial });
  }, [busy, view.kind, debouncer]);

  const cam = useQrCamera(handleCode, unlocked && view.kind === 'scan');

  async function stamp(c: Customer) {
    setBusy(true);
    pendingKey.current ??= newKey();
    const r = await call<{ current_stamps: number; stamps_required: number; reward_ready: boolean }>(
      '/api/scanner/stamp', { customerId: c.id, idempotencyKey: pendingKey.current });
    setBusy(false);
    if (!r.ok) { buzz(false); return setView({ kind: 'error', code: r.error ?? 'unknown' }); }
    pendingKey.current = null;
    buzz();
    setRequired(r.stamps_required);
    setView({ kind: 'customer', customer: { ...c, current_stamps: r.current_stamps, total_visits: c.total_visits + 1, last_visit_at: new Date().toISOString() }, flash: 'stamp' });
  }

  async function redeem(c: Customer) {
    setBusy(true);
    pendingKey.current ??= newKey();
    const r = await call<{ current_stamps: number }>('/api/scanner/redeem', { customerId: c.id, idempotencyKey: pendingKey.current });
    setBusy(false);
    if (!r.ok) { buzz(false); return setView({ kind: 'error', code: r.error ?? 'unknown' }); }
    pendingKey.current = null;
    buzz();
    setView({ kind: 'customer', customer: { ...c, current_stamps: r.current_stamps }, flash: 'redeem' });
  }

  if (!unlocked) return <PinPad d={d} locale={locale} shopName={props.shopName} onUnlocked={() => setUnlocked(true)} />;

  return (
    <main className="flex min-h-dvh flex-col bg-ink text-bone">
      <header className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3">
        <div>
          <div className="text-xs text-bone/50">{props.staffName}</div>
          <div className="font-display text-lg font-semibold">{props.shopName}</div>
        </div>
        <div className="flex items-center gap-1">
          <LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" />
          {props.canManage && <Link href="/dashboard" className="btn-ghost h-9 px-3 text-sm text-bone hover:bg-ink-700">{d.overview}</Link>}
        </div>
      </header>

      {view.kind === 'scan' && (
        <section className="flex flex-1 flex-col px-4">
          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[1.6rem] bg-ink-800">
            <video ref={cam.videoRef} className="absolute inset-0 h-full w-full object-cover" muted playsInline />
            {cam.state === 'live' && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="relative h-60 w-60 overflow-hidden rounded-3xl border-2 border-bone/80 shadow-[0_0_0_9999px_rgba(12,11,9,.55)]">
                  <div className="absolute inset-x-0 h-1/2 animate-sweep bg-gradient-to-b from-transparent via-copper/30 to-transparent" />
                </div>
              </div>
            )}
            {(cam.state === 'denied' || cam.state === 'unsupported') && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-bone/70">
                <div>
                  <p>{d.cameraDenied}</p>
                  <button className="btn-outline mt-4 h-10 text-ink" onClick={cam.retry}>↻</button>
                </div>
              </div>
            )}
            {busy && <div className="absolute inset-0 grid place-items-center bg-ink/50"><span className="h-10 w-10 animate-spin rounded-full border-4 border-bone/20 border-t-copper" /></div>}
            {cam.torch !== null && (
              <button onClick={cam.toggleTorch} className={`absolute bottom-4 end-4 btn h-10 px-3 text-sm ${cam.torch ? 'bg-copper text-white' : 'bg-ink/70 text-bone'}`}>
                ⚡ {d.torch}
              </button>
            )}
          </div>
          <p className="mt-3 text-center text-sm text-bone/60">{d.pointCamera}</p>
          <ManualSearch d={d} onPick={(c, req) => { setRequired(req); pendingKey.current = null; setView({ kind: 'customer', customer: c }); }} />
          <button className="btn mt-3 mb-[max(env(safe-area-inset-bottom),16px)] border border-bone/15 text-bone" onClick={() => setView({ kind: 'register', cardToken: null })}>
            ＋ {d.registerCustomer}
          </button>
        </section>
      )}

      {view.kind === 'customer' && (() => {
        const c = view.customer;
        const p = progress(c.current_stamps, required);
        return (
          <section className="flex flex-1 flex-col rounded-t-[2rem] bg-bone px-5 pt-6 text-ink animate-rise">
            {view.flash && (
              <div className={`mb-4 flex items-center gap-3 rounded-2xl p-4 animate-pop ${view.flash === 'stamp' ? 'bg-mint-100 text-mint' : 'bg-copper-100 text-copper-600'}`}>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-current/10 text-xl">✓</span>
                <span className="font-semibold">{view.flash === 'stamp' ? d.stampAdded : d.rewardRedeemed}</span>
              </div>
            )}
            <div className="eyebrow">{d.member} · {c.member_code}{view.serial ? ` · ${view.serial}` : ''}</div>
            <h2 className="mt-1 font-display text-3xl font-semibold">{c.full_name}</h2>
            <div className="mt-1 text-sm text-ink-500" dir="ltr">{maskPhone(c.phone)}</div>
            <div className="card mt-5 p-5">
              <StampRow current={c.current_stamps} required={required} size="lg" />
              <div className="mt-4 flex items-baseline justify-between">
                <span className="font-semibold">{stampsOf(p.current, p.required)}</span>
                <span className="text-sm text-ink-500">{d.visits}: {c.total_visits}</span>
              </div>
              <div className={`mt-2 text-sm ${p.ready ? 'font-semibold text-copper-600' : 'text-ink-500'}`}>{p.ready ? d.rewardReady : remaining(p.remaining)}</div>
            </div>
            <div className="mt-auto space-y-3 pb-[max(env(safe-area-inset-bottom),20px)] pt-6">
              {p.ready && <button className="btn-copper h-14 w-full text-lg" disabled={busy} onClick={() => redeem(c)}>★ {d.redeem}</button>}
              {view.flash !== 'stamp'
                ? <button className="btn-primary h-14 w-full text-lg" disabled={busy} onClick={() => stamp(c)}>＋1 {d.addStamp}</button>
                : null}
              <button className="btn-outline h-12 w-full" onClick={() => setView({ kind: 'scan' })}>{d.scanNext}</button>
            </div>
          </section>
        );
      })()}

      {view.kind === 'register' && (
        <RegisterForm d={d} cardToken={view.cardToken} serial={view.serial}
          onCancel={() => setView({ kind: 'scan' })}
          onDone={(c) => { pendingKey.current = null; setView({ kind: 'customer', customer: c, serial: view.serial }); }} />
      )}

      {view.kind === 'error' && (
        <section className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center animate-rise">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-rose/15 text-3xl text-rose">!</span>
          <p className="max-w-xs text-lg">{errText(d, view.code)}</p>
          <button className="btn-copper h-12 px-8" onClick={() => setView({ kind: 'scan' })}>{d.scanNext}</button>
        </section>
      )}
    </main>
  );
}

function PinPad({ d, locale, shopName, onUnlocked }: { d: Dict; locale: Locale; shopName: string; onUnlocked: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function press(k: string) {
    if (busy) return;
    setErr('');
    const next = k === '⌫' ? pin.slice(0, -1) : (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      setBusy(true);
      const r = await call('/api/scanner/pin', { pin: next });
      setBusy(false);
      if (r.ok) return onUnlocked();
      buzz(false);
      setPin('');
      setErr(r.error === 'pin_wrong' ? d.pinWrong : errText(d, r.error ?? 'unknown'));
    }
  }
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-ink px-6 text-bone">
      <Logo light />
      <div className="mt-10 text-sm text-bone/60">{shopName}</div>
      <h1 className="mt-1 font-display text-2xl font-semibold">{d.enterPin}</h1>
      <div className="mt-6 flex gap-3" dir="ltr">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-4 w-4 rounded-full transition ${i < pin.length ? 'scale-110 bg-copper' : 'bg-bone/20'}`} />
        ))}
      </div>
      <p className="mt-4 h-5 text-sm text-rose">{err}</p>
      <div className="mt-4 grid w-full max-w-[18rem] grid-cols-3 gap-3" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k ? (
            <button key={i} onClick={() => press(k)} disabled={busy}
              className="h-16 rounded-2xl bg-ink-800 text-2xl font-medium transition active:scale-95 active:bg-copper">
              {k}
            </button>
          ) : <span key={i} />,
        )}
      </div>
      <div className="mt-8"><LangSwitch locale={locale} label={d.switchLang} className="text-bone hover:bg-ink-700" /></div>
    </main>
  );
}

function ManualSearch({ d, onPick }: { d: Dict; onPick: (c: Customer, required: number) => void }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Customer[] | null>(null);
  const [req, setReq] = useState(5);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return;
    const r = await call<{ results: Customer[]; stamps_required: number }>(`/api/scanner/search?q=${encodeURIComponent(q)}`);
    setRows(r.ok ? r.results : []);
    setReq(r.stamps_required ?? 5);
  }
  return (
    <div className="mt-4">
      <form onSubmit={go} className="flex gap-2">
        <input className="field h-12 flex-1 border-bone/10 bg-ink-800 text-bone placeholder:text-bone/40" placeholder={d.searchPlaceholder}
          value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        <button className="btn-copper h-12 px-4">{d.search}</button>
      </form>
      {rows && (
        <ul className="mt-2 divide-y divide-bone/10 overflow-hidden rounded-xl bg-ink-800">
          {rows.length === 0 && <li className="p-4 text-sm text-bone/50">{d.noData}</li>}
          {rows.map((c) => (
            <li key={c.id}>
              <button className="flex w-full items-center justify-between p-4 text-start" onClick={() => onPick(c, req)}>
                <span><span className="block font-medium">{c.full_name}</span><span className="text-xs text-bone/50" dir="ltr">{maskPhone(c.phone)} · {c.member_code}</span></span>
                <span className="chip bg-copper/20 text-copper-300">{c.current_stamps}/{req}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RegisterForm({ d, cardToken, serial, onCancel, onDone }: {
  d: Dict; cardToken: string | null; serial?: string; onCancel: () => void; onDone: (c: Customer) => void;
}) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr('');
    const r = await call<{ customer: { id: string; full_name: string; member_code: string } }>('/api/scanner/register', {
      fullName: f.get('fullName'), phone: f.get('phone'), cardToken, referrer: f.get('referrer') || null, notifyOptIn: f.get('optin') === 'on',
    });
    setBusy(false);
    if (!r.ok) return setErr(errText(d, r.error ?? 'unknown'));
    onDone({ id: r.customer.id, full_name: r.customer.full_name, member_code: r.customer.member_code, phone: String(f.get('phone')),
      current_stamps: 0, total_visits: 0, last_visit_at: null });
  }
  return (
    <section className="flex-1 rounded-t-[2rem] bg-bone px-5 pt-6 text-ink animate-rise">
      <div className="eyebrow">{serial ?? ''}</div>
      <h2 className="mt-1 font-display text-2xl font-semibold">{cardToken ? d.newCard : d.registerCustomer}</h2>
      <form onSubmit={submit} className="mt-5 space-y-4 pb-[max(env(safe-area-inset-bottom),20px)]">
        <div><label className="label">{d.fullName}</label><input name="fullName" className="field" required minLength={2} maxLength={120} autoFocus /></div>
        <div><label className="label">{d.whatsapp}</label><input name="phone" className="field" dir="ltr" type="tel" inputMode="tel" placeholder="01xxxxxxxxx" required /></div>
        <div><label className="label">{d.referredBy}</label><input name="referrer" className="field" dir="ltr" maxLength={40} /></div>
        <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="optin" defaultChecked className="h-5 w-5 accent-copper" />{d.whatsappOptIn}</label>
        <p className="rounded-xl bg-[#229ED9]/10 p-3 text-xs text-ink-500">✈︎ {d.tgRegisterHint}</p>
        {err && <p className="text-sm text-rose">{err}</p>}
        <div className="flex gap-3 pt-2">
          <button type="button" className="btn-outline h-12 flex-1" onClick={onCancel}>{d.cancel}</button>
          <button className="btn-primary h-12 flex-[2]" disabled={busy}>{d.save}</button>
        </div>
      </form>
    </section>
  );
}
