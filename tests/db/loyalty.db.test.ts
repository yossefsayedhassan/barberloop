/**
 * Integration tests that execute the REAL Supabase migrations on a real Postgres engine (PGlite)
 * and exercise the loyalty engine, RLS isolation and security rules as different users.
 */
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

let db: PGlite;
const root = join(__dirname, '..', '..');
const U = {
  ownerA: '00000000-0000-0000-0000-0000000000a1',
  barberA: '00000000-0000-0000-0000-0000000000a2',
  ownerB: '00000000-0000-0000-0000-0000000000b1',
  admin: '00000000-0000-0000-0000-0000000000ff',
};
let shopA = '';
let shopB = '';
const cards: { id: string; token: string; serial: string }[] = [];

async function as<T = any>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(uid ? `set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);`
                    : `set role anon; select set_config('request.jwt.claim.sub','',false);`);
  try {
    const r = await db.query<T>(sql, params);
    return r.rows;
  } finally {
    await db.exec('reset role;');
  }
}
async function one<T = any>(uid: string | null, sql: string, params: unknown[] = []) {
  return (await as<Record<string, T>>(uid, sql, params))[0];
}
async function rpc(uid: string | null, fn: string, args: string, params: unknown[] = []) {
  const row = await one(uid, `select public.${fn}(${args}) as r`, params);
  return row.r as any;
}
async function expectErr(p: Promise<unknown>, msg: RegExp) {
  await expect(p).rejects.toThrow(msg);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(readFileSync(join(__dirname, 'supabase-stub.sql'), 'utf8'));
  const dir = join(root, 'supabase', 'migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(dir, f), 'utf8'));
  }
  // sign-ups (auth trigger creates public.users)
  await db.query(`insert into auth.users(id, phone) values ($1,'201001112233'),($2,'+201001112244'),($3,'201005556677'),($4,'201009998877')`,
    [U.ownerA, U.barberA, U.ownerB, U.admin]);
  await db.query(`update public.users set platform_role='super_admin' where id=$1`, [U.admin]);
}, 60_000);

describe('migrations & auth sync', () => {
  it('creates profiles with E.164 phones from auth.users', async () => {
    const r = await db.query<{ phone: string }>(`select phone from public.users order by phone`);
    expect(r.rows.map((x) => x.phone)).toEqual(['+201001112233', '+201001112244', '+201005556677', '+201009998877']);
  });
  it('seeds plans in EGP', async () => {
    const r = await db.query<{ code: string; price_egp: string }>(`select code, price_egp from public.plans order by price_egp`);
    expect(r.rows.map((x) => [x.code, Number(x.price_egp)])).toEqual([['starter', 450], ['pro', 600]]);
  });
});

describe('onboarding', () => {
  it('owner creates a shop with defaults (5 stamps = free haircut, trial)', async () => {
    shopA = await rpc(U.ownerA, 'create_shop', `$1,$2,$3,$4`, ['Cut Lab', 'cut-lab', 'Youssef', 'كت لاب']);
    shopB = await rpc(U.ownerB, 'create_shop', `$1,$2,$3`, ['Fade House', 'fade-house', 'Omar']);
    const lp = await one(U.ownerA, `select stamps_required, referral_bonus_stamps from loyalty_programs where shop_id=$1`, [shopA]);
    expect(lp).toMatchObject({ stamps_required: 5, referral_bonus_stamps: 1 });
    const sub = await one(U.ownerA, `select status, amount_egp from subscriptions where shop_id=$1`, [shopA]);
    expect(sub.status).toBe('trialing');
  });
  it('owner invites a barber by phone; invite links when barber already signed up', async () => {
    await as(U.ownerA, `insert into employees(shop_id, phone, display_name, role) values ($1,'+201001112244','Karim','barber')`, [shopA]);
    // barber signed up earlier → link via a re-run of the linking rule
    await db.query(`update public.employees set user_id = u.id from public.users u where u.phone = employees.phone and employees.user_id is null`);
    const e = await one(U.barberA, `select role, user_id from employees where shop_id=$1 and phone='+201001112244'`, [shopA]);
    expect(e).toMatchObject({ role: 'barber', user_id: U.barberA });
  });
  it('a barber cannot promote himself to owner', async () => {
    const rows = await as(U.barberA, `update employees set role='owner' where user_id=$1 returning id`, [U.barberA]);
    expect(rows).toHaveLength(0);
  });
});

describe('scanner PIN', () => {
  it('only owner/manager can set the PIN; hash is never readable', async () => {
    await expectErr(rpc(U.barberA, 'set_scanner_pin', `$1,$2`, [shopA, '1234']), /forbidden/);
    await rpc(U.ownerA, 'set_scanner_pin', `$1,$2`, [shopA, '4821']);
    await expectErr(as(U.ownerA, `select scanner_pin_hash from shops where id=$1`, [shopA]), /permission denied/);
  });
  it('verifies the PIN and locks after 5 failures', async () => {
    expect(await rpc(U.barberA, 'verify_scanner_pin', `$1,$2`, [shopA, '4821'])).toBe(true);
    for (let i = 0; i < 5; i++) expect(await rpc(U.barberA, 'verify_scanner_pin', `$1,$2`, [shopA, '0000'])).toBe(false);
    await expectErr(rpc(U.barberA, 'verify_scanner_pin', `$1,$2`, [shopA, '4821']), /pin_locked/);
    await expectErr(rpc(U.ownerB, 'verify_scanner_pin', `$1,$2`, [shopA, '4821']), /forbidden/);
  });
});

describe('QR cards', () => {
  it('generates unique, unguessable tokens with sequential serials', async () => {
    const rows = await as<{ id: string; token: string; serial: string }>(U.ownerA, `select * from generate_cards($1, 6, 'pilot-1')`, [shopA]);
    cards.push(...rows);
    expect(rows).toHaveLength(6);
    expect(rows[0].serial).toBe('BL-00001');
    expect(new Set(rows.map((r) => r.token)).size).toBe(6);
    rows.forEach((r) => expect(r.token).toMatch(/^[A-Za-z0-9_-]{24}$/));
    await expectErr(as(U.barberA, `select * from generate_cards($1, 1)`, [shopA]), /forbidden/);
  });
  it('unassigned card lookup tells the barber to register a customer', async () => {
    const r = await rpc(U.barberA, 'lookup_card', `$1`, [`https://app.barberloop.app/c/${cards[0].token}`]);
    expect(r.card.status).toBe('unassigned');
    expect(r.customer).toBeNull();
  });
  it('anonymous visitors see an unassigned card without private data', async () => {
    const r = await rpc(null, 'get_public_card', `$1`, [cards[0].token]);
    expect(r.status).toBe('unassigned');
    expect(r.customer).toBeUndefined();
  });
});

describe('loyalty engine', () => {
  let ahmed = '';
  let ahmedCode = '';
  it('registers a customer on an unassigned card (Egyptian phone normalised)', async () => {
    const r = await rpc(U.barberA, 'register_customer', `$1,$2,$3,$4`, [shopA, 'Ahmed Samir', '0100 123 4567', cards[0].token]);
    ahmed = r.id; ahmedCode = r.member_code;
    expect(r.card_serial).toBe('BL-00001');
    const c = await one(U.barberA, `select phone from customers where id=$1`, [ahmed]);
    expect(c.phone).toBe('+201001234567');
    await expectErr(rpc(U.barberA, 'register_customer', `$1,$2,$3`, [shopA, 'Dup', '+201001234567']), /customer_exists/);
    await expectErr(rpc(U.barberA, 'register_customer', `$1,$2,$3,$4`, [shopA, 'X Y', '01011112222', cards[0].token]), /card_not_available/);
    await expectErr(rpc(U.barberA, 'register_customer', `$1,$2,$3`, [shopA, 'Bad', '12345']), /invalid_phone/);
  });
  it('adds a stamp by scanning, and blocks an accidental double scan', async () => {
    const r = await rpc(U.barberA, 'add_stamp', `$1, null, $2`, [cards[0].token, 'idem-key-0001']);
    expect(r).toMatchObject({ current_stamps: 1, stamps_required: 5, reward_ready: false, replayed: false });
    await expectErr(rpc(U.barberA, 'add_stamp', `$1, null, $2`, [cards[0].token, 'idem-key-0002']), /duplicate_scan/);
  });
  it('replays an idempotent retry without adding a second stamp', async () => {
    const r = await rpc(U.barberA, 'add_stamp', `$1, null, $2`, [cards[0].token, 'idem-key-0001']);
    expect(r).toMatchObject({ replayed: true, current_stamps: 1 });
  });
  it('owner changes rules; barber cannot edit stamps directly', async () => {
    await as(U.ownerA, `update loyalty_programs set duplicate_window_seconds = 0 where shop_id=$1`, [shopA]);
    await expectErr(as(U.barberA, `update customers set current_stamps = 99 where id=$1`, [ahmed]), /permission denied/);
    await expectErr(as(U.barberA, `insert into visits(shop_id, customer_id, stamps_added) values ($1,$2,1)`, [shopA, ahmed]), /permission denied/);
    await expectErr(as(U.barberA, `update loyalty_programs set stamps_required = 1 where shop_id=$1 returning id`, [shopA]).then((r) => { if (!r.length) throw new Error('rls_blocked'); }), /rls_blocked|permission denied/);
  });
  it('reaches the reward after 5 stamps, redeems once, cycle resets', async () => {
    let r: any;
    for (let i = 0; i < 4; i++) r = await rpc(U.barberA, 'add_stamp', `null, $1`, [ahmed]);
    expect(r).toMatchObject({ current_stamps: 5, reward_ready: true });
    await expectErr(rpc(U.barberA, 'redeem_reward', `$1`, ['00000000-0000-0000-0000-000000000000']), /customer_not_found/);
    const red = await rpc(U.barberA, 'redeem_reward', `$1, $2`, [ahmed, 'redeem-key-01']);
    expect(red).toMatchObject({ current_stamps: 0, cycle_number: 1, replayed: false });
    const again = await rpc(U.barberA, 'redeem_reward', `$1, $2`, [ahmed, 'redeem-key-01']);
    expect(again.replayed).toBe(true);
    await expectErr(rpc(U.barberA, 'redeem_reward', `$1, $2`, [ahmed, 'redeem-key-02']), /not_enough_stamps/);
  });
  it('database refuses two redemptions for the same cycle even if called directly', async () => {
    await expectErr(db.query(`insert into public.redemptions(shop_id, customer_id, stamps_spent, cycle_number) values ($1,$2,5,1)`, [shopA, ahmed]),
      /duplicate key|unique/);
  });
  it('customer links Telegram from the card (bot webhook, service role); anon/staff cannot', async () => {
    await expectErr(rpc(U.barberA, 'link_telegram', `$1, 555`, [cards[0].token]), /permission denied/);
    const r = (await db.query<{ r: any }>(`select public.link_telegram($1, 900001) r`, [cards[0].token])).rows[0].r;
    expect(r).toMatchObject({ ok: true, first_name: 'Ahmed', stamps: 0, required: 5 });
    const bad = (await db.query<{ r: any }>(`select public.link_telegram('nope', 1) r`)).rows[0].r;
    expect(bad.ok).toBe(false);
  });
  it('referral: friend’s first stamp gives the referrer a bonus stamp and queues Telegram', async () => {
    const friend = await rpc(U.barberA, 'register_customer', `$1,$2,$3,$4,$5`, [shopA, 'Mostafa Adel', '01112223344', cards[1].token, ahmedCode]);
    await db.query(`select public.link_telegram($1, 900002)`, [cards[1].token]);
    expect(friend.referred_by).toBe(ahmed);
    const r = await rpc(U.barberA, 'add_stamp', `$1`, [cards[1].token]);
    expect(r.referral_qualified).toBe(true);
    const a = await one(U.barberA, `select current_stamps from customers where id=$1`, [ahmed]);
    expect(a.current_stamps).toBe(1);
    const msgs = await as(U.ownerA, `select trigger, status, chat_id, variables from telegram_messages where shop_id=$1 order by created_at`, [shopA]);
    expect(msgs.map((m: any) => m.trigger).sort()).toEqual(['referral_bonus', 'stamp']);
    expect(msgs.every((m: any) => m.status === 'queued')).toBe(true);   // queued, never faked as sent
    expect(msgs.find((m: any) => m.trigger === 'referral_bonus')).toMatchObject({ chat_id: 900001, variables: { name: 'Ahmed', friend: 'Mostafa', bonus: 1 } });
    // second stamp of the friend must not pay the referrer again
    await rpc(U.barberA, 'add_stamp', `$1`, [cards[1].token]);
    const a2 = await one(U.barberA, `select current_stamps from customers where id=$1`, [ahmed]);
    expect(a2.current_stamps).toBe(1);
  });
  it('referrer can be given as the printed card serial', async () => {
    const r = await rpc(U.barberA, 'register_customer', `$1,$2,$3,null,$4`, [shopA, 'Hany Fawzy', '01223334455', 'BL-00001']);
    expect(r.referred_by).toBe(ahmed);
  });
  it('card replacement keeps the customer and history; old card stops working', async () => {
    const old = await one(U.barberA, `select id from cards where token=$1`, [cards[0].token]);
    const r = await rpc(U.barberA, 'replace_card', `$1,$2`, [old.id, cards[2].token]);
    expect(r).toMatchObject({ old_serial: 'BL-00001', new_serial: 'BL-00003' });
    await expectErr(rpc(U.barberA, 'add_stamp', `$1`, [cards[0].token]), /card_inactive/);
    const s = await rpc(U.barberA, 'add_stamp', `$1`, [cards[2].token]);
    expect(s.full_name).toBe('Ahmed Samir');
  });
  it('public customer page shows progress with masked data', async () => {
    const r = await rpc(null, 'get_public_card', `$1`, [cards[2].token]);
    expect(r.status).toBe('active');
    expect(r.customer.first_name).toBe('Ahmed');
    expect(r.customer.phone).toBeUndefined();
    expect(r.program.stamps_required).toBe(5);
    expect(r.visits.length).toBeGreaterThan(0);
    expect(r.referrals_qualified).toBe(1);
    expect(r.customer.telegram_linked).toBe(true);
    expect((await rpc(null, 'get_public_card', `$1`, ['not a token'])).status).toBe('not_found');
  });
  it('owner dashboard stats', async () => {
    const s = await rpc(U.ownerA, 'shop_dashboard_stats', `$1`, [shopA]);
    expect(s.total_customers).toBe(3);
    expect(s.total_redemptions).toBe(1);
    expect(s.today_visits).toBe(8);
    expect(s.series).toHaveLength(14);
    expect(s.top_referrers[0]).toMatchObject({ full_name: 'Ahmed Samir', qualified: 1 });
  });
});

describe('tenant isolation (RLS)', () => {
  it('another shop owner sees none of shop A’s data', async () => {
    expect(await as(U.ownerB, `select * from customers where shop_id=$1`, [shopA])).toHaveLength(0);
    expect(await as(U.ownerB, `select * from cards where shop_id=$1`, [shopA])).toHaveLength(0);
    expect(await as(U.ownerB, `select * from visits where shop_id=$1`, [shopA])).toHaveLength(0);
    expect(await as(U.ownerB, `select id from shops where id=$1`, [shopA])).toHaveLength(0);
    await expectErr(rpc(U.ownerB, 'lookup_card', `$1`, [cards[2].token]), /card_not_found/);
    await expectErr(rpc(U.ownerB, 'add_stamp', `$1`, [cards[2].token]), /customer_not_found/);
    await expectErr(rpc(U.ownerB, 'shop_dashboard_stats', `$1`, [shopA]), /forbidden/);
  });
  it('anonymous users cannot read tables at all', async () => {
    await expectErr(as(null, `select * from customers`), /permission denied/);
    await expectErr(rpc(null, 'add_stamp', `$1`, [cards[2].token]), /permission denied/);
  });
  it('a barber cannot read audit logs or message logs; nobody but the server reads login requests', async () => {
    expect(await as(U.barberA, `select * from audit_logs`)).toHaveLength(0);
    expect(await as(U.barberA, `select * from telegram_messages`)).toHaveLength(0);
    await expectErr(as(U.ownerA, `select * from telegram_login_requests`), /permission denied/);
    await expectErr(as(null, `select * from telegram_login_requests`), /permission denied/);
  });
  it('customers without Telegram get no queued messages', async () => {
    const before = (await db.query<{ n: number }>(`select count(*)::int n from public.telegram_messages`)).rows[0].n;
    const c = await rpc(U.barberA, 'register_customer', `$1,$2,$3`, [shopA, 'No Telegram', '01099990000']);
    await rpc(U.barberA, 'add_stamp', `null, $1`, [c.id]);
    const after = (await db.query<{ n: number }>(`select count(*)::int n from public.telegram_messages`)).rows[0].n;
    expect(after).toBe(before);
  });
});

describe('automations', () => {
  it('queues exactly one 30-day return reminder per absence (service role)', async () => {
    await db.query(`update public.customers set last_visit_at = now() - interval '31 days', total_visits = 1, telegram_chat_id = 900003 where shop_id=$1 and full_name='Hany Fawzy'`, [shopA]);
    const n1 = (await db.query<{ n: number }>(`select public.enqueue_inactivity_reminders() n`)).rows[0].n;
    const n2 = (await db.query<{ n: number }>(`select public.enqueue_inactivity_reminders() n`)).rows[0].n;
    expect([n1, n2]).toEqual([1, 0]);
    await expectErr(rpc(U.ownerA, 'enqueue_inactivity_reminders', ''), /permission denied/);
  });
});

describe('super admin', () => {
  it('sees platform stats; owners cannot', async () => {
    const s = await rpc(U.admin, 'platform_stats', '');
    expect(s).toMatchObject({ total_shops: 2, active_shops: 2, total_customers: 4, total_redemptions: 1 });
    await expectErr(rpc(U.ownerA, 'platform_stats', ''), /forbidden/);
  });
  it('suspending a shop stops all stamping', async () => {
    await expectErr(rpc(U.ownerA, 'admin_set_shop_status', `$1,'suspended'`, [shopA]), /forbidden/);
    await rpc(U.admin, 'admin_set_shop_status', `$1,'suspended'`, [shopA]);
    await expectErr(rpc(U.barberA, 'add_stamp', `$1`, [cards[2].token]), /shop_inactive/);
    await rpc(U.admin, 'admin_set_shop_status', `$1,'active'`, [shopA]);
  });
  it('every sensitive action is audit-logged', async () => {
    const r = await db.query<{ action: string }>(`select distinct action from public.audit_logs order by 1`);
    expect(r.rows.map((x) => x.action)).toEqual(expect.arrayContaining(
      ['shop.created', 'scanner.pin_changed', 'scanner.pin_failed', 'cards.generated', 'customer.registered',
       'stamp.added', 'reward.redeemed', 'card.replaced', 'admin.shop_status', 'customer.telegram_linked']));
  });
});
