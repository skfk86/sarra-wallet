// منطق سوق P2P الصافي (بدون شبكة ولا قاعدة بيانات) — يُختبر مباشرة بـ Node
// كل انتقال حالة يمر من هنا، والخادم ينفّذه بتحديث ذرّي مشروط بالحالة الحالية

export type Order = {
  id: string;
  seller: string;
  buyer: string;
  status: string;
  amount_usdt: string | number;
  fee_usdt?: string | number;
  pay_deadline?: string | null;
  deposit_expires_at?: string | null;
};

export type Transition = { marked?: boolean; from: string[]; to: string; refund?: boolean; release?: boolean };

// ===== المبالغ بدقة 6 خانات (بدون أخطاء الأرقام العشرية) =====
export function toMicro(v: string | number): bigint {
  const s = String(v).trim();
  if (!/^\d+(\.\d{1,6})?$/.test(s)) throw new Error('BAD_AMOUNT');
  const [w, f = ''] = s.split('.');
  return BigInt(w) * 1000000n + BigInt((f + '000000').slice(0, 6));
}
export function fromMicro(u: bigint): string {
  const w = u / 1000000n, f = (u % 1000000n).toString().padStart(6, '0').replace(/0+$/, '');
  return f ? `${w}.${f}` : `${w}`;
}

// عمولة المنصة من مبلغ المشتري (تبقى في رصيد OxaPay كربح)
export function feeFor(amount: string | number, bps: number): string {
  const fee = toMicro(amount) * BigInt(bps) / 10000n;
  return fromMicro(fee);
}
export function buyerReceives(amount: string | number, fee: string | number): string {
  const r = toMicro(amount) - toMicro(fee);
  if (r <= 0n) throw new Error('FEE_TOO_HIGH');
  return fromMicro(r);
}

// ===== الطلب الموقّع من المحفظة =====
export type SignedMsg = { action: string; params: Record<string, unknown>; address: string; ts: number; nonce: string };
export function parseSignedMessage(message: string, now: number, maxSkewMs = 300000): SignedMsg {
  let m: SignedMsg;
  try { m = JSON.parse(message); } catch { throw new Error('BAD_MESSAGE'); }
  if (!m || typeof m.action !== 'string' || typeof m.address !== 'string') throw new Error('BAD_MESSAGE');
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(m.address)) throw new Error('BAD_ADDRESS');
  if (typeof m.ts !== 'number' || Math.abs(now - m.ts) > maxSkewMs) throw new Error('EXPIRED_REQUEST');
  if (typeof m.nonce !== 'string' || !/^[0-9a-f]{16,64}$/.test(m.nonce)) throw new Error('BAD_NONCE');
  if (typeof m.params !== 'object' || m.params === null) m.params = {};
  return m;
}

// ===== قواعد انتقال الحالة =====
// role: 'buyer' | 'seller' | 'admin'
// محاولة دفع سابقة انقطعت ولا نعرف نتيجتها: قد يكون OxaPay أرسل المال فعلاً.
// لا يُسمح للمشرف بإعادة التحرير/الإرجاع إلا بتأكيد صريح أنه راجع سجل Payouts ولم يجد الدفعة.
// تسجيل «تم الدفع» يدوياً: فقط بعد تأكيد صريح أن الدفعة موجودة في OxaPay، ولصفقة عالقة 10 دقائق على الأقل
// (لا نسجّل صفقة ما زال الخادم يدفعها الآن) أو فاشلة بنتيجة مجهولة. الفشل الصريح من OxaPay يعني أنه لم يُدفع شيء
export function markSettledBlocked(order: { status: string; payout_error?: string | null; updated_at?: string }, action: string, confirmedPaid: unknown, now: number): string | null {
  if (action !== 'admin_mark_released' && action !== 'admin_mark_refunded') return null;
  if (confirmedPaid !== true) return 'PAYOUT_CONFIRM_REQUIRED';
  if (order.status === 'releasing' || order.status === 'refunding') return order.updated_at && now - Date.parse(order.updated_at) >= 600000 ? null : 'STILL_PROCESSING';
  return /^UNKNOWN_RESULT/.test(order.payout_error || '') ? null : 'NOT_ALLOWED';
}
export function payoutRetryBlocked(order: { status: string; payout_error?: string | null }, action: string, confirmedUnpaid: unknown): boolean {
  if (action !== 'admin_release' && action !== 'admin_refund') return false;
  if (order.status !== 'release_failed' && order.status !== 'refund_failed') return false;
  return /^UNKNOWN_RESULT/.test(order.payout_error || '') && confirmedUnpaid !== true;
}

export const MAX_WAITING_PER_OFFER = 2;
// الحالات التي تُحسب في حد الطلبات المفتوحة (3 لكل من يفتح الطلب). النزاع يُحسب بقرار علوش (15 ديسمبر):
// من عنده نزاع لم يُحل لا يفتح طلبات جديدة فوق الحد. يجب أن تطابق ترحيل 036 في القاعدة.
export const MAX_OPEN_ORDERS = 3;
export const LIMIT_OPEN_STATUSES = ['awaiting_deposit', 'funded', 'paid', 'disputed'];

export function transitionFor(order: Order, role: string, action: string, now: number): Transition {
  const st = order.status;
  const late = order.pay_deadline ? now > Date.parse(order.pay_deadline) : false;
  const A = (from: string[], to: string, extra: Partial<Transition> = {}): Transition => {
    if (!from.includes(st)) throw new Error('INVALID_STATE');
    return { from, to, ...extra };
  };
  if (role === 'buyer') {
    if (action === 'cancel') {
      if (st === 'awaiting_deposit') return A(['awaiting_deposit'], 'cancelled');
      // المشتري يلغي بعد حجز البائع ← يُعاد المبلغ للبائع
      return A(['funded'], 'refunding', { refund: true });
    }
    if (action === 'mark_paid') return A(['funded'], 'paid');
    if (action === 'dispute') return A(['paid'], 'disputed');
  }
  if (role === 'seller') {
    if (action === 'cancel') {
      if (st === 'awaiting_deposit') return A(['awaiting_deposit'], 'cancelled');
      // البائع يسترد فقط إن انتهت مهلة الدفع ولم يضغط المشتري "دفعت"
      if (st === 'funded' && late) return A(['funded'], 'refunding', { refund: true });
      throw new Error('PAY_WINDOW_OPEN');
    }
    if (action === 'release') return A(['funded', 'paid'], 'releasing', { release: true });
    if (action === 'dispute') return A(['paid'], 'disputed');
  }
  if (role === 'admin') {
    if (action === 'admin_release') return A(['disputed', 'release_failed'], 'releasing', { release: true });
    // cancelled: إيداع وصل بعد الإلغاء ولم يُعِده الـ webhook (إشعار ضاع أو مبلغ مختلف). الخادم يتأكد من OxaPay قبلها
    if (action === 'admin_refund') return A(['disputed', 'refund_failed', 'funded', 'cancelled'], 'refunding', { refund: true });
    // الدفعة وصلت فعلاً في OxaPay لكن الحالة لم تُحدَّث (انقطاع بعد الدفع، أو «نتيجة مجهولة» تبيّن أنها نجحت):
    // يسجّلها المشرف منتهية بلا أي دفع جديد. لا يُسمح بها إلا لصفقة عالقة في الدفع أو فاشلة بنتيجة مجهولة
    if (action === 'admin_mark_released') return A(['releasing', 'release_failed'], 'released', { marked: true });
    if (action === 'admin_mark_refunded') return A(['refunding', 'refund_failed'], 'refunded', { marked: true });
  }
  throw new Error('NOT_ALLOWED');
}

export function roleOf(order: Order, address: string, admins: string[]): string | null {
  if (address === order.buyer) return 'buyer';
  if (address === order.seller) return 'seller';
  if (admins.includes(address)) return 'admin';
  return null;
}

// تفاصيل بنكك تظهر للمشتري فقط بعد أن يحجز البائع العملة فعلاً
export function canSeeBankDetails(order: Order, address: string, admins: string[]): boolean {
  if (address === order.seller || admins.includes(address)) return true;
  return address === order.buyer && ['funded', 'paid', 'disputed', 'releasing', 'released', 'release_failed'].includes(order.status);
}

// حالة الدفع من OxaPay: نعتبرها مكتملة فقط عند "paid"
export function isPaidStatus(s: unknown): boolean {
  return typeof s === 'string' && s.toLowerCase() === 'paid';
}

// هل يمنع رد OxaPay إلغاء طلب بانتظار الإيداع؟ (إلغاء يدوي بينما الإيداع وصل أو في الطريق = استرداد متأخر يدفع البائع رسومه)
// null = يجوز الإلغاء. DEPOSIT_ARRIVED = مدفوع. DEPOSIT_PENDING = معاملة وصلت وتنتظر التأكيد
export function cancelBlockedByDeposit(info: Record<string, any> | null | undefined): string | null {
  if (!info) return null;
  if (isPaidStatus(info.status)) return 'DEPOSIT_ARRIVED';
  const st = String(info.status || '').toLowerCase();
  if (st === 'paying' || st === 'confirming' || (Array.isArray(info.txs) && info.txs.length > 0)) return 'DEPOSIT_PENDING';
  return null;
}

export function validateOffer(p: Record<string, unknown>, minTrade: number) {
  const num = (k: string) => { const v = Number(p[k]); if (!isFinite(v) || v <= 0) throw new Error('BAD_' + k.toUpperCase()); return v; };
  const price = num('price_sdg'), min = num('min_usdt'), max = num('max_usdt'), amount = num('amount_usdt');
  if (min < minTrade) throw new Error('MIN_TOO_LOW');
  if (max < min) throw new Error('MAX_LT_MIN');
  if (amount < min) throw new Error('AMOUNT_LT_MIN');
  const name = String(p.bankak_name || '').trim(), acct = String(p.bankak_account || '').replace(/\s/g, '');
  if (name.length < 2 || name.length > 60) throw new Error('BAD_BANKAK_NAME');
  if (!/^\d{4,30}$/.test(acct)) throw new Error('BAD_BANKAK_ACCOUNT');
  const win = Number(p.pay_window_min || 15);
  if (![15, 30, 60].includes(win)) throw new Error('BAD_WINDOW');
  const side = p.side === 'buy' ? 'buy' : 'sell';
  return {
    side,
    price_sdg: Math.round(price * 100) / 100,
    min_usdt: fromMicro(toMicro(min.toFixed(6))), max_usdt: fromMicro(toMicro(max.toFixed(6))),
    available_usdt: fromMicro(toMicro(amount.toFixed(6))),
    bankak_name: name, bankak_account: acct, pay_window_min: win
  };
}

// ===== سعر الصرف المرجعي (يحدده المشرف) =====
export type RateSetting = { sdg_per_usdt: number | null; band_pct: number };
export function priceRange(r: RateSetting): { min: number; max: number } | null {
  if (!r || !r.sdg_per_usdt || r.sdg_per_usdt <= 0) return null;
  const band = Math.min(Math.max(Number(r.band_pct) || 0, 0), 50) / 100;
  return { min: Math.round(r.sdg_per_usdt * (1 - band) * 100) / 100, max: Math.round(r.sdg_per_usdt * (1 + band) * 100) / 100 };
}
// لماذا لا يظهر إعلان نشط في السوق؟ نفس شروط p2p_offers (016): BEP20، بائع غير محظور، الكمية ≥ الحد الأدنى، السعر داخل النطاق
export function offerHiddenReason(o: { network?: string; available_usdt: unknown; min_usdt: unknown; price_sdg: unknown }, banned: boolean, range: { min: number; max: number } | null): string | null {
  if (banned) return 'SELLER_BANNED';
  if ((o.network || 'TRC20') !== 'BEP20') return 'NETWORK_TRC20';
  if (Number(o.available_usdt) < Number(o.min_usdt)) return 'BELOW_MIN';
  const pr = Number(o.price_sdg);
  if (range && (pr < range.min || pr > range.max)) return 'PRICE_OUT_OF_RANGE';
  return null;
}
export function checkPrice(price: number, r: RateSetting) {
  const range = priceRange(r);
  if (!range) throw new Error('RATE_NOT_SET');
  if (price < range.min || price > range.max) throw new Error('PRICE_OUT_OF_RANGE');
}
export function validateRateSetting(p: Record<string, unknown>): RateSetting {
  const rate = Number(p.sdg_per_usdt), band = Number(p.band_pct);
  if (!isFinite(rate) || rate <= 0 || rate > 10000000) throw new Error('BAD_RATE');
  if (![1, 2, 3, 5, 10].includes(band)) throw new Error('BAD_BAND');
  return { sdg_per_usdt: Math.round(rate * 100) / 100, band_pct: band };
}

// اسم تلقائي في السوق حتى لا نسأل المستخدم قبل أول عملية
export function defaultNickname(address: string): string {
  return 'مستخدم-' + address.slice(-4);
}

// ===== حدود منع السبام (العدد، والمدة بالثواني) =====
export const LIMITS: Record<string, [number, number]> = {
  req: [60, 60],              // 60 طلباً في الدقيقة لكل محفظة
  typing: [40, 60],           // مؤشر «بيكتب…»: إشارة كل 3 ثوانٍ تقريباً أثناء الكتابة
  chat_image: [10, 600], // صور المحادثة: 10 كل 10 دقائق
  push: [20, 86400],          // تسجيل رمز إشعار: 20 مرة في اليوم
  vault: [300, 86400],        // حفظ نسخة السجل المشفّرة: 300 مرة في اليوم
  offer_create: [5, 86400],   // 5 إعلانات في اليوم
  order_create: [10, 86400],  // 10 طلبات شراء في اليوم
  order_cancel: [5, 86400],   // 5 إلغاءات في اليوم
  message: [30, 3600],        // 30 رسالة في الساعة
  profile: [5, 86400],        // 5 تغييرات اسم في اليوم
  verify: [3, 86400],         // 3 طلبات توثيق في اليوم
  phone_lookup: [30, 86400],  // 30 بحثاً برقم هاتف في اليوم (يمنع تجربة آلاف الأرقام)
  receipt: [10, 86400],       // 10 إيصالات في اليوم
  addr_sarra: [200, 86400],   // 200 سؤالاً يومياً لكل محفظة: هل مرسل تحويلة وردت لي مستخدم صُرّة؟
  id_lookup: [60, 86400],     // 60 بحثاً بالمعرّف في اليوم
  // إنشاء عنوان TRON جديد مجاني، فحد المحفظة وحده يُتجاوز: حد لكل IP وحد عام لكل الخادم
  id_lookup_ip: [100, 86400],
  id_lookup_all: [5000, 86400],
  // المحافظ مجانية، فحد المحفظة وحده لا يمنع حجز الإعلانات بطلبات وهمية من محافظ كثيرة: حد لكل IP.
  // الحدود واسعة لأن مستخدمي شبكات الجوال في السودان يتشاركون IP واحداً (CGNAT)
  order_create_ip: [30, 86400],
  offers_list_ip: [300, 60],
  trader_get_ip: [120, 60]
};
export const MAX_ACTIVE_OFFERS = 3;

// ===== حد إلغاء المشتري بعد إيداع البائع (قرار المالك، 13 ديسمبر) =====
// رسوم الإرجاع تبقى على البائع، لكن المشتري الذي يكرر الإلغاء بعد الإيداع يُوقف عن فتح طلبات جديدة مؤقتاً:
// إلغاءان في 24 ساعة، أو 4 في 7 أيام. كل إلغاء منها يكلّف البائع رسوم الشبكة ويحجز ماله وقتاً.
export const BUYER_FUNDED_CANCEL_LIMITS: [number, number][] = [[2, 86400], [4, 7 * 86400]];
export function buyerCancelBlocked(cancelTimes: (string | number)[], now: number): boolean {
  const ts = cancelTimes.map((t) => typeof t === 'number' ? t : Date.parse(t)).filter((t) => Number.isFinite(t));
  return BUYER_FUNDED_CANCEL_LIMITS.some(([n, sec]) => ts.filter((t) => now - t < sec * 1000).length >= n);
}

// ===== التوثيق (KYC) =====
export function validateKyc(p: Record<string, unknown>) {
  const full_name = String(p.full_name || '').trim().replace(/\s+/g, ' ');
  const phone = String(p.phone || '').replace(/[\s-]/g, '').replace(/^\+?249/, '0');
  const bankak_account = String(p.bankak_account || '').replace(/\s/g, '');
  if (full_name.length < 6 || full_name.split(' ').length < 2 || full_name.length > 60) throw new Error('BAD_FULL_NAME');
  if (!/^0\d{9}$/.test(phone)) throw new Error('BAD_PHONE');
  // التوثيق (بعد 1.0.14) للهوية فقط: حساب بنكك اختياري هنا، ويُضاف مع بقية الطرق في «حساباتي» بالاسم الموثّق
  if (bankak_account && !/^\d{4,30}$/.test(bankak_account)) throw new Error('BAD_BANKAK_ACCOUNT');
  const img = String(p.id_image || '');
  const m = img.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('BAD_ID_IMAGE');
  const bytes = Math.floor(m[1].length * 3 / 4);
  if (bytes < 15000 || bytes > 600000) throw new Error('BAD_ID_IMAGE');
  return { full_name, phone, bankak_account, image_b64: m[1] };
}
export function maskAccount(a: string | null | undefined): string {
  if (!a) return '';
  return '••••' + a.slice(-4);
}

// ===== رصيد البائع على الشبكة =====
export const SELLER_MIN_TRX_SUN = 15000000n; // 15 TRX لرسوم إيداع الضمان
export function checkSellerFunds(usdtMicro: bigint, trxSun: bigint, needUsdt: string | number) {
  if (usdtMicro < toMicro(needUsdt)) throw new Error('INSUFFICIENT_SELLER_USDT');
  if (trxSun < SELLER_MIN_TRX_SUN) throw new Error('SELLER_NEEDS_TRX');
}

// نسبة الإتمام على طريقة Binance: المكتملة ÷ (المكتملة + الإلغاءات)
export function completionRate(completed: number, cancels: number): number | null {
  const total = completed + cancels;
  if (!total) return null;
  return Math.round(completed / total * 1000) / 10;
}

// من الطرف الذي يأخذ الإعلان؟ إعلان بيع ← الآخذ مشترٍ، إعلان شراء ← الآخذ بائع
export function orderParties(offer: { seller: string; side?: string }, taker: string) {
  return offer.side === 'buy' ? { seller: taker, buyer: offer.seller } : { seller: offer.seller, buyer: taker };
}

// رسوم شبكة OxaPay الثابتة لكل إرسال (Payout TRC20 = 1 USDT حسب صفحة الأسعار)
// يدفعها المشتري مع العمولة عند التحرير، ويُخصم من المبلغ المُعاد للبائع عند الإلغاء بعد الإيداع
export function tradeFee(amount: string | number, bps: number, netFee: string | number): string {
  return fromMicro(toMicro(feeFor(amount, bps)) + toMicro(netFee));
}
// عمولة المنصة على صاحب الإعلان فقط (قرار المالك 2026-12-20)، والطرف المنفّذ بلا عمولة:
// - إعلان بيع: البائع صاحب الإعلان يودع الكمية + العمولة، والمشتري يستلم الكمية ناقص رسوم الشبكة فقط.
// - إعلان شراء: المشتري صاحب الإعلان تُخصم العمولة من استلامه، والبائع المنفّذ يودع الكمية فقط.
// fee_usdt = ما يُخصم من المشتري، seller_fee_usdt = ما يدفعه البائع فوق الكمية. رسوم الشبكة (إن وُجدت) على المشتري كما كانت.
export function orderFees(amount: string | number, bps: number, netFee: string | number, side: string): { fee_usdt: string; seller_fee_usdt: string } {
  if (side === 'sell') return { fee_usdt: fromMicro(toMicro(netFee)), seller_fee_usdt: feeFor(amount, bps) };
  return { fee_usdt: tradeFee(amount, bps, netFee), seller_fee_usdt: '0' };
}
// ما يحجزه الضمان من البائع: الكمية + عمولته إن كان صاحب إعلان البيع
export function escrowBase(o: { amount_usdt: unknown; seller_fee_usdt?: unknown }): string {
  return fromMicro(toMicro(String(o.amount_usdt)) + toMicro(String(o.seller_fee_usdt ?? 0)));
}
export function refundAmount(amount: string | number, netFee: string | number): string {
  const r = toMicro(amount) - toMicro(netFee);
  if (r <= 0n) throw new Error('FEE_TOO_HIGH');
  return fromMicro(r);
}

// ===== الإرسال برقم الهاتف =====
// يقبل 0912345678 أو +249912345678 أو 249 912 345 678 والأرقام العربية، ويعيد الصيغة المحلية 0XXXXXXXXX
export function normalizePhone(v: unknown): string {
  const s = String(v ?? '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[\s\-()]/g, '').replace(/^00/, '+');
  const n = s.replace(/^\+?249/, '0');
  if (!/^0\d{9}$/.test(n)) throw new Error('BAD_PHONE');
  return n;
}
// "محمد أحمد علي" ← "محمد أ•••" : يكفي ليتأكد المرسل، ولا يكشف الاسم كاملاً
export function maskName(full: string | null | undefined): string {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '•••';
  return parts[0] + (parts[1] ? ' ' + parts[1].charAt(0) + '•••' : '');
}
export function maskPhone(p: string | null | undefined): string {
  const s = String(p || '');
  return s.length >= 7 ? s.slice(0, 3) + '•••' + s.slice(-3) : '';
}

// الإيداع يُقبل فقط إن طابق الطلب: الحالة مدفوعة، والعملة USDT، والمبلغ لا يقل عن مبلغ الصفقة، ورقم الطلب نفسه
export function paymentMatches(info: Record<string, any> | null | undefined, order: { id: string; amount_usdt: string | number; seller_fee_usdt?: unknown }): boolean {
  if (!info || !isPaidStatus(info.status)) return false;
  // رقم الطلب إلزامي: كان ردّ بلا رقم طلب يُقبل
  if (info.order_id == null || String(info.order_id) !== String(order.id)) return false;
  const cur = String(info.currency || 'USDT').toUpperCase();
  if (cur !== 'USDT') return false;
  const amt = Number(info.amount);
  const base = escrowBase(order); // الكمية + عمولة البائع إن كان صاحب إعلان البيع
  if (!isFinite(amt) || amt + 0.000001 < Number(base)) return false;
  // ما وصل فعلاً (مجموع المعاملات) لا يقل عن مبلغ الطلب، حتى لو قَبِل OxaPay دفعاً ناقصاً
  const got = receivedMicro(info);
  if (got === null) return false;
  const need = microFloor(base);
  if (got !== undefined && (need === null || got + 1n < need)) return false;
  return true;
}

// يوحّد رقماً إلى 6 خانات (قطع لا تقريب لأعلى). null إن لم يكن رقماً صالحاً
function microFloor(v: unknown): bigint | null {
  const n = Number(v); if (!isFinite(n) || n < 0) return null;
  try { return toMicro((Math.floor(n * 1e6) / 1e6).toFixed(6)); } catch { return null; }
}

// مجموع ما وصل فعلاً في معاملات فاتورة OxaPay (txs[].amount) بوحدات المليون.
// undefined: لا معاملات في الرد (نكتفي بمبلغ الفاتورة كما كان، وتغطية الدفع الناقص مضبوطة على 0 في OxaPay).
// null: رد مريب (معاملة بعملة أخرى أو مبلغ غير صالح، أو تغطية دفع ناقص مفعّلة بلا معاملات) فيُرفض.
export function receivedMicro(info: Record<string, any>): bigint | null | undefined {
  const cov = Number(info.under_paid_coverage || 0);
  const txs = Array.isArray(info.txs) ? info.txs : [];
  if (!txs.length) return isFinite(cov) && cov > 0 ? null : undefined;
  let sum = 0n;
  for (const tx of txs) {
    if (!tx || typeof tx !== 'object') return null;
    const st = String(tx.status || '').toLowerCase();
    if (st === 'failed' || st === 'rejected' || st === 'expired') continue;
    if (String(tx.currency || info.currency || 'USDT').toUpperCase() !== 'USDT') return null;
    const m = microFloor(tx.received_amount ?? tx.amount); if (m === null) return null;
    sum += m;
  }
  return sum;
}

// ===== إيصالات بنكك =====
// الحد لكل طرف في الطلب (المشتري 3 والبائع 3)، ويفرضه أيضاً قيد في القاعدة (029) ضد الرفع المتزامن
export const MAX_RECEIPTS = 3;
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => String.fromCharCode(b[0], b[1], b[2], b[3]) === 'RIFF' && String.fromCharCode(b[8], b[9], b[10], b[11]) === 'WEBP'
};
// النوع يُحدَّد من محتوى الملف نفسه (البايتات الأولى)، لا من الاسم أو التصريح فقط
export function validateReceipt(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('BAD_RECEIPT_TYPE');
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length < 10000) throw new Error('RECEIPT_TOO_SMALL');
  if (bytes.length > 2097152) throw new Error('RECEIPT_TOO_LARGE');
  if (!MAGIC[m[1]](bytes)) throw new Error('BAD_RECEIPT_TYPE');
  return { mime: m[1], bytes };
}
// صورة في محادثة الصفقة (1.0.24): يضغطها التطبيق لحوالي 200 كيلوبايت. JPEG أو WebP فقط، والنوع من البايتات نفسها
export const CHAT_IMAGE_MAX = 307200;   // 300 كيلوبايت: هامش فوق هدف التطبيق
export const CHAT_IMAGES_PER_ORDER = 20; // لكل طرف في الصفقة
export function validateChatImage(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('BAD_IMAGE');
  if (m[2].length > Math.ceil(CHAT_IMAGE_MAX / 3) * 4 + 4) throw new Error('IMAGE_TOO_LARGE');
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length < 1000) throw new Error('BAD_IMAGE');
  if (bytes.length > CHAT_IMAGE_MAX) throw new Error('IMAGE_TOO_LARGE');
  if (!MAGIC[m[1]](bytes)) throw new Error('BAD_IMAGE');
  return { mime: m[1], bytes };
}
// من يرسل صورة: طرفا الصفقة والمشرف، والمحادثة مفتوحة (المشرف حتى بعد الإغلاق، كالرسائل)
export function canSendChatImage(order: Order, role: string | null): boolean {
  if (role === 'admin') return true;
  if (role !== 'buyer' && role !== 'seller') return false;
  return !['cancelled', 'released', 'refunded'].includes(order.status);
}
// المشتري: إيصال تحويل بنكك أثناء الصفقة والنزاع. البائع: دليل (كشف حساب) في النزاع فقط
export function canUploadReceipt(order: Order, role: string | null): boolean {
  if (role === 'buyer') return ['funded', 'paid', 'disputed'].includes(order.status);
  if (role === 'seller') return order.status === 'disputed';
  return false;
}
export function canViewReceipts(role: string | null): boolean {
  return role === 'seller' || role === 'admin' || role === 'buyer';
}
// من يرى أي دليل: المشرف الكل، البائع أدلة المشتري وأدلته، المشتري أدلته فقط (كشف حساب البائع خاص به وبالمشرف)
export function visibleReceipt(role: string | null, uploader: string, order: Order, me: string): boolean {
  if (role === 'admin') return true;
  if (role === 'seller') return uploader === order.buyer || uploader === me;
  if (role === 'buyer') return uploader === me;
  return false;
}

export function isEvmAddr(a: unknown): boolean {
  return typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a);
}

// معرّف صُرّة: 8 أرقام لا يبدأ بصفر (رقم الهاتف يبدأ بصفر فلا تداخل). يقبل المسافات والأرقام العربية
export function normalizeSarraId(v: unknown): number {
  const s = String(v ?? '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[\s\-#@]/g, '');
  if (!/^[1-9]\d{7}$/.test(s)) throw new Error('BAD_ID');
  return Number(s);
}

// ===== ضمان BEP20 =====
export const SELLER_MIN_BNB_WEI = 50000000000000n; // 0.00005 BNB: إيداعين أو تلاتة (approve + open ≈ 0.00001–0.00002 BNB للإيداع)
export function fromWei(w: bigint): string { return (Number(w / 1000000000000n) / 1e6).toString(); }
export function checkSellerFundsBep(usdtMicro: bigint, bnbWei: bigint, needUsdt: string | number) {
  if (usdtMicro < toMicro(needUsdt)) throw new Error('INSUFFICIENT_SELLER_USDT');
  if (bnbWei < SELLER_MIN_BNB_WEI) throw new Error('SELLER_NEEDS_BNB');
}
// عنوان الدفع: TRC20 = عنوان TRON نفسه، BEP20 = العنوان المحفوظ لحظة إنشاء الصفقة
// ===== حارس الدفع من الضمان (تحرير أو إرجاع) =====
// صف الطلب في القاعدة لا يكفي دليلاً: من يكتب في القاعدة يستطيع تغيير المبلغ والعنوان والحالة.
// لذلك قبل أي دفع نسأل OxaPay (مصدر خارج القاعدة) عن إيداع هذا الطلب، ونرفض إن لم يتطابق. أي شك = لا دفع.
// يعيد رمز الرفض، أو null إن جاز الدفع. info = رد OxaPay لـ /payment/{deposit_track_id}
export const DEFAULT_MAX_PAYOUT_USDT = '1000';
export function payoutGuard(
  info: Record<string, any> | null | undefined,
  order: { id: string; amount_usdt: string | number; seller_fee_usdt?: unknown; deposit_track_id?: string | null; payout_track_id?: string | null },
  payAmount: string, maxPayout: string,
): string | null {
  if (!order.deposit_track_id) return 'GUARD_NO_DEPOSIT';
  if (order.payout_track_id) return 'GUARD_ALREADY_PAID';                // دُفع لهذا الطلب سابقاً: لا دفع ثانٍ
  // أرقام قد تصل من القاعدة أو OxaPay بخانات أكثر من 6: نوحّدها إلى 6 خانات (قطع لا تقريب لأعلى) قبل المقارنة
  const micro = (v: unknown): bigint | null => { const n = Number(v); if (!isFinite(n) || n < 0) return null; try { return toMicro((Math.floor(n * 1e6) / 1e6).toFixed(6)); } catch { return null; } };
  const pay = micro(payAmount), cap = micro(maxPayout), ord = micro(escrowBase(order)); // المودَع: الكمية + عمولة البائع صاحب الإعلان
  if (pay == null || cap == null || ord == null) return 'GUARD_BAD_AMOUNT';
  if (!(pay > 0n)) return 'GUARD_BAD_AMOUNT';
  if (!(cap > 0n) || pay > cap) return 'GUARD_OVER_CAP';                  // سقف الدفعة الواحدة
  if (pay > ord) return 'GUARD_OVER_ORDER';                               // لا ندفع أكثر مما أودعه البائع
  if (!info) return 'GUARD_UNVERIFIED';                                   // تعذّر سؤال OxaPay
  if (!isPaidStatus(info.status)) return 'GUARD_NOT_PAID';
  if (String(info.currency || '').toUpperCase() !== 'USDT') return 'GUARD_CURRENCY';
  // ربط إلزامي بالطلب نفسه من سجل OxaPay (رقم الطلب أُرسل لـ OxaPay عند إنشاء الإيداع ولا تغيّره القاعدة)
  if (info.order_id == null || String(info.order_id) !== String(order.id)) return 'GUARD_ORDER_MISMATCH';
  if (info.track_id != null && String(info.track_id) !== String(order.deposit_track_id)) return 'GUARD_TRACK_MISMATCH';
  let dep = micro(info.amount); if (dep == null) return 'GUARD_BAD_AMOUNT';
  // المبلغ الذي وصل فعلاً في المعاملات (لا مبلغ الفاتورة وحده): تغطية الدفع الناقص لا تُكمَّل من مال المنصة
  const got = receivedMicro(info); if (got === null) return 'GUARD_BAD_AMOUNT';
  if (got !== undefined && got < dep) dep = got;
  if (dep + 1n < ord) return 'GUARD_UNDERFUNDED';                         // المودَع فعلاً أقل من مبلغ الطلب المخزّن
  if (pay > dep) return 'GUARD_OVER_DEPOSIT';                             // لا ندفع أكثر مما أودعه البائع فعلاً
  return null;
}

// ===== منع إعادة الدفع: سجل دفعات OxaPay (خارج قاعدتنا) =====
// وصف كل دفعة نرسلها: «Sarra P2P release <id>» أو «Sarra P2P refund <id>» أو «Sarra P2P late deposit refund <id>».
// نستخرج رقم الطلب بمطابقة كاملة للوصف (لا احتواء)، فلا يتطابق الطلب 12 مع 123.
const PAYOUT_DESC = /^Sarra P2P (?:release|refund|late deposit refund) (\S+)$/;
export function payoutDescription(kind: 'release' | 'refund' | 'late_refund', orderId: string): string {
  return 'Sarra P2P ' + (kind === 'late_refund' ? 'late deposit refund' : kind) + ' ' + orderId;
}
export function orderIdOfPayout(desc: unknown): string | null {
  const m = PAYOUT_DESC.exec(String(desc ?? '').trim()); return m ? m[1] : null;
}
// حالات تعني أن الدفعة لم تُرسل. أي حالة أخرى (معلّقة أو جارية أو مؤكدة أو غير معروفة) تُعدّ دفعة قائمة
const PAYOUT_DEAD = new Set(['canceled', 'cancelled', 'rejected']);
// أول دفعة قائمة لهذا الطلب (تحرير أو إرجاع) في صفحة من سجل OxaPay، أو null
export function payoutForOrder(list: unknown, orderId: string): Record<string, any> | null {
  if (!Array.isArray(list)) throw new Error('HISTORY_BAD_RESPONSE');
  for (const p of list) {
    if (!p || orderIdOfPayout((p as any).description) !== String(orderId)) continue;
    if (PAYOUT_DEAD.has(String((p as any).status || '').toLowerCase())) continue;
    return p as Record<string, any>;
  }
  return null;
}
// يمرّ على كل صفحات السجل منذ إنشاء الطلب (بالتاريخ فقط، بلا فلتر مبلغ). أي خطأ أو رد غير مفهوم يرمي استثناءً = لا دفع.
// fetchPage(page) يعيد data من GET /payout: { list, meta: { page, last_page } }
export async function findPayoutForOrder(orderId: string, fetchPage: (page: number) => Promise<any>, maxPages = 50): Promise<Record<string, any> | null> {
  for (let page = 1; ; page++) {
    if (page > maxPages) throw new Error('HISTORY_TOO_LONG');
    const d = await fetchPage(page);
    const hit = payoutForOrder(d?.list, orderId); if (hit) return hit;
    const last = Number(d?.meta?.last_page);
    if (!Number.isInteger(last) || last < 0) throw new Error('HISTORY_BAD_RESPONSE');
    if (page >= last) return null;
  }
}

export function payoutTarget(o: { network?: string; buyer: string; seller: string; buyer_payout?: string | null; seller_payout?: string | null }, kind: 'release' | 'refund'): string {
  const t = kind === 'release' ? (o.buyer_payout || o.buyer) : (o.seller_payout || o.seller);
  if ((o.network || 'TRC20') === 'BEP20' ? !isEvmAddr(t) : !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(t)) throw new Error('BAD_PAYOUT_ADDRESS');
  return t;
}

// البائع يدفع رسوم بوابة الضمان فوق المبلغ (OxaPay ≈ 2%: إيداع 10 = 10.2)، فنشترط هامشاً 2.5% في رصيده (2% + احتياط لتقلبها)
export const ESCROW_FEE_BUFFER_BPS = 250n;
export function withEscrowFee(amount: string | number): bigint {
  const m = toMicro(amount); return m + m * ESCROW_FEE_BUFFER_BPS / 10000n;
}
// ما يلزم في محفظة البائع ليودع صفقة: الكمية + عمولته (sellerFeeBps، صفر للبائع المنفّذ لإعلان شراء)،
// وفوقهما هامش بوابة OxaPay إن لم يكن الإيداع في عقد الضمان (العقد يحجز الكمية + العمولة بالضبط، والغاز بـ BNB)
export function sellerNeed(amount: string | number, sellerFeeBps: number, viaContract: boolean): bigint {
  const base = toMicro(amount) + toMicro(feeFor(amount, sellerFeeBps));
  return viaContract ? base : base + base * ESCROW_FEE_BUFFER_BPS / 10000n;
}
// أكبر كمية يمكن عرضها للبيع من رصيد usdtMicro (مقرّبة لأسفل لأقرب سنت) بحيث sellerNeed <= الرصيد
export function maxSellable(usdtMicro: bigint, sellerFeeBps: number, viaContract: boolean): string {
  if (usdtMicro <= 0n) return '0';
  const buf = viaContract ? 10000n : 10000n + ESCROW_FEE_BUFFER_BPS;
  let x = usdtMicro * 100000000n / ((10000n + BigInt(sellerFeeBps)) * buf);
  x -= x % 10000n;
  while (x > 0n && sellerNeed(fromMicro(x), sellerFeeBps, viaContract) > usdtMicro) x -= 10000n;
  return fromMicro(x > 0n ? x : 0n);
}

// ===== شبكة تداول P2P: BNB Smart Chain (BEP20) فقط للصفقات الجديدة =====
// الطلبات القديمة على TRC20 تُكمل مسارها (تحرير/استرداد) ولا نغيّر آلية تسويتها.
export const P2P_NETWORKS = ['BEP20'] as const;
export function requireP2pNetwork(requested: unknown): 'BEP20' {
  if (requested == null || requested === '' || requested === 'BEP20') return 'BEP20';
  throw new Error('NETWORK_NOT_SUPPORTED');
}
export function isTradableOffer(o: { network?: string | null }): boolean {
  return o.network === 'BEP20';
}

// ===== ملخص أرباح العمولة (لوحة الأدمن) =====
// rows: صفقات مكتملة {amount_usdt, fee_usdt, seller_fee_usdt, network, updated_at}. الحساب بالميكرو (6 خانات) بلا أخطاء كسور
export function earningsSummary(rows: any[], netFee: (n: string, row?: any) => string | number, now: number) {
  const win: Record<string, number> = { today: 0, d7: 7, d30: 30, all: -1 };
  const startToday = new Date(now); startToday.setUTCHours(0, 0, 0, 0);
  const out: Record<string, { trades: number; volume: string; commission: string; net_fees: string }> = {};
  for (const k of Object.keys(win)) {
    const since = k === 'today' ? startToday.getTime() : win[k] < 0 ? -Infinity : now - win[k] * 86400000;
    let n = 0, vol = 0n, com = 0n, nf = 0n;
    for (const r of rows) {
      const t = Date.parse(r.updated_at); if (!(t >= since)) continue;
      const fee = toMicro(r.fee_usdt || 0), net = toMicro(netFee(r.network || 'TRC20', r));
      n++; vol += toMicro(r.amount_usdt || 0);
      const c = fee - net; com += (c > 0n ? c : 0n) + toMicro(String(r.seller_fee_usdt || 0)); nf += fee - (c > 0n ? c : 0n);
    }
    out[k] = { trades: n, volume: fromMicro(vol), commission: fromMicro(com), net_fees: fromMicro(nf) };
  }
  return out;
}

// تنظيف رسالة المحادثة قبل حفظها:
// - حروف عكس الاتجاه الخفية (RLO وأخواتها) تجعل «1234» يظهر «4321»: حيلة لتزوير رقم حساب أو مبلغ داخل المحادثة
// - المحارف الصفرية العرض والتحكم تُخفي نصاً أو تكسر العرض
// - رسائل النظام تبدأ بـ📎 وتصدر من الخادم فقط: لا يجوز لمستخدم أن يكتب رسالة تبدو كرسالة نظام («رفع المشتري إيصالاً»)
export const SYS_PREFIX = '📎';
export function cleanChatBody(raw: unknown): string {
  let b = String(raw ?? '').normalize('NFC')
    .replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g, '')
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/\n{3,}/g, '\n\n').trim();
  while (b.startsWith(SYS_PREFIX)) b = b.slice(SYS_PREFIX.length).trim();
  if (!b) throw new Error('EMPTY_MESSAGE');
  if (b.length > 1000) throw new Error('MESSAGE_TOO_LONG');
  return b;
}

// اسم مستعار آمن: بلا محارف خفية أو عكس اتجاه، ولا ينتحل صفة الإدارة أو الدعم أو التطبيق
// (محتال باسم «المشرف» أو «دعم صُرّة» داخل محادثة صفقة = أسهل طريق لإقناع الضحية)
const RESERVED_NICK = /(مشرف|ادمن|أدمن|إدارة|اداره|الإدارة|دعم|الدعم|support|admin|moderator|mod\b|staff|official|رسمي|صر[ةه]|sarra|binance|بينانس|oxapay|بنكك|bankak|نظام|system)/i;
export function cleanNickname(raw: unknown): string {
  const n = String(raw ?? '').normalize('NFC')
    .replace(/[\u202A-\u202E\u2066-\u2069\u200B-\u200F\u061C\u2060\uFEFF\u00AD]/g, '')
    .replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 24) throw new Error('BAD_NICKNAME');
  if (!/^[\p{L}\p{N} _.\-]+$/u.test(n)) throw new Error('BAD_NICKNAME');
  if (RESERVED_NICK.test(n.replace(/[\s_.\-\u064B-\u0652\u0640]/g, ''))) throw new Error('RESERVED_NICKNAME');
  return n;
}

// ===== حالة النشاط في السوق: درجة تقريبية فقط، لا يُكشف وقت الدخول الدقيق =====
export type Presence = 'online' | 'recent' | 'today' | 'away';
export function presence(lastSeen: string | null | undefined, now = Date.now()): Presence {
  const t = lastSeen ? Date.parse(lastSeen) : NaN;
  if (!Number.isFinite(t)) return 'away';
  const m = (now - t) / 60000;
  return m < 5 ? 'online' : m < 60 ? 'recent' : m < 1440 ? 'today' : 'away';
}

// إعلان بيع رصيد صاحبه لا يكفي حتى لأقل صفقة فيه (مع رسوم الضمان): يُوقف تلقائياً ويختفي من السوق
export function offerOutOfFunds(usdtMicro: bigint, minUsdt: string | number, sellerFeeBps = 0, viaContract = false): boolean {
  return usdtMicro < sellerNeed(minUsdt, sellerFeeBps, viaContract);
}
export const OUT_OF_FUNDS_REASON = 'نفد رصيد USDT في محفظتك، فأُوقف الإعلان تلقائياً. اشحن محفظتك ثم أنشئ إعلاناً جديداً';

// ===== سقف الحسابات الجديدة =====
// المشتري الذي لم يكمل NEW_BUYER_TRADES صفقات لا يتجاوز NEW_BUYER_MAX_USDT في الصفقة الواحدة.
// الخطر في P2P على البائع (تحويل بنكك من حساب مسروق أو إيصال مزوّر)، فالسقف على المشتري الجديد وحده
export const NEW_BUYER_TRADES = 3;
export const NEW_BUYER_MAX_USDT = '20';
export function isNewTrader(tradesCompleted: unknown): boolean {
  const n = Number(tradesCompleted); return !Number.isFinite(n) || n < NEW_BUYER_TRADES;
}
export function newBuyerLimitHit(buyerTrades: unknown, amount: unknown): boolean {
  return isNewTrader(buyerTrades) && Number(amount) > Number(NEW_BUYER_MAX_USDT);
}

// ===== اسم المحوِّل =====
// البائع (والمشرف) يرى الاسم الموثّق للمشتري ليطابقه باسم المرسل في تطبيق بنكك قبل التحرير.
// يظهر فقط بعد أن يُحجز المبلغ في الضمان (حين يبدأ المشتري التحويل)، ولا يظهر للمشتري نفسه ولا لغيره
export const BUYER_NAME_STATUSES = ['funded', 'paid', 'disputed', 'releasing', 'released', 'release_failed'];
export function canSeeBuyerName(order: Order, viewer: string, admins: string[]): boolean {
  if (admins.includes(viewer)) return true;
  return viewer === order.seller && BUYER_NAME_STATUSES.includes(order.status);
}

// ===== السمعة (التحسين 6) =====
// زمن التحرير المعتاد: وسيط الدقائق من «حوّلت» (أو من الحجز إن حرّر البائع قبلها) إلى ضغطة التحرير.
// الوسيط لا يتأثر بصفقة شاذة واحدة. أقل من عينتين = لا نعرض رقماً.
export function releaseMinutes(samples: Array<{ from: unknown; at: unknown }>): number | null {
  const mins = samples.map((s) => (Date.parse(String(s.at)) - Date.parse(String(s.from))) / 60000)
    .filter((m) => Number.isFinite(m) && m >= 0 && m < 7 * 24 * 60).sort((a, b) => a - b);
  if (mins.length < 2) return null;
  const mid = mins.length >> 1;
  const med = mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2;
  return Math.max(1, Math.round(med));
}
// التقييم بعد الصفقة: 👍 أو 👎 من كل طرف للآخر، مرة واحدة لكل صفقة مكتملة
export function ratingSummary(rows: Array<{ positive: unknown }>): { up: number; total: number; pct: number | null } {
  const total = rows.length, up = rows.filter((r) => r.positive === true).length;
  return { up, total, pct: total ? Math.round((up / total) * 100) : null };
}
export const RATE_WINDOW_DAYS = 14;
export function canRate(order: Order & { updated_at?: string | null }, me: string, now = Date.now()): boolean {
  if (order.status !== 'released' || (me !== order.buyer && me !== order.seller)) return false;
  const t = Date.parse(String(order.updated_at || ''));
  return !Number.isFinite(t) || now - t <= RATE_WINDOW_DAYS * 864e5;
}
export function rateeOf(order: Order, me: string): string { return me === order.buyer ? order.seller : order.buyer; }

// ===== طرق الدفع في P2P (ديسمبر 2026): زي بايننس، بس أسرع =====
// القائمة ثابتة هنا، والمشرف يشغّل أو يقفل كل طريقة (settings: pay_methods = { on: [...] }).
// بنكك يأخذ رقمه من التوثيق نفسه، والطرق الأخرى يحفظها المستخدم مرة في ملفه (profiles.pay_methods).
// صاحب الحساب في كل الطرق هو الاسم الموثّق نفسه، فتبقى حماية مطابقة الاسم في كل طريقة.
export const PAY_METHODS: Record<string, string> = {
  bankak: 'بنكك', bravo: 'برافو', fawry: 'فوري', ocash: 'أوكاش', mycashi: 'ماي كاشي', bank: 'تحويل بنكي'
};
export const PAY_METHOD_IDS = Object.keys(PAY_METHODS);
export const DEFAULT_PAY_ON = ['bankak', 'bravo'];
export const MAX_SAVED_METHODS = 5;
// الطرق المفعّلة من إعداد المشرف. إعداد ناقص أو فارغ = الافتراضي (لا يُقفل السوق كله بخطأ)
export function payOn(setting: unknown): string[] {
  const on = (setting as { on?: unknown } | null)?.on;
  const list = Array.isArray(on) ? PAY_METHOD_IDS.filter((m) => on.includes(m)) : [];
  return list.length ? list : DEFAULT_PAY_ON.slice();
}
// قائمة المشرف الجديدة: طريقة واحدة على الأقل، ومن القائمة الثابتة فقط
export function cleanPayOn(on: unknown): string[] {
  if (!Array.isArray(on)) throw new Error('BAD_INPUT');
  const list = PAY_METHOD_IDS.filter((m) => on.includes(m));
  if (!list.length) throw new Error('NO_PAY_METHOD');
  return list;
}
// طرق المستخدم المحفوظة (غير بنكك): رقم المحفظة أو الحساب أرقام فقط، طريقة واحدة لكل نوع
export function cleanSavedMethods(list: unknown): Array<{ m: string; acct: string }> {
  if (!Array.isArray(list) || list.length > MAX_SAVED_METHODS) throw new Error('BAD_PAY_METHOD');
  const seen = new Set<string>(), out: Array<{ m: string; acct: string }> = [];
  for (const x of list) {
    const m = String((x as { m?: unknown })?.m || ''), acct = String((x as { acct?: unknown })?.acct || '').replace(/[\s-]/g, '');
    if (m === 'bankak' || !PAY_METHODS[m] || seen.has(m)) throw new Error('BAD_PAY_METHOD');
    if (!/^\d{6,20}$/.test(acct)) throw new Error('BAD_PAY_ACCOUNT');
    seen.add(m); out.push({ m, acct });
  }
  return out;
}
// حساب بنكك في «حساباتي»: undefined = بلا تغيير (تطبيق قديم)، '' أو null = حذف، نص = رقم جديد بنفس الاسم الموثّق
export function cleanBankakUpdate(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const a = String(v).replace(/[\s-]/g, '');
  if (!/^\d{4,30}$/.test(a)) throw new Error('BAD_PAY_ACCOUNT');
  return a;
}
// الطرق التي يملكها المستخدم: بنكك من عمود bankak_account، والباقي من المحفوظ
export function ownedMethods(profile: { bankak_account?: unknown; pay_methods?: unknown }): string[] {
  const own = new Set<string>();
  if (profile?.bankak_account) own.add('bankak');
  for (const x of Array.isArray(profile?.pay_methods) ? profile.pay_methods : []) if (PAY_METHODS[(x as { m: string })?.m]) own.add((x as { m: string }).m);
  return PAY_METHOD_IDS.filter((m) => own.has(m));
}
// طرق الإعلان: من المفعّلة فقط. إعلان البيع: من طرق البائع نفسه (يستلم عليها). إعلان الشراء: الطرق التي يدفع بها صاحبه.
// تطبيق قديم لا يرسل الطرق = بنكك كما كان
// قرار المالك (21 ديسمبر): لا إعلان (بيع ولا شراء) بدون حساب دفع محفوظ، وكل طريقة في الإعلان لازم يكون صاحبه حافظ حسابه فيها
// (البائع يستلم عليها، والمشتري يدفع منها ويطابق البائع اسمه ورقمه)
export function offerPayMethods(req: unknown, side: string, on: string[], owned: string[]): string[] {
  void side;
  if (!owned.length) throw new Error('PAY_METHOD_NOT_SAVED');
  if (req == null) { if (!owned.includes('bankak')) throw new Error('PAY_METHOD_NOT_SAVED'); return ['bankak']; }
  if (!Array.isArray(req)) throw new Error('BAD_PAY_METHOD');
  const list = PAY_METHOD_IDS.filter((m) => req.includes(m));
  if (!list.length || list.length !== new Set(req).size) throw new Error(list.length ? 'BAD_PAY_METHOD' : 'NO_PAY_METHOD');
  if (list.some((m) => !on.includes(m))) throw new Error('PAY_METHOD_OFF');
  if (list.some((m) => !owned.includes(m))) throw new Error('PAY_METHOD_NOT_SAVED');
  return list;
}
// طريقة الطلب: من طرق الإعلان المفعّلة. تطبيق قديم لا يرسلها = بنكك إن كان الإعلان يقبله
export function pickPayMethod(req: unknown, offerMethods: unknown, on: string[]): string {
  const offer = Array.isArray(offerMethods) && offerMethods.length ? offerMethods as string[] : ['bankak'];
  const m = req == null || req === '' ? 'bankak' : String(req);
  if (!PAY_METHODS[m] || !offer.includes(m)) throw new Error('PAY_METHOD_UNAVAILABLE');
  if (!on.includes(m)) throw new Error('PAY_METHOD_OFF');
  return m;
}
// تفاصيل الدفع للطريقة: الاسم الموثّق دائماً، والرقم من التوثيق (بنكك) أو من المحفوظ
export function payDetails(m: string, profile: { full_name?: unknown; bankak_account?: unknown; pay_methods?: unknown }): { name: string; acct: string } | null {
  const name = String(profile?.full_name || '');
  const acct = m === 'bankak' ? String(profile?.bankak_account || '')
    : String(((Array.isArray(profile?.pay_methods) ? profile.pay_methods : []) as Array<{ m: string; acct: string }>).find((x) => x?.m === m)?.acct || '');
  return name && acct ? { name, acct } : null;
}

// ===== عرض التجار الجدد (ترحيل 045) =====
export const PROMO_LIMITS = { slots: [1, 100], days: [1, 366] };
// إعداد العرض من settings.merchant_promo بقيم آمنة: from تاريخ صالح، والأماكن والأيام داخل الحدود
export function promoCfg(v: Record<string, unknown> | null | undefined): { on: boolean; slots: number; days: number; from: string } {
  const n = (x: unknown, d: number, [lo, hi]: number[]) => { const k = Math.round(Number(x)); return Number.isFinite(k) && k >= lo && k <= hi ? k : d; };
  const f = v && typeof v.from === 'string' && !isNaN(Date.parse(v.from)) ? new Date(v.from).toISOString() : '';
  return { on: !!(v && v.on === true && f), slots: n(v?.slots, 10, PROMO_LIMITS.slots), days: n(v?.days, 183, PROMO_LIMITS.days), from: f };
}
export function promoActive(endsAt: unknown, now: number): boolean { const t = Date.parse(String(endsAt)); return Number.isFinite(t) && t > now; }
// الأيام الباقية مقرّبة لأعلى (آخر يوم = 1، لا 0)
export function promoDaysLeft(endsAt: unknown, now: number): number { const t = Date.parse(String(endsAt)); return Number.isFinite(t) && t > now ? Math.ceil((t - now) / 864e5) : 0; }
// مفتاح الهاتف لمنع مكانين لنفس الشخص: نفس صيغة normalizePhone (0912… و+249912… و00249912… = 0912…)، وغيرها أرقامه فقط
export function promoPhone(p: unknown): string {
  try { return normalizePhone(p); } catch { return String(p ?? '').replace(/\D/g, ''); }
}
