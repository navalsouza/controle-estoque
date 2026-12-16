(function(root){'use strict';
const prefix='production/recovery/',day=86400000,check=(ok,msg)=>{if(!ok)throw Error(msg)};
const policy=Object.freeze({hourlyHours:48,dailyDays:30,weeklyWeeks:12,monthlyMonths:12,minimumCopies:3});
const dayKey=t=>new Date(t).toISOString().slice(0,10);
const weekKey=t=>{const d=new Date(t);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return dayKey(d.getTime())};
function plan(objects,now=Date.now()){
 check(Number.isSafeInteger(now)&&now>0&&now<253402300799999&&Array.isArray(objects)&&objects.length<=10000,'Inventário de backups inválido.');
 const monthStart=new Date(now);monthStart.setUTCDate(1);monthStart.setUTCHours(0,0,0,0);monthStart.setUTCMonth(monthStart.getUTCMonth()-11);
 const seen=new Set(),known=[],protectedObjects=[];
 let totalBytes=0;
 for(const obj of objects){
  check(obj&&typeof obj.key==='string'&&obj.key.length<=1024&&!seen.has(obj.key)&&Number.isSafeInteger(obj.size)&&obj.size>=0,'Metadados de backup inválidos.');
  seen.add(obj.key);totalBytes+=obj.size;check(Number.isSafeInteger(totalBytes),'Inventário excede precisão.');
  const match=obj.key.match(/^production\/recovery\/(\d{4}-\d{2}-\d{2})\/([a-f0-9]{64})\.json$/);
  const t=obj.uploaded instanceof Date?obj.uploaded.getTime():NaN;
  // Unknown, protected, manually created, future or inconsistent objects are never candidates.
  if(!match||!Number.isSafeInteger(t)||t<=0||t>now||dayKey(t)!==match[1]||obj.customMetadata?.sha256!==match[2]||obj.customMetadata?.protected==='true'||obj.size===0||obj.size>6000000){protectedObjects.push(obj);continue}
  known.push({...obj,t});
 }
 known.sort((a,b)=>b.t-a.t||a.key.localeCompare(b.key));
 const keep=new Map(),mark=(obj,reason)=>{const reasons=keep.get(obj.key)||new Set();reasons.add(reason);keep.set(obj.key,reasons)};
 const days=new Set(),weeks=new Set(),months=new Set();
 for(const [i,o] of known.entries()){
  const age=now-o.t,d=dayKey(o.t),w=weekKey(o.t),m=d.slice(0,7);
  if(i<policy.minimumCopies)mark(o,'minimum');
  if(age<48*3600000)mark(o,'hourly');
  if(age<30*day&&!days.has(d)){days.add(d);mark(o,'daily')}
  if(age<84*day&&!weeks.has(w)){weeks.add(w);mark(o,'weekly')}
  if(o.t>=monthStart.getTime()&&!months.has(m)){months.add(m);mark(o,'monthly')}
 }
 const candidates=known.filter(o=>!keep.has(o.key)),kept=known.filter(o=>keep.has(o.key));
 const counts={minimum:0,hourly:0,daily:0,weekly:0,monthly:0};
 for(const reasons of keep.values())for(const reason of reasons)counts[reason]++;
 const bytes=rows=>rows.reduce((sum,o)=>sum+o.size,0);
 return {mode:'preview-only',policy,scanned:objects.length,totalBytes,protected:protectedObjects.length,retained:kept.length,retainedBytes:bytes(kept)+bytes(protectedObjects),candidates:candidates.length,candidateBytes:bytes(candidates),counts,oldestRetained:kept.at(-1)?dayKey(kept.at(-1).t):null,newestRetained:kept[0]?dayKey(kept[0].t):null,deleted:0};
}
async function preview(bucket,now=Date.now()){
 check(bucket&&typeof bucket.list==='function','Armazenamento privado indisponível.');
 const objects=[],cursors=new Set();let cursor;
 for(let i=0;i<20;i++){
  const result=await bucket.list({prefix,limit:500,include:['customMetadata'],...(cursor?{cursor}:{})});
  check(result&&Array.isArray(result.objects)&&typeof result.truncated==='boolean','Inventário incompleto.');
  check(result.objects.every(o=>typeof o?.key==='string'&&o.key.startsWith(prefix)),'Prefixo de backup inválido.');
  objects.push(...result.objects);check(objects.length<=10000,'Inventário excede limite de conferência.');
  if(!result.truncated)return plan(objects,now);
  check(typeof result.cursor==='string'&&result.cursor.length>0&&!cursors.has(result.cursor),'Paginação incompleta.');
  cursor=result.cursor;cursors.add(cursor);
 }
 throw Error('Inventário excede limite de páginas; nenhuma classificação concluída.');
}
root.EstoqueBackupRetention={plan,preview,policy};
})(globalThis);
