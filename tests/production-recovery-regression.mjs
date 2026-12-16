import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {restore} from '../server/restore-recovery.mjs';
import {exportRecovery,buildRecoverySql} from '../server/recovery-d1-export.mjs';
import {verifyRecovery,queries} from '../server/recovery-d1-verify.mjs';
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
 const sqlFile=join(dir,'recovery.sql');
 const exported=exportRecovery(envelope,sqlFile);assert.equal(exported.hash,envelope.hash);
 const sql=readFileSync(sqlFile,'utf8');
 const target=new DatabaseSync(':memory:');
 try{
  target.exec(sql);
  const row=target.prepare('SELECT revision,payload FROM stock_state').get();
  assert.deepEqual(JSON.parse(row.payload),state);assert.equal(row.revision,1);
  const accounts=target.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject').all().map(u=>({...u,permissions:JSON.parse(u.permissions)}));
  assert.deepEqual(accounts,backup.users);
  const photos=target.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq').all().map(p=>({...p}));
  assert.deepEqual(photos,backup.photos.events);
  const result=queries.map(q=>({success:true,results:target.prepare(q).all()}));
  assert.equal(verifyRecovery(envelope,result).hash,envelope.hash);
  for(const mutate of [
   x=>{x[0].results[0].environment='production'},
   x=>{x[1].results[0].revision++},
   x=>{x[2].results[1].permissions='{}'},
   x=>{x[3].results=[]},
   x=>{x[2].success=false},
   x=>{x.pop()}
  ]){
   const corrupt=structuredClone(result);mutate(corrupt);
   assert.throws(()=>verifyRecovery(envelope,corrupt));
  }
  assert.throws(()=>verifyRecovery({...envelope,hash:'bad'},result));
  assert.equal(target.prepare('SELECT environment FROM stock_environment').get().environment,'recovery');
  assert.throws(()=>target.exec(sql));
  assert.throws(()=>target.exec("UPDATE stock_environment SET environment='production'"));
  assert.equal(target.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{target.close()}
 const protectedDb=new DatabaseSync(':memory:');
 try{
  protectedDb.exec("CREATE TABLE stock_environment(id INTEGER PRIMARY KEY,environment TEXT); INSERT INTO stock_environment VALUES(1,'production');");
  assert.throws(()=>protectedDb.exec(sql));
  assert.equal(protectedDb.prepare('SELECT environment FROM stock_environment').get().environment,'production');
  assert.equal(protectedDb.prepare("SELECT COUNT(*) AS n FROM sqlite_schema WHERE name='stock_state'").get().n,0);
 }finally{protectedDb.close()}
 // Exercise transport of a large UTF-8 value independently of the recovery validator.
 const bigSource=new DatabaseSync(':memory:'),bigTarget=new DatabaseSync(':memory:');
 try{
  bigSource.exec(sql);
  const large=JSON.stringify({transportTest:"açúcar 🍓 ' ".repeat(16000)});
  bigSource.prepare('UPDATE stock_state SET payload=? WHERE id=1').run(large);
  const bigSql=buildRecoverySql(bigSource);
  assert.ok(bigSql.split('\n').every(line=>Buffer.byteLength(line)<100000));
  bigTarget.exec(bigSql);
  assert.equal(bigTarget.prepare('SELECT payload FROM stock_state').get().payload,large);
 }finally{bigSource.close();bigTarget.close()}
 assert.throws(()=>exportRecovery(envelope,sqlFile));
 const before=readFileSync(file);assert.throws(()=>restore(envelope,file));assert.deepEqual(readFileSync(file),before);
 assert.throws(()=>restore({...envelope,hash:'wrong'},bad));assert.equal(existsSync(bad),false);
 const invalid=structuredClone(backup);invalid.photos.events[0].productId='missing';assert.throws(()=>restore(wrap(invalid),bad));assert.equal(existsSync(bad),false);
 const noAdmin=structuredClone(backup);noAdmin.users[0].active=0;assert.throws(()=>restore(wrap(noAdmin),bad));assert.equal(existsSync(bad),false);
 console.log('Recuperação executada em SQLite separado: saldo, histórico, usuários, mídia, integridade e proteção contra sobrescrita confirmados.');
}finally{rmSync(dir,{recursive:true,force:true})}
