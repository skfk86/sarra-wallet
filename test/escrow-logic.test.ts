// منطق ربط الطلبات بعقد الضمان: المبالغ، ومطابقة الصفقة على السلسلة، وتوقيع البائع
import assert from 'node:assert/strict';
import { Wallet, verifyTypedData, keccak256, AbiCoder } from 'ethers';
import * as E from '../supabase/functions/_shared/escrow-logic.ts';

const seller = Wallet.createRandom(), buyer = Wallet.createRandom();
const o = { id: '7f1c0c1e-0000-4000-8000-000000000001', amount_usdt: '100', fee_usdt: '0.5', seller_payout: seller.address.toLowerCase(), buyer_payout: buyer.address, escrow_pay_window: E.payWindowFor(15) };
const t = E.dealTerms(o);

assert.equal(t.amount, 99500000000000000000n); assert.equal(t.fee, 500000000000000000n);
assert.equal(t.amount + t.fee, 100n * 10n ** 18n);
console.log('✓ المودَع = مبلغ الطلب بالضبط (18 خانة)، والمشتري يستلمه ناقص رسوم المنصة فقط');
// إعلان بيع: العمولة على البائع صاحب الإعلان، فيودع الكمية + العمولة والمشتري يستلم الكمية كاملة
{
  const ts = E.dealTerms({ ...o, fee_usdt: '0', seller_fee_usdt: '0.5' });
  assert.equal(ts.amount, 100n * 10n ** 18n); assert.equal(ts.fee, 500000000000000000n);
  assert.equal(ts.amount + ts.fee, 100500000000000000000n);
  assert.ok(ts.fee * 10000n <= (ts.amount + ts.fee) * 200n, 'تحت سقف العقد 2%');
}
console.log('✓ إعلان بيع: البائع يودع الكمية + عمولته، والمشتري يستلم الكمية كاملة');

assert.equal(t.dealId, keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [E.orderKey(o.id), seller.address])));
assert.notEqual(E.dealIdOf(o.id, buyer.address), t.dealId);
console.log('✓ معرّف الصفقة = نفس معادلة العقد (رقم الطلب + البائع)');

const ok = { seller: seller.address, buyer: buyer.address, amount: t.amount, fee: t.fee, openedAt: 1000, paidAt: 0, payWindow: 1500, state: E.STATE.Open };
assert.equal(E.payWindowFor(15), 1500); assert.equal(E.payWindowFor(0), 1500); assert.equal(E.payWindowFor(5000), 86400);
assert.ok(E.dealMatches(ok, t)); assert.ok(E.dealMatches({ ...ok, state: E.STATE.Paid }, t));
for (const bad of [{ amount: t.amount - 1n }, { fee: 0n }, { buyer: seller.address }, { seller: buyer.address }, { state: E.STATE.Released }, { state: E.STATE.None }, { payWindow: 600 }])
  assert.ok(!E.dealMatches({ ...ok, ...bad }, t), JSON.stringify(Object.keys(bad)));
assert.ok(!E.dealMatches(null, t));
console.log('✓ لا يُعتبر الطلب مموَّلاً إلا إن طابقت الصفقة على السلسلة المبلغ والرسوم والطرفين ومهلة الدفع');

// خطة كل إجراء على السلسلة
const P = (role: string, action: string, status: string, d: any, now: number) => E.planFor(role, action, status, d, now, '0xsig');
assert.deepEqual(P('seller', 'release', 'paid', ok, 0), { when: 'settle', fn: 'releaseBySig', sig: '0xsig', signer: 'seller' });
assert.deepEqual(P('buyer', 'mark_paid', 'funded', ok, 0), { when: 'pre', fn: 'markPaidBySig', sig: '0xsig', signer: 'buyer' });
assert.equal((P('buyer', 'cancel', 'funded', ok, 0) as any).fn, 'cancelBySig');
assert.equal(P('buyer', 'cancel', 'awaiting_deposit', null, 0).when, 'none');
assert.throws(() => P('seller', 'cancel', 'funded', ok, 2499), /PAY_WINDOW_OPEN/);
assert.equal((P('seller', 'cancel', 'funded', ok, 2500) as any).fn, 'refundExpired');
assert.throws(() => P('seller', 'cancel', 'funded', { ...ok, state: E.STATE.Paid, paidAt: 1100 }, 99999), /BUYER_MARKED_PAID/);
assert.equal((P('admin', 'admin_refund', 'funded', ok, 2500) as any).fn, 'refundExpired');
const pd = { ...ok, state: E.STATE.Paid, paidAt: 2000 };
assert.throws(() => P('admin', 'admin_release', 'disputed', pd, 2000 + 86399), /RESOLVE_TOO_EARLY/);
assert.deepEqual(P('admin', 'admin_release', 'disputed', pd, 2000 + 86400), { when: 'settle', fn: 'resolveBySig', sig: '0xsig', signer: 'arbiter', toBuyer: true });
assert.equal((P('admin', 'admin_refund', 'refund_failed', pd, 2000 + 86400) as any).toBuyer, false);
assert.throws(() => P('admin', 'admin_release', 'disputed', ok, 99999), /ESCROW_NOT_DISPUTED/);
assert.equal((P('admin', 'admin_refund', 'refund_failed', ok, 2500) as any).fn, 'refundExpired');
assert.equal((P('admin', 'admin_release', 'release_failed', { ...ok, state: E.STATE.Released }, 0) as any).fn, 'noop');
assert.equal(P('seller', 'dispute', 'paid', pd, 0).when, 'none');
console.log('✓ كل إجراء يعرف ما يلزمه على السلسلة: توقيع صاحبه، أو مهلة الدفع، أو حكم المشرف بعد 24 ساعة');

const C = '0x000000000000000000000000000000000000dEaD';
const sig = await seller.signTypedData(E.domain(97, C), E.RELEASE_TYPES, { dealId: t.dealId });
assert.equal(verifyTypedData(E.domain(97, C), E.RELEASE_TYPES, { dealId: t.dealId }, sig), seller.address);
assert.notEqual(verifyTypedData(E.domain(56, C), E.RELEASE_TYPES, { dealId: t.dealId }, sig), seller.address);
console.log('✓ توقيع التحرير مربوط بالشبكة والعقد والصفقة');

const cfg = { contract: C, testers: ['TA', 'TB'] };
assert.ok(E.useContract(cfg, 'BEP20', ['TA', 'TB']));
assert.ok(!E.useContract(cfg, 'BEP20', ['TA', 'TX']));
assert.ok(!E.useContract(cfg, 'TRC20', ['TA', 'TB']));
assert.ok(!E.useContract({ contract: '', testers: [] }, 'BEP20', ['TA', 'TB']));
assert.ok(E.useContract({ contract: C, testers: [] }, 'BEP20', ['X', 'Y']));
console.log('✓ العقد لا يُستخدم إلا إن أُعدّ، وعلى BEP20، وللمجرّبين فقط أثناء التجربة');

assert.ok(E.withinMaxDeal('10', 10n * 10n ** 18n));
assert.ok(!E.withinMaxDeal('10.05', 10n * 10n ** 18n), 'الكمية + عمولة البائع فوق السقف');
assert.ok(!E.withinMaxDeal('5', null), 'تعذّر قراءة السقف = لا عقد');
console.log('✓ لا يُستخدم العقد إلا إن كان الإيداع داخل سقف العقد');

// ===== تدقيق 2026-12-21: إصلاحات بدون عقد جديد =====
{
  const now = 1_800_000_000;
  const open = { seller: seller.address, buyer: buyer.address, amount: 1n, fee: 0n, openedAt: now - 3600, paidAt: 0, payWindow: 1500, state: E.STATE.Open };
  const paid = { ...open, state: E.STATE.Paid, paidAt: now - 90000 };
  const S = (role: string, action: string, status: string, d: any, st: E.Stored) => E.planFor(role, action, status, d, now, '0xnew', st);
  // (1) المشتري وقّع «دفعت» ولم يصل السلسلة: لا استرداد للبائع ولا للمشرف رغم انتهاء المهلة
  assert.throws(() => S('seller', 'cancel', 'funded', open, { paid: '0xpaid' }), /BUYER_MARKED_PAID/);
  assert.throws(() => S('admin', 'admin_refund', 'funded', open, { paid: '0xpaid' }), /BUYER_MARKED_PAID/);
  assert.throws(() => S('admin', 'admin_refund', 'refund_failed', open, { paid: '0xpaid' }), /BUYER_MARKED_PAID/);
  assert.equal((S('seller', 'cancel', 'funded', open, {}) as any).fn, 'refundExpired');
  // (2) تحرير/إلغاء فشل والصفقة لسه Open: المشرف يعيد الإرسال بتوقيع صاحب القرار المحفوظ، لا بحكم
  const r = S('admin', 'admin_release', 'release_failed', open, { release: '0xrel' }) as any;
  assert.equal(r.fn, 'releaseBySig'); assert.equal(r.sig, '0xrel'); assert.equal(r.signer, 'seller');
  const c = S('admin', 'admin_refund', 'refund_failed', open, { cancel: '0xcan' }) as any;
  assert.equal(c.fn, 'cancelBySig'); assert.equal(c.sig, '0xcan'); assert.equal(c.signer, 'buyer');
  assert.equal((S('admin', 'admin_release', 'release_failed', paid, { release: '0xrel' }) as any).fn, 'releaseBySig'); // بلا انتظار 24 ساعة: البائع نفسه حرّر
  assert.throws(() => S('admin', 'admin_release', 'release_failed', open, {}), /ESCROW_NOT_DISPUTED/); // بلا توقيع محفوظ: لا شيء يُرسل للمشتري
  assert.equal((S('admin', 'admin_release', 'disputed', paid, {}) as any).fn, 'resolveBySig');
  assert.equal((S('admin', 'admin_release', 'disputed', paid, {}) as any).sig, '0xnew');
  // (3) إيداع وصل للعقد بعد إلغاء الطلب: المشرف يرجعه للبائع بعد المهلة، وقبلها رسالة واضحة
  assert.equal((S('admin', 'admin_refund', 'cancelled', open, {}) as any).fn, 'refundExpired');
  assert.throws(() => S('admin', 'admin_refund', 'cancelled', { ...open, openedAt: now - 60 }, {}), /PAY_WINDOW_OPEN/);
  assert.throws(() => S('admin', 'admin_refund', 'cancelled', null, {}), /ESCROW_NOT_FUNDED/);
  assert.throws(() => S('admin', 'admin_refund', 'cancelled', { ...open, state: E.STATE.Released }, {}), /ESCROW_SETTLED/);
  // أعمدة حفظ التواقيع
  assert.equal(E.sigColumn('markPaidBySig'), 'escrow_paid_sig'); assert.equal(E.sigColumn('releaseBySig'), 'escrow_release_sig');
  assert.equal(E.sigColumn('cancelBySig'), 'escrow_cancel_sig'); assert.equal(E.sigColumn('resolveBySig'), null); assert.equal(E.sigColumn('refundExpired'), null);
  assert.deepEqual(E.storedOf({ escrow_paid_sig: '0x1' }), { paid: '0x1', release: null, cancel: null });
}
console.log('✓ «دفعت» الموقّع يمنع الاسترداد، والتحرير/الإلغاء الفاشل يُعاد بالتوقيع المحفوظ، والإيداع بعد الإلغاء يرجع للبائع');
{
  // مهلة الدفع: من وقت السلسلة لا من وقت معرفتنا بالإيداع
  const nowMs = 1_800_000_000_000, nowS = nowMs / 1000;
  assert.equal(E.payDeadlineMs(nowMs, 15, null), nowMs + 15 * 60000);
  const fresh = { openedAt: nowS - 30, payWindow: E.payWindowFor(15) }; // عرفنا بعد 30 ثانية: مهلتنا كاملة
  assert.equal(E.payDeadlineMs(nowMs, 15, fresh), (fresh.openedAt + fresh.payWindow - 600) * 1000); // = 14.5 دقيقة: الهامش محفوظ
  assert.ok(nowMs + 15 * 60000 - E.payDeadlineMs(nowMs, 15, fresh) === 30000);
  const late = { openedAt: nowS - 12 * 60, payWindow: E.payWindowFor(15) }; // عرفنا بعد 12 دقيقة: المهلة تنتهي قبل مهلة العقد بـ10 دقائق
  assert.equal(E.payDeadlineMs(nowMs, 15, late), (late.openedAt + late.payWindow - 600) * 1000);
  assert.ok(E.payDeadlineMs(nowMs, 15, late) < nowMs + 15 * 60000);
}
console.log('✓ مهلة الدفع في التطبيق لا تتجاوز مهلة العقد على السلسلة ناقص 10 دقائق');
{
  const now = 1_800_000_000_000, D = 86400000;
  assert.equal(E.autoRestrictUntil(0, now, null), null);
  assert.equal(Date.parse(E.autoRestrictUntil(1, now, null)!), now + 7 * D);
  assert.equal(Date.parse(E.autoRestrictUntil(2, now, null)!), now + 30 * D);
  assert.equal(Date.parse(E.autoRestrictUntil(5, now, null)!), now + 365 * D);
  const longer = new Date(now + 400 * D).toISOString();
  assert.equal(E.autoRestrictUntil(1, now, longer), longer); // لا يقصّر تقييداً أطول وضعه المشرف
}
console.log('✓ خسارة نزاع = تقييد تلقائي 7 أيام ثم 30 ثم سنة');
{
  const Z = '0x0000000000000000000000000000000000000000';
  const base: E.AdminSnap = { owner: '0x6645EBD5213c6BB31820a27322109C8ad9fC5336', pendingOwner: '0x5a0C319319B5e82124bf0AC20697c1f5450f512b', arbiter: '0x5a0C319319B5e82124bf0AC20697c1f5450f512b',
    pendingArbiter: Z, pendingArbiterAt: '0', feeRecipient: '0x5a0C319319B5e82124bf0AC20697c1f5450f512b', maxDeal: '10000000000000000000', paused: false };
  assert.equal(E.adminAlerts(base, { ...base }).length, 0);
  assert.equal(E.adminAlerts(base, { ...base, owner: base.owner.toLowerCase() }).length, 0); // حالة الأحرف ليست تغييراً
  const a = E.adminAlerts(base, { ...base, pendingArbiter: '0x' + '9'.repeat(40), pendingArbiterAt: '1800000000' });
  assert.equal(a.length, 1); assert.match(a[0], /مشرف جديد/);
  assert.match(E.adminAlerts(base, { ...base, feeRecipient: '0x' + '8'.repeat(40) })[0], /عنوان رسوم/);
  assert.match(E.adminAlerts(base, { ...base, paused: true })[0], /اتوقف/);
  assert.match(E.adminAlerts(base, { ...base, owner: base.pendingOwner, pendingOwner: Z })[0], /انتقلت ملكية/);
  // أول تشغيل: لا تنبيه إلا لو في اقتراح مشرف أو ملكية معلّق
  assert.equal(E.adminAlerts(null, { ...base, pendingOwner: Z }).length, 0);
  assert.equal(E.adminAlerts(null, { ...base, pendingOwner: Z, pendingArbiter: '0x' + '9'.repeat(40), pendingArbiterAt: '1' }).length, 1);
  assert.match(E.adminAlerts(null, base)[0], /عرض ملكية/);
}
console.log('✓ مراقب العقد ينبّه على أي تغيير في المالك أو المشرف أو الرسوم أو الإيقاف');
