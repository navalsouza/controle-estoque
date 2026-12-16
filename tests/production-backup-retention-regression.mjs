import assert from 'node:assert/strict';
import '../server/backup-retention.js';
const R=globalThis.EstoqueBackupRetention,now=Date.parse('2026-12-16T18:00:00Z');
let seq=0;
function backup(date,extra={}){
 const uploaded=new Date(date),sha256=(++seq).toString(16).padStart(64,'0');
 return {key:'production/recovery/'+uploaded.toISOString().slice(0,10)+'/'+sha256+'.json',size:100,uploaded,customMetadata:{sha256},...extra};
}
const data=[
 backup('2026-12-16T17:00:00Z'),backup('2026-12-16T16:00:00Z'),backup('2026-12-15T12:00:00Z'),
 backup('2026-12-10T12:00:00Z'),backup('2026-12-10T09:00:00Z'),
 backup('2026-11-05T12:00:00Z'),backup('2026-11-04T12:00:00Z'),
 backup('2026-06-21T12:00:00Z'),backup('2026-06-01T12:00:00Z'),
 backup('2025-01-01T12:00:00Z'),
 backup('2025-01-01T12:00:00Z',{key:'production/recovery/manual/protected.json'}),
 backup('2025-01-02T12:00:00Z',{customMetadata:{sha256:'wrong'}}),
 backup('2026-12-17T12:00:00Z'),
 backup('2025-01-03T12:00:00Z',{customMetadata:{protected:'true'}})
];
const result=R.plan(data,now);
assert.equal(result.scanned,14);assert.equal(result.protected,4);assert.equal(result.retained,6);assert.equal(result.candidates,4);assert.equal(result.candidateBytes,400);assert.equal(result.retainedBytes,1000);assert.equal(result.totalBytes,1400);assert.equal(result.deleted,0);
assert.deepEqual(R.plan([...data].reverse(),now),result);
const old=[backup('2020-01-01'),backup('2020-01-02'),backup('2020-01-03'),backup('2020-01-04')];
assert.equal(R.plan(old,now).retained,3);assert.equal(R.plan(old,now).candidates,1);assert.equal(R.plan([],now).deleted,0);
assert.throws(()=>R.plan([data[0],data[0]],now));
assert.throws(()=>R.plan([{...data[0],size:-1}],now));
let reads=0;
const bucket={list:async opts=>{reads++;assert.equal(opts.prefix,'production/recovery/');assert.deepEqual(opts.include,['customMetadata']);return opts.cursor?{objects:data.slice(5),truncated:false}:{objects:data.slice(0,5),truncated:true,cursor:'next'}},delete:()=>{throw Error('must never delete')},put:()=>{throw Error('must never write')}};
assert.deepEqual(await R.preview(bucket,now),result);assert.equal(reads,2);
await assert.rejects(()=>R.preview({list:async()=>({objects:[],truncated:true,cursor:'loop'})},now));
await assert.rejects(()=>R.preview({list:async()=>({objects:[{...data[0],key:'other/file'}],truncated:false})},now));
await assert.rejects(()=>R.preview({list:async()=>({objects:[]})},now));
let page=0;await assert.rejects(()=>R.preview({list:async()=>({objects:[],truncated:true,cursor:String(++page)})},now));assert.equal(page,20);
console.log('Retenção: janelas UTC, mínimo de recuperação, proteção, paginação e zero exclusões aprovados.');
