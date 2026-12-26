// اختبار منطق P2P: node --experimental-strip-types test/p2p-logic.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../supabase/functions/_shared/logic.ts';
import * as H from '../supabase/functions/history/normalize.ts';

let pass = 0;
const t = (name: string, fn: () => void) => { fn(); pass++; console.log('✓', name); };
const S = 'TSe' + 'A'.repeat(31), B = 'TBu' + 'A'.repeat(31), ADM = 'TAd' + 'A'.repeat(31), X = 'TSt' + 'A'.repeat(31);
const now = Date.parse('2026-10-24T10:00:00Z');
const o = (status: string, extra: Partial<L.Order> = {}): L.Order => ({ id: '1', seller: S, buyer: B, status, amount_usdt: '100', ...extra });

t('حد الطلبات المفتوحة يحسب النزاع ويطابق ترحيل 036', () => {
  assert.equal(L.MAX_OPEN_ORDERS, 3);
  assert.deepEqual([...L.LIMIT_OPEN_STATUSES].sort(), ['awaiting_deposit', 'disputed', 'funded', 'paid']);
  const sql = readFileSync(new URL('../supabase/migrations/036_disputed_counts_open.sql', import.meta.url), 'utf8');
  const m = /status in \(([^)]*)\)/.exec(sql);
  assert.ok(m, 'قائمة الحالات في 036');
  assert.deepEqual(m![1].split(',').map((x) => x.trim().replace(/'/g, '')).sort(), [...L.LIMIT_OPEN_STATUSES].sort());
  assert.ok(sql.includes('>= ' + L.MAX_OPEN_ORDERS));
});

t('حساب العمولة بدقة', () => {
  assert.equal(L.feeFor('100', 50), '0.5');
  assert.equal(L.feeFor('33.333333', 50), '0.166666');
  assert.equal(L.buyerReceives('100', '0.5'), '99.5');
  assert.throws(() => L.buyerReceives('1', '1'), /FEE_TOO_HIGH/);
  assert.throws(() => L.toMicro('1.1234567'), /BAD_AMOUNT/);
  assert.throws(() => L.toMicro('-1'), /BAD_AMOUNT/);
});

t('التحقق من الطلب الموقّع', () => {
  const m = (x: object) => JSON.stringify({ action: 'a', params: {}, address: S, ts: now, nonce: 'ab12ab12ab12ab12', ...x });
  assert.equal(L.parseSignedMessage(m({}), now).address, S);
  assert.throws(() => L.parseSignedMessage(m({ ts: now - 600000 }), now), /EXPIRED_REQUEST/);
  assert.throws(() => L.parseSignedMessage(m({ nonce: 'x' }), now), /BAD_NONCE/);
  assert.throws(() => L.parseSignedMessage(m({ address: 'bad' }), now), /BAD_ADDRESS/);
  assert.throws(() => L.parseSignedMessage('{', now), /BAD_MESSAGE/);
});

t('المشتري: يدفع بعد الحجز فقط، ويلغي قبل الدفع', () => {
  assert.equal(L.transitionFor(o('funded'), 'buyer', 'mark_paid', now).to, 'paid');
  assert.throws(() => L.transitionFor(o('awaiting_deposit'), 'buyer', 'mark_paid', now), /INVALID_STATE/);
  assert.equal(L.transitionFor(o('awaiting_deposit'), 'buyer', 'cancel', now).to, 'cancelled');
  const c = L.transitionFor(o('funded'), 'buyer', 'cancel', now);
  assert.equal(c.to, 'refunding'); assert.equal(c.refund, true);
  assert.throws(() => L.transitionFor(o('paid'), 'buyer', 'cancel', now), /INVALID_STATE/);
});

t('المشتري لا يستطيع تحرير العملة لنفسه', () => {
  assert.throws(() => L.transitionFor(o('paid'), 'buyer', 'release', now), /NOT_ALLOWED/);
  assert.throws(() => L.transitionFor(o('disputed'), 'buyer', 'admin_release', now), /NOT_ALLOWED/);
});

t('البائع: يحرّر بعد الحجز، ولا يسترد قبل انتهاء المهلة', () => {
  const r = L.transitionFor(o('paid'), 'seller', 'release', now);
  assert.equal(r.to, 'releasing'); assert.equal(r.release, true);
  assert.throws(() => L.transitionFor(o('funded', { pay_deadline: '2026-10-24T10:10:00Z' }), 'seller', 'cancel', now), /PAY_WINDOW_OPEN/);
  assert.equal(L.transitionFor(o('funded', { pay_deadline: '2026-10-24T09:50:00Z' }), 'seller', 'cancel', now).to, 'refunding');
  assert.throws(() => L.transitionFor(o('paid', { pay_deadline: '2026-10-24T09:50:00Z' }), 'seller', 'cancel', now), /PAY_WINDOW_OPEN|INVALID_STATE/);
});

t('لا تحرير مزدوج: الحالات النهائية مغلقة', () => {
  for (const st of ['released', 'releasing', 'refunded', 'refunding', 'cancelled'])
    for (const [r, a] of [['seller', 'release'], ['admin', 'admin_release'], ['admin', 'admin_refund'], ['buyer', 'mark_paid']])
      if (!(st === 'cancelled' && a === 'admin_refund')) assert.throws(() => L.transitionFor(o(st), r, a, now));
  // F4: المشرف وحده يعيد إيداعاً وصل لطلب ملغى (والخادم يتأكد من OxaPay قبلها)
  assert.equal(L.transitionFor(o('cancelled'), 'admin', 'admin_refund', now).to, 'refunding');
  assert.throws(() => L.transitionFor(o('cancelled'), 'seller', 'cancel', now));
  assert.throws(() => L.transitionFor(o('cancelled'), 'admin', 'admin_release', now));
});

t('النزاع: بعد الدفع فقط، والمشرف يحكم', () => {
  assert.equal(L.transitionFor(o('paid'), 'buyer', 'dispute', now).to, 'disputed');
  assert.equal(L.transitionFor(o('paid'), 'seller', 'dispute', now).to, 'disputed');
  assert.throws(() => L.transitionFor(o('funded'), 'buyer', 'dispute', now), /INVALID_STATE/);
  assert.equal(L.transitionFor(o('disputed'), 'admin', 'admin_release', now).to, 'releasing');
  assert.equal(L.transitionFor(o('disputed'), 'admin', 'admin_refund', now).to, 'refunding');
  assert.equal(L.transitionFor(o('release_failed'), 'admin', 'admin_release', now).to, 'releasing');
  // تسجيل دفعة تمت يدوياً: بتأكيد صريح فقط، ولصفقة عالقة 10 دقائق أو فاشلة بنتيجة مجهولة
  assert.equal(L.transitionFor(o('releasing'), 'admin', 'admin_mark_released', now).to, 'released');
  assert.equal(L.transitionFor(o('refund_failed'), 'admin', 'admin_mark_refunded', now).to, 'refunded');
  assert.throws(() => L.transitionFor(o('disputed'), 'admin', 'admin_mark_released', now), /INVALID_STATE/);
  assert.throws(() => L.transitionFor(o('releasing'), 'seller', 'admin_mark_released', now), /NOT_ALLOWED/);
  const old = new Date(now - 700000).toISOString(), fresh = new Date(now - 60000).toISOString();
  assert.equal(L.markSettledBlocked({ status: 'releasing', updated_at: old }, 'admin_mark_released', true, now), null);
  assert.equal(L.markSettledBlocked({ status: 'releasing', updated_at: old }, 'admin_mark_released', undefined, now), 'PAYOUT_CONFIRM_REQUIRED');
  assert.equal(L.markSettledBlocked({ status: 'releasing', updated_at: fresh }, 'admin_mark_released', true, now), 'STILL_PROCESSING');
  assert.equal(L.markSettledBlocked({ status: 'release_failed', payout_error: 'OXAPAY: insufficient' }, 'admin_mark_released', true, now), 'NOT_ALLOWED');
  assert.equal(L.markSettledBlocked({ status: 'release_failed', payout_error: 'UNKNOWN_RESULT: timeout' }, 'admin_mark_released', true, now), null);
});

t('الأدوار وتفاصيل بنكك', () => {
  assert.equal(L.roleOf(o('paid'), B, [ADM]), 'buyer');
  assert.equal(L.roleOf(o('paid'), ADM, [ADM]), 'admin');
  assert.equal(L.roleOf(o('paid'), X, [ADM]), null);
  assert.equal(L.canSeeBankDetails(o('awaiting_deposit'), B, []), false);
  assert.equal(L.canSeeBankDetails(o('funded'), B, []), true);
  assert.equal(L.canSeeBankDetails(o('funded'), X, []), false);
});

t('حالة دفع OxaPay', () => {
  assert.equal(L.isPaidStatus('Paid'), true);
  assert.equal(L.isPaidStatus('paid'), true);
  assert.equal(L.isPaidStatus('Confirming'), false);
  assert.equal(L.isPaidStatus(undefined), false);
});

t('التحقق من الإعلان', () => {
  const ok = { price_sdg: 2700, min_usdt: 10, max_usdt: 500, amount_usdt: 300, bankak_name: 'محمد أحمد', bankak_account: '1234 5678', pay_window_min: 30 };
  const v = L.validateOffer(ok, 10);
  assert.equal(v.bankak_account, '12345678'); assert.equal(v.available_usdt, '300');
  assert.throws(() => L.validateOffer({ ...ok, min_usdt: 5 }, 10), /MIN_TOO_LOW/);
  assert.throws(() => L.validateOffer({ ...ok, max_usdt: 5, min_usdt: 10 }, 10), /MAX_LT_MIN/);
  assert.throws(() => L.validateOffer({ ...ok, bankak_account: 'abc' }, 10), /BAD_BANKAK_ACCOUNT/);
  assert.throws(() => L.validateOffer({ ...ok, pay_window_min: 45 }, 10), /BAD_WINDOW/);
});

t('سعر الصرف والهامش', () => {
  const r = { sdg_per_usdt: 2700, band_pct: 3 };
  assert.deepEqual(L.priceRange(r), { min: 2619, max: 2781 });
  L.checkPrice(2700, r); L.checkPrice(2619, r); L.checkPrice(2781, r);
  assert.throws(() => L.checkPrice(2800, r), /PRICE_OUT_OF_RANGE/);
  assert.throws(() => L.checkPrice(2500, r), /PRICE_OUT_OF_RANGE/);
  assert.throws(() => L.checkPrice(2700, { sdg_per_usdt: null, band_pct: 3 }), /RATE_NOT_SET/);
  assert.deepEqual(L.validateRateSetting({ sdg_per_usdt: '2650.555', band_pct: 5 }), { sdg_per_usdt: 2650.56, band_pct: 5 });
  assert.throws(() => L.validateRateSetting({ sdg_per_usdt: 0, band_pct: 5 }), /BAD_RATE/);
  assert.throws(() => L.validateRateSetting({ sdg_per_usdt: 2700, band_pct: 7 }), /BAD_BAND/);
});

t('الاسم التلقائي والحدود', () => {
  assert.equal(L.defaultNickname('TQ7mZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf'), 'مستخدم-9xKf');
  for (const [k, [n, w]] of Object.entries(L.LIMITS)) assert.ok(n > 0 && w > 0, k);
  assert.equal(L.MAX_ACTIVE_OFFERS, 3);
});

t('التوثيق', () => {
  const IMG = 'data:image/jpeg;base64,' + 'A'.repeat(30000);
  const ok = { full_name: '  محمد  أحمد علي ', phone: '+249 912 345 678', bankak_account: '1234 5678', id_image: IMG };
  const v = L.validateKyc(ok);
  assert.equal(v.full_name, 'محمد أحمد علي'); assert.equal(v.phone, '0912345678'); assert.equal(v.bankak_account, '12345678');
  assert.throws(() => L.validateKyc({ ...ok, full_name: 'محمد' }), /BAD_FULL_NAME/);
  assert.throws(() => L.validateKyc({ ...ok, phone: '12345' }), /BAD_PHONE/);
  assert.throws(() => L.validateKyc({ ...ok, id_image: 'data:image/png;base64,AAAA' }), /BAD_ID_IMAGE/);
  assert.throws(() => L.validateKyc({ ...ok, id_image: 'data:image/jpeg;base64,' + 'A'.repeat(100) }), /BAD_ID_IMAGE/);
  assert.throws(() => L.validateKyc({ ...ok, id_image: 'data:image/jpeg;base64,' + 'A'.repeat(900000) }), /BAD_ID_IMAGE/);
  assert.equal(L.maskAccount('12345678'), '••••5678');
  // بعد 1.0.14: التوثيق للهوية فقط، وحساب بنكك اختياري (يضاف في «حساباتي»)، ولو أُرسل يُفحص
  assert.equal(L.validateKyc({ ...ok, bankak_account: '' }).bankak_account, '');
  assert.throws(() => L.validateKyc({ ...ok, bankak_account: '12ab' }), /BAD_BANKAK_ACCOUNT/);
  assert.equal(L.cleanBankakUpdate(undefined), undefined); // تطبيق قديم: بلا تغيير
  assert.equal(L.cleanBankakUpdate(''), null); assert.equal(L.cleanBankakUpdate(null), null); // حذف
  assert.equal(L.cleanBankakUpdate('1234 5678'), '12345678');
  assert.throws(() => L.cleanBankakUpdate('12ab'), /BAD_PAY_ACCOUNT/);
});

t('رصيد البائع على الشبكة', () => {
  L.checkSellerFunds(150000000n, 20000000n, '150');
  assert.throws(() => L.checkSellerFunds(149999999n, 20000000n, '150'), /INSUFFICIENT_SELLER_USDT/);
  assert.throws(() => L.checkSellerFunds(150000000n, 14999999n, '150'), /SELLER_NEEDS_TRX/);
});

t('نسبة الإتمام', () => {
  assert.equal(L.completionRate(0, 0), null);
  assert.equal(L.completionRate(9, 1), 90);
  assert.equal(L.completionRate(2, 1), 66.7);
});

t('إعلانات الشراء', () => {
  assert.deepEqual(L.orderParties({ seller: 'A', side: 'sell' }, 'B'), { seller: 'A', buyer: 'B' });
  assert.deepEqual(L.orderParties({ seller: 'A', side: 'buy' }, 'B'), { seller: 'B', buyer: 'A' });
  const base = { price_sdg: 2700, min_usdt: 10, max_usdt: 50, amount_usdt: 50, bankak_name: 'x y', bankak_account: '1234' };
  assert.equal(L.validateOffer({ ...base, side: 'buy' }, 10).side, 'buy');
  assert.equal(L.validateOffer({ ...base, side: 'hack' }, 10).side, 'sell');
});

t('رسوم الشبكة: لا خسارة على المنصة', () => {
  assert.equal(L.tradeFee('100', 50, '1'), '1.5');
  assert.equal(L.buyerReceives('100', L.tradeFee('100', 50, '1')), '98.5');
  assert.equal(L.tradeFee('10', 50, '1'), '1.05');
  assert.equal(L.refundAmount('100', '1'), '99');
  assert.throws(() => L.refundAmount('1', '1'), /FEE_TOO_HIGH/);
  // ربح المنصة بعد دفع رسوم الإرسال = العمولة دائماً (لا يصبح سالباً)
  for (const a of ['10', '50', '100', '1000']) assert.equal(L.toMicro(L.tradeFee(a, 50, '1')) - L.toMicro('1'), L.toMicro(L.feeFor(a, 50)));
});

t('الإرسال برقم الهاتف', () => {
  for (const v of ['0912345678', '+249912345678', '249 912 345 678', '00249912345678', '٠٩١٢٣٤٥٦٧٨', '091-234-5678'])
    assert.equal(L.normalizePhone(v), '0912345678', v);
  for (const v of ['12345', '09123', 'abc', '', '+20912345678']) assert.throws(() => L.normalizePhone(v), /BAD_PHONE/, v);
  assert.equal(L.maskName('محمد أحمد علي'), 'محمد أ•••');
  assert.equal(L.maskName('علوش'), 'علوش');
  assert.equal(L.maskPhone('0912345678'), '091•••678');
  assert.ok(L.LIMITS.phone_lookup[0] <= 50);
});

t('الإيداع يُقبل فقط إن طابق الطلب (المبلغ والعملة ورقم الطلب)', () => {
  const o = { id: 'ord-1', amount_usdt: '50' };
  assert.ok(L.paymentMatches({ status: 'Paid', amount: 50, currency: 'USDT', order_id: 'ord-1' }, o));
  assert.ok(L.paymentMatches({ status: 'paid', amount: '50.5', order_id: 'ord-1' }, o));
  assert.ok(!L.paymentMatches({ status: 'paid', amount: '50' }, o), 'بلا رقم طلب');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 50, order_id: 'ord-1', txs: [{ currency: 'USDT', amount: 30 }] }, o), 'وصل أقل من المبلغ (تغطية الدفع الناقص)');
  assert.ok(L.paymentMatches({ status: 'Paid', amount: 50, order_id: 'ord-1', txs: [{ currency: 'USDT', amount: 30 }, { currency: 'USDT', amount: '20.15' }] }, o), 'معاملتان مجموعهما يكفي');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 50, order_id: 'ord-1', txs: [{ currency: 'USDT', amount: 30 }, { currency: 'TRX', amount: 500 }] }, o), 'دفع مختلط بعملة أخرى');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 50, order_id: 'ord-1', txs: [{ currency: 'USDT', amount: 60, status: 'failed' }] }, o), 'معاملة فاشلة لا تُحسب');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 50, order_id: 'ord-1', under_paid_coverage: 5 }, o), 'تغطية دفع ناقص مفعّلة بلا معاملات');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 49.9, currency: 'USDT', order_id: 'ord-1' }, o), 'مبلغ ناقص');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 50, currency: 'TRX', order_id: 'ord-1' }, o), 'عملة أخرى');
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 50, order_id: 'ord-2' }, o), 'دفعة طلب آخر');
  assert.ok(!L.paymentMatches({ status: 'Paying', amount: 50, order_id: 'ord-1' }, o), 'غير مكتملة');
  assert.ok(!L.paymentMatches(null, o));
});

t('إيصالات بنكك: النوع من البايتات، والحجم، ومن يرفع ومن يرى', () => {
  const b64 = (arr: number[], n: number) => Buffer.concat([Buffer.from(arr), Buffer.alloc(n)]).toString('base64');
  const jpg = 'data:image/jpeg;base64,' + b64([0xff, 0xd8, 0xff, 0xe0], 20000);
  assert.equal(L.validateReceipt(jpg).mime, 'image/jpeg');
  const png = 'data:image/png;base64,' + b64([0x89, 0x50, 0x4e, 0x47], 20000);
  assert.equal(L.validateReceipt(png).mime, 'image/png');
  // ملف HTML/PDF متنكّر كصورة يُرفض
  assert.throws(() => L.validateReceipt('data:image/jpeg;base64,' + b64([0x3c, 0x68, 0x74, 0x6d], 20000)), /BAD_RECEIPT_TYPE/);
  assert.throws(() => L.validateReceipt('data:application/pdf;base64,' + b64([0x25, 0x50, 0x44, 0x46], 20000)), /BAD_RECEIPT_TYPE/);
  assert.throws(() => L.validateReceipt('data:image/jpeg;base64,' + b64([0xff, 0xd8, 0xff], 100)), /RECEIPT_TOO_SMALL/);
  assert.throws(() => L.validateReceipt('data:image/jpeg;base64,' + b64([0xff, 0xd8, 0xff], 2200000)), /RECEIPT_TOO_LARGE/);
  const o = { id: 'x', seller: 'S', buyer: 'B', status: 'funded', amount_usdt: '10' };
  assert.ok(L.canUploadReceipt(o, 'buyer'));
  assert.ok(!L.canUploadReceipt(o, 'seller'));
  assert.ok(L.canUploadReceipt({ ...o, status: 'disputed' }, 'seller') && L.canUploadReceipt({ ...o, status: 'disputed' }, 'buyer'));
  assert.ok(!L.canUploadReceipt({ ...o, status: 'disputed' }, 'admin'));
  assert.ok(L.visibleReceipt('admin', o.seller, o, 'A') && L.visibleReceipt('seller', o.buyer, o, o.seller) && L.visibleReceipt('seller', o.seller, o, o.seller));
  assert.ok(!L.visibleReceipt('buyer', o.seller, o, o.buyer) && L.visibleReceipt('buyer', o.buyer, o, o.buyer));
  assert.ok(!L.canUploadReceipt({ ...o, status: 'released' }, 'buyer'));
  assert.ok(!L.canUploadReceipt({ ...o, status: 'awaiting_deposit' }, 'buyer'));
  assert.ok(L.canViewReceipts('seller') && L.canViewReceipts('admin'));
  assert.ok(L.canViewReceipts('buyer') && !L.canViewReceipts(null));
});

t('معرّف صُرّة: 8 أرقام، لا يتداخل مع الهاتف', () => {
  for (const v of ['48291736', '4829 1736', '#48291736', '@4829-1736', '٤٨٢٩١٧٣٦']) assert.equal(L.normalizeSarraId(v), 48291736, v);
  for (const v of ['0912345678', '1234567', '123456789', '04829173', 'abc', '']) assert.throws(() => L.normalizeSarraId(v), /BAD_ID/, v);
  assert.ok(L.isEvmAddr('0x' + 'a'.repeat(40)) && !L.isEvmAddr('0x12') && !L.isEvmAddr('T' + 'a'.repeat(33)));
});

t('P2P: BNB Smart Chain فقط للإعلانات والصفقات الجديدة', () => {
  assert.equal(L.requireP2pNetwork('BEP20'), 'BEP20');
  assert.equal(L.requireP2pNetwork(undefined), 'BEP20');
  for (const bad of ['TRC20', 'ERC20', 'POLYGON', 'bep20 ', 'x']) assert.throws(() => L.requireP2pNetwork(bad), /NETWORK_NOT_SUPPORTED/);
  assert.equal(L.isTradableOffer({ network: 'BEP20' }), true);
  assert.equal(L.isTradableOffer({ network: 'TRC20' }), false);
  assert.equal(L.isTradableOffer({}), false);
});


t('BEP20 escrow: seller funds and payout targets', () => {
  L.checkSellerFundsBep(10000000n, 50000000000000n, '10');
  assert.throws(() => L.checkSellerFundsBep(9999999n, 50000000000000n, '10'), /INSUFFICIENT_SELLER_USDT/);
  assert.throws(() => L.checkSellerFundsBep(10000000n, 49999999999999n, '10'), /SELLER_NEEDS_BNB/);
  const evmB = '0x' + '2'.repeat(40), evmS = '0x' + '1'.repeat(40);
  const o = { network: 'BEP20', buyer: 'TBvJUBXorwBPzqvV38vjDgegj5Eh6g2Tsq', seller: 'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8', buyer_payout: evmB, seller_payout: evmS };
  assert.equal(L.payoutTarget(o, 'release'), evmB);
  assert.equal(L.payoutTarget(o, 'refund'), evmS);
  assert.throws(() => L.payoutTarget({ ...o, buyer_payout: null }, 'release'), /BAD_PAYOUT_ADDRESS/);
  assert.equal(L.payoutTarget({ buyer: o.buyer, seller: o.seller }, 'release'), o.buyer);
});

t('هامش رسوم بوابة الضمان 1.5% على رصيد البائع', () => {
  assert.equal(L.withEscrowFee('10'), 10250000n);
  assert.equal(L.withEscrowFee('100'), 102500000n);
});

// ===== سجل EVM: تحويل رد Moralis =====
t('سجل Moralis: الوارد والصادر والتوكن، وإهمال السبام والصفر والفاشل يُعلَّم', () => {
  const me = '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', other = '0x' + '1'.repeat(40);
  const h = (n: number) => '0x' + String(n).repeat(64).slice(0, 64);
  const res = [
    { hash: h(1), block_timestamp: '2026-11-01T10:00:00.000Z', receipt_status: '1', native_transfers: [{ from_address: other, to_address: me.toLowerCase(), value: '1000000000000000' }], erc20_transfers: [] },
    { hash: h(2), block_timestamp: '2026-11-02T10:00:00.000Z', receipt_status: '1', native_transfers: [], erc20_transfers: [{ address: '0x55D398326f99059fF775485246999027B3197955', from_address: me, to_address: other, value: '5000000000000000000' }] },
    { hash: h(3), block_timestamp: '2026-11-03T10:00:00.000Z', receipt_status: '1', possible_spam: true, native_transfers: [], erc20_transfers: [{ address: '0x' + '2'.repeat(40), from_address: other, to_address: me, value: '9' }] },
    { hash: h(4), block_timestamp: '2026-11-03T11:00:00.000Z', receipt_status: '1', native_transfers: [], erc20_transfers: [{ address: '0x' + '3'.repeat(40), from_address: other, to_address: me, value: '7', possible_spam: true }, { address: '0x' + '4'.repeat(40), from_address: other, to_address: me, value: '0' }] },
    { hash: h(5), block_timestamp: '2026-11-04T10:00:00.000Z', receipt_status: '0', native_transfers: [{ from_address: me, to_address: other, value: '2' }], erc20_transfers: [] },
    { hash: 'bad', block_timestamp: '2026-11-04T10:00:00.000Z', native_transfers: [{ from_address: other, to_address: me, value: '1' }] }
  ];
  const out = H.fromMoralis(me, res);
  assert.equal(out.length, 3);
  assert.deepEqual(out.map((x) => x.h), [h(5), h(2), h(1)]);         // الأحدث أولاً
  assert.equal(out[0].ok, false);                                     // معاملة فاشلة تبقى معلَّمة
  assert.equal(out[1].k, 'token'); assert.equal(out[1].c, '0x55d398326f99059ff775485246999027b3197955'); assert.equal(out[1].from, me.toLowerCase());
  assert.equal(out[2].k, 'native'); assert.equal(out[2].to, me.toLowerCase()); assert.equal(out[2].t, Date.parse('2026-11-01T10:00:00Z') / 1000);
});

t('سجل NodeReal (BNB Chain): hex والثواني/الملّي، والدمج يراكم دون تكرار', () => {
  const me = '0x9858effd232b4033e47d90003d41ec34ecaeda94', o = '0x' + 'a'.repeat(40), h = (n: number) => '0x' + String(n).repeat(64).slice(0, 64);
  const tr = [
    { hash: h(1), category: 'external', from: o, to: me, value: '0x38d7ea4c68000', blockTimeStamp: 1793800000, receiptsStatus: 1 },
    { hash: h(2), category: '20', from: me, to: o, value: '0x4563918244f40000', contractAddress: '0x55D398326f99059fF775485246999027B3197955', blockTimeStamp: '0x6aea8f00' },
    { hash: h(3), category: '20', from: o, to: me, value: '0x0', contractAddress: '0x' + 'b'.repeat(40), blockTimeStamp: 1793800100 },
    { hash: h(4), category: 'internal', from: o, to: me, value: '0x1', blockTimeStamp: 1793800200000 },
    { hash: h(5), category: '721', from: o, to: me, value: '0x1', blockTimeStamp: 1793800300 }
  ];
  const a = H.fromNodeReal(me, tr);
  assert.equal(a.length, 3);
  assert.equal(a.find((x) => x.h === h(1))!.v, '1000000000000000');
  assert.equal(a.find((x) => x.h === h(2))!.v, '5000000000000000000');
  assert.equal(a.find((x) => x.h === h(2))!.t, 0x6aea8f00);
  assert.equal(a.find((x) => x.h === h(4))!.t, 1793800200);
  const old = [{ h: h(9), k: 'native' as const, from: o, to: me, v: '7', t: 1700000000, ok: true }, a[0]];
  const m = H.mergeItems(old, a);
  assert.equal(m.length, 4);                      // القديم محفوظ والمكرر لا يتكرر
  assert.equal(m[m.length - 1].h, h(9));          // الأقدم في الآخر
  assert.equal(H.mergeItems(m, [], 2).length, 2); // الحد الأقصى
});

t('ملخص أرباح العمولة: اليوم و7 و30 يوماً والكل', () => {
  const nf = (n: string) => n === 'BEP20' ? '0.3' : '1';
  const rows = [
    { amount_usdt: '100', fee_usdt: '0.8', network: 'BEP20', updated_at: '2026-10-24T08:00:00Z' },   // عمولة 0.5
    { amount_usdt: '200', fee_usdt: '2', network: 'TRC20', updated_at: '2026-10-20T08:00:00Z' },     // عمولة 1
    { amount_usdt: '50', fee_usdt: '0.25', network: 'BEP20', updated_at: '2026-09-01T08:00:00Z' },   // أقل من رسوم الشبكة: عمولة 0
  ];
  const e = L.earningsSummary(rows, nf, now);
  assert.deepEqual(e.today, { trades: 1, volume: '100', commission: '0.5', net_fees: '0.3' });
  assert.equal(e.d7.commission, '1.5'); assert.equal(e.d7.trades, 2);
  assert.equal(e.d30.commission, '1.5');
  assert.equal(e.all.commission, '1.5'); assert.equal(e.all.trades, 3); assert.equal(e.all.volume, '350'); assert.equal(e.all.net_fees, '1.55');
});


t('لا إعادة دفع لنتيجة مجهولة بلا تأكيد صريح من المشرف', () => {
  const unk = { status: 'release_failed', payout_error: 'UNKNOWN_RESULT: timeout' };
  assert.equal(L.payoutRetryBlocked(unk, 'admin_release', undefined), true);
  assert.equal(L.payoutRetryBlocked(unk, 'admin_release', 'yes'), true);
  assert.equal(L.payoutRetryBlocked(unk, 'admin_release', true), false);
  assert.equal(L.payoutRetryBlocked({ status: 'refund_failed', payout_error: 'UNKNOWN_RESULT: x' }, 'admin_refund', undefined), true);
  assert.equal(L.payoutRetryBlocked({ status: 'release_failed', payout_error: 'OXAPAY: insufficient balance' }, 'admin_release', undefined), false, 'رفض صريح = لم يُدفع شيء');
  assert.equal(L.payoutRetryBlocked({ status: 'disputed', payout_error: null }, 'admin_release', undefined), false);
  assert.equal(L.payoutRetryBlocked(unk, 'release', undefined), false);
});
t('تنظيف رسائل المحادثة: لا عكس اتجاه خفي، لا انتحال رسالة نظام', () => {
  assert.equal(L.cleanChatBody('حساب \u202E8765\u202C 1234'), 'حساب 8765 1234');
  assert.equal(L.cleanChatBody('a\u200Bb\uFEFF'), 'ab');
  assert.equal(L.cleanChatBody('📎 رفع المشتري إيصال'), 'رفع المشتري إيصال');
  assert.equal(L.cleanChatBody('📎📎 x'), 'x');
  assert.throws(() => L.cleanChatBody('  \u200B '), /EMPTY_MESSAGE/);
  assert.throws(() => L.cleanChatBody('📎'), /EMPTY_MESSAGE/);
  assert.throws(() => L.cleanChatBody('x'.repeat(1001)), /MESSAGE_TOO_LONG/);
  assert.equal(L.cleanChatBody('سطر\n\n\n\nسطر'), 'سطر\n\nسطر');
});
t('الاسم المستعار لا ينتحل الإدارة ولا يخفي محارف', () => {
  assert.equal(L.cleanNickname('  ود  الخرطوم '), 'ود الخرطوم');
  assert.equal(L.cleanNickname('Ali_99'), 'Ali_99');
  for (const bad of ['المشرف', 'دعم صرة', 'Sarra Support', 'ad min', 'ادمن', 'صُرّة', 'x', '<b>x</b>']) assert.throws(() => L.cleanNickname(bad), /NICKNAME/, bad);
});
t('الإلغاء اليدوي قبل الإيداع: لا إلغاء إن وصل الإيداع أو كان في الطريق', () => {
  assert.equal(L.cancelBlockedByDeposit(null), null);
  assert.equal(L.cancelBlockedByDeposit({ status: 'Waiting', txs: [] }), null);
  assert.equal(L.cancelBlockedByDeposit({ status: 'Expired' }), null);
  assert.equal(L.cancelBlockedByDeposit({ status: 'Paid' }), 'DEPOSIT_ARRIVED');
  assert.equal(L.cancelBlockedByDeposit({ status: 'Paying' }), 'DEPOSIT_PENDING');
  assert.equal(L.cancelBlockedByDeposit({ status: 'Waiting', txs: [{ amount: 10, currency: 'USDT' }] }), 'DEPOSIT_PENDING');
});
t('العمولة على صاحب الإعلان فقط (قرار المالك): إعلان بيع على البائع فوق الكمية، وإعلان شراء على المشتري', () => {
  // إعلان بيع: المشتري المنفّذ يدفع رسوم الشبكة فقط، والبائع يودع الكمية + 0.5%
  const sell = L.orderFees('100', 50, '1', 'sell');
  assert.deepEqual(sell, { fee_usdt: '1', seller_fee_usdt: '0.5' });
  assert.equal(L.buyerReceives('100', sell.fee_usdt), '99');
  assert.equal(L.escrowBase({ amount_usdt: '100', ...sell }), '100.5');
  assert.equal(L.refundAmount(L.escrowBase({ amount_usdt: '100', ...sell }), '1'), '99.5');
  // عقد الضمان (بلا رسوم شبكة): المشتري يستلم الكمية كاملة
  assert.deepEqual(L.orderFees('100', 50, '0', 'sell'), { fee_usdt: '0', seller_fee_usdt: '0.5' });
  // إعلان شراء: كما كان، العمولة تُخصم من المشتري صاحب الإعلان، والبائع المنفّذ يودع الكمية فقط
  const buy = L.orderFees('100', 50, '1', 'buy');
  assert.deepEqual(buy, { fee_usdt: '1.5', seller_fee_usdt: '0' });
  assert.equal(L.escrowBase({ amount_usdt: '100', ...buy }), '100');
  // طلب قديم بلا العمود = 0
  assert.equal(L.escrowBase({ amount_usdt: '100' }), '100');
  // الإيداع يجب أن يغطي الكمية + عمولة البائع
  const ord = { id: 'ord-s', amount_usdt: '100', seller_fee_usdt: '0.5' };
  assert.ok(!L.paymentMatches({ status: 'Paid', amount: 100, currency: 'USDT', order_id: 'ord-s' }, ord), 'إيداع بلا العمولة لا يُفعّل الصفقة');
  assert.ok(L.paymentMatches({ status: 'Paid', amount: '100.5', currency: 'USDT', order_id: 'ord-s' }, ord));
  // حارس الدفع يسمح بإرجاع الكمية + العمولة (ناقص رسوم الشبكة) لكن لا أكثر مما أودع البائع
  const g = { ...ord, deposit_track_id: 'trk-s' }, gi = { status: 'Paid', amount: '100.5', currency: 'USDT', order_id: 'ord-s', track_id: 'trk-s' };
  const big = { id: 'ord-b', amount_usdt: '1000', seller_fee_usdt: '5', deposit_track_id: 'trk-b' }, bi = { status: 'Paid', amount: '1005', currency: 'USDT', order_id: 'ord-b', track_id: 'trk-b' };
  assert.equal(L.payoutGuard(bi, big, L.refundAmount(L.escrowBase(big), '1'), '5000'), null, 'إرجاع 1004 من إيداع 1005');
  assert.equal(L.payoutGuard(gi, g, '100.6', '1000'), 'GUARD_OVER_ORDER');
  // الأرباح تشمل عمولة البائع
  const e = L.earningsSummary([{ amount_usdt: '100', fee_usdt: '1', seller_fee_usdt: '0.5', network: 'TRC20', updated_at: new Date(now).toISOString() }], () => '1', now);
  assert.equal(e.all.commission, '0.5'); assert.equal(e.all.net_fees, '1');  // صفقات العقد: لا رسوم شبكة بـ USDT، فالعمولة كاملة (fee_usdt + عمولة البائع)
  const nf2 = (n: string, r?: any) => r && r.escrow_kind === 'contract' ? '0' : '0.3';
  const e2 = L.earningsSummary([
    { amount_usdt: '100', fee_usdt: '0', seller_fee_usdt: '0.5', network: 'BEP20', escrow_kind: 'contract', updated_at: new Date(now).toISOString() },
    { amount_usdt: '100', fee_usdt: '0.5', seller_fee_usdt: '0', network: 'BEP20', escrow_kind: 'contract', updated_at: new Date(now).toISOString() },
    { amount_usdt: '100', fee_usdt: '0.8', seller_fee_usdt: '0', network: 'BEP20', updated_at: new Date(now).toISOString() }], nf2, now);
  assert.equal(e2.all.commission, '1.5'); assert.equal(e2.all.net_fees, '0.3');
});
t('حارس الدفع: الصفقة الصحيحة تمر كما هي (تحرير وإرجاع)', () => {
  const ord = { id: 'ord-1', amount_usdt: '100', deposit_track_id: 'trk-1' }, info = { status: 'Paid', amount: 100, currency: 'USDT', order_id: 'ord-1', track_id: 'trk-1' };
  assert.equal(L.payoutGuard(info, ord, L.buyerReceives('100', L.tradeFee('100', 50, '1')), '1000'), null); // تحرير للمشتري
  assert.equal(L.payoutGuard(info, ord, L.refundAmount('100', '1'), '1000'), null);                       // إرجاع للبائع
  assert.equal(L.payoutGuard({ ...info, amount: '100.12345678' }, ord, '99.5', '1000'), null, 'خانات زائدة من OxaPay لا تُفشل صفقة صحيحة');
  assert.equal(L.payoutGuard({ ...info, txs: [{ currency: 'USDT', amount: '100.3' }] }, ord, '99.5', '1000'), null, 'معاملة كاملة');
  assert.equal(L.payoutGuard({ ...info, txs: [{ currency: 'USDT', amount: '40' }] }, ord, '39', '1000'), 'GUARD_UNDERFUNDED', 'وصل أقل من مبلغ الطلب');
  assert.equal(L.payoutGuard({ ...info, txs: [{ currency: 'BTC', amount: '1' }] }, ord, '99.5', '1000'), 'GUARD_BAD_AMOUNT', 'معاملة بعملة أخرى');
  assert.equal(L.payoutGuard({ ...info, track_id: undefined }, ord, '99.5', '1000'), null, 'track_id غير موجود في الرد: لا يُشترط');
  assert.equal(L.payoutGuard({ ...info, amount: 101 }, ord, '100', '1000'), null, 'دفع البائع أكثر قليلاً: مقبول');
});
t('حارس الدفع: يرفض كل ما يأتي من القاعدة دون تأكيد OxaPay', () => {
  const ord = { id: 'ord-1', amount_usdt: '100', deposit_track_id: 'trk-1' }, info = { status: 'Paid', amount: 100, currency: 'USDT', order_id: 'ord-1', track_id: 'trk-1' };
  const g = (i: any, o: any = ord, pay = '99', cap = '1000') => L.payoutGuard(i, o, pay, cap);
  assert.equal(g(null), 'GUARD_UNVERIFIED', 'تعذّر سؤال OxaPay = لا دفع');
  assert.equal(g({ ...info, status: 'Paying' }), 'GUARD_NOT_PAID');
  assert.equal(g({ ...info, currency: 'TRX' }), 'GUARD_CURRENCY');
  assert.equal(g({ ...info, order_id: 'ord-2' }), 'GUARD_ORDER_MISMATCH', 'إيداع طلب آخر رُبط بهذا الطلب في القاعدة');
  assert.equal(g({ ...info, order_id: undefined }), 'GUARD_ORDER_MISMATCH', 'بلا رقم طلب من OxaPay لا ربط، فلا دفع');
  assert.equal(g({ ...info, track_id: 'trk-9' }), 'GUARD_TRACK_MISMATCH');
  assert.equal(g(info, { ...ord, amount_usdt: '5000' }, '4990', '10000'), 'GUARD_UNDERFUNDED', 'مبلغ الطلب رُفع في القاعدة فوق المودَع فعلاً');
  assert.equal(g({ ...info, amount: 10 }), 'GUARD_UNDERFUNDED');
  assert.equal(g(info, ord, '150'), 'GUARD_OVER_ORDER', 'دفعة أكبر من الطلب');
  assert.equal(g({ ...info, amount: 200 }, { ...ord, amount_usdt: '100' }, '150'), 'GUARD_OVER_ORDER');
  assert.equal(g(info, { ...ord, deposit_track_id: null }), 'GUARD_NO_DEPOSIT');
  assert.equal(g(info, { ...ord, payout_track_id: 'po-1' }), 'GUARD_ALREADY_PAID', 'دُفع سابقاً: لا دفع ثانٍ');
  assert.equal(g(info, ord, '0'), 'GUARD_BAD_AMOUNT'); assert.equal(g(info, ord, 'abc'), 'GUARD_BAD_AMOUNT'); assert.equal(g({ ...info, amount: 'x' }), 'GUARD_BAD_AMOUNT');
});
t('حارس الدفع: سقف الدفعة الواحدة', () => {
  const ord = { id: 'o', amount_usdt: '2000', deposit_track_id: 't' }, info = { status: 'Paid', amount: 2000, currency: 'USDT', order_id: 'o' };
  assert.equal(L.payoutGuard(info, ord, '1990', L.DEFAULT_MAX_PAYOUT_USDT), 'GUARD_OVER_CAP');
  assert.equal(L.payoutGuard(info, ord, '1990', '2500'), null);
  assert.equal(L.payoutGuard(info, ord, '1000', '1000'), null, 'المبلغ عند السقف تماماً مقبول');
  for (const bad of ['0', '-5', 'abc', '']) assert.notEqual(L.payoutGuard(info, ord, '10', bad), null, 'سقف غير صالح = رفض: ' + bad);
});
t('سجل الدفعات: استخراج رقم الطلب بمطابقة كاملة للوصف (12 لا تطابق 123)', () => {
  for (const k of ['release', 'refund', 'late_refund'] as const) assert.equal(L.orderIdOfPayout(L.payoutDescription(k, 'ord-12')), 'ord-12', k);
  assert.equal(L.payoutDescription('release', '12'), 'Sarra P2P release 12'); // نفس النص المرسل سابقاً، فالدفعات القديمة تُكتشف أيضاً
  assert.equal(L.orderIdOfPayout('Sarra P2P release 123'), '123');
  const list = [{ description: 'Sarra P2P release 123', status: 'confirmed' }, { description: 'Sarra P2P refund 1234', status: 'confirmed' }, { description: 'x Sarra P2P release 12', status: 'confirmed' }, { description: 'Sarra P2P release 12 extra', status: 'confirmed' }];
  assert.equal(L.payoutForOrder(list, '12'), null, 'الطلب 12 لا يطابق 123 ولا 1234 ولا وصفاً فيه زيادة');
  assert.equal(L.payoutForOrder(list, '123')?.description, 'Sarra P2P release 123');
  for (const bad of ['', null, 'Sarra P2P escrow 12', 'sarra p2p release 12', 'Sarra P2P release ', 'Sarra P2P payout 12']) assert.equal(L.orderIdOfPayout(bad), null, String(bad));
});
t('سجل الدفعات: أي دفعة قائمة للطلب (تحرير أو إرجاع) تمنع الدفع، والمرفوضة والملغاة لا', () => {
  const mk = (st: string, d = 'Sarra P2P release ord-1') => [{ description: d, status: st, track_id: 'po' }];
  for (const st of ['processing', 'pending', 'confirming', 'confirmed', 'Confirmed', '', 'unknown']) assert.ok(L.payoutForOrder(mk(st), 'ord-1'), 'حالة قائمة: ' + st);
  for (const st of ['canceled', 'Rejected', 'cancelled']) assert.equal(L.payoutForOrder(mk(st), 'ord-1'), null, 'لم تُرسل: ' + st);
  assert.ok(L.payoutForOrder(mk('confirmed', 'Sarra P2P refund ord-1'), 'ord-1'), 'إرجاع سابق يمنع التحرير');
  assert.ok(L.payoutForOrder(mk('pending', 'Sarra P2P late deposit refund ord-1'), 'ord-1'));
  assert.throws(() => L.payoutForOrder(undefined, 'ord-1'), /HISTORY_BAD_RESPONSE/);
});
await (async () => {
  const pages = (arr: any[][]) => async (page: number) => ({ list: arr[page - 1] || [], meta: { page, last_page: arr.length } });
  const D = (id: string, st = 'confirmed') => ({ description: 'Sarra P2P release ' + id, status: st, track_id: 't-' + id });
  // يمرّ على كل الصفحات حتى يجد الدفعة في الصفحة الأخيرة
  let seen: number[] = []; const f = pages([[D('a'), D('b')], [D('c')], [D('ord-9')]]);
  const hit = await L.findPayoutForOrder('ord-9', async (p) => { seen.push(p); return f(p); });
  assert.equal(hit?.track_id, 't-ord-9'); assert.deepEqual(seen, [1, 2, 3]);
  assert.equal(await L.findPayoutForOrder('ord-9', pages([[D('ord-91')], [D('ord-99', 'rejected')]])), null, 'لا دفعة قائمة');
  assert.equal(await L.findPayoutForOrder('x', pages([])), null, 'سجل فارغ');
  assert.equal(await L.findPayoutForOrder('x', async () => ({ list: [], meta: { page: 1, last_page: 0 } })), null);
  // أي فشل في الاستعلام أو رد غير مفهوم = استثناء (والمستدعي لا يدفع)
  await assert.rejects(L.findPayoutForOrder('x', async () => { throw new Error('net'); }), /net/);
  await assert.rejects(L.findPayoutForOrder('x', async () => ({ list: [] })), /HISTORY_BAD_RESPONSE/, 'بلا meta');
  await assert.rejects(L.findPayoutForOrder('x', async () => null), /HISTORY_BAD_RESPONSE/);
  await assert.rejects(L.findPayoutForOrder('x', async (p) => ({ list: [], meta: { page: p, last_page: 999 } }), 5), /HISTORY_TOO_LONG/, 'سجل أطول من الحد = لا دفع');
  pass++; console.log('✓ سجل الدفعات: يمرّ على كل الصفحات، وأي فشل أو رد غير مفهوم يمنع الدفع');
})();
console.log(`\n${pass} اختبارات P2P نجحت`);

{
  const rg = { min: 11640, max: 12360 }, ok = { network: 'BEP20', available_usdt: 50, min_usdt: 10, price_sdg: 12000 };
  assert.equal(L.offerHiddenReason(ok, false, rg), null);
  assert.equal(L.offerHiddenReason({ ...ok, price_sdg: 2700 }, false, rg), 'PRICE_OUT_OF_RANGE');
  assert.equal(L.offerHiddenReason({ ...ok, network: 'TRC20' }, false, rg), 'NETWORK_TRC20');
  assert.equal(L.offerHiddenReason({ ...ok, available_usdt: 5 }, false, rg), 'BELOW_MIN');
  assert.equal(L.offerHiddenReason(ok, true, rg), 'SELLER_BANNED');
  console.log('✓ سبب اختفاء الإعلان من السوق');
}

{
  const now = Date.parse('2026-12-03T12:00:00Z'), ago = (m: number) => new Date(now - m * 60000).toISOString();
  assert.equal(L.presence(ago(1), now), 'online');
  assert.equal(L.presence(ago(30), now), 'recent');
  assert.equal(L.presence(ago(300), now), 'today');
  assert.equal(L.presence(ago(3000), now), 'away');
  assert.equal(L.presence(null, now), 'away');
  assert.equal(L.presence('garbage', now), 'away');
  console.log('✓ حالة النشاط: درجات تقريبية');
}
{
  // إعلان بيع حده الأدنى 10: يحتاج 10.25 مع هامش الرسوم
  assert.equal(L.offerOutOfFunds(0n, '10'), true);
  assert.equal(L.offerOutOfFunds(10_000_000n, '10'), true);
  assert.equal(L.offerOutOfFunds(10_250_000n, '10'), false);
  assert.equal(L.offerOutOfFunds(500_000_000n, '10'), false);
  console.log('✓ إيقاف إعلان البيع تلقائياً عند نفاد الرصيد');
}
{
  // ما يلزم البائع: الكمية + عمولته 0.5%، وهامش OxaPay 2.5% فوقهما خارج العقد
  assert.equal(L.sellerNeed('5', 50, true), 5_025_000n);
  assert.equal(L.sellerNeed('5', 50, false), 5_150_625n);
  assert.equal(L.sellerNeed('5', 0, true), 5_000_000n); // البائع المنفّذ لإعلان شراء: بلا عمولة
  assert.equal(L.sellerNeed('10', 0, false), L.withEscrowFee('10'));
  // حد أدنى 10 مع عمولة صاحب الإعلان: 10.05 عبر العقد، و10.30125 عبر OxaPay
  assert.equal(L.offerOutOfFunds(10_050_000n, '10', 50, true), false);
  assert.equal(L.offerOutOfFunds(10_049_999n, '10', 50, true), true);
  assert.equal(L.offerOutOfFunds(10_250_000n, '10', 50, false), true);
  assert.equal(L.offerOutOfFunds(10_301_250n, '10', 50, false), false);
  // «بيع الكل» برصيد 5 بالضبط: عبر العقد 4.97 (أقرب سنت ≤ 5/1.005)، وعبر OxaPay 4.85
  assert.equal(L.maxSellable(5_000_000n, 50, true), '4.97');
  assert.equal(L.maxSellable(5_000_000n, 50, false), '4.85');
  assert.equal(L.maxSellable(80_000_000n, 50, false), '77.66');
  assert.equal(L.maxSellable(0n, 50, true), '0');
  assert.equal(L.maxSellable(5_000n, 50, true), '0');
  // الكمية الناتجة تجتاز فحص الإعلان نفسه دائماً، وزيادة سنت لا تجتازه
  for (const bal of [1_000_000n, 5_000_000n, 7_777_777n, 10_050_000n, 123_456_789n, 999_999_999n]) for (const via of [true, false]) {
    const m = L.maxSellable(bal, 50, via);
    assert.ok(L.sellerNeed(m, 50, via) <= bal, `${bal} ${via}`);
    assert.ok(L.sellerNeed(L.fromMicro(L.toMicro(m) + 10_000n), 50, via) > bal, `${bal} ${via} +1c`);
  }
  console.log('✓ حساب رصيد إعلان البيع: الكمية + عمولة صاحب الإعلان + هامش OxaPay خارج العقد، وزر «بيع الكل»');
}

{
  const now = Date.parse('2026-12-13T12:00:00Z'), h = 3600000;
  assert.equal(L.buyerCancelBlocked([], now), false);
  assert.equal(L.buyerCancelBlocked([now - h], now), false);
  assert.equal(L.buyerCancelBlocked([now - h, new Date(now - 2 * h).toISOString()], now), true); // إلغاءان في 24 ساعة
  assert.equal(L.buyerCancelBlocked([now - 25 * h, now - 30 * h], now), false); // انقضت المهلة اليومية
  assert.equal(L.buyerCancelBlocked([now - 25 * h, now - 50 * h, now - 75 * h], now), false);
  assert.equal(L.buyerCancelBlocked([now - 25 * h, now - 50 * h, now - 75 * h, now - 100 * h], now), true); // 4 في 7 أيام
  assert.equal(L.buyerCancelBlocked([now - 8 * 24 * h, now - 9 * 24 * h, now - 10 * 24 * h, now - 11 * 24 * h], now), false);
  assert.equal(L.buyerCancelBlocked(['bad', now - h], now), false);
  console.log('✓ حد إلغاء المشتري بعد إيداع البائع');
}

t('سقف المشتري الجديد: 20 USDT حتى 3 صفقات مكتملة', () => {
  assert.equal(L.newBuyerLimitHit(0, '20'), false);
  assert.equal(L.newBuyerLimitHit(0, '20.000001'), true);
  assert.equal(L.newBuyerLimitHit(2, '500'), true);
  assert.equal(L.newBuyerLimitHit(3, '500'), false);
  assert.equal(L.newBuyerLimitHit(undefined, '50'), true); // ملف ناقص = جديد
  assert.equal(L.isNewTrader('7'), false);
});
t('اسم المشتري الموثّق: للبائع والمشرف فقط، وبعد الحجز فقط', () => {
  assert.equal(L.canSeeBuyerName(o('paid'), S, [ADM]), true);
  assert.equal(L.canSeeBuyerName(o('funded'), S, [ADM]), true);
  assert.equal(L.canSeeBuyerName(o('awaiting_deposit'), S, [ADM]), false); // قبل الإيداع لا داعي لكشف الاسم
  assert.equal(L.canSeeBuyerName(o('cancelled'), S, [ADM]), false);
  assert.equal(L.canSeeBuyerName(o('paid'), X, [ADM]), false);
  assert.equal(L.canSeeBuyerName(o('awaiting_deposit'), ADM, [ADM]), true);
});
t('رموز الأخطاء الجديدة لها نص عربي في التطبيق', () => {
  const app = readFileSync(new URL('../src/app/13-p2p.js', import.meta.url), 'utf8');
  for (const c of ['NEW_ACCOUNT_LIMIT', 'OWNER_NEW_LIMIT', 'NEW_ACCOUNT_MAX']) assert.ok(app.includes(c + ':'), c);
});
console.log(`\n${pass} اختبارات إضافية (سقف الجديد ومطابقة الاسم) نجحت`);

t('السمعة: وسيط زمن التحرير والتقييم وصلاحية التقييم', () => {
  const at = (m: number) => new Date(now + m * 60000).toISOString(), p0 = new Date(now).toISOString();
  assert.equal(L.releaseMinutes([{ from: p0, at: at(5) }]), null); // عينة واحدة لا تكفي
  assert.equal(L.releaseMinutes([{ from: p0, at: at(4) }, { from: p0, at: at(6) }, { from: p0, at: at(600) }]), 6); // الوسيط لا يتأثر بالشاذ
  assert.equal(L.releaseMinutes([{ from: p0, at: at(0.2) }, { from: p0, at: at(0.3) }]), 1);
  assert.equal(L.releaseMinutes([{ from: null, at: at(5) }, { from: p0, at: at(-3) }]), null);
  assert.deepEqual(L.ratingSummary([{ positive: true }, { positive: true }, { positive: false }]), { up: 2, total: 3, pct: 67 });
  assert.deepEqual(L.ratingSummary([]), { up: 0, total: 0, pct: null });
  const done = { ...o('released'), updated_at: new Date(now - 3 * 864e5).toISOString() };
  assert.equal(L.canRate(done, B, now), true); assert.equal(L.canRate(done, S, now), true);
  assert.equal(L.canRate(done, X, now), false); assert.equal(L.canRate(o('paid'), B, now), false);
  assert.equal(L.canRate({ ...done, updated_at: new Date(now - 20 * 864e5).toISOString() }, B, now), false);
  assert.equal(L.rateeOf(done, B), S); assert.equal(L.rateeOf(done, S), B);
});
console.log('✓ اختبارات السمعة نجحت');

t('طرق الدفع: المفعّلة، المحفوظة، طرق الإعلان، طريقة الطلب وتفاصيلها', () => {
  assert.deepEqual(L.payOn(null), ['bankak', 'bravo']);
  assert.deepEqual(L.payOn({ on: [] }), ['bankak', 'bravo']); // إعداد فارغ لا يقفل السوق
  assert.deepEqual(L.payOn({ on: ['fawry', 'bankak', 'xx'] }), ['bankak', 'fawry']);
  assert.throws(() => L.cleanPayOn([]), /NO_PAY_METHOD/); assert.deepEqual(L.cleanPayOn(['bravo', 'zz']), ['bravo']);
  assert.deepEqual(L.cleanSavedMethods([{ m: 'bravo', acct: '0912 345 678' }]), [{ m: 'bravo', acct: '0912345678' }]);
  assert.throws(() => L.cleanSavedMethods([{ m: 'bankak', acct: '12345678' }]), /BAD_PAY_METHOD/); // بنكك من التوثيق فقط
  assert.throws(() => L.cleanSavedMethods([{ m: 'bravo', acct: '12345678' }, { m: 'bravo', acct: '87654321' }]), /BAD_PAY_METHOD/);
  assert.throws(() => L.cleanSavedMethods([{ m: 'bravo', acct: '12ab' }]), /BAD_PAY_ACCOUNT/);
  const prof = { full_name: 'محمد أحمد', bankak_account: '1234567', pay_methods: [{ m: 'bravo', acct: '0912345678' }] };
  assert.deepEqual(L.ownedMethods(prof), ['bankak', 'bravo']);
  const on = ['bankak', 'bravo'];
  assert.deepEqual(L.offerPayMethods(undefined, 'sell', on, ['bankak']), ['bankak']); // تطبيق قديم
  assert.deepEqual(L.offerPayMethods(['bravo', 'bankak'], 'sell', on, ['bankak', 'bravo']), ['bankak', 'bravo']);
  assert.throws(() => L.offerPayMethods(['bravo'], 'sell', on, ['bankak']), /PAY_METHOD_NOT_SAVED/);
  assert.throws(() => L.offerPayMethods(['bravo'], 'buy', on, []), /PAY_METHOD_NOT_SAVED/); // قرار 21 ديسمبر: إعلان الشراء أيضاً يحتاج حساباً محفوظاً
  assert.deepEqual(L.offerPayMethods(['bravo'], 'buy', on, ['bravo']), ['bravo']);
  assert.throws(() => L.offerPayMethods(['bankak', 'bravo'], 'buy', on, ['bravo']), /PAY_METHOD_NOT_SAVED/);
  assert.throws(() => L.offerPayMethods(undefined, 'sell', on, []), /PAY_METHOD_NOT_SAVED/); // تطبيق قديم بلا حسابات
  assert.throws(() => L.offerPayMethods(undefined, 'sell', on, ['bravo']), /PAY_METHOD_NOT_SAVED/);
  assert.throws(() => L.offerPayMethods(['fawry'], 'buy', on, ['fawry']), /PAY_METHOD_OFF/);
  assert.throws(() => L.offerPayMethods([], 'sell', on, ['bankak']), /NO_PAY_METHOD/);
  assert.equal(L.pickPayMethod(undefined, ['bankak', 'bravo'], on), 'bankak');
  assert.equal(L.pickPayMethod('bravo', ['bankak', 'bravo'], on), 'bravo');
  assert.throws(() => L.pickPayMethod(undefined, ['bravo'], on), /PAY_METHOD_UNAVAILABLE/); // تطبيق قديم وإعلان برافو فقط
  assert.throws(() => L.pickPayMethod('bravo', ['bravo'], ['bankak']), /PAY_METHOD_OFF/);
  assert.equal(L.pickPayMethod(undefined, null, on), 'bankak'); // إعلان قديم بلا طرق
  assert.deepEqual(L.payDetails('bravo', prof), { name: 'محمد أحمد', acct: '0912345678' });
  assert.deepEqual(L.payDetails('bankak', prof), { name: 'محمد أحمد', acct: '1234567' });
  assert.equal(L.payDetails('fawry', prof), null);
  const app = readFileSync(new URL('../src/app/13-p2p.js', import.meta.url), 'utf8');
  for (const c of ['BAD_PAY_METHOD', 'BAD_PAY_ACCOUNT', 'NO_PAY_METHOD', 'PAY_METHOD_OFF', 'PAY_METHOD_NOT_SAVED', 'PAY_METHOD_UNAVAILABLE', 'METHOD_IN_USE']) assert.ok(app.includes(c + ':'), c);
});
console.log('✓ اختبارات طرق الدفع نجحت');
t('صور المحادثة: JPEG/WebP فقط بالبايتات، حد 300 كيلوبايت، وللطرفين والمشرف', () => {
  const b64i = (head: number[], n: number) => Buffer.from(Uint8Array.from({ length: n }, (_, i) => i < head.length ? head[i] : 7)).toString('base64');
  assert.equal(L.validateChatImage('data:image/jpeg;base64,' + b64i([0xff, 0xd8, 0xff], 200000)).mime, 'image/jpeg');
  const webp = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
  assert.equal(L.validateChatImage('data:image/webp;base64,' + b64i(webp, 50000)).mime, 'image/webp');
  assert.throws(() => L.validateChatImage('data:image/png;base64,' + b64i([0x89, 0x50, 0x4e, 0x47], 50000)), /BAD_IMAGE/);
  assert.throws(() => L.validateChatImage('data:image/jpeg;base64,' + b64i([0x3c, 0x68, 0x74, 0x6d], 50000)), /BAD_IMAGE/);
  assert.throws(() => L.validateChatImage('data:image/jpeg;base64,' + b64i([0xff, 0xd8, 0xff], 320000)), /IMAGE_TOO_LARGE/);
  assert.throws(() => L.validateChatImage('data:image/jpeg;base64,' + b64i([0xff, 0xd8, 0xff], 500)), /BAD_IMAGE/);
  assert.throws(() => L.validateChatImage(''), /BAD_IMAGE/);
  for (const st of ['awaiting_deposit', 'funded', 'paid', 'disputed']) { assert.ok(L.canSendChatImage(o(st), 'buyer')); assert.ok(L.canSendChatImage(o(st), 'seller')); }
  for (const st of ['released', 'refunded', 'cancelled']) { assert.ok(!L.canSendChatImage(o(st), 'buyer')); assert.ok(L.canSendChatImage(o(st), 'admin')); }
  assert.ok(!L.canSendChatImage(o('funded'), null) && !L.canSendChatImage(o('funded'), 'stranger'));
  const app = readFileSync(new URL('../src/app/13-p2p.js', import.meta.url), 'utf8');
  for (const c of ['BAD_IMAGE', 'IMAGE_TOO_LARGE', 'MAX_CHAT_IMAGES', 'UPLOAD_FAILED']) assert.ok(app.includes(c + ':'), c);
});


// ===== عرض التجار الجدد (ترحيل 045): أول 10 تجار جدد بلا عمولة صُرّة 6 شهور =====
t('عرض التجار الجدد: الإعداد بقيم آمنة، ولا يعمل بلا تاريخ بدء صالح', () => {
  assert.deepEqual(L.promoCfg({ on: true, slots: 10, days: 183, from: '2026-12-25T12:00:00Z' }), { on: true, slots: 10, days: 183, from: '2026-12-25T12:00:00.000Z' });
  assert.equal(L.promoCfg({ on: true, slots: 10, days: 183 }).on, false); // بلا from لا يُحجز شيء (كل حساب سيبدو «جديداً»)
  assert.equal(L.promoCfg({ on: true, from: 'أمس' }).on, false);
  const d = L.promoCfg({ on: true, slots: 5000, days: 0, from: '2026-12-25T12:00:00Z' });
  assert.equal(d.slots, 10); assert.equal(d.days, 183); // خارج الحدود يرجع للافتراضي لا لقيمة خطرة
  assert.deepEqual(L.promoCfg(null), { on: false, slots: 10, days: 183, from: '' });
});
t('عرض التجار الجدد: الأيام الباقية والانتهاء', () => {
  const end = '2027-06-26T12:00:00Z', n0 = Date.parse('2026-12-25T12:00:00Z');
  assert.equal(L.promoDaysLeft(end, n0), 183);
  assert.equal(L.promoDaysLeft(end, Date.parse(end) - 60000), 1); // آخر دقيقة = يوم واحد، لا 0
  assert.equal(L.promoDaysLeft(end, Date.parse(end) + 1), 0);
  assert.ok(L.promoActive(end, n0) && !L.promoActive(end, Date.parse(end)) && !L.promoActive('x', n0));
});
t('عرض التجار الجدد: نفس رقم الهاتف بأي صيغة = مكان واحد', () => {
  for (const p of ['0912345678', '+249912345678', '00249912345678', '249 91 234 5678', '٠٩١٢٣٤٥٦٧٨']) assert.equal(L.promoPhone(p), '0912345678', p);
  assert.equal(L.promoPhone('+1 (555) 010-9999'), '15550109999');
});
t('عرض التجار الجدد: عمولة صاحب الإعلان صفر في الإعلانين، ورسوم الشبكة كما هي', () => {
  assert.deepEqual(L.orderFees('100', 0, '0', 'sell'), { fee_usdt: '0', seller_fee_usdt: '0' });
  assert.deepEqual(L.orderFees('100', 0, '0', 'buy'), { fee_usdt: '0', seller_fee_usdt: '0' });
  assert.deepEqual(L.orderFees('100', 50, '0', 'sell'), { fee_usdt: '0', seller_fee_usdt: '0.5' });
  assert.equal(L.escrowBase({ amount_usdt: '100', seller_fee_usdt: L.orderFees('100', 0, '0', 'sell').seller_fee_usdt }), '100');
  assert.equal(L.sellerNeed('100', 0, true), L.toMicro('100'));
  // الخادم: كل حساب لعمولة صاحب الإعلان يمر بـ makerBps، والعقد يأخذ العمولة لكل صفقة فلا يحتاج تغييراً
  const srv = readFileSync(new URL('../supabase/functions/p2p/index.ts', import.meta.url), 'utf8');
  assert.ok(/L\.orderFees\(amount, ob,/.test(srv) && !/orderFees\(amount, FEE_BPS/.test(srv));
  assert.ok(!/sellerNeed\([^)]*FEE_BPS/.test(srv) && !/offerOutOfFunds\([^)]*FEE_BPS/.test(srv));
  const app = readFileSync(new URL('../src/app/13-p2p.js', import.meta.url), 'utf8');
  assert.ok(app.includes('PROMO_TAKEN:'));
  // 1.0.31: العرض يظهر لغير الموثّق (verify)، والحجز يبقى للموثّق برقم هاتف، ولا يظهر للمشرف ولا لمن نشر قبل البدء
  const srv31 = readFileSync(new URL('../supabase/functions/p2p/index.ts', import.meta.url), 'utf8');
  const pv = srv31.slice(srv.indexOf('async function promoView'), srv.indexOf('const BSC_RPC'));
  assert.ok(/ADMINS\.includes/.test(pv) && /postedBefore/.test(pv) && /verify: st/.test(pv), 'promoView يظهر لغير الموثّق');
  const el = srv31.slice(srv31.indexOf('async function promoEligible'), srv31.indexOf('async function tryClaimPromo'));
  assert.ok(/verify_status !== 'approved'/.test(el) && /!profile\.phone/.test(el), 'الحجز للموثّق فقط');
  const mig = readFileSync(new URL('../supabase/migrations/045_merchant_promo.sql', import.meta.url), 'utf8');
  assert.ok(/lock table merchant_promo in exclusive mode/.test(mig) && /phone text not null unique/.test(mig) && /maker_free/.test(mig));
});
