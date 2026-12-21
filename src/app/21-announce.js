  // ===== رسائل المشرف لكل المستخدمين =====
  // الرسالة من الخادم (broadcast.get): عنوان ونص منسّق، أهمية (عادي/مهم/عاجل)، وطريقة ظهور (شريط في الرئيسية و/أو نافذة عند الفتح).
  // تُجلب كل 10 دقائق على الأكثر، وفوراً عند وصول إشعار الهاتف أو الضغط عليه. التنسيق يُبنى بعناصر DOM (بلا innerHTML).
  // sarra.bc.x = رسالة أخفى المستخدم شريطها (نفس مفتاح الإصدارات القديمة)، sarra.bc.read = رسالة قرأ نافذتها وضغط «فهمت».
  P2P_ERRORS.NO_DEVICE = 'هاتفك ما مسجّل للإشعارات. فعّل الإشعارات من الإعدادات وافتح التطبيق مرة، ثم جرّب';
  var bcAt = 0, bcCur = null, bcWant = 0;
  var AL = SarraLogic;
  function bcGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function bcSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function bcShow(b) {
    var n = AL.annNormalize(b); bcCur = n;
    var on = AL.bannerOn(n, bcGet('sarra.bc.x'), bcGet('sarra.bc.read'));
    $('bc-card').hidden = !on;
    if (on) {
      var lv = AL.ANN_LEVELS[n.level];
      $('bc-card').setAttribute('data-level', n.level);
      $('bc-tag').textContent = lv.tag;
      $('bc-title').hidden = !n.title; $('bc-title').textContent = n.title;
      $('bc-text').textContent = AL.annPreview(n, n.title ? 110 : 160);
      $('bc-more').hidden = !AL.annIsLong(n);
      $('bc-more').onclick = function () { annOpen(n, false); };
      // العاجل: الشريط لا يُخفى قبل قراءة الرسالة كاملة
      var lock = n.level === 'critical' && bcGet('sarra.bc.read') !== n.id;
      $('bc-x').hidden = lock;
      $('bc-x').onclick = function () { bcSet('sarra.bc.x', n.id); $('bc-card').hidden = true; };
    }
    if (AL.popupDue(n, bcGet('sarra.bc.read'))) annSoon(n);
  }
  async function bcCheck(force) {
    if (!P2P_URL || (!force && Date.now() - bcAt < 600000)) return;
    bcAt = Date.now();
    try { var r = await p2p('broadcast.get', {}, true); state.broadcast = r.broadcast; bcShow(r.broadcast); } catch (e) {}
  }
  // النافذة تنتظر حتى تكون الرئيسية ظاهرة ولا نافذة أخرى مفتوحة (الجديد في صُرّة، استلام تحويلة، تأكيد…)
  function annSoon(n) {
    var my = ++bcWant, tries = 0;
    (function go() {
      if (my !== bcWant || !bcCur || bcCur.id !== n.id) return;
      if (!AL.popupDue(bcCur, bcGet('sarra.bc.read')) || $('ann-sheet').classList.contains('show')) return; // قُرئت أو مفتوحة الآن
      var busy = !core.isUnlocked() || !$('s-home').classList.contains('active') || document.querySelector('.sheet-bg.show, .celebrate.show, #intro-sheet.show');
      if (!busy) return annOpen(n, true);
      if (++tries < 40) setTimeout(go, 1500);
    })();
  }
  function annDate(iso) {
    var t = Date.parse(iso || ''); if (!isFinite(t)) return '';
    try { return new Date(t).toLocaleString('ar', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; }
  }
  function annParts(box, parts) { parts.forEach(function (p) { box.appendChild(p.b ? el('b', null, p.s) : document.createTextNode(p.s)); }); }
  function annRender(box, body) {
    box.textContent = '';
    AL.parseBody(body).forEach(function (b) {
      if (b.t === 'ul') { var ul = el('ul'); b.items.forEach(function (it) { var li = el('li'); annParts(li, it); ul.appendChild(li); }); box.appendChild(ul); return; }
      var e = el(b.t === 'h' ? 'h3' : 'p'); annParts(e, b.parts); box.appendChild(e);
    });
  }
  // fromPopup: فُتحت تلقائياً (تُسجَّل مقروءة عند «فهمت»). preview: معاينة المشرف (لا تُسجَّل)
  function annOpen(n, fromPopup, preview) {
    if (!n) return;
    var crit = n.level === 'critical', lv = AL.ANN_LEVELS[n.level];
    $('ann-box').setAttribute('data-level', n.level);
    $('ann-tag').textContent = preview ? 'معاينة · ' + lv.tag : lv.tag;
    $('ann-title').textContent = n.title || 'رسالة من صُرّة';
    $('ann-date').textContent = annDate(n.at);
    annRender($('ann-body'), n.body);
    $('ann-body').scrollTop = 0;
    $('ann-ok').textContent = crit ? 'قرأت وفهمت' : 'فهمت';
    $('ann-ok').onclick = function () {
      $('ann-sheet').classList.remove('show');
      if (preview) return;
      bcSet('sarra.bc.read', n.id);
      if (bcCur && bcCur.id === n.id) bcShow(state.broadcast); // العاجل: يُسمح بإخفاء شريطه بعد القراءة
    };
    // العاجل لا يُقفل بالضغط خارجه: لا بد من الزر
    $('ann-sheet').onclick = function (e) { if (e.target === this && !crit) $('ann-ok').click(); };
    $('ann-sheet').dataset.crit = crit ? '1' : ''; // العاجل (والمعاينة بتاعتو) ما يتقفل بزر الرجوع، زي ما بيشوفو المستخدم
    $('ann-sheet').classList.add('show');
    setTimeout(function () { $('ann-ok').focus({ preventScroll: true }); }, 60);
  }
  // من إشعار الهاتف: نجلب الرسالة ونفتحها كاملة (المحفظة المقفولة تنتظر فتح القفل)
  async function annFromPush(id, open) {
    await bcCheck(true);
    if (!open || !bcCur || (id && bcCur.id !== id)) return;
    var go = function (k) { if (core.isUnlocked()) { if (!$('ann-sheet').classList.contains('show')) annOpen(bcCur, true); } else if (k < 120) setTimeout(function () { go(k + 1); }, 700); };
    setTimeout(function () { go(0); }, 600);
  }
  function annPushData(n) { var d = n && (n.data || (n.notification && n.notification.data)) || {}; var m = (n && n.notification) || n || {}; return d.kind === 'bc' ? { id: /^[\w-]{1,32}$/.test(String(d.id || '')) ? String(d.id) : '', title: String(m.title || ''), body: String(m.body || '') } : null; }
  // إشعار المشرف وصل والتطبيق مفتوح: أندرويد ما بيعرضو في الشريط (التطبيق في الواجهة)، فنعرضو نحن.
  // التجربة (test-…): نفس الإشعار في شريط الهاتف عبر إشعار محلي، عشان المشرف يشوف شكلو بالضبط. الرسالة الحقيقية: شريط/نافذة داخل التطبيق.
  async function annForeground(bc) {
    if (!/^test-/.test(bc.id)) return annFromPush(bc.id, false);
    var LN = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications;
    try {
      if (!LN) throw 0;
      await LN.schedule({ notifications: [{ id: Math.floor(Date.now() / 1000) % 1e9, title: bc.title || 'صُرّة', body: bc.body || '', channelId: 'news', extra: { kind: 'bc', id: bc.id } }] });
      toast('وصل إشعار التجربة لهاتفك. شوف شريط الإشعارات');
    } catch (e) { toast('وصل إشعار التجربة: ' + (bc.title || 'صُرّة')); }
  }

  // ===== لوحة المشرف: كتابة الرسالة =====
  var AD = { lv: 'info', show: ['banner'], push: false, tg: 'all', h: 24 };
  function admDraft() { return { title: $('adm-bc-title').value.trim(), body: $('adm-bc-text').value.trim(), level: AD.lv, show: AD.show.slice(), hours: AD.h }; }
  function admPick(groupId, attr, val) {
    document.querySelectorAll('#' + groupId + ' [data-' + attr + ']').forEach(function (x) { var on = x.getAttribute('data-' + attr) === String(val); x.classList.toggle('on', on); if (x.hasAttribute('role')) x.setAttribute('aria-checked', on ? 'true' : 'false'); });
  }
  // تنبيه داخل اللوحة نفسها (بدل رسالة عائمة): يظهر تحت أزرار الظهور ثواني ويرجع الشرح العادي
  var admHintT = 0;
  function admShowHint(t) { var n = $('adm-bc-lv-note'); n.textContent = t; n.classList.add('warn'); clearTimeout(admHintT); admHintT = setTimeout(admShowSync, 3500); }
  function admShowSync() {
    $('adm-bc-lv-note').classList.remove('warn');
    if (AD.lv === 'critical' && AD.show.indexOf('popup') < 0) AD.show.push('popup');
    document.querySelectorAll('#adm-bc-show [data-show]').forEach(function (x) { var on = AD.show.indexOf(x.dataset.show) >= 0; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $('adm-bc-lv-note').textContent = AD.lv === 'critical' ? 'العاجل يفتح نافذة لا تُقفل إلا بزر «قرأت وفهمت»، وشريطه ما يختفي قبل القراءة.' : AD.lv === 'important' ? 'المهم يظهر بلون برتقالي لافت.' : 'الشريط يقدر المستخدم يخفيه. النافذة تظهر مرة واحدة عند فتح التطبيق.';
  }
  document.querySelectorAll('#adm-bc-lv [data-lv]').forEach(function (b) { b.onclick = function () { AD.lv = b.dataset.lv; admPick('adm-bc-lv', 'lv', AD.lv); admShowSync(); admPv(); }; });
  document.querySelectorAll('#adm-bc-show [data-show]').forEach(function (b) {
    b.onclick = function () {
      var k = b.dataset.show, i = AD.show.indexOf(k);
      if (i >= 0) { if (AD.show.length === 1) return admShowHint('لازم طريقة ظهور واحدة على الأقل، فاختر التانية أولاً لو داير تغيّر.'); if (k === 'popup' && AD.lv === 'critical') return admShowHint('العاجل بيظهر نافذة دائماً، فالنافذة ما بتتشال.'); AD.show.splice(i, 1); } else AD.show.push(k);
      admShowSync(); admPv();
    };
  });
  document.querySelectorAll('#adm-bc-tg [data-tg]').forEach(function (b) { b.onclick = function () { AD.tg = b.dataset.tg; admPick('adm-bc-tg', 'tg', AD.tg); admTgNote(); }; });
  document.querySelectorAll('[data-bch]').forEach(function (b) { b.onclick = function () { AD.h = Number(b.dataset.bch); admPick('adm-bc-h', 'bch', AD.h); }; });
  $('adm-bc-push').onclick = function () { AD.push = !AD.push; this.setAttribute('aria-checked', AD.push ? 'true' : 'false'); $('adm-bc-push-opts').hidden = !AD.push; if (AD.push) admTgCounts(); else $('adm-bc-tg-note').hidden = true; };
  function admCount() { var n = $('adm-bc-text').value.length; $('adm-bc-count').textContent = n + ' / 3000'; $('adm-bc-count').classList.toggle('near', n > 2700); admPv(); }
  $('adm-bc-text').addEventListener('input', admCount);
  $('adm-bc-title').addEventListener('input', function () { admPv(); });
  // معاينة حية للشريط كما سيظهر في الرئيسية (تظهر لو الشريط من طرق الظهور، أو الرسالة عاجلة)
  function admPv() {
    var d = admDraft(), n = AL.annNormalize({ id: 'pv', title: d.title, body: d.body, level: d.level, show: d.show });
    var on = !!n && n.body.length >= 1 && (d.show.indexOf('banner') >= 0 || d.level === 'critical');
    $('adm-bc-pvbox').hidden = !on; if (!on) return;
    $('adm-bc-pv').setAttribute('data-level', n.level); $('adm-pv-tag').textContent = AL.ANN_LEVELS[n.level].tag;
    $('adm-pv-title').hidden = !n.title; $('adm-pv-title').textContent = n.title;
    $('adm-pv-text').textContent = AL.annPreview(n, n.title ? 110 : 160); $('adm-pv-more').hidden = !AL.annIsLong(n);
  }
  // عدد من سيصلهم إشعار الهاتف لكل فئة (يظهر جنب كل اختيار قبل الإرسال)
  var admTgN = {};
  async function admTgCounts() {
    ['all', 'verified', 'ads'].forEach(async function (k) {
      try { var c = await p2p('admin.broadcast.count', { target: k }); admTgN[k] = c; var e = document.querySelector('[data-tgn="' + k + '"]'); if (e) e.textContent = '(' + c.devices + ')'; admTgNote(); } catch (e) {}
    });
  }
  function admTgNote() { var c = admTgN[AD.tg], n = $('adm-bc-tg-note'); if (!AD.push || !c) return; n.hidden = false; n.textContent = 'الإشعار بيصل ' + c.users + ' مستخدم على ' + c.devices + ' جهاز (' + TG_NAME[AD.tg] + '). الرقم بين القوسين = عدد الأجهزة.'; }
  // أزرار التنسيق: تلف المحدد بـ ** أو تضيف بادئة لأول السطر
  document.querySelectorAll('.adm-fmt').forEach(function (b) {
    b.onclick = function () {
      var t = $('adm-bc-text'), a = t.selectionStart || 0, z = t.selectionEnd || 0, v = t.value;
      if (b.dataset.fmt === 'b') { var sel = v.slice(a, z) || 'نص مهم'; t.value = v.slice(0, a) + '**' + sel + '**' + v.slice(z); t.setSelectionRange(a + 2, a + 2 + sel.length); }
      else { var ls = v.lastIndexOf('\n', a - 1) + 1, pre = b.dataset.fmt === 'li' ? '- ' : '# '; t.value = v.slice(0, ls) + pre + v.slice(ls); t.setSelectionRange(a + pre.length, a + pre.length); }
      t.focus(); admCount();
    };
  });
  function admValid(d) {
    if (d.body.length < 3) { toast('اكتب نص الرسالة', true); return false; }
    return true;
  }
  var TG_NAME = { all: 'كل المستخدمين', verified: 'الموثّقين', ads: 'أصحاب الإعلانات النشطة' };
  function admNow(b, pr) {
    if (!b) { $('adm-bc-now').textContent = 'لا توجد رسالة منشورة.'; return; }
    var n = AL.annNormalize(b), lv = AL.ANN_LEVELS[n.level];
    var s = 'المنشورة الآن (' + lv.name + '، ' + n.show.map(function (x) { return x === 'popup' ? 'نافذة' : 'شريط'; }).join(' + ') + '): ' + (n.title || AL.annPreview(n, 80));
    if (n.until) s += ' · حتى ' + annDate(n.until);
    var p = pr || b.push;
    if (p) s += '\nإشعار الهاتف (' + (TG_NAME[p.target] || 'الكل') + '): وصل ' + p.sent + ' من ' + p.devices + ' جهاز' + (p.failed ? '، تعذّر ' + p.failed : '') + (p.gone ? '، ' + p.gone + ' جهاز حُذف منه التطبيق' : '');
    $('adm-bc-now').textContent = s;
  }
  state.annAdmNow = admNow;
  $('adm-bc-preview').onclick = function () {
    var d = admDraft(); if (!admValid(d)) return;
    annOpen(AL.annNormalize({ id: 'preview', title: d.title, body: d.body, level: d.level, show: d.show, at: new Date().toISOString() }), false, true);
  };
  $('adm-bc-test').onclick = async function () {
    var d = admDraft(); if (!admValid(d)) return;
    // الخادم بيرسل بعد 10 ثواني: تطلع من التطبيق وتشوف الإشعار في الشريط زي ما بيشوفو المستخدمين.
    // لو فضلت جوه التطبيق، بنعرضو نحن كإشعار محلي (annForeground)، لأن أندرويد ما بيعرضو والتطبيق قدّامك.
    var btn = this; btn.disabled = true; btn.textContent = 'بنجهّز هاتفك…';
    // أولاً: نسجّل رمز هذا الجهاز من جديد، عشان التجربة تمشي لجهازك الحالي ما لرمز قديم
    var reg = await pushRefresh();
    if (!reg && PN) { btn.disabled = false; btn.textContent = 'تجربة على هاتفي'; return toast('تعذّر تجهيز هاتفك للإشعارات. اتأكد إن إشعارات صُرّة شغالة في الهاتف وإنك متصل بالإنترنت، وجرّب تاني', true); }
    btn.textContent = 'بيوصل بعد 10 ثواني…';
    toast('الإشعار بيوصل هاتفك بعد 10 ثواني. اطلع من التطبيق عشان تشوفو زي المستخدمين');
    try {
      var r = await p2p('admin.broadcast.test', { title: d.title, body: d.body, level: d.level, delay: 10 });
      // نتيجة Firebase الحقيقية لكل جهاز مسجّل باسمك
      var m = 'Firebase استلم الإشعار لـ ' + r.sent + ' من ' + r.devices + ' جهاز';
      if (r.gone) m += '، و' + r.gone + ' جهاز قديم اتشال';
      if (r.failed) m += '، وتعذّر ' + r.failed;
      toast(r.sent ? m : 'Firebase ما قبل الإشعار لأي جهاز. افتح التطبيق مرة تانية وجرّب', !r.sent);
      $('adm-bc-tg-note').hidden = false; $('adm-bc-tg-note').textContent = 'آخر تجربة: ' + m + '.';
    } catch (e) { toast(p2pErr(e), true); }
    btn.disabled = false; btn.textContent = 'تجربة على هاتفي';
  };
  $('adm-bc-go').onclick = async function () {
    var d = admDraft(); if (!admValid(d)) return;
    var lv = AL.ANN_LEVELS[d.level], msg = 'نشر هذه الرسالة لكل المستخدمين داخل التطبيق؟\n\n' + (d.title ? d.title + '\n' : '') + AL.annPreview({ body: d.body }, 160) +
      '\n\nالأهمية: ' + lv.name + ' · الظهور: ' + d.show.map(function (x) { return x === 'popup' ? 'نافذة' : 'شريط'; }).join(' + ');
    if (AD.push) {
      try { var c = await p2p('admin.broadcast.count', { target: AD.tg }); msg += '\n\nإشعار الهاتف يصل ' + c.users + ' مستخدم (' + c.devices + ' جهاز) من ' + TG_NAME[AD.tg] + '.'; }
      catch (e) { return toast(p2pErr(e), true); }
    }
    if (!(await askConfirm(msg, false, AD.push ? 'نشر وإرسال' : 'نشر'))) return;
    var btn = this; btn.disabled = true;
    try {
      var p = { title: d.title, body: d.body, text: d.body, level: d.level, show: d.show, hours: d.hours };
      if (AD.push) { p.push = true; p.target = AD.tg; }
      var r = await p2p('admin.broadcast', p);
      toast(r.push ? 'نُشرت الرسالة ووصل الإشعار ' + r.push.sent + ' جهاز' : 'نُشرت الرسالة');
      admNow(r.broadcast, r.push); bcCheck(true);
    } catch (e) { toast(p2pErr(e), true); }
    btn.disabled = false;
  };
  $('adm-bc-clear').onclick = async function () {
    if (!(await askConfirm('حذف الرسالة الحالية من عند كل المستخدمين؟'))) return;
    try { await p2p('admin.broadcast', { body: '', text: '' }); toast('حُذفت الرسالة'); admNow(null); bcCheck(true); } catch (e) { toast(p2pErr(e), true); }
  };
  admShowSync();

  // ===== لوحة الأدمن: شريط الأقسام (ينقل للقسم ويضيء القسم الظاهر) =====
  function admNavMark(k) { document.querySelectorAll('#adm-nav [data-go-sec]').forEach(function (b) { var on = b.dataset.goSec === k; b.classList.toggle('on', on); if (on) { b.setAttribute('aria-current', 'true'); } else b.removeAttribute('aria-current'); }); }
  document.querySelectorAll('#adm-nav [data-go-sec]').forEach(function (b) {
    b.onclick = function () { var s = $('adm-sec-' + b.dataset.goSec); if (s) { admNavMark(b.dataset.goSec); s.scrollIntoView({ behavior: 'smooth', block: 'start' }); } };
  });
  if (window.IntersectionObserver) {
    var admSeen = {};
    var admIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { admSeen[e.target.dataset.sec] = e.isIntersecting ? e.boundingClientRect.top : null; });
      var best = null, bt = Infinity; Object.keys(admSeen).forEach(function (k) { var t = admSeen[k]; if (t !== null && t < bt && t > -window.innerHeight) { bt = t; best = k; } });
      if (best) admNavMark(best);
    }, { rootMargin: '-110px 0px -55% 0px' });
    document.querySelectorAll('.adm-sec').forEach(function (s) { admIO.observe(s); });
  }
