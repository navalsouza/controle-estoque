// Generated from production modules. Do not edit independently.
// Source: migration/legacy.js
/* Preservação de inventário legado; lotes órfãos não são excluídos nem usados.
 * Quantidades normalizadas em milésimos; preços unitários em centavos.
 * Não importa credenciais, não escreve na origem.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},clone=x=>JSON.parse(JSON.stringify(x));
const txt=x=>String(x??'').trim(),blank=x=>x==null||x==='';
const spec={Produtos:['ID','Produto','Unidade','EstoqueMinimo','Ativo','CriadoEm','AtualizadoEm','EstoqueIdeal','Categoria','CodigoBarras'],Lotes:['ID','ProdutoID','QuantidadeInicial','QuantidadeAtual','PrecoUnitario','CriadoEm','Usuario'],Movimentacoes:['ID','DataHora','Tipo','ProdutoID','Produto','Unidade','Quantidade','PrecoUnitario','ValorTotal','Usuario','Detalhe'],Reembolsos:['ID','GrupoID','DataHora','Usuario','ProdutoID','Produto','Unidade','Quantidade','CustoUnitario','ValorTotal','Status','PagoEm','Observacao','MovimentoID']};
const id=x=>{const s=txt(x);check(s.length>0&&s.length<=160,'ID inválido.');return s};
const scaled=(v,f,k)=>{check(typeof v==='number'&&Number.isFinite(v)&&v>=0,'Número inválido: '+k);const n=Math.round(v*f);check(Number.isSafeInteger(n)&&Math.abs(n-v*f)<0.00001,'Precisão inválida: '+k);return n};
const qty=(v,k)=>scaled(v,1000,k),money=(v,k)=>scaled(v,100,k);
function dateSerial(v){check(typeof v==='number'&&Number.isFinite(v)&&v>0&&v<100000,'Data numérica inválida.');return v}
function rows(t,k){
 const a=t[k];check(Array.isArray(a)&&a.every(Array.isArray),'Aba ausente: '+k);const h=a[0]||[];check(spec[k].every((x,i)=>txt(h[i])===x),'Cabeçalho incompatível: '+k);
 const out=a.slice(1).filter(r=>r.some(x=>!blank(x))).map(r=>Object.fromEntries(spec[k].map((x,i)=>[x,r[i]??null])));
 const ids=out.map(r=>id(r.ID));check(new Set(ids).size===ids.length,'IDs duplicados: '+k);return out;
}
function importArchive(t){
 check(t&&typeof t==='object','Exportação inválida.');
 check(Object.keys(t).every(k=>Object.hasOwn(spec,k)),'Exportação deve conter apenas as quatro abas operacionais, sem usuários ou credenciais.');
 const p=rows(t,'Produtos'),l=rows(t,'Lotes'),m=rows(t,'Movimentacoes'),r=rows(t,'Reembolsos');
 const products=p.map(x=>{check(typeof x.Ativo==='boolean','Estado de produto inválido.');return {id:id(x.ID),name:txt(x.Produto),unit:txt(x.Unidade),active:x.Ativo,min:qty(x.EstoqueMinimo,'mínimo'),ideal:qty(x.EstoqueIdeal,'ideal'),category:txt(x.Categoria),barcode:txt(x.CodigoBarras)}});
 check(products.every(x=>x.name&&x.unit),'Produto sem nome ou unidade.');
 const ids=new Set(products.map(x=>x.id)),moves=new Set(m.map(x=>id(x.ID))),warnings=[],lots=[],quarantine=[];
 for(const x of l){const z={id:id(x.ID),productId:id(x.ProdutoID),initial:qty(x.QuantidadeInicial,'quantidade inicial'),remaining:qty(x.QuantidadeAtual,'quantidade atual'),unitCents:money(x.PrecoUnitario,'preço'),createdSerial:dateSerial(x.CriadoEm)};
 check(z.remaining<=z.initial,'Saldo superior à entrada.');
 if(!ids.has(z.productId)){quarantine.push(z);warnings.push({kind:'orphan-lot',id:z.id,positive:z.remaining>0})}else lots.push(z);
 }
 for(const x of m){if(!ids.has(txt(x.ProdutoID)))warnings.push({kind:'historical-product-missing',id:id(x.ID)});}
 for(const x of r){if(!moves.has(txt(x.MovimentoID)))warnings.push({kind:'reimbursement-movement-missing',id:id(x.ID)});}
 const value=a=>Math.round(a.reduce((n,x)=>n+x.remaining*x.unitCents/1000,0));
 return {schema:'estoque-legacy-v1',raw:clone(t),products,lots,quarantine,warnings,counts:{products:p.length,lots:l.length,movements:m.length,reimbursements:r.length},inventoryCents:value(lots),quarantineCents:value(quarantine)};
}
root.EstoqueLegacy={importArchive};
})(globalThis);


// Source: migration/fifo.js
/* Motor FIFO por operações imutáveis. Quantidade em milésimos, custo em centavos.
 * O histórico original é somente leitura; lote em quarentena nunca é consumido.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},clone=x=>JSON.parse(JSON.stringify(x));
const id=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x),'Identificador inválido.');return x};
const positive=x=>{check(Number.isSafeInteger(x)&&x>0,'Quantidade ou valor inválido.');return x};
const nonnegative=x=>{check(Number.isSafeInteger(x)&&x>=0,'Número inválido.');return x};
const date=x=>{check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),'Data inválida.');const d=new Date(x+'T00:00:00Z');check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===x,'Data inválida.');return x};
const serial=d=>Date.parse(d+'T00:00:00Z')/86400000+25569;
const value=(q,p)=>{check(Number.isSafeInteger(q*p),'Custo excede precisão.');return Math.round(q*p/1000)};
const text=(x,n=120)=>{check(typeof x==='string'&&x.trim()&&x.length<=n,'Descrição inválida.');return x.trim()};
function empty(archive,cutover){check(archive?.schema==='estoque-legacy-v1','Arquivo histórico obrigatório.');const rebuilt=root.EstoqueLegacy.importArchive(archive.raw);check(JSON.stringify(rebuilt)===JSON.stringify(archive),'Arquivo histórico não confere.');date(cutover);const limit=serial(cutover);check(!archive.lots.concat(archive.quarantine).some(x=>x.createdSerial>=limit),'Transição sobrepõe lotes históricos.');const last=archive.raw.Movimentacoes.slice(1).filter(r=>r[0]).map(r=>r[1]);check(last.every(x=>typeof x==='number'&&x<limit),'Transição sobrepõe movimentos históricos.');return {schema:1,archive:clone(archive),cutover,events:[]}}
function historicalReimbursements(archive){
 const seen=new Set(),out=[];
 for(const a of archive.raw.Reembolsos.slice(1).filter(r=>r[0])){
  const key=String(a[0]),group=String(a[1]||a[0]),status=String(a[10]||'PENDENTE').toUpperCase();
  check(!seen.has(key)&&['PENDENTE','PAGO'].includes(status),'Reembolso histórico incompatível.');seen.add(key);
  const cost=Math.round(a[9]*100);check(typeof a[9]==='number'&&Number.isSafeInteger(cost)&&cost>=0&&Math.abs(a[9]*100-cost)<0.00001,'Valor histórico inválido.');
  check(typeof a[2]==='number'&&Number.isFinite(a[2]),'Data histórica inválida.');
  const day=v=>{check(typeof v==='number'&&Number.isFinite(v)&&v>0&&v<100000,'Data de reembolso inválida.');return new Date((Math.floor(v)-25569)*86400000).toISOString().slice(0,10)};
  out.push({id:key,groupId:group,movementId:String(a[13]||''),date:day(a[2]),productId:String(a[4]),actor:String(a[3]),cost,status,legacy:true,paidDate:status==='PAGO'?day(a[11]):null,settlementDate:null});
 }
 return out;
}
const imageKeys=new Set(['foto_abacaxi','foto_acai','foto_acucar','foto_amendoim','foto_aveia','foto_banana_caramelada','foto_banana_e_canela','foto_brigadeiro','foto_caramelo','foto_cassis','foto_cereja','foto_chiclete','foto_chocoball','foto_chocolate','foto_chocolate_avela','foto_chocolate_belga','foto_chocolate_branco','foto_chocolate_f_negra','foto_chocolate_suico','foto_chocomenta','foto_colher_colorida','foto_colher_grande','foto_copo_200_ml','foto_copo_250_ml','foto_copo_300_ml','foto_copo_400_ml','foto_copo_500_ml','foto_copo_700_ml','foto_descartaveis','foto_doce_de_leite','foto_fini_banana','foto_fini_beijinho','foto_fini_dentadura','foto_flocos_de_arroz','foto_frutas_vermelhas','foto_granola','foto_granulado_de_chocolate','foto_graviola','foto_guarana','foto_guardanapo','foto_leite','foto_leite_condensado','foto_leite_em_po','foto_limao','foto_luva','foto_maca_verde','foto_maracuja','foto_mel','foto_menta','foto_morango','foto_morango_ao_leite','foto_morango_fruta','foto_morango_silvestre','foto_ovomaltine','foto_pacoca','foto_porto_ice','foto_pote_1_l','foto_sacola_de_lixo','foto_sacola_de_plastico','foto_sucrilhos','foto_tutti_frutti','foto_uva','acai','abacaxi','banana_caramelada','banana_canela','caramelo','cereja','chiclete','choc_avela','choc_belga','choc_branco','choc_suico','chocolate','doce_leite','morango','acucar','leite','condensado','copo','tampa','colher','canudo','guardanapo','guarana','calda','mel','uva','limao','maracuja','graviola','menta','pistache','doces','granulado','po','fruta','limpeza','embalagem','geral']);
function metadata(c,products,productId){
 const name=text(c.name),unit=text(c.unit,30),min=nonnegative(c.min??0),ideal=nonnegative(c.ideal??0);
 check(ideal===0||ideal>=min,'Ideal inferior ao mínimo.');
 const category=String(c.category??'').trim(),barcode=String(c.barcode??'').trim(),imageKey=c.imageKey??'';
 check(category.length<=120&&barcode.length<=80&&!/[\u0000-\u001f\u007f]/.test(name+unit+category+barcode),'Cadastro inválido.');
 check(imageKey===''||imageKeys.has(imageKey),'Imagem padrão inválida.');
 check(!barcode||!products.some(p=>p.id!==productId&&p.barcode===barcode),'Código de barras já utilizado.');
 return {name,unit,min,ideal,category,barcode,imageKey};
}
function replay(s){
 check(s?.schema===1&&Array.isArray(s.events)&&s.events.length<=100000,'Estado inválido.');
 if(Object.hasOwn(s,'invoiceAliases')){
  const aliases=s.invoiceAliases;
  check(aliases&&typeof aliases==='object'&&!Array.isArray(aliases)&&Object.keys(aliases).length<=1000&&Object.entries(aliases).every(([k,v])=>/^[a-f0-9]{64}$/.test(k)&&typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)),'Associações fiscais inválidas.');
 }
 const base=empty(s.archive,s.cutover),products=clone(base.archive.products),lots=clone(base.archive.lots),moves=[],reimbursements=[],legacyReimbursements=historicalReimbursements(base.archive),seen=new Set(),invoiceRefs=new Set();
 const getProduct=k=>{const p=products.find(x=>x.id===k);check(p&&p.active,'Produto inexistente ou inativo.');return p};
 let previous=s.cutover;
 for(const c of s.events){
  id(c.id);check(!seen.has(c.id),'Operação duplicada.');seen.add(c.id);date(c.date);check(c.date>=previous,'Operação anterior à última data registrada.');previous=c.date;
  if(c.type==='product'){
   id(c.productId);check(!products.some(x=>x.id===c.productId),'Produto já cadastrado.');
   products.push({id:c.productId,name:text(c.name),unit:text(c.unit),active:true,min:nonnegative(c.min??0),ideal:nonnegative(c.ideal??0),category:String(c.category??'').slice(0,120),barcode:String(c.barcode??'').slice(0,80)});continue;
  }
  if(c.type==='catalogCreate'||c.type==='catalogEdit'){
   const key=id(c.productId),existing=products.find(x=>x.id===key),meta=metadata(c,products,key);text(c.actor);
   if(c.type==='catalogCreate'){check(!existing,'Produto já cadastrado.');products.push({id:key,...meta,active:true});}
   else{check(existing,'Produto inexistente.');const used=lots.concat(base.archive.quarantine).some(l=>l.productId===key)||base.archive.raw.Movimentacoes.slice(1).some(r=>String(r[3])===key)||base.archive.raw.Reembolsos.slice(1).some(r=>String(r[4])===key)||moves.some(m=>m.productId===key);check(!used||existing.unit===meta.unit,'Unidade de produto com histórico não pode ser alterada.');Object.assign(existing,meta)}
   continue;
  }
  if(c.type==='status'){
   const p=products.find(x=>x.id===c.productId);check(p&&typeof c.active==='boolean','Produto inválido.');p.active=c.active;continue;
  }
  if(c.type==='settleLegacyGroup'){
   const group=String(c.groupId||'');const actor=text(c.actor);const due=legacyReimbursements.filter(x=>x.groupId===group&&x.status==='PENDENTE');
   check(group&&due.length,'Grupo histórico inexistente ou já pago.');
   check(due.every(x=>c.date>=x.date),'Pagamento anterior ao reembolso.');
   for(const x of due){x.status='PAGO';x.paidDate=c.date;x.settlementDate=c.date;x.settledBy=actor;}continue;
  }
  if(c.type==='settle'){
   const r=reimbursements.find(x=>x.id===c.reimbursementId);check(r&&r.status==='PENDENTE','Reembolso inexistente ou já pago.');r.status='PAGO';r.paidDate=c.date;continue;
  }
  const p=getProduct(c.productId),q=positive(c.quantity),actor=text(c.actor);
  if(c.type==='entry'){
   if(Object.hasOwn(c,'invoiceRef')){check(typeof c.invoiceRef==='string'&&/^[a-f0-9]{64}$/.test(c.invoiceRef),'Referência de nota inválida.');check(!invoiceRefs.has(c.invoiceRef),'Item da nota já registrado no estoque.');invoiceRefs.add(c.invoiceRef)}
   id(c.lotId);check(!lots.concat(base.archive.quarantine).some(x=>x.id===c.lotId),'Lote já existente.');const price=nonnegative(c.unitCents);
   lots.push({id:c.lotId,productId:p.id,initial:q,remaining:q,unitCents:price,createdSerial:serial(c.date)});
   moves.push({id:c.id,date:c.date,type:'ENTRADA',productId:p.id,quantity:q,cost:value(q,price),actor});
  }else if(c.type==='exit'){
   check(['BUSINESS','REIMBURSABLE','PERSONAL'].includes(c.purpose),'Finalidade inválida.');
   const available=lots.filter(x=>x.productId===p.id&&x.remaining>0).sort((a,b)=>a.createdSerial-b.createdSerial);
   check(available.reduce((n,x)=>n+x.remaining,0)>=q,'Estoque insuficiente.');
   let rem=q,numerator=0;const portions=[];
   for(const l of available){if(!rem)break;const take=Math.min(rem,l.remaining);check(Number.isSafeInteger(take*l.unitCents)&&Number.isSafeInteger(numerator+take*l.unitCents),'Custo excede precisão.');numerator+=take*l.unitCents;l.remaining-=take;rem-=take;portions.push({lotId:l.id,quantity:take,unitCents:l.unitCents})}
   const cost=Math.round(numerator/1000);
   moves.push({id:c.id,date:c.date,type:'SAIDA',productId:p.id,quantity:q,cost,actor,purpose:c.purpose,portions});
   if(c.purpose==='REIMBURSABLE')reimbursements.push({id:c.id,movementId:c.id,date:c.date,productId:p.id,quantity:q,cost,actor,status:'PENDENTE'});
  }else throw Error('Operação desconhecida.');
 }
 return {products,lots,moves,reimbursements,legacyReimbursements,quarantine:clone(base.archive.quarantine),balances:products.map(p=>{const a=lots.filter(l=>l.productId===p.id);return {productId:p.id,quantity:a.reduce((n,l)=>n+l.remaining,0),cost:Math.round(a.reduce((n,l)=>n+l.remaining*l.unitCents/1000,0))}})};
}
function apply(s,c){replay(s);const prev=s.events.find(e=>e.id===c.id);if(prev){check(JSON.stringify(prev)===JSON.stringify(c),'ID de operação já utilizado com conteúdo diferente.');return clone(s)}const next={...clone(s),events:[...clone(s.events),clone(c)]};replay(next);return next}
function report(s,from,to){date(from);date(to);check(from<=to,'Período inválido.');const r=replay(s),within=x=>x.date>=from&&x.date<=to,m=r.moves.filter(within);const sum=a=>a.reduce((n,x)=>n+x.cost,0);return {purchases:sum(m.filter(x=>x.type==='ENTRADA')),businessConsumption:sum(m.filter(x=>x.type==='SAIDA'&&x.purpose==='BUSINESS')),reimbursableConsumption:sum(m.filter(x=>x.purpose==='REIMBURSABLE')),personalConsumption:sum(m.filter(x=>x.purpose==='PERSONAL')),reimbursementsReceived:sum(r.reimbursements.filter(x=>x.paidDate&&x.paidDate>=from&&x.paidDate<=to)),pendingNewReimbursements:sum(r.reimbursements.filter(x=>x.date<=to&&(!x.paidDate||x.paidDate>to))),legacyReimbursementsReceived:sum(r.legacyReimbursements.filter(x=>x.settlementDate&&x.settlementDate>=from&&x.settlementDate<=to)),pendingLegacyReimbursements:sum(r.legacyReimbursements.filter(x=>x.date<=to&&(!x.paidDate||x.paidDate>to))),historicalReimbursementsSeparate:true}}
root.EstoqueFIFO={empty,replay,apply,report};
})(globalThis);


// Source: server/policy.js
/* Política de autorização para uso EXCLUSIVO no servidor.
 * A identidade deve vir de sessão verificada pelo servidor; nunca do corpo da requisição.
 * Este arquivo não é incluído no build público e não autentica ninguém por si só.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},flags=['estoque','historico','compras','relatorios'];
const actions=Object.freeze({home:'active',stock:'estoque',history:'historico',reports:'relatorios',withdraw:'estoque',withdrawBatch:'estoque',shopping:'compras',invoiceAlias:'admin',manualEntry:'admin',productEdit:'admin',productStatus:'admin',settle:'admin',users:'admin',backup:'admin',reconcile:'admin',ownReimbursements:'own'});
function normalize(row){
 check(row&&typeof row.subject==='string'&&row.subject.length>0&&typeof row.username==='string'&&row.username.length>0,'Usuário inválido.');
 check(['admin','usuario'].includes(row.role)&&typeof row.active==='boolean','Perfil inválido.');
 const permissions={inicio:true};for(const f of flags)permissions[f]=row.role==='admin'||row.permissions?.[f]===true;
 if(permissions.compras)permissions.estoque=true;
 return {subject:row.subject,username:row.username,role:row.role,active:row.active,permissions,reimbursable:row.reimbursable===true};
}
function authorize(user,action){
 check(Object.hasOwn(actions,action),'Ação não permitida.');const u=normalize(user);check(u.active,'Usuário inativo.');
 const rule=actions[action];
 check(u.role==='admin'||rule==='active'||(rule==='own'&&u.reimbursable)||u.permissions[rule]===true,'Acesso negado.');
 return u;
}
function create({verifySession,lookupUser}){
 check(typeof verifySession==='function'&&typeof lookupUser==='function','Servidor sem autenticação configurada.');
 async function execute(sessionToken,action,body,handler){
  check(typeof handler==='function','Operação indisponível.');
  const identity=await verifySession(sessionToken);check(identity&&typeof identity.subject==='string'&&identity.subject.length,'Sessão inválida.');
  const row=await lookupUser(identity.subject);check(row?.subject===identity.subject,'Usuário não vinculado.');
  const user=authorize(row,action);
  check(!body||typeof body==='object'&&!Array.isArray(body),'Requisição inválida.');
  const input={...(body||{})};for(const key of ['actor','username','subject','role','permissions','admin','purpose','usuario','perfil','permissoes','__proto__','constructor','prototype'])delete input[key];
  if(action==='withdraw'||action==='withdrawBatch'){input.actor=user.username;input.purpose=user.reimbursable?'REIMBURSABLE':'BUSINESS'}
  if(action==='ownReimbursements'&&user.role!=='admin')input.owner=user.subject;
  if(['shopping','manualEntry','settle','productEdit','productStatus','reconcile'].includes(action))input.actor=user.username;
  return handler({user,input});
 }
 return {execute};
}
root.EstoqueServerPolicy={normalize,authorize,create};
})(globalThis);


// Source: server/google-identity.js
/* Google ID tokens, not Drive access tokens. Server-only. */
(function(root){'use strict';
function create({clientId,fetcher=(...args)=>root.fetch(...args),cryptoApi=root.crypto,clock=()=>Date.now(),decode=s=>root.atob(s),encode=s=>new TextEncoder().encode(s),decodeText=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)}){
 if(typeof clientId!=='string'||!clientId.endsWith('.apps.googleusercontent.com'))throw Error('Cliente Google não configurado.');
 const check=(x,code='FORMAT')=>{if(!x){const e=Error('Sessão inválida.');e.identityCode=code;throw e}};
 function bytes(s){check(typeof s==='string'&&/^[A-Za-z0-9_-]+$/.test(s)&&s.length%4!==1);return Uint8Array.from(decode(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
 const parse=s=>JSON.parse(decodeText(bytes(s)));
 // Both endpoints belong to Google's OAuth2 signing-key service.
 const sources=['https://www.googleapis.com/oauth2/v3/certs','https://www.googleapis.com/oauth2/v1/certs'];
 let cache=null,expires=0,lastLoad=0;
 function spki(pem){
  check(typeof pem==='string'&&pem.length<=20000,'KEY_CERT_FORMAT');
  const m=pem.match(/^-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----\s*$/);
  check(m,'KEY_CERT_FORMAT');
  const b=Uint8Array.from(decode(m[1].replace(/\s/g,'')),c=>c.charCodeAt(0));
  function tlv(i,end){const start=i;check(i+2<=end,'KEY_CERT_FORMAT');const tag=b[i++];let n=b[i++];if(n&128){const size=n&127;check(size>0&&size<=3&&i+size<=end,'KEY_CERT_FORMAT');n=0;for(let j=0;j<size;j++)n=n*256+b[i++];}check(i+n<=end,'KEY_CERT_FORMAT');return {tag,start,body:i,end:i+n}}
  const outer=tlv(0,b.length);check(outer.tag===48&&outer.end===b.length,'KEY_CERT_FORMAT');
  const tbs=tlv(outer.body,outer.end);check(tbs.tag===48,'KEY_CERT_FORMAT');let x=tlv(tbs.body,tbs.end);if(x.tag===160)x=tlv(x.end,tbs.end);
  for(const tag of [2,48,48,48,48]){check(x.tag===tag,'KEY_CERT_FORMAT');x=tlv(x.end,tbs.end)}
  check(x.tag===48,'KEY_CERT_FORMAT');return b.slice(x.start,x.end);
 }
 async function download(url){
  let r;try{r=await fetcher(url,{method:'GET',redirect:'manual',headers:{Accept:'application/json'}})}catch{check(false,'KEY_NETWORK')}
  check(r.status>=300&&r.status<400?false:r.ok,'KEY_HTTP');let x;try{x=await r.json()}catch{check(false,'KEY_JSON')}
  const ttl=Number((r.headers?.get('Cache-Control')||'').match(/(?:^|,)\s*max-age=(\d+)/i)?.[1]??60);
  const age=Number(r.headers?.get('Age')||0);const expiresAt=clock()+Math.max(0,Math.min(300,ttl-(Number.isFinite(age)?age:0)))*1000;
  if(url===sources[0]){
   check(Array.isArray(x?.keys)&&x.keys.length>0&&x.keys.length<=30,'KEY_JSON');
   return {keys:x.keys.filter(k=>k&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig')).map(k=>({kid:k.kid,format:'jwk',key:k})),expiresAt};
  }
  check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length>0&&Object.keys(x).length<=30,'KEY_JSON');
  return {keys:Object.entries(x).map(([kid,pem])=>({kid,format:'spki',key:spki(pem)})),expiresAt};
 }
 async function keys(kid){
  if(cache&&clock()<expires){const found=cache.find(k=>k.kid===kid);if(found||clock()-lastLoad<30000)return found;}
  let failure='KEYS_UNAVAILABLE',loaded=false;for(const url of [sources[0],sources[1]]){
   try{const data=await download(url);check(data.keys.length,'KEY_JSON');loaded=true;lastLoad=clock();cache=data.keys;expires=data.expiresAt;const match=cache.find(k=>k.kid===kid);if(match)return match;}catch(e){failure=e.identityCode||'KEYS_UNAVAILABLE'}
  }
  check(loaded, failure);return undefined;
 }
 async function verify(token){
  check(typeof token==='string'&&token.length<=8192);const parts=token.split('.');check(parts.length===3);const [h,p,s]=parts,header=parse(h),claims=parse(p);check(header.alg==='RS256'&&typeof header.kid==='string'&&header.kid.length<=200&&!header.crit);
  const material=await keys(header.kid);check(material,'KEY_NOT_FOUND');
  let valid=false;try{const key=await cryptoApi.subtle.importKey(material.format,material.key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);valid=await cryptoApi.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(s),encode(h+'.'+p))}catch{check(false,'CRYPTO_ERROR')}check(valid,'SIGNATURE');
  const now=Math.floor(clock()/1000);check(['https://accounts.google.com','accounts.google.com'].includes(claims.iss)&&claims.aud===clientId&&(!claims.azp||claims.azp===clientId),'ISSUER_OR_AUDIENCE');
  check(Number.isInteger(claims.exp)&&Number.isInteger(claims.iat)&&claims.exp>now&&claims.iat<=now+60&&claims.exp>claims.iat&&claims.exp-claims.iat<=7200&&(!Object.hasOwn(claims,'nbf')||Number.isInteger(claims.nbf)&&claims.nbf<=now),'TIME');
  check(typeof claims.sub==='string'&&/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)&&(claims.email_verified===true||claims.email_verified==='true'),'VERIFIED_SUBJECT');
  return {subject:claims.sub,email:typeof claims.email==='string'?claims.email:null};
 }
 return {verify};
}
root.EstoqueGoogleIdentity={create};
})(globalThis);


// Source: server/service.js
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


// Source: server/d1-store.js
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


// Source: server/photo.js
/* Private, separate image history. Staging defaults retained; production requires explicit guard. */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},id=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x),'Identificador inválido.');return x};
const limit=100000, totalLimit=3000000;
function photo(value){
 if(value===null)return null;
 check(typeof value==='string'&&value.length<=limit&&value.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(value),'Imagem inválida ou muito grande.');
 const b=Uint8Array.from(atob(value),c=>c.charCodeAt(0));check(b.length>=20&&b[0]===255&&b[1]===216&&b[b.length-2]===255&&b[b.length-1]===217,'Somente JPEG.');
 // Inspect baseline/progressive SOF, reject oversized dimensions and metadata segments.
 let i=2,dimensions=false;
 while(i<b.length-2){check(b[i++]===255,'JPEG inválido.');while(b[i]===255)i++;const marker=b[i++];if(marker===218){check(dimensions,'JPEG sem dimensões.');return value}
 check(marker!==217&&i+2<=b.length,'JPEG inválido.');const len=b[i]*256+b[i+1];check(len>=2&&i+len<=b.length,'JPEG truncado.');
 check(![225,226,227,228,229,230,231,232,233,234,235,236,237,238,239,254].includes(marker),'JPEG contém metadados não permitidos.');
 if([192,194].includes(marker)){check(len>=8,'JPEG inválido.');const h=b[i+3]*256+b[i+4],w=b[i+5]*256+b[i+6];check(w>=1&&h>=1&&w<=640&&h<=640,'Imagem acima de 640 pixels.');dimensions=true}
 i+=len;
 }throw Error('JPEG inválido.');
}
function validateArchive(x,format='estoque-homologacao-fotos-v1'){check(x?.format===format&&Array.isArray(x.events)&&x.events.length<=1000,'Backup de fotos inválido.');const seen=new Set(),latest=new Map();let size=0;
 for(const e of x.events){id(e.id);id(e.productId);check(!seen.has(e.id)&&Number.isSafeInteger(e.version)&&e.version===(latest.get(e.productId)||0)+1,'Histórico de fotos divergente.');check(typeof e.actor==='string'&&e.actor.length>0&&e.actor.length<=120&&typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date),'Registro inválido.');photo(e.jpeg);size+=e.jpeg?.length||0;seen.add(e.id);latest.set(e.productId,e.version)}
 check(size<=totalLimit,'Histórico de fotos acima do limite.');return x;
}
function create({db,principal,today,store,fixture,format='estoque-homologacao-fotos-v1'}){
 check(['estoque-homologacao-fotos-v1','estoque-producao-fotos-v1'].includes(format)&&typeof fixture?.assertFiction==='function','Configuração de fotos inválida.');
 const subject=id(principal.subject),getUser=()=>db.prepare('SELECT subject,username,role,active,permissions,revision FROM stock_users WHERE subject=?').bind(subject).first();
 async function auth(admin){const row=await getUser();check(row&&row.active===1&&(row.role==='admin'||!admin&&(JSON.parse(row.permissions).estoque===true||JSON.parse(row.permissions).compras===true)),'Acesso negado.');return row}
 const rows=async()=>{const q=await db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq').all();return validateArchive({format,events:q.results},format).events};
 async function execute(action,input={}){
  const user=await auth(action!=='photoList');const current=await store.read();check(current,'Estoque indisponível.');fixture.assertFiction(current.state);
  if(action==='photoSetup'){const statements=["CREATE TABLE IF NOT EXISTS stock_photo_events (seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,product_id TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=1),jpeg TEXT CHECK(jpeg IS NULL OR length(jpeg)<=100000),actor TEXT NOT NULL,date TEXT NOT NULL,UNIQUE(product_id,version))","CREATE TRIGGER IF NOT EXISTS stock_photo_no_update BEFORE UPDATE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END","CREATE TRIGGER IF NOT EXISTS stock_photo_no_delete BEFORE DELETE ON stock_photo_events BEGIN SELECT RAISE(ABORT,'Historico de fotos imutavel'); END"];const result=await db.batch(statements.map(q=>db.prepare(q)));check(result.every(x=>x.success),'Inicialização não confirmada.');return {ok:true}}
  const products=root.EstoqueFIFO.replay(current.state).products,all=await rows();check(all.every(e=>products.some(p=>p.id===e.productId)),'Foto sem produto correspondente.');
  if(action==='photoBackup')return {format,events:all};
  if(action==='photoList'){const m=new Map();for(const e of all)m.set(e.productId,e);return {items:[...m.values()].filter(e=>products.some(p=>p.id===e.productId&&(user.role==='admin'||p.active))).map(e=>({productId:e.productId,version:e.version,jpeg:e.jpeg}))}}
  check(action==='photoSave','Ação inválida.');const productId=id(input.productId);check(products.some(p=>p.id===productId),'Produto inexistente.');
  const eventId=id(subject+'-photo-'+id(input.requestId)),jpeg=photo(input.jpeg),version=input.expectedVersion+1;
  check(Number.isSafeInteger(input.expectedVersion)&&input.expectedVersion>=0,'Versão inválida.');
  const previous=all.find(e=>e.id===eventId);if(previous){check(previous.productId===productId&&previous.jpeg===jpeg&&previous.version===version,'Solicitação divergente.');return {ok:true,replayed:true,version}}
  const last=all.filter(e=>e.productId===productId).at(-1);check((last?.version||0)===input.expectedVersion,'Foto desatualizada. Atualize antes de salvar.');
  const event={id:eventId,productId,version,jpeg,actor:user.username,date:today()};validateArchive({format,events:[...all,event]},format);
  // All writes are conditional on live user, stock revision, media version, and total budget.
  const result=await db.prepare("INSERT INTO stock_photo_events(id,product_id,version,jpeg,actor,date) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND revision=? AND role='admin' AND active=1) AND EXISTS(SELECT 1 FROM stock_state WHERE id=1 AND revision=?) AND COALESCE((SELECT MAX(version) FROM stock_photo_events WHERE product_id=?),0)=? AND (SELECT COUNT(*) FROM stock_photo_events)<1000 AND COALESCE((SELECT SUM(LENGTH(jpeg)) FROM stock_photo_events),0)+?<=3000000 ON CONFLICT DO NOTHING").bind(event.id,productId,version,jpeg,event.actor,event.date,subject,user.revision,current.revision,productId,input.expectedVersion,jpeg?.length||0).run();
  check(result.success&&result.meta?.changes===1,'Conflito ao salvar foto. Atualize e confira antes de repetir.');return {ok:true,version};
 }
 return {execute};
}
root.EstoquePhoto={create,photo,validateArchive,limit};
})(globalThis);

// Source: server/backup-retention.js
(function(root){'use strict';
const prefix='production/recovery/',day=86400000,check=(ok,msg)=>{if(!ok)throw Error(msg)};
const policy=Object.freeze({hourlyHours:48,dailyDays:30,weeklyWeeks:12,monthlyMonths:12,minimumCopies:3});
const dayKey=t=>new Date(t).toISOString().slice(0,10);
const weekKey=t=>{const d=new Date(t);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return dayKey(d.getTime())};
function plan(objects,now=Date.now()){
 check(Number.isSafeInteger(now)&&now>0&&now<253402300799999&&Array.isArray(objects)&&objects.length<=10000,'Inventário de backups inválido.');
 const monthStart=new Date(now);monthStart.setUTCDate(1);monthStart.setUTCHours(0,0,0,0);monthStart.setUTCMonth(monthStart.getUTCMonth()-11);
 const seen=new Set(),known=[],protectedObjects=[];
 let totalBytes=0;
 for(const obj of objects){
  check(obj&&typeof obj.key==='string'&&obj.key.length<=1024&&!seen.has(obj.key)&&Number.isSafeInteger(obj.size)&&obj.size>=0,'Metadados de backup inválidos.');
  seen.add(obj.key);totalBytes+=obj.size;check(Number.isSafeInteger(totalBytes),'Inventário excede precisão.');
  const match=obj.key.match(/^production\/recovery\/(\d{4}-\d{2}-\d{2})\/([a-f0-9]{64})\.json$/);
  const t=obj.uploaded instanceof Date?obj.uploaded.getTime():NaN;
  // Unknown, protected, manually created, future or inconsistent objects are never candidates.
  if(!match||!Number.isSafeInteger(t)||t<=0||t>now||dayKey(t)!==match[1]||obj.customMetadata?.sha256!==match[2]||obj.customMetadata?.protected==='true'||obj.size===0||obj.size>6000000){protectedObjects.push(obj);continue}
  known.push({...obj,t});
 }
 known.sort((a,b)=>b.t-a.t||a.key.localeCompare(b.key));
 const keep=new Map(),mark=(obj,reason)=>{const reasons=keep.get(obj.key)||new Set();reasons.add(reason);keep.set(obj.key,reasons)};
 const days=new Set(),weeks=new Set(),months=new Set();
 for(const [i,o] of known.entries()){
  const age=now-o.t,d=dayKey(o.t),w=weekKey(o.t),m=d.slice(0,7);
  if(i<policy.minimumCopies)mark(o,'minimum');
  if(age<48*3600000)mark(o,'hourly');
  if(age<30*day&&!days.has(d)){days.add(d);mark(o,'daily')}
  if(age<84*day&&!weeks.has(w)){weeks.add(w);mark(o,'weekly')}
  if(o.t>=monthStart.getTime()&&!months.has(m)){months.add(m);mark(o,'monthly')}
 }
 const candidates=known.filter(o=>!keep.has(o.key)),kept=known.filter(o=>keep.has(o.key));
 const counts={minimum:0,hourly:0,daily:0,weekly:0,monthly:0};
 for(const reasons of keep.values())for(const reason of reasons)counts[reason]++;
 const bytes=rows=>rows.reduce((sum,o)=>sum+o.size,0);
 return {mode:'preview-only',policy,scanned:objects.length,totalBytes,protected:protectedObjects.length,retained:kept.length,retainedBytes:bytes(kept)+bytes(protectedObjects),candidates:candidates.length,candidateBytes:bytes(candidates),counts,oldestRetained:kept.at(-1)?dayKey(kept.at(-1).t):null,newestRetained:kept[0]?dayKey(kept[0].t):null,deleted:0};
}
async function preview(bucket,now=Date.now()){
 check(bucket&&typeof bucket.list==='function','Armazenamento privado indisponível.');
 const objects=[],cursors=new Set();let cursor;
 for(let i=0;i<20;i++){
  const result=await bucket.list({prefix,limit:500,include:['customMetadata'],...(cursor?{cursor}:{})});
  check(result&&Array.isArray(result.objects)&&typeof result.truncated==='boolean','Inventário incompleto.');
  check(result.objects.every(o=>typeof o?.key==='string'&&o.key.startsWith(prefix)),'Prefixo de backup inválido.');
  objects.push(...result.objects);check(objects.length<=10000,'Inventário excede limite de conferência.');
  if(!result.truncated)return plan(objects,now);
  check(typeof result.cursor==='string'&&result.cursor.length>0&&!cursors.has(result.cursor),'Paginação incompleta.');
  cursor=result.cursor;cursors.add(cursor);
 }
 throw Error('Inventário excede limite de páginas; nenhuma classificação concluída.');
}
root.EstoqueBackupRetention={plan,preview,policy};
})(globalThis);


// Source: server/web-push.js
(function(root){'use strict';
// VAPID transport foundation. No payload, no stock or account details sent to push services.
// Called only by the scheduled, authenticated-subscription delivery pipeline.
const hosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com','wns2-par02p.notify.windows.com']);
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function decode(s){
 if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Chave VAPID inválida.');
 const x=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
 if(b64(x)!==s)throw Error('Chave VAPID inválida.');
 return x;
}
function endpoint(value){
 if(typeof value!=='string'||value.length>2048)throw Error('Endpoint inválido.');
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!hosts.has(url.hostname)||url.pathname==='/'||url.href!==value)throw Error('Serviço de push não permitido.');
 return url;
}
function contact(value){
 if(typeof value!=='string'||!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)||value.length>250)throw Error('Contato VAPID inválido.');
 return value;
}
async function authorization({url,privateJwk,publicKey,subject,now=Date.now()}){
 const target=endpoint(url),pub=decode(publicKey);
 if(pub.length!==65||pub[0]!==4||!privateJwk||privateJwk.kty!=='EC'||privateJwk.crv!=='P-256')throw Error('Chave VAPID inválida.');
 const x=decode(privateJwk.x),y=decode(privateJwk.y);
 if(x.length!==32||y.length!==32||b64(pub.slice(1,33))!==privateJwk.x||b64(pub.slice(33))!==privateJwk.y)throw Error('Par de chaves VAPID inconsistente.');
 if(!Number.isSafeInteger(now)||now<0)throw Error('Horário inválido.');
 const key=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const header=b64(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));
 const claims=b64(enc.encode(JSON.stringify({aud:target.origin,exp:Math.floor(now/1000)+3600,sub:contact(subject)})));
 const data=header+'.'+claims,signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(data));
 if(signature.byteLength!==64)throw Error('Assinatura VAPID inválida.');
 return 'vapid t='+data+'.'+b64(signature)+', k='+publicKey;
}
async function send(config,transport=fetch){
 const url=endpoint(config.url);
 const auth=await authorization(config);
 const response=await transport(url.href,{method:'POST',headers:{Authorization:auth,TTL:'300',Urgency:'normal'},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(response.status===201||response.status===202)return 'accepted';
 if(response.status===404||response.status===410)return 'expired';
 if(response.status===429||response.status>=500)return 'retry';
 return 'rejected';
}
root.EstoqueWebPush={endpoint,authorization,send};
})(globalThis);


// Source: server/push-devices.js
(function(root){'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const lifetime=30*86400000,limit=5,globalLimit=50;
const idPattern=/^[a-f0-9]{64}$/;
const subjectPattern=/^[A-Za-z0-9_-]{1,80}$/;
const active="EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?)";
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
function create({db,principal,row,publicKey,enabled=false,deliveryGeneration='',clock=Date.now}){
 check(principal&&row?.subject===principal.subject&&subjectPattern.test(principal.subject)&&row.role==='admin'&&row.active===1&&Number.isSafeInteger(row.revision),'Acesso administrativo necessário.');
 const owner=principal.subject,revision=row.revision;
 const current=()=>{const now=clock();check(Number.isSafeInteger(now)&&now>=0&&Number.isSafeInteger(now+lifetime),'Horário inválido.');return now};
 async function execute(action,input={}){
  if(action==='pushConfig'){
   const valid=enabled&&typeof publicKey==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(publicKey);
   return {enabled:!!valid,publicKey:valid?publicKey:null,deliveryEnabled:!!deliveryGeneration,limit,lifetimeDays:30};
  }
  if(action==='pushDevices'){
   const result=await db.prepare('SELECT id,label,created_at AS createdAt,expires_at AS expiresAt FROM stock_push_devices WHERE subject=? AND '+active+' ORDER BY created_at DESC,id LIMIT 5').bind(owner,owner,revision).all();
   check(result.success===true&&Array.isArray(result.results),'Consulta indisponível.');
   return {devices:result.results};
  }
  if(action==='pushRevoke'){
   check(typeof input.id==='string'&&idPattern.test(input.id),'Dispositivo inválido.');
   const result=await db.prepare('DELETE FROM stock_push_devices WHERE id=? AND subject=? AND '+active).bind(input.id,owner,owner,revision).run();
   check(result.success===true,'Revogação não confirmada.');
   // Idempotent, never disclose whether a device belongs to another account.
   const live=await db.prepare("SELECT 1 AS ok FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?").bind(owner,revision).first();
   check(live?.ok===1,'Perfil alterado; entre novamente.');
   return {ok:true};
  }
  check(action==='pushSubscribe'&&enabled&&typeof publicKey==='string'&&/^B[A-Za-z0-9_-]{86}$/.test(publicKey),'Cadastro desativado.');
  check(input.consent===true&&input.publicKey===publicKey,'Consentimento ou chave inválidos.');
  const endpoint=root.EstoqueWebPush.endpoint(input.endpoint).href;
  const label=typeof input.label==='string'?input.label.trim():'';
  check(label.length>=1&&label.length<=60&&!/[\u0000-\u001f\u007f]/.test(label),'Nome de dispositivo inválido.');
  const id=await hash(endpoint),now=current(),expires=now+lifetime;
  // Atomic cap and owner check; no takeover, including expired registrations owned by another account.
  const result=await db.prepare('INSERT INTO stock_push_devices(id,subject,endpoint,label,created_at,expires_at,cursor_count,cursor_last,cursor_generation,checked_at) SELECT ?,?,?,?,?,?,json_array_length(payload,\'$.events\'),COALESCE(json_extract(payload,\'$.events[#-1].id\'),\'\'),?,? FROM stock_state WHERE id=1 AND '+active+' AND (EXISTS(SELECT 1 FROM stock_push_devices WHERE id=? AND subject=?) OR ((SELECT COUNT(*) FROM stock_push_devices WHERE subject=?)<? AND (SELECT COUNT(*) FROM stock_push_devices)<?)) ON CONFLICT(id) DO UPDATE SET label=excluded.label,created_at=excluded.created_at,expires_at=excluded.expires_at,cursor_count=excluded.cursor_count,cursor_last=excluded.cursor_last,cursor_generation=excluded.cursor_generation,checked_at=excluded.checked_at WHERE stock_push_devices.subject=excluded.subject AND stock_push_devices.endpoint=excluded.endpoint').bind(id,owner,endpoint,label,now,expires,deliveryGeneration,now,owner,revision,id,owner,owner,limit,globalLimit).run();
  check(result.success===true&&result.meta?.changes===1,'Cadastro recusado. Confira autorização e limite de dispositivos.');
  return {id,label,expiresAt:expires,deliveryEnabled:!!deliveryGeneration};
 }
 return {execute};
}
root.EstoquePushDevices={create};
})(globalThis);


// Source: server/push-delivery.js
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


// Source: production/recovery-format.js
/* Complete recovery format; used by the browser and the offline recovery utility. */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)};
function validate(b,{replay,validatePhotos}){
 check(b?.format==='estoque-producao-recuperacao-v1'&&b.stock?.format==='estoque-producao-estoque-v1'&&Number.isSafeInteger(b.stock.revision)&&b.stock.revision>=0,'Backup de recuperação incompatível.');
 const r=replay(b.stock.state);
 check(b.photos?.format==='estoque-producao-fotos-v1','Fotos incompatíveis.');validatePhotos(b.photos);
 const ids=new Set(r.products.map(p=>p.id));check(b.photos.events.every(e=>ids.has(e.productId)),'Foto sem produto correspondente.');
 check(Array.isArray(b.users)&&b.users.length>0&&b.users.length<=1000,'Lista de usuários inválida.');
 const subjects=new Set(),names=new Set();
 for(const u of b.users){
  check(typeof u.subject==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(u.subject)&&!subjects.has(u.subject),'Identidade inválida ou duplicada.');
  check(typeof u.username==='string'&&u.username.trim().length>=2&&u.username.length<=80&&!/[\u0000-\u001f\u007f]/.test(u.username)&&!names.has(u.username.toLowerCase()),'Nome inválido ou duplicado.');
  check(['admin','usuario'].includes(u.role)&&[0,1].includes(u.active)&&[0,1].includes(u.reimbursable)&&Number.isSafeInteger(u.revision)&&u.revision>=0,'Perfil inválido.');
  check(u.permissions&&typeof u.permissions==='object'&&!Array.isArray(u.permissions)&&Object.entries(u.permissions).every(([k,v])=>['inicio','estoque','historico','compras','relatorios'].includes(k)&&typeof v==='boolean'),'Permissões inválidas.');
  subjects.add(u.subject);names.add(u.username.toLowerCase());
 }
 check(b.users.some(u=>u.role==='admin'&&u.active===1),'Administrador ativo ausente.');
 return {revision:b.stock.revision,products:r.products.length,events:b.stock.state.events.length,users:b.users.length,photos:b.photos.events.length};
}
root.EstoqueRecoveryFormat={validate};
})(globalThis);


// Source: server/production-worker.mjs
// Dedicated production entrypoint. Never deploy to the staging Worker.












const ORIGIN='https://controle-estoque-2u3.pages.dev';
const CLIENT='813189699634-20sv95g6mqmlhtf5ahv2pplunvql7svg.apps.googleusercontent.com';
const CENTRAL_ORIGIN='https://central-financeira-5oc.pages.dev';
const CENTRAL_CLIENT='813189699634-3q83oirrh1743qptn2i2ij9q9ud10r17.apps.googleusercontent.com';
const MAX=1800000;
const readOnly=env=>env.ENABLE_PRODUCTION_READONLY==='true'&&env.ENABLE_PRODUCTION_SETUP==='true'&&env.ENABLE_PRODUCTION_IMPORT==='false'&&env.ENABLE_STOCK_API==='false';
const mode=env=>env.ENABLE_STOCK_API==='true'?'enabled':readOnly(env)?'read-only':'disabled';
const check=(ok,message)=>{if(!ok)throw Error(message)};
const json=(status,body,origin)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(origin?{'Access-Control-Allow-Origin':origin,'Vary':'Origin'}:{})}});
const day=()=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-')};
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
async function readBody(req,max){
 const reader=req.body?.getReader();check(reader,'Corpo ausente.');
 const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,raw='';
 while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>max){await reader.cancel();throw Error('Requisição grande demais.')}raw+=decoder.decode(part.value,{stream:true})}
 const b=JSON.parse(raw+decoder.decode());check(b&&typeof b.action==='string'&&(b.input===undefined||(b.input&&typeof b.input==='object'&&!Array.isArray(b.input))),'Requisição inválida.');return b;
}
async function productionDB(env){
 const row=await env.STOCK_DB.prepare("SELECT environment FROM stock_environment WHERE id=1").first();
 check(row?.environment==='production','Banco de produção não identificado.');return env.STOCK_DB;
}
async function prepareImport(input,today){
 check(typeof input.cutover==='string'&&input.cutover===today,'Data de transição deve ser a data atual em São Paulo.');
 const archive=globalThis.EstoqueLegacy.importArchive(input.archive);
 const state=globalThis.EstoqueFIFO.empty(archive,input.cutover);
 const replay=globalThis.EstoqueFIFO.replay(state);
 const payload=JSON.stringify(state),bytes=new TextEncoder().encode(payload).length;
 check(bytes<=MAX,'Histórico excede limite do armazenamento atual.');
 return {state,payload,summary:{hash:await hash(payload),bytes,counts:archive.counts,inventoryCents:archive.inventoryCents,quarantineCents:archive.quarantineCents,warnings:archive.warnings,positiveOrphans:archive.quarantine.filter(x=>x.remaining>0).length,balances:replay.balances.length}};
}
async function scheduledBackup(env,scheduledTime){
 if(env.ENABLE_PRODUCTION_AUTO_BACKUP!=='true')return {status:'disabled'};
 const bucket=env.STOCK_BACKUPS;
 check(bucket&&typeof bucket.put==='function'&&typeof bucket.get==='function','Armazenamento privado de backup indisponível.');
 const db=await productionDB(env);
 const [stock,accounts,media]=await db.batch([
  db.prepare('SELECT revision,payload FROM stock_state WHERE id=1'),
  db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject LIMIT 1001'),
  db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq')
 ]);
 check([stock,accounts,media].every(x=>x.success)&&stock.results.length===1&&accounts.results.length<=1000,'Cópia agendada incompleta.');
 const s=stock.results[0];
 const backup={format:'estoque-producao-recuperacao-v1',stock:{format:'estoque-producao-estoque-v1',revision:s.revision,state:JSON.parse(s.payload)},users:accounts.results.map(u=>({...u,permissions:JSON.parse(u.permissions)})),photos:{format:'estoque-producao-fotos-v1',events:media.results}};
 globalThis.EstoqueRecoveryFormat.validate(backup,{replay:globalThis.EstoqueFIFO.replay,validatePhotos:p=>globalThis.EstoquePhoto.validateArchive(p,p.format)});
 const digest=await hash(JSON.stringify(backup));
 const payload=JSON.stringify({format:'estoque-producao-envelope-v1',hash:digest,backup});
 const size=new TextEncoder().encode(payload).length;check(size<=6000000,'Backup excede limite de recuperação.');
 const utc=new Date(scheduledTime).toISOString().slice(0,10);
 const key='production/recovery/'+utc+'/'+digest+'.json';
 // Create only, never overwrite or delete an earlier copy.
 const written=await bucket.put(key,payload,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json'},customMetadata:{sha256:digest}});
 const saved=await bucket.get(key);
 check(saved&&saved.size===size&&(await saved.text())===payload,'Backup não confirmado após leitura.');
 return {status:written?'saved':'unchanged',revision:s.revision,bytes:size};
}
// A separate route and OAuth audience; Central credentials never enter stock operations.
async function centralRead(req,env,verify){
 const allowed=req.headers.get('Origin')===CENTRAL_ORIGIN?CENTRAL_ORIGIN:undefined;
 if(!allowed)return json(403,{error:'Origem não autorizada.'});
 if(env.ENABLE_PRODUCTION_CENTRAL_READ!=='true'||mode(env)==='disabled')return json(503,{error:'Integração Central desativada.'},allowed);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'Authorization','Vary':'Origin','Cache-Control':'no-store'}});
 if(req.method!=='GET')return json(405,{error:'Somente leitura.'},allowed);
 const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
 if(!token)return json(401,{error:'Autenticação necessária.'},allowed);
 let principal;try{principal=await verify(token);check(/^[A-Za-z0-9_-]{1,80}$/.test(principal.subject)&&typeof principal.email==='string'&&principal.email.length<=254&&principal.email.includes('@'),'Identidade inválida.')}catch{return json(401,{error:'Sessão inválida.'},allowed)}
 try{
  const db=await productionDB(env);
  const row=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
  if(row?.role!=='admin'||row.active!==1)return json(403,{error:'Acesso administrativo necessário.'},allowed);
  const stock=await db.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first();
  check(stock&&Number.isSafeInteger(stock.revision)&&stock.revision>=0&&typeof stock.payload==='string'&&new TextEncoder().encode(stock.payload).length<=MAX,'Estoque indisponível.');
  const state=JSON.parse(stock.payload);globalThis.EstoqueFIFO.replay(state);
  const backup={format:'estoque-producao-estoque-v1',revision:stock.revision,state};
  const digest=await hash(JSON.stringify(backup));
  const live=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
  if(live?.role!=='admin'||live.active!==1||live.revision!==row.revision)return json(403,{error:'Perfil alterado; entre novamente.'},allowed);
  return json(200,{format:'estoque-central-read-v1',email:principal.email,checkedAt:new Date().toISOString(),envelope:{format:'estoque-producao-envelope-v1',hash:digest,backup}},allowed);
 }catch{return json(503,{error:'Fonte de estoque indisponível.'},allowed)}
}
function createProduction({verifyToken,verifyCentralToken,today=day}={}){
 let identity,centralIdentity;
 return {async scheduled(controller,env){
  if(controller.cron==='*/5 * * * *'){
   if(!globalThis.EstoquePushDelivery.generation(env))return;
   try{const db=await productionDB(env),result=await globalThis.EstoquePushDelivery.run({db,env});console.log('stock-push-delivery',JSON.stringify(result))}
   catch{console.error('stock-push-delivery failed');throw Error('Falha na rotina de notificações.')}
   return;
  }
  // Keep the existing hourly backup independent from push delivery.
  if(controller.cron&&controller.cron!=='0 * * * *')return;
  try{const result=await scheduledBackup(env,controller.scheduledTime);console.log('stock-auto-backup',JSON.stringify(result));}
  catch{console.error('stock-auto-backup failed');throw Error('Falha no backup automático de produção.');}
 },async fetch(req,env){
  const path=new URL(req.url).pathname,origin=req.headers.get('Origin'),allowed=origin===ORIGIN?ORIGIN:undefined;
  if(req.method==='GET'&&(path==='/'||path==='/health')){
   try{const db=await productionDB(env);await db.prepare('SELECT id FROM stock_state LIMIT 1').first();await db.prepare('SELECT subject FROM stock_users LIMIT 1').first();await db.prepare('SELECT seq FROM stock_photo_events LIMIT 1').first();return json(200,{status:'ok',mode:'production',database:'connected',operations:mode(env)})}catch{return json(503,{status:'unavailable',mode:'production',operations:'disabled'})}
  }
  if(path==='/api/central/stock')return centralRead(req,env,token=>{centralIdentity??=globalThis.EstoqueGoogleIdentity.create({clientId:CENTRAL_CLIENT});return (verifyCentralToken||centralIdentity.verify)(token)});
  if(path!=='/api/stock')return json(404,{error:'Rota inexistente.'});
  if(!allowed)return json(403,{error:'Origem não autorizada.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':allowed,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization, Content-Type','Vary':'Origin','Cache-Control':'no-store'}});
  if(req.method!=='POST')return json(405,{error:'Método não permitido.'},allowed);
  if(env.ENABLE_PRODUCTION_SETUP!=='true'&&env.ENABLE_STOCK_API!=='true')return json(503,{error:'API de produção bloqueada.'},allowed);
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];if(!token)return json(401,{error:'Autenticação necessária.'},allowed);
  let principal;try{identity??=globalThis.EstoqueGoogleIdentity.create({clientId:CLIENT});principal=await (verifyToken||identity.verify)(token);check(/^[A-Za-z0-9_-]{1,80}$/.test(principal.subject),'Identidade inválida.')}catch{return json(401,{error:'Sessão inválida.'},allowed)}
  if(!req.headers.get('Content-Type')?.startsWith('application/json'))return json(415,{error:'Formato inválido.'},allowed);
  let db;try{db=await productionDB(env)}catch{return json(503,{error:'Banco de produção indisponível.'},allowed)}
  try{
   const body=await readBody(req,MAX),input=body.input||{},action=body.action,store=globalThis.EstoqueD1Store.create(db);
   const row=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
   const admin=row?.role==='admin'&&row.active===1;
   if(action==='identity')return json(200,{identity:'verified',subject:principal.subject,email:principal.email,profile:row?{subject:row.subject,username:row.username,role:row.role,active:row.active===1,reimbursable:row.reimbursable===1,permissions:JSON.parse(row.permissions),revision:row.revision}:null,operations:mode(env)},allowed);
   if(action==='importPreview'||action==='importCommit'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    if(env.ENABLE_PRODUCTION_SETUP!=='true'||env.ENABLE_STOCK_API==='true')return json(409,{error:'Importação permitida somente durante preparação.'},allowed);
    check(!(await store.read()),'Estoque já inicializado. Nenhum dado substituído.');
    const prepared=await prepareImport(input,today());
    if(action==='importPreview')return json(200,{...prepared.summary,committed:false},allowed);
    if(env.ENABLE_PRODUCTION_IMPORT!=='true')return json(409,{error:'Gravação de importação desativada.'},allowed);
    check(input.expectedHash===prepared.summary.hash,'Arquivo diferente da conferência.');
    check(prepared.summary.positiveOrphans===0,'Existem lotes órfãos com saldo. Reconcilie antes de importar.');
    const result=await db.prepare("INSERT INTO stock_state(id,revision,payload) SELECT 1,0,? WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?) AND EXISTS(SELECT 1 FROM stock_environment WHERE id=1 AND environment='production') ON CONFLICT(id) DO NOTHING").bind(prepared.payload,principal.subject,row.revision).run();
    check(result.success&&result.meta?.changes===1,'Importação não confirmada. Confira o estado antes de repetir.');
    return json(200,{...prepared.summary,committed:true},allowed);
   }
   if(env.ENABLE_STOCK_API!=='true'){
    const reads=admin?['home','stock','history','reports','ownReimbursements','users','backup','photoList','photoBackup','recoveryBackup','backupRetentionPreview']:['home','stock','history','reports','ownReimbursements','photoList'];
    if(!readOnly(env)||row?.active!==1||!reads.includes(action))return json(503,{error:'Operações reais bloqueadas.'},allowed);
    // Existing service and photo authorization still enforce the individual profile.
   }
   if(['pushConfig','pushDevices','pushSubscribe','pushRevoke'].includes(action)){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    const enabled=env.ENABLE_PRODUCTION_PUSH_REGISTRATION==='true';
    const devices=globalThis.EstoquePushDevices.create({db,principal,row,enabled,deliveryGeneration:globalThis.EstoquePushDelivery.generation(env),publicKey:env.PUSH_VAPID_PUBLIC_KEY});
    return json(200,await devices.execute(action,input),allowed);
   }
   if(action==='backupRetentionPreview'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    if(env.ENABLE_PRODUCTION_RETENTION_PREVIEW!=='true')return json(503,{error:'Simulação de retenção ainda desativada no servidor.'},allowed);
    const result=await globalThis.EstoqueBackupRetention.preview(env.STOCK_BACKUPS);
    const live=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(principal.subject).first();
    if(live?.role!=='admin'||live.active!==1||live.revision!==row.revision)return json(403,{error:'Perfil alterado; entre novamente.'},allowed);
    return json(200,result,allowed);
   }
   if(action==='recoveryBackup'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    // One D1 batch: obtain a consistent point-in-time view of the three tables.
    const [stock,accounts,media]=await db.batch([
     db.prepare('SELECT revision,payload FROM stock_state WHERE id=1'),
     db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY subject LIMIT 1001'),
     db.prepare('SELECT id,product_id AS productId,version,jpeg,actor,date FROM stock_photo_events ORDER BY seq')
    ]);
    check([stock,accounts,media].every(x=>x.success)&&stock.results.length===1&&accounts.results.length<=1000,'Cópia incompleta.');
    const s=stock.results[0],state=JSON.parse(s.payload),replay=globalThis.EstoqueFIFO.replay(state);
    const photos={format:'estoque-producao-fotos-v1',events:media.results};
    globalThis.EstoquePhoto.validateArchive(photos,photos.format);
    check(photos.events.every(e=>replay.products.some(p=>p.id===e.productId)),'Foto sem produto correspondente.');
    check(accounts.results.some(u=>u.subject===principal.subject&&u.role==='admin'&&u.active===1&&u.revision===row.revision),'Perfil alterado durante conferência.');
    return json(200,{format:'estoque-producao-recuperacao-v1',stock:{format:'estoque-producao-estoque-v1',revision:s.revision,state},users:accounts.results.map(u=>({...u,permissions:JSON.parse(u.permissions)})),photos},allowed);
   }
   if(action==='users'||action==='saveUser'){
    if(!admin)return json(403,{error:'Acesso administrativo necessário.'},allowed);
    if(action==='users'){
     const rows=await db.prepare("SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users ORDER BY username LIMIT 100").all();
     return json(200,{users:rows.results.map(u=>({...u,active:u.active===1,reimbursable:u.reimbursable===1,permissions:JSON.parse(u.permissions)}))},allowed);
    }
    const target=input.targetSubject;
    check(typeof target==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(target)&&target!==principal.subject,'Identidade inválida.');
    check(typeof input.active==='boolean'&&typeof input.reimbursable==='boolean','Perfil inválido.');
    const flags=Object.fromEntries(['estoque','historico','compras','relatorios'].map(f=>[f,input.flags?.[f]===true]));
    if(flags.compras)flags.estoque=true;
    const old=await db.prepare('SELECT subject,username,role,active,reimbursable,permissions,revision FROM stock_users WHERE subject=?').bind(target).first();
    let result;
    if(old){
     check(old.role==='usuario'&&Number.isSafeInteger(input.expectedRevision)&&input.expectedRevision===old.revision,'Cadastro protegido ou desatualizado.');
     result=await db.prepare("UPDATE stock_users SET active=?,reimbursable=?,permissions=?,revision=revision+1 WHERE subject=? AND revision=? AND role='usuario' AND EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?)").bind(+input.active,+input.reimbursable,JSON.stringify(flags),target,old.revision,principal.subject,row.revision).run();
    }else{
     const name=input.displayName;
     check(typeof name==='string'&&name.trim().length>=2&&name.trim().length<=80&&!/[\u0000-\u001f\u007f]/.test(name)&&input.expectedRevision===undefined,'Nome ou revisão inválida.');
     result=await db.prepare("INSERT INTO stock_users(subject,username,role,active,reimbursable,permissions,revision) SELECT ?,?,'usuario',?,?,?,0 WHERE EXISTS(SELECT 1 FROM stock_users WHERE subject=? AND role='admin' AND active=1 AND revision=?) ON CONFLICT DO NOTHING").bind(target,name.trim(),+input.active,+input.reimbursable,JSON.stringify(flags),principal.subject,row.revision).run();
    }
    check(result.success&&result.meta?.changes===1,'Cadastro não confirmado. Atualize a lista.');
    return json(200,{ok:true},allowed);
   }
   if(['photoList','photoSave','photoBackup'].includes(action)){
    if(!row||row.active!==1||(!admin&&(action!=='photoList'||!(JSON.parse(row.permissions).estoque===true||JSON.parse(row.permissions).compras===true))))return json(403,{error:'Acesso às fotos não autorizado.'},allowed);
    const photos=globalThis.EstoquePhoto.create({db,principal,today,store,fixture:{assertFiction:state=>globalThis.EstoqueFIFO.replay(state)},format:'estoque-producao-fotos-v1'});
    return json(200,await photos.execute(action,input),allowed);
   }
   const service=globalThis.EstoqueService.create({verifySession:async()=>principal,store,today,includeLegacyReports:true});
   const result=await service.execute(token,action,input);
   return json(200,action==='backup'?{...result,format:'estoque-producao-estoque-v1'}:result,allowed);
  }catch{return json(400,{error:'Operação recusada. Confira arquivo, permissão, revisão e saldo.'},allowed)}
 }};
}
export default createProduction();

