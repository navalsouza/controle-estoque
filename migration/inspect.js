/* Conferência de exportações do Estoque. Somente leitura; não modifica lotes ou movimentos. */
(function(root){'use strict';
const norm=x=>String(x??'').trim(),fail=m=>{throw Error(m)};
function rows(sheet,required){if(!Array.isArray(sheet)||!Array.isArray(sheet[0]))fail('Tabela ausente.');const h=sheet[0].map(norm);if(new Set(h.filter(Boolean)).size!==h.filter(Boolean).length)fail('Cabeçalho duplicado.');for(const k of required)if(!h.includes(k))fail('Coluna ausente: '+k);return sheet.slice(1).filter(r=>Array.isArray(r)&&r.some(x=>x!==''&&x!=null)).map(r=>Object.fromEntries(h.filter(Boolean).map(k=>[k,r[h.indexOf(k)]])))}
const num=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0)fail('Número inválido: '+k+'; exporte valores numéricos, não texto formatado.');return v};
const index=(a,k)=>{const m=new Map();for(const r of a){const id=norm(r[k]);if(!id||m.has(id))fail('ID ausente ou repetido: '+k);m.set(id,r)}return m};
function inspect(t){
 const products=rows(t.Produtos,['ID','Produto','Unidade','EstoqueMinimo','Ativo','EstoqueIdeal','Categoria','CodigoBarras']);
 const lots=rows(t.Lotes,['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm']);
 const movements=rows(t.Movimentacoes,['ID','DataHora','Tipo','ProdutoID','Quantidade','PrecoUnitario','ValorTotal','Detalhe']);
 const reimbursements=rows(t.Reembolsos,['ID','GrupoID','ProdutoID','Quantidade','ValorTotal','Status','MovimentoID']);
 const p=index(products,'ID'),l=index(lots,'ID'),m=index(movements,'ID');index(reimbursements,'ID');
 const totals=new Map([...p.keys()].map(k=>[k,{quantity:0,value:0}]));
 for(const r of lots){const k=norm(r.ProdutoID);if(!p.has(k))fail('Lote sem produto.');const q=num(r.QuantidadeAtual,'QuantidadeAtual'),initial=num(r.QuantidadeInicial,'QuantidadeInicial'),price=num(r.PrecoUnitario,'PrecoUnitario');if(q>initial)fail('Lote com quantidade superior à inicial.');const z=totals.get(k);z.quantity+=q;z.value+=q*price;}
 const warnings=[];
 for(const r of movements)if(!p.has(norm(r.ProdutoID)))warnings.push('Movimento histórico sem produto no cadastro atual: '+norm(r.ID));
 for(const r of reimbursements)if(norm(r.MovimentoID)&&!m.has(norm(r.MovimentoID)))warnings.push('Reembolso sem movimento correspondente: '+norm(r.ID));
 return {products:products.length,lots:l.size,movements:m.size,reimbursements:reimbursements.length,inventoryValueCents:Math.round([...totals.values()].reduce((n,x)=>n+x.value,0)*100),balances:[...totals].map(([productId,z])=>({productId,quantity:z.quantity,valueCents:Math.round(z.value*100)})),warnings};
}
root.EstoqueMigration={inspect};
})(globalThis);
