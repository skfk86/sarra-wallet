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
