# بدون عنوان عقد LI.FI الرسمي على ترون: النقل من ترون يُرفض قبل أي طلب أو توقيع (لا نثق بعقد يرسله الخادم)
import asyncio, sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
import run_evm as E
from playwright.async_api import async_playwright
S=sys.argv[1]
Q=[]
async def main():
  async with async_playwright() as pw:
    b=await pw.chromium.launch(); pg=await b.new_page(viewport={'width':360,'height':780}); E.PG.append(pg)
    errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
    await pg.route('**/v1/accounts/**', lambda r: r.fulfill(json={'data':[]}))
    await pg.route('https://api.coingecko.com/**', lambda r: r.fulfill(json={}))
    async def lifi(route): Q.append(route.request.url); await route.fulfill(status=404, json={})
    await pg.route('https://li.quest/**', lifi)
    for host in ['bsc-dataseed.bnbchain.org','bsc-rpc.publicnode.com','ethereum-rpc.publicnode.com','polygon-bor-rpc.publicnode.com','eth.drpc.org','polygon.drpc.org']:
      await pg.route(f'https://{host}/**', E.rpc); await pg.route(f'https://{host}', E.rpc)
    await pg.goto('file://'+S+'/index.html')
    async def pin(d):
      for c in d: await pg.click(f'#keypad button:text-is("{c}")')
      await pg.wait_for_timeout(2500)
    await pg.click('[data-go=create]'); await pg.click('#reveal'); _qw=await pg.eval_on_selector_all('#words .mono','e=>e.map(x=>x.textContent)'); await pg.check('#agree'); await pg.click('#backup-next'); await pg.evaluate("ws=>document.querySelectorAll('#quiz [data-q]').forEach(r=>[...r.querySelectorAll('.chip')].find(b=>b.textContent===ws[+r.dataset.q]).click())", _qw); await pg.click('#quiz-ok')
    await pin('123456'); await pin('123456'); await pg.wait_for_timeout(2500); await pg.click('#intro-ok'); await pg.wait_for_timeout(2000)
    await pg.click('#act-bridge'); await pg.wait_for_timeout(800)
    assert await pg.get_attribute('#br-from [data-net=tron]','aria-selected')=='true'
    await pg.fill('#br-amt','10'); await pg.click('#br-quote-btn'); await pg.wait_for_timeout(600)
    assert 'متوقف مؤقتاً' in await pg.inner_text('#br-err'), await pg.inner_text('#br-err')
    assert not Q, Q
    print('✓ النقل من ترون بلا عقد مثبّت: يُرفض برسالة واضحة ولا يُطلب عرض من LI.FI')
    assert not errs, errs
    print('أخطاء JavaScript: لا يوجد')
    await b.close()
asyncio.run(main())
