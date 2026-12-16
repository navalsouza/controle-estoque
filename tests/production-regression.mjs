import assert from 'node:assert/strict';
import {createProduction} from '../server/production-worker.mjs';
const origin='https://controle-estoque-2u3.pages.dev',cutover='2026-12-14';
const admin={subject:'a',username:'Admin teste',role:'admin',active:1,reimbursable:0,permissions:'{}',revision:0};
const users={a:admin,u:{...admin,subject:'u',role:'usuario'}};
let environment='production',stored=null,writes=0;
const photoEvents=[];
const db={async batch(){return [{success:true,results:stored?[stored]:[]},{success:true,results:Object.values(users).map(u=>({...u}))},{success:true,results:photoEvents}]},prepare(sql){return {all:async()=>({results:structuredClone(sql.includes('FROM stock_users')?Object.values(users):photoEvents)}),first:async()=>sql.includes('stock_environment')?{environment}:sql.includes('SELECT revision,payload')?stored:null,bind(...args){return {first:async()=>users[args[0]]||null,run:async()=>{if(sql.startsWith('INSERT INTO stock_users')){const [subject,username,active,reimbursable,permissions,actor,rev]=args;if(users[subject]||users[actor]?.revision!==rev||users[actor]?.role!=='admin')return {success:true,meta:{changes:0}};users[subject]={subject,username,active,reimbursable,permissions,role:'usuario',revision:0};return {success:true,meta:{changes:1}}}
if(sql.startsWith('UPDATE stock_users')){const [active,reimbursable,permissions,subject,rev,actor,ar]=args;const u=users[subject];if(!u||u.role!=='usuario'||u.revision!==rev||users[actor]?.revision!==ar)return {success:true,meta:{changes:0}};Object.assign(u,{active,reimbursable,permissions,revision:rev+1});return {success:true,meta:{changes:1}}}
assert.match(sql,/INSERT INTO stock_state/);if(stored||environment!=='production'||args[1]!=='a'||args[2]!==0)return {success:true,meta:{changes:0}};stored={revision:0,payload:args[0]};writes++;return {success:true,meta:{changes:1}}}}}}}};
const env={STOCK_DB:db,ENABLE_PRODUCTION_SETUP:'true'};
const worker=createProduction({verifyToken:async token=>{if(!users[token])throw Error('invalid');return {subject:token,email:null}},verifyCentralToken:async token=>{if(!['central-a','central-u'].includes(token))throw Error('audience');return {subject:token.slice(8),email:'test@example.invalid'}},today:()=>cutover});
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
assert.equal((await (await call('backup',{},'a',origin,live)).json()).format,'estoque-producao-estoque-v1');
assert.notEqual((await call('backup',{},'u',origin,live)).status,200);
assert.equal((await call('photoList',{},'u',origin,live)).status,403);
assert.equal((await call('photoBackup',{},'u',origin,live)).status,403);
assert.equal((await call('photoSave',{},'u',origin,live)).status,403);
assert.deepEqual(await (await call('photoList',{},'a',origin,live)).json(),{items:[]});
assert.deepEqual(await (await call('photoBackup',{},'a',origin,live)).json(),{format:'estoque-producao-fotos-v1',events:[]});
assert.throws(()=>globalThis.EstoquePhoto.validateArchive({format:'estoque-producao-fotos-v1',events:[]}));
const newUser={targetSubject:'new',displayName:'Funcionário teste',active:true,reimbursable:false,flags:{compras:true}};
assert.equal((await call('users',{},'u',origin,live)).status,403);
assert.equal((await call('saveUser',newUser,'u',origin,live)).status,403);
assert.equal((await call('saveUser',newUser)).status,503);
assert.equal((await call('saveUser',{...newUser,targetSubject:'a'},'a',origin,live)).status,400);
assert.equal((await call('saveUser',newUser,'a',origin,live)).status,200);
assert.equal(JSON.parse(users.new.permissions).estoque,true);
assert.equal((await call('saveUser',newUser,'a',origin,live)).status,400);
assert.equal((await call('saveUser',{...newUser,expectedRevision:0,active:false},'a',origin,live)).status,200);
assert.equal(users.new.active,0);
assert.equal((await call('saveUser',{...newUser,expectedRevision:0},'a',origin,live)).status,400);
assert.equal((await (await call('users',{},'a',origin,live)).json()).users.length,3);
assert.equal((await call('recoveryBackup',{},'u',origin,live)).status,403);
assert.equal((await call('recoveryBackup')).status,503);
const full=await (await call('recoveryBackup',{},'a',origin,live)).json();
assert.equal(full.format,'estoque-producao-recuperacao-v1');assert.equal(full.users.length,3);assert.equal(full.stock.revision,0);assert.deepEqual(full.photos.events,[]);
const readonly={STOCK_DB:db,ENABLE_PRODUCTION_SETUP:'true',ENABLE_PRODUCTION_IMPORT:'false',ENABLE_STOCK_API:'false',ENABLE_PRODUCTION_READONLY:'true'};
assert.equal((await (await call('identity',{},'a',origin,readonly)).json()).operations,'read-only');
assert.equal((await call('recoveryBackup',{},'a',origin,readonly)).status,200);
assert.equal((await call('stock',{},'a',origin,readonly)).status,200);
assert.equal((await call('recoveryBackup',{},'u',origin,readonly)).status,503);
for(const action of ['withdraw','withdrawBatch','shopping','manualEntry','productEdit','productStatus','settle','saveUser','photoSave','photoSetup','unknown'])assert.equal((await call(action,{},'a',origin,readonly)).status,503,action);
assert.equal((await call('importCommit',input,'a',origin,readonly)).status,400);
assert.equal((await call('backup',{},'a',origin,{...readonly,ENABLE_PRODUCTION_IMPORT:'true'})).status,503);
assert.equal((await call('backup',{},'a',origin,{...readonly,ENABLE_STOCK_API:undefined})).status,503);
assert.equal(writes,1);
const originalState=stored;
const historical=structuredClone(archive);
historical.Movimentacoes.push(
 ['m1',45000,'ENTRADA','p1','Produto','un',5,2,10,'Admin teste','Entrada'],
 ['m2',45000,'SAIDA','p1','Produto','un',1,2,2,'Admin teste','[FINALIDADE:CONSUMO_BARRACA] FIFO'],
 ['m3',45000,'SAIDA','p1','Produto','un',1,2,2,'Funcionario teste','[FINALIDADE:REEMBOLSAVEL] FIFO']
);
historical.Reembolsos.push(['r1','g1',45000,'Funcionario teste','p1','Produto','un',1,2,2,'PENDENTE',null,'','m3']);
stored={revision:0,payload:JSON.stringify(globalThis.EstoqueFIFO.empty(globalThis.EstoqueLegacy.importArchive(historical),cutover))};
const month=new Date((45000-25569)*86400000).toISOString().slice(0,7);
const response=await call('reports',{month},'a',origin,readonly);assert.equal(response.status,200);
const report=await response.json();assert.equal(report.newOnly,false);assert.equal(report.purchases,0);assert.equal(report.legacy.purchases,1000);assert.equal(report.legacy.entries,1);assert.equal(report.legacy.exits,2);assert.equal(report.legacy.businessConsumption,200);assert.equal(report.legacy.reimbursableConsumption,200);assert.equal(report.legacy.pendingReimbursements,200);
users.u.username='Funcionario teste';users.u.permissions='{"relatorios":true}';
const scoped=await (await call('reports',{month},'u',origin,live)).json();assert.equal(scoped.scope,'own');assert.equal(scoped.legacy.purchases,0);assert.equal(scoped.legacy.businessConsumption,0);assert.equal(scoped.legacy.reimbursableConsumption,200);
users.u.permissions='{"estoque":true,"historico":false,"compras":false,"relatorios":false}';users.u.reimbursable=1;
const staffStock=await call('stock',{},'u',origin,readonly);assert.equal(staffStock.status,200);const staffData=await staffStock.json();assert.equal(staffData.products.length,1);assert.equal(Object.hasOwn(staffData.products[0],'cost'),false);assert.equal(Object.hasOwn(staffData,'revision'),false);
const staffDue=await call('ownReimbursements',{},'u',origin,readonly);assert.equal(staffDue.status,200);assert.equal((await staffDue.json()).items.length,1);
assert.equal((await call('photoList',{},'u',origin,readonly)).status,200);
for(const action of ['reports','history'])assert.notEqual((await call(action,{month},'u',origin,readonly)).status,200,action);
for(const action of ['backup','photoBackup','recoveryBackup','users','withdraw','withdrawBatch','manualEntry','shopping','saveUser','settle','photoSave','productEdit','productStatus'])assert.equal((await call(action,{},'u',origin,readonly)).status,503,action);
users.u.active=0;assert.equal((await call('stock',{},'u',origin,readonly)).status,503);
stored=originalState;
assert.equal(writes,1);
// Automatic backup uses the same complete envelope as the offline restore utility.
const objects=new Map();
let puts=0;
const bucket={
 async put(key,value,options){assert.equal(options.onlyIf.etagDoesNotMatch,'*');puts++;if(objects.has(key))return null;objects.set(key,value);return {key}},
 async get(key){const value=objects.get(key);return value===undefined?null:{size:new TextEncoder().encode(value).length,text:async()=>value}}
};
const clock={scheduledTime:Date.parse('2026-12-15T03:00:00Z')};
const auto={...live,ENABLE_PRODUCTION_AUTO_BACKUP:'true',STOCK_BACKUPS:bucket};
await worker.scheduled(clock,{});assert.equal(puts,0);
await assert.rejects(()=>worker.scheduled(clock,{...auto,STOCK_BACKUPS:undefined}));
environment='homologacao';await assert.rejects(()=>worker.scheduled(clock,auto));assert.equal(puts,0);environment='production';
await worker.scheduled(clock,auto);assert.equal(objects.size,1);
const [key,rawBackup]=[...objects.entries()][0],envelope=JSON.parse(rawBackup);
assert.ok(key.startsWith('production/recovery/2026-12-15/'));
assert.equal(envelope.format,'estoque-producao-envelope-v1');
assert.equal(envelope.backup.users.length,3);
assert.equal(envelope.backup.stock.revision,0);
const calculated=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(envelope.backup)))),x=>x.toString(16).padStart(2,'0')).join('');
assert.equal(envelope.hash,calculated);assert.equal(key,'production/recovery/2026-12-15/'+calculated+'.json');
await worker.scheduled({...clock,scheduledTime:clock.scheduledTime+3600000},auto);assert.equal(objects.size,1);
await worker.scheduled({...clock,scheduledTime:clock.scheduledTime+86400000},auto);assert.equal(objects.size,2);
await assert.rejects(()=>worker.scheduled(clock,{...auto,STOCK_BACKUPS:{...bucket,get:async()=>null}}));
assert.equal(objects.get(key),rawBackup);assert.equal(writes,1);
// Retention preview is read-only, admin-only and explicitly enabled.
let inventoryReads=0;
const previewBucket={list:async options=>{inventoryReads++;assert.equal(options.prefix,'production/recovery/');return {objects:[{key,size:rawBackup.length,uploaded:new Date('2026-12-15T03:00:00Z'),customMetadata:{sha256:calculated}}],truncated:false}},delete:()=>{throw Error('unexpected delete')},put:()=>{throw Error('unexpected write')}};
const previewEnv={...live,STOCK_BACKUPS:previewBucket,ENABLE_PRODUCTION_RETENTION_PREVIEW:'true'};
assert.equal((await call('backupRetentionPreview',{},'a',origin,live)).status,503);
assert.equal((await call('backupRetentionPreview',{},'u',origin,previewEnv)).status,403);
assert.equal(inventoryReads,0);
const retention=await call('backupRetentionPreview',{},'a',origin,previewEnv);assert.equal(retention.status,200);const plan=await retention.json();assert.equal(plan.mode,'preview-only');assert.equal(plan.scanned,1);assert.equal(plan.deleted,0);assert.equal(plan.candidates,0);assert.equal(inventoryReads,1);assert.equal(writes,1);
assert.equal((await call('backupRetentionPreview',{},'a',origin,{...readonly,STOCK_BACKUPS:previewBucket,ENABLE_PRODUCTION_RETENTION_PREVIEW:'true'})).status,200);
assert.equal((await call('backupRetentionPreview',{},'a',origin,{...previewEnv,STOCK_BACKUPS:{list:async()=>{throw Error('failure')}}})).status,400);
console.log('Produção: isolamento, autenticação, importação única, fotos e retenção somente leitura verificados em banco simulado.');

const centralOrigin='https://central-financeira-5oc.pages.dev',centralEnv={...live,ENABLE_PRODUCTION_CENTRAL_READ:'true'};
const central=(token='central-a',origin=centralOrigin,method='GET',env=centralEnv)=>worker.fetch(new Request('https://test.invalid/api/central/stock',{method,headers:{Origin:origin,Authorization:'Bearer '+token}}),env);
assert.equal((await central('central-a',centralOrigin,'GET',live)).status,503);
assert.equal((await central('central-a',origin)).status,403);
assert.equal((await central('a')).status,401);
users.u.active=1;
assert.equal((await central('central-u')).status,403);
assert.equal((await central('central-a',centralOrigin,'POST')).status,405);
assert.equal((await call('stock',{},'central-a',origin,live)).status,401);
assert.equal((await central('central-a',centralOrigin,'OPTIONS')).headers.get('Access-Control-Allow-Methods'),'GET');
const beforeCentral=JSON.stringify(stored),res=await central();assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'no-store');const result=await res.json();assert.equal(result.format,'estoque-central-read-v1');assert.equal(result.email,'test@example.invalid');assert.equal(result.envelope.backup.revision,stored.revision);assert.deepEqual(Object.keys(result.envelope.backup).sort(),['format','revision','state']);assert.equal(result.envelope.hash,Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(result.envelope.backup)))),x=>x.toString(16).padStart(2,'0')).join(''));assert.equal(JSON.stringify(stored),beforeCentral);assert.equal(writes,1);
environment='homologacao';assert.equal((await central()).status,503);environment='production';
users.a.active=0;assert.equal((await central()).status,403);users.a.active=1;
console.log('Central: rota exclusiva, bloqueio por flag, autorização administrativa, isolamento de audiência e leitura sem gravação aprovados.');
