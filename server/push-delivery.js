(function(root){'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const validGeneration=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{8,64}$/.test(value);
function generation(env){
 return env.ENABLE_STOCK_API==='true'&&env.ENABLE_PRODUCTION_PUSH_REGISTRATION==='true'&&env.ENABLE_PRODUCTION_PUSH_DELIVERY==='true'&&validGeneration(env.PUSH_DELIVERY_GENERATION)&&typeof env.PUSH_VAPID_PRIVATE_JWK==='string'&&typeof env.PUSH_VAPID_PUBLIC_KEY==='string'&&typeof env.PUSH_VAPID_SUBJECT==='string'?env.PUSH_DELIVERY_GENERATION:'';
}
function plan(events,device,gen){
 check(Array.isArray(events)&&events.every(e=>e&&typeof e.id==='string'&&e.id.length>0),'Histórico inválido.');
 const count=events.length,last=events.at(-1)?.id||'';
 const index=device.cursor_count;
 const valid=Number.isSafeInteger(index)&&index>=0&&index<=count&&(index===0?'':events[index-1].id)===device.cursor_last&&device.cursor_generation===gen;
 return {count,last,changed:!valid||index!==count,notify:valid&&events.slice(index).some(e=>e.type==='entry'||e.type==='exit')};
}
async function run({db,env,clock=Date.now,send=root.EstoqueWebPush.send}){
 const gen=generation(env);if(!gen)return {status:'disabled'};
 const privateJwk=JSON.parse(env.PUSH_VAPID_PRIVATE_JWK),publicKey=env.PUSH_VAPID_PUBLIC_KEY,subject=env.PUSH_VAPID_SUBJECT;
 // Validate keys before advancing any cursor. Signing here never performs network I/O.
 await root.EstoqueWebPush.authorization({url:'https://fcm.googleapis.com/fcm/send/validation-only',privateJwk,publicKey,subject,now:clock()});
 const stock=await db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first();
 check(stock&&Number.isSafeInteger(stock.revision),'Estoque indisponível.');
 const state=JSON.parse(stock.payload);root.EstoqueFIFO.replay(state);
 const events=state.events,now=clock();
 check(Number.isSafeInteger(now)&&now>=0,'Horário inválido.');
 const list=await db.prepare("SELECT d.id,d.cursor_count,d.cursor_last,d.cursor_generation,d.created_at,d.checked_at FROM stock_push_devices d JOIN stock_users u ON u.subject=d.subject WHERE u.active=1 AND u.role='admin' AND d.expires_at>? ORDER BY d.checked_at,d.id LIMIT 50").bind(now).all();
 check(list.success===true&&Array.isArray(list.results),'Dispositivos indisponíveis.');
 const summary={status:'processed',advanced:0,accepted:0,expired:0,failed:0,skipped:0};
 let processed=0;
 for(const d of list.results){
  const next=plan(events,d,gen);if(!next.changed)continue;
  if(processed++>=5)break;
  // Atomic claim before I/O. A competing invocation cannot claim the same cursor.
  // Deliberately at-most-once attempt: ambiguous failures are not retried.
  const claim=await db.prepare("UPDATE stock_push_devices SET cursor_count=?,cursor_last=?,cursor_generation=?,checked_at=? WHERE id=? AND created_at=? AND cursor_count=? AND cursor_last=? AND cursor_generation=? AND checked_at=? AND expires_at>? AND EXISTS(SELECT 1 FROM stock_users WHERE subject=stock_push_devices.subject AND active=1 AND role='admin') AND EXISTS(SELECT 1 FROM stock_state WHERE id=1 AND revision=?)").bind(next.count,next.last,gen,now,d.id,d.created_at,d.cursor_count,d.cursor_last,d.cursor_generation,d.checked_at,now,stock.revision).run();
  check(claim.success===true,'Cursor indisponível.');
  if(claim.meta?.changes!==1){summary.skipped++;continue}
  summary.advanced++;
  if(!next.notify)continue;
  // Recheck expiry/ownership immediately before external I/O. Revocation cannot recall an already in-flight request.
  const live=await db.prepare("SELECT d.endpoint FROM stock_push_devices d JOIN stock_users u ON u.subject=d.subject WHERE d.id=? AND d.created_at=? AND d.checked_at=? AND d.cursor_generation=? AND d.cursor_count=? AND d.cursor_last=? AND d.expires_at>? AND u.active=1 AND u.role='admin'").bind(d.id,d.created_at,now,gen,next.count,next.last,clock()).first();
  if(!live){summary.skipped++;continue}
  let outcome;
  try{outcome=await send({url:live.endpoint,privateJwk,publicKey,subject,now:clock()})}catch{summary.failed++;continue}
  if(outcome==='accepted')summary.accepted++;
  else if(outcome==='expired'){
   const gone=await db.prepare('DELETE FROM stock_push_devices WHERE id=? AND created_at=? AND checked_at=? AND cursor_generation=? AND cursor_count=? AND cursor_last=?').bind(d.id,d.created_at,now,gen,next.count,next.last).run();
   check(gone.success===true,'Remoção indisponível.');summary.expired++;
  }else summary.failed++;
 }
 return summary;
}
root.EstoquePushDelivery={generation,plan,run};
})(globalThis);
