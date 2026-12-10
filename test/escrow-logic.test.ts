// منطق ربط الطلبات بعقد الضمان: المبالغ، ومطابقة الصفقة على السلسلة، وتوقيع البائع
import assert from 'node:assert/strict';
import { Wallet, verifyTypedData, keccak256, AbiCoder } from 'ethers';
import * as E from '../supabase/functions/_shared/escrow-logic.ts';

const seller = Wallet.createRandom(), buyer = Wallet.createRandom();
const o = { id: '7f1c0c1e-0000-4000-8000-000000000001', amount_usdt: '100', fee_usdt: '0.5', seller_payout: seller.address.toLowerCase(), buyer_payout: buyer.address };
const t = E.dealTerms(o);

assert.equal(t.amount, 99500000000000000000n); assert.equal(t.fee, 500000000000000000n);
assert.equal(t.amount + t.fee, 100n * 10n ** 18n);
console.log('✓ المودَع = مبلغ الطلب بالضبط (18 خانة)، والمشتري يستلمه ناقص رسوم المنصة فقط');

assert.equal(t.dealId, keccak256(AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [E.orderKey(o.id), seller.address])));
assert.notEqual(E.dealIdOf(o.id, buyer.address), t.dealId);
console.log('✓ معرّف الصفقة = نفس معادلة العقد (رقم الطلب + البائع)');

const ok = { seller: seller.address, buyer: buyer.address, amount: t.amount, fee: t.fee, state: E.STATE.Open };
assert.ok(E.dealMatches(ok, t)); assert.ok(E.dealMatches({ ...ok, state: E.STATE.Disputed }, t));
for (const bad of [{ amount: t.amount - 1n }, { fee: 0n }, { buyer: seller.address }, { seller: buyer.address }, { state: E.STATE.Released }, { state: E.STATE.None }])
  assert.ok(!E.dealMatches({ ...ok, ...bad }, t), JSON.stringify(Object.keys(bad)));
assert.ok(!E.dealMatches(null, t));
console.log('✓ لا يُعتبر الطلب مموَّلاً إلا إن طابقت الصفقة على السلسلة المبلغ والرسوم والطرفين');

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
