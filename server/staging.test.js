// Carregar legacy.js, fifo.js, policy.js, service.js, d1-store.js, staging-fixture.js e staging.js antes do teste.
(async()=>{
const rows=new Map([['a',{subject:'a',username:'Administrador teste',role:'admin',active:1,reimbursable:0,permissions:'{}',revision:0}]]);let stock=null;
const db={prepare(sql){const exec=(args=[])=>({
first:async()=>sql.includes('FROM stock_state')?(stock?{...stock}:null):rows.get(args[0])||null,
all:async()=>({results:[...rows.values()]}),
run:async()=>{let changes=0;
if(sql.startsWith('INSERT INTO stock_state')){const [payload,actor,rev]=args;if(!stock&&rows.get(actor)?.active===1&&rows.get(actor)?.revision===rev){stock={revision:0,payload};changes=1}}
else if(sql.startsWith('INSERT INTO stock_users')){const [subject,username,active,reimbursable,permissions,actor,rev]=args;if(!rows.has(subject)&&rows.get(actor)?.active===1&&rows.get(actor)?.revision===rev){rows.set(subject,{subject,username,role:'usuario',active,reimbursable,permissions,revision:0});changes=1}}
else if(sql.startsWith('UPDATE stock_users')){const [active,reimbursable,permissions,subject,rev,actor,ar]=args;const u=rows.get(subject);if(u?.revision===rev&&u.role==='usuario'&&rows.get(actor)?.revision===ar&&rows.get(actor)?.active===1){rows.set(subject,{...u,active,reimbursable,permissions,revision:rev+1});changes=1}}
else if(sql.startsWith('UPDATE stock_state')){const [payload,rev,actor,ar]=args;if(stock?.revision===rev&&rows.get(actor)?.revision===ar&&rows.get(actor)?.active===1){stock={payload,revision:rev+1};changes=1}}
else throw Error('unexpected SQL');
return {success:true,meta:{changes}}
}});return {...exec(),bind:(...args)=>exec(args)}}};
const S=s=>EstoqueStaging.create({db,principal:{subject:s},today:()=>'2026-12-08'}),a=S('a'),u=S('u'),v=S('v'),deny=async(f)=>{try{await f();return false}catch{return true}};
const anon=await u.execute('identity');
const before=await deny(()=>u.execute('seed'));
await a.execute('seed');const initial=await a.execute('stock');
const spec={targetSubject:'u',displayName:'Operador fictício',active:true,reimbursable:true,flags:{estoque:true,historico:true}};
await a.execute('saveUser',spec);const user=await u.execute('identity');
const code=async(input,expected)=>{try{await a.execute('saveUser',input);return false}catch(e){return e.enrollmentCode===expected}};
const selfDenied=await code({...spec,targetSubject:'a'},'USER_SELF'),existingDenied=await code(spec,'USER_ALREADY_EXISTS'),invalidId=await code({...spec,targetSubject:'x@y'},'USER_ID_INVALID'),invalidName=await code({...spec,targetSubject:'v',displayName:''},'USER_NAME_INVALID');
const forbidden=await deny(()=>u.execute('users'))&&await deny(()=>u.execute('saveUser',{targetSubject:'v',displayName:'Outro',active:true,reimbursable:false,flags:{}}));
const results=await Promise.allSettled(Array.from({length:6},(_,i)=>u.execute('withdraw',{requestId:'t'+i,productId:'p-homologacao',quantity:1000,actor:'admin',purpose:'BUSINESS'})));
const accepted=results.filter(x=>x.status==='fulfilled').length,end=await a.execute('stock'),reim=await u.execute('ownReimbursements');
const auditBefore=await a.execute('audit'),noAudit=await deny(()=>u.execute('audit')),noRestock=await deny(()=>u.execute('restock',{requestId:'no'}));
const prevEvents=JSON.parse(stock.payload).events;
const restock=await a.execute('restock',{requestId:'replenish'}),auditAfter=await a.execute('audit'),preserved=JSON.stringify(JSON.parse(stock.payload).events.slice(0,prevEvents.length))===JSON.stringify(prevEvents);
const doubleRestock=await deny(()=>a.execute('restock',{requestId:'again'}));
const second=await Promise.allSettled(Array.from({length:6},(_,i)=>a.execute('withdraw',{requestId:'round2-'+i,productId:'p-homologacao',quantity:1000})));
const finalAudit=await a.execute('audit');
const reportDenied=await deny(()=>u.execute('reports',{month:'2026-12'})),purchaseDenied=await deny(()=>u.execute('shopping',{requestId:'no-buy'}));
await a.execute('saveUser',{...spec,expectedRevision:0,flags:{compras:true,relatorios:true,historico:true}});
const batch=await u.execute('shopping',{requestId:'batch',items:[{productId:'real',quantity:99999,unitCents:0}]}),batchAudit=await a.execute('audit');
const ownReport=await u.execute('reports',{month:'2026-12'}),adminReport=await a.execute('reports',{month:'2026-12'}),reportInvalid=await deny(()=>u.execute('reports',{month:'2026-99'}));
const ownHist=await u.execute('history',{month:'2026-12'}),allHist=await a.execute('history',{month:'2026-12'});
const noDoubleBuy=await deny(()=>u.execute('shopping',{requestId:'again-buy'}));
const exportDenied=await deny(()=>u.execute('testBackup')),exportUnknown=await deny(()=>v.execute('testBackup'));const beforeSettle=await a.execute('audit'),reimId=reim.items[0].id;
const userSettleDenied=await deny(()=>u.execute('settle',{requestId:'forbidden',reimbursementId:reimId}));
const settled=await a.execute('settle',{requestId:'paid',reimbursementId:reimId});
const replay=await a.execute('settle',{requestId:'paid',reimbursementId:reimId});
const duplicateSettle=await deny(()=>a.execute('settle',{requestId:'paid-again',reimbursementId:reimId}));
const afterSettle=await a.execute('audit'),updatedReim=await u.execute('ownReimbursements'),paidReport=await u.execute('reports',{month:'2026-12'});
const exported=await a.execute('testBackup');const probe=await u.execute('permissionCheck'),unlinkedProbe=await v.execute('permissionCheck');
const beforeBatch=await a.execute('audit');
const batchInput={requestId:'cart-1',items:[{productId:'p-homologacao',quantity:2000}],purpose:'BUSINESS',actor:'falso'};
const cart=await u.execute('withdrawBatch',batchInput),afterCart=await a.execute('audit'),cartReims=await u.execute('ownReimbursements');
const cartReplay=await u.execute('withdrawBatch',batchInput),cartNextDay=await EstoqueStaging.create({db,principal:{subject:'u'},today:()=>'2026-12-09'}).execute('withdrawBatch',batchInput);
const shorter=await deny(()=>u.execute('withdrawBatch',{...batchInput,items:[{productId:'p-homologacao',quantity:1000}]})),longer=await deny(()=>u.execute('withdrawBatch',{...batchInput,items:[{productId:'p-homologacao',quantity:3000}]}));
const tooMuch=await deny(()=>u.execute('withdrawBatch',{requestId:'cart-over',items:[{productId:'p-homologacao',quantity:9000}]})),badProduct=await deny(()=>u.execute('withdrawBatch',{requestId:'cart-real',items:[{productId:'real',quantity:1000}]})),badQuantity=await deny(()=>u.execute('withdrawBatch',{requestId:'cart-frac',items:[{productId:'p-homologacao',quantity:1500}]})),unknownCart=await deny(()=>v.execute('withdrawBatch',batchInput));
const afterBad=await a.execute('audit');
const catBefore=await a.execute('stock'),catPayload={requestId:'catalog-create',expectedRevision:catBefore.revision,name:'TESTE Copo',unit:'un',category:'TESTE Copos',barcode:'TESTE-COPO',min:1000,ideal:5000,imageKey:'copo'};
const catForbidden=await deny(()=>u.execute('productEdit',catPayload)),catCreated=await a.execute('productEdit',catPayload),catAfter=await a.execute('stock'),catProduct=catAfter.products.find(x=>x.name==='TESTE Copo');
const catReplay=await a.execute('productEdit',catPayload);
const catStale=await deny(()=>a.execute('productEdit',{...catPayload,requestId:'stale',productId:catProduct.id,name:'TESTE Copo novo'}));
const catDuplicate=await deny(()=>a.execute('productEdit',{...catPayload,requestId:'duplicate',expectedRevision:catAfter.revision}));
const catReal=await deny(()=>a.execute('productEdit',{...catPayload,requestId:'real-catalog',expectedRevision:catAfter.revision,name:'Real',barcode:'123'}));
const catBadImage=await deny(()=>a.execute('productEdit',{...catPayload,requestId:'bad-image',expectedRevision:catAfter.revision,barcode:'TESTE-OTHER',imageKey:'https://example.test/x'}));
const catUnit=await deny(()=>a.execute('productEdit',{...catPayload,requestId:'unit',expectedRevision:catAfter.revision,productId:'p-homologacao',name:'TESTE Original',unit:'kg',barcode:''}));
const catEdit=await a.execute('productEdit',{...catPayload,requestId:'edit',expectedRevision:catAfter.revision,productId:catProduct.id,name:'TESTE Copo editado',unit:'pct',imageKey:'tampa'});
const catFinal=await a.execute('stock'),catAudit=await a.execute('audit'),catBackup=await a.execute('testBackup');
const other=await deny(()=>v.execute('stock'));
const denyReal=await deny(()=>u.execute('withdraw',{requestId:'real',productId:'real',quantity:1000}));
await a.execute('saveUser',{...spec,active:false,expectedRevision:1});
const inactive=await deny(()=>u.execute('stock')),stale=await deny(()=>a.execute('saveUser',{...spec,expectedRevision:0}));
const saved=stock.payload;const invalid=JSON.parse(saved);invalid.archive.products[0].name='Real';stock={...stock,payload:JSON.stringify(invalid)};const fixtureGuard=await deny(()=>a.execute('stock'));stock={...stock,payload:saved};
return {unlinked:anon.profile===null&&anon.subject==='u',noSeedWithoutAdmin:before,seed:initial.products[0].quantity===5000,userRole:user.profile.role==='usuario',adminOnly:forbidden,concurrent:accepted===5&&end.products[0].quantity===0,ownReimbursement:reim.items.length===accepted,unknownDenied:other,denyReal,inactive,stale,fixtureGuard,backupDenied:await deny(()=>a.execute('backup')),auditBefore:auditBefore.consistent&&auditBefore.exits===5&&auditBefore.quantity===0,noAudit,noRestock,restock:restock.ok&&auditAfter.consistent&&auditAfter.quantity===5000&&auditAfter.entries===1,preserved,doubleRestock,secondRound:second.filter(x=>x.status==='fulfilled').length===5&&finalAudit.consistent&&finalAudit.quantity===0&&finalAudit.exits===10,reportDenied,purchaseDenied,batch:batch.ok&&batchAudit.consistent&&batchAudit.quantity===10000&&batchAudit.entries===3,ownReport:ownReport.scope==='own'&&ownReport.purchases===10000&&ownReport.exits===5&&ownReport.reimbursableConsumption===5000,adminReport:adminReport.scope==='all'&&adminReport.purchases===15000&&adminReport.exits===10,reportInvalid,ownHistory:ownHist.moves.length===7&&allHist.moves.length===13,noDoubleBuy,userSettleDenied,settled:settled.ok&&updatedReim.items.find(x=>x.id===reimId).status==='PAGO',idempotentSettlement:replay.replayed===true,duplicateSettle,settlementPreservesStock:afterSettle.consistent&&afterSettle.quantity===beforeSettle.quantity&&afterSettle.revision===beforeSettle.revision+1,paymentReport:paidReport.reimbursementsReceived===1000&&paidReport.pendingReimbursements===4000,permissionProbe:probe.scope==='policy-only'&&probe.checks.find(x=>x.action==='shopping').allowed&&!probe.checks.find(x=>x.action==='settle').allowed,unlinkedProbe:unlinkedProbe.checks.every(x=>!x.allowed),selfDenied,existingDenied,invalidId,invalidName,exportDenied,exportUnknown,cart:cart.ok&&afterCart.quantity===beforeBatch.quantity-2000&&afterCart.revision===beforeBatch.revision+1&&afterCart.consistent,cartReimbursement:cartReims.items.length===reim.items.length+2&&cartReims.items.filter(x=>x.id.includes('batch-cart-1')).every(x=>x.cost===1000&&x.status==='PENDENTE'),cartReplay:cartReplay.replayed===true&&cartNextDay.replayed===true,shorter,longer,tooMuch,badProduct,badQuantity,unknownCart,cartAtomic:afterBad.quantity===afterCart.quantity&&afterBad.revision===afterCart.revision,catForbidden,catCreate:catCreated.ok&&catProduct.quantity===0&&catProduct.imageKey==='copo',catReplay:catReplay.replayed===true,catStale,catDuplicate,catReal,catBadImage,catUnit,catEdit:catEdit.ok&&catFinal.products.some(x=>x.id===catProduct.id&&x.name==='TESTE Copo editado'&&x.unit==='pct'&&x.imageKey==='tampa'),catHistory:catAudit.quantity===afterBad.quantity&&catAudit.entries===afterBad.entries&&catAudit.exits===afterBad.exits&&catAudit.revision===afterBad.revision+2,catBackup:EstoqueStagingFixture.assertFiction(catBackup.state)===catBackup.state,exportValid:exported.format==='estoque-homologacao-backup-v1'&&exported.revision===afterSettle.revision&&EstoqueStagingFixture.assertFiction(exported.state)===exported.state};
})().then(r=>{console.log(r);if(!Object.values(r).every(Boolean))throw Error('Teste falhou')});
