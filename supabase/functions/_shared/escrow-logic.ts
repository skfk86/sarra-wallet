// منطق عقد الضمان (SarraEscrow) بلا شبكة: يُختبر في test/escrow-logic.test.ts
import { keccak256, toUtf8Bytes, AbiCoder, getAddress, TypedDataEncoder } from 'npm:ethers@6.13.4';
import * as L from './logic.ts';

export const STATE = { None: 0, Open: 1, Paid: 2, Released: 3, Refunded: 4 } as const;
export const ESCROW_ABI = [
  'function deals(bytes32) view returns (address seller, address buyer, uint128 amount, uint128 fee, uint64 openedAt, uint64 paidAt, uint32 payWindow, uint8 state)',
  'function arbiter() view returns (address)',
  'function maxDeal() view returns (uint256)',
  'function releaseBySig(bytes32 id, bytes sig)',
  'function cancelBySig(bytes32 id, bytes sig)',
  'function markPaidBySig(bytes32 id, bytes sig)',
  'function refundExpired(bytes32 id)',
  'function resolveBySig(bytes32 id, bool toBuyer, bytes sig)',
  'function owner() view returns (address)', 'function pendingOwner() view returns (address)', 'function pendingArbiter() view returns (address)',
  'function pendingArbiterAt() view returns (uint64)', 'function feeRecipient() view returns (address)', 'function paused() view returns (bool)',
];

// رقم الطلب على السلسلة: بصمة معرّف الطلب في قاعدتنا
export const orderKey = (orderId: string) => keccak256(toUtf8Bytes('sarra-order:' + orderId));
export const dealIdOf = (orderId: string, sellerEvm: string) =>
  keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [orderKey(orderId), getAddress(sellerEvm)]));

// USDT على BNB Chain بـ 18 خانة، وقاعدتنا بالمايكرو (6 خانات)
export const toUnits18 = (v: string | number) => L.toMicro(v) * 10n ** 12n;

// ما يجب أن يودعه البائع: المبلغ الذي يصل للمشتري + رسوم المنصة فقط (لا رسوم شبكة: الغاز علينا)
// مهلة الدفع في العقد = مهلة الإعلان + 10 دقائق هامشاً (العقد يبدأ العدّ من الإيداع، ونحن من تأكيده)، بين 10 دقائق ويوم
export const RESOLVE_DELAY_S = 24 * 3600;
export const payWindowFor = (payWindowMin: number) => Math.min(86400, Math.max(600, Math.round(Number(payWindowMin) || 15) * 60 + 600));

// المبلغ في العقد = ما يستلمه المشتري، والرسوم في العقد = عمولة المنصة كلها (المخصومة من المشتري + عمولة البائع صاحب الإعلان)،
// فإيداع البائع = الكمية + عمولته (escrowBase)
export function dealTerms(o: { id: string; amount_usdt: unknown; fee_usdt: unknown; seller_fee_usdt?: unknown; seller_payout: string; buyer_payout: string; escrow_pay_window?: unknown }) {
  const fee = String(o.fee_usdt ?? '0'), sfee = String(o.seller_fee_usdt ?? '0');
  return {
    payWindow: Number(o.escrow_pay_window) || 0,
    orderKey: orderKey(o.id), dealId: dealIdOf(o.id, o.seller_payout),
    seller: getAddress(o.seller_payout), buyer: getAddress(o.buyer_payout),
    amount: toUnits18(L.buyerReceives(String(o.amount_usdt), fee)), fee: toUnits18(fee) + toUnits18(sfee),
  };
}

// الصفقة على السلسلة تطابق الطلب تماماً؟ أي اختلاف (مبلغ، مشترٍ، بائع) = لا تمويل
export type ChainDeal = { seller: string; buyer: string; amount: bigint; fee: bigint; openedAt: number; paidAt: number; payWindow: number; state: number };
export function dealMatches(d: Partial<ChainDeal> | null, t: ReturnType<typeof dealTerms>) {
  if (!d) return false;
  return (d.state === STATE.Open || d.state === STATE.Paid) && getAddress(String(d.seller)) === t.seller && getAddress(String(d.buyer)) === t.buyer
    && BigInt(d.amount ?? -1) === t.amount && BigInt(d.fee ?? -1) === t.fee && Number(d.payWindow) === t.payWindow;
}

export const domain = (chainId: number, contract: string) => ({ name: 'SarraEscrow', version: '2', chainId, verifyingContract: getAddress(contract) });
export const RELEASE_TYPES = { Release: [{ name: 'dealId', type: 'bytes32' }] };
export const CANCEL_TYPES = { Cancel: [{ name: 'dealId', type: 'bytes32' }] };
export const PAID_TYPES = { Paid: [{ name: 'dealId', type: 'bytes32' }] };
export const RESOLVE_TYPES = { Resolve: [{ name: 'dealId', type: 'bytes32' }, { name: 'toBuyer', type: 'bool' }] };
export const releaseDigest = (chainId: number, contract: string, dealId: string) => TypedDataEncoder.hash(domain(chainId, contract), RELEASE_TYPES, { dealId });

// ماذا يجب أن يحدث على السلسلة لكل إجراء في قاعدتنا (بلا شبكة: يُختبر وحده).
// role/action/status من الطلب؛ d حالة الصفقة على السلسلة؛ now بالثواني.
// pre = يُنفَّذ قبل تغيير الحالة عندنا (إعلان الدفع)، settle = عند التحرير/الإرجاع، none = لا شيء على السلسلة.
export type Plan = { when: 'none' } | { when: 'pre' | 'settle'; fn: string; sig?: string; signer?: 'seller' | 'buyer' | 'arbiter'; toBuyer?: boolean };
// تواقيع الطرفين المحفوظة مع الطلب: تصلح فقط لهذه الصفقة على هذا العقد، وترسل المال فقط لمن يستحقه حسب العقد،
// فحفظها آمن. بها يُعاد إرسال أي خطوة فشلت (المُمرِّر بلا غاز، الشبكة طاشّة) بدون ما نرجع للمستخدم
export type Stored = { paid?: string | null; release?: string | null; cancel?: string | null };
export function planFor(role: string, action: string, status: string, d: ChainDeal | null, now: number, sig: string, stored: Stored = {}): Plan {
  const st = d ? d.state : STATE.None;
  if (role === 'seller' && action === 'release') return { when: 'settle', fn: 'releaseBySig', sig, signer: 'seller' };
  if (role === 'buyer' && action === 'mark_paid') return { when: 'pre', fn: 'markPaidBySig', sig, signer: 'buyer' };
  if (role === 'buyer' && action === 'cancel' && status !== 'awaiting_deposit') return { when: 'settle', fn: 'cancelBySig', sig, signer: 'buyer' };
  if ((role === 'seller' && action === 'cancel' && status !== 'awaiting_deposit') || (role === 'admin' && action === 'admin_refund' && status === 'funded')) {
    // استرداد البائع بلا توقيع أحد: فقط إن لم يعلن المشتري «دفعت» وانتهت المهلة على السلسلة
    if (st !== STATE.Open) throw new Error(st === STATE.Paid ? 'BUYER_MARKED_PAID' : 'ESCROW_NOT_FUNDED');
    // المشتري وقّع «دفعت» لكنه لم يصل السلسلة بعد (المُمرِّر يعيد إرساله): لا استرداد
    if (stored.paid) throw new Error('BUYER_MARKED_PAID');
    if (now < Number(d!.openedAt) + Number(d!.payWindow)) throw new Error('PAY_WINDOW_OPEN');
    return { when: 'settle', fn: 'refundExpired' };
  }
  if (role === 'admin' && (action === 'admin_release' || action === 'admin_refund')) {
    const toBuyer = action === 'admin_release';
    if (d && st === (toBuyer ? STATE.Released : STATE.Refunded)) return { when: 'settle', fn: 'noop' };
    if (st === STATE.None) throw new Error('ESCROW_NOT_FUNDED');
    if (st !== STATE.Open && st !== STATE.Paid) throw new Error('ESCROW_SETTLED');
    // إعادة محاولة بتوقيع صاحب القرار المحفوظ (البائع حرّر، أو المشتري ألغى) ففشل الإرسال: لا حاجة لحكم ولا لانتظار
    if (toBuyer && stored.release) return { when: 'settle', fn: 'releaseBySig', sig: stored.release, signer: 'seller' };
    if (!toBuyer && stored.cancel) return { when: 'settle', fn: 'cancelBySig', sig: stored.cancel, signer: 'buyer' };
    if (!toBuyer && st === STATE.Open) {
      // استرداد بانتهاء المهلة (لم يعلن المشتري الدفع ولم يوقّعه): لا حاجة لحكم
      if (stored.paid) throw new Error('BUYER_MARKED_PAID');
      if (now >= Number(d!.openedAt) + Number(d!.payWindow)) return { when: 'settle', fn: 'refundExpired' };
      throw new Error('PAY_WINDOW_OPEN');
    }
    if (st !== STATE.Paid) throw new Error('ESCROW_NOT_DISPUTED');
    if (now < Number(d!.paidAt) + RESOLVE_DELAY_S) throw new Error('RESOLVE_TOO_EARLY');
    return { when: 'settle', fn: 'resolveBySig', sig, signer: 'arbiter', toBuyer };
  }
  return { when: 'none' };
}
// عمود حفظ التوقيع لكل خطوة يوقّعها طرف في الصفقة (المشرف يوقّع حكمه في كل مرة)
export function sigColumn(fn: string): 'escrow_paid_sig' | 'escrow_release_sig' | 'escrow_cancel_sig' | null {
  return fn === 'markPaidBySig' ? 'escrow_paid_sig' : fn === 'releaseBySig' ? 'escrow_release_sig' : fn === 'cancelBySig' ? 'escrow_cancel_sig' : null;
}
export const storedOf = (o: Record<string, any>): Stored => ({ paid: o.escrow_paid_sig || null, release: o.escrow_release_sig || null, cancel: o.escrow_cancel_sig || null });

// مهلة الدفع في قاعدتنا لطلب العقد: لا تتجاوز مهلة العقد على السلسلة ناقص 10 دقائق هامشاً.
// العقد يبدأ العدّ من الإيداع، ونحن قد نعرف بالإيداع متأخرين (تطبيق البائع اتقفل)، فلا نعطي المشتري وقتاً ليس عنده
export const CHAIN_MARGIN_S = 600;
export function payDeadlineMs(nowMs: number, windowMin: number, d: { openedAt: number; payWindow: number } | null) {
  const ours = nowMs + (Number(windowMin) || 15) * 60000;
  if (!d || !Number(d.openedAt)) return ours;
  return Math.min(ours, (Number(d.openedAt) + Number(d.payWindow) - CHAIN_MARGIN_S) * 1000);
}

// تقييد تلقائي لمن يخسر نزاعاً (ادّعى الدفع ولم يدفع، أو لم يحرّر بعد استلام المبلغ):
// الأول 7 أيام، الثاني 30 يوماً، الثالث فما فوق سنة. يرجّع وقت نهاية التقييد، ولا يقصّر تقييداً أطول قائماً
export function autoRestrictUntil(disputesLost: number, nowMs: number, current?: string | null) {
  const days = disputesLost >= 3 ? 365 : disputesLost === 2 ? 30 : disputesLost === 1 ? 7 : 0;
  if (!days) return current || null;
  const until = nowMs + days * 86400000, cur = current ? Date.parse(current) : 0;
  return new Date(Math.max(until, isFinite(cur) ? cur : 0)).toISOString();
}

// مراقب إعدادات العقد: أي تغيير في المالك أو المشرف أو عنوان الرسوم أو الإيقاف أو السقف = إشعار فوري للمشرفين.
// مهلة اليومين على تغيير المشرف لا تنفع إلا إن كان هناك من يراقب
export type AdminSnap = { owner: string; pendingOwner: string; arbiter: string; pendingArbiter: string; pendingArbiterAt: string; feeRecipient: string; maxDeal: string; paused: boolean };
const ZERO = '0x0000000000000000000000000000000000000000';
const low = (a: unknown) => String(a || '').toLowerCase();
export function adminAlerts(prev: AdminSnap | null, cur: AdminSnap): string[] {
  const out: string[] = [];
  const changed = (k: keyof AdminSnap) => !prev || low(prev[k]) !== low(cur[k]);
  if (low(cur.pendingArbiter) !== ZERO && changed('pendingArbiter'))
    out.push('⚠️ اقتراح مشرف جديد للعقد: ' + cur.pendingArbiter + ' ينفَّذ بعد ' + new Date(Number(cur.pendingArbiterAt) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC. لو ما إنت، أوقف العقد واقترح مشرفك فوراً');
  if (prev && changed('arbiter')) out.push('⚠️ تغيّر مشرف العقد إلى ' + cur.arbiter);
  if (low(cur.pendingOwner) !== ZERO && changed('pendingOwner')) out.push('عرض ملكية العقد على ' + cur.pendingOwner);
  if (prev && changed('owner')) out.push('انتقلت ملكية العقد إلى ' + cur.owner);
  if (prev && changed('feeRecipient')) out.push('⚠️ تغيّر عنوان رسوم العقد إلى ' + cur.feeRecipient);
  if (prev && changed('paused')) out.push(cur.paused ? 'العقد اتوقف: ما في صفقات جديدة' : 'العقد رجع يشتغل');
  if (prev && changed('maxDeal')) out.push('تغيّر سقف الصفقة في العقد');
  return out;
}

// الطلب يستخدم العقد؟ فقط إن كان مُعدّاً، وعلى BNB Chain، وكان الطرفان ضمن المجرّبين (إن حُدّدت قائمة)
export function useContract(cfg: { contract: string; testers: string[] }, network: string, parties: string[]) {
  if (!cfg.contract || network !== 'BEP20') return false;
  return !cfg.testers.length || parties.every((a) => cfg.testers.includes(a));
}

// الإيداع في العقد (الكمية + عمولة البائع) يجب ألا يتجاوز سقف العقد، وإلا يرفضه العقد ويعلق الطلب بانتظار الإيداع
export function withinMaxDeal(base: string, max: bigint | null) {
  return max !== null && toUnits18(base) <= max;
}
