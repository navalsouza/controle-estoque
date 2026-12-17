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
 const noteId=info.getAttribute('Id')||'';
 if(!/^NFe\d{44}$/.test(noteId))throw Error('XML sem chave de acesso de 44 dígitos no identificador da nota.');
 if(!lines.length||lines.length>100)throw Error('A nota precisa conter de 1 a 100 itens.');
 const seen=new Set();
 return lines.map(det=>{
  const index=det.getAttribute('nItem');if(!/^[1-9]\d{0,2}$/.test(index||'')||seen.has(index))throw Error('Numeração de item inválida.');seen.add(index);
  const p=one(det,'prod'),name=field(p,'xProd'),unit=field(p,'uCom'),barcode=field(p,'cEAN',false),rawQuantity=field(p,'qCom'),rawPrice=field(p,'vUnCom'),rawTotal=field(p,'vProd');
  if(!name||name.length>120||!unit||unit.length>30)throw Error('Descrição ou unidade inválida.');
  const quantity=scaled(rawQuantity,3),unitCents=scaled(rawPrice,2),total=scaled(rawTotal,2);
  const extras=['vFrete','vSeg','vDesc','vOutro'].some(k=>{const v=field(p,k,false);return v!==''&&scaled(v,2)!==0});
  const exact=quantity!==null&&quantity>0&&unitCents!==null&&total!==null&&Number.isSafeInteger(quantity*unitCents)&&Math.round(quantity*unitCents/1000)===total;
  return {noteKey:noteId.slice(3),index,name,unit,barcode:/^\d{8,14}$/.test(barcode)?barcode:'',rawQuantity,rawPrice,rawTotal,quantity,unitCents,total,review:extras||!exact};
 });
}
function compatible(line,p){
 return !!p?.active&&normalize(p.unit)===normalize(line.unit)&&(!line.barcode||!String(p.barcode||'').trim()||String(p.barcode).trim()===line.barcode);
}
function match(line,products,aliases={}){
 const active=products.filter(p=>p.active);
 const code=line.barcode?active.filter(p=>String(p.barcode||'').trim()===line.barcode):[];
 const hits=code.length?code:active.filter(p=>normalize(p.name)===normalize(line.name)&&(!line.barcode||!String(p.barcode||'').trim()));
 if(hits.length>1)return {product:null,reason:'Mais de um cadastro correspondente'};
 if(hits.length===1){
  const p=hits[0];if(!compatible(line,p))return {product:null,reason:'Unidade da nota diferente do cadastro'};
  return {product:p,reason:code.length?'Código de barras':'Nome exato'};
 }
 const learned=line.aliasRef&&aliases[line.aliasRef],p=active.find(p=>p.id===learned);
 if(learned&&compatible(line,p))return {product:p,reason:'Associação aprendida',learned:true};
 return {product:null,reason:'Produto não localizado',canLearn:true};
}
async function aliasReference(line){
 if(!/^\d{44}$/.test(line.noteKey)||!root.crypto?.subtle)throw Error('Identificador da nota indisponível.');
 const supplier=line.noteKey.slice(6,20);
 const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['estoque-nfe-alias-v1',supplier,normalize(line.name),normalize(line.unit),line.barcode])));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function aliasStorageKey(accountKey){
 return typeof accountKey==='string'&&/^estoque\.production\.preferences\.v1\.[a-f0-9]{64}$/.test(accountKey)?'estoque.production.nfe-aliases.v1.'+accountKey.slice(-64):null;
}
function readAliases(storage,accountKey){
 const key=aliasStorageKey(accountKey);if(!key||!storage)return {};
 try{const value=JSON.parse(storage.getItem(key));if(!value||typeof value!=='object'||Array.isArray(value))return {};
 return Object.fromEntries(Object.entries(value).filter(([k,v])=>validRef(k)&&typeof v==='string'&&v.length>0&&v.length<=120).slice(0,1000))}catch{return {}}
}
function saveAlias(storage,accountKey,line,product,products){
 const key=aliasStorageKey(accountKey),m=match(line,products);
 if(!key||!storage||!validRef(line.aliasRef)||!m.canLearn||!products.includes(product)||!compatible(line,product))throw Error('Associação indisponível ou incompatível.');
 const aliases=readAliases(storage,accountKey);
 if(!Object.hasOwn(aliases,line.aliasRef)&&Object.keys(aliases).length>=1000)throw Error('Limite local de associações atingido.');
 aliases[line.aliasRef]=product.id;storage.setItem(key,JSON.stringify(aliases));
}
function removeAlias(storage,accountKey,ref){
 const key=aliasStorageKey(accountKey);if(!key||!storage||!validRef(ref))throw Error('Associação indisponível.');
 const aliases=readAliases(storage,accountKey);delete aliases[ref];storage.setItem(key,JSON.stringify(aliases));
}
const ledgerKey='estoque.production.nfe-item-markers.v1';
const validRef=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
async function reference(line){
 if(!/^\d{44}$/.test(line.noteKey)||!/^[1-9]\d{0,2}$/.test(line.index)||!root.crypto?.subtle)throw Error('Identificador da nota indisponível.');
 const digest=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode('estoque-nfe-v1:'+line.noteKey+':'+line.index));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
function readLedger(storage){
 if(!storage)throw Error('Proteção local de notas indisponível.');
 const raw=storage.getItem(ledgerKey);if(raw===null)return {};
 const obj=JSON.parse(raw);
 if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.entries(obj).some(([k,v])=>!validRef(k)||!v||typeof v.requestId!=='string'||!['pending','confirmed'].includes(v.state)))throw Error('Registro local de notas inválido. Confira o histórico antes de importar.');
 return obj;
}
function reserve(storage,refs,requestId){
 if(!Array.isArray(refs)||!refs.length||refs.length>100||new Set(refs).size!==refs.length||!refs.every(validRef)||typeof requestId!=='string'||!requestId)throw Error('Referências da nota inválidas.');
 const ledger=readLedger(storage);
 for(const ref of refs)if(ledger[ref]&&ledger[ref].requestId!==requestId)throw Error('Item da nota já registrado ou com envio anterior pendente neste navegador.');
 for(const ref of refs)if(!ledger[ref])ledger[ref]={requestId,state:'pending'};
 storage.setItem(ledgerKey,JSON.stringify(ledger));
}
function confirmRefs(storage,refs,requestId){
 const ledger=readLedger(storage);
 for(const ref of refs)if(!ledger[ref]||ledger[ref].requestId!==requestId)throw Error('Marcador da nota indisponível.');
 for(const ref of refs)ledger[ref].state='confirmed';
 storage.setItem(ledgerKey,JSON.stringify(ledger));
}
root.EstoquePurchaseNfe={parse,match,compatible,aliasReference,readAliases,saveAlias,removeAlias,reference,readLedger,reserve,confirmRefs};
})(globalThis);
