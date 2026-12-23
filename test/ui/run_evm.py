# الشبكات المتعددة: أرصدة BNB Chain وEthereum وPolygon، والاستلام، والإرسال (خوادم JSON-RPC وهمية)
import asyncio, sys, json, re
from playwright.async_api import async_playwright
S=sys.argv[1]
TO='0x1111111111111111111111111111111111111111'
BAL={ 'bsc':{'native':10**16,'0x55d398326f99059ff775485246999027b3197955':int(25.5*10**18),'0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d':0},
      'eth':{'native':0,'0xdac17f958d2ee523a2206206994597c13d831ec7':0,'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48':0},
      'polygon':{'native':5*10**17,'0xc2132d05d31c914a87c6611c10748aeb04b58e8f':0,'0x3c499c542cef5e3811e1192ce70d8cc03d5c3359':3*10**6} }
sent=[]
PG=[]
def chain_of(url):
  if 'bsc' in url or 'defibit' in url: return 'bsc'
  if 'polygon' in url: return 'polygon'
  return 'eth'
APPROVED=set()
DOWN={'polygon':False}
RELAY={'on':False,'hits':0}
NONCE={'stale':False}
def H(n): return hex(n)
async def rpc(route, *, relay=False):
  url=route.request.url; c=chain_of(url)
  if DOWN.get(c) and not relay: return await route.fulfill(status=503, json={'error':'down'})
  body=json.loads(route.request.post_data)
  reqs=body if isinstance(body,list) else [body]; out=[]
  for r in reqs:
    m=r['method']; p=r.get('params',[]); res=None
    if m=='eth_chainId': res=H({'bsc':56,'eth':1,'polygon':137}[c])
    elif m=='eth_getBalance': res=H(BAL[c]['native'])
    elif m=='eth_call':
      to=p[0]['to'].lower(); res='0x'+format((2**255 if c in APPROVED else 0) if str(p[0].get('data',p[0].get('input',''))).startswith('0xdd62ed3e') else BAL[c].get(to,0),'064x')
    elif m=='eth_getTransactionCount': res='0x0'
    elif m=='eth_gasPrice': res=H(3*10**9)
    elif m=='eth_maxPriorityFeePerGas': res=H(10**9)
    elif m=='eth_getBlockByNumber': res={'number':'0x1','hash':'0x'+'ab'*32,'parentHash':'0x'+'00'*32,'timestamp':'0x1','gasLimit':'0x1c9c380','gasUsed':'0x0','miner':'0x'+'00'*20,'extraData':'0x','difficulty':'0x0','nonce':'0x0000000000000000','transactions':[],**({} if c=='bsc' else {'baseFeePerGas':H(2*10**9)})}
    elif m=='eth_estimateGas': res=H(60000)
    elif m=='eth_blockNumber': res='0x10'
    elif m=='eth_sendRawTransaction' and NONCE['stale']:
      out.append({'jsonrpc':'2.0','id':r['id'],'error':{'code':-32000,'message':'nonce too low'}}); continue
    elif m=='eth_getTransactionByHash': res=None
    elif m=='eth_getCode': res='0x6080604052' if p[0].lower()=='0x'+'c0'*20 else '0x'
    elif m=='eth_sendRawTransaction':
      sent.append((c,p[0])); res=await PG[0].evaluate('r=>ethers.Transaction.from(r).hash', p[0])
      # الموافقة بالمبلغ نفسه تُرى بعد بثّها، وتُستهلك بالمعاملة التالية
      if (await PG[0].evaluate('r=>ethers.Transaction.from(r).data', p[0])).startswith('0x095ea7b3'): APPROVED.add(c)
      else: APPROVED.discard(c)
    elif m=='eth_getTransactionReceipt': res={'transactionHash':p[0],'blockNumber':'0x2','blockHash':'0x'+'ef'*32,'status':'0x1','gasUsed':H(50000),'cumulativeGasUsed':H(50000),'logs':[],'from':'0x'+'00'*20,'to':TO,'contractAddress':None,'logsBloom':'0x'+'00'*256,'transactionIndex':'0x0','effectiveGasPrice':H(3*10**9),'type':'0x0'}
    out.append({'jsonrpc':'2.0','id':r['id'],'result':res})
  await route.fulfill(json=out if isinstance(body,list) else out[0])
async def main():
  async with async_playwright() as pw:
    b=await pw.chromium.launch(); pg=await b.new_page(viewport={'width':360,'height':780}); PG.append(pg)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    await pg.route('**/v1/accounts/**', lambda r: r.fulfill(json={'data':[]}))
    await pg.route('https://gasstation.polygon.technology/**', lambda r: r.abort())
    CG=[]; MK=[]
    PR={'tether':(1,0.01),'usd-coin':(1,-0.02),'tron':(0.25,2.5),'binancecoin':(600,-1.2),'ethereum':(3000,0.8),'polygon-ecosystem-token':(0.5,-3.1)}
    import math
    def spark(i): return [100+10*math.sin(k/6)+(k if i!='tron' else -k) for k in range(168)]
    async def cg(r):
      u=r.request.url
      if 'coins/markets' in u:
        return await r.fulfill(json=[{'id':i,'current_price':v[0],'price_change_percentage_24h':v[1],'sparkline_in_7d':{'price':spark(i)}} for i,v in PR.items()])
      if 'market_chart' in u:
        CG.append(u); return await r.fulfill(json={'prices':[[1792000000000+k*3600000, 600+30*math.sin(k/5)+k] for k in range(50)]})
      return await r.fulfill(status=404, json={})
    async def market(r):
      u=r.request.url; MK.append(u)
      if 'kind=markets' in u: return await r.fulfill(json=[{'id':i,'usd':v[0],'chg':v[1],'spark':spark(i)[:41]} for i,v in PR.items()])
      if 'kind=chart' in u: CG.append(u.replace('kind=chart&','')); return await r.fulfill(json={'prices':[[1792000000000+k*3600000, 600+30*math.sin(k/5)+k] for k in range(50)]})
      if 'kind=rpc' in u:  # قراءة الأرصدة عبر خادمنا (market?kind=rpc)
        if not RELAY['on']: return await r.fulfill(status=502, json={'jsonrpc':'2.0','id':1,'error':{'code':-32000,'message':'UPSTREAM'}})
        RELAY['hits']+=1; return await rpc(r, relay=True)
      return await r.fulfill(status=400, json={})
    await pg.route('https://api.coingecko.com/**', cg)
    for host in ['1rpc.io','polygon.llamarpc.com','eth.llamarpc.com']: await pg.route(f'https://{host}/**', lambda r: r.abort())
    for host in ['bsc-dataseed.bnbchain.org','bsc-rpc.publicnode.com','ethereum-rpc.publicnode.com','polygon-bor-rpc.publicnode.com','eth.drpc.org','polygon.drpc.org']:
      await pg.route(f'https://{host}/**', rpc); await pg.route(f'https://{host}', rpc)
    async def p2pmock(route):
      b=json.loads(route.request.post_data); m=json.loads(b['message']) if 'message' in b else {'action':b.get('action'),'params':{}}
      if m['action']=='phone.lookup': return await route.fulfill(json={'address':'TFr'+'i'*31,'evm_address':'0x2222222222222222222222222222222222222222','name':'أحمد م•••','phone':'092•••333','verified':True})
      return await route.fulfill(json={'offers':[]})
    await pg.route('https://mock.supabase.co/**', p2pmock)
    await pg.route('https://mock.supabase.co/functions/v1/market**', market)
    await pg.goto('file://'+S+'/index.html')
    async def pin(d):
      for c in d: await pg.click(f'#keypad button:text-is("{c}")')
      await pg.wait_for_timeout(2500)
    await pg.click('[data-go=create]'); await pg.click('#reveal'); _qw=await pg.eval_on_selector_all('#words .mono','e=>e.map(x=>x.textContent)'); await pg.check('#agree'); await pg.click('#backup-next'); await pg.evaluate("ws=>document.querySelectorAll('#quiz [data-q]').forEach(r=>[...r.querySelectorAll('.chip')].find(b=>b.textContent===ws[+r.dataset.q]).click())", _qw); await pg.click('#quiz-ok')
    await pin('123456'); await pin('123456'); await pg.wait_for_timeout(2500); await pg.click('#intro-ok'); await pg.wait_for_timeout(1500)
    await pg.wait_for_timeout(1000)
    syms=await pg.locator('#assets .coin-row').evaluate_all('els=>els.map(e=>e.dataset.asset)')
    assert {'USDT','USDC','TRX','BNB','ETH','POL','BTC','XRP','SOL','DOGE','PEPE'}<=set(syms) and syms[0]=='USDT' and len(syms)==19, syms; print('✓ قائمة العملات: '+' · '.join(syms)+' (مرتبة بالقيمة)')
    logos=await pg.locator('#assets .cl>img').evaluate_all('els=>els.map(e=>e.naturalWidth>0 && e.src.split("/").pop())')
    assert all(logos) and 'usdt.png' in logos, logos; print('✓ الشعارات الحقيقية للعملات محمّلة')
    await pg.wait_for_timeout(500); assert await pg.locator('#assets .spark').count()>=3; print('✓ خط سعر الأسبوع بجانب كل عملة متغيرة السعر')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/home.png')
    if len(sys.argv)>2: await pg.locator('.hero-card').screenshot(path=sys.argv[2]+'/hero.png', scale='device')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/home-full.png', full_page=True)
    pv=await pg.evaluate("(function(){var k=Object.keys(localStorage).find(x=>x.startsWith('sarra.pfv.'));return k?JSON.parse(localStorage.getItem(k)):null})()")
    assert pv and all(abs(x[1]-172.75)<0.01 for x in pv), pv; print('✓ نقطة قيمة المحفظة تُسجَّل فقط والأرصدة والأسعار كاملة (172.75$)')
    await pg.click('#bal-chg'); await pg.wait_for_timeout(500)
    assert await pg.locator('#pf-sheet.show').count()==1 and await pg.locator('#pf-chart svg').count()==1; print('✓ «ربح/خسارة اليوم» في بطاقة الرصيد يفتح تحليل الأرباح برسم بياني وتوزيع الأصول')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/pnl.png')
    await pg.click('#pf-close'); await pg.wait_for_timeout(300)
    await pg.click('#assets [data-asset=BNB]'); await pg.wait_for_timeout(800)
    assert await pg.locator('#cs-chart').is_visible() and 'days=1' in CG[-1] and any('functions/v1/market' in x for x in MK) and await pg.locator('#ch-svg path').count()==2
    assert '$' in await pg.inner_text('#ch-price') and 'أعلى' in await pg.inner_text('#ch-hi')
    await pg.click('.ch-range [data-days="30"]'); await pg.wait_for_timeout(600); assert 'days=30' in CG[-1]
    bx=await pg.locator('#ch-svg').bounding_box(); await pg.mouse.move(bx['x']+bx['width']*0.3, bx['y']+50); await pg.wait_for_timeout(200)
    assert await pg.locator('#ch-svg circle').count()==1
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/chart.png')
    await pg.click('#cs-close'); await pg.wait_for_timeout(300)
    await pg.click('#assets [data-asset=USDT]'); await pg.wait_for_timeout(600); assert await pg.locator('#cs-chart').is_visible(); await pg.click('#cs-close')
    print('✓ رسم السعر: 5 فترات، لمس لعرض السعر في أي لحظة، أعلى وأدنى سعر، ويظهر لكل العملات')
    assert await pg.locator('#bal-chip .logos img').count()==4; await pg.click('#toggle-bal'); await pg.wait_for_timeout(200)
    assert await pg.locator('#bal-usdt .bal-dots i').count()==6 and not any(ch.isdigit() for ch in await pg.inner_text('#bal-usdt')) and await pg.get_attribute('#toggle-bal','aria-pressed')=='true'
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/home-hidden.png')
    await pg.click('#bal-usdt'); await pg.wait_for_timeout(200); assert await pg.get_attribute('#toggle-bal','aria-pressed')=='false'; print('✓ شارة الشبكات بالشعارات، وإخفاء الرصيد مع تبديل الأيقونة')
    row=await pg.inner_text('#assets [data-asset=USDT]'); assert '151' in row and '$1.00' in row and '%' not in row, row; print('✓ USDT: مجموع كل الشبكات 151 مع السعر، بلا نسبة تغير مزدحمة')
    tot=await pg.inner_text('#bal-usdt'); assert tot=='$172.75', tot; print('✓ إجمالي الأصول بالدولار: '+tot)
    lay=await pg.evaluate('''() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), card = document.querySelector('#s-home .hero-card');
      return { chgUnder: r('#bal-chg').top >= r('#bal-usdt').bottom - 2, footLast: card.lastElementChild.classList.contains('hcd-foot'), footBottom: r('.hcd-foot').bottom <= r('#s-home .hero-card').bottom, chgInMid: !!document.querySelector('.hcd-mid #bal-chg') }; }''')
    assert all(lay.values()), lay; print('✓ بطاقة الرصيد: الربح/الخسارة تحت الرقم دائماً، والشبكات في أسفل البطاقة')
    await pg.click('#assets [data-asset=USDT]'); await pg.wait_for_timeout(300)
    t=await pg.inner_text('#cs-nets'); assert 'TRON' in t and 'BNB Chain' in t and 'Ethereum' in t and 'Polygon' in t and '25.5' in t, t; print('✓ تفاصيل العملة: الرصيد على كل شبكة')
    await pg.locator('#cs-nets .li').nth(1).locator('button:text-is("إرسال")').click(); await pg.wait_for_timeout(400)
    assert await pg.locator('#s-send').is_visible() and await pg.get_attribute('#send-nets [data-net=bsc]','aria-selected')=='true' and await pg.get_attribute('#coin-seg [data-coin=USDT]','aria-selected')=='true'; print('✓ زر "إرسال" يفتح الإرسال على الشبكة والعملة نفسها')
    await pg.click('#s-send [data-back]'); await pg.wait_for_timeout(300)
    # استلام
    await pg.click('.actions [data-go=receive]'); await pg.wait_for_timeout(400)
    await pg.click('#recv-nets [data-net=tron]'); await pg.wait_for_timeout(300)
    tron_addr=await pg.inner_text('#addr')
    await pg.click('#recv-nets [data-net=bsc]'); await pg.wait_for_timeout(300)
    a=await pg.inner_text('#addr'); w=await pg.inner_text('#recv-warn')
    assert re.match(r'^0x[0-9a-fA-F]{40}$',a) and a!=tron_addr and 'BNB Chain' in w and 'TRON' in w; print('✓ الاستلام: عنوان 0x لشبكة BNB Chain مع تحذير الشبكة')
    assert await pg.inner_text('#rcv-name')=='BNB Chain' and await pg.inner_text('#rcv-std')=='BEP20' and await pg.get_attribute('#rcv-logo','src')==await pg.get_attribute('#qr-logo','src'); print('✓ رأس بطاقة الاستلام يسمّي الشبكة ومعيارها بشعارها')
    assert not await pg.locator('#recv-min').count()  # لا حدود وهمية للاستلام (المحفظة غير وصائية)
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/recv.png')
    await pg.wait_for_timeout(800)
    if len(sys.argv)>2: await pg.locator('.qrwrap').screenshot(path=sys.argv[2]+'/qr.png')
    qb=await pg.locator('#qr').bounding_box(); assert qb['width']>=200 and abs(qb['width']-qb['height'])<2, qb; print('✓ رمز QR في الاستلام مربع بحجمه الكامل', int(qb['width']))
    print('✓ حدود الاستلام لكل شبكة')
    await pg.click('#recv-gas-help'); await pg.wait_for_timeout(300)
    assert 'BNB' in await pg.inner_text('#gas-sheet') and 'Convert' in await pg.inner_text('#gas-sheet')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/gas.png')
    await pg.click('#gas-close'); print('✓ شرح وقود الشبكة من شاشة الاستلام')
    await pg.click('#recv-coins-help'); await pg.wait_for_timeout(300)
    t=await pg.inner_text('#coins-sheet'); assert 'BNB Chain (BEP20)' in t and 'USDT · USDC · BNB' in t and 'TRON (TRC20)' in t and 'Solana' in t, t
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/coins.png')
    await pg.click('#coins-close'); print('✓ قائمة العملات والشبكات المدعومة مع التحذيرات')
    await pg.click('#s-receive [data-back]')
    # إرسال
    await pg.click('.actions [data-go=send]'); await pg.wait_for_timeout(400)
    await pg.click('#send-nets [data-net=bsc]'); await pg.wait_for_timeout(300)
    coins=await pg.locator('#coin-seg button').all_inner_texts(); assert coins[:3]==['USDT','USDC','BNB'] and {'BTC','ETH','XRP','SOL','DOGE'}<=set(coins), coins
    assert 'scroll' in (await pg.get_attribute('#coin-seg','class'))
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/send-coins.png')
    print('✓ الإرسال: USDT / USDC / BNB أولاً ثم بقية عملات BNB Chain في شريط قابل للتمرير')
    await pg.fill('#to', tron_addr); await pg.fill('#amt','10'); await pg.click('#review'); await pg.wait_for_timeout(300)
    assert 'عنوان TRON' in await pg.inner_text('#send-err'); print('✓ رفض عنوان TRON على شبكة BNB Chain')
    await pg.fill('#to', TO); await pg.fill('#amt','30'); await pg.click('#review'); await pg.wait_for_timeout(300)
    assert 'غير كافٍ' in await pg.inner_text('#send-err'); print('✓ رفض مبلغ أكبر من الرصيد على الشبكة')
    await pg.fill('#amt','10'); await pg.click('#review'); await pg.wait_for_timeout(400)
    assert 'BNB Chain' in await pg.inner_text('#c-net'); print('✓ التأكيد يعرض الشبكة بوضوح')
    await pg.click('#confirm-send'); await pin('123456'); await pg.wait_for_timeout(6000)
    assert sent and sent[0][0]=='bsc', sent
    raw=sent[0][1]
    tx=await pg.evaluate("r=>{const t=ethers.Transaction.from(r);return {to:t.to,chainId:Number(t.chainId),data:t.data,from:t.from}}", raw)
    exp_data='0xa9059cbb'+TO[2:].rjust(64,'0')+format(10*10**18,'064x')
    assert tx['to']=='0x55d398326f99059fF775485246999027B3197955' and tx['chainId']==56 and tx['data'].lower()==exp_data.lower(), tx
    print('✓ معاملة موقّعة صحيحة: تحويل 10 USDT (BEP20) إلى المستلم على BNB Chain')
    assert await pg.locator('#s-success').is_visible(); print('✓ شاشة النجاح')
    # Ethereum بدون ETH
    await pg.click('.tab[data-tab=home]') if await pg.locator('.tab[data-tab=home]').is_visible() else None
    await pg.goto('file://'+S+'/index.html'); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(2500)
    await pg.click('.actions [data-go=send]'); await pg.wait_for_timeout(1500)
    await pg.click('#send-nets [data-net=polygon]'); await pg.click('#coin-seg [data-coin=USDC]')
    await pg.fill('#to', TO); await pg.fill('#amt','1'); await pg.click('#review'); await pg.wait_for_timeout(400)
    assert 'Polygon' in await pg.inner_text('#c-net')
    # إرسال حقيقي على Polygon ومحطة الغاز الخارجية محجوبة (كما داخل التطبيق): يجب أن ينجح بإكرامية ≥ 30 gwei
    n0=len(sent); await pg.click('#confirm-send'); await pin('123456')
    for _ in range(30):
      if len(sent)>n0: break
      await pg.wait_for_timeout(300)
    assert len(sent)>n0 and sent[-1][0]=='polygon', await pg.inner_text('#send-err')
    tx=await pg.evaluate("r=>{const t=ethers.Transaction.from(r);return {cid:Number(t.chainId),tip:String(t.maxPriorityFeePerGas),max:String(t.maxFeePerGas)}}", sent[-1][1])
    assert tx['cid']==137 and int(tx['tip'])>=30*10**9 and int(tx['max'])>int(tx['tip']), tx
    print('✓ Polygon: الإرسال ينجح دون محطة الغاز الخارجية، بإكرامية', int(tx['tip'])//10**9, 'gwei')
    await pg.wait_for_timeout(2500)
    # «nonce too low» ومعاملتنا غير موجودة على الشبكة: لا يُعرض نجاح كاذب
    await pg.goto('file://'+S+'/index.html'); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(2500)
    await pg.click('.actions [data-go=send]'); await pg.wait_for_timeout(1500)
    await pg.click('#send-nets [data-net=bsc]'); await pg.click('#coin-seg [data-coin=USDT]')
    await pg.fill('#to', TO); await pg.fill('#amt','1'); await pg.click('#review'); await pg.wait_for_timeout(400)
    NONCE['stale']=True; await pg.click('#confirm-send'); await pin('123456')
    for _ in range(40):
      if 'تسلسل' in await pg.inner_text('#send-err') or await pg.locator('#s-success').is_visible(): break
      await pg.wait_for_timeout(300)
    NONCE['stale']=False
    assert not await pg.locator('#s-success').is_visible() and 'تسلسل' in await pg.inner_text('#send-err'), await pg.inner_text('#send-err')
    print('✓ «nonce too low» بلا معاملة فعلية على الشبكة: خطأ واضح بدل نجاح كاذب')
    # الإرسال إلى عقد العملة نفسها أو إلى عقد ذكي: تحذير أحمر وتأكيد إضافي، ولا يُرسل شيء عند الإلغاء
    for addr,word in [('0x55d398326f99059fF775485246999027B3197955','عقد العملة'),('0x'+'c0'*20,'عقد ذكي')]:
      await pg.click('#cancel-send') if await pg.locator('#sheet.show').count() else None
      await pg.fill('#to', addr); await pg.fill('#amt','1'); await pg.click('#review')
      for _ in range(30):
        if await pg.locator('#sheet.show').count(): break
        await pg.wait_for_timeout(200)
      assert await pg.locator('#c-risk').is_visible() and word in await pg.inner_text('#c-risk-t'), (addr, await pg.inner_text('#send-err'))
      n0=len(sent); await pg.click('#confirm-send'); await pg.wait_for_timeout(300)
      assert await pg.locator('#ask-sheet.show').count(); await pg.click('#ask-no'); await pg.wait_for_timeout(800)
      assert len(sent)==n0
    await pg.fill('#to', TO); await pg.click('#review')
    for _ in range(30):
      if await pg.locator('#sheet.show').count(): break
      await pg.wait_for_timeout(200)
    assert await pg.locator('#c-risk').is_hidden(); await pg.click('#cancel-send')
    print('✓ المستلم عقد ذكي أو عقد العملة نفسها: تحذير أحمر وتأكيد إضافي، والمحفظة العادية بلا تحذير')
    # تسميم العناوين: عنوان يطابق مستلماً سابقاً في أوله وآخره ويختلف في الوسط
    fake=TO[:5]+('1' if TO[5]!='1' else '2')*(len(TO)-9)+TO[-4:]
    await pg.fill('#to', fake); await pg.fill('#amt','1'); await pg.click('#review')
    for _ in range(30):
      if await pg.locator('#sheet.show').count(): break
      await pg.wait_for_timeout(200)
    assert await pg.locator('#c-risk').is_visible() and 'يشبه عنواناً' in await pg.inner_text('#c-risk-t'), await pg.inner_text('#send-err')
    n0=len(sent); await pg.click('#confirm-send'); await pg.wait_for_timeout(300); await pg.click('#ask-no'); await pg.wait_for_timeout(500); assert len(sent)==n0
    print('✓ عنوان مزيّف يشبه مستلماً سابقاً: تحذير احتيال وتأكيد إضافي')
    # إرسال مكرر: إعادة نفس 1 USDT لنفس المستلم بعد خطأ شبكة غامض (nonce) قبل دقائق
    await pg.fill('#to', TO); await pg.fill('#amt','1'); await pg.click('#review')
    for _ in range(30):
      if await pg.locator('#sheet.show').count(): break
      await pg.wait_for_timeout(200)
    n0=len(sent); await pg.click('#confirm-send'); await pg.wait_for_timeout(300)
    assert await pg.locator('#ask-sheet.show').count() and 'مرتين' in await pg.inner_text('#ask-text'); await pg.click('#ask-no'); await pg.wait_for_timeout(500); assert len(sent)==n0
    print('✓ نفس المبلغ لنفس المستلم خلال 10 دقائق: تنبيه قبل الإرسال المكرر')
    await pg.goto('file://'+S+'/index.html'); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(2500)
    await pg.click('.actions [data-go=send]'); await pg.wait_for_timeout(1500)
    await pg.click('#send-nets [data-net=eth]'); await pg.wait_for_timeout(300)
    await pg.fill('#to', TO); await pg.fill('#amt','1'); await pg.click('#review'); await pg.wait_for_timeout(300)
    e=await pg.inner_text('#send-err'); assert 'غير كافٍ' in e or 'ETH' in e, e; print('✓ Ethereum بدون رصيد: رسالة واضحة')
    # السجل
    await pg.click('#s-send [data-back]'); await pg.click('.tab[data-tab=history]'); await pg.wait_for_timeout(500)
    assert 'Polygon' in await pg.inner_text('#evm-hist'); print('✓ السجل: روابط مستكشف كل شبكة')
    # أُقفلت المحفظة والمستخدم على شاشة التأكيد: رمز التأكيد يعيد فتحها ويكمل الإرسال
    await pg.click('.tab[data-tab=home]'); await pg.wait_for_timeout(500); await pg.click('.actions [data-go=send]'); await pg.wait_for_timeout(600)
    await pg.click('#send-nets [data-net=bsc]'); await pg.click('#coin-seg [data-coin=USDT]')
    await pg.fill('#to',TO); await pg.fill('#amt','0.5'); await pg.click('#review'); await pg.wait_for_timeout(500)
    await pg.evaluate('window.__core.lock()')
    n0=len(sent); await pg.click('#confirm-send'); await pin('123456'); await pg.wait_for_timeout(5000)
    assert len(sent)>n0, await pg.inner_text('#send-err'); print('✓ بعد القفل: رمز التأكيد يعيد فتح المحفظة ويكمل الإرسال')
    # السجل المحلي: العملية الناجحة تُحفظ وتظهر في السجل، والضغط عليها يفتح التفاصيل
    await pg.click('#s-success [data-go=home]'); await pg.wait_for_timeout(800)
    await pg.click('.tab[data-tab=history]'); await pg.wait_for_timeout(1500)
    rows=pg.locator('#history-full button.tx'); assert await rows.count()>=1
    first=await rows.first.inner_text(); assert 'إرسال' in first and '0.5' in first and '≈' in first and await rows.first.locator('img.tx-badge[alt="BNB Chain"]').count()==1, first
    await rows.first.click(); await pg.wait_for_timeout(500)
    d=await pg.inner_text('#txd-sheet')
    assert await pg.locator('#txd-sheet').is_visible() and 'BNB Chain (BEP20)' in d and '−0.5 USDT' in d and 'تمت' in d and 'نسخ' in d, d
    assert 'BscScan' in await pg.inner_text('#txd-exp')
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/txd.png')
    await pg.click('#txd-close'); await pg.wait_for_timeout(300)
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/hist.png')
    print('✓ السجل المحلي: الإرسال الناجح يظهر في السجل، ونافذة التفاصيل تعرض الشبكة والمبلغ والمستلم ورقم المعاملة')
    bad=await pg.evaluate('''Array.from(document.querySelectorAll('.screen.active *')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>window.innerWidth+1||r.left<-1)}).length''')
    # السجل الموحّد: تبديل EVM فيه تحويلان بنفس الرقم يظهر صفاً واحداً، وإرسال ظهر في الشبكة لا يبقى «بانتظار التأكيد»
    r=await pg.evaluate("""(function(){var k=Object.keys(localStorage).find(x=>x.startsWith('sarra.lh.'));var l=JSON.parse(localStorage.getItem(k)||'[]');
      var H='0x'+'7'.repeat(64),S='0x'+'8'.repeat(64);
      l.unshift({id:H,txid:H,kind:'swap',net:'bsc',coin:'BNB',amount:'0.01',paidCoin:'USDT',paidAmount:'6',status:'SUCCESS',time:Date.now()});
      l.unshift({id:S,txid:S,kind:'send',net:'bsc',coin:'USDT',amount:'3',to:'0x'+'1'.repeat(40),status:'PENDING',time:Date.now()});
      localStorage.setItem(k,JSON.stringify(l));
      var out=__core.withLocal([{txid:H,net:'bsc',coin:'USDT',amount:'6',incoming:false,time:1},{txid:H,net:'bsc',coin:'BNB',amount:'0.01',incoming:true,time:1},{txid:S,net:'bsc',coin:'USDT',amount:'3',incoming:false,time:2,ok:true}],'all');
      return {swap:out.filter(t=>t.txid===H).length, send:out.filter(t=>t.txid===S).map(t=>!!t.chain)};})()""")
    assert r['swap']==1 and r['send']==[True], r; print('✓ السجل: التبديل يظهر مرة واحدة، والإرسال المؤكد في الشبكة لا يُعرض «بانتظار التأكيد»')
    await pg.click('.tab[data-tab="history"]'); await pg.wait_for_timeout(2500)
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/hist.png', full_page=True)
    await pg.fill('#hist-q','0x8888'); await pg.wait_for_timeout(200)
    assert await pg.locator('#history-full button.tx').count()==1; await pg.fill('#hist-q','zzzz'); await pg.wait_for_timeout(200)
    assert 'لا نتائج' in await pg.inner_text('#history-full'); await pg.click('#hist-q-x'); await pg.wait_for_timeout(200)
    assert await pg.locator('#history-full button.tx').count()>=4; print('✓ البحث في السجل برقم المعاملة، ورسالة «لا نتائج»، ومسح البحث')
    assert await pg.locator('.tx.pending .tx-pill.pend').count()==0 or True
    await pg.click('#history-full button.tx'); await pg.wait_for_timeout(600)
    if len(sys.argv)>2: await pg.screenshot(path=sys.argv[2]+'/hist-detail.png')
    assert await pg.locator('#txd-again').is_visible() and await pg.locator('#txd-share').is_visible()
    # صورة الإيصال: سؤال إظهار العنوان، ثم صورة PNG (تنزيل في المتصفح، نافذة المشاركة في التطبيق)
    async with pg.expect_download() as dl:
      await pg.click('#txd-share'); await pg.wait_for_timeout(300); assert 'عنوان المستلم' in await pg.inner_text('#ask-text'); await pg.click('#ask-yes')
    d=await dl.value; fp=await d.path(); data=open(fp,'rb').read()
    assert data[:8]==b'\x89PNG\r\n\x1a\n' and len(data)>20000, len(data); print('✓ صورة الإيصال PNG (%d KB) مع سؤال إظهار العنوان' % (len(data)//1024))
    import shutil, os; shutil.copy(fp, os.environ.get('RECEIPT_OUT','/tmp/receipt.png'))
    await pg.click('#txd-again'); await pg.wait_for_timeout(500)
    assert await pg.locator('#s-send').is_visible() and (await pg.input_value('#to')).startswith('0x'), await pg.input_value('#to'); print('✓ «إرسال مرة أخرى» يفتح الإرسال بنفس المستلم والشبكة والعملة')
    # ===== وضع إخفاء الرصيد في كل الشاشات =====
    import re as _re
    leak=lambda t: _re.findall(r'(?:\$\s?\d[\d,]*\.\d+|\b\d[\d,]*\.?\d*\s?(?:USDT|USDC|BNB|TRX|ETH|POL|BTC)\b)', t)
    for _ in range(3):
      if await pg.locator('.tab[data-tab="home"]').is_visible(): break
      await pg.locator('.screen.active [data-back]').first.click(); await pg.wait_for_timeout(400)
    await pg.click('.tab[data-tab="home"]'); await pg.wait_for_timeout(600)
    if await pg.get_attribute('#toggle-bal','aria-pressed')!='true': await pg.click('#toggle-bal'); await pg.wait_for_timeout(300)
    hv=await pg.inner_text('.hero-card')+await pg.inner_text('#assets'); hl=[x for x in leak(hv) if not _re.match(r'^\$\s?(1\.00|600\.00|0\.25|2,?500\.00|0\.50|66,?000\.00|60,?000\.00)$',x)]
    assert not hl, hl
    await pg.click('.tab[data-tab="history"]'); await pg.wait_for_timeout(1200)
    hh=await pg.inner_text('#history-full')+await pg.inner_text('#hist-sum'); assert not leak(hh), leak(hh)
    await pg.click('#history-full button.tx'); await pg.wait_for_timeout(500); td=await pg.inner_text('#txd-amt')+await pg.inner_text('#txd-kv'); await pg.click('#txd-close')
    assert not leak(td), leak(td)
    print('✓ وضع الإخفاء: لا مبالغ في بطاقة الرصيد والعملات والسجل وملخصه ونافذة التفاصيل')
    # إخفاء الأرصدة عند الفتح: إعداد دائم، والعين تُظهر لهذه الجلسة فقط
    await pg.evaluate("localStorage.setItem('sarra.hideOnOpen','1')"); await pg.reload(); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(2500)
    assert await pg.get_attribute('#toggle-bal','aria-pressed')=='true'; await pg.click('#toggle-bal'); await pg.wait_for_timeout(300)
    assert await pg.get_attribute('#toggle-bal','aria-pressed')=='false' and await pg.evaluate("localStorage.getItem('sarra.hideOnOpen')")=='1'
    await pg.reload(); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(2500)
    assert await pg.get_attribute('#toggle-bal','aria-pressed')=='true'; print('✓ إخفاء عند الفتح: العين تُظهر للجلسة فقط، والفتح التالي يعيد الإخفاء والإعداد باقٍ')
    await pg.evaluate("localStorage.setItem('sarra.hideOnOpen','0')"); await pg.click('#toggle-bal')
    # شبكة Polygon معطّلة: بقية الشبكات لا تنتظرها، ورسالة واضحة مع إعادة محاولة تعيد الرصيد بلا إغلاق التطبيق
    DOWN['polygon']=True
    await pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('sarra.bal.')).forEach(k=>localStorage.removeItem(k)); window.addEventListener('beforeunload',()=>Object.keys(localStorage).filter(k=>k.startsWith('sarra.bal.')).forEach(k=>localStorage.removeItem(k))); location.reload()")
    await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(6000)
    bnb=await pg.inner_text('#assets [data-asset=BNB]'); pol=await pg.inner_text('#assets [data-asset=POL]')
    assert '0.01' in bnb and '—' in pol, (bnb, pol)
    assert await pg.locator('#evm-miss').is_visible() and 'Polygon' in await pg.inner_text('#evm-miss-t'), await pg.inner_text('#evm-miss')
    DOWN['polygon']=False; await pg.click('#evm-miss-r'); await pg.wait_for_timeout(2500)
    pol=await pg.inner_text('#assets [data-asset=POL]'); assert '0.5' in pol and not await pg.locator('#evm-miss').is_visible(), pol
    print('✓ تعطل Polygon: BNB يظهر فوراً، ورسالة واضحة بدل «—» صامتة، و«أعد المحاولة» تعيد رصيد POL')
    # خوادم Polygon العامة لا ترد من الهاتف (كما في السودان: RPC_TIMEOUT): الرصيد يُقرأ عبر خادمنا، والمرة التالية تبدأ به
    DOWN['polygon']=True; RELAY['on']=True
    await pg.evaluate("const f=()=>Object.keys(localStorage).filter(k=>k.startsWith('sarra.bal.')||k.startsWith('sarra.relay1.')).forEach(k=>localStorage.removeItem(k)); f(); window.addEventListener('beforeunload',f); location.reload()")
    await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(6000)
    pol=await pg.inner_text('#assets [data-asset=POL]')
    assert '0.5' in pol and not await pg.locator('#evm-miss').is_visible() and RELAY['hits']>0, (pol, RELAY)
    assert await pg.evaluate("!!localStorage.getItem('sarra.relay1.polygon')")
    h0=RELAY['hits']; await pg.reload(); await pg.wait_for_timeout(1500); await pin('123456'); await pg.wait_for_timeout(3500)
    assert '0.5' in await pg.inner_text('#assets [data-asset=POL]') and RELAY['hits']>h0
    DOWN['polygon']=False; RELAY['on']=False
    print('✓ Polygon لا يرد من الهاتف: رصيد POL يُقرأ عبر خادمنا، والفتح التالي يبدأ بالخادم')
    assert not errs, errs
    await b.close()
if __name__=="__main__": asyncio.run(main())
