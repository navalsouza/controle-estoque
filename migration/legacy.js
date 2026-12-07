/* Preservação de inventário legado; lotes órfãos não são excluídos nem usados.
 * Quantidades normalizadas em milésimos; preços unitários em centavos.
 * Não importa credenciais, não escreve na origem.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},clone=x=>JSON.parse(JSON.stringify(x));
const txt=x=>String(x??'').trim(),blank=x=>x==null||x==='';
const spec={Produtos:['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],Lotes:['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],Movimentacoes:['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe'],Reembolsos:['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']};
const id=x=>{const s=txt(x);check(s.length>0&&s.length<=160,'ID inválido.');return s};
const scaled=(v,f,k)=>{check(typeof v==='number'&&Number.isFinite(v)&&v>=0,'Número inválido: '+k);const n=Math.round(v*f);check(Number.isSafeInteger(n)&&Math.abs(n-v*f)<0.00001,'Precisão inválida: '+k);return n};
const qty=(v,k)=>scaled(v,1000,k),money=(v,k)=>scaled(v,100,k);
function dateSerial(v){check(typeof v==='number'&&Number.isFinite(v)&&v>0&&v<100000,'Data numérica inválida.');return v}
function rows(t,k){
 const a=t[k];check(Array.isArray(a)&&a.every(Array.isArray),'Aba ausente: '+k);const h=a[0]||[];check(spec[k].every((x,i)=>txt(h[i])===x),'Cabeçalho incompatível: '+k);
 const out=a.slice(1).filter(r=>r.some(x=>!blank(x))).map(r=>Object.fromEntries(spec[k].map((x,i)=>[x,r[i]??null])));
 const ids=out.map(r=>id(r.ID));check(new Set(ids).size===ids.length,'IDs duplicados: '+k);return out;
}
function importArchive(t){
 check(t&&typeof t==='object','Exportação inválida.');
 check(Object.keys(t).every(k=>Object.hasOwn(spec,k)),'Exportação deve conter apenas as quatro abas operacionais, sem usuários ou credenciais.');
 const p=rows(t,'Produtos'),l=rows(t,'Lotes'),m=rows(t,'Movimentacoes'),r=rows(t,'Reembolsos');
 const products=p.map(x=>{check(typeof x.Ativo==='boolean','Estado de produto inválido.');return {id:id(x.ID),name:txt(x.Produto),unit:txt(x.Unidade),active:x.Ativo,min:qty(x.EstoqueMinimo,'mínimo'),ideal:qty(x.EstoqueIdeal,'ideal'),category:txt(x.Categoria),barcode:txt(x.CodigoBarras)}});
 check(products.every(x=>x.name&&x.unit),'Produto sem nome ou unidade.');
 const ids=new Set(products.map(x=>x.id)),moves=new Set(m.map(x=>id(x.ID))),warnings=[],lots=[],quarantine=[];
 for(const x of l){const z={id:id(x.ID),productId:id(x.ProdutoID),initial:qty(x.QuantidadeInicial,'quantidade inicial'),remaining:qty(x.QuantidadeAtual,'quantidade atual'),unitCents:money(x.PrecoUnitario,'preço'),createdSerial:dateSerial(x.CriadoEm)};
 check(z.remaining<=z.initial,'Saldo superior à entrada.');
 if(!ids.has(z.productId)){quarantine.push(z);warnings.push({kind:'orphan-lot',id:z.id,positive:z.remaining>0})}else lots.push(z);
 }
 for(const x of m){if(!ids.has(txt(x.ProdutoID)))warnings.push({kind:'historical-product-missing',id:id(x.ID)});}
 for(const x of r){if(!moves.has(txt(x.MovimentoID)))warnings.push({kind:'reimbursement-movement-missing',id:id(x.ID)});}
 const value=a=>Math.round(a.reduce((n,x)=>n+x.remaining*x.unitCents/1000,0));
 return {schema:'estoque-legacy-v1',raw:clone(t),products,lots,quarantine,warnings,counts:{products:p.length,lots:l.length,movements:m.length,reimbursements:r.length},inventoryCents:value(lots),quarantineCents:value(quarantine)};
}
root.EstoqueLegacy={importArchive};
})(globalThis);
