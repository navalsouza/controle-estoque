// Testes sem dados reais, dependências externas ou acesso ao banco.
import assert from 'node:assert/strict';
import '../interface/catalog.js';
const C=globalThis.EstoqueCatalog;
const p=(quantity,min,ideal,unit='un',active=true)=>({quantity,min,ideal,unit,active});
assert.equal(C.classify(p(0,1000,5000)),'faltando');
assert.equal(C.classify(p(1000,1000,0)),'normal');
assert.equal(C.classify(p(2000,1000,0)),'normal');
assert.equal(C.classify(p(2000,1000,5000)),'baixo');
assert.equal(C.classify(p(5000,1000,5000)),'normal');
assert.equal(C.classify(p(6500,1000,5000)),'normal');
assert.equal(C.classify(p(6501,1000,5000)),'excesso');
assert.deepEqual(Object.fromEntries(C.totalsByUnit([p(2000,0,0,'kg'),p(3000,0,0,'kg'),p(7000,0,0,'L'),p(8000,0,0,'un',false)])),{kg:5000,L:7000});
assert.deepEqual(C.totalsByUnit([]),[]);
console.log('9 verificações de classificação e totais concluídas.');

assert.equal(C.classify(p(2000,2000,2000)),'normal');assert.equal(C.classify(p(2000,4000,2000)),'muito-baixo');assert.equal(C.classify(p(4000,4000,2000)),'normal');assert.equal(C.classify(p(0,0,0)),'faltando');

await import('../interface/product-images.js');
await import('../interface/product-images-extra.js');
const images=globalThis.EstoqueImages;
const chosen=(name,imageKey)=>images.choose({name,imageKey}).src;
assert.match(chosen('Cobertura Tutti Frutti'),/sabores-v1\/tutti_frutti[.]jpg$/);
assert.match(chosen('PORTO ICE'),/sabores-v1\/porto_ice[.]jpg$/);
assert.match(chosen('Outro sabor','foto_fini_banana'),/sabores-v1\/fini_bananinha[.]jpg$/);
assert.match(chosen('Porto Blue','foto_porto_ice'),/sabores-v1\/porto_blue[.]jpg$/);
assert.doesNotMatch(chosen('Iogurte com Framboesa'),/sabores-v1/);
assert.doesNotMatch(chosen('Chocolate','foto_chocolate'),/sabores-v1/);
assert.equal(images.choose({id:'x',name:'Framboesa'},{productId:'x',verified:true,src:'blob:https://example.invalid/img-1'}).kind,'personalizada');
