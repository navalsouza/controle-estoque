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
 return {first:async()=>raw.prepare(sql).get(),bind:(...args)=>({first:async()=>raw.prepare(sql).get(...args),run:async()=>({meta:raw.prepare(sql).run(...args)})})};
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
