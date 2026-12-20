  // ===== الجديد في صُرّة: يظهر مرة واحدة لمن حدّث التطبيق (لا يظهر لمحفظة جديدة) =====
  // id يتغيّر مع كل دفعة تحديثات نريد عرضها؛ المستخدم يراها مرة ثم تُحفظ في sarra.wn.
  // المستخدم الجديد (أنشأ محفظته الآن ولم يغلق «قبل أن تبدأ») نسجّل له الـ id بصمت، فلا يرى رسالة تحديث لم يعشه.
  var WHATS_NEW = {
    id: 'p2p-2026-12',
    title: 'الجديد في صُرّة',
    items: [
      { ic: 'p2p', t: 'سوق P2P', d: 'اشترِ وبِع USDT بالجنيه مع مستخدمين موثّقين. المبلغ محجوز في الضمان حتى يكتمل التحويل.' },
      { ic: 'pay', t: 'برافو جنب بنكك', d: 'احفظ حساباتك مرة واحدة، واختر الطرق التي تقبلها في كل إعلان، وفلتر السوق بطريقتك.' },
      { ic: 'spark', t: 'سوق أوضح وأسرع', d: 'إعلانات أكثر في الشاشة، والسعر وطريقة الدفع جنب بعض، وخطوات الطلب أوضح.' }
    ]
  };
  var WN_ICONS = {
    p2p: '<path d="M16 3h5v5"/><path d="M21 3l-7 7"/><path d="M8 21H3v-5"/><path d="M3 21l7-7"/>',
    pay: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/><path d="M6 15h4"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><path d="m6 6 2 2M16 16l2 2M6 18l2-2M16 8l2-2"/>'
  };
  function wnGet() { try { return localStorage.getItem('sarra.wn'); } catch (e) { return null; } }
  function wnSet() { try { localStorage.setItem('sarra.wn', WHATS_NEW.id); } catch (e) {} }
  function whatsNewCheck() {
    if (whatsNewCheck.done || !WHATS_NEW.items.length) return;
    setTimeout(function () {
      if (whatsNewCheck.done || !$('s-home').classList.contains('active')) return;
      var introSeen = false; try { introSeen = localStorage.getItem('sarra.intro') === '1'; } catch (e) {}
      if (!introSeen || $('intro-sheet').classList.contains('show')) { whatsNewCheck.done = 1; if (!wnGet()) wnSet(); return; } // محفظة جديدة
      if (wnGet() === WHATS_NEW.id) { whatsNewCheck.done = 1; return; }
      if (document.querySelector('.sheet-bg.show, .celebrate.show')) return; // نافذة أخرى مفتوحة: نحاول عند العودة للرئيسية
      whatsNewCheck.done = 1; openWhatsNew();
    }, 900);
  }
  function openWhatsNew() {
    $('wn-title').textContent = WHATS_NEW.title;
    var list = $('wn-list'); list.textContent = '';
    WHATS_NEW.items.forEach(function (x, i) {
      var r = el('div'); r.className = 'wn-item'; r.style.setProperty('--i', i);
      var ic = el('span'); ic.className = 'wn-ic wn-' + x.ic; ic.setAttribute('aria-hidden', 'true');
      ic.innerHTML = '<svg class="i" viewBox="0 0 24 24">' + WN_ICONS[x.ic] + '</svg>';
      var tx = el('div'); tx.className = 'wn-tx'; tx.appendChild(el('b', null, x.t)); tx.appendChild(el('span', null, x.d));
      r.appendChild(ic); r.appendChild(tx); list.appendChild(r);
    });
    $('wn-sheet').classList.add('show');
    setTimeout(function () { $('wn-go').focus({ preventScroll: true }); }, 50);
  }
  function closeWhatsNew() { wnSet(); $('wn-sheet').classList.remove('show'); }
  $('wn-ok').onclick = closeWhatsNew;
  $('wn-go').onclick = function () { closeWhatsNew(); var t = document.querySelector('.tab[data-tab=p2p]'); if (t) t.click(); };
  $('wn-sheet').onclick = function (e) { if (e.target === this) closeWhatsNew(); };
