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
