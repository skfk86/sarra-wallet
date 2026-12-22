  // ===== التداول الفوري: السوق، الشموع اليابانية، التحليل، والربح/الخسارة =====
  // البيانات من Binance (data-api.binance.vision: بيانات سوق عامة بلا حساب)، والاحتياط CoinGecko.
  // التنفيذ من محفظة المستخدم مباشرة: EVM عبر LI.FI (نفس محرك التبديل)، وTRX عبر SunSwap.
  var BN_SYM = REG.binance; // أزواج Binance من logic/registry.js
  var BN_API = 'https://data-api.binance.vision/api/v3/';
  var TR = { sym: null, tf: '1h', kl: null, hover: null, sort: 'all', q: '', tick: {}, tickAt: 0, timer: null, side: 'buy', net: null, oq: null, view: 80 };
  function trCoins() { return COINS.filter(function (c) { return !c.stable && BN_SYM[c.sym] && trNets(c).length; }); }
  function trCoin(sym) { return COINS.filter(function (c) { return c.sym === sym; })[0]; }
  // الشبكات التي يمكن عليها تبديل العملة مع USDT من المحفظة
  function trNets(c) {
    return c.nets.filter(function (n) {
      if (n === 'tron') return c.sym === 'TRX';
      return EVM[n] && core.bridgeEnabled && core.bridgeEnabled() && netOf(n).coins.indexOf('USDT') >= 0;
    });
  }
  function fp(v) { // سعر مقابل USDT بدقة تناسب حجمه
    v = Number(v); if (!isFinite(v) || v <= 0) return '—';
    if (v >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (v >= 1) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    return plainSmall(v);
  }
  // الأسعار والكميات الصغيرة جداً بأرقام عادية كما في المنصات (0.00000357) بدل الصيغة المختصرة 0.0₅357 التي تُقرأ خطأً
  function plainSmall(v) {
    v = Number(v); if (!isFinite(v) || v <= 0) return '0';
    if (v >= 1) return niceNum(v, 6);
    var d = Math.min(12, Math.max(2, -Math.floor(Math.log10(v)) + 3));
    return v.toFixed(d).replace(/0+$/, '').replace(/\.$/, '');
  }
  function fUsd(v, sign) { if (v == null || !isFinite(v)) return '—'; var s = sign && v > 0 ? '+' : v < 0 ? '−' : ''; var a = Math.abs(v); return s + '$' + (a >= 1000 ? a.toLocaleString('en-US', { maximumFractionDigits: 0 }) : a.toFixed(2)); }
  function fVol(v) { v = Number(v); if (!isFinite(v)) return '—'; return v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(0); }
  function trJson(url, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 8000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('MARKET'); return r.json(); });
  }
  // أسعار السوق لكل العملات بطلب واحد
  async function trTickers() {
    var cs = trCoins(); if (!cs.length) return;
    try {
      var syms = JSON.stringify(cs.map(function (c) { return BN_SYM[c.sym]; }));
      var j = await trJson(BN_API + 'ticker/24hr?symbols=' + encodeURIComponent(syms));
      var by = {}; (j || []).forEach(function (x) { by[x.symbol] = x; });
      cs.forEach(function (c) { var x = by[BN_SYM[c.sym]]; if (x) TR.tick[c.sym] = { p: Number(x.lastPrice), chg: Number(x.priceChangePercent), hi: Number(x.highPrice), lo: Number(x.lowPrice), vol: Number(x.quoteVolume), at: Date.now() }; });
      TR.tickAt = Date.now(); if (!LV.live) lvLabel('poll');
    } catch (e) {
      if (!LV.live) lvLabel('down'); // احتياط: أسعار CoinGecko المحمّلة مسبقاً، وتحل محل سعر Binance إن صار قديماً
      cs.forEach(function (c) { var p = priceOf(c), o = TR.tick[c.sym]; if (p && p.usd != null && (!o || o.cg || !(Date.now() - (o.at || 0) < PX_FRESH))) TR.tick[c.sym] = { p: p.usd, chg: p.chg, cg: true, at: state.pricesOkAt || 0 }; });
    } finally { TR.tickTried = true; }
  }
  // المفضلة: تفضيل محلي على هذا الجهاز فقط (لا يُرسل لأي خادم)
  function trFavs() { var v = lsJson('sarra.trfav', []); return Array.isArray(v) ? v : []; }
  function trFavToggle(sym) {
    var v = trFavs(), i = v.indexOf(sym); if (i >= 0) v.splice(i, 1); else v.push(sym);
    try { localStorage.setItem('sarra.trfav', JSON.stringify(v)); } catch (e) {}
    toast(i >= 0 ? 'أُزيلت ' + sym + ' من المفضلة' : 'أُضيفت ' + sym + ' إلى المفضلة');
  }
  // عمر سعر السوق الذي نقارن به سعر التنفيذ: سعر Binance (لحظي أو كل 10 ثوانٍ) يُقبل حتى دقيقة،
  // وسعر CoinGecko الاحتياطي (يتجدد كل 5 دقائق من خادمنا) حتى 10 دقائق. أقدم من ذلك لا يصلح للمقارنة
  var PX_FRESH = 60000, PX_FRESH_CG = 600000;
  function trPriceAge(sym) { var t = TR.tick[sym]; if (t && t.p) return t.at ? Date.now() - t.at : Infinity; return state.pricesOkAt ? Date.now() - state.pricesOkAt : Infinity; }
  function trPriceFresh(sym) { var t = TR.tick[sym], cg = !(t && t.p) || t.cg; return trPrice(sym) != null && trPriceAge(sym) <= (cg ? PX_FRESH_CG : PX_FRESH); }
  function trPrice(sym) { var t = TR.tick[sym]; if (t && t.p) return t.p; var c = trCoin(sym), p = c && priceOf(c); return p && p.usd != null ? p.usd : null; }

  // ===== سجل الصفقات المحلي والربح/الخسارة (متوسط التكلفة) =====
  function trKey() { return 'sarra.tr.' + (state.lhAddr || ''); }
  function trAll() { return lsJson(trKey(), []); }
  function trSave(t) {
    if (!state.lhAddr) return;
    try { var l = trAll().filter(function (x) { return x.id !== t.id && x.id !== t.prevId; }); l.unshift(t); lsSaveRecord(trKey(), JSON.stringify(l.slice(0, 500))); } catch (e) {}
    vaultSoon();
  }
  function trPos(sym) { return SarraLogic.position(trAll(), sym); } // logic/records.js
  // صفقات بقيت «قيد التنفيذ» (أُغلق التطبيق قبل تأكيدها): نسأل عن نتيجتها مرة عند فتح السوق،
  // وإلا تبقى محسوبة في المركز والأرباح للأبد حتى لو فشلت وعاد المبلغ
  var trRechecking = false;
  async function trRecheck() {
    if (trRechecking || !core.bridgeStatus) return; trRechecking = true;
    try {
      var stuck = trAll().filter(function (t) { return t.status === 'PENDING' && t.net && (t.net === 'tron' ? /^[0-9a-fA-F]{64}$/.test(t.id) : /^0x[0-9a-fA-F]{64}$/.test(t.id)) && Date.now() - t.time > 60000; }).slice(0, 5);
      var changed = false;
      for (var i = 0; i < stuck.length; i++) {
        var t = stuck[i], st, ns;
        if (t.net === 'tron') { // SunSwap: عقد ذكي، نقرأ نتيجة المعاملة من الشبكة
          ns = core.txStatus ? await core.txStatus('tron', t.id, true).catch(function () { return 'PENDING'; }) : 'PENDING'; if (ns === 'PENDING') ns = null;
        } else {
          st = await core.bridgeStatus(t.id, t.net, t.net).catch(function () { return null; });
          ns = st && st.status === 'DONE' && st.partial ? 'FAILED' : st && st.status === 'DONE' ? 'SUCCESS' : st && (st.status === 'FAILED' || st.status === 'REFUNDED') ? 'FAILED' : null;
          // الكمية الفعلية المستلمة بدل كمية عرض السعر (قد تختلف بالانزلاق)، ليُحسب متوسط الدخول والربح بدقة
          if (ns === 'SUCCESS' && st.received && t.dec != null) { try { var ra = WalletCore.fromUnits(BigInt(st.received), t.dec); if (Number(ra) > 0) { if (t.side === 'buy') t.qty = ra; else t.usdt = ra; t.price = Number(t.usdt) / Number(t.qty); } } catch (e) {} }
        }
        if (!ns) continue;
        t.status = ns; trSave(t); changed = true;
        var lr = lhAll().filter(function (x) { return x.id === t.id; })[0]; if (lr) { lr.status = ns; lhAdd(lr); }
      }
      if (changed) renderTrade();
    } finally { trRechecking = false; }
  }
  function trPortfolio() {
    var val = 0, un = 0, re = 0, any = false, n = 0, wait = false;
    trCoins().forEach(function (c) {
      var ps = trPos(c.sym), held = coinTotal(c), p = trPrice(c.sym); re += ps.real; n += ps.n;
      if (ps.qty > 0 && !p) wait = true; // مركز مفتوح لكن السعر لم يصل بعد
      if (ps.qty > 0 && p) { var q = held == null ? ps.qty : Math.min(ps.qty, held); if (q > 0) { val += q * p; un += q * p - ps.cost * (q / ps.qty); any = true; } }
    });
    return { val: any ? val : wait ? null : 0, un: any ? un : wait ? null : 0, re: re, n: n, wait: wait && !any };
  }

  // ===== شاشة السوق =====
  function loadTrade() {
    renderTrade(); trRecheck(); lhRecheck();
    trTickers().then(renderTrade);
    clearInterval(TR.timer);
    TR.timer = setInterval(function () {
      var cur = state.stack[state.stack.length - 1];
      if (document.hidden || (cur !== 'trade' && cur !== 'pair')) return;
      TR.n = (TR.n || 0) + 1;
      if (TR.n % 3 === 0 && Object.keys(EVM).length) core.evmBalances().then(function (eb) { if (eb) state.evmBal = eb; }).catch(function () {}); // الكمية الفعلية بعد الصفقات
      if (LV.live) return; // البث اللحظي يحدّث الأسعار: لا داعي للاستطلاع
      trTickers().then(function () { if (cur === 'trade') renderTrade(); else trRenderTop(); });
    }, 10000);
  }
  function renderTrade() {
    var pf = trPortfolio();
    $('tr-pf-val').textContent = state.hidden ? '••••' : pf.wait ? 'جارٍ…' : fUsd(pf.val);
    var un = $('tr-pf-un'); un.textContent = state.hidden ? '••••' : pf.wait ? 'جارٍ…' : fUsd(pf.un, true); un.className = 'ltr ' + (pf.un > 0 ? 'pl-up' : pf.un < 0 ? 'pl-dn' : '');
    var rr = $('tr-pf-re'); rr.textContent = state.hidden ? '••••' : fUsd(pf.re, true); rr.className = 'ltr ' + (pf.re > 0 ? 'pl-up' : pf.re < 0 ? 'pl-dn' : '');
    $('tr-pf-n').textContent = pf.n;
    // من لم يتداول بعد يرى بطاقة «ابدأ أول صفقة» بدل بطاقة محفظة كبيرة كلها أصفار
    var fresh0 = !pf.n; $('tr-start').hidden = !fresh0; $('tr-pf').hidden = fresh0;
    // العائد على التكلفة + توزيع المراكز المفتوحة
    var cost = 0, items = [];
    trCoins().forEach(function (c) { var v = trPosView(c); if (v.q > 0 && v.val) { items.push({ sym: c.sym, usd: v.val }); cost += v.cost > 0 ? v.cost : v.ps && v.ps.avg ? v.ps.avg * v.q : 0; } });
    var roi = $('tr-pf-roi'); roi.textContent = !state.hidden && cost > 0 && pf.un != null ? (pf.un >= 0 ? '+' : '') + (pf.un / cost * 100).toFixed(2) + '%' : '';
    roi.className = 'ltr tr-roi' + (pf.un > 0 ? ' up' : pf.un < 0 ? ' dn' : '');
    renderAlloc($('tr-alloc'), items, state.hidden, ['#FFFFFF', '#FCD34D', '#93C5FD', '#C4B5FD', '#FCA5A5', 'rgba(255,255,255,.5)']);
    renderOpen();
    var q = TR.q.trim().toUpperCase(), list = trCoins().filter(function (c) { return !q || c.sym.indexOf(q) >= 0 || c.name.toUpperCase().indexOf(q) >= 0; });
    if (TR.sort === 'fav') { var fv = trFavs(); list = list.filter(function (c) { return fv.indexOf(c.sym) >= 0; }); }
    if (TR.sort === 'mine') list = list.filter(function (c) { var t = coinTotal(c); return (t && t > 0) || trPos(c.sym).qty > 0; });
    var chg = function (c) { var t = TR.tick[c.sym]; return t && isFinite(t.chg) ? t.chg : null; };
    if (TR.sort === 'gain') list.sort(function (a, b) { return (chg(b) || -999) - (chg(a) || -999); });
    else if (TR.sort === 'loss') list.sort(function (a, b) { return (chg(a) == null ? 999 : chg(a)) - (chg(b) == null ? 999 : chg(b)); });
    else list.sort(function (a, b) { var ta = TR.tick[a.sym], tb = TR.tick[b.sym]; return ((tb && tb.vol) || 0) - ((ta && ta.vol) || 0); });
    $('tr-count').textContent = TR.tickTried || q || TR.sort === 'mine' ? trCountTxt(list.length) : '';
    var box = $('tr-list');
    // إصبع على القائمة الآن (أو قبل لحظة): لا نعيد بناءها، حتى لا يضيع الضغط على صف استُبدل تحته
    if (Date.now() - (TR.touchAt || 0) < 900 && box.querySelector('.tr-row:not(.tr-skel)')) { TR.renderLater = 1; return; }
    TR.renderLater = 0;
    // نحتفظ بصور العملات الحالية وننقلها للصفوف الجديدة (بدل تحميلها من جديد فتختفي لحظة)
    var oldImg = {}; box.querySelectorAll('.tr-row[data-sym] .tr-c img').forEach(function (im) { oldImg[im.closest('.tr-row').dataset.sym] = im; });
    var frag = document.createDocumentFragment(), real = box; box = frag;
    // قبل وصول أول أسعار: صفوف هيكلية بدل قائمة كلها «—»
    if (!TR.tickTried && TR.sort !== 'mine' && !q) {
      for (var k = 0; k < 7; k++) { var sk = el('div'); sk.className = 'tr-row tr-skel'; sk.innerHTML = '<div class="tr-c"><i class="skeleton" style="width:32px;height:32px;border-radius:50%"></i><div style="display:flex;flex-direction:column;gap:6px"><i class="skeleton" style="width:70px;height:13px"></i><i class="skeleton" style="width:46px;height:10px"></i></div></div><i class="skeleton" style="width:70px;height:13px"></i><i class="skeleton" style="width:58px;height:26px;border-radius:8px"></i>'; box.appendChild(sk); }
      real.replaceChildren(frag); return;
    }
    if (!list.length) { box.appendChild(el('div', null, TR.sort === 'fav' ? 'لا مفضلة بعد. اضغط ☆ بجانب أي عملة لإضافتها هنا.' : TR.sort === 'mine' ? 'لا تملك عملات للتداول بعد. اختر عملة واضغط «شراء».' : 'لا توجد نتائج')).className = 'tr-empty'; real.replaceChildren(frag); return; }
    list.forEach(function (c) {
      var t = TR.tick[c.sym], r = el('div'); r.className = 'tr-row'; r.dataset.sym = c.sym; r.setAttribute('role', 'button'); r.tabIndex = 0; r.setAttribute('aria-label', c.sym + ' ' + c.name);
      var a = el('div'); a.className = 'tr-c'; var im = oldImg[c.sym]; if (!im) { im = document.createElement('img'); im.src = coinImg(c); im.alt = ''; im.onerror = function () { this.style.visibility = 'hidden'; }; } a.appendChild(im);
      var d = el('div'), nm = el('b', null, c.sym); // «/USDT» واحدة لكل الأزواج فلا نكررها في كل صف
      // نجمة المفضلة زر حقيقي مستقل (الصف عنصر قابل للضغط وليس زراً، فلا يتداخل زران)
      var fav = trFavs().indexOf(c.sym) >= 0, st = el('button', null, fav ? '★' : '☆'); st.type = 'button'; st.className = 'tr-fav' + (fav ? ' on' : '');
      st.setAttribute('aria-label', fav ? 'إزالة ' + c.sym + ' من المفضلة' : 'إضافة ' + c.sym + ' للمفضلة'); st.setAttribute('aria-pressed', fav ? 'true' : 'false'); st.dataset.fav = c.sym;
      st.onclick = function (e) { e.stopPropagation(); trFavToggle(c.sym); TR.touchAt = 0; renderTrade(); };
      nm.insertBefore(st, nm.firstChild); d.appendChild(nm);
      var held = coinTotal(c); d.appendChild(el('span', null, held && held > 0 ? (state.hidden ? '••••' : 'لديك ' + plainSmall(held)) : t && t.vol ? 'الحجم $' + fVol(t.vol) : c.name.replace(/\s*\(.*\)\s*$/, ''))); a.appendChild(d); r.appendChild(a);
      // رسم مصغّر لآخر 24 ساعة (أخضر صاعد / أحمر هابط)، ثم السعر وتغيّره تحته
      r.appendChild(trSparkEl(c.sym, chg(c)));
      var p = el('div'); p.className = 'tr-p'; var pr = trPrice(c.sym); p.appendChild(el('b', null, pr ? '$' + fp(pr) : '—'));
      var ch = chg(c), cb = el('small', null, ch == null ? '—' : (ch > 0 ? '+' : '') + ch.toFixed(2) + '%'); cb.className = 'tr-ch ' + (ch == null ? 'na' : ch >= 0 ? 'up' : 'dn'); p.appendChild(cb); r.appendChild(p);
      r.onclick = function () { openPair(c.sym); };
      r.onkeydown = function (e) { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openPair(c.sym); } };
      box.appendChild(r);
    });
    real.replaceChildren(frag); // استبدال واحد: القائمة ما تفضى ولا لحظة
  }
  (function () {
    var l = $('tr-list'), down = function () { TR.touchAt = Date.now(); }, up = function () { TR.touchAt = Date.now(); setTimeout(function () { if (TR.renderLater && Date.now() - TR.touchAt >= 900) renderTrade(); }, 950); };
    l.addEventListener('pointerdown', down, { passive: true }); l.addEventListener('touchstart', down, { passive: true });
    l.addEventListener('pointerup', up, { passive: true }); l.addEventListener('pointercancel', up, { passive: true }); l.addEventListener('scroll', down, { passive: true });
  })();
  // ===== الرسوم المصغّرة: شموع ساعة لآخر 24 ساعة، طلب خفيف لكل عملة يُحفظ 10 دقائق، وآخر نقطة يحدّثها السعر اللحظي =====
  TR.spark = TR.spark || {}; var SPK_BUSY = {};
  function trSparkLoad(sym) {
    if (SPK_BUSY[sym] || !BN_SYM[sym]) return; var key = 'sarra.spk.' + sym, c = cacheGet(key, 600000, 'v');
    if (c) { TR.spark[sym] = c; return; }
    SPK_BUSY[sym] = 1;
    trJson(BN_API + 'klines?symbol=' + BN_SYM[sym] + '&interval=1h&limit=24').then(function (j) {
      var v = j.map(function (x) { return +x[4]; }).filter(function (x) { return x > 0; });
      if (v.length > 2) { TR.spark[sym] = v; cachePut(key, 'v', v); LV.dirty = true; if (!LV.live && state.stack[state.stack.length - 1] === 'trade') renderTrade(); }
    }).catch(function () {}).then(function () { setTimeout(function () { delete SPK_BUSY[sym]; }, 60000); });
  }
  function trSparkEl(sym, ch) {
    var W = 64, H = 30, box = el('span'); box.className = 'tr-spk'; box.setAttribute('aria-hidden', 'true');
    var v = TR.spark[sym]; if (!v) { trSparkLoad(sym); return box; }
    v = v.slice(); var p = trPrice(sym); if (p) v[v.length - 1] = p;
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), d = hi - lo || 1, up = ch == null ? v[v.length - 1] >= v[0] : ch >= 0;
    var pts = v.map(function (y, i) { return (i * W / (v.length - 1)).toFixed(1) + ',' + (2 + (hi - y) / d * (H - 6)).toFixed(1); });
    var col = up ? 'var(--up)' : 'var(--dn)', last = pts[pts.length - 1].split(',');
    box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><polygon points="0,' + H + ' ' + pts.join(' ') + ' ' + W + ',' + H + '" fill="' + col + '" opacity=".13"/><polyline points="' + pts.join(' ') + '" fill="none" stroke="' + col + '" stroke-width="1.4" vector-effect="non-scaling-stroke"/><circle cx="' + last[0] + '" cy="' + last[1] + '" r="2" fill="' + col + '"/></svg>';
    box.className = 'tr-spk ' + (up ? 'up' : 'dn'); return box;
  }
  // عدد العملات المعروضة بصيغة عربية صحيحة (عملة واحدة، عملتان، 3 عملات، 11 عملة)
  function trCountTxt(n) { return !n ? '' : n === 1 ? 'عملة واحدة' : n === 2 ? 'عملتان' : n <= 10 ? n + ' عملات' : n + ' عملة'; }
  function trQSet(v) { TR.q = v; $('tr-q-x').hidden = !v; renderTrade(); }
  $('tr-q').addEventListener('input', function () { trQSet(this.value); });
  $('tr-q-x').onclick = function () { var i = $('tr-q'); i.value = ''; trQSet(''); i.focus(); };
  document.querySelectorAll('#tr-sort button').forEach(function (b) { b.onclick = function () {
    TR.sort = b.dataset.sort;
    document.querySelectorAll('#tr-sort button').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
    if (b.scrollIntoView) try { b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); } catch (e) {}
    renderTrade();
  }; });

  // ===== شاشة الزوج =====
  function openPair(sym) { TR.sym = sym; TR.kl = null; TR.hover = null; show('pair'); }
  function loadPair() {
    var c = trCoin(TR.sym); if (!c) return;
    $('pr-logo').src = coinImg(c); $('pr-pair').textContent = c.sym + '/USDT'; var pg = REG.peg(c.sym, (c.nets || [])[0]); $('pr-name').textContent = c.name + (pg && pg.always && !/مغلّف/.test(c.name) ? (c.nets.length === 1 ? ' · نسخة ' + (pg.short !== pg.net ? pg.short + ' على ' : 'على ') + pg.net : ' · نسخة مربوطة') : ''); $('pr-pos-sym').textContent = c.sym;
    document.querySelectorAll('#pr-tf button').forEach(function (b) { b.classList.toggle('on', b.dataset.tf === TR.tf); });
    // شريط الأطر يتمرر أفقياً: نُظهر الإطار المختار في الوسط
    var tfOn = document.querySelector('#pr-tf button.on'); if (tfOn) setTimeout(function () { var bx = tfOn.parentNode, r = tfOn.getBoundingClientRect(), br = bx.getBoundingClientRect(); bx.scrollLeft += (r.left + r.width / 2) - (br.left + br.width / 2); }, 0);
    trRenderTop(); trRenderPos(); prFit(); loadKlines();
    if (!TR.timer) loadTrade();
  }
  function trRenderTop() {
    var t = TR.tick[TR.sym] || {}, p = trPrice(TR.sym), pe = $('pr-price');
    var prev = Number(pe.dataset.v || 0); pe.textContent = fp(p); pe.dataset.v = p || 0;
    // لون السعر الكبير يتبع تغيّر 24 ساعة (كشارة النسبة بجانبه)، فلا يظهر سعر أحمر بجانب +2.7% أخضر
    pe.className = 'ltr' + (isFinite(t.chg) ? (t.chg >= 0 ? ' up' : ' dn') : '');
    var ch = $('pr-chg'); ch.textContent = isFinite(t.chg) ? (t.chg > 0 ? '▲ +' : t.chg < 0 ? '▼ ' : '') + t.chg.toFixed(2) + '%' : '—'; ch.className = 'pr-chg ' + (t.chg >= 0 ? 'up' : t.chg < 0 ? 'dn' : '');
    // التغيّر بالدولار خلال 24 ساعة، وومضة خفيفة عند كل تغيّر في السعر
    var dv = isFinite(t.chg) && p ? p - p / (1 + t.chg / 100) : NaN, cv = $('pr-chgv');
    cv.textContent = isFinite(dv) ? (dv >= 0 ? '+' : '−') + fp(Math.abs(dv)) : ''; cv.className = 'ltr pr-chgv ' + (dv >= 0 ? 'up' : 'dn');
    if (prev && p && p !== prev) { pe.classList.remove('fl-up', 'fl-dn'); void pe.offsetWidth; pe.classList.add(p > prev ? 'fl-up' : 'fl-dn'); }
    $('pr-hi').textContent = fp(t.hi); $('pr-lo').textContent = fp(t.lo); $('pr-vol').textContent = t.vol ? '$' + fVol(t.vol) : '—';
    // نطاق 24 ساعة: أين يقف السعر الآن بين الأدنى والأعلى
    var rgp = t.hi > t.lo && p ? Math.max(0, Math.min(1, (p - t.lo) / (t.hi - t.lo))) : 0.5;
    $('pr-rg-dot').style.left = (rgp * 100).toFixed(1) + '%'; $('pr-rg-fill').style.width = (rgp * 100).toFixed(1) + '%';
    if (TR.kl && TR.kl.length && p) { // يستمر التحديث حتى أثناء قراءة شمعة بالمؤشر (القراءة تبقى على شمعتها)
      var last = TR.kl[TR.kl.length - 1], ms = tfMs(TR.tf), now = Date.now();
      if (now - last.t < ms) { last.c = p; if (p > last.h) last.h = p; if (p < last.l) last.l = p; }
      else if (ms && now - last.t < ms * 3 && TR.tf !== '1w') {
        // بدأت شمعة جديدة: نضيفها بدل تجميد الشارت على شمعة منتهية حتى إعادة التحميل (حجمها يكتمل عند التحميل التالي)
        var nt = last.t + Math.floor((now - last.t) / ms) * ms; TR.kl.push({ t: nt, o: last.c, h: Math.max(p, last.c), l: Math.min(p, last.c), c: p, v: 0 });
       
        try { localStorage.removeItem('sarra.kl.' + TR.sym + '.' + TR.tf); } catch (e) {}
      }
      drawCandles();
    }
    trRenderPos();
  }
  if (location.protocol === 'file:' && window.__core) window.__core.tr = function () { return { TR: TR, top: trRenderTop, tfMs: tfMs, avg: function () { return LC.avg; }, hl: function () { return LC.hl; }, mode: function () { return LCP.line ? 'line' : 'candle'; }, range: function () { return LC.chart && LC.chart.timeScale().getVisibleLogicalRange(); } }; }; // للاختبارات الآلية فقط
  function tfMs(tf) { return { '1m': 6e4, '5m': 3e5, '15m': 9e5, '30m': 18e5, '1h': 36e5, '4h': 144e5, '1d': 864e5, '1w': 6048e5 }[tf]; }
  // شموع Binance (200 شمعة) بصيغة موحّدة { t, o, h, l, c, v }؛ v = حجم التداول بالدولار
  async function binanceKlines(sym, tf) {
    var j = await trJson(BN_API + 'klines?symbol=' + BN_SYM[sym] + '&interval=' + tf + '&limit=200');
    return j.map(function (x) { return { t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[7] }; });
  }
  async function loadKlines() {
    var sym = TR.sym, tf = TR.tf, key = 'sarra.kl.' + sym + '.' + tf, kl = null;
    $('pr-load').hidden = false; $('pr-load').textContent = 'جارٍ تحميل الشموع…';
    kl = cacheGet(key, 60000, 'k');
    if (!kl) {
      try {
        kl = await binanceKlines(sym, tf);
      } catch (e) {
        try { // احتياط CoinGecko (بلا حجم تداول، وفترات أخشن)
          var c = trCoin(sym), days = { '1m': 1, '5m': 1, '15m': 1, '30m': 1, '1h': 7, '4h': 30, '1d': 365, '1w': 'max' }[tf];
          // عبر خادمنا أولاً (ذاكرة مشتركة ولا حجب جغرافي)، ثم CoinGecko مباشرة إن تعذّر
          var g = await marketGet('kind=ohlc&id=' + encodeURIComponent(c.cg) + '&days=' + days, 'https://api.coingecko.com/api/v3/coins/' + c.cg + '/ohlc?vs_currency=usd&days=' + days);
          if (!Array.isArray(g)) throw new Error('MARKET');
          kl = g.map(function (x) { return { t: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: 0 }; });
        } catch (e2) { kl = null; }
      }
      if (kl && kl.length) cachePut(key, 'k', kl);
    }
    if (TR.sym !== sym || TR.tf !== tf) return;
    if (!kl || kl.length < 5) { $('pr-load').textContent = 'تعذّر تحميل الشموع الآن. اضغط لإعادة المحاولة'; $('pr-load').onclick = function () { $('pr-load').onclick = null; loadKlines(); }; return; }
    $('pr-load').hidden = true; TR.kl = kl; TR.hover = null; TR.oldDone = false; drawCandles(); renderAnalysis();
  }
  async function loadOlder() {
    if (TR.oldBusy || TR.oldDone || !TR.kl || !TR.kl.length || TR.kl.length >= 1000) return;
    var sym = TR.sym, tf = TR.tf, first = TR.kl[0].t; TR.oldBusy = true;
    try {
      var j = await trJson(BN_API + 'klines?symbol=' + BN_SYM[sym] + '&interval=' + tf + '&limit=200&endTime=' + (first - 1));
      if (TR.sym !== sym || TR.tf !== tf || TR.kl[0].t !== first) return;
      var more = j.map(function (x) { return { t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[7] }; }).filter(function (k) { return k.t < first; });
      if (!more.length) { TR.oldDone = true; return; }
      TR.kl = more.concat(TR.kl); drawCandles(); // المنظر يبقى ثابتاً (drawNow يزيح النطاق)
    } catch (e) {} finally { TR.oldBusy = false; }
  }
  $('pr-more-btn').onclick = function () { var m = $('pr-more'); m.hidden = !m.hidden; this.textContent = m.hidden ? 'عرض التفاصيل' : 'إخفاء التفاصيل'; };
  document.querySelectorAll('#pr-tf button').forEach(function (b) { b.onclick = function () { TR.tf = b.dataset.tf; document.querySelectorAll('#pr-tf button').forEach(function (x) { x.classList.toggle('on', x === b); }); loadKlines(); }; });

  // ===== المؤشرات =====
  // logic/indicators.js
  function sma(a, n) { return SarraLogic.sma(a, n); }
  function ema(a, n) { return SarraLogic.ema(a, n); }
  function analyze(kl, hkl) { return SarraLogic.analyze(kl, hkl); }
  var HTF = { '15m': '1h', '1h': '4h', '4h': '1d', '1d': '1w', '1w': null };
  async function loadHigherTf() { // شموع الإطار الأعلى للتأكيد (تُحفظ 5 دقائق)
    var sym = TR.sym, tf = HTF[TR.tf]; if (!tf) return null;
    var key = 'sarra.kl.' + sym + '.' + tf;
    var cached = cacheGet(key, 300000, 'k'); if (cached) return cached;
    try { var k = await binanceKlines(sym, tf); cachePut(key, 'k', k); return k; } catch (e) { return null; }
  }
  async function renderAnalysis() {
    var kl = TR.kl, sym = TR.sym, tf = TR.tf; if (!kl || kl.length < 80) { $('pr-ana').hidden = true; return; } $('pr-ana').hidden = false;
    var hk = await loadHigherTf(); if (TR.sym !== sym || TR.tf !== tf || TR.kl !== kl) return;
    var A = analyze(kl, hk), s = A.score == null ? 0 : A.score;
    var lab = s >= 3 ? ['إيجابي', 'buy'] : s <= -3 ? ['سلبي', 'sell'] : ['محايد', ''];
    // الثقة: توافق المؤشرات مع الإطار الأعلى وقوة الاتجاه
    // ونتيجة الاختبار التاريخي: قراءة صدقت أقل من 45% من المرات على هذه العملة لا تُوصف بثقة متوسطة أو عالية
    var bs = s >= 3 ? A.bt.buy : s <= -3 ? A.bt.sell : null, bwr = bs && bs.n >= 5 ? bs.w / bs.n * 100 : null;
    var conf = bwr != null && bwr < 45 ? 'منخفضة' : Math.abs(s) >= 6 && A.agree !== false && (A.adx || 0) >= 20 && (bwr == null || bwr >= 55) ? 'عالية' : Math.abs(s) >= 3 && A.agree !== false ? 'متوسطة' : 'منخفضة';
    var sg = $('pr-sig'); sg.textContent = lab[0]; sg.className = 'pr-sig ' + lab[1];
    $('pr-gauge-dot').style.left = ((s + 10) / 20 * 100).toFixed(1) + '%';
    $('pr-conf').textContent = 'الثقة: ' + conf + (A.agree === true ? ' · يتوافق مع الإطار الأعلى' : A.agree === false ? ' · يعاكس الإطار الأعلى ⚠️' : '');
    // الدقة التاريخية للإشارة الحالية
    var side = s >= 3 ? A.bt.buy : s <= -3 ? A.bt.sell : null, btEl = $('pr-bt');
    if (side && side.n >= 5) {
      var wr = side.w / side.n * 100, avg = side.ret / side.n * 100;
      btEl.textContent = '📊 على ' + sym + ' بهذا الإطار، صدقت القراءات ' + (s > 0 ? 'الإيجابية' : 'السلبية') + ' المماثلة ' + wr.toFixed(0) + '% من المرات (' + side.w + ' من ' + side.n + ') بعد ' + A.bt.H + ' شموع، بمتوسط ' + (avg >= 0 ? '+' : '') + avg.toFixed(2) + '% بعد الرسوم.';
      btEl.className = 'pr-bt ' + (wr >= 55 ? 'up' : wr < 45 ? 'dn' : '');
    } else if (side) { btEl.textContent = '📊 إشارات قليلة مماثلة في الماضي القريب، فلا يمكن قياس دقتها بعد.'; btEl.className = 'pr-bt'; }
    else { var tb = A.bt.buy, ts = A.bt.sell; btEl.textContent = '📊 لا قراءة واضحة الآن. تاريخياً على هذا الإطار: القراءة الإيجابية صدقت ' + (tb.n ? (tb.w / tb.n * 100).toFixed(0) + '%' : '—') + ' والسلبية ' + (ts.n ? (ts.w / ts.n * 100).toFixed(0) + '%' : '—') + ' من المرات.'; btEl.className = 'pr-bt'; }
    var box = $('pr-ind'); box.textContent = '';
    var add = function (t, v, cls, sub) { var d = el('div'); d.appendChild(el('span', null, t)); var b = el('b', null, v); if (cls) b.className = cls; d.appendChild(b); if (sub) d.appendChild(el('small', 'font-size:11px;color:var(--mu);direction:ltr;text-align:right', sub)); box.appendChild(d); };
    add('الاتجاه', A.trend, A.trend === 'صاعد' ? 'up' : A.trend === 'هابط' ? 'dn' : '');
    add('قوة الاتجاه (ADX)', A.adx == null ? '—' : A.adx.toFixed(0) + (A.adx >= 25 ? ' · قوي' : A.adx >= 20 ? ' · متوسط' : ' · ضعيف'));
    add('RSI (14)', A.rsi == null ? '—' : A.rsi.toFixed(1) + (A.rsi > 70 ? ' · تشبّع شراء' : A.rsi < 30 ? ' · تشبّع بيع' : ''), A.rsi > 70 ? 'dn' : A.rsi < 30 ? 'up' : '');
    add('MACD', A.hist == null ? '—' : A.hist > 0 ? 'زخم صاعد' : 'زخم هابط', A.hist > 0 ? 'up' : 'dn');
    add('بولنجر', A.bb == null ? '—' : A.bb > 0.95 ? 'عند الحد العلوي' : A.bb < 0.05 ? 'عند الحد السفلي' : 'داخل النطاق', A.bb > 0.95 ? 'dn' : A.bb < 0.05 ? 'up' : '');
    add('الحجم', A.vol == null || !A.vol ? '—' : A.vol >= 1.5 ? 'مرتفع ×' + A.vol.toFixed(1) : A.vol < 0.6 ? 'ضعيف' : 'عادي');
    add('الإطار الأعلى (' + ({ '1h': '1س', '4h': '4س', '1d': 'يوم', '1w': 'أسبوع' }[HTF[tf]] || '—') + ')', A.hs == null ? '—' : A.hs > 2 ? 'صاعد' : A.hs < -2 ? 'هابط' : 'محايد', A.hs > 2 ? 'up' : A.hs < -2 ? 'dn' : '');
    add('التذبذب (ATR)', A.atrPct.toFixed(2) + '%', '', 'متوسط حركة الشمعة');
    add('أقرب دعم', fp(A.sup), 'up', '−' + ((A.p - A.sup) / A.p * 100).toFixed(1) + '% من السعر');
    add('أقرب مقاومة', fp(A.res), 'dn', '+' + ((A.res - A.p) / A.p * 100).toFixed(1) + '% من السعر');
    // مستويات مقترحة للمعلومة: وقف خسارة تحت الدعم بمسافة ATR، والهدف عند المقاومة
    var stop = Math.min(A.sup, A.p) - A.atrPct / 100 * A.p, rr = (A.res - A.p) / Math.max(A.p - stop, 1e-12);
    add('مستوى وقف محسوب (ATR)', fp(stop), 'dn', '−' + ((A.p - stop) / A.p * 100).toFixed(1) + '% من السعر');
    add('العائد/المخاطرة', rr > 0 ? '1 : ' + rr.toFixed(1) + (rr >= 2 ? ' · جيد' : rr < 1 ? ' · ضعيف' : '') : '—', rr >= 2 ? 'up' : rr < 1 ? 'dn' : '');
  }
