/* D1 adapter: private database binding. CAS + live user revision in one SQL statement. */
(function(root){'use strict';
function create(db){
 if(!db||typeof db.prepare!=='function')throw Error('Banco privado indisponível.');
 const userSql='SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?';
 const get=async subject=>db.prepare(userSql).bind(subject).first();
 const profile=r=>r?{subject:r.subject,username:r.username,role:r.role,active:r.active===1,reimbursable:r.reimbursable===1,permissions:JSON.parse(r.permissions)}:null;
 async function lookupUser(subject){return profile(await get(subject))}
 async function read(){const r=await db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first();return r?{revision:r.revision,state:JSON.parse(r.payload)}:null}
 async function commit({subject,expectedRevision,next,authorizedUser,action}){
  const row=await get(subject);if(!row)return false;
  let now;try{now=root.EstoqueServerPolicy.authorize(profile(row),action)}catch{return false}
  if(JSON.stringify(now)!==JSON.stringify(authorizedUser))return false;
  const payload=JSON.stringify(next);if(new TextEncoder().encode(payload).length>1800000)throw Error('Limite do armazenamento atingido; exporte e planeje arquivamento antes de operar.');
  const r=await db.prepare('UPDATE stock_state SET revision=revision+1,payload=? WHERE id=1 AND revision=? AND EXISTS (SELECT 1 FROM stock_users WHERE subject=? AND revision=? AND active=1)').bind(payload,expectedRevision,subject,row.revision).run();
  return r.success===true&&r.meta?.changes===1;
 }
 return {lookupUser,read,commit};
}
root.EstoqueD1Store={create};
})(globalThis);
