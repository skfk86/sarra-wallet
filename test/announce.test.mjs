// رسائل المشرف داخل التطبيق (src/logic/announce.js): التنسيق الآمن ومتى يظهر الشريط والنافذة
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../src/logic/announce.js');
let pass = 0; const t = (n, f) => { f(); pass++; console.log('✓', n); };

t('التنسيق: فقرات وعنوان فرعي ونقاط وعريض', () => {
  const b = L.parseBody('# لماذا؟\nنريد أمان **أكثر**\nللجميع\n\n- النقطة الأولى\n• الثانية\nبعد القائمة');
  assert.deepEqual(b.map((x) => x.t), ['h', 'p', 'ul', 'p']);
  assert.deepEqual(b[1].parts, [{ b: false, s: 'نريد أمان ' }, { b: true, s: 'أكثر' }, { b: false, s: '\nللجميع' }]);
  assert.equal(b[2].items.length, 2); assert.equal(b[2].items[1][0].s, 'الثانية');
});
t('لا HTML: الوسوم تبقى نصاً عادياً', () => {
  const b = L.parseBody('<img src=x onerror=alert(1)>');
  assert.equal(b[0].parts[0].s, '<img src=x onerror=alert(1)>'); assert.equal(b[0].parts[0].b, false);
});
t('نص عادي للمعاينة', () => {
  assert.equal(L.plainBody('**مهم**: السوق\n- أ\n- ب'), 'مهم: السوق\n• أ\n• ب');
  const n = L.annNormalize({ id: 'a', body: 'كلمة '.repeat(60) });
  assert.ok(L.annPreview(n, 50).length <= 50 && L.annPreview(n, 50).endsWith('…'));
});
t('الرسالة القديمة {id, text} تُعرض شريطاً عادياً', () => {
  const n = L.annNormalize({ id: 'zz', text: 'مرحباً', until: '2099-01-01T00:00:00Z' });
  assert.deepEqual([n.level, n.show, n.body, n.title], ['info', ['banner'], 'مرحباً', '']);
  assert.equal(L.bannerOn(n, null, null), true); assert.equal(L.popupDue(n, null), false);
  assert.equal(L.bannerOn(n, 'zz', null), false, 'أخفاها المستخدم');
  assert.equal(L.annNormalize(null), null); assert.equal(L.annNormalize({ id: 'x' }), null);
});
t('النافذة مرة واحدة حتى «فهمت»', () => {
  const n = L.annNormalize({ id: 'p1', body: 'نص', show: ['popup'] });
  assert.equal(L.popupDue(n, null), true); assert.equal(L.popupDue(n, 'p1'), false);
  assert.equal(L.bannerOn(n, null, null), false, 'نافذة فقط بلا شريط');
});
t('العاجل: نافذة دائماً، وشريطه لا يختفي قبل القراءة', () => {
  const n = L.annNormalize({ id: 'c1', body: 'تحذير', level: 'critical', show: ['banner'] });
  assert.deepEqual(n.show, ['banner', 'popup']);
  assert.equal(L.bannerOn(n, null, null), true);
  const p = L.annNormalize({ id: 'c2', body: 'تحذير', level: 'critical', show: ['popup'] });
  assert.equal(L.bannerOn(p, null, null), true, 'شريط مؤقت حتى يقرأ');
  assert.equal(L.bannerOn(p, null, 'c2'), false, 'بعد القراءة: نافذة فقط كما اختار المشرف');
  assert.equal(L.annNormalize({ id: 'q', body: 'x', level: 'zzz' }).level, 'info');
});
t('«اقرأ الرسالة كاملة» للطويلة أو ذات العنوان أو متعددة الأسطر', () => {
  assert.equal(L.annIsLong(L.annNormalize({ id: 'a', body: 'قصيرة' })), false);
  assert.equal(L.annIsLong(L.annNormalize({ id: 'a', body: 'قصيرة', title: 'عنوان' })), true);
  assert.equal(L.annIsLong(L.annNormalize({ id: 'a', body: 'سطر\nسطر' })), true);
});
console.log(pass + ' اختبار لرسائل المشرف ناجح');
