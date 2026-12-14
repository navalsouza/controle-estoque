import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import '../homologacao/sync.js';
import '../interface/photo-sync.js';
const hash=async s=>createHash('sha256').update(s).digest('hex');
for(const api of [globalThis.EstoqueTestSync,globalThis.EstoquePhotoSync]){
 const records=[];
 const remote={
  list:async()=>records.map(({id,marker,parent,hash})=>({id,marker,parent,hash})),
  create:async payload=>{const item={...structuredClone(payload),id:'v'+(records.length+1)};records.push(item);return structuredClone(item)},
  read:async id=>structuredClone(records.find(x=>x.id===id))
 };
 const sync=api.create({remote,hash,validate:s=>assert.ok(Array.isArray(s.events))});
 const a={events:[{id:'ficticio1'}]},b={events:[{id:'ficticio1'},{id:'ficticio2'}]};
 await assert.rejects(sync.prepareRestore(),/Nenhuma/);
 await assert.rejects(sync.send({state:a,unchanged:async()=>true}),/inicial/);
 const first=await sync.send({state:a,allowInitial:true,unchanged:async()=>true});
 assert.equal(first.status,'saved');
 assert.deepEqual((await sync.prepareRestore()).state,a);
 assert.equal((await sync.send({state:a,base:first.base,unchanged:async()=>true})).status,'unchanged');
 const second=await sync.send({state:b,base:first.base,unchanged:async()=>true});
 assert.equal(second.status,'saved');
 assert.deepEqual((await sync.prepareRestore()).state,b);
 await assert.rejects(sync.send({state:a,base:first.base,unchanged:async()=>true}),/remota mudou/);
 assert.deepEqual(records[0].state,a);
 records[1].state={events:[]};
 await assert.rejects(sync.prepareRestore(),/Conteúdo não confere/);
 records[1].state=b;
 records.push({...structuredClone(records[1]),id:'fork'});
 await assert.rejects(sync.prepareRestore(),/Conflito/);
}
console.log('22 verificações de backup, leitura, integridade e conflitos concluídas.');
