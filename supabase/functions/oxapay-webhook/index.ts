// إشعارات OxaPay: تأكيد إيداع البائع في الضمان
// الأمان: نتحقق من توقيع HMAC-SHA512، ثم لا نثق بمحتوى الإشعار ونسأل OxaPay مباشرة عن الحالة
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import * as L from '../_shared/logic.ts';

// نزيل المسافات والحروف المخفية التي تلتصق عند نسخ المفاتيح من الجوال (مثل U+200B)
const env = (k: string, d = '') => (Deno.env.get(k) ?? d).replace(/[\s\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '');
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const MERCHANT_KEY = env('OXAPAY_MERCHANT_KEY');
const PAYOUT_KEY = env('OXAPAY_PAYOUT_KEY');
const MAX_PAYOUT = env('P2P_MAX_PAYOUT_USDT', L.DEFAULT_MAX_PAYOUT_USDT);

async function hmacHex(key: string, data: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function audit(order_id: string | null, event: string, detail: unknown = null) {
  await db.from('audit_log').insert({ order_id, actor: 'oxapay', event, detail });
}

let badWin = 0, badN = 0;
Deno.serve(async (req) => {
  if (Number(req.headers.get('content-length') || 0) > 65536) return new Response('too large', { status: 413 });
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const raw = await req.text();
  const given = (req.headers.get('HMAC') || req.headers.get('hmac') || '').toLowerCase();
  if (!MERCHANT_KEY || !given || !safeEqual(given, await hmacHex(MERCHANT_KEY, raw))) {
    // لا نسجّل كل محاولة مزوّرة (حتى لا يُغرق أحد سجل التدقيق بطلبات عشوائية): 20 في الدقيقة كحد أقصى
    const now = Date.now(); if (now - badWin > 60000) { badWin = now; badN = 0; }
    if (++badN <= 20) await audit(null, 'webhook_bad_hmac');
    return new Response('bad signature', { status: 401 });
  }
  let body: Record<string, any> = {};
  try { body = JSON.parse(raw); } catch { return new Response('ok'); }
  const trackId = String(body.track_id ?? body.trackId ?? '');
  if (!trackId || (body.type && String(body.type).toLowerCase() !== 'payment' && String(body.type).toLowerCase() !== 'white_label')) {
    return new Response('ok');
  }
  const { data: o } = await db.from('orders').select('*').eq('deposit_track_id', trackId).maybeSingle();
  if (!o) { await audit(null, 'webhook_unknown_track', { trackId }); return new Response('ok'); }

  // المصدر الموثوق: استعلام مباشر من OxaPay
  const res = await fetch('https://api.oxapay.com/v1/payment/' + encodeURIComponent(trackId), {
    headers: { merchant_api_key: MERCHANT_KEY, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  const info = res ? (await res.json().catch(() => ({})))?.data : null;
  // تعذّر السؤال: نرد بخطأ ليعيد OxaPay إرسال الإشعار، بدل 200 تضيع معه الدفعة
  if (!res || !res.ok || !info) { await audit(o.id, 'webhook_query_failed', { http: res?.status ?? 0 }); return new Response('retry', { status: 503 }); }
  if (!L.isPaidStatus(info.status)) { await audit(o.id, 'webhook_status', { status: info?.status ?? body.status }); return new Response('ok'); }
  if (!L.paymentMatches(info, o)) { await audit(o.id, 'webhook_amount_mismatch', { amount: info.amount, currency: info.currency }); return new Response('ok'); }

  let st = o.status;
  if (st === 'awaiting_deposit') {
    const { data: off } = await db.from('offers').select('pay_window_min').eq('id', o.offer_id).single();
    const deadline = new Date(Date.now() + (off?.pay_window_min || 15) * 60000).toISOString();
    const { data } = await db.from('orders').update({ status: 'funded', funded_at: new Date().toISOString(), pay_deadline: deadline })
      .eq('id', o.id).eq('status', 'awaiting_deposit').select().maybeSingle();
    if (data) await audit(o.id, 'funded', { amount: info.amount });
    else {
      // تغيّرت الحالة بين القراءة والتحديث (أُلغي الطلب في نفس اللحظة): نعيد القراءة، والملغي يُعاد إيداعه للبائع
      const { data: now } = await db.from('orders').select('status').eq('id', o.id).maybeSingle();
      st = now?.status;
      if (st === 'cancelled') await audit(o.id, 'webhook_race_cancelled', null);
    }
  }
  if (st === 'cancelled') {
    // وصل الإيداع بعد إلغاء الطلب (مثلاً بعد انتهاء المهلة): نعيده للبائع تلقائياً
    const { data: locked } = await db.from('orders').update({ status: 'refunding' }).eq('id', o.id).eq('status', 'cancelled').select().maybeSingle();
    if (locked) {
      try {
        // نفس حارس التحرير: info هنا من سؤال OxaPay المباشر أعلاه، والمبلغ تحت السقف ولا يتجاوز المودَع
        const refundAmt = L.refundAmount(L.escrowBase(o), o.network === 'BEP20' ? env('P2P_NETWORK_FEE_BEP20', '0.3') : env('P2P_NETWORK_FEE_USDT', '1'));
        const g = L.payoutGuard(info, o, refundAmt, MAX_PAYOUT); if (g) throw new Error('OXAPAY: ' + g);
        // منع إعادة الدفع من سجل OxaPay (نفس فحص p2p): دفعة قائمة لهذا الطلب أو تعذّر الفحص = لا دفع
        let prev: Record<string, any> | null;
        try {
          const t = Date.parse(String(o.created_at || '')); if (!isFinite(t)) throw new Error('HISTORY_NO_DATE');
          const from = Math.floor(t / 1000) - 86400;
          prev = await L.findPayoutForOrder(String(o.id), async (page) => {
            const hr = await fetch(`https://api.oxapay.com/v1/payout?from_date=${from}&size=100&page=${page}`, { headers: { payout_api_key: PAYOUT_KEY, 'Content-Type': 'application/json' } });
            const hj = await hr.json().catch(() => ({}));
            if (!hr.ok || (hj.status && hj.status !== 200)) throw new Error('HISTORY_HTTP');
            return hj.data;
          });
        } catch { throw new Error('OXAPAY: GUARD_HISTORY_UNVERIFIED'); }
        if (prev) throw new Error('OXAPAY: GUARD_ALREADY_PAID_OXAPAY ' + String(prev.track_id || '').slice(0, 40));
        const r = await fetch('https://api.oxapay.com/v1/payout', {
          method: 'POST', headers: { payout_api_key: PAYOUT_KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: L.payoutTarget(o, 'refund'), amount: Number(refundAmt), currency: 'USDT', network: o.network || 'TRC20', description: L.payoutDescription('late_refund', o.id) })
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || (j.status && j.status !== 200)) throw new Error('OXAPAY: ' + (j.message || String(r.status)));
        await db.from('orders').update({ status: 'refunded', payout_track_id: j.data?.track_id ?? null }).eq('id', o.id);
        await audit(o.id, 'late_deposit_refunded', { track_id: j.data?.track_id });
      } catch (e) {
        const m = String((e as Error).message);
        await db.from('orders').update({ status: 'refund_failed', payout_error: ((m.startsWith('OXAPAY:') ? '' : 'UNKNOWN_RESULT: ') + m).slice(0, 300) }).eq('id', o.id);
        await audit(o.id, 'late_deposit_refund_failed', { error: m });
      }
    }
  }
  return new Response('ok');
});
