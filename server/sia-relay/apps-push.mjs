// Apps Script sends only current/prior monthly totals, never the sheet or user tokens.
const deny=(status,code)=>Response.json({code},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const e=s=>new TextEncoder().encode(s);
const hm=/^[a-f0-9]{64}$/;
const period=/^20\d{2}-(0[1-9]|1[0-2])$/;
const safeInt=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12;
const blankBarraca={
 'Lançamentos':[['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação']],
 'Funcionários':[[],[],['Nome','Regime','Valor diária (R$)','Ativo','Observação']],
 '_Jornadas':[[],[],['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID']],
 'Despesas':[],'Investimentos':[]
};
export async function acceptAppsPush(req,env,{now=Date.now(),write}){
 if(req.method!=='POST')return deny(405,'method');
 if(env.SIA_ENABLED!=='true'||env.SIA_APPS_PUSH_ENABLED!=='true'||!env.SIA_DB||!env.STOCK_ACCOUNTS||!hm.test(env.SIA_APPS_PUSH_SECRET||'')||!/^[A-Za-z0-9_-]{1,80}$/.test(env.SIA_SYNC_OWNER_SUB||''))return deny(503,'disabled');
 const signature=req.headers.get('X-SIA-Signature');
 if(!hm.test(signature||''))return deny(401,'unauthorized');
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')||!req.body)return deny(400,'format');
 const rd=req.body.getReader(),chunks=[];let size=0;
 while(true){const {value,done}=await rd.read();if(done)break;size+=value.length;if(size>2500){await rd.cancel();return deny(413,'too_large');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 const key=await crypto.subtle.importKey('raw',e(env.SIA_APPS_PUSH_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(signature.match(/../g),x=>parseInt(x,16)),bytes))return deny(401,'unauthorized');
 let payload;
 try{payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return deny(400,'format');}
 const stamp=typeof payload?.collectedAt==='string'?Date.parse(payload.collectedAt):NaN;
 if(!Number.isFinite(stamp)||Math.abs(now-stamp)>300000||new Date(stamp).toISOString()!==payload.collectedAt)return deny(400,'expired');
 if(payload.format!=='sia-barraca-monthly-v1'||Object.keys(payload).length!==3||!Array.isArray(payload.months)||!payload.months.length||payload.months.length>2)return deny(400,'format');
 const yr=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'America/Sao_Paulo'}).formatToParts(stamp);
 const year=Number(yr.find(i=>i.type==='year').value),month=Number(yr.find(i=>i.type==='month').value);
 const periods=[new Date(Date.UTC(year,month-1,1)).toISOString().slice(0,7),new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7)];
 if(new Set(payload.months.map(row=>row?.month)).size!==payload.months.length||!payload.months.every(x=>x&&Object.keys(x).length===4&&period.test(x.month)&&periods.includes(x.month)&&[x.sales,x.labor,x.expenses].every(safeInt)))return deny(400,'format');
 try{
  const owner=env.SIA_SYNC_OWNER_SUB;
  const scope=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
  if(scope?.environment!=='production')return deny(503,'stock_unavailable');
  const admin=()=>env.STOCK_ACCOUNTS.prepare('SELECT role,active FROM stock_users WHERE subject=?').bind(owner).first();
  const user=await admin();if(user?.role!=='admin'||user.active!==1)return deny(403,'owner_unavailable');
  const row=await env.STOCK_ACCOUNTS.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first();
  if(!Number.isSafeInteger(row?.revision)||typeof row.payload!=='string'||e(row.payload).length>1800000)return deny(503,'stock_unavailable');
  const B=globalThis.BarracaBusiness,L=globalThis.BarracaLegacy,C=globalThis.CentralIntegrated;
  const consolidated=C.collect({...B.empty(),cutover:'1900-01-01',archive:L.importArchive(blankBarraca)},JSON.parse(row.payload));
  const present=await admin();if(present?.role!=='admin'||present.active!==1)return deny(403,'owner_unavailable');
  let saved=0;
  for(const row of payload.months){
   const r=C.summary(consolidated,row.month),cmv=r.consumptionRecorded?r.stockConsumed:null;
   const value={format:'central-personal-summary-v1',month:row.month,exportedAt:payload.collectedAt,sales:row.sales,labor:row.labor,expenses:row.expenses,cmv,purchases:r.stockPurchased,operatingResult:cmv===null?null:row.sales-row.labor-row.expenses-cmv};
   const status=(await write(env.SIA_DB,owner,value)).status;
   if(status==='missing')return deny(503,'publish_unavailable');
   if(status==='saved')saved++;
  }
  return Response.json({status:'checked',saved},{headers:{'Cache-Control':'no-store'}});
 }catch{return deny(503,'sources_unavailable');}
}
