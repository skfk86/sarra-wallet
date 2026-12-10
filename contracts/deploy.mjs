// نشر عقد الضمان على BNB testnet (يُشغَّل من سير «Escrow contract (testnet)» في GitHub فقط).
// - الناشر: محفظة مؤقتة تُنشأ هنا (أو من سر ESCROW_DEPLOYER_KEY إن وُجد). نطبع عنوانها فقط وننتظر شحنها من الصنبور،
//   ومفتاحها يبقى في الذاكرة ويختفي بانتهاء التشغيل. لا صلاحية لها على أموال الصفقات.
// - المشرف = عنوان محفظة الأدمن (يُدخَل يدوياً)؛ يوقّع أحكامه من التطبيق، ولا يوجد مفتاحه على أي خادم.
// - مفتاح المُمرِّر (يدفع الغاز فقط، بلا أي صلاحية في العقد) يُولَّد هنا ويُحفظ في أسرار Supabase دون طباعته.
// - على الشبكة التجريبية: ننشر USDT تجريبية (بلا قيمة) ونوزّعها مع قليل من tBNB على محافظ المجرّبين.
import { JsonRpcProvider, Wallet, ContractFactory, Contract, parseUnits, parseEther, isAddress, getAddress } from 'ethers';
import fs from 'fs';
const art = (n) => JSON.parse(fs.readFileSync(new URL('./build/' + n + '.json', import.meta.url)));
const env = (k) => (process.env[k] || '').trim();
const RPC = env('RPC_OVERRIDE') || 'https://bsc-testnet-rpc.publicnode.com', CHAIN = 97, REF = 'osdojhpsfbcqguoctbpk';
const out = (s) => { console.log(s); if (env('GITHUB_STEP_SUMMARY')) fs.appendFileSync(env('GITHUB_STEP_SUMMARY'), s + '\n'); };

const p = new JsonRpcProvider(RPC, CHAIN, { staticNetwork: true });
const deployer = env('ESCROW_DEPLOYER_KEY') ? new Wallet(env('ESCROW_DEPLOYER_KEY'), p) : Wallet.createRandom().connect(p);
const arbiterAddr = env('ARBITER');
const feeTo = env('FEE_RECIPIENT') || arbiterAddr; // لا نرسل الرسوم لمحفظة مؤقتة تضيع
const maxDeal = parseUnits(env('MAX_DEAL') || '100', 18);
if (!isAddress(arbiterAddr)) throw new Error('عنوان المشرف غير صالح');
const evmTesters = env('TESTERS_EVM').split(',').map((s) => s.trim()).filter(Boolean);
const tronTesters = env('TESTERS_TRON').split(',').map((s) => s.trim()).filter(Boolean);
for (const a of [feeTo, ...evmTesters]) if (!isAddress(a)) throw new Error('عنوان غير صالح: ' + a);
for (const a of tronTesters) if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) throw new Error('عنوان TRON غير صالح: ' + a);

const need = parseEther('0.05') + parseEther('0.01') * BigInt(evmTesters.length);
let bal = await p.getBalance(deployer.address);
if (bal < need) {
  out('::notice::اشحن هذا العنوان بـ ' + Number(need) / 1e18 + ' tBNB على الأقل من https://www.bnbchain.org/en/testnet-faucet');
  out('عنوان الناشر: ' + deployer.address);
  const until = Date.now() + 20 * 60 * 1000; // ننتظر الشحن حتى 20 دقيقة
  while (bal < need && Date.now() < until) { await new Promise((r) => setTimeout(r, 15000)); bal = await p.getBalance(deployer.address); }
  if (bal < need) { out('::error::لم يصل الشحن خلال 20 دقيقة (الرصيد ' + Number(bal) / 1e18 + '). أعد التشغيل؛ ستُنشأ محفظة جديدة'); process.exit(1); }
}
out('الناشر: ' + deployer.address + ' · الرصيد ' + Number(bal) / 1e18 + ' tBNB');

const relayer = Wallet.createRandom(); // يبقى في الذاكرة فقط حتى يُحفظ في Supabase
const deploy = async (n, ...a) => { const c = await new ContractFactory(art(n).abi, art(n).bytecode, deployer).deploy(...a); await c.waitForDeployment(); return c; };
const usdt = await deploy('MockUSDT');
const esc = await deploy('SarraEscrow', await usdt.getAddress(), getAddress(arbiterAddr), getAddress(feeTo), maxDeal);
out('USDT التجريبية: ' + await usdt.getAddress());
out('عقد الضمان: ' + await esc.getAddress() + ' · https://testnet.bscscan.com/address/' + await esc.getAddress());
out('المشرف (محفظة الأدمن): ' + getAddress(arbiterAddr) + ' · المُمرِّر (غاز فقط): ' + relayer.address + ' · السقف: ' + (env('MAX_DEAL') || '100') + ' USDT');

await (await deployer.sendTransaction({ to: relayer.address, value: parseEther('0.03') })).wait(); // غاز تمرير التواقيع
for (const a of evmTesters) {
  await (await new Contract(await usdt.getAddress(), art('MockUSDT').abi, deployer).mint(a, parseUnits('1000', 18))).wait();
  await (await deployer.sendTransaction({ to: a, value: parseEther('0.01') })).wait();
  out('مجرّب: ' + a + ' ← 1000 USDT تجريبية + 0.01 tBNB');
}

// الملكية تنتقل (بخطوتين) لمحفظة الأدمن بدل الناشر المؤقت؛ تقبلها لاحقاً إن احتجت الإيقاف أو تغيير السقف
await (await esc.transferOwnership(getAddress(arbiterAddr))).wait();
out('الملكية معلّقة لمحفظة الأدمن (acceptOwnership عند الحاجة)');

const secrets = [
  ['ESCROW_CHAIN_ID', String(CHAIN)], ['ESCROW_RPC', RPC], ['ESCROW_CONTRACT', await esc.getAddress()],
  ['ESCROW_TOKEN', await usdt.getAddress()], ['ESCROW_TESTERS', tronTesters.join(',')], ['ESCROW_RELAYER_KEY', relayer.privateKey],
].map(([name, value]) => ({ name, value }));
const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/secrets`, { method: 'POST', headers: { Authorization: 'Bearer ' + env('SUPABASE_ACCESS_TOKEN'), 'Content-Type': 'application/json' }, body: JSON.stringify(secrets) }).catch(() => null);
if (!r || !r.ok) { out('::error::تعذّر حفظ الأسرار في Supabase (HTTP ' + (r ? r.status : 'شبكة') + '). العقد منشور لكن الخادم لا يعرفه؛ أعد التشغيل'); process.exit(1); }
out('حُفظت إعدادات العقد ومفتاح المُمرِّر في أسرار Supabase (لم يُطبع المفتاح). انشر p2p الآن ليقرأها.');
