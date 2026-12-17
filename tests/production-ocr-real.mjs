// Real OCR integration with synthetic data. No production requests or customer documents.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
const origin='https://controle-estoque-2u3.pages.dev';
const files=new Set(['purchase-pdf.js','purchase-ocr-reader.html','purchase-ocr-reader.js']);
const browser=await chromium.launch({headless:true});
const context=await browser.newContext({serviceWorkers:'block'});
const page=await context.newPage(),diagnostics=[],blocked=[];
page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')diagnostics.push(m.text().slice(0,500))});
page.on('pageerror',e=>diagnostics.push(e.message));
page.on('requestfailed',req=>diagnostics.push(req.url()+' '+req.failure()?.errorText));
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(req.method()==='GET'&&u.origin===origin){
  if(u.pathname==='/production/ocr-test-fixture.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><script src="purchase-pdf.js"></script><title>Teste OCR fictício</title>'});
  const name=u.pathname.split('/').pop();
  if(u.pathname==='/production/'+name&&files.has(name))return route.fulfill({contentType:name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',body:readFileSync(new URL('../dist/production/'+name,import.meta.url))});
 }
 const prefixes=['/npm/tesseract.js@6.0.1/dist/','/npm/tesseract.js-core@6.0.0/','/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int/'];
 if(req.method()==='GET'&&u.origin==='https://cdn.jsdelivr.net'&&prefixes.some(p=>u.pathname.startsWith(p)))return route.continue();
 if(u.origin===origin&&u.pathname==='/favicon.ico')return route.fulfill({status:204,body:''});
 blocked.push(req.method()+' '+req.url());return route.abort();
});
try{
 await page.goto(origin+'/production/ocr-test-fixture.html');
 const base64=await page.evaluate(()=>{
  const c=document.createElement('canvas');c.width=1200;c.height=500;
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#111';ctx.font='bold 44px monospace';
  ['CUPOM FICTICIO - TESTE OCR','ACAI 3 UN 12,00 36,00','GUARANA 2 UN 28,00 56,00','TOTAL 92,00'].forEach((line,i)=>ctx.fillText(line,40,85+i*105));
  return c.toDataURL('image/png').split(',')[1];
 });
 mkdirSync('ui-test-artifacts',{recursive:true});writeFileSync('ui-test-artifacts/cupom-ocr-ficticio.png',Buffer.from(base64,'base64'));
 const result=await page.evaluate(async b64=>{
  const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const lines=await globalThis.EstoquePurchasePdf.extractImage(new File([bytes],'cupom-ficticio.png',{type:'image/png'}));
  const matches=globalThis.EstoquePurchasePdf.candidates(lines,[{id:'a',name:'Açaí',unit:'un',active:true},{id:'g',name:'Guaraná',unit:'un',active:true}]);
  return {lines,matches};
 },base64);
 console.log('Texto reconhecido:',JSON.stringify(result.lines));
 assert.ok(result.matches.some(m=>m.productId==='a'),'Açaí não identificado pelo OCR real');
 assert.ok(result.matches.some(m=>m.productId==='g'),'Guaraná não identificado pelo OCR real');
 assert.ok(result.matches.some(m=>m.productId==='a'&&m.proposal?.quantity===3000&&m.proposal?.unitCents===1200&&m.proposal?.total===3600),'Valores de Açaí não reconhecidos');
 assert.ok(result.matches.some(m=>m.productId==='g'&&m.proposal?.quantity===2000&&m.proposal?.unitCents===2800&&m.proposal?.total===5600),'Valores de Guaraná não reconhecidos');
 assert.deepEqual(blocked,[],'Requisições não previstas');
 console.log('OCR real em imagem sintética aprovado, inclusive valores e isolamento.');
}catch(err){console.error('Diagnóstico do navegador:',JSON.stringify(diagnostics));console.error('Requisições bloqueadas:',JSON.stringify(blocked));throw err}
finally{await browser.close()}
