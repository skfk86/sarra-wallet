// كل رمز خطأ ترميه دالة p2p يجب أن يمر من مرشّح الرموز العامة (/^[A-Z_]+$/) وإلا وصل للمستخدم «خطأ مؤقت في الخادم»
// (حدث مع P2P_PAUSED: الرقم 2 أسقطه من المرشّح، فظهرت رسالة عامة بدل «السوق متوقف»)
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('../supabase/functions/p2p/index.ts', import.meta.url), 'utf8');
const filt = src.match(/const code = \/(\^\[[^/]+\])\+\$\//); assert.ok(filt, 'لم أجد مرشّح الرموز في p2p/index.ts');
const re = new RegExp('^' + filt[1].slice(1) + '+$');
const codes = [...new Set([...src.matchAll(/throw new Error\('([^']+)'\)/g)].map((m) => m[1]))].filter((c) => !c.startsWith('OXAPAY:') && !c.startsWith('CHAIN:')); // أخطاء داخلية تُلتقط في settle ولا تصل للمستخدم
const bad = codes.filter((c) => !re.test(c));
assert.deepEqual(bad, [], 'رموز لا يمررها المرشّح فتظهر كخطأ خادم: ' + bad.join(', '));
console.log('✓ ' + codes.length + ' رمز خطأ في p2p كلها تمر من المرشّح العام (منها MARKET_PAUSED)');
