// منطق ماسح الإشعارات (بلا شبكة) — يُختبر في test/push-logic.test.ts
export const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

// عنوان TRON (T…) ← 20 بايت بصيغة hex صغيرة (بدون البادئة 41)
export function tronToHex20(addr: string): string | null {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr)) return null;
  let n = 0n;
  for (const ch of addr) { const i = B58.indexOf(ch); if (i < 0) return null; n = n * 58n + BigInt(i); }
  let hex = n.toString(16); while (hex.length < 50) hex = '0' + hex; // 25 بايت: 1 بادئة + 20 + 4 تحقق
  if (!hex.startsWith('41')) return null;
  return hex.slice(2, 42);
}
export function hex20ToTron(h: string): string {
  const body = '41' + h.toLowerCase().replace(/^0x/, '').padStart(40, '0');
  return body; // للعرض داخلياً فقط؛ المطابقة تتم بالـ hex
}
export const topicOf = (hex20: string) => '0x' + '0'.repeat(24) + hex20.toLowerCase().replace(/^0x/, '');
export const addrOfTopic = (t: string) => String(t || '').toLowerCase().slice(-40);

export function fmtUnits(raw: bigint, dec: number): string {
  const neg = raw < 0n; let v = neg ? -raw : raw;
  const base = 10n ** BigInt(dec), w = v / base, f = (v % base).toString().padStart(dec, '0').slice(0, 6).replace(/0+$/, '');
  return (neg ? '-' : '') + w.toLocaleString('en-US') + (f ? '.' + f : '');
}

export type Tok = { sym: string; addr: string; dec: number };
// fromSarra: المرسِل عنوان مسجّل في صُرّة (تحويل بين مستخدمي صُرّة)؛ لا نكشف هويته أبداً
// self: المعاملة أرسلها عنوانك أنت (تبديل/نقل/إرسال من جهازك)؛ undefined = لم نتمكن من التحقق
export type Ev = { kind: 'in' | 'out'; chain: string; sym: string; amount: string; hex: string; tx: string; key: string; self?: boolean; fromSarra?: boolean; direct?: boolean; units?: string; inv?: string; invOrder?: string };
// units: المبلغ بوحدة micro (6 خانات) إن كان دقيقاً، للمطابقة مع «المبلغ الفريد» لفواتير بوابة الدفع. inv: رقم الفاتورة المطابقة
// direct: المعاملة نفسها استدعت عقد العملة مباشرة (تحويل عادي). غير ذلك (موجّه/جسر/تداول) ← الصادر ليس «إرسالاً»؛ undefined = لم نتحقق

// يحوّل سجلات Transfer إلى أحداث لعناويننا فقط. ours: hex20 → true
export function eventsFromLogs(chain: string, logs: any[], toks: Tok[], ours: Set<string>, minRaw: (t: Tok) => bigint): Ev[] {
  // عناوين TRON في JSON-RPC قد تأتي 0x41… (21 بايت): نوحّدها إلى 20 بايت
  const norm = (a: string) => { a = String(a || '').toLowerCase(); return a.length === 44 && a.startsWith('0x41') ? '0x' + a.slice(4) : a; };
  const byAddr = new Map(toks.map((t) => [norm(t.addr), t]));
  const out: Ev[] = [], seen = new Set<string>();
  for (const l of logs || []) {
    if (!l || !Array.isArray(l.topics) || l.topics[0]?.toLowerCase() !== TRANSFER || l.topics.length < 3) continue;
    const t = byAddr.get(norm(l.address)); if (!t) continue;
    let v: bigint; try { v = BigInt(l.data && l.data !== '0x' ? l.data : '0x0'); } catch { continue; }
    if (v < minRaw(t)) continue; // غبار وتسميم عناوين
    const from = addrOfTopic(l.topics[1]), to = addrOfTopic(l.topics[2]), tx = String(l.transactionHash || ''), key = tx + ':' + String(l.logIndex ?? '');
    if (seen.has(key)) continue; seen.add(key);
    const amount = fmtUnits(v, t.dec);
    if (ours.has(to)) out.push({ kind: 'in', chain, sym: t.sym, amount, hex: to, tx, key, fromSarra: ours.has(from) && from !== to, units: microUnits(v, t.dec) });
    if (ours.has(from) && from !== to) out.push({ kind: 'out', chain, sym: t.sym, amount, hex: from, tx, key: key + ':o' });
  }
  return out;
}

// نطاق الكتل لهذه الدورة: نلحق بالتأخر على دفعات، ونقفز إن كان التأخر كبيراً جداً (انقطاع طويل)
export function blockRange(last: number | null, latest: number, cap: number, jumpAfter: number): [number, number] | null {
  if (!(latest > 0)) return null;
  if (last == null || latest - last > jumpAfter) return [latest, latest];
  if (latest <= last) return null;
  return [last + 1, Math.min(latest, last + cap)];
}

// خطة مسح الدورة: سلسلة نوافذ متتالية بحجم cap تلحق بآخر كتلة داخل الدورة الواحدة.
// السبب: كتل BSC صارت ≈ 134 في الدقيقة بينما نافذة واحدة 80 كتلة، فكان المسح يتأخر 54 كتلة كل دقيقة ثم يقفز فتضيع تحويلات.
// فارغة = لا جديد. الأولى قد تكون قفزة [latest, latest] (أول مرة، أو انقطاع أطول من jumpAfter)
export function planRanges(last: number | null, latest: number, cap: number, jumpAfter: number, maxWin: number): [number, number][] {
  const out: [number, number][] = []; let cur = last;
  while (out.length < maxWin) {
    const rg = blockRange(cur, latest, cap, jumpAfter); if (!rg) break;
    out.push(rg); cur = rg[1];
  }
  return out;
}

export const NET_NAME: Record<string, string> = { tron: 'TRON (TRC20)', bsc: 'BNB Chain (BEP20)', polygon: 'Polygon', eth: 'Ethereum (ERC20)' };
// هل أرسل عنوانُنا المعاملة؟ (from المعاملة = hex20 للمحفظة). تعذّر القراءة ← undefined فلا نخمّن
export function senderIsUs(txFrom: unknown, hex: string): boolean | undefined {
  const f = String(txFrom || '').toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40,42}$/.test(f)) return undefined;
  return f.slice(-40) === hex.toLowerCase().replace(/^0x/, '');
}
// هل المعاملة موجّهة إلى عقد العملة نفسه؟ (to المعاملة = عنوان العقد). تعذّرت القراءة ← undefined فلا نخمّن
export function isDirectToToken(txTo: unknown, tokAddr: string): boolean | undefined {
  const f = String(txTo || '').toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{40,42}$/.test(f)) return undefined;
  return f.slice(-40) === tokAddr.toLowerCase().replace(/^0x/, '').slice(-40);
}
// نص الإشعار حسب أصل العملية (مقترح تقرير المراجعة): المبلغ في العنوان ليُقرأ من شاشة القفل، والنص قصير يوضح نوع التحويل.
// رمز المعاملة لا يُكتب في النص: ينتقل في بيانات الإشعار (data.tx) لتفتحه شاشة التفاصيل.
// التحذير الأمني فقط لخصم لم تبدأه أنت، وأثر عملياتك (تبديل/جسر/تداول) يُوصف بما هو عليه لا «أُرسلت».
export function message(e: Ev): { title: string; body: string } {
  const net = NET_NAME[e.chain], amt = e.amount + ' ' + e.sym;
  if (e.kind === 'in') {
    if (e.inv) return { title: 'دفعة تجارية: ' + amt, body: 'فاتورة ' + e.inv + (e.invOrder ? ' · طلب ' + e.invOrder : '') + ' على ' + net };
    if (e.self === true) return { title: 'اكتملت عمليتك', body: 'أُضيفت ' + amt + ' إلى محفظتك على ' + net };
    return { title: 'وصلك ' + amt, body: (e.fromSarra ? 'من عنوان مسجّل في صُرّة' : 'تحويل من محفظة خارجية') + ' على ' + net };
  }
  if (e.self === true && e.direct === true) return { title: 'تم إرسال ' + amt, body: 'خرجت من محفظتك على ' + net };
  if (e.self === true) return { title: 'اكتملت عملية من محفظتك', body: 'خرجت ' + amt + ' على ' + net + ' ضمن عملية أجريتها (تبديل أو نقل أو تداول)' };
  if (e.self === false) return { title: 'خرجت ' + amt + ' بدون علمك؟', body: 'معاملة لم تبدأها من محفظتك على ' + net + '. إن لم تعرفها فاحمِ محفظتك فوراً.' };
  return { title: 'خرجت ' + amt + ' من محفظتك', body: 'على ' + net + '. إن لم تكن أنت فاحمِ محفظتك فوراً.' };
}

// ===== إشعارات P2P: حالة الطلب الجديدة ← من يُبلَّغ وبماذا (تصل والتطبيق مغلق) =====
export type P2POrder = { id: string; status: string; buyer: string; seller: string; amount_usdt: number | string; total_sdg: number | string };
export type P2PPush = { to: string; title: string; body: string; order: string; tag: string };
const n2 = (v: unknown) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export function p2pStatusPushes(o: P2POrder, admins: string[]): P2PPush[] {
  const u = n2(o.amount_usdt) + ' USDT', sdg = n2(o.total_sdg) + ' ج.س', mk = (to: string, title: string, body: string) => ({ to, title, body, order: o.id, tag: 'p2p-' + o.id });
  switch (o.status) {
    case 'awaiting_deposit': return [mk(o.seller, 'طلب P2P جديد', 'مشترٍ طلب ' + u + '. أودعها في الضمان ليبدأ الطلب قبل انتهاء المهلة.')];
    case 'funded': return [mk(o.buyer, 'حُجزت ' + u + ' لك', 'حوّل ' + sdg + ' عبر بنكك إلى حساب البائع، ثم اضغط «حوّلت المبلغ».')];
    case 'paid': return [mk(o.seller, 'المشتري أكّد التحويل', 'يقول إنه حوّل ' + sdg + '. تأكد من وصولها في تطبيق بنكك قبل التحرير.')];
    case 'disputed': return [mk(o.buyer, 'فُتح نزاع على طلبك', 'المشرف يراجع الطلب. USDT محفوظة في الضمان حتى القرار.'), mk(o.seller, 'فُتح نزاع على طلبك', 'المشرف يراجع الطلب. USDT محفوظة في الضمان حتى القرار.'),
      ...admins.map((a) => mk(a, 'نزاع جديد يحتاج مراجعة', 'طلب ' + u + ' / ' + sdg))];
    case 'released': return [mk(o.buyer, 'أُرسلت إليك ' + u, 'اكتملت صفقة P2P. تصل محفظتك عادة خلال دقائق، وقد تتأخر حتى 30 دقيقة حسب الشبكة.'), mk(o.seller, 'اكتملت الصفقة', 'أُرسلت ' + u + ' للمشتري.')];
    case 'refunded': return [mk(o.seller, 'أُعيدت USDT إليك', 'أُرسل مبلغ الضمان إلى محفظتك (بعد رسوم الشبكة)، ويصل عادة خلال دقائق.')];
    case 'cancelled': return [mk(o.buyer, 'أُلغي الطلب', 'أُلغي طلب ' + u + '.'), mk(o.seller, 'أُلغي الطلب', 'أُلغي طلب ' + u + '.')];
    case 'release_failed': case 'refund_failed': return admins.map((a) => mk(a, 'دفعة فاشلة تحتاج تدخلاً', 'طلب ' + u + ': ' + (o.status === 'release_failed' ? 'تعذّر التحرير' : 'تعذّر الاسترداد')));
    default: return [];
  }
}
// رسائل المحادثة الجديدة: إشعار واحد لكل طلب ولكل مستلم في الدورة (لا سيل إشعارات)
export function p2pMessagePushes(msgs: { order_id: string; sender: string; body: string }[], orders: Record<string, P2POrder>): P2PPush[] {
  const out = new Map<string, P2PPush & { n: number }>();
  for (const m of msgs) {
    const o = orders[m.order_id]; if (!o) continue;
    const sys = String(m.body).startsWith('📎');
    for (const to of [o.buyer, o.seller]) {
      if (to === m.sender) continue;
      const who = m.sender === o.buyer ? 'المشتري' : m.sender === o.seller ? 'البائع' : 'المشرف';
      const k = o.id + ':' + to, prev = out.get(k), txt = sys ? 'رفع المشتري إيصال التحويل' : String(m.body).slice(0, 90);
      if (prev) { prev.n++; prev.body = prev.n + ' رسائل جديدة. آخرها: ' + txt; }
      else out.set(k, { to, title: 'رسالة من ' + who, body: txt, order: o.id, tag: 'p2pm-' + o.id, n: 1 });
    }
  }
  return [...out.values()].map(({ n: _n, ...p }) => p);
}

// المبلغ الخام → وحدات micro (6 خانات) فقط إن لم يضع كسراً أصغر (BSC بـ 18 خانة). وإلا null: لا يطابق أي فاتورة
export function microUnits(raw: bigint, dec: number): string | undefined {
  if (dec <= 6) return (raw * 10n ** BigInt(6 - dec)).toString();
  const d = 10n ** BigInt(dec - 6); return raw % d === 0n ? (raw / d).toString() : undefined;
}
// BUG-012: استلام يطابق فاتورة تاجر (الشبكة + العملة + عنوان التاجر + المبلغ الفريد) = «دفعة تجارية».
// المعلّقة تُطابق بالمبلغ، والمدفوعة (إن سبقتنا دورة بوابة الدفع) يجب أن تكون بنفس المعاملة، فلا تُنسب دفعة قديمة لتحويل جديد بنفس المبلغ
export type Inv = { id: string; order_id?: string | null; network: string; currency?: string | null; match_hex: string; exact: string | number; status: string; tx?: string | null };
export function invoiceFor(e: Ev, invs: Inv[]): Inv | null {
  if (e.kind !== 'in' || !e.units) return null;
  const tx = (x: string | null | undefined) => String(x || '').toLowerCase().replace(/^0x/, '');
  return invs.find((i) => i.network === e.chain && (i.currency || 'USDT') === e.sym && String(i.match_hex).toLowerCase() === e.hex.toLowerCase() &&
    String(i.exact) === e.units && (i.status === 'pending' || (i.status === 'paid' && tx(i.tx) === tx(e.tx)))) || null;
}

// ===== مهلات P2P: تذكيرات قبل انتهاء المهلة، ونزاع تلقائي إن سكت البائع بعد «حوّلت» =====
// الإشعارات السابقة كانت عند تغيّر الحالة فقط، فينسى البائع الإيداع أو المشتري الدفع أو البائع التحرير.
// كل تذكير يُرسل مرة واحدة: مفتاحه يُسجَّل في audit_log (event = المفتاح) قبل الإرسال.
// كل تذكير له نافذة زمنية (من/إلى)، فطلب قديم لا يُغرق صاحبه بتذكيرات فاتت.
export const RELEASE_WINDOW_MIN = 60; // بعد «حوّلت» بساعة بلا تحرير ولا نزاع: يُفتح نزاع تلقائياً
export const AUTO_DISPUTE_REASON = 'نزاع تلقائي: مرت ساعة على تأكيد المشتري للتحويل ولم يحرّر البائع USDT أو يفتح نزاعاً.';
export type TimedOrder = P2POrder & { deposit_expires_at?: string | null; pay_deadline?: string | null; paid_at?: string | null };
export type TimerStep = { key: string; push?: P2PPush; dispute?: boolean };
const MIN = 60000;
export function releaseDeadline(paidAt: string | null | undefined): string | null {
  const t = Date.parse(String(paidAt || '')); return isFinite(t) ? new Date(t + RELEASE_WINDOW_MIN * MIN).toISOString() : null;
}
export function p2pTimerSteps(o: TimedOrder, now: number, done: Set<string>): TimerStep[] {
  const u = n2(o.amount_usdt) + ' USDT', sdg = n2(o.total_sdg) + ' ج.س', out: TimerStep[] = [];
  const mk = (key: string, to: string, title: string, body: string) => {
    if (!done.has(key)) out.push({ key, push: { to, title, body, order: o.id, tag: 'p2pt-' + o.id } });
  };
  const at = (v: string | null | undefined) => { const t = Date.parse(String(v || '')); return isFinite(t) ? t : null; };
  if (o.status === 'awaiting_deposit') {
    const end = at(o.deposit_expires_at);
    if (end != null && now >= end - 10 * MIN && now < end - MIN) mk('remind_deposit', o.seller, 'باقي دقائق على مهلة الإيداع', 'أودع ' + u + ' في الضمان قبل انتهاء المهلة، وإلا يُلغى الطلب.');
  } else if (o.status === 'funded') {
    const end = at(o.pay_deadline);
    if (end != null && now >= end - 5 * MIN && now < end) mk('remind_pay', o.buyer, 'باقي 5 دقائق لتحويل المبلغ', 'حوّل ' + sdg + ' عبر بنكك إلى حساب البائع، ثم اضغط «حوّلت المبلغ». لا تضغطها قبل التحويل.');
    if (end != null && now >= end && now < end + 60 * MIN) mk('remind_late', o.seller, 'انتهت مهلة دفع المشتري', 'المشتري لم يؤكد التحويل. تأكد من بنكك أولاً: إن لم يصلك شيء يمكنك استرداد ' + u + ' من شاشة الطلب.');
  } else if (o.status === 'paid') {
    const paid = at(o.paid_at);
    if (paid == null) return out;
    const end = paid + RELEASE_WINDOW_MIN * MIN;
    if (now >= paid + 15 * MIN && now < end - 15 * MIN) mk('remind_release', o.seller, 'المشتري ينتظر التحرير', 'يقول إنه حوّل ' + sdg + '. افتح تطبيق بنكك: إن وصل المبلغ حرّر ' + u + '، وإن لم يصل افتح نزاعاً.');
    if (now >= end - 15 * MIN && now < end) mk('remind_release_last', o.seller, 'باقي 15 دقيقة قبل النزاع التلقائي', 'حرّر ' + u + ' إن وصلك ' + sdg + '، وإلا افتح نزاعاً واشرح للمشرف.');
    if (now >= end && !done.has('auto_dispute')) out.push({ key: 'auto_dispute', dispute: true });
  }
  return out;
}
export const P2P_TIMER_KEYS = ['remind_deposit', 'remind_pay', 'remind_late', 'remind_release', 'remind_release_last', 'auto_dispute'];
