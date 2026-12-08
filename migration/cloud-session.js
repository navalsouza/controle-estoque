/* Sessão de sincronização, armazenamento local e proteção contra perda de dados.
 * O armazenamento e a autorização são injetados. Dados reais jamais entram no código.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)};
function create({storage,key,readState,replaceState,validate,protocol,hash,getAccount,confirmAction,notify=()=>{},delay=12000,schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id)}){
 check(storage&&key&&typeof readState==='function'&&typeof replaceState==='function'&&typeof validate==='function'&&protocol&&typeof getAccount==='function'&&typeof confirmAction==='function','Configuração incompleta.');
 const baseKey=key+'.cloudBase',pinKey=key+'.cloudAccount',backupKey=key+'.beforeRestore',prefKey=key+'.autoPreference';
 let busy=false,auto=false,stale=false,timer=null,lastMessage='Aguardando conexão Google.';
 const status=(msg)=>{if(msg)lastMessage=msg;notify({msg:lastMessage,busy,auto,stale,connected:!!getAccount()&&!stale&&storage.getItem(pinKey)===getAccount()})};
 const current=()=>JSON.stringify(readState());
 const account=()=>{const a=getAccount();check(a&&storage.getItem(pinKey)===a,'Conta não vinculada ou alterada.');return a};
 function base(){const raw=storage.getItem(baseKey);if(!raw)return null;try{const b=JSON.parse(raw);return b&&b.account===getAccount()?{id:b.id,hash:b.hash}:null}catch{return null}}
 function setBase(b,a){storage.setItem(baseKey,JSON.stringify({...b,account:a}))}
 function unchanged(raw,a){return !stale&&getAccount()===a&&storage.getItem(pinKey)===a&&current()===raw&&storage.getItem(key)===raw}
 function stop(msg){auto=false;if(timer!==null)cancel(timer);timer=null;if(msg)status(msg)}
 async function bind(){
  check(!busy&&!stale,'Recarregue a página.');const a=getAccount();check(a,'Conecte ao Google.');const pinned=storage.getItem(pinKey);
  if(pinned)check(pinned===a,'Conta diferente da vinculada.');else{check(await confirmAction('Vincular esta conta Google ao aplicativo?'),'Vinculação cancelada.');check(getAccount()===a&&!stale,'Conta alterada.');storage.setItem(pinKey,a)}
  status('Conta vinculada.');
 }
 async function exclusive(fn){check(!busy&&!stale,'Operação em andamento ou outra aba alterou os dados.');busy=true;status('');try{return await fn()}finally{busy=false;status('');if(auto)await checkDirty()}}
 async function checkDirty(){
  try{if(!auto||stale)return;if(!getAccount()){stop('Autorização encerrada.');return}const b=base();if(!b||await hash(current())!==b.hash)changed()}catch(e){stop(e.message)}
 }
 async function enable(){
  return exclusive(async()=>{stop();const a=account(),raw=current(),b=base();
   if(!unchanged(raw,a)||!b||!(await protocol.canAuto({state:JSON.parse(raw),base:b}))||!unchanged(raw,a)){status('Automático pausado: confira as versões e envie ou restaure manualmente.');return false}
   storage.setItem(prefKey,'on');auto=true;status('Envio automático ativo.');return true;
  });
 }
 async function send(automatic=false){return exclusive(async()=>{
  try{const a=account(),raw=current(),b=base();check(!automatic||auto,'Automático desativado.');check(unchanged(raw,a),'Salve e confira os dados locais antes de enviar.');const state=validate(JSON.parse(raw));
   if(!automatic){check(await confirmAction('Criar nova versão no Google Drive sem substituir versões anteriores?'),'Envio cancelado.')}
   const r=await protocol.send({state,base:b,allowInitial:!automatic,unchanged:t=>unchanged(t,a)&&(!automatic||auto)});
   check(getAccount()===a&&!stale&&storage.getItem(pinKey)===a,'Conta ou dados alterados; confira o histórico antes de continuar.');setBase(r.base,a);status(r.status==='saved'?'Nova versão conferida.':'Sem alterações.');return r;
  }catch(e){stop(e.message);throw e}
 })}
 async function inspect(){return exclusive(async()=>{
  const a=account(),raw=current(),b=base();check(unchanged(raw,a),'Dados locais mudaram.');const localHash=await hash(raw),remote=await protocol.head();check(unchanged(raw,a),'Dados locais mudaram durante a conferência.');
  const clean=!!b&&localHash===b.hash,matching=!!remote&&localHash===remote.hash;
  const state=!remote?'absent':matching?'current':clean?'newer':!b?'unlinked':'divergent';
  const messages={absent:'Nenhuma versão remota encontrada.',current:'Dados locais e Drive correspondem.',newer:'Existe versão mais recente no Drive. Atualize com segurança.',unlinked:'Versão local não vinculada ao histórico remoto.',divergent:'Alterações locais pendentes ou conflito. Preserve o backup local.'};
  status(messages[state]);return {state,clean,matching};
 })}
 async function restore({requireClean=false}={}){return exclusive(async()=>{
  stop();const a=account(),raw=current();check(unchanged(raw,a),'Salve e confira os dados locais antes de restaurar.');
  if(requireClean){const b=base();check(b&&await hash(raw)===b.hash,'Há dados locais não sincronizados. Exporte a cópia local antes de qualquer substituição.');check(unchanged(raw,a),'Dados locais mudaram.');}
  const r=await protocol.prepareRestore();validate(r.state);
  check(await confirmAction('Restaurar a versão do Drive? Uma cópia local anterior será preservada.'),'Restauração cancelada.');
  check(unchanged(raw,a),'Dados locais mudaram.');
  check((await protocol.head())?.id===r.base.id&&unchanged(raw,a),'Versão remota ou local mudou.');
  const oldBase=storage.getItem(baseKey);
  storage.setItem(backupKey,raw);check(storage.getItem(backupKey)===raw,'Backup local não confirmado.');
  check(unchanged(raw,a),'Dados locais mudaram antes da restauração.');setBase(r.base,a);
  try{await replaceState(r.state);check(current()===JSON.stringify(r.state)&&storage.getItem(key)===current(),'Restauração não confirmada.')}
  catch(e){if(oldBase===null)storage.removeItem(baseKey);else storage.setItem(baseKey,oldBase);throw e}
  status('Versão restaurada; backup anterior preservado.');return r;
 })}
 function changed(){if(!auto||busy||stale)return;if(timer!==null)cancel(timer);timer=schedule(()=>{timer=null;send(true).catch(e=>stop(e.message))},delay);status('Alterações locais; envio pendente.')}
 function disable(){storage.setItem(prefKey,'off');stop('Envio automático desativado.')}
 function invalidate(){stale=true;stop('Outra aba alterou os dados. Recarregue antes de sincronizar.')}
 function wantsAuto(){return storage.getItem(prefKey)!=='off'}
 return {bind,send,restore,inspect,enable,disable,changed,invalidate,stop,wantsAuto,base,backup:()=>storage.getItem(backupKey),state:()=>({auto,busy,stale})};
}
root.EstoqueCloudSession={create};
})(globalThis);
