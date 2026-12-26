  // ===== التوثيق =====
  function openVerify(noShow, change) {
    var pf = (state.p2p.me && state.p2p.me.profile) || {}, s = pf.verify_status || 'none';
    state.p2p.verifyChange = !!change && s === 'approved';
    if (state.p2p.verifyChange) s = 'none';
    var st = $('ver-state'), steps = document.querySelectorAll('#s-p2p-verify .steps3 span');
    steps.forEach(function (x, i) { x.classList.toggle('on', i === 0 || (i === 1 && s === 'pending')); });
    st.hidden = s === 'none' && !state.p2p.verifyChange;
    // خادم kyc_v2: التوثيق للهوية فقط (الاسم والهاتف والصورة)، وحسابات الدفع كلها من «حساباتي». الخادم القديم: بنكك جزء من التوثيق
    var v2 = kycV2(), chg = state.p2p.verifyChange;
    $('ver-acct-w').hidden = v2; $('ver-why-pm').hidden = !v2;
    $('ver-name-l').textContent = v2 ? 'الاسم الرباعي كما في الهوية' : 'الاسم الرباعي كما في الهوية وبنكك';
    $('ver-h').textContent = chg ? 'تعديل بيانات التوثيق' : 'وثّق هويتك مرة واحدة';
    $('ver-intro').textContent = chg ? 'غيّر اسمك أو رقمك وأرسل صورة الهوية من جديد للمراجعة.' : v2 ? 'التوثيق يحمي المشترين والبائعين: كل من يتداول في السوق شخص حقيقي باسمه.' : 'التوثيق مطلوب مرة واحدة قبل نشر أي إعلان بيع. المشتري يرى اسمك وحساب بنكك فقط عند فتح طلب معك.';
    if (chg) { st.className = 'note warn'; st.textContent = v2 ? 'التعديل يُراجَع قبل اعتماده، وتتوقف إعلاناتك الحالية حتى يُقبل. لتغيير رقم بنكك أو برافو فقط، عدّله من «حساباتي» بدون مراجعة.' : 'لتغيير حساب بنكك أرسل بياناتك مع الحساب الجديد (بنفس اسمك). تتوقف إعلاناتك الحالية حتى يُقبل الطلب.'; if (pf.full_name) $('ver-name').value = pf.full_name; }
    $('ver-pending').hidden = s !== 'pending'; document.querySelector('#s-p2p-verify .steps3').hidden = s === 'pending';
    if (s === 'pending') st.hidden = true;
    if (s === 'rejected') { st.className = 'note err'; st.textContent = 'رُفض طلب التوثيق' + (pf.verify_note ? ': ' + pf.verify_note : '') + '. صحّح البيانات وأرسل مرة أخرى.'; }
    $('ver-form').hidden = s === 'pending';
    $('ver-err').hidden = true;
    if (!noShow) show('p2p-verify');
  }
  // تصغير الصورة على الجهاز إلى JPEG حتى ~1280px لتقليل حجم الرفع
  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var s = Math.min(1, 1280 / Math.max(img.width, img.height));
        var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var q = 0.82, out = c.toDataURL('image/jpeg', q);
        while (out.length * 0.75 > 580000 && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
        resolve(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('BAD_ID_IMAGE')); };
      img.src = url;
    });
  }
  async function sha256Hex(s) {
    var d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(d)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  $('ver-pick').addEventListener('click', function () { state.pickingAt = Date.now(); });
  $('ver-file').onchange = async function () {
    var f = this.files && this.files[0]; if (!f) return;
    try {
      state.p2p.idImg = await compressImage(f);
      $('ver-prev').src = state.p2p.idImg; $('ver-prev').hidden = false; $('ver-pick-txt').hidden = true;
    } catch (e) { toast(p2pErr(e), true); }
  };
  $('ver-go').onclick = async function () {
    var btn = this; $('ver-err').hidden = true;
    if (!state.p2p.idImg) { $('ver-err').textContent = 'أضف صورة الهوية'; $('ver-err').hidden = false; return; }
    btn.disabled = true;
    try {
      await p2p('verify.submit', {
        full_name: $('ver-name').value, phone: asPhone($('ver-phone').value) || $('ver-phone').value, bankak_account: kycV2() ? '' : $('ver-acct').value,
        image_sha256: await sha256Hex(state.p2p.idImg), change: !!state.p2p.verifyChange,
        phone_link: $('ver-phone-link').checked, evm: (await core.evmAddress().catch(function () { return null; })) || undefined
      }, false, state.p2p.idImg);
      try { localStorage.setItem('sarra.wantPhone', $('ver-phone-link').checked ? '1' : '0'); } catch (e) {}
      state.p2p.idImg = null; state.p2p.verifyChange = false;
      state.p2p.me = await fetchMe(true); renderMe();
      toast('أُرسل طلب التوثيق');
      openVerify(true);
    } catch (e) { $('ver-err').textContent = p2pErr(e); $('ver-err').hidden = false; }
    btn.disabled = false;
  };
  function admGoVerify() { $('adm-verify').click(); setTimeout(function () { $('adm-verify').scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50); }
  // الإعلانات النشطة: كل إعلان مع حالته في السوق، وسبب اختفائه إن لم يظهر، وزر إيقاف
  var HIDDEN = { PRICE_OUT_OF_RANGE: 'مخفي: السعر خارج نطاق سعر الصرف الحالي', NETWORK_TRC20: 'مخفي: شبكة TRC20 (السوق يعرض BEP20 فقط)', BELOW_MIN: 'مخفي: الكمية المتبقية أقل من الحد الأدنى', SELLER_BANNED: 'مخفي: البائع محظور' };
  // نص مقترح للسبب يعدّله المشرف قبل الإرسال
  var STOP_PRESET = {
    IDLE: 'أُوقف إعلانك لأنك لم تظهر في السوق منذ فترة طويلة، حتى لا يفتح أحد طلباً لا يجد من يردّ عليه. يمكنك نشر إعلان جديد متى عدت.',
    PRICE_OUT_OF_RANGE: 'أُوقف إعلانك لأن سعره خارج نطاق سعر الصرف الحالي. انشر إعلاناً جديداً بسعر قريب من السوق.',
    NETWORK_TRC20: 'أُوقف إعلانك لأنه على شبكة TRC20، والسوق يعمل الآن على BNB Chain (BEP20) فقط. انشر إعلاناً جديداً عليها.',
    BELOW_MIN: 'أُوقف إعلانك لأن الكمية المتبقية أقل من الحد الأدنى للطلب. انشر إعلاناً جديداً بكمية مناسبة.'
  };
  async function admOpenOffers(reload) {
    $('orders-title').textContent = 'الإعلانات النشطة'; if (reload !== true) show('p2p-orders');
    var box = $('orders-list'); emptyMsg(box, 'جارٍ التحميل…');
    try {
      var r = await p2p('admin.offers'), list = r.offers || []; box.textContent = '';
      if (!list.length) return emptyMsg(box, 'لا توجد إعلانات نشطة');
      var hid = list.filter(function (o) { return o.hidden; }).length;
      var sum = el('div'); sum.className = 'adq-sum';
      [[list.length - hid, 'ظاهر في السوق'], [hid, 'نشط لكنه مخفي']].forEach(function (x, i) { var d = el('div'); d.appendChild(el('b', i && x[0] ? 'color:var(--danger)' : null, String(x[0]))); d.appendChild(el('span', null, x[1])); sum.appendChild(d); });
      box.appendChild(sum);
      if (r.range) box.appendChild(el('p', 'margin:0 0 10px;font-size:12.5px;color:var(--mu)', 'نطاق السعر الحالي: ' + fmt(r.range.min) + ' – ' + fmt(r.range.max) + ' ج.س'));
      list.forEach(function (o) {
        var c = el('div'); c.className = 'adq' + (o.hidden ? '' : ' ok');
        var top = el('div'); top.className = 'adq-top';
        top.appendChild(el('b', null, (o.side === 'buy' ? 'شراء ' : 'بيع ') + fmt(o.available_usdt) + ' USDT · ' + fmt(o.price_sdg) + ' ج.س'));
        var tag = el('span', null, o.hidden ? 'مخفي' : 'ظاهر'); tag.className = 'adq-tag'; top.appendChild(tag); c.appendChild(top);
        c.appendChild(el('span', 'font-size:13px', (o.nickname || '—') + ' · ' + (o.network || 'TRC20') + ' · الحد ' + fmt(o.min_usdt) + '–' + fmt(o.max_usdt)));
        c.appendChild(el('span', 'font-size:12.5px;color:var(--mu)', seenLabel(o.last_seen)[0]));
        if (o.hidden) { var w = el('span', null, HIDDEN[o.hidden] || o.hidden); w.className = 'adq-reason'; c.appendChild(w); }
        var b = el('button', null, 'إيقاف الإعلان'); b.type = 'button'; b.className = 'btn btn-ghost'; b.style.cssText = 'color:var(--err);margin-top:4px';
        b.onclick = async function () {
          var reason = await askConfirm('اكتب سبب الإيقاف. يراه صاحب الإعلان ويصله إشعار به. الطلبات القائمة لا تتأثر.', true, 'إيقاف الإعلان', 'رجوع', STOP_PRESET[o.hidden] || STOP_PRESET.IDLE);
          if (!reason) return;
          try { await p2p('admin.offer.stop', { id: o.id, reason: reason }); toast('أُوقف الإعلان وأُبلغ صاحبه'); admOpenOffers(true); } catch (e) { toast(p2pErr(e), true); }
        };
        c.appendChild(b); box.appendChild(c);
      });
    } catch (e) { emptyMsg(box, p2pErr(e)); }
  }
  $('adm-verify').onclick = async function () {
    var box = $('adm-verify-list'); emptyMsg(box, 'جارٍ التحميل…');
    try {
      var list = (await p2p('admin.verify.list')).pending;
      box.textContent = '';
      if (!list.length) return emptyMsg(box, 'لا توجد طلبات توثيق');
      list.forEach(function (v) {
        var c = el('div'); c.className = 'ad';
        // بطاقة مراجعة: كل بيان في سطر باسمه، بخط كبير وزر نسخ، والهوية تُكبَّر بلمسة للمقارنة
        c.appendChild(el('div', 'font-size:12px;color:var(--mu)', v.change_from ? 'طلب تغيير بيانات' : 'طلب توثيق جديد'));
        if (v.change_from && v.change_from !== v.bankak_account) c.appendChild(el('span', 'font-size:12px;font-weight:700;color:var(--warn)', 'حساب بنكك يتغيّر من ' + v.change_from + ' إلى ' + (v.bankak_account || '—') + ' (الرفض يعيد الحساب القديم)'));
        else if (v.change_from) c.appendChild(el('span', 'font-size:12px;font-weight:700;color:var(--warn)', 'تعديل بيانات حساب موثّق (الرفض يعيد البيانات القديمة)'));
        var tbl = el('div', 'display:grid;gap:0;border:1px solid var(--line);border-radius:12px;overflow:hidden');
        [['الاسم الكامل', v.full_name, false], ['رقم الهاتف', v.phone, true], ['اسم السوق', v.nickname || '—', false], ['المحفظة', v.address, true]].forEach(function (r, i) {
          var row = el('div', 'display:flex;align-items:center;gap:8px;padding:10px 12px' + (i ? ';border-top:1px solid var(--line)' : ''));
          var col = el('div', 'flex:1;min-width:0;display:grid;gap:2px');
          col.appendChild(el('span', 'font-size:11px;color:var(--mu)', r[0]));
          col.appendChild(el('span', 'font-size:' + (r[0] === 'المحفظة' ? '12px' : '16px') + ';font-weight:700;word-break:break-all' + (r[2] ? ';direction:ltr;text-align:right;font-variant-numeric:tabular-nums' : ''), r[1] || '—'));
          row.appendChild(col);
          if (r[2] && r[1]) { var cp = el('button', 'height:32px;padding:0 12px;font-size:12px;width:auto;flex:none', 'نسخ'); cp.type = 'button'; cp.className = 'btn btn-ghost'; cp.dataset.copy = r[0]; cp.onclick = function () { copyText(r[1]); }; row.appendChild(cp); }
          tbl.appendChild(row);
        });
        c.appendChild(tbl);
        if (v.dups && v.dups.length) {
          var banned = v.dups.some(function (d) { return d.banned; });
          c.appendChild(el('span', 'font-size:12px;font-weight:700;color:var(--err)', '⚠️ نفس رقم الهاتف أو الحساب مستخدم في ' + v.dups.length + ' محفظة أخرى' + (banned ? '، منها محفظة محظورة' : '') + '. قد يكون شخصاً يفتح حسابات متعددة أو ينتحل هوية غيره: ' + v.dups.map(function (d) { return d.address.slice(0, 6) + '…' + d.address.slice(-4) + (d.banned ? ' (محظورة)' : d.verified ? ' (موثّقة)' : ''); }).join('، ')));
        }
        if (v.image_url) {
          c.appendChild(el('span', 'font-size:12px;color:var(--mu)', 'صورة الهوية: قارن الاسم فيها بالاسم أعلاه. المس الصورة لتكبيرها'));
          var im = el('img', 'width:100%;border-radius:12px;cursor:zoom-in'); im.src = v.image_url; im.alt = 'صورة الهوية';
          im.onclick = function () {
            var ov = el('div', 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;overflow:auto;touch-action:pinch-zoom');
            var big = el('img', 'max-width:none;width:200%;height:auto'); big.src = v.image_url; big.alt = 'صورة الهوية مكبّرة';
            var x = el('button', 'position:fixed;top:16px;left:16px;height:40px;padding:0 16px', 'إغلاق'); x.type = 'button'; x.className = 'btn btn-primary';
            ov.appendChild(big); ov.appendChild(x); x.onclick = function () { ov.remove(); }; document.body.appendChild(ov);
          };
          c.appendChild(im);
        } else c.appendChild(el('span', 'font-size:12px;color:var(--err)', 'لا توجد صورة هوية'));
        var row = el('div', 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px');
        var ok = el('button', null, 'قبول'); ok.type = 'button'; ok.className = 'btn btn-primary'; ok.style.height = '44px';
        var no = el('button', 'color:var(--err)', 'رفض'); no.type = 'button'; no.className = 'btn btn-ghost'; no.style.height = '44px';
        var decide = async function (approve) {
          if (approve && !(await askConfirm('قبول توثيق ' + v.full_name + '؟ تأكد أن الاسم في الهوية يطابق الاسم المكتوب، وأن الصورة واضحة. بعد القبول يستطيع البيع في السوق.' + (v.dups && v.dups.length ? ' ⚠️ انتبه: بياناته مكررة في محفظة أخرى.' : '')))) return;
          var note = approve ? '' : await askConfirm('سبب الرفض (يراه المستخدم):', true);
          if (!approve && !note) return;
          try { await p2p('admin.verify.decide', { address: v.address, approve: approve, note: note }); toast(approve ? 'تم التوثيق' : 'تم الرفض'); c.remove(); }
          catch (e) { toast(p2pErr(e), true); }
        };
        ok.onclick = function () { decide(true); }; no.onclick = function () { decide(false); };
        row.appendChild(ok); row.appendChild(no); c.appendChild(row);
        box.appendChild(c);
      });
    } catch (e) { emptyMsg(box, p2pErr(e)); }
  };

  // ===== طلباتي ولوحة المشرف =====
  var STATUS = {
    awaiting_deposit: ['بانتظار إيداع البائع في الضمان', 'warn'], funded: ['محجوز في الضمان · حوّل المبلغ', 'ok'],
    paid: ['المشتري أكّد الدفع · بانتظار تأكيد البائع', 'warn'], releasing: ['جارٍ إرسال USDT للمشتري…', 'warn'],
    released: ['اكتملت الصفقة', 'ok'], release_failed: ['تأخر الإرسال · المشرف يتابع', 'err'],
    cancelled: ['أُلغي الطلب', 'warn'], refunding: ['جارٍ إرجاع USDT للبائع…', 'warn'], refunded: ['أُعيد USDT للبائع', 'warn'],
    refund_failed: ['تأخر الإرجاع · المشرف يتابع', 'err'], disputed: ['نزاع مفتوح · المشرف يراجع الأدلة', 'err']
  };
  // طلباتي: نشطة/منتهية + شراء/بيع (بدل قائمة واحدة مختلطة). المشرف يرى الطابور كما هو
  var ORD = { tab: 'active', side: 'all' }, DONE = { released: 1, cancelled: 1, refunded: 1 };
  function renderOrderList(box, list, adminView) {
    box.textContent = '';
    if (!list.length) return emptyMsg(box, adminView ? 'لا توجد نزاعات' : 'لا توجد طلبات');
    var me = state.p2p.me && state.p2p.me.profile ? state.p2p.me.profile.address : null;
    var sideOf = function (o) { return o.buyer === me ? 'buy' : 'sell'; };
    var shown = list;
    if (!adminView) {
      var n = { active: 0, done: 0 };
      list.forEach(function (o) { n[DONE[o.status] ? 'done' : 'active']++; });
      var bar = function (opts, cur, set) {
        var r = el('div', 'display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap'); r.className = 'chips';
        opts.forEach(function (x) {
          var c = el('button', null, x[1]); c.type = 'button'; c.className = 'chip' + (cur === x[0] ? ' on' : ''); c.setAttribute('aria-pressed', cur === x[0] ? 'true' : 'false');
          c.onclick = function () { set(x[0]); renderOrderList(box, list, false); }; r.appendChild(c);
        }); box.appendChild(r);
      };
      bar([['active', 'نشطة (' + n.active + ')'], ['done', 'منتهية (' + n.done + ')']], ORD.tab, function (v) { ORD.tab = v; });
      bar([['all', 'الكل'], ['buy', 'شراء'], ['sell', 'بيع']], ORD.side, function (v) { ORD.side = v; });
      shown = list.filter(function (o) { return (ORD.tab === 'done') === !!DONE[o.status] && (ORD.side === 'all' || sideOf(o) === ORD.side); });
      if (!shown.length) { box.appendChild(el('p', 'color:var(--mu);text-align:center;padding:24px 0', ORD.tab === 'active' ? 'لا توجد طلبات نشطة' : 'لا توجد طلبات منتهية')); return; }
    }
    if (adminView) return renderAdminQueue(box, shown);
    shown.forEach(function (o) {
      var mine = adminView ? '' : (sideOf(o) === 'buy' ? 'شراء' : 'بيع');
      var row = el('button', 'width:100%;text-align:start;background:var(--s1);border:1px solid var(--line);border-radius:16px;padding:12px 14px;margin-bottom:8px;display:flex;flex-direction:column;gap:4px;color:inherit;font:inherit;cursor:pointer');
      row.type = 'button';
      var t = el('b', 'font-size:14px');
      if (mine) t.appendChild(el('span', 'color:' + (mine === 'شراء' ? 'var(--ac)' : 'var(--danger)'), mine + ' '));
      t.appendChild(document.createTextNode(fmt(o.amount_usdt) + ' USDT · ' + fmt(o.total_sdg) + ' ج.س'));
      row.appendChild(t);
      row.appendChild(el('span', 'font-size:12px;color:var(--mu)', (STATUS[o.status] || [o.status])[0] + ' · ' + new Date(o.created_at).toLocaleString('ar', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
      row.onclick = function () { openOrder(o.id); };
      box.appendChild(row);
    });
  }
  // قائمة المشرف: ملخص أعلى القائمة، ثم بطاقة لكل حالة (الأقدم أولاً) فيها الطرفان والسبب وأدلة كل طرف ومدة الانتظار
  function renderAdminQueue(box, list) {
    var by = function (o) { return o.receipts_by || { buyer: 0, seller: 0 }; };
    var dsp = list.filter(function (o) { return o.status === 'disputed'; });
    var late = list.filter(function (o) { return Date.now() - Date.parse(o.updated_at || o.created_at) > 864e5; }).length;
    var sum = el('div'); sum.className = 'adq-sum';
    [[dsp.length, 'نزاع مفتوح'], [list.length - dsp.length, 'دفعة عالقة/فاشلة'], [late, 'أكثر من 24 ساعة']].forEach(function (x, i) {
      var d = el('div'); var b = el('b', i === 2 && x[0] ? 'color:var(--danger)' : null, String(x[0])); d.appendChild(b); d.appendChild(el('span', null, x[1])); sum.appendChild(d);
    });
    box.appendChild(sum);
    list.slice().sort(function (a, b) { return Date.parse(a.updated_at || a.created_at) - Date.parse(b.updated_at || b.created_at); }).forEach(function (o) {
      var isD = o.status === 'disputed', t = o.updated_at || o.created_at, old = Date.now() - Date.parse(t) > 864e5, r = by(o);
      var c = el('button'); c.type = 'button'; c.className = 'adq' + (isD ? '' : ' warn');
      var top = el('div'); top.className = 'adq-top';
      top.appendChild(el('b', 'direction:ltr', fmt(o.amount_usdt) + ' USDT · ' + fmt(o.total_sdg) + ' ج.س'));
      var tag = el('span', null, isD ? 'نزاع' : (STATUS[o.status] || [o.status])[0]); tag.className = 'adq-tag'; top.appendChild(tag);
      c.appendChild(top);
      var pr = el('span', null, 'المشتري: ' + ((o.buyer_profile || {}).nickname || '—') + '  ←  البائع: ' + ((o.seller_profile || {}).nickname || '—')); pr.className = 'adq-parties'; c.appendChild(pr);
      if (o.dispute_reason) { var rs = el('span', null, '«' + o.dispute_reason + '»'); rs.className = 'adq-reason'; c.appendChild(rs); }
      var ft = el('div'); ft.className = 'adq-foot';
      var chip = function (txt, cls) { var x = el('span', null, txt); if (cls) x.className = cls; ft.appendChild(x); };
      chip((old ? '⏱ ' : '') + agoText(t), old ? 'late' : '');
      if (isD) { chip('دليل المشتري ' + r.buyer + '/3', r.buyer ? 'ok' : ''); chip('دليل البائع ' + r.seller + '/3', r.seller ? 'ok' : ''); }
      c.appendChild(ft);
      c.onclick = function () { openOrder(o.id); };
      box.appendChild(c);
    });
  }
  $('p2p-orders-btn').onclick = async function () {
    if (!(await ensureProfile())) return;
    $('orders-title').textContent = 'طلباتي'; show('p2p-orders');
    emptyMsg($('orders-list'), 'جارٍ التحميل…');
    try { renderOrderList($('orders-list'), (await p2p('orders.mine')).orders, false); } catch (e) { emptyMsg($('orders-list'), p2pErr(e)); }
  };
  // ===== لوحة الأدمن =====
  state.p2p.band = 3;
  function admRange() {
    var v = Number($('adm-rate').value), b = state.p2p.band;
    $('adm-range').textContent = v > 0 ? 'سيُقبل من ' + fmt(v * (1 - b / 100)) + ' إلى ' + fmt(v * (1 + b / 100)) + ' ج.س' : '';
  }
  $('adm-rate').oninput = admRange;
  document.querySelectorAll('[data-band]').forEach(function (b) {
    b.onclick = function () { state.p2p.band = Number(b.dataset.band); document.querySelectorAll('[data-band]').forEach(function (x) { x.classList.toggle('on', x === b); }); admRange(); };
  });
  $('p2p-admin-btn').onclick = async function () {
    show('p2p-admin');
    var r = state.p2p.rate;
    if (r && r.sdg_per_usdt) {
      $('adm-rate').value = r.sdg_per_usdt; state.p2p.band = r.band_pct || 3;
      document.querySelectorAll('[data-band]').forEach(function (x) { x.classList.toggle('on', Number(x.dataset.band) === state.p2p.band); });
    }
    admRange();
    admPauseLoad();
    var box = $('adm-stats'); box.textContent = '';
    try {
      var s = await p2p('admin.stats');
      // «يحتاج إجراءً الآن»: ما ينتظر قرارك، بضغطة تفتحه. لا شيء = شريط أخضر مطمئن
      var todo = $('adm-todo'); todo.textContent = '';
      var acts = [[s.pending_verify || 0, 'طلب توثيق', 'طلبات توثيق', admGoVerify], [s.disputes || 0, 'نزاع أو دفعة فاشلة', 'نزاعات أو دفعات فاشلة', function () { $('adm-queue').click(); }]].filter(function (x) { return x[0] > 0; });
      todo.className = 'adm-todo' + (acts.length ? ' on' : '');
      if (!acts.length) todo.appendChild(el('span', null, '✓ لا شيء ينتظر قرارك الآن'));
      acts.forEach(function (x) {
        var b = el('button', null, ''); b.type = 'button';
        b.appendChild(el('b', null, String(x[0]))); b.appendChild(el('span', null, x[0] === 1 ? x[1] : x[2])); b.appendChild(el('i', null, 'افتح ←'));
        b.onclick = x[3]; todo.appendChild(b);
      });
      // البطاقات قابلة للضغط حيث يوجد ما يُفتح
      [['طلبات توثيق', s.pending_verify || 0, admGoVerify], ['نزاعات', s.disputes, function () { $('adm-queue').click(); }], ['إعلانات نشطة', s.active_offers, admOpenOffers],
        ['طلبات مفتوحة', s.open_orders], ['المستخدمون', s.users], ['صفقات مكتملة', s.completed]].forEach(function (x) {
        var c = el(x[2] ? 'button' : 'div'); c.className = 'adm-stat' + (x[2] ? ' tap' : '');
        if (x[2]) { c.type = 'button'; c.onclick = x[2]; }
        c.appendChild(el('span', null, x[0])); c.appendChild(el('b', null, String(x[1])));
        if (x[2]) c.appendChild(el('i', null, 'عرض ←'));
        box.appendChild(c);
      });
      state.admEarn = s.earnings || null; renderEarn(); state.admGw = s.gateway || null; renderGw(state.admGw);
    } catch (e) { toast(p2pErr(e), true); }
  };
  // ملخص بوابة الدفع: يأتي ضمن admin.stats (الخادم يتحقق أن الطالب أدمن)، فلا يراه غيرك
  function renderGw(g) {
    var dl = $('adm-gw-kv'); dl.textContent = '';
    if (!g) { $('adm-gw-earned').textContent = '—'; $('adm-gw-sub').textContent = 'يظهر بعد تشغيل pay-setup ثم push-setup'; return; }
    var hid = state.hidden, m = function (v) { return hid ? '••••' : fmtExact(v); };
    $('adm-gw-earned').textContent = m(g.earned);
    $('adm-gw-sub').textContent = 'منها ' + m(g.earned_30d) + ' في آخر 30 يوماً';
    kvRow(dl, 'إجمالي ما وصلك من الشحن', m(g.received));
    kvRow(dl, 'رصيد التجار المتبقي', m(g.owed));
    kvRow(dl, 'الهدايا الممنوحة', m(g.gifts));
    if (Number(g.grace_debt) > 0) kvRow(dl, 'ديون هامش السماح', m(g.grace_debt));
    // صف لكل رقم: خلط الأرقام بالنص العربي في سطر واحد يقلب ترتيبها («1 4 نشط من»)
    kvRow(dl, 'التجار المسجّلون', String(g.merchants));
    kvRow(dl, 'تجار باعوا (30 يوماً)', String(g.active_30d));
    kvRow(dl, 'فواتير مدفوعة (30 يوماً)', String(g.paid_30d));
    kvRow(dl, 'قيمة مبيعاتهم (30 يوماً)', hid ? '••••' : fmtExact(g.volume_30d) + ' USDT');
  }
  state.earnP = 'd30';
  function renderEarn() {
    var e = state.admEarn, k = state.earnP, x = e && e[k];
    document.querySelectorAll('[data-ep]').forEach(function (b) { b.classList.toggle('on', b.dataset.ep === k); });
    $('adm-earn-com').textContent = x ? fmtExact(x.commission) : '—';
    $('adm-earn-sub').textContent = x ? 'من ' + x.trades + ' صفقة مكتملة' : 'يتطلب نشر آخر تحديث لدالة p2p';
    var dl = $('adm-earn-kv'); dl.textContent = '';
    if (x) { kvRow(dl, 'حجم التداول', fmtExact(x.volume) + ' USDT'); if (Number(x.net_fees) > 0) kvRow(dl, 'رسوم الشبكة (صفقات قديمة)', fmtExact(x.net_fees) + ' USDT'); kvRow(dl, 'أين هي؟', el('span', 'direction:rtl;unicode-bidi:isolate', 'عنوان الرسوم في عقد الضمان على BNB Chain')); }
    var ob = $('adm-earn-other'); ob.textContent = '';
    function src(title, text, url, label) {
      var r = el('div'); r.className = 'earn-src'; var d = el('div'); d.appendChild(el('b', null, title)); d.appendChild(el('small', null, text)); r.appendChild(d);
      if (url) { var a = el('button', null, label || 'فتح'); a.type = 'button'; a.className = 'chip'; a.style.flexShrink = '0'; a.onclick = function () { window.open(url, '_blank'); }; r.appendChild(a); }
      ob.appendChild(r);
    }
    if (core.feeEnabled && core.feeEnabled()) src('عمولة التبديل على TRON (' + core.feeRateText() + ')', 'تصل TRX مباشرة إلى عنوان العمولة.', core.network.explorer.replace('#/transaction/', '#/address/') + CFG.feeAddress, 'العنوان');
    else src('عمولة التبديل على TRON', 'غير مفعّلة: لم يُضبط SARRA_FEE_ADDRESS في متغيرات GitHub، فلا تُخصم عمولة.', null);
    if (CFG.lifiFee > 0 || CFG.lifiSwapFee > 0) src('عمولة LI.FI: التبديل ' + ((CFG.lifiSwapFee != null ? CFG.lifiSwapFee : CFG.lifiFee) * 100) + '% · النقل ' + (CFG.lifiFee * 100) + '%', 'تتجمع في عقود LI.FI باسم المُدمِج "' + (CFG.lifiIntegrator || 'surra-sd') + '" وتُسحب من بوابة LI.FI بعد تسجيله وربط محفظتك.', 'https://portal.li.fi', 'البوابة');
    else src('عمولة التبديل والنقل عبر LI.FI', 'غير مفعّلة في هذه النسخة (SARRA_LIFI_FEE = 0).', null);
  }
  document.querySelectorAll('[data-ep]').forEach(function (b) { b.onclick = function () { state.earnP = b.dataset.ep; renderEarn(); }; });
  $('adm-rate-go').onclick = async function () {
    try {
      var nv; try { nv = Number(WalletCore.normAmount($('adm-rate').value)); } catch (e) { nv = NaN; }
      if (!(nv > 0)) return toast('اكتب السعر رقماً صحيحاً، مثل 2700 أو 2,700', true);
      // سعر الصرف يحدد نطاق الأسعار المقبولة لكل الإعلانات: خطأ كتابة (270 بدل 2700) يوقف السوق كله. نؤكد التغيير الكبير
      var cur = state.p2p.rate && Number(state.p2p.rate.sdg_per_usdt), b2 = state.p2p.band || 3;
      var chg = cur > 0 ? Math.abs(nv / cur - 1) : 0;
      if (!(await askConfirm((chg > 0.15 ? '⚠️ السعر الجديد يختلف ' + (chg * 100).toFixed(0) + '% عن الحالي (' + cur + '). تأكد أنه ليس خطأ كتابة: ' : '') + 'حفظ سعر الصرف ' + nv + ' ج.س؟ ستُقبل الإعلانات بين ' + Math.round(nv * (1 - b2 / 100)) + ' و' + Math.round(nv * (1 + b2 / 100)) + ' فقط، وتختفي الإعلانات خارج هذا النطاق.'))) return;
      var r = await p2p('admin.rate.set', { sdg_per_usdt: String(nv), band_pct: state.p2p.band });
      state.p2p.rate = r.rate; state.p2p.range = r.range; renderRate(r.rate, r.range); toast('تم حفظ سعر الصرف');
    } catch (e) { toast(p2pErr(e), true); }
  };
  async function admBan(banned) {
    var a = $('adm-ban-addr').value.trim();
    if (!core.isValidAddress(a) && !/^0x[0-9a-fA-F]{40}$/.test(a)) return toast('اكتب عنوان TRON (يبدأ بـ T) أو عنوان 0x', true);
    if (banned && !(await askConfirm('حظر هذه المحفظة؟ تتوقف إعلاناتها في السوق، ولا تستطيع فتح صفقات، ويتوقف متجرها في بوابة الدفع.'))) return;
    try { var r = await p2p('admin.ban', { address: a, banned: banned }); toast((banned ? 'تم حظر ' : 'رُفع الحظر عن ') + (r && r.address ? r.address.slice(0, 6) + '…' + r.address.slice(-4) : 'المحفظة')); $('adm-ban-addr').value = ''; }
    catch (e) { toast(p2pErr(e), true); }
  }
  $('adm-ban').onclick = function () { admBan(true); };
  $('adm-unban').onclick = function () { admBan(false); };
  $('adm-queue').onclick = async function () {
    $('orders-title').textContent = 'النزاعات والمعاملات المتأخرة'; show('p2p-orders');
    emptyMsg($('orders-list'), 'جارٍ التحميل…');
    try { renderOrderList($('orders-list'), (await p2p('admin.queue')).orders, true); } catch (e) { emptyMsg($('orders-list'), p2pErr(e)); }
  };

  // ===== أدوات المشرف: بحث المستخدمين والسجل =====
  function shortA(a) { return a ? a.slice(0, 6) + '…' + a.slice(-4) : ''; }
  var VST = { none: 'غير موثّق', pending: 'قيد المراجعة', approved: 'موثّق', rejected: 'مرفوض' };
  // صف في ملف المستخدم: العنوان يميناً والقيمة يساراً. العناوين الطويلة تُختصر ومعها زر نسخ للكامل
  function admKv(box, k, v, opt) {
    opt = opt || {}; var empty = v == null || v === '', val = empty ? '—' : String(v);
    var r = el('div'); r.className = 'akv';
    r.appendChild(el('span', null, k));
    var b = el('b', opt.ltr ? 'direction:ltr' : null, opt.short && !empty ? shortA(val) : val); if (opt.tone) b.className = opt.tone; r.appendChild(b);
    if (opt.copy && !empty) { var c = el('button', null, 'نسخ'); c.type = 'button'; c.className = 'chip akv-copy'; c.setAttribute('data-copy', ''); c.onclick = function (e) { e.stopPropagation(); copyText(val); }; r.appendChild(c); }
    box.appendChild(r);
  }
  // سجل الصفقات للمشرف: صف بسيط لكل صفقة (ليس تصميم طابور النزاعات): المبلغ والحالة بلونها، والطرفان، والتاريخ
  function renderLogRows(box, list, roleOf) {
    list.forEach(function (o) {
      var st = STATUS[o.status] || [o.status, 'warn'], c = el('button'); c.type = 'button'; c.className = 'alog';
      var top = el('div'); top.className = 'alog-top';
      top.appendChild(el('b', 'direction:ltr', fmt(o.amount_usdt) + ' USDT'));
      var tag = el('span', null, st[0].split(' · ')[0]); tag.className = 'alog-st ' + st[1]; top.appendChild(tag);
      c.appendChild(top);
      c.appendChild(el('span', null, fmt(o.total_sdg, 0) + ' ج.س · ' + (o.network || 'TRC20')));
      c.appendChild(el('span', null, roleOf ? roleOf(o) : (o.buyer_nick || '—') + ' (مشترٍ)  ←  ' + (o.seller_nick || '—') + ' (بائع)'));
      c.appendChild(el('small', null, new Date(o.created_at).toLocaleString('ar', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })));
      c.onclick = function () { openOrder(o.id); };
      box.appendChild(c);
    });
  }
  $('adm-user-go').onclick = async function () {
    var q = $('adm-user-q').value.trim(), box = $('adm-user-res');
    if (q.length < 2) return toast('اكتب حرفين على الأقل', true);
    emptyMsg(box, 'جارٍ البحث…');
    try {
      var list = (await p2p('admin.user.find', { q: q })).users; box.textContent = '';
      if (!list.length) return emptyMsg(box, 'لا توجد نتائج');
      list.forEach(function (u) {
        var c = el('button', 'text-align:right;display:flex;flex-direction:column;gap:2px;padding:10px'); c.className = 'card adm-user';
        c.appendChild(el('b', null, (u.nickname || 'بلا اسم') + (u.banned ? ' · محظور' : '')));
        c.appendChild(el('small', 'color:var(--mu)', (VST[u.verify_status] || u.verify_status) + ' · ' + (u.trades_completed || 0) + ' صفقة · ' + shortA(u.address)));
        c.onclick = function () { openUser(u.address); };
        box.appendChild(c);
      });
    } catch (e) { emptyMsg(box, p2pErr(e)); }
  };
  async function openUser(addr) {
    $('orders-title').textContent = 'ملف المستخدم'; if (!$('s-p2p-orders').classList.contains('active')) show('p2p-orders');
    var box = $('orders-list'); emptyMsg(box, 'جارٍ التحميل…');
    try {
      var r = await p2p('admin.user.get', { address: addr }), u = r.user; box.textContent = '';
      var c = el('div'); c.className = 'card adm-profile';
      var hd = el('div'); hd.className = 'adm-ph';
      hd.appendChild(el('b', null, u.nickname || 'بلا اسم'));
      var pills = el('div'); pills.className = 'adm-pills';
      var pill = function (t, tone) { var x = el('span', null, t); x.className = 'alog-st ' + tone; pills.appendChild(x); };
      pill(VST[u.verify_status] || u.verify_status, u.verify_status === 'approved' ? 'ok' : u.verify_status === 'rejected' ? 'err' : 'warn');
      pill(u.banned ? 'محظور' : 'نشط', u.banned ? 'err' : 'ok');
      hd.appendChild(pills); c.appendChild(hd);
      var sec = function (t) { c.appendChild(el('small', null, t)).className = 'akv-sec'; };
      sec('الهوية');
      admKv(c, 'الاسم الكامل', u.full_name, { copy: true }); admKv(c, 'الهاتف', u.phone, { copy: true, ltr: true });
      admKv(c, 'حساب بنكك', u.bankak_account, { copy: true, ltr: true });
      if (u.verify_note) admKv(c, 'ملاحظة التوثيق', u.verify_note);
      sec('المحافظ');
      admKv(c, 'TRON', u.address, { copy: true, ltr: true, short: true }); admKv(c, 'BEP20', u.evm_address, { copy: true, ltr: true, short: true });
      sec('النشاط');
      admKv(c, 'صفقات مكتملة', u.trades_completed || 0); admKv(c, 'نزاعات خسرها', u.disputes_lost || 0, { tone: u.disputes_lost ? 'bad' : '' });
      admKv(c, 'إلغاءات', u.cancels || 0); admKv(c, 'نزاعات مفتوحة', r.open_disputes || 0, { tone: r.open_disputes ? 'bad' : '' });
      admKv(c, 'آخر ظهور', u.last_seen_at ? seenLabel(u.last_seen_at) : 'لم يظهر بعد');
      var acts = el('div', 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px');
      if (u.verify_status === 'approved') {
        var rv = el('button', 'background:var(--danger-bg);color:var(--danger-tx)', 'إلغاء التوثيق'); rv.className = 'btn'; rv.id = 'adm-revoke';
        rv.onclick = async function () {
          var why = await askConfirm('سبب إلغاء التوثيق (يصل للمستخدم، وتتوقف إعلاناته):', true, 'إلغاء التوثيق', 'رجوع');
          if (typeof why !== 'string') return;
          try { await p2p('admin.verify.revoke', { address: u.address, reason: why }); toast('أُلغي التوثيق'); openUser(u.address); } catch (e) { toast(p2pErr(e), true); }
        };
        acts.appendChild(rv);
      }
      var rOn = u.restricted_until && Date.parse(u.restricted_until) > Date.now();
      if (rOn) admKv(c, 'مقيّد حتى', new Date(u.restricted_until).toLocaleString('ar', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + (u.restrict_reason ? ' — ' + u.restrict_reason : ''));
      var rs = el('button', null, rOn ? 'رفع التقييد' : 'تقييد مؤقت'); rs.className = 'btn btn-ghost'; rs.id = 'adm-restrict';
      rs.onclick = async function () {
        if (rOn) { if (!(await askConfirm('رفع التقييد عن هذا المستخدم؟'))) return; try { await p2p('admin.restrict', { address: u.address, days: 0 }); toast('رُفع التقييد'); openUser(u.address); } catch (e) { toast(p2pErr(e), true); } return; }
        var d = await pickDays(); if (!d) return;
        var why = await askConfirm('سبب التقييد لمدة ' + d + ' يوم (يصل للمستخدم، وتتوقف إعلاناته، وصفقاته القائمة تكمل):', true, 'تقييد', 'رجوع');
        if (typeof why !== 'string') return;
        try { await p2p('admin.restrict', { address: u.address, days: d, reason: why }); toast('تم التقييد ' + d + ' يوم'); openUser(u.address); } catch (e) { toast(p2pErr(e), true); }
      };
      acts.appendChild(rs);
      var bn = el('button', null, u.banned ? 'رفع الحظر' : 'حظر'); bn.className = 'btn btn-ghost';
      bn.onclick = function () { $('adm-ban-addr').value = u.address; admBan(!u.banned).then(function () { openUser(u.address); }); };
      acts.appendChild(bn); c.appendChild(acts); box.appendChild(c);
      box.appendChild(el('h2', 'font-size:15px;margin:14px 0 6px', 'إعلاناته (' + r.offers.length + ')'));
      if (!r.offers.length) box.appendChild(el('p', 'color:var(--mu);font-size:13px', 'لا توجد إعلانات'));
      r.offers.forEach(function (o) { box.appendChild(el('div', 'font-size:13px;padding:6px 0;border-bottom:1px solid var(--line)', (o.side === 'sell' ? 'بيع' : 'شراء') + ' · ' + o.price_sdg + ' ج · ' + (o.active ? 'نشط' : 'متوقف' + (o.stop_reason ? ' — ' + o.stop_reason : '')))); });
      box.appendChild(el('h2', 'font-size:15px;margin:14px 0 6px', 'آخر صفقاته'));
      var ol = el('div'); box.appendChild(ol); if (r.orders.length) renderLogRows(ol, r.orders, function (o) { return o.role === 'seller' ? 'كان البائع' : 'كان المشتري'; }); else emptyMsg(ol, 'لا توجد صفقات');
    } catch (e) { emptyMsg(box, p2pErr(e)); }
  }
  function pickDays() {
    return new Promise(function (res) {
      var bg = el('div', 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:90;display:flex;align-items:flex-end'); bg.id = 'adm-days';
      var sh = el('div', 'background:var(--bg);width:100%;padding:18px 16px 24px;border-radius:20px 20px 0 0;display:flex;flex-direction:column;gap:10px');
      sh.appendChild(el('b', 'font-size:16px', 'مدة التقييد'));
      var g = el('div', 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px');
      [[1, 'يوم'], [3, '3 أيام'], [7, 'أسبوع'], [30, 'شهر']].forEach(function (x) { var b = el('button', null, x[1]); b.className = 'btn btn-ghost'; b.setAttribute('data-days', x[0]); b.onclick = function () { bg.remove(); res(x[0]); }; g.appendChild(b); });
      sh.appendChild(g); var cn = el('button', null, 'رجوع'); cn.className = 'btn'; cn.onclick = function () { bg.remove(); res(0); }; sh.appendChild(cn);
      bg.appendChild(sh); bg.onclick = function (e) { if (e.target === bg) { bg.remove(); res(0); } }; document.body.appendChild(bg);
    });
  }
  // ===== رسالة لكل المستخدمين: لوحة الكتابة في 21-announce.js =====
  var LOG_F = [['', 'الكل'], ['released', 'مكتملة'], ['disputed', 'نزاع'], ['cancelled', 'ملغاة'], ['paid', 'مدفوعة']];
  async function loadLog(status, before, append) {
    var box = $('orders-list'), list = $('adm-log-list'), more = $('adm-log-more');
    if (!append) list.textContent = 'جارٍ التحميل…';
    try {
      var p = { status: status || undefined, before: before || undefined }, os = (await p2p('admin.orders', p)).orders;
      if (!append) list.textContent = '';
      if (!os.length && !append) emptyMsg(list, 'لا توجد صفقات');
      if (os.length) renderLogRows(list, os);
      more.hidden = os.length < 50;
      more.onclick = function () { loadLog(status, os[os.length - 1].created_at, true); };
    } catch (e) { emptyMsg(list, p2pErr(e)); }
    void box;
  }
  $('adm-orders').onclick = function () {
    $('orders-title').textContent = 'سجل الصفقات'; show('p2p-orders');
    var box = $('orders-list'); box.textContent = '';
    var ch = el('div', 'flex-wrap:wrap;margin-bottom:10px'); ch.className = 'chips'; ch.id = 'adm-log-f';
    LOG_F.forEach(function (f, i) {
      var b = el('button', null, f[1]); b.type = 'button'; b.className = 'chip' + (i ? '' : ' on'); b.setAttribute('data-st', f[0]);
      b.onclick = function () { ch.querySelectorAll('.chip').forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); loadLog(f[0]); };
      ch.appendChild(b);
    });
    box.appendChild(ch);
    var l = el('div'); l.id = 'adm-log-list'; box.appendChild(l);
    var m = el('button', 'margin-top:10px', 'المزيد'); m.className = 'btn btn-ghost'; m.id = 'adm-log-more'; m.hidden = true; box.appendChild(m);
    loadLog('');
  };

  // ===== إعدادات السوق =====
  var admWin = 60;
  document.querySelectorAll('[data-mw]').forEach(function (b) { b.onclick = function () { admWin = Number(b.dataset.mw); document.querySelectorAll('[data-mw]').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
  async function loadCfgForm() {
    try {
      var c = await p2p('admin.cfg.get');
      $('adm-fee').value = String(c.fee_bps / 100); $('adm-min').value = String(c.min_usdt); admWin = c.max_window;
      document.querySelectorAll('[data-mw]').forEach(function (x) { x.classList.toggle('on', Number(x.dataset.mw) === admWin); });
      state.p2p.cfg = c;
      if (state.annAdmNow) state.annAdmNow(state.broadcast);
    } catch (e) { /* الخادم القديم بلا هذه الميزة */ }
    admPromoLoad();
  }
  state.p2p.loadCfgForm = loadCfgForm;
  // ===== عرض التجار الجدد: الأماكن والإعداد والإلغاء والمنح (1.0.30) =====
  var ADM_PROMO = null;
  function promoDayA(iso) { try { return new Date(iso).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return String(iso).slice(0, 10); } }
  async function admPromoLoad() {
    var box = $('adm-promo-list'), sum = $('adm-promo-sum');
    try { ADM_PROMO = await p2p('admin.promo.get'); } catch (e) { sum.textContent = p2pErr(e); return; }
    var r = ADM_PROMO, c = r.cfg || {}, on = !!c.on;
    $('adm-promo-on').setAttribute('aria-checked', on ? 'true' : 'false');
    $('adm-promo-slots').value = String(c.slots || 10); $('adm-promo-days').value = String(c.days || 183);
    if (!r.ready) { sum.textContent = 'العرض يحتاج ترحيل قاعدة البيانات 045 أولاً.'; box.textContent = ''; return; }
    admPromoPreview(c, on, r.taken);
    var act = r.slots.filter(function (x) { return x.state === 'active'; }).length;
    sum.textContent = (on ? 'شغّال' : 'متوقف') + ' · ' + r.taken + ' من ' + (c.slots || 10) + ' أماكن محجوزة · ' + act + ' ساري الآن' + (c.from ? ' · بدأ ' + promoDayA(c.from) : '');
    box.textContent = '';
    if (!r.slots.length) { box.appendChild(el('p', 'font-size:12.5px;margin:0', 'لم يُحجز أي مكان بعد.')).className = 'muted'; return; }
    r.slots.forEach(function (x) {
      var row = el('div'); row.className = 'ap-row ' + x.state;
      var n = el('span', null, '#' + x.slot); n.className = 'ap-n'; row.appendChild(n);
      var t = el('div'); t.className = 'ap-t';
      t.appendChild(el('b', null, x.nickname || shortA(x.address)));
      t.appendChild(el('small', null, (x.full_name ? x.full_name + ' · ' : '') + x.phone + (x.granted_by ? ' · منح يدوي' : '')));
      t.appendChild(el('small', null, (x.state === 'active' ? 'باقي ' + x.days_left + ' يوم' : x.state === 'revoked' ? 'أُلغي ' + promoDayA(x.revoked_at) : 'انتهى ' + promoDayA(x.ends_at)) + ' · ' + x.trades + ' صفقة · وفّر ' + niceNum(x.waived_usdt, 2) + '$'));
      if (x.state === 'revoked' && x.revoke_note) t.appendChild(el('small', null, x.revoke_note));
      row.appendChild(t);
      if (x.state === 'active') {
        var b = el('button', null, 'إلغاء'); b.type = 'button'; b.className = 'ap-x';
        b.onclick = async function () {
          if (!(await askConfirm('إلغاء مكان ' + (x.nickname || shortA(x.address)) + ' في عرض التجار الجدد؟ ترجع العمولة على طلباته الجديدة فوراً، ولا يرجع المكان للعرض.'))) return;
          try { await p2p('admin.promo.revoke', { address: x.address, note: 'إلغاء من المشرف' }); toast('أُلغي المكان'); admPromoLoad(); } catch (e) { toast(p2pErr(e), true); }
        };
        row.appendChild(b);
      }
      box.appendChild(row);
    });
  }
  // معاينة البطاقة كما يراها تاجر جديد لم يوثّق بعد (المشرف نفسه لا يراها في السوق)
  function admPromoPreview(c, on, taken) {
    var w = $('adm-promo-pv'), left = Math.max(0, (c.slots || 10) - (taken || 0));
    w.textContent = '';
    if (!on || !left) { w.appendChild(el('p', 'font-size:12px;margin:0', on ? 'كل الأماكن محجوزة، فالبطاقة لا تظهر لأحد الآن.' : 'العرض متوقف، فالبطاقة لا تظهر لأحد الآن.')).className = 'muted'; return; }
    var pv = $('p2p-promo').cloneNode(true);
    pv.removeAttribute('id'); pv.querySelectorAll('[id]').forEach(function (x) { x.removeAttribute('id'); });
    pv.hidden = false; pv.classList.add('pv');
    fillPromo(pv, null, { left: left, slots: c.slots || 10, days: c.days || 183, verify: 'none' });
    var g = pv.querySelector('.pc-go'); g.disabled = true; g.tabIndex = -1;
    w.appendChild(el('small', 'font-size:11.5px', 'معاينة: كما تظهر في السوق لمن لم ينشر قبل العرض')).className = 'muted';
    w.appendChild(pv);
  }
  $('adm-promo-on').onclick = async function () {
    if (!ADM_PROMO) return;
    var c = ADM_PROMO.cfg || {}, want = !c.on;
    if (!want && !(await askConfirm('إيقاف عرض التجار الجدد؟ لن تُحجز أماكن جديدة، ومن حجز مكانه يكمل مدته.'))) return;
    try { await p2p('admin.promo.set', { on: want, slots: c.slots || 10, days: c.days || 183 }); toast(want ? 'العرض شغّال' : 'العرض متوقف'); admPromoLoad(); } catch (e) { toast(p2pErr(e), true); }
  };
  $('adm-promo-save').onclick = async function () {
    if (!ADM_PROMO) return;
    var sl = Math.round(Number($('adm-promo-slots').value)), dy = Math.round(Number($('adm-promo-days').value));
    try { await p2p('admin.promo.set', { on: !!(ADM_PROMO.cfg || {}).on, slots: sl, days: dy }); toast('تم حفظ إعداد العرض'); admPromoLoad(); } catch (e) { toast('الأماكن من 1 إلى 100، والمدة من 1 إلى 366 يوماً', true); }
  };
  $('adm-promo-grant').onclick = async function () {
    var a = $('adm-promo-addr').value.trim(); if (!a) return;
    if (!(await askConfirm('منح مكان في عرض التجار الجدد لـ ' + shortA(a) + '؟ يبدأ من الآن لمدة ' + ((ADM_PROMO && ADM_PROMO.cfg && ADM_PROMO.cfg.days) || 183) + ' يوماً.'))) return;
    try { var r = await p2p('admin.promo.grant', { address: a }); toast('مُنح المكان رقم ' + r.slot); $('adm-promo-addr').value = ''; admPromoLoad(); } catch (e) { toast(p2pErr(e), true); }
  };
  $('adm-cfg-go').onclick = async function () {
    var fee = Number(String($('adm-fee').value).replace(',', '.')), min = Number(String($('adm-min').value).replace(',', '.'));
    if (!isFinite(fee) || fee < 0 || fee > 2 || $('adm-fee').value.trim() === '') return toast('العمولة بين 0% و2%', true);
    if (!isFinite(min) || min < 1 || min > 1000) return toast('الحد الأدنى بين 1 و1000 USDT', true);
    var old = state.p2p.cfg, bps = Math.round(fee * 100);
    var msg = 'حفظ إعدادات السوق؟\nالعمولة: ' + fee + '%\nأقل مبلغ: ' + min + ' USDT\nأطول مهلة: ' + admWin + ' دقيقة';
    if (old && bps > old.fee_bps * 2 && bps > 50) msg += '\n\n⚠️ العمولة أكثر من ضعف الحالية (' + old.fee_bps / 100 + '%). تأكد أنها ليست خطأ كتابة.';
    if (!(await askConfirm(msg))) return;
    try { await p2p('admin.cfg.set', { fee_bps: bps, min_usdt: min, max_window: admWin }); toast('تم حفظ الإعدادات'); loadCfgForm(); } catch (e) { toast(p2pErr(e), true); }
  };
  // ===== سجل إجراءات المشرف =====
  var AUD = { rate_set: 'تغيير سعر الصرف', admin_cfg_set: 'تغيير إعدادات السوق', ban: 'حظر', unban: 'رفع حظر', verify_approve: 'قبول توثيق', verify_reject: 'رفض توثيق',
    admin_verify_revoke: 'إلغاء توثيق', admin_restrict: 'تقييد مؤقت', admin_unrestrict: 'رفع تقييد', admin_broadcast: 'رسالة عامة', admin_broadcast_clear: 'حذف الرسالة العامة', admin_offer_stop: 'إيقاف إعلان', pause_set: 'إيقاف/تشغيل', admin_marked_released: 'حكم: تحرير للمشتري', admin_marked_refunded: 'حكم: إرجاع للبائع' };
  function audText(r) {
    var d = r.detail || {}, t = AUD[r.event] || r.event;
    if (r.event === 'rate_set' && d.sdg_per_usdt) t += ': ' + d.sdg_per_usdt + ' ج ±' + d.band_pct + '%';
    if (r.event === 'admin_cfg_set' && d.after) t += ': عمولة ' + d.after.fee_bps / 100 + '%، أقل ' + d.after.min_usdt + '، مهلة ' + d.after.max_window + 'د';
    if (r.event === 'admin_restrict' && d.days) t += ' ' + d.days + ' يوم';
    if (r.event === 'admin_broadcast' && d.text) t += ': ' + String(d.text).slice(0, 60);
    if (d.reason) t += ' — ' + d.reason;
    if (d.address) t += ' · ' + shortA(d.address);
    if (r.order_id) t += ' · طلب ' + String(r.order_id).slice(0, 8);
    return t;
  }
  async function loadAudit(before, append) {
    var list = $('adm-aud-list'), more = $('adm-aud-more');
    if (!append) list.textContent = 'جارٍ التحميل…';
    try {
      var rows = (await p2p('admin.audit', before ? { before: before } : {})).rows;
      if (!append) list.textContent = '';
      if (!rows.length && !append) emptyMsg(list, 'لا توجد إجراءات بعد');
      rows.forEach(function (r) {
        var c = el('div', 'padding:10px 0;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:2px'); c.className = 'aud-row';
        c.appendChild(el('b', 'font-size:13.5px', audText(r)));
        c.appendChild(el('small', 'color:var(--mu)', (r.actor_nick || shortA(r.actor)) + ' · ' + new Date(r.created_at).toLocaleString('ar', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
        list.appendChild(c);
      });
      more.hidden = rows.length < 50;
      more.onclick = function () { loadAudit(rows[rows.length - 1].created_at, true); };
    } catch (e) { emptyMsg(list, p2pErr(e)); }
  }
  $('adm-audit').onclick = function () {
    $('orders-title').textContent = 'سجل إجراءات المشرف'; show('p2p-orders');
    var box = $('orders-list'); box.textContent = '';
    var l = el('div'); l.id = 'adm-aud-list'; box.appendChild(l);
    var m = el('button', 'margin-top:10px', 'المزيد'); m.className = 'btn btn-ghost'; m.id = 'adm-aud-more'; m.hidden = true; box.appendChild(m);
    loadAudit();
  };

  // ===== شاشة الطلب =====
  function openOrder(id, fresh) {
    state.p2p.orderId = id; state.p2p.order = null; state.p2p.orderSig = null;
    $('ord-chat').textContent = ''; $('ord-actions').textContent = ''; $('ord-kv').textContent = '';
    $('ord-status').textContent = 'جارٍ التحميل…'; $('ord-status').className = 'note';
    // fresh: الطلب فُتح للتو من شاشة الشراء، فنستبدلها به. من أي شاشة أخرى (السوق، إشعار) تبقى تحته ليعمل سهم الرجوع
    if (fresh && state.stack[state.stack.length - 1] === 'p2p-buy') state.stack.pop();
    if (state.stack[state.stack.length - 1] === 'order') state.stack.pop();
    show('order');
    refreshOrder('order.get');
  }
  if (location.protocol === 'file:') window.__openOrder = function (id, fresh) { openOrder(id, fresh); }; // للاختبارات الآلية فقط
  // ===== إيصالات بنكك =====
  function pickReceipt() { state.pickingAt = Date.now(); $('rcpt-file').value = ''; $('rcpt-file').click(); }
  $('rcpt-file').onchange = async function () {
    var f = this.files && this.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('اختر صورة (لقطة شاشة من تطبيق بنكك)', true);
    if (f.size > 15 * 1048576) return toast('الصورة كبيرة جداً', true);
    var asSeller = state.p2p.role === 'seller';
    toast(asSeller ? 'جارٍ رفع الدليل…' : 'جارٍ رفع الإيصال…');
    try {
      var data = await compressImage(f);
      var id = state.p2p.orderId;
      var r = await p2p('receipt.upload', { id: id, sha256: await sha256Hex(data) }, false, data);
      if (state.p2p.orderId === id) renderOrder(r);
      toast(asSeller ? 'تم رفع الدليل، ويراه المشرف الآن' : 'تم رفع الإيصال، ويراه البائع والمشرف');
    } catch (e) { toast(p2pErr(e), true); }
  };
  async function showReceipts() {
    var box = $('rcpt-list'), o = state.p2p.order || {}, pm = pmOf(o.pay_method), role = state.p2p.role;
    box.textContent = ''; var ld = el('div'); ld.className = 'rcpt-load'; ld.appendChild(el('span')); ld.appendChild(el('span')); box.appendChild(ld);
    $('rcpt-title').textContent = o.status === 'disputed' ? 'أدلة النزاع' : 'إيصالات الدفع';
    $('rcpt-sub').textContent = fmt(o.total_sdg) + ' ج.س · ' + pm.name;
    $('rcpt-warn-t').textContent = role === 'buyer' ? 'إيصالاتك يشوفها البائع والمشرف فقط.' : 'تأكد من وصول ' + fmt(o.total_sdg) + ' ج.س في تطبيق ' + pm.name + ' نفسه قبل التحرير. الصور ممكن تتزوّر، والمبلغ الوصل حسابك هو المرجع.';
    $('rcpt-view').classList.add('show');
    try {
      var list = (await p2p('receipt.list', { id: state.p2p.orderId })).receipts; box.textContent = '';
      $('rcpt-sub').textContent = list.length + (list.length === 1 ? ' صورة' : ' صور') + ' · ' + fmt(o.total_sdg) + ' ج.س · ' + pm.name;
      list.forEach(function (x, i) {
        var c = el('figure'); c.className = 'rcpt-item';
        var h = el('figcaption'); var who = el('span', null, x.by === 'seller' ? 'دليل البائع' : x.by === 'buyer' ? 'إيصال المشتري' : 'إيصال'); who.className = 'rcpt-who ' + (x.by === 'seller' ? 'sl' : 'by'); h.appendChild(who);
        h.appendChild(el('time', null, new Date(x.created_at).toLocaleString('ar', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))); c.appendChild(h);
        var im = el('img'); im.src = x.url; im.alt = who.textContent + ' ' + (i + 1); im.loading = i ? 'lazy' : 'eager';
        im.onclick = function () { $('rcpt-zoom-img').src = x.url; $('rcpt-zoom').hidden = false; };
        c.appendChild(im); box.appendChild(c);
      });
      if (!list.length) { var em = el('div'); em.className = 'chat-empty'; em.appendChild(oIcon('receipt', 30)); em.appendChild(el('b', null, 'ما في إيصالات لسه')); box.appendChild(em); }
    } catch (e) { box.textContent = p2pErr(e); }
  }
  $('rcpt-zoom').onclick = function () { this.hidden = true; $('rcpt-zoom-img').removeAttribute('src'); };
  $('rcpt-close').onclick = function () { $('rcpt-view').classList.remove('show'); $('rcpt-list').textContent = ''; };
  async function refreshOrder(action, params) {
    var id = state.p2p.orderId; if (!id) return;
    try {
      var r = await p2p(action || 'order.get', Object.assign({ id: id }, params || {}));
      if (state.p2p.orderId !== id) return;
      renderOrder(r);
    } catch (e) { toast(p2pErr(e), true); if (action && action !== 'order.get') refreshOrder('order.get'); }
  }
  function kv(dl, k, v, ltr) { var d = el('div'); d.appendChild(el('dt', null, k)); var dd = el('dd', ltr ? 'direction:ltr' : null, v); d.appendChild(dd); dl.appendChild(d); }
  // أيقونات خطية حقيقية (SVG بنمط Lucide) بدل الرموز التعبيرية: حادة على كل الشاشات وتتبع لون السمة
  var OI = {
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    hourglass: '<path d="M6 2h12M6 22h12"/><path d="M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"/>',
    scale: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="m5 7-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/>',
    check: '<path d="m5 12 5 5L20 7"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    alert: '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17.5v.5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    clip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    receipt: '<path d="M5 2v20l3-2 2 2 2-2 2 2 2-2 3 2V2l-3 2-2-2-2 2-2-2-2 2z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    bank: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18"/>'
  };
  function oIcon(name, size) { var sp = document.createElement('span'); sp.className = 'oic'; sp.innerHTML = '<svg class="i" viewBox="0 0 24 24"' + (size ? ' style="width:' + size + 'px;height:' + size + 'px"' : '') + '>' + (OI[name] || OI.alert) + '</svg>'; return sp; }
  // زر مشغول: يُعطَّل، ويظهر مؤشر دوّار ونص التقدّم بدل العنوان، ثم يعود كما كان
  function busyBtn(b, on, text) {
    if (on) {
      if (b.classList.contains('busy')) return;
      b._html = b.innerHTML; b.disabled = true; b.classList.add('busy'); b.setAttribute('aria-busy', 'true');
      b.textContent = ''; var sp = el('span'); sp.className = 'spin'; sp.setAttribute('aria-hidden', 'true'); b.appendChild(sp); b.appendChild(document.createTextNode(text || 'جارٍ التحميل…'));
    } else if (b.classList.contains('busy')) {
      b.innerHTML = b._html; b.disabled = false; b.classList.remove('busy'); b.removeAttribute('aria-busy');
    }
  }
  // النص داخل span في سطر واحد (كان زر الإلغاء ينكسر سطرين على 360). full: النص الكامل لقارئ الشاشة لو اختصرنا الظاهر
  function actionBtn(label, kind, fn, icon, full) {
    var b = el('button'); b.type = 'button';
    var t = el('span', null, label); t.className = 'bn-bl'; b.appendChild(t);
    if (full) { b.setAttribute('aria-label', full); b.title = full; }
    if (icon) { b.insertBefore(oIcon(icon, 18), b.firstChild); b.style.display = 'flex'; b.style.alignItems = 'center'; b.style.justifyContent = 'center'; b.style.gap = '8px'; }
    b.className = 'btn ' + (kind === 'primary' ? 'btn-primary' : 'btn-ghost');
    if (kind === 'danger') b.style.cssText = 'color:var(--err)';
    b.onclick = fn; $('ord-actions').appendChild(b); return b;
  }
  // sign: لطلبات عقد الضمان، دالة تُرجع توقيع المحفظة على هذا الإجراء (بعد الرمز أو البصمة)
  async function doAction(act, confirmText, needAuth, extra, sign) {
    var run = async function () {
      var ex = Object.assign({ action: act, reason: state.p2p.reason || '' }, extra || {});
      if (sign) { try { ex.sig = await sign(); } catch (e) { return toast(WalletCore.errorText(e), true); } }
      fastPoll(); refreshOrder('order.action', ex);
    };
    if (confirmText && !(await askConfirm(confirmText))) return;
    if (needAuth || sign) authorize('تأكيد العملية', run); else run();
  }
  // ===== لوحة النزاع: زَرُوق يشرح لكل طرف ما المطلوب منه، وعدّاد أدلة الطرفين (3 لكل طرف) =====
  function agoText(t) {
    var m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 60000));
    return m < 60 ? 'منذ ' + m + ' دقيقة' : m < 1440 ? 'منذ ' + Math.floor(m / 60) + ' ساعة' : 'منذ ' + Math.floor(m / 1440) + ' يوم';
  }
  function renderDispute(o, role) {
    var on = o.status === 'disputed', box = $('ord-dsp');
    box.hidden = !on; $('ord-hero').hidden = on; $('ord-steps').hidden = on;
    if (!on) return;
    var rb = o.receipts_by || { buyer: o.receipts || 0, seller: 0 }; // خادم أقدم بلا receipts_by: كل الأدلة من المشتري
    var mineN = role === 'buyer' ? rb.buyer : role === 'seller' ? rb.seller : 0, max = 3;
    var m = $('dsp-m'); if (!m.firstChild) m.appendChild(mascot('wait', 96));
    var say = role === 'admin'
      ? 'راجع أدلة الطرفين والمحادثة، ثم قارن رقم العملية والمبلغ والوقت قبل أن تحكم. لا تحكم بلا دليل واضح.'
      : role === 'buyer'
        ? (mineN ? 'وصل دليلك للمشرف. يمكنك إضافة دليل آخر إن كان يوضّح أكثر.' : 'ارفع إيصال التحويل من بنكك ليراه المشرف. بدون دليل يصعب الحكم لصالحك.')
        : (mineN ? 'وصل دليلك للمشرف. يمكنك إضافة لقطة أخرى إن لزم.' : 'ارفع لقطة من سجل حساب بنكك تُظهر الحركات وقت الصفقة، ليتأكد المشرف هل وصل المبلغ.');
    $('dsp-title').textContent = role === 'admin' ? 'نزاع يحتاج حكمك' : 'النزاع قيد المراجعة';
    $('dsp-say').textContent = say;
    var age = $('dsp-age'), t = o.updated_at || o.created_at, late = t && Date.now() - Date.parse(t) > 864e5;
    age.textContent = t ? 'فُتح ' + agoText(t) : ''; age.className = 'dsp-age' + (late ? ' late' : '');
    $('dsp-amt').textContent = fmt(o.amount_usdt) + ' USDT · ' + fmt(o.total_sdg) + ' SDG';
    $('dsp-reason').hidden = !o.dispute_reason; $('dsp-reason').textContent = o.dispute_reason || '';
    [['buyer', rb.buyer], ['seller', rb.seller]].forEach(function (x) {
      var c = $('dsp-' + x[0]), n = x[1], hidden = role === 'buyer' && x[0] === 'seller';
      c.className = 'dsp-col' + (n ? ' ok' : '') + (role === x[0] ? ' me' : '');
      c.querySelector('.dsp-who').textContent = (x[0] === 'buyer' ? 'المشتري' : 'البائع') + (role === x[0] ? ' (أنت)' : '');
      c.querySelector('.dsp-n').textContent = n + '/' + max;
      c.querySelector('.dsp-st').textContent = n ? (hidden ? '✓ أرسل دليله للمشرف' : '✓ أُرسل الدليل') : 'بانتظار الدليل';
      c.querySelector('.dsp-bar i').style.width = Math.min(100, n / max * 100) + '%';
    });
    // الخطوات: ما حصل وما بعده، بدل نص طويل
    var flow = $('dsp-flow'); flow.textContent = '';
    var ecD = o.escrow && o.escrow.kind === 'contract', anyEv = rb.buyer + rb.seller > 0;
    [[role === 'admin' ? 'الطرفان يرفعان الأدلة' : 'ارفع دليلك وأكمل الشرح في المحادثة', role === 'admin' ? anyEv : mineN > 0],
      ['المشرف يراجع المحادثة والأدلة', false],
      ['القرار نهائي، و' + (ecD ? 'العقد يرسل' : 'تُرسل') + ' USDT للطرف المحق', false]].forEach(function (x, i, arr) {
      var li = el('li', null, x[0]); li.className = x[1] ? 'ok' : (i === 0 || arr[i - 1][1]) ? 'cur' : ''; flow.appendChild(li);
    });
    var tips = $('dsp-tips'); tips.textContent = '';
    (role === 'admin' ? ['قارن رقم العملية في الإيصال بكشف حساب البائع', 'تأكد أن المبلغ والاسم والوقت يطابقون الطلب', 'اطلب دليلاً إضافياً في المحادثة إن لم يكفِ', 'القرار نهائي ويرسل USDT فوراً']
      : role === 'buyer' ? ['الإيصال يجب أن يظهر فيه رقم العملية والمبلغ والوقت', 'لا ترسل صوراً معدّلة: يُكشف التلاعب ويُحظر الحساب', 'رد على المشرف في المحادثة إن سألك']
        : ['لقطة من سجل الحساب في تطبيق بنكك تكفي', 'يمكنك إخفاء الرصيد، لكن أظهر الحركات وأوقاتها', 'لا تحرّر USDT بنفسك أثناء النزاع'])
      .forEach(function (x) { tips.appendChild(el('li', null, x)); });
    var bx = $('dsp-btns'); bx.textContent = '';
    var mk = function (label, cls, fn) { var b = el('button', null, label); b.type = 'button'; b.className = 'btn ' + cls; b.onclick = fn; bx.appendChild(b); };
    if ((role === 'buyer' || role === 'seller') && mineN < max) mk((role === 'buyer' ? 'ارفع إيصال التحويل' : 'ارفع كشف الحساب') + ' (' + mineN + '/' + max + ')', 'btn-primary', pickReceipt);
    if ((role === 'buyer' || role === 'seller') && mineN >= max) bx.appendChild(el('p', 'margin:0;text-align:center;font-size:12.5px;color:var(--mu)', 'رفعت الحد الأقصى (3 أدلة). أكمل الشرح في المحادثة.'));
    var canSee = role === 'admin' ? rb.buyer + rb.seller : role === 'seller' ? rb.buyer + rb.seller : rb.buyer;
    if (canSee) mk('عرض الأدلة (' + canSee + ')', 'btn-ghost', showReceipts);
  }
  // ===== الإيداع في العقد: بطاقة واضحة للبائع (المبلغ، ما يستلمه المشتري، والتقدّم خطوة بخطوة)، وشاشة انتظار للمشتري =====
  // state.p2p.dep[id] = { step: 'check'|'approve'|'open'|'sent'|'fail', err } أثناء الإيداع من هذا الجهاز
  var DEP_STEPS = [['check', 'التأكد من رصيدك'], ['approve', 'الموافقة على المبلغ'], ['open', 'الإيداع في العقد'], ['sent', 'تأكيد الشبكة']];
  function renderDep(o, role, ec, sfee) {
    var box = $('ord-dep'); box.textContent = '';
    var on = ec && o.status === 'awaiting_deposit' && (role === 'seller' || role === 'buyer');
    box.hidden = !on; if (!on) return;
    var d = (state.p2p.dep || {})[o.id], sentAt = null; try { sentAt = localStorage.getItem('sarra.dep.' + o.id); } catch (e) {}
    if (!d && sentAt) d = { step: 'sent' };
    box.className = 'dep-card' + (role === 'buyer' ? ' wait' : '') + (d ? ' run' : '');
    if (role === 'buyer') {
      var sn = (o.seller_profile || {}).nickname || 'البائع', hd = el('div'); hd.className = 'dep-wait';
      hd.appendChild(oxPulse(sn, 'lock'));
      var tx = el('div'); tx.appendChild(el('b', null, sn + ' بيودع ' + fmt(o.amount_usdt) + ' USDT في العقد'));
      tx.appendChild(el('span', null, 'أول ما يتأكد الإيداع بيظهر ليك حساب الدفع هنا.')); hd.appendChild(tx); box.appendChild(hd);
      var nb = el('div'); nb.className = 'ox-note warn'; nb.appendChild(oIcon('alert', 16)); nb.appendChild(el('span', null, 'ما تحوّل أي مبلغ لسه. التحويل قبل الإيداع ما بيكون محمي.')); box.appendChild(nb);
      var nx = el('ol'); nx.className = 'dep-next';
      ['البائع يودع USDT في العقد الذكي', 'تحوّل ' + fmt(o.total_sdg) + ' ج.س وتضغط «حوّلت»', 'البائع يتأكد ويحرّر، فتصلك ' + fmt(o.buyer_receives, 6) + ' USDT'].forEach(function (t, i) { var li = el('li', null, t); if (i === 0) li.className = 'cur'; nx.appendChild(li); });
      box.appendChild(nx); return;
    }
    var top = el('div'); top.className = 'dep-amt';
    top.appendChild(el('span', null, d ? (d.step === 'sent' ? 'أودعت في العقد' : d.step === 'fail' ? 'ما تم الإيداع' : 'جارٍ الإيداع في العقد') : 'تودع في العقد'));
    top.appendChild(el('b', 'direction:ltr', fmt(o.deposit_amount, 6) + ' USDT')); box.appendChild(top);
    var rows = el('div'); rows.className = 'dep-rows';
    [['يستلم المشتري', fmt(o.buyer_receives, 6) + ' USDT', 1], sfee ? ['عمولتك', fmt(sfee, 6) + ' USDT', 1] : null, ['رسوم الشبكة', 'أقل من 0.05$ بـ BNB']].forEach(function (x) {
      if (!x) return; var r = el('div'); r.appendChild(el('span', null, x[0])); r.appendChild(el('b', x[2] ? 'direction:ltr' : null, x[1])); rows.appendChild(r);
    });
    box.appendChild(rows);
    if (d) {
      var pr = el('ol'), cur = d.step === 'fail' ? (d.at || 'open') : d.step; pr.className = 'dep-prog';
      var ci = DEP_STEPS.findIndex(function (x) { return x[0] === cur; });
      // شريط تقدّم يمتلئ مع كل خطوة (الأخيرة: بانتظار تأكيد الشبكة)
      var pct = d.step === 'sent' ? 92 : d.step === 'fail' ? Math.max(8, ci * 25) : Math.max(8, ci * 25 + 12);
      var bar = el('div'); bar.className = 'dep-bar' + (d.step === 'fail' ? ' bad' : ''); var bi = el('i'); bi.style.width = pct + '%'; bar.appendChild(bi); box.appendChild(bar);
      DEP_STEPS.forEach(function (x, i) {
        var li = el('li', null, x[1]); li.className = d.step === 'fail' && i === ci ? 'bad' : i < ci || (d.step === 'sent' && i < 3) ? 'ok' : i === ci ? 'cur' : '';
        if (x[0] === 'approve' && d.noApprove && i < ci) li.className = 'ok skip';
        pr.appendChild(li);
      });
      box.appendChild(pr);
      if (d.step === 'sent') box.appendChild(el('p', 'margin:0;font-size:12.5px;color:var(--mu);line-height:1.7', 'المعاملة خرجت من محفظتك. بنأكّدها من الشبكة تلقائياً، وعادةً بتاخد أقل من دقيقة.'));
      else if (d.step !== 'fail') box.appendChild(el('p', 'margin:0;font-size:12.5px;color:var(--mu);line-height:1.7', 'خلّي التطبيق مفتوح لحدي ما يكتمل الإيداع.'));
      if (d.step === 'fail') box.appendChild(el('p', 'margin:0;font-size:12.5px;color:var(--err);line-height:1.7', d.err || 'تعذّر الإيداع. ما خرج أي مبلغ من محفظتك، وتقدر تحاول تاني.'));
    }
    var safe = el('div'); safe.className = 'dep-safe'; safe.appendChild(oIcon('shield', 16));
    safe.appendChild(el('span', null, 'المبلغ في عقد ذكي، ما بيتحرك إلا بتوقيعك أو توقيع المشتري. لو الصفقة اتلغت تعود ' + fmt(o.deposit_amount, 6) + ' USDT كاملة لمحفظتك.'));
    box.appendChild(safe);
  }
  // ===== 1.0.25: «دورك» و«بانتظار …» بشكل واضح، وحلقة الوقت، ولوحات الانتظار والتحقق =====
  function oxPulse(name, icon) {
    var w = el('span'); w.className = 'ox-pulse'; w.setAttribute('aria-hidden', 'true');
    w.appendChild(el('i')); w.appendChild(el('i'));
    var av = el('span', null, initial(name)); av.className = 'ox-av'; w.appendChild(av);
    if (icon) { var bd = oIcon(icon, 12); bd.className = 'oic ox-bd'; w.appendChild(bd); }
    return w;
  }
  function otherName(o, role) { var p = (role === 'buyer' ? o.seller_profile : o.buyer_profile) || {}; return p.nickname || (role === 'buyer' ? 'البائع' : 'المشتري'); }
  // دور مَن الآن؟ me = المطلوب منك إجراء، other = بانتظار الطرف الآخر
  function turnOf(o, role) {
    if (role !== 'buyer' && role !== 'seller') return null;
    var b = role === 'buyer';
    return ({ awaiting_deposit: b ? 'other' : 'me', funded: b ? 'me' : 'other', paid: b ? 'other' : 'me', releasing: 'other', refunding: 'other' })[o.status] || null;
  }
  function renderTurn(o, role) {
    var t = turnOf(o, role), tn = $('ord-turn'), h = $('ord-hero');
    // البائع ضغط «إيداع»: الخطوة شغّالة من جهازه، فلا نقول «دورك» بل «جارٍ الإيداع»
    var dk = role === 'seller' && o.status === 'awaiting_deposit' && ((state.p2p.dep || {})[o.id] || {}).step;
    if (dk && dk !== 'fail') { h.classList.remove('my-turn'); h.classList.add('their-turn'); tn.hidden = false; tn.className = 'ox-turn other'; tn.innerHTML = '<span class="ox-dots"><i></i><i></i><i></i></span>'; tn.appendChild(el('span', null, dk === 'sent' ? 'بانتظار تأكيد الشبكة' : 'جارٍ الإيداع')); $('ord-status').textContent = dk === 'sent' ? 'أودعت في العقد' : 'جارٍ الإيداع في العقد'; $('ord-hero-d').hidden = true; return; }
    h.classList.toggle('my-turn', t === 'me'); h.classList.toggle('their-turn', t === 'other');
    tn.hidden = !t; if (!t) return;
    tn.className = 'ox-turn ' + t; tn.textContent = '';
    if (t === 'me') { tn.appendChild(el('i')); tn.appendChild(el('span', null, 'دورك')); }
    else { var dt = el('span'); dt.className = 'ox-dots'; dt.innerHTML = '<i></i><i></i><i></i>'; tn.appendChild(dt); tn.appendChild(el('span', null, o.status === 'releasing' || o.status === 'refunding' ? 'العقد بينفّذ' : 'بانتظار ' + otherName(o, role))); }
  }
  // المدة الكاملة للمهلة الحالية، لحلقة الوقت حول أيقونة الحالة
  function ringTotal(o) {
    var t = function (x) { var v = Date.parse(x); return isNaN(v) ? 0 : v; }, end = t(state.p2p.deadline), tot = 0;
    if (o.status === 'awaiting_deposit') tot = end - t(o.created_at);
    else if (o.status === 'funded') tot = (o.escrow && o.escrow.pay_window ? o.escrow.pay_window * 1000 : 0) || end - t(o.funded_at || o.updated_at);
    else if (o.status === 'paid') tot = end - t(o.paid_at || o.updated_at);
    return Math.max(tot, end - Date.now(), 60000);
  }
  function renderWait(o, role, PM, rc) {
    var box = $('ord-wait'), s = o.status, nm = otherName(o, role), amt = fmt(o.total_sdg) + ' ج.س';
    var on = (role === 'seller' && s === 'funded') || (role === 'buyer' && s === 'paid') || ((role === 'buyer' || role === 'seller') && (s === 'releasing' || s === 'refunding'));
    box.hidden = !on; if (!on) return false;
    box.textContent = ''; box.className = 'ox-wait';
    var hd = el('div'); hd.className = 'ox-wait-h'; hd.appendChild(oxPulse(s === 'releasing' || s === 'refunding' ? 'ص' : nm, s === 'funded' ? 'bank' : s === 'paid' ? 'clock' : 'lock'));
    var tx = el('div'), ti, sub;
    if (s === 'funded') { ti = nm + ' بيحوّل ليك ' + amt; sub = 'أول ما يضغط «حوّلت» بيوصلك إشعار هنا. USDT في أمان داخل العقد.'; }
    else if (s === 'paid') { ti = 'بانتظار ' + nm + ' يتأكد ويحرّر'; sub = 'أبلغناه إنك حوّلت ' + amt + '. أول ما يحرّر بتصلك ' + fmt(o.buyer_receives, 6) + ' USDT في محفظتك تلقائياً.'; }
    else { ti = s === 'releasing' ? 'العقد بيرسل USDT للمشتري' : 'العقد بيرجّع USDT للبائع'; sub = 'عادةً بياخد ثواني. الشاشة بتتحدّث براها.'; }
    tx.appendChild(el('b', null, ti)); tx.appendChild(el('span', null, sub)); hd.appendChild(tx); box.appendChild(hd);
    if (s === 'funded') {
      var ul = el('ul'); ul.className = 'ox-list';
      ['ما تحرّر قبل ما ' + amt + ' تظهر في ' + PM.name, o.buyer_name ? 'المحوِّل لازم يكون «' + o.buyer_name + '»' : null, 'ما تتعامل برّه التطبيق، وما تشارك أي رمز'].forEach(function (x) { if (x) ul.appendChild(el('li', null, x)); });
      box.appendChild(ul);
    }
    if (s === 'paid') {
      var chips = el('div'); chips.className = 'ox-chips';
      var c1 = el('span', null, rc ? 'الإيصال مرفوع (' + rc + ')' : 'ما رفعت إيصال لسه'); c1.className = 'ox-chip ' + (rc ? 'ok' : 'warn'); chips.appendChild(c1);
      var c2 = el('span', null, 'نزاع تلقائي لو ما حرّر خلال ساعة'); c2.className = 'ox-chip'; chips.appendChild(c2);
      box.appendChild(chips);
    }
    return true;
  }
  function renderCheck(o, role, PM, rc) {
    var box = $('ord-check'), on = role === 'seller' && o.status === 'paid';
    box.hidden = !on; if (!on) return false;
    box.textContent = '';
    var hd = el('div'); hd.className = 'ox-check-h'; hd.appendChild(oIcon('shield', 18)); hd.appendChild(el('b', null, 'تأكد قبل ما تحرّر')); box.appendChild(hd);
    var ol = el('ol'); ol.className = 'ox-steps';
    var it = function (t, sub) { var li = el('li'); li.appendChild(el('b', null, t)); if (sub) li.appendChild(el('span', null, sub)); ol.appendChild(li); };
    it('افتح ' + PM.name + ' وشوف المبلغ', fmt(o.total_sdg) + ' ج.س لازم تكون وصلت كاملة');
    it('طابِق اسم المحوِّل', o.buyer_name ? 'لازم يكون «' + o.buyer_name + '»، ولو مختلف ما تحرّر' : 'المشتري غير موثّق: تأكد من هويته قبل التحرير');
    it('حرّر USDT', 'بيوصل ' + fmt(o.buyer_receives, 6) + ' USDT للمشتري فوراً، وما في تراجع');
    box.appendChild(ol);
    if (rc) { var rb = el('button'); rb.type = 'button'; rb.className = 'ox-rcpt'; rb.appendChild(oIcon('receipt', 16)); rb.appendChild(el('span', null, 'المشتري رفع ' + (rc > 1 ? rc + ' إيصالات' : 'إيصال') + ' · عرض')); rb.onclick = showReceipts; box.appendChild(rb); }
    var nt = el('div'); nt.className = 'ox-note'; nt.appendChild(el('span', null, 'ما وصلك؟ كلّم المشتري في المحادثة أو افتح نزاع، وUSDT بتفضل محجوزة في العقد.')); box.appendChild(nt);
    return true;
  }
  // ===== التقييم بعد الصفقة: خياران كبيران بأيقونة، تفاعل فوري عند الضغط، ثم حالة «شكراً» =====
  var TH_UP = '<path d="M7 10v11"/><path d="M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.4 22H7V10l4.3-7.5A2.2 2.2 0 0 1 15 5.9z"/>';
  var TH_DN = '<path d="M17 14V3"/><path d="M9 18.1 10 14H4.2a2 2 0 0 1-2-2.3l1.4-8A2 2 0 0 1 5.6 2H17v12l-4.3 7.5A2.2 2.2 0 0 1 9 18.1z"/>';
  function renderRating(o, role) {
    var box = $('ord-rate'), on = o.status === 'released' && role !== 'admin' && (o.can_rate || o.my_rating != null);
    box.hidden = !on; if (!on) return;
    var oth = (role === 'buyer' ? o.seller_profile : o.buyer_profile) || {}, name = oth.nickname || 'الطرف الآخر';
    box.textContent = ''; box.className = 'rate-card' + (o.can_rate ? '' : ' done');
    var who = el('div'); who.className = 'rate-who';
    var av = el('span', null, initial(name)); av.className = 'ox-av'; who.appendChild(av);
    var wt = el('div'); wt.appendChild(el('b', null, name));
    var tc = Number(oth.trades_completed); wt.appendChild(el('span', null, (role === 'buyer' ? 'البائع' : 'المشتري') + (isFinite(tc) && tc > 0 ? ' · ' + tc + ' صفقة' : '') + (oth.verified ? ' · موثّق' : ''))); who.appendChild(wt);
    if (!o.can_rate) {
      var ic = el('span'); ic.className = 'rate-ic ' + (o.my_rating ? 'up' : 'dn'); ic.innerHTML = '<svg class="i" viewBox="0 0 24 24">' + (o.my_rating ? TH_UP : TH_DN) + '</svg>'; who.appendChild(ic);
      box.appendChild(who);
      box.appendChild(el('p', 'margin:0;font-size:13px;color:var(--tx2);line-height:1.7', 'شكراً! قيّمت تعاملك ' + (o.my_rating ? 'بأنه ممتاز، وده بيظهر في ملفه ويساعد غيرك يختار.' : 'بأن فيه مشكلة. لو المشكلة في المبلغ اكتب للمشرف في المحادثة.')));
      return;
    }
    box.appendChild(who);
    box.appendChild(el('b', 'font-size:17px;margin-top:4px', 'كيف كان تعاملك؟'));
    box.appendChild(el('span', 'font-size:12.5px;color:var(--mu);line-height:1.7', 'تقييمك بيظهر في ملفه وبيساعد غيرك يختار. مرة واحدة فقط.'));
    var row = el('div'); row.className = 'rate-opts';
    [[true, 'ممتاز', 'تعامل سريع وأمين', TH_UP], [false, 'فيه مشكلة', 'تأخير أو تعامل سيئ', TH_DN]].forEach(function (x) {
      var b = el('button'); b.type = 'button'; b.className = 'rate-opt ' + (x[0] ? 'up' : 'dn');
      var ic = el('span'); ic.className = 'rate-ic'; ic.innerHTML = '<svg class="i" viewBox="0 0 24 24">' + x[3] + '</svg>'; b.appendChild(ic);
      var lb = el('span'); lb.className = 'rate-l'; lb.appendChild(el('b', null, x[1])); lb.appendChild(el('small', null, x[2])); b.appendChild(lb);
      b.onclick = async function () {
        if (box.classList.contains('busy')) return;
        row.querySelectorAll('.rate-opt').forEach(function (y) { y.classList.toggle('sel', y === b); });
        if (!x[0] && !(await askConfirm('تقييم سلبي لـ ' + name + '؟ يظهر في ملفه للجميع ولا يمكن تغييره. لو في مشكلة في المبلغ اكتب للمشرف في المحادثة.'))) { b.classList.remove('sel'); return; }
        box.classList.add('busy'); var sp = el('span'); sp.className = 'spin'; b.appendChild(sp);
        await refreshOrder('order.rate', { positive: x[0] });
        box.classList.remove('busy');
      };
      row.appendChild(b);
    });
    box.appendChild(row);
  }
  function depStep(id, patch) { state.p2p.dep = state.p2p.dep || {}; state.p2p.dep[id] = Object.assign({}, state.p2p.dep[id] || {}, patch); if (state.p2p.orderId === id && state.p2p.lastOrder) renderOrder(state.p2p.lastOrder); }
  var TM = { box: $('ord-timer'), lbl: $('ord-timer-lbl'), val: $('ord-timer-val') };
  function renderOrder(r) {
    state.p2p.lastOrder = r;
    var o = r.order, role = r.role; state.p2p.order = o; state.p2p.role = role;
    var PM = pmOf(o.pay_method); // طريقة الدفع المختارة في الطلب (طلب قديم = بنكك)
    var st = STATUS[o.status] || [o.status, 'warn'];
    $('ord-title').textContent = (role === 'buyer' ? 'شراء ' : role === 'seller' ? 'بيع ' : 'نزاع ') + fmt(o.amount_usdt) + ' USDT';
    var other = role === 'buyer' ? o.seller_profile : o.buyer_profile;
    $('ord-sub').textContent = role === 'admin' ? (o.buyer_profile || {}).nickname + ' ← ' + (o.seller_profile || {}).nickname : 'مع ' + ((other || {}).nickname || '—') +
      (role !== 'admin' && other && isNewTrader(other.trades_completed) ? ' · ' + (Number(other.trades_completed) > 0 ? 'حساب جديد' : 'أول صفقة له') : '');
    $('ord-status').textContent = titleOf(o, role) || st[0];
    // بطاقة الحالة: ماذا حدث، وماذا بعد، لكل طرف (بدل سطر حالة صغير)
    var H = heroOf(o, role); $('ord-hero').className = 'bn-status ord-hero ' + st[1]; $('ord-hero-i').textContent = ''; $('ord-hero-i').appendChild(oIcon(H[0], 22)); $('ord-hero-d').textContent = H[1];
    renderDispute(o, role); renderTurn(o, role);
    // الصفقة تمت: بطاقة نجاح واضحة للطرفين فوراً (كانت للمشتري فقط)، مع حركة احتفال أول ما تتغير الحالة والشاشة مفتوحة
    var won = o.status === 'released' && (role === 'buyer' || role === 'seller'), wc = $('ord-win');
    var justDone = won && state.p2p.lastSt && state.p2p.lastSt[o.id] && state.p2p.lastSt[o.id] !== 'released';
    state.p2p.lastSt = state.p2p.lastSt || {}; state.p2p.lastSt[o.id] = o.status;
    wc.hidden = !won; $('ord-hero').hidden = won || o.status === 'disputed';
    if (won) {
      var asB = role === 'buyer';
      $('ord-win-l').textContent = asB ? 'وصلت إلى محفظتك' : 'تمت الصفقة بنجاح';
      $('ord-win-amt').textContent = asB ? '+' + fmt(o.buyer_receives, 6) + ' USDT' : fmt(o.total_sdg) + ' ج.س';
      $('ord-win-s').textContent = asB ? 'على ' + netLabel(o.network) + ' · مقابل ' + fmt(o.total_sdg) + ' ج.س' : 'بعت ' + fmt(o.amount_usdt) + ' USDT · استلمت المبلغ في ' + pmOf(o.pay_method).name;
      $('ord-win-go').textContent = asB ? 'عرض المحفظة' : 'طلباتي';
      $('ord-win-go').onclick = asB ? function () { resetTo('home'); } : function () { state.stack = ['p2p']; show('p2p-orders'); };
      if (justDone) { wc.classList.remove('pop'); void wc.offsetWidth; wc.classList.add('pop'); }
      // إيصال مختصر للصفقة داخل بطاقة النجاح (بدل الرجوع لجدول المعلومات)
      var rcl = $('ord-win-rc'), pmw = pmOf(o.pay_method).name, rr = function (k, v, l) { var d = el('div'); d.appendChild(el('dt', null, k)); d.appendChild(el('dd', l ? 'direction:ltr' : null, v)); rcl.appendChild(d); };
      rcl.textContent = '';
      if (asB) { rr('دفعت', fmt(o.total_sdg) + ' ج.س · ' + pmw); rr('السعر', fmt(o.price_sdg) + ' ج.س / USDT'); rr('البائع', otherName(o, role)); }
      else { rr('بعت', fmt(o.amount_usdt, 6) + ' USDT', 1); if (Number(o.seller_fee_usdt) > 0) rr('عمولتك', fmt(o.seller_fee_usdt, 6) + ' USDT', 1); rr('المشتري', otherName(o, role)); }
      rr('الضمان', o.escrow && o.escrow.kind === 'contract' ? 'عقد ذكي · BNB Chain' : 'بوابة الضمان');
      rr('رقم الطلب', String(o.id).slice(0, 8).toUpperCase(), 1);
    }
    var infoSec = $('ord-kv').closest('.bn-sec'); if (infoSec) infoSec.classList.toggle('ox-fold', won);
    var closed = ['released', 'refunded', 'cancelled'].indexOf(o.status) >= 0;

    var dl = $('ord-kv'); dl.textContent = '';
    $('ord-big').textContent = fmt(o.total_sdg) + ' ج.س';
    kv(dl, 'السعر', fmt(o.price_sdg) + ' ج.س / USDT');
    kv(dl, 'الشبكة', netLabel(o.network));
    kv(dl, 'طريقة الدفع', PM.name);
    kv(dl, 'يستلم المشتري', fmt(o.buyer_receives, 6) + ' USDT', true);
    var sfee = Number(o.seller_fee_usdt) || 0; // عمولة البائع صاحب إعلان البيع، تُضاف فوق الكمية في الإيداع
    var ecFee = !!(o.escrow && o.escrow.kind === 'contract');
    // العقد: لا رسوم شبكة بـ USDT، فـ fee_usdt = عمولة المشتري صاحب إعلان الشراء فقط (صفر في إعلان البيع)
    if (!ecFee) kv(dl, sfee ? 'رسوم الشبكة على المشتري' : 'العمولة ورسوم الشبكة', fmt(o.fee_usdt, 6) + ' USDT', true);
    else if (Number(o.fee_usdt) > 0) kv(dl, 'عمولة المشتري صاحب الإعلان', fmt(o.fee_usdt, 6) + ' USDT', true);
    if (sfee) kv(dl, 'عمولة البائع صاحب الإعلان', fmt(sfee, 6) + ' USDT', true);
    kv(dl, 'الكمية', fmt(o.amount_usdt, 6) + ' USDT', true);
    kv(dl, 'رقم الطلب', String(o.id).slice(0, 8).toUpperCase());
    if (o.created_at) kv(dl, 'وقت الإنشاء', new Date(o.created_at).toLocaleString('ar', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
    // مطابقة اسم المحوِّل: البائع يقارن اسم المرسل في إشعار بنكك بالاسم الموثّق للمشتري قبل أن يحرّر
    if ((role === 'seller' || role === 'admin') && ['funded', 'paid', 'disputed'].indexOf(o.status) >= 0 && 'buyer_verified' in o) {
      if (o.buyer_name) kv(dl, 'اسم المشتري الموثّق', o.buyer_name, true);
      if (role === 'seller' && o.status === 'disputed') {
        var bnw = el('div', 'margin-top:4px;line-height:1.8;font-size:13px'); bnw.className = 'note warn';
        bnw.textContent = o.buyer_name
          ? '⚠️ قبل التحرير: تأكد أن التحويل وصلك في ' + PM.name + ' من حساب باسم «' + o.buyer_name + '». لو جاك من حساب باسم مختلف لا تحرّر، وافتح نزاعاً.'
          : '⚠️ هذا المشتري غير موثّق (طلب قديم). لا تحرّر قبل أن تتأكد من وصول المبلغ كاملاً ومن هوية المحوِّل.';
        dl.appendChild(bnw);
      }
    }
    if (o.pay_deadline && o.status === 'funded') kv(dl, 'آخر موعد للدفع', new Date(o.pay_deadline).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }));
    // ضمان بعقد ذكي: المال في العقد لا لدى أي جهة، ولا رسوم بوابة ولا رسوم إرجاع
    var ec = !!(o.escrow && o.escrow.kind === 'contract');
    // عقد الضمان: كل إجراء يحرّك المال أو يغيّره يحتاج توقيع صاحبه (بلا رسوم، والخادم يدفع الغاز)
    var esSign = function (kind) { return ec ? function () { return core.escrowSign(o.escrow, kind, o.id); } : null; };
    if (ec && o.escrow_paid_pending) kv(dl, 'تسجيل «حوّلت»', 'محفوظ بتوقيع المشتري، وبيتسجّل في العقد خلال دقائق. البائع ما يقدر يسترد المبلغ في الوقت ده');
    if (ec) kv(dl, 'الضمان', 'عقد ذكي على BNB Chain' + (o.escrow.chain_id === 97 ? ' (الشبكة التجريبية)' : ''));
    var rcN = o.receipts || 0, shownWait = renderWait(o, role, PM, rcN), shownChk = renderCheck(o, role, PM, rcN);
    renderDep(o, role, ec, sfee); $('ord-hero-d').hidden = (ec && o.status === 'awaiting_deposit' && (role === 'buyer' || (role === 'seller' && ((state.p2p.dep || {})[o.id] || {}).step))) || shownWait || shownChk;
    if (ec && o.status === 'awaiting_deposit') {
      // بطاقة الإيداع (renderDep) تعرض المبلغ والخطوات بدل صفوف الجدول والملاحظات الطويلة
    } else if (o.deposit_address && o.status === 'awaiting_deposit') {
      var gw = Math.max(0, Math.round((Number(o.deposit_amount) - Number(o.amount_usdt) - sfee) * 1e6) / 1e6);
      kv(dl, 'كمية البيع', fmt(o.amount_usdt, 6) + ' USDT');
      if (sfee) kv(dl, 'عمولتك كصاحب الإعلان', fmt(sfee, 6) + ' USDT');
      kv(dl, 'رسوم بوابة الضمان', fmt(gw, 6) + ' USDT');
      kv(dl, 'المبلغ الكامل للإيداع', fmt(o.deposit_amount, 6) + ' USDT', true);
      // الإلغاء بعد الإيداع (من أي طرف أو بانتهاء المهلة): تُعاد الكمية بعد خصم رسوم شبكة الإرجاع، فيعرفها البائع قبل أن يودع
      if (role === 'seller') kv(dl, 'إن أُلغيت الصفقة', 'تُعاد ' + fmt(Math.max(0, Number(o.amount_usdt) + sfee - (o.network === 'BEP20' ? (Number(state.p2p.netFeeBep) || 0.3) : (Number(state.p2p.netFee) || 1))), 6) + ' USDT (بعد خصم رسوم الشبكة)');
      if (role === 'seller') {
        var bep = o.network === 'BEP20', wn = el('div', 'margin-top:4px;line-height:1.8;font-size:13px');
        wn.className = 'note warn';
        wn.textContent = '⚠️ يجب أن يصل إلى الضمان ' + fmt(o.deposit_amount, 6) + ' USDT كاملة (الكمية' + (sfee ? ' + عمولتك' : '') + ' + رسوم البوابة). أي مبلغ أقل لا يُفعّل الصفقة ويحتاج استرداداً يدوياً. '
          + 'رسوم الشبكة تُدفع منفصلة بعملة ' + (bep ? 'BNB (أقل من 0.01$)' : 'TRX (نحو 13 TRX)') + ' من محفظتك، ولا تُخصم من USDT. '
          + 'اضغط زر "إيداع" هنا فقط، ولا ترسل يدوياً من محفظة أو منصة أخرى.';
        dl.appendChild(wn);
      }
    }
    // بعد انتهاء الصفقة لا معنى لبطاقة «حوّل المبلغ إلى…»، وقد تدفع المشتري لتحويل ثانٍ بالخطأ
    var payAcct = o.pay_acct || o.bankak_account, payHolder = o.pay_holder || o.bankak_name;
    var showBank = !!payAcct && role !== 'seller' && ['funded', 'paid'].indexOf(o.status) >= 0;
    $('ord-bank').hidden = !showBank;
    document.querySelectorAll('#ord-bank .bn-steps>li').forEach(function (li, i) { li.hidden = i > 0 && o.status !== 'funded'; });
    if (showBank) {
      $('ord-bname').textContent = payHolder; $('ord-bacct').textContent = payAcct; $('ord-bamt').textContent = String(o.total_sdg);
      // بطاقة الطريقة: الاسم واللون والعلامة (بنكك، برافو، ...)
      var pmc = $('ord-pm'); pmc.style.setProperty('--pm', PM.color);
      $('ord-pm-mark').textContent = PM.mark; $('ord-pm-name').textContent = PM.name;
      $('ord-pm-sub').textContent = 'حوّل من ' + PM.name + ' باسمك الموثّق فقط';
      $('ord-bacct-l').textContent = PM.id === 'bankak' ? 'رقم الحساب' : PM.acct;
      $('ord-step-rc').textContent = 'ارفع صورة إيصال التحويل من ' + PM.name;
    }
    // شريط الخطوات الأربع: المنتهية ✓، والحالية تنبض، والنزاع يعلّم خطوة الدفع بالأحمر
    var stepIdx = { awaiting_deposit: 0, funded: 1, paid: 2, releasing: 2, released: 4, disputed: 1 }[o.status];
    var dsp = o.status === 'disputed';
    $('ord-steps').hidden = stepIdx == null || won || $('ord-steps').hidden;
    document.querySelectorAll('#ord-steps span').forEach(function (x, i) {
      x.classList.toggle('on', stepIdx != null && i < stepIdx); x.classList.toggle('cur', stepIdx != null && i === stepIdx && !dsp); x.classList.toggle('bad', dsp && i === 1);
    });
    // بعد «حوّلت»: عدّاد التحرير. إن انتهى دون تحرير يُفتح نزاع تلقائياً ويُبلَّغ المشرف
    state.p2p.deadline = o.status === 'funded' ? o.pay_deadline : o.status === 'awaiting_deposit' ? o.deposit_expires_at : o.status === 'paid' ? o.release_deadline || null : null;
    TM.lbl.textContent = o.status === 'funded' ? 'ادفع خلال' : o.status === 'paid' ? (role === 'seller' ? 'حرّر خلال' : 'يحرّر البائع خلال') : 'إيداع البائع خلال';
    var hi = $('ord-hero-i'); hi.classList.toggle('ring', !!state.p2p.deadline);
    if (state.p2p.deadline) { state.p2p.ringTotal = ringTotal(o); hi.insertAdjacentHTML('afterbegin', '<svg class="oh-ring" viewBox="0 0 60 60"><circle cx="30" cy="30" r="27"/><circle class="rg" id="ord-ring-c" cx="30" cy="30" r="27"/></svg>'); }
    tickTimer();

    $('ord-actions').textContent = '';
    // تصميم 5: العدّاد ثابت تحت مع الزر الأساسي، فيظهر مهما نزلت في الصفحة
    if (state.p2p.deadline) $('ord-actions').appendChild(TM.box); else $('ord-hero').querySelector('.bn-st-txt').appendChild(TM.box);
    renderRating(o, role);
    var s = o.status;
    var depKey = 'sarra.dep.' + o.id, depSent = null; try { depSent = localStorage.getItem(depKey); } catch (e) {}
    var depRun = ((state.p2p.dep || {})[o.id] || {}).step, depBusy = ['check', 'approve', 'open'].indexOf(depRun) >= 0;
    if (role === 'seller' && s === 'awaiting_deposit' && depBusy) {
      // الإيداع شغّال من هذا الجهاز: الزر يفضل «جارٍ الإيداع…» حتى لو اتحدّثت الشاشة
      busyBtn(actionBtn('إيداع', 'primary', function () {}), true, depRun === 'check' ? 'جارٍ التحقق…' : depRun === 'approve' ? 'جارٍ الموافقة على المبلغ…' : 'جارٍ الإيداع في العقد…');
    } else if (role === 'seller' && s === 'awaiting_deposit' && o.deposit_address && depSent) {
      if (!ec) kv(dl, 'حالة الإيداع', 'أُرسل من محفظتك، بانتظار تأكيد الضمان (دقيقة إلى 5 دقائق)', true);
      actionBtn('تحقق من الإيداع', 'primary', function () { refreshOrder('order.refresh'); });
      // الإرسال الأول انتهى بخطأ غامض ولم يخرج فعلاً؟ إعادة المحاولة متاحة لكن بعد تحذير صريح، وإلا قد يُدفع الإيداع مرتين
      actionBtn('لم يخرج الإيداع؟ أعد المحاولة', 'ghost', async function () {
        if (!(await askConfirm('افتح سجل المعاملات وتأكد أن إيداع ' + fmt(o.deposit_amount, 6) + ' USDT إلى الضمان لم يخرج من محفظتك. إن كان قد خرج فلا تعد المحاولة، وإلا ستدفع مرتين. هل تأكدت؟'))) return;
        try { localStorage.removeItem(depKey); } catch (e) {} refreshOrder('order.get');
      });
    } else if (role === 'seller' && s === 'awaiting_deposit' && o.deposit_address) {
      actionBtn((ec ? 'إيداع ' + fmt(o.deposit_amount, 6) + ' USDT في العقد' : 'إيداع ' + fmt(o.deposit_amount, 6) + ' USDT في الضمان'), 'primary', function () {
        var b = this;
        authorize('إيداع في الضمان', async function () {
          // ردّ فوري بعد الرمز: الزر يتغير والبطاقة تعرض الخطوات وهي تتقدّم، والسلسلة تشتغل في الخلفية
          busyBtn(b, true, 'جارٍ الإيداع…'); if (ec) depStep(o.id, { step: 'check', err: null });
          try { var sent = localStorage.getItem(depKey); if (sent) { busyBtn(b, false); toast('أرسلت الإيداع مسبقاً. اضغط "تحقق من الإيداع"'); return; } } catch (e) {}
          // إيداع قبل نهاية المهلة بقليل قد يصل بعد الإلغاء، فيُعاد ناقصاً رسوم الشبكة
          if (o.deposit_expires_at && Date.now() > Date.parse(o.deposit_expires_at) - 120000) { busyBtn(b, false); return toast('مهلة الإيداع على وشك الانتهاء. ألغِ هذا الطلب وافتح طلباً جديداً حتى لا يصل الإيداع متأخراً', true); }
          // نسجّل المحاولة قبل الإرسال: خطأ شبكة بعد خروج المعاملة لا يجوز أن يسمح بإيداع ثانٍ بضغطة واحدة
          try { localStorage.setItem(depKey, String(Date.now())); } catch (e) {}
          try { var dr = ec ? await core.escrowDeposit(o.escrow, o, function (k) { var cd = (state.p2p.dep || {})[o.id] || {}; if (k === 'approve') depStep(o.id, { step: 'approve', approved: 1 }); else if (k === 'open') depStep(o.id, { step: 'open', noApprove: !cd.approved }); else if (k === 'done') depStep(o.id, { step: 'sent' }); }) : o.network === 'BEP20' ? await core.evmSend('bsc', 'USDT', o.deposit_address, String(o.deposit_amount)) : await core.sendUSDT(o.deposit_address, String(o.deposit_amount)); lhAdd({ kind: 'send', net: o.network === 'BEP20' ? 'bsc' : 'tron', coin: 'USDT', amount: String(o.deposit_amount), to: o.deposit_address, via: 'إيداع في ضمان P2P', txid: dr && dr.txid, url: dr && dr.url, status: (dr && dr.status) || 'SUCCESS' }); try { localStorage.setItem(depKey, String(Date.now())); } catch (e) {} state.balances = null; state.historyCache = null; toast('تم الإيداع، بانتظار تأكيد الضمان'); }
          catch (e) {
            // خطأ قبل الإرسال مؤكد (رصيد، رسوم، قفل…): لم يخرج شيء، فنسمح بالمحاولة مباشرة
            // العقد يرفض فتح نفس الصفقة مرتين، فلا خطر إيداع مزدوج: إعادة المحاولة متاحة دائماً
            if (ec || (e && /^(INSUFFICIENT|LOW_|LOCKED|INVALID|BAD_|SELF_SEND)/.test(e.message || ''))) { try { localStorage.removeItem(depKey); } catch (e2) {} }
            if (ec) { var dd = state.p2p.dep && state.p2p.dep[o.id] || {}; depStep(o.id, { step: 'fail', at: dd.step === 'fail' ? dd.at : dd.step, err: WalletCore.errorText(e) }); }
            toast(WalletCore.errorText(e), true);
          }
          busyBtn(b, false); fastPoll(); refreshOrder('order.refresh');
        });
      });
      if (!ec) actionBtn('تحقق من الإيداع', 'ghost', function () { refreshOrder('order.refresh'); });
    }
    var rc = o.receipts || 0;
    if (role === 'buyer' && ['funded', 'paid'].indexOf(s) >= 0 && rc < 3) actionBtn(rc ? 'رفع إيصال آخر (' + rc + '/3)' : 'رفع إيصال', s === 'funded' ? 'ghost' : 'primary', pickReceipt, 'clip', rc ? null : 'رفع إيصال تحويل ' + PM.name);
    if ((role === 'seller' || role === 'admin') && rc && s !== 'disputed') actionBtn('عرض إيصال الدفع (' + rc + ')', 'ghost', showReceipts, 'receipt');
    if (role === 'buyer' && s === 'funded') actionBtn('حوّلت المبلغ عبر ' + PM.name, 'primary', function () { doAction('mark_paid', 'هل حوّلت ' + fmt(o.total_sdg) + ' ج.س فعلاً عبر ' + PM.name + ' إلى حساب البائع؟ الادعاء الكاذب يؤدي لحظر حسابك.', false, null, esSign('Paid')); });
    if (role === 'seller' && (s === 'funded' || s === 'paid')) actionBtn('استلمت المبلغ · حرّر USDT', s === 'paid' ? 'primary' : 'ghost', function () { doAction('release', 'تأكد أن ' + fmt(o.total_sdg) + ' ج.س وصلت فعلاً إلى حسابك في ' + PM.name + (o.buyer_name ? ' من حساب باسم «' + o.buyer_name + '»' : '') + '. لا يمكن التراجع بعد التحرير.', true, null, esSign('Release')); });
    if ((role === 'buyer' || role === 'seller') && s === 'paid') actionBtn('فتح نزاع', 'danger', async function () {
      var reason = await askConfirm('اكتب سبب النزاع باختصار. سيراجع المشرف المحادثة وإيصال بنكك.', true);
      if (!reason) return; state.p2p.reason = reason; doAction('dispute');
    });
    if (s === 'awaiting_deposit' && role !== 'admin' && !(role === 'seller' && depBusy)) actionBtn('إلغاء الطلب', 'danger', function () { doAction('cancel', 'إلغاء الطلب؟'); });
    if (role === 'buyer' && s === 'funded') actionBtn('إلغاء الطلب', 'danger', function () { doAction('cancel', 'إلغاء الطلب؟ لا تلغِ إن كنت قد حوّلت المبلغ. ' + (ec ? 'يعود USDT كاملاً للبائع.' : 'يُعاد USDT للبائع بعد خصم ' + netFeeOf(o) + ' USDT رسوم الشبكة.') + ' بعد إلغاءين كهذين في اليوم يتوقف فتح طلبات جديدة مؤقتاً.', false, null, esSign('Cancel')); }, null, 'إلغاء الطلب، يعود USDT للبائع');
    if (role === 'seller' && s === 'funded' && o.pay_deadline && Date.now() > Date.parse(o.pay_deadline)) actionBtn('انتهت المهلة · استرد USDT', 'danger', function () { doAction('cancel', 'استرداد USDT وإلغاء الطلب؟ ' + (ec ? 'يعود المبلغ كاملاً من العقد.' : 'يُخصم ' + netFeeOf(o) + ' USDT رسوم شبكة الإرسال من المبلغ المُعاد.'), true); });
    if (role === 'admin') {
      // فشل سابق مجهول النتيجة: قد يكون OxaPay أرسل المال فعلاً، فإعادة المحاولة قد تدفع مرتين
      var unk = /^UNKNOWN_RESULT/.test(o.payout_error || ''), warnTxt = unk ? '⚠️ المحاولة السابقة انقطعت ولا نعرف نتيجتها. افتح لوحة OxaPay ← Payouts وتأكد أنه لا توجد دفعة لهذا الطلب قبل المتابعة، وإلا سيُدفع المبلغ مرتين. ' : '';
      if (o.payout_error) kv(dl, 'خطأ الإرسال', o.payout_error);
      // نتيجة مجهولة: تأكيد ثانٍ صريح يُرسل للخادم (الخادم يرفض بدونه)
      var adminDo = async function (act, q) {
        // عقد الضمان: الحكم توقيع من محفظة المشرف المسجّلة في العقد، وإعادة المحاولة آمنة (الخادم يقرأ حالة الصفقة أولاً)
        if (ec) return doAction(act, q + (/_failed$/.test(s) ? ' لو في توقيع محفوظ من صاحب القرار (البائع حرّر أو المشتري ألغى) يُعاد إرساله فوراً؛ وإلا يُنفَّذ بتوقيع محفظتك كمشرف بعد 24 ساعة من إعلان الدفع.' : ' يُنفَّذ بتوقيع محفظتك كمشرف، ولا يقبله العقد قبل مرور 24 ساعة على إعلان الدفع.'), true, { confirmed_unpaid: true },
          function () { return core.escrowSignResolve(o.escrow, act === 'admin_release', o.id); });
        if (unk && !(await askConfirm('هل فتحت OxaPay ← Payouts وتأكدت بنفسك أنه لا توجد أي دفعة بالوصف «Sarra P2P … ' + o.id + '»؟ إن لم تتأكد فاضغط إلغاء.'))) return;
        doAction(act, warnTxt + q, true, unk ? { confirmed_unpaid: true } : null);
      };
      if (!ec) kv(dl, 'الضمان', 'طلب قديم عبر OxaPay (قبل 1.0.23)');
      if (!ec && (s === 'releasing' || s === 'refunding')) kv(dl, 'تنبيه', 'الصفقة عالقة في منتصف الدفع منذ أكثر من 10 دقائق. راجع OxaPay ← Payouts: إن وُجدت الدفعة فلا تفعل شيئاً وأبلغ المطوّر لتحديث الحالة.');
      if (['disputed', 'release_failed'].indexOf(s) >= 0) actionBtn('حكم: حرّر للمشتري', 'primary', function () { adminDo('admin_release', 'تحرير USDT للمشتري؟'); });
      if (['disputed', 'refund_failed', 'funded'].indexOf(s) >= 0) actionBtn('حكم: أرجع للبائع', 'danger', function () { adminDo('admin_refund', s === 'funded' ? 'المشتري لم يضغط «حوّلت» بعد، لكنه قد يكون حوّل فعلاً. راسله أولاً. إرجاع USDT للبائع؟' : 'إرجاع USDT للبائع؟'); });
      // إيداع وصل بعد إلغاء الطلب ولم يُعَد تلقائياً: الخادم يتأكد من OxaPay ويرفض إن لم يجد إيداعاً
      // عقد: إيداع وصل للعقد بعد إلغاء الطلب. الخادم يقرأ الصفقة من السلسلة ويرجعها للبائع بعد انتهاء مهلتها (لا يحتاج حكماً)
      if (s === 'cancelled' && ec) actionBtn('إيداع وصل للعقد بعد الإلغاء · أرجعه للبائع', 'ghost', function () { doAction('admin_refund', 'سيقرأ الخادم الصفقة من العقد: لو فيها إيداع وانتهت مهلة الدفع، يرجع المبلغ كاملاً للبائع. متابعة؟', true, { confirmed_unpaid: true }); });
      // طلب قديم ملغى: الزر خلال 7 أيام من آخر تحديث فقط (بعدها لا إيداع متأخر متوقع، فلا نعرض أداة OxaPay بلا داعٍ)
      if (!ec && s === 'cancelled' && o.deposit_track_id && Date.now() - Date.parse(o.updated_at || o.created_at || 0) < 7 * 86400000) actionBtn('إيداع وصل بعد الإلغاء · أرجعه للبائع', 'ghost', function () { adminDo('admin_refund', 'سيتأكد الخادم من OxaPay أن إيداع هذا الطلب وصل، ثم يعيده للبائع بعد خصم رسوم الشبكة. متابعة؟'); });
      // الدفعة موجودة فعلاً في OxaPay لكن الحالة عالقة: تسجيلها منتهية بلا دفع جديد (بدل «أبلغ المطوّر»)
      var stuck = !ec && ((s === 'releasing' || s === 'refunding') || (unk && (s === 'release_failed' || s === 'refund_failed')));
      if (stuck) {
        var rel = s === 'releasing' || s === 'release_failed';
        actionBtn(rel ? 'وجدت الدفعة في OxaPay · سجّلها «حُرّرت»' : 'وجدت الدفعة في OxaPay · سجّلها «أُعيدت»', 'ghost', async function () {
          var tid = await askConfirm('اكتب رقم الدفعة (Track ID) من OxaPay ← Payouts للطلب ' + o.id + '. هذا لا يرسل أي مال، فقط يسجّل أن الدفعة تمت. لا تفعل هذا إن لم ترَ الدفعة بعينك.', true);
          if (!tid) return; tid = String(tid).trim();
          if (tid.length < 4) return toast('اكتب رقم الدفعة كما يظهر في OxaPay', true);
          authorize('تأكيد العملية', function () { refreshOrder('order.action', { action: rel ? 'admin_mark_released' : 'admin_mark_refunded', confirmed_paid: true, payout_track_id: tid }); });
        });
      }
      if (o.dispute_reason && o.status !== 'disputed') kv(dl, 'سبب النزاع', o.dispute_reason);
      // عناوين التنفيذ اليدوي: ينسخها المشرف لدفعة يدوية من OxaPay عند الحاجة
      [['عنوان المشتري (للتحرير)', o.buyer_payout || o.buyer], ['عنوان البائع (للإرجاع)', o.seller_payout || o.seller], ['رقم إيداع OxaPay (طلب قديم)', ec ? null : o.deposit_track_id], ['رقم الدفعة (طلب قديم)', ec ? null : o.payout_track_id]].forEach(function (x) {
        if (!x[1]) return; var b = el('button', 'border:0;background:none;color:var(--ac);font:inherit;font-weight:700;cursor:pointer;direction:ltr;text-align:left;padding:0', shortAddr(String(x[1])) + ' ⧉');
        b.type = 'button'; b.onclick = function () { copyText(String(x[1])); toast('نُسخ: ' + x[0]); }; kv(dl, x[0], ''); dl.lastChild.lastChild.appendChild(b);
      });
    }

    renderChat(r);
  }
  // ===== المحادثة: شاشة منفصلة (على طريقة Binance P2P) =====
  function seenKey(id) { return 'sarra.chatSeen.' + id; }
  function initial(n) { n = String(n || '').trim(); return n ? n.charAt(0).toUpperCase() : '؟'; }
  function hm(t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' }); }
  function dayOf(t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString('ar', { day: 'numeric', month: 'long' }); }
  function renderChat(r) {
    var o = r.order, role = r.role, msgs = r.messages || [], meAddr = state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.address;
    var other = role === 'buyer' ? o.seller_profile : role === 'seller' ? o.buyer_profile : null, oname = role === 'admin' ? 'محادثة الطلب' : ((other || {}).nickname || '—');
    var otherRole = role === 'buyer' ? 'البائع' : role === 'seller' ? 'المشتري' : 'المشتري والبائع';
    // بطاقة المحادثة في شاشة الطلب + شارة غير المقروء
    var seen = 0; try { seen = Number(localStorage.getItem(seenKey(o.id)) || 0); } catch (e) {}
    var onChat = state.stack[state.stack.length - 1] === 'order-chat';
    if (onChat) { seen = msgs.length; try { localStorage.setItem(seenKey(o.id), String(seen)); } catch (e) {} }
    var unread = Math.max(0, msgs.slice(Math.min(seen, msgs.length)).filter(function (m) { return m.sender !== meAddr; }).length);
    $('ord-cc-av').textContent = $('oc-av').textContent = initial(oname);
    $('ord-cc-name').textContent = role === 'admin' ? 'محادثة الطلب' : oname + (other && other.verified ? ' ✓' : '');
    var last = msgs[msgs.length - 1];
    $('ord-cc-last').textContent = last ? (last.sender === meAddr ? 'أنت: ' : '') + last.body.replace(/^📎\s*/, '') : 'لا رسائل بعد · ابدأ المحادثة';
    $('ord-cc-n').hidden = !unread; $('ord-cc-n').textContent = unread > 9 ? '9+' : String(unread); $('ord-unread').hidden = !unread;
    // رأس شاشة المحادثة
    $('oc-name').textContent = oname;
    var pf = other || {}; $('oc-meta').textContent = role === 'admin' ? 'أنت المشرف' : otherRole + (pf.verified ? ' · موثّق ✓' : '') + (pf.trades_completed != null ? ' · ' + pf.trades_completed + ' صفقة' : '') + (pf.completion != null ? ' · ' + pf.completion + '%' : '');
    $('oc-o-t').textContent = (role === 'buyer' ? 'شراء ' : role === 'seller' ? 'بيع ' : '') + fmt(o.amount_usdt) + ' USDT · ' + fmt(o.total_sdg) + ' ج.س';
    $('oc-o-s').textContent = (STATUS[o.status] || [o.status])[0];
    var closed = ['released', 'refunded', 'cancelled'].indexOf(o.status) >= 0 && role !== 'admin';
    $('ord-msg-row').hidden = closed; $('ord-chat-note').hidden = !closed;
    var rbx = o.receipts_by || { buyer: o.receipts || 0, seller: 0 };
    $('oc-attach').hidden = !((role === 'buyer' && ['funded', 'paid', 'disputed'].indexOf(o.status) >= 0 && rbx.buyer < 3) || (role === 'seller' && o.status === 'disputed' && rbx.seller < 3));
    renderMsgs(r, meAddr, otherRole, onChat);
    renderQuick(o, role, closed);
  }
  // ===== الرسائل =====
  // تجميع الرسائل المتتالية من نفس المرسل، وقت وعلامة إرسال لكل رسالة، فواصل «اليوم/أمس»، رسائل النظام في الوسط،
  // وتحذيرات احتيال تلقائية: رقم حساب غير حساب الطلب، أو دعوة للتواصل خارج التطبيق، أو طلب تحرير قبل الدفع
  var SCAM = [
    [/(wa\.me|whats ?app|واتس|واتساب|telegram|t\.me|تيليجرام|تلغرام|تلجرام|signal|سيجنال|imo|ايمو|ماسنجر|messenger)/i, 'دعوة للتواصل خارج التطبيق. المحادثة هنا هي دليلك الوحيد عند النزاع، فلا تنتقل لتطبيق آخر.'],
    [/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|me|app|link|xyz|site|top|info)\b)/i, 'رابط خارجي. لا تفتح روابط من الطرف الآخر ولا تدخل فيها بيانات محفظتك أو بنكك.'],
    [/(كلمات (الاسترداد|السر|المرور)|العبارة السرية|seed|recovery phrase|private key|المفتاح الخاص|رمز التحقق|otp|كود التفعيل|الرمز السري|pin)/i, 'طلب بيانات سرية. لا أحد (ولا الدعم) يحتاج كلماتك السرية أو رمز PIN أو رمز التحقق. من يطلبها محتال.'],
    [/(حرر|حرّر|release).{0,25}(قبل|أولاً|اولا|وبعدين|بعدين|ثم)/i, 'طلب تحرير قبل الدفع. لا تحرّر USDT أبداً قبل أن ترى المبلغ في تطبيق بنكك.']
  ];
  function scamNote(body, o, fromOther) {
    if (!fromOther) return '';
    for (var k = 0; k < SCAM.length; k++) if (SCAM[k][0].test(body)) return SCAM[k][1];
    // رقم حساب أو هاتف (7 أرقام فأكثر) يختلف عن حساب بنكك في الطلب
    var acct = String(o.pay_acct || o.bankak_account || ''), nums = String(body).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); }).match(/\d[\d\s-]{6,}\d/g) || [];
    for (var n = 0; n < nums.length; n++) { var d = nums[n].replace(/\D/g, ''); if (d.length >= 7 && d !== acct && d !== String(o.total_sdg).replace(/\D/g, '')) return 'رقم حساب أو هاتف مختلف عن حساب الطلب. حوّل فقط إلى الحساب الظاهر في تفاصيل الطلب، والدفع لغيره لا يحميه الضمان.'; }
    return '';
  }
  function dayLabel(t) {
    var d = new Date(t); if (isNaN(d)) return '';
    var a = new Date(); a.setHours(0, 0, 0, 0); var b = new Date(d); b.setHours(0, 0, 0, 0); var diff = Math.round((a - b) / 864e5);
    return diff === 0 ? 'اليوم' : diff === 1 ? 'أمس' : d.toLocaleDateString('ar', { day: 'numeric', month: 'long', year: d.getFullYear() !== a.getFullYear() ? 'numeric' : undefined });
  }
  function msgWho(m, o, meAddr) { return m.sender === meAddr ? 'أنت' : m.sender === o.buyer ? 'المشتري' : m.sender === o.seller ? 'البائع' : 'المشرف'; }
  function closedChat(o, role) { return ['released', 'refunded', 'cancelled'].indexOf(o.status) >= 0 && role !== 'admin'; }
  function setReply(m, who) {
    state.p2p.replyTo = m ? { id: m.id, order: state.p2p.orderId } : null;
    $('oc-reply').hidden = !m;
    if (m) { $('oc-reply-who').textContent = 'رد على ' + who; $('oc-reply-body').textContent = String(m.body).replace(/^📎\s*/, '').slice(0, 90); $('ord-msg').focus(); }
  }
  $('oc-reply-x').onclick = function () { setReply(null); };
  function renderMsgs(r, meAddr, otherRole, onChat) {
    var o = r.order, role = r.role, msgs = (r.messages || []).slice();
    (state.p2p.outbox || []).forEach(function (m) { if (m.order === o.id) msgs.push(m); });
    var chat = $('ord-chat'), atBottom = chat.scrollTop + chat.clientHeight >= chat.scrollHeight - 40 || !chat.childNodes.length;
    var prevCount = Number(chat.dataset.count || 0);
    chat.textContent = '';
    if (!msgs.length) {
      var em = el('div'); em.className = 'chat-empty';
      em.appendChild(oIcon('chat', 34)); em.appendChild(el('b', null, 'ابدأ المحادثة مع ' + otherRole));
      em.appendChild(el('span', null, 'اكتب هنا فقط: المحادثة داخل صُرّة محفوظة وهي دليلك إن حدث نزاع.'));
      chat.appendChild(em);
    }
    var lastDay = '', lastSender = null, lastT = 0;
    msgs.forEach(function (m, idx) {
      var d = dayLabel(m.created_at); if (d && d !== lastDay) { var dl = el('div'); dl.className = 'chat-day'; dl.appendChild(el('span', null, d)); chat.appendChild(dl); lastDay = d; lastSender = null; }
      var sys = m.sys === true || (m.sys == null && m.sender === o.buyer && /^📎/.test(m.body));
      if (sys) {
        var sb = el('div'); sb.className = 'chat-sys'; sb.appendChild(oIcon('receipt', 14)); sb.appendChild(el('span', null, String(m.body).replace(/^📎\s*/, '')));
        var st = hm(m.created_at); if (st) sb.appendChild(el('time', null, st));
        chat.appendChild(sb); lastSender = null; return;
      }
      var mine = m.sender === meAddr, isAdm = m.sender !== o.buyer && m.sender !== o.seller;
      var who = isAdm ? 'المشرف' : m.sender === o.buyer ? 'المشتري' : 'البائع';
      var t = Date.parse(m.created_at) || 0, next = msgs[idx + 1];
      var first = lastSender !== m.sender || t - lastT > 300000;
      var last = !next || next.sender !== m.sender || (Date.parse(next.created_at) || 0) - t > 300000 || dayLabel(next.created_at) !== d || next.sys;
      lastSender = m.sender; lastT = t;
      var row = el('div'); row.className = 'msg ' + (mine ? 'me' : 'them') + (isAdm ? ' adm' : '') + (first ? ' first' : '') + (last ? ' last' : '') + (m.pending ? ' pending' : '') + (m.failed ? ' failed' : '');
      if (first && !mine && (role === 'admin' || isAdm)) { var wl = el('span', null, isAdm ? 'المشرف · صُرّة' : who); wl.className = 'msg-who'; if (isAdm) wl.insertBefore(oIcon('shield', 12), wl.firstChild); row.appendChild(wl); }
      var b = el('div'); b.className = 'bubble'; if (m.id) row.dataset.mid = String(m.id);
      // رسالة ردّ: اقتباس صغير للرسالة الأصلية، والضغط عليه ينقلك لها
      if (m.reply_to) {
        var orig = msgs.filter(function (x) { return x.id === m.reply_to; })[0];
        var q = el('button'); q.type = 'button'; q.className = 'msg-q';
        q.appendChild(el('b', null, orig ? msgWho(orig, o, meAddr) : 'رسالة')); q.appendChild(el('span', null, orig ? String(orig.body).replace(/^📎\s*/, '').slice(0, 80) : 'رسالة قديمة'));
        q.onclick = function () { var t = chat.querySelector('[data-mid="' + m.reply_to + '"]'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('flash'); setTimeout(function () { t.classList.remove('flash'); }, 1200); } };
        b.appendChild(q);
      }
      var isImg = !!(m.img || m.localImg || m.img === null);
      if (isImg) {
        // صورة في المحادثة: نحتفظ بأول رابط مؤقت لكل رسالة (10 دقائق) حتى لا تُحمَّل الصورة من جديد مع كل تحديث
        var src = m.localImg || imgSrc(m);
        var fig = el('div'); fig.className = 'msg-img' + (src ? '' : ' gone');
        if (src) {
          var im = el('img'); im.alt = 'صورة من ' + msgWho(m, o, meAddr); im.loading = 'lazy'; im.decoding = 'async'; im.src = src;
          im.onload = function () { var near = chat.scrollHeight - chat.scrollTop - chat.clientHeight < im.clientHeight + 160; fig.classList.add('ok'); if (near) chat.scrollTop = chat.scrollHeight; }; im.onerror = function () { fig.classList.add('gone'); };
          fig.appendChild(im);
          fig.onclick = function (e) { e.stopPropagation(); if (m.pending) return; $('rcpt-zoom-img').src = src; $('rcpt-zoom').hidden = false; };
        } else fig.appendChild(el('span', null, 'الصورة غير متاحة'));
        if (m.pending) { var up = el('span'); up.className = 'msg-img-up'; up.appendChild(el('i')); fig.appendChild(up); }
        b.appendChild(fig); b.classList.add('has-img');
      } else { var tx = el('p'); tx.setAttribute('dir', 'auto'); tx.textContent = m.body; b.appendChild(tx); }
      // الضغط على أي رسالة (غير المعلّقة) = رد عليها
      if (m.id && !m.pending && !closedChat(o, role)) b.onclick = function (e) { if (e.target.closest('.msg-q')) return; setReply(m, msgWho(m, o, meAddr)); };
      var meta = el('span'); meta.className = 'msg-meta';
      meta.appendChild(el('time', null, m.pending ? '' : hm(m.created_at)));
      if (mine) meta.appendChild(oIcon(m.failed ? 'alert' : m.pending ? 'clock' : 'check', 13));
      b.appendChild(meta); row.appendChild(b);
      // رسالة المشرف: زر «رد على المشرف» ظاهر تحتها، فيصل ردّك مرتبطاً بسؤاله
      if (isAdm && !mine && m.id && !closedChat(o, role)) { var rb2 = el('button'); rb2.type = 'button'; rb2.className = 'msg-rep'; rb2.appendChild(oIcon('undo', 13)); rb2.appendChild(el('span', null, 'رد على المشرف')); rb2.onclick = function () { setReply(m, 'المشرف'); }; row.appendChild(rb2); }
      if (m.failed) { var rt = el('button', null, 'لم تُرسل · اضغط لإعادة المحاولة'); rt.type = 'button'; rt.className = 'msg-retry'; rt.onclick = function () { dropOut(m); if (m.localImg) sendImage(m.localImg); else sendMsg(m.body); }; row.appendChild(rt); }
      var warn = scamNote(m.body, o, !mine && !isAdm);
      if (warn) { var wn = el('div'); wn.className = 'msg-warn'; wn.appendChild(oIcon('alert', 14)); wn.appendChild(el('span', null, warn)); row.appendChild(wn); }
      chat.appendChild(row);
    });
    chat.dataset.count = String(msgs.length);
    var gained = msgs.length - prevCount;
    if (atBottom || onChat && gained > 0 && msgs[msgs.length - 1] && msgs[msgs.length - 1].sender === meAddr) { setTimeout(function () { chat.scrollTop = chat.scrollHeight; }, 0); $('oc-down').hidden = true; }
    else if (gained > 0 && prevCount) { $('oc-down').hidden = false; $('oc-down-n').textContent = String(gained); }
  }
  // ردود سريعة مناسبة لدور كل طرف ومرحلة الطلب
  function renderQuick(o, role, closed) {
    var q = $('oc-quick'); q.textContent = '';
    var L = closed ? [] : role === 'buyer' ? ({ awaiting_deposit: ['السلام عليكم، في انتظار إيداعك في الضمان'], funded: ['حوّلت المبلغ، أرجو التأكد والتحرير', 'سأحوّل الآن', 'رفعت الإيصال'], paid: ['حوّلت المبلغ، أرجو التأكد والتحرير', 'هل وصلك المبلغ؟'], disputed: ['أرفقت الإيصال كدليل'] })[o.status]
      : role === 'seller' ? ({ awaiting_deposit: ['أودعت USDT في الضمان، تفضّل بالتحويل'], funded: ['أرجو التحويل إلى الحساب الظاهر فقط', 'أرسل صورة الإيصال من فضلك'], paid: ['جارٍ التأكد من وصول المبلغ', 'لم يصلني المبلغ بعد، أرسل الإيصال من فضلك', 'وصل المبلغ، سأحرّر الآن'], disputed: ['لم يصلني أي مبلغ في بنكك'] })[o.status] : [];
    (L || []).forEach(function (t) { var c = el('button', null, t); c.type = 'button'; c.className = 'qrep'; c.onclick = function () { sendMsg(t); }; q.appendChild(c); });
    q.hidden = !(L && L.length);
  }
  function dropOut(m) { state.p2p.outbox = (state.p2p.outbox || []).filter(function (x) { return x !== m; }); }
  async function sendMsg(v) {
    v = String(v || '').trim(); if (!v || !state.p2p.orderId) return;
    var id = state.p2p.orderId, rp = state.p2p.replyTo && state.p2p.replyTo.order === id ? state.p2p.replyTo.id : null;
    var m = { order: id, sender: state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.address, body: v, created_at: new Date().toISOString(), pending: true, reply_to: rp };
    setReply(null);
    state.p2p.outbox = (state.p2p.outbox || []).concat([m]);
    if (state.p2p.lastOrder) renderChat(state.p2p.lastOrder);
    try {
      var r = await p2p('message.send', rp ? { id: id, body: v, reply_to: rp } : { id: id, body: v });
      dropOut(m); if (state.p2p.orderId === id) renderOrder(r);
    } catch (e) {
      m.pending = false; m.failed = true; toast(p2pErr(e), true);
      if (state.p2p.lastOrder) renderChat(state.p2p.lastOrder);
    }
  }
  // ===== الصور في المحادثة (1.0.24) =====
  // تُضغط على الجهاز إلى JPEG حوالي 200 كيلوبايت (أقصى بُعد 1280 بكسل)، فتُرسل بسرعة حتى على شبكة ضعيفة
  var CHAT_IMG_TARGET = 200 * 1024;
  function compressChatImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(url);
        var side = 1280, out = null;
        for (var pass = 0; pass < 4 && !out; pass++) {
          var s = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          for (var q = 0.8; q >= 0.45; q -= 0.07) { var d = c.toDataURL('image/jpeg', q); if ((d.length - 23) * 0.75 <= CHAT_IMG_TARGET) { out = d; break; } }
          side = Math.round(side * 0.75);
        }
        out ? resolve(out) : reject(new Error('IMAGE_TOO_LARGE'));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('BAD_IMAGE')); };
      img.src = url;
    });
  }
  function imgSrc(m) {
    var c = state.p2p.imgCache = state.p2p.imgCache || {}, k = String(m.id), x = c[k];
    if (m.img && (!x || Date.now() - x.at > 540000)) { x = c[k] = { url: m.img, at: Date.now() }; }
    return x ? x.url : null;
  }
  async function sendImage(data) {
    var id = state.p2p.orderId; if (!id || !data) return;
    var rp = state.p2p.replyTo && state.p2p.replyTo.order === id ? state.p2p.replyTo.id : null;
    var m = { order: id, sender: state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.address, body: '📷 صورة', localImg: data, created_at: new Date().toISOString(), pending: true, reply_to: rp };
    setReply(null);
    state.p2p.outbox = (state.p2p.outbox || []).concat([m]);
    if (state.p2p.lastOrder) renderChat(state.p2p.lastOrder);
    setTimeout(function () { var ch = $('ord-chat'); ch.scrollTop = ch.scrollHeight; }, 0);
    try {
      var prm = { id: id, sha256: await sha256Hex(data) }; if (rp) prm.reply_to = rp;
      var r = await p2p('message.image', prm, false, data);
      dropOut(m); if (state.p2p.orderId === id) renderOrder(r);
    } catch (e) {
      m.pending = false; m.failed = true; toast(p2pErr(e), true);
      if (state.p2p.lastOrder) renderChat(state.p2p.lastOrder);
    }
  }
  $('oc-img').onclick = function () { state.pickingAt = Date.now(); $('oc-img-file').value = ''; $('oc-img-file').click(); };
  $('oc-img-file').onchange = async function () {
    var f = this.files && this.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('اختر صورة', true);
    if (f.size > 25 * 1048576) return toast('الصورة كبيرة جداً', true);
    try { sendImage(await compressChatImage(f)); } catch (e) { toast(p2pErr(e), true); }
  };
  function openChat() { setReply(null); $('oc-typing').hidden = true; show('order-chat'); $('ord-chat').dataset.count = '0'; $('ord-chat').textContent = ''; if (state.p2p.lastOrder) renderChat(state.p2p.lastOrder); msgSize(); }
  $('ord-chat-open').onclick = openChat; $('ord-chat-card').onclick = openChat;
  $('oc-order').onclick = function () { state.stack.pop(); show('order', false); };
  $('oc-attach').onclick = function () { pickReceipt(); };
  function msgSize() { var t = $('ord-msg'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; var n = t.value.length; $('oc-count').hidden = n < 800; $('oc-count').textContent = n + '/1000'; $('ord-send').disabled = !t.value.trim(); }
  // تحسين 7: تنبيه المرسل نفسه قبل أن يشارك رقم هاتف أو يدعو للتواصل خارج التطبيق (المشرف لا يرى إلا محادثة التطبيق)
  function leavesApp(v, o) {
    var t = String(v).replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); });
    if (SCAM[0][0].test(t)) return true;
    var acct = String((o && (o.pay_acct || o.bankak_account)) || '').replace(/\D/g, '');
    var nums = t.match(/(\+?249|0)[\s-]*[19](?:[\s-]*\d){8}/g) || [];
    return nums.some(function (n) { var d = n.replace(/\D/g, ''); return d !== acct; });
  }
  $('ord-send').onclick = async function () {
    var v = $('ord-msg').value.trim(); if (!v) return;
    if (leavesApp(v, state.p2p.order) && !(await askConfirm('مشاركة رقم هاتفك أو التواصل خارج صُرّة يضيّع حقك لو حصل نزاع، لأن المشرف يراجع محادثة التطبيق فقط، وأغلب الاحتيال يبدأ هكذا. ترسل الرسالة رغم ذلك؟'))) return;
    $('ord-msg').value = ''; msgSize(); sendMsg(v); $('ord-msg').focus();
  };
  // «بيكتب…»: إشارة للخادم كل 3 ثوانٍ على الأكثر أثناء الكتابة
  var typingAt = 0;
  $('ord-msg').oninput = function () {
    msgSize();
    var id = state.p2p.orderId, o = state.p2p.order;
    if (!id || !o || !this.value.trim() || Date.now() - typingAt < 3000 || closedChat(o, state.p2p.role)) return;
    typingAt = Date.now(); p2p('chat.typing', { id: id }).catch(function () {});
  };
  $('ord-msg').onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('ord-send').click(); } };
  $('oc-down').onclick = function () { var c = $('ord-chat'); c.scrollTop = c.scrollHeight; $('oc-down').hidden = true; };
  $('ord-chat').onscroll = function () { var c = this; if (c.scrollTop + c.clientHeight >= c.scrollHeight - 40) $('oc-down').hidden = true; };
  $('ord-copy').onclick = function () { copyText($('ord-bacct').textContent); };
  $('ord-copy-amt').onclick = function () { copyText($('ord-bamt').textContent); };
  // عنوان حالة قصير وموجّه لكل طرف (مثل «ادفع للبائع»)، والشرح التفصيلي تحته
  function titleOf(o, role) {
    var b = role === 'buyer', sl = role === 'seller';
    return ({
      awaiting_deposit: b ? 'بانتظار إيداع البائع' : sl ? 'أودع USDT في الضمان' : 'بانتظار إيداع البائع',
      funded: b ? 'ادفع للبائع' : sl ? 'بانتظار دفع المشتري' : 'محجوز في الضمان',
      paid: b ? 'بانتظار تحرير البائع' : sl ? 'تحقق من الدفع ثم حرّر' : 'المشتري أكّد الدفع',
      disputed: 'نزاع قيد المراجعة', releasing: 'جارٍ تحرير USDT', released: 'اكتملت الصفقة',
      refunding: 'جارٍ الاسترداد', refunded: 'أُعيدت USDT للبائع', cancelled: 'أُلغي الطلب'
    })[o.status];
  }
  function heroOf(o, role) {
    var b = role === 'buyer', sl = role === 'seller', amt = fmt(o.total_sdg) + ' ج.س', pmn = pmOf(o.pay_method).name;
    // عقد الضمان: لا بوابة طرف ثالث ولا رسوم إرجاع، والتحرير يصل مباشرة من العقد
    if (o.escrow && o.escrow.kind === 'contract') {
      if (o.status === 'awaiting_deposit') return ['hourglass', b ? 'البائع بيودع USDT في العقد الذكي. ما تحوّل أي مبلغ لسه؛ حساب ' + pmn + ' بيظهر هنا بعد الإيداع.' : sl ? 'أودع USDT في العقد الذكي من الزر تحت لتبدأ الصفقة. المشتري ما بيحوّل قبل كده.' : 'بانتظار إيداع البائع في العقد.'];
      if (o.status === 'released') return ['check', b ? 'تمت الصفقة، ووصلت USDT محفظتك مباشرة من العقد.' : sl ? 'تمت الصفقة، وأُرسلت USDT للمشتري من العقد.' : 'اكتملت.'];
      if (o.status === 'refunded') return ['undo', sl ? 'رجعت USDT كاملة لمحفظتك من العقد.' : 'رجعت USDT للبائع واتقفل الطلب.'];
      if (o.status === 'releasing') return ['hourglass', 'العقد بيرسل USDT للمشتري الآن، وعادة بياخد ثواني.'];
      if (o.status === 'refunding') return ['undo', 'العقد بيرجّع USDT للبائع الآن.'];
    }
    switch (o.status) {
      case 'awaiting_deposit': return ['hourglass', b ? 'ينتظر البائع إيداع USDT في الضمان. لا تحوّل أي مبلغ الآن؛ سيظهر حساب ' + pmn + ' هنا بعد الحجز.' : sl ? 'أودع USDT في الضمان من الزر أدناه لتبدأ الصفقة. المشتري لن يحوّل قبل ذلك.' : 'بانتظار إيداع البائع.'];
      case 'funded': return ['lock', b ? 'USDT محجوزة لك بأمان في الضمان. حوّل ' + amt + ' إلى حساب ' + pmn + ' أدناه، ارفع الإيصال، ثم اضغط «حوّلت المبلغ عبر ' + pmn + '».' : sl ? 'عملتك في الضمان. انتظر تحويل المشتري، ولا تحرّر قبل أن ترى المبلغ في ' + pmn + '.' : 'محجوز في الضمان.'];
      case 'paid': return ['clock', b ? 'أبلغنا البائع بتحويلك. سيتأكد من وصول المبلغ في ' + pmn + ' ثم يحرّر USDT، وغالباً خلال دقائق. إن لم يحرّر خلال ساعة يُفتح نزاع تلقائياً ويراجعه المشرف.' : sl ? 'المشتري يقول إنه حوّل ' + amt + '. افتح ' + pmn + ' وتأكد من وصول المبلغ فعلاً ومن اسم المحوِّل، ثم حرّر. إن لم تحرّر أو تفتح نزاعاً خلال ساعة يُفتح نزاع تلقائياً.' : 'المشتري أكّد الدفع.'];
      case 'disputed': return ['scale', (o.dispute_by === 'system' ? 'فُتح النزاع تلقائياً لأن البائع لم يحرّر خلال ساعة من تأكيد الدفع. ' : '') + 'المشرف يراجع المحادثة والإيصالات. USDT محجوزة في الضمان ولن تُحرَّر لأي طرف قبل القرار. أضف أي دليل في المحادثة' + (o.dispute_reason ? '. سبب النزاع: «' + o.dispute_reason + '»' : '') + '.'];
      case 'releasing': return ['hourglass', 'جارٍ إرسال USDT إلى المشتري. يستغرق عادة أقل من دقيقة.'];
      case 'released': return ['check', b ? 'تمت الصفقة بنجاح، وأُرسلت USDT إلى محفظتك. تصل عادة خلال دقائق (حتى 30 دقيقة حسب الشبكة)، وستراها في السجل.' : sl ? 'تمت الصفقة بنجاح. أُرسلت USDT للمشتري.' : 'اكتملت.'];
      case 'refunding': return ['undo', 'جارٍ إعادة USDT إلى البائع.'];
      case 'refunded': return ['undo', sl ? 'أُعيدت USDT إلى محفظتك (بعد خصم رسوم الشبكة).' : 'أُعيدت USDT إلى البائع وأُغلق الطلب.'];
      case 'cancelled': return ['x', 'أُلغي الطلب ولم يُحجز أو يُحوَّل شيء.'];
      default: return ['alert', 'تأخر الإرسال، والمشرف يتابع الطلب. أموالك محفوظة في الضمان.'];
    }
  }
  $('ord-win-back').onclick = function () { state.stack = ['home']; show('p2p'); };
  function tickTimer() {
    var d = state.p2p.deadline; TM.box.hidden = !d;
    if (!d) return;
    var left = Math.max(0, Math.floor((Date.parse(d) - Date.now()) / 1000));
    var hh = Math.floor(left / 3600), mm = Math.floor(left % 3600 / 60), ss = left % 60, p2 = function (x) { return String(x).padStart(2, '0'); };
    TM.val.textContent = (hh ? hh + ':' + p2(mm) : p2(mm)) + ':' + p2(ss);
    TM.box.classList.toggle('late', left < 120);
    var rg = document.getElementById('ord-ring-c'), tot = state.p2p.ringTotal || 0;
    if (rg && tot) { rg.style.strokeDashoffset = (169.65 * (1 - Math.min(1, left * 1000 / tot))).toFixed(2); rg.classList.toggle('late', left < 120); }
  }
  setInterval(function () { if (state.stack[state.stack.length - 1] === 'order') tickTimer(); }, 1000);
  // في شاشة المحادثة: كل ثانيتين نسأل «من يكتب الآن؟» (نفس فحص النسخة الخفيف) ونعرض «… بيكتب»
  setInterval(async function () {
    var cur = state.stack[state.stack.length - 1], o = state.p2p.order, id = state.p2p.orderId, tb = $('oc-typing');
    if (cur !== 'order-chat' || !o || !id || document.hidden || !core.isUnlocked() || state.p2p.role === 'admin') { if (!tb.hidden) tb.hidden = true; return; }
    var tok = state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.inbox_token; if (!tok) return;
    try {
      var ver = await rpc('p2p_order_ver', { p_token: tok, p_order: id }); if (state.p2p.orderId !== id || !ver) return;
      var t = Array.isArray(ver.t) ? ver.t : [], other = state.p2p.role === 'buyer' ? 'seller' : 'buyer';
      var who = t.indexOf('admin') >= 0 ? 'المشرف' : t.indexOf(other) >= 0 ? (((other === 'buyer' ? o.buyer_profile : o.seller_profile) || {}).nickname || (other === 'buyer' ? 'المشتري' : 'البائع')) : '';
      tb.hidden = !who; if (who) $('oc-typing-t').textContent = who + ' بيكتب…';
      var sig = ver.v + ':' + ver.m + ':' + ver.s; if (sig !== state.p2p.orderSig) { state.p2p.orderSig = sig; refreshOrder('order.get'); }
    } catch (e) {}
  }, 2000);
  // تحديث تلقائي للطلب المفتوح كل 6 ثوانٍ
  // شاشة الطلب: كل 6 ثوانٍ نفحص "نسخة" الطلب من قاعدة البيانات (رقمان فقط، بدون Edge Function)،
  // ونجلب الطلب كاملاً من الخادم فقط عندما يتغير شيء (حالة جديدة أو رسالة جديدة).
  // البائع بانتظار الإيداع: نسأل OxaPay عبر الخادم كل 30 ثانية احتياطاً لإشعار الإيداع.
  var orderTick = 0;
  // بعد إجراء (إيداع، حوّلت، تحرير، إلغاء): نحدّث كل 3 ثوانٍ لدقيقتين، فتظهر النتيجة (مثل نجاح الصفقة) فور حدوثها
  var fastTimer = null;
  function fastPoll() {
    state.p2p.fastUntil = Date.now() + 120000; if (fastTimer) return;
    fastTimer = setInterval(function () {
      var cur = state.stack[state.stack.length - 1], o = state.p2p.order;
      if (Date.now() > state.p2p.fastUntil || !o || ['released', 'refunded', 'cancelled'].indexOf(o.status) >= 0 || (cur !== 'order' && cur !== 'order-chat')) { clearInterval(fastTimer); fastTimer = null; return; }
      if (document.hidden || !core.isUnlocked()) return;
      refreshOrder(o.status === 'awaiting_deposit' && state.p2p.role === 'seller' ? 'order.refresh' : 'order.get');
    }, 3000);
  }
  setInterval(async function () {
    var cur = state.stack[state.stack.length - 1];
    if ((cur !== 'order' && cur !== 'order-chat') || !state.p2p.orderId || document.hidden || !core.isUnlocked()) return;
    orderTick++;
    var o = state.p2p.order, id = state.p2p.orderId;
    if (o && o.status === 'awaiting_deposit' && state.p2p.role === 'seller' && orderTick % 5 === 0) return refreshOrder('order.refresh');
    // انتهت مهلة الإيداع: الخادم يلغي الطلب عند أول سؤال، فنسأله
    if (o && o.status === 'awaiting_deposit' && o.deposit_expires_at && Date.now() > Date.parse(o.deposit_expires_at) + 60000 && orderTick % 5 === 0) return refreshOrder('order.get');
    var tok = state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.inbox_token;
    if (!tok || state.p2p.role === 'admin') return refreshOrder('order.get');
    try {
      var ver = await rpc('p2p_order_ver', { p_token: tok, p_order: id });
      if (state.p2p.orderId !== id) return;
      var sig = ver ? ver.v + ':' + ver.m + ':' + ver.s : 'x';
      if (sig !== state.p2p.orderSig) { state.p2p.orderSig = sig; refreshOrder('order.get'); }
    } catch (e) { if (e.message === 'NO_REST' || orderTick % 3 === 0) refreshOrder('order.get'); }
  }, 6000);


  // ===== إيقاف الطوارئ من لوحة الأدمن (settings.pause) =====
  var ADM_PAUSE = { p2p: false, pay: false };
  function admPauseShow() {
    ['p2p', 'pay'].forEach(function (k) { var b = $('adm-pause-' + k); b.setAttribute('aria-checked', ADM_PAUSE[k] ? 'true' : 'false'); });
    var on = ADM_PAUSE.p2p || ADM_PAUSE.pay; $('adm-pause').classList.toggle('on', on);
  }
  // ===== عقد الضمان: حالة الملكية وقبولها من محفظة الإدارة =====
  var ESC_MAX = null;
  function shortAddr(a) { return a ? String(a).slice(0, 6) + '…' + String(a).slice(-4) : '—'; }
  async function admEscLoad() {
    var dl = $('adm-esc-kv'), b = $('adm-esc-accept'); if (!dl) return;
    if (!core.escrowOwnerInfo) { $('adm-esc').hidden = true; return; }
    dl.textContent = ''; b.hidden = true; $('adm-esc-cap').hidden = true;
    try {
      var r = await core.escrowOwnerInfo();
      kv(dl, 'العقد', shortAddr(r.contract));
      kv(dl, 'المالك', shortAddr(r.owner) + (r.iAmOwner ? ' (هذه المحفظة)' : ''));
      if (r.pendingOwner && !/^0x0{40}$/i.test(r.pendingOwner)) kv(dl, 'معروضة الملكية على', shortAddr(r.pendingOwner) + (r.canAccept ? ' (هذه المحفظة)' : ''));
      kv(dl, 'المشرف', shortAddr(r.arbiter) + (r.iAmArbiter ? ' (هذه المحفظة)' : ' ⚠️ ليس هذه المحفظة'));
      kv(dl, 'سقف الصفقة', r.maxDeal + ' USDT');
      kv(dl, 'الحالة', r.paused ? 'موقوف (لا صفقات جديدة)' : 'يعمل');
      b.hidden = !r.canAccept;
      ESC_MAX = r.maxDeal; $('adm-esc-cap').hidden = !(r.iAmOwner && core.escrowSetMaxDeal);
    } catch (e) { kv(dl, 'الحالة', 'تعذّرت القراءة من الشبكة. حاول لاحقاً'); }
  }
  // المُمرِّر: العنوان والرصيد من الخادم، والشحن من محفظة الأدمن بتوقيعه هو (الخادم لا يملك مفتاحها)
  var RELAY = null;
  function bnbOf(wei) { var w = BigInt(wei || '0'); return (Number(w / 1000000000000n) / 1e6).toFixed(5); }
  async function admRelayLoad() {
    var box = $('adm-relay'), dl = $('adm-relay-kv'), st = $('adm-relay-st'); if (!box) return;
    RELAY = null;
    try {
      var r = (await p2p('admin.escrow.relayer')).relayer;
      if (!r) { box.hidden = true; return; }
      RELAY = r; box.hidden = false; dl.textContent = '';
      kv(dl, 'العنوان', r.address, true);
      kv(dl, 'الرصيد', bnbOf(r.bnb_wei) + ' BNB');
      st.textContent = r.low ? 'الرصيد قليل: اشحن' : 'كافي';
      st.style.color = r.low ? 'var(--err)' : 'var(--ac)';
      $('adm-relay-fund').disabled = !(core.evmSend);
    } catch (e) { box.hidden = false; dl.textContent = ''; kv(dl, 'الحالة', 'تعذّرت قراءة الرصيد. حاول لاحقاً'); st.textContent = ''; }
  }
  $('adm-relay-fund').onclick = async function () {
    var b = this; if (!RELAY || !core.evmSend) return;
    var amt = String($('adm-relay-amt').value || '').trim(), n = Number(amt);
    if (!(n > 0) || n > 0.05) { toast('اكتب كمية بين 0 و 0.05 BNB', true); return; }
    if (!(await askConfirm('ترسل ' + amt + ' BNB من محفظتك هذه على BNB Chain إلى المُمرِّر:\n' + RELAY.address + '\n\nرسوم الشبكة عليك (أقل من سنت). التحويل ما بيترجع.', false, 'اشحن', 'رجوع'))) return;
    var to = RELAY.address;
    authorize('شحن المُمرِّر ' + amt + ' BNB', async function () {
      busyBtn(b, true, 'جارٍ الإرسال…');
      try { await core.evmSend('bsc', 'BNB', to, amt); toast('أُرسل ' + amt + ' BNB للمُمرِّر'); }
      catch (e) { toast(WalletCore.errorText(e), true); }
      busyBtn(b, false); setTimeout(admRelayLoad, 4000);
    });
  };
  // تغيير سقف الصفقة: للمالك فقط، يوقّعه من محفظته (الخادم لا يملك المفتاح)
  $('adm-esc-cap-go').onclick = async function () {
    var b = this; if (!core.escrowSetMaxDeal) return;
    var amt = String($('adm-esc-cap-amt').value || '').trim(), n = Number(amt);
    if (!/^\d+(\.\d{1,6})?$/.test(amt) || !(n >= 1) || n > 100000) { toast('اكتب سقفاً بين 1 و 100000 USDT', true); return; }
    if (ESC_MAX != null && n === Number(ESC_MAX)) { toast('السقف الحالي ' + amt + ' USDT أصلاً'); return; }
    if (!(await askConfirm('تغيّر سقف الصفقة في عقد الضمان من ' + (ESC_MAX != null ? ESC_MAX : '—') + ' إلى ' + amt + ' USDT (يشمل الكمية + العمولة).\n\nمعاملة من محفظتك هذه على BNB Chain، رسومها BNB أقل من سنت. الصفقات المفتوحة ما بتتأثر.', false, 'غيّر السقف', 'رجوع'))) return;
    authorize('تغيير سقف الصفقة إلى ' + amt + ' USDT', async function () {
      busyBtn(b, true, 'جارٍ التغيير…');
      try { var r = await core.escrowSetMaxDeal(amt); toast('صار السقف ' + r.maxDeal + ' USDT. التطبيق بيعتمده خلال 10 دقائق'); $('adm-esc-cap-amt').value = ''; if (r && r.url) console.log('setMaxDeal', r.url); }
      catch (e) { toast(e && e.message === 'NOT_OWNER' ? 'هذه المحفظة ليست مالكة العقد' : WalletCore.errorText(e), true); }
      busyBtn(b, false); setTimeout(admEscLoad, 4000);
    });
  };
  $('adm-esc-accept').onclick = function () {
    var b = this;
    authorize('قبول ملكية عقد الضمان', async function () {
      busyBtn(b, true, 'جارٍ القبول…');
      try { var r = await core.escrowAcceptOwnership(); toast('صارت هذه المحفظة مالكة العقد'); if (r && r.url) console.log('acceptOwnership', r.url); }
      catch (e) { toast(WalletCore.errorText(e), true); }
      busyBtn(b, false); admEscLoad();
    });
  };
  async function admPauseLoad() {
    try { var r = await p2p('admin.pause.get'); ADM_PAUSE = { p2p: !!r.p2p, pay: !!r.pay }; admPauseShow(); } catch (e) {}
    if (state.p2p.loadCfgForm) state.p2p.loadCfgForm();
    admEscLoad(); admRelayLoad();
  }
  ['p2p', 'pay'].forEach(function (k) {
    $('adm-pause-' + k).onclick = async function () {
      var want = !ADM_PAUSE[k], name = k === 'p2p' ? 'سوق P2P' : 'بوابة الدفع';
      // التشغيل خطوة خطرة: تأكيد صريح. الإعادة بلا سؤال
      if (want && !(await askConfirm('إيقاف ' + name + ' الآن؟ لن تُقبل ' + (k === 'p2p' ? 'طلبات أو إعلانات' : 'فواتير') + ' جديدة حتى تعيد تشغيله. القائم يكمل عادياً.', false, 'إيقاف', 'رجوع'))) return;
      var nv = { p2p: ADM_PAUSE.p2p, pay: ADM_PAUSE.pay }; nv[k] = want;
      try { var r = await p2p('admin.pause.set', nv); ADM_PAUSE = { p2p: !!r.p2p, pay: !!r.pay }; admPauseShow(); toast(want ? 'أُوقف ' + name : 'أُعيد تشغيل ' + name); }
      catch (e) { toast(p2pErr(e), true); }
    };
  });
