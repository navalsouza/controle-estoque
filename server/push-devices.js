(function(root){'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const lifetime=30*86400000,limit=5,globalLimit=50;
const idPattern=/^[a-f0-9]{64}$/;
const subjectPattern=/^[A-Za-z0-9_-]{1,80}$/;
const active="EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?)";
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
function create({db,principal,row,publicKey,enabled=false,deliveryGeneration='',clock=Date.now}){
 check(principal&&row?.subject===principal.subject&&subjectPattern.test(principal.subject)&&row.role==='admin'&&row.active===1&&Number.isSafeInteger(row.revision),'Acesso administrativo necessário.');
 const owner=principal.subject,revision=row.revision;
 const current=()=>{const now=clock();check(Number.isSafeInteger(now)&&now>=0&&Number.isSafeInteger(now+lifetime),'Horário inválido.');return now};
 async function execute(action,input={}){
  if(action==='pushConfig'){
   const valid=enabled&&typeof publicKey==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(publicKey);
   return {enabled:!!valid,publicKey:valid?publicKey:null,deliveryEnabled:!!deliveryGeneration,limit,lifetimeDays:30};
  }
  if(action==='pushDevices'){
   const result=await db.prepare('SELECT id,label,created_at AS createdAt,expires_at AS expiresAt FROM stock_push_devices WHERE subject=? AND '+active+' ORDER BY created_at DESC,id LIMIT 5').bind(owner,owner,revision).all();
   check(result.success===true&&Array.isArray(result.results),'Consulta indisponível.');
   return {devices:result.results};
  }
  if(action==='pushRevoke'){
   check(typeof input.id==='string'&&idPattern.test(input.id),'Dispositivo inválido.');
   const result=await db.prepare('DELETE FROM stock_push_devices WHERE id=? AND subject=? AND '+active).bind(input.id,owner,owner,revision).run();
   check(result.success===true,'Revogação não confirmada.');
   // Idempotent, never disclose whether a device belongs to another account.
   const live=await db.prepare("SELECT 1 AS ok FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?").bind(owner,revision).first();
   check(live?.ok===1,'Perfil alterado; entre novamente.');
   return {ok:true};
  }
  check(action==='pushSubscribe'&&enabled&&typeof publicKey==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(publicKey),'Cadastro desativado.');
  check(input.consent===true&&input.publicKey===publicKey,'Consentimento ou chave inválidos.');
  const endpoint=root.EstoqueWebPush.endpoint(input.endpoint).href;
  const label=typeof input.label==='string'?input.label.trim():'';
  check(label.length>=1&&label.length<=60&&!/[\u0000-\u001f\u007f]/.test(label),'Nome de dispositivo inválido.');
  const id=await hash(endpoint),now=current(),expires=now+lifetime;
  // Atomic cap and owner check; no takeover, including expired registrations owned by another account.
  const result=await db.prepare('INSERT INTO stock_push_devices(id,subject,endpoint,label,created_at,expires_at,cursor_count,cursor_last,cursor_generation,checked_at) SELECT ?,?,?,?,?,?,json_array_length(payload,\'$.events\'),COALESCE(json_extract(payload,\'$.events[#-1].id\'),\'\'),?,? FROM stock_state WHERE id=1 AND '+active+' AND (EXISTS(SELECT 1 FROM stock_push_devices WHERE id=? AND subject=?) OR ((SELECT COUNT(*) FROM stock_push_devices WHERE subject=?)<? AND (SELECT COUNT(*) FROM stock_push_devices)<?)) ON CONFLICT(id) DO UPDATE SET label=excluded.label,created_at=excluded.created_at,expires_at=excluded.expires_at,cursor_count=excluded.cursor_count,cursor_last=excluded.cursor_last,cursor_generation=excluded.cursor_generation,checked_at=excluded.checked_at WHERE stock_push_devices.subject=excluded.subject AND stock_push_devices.endpoint=excluded.endpoint').bind(id,owner,endpoint,label,now,expires,deliveryGeneration,now,owner,revision,id,owner,owner,limit,globalLimit).run();
  check(result.success===true&&result.meta?.changes===1,'Cadastro recusado. Confira autorização e limite de dispositivos.');
  return {id,label,expiresAt:expires,deliveryEnabled:!!deliveryGeneration};
 }
 return {execute};
}
root.EstoquePushDevices={create};
})(globalThis);
