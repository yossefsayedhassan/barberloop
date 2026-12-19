import Link from 'next/link';
import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { fmtDate } from '@/lib/i18n';
import { Empty } from '@/components/ui';
import { deactivateCard, generateCards } from '../actions';

export const metadata = { title: 'QR cards' };

const tone: Record<string, string> = {
  unassigned: 'bg-bone-200 text-ink-500', active: 'bg-mint-100 text-mint', replaced: 'bg-copper-100 text-copper-600', deactivated: 'bg-rose-100 text-rose',
};

export default async function Cards({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { sb, shopId } = await requireShop('/dashboard/cards', ['owner', 'manager']);
  const { locale, d } = await getI18n();
  const { status } = await searchParams;
  let q = sb.from('cards').select('id, serial, status, batch_label, activated_at, created_at, customers(full_name)')
    .eq('shop_id', shopId).order('created_at', { ascending: false }).limit(300);
  if (status) q = q.eq('status', status);
  const { data: rows } = await q;
  const { data: batches } = await sb.from('cards').select('batch_label').eq('shop_id', shopId).not('batch_label', 'is', null);
  const uniqueBatches = [...new Set((batches ?? []).map((b) => b.batch_label as string))];

  return (
    <div className="space-y-6 animate-rise">
      <h1 className="font-display text-3xl font-semibold">{d.cards}</h1>
      <form action={generateCards} className="card flex flex-wrap items-end gap-3 p-5">
        <div className="w-28"><label className="label">{d.count}</label><input name="count" type="number" min={1} max={500} defaultValue={50} className="field" /></div>
        <div className="min-w-40 flex-1"><label className="label">{d.batch}</label><input name="batch" className="field" placeholder="pilot-01" maxLength={40} /></div>
        <button className="btn-copper">{d.generateCards}</button>
      </form>
      {uniqueBatches.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {uniqueBatches.map((b) => (
            <Link key={b} href={`/dashboard/cards/print?batch=${encodeURIComponent(b)}`} className="chip bg-white px-3 py-1.5 text-sm">🖨 {b}</Link>
          ))}
          <Link href="/dashboard/cards/print?status=unassigned" className="chip bg-ink px-3 py-1.5 text-sm text-bone">🖨 {d.unassignedCards}</Link>
        </div>
      )}
      <div className="flex gap-2">
        {['', 'unassigned', 'active', 'replaced', 'deactivated'].map((s) => (
          <a key={s} href={s ? `?status=${s}` : '?'} className={`chip px-3 py-1.5 text-sm ${status === s || (!status && !s) ? 'bg-ink text-bone' : 'bg-white text-ink-500'}`}>{s || '∗'}</a>
        ))}
      </div>
      {!rows?.length ? <Empty text={d.noData} /> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>{d.serial}</th><th>{d.status}</th><th>{d.customer}</th><th>{d.batch}</th><th>{d.lastVisit}</th><th /></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="font-mono" dir="ltr">{c.serial}</td>
                  <td><span className={`chip ${tone[c.status]}`}>{c.status}</span></td>
                  <td>{(c.customers as unknown as { full_name: string } | null)?.full_name ?? '—'}</td>
                  <td className="text-ink-500">{c.batch_label ?? '—'}</td>
                  <td className="text-ink-500">{fmtDate(locale, c.activated_at)}</td>
                  <td className="text-end">
                    {(c.status === 'active' || c.status === 'unassigned') && (
                      <form action={deactivateCard}><input type="hidden" name="id" value={c.id} /><button className="btn-ghost h-8 px-2 text-xs text-rose">{d.deactivate}</button></form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
