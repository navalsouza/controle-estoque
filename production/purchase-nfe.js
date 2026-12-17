(function(root){'use strict';
const ns='http://www.portalfiscal.inf.br/nfe';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
const children=(node,name)=>Array.from(node?.children||[]).filter(x=>x.localName===name&&x.namespaceURI===ns);
function one(node,name,required=true){const list=children(node,name);if(list.length>1||required&&list.length!==1)throw Error('Campo XML ausente ou repetido: '+name);return list[0]||null}
function field(node,name,required=true){const n=one(node,name,required);if(n?.children.length)throw Error('Campo XML inválido: '+name);return (n?.textContent||'').trim()}
function scaled(s,places){
 if(!/^\d{1,15}(?:\.\d{1,10})?$/.test(s))return null;
 const [a,b='']=s.split('.');if(/[1-9]/.test(b.slice(places)))return null;
 const n=BigInt(a)*10n**BigInt(places)+BigInt((b.slice(0,places)+'0'.repeat(places)).slice(0,places));
 return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null;
}
function parse(xml){
 if(typeof xml!=='string'||xml.length>2*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('XML muito grande ou não permitido.');
 const doc=new DOMParser().parseFromString(xml,'application/xml'),r=doc.documentElement;
 if(doc.getElementsByTagName('parsererror').length||r.namespaceURI!==ns||!['NFe','nfeProc'].includes(r.localName))throw Error('Selecione um XML de NF-e ou NFC-e.');
 const nfe=r.localName==='NFe'?r:one(r,'NFe'),info=one(nfe,'infNFe'),lines=children(info,'det');
 if(!lines.length||lines.length>100)throw Error('A nota precisa conter de 1 a 100 itens.');
 const seen=new Set();
 return lines.map(det=>{
  const index=det.getAttribute('nItem');if(!/^[1-9]\d{0,2}$/.test(index||'')||seen.has(index))throw Error('Numeração de item inválida.');seen.add(index);
  const p=one(det,'prod'),name=field(p,'xProd'),unit=field(p,'uCom'),barcode=field(p,'cEAN',false),rawQuantity=field(p,'qCom'),rawPrice=field(p,'vUnCom'),rawTotal=field(p,'vProd');
  if(!name||name.length>120||!unit||unit.length>30)throw Error('Descrição ou unidade inválida.');
  const quantity=scaled(rawQuantity,3),unitCents=scaled(rawPrice,2),total=scaled(rawTotal,2);
  const extras=['vFrete','vSeg','vDesc','vOutro'].some(k=>{const v=field(p,k,false);return v!==''&&scaled(v,2)!==0});
  const exact=quantity!==null&&quantity>0&&unitCents!==null&&total!==null&&Number.isSafeInteger(quantity*unitCents)&&Math.round(quantity*unitCents/1000)===total;
  return {index,name,unit,barcode:/^\d{8,14}$/.test(barcode)?barcode:'',rawQuantity,rawPrice,rawTotal,quantity,unitCents,total,review:extras||!exact};
 });
}
function match(line,products){
 const active=products.filter(p=>p.active);
 const code=line.barcode?active.filter(p=>String(p.barcode||'').trim()===line.barcode):[];
 const hits=code.length?code:active.filter(p=>normalize(p.name)===normalize(line.name)&&(!line.barcode||!String(p.barcode||'').trim()));
 if(hits.length!==1)return {product:null,reason:hits.length?'Mais de um cadastro correspondente':'Produto não localizado'};
 const p=hits[0];if(normalize(p.unit)!==normalize(line.unit))return {product:null,reason:'Unidade da nota diferente do cadastro'};
 return {product:p,reason:code.length?'Código de barras':'Nome exato'};
}
root.EstoquePurchaseNfe={parse,match};
})(globalThis);
