// طرق الدفع في سوق P2P (src/logic/paymethods.js)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const L = createRequire(import.meta.url)('../src/logic/paymethods.js');

assert.deepEqual(L.payOnList(undefined), ['bankak'], 'خادم قديم: بنكك فقط');
assert.deepEqual(L.payOnList(['bravo', 'bankak', 'zzz']), ['bankak', 'bravo'], 'ترتيب القائمة وتجاهل المجهول');
assert.deepEqual(L.offerMethods({}), ['bankak'], 'إعلان قديم = بنكك');
assert.deepEqual(L.offerMethods({ pay_methods: ['bravo', 'bankak'] }), ['bankak', 'bravo']);
assert.deepEqual(L.usableMethods({ pay_methods: ['bravo', 'fawry'] }, ['bankak', 'bravo']), ['bravo'], 'المقفول ما يظهر');

const list = [
  { id: 1, pay_methods: ['bankak'] },
  { id: 2, pay_methods: ['bravo'] },
  { id: 3, pay_methods: ['bankak', 'bravo'] },
  { id: 4, pay_methods: ['fawry'] },
  { id: 5 }
];
const on = ['bankak', 'bravo'];
assert.deepEqual(L.filterByMethod(list, 'all', on).map(o => o.id), [1, 2, 3, 5], 'الكل: يخفي إعلان طريقته مقفولة');
assert.deepEqual(L.filterByMethod(list, 'bravo', on).map(o => o.id), [2, 3]);
assert.deepEqual(L.filterByMethod(list, 'bankak', on).map(o => o.id), [1, 3, 5]);

assert.equal(L.defaultMethod(['bankak', 'bravo'], 'bravo'), 'bravo', 'اختيار الفلتر أولاً');
assert.equal(L.defaultMethod(['bankak', 'bravo'], 'all', ['bravo']), 'bravo', 'ثم ما يملكه');
assert.equal(L.defaultMethod(['bankak', 'bravo'], 'all'), 'bankak');
assert.equal(L.payMethod('nope').id, 'bankak');
assert.ok(L.validAcct('0912-345 678'));
assert.ok(!L.validAcct('12a45'));
assert.equal(L.cleanAcct(' 09 12-34 '), '091234');

// نفس القائمة في الخادم
const srv = readFileSync(new URL('../supabase/functions/_shared/logic.ts', import.meta.url), 'utf8');
for (const m of L.PAY_CATALOG) assert.ok(srv.includes(`${m.id}: '${m.name}'`) || srv.includes(`${m.id}:'${m.name}'`), 'الاسم في الخادم: ' + m.id);
console.log('paymethods: ok');
