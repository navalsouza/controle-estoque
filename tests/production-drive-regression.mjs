import assert from 'node:assert/strict';
import '../production/drive-backup.js';
import '../production/drive-controller.js';
const {extendsHistory}=globalThis.EstoqueProductionBackup;
const s={format:'estoque-producao-estoque-v1',revision:0,state:{archive:{a:1},cutover:'2026-12-14',events:[]}};
const t=structuredClone(s);t.revision=1;t.state.events.push({id:'a'});
assert.equal(extendsHistory('stock',s,t),true);
assert.throws(()=>extendsHistory('stock',t,s));
assert.throws(()=>extendsHistory('stock',s,{...t,format:'estoque-admin-pilot-v1'}));
assert.throws(()=>extendsHistory('stock',t,{...t,state:{...t.state,events:[{id:'different'}]}}));
assert.throws(()=>extendsHistory('stock',s,{...t,state:{...t.state,archive:{a:2}}}));
const photos={format:'estoque-producao-fotos-v1',events:[{id:'a'}]};
assert.equal(extendsHistory('photos',photos,{...photos,events:[...photos.events,{id:'b'}]}),true);
assert.throws(()=>extendsHistory('photos',photos,{...photos,events:[]}));
assert.throws(()=>extendsHistory('photos',photos,{...photos,format:'estoque-homologacao-fotos-v1'}));
assert.notEqual(globalThis.EstoqueProductionDrive.marker,globalThis.EstoqueProductionPhotoDrive.marker);
assert.equal(globalThis.EstoqueProductionDrive.marker,globalThis.EstoqueProductionSync.marker);
assert.equal(globalThis.EstoqueProductionPhotoDrive.marker,globalThis.EstoqueProductionPhotoSync.marker);
for(const adapter of [globalThis.EstoqueProductionDrive,globalThis.EstoqueProductionPhotoDrive]){
 let requested=false;const d=adapter.create({getToken:()=> 'test',getAccount:()=> 'test',fetcher:async()=>{requested=true;throw Error('Unexpected network call')}});
 await assert.rejects(()=>d.list('estoque-homologacao-snapshot-v1'));
 assert.equal(requested,false);
}
console.log('Cadeias de produção separadas; regressão de histórico e formatos incompatíveis rejeitados.');
