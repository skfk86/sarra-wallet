// تجميع العقد بـ solc 0.8.28 (مثبّت في package.json) وإخراج ABI والـ bytecode إلى build/
import solc from 'solc'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const files = { 'SarraEscrow.sol': 'src/SarraEscrow.sol', 'MockUSDT.sol': 'test/MockUSDT.sol' };
const input = { language: 'Solidity', sources: Object.fromEntries(Object.entries(files).map(([k, f]) => [k, { content: fs.readFileSync(path.join(dir, f), 'utf8') }])),
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errs = (out.errors || []).filter((e) => e.severity === 'error'); (out.errors || []).forEach((e) => console.error(e.formattedMessage));
if (errs.length) process.exit(1);
fs.mkdirSync(path.join(dir, 'build'), { recursive: true });
for (const [f, cs] of Object.entries(out.contracts)) for (const [n, c] of Object.entries(cs))
  fs.writeFileSync(path.join(dir, 'build', n + '.json'), JSON.stringify({ abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }));
console.log('compiled', Object.keys(out.contracts).join(', '));
