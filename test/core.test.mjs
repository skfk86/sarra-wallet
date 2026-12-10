// اختبار نواة المحفظة بدون شبكة: التشفير، المبالغ، الحفظ وفتح القفل
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

// TronWeb وهمي للاختبار دون إنترنت (الاشتقاق الحقيقي يُختبر على الجهاز)
globalThis.TronWeb = {
  TronWeb: {
    isAddress: (a) => /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a),
    fromMnemonic: (m) => ({ address: 'T' + 'A'.repeat(33), privateKey: '0x' + 'ab'.repeat(32) }),
    createRandom: () => ({ mnemonic: { phrase: 'river smile cotton eagle harvest lamp orbit velvet sand thunder maple quiet' } })
  }
};

const W = require('../src/wallet-core.js');
let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('✓', name); };

await t('محفظة EVM من نفس الكلمات (متجه اختبار معروف)', async () => {
  const { createRequire: cr } = await import('node:module');
  let ethers = null;
  try { ethers = cr(import.meta.url)('../node_modules/ethers/dist/ethers.umd.min.js'); } catch (e) {}
  if (!ethers) { console.log('  (تخطّي: ethers غير مثبّت)'); return; }
  globalThis.ethers = ethers;
  // المتجه المعروف لعبارة الاختبار القياسية في Hardhat/Foundry
  const w = W.evmFromMnemonic('test test test test test test test test test test test junk');
  assert.equal(w.address, '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266');
  // الفواصل والأحرف الكبيرة لا تغيّر العنوان
  assert.equal(W.evmFromMnemonic('Test, test test test test test test test test test test JUNK').address, w.address);
  const c = W.EVM_CHAINS;
  assert.deepEqual(Object.keys(c), ['bsc', 'eth', 'polygon']);
  for (const k of Object.keys(c)) for (const t of c[k].tokens) assert.ok(ethers.isAddress(t.addr) && ethers.getAddress(t.addr) === t.addr, k + ' ' + t.sym);
  assert.equal(c.bsc.tokens[0].dec, 18); assert.equal(c.eth.tokens[0].dec, 6);
});

await t('قراءة عنوان WETH من SunSwap بكل الصيغ', () => {
  const tw = { address: { fromHex: (x) => x === '41891cdb91d149f23b1a45d9c5ca78a88d0cb44c18' ? 'TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR' : 'X' } };
  const W2 = 'TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR';
  for (const v of [W2, '41891cdb91d149f23b1a45d9c5ca78a88d0cb44c18', '0x891cdb91d149f23b1a45d9c5ca78a88d0cb44c18', '891cdb91d149f23b1a45d9c5ca78a88d0cb44c18', ['0x891cdb91d149f23b1a45d9c5ca78a88d0cb44c18']])
    assert.equal(W.normalizeAddress(tw, v), W2, String(v));
  assert.equal(W.normalizeAddress(tw, 'garbage'), '');
});

await t('المبلغ بفاصلة ملتبسة يُرفض (1,5 ليست 15)، وفاصل الآلاف الصحيح يُقبل', () => {
  assert.throws(() => W.toUnits('1,5', 6), /INVALID_AMOUNT/); assert.throws(() => W.toUnits('2،5', 6), /INVALID_AMOUNT/); assert.throws(() => W.toUnits('10,00', 6), /INVALID_AMOUNT/);
  assert.equal(W.toUnits('1,000', 6), 1000000000n); assert.equal(W.toUnits('12,345.5', 6), 12345500000n); assert.equal(W.toUnits('١٫٥', 6), 1500000n); assert.equal(W.toUnits('۲.۵', 6), 2500000n);
  assert.throws(() => W.toUnitsFloor('3,5', 6), /INVALID_AMOUNT/);
});
await t('toUnitsFloor تقصّ الخانات الزائدة ولا تقرّب للأعلى أبداً', () => {
  assert.equal(W.toUnitsFloor('1.0000009', 6), 1000000n);
  assert.equal(W.toUnitsFloor('0.1234569999', 6), 123456n);
  assert.equal(W.toUnitsFloor('0.123456789012345678', 18), 123456789012345678n);
  assert.equal(W.toUnitsFloor('0.1234567890123456789999', 18), 123456789012345678n);
  assert.equal(W.toUnitsFloor('١٫٥', 6), 1500000n);
  assert.equal(W.toUnitsFloor('1,000.5', 6), 1000500000n);
  assert.equal(W.toUnitsFloor('0.1', 6), 100000n);
  // لا أخطاء الفاصلة العائمة
  assert.equal(W.toUnitsFloor('0.1', 18) + W.toUnitsFloor('0.2', 18), W.toUnitsFloor('0.3', 18));
});
await t('toUnitsFloor ترفض الصفر والمبلغ الأصغر من أصغر وحدة وغير الرقمي', () => {
  assert.throws(() => W.toUnitsFloor('0', 6), /INVALID_AMOUNT/);
  assert.throws(() => W.toUnitsFloor('0.0000001', 6), /AMOUNT_TOO_SMALL/);
  assert.throws(() => W.toUnitsFloor('abc', 6), /INVALID_AMOUNT/);
  assert.throws(() => W.toUnitsFloor('-5', 6), /INVALID_AMOUNT/);
  assert.equal(W.errorText(new Error('AMOUNT_TOO_SMALL')).includes('صغير جداً'), true);
});
await t('المبلغ المقصوص لا يتجاوز الرصيد (زر 100% على عملة 18 خانة)', () => {
  const bal = 123456789012345678901n; // 123.45... بـ 18 خانة
  const shown = W.fromUnits(bal * 100n / 100n, 18);
  assert.equal(W.toUnitsFloor(shown, 18) <= bal, true);
  assert.equal(W.toUnitsFloor(shown, 6) <= bal / (10n ** 12n), true);
});
await t('toUnits يحوّل بدقة', () => {
  assert.equal(W.toUnits('12.5', 6), 12500000n);
  assert.equal(W.toUnits('0.000001', 6), 1n);
  assert.equal(W.toUnits('1,000', 6), 1000000000n);
  assert.equal(W.toUnits('١٢٫٥'.replace('٫', '.'), 6), 12500000n);
  assert.throws(() => W.toUnits('0', 6));
  assert.throws(() => W.toUnits('1.0000001', 6));
  assert.throws(() => W.toUnits('abc', 6));
  assert.throws(() => W.toUnits('-5', 6));
});

await t('fromUnits/formatAmount', () => {
  assert.equal(W.fromUnits(12500000n, 6), '12.5');
  assert.equal(W.formatAmount(1248500000n, 6), '1,248.50');
});

await t('التشفير وفك التشفير برمز PIN', async () => {
  const box = await W.encryptSecret('secret words here', '123456');
  assert.notEqual(box.ct, 'secret words here');
  assert.equal(await W.decryptSecret(box, '123456'), 'secret words here');
  await assert.rejects(W.decryptSecret(box, '000000'), /WRONG_PIN/);
});

await t('الحفظ وفتح القفل والقفل', async () => {
  const core = W.createCore({ network: 'nile' });
  assert.equal(await core.hasWallet(), false);
  const m = core.generateMnemonic();
  assert.equal(core.validateMnemonic(m), true);
  await core.saveWallet(m, '246810');
  assert.equal(await core.hasWallet(), true);
  core.lock();
  assert.equal(core.isUnlocked(), false);
  await assert.rejects(core.unlock('111111'), /WRONG_PIN/);
  await core.unlock('246810');
  assert.equal(core.isUnlocked(), true);
  assert.equal(await core.revealMnemonic('246810'), m);
  await assert.rejects(core.saveWallet(m, '12'), /PIN_FORMAT/);
});

await t('قبول الكلمات المفصولة بفواصل وأسطر', () => {
  const core = W.createCore();
  const w = 'river smile cotton eagle harvest lamp orbit velvet sand thunder maple quiet'.split(' ');
  assert.equal(core.validateMnemonic(w.join(', ')), true);
  assert.equal(core.validateMnemonic(w.join(' ،')), true);
  assert.equal(core.validateMnemonic('  ' + w.join(' ,\n') + ' '), true);
  assert.equal(core.validateMnemonic(w.map((x, i) => (i + 1) + '. ' + x.toUpperCase()).join(' ')), true);
  assert.equal(core.validateMnemonic(w.slice(0, 11).join(', ')), false);
});

await t('حساب عمولة التبديل', () => {
  const off = W.createCore();
  assert.equal(off.feeEnabled(), false);
  assert.equal(off.swapFeeUnits('TRX_USDT', 100000000n, 0n), 0n);
  const on = W.createCore({ feeAddress: 'T' + 'B'.repeat(33), feeBps: 50 });
  assert.equal(on.feeEnabled(), true);
  assert.equal(on.feeRateText(), '0.5%');
  assert.equal(on.swapFeeUnits('TRX_USDT', 100000000n, 0n), 500000n);   // 100 TRX → 0.5 TRX
  assert.equal(on.swapFeeUnits('USDT_TRX', 0n, 30000000n), 150000n);    // يستلم 30 TRX → 0.15 TRX
  assert.equal(on.swapFeeUnits('TRX_USDT', 10000000n, 0n), 0n);         // 10 TRX → 0.05 أقل من الحد
  const bad = W.createCore({ feeAddress: 'not-an-address' });
  assert.equal(bad.feeEnabled(), false);
});

await t('تغيير رمز القفل', async () => {
  const core = W.createCore();
  const m = core.generateMnemonic();
  await core.saveWallet(m, '111222');
  await core.changePin('111222', '333444');
  await assert.rejects(core.verifyPin('111222'), /WRONG_PIN/);
  assert.equal(await core.verifyPin('333444'), true);
  assert.equal(await core.revealMnemonic('333444'), m);
  await assert.rejects(core.changePin('000000', '555666'), /WRONG_PIN/);
  await core.wipe();
  assert.equal(await core.hasWallet(), false);
});

await t('التبديل معطّل على شبكة بدون عقد SunSwap', async () => {
  const core = W.createCore({ network: 'nile' });
  assert.equal(await core.swapSupported(), false);
  await assert.rejects(core.quoteSwap('TRX_USDT', '10'), /SWAP_UNAVAILABLE/);
});

await t('الحظر المؤقت بعد 5 محاولات خاطئة', async () => {
  const core = W.createCore();
  await core.saveWallet(core.generateMnemonic(), '246810');
  core.lock();
  for (let i = 0; i < 4; i++) await assert.rejects(core.unlock('999999'), /WRONG_PIN/);
  await assert.rejects(core.unlock('999999'), /LOCKED_OUT/); // الخامسة تُعلن الحظر مباشرة
  await assert.rejects(core.unlock('246810'), /LOCKED_OUT/);
  // الحظر يبقى بعد إعادة تشغيل التطبيق (نسخة جديدة من النواة)
  const core2 = W.createCore();
  await assert.rejects(core2.unlock('246810'), /LOCKED_OUT/);
  // ويشمل التحقق وعرض الكلمات أيضاً
  await assert.rejects(core2.verifyPin('246810'), /LOCKED_OUT/);
  await assert.rejects(core2.revealMnemonic('246810'), /LOCKED_OUT/);
  assert.ok((await core2.lockoutRemaining()) > 0);
  await core2.wipe();
});

await t('محاولات التحقق الخاطئة تُحسب ضمن الحظر', async () => {
  const core = W.createCore();
  await core.saveWallet(core.generateMnemonic(), '135790');
  for (let i = 0; i < 4; i++) await assert.rejects(core.verifyPin('000000'), /WRONG_PIN/);
  await assert.rejects(core.revealMnemonic('000000'), /LOCKED_OUT/);
  await assert.rejects(core.verifyPin('135790'), /LOCKED_OUT/);
  await core.wipe();
});

await t('النجاح يصفّر عدّاد المحاولات', async () => {
  const core = W.createCore();
  await core.saveWallet(core.generateMnemonic(), '112233');
  for (let i = 0; i < 4; i++) await assert.rejects(core.verifyPin('000000'), /WRONG_PIN/);
  assert.equal(await core.verifyPin('112233'), true);
  for (let i = 0; i < 4; i++) await assert.rejects(core.verifyPin('000000'), /WRONG_PIN/);
  assert.equal(await core.verifyPin('112233'), true);
  await core.wipe();
});

await t('رسائل الأخطاء بالعربية', () => {
  assert.equal(W.errorText(new Error('INSUFFICIENT_USDT')), 'رصيد USDT غير كافٍ');
  assert.match(W.errorText(new Error('xyz')), /الشبكة/);
});

await t('Keystore: التشفير يحتاج PIN + سرّ الجهاز معاً', async () => {
  const DK = Buffer.alloc(32, 7).toString('base64'), DK2 = Buffer.alloc(32, 9).toString('base64');
  const box = await W.encryptSecret('secret words', '123456', DK);
  assert.equal(box.v, 2); assert.equal(box.dk, 1);
  assert.equal(await W.decryptSecret(box, '123456', DK), 'secret words');
  await assert.rejects(W.decryptSecret(box, '123456'), /DEVICE_KEY_LOST/, 'PIN صحيح بدون سرّ الجهاز لا يكفي');
  await assert.rejects(W.decryptSecret(box, '123456', DK2), /WRONG_PIN/, 'سرّ جهاز آخر لا يفتح');
});

await t('Keystore: ترقية المحفظة القديمة، تغيير PIN، إعادة التشغيل، وفقدان سرّ الجهاز', async () => {
  const DK = Buffer.alloc(32, 3).toString('base64');
  let dk = null;
  const mk = () => W.createCore({ network: 'nile', deviceKey: async () => dk });
  const m = 'river smile cotton eagle harvest lamp orbit velvet sand thunder maple quiet';
  // محفظة قديمة بتشفير PIN فقط
  let core = mk(); await core.wipe(); await core.saveWallet(m, '246810');
  assert.equal(await core.protectionLevel(), 'pin');
  // بعد التحديث يتوفر سرّ الجهاز: أول فتح ناجح يرقّي التشفير
  dk = DK; core = mk(); await core.unlock('246810');
  assert.equal(await core.protectionLevel(), 'device');
  // إعادة تشغيل التطبيق: كائن جديد، نفس السرّ، يفتح
  core = mk(); await core.unlock('246810');
  // تغيير PIN يبقي حماية الجهاز
  await core.changePin('246810', '135790'); assert.equal(await core.protectionLevel(), 'device');
  core = mk(); await core.unlock('135790'); await assert.rejects(core.unlock('246810'), /WRONG_PIN/);
  assert.equal(await core.revealMnemonic('135790'), m);
  // فقدان سرّ الجهاز (إعادة ضبط Keystore): رسالة واضحة، ولا تُحسب محاولة خاطئة
  dk = null; core = mk();
  for (let i = 0; i < 6; i++) await assert.rejects(core.unlock('135790'), /DEVICE_KEY_LOST/);
  assert.equal(await core.lockoutRemaining(), 0);
  // الاستعادة بالكلمات تعمل دائماً، وتُنشئ تشفيراً جديداً بسرّ الجهاز الجديد
  dk = Buffer.alloc(32, 5).toString('base64'); core = mk(); await core.wipe(); await core.saveWallet(m, '111333');
  core = mk(); await core.unlock('111333'); assert.equal(await core.protectionLevel(), 'device');
  await core.wipe();
});

await t('evmHistoryItems: اتجاه، فلترة سبام، تنسيق المبلغ', () => {
  const core = W.createCore({ network: 'nile' });
  const me = '0x' + 'a1'.repeat(20), other = '0x' + 'b2'.repeat(20);
  const usdt = '0x55d398326f99059ff775485246999027b3197955';
  const h = (n) => '0x' + String(n).repeat(64).slice(0, 64);
  const raw = [
    { h: h(1), k: 'native', from: other, to: me, v: '1500000000000000000', t: 1700000000, ok: true },
    { h: h(2), k: 'token', c: usdt, from: me, to: other, v: '2500000000000000000', t: 1700000100, ok: true },
    { h: h(3), k: 'token', c: '0x' + 'cc'.repeat(20), from: other, to: me, v: '1', t: 1700000200, ok: true },
    { h: h(4), k: 'native', from: me, to: other, v: '0', t: 1700000300, ok: true },
    { h: 'bad', k: 'native', from: me, to: other, v: '5', t: 1700000400, ok: true },
    { h: h(5), k: 'native', from: me, to: other, v: '1000000000000000', t: 1700000500, ok: false }
  ];
  const out = core.evmHistoryItems('bsc', me, raw);
  assert.equal(out.length, 3); // السبام والصفر والهاش الفاسد خارج القائمة
  assert.equal(out[0].coin, 'BNB'); assert.equal(out[0].incoming, true); assert.equal(out[0].amount, '1.50');
  assert.equal(out[1].coin, 'USDT'); assert.equal(out[1].incoming, false); assert.equal(out[1].amount, '2.50');
  assert.equal(out[2].ok, false);
  assert.equal(core.evmHistoryItems('nope', me, raw).length, 0);
  assert.equal(core.evmTxUrl('bsc', h(1)), 'https://bscscan.com/tx/' + h(1));
  // غبار تسميم: 0.0001 USDT واردة تُخفى، و0.01 تظهر، والصادر الصغير يظهر دائماً
  const dust = core.evmHistoryItems('bsc', me, [
    { h: h(6), k: 'token', c: usdt, from: other, to: me, v: '100000000000000', t: 1, ok: true },
    { h: h(7), k: 'token', c: usdt, from: other, to: me, v: '10000000000000000', t: 2, ok: true },
    { h: h(8), k: 'token', c: usdt, from: me, to: other, v: '100000000000000', t: 3, ok: true }]);
  assert.deepEqual(dust.map((x) => x.txid), [h(7), h(8)]);
});

// ===== حماية النقل عبر LI.FI =====
const DIA = '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE', ME = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', USDT_BSC = '0x55d398326f99059fF775485246999027B3197955', USDT_POL = '0xc2132D05D31c914a87C6611C10748AEb04B58e8F';
const goodQ = () => ({ fromNet: 'bsc', toNet: 'polygon', units: 5n * 10n ** 18n, token: { addr: USDT_BSC }, toTok: { addr: USDT_POL }, toAddr: ME, approval: DIA,
  action: { fromAmount: '5000000000000000000', fromChainId: 56, toChainId: 137, fromAddress: ME, toAddress: ME, fromToken: { address: USDT_BSC.toLowerCase() }, toToken: { address: USDT_POL } },
  tx: { to: DIA, chainId: 56, value: '0x0', data: '0xdeadbeef' + '00'.repeat(12) + ME.slice(2).toLowerCase() + '00'.repeat(32) } });
const ctx = { chainId: 56, toChainId: 137, toIsEvm: true, fromAddr: ME };
const bad = (mut, why) => { const q = goodQ(); mut(q); assert.throws(() => W.checkBridgeQuote(q, ctx), (e) => e.message === 'ROUTE_MISMATCH' && (!why || e.raw === why), why); };
await t('عرض نقل سليم يُقبل', () => { W.checkBridgeQuote(goodQ(), ctx); });
await t('عرض بانزلاق مفرط أو حد أدنى منخفض يُرفض', () => {
  bad((q) => { q.action.slippage = 0.2; }, 'slippage');
  bad((q) => { q.toAmount = '100'; q.toAmountMin = '50'; }, 'minOut');
  const q = goodQ(); q.action.slippage = 0.005; q.toAmount = '100'; q.toAmountMin = '99.5'; W.checkBridgeQuote(q, ctx);
});
await t('عرض ناقص الحقول يُرفض (لا تساهل عند غياب حقل)', () => {
  bad((q) => { q.action = {}; }, 'amount');
  bad((q) => { delete q.action.fromToken; }, 'fromToken');
  bad((q) => { delete q.action.toToken; }, 'toToken');
  bad((q) => { delete q.action.toAddress; }, 'toAddress');
  bad((q) => { delete q.action.toChainId; }, 'toChain');
  bad((q) => { delete q.action.fromChainId; }, 'fromChain');
  bad((q) => { delete q.tx.data; }, 'data');
});
await t('عرض متلاعَب به يُرفض: مبلغ، عملة، وجهة، شبكة، عقد، موافقة، قيمة، مستلم', () => {
  bad((q) => { q.action.fromAmount = '6000000000000000000'; }, 'amount');
  bad((q) => { q.action.toToken.address = USDT_BSC; }, 'toToken');
  bad((q) => { q.action.toAddress = '0x' + '9'.repeat(40); }, 'toAddress');
  bad((q) => { q.action.fromAddress = '0x' + '9'.repeat(40); }, 'fromAddress');
  bad((q) => { q.action.toChainId = 1; }, 'toChain');
  bad((q) => { q.tx.to = '0x' + '9'.repeat(40); }, 'to');
  bad((q) => { q.tx.chainId = 1; }, 'chainId');
  bad((q) => { q.tx.from = '0x' + '9'.repeat(40); }, 'from');
  bad((q) => { q.approval = '0x' + '9'.repeat(40); }, 'approval');
  bad((q) => { q.tx.value = '0x' + (10n ** 17n).toString(16); }, 'value');
  bad((q) => { q.tx.value = 'zz'; }, 'value');
  bad((q) => { q.tx.data = '0xdeadbeef' + '00'.repeat(12) + '9'.repeat(40); }, 'receiver');
  // الوجهة TRON: لا نشترط ظهور العنوان في البيانات (يُرمَّز بصيغة أخرى)
  const q = goodQ(); q.tx.data = '0xdeadbeef' + '00'.repeat(64); q.toAddr = q.action.toAddress = 'T' + 'A'.repeat(33); q.action.toChainId = 728126428;
  W.checkBridgeQuote(q, { chainId: 56, toChainId: 728126428, toIsEvm: false, fromAddr: ME });
});
// معاملة ترون: نبني protobuf حقيقياً ونتحقق من البايتات التي ستُوقَّع
const { createHash } = await import('node:crypto');
const vi = (n) => { n = BigInt(n); const o = []; for (;;) { const b = Number(n & 127n); n >>= 7n; if (n) o.push(b | 128); else { o.push(b); return Buffer.from(o); } } };
const pb = (f, v) => Buffer.isBuffer(v) ? Buffer.concat([vi(f << 3 | 2), vi(v.length), v]) : Buffer.concat([vi(f << 3), vi(v)]);
const OWNER = '41' + 'aa'.repeat(20), LIFI_T = '41' + 'bb'.repeat(20);
const tronRaw = (o = {}) => {
  const trig = Buffer.concat([pb(1, Buffer.from(o.owner || OWNER, 'hex')), pb(2, Buffer.from(o.contract || LIFI_T, 'hex')), o.callValue ? pb(3, o.callValue) : Buffer.alloc(0),
    pb(4, Buffer.from(o.data || 'deadbeef' + '00'.repeat(12) + ME.slice(2).toLowerCase(), 'hex')), o.tokenValue ? pb(5, o.tokenValue) : Buffer.alloc(0)]);
  const ct = pb(11, Buffer.concat([pb(1, o.type || 31), pb(2, Buffer.concat([pb(1, Buffer.from('type.googleapis.com/protocol.TriggerSmartContract')), pb(2, trig)]))]));
  const raw = Buffer.concat([pb(1, Buffer.from('1234', 'hex')), pb(4, Buffer.alloc(8, 1)), pb(8, 1700000000000), ct, o.second ? ct : Buffer.alloc(0), pb(14, 1700000000000), pb(18, o.fee || 150000000)]);
  return { raw_data_hex: raw.toString('hex'), txID: o.txID || createHash('sha256').update(raw).digest('hex'), raw_data: {} };
};
const exp = { ownerHex: OWNER, units: 5000000n, native: false, approvalHex: LIFI_T, pinHex: '', evmDest: ME };
const badT = async (o, why, e2) => assert.rejects(W.checkTronBridgeTx(tronRaw(o), Object.assign({}, exp, e2)), (e) => e.message === 'ROUTE_MISMATCH' && e.raw === why, why);
await t('معاملة جسر ترون سليمة تُقبل وتُقرأ من البايتات الموقَّعة', async () => {
  const r = await W.checkTronBridgeTx(tronRaw(), exp);
  assert.equal(r.owner, OWNER); assert.equal(r.contract, LIFI_T); assert.equal(r.callValue, 0n); assert.equal(r.feeLimit, 150000000n);
  await W.checkTronBridgeTx(tronRaw({ callValue: 5000000 }), Object.assign({}, exp, { native: true, approvalHex: '' }));
});
await t('معاملة ترون متلاعَب بها تُرفض قبل أي توقيع أو موافقة', async () => {
  await badT({ txID: 'ab'.repeat(32) }, 'txid');
  await badT({ owner: '41' + 'cc'.repeat(20) }, 'owner');
  await badT({ contract: '41' + 'cc'.repeat(20) }, 'approval');
  await badT({ contract: '41' + 'cc'.repeat(20) }, 'pin', { approvalHex: '', pinHex: LIFI_T });
  await badT({ callValue: 60000000 }, 'value');
  await badT({ tokenValue: 5 }, 'value');
  await badT({ fee: 600000000 }, 'feeLimit');
  await badT({ type: 1 }, 'type');
  await badT({ second: true }, 'contracts');
  await badT({ data: 'deadbeef' + '00'.repeat(12) + '99'.repeat(20) }, 'receiver');
  await assert.rejects(W.checkTronBridgeTx({ txID: 'x', raw_data: {} }, exp), /ROUTE_MISMATCH/);
  await assert.rejects(W.checkTronBridgeTx({ txID: 'x', raw_data_hex: 'zz' }, exp), /ROUTE_MISMATCH/);
});

await t('رسوم EVM: خادم يعيد null لا يُفشل العملية (Cannot read properties of null)', async () => {
  const G = 10n ** 9n, chain = { id: 1 };
  // getFeeData ينهار كما في publicnode، والشبكة نفسها تجيب مباشرة
  const p1 = { getFeeData: async () => { throw new TypeError("Cannot read properties of null (reading 'baseFeePerGas')"); },
    send: async (m) => m === 'eth_maxPriorityFeePerGas' ? '0x' + (2n * G).toString(16) : m === 'eth_getBlockByNumber' ? { baseFeePerGas: '0x' + (30n * G).toString(16) } : '0x1' };
  const r1 = await W.evmFees(p1, chain);
  assert.equal(r1.f.type, 2); assert.equal(r1.f.maxPriorityFeePerGas, 2n * G); assert.equal(r1.f.maxFeePerGas, 62n * G); assert.equal(r1.price, 62n * G);
  // لا baseFee (سلسلة قديمة): gasPrice عادي
  const p2 = { getFeeData: async () => ({ maxFeePerGas: null, gasPrice: null }), send: async (m) => { if (m === 'eth_gasPrice') return '0x' + (5n * G).toString(16); if (m === 'eth_getBlockByNumber') return null; throw new Error('x'); } };
  const r2 = await W.evmFees(p2, chain); assert.equal(r2.f.type, 0); assert.equal(r2.f.gasPrice, 5n * G);
  // الطريق العادي لا يتغيّر
  const p3 = { getFeeData: async () => ({ maxFeePerGas: 40n * G, maxPriorityFeePerGas: 1n * G, gasPrice: 20n * G }), send: async () => { throw new Error('unused'); } };
  const r3 = await W.evmFees(p3, chain); assert.equal(r3.f.maxFeePerGas, 40n * G); assert.equal(r3.f.maxPriorityFeePerGas, 1n * G);
  // تعذّر الشبكة كلياً: يرمي ليُجرَّب الخادم التالي
  await assert.rejects(() => W.evmFees({ getFeeData: async () => { throw new Error('down'); }, send: async () => { throw new Error('down'); } }, chain));
});

await t('عقد الضمان: التوقيع لهذه الصفقة فقط، والشبكة الحقيقية لا تقبل إلا عقداً مثبّتاً', async () => {
  const ethers = globalThis.ethers; if (!ethers) return;
  const core = W.createCore({ network: 'nile' });
  const m = 'test test test test test test test test test test test junk';
  await core.saveWallet(m, '246810'); await core.unlock('246810');
  const me = W.evmFromMnemonic(m).address, buyer = ethers.Wallet.createRandom().address, C = '0x' + '11'.repeat(20);
  const orderKey = ethers.id('sarra-order:abc');
  const dealId = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [orderKey, me]));
  const esc = { kind: 'contract', chain_id: 97, contract: C, token: '0x' + '22'.repeat(20), order_key: orderKey, deal_id: dealId, seller: me, buyer, amount: '99', fee: '1', total: '100', pay_window: 1500 };
  const sig = await core.escrowSignRelease(esc);
  const dom = { name: 'SarraEscrow', version: '2', chainId: 97, verifyingContract: ethers.getAddress(C) };
  assert.equal(ethers.verifyTypedData(dom, { Release: [{ name: 'dealId', type: 'bytes32' }] }, { dealId }, sig), me);
  // خادم يرسل معرّف صفقة شخص آخر: التطبيق يرفض التوقيع
  await assert.rejects(core.escrowSignRelease({ ...esc, deal_id: ethers.id('other') }), /BAD_ESCROW/);
  await assert.rejects(core.escrowDeposit({ ...esc, deal_id: ethers.id('other') }), /BAD_ESCROW/);
  // الشبكة الحقيقية: لا عقد مثبّت بعد، فلا إيداع ولا توقيع مهما أرسل الخادم
  await assert.rejects(core.escrowSignRelease({ ...esc, chain_id: 56 }), /BAD_ESCROW/);
  await assert.rejects(core.escrowSignRelease({ ...esc, chain_id: 1 }), /BAD_ESCROW/);
  // المشتري: يوقّع «دفعت» و«إلغاء» فقط إن كان هو المشتري المسجّل؛ ولا يوقّع «تحرير» لصفقة بائعها غيره
  const asBuyer = { ...esc, seller: ethers.Wallet.createRandom().address, buyer: me };
  asBuyer.deal_id = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [orderKey, asBuyer.seller]));
  const ps = await core.escrowSign(asBuyer, 'Paid');
  assert.equal(ethers.verifyTypedData(dom, { Paid: [{ name: 'dealId', type: 'bytes32' }] }, { dealId: asBuyer.deal_id }, ps), me);
  await assert.rejects(core.escrowSign({ ...asBuyer, buyer }, 'Paid'), /BAD_ESCROW/);
  await assert.rejects(core.escrowSign(asBuyer, 'Release'), /BAD_ESCROW/);
  await assert.rejects(core.escrowSign(esc, 'Resolve'), /BAD_ESCROW/);
  // حكم المشرف: مربوط بالصفقة والاتجاه
  const rs = await core.escrowSignResolve(asBuyer, true);
  assert.equal(ethers.verifyTypedData(dom, { Resolve: [{ name: 'dealId', type: 'bytes32' }, { name: 'toBuyer', type: 'bool' }] }, { dealId: asBuyer.deal_id, toBuyer: true }, rs), me);
  await assert.rejects(core.escrowSignResolve({ ...asBuyer, deal_id: ethers.id('x') }, true), /BAD_ESCROW/);
  await assert.rejects(core.escrowDeposit({ ...esc, pay_window: 60 }), /BAD_ESCROW/);
  // مجموع لا يساوي المبلغ + الرسوم: رفض قبل أي معاملة
  await assert.rejects(core.escrowDeposit({ ...esc, total: '101' }), /BAD_ESCROW/);
});

console.log(`\n${pass} اختبارات نجحت`);
