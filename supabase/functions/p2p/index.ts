// خادم سوق P2P لصُرّة
// - الهوية: توقيع المحفظة (TRON signMessageV2) على كل طلب، بدون حسابات ولا كلمات مرور
// - الضمان: عقد ذكي على BNB Chain (SarraEscrow). أدوات OxaPay الباقية للطلبات القديمة قبل 1.0.23 فقط
// - كل تغيير حالة ذرّي: UPDATE مشروط بالحالة الحالية، فلا يمكن التحرير مرتين
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { TronWeb } from 'npm:tronweb@6.0.4';
import { verifyMessage } from 'npm:ethers@6.13.4';
import * as L from '../_shared/logic.ts';
import * as ESC from '../_shared/escrow.ts';
import * as EL from '../_shared/escrow-logic.ts';
import { sa, fcm } from '../_shared/fcm.ts';
import * as B from './broadcast.ts';
import { p2pStatusPushes, releaseDeadline, RELEASE_WINDOW_MIN } from '../push-watch/logic.ts';
import { secretOk } from '../monitor/logic.ts';

// نزيل المسافات والحروف المخفية التي تلتصق عند نسخ المفاتيح من الجوال (مثل U+200B)
const env = (k: string, d = '') => (Deno.env.get(k) ?? d).replace(/[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const tw = new TronWeb({ fullHost: 'https://api.trongrid.io' });
// عنوان 0x لا يُقبل إلا بتوقيع مفتاحه نفسه (إثبات ملكية)، وإلا يستطيع أحد ربط عنوان غيره بحسابه
function provenEvm(p: Record<string, unknown>, me: string): string | null {
  if (!L.isEvmAddr(p.evm)) return null;
  const evm = String(p.evm).toLowerCase();
  try { if (verifyMessage('sarra-link:' + me + ':' + evm, String(p.evm_proof || '')).toLowerCase() === evm) return String(p.evm); } catch { /* توقيع غير صالح */ }
  return null; // بلا إثبات: نتجاهل العنوان ولا نحفظه (النسخ القديمة من التطبيق تُكمل بلا ربط)
}
const ADMINS = env('ADMIN_ADDRESSES').split(',').map((s) => s.trim()).filter(Boolean);
// إشعار فوري عند تغيّر حالة الطلب (نزاع، دفع، تحرير...) بدل انتظار مسح push-watch (حتى ~30 ث).
// نسجّل الحالة في p2p_push_seen قبل الإرسال كي لا يكررها push-watch. أي فشل هنا لا يؤثر على الطلب: يلتقطه المسح التالي
// إشعار مباشر لعناوين محددة (طلب توثيق جديد للمشرفين، أو قرار التوثيق لصاحبه). الفشل لا يوقف العملية
async function pushTo(addrs: string[], title: string, body: string, kind: string, tag: string) {
  try {
    if (!sa || !sa.private_key || !addrs.length) return;
    const { data: toks } = await db.from('push_tokens').select('token').in('address', [...new Set(addrs)]);
    const res = await Promise.all((toks || []).map((t) => fcm(t.token, { title, body }, { kind }, tag).catch(() => 'err')));
    console.log('push-to', kind, 'sent=' + res.filter((r) => r === 'ok').length + '/' + res.length);
  } catch (e) { console.log('push-to error', String((e as Error)?.message || e).slice(0, 120)); }
}
// تنبيه المشرفين عند نقص BNB المُمرِّر (مرة كل 12 ساعة على الأكثر). الفشل لا يؤثر على الصفقة
async function relayerLowAlert() {
  try {
    const r = await ESC.relayerInfo(); if (!r || !r.low) return;
    const { data } = await db.from('settings').select('value').eq('key', 'relayer_low_alert').maybeSingle();
    const at = Number((data?.value as any)?.at || 0);
    if (Date.now() - at < 12 * 3600000) return;
    await db.from('settings').upsert({ key: 'relayer_low_alert', value: { at: Date.now(), bnb_wei: r.bnb_wei }, updated_at: new Date().toISOString() });
    await pushTo(ADMINS, 'رصيد المُمرِّر قليل', 'غاز عقد الضمان قرّب يخلص. افتح لوحة المشرف ← المالية والعقد واشحن المُمرِّر من محفظة الأدمن', 'admin', 'relayer-low');
  } catch (e) { console.log('relayer check', String((e as Error)?.message || e).slice(0, 120)); }
}
// ===== رسائل المشرف: أجهزة الفئة المختارة ثم الإرسال على دفعات =====
async function allRows<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < 50; i++) { const { data } = await q(i * 1000, i * 1000 + 999); out.push(...(data || [])); if (!data || data.length < 1000) break; }
  return out;
}
async function bcTokens(target: B.Target | 'me', me: string): Promise<{ users: number; tokens: string[] }> {
  let addrs: string[] | null = null;
  if (target === 'me') addrs = [me];
  else if (target === 'verified') addrs = (await allRows<{ address: string }>((a, b) => db.from('profiles').select('address').eq('verify_status', 'approved').eq('banned', false).range(a, b))).map((x) => x.address);
  else if (target === 'ads') addrs = (await allRows<{ seller: string }>((a, b) => db.from('offers').select('seller').eq('active', true).range(a, b))).map((x) => x.seller);
  let rows: { token: string; address: string }[] = [];
  if (addrs === null) rows = await allRows((a, b) => db.from('push_tokens').select('token,address').range(a, b));
  else for (const part of B.batches([...new Set(addrs)], 200)) rows.push(...((await db.from('push_tokens').select('token,address').in('address', part)).data || []));
  const tokens = [...new Set(rows.map((r) => r.token))];
  return { users: new Set(rows.map((r) => r.address)).size, tokens };
}
async function bcPush(tokens: string[], m: { title: string; body: string }, level: B.Level, id: string) {
  const r = { sent: 0, failed: 0, gone: 0 };
  if (!sa || !sa.private_key) { r.failed = tokens.length; return r; }
  const gone: string[] = [];
  for (const part of B.batches(tokens, 25)) {
    const res = await Promise.all(part.map((t) => fcm(t, m, { kind: 'bc', id }, 'bc', B.androidOpts(level)).catch(() => 'err' as const)));
    res.forEach((x, i) => { if (x === 'ok') r.sent++; else if (x === 'gone') { r.gone++; gone.push(part[i]); } else r.failed++; });
  }
  if (gone.length) for (const part of B.batches(gone, 200)) await db.from('push_tokens').delete().in('token', part); // أجهزة حُذف منها التطبيق
  console.log('bc-push', id, JSON.stringify(r));
  return r;
}
async function pushNow(o: L.Order & { amount_usdt: unknown; total_sdg: unknown }) {
  try {
    if (!sa || !sa.private_key) return;
    const list = p2pStatusPushes(o as any, ADMINS); if (!list.length) return;
    const { error } = await db.from('p2p_push_seen').upsert({ order_id: o.id, status: o.status, at: new Date().toISOString() });
    if (error) return;
    const { data: toks } = await db.from('push_tokens').select('token,address').in('address', [...new Set(list.map((x) => x.to))]);
    const res = await Promise.all(list.flatMap((x) => (toks || []).filter((t) => t.address === x.to)
      .map((t) => fcm(t.token, { title: x.title, body: x.body }, { kind: 'p2p', order: x.order }, x.tag).catch(() => 'err'))));
    console.log('p2p-push-now', o.status, 'sent=' + res.filter((r) => r === 'ok').length + '/' + res.length);
  } catch (e) { console.log('p2p-push-now error', String((e as Error)?.message || e).slice(0, 120)); }
}
// الافتراضي من متغيرات البيئة، ويستطيع المشرف تغييره من اللوحة (settings.p2p_cfg) ضمن حدود آمنة
const ENV_FEE_BPS = Number(env('P2P_FEE_BPS', '50'));
const ENV_MIN_TRADE = Number(env('P2P_MIN_USDT', '10'));
let FEE_BPS = ENV_FEE_BPS, MIN_TRADE = ENV_MIN_TRADE, MAX_WINDOW = 60, cfgAt = 0;
const CFG_LIMITS = { fee_bps: [0, 200], min_usdt: [1, 1000], windows: [15, 30, 60] };
async function loadCfg(force = false) {
  if (!force && Date.now() - cfgAt < 30000) return;
  const { data } = await db.from('settings').select('value').eq('key', 'p2p_cfg').maybeSingle();
  const v = (data?.value || {}) as Record<string, number>;
  FEE_BPS = Number.isFinite(v.fee_bps) ? v.fee_bps : ENV_FEE_BPS;
  MIN_TRADE = Number.isFinite(v.min_usdt) ? v.min_usdt : ENV_MIN_TRADE;
  MAX_WINDOW = CFG_LIMITS.windows.includes(v.max_window) ? v.max_window : 60;
  cfgAt = Date.now();
}
const NET_FEE = env('P2P_NETWORK_FEE_USDT', '1');
const NET_FEE_BEP = env('P2P_NETWORK_FEE_BEP20', '0.3');
const netFeeOf = (n: string) => n === 'BEP20' ? NET_FEE_BEP : NET_FEE;

// ===== عرض التجار الجدد (ترحيل 045): أول N تجار جدد بلا عمولة صُرّة لمدة محددة =====
// الإعداد في settings.merchant_promo {on, slots, days, from}. «تاجر جديد» = موثّق لم يُنشئ إعلاناً قبل from،
// والمكان يُحجز عند أول إعلان بعد from (مكان لكل رقم هاتف موثّق). العمولة تُحسب لكل طلب عند إنشائه، فالعقد يأخذها صفراً.
type Promo = { on: boolean; slots: number; days: number; from: string };
let PROMO: Promo = { on: false, slots: 10, days: 183, from: '' }, promoCfgAt = 0;
const promoCache = new Map<string, { at: number; row: { slot: number; starts_at: string; ends_at: string } | null }>();
async function loadPromo(force = false) {
  if (!force && Date.now() - promoCfgAt < 30000) return PROMO;
  const { data } = await db.from('settings').select('value').eq('key', 'merchant_promo').maybeSingle();
  const v = (data?.value || {}) as Record<string, unknown>;
  PROMO = L.promoCfg(v);
  promoCfgAt = Date.now(); return PROMO;
}
// مكان العرض الساري لعنوان (غير ملغى ولم ينتهِ). null = لا عرض. مخزّن 30 ثانية
async function promoOf(addr: string) {
  const c = promoCache.get(addr); if (c && Date.now() - c.at < 30000) return c.row;
  const { data, error } = await db.from('merchant_promo').select('slot,starts_at,ends_at,revoked_at').eq('address', addr).maybeSingle();
  if (error) return null; // الجدول غير موجود بعد (قبل الترحيل) أو خطأ مؤقت: العمولة العادية
  const row = data && !data.revoked_at && L.promoActive(data.ends_at, Date.now()) ? { slot: data.slot, starts_at: data.starts_at, ends_at: data.ends_at } : null;
  promoCache.set(addr, { at: Date.now(), row }); return row;
}
// عمولة صاحب الإعلان لهذا العنوان: صفر لمن عنده مكان ساري في العرض
async function makerBps(addr: string): Promise<number> { return (await promoOf(addr)) ? 0 : FEE_BPS; }
async function promoTaken(): Promise<number> {
  const { count, error } = await db.from('merchant_promo').select('slot', { count: 'exact', head: true });
  return error ? Infinity : (count || 0);
}
// مؤهل للحجز: العرض شغّال، موثّق برقم هاتف، ليس مشرفاً، ولم يُنشئ إعلاناً قبل بدء العرض
// نشر إعلاناً قبل بدء العرض؟ (عند خطأ القراءة نعتبره نعم، فلا يُحجز مكان بالخطأ)
async function postedBefore(address: string, from: string): Promise<boolean> {
  const { count, error } = await db.from('audit_log').select('id', { count: 'exact', head: true }).eq('actor', address).eq('event', 'offer_create').lt('created_at', from);
  return !!error || (count || 0) > 0;
}
// من يحق له حجز مكان: موثّق برقم هاتف، ليس مشرفاً، ولم ينشر قبل بدء العرض
async function promoEligible(profile: Record<string, any>): Promise<boolean> {
  const P = await loadPromo();
  if (!P.on || !P.from || profile.verify_status !== 'approved' || !profile.phone || ADMINS.includes(profile.address)) return false;
  return !(await postedBefore(profile.address, P.from));
}
async function tryClaimPromo(profile: Record<string, any>) {
  if (!(await promoEligible(profile)) || (await promoOf(profile.address))) return null;
  const { data: slot, error } = await db.rpc('claim_merchant_promo', { p_address: profile.address, p_phone: L.promoPhone(profile.phone), p_slots: PROMO.slots, p_days: PROMO.days, p_admin: null });
  if (error || !slot) return null;
  promoCache.delete(profile.address);
  await audit(null, profile.address, 'promo_claim', { slot });
  return await promoOf(profile.address);
}
// ما يراه المستخدم: مكانه إن كان له، أو عدد الأماكن الباقية إن كان مؤهلاً
// 1.0.31: يظهر العرض لكل من لم ينشر قبل بدئه، حتى غير الموثّق (verify = حالة توثيقه، والحجز يبقى للموثّقين فقط)
async function promoView(profile: Record<string, any>) {
  const mine = await promoOf(profile.address);
  if (mine) return { mine: { ...mine, days_left: L.promoDaysLeft(mine.ends_at, Date.now()) } };
  const P = await loadPromo(); if (!P.on || !P.from || ADMINS.includes(profile.address)) return null;
  const left = Math.max(0, P.slots - (await promoTaken()));
  if (!left || (await postedBefore(profile.address, P.from))) return null;
  const st = profile.verify_status || 'none';
  if (st === 'approved' && !profile.phone) return null; // توثيق قديم بلا هاتف: لا يستطيع الحجز
  return { open: { left, slots: P.slots, days: P.days, ...(st === 'approved' ? {} : { verify: st }) } };
}
const BSC_RPC = ['https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com'];
const USDT_BSC = '0x55d398326f99059fF775485246999027B3197955';
const DEPOSIT_LIFETIME = Number(env('DEPOSIT_LIFETIME_MIN', '30'));
const MERCHANT_KEY = env('OXAPAY_MERCHANT_KEY');
const PAYOUT_KEY = env('OXAPAY_PAYOUT_KEY');
// سقف الدفعة الواحدة من الضمان (تحرير أو إرجاع). ما فوقه يُرفض ويُحال للمشرف يدوياً
const MAX_PAYOUT = env('P2P_MAX_PAYOUT_USDT', L.DEFAULT_MAX_PAYOUT_USDT);
const TRONGRID_KEY = env('TRONGRID_API_KEY');
const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (code: string, status = 400) => json({ error: code }, status);

async function audit(order_id: string | null, actor: string | null, event: string, detail: unknown = null) {
  await db.from('audit_log').insert({ order_id, actor, event, detail });
}

// ===== OxaPay =====
async function oxapay(path: string, body: unknown, key: string, header: string, method = 'POST') {
  const res = await fetch('https://api.oxapay.com/v1' + path, {
    method,
    headers: { [header]: key, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  // «OXAPAY:» = رفض صريح مؤكد (لم يُنفّذ شيء). 5xx أو رد غير JSON = النتيجة مجهولة (قد يكون التحويل نُفّذ)،
  // فلا تحمل البادئة، ويُسجَّل UNKNOWN_RESULT ويُطلب من المشرف التأكد قبل إعادة المحاولة
  const txt = await res.text().catch(() => '');
  let j: any = null; try { j = JSON.parse(txt); } catch { /* */ }
  if (!j || typeof j !== 'object') throw new Error('UNKNOWN_RESPONSE ' + res.status);
  if (res.status >= 500) throw new Error('UNKNOWN_HTTP ' + res.status + ' ' + String(j.message || '').slice(0, 80));
  if (!res.ok || (j.status && j.status !== 200) || j.error && Object.keys(j.error).length) {
    throw new Error('OXAPAY: ' + (j.message || j.error?.message || res.status));
  }
  return j.data;
}
// 1.0.23: لا إيداعات OxaPay جديدة؛ كل صفقات P2P عبر عقد الضمان على BNB Chain (أدوات OxaPay الباقية للطلبات القديمة فقط)
const payout = (address: string, amount: string, desc: string, network: string) => oxapay('/payout', {
  address, amount: Number(amount), currency: 'USDT', network, description: desc
}, PAYOUT_KEY, 'payout_api_key');
// هل في سجل دفعات OxaPay دفعة قائمة لهذا الطلب (تحرير أو إرجاع)؟ بالتاريخ فقط منذ إنشاء الطلب (قبله بيوم احتياطاً)، كل الصفحات.
// تعذّر السؤال أو رد غير مفهوم = استثناء، ويُعامل كرفض (لا دفع)
async function oxapayPaidBefore(order: Record<string, any>): Promise<Record<string, any> | null> {
  const t = Date.parse(String(order.created_at || '')); if (!isFinite(t)) throw new Error('HISTORY_NO_DATE');
  const from = Math.floor(t / 1000) - 86400;
  return await L.findPayoutForOrder(String(order.id), (page) => oxapay(`/payout?from_date=${from}&size=100&page=${page}`, null, PAYOUT_KEY, 'payout_api_key', 'GET'));
}
const paymentInfo = (trackId: string) => oxapay('/payment/' + encodeURIComponent(trackId), null, MERCHANT_KEY, 'merchant_api_key', 'GET');

// ===== مفتاح الإيقاف السريع (طوارئ) =====
// صف settings.key='pause' بقيمة {"p2p": true} يوقف إنشاء طلبات وإعلانات جديدة فوراً، بلا نشر ولا إصدار.
// كل ما يخص الصفقات القائمة يبقى يعمل (الإيداع، الدفع، الإفراج، الإرجاع، الإلغاء، النزاع، المحادثة) فلا يعلق مال أحد.
// غياب الصف أو تعذّر قراءته = يعمل (الإيقاف قرار صريح لا عطل). يُقرأ كل 15 ثانية على الأكثر لكل نسخة من الدالة.
let pauseAt = 0, pauseV: Record<string, unknown> = {};
async function paused(k: string): Promise<boolean> {
  if (Date.now() - pauseAt > 15000) {
    try { const { data } = await db.from('settings').select('value').eq('key', 'pause').maybeSingle(); pauseV = (data?.value as Record<string, unknown>) || {}; } catch { pauseV = {}; }
    pauseAt = Date.now();
  }
  return pauseV[k] === true;
}

// ===== إعلان نفدت كميته يتوقف فوراً =====
// بعد صفقة ناجحة: إن بقي في الإعلان أقل من حده الأدنى، ولا طلب مفتوح عليه (قد يُلغى فتعود كميته)، يُوقَف.
// كان يبقى «نشطاً» بكمية صفر فيظهر للبائع نشطاً ولا يظهر في السوق.
async function stopIfSoldOut(offerId: string | null | undefined) {
  if (!offerId) return;
  const { data: f } = await db.from('offers').select('id,active,available_usdt,min_usdt').eq('id', offerId).maybeSingle();
  if (!f || !f.active || Number(f.available_usdt) >= Number(f.min_usdt)) return;
  const { count } = await db.from('orders').select('id', { count: 'exact', head: true }).eq('offer_id', offerId).in('status', OPEN_ORDER);
  if (count) return;
  await db.from('offers').update({ active: false }).eq('id', offerId).eq('active', true);
}
const OPEN_ORDER = ['awaiting_deposit', 'paying', 'funded', 'paid', 'disputed', 'releasing', 'refunding', 'release_failed', 'refund_failed'];

// ===== تنفيذ التحرير/الإرجاع بعد قفل الحالة =====
async function settle(order: Record<string, any>, kind: 'release' | 'refund', actor: string, ePlan?: any) {
  if (order.escrow_kind === 'contract') return await settleContract(order, kind, actor, ePlan);
  const net = order.network || 'TRC20';
  const amount = kind === 'release' ? L.buyerReceives(order.amount_usdt, order.fee_usdt) : L.refundAmount(L.escrowBase(order), netFeeOf(net));
  const busy = kind === 'release' ? 'releasing' : 'refunding';
  const done = kind === 'release' ? 'released' : 'refunded';
  const failed = kind === 'release' ? 'release_failed' : 'refund_failed';
  let to = '', r: any;
  // 1) الدفع وحده داخل try: أي خطأ هنا يعني أن الدفع لم يتأكد
  try {
    to = L.payoutTarget(order, kind);
    // الحارس: لا دفع إلا بعد تأكيد OxaPay أن هذا الطلب نفسه مموَّل بما يغطي المبلغ، وتحت السقف. الرفض = لم يُرسل شيء
    const info = order.deposit_track_id ? await paymentInfo(order.deposit_track_id).catch(() => null) : null;
    const g = L.payoutGuard(info, order as any, amount, MAX_PAYOUT);
    if (g) throw new Error('OXAPAY: ' + g); // بادئة OXAPAY = رفض صريح بلا دفع، فلا يُعامَل كنتيجة مجهولة
    // منع إعادة الدفع: سجل OxaPay لا تغيّره قاعدتنا. دفعة قائمة لهذا الطلب = لا دفع ثانٍ، وتعذّر الفحص = لا دفع
    let prev: Record<string, any> | null;
    try { prev = await oxapayPaidBefore(order); } catch { throw new Error('OXAPAY: GUARD_HISTORY_UNVERIFIED'); }
    if (prev) throw new Error('OXAPAY: GUARD_ALREADY_PAID_OXAPAY ' + String(prev.track_id || '').slice(0, 40));
    r = await payout(to, amount, L.payoutDescription(kind, order.id), net);
  } catch (e) {
    // رفض صريح من OxaPay = لم يُرسل شيء. انقطاع/مهلة = النتيجة مجهولة، فننبّه المشرف قبل أي إعادة محاولة
    const m = String((e as Error).message);
    const err = (m.startsWith('OXAPAY:') ? '' : 'UNKNOWN_RESULT: ') + m;
    await db.from('orders').update({ status: failed, payout_error: err.slice(0, 300) }).eq('id', order.id).eq('status', busy);
    await audit(order.id, actor, kind + '_failed', { error: m });
    return failed;
  }
  // 2) الدفع نجح: لا شيء بعد هذا السطر يجوز أن يحوّل الصفقة إلى «فشل» (وإلا قد يُعاد الدفع)
  const { error: upErr } = await db.from('orders').update({ status: done, payout_track_id: r?.track_id ?? null, payout_error: null })
    .eq('id', order.id).eq('status', busy);
  await audit(order.id, actor, kind + '_payout', { to, amount, track_id: r?.track_id, ...(upErr ? { status_update_error: upErr.message } : {}) }).catch(() => {});
  if (upErr) { console.error('settle: paid but status update failed', order.id, upErr.message); return busy; } // تظهر للمشرف كصفقة عالقة
  try {
    if (kind === 'release') {
      for (const a of [order.buyer, order.seller]) {
        const { data: p } = await db.from('profiles').select('trades_completed').eq('address', a).single();
        if (p) await db.from('profiles').update({ trades_completed: p.trades_completed + 1 }).eq('address', a);
      }
      await stopIfSoldOut(order.offer_id);
    } else {
      await db.rpc('p2p_unreserve_order', { p_order: order.id }); await stopIfSoldOut(order.offer_id);
    }
  } catch (e) { console.error('settle: post-payout bookkeeping failed', order.id, String(e)); }
  return done;
}

// عقد الضمان: المال يتحرك على السلسلة فقط إلى المشتري أو البائع. النتيجة المجهولة (انقطاع) تُعاد بأمان:
// ESC.exec يقرأ حالة الصفقة أولاً ولا يكرر ما تم
async function settleContract(order: Record<string, any>, kind: 'release' | 'refund', actor: string, ePlan?: any) {
  const busy = kind === 'release' ? 'releasing' : 'refunding';
  const done = kind === 'release' ? 'released' : 'refunded';
  const failed = kind === 'release' ? 'release_failed' : 'refund_failed';
  let hash: string | null;
  try { if (!ePlan || ePlan.when !== 'settle') throw new Error('CHAIN: NO_PLAN'); hash = await ESC.exec(order, ePlan); await relayerLowAlert(); }
  catch (e) {
    const m = String((e as Error).message);
    await db.from('orders').update({ status: failed, payout_error: ((m.startsWith('CHAIN:') ? '' : 'UNKNOWN_RESULT: ') + m).slice(0, 300) }).eq('id', order.id).eq('status', busy);
    await audit(order.id, actor, kind + '_failed', { error: m, escrow: 'contract' });
    return failed;
  }
  await db.from('orders').update({ status: done, escrow_tx: hash, payout_error: null }).eq('id', order.id).eq('status', busy);
  await audit(order.id, actor, kind + '_chain', { tx: hash }).catch(() => {});
  try {
    if (kind === 'release') {
      for (const a of [order.buyer, order.seller]) {
        const { data: p } = await db.from('profiles').select('trades_completed').eq('address', a).single();
        if (p) await db.from('profiles').update({ trades_completed: p.trades_completed + 1 }).eq('address', a);
      }
      await stopIfSoldOut(order.offer_id);
    } else { await db.rpc('p2p_unreserve_order', { p_order: order.id }); await stopIfSoldOut(order.offer_id); }
  } catch (e) { console.error('settleContract bookkeeping', order.id, String(e)); }
  return done;
}
// «دفعت» موقّع ومحفوظ ولم يصل السلسلة (المُمرِّر بلا غاز أو الشبكة طاشّة): نعيد إرساله، وعند نجاحه
// ينتقل الطلب إلى «دفع المشتري». مرة كل دقيقة على الأكثر لكل طلب. الفشل يبقى صامتاً (نعيد في الدورة التالية)
const paidTry = new Map<string, number>();
async function relayPaid(o: Record<string, any>, push = false) {
  if (Date.now() - (paidTry.get(o.id) || 0) < 55000) return null;
  paidTry.set(o.id, Date.now());
  try {
    // سبق أحدٌ «دفعت» وأرجع المبلغ للبائع من العقد مباشرة بعد المهلة: لا إعادة، بل نزاع فوري للمشرف (المشتري دفع بالجنيه)
    const d = await ESC.readDeal(EL.dealIdOf(o.id, o.seller_payout));
    if (d.state === EL.STATE.Refunded || d.state === EL.STATE.Released) {
      const to = d.state === EL.STATE.Refunded ? 'disputed' : 'released';
      const patch: Record<string, any> = { status: to };
      if (to === 'disputed') patch.dispute_reason = 'تلقائي: المبلغ رجع للبائع من العقد بعد ما المشتري وقّع «حوّلت». راجع إيصال المشتري';
      const { data } = await db.from('orders').update(patch).eq('id', o.id).eq('status', 'funded').select().maybeSingle();
      if (data) {
        await audit(o.id, null, to === 'disputed' ? 'paid_lost_race' : 'released_on_chain', { state: d.state }).catch(() => {});
        if (to === 'disputed') await pushTo(ADMINS, '⚠️ نزاع تلقائي في صفقة عقد', 'المبلغ رجع للبائع من العقد بعد توقيع المشتري «حوّلت». افتح الطلب وراجع الإيصال', 'admin', 'paid-race-' + o.id);
        if (push) await pushNow(data as any);
      }
      return data;
    }
    const pl = await ESC.plan(o, 'buyer', 'mark_paid', String(o.escrow_paid_sig)); await ESC.exec(o, pl);
  }
  catch (e) { console.log('relay paid', o.id, String((e as Error)?.message || e).slice(0, 160)); return null; }
  const { data } = await db.from('orders').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', o.id).eq('status', 'funded').select().maybeSingle();
  if (data) { await audit(o.id, null, 'mark_paid_relayed', {}).catch(() => {}); if (push) await pushNow(data as any); }
  return data;
}
// الجدولة كل دقيقة (x-cron): إعادة «دفعت» المعلّقة، ومراقبة إعدادات العقد، ورصيد المُمرِّر
async function escrowCron() {
  const out = { paid_retried: 0, paid_done: 0, alerts: 0 };
  if (!ESC.CFG.contract) return out;
  const { data: pend } = await db.from('orders').select('*').eq('escrow_kind', 'contract').eq('status', 'funded').not('escrow_paid_sig', 'is', null).limit(20);
  for (const o of pend || []) { out.paid_retried++; if (await relayPaid(o, true)) out.paid_done++; }
  try {
    const cur = await ESC.adminSnap();
    const { data } = await db.from('settings').select('value').eq('key', 'escrow_admin_snap').maybeSingle();
    const prev = (data?.value as any)?.snap || null;
    const alerts = EL.adminAlerts(prev, cur);
    if (alerts.length) {
      out.alerts = alerts.length;
      await pushTo(ADMINS, 'تغيير في إعدادات عقد الضمان', alerts.join('\n').slice(0, 900), 'admin', 'escrow-admin');
      await audit(null, null, 'escrow_admin_change', { alerts, snap: cur }).catch(() => {});
    }
    if (!prev || alerts.length || JSON.stringify(prev) !== JSON.stringify(cur))
      await db.from('settings').upsert({ key: 'escrow_admin_snap', value: { snap: cur, at: Date.now() }, updated_at: new Date().toISOString() });
  } catch (e) { console.log('escrow watch', String((e as Error)?.message || e).slice(0, 120)); }
  await relayerLowAlert();
  return out;
}

// الصفقة على السلسلة مطابقة للطلب؟ ترجع الصفقة إن طابقت، false إن لم تطابق، null إن تعذّرت القراءة (لا نقرر شيئاً بلا قراءة)
async function contractDeal(o: Record<string, any>): Promise<EL.ChainDeal | false | null> {
  try { const d = await ESC.readDeal(EL.dealIdOf(o.id, o.seller_payout)); return EL.dealMatches(d, EL.dealTerms(o as any)) ? d : false; }
  catch (e) { console.log('escrow read failed', o.id, String((e as Error)?.message || e).slice(0, 120)); return null; }
}

async function bumpCancel(addr: string) {
  const { data: c } = await db.from('profiles').select('cancels').eq('address', addr).single();
  if (c) await db.from('profiles').update({ cancels: c.cancels + 1 }).eq('address', addr);
}

// إلغاء الطلبات التي لم يودع فيها البائع خلال المهلة
async function expireStale(o: Record<string, any>) {
  if (o.status === 'awaiting_deposit' && o.deposit_expires_at && Date.now() > Date.parse(o.deposit_expires_at) + 60000) {
    // إيداع متأخر في العقد: الصفقة مموّلة فعلاً، لا نلغيها (المال لا يعود إلا بقرار على السلسلة).
    // تعذّر قراءة السلسلة = لا إلغاء الآن (وإلا يُلغى طلب قروشه في العقد)، نعيد المحاولة في الطلب التالي
    if (o.escrow_kind === 'contract') {
      const d = await contractDeal(o);
      if (d === null) return o;
      if (d) return (await markFunded(o, 'chain', d)) || o;
    }
    // قبل الإلغاء نسأل OxaPay: إيداع وصل ولم يصل إشعاره = يُعلَّم مموّلاً بدل إلغاء طلب فيه أموال البائع.
    // تعذّر السؤال = لا إلغاء الآن (نعيد المحاولة في الطلب التالي) حتى لا يعلق إيداع بلا استرجاع
    if (o.deposit_track_id) {
      let info: any = null;
      try { info = await paymentInfo(o.deposit_track_id); } catch { return o; }
      if (L.paymentMatches(info, o)) { const f = await markFunded(o); if (f) return f; }
      else if (info && L.isPaidStatus(info.status)) return o; // مدفوع بمبلغ مختلف: يبقى للمراجعة ولا يُلغى صامتاً
    }
    const { data } = await db.from('orders').update({ status: 'cancelled' }).eq('id', o.id).eq('status', 'awaiting_deposit').select().maybeSingle();
    // لا نحسب الانتهاء على بائع إعلان بيع: طلب فتحه غيره ولم يودع فيه قد يكون إغراقاً بمحافظ وهمية.
    // في إعلان الشراء البائع هو من فتح الطلب، فعدم إيداعه يُحسب عليه
    if (data) { await db.rpc('p2p_unreserve_order', { p_order: o.id }); await stopIfSoldOut(o.offer_id); if (o.side === 'buy') await bumpCancel(o.seller); await audit(o.id, null, 'deposit_expired'); o.status = 'cancelled'; }
  }
  return o;
}

function publicOrder(o: Record<string, any>, offer: Record<string, any> | null, viewer: string, buyerKyc: Record<string, any> | null = null) {
  const out: Record<string, any> = { ...o };
  // اسم المشتري الموثّق: يطابقه البائع باسم المرسل في بنكك قبل التحرير (بعد الحجز فقط، وللبائع والمشرف فقط)
  if (buyerKyc && L.canSeeBuyerName(o as L.Order, viewer, ADMINS)) {
    out.buyer_verified = buyerKyc.verify_status === 'approved';
    out.buyer_name = out.buyer_verified ? buyerKyc.full_name || null : null;
  }
  if (o.status === 'paid') out.release_deadline = releaseDeadline(o.paid_at);
  if (!ADMINS.includes(viewer)) delete out.payout_error;
  // التواقيع المحفوظة للخادم وحده (لإعادة الإرسال)، لا تُعرض
  delete out.escrow_paid_sig; delete out.escrow_release_sig; delete out.escrow_cancel_sig;
  if (o.escrow_kind === 'contract' && o.status === 'funded' && o.escrow_paid_sig) out.escrow_paid_pending = true;
  out.buyer_receives = L.buyerReceives(o.amount_usdt, o.fee_usdt);
  if (o.escrow_kind === 'contract') try { out.escrow = ESC.publicInfo(o); } catch { /* عنوان غير صالح: لا نعرض بيانات العقد */ }
  out.pay_method = o.pay_method || 'bankak';
  if (L.canSeeBankDetails(o as L.Order, viewer, ADMINS)) {
    out.pay_holder = o.pay_name || offer?.bankak_name; out.pay_acct = o.pay_account || offer?.bankak_account;
    // التطبيقات القديمة تقرأ bankak_*: تُرسل فقط لطلبات بنكك
    if (out.pay_method === 'bankak') { out.bankak_name = out.pay_holder; out.bankak_account = out.pay_acct; }
  }
  delete out.pay_name; delete out.pay_account;
  if (!out.pay_acct) { delete out.pay_holder; delete out.pay_acct; delete out.bankak_name; delete out.bankak_account; }
  if (viewer !== o.seller && !ADMINS.includes(viewer)) { delete out.deposit_address; delete out.deposit_amount; }
  return out;
}

// هل أرسل العنوان from تحويلة إلى me خلال آخر 30 يوماً؟ (USDT/TRC20 ثم TRX). تعذّر القراءة = لا
async function sentToMe(from: string, me: string): Promise<boolean> {
  const h = TRONGRID_KEY ? { 'TRON-PRO-API-KEY': TRONGRID_KEY } : {}, since = Date.now() - 30 * 86400000;
  try {
    const r = await fetch('https://api.trongrid.io/v1/accounts/' + me + '/transactions/trc20?only_to=true&limit=50&min_timestamp=' + since, { headers: h, signal: AbortSignal.timeout(8000) });
    if (r.ok && ((await r.json())?.data || []).some((t: { from?: string }) => t.from === from)) return true;
    const r2 = await fetch('https://api.trongrid.io/v1/accounts/' + me + '/transactions?only_to=true&limit=50&min_timestamp=' + since, { headers: h, signal: AbortSignal.timeout(8000) });
    if (!r2.ok) return false;
    return ((await r2.json())?.data || []).some((t: any) => {
      const v = t?.raw_data?.contract?.[0]?.parameter?.value;
      try { return !!v?.owner_address && tw.address.fromHex(v.owner_address) === from; } catch { return false; }
    });
  } catch { return false; }
}

// ===== رصيد البائع على الشبكة (TronGrid) =====
async function onchainBalances(addr: string): Promise<{ usdt: bigint; trx: bigint }> {
  const r = await fetch('https://api.trongrid.io/v1/accounts/' + addr, { headers: TRONGRID_KEY ? { 'TRON-PRO-API-KEY': TRONGRID_KEY } : {} });
  if (!r.ok) throw new Error('BALANCE_CHECK_FAILED');
  const j = await r.json();
  const acc = j?.data?.[0];
  if (!acc) return { usdt: 0n, trx: 0n };
  const t = (acc.trc20 || []).find((x: Record<string, string>) => x[USDT] !== undefined);
  return { usdt: BigInt(t ? t[USDT] : 0), trx: BigInt(acc.balance || 0) };
}
async function bscCall(method: string, params: unknown[]) {
  for (const u of BSC_RPC) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const j = await r.json(); if (j.result !== undefined) return String(j.result);
    } catch (_) { /* التالي */ }
  }
  throw new Error('BALANCE_CHECK_FAILED');
}
async function bscBalances(addr: string): Promise<{ usdt: bigint; bnb: bigint }> {
  const data = '0x70a08231' + addr.slice(2).toLowerCase().padStart(64, '0');
  const [u, b] = await Promise.all([bscCall('eth_call', [{ to: USDT_BSC, data }, 'latest']), bscCall('eth_getBalance', [addr, 'latest'])]);
  return { usdt: BigInt(u === '0x' ? 0 : u) / 1000000000000n, bnb: BigInt(b) };
}
async function sellerFunds(network: string, tronAddr: string, evm: string | null) {
  if (network === 'BEP20') {
    if (!L.isEvmAddr(evm)) throw new Error('EVM_REQUIRED');
    const b = await bscBalances(String(evm));
    return { usdt: b.usdt, check: (need: string) => L.checkSellerFundsBep(b.usdt, b.bnb, need) };
  }
  const b = await onchainBalances(tronAddr);
  return { usdt: b.usdt, check: (need: string) => L.checkSellerFunds(b.usdt, b.trx, need) };
}
// ضمان P2P بعقد BNB Chain فقط: OxaPay أُزيل للصفقات الجديدة (قرار المالك 22 ديسمبر). لا مسار بديل:
// العقد غير مُعدّ أو تعذّرت قراءة سقفه = ESCROW_UNAVAILABLE، والإيداع (الكمية + عمولة البائع صاحب الإعلان) فوق السقف = ABOVE_ESCROW_MAX.
// parties = البائع والمشتري للطلب (قائمة المجرّبين إن وُجدت)، أو null للإعلان (المشتري غير معروف بعد)
async function escrowCheck(network: string, base: string, parties: string[] | null) {
  if (!ESC.CFG.contract || network !== 'BEP20') throw new Error('ESCROW_UNAVAILABLE');
  if (parties && !EL.useContract(ESC.CFG, network, parties)) throw new Error('ESCROW_UNAVAILABLE');
  const max = await ESC.maxDeal();
  if (max === null) throw new Error('ESCROW_UNAVAILABLE');
  if (!EL.withinMaxDeal(base, max)) throw new Error('ABOVE_ESCROW_MAX');
}
// أكبر كمية في صفقة واحدة يسمح بها سقف العقد، بعد عمولة صاحب الإعلان (البائع) إن وُجدت. null = تعذّرت القراءة
async function escrowMaxAmount(sellerFeeBps: number): Promise<string | null> {
  if (!ESC.CFG.contract) return null;
  const max = await ESC.maxDeal(); if (max === null) return null;
  return L.maxSellable(max / 1000000000000n, sellerFeeBps, true); // السقف 18 خانة ← 6 خانات
}
// أقصى ما يمكن عرضه للبيع من الرصيد: الكمية + العمولة من الرصيد، ولا تتجاوز سقف العقد
async function maxSellFor(_network: string, usdtMicro: bigint, bps = FEE_BPS): Promise<string> {
  const c = L.maxSellable(usdtMicro, bps, true), cap = await escrowMaxAmount(bps);
  return cap !== null && L.toMicro(cap) < L.toMicro(c) ? cap : c;
}
// رصيد USDT للبائع على BNB Chain، مخزّن دقيقة واحدة لكل بائع (السوق يُفتح كثيراً). null = تعذّر الفحص
const fundsCache = new Map<string, { at: number; usdt: bigint }>();
async function sellerUsdtCached(addr: string, evm: string | null | undefined): Promise<bigint | null> {
  if (!L.isEvmAddr(evm)) return null;
  const c = fundsCache.get(addr); if (c && Date.now() - c.at < 60000) return c.usdt;
  try {
    const b = await Promise.race([bscBalances(String(evm)), new Promise<never>((_, j) => setTimeout(() => j(new Error('TIMEOUT')), 4000))]);
    fundsCache.set(addr, { at: Date.now(), usdt: b.usdt }); return b.usdt;
  } catch { return null; }
}
async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const b64bytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

// ===== الإعدادات وحدود الاستخدام =====
function isRestricted(pr: any) { return !!(pr?.restricted_until && Date.parse(pr.restricted_until) > Date.now()); }
async function getRate(): Promise<L.RateSetting> {
  const { data } = await db.from('settings').select('value').eq('key', 'rate').maybeSingle();
  return (data?.value as L.RateSetting) || { sdg_per_usdt: null, band_pct: 3 };
}
// طرق الدفع المفعّلة (يحددها المشرف). تُقرأ كل 15 ثانية على الأكثر
let payOnV: string[] = L.DEFAULT_PAY_ON.slice(), payOnAt = 0;
async function getPayOn(force = false): Promise<string[]> {
  if (force || Date.now() - payOnAt > 15000) {
    try { const { data } = await db.from('settings').select('value').eq('key', 'pay_methods').maybeSingle(); payOnV = L.payOn(data?.value); } catch { payOnV = L.DEFAULT_PAY_ON.slice(); }
    payOnAt = Date.now();
  }
  return payOnV;
}
const usesOn = (o: { pay_methods?: unknown }, on: string[]) => (Array.isArray(o.pay_methods) && o.pay_methods.length ? o.pay_methods as string[] : ['bankak']).some((m) => on.includes(m));
// يرمي RATE_LIMITED إن تجاوزت المحفظة حد هذا النوع من العمليات
async function limit(addr: string, kind: string) {
  const [max, win] = L.LIMITS[kind];
  const { data, error } = await db.rpc('p2p_hit', { p_addr: addr, p_kind: kind, p_max: max, p_window_secs: win });
  if (error) throw new Error('SERVER_ERROR');
  if (!data) throw new Error('RATE_LIMITED_' + kind.toUpperCase());
}

// السمعة (تحسين 6): زمن التحرير المعتاد، صفقات آخر 30 يوماً، والتقييم. كل جزء مستقل: فشله لا يعطّل عرض الملف
async function traderStats(addrs: string[]) {
  const out: Record<string, { release_min: number | null; trades_30d: number; rating: ReturnType<typeof L.ratingSummary> | null }> = {};
  for (const a of addrs) out[a] = { release_min: null, trades_30d: 0, rating: null };
  if (!addrs.length) return out;
  try {
    const { data: rel } = await db.from('audit_log').select('order_id,actor,created_at').eq('event', 'action_release').in('actor', addrs).order('created_at', { ascending: false }).limit(400);
    const ids = [...new Set((rel || []).map((r) => r.order_id).filter(Boolean))];
    if (ids.length) {
      const { data: os } = await db.from('orders').select('id,paid_at,funded_at').in('id', ids);
      const byId = Object.fromEntries((os || []).map((x) => [x.id, x]));
      const per: Record<string, Array<{ from: unknown; at: unknown }>> = {};
      for (const r of rel || []) { const x = byId[r.order_id]; if (x && (per[r.actor] ||= []).length < 20) per[r.actor].push({ from: x.paid_at || x.funded_at, at: r.created_at }); }
      for (const a of addrs) out[a].release_min = L.releaseMinutes(per[a] || []);
    }
  } catch (e) { console.error('stats release', e); }
  try {
    const since = new Date(Date.now() - 30 * 864e5).toISOString(), list = addrs.join(',');
    const { data: r30 } = await db.from('orders').select('buyer,seller').eq('status', 'released').gte('created_at', since).or(`buyer.in.(${list}),seller.in.(${list})`).limit(2000);
    for (const r of r30 || []) { if (out[r.buyer]) out[r.buyer].trades_30d++; if (out[r.seller]) out[r.seller].trades_30d++; }
  } catch (e) { console.error('stats 30d', e); }
  try {
    const { data: rt, error } = await db.from('p2p_ratings').select('ratee,positive').in('ratee', addrs).limit(5000);
    if (!error) { const g: Record<string, Array<{ positive: unknown }>> = {}; for (const r of rt || []) (g[r.ratee] ||= []).push(r); for (const a of addrs) out[a].rating = L.ratingSummary(g[a] || []); }
  } catch (e) { console.error('stats rating', e); }
  return out;
}

async function profilesMap(addresses: string[]) {
  const addrs = [...new Set(addresses)];
  const [{ data }, stats] = await Promise.all([
    db.from('profiles').select('address,nickname,trades_completed,disputes_lost,cancels,verify_status,last_seen_at,created_at').in('address', addrs),
    traderStats(addrs)
  ]);
  return Object.fromEntries((data || []).map((p) => [p.address, {
    nickname: p.nickname, trades_completed: p.trades_completed, disputes_lost: p.disputes_lost,
    verified: p.verify_status === 'approved', completion: L.completionRate(p.trades_completed, p.cancels),
    presence: L.presence(p.last_seen_at), last_seen: p.last_seen_at || null,
    joined_at: p.created_at || null, ...stats[p.address]
  }]));
}

// ===== الإجراءات =====
async function handle(action: string, p: Record<string, any>, me: string | null, attachment = '') {
  await loadCfg();
  // قراءة عامة بدون توقيع
  if (action === 'offers.list') {
    // sell = إعلانات بيع (تبويب "شراء")، buy = إعلانات شراء (تبويب "بيع")
    const side = p.side === 'buy' ? 'buy' : 'sell';
    const { data } = await db.from('offers')
      .select('id,seller,side,network,price_sdg,min_usdt,max_usdt,available_usdt,pay_window_min,created_at,pay_methods')
      .eq('active', true).eq('side', side).eq('network', 'BEP20').gte('available_usdt', MIN_TRADE).order('price_sdg', { ascending: side === 'sell' }).limit(50);
    const rate = await getRate(), payOn = await getPayOn();
    const range = L.priceRange(rate);
    // الإعلانات خارج نطاق سعر الصرف الحالي لا تظهر (مثلاً بعد أن يغيّر المشرف السعر)، ولا إعلان كل طرق دفعه مقفولة
    const shown = (data || []).filter((o) => Number(o.available_usdt) >= Number(o.min_usdt) && usesOn(o, payOn) &&
      (!range || (Number(o.price_sdg) >= range.min && Number(o.price_sdg) <= range.max)));
    // الإعلانات القديمة المكررة: أفضل إعلان واحد لكل بائع (القائمة مرتبة بالأفضل سعراً)
    const seen = new Set();
    let uniq = shown.filter((o) => (seen.has(o.seller) ? false : (seen.add(o.seller), true)));
    // إعلانات البيع: رصيد صاحبها على الشبكة. إن نفد (لا يكفي أقل صفقة) يُوقف الإعلان فوراً ويختفي ويُبلَّغ صاحبه.
    // فشل الفحص لا يخفي الإعلان (فحص طلب الشراء يبقى الحماية الأخيرة)
    if (side === 'sell' && uniq.length) {
      const { data: evs } = await db.from('profiles').select('address,evm_address').in('address', uniq.map((o) => o.seller));
      const evm = Object.fromEntries((evs || []).map((r) => [r.address, r.evm_address]));
      const empty = new Set<string>();
      await Promise.all(uniq.map(async (o) => {
        const usdt = await sellerUsdtCached(o.seller, evm[o.seller]);
        if (usdt != null && L.offerOutOfFunds(usdt, o.min_usdt, await makerBps(o.seller), true)) empty.add(o.id);
      }));
      if (empty.size) {
        const stopped = uniq.filter((o) => empty.has(o.id));
        const { data: off } = await db.from('offers').update({ active: false, stop_reason: L.OUT_OF_FUNDS_REASON }).in('id', stopped.map((o) => o.id)).eq('active', true).select('id,seller');
        for (const r of off || []) {
          await audit(null, 'system', 'offer_auto_stop_funds', { offer: r.id, seller: r.seller });
          await pushTo([r.seller], 'أُوقف إعلان البيع', L.OUT_OF_FUNDS_REASON, 'p2p', 'offer-funds').catch(() => {});
        }
        uniq = uniq.filter((o) => !empty.has(o.id));
      }
    }
    const profs = await profilesMap(uniq.map((o) => o.seller));
    // عمولة كل صاحب إعلان (صفر لمن في عرض التجار الجدد): المنفّذ يرى ما سيُخصم فعلاً
    const mbs = Object.fromEntries(await Promise.all([...new Set(uniq.map((o) => o.seller))].map(async (a) => [a, await makerBps(a)])));
    return { offers: uniq.map((o) => ({ ...o, seller_profile: profs[o.seller] || null, maker_free: mbs[o.seller] === 0 })), fee_bps: FEE_BPS, net_fee: NET_FEE, net_fee_bep: NET_FEE_BEP, min_trade: MIN_TRADE, rate, range, pay_on: payOn };
  }
  // ملف التاجر العام: سمعته كاملة وإعلاناته النشطة. قراءة عامة بلا توقيع (نفس ما يظهر في إعلاناته أصلاً)
  if (action === 'trader.get') {
    const addr = String(p.address || '');
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr)) throw new Error('BAD_ADDRESS');
    const { data: pr } = await db.from('profiles').select('address').eq('address', addr).eq('banned', false).maybeSingle();
    if (!pr) throw new Error('NOT_FOUND');
    const [profs, { data: offs }, rate] = await Promise.all([
      profilesMap([addr]),
      db.from('offers').select('id,seller,side,network,price_sdg,min_usdt,max_usdt,available_usdt,pay_window_min,created_at,pay_methods')
        .eq('seller', addr).eq('active', true).eq('network', 'BEP20').gte('available_usdt', MIN_TRADE).order('created_at', { ascending: false }).limit(10),
      getRate()
    ]);
    const range = L.priceRange(rate), sp = profs[addr] || null, payOn = await getPayOn();
    const offers = (offs || []).filter((o) => Number(o.available_usdt) >= Number(o.min_usdt) && usesOn(o, payOn) &&
      (!range || (Number(o.price_sdg) >= range.min && Number(o.price_sdg) <= range.max))).map((o) => ({ ...o, seller_profile: sp }));
    return { address: addr, profile: sp, offers, pay_on: payOn };
  }
  // رسالة المشرف العامة: قراءة عامة بلا توقيع (شريط و/أو نافذة في الرئيسية). الإصدارات القديمة تقرأ text فقط
  if (action === 'broadcast.get') {
    const { data: bc } = await db.from('settings').select('value').eq('key', 'broadcast').maybeSingle();
    const bv = B.live(bc?.value, Date.now());
    if (bv) delete bv.push; // أرقام الإرسال للمشرف فقط
    return { broadcast: bv };
  }
  if (!me) throw new Error('UNAUTHORIZED');
  const { data: prof } = await db.from('profiles').select('*').eq('address', me).maybeSingle();
  if (prof?.banned) throw new Error('BANNED');
  // آخر نشاط (لمؤشر «نشط» في السوق): كتابة واحدة في الدقيقة على الأكثر، ولا تؤخر الطلب
  if (prof && (!prof.last_seen_at || Date.now() - Date.parse(prof.last_seen_at) > 60000)) {
    db.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('address', me).then(() => {}, () => {});
  }

  // الملف يُنشأ تلقائياً باسم افتراضي، فلا نسأل المستخدم عن اسمه قبل أول عملية
  let profile = prof;
  if (!profile) {
    const { data: created } = await db.from('profiles').upsert({ address: me, nickname: L.defaultNickname(me) }, { onConflict: 'address', ignoreDuplicates: true }).select().maybeSingle();
    profile = created || (await db.from('profiles').select('*').eq('address', me).single()).data;
  }

  if (action === 'me') {
    // تسجيل عنوان 0x للمحفظة (لاستلام التحويلات بالمعرّف أو الرقم على BNB/Ethereum/Polygon)
    if (L.isEvmAddr(p.evm) && String(profile.evm_address || '').toLowerCase() !== String(p.evm).toLowerCase()) {
      const ev = provenEvm(p, me);
      if (ev) { await db.from('profiles').update({ evm_address: ev }).eq('address', me); profile.evm_address = ev; }
    }
    const rate = await getRate();
    const pub = { ...profile, bankak_account: L.maskAccount(profile.bankak_account), completion: L.completionRate(profile.trades_completed, profile.cancels) };
    pub.phone_masked = L.maskPhone(profile.phone);
    pub.pay_methods = Array.isArray(profile.pay_methods) ? profile.pay_methods : [];
    delete pub.id_doc_path; delete pub.phone; delete pub.prev_kyc;
    // escrow: كل الصفقات الجديدة عبر العقد الذكي (none = العقد غير مضبوط، فتُرفض الصفقات)
    const mbps = await makerBps(me);
    return { profile: pub, is_admin: ADMINS.includes(me), promo: await promoView(profile).catch(() => null), maker_fee_bps: mbps, escrow: ESC.CFG.contract ? 'contract' : 'none', escrow_max: await escrowMaxAmount(0).catch(() => null), escrow_max_sell: await escrowMaxAmount(mbps).catch(() => null), fee_bps: FEE_BPS, net_fee: NET_FEE, net_fee_bep: NET_FEE_BEP, min_trade: MIN_TRADE, rate, range: L.priceRange(rate), max_offers: L.MAX_ACTIVE_OFFERS, max_window: MAX_WINDOW, max_trade: Number(MAX_PAYOUT), new_buyer_max: Number(L.NEW_BUYER_MAX_USDT), new_buyer_trades: L.NEW_BUYER_TRADES, release_window_min: RELEASE_WINDOW_MIN, pay_on: await getPayOn(), pay_owned: L.ownedMethods(profile), kyc_v2: true };
  }

  // طرق الدفع المحفوظة (زي بايننس): تُحفظ مرة وتُختار لكل إعلان. بنكك من التوثيق، والاسم دائماً الاسم الموثّق
  if (action === 'paymethods.set') {
    if (profile.verify_status !== 'approved') throw new Error('VERIFY_REQUIRED');
    const list = L.cleanSavedMethods(p.methods);
    // بنكك (بعد 1.0.14) يُعدَّل هنا كبقية الطرق بالاسم الموثّق نفسه، بلا مراجعة جديدة. التطبيق القديم لا يرسل bankak فيبقى كما هو
    const bk = L.cleanBankakUpdate(p.bankak), bankak = bk === undefined ? profile.bankak_account : bk;
    const owned = L.ownedMethods({ bankak_account: bankak, pay_methods: list });
    // لا تُحذف طريقة يستلم عليها إعلان بيع نشط (المشتري سيحوّل لرقم غير موجود)
    const { data: act } = await db.from('offers').select('pay_methods').eq('seller', me).eq('side', 'sell').eq('active', true);
    if ((act || []).some((o) => (Array.isArray(o.pay_methods) && o.pay_methods.length ? o.pay_methods : ['bankak']).some((m: string) => !owned.includes(m)))) throw new Error('METHOD_IN_USE');
    const { error } = await db.from('profiles').update({ pay_methods: list, ...(bk === undefined ? {} : { bankak_account: bk }) }).eq('address', me);
    if (error) throw new Error('DB_ERROR');
    await audit(null, me, 'paymethods_set', { methods: list.map((x) => x.m), ...(bk === undefined ? {} : { bankak: bk ? 'set' : 'removed' }) });
    return { pay_methods: list, pay_owned: owned, bankak_account: L.maskAccount(bankak) };
  }

  // إشعارات Firebase: الجهاز يسجّل رمزه، والعناوين تؤخذ من الطلب الموقّع وملفك (لا يمكن تسجيل محفظة غيرك)
  // خزنة السجل: نص مشفّر على جهاز المستخدم (AES-GCM)، الخادم يحفظه فقط ولا يستطيع قراءته
  if (action === 'vault.put') {
    const blob = String(p.blob || '');
    if (!/^v1\.[A-Za-z0-9+/=]{16,24}\.[A-Za-z0-9+/=]+$/.test(blob) || blob.length > 700000) throw new Error('BAD_VAULT');
    await limit(me, 'vault');
    await db.from('user_vault').upsert({ address: me, blob, updated_at: new Date().toISOString() });
    return { ok: true };
  }
  if (action === 'vault.get') {
    const { data } = await db.from('user_vault').select('blob,updated_at').eq('address', me).maybeSingle();
    return { blob: data?.blob || null, updated_at: data?.updated_at || null };
  }
  if (action === 'push.register') {
    const token = String(p.token || '');
    if (!/^[\w:\-]{20,4096}$/.test(token)) throw new Error('BAD_TOKEN');
    await limit(me, 'push');
    // إشعارات 0x فقط لعنوان مثبت الملكية (المحفوظ في الملف، أو عنوان جديد بتوقيعه)
    const evm = L.isEvmAddr(p.evm) && String(p.evm).toLowerCase() !== String(profile.evm_address || '').toLowerCase() ? (provenEvm(p, me) || String(profile.evm_address || '') || '').toLowerCase() || null : (profile.evm_address ? String(profile.evm_address).toLowerCase() : null);
    await db.from('push_tokens').upsert({ token, address: me, evm, updated_at: new Date().toISOString() });
    return { ok: true };
  }
  if (action === 'push.unregister') {
    await db.from('push_tokens').delete().eq('address', me).eq('token', String(p.token || ''));
    return { ok: true };
  }
  if (action === 'profile.set') {
    const nickname = L.cleanNickname(p.nickname);
    await limit(me, 'profile');
    await db.from('profiles').update({ nickname }).eq('address', me);
    return { ok: true };
  }

  if (action === 'verify.submit') {
    // الموثّق يمكنه طلب تغيير حساب بنكك: يعود للمراجعة وتتوقف إعلاناته حتى القبول
    const changing = profile.verify_status === 'approved' && p.change === true;
    if (profile.verify_status === 'approved' && !changing) throw new Error('ALREADY_VERIFIED');
    if (profile.verify_status === 'pending') throw new Error('VERIFY_PENDING');
    const v = L.validateKyc({ ...p, id_image: attachment });
    if (await sha256Hex(attachment) !== String(p.image_sha256)) throw new Error('BAD_ID_IMAGE');
    await limit(me, 'verify');
    const path = me + '/' + Date.now() + '.jpg';
    const { error: upErr } = await db.storage.from('kyc').upload(path, b64bytes(v.image_b64), { contentType: 'image/jpeg' });
    if (upErr) throw new Error('UPLOAD_FAILED');
    if (profile.id_doc_path) await db.storage.from('kyc').remove([profile.id_doc_path]);
    await db.from('profiles').update({
      verify_status: 'pending', full_name: v.full_name, phone: v.phone, bankak_account: v.bankak_account || profile.bankak_account || null, id_doc_path: path, verify_note: null,
      phone_link_pref: p.phone_link !== false, ...(L.isEvmAddr(p.evm) && String(p.evm).toLowerCase() !== String(profile.evm_address || '').toLowerCase() && provenEvm(p, me) ? { evm_address: provenEvm(p, me) } : {}),
      prev_kyc: changing ? { full_name: profile.full_name, phone: profile.phone, bankak_account: profile.bankak_account, verified_at: profile.verified_at } : null
    }).eq('address', me);
    if (changing) await db.from('offers').update({ active: false }).eq('seller', me).eq('active', true);
    await audit(null, me, changing ? 'verify_change' : 'verify_submit');
    // بلا اسم أو رقم في نص الإشعار (يظهر على شاشة القفل): التفاصيل في لوحة الأدمن
    await pushTo(ADMINS, changing ? (v.bankak_account && v.bankak_account !== profile.bankak_account ? 'طلب تغيير حساب بنكك' : 'طلب تعديل بيانات توثيق') : 'طلب توثيق جديد', 'افتح لوحة الأدمن ← طلبات التوثيق للمراجعة.', 'verify-admin', 'verify-admin');
    return { ok: true, verify_status: 'pending' };
  }

  // ===== الإرسال برقم الهاتف (اختياري، للموثّقين فقط) =====
  if (action === 'phone.link') {
    const on = p.on === true;
    if (on && (profile.verify_status !== 'approved' || !profile.phone)) throw new Error('VERIFY_REQUIRED');
    if (on) {
      // رقم واحد لمحفظة واحدة، حتى لا يصل تحويل إلى شخص آخر
      const { data: taken } = await db.from('profiles').select('address').eq('phone', profile.phone).eq('phone_link', true).neq('address', me).limit(1).maybeSingle();
      if (taken) throw new Error('PHONE_TAKEN');
    }
    await db.from('profiles').update({ phone_link: on, ...(on && L.isEvmAddr(p.evm) && String(p.evm).toLowerCase() !== String(profile.evm_address || '').toLowerCase() && provenEvm(p, me) ? { evm_address: provenEvm(p, me) } : {}) }).eq('address', me);
    await audit(null, me, on ? 'phone_link_on' : 'phone_link_off');
    return { ok: true, phone_link: on };
  }
  if (action === 'phone.lookup') {
    // متوقف: الواجهة لا تستخدمه منذ التحويل بالمعرّف، وكان يسمح بربط أرقام الهواتف بالعناوين
    throw new Error('NOT_ALLOWED');
  }

  // التحويل بمعرّف صُرّة: يعيد عنوانَي المستلم (TRON و0x) فيُرسَل على أي شبكة يختارها المرسل
  if (action === 'id.lookup') {
    const sid = L.normalizeSarraId(p.id);
    await limit(me, 'id_lookup');
    const { data: r } = await db.from('profiles').select('address,evm_address,nickname,full_name,verify_status').eq('sarra_id', sid).eq('banned', false).maybeSingle();
    if (!r) throw new Error('ID_NOT_FOUND');
    if (r.address === me) throw new Error('SELF_SEND');
    const verified = r.verify_status === 'approved';
    return { address: r.address, evm_address: r.evm_address || null, name: verified ? L.maskName(r.full_name) : r.nickname, verified, id: sid };
  }

  // هل مرسل تحويلة وردت إليّ مستخدم صُرّة؟ الرد صح/خطأ فقط: لا اسم ولا معرّف ولا عنوان آخر.
  // يُقبل السؤال فقط عن عنوان ظهر مرسلاً في آخر تحويلات وردت فعلاً لصاحب الطلب (TronGrid، طلبان على الأكثر)،
  // فلا تصلح الدالة لفحص قائمة عناوين عشوائية. أي عنوان لم يرسل لك = خطأ (لا نميّز «لم يرسل» من «غير مسجّل»).
  if (action === 'addr.sarra') {
    const a = String(p.addr || '');
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a) || a === me) return { sarra: false };
    await limit(me, 'addr_sarra');
    if (!(await sentToMe(a, me))) return { sarra: false };
    const [{ data: pr }, { data: pt }] = await Promise.all([
      db.from('profiles').select('address').eq('address', a).eq('banned', false).limit(1),
      db.from('push_tokens').select('address').eq('address', a).limit(1)
    ]);
    return { sarra: !!((pr && pr.length) || (pt && pt.length)) };
  }

  if (action === 'balance.check') {
    if (p.network === 'BEP20') {
      if (!L.isEvmAddr(profile.evm_address)) throw new Error('EVM_REQUIRED');
      const b = await bscBalances(profile.evm_address);
      return { network: 'BEP20', usdt: L.fromMicro(b.usdt), bnb: (Number(b.bnb / 1000000000000n) / 1e6).toFixed(5), min_bnb: L.fromWei(L.SELLER_MIN_BNB_WEI),
        max_sell: await maxSellFor('BEP20', b.usdt, await makerBps(me)), sell_fee_bps: await makerBps(me) };
    }
    const b = await onchainBalances(me);
    return { network: 'TRC20', usdt: L.fromMicro(b.usdt), trx: (Number(b.trx) / 1e6).toFixed(2) };
  }

  if (action === 'offer.create') {
    if (await paused('p2p')) throw new Error('MARKET_PAUSED');
    if (isRestricted(profile)) throw new Error('RESTRICTED');
    // لا إعلان بيع بدون توثيق، وحساب بنكك هو الحساب الموثّق نفسه
    if (profile.verify_status !== 'approved') throw new Error('VERIFY_REQUIRED');
    // لقطة الاسم والرقم في الإعلان: من أول طريقة في الإعلان يملكها، أو أي طريقة محفوظة (بعد فك التوثيق من بنكك قد لا يكون عنده بنكك)
    const owned0 = L.ownedMethods(profile);
    const payMethods = L.offerPayMethods(p.pay_methods, p.side === 'buy' ? 'buy' : 'sell', await getPayOn(), owned0);
    const d0 = [...payMethods, ...owned0].map((m) => L.payDetails(m, profile)).find(Boolean);
    if (!d0) throw new Error('PAY_METHOD_NOT_SAVED');
    const v = L.validateOffer({ ...p, bankak_name: d0.name, bankak_account: d0.acct }, MIN_TRADE);
    if (v.pay_window_min > MAX_WINDOW) throw new Error('BAD_WINDOW');
    // سقف التحويل (payoutGuard): إعلان أو صفقة فوقه تتموّل ثم يفشل تحريرها، فنرفضها من البداية
    if (Number(v.max_usdt) > Number(MAX_PAYOUT)) throw new Error('MAX_TOO_HIGH');
    // إعلان شراء من حساب جديد: صاحبه هو المشتري، فحدّه الأعلى لا يتجاوز سقف المشتري الجديد
    if (v.side === 'buy' && L.newBuyerLimitHit(profile.trades_completed, v.max_usdt)) throw new Error('NEW_ACCOUNT_MAX');
    L.checkPrice(v.price_sdg, await getRate());
    // إعلان البيع: لا يمكن عرض مبلغ غير موجود في المحفظة فعلاً
    const network = L.requireP2pNetwork(p.network);
    if (!L.isEvmAddr(profile.evm_address)) throw new Error('EVM_REQUIRED');
    // أكبر صفقة من الإعلان يجب أن تسعها حدود عقد الضمان (البائع في إعلان البيع يودع الكمية + عمولته، والمنفّذ لإعلان شراء الكمية فقط)
    const biggest = Number(v.max_usdt) < Number(v.available_usdt) ? v.max_usdt : v.available_usdt;
    const mb = await makerBps(me);
    await escrowCheck(network, L.escrowBase({ amount_usdt: biggest, seller_fee_usdt: v.side === 'sell' ? L.feeFor(biggest, mb) : '0' }), null);
    if (v.side === 'sell') {
      const f = await sellerFunds(network, me, profile.evm_address);
      const { data: mine } = await db.from('offers').select('available_usdt').eq('seller', me).eq('side', 'sell').eq('network', network).eq('active', true);
      const committed = (mine || []).reduce((s, o) => s + L.toMicro(String(o.available_usdt)), 0n);
      // الكمية + عمولة صاحب الإعلان (0.5%): نفس فحص الطلب، فلا يُقبل إعلان تفشل صفقته الكاملة
      if (f.usdt - committed < L.sellerNeed(v.available_usdt, mb, true)) throw new Error('INSUFFICIENT_SELLER_USDT');
      f.check('0');
    }
    // إعلان واحد نشط لكل نوع (بيع/شراء): التكرار يملأ السوق بنفس الشخص
    const { count: same } = await db.from('offers').select('id', { count: 'exact', head: true }).eq('seller', me).eq('side', v.side).eq('network', network).eq('active', true);
    if ((same || 0) > 0) throw new Error('DUP_OFFER');
    const { count } = await db.from('offers').select('id', { count: 'exact', head: true }).eq('seller', me).eq('active', true);
    if ((count || 0) >= L.MAX_ACTIVE_OFFERS) throw new Error('MAX_OFFERS');
    await limit(me, 'offer_create');
    const { data, error } = await db.from('offers').insert({ ...v, network, seller: me, pay_methods: payMethods }).select().single();
    if (error) throw new Error('DB_ERROR');
    await audit(null, me, 'offer_create', { id: data.id });
    // أول إعلان لتاجر جديد يحجز له مكاناً في العرض إن بقي مكان (فشل الحجز لا يُفشل الإعلان)
    const promo = await tryClaimPromo(profile).catch(() => null);
    return { offer: data, promo: promo ? { ...promo, days_left: L.promoDaysLeft(promo.ends_at, Date.now()) } : null };
  }
  if (action === 'offers.mine') {
    // إعلانات قديمة بقيت نشطة بكمية نفدت (قبل هذا الإصلاح): تُوقَف عند عرض «إعلاناتي»
    const { data: stale } = await db.from('offers').select('id,available_usdt,min_usdt').eq('seller', me).eq('active', true);
    for (const f of stale || []) if (Number(f.available_usdt) < Number(f.min_usdt)) await stopIfSoldOut(f.id);
    // «إعلاناتي»: المتوقف الأقدم من 30 يوماً لا يظهر (يُحذف يومياً إن لم يُفتح عليه طلب)
    const adCut = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data } = await db.from('offers').select('*').eq('seller', me).or(`active.eq.true,created_at.gt.${adCut}`).order('created_at', { ascending: false }).limit(50);
    return { offers: data || [] };
  }
  if (action === 'offer.close') {
    await db.from('offers').update({ active: false }).eq('id', p.id).eq('seller', me);
    return { ok: true };
  }
  // تشغيل إعلان أوقفه صاحبه (أو أُوقف لنفاد الرصيد): نفس فحوص الإنشاء، وإعلان أوقفته الإدارة أو أُوقف بسبب الحساب لا يُشغَّل من هنا
  if (action === 'offer.resume') {
    if (await paused('p2p')) throw new Error('MARKET_PAUSED');
    if (isRestricted(profile)) throw new Error('RESTRICTED');
    if (profile.verify_status !== 'approved') throw new Error('VERIFY_REQUIRED');
    const { data: f } = await db.from('offers').select('*').eq('id', String(p.id)).eq('seller', me).maybeSingle();
    if (!f) throw new Error('NOT_FOUND');
    if (f.active) return { offer: f };
    if (f.stop_reason && f.stop_reason !== L.OUT_OF_FUNDS_REASON) throw new Error('OFFER_ADMIN_STOPPED');
    if (!L.isTradableOffer(f) || Number(f.available_usdt) < Number(f.min_usdt) || Number(f.available_usdt) < MIN_TRADE) throw new Error('OFFER_SOLD_OUT');
    L.checkPrice(f.price_sdg, await getRate());
    if (f.side === 'buy' && L.newBuyerLimitHit(profile.trades_completed, f.max_usdt)) throw new Error('NEW_ACCOUNT_MAX');
    const rb = await makerBps(me);
    await escrowCheck(f.network, L.escrowBase({ amount_usdt: String(Math.min(Number(f.max_usdt), Number(f.available_usdt))), seller_fee_usdt: f.side === 'sell' ? L.feeFor(Math.min(Number(f.max_usdt), Number(f.available_usdt)), rb) : '0' }), null);
    if (f.side === 'sell') {
      if (!L.isEvmAddr(profile.evm_address)) throw new Error('EVM_REQUIRED');
      const fu = await sellerFunds(f.network, me, profile.evm_address);
      const { data: mine } = await db.from('offers').select('available_usdt').eq('seller', me).eq('side', 'sell').eq('network', f.network).eq('active', true);
      const committed = (mine || []).reduce((s, o) => s + L.toMicro(String(o.available_usdt)), 0n);
      if (fu.usdt - committed < L.sellerNeed(f.available_usdt, rb, true)) throw new Error('INSUFFICIENT_SELLER_USDT');
      fu.check('0');
    }
    const { count: same } = await db.from('offers').select('id', { count: 'exact', head: true }).eq('seller', me).eq('side', f.side).eq('network', f.network).eq('active', true);
    if ((same || 0) > 0) throw new Error('DUP_OFFER');
    const { count } = await db.from('offers').select('id', { count: 'exact', head: true }).eq('seller', me).eq('active', true);
    if ((count || 0) >= L.MAX_ACTIVE_OFFERS) throw new Error('MAX_OFFERS');
    await limit(me, 'offer_create');
    const { data, error } = await db.from('offers').update({ active: true, stop_reason: null }).eq('id', f.id).eq('seller', me).eq('active', false).select().maybeSingle();
    if (error || !data) throw new Error('DB_ERROR');
    await audit(null, me, 'offer_resume', { id: f.id });
    return { offer: data };
  }

  if (action === 'order.create') {
    if (await paused('p2p')) throw new Error('MARKET_PAUSED');
    if (isRestricted(profile)) throw new Error('RESTRICTED');
    const amount = L.fromMicro(L.toMicro(String(p.amount)));
    if (Number(amount) > Number(MAX_PAYOUT)) throw new Error('MAX_TOO_HIGH');
    const { data: offer } = await db.from('offers').select('*').eq('id', p.offer_id).single();
    if (!offer || !offer.active || !L.isTradableOffer(offer)) throw new Error('OFFER_UNAVAILABLE');
    if (offer.seller === me) throw new Error('OWN_OFFER');
    const range = L.priceRange(await getRate());
    if (range && (Number(offer.price_sdg) < range.min || Number(offer.price_sdg) > range.max)) throw new Error('OFFER_UNAVAILABLE');
    const side = offer.side === 'buy' ? 'buy' : 'sell';
    const payMethod = L.pickPayMethod(p.pay_method, offer.pay_methods, await getPayOn());
    const { seller, buyer } = L.orderParties(offer, me);
    // الشراء من إعلان بيع يتطلب التوثيق: البائع يرى اسمك الموثّق ويطابقه باسم المحوِّل في بنكك (يمنع التحويل من حساب مسروق)
    if (side === 'sell' && profile.verify_status !== 'approved') throw new Error('VERIFY_REQUIRED');
    // سقف المشتري الجديد: أقل من 3 صفقات مكتملة = 20 USDT كحد أقصى للصفقة
    {
      const bt = buyer === me ? profile.trades_completed : (await db.from('profiles').select('trades_completed').eq('address', buyer).maybeSingle()).data?.trades_completed;
      if (L.newBuyerLimitHit(bt, amount)) throw new Error(buyer === me ? 'NEW_ACCOUNT_LIMIT' : 'OWNER_NEW_LIMIT');
    }
    // حد الطلبات المفتوحة يخص الطلبات التي فتحتها أنت (لا الطلبات التي وصلت لإعلاناتك)
    const { data: open } = await db.from('orders').select('id').or(`and(side.eq.sell,buyer.eq.${me}),and(side.eq.buy,seller.eq.${me})`).in('status', L.LIMIT_OPEN_STATUSES);
    if ((open || []).length >= L.MAX_OPEN_ORDERS) throw new Error('TOO_MANY_OPEN');
    // حد الطلبات المعلّقة (بانتظار الإيداع) على الإعلان الواحد: يمنع إخفاء إعلان بائع بطلبات وهمية متكررة
    const { data: waitingRows } = await db.from('orders').select('id,buyer,seller').eq('offer_id', offer.id).eq('status', 'awaiting_deposit');
    // طلب واحد بانتظار الإيداع لكل شخص على الإعلان نفسه: لا يحجز شخص واحد الإعلان بطلبين
    if ((waitingRows || []).some((r) => r.buyer === me || r.seller === me)) throw new Error('ALREADY_WAITING');
    if ((waitingRows || []).length >= L.MAX_WAITING_PER_OFFER) throw new Error('OFFER_BUSY');
    const network = offer.network === 'BEP20' ? 'BEP20' : 'TRC20';
    // مشترٍ ألغى كثيراً بعد إيداع البائع: لا طلبات جديدة يكون فيها مشترياً حتى تمر المهلة.
    // تعذّر الفحص = نسمح (لا نوقف السوق بخطأ مؤقت)، فالحد رادع لا حماية مالية
    {
      const since = new Date(Date.now() - Math.max(...L.BUYER_FUNDED_CANCEL_LIMITS.map((x) => x[1])) * 1000).toISOString();
      const { data: bc, error: bcErr } = await db.from('audit_log').select('created_at').eq('actor', buyer).eq('event', 'buyer_cancel_funded').gte('created_at', since).limit(20);
      if (!bcErr && L.buyerCancelBlocked((bc || []).map((r) => r.created_at), Date.now())) throw new Error(buyer === me ? 'BUYER_CANCEL_LIMIT' : 'OFFER_UNAVAILABLE');
    }
    const { data: sp } = await db.from('profiles').select('evm_address').eq('address', seller).maybeSingle();
    const { data: bp } = await db.from('profiles').select('evm_address').eq('address', buyer).maybeSingle();
    const sellerEvm = seller === me ? profile.evm_address : sp?.evm_address, buyerEvm = buyer === me ? profile.evm_address : bp?.evm_address;
    if (network === 'BEP20' && (!L.isEvmAddr(sellerEvm) || !L.isEvmAddr(buyerEvm))) throw new Error(L.isEvmAddr(me === seller ? sellerEvm : buyerEvm) ? 'OFFER_UNAVAILABLE' : 'EVM_REQUIRED');
    // تفاصيل الدفع لطريقة الطلب: الاسم الموثّق للبائع ورقمه في هذه الطريقة (لقطة ثابتة داخل الطلب)
    let payName = offer.bankak_name, payAccount = offer.bankak_account;
    if (side === 'sell') {
      const { data: spf } = await db.from('profiles').select('full_name,bankak_account,pay_methods').eq('address', seller).maybeSingle();
      const d = spf && L.payDetails(payMethod, spf);
      if (d) { payName = d.name; payAccount = d.acct; } else if (payMethod !== 'bankak' || !payAccount) throw new Error('OFFER_UNAVAILABLE');
    }
    // عقد الضمان فقط: لا رسوم شبكة بـ USDT على الطرفين (غاز «دفعت» والتحرير على المُمرِّر)، فقط عمولة المنصة.
    // الإيداع (الكمية + عمولة البائع صاحب إعلان البيع) داخل سقف العقد، وإلا يُرفض الطلب قبل حجز الكمية
    // عمولة صاحب الإعلان (صفر إن كان في عرض التجار الجدد)، تُثبَّت في الطلب عند إنشائه
    const ob = await makerBps(offer.seller);
    await escrowCheck(network, L.escrowBase({ amount_usdt: amount, seller_fee_usdt: side === 'sell' ? L.feeFor(amount, ob) : '0' }), [seller, buyer]);
    const viaContract = true;
    if (side === 'buy') {
      if (profile.verify_status !== 'approved') throw new Error('VERIFY_REQUIRED');
      const d = L.payDetails(payMethod, profile);
      if (!d) throw new Error('PAY_METHOD_NOT_SAVED');
      const f = await sellerFunds(network, me, profile.evm_address);
      if (f.usdt < L.sellerNeed(amount, 0, viaContract)) throw new Error('INSUFFICIENT_SELLER_USDT'); // البائع المنفّذ لإعلان شراء بلا عمولة
      f.check('0');
      payName = d.name; payAccount = d.acct;
    }
    await limit(me, 'order_create');
    if (side === 'sell') {
      const sb = await sellerFunds(network, offer.seller, sellerEvm ?? null).catch(() => null);
      // البائع صاحب إعلان البيع يودع الكمية + عمولته
      if (sb && sb.usdt < L.sellerNeed(amount, ob, viaContract)) {
        if (L.offerOutOfFunds(sb.usdt, offer.min_usdt, ob, true)) await db.from('offers').update({ active: false }).eq('id', offer.id);
        throw new Error('SELLER_INSUFFICIENT');
      }
    }
    const { data: ok } = await db.rpc('p2p_reserve', { p_offer: offer.id, p_amount: amount });
    if (!ok) throw new Error('AMOUNT_UNAVAILABLE');
    // العمولة على صاحب الإعلان فقط: البائع في إعلان البيع، والمشتري في إعلان الشراء
    const fees = L.orderFees(amount, ob, viaContract ? '0' : netFeeOf(network), side);
    const total = Math.round(Number(amount) * Number(offer.price_sdg) * 100) / 100;
    const { data: order, error } = await db.from('orders').insert({
      offer_id: offer.id, seller, buyer, amount_usdt: amount, side, network,
      seller_payout: network === 'BEP20' ? sellerEvm : seller, buyer_payout: network === 'BEP20' ? buyerEvm : buyer,
      price_sdg: offer.price_sdg, total_sdg: total, fee_usdt: fees.fee_usdt, seller_fee_usdt: fees.seller_fee_usdt, pay_name: payName, pay_account: payAccount, pay_method: payMethod
    }).select().single();
    if (error) {
      await db.rpc('p2p_unreserve', { p_offer: offer.id, p_amount: amount });
      // قيود ترحيل 035 (طلبات متزامنة تجاوزت الحد): نفس رسائل الفحص أعلاه بدل خطأ عام
      const lim = /TOO_MANY_OPEN|ALREADY_WAITING|OFFER_BUSY/.exec(error.message || '');
      throw new Error(lim ? lim[0] : 'DB_ERROR');
    }
    const expires = new Date(Date.now() + DEPOSIT_LIFETIME * 60000).toISOString();
    const { data: upd } = await db.from('orders').update({ escrow_kind: 'contract', escrow_pay_window: EL.payWindowFor(offer.pay_window_min), deposit_address: ESC.CFG.contract, deposit_amount: L.escrowBase(order), deposit_expires_at: expires })
      .eq('id', order.id).select().single();
    await audit(order.id, me, 'order_create', { amount, escrow: 'contract' });
    return { order: publicOrder(upd, offer, me) };
  }

  if (action === 'orders.mine') {
    // الصفقة الناجحة تختفي من «طلباتي» بعد 3 أيام (قرار المالك)؛ الملغاة والمفتوحة والنزاعات تبقى ظاهرة
    const doneCut = new Date(Date.now() - 3 * 864e5).toISOString();
    const { data } = await db.from('orders').select('*').or(`buyer.eq.${me},seller.eq.${me}`).or(`status.neq.released,updated_at.gt.${doneCut}`).order('created_at', { ascending: false }).limit(30);
    const list = await Promise.all((data || []).map(expireStale));
    const profs = await profilesMap(list.flatMap((o) => [o.buyer, o.seller]));
    return { orders: list.map((o) => ({ ...publicOrder(o, null, me), buyer_profile: profs[o.buyer], seller_profile: profs[o.seller] })) };
  }

  if (action === 'order.get' || action === 'order.action' || action === 'message.send' || action === 'order.refresh' || action === 'receipt.upload' || action === 'receipt.list' || action === 'order.rate' || action === 'chat.typing' || action === 'message.image') {
    const { data: o0 } = await db.from('orders').select('*').eq('id', p.id).maybeSingle();
    if (!o0) throw new Error('NOT_FOUND');
    const role = L.roleOf(o0 as L.Order, me, ADMINS);
    if (!role) throw new Error('NOT_FOUND');
    // مؤشر «بيكتب…»: سطر واحد بآخر وقت، بلا تحميل الطلب كاملاً ولا تغيير حالته
    if (action === 'chat.typing') {
      if (['cancelled', 'released', 'refunded'].includes(o0.status) && role !== 'admin') return { ok: true };
      await limit(me, 'typing');
      await db.from('chat_typing').upsert({ order_id: o0.id, who: me, at: new Date().toISOString() });
      return { ok: true };
    }
    let o = await expireStale(o0);

    if (action === 'order.refresh' && o.status === 'awaiting_deposit' && o.escrow_kind === 'contract') {
      const d = await contractDeal(o); if (d) o = (await markFunded(o, 'chain', d)) || o;
    }
    // «دفعت» موقّع ومحفوظ ولم يصل السلسلة بعد: نعيد إرساله مع كل فتح للطلب (والجدولة كل دقيقة تفعل نفس الشيء)
    if (o.escrow_kind === 'contract' && o.status === 'funded' && o.escrow_paid_sig) o = (await relayPaid(o)) || o;
    if (action === 'order.refresh' && o.status === 'awaiting_deposit' && o.deposit_track_id) {
      // احتياط إن تأخر إشعار OxaPay: نسأل عن حالة الإيداع مباشرة
      const info = await paymentInfo(o.deposit_track_id).catch(() => null);
      if (L.paymentMatches(info, o)) o = (await markFunded(o)) || o;
    }

    if (action === 'order.action') {
      if (role === 'admin' && L.payoutRetryBlocked(o as any, String(p.action), p.confirmed_unpaid)) throw new Error('PAYOUT_UNKNOWN_CONFIRM');
      if (role === 'admin') { const mb = L.markSettledBlocked(o as any, String(p.action), p.confirmed_paid, Date.now()); if (mb) throw new Error(mb); }
      const tr = L.transitionFor(o as L.Order, role, String(p.action), Date.now());
      // عقد الضمان: كل حركة على السلسلة تحتاج توقيع صاحبها (البائع، المشتري، أو المشرف) أو انتهاء مهلة في العقد.
      // نتحقق قبل تغيير أي شيء عندنا؛ إعلان «دفعت» يُسجَّل على السلسلة أولاً (يمنع استرداد البائع التلقائي)
      let ePlan: any = null;
      if (o.escrow_kind === 'contract') {
        ePlan = await ESC.plan(o, role, String(p.action), String(p.sig || ''));
        // توقيع الطرف (بعد التحقق منه في plan) يُحفظ قبل أي إرسال: لو المُمرِّر أو الشبكة فشلوا، نعيد الإرسال به بدون المستخدم
        const col = ePlan.when !== 'none' && (ePlan.signer === 'buyer' || ePlan.signer === 'seller') && ePlan.sig === String(p.sig || '') ? EL.sigColumn(ePlan.fn) : null;
        if (col) { await db.from('orders').update({ [col]: ePlan.sig }).eq('id', o.id); (o as any)[col] = ePlan.sig; }
        if (ePlan.when === 'pre') {
          try { await ESC.exec(o, ePlan); await relayerLowAlert(); }
          catch (e) {
            console.log('escrow pre failed', o.id, String((e as Error)?.message || e).slice(0, 160));
            await audit(o.id, me, 'mark_paid_chain_pending', { error: String((e as Error)?.message || e).slice(0, 200) }).catch(() => {});
            await pushTo(ADMINS, '«دفعت» ما اتسجّل على الشبكة', 'توقيع المشتري محفوظ وبنعيد إرساله كل دقيقة. لو المشكلة رصيد المُمرِّر اشحنه من لوحة المشرف ← المالية والعقد', 'admin', 'paid-pending-' + o.id);
            throw new Error('CHAIN_PAID_SAVED');
          }
        }
      }
      // F4: استرداد إيداع وصل لطلب ملغى. بلا إيداع مؤكد في OxaPay لهذا الطلب = رفض قبل تغيير الحالة (لا refund_failed وهمي)
      if (role === 'admin' && p.action === 'admin_refund' && o.status === 'cancelled' && o.escrow_kind !== 'contract') {
        if (!o.deposit_track_id) throw new Error('NO_DEPOSIT');
        const info = await paymentInfo(o.deposit_track_id).catch(() => null);
        if (!info) throw new Error('DEPOSIT_CHECK_FAILED');
        if (!L.paymentMatches(info, o)) throw new Error('NO_DEPOSIT');
      }
      if (p.action === 'cancel') await limit(me, 'order_cancel');
      // إلغاء طلب بانتظار الإيداع: نسأل OxaPay أولاً. إيداع وصل = يُعلَّم مموّلاً بدل إلغاء طلب فيه أموال البائع،
      // وإيداع في الطريق = ننتظره. تعذّر السؤال = لا إلغاء الآن (كما في الإلغاء التلقائي عند انتهاء المهلة)
      if (p.action === 'cancel' && o.status === 'awaiting_deposit' && o.deposit_track_id) {
        let info: any = null;
        try { info = await paymentInfo(o.deposit_track_id); } catch { throw new Error('DEPOSIT_CHECK_FAILED'); }
        if (L.paymentMatches(info, o)) { await markFunded(o); await audit(o.id, me, 'cancel_blocked_funded', {}); throw new Error('DEPOSIT_ARRIVED'); }
        const blocked = L.cancelBlockedByDeposit(info);
        if (blocked) { await audit(o.id, me, 'cancel_blocked', { status: info?.status ?? null }); throw new Error(blocked); }
      }
      // نفس الحماية لعقد الضمان: إيداع وصل للعقد = يُعلَّم مموّلاً بدل إلغاء طلب فيه أموال البائع. تعذّر القراءة = لا إلغاء الآن
      if (p.action === 'cancel' && o.status === 'awaiting_deposit' && o.escrow_kind === 'contract') {
        let d: any = null;
        try { d = await ESC.readDeal(EL.dealIdOf(o.id, o.seller_payout)); } catch { throw new Error('DEPOSIT_CHECK_FAILED'); }
        if (d && (d.state === EL.STATE.Open || d.state === EL.STATE.Paid)) {
          if (EL.dealMatches(d, EL.dealTerms(o as any))) { await markFunded(o, 'chain', d); await audit(o.id, me, 'cancel_blocked_funded', { escrow: 'contract' }); throw new Error('DEPOSIT_ARRIVED'); }
          throw new Error('ESCROW_MISMATCH');
        }
      }
      const patch: Record<string, any> = { status: tr.to };
      if (tr.to === 'paid') patch.paid_at = new Date().toISOString();
      if (tr.to === 'disputed') { patch.dispute_by = me; patch.dispute_reason = (() => { try { return L.cleanChatBody(p.reason).slice(0, 500); } catch { return ''; } })(); }
      if (role === 'admin') patch.resolved_by = me;
      const { data: locked } = await db.from('orders').update(patch).eq('id', o.id).in('status', tr.from).select().maybeSingle();
      if (!locked) throw new Error('INVALID_STATE');
      await audit(o.id, me, 'action_' + p.action, { from: o.status, to: tr.to, ...(p.confirmed_unpaid === true ? { confirmed_unpaid: true, prev_error: o.payout_error } : {}) });
      if (tr.to === 'cancelled') {
        await db.rpc('p2p_unreserve_order', { p_order: o.id }); await stopIfSoldOut(o.offer_id);
      }
      // كل إلغاء من طرف (قبل الحجز أو بعده) يُحسب في نسبة الإتمام
      if (role !== 'admin' && p.action === 'cancel') await bumpCancel(me);
      // إلغاء المشتري بعد الإيداع: يُسجَّل حدثاً مستقلاً يعدّه حد BUYER_CANCEL_LIMIT عند فتح طلب جديد
      if (role === 'buyer' && p.action === 'cancel' && tr.refund) await audit(o.id, me, 'buyer_cancel_funded', { amount: o.amount_usdt });
      // خسارة نزاع: تُحسب على الخاسر، ويُقيَّد تلقائياً من فتح طلبات جديدة (7 أيام، ثم 30، ثم سنة)
      if (role === 'admin' && o.status === 'disputed' && (p.action === 'admin_refund' || p.action === 'admin_release')) {
        const loser = p.action === 'admin_refund' ? o.buyer : o.seller;
        const { data: s } = await db.from('profiles').select('disputes_lost,restricted_until').eq('address', loser).single();
        if (s) {
          const lost = s.disputes_lost + 1, until = EL.autoRestrictUntil(lost, Date.now(), s.restricted_until);
          await db.from('profiles').update({ disputes_lost: lost, restricted_until: until, restrict_reason: 'خسارة نزاع في صفقة P2P' }).eq('address', loser);
          await audit(o.id, me, 'auto_restrict', { who: loser, disputes_lost: lost, until });
        }
      }
      if (tr.marked) { // تسجيل يدوي بلا دفع: نُكمل المحاسبة كما لو أن settle نجح
        await audit(o.id, me, 'admin_marked_' + tr.to, { prev_status: o.status, prev_error: o.payout_error || null, payout_track_id: String(p.payout_track_id || '').slice(0, 80) || null });
        if (p.payout_track_id) await db.from('orders').update({ payout_track_id: String(p.payout_track_id).slice(0, 80), payout_error: null }).eq('id', o.id);
        if (tr.to === 'released') { for (const a of [o.buyer, o.seller]) { const { data: pr } = await db.from('profiles').select('trades_completed').eq('address', a).single(); if (pr) await db.from('profiles').update({ trades_completed: pr.trades_completed + 1 }).eq('address', a); } await stopIfSoldOut(o.offer_id); }
        else { await db.rpc('p2p_unreserve_order', { p_order: o.id }); await stopIfSoldOut(o.offer_id); }
      }
      if (tr.release) locked.status = await settle(locked, 'release', me, ePlan);
      if (tr.refund) locked.status = await settle(locked, 'refund', me, ePlan);
      o = locked;
    }

    if (action === 'receipt.upload') {
      if (!L.canUploadReceipt(o as L.Order, role)) throw new Error('NOT_ALLOWED');
      const r = L.validateReceipt(attachment);
      if (await sha256Hex(attachment) !== String(p.sha256)) throw new Error('BAD_RECEIPT_TYPE');
      const { count } = await db.from('order_receipts').select('id', { count: 'exact', head: true }).eq('order_id', o.id).eq('uploader', me);
      if ((count || 0) >= L.MAX_RECEIPTS) throw new Error('MAX_RECEIPTS');
      await limit(me, 'receipt');
      const ext = r.mime === 'image/png' ? 'png' : r.mime === 'image/webp' ? 'webp' : 'jpg';
      const path = o.id + '/' + Date.now() + '.' + ext;
      const { error: upErr } = await db.storage.from('receipts').upload(path, r.bytes, { contentType: r.mime, upsert: false });
      if (upErr) throw new Error('UPLOAD_FAILED');
      const hash = await sha256Hex(attachment);
      const { error: insErr } = await db.from('order_receipts').insert({ order_id: o.id, uploader: me, path, mime: r.mime, size_bytes: r.bytes.length, sha256: hash });
      if (insErr) { await db.storage.from('receipts').remove([path]); throw new Error(/MAX_RECEIPTS/.test(insErr.message || '') ? 'MAX_RECEIPTS' : 'DB_ERROR'); }
      await audit(o.id, me, 'receipt_upload', { size: r.bytes.length, mime: r.mime, sha256: hash.slice(0, 16) });
      await db.from('messages').insert({ order_id: o.id, sender: me, body: role === 'seller' ? '📎 رفع البائع دليلاً (كشف حساب بنكك)' : '📎 رفع المشتري إيصال تحويل بنكك' });
    }
    // صورة في المحادثة (1.0.24): مخزن خاص (receipts) تحت مجلد الطلب، ولا يصلها إلا طرفا الصفقة والمشرف عبر روابط مؤقتة
    if (action === 'message.image') {
      if (!L.canSendChatImage(o as L.Order, role)) throw new Error('ORDER_CLOSED');
      const img = L.validateChatImage(attachment);
      if (await sha256Hex(attachment) !== String(p.sha256)) throw new Error('BAD_IMAGE');
      const { count } = await db.from('messages').select('id', { count: 'exact', head: true }).eq('order_id', o.id).eq('sender', me).not('image_path', 'is', null);
      if ((count || 0) >= L.CHAT_IMAGES_PER_ORDER) throw new Error('MAX_CHAT_IMAGES');
      await limit(me, 'chat_image');
      let replyTo: number | null = null;
      if (p.reply_to != null) {
        const rid = Number(p.reply_to);
        if (!Number.isSafeInteger(rid) || rid <= 0) throw new Error('BAD_REPLY');
        const { data: rm } = await db.from('messages').select('id').eq('id', rid).eq('order_id', o.id).maybeSingle();
        if (!rm) throw new Error('BAD_REPLY');
        replyTo = rid;
      }
      const path = o.id + '/chat-' + Date.now() + '-' + crypto.randomUUID().slice(0, 8) + (img.mime === 'image/webp' ? '.webp' : '.jpg');
      const { error: upErr } = await db.storage.from('receipts').upload(path, img.bytes, { contentType: img.mime, upsert: false });
      if (upErr) throw new Error('UPLOAD_FAILED');
      const row: Record<string, unknown> = { order_id: o.id, sender: me, body: '📷 صورة', image_path: path };
      if (replyTo) row.reply_to = replyTo;
      const { error: insErr } = await db.from('messages').insert(row);
      if (insErr) { await db.storage.from('receipts').remove([path]); throw new Error('DB_ERROR'); }
      await db.from('chat_typing').delete().eq('order_id', o.id).eq('who', me);
      await audit(o.id, me, 'chat_image', { size: img.bytes.length, mime: img.mime });
    }
    if (action === 'receipt.list') {
      if (!L.canViewReceipts(role)) throw new Error('NOT_ALLOWED');
      const { data: rs0 } = await db.from('order_receipts').select('id,path,mime,size_bytes,created_at,uploader').eq('order_id', o.id).order('id');
      const rs = (rs0 || []).filter((x) => L.visibleReceipt(role, x.uploader, o as L.Order, me));
      const out = await Promise.all(rs.map(async (x) => {
        const { data: su } = await db.storage.from('receipts').createSignedUrl(x.path, 300);
        return { id: x.id, created_at: x.created_at, size: x.size_bytes, by: x.uploader === o.buyer ? 'buyer' : 'seller', url: su?.signedUrl || null };
      }));
      await audit(o.id, me, 'receipt_view', { count: out.length, as: role });
      return { receipts: out };
    }

    if (o.status !== o0.status) await pushNow(o as any);

    // التقييم بعد الصفقة: 👍 أو 👎 للطرف الآخر، مرة واحدة، خلال 14 يوماً من اكتمالها
    if (action === 'order.rate') {
      if (role === 'admin' && me !== o.buyer && me !== o.seller) throw new Error('NOT_ALLOWED');
      if (!L.canRate(o as L.Order, me)) throw new Error('CANNOT_RATE');
      await limit(me, 'message');
      const { error } = await db.from('p2p_ratings').insert({ order_id: o.id, rater: me, ratee: L.rateeOf(o as L.Order, me), positive: p.positive === true });
      if (error) throw new Error(error.code === '23505' ? 'ALREADY_RATED' : 'RATING_UNAVAILABLE');
      await audit(o.id, me, 'rate', { positive: p.positive === true });
    }

    if (action === 'message.send') {
      const body = L.cleanChatBody(p.body);
      await limit(me, 'message');
      if (['cancelled', 'released', 'refunded'].includes(o.status) && role !== 'admin') throw new Error('ORDER_CLOSED');
      // الرد على رسالة بعينها (مثل رسالة المشرف): رقمها يجب أن يكون في نفس الطلب
      let replyTo: number | null = null;
      if (p.reply_to != null) {
        const rid = Number(p.reply_to);
        if (!Number.isSafeInteger(rid) || rid <= 0) throw new Error('BAD_REPLY');
        const { data: rm } = await db.from('messages').select('id').eq('id', rid).eq('order_id', o.id).maybeSingle();
        if (!rm) throw new Error('BAD_REPLY');
        replyTo = rid;
      }
      await db.from('messages').insert(replyTo ? { order_id: o.id, sender: me, body, reply_to: replyTo } : { order_id: o.id, sender: me, body });
      await db.from('chat_typing').delete().eq('order_id', o.id).eq('who', me);
    }

    const { data: offer } = await db.from('offers').select('bankak_name,bankak_account').eq('id', o.offer_id).single();
    // أحدث 200 رسالة (لا أقدمها): في نزاع طويل كانت الرسائل الجديدة تختفي بعد الرسالة رقم 200
    const { data: msgsDesc } = await db.from('messages').select('id,sender,body,created_at,reply_to,image_path').eq('order_id', o.id).order('id', { ascending: false }).limit(200);
    const msgs0 = (msgsDesc || []).slice().reverse();
    // الصور: رابط مؤقت (10 دقائق) لطرفي الصفقة والمشرف فقط (role محقق أعلاه)، ومسار التخزين لا يخرج للتطبيق
    const imgPaths = msgs0.filter((m) => m.image_path).map((m) => m.image_path as string);
    const imgUrl: Record<string, string> = {};
    if (imgPaths.length) {
      const { data: su } = await db.storage.from('receipts').createSignedUrls(imgPaths, 600);
      for (const x of su || []) if (x.path && x.signedUrl) imgUrl[x.path] = x.signedUrl;
    }
    const msgs = msgs0.map(({ image_path, ...m }) => image_path ? { ...m, img: imgUrl[image_path] || null } : m);
    // رسائل النظام تُعرَّف بالخادم: المرسل هو المشتري ونصها يبدأ بالبادئة (والمستخدم لا يستطيع كتابتها بعد cleanChatBody)
    const profs = await profilesMap([o.buyer, o.seller]);
    // عدد الأدلة لكل طرف (receipts = ما يراه هذا المستخدم، للتوافق مع النسخ السابقة من التطبيق)
    const { data: rup } = await db.from('order_receipts').select('uploader').eq('order_id', o.id);
    const rb = (rup || []).filter((x) => x.uploader === o.buyer).length, rsl = (rup || []).filter((x) => x.uploader === o.seller).length;
    const rmine = role === 'admin' ? rb + rsl : role === 'seller' ? rb + rsl : rb;
    const kyc = L.canSeeBuyerName(o as L.Order, me, ADMINS) ? (await db.from('profiles').select('full_name,verify_status').eq('address', o.buyer).maybeSingle()).data : null;
    // تقييمك لهذه الصفقة (null = لم تقيّم بعد)، ومتى يُسمح بالتقييم
    let myRating: boolean | null = null;
    if (o.status === 'released' && (me === o.buyer || me === o.seller)) {
      const { data: mr } = await db.from('p2p_ratings').select('positive').eq('order_id', o.id).eq('rater', me).maybeSingle().then((r) => r, () => ({ data: null }));
      myRating = mr ? mr.positive : null;
    }
    return { order: { ...publicOrder(o, offer, me, kyc), buyer_profile: profs[o.buyer], seller_profile: profs[o.seller], receipts: rmine, receipts_by: { buyer: rb, seller: rsl }, my_rating: myRating, can_rate: myRating === null && L.canRate(o as L.Order, me) }, role, messages: msgs.map((m: any) => ({ ...m, sys: (m.sender === o.buyer || m.sender === o.seller) && String(m.body).startsWith(L.SYS_PREFIX) })) };
  }

  if (action === 'admin.queue') {
    if (!ADMINS.includes(me)) throw new Error('NOT_ALLOWED');
    const { data: q1 } = await db.from('orders').select('*').in('status', ['disputed', 'release_failed', 'refund_failed']).order('updated_at').limit(50);
    // صفقات عالقة في منتصف الدفع أكثر من 10 دقائق (الدفع ربما تم ولم تُحدَّث الحالة): تحتاج مراجعة يدوية في OxaPay
    const { data: q2 } = await db.from('orders').select('*').in('status', ['releasing', 'refunding']).lt('updated_at', new Date(Date.now() - 600000).toISOString()).order('updated_at').limit(50);
    const data = [...(q2 || []), ...(q1 || [])];
    const profs = await profilesMap((data || []).flatMap((o) => [o.buyer, o.seller]));
    // عدد أدلة كل طرف في كل نزاع: يرى المشرف من القائمة من أرسل دليله ومن لم يرسل بعد
    const ids = data.map((o) => o.id);
    const { data: rcs } = ids.length ? await db.from('order_receipts').select('order_id,uploader').in('order_id', ids) : { data: [] as any[] };
    const cnt = (o: any, who: string) => (rcs || []).filter((x: any) => x.order_id === o.id && x.uploader === who).length;
    return { orders: data.map((o) => ({ ...o, buyer_profile: profs[o.buyer], seller_profile: profs[o.seller], receipts_by: { buyer: cnt(o, o.buyer), seller: cnt(o, o.seller) } })) };
  }

  // ===== لوحة المشرف =====
  if (action.startsWith('admin.') && !ADMINS.includes(me)) throw new Error('NOT_ALLOWED');
  // مفتاح الإيقاف من لوحة الأدمن: نفس صف settings.pause الذي يُضبط بـ SQL (للأدمن فقط: الفحص العام لـ admin.* أعلاه)
  if (action === 'admin.pause.get') {
    const { data } = await db.from('settings').select('value,updated_at,updated_by').eq('key', 'pause').maybeSingle();
    const v = (data?.value || {}) as Record<string, unknown>;
    return { p2p: v.p2p === true, pay: v.pay === true, updated_at: data?.updated_at || null };
  }
  if (action === 'admin.pause.set') {
    const v = { p2p: p.p2p === true, pay: p.pay === true };
    await db.from('settings').upsert({ key: 'pause', value: v, updated_by: me, updated_at: new Date().toISOString() });
    pauseAt = 0; // هذه النسخة تقرأ الحالة الجديدة فوراً، والبقية خلال 15 ث
    await audit(null, me, 'pause_set', v);
    return v;
  }
  // المُمرِّر: العنوان والرصيد لكرت العقد. الشحن من محفظة الأدمن في التطبيق (توقيع المشرف)، لا من الخادم
  if (action === 'admin.escrow.relayer') {
    let r = null;
    try { r = await ESC.relayerInfo(); } catch { throw new Error('BALANCE_CHECK_FAILED'); }
    return { relayer: r };
  }
  if (action === 'admin.cfg.get') {
    return { fee_bps: FEE_BPS, min_usdt: MIN_TRADE, max_window: MAX_WINDOW, limits: CFG_LIMITS, env: { fee_bps: ENV_FEE_BPS, min_usdt: ENV_MIN_TRADE } };
  }
  if (action === 'admin.cfg.set') {
    const fee = Number(p.fee_bps), min = Number(p.min_usdt), win = Number(p.max_window);
    if (!Number.isInteger(fee) || fee < CFG_LIMITS.fee_bps[0] || fee > CFG_LIMITS.fee_bps[1]) throw new Error('BAD_FEE');
    if (!Number.isFinite(min) || min < CFG_LIMITS.min_usdt[0] || min > CFG_LIMITS.min_usdt[1]) throw new Error('BAD_MIN');
    if (!CFG_LIMITS.windows.includes(win)) throw new Error('BAD_WINDOW');
    const before = { fee_bps: FEE_BPS, min_usdt: MIN_TRADE, max_window: MAX_WINDOW };
    const v = { fee_bps: fee, min_usdt: Math.round(min * 100) / 100, max_window: win };
    await db.from('settings').upsert({ key: 'p2p_cfg', value: v, updated_by: me, updated_at: new Date().toISOString() });
    await audit(null, me, 'admin_cfg_set', { before, after: v });
    await loadCfg(true);
    return v;
  }
  if (action === 'admin.audit') {
    // سجل إجراءات المشرفين (وأحداث النظام المهمة إن طُلبت)
    let q = db.from('audit_log').select('*').order('created_at', { ascending: false }).limit(50);
    if (p.scope !== 'all') q = q.in('actor', ADMINS);
    if (typeof p.before === 'string' && !isNaN(Date.parse(p.before))) q = q.lt('created_at', p.before);
    const { data, error } = await q;
    if (error) throw new Error('DB_ERROR');
    const profs = await profilesMap([...new Set((data || []).map((r: any) => r.actor).filter((a: string) => a && a.length > 20))]);
    return { rows: (data || []).map((r: any) => ({ ...r, actor_nick: profs[r.actor]?.nickname || null })) };
  }
  if (action === 'admin.restrict') {
    // days=0 يرفع التقييد. التقييد يوقف إعلاناته، ولا يمس صفقاته القائمة (تكمل للنهاية)
    const addr = String(p.address || '').trim(), days = Number(p.days), reason = String(p.reason || '').trim().slice(0, 200);
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr) || ADMINS.includes(addr)) throw new Error('BAD_ADDRESS');
    if (![0, 1, 3, 7, 30].includes(days)) throw new Error('BAD_INPUT');
    if (days > 0 && reason.length < 3) throw new Error('REASON_REQUIRED');
    const until = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
    const { data: ex } = await db.from('profiles').select('address').eq('address', addr).maybeSingle();
    if (!ex) throw new Error('NOT_FOUND');
    await db.from('profiles').update({ restricted_until: until, restrict_reason: days > 0 ? reason : null }).eq('address', addr);
    if (days > 0) await db.from('offers').update({ active: false, stop_reason: 'حسابك مقيّد مؤقتاً: ' + reason }).eq('seller', addr).eq('active', true);
    await audit(null, me, days > 0 ? 'admin_restrict' : 'admin_unrestrict', { address: addr, days, reason: reason || null });
    await pushTo([addr], days > 0 ? 'تم تقييد حسابك مؤقتاً' : 'رُفع التقييد عن حسابك', days > 0 ? 'لا يمكنك فتح صفقات أو إعلانات لمدة ' + days + ' يوم. السبب: ' + reason : 'يمكنك التداول من جديد', 'p2p', 'restrict');
    return { ok: true, restricted_until: until };
  }
  if (action === 'admin.broadcast') {
    // رسالة لكل المستخدمين داخل التطبيق (شريط و/أو نافذة) حتى انتهائها أو حذفها، ومعها اختيارياً إشعار هاتف لفئة مختارة
    if (!String(p.body ?? p.text ?? '').trim()) { await db.from('settings').delete().eq('key', 'broadcast'); await audit(null, me, 'admin_broadcast_clear', {}); return { broadcast: null }; }
    const { v, push } = B.build(p, Date.now(), crypto.randomUUID().slice(0, 8));
    await db.from('settings').upsert({ key: 'broadcast', value: v, updated_by: me, updated_at: new Date().toISOString() });
    let pr: { sent: number; failed: number; gone: number; users: number; devices: number } | null = null;
    if (push) {
      const t = await bcTokens(push.target, me);
      pr = { ...(await bcPush(t.tokens, { title: push.title, body: push.body }, v.level, v.id)), users: t.users, devices: t.tokens.length };
      v.push = { target: push.target, users: t.users, devices: t.tokens.length, sent: pr.sent };
      await db.from('settings').upsert({ key: 'broadcast', value: v, updated_by: me, updated_at: new Date().toISOString() });
    }
    await audit(null, me, 'admin_broadcast', { id: v.id, text: v.text.slice(0, 200), level: v.level, show: v.show, hours: Number(p.hours), push: pr ? { target: push!.target, ...pr } : null });
    return { broadcast: v, push: pr };
  }
  // كم شخصاً وجهازاً سيصله إشعار الهاتف (يظهر في نافذة التأكيد قبل الإرسال)
  if (action === 'admin.broadcast.count') {
    const target = (p.target ?? 'all') as B.Target;
    if (!B.TARGETS.includes(target)) throw new Error('BAD_INPUT');
    const t = await bcTokens(target, me);
    return { users: t.users, devices: t.tokens.length };
  }
  // تجربة: نفس الإشعار لأجهزة المشرف وحده، بلا نشر ولا حفظ
  if (action === 'admin.broadcast.test') {
    const { v } = B.build({ ...p, push: false, hours: 6 }, Date.now(), 'test-' + crypto.randomUUID().slice(0, 4));
    const t = await bcTokens('me', me);
    if (!t.tokens.length) throw new Error('NO_DEVICE');
    // تأخير اختياري (حتى 15 ث) ليقفل المشرف التطبيق: أندرويد ما بيعرض الإشعار في الشريط والتطبيق مفتوح
    const wait = Math.min(15, Math.max(0, Math.floor(Number(p.delay) || 0)));
    if (wait) await new Promise((r) => setTimeout(r, wait * 1000));
    return { ...(await bcPush(t.tokens, B.pushText(v.title, v.body), v.level, v.id)), devices: t.tokens.length };
  }
  // طرق الدفع: المشرف يشغّل ويقفل كل طريقة. الطلبات القائمة تكمل بطريقتها
  if (action === 'admin.paymethods.set') {
    const on = L.cleanPayOn(p.on), before = await getPayOn(true);
    await db.from('settings').upsert({ key: 'pay_methods', value: { on }, updated_by: me, updated_at: new Date().toISOString() });
    await audit(null, me, 'admin_paymethods_set', { before, after: on });
    return { pay_on: await getPayOn(true) };
  }
  if (action === 'admin.rate.set') {
    const v = L.validateRateSetting(p);
    await db.from('settings').upsert({ key: 'rate', value: v, updated_by: me, updated_at: new Date().toISOString() });
    await audit(null, me, 'rate_set', v);
    return { rate: v, range: L.priceRange(v) };
  }
  if (action === 'admin.verify.list') {
    const { data } = await db.from('profiles').select('address,nickname,full_name,phone,bankak_account,id_doc_path,prev_kyc').eq('verify_status', 'pending').limit(30);
    const out = await Promise.all((data || []).map(async (r) => {
      const { data: s } = r.id_doc_path ? await db.storage.from('kyc').createSignedUrl(r.id_doc_path, 600) : { data: null };
      // نفس حساب بنكك أو نفس الهاتف على محفظة أخرى: علامة تعدد حسابات أو انتحال (أو محفظة محظورة تعود بعنوان جديد)
      const { data: dup } = await db.from('profiles').select('address,banned,verify_status').neq('address', r.address)
        .or(`bankak_account.eq.${String(r.bankak_account || '').replace(/[^0-9]/g, '') || '-'},phone.eq.${String(r.phone || '').replace(/[^0-9]/g, '') || '-'}`).limit(5);
      return { ...r, id_doc_path: undefined, prev_kyc: undefined, change_from: r.prev_kyc?.bankak_account || null, image_url: s?.signedUrl || null,
        dups: (dup || []).map((d) => ({ address: d.address, banned: !!d.banned, verified: d.verify_status === 'approved' })) };
    }));
    return { pending: out };
  }
  if (action === 'admin.verify.decide') {
    const approve = p.approve === true;
    const { data: r } = await db.from('profiles').select('id_doc_path,prev_kyc,phone,phone_link_pref').eq('address', String(p.address)).eq('verify_status', 'pending').maybeSingle();
    if (!r) throw new Error('NOT_FOUND');
    // تُحذف صورة الهوية بعد القرار؛ لا نحتفظ بها
    if (r.id_doc_path) await db.storage.from('kyc').remove([r.id_doc_path]);
    const note = approve ? null : String(p.note || '').slice(0, 200);
    // رفض طلب تغيير الحساب يعيد التوثيق والحساب السابقين بدل أن يُسقط التوثيق كله
    const patch = approve ? { verify_status: 'approved', verified_at: new Date().toISOString() }
      : r.prev_kyc ? { verify_status: 'approved', ...r.prev_kyc }
      : { verify_status: 'rejected', verified_at: null };
    let link: Record<string, boolean> = {};
    if (approve && r.phone_link_pref && r.phone) {
      const { data: taken } = await db.from('profiles').select('address').eq('phone', r.phone).eq('phone_link', true).neq('address', String(p.address)).limit(1).maybeSingle();
      if (!taken) link = { phone_link: true };
    }
    await db.from('profiles').update({ ...patch, ...link, id_doc_path: null, verify_note: note, prev_kyc: null }).eq('address', String(p.address));
    await audit(null, me, approve ? 'verify_approve' : 'verify_reject', { address: p.address });
    await pushTo([String(p.address)], approve ? 'تم توثيق حسابك ✓' : (r.prev_kyc ? 'لم يُقبل تغيير الحساب' : 'لم يُقبل طلب التوثيق'),
      approve ? 'يمكنك الآن نشر إعلانات البيع في سوق P2P.' : 'افتح صُرّة ← P2P لمعرفة السبب وإعادة الطلب.', 'verify', 'verify');
    return { ok: true };
  }
  // ===== أدوات المشرف: البحث عن مستخدم وملفه، وسجل الصفقات، وإلغاء التوثيق =====
  if (action === 'admin.user.find') {
    const q = String(p.q || '').trim().slice(0, 80);
    if (q.length < 2) throw new Error('BAD_INPUT');
    const cols = 'address,nickname,full_name,phone,verify_status,banned,trades_completed,last_seen_at,sarra_id';
    let rows: any[] = [];
    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q)) rows = (await db.from('profiles').select(cols).eq('address', q).limit(1)).data || [];
    else if (/^0x[0-9a-fA-F]{40}$/.test(q)) rows = (await db.from('profiles').select(cols).ilike('evm_address', q).limit(1)).data || [];
    else if (/^[0-9 +]{4,20}$/.test(q)) {
      const d = q.replace(/[^0-9]/g, '');
      const or = [`phone.eq.${d}`, `bankak_account.eq.${d}`, ...(d.length <= 12 ? [`sarra_id.eq.${d}`] : [])].join(',');
      rows = (await db.from('profiles').select(cols).or(or).limit(10)).data || [];
    } else {
      const t = q.replace(/[%_,()*\\]/g, '');
      rows = (await db.from('profiles').select(cols).or(`nickname.ilike.%${t}%,full_name.ilike.%${t}%`).limit(10)).data || [];
    }
    return { users: rows };
  }
  if (action === 'admin.user.get') {
    const addr = String(p.address || '');
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr)) throw new Error('BAD_ADDRESS'); // يدخل لاحقاً في فلتر .or()
    const { data: u } = await db.from('profiles').select('address,nickname,full_name,phone,bankak_account,verify_status,verify_note,verified_at,banned,restricted_until,restrict_reason,trades_completed,disputes_lost,cancels,last_seen_at,sarra_id,evm_address,phone_link').eq('address', addr).maybeSingle();
    if (!u) throw new Error('NOT_FOUND');
    const [{ data: offs }, { data: ords }] = await Promise.all([
      db.from('offers').select('id,side,network,price_sdg,available_usdt,min_usdt,active,stop_reason,created_at').eq('seller', addr).order('created_at', { ascending: false }).limit(20),
      db.from('orders').select('id,status,amount_usdt,total_sdg,buyer,seller,network,created_at,updated_at').or(`buyer.eq.${addr},seller.eq.${addr}`).order('created_at', { ascending: false }).limit(30)
    ]);
    const disputes = (ords || []).filter((o) => o.status === 'disputed').length;
    return { user: u, offers: offs || [], orders: (ords || []).map((o) => ({ ...o, role: o.seller === addr ? 'seller' : 'buyer' })), open_disputes: disputes };
  }
  if (action === 'admin.orders') {
    const ST = ['awaiting_deposit', 'paying', 'funded', 'paid', 'disputed', 'releasing', 'refunding', 'released', 'cancelled', 'refunded', 'release_failed', 'refund_failed', 'late_deposit_refund_failed'];
    let q = db.from('orders').select('id,status,amount_usdt,total_sdg,buyer,seller,network,created_at,updated_at').order('created_at', { ascending: false }).limit(50);
    if (p.status && ST.includes(String(p.status))) q = q.eq('status', String(p.status));
    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(String(p.address || ''))) q = q.or(`buyer.eq.${p.address},seller.eq.${p.address}`);
    if (p.from && !isNaN(Date.parse(String(p.from)))) q = q.gte('created_at', new Date(String(p.from)).toISOString());
    if (p.to && !isNaN(Date.parse(String(p.to)))) q = q.lt('created_at', new Date(Date.parse(String(p.to)) + 864e5).toISOString());
    if (p.before && !isNaN(Date.parse(String(p.before)))) q = q.lt('created_at', new Date(String(p.before)).toISOString());
    const { data } = await q;
    const profs = await profilesMap((data || []).flatMap((o) => [o.buyer, o.seller]));
    return { orders: (data || []).map((o) => ({ ...o, buyer_nick: profs[o.buyer]?.nickname || '—', seller_nick: profs[o.seller]?.nickname || '—' })) };
  }
  if (action === 'admin.verify.revoke') {
    // إلغاء توثيق مستخدم موثّق (بيانات مزوّرة اكتُشفت لاحقاً): يعود «مرفوض» بالسبب، وتتوقف إعلاناته والإرسال برقم هاتفه
    const addr = String(p.address || '');
    const reason = String(p.reason || '').trim().slice(0, 300);
    if (!reason || ADMINS.includes(addr)) throw new Error('BAD_INPUT');
    const { data: u } = await db.from('profiles').update({ verify_status: 'rejected', verify_note: reason, verified_at: null, phone_link: false, prev_kyc: null })
      .eq('address', addr).eq('verify_status', 'approved').select('address').maybeSingle();
    if (!u) throw new Error('NOT_FOUND');
    await db.from('offers').update({ active: false, stop_reason: 'أُلغي توثيق حسابك: ' + reason }).eq('seller', addr).eq('active', true);
    await audit(null, me, 'admin_verify_revoke', { address: addr, reason });
    pushTo([addr], 'أُلغي توثيق حسابك', reason, 'verify_revoked', 'verify-' + addr);
    return { ok: true };
  }
  if (action === 'admin.ban') {
    // يقبل عنوان TRON أو عنوان 0x (BNB/Ethereum/Polygon) المرتبط بالمحفظة نفسها
    let addr = String(p.address || '').trim();
    if (/^0x[0-9a-fA-F]{40}$/.test(addr)) {
      const { data: byEvm } = await db.from('profiles').select('address').ilike('evm_address', addr).maybeSingle();
      if (!byEvm) throw new Error('NOT_FOUND');
      addr = byEvm.address;
    }
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr) || ADMINS.includes(addr)) throw new Error('BAD_ADDRESS');
    const banned = p.banned !== false;
    // لا نمسح اسم المستخدم المستعار عند الحظر: تحديث إن وُجد الملف، وإنشاء إن لم يوجد
    const { data: ex } = await db.from('profiles').select('address').eq('address', addr).maybeSingle();
    if (ex) await db.from('profiles').update({ banned }).eq('address', addr);
    else await db.from('profiles').insert({ address: addr, nickname: L.defaultNickname(addr), banned });
    if (banned) await db.from('offers').update({ active: false }).eq('seller', addr);
    // الحظر يشمل بوابة الدفع: تتوقف مفاتيح متجره، ويعود المتجر عند رفع الحظر
    await db.from('pay_merchants').update({ active: !banned }).eq('address', addr);
    await audit(null, me, banned ? 'ban' : 'unban', { address: addr, input: String(p.address || '').trim().slice(0, 64) });
    return { ok: true, address: addr };
  }
  // كل الإعلانات النشطة مع سبب اختفاء ما لا يظهر منها في السوق، ليفهم المشرف الفرق بين العدد وما يراه
  if (action === 'admin.offers') {
    if (!ADMINS.includes(me)) throw new Error('NOT_ALLOWED');
    const { data: offs } = await db.from('offers').select('id,seller,side,network,price_sdg,min_usdt,max_usdt,available_usdt,created_at').eq('active', true).order('created_at', { ascending: false }).limit(100);
    const list = offs || [];
    const { data: ps } = list.length ? await db.from('profiles').select('address,nickname,banned,last_seen_at').in('address', [...new Set(list.map((o) => o.seller))]) : { data: [] as any[] };
    const pm = Object.fromEntries((ps || []).map((x: any) => [x.address, x]));
    const range = L.priceRange(await getRate());
    return { range, offers: list.map((o) => ({ ...o, nickname: pm[o.seller]?.nickname || '—', last_seen: pm[o.seller]?.last_seen_at || null, hidden: L.offerHiddenReason(o, !!pm[o.seller]?.banned, range) })) };
  }
  // ===== عرض التجار الجدد: الأماكن والإعداد (ترحيل 045) =====
  if (action === 'admin.promo.get') {
    const P = await loadPromo(true);
    const { data: rows, error } = await db.from('merchant_promo').select('*').order('slot');
    if (error) return { cfg: P, limits: L.PROMO_LIMITS, slots: [], ready: false };
    const addrs = (rows || []).map((r) => r.address);
    const { data: profs } = addrs.length ? await db.from('profiles').select('address,nickname,full_name,phone').in('address', addrs) : { data: [] };
    const pm = Object.fromEntries((profs || []).map((x) => [x.address, x]));
    const now = Date.now(), out = [];
    for (const r of rows || []) {
      // صفقات مكتملة كان فيها صاحب الإعلان خلال مدته: عددها والعمولة التي لم تُؤخذ (بالنسبة الحالية)
      const { data: os } = await db.from('orders').select('amount_usdt,side,seller,buyer,created_at').eq('status', 'released').gte('created_at', r.starts_at).lte('created_at', r.revoked_at || r.ends_at)
        .or(`and(side.eq.sell,seller.eq.${r.address}),and(side.eq.buy,buyer.eq.${r.address})`).limit(2000);
      const waived = (os || []).reduce((t, o) => t + L.toMicro(L.feeFor(String(o.amount_usdt), FEE_BPS)), 0n);
      const pr = pm[r.address] || {};
      out.push({ slot: r.slot, address: r.address, nickname: pr.nickname || null, full_name: pr.full_name || null, phone: L.maskPhone(r.phone), starts_at: r.starts_at, ends_at: r.ends_at,
        state: r.revoked_at ? 'revoked' : L.promoActive(r.ends_at, now) ? 'active' : 'ended', days_left: r.revoked_at ? 0 : L.promoDaysLeft(r.ends_at, now),
        trades: (os || []).length, waived_usdt: L.fromMicro(waived), granted_by: r.granted_by, revoked_at: r.revoked_at, revoke_note: r.revoke_note });
    }
    return { cfg: P, limits: L.PROMO_LIMITS, slots: out, taken: out.length, ready: true };
  }
  if (action === 'admin.promo.set') {
    const before = await loadPromo(true);
    const v = L.promoCfg({ on: p.on === true, slots: p.slots, days: p.days, from: before.from || new Date().toISOString() });
    if (p.on === true && !v.on) throw new Error('BAD_INPUT');
    if (Math.round(Number(p.slots)) !== v.slots || Math.round(Number(p.days)) !== v.days) throw new Error('BAD_INPUT');
    await db.from('settings').upsert({ key: 'merchant_promo', value: v, updated_at: new Date().toISOString() });
    await audit(null, me, 'admin_promo_set', { before, after: v });
    return { cfg: await loadPromo(true) };
  }
  if (action === 'admin.promo.revoke') {
    const addr = String(p.address || ''), note = String(p.note || '').slice(0, 200) || null;
    const { data, error } = await db.from('merchant_promo').update({ revoked_at: new Date().toISOString(), revoked_by: me, revoke_note: note }).eq('address', addr).is('revoked_at', null).select('slot').maybeSingle();
    if (error || !data) throw new Error('NOT_FOUND');
    promoCache.delete(addr); await audit(null, me, 'admin_promo_revoke', { address: addr, slot: data.slot, note });
    return { ok: true };
  }
  // منح يدوي لحساب موثّق (حتى لو امتلأت الأماكن، أو تعويضاً عن مكان أُلغي)
  if (action === 'admin.promo.grant') {
    const addr = String(p.address || '');
    const { data: u } = await db.from('profiles').select('address,verify_status,phone').eq('address', addr).maybeSingle();
    if (!u) throw new Error('NOT_FOUND');
    if (u.verify_status !== 'approved' || !u.phone) throw new Error('VERIFY_REQUIRED');
    const P = await loadPromo(true);
    const { data: slot, error } = await db.rpc('claim_merchant_promo', { p_address: addr, p_phone: L.promoPhone(u.phone), p_slots: P.slots, p_days: P.days, p_admin: me });
    if (error || !slot) throw new Error('PROMO_TAKEN');
    promoCache.delete(addr); await audit(null, me, 'admin_promo_grant', { address: addr, slot });
    return { ok: true, slot };
  }
  if (action === 'admin.offer.stop') {
    if (!ADMINS.includes(me)) throw new Error('NOT_ALLOWED');
    // السبب إلزامي: صاحب الإعلان يراه في «إعلاناتي» ويصله إشعار به
    const reason = String(p.reason || '').trim().slice(0, 300);
    if (!reason) throw new Error('BAD_INPUT');
    const { data: off } = await db.from('offers').update({ active: false, stop_reason: reason }).eq('id', String(p.id)).eq('active', true).select('id,seller').maybeSingle();
    if (!off) throw new Error('NOT_FOUND');
    await audit(null, me, 'admin_offer_stop', { offer: p.id, reason });
    pushTo([off.seller], 'أوقفت الإدارة إعلانك', reason, 'offer_stopped', 'offer-' + off.id);
    return { ok: true };
  }
  if (action === 'admin.stats') {
    const count = async (q: any) => (await q).count || 0;
    return {
      users: await count(db.from('profiles').select('address', { count: 'exact', head: true })),
      active_offers: await count(db.from('offers').select('id', { count: 'exact', head: true }).eq('active', true)),
      open_orders: await count(db.from('orders').select('id', { count: 'exact', head: true }).in('status', ['awaiting_deposit', 'funded', 'paid'])),
      pending_verify: await count(db.from('profiles').select('address', { count: 'exact', head: true }).eq('verify_status', 'pending')),
      disputes: await count(db.from('orders').select('id', { count: 'exact', head: true }).in('status', ['disputed', 'release_failed', 'refund_failed'])),
      completed: await count(db.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'released')),
      earnings: await earnings(),
      gateway: await gatewayStats()
    };
  }

  throw new Error('UNKNOWN_ACTION');
}

// أرباح العمولة من الصفقات المكتملة. صفقات العقد: لا رسوم شبكة بـ USDT، فالعمولة = fee_usdt + seller_fee_usdt كاملة
// وتصل لعنوان الرسوم في العقد. الطلبات القديمة عبر OxaPay: العمولة = fee_usdt − رسوم الشبكة
async function earnings() {
  const { data } = await db.from('orders').select('amount_usdt,fee_usdt,seller_fee_usdt,network,escrow_kind,updated_at').eq('status', 'released').order('updated_at', { ascending: false }).limit(10000);
  return L.earningsSummary(data || [], (n: string, r?: any) => r && r.escrow_kind === 'contract' ? '0' : netFeeOf(n), Date.now());
}

// ملخص بوابة الدفع (أدمن فقط، داخل admin.stats المحمي): أرقام مجمّعة من pay_admin_stats (ترحيل 026).
// قبل تطبيق الترحيل تعيد null فيظهر في التطبيق «شغّل pay-setup» بدل خطأ
async function gatewayStats() {
  const { data, error } = await db.rpc('pay_admin_stats');
  if (error || !data) return null;
  const u = (v: unknown) => { try { const n = BigInt(String(v ?? 0)); const neg = n < 0n, a = neg ? -n : n; return (neg ? '-' : '') + (a / 1000000n) + '.' + String(a % 1000000n).padStart(6, '0'); } catch { return '0.000000'; } };
  const d = data as Record<string, unknown>;
  return { received: u(d.received), earned: u(d.earned), earned_30d: u(d.earned_30d), gifts: u(d.gifts), owed: u(d.owed), grace_debt: u(d.grace_debt),
    volume_30d: u(d.volume_30d), merchants: Number(d.merchants) || 0, active_30d: Number(d.active_30d) || 0, paid_30d: Number(d.paid_30d) || 0 };
}

// يُستدعى من هنا ومن oxapay-webhook عبر order.refresh
async function markFunded(o: Record<string, any>, by = 'oxapay', chainDeal: EL.ChainDeal | null = null) {
  const { data: off } = await db.from('offers').select('pay_window_min').eq('id', o.offer_id).single();
  // طلب العقد: مهلتنا لا تتجاوز مهلة العقد على السلسلة (تبدأ من الإيداع لا من معرفتنا به)
  const deadline = new Date(EL.payDeadlineMs(Date.now(), off?.pay_window_min || 15, chainDeal)).toISOString();
  const { data } = await db.from('orders').update({ status: 'funded', funded_at: new Date().toISOString(), pay_deadline: deadline })
    .eq('id', o.id).eq('status', 'awaiting_deposit').select().maybeSingle();
  if (data) await audit(o.id, by, 'funded_by_poll');
  return data;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('METHOD', 405);
  // الجدولة: بنفس سر الجدولة المستخدم في push-watch وmonitor
  if (new URL(req.url).pathname.endsWith('/cron')) {
    const { data: c } = await db.from('push_cfg').select('v').eq('k', 'cron_secret').maybeSingle();
    if (!secretOk(req.headers.get('x-cron'), String(c?.v || ''))) return new Response('forbidden', { status: 403 });
    try { return json(await escrowCron()); } catch (e) { console.log('cron', String((e as Error)?.message || e).slice(0, 160)); return json({ ok: false }); }
  }
  // أكبر طلب مشروع: إيصال أو صورة هوية (2 MB) بترميز base64. ما فوق 5 MB يُرفض قبل قراءته
  if (Number(req.headers.get('content-length') || 0) > 5_242_880) return fail('PAYLOAD_TOO_LARGE', 413);
  try {
    const raw = await req.text(); if (raw.length > 5_242_880) return fail('PAYLOAD_TOO_LARGE', 413);
    const body = JSON.parse(raw);
    // cf-connecting-ip تضعه Cloudflare أمام Supabase ولا يستطيع العميل تزويره (أول عنصر في x-forwarded-for يستطيع)
    const ip = (req.headers.get('cf-connecting-ip') || '').trim() || (req.headers.get('x-forwarded-for') || '').split(',').pop()!.trim() || 'unknown';
    // حد لكل IP (لا نطبّقه إن لم يُعرف الـ IP حتى لا يُحجب الجميع معاً)
    const ipLimit = (kind: string) => ip === 'unknown' ? Promise.resolve() : limit('ip:' + ip, kind);
    // قراءة عامة
    if (body && body.action === 'offers.list') { await ipLimit('offers_list_ip'); return json(await handle('offers.list', { side: body.side }, null)); }
    if (body && body.action === 'trader.get') { await ipLimit('trader_get_ip'); return json(await handle('trader.get', { address: body.address }, null)); }
    if (body && body.action === 'broadcast.get') return json(await handle('broadcast.get', {}, null));
    // طلب موقّع
    const { message, signature } = body || {};
    if (typeof message !== 'string' || typeof signature !== 'string') return fail('UNAUTHORIZED', 401);
    const m = L.parseSignedMessage(message, Date.now());
    const signer = await tw.trx.verifyMessageV2(message, signature);
    if (signer !== m.address) return fail('BAD_SIGNATURE', 401);
    const { error: nonceErr } = await db.from('used_nonces').insert({ nonce: m.nonce });
    if (nonceErr) return fail('REPLAY', 401);
    await limit(m.address, 'req');
    if (m.action === 'order.create') await ipLimit('order_create_ip');
    if (m.action === 'id.lookup') {
      await limit('ip:' + ip, 'id_lookup_ip');
      await limit('global', 'id_lookup_all');
    }
    if (Math.random() < 0.02) db.rpc('p2p_cleanup').then(() => {}, () => {});
    return json(await handle(m.action, m.params as Record<string, any>, m.address, typeof body.attachment === 'string' ? body.attachment : ''));
  } catch (e) {
    const msg = String((e as Error).message || e);
    const code = /^[A-Z_]+$/.test(msg) ? msg : 'SERVER_ERROR';
    if (code.startsWith('RATE_LIMITED')) return fail(code, 429);
    if (code === 'SERVER_ERROR') console.error(e);
    return fail(code, code === 'SERVER_ERROR' ? 500 : 400);
  }
});
