// اختبار تكاملي لخادم بوابة الدفع: الدالة الحقيقية (supabase/functions/pay/app.ts) فوق قاعدة بيانات وهمية في الذاكرة
// تحاكي قيود الترحيل 020 (الفهارس الفريدة والتسديد الذرّي pay_settle)، وشبكة وهمية للسجلات والإشعارات.
import assert from 'node:assert/strict';
import { createApp } from '../supabase/functions/pay/app.ts';
import * as P from '../supabase/functions/_shared/pay.ts';
import { TRANSFER, topicOf } from '../supabase/functions/push-watch/logic.ts';

type Row = Record<string, any>;
const NO_BONUS_COL = { v: false };
function fakeDb() {
  const T: Record<string, Row[]> = { pay_merchants: [], pay_invoices: [], push_state: [], push_cfg: [{ k: 'cron_secret', v: 'CRON' }], used_nonces: [], pay_hook_log: [], profiles: [], settings: [] };
  const hits: Record<string, number> = {}; let hitLimit = Infinity;
  const DEF: Record<string, () => Row> = {
    pay_merchants: () => ({ id: 'm' + (T.pay_merchants.length + 1), key_hash: null, key_hint: null, test_key_hash: null, test_key_hint: null, webhook_url: null, credit: 1000000, active: true, tron_addr: null, evm_addr: null }),
    pay_hook_log: () => ({ id: T.pay_hook_log.length + 1, at: new Date(clock.t).toISOString() + String(T.pay_hook_log.length).padStart(4, '0') }),
    pay_invoices: () => ({ currency: 'USDT', metadata: null, success_url: null, hook_event: null, cancelled_at: null, test: false, kind: 'payment', fee: 0, order_id: null, description: null, status: 'pending', tx: null, tx_key: null, payer: null, paid_at: null, hook_state: 'none', hook_attempts: 0, hook_next: null, created_at: new Date(clock.t).toISOString() })
  };
  // قيود التفرّد كما في 020_pay.sql
  const violates = (t: string, rows: Row[], r: Row) => {
    const others = rows.filter((x) => x !== r);
    if (t === 'pay_invoices') return others.some((x) => x.id === r.id
      || (r.status === 'pending' && x.status === 'pending' && !r.test && !x.test && x.network === r.network && (x.currency || 'USDT') === (r.currency || 'USDT') && x.match_hex === r.match_hex && String(x.exact) === String(r.exact))
      || (r.order_id != null && !['expired', 'cancelled'].includes(r.status) && !['expired', 'cancelled'].includes(x.status) && !r.cancelled_at && !x.cancelled_at && x.merchant_id === r.merchant_id && !!x.test === !!r.test && x.order_id === r.order_id)
      || (r.tx_key != null && x.network === r.network && x.tx_key === r.tx_key));
    if (t === 'pay_merchants') return others.some((x) => x.address === r.address || (r.key_hash && x.key_hash === r.key_hash) || (r.test_key_hash && x.test_key_hash === r.test_key_hash));
    if (t === 'used_nonces') return others.some((x) => x.nonce === r.nonce);
    return false;
  };
  class Q {
    f: ((r: Row) => boolean)[] = []; op = 'select'; val: any; cols = '*'; opts: any = {}; ord: [string, boolean] | null = null; lim = Infinity; single = false; ret = false;
    t: string;
    constructor(t: string) { this.t = t; }
    select(c = '*', o: any = {}) { if (this.op === 'select') { this.cols = c; this.opts = o; } else this.ret = true; return this; }
    insert(v: any) { this.op = 'insert'; this.val = v; return this; }
    update(v: any) { this.op = 'update'; this.val = v; return this; }
    upsert(v: any) { this.op = 'upsert'; this.val = v; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(k: string, v: any) { this.f.push((r) => r[k] === v); return this; }
    ilike(k: string, v: any) { this.f.push((r) => String(r[k] ?? '').toLowerCase() === String(v).toLowerCase()); return this; }
    in(k: string, v: any[]) { this.f.push((r) => v.includes(r[k])); return this; }
    neq(k: string, v: any) { this.f.push((r) => r[k] !== v); return this; }
    lt(k: string, v: any) { this.f.push((r) => r[k] < v); return this; }
    is(k: string, v: any) { this.f.push((r) => (r[k] ?? null) === v); return this; }
    lte(k: string, v: any) { this.f.push((r) => r[k] != null && r[k] <= v); return this; }
    like(k: string, v: string) { const p = v.replace(/%$/, ''); this.f.push((r) => String(r[k]).startsWith(p)); return this; }
    order(k: string, o: any = {}) { (this.ords ||= []).push([k, o.ascending !== false]); return this; }
    // يكفي للصيغة التي يستخدمها التصفح: a.lt.X,and(a.eq.X,b.lt.Y)
    or(expr: string) { const m = /^(\w+)\.lt\.(.+?),and\(\1\.eq\.(.+?),(\w+)\.lt\.(.+)\)$/.exec(expr); if (!m) throw new Error('fake or: ' + expr);
      const [, a, x0, , b, y] = m; const x = x0.replace(/^"|"$/g, ''); this.f.push((r) => r[a] < x || (r[a] === x && r[b] < y)); return this; }
    limit(n: number) { this.lim = n; return this; }
    maybeSingle() { this.single = true; return this; }
    then(res: (v: any) => void) { res(this.run()); }
    out(rows: Row[]) {
      let o = rows.map((r) => ({ ...r }));
      if (this.cols.includes('pay_merchants(')) o.forEach((r) => { r.pay_merchants = T.pay_merchants.find((m) => m.id === r.merchant_id) || null; });
      return this.single ? { data: o[0] ?? null, error: null } : { data: o, error: null, count: o.length };
    }
    run() {
      const rows = T[this.t]; const match = () => rows.filter((r) => this.f.every((f) => f(r)));
      if (this.op === 'insert') {
        if (this.t === 'pay_invoices' && NO_BONUS_COL.v && 'bonus' in this.val) return { data: null, error: { code: '42703' } }; // قاعدة قبل ترحيل 026
        const r = { ...(DEF[this.t]?.() || {}), ...this.val };
        if (violates(this.t, rows, r)) return { data: null, error: { code: '23505' } };
        rows.push(r); return this.out([r]);
      }
      if (this.op === 'upsert') { const i = rows.findIndex((r) => r.chain === this.val.chain); if (i >= 0) rows[i] = { ...rows[i], ...this.val }; else rows.push({ ...this.val }); return { data: null, error: null }; }
      if (this.op === 'update') {
        const m = match();
        for (const r of m) { const n = { ...r, ...this.val }; if (violates(this.t, rows.filter((x) => x !== r), n)) return { data: null, error: { code: '23505' } }; Object.assign(r, this.val); }
        return this.out(m);
      }
      if (this.op === 'delete') { const m = new Set(match()); T[this.t] = rows.filter((r) => !m.has(r)); return { data: null, error: null }; }
      let m = match();
      if (this.ords) m = m.slice().sort((a, b) => { for (const [k, asc] of this.ords) { const c = (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (asc ? 1 : -1); if (c) return c; } return 0; });
      const total = m.length; m = m.slice(0, this.lim);
      if (this.opts.head) return { data: null, error: null, count: total };
      return this.out(m);
    }
  }
  return {
    T, setHitLimit: (n: number) => { hitLimit = n; },
    from: (t: string) => new Q(t),
    rpc: async (fn: string, a: Row) => {
      if (fn === 'p2p_hit') { const k = a.p_addr + ':' + a.p_kind; hits[k] = (hits[k] || 0) + 1; return { data: hits[k] <= Math.min(a.p_max, hitLimit), error: null }; }
      if (fn === 'pay_settle') { // نفس منطق الدالة في 020_pay.sql
        const r = T.pay_invoices.find((x) => x.id === a.p_id && x.status === 'pending'); if (!r) return { data: false, error: null };
        if (T.pay_invoices.some((x) => x !== r && x.network === r.network && x.tx_key === a.p_key)) return { data: null, error: { code: '23505' } };
        Object.assign(r, { status: 'paid', tx: a.p_tx, tx_key: a.p_key, payer: a.p_payer, paid_at: new Date(clock.t).toISOString(), hook_state: r.kind === 'payment' ? 'pending' : 'none', hook_event: 'invoice.paid', hook_attempts: 0, hook_next: new Date(clock.t).toISOString() });
        const m = T.pay_merchants.find((x) => x.id === r.merchant_id)!; m.credit = Number(m.credit) + (r.kind === 'topup' ? Number(r.exact) + Number(r.bonus || 0) : -Number(r.fee)); // نفس 026: الشحن + مكافأة الباقة
        return { data: true, error: null };
      }
      throw new Error('rpc ' + fn);
    }
  };
}

// ===== عالم الاختبار =====
const clock = { t: Date.parse('2026-11-12T12:00:00Z') };
const ME = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', OTHER = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7', EVM = '0x' + 'ab'.repeat(20), OUR_EVM = '0x' + 'cd'.repeat(20);
const chain: Record<string, { head: number; logs: any[] }> = { tron: { head: 1000, logs: [] }, bsc: { head: 5000, logs: [] }, polygon: { head: 9000, logs: [] }, eth: { head: 300, logs: [] } };
const rpcCalls: any[] = []; let rpcFail: string | null = null;
const hooks: { url: string; body: string; sig: string }[] = []; let hookStatus = 200;
const db = fakeDb();
const fakeReceipt: Record<string, any> = {};
const GRACE_T = { v: 0n }; // الاختبارات القديمة بلا هامش سماح، واختبار الهامش يبني نسخة بهامش
const app = createApp({
  db, now: () => clock.t,
  verify: async (message, signature) => signature === 'sig:' + JSON.parse(message).address ? JSON.parse(message).address : 'TXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
  rpc: async (net, method, params: any[]) => {
    rpcCalls.push([net, method, params]); if (rpcFail === net) throw new Error('rpc down');
    if (method === 'eth_blockNumber') return '0x' + chain[net].head.toString(16);
    if (method === 'eth_getTransactionReceipt') { if (fakeReceipt[params[0]]) return fakeReceipt[params[0]]; const ls = chain[net].logs.filter((l: any) => l.transactionHash === params[0]); return ls.length ? { status: '0x1', transactionHash: params[0], blockNumber: ls[0].blockNumber, logs: ls } : null; }
    const q = params[0], from = parseInt(q.fromBlock, 16), to = parseInt(q.toBlock, 16), want = [].concat(q.topics[2]);
    return chain[net].logs.filter((l) => l.bn >= from && l.bn <= to && want.includes(l.topics[2]));
  },
  fetch: (async (url: string, init: any) => { hooks.push({ url, body: init.body, sig: init.headers['x-sarra-signature'] }); if (hookStatus === 0) throw new Error('timeout'); return new Response('', { status: hookStatus }); }) as any,
  cfg: { feeBps: 50, feeMin: 20000n, topup: { tron: '', evm: OUR_EVM }, payPage: 'https://p/pay.html', grace: GRACE_T.v }
});
let nonce = 0;
const signed = (action: string, params: Row = {}, addr = ME, sig = 'sig:' + addr) => new Request('https://x/functions/v1/pay/v1/merchant', { method: 'POST', body: JSON.stringify({ message: JSON.stringify({ app: 'sarra-p2p', action, params, address: addr, nonce: (++nonce).toString(16).padStart(24, '0'), ts: clock.t }), signature: sig }) });
const call = async (req: Request) => { const r = await app.handle(req); return { status: r.status, j: await r.json().catch(() => null) as any }; };
const api = (method: string, path: string, key?: string, body?: unknown) => call(new Request('https://x/functions/v1/pay' + path, { method, headers: key ? { authorization: 'Bearer ' + key } : {}, body: body ? JSON.stringify(body) : undefined }));
const cron = (secret = 'CRON') => call(new Request('https://x/functions/v1/pay/cron', { method: 'POST', headers: { 'x-cron': secret } }));
const pay = (net: string, to: string, units: string | bigint, o: Row = {}) => { const N = P.NETS[net]; chain[net].logs.push({ bn: chain[net].head, address: N.token, topics: [TRANSFER, topicOf('11'.repeat(20)), topicOf(P.matchHex(net, to)!)], data: '0x' + (BigInt(units) * 10n ** BigInt(N.dec - 6)).toString(16), transactionHash: '0xtx' + chain[net].logs.length, logIndex: '0x0', ...o }); };
const tick = async (min = 1) => { clock.t += min * 60000; for (const n in chain) chain[n].head += 30; return (await cron()).j; };
const units = (s: string) => { const [w, f = ''] = s.split('.'); return BigInt(w) * 1000000n + BigInt((f + '000000').slice(0, 6)); };
let pass = 0; const t = async (n: string, f: () => Promise<void>) => { await f(); pass++; console.log('✓', n); };

let KEY = '';
await t('التاجر: طلب بتوقيع خاطئ أو فعل غير مسموح يُرفض', async () => {
  assert.equal((await call(signed('pay.me', {}, ME, 'sig:' + OTHER))).j.error, 'BAD_SIGNATURE');
  assert.equal((await call(signed('offers.list'))).j.error, 'BAD_ACTION');
  assert.equal((await call(new Request('https://x/pay/v1/merchant', { method: 'POST', body: '{}' }))).status, 401);
});
await t('التاجر: تفعيل الحساب (الرصيد هنا 1 USDT من بيانات الاختبار)، وعنوان TRON = محفظته', async () => {
  let r = await call(signed('pay.me')); assert.equal(r.j.merchant, null); assert.deepEqual(r.j.topup_networks, ['bsc', 'polygon', 'eth']);
  assert.equal((await call(signed('pay.save', { name: 'x' }))).j.error, 'BAD_NAME');
  assert.equal((await call(signed('pay.save', { name: 'متجر النيل', webhook_url: 'http://a.com/h' }))).j.error, 'BAD_WEBHOOK_URL');
  assert.equal((await call(signed('pay.save', { name: 'متجر النيل', evm_addr: 'nope' }))).j.error, 'BAD_EVM_ADDRESS');
  r = await call(signed('pay.save', { name: 'متجر النيل', webhook_url: 'https://shop.example.com/hook', evm_addr: EVM }));
  assert.equal(r.status, 200); assert.equal(r.j.merchant.credit, '1'); assert.equal(r.j.merchant.tron_addr, ME); assert.match(r.j.merchant.webhook_secret, /^whsec_/);
});
await t('إعادة إرسال الطلب الموقّع نفسه مرفوضة (REPLAY)', async () => {
  const body = await signed('pay.me').text(), mk = () => new Request('https://x/pay/v1/merchant', { method: 'POST', body });
  assert.equal((await call(mk())).status, 200); assert.equal((await call(mk())).j.error, 'REPLAY');
});
await t('مفتاح API: يظهر مرة واحدة، يُحفظ كبصمة فقط، والجديد يوقف القديم', async () => {
  assert.equal((await api('GET', '/v1/balance')).status, 401); assert.equal((await api('GET', '/v1/balance', 'sk_live_' + '0'.repeat(48))).status, 401);
  const k1 = (await call(signed('pay.key'))).j.api_key; assert.match(k1, /^sk_live_[0-9a-f]{48}$/);
  assert.ok(!JSON.stringify(db.T.pay_merchants).includes(k1), 'المفتاح الخام لا يُخزَّن');
  assert.equal((await api('GET', '/v1/balance', k1)).j.credit, '1');
  KEY = (await call(signed('pay.key'))).j.api_key;
  assert.equal((await api('GET', '/v1/balance', k1)).status, 401); assert.equal((await api('GET', '/v1/balance', KEY)).status, 200);
  assert.equal((await call(signed('pay.me'))).j.merchant.key_hint, KEY.slice(-4));
});
let INV: Row;
await t('فاتورة: مبلغ فريد على عنوان التاجر، والعمولة 0.5%', async () => {
  for (const [b, e] of [[{ amount: '10', network: 'solana' }, 'BAD_NETWORK'], [{ amount: '0.5', network: 'bsc' }, 'AMOUNT_TOO_SMALL'], [{ amount: '10.123', network: 'bsc' }, 'BAD_AMOUNT'], [{ amount: '10', network: 'bsc', order_id: 'a b' }, 'BAD_ORDER_ID'], [{ network: 'bsc' }, 'BAD_AMOUNT']] as const)
    assert.equal((await api('POST', '/v1/invoices', KEY, b)).j.error, e);
  const r = await api('POST', '/v1/invoices', KEY, { amount: '100', network: 'bsc', order_id: 'ORDER-1', description: 'طلب 1' }); INV = r.j.invoice;
  assert.equal(r.status, 200); assert.equal(INV.address, EVM); assert.equal(INV.amount, '100'); assert.equal(INV.fee, '0.5'); assert.equal(INV.status, 'pending');
  const d = units(INV.pay_amount) - 100000000n; assert.ok(d >= 1n && d <= 9999n, 'الكسر الفريد أقل من سنت'); assert.equal(INV.pay_url, 'https://p/pay.html?i=' + INV.id);
});
await t('مفتاح الإيقاف: pause.pay يوقف الفواتير الحقيقية الجديدة فقط (503 PAUSED)، والإطفاء يعيدها', async () => {
  db.T.settings.push({ key: 'pause', value: { pay: true } });
  const r = await api('POST', '/v1/invoices', KEY, { amount: '50', network: 'bsc', order_id: 'PAUSE-1' }); assert.equal(r.status, 503); assert.equal(r.j.error, 'PAUSED');
  db.T.settings[0].value = { pay: false };
  const r2 = await api('POST', '/v1/invoices', KEY, { amount: '50', network: 'bsc', order_id: 'PAUSE-1' }); assert.equal(r2.status, 200);
  db.T.settings.length = 0; db.T.pay_invoices = db.T.pay_invoices.filter((x: Row) => x.order_id !== 'PAUSE-1'); // لا يؤثر على عدّ الفواتير في الاختبارات التالية
});
await t('نفس رقم الطلب يرجع الفاتورة نفسها (لا فاتورة ثانية)', async () => {
  const r = await api('POST', '/v1/invoices', KEY, { amount: '100', network: 'bsc', order_id: 'ORDER-1' });
  assert.equal(r.j.invoice.id, INV.id); assert.equal(db.T.pay_invoices.length, 1);
});
await t('صفحة الدفع العامة: تعرض اسم المتجر والمبلغ، ولا تكشف العمولة أو رقم الطلب', async () => {
  const r = await api('GET', '/v1/public/' + INV.id); assert.equal(r.j.invoice.merchant, 'متجر النيل'); assert.equal(r.j.invoice.pay_amount, INV.pay_amount);
  assert.ok(!('fee' in r.j.invoice) && !('order_id' in r.j.invoice));
  assert.equal((await api('GET', '/v1/public/inv_' + '0'.repeat(20))).status, 404); assert.equal((await api('GET', '/v1/public/x')).status, 404);
});
await t('الماسح: سر الجدولة مطلوب', async () => { assert.equal((await app.handle(new Request('https://x/pay/cron', { method: 'POST', headers: { 'x-cron': 'no' } }))).status, 403); });
await t('مبلغ بلا الكسر الفريد أو لعنوان آخر: لا يسدد الفاتورة', async () => {
  pay('bsc', EVM, 100000000n); pay('bsc', OUR_EVM, units(INV.pay_amount)); pay('bsc', EVM, units(INV.pay_amount), { address: '0x' + '99'.repeat(20) });
  const r = await tick(); assert.equal(r.report.bsc.settled, 0); assert.equal((await api('GET', '/v1/invoices/' + INV.id, KEY)).j.invoice.status, 'pending'); assert.equal(hooks.length, 0);
});
await t('الدفع الصحيح: الفاتورة مدفوعة، العمولة تُخصم مرة واحدة، والإشعار موقّع', async () => {
  pay('bsc', EVM, units(INV.pay_amount));
  const r = await tick(); assert.equal(r.report.bsc.settled, 1); assert.equal(r.hooks_sent, 1);
  const inv = (await api('GET', '/v1/invoices/' + INV.id, KEY)).j.invoice; assert.equal(inv.status, 'paid'); assert.ok(inv.tx && inv.paid_at);
  assert.equal((await api('GET', '/v1/balance', KEY)).j.credit, '0.5');
  assert.equal(hooks.length, 1); const h = hooks[0], ev = JSON.parse(h.body); assert.equal(h.url, 'https://shop.example.com/hook'); assert.equal(ev.event, 'invoice.paid'); assert.equal(ev.invoice.order_id, 'ORDER-1'); assert.equal(ev.invoice.status, 'paid');
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(h.sig)!; assert.equal(m[2], await P.hmacHex(db.T.pay_merchants[0].webhook_secret, m[1] + '.' + h.body));
});
await t('تحويل ثانٍ بالمبلغ نفسه ودورات لاحقة: لا خصم ولا إشعار مكرر', async () => {
  pay('bsc', EVM, units(INV.pay_amount)); await tick(); await tick();
  assert.equal((await api('GET', '/v1/balance', KEY)).j.credit, '0.5'); assert.equal(hooks.length, 1);
});
await t('رصيد لا يكفي للعمولة: INSUFFICIENT_CREDIT (402)', async () => {
  const r = await api('POST', '/v1/invoices', KEY, { amount: '500', network: 'bsc' }); assert.equal(r.status, 402); assert.equal(r.j.error, 'INSUFFICIENT_CREDIT');
});
await t('شحن الرصيد: فاتورة إلى عنواننا، وبعد الدفع يزيد الرصيد بلا إشعار للتاجر', async () => {
  assert.equal((await call(signed('pay.topup', { amount: '20', network: 'tron' }))).j.error, 'NETWORK_NOT_CONFIGURED');
  const top = (await call(signed('pay.topup', { amount: '20', network: 'bsc' }))).j.invoice; assert.equal(top.address, OUR_EVM); assert.equal(top.kind, 'topup'); assert.equal(top.fee, '0');
  assert.equal((await api('GET', '/v1/public/' + top.id)).j.invoice.merchant, 'شحن رصيد بوابة صُرّة');
  pay('bsc', OUR_EVM, units(top.pay_amount)); await tick();
  assert.equal(top.bonus, '2', 'باقة 20 USDT: مكافأة 10%');
  assert.equal(units((await api('GET', '/v1/balance', KEY)).j.credit), 500000n + units(top.pay_amount) + 2000000n); assert.equal(hooks.length, 1);
  assert.ok(!(await api('GET', '/v1/invoices', KEY)).j.invoices.some((x: Row) => x.kind === 'topup'), 'فواتير الشحن لا تظهر في قائمة الـ API');
});
await t('TRON: استعلام لكل عنوان بموضوع واحد، والدفع يُسدَّد', async () => {
  const inv = (await api('POST', '/v1/invoices', KEY, { amount: '5', network: 'tron' })).j.invoice; assert.equal(inv.address, ME);
  rpcCalls.length = 0; pay('tron', ME, units(inv.pay_amount)); const r = await tick();
  const q = rpcCalls.find((c) => c[0] === 'tron' && c[1] === 'eth_getLogs')[2][0]; assert.equal(typeof q.topics[2], 'string'); assert.equal(q.address, P.NETS.tron.token);
  assert.equal(r.report.tron.settled, 1); assert.equal((await api('GET', '/v1/invoices/' + inv.id, KEY)).j.invoice.status, 'paid');
});
await t('الماسح لا يقرأ إلا الكتل المثبّتة، ولا يستعلم عن شبكة بلا فواتير معلّقة', async () => {
  rpcCalls.length = 0; const r = await tick(); assert.equal(r.pending, 0); assert.equal(rpcCalls.length, 0); assert.equal(r.report.bsc, 'idle');
  const inv = (await api('POST', '/v1/invoices', KEY, { amount: '2', network: 'polygon' })).j.invoice;
  pay('polygon', EVM, units(inv.pay_amount)); // في أحدث كتلة: لم تثبت بعد (Polygon ينتظر 20 كتلة)
  rpcCalls.length = 0; clock.t += 60000; let j = (await cron()).j;
  const q = rpcCalls.find((c) => c[0] === 'polygon' && c[1] === 'eth_getLogs')[2][0]; assert.equal(parseInt(q.toBlock, 16), chain.polygon.head - 20); assert.equal(j.report.polygon.settled, 0);
  j = await tick(); assert.equal(j.report.polygon.settled, 1);
});
await t('عطل في خادم شبكة: يُسجَّل الخطأ، ولا تضيع الدفعة (تُلتقط في الدورة التالية)', async () => {
  const inv = (await api('POST', '/v1/invoices', KEY, { amount: '3', network: 'bsc' })).j.invoice;
  pay('bsc', EVM, units(inv.pay_amount)); rpcFail = 'bsc'; let j = await tick(); assert.match(j.report.bsc, /^error/); assert.equal(j.ok, true);
  rpcFail = null; j = await tick(); assert.equal(j.report.bsc.settled, 1);
});
await t('انتهاء المهلة: صفحة العميل تعرضها منتهية فوراً، والتاجر يراها معلّقة خلال فترة السماح، وتُقبل دفعة متأخرة قليلاً، ثم تُغلق نهائياً', async () => {
  const a = (await api('POST', '/v1/invoices', KEY, { amount: '4', network: 'bsc', order_id: 'LATE', expires_min: 10 })).j.invoice;
  const b = (await api('POST', '/v1/invoices', KEY, { amount: '4', network: 'bsc', order_id: 'DEAD', expires_min: 10 })).j.invoice;
  await tick(12); assert.equal((await api('GET', '/v1/invoices/' + a.id, KEY)).j.invoice.status, 'pending');
  assert.equal((await call(new Request('https://x/functions/v1/pay/v1/public/' + a.id))).j.invoice.status, 'expired');
  pay('bsc', EVM, units(a.pay_amount)); await tick(); assert.equal((await api('GET', '/v1/invoices/' + a.id, KEY)).j.invoice.status, 'paid');
  await tick(25); assert.equal(db.T.pay_invoices.find((x) => x.id === b.id)!.status, 'expired');
  pay('bsc', EVM, units(b.pay_amount)); await tick(); assert.equal((await api('GET', '/v1/invoices/' + b.id, KEY)).j.invoice.status, 'expired');
  const again = (await api('POST', '/v1/invoices', KEY, { amount: '4', network: 'bsc', order_id: 'DEAD' })).j.invoice; assert.notEqual(again.id, b.id); // رقم الطلب يتحرر بعد الانتهاء
});
await t('الإشعار الفاشل: يُعاد بمهل متزايدة ثم يتوقف، ولا يؤثر على حالة الفاتورة', async () => {
  const n0 = hooks.length; hookStatus = 500;
  const inv = (await api('POST', '/v1/invoices', KEY, { amount: '6', network: 'bsc' })).j.invoice; pay('bsc', EVM, units(inv.pay_amount));
  let j = await tick(); assert.equal(j.hooks_sent, 0); assert.equal(hooks.length, n0 + 1);
  const row = () => db.T.pay_invoices.find((x) => x.id === inv.id)!; assert.equal(row().status, 'paid'); assert.equal(row().hook_state, 'pending'); assert.equal(row().hook_attempts, 1);
  await cron(); assert.equal(hooks.length, n0 + 1, 'لا إعادة قبل المهلة');
  hookStatus = 0; await tick(2); assert.equal(row().hook_attempts, 2); // انقطاع الاتصال يُعامل كفشل
  hookStatus = 200; await tick(6); assert.equal(row().hook_state, 'done'); assert.equal(hooks.length, n0 + 3);
  hookStatus = 500; const inv2 = (await api('POST', '/v1/invoices', KEY, { amount: '7', network: 'bsc' })).j.invoice; pay('bsc', EVM, units(inv2.pay_amount));
  for (const m of [1, 2, 6, 16, 61, 181, 721, 5]) await tick(m);
  const r2 = db.T.pay_invoices.find((x) => x.id === inv2.id)!; assert.equal(r2.hook_state, 'failed'); assert.equal(r2.hook_attempts, 7); hookStatus = 200;
});
await t('الوضع التجريبي: مفتاح sk_test_ منفصل، فواتير لا تخصم رصيداً ولا تحجز مبلغاً ولا تُراقَب', async () => {
  const TK = (await call(signed('pay.key', { test: true }))).j.api_key; assert.match(TK, /^sk_test_[0-9a-f]{48}$/);
  assert.equal((await api('GET', '/v1/balance', KEY)).status, 200, 'المفتاح الحقيقي لم يتغير');
  assert.equal((await call(signed('pay.me'))).j.merchant.test_key_hint, TK.slice(-4));
  const b = (await api('GET', '/v1/balance', TK)).j; assert.equal(b.test, true);
  const credit0 = db.T.pay_merchants[0].credit;
  const ti = (await api('POST', '/v1/invoices', TK, { amount: '50', network: 'bsc', order_id: 'ORDER-1' })).j.invoice; // نفس رقم طلب حقيقي سابق
  assert.equal(ti.test, true); assert.notEqual(ti.id, INV.id); assert.equal(ti.status, 'pending');
  assert.equal((await api('GET', '/v1/invoices/' + ti.id, KEY)).status, 404, 'المفتاح الحقيقي لا يرى التجريبية');
  assert.equal((await api('GET', '/v1/invoices/' + INV.id, TK)).status, 404, 'والتجريبي لا يرى الحقيقية');
  assert.ok(!(await api('GET', '/v1/invoices', KEY)).j.invoices.some((x: Row) => x.test));
  assert.deepEqual((await api('GET', '/v1/invoices', TK)).j.invoices.map((x: Row) => x.id), [ti.id]);
  // تحويل حقيقي بنفس المبلغ لا يسددها، والماسح لا يراها
  pay('bsc', EVM, units(ti.pay_amount)); const j = await tick(); assert.equal(j.pending, 0);
  assert.equal((await api('GET', '/v1/invoices/' + ti.id, TK)).j.invoice.status, 'pending');
  // المحاكاة: بالمفتاح الحقيقي مرفوضة، وبالتجريبي تسدد وترسل الإشعار فوراً مع test=true
  assert.equal((await api('POST', '/v1/invoices/' + ti.id + '/simulate', KEY, {})).j.error, 'TEST_KEY_REQUIRED');
  const n0 = hooks.length, paid = (await api('POST', '/v1/invoices/' + ti.id + '/simulate', TK, {})).j.invoice;
  assert.equal(paid.status, 'paid'); assert.match(paid.tx, /^0xtest/); assert.equal(hooks.length, n0 + 1);
  const ev = JSON.parse(hooks[n0].body); assert.equal(ev.event, 'invoice.paid'); assert.equal(ev.invoice.test, true); assert.equal(ev.invoice.order_id, 'ORDER-1');
  assert.equal(db.T.pay_merchants[0].credit, credit0, 'لا خصم عمولة');
  assert.equal((await api('POST', '/v1/invoices/' + ti.id + '/simulate', TK, {})).j.error, 'NOT_PENDING');
  // انتهاء المهلة بالمحاكاة
  const t2 = (await api('POST', '/v1/invoices', TK, { amount: '5', network: 'tron' })).j.invoice;
  assert.equal((await api('POST', '/v1/invoices/' + t2.id + '/simulate', TK, { status: 'expired' })).j.invoice.status, 'expired');
  // الفاتورة التجريبية لا تتطلب رصيداً
  db.T.pay_merchants[0].credit = 0; assert.equal((await api('POST', '/v1/invoices', TK, { amount: '500', network: 'bsc' })).status, 200);
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '500', network: 'bsc' })).j.error, 'INSUFFICIENT_CREDIT'); db.T.pay_merchants[0].credit = credit0;
});
await t('صفحة الدفع: محاكاة الدفع للتجريبية فقط', async () => {
  const TK = (await call(signed('pay.key', { test: true }))).j.api_key;
  const ti = (await api('POST', '/v1/invoices', TK, { amount: '3', network: 'bsc' })).j.invoice;
  assert.equal((await api('GET', '/v1/public/' + ti.id)).j.invoice.test, true);
  assert.equal((await api('GET', '/v1/public/' + INV.id)).j.invoice.test, false);
  assert.equal((await api('POST', '/v1/public/' + INV.id + '/simulate')).j.error, 'NOT_TEST_INVOICE');
  const h0 = hooks.length, r = await api('POST', '/v1/public/' + ti.id + '/simulate'); assert.equal(r.j.invoice.status, 'paid'); assert.ok(!('fee' in r.j.invoice));
  await tick(); assert.equal(hooks.length, h0, 'المحاكاة من الصفحة العامة بلا مفتاح لا ترسل إشعاراً موقّعاً');
});
await t('إشعار تجريبي من التطبيق: يُرسل موقّعاً فوراً ويعيد رد خادم التاجر', async () => {
  const n0 = hooks.length; hookStatus = 200;
  let r = (await call(signed('pay.hooktest'))).j; assert.deepEqual(r, { ok: true, status: 200 });
  const ev = JSON.parse(hooks[n0].body); assert.equal(ev.event, 'test'); assert.equal(ev.invoice.test, true);
  const sg = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(hooks[n0].sig)!; assert.equal(sg[2], await P.hmacHex(db.T.pay_merchants[0].webhook_secret, sg[1] + '.' + hooks[n0].body));
  hookStatus = 500; r = (await call(signed('pay.hooktest'))).j; assert.deepEqual(r, { ok: false, status: 500 }); hookStatus = 200;
  // سر جديد: يختلف عن القديم، والإشعار التالي يُوقَّع بالجديد ولا يصح بالقديم
  const old = db.T.pay_merchants[0].webhook_secret, rs = (await call(signed('pay.hooksecret'))).j;
  assert.match(rs.merchant.webhook_secret, /^whsec_[0-9a-f]{48}$/); assert.notEqual(rs.merchant.webhook_secret, old); assert.equal(db.T.pay_merchants[0].webhook_secret, rs.merchant.webhook_secret);
  const n1 = hooks.length; await call(signed('pay.hooktest')); const hk = hooks[n1], mm = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(hk.sig)!;
  assert.equal(mm[2], await P.hmacHex(rs.merchant.webhook_secret, mm[1] + '.' + hk.body)); assert.notEqual(mm[2], await P.hmacHex(old, mm[1] + '.' + hk.body));
  const o = db.T.pay_merchants[0].webhook_url; db.T.pay_merchants[0].webhook_url = null; assert.equal((await call(signed('pay.hooktest'))).j.error, 'NO_WEBHOOK_URL'); db.T.pay_merchants[0].webhook_url = o;
});
await t('تاجران على العنوان نفسه (حسابات قديمة قبل منع ذلك): كل دفعة تسدد فاتورتها فقط', async () => {
  assert.equal((await call(signed('pay.save', { name: 'متجر ثانٍ', evm_addr: EVM }, OTHER))).j.error, 'ADDRESS_IN_USE', 'الحفظ الجديد يُمنع');
  await call(signed('pay.save', { name: 'متجر ثانٍ', evm_addr: '0x' + 'ef'.repeat(20) }, OTHER));
  db.T.pay_merchants.find((x) => x.address === OTHER)!.evm_addr = EVM; // حساب قديم يشارك العنوان
  const k2 = (await call(signed('pay.key', {}, OTHER))).j.api_key;
  const a = (await api('POST', '/v1/invoices', KEY, { amount: '9', network: 'bsc' })).j.invoice, b = (await api('POST', '/v1/invoices', k2, { amount: '9', network: 'bsc' })).j.invoice;
  assert.notEqual(a.pay_amount, b.pay_amount); assert.equal((await api('GET', '/v1/invoices/' + a.id, k2)).status, 404, 'تاجر لا يرى فاتورة غيره');
  pay('bsc', EVM, units(b.pay_amount)); await tick();
  assert.equal((await api('GET', '/v1/invoices/' + a.id, KEY)).j.invoice.status, 'pending'); assert.equal((await api('GET', '/v1/invoices/' + b.id, k2)).j.invoice.status, 'paid');
});
await t('حساب موقوف، وحد الطلبات، وحد الفواتير المعلّقة', async () => {
  db.setHitLimit(0); assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '2', network: 'bsc' })).status, 429); db.setHitLimit(Infinity);
  const m = db.T.pay_merchants[0]; m.credit = 1e12;
  for (let i = 0; i < 200; i++) db.T.pay_invoices.push({ id: 'f' + i, merchant_id: m.id, test: false, kind: 'payment', network: 'eth', match_hex: 'ee'.repeat(20), exact: String(i + 1), amount: '1', status: 'pending', order_id: null, tx_key: null, expires_at: new Date(clock.t + 6e5).toISOString() });
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '2', network: 'bsc' })).j.error, 'TOO_MANY_PENDING');
  m.active = false; assert.equal((await api('GET', '/v1/balance', KEY)).status, 403);
});
await t('مسار غير معروف: 404، وطلب OPTIONS للمتصفح مسموح', async () => {
  assert.equal((await api('GET', '/v1/nope')).status, 404); assert.equal((await app.handle(new Request('https://x/pay/v1/invoices', { method: 'OPTIONS' }))).status, 200);
});
await t('v2: USDC فاتورة منفصلة، لا يسددها تحويل USDT بنفس المبلغ، ويسددها عقد USDC الرسمي فقط', async () => {
  db.T.pay_merchants[0].credit = 50000000; db.T.pay_merchants[0].active = true; db.setHitLimit(Infinity);
  db.T.pay_invoices = db.T.pay_invoices.filter((x) => !/^f\d+$/.test(x.id)); // فواتير الاختبار السابق (حد المعلّقة)
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '5', network: 'tron', currency: 'USDC' })).j.error, 'BAD_CURRENCY');
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '5', network: 'bsc', currency: 'DAI' })).j.error, 'BAD_CURRENCY');
  const ur = await api('POST', '/v1/invoices', KEY, { amount: '7', network: 'polygon', currency: 'usdc' }); const u = ur.j.invoice; assert.ok(u, JSON.stringify(ur.j));
  assert.equal(u.currency, 'USDC');
  pay('polygon', EVM, units(u.pay_amount)); // نفس المبلغ لكن بعقد USDT
  await tick(); assert.equal((await api('GET', '/v1/invoices/' + u.id, KEY)).j.invoice.status, 'pending');
  pay('polygon', EVM, units(u.pay_amount), { address: P.NETS.polygon.tokens.USDC.token });
  await tick(); const v = (await api('GET', '/v1/invoices/' + u.id, KEY)).j.invoice; assert.equal(v.status, 'paid'); assert.equal(v.currency, 'USDC');
  assert.equal(JSON.parse(hooks[hooks.length - 1].body).invoice.currency, 'USDC');
});
await t('v2: metadata ورابط الرجوع: يُحفظان، ويعودان في الإشعار، والبيانات لا تظهر في الصفحة العامة', async () => {
  for (const [b, e] of [[{ metadata: [1] }, 'BAD_METADATA'], [{ metadata: { a: { b: 1 } } }, 'BAD_METADATA'], [{ metadata: { 'a b': 1 } }, 'BAD_METADATA'], [{ metadata: { x: 'y'.repeat(2100) } }, 'BAD_METADATA'], [{ success_url: 'http://shop.com/ok' }, 'BAD_SUCCESS_URL'], [{ success_url: 'javascript:alert(1)' }, 'BAD_SUCCESS_URL']] as const)
    assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '3', network: 'bsc', ...b })).j.error, e, JSON.stringify(b));
  const r = await api('POST', '/v1/invoices', KEY, { amount: '3', network: 'bsc', metadata: { customer: 42, plan: 'pro', gift: false }, success_url: 'https://shop.example.com/thanks?o=1' });
  const inv = r.j.invoice; assert.deepEqual(inv.metadata, { customer: 42, plan: 'pro', gift: false }); assert.equal(inv.success_url, 'https://shop.example.com/thanks?o=1');
  const pub = (await api('GET', '/v1/public/' + inv.id)).j.invoice; assert.equal(pub.success_url, inv.success_url); assert.ok(!('metadata' in pub));
  pay('bsc', EVM, units(inv.pay_amount)); await tick();
  const ev = JSON.parse(hooks[hooks.length - 1].body); assert.equal(ev.event, 'invoice.paid'); assert.deepEqual(ev.invoice.metadata, inv.metadata);
});
await t('v2: الإلغاء يرسل invoice.cancelled بعد فترة السماح، وتحويل بعدها لا يسددها، ورقم الطلب يعود متاحاً فوراً', async () => {
  const a = (await api('POST', '/v1/invoices', KEY, { amount: '4', network: 'bsc', order_id: 'ORD-CX' })).j.invoice;
  const n0 = hooks.length, c = await api('POST', '/v1/invoices/' + a.id + '/cancel', KEY);
  assert.equal(c.j.invoice.status, 'cancelled'); assert.equal(hooks.length, n0, 'لا إشعار قبل انتهاء فترة السماح');
  assert.equal((await api('POST', '/v1/invoices/' + a.id + '/cancel', KEY)).j.error, 'NOT_PENDING');
  const b = (await api('POST', '/v1/invoices', KEY, { amount: '4', network: 'bsc', order_id: 'ORD-CX' })).j.invoice; assert.notEqual(b.id, a.id);
  await tick(21); const evs = hooks.slice(n0).map((h) => JSON.parse(h.body)).filter((x) => x.invoice.id === a.id);
  assert.deepEqual(evs.map((x) => x.event), ['invoice.cancelled']);
  pay('bsc', EVM, units(a.pay_amount)); await tick(); assert.equal((await api('GET', '/v1/invoices/' + a.id, KEY)).j.invoice.status, 'cancelled');
  assert.deepEqual((await api('GET', '/v1/invoices?status=cancelled', KEY)).j.invoices.map((x: Row) => x.id), [a.id]);
  assert.equal((await api('POST', '/v1/invoices/inv_' + '0'.repeat(20) + '/cancel', KEY)).status, 404);
});
await t('إلغاء الفاتورة بعد وصول الدفع لا يتهرب من الرسوم: تُسدَّد وتُخصم الرسوم مع invoice.paid', async () => {
  db.T.pay_merchants[0].credit = 100000000;
  const a = (await api('POST', '/v1/invoices', KEY, { amount: '100', network: 'bsc' })).j.invoice;
  const cr0 = BigInt(db.T.pay_merchants[0].credit), n0 = hooks.length;
  pay('bsc', EVM, units(a.pay_amount)); // التحويل وصل، والتاجر يلغي قبل أن يمر الماسح
  assert.equal((await api('POST', '/v1/invoices/' + a.id + '/cancel', KEY)).j.invoice.status, 'cancelled');
  await tick(); await tick();
  const row = db.T.pay_invoices.find((x) => x.id === a.id)!;
  assert.equal(row.status, 'paid'); assert.equal(BigInt(db.T.pay_merchants[0].credit), cr0 - BigInt(row.fee));
  assert.ok(hooks.slice(n0).map((h) => JSON.parse(h.body)).some((x) => x.event === 'invoice.paid' && x.invoice.id === a.id));
  await tick(25); assert.equal(db.T.pay_invoices.find((x) => x.id === a.id)!.status, 'paid', 'لا يُلغى بعد الدفع');
});
await t('عنوان الاستلام لا يكون عنوان شحن البوابة ولا عنوان تاجر آخر', async () => {
  assert.equal((await call(signed('pay.save', { name: 'Shop', evm_addr: OUR_EVM.toUpperCase().replace('0X', '0x') }))).j.error, 'ADDRESS_IN_USE');
  db.T.pay_merchants.find((x) => x.address === OTHER)!.evm_addr = '0x' + 'ef'.repeat(20);
  assert.equal((await call(signed('pay.save', { name: 'Thief', evm_addr: EVM }, OTHER))).j.error, 'ADDRESS_IN_USE', 'عنوان تاجر آخر');
  assert.equal((await call(signed('pay.save', { name: 'Thief', tron_addr: ME }, OTHER))).j.error, 'ADDRESS_IN_USE');
  const mine = db.T.pay_merchants.find((x) => x.address === ME)!;
  assert.ok((await call(signed('pay.save', { name: mine.name, evm_addr: EVM, webhook_url: mine.webhook_url }))).j.merchant, 'صاحب العنوان يحفظه عادي');
});
await t('v2: انتهاء المهلة يرسل invoice.expired مرة واحدة (بعد فترة السماح)، وفواتير الشحن لا ترسل شيئاً', async () => {
  const e = (await api('POST', '/v1/invoices', KEY, { amount: '2', network: 'tron', expires_min: 10 })).j.invoice;
  const tp = (await call(signed('pay.topup', { amount: '5', network: 'bsc' }))).j.invoice;
  const n0 = hooks.length, ours = () => hooks.slice(n0).map((h) => JSON.parse(h.body)).filter((x) => x.invoice.id === e.id || x.invoice.id === tp.id);
  await tick(15); assert.equal(ours().length, 0, 'داخل فترة السماح لا إشعار');
  await tick(20); assert.deepEqual(ours().map((x) => [x.event, x.invoice.id]), [['invoice.expired', e.id]]);
  await tick(50); assert.equal(db.T.pay_invoices.find((x) => x.id === tp.id)!.status, 'expired'); // الشحن: 60 دقيقة + السماح
  assert.equal(ours().length, 1, 'لا يتكرر، والشحن بلا إشعار');
});
await t('شبكة متعطلة: فواتيرها لا تُنهى حتى يعود المسح، ودفع وصل أثناء العطل يُسدَّد بعدها', async () => {
  const e = (await api('POST', '/v1/invoices', KEY, { amount: '3', network: 'polygon', expires_min: 10 })).j.invoice;
  rpcFail = 'polygon'; pay('polygon', e.address, units(e.pay_amount));
  await tick(50); assert.equal(db.T.pay_invoices.find((x) => x.id === e.id)!.status, 'pending', 'العطل لا يُنهي الفاتورة');
  rpcFail = null; await tick(1); await tick(1);
  assert.equal(db.T.pay_invoices.find((x) => x.id === e.id)!.status, 'paid');
});
await t('v2: سجل الإشعارات وإعادة الإرسال من التطبيق', async () => {
  const log = (await call(signed('pay.hooks'))).j.hooks; assert.ok(log.length >= 3); assert.ok(log.every((x: Row) => 'event' in x && 'status' in x && 'ok' in x));
  assert.ok(new Set(log.map((x: Row) => x.event)).has('invoice.cancelled'));
  const paidId = db.T.pay_invoices.find((x) => x.status === 'paid' && x.kind === 'payment' && !x.test)!.id;
  const n0 = hooks.length; const r = (await call(signed('pay.resend', { id: paidId }))).j;
  assert.deepEqual(r, { ok: true, status: 200 }); assert.equal(JSON.parse(hooks[n0].body).event, 'invoice.paid');
  const pend = (await api('POST', '/v1/invoices', KEY, { amount: '2', network: 'bsc' })).j.invoice;
  assert.equal((await call(signed('pay.resend', { id: pend.id }))).j.error, 'NOT_FINAL');
  assert.equal((await call(signed('pay.resend', { id: 'inv_' + 'f'.repeat(20) }))).j.error, 'NOT_FOUND');
});
await t('v2: الرصيد يغطي كل الفواتير المعلّقة (لا رصيد سالب)', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  db.T.pay_merchants[0].credit = 50000; // 0.05: يكفي عمولتين بحد أدنى 0.02
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc' })).status, 200);
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc' })).status, 200);
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc' })).j.error, 'INSUFFICIENT_CREDIT');
});
await t('v2: كل رد يحمل X-Request-Id، والأخطاء فيها رسالة وrequest_id، و429 فيه Retry-After', async () => {
  const r = await app.handle(new Request('https://x/functions/v1/pay/v1/balance')); const j = await r.json();
  assert.match(r.headers.get('x-request-id')!, /^req_[0-9a-f]{16}$/); assert.equal(j.request_id, r.headers.get('x-request-id')); assert.equal(j.message, 'Missing or invalid API key.');
  db.setHitLimit(0); const r2 = await app.handle(new Request('https://x/functions/v1/pay/v1/invoices', { method: 'POST', headers: { authorization: 'Bearer ' + KEY }, body: JSON.stringify({ amount: '1', network: 'bsc', order_id: 'RL' + Date.now() }) }));
  db.setHitLimit(Infinity); assert.equal(r2.status, 429); assert.equal(r2.headers.get('retry-after'), '60');
});
await t('الحماية: حد لكل IP (120 طلب/دقيقة)، وحظر من يجرّب مفاتيح خاطئة، ورفض الطلبات الكبيرة', async () => {
  const at = (ip: string, path: string, init: RequestInit = {}) => app.handle(new Request('https://x/functions/v1/pay' + path, { ...init, headers: { 'x-forwarded-for': ip + ', 10.0.0.1', ...(init.headers || {}) } }));
  clock.t += 3600000;
  let last = 0; for (let i = 0; i < 121; i++) last = (await at('1.1.1.1', '/v1/public/inv_' + 'e'.repeat(20))).status;
  assert.equal(last, 429); assert.equal((await at('2.2.2.2', '/v1/public/inv_' + 'e'.repeat(20))).status, 404); // IP آخر لا يتأثر
  clock.t += 61000; assert.equal((await at('1.1.1.1', '/v1/public/inv_' + 'e'.repeat(20))).status, 404); // ينتهي الحظر بعد دقيقة
  const bad = 'sk_live_' + '0'.repeat(48); let st: number[] = [];
  for (let i = 0; i < 21; i++) st.push((await at('3.3.3.3', '/v1/balance', { headers: { authorization: 'Bearer ' + bad } })).status);
  assert.equal(st.filter((x) => x === 401).length, 20); assert.equal(st[20], 429);
  assert.equal((await at('3.3.3.3', '/v1/balance', { headers: { authorization: 'Bearer ' + bad } })).status, 429); // المحاولات الخاطئة محظورة
  assert.equal((await at('3.3.3.3', '/v1/balance', { headers: { authorization: 'Bearer ' + KEY } })).status, 200); // والمفتاح الصحيح لا يُحظر (لا يمكن حظر تاجر بانتحال عنوانه)
  assert.equal((await at('3.3.3.9', '/v1/balance', { headers: { authorization: 'Bearer ' + bad } })).status, 401); // IP آخر غير محظور
  const big = await at('4.4.4.4', '/v1/invoices', { method: 'POST', headers: { authorization: 'Bearer ' + KEY }, body: JSON.stringify({ amount: '1', network: 'bsc', description: 'x'.repeat(20000) }) });
  assert.equal(big.status, 413); assert.equal((await big.json()).error, 'PAYLOAD_TOO_LARGE');
  assert.equal((await api('POST', '/v1/invoices', KEY, ['not', 'object'])).j.error, 'BAD_NETWORK'); // جسم غير كائن يُعامل كفارغ
});
await t('المحاكاة: الفواتير التجريبية وسجل إشعاراتها تُحذف بعد 3 دقائق من انتهائها، والحقيقية تبقى', async () => {
  const TK = (await call(signed('pay.key', { test: true }))).j.api_key;
  const a = (await api('POST', '/v1/invoices', TK, { amount: '3', network: 'bsc', metadata: { secret: 'x' } })).j.invoice;
  const b = (await api('POST', '/v1/invoices', TK, { amount: '4', network: 'bsc' })).j.invoice;
  const c = (await api('POST', '/v1/invoices', TK, { amount: '5', network: 'bsc', expires_min: 10 })).j.invoice;
  assert.equal((await api('POST', '/v1/invoices/' + a.id + '/simulate', TK)).j.invoice.status, 'paid');
  assert.equal((await api('POST', '/v1/invoices/' + b.id + '/cancel', TK)).j.invoice.status, 'cancelled');
  const real = db.T.pay_invoices.filter((x) => !x.test).length;
  assert.ok(db.T.pay_hook_log.some((h) => h.invoice_id === a.id));
  await tick(2); assert.ok(db.T.pay_invoices.some((x) => x.id === a.id), 'قبل 3 دقائق تبقى');
  await tick(2); assert.ok(!db.T.pay_invoices.some((x) => x.id === a.id || x.id === b.id)); assert.ok(!db.T.pay_hook_log.some((h) => h.invoice_id === a.id || h.invoice_id === b.id));
  assert.ok(db.T.pay_invoices.some((x) => x.id === c.id), 'المعلّقة تبقى حتى تنتهي');
  await tick(8); assert.equal(db.T.pay_invoices.find((x) => x.id === c.id)!.status, 'expired'); // التجريبية تنتهي بلا فترة سماح
  await tick(4); assert.ok(!db.T.pay_invoices.some((x) => x.id === c.id));
  assert.equal(db.T.pay_invoices.filter((x) => !x.test).length, real); assert.ok(!db.T.pay_invoices.some((x) => x.test && x.status !== 'pending'));
});
await t('هجوم: مبالغ وحقول غريبة تُرفض، ولا رصيد سالب أو فاتورة بمبلغ صفري', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  db.T.pay_merchants[0].credit = 100000000;
  const bad = ['-1', '0', '0.001', '1e3', '10.', '0x10', '100000.01', '9999999', 'NaN', 'Infinity', '', null, 1e21, true, [], {}, '1 0', '١٠'];
  for (const a of bad) { const r = await api('POST', '/v1/invoices', KEY, { amount: a, network: 'bsc' }); assert.equal(r.status, 400, 'amount ' + JSON.stringify(a)); assert.match(r.j.error, /^(BAD_AMOUNT|AMOUNT_TOO_SMALL|AMOUNT_TOO_LARGE)$/); }
  for (const n of ['BSC', 'bsc ', 'solana', '__proto__', 'constructor', 'toString']) assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: n })).j.error, 'BAD_NETWORK', n);
  for (const c of ['usdt ', 'BTC', 'USDC']) { const r = await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'tron', currency: c }); assert.equal(r.status, 400, c); }
  for (const o of ['a b', 'x'.repeat(65), '<script>', "1' or '1'='1"]) assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc', order_id: o })).j.error, 'BAD_ORDER_ID', o);
  for (const m of [[1], 'x', { a: { b: 1 } }, Object.fromEntries(Array.from({ length: 21 }, (_, i) => ['k' + i, 1]))]) assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc', metadata: m })).j.error, 'BAD_METADATA');
  for (const u of ['http://shop.example/x', 'javascript:alert(1)', 'https://u:p@shop.example/']) assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc', success_url: u })).j.error, 'BAD_SUCCESS_URL', u);
});
await t('هجوم: 30 فاتورة متزامنة بنفس المبلغ تأخذ مبالغ دقيقة مختلفة، وتحويل واحد يسدد فاتورة واحدة فقط', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  const rs = await Promise.all(Array.from({ length: 30 }, () => api('POST', '/v1/invoices', KEY, { amount: '7', network: 'bsc' })));
  const ok = rs.filter((r) => r.status === 200).map((r) => r.j.invoice); assert.ok(ok.length >= 28, 'معظمها ينجح: ' + ok.length);
  assert.equal(new Set(ok.map((x) => x.pay_amount)).size, ok.length, 'كل مبلغ فريد');
  const target = ok[3], before = db.T.pay_merchants[0].credit;
  pay('bsc', target.address, units(target.pay_amount)); pay('bsc', target.address, units(target.pay_amount), { transactionHash: '0xdup' });
  // مبلغ قريب لا يطابق: أقل من الهدف بوحدات حتى لا يساوي مبلغ فاتورة أخرى من الثلاثين
  // (الكسور عشوائية، فـ«أقل بوحدة» قد يطابق فاتورة أخرى فعلاً بنسبة ≈ 0.3% ويُسدّدها بحق، فيفشل الاختبار عشوائياً)
  const taken = new Set(ok.map((x) => units(x.pay_amount))); let near = units(target.pay_amount) - 1n; while (taken.has(near)) near -= 1n;
  pay('bsc', target.address, near); // لا يطابق أي فاتورة
  await tick(); await tick();
  const paid = db.T.pay_invoices.filter((x) => ok.some((o) => o.id === x.id) && x.status === 'paid');
  assert.equal(paid.length, 1); assert.equal(paid[0].id, target.id);
  assert.equal(db.T.pay_merchants[0].credit, before - Number(units(target.fee)), 'العمولة تُخصم مرة واحدة');
});
await t('هجوم: خادم شبكة يعيد تحويلاً وهمياً لا يؤكده إيصال من مصدر آخر فلا تُسدَّد الفاتورة', async () => {
  const inv = (await api('POST', '/v1/invoices', KEY, { amount: '9', network: 'bsc' })).j.invoice;
  pay('bsc', inv.address, units(inv.pay_amount), { transactionHash: '0xfake1' });
  fakeReceipt['0xfake1'] = { status: '0x0', logs: [] }; // الإيصال الحقيقي: المعاملة فشلت/ليست كما ادّعى الخادم
  await tick(); await tick();
  assert.equal(db.T.pay_invoices.find((x) => x.id === inv.id).status, 'pending');
  // وإيصال صحيح من المصدر الآخر يسددها
  delete fakeReceipt['0xfake1'];
  pay('bsc', inv.address, units(inv.pay_amount), { transactionHash: '0xreal1' });
  await tick(); await tick();
  assert.equal(db.T.pay_invoices.find((x) => x.id === inv.id).status, 'paid');
});
await t('هجوم: تزوير التوقيع أو انتحال عنوان آخر أو إعادة طلب موقّع قديم', async () => {
  assert.equal((await call(signed('pay.me', {}, ME, 'sig:TOTHER'))).status, 401);
  const old = signed('pay.me'); const body = await old.text();
  assert.equal((await call(new Request('https://x/pay/v1/merchant', { method: 'POST', body }))).status, 200);
  assert.equal((await call(new Request('https://x/pay/v1/merchant', { method: 'POST', body }))).j.error, 'REPLAY');
  const stale = JSON.parse(body); const m = JSON.parse(stale.message); m.ts = clock.t - 3600000; m.nonce = 'ab'.repeat(12); stale.message = JSON.stringify(m);
  assert.equal((await call(new Request('https://x/pay/v1/merchant', { method: 'POST', body: JSON.stringify(stale) }))).j.error, 'EXPIRED_REQUEST');
  // مفتاح تاجر لا يرى أو يلغي فواتير تاجر آخر
  const other = (await call(signed('pay.save', { name: 'آخر', webhook_url: null }, 'T' + 'Q'.repeat(33)))).j;
  const okInv = db.T.pay_invoices.find((x) => x.merchant_id === db.T.pay_merchants[0].id && x.status === 'pending' && !x.test)!;
  const OK2 = (await call(signed('pay.key', {}, 'T' + 'Q'.repeat(33)))).j.api_key; assert.ok(other.merchant && OK2);
  assert.equal((await api('GET', '/v1/invoices/' + okInv.id, OK2)).status, 404);
  assert.equal((await api('POST', '/v1/invoices/' + okInv.id + '/cancel', OK2)).status, 404);
});
await t('سباق: فواتير متزامنة كثيرة لا تتجاوز رصيد الرسوم', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  db.T.pay_merchants[0].credit = 100000; // 0.1 = خمس عمولات بحد أدنى 0.02
  const rs = await Promise.all(Array.from({ length: 12 }, () => api('POST', '/v1/invoices', KEY, { amount: '1', network: 'bsc' })));
  const ok = rs.filter((r) => r.status === 200).length, pend = db.T.pay_invoices.filter((x) => x.status === 'pending' && !x.test);
  assert.ok(ok <= 5, 'نجح ' + ok); assert.equal(pend.length, ok); assert.ok(pend.reduce((a, x) => a + Number(x.fee), 0) <= 100000);
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.j.error === 'INSUFFICIENT_CREDIT'));
});
await t('الحظر: المحفظة المحظورة لا تدير متجرها، ومتجرها الموقوف لا تعمل مفاتيحه', async () => {
  db.T.profiles.push({ address: ME, banned: true });
  const r = await call(signed('pay.me')); assert.equal(r.status, 403); assert.equal(r.j.error, 'BANNED');
  db.T.profiles.length = 0; db.T.pay_merchants[0].active = false;
  assert.equal((await api('GET', '/v1/balance', KEY)).j.error, 'MERCHANT_DISABLED');
  db.T.pay_merchants[0].active = true; assert.equal((await api('GET', '/v1/balance', KEY)).status, 200);
});
await t('API: نفس order_id بمبلغ مختلف = 409 لا الفاتورة القديمة، وطرق HTTP الخاطئة = 405، وفلتر خاطئ = 400', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  db.T.pay_merchants[0].credit = 100000000;
  const a = (await api('POST', '/v1/invoices', KEY, { amount: '10', network: 'bsc', order_id: 'cart-77' })).j.invoice;
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '10', network: 'bsc', order_id: 'cart-77' })).j.invoice.id, a.id, 'نفس البيانات = نفس الفاتورة');
  const c = await api('POST', '/v1/invoices', KEY, { amount: '12', network: 'bsc', order_id: 'cart-77' }); assert.equal(c.status, 409); assert.equal(c.j.error, 'ORDER_ID_CONFLICT');
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '10', network: 'polygon', order_id: 'cart-77' })).j.error, 'ORDER_ID_CONFLICT');
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '10', network: 'bsc', currency: 'USDC', order_id: 'cart-77' })).j.error, 'ORDER_ID_CONFLICT');
  await api('POST', '/v1/invoices/' + a.id + '/cancel', KEY);
  assert.equal((await api('POST', '/v1/invoices', KEY, { amount: '12', network: 'bsc', order_id: 'cart-77' })).status, 200, 'بعد الإلغاء يُقبل المبلغ الجديد');
  assert.equal((await api('GET', '/v1/invoices/' + a.id + '/cancel', KEY)).status, 405);
  assert.equal((await api('DELETE', '/v1/invoices', KEY)).status, 405);
  assert.equal((await api('GET', '/v1/nothing', KEY)).status, 404);
  assert.equal((await api('GET', '/v1/invoices?status=done', KEY)).j.error, 'BAD_STATUS_FILTER');
});
await t('API: التصفح بالصفحات (before + has_more) بلا تكرار ولا فقدان', async () => {
  for (let i = 0; i < 7; i++) { clock.t += 1000; await api('POST', '/v1/invoices', KEY, { amount: String(20 + i), network: 'bsc' }); }
  const seen: string[] = []; let before = '', pages = 0, more = true;
  while (more && pages < 100) { const r = (await api('GET', '/v1/invoices?limit=3' + (before ? '&before=' + before : ''), KEY)).j; r.invoices.forEach((x: any) => seen.push(x.id)); more = r.has_more; before = r.invoices.at(-1)?.id; pages++; }
  const all = db.T.pay_invoices.filter((x) => !x.test && x.kind === 'payment' && x.merchant_id === db.T.pay_merchants[0].id).length;
  assert.equal(seen.length, all); assert.equal(new Set(seen).size, all);
  assert.equal((await api('GET', '/v1/invoices?before=inv_' + 'f'.repeat(20), KEY)).j.error, 'BAD_CURSOR');
});
await t('التزامن: طلبات متزامنة من أجهزة مختلفة لا تختلط (عنوان IP ورقم الطلب لكل طلب)', async () => {
  const at = (ip: string, auth: string) => app.handle(new Request('https://x/functions/v1/pay/v1/balance', { headers: { 'x-forwarded-for': ip, authorization: 'Bearer ' + auth } }));
  const bad = 'sk_live_' + '1'.repeat(48);
  const rs = await Promise.all([...Array.from({ length: 25 }, () => at('7.7.7.7', bad)), ...Array.from({ length: 5 }, () => at('8.8.8.8', bad))]);
  const ids = new Set<string>(); for (const r of rs) { const id = r.headers.get('x-request-id')!; assert.equal((await r.clone().json()).request_id, id); ids.add(id); }
  assert.equal(ids.size, 30, 'رقم طلب مختلف لكل طلب، ومطابق في الترويسة والجسم');
  assert.equal((await at('8.8.8.8', bad)).status, 401, 'الجهاز الثاني لم يُحظر بأخطاء الأول');
  assert.equal((await at('7.7.7.7', bad)).status, 429);
});
await t('الإشعار لا يُرسل مرتين حين يلتقطه الماسح وزر المحاكاة معاً', async () => {
  const TK = (await call(signed('pay.key', { test: true }))).j.api_key;
  hookStatus = 200;
  const inv = (await api('POST', '/v1/invoices', TK, { amount: '2', network: 'bsc' })).j.invoice;
  const before = hooks.length;
  await Promise.all([api('POST', '/v1/invoices/' + inv.id + '/simulate', TK), tick(), tick()]);
  const sent = hooks.slice(before).filter((h) => JSON.parse(h.body).invoice.id === inv.id);
  assert.equal(sent.length, 1, 'أُرسل ' + sent.length);
});
await t('الباقات: لا مكافأة تحت 20، و15% من 50، والمكافأة لا تُضاف مرتين ولا للفواتير العادية', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  const small = (await call(signed('pay.topup', { amount: '19.99', network: 'bsc' }))).j.invoice; assert.equal(small.bonus, '0');
  const big = (await call(signed('pay.topup', { amount: '50', network: 'bsc' }))).j.invoice; assert.equal(big.bonus, '7.5');
  const c0 = BigInt(db.T.pay_merchants[0].credit);
  pay('bsc', OUR_EVM, units(big.pay_amount)); await tick(); await tick();
  assert.equal(BigInt(db.T.pay_merchants[0].credit), c0 + units(big.pay_amount) + 7500000n, 'المكافأة مرة واحدة فقط');
  const inv = db.T.pay_invoices.filter((x) => x.kind === 'payment'); assert.ok(inv.every((x) => !Number(x.bonus || 0)), 'لا مكافأة على فواتير الدفع');
  small && (db.T.pay_invoices.find((x) => x.id === small.id)!.status = 'expired');
});
await t('هامش السماح: الفواتير تستمر حتى سالب 0.5، وتتوقف بعده، والتاجر يرى تنبيه الرصيد المنخفض', async () => {
  const appG = createApp({ db, now: () => clock.t, verify: async () => ME, rpc: async () => '0x0', fetch: async () => new Response('ok'),
    cfg: { feeBps: 50, feeMin: 20000n, topup: { tron: '', evm: OUR_EVM }, payPage: 'https://p/pay.html', grace: 500000n, lowCredit: 1000000n } });
  const apiG = async (body: unknown) => { const r = await appG.handle(new Request('https://x/functions/v1/pay/v1/invoices', { method: 'POST', headers: { authorization: 'Bearer ' + KEY }, body: JSON.stringify(body) })); return { status: r.status, j: await r.json() as any }; };
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  db.T.pay_merchants[0].credit = 0;
  assert.equal((await apiG({ amount: '40', network: 'bsc' })).status, 200, 'عمولة 0.2 ضمن الهامش (هذا التاجر شحن من قبل)');
  assert.equal((await apiG({ amount: '50', network: 'bsc' })).status, 200, 'المجموع 0.45 ضمن الهامش');
  assert.equal((await apiG({ amount: '20', network: 'bsc' })).j.error, 'INSUFFICIENT_CREDIT', '0.55 يتجاوز الهامش');
  const bal = await (await appG.handle(new Request('https://x/functions/v1/pay/v1/balance', { headers: { authorization: 'Bearer ' + KEY } }))).json() as any;
  assert.equal(bal.low_credit, true); assert.equal(bal.grace, '0.5');
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  // تاجر جديد لم يشحن قط: لا هامش، فلا عمولات مجانية بفتح محافظ كثيرة
  const NEW = 'T' + 'N'.repeat(33); await call(signed('pay.save', { name: 'جديد', webhook_url: null }, NEW));
  const NK = (await call(signed('pay.key', {}, NEW))).j.api_key; db.T.pay_merchants.find((x) => x.address === NEW)!.credit = 0;
  const r0 = await appG.handle(new Request('https://x/functions/v1/pay/v1/invoices', { method: 'POST', headers: { authorization: 'Bearer ' + NK }, body: JSON.stringify({ amount: '5', network: 'tron' }) }));
  assert.equal((await r0.json() as any).error, 'INSUFFICIENT_CREDIT', 'بلا شحن سابق لا يُستعمل الهامش');
});
await t('ترتيب النشر: الدالة الجديدة قبل ترحيل 026 تُنشئ الشحن بلا مكافأة بدل أن تتعطل', async () => {
  NO_BONUS_COL.v = true;
  const r = await call(signed('pay.topup', { amount: '20', network: 'bsc' })); NO_BONUS_COL.v = false;
  assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.invoice.bonus, '0', 'لا يُوعد بمكافأة لن تُضاف');
  db.T.pay_invoices.find((x) => x.id === r.j.invoice.id)!.status = 'expired';
});
await t('الشحن: 3 شحنات معلّقة كحد أقصى لكل تاجر (لا حجز لكل الكسور على عنواننا)', async () => {
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
  for (let i = 0; i < 3; i++) assert.equal((await call(signed('pay.topup', { amount: '5', network: 'bsc' }))).status, 200);
  assert.equal((await call(signed('pay.topup', { amount: '5', network: 'bsc' }))).j.error, 'TOO_MANY_PENDING');
  for (const r of db.T.pay_invoices) if (r.status === 'pending') r.status = 'expired';
});
console.log(pass + ' اختبارات تكاملية لخادم بوابة الدفع نجحت');
