# ترميز ABI مبسّط لبيانات استدعاء LiFiDiamond في محاكيات الاختبار (جسر وتبديل)
def _w(x): return format(x, '064x')
def _a(a): return '0'*24 + a[2:].lower()
def _b(h):  # bytes/string ديناميكي
  n=len(h)//2; return _w(n) + h + '0'*((64 - len(h)%64)%64)
NON_EVM='0x11f111f111f111f111f111f111f111f111f111f1'
def bridge(asset, receiver, amount, chain, extra=''):
  # BridgeData: (bytes32,string,string,address,address,address,uint256,uint256,bool,bool) ثم bytes
  s1=_b('stargate'.encode().hex()); s2=_b('sarra-wallet'.encode().hex())
  head=['0'*64, _w(320), _w(320+len(s1)//2), '0'*64, _a(asset), _a(receiver), _w(amount), _w(chain), _w(0), _w(0)]
  tup=''.join(head)+s1+s2
  ex=_b(extra)
  return '0xdeadbeef' + _w(64) + _w(64+len(tup)//2) + tup + ex
def swap(receiver, min_out, frm, to, amount, extra=''):
  # swapTokensSingleV3ERC20ToERC20(bytes32,string,string,address,uint256,(address,address,address,address,uint256,bytes,bool))
  s1=_b('sarra-wallet'.encode().hex()); s2=_b('')
  dia='0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae'
  cd=_b(extra)
  tup=_a(dia)+_a(dia)+_a(frm)+_a(to)+_w(amount)+_w(224)+_w(1)+cd
  off1=192; off2=off1+len(s1)//2; off3=off2+len(s2)//2
  return '0x4666fc80' + '0'*64 + _w(off1) + _w(off2) + _a(receiver) + _w(min_out) + _w(off3) + s1 + s2 + tup
