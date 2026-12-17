// Dedicated production entrypoint. Never deploy to the staging Worker.
import '../migration/legacy.js';
import '../migration/fifo.js';
import './policy.js';
import './google-identity.js';
import './service.js';
import './d1-store.js';
import './photo.js';
import './backup-retention.js';
import './web-push.js';
import './push-devices.js';
import './push-delivery.js';
import '../production/recovery-format.js';

const ORIGIN='https://controle-estoque-2u3.pages.dev';
const CLIENT='813189699634-20sv95g6mqmlhtf5ahv2pplunvql7svg.apps.googleusercontent.com';
const CENTRAL_ORIGIN='https://central-financeira-5oc.pages.dev';
const CENTRAL_CLIENT='813189699634-3q83oirrh1743qptn2i2ij9q9ud10r17.apps.googleusercontent.com';
const MAX=1800000;
const readOnly=env=>env.ENABLE_PRODUCTION_READONLY==='true'&&env.ENABLE_PRODUCTION_SETUP==='true'&&env.ENABLE_PRODUCTION_IMPORT==='false'&&env.ENABLE_STOCK_API==='false';
const mode=env=>env.ENABLE_STOCK_API==='true'?'enabled':readOnly(env)?'read-only':'disabled';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const json=(status,body,origin)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
const day=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')};
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
async function readBody(req,max){
 const reader=req.body?.getReader();check(reader,'Corpo ausente.');
 const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,raw='';
 while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>max){await reader.cancel();throw Error('Requisição grande demais.')}raw+=decoder.decode(part.value,{stream:true})}
 const b=JSON.parse(raw+decoder.decode());check(b&&typeof b.action==='string'&&(b.input===undefined||(b.input&&typeof b.input==='object'&&!Array.isArray(b.input))),'Requisição inválida.');return b;
}
async function productionDB(env){
 const row=await env.STOCK_DB.prepare("SELECT environment FROM stock_environment WHERE id=1").first();
 check(row?.environment==='production','Banco de produção não identificado.');return env.STOCK_DB;
}
async function prepareImport(input,today){
 check(typeof input.cutover==='string'&&input.cutover===today,'Data de transição deve ser a data atual em São Paulo.');
 const archive=globalThis.EstoqueLegacy.importArchive(input.archive);
 const state=globalThis.EstoqueFIFO.empty(archive,input.cutover);
 const replay=globalThis.EstoqueFIFO.replay(state);
 const payload=JSON.stringify(state),bytes=new TextEncoder().encode(payload).length;
 check(bytes<=MAX,'Histórico excede limite do armazenamento atual.');
 return {state,payload,summary:{hash:await hash(payload),bytes,counts:archive.counts,inventoryCents:archive.inventoryCents,quarantineCents:archive.quarantineCents,warnings:archive.warnings,positiveOrphans:archive.quarantine.filter(x=>x.remaining>0).length,balances:replay.balances.length}};
}
async function scheduledBackup(env,scheduledTime){
 if(env.ENABLE_PRODUCTION_AUTO_BACKUP!=='true')return {status:'disabled'};
 const bucket=env.STOCK_BACKUPS;
 check(bucket&&typeof bucket.put==='function'&&typeof bucket.get==='function','Armazenamento privado de backup indisponível.');
 const db=await productionDB(env);
 const [stock,accounts,media]=await db.batch([
  db.prepare('SELECT revision,payload FROM stock_state WHERE id=1'),
  db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject LIMIT 1001'),
  db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq')
 ]);
 check([stock,accounts,media].every(x=>x.success)&&stock.results.length===1&&accounts.results.length<=1000,'Cópia agendada incompleta.');
 const s=stock.results[0];
 const backup={format:'estoque-producao-recuperacao-v1',stock:{format:'estoque-producao-estoque-v1',revision:s.revision,state:JSON.parse(s.payload)},users:accounts.results.map(u=>({...u,permissions:JSON.parse(u.permissions)})),photos:{format:'estoque-producao-fotos-v1',events:media.results}};
 globalThis.EstoqueRecoveryFormat.validate(backup,{replay:globalThis.EstoqueFIFO.replay,validatePhotos:p=>globalThis.EstoquePhoto.validateArchive(p,p.format)});
 const digest=await hash(JSON.stringify(backup));
 const payload=JSON.stringify({format:'estoque-producao-envelope-v1',hash:digest,backup});
 const size=new TextEncoder().encode(payload).length;check(size<=6000000,'Backup excede limite de recuperação.');
 const utc=new Date(scheduledTime).toISOString().slice(0,10);
 const key='production/recovery/'+utc+'/'+digest+'.json';
 // Create only, never overwrite or delete an earlier copy.
 const written=await bucket.put(key,payload,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json'},customMetadata:{sha256:digest}});
 const saved=await bucket.get(key);
 check(saved&&saved.size===size&&(await saved.text())===payload,'Backup não confirmado após leitura.');
 return {status:written?'saved':'unchanged',revision:s.revision,bytes:size};
}
// A separate route and OAuth audience; Central credentials never enter stock operations.
async function centralRead(req,env,verify){
 const allowed=req.headers.get('Origin')===CENTRAL_ORIGIN?CENTRAL_ORIGIN:undefined;
 if(!allowed)return json(403,{error:'Origem não autorizada.'});
 if(env.ENABLE_PRODUCTION_CENTRAL_READ!=='true'||mode(env)==='disabled')return json(503,{error:'Integração Central desativada.'},allowed);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'Authorization','Vary':'Origin','Cache-Control':'no-store'}});
 if(req.method!=='GET')return json(405,{error:'Somente leitura.'},allowed);
 const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
 if(!token)return json(401,{error:'Autenticação necessária.'},allowed);
 let principal;try{principal=await verify(token);check(/^[A-Za-z0-9_-]{1,80}$/.test(principal.subject)&&typeof principal.email==='string'&&principal.email.length<=254&&principal.email.includes('@'),'Identidade inválida.')}catch{return json(401,{error:'Sessão inválida.'},allowed)}
 try{
  const db=await productionDB(env);
  const row=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
  if(row?.role!=='admin'||row.active!==1)return json(403,{error:'Acesso administrativo necessário.'},allowed);
  const stock=await db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first();
  check(stock&&Number.isSafeInteger(stock.revision)&&stock.revision>=0&&typeof stock.payload==='string'&&new TextEncoder().encode(stock.payload).length<=MAX,'Estoque indisponível.');
  const state=JSON.parse(stock.payload);globalThis.EstoqueFIFO.replay(state);
  const backup={format:'estoque-producao-estoque-v1',revision:stock.revision,state};
  const digest=await hash(JSON.stringify(backup));
  const live=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
  if(live?.role!=='admin'||live.active!==1||live.revision!==row.revision)return json(403,{error:'Perfil alterado; entre novamente.'},allowed);
  return json(200,{format:'estoque-central-read-v1',email:principal.email,checkedAt:new Date().toISOString(),envelope:{format:'estoque-producao-envelope-v1',hash:digest,backup}},allowed);
 }catch{return json(503,{error:'Fonte de estoque indisponível.'},allowed)}
}
export function createProduction({verifyToken,verifyCentralToken,today=day}={}){
 let identity,centralIdentity;
 return {async scheduled(controller,env){
  if(controller.cron==='*/5 * * * *'){
   if(!globalThis.EstoquePushDelivery.generation(env))return;
   try{const db=await productionDB(env),result=await globalThis.EstoquePushDelivery.run({db,env});console.log('stock-push-delivery',JSON.stringify(result))}
   catch{console.error('stock-push-delivery failed');throw Error('Falha na rotina de notificações.')}
   return;
  }
  // Keep the existing hourly backup independent from push delivery.
  if(controller.cron&&controller.cron!=='0 * * * *')return;
  try{const result=await scheduledBackup(env,controller.scheduledTime);console.log('stock-auto-backup',JSON.stringify(result));}
  catch{console.error('stock-auto-backup failed');throw Error('Falha no backup automático de produção.');}
 },async fetch(req,env){
  const path=new URL(req.url).pathname,origin=req.headers.get('Origin'),allowed=origin===ORIGIN?ORIGIN:undefined;
  if(req.method==='GET'&&(path==='/'||path==='/health')){
   try{const db=await productionDB(env);await db.prepare('SELECT id FROM stock_state LIMIT 1').first();await db.prepare('SELECT subject FROM stock_users LIMIT 1').first();await db.prepare('SELECT seq FROM stock_photo_events LIMIT 1').first();return json(200,{status:'ok',mode:'production',database:'connected',operations:mode(env)})}catch{return json(503,{status:'unavailable',mode:'production',operations:'disabled'})}
  }
  if(path==='/api/central/stock')return centralRead(req,env,token=>{centralIdentity??=globalThis.EstoqueGoogleIdentity.create({clientId:CENTRAL_CLIENT});return (verifyCentralToken||centralIdentity.verify)(token)});
  if(path!=='/api/stock')return json(404,{error:'Rota inexistente.'});
  if(!allowed)return json(403,{error:'Origem não autorizada.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'}});
  if(req.method!=='POST')return json(405,{error:'Método não permitido.'},allowed);
  if(env.ENABLE_PRODUCTION_SETUP!=='true'&&env.ENABLE_STOCK_API!=='true')return json(503,{error:'API de produção bloqueada.'},allowed);
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];if(!token)return json(401,{error:'Autenticação necessária.'},allowed);
  let principal;try{identity??=globalThis.EstoqueGoogleIdentity.create({clientId:CLIENT});principal=await (verifyToken||identity.verify)(token);check(/^[A-Za-z0-9_-]{1,80}$/.test(principal.subject),'Identidade inválida.')}catch{return json(401,{error:'Sessão inválida.'},allowed)}
  if(!req.headers.get('Content-Type')?.startsWith('application/json'))return json(415,{error:'Formato inválido.'},allowed);
  let db;try{db=await productionDB(env)}catch{return json(503,{error:'Banco de produção indisponível.'},allowed)}
  try{
   const body=await readBody(req,MAX),input=body.input||{},action=body.action,store=globalThis.EstoqueD1Store.create(db);
   const row=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
   const admin=row?.role==='admin'&&row.active===1;
   if(action==='identity')return json(200,{identity:'verified',subject:principal.subject,email:principal.email,profile:row?{subject:row.subject,username:row.username,role:row.role,active:row.active===1,reimbursable:row.reimbursable===1,permissions:JSON.parse(row.permissions),revision:row.revision}:null,operations:mode(env)},allowed);
   if(action==='importPreview'||action==='importCommit'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    if(env.ENABLE_PRODUCTION_SETUP!=='true'||env.ENABLE_STOCK_API==='true')return json(409,{error:'Importação permitida somente durante preparação.'},allowed);
    check(!(await store.read()),'Estoque já inicializado. Nenhum dado substituído.');
    const prepared=await prepareImport(input,today());
    if(action==='importPreview')return json(200,{...prepared.summary,committed:false},allowed);
    if(env.ENABLE_PRODUCTION_IMPORT!=='true')return json(409,{error:'Gravação de importação desativada.'},allowed);
    check(input.expectedHash===prepared.summary.hash,'Arquivo diferente da conferência.');
    check(prepared.summary.positiveOrphans===0,'Existem lotes órfãos com saldo. Reconcilie antes de importar.');
    const result=await db.prepare("INSERT INTO stock_state(id,revision,payload) SELECT 1,0,? WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?) AND EXISTS(SELECT 1 FROM stock_environment WHERE id=1 AND environment='production') ON CONFLICT(id) DO NOTHING").bind(prepared.payload,principal.subject,row.revision).run();
    check(result.success&&result.meta?.changes===1,'Importação não confirmada. Confira o estado antes de repetir.');
    return json(200,{...prepared.summary,committed:true},allowed);
   }
   if(env.ENABLE_STOCK_API!=='true'){
    const reads=admin?['home','stock','history','reports','ownReimbursements','users','backup','photoList','photoBackup','recoveryBackup','backupRetentionPreview']:['home','stock','history','reports','ownReimbursements','photoList'];
    if(!readOnly(env)||row?.active!==1||!reads.includes(action))return json(503,{error:'Operações reais bloqueadas.'},allowed);
    // Existing service and photo authorization still enforce the individual profile.
   }
   if(['pushConfig','pushDevices','pushSubscribe','pushRevoke'].includes(action)){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    const enabled=env.ENABLE_PRODUCTION_PUSH_REGISTRATION==='true';
    const devices=globalThis.EstoquePushDevices.create({db,principal,row,enabled,deliveryGeneration:globalThis.EstoquePushDelivery.generation(env),publicKey:env.PUSH_VAPID_PUBLIC_KEY});
    return json(200,await devices.execute(action,input),allowed);
   }
   if(action==='backupRetentionPreview'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    if(env.ENABLE_PRODUCTION_RETENTION_PREVIEW!=='true')return json(503,{error:'Simulação de retenção ainda desativada no servidor.'},allowed);
    const result=await globalThis.EstoqueBackupRetention.preview(env.STOCK_BACKUPS);
    const live=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
    if(live?.role!=='admin'||live.active!==1||live.revision!==row.revision)return json(403,{error:'Perfil alterado; entre novamente.'},allowed);
    return json(200,result,allowed);
   }
   if(action==='recoveryBackup'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    // One D1 batch: obtain a consistent point-in-time view of the three tables.
    const [stock,accounts,media]=await db.batch([
     db.prepare('SELECT revision,payload FROM stock_state WHERE id=1'),
     db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject LIMIT 1001'),
     db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq')
    ]);
    check([stock,accounts,media].every(x=>x.success)&&stock.results.length===1&&accounts.results.length<=1000,'Cópia incompleta.');
    const s=stock.results[0],state=JSON.parse(s.payload),replay=globalThis.EstoqueFIFO.replay(state);
    const photos={format:'estoque-producao-fotos-v1',events:media.results};
    globalThis.EstoquePhoto.validateArchive(photos,photos.format);
    check(photos.events.every(e=>replay.products.some(p=>p.id===e.productId)),'Foto sem produto correspondente.');
    check(accounts.results.some(u=>u.subject===principal.subject&&u.role==='admin'&&u.active===1&&u.revision===row.revision),'Perfil alterado durante conferência.');
    return json(200,{format:'estoque-producao-recuperacao-v1',stock:{format:'estoque-producao-estoque-v1',revision:s.revision,state},users:accounts.results.map(u=>({...u,permissions:JSON.parse(u.permissions)})),photos},allowed);
   }
   if(action==='users'||action==='saveUser'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    if(action==='users'){
     const rows=await db.prepare("SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY username LIMIT 100").all();
     return json(200,{users:rows.results.map(u=>({...u,active:u.active===1,reimbursable:u.reimbursable===1,permissions:JSON.parse(u.permissions)}))},allowed);
    }
    const target=input.targetSubject;
    check(typeof target==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(target)&&target!==principal.subject,'Identidade inválida.');
    check(typeof input.active==='boolean'&&typeof input.reimbursable==='boolean','Perfil inválido.');
    const flags=Object.fromEntries(['estoque','historico','compras','relatorios'].map(f=>[f,input.flags?.[f]===true]));
    if(flags.compras)flags.estoque=true;
    const old=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(target).first();
    let result;
    if(old){
     check(old.role==='usuario'&&Number.isSafeInteger(input.expectedRevision)&&input.expectedRevision===old.revision,'Cadastro protegido ou desatualizado.');
     result=await db.prepare("UPDATE stock_users SET active=?,reimbursable=?,permissions=?,revision=revision+1 WHERE subject=? AND revision=? AND role='usuario' AND EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?)").bind(+input.active,+input.reimbursable,JSON.stringify(flags),target,old.revision,principal.subject,row.revision).run();
    }else{
     const name=input.displayName;
     check(typeof name==='string'&&name.trim().length>=2&&name.trim().length<=80&&!/[\u0000-\u001f\u007f]/.test(name)&&input.expectedRevision===undefined,'Nome ou revisão inválida.');
     result=await db.prepare("INSERT INTO stock_users(subject,username,role,active,reimbursable,permissions,revision) SELECT ?,?,'usuario',?,?,?,0 WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?) ON CONFLICT DO NOTHING").bind(target,name.trim(),+input.active,+input.reimbursable,JSON.stringify(flags),principal.subject,row.revision).run();
    }
    check(result.success&&result.meta?.changes===1,'Cadastro não confirmado. Atualize a lista.');
    return json(200,{ok:true},allowed);
   }
   if(['photoList','photoSave','photoBackup'].includes(action)){
    if(!row||row.active!==1||(!admin&&(action!=='photoList'||!(JSON.parse(row.permissions).estoque===true||JSON.parse(row.permissions).compras===true))))return json(403,{error:'Acesso às fotos não autorizado.'},allowed);
    const photos=globalThis.EstoquePhoto.create({db,principal,today,store,fixture:{assertFiction:state=>globalThis.EstoqueFIFO.replay(state)},format:'estoque-producao-fotos-v1'});
    return json(200,await photos.execute(action,input),allowed);
   }
   const service=globalThis.EstoqueService.create({verifySession:async()=>principal,store,today,includeLegacyReports:true});
   const result=await service.execute(token,action,input);
   return json(200,action==='backup'?{...result,format:'estoque-producao-estoque-v1'}:result,allowed);
  }catch{return json(400,{error:'Operação recusada. Confira arquivo, permissão, revisão e saldo.'},allowed)}
 }};
}
export default createProduction();
