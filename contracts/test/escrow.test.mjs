// اختبارات عقد الضمان على سلسلة محلية (ganache): كل مسار للمال، وكل محاولة غير مسموحة، وكل مهلة
import test from 'node:test'; import assert from 'node:assert/strict';
import ganache from 'ganache'; import { ethers } from 'ethers'; import fs from 'fs';
const art = (n) => JSON.parse(fs.readFileSync(new URL('../build/' + n + '.json', import.meta.url)));
const U = (n) => ethers.parseUnits(String(n), 18);
const HOUR = 3600, DAY = 86400, WIN = 30 * 60;

// مفاتيح اختبار عشوائية تُولَّد في كل تشغيل (لا مفاتيح حقيقية)
const KEYS = Array.from({ length: 8 }, () => ethers.Wallet.createRandom().privateKey);
const g = ganache.provider({ logging: { quiet: true }, chain: { chainId: 56, vmErrorsOnRPCResponse: true }, wallet: { accounts: KEYS.map((secretKey) => ({ secretKey, balance: '0x' + (10n ** 21n).toString(16) })) } });
const provider = new ethers.BrowserProvider(g, 56, { cacheTimeout: -1, staticNetwork: true }); provider.pollingInterval = 20;
let owner, arbiter, feeTo, seller, buyer, stranger, relayer, arbiter2, usdt, esc, n = 0;

const deploy = async (name, signer, ...args) => { const a = art(name); const c = await new ethers.ContractFactory(a.abi, a.bytecode, signer).deploy(...args); await c.waitForDeployment(); return c; };
const bal = async (a) => usdt.balanceOf(await a.getAddress());
const revName = (e) => e.revert?.name || (() => { const d = e.info?.error?.data?.result; try { return d && esc.interface.parseError(d)?.name; } catch { return undefined; } })();
const rev = (p, name) => assert.rejects(p, (e) => { assert.equal(revName(e), name); return true; });
const time = async (s) => { await g.request({ method: 'evm_increaseTime', params: [s] }); await g.request({ method: 'evm_mine', params: [] }); };
const dom = () => ({ name: 'SarraEscrow', version: '2', chainId: 56, verifyingContract: esc.target });
const sign = (who, kind, id) => who.signTypedData(dom(), { [kind]: [{ name: 'dealId', type: 'bytes32' }] }, { dealId: id });
const signResolve = (who, id, toBuyer) => who.signTypedData(dom(), { Resolve: [{ name: 'dealId', type: 'bytes32' }, { name: 'toBuyer', type: 'bool' }] }, { dealId: id, toBuyer });

async function openDeal(amount = U(100), fee = U('0.5'), win = WIN) {
  const orderId = ethers.id('order-' + (++n));
  await (await usdt.connect(seller).approve(esc.target, amount + fee)).wait();
  await (await esc.connect(seller).open(orderId, buyer.address, amount, fee, win)).wait();
  return esc.dealIdOf(orderId, seller.address);
}
const paid = async (id) => (await esc.connect(relayer).markPaidBySig(id, await sign(buyer, 'Paid', id))).wait();

test.before(async () => {
  [owner, arbiter, feeTo, seller, buyer, stranger, relayer, arbiter2] = KEYS.map((k) => new ethers.Wallet(k, provider));
  usdt = await deploy('MockUSDT', owner);
  esc = await deploy('SarraEscrow', owner, usdt.target, arbiter.address, feeTo.address, U(1000));
  await (await usdt.mint(seller.address, U(100000))).wait();
});

test('الفتح يسحب المبلغ + الرسوم من البائع إلى العقد', async () => {
  const s0 = await bal(seller); const id = await openDeal();
  assert.equal(s0 - (await bal(seller)), U('100.5')); assert.equal(await bal(esc), U('100.5'));
  const d = await esc.deals(id); assert.equal(d.state, 1n); assert.equal(d.buyer, buyer.address); assert.equal(d.payWindow, BigInt(WIN));
});

test('تحرير البائع (مباشر أو بتوقيعه): المشتري يأخذ المبلغ والرسوم فقط للمنصة، ومرة واحدة', async () => {
  for (const viaSig of [false, true]) {
    const id = await openDeal(); const b0 = await bal(buyer), f0 = await bal(feeTo);
    if (viaSig) {
      await rev(esc.connect(relayer).releaseBySig(id, await sign(buyer, 'Release', id)), 'NotAllowed');
      await rev(esc.connect(relayer).releaseBySig(id, await sign(seller, 'Cancel', id)), 'NotAllowed');
      await (await esc.connect(relayer).releaseBySig(id, await sign(seller, 'Release', id))).wait();
    } else await (await esc.connect(seller).release(id)).wait();
    assert.equal((await bal(buyer)) - b0, U(100)); assert.equal((await bal(feeTo)) - f0, U('0.5'));
    await rev(esc.connect(seller).release(id), 'BadState');
  }
});

test('توقيع صفقة لا يصلح لصفقة أخرى', async () => {
  const a = await openDeal(), b = await openDeal();
  await rev(esc.connect(relayer).releaseBySig(b, await sign(seller, 'Release', a)), 'NotAllowed');
  await rev(esc.connect(relayer).markPaidBySig(b, await sign(buyer, 'Paid', a)), 'NotAllowed');
});

test('إلغاء المشتري (مباشر أو بتوقيعه): كل المبلغ يعود للبائع', async () => {
  for (const viaSig of [false, true]) {
    const id = await openDeal(); const s0 = await bal(seller);
    if (viaSig) await (await esc.connect(relayer).cancelBySig(id, await sign(buyer, 'Cancel', id))).wait();
    else await (await esc.connect(buyer).cancel(id)).wait();
    assert.equal((await bal(seller)) - s0, U('100.5'));
  }
});

test('انتهاء مهلة الدفع بلا «دفعت»: أي أحد يعيد المبلغ للبائع، وقبل المهلة مرفوض', async () => {
  const id = await openDeal();
  await rev(esc.connect(relayer).refundExpired(id), 'TooEarly');
  await time(WIN + 1);
  const s0 = await bal(seller); await (await esc.connect(relayer).refundExpired(id)).wait();
  assert.equal((await bal(seller)) - s0, U('100.5'));
});

test('M-01: بعد «دفعت» لا يستطيع أحد استرداد المبلغ للبائع تلقائياً، والبائع ما زال يستطيع التحرير', async () => {
  const id = await openDeal(); await paid(id);
  await rev(esc.connect(buyer).markPaid(id), 'BadState');
  await time(WIN + DAY);
  await rev(esc.connect(seller).refundExpired(id), 'BadState');
  await (await esc.connect(seller).release(id)).wait(); assert.equal((await esc.deals(id)).state, 3n);
  // المشتري وحده يستطيع التراجع بعد «دفعت» (يعيد المبلغ للبائع بإرادته)
  const id2 = await openDeal(); await paid(id2); const s0 = await bal(seller);
  await (await esc.connect(buyer).cancel(id2)).wait(); assert.equal((await bal(seller)) - s0, U('100.5'));
});

test('H-01: لا أحد غير الأطراف يحرّك المال، والخادم (المُمرِّر) والمالك بلا أي صلاحية', async () => {
  const id = await openDeal(); await paid(id); await time(DAY + 1);
  for (const w of [owner, relayer, stranger]) {
    await rev(esc.connect(w).release(id), 'NotAllowed');
    await rev(esc.connect(w).cancel(id), 'NotAllowed');
    await rev(esc.connect(w).resolveBySig(id, true, await signResolve(w, id, true)), 'NotAllowed');
  }
  await rev(esc.connect(buyer).release(id), 'NotAllowed');
  await rev(esc.connect(seller).cancel(id), 'NotAllowed');
  // حكم المشرف لا يُعاد استخدامه بالاتجاه المعاكس
  await rev(esc.connect(relayer).resolveBySig(id, false, await signResolve(arbiter, id, true)), 'NotAllowed');
});

test('H-01: حكم المشرف فقط بعد «دفعت» وبعد 24 ساعة', async () => {
  const a = await openDeal();
  await rev(esc.connect(relayer).resolveBySig(a, true, await signResolve(arbiter, a, true)), 'BadState'); // صفقة لم يُعلن دفعها
  await paid(a);
  await rev(esc.connect(relayer).resolveBySig(a, true, await signResolve(arbiter, a, true)), 'TooEarly');
  await time(DAY - 60);
  await rev(esc.connect(relayer).resolveBySig(a, true, await signResolve(arbiter, a, true)), 'TooEarly');
  await time(120);
  const b0 = await bal(buyer); await (await esc.connect(relayer).resolveBySig(a, true, await signResolve(arbiter, a, true))).wait();
  assert.equal((await bal(buyer)) - b0, U(100));
  const b = await openDeal(); await paid(b); await time(DAY + 1);
  const s0 = await bal(seller); await (await esc.connect(relayer).resolveBySig(b, false, await signResolve(arbiter, b, false))).wait();
  assert.equal((await bal(seller)) - s0, U('100.5'));
});

test('M-02: نزاع بلا حكم 90 يوماً يعود للبائع، وقبلها مرفوض', async () => {
  const id = await openDeal(); await paid(id);
  await time(89 * DAY); await rev(esc.connect(stranger).refundAbandoned(id), 'TooEarly');
  await time(DAY + 1);
  const s0 = await bal(seller); await (await esc.connect(stranger).refundAbandoned(id)).wait();
  assert.equal((await bal(seller)) - s0, U('100.5'));
  await rev(esc.connect(stranger).refundAbandoned(await openDeal()), 'BadState'); // صفقة مفتوحة بلا «دفعت»
});

test('قيود الفتح: الرسوم ≤2% من المبلغ الكامل، السقف، مهلة الدفع، الأطراف، وعدم تكرار رقم الطلب', async () => {
  await (await usdt.connect(seller).approve(esc.target, U(5000))).wait();
  const o = (amt, fee, win = WIN, b = buyer.address, id = 'x') => esc.connect(seller).open(ethers.id(id), b, amt, fee, win);
  await rev(o(U(98), U('2.01')), 'BadInput');            // أكثر من 2% من المبلغ الكامل
  await (await o(U(98), U(2), WIN, buyer.address, 'cap2')).wait(); // 2% بالضبط من 100 مقبولة
  assert.equal(await esc.MAX_FEE_BPS(), 200n);
  await rev(o(U(999), U(2)), 'BadInput');                 // فوق السقف 1000
  await rev(o(U(10), 0n, 9 * 60), 'BadInput');            // مهلة أقل من 10 دقائق
  await rev(o(U(10), 0n, DAY + 1), 'BadInput');           // أكثر من يوم
  await rev(o(0n, 0n), 'BadInput');
  await rev(o(U(10), 0n, WIN, seller.address), 'BadInput');
  await rev(o(U(10), 0n, WIN, ethers.ZeroAddress), 'BadInput');
  await (await o(U(10), U('0.1'), WIN, buyer.address, 'dup')).wait();
  await rev(o(U(10), 0n, WIN, buyer.address, 'dup'), 'BadState');
  assert.notEqual(await esc.dealIdOf(ethers.id('dup'), seller.address), await esc.dealIdOf(ethers.id('dup'), stranger.address));
});

test('L-02: عملة تقتطع رسوماً عند التحويل تُرفض عند الفتح', async () => {
  const fot = await deploy('FeeOnTransferToken', owner);
  const e2 = await deploy('SarraEscrow', owner, fot.target, arbiter.address, feeTo.address, U(1000));
  await (await fot.mint(seller.address, U(100))).wait(); await (await fot.connect(seller).approve(e2.target, U(100))).wait();
  await assert.rejects(e2.connect(seller).open(ethers.id('f'), buyer.address, U(50), 0n, WIN), (e) => { assert.equal(e.revert?.name || e2.interface.parseError(e.info.error.data.result).name, 'TransferFailed'); return true; });
});

test('تغيير المشرف: يُعلن ثم يُنفّذ بعد يومين، والقديم يفقد صلاحيته', async () => {
  await rev(esc.connect(stranger).proposeArbiter(arbiter2.address), 'NotAllowed');
  await (await esc.proposeArbiter(arbiter2.address)).wait();
  await rev(esc.applyArbiter(), 'TooEarly');
  await time(2 * DAY + 1); await (await esc.applyArbiter()).wait();
  assert.equal(await esc.arbiter(), arbiter2.address);
  const id = await openDeal(); await paid(id); await time(DAY + 1);
  await rev(esc.connect(relayer).resolveBySig(id, true, await signResolve(arbiter, id, true)), 'NotAllowed');
  await (await esc.connect(relayer).resolveBySig(id, true, await signResolve(arbiter2, id, true))).wait();
});

test('الإدارة: الإيقاف يمنع الجديد فقط، والصلاحيات للمالك وحده، ونقل الملكية بخطوتين', async () => {
  const id = await openDeal();
  await rev(esc.connect(stranger).setPaused(true), 'NotAllowed');
  await rev(esc.connect(stranger).setMaxDeal(1n), 'NotAllowed');
  await (await esc.setPaused(true)).wait(); await rev(openDeal(), 'NotAllowed');
  await (await esc.connect(seller).release(id)).wait();
  await (await esc.setPaused(false)).wait();
  await (await esc.transferOwnership(stranger.address)).wait(); assert.equal(await esc.owner(), owner.address);
  await rev(esc.connect(relayer).acceptOwnership(), 'NotAllowed');
  await (await esc.connect(stranger).acceptOwnership()).wait(); assert.equal(await esc.owner(), stranger.address);
  await (await esc.connect(stranger).transferOwnership(owner.address)).wait(); await (await esc.acceptOwnership()).wait();
});

test('محاسبة: رصيد العقد = مجموع الصفقات المفتوحة بالضبط', async () => {
  const before = await bal(esc); const ids = [await openDeal(U(7), U('0.035')), await openDeal(U(3), 0n)];
  assert.equal((await bal(esc)) - before, U('10.035'));
  await (await esc.connect(seller).release(ids[0])).wait(); await (await esc.connect(buyer).cancel(ids[1])).wait();
  assert.equal(await bal(esc), before);
});

test.after(async () => { await g.disconnect(); });
