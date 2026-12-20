// إرسال Firebase (HTTP v1) بمفتاح حساب الخدمة FCM_SERVICE_ACCOUNT: مشترك بين push-watch و p2p
// ===== Firebase (HTTP v1) بمفتاح حساب الخدمة =====
let fcmTok: { t: string; exp: number } | null = null;
export const sa = (() => { try { return JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') || ''); } catch { return null; } })();
const b64u = (b: ArrayBuffer | Uint8Array | string) => btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
async function fcmAccess() {
  if (fcmTok && fcmTok.exp > Date.now() + 60000) return fcmTok.t;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: sa.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(String(sa.private_key).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claim));
  const r = await fetch(sa.token_uri || 'https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + head + '.' + claim + '.' + b64u(sig) });
  const j = await r.json(); if (!j.access_token) throw new Error('FCM_AUTH');
  fcmTok = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; return fcmTok.t;
}
// visibility PRIVATE: على شاشة القفل الآمنة يظهر «صُرّة» فقط بلا مبالغ ولا نص المحادثة (حسب إعداد الهاتف لإخفاء المحتوى الحساس)
// opts (رسائل المشرف): قناة وأولوية ومدة بقاء مختلفة عن إشعارات المعاملات
export type FcmOpts = { priority?: string; ttl?: string; channel_id?: string; sound?: string; visibility?: string };
export async function fcm(token: string, m: { title: string; body: string }, data: Record<string, string>, tag: string, opts: FcmOpts = {}): Promise<'ok' | 'gone' | 'err'> {
  const r = await fetch('https://fcm.googleapis.com/v1/projects/' + sa.project_id + '/messages:send', {
    method: 'POST', headers: { authorization: 'Bearer ' + await fcmAccess(), 'content-type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: m, data,
      android: { priority: opts.priority || 'HIGH', ttl: opts.ttl || '300s', notification: { channel_id: opts.channel_id || 'tx2', sound: opts.sound || 'coin', icon: 'ic_stat_coin', color: '#16A37A', tag, visibility: opts.visibility || 'PRIVATE' } } } })
  });
  if (r.ok) return 'ok';
  const t = await r.text();
  return r.status === 404 || /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT.*token/i.test(t) ? 'gone' : 'err';
}

