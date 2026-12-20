// منطق ماسح إشعارات Firebase (بلا شبكة)
import assert from 'node:assert/strict';
import * as L from '../supabase/functions/push-watch/logic.ts';
let pass = 0; const t = (n: string, f: () => void) => { f(); pass++; console.log('✓', n); };

t('تحويل عنوان TRON إلى hex (عقد USDT المعروف)', () => {
  assert.equal(L.tronToHex20('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'), 'a614f803b6fd780986a42c78ec9c7f77e6ded13c');
  assert.equal(L.tronToHex20('0xabc'), null); assert.equal(L.tronToHex20('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6'), null);
});
t('تنسيق المبالغ', () => {
  assert.equal(L.fmtUnits(25500000n, 6), '25.5'); assert.equal(L.fmtUnits(1234567891234n, 6), '1,234,567.891234');
  assert.equal(L.fmtUnits(10n ** 18n * 3n / 2n, 18), '1.5');
});
const ME = 'a614f803b6fd780986a42c78ec9c7f77e6ded13c'.replace(/a6/, 'b7'), OTHER = '1'.repeat(40);
const TOK = [{ sym: 'USDT', addr: '0x55d398326f99059fF775485246999027B3197955', dec: 18 }];
const log = (from: string, to: string, v: bigint, i = 0, addr = TOK[0].addr) => ({ address: addr.toLowerCase(), topics: [L.TRANSFER, L.topicOf(from), L.topicOf(to)], data: '0x' + v.toString(16), transactionHash: '0x' + 'ab'.repeat(32), logIndex: '0x' + i.toString(16) });
const min = () => 10n ** 17n; // 0.1 USDT
t('استلام وإرسال لعناويننا فقط، وتجاهل الغبار وعقود أخرى والتكرار', () => {
  const ev = L.eventsFromLogs('bsc', [
    log(OTHER, ME, 25n * 10n ** 18n, 0),
    log(ME, OTHER, 3n * 10n ** 18n, 1),
    log(OTHER, ME, 1n, 2),                         // غبار
    log(OTHER, ME, 9n * 10n ** 18n, 3, '0x' + '9'.repeat(40)), // عقد غير معروف
    log(OTHER, ME, 25n * 10n ** 18n, 0),           // نفس السجل مكرر من الاستعلامين
    log(OTHER, OTHER, 5n * 10n ** 18n, 4)          // لا يخصّنا
  ], TOK, new Set([ME]), min);
  assert.deepEqual(ev.map((e) => e.kind + ':' + e.amount), ['in:25', 'out:3']);
  assert.deepEqual(L.message(ev[0]), { title: 'وصلك 25 USDT', body: 'تحويل من محفظة خارجية على BNB Chain (BEP20)' });
});
t('عقد TRON بصيغة 0x41 يُطابق', () => {
  const ev = L.eventsFromLogs('tron', [{ ...log(OTHER, ME, 7000000n), address: '0x41a614f803b6fd780986a42c78ec9c7f77e6ded13c' }], [{ sym: 'USDT', addr: '0xa614f803b6fd780986a42c78ec9c7f77e6ded13c', dec: 6 }], new Set([ME]), () => 100000n);
  assert.equal(ev.length, 1); assert.equal(ev[0].amount, '7');
});
t('نطاق الكتل: لحاق تدريجي، وقفز بعد انقطاع طويل', () => {
  assert.deepEqual(L.blockRange(null, 1000, 80, 800), [1000, 1000]);
  assert.deepEqual(L.blockRange(900, 1000, 80, 800), [901, 980]);
  assert.deepEqual(L.blockRange(990, 1000, 80, 800), [991, 1000]);
  assert.equal(L.blockRange(1000, 1000, 80, 800), null);
  assert.deepEqual(L.blockRange(100, 1000, 80, 800), [1000, 1000]);
});
t('خطة المسح: تلحق بالتأخر داخل الدورة بدل التخلف المتراكم', () => {
  // BSC: 134 كتلة/دقيقة والنافذة 80: دورة واحدة بنافذتين تلحق بدل أن يزيد التأخر
  assert.deepEqual(L.planRanges(1000, 1134, 80, 4000, 6), [[1001, 1080], [1081, 1134]]);
  assert.deepEqual(L.planRanges(1000, 1000, 80, 4000, 6), []);
  assert.deepEqual(L.planRanges(null, 1000, 80, 4000, 6), [[1000, 1000]]);
  // انقطاع طويل: قفزة واحدة ثم لا شيء (لا نغرق الدورة)
  assert.deepEqual(L.planRanges(100, 9000, 80, 4000, 6), [[9000, 9000]]);
  // سقف النوافذ: لا نتجاوزه، والباقي في الدورة التالية دون فقد كتل
  const p = L.planRanges(0, 3000, 80, 4000, 3); assert.equal(p.length, 3); assert.deepEqual(p[2], [161, 240]);
  // لا ثقوب ولا تداخل بين النوافذ
  const q = L.planRanges(500, 900, 80, 4000, 10); for (let i = 1; i < q.length; i++) assert.equal(q[i][0], q[i - 1][1] + 1);
  assert.equal(q[q.length - 1][1], 900);
});
t('إشعارات P2P: كل حالة تُبلغ الطرف المعني فقط', () => {
  const o = { id: 'o1', buyer: 'TB', seller: 'TS', amount_usdt: 50, total_sdg: 135000, status: '' };
  const to = (st: string) => L.p2pStatusPushes({ ...o, status: st }, ['TA']).map((p) => p.to).join(',');
  assert.equal(to('awaiting_deposit'), 'TS'); assert.equal(to('funded'), 'TB'); assert.equal(to('paid'), 'TS');
  assert.equal(to('disputed'), 'TB,TS,TA'); assert.equal(to('released'), 'TB,TS'); assert.equal(to('refunded'), 'TS');
  assert.equal(to('release_failed'), 'TA'); assert.equal(to('releasing'), '');
  assert.match(L.p2pStatusPushes({ ...o, status: 'paid' }, [])[0].body, /135,000/);
});
t('إشعارات رسائل P2P: لا تصل للمرسل، وتُجمع رسائل الطلب الواحد', () => {
  const o = { id: 'o1', buyer: 'TB', seller: 'TS', amount_usdt: 50, total_sdg: 1, status: 'funded' };
  const ps = L.p2pMessagePushes([{ order_id: 'o1', sender: 'TS', body: 'أ' }, { order_id: 'o1', sender: 'TS', body: 'ب' }, { order_id: 'zz', sender: 'TS', body: 'x' }], { o1: o });
  assert.equal(ps.length, 1); assert.equal(ps[0].to, 'TB'); assert.match(ps[0].body, /^2 رسائل جديدة. آخرها: ب/); assert.equal(ps[0].title, 'رسالة من البائع');
  const adm = L.p2pMessagePushes([{ order_id: 'o1', sender: 'TA', body: 'قرار' }], { o1: o });
  assert.deepEqual(adm.map((p) => p.to), ['TB', 'TS']); assert.equal(adm[0].title, 'رسالة من المشرف');
});
t('نص الإشعار يتبع أصل العملية (تبديل/إرسال من جهازك ≠ خصم غريب)', () => {
  const hex = 'a'.repeat(40), base = { chain: 'eth', sym: 'USDT', amount: '25', hex, tx: '0x' + '12'.repeat(32), key: 'k' };
  assert.equal(L.senderIsUs('0x' + hex.toUpperCase(), hex), true);
  assert.equal(L.senderIsUs('0x' + 'b'.repeat(40), hex), false);
  assert.equal(L.senderIsUs(null, hex), undefined);
  assert.equal(L.message({ ...base, kind: 'in', self: true }).title, 'اكتملت عمليتك');
  assert.match(L.message({ ...base, kind: 'in', self: false }).title, /^وصلك /);
  assert.match(L.message({ ...base, kind: 'in' }).title, /^وصلك /);
  const own = L.message({ ...base, kind: 'out', self: true, direct: true });
  assert.match(own.title, /^تم إرسال /); assert.ok(!own.body.includes('فاحمِ') && !own.body.includes('0x121212'), own.body); // الرمز في data لا في النص
  // منك لكن عبر عقد وسيط (تبديل/جسر/تداول) أو لم نتحقق: لا «أُرسلت» ولا تحذير
  for (const d of [false, undefined]) { const sw = L.message({ ...base, kind: 'out', self: true, direct: d }); assert.equal(sw.title, 'اكتملت عملية من محفظتك'); assert.ok(!sw.body.includes('أُرسلت') && !sw.body.includes('فاحمِ'), sw.body); }
  const tokA = '0x55d398326f99059fF775485246999027B3197955';
  assert.equal(L.isDirectToToken(tokA.toUpperCase().replace('0X', '0x'), tokA), true);
  assert.equal(L.isDirectToToken('0x41' + tokA.slice(2), tokA), true); // TRON بصيغة 21 بايت
  assert.equal(L.isDirectToToken('0x' + 'd'.repeat(40), tokA), false); assert.equal(L.isDirectToToken(null, tokA), undefined);
  const alien = L.message({ ...base, kind: 'out', self: false });
  assert.ok(alien.body.includes('فاحمِ') && alien.body.includes('لم تبدأها'), alien.body);
  assert.ok(L.message({ ...base, kind: 'out' }).body.includes('فاحمِ')); // غير معروف: نبقي التحذير
});
t('تحويل بين مستخدمي صُرّة: نص عام بلا هوية المرسل', () => {
  const B = 'c'.repeat(40);
  const ev = L.eventsFromLogs('bsc', [log(B, ME, 2n * 10n ** 18n, 0)], TOK, new Set([ME, B]), min);
  const m = L.message(ev.filter((e) => e.kind === 'in')[0]);
  assert.match(m.title, /^وصلك /); assert.ok(m.body.includes('من عنوان مسجّل في صُرّة')); assert.ok(!m.body.includes(B));
  // مرسل غير مسجّل: النص العادي
  const ev2 = L.eventsFromLogs('bsc', [log(OTHER, ME, 2n * 10n ** 18n, 0)], TOK, new Set([ME, B]), min);
  assert.ok(L.message(ev2[0]).body.startsWith('تحويل من محفظة خارجية'));
  // أصل العملية مني أنا يغلب (تبديل/نقل من محفظتي)
  assert.equal(L.message({ ...ev[0], self: true }).title, 'اكتملت عمليتك');
});
// BUG-012: استلام يطابق فاتورة تاجر يُعلَن «دفعة تجارية» برقم الفاتورة
t('دفعة تجارية: مطابقة الفاتورة بالعنوان والمبلغ الفريد والعملة', () => {
  const [e] = L.eventsFromLogs('bsc', [log(OTHER, ME, 12_003_417n * 10n ** 12n, 3)], TOK, new Set([ME]), min);
  assert.equal(e.units, '12003417');
  const inv = { id: 'inv_7Hk2', order_id: 'A-1001', network: 'bsc', currency: 'USDT', match_hex: ME, exact: '12003417', status: 'pending', tx: null };
  assert.equal(L.invoiceFor(e, [inv])?.id, 'inv_7Hk2');
  assert.equal(L.invoiceFor(e, [{ ...inv, exact: '12003418' }]), null);                 // مبلغ مختلف بكسر واحد
  assert.equal(L.invoiceFor(e, [{ ...inv, currency: 'USDC' }]), null);                  // فاتورة USDC لا يسددها USDT
  assert.equal(L.invoiceFor(e, [{ ...inv, network: 'polygon' }]), null);                // شبكة أخرى
  assert.equal(L.invoiceFor(e, [{ ...inv, match_hex: OTHER }]), null);                  // تاجر آخر
  assert.equal(L.invoiceFor(e, [{ ...inv, status: 'paid', tx: '0x' + 'cd'.repeat(32) }]), null); // مدفوعة بمعاملة أخرى: لا تُنسب لتحويل جديد
  assert.equal(L.invoiceFor(e, [{ ...inv, status: 'paid', tx: e.tx }])?.id, 'inv_7Hk2'); // دورة البوابة سبقتنا بنفس المعاملة
  assert.equal(L.invoiceFor(e, [{ ...inv, status: 'expired' }]), null);
  e.inv = 'inv_7Hk2'; e.invOrder = 'A-1001';
  assert.deepEqual(L.message(e), { title: 'دفعة تجارية: 12.003417 USDT', body: 'فاتورة inv_7Hk2 · طلب A-1001 على BNB Chain (BEP20)' });
  // كسر أصغر من micro (BSC بـ 18 خانة) لا يطابق أي فاتورة
  const [e2] = L.eventsFromLogs('bsc', [log(OTHER, ME, 12_003_417n * 10n ** 12n + 5n, 4)], TOK, new Set([ME]), min);
  assert.equal(e2.units, undefined); assert.equal(L.invoiceFor(e2, [inv]), null);
});
t('microUnits لعملات 6 خانات (TRON وPolygon)', () => { assert.equal(L.microUnits(5_000_123n, 6), '5000123'); });
t('تذكيرات المهلات والنزاع التلقائي', () => {
  const M = 60000, T0 = Date.parse('2026-12-16T10:00:00Z');
  const base = { id: 'o1', seller: 'S', buyer: 'B', amount_usdt: '10', total_sdg: '25000' };
  const keys = (o: any, now: number, done: string[] = []) => L.p2pTimerSteps(o, now, new Set(done)).map((s) => s.key);
  // الإيداع: 10 دقائق إلى دقيقة قبل النهاية، للبائع
  const dep = { ...base, status: 'awaiting_deposit', deposit_expires_at: new Date(T0 + 30 * M).toISOString() };
  assert.deepEqual(keys(dep, T0), []);
  assert.deepEqual(keys(dep, T0 + 22 * M), ['remind_deposit']);
  assert.equal(L.p2pTimerSteps(dep as any, T0 + 22 * M, new Set())[0].push!.to, 'S');
  assert.deepEqual(keys(dep, T0 + 22 * M, ['remind_deposit']), []); // مرة واحدة فقط
  assert.deepEqual(keys(dep, T0 + 29.5 * M), []);
  // الدفع: آخر 5 دقائق للمشتري، ثم تنبيه البائع بانتهاء المهلة
  const fd = { ...base, status: 'funded', pay_deadline: new Date(T0 + 15 * M).toISOString() };
  assert.deepEqual(keys(fd, T0 + 11 * M), ['remind_pay']);
  assert.deepEqual(keys(fd, T0 + 16 * M), ['remind_late']);
  assert.deepEqual(keys(fd, T0 + 90 * M), []); // بعد ساعة من الانتهاء لا تذكير متأخر
  // التحرير: تذكيران للبائع ثم نزاع تلقائي بعد ساعة
  const pd = { ...base, status: 'paid', paid_at: new Date(T0).toISOString() };
  assert.deepEqual(keys(pd, T0 + 5 * M), []);
  assert.deepEqual(keys(pd, T0 + 20 * M), ['remind_release']);
  assert.deepEqual(keys(pd, T0 + 50 * M), ['remind_release_last']);
  const end = L.p2pTimerSteps(pd as any, T0 + 61 * M, new Set());
  assert.deepEqual(end.map((s) => s.key), ['auto_dispute']); assert.equal(end[0].dispute, true);
  assert.deepEqual(keys(pd, T0 + 61 * M, ['auto_dispute']), []);
  assert.deepEqual(keys({ ...base, status: 'paid', paid_at: null }, T0), []);
  assert.equal(L.releaseDeadline(new Date(T0).toISOString()), new Date(T0 + L.RELEASE_WINDOW_MIN * M).toISOString());
  assert.equal(L.releaseDeadline(null), null);
  for (const k of ['remind_deposit', 'remind_pay', 'remind_late', 'remind_release', 'remind_release_last', 'auto_dispute']) assert.ok(L.P2P_TIMER_KEYS.includes(k));
});
console.log(`\n${pass} اختبارات ماسح الإشعارات نجحت`);
