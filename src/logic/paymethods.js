// طرق الدفع في سوق P2P (زي بايننس): القائمة، ألوانها، وتصفية الإعلانات حسب الطريقة.
// منطق صافٍ بلا واجهة: يعمل في المتصفح (window.SarraLogic) وفي Node (require) للاختبار.
// نفس الأسماء والترتيب في الخادم (supabase/functions/_shared/logic.ts: PAY_METHODS)
(function (root) {
  'use strict';
  var PAY_CATALOG = [
    { id: 'bankak', name: 'بنكك', short: 'بنكك', mark: 'ب', color: '#E53935', acct: 'رقم حساب بنكك' },
    { id: 'bravo', name: 'برافو', short: 'برافو', mark: 'Br', color: '#7C3AED', acct: 'رقم محفظة برافو' },
    { id: 'fawry', name: 'فوري', short: 'فوري', mark: 'ف', color: '#F59E0B', acct: 'رقم حساب فوري' },
    { id: 'ocash', name: 'أوكاش', short: 'أوكاش', mark: 'O', color: '#0EA5E9', acct: 'رقم محفظة أوكاش' },
    { id: 'mycashi', name: 'ماي كاشي', short: 'ماي كاشي', mark: 'M', color: '#10B981', acct: 'رقم محفظة ماي كاشي' },
    { id: 'bank', name: 'تحويل بنكي', short: 'بنكي', mark: '🏦', color: '#64748B', acct: 'رقم الحساب البنكي' }
  ];
  var BY_ID = {};
  PAY_CATALOG.forEach(function (m) { BY_ID[m.id] = m; });
  function payMethod(id) { return BY_ID[id] || BY_ID.bankak; }
  function isPayMethod(id) { return Object.prototype.hasOwnProperty.call(BY_ID, id); }
  // الطرق المفعّلة من الأدمن بترتيب القائمة. خادم قديم (بلا pay_on) = بنكك فقط
  function payOnList(on) {
    var a = Array.isArray(on) ? on : [];
    var r = PAY_CATALOG.map(function (m) { return m.id; }).filter(function (id) { return a.indexOf(id) >= 0; });
    return r.length ? r : ['bankak'];
  }
  // طرق الإعلان (إعلان قديم بلا طرق = بنكك)، مرتّبة حسب القائمة
  function offerMethods(o) {
    var a = o && Array.isArray(o.pay_methods) && o.pay_methods.length ? o.pay_methods : ['bankak'];
    return PAY_CATALOG.map(function (m) { return m.id; }).filter(function (id) { return a.indexOf(id) >= 0; });
  }
  // ما يمكن استخدامه فعلاً الآن: طرق الإعلان المفعّلة
  function usableMethods(o, on) {
    var ok = payOnList(on);
    return offerMethods(o).filter(function (id) { return ok.indexOf(id) >= 0; });
  }
  // تصفية السوق: 'all' أو طريقة واحدة
  function filterByMethod(list, pm, on) {
    return (list || []).filter(function (o) {
      var u = usableMethods(o, on);
      return u.length > 0 && (!pm || pm === 'all' || u.indexOf(pm) >= 0);
    });
  }
  // الطريقة الافتراضية في شاشة الطلب: اختيار الفلتر، ثم أول طريقة يملكها البائع (لطلبات الشراء)، ثم أول طريقة
  function defaultMethod(usable, pm, owned) {
    if (pm && usable.indexOf(pm) >= 0) return pm;
    if (owned) { for (var i = 0; i < usable.length; i++) if (owned.indexOf(usable[i]) >= 0) return usable[i]; }
    return usable[0] || 'bankak';
  }
  function cleanAcct(s) { return String(s == null ? '' : s).replace(/[\s-]/g, ''); }
  function validAcct(s) { return /^\d{6,20}$/.test(cleanAcct(s)); }
  var api = { PAY_CATALOG: PAY_CATALOG, payMethod: payMethod, isPayMethod: isPayMethod, payOnList: payOnList,
    offerMethods: offerMethods, usableMethods: usableMethods, filterByMethod: filterByMethod,
    defaultMethod: defaultMethod, cleanAcct: cleanAcct, validAcct: validAcct };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SarraLogic = Object.assign(root.SarraLogic || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
