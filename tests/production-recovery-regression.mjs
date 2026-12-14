import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {restore} from '../server/restore-recovery.mjs';
const raw={
 Produtos:[['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],['p1','Produto teste','un',1,true,45000,45000,10,'Teste','']],
 Lotes:[['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],['l1','p1',5,5,2,45000,'Teste']],
 Movimentacoes:[['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe']],
 Reembolsos:[['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']]
};
const F=globalThis.EstoqueFIFO,state=F.apply(F.empty(globalThis.EstoqueLegacy.importArchive(raw),'2026-12-14'),{id:'e1',date:'2026-12-14',type:'exit',productId:'p1',quantity:1000,actor:'Teste',purpose:'BUSINESS'});
const backup={format:'estoque-producao-recuperacao-v1',stock:{format:'estoque-producao-estoque-v1',revision:1,state},users:[{subject:'a',username:'Administrador',role:'admin',active:1,reimbursable:0,permissions:{},revision:0},{subject:'b',username:'Teste',role:'usuario',active:0,reimbursable:1,permissions:{estoque:true},revision:3}],photos:{format:'estoque-producao-fotos-v1',events:[{id:'photo1',productId:'p1',version:1,jpeg:null,actor:'Administrador',date:'2026-12-14'}]}};
const wrap=b=>({format:'estoque-producao-envelope-v1',hash:createHash('sha256').update(JSON.stringify(b)).digest('hex'),backup:b});
const dir=mkdtempSync(join(tmpdir(),'estoque-restore-')),file=join(dir,'recovery.sqlite'),bad=join(dir,'bad.sqlite');
try{
 const envelope=wrap(backup),r=restore(envelope,file);assert.equal(r.integrity,'ok');assert.equal(r.users,2);assert.equal(r.photos,1);
 const db=new DatabaseSync(file);try{
  assert.equal(db.prepare('SELECT environment FROM stock_environment').get().environment,'recovery');
  const s=db.prepare('SELECT payload,revision FROM stock_state').get();assert.equal(s.revision,1);assert.equal(F.replay(JSON.parse(s.payload)).balances[0].quantity,4000);
  assert.equal(db.prepare("SELECT revision FROM stock_users WHERE subject='b'").get().revision,3);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM stock_photo_events").get().n,1);
  assert.throws(()=>db.exec("DELETE FROM stock_users"));assert.throws(()=>db.exec("DELETE FROM stock_photo_events"));
  assert.throws(()=>db.exec("UPDATE stock_environment SET environment='production'"));
 }finally{db.close()}
 const before=readFileSync(file);assert.throws(()=>restore(envelope,file));assert.deepEqual(readFileSync(file),before);
 assert.throws(()=>restore({...envelope,hash:'wrong'},bad));assert.equal(existsSync(bad),false);
 const invalid=structuredClone(backup);invalid.photos.events[0].productId='missing';assert.throws(()=>restore(wrap(invalid),bad));assert.equal(existsSync(bad),false);
 const noAdmin=structuredClone(backup);noAdmin.users[0].active=0;assert.throws(()=>restore(wrap(noAdmin),bad));assert.equal(existsSync(bad),false);
 console.log('Recuperação executada em SQLite separado: saldo, histórico, usuários, mídia, integridade e proteção contra sobrescrita confirmados.');
}finally{rmSync(dir,{recursive:true,force:true})}
