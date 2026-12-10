// اختبارات عقد الضمان على سلسلة محلية (ganache) — كل مسار للمال، وكل محاولة غير مسموحة
import test from 'node:test'; import assert from 'node:assert/strict';
import ganache from 'ganache'; import { ethers } from 'ethers'; import fs from 'fs';
const art = (n) => JSON.parse(fs.readFileSync(new URL('../build/' + n + '.json', import.meta.url)));
const U = (n) => ethers.parseUnits(String(n), 18);
const DAY = 86400;

// مفاتيح اختبار عشوائية تُولَّد في كل تشغيل (لا مفاتيح حقيقية)
const KEYS = Array.from({ length: 7 }, () => ethers.Wallet.createRandom().privateKey);
const g = ganache.provider({ logging: { quiet: true }, chain: { chainId: 56, vmErrorsOnRPCResponse: true }, wallet: { accounts: KEYS.map((secretKey) => ({ secretKey, balance: '0x' + (10n ** 21n).toString(16) })) } });
const provider = new ethers.BrowserProvider(g, 56, { cacheTimeout: -1, staticNetwork: true }); provider.pollingInterval = 20;
let owner, arbiter, feeTo, seller, buyer, stranger, relayer, usdt, esc, n = 0;

const deploy = async (name, signer, ...args) => { const a = art(name); const c = await new ethers.ContractFactory(a.abi, a.bytecode, signer).deploy(...args); await c.waitForDeployment(); return c; };
const bal = async (a) => usdt.balanceOf(await a.getAddress());
// اسم الخطأ المخصص من العقد (ganache يضع بياناته في info.error.data.result)
const revName = (e) => e.revert?.name || (() => { const d = e.info?.error?.data?.result; try { return d && esc.interface.parseError(d)?.name; } catch { return undefined; } })();
const rev = (p, name) => assert.rejects(p, (e) => { assert.equal(revName(e), name); return true; });
const time = async (s) => { await g.request({ method: 'evm_increaseTime', params: [s] }); await g.request({ method: 'evm_mine', params: [] }); };

// يفتح صفقة 100 USDT برسوم 0.5 ويعيد معرّفها
async function openDeal(amount = U(100), fee = U('0.5')) {
  const orderId = ethers.id('order-' + (++n));
  await (await usdt.connect(seller).approve(await esc.getAddress(), amount + fee)).wait();
  await (await esc.connect(seller).open(orderId, buyer.address, amount, fee)).wait();
  return esc.dealIdOf(orderId, seller.address);
}
const sign = (who, kind, id) => who.signTypedData(
  { name: 'SarraEscrow', version: '1', chainId: 56, verifyingContract: esc.target },
  { [kind]: [{ name: 'dealId', type: 'bytes32' }] }, { dealId: id });

test.before(async () => {
  [owner, arbiter, feeTo, seller, buyer, stranger, relayer] = KEYS.map((k) => new ethers.Wallet(k, provider));
  usdt = await deploy('MockUSDT', owner);
  esc = await deploy('SarraEscrow', owner, await usdt.getAddress(), arbiter.address, feeTo.address);
  await (await usdt.mint(seller.address, U(10000))).wait();
});

test('الفتح يسحب المبلغ + الرسوم من البائع إلى العقد', async () => {
  const s0 = await bal(seller); const id = await openDeal();
  assert.equal(s0 - (await bal(seller)), U('100.5')); assert.equal(await bal(esc), U('100.5'));
  const d = await esc.deals(id); assert.equal(d.state, 1n); assert.equal(d.buyer, buyer.address);
});

test('تحرير البائع: المشتري يأخذ المبلغ كاملاً والرسوم فقط للمنصة', async () => {
  const id = await openDeal(); const b0 = await bal(buyer), f0 = await bal(feeTo);
  await (await esc.connect(seller).release(id)).wait();
  assert.equal((await bal(buyer)) - b0, U(100)); assert.equal((await bal(feeTo)) - f0, U('0.5'));
  await rev(esc.connect(seller).release(id), 'BadState'); // لا تحرير مرتين
});

test('تحرير بتوقيع البائع (الغاز علينا): يعمل، وتوقيع غيره مرفوض', async () => {
  const id = await openDeal(); const b0 = await bal(buyer);
  await rev(esc.connect(relayer).releaseBySig(id, await sign(buyer, 'Release', id)), 'NotAllowed');
  await rev(esc.connect(relayer).releaseBySig(id, await sign(seller, 'Cancel', id)), 'NotAllowed'); // نوع آخر
  await (await esc.connect(relayer).releaseBySig(id, await sign(seller, 'Release', id))).wait();
  assert.equal((await bal(buyer)) - b0, U(100));
});

test('توقيع صفقة لا يصلح لصفقة أخرى', async () => {
  const a = await openDeal(), b = await openDeal();
  await rev(esc.connect(relayer).releaseBySig(b, await sign(seller, 'Release', a)), 'NotAllowed');
});

test('إلغاء المشتري (مباشر أو بتوقيعه): كل المبلغ والرسوم ترجع للبائع', async () => {
  for (const viaSig of [false, true]) {
    const id = await openDeal(); const s0 = await bal(seller);
    if (viaSig) await (await esc.connect(relayer).cancelBySig(id, await sign(buyer, 'Cancel', id))).wait();
    else await (await esc.connect(buyer).cancel(id)).wait();
    assert.equal((await bal(seller)) - s0, U('100.5'));
  }
});

test('لا أحد غير الأطراف يحرّك المال: المالك والمشرف والغريب', async () => {
  const id = await openDeal();
  for (const w of [owner, arbiter, stranger]) {
    await rev(esc.connect(w).release(id), 'NotAllowed');
    await rev(esc.connect(w).cancel(id), 'NotAllowed');
    await rev(esc.connect(w).sellerEscape(id), 'NotAllowed');
  }
  await rev(esc.connect(buyer).release(id), 'NotAllowed'); // المشتري لا يحرّر لنفسه
  await rev(esc.connect(seller).cancel(id), 'NotAllowed'); // البائع لا يسترد بعد الفتح
  await rev(esc.connect(arbiter).resolve(id, true), 'BadState'); // المشرف لا يحسم بلا نزاع
});

test('النزاع: المشرف يحسم لأحد الطرفين فقط، ولا يحسم مرتين', async () => {
  const a = await openDeal(); await (await esc.connect(buyer).dispute(a)).wait();
  await rev(esc.connect(stranger).resolve(a, true), 'NotAllowed');
  await rev(esc.connect(owner).resolve(a, true), 'NotAllowed');
  const b0 = await bal(buyer); await (await esc.connect(arbiter).resolve(a, true)).wait();
  assert.equal((await bal(buyer)) - b0, U(100));
  await rev(esc.connect(arbiter).resolve(a, false), 'BadState');

  const b = await openDeal(); await (await esc.connect(arbiter).dispute(b)).wait();
  const s0 = await bal(seller); await (await esc.connect(arbiter).resolve(b, false)).wait();
  assert.equal((await bal(seller)) - s0, U('100.5'));
  await rev(esc.connect(stranger).dispute(await openDeal()), 'NotAllowed');
});

test('البائع يستطيع التحرير حتى أثناء النزاع (اعترف بالاستلام)', async () => {
  const id = await openDeal(); await (await esc.connect(buyer).dispute(id)).wait();
  await (await esc.connect(seller).release(id)).wait(); assert.equal((await esc.deals(id)).state, 3n);
});

test('مخرج الأمان: بعد 30 يوماً بلا نزاع يسترد البائع بنفسه، والنزاع يمنعه', async () => {
  const a = await openDeal(), b = await openDeal(); await (await esc.connect(buyer).dispute(b)).wait();
  await rev(esc.connect(seller).sellerEscape(a), 'BadState');
  await time(30 * DAY + 1);
  const s0 = await bal(seller); await (await esc.connect(seller).sellerEscape(a)).wait();
  assert.equal((await bal(seller)) - s0, U('100.5'));
  await rev(esc.connect(seller).sellerEscape(b), 'BadState');
});

test('قيود الفتح: سقف الرسوم 1%، لا صفر، لا شراء من نفسك، ولا تكرار رقم الطلب', async () => {
  await (await usdt.connect(seller).approve(esc.target, U(1000))).wait();
  await rev(esc.connect(seller).open(ethers.id('x'), buyer.address, U(100), U('1.01')), 'BadInput');
  await rev(esc.connect(seller).open(ethers.id('x'), buyer.address, 0, 0), 'BadInput');
  await rev(esc.connect(seller).open(ethers.id('x'), seller.address, U(10), 0), 'BadInput');
  await rev(esc.connect(seller).open(ethers.id('x'), ethers.ZeroAddress, U(10), 0), 'BadInput');
  await (await esc.connect(seller).open(ethers.id('dup'), buyer.address, U(10), U('0.1'))).wait();
  await rev(esc.connect(seller).open(ethers.id('dup'), buyer.address, U(10), 0), 'BadState');
  // نفس رقم الطلب من شخص آخر = صفقة مختلفة: لا يستطيع أحد حجز رقم طلبك
  await (await usdt.mint(stranger.address, U(10))).wait(); await (await usdt.connect(stranger).approve(esc.target, U(10))).wait();
  await (await esc.connect(stranger).open(ethers.id('dup'), buyer.address, U(10), 0)).wait();
  assert.notEqual(await esc.dealIdOf(ethers.id('dup'), seller.address), await esc.dealIdOf(ethers.id('dup'), stranger.address));
});

test('الإدارة: الإيقاف يمنع الجديد فقط، والصلاحيات للمالك وحده، ونقل الملكية بخطوتين', async () => {
  const id = await openDeal();
  await rev(esc.connect(stranger).setPaused(true), 'NotAllowed');
  await rev(esc.connect(arbiter).setArbiter(stranger.address), 'NotAllowed');
  await (await esc.setPaused(true)).wait();
  await rev(openDeal(), 'NotAllowed');
  await (await esc.connect(seller).release(id)).wait(); // القائمة تكمل
  await (await esc.setPaused(false)).wait();
  await (await esc.transferOwnership(stranger.address)).wait();
  assert.equal(await esc.owner(), owner.address);
  await rev(esc.connect(relayer).acceptOwnership(), 'NotAllowed');
  await (await esc.connect(stranger).acceptOwnership()).wait(); assert.equal(await esc.owner(), stranger.address);
  await (await esc.connect(stranger).transferOwnership(owner.address)).wait(); await (await esc.acceptOwnership()).wait();
});

test('محاسبة: رصيد العقد = مجموع الصفقات المفتوحة بالضبط، لا شيء عالق ولا ناقص', async () => {
  const before = await bal(esc); const ids = [await openDeal(U(7), U('0.035')), await openDeal(U(3), 0n)];
  assert.equal((await bal(esc)) - before, U('10.035'));
  await (await esc.connect(seller).release(ids[0])).wait(); await (await esc.connect(buyer).cancel(ids[1])).wait();
  assert.equal(await bal(esc), before);
});

test.after(async () => { await g.disconnect(); });
