// رسائل المشرف لكل المستخدمين (منطق صافٍ بلا شبكة، مُختبَر في test/broadcast-logic.test.ts)
// الرسالة تُحفظ في settings.broadcast وتظهر داخل التطبيق (شريط و/أو نافذة)، ومعها اختيارياً إشعار هاتف (Firebase)
// يصل والتطبيق مقفول. الحقل text يبقى نصاً عادياً قصيراً لأن الإصدارات القديمة (1.0.18 وما قبلها) تعرضه وحده في الشريط.
export const LEVELS = ['info', 'important', 'critical'] as const;
export const SHOWS = ['banner', 'popup'] as const;
export const TARGETS = ['all', 'verified', 'ads'] as const;
export const HOURS = [6, 24, 72, 168, 720];
export const MAX_TITLE = 80, MAX_BODY = 3000, LEGACY_MAX = 1000, PUSH_MAX = 480;
export type Level = typeof LEVELS[number];
export type Target = typeof TARGETS[number];
export type Broadcast = { id: string; v: 2; title: string; body: string; text: string; level: Level; show: string[]; at: string; until: string; push?: { target: Target; users: number; devices: number; sent: number } };

// نص عادي من التنسيق البسيط: **عريض** ← عريض، «# عنوان» ← عنوان، «- نقطة» ← «• نقطة»
export function plain(s: string): string {
  return String(s || '').replace(/\r\n?/g, '\n').split('\n').map((l) => {
    const t = l.trim();
    if (/^#{1,3}\s+/.test(t)) return t.replace(/^#{1,3}\s+/, '');
    if (/^[-•*]\s+/.test(t)) return '• ' + t.replace(/^[-•*]\s+/, '');
    return t;
  }).join('\n').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
}
export function cut(s: string, n: number): string { return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; }

// يتحقق من مدخلات المشرف ويبني الرسالة. الشكل القديم { text, hours } (لوحة إصدار قديم) يُقبل كنص بلا عنوان.
export function build(p: Record<string, unknown>, now: number, id: string): { v: Broadcast; push: { target: Target; title: string; body: string } | null } {
  const title = String(p.title ?? '').replace(/\s+/g, ' ').trim();
  const body = String(p.body ?? p.text ?? '').replace(/\r\n?/g, '\n').trim();
  const hours = Number(p.hours);
  if (body.length < 3 || body.length > MAX_BODY || title.length > MAX_TITLE) throw new Error('BAD_INPUT');
  if (!HOURS.includes(hours)) throw new Error('BAD_INPUT');
  const level = (p.level === undefined ? 'info' : p.level) as Level;
  if (!LEVELS.includes(level)) throw new Error('BAD_INPUT');
  let show = Array.isArray(p.show) ? [...new Set(p.show.map(String))] : ['banner'];
  if (!show.length || show.some((s) => !(SHOWS as readonly string[]).includes(s))) throw new Error('BAD_INPUT');
  if (level === 'critical' && !show.includes('popup')) show = [...show, 'popup']; // العاجل يُفتح نافذة لا بد من قراءتها
  show = SHOWS.filter((s) => show.includes(s));
  let push: { target: Target; title: string; body: string } | null = null;
  if (p.push === true) {
    const target = (p.target === undefined ? 'all' : p.target) as Target;
    if (!TARGETS.includes(target)) throw new Error('BAD_INPUT');
    push = { target, ...pushText(title, body) };
  }
  const text = cut((title ? title + '\n' : '') + plain(body), LEGACY_MAX);
  const v: Broadcast = { id, v: 2, title, body, text, level, show, at: new Date(now).toISOString(), until: new Date(now + hours * 3600000).toISOString() };
  return { v, push };
}
// عنوان الإشعار ونصه: شريط الهاتف يعرض نصاً قصيراً (ويتمدد عند السحب)، والضغط يفتح الرسالة كاملة في التطبيق
export function pushText(title: string, body: string): { title: string; body: string } {
  const pl = plain(body);
  return { title: title || 'صُرّة', body: cut(pl.replace(/\n+/g, '\n'), PUSH_MAX) };
}
// ما يُعاد للتطبيق: رسالة سارية فقط
export function live(v: unknown, now: number): Broadcast | null {
  const b = v as Broadcast | undefined;
  return b && b.text && (!b.until || Date.parse(b.until) > now) ? b : null;
}
// إعدادات أندرويد للإشعار حسب الأهمية: قناة «إعلانات» (الإصدارات القديمة بلا هذه القناة يعرضه أندرويد في القناة العامة)
export function androidOpts(level: Level) {
  return { priority: level === 'info' ? 'NORMAL' : 'HIGH', ttl: '259200s', channel_id: 'news', sound: 'default', visibility: 'PUBLIC', tag: 'bc' };
}
// أجهزة بلا تكرار، ثم إرسال على دفعات حتى لا يُفتح مئات الاتصالات معاً
export function batches<T>(list: T[], n: number): T[][] {
  const out: T[][] = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out;
}
