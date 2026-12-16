(function(root){'use strict';
// Read-only financial presentation; amounts are integer cents, never floating-point currency.
const fields=['purchases','businessConsumption','reimbursableConsumption','personalConsumption','reimbursementsReceived','pendingReimbursements','entries','exits','unclassifiedConsumption','otherMovements'];
const optional=new Set(['unclassifiedConsumption','otherMovements']);
function integer(v){if(!Number.isSafeInteger(v)||v<0)throw Error('Valor financeiro inválido ou ausente.');return v}
function add(a,b){return integer(integer(a)+integer(b))}
function combine(report,month){
 if(report?.scope!=='all'||report.month!==month||!report.legacy||report.newOnly!==false)throw Error('Relatório administrativo completo indisponível.');
 const result={};for(const key of fields){const a=optional.has(key)?report[key]??0:report[key],b=optional.has(key)?report.legacy[key]??0:report.legacy[key];result[key]=add(a,b)}
 result.totalConsumption=['businessConsumption','reimbursableConsumption','personalConsumption','unclassifiedConsumption'].reduce((n,k)=>add(n,result[k]),0);
 return result;
}
function inventory(products,classify){
 if(!Array.isArray(products))throw Error('Estoque indisponível.');
 let value=0,inactiveValue=0,active=0,critical=0,restock=0;const categories=new Map(),seen=new Set();
 for(const p of products){
  if(!p||typeof p.id!=='string'||seen.has(p.id)||typeof p.active!=='boolean')throw Error('Cadastro de estoque inválido.');seen.add(p.id);
  const cost=integer(p.cost);integer(p.quantity);value=add(value,cost);
  if(!p.active)inactiveValue=add(inactiveValue,cost);
  else{active++;const s=classify(p);if(s==='faltando'||s==='muito-baixo')critical++;if(['faltando','muito-baixo','baixo'].includes(s))restock++}
  const category=String(p.category||'GERAL').trim()||'GERAL';categories.set(category,add(categories.get(category)||0,cost));
 }
 return {value,inactiveValue,active,critical,restock,categories:[...categories].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt-BR'))};
}
function previousMonth(month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||Number(month.slice(0,4))<2)throw Error('Competência inválida.');
 const [year,m]=month.split('-').map(Number);return String(m===1?year-1:year).padStart(4,'0')+'-'+String(m===1?12:m-1).padStart(2,'0');
}
function monthsEnding(month,count){
 if(![3,6,12].includes(count))throw Error('Período inválido.');
 previousMonth(month);const out=[month];while(out.length<count)out.unshift(previousMonth(out[0]));return out;
}
const trendFields=['purchases','totalConsumption','reimbursementsReceived','pendingReimbursements'];
function trend(reports,months){
 if(!Array.isArray(reports)||!Array.isArray(months)||reports.length!==months.length||!months.length||months.length>12||new Set(months).size!==months.length)throw Error('Série mensal incompleta.');
 return months.map((month,i)=>{const result=combine(reports[i],month);return {month,...Object.fromEntries(trendFields.map(k=>[k,result[k]]))}});
}
function consumptionRanking(rows,metric='cost',category=''){
 if(!Array.isArray(rows)||!['cost','movements'].includes(metric))throw Error('Ranking inválido.');
 const grouped=new Map();
 for(const r of rows){
  if(r.type!=='SAIDA'||(category&&r.category!==category))continue;
  if(typeof r.productId!=='string'||!r.productId||typeof r.name!=='string'||typeof r.category!=='string')throw Error('Produto inválido no histórico.');
  const cost=integer(r.cost),old=grouped.get(r.productId)||{id:r.productId,name:r.name,category:r.category,cost:0,movements:0};
  old.cost=add(old.cost,cost);old.movements=add(old.movements,1);grouped.set(r.productId,old);
 }
 return [...grouped.values()].sort((a,b)=>b[metric]-a[metric]||a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id)).slice(0,10);
}
function categoryShares(categories){
 if(!Array.isArray(categories))throw Error('Categorias inválidas.');
 const total=categories.reduce((sum,row)=>add(sum,row[1]),0);
 return categories.map(([name,value])=>({name,value,share:total?value/total:0}));
}
root.EstoqueDashboard={combine,inventory,previousMonth,monthsEnding,trend,trendFields,consumptionRanking,categoryShares};
})(globalThis);
