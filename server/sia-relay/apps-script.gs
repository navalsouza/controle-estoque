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
function coletarPlanilhaSia_(){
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
// Reads only the companion sheet, not operational Drive backups.
function siaLoadOutbox_(id,range,limit){
 const path='https://sheets.googleapis.com/v4/spreadsheets/'+id+'/values/'+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE&majorDimension=ROWS';
 const res=UrlFetchApp.fetch(path,{method:'get',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},followRedirects:false,muteHttpExceptions:true});
 siaValid(res.getResponseCode()===200,'Não foi possível conferir a fila privada.');
 const raw=res.getContentText();siaValid(raw.length<=limit,'Fila privada acima do limite.');
 const v=JSON.parse(raw);siaValid(v.majorDimension==='ROWS'&&Array.isArray(v.values),'Leitura incompleta da fila.');
 return v.values;
}
function siaOutboxNewest_(rows,cursor){
 siaValid(rows.length<=10001&&JSON.stringify(rows[0])==='["formato","versao","arquivo","digest"]','Cabeçalho ou tamanho da fila inválido.');
 const byNumber=new Map();
 for(let n=1;n<rows.length;n++){
  const [format,sequence,id,hash]=rows[n];
  siaValid(format==='sia-outbox-row-v1'&&Number.isSafeInteger(sequence)&&sequence>=1&&sequence<=10000&&typeof id==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(id)&&typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash),'Referência de versão inválida na fila.');
  const existing=byNumber.get(sequence);
  siaValid(!existing||(existing.id===id&&existing.hash===hash),'Versões divergentes na fila; resumo preservado.');
  byNumber.set(sequence,{sequence,id,hash,row:n+1});
 }
 const candidate=[...byNumber.values()].sort((a,b)=>b.sequence-a.sequence)[0];
 if(!candidate)return null;
 if(cursor){
  siaValid(candidate.sequence>=cursor.sequence,'Fila anterior à última versão confirmada.');
  if(candidate.sequence===cursor.sequence){
   siaValid(candidate.id===cursor.id&&candidate.hash===cursor.hash,'Referência de fila divergente; resumo preservado.');
   return null;
  }
 }
 return candidate;
}
function coletarFilaBarracaSia_(props,now){
 const id=props.getProperty('SIA_BARRACA_OUTBOX_ID');
 if(!id)return {status:'disabled'};
 const secret=props.getProperty('SIA_APPS_PUSH_SECRET');
 siaValid(/^[A-Za-z0-9_-]{1,160}$/.test(id)&&/^[a-f0-9]{64}$/.test(secret||''),'Configuração inválida da fila privada.');
 const lock=LockService.getScriptLock();
 if(!lock.tryLock(1000))return {status:'busy'};
 try {
  const cursorRaw=props.getProperty('SIA_BARRACA_OUTBOX_CURSOR');
  const cursor=cursorRaw?JSON.parse(cursorRaw):null;
  const selected=siaOutboxNewest_(siaLoadOutbox_(id,'Fila!A1:D10002',3000000),cursor);
  if(!selected)return {status:'unchanged'};
  const record=siaLoadOutbox_(id,'Fila!A'+selected.row+':F'+selected.row,15000);
  const item=record[0],version={id:selected.id,hash:selected.hash,sequence:selected.sequence};
  siaValid(record.length===1&&item.length===6&&item[0]==='sia-outbox-row-v1'&&item[1]===version.sequence&&item[2]===version.id&&item[3]===version.hash&&typeof item[4]==='string'&&Number.isFinite(Date.parse(item[4]))&&Date.parse(item[4])<=now.getTime()+300000&&typeof item[5]==='string'&&item[5].length<=10500,'Conteúdo da fila mudou durante a consulta.');
  const all=JSON.parse(item[5]),seen=new Set();
  siaValid(Array.isArray(all)&&all.length<=63,'Lista diária inválida na fila.');
  for(const d of all){
   siaValid(d&&Object.keys(d).length===4&&typeof d.day==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(d.day)&&Number.isFinite(Date.parse(d.day))&&new Date(d.day).toISOString().slice(0,10)===d.day&&!seen.has(d.day)&&[d.sales,d.labor,d.expenses].every((x,i)=>i===0&&x===null||Number.isSafeInteger(x)&&x>=0&&x<=1e12),'Totais da fila inválidos.');
   seen.add(d.day);
  }
  const current=Utilities.formatDate(now,'America/Sao_Paulo','yyyy-MM');
  const prev=new Date(Date.UTC(Number(current.slice(0,4)),Number(current.slice(5))-2,1)).toISOString().slice(0,7);
  const days=all.filter(d=>[current,prev].includes(d.day.slice(0,7)));
  if(!days.length)return {status:'empty'};
  const body=JSON.stringify({format:'sia-barraca-outbox-daily-v1',collectedAt:now.toISOString(),version,days});
  const signature=Utilities.computeHmacSha256Signature(body,secret,Utilities.Charset.UTF_8).map(x=>(x&255).toString(16).padStart(2,'0')).join('');
  const response=UrlFetchApp.fetch(SIA_TARGET,{method:'post',contentType:'application/json',headers:{'X-SIA-Signature':signature},payload:body,followRedirects:false,muteHttpExceptions:true});
  siaValid(response.getResponseCode()===200,'Fila automática ainda não confirmada.');
  const receipt=JSON.parse(response.getContentText());
  siaValid(['checked','conflict','awaiting_sheet'].includes(receipt.status),'Confirmação do resumo inválida.');
  if(receipt.status!=='awaiting_sheet')props.setProperty('SIA_BARRACA_OUTBOX_CURSOR',JSON.stringify(version));
  return receipt;
 }finally{lock.releaseLock();}
}
function coletarSiaBarraca(){
 let error=null;
 try{coletarPlanilhaSia_();}catch(e){error=e;}
 try{
  const receipt=coletarFilaBarracaSia_(PropertiesService.getScriptProperties(),new Date());
  if(['checked','conflict','awaiting_sheet'].includes(receipt.status))console.log('SIA: fila automática '+receipt.status+'.');
 }catch(e){console.warn('SIA: tentativa da fila preservada para novo ciclo.');error=error||e;}
 if(error)throw error;
}
function instalarColetaSia(){
 coletarSiaBarraca();
 const lock=LockService.getScriptLock();
 siaValid(lock.tryLock(10000),'Configuração em andamento.');
 try{
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='coletarSiaBarraca'))ScriptApp.newTrigger('coletarSiaBarraca').timeBased().everyMinutes(15).create();
 }finally{lock.releaseLock();}
}
