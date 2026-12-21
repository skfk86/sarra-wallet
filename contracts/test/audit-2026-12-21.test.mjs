// اختبارات تدقيق 2026-12-21: كل اختبار يثبت سلوكاً موجوداً في العقد المنشور (ليس إصلاحاً).
// النجاح هنا = السلوك الموصوف في التقرير حقيقي. التقرير: /mnt/project-files/sarra-escrow/audit-2026-12-21.md
import test from 'node:test'; import assert from 'node:assert/strict';
import ganache from 'ganache'; import { ethers } from 'ethers'; import fs from 'fs';
const art = (n) => JSON.parse(fs.readFileSync(new URL('../build/' + n + '.json', import.meta.url)));
const U = (n) => ethers.parseUnits(String(n), 18);
const DAY = 86400, WIN = 30 * 60;
const KEYS = Array.from({ length: 8 }, () => ethers.Wallet.createRandom().privateKey);
const g = ganache.provider({ logging: { quiet: true }, chain: { chainId: 56, vmErrorsOnRPCResponse: true }, wallet: { accounts: KEYS.map((secretKey) => ({ secretKey, balance: '0x' + (10n ** 21n).toString(16) })) } });
const provider = new ethers.BrowserProvider(g, 56, { cacheTimeout: -1, staticNetwork: true }); provider.pollingInterval = 20;
let owner, arbiter, feeTo, seller, buyer, stranger, relayer, attacker, usdt, esc, n = 0;
const deploy = async (name, signer, ...args) => { const a = art(name); const c = await new ethers.ContractFactory(a.abi, a.bytecode, signer).deploy(...args); await c.waitForDeployment(); return c; };
const bal = async (a) => usdt.balanceOf(typeof a === 'string' ? a : await a.getAddress());
const revName = (e) => e.revert?.name || (() => { const d = e.info?.error?.data?.result; try { return d && esc.interface.parseError(d)?.name; } catch { return undefined; } })();
const rev = (p, name) => assert.rejects(p, (e) => { assert.equal(revName(e), name); return true; });
const time = async (s) => { await g.request({ method: 'evm_increaseTime', params: [s] }); await g.request({ method: 'evm_mine', params: [] }); };
const dom = () => ({ name: 'SarraEscrow', version: '2', chainId: 56, verifyingContract: esc.target });
const sign = (who, kind, id) => who.signTypedData(dom(), { [kind]: [{ name: 'dealId', type: 'bytes32' }] }, { dealId: id });
const signResolve = (who, id, toBuyer) => who.signTypedData(dom(), { Resolve: [{ name: 'dealId', type: 'bytes32' }, { name: 'toBuyer', type: 'bool' }] }, { dealId: id, toBuyer });
async function openDeal(b = buyer, amount = U(10), fee = U('0.05')) {
  const orderId = ethers.id('audit-' + (++n));
  await (await usdt.connect(seller).approve(esc.target, amount + fee)).wait();
  await (await esc.connect(seller).open(orderId, b.address, amount, fee, WIN)).wait();
  return esc.dealIdOf(orderId, seller.address);
}
test.before(async () => {
  [owner, arbiter, feeTo, seller, buyer, stranger, relayer, attacker] = KEYS.map((k) => new ethers.Wallet(k, provider));
  usdt = await deploy('MockUSDT', owner);
  esc = await deploy('SarraEscrow', owner, usdt.target, arbiter.address, feeTo.address, U(1000));
  await (await usdt.mint(seller.address, U(100000))).wait();
});

test('F1 (عالية تشغيلياً): لو «دفعت» ما وصل السلسلة قبل نهاية المهلة، أي زول يرجّع المبلغ للبائع والمشتري يخسر', async () => {
  const id = await openDeal();
  const paidSig = await sign(buyer, 'Paid', id); // المشتري وقّع «دفعت» لكن المُمرِّر كان واقف (ما فيه BNB / الشبكة طاشة)
  await time(WIN + 1);
  const s0 = await bal(seller);
  await (await esc.connect(stranger).refundExpired(id)).wait(); // أي محفظة، ما محتاجة توقيع
  assert.equal((await bal(seller)) - s0, U('10.05'));
  await rev(esc.connect(relayer).markPaidBySig(id, paidSig), 'BadState'); // «دفعت» المتأخر ما بنفع
});

test('F1ب: «دفعت» بعد المهلة لسه بنفع لو ما زول سبق ورجّع: يعني سباق', async () => {
  const id = await openDeal();
  await time(WIN + 1);
  await (await esc.connect(relayer).markPaidBySig(id, await sign(buyer, 'Paid', id))).wait();
  await rev(esc.connect(stranger).refundExpired(id), 'BadState');
});

test('F2 (متوسطة): مشترٍ يضغط «دفعت» بدون ما يدفع يحبس قروش البائع 24 ساعة على الأقل (وحتى 90 يوم لو المشرف غاب)', async () => {
  const id = await openDeal();
  await (await esc.connect(relayer).markPaidBySig(id, await sign(buyer, 'Paid', id))).wait();
  await time(WIN + 1);
  await rev(esc.connect(stranger).refundExpired(id), 'BadState');
  await rev(esc.connect(relayer).resolveBySig(id, false, await signResolve(arbiter, id, false)), 'TooEarly');
  await time(DAY);
  await (await esc.connect(relayer).resolveBySig(id, false, await signResolve(arbiter, id, false))).wait();
});

test('F3 (متوسطة): مفتاح المالك لو اتسرق: بعد يومين يعيّن مشرف مزيّف يحكم للمشتري (المهاجم) في أي نزاع عمره 24 ساعة', async () => {
  const id = await openDeal(attacker);
  await (await esc.connect(relayer).markPaidBySig(id, await sign(attacker, 'Paid', id))).wait();
  await (await esc.connect(owner).proposeArbiter(attacker.address)).wait();
  await rev(esc.connect(owner).applyArbiter(), 'TooEarly');
  await time(2 * DAY + 1);
  await (await esc.connect(owner).applyArbiter()).wait();
  const a0 = await bal(attacker);
  await (await esc.connect(relayer).resolveBySig(id, true, await signResolve(attacker, id, true))).wait();
  assert.equal((await bal(attacker)) - a0, U(10));
});

test('F4 (منخفضة): المالك يقدر يغيّر عنوان الرسوم لصفقات مفتوحة أصلاً (الرسوم بس، مش مبلغ الطرفين)', async () => {
  const id = await openDeal();
  await (await esc.connect(owner).setFeeRecipient(stranger.address)).wait();
  const s0 = await bal(stranger);
  await (await esc.connect(relayer).releaseBySig(id, await sign(seller, 'Release', id))).wait();
  assert.equal((await bal(stranger)) - s0, U('0.05'));
  await (await esc.connect(owner).setFeeRecipient(feeTo.address)).wait();
});

test('F5 (منخفضة): USDT يتحوّل للعقد مباشرة (غلط) بيتقفل للأبد، ما في دالة ترجّعه', async () => {
  const before = await bal(esc);
  await (await usdt.connect(seller).transfer(esc.target, U(1))).wait();
  assert.equal((await bal(esc)) - before, U(1));
  const fns = esc.interface.fragments.filter((f) => f.type === 'function').map((f) => f.name);
  assert.ok(!fns.some((f) => /rescue|sweep|withdraw|recover/i.test(f)));
});
