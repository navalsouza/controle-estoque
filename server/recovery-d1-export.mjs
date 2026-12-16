// Offline recovery export. No credentials, network calls or production writes.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {restore} from './restore-recovery.mjs';
const check=(v,m)=>{if(!v)throw Error(m)};
const literal=s=>s===null?'NULL':typeof s==='number'?(check(Number.isSafeInteger(s),'Inteiro inválido.'),String(s)):"CAST(X'"+Buffer.from(s,'utf8').toString('hex')+"' AS TEXT)";
export function buildRecoverySql(db){
 check(db.prepare('SELECT environment FROM stock_environment WHERE id=1').get()?.environment==='recovery','Somente banco local de recuperação.');
 const statements=[];
 const add=s=>{check(Buffer.byteLength(s,'utf8')<100000,'Comando SQL excede limite D1.');statements.push(s+';')};
 const schema=db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
 const env=schema.find(x=>x.name==='stock_environment'&&x.type==='table');
 check(env,'Marcador ausente.');
 // First statement MUST fail on an existing production, staging or recovery schema.
 add(env.sql.replace(/IF NOT EXISTS\s+/i,''));
 add("INSERT INTO stock_environment(id,environment) VALUES(1,'recovery')");
 for(const name of ['stock_state','stock_users','stock_photo_events']){
  const t=schema.find(x=>x.name===name&&x.type==='table');check(t,'Tabela ausente.');add(t.sql.replace(/IF NOT EXISTS\s+/i,''));
 }
 for(const t of schema.filter(x=>x.type==='trigger'))add(t.sql.replace(/IF NOT EXISTS\s+/i,''));
 add('CREATE TABLE recovery_transfer_buffer(id INTEGER PRIMARY KEY CHECK(id=1),value TEXT NOT NULL)');
 add("INSERT INTO recovery_transfer_buffer VALUES(1,'')");
 const buffer=value=>{
  add("UPDATE recovery_transfer_buffer SET value='' WHERE id=1");
  const chars=Array.from(value);
  for(let i=0;i<chars.length;i+=8000)add('UPDATE recovery_transfer_buffer SET value=value||'+literal(chars.slice(i,i+8000).join(''))+' WHERE id=1');
 };
 const s=db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').get();check(s,'Estoque ausente.');
 buffer(s.payload);
 add('INSERT INTO stock_state(id,revision,payload) SELECT 1,'+literal(s.revision)+',value FROM recovery_transfer_buffer WHERE id=1');
 for(const u of db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject').all())
  add('INSERT INTO stock_users(subject,username,role,active,reimbursable,permissions,revision) VALUES('+Object.values(u).map(literal).join(',')+')');
 for(const p of db.prepare('SELECT id,product_id,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq').all()){
  if(p.jpeg!==null)buffer(p.jpeg);
  add('INSERT INTO stock_photo_events(id,product_id,version,jpeg,actor,date) VALUES('+[literal(p.id),literal(p.product_id),literal(p.version),p.jpeg===null?'NULL':'(SELECT value FROM recovery_transfer_buffer WHERE id=1)',literal(p.actor),literal(p.date)].join(',')+')');
 }
 add('DROP TABLE recovery_transfer_buffer');
 return statements.join('\n')+'\n';
}
export function exportRecovery(envelope,output){
 check(typeof output==='string'&&output.endsWith('.sql'),'Informe arquivo novo .sql.');
 const dir=mkdtempSync(join(tmpdir(),'estoque-d1-export-'));let db;
 try{
  const file=join(dir,'verified.sqlite'),summary=restore(envelope,file);
  db=new DatabaseSync(file,{readOnly:true});
  const sql=buildRecoverySql(db);
  writeFileSync(output,sql,{flag:'wx',mode:0o600});
  return summary;
 }finally{db?.close();rmSync(dir,{recursive:true,force:true})}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [input,output]=process.argv.slice(2);check(input&&output,'Uso: node server/recovery-d1-export.mjs backup.json recuperacao.sql');
  const raw=readFileSync(input);check(raw.length<=6000000,'Arquivo excede limite.');
  console.log(JSON.stringify(exportRecovery(JSON.parse(raw.toString('utf8')),output),null,2));
 }catch(e){console.error('Exportação de recuperação recusada: '+e.message);process.exitCode=1}
}
