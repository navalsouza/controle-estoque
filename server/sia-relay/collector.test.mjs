import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {generateKeyPairSync,verify} from 'node:crypto';
import {readSheets} from './collector.mjs';
import {createSiaWorker} from './worker.mjs';
const root=resolve(process.env.CENTRAL_REPO_PATH||'../central-financeira','migration');
for(const f of ['vendor/barraca-diarias.js','vendor/barraca-legacy.js','vendor/barraca-business.js','vendor/estoque-legacy.js','vendor/estoque-fifo.js','integrated.js','barraca-sheet.js'])await import(pathToFileURL(resolve(root,f)));
const day='2026-12-05',serial=Date.parse(day+'T00:00:00Z')/86400000+25569;
const tables={
 'Lançamentos':[['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação'],[day,1000,100,0,0,100,'Sim',80,180,50,770,'Fictício']],
 'Funcionários':[[],[],['Nome','Regime','Valor diária (R$)','Ativo','Observação']],
 '_Jornadas':[[],[],['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID']],
 'Despesas':[['Data','Categoria','Descrição','Valor (R$)']],
 'Investimentos':[['Data','Tipo','Descrição','Valor (R$)']]
};
const stock={Produtos:[['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],['p1','Item fictício','un',1,true,serial,serial,10,'Exemplo','']],Lotes:[['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],['l1','p1',10,5,10,serial,'Teste']],Movimentacoes:[['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe'],['m1',serial,'ENTRADA','p1','Item fictício','un',10,10,100,'Teste',''],['m2',serial,'SAIDA','p1','Item fictício','un',5,10,50,'Teste','[FINALIDADE:CONSUMO_BARRACA]']],Reembolsos:[['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']]};
const state=EstoqueFIFO.empty(EstoqueLegacy.importArchive(stock),'2026-12-10');
const store=new DatabaseSync(':memory:'),accounts=new DatabaseSync(':memory:');
store.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
accounts.exec("CREATE TABLE stock_environment(id,environment); INSERT INTO stock_environment VALUES(1,'production'); CREATE TABLE stock_users(subject,role,active); INSERT INTO stock_users VALUES('fixture-admin','admin',1),('other-admin','admin',1); CREATE TABLE stock_state(id,revision,payload);");
accounts.prepare('INSERT INTO stock_state VALUES (1,0,?)').run(JSON.stringify(state));
function db(raw,readonly=false){return {prepare(sql){
 if(readonly)assert.match(sql,/^SELECT /);
 return {first:async()=>raw.prepare(sql).get(),bind:(...args)=>({first:async()=>raw.prepare(sql).get(...args),all:async()=>({results:raw.prepare(sql).all(...args)}),run:async()=>({meta:raw.prepare(sql).run(...args)})})};
}}}
let now=Date.parse('2026-12-19T12:00:00Z'),reads=0;
const env={SIA_ENABLED:'true',SIA_CRON_ENABLED:'true',SIA_SYNC_OWNER_SUB:'fixture-admin',STOCK_ACCOUNTS:db(accounts,true),SIA_DB:db(store)};
const w=createSiaWorker({now:()=>now,read:async()=>{reads++;return structuredClone(tables);}});
const get=()=>store.prepare('SELECT subject,month,observed_at,payload FROM sia_business_summary').all();
await w.scheduled({}, {...env,SIA_CRON_ENABLED:'false'});
assert.equal(reads,0);
await w.scheduled({}, env);
assert.equal(reads,1);
const row=get()[0], summary=JSON.parse(row.payload);
assert.equal(row.subject,'fixture-admin');
assert.deepEqual({...summary,exportedAt:undefined},{format:'central-personal-summary-v1',month:'2026-12',exportedAt:undefined,sales:100000,labor:18000,expenses:5000,cmv:5000,operatingResult:72000,purchases:10000});
now+=600000;
await w.scheduled({},env);
assert.equal(get().length,1);assert.equal(get()[0].payload,row.payload);assert.notEqual(get()[0].observed_at,row.observed_at);
tables['Lançamentos'][1][1]=1200;tables['Lançamentos'][1][10]=970;
now+=600000;
await w.scheduled({},env);
assert.equal(JSON.parse(get()[0].payload).sales,120000);assert.equal(JSON.parse(get()[0].payload).operatingResult,92000);
const good=get()[0];
accounts.exec("UPDATE stock_users SET active=0 WHERE subject='fixture-admin'");
await assert.rejects(()=>w.scheduled({},env),/SIA_CRON_FAILED/);assert.deepEqual(get()[0],good);assert.equal(reads,3);
assert.equal((await w.fetch(new Request('https://relay.invalid/cron',{method:'POST'}),env)).status,404);

// Exercise the Google OAuth contract purely against fake responses with a transient test key.
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
let calls=0;const service={type:'service_account',client_email:'fixture@unit-project.iam.gserviceaccount.com',private_key:privateKey.export({format:'pem',type:'pkcs8'})};
const fixtureFetch=async(url,init)=>{
 calls++;
 const target=new URL(url);
 if(calls===1){
  assert.equal(target.href,'https://oauth2.googleapis.com/token');assert.equal(init.method,'POST');
  const [h,b,s]=init.body.get('assertion').split('.');
  assert.equal(JSON.parse(Buffer.from(b,'base64url')).scope,'https://www.googleapis.com/auth/spreadsheets.readonly');
  assert.ok(verify('sha256',Buffer.from(h+'.'+b),publicKey,Buffer.from(s,'base64url')));
  return Response.json({access_token:'fixture-token'});
 }
 assert.equal(target.origin,'https://sheets.googleapis.com');assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,'Bearer fixture-token');
 assert.equal(target.searchParams.getAll('ranges').length,5);
 return Response.json({spreadsheetId:target.pathname.split('/')[3],valueRanges:Object.entries(tables).map(([name,values])=>({range:"'"+name+"'!A1:D",majorDimension:'ROWS',values}))});
};
assert.deepEqual(await readSheets({SIA_SHEETS_SERVICE_ACCOUNT:JSON.stringify(service)},{fetcher:fixtureFetch,now}),tables);
assert.equal(calls,2);
console.log('Coleta SIA: combinação idêntica à Central; sem duplicar, sem abrir navegador, sem escrever no Estoque e com acesso somente leitura à planilha.');

const vm=await import('node:vm');
const app=vm.createContext({console});
vm.runInContext(readFileSync(new URL('./apps-script.gs',import.meta.url),'utf8'),app);
const totals=JSON.parse(JSON.stringify(app.siaCollect(tables['Lançamentos'],['2026-12','2026-11'])));
assert.deepEqual(totals,[{month:'2026-12',sales:120000,labor:18000,expenses:5000}]);
const dup=structuredClone(tables['Lançamentos']);dup.push(dup[1]);assert.throws(()=>app.siaCollect(dup,['2026-12']),/duplicado/);
accounts.exec("UPDATE stock_users SET active=1 WHERE subject='fixture-admin'");
const secret='ab'.repeat(32);const signedEnv={...env,SIA_APPS_PUSH_ENABLED:'true',SIA_APPS_PUSH_SECRET:secret};
const hmac=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const sign=async raw=>Buffer.from(await crypto.subtle.sign('HMAC',hmac,new TextEncoder().encode(raw))).toString('hex');
const send=async (raw,sig,c=signedEnv)=>w.fetch(new Request('https://worker.example.invalid/v1/barraca/scheduled',{method:'POST',headers:{'Content-Type':'application/json','X-SIA-Signature':sig},body:raw}),c);
const initialPush=JSON.stringify({format:'sia-barraca-monthly-v1',collectedAt:new Date(now+1000).toISOString(),months:[{...totals[0],sales:150000}]});
assert.equal((await send(initialPush,'cd'.repeat(32))).status,401);
assert.equal((await send(initialPush,await sign(initialPush),{...signedEnv,SIA_APPS_PUSH_ENABLED:'false'})).status,503);
assert.equal((await (await send(initialPush,await sign(initialPush))).json()).saved,1);
assert.equal(JSON.parse(get()[0].payload).operatingResult,122000);
assert.equal((await (await send(initialPush,await sign(initialPush))).json()).saved,0);
assert.equal(get().length,1);
now+=600000;
assert.equal((await send(initialPush,await sign(initialPush))).status,400);
console.log('Apps Script: somente os totais agregados, autenticação verificada e reenvio idempotente.');

store.exec(readFileSync(new URL('./schema-barraca-days.sql',import.meta.url),'utf8'));
const dayEnv={...signedEnv,SIA_DAILY_ENABLED:'true'};
const direct=createSiaWorker({now:()=>now,verify:async(token,aud)=>{
 assert.match(aud,/-1ed33gp/);
 return {subject:token==='fixture-admin'?'fixture-admin':'other-admin'};
}});
const appDay=(day,sales,labor,expenses)=>({day,sales,labor,expenses});
const packet=days=>JSON.stringify({format:'sia-barraca-daily-v2',collectedAt:new Date(now).toISOString(),days});
const sendApplet=async(days,token='fixture-admin')=>direct.fetch(new Request('https://worker.invalid/v1/barraca/closing',{method:'PUT',headers:{Origin:'https://controle-barraca.pages.dev',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:packet(days)}),dayEnv);
const a=appDay('2026-12-05',100000,18000,5000), b=appDay('2026-12-06',16000,1000,2000);
assert.equal((await sendApplet([b],'other-admin')).status,403);
assert.equal((await (await sendApplet([b])).json()).status,'awaiting_sheet');
now+=1000;
const sheetPacket=packet([a,b]);
assert.equal((await (await send(sheetPacket,await sign(sheetPacket),dayEnv)).json()).status,'checked');
assert.equal(JSON.parse(get()[0].payload).sales,116000,'mesmo dia e mesmos valores não duplicam');
now+=1000;
const c=appDay('2026-12-07',23000,3000,10);
assert.equal((await (await sendApplet([b,c])).json()).status,'checked');
assert.equal(JSON.parse(get()[0].payload).sales,139000,'dia novo do aplicativo entra sem copiar para a planilha');
const readers=createSiaWorker({now:()=>now,verify:async(token,aud)=>{
 assert.ok(token==='central-fixture'&&aud.includes('-3q83')||token==='personal-fixture'&&aud.includes('-kavq'));
 return {subject:'fixture-admin'};
}});
for(const [origin,token] of [['https://central-financeira-5oc.pages.dev','central-fixture'],['https://personal-financeiro.pages.dev','personal-fixture']]){
 const read=await readers.fetch(new Request('https://worker.invalid/v1/business-summary?month=2026-12',{headers:{Origin:origin,Authorization:'Bearer '+token}}),dayEnv);
 assert.equal(read.status,200);
 assert.equal((await read.json()).summary.sales,139000,'os dois apps recebem o fechamento combinado');
}
const lastSafe=get()[0];
now+=1000;
const conflict=await sendApplet([{...b,sales:16001},c]);
assert.equal((await conflict.json()).status,'conflict');
assert.deepEqual(get()[0],lastSafe,'conflito conserva resumo publicado');
now+=1000;
assert.equal((await sendApplet([c])).status,503,'envio parcial não apaga um dia já conhecido');
assert.deepEqual(get()[0],lastSafe);
console.log('Barraca: dias repetidos contam uma vez; fechamento novo integra; divergências e versões incompletas preservam a publicação anterior.');

// Simula o Apps Script agendado sem browser e o receptor real em um D1 fictício.
const outboxEnv={...dayEnv,SIA_OUTBOX_ENABLED:'true'};
const seq={id:'snap-7',hash:'f'.repeat(64),sequence:7};
const d=appDay('2026-12-08',9000,1000,200);
const queuedDaySet=[b,c,d];
const metadata=['sia-outbox-row-v1',seq.sequence,seq.id,seq.hash];
const propsMap=new Map([['SIA_BARRACA_OUTBOX_ID','private-fixture'],['SIA_APPS_PUSH_SECRET',secret]]);
const props={getProperty:k=>propsMap.get(k)||null,setProperty:(k,v)=>propsMap.set(k,v)};
const replies=[];
let status=503,receipt={status:'checked'},posts=0,collision=false,sheetReads=0;
const cryptoMod=await import('node:crypto');
const batchVM=vm.createContext({
 console,
 ScriptApp:{getOAuthToken:()=> 'sheets-test-only'},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 Utilities:{Charset:{UTF_8:'UTF_8'},formatDate:()=> '2026-12',computeHmacSha256Signature:(value,key)=>[...cryptoMod.createHmac('sha256',key).update(value).digest()]},
 UrlFetchApp:{fetch(url,options){
  const target=new URL(url);
  if(target.origin==='https://sheets.googleapis.com'){
   sheetReads++;assert.equal(options.method,'get');assert.equal(options.headers.Authorization,'Bearer sheets-test-only');
   const range=decodeURIComponent(target.pathname.split('/').at(-1));
   assert.ok(['Fila!A1:D10002','Fila!A3:F3'].includes(range));
   const rows=range.endsWith('D10002')?[['formato','versao','arquivo','digest'],metadata,collision?[...metadata.slice(0,2),'other-id',metadata[3]]:metadata]:[[...metadata,new Date(now).toISOString(),JSON.stringify(queuedDaySet)]];
   return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({majorDimension:'ROWS',values:rows})};
  }
  posts++;
  assert.equal(target.pathname,'/v1/barraca/scheduled');
  assert.equal(options.headers.Authorization,undefined);
  const request=JSON.parse(options.payload);
  assert.equal(request.format,'sia-barraca-outbox-daily-v1');
  assert.deepEqual(request.version,seq);assert.deepEqual(request.days,queuedDaySet);
  replies.push({raw:options.payload,hmac:options.headers['X-SIA-Signature']});
  return {getResponseCode:()=>status,getContentText:()=>JSON.stringify(receipt)};
 }}
});
vm.runInContext(readFileSync(new URL('./apps-script.gs',import.meta.url),'utf8'),batchVM);
now+=5000;
assert.throws(()=>batchVM.coletarFilaBarracaSia_(props,new Date(now)),/ainda não confirmada/);
assert.equal(propsMap.has('SIA_BARRACA_OUTBOX_CURSOR'),false);
const pending=replies.at(-1);
assert.equal((await send(pending.raw,pending.hmac,dayEnv)).status,503,'flag desativada preserva a produção anterior');
assert.equal((await send(pending.raw,'cd'.repeat(32),outboxEnv)).status,401,'sem assinatura não há envio');
const published=await send(pending.raw,pending.hmac,outboxEnv);
assert.equal(published.status,200);
receipt=await published.json();assert.equal(receipt.status,'checked');
assert.equal(JSON.parse(get()[0].payload).sales,148000,'o dia enfileirado entra uma vez, sem duplicar dias da planilha');
assert.equal((await (await send(pending.raw,pending.hmac,outboxEnv)).json()).saved,0);
status=200;
assert.equal(batchVM.coletarFilaBarracaSia_(props,new Date(now)).status,'checked');
assert.deepEqual(JSON.parse(propsMap.get('SIA_BARRACA_OUTBOX_CURSOR')),seq);
assert.equal(batchVM.coletarFilaBarracaSia_(props,new Date(now+15000)).status,'unchanged');
assert.equal(posts,2);
assert.equal(sheetReads,5);
collision=true;
assert.throws(()=>batchVM.coletarFilaBarracaSia_(props,new Date(now)),/divergentes/);
assert.equal(posts,2,'conflito na fila não escreve no canal');
const previous=await direct.fetch(new Request('https://worker.invalid/v1/barraca/closing',{method:'PUT',headers:{Origin:'https://controle-barraca.pages.dev',Authorization:'Bearer fixture-admin','Content-Type':'application/json'},body:packet(queuedDaySet)}),outboxEnv);
assert.equal(previous.status,503,'modo de fila exclui o produtor direto concorrente');
assert.equal(JSON.parse(get()[0].payload).sales,148000);
console.log('Fila agendada: sem navegador, versão confirmada, retomada após falha, deduplicação e dados anteriores protegidos.');
