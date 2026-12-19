'use client';
import { useState } from 'react';

export function CopySql() {
  const [s, setS] = useState('Copy SQL · انسخ SQL');
  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn-copper" onClick={async () => {
        try {
          const sql = await fetch('/barberloop-setup.sql').then((r) => r.text());
          await navigator.clipboard.writeText(sql);
          setS('Copied ✓ · تم النسخ');
        } catch { setS('Copy failed — open the file'); }
      }}>{s}</button>
      <a href="/barberloop-setup.sql" className="btn border border-bone/20 text-bone">View file</a>
    </div>
  );
}

export function ConnectTelegram() {
  const [s, setS] = useState<string | null>(null);
  return (
    <div>
      <button className="btn w-full bg-[#229ED9] text-white" onClick={async () => {
        setS('…');
        const r = await fetch('/api/telegram/setup', { method: 'POST' }).then((x) => x.json()).catch(() => null);
        setS(r?.ok ? `✓ @${r.bot} → ${r.webhook}` : `✕ ${r?.error ?? 'error'}`);
        if (r?.ok) setTimeout(() => location.reload(), 1200);
      }}>✈︎ Connect Telegram bot · اربط البوت</button>
      {s && <p className="mt-2 break-all text-xs text-bone/70">{s}</p>}
    </div>
  );
}
