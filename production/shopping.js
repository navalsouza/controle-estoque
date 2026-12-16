(function(root){'use strict';
const safe=n=>Number.isSafeInteger(n)&&n>=0;
const priorities={faltando:0,'muito-baixo':1,baixo:2};
function build(products,classify){
 if(!Array.isArray(products))throw Error('Estoque indisponível.');
 const rows=[],seen=new Set();
 for(const p of products){
  if(!p||typeof p.id!=='string'||seen.has(p.id)||typeof p.active!=='boolean')throw Error('Cadastro inválido.');
  seen.add(p.id);if(!p.active)continue;
  if(![p.quantity,p.min,p.ideal].every(safe)||typeof p.name!=='string'||typeof p.unit!=='string')throw Error('Saldo ou limite inválido.');
  const priority=classify(p);if(!Object.hasOwn(priorities,priority))continue;
  const target=Math.max(p.ideal,p.min)||null;
  const suggested=target===null?0:Math.max(0,target-p.quantity);
  // Current FIFO balance value / current quantity is a reference, not a supplier quote.
  const last=p.lastPurchase,valid=last&&safe(last.unitCents)&&last.unitCents>0&&/^\d{4}-\d{2}-\d{2}$/.test(last.date)&&['legacy','current'].includes(last.source);
  const price=valid?last.unitCents/1000:safe(p.cost)&&p.cost>0&&p.quantity>0?p.cost/p.quantity:null;const priceSource=valid?'last':price===null?'unknown':'average';
  rows.push({id:p.id,name:p.name,category:String(p.category||'GERAL').trim()||'GERAL',unit:p.unit,quantity:p.quantity,target,suggested,priority,price,priceSource,priceDate:valid?last.date:null,manualPrice:null,adjustedTarget:p.ideal>0&&p.ideal<p.min});
 }
 return rows.sort((a,b)=>priorities[a.priority]-priorities[b.priority]||a.category.localeCompare(b.category,'pt-BR')||a.name.localeCompare(b.name,'pt-BR'));
}
function estimate(row,quantity){
 if(!safe(quantity)||quantity<=0)throw Error('Quantidade inválida.');
 const price=row.manualPrice??row.price;if(price===null)return null;
 const cost=Math.round(quantity*price);if(!safe(cost))throw Error('Estimativa excede limite.');return cost;
}
function selected(rows,selection){
 const list=[];let known=0,unknown=0;
 for(const row of rows){if(!selection.has(row.id))continue;const q=selection.get(row.id),cost=estimate(row,q);
 if(cost===null)unknown++;else{known+=cost;if(!safe(known))throw Error('Total excede limite.')}
 list.push({...row,buy:q,estimate:cost});}
 return {list,known,unknown};
}
function message(list,qty){
 const groups=new Map();for(const r of list){if(!groups.has(r.category))groups.set(r.category,[]);groups.get(r.category).push(r)}
 const clean=s=>String(s).replace(/[\r\n\t]+/g,' ').trim();
 return ['Lista de compras — Quiosque',...Array.from(groups,([category,items])=>'\n'+clean(category)+'\n'+items.map(r=>'- '+clean(r.name)+': '+qty(r.buy)+' '+clean(r.unit)).join('\n'))].join('\n');
}
function source(row){return row.manualPrice!=null?'Preço manual':row.priceSource==='last'?'Última entrada positiva: '+row.priceDate.split('-').reverse().join('/'):row.priceSource==='average'?'Custo médio atual':'Sem referência'}
root.EstoqueShopping={build,estimate,selected,message,source};
})(globalThis);
