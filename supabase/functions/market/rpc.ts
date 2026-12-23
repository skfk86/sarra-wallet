// قراءة أرصدة EVM عبر خادمنا، كطريق احتياطي حين تفشل خوادم الشبكة العامة من هاتف المستخدم
// (مثلاً Polygon: «RPC_TIMEOUT» من السودان بينما الخوادم نفسها تعمل من الخادم).
// قراءة فقط: طلب JSON-RPC واحد، بطرق قليلة محددة، وeth_call محصور في دالتي قراءة الأرصدة.
// لا إرسال معاملات ولا توقيع: الخادم لا يرى مفتاحاً، والعنوان عام أصلاً.

export const RPC_CHAINS: Record<string, { id: number; rpcs: string[] }> = {
  polygon: { id: 137, rpcs: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org', 'https://polygon.llamarpc.com', 'https://1rpc.io/matic'] },
  bsc: { id: 56, rpcs: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org'] },
  eth: { id: 1, rpcs: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'] }
};

const MULTICALL3 = '0xca11bde05977b3631167028862be2a173976ca11';
const SEL_AGGREGATE3 = '0x82ad56cb'; // aggregate3((address,bool,bytes)[])
const SEL_BALANCE_OF = '0x70a08231'; // balanceOf(address)
const ADDR = /^0x[0-9a-fA-F]{40}$/;
const HEX = /^0x[0-9a-fA-F]*$/;

// يرجع null إن كان الطلب مسموحاً، أو سبب الرفض
export function rpcReject(chain: string, body: unknown): string | null {
  if (!RPC_CHAINS[chain]) return 'BAD_CHAIN';
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'BAD_REQUEST'; // لا دفعات: طلب واحد
  const b = body as Record<string, unknown>;
  if (b.jsonrpc !== '2.0' || typeof b.method !== 'string') return 'BAD_REQUEST';
  const p = Array.isArray(b.params) ? b.params : [];
  switch (b.method) {
    case 'eth_chainId': case 'eth_blockNumber':
      return null;
    case 'eth_getBalance':
      return typeof p[0] === 'string' && ADDR.test(p[0]) ? null : 'BAD_PARAMS';
    case 'eth_call': {
      const tx = p[0] as Record<string, unknown> | undefined;
      if (!tx || typeof tx !== 'object') return 'BAD_PARAMS';
      const to = String(tx.to || '').toLowerCase(), data = String(tx.data || tx.input || '');
      if (!ADDR.test(to) || !HEX.test(data) || data.length > 24000) return 'BAD_PARAMS';
      if (tx.value != null && !/^0x0*$/.test(String(tx.value))) return 'BAD_PARAMS';
      const sel = data.slice(0, 10).toLowerCase();
      if (sel === SEL_AGGREGATE3 && to === MULTICALL3) return null;
      if (sel === SEL_BALANCE_OF && data.length === 74) return null;
      return 'METHOD_NOT_ALLOWED';
    }
    default:
      return 'METHOD_NOT_ALLOWED';
  }
}

// يمرّر الطلب لأول خادم يرد، بمهلة لكل خادم
export async function rpcRelay(chain: string, body: Record<string, unknown>, fetchFn: typeof fetch = fetch, ms = 6000): Promise<unknown> {
  const req = JSON.stringify({ jsonrpc: '2.0', id: body.id ?? 1, method: body.method, params: Array.isArray(body.params) ? body.params : [] });
  let last = 'UPSTREAM';
  for (const url of RPC_CHAINS[chain].rpcs) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: req, signal: ac.signal });
      if (!r.ok) { last = 'HTTP_' + r.status; continue; }
      const j = await r.json();
      if (j && typeof j === 'object' && ('result' in j || 'error' in j)) return j;
      last = 'BAD_UPSTREAM';
    } catch (_e) { last = ac.signal.aborted ? 'TIMEOUT' : 'NETWORK'; }
    finally { clearTimeout(t); }
  }
  throw new Error(last);
}
