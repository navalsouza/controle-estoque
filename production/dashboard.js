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
root.EstoqueDashboard={combine,inventory,previousMonth};
})(globalThis);
