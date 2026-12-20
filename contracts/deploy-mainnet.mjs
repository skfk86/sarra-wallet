// نشر عقد الضمان على BNB Chain الحقيقية (chainId 56). يُشغَّل من سير «Escrow contract (mainnet)» في GitHub فقط.
// - DRY_RUN=true (الافتراضي): يتحقق من الشبكة وعملة USDT ويقدّر الغاز والتكلفة، بلا أي معاملة وبلا مفتاح.
// - DRY_RUN=false: ينشر بمفتاح ESCROW_DEPLOYER_KEY (محفظة جديدة للنشر فقط، فيها قليل من BNB)،
//   ثم يتحقق من قيم العقد على السلسلة، ويعرض الملكية على عنوان OWNER (يقبلها صاحبه لاحقاً بـ acceptOwnership).
// - لا يكتب أي سر في Supabase ولا يفعّل العقد في التطبيق: التفعيل خطوة منفصلة بعد التجربة.
// - المفتاح لا يُطبع أبداً.
import { JsonRpcProvider, Wallet, ContractFactory, Contract, Interface, parseUnits, formatEther, formatUnits, isAddress, getAddress } from 'ethers';
import fs from 'fs';

const art = (n) => JSON.parse(fs.readFileSync(new URL('./build/' + n + '.json', import.meta.url)));
const env = (k) => (process.env[k] || '').trim();
const out = (s) => { console.log(s); if (env('GITHUB_STEP_SUMMARY')) fs.appendFileSync(env('GITHUB_STEP_SUMMARY'), s + '\n'); };
const fail = (s) => { out('::error::' + s); process.exit(1); };

const CHAIN = 56;
const USDT = '0x55d398326f99059fF775485246999027B3197955'; // USDT على BNB Chain (نفس العنوان المثبّت في التطبيق)
// للاختبار المحلي فقط (سلسلة ganache): لا يُقبل بديل للعملة إلا مع RPC_OVERRIDE، والسير في GitHub لا يمرّر أياً منهما
const TOKEN = env('RPC_OVERRIDE') && env('TOKEN_OVERRIDE') ? env('TOKEN_OVERRIDE') : USDT;
const RPC = env('RPC_OVERRIDE') || 'https://bsc-dataseed.bnbchain.org';
const DRY = env('DRY_RUN') !== 'false';

const arbiter = env('ARBITER'), owner = env('OWNER') || arbiter, feeTo = env('FEE_RECIPIENT') || arbiter;
for (const [n, a] of [['المشرف', arbiter], ['المالك', owner], ['عنوان الرسوم', feeTo]]) if (!isAddress(a)) fail('عنوان ' + n + ' غير صالح: ' + a);
const maxDealTxt = env('MAX_DEAL') || '10';
if (!/^\d+(\.\d{1,6})?$/.test(maxDealTxt) || Number(maxDealTxt) <= 0) fail('السقف غير صالح: ' + maxDealTxt);
const maxDeal = parseUnits(maxDealTxt, 18);
if (Number(maxDealTxt) > 1000) fail('السقف أكبر من 1000 USDT. ابدأ بسقف صغير وارفعه لاحقاً بـ setMaxDeal');

const p = new JsonRpcProvider(RPC, CHAIN, { staticNetwork: true });
const net = await p.getNetwork().catch(() => null);
if (!net || Number(net.chainId) !== CHAIN) fail('الشبكة ليست BNB Chain الحقيقية (56)');

// العملة: لها كود، 18 خانة، ورمزها USDT
const erc = new Interface(['function decimals() view returns (uint8)', 'function symbol() view returns (string)']);
if ((await p.getCode(TOKEN)) === '0x') fail('لا يوجد كود في عنوان USDT');
const dec = Number(erc.decodeFunctionResult('decimals', await p.call({ to: TOKEN, data: erc.encodeFunctionData('decimals') }))[0]);
const sym = erc.decodeFunctionResult('symbol', await p.call({ to: TOKEN, data: erc.encodeFunctionData('symbol') }))[0];
if (dec !== 18 || sym !== 'USDT') fail('العملة غير متوقعة: ' + sym + ' / ' + dec);

const a = art('SarraEscrow');
const factory = new ContractFactory(a.abi, a.bytecode);
const args = [TOKEN, getAddress(arbiter), getAddress(feeTo), maxDeal];
const txReq = await factory.getDeployTransaction(...args);
const fee = await p.getFeeData();
const gasPrice = fee.gasPrice ?? 0n;
const gas = await p.estimateGas({ data: txReq.data }).catch(() => 1_900_000n);
const cost = gas * gasPrice;

out('## عقد ضمان صُرّة: ' + (DRY ? 'تجربة بلا نشر' : 'نشر على الشبكة الحقيقية'));
out('- العملة: ' + sym + ' ' + TOKEN);
out('- المشرف: ' + getAddress(arbiter));
out('- المالك المقترح: ' + getAddress(owner));
out('- عنوان الرسوم: ' + getAddress(feeTo));
const feeCap = Number((fs.readFileSync(new URL('./src/SarraEscrow.sol', import.meta.url), 'utf8').match(/MAX_FEE_BPS = (\d+)/) || [])[1]);
out('- سقف الصفقة: ' + maxDealTxt + ' USDT · سقف الرسوم في العقد: ' + feeCap / 100 + '%');
out('- الغاز المقدّر: ' + gas + ' · سعر الغاز: ' + formatUnits(gasPrice, 'gwei') + ' gwei · التكلفة: ' + formatEther(cost) + ' BNB');

if (DRY) { out('لم تُرسل أي معاملة. للنشر شغّل السير مرة أخرى مع dry_run = false و confirm = DEPLOY-MAINNET'); process.exit(0); }

if (env('CONFIRM') !== 'DEPLOY-MAINNET') fail('للنشر اكتب DEPLOY-MAINNET في خانة التأكيد');
if (!env('ESCROW_DEPLOYER_KEY')) fail('السر ESCROW_DEPLOYER_KEY غير موجود');
const deployer = new Wallet(env('ESCROW_DEPLOYER_KEY'), p);
const bal = await p.getBalance(deployer.address);
out('- الناشر: ' + deployer.address + ' · الرصيد: ' + formatEther(bal) + ' BNB');
const need = cost * 3n + 100_000n * gasPrice; // هامش للغاز ولمعاملة عرض الملكية
if (bal < need) fail('رصيد الناشر أقل من ' + formatEther(need) + ' BNB. اشحنه ثم أعد التشغيل');

const esc = await factory.connect(deployer).deploy(...args);
const dtx = esc.deploymentTransaction();
out('- معاملة النشر: https://bscscan.com/tx/' + dtx.hash);
await esc.waitForDeployment();
const addr = await esc.getAddress();

// تحقق من القيم على السلسلة قبل أي خطوة أخرى
const c = new Contract(addr, a.abi, p);
const [t, ar, fr, md, ow] = await Promise.all([c.token(), c.arbiter(), c.feeRecipient(), c.maxDeal(), c.owner()]);
if (getAddress(t) !== getAddress(TOKEN) || getAddress(ar) !== getAddress(arbiter) || getAddress(fr) !== getAddress(feeTo) || md !== maxDeal || getAddress(ow) !== deployer.address) fail('قيم العقد المنشور لا تطابق المطلوب: ' + addr);

if (getAddress(owner) !== deployer.address) {
  await (await esc.connect(deployer).transferOwnership(getAddress(owner))).wait();
  out('- الملكية معروضة على ' + getAddress(owner) + ' (يقبلها بـ acceptOwnership من محفظته)');
}
out('');
out('### العقد منشور: ' + addr);
out('https://bscscan.com/address/' + addr);
out('الخطوات التالية: احذف السر ESCROW_DEPLOYER_KEY من GitHub، ثم أرسل عنوان العقد لتثبيته في التطبيق (ESCROW_PINNED) وتفعيله للمجرّبين فقط.');
