(function(root){'use strict';
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
// Only explicit same-line name / quantity / unit / unit-price / total layouts.
function suggestion(line,p){
 const unit=normalize(p.unit),name=normalize(p.name);
 if(!unit||!name)return null;
 const prefix=line.match(/^(.+?)\s+(\d{1,9}(?:,\d{1,3})?)\s+([A-Za-zÀ-ÿ]{1,12})\s+(?:R\$\s*)?(\d{1,9},\d{2})\s+(?:R\$\s*)?(\d{1,9},\d{2})\s*$/);
 if(!prefix||normalize(prefix[1])!==name||normalize(prefix[3])!==unit)return null;
 const q=Math.round(Number(prefix[2].replace(',','.'))*1000),price=Math.round(Number(prefix[4].replace(',','.'))*100),total=Math.round(Number(prefix[5].replace(',','.'))*100);
 if(q<=0||!Number.isSafeInteger(q*price)||Math.round(q*price/1000)!==total)return null;
 return {quantity:q,unitCents:price,total};
}
function candidates(lines,products){
 const names=new Map();
 for(const p of products){if(!p.active)continue;const name=normalize(p.name);if(name.length<3)continue;if(!names.has(name))names.set(name,[]);names.get(name).push(p)}
 const result=[];
 for(const [name,rows] of names){
  if(rows.length!==1)continue;
  const hits=lines.filter(line=>(' '+normalize(line)+' ').includes(' '+name+' ')).slice(0,3);
  if(hits.length){const proposal=hits.length===1?suggestion(hits[0],rows[0]):null;result.push({productId:rows[0].id,lines:hits,proposal})}
 }
 return result.slice(0,100);
}
async function extract(file){
 if(file.size>20*1024*1024)throw Error('PDF maior que 20 MB.');
 const buffer=await file.arrayBuffer();
 if(!/^%PDF-\d\.\d/.test(new TextDecoder().decode(buffer.slice(0,16))))throw Error('Arquivo não possui assinatura PDF.');
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe'),id=crypto.randomUUID();
  frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';frame.hidden=true;
  let sent=false,finished=false,timer;
  function finish(err,lines){if(finished)return;finished=true;clearTimeout(timer);window.removeEventListener('message',onMessage);frame.remove();if(err)reject(err);else resolve(lines)}
  function onMessage(e){
   if(e.source!==frame.contentWindow||e.origin!=='null')return;
   if(e.data?.type==='stock-pdf-ready'&&!sent){sent=true;try{frame.contentWindow.postMessage({type:'stock-pdf-extract',id,buffer},'*',[buffer])}catch(err){finish(err)}return}
   if(e.data?.type!=='stock-pdf-result'||e.data.id!==id||!sent)return;
   if(e.data.error){finish(Error(String(e.data.error).slice(0,500)));return}
   const lines=e.data.lines;
   if(!Array.isArray(lines)||lines.length>50000||lines.some(x=>typeof x!=='string')||lines.reduce((n,x)=>n+x.length,0)>2000000){finish(Error('Resposta inválida do leitor.'));return}
   if(!lines.some(x=>x.trim())){finish(Error('PDF sem texto selecionável. Use XML ou entrada manual; OCR ainda não disponível.'));return}
   finish(null,lines);
  }
  window.addEventListener('message',onMessage);
  timer=setTimeout(()=>finish(Error('Leitor PDF indisponível. Tente XML ou entrada manual.')),90000);
  frame.src='/production/purchase-pdf-reader.html';document.body.append(frame);
 });
}
root.EstoquePurchasePdf={extract,candidates};
})(globalThis);
