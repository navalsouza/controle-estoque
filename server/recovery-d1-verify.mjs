// Compare read-only Wrangler JSON query results to a private backup. Never writes D1.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import '../migration/legacy.js';
import '../migration/fifo.js';
import './photo.js';
import '../production/recovery-format.js';
const check=(v,m)=>{if(!v)throw Error(m)};
const hash=b=>createHash('sha256').update(JSON.stringify(b)).digest('hex');
export const queries=[
 "SELECT id,environment FROM stock_environment ORDER BY id",
 "SELECT id,revision,payload FROM stock_state ORDER BY id",
 "SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject",
 "SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq"
];
const validate=b=>globalThis.EstoqueRecoveryFormat.validate(b,{replay:globalThis.EstoqueFIFO.replay,validatePhotos:p=>globalThis.EstoquePhoto.validateArchive(p,p.format)});
export function verifyRecovery(envelope,results){
 check(envelope?.format==='estoque-producao-envelope-v1'&&hash(envelope.backup)===envelope.hash,'Integridade do backup original falhou.');
 validate(envelope.backup);
 check(Array.isArray(results)&&results.length===queries.length&&results.every(x=>x.success===true&&Array.isArray(x.results)),'Resultado D1 incompleto ou inválido.');
 const [env,stock,accounts,photos]=results.map(x=>x.results);
 check(env.length===1&&env[0].id===1&&env[0].environment==='recovery','Destino não é um banco de recuperação.');
 check(stock.length===1&&stock[0].id===1,'Estado de estoque ausente ou duplicado.');
 const b={format:'estoque-producao-recuperacao-v1',stock:{format:'estoque-producao-estoque-v1',revision:stock[0].revision,state:JSON.parse(stock[0].payload)},users:accounts.map(u=>({subject:u.subject,username:u.username,role:u.role,active:u.active,reimbursable:u.reimbursable,permissions:JSON.parse(u.permissions),revision:u.revision})),photos:{format:'estoque-producao-fotos-v1',events:photos.map(p=>({id:p.id,productId:p.productId,version:p.version,jpeg:p.jpeg,actor:p.actor,date:p.date}))}};
 const summary=validate(b);
 check(hash(b)===envelope.hash,'Dados recuperados diferem do backup original.');
 return {...summary,hash:envelope.hash,environment:'recovery',integrity:'ok'};
}
function readJson(path){
 const raw=readFileSync(path);check(raw.length<=32000000,'Arquivo excede limite.');
 return JSON.parse((raw[0]===255&&raw[1]===254?raw.toString('utf16le'):raw.toString('utf8')).replace(/^\uFEFF/,''));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [backup,result]=process.argv.slice(2);
  if(backup==='--query'){console.log(queries.join('; ')+';');}
  else{check(backup&&result,'Uso: node server/recovery-d1-verify.mjs backup.json leitura-d1.json');console.log(JSON.stringify(verifyRecovery(readJson(backup),readJson(result)),null,2));}
 }catch(e){console.error('Verificação recusada: '+e.message);process.exitCode=1}
}
