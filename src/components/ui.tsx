import { progress } from '@/lib/loyalty';

export function Logo({ className = '', light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display text-xl font-semibold ${light ? 'text-bone' : 'text-ink'} ${className}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#C8743A" />
        <circle cx="16" cy="16" r="8.5" fill="none" stroke="#F5F0E6" strokeWidth="2.6" strokeDasharray="44 10" strokeLinecap="round" />
        <circle cx="16" cy="16" r="2.6" fill="#F5F0E6" />
      </svg>
      BarberLoop
    </span>
  );
}

/** The stamp row — the visual heart of the product. */
export function StampRow({ current, required, size = 'md' }: { current: number; required: number; size?: 'sm' | 'md' | 'lg' }) {
  const p = progress(current, required);
  const dim = size === 'lg' ? 'h-12 w-12 text-lg' : size === 'sm' ? 'h-7 w-7 text-xs' : 'h-10 w-10 text-sm';
  return (
    <div className="flex flex-wrap items-center gap-2" role="img" aria-label={`${p.current}/${p.required}`}>
      {Array.from({ length: p.required }).map((_, i) => {
        const on = i < p.filled;
        const last = i === p.required - 1;
        return (
          <span
            key={i}
            className={`${dim} grid place-items-center rounded-full border-2 transition ${
              on ? 'border-copper bg-copper text-white animate-pop' : last ? 'border-dashed border-copper/60 text-copper' : 'border-ink/15 text-ink-300'
            }`}
            style={on ? { animationDelay: `${i * 40}ms` } : undefined}
          >
            {on ? '✓' : last ? '★' : i + 1}
          </span>
        );
      })}
      {p.surplus > 0 && <span className="chip bg-copper-100 text-copper-600">+{p.surplus}</span>}
    </div>
  );
}

export function Stat({ label, value, hint, tone = 'ink' }: { label: string; value: React.ReactNode; hint?: string; tone?: 'ink' | 'copper' | 'mint' }) {
  const ring = tone === 'copper' ? 'before:bg-copper' : tone === 'mint' ? 'before:bg-mint' : 'before:bg-ink';
  return (
    <div className={`card relative overflow-hidden p-5 before:absolute before:inset-y-0 before:start-0 before:w-1 ${ring}`}>
      <div className="text-sm text-ink-500">{label}</div>
      <div className="mt-2 font-display text-3xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-500">{hint}</div>}
    </div>
  );
}

export function Bars({ data, label }: { data: { day: string; visits: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.visits));
  return (
    <div className="card p-5">
      <div className="mb-4 text-sm font-medium text-ink-500">{label}</div>
      <div className="flex h-40 items-end gap-1.5" dir="ltr">
        {data.map((d) => (
          <div key={d.day} className="group flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] tabular-nums text-ink-500 opacity-0 transition group-hover:opacity-100">{d.visits}</span>
            <div className="w-full rounded-t-md bg-ink/80 transition group-hover:bg-copper" style={{ height: `${(d.visits / max) * 100}%`, minHeight: 3 }} />
            <span className="text-[10px] text-ink-300">{d.day.slice(8)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return <div className="rounded-xl border border-dashed border-ink/15 p-8 text-center text-sm text-ink-500">{text}</div>;
}

export function SetupNotice() {
  return (
    <div className="grid min-h-dvh place-items-center bg-ink p-6">
      <div className="card max-w-md p-6">
        <Logo />
        <h1 className="mt-4 text-lg font-semibold">Almost ready · خطوة أخيرة</h1>
        <p className="mt-2 text-sm text-ink-500">
          This BarberLoop deployment isn’t connected to its database yet. Open the setup checklist — it takes about 10 minutes from a phone.
        </p>
        <p className="mt-2 text-sm text-ink-500" dir="rtl">النسخة دي لسه مش متوصلة بقاعدة البيانات. افتح قائمة الإعداد — حوالي 10 دقايق من الموبايل.</p>
        <div className="mt-5 flex gap-2">
          <a href="/setup" className="btn-copper flex-1">Setup · الإعداد</a>
          <a href="/demo" className="btn-outline flex-1">Live demo · تجربة</a>
        </div>
      </div>
    </div>
  );
}
