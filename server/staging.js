/* Staging only. Verified Google subject comes from the Worker, never from a request body. */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)};
const safeSubject=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x),'Identidade inválida.');return x};
const flags=['estoque','historico','compras','relatorios'];
const enrollmentCheck=(v,code)=>{if(!v){const e=Error('Cadastro recusado.');e.enrollmentCode=code;throw e}};
const profileRow=r=>({subject:r.subject,username:r.username,role:r.role,active:r.active===1,reimbursable:r.reimbursable===1,permissions:JSON.parse(r.permissions),revision:r.revision});
function create({db,principal,today}){
 const subject=safeSubject(principal.subject),fixture=root.EstoqueStagingFixture,store=root.EstoqueD1Store.create(db);
 const get=async s=>db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(s).first();
 async function admin(){const r=await get(subject);check(r&&r.active===1&&r.role==='admin','Acesso administrativo necessário.');return r}
 async function execute(action,input={}){
  if(['photoSetup','photoList','photoSave','photoBackup'].includes(action))return root.EstoquePhoto.create({db,principal,today,store,fixture}).execute(action,input);
  if(action==='identity'){const row=await get(subject);return {identity:'verified',subject,email:principal.email||null,profile:row?profileRow(row):null,operations:'disabled'}}
  if(action==='users'){await admin();const r=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY username LIMIT 100').all();return {users:r.results.map(profileRow)}}
  if(action==='saveUser'){
   const a=await admin();enrollmentCheck(typeof input.targetSubject==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(input.targetSubject),'USER_ID_INVALID');const target=input.targetSubject;enrollmentCheck(target!==subject,'USER_SELF');
   const permissions=Object.fromEntries(flags.map(f=>[f,input.flags?.[f]===true]));if(permissions.compras)permissions.estoque=true;
   enrollmentCheck(typeof input.active==='boolean'&&typeof input.reimbursable==='boolean','USER_PROFILE_INVALID');
   const old=await get(target);let r;
   try{
   if(old){enrollmentCheck(old.role==='usuario','USER_ADMIN_PROTECTED');enrollmentCheck(input.expectedRevision===old.revision,'USER_ALREADY_EXISTS');r=await db.prepare("UPDATE stock_users SET active=?,reimbursable=?,permissions=?,revision=revision+1 WHERE subject=? AND revision=? AND role='usuario' AND EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?)").bind(+input.active,+input.reimbursable,JSON.stringify(permissions),target,old.revision,subject,a.revision).run()}
   else{enrollmentCheck(typeof input.displayName==='string'&&input.displayName.trim().length>=2&&input.displayName.trim().length<=80,'USER_NAME_INVALID');enrollmentCheck(input.expectedRevision===undefined,'USER_ALREADY_EXISTS');r=await db.prepare("INSERT INTO stock_users(subject,username,role,active,reimbursable,permissions,revision) SELECT ?,?,'usuario',?,?,?,0 WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?) ON CONFLICT DO NOTHING").bind(target,input.displayName.trim(),+input.active,+input.reimbursable,JSON.stringify(permissions),subject,a.revision).run()}
   }catch(e){if(e.enrollmentCode)throw e;enrollmentCheck(false,'USER_DB_ERROR')}
   enrollmentCheck(r.success&&r.meta?.changes===1,'USER_CONFLICT');return {ok:true}
  }
  if(action==='permissionCheck'){
   const row=await store.lookupUser(subject),actions=['home','stock','history','reports','ownReimbursements','withdraw','shopping','manualEntry','settle','users','backup'];
   return {scope:'policy-only',active:row?.active===true,role:row?.role||null,checks:actions.map(action=>{let allowed=false;try{root.EstoqueServerPolicy.authorize(row,action);allowed=true}catch{}return {action,allowed}})};
  }
  if(action==='seed'){
   const a=await admin();const existing=await store.read();if(existing){fixture.assertFiction(existing.state);return {ok:true,existing:true}}
   const state=fixture.create();const r=await db.prepare("INSERT INTO stock_state(id,revision,payload) SELECT 1,0,? WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?) ON CONFLICT(id) DO NOTHING").bind(JSON.stringify(state),subject,a.revision).run();check(r.success,'Inicialização não concluída.');fixture.assertFiction((await store.read()).state);return {ok:true}
  }
  if(action==='testBackup'){
   await admin();const current=await store.read();check(current,'Inicialize a base fictícia.');fixture.assertFiction(current.state);
   check(Number.isSafeInteger(current.revision)&&current.revision>=0,'Revisão inválida.');
   return {format:'estoque-homologacao-backup-v1',revision:current.revision,state:current.state};
  }
  if(action==='audit'){
   await admin();const current=await store.read();check(current,'Inicialize a base fictícia.');fixture.assertFiction(current.state);
   const r=root.EstoqueFIFO.replay(current.state),entries=current.state.events.filter(e=>e.type==='entry'),exits=current.state.events.filter(e=>e.type==='exit'),quantity=r.balances.find(b=>b.productId==='p-homologacao').quantity;
   return {revision:current.revision,entries:entries.length,exits:exits.length,quantity,consistent:quantity===5000+entries.length*5000-exits.length*1000};
  }
  if(action==='restock'){
   await admin();const guarded={lookupUser:store.lookupUser,read:async()=>{const x=await store.read();check(x,'Inicialize a base fictícia.');fixture.assertFiction(x.state);const r=root.EstoqueFIFO.replay(x.state);check(r.balances.find(b=>b.productId==='p-homologacao').quantity===0,'Reposição permitida somente com saldo zero.');return x},commit:async x=>{fixture.assertFiction(x.next);return store.commit(x)}};
   return root.EstoqueService.create({verifySession:async()=>principal,store:guarded,today}).execute('verified','manualEntry',{requestId:input.requestId,productId:'p-homologacao',quantity:5000,unitCents:1000});
  }
  if(action==='shopping'){
   const guarded={lookupUser:store.lookupUser,read:async()=>{const x=await store.read();check(x,'Inicialize a base fictícia.');fixture.assertFiction(x.state);const r=root.EstoqueFIFO.replay(x.state);check(r.balances.find(b=>b.productId==='p-homologacao').quantity===0,'Compra de teste permitida somente com saldo zero.');return x},commit:async x=>{fixture.assertFiction(x.next);return store.commit(x)}};
   const items=Array.from({length:2},()=>({productId:'p-homologacao',quantity:5000,unitCents:1000}));
   return root.EstoqueService.create({verifySession:async()=>principal,store:guarded,today}).execute('verified','shopping',{requestId:input.requestId,items});
  }
  check(['home','stock','withdraw','withdrawBatch','history','reports','ownReimbursements','settle','productEdit'].includes(action),'Ação indisponível na homologação.');
  const guarded={lookupUser:store.lookupUser,read:async()=>{const x=await store.read();check(x,'Inicialize a base fictícia.');fixture.assertFiction(x.state);return x},commit:async x=>{fixture.assertFiction(x.next);return store.commit(x)}};
  const service=root.EstoqueService.create({verifySession:async()=>principal,store:guarded,today});
  if(action==='withdraw'){check(input.productId==='p-homologacao'&&input.quantity===1000,'Teste limitado a uma unidade fictícia.');}
  if(action==='withdrawBatch'){
   check(Array.isArray(input.items)&&input.items.length===1,'Homologação contém somente um produto.');
   const item=input.items[0];check(item?.productId==='p-homologacao'&&Number.isSafeInteger(item.quantity)&&item.quantity>=1000&&item.quantity<=50000&&item.quantity%1000===0,'Selecione de 1 a 50 unidades fictícias.');
   input={requestId:input.requestId,items:Array.from({length:item.quantity/1000},()=>({productId:'p-homologacao',quantity:1000}))};
  }
  if(action==='productEdit'){await admin();check(typeof input.expectedRevision==='number','Revisão obrigatória.');if(input.productId)check(typeof input.productId==='string','Produto inválido.');}
  if(action==='settle'){await admin();check(typeof input.reimbursementId==='string'&&!input.groupId,'Somente reembolso fictício novo.');return service.execute('verified','settle',{requestId:input.requestId,reimbursementId:input.reimbursementId})}
  if(action!=='withdraw'&&action!=='withdrawBatch')return service.execute('verified',action,input);
  // Retry only a confirmed CAS refusal, never ambiguous transport failures.
  // Keep the same request ID, date and permissions throughout the attempt.
  const day=today(),initial=await store.lookupUser(subject),authorized=JSON.stringify(root.EstoqueServerPolicy.authorize(initial,action));
  const retryService=root.EstoqueService.create({verifySession:async()=>principal,store:guarded,today:()=>day});
  for(let attempt=0;attempt<6;attempt++){
   const current=await store.lookupUser(subject);check(JSON.stringify(root.EstoqueServerPolicy.authorize(current,action))===authorized,'Permissões alteradas; solicite novamente.');
   try{return await retryService.execute('verified',action,input)}catch(e){if(e.code!=='STATE_CONFLICT'||attempt===5)throw e}
  }
 }
 return {execute};
}
root.EstoqueStaging={create};
})(globalThis);
