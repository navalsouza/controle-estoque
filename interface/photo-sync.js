/* Protocolo de versões imutáveis. Adaptadores de armazenamento e SHA-256 injetados. */
(function(root){'use strict';
const marker='estoque-homologacao-fotos-snapshot-v1',check=(v,m)=>{if(!v)throw Error(m)};
const id=v=>{check(typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v),'Identificador inválido.');return v};
const digest=v=>{check(typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),'Hash inválido.');return v};
function head(entries){
 check(Array.isArray(entries)&&entries.length<=10000,'Histórico inválido.');
 const by=new Map(),children=new Map();
 for(const e of entries){check(e?.marker===marker,'Cópia incompatível.');id(e.id);id(e.parent);digest(e.hash);check(e.id!=='root'&&!by.has(e.id),'Versão duplicada.');by.set(e.id,e);children.set(e.parent,(children.get(e.parent)||0)+1)}
 if(!entries.length)return null;
 check(children.get('root')===1,'Raízes divergentes.');
 for(const e of entries){check(e.parent==='root'||by.has(e.parent),'Histórico incompleto.');check((children.get(e.id)||0)<=1,'Conflito entre versões.')}
 const end=entries.filter(e=>!children.has(e.id));check(end.length===1,'Histórico sem versão única.');
 let node=end[0],visited=new Set();
 while(node){check(!visited.has(node.id),'Ciclo no histórico.');visited.add(node.id);node=node.parent==='root'?null:by.get(node.parent)}
 check(visited.size===entries.length,'Histórico desconectado.');return end[0];
}
function validateTree(value){
 let count=0;function walk(x,d){check(++count<=500000&&d<=40,'Estrutura excede limite.');if(x===null||typeof x==='boolean')return;if(typeof x==='number'){check(Number.isFinite(x),'Número inválido.');return}if(typeof x==='string'){check(x.length<=1000000,'Texto excede limite.');return}check(typeof x==='object','Tipo inválido.');for(const k of Object.keys(x)){check(!['__proto__','prototype','constructor'].includes(k),'Chave proibida.');walk(x[k],d+1)}}walk(value,0);return value;
}
function create({remote,hash,validate,byteLength=t=>new TextEncoder().encode(t).length,maxBytes=5*1024*1024}){
 check(remote&&typeof remote.list==='function'&&typeof remote.create==='function'&&typeof remote.read==='function'&&typeof hash==='function'&&typeof validate==='function','Adaptador incompleto.');
 const raw=s=>{validate(validateTree(s));const t=JSON.stringify(s);check(byteLength(t)<=maxBytes,'Backup excede limite.');return t};
 const current=async()=>head(await remote.list(marker));let busy=false;
 async function exclusive(fn){check(!busy,'Operação em andamento.');busy=true;try{return await fn()}finally{busy=false}}
 async function read(e){const p=await remote.read(e.id);check(p?.marker===marker&&p.parent===e.parent&&p.hash===e.hash,'Metadados divergentes.');const t=raw(p.state);check(await hash(t)===e.hash,'Conteúdo não confere.');return {state:JSON.parse(t),base:{id:e.id,hash:e.hash}}}
 async function send({state,base=null,unchanged,allowInitial=false}){return exclusive(async()=>{
  check(typeof unchanged==='function','Verificação local obrigatória.');
  const t=raw(state),h=digest(await hash(t)),before=await current();
  if(before){check(base&&base.id===before.id&&base.hash===before.hash,'Versão remota mudou. Preserve a cópia local.');await read(before);if(h===before.hash){check(await unchanged(t),'Dados locais mudaram.');return {status:'unchanged',base:{id:before.id,hash:before.hash}}}}
  else check(!base&&allowInitial,'Envio inicial exige autorização explícita e ausência de histórico.');
  check(await unchanged(t),'Dados locais mudaram.');
  const again=await current();check((again?.id||null)===(before?.id||null),'Versão remota mudou durante a conferência.');
  check(await unchanged(t),'Dados locais mudaram.');
  const payload={marker,parent:before?.id||'root',hash:h,state:JSON.parse(t)};
  const made=await remote.create(payload);check(made?.marker===marker&&made.parent===payload.parent&&made.hash===h,'Criação não confirmada.');id(made.id);
  const confirmed=await read(made),latest=await current();check(latest?.id===made.id,'Outra versão apareceu; cópias preservadas.');
  return {status:'saved',base:confirmed.base};
 })}
 async function prepareRestore(){return exclusive(async()=>{const e=await current();check(e,'Nenhuma versão encontrada.');const r=await read(e);check((await current())?.id===e.id,'Versão mudou durante a leitura.');return r})}
 async function canAuto({state,base}){return exclusive(async()=>{const h=await current();if(!h||!base||base.id!==h.id||base.hash!==h.hash)return false;if(await hash(raw(state))!==base.hash)return false;await read(h);return (await current())?.id===h.id})}
 return {send,prepareRestore,canAuto,head:current};
}
root.EstoquePhotoSync={marker,head,create};
})(globalThis);
