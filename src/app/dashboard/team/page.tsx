import { requireShop } from '@/lib/context';
import { getI18n } from '@/lib/locale';
import { errText } from '@/lib/i18n';
import { addEmployee, toggleEmployee } from '../actions';

export const metadata = { title: 'Team' };

export default async function Team({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { sb, shopId, membership } = await requireShop('/dashboard/team', ['owner', 'manager']);
  const { d, locale } = await getI18n();
  const { error } = await searchParams;
  const { data: rows } = await sb.from('employees').select('id, display_name, phone, role, is_active, user_id').eq('shop_id', shopId).order('created_at');
  const roleLabel = { owner: d.owner, manager: d.manager, barber: d.barber } as const;
  return (
    <div className="space-y-6 animate-rise">
      <h1 className="font-display text-3xl font-semibold">{d.team}</h1>
      <form action={addEmployee} className="card grid gap-3 p-5 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
        <div><label className="label">{d.fullName}</label><input name="name" className="field" required maxLength={80} /></div>
        <div><label className="label">{d.phone}</label><input name="phone" className="field" dir="ltr" type="tel" placeholder="01xxxxxxxxx" required /></div>
        <div><label className="label">{d.role}</label>
          <select name="role" className="field">
            <option value="barber">{d.barber}</option>
            {membership.role === 'owner' && <option value="manager">{d.manager}</option>}
          </select>
        </div>
        <button className="btn-copper">{d.addEmployee}</button>
        {error && <p className="text-sm text-rose sm:col-span-4">{errText(d, error)}</p>}
      </form>
      <p className="text-sm text-ink-500">
        {locale === 'ar'
          ? 'يسجّل عضو الفريق دخوله من صفحة تسجيل الدخول بنفس الرقم (كود SMS)، ثم يدخل رمز المحل في الماسح.'
          : 'The team member signs in with this phone number (SMS code), then enters the shop PIN on the scanner.'}
      </p>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>{d.fullName}</th><th>{d.phone}</th><th>{d.role}</th><th>{d.status}</th><th /></tr></thead>
          <tbody>
            {(rows ?? []).map((e) => (
              <tr key={e.id} className={e.is_active ? '' : 'opacity-50'}>
                <td className="font-medium">{e.display_name}</td>
                <td dir="ltr" className="text-ink-500">{e.phone}</td>
                <td>{roleLabel[e.role as keyof typeof roleLabel]}</td>
                <td>{e.user_id ? <span className="chip bg-mint-100 text-mint">{d.active}</span> : <span className="chip bg-bone-200 text-ink-500">invited</span>}</td>
                <td className="text-end">
                  {e.role !== 'owner' && (
                    <form action={toggleEmployee}>
                      <input type="hidden" name="id" value={e.id} /><input type="hidden" name="active" value={String(e.is_active)} />
                      <button className="btn-ghost h-8 px-2 text-xs">{e.is_active ? d.deactivate : d.activate}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
