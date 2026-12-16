(function(root){'use strict';
// Server history has no stable event IDs. Compare the multiplicity of identical records,
// not array indexes or timestamps. First reading establishes a baseline, never an alert.
function monthNow(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(date);
 return parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;
}
function snapshot(moves,month){
 if(!Array.isArray(moves)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Histórico indisponível.');
 const counts=new Map();
 for(const m of moves){
  if(!m||typeof m.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(m.date)||!m.date.startsWith(month+'-')||typeof m.type!=='string'||typeof m.productId!=='string'||!Number.isSafeInteger(m.quantity)||!Number.isSafeInteger(m.cost))throw Error('Movimentação inválida.');
  const key=JSON.stringify([m.date,m.type,m.productId,m.quantity,m.cost,m.actor??null,m.purpose??null]);
  const item=counts.get(key);counts.set(key,{count:(item?.count||0)+1,type:m.type});
 }
 return {month,counts};
}
function compare(previous,current){
 if(!previous||previous.month!==current.month)return {baseline:current,entries:0,exits:0,other:0,total:0,initial:true};
 const merged=new Map(previous.counts);let entries=0,exits=0,other=0;
 for(const [key,item] of current.counts){
  const old=merged.get(key)?.count||0,delta=Math.max(0,item.count-old);
  if(delta){if(item.type==='ENTRADA')entries+=delta;else if(item.type==='SAIDA')exits+=delta;else other+=delta;merged.set(key,item)}
 }
 return {baseline:{month:current.month,counts:merged},entries,exits,other,total:entries+exits+other,initial:false};
}
root.EstoqueNotifications={monthNow,snapshot,compare};
})(globalThis);
