// تنبيه آلي للمطوّر على تيليغرام (تقرير المراجعة: «المراقبة والتنبيه»). تستدعيه الجدولة كل 5 دقائق بترويسة x-cron.
// الأسرار: TELEGRAM_BOT_TOKEN وTELEGRAM_CHAT_ID يضيفها المطوّر بنفسه. بدونها تُرجع الدالة التنبيهات فقط ولا ترسل.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import * as L from './logic.ts';

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

Deno.serve(async (req) => {
  const { data: cfg } = await db.from('push_cfg').select('k,v').in('k', ['cron_secret', 'monitor_sent', 'purge_at']);
  const get = (k: string) => (cfg || []).find((r) => r.k === k)?.v || '';
  if (!L.secretOk(req.headers.get('x-cron'), get('cron_secret'))) return new Response('forbidden', { status: 403 });
  const now = Date.now();
  const [{ data: scans }, { data: orders }, { data: events }] = await Promise.all([
    db.from('push_state').select('chain,updated_at'),
    db.from('orders').select('id,status,updated_at').in('status', [...L.FAILED, ...L.OPEN, ...L.MIDWAY]).limit(500),
    db.from('audit_log').select('order_id,event').in('event', L.WATCH_EVENTS).gte('created_at', new Date(now - 3600000).toISOString()).limit(50)
  ]);
  const list = L.alerts(now, scans || [], orders || [], events || []);
  list.push(L.HEARTBEAT); // نبضة يومية: غيابها يعني أن المراقبة نفسها متوقفة
  let sent: Record<string, number> = {}; try { sent = JSON.parse(get('monitor_sent') || '{}'); } catch { /* */ }
  const fresh = list.filter((m) => L.due(m, sent, now));
  const tok = env('TELEGRAM_BOT_TOKEN'), chat = env('TELEGRAM_CHAT_ID');
  if (fresh.length && tok && chat) {
    const r = await fetch('https://api.telegram.org/bot' + tok + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: 'صُرّة — تنبيه\n' + fresh.join('\n') }), signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (r && r.ok) { for (const m of fresh) sent[L.keyOf(m)] = now; await db.from('push_cfg').upsert({ k: 'monitor_sent', v: JSON.stringify(sent) }); }
  }
  // تنظيف يومي: صور إيصالات الطلبات المنتهية منذ 180 يوماً من المخزن أولاً، ثم sarra_purge (ترحيل 028).
  // أي فشل لا يوقف التنبيهات، ويُعاد في الدورة التالية لأن purge_at لا يُحدَّث إلا بعد نجاح الخطوتين
  let purge: unknown = null;
  if (L.purgeDue(get('purge_at'), now)) {
    try {
      const cut = new Date(now - L.RETAIN_DAYS * 864e5).toISOString(); let files = 0;
      const done = new Date(now - L.DONE_DAYS * 864e5).toISOString();
      const [{ data: old }, { data: ok }] = await Promise.all([
        db.from('orders').select('id').in('status', ['cancelled', 'refunded']).lt('updated_at', cut).limit(1000),
        db.from('orders').select('id').eq('status', 'released').lt('updated_at', done).limit(1000)]);
      const ids = [...(old || []), ...(ok || [])].map((o) => o.id);
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100);
        const [{ data: rec }, { data: im }] = await Promise.all([
          db.from('order_receipts').select('path').in('order_id', part),
          db.from('messages').select('image_path').in('order_id', part).not('image_path', 'is', null)]); // صور المحادثة (1.0.24): تُحذف قبل أن يحذف sarra_purge رسائلها
        const imgs = (im || []).map((r) => r.image_path as string);
        if (imgs.length) { const { error } = await db.storage.from('receipts').remove(imgs); if (error) throw error; files += imgs.length; }
        const paths = (rec || []).map((r) => r.path);
        if (!paths.length) continue;
        const { error } = await db.storage.from('receipts').remove(paths); if (error) throw error;
        await db.from('order_receipts').delete().in('path', paths); files += paths.length;
      }
      const { data: res, error } = await db.rpc('sarra_purge', { p_days: L.RETAIN_DAYS }); if (error) throw error;
      purge = { receipts: files, ...(res as Record<string, number>) };
      await db.from('push_cfg').upsert({ k: 'purge_at', v: String(now) });
    } catch (e) { purge = { error: String((e as Error)?.message || e).slice(0, 160) }; }
  }
  return Response.json({ purge, alerts: list, sent: fresh.length && tok && chat ? fresh.length : 0 });
});
