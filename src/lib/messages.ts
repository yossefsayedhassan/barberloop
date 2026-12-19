/** Customer-facing Telegram texts (Arabic & English). Pure — unit tested. */
export type Trigger = 'stamp' | 'referral_bonus' | 'return_reminder' | 'reward_redeemed' | 'manual';
export type Vars = { name?: string; friend?: string; stamps?: number; required?: number; bonus?: number; shop?: string; text?: string };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export function stampBar(stamps = 0, required = 5) {
  const f = Math.min(stamps, required);
  return '●'.repeat(f) + '○'.repeat(Math.max(required - f, 0));
}

/** Returns Telegram HTML (parse_mode=HTML). */
export function renderMessage(trigger: Trigger, lang: 'ar' | 'en', v: Vars, shop: string): string {
  const name = esc(v.name), s = v.stamps ?? 0, r = v.required ?? 5, left = Math.max(r - s, 0);
  const bar = stampBar(s, r);
  const head = `<b>${esc(shop)}</b>\n`;
  if (lang === 'ar') {
    switch (trigger) {
      case 'stamp':
        return head + (left === 0
          ? `🎉 مبروك يا ${name}! كملت ${r} أختام — حلاقتك الجاية مجانًا.\n${bar}`
          : `✂️ أهلاً ${name}، اتضاف ختم جديد.\n${bar}  ${s}/${r}\nباقي ${left} على الحلاقة المجانية.`);
      case 'referral_bonus':
        return head + `🎁 ${name}، صاحبك ${esc(v.friend)} زارنا بترشيحك! حصلت على ${v.bonus ?? 1} ختم مكافأة.\n${bar}  ${s}/${r}`;
      case 'return_reminder':
        return head + `💈 وحشتنا يا ${name}! بقالك فترة ما جيتش.\nرصيدك ${s}/${r} — احجز حلاقتك الجاية.`;
      case 'reward_redeemed':
        return head + `⭐ استمتع بخدمتك المجانية يا ${name}! بدأنا كارت جديد: ${s}/${r}.`;
      default:
        return head + esc(v.text);
    }
  }
  switch (trigger) {
    case 'stamp':
      return head + (left === 0
        ? `🎉 Congrats ${name}! You collected ${r} stamps — your next cut is free.\n${bar}`
        : `✂️ Hi ${name}, a new stamp was added.\n${bar}  ${s}/${r}\n${left} more to your free haircut.`);
    case 'referral_bonus':
      return head + `🎁 ${name}, your friend ${esc(v.friend)} visited on your referral! You earned ${v.bonus ?? 1} bonus stamp.\n${bar}  ${s}/${r}`;
    case 'return_reminder':
      return head + `💈 We miss you ${name}! It's been a while.\nYou're at ${s}/${r} — time for your next cut.`;
    case 'reward_redeemed':
      return head + `⭐ Enjoy your free service, ${name}! A new card has started: ${s}/${r}.`;
    default:
      return head + esc(v.text);
  }
}

/** Parses the /start deep-link payload. */
export function parseStart(text: string): { kind: 'card'; token: string } | { kind: 'login'; code: string } | { kind: 'none' } {
  const m = /^\/start(?:@\w+)?\s+(\S+)/.exec(text ?? '');
  if (!m) return { kind: 'none' };
  const p = m[1];
  if (/^c_[A-Za-z0-9_-]{20,61}$/.test(p)) return { kind: 'card', token: p.slice(2) };
  if (/^login_[A-Za-z0-9]{16,40}$/.test(p)) return { kind: 'login', code: p.slice(6) };
  return { kind: 'none' };
}
