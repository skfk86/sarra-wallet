// منطق التنبيه (بلا شبكة) — يُختبر في test/monitor-logic.test.ts
// الشروط من تقرير المراجعة: تأخر الماسح أو توقفه، وطلبات P2P عالقة أو فشل تحريرها/إعادتها.
export type ScanRow = { chain: string; updated_at: string };
export type OrderRow = { id: string; status: string; updated_at: string };
export const STALE_SCAN_MIN = 3;          // الماسح لم يحدّث شبكة منذ 3 دقائق = متوقف
export const STALE_SCAN_MIN_BY: Record<string, number> = { eth: 10 }; // eth بطيء الاستجابة أحياناً: لا ننبّه على تأخير عابر
export const DISPUTE_EVERY_MS = 6 * 3600000; // تذكير النزاع كل 6 ساعات
export const STUCK_ORDER_H = 6;           // طلب في حالة وسيطة أكثر من 6 ساعات
export const FAILED = ['release_failed', 'refund_failed', 'late_deposit_refund_failed'];
export const OPEN = ['awaiting_deposit', 'paying', 'funded', 'paid', 'disputed'];
export const MIDWAY = ['releasing', 'refunding']; // تحويل بدأ ولم تُعرف نتيجته: أخطر حالة عالقة
export const MIDWAY_MIN = 10;
export const HEARTBEAT = '💚 المراقبة تعمل';
export const WATCH_EVENTS = ['webhook_query_failed', 'webhook_amount_mismatch', 'webhook_race_cancelled'];
export type EventRow = { order_id: string | null; event: string };

export function alerts(now: number, scans: ScanRow[], orders: OrderRow[], events: EventRow[] = []): string[] {
  const out: string[] = [], min = (t: string) => Math.round((now - Date.parse(t)) / 60000);
  for (const s of scans) { const m = min(s.updated_at); if (m >= (STALE_SCAN_MIN_BY[s.chain] ?? STALE_SCAN_MIN)) out.push('⛔ ماسح الإشعارات متوقف على ' + s.chain + ' منذ ' + m + ' دقيقة'); }
  const failed = orders.filter((o) => FAILED.includes(o.status));
  if (failed.length) out.push('🚨 ' + failed.length + ' طلب P2P بحالة فشل: ' + failed.slice(0, 5).map((o) => o.id.slice(0, 8) + ' (' + o.status + ')').join('، '));
  // النزاع لا يُحلّ وحده: رسالة خاصة تطلب حكم المشرف، لكل طلب على حدة
  for (const o of orders.filter((o) => o.status === 'disputed' && min(o.updated_at) >= STUCK_ORDER_H * 60).slice(0, 5))
    out.push('⚖️ نزاع ينتظر حكمك: ' + o.id.slice(0, 8) + ' منذ ' + Math.floor(min(o.updated_at) / 60) + ' ساعة');
  const stuck = orders.filter((o) => OPEN.includes(o.status) && o.status !== 'disputed' && min(o.updated_at) >= STUCK_ORDER_H * 60);
  if (stuck.length) out.push('⏳ ' + stuck.length + ' طلب P2P عالق أكثر من ' + STUCK_ORDER_H + ' ساعات: ' + stuck.slice(0, 5).map((o) => o.id.slice(0, 8) + ' (' + o.status + ')').join('، '));
  const mid = orders.filter((o) => MIDWAY.includes(o.status) && min(o.updated_at) >= MIDWAY_MIN);
  if (mid.length) out.push('🔁 ' + mid.length + ' طلب P2P عالق أثناء التحويل أكثر من ' + MIDWAY_MIN + ' دقائق: ' + mid.slice(0, 5).map((o) => o.id.slice(0, 8) + ' (' + o.status + ')').join('، '));
  // إيداعات تحتاج نظرة: OxaPay لم يُجب، أو مبلغ غير مطابق، أو إيداع وصل لطلب ملغي (يُعاد تلقائياً)
  const ev = events.filter((e) => WATCH_EVENTS.includes(e.event));
  if (ev.length) out.push('💰 ' + ev.length + ' حدث إيداع يحتاج مراجعة: ' + ev.slice(0, 5).map((e) => String(e.order_id || '').slice(0, 8) + ' (' + e.event + ')').join('، '));
  return out;
}
// لا نكرر نفس التنبيه كل دقيقة: بصمة النص تُحفظ، ويُعاد الإرسال بعد ساعة إن استمرت المشكلة
export function due(msg: string, sent: Record<string, number>, now: number, everyMs = msg.startsWith('⚖️') ? DISPUTE_EVERY_MS : msg === HEARTBEAT ? 24 * 3600000 : 3600000): boolean {
  const k = keyOf(msg); return !(sent[k] && now - sent[k] < everyMs);
}
export const keyOf = (msg: string) => msg.replace(/\d+/g, '#');

// مقارنة ثابتة الزمن لسر الجدولة: لا تكشف مدة المقارنة كم حرفاً صحيحاً. السر يجب أن يكون 32 حرفاً على الأقل
export function secretOk(given: string | null, secret: string): boolean {
  if (!secret || secret.length < 32 || typeof given !== 'string') return false;
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(secret);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i % (a.length || 1)] ?? 0) ^ b[i];
  return diff === 0 && a.length === b.length;
}

// ===== الاحتفاظ بالبيانات: تنظيف يومي (180 يوماً) =====
export const RETAIN_DAYS = 180;
export const CLOSED = ['released', 'cancelled', 'refunded'];
export const DONE_DAYS = 3; // الصفقة الناجحة: تُنظَّف بعد 3 أيام (قرار المالك)
// مرة كل 24 ساعة على الأكثر (الدالة تُستدعى كل 5 دقائق)
export function purgeDue(lastAt: string | undefined, now: number): boolean {
  const t = Number(lastAt || 0); return !(t > 0) || now - t >= 24 * 3600000;
}
