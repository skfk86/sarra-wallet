/*
 * صُرّة — نواة المحفظة (غير احتجازية)
 * - المفتاح الخاص لا يغادر الجهاز أبداً
 * - كلمات الاسترجاع تُشفَّر برمز PIN (PBKDF2 + AES-GCM) قبل التخزين
 * - التخزين المشفّر في Preferences الخاصة بالتطبيق (النسخ الاحتياطي التلقائي معطّل)
 */
(function (root) {
  'use strict';

  // ===== إعدادات الشبكة =====
  var NETWORKS = {
    mainnet: {
      fullHost: 'https://api.trongrid.io',
      altHosts: ['https://tron-rpc.publicnode.com'], // احتياط للقراءة إن ضغطت TronGrid المجانية (429)
      usdt: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
      explorer: 'https://tronscan.org/#/transaction/',
      // SunSwap V2 — يُتحقق منه وقت التشغيل: router.WETH() يجب أن يساوي wtrx
      // تم التحقق على الشبكة الرئيسية (2026-10-23): WETH() يعيد wtrx، وgetAmountsOut يعمل
      swap: { router: 'TKzxdSv2FZKQrEqkKVgp5DcwEXBEKMg2Ax', wtrx: 'TNUC9Qb1rRpS5CbWLmNMxXBjyFoydXjWFR' }
    },
    // شبكة اختبار مجانية — استخدمها أثناء التطوير
    nile: {
      fullHost: 'https://nile.trongrid.io',
      usdt: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf',
      explorer: 'https://nile.tronscan.org/#/transaction/'
    }
  };

  // ===== الشبكات المتوافقة مع EVM (من نفس الكلمات الـ12) =====
  // خوادم عامة مجانية؛ كل هاتف يتصل مباشرة بحده الخاص، ونجرّب التالي إن فشل الأول
  // قيمة صفر دائماً «غبار»، والوارد أقل من 0.001 من عملة مستقرة كذلك (لا أحد يرسل عُشر سنت إلا لتسميم السجل)
  var STABLES = { USDT: 1, USDC: 1, DAI: 1, FDUSD: 1 };
  function isDust(value, incoming, dec) {
    var u; try { u = BigInt(value); } catch (e) { return true; }
    if (u <= 0n) return true;
    return !!incoming && u * 1000n < 10n ** BigInt(dec || 6);
  }
  var EVM_CHAINS = {
    bsc: {
      id: 56, name: 'BNB Chain', short: 'BEP20', native: 'BNB', color: '#F0B90B', explorer: 'https://bscscan.com',
      rpcs: ['https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com', 'https://bsc-dataseed1.defibit.io'],
      // العناوين مُتحقق منها من سجل LI.FI (2026-10-30). لا تُضف عقداً دون التحقق من عنوانه
      tokens: [{ sym: 'USDT', addr: '0x55d398326f99059fF775485246999027B3197955', dec: 18 },
               { sym: 'USDC', addr: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', dec: 18 },
               { sym: 'FDUSD', addr: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409', dec: 18 },
               { sym: 'DAI', addr: '0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3', dec: 18 },
               { sym: 'BTC', addr: '0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c', dec: 18 },
               { sym: 'ETH', addr: '0x2170Ed0880ac9A755fd29B2688956BD959F933F8', dec: 18 },
               { sym: 'XRP', addr: '0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE', dec: 18 },
               { sym: 'SOL', addr: '0x570A5D26f7765Ecb712C0924E4De545B89fD43dF', dec: 18 },
               { sym: 'DOGE', addr: '0xbA2aE424d960c26247Dd6c32edC70B295c744C43', dec: 8 },
               { sym: 'ADA', addr: '0x3EE2200Efb3400fAbB9AacF31297cBdD1d435D47', dec: 18 },
               { sym: 'TRX', addr: '0xCE7de646e7208a4Ef112cb6ed5038FA6cC6b12e3', dec: 6 },
               { sym: 'LINK', addr: '0xF8A0BF9cF54Bb92F17374d9e9A321E6a111a51bD', dec: 18 },
               { sym: 'CAKE', addr: '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', dec: 18 },
               { sym: 'SHIB', addr: '0x2859e4544C4bB03966803b044A93563Bd2D0DD4D', dec: 18 },
               // Binance-Peg (2026-11-06، bitquery/coinmarketcap): ليُشترى PEPE وUNI وAAVE على BNB Chain برسوم زهيدة بدل Ethereum
               { sym: 'PEPE', addr: '0x25d887Ce7a35172C62FeBFD67a1856F20FaEbB00', dec: 18 },
               { sym: 'UNI', addr: '0xBf5140A22578168FD562DCcF235E5D43A02ce9B1', dec: 18 },
               { sym: 'AAVE', addr: '0xfb6115445Bff7b52FeB98650C87f44907E58f802', dec: 18 }]
    },
    eth: {
      id: 1, name: 'Ethereum', short: 'ERC20', native: 'ETH', color: '#627EEA', explorer: 'https://etherscan.io',
      rpcs: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://eth.llamarpc.com', 'https://1rpc.io/eth'],
      tokens: [{ sym: 'USDT', addr: '0xdAC17F958D2ee523a2206206994597C13D831ec7', dec: 6 },
               { sym: 'USDC', addr: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', dec: 6 },
               { sym: 'DAI', addr: '0x6B175474E89094C44Da98b954EedeAC495271d0F', dec: 18 },
               { sym: 'BTC', addr: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', dec: 8 },
               { sym: 'LINK', addr: '0x514910771AF9Ca656af840dff83E8264EcF986CA', dec: 18 },
               { sym: 'UNI', addr: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', dec: 18 },
               { sym: 'AAVE', addr: '0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9', dec: 18 },
               { sym: 'SHIB', addr: '0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE', dec: 18 },
               { sym: 'PEPE', addr: '0x6982508145454Ce325dDbE47a25d4ec3d2311933', dec: 18 }]
    },
    polygon: {
      id: 137, name: 'Polygon', short: 'Polygon', native: 'POL', color: '#8247E5', explorer: 'https://polygonscan.com',
      minTipGwei: 30, // Polygon يرفض أي معاملة بإكرامية أقل من 25 gwei (ethers يقترح 1.5 افتراضياً)
      rpcs: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org', 'https://1rpc.io/matic', 'https://polygon.llamarpc.com'], // polygon-rpc.com صار يطلب مفتاحاً (401)
      tokens: [{ sym: 'USDT', addr: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', dec: 6 },
               { sym: 'USDC', addr: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', dec: 6 },
               { sym: 'DAI', addr: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063', dec: 18 },
               { sym: 'BTC', addr: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', dec: 8 },
               { sym: 'ETH', addr: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', dec: 18 },
               { sym: 'LINK', addr: '0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39', dec: 18 },
               { sym: 'AAVE', addr: '0xD6DF932A45C0f255f85145f286eA0b292B21C90B', dec: 18 }]
    }
  };
  var EVM_PATH = "m/44'/60'/0'/0/0";
  // عقد ضمان P2P المعتمد على BNB Chain الحقيقية (فارغ = غير مفعّل بعد؛ يُضاف بعد التدقيق والنشر)
  var ESCROW_PINNED = { 56: '' };
  var ERC20_IFACE_ABI = ['function balanceOf(address) view returns (uint256)', 'function transfer(address,uint256) returns (bool)', 'function allowance(address,address) view returns (uint256)', 'function approve(address,uint256) returns (bool)'];
  function E() { return root.ethers || null; }
  function evmFromMnemonic(mnemonic) {
    var ethers = E(); if (!ethers) return null;
    var w = ethers.HDNodeWallet.fromPhrase(normalizeMnemonic(mnemonic), undefined, EVM_PATH);
    return { address: w.address, privateKey: w.privateKey };
  }

  var USDT_DECIMALS = 6;
  var TRX_DECIMALS = 6;
  var PBKDF2_ITERATIONS = 600000;
  var VAULT_KEY = 'sarra.vault.v1';
  var GUARD_KEY = 'sarra.pinguard.v1'; // عدد المحاولات الخاطئة ووقت انتهاء الحظر (يبقى بعد إعادة التشغيل)
  var DERIVATION_PATH = "m/44'/195'/0'/0/0";
  var FEE_LIMIT_SUN = 100000000; // أقصى 100 TRX رسوم للمعاملة الواحدة

  // وصف الدوال (ABI) مضمّن في التطبيق: عقد SunSwap لا ينشر وصفه على الشبكة،
  // والتضمين يوفّر طلباً إضافياً للشبكة في كل عملية
  var TRC20_ABI = [
    { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'who', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] },
    { type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'value', type: 'uint256' }], outputs: [{ name: '', type: 'bool' }] },
    { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' }], outputs: [{ name: '', type: 'bool' }] },
    { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] }
  ];
  // إعادة المحاولة عند رفض TronGrid المؤقت (429 / حد الطلبات / انقطاع لحظي) مع انتظار متزايد
  function isTransient(e) {
    var s = String((e && (e.message || e.code || e.status)) || e || '') + ' ' + String(e && e.response && e.response.status || '');
    return /429|rate|limit|timeout|network|fetch|ECONN|socket|503|502|Failed to fetch/i.test(s);
  }
  // TronWeb يعيد العنوان بصيغ مختلفة حسب الإصدار: base58، أو hex بـ 41، أو 0x، أو 40 خانة
  function normalizeAddress(tw, v) {
    if (Array.isArray(v)) v = v[0];
    var s = String(v || '');
    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return s;
    s = s.replace(/^0x/i, '');
    if (/^[0-9a-fA-F]{40}$/.test(s)) s = '41' + s;
    if (/^41[0-9a-fA-F]{40}$/.test(s)) return tw.address.fromHex(s);
    return '';
  }

  var ROUTER_ABI = [
    { type: 'function', name: 'WETH', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] },
    { type: 'function', name: 'getAmountsOut', stateMutability: 'view', inputs: [{ name: 'amountIn', type: 'uint256' }, { name: 'path', type: 'address[]' }], outputs: [{ name: 'amounts', type: 'uint256[]' }] },
    { type: 'function', name: 'swapExactETHForTokens', stateMutability: 'payable', inputs: [{ name: 'amountOutMin', type: 'uint256' }, { name: 'path', type: 'address[]' }, { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' }], outputs: [{ name: 'amounts', type: 'uint256[]' }] },
    { type: 'function', name: 'swapExactTokensForETH', stateMutability: 'nonpayable', inputs: [{ name: 'amountIn', type: 'uint256' }, { name: 'amountOutMin', type: 'uint256' }, { name: 'path', type: 'address[]' }, { name: 'to', type: 'address' }, { name: 'deadline', type: 'uint256' }], outputs: [{ name: 'amounts', type: 'uint256[]' }] }
  ];

  var subtle = root.crypto && root.crypto.subtle;
  var enc = new TextEncoder();
  var dec = new TextDecoder();

  // ===== أدوات =====
  function b64(bytes) {
    var s = '';
    var arr = new Uint8Array(bytes);
    for (var i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
    return root.btoa ? root.btoa(s) : Buffer.from(s, 'binary').toString('base64');
  }
  function unb64(str) {
    var s = root.atob ? root.atob(str) : Buffer.from(str, 'base64').toString('binary');
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function randomBytes(n) {
    var a = new Uint8Array(n);
    root.crypto.getRandomValues(a);
    return a;
  }

  // تحويل "12.5" إلى وحدات صحيحة بدون أخطاء الأرقام العشرية
  // تطبيع المبلغ: الأرقام العربية والفاصلة العشرية «٫». الفاصلة «,» أو «،» تُقبل فقط فاصلاً للآلاف بشكل صحيح (1,000.5)،
  // لأن «1,5» قد يقصد بها 1.5 فتصبح 15 — أي مبلغ مضاعفاً عشر مرات. الحالات الملتبسة تُرفض
  function normAmount(v) {
    var s = String(v).trim().replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x660); }).replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x6F0); }).replace(/٫/g, '.').replace(/\s/g, '').replace(/،/g, ',');
    if (s.indexOf(',') >= 0) { if (!/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) throw new Error('INVALID_AMOUNT'); s = s.replace(/,/g, ''); }
    return s;
  }
  function toUnits(amountStr, decimals) {
    var s = normAmount(amountStr);
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('INVALID_AMOUNT');
    var parts = s.split('.');
    var frac = (parts[1] || '');
    if (frac.length > decimals) throw new Error('TOO_MANY_DECIMALS');
    frac = (frac + '000000000000000000').slice(0, decimals);
    var units = BigInt(parts[0]) * (10n ** BigInt(decimals)) + BigInt(frac || '0');
    if (units <= 0n) throw new Error('INVALID_AMOUNT');
    return units;
  }
  // نفس toUnits لكن تقصّ الخانات الزائدة (تقريب للأسفل دائماً) فلا يتجاوز المبلغ المرسَل ما كتبه المستخدم أو رصيده.
  // إن صار المبلغ صفراً بعد القص يُرفض برسالة "المبلغ صغير جداً".
  function toUnitsFloor(amountStr, decimals) {
    var s = normAmount(amountStr);
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error('INVALID_AMOUNT');
    var parts = s.split('.');
    var frac = (parts[1] || '').slice(0, decimals);
    frac = (frac + '000000000000000000000000').slice(0, decimals);
    var units = BigInt(parts[0]) * (10n ** BigInt(decimals)) + BigInt(frac || '0');
    if (units <= 0n) {
      var nonZero = /[1-9]/.test(s.replace('.', ''));
      throw new Error(nonZero ? 'AMOUNT_TOO_SMALL' : 'INVALID_AMOUNT');
    }
    return units;
  }
  function fromUnits(units, decimals) {
    var u = BigInt(units);
    var base = 10n ** BigInt(decimals);
    var whole = u / base;
    var frac = (u % base).toString().padStart(decimals, '0').replace(/0+$/, '');
    return frac ? whole.toString() + '.' + frac : whole.toString();
  }
  function formatAmount(units, decimals, maxFrac) {
    var n = Number(fromUnits(units, decimals));
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: maxFrac == null ? 2 : maxFrac });
  }

  // ===== التشفير برمز PIN =====
  async function deriveKey(pin, salt) {
    var base = await subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }
  // v2: كلمة المرور = PIN + سرّ عشوائي 256-bit محفوظ في Android Keystore (لا يمكن استخراجه من الجهاز).
  // من ينسخ ملفات التطبيق لا يستطيع تجربة المليون احتمال لرمز PIN خارج الهاتف، لأن السرّ ليس معه.
  function secretPass(pin, dk) { return dk ? pin + '\u0000' + dk : pin; }
  async function encryptSecret(secret, pin, dk) {
    var salt = randomBytes(16);
    var iv = randomBytes(12);
    var key = await deriveKey(secretPass(pin, dk), salt);
    var ct = await subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(secret));
    var box = { v: dk ? 2 : 1, kdf: 'PBKDF2-SHA256', it: PBKDF2_ITERATIONS, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
    if (dk) box.dk = 1;
    return box;
  }
  async function decryptSecret(box, pin, dk) {
    if (box.dk && !dk) throw new Error('DEVICE_KEY_LOST');
    try {
      var salt = unb64(box.salt);
      var key = await subtle.importKey('raw', enc.encode(secretPass(pin, box.dk ? dk : null)), 'PBKDF2', false, ['deriveKey']).then(function (base) {
        return subtle.deriveKey(
          { name: 'PBKDF2', salt: salt, iterations: box.it || PBKDF2_ITERATIONS, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
        );
      });
      var pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
      return dec.decode(pt);
    } catch (e) {
      throw new Error('WRONG_PIN');
    }
  }

  // ===== التخزين =====
  // البيانات مشفّرة برمز PIN قبل التخزين، فتُحفظ في Preferences (ملف خاص بالتطبيق)
  // ثم localStorage في المتصفح، ثم ذاكرة مؤقتة للاختبار
  var memoryStore = {};
  function storage() {
    var P = root.Capacitor && root.Capacitor.Plugins;
    if (P && P.Preferences && typeof P.Preferences.get === 'function') {
      return {
        get: function (k) { return P.Preferences.get({ key: k }).then(function (r) { return r.value; }); },
        set: function (k, v) { return P.Preferences.set({ key: k, value: v }); },
        remove: function (k) { return P.Preferences.remove({ key: k }); }
      };
    }
    try {
      if (root.localStorage) {
        return {
          get: async function (k) { return root.localStorage.getItem(k); },
          set: async function (k, v) { root.localStorage.setItem(k, v); },
          remove: async function (k) { root.localStorage.removeItem(k); }
        };
      }
    } catch (e) {}
    return {
      get: async function (k) { return memoryStore[k] == null ? null : memoryStore[k]; },
      set: async function (k, v) { memoryStore[k] = v; },
      remove: async function (k) { delete memoryStore[k]; }
    };
  }

  // ===== TronWeb =====
  function TronWebClass() {
    var g = root.TronWeb;
    if (!g) throw new Error('TRONWEB_NOT_LOADED');
    return g.TronWeb || g;
  }

  function normalizeMnemonic(m) {
    // يقبل الكلمات مفصولة بمسافات أو فواصل (, ، ;) أو أسطر جديدة، ويتجاهل الترقيم
    return String(m).toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  }

  function accountFromMnemonic(mnemonic) {
    var TW = TronWebClass();
    var acc = TW.fromMnemonic(normalizeMnemonic(mnemonic), DERIVATION_PATH);
    var pk = String(acc.privateKey).replace(/^0x/, '');
    var evm = null; try { evm = evmFromMnemonic(mnemonic); } catch (e) {}
    return { address: acc.address, privateKey: pk, evm: evm };
  }

  // ===== كائن المحفظة =====
  // رسوم EIP-1559 آمنة: إكرامية لا تقل عن حد الشبكة (Polygon)، وسقف يكفي ضعف الرسوم الأساسية.
  // تعيد حقول الرسوم للمعاملة، وprice = أقصى سعر غاز للتحقق من كفاية الرصيد
  async function evmFees(p, c) {
    var gwei = 1000000000n;
    if (c.minTipGwei) {
      // Polygon: لا نستخدم getFeeData لأن ethers يستدعي فيه «محطة غاز Polygon» الخارجية (gasstation.polygon.technology)،
      // وهي محجوبة داخل التطبيق فيفشل كل شيء بـ Failed to fetch. نحسب الرسوم من الشبكة نفسها مباشرة.
      var minTip = BigInt(c.minTipGwei) * gwei, tip = minTip, base = 0n, gp = 0n;
      try { var rt = BigInt(await p.send('eth_maxPriorityFeePerGas', [])); if (rt > tip) tip = rt; } catch (e) {}
      try { var blk = await p.send('eth_getBlockByNumber', ['latest', false]); base = BigInt(blk && blk.baseFeePerGas || 0); } catch (e) {}
      if (!base) { gp = BigInt(await p.send('eth_gasPrice', [])); base = gp; } // يرمي إن تعذّر الاتصال فعلاً
      var maxP = base * 2n + tip;
      return { f: { type: 2, maxFeePerGas: maxP, maxPriorityFeePerGas: tip }, price: maxP };
    }
    // بعض الخوادم العامة (publicnode وغيرها) تعيد null لطلب الكتلة فيرمي ethers «Cannot read properties of null»
    // داخل getFeeData ويفشل النقل من أول محاولة. نجرّبها، وعند أي فشل نحسب الرسوم من الشبكة مباشرة
    var fee = null;
    try { fee = await p.getFeeData(); } catch (e) { fee = null; }
    if (!fee || (!fee.maxFeePerGas && !fee.gasPrice)) {
      var tip0 = 1n * gwei, base0 = 0n;
      try { var rt0 = BigInt(await p.send('eth_maxPriorityFeePerGas', [])); if (rt0 > 0n) tip0 = rt0; } catch (e) {}
      try { var blk0 = await p.send('eth_getBlockByNumber', ['latest', false]); base0 = BigInt(blk0 && blk0.baseFeePerGas || 0); } catch (e) {}
      if (base0) { var mx0 = base0 * 2n + tip0; return { f: { type: 2, maxFeePerGas: mx0, maxPriorityFeePerGas: tip0 }, price: mx0 }; }
      var gp0 = BigInt(await p.send('eth_gasPrice', [])); // يرمي إن تعذّر الاتصال فعلاً فينتقل للخادم التالي
      return { f: { type: 0, gasPrice: gp0 }, price: gp0 };
    }
    if (!fee.maxFeePerGas) return { f: { type: 0, gasPrice: fee.gasPrice }, price: fee.gasPrice };
    var t = BigInt(fee.maxPriorityFeePerGas || 0n), max = BigInt(fee.maxFeePerGas);
    if (max < t) max = t;
    return { f: { type: 2, maxFeePerGas: max, maxPriorityFeePerGas: t }, price: max };
  }

  // ===== حماية النقل/التبديل عبر LI.FI: دوال صافية تُختبر وحدها =====
  // القاعدة: ما لا نستطيع التحقق منه نرفضه (لا نتساهل عند غياب حقل).
  var LIFI_DIAMOND = '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae'; // LiFiDiamond على BNB Chain وEthereum وPolygon
  var TRON_LIFI_ID = 728126428, EVM_ZERO = '0x0000000000000000000000000000000000000000';
  function sameAddr(a, b) { return !!a && String(a).toLowerCase() === String(b || '').toLowerCase(); }
  function routeBad(why) { var e = new Error('ROUTE_MISMATCH'); e.raw = why; return e; }
  function bigOf(x) { try { return BigInt(x); } catch (e) { return null; } }
  // ctx: { chainId, toChainId, toIsEvm, fromAddr }
  function checkBridgeQuote(q, ctx) {
    var act = q.action || {}, ft = act.fromToken || {}, tt = act.toToken || {};
    if (bigOf(act.fromAmount) !== q.units) throw routeBad('amount');
    if (!sameAddr(ft.address, q.token.addr)) throw routeBad('fromToken');
    if (!q.toTok || !sameAddr(tt.address, q.toTok.addr)) throw routeBad('toToken');
    if (!sameAddr(act.toAddress, q.toAddr)) throw routeBad('toAddress');
    if (act.fromAddress && !sameAddr(act.fromAddress, ctx.fromAddr)) throw routeBad('fromAddress');
    if (Number(act.fromChainId) !== ctx.chainId) throw routeBad('fromChain');
    if (Number(act.toChainId) !== ctx.toChainId) throw routeBad('toChain');
    // حماية الانزلاق: نطلب 0.5%، فعرض يسمح بانزلاق أكبر من 5% (أو حد أدنى للاستلام أقل من 95% من المتوقع) يُرفض،
    // لأنه يترك الصفقة مكشوفة لمن يتلاعب بالسعر لحظة التنفيذ (sandwich) فيخسر المستخدم الفرق
    if (act.slippage != null && !(Number(act.slippage) <= 0.05)) throw routeBad('slippage');
    if (q.toAmount != null && q.toAmountMin != null && Number(q.toAmount) > 0 && !(Number(q.toAmountMin) >= Number(q.toAmount) * (q.fromNet === q.toNet ? 0.95 : 0.90))) throw routeBad('minOut'); // الجسور رسومها متغيرة، فهامشها أوسع
    if (q.fromNet === 'tron') return; // معاملة ترون تُفحص في checkTronBridgeTx
    var tx = q.tx || {}, data = String(tx.data || '').toLowerCase();
    if (!sameAddr(tx.to, LIFI_DIAMOND)) throw routeBad('to');
    if (tx.chainId != null && Number(tx.chainId) !== ctx.chainId) throw routeBad('chainId');
    if (tx.from && !sameAddr(tx.from, ctx.fromAddr)) throw routeBad('from');
    if (q.approval && !sameAddr(q.approval, LIFI_DIAMOND)) throw routeBad('approval');
    if (!/^0x([0-9a-f]{2}){4,}$/.test(data)) throw routeBad('data');
    var val = bigOf(tx.value || 0), native = sameAddr(q.token.addr, EVM_ZERO);
    if (val === null || val < 0n) throw routeBad('value');
    // التوكن: قيمة أصلية صغيرة فقط (رسوم بعض الجسور). الأصلية: لا تزيد عن المبلغ + 2%
    if (!native && val > 10n ** 16n) throw routeBad('value');
    if (native && val > q.units + q.units / 50n) throw routeBad('value');
    // عنوان المستلم (عنواننا) يجب أن يظهر داخل بيانات الاستدعاء حين تكون الوجهة شبكة EVM
    if (ctx.toIsEvm && data.indexOf(String(q.toAddr).toLowerCase().replace(/^0x/, '')) < 0) throw routeBad('receiver');
  }
  // قارئ protobuf صغير (varint وحقول الطول فقط، وهو كل ما في معاملات ترون)
  function hexBytes(h) { h = String(h || '').replace(/^0x/, ''); if (!h || h.length % 2 || /[^0-9a-f]/i.test(h)) throw routeBad('hex'); var o = new Uint8Array(h.length / 2); for (var i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; }
  function bytesHex(b) { var s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
  function pbRead(b) {
    var out = [], i = 0;
    var varint = function () { var v = 0n, sh = 0n; for (;;) { if (i >= b.length || sh > 63n) throw routeBad('pb'); var x = b[i++]; v |= BigInt(x & 127) << sh; if (!(x & 128)) return v; sh += 7n; } };
    while (i < b.length) {
      var k = varint(), f = Number(k >> 3n), w = Number(k & 7n);
      if (w === 0) out.push({ f: f, v: varint() });
      else if (w === 2) { var n = Number(varint()); if (i + n > b.length) throw routeBad('pb'); out.push({ f: f, b: b.subarray(i, i + n) }); i += n; }
      else throw routeBad('pb');
    }
    return out;
  }
  function pbOne(fs, f) { var x = fs.filter(function (y) { return y.f === f; }); if (x.length > 1) throw routeBad('pb-dup'); return x[0] || null; }
  // يقرأ البايتات التي ستُوقَّع فعلاً (raw_data_hex) لا نسخة JSON المرافقة
  function parseTronTrigger(rawHex) {
    var top = pbRead(hexBytes(rawHex)), cs = top.filter(function (x) { return x.f === 11; });
    if (cs.length !== 1 || !cs[0].b) throw routeBad('contracts');
    var c = pbRead(cs[0].b), type = pbOne(c, 1), par = pbOne(c, 2);
    if (!type || type.v !== 31n || !par || !par.b) throw routeBad('type'); // 31 = TriggerSmartContract
    var any = pbRead(par.b), url = pbOne(any, 1), val = pbOne(any, 2);
    if (!val || !val.b || !url || !url.b || !/TriggerSmartContract$/.test(String.fromCharCode.apply(null, url.b))) throw routeBad('any');
    var t = pbRead(val.b), g = function (f) { return pbOne(t, f); }, num = function (x) { return x ? (x.b ? null : x.v) : 0n; };
    var fee = pbOne(top, 18);
    if (!g(1) || !g(1).b || !g(2) || !g(2).b) throw routeBad('addr');
    return { owner: bytesHex(g(1).b), contract: bytesHex(g(2).b), callValue: num(g(3)), data: g(4) && g(4).b ? bytesHex(g(4).b) : '',
      tokenValue: num(g(5)), tokenId: num(g(6)), feeLimit: num(fee) };
  }
  async function sha256Hex(bytes) { return bytesHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))); }
  // exp: { ownerHex, units, native, approvalHex, pinHex, evmDest }
  async function checkTronBridgeTx(raw, exp) {
    if (!raw || !raw.raw_data_hex || !raw.txID) throw routeBad('raw');
    // المحفظة توقّع txID؛ فنتأكد أنه بصمة البايتات التي فحصناها
    if ((await sha256Hex(hexBytes(raw.raw_data_hex))) !== String(raw.txID).toLowerCase()) throw routeBad('txid');
    var t = parseTronTrigger(raw.raw_data_hex);
    if (t.owner !== exp.ownerHex) throw routeBad('owner');
    // الموافقة تُعطى فقط للعقد نفسه الذي ستستدعيه المعاملة
    if (exp.approvalHex && t.contract !== exp.approvalHex) throw routeBad('approval');
    if (exp.pinHex && t.contract !== exp.pinHex) throw routeBad('pin');
    if (t.callValue === null || t.tokenValue !== 0n || t.tokenId !== 0n) throw routeBad('value');
    if (t.feeLimit === null || t.feeLimit > 500000000n) throw routeBad('feeLimit'); // أقصى 500 TRX
    if (!exp.native && t.callValue > 50000000n) throw routeBad('value');
    if (exp.native && t.callValue > exp.units + exp.units / 50n + 50000000n) throw routeBad('value');
    if (t.data.length < 8) throw routeBad('data');
    if (exp.evmDest && t.data.indexOf(String(exp.evmDest).toLowerCase().replace(/^0x/, '')) < 0) throw routeBad('receiver');
    return t;
  }

  function createCore(opts) {
    opts = opts || {};
    var net = NETWORKS[opts.network || 'nile'];
    var apiKey = opts.apiKey || '';
    // عمولة التبديل: تُدفع بـ TRX (تحويل شبه مجاني) إلى عنوان المطوّر، وبعد نجاح التبديل فقط
    var feeAddress = opts.feeAddress || '';
    var feeBps = BigInt(opts.feeBps == null ? 80 : opts.feeBps); // 80 = 0.8%
    var MIN_FEE_SUN = 100000n; // لا عمولة أقل من 0.1 TRX
    var swapChecked = null;
    var session = null; // { address, privateKey } — في الذاكرة فقط بعد فتح القفل
    // سرّ الجهاز من Android Keystore (null في المتصفح والاختبارات: نعود لتشفير PIN وحده)
    async function deviceKey() {
      if (typeof opts.deviceKey !== 'function') return null;
      try { var k = await opts.deviceKey(); return typeof k === 'string' && k.length >= 40 ? k : null; } catch (e) { return null; }
    }
    function keepPublic(box, old) { box.address = old.address; if (old.evmAddress) box.evmAddress = old.evmAddress; return box; }

    // ===== حماية رمز القفل من التخمين =====
    // كل محاولة خاطئة (فتح، تحقق، عرض الكلمات، تغيير الرمز) تُحسب وتُحفظ
    // بعد 5 أخطاء: حظر متصاعد يبدأ بدقيقة ويصل إلى ساعة
    async function readGuard() {
      try { var g = JSON.parse((await storage().get(GUARD_KEY)) || 'null'); if (g) return g; } catch (e) {}
      return { fails: 0, until: 0 };
    }
    async function openVault(pin) {
      var g = await readGuard();
      if (Date.now() < g.until) throw new Error('LOCKED_OUT');
      var raw = await storage().get(VAULT_KEY);
      if (!raw) throw new Error('NO_WALLET');
      var box = JSON.parse(raw);
      var dk = await deviceKey();
      // سرّ الجهاز مفقود: ليس خطأ PIN، فلا يُحسب محاولة. الحل: الاستعادة بكلمات الاسترجاع
      if (box.dk && !dk) throw new Error('DEVICE_KEY_LOST');
      try {
        var mnemonic = await decryptSecret(box, pin, dk);
        if (g.fails) await storage().set(GUARD_KEY, JSON.stringify({ fails: 0, until: 0 }));
        // ترقية تلقائية: محفظة قديمة (PIN فقط) تُعاد بتشفير الجهاز بعد أول فتح ناجح
        if (dk && !box.dk) {
          try { var nb = keepPublic(await encryptSecret(mnemonic, pin, dk), box); await storage().set(VAULT_KEY, JSON.stringify(nb)); box = nb; } catch (e) {}
        }
        return { box: box, mnemonic: mnemonic };
      } catch (e) {
        g.fails++;
        if (g.fails >= 5) g.until = Date.now() + Math.min(60000 * Math.pow(2, g.fails - 5), 3600000);
        await storage().set(GUARD_KEY, JSON.stringify(g));
        throw new Error(g.until ? 'LOCKED_OUT' : 'WRONG_PIN');
      }
    }

    // ===== انتظار تأكيد المعاملة على الشبكة =====
    // يعيد 'SUCCESS' أو 'PENDING' (لم تُؤكَّد خلال المهلة) أو يرمي TX_FAILED
    async function waitForTx(txid, isContract, timeoutMs) {
      var tw = client();
      var end = Date.now() + (timeoutMs || 90000);
      while (Date.now() < end) {
        await new Promise(function (r) { setTimeout(r, 3000); });
        try {
          var info = await tw.trx.getTransactionInfo(txid);
          if (info && info.id) {
            if (isContract) {
              var res = info.receipt && info.receipt.result;
              if (res === 'SUCCESS') return 'SUCCESS';
              throw new Error('TX_FAILED');
            }
            if (info.result === 'FAILED') throw new Error('TX_FAILED');
            return 'SUCCESS';
          }
        } catch (e) { if (e.message === 'TX_FAILED') throw e; }
      }
      return 'PENDING';
    }

    // مزوّد EVM لكل خادم عام، ونجرّب الخادم التالي عند الفشل
    var evmProviders = {};
    function evmProvider(c, url) {
      var ethers = E(), key = c.id + url;
      if (!evmProviders[key]) evmProviders[key] = new ethers.JsonRpcProvider(url, c.id, { staticNetwork: true, batchMaxCount: 1 });
      return evmProviders[key];
    }
    var EVM_REJECT = /insufficient funds|underpriced|below minimum|tip cap|fee too low|max fee per gas less than|nonce too low|nonce too high|execution reverted|CALL_EXCEPTION|exceeds allowance|exceeds balance/i;
    function rawOf(e) { return e ? String(e.shortMessage || e.message || '') + ' ' + String(e.info && e.info.error && e.info.error.message || '') : ''; }
    async function evmCall(c, fn) {
      var last, named, seen = [];
      for (var i = 0; i < c.rpcs.length; i++) {
        try { return await fn(evmProvider(c, c.rpcs[i])); }
        catch (e) {
          last = e; if (/^[A-Z_]+$/.test((e && e.message) || '')) named = e; // سبب معروف من خادم يُقدَّم على انقطاع خادم آخر
          // نحتفظ بسبب فشل كل خادم (للتشخيص)، باسم النطاق فقط
          var host = ''; try { host = new URL(c.rpcs[i]).hostname.split('.').slice(-2, -1)[0]; } catch (x) {}
          seen.push(host + ': ' + String((e && (e.shortMessage || e.code || e.message)) || '?').slice(0, 40));
          var code = e && e.message;
          // أخطاء منطقية (رصيد غير كافٍ...) لا تُعاد مع خادم آخر
          if (/^(INSUFFICIENT_|LOW_GAS|TX_FAILED|BAD_|INVALID_|SELF_SEND)/.test(code || '')) throw e;
          // رفض صريح من الشبكة نفسها (لا انقطاع): نُظهر سببه الحقيقي بدل «تعذّر الاتصال»
          if (EVM_REJECT.test(rawOf(e))) { var rj = new Error('EVM_REJECTED'); rj.raw = rawOf(e); throw rj; }
        }
      }
      if (named) throw named;
      var ne = new Error('EVM_NETWORK'); ne.raw = seen.join(' | '); throw ne;
    }

    var TRX_LIFI = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb', EVM_NATIVE = '0x0000000000000000000000000000000000000000';
    function bridgeChain(k) { return k === 'tron' ? 'TRN' : String(EVM_CHAINS[k] && EVM_CHAINS[k].id); }
    function bridgeAsset(k, sym) {
      if (k === 'tron') return sym === 'USDT' ? { chain: 'TRN', addr: net.usdt, dec: 6 } : sym === 'TRX' ? { chain: 'TRN', addr: TRX_LIFI, dec: 6 } : null;
      var c = EVM_CHAINS[k]; if (!c) return null;
      if (sym === c.native) return { chain: String(c.id), addr: EVM_NATIVE, dec: 18 };
      var t = c.tokens.filter(function (x) { return x.sym === sym; })[0];
      return t ? { chain: String(c.id), addr: t.addr, dec: t.dec } : null;
    }
    // طلبات LI.FI قراءة فقط (آمنة للإعادة): انقطاع عابر أو 5xx يُعاد مرة واحدة قبل إظهار الخطأ
    async function lifi(path) {
      try { return await lifiOnce(path); }
      catch (e) {
        if (!e || e.message !== 'BRIDGE_NETWORK') throw e;
        await new Promise(function (r) { setTimeout(r, 700); });
        return await lifiOnce(path);
      }
    }
    async function lifiOnce(path) {
      var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var to = ctl && setTimeout(function () { ctl.abort(); }, 25000);
      try {
        var res = await fetch('https://li.quest/v1' + path, { signal: ctl && ctl.signal });
        var j = await res.json().catch(function () { return {}; });
        if (res.status === 429) throw new Error('BRIDGE_BUSY');
        if (!res.ok) {
          // نفرّق بين رفض الخدمة للمبلغ (صغير/سيولة) وبين انقطاع الاتصال، حتى لا يظن المستخدم أن الإنترنت هو السبب
          var m = String(j.message || '') + ' ' + JSON.stringify(j.errors || '');
          if (/amount|too (low|small)|minimum|min(imal)? amount|cover (the )?(gas|fees)|dust/i.test(m)) throw new Error('BRIDGE_TOO_SMALL');
          if (res.status === 404 || /no.*(route|quote)|liquidity|not (supported|available)/i.test(m) || (res.status >= 400 && res.status < 500)) throw new Error('NO_ROUTE');
          throw new Error('BRIDGE_NETWORK');
        }
        return j;
      } catch (e) { throw /^[A-Z_]+$/.test(e.message || '') ? e : new Error('BRIDGE_NETWORK'); }
      finally { if (to) clearTimeout(to); }
    }
    // ===== حماية النقل: لا نوقّع ما لم يطابق ما رآه المستخدم (المنطق في checkBridgeQuote/checkTronBridgeTx أعلى الملف) =====
    function verifyBridgeQuote(q) {
      checkBridgeQuote(q, { chainId: q.fromNet === 'tron' ? TRON_LIFI_ID : EVM_CHAINS[q.fromNet].id,
        toChainId: q.toNet === 'tron' ? TRON_LIFI_ID : EVM_CHAINS[q.toNet].id, toIsEvm: q.toNet !== 'tron',
        fromAddr: q.fromNet === 'tron' ? session.address : session.evm.address });
    }
    function tronHex(tw, x) { x = String(x || ''); return (x.charAt(0) === 'T' ? tw.address.toHex(x) : x.replace(/^0x/, '41')).toLowerCase(); }
    async function verifyTronBridgeTx(tw, raw, q) {
      await checkTronBridgeTx(raw, { ownerHex: tronHex(tw, session.address), units: q.units, native: q.token.addr === TRX_LIFI,
        approvalHex: q.approval ? tronHex(tw, q.approval) : '', pinHex: opts.lifiTron ? tronHex(tw, opts.lifiTron) : '',
        evmDest: q.toNet !== 'tron' ? session.evm.address : '' });
    }
    // بث معاملة موقّعة. «already known» = بُثّت من قبل (نجاح). «nonce too low» لا تعني نجاحاً:
    // قد يكون الخادم أعطى رقم تسلسل قديماً، فنتأكد أن معاملتنا نفسها (بنفس الـ hash) موجودة، وإلا نرفض
    async function evmBroadcast(c, signed, hash) {
      await evmCall(c, function (p) { return p.broadcastTransaction(signed).catch(async function (e) {
        // ethers v6 يحوّل «nonce too low» إلى code=NONCE_EXPIRED برسالة «nonce has already been used»
        var m = String(e && (e.message || e.shortMessage)) + ' ' + String(e && e.code) + ' ' + rawOf(e);
        if (/already known|ALREADY_EXISTS/i.test(m)) return null;
        if (/nonce too low|NONCE_EXPIRED|nonce has already been used/i.test(m)) {
          var mine = await p.getTransaction(hash).catch(function () { return null; });
          if (mine) return null;
          throw new Error('NONCE_STALE');
        }
        throw e;
      }); });
    }
    // توقيع وبث معاملة EVM عامة (موافقة أو جسر) وانتظار تأكيدها
    async function evmExec(c, tx, waitHard) {
      var ethers = E(), from = session.evm.address;
      var signed = await evmCall(c, async function (p) {
        var nonce = await p.getTransactionCount(from, 'pending'), fee = await evmFees(p, c);
        var gas = tx.gasLimit || BigInt(await p.estimateGas({ from: from, to: tx.to, value: tx.value, data: tx.data })) * 12n / 10n;
        var t = Object.assign({ chainId: c.id, nonce: nonce, to: tx.to, value: tx.value, data: tx.data, gasLimit: gas }, fee.f), price = fee.price;
        if (BigInt(await p.getBalance(from)) < gas * BigInt(price) + tx.value) throw new Error('LOW_GAS');
        return new ethers.Wallet(session.evm.privateKey).signTransaction(t);
      });
      var hash = ethers.Transaction.from(signed).hash;
      await evmBroadcast(c, signed, hash);
      for (var i = 0; i < (waitHard ? 30 : 13); i++) {
        await new Promise(function (r) { setTimeout(r, 3000); });
        try { var rc = await evmCall(c, function (p) { return p.getTransactionReceipt(hash); });
          if (rc) { if (rc.status === 0) throw new Error('TX_FAILED'); return hash; } }
        catch (e) { if (e.message === 'TX_FAILED') throw e; }
      }
      if (waitHard) throw new Error('APPROVE_PENDING');
      return hash;
    }

    // القراءة (الرصيد والسجل) بدون مفتاح أولاً: حد TronGrid بدون مفتاح يُحسب لكل جهاز على حدة،
    // فلا يشترك كل المستخدمين في حد مفتاح واحد. عند الرفض (429) نستخدم المفتاح لدقيقة ثم نعود.
    // الإرسال والتبديل يستخدمان المفتاح دائماً لأنهما الأهم.
    var keyUntil = 0;
    function readKeyed() { return !!apiKey && Date.now() < keyUntil; }
    function noteRateLimited() { if (apiKey) keyUntil = Date.now() + 60000; }
    async function readRetry(fn) {
      for (var i = 0; ; i++) {
        readHost = i; // المحاولة الثانية فما بعد تتناوب على خادم احتياطي
        try { return await fn(readKeyed()); }
        catch (e) {
          if (i >= 3 || !isTransient(e)) { readHost = 0; throw e; }
          noteRateLimited();
          await new Promise(function (r) { setTimeout(r, (i === 0 ? 150 : 700 * Math.pow(2, i - 1)) + Math.random() * 300); });
        }
      }
    }
    function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
    function unb64(t) { var s = atob(t), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
    async function vaultKey() {
      if (!session) throw new Error('LOCKED');
      var hex = String(session.privateKey).replace(/^0x/, ''), raw = new Uint8Array(hex.length / 2);
      for (var i = 0; i < raw.length; i++) raw[i] = parseInt(hex.substr(i * 2, 2), 16);
      var hk = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      var bits = await crypto.subtle.sign('HMAC', hk, new TextEncoder().encode('sarra-vault-v1'));
      return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    }
    var readHost = 0;
    function client(privateKey, keyed) {
      var TW = TronWebClass();
      var hosts = [net.fullHost].concat(net.altHosts || []), h = privateKey ? net.fullHost : hosts[readHost % hosts.length];
      var conf = { fullHost: h };
      if (h !== net.fullHost) keyed = false; // مفتاح TronGrid لا يُرسل لخادم آخر
      if (apiKey && keyed !== false) conf.headers = { 'TRON-PRO-API-KEY': apiKey };
      if (privateKey) conf.privateKey = privateKey;
      return new TW(conf);
    }

    return {
      network: net,

      isValidAddress: function (addr) {
        var TW = TronWebClass();
        return typeof addr === 'string' && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr) && TW.isAddress(addr);
      },

      generateMnemonic: function () {
        var TW = TronWebClass();
        var acc = TW.createRandom(undefined, DERIVATION_PATH);
        return acc.mnemonic.phrase;
      },

      validateMnemonic: function (m) {
        var words = normalizeMnemonic(m).split(' ');
        if (words.length !== 12 && words.length !== 24) return false;
        try { accountFromMnemonic(m); return true; } catch (e) { return false; }
      },

      hasWallet: async function () {
        return !!(await storage().get(VAULT_KEY));
      },

      // حفظ المحفظة مشفّرة برمز PIN
      saveWallet: async function (mnemonic, pin) {
        if (!/^\d{6}$/.test(pin)) throw new Error('PIN_FORMAT');
        var acc = accountFromMnemonic(mnemonic);
        var box = await encryptSecret(normalizeMnemonic(mnemonic), pin, await deviceKey());
        box.address = acc.address; // العنوان عام، لا بأس بحفظه لعرض الرصيد قبل فتح القفل
        if (acc.evm) box.evmAddress = acc.evm.address;
        await storage().set(VAULT_KEY, JSON.stringify(box));
        await storage().remove(GUARD_KEY);
        session = acc;
        return acc.address;
      },

      getAddress: async function () {
        if (session) return session.address;
        var raw = await storage().get(VAULT_KEY);
        return raw ? JSON.parse(raw).address : null;
      },

      unlock: async function (pin) {
        var v = await openVault(pin);
        session = accountFromMnemonic(v.mnemonic);
        return session.address;
      },

      lock: function () { session = null; },
      isUnlocked: function () { return !!session; },

      revealMnemonic: async function (pin) {
        return (await openVault(pin)).mnemonic;
      },

      // تغيير رمز القفل: فك التشفير بالقديم ثم إعادة التشفير بالجديد
      changePin: async function (oldPin, newPin) {
        if (!/^\d{6}$/.test(newPin)) throw new Error('PIN_FORMAT');
        var v = await openVault(oldPin);
        var box = keepPublic(await encryptSecret(v.mnemonic, newPin, await deviceKey()), v.box);
        await storage().set(VAULT_KEY, JSON.stringify(box));
        return true;
      },

      verifyPin: async function (pin) {
        await openVault(pin);
        return true;
      },

      lockoutRemaining: async function () {
        var g = await readGuard();
        return Math.max(0, g.until - Date.now());
      },

      // مستوى حماية المحفظة الحالية: 'device' (Keystore + PIN) أو 'pin'
      protectionLevel: async function () { var raw = await storage().get(VAULT_KEY); return raw && JSON.parse(raw).dk ? 'device' : 'pin'; },
      wipe: async function () { session = null; await storage().remove(VAULT_KEY); await storage().remove(GUARD_KEY); },

      getBalances: async function (address) {
        var addr = address || (await this.getAddress());
        var both = await Promise.all([ // بالتوازي: نصف زمن الانتظار
          readRetry(function (k) { var tw = client(null, k); return tw.trx.getBalance(addr); }),
          readRetry(function (k) { var tw = client(null, k); tw.setAddress(addr); return tw.contract(TRC20_ABI, net.usdt).balanceOf(addr).call(); })
        ]);
        var trxSun = both[0], usdtRaw = both[1];
        var usdtUnits = BigInt(usdtRaw.toString());
        return {
          trxUnits: BigInt(trxSun),
          usdtUnits: usdtUnits,
          trx: formatAmount(trxSun, TRX_DECIMALS),
          usdt: formatAmount(usdtUnits, USDT_DECIMALS)
        };
      },

      // هل المستلم عقد ذكي؟ الإرسال إلى عقد (خصوصاً عقد العملة نفسها) يضيع غالباً بلا رجعة.
      // يعيد 'token' إن كان عنوان عقد عملة معروفة، و'contract' لأي عقد آخر، وnull لمحفظة عادية أو إن تعذّر الفحص.
      recipientRisk: async function (netKey, to) {
        var t = String(to || '').toLowerCase();
        if (netKey === 'tron') {
          if (t === String(net.usdt).toLowerCase()) return 'token';
          var ct = await readRetry(function (k) { return client(null, k).trx.getContract(to); }).catch(function () { return null; });
          return ct && (ct.bytecode || ct.contract_address) ? 'contract' : null;
        }
        var c = EVM_CHAINS[netKey]; if (!c) return null;
        if (c.tokens.some(function (x) { return String(x.addr).toLowerCase() === t; })) return 'token';
        var code = await evmCall(c, function (p) { return p.getCode(to); }).catch(function () { return null; });
        return code && code !== '0x' ? 'contract' : null;
      },

      // تقدير رسوم الإرسال على TRON قبل التأكيد (بـ TRX). USDT لعنوان لم يملك USDT قط يستهلك ضعف الطاقة تقريباً.
      // يُحسب ما ستحرقه فعلاً بعد خصم الطاقة والنطاق المجانيين في حسابك. تقدير فقط: الشبكة قد تختلف قليلاً.
      estimateTronFee: async function (to, coin) {
        var me = session ? session.address : await this.getAddress();
        if (!this.isValidAddress(to)) throw new Error('INVALID_ADDRESS');
        var res = await readRetry(function (k) { return client(null, k).trx.getAccountResources(me); }).catch(function () { return {}; }) || {};
        var params = await readRetry(function (k) { return client(null, k).trx.getChainParameters(); }).catch(function () { return []; }) || [];
        var pv = function (key, d) { for (var i = 0; i < params.length; i++) if (params[i] && params[i].key === key && params[i].value) return Number(params[i].value); return d; };
        var ePrice = pv('getEnergyFee', 100), bPrice = pv('getTransactionFee', 1000), energy = 0, bw = coin === 'USDT' ? 345 : 270, extra = 0, fresh = false;
        if (coin === 'USDT') {
          var rb = await readRetry(function (k) { var tw = client(null, k); tw.setAddress(me); return tw.contract(TRC20_ABI, net.usdt).balanceOf(to).call(); });
          fresh = BigInt(rb.toString()) === 0n; energy = fresh ? 130000 : 65000;
        } else {
          var acc = await readRetry(function (k) { return client(null, k).trx.getAccount(to); }).catch(function () { return null; });
          fresh = !acc || !acc.address; if (fresh) extra = 1100000; // تفعيل حساب جديد على TRON
        }
        var freeE = Math.max(0, (res.EnergyLimit || 0) - (res.EnergyUsed || 0));
        var freeB = Math.max(0, (res.freeNetLimit || 0) - (res.freeNetUsed || 0)) + Math.max(0, (res.NetLimit || 0) - (res.NetUsed || 0));
        var sun = Math.max(0, energy - freeE) * ePrice + (freeB >= bw ? 0 : bw * bPrice) + extra;
        return { trx: Math.ceil(sun / 1e4) / 100, freshRecipient: fresh, energy: energy };
      },

      sendUSDT: async function (to, amountStr) {
        if (!session) throw new Error('LOCKED');
        if (!this.isValidAddress(to)) throw new Error('INVALID_ADDRESS');
        if (to === session.address) throw new Error('SELF_SEND');
        var units = toUnitsFloor(amountStr, USDT_DECIMALS);
        var bal = await this.getBalances(session.address);
        if (units > bal.usdtUnits) throw new Error('INSUFFICIENT_USDT');
        if (bal.trxUnits < 5000000n) throw new Error('LOW_TRX_FOR_FEES');
        var tw = client(session.privateKey);
        var contract = tw.contract(TRC20_ABI, net.usdt);
        var txid = await contract.transfer(to, units.toString()).send({ feeLimit: FEE_LIMIT_SUN });
        var status = await waitForTx(txid, true);
        return { txid: txid, url: net.explorer + txid, status: status };
      },

      sendTRX: async function (to, amountStr) {
        if (!session) throw new Error('LOCKED');
        if (!this.isValidAddress(to)) throw new Error('INVALID_ADDRESS');
        if (to === session.address) throw new Error('SELF_SEND');
        var units = toUnitsFloor(amountStr, TRX_DECIMALS);
        var bal = await this.getBalances(session.address);
        if (units > bal.trxUnits) throw new Error('INSUFFICIENT_TRX');
        var tw = client(session.privateKey);
        var res = await tw.trx.sendTransaction(to, Number(units));
        var txid = res && (res.txid || (res.transaction && res.transaction.txID));
        if (!res || !res.result || !txid) throw new Error('TX_FAILED');
        var status = await waitForTx(txid, false);
        return { txid: txid, url: net.explorer + txid, status: status };
      },

      // ===== خزنة السجل المشفّرة =====
      // مفتاح AES-256 مشتق من المفتاح الخاص (HMAC-SHA256) — نفس الكلمات تعطي نفس المفتاح على أي جهاز،
      // والخادم لا يرى إلا نصاً مشفّراً لا يستطيع فكّه
      vaultSeal: async function (obj) {
        var key = await vaultKey(), iv = randomBytes(12);
        var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
        return 'v1.' + b64(iv) + '.' + b64(new Uint8Array(ct));
      },
      vaultOpen: async function (blob) {
        var p = String(blob || '').split('.'); if (p[0] !== 'v1' || p.length !== 3) throw new Error('VAULT_FORMAT');
        var key = await vaultKey();
        var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(p[1]) }, key, unb64(p[2]));
        return JSON.parse(new TextDecoder().decode(pt));
      },

      // توقيع طلب لخادم P2P: يثبت ملكية المحفظة بدون إرسال المفتاح الخاص
      signRequest: async function (action, params) {
        if (!session) throw new Error('LOCKED');
        // ربط عنوان 0x بالمحفظة: نثبت للخادم أننا نملكه بتوقيع مفتاحه، فلا يستطيع أحد ادعاء عنوان غيره
        if (params && params.evm && session.evm && E() && String(params.evm).toLowerCase() === session.evm.address.toLowerCase()) {
          params = Object.assign({}, params, { evm_proof: await new (E().Wallet)(session.evm.privateKey).signMessage('sarra-link:' + session.address + ':' + session.evm.address.toLowerCase()) });
        }
        var nonce = Array.prototype.map.call(randomBytes(16), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        var message = JSON.stringify({ action: action, params: params || {}, address: session.address, ts: Date.now(), nonce: nonce });
        var tw = client(session.privateKey);
        var signature = await tw.trx.signMessageV2(message, session.privateKey);
        return { message: message, signature: signature };
      },

      // ===== التبديل عبر SunSwap V2 =====
      // direction: 'TRX_USDT' أو 'USDT_TRX'
      swapSupported: async function () {
        if (!net.swap) return false;
        if (swapChecked !== null) return swapChecked;
        try {
          var tw = client();
          tw.setAddress(net.swap.router);
          var router = tw.contract(ROUTER_ABI, net.swap.router);
          var weth = await router.WETH().call();
          var ok = normalizeAddress(tw, weth) === net.swap.wtrx;
          // نتذكّر النجاح فقط؛ الفشل (شبكة ضعيفة مثلاً) يُعاد فحصه في المرة القادمة
          if (ok) swapChecked = true;
          return ok;
        } catch (e) { return false; }
      },

      // العمولة بالـ TRX لعملية تبديل: من مبلغ TRX الداخل، أو من الحد الأدنى لـ TRX المستلَم
      feeEnabled: function () {
        var TW = TronWebClass();
        return !!feeAddress && feeBps > 0n && TW.isAddress(feeAddress);
      },
      feeRateText: function () { return (Number(feeBps) / 100) + '%'; },
      swapFeeUnits: function (direction, inUnits, minOutUnits) {
        if (!this.feeEnabled()) return 0n;
        var base = direction === 'TRX_USDT' ? inUnits : minOutUnits;
        var fee = base * feeBps / 10000n;
        return fee >= MIN_FEE_SUN ? fee : 0n;
      },

      quoteSwap: async function (direction, amountStr) {
        if (!(await this.swapSupported())) throw new Error('SWAP_UNAVAILABLE');
        var units = toUnitsFloor(amountStr, 6);
        var path = direction === 'TRX_USDT' ? [net.swap.wtrx, net.usdt] : [net.usdt, net.swap.wtrx];
        var tw = client();
        tw.setAddress(net.swap.router);
        var router = tw.contract(ROUTER_ABI, net.swap.router);
        var res = await router.getAmountsOut(units.toString(), path).call();
        var amounts = res.amounts || res[0] || res;
        var out = BigInt(amounts[amounts.length - 1].toString());
        if (out <= 0n) throw new Error('NO_LIQUIDITY');
        return { inUnits: units, outUnits: out, out: fromUnits(out, 6), path: path };
      },

      // quotedOut: المبلغ الذي رآه المستخدم؛ الحد الأدنى يُحسب منه حتى لا يقبل سعراً أسوأ مما وافق عليه
      swap: async function (direction, amountStr, slippageBps, quotedOut) {
        if (!session) throw new Error('LOCKED');
        var q = await this.quoteSwap(direction, amountStr);
        var bps = BigInt(slippageBps == null ? 50 : slippageBps);
        var ref = q.outUnits;
        if (quotedOut) { var shown = toUnitsFloor(quotedOut, 6); if (shown < ref) ref = shown; }
        var minOut = ref * (10000n - bps) / 10000n;
        if (q.outUnits < minOut) throw new Error('PRICE_MOVED');
        var deadline = Math.floor(Date.now() / 1000) + 600;
        var bal = await this.getBalances(session.address);
        var tw = client(session.privateKey);
        var router = tw.contract(ROUTER_ABI, net.swap.router);
        var txid;
        if (direction === 'TRX_USDT') {
          // نترك 15 TRX على الأقل للرسوم
          var feeIn = this.swapFeeUnits(direction, q.inUnits, minOut);
          if (q.inUnits + feeIn + 15000000n > bal.trxUnits) throw new Error('INSUFFICIENT_TRX_SWAP');
          txid = await router.swapExactETHForTokens(minOut.toString(), q.path, session.address, deadline)
            .send({ callValue: Number(q.inUnits), feeLimit: FEE_LIMIT_SUN });
        } else {
          if (q.inUnits > bal.usdtUnits) throw new Error('INSUFFICIENT_USDT');
          if (bal.trxUnits < 15000000n) throw new Error('LOW_TRX_FOR_FEES');
          var usdt = tw.contract(TRC20_ABI, net.usdt);
          var allowance = BigInt((await usdt.allowance(session.address, net.swap.router).call()).toString());
          if (allowance < q.inUnits) {
            // موافقة لمرة واحدة بالمبلغ المطلوب فقط (وليس موافقة غير محدودة)
            var approveTx = await usdt.approve(net.swap.router, q.inUnits.toString()).send({ feeLimit: FEE_LIMIT_SUN });
            // لا نبدّل قبل تأكيد الموافقة على الشبكة
            if ((await waitForTx(approveTx, true, 60000)) !== 'SUCCESS') throw new Error('APPROVE_PENDING');
          }
          txid = await router.swapExactTokensForETH(q.inUnits.toString(), minOut.toString(), q.path, session.address, deadline)
            .send({ feeLimit: FEE_LIMIT_SUN });
        }
        var status = await waitForTx(txid, true);
        // العمولة بعد نجاح التبديل فقط؛ فشلها لا يُفشل التبديل
        var feeUnits = status === 'SUCCESS' ? this.swapFeeUnits(direction, q.inUnits, minOut) : 0n;
        var feePaid = '0';
        if (feeUnits > 0n && feeAddress !== session.address) {
          try {
            var fres = await tw.trx.sendTransaction(feeAddress, Number(feeUnits));
            if (fres && fres.result) { feePaid = fromUnits(feeUnits, 6); var feeTxid = fres.txid || (fres.transaction && fres.transaction.txID) || null; }
          } catch (e) { /* نتجاهل: المستخدم حصل على التبديل كاملاً */ }
        }
        return { txid: txid, url: net.explorer + txid, out: q.out, minOut: fromUnits(minOut, 6), status: status, fee: feePaid, feeTxid: typeof feeTxid === 'undefined' ? null : feeTxid };
      },

      // آخر المعاملات: USDT (TRC20) وTRX معاً، مرتّبة من الأحدث
      // ===== الشبكات المتوافقة مع EVM =====
      evmEnabled: function () { return !!E() && net === NETWORKS.mainnet && opts.evm === true; },
      evmChains: function () { return EVM_CHAINS; },
      evmAddress: async function () {
        if (session && session.evm) return session.evm.address;
        var raw = await storage().get(VAULT_KEY);
        return raw ? (JSON.parse(raw).evmAddress || null) : null;
      },
      isEvmAddress: function (a) { var ethers = E(); return !!ethers && /^0x[0-9a-fA-F]{40}$/.test(String(a || '')) && ethers.isAddress(a); },
      // أرصدة كل الشبكات: { bsc: { native: units, USDT: units, USDC: units } | null, ... }
      evmBalances: async function () {
        var addr = await this.evmAddress(); if (!addr) return null;
        var out = {};
        await Promise.all(Object.keys(EVM_CHAINS).map(async function (k) {
          var c = EVM_CHAINS[k];
          try {
            out[k] = await evmCall(c, async function (p) {
              var ethers = E(), iface = new ethers.Interface(ERC20_IFACE_ABI), r = {};
              // طلب واحد عبر Multicall3 بدل طلب لكل عملة: الخوادم العامة تحظر الطلبات الكثيرة المتزامنة.
              // عملة تفشل وحدها لا تُفشل الشبكة كلها (allowFailure)
              try {
                var mc = new ethers.Interface(['function aggregate3((address target,bool allowFailure,bytes callData)[] calls) view returns ((bool success,bytes returnData)[] returnData)', 'function getEthBalance(address) view returns (uint256)']);
                var MC = '0xcA11bde05977b3631167028862bE2a173976CA11';
                var list = [{ target: MC, allowFailure: false, callData: mc.encodeFunctionData('getEthBalance', [addr]) }].concat(c.tokens.map(function (t) {
                  return { target: t.addr, allowFailure: true, callData: iface.encodeFunctionData('balanceOf', [addr]) };
                }));
                var out3 = mc.decodeFunctionResult('aggregate3', await p.call({ to: MC, data: mc.encodeFunctionData('aggregate3', [list]) }))[0];
                r.native = BigInt(mc.decodeFunctionResult('getEthBalance', out3[0].returnData)[0]);
                c.tokens.forEach(function (t, i) { var x = out3[i + 1]; if (x.success && x.returnData !== '0x') r[t.sym] = BigInt(iface.decodeFunctionResult('balanceOf', x.returnData)[0]); }); // الفاشلة تُترك بلا قيمة (لا نعرضها صفراً)
                return r;
              } catch (e) { /* خادم لا يدعم Multicall: نعود للطريقة القديمة */ }
              var res = await Promise.all([p.getBalance(addr)].concat(c.tokens.map(function (t) {
                return p.call({ to: t.addr, data: iface.encodeFunctionData('balanceOf', [addr]) }).catch(function () { return null; });
              })));
              r.native = BigInt(res[0]);
              c.tokens.forEach(function (t, i) { if (res[i + 1] && res[i + 1] !== '0x') r[t.sym] = BigInt(iface.decodeFunctionResult('balanceOf', res[i + 1])[0]); });
              return r;
            });
          } catch (e) { out[k] = null; }
        }));
        return out;
      },
      // إرسال عملة أصلية أو USDT/USDC على شبكة EVM. نوقّع المعاملة مرة واحدة ثم نبثّها
      // (إعادة بث نفس المعاملة الموقّعة لخادم آخر آمنة: لها نفس الرقم ولا تُنفَّذ مرتين)
      evmSend: async function (chainKey, sym, to, amountStr) {
        if (!session || !session.evm) throw new Error('LOCKED');
        var ethers = E(), c = EVM_CHAINS[chainKey];
        if (!c) throw new Error('BAD_NETWORK');
        if (!this.isEvmAddress(to)) throw new Error('INVALID_EVM_ADDRESS');
        to = ethers.getAddress(to);
        if (to.toLowerCase() === session.evm.address.toLowerCase()) throw new Error('SELF_SEND');
        var isNative = sym === c.native, tok = isNative ? null : c.tokens.filter(function (t) { return t.sym === sym; })[0];
        if (!isNative && !tok) throw new Error('BAD_TOKEN');
        var units = toUnitsFloor(amountStr, isNative ? 18 : tok.dec);
        if (units <= 0n) throw new Error('INVALID_AMOUNT');
        var from = session.evm.address, iface = new ethers.Interface(ERC20_IFACE_ABI);
        var tx = isNative ? { to: to, value: units, data: '0x' } : { to: tok.addr, value: 0n, data: iface.encodeFunctionData('transfer', [to, units]) };
        var signed = await evmCall(c, async function (p) {
          var bal = BigInt(await p.getBalance(from));
          if (!isNative) {
            var tb = BigInt(iface.decodeFunctionResult('balanceOf', await p.call({ to: tok.addr, data: iface.encodeFunctionData('balanceOf', [from]) }))[0]);
            if (tb < units) throw new Error('INSUFFICIENT_TOKEN');
          }
          var nonce = await p.getTransactionCount(from, 'pending');
          var fee = await evmFees(p, c);
          var gas = BigInt(await p.estimateGas({ from: from, to: tx.to, value: tx.value, data: tx.data }));
          gas = gas * 12n / 10n;
          var t = Object.assign({ chainId: c.id, nonce: nonce, to: tx.to, value: tx.value, data: tx.data, gasLimit: gas }, fee.f);
          var price = fee.price;
          var cost = gas * BigInt(price) + (isNative ? units : 0n);
          if (bal < cost) throw new Error(isNative ? 'INSUFFICIENT_NATIVE' : 'LOW_GAS');
          return new ethers.Wallet(session.evm.privateKey).signTransaction(t);
        });
        var hash = ethers.Transaction.from(signed).hash;
        await evmBroadcast(c, signed, hash);
        // انتظار التأكيد حتى ~40 ثانية
        var status = 'PENDING';
        for (var i = 0; i < 13; i++) {
          await new Promise(function (r) { setTimeout(r, 3000); });
          try {
            var rc = await evmCall(c, function (p) { return p.getTransactionReceipt(hash); });
            if (rc) { if (rc.status === 0) throw new Error('TX_FAILED'); status = 'SUCCESS'; break; }
          } catch (e) { if (e.message === 'TX_FAILED') throw e; }
        }
        return { txid: hash, url: c.explorer + '/tx/' + hash, status: status };
      },
      // ===== نقل بين الشبكات عبر LI.FI (بدون مفتاح؛ الحد لكل جهاز) =====
      // ===== عقد ضمان P2P (SarraEscrow) =====
      // الشبكة التجريبية (97) تقبل العنوان الذي يرسله الخادم (عملة بلا قيمة)؛
      // الشبكة الحقيقية (56) لا تقبل إلا عقداً مثبّتاً هنا في التطبيق، فلا يستطيع خادم مخترَق توجيه الإيداع لعقد آخر
      escrowChain: function (esc) {
        var ethers = E(); if (!ethers || !esc || esc.kind !== 'contract') throw new Error('BAD_ESCROW');
        var c, token;
        if (esc.chain_id === 97) {
          c = { id: 97, name: 'BNB Testnet', short: 'BEP20', native: 'tBNB', explorer: 'https://testnet.bscscan.com', rpcs: ['https://bsc-testnet-rpc.publicnode.com'] };
          token = esc.token;
        } else if (esc.chain_id === 56 && ESCROW_PINNED[56]) {
          c = EVM_CHAINS.bsc; token = EVM_CHAINS.bsc.tokens[0].addr;
          if (!sameAddr(esc.contract, ESCROW_PINNED[56]) || !sameAddr(esc.token, token)) throw new Error('BAD_ESCROW');
        } else throw new Error('BAD_ESCROW');
        if (!ethers.isAddress(esc.contract) || !ethers.isAddress(token) || !ethers.isAddress(esc.buyer)) throw new Error('BAD_ESCROW');
        return { c: c, token: token };
      },
      // معرّف الصفقة يُحسب هنا من رقم الطلب وعنوان البائع: لا أوقّع ولا أودع لصفقة ليست لي.
      // البائع: البائع هو أنا. المشتري: المشتري المسجّل في الصفقة هو أنا
      escrowCheckDeal: function (esc, asBuyer) {
        var ethers = E(); if (!session || !session.evm) throw new Error('LOCKED');
        var me = session.evm.address;
        if (asBuyer && !sameAddr(esc.buyer, me)) throw new Error('BAD_ESCROW');
        var seller = asBuyer ? esc.seller : me;
        if (!ethers.isAddress(seller)) throw new Error('BAD_ESCROW');
        var id = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [esc.order_key, ethers.getAddress(seller)]));
        if (id !== esc.deal_id) throw new Error('BAD_ESCROW');
        return id;
      },
      escrowDomain: function (esc) {
        var ethers = E(), x = this.escrowChain(esc);
        return { name: 'SarraEscrow', version: '2', chainId: x.c.id, verifyingContract: ethers.getAddress(esc.contract) };
      },
      // إيداع البائع: موافقة على المبلغ بالضبط ثم فتح الصفقة في العقد (معاملتان، الغاز من BNB البائع)
      escrowDeposit: async function (esc) {
        var ethers = E(), x = this.escrowChain(esc), c = x.c; this.escrowCheckDeal(esc);
        var amount = BigInt(esc.amount), fee = BigInt(esc.fee), total = amount + fee, me = session.evm.address;
        if (amount <= 0n || total !== BigInt(esc.total)) throw new Error('BAD_ESCROW');
        var erc = new ethers.Interface(ERC20_IFACE_ABI);
        var esIf = new ethers.Interface(['function open(bytes32 orderId, address buyer, uint128 amount, uint128 fee, uint32 payWindow) returns (bytes32)']);
        var win = Number(esc.pay_window); if (!(win >= 600 && win <= 86400)) throw new Error('BAD_ESCROW');
        var have = await evmCall(c, async function (p) {
          var b = BigInt(erc.decodeFunctionResult('balanceOf', await p.call({ to: x.token, data: erc.encodeFunctionData('balanceOf', [me]) }))[0]);
          var a = BigInt(erc.decodeFunctionResult('allowance', await p.call({ to: x.token, data: erc.encodeFunctionData('allowance', [me, esc.contract]) }))[0]);
          return { b: b, a: a };
        });
        if (have.b < total) throw new Error('INSUFFICIENT_TOKEN');
        if (have.a < total) await evmExec(c, { to: x.token, value: 0n, data: erc.encodeFunctionData('approve', [esc.contract, total]) }, true);
        var hash = await evmExec(c, { to: esc.contract, value: 0n, data: esIf.encodeFunctionData('open', [esc.order_key, esc.buyer, amount, fee, win]) }, true);
        return { txid: hash, url: c.explorer + '/tx/' + hash };
      },
      // تواقيع بلا غاز يمرّرها الخادم للعقد، ولا تصلح إلا لهذه الصفقة على هذا العقد وهذه الشبكة:
      // Release من البائع، وPaid وCancel من المشتري
      escrowSign: async function (esc, kind) {
        var ethers = E();
        if (['Release', 'Paid', 'Cancel'].indexOf(kind) < 0) throw new Error('BAD_ESCROW');
        var id = this.escrowCheckDeal(esc, kind !== 'Release'), t = {}; t[kind] = [{ name: 'dealId', type: 'bytes32' }];
        return new ethers.Wallet(session.evm.privateKey).signTypedData(this.escrowDomain(esc), t, { dealId: id });
      },
      escrowSignRelease: function (esc) { return this.escrowSign(esc, 'Release'); },
      // حكم المشرف (محفظة الأدمن): العقد لا يقبله إلا من المشرف المسجّل، وبعد 24 ساعة من إعلان الدفع
      escrowSignResolve: async function (esc, toBuyer) {
        var ethers = E(); if (!session || !session.evm) throw new Error('LOCKED');
        if (!ethers.isAddress(esc.seller)) throw new Error('BAD_ESCROW');
        var id = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'address'], [esc.order_key, ethers.getAddress(esc.seller)]));
        if (id !== esc.deal_id) throw new Error('BAD_ESCROW');
        return new ethers.Wallet(session.evm.privateKey).signTypedData(this.escrowDomain(esc),
          { Resolve: [{ name: 'dealId', type: 'bytes32' }, { name: 'toBuyer', type: 'bool' }] }, { dealId: id, toBuyer: !!toBuyer });
      },
      bridgeEnabled: function () { return this.evmEnabled() && opts.bridge !== false; },
      // toSym اختياري: عند تساويه مع الشبكة نفسها يصبح تبديلاً داخل الشبكة (مثل USDT ↔ BNB على BNB Chain)
      bridgeQuote: async function (fromNet, toNet, sym, amountStr, toSym) {
        if (!session) throw new Error('LOCKED');
        toSym = toSym || sym;
        if (fromNet === toNet && (fromNet === 'tron' || toSym === sym)) throw new Error('SAME_NETWORK');
        var a = bridgeAsset(fromNet, sym), b = bridgeAsset(toNet, toSym);
        if (!a || !b) throw new Error('BAD_TOKEN');
        var units = toUnitsFloor(amountStr, a.dec);
        if (units <= 0n) throw new Error('INVALID_AMOUNT');
        var maxU = Number(opts.bridgeMax || 2000);
        if (/^(USDT|USDC)$/.test(sym) && Number(amountStr) > maxU) throw new Error('BRIDGE_MAX');
        var fromAddr = fromNet === 'tron' ? session.address : session.evm && session.evm.address;
        var toAddr = toNet === 'tron' ? session.address : session.evm && session.evm.address;
        if (!fromAddr || !toAddr) throw new Error('LOCKED');
        var p = { fromChain: a.chain, toChain: b.chain, fromToken: a.addr, toToken: b.addr, fromAmount: units.toString(),
          fromAddress: fromAddr, toAddress: toAddr, slippage: '0.005', order: 'CHEAPEST', integrator: opts.lifiIntegrator || 'sarra-wallet' };
        // التبديل داخل الشبكة نفسها له نسبته، والنقل بين الشبكات نسبته (الحد الأقصى 1%)
        var feeRate = Number(fromNet === toNet ? (opts.lifiSwapFee != null ? opts.lifiSwapFee : opts.lifiFee) : opts.lifiFee) || 0;
        if (feeRate > 0) p.fee = String(Math.min(feeRate, 0.01));
        var r;
        try { r = await lifi('/quote?' + new URLSearchParams(p).toString()); }
        catch (e) {
          // إن رفضت الخدمة العمولة على مسار ما (مثل بعض مسارات TRON) نعرض النقل بدون عمولة بدل أن يفشل
          if (!p.fee || e.message === 'BRIDGE_BUSY') throw e;
          delete p.fee; r = await lifi('/quote?' + new URLSearchParams(p).toString());
        }
        var est = r.estimate || {}, sum = function (xs) { return (xs || []).reduce(function (s, x) { return s + Number(x.amountUSD || 0); }, 0); };
        return { fromNet: fromNet, toNet: toNet, sym: sym, toSym: toSym, amount: amountStr, units: units, tool: (r.toolDetails && r.toolDetails.name) || r.tool || '',
          toAmount: fromUnits(BigInt(est.toAmount || 0), b.dec), toAmountMin: fromUnits(BigInt(est.toAmountMin || 0), b.dec),
          feesUsd: sum((est.feeCosts || []).filter(function (x) { return !/integrator/i.test(x.name || ''); })), gasUsd: sum(est.gasCosts),
          // رسوم تُدفع فوق المبلغ (included=false) لا تظهر في toAmount، وقيمة المبلغ بالدولار لمقارنة الكلفة به
          feesExtraUsd: sum((est.feeCosts || []).filter(function (x) { return x.included === false && !/integrator/i.test(x.name || ''); })), fromUsd: Number(est.fromAmountUSD || 0),
          gasNative: fromUnits((est.gasCosts || []).reduce(function (s2, x) { return s2 + BigInt(x.amount || 0); }, 0n), 18), seconds: Number(est.executionDuration || 0) || (r.includedSteps || []).reduce(function (s3, x) { return s3 + Number(x.estimate && x.estimate.executionDuration || 0); }, 0),
          appFee: p.fee ? Number(p.fee) : 0, approval: est.skipApproval ? '' : (est.approvalAddress || ''), token: a, tx: r.transactionRequest || null, at: Date.now(),
          action: r.action || {}, toAddr: toAddr, toTok: b };
      },
      bridgeExecute: async function (q) {
        if (!session) throw new Error('LOCKED');
        if (!q || !q.tx) throw new Error('NO_ROUTE');
        if (Date.now() - q.at > 9 * 60000) throw new Error('QUOTE_EXPIRED');
        verifyBridgeQuote(q);
        var txHash;
        if (q.fromNet === 'tron') {
          var tw = client(session.privateKey);
          var bal = await this.getBalances(session.address);
          if (bal.trxUnits < 20000000n) throw new Error('LOW_TRX_FOR_FEES');
          // نتحقق من المعاملة أولاً: لا موافقة لعقد قبل التأكد أن المعاملة سليمة
          var raw = q.tx.customData && q.tx.customData.tronTransaction;
          if (!raw || !raw.raw_data) throw new Error('NO_ROUTE');
          await verifyTronBridgeTx(tw, raw, q);
          if (q.token.addr !== TRX_LIFI) {
            if (bal.usdtUnits < q.units) throw new Error('INSUFFICIENT_USDT');
            if (q.approval) {
              var tok = tw.contract(TRC20_ABI, q.token.addr);
              var al = BigInt((await tok.allowance(session.address, q.approval).call()).toString());
              if (al < q.units) {
                var ap = await tok.approve(q.approval, q.units.toString()).send({ feeLimit: FEE_LIMIT_SUN });
                if ((await waitForTx(ap, true, 60000)) !== 'SUCCESS') throw new Error('APPROVE_PENDING');
              }
            }
          }
          var signedT = await tw.trx.sign(raw, session.privateKey);
          var res = await tw.trx.sendRawTransaction(signedT);
          if (!res || res.result !== true) throw new Error('TX_FAILED');
          txHash = res.txid || (res.transaction && res.transaction.txID) || raw.txID;
          if ((await waitForTx(txHash, true)) === 'FAILED') throw new Error('TX_FAILED');
        } else {
          var c = EVM_CHAINS[q.fromNet], ethers = E();
          // قبل أي موافقة أو توقيع: الرصيد يكفي فعلاً (لا نضيّع رسوم موافقة على صفقة ستفشل)
          if (q.token.addr !== EVM_NATIVE) {
            var ifc = new ethers.Interface(ERC20_IFACE_ABI), who = session.evm.address;
            var have = await evmCall(c, async function (p) { return BigInt(ifc.decodeFunctionResult('balanceOf', await p.call({ to: q.token.addr, data: ifc.encodeFunctionData('balanceOf', [who]) }))[0]); });
            if (have < q.units) throw new Error('INSUFFICIENT_TOKEN');
          }
          if (q.approval && q.token.addr !== EVM_NATIVE) {
            var iface = new ethers.Interface(ERC20_IFACE_ABI), me = session.evm.address;
            var cur = await evmCall(c, async function (p) { return BigInt(iface.decodeFunctionResult('allowance', await p.call({ to: q.token.addr, data: iface.encodeFunctionData('allowance', [me, q.approval]) }))[0]); });
            if (cur < q.units) {
              await evmExec(c, { to: q.token.addr, value: 0n, data: iface.encodeFunctionData('approve', [q.approval, q.units]) }, true);
              // بعض خوادم RPC تتأخر في رؤية الموافقة: ننتظر حتى تظهر قبل بناء معاملة النقل، وإلا رفضتها الشبكة
              for (var w = 0; w < 10; w++) {
                var seen = await evmCall(c, async function (p) { return BigInt(iface.decodeFunctionResult('allowance', await p.call({ to: q.token.addr, data: iface.encodeFunctionData('allowance', [me, q.approval]) }))[0]); }).catch(function () { return 0n; });
                if (seen >= q.units) break;
                await new Promise(function (r) { setTimeout(r, 3000); });
              }
            }
          }
          txHash = await evmExec(c, { to: q.tx.to, value: BigInt(q.tx.value || 0), data: q.tx.data || '0x', gasLimit: q.tx.gasLimit ? BigInt(q.tx.gasLimit) : null }, false);
        }
        return { txid: txHash, fromNet: q.fromNet, toNet: q.toNet };
      },
      // DONE | FAILED | PENDING (+ رابط التتبع)
      // حالة معاملة إرسال سابقة: SUCCESS أو FAILED أو PENDING (لم تُعدَّن بعد أو لا نعرف)
      // كم وصل إلى محفظتي من عملة sym في المعاملة hash؟ (من إيصالها على الشبكة نفسها، لا من الإشعار). null = تعذّرت القراءة أو فشلت المعاملة
      // كلفة إرسال عملة الشبكة نفسها (BNB/ETH/POL) الآن: 21000 غاز × سعر الغاز الحالي × 1.5 هامشاً. null = تعذّرت القراءة
      evmNativeSendCost: async function (netKey) { return this.evmGasCost(netKey, 21000); },
      // كلفة gasUnits من الغاز الآن بالوحدات الصغرى للعملة الأصلية (wei)، مع هامش 50%. null = تعذّرت القراءة
      evmGasCost: async function (netKey, gasUnits) {
        var c = EVM_CHAINS[netKey]; if (!c) return null;
        try { return await evmCall(c, async function (p) { var fee = await evmFees(p, c); return BigInt(gasUnits) * BigInt(fee.price) * 15n / 10n; }); } catch (e) { return null; }
      },
      evmReceivedIn: async function (netKey, hash, sym) {
        var c = EVM_CHAINS[netKey], tk = c && c.tokens.filter(function (t) { return t.sym === sym; })[0];
        if (!tk || !session || !session.evm || !/^0x[0-9a-fA-F]{64}$/.test(String(hash || ''))) return null;
        try {
          var rc = await evmCall(c, function (p) { return p.getTransactionReceipt(hash); });
          if (!rc || rc.status === 0) return null;
          return fromUnits(SarraLogic.transferRawTo(rc.logs, tk.addr, session.evm.address), tk.dec);
        } catch (e) { return null; }
      },
      txStatus: async function (netKey, txid, isContract) {
        try {
          if (netKey === 'tron') {
            var info = await client().trx.getTransactionInfo(txid);
            if (!info || !info.id) return 'PENDING';
            if (isContract) return info.receipt && info.receipt.result === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
            return info.result === 'FAILED' ? 'FAILED' : 'SUCCESS';
          }
          var c = EVM_CHAINS[netKey]; if (!c) return 'PENDING';
          var rc = await evmCall(c, function (p) { return p.getTransactionReceipt(txid); });
          return !rc ? 'PENDING' : rc.status === 0 ? 'FAILED' : 'SUCCESS';
        } catch (e) { return 'PENDING'; }
      },
      bridgeStatus: async function (txid, fromNet, toNet) {
        try {
          var r = await lifi('/status?' + new URLSearchParams({ txHash: txid, fromChain: bridgeChain(fromNet), toChain: bridgeChain(toNet) }).toString());
          var s = r.status === 'DONE' ? (r.substatus === 'REFUNDED' ? 'REFUNDED' : 'DONE') : r.status === 'FAILED' ? 'FAILED' : 'PENDING';
          // DONE/PARTIAL: وصل المبلغ لكن بعملة أخرى غير المطلوبة (مثل نسخة مجسّرة من USDC). نعيد رمزها وخاناتها
          // حتى لا يُقرأ المبلغ بخانات العملة المطلوبة فيظهر رقم خاطئ، ويعرف المستخدم ما وصله فعلاً
          var rt = r.receiving && r.receiving.token || {};
          return { status: s, link: r.lifiExplorerLink || '', received: r.receiving && r.receiving.amount ? r.receiving.amount : '',
            partial: r.status === 'DONE' && r.substatus === 'PARTIAL', recvSym: rt.symbol || '', recvDec: rt.decimals != null ? Number(rt.decimals) : null, recvAddr: rt.address || '' };
        } catch (e) { return { status: 'PENDING', link: '' }; }
      },
      // يحوّل سجل الخادم الخام (history.evm) إلى عناصر موحّدة للواجهة. التوكنات غير المعروفة (سبام) تُهمل
      evmHistoryItems: function (chainKey, address, raw) {
        var c = EVM_CHAINS[chainKey]; if (!c || !address) return [];
        var me = String(address).toLowerCase(), known = {};
        c.tokens.forEach(function (t) { known[t.addr.toLowerCase()] = t; });
        var out = [];
        (raw || []).forEach(function (t) {
          if (!t || !t.h || !/^0x[0-9a-f]{64}$/i.test(t.h)) return;
          var incoming = t.to === me, outgoing = t.from === me;
          if (!incoming && !outgoing) return;
          var coin, dec;
          if (t.k === 'native') { coin = c.native; dec = 18; }
          else { var tk = known[t.c]; if (!tk) return; coin = tk.sym; dec = tk.dec; }
          var units; try { units = BigInt(t.v); } catch (e) { return; }
          if (units === 0n) return;
          if (incoming && !outgoing && STABLES[coin] && isDust(units, true, dec)) return; // غبار عملات مستقرة: حيلة تسميم
          out.push({
            net: chainKey, coin: coin, txid: t.h, incoming: incoming && !outgoing,
            self: incoming && outgoing, counterparty: incoming ? t.from : t.to,
            amount: formatAmount(units, dec, 6), exact: fromUnits(units, dec), time: t.t * 1000, ok: t.ok !== false
          });
        });
        return out;
      },
      evmTxUrl: function (chainKey, txid) { var c = EVM_CHAINS[chainKey]; return c ? c.explorer + '/tx/' + txid : ''; },
      evmExplorer: async function (chainKey) { var a = await this.evmAddress(); var c = EVM_CHAINS[chainKey]; return c && a ? c.explorer + '/address/' + a : ''; },

      getHistory: async function (address, limit) {
        var addr = address || (await this.getAddress());
        var n = limit || 20;
        var hdr = function (k) { return k && apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}; };
        var hexTw = client(null, false);
        var usdtReq = readRetry(function (k) {
          return fetch(net.fullHost + '/v1/accounts/' + addr + '/transactions/trc20?limit=' + n + '&contract_address=' + net.usdt, { headers: hdr(k) })
            .then(function (r) { if (r.status === 400 || r.status === 404) return { data: [] }; if (!r.ok) throw new Error(r.status === 429 ? 'RATE_429' : 'HISTORY_FAILED'); return r.json(); }); // محفظة جديدة لم تُفعَّل على الشبكة: لا سجل، وليس خطأ
        });
        var trxReq = readRetry(function (k) {
          return fetch(net.fullHost + '/v1/accounts/' + addr + '/transactions?limit=' + n + '&only_confirmed=true', { headers: hdr(k) })
            .then(function (r) { if (r.status === 429) throw new Error('RATE_429'); return r.ok ? r.json() : { data: [] }; });
        })
          .catch(function () { return { data: [] }; });
        var results = await Promise.all([usdtReq, trxReq]);
        // تسميم العناوين على TRON: معاملات بقيمة صفر (transferFrom مزيّف يظهر كأنك أرسلت لعنوان المحتال) أو «غبار» واردة
        // بأجزاء من السنت من عنوان يشبه عناوينك. لا تُعرض في السجل حتى لا ينسخ المستخدم عنوان المحتال منه
        var list = (results[0].data || []).filter(function (t) { return !isDust(t.value, t.to === addr && t.from !== addr, USDT_DECIMALS); }).map(function (t) {
          var incoming = t.to === addr;
          return {
            coin: 'USDT', txid: t.transaction_id, incoming: incoming,
            counterparty: incoming ? t.from : t.to,
            amount: formatAmount(t.value, Number(t.token_info && t.token_info.decimals) || USDT_DECIMALS),
            exact: fromUnits(t.value, Number(t.token_info && t.token_info.decimals) || USDT_DECIMALS),
            time: t.block_timestamp
          };
        });
        (results[1].data || []).forEach(function (t) {
          var c = t.raw_data && t.raw_data.contract && t.raw_data.contract[0];
          if (!c || c.type !== 'TransferContract') return;
          if (t.ret && t.ret[0] && t.ret[0].contractRet && t.ret[0].contractRet !== 'SUCCESS') return;
          var v = c.parameter && c.parameter.value;
          if (!v) return;
          var from = hexTw.address.fromHex(v.owner_address), to = hexTw.address.fromHex(v.to_address);
          var incoming = to === addr;
          list.push({
            coin: 'TRX', txid: t.txID, incoming: incoming,
            counterparty: incoming ? from : to,
            amount: formatAmount(v.amount, TRX_DECIMALS),
            exact: fromUnits(v.amount, TRX_DECIMALS),
            time: t.block_timestamp
          });
        });
        list.sort(function (a, b) { return b.time - a.time; });
        return list.slice(0, n);
      }
    };
  }

  var ERRORS_AR = {
    INVALID_EVM_ADDRESS: 'العنوان غير صحيح لهذه الشبكة. عناوين BNB Chain وEthereum وPolygon تبدأ بـ 0x',
    INSUFFICIENT_TOKEN: 'الرصيد غير كافٍ على هذه الشبكة',
    SAME_NETWORK: 'اختر شبكتين مختلفتين',
    BRIDGE_MAX: 'الحد الأقصى للنقل الواحد 2000 دولار. قسّم المبلغ على أكثر من عملية',
    NO_ROUTE: 'لا يوجد مسار نقل لهذا المبلغ حالياً. جرّب مبلغاً أكبر أو شبكة أخرى',
    BRIDGE_TOO_SMALL: 'المبلغ أصغر من أن تنفّذه خدمة التبديل (رسوم الشبكة قد تساوي المبلغ). جرّب 2 دولار أو أكثر',
    BRIDGE_BUSY: 'خدمة النقل مشغولة الآن. انتظر دقيقة وحاول مجدداً',
    BRIDGE_NETWORK: 'تعذّر الوصول لخدمة النقل. تحقق من الإنترنت وحاول مجدداً',
    QUOTE_EXPIRED: 'انتهت صلاحية السعر. اطلب سعراً جديداً',
    ROUTE_MISMATCH: 'رفضنا هذا المسار لأن بيانات المعاملة لا تطابق ما طلبته. لم يُرسل أي مبلغ. اطلب سعراً جديداً',
    INSUFFICIENT_NATIVE: 'الرصيد غير كافٍ للمبلغ مع رسوم الشبكة',
    NONCE_STALE: 'لم تُرسل المعاملة: الشبكة ردّت برقم تسلسل قديم. لم يُخصم شيء، حاول مرة أخرى بعد لحظات',
    LOW_GAS: 'تحتاج عملة الشبكة (BNB أو ETH أو POL) في محفظتك لدفع رسوم الإرسال على هذه الشبكة',
    EVM_NETWORK: 'تعذّر الاتصال بالشبكة. تحقق من الإنترنت وحاول مجدداً',
    EVM_REJECTED: 'رفضت الشبكة المعاملة. اطلب سعراً جديداً وحاول مجدداً',
    BAD_NETWORK: 'شبكة غير مدعومة', BAD_TOKEN: 'عملة غير مدعومة على هذه الشبكة',
    INVALID_AMOUNT: 'المبلغ غير صحيح. للكسور استخدم النقطة، مثل 1.5',
    AMOUNT_TOO_SMALL: 'المبلغ صغير جداً لهذه العملة. اكتب مبلغاً أكبر',
    TOO_MANY_DECIMALS: 'عدد الخانات العشرية أكبر من المسموح لهذه العملة. اكتب رقماً أقل خانات',
    DEVICE_KEY_LOST: 'تعذّر الوصول لمفتاح الحماية المحفوظ في هاتفك (يحدث بعد إعادة ضبط الهاتف أو نقل البيانات). احذف المحفظة من الأمان واستعدها بكلماتك الـ 12، فأموالك آمنة على الشبكة',
    WRONG_PIN: 'رمز القفل غير صحيح',
    LOCKED_OUT: 'محاولات كثيرة خاطئة. انتظر قليلاً ثم حاول مجدداً',
    PIN_FORMAT: 'رمز القفل يجب أن يكون 6 أرقام',
    NO_WALLET: 'لا توجد محفظة على هذا الجهاز',
    LOCKED: 'أُقفلت المحفظة للحماية. أدخل رمزك لفتحها ثم أعد المحاولة',
    CANCELLED: 'أُلغيت العملية',
    BAD_TOKEN: 'هذه العملة غير مدعومة على هذه الشبكة', RATE_429: 'الشبكة مشغولة الآن. انتظر قليلاً وحاول مجدداً', MARKET: 'تعذّر جلب الأسعار الآن',
    INVALID_ADDRESS: 'عنوان غير صالح على شبكة TRON',
    WRONG_NETWORK_ADDRESS: 'العنوان لا يطابق الشبكة المختارة. تحقق من الشبكة قبل الإرسال',
    ASSET_NOT_ON_NETWORK: 'هذه العملة غير متاحة على الشبكة المختارة',
    UNKNOWN_NETWORK: 'الشبكة غير مدعومة',
    SELF_SEND: 'لا يمكنك الإرسال لنفس محفظتك',
    INSUFFICIENT_USDT: 'رصيد USDT غير كافٍ',
    LOW_TRX_FOR_FEES: 'رصيد الرسوم غير كافٍ. رسوم الشبكة تُدفع بعملة TRX، أرسل إلى محفظتك 15 TRX على الأقل عبر شبكة TRON (TRC20)',
    TX_FAILED: 'فشلت المعاملة على الشبكة. غالباً بسبب عدم كفاية رصيد TRX للرسوم. لم يُرسَل المبلغ، لكن قد تُخصم رسوم الشبكة',
    HISTORY_FAILED: 'تعذّر تحميل السجل',
    SWAP_UNAVAILABLE: 'التبديل غير متاح حالياً على هذه الشبكة',
    NO_LIQUIDITY: 'لا توجد سيولة كافية لهذا التبديل',
    INSUFFICIENT_TRX: 'رصيد TRX غير كافٍ',
    PRICE_MOVED: 'تغيّر السعر أكثر من الحد المسموح. راجع المبلغ الجديد وحاول مجدداً',
    APPROVE_PENDING: 'لم تُؤكَّد الموافقة بعد على الشبكة. انتظر دقيقة ثم أعد التبديل',
    BAD_ESCROW: 'بيانات عقد الضمان غير صحيحة. حدّث الطلب، وإن تكرر تواصل مع الدعم',
    INSUFFICIENT_TRX_SWAP: 'رصيد TRX غير كافٍ. يجب أن يبقى 15 TRX على الأقل للرسوم',
    TRONWEB_NOT_LOADED: 'تعذّر تحميل مكتبة الشبكة'
  };
  function errorText(e) {
    if (typeof e === 'string') e = { message: e, raw: e }; // TronWeb يرمي نصوصاً أحياناً بدل Error
    var code = e && e.message;
    if (ERRORS_AR[code] && code !== 'EVM_NETWORK' && code !== 'EVM_REJECTED') return ERRORS_AR[code];
    // رسائل الشبكة الخام (من ethers أو خادم RPC): لا نسمّيها «خطأ إنترنت» إن كان السبب معروفاً
    var raw = String((e && (e.shortMessage || e.message)) || '') + ' ' + String(e && e.info && e.info.error && e.info.error.message || '') + ' ' + String(e && e.raw || '');
    if (/exceeds allowance/i.test(raw)) return 'لم تظهر الموافقة على الشبكة بعد. انتظر دقيقة وحاول مجدداً، ولن تُدفع الموافقة مرة ثانية';
    if (/exceeds balance/i.test(raw)) return ERRORS_AR.INSUFFICIENT_TOKEN || 'الرصيد غير كافٍ';
    if (/insufficient funds/i.test(raw)) return ERRORS_AR.LOW_GAS;
    // رسائل TRON الخام
    if (/BANDWITH_ERROR|BANDWIDTH|OUT_OF_ENERGY|Account resource insufficient|balance is not sufficient|account .* does not exist/i.test(raw)) return ERRORS_AR.LOW_TRX_FOR_FEES;
    if (/REVERT|CONTRACT_VALIDATE_ERROR/i.test(raw)) return 'رفضت شبكة TRON المعاملة. تحقق من الرصيد والعنوان وحاول مجدداً';
    if (/underpriced|below minimum|tip cap|fee too low|max fee per gas less than/i.test(raw)) return 'رفضت الشبكة رسوم المعاملة لأنها أقل من المطلوب. حاول مرة أخرى بعد دقيقة';
    if (/nonce/i.test(raw)) return 'هناك معاملة سابقة لم تُؤكَّد بعد على هذه الشبكة. انتظر دقيقة وحاول مجدداً';
    if (/execution reverted|CALL_EXCEPTION/i.test(raw)) return 'رفضت الشبكة المعاملة. جرّب مبلغاً آخر أو اطلب سعراً جديداً';
    // سبب غير معروف: نعرض مقتطفاً تقنياً قصيراً ليساعد الدعم الفني (لا يحتوي مفاتيح؛ رسائل الخادم فقط)
    var hint = String(e && e.raw || '').replace(/0x[0-9a-fA-F]{20,}/g, '0x…').trim().slice(0, 220);
    var msg = ERRORS_AR[code] || 'حدث خطأ في الاتصال بالشبكة. تحقق من الإنترنت وحاول مجدداً';
    return hint && code === 'EVM_NETWORK' ? msg + ' (' + hint + ')' : msg;
  }

  var api = {
    normalizeAddress: normalizeAddress,
    evmFees: evmFees, checkBridgeQuote: checkBridgeQuote, checkTronBridgeTx: checkTronBridgeTx, parseTronTrigger: parseTronTrigger,
    EVM_CHAINS: EVM_CHAINS,
    evmFromMnemonic: evmFromMnemonic,
    createCore: createCore,
    errorText: errorText,
    evmFees: evmFees,
    toUnits: toUnits,
    toUnitsFloor: toUnitsFloor,
    normAmount: normAmount,
    fromUnits: fromUnits,
    formatAmount: formatAmount,
    encryptSecret: encryptSecret,
    decryptSecret: decryptSecret,
    NETWORKS: NETWORKS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WalletCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
