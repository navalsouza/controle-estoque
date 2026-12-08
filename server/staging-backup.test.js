// Executar após carregar os módulos listados; transporte e hash substituídos apenas no teste.
(async()=>{
 const state=EstoqueStagingFixture.create(),next=EstoqueFIFO.apply(state,{id:'exit-test-1',date:'2026-12-08',type:'exit',productId:'p-homologacao',quantity:1000,actor:'teste',purpose:'BUSINESS'});
 // Deliberately non-cryptographic stand-in for the injected SHA-256 function: transport contract only.
 const hash=async s=>{let n=2166136261;for(let i=0;i<s.length;i++)n=Math.imul(n^s.charCodeAt(i),16777619);return (n>>>0).toString(16).padStart(8,'0').repeat(8)};
 const records=[],calls=[];let serial=0,account='admin-test',token='token-test';
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=x=>({ok:true,status:200,json:async()=>clone(x)});
 const fetcher=async(url,o)=>{
  calls.push({url,method:o.method||'GET'});
  if(o.headers.Authorization!=='Bearer token-test')throw Error('token');
  if(url.includes('/about?'))return ok({user:{permissionId:'admin-test',emailAddress:'admin@example.test'}});
  if(url.includes('uploadType=multipart')){const meta=JSON.parse(o.body.parts[1]),payload=JSON.parse(o.body.parts[3]),f={...meta,id:'file-'+(++serial)};records.push({f,payload});return ok(f)}
  if(url.includes('/files?')){const q=decodeURIComponent(url);return ok({files:records.filter(x=>q.includes(x.f.appProperties.marker)).map(x=>x.f)})}
  const id=url.match(/\/files\/([^?]+)/)?.[1],r=records.find(x=>x.f.id===id);if(!r)throw Error('missing');return ok(url.includes('alt=media')?r.payload:r.f);
 };
 const options={getToken:()=>token,getAccount:()=>account,fetcher,random:()=> 'nonce-'+(serial+1),makeBody:parts=>({parts,size:parts.join('').length})};
 const d=EstoqueTestDrive.create(options),real=EstoqueDrive.create(options),s=EstoqueTestSync.create({remote:d,hash,validate:EstoqueStagingFixture.assertFiction,byteLength:t=>t.length});
 const deny=async f=>{try{await f();return false}catch{return true}};
 const a=await s.send({state,allowInitial:true,unchanged:async()=>true}),b=await s.send({state:next,base:a.base,unchanged:async()=>true}),read=await s.prepareRestore();
 const unchanged=await s.send({state:next,base:b.base,unchanged:async()=>true});
 const stale=await deny(()=>s.send({state,base:a.base,unchanged:async()=>true})),realInvisible=(await real.list(EstoqueDrive.marker)).length===0;
 const bad=clone(next);bad.archive.products[0].name='not fixture';const invalid=await deny(()=>s.send({state:bad,base:b.base,unchanged:async()=>true}));
 account='different';const wrongAccount=await deny(()=>s.prepareRestore());account='admin-test';
 records[1].payload.state.events[0].actor='changed';const corruption=await deny(()=>s.prepareRestore());
 return {initial:a.status==='saved',second:b.status==='saved',read:JSON.stringify(read.state)===JSON.stringify(next),unchanged:unchanged.status==='unchanged',stale,realInvisible,invalid,wrongAccount,corruption,immutable:records.length===2&&calls.every(c=>['GET','POST'].includes(c.method)),namespace:records.every(x=>x.f.name.startsWith('ESTOQUE-SNAPSHOT-HOMOLOGACAO-')&&x.f.appProperties.marker==='estoque-homologacao-snapshot-v1')};
})().then(r=>{console.log(r);if(!Object.values(r).every(Boolean))throw Error('Teste falhou')});
