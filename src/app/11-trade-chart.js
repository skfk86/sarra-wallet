  // ===== الشارت: TradingView Lightweight Charts (مكتبة مفتوحة المصدر Apache-2.0، محمّلة محلياً من src/vendor، بلا اتصال خارجي) =====
  // السحب والتكبير بإصبعين وعجلة الفأرة والمؤشر المتقاطع تتولاها المكتبة نفسها، بسلاسة 60 إطاراً في الثانية.
  // TR.kl يبقى مصدر البيانات الوحيد: البث اللحظي والاستطلاع والتحميل يحدّثونه ثم يستدعون drawCandles().
  var LC = { chart: null, cs: null, ls: null, vs: null, ma: [], key: '', n: 0, first: 0, theme: '' };
  // تفضيلات العرض على الجهاز: نوع الشارت (شموع/خط) وإظهار المتوسطات
  var LCP = (function () { try { return JSON.parse(localStorage.getItem('sarra.chart') || '{}') || {}; } catch (e) { return {}; } })();
  function lcSave() { try { localStorage.setItem('sarra.chart', JSON.stringify(LCP)); } catch (e) {} }
  var UP = '#16A37A', DN = '#E5484D', MA_DEF = [[7, '#f0b90b'], [25, '#8b5cf6'], [99, '#3b82f6']];
  // المكتبة تعرض الوقت بتوقيت UTC، فنزيح الطوابع لتوقيت الجهاز
  function lcT(t) { return Math.floor(t / 1000) - new Date(t).getTimezoneOffset() * 60; }
  function lcBar(k) { return { time: lcT(k.t), open: k.o, high: k.h, low: k.l, close: k.c }; }
  function lcVol(k) { return { time: lcT(k.t), value: k.v || 0, color: k.c >= k.o ? 'rgba(22,163,122,.28)' : 'rgba(229,72,77,.28)' }; }
  function lcColors() {
    var cs = getComputedStyle(document.documentElement), g = function (n, d) { return cs.getPropertyValue(n).trim() || d; };
    var dark = document.documentElement.getAttribute('data-theme') !== 'light';
    return { bg: g('--s1', '#fff'), tx: g('--mu', '#8b99a8'), grid: g('--div', '#e5e7eb'), fg: g('--tx', '#111'), wm: dark ? 'rgba(255,255,255,.05)' : 'rgba(15,23,32,.05)' };
  }
  function lcInit() {
    var box = $('pr-cv'); if (LC.chart || !window.LightweightCharts || !box.offsetWidth) return !!LC.chart;
    var L = window.LightweightCharts, c = lcColors();
    LC.chart = L.createChart(box, {
      autoSize: true,
      layout: { background: { type: 'solid', color: c.bg }, textColor: c.tx, fontSize: 10, fontFamily: 'system-ui,sans-serif', attributionLogo: true },
      watermark: { visible: true, text: (TR.sym || '') + '/USDT', fontSize: 30, fontStyle: '800', color: c.wm, horzAlign: 'center', vertAlign: 'center' },
      grid: { vertLines: { visible: false }, horzLines: { color: c.grid, style: 2 } },
      rightPriceScale: { visible: false, borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.24 } }, // المحور يُرسم عائماً فوق الشارت (lcAxis) فيأخذ الشارت العرض كاملاً
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 12, barSpacing: 7, minBarSpacing: 1.5, maxBarSpacing: 30 },
      crosshair: { mode: L.CrosshairMode.Normal, vertLine: { labelBackgroundColor: c.fg, color: c.tx, width: 1, style: 3 }, horzLine: { labelVisible: false, color: c.tx, width: 1, style: 3 } },
      localization: { priceFormatter: fp, locale: 'ar-u-nu-latn' },
      kineticScroll: { touch: true, mouse: false }
    });
    LC.theme = JSON.stringify(c);
    var pf = { type: 'custom', formatter: fp, minMove: 1e-10 };
    // هامش علوي وسفلي يدوي (المحور مخفي فلا تُطبَّق scaleMargins): الشموع فوق منطقة الحجم ولا تلمس الحافة
    var asp = function (orig) { var r = orig(); if (r && r.priceRange) { var lo = r.priceRange.minValue, hi = r.priceRange.maxValue, d = (hi - lo) || hi * 0.01; r.priceRange = { minValue: lo - d * 0.42, maxValue: hi + d * 0.1 }; } return r; };
    LC.vs = LC.chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    LC.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    LC.ma = MA_DEF.map(function (m) { return LC.chart.addLineSeries({ color: m[1], lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: pf, autoscaleInfoProvider: asp }); });
    LC.cs = LC.chart.addCandlestickSeries({ upColor: UP, downColor: DN, borderVisible: false, wickUpColor: UP, wickDownColor: DN, priceFormat: pf, priceLineStyle: 2, autoscaleInfoProvider: asp });
    LC.ls = LC.chart.addAreaSeries({ lineColor: '#16A37A', topColor: 'rgba(22,163,122,.32)', bottomColor: 'rgba(22,163,122,.02)', lineWidth: 2, crosshairMarkerRadius: 5, crosshairMarkerBorderColor: '#fff', crosshairMarkerBackgroundColor: '#16A37A', priceFormat: pf, priceLineStyle: 2, autoscaleInfoProvider: asp });
    lcMode();
    // لمس الشارت: قراءة الشمعة تحت الإصبع (OHLC وتاريخها)؛ الابتعاد يعيد آخر شمعة
    LC.chart.subscribeCrosshairMove(function (p) {
      var k = p && p.time != null && p.logical != null && TR.kl ? TR.kl[Math.round(p.logical)] : null;
      TR.hover = k ? Math.round(p.logical) : null; lcOhlc(k); LC.cy = k && p.point ? p.point.y : null; lcAxis();
    });
    // الوصول لأول الشارت بالسحب: نحمّل شموعاً أقدم
    LC.chart.timeScale().subscribeVisibleLogicalRangeChange(function (r) { if (r && r.from < 10) loadOlder(); lcHlPos(); lcAxis(); lcHiLo(); });
    LC.chart.subscribeCrosshairMove(lcHlPos); new ResizeObserver(function () { lcHlPos(); lcAxis(); }).observe(box);
    box.addEventListener('dblclick', function () { if (TR.kl) LC.chart.timeScale().setVisibleLogicalRange({ from: TR.kl.length - 60, to: TR.kl.length + 12 }); }); // نقرتان: العودة لآخر سعر
    return true;
  }
  function lcMa(full) {
    var closes = TR.kl.map(function (k) { return k.c; });
    MA_DEF.forEach(function (m, i) {
      var a = sma(closes, m[0]);
      if (full) LC.ma[i].setData(TR.kl.map(function (k, j) { return a[j] == null ? { time: lcT(k.t) } : { time: lcT(k.t), value: a[j] }; }));
      else { var j = a.length - 1; if (a[j] != null) LC.ma[i].update({ time: lcT(TR.kl[j].t), value: a[j] }); }
    });
  }
  function lcOhlc(k) {
    // الشموع قد تكون مصفّرة (فتح عملة أخرى) والمؤشر فوق الشارت: لا شيء نعرضه بعد
    var hv = !!k; k = k || (TR.kl && TR.kl[TR.kl.length - 1]); if (!k) return;
    var o = $('pr-ohlc'), ch = (k.c - k.o) / k.o * 100; o.textContent = '';
    [['O', fp(k.o)], ['H', fp(k.h)], ['L', fp(k.l)], ['C', fp(k.c)]].forEach(function (p) { var sp = el('span', null, p[0] + ' '); sp.appendChild(el('b', null, p[1])); o.appendChild(sp); });
    o.appendChild(el('span', 'color:' + (ch >= 0 ? UP : DN) + ';font-weight:700', (ch >= 0 ? '+' : '') + ch.toFixed(2) + '%'));
    if (hv) o.appendChild(el('span', null, new Date(k.t).toLocaleString('ar-u-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
  }
  // أعلى وأدنى سعر في الجزء الظاهر: علامتان على الشمعتين نفسيهما
  var hlQ = 0;
  function lcHiLo() {
    clearTimeout(hlQ); hlQ = setTimeout(function () {
      if (!LC.chart || !TR.kl || !TR.kl.length) return;
      var r = LC.chart.timeScale().getVisibleLogicalRange(); if (!r) return;
      var a = Math.max(0, Math.ceil(r.from)), b = Math.min(TR.kl.length - 1, Math.floor(r.to)), hi = -1, lo = -1;
      for (var i = a; i <= b; i++) { if (hi < 0 || TR.kl[i].h > TR.kl[hi].h) hi = i; if (lo < 0 || TR.kl[i].l < TR.kl[lo].l) lo = i; }
      LC.hlI = hi >= 0 ? [hi, lo] : null; lcHlPos();
      LC.hl = hi >= 0 ? [TR.kl[hi].h, TR.kl[lo].l] : null;
    }, 120);
  }
  // وضع العلامتين فوق الشارت: خط قصير من الشمعة إلى الرقم، والرقم يتجه للداخل قرب الحواف فلا يُقصّ أبداً
  function lcHlPos() {
    var box = $('pr-hl'); if (!box) return;
    if (!LC.chart || !LC.hlI || LCP.line || !TR.kl || !TR.kl.length) { box.textContent = ''; return; } // TR.kl يُصفَّر عند مغادرة شاشة الزوج، وResizeObserver قد يعمل بعدها
    var W = $('pr-cv').clientWidth; box.textContent = '';
    [[LC.hlI[0], 'h', 1], [LC.hlI[1], 'l', 0]].forEach(function (z) {
      var k = TR.kl[z[0]]; if (!k) return; var x = LC.chart.timeScale().logicalToCoordinate(z[0]), y = LC.cs.priceToCoordinate(k[z[1]]);
      if (x == null || y == null) return;
      var right = x < W / 2, d = el('div'); d.className = 'pr-hlm ' + (right ? 'r' : 'l');
      d.style.top = Math.round(y) + 'px'; d.style[right ? 'left' : 'right'] = Math.round(right ? x : $('pr-cv').clientWidth - x) + 'px';
      d.appendChild(el('i')); d.appendChild(el('span', null, fp(k[z[1]]))); box.appendChild(d);
    });
  }
  // المحور العائم: أسعار الشبكة على يمين الشارت فوق الرسم، ووسم السعر الحالي، وسعر المؤشر، و«سعر التكلفة» يساراً
  function niceStep(r) { var e = Math.pow(10, Math.floor(Math.log10(r))), f = r / e; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * e; }
  function lcAxis() {
    var box = $('pr-ax'); if (!box || !LC.chart || !TR.kl || !TR.kl.length) return;
    var ser = LCP.line ? LC.ls : LC.cs, H = $('pr-cv').clientHeight - LC.chart.timeScale().height(), d = '';
    var top = ser.coordinateToPrice(10), bot = ser.coordinateToPrice(H * 0.74); box.textContent = '';
    var tag = function (cls, y, txt, sub) {
      if (y == null || y < 6 || y > H - 6) return null;
      var t = el('div'); t.className = 'pr-axt ' + cls; t.style.top = Math.round(y) + 'px';
      if (sub) t.appendChild(el('small', null, sub)); t.appendChild(el('span', null, txt)); box.appendChild(t); return t;
    };
    if (top != null && bot != null && top > bot) {
      var st = niceStep((top - bot) / 5);
      for (var v = Math.ceil(bot / st) * st; v <= top; v += st) tag('g', ser.priceToCoordinate(v), fp(v));
    }
    var last = TR.kl[TR.kl.length - 1], ly = ser.priceToCoordinate(last.c);
    tag('now ' + (last.c >= last.o ? 'up' : 'dn'), ly, fp(last.c));
    if (LC.avg) tag('cost', ser.priceToCoordinate(LC.avg), fp(LC.avg), 'سعر التكلفة');
    if (LC.cy != null) { var cp = ser.coordinateToPrice(LC.cy); if (cp != null) tag('cross', LC.cy, fp(cp)); }
  }
  // شموع أو خط، والمتوسطات تظهر أو تُخفى
  function lcMode() {
    if (!LC.chart) return;
    LC.cs.applyOptions({ visible: !LCP.line }); LC.ls.applyOptions({ visible: !!LCP.line });
    LC.ma.forEach(function (s) { s.applyOptions({ visible: !!LCP.ma }); });
    document.querySelectorAll('#pr-ct button').forEach(function (b) { b.classList.toggle('on', (b.dataset.ct === 'line') === !!LCP.line); });
    $('pr-ma').classList.toggle("on", !!LCP.ma); $("pr-leg").hidden = !LCP.ma; lcHiLo();
  }
  document.querySelectorAll('#pr-ct button').forEach(function (b) { b.onclick = function () { LCP.line = b.dataset.ct === 'line'; lcSave(); lcMode(); }; });
  $('pr-ma').onclick = function () { LCP.ma = !LCP.ma; lcSave(); lcMode(); };
  // ملء الشاشة: الشارت وحده بكامل الهاتف (والرجوع يغلقه)
  $('pr-fs').onclick = function () { var c = document.querySelector('.pr-chart'), on = !c.classList.contains('fs'); c.classList.toggle('fs', on); document.body.classList.toggle('chart-fs', on); this.setAttribute('aria-pressed', on ? 'true' : 'false'); };
  // ارتفاع الشارت: يملأ ما تبقى من الشاشة حتى شريط الشراء/البيع (بين 340 و640 بكسل)،
  // فيظهر الشارت كاملاً بمحور الوقت دون تمرير. وضع ملء الشاشة يتولاه CSS.
  function prFit() {
    var w = document.querySelector('#s-pair .pr-cv-wrap'), bar = document.querySelector('.pr-bar');
    if (!w || !w.offsetParent || w.closest('.pr-chart.fs')) return;
    var top = w.getBoundingClientRect().top + (window.scrollY || 0), b = bar && bar.offsetHeight ? bar.offsetHeight : 80;
    var foot = w.parentNode.getBoundingClientRect().bottom - w.getBoundingClientRect().bottom;
    var h = Math.round(Math.max(340, Math.min(640, window.innerHeight - top - b - Math.max(0, foot) - 10)));
    if (Math.abs(w.offsetHeight - h) > 1) w.style.height = h + 'px';
  }
  window.addEventListener('resize', function () { if (state.stack[state.stack.length - 1] === 'pair') prFit(); });
  // خط «سعر التكلفة»: متوسط سعر شرائك إن كان لديك مركز مفتوح في هذه العملة (يُخفى في وضع الإخفاء).
  // يُستدعى من الرسم ومن عرض المركز: الرصيد يُعاد تحميله بعد الصفقة، فلا يبقى الخط مخفياً حتى تحديث السعر التالي
  function lcCost() {
    if (!LC.chart || !LC.cs) return;
    var c0 = trCoin(TR.sym), pv = c0 && !state.hidden ? trPosView(c0) : null, avg = pv && pv.q > 0 && pv.ps && pv.ps.avg > 0 ? pv.ps.avg : 0;
    if (avg !== LC.avg) { if (LC.pl) LC.cs.removePriceLine(LC.pl); LC.pl = avg ? LC.cs.createPriceLine({ price: avg, color: '#9aa5b1', lineWidth: 1, lineStyle: 1, axisLabelVisible: false, title: '' }) : null; LC.avg = avg; lcAxis(); }
  }
  var drawQ = false;
  function drawCandles() { if (drawQ) return; drawQ = true; (window.requestAnimationFrame || setTimeout)(function () { drawQ = false; drawNow(); }); }
  function drawNow() {
    prFit();
    var kl = TR.kl; if (!kl || !kl.length || !lcInit()) return;
    var c = lcColors(), th = JSON.stringify(c);
    if (th !== LC.theme) { LC.theme = th; LC.chart.applyOptions({ watermark: { color: c.wm }, layout: { background: { type: 'solid', color: c.bg }, textColor: c.tx }, grid: { horzLines: { color: c.grid } }, crosshair: { vertLine: { labelBackgroundColor: c.fg } } }); }
    var key = TR.sym + '|' + TR.tf, ts = LC.chart.timeScale(), grow = kl.length - LC.n;
    if (key === LC.key && kl[0].t === LC.first && (grow === 0 || grow === 1)) {
      // تحديث لحظي: آخر شمعة فقط (أو شمعة جديدة)، دون إعادة رسم الكل
      var k = kl[kl.length - 1]; LC.cs.update(lcBar(k)); LC.vs.update(lcVol(k)); lcMa(false);
    } else {
      var prepend = key === LC.key && LC.n && kl[0].t < LC.first ? kl.length - LC.n : 0, r = prepend ? ts.getVisibleLogicalRange() : null;
      LC.cs.setData(kl.map(lcBar)); LC.vs.setData(kl.map(lcVol)); lcMa(true);
      if (r) ts.setVisibleLogicalRange({ from: r.from + prepend, to: r.to + prepend }); // شموع أقدم أُضيفت في البداية: يبقى المنظر ثابتاً
      else if (key !== LC.key || !LC.n) ts.setVisibleLogicalRange({ from: kl.length - 48, to: kl.length + 10 }); // زوج أو إطار جديد: آخر 48 شمعة بعرض مريح
    }
    LC.ls.setData(kl.map(function (k) { return { time: lcT(k.t), value: k.c }; }));
    if (key !== LC.key) LC.chart.applyOptions({ watermark: { text: TR.sym + '/USDT' } });
    LC.key = key; LC.n = kl.length; LC.first = kl[0].t; lcHiLo();
    lcCost();
    if (TR.hover == null) lcOhlc(null);
    lcAxis();
  }

  // ===== مركز المستخدم (على طريقة منصات التداول) =====
  function plCls(v) { return v > 0 ? 'pl-up' : v < 0 ? 'pl-dn' : ''; }
  function pctTxt(v) { return v == null || !isFinite(v) ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%'; }
  // بيانات مركز عملة: الكمية الفعلية (الأقل بين المشترى والموجود)، والقيمة والربح غير المحقق ونسبة العائد
  function trPosView(c) {
    var ps = trPos(c.sym), held = coinTotal(c), p = trPrice(c.sym);
    var q = ps.qty > 0 ? (held == null ? ps.qty : Math.min(ps.qty, held)) : 0, cost = ps.qty > 0 ? ps.cost * (q / ps.qty) : 0;
    var un = q > 0 && p ? q * p - cost : null;
    var last = trAll().filter(function (t) { return t.sym === c.sym && t.side === 'buy' && t.status !== 'FAILED'; })[0];
    // الشبكات التي عليها رصيد من العملة (الأكبر أولاً): المركز قد يتوزع على أكثر من شبكة، فالبيع يبدأ من الأكبر لا من شبكة آخر شراء
    var nets = trNets(c).map(function (k) { return { k: k, v: balOn(c.sym, k) }; }).filter(function (x) { return x.v != null && x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    return { ps: ps, held: held, p: p, q: q, cost: cost, val: q > 0 && p ? q * p : null, un: un, roi: un != null && cost > 0 ? un / cost * 100 : null,
      net: nets.length ? nets[0].k : last ? last.net : null, nets: nets };
  }
  function trRenderPos() {
    var c = trCoin(TR.sym); if (!c) return;
    lcCost();
    var v = trPosView(c), hid = state.hidden, H = function (x) { return hid ? '••••' : x; };
    $('pr-pos-sym').textContent = c.sym;
    var open = v.q > 0; $('pp-empty').hidden = open; $('pp-card').hidden = !open;
    $('pp-logo').src = coinImg(c); $('pp-pair').textContent = c.sym + '/USDT'; $('pp-net').textContent = v.nets.length > 1 ? v.nets.map(function (x) { return netOf(x.k).name; }).join(' · ') : v.net ? netOf(v.net).name : '—';
    var pl = $('pr-pos-pl'); pl.textContent = H(v.un == null ? '—' : fUsd(v.un, true)); pl.className = 'ltr ' + plCls(v.un);
    var roi = $('pp-roi'); roi.textContent = pctTxt(v.roi); roi.className = 'ltr ' + plCls(v.roi);
    $('pr-pos-q').textContent = H(niceNum(v.q, 8));
    $('pr-pos-v').textContent = H(v.val == null ? '—' : fUsd(v.val));
    $('pr-pos-avg').textContent = H(v.ps.avg ? fp(v.ps.avg) : '—');
    $('pp-mark').textContent = fp(v.p);
    $('pp-cost').textContent = H(v.cost ? fUsd(v.cost) : '—');
    var re = $('pp-real'); re.textContent = H(v.ps.real ? fUsd(v.ps.real, true) : '$0.00'); re.className = 'ltr ' + plCls(v.ps.real);
    // شريط يوضّح بُعد السعر الحالي عن سعر الدخول (حتى ±20%)
    var bi = $('pp-bar-i'), r = v.roi == null ? 0 : Math.max(-20, Math.min(20, v.roi));
    bi.style.background = r >= 0 ? 'var(--up)' : 'var(--dn)'; bi.style.left = r >= 0 ? '50%' : (50 + r * 2.5) + '%'; bi.style.width = Math.abs(r * 2.5) + '%';
    $('pr-pos-note').textContent = v.held && v.held > v.q + 1e-12 ? 'لديك ' + H(niceNum(v.held, 8)) + ' ' + c.sym + ' إجمالاً؛ ما لم يُشترَ من شاشة التداول لا يدخل في حساب الربح.' : '';
    var tl = trAll().filter(function (t) { return t.sym === c.sym; }), box = $('pr-trades');
    $('pp-n').textContent = tl.length; box.textContent = '';
    if (!tl.length) box.appendChild(el('div', null, 'لا صفقات على ' + c.sym + ' بعد')).className = 'pp-empty';
    tl.slice(0, 30).forEach(function (t) { box.appendChild(trRow(t)); });
  }
  document.querySelectorAll('.pp-tabs button').forEach(function (b) {
    b.onclick = function () { document.querySelectorAll('.pp-tabs button').forEach(function (x) { x.classList.toggle('on', x === b); }); $('pp-pos').hidden = b.dataset.pp !== 'pos'; $('pp-hist').hidden = b.dataset.pp !== 'hist'; };
  });
  // بيع سريع من المركز: يفتح أمر البيع بالنسبة المختارة من الكمية المشتراة
  document.querySelectorAll('.pp-sell button').forEach(function (b) {
    b.onclick = function () {
      var c = trCoin(TR.sym), v = trPosView(c); if (!(v.q > 0)) return;
      if (v.net) TR.net = v.net;
      odOpen('sell'); if (v.net && trNets(c).indexOf(v.net) >= 0) { TR.net = v.net; odRender(); }
      var nt = netOf(TR.net), qs = Number(b.dataset.qs);
      if (nt.evm) {
        // وحدات صحيحة BigInt: الأصغر من كمية المركز والرصيد المتاح (بعد حجز رسوم الشبكة إن كانت العملة أصلية)، ثم النسبة
        var r = spendUnits(TR.net, c.sym, 100);
        if (!r) return toast('تعذّر قراءة الرصيد الآن، حاول بعد لحظات', true);
        if (r.bal === 0n) return toast('رصيدك من ' + coinOnLabel(TR.net, c.sym) + ' صفر', true);
        // «إغلاق الكل» (100%): كل الرصيد المتاح لا كمية المركز المسجّلة؛ المسجّلة تقديرية عند الشراء (قد يصل أكثر قليلاً)،
        // فكان يبقى فُتات يحتاج بيعاً ثانياً. النسب الأصغر تبقى من كمية المركز
        var qu = WalletCore.toUnitsFloor(Number(v.q).toFixed(Math.min(r.dec, 8)), r.dec), cap = qs >= 100 ? r.units : (qu < r.units ? qu : r.units), sel = cap * BigInt(qs) / 100n;
        if (sel === 0n) return toast('رصيدك (' + unitsText(r.bal, r.dec) + ' ' + c.sym + ') أقل من المحجوز لرسوم الشبكة (' + unitsText(r.keep, r.dec) + ')', true);
        $('od-amt').value = unitsText(sel, r.dec);
      } else {
        // TRON: خانات العملة 6 فلا خطر دقة بـ Number هنا
        var have = balOn(c.sym, TR.net), cap = have == null ? v.q : have;
        if (have != null && c.sym === nt.native) cap = Math.max(0, have - REG.gasKeep(TR.net)); // نحجز الرسوم أولاً ثم النسبة
        var q = Math.floor((qs >= 100 && have != null ? cap : Math.min(v.q, cap)) * qs / 100 * 1e6) / 1e6; // 100% = كل المتاح (انظر EVM أعلاه)
        if (!(q > 0)) return toast(have != null && c.sym === nt.native ? 'رصيدك من ' + c.sym + ' أقل من المحجوز لرسوم الشبكة (' + REG.gasKeep(TR.net) + ' ' + c.sym + ')' : 'الكمية أصغر من أقل ما يمكن بيعه', true);
        $('od-amt').value = String(q);
      }
      TR.oq = null; odRender();
    };
  });
  function trRow(t) {
    var r = el('button'); r.type = 'button'; r.className = 'th-row'; r.style.cssText = 'width:100%;background:none;border:0;border-top:1px solid var(--div);color:var(--tx);font:inherit;text-align:start;cursor:pointer';
    var sd = el('span', null, t.side === 'buy' ? 'شراء' : 'بيع'); sd.className = 'sd ' + (t.side === 'buy' ? 'b' : 's'); r.appendChild(sd);
    var d = el('div'); d.appendChild(el('b', null, t.sym + '/USDT · ' + fp(t.price)));
    var dt = new Date(t.time); d.appendChild(el('small', null, dt.toLocaleDateString('ar') + ' · ' + dt.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }) + ' · ' + netOf(t.net).name));
    if (t.status === 'PENDING') d.appendChild(el('small', null, 'قيد التنفيذ…')).className = 'pend';
    if (t.status === 'FAILED') d.appendChild(el('small', 'color:var(--err)', 'لم تكتمل'));
    r.appendChild(d);
    var e = el('div', 'flex:0 0 auto;align-items:flex-end'), am = el('span', null, state.hidden ? '•••• ' + t.sym : (t.side === 'buy' ? '+' : '−') + niceNum(t.qty, 8) + ' ' + t.sym); am.className = 'am'; e.appendChild(am);
    e.appendChild(el('small', 'direction:ltr', state.hidden ? '•••• USDT' : (t.side === 'buy' ? '−' : '+') + fUsd(Number(t.usdt)).replace('$', '') + ' USDT')); r.appendChild(e);
    r.onclick = function () { openTrade(t); };
    return r;
  }
  // إيصال الصفقة: نفس ورقة التفاصيل، وفوقها حالة واضحة (تمت / أُرسلت وتنتظر / لم تكتمل) تتحدّث وهي مفتوحة
  var RC_IC = { ok: 'M20 6 9 17l-5-5', pend: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0', bad: 'M18 6 6 18M6 6l12 12' };
  function trReceipt(t) { TR.rcId = t.id; $('th-sheet').classList.remove('show'); openTrade(t, true); }
  function trReceiptUpd(t) { if (TR.rcId === t.id && $('td-sheet').classList.contains('show')) openTrade(t, true); }
  function openTrade(t, rc) {
    if (!rc) TR.rcId = null;
    var rb = $('td-rc'); rb.hidden = !rc;
    if (rc) { var ok = t.status === 'SUCCESS', bad = t.status === 'FAILED', s0 = t.side === 'buy';
      $('td-rc-ring').className = 'okring' + (ok ? '' : bad ? ' bad' : ' pend'); $('td-rc-ic').setAttribute('d', RC_IC[ok ? 'ok' : bad ? 'bad' : 'pend']);
      $('td-rc-t').textContent = ok ? (s0 ? 'تم الشراء' : 'تم البيع') : bad ? 'لم تكتمل الصفقة' : 'أُرسلت الصفقة';
      $('td-rc-s').textContent = ok ? 'أُضيفت إلى سجل صفقاتك ومركزك.' : bad ? 'المبلغ بقي في محفظتك. يمكنك المحاولة مجدداً.' : 'بانتظار تأكيد الشبكة. لا تكررها، هذه الشاشة تتحدّث تلقائياً.'; }
    var buy = t.side === 'buy', p = rc ? null : trPrice(t.sym), kv = $('td-kv'); kv.textContent = '';
    var sd = $('td-side'); sd.textContent = buy ? 'شراء' : 'بيع'; sd.className = 'sd ' + (buy ? 'b' : 's');
    $('td-title').textContent = t.sym + '/USDT';
    var st = $('td-st'); st.textContent = t.status === 'SUCCESS' ? '✓ مكتملة' : t.status === 'FAILED' ? 'لم تكتمل' : 'قيد التنفيذ'; st.style.color = t.status === 'SUCCESS' ? 'var(--up)' : t.status === 'FAILED' ? 'var(--err)' : 'var(--warn)';
    $('td-big-l').textContent = buy ? 'الكمية المشتراة' : 'الكمية المباعة'; var Hd = function (x) { return state.hidden ? '••••' : x; }; $('td-qty').textContent = Hd(niceNum(t.qty, 8)) + ' ' + t.sym;
    var row = function (k, v, cls) { var d = el('div'); d.appendChild(el('dt', null, k)); var dd = el('dd', null, v); dd.className = 'ltr ' + (cls || ''); d.appendChild(dd); kv.appendChild(d); };
    row('سعر التنفيذ', fp(t.price) + ' USDT');
    row(buy ? 'المبلغ المدفوع' : 'المبلغ المستلم', Hd(niceNum(t.usdt, 6)) + ' USDT');
    if (t.fee) row('عمولة صُرّة', Hd(niceNum(t.fee, 6)) + ' ' + (t.feeCoin || (buy ? 'USDT' : t.sym)));
    if (t.gasUsd) row('رسوم الشبكة (تقديرية)', t.gasUsd < 0.01 ? 'أقل من $0.01' : '≈ $' + Number(t.gasUsd).toFixed(2));
    row('الشبكة', netOf(t.net).name);
    row('الوقت', new Date(t.time).toLocaleString('ar-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
    if (buy && p && t.status !== 'FAILED') { var u = (p - t.price) * Number(t.qty) - (Number(t.gasUsd) || 0); row('السعر الآن', fp(p)); row('الربح/الخسارة منذ الشراء', Hd(fUsd(u, true)) + ' (' + pctTxt((p / t.price - 1) * 100) + ')', plCls(u)); }
    if (!buy && p && t.status !== 'FAILED') { var m = (t.price - p) * Number(t.qty); row('السعر الآن', fp(p)); row(m >= 0 ? 'وفّرت بالبيع' : 'فاتك منذ البيع', Hd(fUsd(Math.abs(m))), m >= 0 ? 'pl-up' : 'pl-dn'); }
    if (t.id && /^0x|^[0-9a-f]{64}$/i.test(t.id)) row('رقم المعاملة', t.id.slice(0, 10) + '…' + t.id.slice(-6));
    $('td-link').hidden = !t.url; $('td-link').onclick = function () { window.open(t.url, '_blank'); };
    $('td-pair').hidden = state.stack[state.stack.length - 1] === 'pair' && TR.sym === t.sym;
    $('td-pair').onclick = function () { $('td-sheet').classList.remove('show'); $('th-sheet').classList.remove('show'); openPair(t.sym); };
    $('td-sheet').classList.add('show');
  }
  $('td-close').onclick = function () { $('td-sheet').classList.remove('show'); };
  $('td-sheet').onclick = function (e) { if (e.target === this) this.classList.remove('show'); };
  // المراكز المفتوحة في شاشة السوق
  function renderOpen() {
    var box = $('tr-open-l'), list = trCoins().map(function (c) { return { c: c, v: trPosView(c) }; }).filter(function (x) { return x.v.q > 0; });
    $('tr-open').hidden = !list.length; box.textContent = ''; if (!list.length) return;
    $('tr-open-n').textContent = list.length + (list.length === 1 ? ' مركز' : ' مراكز');
    var hid = state.hidden;
    list.sort(function (a, b) { return (b.v.val || 0) - (a.v.val || 0); }).forEach(function (x) {
      var c = x.c, v = x.v, card = el('div'); card.className = 'op'; card.dataset.sym = c.sym;
      var h = el('div'); h.className = 'op-h';
      var sy = el('div'); sy.className = 'pp-sym'; var im = document.createElement('img'); im.src = coinImg(c); im.alt = ''; sy.appendChild(im);
      var nd = el('div'); nd.appendChild(el('b', 'direction:ltr', c.sym + '/USDT')); var tg = el('small', null, 'Spot' + (v.net ? ' · ' + netOf(v.net).name : '')); tg.className = 'pp-tag'; nd.appendChild(tg); sy.appendChild(nd); h.appendChild(sy);
      var pl = el('div'); pl.className = 'pp-pl'; var pb = el('b', null, hid ? '••••' : v.un == null ? '—' : fUsd(v.un, true)); pb.className = 'ltr ' + plCls(v.un); pl.appendChild(pb);
      var pr = el('small', null, pctTxt(v.roi)); pr.className = 'ltr ' + plCls(v.roi); pl.appendChild(pr); h.appendChild(pl); card.appendChild(h);
      var g = el('div'); g.className = 'op-g';
      [['الكمية', hid ? '••••' : niceNum(v.q, 6)], ['الدخول', hid ? '••••' : fp(v.ps.avg)], ['الحالي', fp(v.p)]].forEach(function (k) { var d = el('div'); d.appendChild(el('span', null, k[0])); var b = el('b', null, k[1]); b.className = 'ltr'; d.appendChild(b); g.appendChild(d); });
      card.appendChild(g);
      var a = el('div'); a.className = 'op-a';
      var t1 = el('button', null, 'تفاصيل'); t1.type = 'button'; t1.onclick = function () { openPair(c.sym); };
      var t2 = el('button', null, 'بيع'); t2.type = 'button'; t2.className = 's'; t2.onclick = function () { openPair(c.sym); setTimeout(function () { var q = document.querySelector('.pp-sell button[data-qs="100"]'); if (q) q.click(); }, 50); };
      a.appendChild(t1); a.appendChild(t2); card.appendChild(a);
      box.appendChild(card);
    });
  }
  $('tr-start-go').onclick = function () { var c = trCoin('BTC') || trCoins()[0]; if (!c) return; openPair(c.sym); setTimeout(function () { odOpen('buy'); }, 60); };
  $('tr-pf-hist').onclick = function () {
    var box = $('th-list'), l = trAll(); box.textContent = '';
    if (!l.length) box.appendChild(el('div', null, 'لا صفقات بعد')).className = 'tr-empty';
    l.forEach(function (t) { box.appendChild(trRow(t)); });
    $('th-sheet').classList.add('show');
  };
  $('th-close').onclick = function () { $('th-sheet').classList.remove('show'); };
  $('th-sheet').onclick = function (e) { if (e.target === this) this.classList.remove('show'); };

  // ===== أمر الشراء/البيع =====
  function odOpen(side) {
    var c = trCoin(TR.sym); if (!c) return;
    TR.side = side; TR.oq = null; TR.availShow = false; var nets = trNets(c);
    // الشبكة الافتراضية: حيث يوجد ما تدفعه (USDT للشراء، العملة للبيع)، مع تفضيل BNB Chain لرخص رسومها
    var pay = side === 'buy' ? 'USDT' : c.sym, pref = nets.slice().sort(function (a, b) { return (a === 'bsc' ? -1 : 0) - (b === 'bsc' ? -1 : 0); });
    TR.net = pref.filter(function (n) { var v = balOn(pay, n); return v != null && v > 0; })[0] || (nets.indexOf(TR.net) >= 0 ? TR.net : pref[0]);
    $('od-amt').value = ''; odRender(); $('od-sheet').classList.add('show');
  }
  function odPay() { var c = trCoin(TR.sym); return TR.side === 'buy' ? 'USDT' : c.sym; }
  function odRender() {
    var c = trCoin(TR.sym), nets = trNets(c), box = $('od-nets');
    document.querySelectorAll('#od-side button').forEach(function (b) { b.classList.toggle('on', b.dataset.side === TR.side); });
    box.textContent = ''; box.hidden = nets.length < 2;
    nets.forEach(function (k) { var n = netOf(k), b = el('button'); b.type = 'button'; b.className = 'chip' + (k === TR.net ? ' on' : ''); b.dataset.net = k;
      var im = document.createElement('img'); im.src = netLogo(k); im.alt = ''; b.appendChild(im); b.appendChild(el('span', null, n.name));
      b.onclick = function () { TR.net = k; TR.oq = null; odRender(); }; box.appendChild(b); });
    var pay = odPay(), v = balOn(pay, TR.net);
    // نسخة مربوطة (مثل Binance-Peg SOL): نفس السعر، لكنها ليست العملة على شبكتها الأصلية، ومن يرسلها لعنوان هناك يفقدها
    // سطر واحد هادئ بدل تحذير طويل: ما يلزم معرفته فقط (تبقى على شبكتها، ولا تُرسل لشبكتها الأصلية)
    var pg = REG.peg(c.sym, TR.net); $('od-peg').hidden = !pg;
    if (pg) $('od-peg-t').textContent = 'نسخة ' + pg.short + ' من ' + c.sym + ' بنفس سعرها. تبقى على ' + netOf(TR.net).name.replace(/ /g, '\u00a0') + '، فلا ترسلها إلى شبكة ' + pg.chain + '.';
    // رأس النافذة: العملة وشعارها وسعرها الآن، حتى يعرف المستخدم ماذا يشتري وبكم قبل أن يكتب المبلغ
    var buy = TR.side === 'buy', tk = TR.tick[c.sym] || {}, px = trPrice(c.sym), got = buy ? c.sym : 'USDT';
    $('od-logo').src = coinImg(c); $('od-title').textContent = (buy ? 'شراء ' : 'بيع ') + c.sym;
    $('od-px').textContent = px == null ? '—' : '$' + fp(px);
    var ch = $('od-chg'); ch.textContent = tk.chg == null || !isFinite(tk.chg) ? '' : pctTxt(tk.chg); ch.className = 'ltr ' + (tk.chg > 0 ? 'up' : tk.chg < 0 ? 'dn' : '');
    $('od-in-l').textContent = buy ? 'تدفع' : 'تبيع'; $('od-unit').textContent = pay;
    $('od-unit-img').src = buy ? coinLogo('usdt') : coinImg(c); $('od-get-img').src = buy ? coinImg(c) : coinLogo('usdt'); $('od-get-sym').textContent = got;
    $('od-out-l').textContent = TR.oq ? 'تستلم' : 'تستلم تقريباً';
    // قبل جلب السعر: تقدير من سعر السوق (باهت)، وبعده: الكمية من عرض السعر نفسه
    var a0 = amtNum('od-amt'), est = !(a0 > 0) || !px ? null : buy ? a0 / px : a0 * px, ov = $('od-out');
    ov.textContent = TR.oq ? niceNum(TR.oq.toAmount, 8) : est != null ? '≈ ' + niceNum(est, 8) : '0'; ov.classList.toggle('est', !TR.oq);
    var usdOut = TR.oq ? (buy ? Number(TR.oq.toAmount) * (px || 0) : Number(TR.oq.toAmount)) : est != null ? (buy ? a0 : est) : null;
    $('od-out-s').textContent = usdOut && isFinite(usdOut) ? '≈ $' + usdOut.toFixed(2) : '';
    $('od-warn').hidden = !(TR.oq && TR.oq.warn); if (TR.oq && TR.oq.warn) $('od-warn-t').textContent = TR.oq.warn;
    // المتاح يلزم لتنفيذ الأمر، لكن في وضع الإخفاء لا يظهر إلا بلمسة منه (لمن يفتح الشاشة أمام غيره)
    var av = $('od-avail'), msk = state.hidden && !TR.availShow && v != null; av.classList.toggle('mask', msk);
    av.textContent = v == null ? '—' : msk ? '•••• ' + pay : niceNum(v, 8) + ' ' + pay;
    if (msk) { av.setAttribute('role', 'button'); av.tabIndex = 0; av.setAttribute('aria-label', 'إظهار المتاح'); } else { av.removeAttribute('role'); av.tabIndex = -1; av.removeAttribute('aria-label'); }
    av.onclick = av.onkeydown = function (e) { if (!msk || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); TR.availShow = true; odRender(); };
    $('od-q').hidden = !TR.oq; $('od-err').hidden = true;
    // لا يوجد ما تدفعه على هذه الشبكة: نشرح السبب ونقترح الحل بدل أن يبقى «0» بلا تفسير
    var hint = '', hgo = null;
    if (v != null && !(v > 0)) {
      if (TR.side === 'buy') {
        var other = NETS.filter(function (n) { var x = balOn('USDT', n.key); return n.key !== TR.net && x != null && x > 0; })[0];
        hint = c.sym + ' يُشترى على ' + netOf(TR.net).name + ' بعملة USDT الموجودة على نفس الشبكة، ورصيدك من USDT عليها 0.';
        if (other) { hint += ' لديك ' + niceNum(balOn('USDT', other.key), 6) + ' USDT على ' + other.name + ': انقلها أولاً (دقائق ورسوم بسيطة).'; hgo = { t: 'نقل USDT من ' + other.name + ' إلى ' + netOf(TR.net).name, f: other.key }; }
      } else hint = 'لا تملك ' + c.sym + ' على ' + netOf(TR.net).name + ' لتبيعه.';
    }
    // البيع: العملة على أكثر من شبكة. كل شبكة صفقة منفصلة، فنذكر الباقي حتى لا يظن المستخدم أن «إغلاق الكل» باع كل شيء
    if (!hint && TR.side === 'sell') {
      var rest = trNets(c).filter(function (k) { var x = balOn(c.sym, k); return k !== TR.net && x != null && x > 0; });
      if (rest.length) hint = 'لديك أيضاً ' + rest.map(function (k) { return (state.hidden ? '' : niceNum(balOn(c.sym, k), 6) + ' ') + c.sym + ' على ' + netOf(k).name; }).join(' و') + '. كل شبكة تُباع في صفقة منفصلة: بعد هذا البيع اختر الشبكة الأخرى من الأعلى وبِع الباقي.';
    }
    $('od-hint').hidden = !hint; $('od-hint-t').textContent = hint;
    var hg = $('od-hint-go'); hg.hidden = !hgo; if (hgo) { var hf = hgo.f; hg.textContent = hgo.t; hg.onclick = function () { $('od-sheet').classList.remove('show'); BR.from = hf; BR.to = TR.net; BR.coin = 'USDT'; show('bridge'); }; }
    var go = $('od-go'); go.classList.toggle('sell', TR.side === 'sell'); go.disabled = !(amtNum('od-amt') > 0);
    go.textContent = odGoText();
    odTimer();
  }
  // السعر صالح 60 ثانية: عدّاد ظاهر على زر التأكيد، وعند انتهائه يُمسح السعر ويُقال ذلك بوضوح
  // (كان الزر يجلب سعراً جديداً بصمت فيظن المستخدم أنه أكّد الصفقة)
  var OQ_TTL = 60000;
  function odLeft() { return TR.oq ? Math.ceil((OQ_TTL - (Date.now() - TR.oq.at)) / 1000) : 0; }
  function odGoText() {
    var c = trCoin(TR.sym); if (!TR.oq) return 'عرض السعر';
    return (TR.side === 'buy' ? 'تأكيد شراء ' : 'تأكيد بيع ') + c.sym;
  }
  // العدّاد في رأس تفاصيل الصفقة لا على الزر: الزر يقول ما سيحدث فقط
  function odTtl() { var l = Math.max(0, odLeft()), t = $('od-ttl'); $('od-ttl-t').textContent = 'صالح ' + l + 'ث'; t.classList.toggle('low', l <= 10); }
  function odTimer() {
    clearInterval(TR.oqT); TR.oqT = null; if (!TR.oq) return; odTtl();
    TR.oqT = setInterval(function () {
      if (!TR.oq || !$('od-sheet').classList.contains('show')) { clearInterval(TR.oqT); TR.oqT = null; return; }
      if (odLeft() <= 0) { TR.oq = null; odRender(); odErr('انتهت صلاحية السعر بعد 60 ثانية لأن الأسعار تتحرك. اضغط «عرض السعر» لجلب سعر جديد'); return; }
      odTtl();
    }, 1000);
  }
  function odErr(m) { var e = $('od-err'); e.textContent = m; e.hidden = !m; }
  document.querySelectorAll('#od-side button').forEach(function (b) { b.onclick = function () { TR.side = b.dataset.side; TR.oq = null; $('od-amt').value = ''; odOpen(TR.side); }; });
  $('od-amt').addEventListener('input', function () { TR.oq = null; odRender(); });
  document.querySelectorAll('#od-pct button').forEach(function (b) {
    b.onclick = function () {
      var pay = odPay(), n = netOf(TR.net), pct = Number(b.dataset.p), txt;
      if (n.evm) { // BigInt على الوحدات الصحيحة، ونحجز gasKeep عند 100% من عملة الشبكة
        var r = spendUnits(TR.net, pay, pct);
        if (!r) return toast('تعذّر قراءة الرصيد الآن، حاول بعد لحظات', true);
        if (r.bal === 0n) return toast('رصيدك من ' + coinOnLabel(TR.net, pay) + ' صفر', true);
        if (r.units === 0n) return toast('رصيدك (' + unitsText(r.bal, r.dec) + ' ' + pay + ') أقل من المحجوز لرسوم الشبكة (' + unitsText(r.keep, r.dec) + ')', true);
        txt = unitsText(r.units, r.dec);
      } else {
        var v = balOn(pay, TR.net);
        if (v == null || !(v > 0)) return toast(v == null ? 'تعذّر قراءة الرصيد الآن، حاول بعد لحظات' : 'رصيدك من ' + pay + ' على ' + n.name + ' صفر', true);
        var keep = pay === n.native ? REG.gasKeep(TR.net) : 0; // TRON: نُبقي TRX للطاقة
        // UI-009: كان «الكل» يكتب 0 بلا شرح حين يكون الرصيد أقل من المحجوز للطاقة؛ نشرح السبب كما في شبكات EVM
        if (!(v - keep > 0)) return toast('رصيدك (' + niceNum(v, 6) + ' ' + pay + ') أقل من المحجوز لرسوم الشبكة (' + keep + ' ' + pay + ')', true);
        txt = String(Math.floor(Math.max(0, v - keep) * pct / 100 * 1e6) / 1e6);
        if (!(Number(txt) > 0)) return toast('النسبة أصغر من أقل كمية يمكن إرسالها، اختر نسبة أكبر', true);
      }
      $('od-amt').value = txt; TR.oq = null; odRender();
    };
  });
  $('od-cancel').onclick = function () { $('od-sheet').classList.remove('show'); };
  $('od-sheet').onclick = function (e) { if (e.target === this) this.classList.remove('show'); };
  $('pr-buy').onclick = function () { odOpen('buy'); };
  $('pr-sell').onclick = function () { odOpen('sell'); };
  $('od-go').onclick = async function () {
    if (state.txBusy) return;
    if (TR.oq && Date.now() - TR.oq.at < OQ_TTL) return odConfirm();
    if (TR.oq) { TR.oq = null; odRender(); return odErr('انتهت صلاحية السعر. اضغط «عرض السعر» لجلب سعر جديد'); }
    var c = trCoin(TR.sym), pay = odPay(), amt = readAmt('od-amt', odErr), v = balOn(pay, TR.net); if (amt === null) return;
    if (!(Number(amt) > 0)) return odErr('أدخل المبلغ');
    if (v != null && Number(amt) > v) return odErr('الرصيد غير كافٍ على ' + netOf(TR.net).name);
    if (v != null && pay === netOf(TR.net).native && Number(amt) > v - REG.gasKeep(TR.net)) return odErr('اترك قليلاً من ' + pay + ' لرسوم الشبكة: الحد الأقصى ' + niceNum(Math.max(0, v - REG.gasKeep(TR.net)), 6) + ' ' + pay);
    var usdIn = TR.side === 'buy' ? Number(amt) : (trPrice(c.sym) || 0) * Number(amt);
    var n = netOf(TR.net);
    // البيع بلا حد أدنى: من اشترى بدولار ونزلت قيمته يجب أن يستطيع الخروج دائماً (الرسوم تُعرض قبل التأكيد).
    // الشراء: على TRON دولار واحد (SunSwap يحرق TRX للطاقة)، وعلى شبكات EVM 0.10 دولار، ثم يُقارن بالرسوم الفعلية بعد السعر
    var minBuy = n.evm ? 0.1 : 1;
    if (TR.side === 'buy' && usdIn && usdIn < minBuy) return odErr('أقل شراء على ' + n.name + ' ' + (minBuy < 1 ? '0.10' : '1') + ' دولار: المبالغ الأصغر تأكلها رسوم الشبكة');
    if (n.evm) { var nat = evmUnits(TR.net, n.native); if (nat != null && nat === 0n) { odErr('تحتاج قليلاً من ' + n.native + ' لرسوم الشبكة'); return openGasHelp(TR.net); } }
    var btn = this, qerr = '', ask = TR.side + '|' + TR.net + '|' + String($('od-amt').value).trim() + '|' + c.sym; btn.disabled = true; btn.textContent = 'جارٍ جلب السعر…'; odErr('');
    // سعر السوق للمقارنة يجب أن يكون حديثاً: إن كان قديماً نجدّده بالتوازي مع جلب سعر التنفيذ
    var pxP = trPriceFresh(c.sym) ? null : Promise.race([trTickers().catch(function () {}), new Promise(function (r) { setTimeout(r, 6000); })]);
    try {
      var q;
      if (TR.net === 'tron') { // TRX ↔ USDT عبر SunSwap
        var dir = TR.side === 'buy' ? 'USDT_TRX' : 'TRX_USDT', sq = await core.quoteSwap(dir, amt), min = sq.outUnits * BigInt(10000 - SWAP_SLIPPAGE_BPS) / 10000n;
        q = { tron: true, dir: dir, amount: amt, toAmount: sq.out, toAmountMin: WalletCore.fromUnits(min, 6), fee: core.feeEnabled() ? core.feeRateText() : null, gas: 'TRX' };
        // رسوم الشبكة على TRON تُحرق TRX للطاقة، وقد تفوق قيمة صفقة صغيرة (خصوصاً أول موافقة USDT): نقدّرها ونعرضها بالدولار
        // ونطبّق عليها نفس حد الكلفة كبقية الشبكات. سعر TRX من السعر نفسه (TRX مقابل USDT) فلا نحتاج مصدراً آخر
        var est = core.estimateSwapFee ? await Promise.race([core.estimateSwapFee(dir, amt).catch(function () { return null; }), new Promise(function (r) { setTimeout(function () { r(null); }, 8000); })]) : null;
        if (est && est.trx > 0) {
          var trxUsd = dir === 'USDT_TRX' ? Number(amt) / Number(sq.out) : Number(sq.out) / Number(amt);
          q.gasTrx = est.trx; q.gasApprove = est.approve; q.gasUsd = isFinite(trxUsd) && trxUsd > 0 ? est.trx * trxUsd : 0;
          var trxBal = balOn('TRX', 'tron'), needTrx = est.trx + (dir === 'TRX_USDT' ? Number(amt) : 0);
          if (trxBal != null && needTrx > trxBal) throw { ar: 'رسوم الشبكة لهذه الصفقة نحو ' + niceNum(est.trx, 2) + ' TRX' + (dir === 'TRX_USDT' ? ' فوق المبلغ الذي تبيعه' : '') + '، ورصيدك ' + niceNum(trxBal, 2) + ' TRX. ' + (dir === 'TRX_USDT' ? 'قلّل المبلغ' : 'أضف TRX إلى محفظتك على شبكة TRON') + ' ثم أعد المحاولة' };
        }
      } else {
        q = await core.bridgeQuote(TR.net, TR.net, pay, amt, TR.side === 'buy' ? c.sym : 'USDT');
      }
      // سعر وصل بعد أن غيّر المستخدم الجهة أو الشبكة أو المبلغ أثناء جلبه: يُهمل (وإلا عُرض زر «تأكيد بيع» لسعر شراء)
      if (ask !== TR.side + '|' + TR.net + '|' + String($('od-amt').value).trim() + '|' + (trCoin(TR.sym) || {}).sym || !$('od-sheet').classList.contains('show')) return;
      q.at = Date.now(); q.tSide = TR.side; q.tSym = c.sym; q.tNet = TR.net; TR.oq = q;
      var got = TR.side === 'buy' ? c.sym : 'USDT', inN = Number(q.amount), outN = Number(q.toAmount);
      $('od-via').textContent = q.tron ? 'SunSwap' : (q.tool || 'LI.FI');
      $('od-min').textContent = niceNum(q.toAmountMin, 8) + ' ' + got;
      $('od-rate').textContent = '1 ' + c.sym + ' ≈ ' + fp(TR.side === 'buy' ? inN / outN : outN / inN) + ' USDT';
      // سعر التنفيذ مقارنة بسعر السوق: سيولة ضعيفة أو مسار سيئ قد يعطي سعراً أسوأ بكثير. فوق 10% نرفض، وفوق 3% ننبّه
      // بلا سعر سوق حديث لا نعرف إن كان سعر التنفيذ عادلاً: الشراء يُمنع، والبيع يُسمح (خروج من مركز) مع تنبيه
      if (pxP) await pxP;
      var fresh = trPriceFresh(c.sym);
      if (!fresh && TR.side === 'buy') { TR.oq = null; throw { ar: 'تعذّر جلب سعر السوق الحالي لنقارن به سعر التنفيذ، فأوقفنا الشراء احتياطاً. تأكد من اتصالك وأعد المحاولة بعد لحظات' }; }
      q.stale = !fresh;
      var mk = fresh ? trPrice(c.sym) : null, ef = TR.side === 'buy' ? inN / outN : outN / inN, dev = mk && ef > 0 && isFinite(ef) ? (TR.side === 'buy' ? ef / mk - 1 : 1 - ef / mk) : 0;
      if (dev > 0.10) { TR.oq = null; throw { ar: 'سعر التنفيذ أسوأ من سعر السوق بـ ' + (dev * 100).toFixed(1) + '% (سيولة ضعيفة على هذه الشبكة). جرّب مبلغاً أصغر أو شبكة أخرى' }; }
      q.dev = dev > 0.03 ? dev : 0;
      // كلفة الصفقة الفعلية (رسوم الشبكة + رسوم المزوّد المدفوعة فوق المبلغ) مقابل قيمتها: الشراء يُمنع إن تجاوزت نصفها،
      // والبيع لا يُمنع أبداً (خروج من مركز) بل يُنبَّه فقط
      var cost = q.tron ? (Number(q.gasUsd) || 0) : (Number(q.gasUsd) || 0) + (Number(q.feesExtraUsd) || 0), val = usdIn || 0;
      if (val > 0 && cost > 0) {
        if (TR.side === 'buy' && cost >= val * 0.5) { TR.oq = null; throw { ar: 'رسوم هذه الصفقة (≈ $' + cost.toFixed(2) + ') تعادل ' + Math.round(cost / val * 100) + '% من المبلغ. ' + (q.tron ? 'زِد المبلغ: رسوم TRON ثابتة تقريباً مهما كبر المبلغ' + (q.gasApprove ? '، وأول صفقة أغلى لأنها تشمل موافقة USDT' : '') : 'زِد المبلغ أو اختر شبكة أرخص مثل BNB Chain') }; }
        q.costPct = cost / val > 0.2 ? Math.round(cost / val * 100) : 0;
        q.costOver = cost >= val ? { cost: cost, val: val } : null; // بيع مركز أصغر من رسومه: يُسمح لكن يُقال بوضوح
      }
      $('od-fee').textContent = q.tron ? (q.fee || 'مجاناً') : q.appFee ? niceNum(inN * q.appFee, 6) + ' ' + pay + ' (' + (q.appFee * 100).toFixed(1).replace(/\.0$/, '') + '%)' : 'مجاناً';
      $('od-gas').textContent = q.tron ? (q.gasTrx ? '≈ ' + niceNum(q.gasTrx, 2) + ' TRX · ≈ $' + Number(q.gasUsd || 0).toFixed(2) + (q.gasApprove ? ' (تشمل موافقة USDT لأول مرة)' : '') : 'بعملة TRX من رصيدك (تعذّر تقديرها الآن)') : (Number(q.gasNative) ? niceNum(q.gasNative, 6) + ' ' + n.native + ' · ' : '') + (q.gasUsd < 0.01 ? 'أقل من $0.01' : '≈ $' + Number(q.gasUsd || 0).toFixed(2));
    } catch (e) { qerr = e && e.ar || WalletCore.errorText(e); TR.oq = null; }
    // odRender يخفي رسالة الخطأ، فنعرضها بعده (وإلا اختفى سبب فشل جلب السعر فوراً ولم يره المستخدم)
    // تنبيه واحد فقط، الأهم، في سطر هادئ داخل النافذة (الأحمر للأخطاء التي توقف الصفقة وحدها)
    finally { var oq = TR.oq; if (oq) oq.warn = oq.costOver ? 'رسوم هذا البيع (≈ $' + oq.costOver.cost.toFixed(2) + ') أكبر من قيمة مركزك (≈ $' + oq.costOver.val.toFixed(2) + '). البيع مسموح إن أردت الخروج'
      : oq.dev ? 'سعر التنفيذ أسوأ من سعر السوق بـ ' + (oq.dev * 100).toFixed(1) + '%'
      : oq.stale ? 'تعذّر جلب سعر السوق للمقارنة، راجع السعر أعلاه'
      : oq.costPct ? 'الرسوم نحو ' + oq.costPct + '% من قيمة الصفقة، والمبالغ الأكبر أوفر' : '';
      btn.disabled = false; odRender(); odErr(qerr); if (TR.oq || qerr) $(TR.oq ? 'od-go' : 'od-err').scrollIntoView({ block: 'nearest' }); }
  };
  function odConfirm() {
    var q = TR.oq; $('od-sheet').classList.remove('show');
    var run = function () { odExec(q); };
    var askPin = function () { openPin('verify', function () { state.stack.pop(); show('pair', false); run(); }); };
    if (bioEnabled()) bioVerify(q.tSide === 'buy' ? 'تأكيد الشراء' : 'تأكيد البيع').then(run, askPin); else askPin();
  }
  async function odExec(q) {
    if (state.txBusy || !q || q.used) return; q.used = true; // السعر نفسه لا يُنفَّذ مرتين (نقرتان أو تأكيدان)
    var lock = txLock(); toast(q.tSide === 'buy' ? 'جارٍ الشراء…' : 'جارٍ البيع…');
    var c = trCoin(q.tSym), coinAmt = q.tSide === 'buy' ? q.toAmount : q.amount, usdtAmt = q.tSide === 'buy' ? q.amount : q.toAmount;
    var t = { id: 'T' + Date.now(), sym: q.tSym, side: q.tSide, qty: String(coinAmt), usdt: String(usdtAmt), price: Number(usdtAmt) / Number(coinAmt), net: q.tNet, time: Date.now(), status: 'PENDING', dec: q.toTok && q.toTok.dec, fee: q.appFee ? String(Number(q.amount) * q.appFee) : null, gasUsd: Number(q.gasUsd) > 0 ? Number(q.gasUsd) : null };
    var lh = { kind: 'swap', net: q.tNet, coin: q.tSide === 'buy' ? q.tSym : 'USDT', amount: String(q.toAmount), paidAmount: q.amount, paidCoin: q.tSide === 'buy' ? 'USDT' : q.tSym, via: (q.tSide === 'buy' ? 'شراء ' : 'بيع ') + q.tSym + ' · ' + (q.tron ? 'SunSwap' : 'LI.FI'), trade: q.tSide, status: 'PENDING' };
    try {
      if (q.tron) {
        var r = await core.swap(q.dir, q.amount, SWAP_SLIPPAGE_BPS, q.toAmount);
        // PENDING = أُرسلت ولم تُؤكَّد خلال المهلة: ليست فشلاً. وصفها بالفاشلة كان يدفع المستخدم لإعادة الشراء فيُنفَّذ مرتين
        var ok = r.status === 'SUCCESS', pend = r.status === 'PENDING'; t.id = r.txid; t.url = r.url; t.status = ok ? 'SUCCESS' : pend ? 'PENDING' : 'FAILED';
        if (ok && r.out) { if (q.tSide === 'buy') t.qty = String(r.out); else t.usdt = String(r.out); t.price = Number(t.usdt) / Number(t.qty); }
        // عمولة التطبيق على TRON تُدفع بعملة TRX منفصلة بعد التبديل: نحسبها في المركز وإلا ظهرت كمية TRX أكبر من الحقيقية وربح أعلى
        if (ok && Number(r.fee) > 0) { var fe = Number(r.fee); t.fee = String(r.fee); t.feeCoin = 'TRX';
          if (q.tSide === 'buy') t.qty = String(Math.max(0, Number(t.qty) - fe)); else t.qty = String(Number(t.qty) + fe);
          t.price = Number(t.usdt) / Number(t.qty); }
        lh.txid = r.txid; lh.url = r.url; lh.status = t.status; lh.amount = String(r.out || q.toAmount);
        trSave(t); lhAdd(lh); state.balances = null; state.historyCache = null;
        if (t.status === 'FAILED') toast('لم تكتمل الصفقة', true); else trReceipt(t);
      } else {
        rxExpect(q); /* قبل التنفيذ لا بعده: فحص الرصيد قد يرى الوارد قبل تسجيله فيعرضه «استلاماً من محفظة خارجية» */ var r2 = await core.bridgeExecute(q).catch(function (e) { rxUnexpect(q); throw e; });
        t.id = r2.txid; t.url = core.evmTxUrl ? core.evmTxUrl(q.tNet, r2.txid) : ''; lh.txid = r2.txid; lh.url = t.url;
        trSave(t); lhAdd(lh); state.balances = null; state.evmBal = null; state.historyCache = null;
        txUnlock(lock); trRenderPos(); trReceipt(t); // أُرسلت: إيصال يتحدّث، ونتابع دون إيقاف التطبيق
        for (var i = 0; i < 45; i++) {
          var st = await core.bridgeStatus(r2.txid, q.tNet, q.tNet).catch(function () { return {}; });
          if (st.status === 'DONE' && stOther(st, q)) { // وصل بعملة أخرى: الصفقة لم تتم كما طُلبت، فلا تُحسب في المركز
            var oc = stOther(st, q); t.status = 'FAILED'; lh.coin = oc; lh.amount = stAmount(st, q); lh.status = 'SUCCESS'; if (st.link) lh.url = st.link; trSave(t); lhAdd(lh); trReceiptUpd(t);
            toast('لم تكتمل الصفقة كما طُلبت: وصلك ' + oc + ' بدل ' + (q.tSide === 'buy' ? q.tSym : 'USDT') + '. تجده في محفظتك', true); break;
          }
          if (st.status === 'DONE') {
            var ra = stAmount(st, q); if (q.tSide === 'buy') t.qty = ra; else t.usdt = ra; t.price = Number(t.usdt) / Number(t.qty); lh.amount = ra;
            t.status = 'SUCCESS'; lh.status = 'SUCCESS'; if (st.link) lh.url = st.link; trSave(t); lhAdd(lh); trReceiptUpd(t); toast(q.tSide === 'buy' ? 'تم الشراء ✓' : 'تم البيع ✓'); break;
          }
          if (st.status === 'FAILED' || st.status === 'REFUNDED') { rxUnexpect(q); t.status = 'FAILED'; lh.status = 'FAILED'; trSave(t); lhAdd(lh); trReceiptUpd(t); toast('لم تكتمل الصفقة وبقي المبلغ في محفظتك', true); break; }
          await new Promise(function (res) { setTimeout(res, i < 15 ? 4000 : 10000); });
        }
        core.evmBalances().then(function (eb) { if (eb) { state.evmBal = eb; trRenderPos(); } }).catch(function () {});
      }
    } catch (e) { toast(WalletCore.errorText(e), true); if (e && e.message === 'LOW_GAS') openGasHelp(q.tNet); }
    finally { txUnlock(lock); if (TR.oq === q) TR.oq = null; if (state.stack[state.stack.length - 1] === 'pair') trRenderPos(); }
  }

