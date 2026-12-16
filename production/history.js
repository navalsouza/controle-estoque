(function(root){'use strict';
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const datePattern=/^\d{4}-\d{2}-\d{2}$/;
function prepare(moves,products,month){
 if(!Array.isArray(moves)||!Array.isArray(products)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Histórico inválido.');
 const catalog=new Map(products.map(p=>[p.id,p]));
 return moves.map((m,index)=>{
  if(!m||typeof m.date!=='string'||!datePattern.test(m.date)||!m.date.startsWith(month+'-')||typeof m.type!=='string'||typeof m.productId!=='string'||!Number.isSafeInteger(m.quantity)||!Number.isSafeInteger(m.cost))throw Error('Movimentação inválida ou fora da competência.');
  const p=catalog.get(m.productId);
  return {index,date:m.date,type:m.type,productId:m.productId,name:p?.name||m.productId,unit:p?.unit||'',category:p?.category||'',actor:typeof m.actor==='string'?m.actor:'',quantity:m.quantity,cost:m.cost};
 });
}
function filter(rows,{search='',type='',actor='',from='',to='',sort='new'}={}){
 if(from&&(!datePattern.test(from))||to&&(!datePattern.test(to))||from&&to&&from>to)throw Error('Confira o intervalo de datas.');
 const q=fold(search);
 return rows.filter(r=>(!type||r.type===type)&&(!actor||r.actor===actor)&&(!from||r.date>=from)&&(!to||r.date<=to)&&(!q||fold([r.name,r.productId,r.category,r.actor,r.type].join(' ')).includes(q))).sort((a,b)=>sort==='old'?a.date.localeCompare(b.date)||a.index-b.index:b.date.localeCompare(a.date)||b.index-a.index);
}
function summary(rows){
 let entries=0,exits=0,purchases=0,consumption=0,other=0;
 for(const r of rows){if(r.type==='ENTRADA'){entries++;purchases+=r.cost}else if(r.type==='SAIDA'){exits++;consumption+=r.cost}else other++;}
 if(!Number.isSafeInteger(purchases)||!Number.isSafeInteger(consumption))throw Error('Total excede limite.');
 return {count:rows.length,entries,exits,purchases,consumption,other};
}
function page(rows,number,size=25){
 if(!Number.isInteger(size)||size<1||size>100)throw Error('Tamanho de página inválido.');
 const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(pages,Math.max(1,Number.isInteger(number)?number:1));
 return {pages,current,items:rows.slice((current-1)*size,current*size)};
}
root.EstoqueHistory={prepare,filter,summary,page};
})(globalThis);
