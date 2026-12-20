// رسائل المشرف داخل التطبيق: تنسيق بسيط آمن (بلا HTML) وقرار متى تظهر النافذة.
// منطق صافٍ بلا واجهة: يعمل في المتصفح (window.SarraLogic) وفي Node (require) للاختبار.
// التنسيق: سطر فارغ = فقرة جديدة، «# » عنوان فرعي، «- » أو «• » نقطة، **نص** عريض. أي شيء آخر نص عادي.
(function (root) {
  'use strict';
  var LEVELS = {
    info: { name: 'عادي', tag: 'إعلان' },
    important: { name: 'مهم', tag: 'مهم' },
    critical: { name: 'عاجل', tag: 'تنبيه عاجل' }
  };
  function inline(s) {
    var out = [], re = /\*\*([^*]+)\*\*/g, last = 0, m;
    while ((m = re.exec(s))) { if (m.index > last) out.push({ b: false, s: s.slice(last, m.index) }); out.push({ b: true, s: m[1] }); last = re.lastIndex; }
    if (last < s.length) out.push({ b: false, s: s.slice(last) });
    return out.length ? out : [{ b: false, s: '' }];
  }
  // كتل: { t: 'h' | 'p' | 'ul', parts } و ul تحمل items (كل عنصر parts)
  function parseBody(body) {
    var lines = String(body || '').replace(/\r\n?/g, '\n').split('\n'), blocks = [], para = null, list = null;
    function flush() { if (para) { blocks.push({ t: 'p', parts: inline(para.join('\n')) }); para = null; } if (list) { blocks.push(list); list = null; } }
    lines.forEach(function (raw) {
      var l = raw.trim();
      if (!l) return flush();
      var h = l.match(/^#{1,3}\s+(.+)$/), li = l.match(/^[-•*]\s+(.+)$/);
      if (h) { flush(); blocks.push({ t: 'h', parts: inline(h[1]) }); return; }
      if (li) { if (para) { blocks.push({ t: 'p', parts: inline(para.join('\n')) }); para = null; } if (!list) list = { t: 'ul', items: [] }; list.items.push(inline(li[1])); return; }
      if (list) { blocks.push(list); list = null; }
      (para = para || []).push(l);
    });
    flush();
    return blocks;
  }
  function plainBody(body) {
    return parseBody(body).map(function (b) {
      var j = function (ps) { return ps.map(function (p) { return p.s; }).join(''); };
      return b.t === 'ul' ? b.items.map(function (it) { return '• ' + j(it); }).join('\n') : j(b.parts);
    }).join('\n');
  }
  // رسالة الخادم (الشكل الجديد v2، أو القديم {id, text}) ← شكل موحد للعرض
  function normalize(b) {
    if (!b || !b.id || !(b.body || b.text)) return null;
    var lv = LEVELS[b.level] ? b.level : 'info';
    var show = Array.isArray(b.show) && b.show.length ? b.show.filter(function (s) { return s === 'banner' || s === 'popup'; }) : ['banner'];
    if (lv === 'critical' && show.indexOf('popup') < 0) show.push('popup');
    return { id: String(b.id), title: String(b.title || ''), body: String(b.body || b.text), level: lv, show: show, at: b.at || null, until: b.until || null };
  }
  // الشريط: يظهر إن كان من أشكال الرسالة ولم يُخفه المستخدم. العاجل لا يُخفى قبل قراءته في النافذة.
  function bannerOn(n, hiddenId, readId) {
    if (!n) return false;
    var asBanner = n.show.indexOf('banner') >= 0 || (n.level === 'critical' && readId !== n.id);
    return asBanner && hiddenId !== n.id;
  }
  // النافذة: مرة واحدة لكل رسالة (حتى يضغط «فهمت»)
  function popupDue(n, readId) { return !!n && n.show.indexOf('popup') >= 0 && readId !== n.id; }
  // معاينة الشريط: أول فقرة بنص عادي، مقصوصة
  function preview(n, max) {
    var t = plainBody(n.body).replace(/\s*\n\s*/g, ' ').trim(); max = max || 140;
    return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  }
  function isLong(n) { return !!n && (plainBody(n.body).length > 140 || /\n/.test(n.body.trim()) || !!n.title); }
  var api = { ANN_LEVELS: LEVELS, parseBody: parseBody, plainBody: plainBody, annNormalize: normalize, bannerOn: bannerOn, popupDue: popupDue, annPreview: preview, annIsLong: isLong };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SarraLogic = Object.assign(root.SarraLogic || {}, api);
})(typeof window !== 'undefined' ? window : globalThis);
