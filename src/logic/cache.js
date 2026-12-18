// كاش التخزين المحلي: الشموع والرسوم المصغّرة ورسوم الأسعار تُجلب من الشبكة متى شئنا، أما سجل الصفقات والعمليات فلا.
// نبقي أحدث عدد محدود من الكاش، وعند امتلاء التخزين نمسحه كله ونعيد الحفظ، حتى لا يفشل حفظ صفقة بصمت لأن الكاش ملأ المساحة.
// store = localStorage أو ما يشبهه (key/length/getItem/setItem/removeItem). منطق صافٍ: يعمل في المتصفح وفي Node للاختبار
(function (root) {
  'use strict';
  var CACHE_RE = /^sarra\.(kl|spk|ch)\./;
  function cacheKeys(store) {
    var out = [];
    try { for (var i = 0; i < store.length; i++) { var k = store.key(i); if (k && CACHE_RE.test(k)) out.push(k); } } catch (e) {}
    return out;
  }
  // الكاش يُحفظ { "at": وقت, ... } والوقت أول حقل، فنقرأه من أول الحروف دون تحليل 20 ألف حرف
  function cacheAt(store, k) {
    try { var m = /"at":(\d+)/.exec(String(store.getItem(k) || '').slice(0, 40)); return m ? Number(m[1]) : 0; } catch (e) { return 0; }
  }
  // يحذف الأقدم حتى يبقى max من الكاش كله (المفتاح keep لا يُحذف ويُحسب منها). يعيد عدد المحذوف
  function pruneCache(store, keep, max) {
    var all = cacheKeys(store), ks = all.filter(function (k) { return k !== keep; });
    max = Math.max(0, max - (all.length > ks.length ? 1 : 0));
    if (ks.length <= max) return 0;
    var at = {}; ks.forEach(function (k) { at[k] = cacheAt(store, k); });
    ks.sort(function (a, b) { return at[a] - at[b]; });
    var drop = ks.slice(0, ks.length - max);
    drop.forEach(function (k) { try { store.removeItem(k); } catch (e) {} });
    return drop.length;
  }
  // حفظ مع إفساح المكان: إن فشل (التخزين ممتلئ) نمسح الكاش كله ونعيد المحاولة مرة واحدة
  function setWithEvict(store, k, s) {
    try { store.setItem(k, s); return true; } catch (e) {}
    if (pruneCache(store, k, 0)) { try { store.setItem(k, s); return true; } catch (e2) {} }
    return false;
  }
  var api = { isCacheKey: function (k) { return CACHE_RE.test(String(k || '')); }, pruneCache: pruneCache, setWithEvict: setWithEvict };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SarraLogic = Object.assign(root.SarraLogic || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
