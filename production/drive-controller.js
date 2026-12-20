/* Isolated D1 production backup. Never writes to the database. */
(function(root){'use strict';
const check=(x,m)=>{if(!x)throw Error(m)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function extendsHistory(kind,previous,current){
 if(kind==='stock'){
  check(previous.format==='estoque-producao-estoque-v1'&&current.format===previous.format,'Ambiente de backup incompatível.');
  check(Number.isSafeInteger(previous.revision)&&Number.isSafeInteger(current.revision)&&current.revision>=previous.revision,'Revisão regrediu.');
  check(same(previous.state.archive,current.state.archive)&&previous.state.cutover===current.state.cutover,'Arquivo histórico divergente.');
  check(Array.isArray(previous.state.events)&&Array.isArray(current.state.events)&&previous.state.events.length<=current.state.events.length&&previous.state.events.every((e,i)=>same(e,current.state.events[i])),'Histórico de estoque divergente.');
  if(previous.revision===current.revision)check(same(previous,current),'Mesma revisão com conteúdo diferente.');
 }else{
  check(kind==='photos'&&previous.format==='estoque-producao-fotos-v1'&&current.format===previous.format,'Ambiente de backup incompatível.');
  check(Array.isArray(previous.events)&&Array.isArray(current.events)&&previous.events.length<=current.events.length&&previous.events.every((e,i)=>same(e,current.events[i])),'Histórico de fotos divergente.');
 }
 return true;
}
function create({auth,call,digest,validate,approveAccount}){
 const config={getToken:auth.getToken,getAccount:auth.getAccount};
 const stockDrive=root.EstoqueProductionDrive.create(config),photoDrive=root.EstoqueProductionPhotoDrive.create(config);
 const requireKind=(b,k)=>check(validate(b)===(k==='stock'?'estoque':'fotos'),'Backup de tipo incompatível.');
 const chains={stock:root.EstoqueProductionSync.create({remote:stockDrive,hash:digest,validate:b=>requireKind(b,'stock')}),photos:root.EstoqueProductionPhotoSync.create({remote:photoDrive,hash:digest,validate:b=>requireKind(b,'photos')})};
 let busy=false,serial=0;
 const guard=n=>check(n===serial&&auth.getAccount(),'Conta desconectada ou alterada.');
 const snapshot=async k=>{const b=await call(k==='stock'?'backup':'photoBackup');requireKind(b,k);return b};
 async function exclusive(fn){check(!busy,'Backup em andamento.');busy=true;const n=serial;try{guard(n);return await fn(n)}finally{busy=false}}
 async function send({initial=false}={}){return exclusive(async n=>{
  const result={};for(const k of ['stock','photos']){guard(n);const chain=chains[k],b=await snapshot(k),head=await chain.head(),prior=head?await chain.prepareRestore():null;
   guard(n);if(prior)extendsHistory(k,prior.state,b);else check(initial,'Primeira cópia exige envio manual.');
   result[k]=await chain.send({state:b,base:prior?.base||null,allowInitial:initial&&!head,unchanged:async raw=>{guard(n);const current=await snapshot(k);guard(n);return JSON.stringify(current)===raw}});
  }return result;
 })}
 async function verify(){return exclusive(async n=>{const result={};for(const k of ['stock','photos']){guard(n);const prior=await chains[k].prepareRestore(),b=await snapshot(k);guard(n);extendsHistory(k,prior.state,b);result[k]={exact:same(prior.state,b),hash:prior.base.hash}}return result})}
 return {connect:(hint=null)=>auth.connect({identify:stockDrive.identify,approve:approveAccount,hint}),disconnect:()=>{serial++;auth.disconnect()},connected:()=>!!auth.getAccount(),send,verify};
}
root.EstoqueProductionBackup={create,extendsHistory};
})(globalThis);
