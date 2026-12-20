import '../google-identity.js';
import {collectScheduled} from './collector.mjs';
import {acceptAppsPush,consolidateBarraca} from './apps-push.mjs';
import {normalizeDays,toPeriods,storeDays} from './barraca-days.mjs';

const sources={
 'https://central-financeira-5oc.pages.dev':{methods:['PUT','GET'],aud:'813189699634-3q83oirrh1743qptn2i2ij9q9ud10r17.apps.googleusercontent.com'},
 'https://personal-financeiro.pages.dev':{methods:['GET'],aud:'813189699634-kavqlsrb1sa3m0aeb5anhahd2oqhh6ba.apps.googleusercontent.com'}
};
const period=/^20\d{2}-(0[1-9]|1[0-2])$/;
const stamp=/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const fields=['sales','labor','expenses','cmv','operatingResult','purchases'];
const amount=v=>Number.isSafeInteger(v)&&Math.abs(v)<=10**12;
function validate(s,month,now){
 if(!s||typeof s!=='object'||Object.keys(s).length!==9||s.format!=='central-personal-summary-v1'||s.month!==month||typeof s.exportedAt!=='string'||!stamp.test(s.exportedAt)||!Number.isFinite(Date.parse(s.exportedAt))||new Date(s.exportedAt).toISOString()!==s.exportedAt||Date.parse(s.exportedAt)>now+300000)throw Error('Resumo inválido.');
 if(!['sales','labor','expenses','cmv'].every(k=>s[k]===null||amount(s[k])&&s[k]>=0)||!amount(s.purchases)||s.purchases<0||!(s.operatingResult===null||amount(s.operatingResult)))throw Error('Valores inválidos.');
 if(s.sales===null?(s.labor!==null||s.expenses!==null):(s.labor===null||s.expenses===null))throw Error('Cobertura inválida.');
 if(s.sales===null||s.cmv===null?s.operatingResult!==null:s.operatingResult!==s.sales-s.labor-s.expenses-s.cmv)throw Error('Resultado não confere.');
 return {format:s.format,month,exportedAt:s.exportedAt,...Object.fromEntries(fields.map(k=>[k,s[k]]))};
}
async function readJson(req,max=4096){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')||!req.body)throw Error('Formato inválido.');
 const reader=req.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,raw='';
 while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw Error('Resumo excede o limite.');}raw+=decoder.decode(value,{stream:true})}
 return JSON.parse(raw+decoder.decode());
}
async function writeSummary(db,subject,summary){
 const {month,exportedAt}=summary;
 const payload=JSON.stringify(summary),metrics=JSON.stringify(fields.map(k=>summary[k]));
 const write=await db.prepare('INSERT INTO sia_business_summary(subject, month, observed_at, metrics, payload) VALUES(?,?,?,?,?) ON CONFLICT(subject, month) DO UPDATE SET observed_at=excluded.observed_at, metrics=excluded.metrics, payload=CASE WHEN excluded.metrics=sia_business_summary.metrics THEN sia_business_summary.payload ELSE excluded.payload END WHERE excluded.observed_at>sia_business_summary.observed_at').bind(subject,month,exportedAt,metrics,payload).run();
 const row=await db.prepare('SELECT observed_at,metrics,payload FROM sia_business_summary WHERE subject=? AND month=?').bind(subject,month).first();
 if(!row)return {status:'missing'};
 if(row.metrics!==metrics)return {status:'conflict'};
 return {status:write.meta?.changes&&row.payload===payload?'saved':'unchanged'};
}
export function createRelay({verify,now=Date.now}={}){
 const identity=new Map();
 const auth=verify||((token,aud)=>{
  if(!identity.has(aud))identity.set(aud,globalThis.EstoqueGoogleIdentity.create({clientId:aud}));
  return identity.get(aud).verify(token);
 });
 return {async fetch(req,env){
  const origin=req.headers.get('Origin'),policy=origin&&Object.hasOwn(sources,origin)?sources[origin]:null;
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin',...(policy?{'Access-Control-Allow-Origin':origin}:{})};
  const json=(status,data)=>Response.json(data,{status,headers});
  const url=new URL(req.url),month=url.searchParams.get('month');
  if(url.pathname!=='/v1/business-summary')return json(404,{error:'Rota inexistente.'});
  if(!policy)return json(403,{error:'Origem não autorizada.'});
  if(env.SIA_ENABLED!=='true'||!env.SIA_DB||!env.STOCK_ACCOUNTS)return json(503,{error:'Sincronização ainda não ativada.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':policy.methods.join(', '),'Access-Control-Allow-Headers':'Authorization, Content-Type'}});
  if(!policy.methods.includes(req.method))return json(405,{error:'Método não permitido.'});
  if(!month||url.searchParams.getAll('month').length!==1||!period.test(month))return json(400,{error:'Competência inválida.'});
  const bearer=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
  if(!bearer)return json(401,{error:'Autenticação necessária.'});
  let subject;
  try{subject=(await auth(bearer,policy.aud)).subject;if(typeof subject!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(subject))throw Error();}
  catch{return json(401,{error:'Sessão inválida.'});}
  try{
   const scope=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
   if(scope?.environment!=='production')return json(503,{error:'Cadastro de origem indisponível.'});
   const user=await env.STOCK_ACCOUNTS.prepare('SELECT role,active FROM stock_users WHERE subject=?').bind(subject).first();
   if(user?.active!==1||user.role!=='admin')return json(403,{error:'Acesso administrativo necessário.'});
   const db=env.SIA_DB;
   const read=()=>db.prepare('SELECT observed_at,metrics,payload FROM sia_business_summary WHERE subject=? AND month=?').bind(subject,month).first();
   if(req.method==='GET'){
    const row=await read();
    return row?json(200,{summary:validate(JSON.parse(row.payload),month,now()),observedAt:row.observed_at}):json(404,{code:'summary_missing',error:'Resumo ainda indisponível.'});
   }
   if(env.SIA_DAILY_ENABLED==='true'&&subject===env.SIA_SYNC_OWNER_SUB){
    const authoritative=await db.prepare("SELECT observed_at FROM sia_barraca_days WHERE subject=? AND source='sheet'").bind(subject).first();
    if(authoritative)return json(409,{error:'Esta competência é atualizada pela integração diária.'});
   }
   let summary;try{summary=validate(await readJson(req),month,now());}catch{return json(400,{error:'Resumo inválido.'});}
   const result=await writeSummary(db,subject,summary);
   if(result.status==='missing')return json(503,{error:'Gravação não confirmada.'});
   if(result.status==='conflict')return json(409,{error:'Já existe um resumo mais recente ou conflitante.'});
   return json(200,{status:result.status,checkedAt:new Date(now()).toISOString()});
  }catch{return json(503,{error:'Sincronização indisponível.'});}
 }};
}
const barracaOrigin='https://controle-barraca.pages.dev';
const barracaAudience='813189699634-1ed33gp9lstfkev1q492po6tqnhmnjr0.apps.googleusercontent.com';
function createClosingIngress(verify,now){
 let verifier;
 return async(req,env)=>{
  const origin=req.headers.get('Origin');
  if(origin!==barracaOrigin)return Response.json({code:'origin'},{status:403});
  const headers={'Access-Control-Allow-Origin':barracaOrigin,'Vary':'Origin','Cache-Control':'no-store'};
  const json=(status,code)=>Response.json({code},{status,headers});
  if(env.SIA_ENABLED!=='true'||env.SIA_DAILY_ENABLED!=='true'||!env.SIA_DB||!env.STOCK_ACCOUNTS)return json(503,'disabled');
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'PUT','Access-Control-Allow-Headers':'Authorization, Content-Type'}});
  if(req.method!=='PUT')return json(405,'method');
  if(env.SIA_OUTBOX_ENABLED==='true')return json(503,'outbox_mode');
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
  if(!token)return json(401,'authorization');
  let subject;
  try{
   const checkToken=verify||((value,aud)=>{verifier??=globalThis.EstoqueGoogleIdentity.create({clientId:aud});return verifier.verify(value);});
   subject=(await checkToken(token,barracaAudience)).subject;
  }catch{return json(401,'authorization');}
  if(typeof subject!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(subject)||subject!==env.SIA_SYNC_OWNER_SUB)return json(403,'owner');
  try{
   const account=await env.STOCK_ACCOUNTS.prepare('SELECT role,active FROM stock_users WHERE subject=?').bind(subject).first();
   if(account?.role!=='admin'||account.active!==1)return json(403,'owner');
   const bank=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
   if(bank?.environment!=='production')return json(503,'source');
   let at,rows;
   const time=now(),periods=toPeriods(time);
   try{
    const payload=await readJson(req,10500);
    const stamp=Date.parse(payload?.collectedAt);
    if(payload?.format!=='sia-barraca-daily-v2'||Object.keys(payload).length!==3||!Number.isFinite(stamp)||Math.abs(stamp-time)>300000||new Date(stamp).toISOString()!==payload.collectedAt)throw Error();
    at=payload.collectedAt;rows=normalizeDays(payload.days,periods);
   }catch{return json(400,'packet');}
   const batch=await storeDays(env.SIA_DB,subject,'app',at,rows,periods);
   const result=await consolidateBarraca(env,subject,at,batch,(db,owner,value)=>writeSummary(db,owner,validate(value,value.month,now())));
   return new Response(result.body,{status:result.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }catch{return json(503,'publish');}
 };
}
export function createSiaWorker({verify,now=Date.now,read}={}){
 const relay=createRelay({verify,now});
 const closing=createClosingIngress(verify,now);
 return {async fetch(req,env){
  if(new URL(req.url).pathname==='/v1/barraca/closing')return closing(req,env);
  if(new URL(req.url).pathname==='/v1/barraca/scheduled'){
   try{return await acceptAppsPush(req,env,{now:now(),write:(db,subject,summary)=>writeSummary(db,subject,validate(summary,summary.month,now()))});}
   catch{return Response.json({code:'push_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
  return relay.fetch(req,env);
 },async scheduled(_controller,env){
  try{
   const result=await collectScheduled(env,{read,now:now(),write:(db,subject,summary)=>writeSummary(db,subject,validate(summary,summary.month,now()))});
   // Emit status/count only; never identities, transaction contents or credentials.
   console.log('SIA_CRON',result.status,result.saved);
  }catch(e){
   console.error('SIA_CRON_FAILED',e.safeCode||'COLLECTION_FAILED');
   throw Error('SIA_CRON_FAILED');
  }
 }};
}
export default createSiaWorker();
