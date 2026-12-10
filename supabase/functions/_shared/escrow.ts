// تنفيذ عمليات عقد الضمان على BNB Chain من الخادم: قراءة الصفقة، وتمرير توقيع البائع، وحسم النزاع.
// مفتاح الخادم (ESCROW_ARBITER_KEY) هو المشرف ودافع الغاز؛ لا يستطيع العقد تحويل المال إليه.
import { JsonRpcProvider, Wallet, Contract, verifyTypedData, getAddress } from 'npm:ethers@6.13.4';
import * as E from './escrow-logic.ts';

const env = (k: string, d = '') => (Deno.env.get(k) ?? d).replace(/[\s​-‏‪-‮⁠﻿]/g, '');
export const CFG = {
  chainId: Number(env('ESCROW_CHAIN_ID', '97')),
  contract: env('ESCROW_CONTRACT'),
  token: env('ESCROW_TOKEN'),
  rpc: env('ESCROW_RPC', 'https://bsc-testnet-rpc.publicnode.com'),
  testers: env('ESCROW_TESTERS').split(',').map((s) => s.trim()).filter(Boolean),
};
let _c: Contract | null = null;
function contract() {
  if (!_c) {
    const p = new JsonRpcProvider(CFG.rpc, CFG.chainId, { staticNetwork: true });
    const key = env('ESCROW_ARBITER_KEY');
    _c = new Contract(CFG.contract, E.ESCROW_ABI, key ? new Wallet(key, p) : p);
  }
  return _c;
}
export function publicInfo(o: Record<string, any>) {
  const t = E.dealTerms(o as any);
  return { kind: 'contract', chain_id: CFG.chainId, contract: CFG.contract, token: CFG.token, order_key: t.orderKey, deal_id: t.dealId,
    buyer: t.buyer, amount: t.amount.toString(), fee: t.fee.toString(), total: (t.amount + t.fee).toString() };
}
export async function readDeal(dealId: string) {
  const d = await contract().deals(dealId);
  return { seller: d.seller, buyer: d.buyer, amount: BigInt(d.amount), fee: BigInt(d.fee), state: Number(d.state) };
}
// توقيع البائع يُتحقق منه قبل أي تغيير في قاعدتنا
export function releaseSigValid(o: Record<string, any>, sig: string) {
  try {
    const t = E.dealTerms(o as any);
    return getAddress(verifyTypedData(E.domain(CFG.chainId, CFG.contract), E.RELEASE_TYPES, { dealId: t.dealId }, String(sig))) === t.seller;
  } catch { return false; }
}
async function send(fn: string, ...args: unknown[]) {
  const tx = await (contract() as any)[fn](...args);
  const rc = await tx.wait(1, 90000);
  if (!rc || rc.status !== 1) throw new Error('CHAIN: TX_FAILED ' + tx.hash);
  return tx.hash as string;
}
// التنفيذ: release بتوقيع البائع، أو حسم المشرف لأحد الطرفين. يعيد رقم المعاملة،
// أو null إن كانت الصفقة على السلسلة قد انتهت بالفعل بنفس النتيجة (إعادة محاولة آمنة)
export async function settleOnChain(o: Record<string, any>, kind: 'release' | 'refund', sig?: string) {
  const t = E.dealTerms(o as any);
  const d = await readDeal(t.dealId);
  if (d.state === (kind === 'release' ? E.STATE.Released : E.STATE.Refunded)) return null;
  if (!E.dealMatches(d, t)) throw new Error('CHAIN: DEAL_NOT_OPEN state=' + d.state);
  if (kind === 'release' && sig) return await send('releaseBySig', t.dealId, sig);
  if (d.state === E.STATE.Open) await send('dispute', t.dealId);
  return await send('resolve', t.dealId, kind === 'release');
}
