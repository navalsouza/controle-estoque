// Exercise the actual production Worker and SQL adapter with fictional identities
// and an in-memory SQLite database. No network, credentials or real stock.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createProduction} from '../server/production-worker.mjs';
const db=new DatabaseSync(':memory:');
try{
 db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
 db.exec("CREATE TABLE stock_environment(id INTEGER PRIMARY KEY,environment TEXT NOT NULL); INSERT INTO stock_environment VALUES(1,'production');");
 const raw={
 Produtos:[['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],['p1','Produto ficticio','un',1,true,45000,45000,10,'Teste','']],
 Lotes:[['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],['l1','p1',3,3,2,45000,'admin_teste']],
 Movimentacoes:[['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe'],['m1',45000,'ENTRADA','p1','Produto ficticio','un',3,2,6,'admin_teste',''],['m2',45001,'SAIDA','p1','Produto ficticio','un',1,9,9,'admin_teste','']],
 Reembolsos:[['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']]
 };
 const state=globalThis.EstoqueFIFO.empty(globalThis.EstoqueLegacy.importArchive(raw),'2026-12-14');
 db.prepare('INSERT INTO stock_state VALUES(1,0,?)').run(JSON.stringify(state));
 const user=db.prepare('INSERT INTO stock_users VALUES(?,?,?,?,?,?,?)');
 user.run('a','admin_teste','admin',1,0,'{}',0);
 user.run('u','funcionario_teste','usuario',1,1,'{"estoque":true}',0);
 user.run('v','outra_pessoa','usuario',1,1,'{"estoque":true}',0);
 function statement(sql,args=[]){return {bind:(...values)=>statement(sql,values),first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({success:true,results:db.prepare(sql).all(...args)}),run:async()=>({success:true,meta:{changes:Number(db.prepare(sql).run(...args).changes)}})}}
 const binding={prepare:sql=>statement(sql)};
 const worker=createProduction({today:()=> '2026-12-15',verifyToken:async token=>({subject:token,email:null})});
 const live={STOCK_DB:binding,ENABLE_STOCK_API:'true',ENABLE_PRODUCTION_IMPORT:'false',ENABLE_PRODUCTION_SETUP:'false',ENABLE_PRODUCTION_READONLY:'false'};
 const readonly={...live,ENABLE_STOCK_API:'false',ENABLE_PRODUCTION_SETUP:'true',ENABLE_PRODUCTION_READONLY:'true'};
 const call=async(action,input={},token='a',env=live)=>{const res=await worker.fetch(new Request('https://local.invalid/api/stock',{method:'POST',headers:{Origin:'https://controle-estoque-2u3.pages.dev',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,input})}),env);return {status:res.status,body:await res.json()}};
 const snapshot=()=>db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').get();
 const replay=()=>globalThis.EstoqueFIFO.replay(JSON.parse(snapshot().payload));
 assert.equal((await call('stock')).body.products[0].lastPurchase.unitCents,200);assert.equal(Object.hasOwn((await call('stock',{},'u')).body.products[0],'lastPurchase'),false);
 const entry={requestId:'entry1',productId:'p1',quantity:2000,unitCents:300};
 assert.equal((await call('manualEntry',entry,'a',readonly)).status,503);
 assert.notEqual((await call('manualEntry',entry,'u')).status,200);
 assert.equal(snapshot().revision,0);
 assert.equal((await call('manualEntry',entry)).status,200);
 assert.equal(replay().balances[0].quantity,5000);
 assert.equal(replay().balances[0].cost,1200);assert.deepEqual((await call('stock')).body.products[0].lastPurchase,{unitCents:300,date:'2026-12-15',source:'current'});
 assert.equal(snapshot().revision,1);
 assert.equal((await call('manualEntry',entry)).body.replayed,true);
 assert.equal(snapshot().revision,1);
 const exit={requestId:'exit1',productId:'p1',quantity:4000,actor:'admin_teste',purpose:'BUSINESS'};
 assert.equal((await call('withdraw',exit,'u')).status,200);
 const r=replay();assert.equal(r.balances[0].quantity,1000);assert.equal(r.balances[0].cost,300);
 assert.equal(r.moves.at(-1).cost,900);assert.equal(r.moves.at(-1).actor,'funcionario_teste');assert.equal(r.moves.at(-1).purpose,'REIMBURSABLE');assert.equal(r.moves.at(-1).portions.length,2);
 assert.equal(r.reimbursements.length,1);assert.equal(r.reimbursements[0].cost,900);
 assert.equal((await call('withdraw',exit,'u')).body.replayed,true);
 const unchanged=snapshot();
 assert.notEqual((await call('withdraw',{...exit,quantity:1000},'u')).status,200);
 assert.notEqual((await call('withdraw',{...exit,requestId:'excess',quantity:2000},'u')).status,200);
 assert.notEqual((await call('withdrawBatch',{requestId:'badbatch',items:[{productId:'p1',quantity:1000},{productId:'missing',quantity:1000}]},'u')).status,200);
 assert.deepEqual(snapshot(),unchanged);
 assert.equal((await call('ownReimbursements',{},'u')).body.items.length,1);
 assert.equal((await call('ownReimbursements',{},'v')).body.items.length,0);
 assert.notEqual((await call('backup',{},'u')).status,200);
 assert.notEqual((await call('settle',{requestId:'pay',reimbursementId:r.reimbursements[0].id},'u')).status,200);
 assert.equal((await call('settle',{requestId:'pay',reimbursementId:r.reimbursements[0].id})).status,200);
 assert.equal(replay().reimbursements[0].status,'PAGO');
 assert.equal(replay().balances[0].quantity,1000);
 assert.equal(snapshot().revision,3);
 assert.deepEqual(JSON.parse(snapshot().payload).archive,state.archive);
 // Web Push registration must be isolated from stock, even when enabled.
 const beforePush=snapshot(),pushEnv={...live,ENABLE_PRODUCTION_PUSH_REGISTRATION:'true',PUSH_VAPID_PUBLIC_KEY:'B'+'A'.repeat(86)};
 assert.equal((await call('pushConfig')).body.enabled,false);
 assert.equal((await call('pushConfig',{},'u',pushEnv)).status,403);
 db.exec(readFileSync(new URL('../server/push-schema.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('../server/push-schema.sql',import.meta.url),'utf8'));
 user.run('b','segundo_admin_teste','admin',1,0,'{}',0);
 const config=await call('pushConfig',{},'a',pushEnv);
 assert.equal(config.body.enabled,true);assert.equal(config.body.deliveryEnabled,false);
 const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/ficticio-0',label:'Celular teste',consent:true,publicKey:pushEnv.PUSH_VAPID_PUBLIC_KEY};
 assert.notEqual((await call('pushSubscribe',subscription)).status,200);
 assert.notEqual((await call('pushSubscribe',{...subscription,consent:false},'a',pushEnv)).status,200);
 assert.notEqual((await call('pushSubscribe',{...subscription,endpoint:'https://evil.invalid/device'},'a',pushEnv)).status,200);
 assert.equal((await call('pushSubscribe',subscription,'u',pushEnv)).status,403);
 const first=await call('pushSubscribe',subscription,'a',pushEnv);
 assert.equal(first.status,200);assert.match(first.body.id,/^[a-f0-9]{64}$/);assert.equal(first.body.deliveryEnabled,false);
 assert.equal((await call('pushSubscribe',subscription,'b',pushEnv)).status,400);
 assert.equal((await call('pushRevoke',{id:first.body.id},'b',pushEnv)).status,200);
 const listed=(await call('pushDevices',{},'a',pushEnv)).body.devices;
 assert.equal(listed.length,1);assert.equal(listed[0].id,first.body.id);assert.equal(Object.hasOwn(listed[0],'endpoint'),false);
 assert.equal((await call('pushDevices',{},'b',pushEnv)).body.devices.length,0);
 for(let i=1;i<5;i++)assert.equal((await call('pushSubscribe',{...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/ficticio-'+i},'a',pushEnv)).status,200);
 assert.equal((await call('pushSubscribe',{...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/ficticio-5'},'a',pushEnv)).status,400);
 assert.equal((await call('pushSubscribe',{...subscription,label:'Celular renomeado'},'a',pushEnv)).status,200);
 assert.equal((await call('pushDevices',{},'a',pushEnv)).body.devices.length,5);
 assert.equal((await call('pushRevoke',{id:first.body.id},'a',live)).status,200);
 assert.equal((await call('pushRevoke',{id:first.body.id},'a',live)).status,200);
 assert.equal((await call('pushDevices',{},'a',pushEnv)).body.devices.length,4);
 assert.equal((await call('pushSubscribe',{...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/ficticio-5'},'a',pushEnv)).status,200);
 assert.deepEqual(snapshot(),beforePush);
 // Delivery: real committed events, isolated DB and simulated network.
 const D=globalThis.EstoquePushDelivery,keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const deliveryEnv={...pushEnv,ENABLE_PRODUCTION_PUSH_DELIVERY:'true',PUSH_DELIVERY_GENERATION:'test-generation-1',PUSH_VAPID_PUBLIC_KEY:Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url'),PUSH_VAPID_PRIVATE_JWK:JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey)),PUSH_VAPID_SUBJECT:'mailto:push@example.invalid'};
 const sent=[],clock=()=>Date.now()+2000,deliver=()=>D.run({db:binding,env:deliveryEnv,clock,send:async options=>{sent.push(options.url);return 'accepted'}});
 assert.equal((await D.run({db:binding,env:pushEnv,send:()=>{throw Error('disabled')}})).status,'disabled');
 const baseline=await deliver();assert.equal(baseline.advanced,5);assert.equal(baseline.accepted,0);assert.equal(sent.length,0);
 assert.equal((await deliver()).advanced,0);
 const next={requestId:'entry-push-test',productId:'p1',quantity:1000,unitCents:300};
 assert.equal((await call('manualEntry',next)).status,200);
 const afterMovement=snapshot();
 await Promise.all([deliver(),deliver()]);assert.equal(sent.length,5);assert.equal(new Set(sent).size,5);
 assert.deepEqual(snapshot(),afterMovement);
 assert.equal((await call('manualEntry',next)).body.replayed,true);
 await deliver();assert.equal(sent.length,5);
 assert.equal((await call('productEdit',{requestId:'edit-push-test',productId:'p1',name:'Produto ficticio',unit:'un',category:'Teste',min:1000,ideal:10000,expectedRevision:snapshot().revision})).status,200);
 await deliver();assert.equal(sent.length,5);
 const deviceRows=db.prepare('SELECT id,endpoint FROM stock_push_devices ORDER BY id').all();
 await call('pushRevoke',{id:deviceRows[0].id},'a',deliveryEnv);
 db.prepare('UPDATE stock_push_devices SET expires_at=created_at+1 WHERE id=?').run(deviceRows[1].id);
 assert.equal((await call('manualEntry',{...next,requestId:'entry-push-test-2'})).status,200);
 const committed=snapshot();
 const fail=await D.run({db:binding,env:deliveryEnv,clock,send:async options=>{assert.notEqual(options.url,deviceRows[0].endpoint);assert.notEqual(options.url,deviceRows[1].endpoint);if(options.url===deviceRows[2].endpoint)return 'expired';throw Error('network timeout')}});
 assert.equal(fail.expired,1);assert.equal(fail.failed,2);assert.equal(db.prepare('SELECT id FROM stock_push_devices WHERE id=?').get(deviceRows[2].id),undefined);
 assert.equal((await deliver()).advanced,0);assert.equal(sent.length,5);assert.deepEqual(snapshot(),committed);
 const cursorRows=()=>db.prepare('SELECT id,cursor_count,cursor_generation FROM stock_push_devices ORDER BY id').all();
 const beforeInvalid=cursorRows();await assert.rejects(()=>D.run({db:binding,env:{...deliveryEnv,PUSH_VAPID_PRIVATE_JWK:'{}'},clock,send:async()=>{throw Error('unexpected')}}));assert.deepEqual(cursorRows(),beforeInvalid);
 assert.equal((await D.run({db:binding,env:{...deliveryEnv,PUSH_DELIVERY_GENERATION:'test-generation-2'},clock,send:async()=>{throw Error('historical notification')}})).advanced,2);
 // Registration during active generation captures current history atomically.
 const fresh=await call('pushSubscribe',{...subscription,endpoint:'https://fcm.googleapis.com/fcm/send/new-generation',publicKey:deliveryEnv.PUSH_VAPID_PUBLIC_KEY},'a',deliveryEnv);
 assert.equal(fresh.status,200);assert.equal(fresh.body.deliveryEnabled,true);
 assert.equal(db.prepare('SELECT cursor_count FROM stock_push_devices WHERE id=?').get(fresh.body.id).cursor_count,JSON.parse(snapshot().payload).events.length);
 assert.deepEqual(D.plan([{id:'new',type:'entry'}],{cursor_count:1,cursor_last:'old',cursor_generation:'g'},'g'),{count:1,last:'new',changed:true,notify:false});
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 console.log('Web Push delivery: baselines, concurrent claims, real movements, idempotence, metadata, revocation, expiry and ambiguous failures passed.');
 console.log('Web Push registrations: role, consent, ownership, caps, revocation, disabled delivery and preserved stock passed.');
 console.log('Production Worker + SQLite: FIFO, entry, withdrawal, reimbursement, idempotency, atomic failure, role restrictions and preserved archive passed.');
}finally{db.close()}
