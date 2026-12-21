import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
const origin='https://controle-estoque-2u3.pages.dev';
const api='https://controle-estoque-api-producao.cb-souza03.workers.dev/api/stock';
const glob=resolve('dist');
const browser=await chromium.launch();
const stub=`globalThis.google={accounts:{
 id:{
  initialize(o){window.testLogin=o.callback;window.testAutoSelect=o.auto_select},
  renderButton(e,o){const b=document.createElement('button');b.textContent='Acessar teste';b.onclick=()=>window.testLogin({credential:'fictional-id-token',state:o.state,select_by:'btn'});e.append(b)},
  prompt(){window.returnPrompts=(window.returnPrompts||0)+1;if(sessionStorage.getItem('continuar-ficticio')==='sim')queueMicrotask(()=>window.testLogin({credential:'fictional-id-token',select_by:'fedcm_auto'}))},
  cancel(){},disableAutoSelect(){window.testAutoSelectDisabled=true}
 },
 oauth2:{
  hasGrantedAllScopes:()=>true,
  initTokenClient(o){return {requestAccessToken(options){window.oauthRequests=(window.oauthRequests||[]).concat([{hint:o.hint,prompt:options.prompt,scope:o.scope}]);o.callback({access_token:'fictional-drive-token',expires_in:3600})}}}
 }
}};`;
const controller=`
globalThis.EstoqueProductionBackup={create({auth,approveAccount}){
 return {
  connect:(hint)=>auth.connect({hint,approve:approveAccount,identify:async()=>({id:'fictional-permission-id',email:window.testDriveEmail||'owner@example.invalid'})}),
  connected:()=>!!auth.getAccount(),disconnect:()=>auth.disconnect(),
  send:async({initial})=>{
   if(!auth.getToken()||!auth.getAccount())throw Error('Teste: autorização ausente.');
   window.driveSends=(window.driveSends||[]).concat([initial]);
   const status=initial?'saved':'unchanged';
   return {stock:{status},photos:{status}};
  }
 }
}};
`;
let subject='first-test-admin',role='admin';
const unexpected=[];
const cl=await browser.newContext({serviceWorkers:'block'});
const p=await cl.newPage();
p.on('pageerror',e=>unexpected.push(e.message));
p.on('dialog',async d=>{unexpected.push('Diálogo inesperado: '+d.message());await d.dismiss()});
await cl.route('**/*',async r=>{
 const u=new URL(r.request().url());
 if(u.origin===origin){
  const path=resolve(glob,'.'+u.pathname);
  if(!path.startsWith(glob+'/'))return r.abort();
  try{
   const body=await readFile(path);
   const type={'.html':'text/html','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png'}[extname(path)]||'application/octet-stream';
   return r.fulfill({contentType:type+'; charset=utf-8',body:u.pathname.endsWith('/drive-controller.js')?Buffer.concat([body,Buffer.from('\n'+controller)]):body});
  }catch{return r.fulfill({status:404,body:''})}
 }
 if(u.href==='https://accounts.google.com/gsi/client')return r.fulfill({contentType:'text/javascript',body:stub});
 if(u.href===api){
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST,OPTIONS'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
  const action=r.request().postDataJSON()?.action;
  const data={identity:{profile:{subject,username:'Administrador fictício',role,active:true,permissions:{estoque:true}},email:'owner@example.invalid',operations:'enabled'},stock:{products:[],revision:0},photoList:{items:[]}};
  if(!Object.hasOwn(data,action)){unexpected.push(action);return r.fulfill({status:404,headers,json:{}})}
  return r.fulfill({headers,json:data[action]});
 }
 unexpected.push(u.origin);return r.abort();
});
const login=async()=>{
 await p.getByRole('button',{name:'Acessar teste'}).click();
 await p.locator('#workspace').waitFor();
 if(role==='admin'){
  await p.locator('#stockActions summary').click();
  await p.locator('#navBackup').click();
 }
};
const check=async(text)=>p.locator('#driveStatus').filter({hasText:text}).waitFor();
try{
 await p.clock.install({time:new Date('2026-12-20T04:00:00Z')});
 await p.goto(origin+'/production/stock.html');
 const top=p.locator('#authPanel #driveConnect');
 assert.equal(await top.count(),1);
 assert.equal(await top.isDisabled(),true);
 assert.equal(await top.innerText(),'Drive desconectado');
 assert.equal(await top.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(180, 35, 24)');
 await login();
 assert.equal(await top.isEnabled(),true);
 assert.equal(await p.locator('#driveAuto').isChecked(),false);
 assert.equal(await p.evaluate(()=>window.oauthRequests?.length??0),0);
 await p.evaluate(()=>window.testDriveEmail='wrong@example.invalid');
 await p.locator('#driveAuto').check();
 await check('Vinculação não aprovada');
 assert.match(await p.locator('#driveTopStatus').innerText(),/Vinculação não aprovada/);
 assert.equal(await top.getAttribute('data-connection'),'disconnected');
 assert.equal(await p.evaluate(()=>window.driveSends?.length??0),0);
 await p.evaluate(()=>window.testDriveEmail='owner@example.invalid');
 await p.locator('#driveConnect').click();
 await check('Backup conferido');
 assert.equal(await top.innerText(),'Drive conectado');
 assert.equal(await top.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(21, 115, 71)');
 await top.click();
 assert.equal(await p.locator('#backupPanel').isVisible(),true);
 assert.deepEqual(await p.evaluate(()=>window.driveSends),[true]);
 const requests=await p.evaluate(()=>window.oauthRequests);
 assert.deepEqual(requests.at(-1),{hint:'owner@example.invalid',prompt:'',scope:'https://www.googleapis.com/auth/drive.file'});
 assert.match(await p.locator('#driveLast').innerText(),/Brasília/);
 await p.clock.fastForward(301000);
 await check('Nenhuma cópia duplicada');
 assert.deepEqual(await p.evaluate(()=>window.driveSends),[true,false]);
 await p.reload();await login();
 await check('Reconecte o Drive');
 assert.equal(await top.getAttribute('data-connection'),'disconnected');
 assert.equal(await top.innerText(),'Reconectar Drive');
 assert.equal(await p.locator('#driveAuto').isChecked(),true);
 assert.equal(await p.evaluate(()=>window.oauthRequests?.length??0),0);
 assert.match(await p.locator('#driveLast').innerText(),/Brasília/);
 assert.equal(await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('fictional-drive-token'))),false);
 await p.locator('#driveConnect').click();
 await check('Nenhuma cópia duplicada');
 assert.deepEqual(await p.evaluate(()=>window.driveSends),[false]);
 await p.locator('#driveAuto').uncheck();await check('desativado');
 await p.clock.fastForward(301000);
 assert.deepEqual(await p.evaluate(()=>window.driveSends),[false]);
 await p.clock.fastForward(3_600_000);
 await p.waitForFunction(()=>document.getElementById('driveConnect').dataset.connection==='disconnected');
 assert.equal(await top.isEnabled(),true);
 for(const width of [390,320]){
  await p.setViewportSize({width,height:820});
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Indicador gerou rolagem horizontal no celular.');
  assert.ok(await top.isVisible());
 }
 subject='other-test-admin';
 await p.reload();await login();
 assert.equal(await p.locator('#driveAuto').isChecked(),false);
 assert.equal(await p.locator('#driveLast').innerText(),'');
 role='staff';
 await p.reload();await login();
 assert.equal(await p.locator('#navBackup').isVisible(),false);
 assert.equal(await top.isVisible(),false);
 // Only a verified browser tries Google again; Drive stays separate.
 await p.evaluate(()=>sessionStorage.setItem('continuar-ficticio','sim'));
 await p.reload();await p.locator('#workspace').waitFor();
 assert.equal(await p.evaluate(()=>window.returnPrompts),1);
 assert.equal(await p.evaluate(()=>window.oauthRequests?.length??0),0);
 assert.equal(await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('fictional-id-token'))),false);
 subject='wrong-returning-user';
 await p.reload();await p.locator('#status').filter({hasText:'Não foi possível retomar a conta autorizada'}).waitFor();
 assert.equal(await p.locator('#workspace').isVisible(),false);
 assert.equal(await p.evaluate(()=>window.returnPrompts),1);
 await login();
 await p.locator('#logout').click();
 await p.waitForFunction(()=>window.testAutoSelectDisabled===true);
 await p.reload();await p.getByRole('button',{name:'Acessar teste'}).waitFor();
 assert.equal(await p.evaluate(()=>window.returnPrompts??0),0);
 assert.equal(await p.locator('#workspace').isVisible(),false);
 assert.deepEqual(unexpected,[]);
 console.log('Ativação, reconexão, cópia inicial, deduplicação, pausa, conta e permissões conferidas com dados fictícios.');
}finally{await cl.close();await browser.close()}
