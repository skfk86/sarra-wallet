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
export function planFor(role: string, action: string, status: string, d: ChainDeal | null, now: number, sig: string): Plan {
  const st = d ? d.state : STATE.None;
  if (role === 'seller' && action === 'release') return { when: 'settle', fn: 'releaseBySig', sig, signer: 'seller' };
  if (role === 'buyer' && action === 'mark_paid') return { when: 'pre', fn: 'markPaidBySig', sig, signer: 'buyer' };
  if (role === 'buyer' && action === 'cancel' && status !== 'awaiting_deposit') return { when: 'settle', fn: 'cancelBySig', sig, signer: 'buyer' };
  if ((role === 'seller' && action === 'cancel' && status !== 'awaiting_deposit') || (role === 'admin' && action === 'admin_refund' && status === 'funded')) {
    // استرداد البائع بلا توقيع أحد: فقط إن لم يعلن المشتري «دفعت» وانتهت المهلة على السلسلة
    if (st !== STATE.Open) throw new Error(st === STATE.Paid ? 'BUYER_MARKED_PAID' : 'ESCROW_NOT_FUNDED');
    if (now < Number(d!.openedAt) + Number(d!.payWindow)) throw new Error('PAY_WINDOW_OPEN');
    return { when: 'settle', fn: 'refundExpired' };
  }
  if (role === 'admin' && (action === 'admin_release' || action === 'admin_refund')) {
    const toBuyer = action === 'admin_release';
    if (d && st === (toBuyer ? STATE.Released : STATE.Refunded)) return { when: 'settle', fn: 'noop' };
    // إعادة محاولة استرداد بانتهاء المهلة (لم يعلن المشتري الدفع): لا حاجة لحكم
    if (!toBuyer && st === STATE.Open && now >= Number(d!.openedAt) + Number(d!.payWindow)) return { when: 'settle', fn: 'refundExpired' };
    if (st !== STATE.Paid) throw new Error('ESCROW_NOT_DISPUTED');
    if (now < Number(d!.paidAt) + RESOLVE_DELAY_S) throw new Error('RESOLVE_TOO_EARLY');
    return { when: 'settle', fn: 'resolveBySig', sig, signer: 'arbiter', toBuyer };
  }
  return { when: 'none' };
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
