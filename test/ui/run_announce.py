# رسائل المشرف: لوحة الكتابة (عنوان ونص طويل منسّق، أهمية، شريط/نافذة، إشعار هاتف لفئة)، والنافذة والشريط عند المستخدم
import asyncio, json, sys
from playwright.async_api import async_playwright
S=sys.argv[1]
BODY="# ليه؟\nنغيّر نظام الضمان إلى **عقد ذكي**.\n\n- الإعلانات متوقفة مؤقتاً\n- الصفقات المفتوحة تكمل\n- رصيدك ما بتأثر"
st={'bc':None,'me':None}
async def handler(route):
  ok=lambda d: route.fulfill(status=200,json=d)
  # طلبات أخرى للخادم الوهمي (غير دالة p2p، أو بلا جسم): رد فارغ
  if '/functions/v1/p2p' not in route.request.url or not route.request.post_data: return await ok({})
  b=json.loads(route.request.post_data)
  if 'action' in b: a,p=b['action'],b
  elif 'message' in b: m=json.loads(b['message']); a,p=m['action'],m['params']; st['me']=m['address']
  else: return await ok({})
  if a=='broadcast.get': return await ok({'broadcast':st['bc']})
  if a=='me': return await ok({'profile':{'address':st['me'],'nickname':'مشرف','verify_status':'approved'},'is_admin':True,'fee_bps':50,'min_trade':10,'rate':{'sdg_per_usdt':2700,'band_pct':3},'range':{'min':2619,'max':2781}})
  if a=='admin.broadcast.count': st['count']=p['target']; return await ok({'users':87,'devices':112})
  if a=='admin.broadcast.test': st['test']=p; return await ok({'sent':1,'failed':0,'gone':0,'devices':1})
  if a=='admin.broadcast':
    st['pub']=p
    if not p.get('body'): st['bc']=None; return await ok({'broadcast':None})
    st['bc']={'id':'b1','v':2,'title':p['title'],'body':p['body'],'text':p['body'][:100],'level':p['level'],'show':p['show'],'at':'2026-12-20T15:00:00Z','until':'2099-01-01T00:00:00Z'}
    return await ok({'broadcast':st['bc'],'push':{'sent':109,'failed':1,'gone':2,'users':87,'devices':112} if p.get('push') else None})
  if a.startswith('admin.'): return await ok({'ok':True,'pending':[],'orders':[],'rows':[],'offers':[],'p2p':False,'pay':False,'fee_bps':50,'min_usdt':10,'max_window':60})
  return await ok({'ok':True,'orders':[],'offers':[]})
async def main():
  async with async_playwright() as pw:
    b=await pw.chromium.launch(); ctx=await b.new_context(viewport={'width':390,'height':844}); pg=await ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    await pg.route('**/v1/accounts/**', lambda r: r.fulfill(json={'data':[]}))
    await pg.route('https://mock.supabase.co/**', handler)
    await pg.goto('file://'+S+'/index.html')
    async def pin(d):
      for c in d: await pg.click(f'#keypad button:text-is("{c}")')
      await pg.wait_for_timeout(2500)
    await pg.click('[data-go=create]'); await pg.click('#reveal'); w=await pg.eval_on_selector_all('#words .mono','e=>e.map(x=>x.textContent)'); await pg.check('#agree'); await pg.click('#backup-next'); await pg.evaluate("ws=>document.querySelectorAll('#quiz [data-q]').forEach(r=>[...r.querySelectorAll('.chip')].find(b=>b.textContent===ws[+r.dataset.q]).click())", w); await pg.click('#quiz-ok')
    await pin('123456'); await pin('123456'); await pg.wait_for_timeout(1000); await pg.click('#intro-ok'); await pg.wait_for_timeout(2500)
    # شكل قديم {id,text}: شريط عادي
    st['bc']={'id':'old','text':'صيانة الليلة','until':'2099-01-01T00:00:00Z'}
    await pg.click('#refresh'); await pg.wait_for_timeout(2800)
    assert await pg.is_visible('#bc-card') and 'صيانة الليلة' in await pg.inner_text('#bc-text') and not await pg.is_visible('#bc-more'); print('✓ الرسالة القديمة شريط في الرئيسية')
    await pg.click('.tab[data-tab=p2p]'); await pg.wait_for_timeout(1500); await pg.click('#p2p-admin-btn'); await pg.wait_for_timeout(1200)
    await pg.fill('#adm-bc-title','إيقاف مؤقت لإعلانات P2P'); await pg.fill('#adm-bc-text',BODY)
    await pg.click('#adm-bc-lv [data-lv="critical"]'); assert 'on' in await pg.get_attribute('#adm-bc-show [data-show="popup"]','class'); print('✓ «عاجل» يشغّل النافذة')
    await pg.click('#adm-bc-push'); assert await pg.is_visible('#adm-bc-tg'); await pg.click('#adm-bc-tg [data-tg="ads"]'); await pg.click('#adm-bc-h [data-bch="72"]')
    await pg.click('#adm-bc-preview'); await pg.wait_for_timeout(500)
    assert 'معاينة' in await pg.inner_text('#ann-tag') and await pg.locator('#ann-body li').count()==3 and await pg.locator('#ann-body h3').count()==1; print('✓ المعاينة بالتنسيق')
    await pg.click('#ann-ok'); await pg.click('#adm-bc-test'); await pg.wait_for_timeout(500); assert st['test']['level']=='critical'; print('✓ تجربة على هاتف المشرف')
    await pg.click('#adm-bc-go'); await pg.wait_for_timeout(700); assert st['count']=='ads' and '87 مستخدم (112 جهاز)' in await pg.inner_text('#ask-text'); await pg.click('#ask-yes'); await pg.wait_for_timeout(900)
    p=st['pub']; assert p['push'] is True and p['target']=='ads' and p['hours']==72 and p['show']==['banner','popup'] and p['body']==BODY, p
    assert 'وصل 109 من 112 جهاز' in await pg.inner_text('#adm-bc-now'); print('✓ النشر مع إشعار الهاتف وعدد الأجهزة')
    await pg.click('#s-p2p-admin [data-back]'); await pg.wait_for_timeout(500); await pg.click('.tab[data-tab=home]'); await pg.wait_for_timeout(1500)
    # النافذة العاجلة قد تفتح بمجرد الرجوع للرئيسية (فحص الرسائل عند الفتح)، فتغطي زر التحديث: نحدّث فقط إن لم تظهر بعد
    if not await pg.is_visible('#ann-sheet'): await pg.click('#refresh'); await pg.wait_for_timeout(4500)
    assert await pg.is_visible('#ann-sheet') and await pg.inner_text('#ann-ok')=='قرأت وفهمت' and not await pg.is_visible('#bc-x'); print('✓ العاجلة تفتح نافذة، وشريطها لا يُخفى قبل القراءة')
    await pg.mouse.click(195,20); await pg.wait_for_timeout(300); assert await pg.is_visible('#ann-sheet'); await pg.click('#ann-ok'); await pg.wait_for_timeout(300)
    assert await pg.is_visible('#bc-x'); await pg.click('#refresh'); await pg.wait_for_timeout(3500); assert not await pg.is_visible('#ann-sheet'); print('✓ بعد «قرأت وفهمت» لا تتكرر')
    await pg.click('#bc-more'); await pg.wait_for_timeout(400); assert await pg.is_visible('#ann-sheet'); await pg.click('#ann-ok'); print('✓ «اقرأ الرسالة كاملة» من الشريط')
    await pg.click('.tab[data-tab=p2p]'); await pg.wait_for_timeout(1200); await pg.click('#p2p-admin-btn'); await pg.wait_for_timeout(800)
    await pg.click('#adm-bc-clear'); await pg.click('#ask-yes'); await pg.wait_for_timeout(600); assert st['bc'] is None; print('✓ حذف الرسالة')
    assert not errs, errs; await b.close()
asyncio.run(main())
