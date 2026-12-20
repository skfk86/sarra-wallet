// ترتيب إعلانات سوق P2P (src/logic/p2psort.js)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { sortOffers } = createRequire(import.meta.url)('../src/logic/p2psort.js');

const ads = [
  { id: 'a', price_sdg: 2700, seller_profile: { release_min: 12, trades_completed: 5 } },
  { id: 'b', price_sdg: 2650, seller_profile: { trades_completed: 40 } },
  { id: 'c', price_sdg: 2720, seller_profile: { release_min: 3, trades_completed: 0 } },
  { id: 'd', price_sdg: 2650, seller_profile: { release_min: 30, trades_completed: 5 } },
];
const ids = (l) => l.map((o) => o.id).join('');

// عروض بيع (أنت تشتري): الأرخص أولاً، والتساوي يحفظ ترتيب الخادم
assert.equal(ids(sortOffers(ads, 'price', 'sell')), 'bdac');
// طلبات شراء (أنت تبيع): الأغلى أولاً
assert.equal(ids(sortOffers(ads, 'price', 'buy')), 'cabd');
// أسرع تحرير: الأقل دقائق أولاً، ومن بلا بيانات أخيراً
assert.equal(ids(sortOffers(ads, 'fast', 'sell')), 'cadb');
// أكتر صفقات
assert.equal(ids(sortOffers(ads, 'trades', 'sell')), 'badc');
// لا يغيّر القائمة الأصلية، ويتحمّل القيم الفارغة
assert.equal(ids(ads), 'abcd');
assert.deepEqual(sortOffers(null, 'price', 'sell'), []);
assert.equal(sortOffers([{ id: 'x' }, { id: 'y', seller_profile: { release_min: null } }], 'fast').length, 2);
console.log('p2psort: ok');
