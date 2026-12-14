// Recovery exercise in an isolated local SQLite database. No Cloudflare calls.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import '../migration/legacy.js';
import '../migration/fifo.js';
import './photo.js';
import '../production/recovery-format.js';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const digest=s=>createHash('sha256').update(s).digest('hex');
const json=JSON.stringify;
export function restore(envelope,output){
 check(envelope?.format==='estoque-producao-envelope-v1'&&typeof envelope.hash==='string'&&digest(json(envelope.backup))===envelope.hash,'Integridade do arquivo não confere.');
 const b=envelope.backup,summary=globalThis.EstoqueRecoveryFormat.validate(b,{replay:globalThis.EstoqueFIFO.replay,validatePhotos:p=>globalThis.EstoquePhoto.validateArchive(p,p.format)});
 // Exclusive creation: refuse to overwrite even a pre-existing empty file.
 check(typeof output==='string'&&output.endsWith('.sqlite')&&output!==':memory:','Informe um novo arquivo .sqlite.');
 const fd=openSync(output,'wx',0o600);closeSync(fd);let db;
 try{
  db=new DatabaseSync(output);db.exec('BEGIN IMMEDIATE');
  db.exec(schema);
  db.exec(`CREATE TABLE stock_environment(id INTEGER PRIMARY KEY CHECK(id=1),environment TEXT NOT NULL CHECK(environment='recovery'));
INSERT INTO stock_environment VALUES(1,'recovery');
CREATE TABLE stock_photo_events(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,product_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=1),jpeg TEXT CHECK(jpeg IS NULL OR length(jpeg)<=100000),actor TEXT NOT NULL,date TEXT NOT NULL,UNIQUE(product_id,version));
CREATE TRIGGER stock_photo_no_update BEFORE UPDATE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END;
CREATE TRIGGER stock_photo_no_delete BEFORE DELETE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END;`);
  db.prepare('INSERT INTO stock_state(id,revision,payload) VALUES(1,?,?)').run(b.stock.revision,json(b.stock.state));
  const putUser=db.prepare('INSERT INTO stock_users(subject,username,role,active,reimbursable,permissions,revision) VALUES(?,?,?,?,?,?,?)');
  for(const u of b.users)putUser.run(u.subject,u.username,u.role,u.active,u.reimbursable,json(u.permissions),u.revision);
  const putPhoto=db.prepare('INSERT INTO stock_photo_events(id,product_id,version,jpeg,actor,date) VALUES(?,?,?,?,?,?)');
  for(const p of b.photos.events)putPhoto.run(p.id,p.productId,p.version,p.jpeg,p.actor,p.date);
  const row=db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').get();
  const users=db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject').all().map(u=>({...u,permissions:JSON.parse(u.permissions)}));
  const media=db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq').all();
  const rebuilt={format:b.format,stock:{format:b.stock.format,revision:row.revision,state:JSON.parse(row.payload)},users,photos:{format:b.photos.format,events:media}};
  check(digest(json(rebuilt))===envelope.hash,'Dados recuperados não correspondem ao original.');
  check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok','Integridade SQLite falhou.');
  db.exec('COMMIT');db.close();db=null;
  return {...summary,hash:envelope.hash,environment:'recovery',integrity:'ok'};
 }catch(e){try{db?.close()}catch{}try{unlinkSync(output)}catch{}throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [input,output]=process.argv.slice(2);check(input&&output,'Uso: node server/restore-recovery.mjs backup.json recuperacao.sqlite');
  const raw=readFileSync(input);check(raw.length<=6000000,'Arquivo excede limite.');const result=restore(JSON.parse(raw.toString('utf8')),output);
  console.log(JSON.stringify(result,null,2));
 }catch(e){console.error('Recuperação recusada: '+e.message);process.exitCode=1}
}
