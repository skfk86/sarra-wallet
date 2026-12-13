  // ===== كلمات الاسترجاع =====
  function fillWords(ol, m, revealed) {
    ol.textContent = '';
    m.split(' ').forEach(function (w, i) {
      var li = document.createElement('li');
      var n = document.createElement('span'); n.textContent = i + 1;
      var t = document.createElement('span'); t.className = 'mono';
      t.textContent = revealed ? w : '••••••';
      if (!revealed) t.style.color = 'var(--dot)';
      li.appendChild(n); li.appendChild(t); ol.appendChild(li);
    });
  }
  // الكلمات لا تُكتب في الشاشة إطلاقاً قبل الضغط على "إظهار"
  function renderWords(m, revealed) {
    fillWords($('words'), m, revealed);
    $('reveal').hidden = !!revealed; $('words-hide').hidden = !revealed;
    if (!revealed) { $('agree').checked = false; $('backup-next').disabled = true; }
  }
  $('reveal').onclick = function () { renderWords(state.mnemonic, true); };
  $('words-hide').onclick = function () { var c = $('agree').checked; renderWords(state.mnemonic, false); $('agree').checked = c; $('backup-next').disabled = !c; };
  $('agree').onchange = function () { $('backup-next').disabled = !this.checked; };
  // اختبار 3 كلمات قبل المتابعة: مربع التأشير وحده لا يضمن أن المستخدم كتب الكلمات فعلاً
  function rnd(n) { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
  function quizClose() { $('quiz-sheet').classList.remove('show'); $('quiz').textContent = ''; }
  function quizOpen() {
    var ws = state.mnemonic.split(' '), pos = [], box = $('quiz');
    while (pos.length < 3) { var k = rnd(ws.length); if (pos.indexOf(k) < 0) pos.push(k); }
    pos.sort(function (a, b) { return a - b; });
    box.textContent = ''; $('quiz-err').hidden = true; $('quiz-ok').disabled = true;
    pos.forEach(function (i) {
      var opts = [ws[i]], others = ws.filter(function (w) { return w !== ws[i]; });
      while (opts.length < 4 && others.length) { var o = others.splice(rnd(others.length), 1)[0]; if (opts.indexOf(o) < 0) opts.push(o); }
      for (var j = opts.length - 1; j > 0; j--) { var r = rnd(j + 1), t = opts[j]; opts[j] = opts[r]; opts[r] = t; }
      var row = document.createElement('div'); row.dataset.q = i; row.style.margin = '12px 0';
      var lb = document.createElement('b'); lb.textContent = 'الكلمة رقم ' + (i + 1); lb.style.cssText = 'display:block;font-size:14px;margin-bottom:6px';
      var ch = document.createElement('div'); ch.className = 'chips'; ch.style.flexWrap = 'wrap'; ch.dir = 'ltr';
      opts.forEach(function (w) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'chip mono'; b.textContent = w;
        b.onclick = function () {
          ch.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === b); });
          $('quiz-ok').disabled = box.querySelectorAll('.chip.on').length < 3; $('quiz-err').hidden = true;
        };
        ch.appendChild(b);
      });
      row.appendChild(lb); row.appendChild(ch); box.appendChild(row);
    });
    $('quiz-sheet').classList.add('show');
  }
  $('backup-next').onclick = quizOpen;
  $('quiz-back').onclick = quizClose;
  $('quiz-ok').onclick = function () {
    var ws = state.mnemonic.split(' '), ok = true;
    $('quiz').querySelectorAll('[data-q]').forEach(function (row) { var on = row.querySelector('.chip.on'); if (!on || on.textContent !== ws[+row.dataset.q]) ok = false; });
    if (!ok) { var e = $('quiz-err'); e.textContent = 'إجابة غير صحيحة. ارجع للكلمات وتأكد أنك كتبتها كلها بالترتيب.'; e.hidden = false; return; }
    quizClose(); openPin('create');
  };

  // معاينة الكلمات أثناء الكتابة: العدد، وتمييز الكلمات غير الموجودة في قائمة BIP39
  function mnWords() { return String($('mn-in').value).toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean); }
  function mnKnown(w) { try { var l = window.ethers && ethers.wordlists && ethers.wordlists.en; return !l || l.getWordIndex(w) >= 0; } catch (e) { return true; } }
  function mnPreview() {
    var ws = mnWords(), n = ws.length, goal = n > 12 ? 24 : 12, bad = 0, ol = $('mn-chips');
    ol.textContent = '';
    ws.slice(0, 24).forEach(function (w, i) {
      var li = document.createElement('li'), ok = mnKnown(w); if (!ok) { li.className = 'bad'; bad++; }
      var a = document.createElement('span'); a.textContent = i + 1;
      var b = document.createElement('span'); b.className = 'mono'; b.textContent = w;
      li.appendChild(a); li.appendChild(b); ol.appendChild(li);
    });
    ol.hidden = !n; $('mn-clear').hidden = !n; $('import-err').hidden = true;
    var c = $('mn-count');
    c.textContent = bad ? (bad === 1 ? 'كلمة واحدة غير معروفة' : bad + ' كلمات غير معروفة') : n + ' / ' + goal;
    c.className = 'sd-count' + (bad || n > 24 ? ' bad' : (n === 12 || n === 24) ? ' ok' : '');
  }
  $('mn-in').addEventListener('input', mnPreview);
  $('mn-clear').onclick = function () { $('mn-in').value = ''; mnPreview(); $('mn-in').focus(); };
  $('mn-paste').onclick = async function () {
    // داخل التطبيق: الحافظة الأصلية لأندرويد (navigator.clipboard لا يعمل في WebView)
    try { var t = P.Clipboard ? (await P.Clipboard.read()).value : await navigator.clipboard.readText(); if (t) { $('mn-in').value = String(t).trim(); mnPreview(); } else toast('الحافظة فارغة', true); }
    catch (e) { toast('اضغط مطوّلاً في الخانة واختر «لصق»', true); }
  };
  // الكلمات لا تبقى في حافظة الهاتف بعد استخدامها (لوحات المفاتيح ومزامنة الحافظة قد تقرأها)
  function wipeClipboard() { try { var r = P.Clipboard ? P.Clipboard.write({ string: ' ' }) : navigator.clipboard ? navigator.clipboard.writeText(' ') : null; if (r && r.catch) r.catch(function () {}); } catch (e) {} }
  $('import-next').onclick = function () {
    var m = $('mn-in').value;
    if (!core.validateMnemonic(m)) {
      var n = mnWords().length;
      $('import-err').textContent = (n !== 12 && n !== 24) ? 'عدد الكلمات ' + n + '. يجب أن تكون 12 أو 24 كلمة.' : $('mn-chips').querySelector('.bad') ? 'صحّح الكلمات المعلّمة بالأحمر، فهي ليست من كلمات الاسترجاع.' : 'كلمة منها أو ترتيبها غير صحيح. راجعها كلمة كلمة كما كتبتها على الورقة.';
      $('import-err').hidden = false;
      return;
    }
    state.mnemonic = m;
    $('mn-in').value = ''; mnPreview(); wipeClipboard();
    openPin('create');
  };

  // ===== رمز القفل =====
  // الأوضاع: create → confirm (محفظة جديدة) | unlock | verify (تأكيد قبل عملية حساسة) | newpin → newconfirm (تغيير الرمز)
  var PIN_TEXT = {
    create: ['أنشئ رمز القفل', '6 أرقام لفتح التطبيق وتأكيد كل عملية'],
    confirm: ['أعد إدخال الرمز', 'للتأكيد'],
    unlock: ['أدخل رمز القفل', 'لفتح محفظتك'],
    verify: ['أدخل رمز القفل', 'للمتابعة'],
    newpin: ['الرمز الجديد', 'اختر 6 أرقام جديدة'],
    newconfirm: ['أعد إدخال الرمز الجديد', 'للتأكيد']
  };
  function setPinMode(mode) {
    state.pinMode = mode; state.pin = ''; state.pinBusy = false;
    $('forgot-pin').hidden = mode !== 'unlock';
    $('pin-title').textContent = PIN_TEXT[mode][0];
    $('pin-sub').textContent = PIN_TEXT[mode][1];
    var bk = $('bio-key');
    if (bk) bk.style.visibility = (bioEnabled() && (mode === 'unlock' || mode === 'verify')) ? 'visible' : 'hidden';
    renderDots();
  }

  // ===== البصمة =====
  // رمز PIN يُحفظ في Android Keystore خلف البصمة، ولا يُقرأ إلا بعد التحقق منها
  var BIO_SERVER = 'com.sarra.wallet';
  var Bio = P.NativeBiometric;
  function bioEnabled() { try { return !!Bio && localStorage.getItem('sarra.bio') === '1'; } catch (e) { return false; } }
  function setBioFlag(v) { try { localStorage.setItem('sarra.bio', v ? '1' : '0'); } catch (e) {} }
  async function bioAvailable() {
    if (!Bio) return false;
    try { var r = await Bio.isAvailable(); return !!r.isAvailable; } catch (e) { return false; }
  }
  // الرمز يُشفَّر بمفتاح Keystore لا يعمل إلا ببصمة حيّة (BIOMETRY_CURRENT_SET): إضافة بصمة جديدة للهاتف تُبطله.
  // الأجهزة التي يرفض عتادها ذلك تعود للطريقة القديمة (Keystore بلا ربط + تحقق بالبصمة قبل القراءة)
  function bioSecure() { try { return localStorage.getItem('sarra.bio.sec') === '1'; } catch (e) { return false; } }
  function setBioSecure(v) { try { localStorage.setItem('sarra.bio.sec', v ? '1' : '0'); } catch (e) {} }
  async function bioReadPin(title) {
    if (bioSecure()) {
      try { var s = await Bio.getSecureCredentials({ server: BIO_SERVER, title: title, reason: title, negativeButtonText: 'استخدم الرمز' }); return s.password; }
      catch (e) {
        // أُضيفت بصمة جديدة للهاتف أو حُذف المفتاح: يبطل الحفظ، فنوقف البصمة ويفتح المستخدم بالرمز ثم يفعّلها من جديد
        if (/invalidat|not found|no protected|permanently/i.test(String((e && (e.message || e.code)) || ''))) { await bioDisable(); toast('تغيّرت بصمات الهاتف، فأُوقفت البصمة. افتح بالرمز وفعّلها من الأمان', true); }
        throw e;
      }
    }
    await Bio.verifyIdentity({ reason: title, title: title, subtitle: 'صُرّة', negativeButtonText: 'استخدم الرمز' });
    var c = await Bio.getCredentials({ server: BIO_SERVER });
    bioUpgrade(c.password);
    return c.password;
  }
  // ترقية من حفظوا الرمز بالطريقة القديمة: مرة واحدة، وإن فشلت تبقى القديمة تعمل
  function bioUpgrade(pin) {
    if (state.bioUpg) return; state.bioUpg = 1;
    setTimeout(function () { bioStoreSecure(pin).catch(function () {}); }, 1500);
  }
  async function bioStoreSecure(pin) {
    await Bio.setCredentials({ username: 'pin', password: pin, server: BIO_SERVER, accessControl: 1, title: 'حماية رمز القفل بالبصمة', negativeButtonText: 'إلغاء' });
    setBioSecure(true);
  }
  function bioVerify(title) {
    return bioReadPin(title).then(async function (pin) {
      // إن أُقفلت المحفظة في الخلفية نعيد فتحها بالرمز المحفوظ بالبصمة
      if (!core.isUnlocked()) await core.unlock(pin);
    });
  }
  async function bioForPin() {
    if (!bioEnabled()) return;
    try {
      var pin = await bioReadPin(state.pinMode === 'unlock' ? 'فتح المحفظة' : 'تأكيد هويتك');
      if (pin && !state.pinBusy) { state.pinBusy = true; state.pin = pin; renderDots(); pinComplete(); }
    } catch (e) { /* أُلغيت البصمة: يكمل المستخدم بالرمز */ }
  }
  async function bioSavePin(pin) {
    try { await bioStoreSecure(pin); return; } catch (e) { if (e && /cancel/i.test(String(e.message || e.code || ''))) throw e; }
    setBioSecure(false);
    await Bio.verifyIdentity({ reason: 'تفعيل البصمة', title: 'تفعيل البصمة', subtitle: 'صُرّة', negativeButtonText: 'إلغاء' });
    await Bio.setCredentials({ username: 'pin', password: pin, server: BIO_SERVER });
  }
  async function bioDisable() {
    try { if (Bio) await Bio.deleteCredentials({ server: BIO_SERVER }); } catch (e) {}
    setBioFlag(false); setBioSecure(false);
  }

  function openPin(mode, cb) {
    state.firstPin = ''; state.pinCb = cb || null;
    $('pin-err').textContent = '';
    $('pin-top').style.visibility = mode === 'unlock' ? 'hidden' : 'visible';
    setPinMode(mode);
    if (mode === 'unlock') resetTo('pin'); else show('pin');
    if (mode === 'unlock' && bioEnabled()) setTimeout(bioForPin, 350);
  }
  function renderDots() {
    var d = $('dots'); d.textContent = '';
    for (var i = 0; i < 6; i++) { var s = document.createElement('span'); s.className = 'dot' + (i < state.pin.length ? ' on' : ''); d.appendChild(s); }
    d.setAttribute('aria-label', state.pin.length + ' من 6 أرقام');
  }
  (function buildKeypad() {
    var kp = $('keypad');
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      if (k === '') {
        b.className = 'key fn'; b.id = 'bio-key'; b.setAttribute('aria-label', 'الدخول بالبصمة');
        b.style.visibility = 'hidden';
        b.innerHTML = '<svg class="i" style="width:28px;height:28px" viewBox="0 0 24 24"><path d="M2 12C2 6.5 6.5 2 12 2a10 10 0 0 1 8 4"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M9 6.8a6 6 0 0 1 9 5.2c0 .47 0 1.17-.02 2"/></svg>';
        b.onclick = function () { bioForPin(); };
      }
      else if (k === 'del') {
        b.className = 'key fn'; b.setAttribute('aria-label', 'حذف');
        b.innerHTML = '<svg class="i" style="width:24px;height:24px" viewBox="0 0 24 24"><path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z"/><path d="m12 9 6 6"/><path d="m18 9-6 6"/></svg>';
        b.onclick = function () { if (state.pinBusy) return; state.pin = state.pin.slice(0, -1); renderDots(); };
      } else {
        b.className = 'key'; b.textContent = k;
        b.onclick = function () {
          if (state.pinBusy || state.pin.length >= 6) return;
          state.pin += k; renderDots();
          if (state.pin.length === 6) { state.pinBusy = true; setTimeout(pinComplete, 120); }
        };
      }
      kp.appendChild(b);
    });
  })();
  async function lockMsg(e) {
    if (e && e.message === 'LOCKED_OUT') {
      var ms = await core.lockoutRemaining();
      return 'محاولات كثيرة خاطئة. حاول بعد ' + Math.max(1, Math.ceil(ms / 60000)) + ' دقيقة';
    }
    return WalletCore.errorText(e);
  }
  function pinError(msg) {
    state.pinBusy = false;
    $('pin-err').textContent = msg;
    var d = $('dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake');
    state.pin = ''; renderDots();
  }
  async function pinComplete() {
    var pin = state.pin, mode = state.pinMode;
    $('pin-err').textContent = '';

    if (mode === 'create' || mode === 'newpin') {
      state.firstPin = pin;
      return setPinMode(mode === 'create' ? 'confirm' : 'newconfirm');
    }
    if (mode === 'confirm' || mode === 'newconfirm') {
      if (pin !== state.firstPin) { setPinMode(mode === 'confirm' ? 'create' : 'newpin'); return pinError('الرمزان غير متطابقين، حاول مجدداً'); }
      $('pin-sub').textContent = 'جارٍ التأمين…';
      try {
        if (mode === 'confirm') {
          await core.saveWallet(state.mnemonic, pin);
          state.mnemonic = null; state.firstPin = '';
          resetTo('home');
          if (state.pinRecover) { state.pinRecover = false; toast('تم تعيين رمز جديد'); } else showIntro();
        } else {
          await core.changePin(state.oldPin, pin);
          if (bioEnabled()) { try { await bioSavePin(pin); } catch (e) { await bioDisable(); } }
          state.oldPin = null; state.firstPin = '';
          resetTo('security');
          toast('تم تغيير رمز القفل');
        }
      } catch (e) { setPinMode(mode === 'confirm' ? 'create' : 'newpin'); pinError(await lockMsg(e)); }
      return;
    }
    if (mode === 'verify') {
      $('pin-sub').textContent = 'جارٍ التحقق…';
      try {
        if (core.isUnlocked()) await core.verifyPin(pin); else await core.unlock(pin); // يعيد فتح المحفظة إن أُقفلت
        var cb = state.pinCb; state.pinCb = null;
        if (cb) cb(pin);
      } catch (e) { setPinMode('verify'); pinError(await lockMsg(e)); }
      return;
    }
    // unlock
    $('pin-sub').textContent = 'جارٍ التحقق…';
    try {
      await core.unlock(pin);
      // بعد القفل التلقائي نعيدك لنفس الشاشة التي كنت فيها بدل الرئيسية
      var rs = state.resume; state.resume = null;
      if (rs && rs.length && rs[rs.length - 1] !== 'pin') { state.stack = rs.slice(0, -1); show(rs[rs.length - 1]); } else resetTo('home');
    }
    catch (e) { setPinMode('unlock'); pinError(await lockMsg(e)); }
  }

