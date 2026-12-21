// Browser-only regression using fictional identities and data. All external requests intercepted.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import '../production/notifications.js';
const noticeMonth=globalThis.EstoqueNotifications.monthNow();
import {createServer} from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const root=resolve('dist'),out=resolve('ui-test-artifacts');
mkdirSync(out,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
 try{const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));if(!path.startsWith(root+sep))throw Error('path');
 res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(readFileSync(path));
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const products=[
 {id:'p1',name:'Açaí',category:'AÇAÍ',unit:'un',quantity:2000,min:4000,ideal:12000,cost:2400,active:true,barcode:'123',lastPurchase:{unitCents:1200,date:'2026-09-01',source:'current'}},
 {id:'p2',name:'Guaraná',category:'AÇAÍ',unit:'un',quantity:20000,min:8000,ideal:50000,cost:56000,active:true,barcode:'456'},
 {id:'p3',name:'Chocolate',category:'COBERTURA',unit:'un',quantity:0,min:2000,ideal:8000,cost:0,active:true,barcode:'789'},
 {id:'p4',name:'Morango',category:'COBERTURA',unit:'un',quantity:10000,min:2000,ideal:8000,cost:15000,active:false,barcode:'987'}
];
const flavorPhotos=[
 ['Banana Caramelada','banana_caramelada'],['Chocolate Malte','chocolate_malte'],
 ['Fini Bananinha','fini_bananinha'],['Fini Beijinho','fini_beijinho'],
 ['Cobertura Tutti Fruti','tutti_frutti'],['Porto Ice','porto_ice'],
 ['Cobertura Porto Blue Du Porto 1,3 kg','porto_blue'],['Pistache','pistache'],['Framboesa','framboesa']
];
const stub="globalThis.google={accounts:{id:{initialize(o){globalThis.__testLogin=o.callback},renderButton(e){const b=document.createElement('button');b.textContent='Entrar teste';b.onclick=()=>globalThis.__testLogin({credential:'fictional-token'});e.append(b)}}}};";
const checkVisible=async(p,id)=>{await p.locator('#'+id).waitFor({state:'visible'});};
const checkHidden=async(p,id)=>assert.equal(await p.locator('#'+id).isVisible(),false,id+' deveria estar oculto');
const openActions=async(p)=>{const menu=p.locator('#stockActions');if(!(await menu.evaluate(e=>e.open)))await menu.locator('summary').click();};
const checkWidth=async(p)=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Rolagem horizontal indevida');
async function scenario({width,height,role,operations,photosOnly=false}){
 const catalog=photosOnly?flavorPhotos.map(([name],i)=>({...products[0],id:'sabor-'+i,name,category:'COBERTURA',imageKey:'foto_caramelo'})):products;
 const context=await browser.newContext({viewport:{width,height},colorScheme:'light'}),page=await context.newPage(),errors=[],actions=[],unexpected=[];
 let noticeReads=0,subject='test',pushEnabled=false,pushDevices=[],aliasSupport=false,sharedAliases={},aliasRevision=0;
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  const req=route.request(),url=req.url();
  if(url===origin+'/production/purchase-ocr-reader.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><script>parent.postMessage({type:'stock-ocr-ready'},'*');addEventListener('message',e=>{if(e.source===parent&&e.data.type==='stock-ocr-extract')parent.postMessage({type:'stock-ocr-result',id:e.data.id,lines:['Açaí 3 UN 12,00 36,00','TOTAL 36,00']},'*')})</script>`});
  if(url===origin+'/production/purchase-pdf-reader.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><script>parent.postMessage({type:'stock-pdf-ready'},'*');addEventListener('message',e=>{if(e.source===parent&&e.data.type==='stock-pdf-extract')parent.postMessage({type:'stock-pdf-result',id:e.data.id,lines:['Açaí 3 UN 12,00 36,00','Guaraná 2 UN 28,00 56,00','TOTAL 92,00']},'*')})</script>`});
  if(url.startsWith(origin+'/'))return route.continue();
  if(url==='https://accounts.google.com/gsi/client')return route.fulfill({contentType:'application/javascript',body:stub});
  if(url==='https://controle-estoque-api-producao.cb-souza03.workers.dev/api/stock'){
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const {action,input}=req.postDataJSON();actions.push(action);
   assert.equal(req.headers().authorization,'Bearer fictional-token');
   const data={identity:{profile:{subject,username:'Perfil fictício',role,active:true,reimbursable:true,permissions:{estoque:true}},email:'test@example.invalid',operations},stock:{products:catalog,revision:aliasRevision,...(input?.invoiceProtection===true?{invoiceProtection:1}:{}),...(aliasSupport&&input?.invoiceAliases===true&&role==='admin'?{invoiceAliases:sharedAliases}:{})},photoList:{items:[]},users:{users:[]},ownReimbursements:{items:[]}};
   if(role==='admin'){data.history={moves:input?.month==='2026-09'?[...Array.from({length:28},()=>({date:'2026-09-01',type:'ENTRADA',productId:'p1',actor:'admin',quantity:1000,cost:1200})),{date:'2026-09-02',type:'SAIDA',productId:'p3',actor:'operador',quantity:1000,cost:1599},{date:'2026-09-03',type:'SAIDA',productId:'legacy-id',actor:'operador',quantity:1000,cost:500}]:[]};const totals={purchases:10000,businessConsumption:3000,reimbursableConsumption:2000,personalConsumption:1000,reimbursementsReceived:500,pendingReimbursements:1500,entries:2,exits:3};data.reports={...totals,month:input?.month,scope:'all',newOnly:false,legacy:{...totals,unclassifiedConsumption:1000,otherMovements:0}};}
   if(role==='admin'&&action==='history'&&input?.month===noticeMonth&&noticeReads<4){noticeReads++;const item={date:noticeMonth+'-01',type:'SAIDA',productId:'p1',actor:'admin',quantity:1000,cost:1200};data.history={moves:noticeReads===1?[item]:[item,item,{...item,type:'ENTRADA'}]};}
   if(role==='admin')data.backupRetentionPreview={mode:'preview-only',scanned:12,protected:2,retained:7,candidates:3,totalBytes:12288,retainedBytes:9216,candidateBytes:3072,deleted:0};
   if(role==='admin'){
    const publicKey='B'+'A'.repeat(86);
    data.pushConfig={enabled:pushEnabled,publicKey:pushEnabled?publicKey:null,deliveryEnabled:false};
    data.pushDevices={devices:pushDevices};
    if(action==='pushSubscribe'&&pushEnabled){assert.equal(input.consent,true);assert.equal(input.publicKey,publicKey);const id=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.endpoint))).toString('hex');const device={id,label:input.label,createdAt:Date.now(),expiresAt:Date.now()+2592000000};pushDevices=[device];data.pushSubscribe={...device,deliveryEnabled:false}}
    if(action==='pushRevoke'){pushDevices=pushDevices.filter(x=>x.id!==input.id);data.pushRevoke={ok:true}}
   }
   if(action==='invoiceAlias'&&role==='admin'&&aliasSupport){
    assert.equal(input.expectedRevision,aliasRevision);assert.match(input.ref,/^[a-f0-9]{64}$/);assert.equal(input.previous,sharedAliases[input.ref]??null);
    if(input.productId===null)delete sharedAliases[input.ref];else{assert.equal(input.productId,'p1');sharedAliases[input.ref]=input.productId}
    data.invoiceAlias={ok:true,revision:++aliasRevision,invoiceAliases:sharedAliases};
   }
   if(action==='shopping'&&role==='admin'&&operations==='enabled'){assert.match(input.items[0].invoiceRef,/^[a-f0-9]{64}$/);assert.deepEqual(input.items,[{productId:'p1',quantity:4000,unitCents:1200,invoiceRef:input.items[0].invoiceRef},{productId:'p2',quantity:2000,unitCents:2800}]);assert.ok(input.requestId);data.shopping={ok:true,revision:1,invoiceProtection:1};}
   if(!Object.hasOwn(data,action)){unexpected.push(action);return route.fulfill({status:403,headers,json:{error:'Operação bloqueada no teste'}})}
   return route.fulfill({headers,json:data[action]});
  }
  unexpected.push(url);return route.abort();
 });
 try{
  await page.goto(origin+'/production/stock.html');
  await checkHidden(page,'workspace');
  await page.getByRole('button',{name:'Entrar teste'}).click();
  await page.locator('#catalog .item').first().waitFor();
  if(photosOnly){
   assert.equal(await page.locator('#catalog .item').count(),9);
   for(const [name,file] of flavorPhotos){
    const img=page.getByAltText(name,{exact:true});
    await img.scrollIntoViewIfNeeded();
    assert.match(await img.getAttribute('src'),new RegExp('/sabores-v1/'+file+'[.]jpg$'));
    await img.evaluate(e=>e.decode());
    assert.equal(await img.evaluate(e=>e.naturalWidth),520);
   }
   assert.ok(actions.every(x=>['identity','stock','photoList','ownReimbursements'].includes(x)),actions.join(', '));
   assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
   await checkWidth(page);return;
  }
  assert.equal(await page.locator('#catalog .item').count(),4);
  assert.match(await page.locator('#totals').innerText(),/3 produtos ativos/);
  await checkWidth(page);
  if(role==='admin'){
   await checkVisible(page,'movementNotices');
   await page.locator('#noticeCheck').click();
   await page.locator('#noticeStatus').filter({hasText:'Referência inicial registrada'}).waitFor();
   assert.equal(await page.locator('#noticeSummary').innerText(),'');
   await page.locator('#noticeCheck').click();
   await page.locator('#noticeSummary').filter({hasText:'2 nova(s)'}).waitFor();
   assert.match(await page.locator('#noticeSummary').innerText(),/1 entrada.*1 saída/);
   await page.locator('#noticeClear').click();assert.equal(await page.locator('#noticeSummary').innerText(),'');
   await page.locator('#noticeCheck').click();
   await page.locator('#noticeStatus').filter({hasText:'Nenhuma nova movimentação'}).waitFor();
   assert.equal(await page.locator('#noticeSummary').innerText(),'');
   await page.locator('#noticeAuto').check();
   await page.waitForFunction(()=>document.getElementById('noticeAuto').checked);
   await page.locator('#noticeAuto').uncheck();
   await page.locator('#noticeStatus').filter({hasText:'Monitoramento pausado nesta sessão'}).waitFor();
   await checkWidth(page);
  }else{await checkHidden(page,'movementNotices');assert.equal(actions.includes('history'),false)}
  assert.equal(await page.locator('#navStock').getAttribute('aria-current'),'page');
  if(width>800)assert.ok(await page.locator('nav').evaluate(e=>e.getBoundingClientRect().right<document.querySelector('#stockPanel').getBoundingClientRect().left));
  else assert.ok(await page.locator('nav').evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('#stockPanel').getBoundingClientRect().top));
  await page.screenshot({path:out+'/'+role+'-'+width+'-claro.png',fullPage:true});
  await page.locator('#themeToggle').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await checkWidth(page);
  await page.screenshot({path:out+'/'+role+'-'+width+'-escuro.png',fullPage:true});
  await page.locator('#search').fill('acai');
  assert.equal(await page.locator('#catalog .item').count(),2); // category also matches
  await page.locator('#search').fill('');
  await page.locator('#filter').selectOption('faltando');
  assert.equal(await page.locator('#catalog .item').count(),1);
  await page.locator('#filter').selectOption('todos');
  await checkVisible(page,'stockAlert');assert.match(await page.locator('#stockAlertText').innerText(),/2 produto/);
  await page.locator('#stockAlertFilter').click();
  assert.equal(await page.locator('#catalog .item').count(),2);
  await page.locator('#filter').selectOption('todos');
  if(role==='admin'&&operations==='enabled'){
   await checkHidden(page,'navBackup');await checkHidden(page,'navUsers');await openActions(page);await checkVisible(page,'navBackup');await checkVisible(page,'navUsers');
   await page.locator('#navFinance').click();await checkVisible(page,'financeBody');await checkWidth(page);
   assert.match(await page.locator('#financeInventory').innerText(),/734,00/);
   assert.match(await page.locator('#financeMetrics').innerText(),/200,00/);
   assert.match(await page.locator('#financeMetrics').innerText(),/130,00/);
   assert.equal(await page.locator('#financeCompare tbody tr').count(),4);
   await page.screenshot({path:out+'/dashboard-'+width+'-escuro.png',fullPage:true});
   await page.locator('#themeToggle').click();await checkWidth(page);
   await page.screenshot({path:out+'/dashboard-'+width+'-claro.png',fullPage:true});
   await page.locator('#themeToggle').click();
   await page.locator('#financeMonth').fill('2026-01');await checkHidden(page,'financeBody');
   await page.locator('#financeReload').click();await checkVisible(page,'financeBody');
   assert.match(await page.locator('#financeCompare').innerText(),/2025-12/);
   await page.locator('#financeMonth').fill('2026-09');await page.locator('#financeReload').click();await checkVisible(page,'financeBody');
   await page.locator('#financePeriod').selectOption('3');await page.locator('#financeAnalyze').click();await checkVisible(page,'financeAnalysis');await checkWidth(page);
   assert.equal(await page.locator('#financeTrend .finance-trend-item').count(),3);
   await page.locator('#financeTrend button').first().click();assert.match(await page.locator('#financeTrendDetail').innerText(),/07\/2026/);
   await page.locator('#financeTrendMetric').selectOption('reimbursementsReceived');assert.match(await page.locator('#financeTrend').innerText(),/Reembolsos recebidos/);
   assert.equal(await page.locator('#financeRanking .finance-rank-item').count(),2);
   assert.match(await page.locator('#financeRanking').innerText(),/Chocolate/);
   await page.locator('#financeRankMetric').selectOption('movements');assert.match(await page.locator('#financeRanking').innerText(),/1 saída/);
   await page.locator('#financeRankCategory').selectOption('COBERTURA');assert.equal(await page.locator('#financeRanking .finance-rank-item').count(),1);
   await page.locator('#financePeriod').selectOption('12');await checkHidden(page,'financeAnalysis');
   await page.locator('#financeAnalyze').click();await checkVisible(page,'financeAnalysis');assert.equal(await page.locator('#financeTrend .finance-trend-item').count(),12);await checkWidth(page);

   await page.locator('#financeShopping').click();
   await checkVisible(page,'shoppingBody');await checkWidth(page);
   assert.equal(await page.locator('#shoppingRows .shopping-card').count(),3);
   assert.match(await page.locator('#shoppingSummary').innerText(),/960,00/);
   assert.match(await page.locator('#shoppingSummary').innerText(),/1 sem preço/);
   assert.match(await page.locator('#shoppingText').inputValue(),/Açaí: 10 un/);
   assert.match(await page.locator('#shoppingText').inputValue(),/Chocolate: 8 un/);
   assert.doesNotMatch(await page.locator('#shoppingText').inputValue(),/Morango|R\$/);
   await page.screenshot({path:out+'/compras-'+width+'-escuro.png',fullPage:true});
   await page.locator('#themeToggle').click();await checkWidth(page);
   await page.screenshot({path:out+'/compras-'+width+'-claro.png',fullPage:true});
   await page.locator('#themeToggle').click();
   await page.locator('#shoppingNone').click();
   assert.equal(await page.locator('#shoppingCopy').isDisabled(),true);
   await page.locator('#shoppingAll').click();
   await page.locator('#shoppingFilter').selectOption('faltando');
   assert.equal(await page.locator('#shoppingRows .shopping-card').count(),1);
   const amount=page.locator('#shoppingRows input[type=number]').first();
   await amount.fill('9');await amount.press('Tab');
   assert.match(await page.locator('#shoppingText').inputValue(),/Chocolate: 9 un/);const manual=page.locator('#shoppingRows input[type=number]').nth(1);await manual.fill('10');await manual.press('Tab');assert.match(await page.locator('#shoppingRows').innerText(),/Preço manual/);assert.doesNotMatch(await page.locator('#shoppingSummary').innerText(),/sem preço/);
   await page.locator('#shoppingReload').click();await checkVisible(page,'shoppingBody');
   assert.match(await page.locator('#shoppingText').inputValue(),/Chocolate: 8 un/);
   assert.equal(actions.includes('shopping'),false);
   await page.locator('#navStock').click();
   await page.locator('#newProduct').click();await checkVisible(page,'editor');await checkWidth(page);
   await page.locator('#closeEditor').click();
   await page.locator('#openEntry').click();await checkVisible(page,'entryPanel');await checkWidth(page);
   assert.equal(await page.locator('#entryProduct').inputValue(),'');
   assert.equal(await page.locator('#saveEntry').isDisabled(),true);
   await page.locator('#closeEntry').click();
   const card=page.locator('#catalog .item').filter({has:page.getByText('Açaí',{exact:true})});
   await card.getByRole('button',{name:'Registrar entrada',exact:true}).click();
   await checkVisible(page,'entryPanel');assert.equal(await page.locator('#entryProduct').inputValue(),'p1');
   assert.match(await page.locator('#entryContext').innerText(),/Açaí.*Saldo atual: 2 un/);
   assert.equal(await page.locator('#saveEntry').isDisabled(),true);
   await checkVisible(page,'entrySuggestQty');assert.match(await page.locator('#entrySuggestQty').innerText(),/10 un/);
   await checkVisible(page,'entrySuggestPrice');assert.match(await page.locator('#entrySuggestPrice').innerText(),/12,00.*01\/09\/2026/);
   assert.equal(await page.locator('#entryQty').inputValue(),'');assert.equal(await page.locator('#entryPrice').inputValue(),'');
   await page.locator('#entrySuggestQty').click();assert.equal(await page.locator('#entryQty').inputValue(),'10');
   await page.locator('#entrySuggestPrice').click();assert.equal(await page.locator('#entryPrice').inputValue(),'12');
   assert.match(await page.locator('#entryPreview').innerText(),/120,00.*Novo saldo estimado: 12 un/);
   assert.equal(actions.includes('manualEntry'),false);
   await page.locator('#entryQty').fill('3');await page.locator('#entryPrice').fill('12');
   assert.match(await page.locator('#entryPreview').innerText(),/36,00.*Novo saldo estimado: 5 un/);
   assert.equal(await page.locator('#saveEntry').isDisabled(),false);
   await page.locator('#entryQty').fill('0');assert.equal(await page.locator('#saveEntry').isDisabled(),true);
   await page.locator('#entryQty').fill('0.125');await page.locator('#entryPrice').fill('0.12');
   assert.match(await page.locator('#entryPreview').innerText(),/0,02.*Novo saldo estimado: 2,125 un/);
   await page.locator('#entryQty').fill('3');await page.locator('#entryPrice').fill('12');
   await page.locator('#search').fill('acai');
   assert.equal(await page.locator('#entryProduct').inputValue(),'p1');
   assert.equal(await page.locator('#entryQty').inputValue(),'3');assert.equal(await page.locator('#entryPrice').inputValue(),'12');
   await page.locator('#entryProduct').selectOption('p2');
   assert.equal(await page.locator('#entryQty').inputValue(),'');assert.equal(await page.locator('#entryPrice').inputValue(),'');
   assert.match(await page.locator('#entryContext').innerText(),/Guaraná/);await checkHidden(page,'entrySuggestPrice');assert.match(await page.locator('#entrySuggestQty').innerText(),/30 un/);assert.equal(await page.locator('#entryPreview').innerText(),'');assert.equal(await page.locator('#saveEntry').isDisabled(),true);
   await page.locator('#closeEntry').click();await page.locator('#search').fill('');
   assert.equal(actions.includes('manualEntry'),false,'abrir formulário não grava estoque');
   assert.equal(await page.locator('#catalog .item').getByRole('button',{name:'Registrar entrada',exact:true}).count(),3);
   await checkVisible(page,'purchaseImport');
   await page.locator('#purchaseXml').setInputFiles({name:'nota.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nmock')});
   await checkVisible(page,'purchasePdfReview');assert.match(await page.locator('#purchasePdfStatus').innerText(),/2 possível/);
   const pdfCases=await page.evaluate(()=>{const C=globalThis.EstoquePurchasePdf,products=[{id:'a',name:'Açaí',unit:'un',active:true}];return [
 C.candidates(['Açaí 3 UN 12,00 36,00'],products)[0].proposal,
 C.candidates(['Açaí 3 UN 12,00 35,00'],products)[0].proposal,
 C.candidates(['Açaí 3 CX 12,00 36,00'],products)[0].proposal,
 C.candidates(['Açaí 3 UN 12,00 36,00','Açaí 1 UN 12,00 12,00'],products)[0].proposal,
 C.candidates(['Açaí 0,125 UN 0,12 0,02'],products)[0].proposal
 ];});
   assert.deepEqual(pdfCases,[{quantity:3000,unitCents:1200,total:3600},null,null,null,{quantity:125,unitCents:12,total:2}]);

   assert.equal(await page.locator('#purchasePdfMatches').getByRole('button',{name:'Conferir e adicionar produto'}).count(),2);assert.equal(await page.locator('#purchasePdfMatches').getByRole('button',{name:'Usar valores sugeridos'}).count(),2);
   await page.locator('#purchasePdfMatches .note').filter({hasText:'Açaí'}).getByRole('button',{name:'Conferir e adicionar produto'}).click();
   await checkVisible(page,'entryPanel');assert.equal(await page.locator('#entryProduct').inputValue(),'p1');assert.equal(await page.locator('#entryQty').inputValue(),'');assert.equal(await page.locator('#entryPrice').inputValue(),'');
   await page.locator('#closeEntry').click();
   await page.locator('#purchasePdfMatches .note').filter({hasText:'Açaí'}).getByRole('button',{name:'Usar valores sugeridos'}).click();
   assert.equal(await page.locator('#entryQty').inputValue(),'3');assert.equal(await page.locator('#entryPrice').inputValue(),'12');assert.match(await page.locator('#entryPreview').innerText(),/36,00/);
   await page.locator('#closeEntry').click();await page.locator('#purchasePdfClose').click();await checkHidden(page,'purchasePdfReview');assert.equal(actions.includes('shopping'),false);
   await page.locator('#purchaseXml').setInputFiles({name:'cupom-renomeado.txt',mimeType:'image/png',buffer:Buffer.from([137,80,78,71,13,10,26,10,0,0])});
   await checkVisible(page,'purchasePdfReview');assert.match(await page.locator('#purchaseDocumentTitle').innerText(),/fotografada/);
   assert.match(await page.locator('#purchasePdfStatus').innerText(),/1 possível/);
   await page.locator('#purchasePdfMatches').getByRole('button',{name:'Usar valores sugeridos'}).click();
   assert.equal(await page.locator('#entryProduct').inputValue(),'p1');assert.equal(await page.locator('#entryQty').inputValue(),'3');assert.equal(await page.locator('#entryPrice').inputValue(),'12');
   await page.locator('#closeEntry').click();await page.locator('#purchasePdfClose').click();await checkHidden(page,'purchasePdfReview');
   assert.equal(actions.includes('shopping'),false);
   const types=await page.evaluate(()=>[globalThis.EstoquePurchasePdf.imageType(new Uint8Array([255,216,255])),globalThis.EstoquePurchasePdf.imageType(new Uint8Array([137,80,78,71,13,10,26,10])),globalThis.EstoquePurchasePdf.imageType(new Uint8Array([1,2,3]))]);
   assert.deepEqual(types,['image/jpeg','image/png','']);
   const line=(i,name,unit,q,price,total,extra='',barcode='SEM GTIN')=>'<det nItem="'+i+'"><prod><xProd>'+name+'</xProd><cEAN>'+barcode+'</cEAN><uCom>'+unit+'</uCom><qCom>'+q+'</qCom><vUnCom>'+price+'</vUnCom><vProd>'+total+'</vProd>'+extra+'</prod></det>';
   const aliasXml='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe22222222222222222222222222222222222222222222">'+line(1,'POLPA TRADICIONAL','UN','3','12','36.00')+'</infNFe></NFe></nfeProc>';
   const loadAlias=async content=>{await page.locator('#purchaseXml').setInputFiles({name:'associacao.xml',mimeType:'application/xml',buffer:Buffer.from(content)});await checkVisible(page,'purchaseImportReview')};
   await loadAlias(aliasXml);assert.equal(await page.locator('#purchaseImportRows input:checked').count(),0);
   await page.locator('#purchaseImportRows select').selectOption('p1');
   page.once('dialog',d=>d.accept());await page.locator('#purchaseImportRows').getByRole('button',{name:'Memorizar associação'}).click();
   assert.match(await page.locator('#purchaseImportRows').innerText(),/Associação aprendida/);
   assert.equal(await page.locator('#purchaseImportRows input:checked').count(),1);
   await page.locator('#purchaseImportCancel').click();
   await loadAlias(aliasXml.replace('NFe22222222222222222222222222222222222222222222','NFe22222222222222222222333333333333333333333333'));
   assert.match(await page.locator('#purchaseImportRows').innerText(),/Associação aprendida/);
   assert.equal(await page.locator('#purchaseImportRows input:checked').count(),1);
   await page.locator('#purchaseImportCancel').click();
   await loadAlias(aliasXml.replace('NFe22222222222222222222222222222222222222222222','NFe33333333333333333333333333333333333333333333'));
   assert.equal(await page.locator('#purchaseImportRows input:checked').count(),0);
   await page.locator('#purchaseImportCancel').click();
   await loadAlias(aliasXml);page.once('dialog',d=>d.accept());await page.locator('#purchaseImportRows').getByRole('button',{name:'Remover associação'}).click();
   assert.equal(await page.locator('#purchaseImportRows input:checked').count(),0);
   await page.locator('#purchaseImportCancel').click();assert.equal(actions.includes('shopping'),false);
   aliasSupport=true;await loadAlias(aliasXml);
   assert.match(await page.locator('#purchaseAliasScope').innerText(),/Associações compartilhadas/);
   await page.locator('#purchaseImportRows select').selectOption('p1');
   page.once('dialog',d=>d.accept());await page.locator('#purchaseImportRows').getByRole('button',{name:'Memorizar associação'}).click();
   await page.locator('#purchaseImportRows').filter({hasText:'Associação aprendida'}).waitFor();
   assert.equal(Object.keys(sharedAliases).length,1);
   await page.locator('#purchaseImportCancel').click();
   await loadAlias(aliasXml);assert.equal(await page.locator('#purchaseImportRows input:checked').count(),1);
   page.once('dialog',d=>d.accept());await page.locator('#purchaseImportRows').getByRole('button',{name:'Remover associação'}).click();
   await page.locator('#purchaseImportRows').filter({hasText:'Produto não localizado'}).waitFor();assert.equal(Object.keys(sharedAliases).length,0);
   await page.locator('#purchaseImportCancel').click();assert.equal(actions.includes('shopping'),false);
   const xml='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe11111111111111111111111111111111111111111111">'+line(1,'Açaí','UN','3.0000','12.0000000000','36.00')+line(2,'Guaraná','CX','2','28','56.00')+line(3,'Chocolate','UN','1','20','20.00','<vDesc>2.00</vDesc>')+line(4,'Produto desconhecido','UN','1','2','2.00')+'</infNFe></NFe></nfeProc>';
   await page.locator('#purchaseXml').setInputFiles({name:'nota-ficticia.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
   await checkVisible(page,'purchaseImportReview');
   assert.match(await page.locator('#purchaseImportSummary').innerText(),/4 item.*1 disponível/);assert.match(await page.locator('#purchaseProtection').innerText(),/Proteção compartilhada pelo servidor/);
   assert.equal(await page.locator('#purchaseImportRows input:checked').count(),1);
   assert.match(await page.locator('#purchaseImportRows').innerText(),/Unidade da nota diferente/);
   assert.match(await page.locator('#purchaseImportRows').innerText(),/conferência manual/);
   assert.match(await page.locator('#purchaseImportRows').innerText(),/Produto não localizado/);
   assert.equal(actions.includes('shopping'),false);
   await page.locator('#purchaseImportAdd').click();await checkVisible(page,'purchasePanel');await checkHidden(page,'purchaseImportReview');
   assert.match(await page.locator('#purchaseSummary').innerText(),/1 produto.*36,00/);assert.equal(actions.includes('shopping'),false);
   page.once('dialog',d=>d.accept());await page.locator('#purchaseClear').click();await page.locator('#purchasePanel').waitFor({state:'hidden'});
   await page.locator('#purchaseXml').setInputFiles({name:'invalida.xml',mimeType:'application/xml',buffer:Buffer.from('<!DOCTYPE NFe [<!ENTITY x SYSTEM "file:///invalid">]><NFe/>')});
   await page.locator('#status').filter({hasText:'XML muito grande ou não permitido'}).waitFor();await checkHidden(page,'purchaseImportReview');
   await checkWidth(page);
   await page.locator('#purchaseXml').setInputFiles({name:'renomeada.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
   await checkVisible(page,'purchaseImportReview');assert.equal(await page.locator('#purchaseImportRows input:checked').count(),1);
   await page.locator('#purchaseImportAdd').click();await checkVisible(page,'purchasePanel');
   await page.locator('#purchaseXml').setInputFiles({name:'repetida.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
   await checkVisible(page,'purchaseImportReview');assert.match(await page.locator('#purchaseImportRows').innerText(),/Item da nota já está no carrinho/);
   await page.locator('#purchaseImportCancel').click();
   await page.locator('#openEntry').click();await page.locator('#entryProduct').selectOption('p1');
   await page.locator('#entryQty').fill('3');await page.locator('#entryPrice').fill('12');
   await page.locator('#addPurchase').click();await checkVisible(page,'purchasePanel');await checkHidden(page,'entryPanel');
   assert.match(await page.locator('#purchaseSummary').innerText(),/1 produto.*36,00/);
   await page.locator('#openEntry').click();await page.locator('#entryProduct').selectOption('p2');
   await page.locator('#entryQty').fill('2');await page.locator('#entryPrice').fill('28');
   assert.equal(await page.locator('#saveEntry').isDisabled(),true);
   await page.locator('#addPurchase').click();assert.match(await page.locator('#purchaseSummary').innerText(),/2 produto.*92,00/);
   await page.locator('#purchaseRows').getByRole('button',{name:'Editar compra'}).first().click();
   assert.equal(await page.locator('#entryProduct').inputValue(),'p1');
   assert.equal(await page.locator('#entryQty').inputValue(),'3');
   await page.locator('#entryQty').fill('4');await page.locator('#addPurchase').click();
   assert.match(await page.locator('#purchaseSummary').innerText(),/2 produto.*104,00/);
   assert.equal(actions.includes('shopping'),false,'montar a compra não grava estoque');
   await checkWidth(page);
   page.once('dialog',d=>d.dismiss());await page.locator('#purchaseConfirm').click();
   assert.equal(actions.includes('shopping'),false,'cancelar confirmação não grava');
   assert.match(await page.locator('#purchaseSummary').innerText(),/104,00/);
   page.once('dialog',d=>d.accept());await page.locator('#purchaseConfirm').click();
   await page.locator('#status').filter({hasText:'Operação confirmada pelo servidor.'}).waitFor();
   await page.locator('#purchasePanel').waitFor({state:'hidden'});assert.equal(actions.filter(a=>a==='shopping').length,1);
   await page.locator('#purchaseXml').setInputFiles({name:'nota-ja-registrada.xml',mimeType:'application/xml',buffer:Buffer.from(xml.replace('<NFe>','<NFe>\n'))});
   await checkVisible(page,'purchaseImportReview');
   assert.match(await page.locator('#purchaseImportRows').innerText(),/Item já registrado neste navegador/);
   assert.equal(await page.locator('#purchaseImportAdd').isDisabled(),true);
   assert.equal(actions.filter(a=>a==='shopping').length,1);
   await page.locator('#purchaseImportCancel').click();

   await openActions(page);await page.locator('#navBackup').click();await checkVisible(page,'backupPanel');await checkWidth(page);
   await page.locator('#retentionPreview').click();await checkVisible(page,'retentionResult');assert.match(await page.locator('#retentionStatus').innerText(),/Nenhum arquivo excluído/);assert.match(await page.locator('#retentionResult').innerText(),/Candidatas à revisão\s*3/);await checkWidth(page);
   assert.equal(await page.locator('#navBackup').getAttribute('aria-current'),'page');
  }else{
   await openActions(page);await checkHidden(page,'navBackup');await checkHidden(page,'navUsers');await checkHidden(page,'navExport');await checkVisible(page,'navPreferences');await checkHidden(page,'exportBody');await checkHidden(page,'navFinance');await checkHidden(page,'navShopping');await checkHidden(page,'stockAlertShopping');await checkHidden(page,'shoppingBody');await checkHidden(page,'financeBody');assert.equal(actions.includes('reports'),false);await checkHidden(page,'newProduct');await checkHidden(page,'openEntry');await checkHidden(page,'purchasePanel');await checkHidden(page,'purchaseImport');await checkHidden(page,'purchaseImportReview');await checkHidden(page,'purchasePdfReview');assert.equal(await page.locator('#catalog .item').getByRole('button',{name:'Registrar entrada',exact:true}).count(),0);
   assert.equal(await page.locator('#catalog .item').getByText('Valor:',{exact:false}).count(),0);
   if(operations!=='enabled')assert.equal(await page.getByRole('button',{name:'Adicionar retirada'}).count(),0);
  }
  await page.locator('#navHistory').click();await checkVisible(page,'historyPanel');await checkWidth(page);
  if(role!=='admin'){await checkHidden(page,'history');await checkHidden(page,'reports');await checkVisible(page,'reimbursements');await checkHidden(page,'historyBody');assert.equal(actions.includes('history'),false)}
  else {
   await page.locator('#month').fill('2026-09');await page.locator('#history').click();
   await checkVisible(page,'historyBody');await checkWidth(page);
   assert.equal(await page.locator('#historyRows tr').count(),25);
   assert.match(await page.locator('#historySummary').innerText(),/30 de 30/);
   await page.screenshot({path:out+'/historico-'+width+'-escuro.png',fullPage:true});
   await page.locator('#themeToggle').click();await checkWidth(page);
   await page.screenshot({path:out+'/historico-'+width+'-claro.png',fullPage:true});
   await page.locator('#themeToggle').click();
   await page.locator('#historyNext').click();assert.equal(await page.locator('#historyRows tr').count(),5);
   await page.locator('#historySearch').fill('acai');assert.match(await page.locator('#historySummary').innerText(),/28 de 30/);
   await page.locator('#historyClear').click();
   await page.locator('#historyActor').selectOption('operador');await page.locator('#historyType').selectOption('SAIDA');
   assert.equal(await page.locator('#historyRows tr').count(),2);
   await page.locator('#historyFrom').fill('2026-09-03');assert.equal(await page.locator('#historyRows tr').count(),1);
   assert.match(await page.locator('#historyRows').innerText(),/legacy-id/);
   await openActions(page);await page.locator('#navExport').click();
   await checkVisible(page,'exportPanel');
   await page.locator('#exportKind').selectOption('filtered');assert.equal(await page.locator('#exportMonth').inputValue(),'2026-09');assert.equal(await page.locator('#exportMonth').isDisabled(),true);await page.locator('#exportPrepare').click();await checkVisible(page,'exportBody');
   assert.equal(await page.locator('#exportPreview tbody tr').count(),1);assert.match(await page.locator('#exportPreview').innerText(),/legacy-id/);assert.match(await page.locator('#exportPreview').innerText(),/03\/09\/2026/);assert.match(await page.locator('#exportPreview').innerText(),/R\$.*5,00/);assert.match(await page.locator('#exportPreview').innerText(),/CONTROLE DE ESTOQUE/);
   await page.locator('#exportKind').selectOption('stock');await checkHidden(page,'exportBody');
   await page.locator('#exportPrepare').click();await checkVisible(page,'exportBody');
   assert.equal(await page.locator('#exportPreview tbody tr').count(),4);
   const filePromise=page.waitForEvent('download');await page.locator('#exportXlsx').click();const file=await filePromise;assert.match(file.suggestedFilename(),/\.xlsx$/);
   const stream=await file.createReadStream();let chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.equal(Buffer.concat(chunks).readUInt32LE(0),0x04034b50);
   await page.evaluate(()=>{window.print=()=>{globalThis.printRows=document.querySelectorAll('#exportPrint tbody tr').length;globalThis.printTitle=document.querySelector('#exportPrint h1').textContent;globalThis.printSnapshot=document.querySelector('#exportPrint').cloneNode(true)}});
   await page.locator('#exportPdf').click();assert.equal(await page.evaluate(()=>globalThis.printRows),4);assert.equal(await page.evaluate(()=>globalThis.printTitle),'Estoque atual');await checkHidden(page,'exportPrint');
   await page.evaluate(()=>{document.getElementById('exportPrint').replaceWith(globalThis.printSnapshot);delete globalThis.printSnapshot});
   const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
   await page.evaluate(()=>{const n=document.getElementById('exportPrint');n.replaceChildren();n.hidden=true});
   await page.locator('#exportKind').selectOption('critical');await page.locator('#exportPrepare').click();await checkVisible(page,'exportBody');assert.equal(await page.locator('#exportPreview tbody tr').count(),2);
   await page.screenshot({path:out+'/exportacao-'+width+'-escuro.png',fullPage:true});
   await page.locator('#navHistory').click();await checkHidden(page,'exportBody');
   await page.locator('#month').fill('2026-10');await checkHidden(page,'historyBody');
   await page.locator('#history').click();await checkVisible(page,'historyBody');assert.match(await page.locator('#historySummary').innerText(),/0 de 0/);
   await page.locator('#reports').click();await checkHidden(page,'historyBody');await page.locator('#query').filter({hasText:'Competência: 2026-10'}).waitFor({state:'visible'});assert.match(await page.locator('#query').innerText(),/Competência: 2026-10/);
   await page.locator('#reimbursements').click();await page.locator('#query').filter({hasText:'Sem reembolsos.'}).waitFor({state:'visible'});assert.match(await page.locator('#query').innerText(),/Sem reembolsos/);
  }
  await page.locator('#logout').click();await checkHidden(page,'workspace');await checkHidden(page,'movementNotices');await checkHidden(page,'exportBody');assert.equal(await page.locator('#exportPreview').innerText(),'');assert.equal(await page.locator('#noticeSummary').innerText(),'');assert.equal(await page.locator('#noticeAuto').isChecked(),false);assert.equal(await page.locator('#financeMetrics').innerText(),'');assert.equal(await page.locator('#financeTrend').innerText(),'');await checkHidden(page,'financeAnalysis');assert.equal(await page.locator('#shoppingText').inputValue(),'');assert.equal(await page.locator('#historyRows tr').count(),0);
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  // Save and reload per-account UI choices, then switch account in the same browser.
  await page.getByRole('button',{name:'Entrar teste'}).click();
  await page.locator('#catalog .item').first().waitFor();
  await openActions(page);await page.locator('#navPreferences').click();await checkVisible(page,'preferencesPanel');
  if(role==='admin'){
   await checkVisible(page,'pushPanel');
   assert.equal(actions.includes('pushConfig'),false);
   await page.locator('#pushLoad').click();await page.locator('#pushStatus').filter({hasText:'desabilitado'}).waitFor();await checkHidden(page,'pushRegistration');
   pushEnabled=true;
   await page.evaluate(()=>{
    let sub=null;globalThis.testPushPrompts=0;
    Object.defineProperty(window,'PushManager',{value:class {},configurable:true});
    Object.defineProperty(window,'Notification',{value:{permission:'default',requestPermission:async()=>{globalThis.testPushPrompts++;return 'granted'}},configurable:true});
    const manager={getSubscription:async()=>sub,subscribe:async options=>{sub={endpoint:'https://fcm.googleapis.com/fcm/send/fictional-browser',options,unsubscribe:async()=>{sub=null;return true}};return sub}};
    Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>({active:true,pushManager:manager}),configurable:true});
   });
   await page.locator('#pushLoad').click();await checkVisible(page,'pushRegistration');await page.locator('#pushStatus').filter({hasText:'envio de notificações ainda desativado'}).waitFor();
   assert.equal(await page.evaluate(()=>globalThis.testPushPrompts),0);
   await page.locator('#pushLabel').fill('Celular fictício');await page.locator('#pushEnable').click();await page.locator('#pushStatus').filter({hasText:'Dispositivo cadastrado; envio ainda desativado'}).waitFor();
   assert.equal(await page.evaluate(()=>globalThis.testPushPrompts),1);assert.equal(pushDevices.length,1);assert.match(await page.locator('#pushDevices').innerText(),/Celular fictício.*Este dispositivo/);
   await page.locator('#pushDevices button').click();await page.locator('#pushStatus').filter({hasText:'Dispositivo revogado'}).waitFor();assert.equal(pushDevices.length,0);
   await page.locator('#pushEnable').click();await page.locator('#pushStatus').filter({hasText:'Dispositivo cadastrado'}).waitFor();assert.equal(pushDevices.length,1);
  }else await checkHidden(page,'pushPanel');
  await page.locator('#prefTheme').selectOption('light');await page.locator('#prefDensity').selectOption('compact');
  if(role==='admin'){await page.locator('#prefStart').selectOption('shopping');await page.locator('#prefHistory').selectOption('old');await page.locator('#prefShopping').selectOption('faltando')}
  else{await checkHidden(page,'prefShoppingLabel');await checkHidden(page,'prefMonitorLabel');assert.equal(await page.locator('#prefStart option[value=finance]').evaluate(option=>option.disabled),true)}
  await page.locator('#prefSave').click();assert.match(await page.locator('#prefStatus').innerText(),/salvas neste dispositivo/);
  assert.equal(await page.locator('html').getAttribute('data-density'),'compact');assert.equal(await page.locator('html').getAttribute('data-theme'),'light');await checkWidth(page);
  await page.locator('#logout').click();await checkHidden(page,'workspace');assert.equal(await page.locator('html').getAttribute('data-density'),'normal');
  await page.locator('#google').waitFor({state:'visible'});assert.equal(pushDevices.length,0);
  await page.reload();await page.getByRole('button',{name:'Entrar teste'}).click();
  if(role==='admin'){await checkVisible(page,'shoppingBody');assert.equal(await page.locator('#shoppingFilter').inputValue(),'faltando')}
  else await page.locator('#catalog .item').first().waitFor();
  assert.equal(await page.locator('html').getAttribute('data-density'),'compact');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.locator('#logout').click();subject='second-fictional-account';
  await page.getByRole('button',{name:'Entrar teste'}).click();await page.locator('#catalog .item').first().waitFor();
  assert.equal(await page.locator('html').getAttribute('data-density'),'normal');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await openActions(page);await page.locator('#navPreferences').click();await checkVisible(page,'preferencesPanel');assert.equal(await page.locator('#prefStart').inputValue(),'stock');
  await page.locator('#prefReset').click();assert.match(await page.locator('#prefStatus').innerText(),/restauradas/);
  await page.locator('#logout').click();
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  assert.ok(actions.includes('identity')&&actions.includes('stock'));
 }finally{await context.close()}
}
try{
 await scenario({width:1440,height:900,role:'admin',operations:'enabled',photosOnly:true});
 await scenario({width:390,height:844,role:'admin',operations:'enabled',photosOnly:true});
 await scenario({width:1440,height:900,role:'admin',operations:'enabled'});
 await scenario({width:390,height:844,role:'admin',operations:'enabled'});
 await scenario({width:390,height:844,role:'usuario',operations:'enabled'});
 await scenario({width:320,height:720,role:'usuario',operations:'read-only'});
 console.log('Navegador: desktop, celular, tema, pesquisa, formulários, permissões e logout aprovados. Sem acessos reais.');
}finally{await browser.close();await new Promise(r=>server.close(r))}
