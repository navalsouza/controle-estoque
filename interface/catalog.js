(function(root){'use strict';
const labels={'faltando':'Faltando','muito-baixo':'Muito baixo','baixo':'Baixo','normal':'Normal','excesso':'Excesso'};
function classify(p){const q=p.quantity,m=p.min,i=p.ideal;if(q<=0)return 'faltando';if(!(i>0))return 'normal';if(q<=m)return 'muito-baixo';if(q<i)return 'baixo';if(q<=i*1.30)return 'normal';return 'excesso'}
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function filter(products,query,status){const q=normalize(query);return products.filter(p=>[p.name,p.barcode,p.category].some(v=>normalize(v).includes(q))).filter(p=>status==='todos'||(status==='comprar'?['faltando','muito-baixo','baixo'].includes(classify(p)):classify(p)===status))}
function groups(products){const m=new Map();for(const p of products){const c=String(p.category||'GERAL').trim()||'GERAL';if(!m.has(c))m.set(c,[]);m.get(c).push(p)}return [...m.entries()].sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'))}
root.EstoqueCatalog={labels,classify,filter,groups};
})(globalThis);