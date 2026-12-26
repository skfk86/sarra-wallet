  // ===== سوق P2P =====
  // كل طلب يُوقَّع بمفتاح المحفظة على الجهاز؛ الخادم يتحقق من التوقيع ولا يرى المفتاح أبداً
  var P2P_URL = CFG.p2pUrl || '';
  var P2P_ERRORS = {
    BAD_AMOUNT: 'المبلغ غير صحيح', BAD_MESSAGE: 'طلب غير صالح. حدّث التطبيق', BAD_NONCE: 'طلب غير صالح. حاول مرة أخرى', BAD_WINDOW: 'اختر مهلة الدفع', MAX_TOO_HIGH: 'المبلغ أكبر من الحد الأقصى للصفقة الواحدة', RESTRICTED: 'حسابك مقيّد مؤقتاً، لا يمكنك فتح صفقات أو إعلانات الآن', REASON_REQUIRED: 'اكتب السبب', BAD_FEE: 'العمولة بين 0% و2%', BAD_MIN: 'الحد الأدنى بين 1 و1000 USDT',
    LOCKED: 'أُقفلت المحفظة. اضغط مرة أخرى وأدخل رمزك', DB_ERROR: 'خطأ مؤقت في الخادم. حاول بعد قليل', SERVER_ERROR: 'خطأ مؤقت في الخادم. حاول بعد قليل', SERVER: 'تعذّر الاتصال بالخادم. حاول بعد قليل',
    FEE_TOO_HIGH: 'المبلغ صغير جداً مقارنة بالرسوم', NETWORK: 'لا يوجد اتصال بالإنترنت أو الخادم لا يرد', UNAUTHORIZED: 'تعذّر التحقق من المحفظة. أعد فتح التطبيق',
    UNKNOWN_ACTION: 'هذه الميزة تحتاج تحديث التطبيق', OPEN_ORDERS: 'لديك صفقات مفتوحة. أكملها أولاً', CANCELLED: 'أُلغيت العملية', REPLAY: 'أُرسل الطلب مرتين. حاول مرة أخرى',
    BAD_RECEIPT_TYPE: 'الملف ليس صورة صالحة. ارفع لقطة شاشة من تطبيق بنكك', RECEIPT_TOO_SMALL: 'الصورة صغيرة أو غير واضحة. ارفع لقطة شاشة كاملة', RECEIPT_TOO_LARGE: 'الصورة كبيرة جداً', PAYLOAD_TOO_LARGE: 'الصورة كبيرة جداً. صغّرها أو ارفع لقطة شاشة', MAX_RECEIPTS: 'وصلت للحد الأقصى: 3 إيصالات للصفقة',
    NO_PROFILE: 'اختر اسمك في السوق أولاً', BANNED: 'هذا الحساب موقوف في السوق', MARKET_PAUSED: 'سوق P2P متوقف مؤقتاً للصيانة. صفقاتك القائمة تكمل عادياً، ويمكنك الإفراج والإلغاء والمحادثة.',
    OFFER_UNAVAILABLE: 'الإعلان لم يعد متاحاً', NETWORK_NOT_SUPPORTED: 'تداول P2P متاح على شبكة BNB Smart Chain فقط', OWN_OFFER: 'لا يمكنك الشراء من إعلانك',
    BUYER_CANCEL_LIMIT: 'ألغيت طلبات كثيرة بعد إيداع البائع، فتوقف فتح طلبات شراء جديدة مؤقتاً (إلغاءان في اليوم أو 4 في الأسبوع)', AMOUNT_UNAVAILABLE: 'الكمية خارج حدود الإعلان أو غير متوفرة', DEPOSIT_ARRIVED: 'وصل إيداع البائع، فلا يمكن إلغاء الطلب الآن. حدّث الطلب لترى خطوتك التالية', DEPOSIT_PENDING: 'إيداع البائع في الطريق وينتظر تأكيد الشبكة. انتظر دقائق ثم حدّث الطلب', DEPOSIT_CHECK_FAILED: 'تعذّر التأكد من حالة الإيداع الآن. حاول الإلغاء بعد قليل', ALREADY_WAITING: 'لديك طلب على هذا الإعلان بانتظار إيداع البائع. انتظره أو ألغه أولاً', TOO_MANY_OPEN: 'لديك 3 طلبات مفتوحة أو عليها نزاع. أكملها أولاً', OFFER_BUSY: 'هذا الإعلان عليه طلبات بانتظار إيداع البائع. حاول بعد دقائق أو اختر إعلاناً آخر',
    ESCROW_UNAVAILABLE: 'خدمة الضمان غير متاحة الآن. حاول لاحقاً', INVALID_STATE: 'حالة الطلب تغيّرت. حدّث الصفحة', NO_DEPOSIT: 'لا يوجد إيداع مؤكد لهذا الطلب', PAYOUT_UNKNOWN_CONFIRM: 'المحاولة السابقة مجهولة النتيجة: راجع سجل Payouts في OxaPay أولاً، ثم أكّد أنه لا توجد دفعة', PAYOUT_CONFIRM_REQUIRED: 'أكّد أولاً أنك رأيت الدفعة في OxaPay', STILL_PROCESSING: 'الدفع ما زال جارياً (أقل من 10 دقائق). انتظر ثم راجع OxaPay',
    PAY_WINDOW_OPEN: 'لا يمكن الإلغاء قبل انتهاء مهلة الدفع', NOT_ALLOWED: 'غير مسموح', NOT_FOUND: 'الطلب غير موجود',
    BAD_REPLY: 'الرسالة التي ترد عليها غير موجودة في هذه المحادثة', 
    PROMO_TAKEN: 'الحساب أخذ مكاناً في العرض من قبل، أو رقم هاتفه الموثّق مستخدم في مكان آخر', OFFER_ADMIN_STOPPED: 'هذا الإعلان أوقفته الإدارة، فلا يمكن تشغيله', OFFER_SOLD_OUT: 'الكمية الباقية أقل من أقل صفقة. أنشئ إعلاناً جديداً', 
    BAD_IMAGE: 'تعذّر قراءة الصورة. اختر صورة تانية', IMAGE_TOO_LARGE: 'الصورة كبيرة حتى بعد الضغط. اختر صورة أصغر', MAX_CHAT_IMAGES: 'وصلت الحد: 20 صورة في هذه الصفقة', 
    EXPIRED_REQUEST: 'وقت هاتفك غير مضبوط. فعّل الوقت التلقائي من الإعدادات', BAD_SIGNATURE: 'تعذّر التحقق من المحفظة', ESCROW_SIG_INVALID: 'التوقيع لا يطابق هذه الصفقة. حدّث الطلب وحاول مرة أخرى', ESCROW_MISMATCH: 'الصفقة في العقد لا تطابق الطلب. تواصل مع الدعم', ESCROW_NOT_FUNDED: 'لم يصل الإيداع إلى العقد بعد', ESCROW_NOT_DISPUTED: 'لم يعلن المشتري الدفع في العقد، فلا حكم فيها. انتظر انتهاء مهلة الدفع لإرجاعها', BUYER_MARKED_PAID: 'أعلن المشتري أنه دفع. لا يُعاد المبلغ إلا بتحريرك أو بحكم المشرف', RESOLVE_TOO_EARLY: 'لا يُسمح بالحكم قبل مرور 24 ساعة على إعلان الدفع، حتى يرى الطرفان النزاع', NOT_ARBITER: 'هذه المحفظة ليست محفظة المشرف المسجّلة في العقد', CHAIN_BUSY: 'تعذّر التسجيل على الشبكة الآن. حاول بعد دقيقة', CHAIN_PAID_SAVED: 'توقيعك محفوظ. الشبكة ما ردّت الآن، وبنسجّل «حوّلت» في العقد تلقائياً خلال دقائق، وما في داعي تضغط تاني', ESCROW_SETTLED: 'الصفقة اكتملت في العقد أصلاً. حدّث الطلب',
    MIN_TOO_LOW: 'أقل صفقة 10 USDT', MAX_LT_MIN: 'أكبر صفقة يجب أن تكون أكبر من الأقل', AMOUNT_LT_MIN: 'الكمية المعروضة أقل من أقل صفقة',
    BAD_BANKAK_ACCOUNT: 'رقم حساب بنكك غير صحيح (أرقام فقط)', BAD_BANKAK_NAME: 'اكتب اسم صاحب الحساب',
    BAD_PRICE_SDG: 'اكتب السعر', BAD_MIN_USDT: 'اكتب أقل صفقة', BAD_MAX_USDT: 'اكتب أكبر صفقة', BAD_AMOUNT_USDT: 'اكتب الكمية',
    BAD_NICKNAME: 'الاسم من 2 إلى 24 حرفاً (حروف وأرقام فقط)', RESERVED_NICKNAME: 'هذا الاسم يشبه اسم الإدارة أو الدعم، اختر اسماً آخر', MESSAGE_TOO_LONG: 'الرسالة أطول من 1000 حرف', EMPTY_MESSAGE: 'اكتب رسالة', ORDER_CLOSED: 'الطلب مغلق',
    RATE_NOT_SET: 'لم يُحدَّد سعر الصرف بعد. حاول لاحقاً', PRICE_OUT_OF_RANGE: 'السعر خارج النطاق المسموح',
    DUP_OFFER: 'لديك إعلان نشط من نفس النوع. عدّله أو أوقفه بدل إنشاء إعلان آخر', MAX_OFFERS: 'لديك 3 إعلانات نشطة. أوقف واحداً أولاً', BAD_RATE: 'سعر الصرف غير صحيح', BAD_BAND: 'اختر الهامش',
    BAD_ADDRESS: 'عنوان المحفظة غير صحيح',
    BAD_PAY_METHOD: 'طريقة الدفع غير صالحة', BAD_PAY_ACCOUNT: 'رقم الحساب أو المحفظة غير صحيح (6 إلى 20 رقماً)', NO_PAY_METHOD: 'اختر طريقة دفع واحدة على الأقل',
    PAY_METHOD_OFF: 'طريقة الدفع دي متوقفة حالياً. اختر طريقة تانية', PAY_METHOD_NOT_SAVED: 'أضف رقم حسابك في طريقة الدفع دي أولاً', PAY_METHOD_UNAVAILABLE: 'الإعلان ما بيقبل طريقة الدفع دي. اختر طريقة تانية', METHOD_IN_USE: 'الطريقة دي مستخدمة في إعلان بيع نشط. شيلها من الإعلان أو أوقفه أولاً',
    ID_NOT_FOUND: 'لا يوجد مستخدم صُرّة بهذا المعرّف. تأكد من الأرقام الثمانية', BAD_ID: 'المعرّف 8 أرقام',
    RATE_LIMITED_ID_LOOKUP: 'محاولات بحث كثيرة اليوم، حاول غداً',
    PHONE_NOT_FOUND: 'الإرسال برقم الهاتف لم يعد متاحاً. استخدم معرّف صُرّة', PHONE_TAKEN: 'هذا الرقم مرتبط بمحفظة أخرى',
    RATE_LIMITED_PHONE_LOOKUP: 'بحثت عن أرقام كثيرة اليوم. حاول غداً أو استخدم عنوان المحفظة', SELF_SEND: 'لا يمكنك الإرسال إلى نفسك',
    VERIFY_REQUIRED: 'وثّق حسابك أولاً. الشراء والبيع ونشر الإعلانات تحتاج حساباً موثّقاً', NEW_ACCOUNT_LIMIT: 'حسابك جديد: أقصى صفقة 20 USDT حتى تكمل 3 صفقات', OWNER_NEW_LIMIT: 'المشتري صاحب هذا الإعلان جديد: أقصى صفقة معه 20 USDT', NEW_ACCOUNT_MAX: 'حسابك جديد: أقصى حد لإعلان الشراء 20 USDT حتى تكمل 3 صفقات', CANNOT_RATE: 'التقييم متاح بعد اكتمال الصفقة ولمدة 14 يوماً', ALREADY_RATED: 'قيّمت هذه الصفقة من قبل', RATING_UNAVAILABLE: 'التقييم غير متاح الآن. حاول لاحقاً', VERIFY_PENDING: 'طلب توثيقك قيد المراجعة', ALREADY_VERIFIED: 'حسابك موثّق',
    BAD_FULL_NAME: 'اكتب اسمك كاملاً كما في الهوية', BAD_PHONE: 'رقم الهاتف غير صحيح (مثل 0912345678)', BAD_ID_IMAGE: 'صورة الهوية غير واضحة أو كبيرة جداً. التقط صورة أخرى',
    UPLOAD_FAILED: 'تعذّر رفع الصورة. حاول مرة أخرى', RATE_LIMITED_VERIFY: 'محاولات توثيق كثيرة اليوم',
    INSUFFICIENT_SELLER_USDT: 'رصيدك من USDT أقل من الكمية المعروضة (مع إعلاناتك النشطة)', SELLER_NEEDS_TRX: 'تحتاج 15 TRX على الأقل في محفظتك لرسوم الإيداع', SELLER_NEEDS_BNB: 'تحتاج 0.00005 BNB على الأقل (أقل من 10 سنت) في محفظتك على BNB Chain لرسوم الإيداع', EVM_REQUIRED: 'حدّث التطبيق وافتح السوق مرة أخرى لتفعيل BNB Chain لحسابك', BAD_PAYOUT_ADDRESS: 'عنوان الاستلام غير صالح',
    SELLER_INSUFFICIENT: 'البائع لم يعد يملك هذه الكمية. اختر إعلاناً آخر', BALANCE_CHECK_FAILED: 'تعذّر فحص الرصيد على الشبكة. حاول بعد قليل',
    RATE_LIMITED_REQ: 'طلبات كثيرة جداً. انتظر دقيقة', RATE_LIMITED_OFFER_CREATE: 'وصلت الحد اليومي للإعلانات (5)',
    RATE_LIMITED_ORDER_CREATE: 'وصلت الحد اليومي للطلبات (10)', RATE_LIMITED_ORDER_CREATE_IP: 'طلبات كثيرة اليوم من نفس الشبكة. حاول لاحقاً', RATE_LIMITED_ORDER_CANCEL: 'إلغاءات كثيرة اليوم. حاول غداً',
    RATE_LIMITED_MESSAGE: 'رسائل كثيرة. انتظر قليلاً', RATE_LIMITED_PROFILE: 'غيّرت اسمك كثيراً اليوم'
  };
  // قراءة عامة عبر قاعدة البيانات مباشرة (أرخص بكثير من Edge Function)؛ عند فشلها نرجع للخادم
  var P2P_REST = CFG.p2pRest || '', P2P_KEY = CFG.p2pKey || '';
  async function rpc(fn, args) {
    if (!P2P_REST || !P2P_KEY) throw new Error('NO_REST');
    var res = await fetch(P2P_REST + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: P2P_KEY }, body: JSON.stringify(args || {}) });
    if (!res.ok) throw new Error('REST_' + res.status);
    return res.json();
  }
  // حد الأمان في عقد الضمان لأكبر صفقة (بعد عمولة صاحب الإعلان)، من الخادم. null = غير معروف
  function escCap() { var m = state.p2p && state.p2p.me; var v = m && (m.escrow_max_sell != null ? m.escrow_max_sell : m.escrow_max); return v != null && Number(v) > 0 ? Number(v) : null; }
  // أقل رصيد BNB للبائع (غاز الموافقة + فتح الصفقة)، نفس حد الخادم SELLER_MIN_BNB_WEI؛ الخادم يرسل min_bnb ويُقدَّم عليه
  var MIN_BNB = '0.00005';
  function p2pErr(e) {
    var c = e && e.message;
    if (c === 'ABOVE_ESCROW_MAX') { var cm = escCap(); return 'المبلغ أكبر من حد الأمان في عقد الضمان' + (cm ? ': أكبر صفقة حالياً ' + fmt(cm) + ' USDT' : '') + '. قلّل المبلغ'; }
    if (c === 'MIN_TOO_LOW') return 'أقل صفقة ' + (Number(state.p2p && state.p2p.minTrade) || 10) + ' USDT'; // الحد من الخادم (P2P_MIN_USDT)، لا رقم ثابت
    if (P2P_ERRORS[c]) return P2P_ERRORS[c];
    if (/^RATE_LIMITED/.test(c || '')) return 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى';
    var t = c && WalletCore.errorText(e);
    // لا نعرض رمزاً إنجليزياً خاماً للمستخدم أبداً
    if (!t || /^[A-Z][A-Z0-9_]{3,}$/.test(t) || t === c) return 'حدث خطأ غير متوقع. حاول مرة أخرى، وإن تكرر راسل الدعم (' + (c || '?') + ')';
    return t;
  }
  // إن أُقفلت المحفظة (في الخلفية مثلاً) نطلب الرمز فوراً ثم نكمل العملية نفسها، بدل رسالة نصية بلا لوحة أرقام
  document.addEventListener('pointerdown', function () { state.lastTap = Date.now(); }, true);
  function ensureUnlocked() {
    if (core.isUnlocked()) return Promise.resolve();
    if (state.unlockWait) return state.unlockWait.p;
    // طلبات الخلفية (التحديث الدوري) لا تفتح لوحة الرمز فجأة: فقط ما بدأه المستخدم بلمسة
    if (Date.now() - (state.lastTap || 0) > 4000) return Promise.reject(new Error('LOCKED'));
    // ألغى المستخدم للتو: لا نعيد فتح اللوحة تلقائياً عند الرجوع للشاشة (يحاول مجدداً بنفسه)
    if (state.unlockCancelAt && Date.now() - state.unlockCancelAt < 4000) return Promise.reject(new Error('CANCELLED'));
    // شاشة فتح القفل ظاهرة أصلاً (بداية التشغيل أو القفل التلقائي): ننتظرها بدل فتح لوحة ثانية
    if (state.pinMode === 'unlock' && state.stack[state.stack.length - 1] === 'pin') return new Promise(function (res) { var t = setInterval(function () { if (core.isUnlocked()) { clearInterval(t); res(); } }, 400); });
    var w = {}; w.p = new Promise(function (res, rej) { w.resolve = res; w.reject = rej; });
    state.unlockWait = w;
    var back = state.stack[state.stack.length - 1];
    openPin('verify', function () { state.unlockWait = null; state.stack.pop(); if (back && back !== 'pin') show(back, false); w.resolve(); });
    $('pin-sub').textContent = 'أُقفلت المحفظة للحماية. أدخل رمزك للمتابعة';
    if (bioEnabled()) setTimeout(bioForPin, 350);
    return w.p;
  }
  async function p2p(action, params, isPublic, attachment) {
    if (!isPublic) await ensureUnlocked();
    var mkBody = async function () { var b = isPublic ? Object.assign({ action: action }, params || {}) : await core.signRequest(action, params || {}); if (attachment) b.attachment = attachment; return b; };
    // قراءات آمنة فقط تُعاد مرة واحدة عند تعثر عابر (شبكة أو خطأ 5xx)؛ أما الكتابة (إنشاء طلب...) فلا تُكرَّر حتى لا تتضاعف
    var safe = /^(me|orders\.mine|order\.get|order\.refresh|offers\.|receipt\.list|messages\.)/.test(action) || !!isPublic;
    var res, j;
    for (var attempt = 0; ; attempt++) {
      var body = await mkBody(); // توقيع جديد لكل محاولة: الرقم العشوائي (nonce) لا يُقبل مرتين
      try { res = await fetch(P2P_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
      catch (e) { if (safe && attempt < 1) { await new Promise(function (r) { setTimeout(r, 700); }); continue; } throw new Error('NETWORK'); }
      if (!res.ok && res.status >= 500 && safe && attempt < 1) { await new Promise(function (r) { setTimeout(r, 700); }); continue; }
      j = await res.json().catch(function () { return {}; });
      break;
    }
    if (!res.ok || j.error) throw new Error(j.error || 'SERVER');
    return j;
  }
  function fmt(n, d) { return niceNum(n, d == null ? 2 : d); }
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  state.p2p = { tab: 'market', me: null, offer: null, orderId: null, poll: 0 };

  // نافذة تأكيد من تصميم التطبيق (بدل confirm/prompt)؛ withInput يطلب نصاً
  function askConfirm(text, withInput, yesLbl, noLbl, preset) {
    return new Promise(function (resolve) {
      $('ask-text').textContent = text; $('ask-yes').textContent = yesLbl || 'تأكيد'; $('ask-no').textContent = noLbl || 'رجوع';
      $('ask-field').hidden = !withInput; $('ask-in').value = preset || '';
      $('ask-sheet').classList.add('show');
      var done = function (v) { $('ask-sheet').classList.remove('show'); resolve(v); };
      $('ask-yes').onclick = function () {
        if (withInput) { var t = $('ask-in').value.trim(); if (!t) { $('ask-in').focus(); return; } done(t); } else done(true);
      };
      $('ask-no').onclick = function () { var back = state.askBack; state.askBack = false; done(back ? false : null); };
    });
  }

  // تأكيد العمليات الحساسة (البصمة أو الرمز) ثم الرجوع لنفس الشاشة
  function authorize(title, fn) {
    var back = state.stack[state.stack.length - 1];
    var viaPin = function () { openPin('verify', function () { state.stack.pop(); show(back, false); fn(); }); };
    if (bioEnabled()) bioVerify(title).then(fn, viaPin); else viaPin();
  }

  // الملف يُنشأ تلقائياً على الخادم باسم افتراضي؛ لا نسأل المستخدم عن اسمه
  // بيانات حسابك في السوق تُحفظ على الجهاز 6 ساعات: فتح التطبيق لا يكلّف الخادم شيئاً.
  // تُحدَّث فوراً بعد أي تغيير (الاسم، التوثيق، نشر إعلان) لأن تلك المواضع تطلبها من جديد.
  // رسالة المشرف العامة (bcCheck و bcShow): في 21-announce.js
  var ME_TTL = 6 * 3600 * 1000;
  async function fetchMe(force) {
    var key = 'sarra.me.' + (await core.getAddress());
    var evm = null; if (EVM.bsc) try { evm = await core.evmAddress(); } catch (e) {}
    if (!force) {
      // نتجاوز النسخة المحفوظة إن لم يُسجَّل عنوان BNB Chain بعد (يلزم لاستلام ضمان BEP20)
      var cm = cacheGet(key, ME_TTL, 'me'); if (cm && cm.profile && (!evm || cm.profile.evm_address === evm)) return cm;
    }
    var me = await p2p('me', evm ? { evm: evm } : {});
    cachePut(key, 'me', me);
    checkApproval(key, me);
    return me;
  }
  async function ensureProfile() {
    if (state.p2p.me && state.p2p.me.profile) return true;
    try { state.p2p.me = await fetchMe(false); } catch (e) { toast(p2pErr(e), true); return false; }
    renderMe(); pollMyOrders();
    return !!state.p2p.me.profile;
  }
  function renderMe() {
    var me = state.p2p.me; if (!me || !me.profile) return;
    $('p2p-nick-btn').textContent = 'اسمك: ' + me.profile.nickname + ' ✎'; $('p2p-nick-btn').hidden = false;
    $('p2p-admin-btn').hidden = !me.is_admin;
    if (me.rate) { state.p2p.rate = me.rate; state.p2p.range = me.range; }
    if (me.fee_bps != null) state.p2p.feeBps = me.fee_bps;
    if (me.min_trade != null) state.p2p.minTrade = me.min_trade;
    if (me.net_fee != null) state.p2p.netFee = Number(me.net_fee);
    if (me.net_fee_bep != null) state.p2p.netFeeBep = Number(me.net_fee_bep);
    if (Array.isArray(me.pay_on)) state.p2p.payOn = me.pay_on;
    renderPromo();
  }
  // ===== عرض التجار الجدد (1.0.30): أول 10 تجار جدد بلا عمولة صُرّة 6 شهور =====
  // الخادم يقرر (مكانك أو الأماكن الباقية)، والتطبيق يعرضه ويُسقط عمولة التبديل والنقل طوال مدة المكان
  function promoMine(me) { var m = me && me.promo && me.promo.mine; return m && Date.parse(m.ends_at) > Date.now() ? m : null; }
  function promoDay(iso) { try { return new Date(iso).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return String(iso).slice(0, 10); } }
  function promoDaysLeft(m) { return Math.max(1, Math.ceil((Date.parse(m.ends_at) - Date.now()) / 864e5)); }
  function arCount(n, one, two, few, many) { return n === 1 ? one : n === 2 ? two : n <= 10 ? n + ' ' + few : n + ' ' + many; }
  function promoMonths(days) { return Math.max(1, Math.round(days / 30.4)); }
  function renderPromo() {
    var me = state.p2p.me, pr = me && me.promo, mine = promoMine(me), c = $('p2p-promo');
    if (core.setFeeWaived) core.setFeeWaived(!!mine);
    var open = !mine && pr && pr.open && pr.open.left > 0 ? pr.open : null;
    c.hidden = !mine && !open;
    if (!c.hidden) fillPromo(c, mine, open);
  }
  // يملأ بطاقة العرض (في السوق، أو معاينة المشرف). open.verify (1.0.31) = حالة توثيق من لم يوثّق بعد
  function fillPromo(c, mine, open) {
    var q = function (s) { return c.querySelector(s); }, fill = q('.pc-bar i'), go = q('.pc-go');
    c.classList.toggle('mine', !!mine); q('.pc-bar').hidden = false;
    if (mine) {
      var t0 = Date.parse(mine.starts_at), t1 = Date.parse(mine.ends_at), left = promoDaysLeft(mine);
      q('.pc-t b').textContent = 'بلا عمولة صُرّة';
      q('.pc-t small').textContent = 'حتى ' + promoDay(mine.ends_at) + ' · المكان رقم ' + mine.slot + ' في عرض التجار الجدد';
      q('.pc-chip').textContent = 'باقي ' + arCount(left, 'يوم', 'يومان', 'أيام', 'يوماً');
      fill.style.width = Math.min(100, Math.max(3, (Date.now() - t0) / (t1 - t0) * 100)) + '%';
      q('.pc-foot span').textContent = 'يشمل عمولة P2P والتبديل والنقل. رسوم الشبكة كما هي';
      go.hidden = true;
      return;
    }
    var v = open.verify;
    q('.pc-t b').textContent = 'عرض التجار الجدد';
    q('.pc-t small').textContent = 'أول ' + open.slots + ' تجار جدد يتداولون بلا عمولة صُرّة لمدة ' + promoMonths(open.days) + ' شهور';
    q('.pc-chip').textContent = 'باقي ' + arCount(open.left, 'مكان واحد', 'مكانان', 'أماكن', 'مكاناً');
    fill.style.width = Math.min(100, Math.max(3, (open.slots - open.left) / open.slots * 100)) + '%';
    q('.pc-foot span').textContent = !v ? 'يُحجز مكانك تلقائياً بأول إعلان تنشره'
      : v === 'pending' ? 'توثيقك قيد المراجعة. بعد قبوله انشر أول إعلان ليُحجز مكانك'
      : 'وثّق حسابك، ثم انشر أول إعلان ليُحجز مكانك';
    go.hidden = v === 'pending'; go.textContent = v ? 'وثّق حسابك' : 'انشر أول إعلان';
  }
  $('p2p-promo-go').onclick = function () { $('p2p-new-btn').click(); };
  // سطر العرض في نموذج الإعلان، ونص الإيداع بلا عمولة لمن عنده مكان
  function renderNewPromo() {
    var me = state.p2p.me, mine = promoMine(me), pr = me && me.promo, open = !mine && pr && pr.open && pr.open.left > 0 ? pr.open : null, n = $('new-promo');
    n.hidden = !mine && !open; n.classList.toggle('mine', !!mine);
    if (mine) $('new-promo-t').textContent = 'بلا عمولة على صفقات إعلاناتك حتى ' + promoDay(mine.ends_at) + ' (عرض التجار الجدد)';
    else if (open) $('new-promo-t').textContent = 'إعلانك الأول يحجز لك مكاناً في عرض التجار الجدد: بلا عمولة ' + promoMonths(open.days) + ' شهور. باقي ' + arCount(open.left, 'مكان واحد', 'مكانان', 'أماكن', 'مكاناً') + '.';
    $('new-sellnote-t').textContent = mine
      ? 'عند كل صفقة تودع الكمية فقط في العقد الذكي على BNB Chain (بلا عمولة طوال العرض)، وتحتاج قليلاً من BNB لرسوم الشبكة (نحو 0.05$). إن أُلغيت صفقة بعد إيداعك ترجع لك كاملة.'
      : 'عند كل صفقة تودع الكمية + عمولتك في العقد الذكي على BNB Chain، وتحتاج قليلاً من BNB لرسوم الشبكة (نحو 0.05$). إن أُلغيت صفقة بعد إيداعك ترجع لك كاملة.';
  }
  function openPromoSheet(pm) {
    $('promo-sh-n').textContent = String(pm.slot);
    $('promo-sh-d').textContent = 'إعلانك اتنشر، وانت صاحب المكان رقم ' + pm.slot + ' في عرض التجار الجدد.';
    $('promo-sh-end').textContent = promoDay(pm.ends_at);
    $('promo-sheet').classList.add('show');
  }
  $('promo-sh-ok').onclick = function () { $('promo-sheet').classList.remove('show'); };
  // عند فتح التطبيق: نطبّق الإعفاء من آخر نسخة محفوظة لحسابك (قبل فتح سوق P2P)
  core.getAddress().then(function (a) { var cm = cacheGet('sarra.me.' + a, 7 * 864e5, 'me'); if (cm && promoMine(cm) && core.setFeeWaived) core.setFeeWaived(true); }).catch(function () {});
  $('p2p-nick-btn').onclick = async function () {
    if (!(await ensureProfile())) return;
    $('nick-in').value = state.p2p.me.profile.nickname; $('nick-err').hidden = true; $('nick-sheet').classList.add('show');
  };
  $('nick-no').onclick = function () { $('nick-sheet').classList.remove('show'); };
  $('nick-go').onclick = async function () {
    try {
      await p2p('profile.set', { nickname: $('nick-in').value });
      state.p2p.me = await fetchMe(true); renderMe();
      $('nick-sheet').classList.remove('show'); toast('تم حفظ اسمك');
    } catch (e) { $('nick-err').textContent = p2pErr(e); $('nick-err').hidden = false; }
  };
  function renderRate(rate, range) {
    if (rate) state.p2p.rate = rate;
    if (range !== undefined) state.p2p.range = range;
    var r = state.p2p.rate, rg = state.p2p.range;
    $('p2p-rate').hidden = !(r && r.sdg_per_usdt);
    if (r && r.sdg_per_usdt) {
      $('p2p-rate-val').textContent = fmt(r.sdg_per_usdt) + ' ج.س';
      $('p2p-rate-range').textContent = rg ? 'النطاق ' + fmt(rg.min) + '–' + fmt(rg.max) : '';
    }
  }

  // طلباتك المفتوحة في أعلى السوق: بطاقة لكل طلب بحالته، ومميّزة إن كانت تنتظر إجراءً منك (كانت تظهر رقماً صغيراً على الأيقونة فقط)
  var ACTIVE_ST = ['awaiting_deposit', 'paying', 'funded', 'paid', 'disputed', 'releasing', 'refunding', 'release_failed', 'refund_failed'];
  function renderActiveOrders(list) {
    var box = $('p2p-active'), me = state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.address;
    var act = (list || []).filter(function (o) { return ACTIVE_ST.indexOf(o.status) >= 0 && (o.buyer === me || o.seller === me); });
    box.textContent = ''; box.hidden = !act.length; if (!act.length) return;
    box.appendChild(el('b', 'font-size:14px', act.length === 1 ? 'لديك طلب مفتوح' : 'لديك ' + act.length + ' طلبات مفتوحة'));
    act.slice(0, 3).forEach(function (o) {
      var mine = needsMyAction(o, me), role = o.buyer === me ? 'buyer' : 'seller', c = el('button'); c.type = 'button'; c.className = 'p2p-act' + (mine ? ' need' : '');
      var t = el('span'); t.appendChild(el('b', null, (role === 'buyer' ? 'شراء ' : 'بيع ') + fmt(o.amount_usdt) + ' USDT'));
      t.appendChild(el('small', null, mine ? '● ' + (titleOf(o, role) || 'ينتظر إجراءً منك') : (STATUS[o.status] || [o.status])[0])); c.appendChild(t);
      c.appendChild(el('span', 'font-weight:700;font-size:13px;flex:0 0 auto', mine ? 'افتح الآن' : 'عرض'));
      c.onclick = function () { openOrder(o.id, true); }; box.appendChild(c);
    });
  }
  // يجلب الطلبات من Edge فقط إن قال فحص الوارد المجاني (p2p_inbox) إن لديك طلباً مفتوحاً
  async function loadActiveOrders() {
    try {
      if (!P2P_URL || !core.isUnlocked()) return;
      var tok = state.p2p.me && state.p2p.me.profile && state.p2p.me.profile.inbox_token;
      var ib = tok ? await rpc('p2p_inbox', { p_token: tok }).catch(function () { return null; }) : null;
      if (!ib || !(ib.open > 0 || ib.action > 0)) { renderActiveOrders([]); return; }
      renderActiveOrders((await p2p('orders.mine')).orders);
    } catch (e) {}
  }
  // بدون إذن الإشعارات ما بيوصل للتاجر الطلب الجديد ولا الرسائل والتطبيق مقفول: تنبيه واضح في السوق
  async function p2pNotifHint() {
    var PNx = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PushNotifications, b = $('p2p-notif');
    if (!PNx) { b.hidden = true; return; }
    try { var pm = await PNx.checkPermissions(); b.hidden = pm.receive === 'granted'; b.dataset.k = pm.receive; } catch (e) { b.hidden = true; }
  }
  $('p2p-notif').onclick = async function () {
    if (this.dataset.k === 'denied') return toast('افتح إعدادات الهاتف ← التطبيقات ← صُرّة ← الإشعارات، وفعّلها ثم ارجع هنا');
    await pushAsk(); setTimeout(p2pNotifHint, 800);
  };
  async function loadP2P() {
    if (!P2P_URL) { emptyMsg($('p2p-list'), 'السوق غير مفعّل في هذه النسخة'); return; }
    loadActiveOrders(); p2pNotifHint();
    var box = $('p2p-list'), mineTab = state.p2p.tab === 'mine';
    $('p2p-tools').hidden = mineTab; $('p2p-hint').hidden = mineTab; $('p2p-filter').hidden = mineTab;
    if (mineTab) {
      $('p2p-pm').hidden = true;
      if (!(await ensureProfile())) { emptyMsg(box, 'اختر اسمك في السوق لعرض إعلاناتك'); return; }
      emptyMsg(box, 'جارٍ التحميل…');
      try {
        var mine = (await p2p('offers.mine')).offers;
        box.textContent = '';
        if (!mine.length) return emptyMsg(box, 'لا توجد إعلانات. اضغط "+ إعلان بيع"');
        // حالة كل إعلان من منظور صاحبه: نشط (يظهر في السوق)، نفدت كميته، متوقف، أو على شبكة قديمة لا تظهر في السوق
        var stOf = function (o) {
          var low = Number(o.available_usdt) < Number(o.min_usdt);
          if (!o.active) return { k: 'off', t: adStopKind(o) === 'admin' ? 'أوقفته الإدارة' : adStopKind(o) === 'funds' ? 'متوقف · نفد الرصيد' : low ? 'متوقف · اكتملت الكمية' : 'متوقف مؤقتاً', c: 'var(--mu)', bg: 'var(--s2)' };
          if (o.network !== 'BEP20') return { k: 'old', t: 'شبكة قديمة · لا يظهر في السوق', c: 'var(--warn)', bg: 'var(--warn-bg)' };
          // الباقي أقل من أقل صفقة: يختفي من السوق (ويتوقف تلقائياً بعد انتهاء الطلبات المفتوحة عليه)
          if (low) return { k: 'out', t: Number(o.available_usdt) > 0 ? 'الباقي أقل من أقل صفقة · مخفي' : 'نفدت الكمية', c: 'var(--warn)', bg: 'var(--warn-bg)' };
          // نفس شرط السوق (offerHiddenReason): السعر خارج نطاق سعر الصرف الحالي = لا يراه أحد
          var rg = state.p2p.range, pr = Number(o.price_sdg);
          if (rg && (pr < rg.min || pr > rg.max)) return { k: 'hid', t: 'مخفي · السعر خارج النطاق (' + fmt(rg.min) + '–' + fmt(rg.max) + ')', c: 'var(--warn)', bg: 'var(--warn-bg)' };
          return { k: 'on', t: 'نشط · يظهر في السوق', c: 'var(--ac)', bg: 'var(--ok-bg)' };
        };
        var rank = { on: 0, hid: 1, out: 2, old: 3, off: 4 };
        mine = mine.map(function (o) { return { o: o, st: stOf(o) }; }).sort(function (x, y) {
          return (rank[x.st.k] - rank[y.st.k]) || (Date.parse(y.o.created_at || 0) - Date.parse(x.o.created_at || 0));
        });
        var nAct = mine.filter(function (x) { return x.st.k !== 'off'; }).length, nOff = mine.length - nAct;
        // الفلتر: الافتراضي «النشطة» إن وُجد إعلان غير متوقف، وإلا «الكل»
        var f = state.p2p.mineFilter || (nAct ? 'act' : 'all'); if (f === 'act' && !nAct) f = 'all';
        var bar = el('div', 'display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap'); bar.setAttribute('role', 'tablist');
        [['act', 'النشطة (' + nAct + ')'], ['off', 'المتوقفة (' + nOff + ')'], ['all', 'الكل (' + mine.length + ')']].forEach(function (x) {
          var on = x[0] === f, bt = el('button', 'height:34px;padding:0 14px;border-radius:999px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;border:1px solid ' + (on ? 'var(--ac)' : 'var(--line)') + ';background:' + (on ? 'var(--ac)' : 'transparent') + ';color:' + (on ? 'var(--on-ac, #fff)' : 'var(--tx)'), x[1]);
          bt.type = 'button'; bt.dataset.minef = x[0]; bt.setAttribute('role', 'tab'); bt.setAttribute('aria-selected', on ? 'true' : 'false');
          bt.onclick = function () { state.p2p.mineFilter = x[0]; loadP2P(); };
          bar.appendChild(bt);
        });
        box.appendChild(bar);
        var shown = mine.filter(function (x) { return f === 'all' || (f === 'act' ? x.st.k !== 'off' : x.st.k === 'off'); });
        if (!shown.length) emptyMsg(box, f === 'off' ? 'لا توجد إعلانات متوقفة' : 'لا توجد إعلانات نشطة');
        shown.forEach(function (x) {
          var o = x.o, st = x.st, dim = st.k === 'off' && !o.stop_reason;
          var c = el('div', 'background:var(--s1);border:1px solid ' + (st.k === 'on' ? 'var(--ac)' : 'var(--line)') + ';border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:6px;margin-bottom:10px' + (dim ? ';opacity:.55' : ''));
          c.dataset.mine = st.k;
          var top = el('div', 'display:flex;align-items:center;justify-content:space-between;gap:8px');
          top.appendChild(el('span', 'font-size:12px;font-weight:700;color:' + (o.side === 'buy' ? 'var(--ac)' : 'var(--danger)'), o.side === 'buy' ? 'إعلان شراء' : 'إعلان بيع'));
          top.appendChild(el('span', 'font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;white-space:nowrap;color:' + st.c + ';background:' + st.bg, st.t));
          c.appendChild(top);
          c.appendChild(el('b', 'font-size:17px', fmt(o.price_sdg) + ' ج.س / USDT · ' + netLabel(o.network)));
          c.appendChild(el('span', 'font-size:13px;color:var(--mu)', (o.side === 'buy' ? 'المطلوب ' : 'المتاح ') + fmt(o.available_usdt) + ' USDT · الحدود ' + fmt(o.min_usdt) + '–' + fmt(o.max_usdt)));
          if (!o.active && o.stop_reason) c.appendChild(el('span', 'font-size:13px;line-height:1.7;color:var(--tx);background:var(--warn-bg);border-radius:10px;padding:8px 10px', 'سبب الإيقاف: ' + o.stop_reason));
          if (o.active) {
            var b = el('button', 'height:40px;border-radius:12px;background:var(--s2);border:0;color:var(--err);font:inherit;font-weight:600;cursor:pointer', 'إيقاف مؤقت');
            b.type = 'button'; b.dataset.adPause = o.id;
            b.onclick = async function () { if (b.disabled) return; b.disabled = true; try { await p2p('offer.close', { id: o.id }); toast('أوقفت الإعلان. تقدر تشغّله تاني في أي وقت'); loadP2P(); } catch (e) { b.disabled = false; toast(p2pErr(e), true); } };
            c.appendChild(b);
          } else if (adStopKind(o) !== 'admin' && o.network === 'BEP20' && Number(o.available_usdt) >= Number(o.min_usdt)) {
            // متوقف بيد صاحبه أو لنفاد الرصيد، وما زالت فيه كمية: زر تشغيل (الخادم يعيد فحص الرصيد والسعر)
            var rb = el('button', 'height:40px;border-radius:12px;background:var(--ac);border:0;color:var(--on-ac,#fff);font:inherit;font-weight:600;cursor:pointer', 'تشغيل الإعلان');
            rb.type = 'button'; rb.dataset.adResume = o.id;
            rb.onclick = async function () { if (rb.disabled) return; rb.disabled = true; rb.textContent = 'جاري التشغيل…'; try { await p2p('offer.resume', { id: o.id }); toast('رجع إعلانك للسوق'); state.p2p.mineFilter = 'act'; loadP2P(); } catch (e) { rb.disabled = false; rb.textContent = 'تشغيل الإعلان'; toast(p2pErr(e), true); } };
            c.appendChild(rb);
          }
          box.appendChild(c);
        });
      } catch (e) { emptyMsg(box, p2pErr(e)); }
      return;
    }
    var side = state.p2p.tab === 'sell' ? 'buy' : 'sell';
    state.p2p.cache = state.p2p.cache || {};
    var c0 = state.p2p.cache[side];
    if (c0 && Date.now() - c0.at < 30000) { state.p2p.offers = c0.offers; state.p2p.listSide = side; renderOffers(); return; }
    emptyMsg(box, 'جارٍ التحميل…');
    try {
      var r;
      try { r = await rpc('p2p_offers', { p_side: side }); }
      catch (e) { r = await p2p('offers.list', { side: side }, true); }
      if (r.fee_bps != null) state.p2p.feeBps = r.fee_bps;
      if (r.min_trade != null) state.p2p.minTrade = r.min_trade;
      if (r.net_fee != null) state.p2p.netFee = Number(r.net_fee);
      if (r.net_fee_bep != null) state.p2p.netFeeBep = Number(r.net_fee_bep);
      if (Array.isArray(r.pay_on)) state.p2p.payOn = r.pay_on;
      renderRate(r.rate, r.range);
      if (!state.p2p.me) ensureProfile();
      box.textContent = '';
      // تداول P2P على BNB Smart Chain فقط (الخادم يرفض غيرها أيضاً؛ هذا يخفي إعلانات TRON القديمة)
      r.offers = (r.offers || []).filter(function (o) { return o.network === 'BEP20'; });
      state.p2p.offers = r.offers; state.p2p.listSide = side; state.p2p.cache[side] = { at: Date.now(), offers: r.offers };
      renderOffers();
    } catch (e) { emptyMsg(box, p2pErr(e)); }
  }
  function seenLabel(ts, pres) {
    var t = ts ? Date.parse(ts) : NaN;
    // بلا وقت مسجّل (لم يفتح التطبيق منذ تفعيل الميزة): غير متصل، لا فراغ يُربك المشتري
    if (!isFinite(t)) return { online: ['متصل الآن', 'on'], recent: ['ظهر خلال ساعة', 'rc'], today: ['ظهر اليوم', 'td'] }[pres] || ['غير متصل', 'aw'];
    var m = Math.max(0, (Date.now() - t) / 60000);
    if (m < 2) return ['متصل الآن', 'on'];
    if (m < 60) return ['آخر ظهور قبل ' + Math.round(m) + ' د', 'rc'];
    if (m < 1440) return ['آخر ظهور قبل ' + Math.round(m / 60) + ' س', 'td'];
    var d = Math.round(m / 1440); return ['آخر ظهور قبل ' + (d === 1 ? 'يوم' : d === 2 ? 'يومين' : d + ' أيام'), 'aw'];
  }
  function renderOffers() {
    var box = $('p2p-list'), want = Number($('p2p-amt').value) || 0;
    var list = (state.p2p.offers || []).filter(function (o) { return !want || (want >= Number(o.min_usdt) && want <= Math.min(Number(o.max_usdt), Number(o.available_usdt))); });
    // طرق الدفع: نخفي الإعلان اللي كل طرقه مقفولة، ونفلتر بالطريقة المختارة
    renderPmFilter();
    list = SarraLogic.filterByMethod(list, state.p2p.pm, payOn());
    list = SarraLogic.sortOffers(list, state.p2p.sort, state.p2p.listSide);
    box.textContent = '';
    if (!list.length) { emptyMsg(box, state.p2p.pm !== 'all' && payOn().length > 1 ? 'لا إعلان بـ' + pmOf(state.p2p.pm).name + (want ? ' يناسب ' + fmt(want) + ' USDT' : ' الآن') + '. جرّب «كل الطرق»' : want ? 'لا إعلان يناسب ' + fmt(want) + ' USDT' : state.p2p.listSide === 'buy' ? 'لا توجد طلبات شراء متاحة حالياً' : 'لا توجد عروض بيع متاحة حالياً'); var he = box.querySelector('.hempty span'); if (he) { he.replaceWith(mascot('idle', 80)); } return; }
    list.forEach(function (o, i) { box.appendChild(adCard(o, want, true, i)); });
  }
  // كرت الإعلان (بعد 1.0.14): مضغوط ليظهر 4 إعلانات تقريباً في الشاشة. السطر الأول التاجر وسمعته،
  // ثم السعر ووسوم طرق الدفع جنبه، ثم المتاح والحدود والمهلة في سطرين صغيرين، وزر الشراء في الجنب.
  // في السوق يفتح الضغط على الاسم أو الصورة ملف التاجر؛ في ملف التاجر نفسه لا (linkWho = false)
  function adCard(o, want, linkWho, idx) {
    var sp = o.seller_profile || {}, isBuyAd = o.side === 'buy';
    var c = el('div'); c.className = 'ad' + (isBuyAd ? ' ad-b' : '');
    if (idx != null) c.style.setProperty('--i', Math.min(idx, 8));
    var top = el(linkWho ? 'button' : 'div'); top.className = 'ad-top' + (linkWho ? ' ad-who' : '');
    if (linkWho) { top.type = 'button'; top.setAttribute('aria-label', 'ملف ' + (sp.nickname || 'التاجر')); top.onclick = function () { openTrader(o.seller, sp); }; }
    var av = top.appendChild(el('span', null, (sp.nickname || '؟').charAt(0))); av.className = 'ad-av';
    // آخر ظهور (قرار المالك: الوقت الفعلي): متصل = خلال دقيقتين، فالتطبيق المفتوح يسجّل ظهوره كل 30 ثانية لمن له إعلان
    var PR = seenLabel(sp.last_seen, sp.presence);
    if (PR) { var dot = el('i'); dot.className = 'pdot ' + PR[1]; dot.title = PR[0]; av.appendChild(dot); }
    var wi = el('div'); wi.className = 'ad-wi';
    var nm = el('div'); nm.className = 'ad-nm';
    nm.appendChild(el('b', null, sp.nickname || 'بائع'));
    if (sp.verified) { var vb = el('span', null, 'موثّق ✓'); vb.className = 'vbadge'; nm.appendChild(vb); }
    if (isNewTrader(sp.trades_completed)) nm.appendChild(newBadge(sp.trades_completed));
    // 1.0.31: صاحب مكان في عرض التجار الجدد
    if (o.maker_free) { var fb = el('span', null, 'بلا عمولة'); fb.className = 'fbadge'; fb.title = 'من عرض التجار الجدد'; nm.appendChild(fb); }
    wi.appendChild(nm);
    // الكرت مختصر: الصفقات والإتمام وآخر ظهور. بقية السمعة في ملف التاجر (وزمن التحرير يظهر هنا عند الترتيب بأسرع تحرير)
    var rep = [(sp.trades_completed || 0) + ' صفقة'];
    if (sp.completion != null) rep.push('إتمام ' + sp.completion + '%');
    if (state.p2p.sort === 'fast' && sp.release_min != null) rep.push(relLabel(sp.release_min));
    var meta = el('div'); meta.className = 'ad-meta';
    if (PR) { var ps = el('span', null, PR[0]); ps.className = 'pres ' + PR[1]; meta.appendChild(ps); }
    meta.appendChild(el('span', null, rep.join(' · '))).className = 'ad-rep';
    if (sp.disputes_lost) meta.appendChild(el('span', null, 'خسر ' + sp.disputes_lost + ' نزاع')).className = 'ad-bad';
    wi.appendChild(meta);
    top.appendChild(wi);
    if (linkWho) { var chev = el('span', null, '‹'); chev.className = 'ad-chev'; chev.setAttribute('aria-hidden', 'true'); top.appendChild(chev); }
    c.appendChild(top);
    var body = el('div'); body.className = 'ad-body';
    var col = el('div'); col.className = 'ad-col';
    // السعر ووسوم طرق الدفع جنبه (كانت سطراً منفصلاً ضعيفاً تحت الكرت)
    var pr = el('div'); pr.className = 'ad-pr';
    var pv = el('span'); pv.className = 'ad-pv';
    pv.appendChild(el('b', null, fmt(o.price_sdg))).className = 'ad-price';
    pv.appendChild(el('small', null, 'ج.س'));
    pr.appendChild(pv);
    var pmr = adPmRow(o); if (pmr) pr.appendChild(pmr);
    col.appendChild(pr);
    var mx = Math.min(o.max_usdt, o.available_usdt);
    var l1 = el('div'); l1.className = 'ad-ln';
    l1.appendChild(el('span', null, isBuyAd ? 'يشتري حتى' : 'المتاح'));
    l1.appendChild(el('b', null, fmt(o.available_usdt) + ' USDT'));
    var l2 = el('div'); l2.className = 'ad-ln';
    l2.appendChild(el('span', null, 'الحدود'));
    l2.appendChild(el('b', null, fmt(o.min_usdt) + ' – ' + fmt(mx)));
    var w = el('span', null, o.pay_window_min + ' د'); w.className = 'ad-win'; w.title = 'مهلة الدفع'; w.setAttribute('aria-label', 'مهلة الدفع ' + o.pay_window_min + ' دقيقة');
    l2.appendChild(w);
    col.appendChild(l1); col.appendChild(l2);
    body.appendChild(col);
    var go = el('button', null, isBuyAd ? 'بيع له' : 'شراء');
    go.className = 'ad-go' + (isBuyAd ? ' btn-sell' : '');
    go.type = 'button';
    go.onclick = function () { state.p2p.offer = o; openBuy(want); };
    body.appendChild(go);
    c.appendChild(body);
    return c;
  }
  // ===== ملف التاجر =====
  // يفتح فوراً بما في الكرت، ثم يكمّل السمعة والإعلانات من الخادم. لو الخادم ما ردّ (قديم أو بلا شبكة) يبقى ما في الكرت
  function renderTrader(addr, sp, offers) {
    var head = $('tr-head'), grid = $('tr-grid'), ads = $('tr-ads');
    head.textContent = ''; grid.textContent = ''; ads.textContent = '';
    var av = head.appendChild(el('span', null, (sp.nickname || '؟').charAt(0))); av.className = 'ad-av tr-av';
    var PR = seenLabel(sp.last_seen, sp.presence);
    if (PR) { var dot = el('i'); dot.className = 'pdot ' + PR[1]; av.appendChild(dot); }
    var wi = el('div', 'display:flex;flex-direction:column;gap:4px;min-width:0;flex-grow:1');
    var nm = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0');
    nm.appendChild(el('b', 'font-size:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%', sp.nickname || 'تاجر'));
    if (sp.verified) { var vb = el('span', null, 'موثّق ✓'); vb.className = 'vbadge'; nm.appendChild(vb); }
    if (isNewTrader(sp.trades_completed)) nm.appendChild(newBadge(sp.trades_completed));
    // 1.0.31: صاحب مكان في عرض التجار الجدد
    if ((offers || []).some(function (x) { return x.maker_free; })) { var fb = el('span', null, 'بلا عمولة'); fb.className = 'fbadge'; fb.title = 'من عرض التجار الجدد'; nm.appendChild(fb); }
    wi.appendChild(nm);
    if (PR) { var ps = el('span', 'font-size:12.5px', PR[0]); ps.className = 'pres ' + PR[1]; wi.appendChild(ps); }
    if (sp.joined_at) wi.appendChild(el('span', 'font-size:12.5px;color:var(--mu)', joinLabel(sp.joined_at)));
    head.appendChild(wi);
    // تصميم (بعد 1.0.14): ثلاثة أرقام كبيرة ثم تفاصيل. القيمة الفارغة جملة مفهومة بدل «—»
    // (أغلب الحسابات بلا صفقات بعد، فكانت الخانات كلها شرطات)
    var done = Number(sp.trades_completed || 0), fresh = done === 0;
    var hero = [
      ['صفقة مكتملة', String(done), ''],
      ['نسبة الإتمام', sp.completion != null ? sp.completion + '%' : 'جديد', sp.completion == null ? 'soft' : ''],
      ['آخر 30 يوماً', (Number(sp.trades_30d) || 0) + ' صفقة', '']
    ];
    hero.forEach(function (x, i) {
      var d = el('div'); d.className = 'tr-stat'; d.style.setProperty('--i', i);
      var v = d.appendChild(el('b', null, x[1])); if (x[2]) v.className = x[2];
      d.appendChild(el('span', null, x[0])); grid.appendChild(d);
    });
    var rows = $('tr-rows'); rows.textContent = '';
    [['زمن التحرير', sp.release_min != null ? relLabel(sp.release_min).replace('يحرّر خلال ', '') : 'لم يحرّر بعد', sp.release_min == null ? 'soft' : ''],
     ['التقييم', sp.rating && sp.rating.total ? rateLabel(sp.rating) : 'لا تقييم بعد', sp.rating && sp.rating.total ? '' : 'soft'],
     ['نزاعات خسرها', String(sp.disputes_lost || 0), sp.disputes_lost ? 'err' : 'ok']].forEach(function (x) {
      var r = el('div'); r.className = 'tr-row'; r.appendChild(el('span', null, x[0]));
      var v = r.appendChild(el('b', null, x[1])); if (x[2]) v.className = x[2]; rows.appendChild(r);
    });
    $('tr-new').hidden = !fresh;
    $('tr-ads-t').textContent = offers.length ? 'إعلاناته (' + offers.length + ')' : 'إعلاناته';
    if (!offers.length) { emptyMsg(ads, 'ما عنده إعلانات نشطة الآن'); return; }
    offers.forEach(function (o, i) { ads.appendChild(adCard(o, 0, false, i)); });
  }
  async function openTrader(addr, sp) {
    state.p2p.trader = addr;
    var local = (state.p2p.offers || []).filter(function (o) { return o.seller === addr; });
    renderTrader(addr, sp || {}, local);
    show('p2p-trader');
    try {
      var r = await p2p('trader.get', { address: addr }, true);
      if (state.p2p.trader !== addr) return; // فتح ملفاً آخر أثناء التحميل
      // ما يأتي من الخادم أحدث، وما ينقصه يكمَّل مما في الكرت
      var full = Object.assign({}, sp || {}, r.profile || {});
      var offs = (r.offers || []).filter(function (o) { return o.network === 'BEP20'; });
      renderTrader(addr, full, offs);
    } catch (e) { /* يبقى ما في الكرت */ }
  }
  $('p2p-amt').oninput = renderOffers;
  // التنبيه: سطر قصير كامل، والضغط يعرض الشرح كاملاً تحته
  $('p2p-hint').onclick = function () { var on = this.classList.toggle('open'); this.setAttribute('aria-expanded', on ? 'true' : 'false'); };
  var HINTS = {
    market: ['لا تحوّل قبل أن يظهر «محجوز في الضمان»', 'حوّل الجنيهات فقط بعد أن يظهر في طلبك «محجوز في الضمان»: عندها تكون USDT مقفلة لك، ولا يستطيع البائع سحبها.'],
    sell: ['حرّر USDT فقط بعد وصول المبلغ لحسابك', 'تودع USDT في الضمان، يحوّل لك المشتري بالجنيه، ثم تحرّرها بعد أن تتأكد من وصول المبلغ إلى حسابك.']
  };
  // ترتيب الإعلانات (أحسن سعر / أسرع تحرير / أكتر صفقات): زر صغير في صف فلتر الطرق يفتح قائمة
  state.p2p.sort = 'price';
  var SORT_SHORT = { price: 'أحسن سعر', fast: 'أسرع تحرير', trades: 'أكتر صفقات' };
  function sortMenu(open) {
    var m = $('p2p-sort'), b = $('p2p-sort-btn');
    if (open == null) open = m.hidden;
    m.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.classList.toggle('open', open);
    if (open) { var cur = m.querySelector('.on'); if (cur) cur.focus({ preventScroll: true }); }
  }
  $('p2p-sort-btn').onclick = function (e) { e.stopPropagation(); sortMenu(); };
  document.addEventListener('click', function (e) { if (!$('p2p-sort').hidden && !$('p2p-sortw').contains(e.target)) sortMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('p2p-sort').hidden) { sortMenu(false); $('p2p-sort-btn').focus(); } });
  document.querySelectorAll('[data-p2psort]').forEach(function (b) {
    b.onclick = function () {
      state.p2p.sort = b.dataset.p2psort;
      document.querySelectorAll('[data-p2psort]').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
      $('p2p-sort-l').textContent = SORT_SHORT[state.p2p.sort];
      $('p2p-sort-btn').setAttribute('aria-label', 'ترتيب الإعلانات: ' + b.textContent);
      $('p2p-sort-btn').classList.toggle('alt', state.p2p.sort !== 'price'); // نقطة صغيرة: الترتيب غير الافتراضي
      sortMenu(false);
      renderOffers();
    };
  });
  document.querySelectorAll('[data-p2ptab]').forEach(function (b) {
    b.onclick = function () {
      state.p2p.tab = b.dataset.p2ptab;
      var mine = state.p2p.tab === 'mine', h = HINTS[state.p2p.tab === 'sell' ? 'sell' : 'market'];
      $('p2p-hint').hidden = mine; $('p2p-tools').hidden = mine; sortMenu(false);
      $('p2p-hint-s').textContent = h[0]; $('p2p-hint-l').textContent = h[1];
      $('p2p-filter').hidden = mine;
      document.querySelectorAll('[data-p2ptab]').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false'); });
      loadP2P();
    };
  });

  // ===== الشراء =====
  // سقف المشتري الجديد (أقل من 3 صفقات مكتملة): نفس قاعدة الخادم، حتى لا يفتح طلباً يرفضه الخادم
  function newBuyerMax() { var m = state.p2p.me || {}; return Number(m.new_buyer_max || 20); }
  function isNewTrader(t) { var m = state.p2p.me || {}, n = Number(t); return !isFinite(n) || n < Number(m.new_buyer_trades || 3); }
  function buyerTradesOf(o) {
    // إعلان شراء: صاحب الإعلان هو المشتري. إعلان بيع: أنت المشتري
    if (o.side === 'buy') return (o.seller_profile || {}).trades_completed || 0;
    var pf = state.p2p.me && state.p2p.me.profile; return pf ? pf.trades_completed || 0 : 0;
  }
  // السمعة (تحسين 6): نصوص قصيرة من ملف الطرف الآخر، تُعرض فقط حين تتوفر بياناتها
  function relLabel(m) { return m == null ? '' : m < 60 ? 'يحرّر خلال ~' + m + ' د' : 'يحرّر خلال ~' + Math.round(m / 60) + ' س'; }
  function rateLabel(r) { return r && r.total ? '👍 ' + r.pct + '% (' + r.total + ')' : ''; }
  function joinLabel(t) { var d = new Date(t || ''); return isNaN(d) ? '' : 'عضو منذ ' + d.toLocaleDateString('ar', { month: 'long', year: 'numeric' }); }
  function repParts(sp, full) {
    var a = [];
    if (sp.rating && sp.rating.total) a.push(rateLabel(sp.rating));
    if (sp.release_min != null) a.push(relLabel(sp.release_min));
    if (full && sp.trades_30d) a.push(sp.trades_30d + ' صفقة آخر 30 يوماً');
    if (full && sp.joined_at) a.push(joinLabel(sp.joined_at));
    return a;
  }
  // شارة الحساب الجديد: تنبّه الطرف الآخر أن هذه أول صفقاته (أو من أوائلها)
  function newBadge(t) {
    return el('span', 'font-size:11px;font-weight:600;padding:2px 7px;border-radius:999px;background:var(--warn-bg);color:var(--warn);border:1px solid var(--warn-bd);white-space:nowrap', Number(t) > 0 ? 'حساب جديد' : 'أول صفقة');
  }
  function offerMax(o) {
    var mx = Math.min(Number(o.max_usdt), Number(o.available_usdt));
    return isNewTrader(buyerTradesOf(o)) ? Math.min(mx, newBuyerMax()) : mx;
  }
  async function openBuy(prefill) {
    var o = state.p2p.offer, sp = o.seller_profile || {}, sell = o.side === 'buy';
    if (sell) {
      // البيع لإعلان شراء يتطلب التوثيق (لتستلم على حسابك الموثّق في بنكك)
      if (!(await ensureProfile())) return;
      var pf = state.p2p.me.profile;
      if (pf.verify_status !== 'approved') { try { state.p2p.me = await fetchMe(true); renderMe(); pf = state.p2p.me.profile; } catch (e) {} }
      if (pf.verify_status !== 'approved') { toast('وثّق حسابك أولاً لتبيع', true); openVerify(); return; }
      $('buy-sellnote').hidden = false;
      // رصيدك أنت كبائع (من الشبكة مباشرة، بدون الخادم)
      state.p2p.myBal = null; $('buy-mybal').hidden = false; $('buy-mybal').className = 'note ok'; $('buy-mybal').firstChild.textContent = 'جارٍ فحص رصيدك…';
      // التداول على BNB Smart Chain فقط: نقرأ رصيدك من هذه الشبكة (وليس من TRON)
      core.evmBalances().then(function (eb) {
        if (!eb) throw new Error('EVM_NETWORK');
        state.evmBal = eb;
        var u = evmUnits('bsc', 'USDT'), nb = evmUnits('bsc', EVM.bsc.native);
        state.p2p.myBal = { usdt: Number(WalletCore.fromUnits(u == null ? 0n : u, evmDec('bsc', 'USDT'))), bnb: Number(WalletCore.fromUnits(nb == null ? 0n : nb, 18)) };
        calcBuy();
      }).catch(function () { $('buy-mybal').hidden = true; });
    } else {
      // الشراء من إعلان بيع يتطلب التوثيق: البائع يرى اسمك الموثّق ويطابقه باسم المحوِّل في بنكك قبل أن يحرّر
      if (!(await ensureProfile())) return;
      var bpf = state.p2p.me.profile;
      if (bpf.verify_status !== 'approved') { try { state.p2p.me = await fetchMe(true); renderMe(); bpf = state.p2p.me.profile; } catch (e) {} }
      if (bpf.verify_status !== 'approved') { toast('وثّق حسابك أولاً لتشتري', true); openVerify(); return; }
      $('buy-sellnote').hidden = false;
      $('buy-mybal').hidden = true; state.p2p.myBal = null;
    }
    $('buy-title').textContent = sell ? 'بيع USDT' : 'شراء USDT';
    // طريقة الدفع: الاختيار + كل النصوص اللي فيها اسم الطريقة
    renderBuyPm(o, sell); buyPmTexts(o, sell);
    $('buy-recv-l').textContent = sell ? 'يستلم المشتري' : 'ستستلم في محفظتك';
    $('buy-go').textContent = sell ? 'فتح طلب البيع' : 'فتح الطلب';
    $('buy-go').classList.toggle('btn-sell', sell);
    var box = $('buy-offer'); box.textContent = '';
    var who = el('div', 'display:flex;align-items:center;gap:12px');
    who.appendChild(el('span', 'width:44px;height:44px;flex-shrink:0;border-radius:50%;background:var(--ok-bg);color:var(--ac);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:18px', (sp.nickname || '؟').charAt(0)));
    var wi = el('div', 'display:flex;flex-direction:column;gap:3px;min-width:0;flex-grow:1');
    var nm = el('div', 'display:flex;align-items:center;gap:6px;min-width:0');
    nm.appendChild(el('b', 'font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', sp.nickname || (sell ? 'مشترٍ' : 'بائع')));
    if (sp.verified) { var vb = el('span', null, 'موثّق ✓'); vb.className = 'vbadge'; nm.appendChild(vb); }
    if (isNewTrader(sp.trades_completed)) nm.appendChild(newBadge(sp.trades_completed));
    // 1.0.31: صاحب مكان في عرض التجار الجدد
    if (o.maker_free) { var fb = el('span', null, 'بلا عمولة'); fb.className = 'fbadge'; fb.title = 'من عرض التجار الجدد'; nm.appendChild(fb); }
    wi.appendChild(nm);
    wi.appendChild(el('span', 'font-size:12px;color:var(--mu)', (sp.trades_completed || 0) + ' صفقة' + (sp.completion != null ? ' · إتمام ' + sp.completion + '%' : '') + (sp.disputes_lost ? ' · خسر ' + sp.disputes_lost + ' نزاع' : '')));
    var rp = repParts(sp, true); if (rp.length) wi.appendChild(el('span', 'font-size:12px;color:var(--mu)', rp.join(' · ')));
    who.appendChild(wi);
    who.appendChild(pmStack(SarraLogic.usableMethods(o, payOn())));
    box.appendChild(who);
    var hero = el('div'); hero.className = 'buy-hero';
    var hl = el('div', 'display:flex;flex-direction:column;gap:2px');
    hl.appendChild(el('span', 'font-size:12px;color:var(--mu)', 'السعر لكل USDT'));
    var hp = el('div', 'display:flex;align-items:baseline;gap:5px');
    hp.appendChild(el('b', 'font-size:28px;direction:ltr;letter-spacing:-.5px', fmt(o.price_sdg)));
    hp.appendChild(el('span', 'font-size:13px;color:var(--mu);font-weight:600', 'ج.س'));
    hl.appendChild(hp); hero.appendChild(hl);
    var hn = el('span', null, netLabel(o.network)); hn.className = 'ad-net' + (o.network === 'BEP20' ? ' bsc' : ''); hero.appendChild(hn);
    box.appendChild(hero);
    var maxNow = offerMax(o);
    // الوحدة في العنوان والرقم وحده تحته، فتظهر الحدود كاملة على الشاشات الضيقة (كانت تنقطع عند 360)
    var grid = el('div'); grid.className = 'stat-grid buy-stats';
    [[sell ? 'يريد شراء' : 'المتاح', 'USDT', fmt(o.available_usdt)],
     ['الحدود', 'USDT', fmt(o.min_usdt) + ' – ' + fmt(maxNow)], ['مهلة الدفع', '', o.pay_window_min + ' دقيقة'], ['عمولتك', '', 'بلا']].forEach(function (x) {
      var s = el('div'); s.className = 'stat';
      var l = s.appendChild(el('span', null, x[0])); if (x[1]) { var u = el('small', null, x[1]); l.appendChild(u); }
      var v = s.appendChild(el('b', null, x[2])); if (x[1]) v.className = 'num';
      s.setAttribute('aria-label', x[0] + ': ' + x[2] + (x[1] ? ' ' + x[1] : ''));
      grid.appendChild(s);
    });
    box.appendChild(grid);
    $('buy-sub').textContent = (sell ? 'تبيع لـ ' : 'تشتري من ') + (sp.nickname || '—') + ' · ' + fmt(o.price_sdg) + ' ج.س / USDT';
    $('buy-amt-l').textContent = sell ? 'كم USDT ستبيع؟' : 'كم USDT تريد؟';
    $('buy-range').textContent = 'بين ' + fmt(o.min_usdt) + ' و ' + fmt(maxNow);
    setBuyUnit('usdt');
    $('buy-amt').value = prefill ? String(prefill) : ''; $('buy-sdg').value = ''; $('buy-err').hidden = true; calcBuy();
    show('p2p-buy');
  }
  // رسوم شبكة بـ USDT: صفر لكل صفقات العقد الذكي (الإعلانات والطلبات الجديدة؛ الغاز على المُمرِّر والبائع بـ BNB).
  // الرقم القديم يبقى للطلبات القديمة عبر OxaPay فقط (طلب له status بلا escrow عقد)
  function netFeeOf(o) {
    var old = o && o.status && !(o.escrow && o.escrow.kind === 'contract');
    if (!old && o && o.network === 'BEP20') return 0;
    return o && o.network === 'BEP20' ? (state.p2p.netFeeBep != null ? state.p2p.netFeeBep : 0.3) : (state.p2p.netFee || 1);
  }
  function netLabel(n) { return n === 'BEP20' ? 'BNB Chain' : 'TRON'; }
  function calcBuy() {
    var o = state.p2p.offer; if (!o) return;
    var v = 0; try { v = Number(WalletCore.fromUnits(WalletCore.toUnitsFloor($('buy-amt').value, 6), 6)); } catch (e) {}
    var ok = v >= Number(o.min_usdt) && v <= offerMax(o);
    var net = netFeeOf(o);
    // العمولة على صاحب الإعلان فقط: من يشتري من إعلان بيع لا يدفع عمولة (يدفعها البائع)، وفي إعلان الشراء تُخصم من صاحبه المشتري
    var bps = o.side === 'buy' && !o.maker_free ? (state.p2p.feeBps || 50) : 0;
    var fee = Math.round((Math.floor(v * bps / 10000 * 1e6) / 1e6 + net) * 1e6) / 1e6;
    $('buy-total').textContent = v ? fmt(v * o.price_sdg) + ' ج.س' : '—';
    $('buy-conv').textContent = v ? (state.p2p.buyUnit === 'sdg' ? '≈ ' + fmt(v, 6) + ' USDT' : '≈ ' + fmt(v * o.price_sdg) + ' ج.س') : '—';
    var inRange = !v || ok; $('buy-range').style.color = inRange ? '' : 'var(--err)';
    var bf = $('buy-fee'); bf.textContent = v ? fmt(fee, 6) + ' USDT' : '—';
    if (v) bf.appendChild(el('small', 'display:block;font-size:11px;font-weight:400;color:var(--mu)', (bps ? (bps / 100) + '% عمولة صاحب الإعلان' : 'بلا عمولة عليك') + (net ? ' + ' + net + ' رسوم الشبكة' : '')));
    $('buy-recv').textContent = v ? fmt(v - fee, 6) + ' USDT' : '—';
    // البيع لإعلان شراء: أنت البائع، فنتحقق من رصيدك قبل فتح الطلب برسالة موجهة لك
    var mb = state.p2p.myBal;
    if (o.side === 'buy' && mb) {
      var lowU = v > 0 && mb.usdt < v, lowT = Number(mb.bnb) < Number(MIN_BNB);
      $('buy-mybal').className = 'note ' + (lowU || lowT ? 'err' : 'ok');
      $('buy-mybal').firstChild.textContent = 'رصيدك على BNB Chain: ' + fmt(mb.usdt) + ' USDT · ' + fmt(mb.bnb, 5) + ' BNB' +
        (lowU ? ' — لتبيع ' + fmt(v) + ' USDT تحتاجها في محفظتك على BNB Chain أولاً' : lowT ? ' — تحتاج ' + MIN_BNB + ' BNB على الأقل لرسوم الإيداع في الضمان' : '');
      if (lowU || lowT) ok = false;
    }
    if (!buyPmReady()) ok = false; // البيع بطريقة ما عندك فيها رقم: أضفه أولاً
    $('buy-go').disabled = !ok;
  }
  $('buy-amt').oninput = calcBuy;
  function setBuyUnit(u) {
    state.p2p.buyUnit = u;
    document.querySelectorAll('[data-unit]').forEach(function (b) { b.classList.toggle('on', b.dataset.unit === u); });
    $('buy-amt').hidden = u !== 'usdt'; $('buy-sdg').hidden = u !== 'sdg';
    $('buy-unit-l').textContent = u === 'usdt' ? 'USDT' : 'ج.س';
    var o = state.p2p.offer, v = amtNum('buy-amt');
    if (u === 'sdg' && o) $('buy-sdg').value = v ? String(Math.round(v * o.price_sdg * 100) / 100) : '';
    calcBuy();
  }
  document.querySelectorAll('[data-unit]').forEach(function (b) { b.onclick = function () { setBuyUnit(b.dataset.unit); }; });
  // الإدخال بالجنيه: نحوّله إلى USDT (بدقة 6 خانات، للأسفل حتى لا يتجاوز المبلغ)
  $('buy-sdg').oninput = function () {
    var o = state.p2p.offer;
    // نفس قواعد مبالغ USDT: «150,000» = مئة وخمسون ألفاً (كانت تُقرأ 150.000 = 150 جنيهاً فقط)، والصيغ الملتبسة تُرفض
    var s = 0; try { s = Number(WalletCore.normAmount(this.value)) || 0; } catch (e) { s = 0; }
    $('buy-amt').value = s && o ? String(Math.floor(s / o.price_sdg * 1e6) / 1e6) : '';
    calcBuy();
  };
  $('buy-max').onclick = function () {
    var o = state.p2p.offer; if (!o) return;
    var mx = offerMax(o);
    if (o.side === 'buy' && state.p2p.myBal) mx = Math.min(mx, Math.floor(state.p2p.myBal.usdt * 1e6) / 1e6);
    $('buy-amt').value = String(mx);
    if (state.p2p.buyUnit === 'sdg') $('buy-sdg').value = String(Math.round(mx * o.price_sdg * 100) / 100);
    calcBuy();
  };
  $('buy-go').onclick = async function () {
    var btn = this; $('buy-err').hidden = true;
    if (!(await ensureProfile())) { $('buy-err').textContent = 'تعذّر تجهيز حسابك في السوق. حاول مرة أخرى'; $('buy-err').hidden = false; return; }
    btn.disabled = true;
    try {
      var r = await p2p('order.create', { offer_id: state.p2p.offer.id, amount: WalletCore.fromUnits(WalletCore.toUnitsFloor($('buy-amt').value, 6), 6), pay_method: state.p2p.buyPm || 'bankak' });
      state.p2p.cache = {}; openOrder(r.order.id, true);
    } catch (e) {
      var msg = p2pErr(e), sellToBuyer = state.p2p.offer && state.p2p.offer.side === 'buy';
      if (sellToBuyer && e.message === 'INSUFFICIENT_SELLER_USDT') {
        // البائع المنفّذ لإعلان شراء يودع الكمية فقط في عقد الضمان (بلا عمولة)
        var need = Math.ceil(Number($('buy-amt').value) * 100) / 100;
        msg = 'لإيداع ' + fmt($('buy-amt').value) + ' USDT في العقد الذكي تحتاج في محفظتك على BNB Chain ' + fmt(need) + ' USDT على الأقل (بلا عمولة عليك). أضف الفرق ثم حاول مرة أخرى.';
      }
      if (sellToBuyer && (e.message === 'SELLER_NEEDS_TRX' || e.message === 'SELLER_NEEDS_BNB')) msg = 'لتبيع تحتاج ' + MIN_BNB + ' BNB على الأقل في محفظتك على BNB Chain لدفع رسوم الإيداع في الضمان.';
      if (sellToBuyer && e.message === 'SELLER_NEEDS_BNB') msg = 'لتبيع على BNB Chain تحتاج ' + MIN_BNB + ' BNB على الأقل (أقل من 10 سنت) لرسوم الإيداع.';
      $('buy-err').textContent = msg; $('buy-err').hidden = false; btn.disabled = false;
    }
  };

  // ===== إعلان جديد =====
  state.p2p.win = 15;
  document.querySelectorAll('[data-win]').forEach(function (b) {
    b.onclick = function () { state.p2p.win = Number(b.dataset.win); document.querySelectorAll('[data-win]').forEach(function (x) { x.classList.toggle('on', x === b); }); };
  });
  $('p2p-new-btn').onclick = async function () {
    if (!(await ensureProfile())) return;
    try { state.p2p.me = await fetchMe(true); renderMe(); } catch (e) {}
    var pf = state.p2p.me && state.p2p.me.profile;
    if (!pf || pf.verify_status !== 'approved') { openVerify(); return; }
    var r = state.p2p.rate, rg = state.p2p.range;
    $('new-err').hidden = true;
    if (!r || !r.sdg_per_usdt || !rg) { toast('لم يُحدَّد سعر الصرف بعد. حاول لاحقاً', true); return; }
    $('new-payee').textContent = pf.full_name + ' · ' + (pf.bankak_account || '');
    state.p2p.newPm = null; state.p2p.bal = null; setNewSide(state.p2p.tab === 'market' ? 'buy' : 'sell'); // النموذج يتبع التبويب: «أريد البيع» ← إعلان بيع، «أريد الشراء» ← إعلان شراء
    $('new-price').value = String(r.sdg_per_usdt);
    $('new-range').textContent = 'السعر المرجعي ' + fmt(r.sdg_per_usdt) + ' ج.س · المسموح من ' + fmt(rg.min) + ' إلى ' + fmt(rg.max);
    var mw = state.p2p.me && state.p2p.me.max_window || 60;
    document.querySelectorAll('[data-win]').forEach(function (x) { x.hidden = Number(x.dataset.win) > mw; });
    if (state.p2p.win > mw) { state.p2p.win = 15; document.querySelectorAll('[data-win]').forEach(function (x) { x.classList.toggle('on', x.dataset.win === '15'); }); }
    var pnOn = document.querySelector('[data-pnet].on'); if (pnOn) pnOn.click(); // نص الإيداع يتبع الشبكة
    renderNewPromo();
    show('p2p-new');
  };
  $('new-price').oninput = function () {
    var rg = state.p2p.range, v = amtNum('new-price');
    $('new-range').style.color = rg && v && (v < rg.min || v > rg.max) ? 'var(--err)' : '';
  };
  async function loadSellerBalance() {
    var n = $('new-bal'); n.className = 'ni-row ni-bal wait'; n.firstChild.textContent = 'جارٍ فحص رصيدك…'; state.p2p.bal = null;
    try {
      var bep = state.p2p.newNet === 'BEP20';
      var b = await p2p('balance.check', { network: state.p2p.newNet });
      state.p2p.bal = b;
      var low = bep ? Number(b.bnb) < Number(b.min_bnb || MIN_BNB) : Number(b.trx) < 15;
      n.className = 'ni-row ni-bal ' + (low || Number(b.usdt) < (state.p2p.minTrade || 10) ? 'err' : 'ok');
      n.firstChild.textContent = bep
        ? 'رصيدك على BNB Chain: ' + fmt(b.usdt) + ' USDT · ' + b.bnb + ' BNB · يمكنك عرض حتى ' + sellable(b) + ' USDT (بعد عمولتك ' + feePct(b) + ')' + (low ? ' — تحتاج ' + (b.min_bnb || MIN_BNB) + ' BNB على الأقل للرسوم (أقل من 10 سنت)' : '')
        : 'رصيدك على TRON: ' + fmt(b.usdt) + ' USDT · ' + fmt(b.trx) + ' TRX' + (low ? ' — تحتاج 15 TRX على الأقل للرسوم' : '');
    } catch (e) { n.className = 'ni-row ni-bal err'; n.firstChild.textContent = p2pErr(e); }
  }
  state.p2p.newSide = 'sell'; state.p2p.newNet = 'BEP20';
  document.querySelectorAll('[data-pnet]').forEach(function (b) {
    b.onclick = function () {
      state.p2p.newNet = b.dataset.pnet;
      document.querySelectorAll('[data-pnet]').forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on ? 'true' : 'false'); });
      renderNewPromo();
      showCap();
      state.p2p.bal = null; if (state.p2p.newSide === 'sell') loadSellerBalance();
    };
  });
  function setNewSide(s) {
    state.p2p.newSide = s;
    document.querySelectorAll('#new-side [data-side]').forEach(function (b) { var on = b.dataset.side === s; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
    var buy = s === 'buy';
    $('new-bal').hidden = buy; $('new-payee-card').hidden = buy && payOn().length < 2; $('new-sellnote').hidden = buy;
    renderNewPm(); $('new-buynote').hidden = !buy; $('new-all').hidden = buy; showCap();
    $('new-go').textContent = buy ? 'نشر إعلان الشراء' : 'نشر إعلان البيع';
    if (!buy && !state.p2p.bal) loadSellerBalance();
  }
  // BUG-008: المحدِّد محصور في نموذج الإعلان؛ كان [data-side] العام يلتقط تبويبي الشراء/البيع في شاشة التداول ويستبدل معالجهما
  document.querySelectorAll('#new-side [data-side]').forEach(function (b) { b.onclick = function () { setNewSide(b.dataset.side); }; });
  $('new-change-acct').onclick = async function () {
    if (kycV2()) return openPmSheet('bankak', function () { var pf = state.p2p.me.profile; $('new-payee').textContent = pf.full_name + ' · ' + (pf.bankak_account || ''); renderNewPm(); });
    if (!(await askConfirm('تغيير حساب بنكك يتطلب مراجعة جديدة لبياناتك، وتتوقف إعلاناتك الحالية حتى يُقبل الطلب. متابعة؟'))) return;
    openVerify(false, true);
  };
  // كل صفقات P2P الجديدة عبر العقد الذكي على BNB Chain (1.0.23)
  // سبب توقف الإعلان: admin (الإدارة أو الحساب)، funds (نفد الرصيد تلقائياً)، أو none (أوقفه صاحبه أو اكتملت كميته)
  function adStopKind(o) { var r = o && o.stop_reason; return !r ? 'none' : /^نفد رصيد USDT/.test(r) ? 'funds' : 'admin'; }
  function escrowIsContract() { return !!(state.p2p.me && state.p2p.me.escrow === 'contract'); }
  // أقصى كمية يمكن عرضها: الخادم يحسبها (max_sell): الكمية + عمولة صاحب الإعلان، ولا تتعدى حد عقد الضمان.
  // خادم قديم بلا max_sell: نحسبها هنا بنفس القاعدة
  function sellable(b) {
    if (b && b.max_sell != null) return String(Number(b.max_sell));
    var v = Math.floor(Number(b && b.usdt) / 1.005 * 100) / 100, cap = escCap();
    return String(cap !== null && cap < v ? cap : v);
  }
  // حد العقد لأكبر صفقة: نعرضه تحت حقل «أكبر صفقة» (لإعلان البيع بعد العمولة، ولإعلان الشراء الحد كاملاً)
  function showCap() {
    var m = state.p2p.me || {}, buy = state.p2p.newSide === 'buy';
    var v = buy ? m.escrow_max : (m.escrow_max_sell != null ? m.escrow_max_sell : m.escrow_max);
    var n = $('new-cap'); if (!n) return;
    n.hidden = !(v != null && Number(v) > 0);
    if (!n.hidden) n.textContent = 'حد الأمان في عقد الضمان: أكبر صفقة ' + fmt(v) + ' USDT. اتركه فاضي لتكون أكبر صفقة = الكمية كلها.';
  }
  function feePct(b) { return String(Number(b && b.sell_fee_bps != null ? b.sell_fee_bps : 50) / 100) + '%'; }
  $('new-all').onclick = function () { if (state.p2p.bal) { var v = sellable(state.p2p.bal); $('new-amount').value = v; } };
  $('new-go').onclick = async function () {
    var btn = this; $('new-err').hidden = true; btn.disabled = true;
    var bad = null, num = function (id) { if (!$(id).value.trim()) return '0'; try { return WalletCore.fromUnits(WalletCore.toUnitsFloor($(id).value, 6), 6); } catch (e) { bad = bad || e; return '0'; } };
    var vals = { price_sdg: num('new-price'), amount_usdt: num('new-amount'), min_usdt: num('new-min'), max_usdt: num('new-max')};
    // «أكبر صفقة» اختياري: فاضي = الكمية كلها، ولا يتعدى الكمية
    if (Number(vals.max_usdt) <= 0 || Number(vals.max_usdt) > Number(vals.amount_usdt)) vals.max_usdt = vals.amount_usdt;
    var capV = state.p2p.newSide === 'buy' ? (state.p2p.me || {}).escrow_max : escCap();
    if (!bad && capV != null && Number(capV) > 0 && Number(vals.max_usdt) > Number(capV)) {
      $('new-err').textContent = 'أكبر صفقة لا تتعدى حد الأمان في عقد الضمان: ' + fmt(capV) + ' USDT. اكتب «أكبر صفقة» ' + fmt(capV) + ' أو أقل (الكمية الكلية ممكن تكون أكبر).';
      $('new-err').hidden = false; btn.disabled = false; return;
    }
    // رقم ملتبس مثل «2,5»: نشرح السبب بدل إرسال 0 للخادم فيرفضه برسالة عامة
    if (bad) { $('new-err').textContent = WalletCore.errorText(bad); $('new-err').hidden = false; btn.disabled = false; return; }
    // لا إعلان بدون حساب دفع محفوظ في كل طريقة مختارة (الخادم يرفضه أيضاً)
    var own = myOwned(), pms = state.p2p.newPm || [];
    if (!pms.length || pms.some(function (m) { return own.indexOf(m) < 0; })) { $('new-err').textContent = own.length ? 'اختر طريقة دفع محفوظة عندك، أو أضف حسابك في الطريقة دي أولاً' : 'أضف حساب دفع أولاً (بنكك أو برافو أو أوكاش أو فوري) عشان تقدر تنشر إعلان'; $('new-err').hidden = false; btn.disabled = false; if (!own.length) $('new-pm-need').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    try {
      var cr = await p2p('offer.create', {
        price_sdg: vals.price_sdg, amount_usdt: vals.amount_usdt, min_usdt: vals.min_usdt, max_usdt: vals.max_usdt,
        pay_window_min: state.p2p.win, side: state.p2p.newSide, network: state.p2p.newNet, pay_methods: pms
      });
      state.p2p.cache = {};
      // أول إعلان حجز مكاناً في عرض التجار الجدد: نافذة تهنئة، ونحدّث الحساب ليظهر المكان والإعفاء فوراً
      if (cr && cr.promo) { openPromoSheet(cr.promo); fetchMe(true).then(function (m) { state.p2p.me = m; renderMe(); }).catch(function () {}); }
      else toast('تم نشر الإعلان');
      state.p2p.tab = 'mine';
      document.querySelectorAll('[data-p2ptab]').forEach(function (x) { x.classList.toggle('on', x.dataset.p2ptab === 'mine'); });
      resetTo('p2p');
    } catch (e) {
      var em = p2pErr(e);
      // إعلان بيع أكبر من الرصيد: نذكر أقصى كمية ممكنة بعد العمولة ورسوم الضمان بدل رسالة عامة
      if (e && e.message === 'INSUFFICIENT_SELLER_USDT' && state.p2p.newSide === 'sell' && state.p2p.bal)
        em = 'رصيدك من USDT أقل من الكمية المعروضة مع عمولتك ' + feePct(state.p2p.bal) + ' ورسوم الضمان. أقصى ما تقدر تعرضه ' + fmt(sellable(state.p2p.bal)) + ' USDT، اضغط «بيع الكل»';
      $('new-err').textContent = em; $('new-err').hidden = false;
    }
    btn.disabled = false;
  };

