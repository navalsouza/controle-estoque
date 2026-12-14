import assert from 'node:assert/strict';
import {createProduction} from '../server/production-worker.mjs';
const origin='https://controle-estoque-2u3.pages.dev',cutover='2026-12-14';
const admin={subject:'a',username:'Admin teste',role:'admin',active:1,reimbursable:0,permissions:'{}',revision:0};
const users={a:admin,u:{...admin,subject:'u',role:'usuario'}};
let environment='production',stored=null,writes=0;
const photoEvents=[];
const db={prepare(sql){return {all:async()=>({results:structuredClone(photoEvents)}),first:async()=>sql.includes('stock_environment')?{environment}:sql.includes('SELECT revision,payload')?stored:null,bind(...args){return {first:async()=>users[args[0]]||null,run:async()=>{assert.match(sql,/INSERT INTO stock_state/);if(stored||environment!=='production'||args[1]!=='a'||args[2]!==0)return {success:true,meta:{changes:0}};stored={revision:0,payload:args[0]};writes++;return {success:true,meta:{changes:1}}}}}}}};
const env={STOCK_DB:db,ENABLE_PRODUCTION_SETUP:'true'};
const worker=createProduction({verifyToken:async token=>{if(!users[token])throw Error('invalid');return {subject:token,email:null}},today:()=>cutover});
const request=(action,input={},token='a',o=origin)=>new Request('https://test.invalid/api/stock',{method:'POST',headers:{Origin:o,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,input})});
const call=(action,input,token,o,e=env)=>worker.fetch(request(action,input,token,o),e);
const archive={
 Produtos:[['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],['p1','Produto demonstrativo','un',1,true,45000,45000,10,'Teste','']],
 Lotes:[['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],['l1','p1',5,3,2,45000,'Teste']],
 Movimentacoes:[['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe']],
 Reembolsos:[['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']]
};
const input={archive,cutover};
assert.equal((await worker.fetch(new Request('https://test.invalid/health'),env)).status,200);
environment='homologacao';assert.equal((await worker.fetch(new Request('https://test.invalid/health'),env)).status,503);
assert.equal((await call('identity')).status,503);environment='production';
assert.equal((await call('identity',{},'invalid')).status,401);
assert.equal((await call('identity',{},'a','https://elsewhere.invalid')).status,403);
assert.equal((await call('identity',{},'a',origin,{STOCK_DB:db})).status,503);
assert.equal((await call('stock')).status,503);
assert.equal((await call('importPreview',input,'u')).status,403);
const preview=await (await call('importPreview',input)).json();
assert.equal(preview.committed,false);assert.equal(preview.inventoryCents,600);assert.equal(writes,0);
assert.equal((await call('importCommit',{...input,expectedHash:preview.hash})).status,409);
env.ENABLE_PRODUCTION_IMPORT='true';
assert.equal((await call('importCommit',{...input,expectedHash:'wrong'})).status,400);
const orphan=structuredClone(input);orphan.archive.Lotes.push(['l2','missing',1,1,2,45000,'Teste']);
const op=await (await call('importPreview',orphan)).json();assert.equal(op.positiveOrphans,1);
assert.equal((await call('importCommit',{...orphan,expectedHash:op.hash})).status,400);
assert.equal(writes,0);
const done=await (await call('importCommit',{...input,expectedHash:preview.hash})).json();assert.equal(done.committed,true);assert.equal(writes,1);
assert.equal((await call('importCommit',{...input,expectedHash:preview.hash})).status,400);
assert.equal(writes,1);
assert.equal((await call('stock')).status,503);
assert.equal((await call('photoList')).status,503);
const live={STOCK_DB:db,ENABLE_STOCK_API:'true'};
assert.equal((await call('photoList',{},'u',origin,live)).status,403);
assert.equal((await call('photoBackup',{},'u',origin,live)).status,403);
assert.equal((await call('photoSave',{},'u',origin,live)).status,403);
assert.deepEqual(await (await call('photoList',{},'a',origin,live)).json(),{items:[]});
assert.deepEqual(await (await call('photoBackup',{},'a',origin,live)).json(),{format:'estoque-producao-fotos-v1',events:[]});
assert.throws(()=>globalThis.EstoquePhoto.validateArchive({format:'estoque-producao-fotos-v1',events:[]}));
console.log('Produção: isolamento, autenticação, importação única e acesso às fotos verificados em banco simulado.');
