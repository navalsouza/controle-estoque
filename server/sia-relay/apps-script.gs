// Standalone Apps Script. Configure SIA_APPS_PUSH_SECRET only in Script Properties.
const SIA_SHEET='131XN2chQUktyQrQ6tyZ0a5eoU3FTO4hklc-7jqKqhaQ';
const SIA_TARGET='https://sia-relay-producao.cb-souza03.workers.dev/v1/barraca/scheduled';
const SIA_EXPECTED=['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)'];
function siaValid(ok,message){if(!ok)throw Error(message);}
function siaDays(rows,periods){
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
 siaValid(SIA_EXPECTED.every((k,i)=>norm(rows[0]?.[i])===norm(k)),'Cabeçalho da Barraca mudou.');
 const cents=v=>{if(v==null||v==='')return 0;let n=Math.round(v*100);siaValid(typeof v==='number'&&Number.isSafeInteger(n)&&Math.abs(v*100-n)<0.00001,'Valor da Barraca inválido.');return n;};
 const days=new Set(),out=[];
 for(const r of rows.slice(1)){
  if(r.every(v=>v==null||v===''))continue;
  const value=r[0],day=typeof value==='number'&&value>0&&value<100000?new Date((Math.floor(value)-25569)*86400000).toISOString().slice(0,10):String(value??'').replace(/^(\d{2})\/(\d{2})\/(\d{4})$/,'$3-$2-$1');
  siaValid(/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day,'Data da Barraca inválida.');
  const month=day.slice(0,7);if(!periods.includes(month))continue;
  siaValid(!days.has(day),'Dia duplicado na origem.');days.add(day);
  const sales=cents(r[1]),labor=cents(r[8]),expenses=cents(r[9]);
  siaValid(sales>=0&&labor>=0&&expenses>=0&&sales-labor-expenses===cents(r[10]),'Resultado diário não confere na origem.');
  out.push({day,sales,labor,expenses});
 }
 return out.sort((a,b)=>a.day.localeCompare(b.day));
}
function siaCollect(rows,periods){
 const byMonth=new Map();
 for(const d of siaDays(rows,periods)){
  const month=d.day.slice(0,7),x=byMonth.get(month)||{month,sales:0,labor:0,expenses:0};
  x.sales+=d.sales;x.labor+=d.labor;x.expenses+=d.expenses;byMonth.set(month,x);
 }
 return [...byMonth.values()];
}
function coletarSiaBarraca(){
 const started=new Date();
 const secret=PropertiesService.getScriptProperties().getProperty('SIA_APPS_PUSH_SECRET');
 siaValid(/^[a-f0-9]{64}$/.test(secret||''),'Segredo do coletor não configurado.');
 const url='https://sheets.googleapis.com/v4/spreadsheets/'+SIA_SHEET+'/values/'+encodeURIComponent("'Lançamentos'!A1:K")+'?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&majorDimension=ROWS';
 const res=UrlFetchApp.fetch(url,{method:'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false,muteHttpExceptions:true});
 siaValid(res.getResponseCode()===200,'Não foi possível ler a planilha da Barraca.');
 const raw=res.getContentText();siaValid(raw.length<=5000000,'A planilha excede o limite de coleta.');
 const v=JSON.parse(raw);siaValid(v.majorDimension==='ROWS'&&Array.isArray(v.values)&&v.values.length<=10000,'Leitura da planilha incompleta.');
 const current=Utilities.formatDate(started,'America/Sao_Paulo','yyyy-MM');
 const y=Number(current.slice(0,4)),m=Number(current.slice(5));
 const periods=[current,new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7)];
 const useDays=PropertiesService.getScriptProperties().getProperty('SIA_DAILY_MODE')==='true';
 const values=useDays?siaDays(v.values,periods):siaCollect(v.values,periods);
 if(!values.length){console.log('SIA: nenhum mês com lançamentos.');return;}
 const payload=JSON.stringify(useDays?{format:'sia-barraca-daily-v2',collectedAt:started.toISOString(),days:values}:{format:'sia-barraca-monthly-v1',collectedAt:started.toISOString(),months:values});
 const signature=Utilities.computeHmacSha256Signature(payload,secret,Utilities.Charset.UTF_8).map(v=>(v&255).toString(16).padStart(2,'0')).join('');
 const out=UrlFetchApp.fetch(SIA_TARGET,{method:'post',contentType:'application/json',headers:{'X-SIA-Signature':signature},payload,followRedirects:false,muteHttpExceptions:true});
 siaValid(out.getResponseCode()===200,'O canal SIA não confirmou a coleta. Código: '+out.getResponseCode());
 const receipt=JSON.parse(out.getContentText());
 if(receipt.status==='conflict')console.warn('SIA: divergência entre origens. O resumo da competência foi preservado.');
 else console.log('SIA: coleta confirmada.');
}
function instalarColetaSia(){
 const lock=LockService.getScriptLock();
 siaValid(lock.tryLock(10000),'Configuração em andamento.');
 try{
  coletarSiaBarraca();
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='coletarSiaBarraca'))ScriptApp.newTrigger('coletarSiaBarraca').timeBased().everyMinutes(15).create();
 }finally{lock.releaseLock();}
}
