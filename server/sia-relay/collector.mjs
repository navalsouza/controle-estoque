// Google Sheets read-only collector. Credentials live only in Worker secrets.
const sheetsId='131XN2chQUktyQrQ6tyZ0a5eoU3FTO4hklc-7jqKqhaQ';
const sheetsRanges=[['Lançamentos','A1:L'],['Funcionários','A1:E'],['_Jornadas','A1:F'],['Despesas','A1:D'],['Investimentos','A1:D']];
const scope='https://www.googleapis.com/auth/spreadsheets.readonly';
const tokenUrl='https://oauth2.googleapis.com/token';
const check=(ok,code)=>{if(!ok){const e=Error(code);e.safeCode=code;throw e;}};
const utf8=s=>new TextEncoder().encode(s);
const b64url=arr=>btoa(Array.from(arr,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const part=obj=>b64url(utf8(JSON.stringify(obj)));
const timeZone='America/Sao_Paulo';

async function googleToken(raw,fetcher,now){
 let credential;
 try{credential=JSON.parse(raw)}catch{}
 check(credential?.type==='service_account'&&typeof credential.client_email==='string'&&/^[a-z0-9][a-z0-9._-]*@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(credential.client_email)&&typeof credential.private_key==='string'&&credential.private_key.length<=12000,'SHEETS_CREDENTIAL_MISSING');
 const m=credential.private_key.match(/^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----\s*$/);check(m,'SHEETS_CREDENTIAL_INVALID');
 let jwt;
 try{
  const pk=Uint8Array.from(atob(m[1].replace(/\s/g,'')),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',pk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const iat=Math.floor(now/1000);
  const unsigned=part({alg:'RS256',typ:'JWT'})+'.'+part({iss:credential.client_email,scope,aud:tokenUrl,iat,exp:iat+600});
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,utf8(unsigned));
  jwt=unsigned+'.'+b64url(new Uint8Array(signature));
 }catch{check(false,'SHEETS_CREDENTIAL_INVALID')}
 const response=await fetcher(tokenUrl,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt})});
 check(response.ok,'SHEETS_AUTH_FAILED');
 const result=await response.json();check(typeof result.access_token==='string'&&/^[a-zA-Z0-9._~-]{1,8192}$/.test(result.access_token),'SHEETS_AUTH_FAILED');
 return result.access_token;
}
export async function readSheets(env,{fetcher=fetch,now=Date.now()}={}){
 const token=await googleToken(env.SIA_SHEETS_SERVICE_ACCOUNT,fetcher,now);
 const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+sheetsId+'/values:batchGet');
 for(const [sheet,range] of sheetsRanges)url.searchParams.append('ranges',"'"+sheet+"'!"+range);
 url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
 url.searchParams.set('dateTimeRenderOption','SERIAL_NUMBER');
 url.searchParams.set('majorDimension','ROWS');
 const response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
 check(response.ok,response.status===403||response.status===404?'SHEETS_ACCESS_MISSING':'SHEETS_READ_FAILED');
 const reader=response.body?.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});check(reader,'SHEETS_INVALID');
 let bytes=0,raw='';
 for(;;){const item=await reader.read();if(item.done)break;bytes+=item.value.length;if(bytes>5*1024*1024){await reader.cancel();check(false,'SHEETS_TOO_LARGE');}raw+=decoder.decode(item.value,{stream:true});}
 const result=JSON.parse(raw+decoder.decode()),tables={};
 check(result?.spreadsheetId===sheetsId&&Array.isArray(result.valueRanges)&&result.valueRanges.length===sheetsRanges.length,'SHEETS_INVALID');
 for(const [i,[name]] of sheetsRanges.entries()){
  const v=result.valueRanges[i];
  check(typeof v?.range==='string'&&v.range.split('!')[0].replace(/^'|'$/g,'')===name&&v.majorDimension==='ROWS'&&Array.isArray(v.values)&&v.values.length<=10000&&v.values.every(row=>Array.isArray(row)&&row.length<=12&&row.every(c=>c===null||['string','boolean','number'].includes(typeof c))),'SHEETS_INVALID');
  tables[name]=v.values;
 }
 return tables;
}
function months(now){
 const entries=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit'}).formatToParts(now);
 const year=Number(entries.find(p=>p.type==='year').value),month=Number(entries.find(p=>p.type==='month').value);
 return [`${year}-${String(month).padStart(2,'0')}`,new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7)];
}
export async function collectScheduled(env,{write,read=readSheets,now=Date.now()}){
 if(env.SIA_CRON_ENABLED!=='true'||env.SIA_ENABLED!=='true')return {status:'disabled',saved:0};
 check(env.STOCK_ACCOUNTS&&env.SIA_DB,'D1_BINDING_MISSING');
 check(/^[A-Za-z0-9_-]{1,80}$/.test(env.SIA_SYNC_OWNER_SUB||''),'SYNC_OWNER_MISSING');
 const owner=env.SIA_SYNC_OWNER_SUB;
 const bank=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
 check(bank?.environment==='production','STOCK_ENVIRONMENT');
 async function checkOwner(){
  const a=await env.STOCK_ACCOUNTS.prepare('SELECT active,role FROM stock_users WHERE subject=?').bind(owner).first();
  check(a?.active===1&&a.role==='admin','SYNC_OWNER_NOT_AUTHORIZED');
 }
 await checkOwner();
 const [stock,tables]=await Promise.all([
  env.STOCK_ACCOUNTS.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first(),
  read(env,{now})
 ]);
 check(Number.isSafeInteger(stock?.revision)&&stock.revision>=0&&typeof stock.payload==='string'&&utf8(stock.payload).length<=1800000,'STOCK_INVALID');
 const S=globalThis.CentralBarracaSheet,C=globalThis.CentralIntegrated;
 check(typeof S?.convert==='function'&&typeof C?.collect==='function','CENTRAL_BUILD_MISSING');
 let data;
 try{data=C.collect(S.convert(tables).backup.data,JSON.parse(stock.payload));}catch{check(false,'SOURCES_VALIDATION_FAILED');}
 const at=new Date(now).toISOString(),summary=[];
 for(const month of months(now)){
  const r=C.summary(data,month);
  if(!r.salesRecorded)continue;
  summary.push({format:'central-personal-summary-v1',month,exportedAt:at,sales:r.sale,labor:r.laborAccrued,expenses:r.expense,cmv:r.consumptionRecorded?r.stockConsumed:null,purchases:r.stockPurchased,operatingResult:r.resultKnown?r.operatingResult:null});
 }
 await checkOwner();
 let saved=0;
 for(const value of summary)if((await write(env.SIA_DB,owner,value)).status==='saved')saved++;
 return {status:summary.length?'checked':'no_sales',saved};
}
