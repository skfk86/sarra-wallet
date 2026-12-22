# طرق الدفع في سوق P2P: بنكك وبرافو مفعّلتان، فلتر السوق، اختيار الطريقة في الطلب، حساباتي، الإعلان، الأدمن
import asyncio, sys, json, os
import datetime as _dt
from playwright.async_api import async_playwright
S=sys.argv[1]; SHOTS=sys.argv[2] if len(sys.argv)>2 else None
ME='TQ7mZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf'; SELLER='TSe'+'A'*31; BUYER2='TBu'+'A'*31
_ago=lambda m:(_dt.datetime.now(_dt.timezone.utc)-_dt.timedelta(minutes=m)).strftime('%Y-%m-%dT%H:%M:%SZ')
def sp(n,t=12): return {'nickname':n,'trades_completed':t,'disputes_lost':0,'verified':True,'completion':97.5,'release_min':3,'last_seen':_ago(1)}
st={'on':['bankak','bravo'],'saved':[],'signed':0,
  'offers':[
    {'id':'o1','network':'BEP20','seller':SELLER,'price_sdg':2700,'min_usdt':10,'max_usdt':200,'available_usdt':150,'pay_window_min':15,'created_at':'2026-12-16T08:00:00Z','pay_methods':['bravo'],'seller_profile':sp('برافو_بس')},
    {'id':'o2','network':'BEP20','seller':SELLER,'price_sdg':2705,'min_usdt':10,'max_usdt':300,'available_usdt':300,'pay_window_min':15,'created_at':'2026-12-16T08:00:00Z','pay_methods':['bankak','bravo'],'seller_profile':sp('الاتنين',40)},
    {'id':'o3','network':'BEP20','seller':SELLER,'price_sdg':2702,'min_usdt':10,'max_usdt':100,'available_usdt':100,'pay_window_min':15,'created_at':'2026-12-16T08:00:00Z','pay_methods':['bankak'],'seller_profile':sp('بنكك_بس',7)},
    {'id':'o4','network':'BEP20','seller':SELLER,'price_sdg':2699,'min_usdt':10,'max_usdt':100,'available_usdt':100,'pay_window_min':15,'created_at':'2026-12-16T08:00:00Z','pay_methods':['fawry'],'seller_profile':sp('فوري_مقفول',3)}],
  'buyads':[{'id':'bd1','network':'BEP20','side':'buy','seller':BUYER2,'price_sdg':2690,'min_usdt':10,'max_usdt':100,'available_usdt':100,'pay_window_min':15,'created_at':'2026-12-16T08:00:00Z','pay_methods':['bravo'],'seller_profile':sp('مشتري_برافو',9)}],
  'orders':{},'mine':[]}
def prof(): return {'address':ME,'nickname':'علوش','verify_status':'approved','full_name':'محمد أحمد علي','bankak_account':st.get('bk','••••5566'),'trades_completed':6,'pay_methods':[{'m':x['m'],'acct':x['acct']} for x in st['saved']]}
def owned(): return (['bankak'] if st.get('bk','x') else [])+[x['m'] for x in st['saved'] if x['m']!='bankak']
async def handler(route):
  if not route.request.post_data: return await route.fulfill(status=404,json={})
  b=json.loads(route.request.post_data)
  if 'action' in b: a,p=b['action'],{'side':b.get('side'),'address':b.get('address')}
  else:
    m=json.loads(b['message']); assert m['address']==ME; st['signed']+=1; a,p=m['action'],m['params']
  def ok(d): return route.fulfill(status=200,json=d)
  r={'sdg_per_usdt':2700,'band_pct':3}; rg={'min':2619,'max':2781}
  if a=='offers.list':
    lst=st['buyads'] if p.get('side')=='buy' else st['offers']
    return await ok({'offers':lst,'fee_bps':50,'net_fee':'1','min_trade':10,'rate':r,'range':rg,'pay_on':st['on']})
  if a=='me': return await ok({'profile':prof(),'is_admin':True,'fee_bps':50,'min_trade':10,'rate':r,'range':rg,'pay_on':st['on'],'pay_owned':owned(),**({'kyc_v2':True} if st.get('v2') else {})})
  if a in ('vault.put','push.register','profile.set'): return await ok({'ok':True})
  if a=='vault.get': return await ok({'blob':None})
  if a=='broadcast.get': return await ok({'broadcast':None})
  if a=='balance.check': return await ok({'usdt':'80','trx':'20','network':'BEP20','bnb':'0.01','min_bnb':'0.00005'})
  if a=='paymethods.set':
    for x in p['methods']: assert x['m'] in ('bravo','fawry','ocash','mycashi','bank') and x['acct'].isdigit(), x
    st['saved']=p['methods']; st['pm_calls']=st.get('pm_calls',0)+1
    if 'bankak' in p:
      assert st.get('v2'), 'bankak يُرسل فقط مع خادم kyc_v2'; v=p['bankak']; assert v=='' or v.isdigit(), v
      st['bk_sent']=v; st['bk']=('••••'+v[-4:]) if v else None
    return await ok({'pay_methods':st['saved'],'pay_owned':owned(),**({'bankak_account':st.get('bk')} if 'bankak' in p else {})})
  if a=='offer.create':
    st['last_offer']=dict(p); o={'id':'n1','network':'BEP20','side':p.get('side','sell'),'price_sdg':float(p['price_sdg']),'available_usdt':float(p['amount_usdt']),'min_usdt':float(p['min_usdt']),'max_usdt':float(p['max_usdt']),'active':True,'pay_methods':p.get('pay_methods')}
    st['mine'].append(o); return await ok({'offer':o})
  if a=='offers.mine': return await ok({'offers':st['mine']})
  if a=='order.create':
    st['last_order']=dict(p); amt=float(p['amount'])
    o={'id':'b1','offer_id':p['offer_id'],'network':'BEP20','seller':SELLER,'buyer':ME,'amount_usdt':amt,'price_sdg':2705,'total_sdg':amt*2705,'fee_usdt':round(amt*0.005,6),'status':'funded','pay_deadline':'2099-01-01T00:00:00Z','created_at':_ago(1),
       'pay_method':p.get('pay_method','bankak'),'pay_holder':'عمر الطيب','pay_acct':'0911223344','buyer_profile':{'nickname':'علوش'},'seller_profile':{'nickname':'الاتنين'},'buyer_receives':round(amt*0.995-0.3,6)}
    st['orders']['b1']=o; return await ok({'order':o,'role':'buyer','messages':[]})
  if a=='orders.mine': return await ok({'orders':list(st['orders'].values())})
  if a in ('order.get','order.refresh'): o=st['orders'][p['id']]; return await ok({'order':o,'role':'buyer','messages':[]})
  if a=='admin.paymethods.set': st['on']=p['on']; st['adm_on']=p['on']; return await ok({'pay_on':p['on']})
  if a=='admin.stats': return await ok({'users':7,'active_offers':4,'open_orders':1,'disputes':0,'completed':4,'earnings':{k:{'trades':0,'volume':'0','commission':'0','net_fees':'0'} for k in ('today','d7','d30','all')}})
  if a=='admin.pause.get': return await ok({'p2p':False,'pay':False})
  if a=='admin.cfg.get': return await ok({'fee_bps':50,'min_usdt':10,'max_window':60})
  if a=='admin.verify.list': return await ok({'pending':[]})
  if a=='admin.queue': return await ok({'orders':[]})
  return await route.fulfill(status=400,json={'error':'NOT_FOUND'})

async def main():
  async with async_playwright() as pw:
    b=await pw.chromium.launch(); pg=await b.new_page(viewport={'width':360,'height':780})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    await pg.route('**/v1/accounts/**', lambda r: r.fulfill(json={'data':[]}))
    await pg.route('https://mock.supabase.co/**', handler)
    await pg.route('https://mock.supabase.co/functions/v1/market**', lambda r: r.fulfill(status=404, json={}))
    await pg.add_init_script("""window.__pn={l:{}};window.Capacitor={Plugins:{PushNotifications:{
      addListener:async(n,f)=>{window.__pn.l[n]=f;return {remove(){}}},checkPermissions:async()=>({receive:'granted'}),requestPermissions:async()=>({receive:'granted'}),
      createChannel:async()=>{},register:async()=>{},unregister:async()=>{}}}}""")
    await pg.goto('file://'+S+'/index.html')
    vis=lambda i: pg.locator('#'+i).is_visible()
    step=lambda m: print('✓',m)
    async def pin(d):
      for c in d: await pg.click(f'#keypad button:text-is("{c}")')
      await pg.wait_for_timeout(2500)
    async def no_overflow(name):
      w=await pg.evaluate("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth")
      bad=await pg.evaluate('''Array.from(document.querySelectorAll('.screen.active *, .sheet-bg.show *')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>window.innerWidth+1||r.left<-1)}).slice(0,3).map(e=>e.tagName+'#'+e.id+'.'+e.className)''')
      vw=await pg.evaluate('window.innerWidth')
      assert w<=0 and not bad, (name,w,bad); step(f'لا شيء يخرج عن الشاشة ({vw}px): '+name)
    async def shot(name, full=True):
      if SHOTS: await pg.wait_for_timeout(450); await pg.screenshot(path=f'{SHOTS}/{name}.png', full_page=full)
    async def both(name, fn=None):
      # نفس الشاشة على 360 و412
      for w in (360,412):
        await pg.set_viewport_size({'width':w,'height':800}); await pg.wait_for_timeout(250)
        await no_overflow(f'{name} @{w}'); await shot(f'{name}-{w}')
      await pg.set_viewport_size({'width':360,'height':780})
    await pg.click('[data-go=create]'); await pg.click('#reveal'); _qw=await pg.eval_on_selector_all('#words .mono','e=>e.map(x=>x.textContent)'); await pg.check('#agree'); await pg.click('#backup-next'); await pg.evaluate("ws=>document.querySelectorAll('#quiz [data-q]').forEach(r=>[...r.querySelectorAll('.chip')].find(b=>b.textContent===ws[+r.dataset.q]).click())", _qw); await pg.click('#quiz-ok')
    await pin('123456'); await pin('123456'); await pg.wait_for_timeout(1200); await pg.click('#intro-ok')
    await pg.click('.tab[data-tab=p2p]'); await pg.wait_for_timeout(1200)
    if await vis('celebrate'): await pg.click('#cel-ok'); await pg.wait_for_timeout(300)

    # 1) السوق: فلتر الطرق ووسوم الكرت، وإعلان طريقة مقفولة لا يظهر
    assert await vis('p2p-pm'); chips=await pg.eval_on_selector_all('#p2p-pm .pm-f','e=>e.map(x=>x.textContent.trim())')
    assert chips==['كل الطرق','بنكك','برافو'], chips; step('فلتر الطرق: كل الطرق · بنكك · برافو')
    t=await pg.inner_text('#p2p-list'); assert 'برافو_بس' in t and 'الاتنين' in t and 'بنكك_بس' in t and 'فوري_مقفول' not in t, t; step('إعلان بطريقة مقفولة (فوري) ما بيظهر')
    assert await pg.locator('#p2p-list .ad-pm').count()==3; step('كل كرت يعرض طرقه')
    # بعد 1.0.14: الترتيب وفلتر الطرق في صف واحد، ووسوم الطرق جنب السعر
    row=await pg.evaluate("(()=>{const a=document.getElementById('p2p-sort-btn').getBoundingClientRect(),b=document.getElementById('p2p-pm').getBoundingClientRect();return Math.abs((a.top+a.bottom)/2-(b.top+b.bottom)/2)<4})()")
    assert row; step('زر الترتيب وفلتر الطرق في صف واحد')
    assert await pg.locator('#p2p-list .ad-pr .ad-pm').count()==3; step('وسوم الطرق جنب السعر')
    await both('pm-market')
    await pg.click('#p2p-pm .pm-f[data-pm=bravo]'); await pg.wait_for_timeout(300)
    t=await pg.inner_text('#p2p-list'); assert 'برافو_بس' in t and 'الاتنين' in t and 'بنكك_بس' not in t, t
    assert await pg.get_attribute('#p2p-pm .pm-f[data-pm=bravo]','aria-checked')=='true'; step('فلتر برافو: يعرض إعلانات برافو بس')
    await shot('pm-market-bravo-360', False)

    # 2) الطلب: اختيار الطريقة، والطريقة المفلترة مختارة افتراضياً
    await pg.click('#p2p-list .ad:has-text("الاتنين") button:text-is("شراء")'); await pg.wait_for_timeout(900)
    assert await vis('buy-pm'); opts=await pg.eval_on_selector_all('#buy-pm-opts .pm-opt','e=>e.map(x=>x.dataset.pm+":"+x.getAttribute("aria-checked"))')
    assert opts==['bankak:false','bravo:true'], opts; step('شاشة الشراء: يختار برافو تلقائياً حسب الفلتر')
    assert 'برافو' in await pg.inner_text('#buy-total-l') and 'برافو' in await pg.inner_text('#buy-flow'); step('النصوص تتغير لاسم الطريقة')
    await pg.click('#buy-pm-opts .pm-opt[data-pm=bankak]'); await pg.wait_for_timeout(150)
    assert 'بنكك' in await pg.inner_text('#buy-total-l'); await pg.click('#buy-pm-opts .pm-opt[data-pm=bravo]'); step('تبديل الطريقة بضغطة')
    await pg.fill('#buy-amt','20'); await pg.wait_for_timeout(200)
    await both('pm-buy')
    await pg.click('#buy-go'); await pg.wait_for_timeout(1500)
    assert st['last_order'].get('pay_method')=='bravo', st['last_order']; step('الطلب يُرسل الطريقة المختارة (برافو)')
    assert await vis('s-order') and await vis('ord-bank'); assert await pg.inner_text('#ord-pm-name')=='برافو' and '0911223344' in await pg.inner_text('#ord-bacct'); step('شاشة الطلب: برافو مع اسم ورقم حساب البائع')
    assert await pg.locator('#ord-actions button:has-text("حوّلت المبلغ عبر برافو")').count()==1; step('زر «حوّلت المبلغ عبر برافو»')
    assert 'برافو' in await pg.inner_text('#ord-hero'); step('رأس الطلب يذكر الطريقة')
    await both('pm-order')
    await pg.click('#s-order [data-back]'); await pg.wait_for_timeout(400)
    for _ in range(3):
      if await vis('s-p2p'): break
      await pg.click('.screen.active [data-back]'); await pg.wait_for_timeout(300)

    # 3) البيع لإعلان شراء برافو بدون رقم برافو: الخيار يطلب الإضافة، والنافذة تحفظ مرة واحدة
    await pg.click('[data-p2ptab=sell]'); await pg.wait_for_timeout(900)
    await pg.click('#p2p-list button:text-is("بيع له")'); await pg.wait_for_timeout(900)
    assert await pg.locator('#buy-pm-opts .pm-opt.need[data-pm=bravo]').count()==1; await pg.fill('#buy-amt','20'); await pg.wait_for_timeout(200)
    assert await pg.is_disabled('#buy-go'); step('بيع بدون رقم برافو: الزر مقفول والخيار يطلب الإضافة')
    await pg.click('#buy-pm-opts .pm-opt[data-pm=bravo]'); await pg.wait_for_timeout(500)
    assert await vis('pm-sheet') and 'محمد أحمد علي' in await pg.inner_text('#pm-sh-holder') and 'إضافة برافو' in await pg.inner_text('#pm-sh-title'); step('نافذة إضافة برافو: الاسم الموثّق ثابت')
    await pg.fill('#pm-sh-acct','12'); await pg.click('#pm-sh-go'); await pg.wait_for_timeout(200)
    assert await vis('pm-sh-err') and not st.get('pm_calls'); step('رقم قصير مرفوض قبل الإرسال')
    await pg.fill('#pm-sh-acct','0912 345 678')
    await both('pm-sheet')
    await pg.click('#pm-sh-go'); await pg.wait_for_timeout(900)
    assert st['saved']==[{'m':'bravo','acct':'0912345678'}], st['saved']; assert not await vis('pm-sheet'); step('حفظ رقم برافو (المسافات تتشال)')
    assert await pg.locator('#buy-pm-opts .pm-opt.need').count()==0 and await pg.get_attribute('#buy-pm-opts .pm-opt[data-pm=bravo]','aria-checked')=='true'; step('بعد الحفظ: برافو مختار وجاهز')
    assert '5678' in await pg.inner_text('#buy-sellnote') and '0912345678' not in await pg.inner_text('#buy-sellnote'); step('الرقم يظهر مخفي جزئياً')
    await pg.click('#s-p2p-buy [data-back]'); await pg.wait_for_timeout(400)

    # 4) إعلان جديد: الطرق المقبولة
    await pg.click('[data-p2ptab=market]'); await pg.wait_for_timeout(500)
    await pg.click('#p2p-new-btn'); await pg.wait_for_timeout(900)
    await pg.evaluate("document.querySelector('#s-p2p-new [data-side=sell]').click()"); await pg.wait_for_timeout(700)
    if await vis('celebrate'): await pg.click('#cel-ok'); await pg.wait_for_timeout(300)
    on=await pg.eval_on_selector_all('#new-pm .pm-chip','e=>e.map(x=>x.dataset.pm+":"+x.getAttribute("aria-pressed"))')
    assert on==['bankak:true','bravo:true'], on; step('إعلان بيع: بنكك وبرافو مختارين تلقائياً (الحسابات المحفوظة)')
    assert await pg.locator('#new-pm-rows .pm-recv-row[data-pm=bravo]').count()==1; step('سطر «تستلم على» لكل طريقة')
    await pg.click('#new-pm .pm-chip[data-pm=bankak]'); await pg.wait_for_timeout(150)
    await pg.click('#new-pm .pm-chip[data-pm=bravo]'); await pg.wait_for_timeout(250)
    on=await pg.eval_on_selector_all('#new-pm .pm-chip.on','e=>e.map(x=>x.dataset.pm)'); assert on==['bravo'], on; step('ما بيسمح بإعلان بدون طريقة')
    await pg.click('#new-pm .pm-chip[data-pm=bankak]'); await pg.wait_for_timeout(150)
    await both('pm-new')
    for k,v in [('new-price','2700'),('new-amount','50'),('new-min','10')]: await pg.fill('#'+k,v)
    await pg.click('#new-go'); await pg.wait_for_timeout(1200)
    assert sorted(st['last_offer'].get('pay_methods') or [])==['bankak','bravo'], st.get('last_offer'); step('النشر يُرسل الطرق المختارة')

    # 5) حساباتي
    for _ in range(3):
      if await vis('s-p2p'): break
      await pg.click('.screen.active [data-back]'); await pg.wait_for_timeout(300)
    await pg.click('#p2p-new-btn'); await pg.wait_for_timeout(700)
    await pg.click('#new-pm-manage'); await pg.wait_for_timeout(700)
    assert await vis('s-p2p-pay'); t=await pg.inner_text('#pay-list'); assert 'بنكك' in t and 'برافو' in t and '0912345678' in t, t
    assert 'محمد أحمد علي' in await pg.inner_text('#pay-holder'); step('حساباتي: بنكك وبرافو والاسم الموثّق')
    await both('pm-accounts')
    await pg.click('#pay-list .pm-row[data-pm=bravo] .pm-del'); await pg.wait_for_timeout(300); await pg.click('#ask-yes'); await pg.wait_for_timeout(900)
    assert st['saved']==[] and await pg.locator('#pay-list .pm-row[data-pm=bravo] .pm-add').count()==1; step('حذف حساب برافو')
    assert 'bk_sent' not in st and await pg.locator('#pay-list .pm-row[data-pm=bankak] .pm-del').count()==0; step('خادم قديم: بنكك يتغيّر بالتوثيق فقط (بلا حذف من حساباتي)')

    # 5ب) خادم kyc_v2: التوثيق بلا بنكك، وبنكك يُدار في حساباتي زي برافو
    st['v2']=True
    for _ in range(3):
      if await vis('s-p2p'): break
      await pg.click('.screen.active [data-back]'); await pg.wait_for_timeout(300)
    await pg.click('#p2p-new-btn'); await pg.wait_for_timeout(700)
    await pg.click('#new-pm-manage'); await pg.wait_for_timeout(700)
    await pg.click('#pay-list .pm-row[data-pm=bankak] button:has-text("تعديل")'); await pg.wait_for_timeout(400)
    assert await pg.locator('#pm-sheet').evaluate("e=>e.classList.contains('show')") and await pg.input_value('#pm-sh-acct')=='' and '5566' in await pg.get_attribute('#pm-sh-acct','placeholder'); step('kyc_v2: تعديل بنكك من حساباتي (الرقم القديم تلميح فقط)')
    await no_overflow('نافذة حساب بنكك')
    await pg.fill('#pm-sh-acct','12345678'); await pg.click('#pm-sh-go'); await pg.wait_for_timeout(900)
    assert st['bk_sent']=='12345678' and '5678' in await pg.inner_text('#pay-list .pm-row[data-pm=bankak]'); step('kyc_v2: حفظ رقم بنكك الجديد بلا مراجعة توثيق')
    await pg.click('#pay-list .pm-row[data-pm=bankak] .pm-del'); await pg.wait_for_timeout(300); await pg.click('#ask-yes'); await pg.wait_for_timeout(900)
    assert st['bk_sent']=='' and await pg.locator('#pay-list .pm-row[data-pm=bankak] .pm-add').count()==1; step('kyc_v2: حذف بنكك (من لا يملك بنكك يقدر يبيع ببرافو)')
    await pg.click('#pay-list .pm-row[data-pm=bankak] .pm-add'); await pg.wait_for_timeout(400)
    await pg.fill('#pm-sh-acct','99887766'); await pg.click('#pm-sh-go'); await pg.wait_for_timeout(900)
    assert st['bk_sent']=='99887766'; step('kyc_v2: إضافة بنكك من جديد')

    # 6) الأدمن: تفعيل فوري
    for _ in range(4):
      if await vis('s-p2p'): break
      await pg.click('.screen.active [data-back]'); await pg.wait_for_timeout(300)
    await pg.click('#p2p-admin-btn'); await pg.wait_for_timeout(1000)
    assert 'مفعّل 2 من 6' in await pg.inner_text('#adm-pm-n'); step('الأدمن: 2 من 6 طرق مفعّلة')
    await pg.click('#adm-pm-list .switch[data-pm=fawry]'); await pg.wait_for_timeout(800)
    assert st['adm_on']==['bankak','bravo','fawry'] and await pg.get_attribute('#adm-pm-list .switch[data-pm=fawry]','aria-checked')=='true'; step('الأدمن يفعّل فوري')
    await pg.locator('#adm-pm').scroll_into_view_if_needed()
    if SHOTS:
      for w in (360,412):
        await pg.set_viewport_size({'width':w,'height':800}); await pg.wait_for_timeout(300); await pg.locator('#adm-pm').screenshot(path=f'{SHOTS}/pm-admin-{w}.png')
      await pg.set_viewport_size({'width':360,'height':780})
    await pg.click('#adm-pm-list .switch[data-pm=bravo]'); await pg.wait_for_timeout(300)
    assert 'قفل برافو' in await pg.inner_text('#ask-text'); await pg.click('#ask-no'); await pg.wait_for_timeout(300)
    assert st['adm_on']==['bankak','bravo','fawry']; step('القفل يطلب تأكيد')

    # 7) الوضع الداكن
    await pg.emulate_media(color_scheme='dark'); await pg.evaluate("document.documentElement.dataset.theme='dark'")
    await pg.click('#s-p2p-admin [data-back]'); await pg.wait_for_timeout(900)
    await shot('pm-market-dark-360', False)
    assert not errs, errs; step('لا أخطاء JavaScript')
    await b.close()
asyncio.run(main())
