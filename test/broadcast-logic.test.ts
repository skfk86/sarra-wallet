// رسائل المشرف على الخادم (supabase/functions/p2p/broadcast.ts): التحقق، النص للإصدارات القديمة، ونص إشعار الهاتف
import assert from 'node:assert/strict';
import * as B from '../supabase/functions/p2p/broadcast.ts';
let pass = 0; const t = (n: string, f: () => void) => { f(); pass++; console.log('✓', n); };
const NOW = Date.parse('2026-12-20T15:00:00Z');
const bad = (p: Record<string, unknown>) => assert.throws(() => B.build(p, NOW, 'id1'), /BAD_INPUT/);

t('الشكل القديم { text, hours } من لوحة إصدار قديم يُقبل', () => {
  const { v, push } = B.build({ text: 'صيانة الليلة', hours: 24 }, NOW, 'id1');
  assert.equal(push, null);
  assert.deepEqual([v.id, v.v, v.title, v.body, v.text, v.level, v.show], ['id1', 2, '', 'صيانة الليلة', 'صيانة الليلة', 'info', ['banner']]);
  assert.equal(v.until, '2026-12-21T15:00:00.000Z');
});
t('رسالة طويلة بعنوان وتنسيق: text نص عادي مختصر للإصدارات القديمة', () => {
  const body = '# السبب\nنغيّر نظام الضمان إلى **عقد ذكي**.\n\n- الإعلانات متوقفة مؤقتاً\n- الصفقات القائمة تكمل\n' + 'تفاصيل '.repeat(300);
  const { v } = B.build({ title: 'إيقاف مؤقت لإعلانات P2P', body, level: 'important', show: ['banner', 'popup'], hours: 72 }, NOW, 'id2');
  assert.ok(v.body.length > 2000 && v.body === body.trim());
  assert.ok(v.text.startsWith('إيقاف مؤقت لإعلانات P2P\nالسبب\nنغيّر نظام الضمان إلى عقد ذكي.\n\n• الإعلانات متوقفة مؤقتاً'));
  assert.ok(v.text.length <= B.LEGACY_MAX && v.text.endsWith('…'));
  assert.deepEqual(v.show, ['banner', 'popup']);
});
t('العاجل يُفتح نافذة دائماً', () => {
  assert.deepEqual(B.build({ body: 'تحذير مهم', level: 'critical', show: ['banner'], hours: 6 }, NOW, 'x').v.show, ['banner', 'popup']);
});
t('رفض المدخلات الخاطئة', () => {
  bad({ body: 'ab', hours: 24 }); bad({ body: 'نص', hours: 5 }); bad({ body: 'x'.repeat(3001), hours: 24 });
  bad({ title: 'ع'.repeat(81), body: 'نص صحيح', hours: 24 }); bad({ body: 'نص صحيح', hours: 24, level: 'urgent' });
  bad({ body: 'نص صحيح', hours: 24, show: [] }); bad({ body: 'نص صحيح', hours: 24, show: ['toast'] });
  bad({ body: 'نص صحيح', hours: 24, push: true, target: 'everyone' });
  assert.equal(B.build({ body: 'نص صحيح', hours: 720 }, NOW, 'm').v.until, '2027-01-19T15:00:00.000Z');
});
t('إشعار الهاتف: الفئة الافتراضية الكل، ونص مختصر بلا تنسيق', () => {
  const { push } = B.build({ title: 'تنبيه', body: '**مهم:** ' + 'كلمة '.repeat(200), hours: 24, push: true }, NOW, 'p');
  assert.equal(push!.target, 'all'); assert.equal(push!.title, 'تنبيه');
  assert.ok(push!.body.startsWith('مهم: كلمة') && push!.body.length <= B.PUSH_MAX && push!.body.endsWith('…'));
  assert.equal(B.build({ body: 'نص صحيح', hours: 24, push: true, target: 'ads' }, NOW, 'p').push!.target, 'ads');
  assert.equal(B.pushText('', 'سطر').title, 'صُرّة');
});
t('الرسالة المنتهية لا تُعاد للتطبيق', () => {
  assert.equal(B.live({ id: 'a', text: 'x', until: '2026-12-20T14:00:00Z' }, NOW), null);
  assert.equal(B.live({ id: 'a', text: 'x', until: '2026-12-20T16:00:00Z' }, NOW)!.id, 'a');
  assert.equal(B.live(null, NOW), null);
});
t('إعدادات أندرويد حسب الأهمية، والدفعات', () => {
  assert.equal(B.androidOpts('info').priority, 'NORMAL'); assert.equal(B.androidOpts('critical').priority, 'HIGH');
  assert.equal(B.androidOpts('important').channel_id, 'news');
  assert.deepEqual(B.batches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
console.log(pass + ' اختبار لرسائل المشرف على الخادم ناجح');
