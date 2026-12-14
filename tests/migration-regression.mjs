import assert from 'node:assert/strict';
import '../migration/legacy.js';
import '../migration/fifo.js';
const L=globalThis.EstoqueLegacy,F=globalThis.EstoqueFIFO;
const raw={
 Produtos:[['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],['p1','TESTE','un',1,true,45000,45000,10,'TESTE','']],
 Lotes:[['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],['l1','p1',5,5,2,45000,'TESTE'],['l2','p1',3,3,4,45001,'TESTE'],['l3','ausente',1,1,9,45001,'TESTE']],
 Movimentacoes:[['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe']],
 Reembolsos:[['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']]
};
const a=L.importArchive(raw);
assert.equal(a.inventoryCents,2200);
assert.equal(a.quarantineCents,900);
assert.equal(a.quarantine.length,1);
const s=F.empty(a,'2026-12-13');
const event={id:'e1',date:'2026-12-13',type:'exit',productId:'p1',quantity:6000,actor:'TESTE',purpose:'REIMBURSABLE'};
const next=F.apply(s,event);
assert.equal(F.replay(next).balances[0].quantity,2000);
assert.equal(F.replay(next).moves[0].cost,1400);
assert.equal(F.replay(next).reimbursements[0].cost,1400);
assert.deepEqual(F.apply(next,event),next);
assert.throws(()=>F.apply(next,{...event,id:'e2',quantity:3000}),/insuficiente/);
assert.equal(F.report(next,'2026-12-13','2026-12-13').pendingNewReimbursements,1400);
assert.equal(F.replay(s).balances[0].quantity,8000);
console.log('10 verificações de migração e FIFO concluídas.');
