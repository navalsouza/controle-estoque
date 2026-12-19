import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createRelay} from './worker.mjs';
function adapter(raw){return {prepare(sql){return {
 bind(...args){return {first:async()=>raw.prepare(sql).get(...args),run:async()=>({meta:raw.prepare(sql).run(...args)})}},
 first:async()=>raw.prepare(sql).get()
}}}}
const store=new DatabaseSync(':memory:'),acl=new DatabaseSync(':memory:');
store.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
acl.exec("CREATE TABLE stock_environment(id,environment); INSERT INTO stock_environment VALUES(1,'production'); CREATE TABLE stock_users(subject,role,active); INSERT INTO stock_users VALUES('alice','admin',1),('bob','admin',1),('staff','employee',1)");
const env={SIA_ENABLED:'true',SIA_DB:adapter(store),STOCK_ACCOUNTS:adapter(acl)};
const central='https://central-financeira-5oc.pages.dev',personal='https://personal-financeiro.pages.dev';
const relay=createRelay({now:()=>Date.parse('2026-12-19T12:00:00Z'),verify:(token,aud)=>{
 const [app,subject]=token.split('.');
 if(!aud.includes(app)||!['3q83','kavq'].includes(app))throw Error('invalid');
 return {subject};
}});
const orig={format:'central-personal-summary-v1',month:'2026-12',exportedAt:'2026-12-19T11:00:00.000Z',sales:12000,labor:2000,expenses:1000,cmv:3000,operatingResult:6000,purchases:2000};
async function call(origin,method,token,body,config=env){
 const headers={Origin:origin};if(token)headers.Authorization='Bearer '+token;if(body)headers['Content-Type']='application/json';
 return relay.fetch(new Request('https://relay.example.invalid/v1/business-summary?month=2026-12',{method,headers,...(body?{body:JSON.stringify(body)}:{})}),config);
}
assert.equal((await call(personal,'GET')).status,401);
assert.equal((await call(personal,'GET','kavq.staff')).status,403);
assert.equal((await call(personal,'GET','3q83.alice')).status,401);
assert.equal((await call(personal,'PUT','kavq.alice',orig)).status,405);
assert.equal((await call('https://other.invalid','GET','kavq.alice')).status,403);
assert.equal((await call(central,'PUT','3q83.alice',orig,{...env,SIA_ENABLED:'false'})).status,503);
assert.equal((await call(central,'PUT','3q83.alice',{...orig,operatingResult:500})).status,400);
assert.equal((await (await call(central,'PUT','3q83.alice',orig)).json()).status,'saved');
const newer={...orig,exportedAt:'2026-12-19T11:12:00.000Z'};
assert.equal((await (await call(central,'PUT','3q83.alice',newer)).json()).status,'unchanged');
const delayed={...orig,sales:13000,operatingResult:7000,exportedAt:'2026-12-19T11:06:00.000Z'};
assert.equal((await call(central,'PUT','3q83.alice',delayed)).status,409);
assert.deepEqual((await (await call(personal,'GET','kavq.alice')).json()).summary,orig);
assert.deepEqual((await (await call(central,'GET','3q83.alice')).json()).summary,orig);
assert.equal((await call(central,'GET','3q83.bob')).status,404);
assert.equal((await call(central,'GET','kavq.alice')).status,401);
assert.equal((await call(central,'GET','3q83.staff')).status,403);
assert.equal((await call(central,'OPTIONS')).headers.get('Access-Control-Allow-Methods'),'PUT, GET');
assert.equal((await call(personal,'GET','kavq.bob')).status,404);
const changed={...delayed,exportedAt:'2026-12-19T11:17:00.000Z'};
assert.equal((await (await call(central,'PUT','3q83.alice',changed)).json()).status,'saved');
assert.deepEqual((await (await call(personal,'GET','kavq.alice')).json()).summary,changed);
assert.equal(store.prepare('SELECT COUNT(*) count FROM sia_business_summary').get().count,1);
console.log('Canal SIA: isolamento de conta e ambiente, permissões, atualização sem duplicar, proteção contra atraso.');
