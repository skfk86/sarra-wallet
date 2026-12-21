  // ===== طرق الدفع في سوق P2P (زي بايننس، بس أسرع) =====
  // الأدمن يفعّل الطرق (بنكك وبرافو افتراضياً). المستخدم يحفظ حساباته مرة واحدة، كل إعلان يختار طرقه،
  // والمشتري يفلتر بالطريقة ويختارها في الطلب. الاسم دائماً الاسم الموثّق (حماية تطابق الاسم).
  function pmOf(id) { return SarraLogic.payMethod(id || 'bankak'); }
  function payOn() { return SarraLogic.payOnList(state.p2p.payOn); }
  function pmMark(id, cls) {
    var m = pmOf(id), s = el('span', null, m.mark); s.className = 'pm-mark' + (cls ? ' ' + cls : '');
    s.style.setProperty('--pm', m.color); s.setAttribute('aria-hidden', 'true'); return s;
  }
  // خادم يفصل التوثيق عن بنكك (kyc_v2): بنكك يُدار في «حساباتي» زي برافو. الخادم القديم: بنكك من التوثيق كما كان
  function kycV2() { return !!(state.p2p.me && state.p2p.me.kyc_v2); }
  function mySaved() { var pf = state.p2p.me && state.p2p.me.profile; return (pf && Array.isArray(pf.pay_methods)) ? pf.pay_methods : []; }
  function myOwned() {
    var me = state.p2p.me || {}, pf = me.profile || {};
    if (Array.isArray(me.pay_owned)) return me.pay_owned;
    var r = pf.bankak_account ? ['bankak'] : [];
    mySaved().forEach(function (x) { if (r.indexOf(x.m) < 0) r.push(x.m); });
    return r;
  }
  // رقم الحساب للعرض: بنكك يجي مخفي جزئياً من الخادم، والباقي نخفيه هنا (آخر 4 أرقام)
  function acctOf(id, full) {
    var pf = (state.p2p.me && state.p2p.me.profile) || {};
    if (id === 'bankak') return pf.bankak_account || '';
    var s = mySaved().filter(function (x) { return x.m === id; })[0];
    if (!s) return '';
    return full ? s.acct : '•••• ' + String(s.acct).slice(-4);
  }
  function pmStack(ids) {
    var w = el('span'); w.className = 'pm-stack'; w.setAttribute('aria-label', ids.map(function (i) { return pmOf(i).name; }).join('، '));
    ids.slice(0, 4).forEach(function (i) { w.appendChild(pmMark(i, 'xs')); });
    return w;
  }

  // ----- السوق: فلتر الطريقة ووسوم الكرت -----
  try { state.p2p.pm = localStorage.getItem('sarra.p2p.pm') || 'all'; } catch (e) { state.p2p.pm = 'all'; }
  function renderPmFilter() {
    var on = payOn(), box = $('p2p-pm');
    if (on.indexOf(state.p2p.pm) < 0) state.p2p.pm = 'all';
    box.hidden = on.length < 2 || state.p2p.tab === 'mine';
    // طريقة واحدة بس: زر الترتيب وحده في الصف، فيظهر اسمه كاملاً
    $('p2p-tools').classList.toggle('solo', box.hidden);
    if (box.hidden) return;
    box.textContent = '';
    ['all'].concat(on).forEach(function (id) {
      var b = el('button'); b.type = 'button'; b.className = 'pm-f' + (state.p2p.pm === id ? ' on' : '');
      b.dataset.pm = id; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', state.p2p.pm === id ? 'true' : 'false');
      if (id === 'all') b.appendChild(el('span', null, 'كل الطرق'));
      else { var d = el('i'); d.style.background = pmOf(id).color; b.appendChild(d); b.appendChild(el('span', null, pmOf(id).name)); }
      b.onclick = function () {
        state.p2p.pm = id; try { localStorage.setItem('sarra.p2p.pm', id); } catch (e) {}
        renderOffers();
      };
      box.appendChild(b);
    });
  }
  // وسوم الطرق جنب السعر: لون الطريقة خلفية خفيفة وشريط، والطريقة المفلترة أوضح
  function adPmRow(o) {
    var on = payOn(); if (on.length < 2) return null;
    var row = el('div'); row.className = 'ad-pm'; row.setAttribute('aria-label', 'طرق الدفع');
    SarraLogic.usableMethods(o, on).forEach(function (id) {
      var t = el('span'); t.className = 'pm-tag' + (state.p2p.pm === id ? ' hit' : ''); t.style.setProperty('--pm', pmOf(id).color);
      t.appendChild(el('i')); t.appendChild(el('span', null, pmOf(id).name)); row.appendChild(t);
    });
    return row;
  }

  // ----- شاشة الطلب: اختيار الطريقة -----
  function renderBuyPm(o, sell) {
    var on = payOn(), usable = SarraLogic.usableMethods(o, on), owned = myOwned();
    if (usable.indexOf(state.p2p.buyPm) < 0 || state.p2p.buyPmFor !== o.id) state.p2p.buyPm = SarraLogic.defaultMethod(usable, state.p2p.pm, sell ? owned : null);
    state.p2p.buyPmFor = o.id;
    var card = $('buy-pm'); card.hidden = on.length < 2;
    $('buy-pm-t').textContent = sell ? 'تستلم عن طريق' : 'ادفع عن طريق';
    $('buy-pm-n').textContent = usable.length > 1 ? 'يقبل ' + usable.length + ' طرق' : 'الطريقة الوحيدة في الإعلان';
    var box = $('buy-pm-opts'); box.textContent = '';
    usable.forEach(function (id) {
      var m = pmOf(id), has = !sell || owned.indexOf(id) >= 0, sel = state.p2p.buyPm === id;
      var b = el('button'); b.type = 'button'; b.className = 'pm-opt' + (sel ? ' on' : '') + (has ? '' : ' need');
      b.dataset.pm = id; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', sel ? 'true' : 'false');
      b.style.setProperty('--pm', m.color);
      b.appendChild(pmMark(id));
      var t = el('span'); t.className = 'pm-t';
      t.appendChild(el('b', null, m.name));
      t.appendChild(el('small', null, !sell ? 'من حسابك باسمك الموثّق' : has ? 'على ' + acctOf(id) : 'أضف رقمك (مرة واحدة)'));
      b.appendChild(t);
      var ck = el('span', null, has ? '' : '+'); ck.className = 'pm-ck'; b.appendChild(ck);
      b.onclick = function () {
        if (!has) { openPmSheet(id, function () { state.p2p.buyPm = id; renderBuyPm(o, sell); buyPmTexts(o, sell); calcBuy(); }); return; }
        state.p2p.buyPm = id; renderBuyPm(o, sell); buyPmTexts(o, sell); calcBuy();
      };
      box.appendChild(b);
    });
  }
  function buyPmReady() {
    var o = state.p2p.offer; if (!o || o.side !== 'buy') return true;
    return myOwned().indexOf(state.p2p.buyPm) >= 0;
  }
  // كل النصوص اللي فيها اسم الطريقة في شاشة الطلب (كانت «بنكك» ثابتة)
  function buyPmTexts(o, sell) {
    var m = pmOf(state.p2p.buyPm), pf = state.p2p.me.profile, nf = Number(state.p2p && state.p2p.netFeeBep) || 0.3;
    $('buy-total-l').textContent = sell ? 'ستستلم عبر ' + m.name : 'ستحوّل عبر ' + m.name;
    if (sell) {
      var ac = acctOf(m.id);
      $('buy-sellnote').firstChild.textContent = (ac ? 'ستستلم على حسابك الموثّق في ' + m.name + ': ' + pf.full_name + ' · ' + ac + '. ' : 'أضف رقمك في ' + m.name + ' أولاً من الأعلى. ') +
        'ستودع الكمية في الضمان من محفظتك على BNB Smart Chain (تحتاج قليلاً من BNB للرسوم). إن أُلغيت الصفقة بعد إيداعك تُعاد الكمية بعد خصم رسوم الشبكة (' + nf + ' USDT).';
    } else {
      $('buy-sellnote').firstChild.textContent = 'سيرى البائع اسمك الموثّق: ' + pf.full_name + '. حوّل من حسابك في ' + m.name + ' بنفس هذا الاسم، وإلا لن يحرّر البائع.' +
        (isNewTrader(pf.trades_completed) ? ' حسابك جديد: أقصى صفقة ' + newBuyerMax() + ' USDT حتى تكمل 3 صفقات.' : '');
    }
    var steps = sell
      ? ['تفتح الطلب وتودع الكمية في الضمان من محفظتك.', 'يحوّل لك المشتري المبلغ بالجنيه عبر ' + m.name + ' خلال ' + o.pay_window_min + ' دقيقة.', 'تتأكد من وصول المبلغ إلى حسابك، ثم تحرّر USDT للمشتري.']
      : ['تفتح الطلب، ويحجز البائع USDT في الضمان.', 'تحوّل المبلغ بالجنيه إلى حساب البائع في ' + m.name + ' خلال ' + o.pay_window_min + ' دقيقة، ثم تضغط "حوّلت".', 'يتأكد البائع من وصول المبلغ، فيصلك USDT في محفظتك.'];
    var fl = $('buy-flow'); fl.textContent = ''; steps.forEach(function (t) { fl.appendChild(el('li', null, t)); });
  }

  // ----- إعلان جديد: الطرق المقبولة -----
  function renderNewPm() {
    var on = payOn(), sell = state.p2p.newSide !== 'buy', owned = myOwned();
    if (!state.p2p.newPm || state.p2p.newPmSide !== state.p2p.newSide) {
      // البيع والشراء: الطرق المحفوظة فقط (قرار 21 ديسمبر: لا إعلان بدون حساب دفع محفوظ)
      state.p2p.newPm = on.filter(function (id) { return owned.indexOf(id) >= 0; });
      state.p2p.newPmSide = state.p2p.newSide;
    }
    state.p2p.newPm = state.p2p.newPm.filter(function (id) { return on.indexOf(id) >= 0; });
    var multi = on.length > 1;
    var none = !on.some(function (id) { return owned.indexOf(id) >= 0; });
    $('new-pm').hidden = !multi && !none; $('new-pm-hint').hidden = !multi; $('new-pm-manage').hidden = !multi;
    $('new-pm-need').hidden = !none;
    $('new-pm-add').onclick = function () { openPmSheet(on[0], function () { state.p2p.newPm = null; renderNewPm(); }); };
    $('new-pm-t').textContent = sell ? 'تستلم الدفع عن طريق' : 'تدفع عن طريق';
    $('new-pm-hint').textContent = sell ? 'اختر الطرق اللي بتقبلها. المشتري يختار واحدة منها.' : 'اختر الطرق اللي بتقدر تدفع بيها. البائع يختار واحدة منها.';
    var box = $('new-pm'); box.textContent = '';
    on.forEach(function (id) {
      var m = pmOf(id), has = owned.indexOf(id) >= 0, sel = state.p2p.newPm.indexOf(id) >= 0;
      var b = el('button'); b.type = 'button'; b.className = 'pm-chip' + (sel ? ' on' : '') + (has ? '' : ' need');
      b.dataset.pm = id; b.setAttribute('aria-pressed', sel ? 'true' : 'false'); b.style.setProperty('--pm', m.color);
      b.appendChild(pmMark(id, 'sm')); b.appendChild(el('span', null, m.name));
      if (!has) { var p = el('span', null, '+'); p.className = 'pm-plus'; b.appendChild(p); }
      b.onclick = function () {
        if (!has) { openPmSheet(id, function () { if (state.p2p.newPm.indexOf(id) < 0) state.p2p.newPm.push(id); renderNewPm(); }); return; }
        var i = state.p2p.newPm.indexOf(id);
        if (i >= 0) { if (state.p2p.newPm.length === 1) { toast(P2P_ERRORS.NO_PAY_METHOD, true); return; } state.p2p.newPm.splice(i, 1); }
        else state.p2p.newPm.push(id);
        renderNewPm();
      };
      box.appendChild(b);
    });
    // تستلم على: سطر لكل طريقة مختارة (البيع فقط)
    $('new-pm-recv').hidden = !sell;
    document.querySelector('#new-pm-recv [data-pm=bankak]').hidden = state.p2p.newPm.indexOf('bankak') < 0;
    var rows = $('new-pm-rows'), pf = (state.p2p.me && state.p2p.me.profile) || {}; rows.textContent = '';
    state.p2p.newPm.filter(function (id) { return id !== 'bankak'; }).forEach(function (id) {
      var r = el('div'); r.className = 'pm-recv-row'; r.dataset.pm = id;
      r.appendChild(pmMark(id, 'sm'));
      r.appendChild(el('b', null, (pf.full_name || '') + ' · ' + acctOf(id)));
      rows.appendChild(r);
    });
  }
  $('new-pm-manage').onclick = function () { openPayMethods(); };

  // ----- حساباتي (إدارة طرق الدفع) -----
  async function openPayMethods() {
    if (!(await ensureProfile())) return;
    var pf = state.p2p.me.profile;
    if (pf.verify_status !== 'approved') { toast('وثّق حسابك أولاً، بعدها تضيف طرق الدفع', true); openVerify(); return; }
    renderPay(); show('p2p-pay');
  }
  function renderPay() {
    var pf = state.p2p.me.profile, on = payOn(), saved = mySaved();
    $('pay-holder').textContent = pf.full_name || '—';
    var ids = SarraLogic.PAY_CATALOG.map(function (m) { return m.id; }).filter(function (id) {
      return on.indexOf(id) >= 0 || id === 'bankak' || saved.some(function (x) { return x.m === id; });
    });
    var box = $('pay-list'); box.textContent = '';
    ids.forEach(function (id, i) {
      var m = pmOf(id), ac = acctOf(id, true), off = on.indexOf(id) < 0;
      var r = el('div'); r.className = 'pm-row' + (ac ? '' : ' empty') + (off ? ' off' : ''); r.dataset.pm = id; r.style.setProperty('--i', i);
      r.appendChild(pmMark(id, 'lg'));
      var t = el('div'); t.className = 'pm-t';
      var nm = el('div', 'display:flex;align-items:center;gap:6px'); nm.appendChild(el('b', null, m.name));
      if (off) { var bd = el('span', null, 'متوقفة حالياً'); bd.className = 'pm-off'; nm.appendChild(bd); }
      t.appendChild(nm);
      var sub = el('small', null, ac || 'غير مضاف'); if (ac) sub.className = 'ltr'; t.appendChild(sub);
      r.appendChild(t);
      var act = el('div'); act.className = 'pm-acts';
      if (id === 'bankak' && !kycV2()) {
        var ch = el('button', null, 'تغيير'); ch.type = 'button'; ch.className = 'chip pm-sm';
        ch.onclick = async function () {
          if (!(await askConfirm('تغيير حساب بنكك يتطلب مراجعة جديدة لبياناتك، وتتوقف إعلاناتك الحالية حتى يُقبل الطلب. متابعة؟'))) return;
          openVerify(false, true);
        };
        act.appendChild(ch);
      } else if (ac) {
        var ed = el('button', null, 'تعديل'); ed.type = 'button'; ed.className = 'chip pm-sm';
        ed.onclick = function () { openPmSheet(id, renderPay); };
        var del = el('button'); del.type = 'button'; del.className = 'pm-del'; del.setAttribute('aria-label', 'حذف ' + m.name);
        del.innerHTML = '<svg class="i" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>';
        del.onclick = async function () {
          if (!(await askConfirm('حذف حساب ' + m.name + '؟ الإعلانات الجديدة ما بتقدر تستخدمه لحدي ما تضيفه تاني.', false, 'حذف', 'رجوع'))) return;
          try { await (id === 'bankak' ? savePayMethods(saved, '') : savePayMethods(saved.filter(function (x) { return x.m !== id; }))); toast('حُذف حساب ' + m.name); renderPay(); }
          catch (e) { toast(p2pErr(e), true); }
        };
        act.appendChild(ed); act.appendChild(del);
      } else {
        var ad = el('button', null, '+ إضافة'); ad.type = 'button'; ad.className = 'pm-add';
        ad.onclick = function () { openPmSheet(id, renderPay); };
        act.appendChild(ad);
      }
      r.appendChild(act);
      box.appendChild(r);
    });
  }
  // bankak: undefined = بلا تغيير، '' = حذف، رقم = حفظ (kyc_v2 فقط)
  async function savePayMethods(list, bankak) {
    var q = { methods: list }; if (bankak !== undefined) q.bankak = bankak;
    var r = await p2p('paymethods.set', q);
    var me = state.p2p.me; me.profile.pay_methods = r.pay_methods; me.pay_owned = r.pay_owned;
    if (bankak !== undefined) me.profile.bankak_account = r.bankak_account || null;
    state.p2p.cache = {};
    fetchMe(true).then(function (m) { state.p2p.me = m; }, function () {});
    return r;
  }
  // نافذة الإضافة: الاسم ثابت (الموثّق)، يكتب الرقم بس
  function openPmSheet(id, done) {
    var pf = state.p2p.me && state.p2p.me.profile;
    if (!pf || pf.verify_status !== 'approved') { toast('وثّق حسابك أولاً، بعدها تضيف طرق الدفع', true); openVerify(); return; }
    var on = payOn(), cands = on.filter(function (x) { return x !== 'bankak' || kycV2(); });
    var pick = $('pm-sh-pick');
    function set(mid) {
      var m = pmOf(mid), cur = acctOf(mid, true);
      state.p2p.pmSheet = { id: mid, done: done };
      var mk = $('pm-sh-mark'); mk.textContent = m.mark; mk.style.setProperty('--pm', m.color);
      $('pm-sh-title').textContent = (cur ? 'تعديل ' : 'إضافة ') + m.name;
      // بنكك يجي من الخادم مخفي جزئياً، فنعرضه تلميحاً ويكتب الرقم كامل
      $('pm-sh-l').textContent = m.acct; $('pm-sh-acct').value = mid === 'bankak' ? '' : (cur || '');
      $('pm-sh-acct').placeholder = mid === 'bankak' && cur ? cur : '';
      pick.querySelectorAll('[data-pm]').forEach(function (b) { var s = b.dataset.pm === mid; b.classList.toggle('on', s); b.setAttribute('aria-checked', s ? 'true' : 'false'); });
    }
    pick.textContent = ''; pick.hidden = !!id;
    if (!id) cands.forEach(function (x) {
      var b = el('button'); b.type = 'button'; b.className = 'pm-chip'; b.dataset.pm = x; b.setAttribute('role', 'radio'); b.style.setProperty('--pm', pmOf(x).color);
      b.appendChild(pmMark(x, 'sm')); b.appendChild(el('span', null, pmOf(x).name)); b.onclick = function () { set(x); }; pick.appendChild(b);
    });
    $('pm-sh-holder').textContent = pf.full_name || '—';
    $('pm-sh-err').hidden = true; set(id || cands[0] || 'bravo');
    $('pm-sheet').classList.add('show');
    setTimeout(function () { try { $('pm-sh-acct').focus(); } catch (e) {} }, 220);
  }
  $('pm-sh-acct').oninput = function () { $('pm-sh-err').hidden = true; };
  $('pm-sh-no').onclick = function () { $('pm-sheet').classList.remove('show'); };
  $('pm-sheet').onclick = function (e) { if (e.target === this) this.classList.remove('show'); };
  $('pm-sh-go').onclick = async function () {
    var S = state.p2p.pmSheet; if (!S) return;
    var btn = this, v = SarraLogic.cleanAcct($('pm-sh-acct').value);
    if (!SarraLogic.validAcct(v)) { $('pm-sh-err').textContent = P2P_ERRORS.BAD_PAY_ACCOUNT; $('pm-sh-err').hidden = false; return; }
    btn.disabled = true; $('pm-sh-err').hidden = true;
    try {
      if (S.id === 'bankak') await savePayMethods(mySaved(), v);
      else await savePayMethods(mySaved().filter(function (x) { return x.m !== S.id; }).concat([{ m: S.id, acct: v }]));
      $('pm-sheet').classList.remove('show'); toast('تم حفظ ' + pmOf(S.id).name);
      if (S.done) S.done();
    } catch (e) { $('pm-sh-err').textContent = p2pErr(e); $('pm-sh-err').hidden = false; }
    btn.disabled = false;
  };
  // حسابي: سطر «طرق الدفع» للموثّقين
  function renderAccPm(pf, st) {
    var ok = st === 'approved';
    $('acc-pm-h').hidden = !ok; $('acc-pm-card').hidden = !ok;
    if (ok) $('acc-pm-sum').textContent = myOwned().map(function (id) { return pmOf(id).name; }).join('، ') || 'أضف حساباتك';
  }
  $('acc-pm').onclick = function () { openPayMethods(); };

  // ----- لوحة الأدمن: تفعيل الطرق -----
  function renderAdmPm() {
    var on = payOn(), box = $('adm-pm-list'); box.textContent = '';
    $('adm-pm-n').textContent = 'مفعّل ' + on.length + ' من ' + SarraLogic.PAY_CATALOG.length;
    SarraLogic.PAY_CATALOG.forEach(function (m) {
      var r = el('div'); r.className = 'li'; r.style.cssText = 'cursor:default;padding:6px 0;gap:12px';
      r.appendChild(pmMark(m.id));
      var t = el('span'); t.className = 't'; t.textContent = m.name; r.appendChild(t);
      var sw = el('button'); sw.type = 'button'; sw.className = 'switch'; sw.setAttribute('role', 'switch'); sw.dataset.pm = m.id;
      sw.setAttribute('aria-checked', on.indexOf(m.id) >= 0 ? 'true' : 'false'); sw.setAttribute('aria-label', 'تفعيل ' + m.name);
      sw.appendChild(el('span'));
      sw.onclick = async function () {
        var cur = payOn(), want = cur.indexOf(m.id) < 0;
        var next = want ? cur.concat([m.id]) : cur.filter(function (x) { return x !== m.id; });
        if (!next.length) { toast(P2P_ERRORS.NO_PAY_METHOD, true); return; }
        if (!want && !(await askConfirm('قفل ' + m.name + '؟ الإعلانات اللي بتقبلها بس تختفي من السوق، وما بتنفتح بيها طلبات جديدة لحدي ما تفتحها تاني.', false, 'قفل', 'رجوع'))) return;
        sw.disabled = true;
        try {
          var res = await p2p('admin.paymethods.set', { on: next });
          state.p2p.payOn = res.pay_on; if (state.p2p.me) state.p2p.me.pay_on = res.pay_on; state.p2p.cache = {};
          toast((want ? 'فُعّلت ' : 'قُفلت ') + m.name); renderAdmPm();
        } catch (e) { toast(p2pErr(e), true); sw.disabled = false; }
      };
      r.appendChild(sw); box.appendChild(r);
    });
  }
  $('p2p-admin-btn').addEventListener('click', renderAdmPm);
