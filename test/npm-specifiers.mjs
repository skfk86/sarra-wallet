// يسمح لـ Node بتشغيل ملفات الخادم (Deno) التي تستورد 'npm:pkg@version': نحوّلها إلى الحزمة المثبتة محلياً
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  const m = /^npm:((?:@[^/@]+\\/)?[^/@]+)(?:@[^/]+)?(\\/.*)?$/.exec(spec);
  return next(m ? m[1] + (m[2] || '') : spec, ctx);
}`));
