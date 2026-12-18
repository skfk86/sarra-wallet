// إصلاحات الفلوس في قسم التداول: كاش التخزين لا يُضيّع سجل الصفقات (logic/cache.js)، ورسوم TRON تُحسب (tronBurnSun)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../src/logic/cache.js');
globalThis.TronWeb = { TronWeb: { isAddress: (a) => /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a) } };
const W = require('../src/wallet-core.js');
let n = 0; const ok = (m) => { n++; console.log('✓', m); };

// تخزين بسعة محدودة بالحروف، يرمي QuotaExceededError عند الامتلاء كما يفعل المتصفح
function store(cap) {
  const m = new Map(); const used = () => [...m].reduce((s, [k, v]) => s + k.length + v.length, 0);
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    removeItem: (k) => { m.delete(k); }, _m: m,
    setItem: (k, v) => { const old = m.get(k); m.set(k, String(v)); if (used() > cap) { if (old == null) m.delete(k); else m.set(k, old); const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } }
  };
}
const kl = (at) => JSON.stringify({ at, k: 'x'.repeat(2000) });

assert.ok(C.isCacheKey('sarra.kl.BTC.1h') && C.isCacheKey('sarra.spk.SOL') && C.isCacheKey('sarra.ch.bitcoin.1'));
assert.ok(!C.isCacheKey('sarra.tr.TXYZ') && !C.isCacheKey('sarra.lh.TXYZ') && !C.isCacheKey('sarra.pf.T'));
ok('الكاش: الشموع والرسوم فقط، لا سجل الصفقات ولا السجل ولا المحفظة');

let s = store(1e9);
for (let i = 0; i < 30; i++) s.setItem('sarra.kl.C' + i + '.1h', kl(1000 + i));
s.setItem('sarra.tr.T1', '[{"id":"a"}]');
assert.equal(C.pruneCache(s, 'sarra.kl.C29.1h', 24), 6);
assert.equal([...s._m.keys()].filter(C.isCacheKey).length, 24);
for (let i = 0; i < 6; i++) assert.equal(s.getItem('sarra.kl.C' + i + '.1h'), null, 'الأقدم يُحذف أولاً');
assert.ok(s.getItem('sarra.kl.C29.1h') && s.getItem('sarra.tr.T1'));
ok('يبقى أحدث 24 من الكاش، يُحذف الأقدم، وسجل الصفقات لا يُمس');

s = store(22000);
for (let i = 0; i < 10; i++) s.setItem('sarra.kl.C' + i + '.1h', kl(i));
const rec = JSON.stringify([{ id: 'T1', qty: '1' }, { id: 'T2', qty: 'x'.repeat(4000) }]);
assert.throws(() => s.setItem('sarra.tr.T1', rec)); // بدون الإصلاح: يفشل الحفظ (كان يُبلع بصمت)
assert.equal(C.setWithEvict(s, 'sarra.tr.T1', rec), true);
assert.equal(s.getItem('sarra.tr.T1'), rec);
ok('التخزين ممتلئ بالكاش: حفظ الصفقة ينجح بعد مسح الكاش');

s = store(3000);
s.setItem('sarra.lh.T1', 'y'.repeat(2500));
assert.equal(C.setWithEvict(s, 'sarra.tr.T1', 'z'.repeat(1000)), false);
assert.equal(s.getItem('sarra.lh.T1'), 'y'.repeat(2500));
ok('لا كاش يُمسح والتخزين ممتلئ بسجلات: يعيد false (الواجهة تنبّه) ولا يحذف سجلاً آخر');

// رسوم TRON: طاقة × سعرها بعد خصم المجاني، والنطاق يُحرق كله إن لم يكفِ المجاني
assert.equal(W.tronBurnSun(90000, 690, {}, 100, 1000), 90000 * 100 + 690 * 1000);
assert.equal(W.tronBurnSun(90000, 690, { EnergyLimit: 100000, EnergyUsed: 0, freeNetLimit: 600, freeNetUsed: 0 }, 100, 1000), 690 * 1000);
assert.equal(W.tronBurnSun(90000, 690, { EnergyLimit: 50000, EnergyUsed: 10000, freeNetLimit: 1500, freeNetUsed: 0 }, 100, 1000), 50000 * 100);
assert.equal(W.tronBurnSun(0, 0, null, 100, 1000), 0);
ok('رسوم TRON: تُخصم الطاقة والنطاق المجانيان، والباقي يُحرق TRX');
console.log(n + ' اختبارات إصلاحات الفلوس في التداول نجحت');
