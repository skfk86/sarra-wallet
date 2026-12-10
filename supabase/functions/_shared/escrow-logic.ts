// منطق عقد الضمان (SarraEscrow) بلا شبكة: يُختبر في test/escrow-logic.test.ts
import { keccak256, toUtf8Bytes, AbiCoder, getAddress, TypedDataEncoder } from 'npm:ethers@6.13.4';
import * as L from './logic.ts';

export const STATE = { None: 0, Open: 1, Disputed: 2, Released: 3, Refunded: 4 } as const;
export const ESCROW_ABI = [
  'function deals(bytes32) view returns (address seller, address buyer, uint128 amount, uint128 fee, uint64 openedAt, uint8 state)',
  'function releaseBySig(bytes32 id, bytes sig)',
  'function dispute(bytes32 id)',
  'function resolve(bytes32 id, bool toBuyer)',
];

// رقم الطلب على السلسلة: بصمة معرّف الطلب في قاعدتنا
export const orderKey = (orderId: string) => keccak256(toUtf8Bytes('sarra-order:' + orderId));
export const dealIdOf = (orderId: string, sellerEvm: string) =>
  keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [orderKey(orderId), getAddress(sellerEvm)]));

// USDT على BNB Chain بـ 18 خانة، وقاعدتنا بالمايكرو (6 خانات)
export const toUnits18 = (v: string | number) => L.toMicro(v) * 10n ** 12n;

// ما يجب أن يودعه البائع: المبلغ الذي يصل للمشتري + رسوم المنصة فقط (لا رسوم شبكة: الغاز علينا)
export function dealTerms(o: { id: string; amount_usdt: unknown; fee_usdt: unknown; seller_payout: string; buyer_payout: string }) {
  const fee = String(o.fee_usdt ?? '0');
  return {
    orderKey: orderKey(o.id), dealId: dealIdOf(o.id, o.seller_payout),
    seller: getAddress(o.seller_payout), buyer: getAddress(o.buyer_payout),
    amount: toUnits18(L.buyerReceives(String(o.amount_usdt), fee)), fee: toUnits18(fee),
  };
}

// الصفقة على السلسلة تطابق الطلب تماماً؟ أي اختلاف (مبلغ، مشترٍ، بائع) = لا تمويل
export function dealMatches(d: { seller: string; buyer: string; amount: bigint; fee: bigint; state: number } | null, t: ReturnType<typeof dealTerms>) {
  if (!d) return false;
  return (d.state === STATE.Open || d.state === STATE.Disputed) && getAddress(d.seller) === t.seller && getAddress(d.buyer) === t.buyer
    && BigInt(d.amount) === t.amount && BigInt(d.fee) === t.fee;
}

export const domain = (chainId: number, contract: string) => ({ name: 'SarraEscrow', version: '1', chainId, verifyingContract: getAddress(contract) });
export const RELEASE_TYPES = { Release: [{ name: 'dealId', type: 'bytes32' }] };
export const releaseDigest = (chainId: number, contract: string, dealId: string) => TypedDataEncoder.hash(domain(chainId, contract), RELEASE_TYPES, { dealId });

// الطلب يستخدم العقد؟ فقط إن كان مُعدّاً، وعلى BNB Chain، وكان الطرفان ضمن المجرّبين (إن حُدّدت قائمة)
export function useContract(cfg: { contract: string; testers: string[] }, network: string, parties: string[]) {
  if (!cfg.contract || network !== 'BEP20') return false;
  return !cfg.testers.length || parties.every((a) => cfg.testers.includes(a));
}
