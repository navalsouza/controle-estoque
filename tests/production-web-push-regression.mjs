import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../server/web-push.js';
const P=globalThis.EstoqueWebPush;
const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const privateJwk=await crypto.subtle.exportKey('jwk',keys.privateKey);
const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url');
const config={url:'https://fcm.googleapis.com/fcm/send/test-only',privateJwk,publicKey,subject:'mailto:push@example.invalid',now:1700000000000};
const auth=await P.authorization(config);
const [,jwt,k]=auth.match(/^vapid t=([^,]+), k=(.+)$/);assert.equal(k,publicKey);
const [h,p,s]=jwt.split('.');
assert.deepEqual(JSON.parse(Buffer.from(h,'base64url')), {typ:'JWT',alg:'ES256'});
assert.deepEqual(JSON.parse(Buffer.from(p,'base64url')), {aud:'https://fcm.googleapis.com',exp:1700003600,sub:'mailto:push@example.invalid'});
assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(s,'base64url'),Buffer.from(h+'.'+p)),true);
for(const url of ['http://fcm.googleapis.com/fcm/send/x','https://fcm.googleapis.com.evil.invalid/x','https://fcm.googleapis.com@evil.invalid/x','https://user@fcm.googleapis.com/x','https://fcm.googleapis.com:8443/x','https://127.0.0.1/x','https://fcm.googleapis.com/x#fragment'])assert.throws(()=>P.endpoint(url));
await assert.rejects(()=>P.authorization({...config,publicKey:'abcd'}));
await assert.rejects(()=>P.authorization({...config,subject:'not-a-contact'}));
let requests=0;
for(const [status,out] of [[201,'accepted'],[202,'accepted'],[410,'expired'],[404,'expired'],[429,'retry'],[503,'retry'],[403,'rejected']]){
 assert.equal(await P.send(config,async(url,init)=>{requests++;assert.equal(url,config.url);assert.equal(init.method,'POST');assert.equal(init.redirect,'error');assert.equal(init.headers.TTL,'300');assert.equal('body' in init,false);return {status}}),out)
}
assert.equal(requests,7);
await assert.rejects(()=>P.send({...config,url:'https://evil.invalid/x'},async()=>{throw Error('unexpected network')}));
const handlers={},notifications=[],opened=[];
const sw={location:{origin:'https://example.invalid'},addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(...args)=>notifications.push(args)},clients:{matchAll:async()=>[{url:'https://evil.invalid/production/stock',focus:()=>{throw Error('external focus')}}],openWindow:async url=>opened.push(url)}};
runInNewContext(readFileSync(new URL('../production/pwa-sw.js',import.meta.url),'utf8'),{self:sw,URL});
let task;handlers.push({get data(){throw Error('untrusted payload read')},waitUntil:p=>task=p});await task;
assert.equal(notifications.length,1);assert.equal(notifications[0][0],'Controle de Estoque');assert.match(notifications[0][1].body,/entre para consultar/);
let closed=false;handlers.notificationclick({notification:{close(){closed=true},data:{url:'https://evil.invalid'}},waitUntil:p=>task=p});await task;
assert.equal(closed,true);assert.deepEqual(opened,['https://example.invalid/production/stock']);
let focused=false;sw.clients.matchAll=async()=>[{url:'https://example.invalid/production/stock?source=pwa',focus:async()=>{focused=true}}];
handlers.notificationclick({notification:{close(){}},waitUntil:p=>task=p});await task;assert.equal(focused,true);assert.equal(opened.length,1);
console.log('Web Push: assinatura VAPID, destinos restritos, respostas simuladas, aviso genérico e navegação fixa aprovados. Nenhum envio externo.');
