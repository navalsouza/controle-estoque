(function(root){'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const pattern=/^[a-f0-9]{64}$/;
function publicBytes(value){
 check(typeof value==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(value),'Chave pública inválida.');
 const bytes=Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
 check(bytes.length===65&&bytes[0]===4,'Chave pública inválida.');
 return bytes;
}
async function deviceId(endpoint){
 check(typeof endpoint==='string'&&endpoint.length<=2048&&endpoint.startsWith('https://'),'Inscrição inválida.');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint))),b=>b.toString(16).padStart(2,'0')).join('');
}
function validConfig(config){
 return config?.enabled===true&&typeof config.deliveryEnabled==='boolean'&&typeof config.publicKey==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(config.publicKey);
}
function sameKey(subscription,key){
 const current=subscription?.options?.applicationServerKey;
 if(!current)return false;
 const bytes=new Uint8Array(current);
 return bytes.length===key.length&&bytes.every((b,i)=>b===key[i]);
}
async function register({manager,permission,config,label,call,isCurrent}){
 check(validConfig(config)&&permission==='granted'&&isCurrent(),'Autorização de notificações indisponível.');
 label=String(label??'').trim();check(label.length>=1&&label.length<=60&&!/[\u0000-\u001f\u007f]/.test(label),'Informe um nome de dispositivo válido.');
 const key=publicBytes(config.publicKey);
 let subscription=await manager.getSubscription(),created=false,attempted=false;
 try{
  check(isCurrent(),'Sessão alterada.');
  if(subscription)check(sameKey(subscription,key),'Inscrição anterior usa outra chave. Desative este dispositivo antes de renovar.');
  else{subscription=await manager.subscribe({userVisibleOnly:true,applicationServerKey:key});created=true}
  check(isCurrent(),'Sessão alterada.');
  const id=await deviceId(subscription.endpoint);check(isCurrent(),'Sessão alterada.');
  attempted=true;
  const response=await call('pushSubscribe',{endpoint:subscription.endpoint,label,consent:true,publicKey:config.publicKey});
  check(isCurrent()&&response?.id===id&&pattern.test(response.id),'Cadastro não confirmado. Consulte os dispositivos.');
  return response;
 }catch(e){
  if(created&&subscription&&(!attempted||!isCurrent()))try{await subscription.unsubscribe()}catch{}
  // Once the API was called, keep the local subscription so a possibly committed
  // registration can be revoked. Never claim success on an ambiguous response.
  throw e;
 }
}
async function revoke({manager,call,id,isCurrent}){
 check(isCurrent()&&typeof id==='string'&&pattern.test(id),'Dispositivo inválido.');
 const subscription=manager?await manager.getSubscription():null;
 const localId=subscription?await deviceId(subscription.endpoint):null;
 check(isCurrent(),'Sessão alterada.');
 const response=await call('pushRevoke',{id});
 check(isCurrent()&&response?.ok===true,'Revogação não confirmada.');
 if(localId===id)try{if(!await subscription.unsubscribe()&&await manager.getSubscription())return {server:true,local:false}}catch{return {server:true,local:false}}
 return {server:true,local:true};
}
async function logout({manager,call,isCurrent,admin}){
 if(!manager)return {server:true,local:true};
 const subscription=await manager.getSubscription();
 if(!subscription)return {server:true,local:true};
 let server=false,local=false;
 if(admin&&isCurrent())try{const id=await deviceId(subscription.endpoint);if(isCurrent())server=(await call('pushRevoke',{id}))?.ok===true}catch{}
 try{local=await subscription.unsubscribe()||!(await manager.getSubscription())}catch{}
 return {server,local};
}
root.EstoquePushClient={publicBytes,deviceId,validConfig,register,revoke,logout};
})(globalThis);
