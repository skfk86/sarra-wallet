// بوابة الدفع للتجار — API صُرّة
//   للتاجر (مفتاح API في ترويسة Authorization: Bearer sk_live_…):
//     POST /v1/invoices            إنشاء فاتورة
//     GET  /v1/invoices/:id        حالة فاتورة
//     GET  /v1/invoices            آخر الفواتير
//     GET  /v1/balance             رصيد الحساب
//   لصفحة الدفع (بلا مفتاح):   GET /v1/public/:id
//   لتطبيق صُرّة (طلب موقّع بالمحفظة): POST /v1/merchant  { message, signature }
//   للجدولة (كل دقيقة، ترويسة x-cron): POST /cron  ← يطابق التحويلات ويرسل الإشعارات
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { TronWeb } from 'npm:tronweb@6.0.4';
import { createApp } from './app.ts';

const env = (k: string, d = '') => (Deno.env.get(k) ?? d).replace(/[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const tw = new TronWeb({ fullHost: 'https://api.trongrid.io' });
const FEE_BPS = Number(env('PAY_FEE_BPS', '50'));                                   // 0.5%
const FEE_MIN = BigInt(Math.round(Number(env('PAY_FEE_MIN_USDT', '0.02')) * 1e6));  // بحد أدنى 0.02 USDT
const TOPUP: Record<string, string> = { tron: env('PAY_TOPUP_TRON'), evm: env('PAY_TOPUP_EVM') }; // عناويننا لاستلام شحن الرصيد
const units = (k: string, d: string, max = 1e6) => BigInt(Math.round(Math.min(max, Math.max(0, Number(env(k, d)) || 0)) * 1e6));
const PAY_PAGE = env('PAY_PAGE_URL', 'https://pay.sarrapay.com/');
const TRON_KEY = env('TRONGRID_API_KEY');
const RPCS: Record<string, string[]> = {
  // مصدر ثانٍ مستقل للتأكيد (alt يبدأ به). إن تعذّر يُرجع للأول كما في بقية الشبكات
  tron: ['https://api.trongrid.io/jsonrpc', 'https://tron-rpc.publicnode.com/jsonrpc'],
  bsc: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org'],
  polygon: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org'],
  eth: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org']
};

// alt: نبدأ بآخر خادم في القائمة، فيكون التأكيد الثاني من مصدر غير الذي أعطى السجلات عادةً
async function rpc(net: string, method: string, params: unknown[], alt?: string) {
  let last: unknown;
  for (const u of alt ? [...RPCS[net]].reverse() : RPCS[net]) {
    try {
      const call = async (m: string, pr: unknown[]) => {
        const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...(net === 'tron' && TRON_KEY ? { 'TRON-PRO-API-KEY': TRON_KEY } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: m, params: pr }), signal: AbortSignal.timeout(12000) });
        const j = await r.json(); if (j.error) throw new Error(j.error.message || 'RPC'); return j.result;
      };
      // خادم متأخر عن البلوك المطلوب يعيد سجلات ناقصة بلا خطأ، فتُفوَّت دفعات. نتحقق أنه وصل إلى نهاية النطاق قبل سؤاله
      if (method === 'eth_getLogs') {
        const to = parseInt(String((params[0] as { toBlock?: string })?.toBlock || '0'), 16);
        if (to && parseInt(await call('eth_blockNumber', []), 16) < to) throw new Error('RPC_BEHIND');
      }
      return await call(method, params);
    } catch (e) { last = e; }
  }
  throw last;
}
function expand6(v: string): number[] | null {
  v = v.split('%')[0];
  if (/\d+\.\d+\.\d+\.\d+$/.test(v)) return null; // IPv4 مضمّن: يُرفض
  const parts = v.split('::'); if (parts.length > 2) return null;
  const a = parts[0] ? parts[0].split(':') : [], b = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const fill = parts.length === 2 ? 8 - a.length - b.length : 0; if (fill < 0 || (parts.length === 1 && a.length !== 8)) return null;
  const all = [...a, ...Array(fill).fill('0'), ...b];
  if (all.length !== 8 || all.some((x) => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  return all.map((x) => parseInt(x, 16));
}
function privateIp(ip: string) {
  const v = ip.toLowerCase();
  if (v.includes(':')) {
    // IPv6: نوسّع العنوان إلى 8 مجموعات ونقبل فقط العناوين العامة (2000::/3) خارج النطاقات المحجوزة.
    // كل صيغة أخرى (::7f00:1، ::a9fe:a9fe، fec0::، عناوين IPv4 مضمّنة...) تُعامل كخاصة
    const g = expand6(v); if (!g) return true;
    const w0 = g[0], w1 = g[1];
    if ((w0 & 0xe000) !== 0x2000) return true;           // ليس ضمن 2000::/3
    if (w0 === 0x2001 && w1 < 0x0200) return true;       // 2001::/23 محجوز (Teredo 2001:0::/32 وغيره)
    if (w0 === 0x2001 && w1 === 0x0db8) return true;     // توثيق
    if (w0 === 0x2002) return true;                      // 6to4 يضمّن IPv4
    if (w0 === 0x3fff || w0 === 0x3ffe) return true;     // توثيق/قديم
    return false;
  }
  const q4 = v.split('.'); const [a, b, c] = q4.map(Number);
  if (q4.length !== 4 || !q4.every((x) => /^\d{1,3}$/.test(x) && Number(x) <= 255)) return true; // غير مفهوم = يُعامل كخاص
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    || (a === 198 && (b === 18 || b === 19)) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
}
async function safeHookFetch(url: string | URL | Request, init?: RequestInit) {
  const host = new URL(String(url instanceof Request ? url.url : url)).hostname.replace(/^\[|\]$/g, '');
  // عنوان IP مكتوب مباشرة يُفحص كما هو؛ واسم لا يُحلّ لأي عنوان يُرفض (كان يُسمح له بالمرور)
  const literal = /^[\d.]+$/.test(host) || host.includes(':');
  const ips = literal ? [host] : [...await Deno.resolveDns(host, 'A').catch(() => [] as string[]), ...await Deno.resolveDns(host, 'AAAA').catch(() => [] as string[])];
  if (!ips.length || ips.some(privateIp)) throw new Error('BLOCKED_PRIVATE_HOST');
  return fetch(url, { ...init, redirect: 'manual' }); // لا نتبع تحويلاً إلى عنوان آخر لم نفحصه
}

const app = createApp({
  db, rpc, fetch: safeHookFetch, now: () => Date.now(),
  verify: async (message, signature) => await tw.trx.verifyMessageV2(message, signature),
  cfg: { feeBps: FEE_BPS, feeMin: FEE_MIN, topup: TOPUP, payPage: PAY_PAGE, grace: units('PAY_GRACE_USDT', '0.5', 5) /* سقف 5 USDT: خطأ كتابة في السر لا يفتح هامشاً كبيراً */, lowCredit: units('PAY_LOW_USDT', '1') }
});
Deno.serve((req) => app.handle(req));
