/* Future production-only administrative backup bridge. NOT published in Pages.
 * Source must be the authenticated server after approved cutover; never the staging Worker.
 * Existing Drive head is mandatory. Archive and event-prefix comparisons prevent replacing history.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function create({fetchSnapshot,protocol,engine=root.EstoqueFIFO,confirmPublish}){
 check(typeof fetchSnapshot==='function'&&typeof protocol?.prepareRestore==='function'&&typeof protocol?.send==='function'&&typeof confirmPublish==='function','Integração incompleta.');
 let busy=false;
 async function snapshot(){const b=await fetchSnapshot();check(b?.format==='estoque-admin-pilot-v1'&&Number.isSafeInteger(b.revision)&&b.revision>=0,'Exportação administrativa inválida.');check(b.state?.archive?.schema==='estoque-legacy-v1'&&Array.isArray(b.state.events),'Estado inválido.');check(!b.state.archive.products?.some(p=>p.id==='p-homologacao'),'Base fictícia proibida.');engine.replay(b.state);return b}
 async function publish(){
  check(!busy,'Envio em andamento.');busy=true;try{
   const b=await snapshot(),old=await protocol.prepareRestore();check(old?.state&&old.base,'Backup real existente obrigatório.');
   engine.replay(old.state);check(same(b.state.archive,old.state.archive)&&b.state.cutover===old.state.cutover,'Histórico ou transição divergente; envio bloqueado.');
   check(b.state.events.length>=old.state.events.length&&old.state.events.every((e,i)=>same(e,b.state.events[i])),'O servidor não preserva todas as operações da última versão do Drive.');
   check(await confirmPublish({revision:b.revision,events:b.state.events.length,newEvents:b.state.events.length-old.state.events.length}),'Envio cancelado.');
   return await protocol.send({state:b.state,base:old.base,allowInitial:false,unchanged:async raw=>{const current=await snapshot();return current.revision===b.revision&&JSON.stringify(current.state)===raw}});
  }finally{busy=false}
 }
 return {publish};
}
root.EstoqueServerBackupBridge={create};
})(globalThis);
