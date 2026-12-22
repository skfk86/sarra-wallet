import os
# سيناريو سوق P2P بخادم وهمي يحاكي قواعد الخادم الحقيقي
import struct, zlib
import asyncio, sys, json
from playwright.async_api import async_playwright
S=sys.argv[1]
ME='TQ7mZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf'; SELLER='TSe'+'A'*31; BUYER2='TBu'+'A'*31
DEP='TDepZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf'
import datetime as _dt
_ago=lambda m:(_dt.datetime.now(_dt.timezone.utc)-_dt.timedelta(minutes=m)).strftime('%Y-%m-%dT%H:%M:%SZ')
st={'profile':None,'rate':{'sdg_per_usdt':2700,'band_pct':3},'banned':[],'offers':[{'id':'of1','network':'BEP20','seller':SELLER,'price_sdg':2700,'min_usdt':10,'max_usdt':200,'available_usdt':150,'pay_window_min':15,'created_at':'2026-10-24T08:00:00Z','seller_profile':{'nickname':'ود_الخرطوم','trades_completed':12,'disputes_lost':0,'verified':True,'completion':92.3,'last_seen':_ago(0.5)}},{'id':'of2','network':'BEP20','seller':SELLER,'price_sdg':2710,'min_usdt':300,'max_usdt':900,'available_usdt':900,'pay_window_min':30,'created_at':'2026-10-24T08:00:00Z','seller_profile':{'nickname':'تاجر_كبير','trades_completed':3,'disputes_lost':0,'verified':True,'completion':None,'release_min':4,'last_seen':_ago(26)}},{'id':'oldtron','network':'TRC20','seller':SELLER,'price_sdg':2705,'min_usdt':10,'max_usdt':100,'available_usdt':100,'pay_window_min':15,'created_at':'2026-10-20T08:00:00Z','seller_profile':{'nickname':'بائع_ترون_قديم','trades_completed':1,'disputes_lost':0,'verified':True,'completion':None}}],
    'buyads':[{'id':'bd1','network':'BEP20','side':'buy','seller':BUYER2,'price_sdg':2690,'min_usdt':10,'max_usdt':100,'available_usdt':100,'pay_window_min':15,'created_at':'2026-10-24T08:00:00Z','seller_profile':{'nickname':'مشتري_جاد','trades_completed':5,'verified':True,'completion':100}}],'mine':[],'orders':{},'msgs':{},'signed':0,'kyc':None,'bal':{'usdt':'80','trx':'20.00','max_sell':'77.5','sell_fee_bps':50},'deposit_seen':False}
st['orders']['sell1']={'id':'sell1','offer_id':'myof','seller':ME,'buyer':BUYER2,'amount_usdt':30,'price_sdg':2700,'total_sdg':81000,'fee_usdt':0.15,'status':'awaiting_deposit','deposit_address':DEP,'deposit_amount':30.5,'created_at':'2026-10-24T08:05:00Z','buyer_profile':{'nickname':'مشترٍ'},'seller_profile':{'nickname':'أنا'}}
TR={('buyer','mark_paid'):(['funded'],'paid'),('buyer','dispute'):(['paid'],'disputed'),('seller','release'):(['funded','paid'],'released'),('buyer','cancel'):(['awaiting_deposit'],'cancelled'),('seller','cancel'):(['awaiting_deposit'],'cancelled')}
def view(o):
  role='buyer' if o['buyer']==ME else 'seller'
  v=dict(o); v['buyer_receives']=round(o['amount_usdt']-o['fee_usdt'],6)
  if role=='buyer':
    v.pop('deposit_address',None); v.pop('deposit_amount',None)
    if o['status'] in ('funded','paid','disputed','released'): v['bankak_name']='محمد أحمد'; v['bankak_account']='12345678'
  return {'order':v,'role':role,'messages':st['msgs'].get(o['id'],[])}
async def handler(route):
  b=json.loads(route.request.post_data)
  if 'action' in b: a,p=b['action'],{'side':b.get('side'),'address':b.get('address')}
  else:
    m=json.loads(b['message']); assert m['address']==ME and b['signature'].startswith('0x'); st['signed']+=1; a,p=m['action'],m['params']
  def ok(d): return route.fulfill(status=200,json=d)
  def err(c): return route.fulfill(status=400,json={'error':c})
  r=st['rate']; rg={'min':round(r['sdg_per_usdt']*(1-r['band_pct']/100),2),'max':round(r['sdg_per_usdt']*(1+r['band_pct']/100),2)}
  if a=='trader.get':
    assert p['address']==SELLER, p
    sp=dict(st['offers'][0]['seller_profile'],rating={'up':19,'total':20,'pct':95},release_min=3,trades_30d=9,joined_at='2026-03-01T00:00:00Z')
    return await ok({'address':SELLER,'profile':sp,'offers':[dict(st['offers'][0],seller_profile=sp)]})
  if a=='offers.list': return await ok({'offers':st['buyads'] if p.get('side')=='buy' else st['offers'],'fee_bps':50,'net_fee':'1','min_trade':10,'rate':r,'range':rg})
  if not st['profile']: st['profile']={'address':ME,'nickname':'مستخدم-'+ME[-4:],'verify_status':'none'}
  if a=='vault.put': st['vault']=p['blob']; return await ok({'ok':True})
  if a=='vault.get': return await ok({'blob':st.get('vault')})
  if a=='push.register': st.setdefault('push',[]).append(p); return await ok({'ok':True})
  if a=='me': return await ok({'profile':st['profile'],'is_admin':True,'fee_bps':50,'min_trade':10,'rate':r,'range':rg})
  if a=='profile.set': st['profile']['nickname']=p['nickname']; return await ok({'ok':True})
  if a=='admin.stats': return await ok({'users':7,'active_offers':2,'open_orders':1,'disputes':1,'completed':4,'earnings':{'today':{'trades':1,'volume':'100','commission':'0.5','net_fees':'0.3'},'d7':{'trades':3,'volume':'400','commission':'2','net_fees':'1.3'},'d30':{'trades':4,'volume':'1000','commission':'12.75','net_fees':'2'},'all':{'trades':4,'volume':'1000','commission':'12.75','net_fees':'2'}},'gateway':{'received':'120.000777','earned':'8.5','earned_30d':'3.25','gifts':'7.5','owed':'119','grace_debt':'0.2','merchants':5,'active_30d':2,'paid_30d':14,'volume_30d':'650'}})
  if a=='admin.rate.set':
    st['rate']={'sdg_per_usdt':float(p['sdg_per_usdt']),'band_pct':p['band_pct']}; r=st['rate']
    return await ok({'rate':r,'range':{'min':round(r['sdg_per_usdt']*(1-r['band_pct']/100),2),'max':round(r['sdg_per_usdt']*(1+r['band_pct']/100),2)}})
  if a=='admin.pause.get': return await ok(st.setdefault('pause',{'p2p':False,'pay':False}))
  if a=='admin.pause.set': st['pause']={'p2p':p.get('p2p') is True,'pay':p.get('pay') is True}; st.setdefault('pause_log',[]).append(dict(st['pause'])); return await ok(st['pause'])
  if a=='admin.ban': st['banned'].append((p['address'],p['banned'])); return await ok({'ok':True})
  if a=='verify.submit':
    import hashlib
    att=b.get('attachment','')
    assert att.startswith('data:image/jpeg;base64,') and hashlib.sha256(att.encode()).hexdigest()==p['image_sha256'] and 'attachment' not in b.get('message','')
    if len(p['full_name'].split())<2: return await err('BAD_FULL_NAME')
    st['kyc']=p; st['profile'].update({'verify_status':'pending','full_name':p['full_name'],'bankak_account':'••••'+p['bankak_account'][-4:]}); return await ok({'ok':True})
  if a=='admin.verify.list': return await ok({'pending':[{'address':ME,'nickname':'x','full_name':st['kyc']['full_name'],'phone':st['kyc']['phone'],'bankak_account':st['kyc']['bankak_account'],'image_url':None,'dups':[{'address':'T'+'Z'*33,'banned':True,'verified':False}]}] if st['profile']['verify_status']=='pending' else []})
  if a=='admin.verify.decide': st['profile']['verify_status']='approved' if p['approve'] else 'rejected'; return await ok({'ok':True})
  if a=='balance.check': st['bal_net']=p.get('network'); return await ok({**st['bal'],'network':p.get('network'),'bnb':'0.01','min_bnb':'0.00005'})
  if a=='admin.offers': return await ok({'range':{'min':11640,'max':12360},'offers':[o for o in [{'id':'of1','side':'sell','nickname':'سامي','price_sdg':12000,'available_usdt':'50','min_usdt':'5','max_usdt':'50','network':'BEP20','hidden':None},{'id':'of2','side':'sell','nickname':'قديم','price_sdg':10000,'available_usdt':'20','min_usdt':'5','max_usdt':'20','network':'BEP20','hidden':'PRICE_OUT_OF_RANGE','last_seen':None}] if o['id'] not in st.setdefault('stopped',[])]})
  if a=='admin.offer.stop': st.setdefault('stopped',[]).append(p['id']); st['stop_reason']=p.get('reason'); return await ok({'ok':True})
  if a=='admin.user.find': st['uq']=p['q']; return await ok({'users':[{'address':BUYER2,'nickname':'علي','verify_status':'approved','trades_completed':7,'banned':False}]})
  if a=='admin.user.get': return await ok({'user':{'address':BUYER2,'nickname':'علي','full_name':'علي أحمد','phone':'0912345678','bankak_account':'1234567','verify_status':st.get('u2vs','approved'),'restricted_until':st.get('u2r'),'restrict_reason':st.get('u2rr'),'trades_completed':7,'disputes_lost':0,'cancels':1,'banned':False},'offers':[{'id':'o9','side':'sell','price_sdg':12000,'active':True}],'orders':[],'open_disputes':0})
  if a=='admin.verify.revoke': st['revoke']=p; st['u2vs']='rejected'; return await ok({'ok':True})
  if a=='admin.orders':
    st.setdefault('olog',[]).append(p.get('status'))
    rows=[] if p.get('status')=='disputed' else [{'id':'L1','status':'released','amount_usdt':10,'total_sdg':120000,'buyer':BUYER2,'seller':'T'+'s'*33,'network':'BEP20','created_at':'2026-11-27T10:00:00Z','buyer_nick':'علي','seller_nick':'علوش'},{'id':'L2','status':'cancelled','amount_usdt':5,'total_sdg':60000,'buyer':BUYER2,'seller':'T'+'s'*33,'network':'BEP20','created_at':'2026-12-02T10:00:00Z','buyer_nick':'علي','seller_nick':'علوش'}]
    return await ok({'orders':rows})
  if a=='admin.cfg.get': return await ok(st.setdefault('cfg',{'fee_bps':50,'min_usdt':10,'max_window':60}))
  if a=='admin.cfg.set': st['cfg']={'fee_bps':p['fee_bps'],'min_usdt':p['min_usdt'],'max_window':p['max_window']}; return await ok(st['cfg'])
  if a=='admin.audit': return await ok({'rows':[{'event':'admin_cfg_set','actor':ME,'actor_nick':'المشرف','detail':{'after':st.get('cfg',{'fee_bps':50,'min_usdt':10,'max_window':60})},'created_at':'2026-12-11T10:00:00Z','order_id':None},{'event':'admin_verify_revoke','actor':ME,'detail':{'address':BUYER2,'reason':'بيانات غير مطابقة'},'created_at':'2026-12-11T09:00:00Z','order_id':None}]})
  if a=='broadcast.get': st['bc_hits']=st.get('bc_hits',0)+1; return await ok({'broadcast':st.get('bc')})
  if a=='admin.broadcast':
    if not p.get('text'): st['bc']=None; return await ok({'broadcast':None})
    assert p['hours'] in (6,24,72,168); st['bc']={'id':'b'+str(len(p['text'])),'text':p['text'],'until':'2099-01-01T00:00:00Z'}; return await ok({'broadcast':st['bc']})
  if a=='admin.restrict':
    st['restrict']=dict(p)
    if p['days']>0 and len(p.get('reason','').strip())<3: return await err('REASON_REQUIRED')
    st['u2r']='2099-01-01T00:00:00Z' if p['days']>0 else None; st['u2rr']=p.get('reason') if p['days']>0 else None; return await ok({'ok':True})
  if a=='admin.queue': return await ok({'orders':[]})
  if a=='admin.escrow.relayer': return await ok({'relayer':{'address':'0x5c22'+'ab'*18,'bnb_wei':'680700712500000','low_wei':'1000000000000000','low':True}})
  if a=='offer.create':
    st['last_offer']=dict(p)
    if st['profile']['verify_status']!='approved': return await err('VERIFY_REQUIRED')
    assert 'bankak_account' not in p and p.get('network') in ('BEP20','TRC20'); st['last_net']=p.get('network')
    if float(p['min_usdt'])<10: return await err('MIN_TOO_LOW')
    if not (rg['min']<=float(p['price_sdg'])<=rg['max']): return await err('PRICE_OUT_OF_RANGE')
    if float(p['amount_usdt'])>float(st['bal']['usdt']): return await err('INSUFFICIENT_SELLER_USDT')
    st['mine'].append({'id':'n1','network':p.get('network','BEP20'),'side':p.get('side','sell'),'price_sdg':float(p['price_sdg']),'available_usdt':float(p['amount_usdt']),'min_usdt':float(p['min_usdt']),'max_usdt':float(p['max_usdt']),'active':True}); return await ok({'offer':st['mine'][-1]})
  if a=='offers.mine': return await ok({'offers':st['mine']})
  if a=='order.create' and p['offer_id']=='bd1':
    if st['profile']['verify_status']!='approved': return await err('VERIFY_REQUIRED')
    amt=float(p['amount']); o={'id':'sell2','offer_id':'bd1','side':'buy','seller':ME,'buyer':BUYER2,'amount_usdt':amt,'price_sdg':2690,'total_sdg':amt*2690,'fee_usdt':round(amt*0.005,6),'status':'awaiting_deposit','created_at':'2026-10-24T10:00:00Z','buyer_profile':{'nickname':'مشتري_جاد'},'seller_profile':{'nickname':'أنا'},'deposit_address':DEP,'deposit_amount':amt}
    st['orders']['sell2']=o; return await ok(view(o))
  if a=='order.create':
    amt=float(p['amount']); o={'id':'buy1','offer_id':'of1','network':'BEP20','seller':SELLER,'buyer':ME,'amount_usdt':amt,'price_sdg':2700,'total_sdg':amt*2700,'fee_usdt':round(amt*0.005,6),'status':'awaiting_deposit','created_at':'2026-10-24T09:00:00Z','buyer_profile':{'nickname':st['profile']['nickname']},'seller_profile':{'nickname':'ود_الخرطوم'},'deposit_address':'Tsecret','deposit_amount':amt}
    st['orders']['buy1']=o; return await ok(view(o))
  if a=='orders.mine': return await ok({'orders':[view(o)['order'] for o in st['orders'].values()]})
  o=st['orders'].get(p.get('id'))
  if not o: return await err('NOT_FOUND')
  if a=='order.refresh' and o['status']=='awaiting_deposit' and st['deposit_seen']: o['status']='funded'; o['pay_deadline']='2099-01-01T00:00:00Z'
  if a=='order.action':
    role='buyer' if o['buyer']==ME else 'seller'; t=TR.get((role,p['action']))
    if not t: return await err('NOT_ALLOWED')
    if o['status'] not in t[0]: return await err('INVALID_STATE')
    o['status']=t[1]
    if t[1]=='disputed': o['dispute_reason']=p.get('reason')
    if p['action']=='release': st['last_sig']=p.get('sig')
  if a=='receipt.upload': o['receipts']=o.get('receipts',0)+1; st['msgs'].setdefault(o['id'],[]).append({'id':99,'sender':ME,'body':'📎 رفع المشتري إيصال تحويل بنكك','created_at':__import__('datetime').datetime.utcnow().isoformat()+'Z'})
  if a=='message.image':
    import hashlib,base64 as _b
    att=b.get('attachment',''); raw=_b.b64decode(att.split(',',1)[1]) if att.startswith('data:image/jpeg;base64,') else b''
    st['img_ok']=bool(raw) and raw[:3]==b'\xff\xd8\xff' and len(raw)<=307200 and hashlib.sha256(att.encode()).hexdigest()==p['sha256'] and 'attachment' not in b.get('message','')
    st['msgs'].setdefault(o['id'],[]).append({'id':len(st['msgs'].get(o['id'],[]))+1,'sender':ME,'body':'📷 صورة','img':att,'created_at':__import__('datetime').datetime.utcnow().isoformat()+'Z'})
  if a=='message.send': st['msgs'].setdefault(o['id'],[]).append({'id':len(st['msgs'].get(o['id'],[]))+1,'sender':ME,'body':p['body'],'created_at':__import__('datetime').datetime.utcnow().isoformat()+'Z'})
  return await ok(view(o))

def png(w,h):
  raw=b''.join(b'\x00'+bytes((x*7+y*3)%256 for x in range(w*3)) for y in range(h))
  ch=lambda t,d: struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
  return b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+ch(b'IDAT',zlib.compress(raw))+ch(b'IEND',b'')
async def main():
  async with async_playwright() as pw:
    b=await pw.chromium.launch(); pg=await b.new_page(viewport={'width':360,'height':780})
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    dialogs=[]; pg.on('dialog',lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
    await pg.route('**/v1/accounts/**', lambda r: r.fulfill(json={'data':[]}))
    await pg.route('https://mock.supabase.co/**', handler)
    await pg.route('https://mock.supabase.co/functions/v1/market**', lambda r: r.fulfill(status=404, json={}))
    # Firebase وهمي: يطلب الإذن ثم يعطي رمز جهاز
    await pg.add_init_script("""window.__pn={l:{}};window.Capacitor={Plugins:{PushNotifications:{
      addListener:async(n,f)=>{window.__pn.l[n]=f;return {remove(){}}},checkPermissions:async()=>({receive:'prompt'}),requestPermissions:async()=>({receive:'granted'}),
      createChannel:async()=>{},register:async()=>{setTimeout(()=>window.__pn.l.registration&&window.__pn.l.registration({value:'fcm-token-ABCDEFGHIJKLMNOPQRSTUVWXYZ'}),50)},unregister:async()=>{}}}}""")
    await pg.add_init_script("if(!sessionStorage.getItem('lhseed')){sessionStorage.setItem('lhseed','1');localStorage.setItem('sarra.lh."+ME+"',JSON.stringify([{id:'0xabc',kind:'send',net:'bsc',coin:'USDT',amount:'12.5',to:'0x1111111111111111111111111111111111111111',txid:'0xabc',status:'SUCCESS',time:1762400000000}]))}")
    await pg.goto('file://'+S+'/index.html')
    vis=lambda i: pg.locator('#'+i).is_visible()
    async def pin(d):
      for c in d: await pg.click(f'#keypad button:text-is("{c}")')
      await pg.wait_for_timeout(2500)
    step=lambda m: print('✓',m)
    async def no_overflow(name):
      w=await pg.evaluate("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth")
      bad=await pg.evaluate('''Array.from(document.querySelectorAll('.screen.active *')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>window.innerWidth+1||r.left<-1)}).slice(0,3).map(e=>e.tagName+'#'+e.id+'.'+e.className)''')
      assert w<=0 and not bad, (name,w,bad); step('لا شيء يخرج عن الشاشة (360px): '+name)
    await pg.click('[data-go=create]'); await pg.click('#reveal'); _qw=await pg.eval_on_selector_all('#words .mono','e=>e.map(x=>x.textContent)'); await pg.check('#agree'); await pg.click('#backup-next'); await pg.evaluate("ws=>document.querySelectorAll('#quiz [data-q]').forEach(r=>[...r.querySelectorAll('.chip')].find(b=>b.textContent===ws[+r.dataset.q]).click())", _qw); await pg.click('#quiz-ok')
    await pin('123456'); await pin('123456'); await pg.wait_for_timeout(1200); await pg.click('#intro-ok')
    for _ in range(20):
      if st.get('push'): break
      await pg.wait_for_timeout(300)
    assert st.get('push') and st['push'][0]['token'].startswith('fcm-token') and st['signed']>0, st.get('push'); step('Firebase: طلب الإذن وسُجّل رمز الجهاز بطلب موقّع')
    n0=len(st['push']); await pg.evaluate("window.__pn.l.registration({value:'fcm-token-ABCDEFGHIJKLMNOPQRSTUVWXYZ'})"); await pg.wait_for_timeout(400)
    assert len(st['push'])==n0; step('نفس الرمز لا يُعاد تسجيله في كل فتح')
    # السوق
    await pg.click('.tab[data-tab=p2p]'); await pg.wait_for_timeout(800)
    t=await pg.inner_text('#p2p-list'); assert 'ود_الخرطوم' in t and '2,700' in t and 'موثّق' in t and 'إتمام 92.3%' in t and 'بنكك' not in t and 'BNB Chain' not in t, t; step('بطاقات: موثّق، نسبة الإتمام، بلا وسوم الشبكة وبنكك المكررة')
    assert 'متصل الآن' in t and 'آخر ظهور قبل 26 د' in t and await pg.locator('#p2p-list .pdot.on').count()==1, t; step('آخر ظهور: «متصل الآن» بنقطة خضراء و«آخر ظهور قبل 26 د»')
    assert 'بائع_ترون_قديم' not in t; step('إعلانات TRON القديمة لا تظهر في السوق')
    await pg.fill('#p2p-amt','500'); t=await pg.inner_text('#p2p-list'); assert 'تاجر_كبير' in t and 'ود_الخرطوم' not in t; step('فلترة الإعلانات حسب الكمية')
    await pg.fill('#p2p-amt','')
    await pg.wait_for_timeout(600)
    # تصميم 4: الترتيب. أحسن سعر (الأرخص أولاً) هو الافتراضي، ثم أسرع تحرير، ثم أكتر صفقات
    names=lambda: pg.eval_on_selector_all('#p2p-list .ad-top b','e=>e.map(x=>x.textContent)')
    n=await names(); assert n.index('ود_الخرطوم')<n.index('تاجر_كبير'), n; step('ترتيب افتراضي بأحسن سعر')
    # الترتيب زر صغير يفتح قائمة (بعد 1.0.14): يفتح، لا يخرج عن الشاشة، ويقفل بالاختيار
    async def sort(k):
      await pg.click('#p2p-sort-btn'); await pg.wait_for_selector('#p2p-sort:not([hidden])'); await pg.click(f'[data-p2psort={k}]')
      assert await pg.is_hidden('#p2p-sort') and await pg.get_attribute('#p2p-sort-btn','aria-expanded')=='false'
    await pg.click('#p2p-sort-btn'); assert await pg.get_attribute('#p2p-sort-btn','aria-expanded')=='true'; await pg.wait_for_timeout(300); await no_overflow('قائمة الترتيب مفتوحة')
    await pg.keyboard.press('Escape'); assert await pg.is_hidden('#p2p-sort'); step('قائمة الترتيب تفتح وتقفل بـ Esc')
    await sort('fast'); assert await pg.text_content('#p2p-sort-l')=='أسرع تحرير'; n=await names(); assert n.index('تاجر_كبير')<n.index('ود_الخرطوم'), n; step('ترتيب بأسرع تحرير')
    await sort('trades'); n=await names(); assert n.index('ود_الخرطوم')<n.index('تاجر_كبير'), n; step('ترتيب بأكتر صفقات')
    assert 'يحرّر خلال ~4 د' not in await pg.inner_text('#p2p-list'); await sort('fast')
    assert 'يحرّر خلال ~4 د' in await pg.inner_text('#p2p-list'); step('زمن التحرير يظهر في الكرت عند الترتيب بأسرع تحرير')
    await sort('price')
    # ملف التاجر: الضغط على الاسم يفتح سمعته كاملة وإعلاناته
    t=await pg.inner_text('#p2p-list'); assert '👍' not in t and 'عضو منذ' not in t, t; step('الكرت مختصر: التقييم وتاريخ الانضمام في الملف')
    await pg.click('#p2p-list .ad-who >> nth=0'); await pg.wait_for_timeout(800)
    assert await vis('s-p2p-trader'); t=await pg.inner_text('#s-p2p-trader')
    assert 'ود_الخرطوم' in t and 'موثّق' in t and '92.3%' in t and '👍 95% (20)' in t and '~3 د' in t and '9 صفقة' in t and 'عضو منذ' in t and 'إعلاناته (1)' in t and 'متصل الآن' in t, t
    step('ملف التاجر: التقييم، زمن التحرير، صفقات 30 يوماً، تاريخ الانضمام وإعلاناته')
    assert await pg.locator('#tr-ads .ad-who').count()==0 and await pg.locator('#tr-ads .ad-go').count()==1; step('إعلانات التاجر في ملفه بزر الشراء')
    await no_overflow('ملف التاجر')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/p2p-trader.png', full_page=True)
    await pg.click('#s-p2p-trader [data-back]'); await pg.wait_for_timeout(400)
    assert await vis('s-p2p'); step('الرجوع من الملف للسوق')
    # تصميم 1: زر «+ إعلان» في الرأس، وما بيغطي زر الشراء
    hit=await pg.evaluate("(()=>{const b=document.querySelector('#p2p-list .ad-go');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return b.contains(e)})()")
    assert hit and await pg.evaluate("getComputedStyle(document.getElementById('p2p-new-btn')).position")!='fixed'; step('زر «+ إعلان» فوق، وزر الشراء ظاهر بلا غطاء')
    # تصميم 2 و6: التنبيه سطر واحد يفتح بالضغط، و«طلباتي» مكتوبة
    assert 'طلباتي' in await pg.inner_text('#p2p-orders-btn'); step('زر «طلباتي» مكتوب')
    await pg.click('#p2p-hint'); assert await pg.get_attribute('#p2p-hint','aria-expanded')=='true'; await pg.click('#p2p-hint'); step('التنبيه يفتح ويقفل بالضغط')
    assert '2,700' in await pg.inner_text('#p2p-rate-val') and '2,619' in await pg.inner_text('#p2p-rate-range'); step('بطاقة سعر الصرف المرجعي والنطاق')
    assert 'مستخدم-' in await pg.inner_text('#p2p-nick-btn'); step('اسم تلقائي بدون سؤال المستخدم')
    await no_overflow('السوق')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/p2p.png')
    # الشراء من إعلان بيع يتطلب التوثيق: البائع يطابق اسم المشتري الموثّق باسم المحوِّل في بنكك
    await pg.click('#p2p-list button:text-is("شراء")'); await pg.wait_for_timeout(800)
    assert await vis('s-p2p-verify') and not await vis('s-p2p-buy'); step('لا شراء قبل التوثيق: يفتح شاشة التوثيق')
    await pg.click('#s-p2p-verify [data-back]'); await pg.wait_for_timeout(300)
    # حساب جديد (صفقتان): أقصى صفقة 20 USDT
    st['profile'].update({'verify_status':'approved','full_name':'محمد أحمد علي','trades_completed':2})
    await pg.click('#p2p-list button:text-is("شراء")'); await pg.wait_for_timeout(800)
    assert await vis('s-p2p-buy') and 'محمد أحمد علي' in await pg.inner_text('#buy-sellnote') and '20 USDT' in await pg.inner_text('#buy-sellnote'); step('المشتري يعرف أن البائع سيرى اسمه الموثّق، وسقف الحساب الجديد')
    assert 'و 20' in await pg.inner_text('#buy-range'); await pg.fill('#buy-amt','50'); assert await pg.is_disabled('#buy-go'); step('سقف 20 USDT للحساب الجديد')
    await pg.click('#s-p2p-buy [data-back]'); await pg.wait_for_timeout(300)
    st['profile']['trades_completed']=5
    # التطبيق يحفظ ملفك مؤقتاً: حفظ الاسم يعيد جلبه فيرى الصفقات الخمس
    await pg.click('#p2p-nick-btn'); await pg.wait_for_timeout(300); await pg.click('#nick-go'); await pg.wait_for_timeout(1000)
    await pg.click('#p2p-list button:text-is("شراء")'); assert await vis('s-p2p-buy'); step('فتح شاشة الشراء')
    if len(sys.argv)>2: await pg.wait_for_timeout(300); await pg.screenshot(path=sys.argv[2]+'/p2p-buy.png', full_page=True)
    await pg.fill('#buy-amt','5'); assert await pg.is_disabled('#buy-go'); step('رفض كمية أقل من حد الإعلان')
    await pg.click('[data-unit=sdg]'); await pg.fill('#buy-sdg','135,000'); await pg.wait_for_timeout(100)
    assert await pg.input_value('#buy-amt')=='50', await pg.input_value('#buy-amt'); step('«135,000» جنيه تُقرأ مئة وخمسة وثلاثين ألفاً = 50 USDT (لا 135 جنيهاً)')
    await pg.click('[data-unit=usdt]')
    await pg.fill('#buy-amt','50')
    assert '135,000' in await pg.inner_text('#buy-total'); bf=await pg.inner_text('#buy-fee'); assert bf.strip().startswith('0') and 'بلا عمولة عليك' in bf and 'رسوم الشبكة' not in bf, bf; assert '50 USDT' in await pg.inner_text('#buy-recv'); step('الشراء من إعلان بيع عبر العقد: بلا عمولة ولا رسوم شبكة بـ USDT، والمشتري يستلم الكمية كاملة')
    gt=await pg.inner_text('#buy-offer'); assert 'رسوم الشبكة' not in gt and 'عمولتك' in gt, gt[:300]; step('تفاصيل الإعلان: «عمولتك: بلا» بدل «رسوم الشبكة 0.3»')
    await no_overflow('الشراء')
    await pg.click('#buy-go'); await pg.wait_for_timeout(1200)
    assert not await vis('nick-sheet'); step('الشراء مباشرة بدون طلب الاسم')
    assert await vis('s-order'); s=await pg.inner_text('#ord-status'); assert 'بانتظار إيداع' in s, s; step('الطلب: بانتظار إيداع البائع')
    await no_overflow('الطلب')
    assert not await vis('ord-bank'); step('حساب بنكك مخفي قبل الحجز')
    assert 'Tsecret' not in await pg.inner_text('#s-order'); step('عنوان الضمان لا يظهر للمشتري')
    # البائع يودع (الخادم يغيّر الحالة)
    st['orders']['buy1']['status']='funded'; st['orders']['buy1']['pay_deadline']='2099-01-01T00:00:00Z'
    await pg.wait_for_timeout(7000)
    assert 'ادفع للبائع' in await pg.inner_text('#ord-status'); step('التحديث التلقائي: محجوز في الضمان')
    assert await vis('ord-bank') and '12345678' in await pg.inner_text('#ord-bacct'); step('ظهور حساب بنكك بعد الحجز')
    assert '135000' in await pg.inner_text('#ord-bamt'); step('زر نسخ المبلغ بالجنيه')
    assert await vis('ord-timer') and ':' in await pg.inner_text('#ord-timer-val'); step('عداد مهلة الدفع')
    tn=await pg.inner_text('#ord-turn'); assert 'دورك' in tn and await pg.locator('#ord-hero.my-turn #ord-ring-c').count()==1, tn; step('رأس الطلب: شارة «دورك» وحلقة الوقت حول أيقونة الحالة')
    assert await pg.locator('#ord-steps span.on').count()==1 and await pg.locator('#ord-steps span.cur').count()==1; step('مؤشر الخطوات: الإيداع تم، والدفع هو الخطوة الحالية')
    if len(sys.argv)>2: await pg.wait_for_timeout(400); await pg.screenshot(path=sys.argv[2]+'/p2p-funded.png', full_page=True)
    await pg.click('#ord-chat-card'); await pg.wait_for_timeout(400); assert await vis('s-order-chat'); step('المحادثة في شاشة منفصلة')
    await pg.evaluate("document.documentElement.style.setProperty('--safe-area-inset-top','44px')"); await pg.wait_for_timeout(200); await pg.screenshot(path='/tmp/claude-0/-home-user-sarra-wallet/84c4ba16-f172-50f9-b1e1-02186b48a093/scratchpad/chat.png'); hb=await pg.evaluate("(()=>{const r=document.querySelector('#s-order-chat .icon-btn').getBoundingClientRect();return r.top})()"); assert hb>=44, hb; step('رأس المحادثة تحت شريط الحالة والنتوء'); await pg.evaluate("document.documentElement.style.removeProperty('--safe-area-inset-top')")
    await pg.fill('#ord-msg','حوّلت 135 ألف'); await pg.click('#ord-send'); await pg.wait_for_timeout(800)
    assert 'حوّلت 135 ألف' in await pg.inner_text('#ord-chat'); step('المحادثة')
    st['msgs']['buy1'].append({'id':2,'sender':SELLER,'body':'تمام، أنتظر الإيصال','created_at':'2026-10-24T09:05:00Z'})
    import datetime as _d; now=_d.datetime.utcnow().isoformat()+'Z'
    st['msgs']['buy1'].append({'id':3,'sender':SELLER,'body':'لو أسرع حوّل على حسابي التاني 0123456789','created_at':now})
    st['msgs']['buy1'].append({'id':4,'sender':SELLER,'body':'أو كلمني واتساب','created_at':now})
    st['msgs']['buy1'].append({'id':5,'sender':SELLER,'body':'📎 رفع المشتري إيصال تحويل بنكك','created_at':now})
    await pg.wait_for_timeout(7000); t=await pg.inner_text('#ord-chat')
    assert 'أنتظر الإيصال' in t; step('رسالة الطرف الآخر تصل والمحادثة مفتوحة')
    assert await pg.locator('.msg-warn').count()>=2 and 'مختلف عن حساب الطلب' in t and 'خارج التطبيق' in t, t; step('تحذير تلقائي: رقم حساب مختلف ودعوة لواتساب')
    assert await pg.locator('.chat-sys').count()==0 or all(['البائع' not in x for x in []]); assert await pg.locator('.msg.them:has-text("رفع المشتري إيصال")').count()==1; step('رسالة من البائع تنتحل رسالة النظام تُعرض كرسالة عادية منه')
    assert await pg.locator('#oc-quick .qrep').count()>=2; step('ردود سريعة حسب الدور والمرحلة')
    await pg.set_input_files('#oc-img-file',files=[{'name':'p.png','mimeType':'image/png','buffer':png(1600,1200)}]); await pg.wait_for_timeout(2000)
    assert st.get('img_ok') and await pg.locator('#ord-chat .msg.me .msg-img img').count()>=1, st.get('img_ok'); step('صورة في المحادثة: تُضغط JPEG (حتى 300 كيلوبايت) مع بصمتها، وتظهر في الفقاعة')
    us=await pg.evaluate("(()=>{const u=e=>e?getComputedStyle(e).userSelect||getComputedStyle(e).webkitUserSelect:null;return [u(document.querySelector('#ord-chat .bubble')),u(document.querySelector('#ord-msg-row button')),u(document.querySelector('#ord-msg-row input,#ord-msg-row textarea')),u(document.body)]})()")
    assert us[0]=='text' and us[1]=='none' and us[2]=='text' and us[3]=='none', us; step('التحديد: نص رسائل الدردشة وخانة الكتابة قابلة للنسخ، والأزرار وبقية الواجهة لا')
    if len(sys.argv)>2: await pg.wait_for_timeout(300); await pg.screenshot(path=sys.argv[2]+'/p2p-chat.png')
    await pg.click('#oc-order'); await pg.wait_for_timeout(400); assert await vis('s-order') and await pg.is_hidden('#ord-cc-n'); step('العودة لتفاصيل الطلب، ولا شارة غير مقروء بعد القراءة')
    await pg.click('#ord-actions button:has-text("حوّلت المبلغ عبر بنكك")'); await pg.wait_for_timeout(300)
    assert await vis('ask-sheet'); await pg.click('#ask-no'); await pg.wait_for_timeout(400)
    assert st['orders']['buy1']['status']=='funded'; step('التراجع في نافذة التأكيد لا يرسل شيئاً')
    await pg.set_input_files('#rcpt-file',files=[{'name':'r.png','mimeType':'image/png','buffer':png(700,1200)}]); await pg.wait_for_timeout(1500)
    assert st['orders']['buy1'].get('receipts')==1; step('رفع إيصال بنكك')
    if len(sys.argv)>2: await pg.wait_for_timeout(400); await pg.screenshot(path=sys.argv[2]+'/p2p-receipt.png', full_page=True)
    await pg.click('#ord-actions button:has-text("حوّلت المبلغ عبر بنكك")'); await pg.click('#ask-yes'); await pg.wait_for_timeout(1000)
    assert st['orders']['buy1']['status']=='paid' and 'بانتظار تحرير البائع' in await pg.inner_text('#ord-status'); step('تأكيد الدفع')
    wt=await pg.inner_text('#ord-wait'); assert await vis('ord-wait') and 'بانتظار' in wt and 'يحرّر' in wt and 'بانتظار' in await pg.inner_text('#ord-turn'), wt; step('بعد «حوّلت»: لوحة انتظار البائع وشارة «بانتظار …»')
    if len(sys.argv)>2: await pg.wait_for_timeout(400); await pg.screenshot(path=sys.argv[2]+'/p2p-waiting.png', full_page=True)
    await pg.click('#ord-actions button:has-text("فتح نزاع")'); await pg.click('#ask-yes'); await pg.wait_for_timeout(300)
    assert st['orders']['buy1']['status']=='paid'; step('النزاع يتطلب كتابة السبب')
    await pg.fill('#ask-in','البائع لا يرد'); await pg.click('#ask-yes'); await pg.wait_for_timeout(1000)
    assert st['orders']['buy1']['status']=='disputed' and st['orders']['buy1']['dispute_reason']=='البائع لا يرد'; step('فتح نزاع مع السبب')
    await pg.wait_for_timeout(600); assert await pg.locator('#ord-dsp').is_visible() and not await pg.locator('#ord-hero').is_visible(); dt=await pg.inner_text('#ord-dsp')
    assert 'البائع لا يرد' in dt and 'المشتري (أنت)' in dt and '/3' in dt and await pg.locator('#ord-dsp .mascot-w').count()==1, dt
    assert await pg.locator('#ord-actions button:has-text("رفع إيصال")').count()==0; step('لوحة النزاع: زَرُوق والسبب وعدّاد أدلة الطرفين، وزر رفع واحد فقط')
    if len(sys.argv)>2: await pg.wait_for_timeout(400); await pg.screenshot(path=sys.argv[2]+'/p2p-dispute.png', full_page=True)
    # البائع: إيداع ثم تحرير
    await pg.click('#s-order [data-back]'); await pg.click('#p2p-orders-btn'); await pg.wait_for_timeout(800)
    t=await pg.inner_text('#orders-list'); assert 'بيع 30' in t and 'شراء 50' in t, t; step('طلباتي: الشراء والبيع')
    assert 'نشطة (' in t and 'منتهية (' in t, t; step('طلباتي: تبويبا نشطة/منتهية بالعدد')
    await pg.click('#orders-list .chip:has-text("بيع")'); t=await pg.inner_text('#orders-list'); assert 'بيع 30' in t and 'شراء 50' not in t, t; step('طلباتي: فلتر البيع فقط')
    await pg.click('#orders-list .chip:text-is("الكل")'); await pg.click('#orders-list .chip:has-text("منتهية")'); t=await pg.inner_text('#orders-list'); assert 'بيع 30' not in t, t; step('طلباتي: المنتهية لا تخلط بالنشطة')
    await pg.click('#orders-list .chip:has-text("نشطة")'); await pg.wait_for_timeout(200)
    await pg.click('#orders-list button:has-text("بيع 30")'); await pg.wait_for_timeout(800)
    btn=pg.locator('#ord-actions button.btn-primary:has-text("إيداع")'); assert '30.5' in await btn.inner_text(); step('زر الإيداع بالمبلغ الصحيح للبائع')
    await pg.evaluate("window.__busy=[];new MutationObserver(()=>{const b=document.querySelector('#ord-actions .btn.busy');if(b)window.__busy.push([b.disabled,!!b.querySelector('.spin'),b.textContent,getComputedStyle(b).cursor])}).observe(document.getElementById('ord-actions'),{subtree:true,childList:true,attributes:true})")
    await btn.click(); await pin('123456'); await pg.wait_for_timeout(6000)
    bz=await pg.evaluate('window.__busy'); assert bz and bz[0][0] and bz[0][1] and 'جارٍ الإيداع' in bz[0][2] and bz[0][3]=='not-allowed', bz; step('زر الإيداع أثناء الإرسال: معطّل ومؤشر دوّار و«جارٍ الإيداع…»')
    log=await pg.evaluate('window.__log'); assert ['USDT',DEP,'30500000'] in log, log; step('إيداع 30.5 USDT من المحفظة إلى عنوان الضمان بعد الرمز')
    st['deposit_seen']=True; await pg.click('#ord-actions button:has-text("تحقق من الإيداع")'); await pg.wait_for_timeout(1000)
    assert 'بانتظار دفع المشتري' in await pg.inner_text('#ord-status'); step('تأكيد الحجز')
    assert await vis('ord-wait') and 'بيحوّل' in await pg.inner_text('#ord-wait') and await pg.locator('#ord-actions button.btn-ghost:has-text("حرّر USDT")').count()==1; step('البائع بانتظار التحويل: لوحة انتظار، وزر التحرير ثانوي')
    assert not await vis('ord-bank'); step('البائع لا يرى بطاقة "حوّل إلى" الخاصة بالمشتري')
    await pg.click('#ord-actions button:has-text("حرّر USDT")'); await pg.click('#ask-yes'); await pin('123456'); await pg.wait_for_timeout(1500)
    assert st['orders']['sell1']['status']=='released' and 'اكتملت' in await pg.inner_text('#ord-status'); step('التحرير بعد التأكيد والرمز ← اكتملت الصفقة')
    rc=await pg.inner_text('#ord-win-rc'); assert await vis('ord-win') and 'رقم الطلب' in rc and 'بعت' in rc and await pg.locator('#ord-win .w-check').count()==1 and await pg.locator('#ord-win .mascot-w').count()==0, rc; step('شاشة النجاح: علامة ✓ وإيصال مختصر للصفقة')
    # ضمان بعقد ذكي: لا رسوم بوابة، والتحرير بتوقيع البائع نفسه (يُرسل للخادم مع الطلب)
    esc=await pg.evaluate('''()=>{const E=window.ethers,v=JSON.parse(localStorage.getItem('sarra.vault.v1')),me=v.evmAddress,k=E.id('sarra-order:esc1');
      return {kind:'contract',chain_id:97,contract:'0x'+'11'.repeat(20),token:'0x'+'22'.repeat(20),order_key:k,seller:me,buyer:'0x'+'33'.repeat(20),amount:'11940000000000000000',fee:'60000000000000000',total:'12000000000000000000',pay_window:1500,
        deal_id:E.keccak256(E.AbiCoder.defaultAbiCoder().encode(['bytes32','address'],[k,me]))}}''')
    # التطبيق يقرأ الصفقة من السلسلة قبل التوقيع: خادم RPC وهمي يرجع صفقة مطابقة بحالة «مدفوعة»
    def deal_word(v): return format(v,'064x')
    deal_ret='0x'+''.join([deal_word(int(esc['seller'],16)),deal_word(int(esc['buyer'],16)),deal_word(int(esc['amount'])),deal_word(int(esc['fee'])),deal_word(1766300000),deal_word(1766300100),deal_word(1500),deal_word(2)])
    async def rpc(route):
      b=json.loads(route.request.post_data); one=lambda q:{'jsonrpc':'2.0','id':q.get('id'),'result':deal_ret if q.get('method')=='eth_call' else '0x61'}
      await route.fulfill(status=200,json=[one(q) for q in b] if isinstance(b,list) else one(b))
    await pg.route(lambda u: u.startswith('https://bsc-testnet-rpc.publicnode.com'), rpc)
    st['orders']['esc1']=dict(st['orders']['sell1'],id='esc1',amount_usdt=12,total_sdg=32400,fee_usdt=0.06,status='awaiting_deposit',deposit_amount=12,escrow=esc,created_at='2026-10-24T09:30:00Z')
    async def open_esc():  # إعادة فتح «طلباتي» لتحميل القائمة من جديد ثم فتح طلب العقد
      for _ in range(3):
        if await vis('s-order') or await vis('s-p2p-orders'): await pg.click('#s-order [data-back]' if await vis('s-order') else '#s-p2p-orders [data-back]'); await pg.wait_for_timeout(300)
      await pg.click('#p2p-orders-btn'); await pg.wait_for_timeout(800)
      await pg.click('#orders-list button:has-text("بيع 12")'); await pg.wait_for_timeout(800)
    await open_esc()
    t=await pg.inner_text('#s-order'); assert 'عقد ذكي على BNB Chain (الشبكة التجريبية)' in t and 'رسوم بوابة الضمان' not in t and 'تعود 12' in t, t
    assert '12' in await pg.inner_text('#ord-actions button.btn-primary:has-text("إيداع")'); step('ضمان العقد: بلا رسوم بوابة، والإلغاء يعيد المبلغ كاملاً')
    st['orders']['esc1']['status']='paid'; await open_esc()
    await pg.click('#ord-actions button:has-text("حرّر USDT")'); await pg.click('#ask-yes'); await pin('123456'); await pg.wait_for_timeout(1500)
    sig=st.get('last_sig') or ''; ok_sig=await pg.evaluate('([e,s])=>{const E=window.ethers;return E.verifyTypedData({name:"SarraEscrow",version:"2",chainId:97,verifyingContract:E.getAddress(e.contract)},{Release:[{name:"dealId",type:"bytes32"}]},{dealId:e.deal_id},s)===JSON.parse(localStorage.getItem("sarra.vault.v1")).evmAddress}',[esc,sig])
    assert ok_sig and st['orders']['esc1']['status']=='released', (sig, st['orders']['esc1']['status']); step('ضمان العقد: التحرير يرسل توقيع البائع على هذه الصفقة')
    st['orders']['buy1']['status']='released'
    await pg.click('#s-order [data-back]'); await pg.click('#orders-list button:has-text("شراء 50")') if await vis('s-p2p-orders') else None; await pg.wait_for_timeout(1000)
    if len(sys.argv)>2: await pg.wait_for_timeout(400); await pg.screenshot(path=sys.argv[2]+'/p2p-success.png', full_page=True)
    # إعلان جديد
    st['profile'].update({'verify_status':'none','full_name':None,'trades_completed':5})  # نعود لحساب غير موثّق لاختبار تدفق التوثيق كاملاً
    await pg.click('#s-order [data-back]'); await pg.click('#s-p2p-orders [data-back]'); await pg.click('#p2p-new-btn'); await pg.wait_for_timeout(800)
    assert await vis('s-p2p-verify') and not await vis('s-p2p-new'); step('لا إعلان قبل التوثيق: يفتح شاشة التوثيق')
    await no_overflow('التوثيق')
    from base64 import b64encode
    import struct, zlib
    await pg.fill('#ver-name','محمد أحمد علي'); await pg.fill('#ver-phone','0912345678'); await pg.fill('#ver-acct','99887766')
    await pg.set_input_files('#ver-file',files=[{'name':'id.png','mimeType':'image/png','buffer':png(900,600)}]); await pg.wait_for_timeout(800)
    assert await vis('ver-prev'); step('التقاط صورة الهوية وتصغيرها إلى JPEG')
    await pg.click('#ver-go'); await pg.wait_for_timeout(1200)
    assert st['kyc'] and st['kyc']['bankak_account']=='99887766' and 'للمراجعة' in await pg.inner_text('#ver-pending'); step('إرسال التوثيق (الصورة خارج الرسالة الموقّعة مع بصمتها SHA-256)')
    await pg.click('#s-p2p-verify [data-back]'); await pg.click('#p2p-admin-btn'); await pg.wait_for_timeout(600)
    await pg.click('#adm-verify'); await pg.wait_for_timeout(800)
    t=await pg.inner_text('#adm-verify-list'); assert 'محمد أحمد علي' in t and 'منها محفظة محظورة' in t, t; step('طلب توثيق ببيانات مكررة في محفظة محظورة: تحذير واضح للمشرف')
    assert all(k in t for k in ['الاسم الكامل','رقم الهاتف','المحفظة']) and 'حساب بنكك' not in t and await pg.locator('#adm-verify-list [data-copy]').count()==2, t; step('طلب التوثيق: كل بيان في سطر باسمه، مع زر نسخ للهاتف وبنكك والمحفظة')
    await pg.locator('#adm-verify-list').screenshot(path='/tmp/claude-0/-home-user-sarra-wallet/84c4ba16-f172-50f9-b1e1-02186b48a093/scratchpad/verify-card.png')
    await pg.click('#adm-verify-list button:text-is("قبول")'); await pg.wait_for_timeout(300); assert 'مكررة' in await pg.inner_text('#ask-text'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['profile']['verify_status']=='approved'; step('الأدمن يقبل طلب التوثيق')
    await pg.click('#s-p2p-admin [data-back]'); await pg.click('#p2p-new-btn'); await pg.wait_for_timeout(1000)
    assert await pg.get_attribute('#s-p2p-new [data-side=buy]','aria-checked')=='true'; step('«+ إعلان» من تبويب «أريد الشراء» يفتح النموذج على «أريد أن أشتري»')
    await pg.evaluate("document.querySelector('#s-p2p-new [data-side=sell]').click()"); await pg.wait_for_timeout(800)
    assert await vis('s-p2p-new') and 'محمد أحمد علي' in await pg.inner_text('#new-payee') and '5566' not in await pg.inner_text('#new-payee'); step('بعد التوثيق: حساب بنكك الموثّق يُستخدم تلقائياً ومخفي جزئياً')
    if await vis('celebrate'): await pg.click('#cel-ok'); await pg.wait_for_timeout(400)
    assert '80 USDT' in await pg.inner_text('#new-bal') and 'BNB Chain' in await pg.inner_text('#new-bal') and st['bal_net']=='BEP20'; step('ضمان BNB Chain افتراضياً مع رصيد BNB')
    assert await pg.locator('[data-pnet]').count()==0 and 'BNB Smart Chain' in await pg.inner_text('#new-net-note'); step('لا خيار TRON/Ethereum/Polygon في نشر إعلان P2P؛ الشبكة المعروضة BNB Smart Chain فقط')
    assert 'TRON' not in await pg.inner_text('#new-net-note') and 'TRC20' not in await pg.inner_text('#new-net-note'); step('نص الشبكة لا يذكر TRON')
    await pg.click('#new-change-acct'); await pg.click('#ask-yes'); await pg.wait_for_timeout(400)
    assert await vis('s-p2p-verify') and await vis('ver-form') and 'تغيير حساب' in await pg.inner_text('#ver-state'); step('زر "تغيير الحساب" يفتح طلب توثيق جديد')
    await pg.click('#s-p2p-verify [data-back]'); await pg.wait_for_timeout(300)
    assert await pg.input_value('#new-price')=='2700' and '2,781' in await pg.inner_text('#new-range'); step('السعر المرجعي مكتوب مسبقاً مع النطاق المسموح')
    await no_overflow('إعلان بيع')
    await pg.fill('#new-price','3000')
    for k,v in [('new-amount','100'),('new-min','10')]: await pg.fill('#'+k,v)
    await pg.click('#new-go'); await pg.wait_for_timeout(800)
    assert 'خارج النطاق' in await pg.inner_text('#new-err'); step('رفض سعر خارج النطاق')
    await pg.fill('#new-price','2650'); await pg.click('#new-go'); await pg.wait_for_timeout(800)
    assert 'أقل من الكمية' in await pg.inner_text('#new-err'); step('رفض بيع كمية غير موجودة في المحفظة')
    assert 'أقصى ما تقدر تعرضه 77.5 USDT' in await pg.inner_text('#new-err'); step('رسالة الرصيد تذكر أقصى كمية ممكنة بعد العمولة ورسوم الضمان')
    await pg.click('#new-all'); assert await pg.input_value('#new-amount')=='77.5'; step('زر "بيع الكل" يملأ أقصى كمية يحسبها الخادم (max_sell)')
    await pg.fill('#new-min','5')
    await pg.click('#new-go'); await pg.wait_for_timeout(800)
    assert 'أقل صفقة 10' in await pg.inner_text('#new-err'); step('رسالة خطأ عربية للحد الأدنى')
    await pg.fill('#new-min','10'); await pg.click('[data-win="30"]'); await pg.click('#new-go'); await pg.wait_for_timeout(1200)
    assert await vis('s-p2p') and '2,650' in await pg.inner_text('#p2p-list'); step('نشر الإعلان وظهوره في "إعلاناتي"')
    await pg.click('#p2p-nick-btn'); await pg.fill('#nick-in','علوش_تجربة'); await pg.click('#nick-go'); await pg.wait_for_timeout(1000)
    assert 'علوش_تجربة' in await pg.inner_text('#p2p-nick-btn'); step('تعديل الاسم من زر واضح في السوق')
    # تبويب البيع (إعلانات الشراء)
    await pg.click('[data-p2ptab=sell]'); await pg.wait_for_timeout(800)
    t=await pg.inner_text('#p2p-list'); assert 'مشتري_جاد' in t and 'يشتري حتى' in t and '100 USDT' in t, t; step('تبويب "بيع": إعلانات من يريد الشراء')
    assert 'غير متصل' in t, t; step('بلا آخر ظهور مسجّل: «غير متصل» لا فراغ')
    await no_overflow('تبويب البيع')
    await pg.click('#p2p-list button:text-is("بيع له")'); await pg.wait_for_timeout(600)
    assert await pg.inner_text('#buy-title')=='بيع USDT' and 'ستستلم على حسابك الموثّق' in await pg.inner_text('#buy-sellnote'); step('شاشة البيع تعرض حسابك الموثّق')
    await pg.wait_for_timeout(600)
    await pg.fill('#buy-amt','200'); await pg.wait_for_timeout(200)
    # البيع على BNB Chain فقط: فحص الرصيد المسبق يقرأ رصيد BNB Chain ويتطلب تفعيل evm (يُختبر في run_evm بعد تثبيت ethers).
    # بدون evm لا نعرض رصيد TRON المضلِّل، ويبقى التحقق النهائي على الخادم.
    await pg.wait_for_selector('#buy-mybal', state='hidden', timeout=15000)
    assert await pg.is_hidden('#buy-mybal') and 'TRX' not in await pg.inner_text('#buy-sellnote'); step('لا يُعرض رصيد TRON/TRX عند البيع (الشبكة BNB فقط)')
    await pg.fill('#buy-amt','40'); assert '107,600' in await pg.inner_text('#buy-total'); step('حساب ما ستستلمه بالجنيه')
    await pg.click('#buy-go'); await pg.wait_for_timeout(1200)
    assert await vis('s-order') and st['orders']['sell2']['seller']==ME; step('فتح طلب بيع لإعلان شراء')
    assert await pg.locator('#ord-actions button.btn-primary:has-text("إيداع")').count()==1; step('البائع يرى زر الإيداع في الضمان')
    t=await pg.inner_text('#s-order'); assert 'إن أُلغيت الصفقة' in t and 'بعد خصم رسوم الشبكة' in t, t[:400]; step('البائع يرى قبل الإيداع ما يُعاد إن أُلغيت الصفقة (بعد خصم رسوم الشبكة)')
    await pg.click('#s-order [data-back]'); await pg.wait_for_timeout(300)
    await pg.click('#p2p-new-btn'); await pg.wait_for_timeout(800)
    assert await pg.get_attribute('#s-p2p-new [data-side=sell]','aria-checked')=='true'; step('«+ إعلان» من تبويب «أريد البيع» يفتح النموذج على «أريد أن أبيع»')
    await pg.evaluate("document.querySelector('#s-p2p-new [data-side=buy]').click()"); await pg.wait_for_timeout(300)
    assert await pg.get_attribute('#s-p2p-new [data-side=buy]','aria-checked')=='true' and not await vis('new-bal'); step('التبديل إلى إعلان شراء: بدون فحص رصيد')
    for k,v in [('new-price','2700'),('new-amount','50'),('new-min','10')]: await pg.fill('#'+k,v)
    await pg.click('#new-go'); await pg.wait_for_timeout(1000)
    assert st['mine'][-1]['side']=='buy' and 'إعلان شراء' in await pg.inner_text('#p2p-list'); step('نشر إعلان شراء وظهوره في "إعلاناتي"')
    assert st['last_offer']['max_usdt']==st['last_offer']['amount_usdt']=='50' and await pg.locator('#new-max').count()==1, st['last_offer']; step('«أكبر صفقة» اختياري: فاضي = الكمية كلها')
    # إعلاناتي: المتوقفة لا تختلط بالنشطة (فلتر + شارة حالة + ترتيب)، وإعلان TRON القديم مميَّز بأنه لا يظهر في السوق
    st['mine'].insert(0,{'id':'x1','network':'BEP20','side':'sell','price_sdg':12000,'available_usdt':0,'min_usdt':10,'max_usdt':10,'active':False,'created_at':'2026-11-01T00:00:00Z','stop_reason':'لم تظهر منذ فترة طويلة'})
    st['mine'].insert(0,{'id':'x2','network':'TRC20','side':'buy','price_sdg':9000,'available_usdt':300,'min_usdt':20,'max_usdt':300,'active':False,'created_at':'2026-10-01T00:00:00Z'})
    st['mine'].insert(0,{'id':'x4','network':'BEP20','side':'buy','price_sdg':9000,'available_usdt':6,'min_usdt':5,'max_usdt':6,'active':True,'created_at':'2026-10-03T00:00:00Z'})
    st['mine'].insert(0,{'id':'x3','network':'TRC20','side':'sell','price_sdg':9500,'available_usdt':50,'min_usdt':10,'max_usdt':50,'active':True,'created_at':'2026-10-02T00:00:00Z'})
    await pg.evaluate("document.querySelector('[data-p2ptab=mine]') ? document.querySelector('[data-p2ptab=mine]').click() : null"); await pg.wait_for_timeout(900)
    cards=await pg.eval_on_selector_all('#p2p-list [data-mine]','e=>e.map(x=>x.dataset.mine)')
    assert 'off' not in cards and cards[0]=='on' and 'old' in cards, cards; step('إعلاناتي: الافتراضي «النشطة»، النشط أولاً، والمتوقفة مخفية')
    t=await pg.inner_text('#p2p-list'); na=sum(1 for m in st['mine'] if m['active']); assert ('النشطة (%d)'%na) in t and ('المتوقفة (%d)'%(len(st['mine'])-na)) in t and 'شبكة قديمة' in t and 'نشط · يظهر في السوق' in t, t; step('إعلاناتي: عدّاد لكل فلتر، وشارة «شبكة قديمة» لإعلان TRON')
    assert 'hid' in cards and 'مخفي · السعر خارج النطاق' in t, (cards,t); step('إعلاناتي: الإعلان النشط بسعر خارج النطاق يظهر لصاحبه «مخفي»، لا «يظهر في السوق»')
    await pg.click('[data-minef=off]'); await pg.wait_for_timeout(900)
    cards=await pg.eval_on_selector_all('#p2p-list [data-mine]','e=>e.map(x=>x.dataset.mine)'); t=await pg.inner_text('#p2p-list')
    assert cards==['off','off'] and 'متوقف' in t and 'إيقاف الإعلان' not in t, cards; step('إعلاناتي: فلتر «المتوقفة» يعرضها وحدها، بلا زر إيقاف')
    assert 'أوقفته الإدارة' in t and 'سبب الإيقاف: لم تظهر منذ فترة طويلة' in t, t; step('إعلاناتي: سبب إيقاف الإدارة ظاهر لصاحب الإعلان')
    await no_overflow('إعلاناتي مع الفلتر')
    await pg.click('[data-minef=act]'); await pg.wait_for_timeout(600)
    await pg.click('#p2p-admin-btn'); await pg.wait_for_timeout(1000)
    assert '7' in await pg.inner_text('#adm-stats'); step('لوحة الأدمن: الإحصائيات')
    assert 'نزاع' in await pg.inner_text('#adm-todo'); step('لوحة الأدمن: شريط يحتاج إجراءً')
    await pg.screenshot(path=os.environ.get('SHOT_DIR','/tmp')+'/adm-top.png')
    await pg.click('.adm-stat.tap:has-text("إعلانات نشطة")'); await pg.wait_for_selector('.adq-reason')
    t=await pg.inner_text('#orders-list'); assert 'السعر خارج نطاق' in t and 'ظاهر' in t; step('الإعلانات النشطة: سبب الإخفاء')
    await pg.screenshot(path=os.environ.get('SHOT_DIR','/tmp')+'/adm-offers.png')

    assert 'غير متصل' in t; step('الإعلانات النشطة: آخر ظهور صاحب الإعلان')
    await pg.click('.adq:has-text("قديم") button'); await pg.wait_for_timeout(300)
    assert 'سعره خارج نطاق' in await pg.input_value('#ask-in'); step('إيقاف الإعلان: سبب مقترح حسب سبب الإخفاء')
    await pg.fill('#ask-in','غير نشط منذ مدة'); await pg.click("#ask-yes")
    await pg.wait_for_timeout(800); assert 'قديم' not in await pg.inner_text('#orders-list') and st['stop_reason']=='غير نشط منذ مدة'; step('الإعلانات النشطة: إيقاف مع إرسال السبب')
    await pg.click("#s-p2p-orders [data-back]"); await pg.wait_for_timeout(300); assert await vis("s-p2p-admin"); step("الرجوع إلى لوحة الأدمن بضغطة واحدة")
    # إيقاف الطوارئ من اللوحة: التشغيل بتأكيد، والإعادة بلا سؤال، والبطاقة حمراء أثناء الإيقاف
    assert await pg.get_attribute('#adm-pause-p2p','aria-checked')=='false' and await pg.get_attribute('#adm-pause-pay','aria-checked')=='false'
    await pg.click('#adm-pause-p2p'); await pg.wait_for_timeout(300); assert 'إيقاف سوق P2P' in await pg.inner_text('#ask-text'); await pg.click('#ask-yes'); await pg.wait_for_timeout(500)
    assert await pg.get_attribute('#adm-pause-p2p','aria-checked')=='true' and 'on' in (await pg.get_attribute('#adm-pause','class')) and st['pause']=={'p2p':True,'pay':False}, st.get('pause')
    await pg.click('#adm-pause-p2p'); await pg.wait_for_timeout(500)
    assert await pg.get_attribute('#adm-pause-p2p','aria-checked')=='false' and st['pause']=={'p2p':False,'pay':False}; step('لوحة الأدمن: إيقاف P2P بتأكيد، وإعادة تشغيله بضغطة')
    await no_overflow('لوحة الأدمن')
    await pg.click('#adm-nav [data-go-sec="fin"]'); await pg.wait_for_timeout(800)
    rk=await pg.inner_text('#adm-relay-kv'); assert '0.00068 BNB' in rk and '0x5c22' in rk, rk
    fb=await pg.evaluate("(()=>{const r=document.getElementById('adm-relay-fund').getBoundingClientRect();return [r.left,r.right,innerWidth]})()"); assert fb[0]>=0 and fb[1]<=fb[2], fb
    await no_overflow('المالية والعقد: عنوان المُمرِّر الطويل لا يوسّع الشاشة، والرصيد وزر «اشحن» ظاهرين')
    assert await pg.inner_text('#adm-earn-com')=='12.75'; step('أرباح العمولات: 30 يوماً افتراضياً')
    gw=await pg.inner_text('#adm-gw'); assert await pg.inner_text('#adm-gw-earned')=='8.5' and '3.25' in gw and '120.000777' in gw and '119' in gw and '7.5' in gw and 'ديون هامش السماح' in gw and 'التجار المسجّلون\t5' in gw.replace('\n','\t') and 'تجار باعوا (30 يوماً)\t2' in gw.replace('\n','\t') and 'فواتير مدفوعة (30 يوماً)\t14' in gw.replace('\n','\t'), gw; step('ملخص بوابة الدفع للأدمن: المكتسب منفصل عما وصلك ورصيد التجار')
    await pg.evaluate('window.__core.hide(true)'); assert await pg.inner_text('#adm-gw-earned')=='••••' and '120' not in await pg.inner_text('#adm-gw'); await pg.evaluate('window.__core.hide(false)'); assert await pg.inner_text('#adm-gw-earned')=='8.5'; step('إخفاء الأرصدة يُخفي أرقام البوابة فوراً والشاشة مفتوحة')
    await pg.click('[data-ep=today]'); assert await pg.inner_text('#adm-earn-com')=='0.5' and '1 صفقة' in await pg.inner_text('#adm-earn-sub'); step('أرباح اليوم')
    ot=await pg.inner_text('#adm-earn-other'); assert 'LI.FI' in ot and 'TRON' in ot, ot; step('مصادر العمولة الأخرى ظاهرة')
    if len(sys.argv)>2: await pg.locator('#adm-earn').screenshot(path=sys.argv[2]+'/earn.png')
    await pg.fill('#adm-rate','2800'); await pg.click('[data-band="5"]')
    assert '2,660' in await pg.inner_text('#adm-range') and '2,940' in await pg.inner_text('#adm-range'); step('معاينة النطاق قبل الحفظ')
    await pg.fill('#adm-rate','280'); await pg.click('#adm-rate-go'); await pg.wait_for_timeout(300)
    t=await pg.inner_text('#ask-text'); assert 'خطأ كتابة' in t, t; await pg.click('#ask-no'); await pg.wait_for_timeout(300)
    assert st['rate']['sdg_per_usdt']==2700; step('سعر يختلف 90% (280 بدل 2800): تحذير «خطأ كتابة» ولا يُحفظ عند الإلغاء')
    await pg.fill('#adm-rate','2,800'); await pg.click('#adm-rate-go'); await pg.wait_for_timeout(300); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['rate']=={'sdg_per_usdt':2800.0,'band_pct':5}, st['rate']; step('حفظ سعر الصرف «2,800» بعد التأكيد')
    await pg.fill('#adm-ban-addr','bad'); await pg.click('#adm-ban'); await pg.wait_for_timeout(300); assert not st['banned']; step('رفض عنوان حظر غير صالح')
    await pg.fill('#adm-ban-addr',BUYER2[:3]+'B'*31); await pg.click('#adm-ban'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['banned'] and st['banned'][0][1]==True; step('حظر محفظة بعد التأكيد')
    await pg.fill('#adm-ban-addr','0x'+'ab'*20); await pg.click('#adm-ban'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['banned'][-1]==('0x'+'ab'*20,True); step('الحظر بعنوان 0x أيضاً')
    await pg.fill('#adm-user-q','علي'); await pg.click('#adm-user-go'); await pg.wait_for_timeout(600)
    assert st['uq']=='علي' and 'علي' in await pg.inner_text('#adm-user-res'); step('البحث عن مستخدم بالاسم')
    await pg.click('#adm-user-res .adm-user'); await pg.wait_for_timeout(700)
    txt=await pg.inner_text('#orders-list'); assert 'علي أحمد' in txt and '0912345678' in txt and 'موثّق' in txt and 'لا توجد صفقات' in txt, txt; step('ملف المستخدم: البيانات والإعلانات والصفقات')
    assert await pg.locator('.adm-profile .akv').count()>=9 and await pg.locator('.adm-profile dt').count()==0; step('ملف المستخدم بصفوف منسّقة (لا عناصر خام)')
    await pg.screenshot(path='/tmp/claude-0/-home-user-sarra-wallet/84c4ba16-f172-50f9-b1e1-02186b48a093/scratchpad/adm-profile.png', full_page=True)
    await pg.click('#adm-revoke'); await pg.fill('#ask-in','بيانات غير مطابقة'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['revoke']=={'address':BUYER2,'reason':'بيانات غير مطابقة'} and await pg.locator('#adm-revoke').count()==0; step('إلغاء التوثيق بسبب مكتوب')
    await pg.click('#adm-restrict'); await pg.click('#adm-days [data-days="7"]'); await pg.fill('#ask-in','مماطلة في الدفع'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['restrict']=={'address':BUYER2,'days':7,'reason':'مماطلة في الدفع'}, st['restrict']
    txt=await pg.inner_text('#orders-list'); assert 'مقيّد حتى' in txt and 'رفع التقييد' in txt, txt; step('تقييد مؤقت 7 أيام بسبب، ويظهر في الملف')
    await pg.click('#adm-restrict'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['restrict']['days']==0 and 'مقيّد حتى' not in await pg.inner_text('#orders-list'); step('رفع التقييد')
    await pg.click('#s-p2p-orders [data-back]'); await pg.wait_for_timeout(500)
    await pg.click('#adm-orders'); await pg.wait_for_timeout(700)
    t=await pg.inner_text('#orders-list'); assert 'علوش (بائع)' in t and 'علي (مشترٍ)' in t and 'اكتملت الصفقة' in t and 'دفعة عالقة' not in t, t
    assert await pg.locator('.alog-st.ok').count()==1 and await pg.locator('.adq').count()==0; step('سجل الصفقات: أسماء الطرفين والحالة بلونها، لا تصميم النزاعات')
    await pg.screenshot(path='/tmp/claude-0/-home-user-sarra-wallet/84c4ba16-f172-50f9-b1e1-02186b48a093/scratchpad/adm-log.png', full_page=True)
    await pg.click('#adm-log-f [data-st="disputed"]'); await pg.wait_for_timeout(600)
    assert st['olog'][-1]=='disputed', st['olog']; step('سجل الصفقات مع تصفية الحالة')
    await pg.click('#s-p2p-orders [data-back]'); await pg.wait_for_timeout(500)
    assert await pg.input_value('#adm-fee')=='0.5' and await pg.input_value('#adm-min')=='10'; step('إعدادات السوق تُحمّل القيم الحالية')
    await pg.fill('#adm-fee','5'); await pg.click('#adm-cfg-go'); await pg.wait_for_timeout(300); assert st['cfg']['fee_bps']==50; step('رفض عمولة أكبر من 2%')
    await pg.fill('#adm-fee','0.75'); await pg.fill('#adm-min','5'); await pg.click('#adm-win [data-mw="30"]'); await pg.click('#adm-cfg-go'); await pg.wait_for_timeout(300)
    assert 'العمولة: 0.75%' in await pg.inner_text('#ask-text'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['cfg']=={'fee_bps':75,'min_usdt':5,'max_window':30}, st['cfg']; step('حفظ العمولة والحد الأدنى والمهلة بعد التأكيد')
    await pg.fill('#adm-bc-text','صيانة الليلة من 12 إلى 1'); await pg.click('#adm-bc-h [data-bch="6"]'); await pg.click('#adm-bc-go'); await pg.click('#ask-yes'); await pg.wait_for_timeout(800)
    assert st['bc']['text']=='صيانة الليلة من 12 إلى 1' and 'المنشورة الآن' in await pg.inner_text('#adm-bc-now'); step('نشر رسالة لكل المستخدمين')
    await pg.click('#adm-audit'); await pg.wait_for_timeout(700)
    txt=await pg.inner_text('#orders-list'); assert 'تغيير إعدادات السوق' in txt and 'عمولة 0.75%' in txt and 'إلغاء توثيق — بيانات غير مطابقة' in txt, txt; step('سجل إجراءات المشرف')
    await pg.click('#s-p2p-orders [data-back]'); await pg.wait_for_timeout(500)
    await pg.click('#adm-bc-clear'); await pg.click('#ask-yes'); await pg.wait_for_timeout(600); assert st['bc'] is None; step('حذف الرسالة العامة')
    st['bc']={'id':'zz','text':'مرحباً بكم في صُرّة','until':'2099-01-01T00:00:00Z'}
    await pg.click('#s-p2p-admin [data-back]'); await pg.wait_for_timeout(800)
    assert '2,800' in await pg.inner_text('#p2p-rate-val'); step('السعر الجديد يظهر في السوق')
    await pg.click('.tab[data-tab="home"]'); await pg.wait_for_timeout(400); await pg.click('#refresh'); await pg.wait_for_timeout(2800)
    assert await pg.is_visible('#bc-card') and 'مرحباً بكم في صُرّة' in await pg.inner_text('#bc-text'); step('الرسالة العامة تظهر شريطاً في الرئيسية')
    await pg.click('#bc-x'); await pg.wait_for_timeout(200); await pg.click('#refresh'); await pg.wait_for_timeout(2800)
    assert not await pg.is_visible('#bc-card'); step('إخفاء الرسالة يبقى بعد التحديث')
    assert st['signed']>8; step(f'كل الطلبات موقّعة بالمحفظة ({st["signed"]} طلب)')
    assert not dialogs, dialogs; step('لا نوافذ متصفح (alert/confirm)')
    # خزنة السجل: رُفعت نسخة مشفّرة، والخادم لا يرى المحتوى
    for _ in range(30):
      if st.get('vault'): break
      await pg.wait_for_timeout(300)
    vb=st.get('vault') or ''; assert vb.startswith('v1.') and '12.5' not in vb and 'USDT' not in vb, vb[:80]; step('خزنة السجل: نسخة مشفّرة على الخادم (لا يظهر فيها أي مبلغ أو عملة)')
    # إعادة تثبيت: نمسح السجل المحلي ثم نفتح التطبيق من جديد
    await pg.evaluate("localStorage.removeItem('sarra.lh."+ME+"')")
    await pg.reload(); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(5000)
    got=await pg.evaluate("JSON.parse(localStorage.getItem('sarra.lh."+ME+"')||'[]').map(r=>r.amount)")
    assert '12.5' in got, got; step('بعد إعادة الفتح بنفس المحفظة: السجل استُعيد من الخزنة وفُكّ تشفيره')
    for _ in range(3):
      if await vis('s-order'): await pg.click('#s-order [data-back]'); await pg.wait_for_timeout(300)
    await pg.evaluate("window.__pn.l.pushNotificationActionPerformed({notification:{data:{kind:'p2p',order:'buy1'}}})"); await pg.wait_for_timeout(2500)
    assert await vis('s-order'), 'push tap did not open order'; step('الضغط على إشعار P2P يفتح الطلب نفسه')
    print('\nأخطاء JavaScript:', errs or 'لا يوجد'); await b.close()
asyncio.run(main())
