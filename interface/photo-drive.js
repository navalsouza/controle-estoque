/* Adaptador Drive v3: somente arquivos do aplicativo, sem substituir ou excluir versões.
 * O chamador fornece autorização OAuth drive.file e conta previamente vinculada.
 * Nenhum token é persistido por este módulo.
 */
(function(root){'use strict';
const api='https://www.googleapis.com/drive/v3',upload='https://www.googleapis.com/upload/drive/v3/files';
const marker='estoque-homologacao-fotos-snapshot-v1',prefix='ESTOQUE-FOTOS-HOMOLOGACAO-';
const check=(v,m)=>{if(!v)throw Error(m)};
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function create({getToken,getAccount,fetcher=(...a)=>fetch(...a),random=()=>crypto.randomUUID(),makeBody=(parts,type)=>new Blob(parts,{type})}){
 check(typeof getToken==='function'&&typeof getAccount==='function','Autorização obrigatória.');
 async function request(url,options={},requireAccount=true){
  const token=getToken(),account=getAccount();
  check(typeof token==='string'&&token.length>0,'Conecte ao Google.');
  if(requireAccount)check(typeof account==='string'&&account.length>0,'Conta não vinculada.');
  const r=await fetcher(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token},cache:'no-store',redirect:'error',credentials:'omit'});
  if(r.status===401)throw Error('Autorização expirada. Reconecte ao Google.');
  if(!r.ok)throw Error('Google Drive: HTTP '+r.status);
  const result=await r.json();
  check(getToken()===token&&(!requireAccount||getAccount()===account),'Sessão Google mudou durante a operação.');
  return result;
 }
 async function identify(){
  const a=await request(api+'/about?fields=user(permissionId,emailAddress)',{},false);
  check(typeof a.user?.permissionId==='string'&&a.user.permissionId&&typeof a.user.emailAddress==='string'&&a.user.emailAddress,'Conta Google não identificada.');
  return {id:a.user.permissionId,email:a.user.emailAddress};
 }
 async function confirmAccount(){
  const expected=getAccount();check(typeof expected==='string'&&expected.length>0,'Conta não vinculada.');
  const a=await identify();check(a.id===expected&&getAccount()===expected,'Conta Google diferente da vinculada.');return a;
 }
 function metadata(f){
  const p=f?.appProperties;
  check(validId(f?.id)&&typeof f.name==='string'&&f.name.startsWith(prefix)&&f.mimeType==='application/json'&&p?.marker===marker&&validId(p.parent)&&validHash(p.hash),'Metadados de backup incompatíveis.');
  check(f.name===prefix+p.nonce+'.json'&&validId(p.nonce),'Nome ou identificador de backup inválido.');
  return {marker,id:f.id,parent:p.parent,hash:p.hash,nonce:p.nonce};
 }
 async function list(m){
  check(m===marker,'Ambiente incompatível.');await confirmAccount();
  const all=[],seen=new Set();let page='';
  do{
   check(!seen.has(page),'Paginação repetida.');seen.add(page);
   const q=new URLSearchParams({q:"trashed = false and appProperties has { key='marker' and value='"+marker+"' }",fields:'nextPageToken,files(id,name,mimeType,appProperties)',pageSize:'1000',spaces:'drive'});
   if(page)q.set('pageToken',page);
   const r=await request(api+'/files?'+q);check(Array.isArray(r.files),'Listagem inválida.');
   all.push(...r.files.map(metadata));check(all.length<=10000&&seen.size<=1000,'Histórico excede limite.');page=r.nextPageToken||'';
  }while(page);
  return all;
 }
 async function read(fileId){
  check(validId(fileId),'ID inválido.');await confirmAccount();
  const f=metadata(await request(api+'/files/'+encodeURIComponent(fileId)+'?fields=id,name,mimeType,appProperties'));
  check(f.id===fileId,'Identificador remoto divergente.');
  const payload=await request(api+'/files/'+encodeURIComponent(fileId)+'?alt=media');
  check(payload?.marker===marker&&payload.parent===f.parent&&payload.hash===f.hash&&payload.nonce===f.nonce,'Conteúdo e metadados não conferem.');
  return payload;
 }
 async function createVersion(p){
  check(p?.marker===marker&&validId(p.parent)&&validHash(p.hash)&&p.state&&typeof p.state==='object','Versão inválida.');
  await confirmAccount();const nonce=random();check(validId(nonce),'Identificador inválido.');
  const boundary='estoque_'+nonce;
  const meta={name:prefix+nonce+'.json',mimeType:'application/json',appProperties:{marker,parent:p.parent,hash:p.hash,nonce}};
  const payload={...p,nonce};
  const type='multipart/related; boundary='+boundary;
  const body=makeBody(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(payload),'\r\n--'+boundary+'--\r\n'],type);
  check(body.size<=6*1024*1024,'Backup grande demais.');
  const f=metadata(await request(upload+'?uploadType=multipart&fields=id,name,mimeType,appProperties',{method:'POST',headers:{'Content-Type':type},body}));
  check(f.nonce===nonce&&f.parent===p.parent&&f.hash===p.hash,'Criação divergente. Preserve as versões.');
  return f;
 }
 return {identify,list,read,create:createVersion};
}
root.EstoquePhotoDrive={create,marker};
})(globalThis);
