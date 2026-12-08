/* Fixed, fictional staging fixture. Never import real data here. */
(function(root){'use strict';
function create(){
 const t={Produtos:[['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],['p-homologacao','Produto fictício de homologação','un',1,true,46000,46000,10,'TESTE','']],Lotes:[['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],['l-homologacao','p-homologacao',5,5,10,46000,'teste']],Movimentacoes:[['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe']],Reembolsos:[['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']]};
 return root.EstoqueFIFO.empty(root.EstoqueLegacy.importArchive(t),'2026-12-07')
}
function assertFiction(s){const ref=create();if(!s||s.schema!==1||s.cutover!==ref.cutover||JSON.stringify(s.archive)!==JSON.stringify(ref.archive))throw Error('Banco não contém exclusivamente a base fictícia.');if(!Array.isArray(s.events)||s.events.some(e=>e.type==='settle'?!(typeof e.reimbursementId==='string'&&s.events.some(x=>x.id===e.reimbursementId&&x.type==='exit'&&x.productId==='p-homologacao'&&x.purpose==='REIMBURSABLE')):e.productId!=='p-homologacao'||!(e.type==='exit'&&e.quantity===1000&&['BUSINESS','REIMBURSABLE'].includes(e.purpose)||e.type==='entry'&&e.quantity===5000&&e.unitCents===1000&&e.lotId===e.id)))throw Error('Operações incompatíveis com homologação.');root.EstoqueFIFO.replay(s);return s}
root.EstoqueStagingFixture={create,assertFiction};
})(globalThis);
