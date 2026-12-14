/* Private, separate image history. Staging defaults retained; production requires explicit guard. */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},id=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x),'Identificador inválido.');return x};
const limit=100000, totalLimit=3000000;
function photo(value){
 if(value===null)return null;
 check(typeof value==='string'&&value.length<=limit&&value.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(value),'Imagem inválida ou muito grande.');
 const b=Uint8Array.from(atob(value),c=>c.charCodeAt(0));check(b.length>=20&&b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217,'Somente JPEG.');
 // Inspect baseline/progressive SOF, reject oversized dimensions and metadata segments.
 let i=2,dimensions=false;
 while(i<b.length-2){check(b[i++]===255,'JPEG inválido.');while(b[i]===255)i++;const marker=b[i++];if(marker===218){check(dimensions,'JPEG sem dimensões.');return value}
 check(marker!==217&&i+2<=b.length,'JPEG inválido.');const len=b[i]*256+b[i+1];check(len>=2&&i+len<=b.length,'JPEG truncado.');
 check(![225,226,227,228,229,230,231,232,233,234,235,236,237,238,239,254].includes(marker),'JPEG contém metadados não permitidos.');
 if([192,194].includes(marker)){check(len>=8,'JPEG inválido.');const h=b[i+3]*256+b[i+4],w=b[i+5]*256+b[i+6];check(w>=1&&h>=1&&w<=640&&h<=640,'Imagem acima de 640 pixels.');dimensions=true}
 i+=len;
 }throw Error('JPEG inválido.');
}
function validateArchive(x,format='estoque-homologacao-fotos-v1'){check(x?.format===format&&Array.isArray(x.events)&&x.events.length<=1000,'Backup de fotos inválido.');const seen=new Set(),latest=new Map();let size=0;
 for(const e of x.events){id(e.id);id(e.productId);check(!seen.has(e.id)&&Number.isSafeInteger(e.version)&&e.version===(latest.get(e.productId)||0)+1,'Histórico de fotos divergente.');check(typeof e.actor==='string'&&e.actor.length>0&&e.actor.length<=120&&typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date),'Registro inválido.');photo(e.jpeg);size+=e.jpeg?.length||0;seen.add(e.id);latest.set(e.productId,e.version)}
 check(size<=totalLimit,'Histórico de fotos acima do limite.');return x;
}
function create({db,principal,today,store,fixture,format='estoque-homologacao-fotos-v1'}){
 check(['estoque-homologacao-fotos-v1','estoque-producao-fotos-v1'].includes(format)&&typeof fixture?.assertFiction==='function','Configuração de fotos inválida.');
 const subject=id(principal.subject),getUser=()=>db.prepare('SELECT subject,username,role,active,permissions,revision FROM stock_users WHERE subject=?').bind(subject).first();
 async function auth(admin){const row=await getUser();check(row&&row.active===1&&(row.role==='admin'||!admin&&(JSON.parse(row.permissions).estoque===true||JSON.parse(row.permissions).compras===true)),'Acesso negado.');return row}
 const rows=async()=>{const q=await db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq').all();return validateArchive({format,events:q.results},format).events};
 async function execute(action,input={}){
  const user=await auth(action!=='photoList');const current=await store.read();check(current,'Estoque indisponível.');fixture.assertFiction(current.state);
  if(action==='photoSetup'){const statements=["CREATE TABLE IF NOT EXISTS stock_photo_events (seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,product_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=1),jpeg TEXT CHECK(jpeg IS NULL OR length(jpeg)<=100000),actor TEXT NOT NULL,date TEXT NOT NULL,UNIQUE(product_id,version))","CREATE TRIGGER IF NOT EXISTS stock_photo_no_update BEFORE UPDATE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END","CREATE TRIGGER IF NOT EXISTS stock_photo_no_delete BEFORE DELETE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END"];const result=await db.batch(statements.map(q=>db.prepare(q)));check(result.every(x=>x.success),'Inicialização não confirmada.');return {ok:true}}
  const products=root.EstoqueFIFO.replay(current.state).products,all=await rows();check(all.every(e=>products.some(p=>p.id===e.productId)),'Foto sem produto correspondente.');
  if(action==='photoBackup')return {format,events:all};
  if(action==='photoList'){const m=new Map();for(const e of all)m.set(e.productId,e);return {items:[...m.values()].filter(e=>products.some(p=>p.id===e.productId&&(user.role==='admin'||p.active))).map(e=>({productId:e.productId,version:e.version,jpeg:e.jpeg}))}}
  check(action==='photoSave','Ação inválida.');const productId=id(input.productId);check(products.some(p=>p.id===productId),'Produto inexistente.');
  const eventId=id(subject+'-photo-'+id(input.requestId)),jpeg=photo(input.jpeg),version=input.expectedVersion+1;
  check(Number.isSafeInteger(input.expectedVersion)&&input.expectedVersion>=0,'Versão inválida.');
  const previous=all.find(e=>e.id===eventId);if(previous){check(previous.productId===productId&&previous.jpeg===jpeg&&previous.version===version,'Solicitação divergente.');return {ok:true,replayed:true,version}}
  const last=all.filter(e=>e.productId===productId).at(-1);check((last?.version||0)===input.expectedVersion,'Foto desatualizada. Atualize antes de salvar.');
  const event={id:eventId,productId,version,jpeg,actor:user.username,date:today()};validateArchive({format,events:[...all,event]},format);
  // All writes are conditional on live user, stock revision, media version, and total budget.
  const result=await db.prepare("INSERT INTO stock_photo_events(id,product_id,version,jpeg,actor,date) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND revision=? AND role='admin' AND active=1) AND EXISTS(SELECT 1 FROM stock_state WHERE id=1 AND revision=?) AND COALESCE((SELECT MAX(version) FROM stock_photo_events WHERE product_id=?),0)=? AND (SELECT COUNT(*) FROM stock_photo_events)<1000 AND COALESCE((SELECT SUM(LENGTH(jpeg)) FROM stock_photo_events),0)+?<=3000000 ON CONFLICT DO NOTHING").bind(event.id,productId,version,jpeg,event.actor,event.date,subject,user.revision,current.revision,productId,input.expectedVersion,jpeg?.length||0).run();
  check(result.success&&result.meta?.changes===1,'Conflito ao salvar foto. Atualize e confira antes de repetir.');return {ok:true,version};
 }
 return {execute};
}
root.EstoquePhoto={create,photo,validateArchive,limit};
})(globalThis);