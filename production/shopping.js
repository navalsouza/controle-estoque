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
  const target=p.ideal>0?p.ideal:p.min>0?p.min:null;
  const suggested=target===null?0:Math.max(0,target-p.quantity);
  // Current FIFO balance value / current quantity is a reference, not a supplier quote.
  const price=safe(p.cost)&&p.cost>0&&p.quantity>0?p.cost/p.quantity:null;
  rows.push({id:p.id,name:p.name,category:String(p.category||'GERAL').trim()||'GERAL',unit:p.unit,quantity:p.quantity,target,suggested,priority,price});
 }
 return rows.sort((a,b)=>priorities[a.priority]-priorities[b.priority]||a.category.localeCompare(b.category,'pt-BR')||a.name.localeCompare(b.name,'pt-BR'));
}
function estimate(row,quantity){
 if(!safe(quantity)||quantity<=0)throw Error('Quantidade inválida.');
 if(row.price===null)return null;
 const cost=Math.round(quantity*row.price);if(!safe(cost))throw Error('Estimativa excede limite.');return cost;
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
root.EstoqueShopping={build,estimate,selected,message};
})(globalThis);
