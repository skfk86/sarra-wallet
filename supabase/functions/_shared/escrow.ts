// تنفيذ عمليات عقد الضمان على BNB Chain من الخادم.
// مفتاح الخادم (ESCROW_RELAYER_KEY) يدفع الغاز فقط ولا يملك أي صلاحية في العقد:
// كل حركة مال تحتاج توقيع البائع أو المشتري أو المشرف (محفظة الأدمن)، أو انتهاء مهلة مكتوبة في العقد.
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
    const key = env('ESCROW_RELAYER_KEY');
    _c = new Contract(CFG.contract, E.ESCROW_ABI, key ? new Wallet(key, p) : p);
  }
  return _c;
}
// المُمرِّر (محفظة الغاز): عنوانه ورصيده من BNB للوحة المشرف. يُشحن من محفظة الأدمن في التطبيق، والخادم لا يملك مفتاحها.
export const RELAYER_LOW_WEI = 1_000_000_000_000_000n; // 0.001 BNB ≈ 25 عملية تقريباً
export async function relayerInfo(): Promise<{ address: string; bnb_wei: string; low_wei: string; low: boolean } | null> {
  const key = env('ESCROW_RELAYER_KEY');
  if (!key || !CFG.contract) return null;
  const address = new Wallet(key).address;
  const bal = BigInt(await new JsonRpcProvider(CFG.rpc, CFG.chainId, { staticNetwork: true }).getBalance(address));
  return { address, bnb_wei: bal.toString(), low_wei: RELAYER_LOW_WEI.toString(), low: bal < RELAYER_LOW_WEI };
}
// سقف الصفقة في العقد (المبلغ + الرسوم، 18 خانة)، مخزّن 10 دقائق. تعذّر القراءة = null فلا نستخدم العقد لهذا الطلب
let _max: { v: bigint; at: number } | null = null;
export async function maxDeal(): Promise<bigint | null> {
  if (_max && Date.now() - _max.at < 600000) return _max.v;
  try { const v = BigInt(await (contract() as any).maxDeal()); _max = { v, at: Date.now() }; return v; } catch { return null; }
}
export function publicInfo(o: Record<string, any>) {
  const t = E.dealTerms(o as any);
  return { kind: 'contract', chain_id: CFG.chainId, contract: CFG.contract, token: CFG.token, order_key: t.orderKey, deal_id: t.dealId,
    seller: t.seller, buyer: t.buyer, amount: t.amount.toString(), fee: t.fee.toString(), total: (t.amount + t.fee).toString(), pay_window: t.payWindow };
}
export async function readDeal(dealId: string): Promise<E.ChainDeal> {
  const d = await contract().deals(dealId);
  return { seller: d.seller, buyer: d.buyer, amount: BigInt(d.amount), fee: BigInt(d.fee), openedAt: Number(d.openedAt), paidAt: Number(d.paidAt), payWindow: Number(d.payWindow), state: Number(d.state) };
}
const TYPES: Record<string, Record<string, { name: string; type: string }[]>> = {
  releaseBySig: E.RELEASE_TYPES, cancelBySig: E.CANCEL_TYPES, markPaidBySig: E.PAID_TYPES, resolveBySig: E.RESOLVE_TYPES,
};
// خطة الإجراء على السلسلة، مع التحقق من التوقيع قبل أي تغيير عندنا
export async function plan(o: Record<string, any>, role: string, action: string, sig: string): Promise<E.Plan> {
  const t = E.dealTerms(o as any);
  const d = await readDeal(t.dealId);
  if (d.state !== E.STATE.None && d.state <= E.STATE.Paid && !E.dealMatches(d, t)) throw new Error('ESCROW_MISMATCH');
  const pl = E.planFor(role, action, o.status, d.state === E.STATE.None ? null : d, Math.floor(Date.now() / 1000), sig);
  if (pl.when !== 'none' && 'signer' in pl && pl.signer) {
    const msg = pl.fn === 'resolveBySig' ? { dealId: t.dealId, toBuyer: !!pl.toBuyer } : { dealId: t.dealId };
    let who = '';
    try { who = getAddress(verifyTypedData(E.domain(CFG.chainId, CFG.contract), TYPES[pl.fn], msg, String(sig || ''))); } catch { /* توقيع تالف */ }
    const want = pl.signer === 'seller' ? t.seller : pl.signer === 'buyer' ? t.buyer : getAddress(await contract().arbiter());
    if (who !== want) throw new Error(pl.signer === 'arbiter' ? 'NOT_ARBITER' : 'ESCROW_SIG_INVALID');
  }
  return pl;
}
// التنفيذ. يعيد رقم المعاملة، أو null إن كانت الصفقة قد بلغت النتيجة المطلوبة سابقاً (إعادة محاولة آمنة)
export async function exec(o: Record<string, any>, pl: E.Plan) {
  if (pl.when === 'none' || !('fn' in pl) || pl.fn === 'noop') return null;
  const t = E.dealTerms(o as any);
  const d = await readDeal(t.dealId);
  const target = pl.fn === 'markPaidBySig' ? E.STATE.Paid
    : (pl.fn === 'releaseBySig' || (pl.fn === 'resolveBySig' && pl.toBuyer)) ? E.STATE.Released : E.STATE.Refunded;
  if (d.state === target) return null;
  const args: unknown[] = pl.fn === 'refundExpired' ? [t.dealId] : pl.fn === 'resolveBySig' ? [t.dealId, !!pl.toBuyer, pl.sig] : [t.dealId, pl.sig];
  const tx = await (contract() as any)[pl.fn](...args);
  const rc = await tx.wait(1, 90000);
  if (!rc || rc.status !== 1) throw new Error('CHAIN: TX_FAILED ' + tx.hash);
  return tx.hash as string;
}
