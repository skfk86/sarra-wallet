// TronWeb وهمي لاختبار الواجهة
(function(){
  var ADDR='TQ7mZ4bR8xLkP2vN9cW3jH5sD6fGa19xKf';
  window.__sent=[];
  function TW(conf){ this.conf=conf; var self=this;
    this.trx={ getBalance: async()=>50000000, sendTransaction: async(to,amt)=>{window.__sent.push(['TRX',to,amt]);return {result:true,txid:'trx'+window.__sent.length}},
      getTransactionInfo: async(id)=>({id:id,receipt:{result:'SUCCESS'}}),
      sign: async(tx)=>Object.assign({},tx,{signature:['ab']}),
      sendRawTransaction: async(tx)=>{ if(window.__dropBroadcast){ window.__dropBroadcast=false; throw new Error('network'); } window.__sent.push(tx.__p); return {result:true,txid:tx.txID}; } };
    this.transactionBuilder={
      triggerSmartContract: async(addr,fn,o,params)=>({result:{result:true},transaction:{txID:'usdt'+(window.__sent.length+1),__p:['USDT',params[0].value,params[1].value]}}),
      sendTrx: async(to,amt)=>({txID:'trx'+(window.__sent.length+1),__p:['TRX',to,amt]}) };
    this.address={toHex:(a)=>'41'+Array.from(String(a).slice(1,21)).map(c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join(''),fromHex:(h)=>h};
  }
  TW.prototype.setAddress=function(){};
  function C(){ return {
    balanceOf:()=>({call:async()=>'125500000'}),
    transfer:(to,v)=>({send:async()=>{window.__sent.push(['USDT',to,v]);return 'usdt'+window.__sent.length}})
  }; }
  TW.prototype.contract=function(abi,addr){ var c=C(); c.at=async()=>C(); return c; };
  TW.isAddress=(a)=>/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
  TW.createRandom=()=>({mnemonic:{phrase:'river smile cotton eagle harvest lamp orbit velvet sand thunder maple quiet'}});
  TW.fromMnemonic=()=>({address:ADDR,privateKey:'0x'+'ab'.repeat(32)});
  window.TronWeb={TronWeb:TW};
})();
