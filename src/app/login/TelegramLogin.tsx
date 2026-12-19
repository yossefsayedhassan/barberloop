'use client';
import { useEffect, useRef, useState } from 'react';

type D = Record<'tgLogin' | 'tgStep1' | 'tgStep2' | 'tgWaiting' | 'tgOpened' | 'tgExpired' | 'tgRetry' | 'unknown', string>;

/** Free staff login: Telegram verifies the phone number, no SMS costs. */
export function TelegramLogin({ d, next }: { d: D; next: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'waiting' | 'opened' | 'expired' | 'error'>('idle');
  const timer = useRef<number | null>(null);

  async function start() {
    setState('idle');
    const r = await fetch('/api/auth/telegram/start', { method: 'POST' }).then((x) => x.json()).catch(() => null);
    if (!r?.ok || !r.url) return setState('error');
    setUrl(r.url);
    setState('waiting');
    window.location.href = r.url;    // opens the Telegram app on iPhone
  }

  useEffect(() => {
    if (state !== 'waiting' && state !== 'opened') return;
    const tick = async () => {
      const r = await fetch('/api/auth/telegram/poll', { method: 'POST' }).then((x) => x.json()).catch(() => null);
      if (r?.status === 'signed_in') return void (window.location.href = next);
      if (r?.ok === false) return setState('expired');
      if (r?.opened) setState('opened');
      timer.current = window.setTimeout(tick, 2000);
    };
    timer.current = window.setTimeout(tick, 1500);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [state, next]);

  return (
    <div className="mt-5 space-y-4">
      {state === 'idle' || state === 'error' ? (
        <>
          <ol className="space-y-2 text-sm text-ink-500">
            <li>1 · {d.tgStep1}</li>
            <li>2 · {d.tgStep2}</li>
          </ol>
          <button onClick={start} className="btn w-full bg-[#229ED9] text-white hover:bg-[#1b8cc2]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M9.8 15.3l-.4 5.4c.6 0 .8-.3 1.1-.6l2.7-2.5 5.5 4c1 .6 1.7.3 2-.9l3.6-16.9c.3-1.5-.5-2.1-1.5-1.7L1.6 9.6c-1.4.6-1.4 1.4-.2 1.8l5.4 1.7L19.3 5c.6-.4 1.1-.2.7.2" /></svg>
            {d.tgLogin}
          </button>
          {state === 'error' && <p className="text-sm text-rose">{d.unknown}</p>}
        </>
      ) : state === 'expired' ? (
        <>
          <p className="text-sm text-rose">{d.tgExpired}</p>
          <button onClick={start} className="btn-primary w-full">{d.tgRetry}</button>
        </>
      ) : (
        <div className="space-y-4 text-center">
          <span className="mx-auto block h-10 w-10 animate-spin rounded-full border-4 border-ink/10 border-t-[#229ED9]" />
          <p className="text-sm text-ink-500">{state === 'opened' ? d.tgOpened : d.tgWaiting}</p>
          {url && <a href={url} className="btn-outline w-full">{d.tgLogin}</a>}
        </div>
      )}
    </div>
  );
}
