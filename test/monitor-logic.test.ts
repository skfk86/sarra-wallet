import assert from 'node:assert/strict';
import * as L from '../supabase/functions/monitor/logic.ts';
const now = Date.parse('2026-11-25T12:00:00Z'), ago = (m: number) => new Date(now - m * 60000).toISOString();
let n = 0; const t = (name: string, f: () => void) => { f(); n++; console.log('✓ ' + name); };
t('الماسح السليم والطلبات الحديثة: لا تنبيه', () => {
  assert.deepEqual(L.alerts(now, [{ chain: 'bsc', updated_at: ago(1) }], [{ id: 'a'.repeat(36), status: 'paid', updated_at: ago(30) }]), []);
});
t('ماسح متوقف + طلب فشل تحريره + طلب عالق', () => {
  const a = L.alerts(now, [{ chain: 'tron', updated_at: ago(10) }], [{ id: 'f1234567xx', status: 'release_failed', updated_at: ago(1) }, { id: 's1234567xx', status: 'funded', updated_at: ago(7 * 60) }]);
  assert.equal(a.length, 3); assert.match(a[0], /tron منذ 10/); assert.match(a[1], /f1234567/); assert.match(a[2], /s1234567/);
});
t('لا يتكرر نفس التنبيه قبل ساعة ولو تغيّر العدد', () => {
  const sent = { [L.keyOf('⛔ ماسح الإشعارات متوقف على tron منذ 10 دقيقة')]: now - 60000 };
  assert.equal(L.due('⛔ ماسح الإشعارات متوقف على tron منذ 11 دقيقة', sent, now), false);
  assert.equal(L.due('⛔ ماسح الإشعارات متوقف على tron منذ 70 دقيقة', sent, now + 3600000), true);
});
t('سر الجدولة: مطابقة تامة فقط، ورفض السر القصير أو الفارغ', () => {
  const sec = 'a'.repeat(64);
  assert.equal(L.secretOk(sec, sec), true); assert.equal(L.secretOk(sec.slice(0, 63) + 'b', sec), false);
  assert.equal(L.secretOk(sec + 'a', sec), false); assert.equal(L.secretOk('', sec), false); assert.equal(L.secretOk(null, sec), false);
  assert.equal(L.secretOk('short', 'short'), false);
});
t('التنظيف اليومي: مرة كل 24 ساعة، والحالات المغلقة فقط', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  assert.equal(L.purgeDue(undefined, now), true); assert.equal(L.purgeDue('', now), true);
  assert.equal(L.purgeDue(String(now - 3600000), now), false); assert.equal(L.purgeDue(String(now - 25 * 3600000), now), true);
  for (const s of [...L.OPEN, ...L.FAILED]) assert.ok(!L.CLOSED.includes(s), s); // لا يُمسّ مفتوح أو نزاع أو فاشل
  assert.equal(L.RETAIN_DAYS, 180); assert.equal(L.DONE_DAYS, 3);
});
t('النزاع: رسالة خاصة كل 6 ساعات، ولا يُحسب ضمن العالق', () => {
  const a = L.alerts(now, [], [{ id: '6413d88fxx', status: 'disputed', updated_at: ago(15 * 60) }]);
  assert.deepEqual(a, ['⚖️ نزاع ينتظر حكمك: 6413d88f منذ 15 ساعة']);
  const sent = { [L.keyOf(a[0])]: now };
  assert.equal(L.due('⚖️ نزاع ينتظر حكمك: 6413d88f منذ 16 ساعة', sent, now + 3600000), false);
  assert.equal(L.due('⚖️ نزاع ينتظر حكمك: 6413d88f منذ 21 ساعة', sent, now + 6 * 3600000), true);
  assert.deepEqual(L.alerts(now, [], [{ id: 'x', status: 'disputed', updated_at: ago(60) }]), []);
});
t('ماسح eth: لا تنبيه قبل 10 دقائق، والشبكات الأخرى بعد 3', () => {
  assert.deepEqual(L.alerts(now, [{ chain: 'eth', updated_at: ago(5) }], []), []);
  assert.match(L.alerts(now, [{ chain: 'eth', updated_at: ago(10) }], [])[0], /eth منذ 10/);
  assert.match(L.alerts(now, [{ chain: 'bsc', updated_at: ago(3) }], [])[0], /bsc منذ 3/);
});
t('تحويل عالق (releasing/refunding) بعد 10 دقائق، وأحداث الإيداع، والنبضة اليومية', () => {
  assert.deepEqual(L.alerts(now, [], [{ id: 'r1234567xx', status: 'releasing', updated_at: ago(5) }]), []);
  assert.match(L.alerts(now, [], [{ id: 'r1234567xx', status: 'releasing', updated_at: ago(12) }])[0], /🔁 1 .*r1234567 \(releasing\)/);
  assert.match(L.alerts(now, [], [], [{ order_id: 'w1234567xx', event: 'webhook_query_failed' }, { order_id: null, event: 'funded' }])[0], /💰 1 .*w1234567/);
  const sent = { [L.keyOf(L.HEARTBEAT)]: now };
  assert.equal(L.due(L.HEARTBEAT, sent, now + 3 * 3600000), false); assert.equal(L.due(L.HEARTBEAT, sent, now + 24 * 3600000), true);
});

console.log('\n' + n + ' اختبارات التنبيه نجحت');
