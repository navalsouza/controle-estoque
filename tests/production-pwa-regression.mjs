import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
const root=resolve('dist');
const manifest=JSON.parse(readFileSync(resolve(root,'production/manifest.webmanifest'),'utf8'));
assert.equal(manifest.id,'/production/stock');assert.equal(manifest.scope,'/production/');assert.equal(manifest.display,'standalone');
for(const size of [192,512]){
 const i=manifest.icons.find(x=>x.sizes===size+'x'+size);assert.ok(i);
 const png=readFileSync(resolve(root,'.'+i.src));assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
}
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.webmanifest':'application/manifest+json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
let unavailable=false;
const server=createServer((req,res)=>{
 try{
  let p=new URL(req.url,'http://localhost').pathname;
  if(unavailable&&['/production/stock','/production/stock.html'].includes(p)){req.socket.destroy();return;}
  if(p==='/production/stock')p+='.html';
  const file=resolve(root,'.'+decodeURIComponent(p));if(!file.startsWith(root+sep))throw Error('path');
  const body=readFileSync(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
 }catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 await context.route('https://**/*',async route=>{
  if(route.request().url()==='https://accounts.google.com/gsi/client')return route.fulfill({contentType:'application/javascript',body:"globalThis.google={accounts:{id:{initialize(){},renderButton(){}}}};"});
  return route.abort();
 });
 // Exercise the manual fallback deterministically; native OS prompts are not simulated.
 await context.addInitScript(()=>window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();e.stopImmediatePropagation()},true));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+manifest.start_url);
 assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'),'/production/manifest.webmanifest');
 await page.locator('#pwaInstall').waitFor({state:'visible'});
 await page.locator('#pwaInstall').click();await page.locator('#pwaHelp').waitFor({state:'visible'});
 assert.equal(await page.locator('#workspace').isVisible(),false);
 await page.evaluate(()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Service worker não ativado')),10000))]));
 await page.reload();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
 // Simulate an actual origin connection failure, including the worker's own fetch.
 unavailable=true;
 await page.goto(origin+manifest.start_url+'&offline-test=1',{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'Sem conexão'}).waitFor();
 assert.match(await page.locator('body').innerText(),/Nenhum dado privado foi carregado/);
 assert.equal(await page.locator('#workspace').count(),0);
 assert.deepEqual(await page.evaluate(()=>caches.keys()),[]);
 unavailable=false;
 await page.getByRole('link',{name:'Tentar novamente'}).click();
 await page.locator('#pwaInstall').waitFor({state:'visible'});
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('PWA: manifesto, ícones, instalação assistida, service worker, fallback offline sem cache e reconexão aprovados.');
}finally{await browser.close();await new Promise(r=>server.close(r))}
