// ترتيب إعلانات سوق P2P (تصميم 4): أحسن سعر، أسرع تحرير، أكتر صفقات.
// منطق صافٍ بلا واجهة: يعمل في المتصفح (window.SarraLogic) وفي Node (require) للاختبار
(function (root) {
  'use strict';
  var num = function (v, d) { var n = Number(v); return isFinite(n) ? n : d; };
  // listSide: نوع الإعلانات المعروضة. 'sell' = عروض بيع (أنت تشتري: الأرخص أحسن)، 'buy' = طلبات شراء (أنت تبيع: الأغلى أحسن)
  // الترتيب ثابت: عند التساوي يبقى ترتيب الخادم كما هو
  function sortOffers(list, by, listSide) {
    var a = (list || []).map(function (o, i) { return { o: o, i: i }; });
    var sp = function (o) { return o.seller_profile || {}; };
    var price = function (o) { return num(o.price_sdg, 0); };
    var cmp;
    if (by === 'fast') cmp = function (x, y) {
      var rx = sp(x.o).release_min, ry = sp(y.o).release_min;
      var hx = rx != null && isFinite(Number(rx)), hy = ry != null && isFinite(Number(ry));
      if (hx !== hy) return hx ? -1 : 1; // من لا زمن تحرير له يأتي أخيراً
      return hx ? Number(rx) - Number(ry) : 0;
    };
    else if (by === 'trades') cmp = function (x, y) { return num(sp(y.o).trades_completed, 0) - num(sp(x.o).trades_completed, 0); };
    else cmp = function (x, y) { return listSide === 'buy' ? price(y.o) - price(x.o) : price(x.o) - price(y.o); };
    return a.sort(function (x, y) { return cmp(x, y) || x.i - y.i; }).map(function (x) { return x.o; });
  }
  var api = { sortOffers: sortOffers };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SarraLogic = Object.assign(root.SarraLogic || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
