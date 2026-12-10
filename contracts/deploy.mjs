// نشر عقد الضمان على BNB testnet (يُشغَّل من سير «Escrow contract (testnet)» في GitHub فقط).
// - المفتاح الناشر من سر GitHub (ESCROW_DEPLOYER_KEY)، ولا يُطبع.
// - مفتاح المشرف يُولَّد هنا ويُحفظ مباشرة في أسرار Supabase، ولا يُطبع ولا يُحفظ في أي مكان آخر.
// - على الشبكة التجريبية: ننشر USDT تجريبية (بلا قيمة) ونوزّعها مع قليل من tBNB على محافظ المجرّبين.
import { JsonRpcProvider, Wallet, ContractFactory, Contract, parseUnits, parseEther, isAddress, getAddress } from 'ethers';
import fs from 'fs';
const art = (n) => JSON.parse(fs.readFileSync(new URL('./build/' + n + '.json', import.meta.url)));
const env = (k) => (process.env[k] || '').trim();
const RPC = 'https://bsc-testnet-rpc.publicnode.com', CHAIN = 97, REF = 'osdojhpsfbcqguoctbpk';
const out = (s) => { console.log(s); if (env('GITHUB_STEP_SUMMARY')) fs.appendFileSync(env('GITHUB_STEP_SUMMARY'), s + '\n'); };

const p = new JsonRpcProvider(RPC, CHAIN, { staticNetwork: true });
const deployer = new Wallet(env('ESCROW_DEPLOYER_KEY'), p);
const feeTo = env('FEE_RECIPIENT') || deployer.address;
const evmTesters = env('TESTERS_EVM').split(',').map((s) => s.trim()).filter(Boolean);
const tronTesters = env('TESTERS_TRON').split(',').map((s) => s.trim()).filter(Boolean);
for (const a of [feeTo, ...evmTesters]) if (!isAddress(a)) throw new Error('عنوان غير صالح: ' + a);
for (const a of tronTesters) if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a)) throw new Error('عنوان TRON غير صالح: ' + a);

const bal = await p.getBalance(deployer.address);
out('الناشر: ' + deployer.address + ' · الرصيد ' + Number(bal) / 1e18 + ' tBNB');
const need = parseEther('0.05') + parseEther('0.01') * BigInt(evmTesters.length);
if (bal < need) { out('::error::رصيد الناشر أقل من ' + Number(need) / 1e18 + ' tBNB. اشحنه من https://www.bnbchain.org/en/testnet-faucet ثم أعد التشغيل'); process.exit(1); }

const arbiter = Wallet.createRandom(); // يبقى في الذاكرة فقط حتى يُحفظ في Supabase
const deploy = async (n, ...a) => { const c = await new ContractFactory(art(n).abi, art(n).bytecode, deployer).deploy(...a); await c.waitForDeployment(); return c; };
const usdt = await deploy('MockUSDT');
const esc = await deploy('SarraEscrow', await usdt.getAddress(), arbiter.address, getAddress(feeTo));
out('USDT التجريبية: ' + await usdt.getAddress());
out('عقد الضمان: ' + await esc.getAddress() + ' · https://testnet.bscscan.com/address/' + await esc.getAddress());
out('المشرف: ' + arbiter.address);

await (await deployer.sendTransaction({ to: arbiter.address, value: parseEther('0.03') })).wait(); // غاز التحرير والحسم
for (const a of evmTesters) {
  await (await new Contract(await usdt.getAddress(), art('MockUSDT').abi, deployer).mint(a, parseUnits('1000', 18))).wait();
  await (await deployer.sendTransaction({ to: a, value: parseEther('0.01') })).wait();
  out('مجرّب: ' + a + ' ← 1000 USDT تجريبية + 0.01 tBNB');
}

const secrets = [
  ['ESCROW_CHAIN_ID', String(CHAIN)], ['ESCROW_RPC', RPC], ['ESCROW_CONTRACT', await esc.getAddress()],
  ['ESCROW_TOKEN', await usdt.getAddress()], ['ESCROW_TESTERS', tronTesters.join(',')], ['ESCROW_ARBITER_KEY', arbiter.privateKey],
].map(([name, value]) => ({ name, value }));
const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/secrets`, { method: 'POST', headers: { Authorization: 'Bearer ' + env('SUPABASE_ACCESS_TOKEN'), 'Content-Type': 'application/json' }, body: JSON.stringify(secrets) });
if (!r.ok) { out('::error::تعذّر حفظ الأسرار في Supabase (HTTP ' + r.status + '). العقد منشور لكن الخادم لا يعرفه؛ أعد التشغيل'); process.exit(1); }
out('حُفظت إعدادات العقد ومفتاح المشرف في أسرار Supabase (لم يُطبع المفتاح). انشر p2p الآن ليقرأها.');
