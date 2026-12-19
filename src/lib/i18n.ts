export type Locale = 'ar' | 'en';
export const LOCALES: Locale[] = ['ar', 'en'];
export const DEFAULT_LOCALE: Locale = 'ar';
export const dir = (l: Locale) => (l === 'ar' ? 'rtl' : 'ltr');

const en = {
  brand: 'BarberLoop',
  tagline: 'Loyalty cards your clients actually keep.',
  switchLang: 'العربية',
  // auth
  login: 'Sign in', phone: 'Phone number', phoneHint: '01xxxxxxxxx', sendCode: 'Send code', code: '6-digit code',
  verify: 'Verify', logout: 'Sign out', codeSent: 'We sent a code by SMS to', changeNumber: 'Change number',
  // scanner
  scanner: 'Scanner', enterPin: 'Enter shop PIN', pinWrong: 'Wrong PIN', unlock: 'Unlock',
  pointCamera: 'Point the camera at the card', cameraDenied: 'Camera unavailable — search manually',
  searchPlaceholder: 'Name, phone, member code or card #', search: 'Search', addStamp: 'Add stamp',
  redeem: 'Redeem free service', registerCustomer: 'Register new customer', newCard: 'New card — register the client',
  fullName: 'Full name', whatsapp: 'Mobile number', referredBy: 'Referred by (phone, code or card #) — optional',
  whatsappOptIn: 'Send Telegram updates (after the client connects)', save: 'Save', cancel: 'Cancel', scanNext: 'Scan next',
  stampAdded: 'Stamp added', rewardRedeemed: 'Reward redeemed', rewardReady: 'Free service unlocked!',
  stampsOf: (a: number, b: number) => `${a} of ${b} stamps`, remaining: (n: number) => `${n} more to a free service`,
  visits: 'Visits', member: 'Member', torch: 'Torch',
  // errors
  err_duplicate_scan: 'Already stamped moments ago — duplicate prevented.',
  err_card_not_found: 'This card does not belong to your shop.', err_card_unassigned: 'Card not registered yet.',
  err_card_inactive: 'This card was deactivated or replaced.', err_card_not_available: 'Card is already assigned.',
  err_customer_exists: 'A customer with this phone already exists.', err_customer_not_found: 'Customer not found.',
  err_referrer_not_found: 'Referrer not found in this shop.', err_not_enough_stamps: 'Not enough stamps yet.',
  err_shop_inactive: 'This shop is suspended. Contact BarberLoop.', err_invalid_phone: 'Enter a valid Egyptian mobile number.',
  err_invalid_name: 'Enter the client’s name.', err_pin_locked: 'Too many attempts. Try again in 15 minutes.',
  err_pin_not_set: 'Ask the owner to set a scanner PIN in Settings.', err_forbidden: 'You don’t have permission.',
  err_no_active_program: 'No active loyalty program.', err_unknown: 'Something went wrong. Try again.',
  err_rate_limited: 'Slow down a little and try again.',
  // dashboard
  overview: 'Overview', customers: 'Customers', cards: 'QR cards', team: 'Team', settings: 'Settings', referrals: 'Referrals',
  totalCustomers: 'Customers', todayVisits: 'Today’s visits', totalStamps: 'Stamps given', redemptions: 'Rewards redeemed',
  rewardsReady: 'Rewards waiting', inactive30: 'Away 30+ days', activeCards: 'Active cards', unassignedCards: 'Cards in stock',
  last14: 'Visits — last 14 days', topReferrers: 'Top referrers', openScanner: 'Open scanner',
  generateCards: 'Generate cards', count: 'Quantity', batch: 'Batch label', print: 'Print', deactivate: 'Deactivate',
  status: 'Status', serial: 'Serial', customer: 'Customer', lastVisit: 'Last visit', stamps: 'Stamps', actions: 'Actions',
  addEmployee: 'Add team member', role: 'Role', owner: 'Owner', manager: 'Manager', barber: 'Barber', active: 'Active',
  loyaltyRules: 'Loyalty rules', stampsRequired: 'Stamps for a free service', referralBonus: 'Referral bonus stamps',
  duplicateWindow: 'Duplicate-scan window (seconds)', rewardName: 'Reward name', scannerPin: 'Scanner PIN (4 digits)',
  whatsappSettings: 'Telegram notifications', enableWhatsapp: 'Send Telegram messages to connected customers', reminderDays: 'Return reminder after (days)',
  subscription: 'Subscription', plan: 'Plan', renews: 'Period ends', saved: 'Saved', shopProfile: 'Shop profile',
  shopName: 'Shop name', shopNameAr: 'Arabic name', logoUrl: 'Logo URL (https)', brandColor: 'Brand color', city: 'City',
  createShop: 'Create your shop', onboardingTitle: 'Set up your barbershop', ownerName: 'Your name', slug: 'Short link name',
  noData: 'Nothing here yet.', whatsappLog: 'Telegram log', mockNotice: 'Telegram bot not connected — messages are logged as “mocked”, not sent.',
  // admin
  admin: 'Platform admin', shops: 'Shops', plans: 'Plans & pricing', suspend: 'Suspend', activate: 'Activate',
  totalShops: 'Shops', activeShops: 'Active', inactiveShops: 'Inactive', totalScans: 'Scans', mrr: 'MRR (EGP)',
  price: 'Price (EGP / month)', setupFee: 'Setup fee (EGP)',
  // customer page
  yourCard: 'Your loyalty card', progressTitle: 'Your progress', freeReady: 'Your free service is ready — show this card at the counter.',
  history: 'Visit history', referTitle: 'Bring a friend', referBody: (n: number, code: string) =>
    `Your friend gives your code ${code} on their first visit — you get ${n} bonus stamp${n === 1 ? '' : 's'}.`,
  cardUnassigned: 'This card isn’t activated yet. Hand it to your barber on your next visit.',
  cardInactive: 'This card is no longer active. Ask your barber for help.', notFound: 'Card not found.',
  bonus: 'Referral bonus', visit: 'Visit',
  tgLogin: 'Continue with Telegram', tgStep1: 'Telegram opens our bot — tap Start.', tgStep2: 'Tap “Share my number”. Telegram verifies it for free (no SMS).',
  tgWaiting: 'Waiting for Telegram… finish in the Telegram app, then come back here.', tgOpened: 'Almost there — tap “Share my number” in Telegram.',
  tgExpired: 'This login request expired.', tgRetry: 'Try again', tgMissing: 'Sign-in needs the Telegram bot to be connected. See',
  tgConnect: 'Get my stamps on Telegram', tgConnected: 'Telegram updates are on ✓', tgConnectHint: 'Free — no app to install if you already use Telegram.',
  tgRegisterHint: 'Ask the client to scan their card with their phone camera and tap “Get my stamps on Telegram”.',
};

type Dict = typeof en;

const ar: Dict = {
  brand: 'باربرلوب',
  tagline: 'كارت ولاء يحتفظ به عميلك فعلًا.',
  switchLang: 'English',
  login: 'تسجيل الدخول', phone: 'رقم الموبايل', phoneHint: '01xxxxxxxxx', sendCode: 'إرسال الكود', code: 'الكود (6 أرقام)',
  verify: 'تأكيد', logout: 'خروج', codeSent: 'أرسلنا كود برسالة SMS إلى', changeNumber: 'تغيير الرقم',
  scanner: 'الماسح', enterPin: 'أدخل رمز المحل', pinWrong: 'رمز غير صحيح', unlock: 'فتح',
  pointCamera: 'وجّه الكاميرا نحو الكارت', cameraDenied: 'الكاميرا غير متاحة — ابحث يدويًا',
  searchPlaceholder: 'الاسم أو الموبايل أو كود العضوية أو رقم الكارت', search: 'بحث', addStamp: 'إضافة ختم',
  redeem: 'استبدال الخدمة المجانية', registerCustomer: 'تسجيل عميل جديد', newCard: 'كارت جديد — سجّل العميل',
  fullName: 'الاسم بالكامل', whatsapp: 'رقم الموبايل', referredBy: 'رشّحه (موبايل أو كود أو رقم كارت) — اختياري',
  whatsappOptIn: 'إرسال تحديثات تيليجرام (بعد ربط العميل)', save: 'حفظ', cancel: 'إلغاء', scanNext: 'مسح التالي',
  stampAdded: 'تمت إضافة الختم', rewardRedeemed: 'تم استبدال المكافأة', rewardReady: 'الخدمة المجانية متاحة!',
  stampsOf: (a, b) => `${a} من ${b} أختام`, remaining: (n) => `باقي ${n} للخدمة المجانية`,
  visits: 'الزيارات', member: 'العضو', torch: 'الكشاف',
  err_duplicate_scan: 'تم الختم منذ لحظات — تم منع التكرار.',
  err_card_not_found: 'هذا الكارت لا يتبع محلك.', err_card_unassigned: 'الكارت غير مسجّل بعد.',
  err_card_inactive: 'هذا الكارت موقوف أو تم استبداله.', err_card_not_available: 'الكارت مسجّل لعميل آخر.',
  err_customer_exists: 'يوجد عميل بنفس رقم الموبايل.', err_customer_not_found: 'العميل غير موجود.',
  err_referrer_not_found: 'المُرشِّح غير موجود في هذا المحل.', err_not_enough_stamps: 'الأختام غير كافية بعد.',
  err_shop_inactive: 'هذا المحل موقوف. تواصل مع باربرلوب.', err_invalid_phone: 'أدخل رقم موبايل مصري صحيح.',
  err_invalid_name: 'أدخل اسم العميل.', err_pin_locked: 'محاولات كثيرة. حاول بعد 15 دقيقة.',
  err_pin_not_set: 'اطلب من المالك تعيين رمز الماسح من الإعدادات.', err_forbidden: 'ليس لديك صلاحية.',
  err_no_active_program: 'لا يوجد برنامج ولاء مفعّل.', err_unknown: 'حدث خطأ. حاول مرة أخرى.',
  err_rate_limited: 'تمهّل قليلًا وحاول مرة أخرى.',
  overview: 'نظرة عامة', customers: 'العملاء', cards: 'كروت QR', team: 'الفريق', settings: 'الإعدادات', referrals: 'الترشيحات',
  totalCustomers: 'العملاء', todayVisits: 'زيارات اليوم', totalStamps: 'الأختام الممنوحة', redemptions: 'المكافآت المستبدلة',
  rewardsReady: 'مكافآت في الانتظار', inactive30: 'غائبون +30 يوم', activeCards: 'كروت مفعّلة', unassignedCards: 'كروت في المخزون',
  last14: 'الزيارات — آخر 14 يوم', topReferrers: 'أكثر المُرشِّحين', openScanner: 'فتح الماسح',
  generateCards: 'إنشاء كروت', count: 'العدد', batch: 'اسم الدفعة', print: 'طباعة', deactivate: 'إيقاف',
  status: 'الحالة', serial: 'الرقم', customer: 'العميل', lastVisit: 'آخر زيارة', stamps: 'الأختام', actions: 'إجراءات',
  addEmployee: 'إضافة عضو', role: 'الدور', owner: 'مالك', manager: 'مدير', barber: 'حلاق', active: 'نشط',
  loyaltyRules: 'قواعد الولاء', stampsRequired: 'عدد الأختام للخدمة المجانية', referralBonus: 'أختام مكافأة الترشيح',
  duplicateWindow: 'مدة منع التكرار (ثانية)', rewardName: 'اسم المكافأة', scannerPin: 'رمز الماسح (4 أرقام)',
  whatsappSettings: 'إشعارات تيليجرام', enableWhatsapp: 'إرسال رسائل تيليجرام للعملاء المرتبطين', reminderDays: 'تذكير العودة بعد (أيام)',
  subscription: 'الاشتراك', plan: 'الباقة', renews: 'نهاية الفترة', saved: 'تم الحفظ', shopProfile: 'بيانات المحل',
  shopName: 'اسم المحل', shopNameAr: 'الاسم بالعربي', logoUrl: 'رابط الشعار (https)', brandColor: 'لون العلامة', city: 'المدينة',
  createShop: 'أنشئ محلك', onboardingTitle: 'إعداد محل الحلاقة', ownerName: 'اسمك', slug: 'اسم الرابط المختصر',
  noData: 'لا يوجد شيء بعد.', whatsappLog: 'سجل تيليجرام', mockNotice: 'بوت تيليجرام غير متصل — تُسجّل الرسائل «mocked» ولا تُرسل.',
  admin: 'إدارة المنصة', shops: 'المحلات', plans: 'الباقات والأسعار', suspend: 'إيقاف', activate: 'تفعيل',
  totalShops: 'المحلات', activeShops: 'نشطة', inactiveShops: 'غير نشطة', totalScans: 'عمليات المسح', mrr: 'الإيراد الشهري (ج.م)',
  price: 'السعر (ج.م / شهر)', setupFee: 'رسوم التجهيز (ج.م)',
  yourCard: 'كارت الولاء الخاص بك', progressTitle: 'تقدّمك', freeReady: 'خدمتك المجانية جاهزة — اعرض هذا الكارت عند الكاشير.',
  history: 'سجل الزيارات', referTitle: 'رشّح صديق', referBody: (n, code) =>
    `صديقك يذكر كودك ${code} في أول زيارة — وتحصل على ${n} ختم مكافأة.`,
  cardUnassigned: 'هذا الكارت غير مفعّل بعد. سلّمه للحلاق في زيارتك القادمة.',
  cardInactive: 'هذا الكارت لم يعد مفعّلًا. اطلب المساعدة من الحلاق.', notFound: 'الكارت غير موجود.',
  bonus: 'مكافأة ترشيح', visit: 'زيارة',
  tgLogin: 'الدخول عبر تيليجرام', tgStep1: 'تيليجرام هيفتح البوت — اضغط Start.', tgStep2: 'اضغط «مشاركة رقمي». تيليجرام بيتحقق من الرقم مجانًا (بدون SMS).',
  tgWaiting: 'في انتظار تيليجرام… كمّل في تطبيق تيليجرام وارجع هنا.', tgOpened: 'خلاص قربنا — اضغط «مشاركة رقمي» في تيليجرام.',
  tgExpired: 'انتهت صلاحية طلب الدخول.', tgRetry: 'حاول مرة أخرى', tgMissing: 'تسجيل الدخول يحتاج ربط بوت تيليجرام. راجع',
  tgConnect: 'وصّلني أختامي على تيليجرام', tgConnected: 'تحديثات تيليجرام مفعّلة ✓', tgConnectHint: 'مجانًا — لو عندك تيليجرام مش محتاج تنزّل حاجة.',
  tgRegisterHint: 'اطلب من العميل يصوّر الكارت بكاميرا موبايله ويضغط «وصّلني أختامي على تيليجرام».',
};

export const dictionaries: Record<Locale, Dict> = { en, ar };
export type { Dict };
export const getDict = (l: Locale): Dict => dictionaries[l] ?? dictionaries[DEFAULT_LOCALE];
export const isLocale = (v: unknown): v is Locale => v === 'ar' || v === 'en';

export function errText(d: Dict, code: string): string {
  const key = `err_${code}` as keyof Dict;
  const v = d[key];
  return typeof v === 'string' ? v : d.err_unknown;
}

export function fmtNumber(l: Locale, n: number) {
  return new Intl.NumberFormat(l === 'ar' ? 'ar-EG' : 'en-EG').format(n);
}
export function fmtDate(l: Locale, iso: string | null | undefined) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }).format(new Date(iso));
}
export function fmtEGP(l: Locale, n: number) {
  return new Intl.NumberFormat(l === 'ar' ? 'ar-EG' : 'en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 }).format(n);
}
