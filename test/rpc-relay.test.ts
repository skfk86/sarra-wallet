import assert from 'node:assert/strict';
import { rpcReject, rpcRelay } from '../supabase/functions/market/rpc.ts';
let n = 0; const t = async (name: string, f: () => void | Promise<void>) => { await f(); n++; console.log('✓ ' + name); };
const A = '0x' + '1'.repeat(40), MC = '0xcA11bde05977b3631167028862bE2a173976CA11';
const call = (to: string, data: string, extra: Record<string, unknown> = {}) => ({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data, ...extra }, 'latest'] });
await t('مسموح: قراءة الرصيد الأصلي، وMulticall3، وbalanceOf لأي عملة', () => {
  assert.equal(rpcReject('polygon', { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [A, 'latest'] }), null);
  assert.equal(rpcReject('polygon', call(MC, '0x82ad56cb' + '00'.repeat(64))), null);
  assert.equal(rpcReject('bsc', call('0x' + '2'.repeat(40), '0x70a08231' + '0'.repeat(24) + '1'.repeat(40))), null);
  assert.equal(rpcReject('eth', { jsonrpc: '2.0', id: 7, method: 'eth_chainId', params: [] }), null);
});
await t('مرفوض: إرسال معاملة، توقيع، دفعات، شبكة غير معروفة، ونداءات أخرى', () => {
  assert.equal(rpcReject('polygon', { jsonrpc: '2.0', id: 1, method: 'eth_sendRawTransaction', params: ['0xdead'] }), 'METHOD_NOT_ALLOWED');
  assert.equal(rpcReject('polygon', { jsonrpc: '2.0', id: 1, method: 'eth_sign', params: [] }), 'METHOD_NOT_ALLOWED');
  assert.equal(rpcReject('polygon', [{ jsonrpc: '2.0', id: 1, method: 'eth_chainId' }]), 'BAD_REQUEST');
  assert.equal(rpcReject('tron', { jsonrpc: '2.0', id: 1, method: 'eth_chainId' }), 'BAD_CHAIN');
  assert.equal(rpcReject('polygon', call('0x' + '3'.repeat(40), '0xa9059cbb' + '00'.repeat(64))), 'METHOD_NOT_ALLOWED'); // transfer
  assert.equal(rpcReject('polygon', call('0x' + '3'.repeat(40), '0x82ad56cb' + '00'.repeat(64))), 'METHOD_NOT_ALLOWED'); // aggregate3 على عقد غير Multicall3
  assert.equal(rpcReject('polygon', call(MC, '0x82ad56cb', { value: '0x1' })), 'BAD_PARAMS');
  assert.equal(rpcReject('polygon', { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: ['nope'] }), 'BAD_PARAMS');
});
await t('التمرير: خادم معلّق يُترك بعد المهلة ويُجرَّب التالي، والطلب يُعاد بنفس المعرّف', async () => {
  const seen: string[] = [];
  const f = (async (url: string, o: RequestInit) => {
    seen.push(url);
    if (seen.length === 1) return await new Promise((_, rej) => o.signal!.addEventListener('abort', () => rej(new Error('aborted'))));
    const q = JSON.parse(String(o.body)); return new Response(JSON.stringify({ jsonrpc: '2.0', id: q.id, result: '0x5' }));
  }) as unknown as typeof fetch;
  const r = await rpcRelay('polygon', { jsonrpc: '2.0', id: 42, method: 'eth_blockNumber', params: [] }, f, 50) as { id: number; result: string };
  assert.equal(r.id, 42); assert.equal(r.result, '0x5'); assert.equal(seen.length, 2);
});
await t('كل الخوادم فشلت: خطأ واضح (لا رد مزيّف)', async () => {
  const f = (async () => new Response('busy', { status: 503 })) as unknown as typeof fetch;
  await assert.rejects(rpcRelay('bsc', { jsonrpc: '2.0', id: 1, method: 'eth_chainId' }, f, 50), /HTTP_503/);
});
console.log(n + ' اختبارات لقراءة الأرصدة عبر الخادم نجحت');
