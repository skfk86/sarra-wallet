// تفعيل عقد الضمان المنشور على BNB Chain في الخادم، للمجرّبين فقط (يُشغَّل من سير «Escrow contract (enable)»).
// - ACTION=enable: يتحقق من العقد على السلسلة، ويولّد مفتاح مُمرِّر جديد (يدفع الغاز فقط ولا صلاحية له في العقد)،
//   ويحفظ إعدادات العقد والمفتاح وقائمة المجرّبين في أسرار Supabase. المفتاح لا يُطبع، ويُطبع عنوانه لتشحنه بقليل من BNB.
// - ACTION=testers: يغيّر قائمة المجرّبين فقط.
// - ACTION=all: يفتح العقد لكل المستخدمين (يمسح قائمة المجرّبين فقط؛ المُمرِّر والإعدادات كما هي).
// - ACTION=disable: يمسح عنوان العقد من الخادم، فتعود الطلبات الجديدة إلى OxaPay (الصفقات القائمة في العقد تكمل كما هي).
// القائمة الفارغة مرفوضة في enable و testers: قائمة فارغة في الخادم تعني تفعيل العقد لكل المستخدمين، وهذا بـ ACTION=all فقط.
// بعد أي تشغيل: انشر دالة p2p من سير «Deploy edge function (manual)» لتقرأ الأسرار الجديدة.
import { JsonRpcProvider, Wallet, Contract, getAddress, formatUnits } from 'ethers';
import fs from 'fs';

const env = (k) => (process.env[k] || '').trim();
const out = (s) => { console.log(s); if (env('GITHUB_STEP_SUMMARY')) fs.appendFileSync(env('GITHUB_STEP_SUMMARY'), s + '\n'); };
const fail = (s) => { out('::error::' + s); process.exit(1); };

const REF = 'osdojhpsfbcqguoctbpk';
const CHAIN = 56;
// للاختبار المحلي فقط (سلسلة ganache): لا بديل للعنوانين إلا مع RPC_OVERRIDE، والسير في GitHub لا يمرّر أياً منها
const LOCAL = !!env('RPC_OVERRIDE');
const CONTRACT = LOCAL && env('CONTRACT_OVERRIDE') ? env('CONTRACT_OVERRIDE') : '0x8C28eA9A27E3f00AA4868bA46B9Ca1F4C682D2A4'; // نفس العنوان المثبّت في التطبيق (ESCROW_PINNED)
const USDT = LOCAL && env('TOKEN_OVERRIDE') ? env('TOKEN_OVERRIDE') : '0x55d398326f99059fF775485246999027B3197955';
const RPC = env('RPC_OVERRIDE') || 'https://bsc-dataseed.bnbchain.org';
const ACTION = env('ACTION') || 'enable';
const API = LOCAL && env('SUPABASE_API') ? env('SUPABASE_API') : 'https://api.supabase.com';

if (!['enable', 'testers', 'all', 'disable'].includes(ACTION)) fail('إجراء غير معروف: ' + ACTION);
const testers = env('TESTERS_TRON').split(',').map((s) => s.trim()).filter(Boolean);
for (const a of testers) if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) fail('عنوان TRON غير صالح: ' + a);
if (ACTION === 'all' && testers.length) fail('all يفتح العقد للجميع: اترك خانة المجرّبين فارغة');
if (!['disable', 'all'].includes(ACTION) && testers.length < 2) fail('اكتب عنواني TRON على الأقل (البائع والمشتري في صفقة التجربة). القائمة الفارغة تفعّل العقد للجميع');
if (!env('SUPABASE_ACCESS_TOKEN')) fail('السر SUPABASE_ACCESS_TOKEN غير موجود');

async function api(method, body) {
  const r = await fetch(`${API}/v1/projects/${REF}/secrets`, { method, headers: { Authorization: 'Bearer ' + env('SUPABASE_ACCESS_TOKEN'), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (!r || !r.ok) fail('تعذّر تعديل أسرار Supabase (HTTP ' + (r ? r.status : 'شبكة') + ')');
}

if (ACTION === 'disable') {
  await api('DELETE', ['ESCROW_CONTRACT', 'ESCROW_RELAYER_KEY']);
  out('## عقد الضمان: أُوقف في الخادم');
  out('الطلبات الجديدة تعود إلى OxaPay بعد نشر دالة p2p. الصفقات القائمة في العقد تبقى فيه: لا تُحرَّر ولا تُرجع من التطبيق حتى يُعاد التفعيل.');
  process.exit(0);
}

const p = new JsonRpcProvider(RPC, CHAIN, { staticNetwork: true });
const net = await p.getNetwork().catch(() => null);
if (!net || Number(net.chainId) !== CHAIN) fail('الشبكة ليست BNB Chain الحقيقية (56)');
if ((await p.getCode(CONTRACT)) === '0x') fail('لا يوجد عقد في العنوان ' + CONTRACT);
const c = new Contract(CONTRACT, ['function token() view returns (address)', 'function arbiter() view returns (address)', 'function maxDeal() view returns (uint256)', 'function paused() view returns (bool)', 'function MAX_FEE_BPS() view returns (uint256)'], p);
const [t, ar, md, pz, cap] = await Promise.all([c.token(), c.arbiter(), c.maxDeal(), c.paused(), c.MAX_FEE_BPS()]);
if (getAddress(t) !== getAddress(USDT)) fail('عملة العقد ليست USDT: ' + t);
if (pz) fail('العقد موقوف (paused). شغّله أولاً من محفظة المالك');

if (ACTION === 'all') {
  await api('DELETE', ['ESCROW_TESTERS']);
  out('## عقد الضمان: مفتوح لكل المستخدمين');
  out('- العقد: ' + CONTRACT + ' · المشرف: ' + getAddress(ar) + ' · سقف الصفقة: ' + formatUnits(md, 18) + ' USDT · سقف الرسوم: ' + Number(cap) / 100 + '%');
  out('مُسحت قائمة المجرّبين، والمُمرِّر وبقية الإعدادات كما هي. الصفقات فوق سقف العقد، والصفقات القائمة على OxaPay، تكمل على OxaPay.');
  out('');
  out('الخطوة التالية: انشر دالة p2p من سير «Deploy edge function (manual)» لتقرأ الإعدادات. للرجوع: disable (كل الجديد إلى OxaPay) أو testers بعناوين المجرّبين.');
  process.exit(0);
}
out('## عقد الضمان: ' + (ACTION === 'enable' ? 'تفعيل للمجرّبين' : 'تحديث قائمة المجرّبين'));
out('- العقد: ' + CONTRACT + ' · المشرف: ' + getAddress(ar) + ' · سقف الصفقة: ' + formatUnits(md, 18) + ' USDT · سقف الرسوم: ' + Number(cap) / 100 + '%');
out('- المجرّبون (' + testers.length + '): ' + testers.join('، '));

const secrets = [['ESCROW_TESTERS', testers.join(',')]];
let relayer = null;
if (ACTION === 'enable') {
  relayer = Wallet.createRandom(); // يبقى في الذاكرة فقط حتى يُحفظ في Supabase
  secrets.push(['ESCROW_CHAIN_ID', String(CHAIN)], ['ESCROW_RPC', RPC], ['ESCROW_CONTRACT', CONTRACT], ['ESCROW_TOKEN', USDT], ['ESCROW_RELAYER_KEY', relayer.privateKey]);
}
await api('POST', secrets.map(([name, value]) => ({ name, value })));
out('حُفظت الإعدادات في أسرار Supabase (المفتاح لم يُطبع).');
if (relayer) {
  out('');
  out('### اشحن المُمرِّر بقليل من BNB (مثلاً 0.002): ' + relayer.address);
  out('يدفع غاز «دفعت» والتحرير والإلغاء نيابة عن المستخدمين، ولا يملك أي صلاحية على أموال الصفقات. كل تشغيل بـ enable يولّد مُمرِّراً جديداً، فلا تعِد تشغيله إلا للتبديل.');
}
out('');
out('الخطوة التالية: انشر دالة p2p من سير «Deploy edge function (manual)» لتقرأ الإعدادات.');
