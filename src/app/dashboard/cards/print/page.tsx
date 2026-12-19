import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { qrSvg } from '@/lib/qr';
import { PrintButton } from './PrintButton';

export const metadata = { title: 'Print cards' };

/** Credit-card size (85.6 × 54 mm) printable sheet: 10 per A4 page, with shop branding. */
export default async function PrintCards({ searchParams }: { searchParams: Promise<{ batch?: string; status?: string; latest?: string }> }) {
  const { sb, shopId, membership } = await requireShop('/dashboard/cards', ['owner', 'manager']);
  const { d, locale } = await getI18n();
  const { batch, status, latest } = await searchParams;
  const { data: settings } = await sb.from('shop_settings').select('brand_color').eq('shop_id', shopId).single();
  const { data: lp } = await sb.from('loyalty_programs').select('stamps_required').eq('shop_id', shopId).eq('is_active', true).single();
  let q = sb.from('cards').select('id, token, serial').eq('shop_id', shopId).order('serial', { ascending: !latest });
  if (batch) q = q.eq('batch_label', batch);
  if (status) q = q.eq('status', status);
  else if (!batch) q = q.eq('status', 'unassigned');
  q = q.limit(latest ? Math.min(Number(latest) || 50, 500) : 500);
  const { data: cards } = await q;
  const list = latest ? [...(cards ?? [])].reverse() : cards ?? [];
  const svgs = await Promise.all(list.map((c) => qrSvg(c.token)));
  const color = settings?.brand_color ?? '#C8743A';
  const shop = membership.shops;
  const req = lp?.stamps_required ?? 5;

  return (
    <div>
      <div className="no-print mb-6 flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold">{d.print} · {list.length}</h1>
        <PrintButton label={d.print} />
      </div>
      <style>{`@page { size: A4; margin: 10mm } .bl-card{width:85.6mm;height:54mm;break-inside:avoid}`}</style>
      <div className="grid grid-cols-1 gap-[4mm] sm:grid-cols-2 print:grid-cols-2">
        {list.map((c, i) => (
          <div key={c.id} className="bl-card relative flex overflow-hidden rounded-[3mm] border border-ink/10 bg-bone text-ink">
            <div className="flex flex-1 flex-col justify-between p-[4mm]">
              <div className="flex items-center gap-[2mm]">
                {shop.logo_url
                  ? <img src={shop.logo_url} alt="" className="h-[9mm] w-[9mm] rounded-[2mm] object-cover" />
                  : <span className="grid h-[9mm] w-[9mm] place-items-center rounded-[2mm] font-display text-white" style={{ background: color }}>{shop.name[0]}</span>}
                <div className="leading-tight">
                  <div className="font-display text-[11pt] font-semibold">{shop.name}</div>
                  {shop.name_ar && <div className="text-[8pt] text-ink-500" dir="rtl">{shop.name_ar}</div>}
                </div>
              </div>
              <div className="flex gap-[1.2mm]">
                {Array.from({ length: Math.min(req, 10) }).map((_, k) => (
                  <span key={k} className="h-[4mm] w-[4mm] rounded-full border" style={{ borderColor: color, background: k === req - 1 ? color : 'transparent' }} />
                ))}
              </div>
              <div className="text-[7pt] leading-snug text-ink-500">
                {locale === 'ar' ? `${req} زيارات = خدمة مجانية · امسح الكود لمتابعة أختامك` : `${req} visits = 1 free service · Scan to see your stamps`}
              </div>
            </div>
            <div className="flex w-[30mm] flex-col items-center justify-center gap-[1.5mm] bg-white p-[3mm]">
              <div className="h-[23mm] w-[23mm]" dangerouslySetInnerHTML={{ __html: svgs[i] }} />
              <div className="font-mono text-[7pt] tracking-wider" dir="ltr">{c.serial}</div>
            </div>
            <div className="absolute inset-y-0 start-0 w-[1.2mm]" style={{ background: color }} />
          </div>
        ))}
      </div>
    </div>
  );
}
