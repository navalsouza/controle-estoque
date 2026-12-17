/* Service with an injected private user store and compare-and-swap state store.
 * No raw snapshots or credentials are returned to non-administrators. */
(function(root){'use strict';
const check=(x,m)=>{if(!x)throw Error(m)},clone=x=>JSON.parse(JSON.stringify(x));
function create({verifySession,store,today,engine=root.EstoqueFIFO,includeLegacyReports=false}){
 check(typeof verifySession==='function'&&typeof store?.lookupUser==='function'&&typeof store?.read==='function'&&typeof store?.commit==='function'&&typeof today==='function','Configuração de servidor incompleta.');
 const policy=root.EstoqueServerPolicy.create({verifySession,lookupUser:s=>store.lookupUser(s)});
 const safeId=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x),'ID inválido.');return x};
 // Only positive, explicit entry prices; legacy rows are not assumed to be fully validated.
 function latestPrices(state,r){
  const products=new Map(r.products.map(p=>[p.id,p])),prices=new Map();
  const add=(id,unitCents,serial,source)=>{
   if(!products.has(id)||!Number.isSafeInteger(unitCents)||unitCents<=0||!Number.isFinite(serial)||serial<=0||serial>=100000)return;
   const old=prices.get(id);if(!old||serial>=old.serial)prices.set(id,{unitCents,serial,source});
  };
  for(const row of state.archive.raw.Movimentacoes.slice(1)){
   const id=String(row[3]??'').trim(),p=products.get(id),raw=row[7],date=row[1];
   if(!row[0]||row[2]!=='ENTRADA'||!p||String(row[5]??'').trim()!==p.unit||typeof row[6]!=='number'||!Number.isFinite(row[6])||row[6]<=0||typeof raw!=='number'||!Number.isFinite(raw)||typeof date!=='number')continue;
   const cents=Math.round(raw*100);if(Math.abs(raw*100-cents)>0.00001)continue;
   add(id,cents,date,'legacy');
  }
  for(const e of state.events)if(e.type==='entry')add(e.productId,e.unitCents,Date.parse(e.date+'T00:00:00Z')/86400000+25569,'current');
  return new Map([...prices].map(([id,p])=>[id,{unitCents:p.unitCents,date:new Date((Math.floor(p.serial)-25569)*86400000).toISOString().slice(0,10),source:p.source}]));
 }
 function listProducts(r,admin,state){const prices=admin&&includeLegacyReports?latestPrices(state,r):null;return r.products.filter(p=>admin||p.active).map(p=>{const b=r.balances.find(x=>x.productId===p.id);return {id:p.id,name:p.name,unit:p.unit,category:p.category,barcode:p.barcode,active:p.active,min:p.min,ideal:p.ideal,quantity:b?.quantity||0,imageKey:p.imageKey||'',...(admin?{cost:b?.cost||0,...(prices?{lastPurchase:prices.get(p.id)||null}:{})}:{})}})}
 function move(r){return {date:r.date,type:r.type,productId:r.productId,quantity:r.quantity,cost:r.cost,actor:r.actor,purpose:r.purpose}}
 async function execute(token,action,body={}){
  check(['home','stock','history','reports','ownReimbursements','backup','withdraw','withdrawBatch','manualEntry','productEdit','productStatus','settle','shopping','invoiceAlias'].includes(action),'Operação indisponível.');
  return policy.execute(token,action,body,async({user,input})=>{
   const current=await store.read();check(current&&Number.isSafeInteger(current.revision),'Estoque não inicializado.');
   const state=current.state,r=engine.replay(state),admin=user.role==='admin';
   if(action==='home')return {user:{name:user.username,role:user.role,permissions:user.permissions},activeProducts:r.products.filter(x=>x.active).length};
   if(action==='stock')return {products:listProducts(r,admin,state),...(admin?{revision:current.revision}:{}),...(input.invoiceProtection===true?{invoiceProtection:1}:{}),...(input.invoiceAliases===true&&(admin||user.permissions.compras)?{invoiceAliases:clone(state.invoiceAliases||{})}:{})};
   if(action==='history'){
    const period=input.month;check(typeof period==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(period),'Competência inválida.');
    const legacy=state.archive.raw.Movimentacoes.slice(1).filter(x=>x[0]).map(x=>({date:new Date((Math.floor(x[1])-25569)*86400000).toISOString().slice(0,10),type:x[2],productId:String(x[3]),quantity:Math.round(x[6]*1000),cost:Math.round(x[8]*100),actor:String(x[9])}));
    return {moves:legacy.concat(r.moves).filter(x=>x.date.startsWith(period)&&(admin||x.actor===user.username)).map(move)};
   }
   if(action==='reports'){
    const month=input.month;check(typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Competência inválida.');
    const moves=r.moves.filter(x=>x.date.startsWith(month)&&(admin||x.actor===user.username)),sum=a=>a.reduce((n,x)=>n+x.cost,0);
    const legacySummary=()=>{
     const legacy=state.archive.raw.Movimentacoes.slice(1).filter(x=>x[0]).map(x=>({
      date:new Date((Math.floor(x[1])-25569)*86400000).toISOString().slice(0,10),
      type:x[2],cost:Math.round(x[8]*100),actor:String(x[9]),
      purpose:({'CONSUMO_BARRACA':'BUSINESS','REEMBOLSAVEL':'REIMBURSABLE','PESSOAL':'PERSONAL'})[String(x[10]||'').match(/\[FINALIDADE:([^\]]+)\]/)?.[1]]||'UNCLASSIFIED'
     })).filter(x=>x.date.startsWith(month)&&(admin||x.actor===user.username));
     const exits=legacy.filter(x=>x.type==='SAIDA'),entries=legacy.filter(x=>x.type==='ENTRADA'),reimbursements=r.legacyReimbursements.filter(x=>admin||x.actor===user.username);
     return {entries:entries.length,exits:exits.length,purchases:sum(entries),businessConsumption:sum(exits.filter(x=>x.purpose==='BUSINESS')),reimbursableConsumption:sum(exits.filter(x=>x.purpose==='REIMBURSABLE')),personalConsumption:sum(exits.filter(x=>x.purpose==='PERSONAL')),unclassifiedConsumption:sum(exits.filter(x=>x.purpose==='UNCLASSIFIED')),otherMovements:legacy.filter(x=>!['ENTRADA','SAIDA'].includes(x.type)).length,reimbursementsReceived:sum(reimbursements.filter(x=>x.paidDate?.startsWith(month))),pendingReimbursements:sum(reimbursements.filter(x=>x.date.slice(0,7)<=month&&(!x.paidDate||x.paidDate.slice(0,7)>month)))};
    };
    return {month,scope:admin?'all':'own',newOnly:!includeLegacyReports,...(includeLegacyReports?{legacy:legacySummary()}:{}),entries:moves.filter(x=>x.type==='ENTRADA').length,exits:moves.filter(x=>x.type==='SAIDA').length,purchases:sum(moves.filter(x=>x.type==='ENTRADA')),businessConsumption:sum(moves.filter(x=>x.purpose==='BUSINESS')),reimbursableConsumption:sum(moves.filter(x=>x.purpose==='REIMBURSABLE')),personalConsumption:sum(moves.filter(x=>x.purpose==='PERSONAL')),reimbursementsReceived:sum(r.reimbursements.filter(x=>x.paidDate?.startsWith(month)&&(admin||x.actor===user.username))),pendingReimbursements:sum(r.reimbursements.filter(x=>x.date.slice(0,7)<=month&&(!x.paidDate||x.paidDate.slice(0,7)>month)&&(admin||x.actor===user.username)))};
   }
   if(action==='ownReimbursements'){return {items:r.legacyReimbursements.concat(r.reimbursements).filter(x=>admin||x.actor===user.username).map(x=>({id:x.id,date:x.date,productId:x.productId,cost:x.cost,status:x.status,paidDate:x.paidDate||null,legacy:x.legacy===true,...(x.legacy?{groupId:x.groupId}:{})}))}}
   if(action==='backup')return {format:'estoque-admin-pilot-v1',state:clone(state),revision:current.revision};
   if(action==='invoiceAlias'){
    check(Number.isSafeInteger(input.expectedRevision)&&input.expectedRevision===current.revision,'Associações desatualizadas. Consulte o estoque novamente.');
    check(typeof input.ref==='string'&&/^[a-f0-9]{64}$/.test(input.ref),'Referência de associação inválida.');
    const aliases=clone(state.invoiceAliases||{});
    check((aliases[input.ref]??null)===input.previous,'Associação alterada em outro dispositivo. Consulte novamente.');
    if(input.productId===null)delete aliases[input.ref];
    else{
     const productId=safeId(input.productId),p=r.products.find(p=>p.id===productId&&p.active);
     check(p,'Produto inexistente ou inativo.');
     check(typeof input.unit==='string'&&input.unit.length<=30&&p.unit.trim().toLowerCase()===input.unit.trim().toLowerCase(),'Unidade incompatível.');
     check(typeof input.barcode==='string'&&/^(?:\d{8,14})?$/.test(input.barcode)&&(!input.barcode||!p.barcode||String(p.barcode).trim()===input.barcode),'Código de barras incompatível.');
     aliases[input.ref]=productId;
    }
    check(Object.keys(aliases).length<=1000,'Limite de associações atingido.');
    const next={...clone(state),invoiceAliases:aliases};engine.replay(next);
    if(!await store.commit({subject:user.subject,profileRevision:current.profileRevision??null,expectedRevision:current.revision,next,authorizedUser:user,action})){const error=Error('Conflito de versão ou alteração de permissão. Atualize e confira.');error.code='STATE_CONFLICT';throw error}
    return {ok:true,revision:current.revision+1,invoiceAliases:aliases};
   }
   const requestId=safeId(input.requestId),id=safeId(user.subject+'-'+(action==='withdrawBatch'?'batch-':'')+requestId),date=today(),actor=user.username;let commands=[];
   if(action==='withdraw')commands=[{id,date,type:'exit',productId:safeId(input.productId),quantity:input.quantity,actor,purpose:input.purpose}];
   if(action==='withdrawBatch'){
    check(Array.isArray(input.items)&&input.items.length>=1&&input.items.length<=100,'Retirada em lote inválida.');
    commands=input.items.map((x,i)=>{check(x&&typeof x==='object'&&!Array.isArray(x),'Item inválido.');return {id:safeId(id+'-'+i),date,type:'exit',productId:safeId(x.productId),quantity:x.quantity,actor,purpose:input.purpose}});
   }
   if(action==='manualEntry')commands=[{id,date,type:'entry',productId:safeId(input.productId),lotId:id,quantity:input.quantity,unitCents:input.unitCents,actor}];
   if(action==='productEdit'){
    const productId=input.productId?safeId(input.productId):id;
    commands=[{id,date,type:input.productId?'catalogEdit':'catalogCreate',productId,name:input.name,unit:input.unit,category:input.category||'',barcode:input.barcode||'',min:input.min??0,ideal:input.ideal??0,imageKey:input.imageKey||'',actor}];
   }
   if(action==='productStatus')commands=[{id,date,type:'status',productId:safeId(input.productId),active:input.active}];
   if(action==='settle')commands=[input.groupId?{id,date,type:'settleLegacyGroup',groupId:safeId(input.groupId),actor}:{id,date,type:'settle',reimbursementId:safeId(input.reimbursementId),actor}];
   if(action==='shopping'){
    check(Array.isArray(input.items)&&input.items.length>0&&input.items.length<=100,'Compra inválida.');
    commands=input.items.map((x,i)=>{
     check(x&&typeof x==='object'&&!Array.isArray(x),'Item inválido.');
     if(Object.hasOwn(x,'invoiceRef'))check(typeof x.invoiceRef==='string'&&/^[a-f0-9]{64}$/.test(x.invoiceRef),'Referência de nota inválida.');
     return {id:safeId(id+'-'+i),date,type:'entry',productId:safeId(x.productId),lotId:safeId(id+'-'+i),quantity:x.quantity,unitCents:x.unitCents,actor,...(Object.hasOwn(x,'invoiceRef')?{invoiceRef:x.invoiceRef}:{})};
    });
   }
   check(commands.length,'Operação não implementada.');const existing=commands.map(c=>state.events.find(e=>e.id===c.id));
   if(['withdrawBatch','shopping'].includes(action)&&existing.some(Boolean))check(!state.events.some(e=>e.id===id+'-'+commands.length),'Repetição com quantidade de itens diferente.');
   if(existing.some(Boolean)){check(existing.every((e,i)=>e&&JSON.stringify(e)===JSON.stringify({...commands[i],date:e.date})),'Repetição com dados diferentes.');return {ok:true,replayed:true,...(commands.some(c=>c.invoiceRef)?{invoiceProtection:1}:{})}}
   if(action==='productEdit')check(Number.isSafeInteger(input.expectedRevision)&&input.expectedRevision===current.revision,'Cadastro desatualizado. Atualize antes de salvar.');
   let next=state;for(const c of commands)next=engine.apply(next,c);
   if(!await store.commit({subject:user.subject,profileRevision:current.profileRevision??null,expectedRevision:current.revision,next,authorizedUser:user,action})){const error=Error('Conflito de versão ou alteração de permissão. Atualize e confira antes de repetir.');error.code='STATE_CONFLICT';throw error}
   return {ok:true,revision:current.revision+1,...(commands.some(c=>c.invoiceRef)?{invoiceProtection:1}:{})};
  })
 }
 return {execute};
}
root.EstoqueService={create};
})(globalThis);
