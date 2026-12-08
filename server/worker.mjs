import '../migration/legacy.js';
import '../migration/fifo.js';
import './policy.js';
import './google-identity.js';
import './service.js';
import './d1-store.js';
import './staging-fixture.js';
import './photo.js';
import './staging.js';

// Isolated staging entrypoint. Business operations disabled by default.
const response=(status,body,origin)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
let identity=null,configuredClient=null;
export default {
 async fetch(req,env){
  // Health check during isolated staging; never read or return business records.
  if(env.ENABLE_STOCK_API==='false'&&req.method==='GET'&&new URL(req.url).pathname==='/health'){
   try{const r=await env.STOCK_DB.prepare('SELECT 1 AS ok').first();if(r?.ok!==1)throw Error('Database unavailable');return response(200,{status:'ok',database:'connected',mode:'homologacao',operations:'disabled'})}catch{return response(503,{status:'unavailable',mode:'homologacao',operations:'disabled'})}
  }
  // Read-only version probe. No token, identity or database record is exposed.
  if(env.ENABLE_STOCK_API==='false'&&req.method==='GET'&&new URL(req.url).pathname==='/api/staging/status')return response(200,{status:'ok',version:'identity-diagnostic-v12',operations:'disabled',features:['withdrawBatch-v1','catalogEdit-v1','photo-v1']},req.headers.get('Origin')===env.APP_ORIGIN?env.APP_ORIGIN:undefined);
  // Isolated identity test: authenticates only, never enrolls users or writes inventory.
  if(env.ENABLE_STOCK_API==='false'&&env.GOOGLE_CLIENT_ID&&env.APP_ORIGIN&&new URL(req.url).pathname==='/api/staging/identity'){
   const origin=req.headers.get('Origin');if(origin!==env.APP_ORIGIN)return response(403,{error:'Origem não autorizada.'});
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization','Vary':'Origin','Cache-Control':'no-store'}});
   if(req.method!=='POST')return response(405,{error:'Método não permitido.'},origin);
   const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];if(!token)return response(401,{error:'Autenticação necessária.',code:'TOKEN_MISSING'},origin);
   try{
    if(configuredClient!==env.GOOGLE_CLIENT_ID){identity=EstoqueGoogleIdentity.create({clientId:env.GOOGLE_CLIENT_ID});configuredClient=env.GOOGLE_CLIENT_ID}
    await identity.verify(token);
    return response(200,{status:'ok',identity:'verified',operations:'disabled'},origin);
   }catch(e){const allowed=['FORMAT','KEYS_UNAVAILABLE','KEY_CERT_FORMAT','KEY_JSON','KEY_HTTP','KEY_NETWORK','KEY_NOT_FOUND','CRYPTO_ERROR','SIGNATURE','ISSUER_OR_AUDIENCE','TIME','VERIFIED_SUBJECT'];return response(401,{error:'Identidade não validada.',code:'TOKEN_REJECTED',reason:allowed.includes(e?.identityCode)?e.identityCode:'VALIDATOR_ERROR'},origin)}
  }
  // Separate staging actions. Real inventory API remains disabled.
  if(new URL(req.url).pathname==='/api/staging/session'){
   if(env.ENABLE_STAGING_API!=='true'||env.ENABLE_STOCK_API!=='false'||!env.STOCK_DB||!env.GOOGLE_CLIENT_ID||!env.APP_ORIGIN)return response(503,{error:'Homologação desativada.'});
   const origin=req.headers.get('Origin');if(origin!==env.APP_ORIGIN)return response(403,{error:'Origem não autorizada.'});
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'}});
   if(req.method!=='POST')return response(405,{error:'Método não permitido.'},origin);
   const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];if(!token)return response(401,{error:'Autenticação necessária.'},origin);
   let principal;try{
    if(configuredClient!==env.GOOGLE_CLIENT_ID){identity=EstoqueGoogleIdentity.create({clientId:env.GOOGLE_CLIENT_ID});configuredClient=env.GOOGLE_CLIENT_ID}
    principal=await identity.verify(token);
   }catch{return response(401,{error:'Identidade não validada ou expirada.'},origin)}
   try{
    if(!req.headers.get('Content-Type')?.startsWith('application/json'))return response(415,{error:'Formato inválido.'},origin);
    const rd=req.body?.getReader();if(!rd)return response(400,{error:'Requisição vazia.'},origin);
    const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;while(true){const x=await rd.read();if(x.done)break;size+=x.value.length;if(size>110000){await rd.cancel();return response(413,{error:'Requisição grande demais.'},origin)}raw+=decoder.decode(x.value,{stream:true})}raw+=decoder.decode();
    const body=JSON.parse(raw);if(!body||typeof body.action!=='string'||(body.input!==undefined&&(!body.input||typeof body.input!=='object'||Array.isArray(body.input))))return response(400,{error:'Requisição inválida.'},origin);
    if(size>8192&&body.action!=='photoSave')return response(413,{error:'Requisição grande demais.'},origin);
    const today=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>p.find(x=>x.type===k).value;return get('year')+'-'+get('month')+'-'+get('day')};
    return response(200,await EstoqueStaging.create({db:env.STOCK_DB,principal,today}).execute(body.action,body.input),origin);
   }catch(e){const allowed=['USER_ID_INVALID','USER_SELF','USER_PROFILE_INVALID','USER_ADMIN_PROTECTED','USER_ALREADY_EXISTS','USER_NAME_INVALID','USER_CONFLICT','USER_DB_ERROR'];return response(400,{error:'Operação de homologação recusada. Confira cadastro, permissão, saldo e revisão.',...(allowed.includes(e?.enrollmentCode)?{code:e.enrollmentCode}:{})},origin)}
  }
  if(env.ENABLE_STOCK_API!=='true'||!env.STOCK_DB||!env.GOOGLE_CLIENT_ID||!env.APP_ORIGIN)return response(503,{error:'API ainda não habilitada.'});
  const origin=req.headers.get('Origin');if(origin!==env.APP_ORIGIN)return response(403,{error:'Origem não autorizada.'});
  const url=new URL(req.url);if(url.pathname!=='/api/stock')return response(404,{error:'Rota inexistente.'},origin);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'}});
  if(req.method!=='POST')return response(405,{error:'Método não permitido.'},origin);
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];if(!token)return response(401,{error:'Autenticação necessária.'},origin);
  try{
   if(configuredClient!==env.GOOGLE_CLIENT_ID){identity=EstoqueGoogleIdentity.create({clientId:env.GOOGLE_CLIENT_ID});configuredClient=env.GOOGLE_CLIENT_ID}
   let principal;try{principal=await identity.verify(token)}catch{return response(401,{error:'Sessão inválida ou expirada.'},origin)}
   if(!req.headers.get('Content-Type')?.startsWith('application/json'))return response(415,{error:'Formato inválido.'},origin);
   const rd=req.body?.getReader();if(!rd)return response(400,{error:'Requisição vazia.'},origin);
   const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;while(true){const x=await rd.read();if(x.done)break;size+=x.value.length;if(size>65536){await rd.cancel();return response(413,{error:'Requisição grande demais.'},origin)}raw+=decoder.decode(x.value,{stream:true})}raw+=decoder.decode();
   const body=JSON.parse(raw);if(!body||typeof body.action!=='string')return response(400,{error:'Requisição inválida.'},origin);
   const store=EstoqueD1Store.create(env.STOCK_DB);
   const service=EstoqueService.create({verifySession:async()=>principal,store,today:()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>p.find(x=>x.type===k).value;return get('year')+'-'+get('month')+'-'+get('day')}});
   return response(200,await service.execute(token,body.action,body.input),origin);
  }catch(e){return response(400,{error:'Operação recusada. Confira acesso, saldo e versão atual antes de tentar novamente.'},origin)}
 }
};
