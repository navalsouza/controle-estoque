// Dates are the business key shared by the Barraca app and the old Sheet.
// Never sum two observations of the same date. Unresolved months keep their last verified summary.
const dateMatch=/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12;
const metrics=['sales','labor','expenses'];
function validDate(x){return typeof x==='string'&&dateMatch.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x}
export function normalizeDays(rows,periods){
 if(!Array.isArray(rows)||rows.length>63)throw Error('invalid_days');
 const seen=new Set(),normalized=[];
 for(const r of rows){
  if(!r||Object.keys(r).length!==4||!validDate(r.day)||!periods.includes(r.day.slice(0,7))||seen.has(r.day)||!(r.sales===null||money(r.sales))||!money(r.labor)||!money(r.expenses))throw Error('invalid_day');
  seen.add(r.day);normalized.push({day:r.day,sales:r.sales,labor:r.labor,expenses:r.expenses});
 }
 return normalized.sort((a,b)=>a.day.localeCompare(b.day));
}
export function toPeriods(now){
 const p=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'America/Sao_Paulo'}).formatToParts(now);
 const y=Number(p.find(i=>i.type==='year').value),m=Number(p.find(i=>i.type==='month').value);
 return [new Date(Date.UTC(y,m-1,1)).toISOString().slice(0,7),new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7)];
}
export function reconcileDays(sheet,app){
 const merged=new Map(),conflicts=new Set();
 for(const row of [...sheet,...app]){
  const older=merged.get(row.day);
  if(older){if(!metrics.every(k=>older[k]===row[k]))conflicts.add(row.day.slice(0,7));}
  else merged.set(row.day,row);
 }
 const sums=new Map();
 for(const day of merged.values()){
  const month=day.day.slice(0,7);
  if(conflicts.has(month))continue;
  const row=sums.get(month)||{month,sales:0,labor:0,expenses:0,hasSales:false};
  row.sales+=day.sales??0;row.labor+=day.labor;row.expenses+=day.expenses;row.hasSales||=day.sales!==null;
  sums.set(month,row);
 }
 const months=[...sums.values()].filter(x=>x.hasSales).map(({hasSales,...x})=>x);
 return {months,conflicts:[...conflicts].sort()};
}
export async function storeDays(db,owner,source,at,rows,periods){
 // Reject misuse of this helper even if a future caller supplies a new source.
 if(!['sheet','app'].includes(source))throw Error('invalid_source');
 const ordered=normalizeDays(rows,periods),data=JSON.stringify(ordered);
 const prev=await db.prepare('SELECT observed_at,payload FROM sia_barraca_days WHERE subject=? AND source=?').bind(owner,source).first();
 if(prev?.observed_at===at&&prev.payload!==data)throw Error('source_conflict');
 if(prev&&at>prev.observed_at){
  const expected=JSON.parse(prev.payload).filter(v=>periods.includes(v.day.slice(0,7)));
  const incoming=new Set(ordered.map(v=>v.day));
  if(expected.some(v=>!incoming.has(v.day)))throw Error('source_incomplete');
 }
 await db.prepare('INSERT INTO sia_barraca_days(subject,source,observed_at,payload) VALUES(?,?,?,?) ON CONFLICT(subject,source) DO UPDATE SET observed_at=excluded.observed_at,payload=excluded.payload WHERE excluded.observed_at>sia_barraca_days.observed_at').bind(owner,source,at,data).run();
 const result=await db.prepare('SELECT source,payload FROM sia_barraca_days WHERE subject=?').bind(owner).all();
 const inputs={sheet:[],app:[]};
 for(const record of result.results){
  if(!Object.hasOwn(inputs,record.source))continue;
  const filtered=JSON.parse(record.payload).filter(x=>periods.includes(x.day.slice(0,7)));
  inputs[record.source]=normalizeDays(filtered,periods);
 }
 return {ready:result.results.some(x=>x.source==='sheet'),...reconcileDays(inputs.sheet,inputs.app)};
}
