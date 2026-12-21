'use strict';
const $=id=>document.getElementById(id),api='https://controle-estoque-api-producao.cb-souza03.workers.dev/api/stock',client='813189699634-20sv95g6mqmlhtf5ahv2pplunvql7svg.apps.googleusercontent.com';
const C=globalThis.EstoqueCatalog,F=globalThis.EstoqueFIFO,Images=globalThis.EstoqueImages,Photo=globalThis.EstoquePhotoClient;
let token=null,profile=null,products=[],revision=null,photos=new Map(),cart=new Map(),editing=null,editorRevision=null,busy=false,epoch=0,pending=null,staff=[],settleItems=[],verifiedEmail=null,drive=null,driveTimer=null,writable=false;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const status=s=>{$('status').textContent=s},qty=n=>Number(n/1000).toLocaleString('pt-BR',{maximumFractionDigits:3}),brl=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const admin=()=>profile?.active&&profile.role==='admin',can=f=>profile?.active&&(admin()||profile.permissions?.[f]===true||f==='estoque'&&profile.permissions?.compras===true);
const key=()=> 'estoque.production.pending.v1.'+profile.subject;
const purchaseCart=new Map();let invoiceProtection=false,sharedAliases=null,aliasRevision=null,purchaseImportLines=[],purchaseImportBusy=false,purchaseImportGeneration=0;
const canEntry=()=>writable&&!!(admin()||can('compras'))&&!!can('estoque');
function persist(){if(pending)sessionStorage.setItem(key(),JSON.stringify(pending));else sessionStorage.removeItem(key())}
function scaled(value,factor,min=0){const n=Number(value),v=Math.round(n*factor);if(String(value).trim()===''||!Number.isFinite(n)||!Number.isSafeInteger(v)||v<min||Math.abs(n*factor-v)>1e-6)throw Error('Quantidade ou valor inválido. Confira as casas decimais.');return v}
async function call(action,input={}){
 const credential=token,n=epoch;if(!credential)throw Error('Entre novamente com o Google.');
 const res=await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json'},body:JSON.stringify({action,input}),credentials:'omit',cache:'no-store',redirect:'error'});
 const data=await res.json().catch(()=>({}));if(n!==epoch)throw Error('Sessão alterada.');
 if(res.status===401){reset();throw Error('Sessão expirada. Entre novamente.')}
 if(!res.ok)throw Error((data.error||'Operação indisponível')+' (HTTP '+res.status+')');return data;
}
function reset(){resetPush();resetPreferences();$('search').value='';$('filter').value='todos';clearExport();$('navExport').hidden=true;resetNotices();clearHistory();$('stockAlert').hidden=true;$('stockAlertText').textContent='';$('stockAlertShopping').hidden=true;clearShopping();$('navShopping').hidden=true;clearFinance();$('navFinance').hidden=true;writable=false;verifiedEmail=null;stopDrive();stopScan();$('scanCode').value='';$('scanStatus').textContent='';epoch++;token=null;profile=null;renderDrive();products=[];revision=null;photos=new Map();cart=new Map();purchaseCart.clear();invoiceProtection=false;sharedAliases=null;aliasRevision=null;clearPurchaseImport();pending=null;editing=null;editorRevision=null;busy=false;staff=[];settleItems=[];$('userSelect').replaceChildren();$('settleSelect').replaceChildren();$('settlePanel').hidden=true;$('userSubject').value='';$('userName').value='';$('workspace').hidden=true;$('logout').hidden=true;$('locked').hidden=false;$('profile').textContent='';$('catalog').replaceChildren();$('cart').replaceChildren();$('query').textContent='';$('backupStatus').textContent='';$('retentionStatus').textContent='';$('retentionResult').replaceChildren();$('retentionResult').hidden=true;$('editor').hidden=true;$('entryPanel').hidden=true;clearEntryDraft();$('entryProduct').replaceChildren();$('photoFile').value='';$('photoCamera').value='';$('verifyFile').value='';renderPending()}
const pendingPanel=el('div',undefined,'note');pendingPanel.hidden=true;const pendingText=el('p'),retry=el('button','Repetir mesma solicitação'),discard=el('button','Descartar após conferir','secondary');pendingPanel.append(pendingText,retry,discard);$('status').after(pendingPanel);
function renderPending(){pendingPanel.hidden=!pending||!profile;pendingText.textContent=pending?'Existe uma operação sem confirmação ('+pending.action+'). Consulte o saldo/histórico antes de repetir ou descartar. Nenhuma nova gravação será iniciada.':'';retry.disabled=busy;discard.disabled=busy;updateEntryContext();renderPurchaseCart()}
function task(fn){return async()=>{if(busy)return;const n=epoch;busy=true;renderPending();try{await fn()}catch(e){if(n===epoch||!token)status(e.message)}finally{if(n===epoch){busy=false;renderPending()}}}}
async function sendPending(){if(!writable)throw Error('Modo somente leitura.');if(!pending)throw Error('Nenhuma solicitação pendente.');const refs=pending.invoiceRefs||[],requestId=pending.input.requestId,N=globalThis.EstoquePurchaseNfe;let markerWarning=false;const shared=!!pending.input.items?.some?.(item=>item.invoiceRef);if(shared){const capabilities=await call('stock',{invoiceProtection:true});if(capabilities.invoiceProtection!==1)throw Error('Servidor sem proteção compartilhada. A solicitação não foi reenviada.')}if(refs.length){if(pending.action!=='shopping')throw Error('Marcadores incompatíveis com a operação.');N.reserve(local(),refs,requestId)}const result=await call(pending.action,pending.input);if(result.ok!==true)throw Error('Operação não confirmada.');if(shared&&result.invoiceProtection!==1)throw Error('Servidor não confirmou a proteção fiscal. Confira o histórico antes de qualquer nova tentativa.');if(refs.length)try{N.confirmRefs(local(),refs,requestId)}catch{markerWarning=true}if(pending.action==='shopping'){purchaseCart.clear();clearPurchaseImport()}pending=null;persist();cart.clear();$('editor').hidden=true;$('entryPanel').hidden=true;clearEntryDraft();renderPending();status(markerWarning?'Operação confirmada. Não foi possível atualizar os marcadores locais da nota; confira o histórico antes de reimportar.':'Operação confirmada pelo servidor.');try{await refresh()}catch{status('Operação confirmada. Atualize para consultar o saldo.'+(markerWarning?' Confira também os marcadores da nota.':''))}}
async function write(action,input,question,invoiceRefs=[]){if(!writable)throw Error('Modo somente leitura.');if(pending)throw Error('Confira a solicitação anterior antes de gravar.');if(!confirm(question))return;pending={action,input:{...input,requestId:crypto.randomUUID()},...(invoiceRefs.length?{invoiceRefs:[...invoiceRefs]}:{})};try{persist()}catch{pending=null;throw Error('Não foi possível guardar a identificação da operação. Nenhuma solicitação enviada.')}renderPending();await sendPending()}
retry.onclick=task(sendPending);discard.onclick=task(async()=>{if(!pending||!confirm('Confirme somente após conferir o saldo e o histórico. Descartar não desfaz uma operação já gravada.'))return;if(pending.action==='shopping')purchaseCart.clear();pending=null;persist();cart.clear();render();status('Solicitação descartada localmente. Nenhum registro apagado.')});
function openPanel(id){clearExport();stopScan();if(id!=='stockPanel')clearPurchaseImport();for(const p of ['stockPanel','historyPanel','backupPanel','usersPanel','financePanel','shoppingPanel','exportPanel','preferencesPanel'])$(p).hidden=p!==id;$('editor').hidden=true;$('entryPanel').hidden=true;for(const [panel,nav] of Object.entries({stockPanel:'navStock',historyPanel:'navHistory',backupPanel:'navBackup',usersPanel:'navUsers',financePanel:'navFinance',shoppingPanel:'navShopping',exportPanel:'navExport',preferencesPanel:'navPreferences'})){if(panel===id)$(nav).setAttribute('aria-current','page');else $(nav).removeAttribute('aria-current')}}
async function refresh(){if(!can('estoque'))return;const data=await call('stock',{invoiceProtection:true,invoiceAliases:true});receiveAliases(data);invoiceProtection=data.invoiceProtection===1;if(!Array.isArray(data.products))throw Error('Catálogo inválido.');products=data.products;revision=data.revision??null;try{const p=await call('photoList');photos=new Map(p.items.map(x=>[x.productId,{version:x.version,src:Photo.url(x.jpeg)}]))}catch{photos=new Map();status('Estoque consultado; fotos privadas indisponíveis.')}render()}
function image(p){const n=el('img'),custom=photos.get(p.id)?.src,standard=Images.choose(p).src;n.alt=p.name;n.loading='lazy';n.src=custom||(standard.startsWith('product-images/')?'../interface/'+standard:standard);n.onerror=()=>{n.onerror=null;n.src=Images.choose({name:'',category:''}).src};return n}
function render(){
 const active=products.filter(p=>p.active);$('totals').textContent=active.length+' produtos ativos · '+C.totalsByUnit(active).map(([u,n])=>qty(n)+' '+u).join(' · ');
 const critical=active.filter(p=>['faltando','muito-baixo'].includes(C.classify(p)));$('stockAlert').hidden=!critical.length;$('stockAlertText').textContent=critical.length+' produto(s) em situação crítica: '+critical.filter(p=>C.classify(p)==='faltando').length+' em falta.';$('stockAlertShopping').hidden=!admin();
 const target=$('catalog');target.replaceChildren();
 for(const [name,items] of C.groups($('filter').value==='critico'?C.filter(critical,$('search').value,'todos'):C.filter(products,$('search').value,$('filter').value))){target.append(el('h3',name));const grid=el('div',undefined,'grid');for(const p of items){const s=C.classify(p),box=el('article',undefined,'item '+s);box.append(image(p),el('strong',p.name),el('span',qty(p.quantity)+' '+p.unit),el('small',C.labels[s]+(p.active?'':' · Inativo')),el('small','Mín. '+qty(p.min)+' · Ideal '+qty(p.ideal)));if(admin()&&typeof p.cost==='number')box.append(el('small','Valor: '+brl(p.cost)));if(writable&&p.active&&p.quantity>0){const b=el('button','Adicionar retirada');b.disabled=!!pending;b.onclick=()=>{if(pending)return;const v=prompt('Quantidade de '+p.name+' em '+p.unit+':',String(Math.min(1,p.quantity/1000)));if(v===null)return;try{const n=scaled(v,1000,1),next=(cart.get(p.id)||0)+n;if(next>p.quantity)throw Error('Quantidade superior ao saldo.');cart.set(p.id,next);renderCart()}catch(e){status(e.message)}};box.append(b)}if(canEntry()&&p.active){const b=el('button','Registrar entrada','secondary');b.disabled=!!pending;b.onclick=()=>openEntryFor(p.id);box.append(b)}if(writable&&admin()){const b=el('button','Editar','secondary');b.onclick=()=>openEditor(p);box.append(b)}grid.append(box)}target.append(grid)}
 const selected=$('entryProduct').value;$('entryProduct').replaceChildren(new Option('Selecione um produto',''),...active.map(p=>new Option(p.name+' ('+p.unit+')',p.id)));if(active.some(p=>p.id===selected))$('entryProduct').value=selected;else clearEntryDraft();updateEntryContext();renderCart();renderPurchaseCart();
}
function scanStatus(s){$('scanStatus').textContent=s}
const scanner=globalThis.EstoqueScanner.create({video:$('scanVideo'),onCode:code=>{$('scanVideo').hidden=true;$('scanCode').value=code;addScan()},onStatus:scanStatus});
function stopScan(){scanner.stop();$('scanVideo').hidden=true}
function addScan(){stopScan();if(!writable||busy||pending||!can('estoque')||$('stockPanel').hidden)return;
 const code=$('scanCode').value.trim();
 if(!code){scanStatus('Informe um código.');return}
 const matches=products.filter(p=>p.active&&String(p.barcode||'').trim()===code);
 if(matches.length!==1){scanStatus(matches.length?'Código duplicado. Confira os cadastros.':'Código não cadastrado.');return}
 const p=matches[0],remaining=p.quantity-(cart.get(p.id)||0);
 if(remaining<=0){scanStatus('Saldo disponível insuficiente.');return}
 const v=prompt('Quantidade de '+p.name+' em '+p.unit+':',String(Math.min(1,remaining/1000)));if(v===null)return;
 try{const n=scaled(v,1000,1);if(n>remaining)throw Error('Quantidade superior ao saldo.');cart.set(p.id,(cart.get(p.id)||0)+n);renderCart();$('scanCode').value='';scanStatus(p.name+' adicionado ao carrinho. Confirme a retirada para gravar.')}catch(e){scanStatus(e.message)}
}
$('scanAdd').onclick=addScan;$('scanCode').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addScan()}};
$('scanStart').onclick=async()=>{if(!writable||busy||pending||!can('estoque')||$('stockPanel').hidden)return;$('scanVideo').hidden=false;await scanner.start();$('scanVideo').hidden=true};
$('scanStop').onclick=()=>{stopScan();scanStatus('Câmera encerrada.')};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopScan()});
window.addEventListener('pagehide',stopScan);
function renderCart(){const t=$('cart');t.replaceChildren();$('cartPanel').hidden=!cart.size;for(const [id,q] of cart){const p=products.find(x=>x.id===id),row=el('div',undefined,'row'),b=el('button','Remover','secondary');row.append(el('span',(p?.name||id)+' · '+qty(q)+' '+(p?.unit||'')),b);b.disabled=!!pending;b.onclick=()=>{cart.delete(id);renderCart()};t.append(row)}$('withdraw').disabled=!!pending;$('clearCart').disabled=!!pending}
$('withdraw').onclick=task(async()=>{const items=Array.from(cart,([productId,quantity])=>({productId,quantity}));if(!items.length||items.length>100||items.some(x=>!products.some(p=>p.active&&p.id===x.productId&&p.quantity>=x.quantity)))throw Error('Confira as quantidades e os saldos.');await write('withdrawBatch',{items},'Confirmar retirada de '+items.length+' produto(s)?')});
$('clearCart').onclick=()=>{if(!pending){cart.clear();renderCart()}};
function openEditor(p){if(!writable||!admin()||!Number.isSafeInteger(revision))return;editing=p?.id||null;editorRevision=revision;$('editorTitle').textContent=p?'Editar produto':'Novo produto';for(const [id,v] of Object.entries({name:p?.name||'',category:p?.category||'',unit:p?.unit||'un',barcode:p?.barcode||'',min:(p?.min||0)/1000,ideal:(p?.ideal||0)/1000}))$(id).value=v;$('imageKey').replaceChildren(new Option('Automática',''),...Images.gallery().map(m=>new Option(m.key.replace(/^foto_/,'').replaceAll('_',' '),m.key)));$('imageKey').value=p?.imageKey||'';$('photoPanel').hidden=!editing;$('photoFile').value='';$('photoCamera').value='';$('editor').hidden=false;$('editor').scrollIntoView({block:'start'})}
$('saveProduct').onclick=task(async()=>{if(!admin()||$('editor').hidden)throw Error('Cadastro indisponível.');const input={...(editing?{productId:editing}:{}),expectedRevision:editorRevision,name:$('name').value.trim(),category:$('category').value.trim(),unit:$('unit').value.trim(),barcode:$('barcode').value.trim(),min:scaled($('min').value,1000),ideal:scaled($('ideal').value,1000),imageKey:$('imageKey').value};if(!input.name||!input.unit||input.ideal&&input.ideal<input.min)throw Error('Confira nome, unidade e limites.');await write('productEdit',input,'Salvar cadastro sem alterar o saldo?')});
$('newProduct').onclick=()=>openEditor(null);$('closeEditor').onclick=()=>{$('editor').hidden=true};function clearEntryDraft(){$('entryProduct').value='';$('entryQty').value='';$('entryPrice').value='';$('entryContext').textContent='';$('entryPreview').textContent='';$('saveEntry').disabled=true;}
function entrySuggestions(p){
 const target=p&&[p.min,p.ideal,p.quantity].every(n=>Number.isSafeInteger(n)&&n>=0)?Math.max(p.min,p.ideal):0;
 const amount=target>0?Math.max(0,target-p.quantity):0;
 const last=p?.lastPurchase;
 const price=admin()&&last&&Number.isSafeInteger(last.unitCents)&&last.unitCents>0&&/^\d{4}-\d{2}-\d{2}$/.test(last.date)&&['legacy','current'].includes(last.source)?last:null;
 return {amount,price};
}
function updateEntryContext(){
 const p=products.find(p=>p.active&&p.id===$('entryProduct').value);
 $('entryContext').textContent=p?p.name+' · Saldo atual: '+qty(p.quantity)+' '+p.unit:'Selecione o produto para registrar uma entrada.';
 $('saveEntry').disabled=true;$('addPurchase').disabled=true;$('entryPreview').textContent='';
 $('addPurchase').textContent=p&&purchaseCart.has(p.id)?'Atualizar item da compra':'Adicionar à compra';
 const {amount,price}=entrySuggestions(p),available=!!p&&canEntry()&&!pending&&!busy;
 $('entrySuggestions').hidden=!available||(!amount&&!price);
 $('entrySuggestQty').hidden=!amount;$('entrySuggestQty').disabled=!available;
 $('entrySuggestQty').textContent=amount?'Usar reposição: '+qty(amount)+' '+p.unit:'Usar reposição';
 $('entrySuggestPrice').hidden=!price;$('entrySuggestPrice').disabled=!available;
 $('entrySuggestPrice').textContent=price?'Usar último preço: '+brl(price.unitCents)+' ('+price.date.split('-').reverse().join('/')+')':'Usar último preço';
 if(!available)return;
 try{
  const q=scaled($('entryQty').value,1000,1),price=scaled($('entryPrice').value,100);
  const total=q*price,next=p.quantity+q;
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(next))throw Error('Quantidade ou custo excede a precisão.');
  $('entryPreview').textContent='Custo total: '+brl(Math.round(total/1000))+' · Novo saldo estimado: '+qty(next)+' '+p.unit;
  $('saveEntry').disabled=purchaseCart.size>0;$('addPurchase').disabled=false;
 }catch(e){if($('entryQty').value&&$('entryPrice').value)$('entryPreview').textContent=e.message}
}
function openEntryFor(id=''){
 if(!canEntry()||busy||pending||$('stockPanel').hidden)return;
 const p=products.find(p=>p.active&&p.id===id);
 clearEntryDraft();$('editor').hidden=true;
 if(p)$('entryProduct').value=p.id;
 updateEntryContext();$('entryPanel').hidden=false;$('entryPanel').scrollIntoView({block:'start'});
 (p?$('entryQty'):$('entryProduct')).focus();
}
$('entrySuggestQty').onclick=()=>{if(!canEntry()||busy||pending||$('entryPanel').hidden)return;const {amount}=entrySuggestions(products.find(p=>p.active&&p.id===$('entryProduct').value));if(amount>0){$('entryQty').value=String(amount/1000);updateEntryContext()}};
$('entrySuggestPrice').onclick=()=>{if(!canEntry()||busy||pending||$('entryPanel').hidden)return;const {price}=entrySuggestions(products.find(p=>p.active&&p.id===$('entryProduct').value));if(price){$('entryPrice').value=String(price.unitCents/100);updateEntryContext()}};
$('entryQty').oninput=updateEntryContext;$('entryPrice').oninput=updateEntryContext;
$('entryProduct').onchange=()=>{$('entryQty').value='';$('entryPrice').value='';updateEntryContext()};
$('openEntry').onclick=()=>openEntryFor();$('closeEntry').onclick=()=>{$('entryPanel').hidden=true;clearEntryDraft();updateEntryContext()};
function purchaseItems(){
 const items=[...purchaseCart.values()];let total=0;
 for(const item of items){
  const p=products.find(p=>p.active&&p.id===item.productId);
  if(!p||p.unit!==item.unit||!Number.isSafeInteger(p.quantity+item.quantity)||!Number.isSafeInteger(item.quantity*item.unitCents))throw Error('Confira os produtos e as unidades da compra.');
  total+=Math.round(item.quantity*item.unitCents/1000);
  if(!Number.isSafeInteger(total))throw Error('Custo excede a precisão.');
 }
 return {items:items.map(({productId,quantity,unitCents,invoiceRef})=>({productId,quantity,unitCents,...(invoiceProtection&&invoiceRef?{invoiceRef}:{})})),total};
}
function renderPurchaseCart(){
 $('purchaseImport').hidden=!canEntry();$('purchaseImport').disabled=busy||!!pending||purchaseImportBusy;
 $('purchaseImportAdd').disabled=busy||!!pending||!canEntry()||!purchaseImportLines.some(x=>x.selected&&x.productId);
 const list=$('purchaseRows'),visible=!!canEntry()&&purchaseCart.size>0,locked=!!pending||busy;
 $('purchasePanel').hidden=!visible;list.replaceChildren();$('purchaseConfirm').disabled=true;$('purchaseClear').disabled=locked;
 if(!visible){$('purchaseSummary').textContent='';return}
 for(const item of purchaseCart.values()){
  const p=products.find(p=>p.id===item.productId),row=el('div',undefined,'row'),remove=el('button','Remover','secondary'),edit=el('button','Editar compra','secondary');
  row.append(el('span',(p?.name||item.productId)+' · '+qty(item.quantity)+' '+item.unit+' · '+brl(Math.round(item.quantity*item.unitCents/1000))),edit,remove);
  edit.disabled=remove.disabled=locked;
  edit.onclick=()=>{if(!canEntry()||busy||pending)return;openEntryFor(item.productId);$('entryQty').value=String(item.quantity/1000);$('entryPrice').value=String(item.unitCents/100);updateEntryContext()};
  remove.onclick=()=>{if(!canEntry()||busy||pending)return;purchaseCart.delete(item.productId);renderPurchaseCart();updateEntryContext()};list.append(row);
 }
 try{const {items,total}=purchaseItems();$('purchaseSummary').textContent=items.length+' produto(s) · Total: '+brl(total);$('purchaseConfirm').disabled=locked}
 catch(e){$('purchaseSummary').textContent=e.message}
}
$('addPurchase').onclick=()=>{
 if(!canEntry()||busy||pending||$('entryPanel').hidden)return;
 try{
  const productId=$('entryProduct').value,p=products.find(p=>p.active&&p.id===productId);
  if(!p)throw Error('Escolha um produto ativo.');
  const quantity=scaled($('entryQty').value,1000,1),unitCents=scaled($('entryPrice').value,100);
  if(!Number.isSafeInteger(quantity*unitCents)||!Number.isSafeInteger(p.quantity+quantity))throw Error('Quantidade ou custo excede a precisão.');
  if(!purchaseCart.has(productId)&&purchaseCart.size>=100)throw Error('Limite de 100 produtos por compra.');
  const invoiceRef=purchaseCart.get(productId)?.invoiceRef;purchaseCart.set(productId,{productId,quantity,unitCents,unit:p.unit,...(invoiceRef?{invoiceRef}:{})});clearEntryDraft();$('entryPanel').hidden=true;updateEntryContext();renderPurchaseCart();status('Produto incluído na compra. Nenhuma entrada registrada ainda.');
 }catch(e){status(e.message)}
};
$('purchaseClear').onclick=()=>{if(canEntry()&&!busy&&!pending&&confirm('Limpar os itens ainda não registrados?')){purchaseCart.clear();renderPurchaseCart();updateEntryContext()}};
function clearPurchaseImport(){
 $('purchasePdfReview').hidden=true;$('purchasePdfText').textContent='';$('purchasePdfMatches').replaceChildren();$('purchasePdfStatus').textContent='';
 purchaseImportGeneration++;purchaseImportBusy=false;purchaseImportLines=[];$('purchaseXml').value='';$('purchaseImportReview').hidden=true;$('purchaseImportRows').replaceChildren();$('purchaseImportSummary').textContent='';$('purchaseImportAdd').disabled=true;
}
function receiveAliases(data){
 const value=data.invoiceAliases;
 if(value===undefined){sharedAliases=null;aliasRevision=null;return}
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>1000||Object.entries(value).some(([k,v])=>!/^[a-f0-9]{64}$/.test(k)||typeof v!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(v)))throw Error('Associações compartilhadas inválidas.');
 sharedAliases=value;aliasRevision=data.revision??null;
}
function currentAliases(){return sharedAliases??globalThis.EstoquePurchaseNfe.readAliases(local(),prefKey)}
async function changeAlias(line,p,lines,choices){
 const n=epoch,g=purchaseImportGeneration,N=globalThis.EstoquePurchaseNfe;
 if(sharedAliases===null){
  if(p)N.saveAlias(local(),prefKey,line,p,products);else N.removeAlias(local(),prefKey,line.aliasRef);
  showPurchaseImport(lines,choices);return;
 }
 purchaseImportBusy=true;renderPurchaseCart();
 try{
  const data=await call('invoiceAlias',{ref:line.aliasRef,productId:p?.id??null,previous:sharedAliases[line.aliasRef]??null,expectedRevision:aliasRevision,unit:line.unit,barcode:line.barcode});
  if(n!==epoch||g!==purchaseImportGeneration)return;
  if(data.ok!==true||data.invoiceAliases===undefined)throw Error('Associação não confirmada.');
  receiveAliases(data);showPurchaseImport(lines,choices);status('Associação compartilhada atualizada.');
 }finally{if(n===epoch&&g===purchaseImportGeneration){purchaseImportBusy=false;renderPurchaseCart()}}
}
function showPurchaseImport(lines,selections=null){
 $('purchaseProtection').textContent=invoiceProtection?'Proteção compartilhada pelo servidor nas novas compras XML; confira também o histórico anterior.':'Proteção apenas neste navegador: servidor ainda não anuncia suporte compartilhado.';
 const N=globalThis.EstoquePurchaseNfe,ledger=N.readLedger(local()),aliases=currentAliases(),cartRefs=new Set([...purchaseCart.values()].map(x=>x.invoiceRef).filter(Boolean));
 $('purchaseAliasScope').textContent=sharedAliases!==null?'Associações compartilhadas. As associações locais antigas permanecem salvas, mas precisam ser reconfirmadas para compartilhar.':'Associações salvas apenas neste navegador.';
 const rows=lines.map(line=>{const m=N.match(line,products,aliases);return {line,productId:m.product?.id||null,reason:m.reason,canLearn:m.canLearn,learned:m.learned,selected:false}});
 const counts=new Map();for(const row of rows)if(row.productId)counts.set(row.productId,(counts.get(row.productId)||0)+1);
 purchaseImportLines=rows;
 const target=$('purchaseImportRows');target.replaceChildren();
 for(const row of rows){
  const {line}=row;const box=el('div',undefined,'note');let reason=row.reason;
  if(row.productId&&counts.get(row.productId)>1){reason='Produto repetido na nota; confira manualmente';row.productId=null}
  if(row.productId&&purchaseCart.has(row.productId)){reason='Produto já está no carrinho; confira manualmente';row.productId=null}
  if(line.review){reason='Quantidade, custo ou ajustes da nota exigem conferência manual';row.productId=null}if(ledger[line.ref]){reason=ledger[line.ref].state==='confirmed'?'Item já registrado neste navegador':'Envio anterior pendente ou incerto neste navegador; confira o histórico';row.productId=null}else if(cartRefs.has(line.ref)){reason='Item da nota já está no carrinho';row.productId=null}
  row.selected=!!row.productId&&(!selections||!selections.has(line.ref)||selections.get(line.ref));
  const choice=el('label'),check=el('input');check.type='checkbox';check.checked=row.selected;check.disabled=!row.productId;choice.append(check,el('span',line.name+' · '+line.rawQuantity+' '+line.unit));
  const p=products.find(p=>p.id===row.productId);box.append(choice,el('p','Valor unitário informado: R$ '+line.rawPrice+' · Total do item: R$ '+line.rawTotal),el('small',p?'Cadastro: '+p.name+' · '+reason:reason));
  check.onchange=()=>{row.selected=check.checked;renderPurchaseCart()};
  const canAssociate=admin()&&(sharedAliases!==null||prefKey)&&!line.review&&!ledger[line.ref]&&!cartRefs.has(line.ref)&&row.canLearn;
  if(canAssociate){
   const options=products.filter(p=>N.compatible(line,p)&&!purchaseCart.has(p.id)&&!counts.has(p.id));
   if(options.length){
    const label=el('label','Associar a um produto existente'),select=el('select'),save=el('button','Memorizar associação','secondary');
    select.append(new Option('Selecione o produto',''));for(const p of options)select.append(new Option(p.name+' · '+p.unit,p.id));label.append(select);save.disabled=true;select.onchange=()=>{save.disabled=!select.value};
    save.onclick=async()=>{if(!admin()||!canEntry()||pending||busy||purchaseImportBusy||$('purchaseImportReview').hidden)return;try{
     const p=products.find(x=>x.id===select.value);if(!p||!options.some(x=>x.id===p.id)||purchaseCart.has(p.id))throw Error('Produto indisponível.');
     if(!confirm('Associar "'+line.name+'" a "'+p.name+'" para futuras notas deste fornecedor'+(sharedAliases!==null?', em todos os dispositivos?':', neste navegador?')))return;
     const choices=new Map(purchaseImportLines.map(x=>[x.line.ref,x.selected]));choices.set(line.ref,true);await changeAlias(line,p,lines,choices);
    }catch(e){status(e.message)}};
    box.append(label,save);
   }
  }
  if(admin()&&row.learned&&!ledger[line.ref]&&!cartRefs.has(line.ref)){
   const forget=el('button','Remover associação','secondary');
   forget.onclick=async()=>{if(!admin()||!canEntry()||pending||busy||purchaseImportBusy||$('purchaseImportReview').hidden)return;try{
    if(!confirm('Remover esta associação'+(sharedAliases!==null?' compartilhada':' local')+'?'))return;await changeAlias(line,null,lines,new Map(purchaseImportLines.map(x=>[x.line.ref,x.selected])));
   }catch(e){status(e.message)}};box.append(forget);
  }
  target.append(box);
 }
 $('purchaseImportSummary').textContent=rows.length+' item(ns) lido(s) · '+rows.filter(x=>x.productId).length+' disponível(is) para adicionar.';
 $('purchaseImportReview').hidden=false;renderPurchaseCart();$('purchaseImportReview').scrollIntoView({block:'start'});
}
function showPurchasePdf(lines,kind='PDF'){
 $('purchaseDocumentTitle').textContent='Conferir nota '+kind;
 const matches=globalThis.EstoquePurchasePdf.candidates(lines,products),target=$('purchasePdfMatches');
 target.replaceChildren();$('purchasePdfText').textContent=lines.join('\n');
 for(const match of matches){
  const p=products.find(p=>p.active&&p.id===match.productId);if(!p)continue;
  const box=el('div',undefined,'note'),b=el('button','Conferir e adicionar produto','secondary');
  box.append(el('strong',p.name),el('p',match.lines.join(' · ')),b);
  b.onclick=()=>{if(!canEntry()||pending||busy||$('purchasePdfReview').hidden||$('stockPanel').hidden)return;openEntryFor(p.id)};
  if(match.proposal){
   const v=match.proposal,use=el('button','Usar valores sugeridos','secondary');
   box.append(el('small','Sugestão para conferir: '+qty(v.quantity)+' '+p.unit+' × '+brl(v.unitCents)+' = '+brl(v.total)),use);
   use.onclick=()=>{if(!canEntry()||pending||busy||$('purchasePdfReview').hidden||$('stockPanel').hidden)return;openEntryFor(p.id);$('entryQty').value=String(v.quantity/1000);$('entryPrice').value=String(v.unitCents/100);updateEntryContext()};
  }
  target.append(box);
 }
 $('purchasePdfStatus').textContent=matches.length+' possível(is) produto(s) identificado(s). Nenhuma entrada registrada.';
 $('purchasePdfReview').hidden=false;$('purchasePdfReview').scrollIntoView({block:'start'});
}
$('purchasePdfClose').onclick=()=>{clearPurchaseImport();renderPurchaseCart()};
$('purchaseImport').onclick=()=>{if(canEntry()&&!busy&&!pending&&!purchaseImportBusy&&!$('stockPanel').hidden)$('purchaseXml').click()};
$('purchaseImportCancel').onclick=()=>{clearPurchaseImport();renderPurchaseCart()};
$('purchaseXml').onchange=async()=>{
 const file=$('purchaseXml').files[0];$('purchaseXml').value='';
 if(!file||!canEntry()||busy||pending||purchaseImportBusy||$('stockPanel').hidden)return;
 clearPurchaseImport();const n=epoch,g=purchaseImportGeneration;purchaseImportBusy=true;renderPurchaseCart();
 try{
  const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer()),signature=new TextDecoder().decode(bytes);
  if(n!==epoch||g!==purchaseImportGeneration||!canEntry()||pending||busy||$('stockPanel').hidden)return;
  if(/^%PDF-\d\.\d/.test(signature)){
   status('Extraindo texto do PDF...');
   const lines=await globalThis.EstoquePurchasePdf.extract(file);
   if(n!==epoch||g!==purchaseImportGeneration||!canEntry()||pending||busy||$('stockPanel').hidden)return;
   showPurchasePdf(lines);status('PDF lido. Confira os itens antes de registrar.');return;
  }
  if(globalThis.EstoquePurchasePdf.imageType(bytes)){
   status('Reconhecendo texto da foto no navegador...');
   const lines=await globalThis.EstoquePurchasePdf.extractImage(file);
   if(n!==epoch||g!==purchaseImportGeneration||!canEntry()||pending||busy||$('stockPanel').hidden)return;
   showPurchasePdf(lines,'fotografada');status('Imagem lida. Confira todos os valores com o original antes de registrar.');return;
  }
  if(file.size>2*1024*1024)throw Error('XML maior que 2 MB.');
  const raw=await file.text();
  if(n!==epoch||g!==purchaseImportGeneration||!canEntry()||pending||busy||$('stockPanel').hidden)return;
  const N=globalThis.EstoquePurchaseNfe,lines=N.parse(raw);const capabilities=await call('stock',{invoiceProtection:true,invoiceAliases:true});if(n!==epoch||g!==purchaseImportGeneration||!canEntry()||pending||busy||$('stockPanel').hidden)return;receiveAliases(capabilities);for(const line of lines){line.ref=await N.reference(line);line.aliasRef=await N.aliasReference(line);delete line.noteKey}if(n!==epoch||g!==purchaseImportGeneration||!canEntry()||pending||busy||$('stockPanel').hidden)return;showPurchaseImport(lines);
 }catch(e){if(n===epoch&&g===purchaseImportGeneration)status('Nota não importada: '+e.message)}
 finally{if(n===epoch&&g===purchaseImportGeneration){purchaseImportBusy=false;renderPurchaseCart()}}
};
$('purchaseImportAdd').onclick=()=>{
 if(!canEntry()||busy||pending||purchaseImportBusy||$('purchaseImportReview').hidden||$('stockPanel').hidden)return;
 try{
  const rows=purchaseImportLines.filter(x=>x.selected&&x.productId),staged=new Map(),ledger=globalThis.EstoquePurchaseNfe.readLedger(local()),cartRefs=new Set([...purchaseCart.values()].map(x=>x.invoiceRef).filter(Boolean));
  if(!rows.length)throw Error('Selecione ao menos um item.');
  for(const row of rows){
   const l=row.line,m=globalThis.EstoquePurchaseNfe.match(l,products,currentAliases()),p=m.product;
   if(!p||p.id!==row.productId||l.review||ledger[l.ref]||cartRefs.has(l.ref)||purchaseCart.has(p.id)||staged.has(p.id)||!Number.isSafeInteger(p.quantity+l.quantity))throw Error('Produto ou custo alterado. Confira a nota novamente.');
   staged.set(p.id,{productId:p.id,quantity:l.quantity,unitCents:l.unitCents,unit:p.unit,invoiceRef:l.ref});cartRefs.add(l.ref);
  }
  if(purchaseCart.size+staged.size>100)throw Error('Limite de 100 produtos por compra.');
  for(const [id,item] of staged)purchaseCart.set(id,item);
  clearPurchaseImport();renderPurchaseCart();updateEntryContext();status(staged.size+' item(ns) incluído(s) no carrinho para conferência. Nada foi registrado.');
 }catch(e){status(e.message)}
};
$('purchaseConfirm').onclick=task(async()=>{
 if(!canEntry()||$('stockPanel').hidden)throw Error('Compra indisponível.');
 const {items,total}=purchaseItems();if(!items.length||items.length>100)throw Error('Confira a compra.');
 const refs=[...purchaseCart.values()].map(x=>x.invoiceRef).filter(Boolean);if(refs.length){const ledger=globalThis.EstoquePurchaseNfe.readLedger(local());if(refs.some(ref=>ledger[ref]))throw Error('Item da nota já registrado ou pendente neste navegador. Confira o histórico.')}await write('shopping',{items},'Confirmar compra de '+items.length+' produto(s) por '+brl(total)+'?',refs);
});
$('saveEntry').onclick=task(async()=>{const productId=$('entryProduct').value,quantity=scaled($('entryQty').value,1000,1),unitCents=scaled($('entryPrice').value,100);if(!canEntry()||$('entryPanel').hidden||purchaseCart.size)throw Error('Entrada indisponível. Finalize a compra em andamento ou adicione o produto à lista.');const p=products.find(p=>p.active&&p.id===productId);if(!p)throw Error('Escolha um produto ativo.');if(!Number.isSafeInteger(quantity*unitCents)||!Number.isSafeInteger(p.quantity+quantity))throw Error('Quantidade ou custo excede a precisão.');await write(admin()?'manualEntry':'shopping',admin()?{productId,quantity,unitCents}:{items:[{productId,quantity,unitCents}]},'Confirmar entrada de '+qty(quantity)+' '+p.unit+' de '+p.name+' por '+brl(Math.round(quantity*unitCents/1000))+'?')});
$('photoFile').onchange=()=>{$('photoCamera').value=''};$('photoCamera').onchange=()=>{$('photoFile').value=''};
async function savePhoto(jpeg){if(!admin()||!editing||$('editor').hidden)throw Error('Escolha um produto existente.');await write('photoSave',{productId:editing,expectedVersion:photos.get(editing)?.version||0,jpeg},jpeg===null?'Restaurar imagem padrão preservando o histórico?':'Salvar fotografia deste produto?')}
$('savePhoto').onclick=task(async()=>savePhoto(await Photo.compress($('photoFile').files[0]||$('photoCamera').files[0])));$('restorePhoto').onclick=task(()=>savePhoto(null));
// All history rows are already scoped by the authenticated server.
const H=globalThis.EstoqueHistory;
let historyRows=[],historyPage=1,historyMonth=null;
function resetHistoryFilters(){
 for(const id of ['historySearch','historyType','historyActor','historyFrom','historyTo'])$(id).value='';
 $('historySort').value=prefs.historyOrder;historyPage=1;
}
function clearHistory(){
 historyRows=[];historyMonth=null;resetHistoryFilters();$('historyBody').hidden=true;
 $('historyType').replaceChildren(new Option('Todas',''));$('historyActor').replaceChildren(new Option('Todos',''));
 $('historyRows').replaceChildren();$('historyStatus').textContent='';$('historySummary').textContent='';$('historyPage').textContent='';
 $('historyPrev').disabled=true;$('historyNext').disabled=true;
}
function clearHistoryOutput(){
 clearHistory();$('query').textContent='';settleItems=[];$('settleSelect').replaceChildren();$('settlePanel').hidden=true;
}
function renderHistory(){
 if(!can('historico')||!historyMonth||historyMonth!==$('month').value)return;
 const target=$('historyRows');target.replaceChildren();
 try{
  const rows=H.filter(historyRows,{search:$('historySearch').value,type:$('historyType').value,actor:$('historyActor').value,from:$('historyFrom').value,to:$('historyTo').value,sort:$('historySort').value});
  const s=H.summary(rows),p=H.page(rows,historyPage);historyPage=p.current;
  $('historySummary').textContent=s.count+' de '+historyRows.length+' movimentações · '+s.entries+' entradas · '+s.exits+' saídas · Entradas: '+brl(s.purchases)+' · Saídas: '+brl(s.consumption)+(s.other?' · '+s.other+' outras':'');
  $('historyPage').textContent='Página '+p.current+' de '+p.pages;$('historyPrev').disabled=p.current===1;$('historyNext').disabled=p.current===p.pages;
  for(const r of p.items){
   const tr=el('tr'),values=[['Data',r.date.split('-').reverse().join('/')],['Tipo',r.type],['Produto',r.name],['Responsável',r.actor||'Não informado'],['Quantidade',qty(r.quantity)+(r.unit?' '+r.unit:'')],['Valor',brl(r.cost)]];
   for(const [label,value] of values){const td=el('td',value);td.dataset.label=label;if(label==='Tipo')td.className='history-type '+(r.type==='ENTRADA'?'entry':r.type==='SAIDA'?'exit':'');tr.append(td)}target.append(tr)
  }
  $('historyStatus').textContent=rows.length?'Competência consultada: '+historyMonth:'Nenhuma movimentação corresponde aos filtros.';
 }catch(e){$('historyStatus').textContent=e.message;$('historySummary').textContent='';$('historyPage').textContent='';$('historyPrev').disabled=true;$('historyNext').disabled=true}
}
async function loadHistory(){
 clearHistoryOutput();if(!can('historico'))return;
 const month=$('month').value,n=epoch;$('historyStatus').textContent='Consultando histórico...';
 try{
  const d=await call('history',{month});
  if(n!==epoch||!can('historico')||month!==$('month').value)return;
  historyRows=H.prepare(d.moves,products,month);historyMonth=month;
  const types=[...new Set(historyRows.map(x=>x.type))].sort(),actors=[...new Set(historyRows.map(x=>x.actor).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  $('historyType').append(...types.map(x=>new Option(x,x)));$('historyActor').append(...actors.map(x=>new Option(x,x)));
  for(const id of ['historyFrom','historyTo']){$(id).min=month+'-01';$(id).max=month+'-'+String(new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate()).padStart(2,'0')}
  $('historyBody').hidden=false;renderHistory();
 }catch(e){if(n===epoch&&can('historico'))$('historyStatus').textContent='Não foi possível consultar: '+e.message}
}
$('history').onclick=task(loadHistory);
$('historySearch').oninput=()=>{historyPage=1;renderHistory()};
for(const id of ['historyType','historyActor','historyFrom','historyTo','historySort'])$(id).onchange=()=>{historyPage=1;renderHistory()};
$('historyClear').onclick=()=>{resetHistoryFilters();renderHistory()};
$('historyPrev').onclick=()=>{historyPage--;renderHistory()};$('historyNext').onclick=()=>{historyPage++;renderHistory()};
$('month').onchange=clearHistoryOutput;
function reportLines(d){return ['Compras registradas: '+brl(d.purchases),'Consumo comercial: '+brl(d.businessConsumption),'Consumo reembolsável: '+brl(d.reimbursableConsumption),'Consumo pessoal: '+brl(d.personalConsumption),...(d.unclassifiedConsumption!==undefined?['Saídas sem finalidade identificada: '+brl(d.unclassifiedConsumption)]:[]),'Reembolsos recebidos: '+brl(d.reimbursementsReceived),'Reembolsos pendentes até o mês: '+brl(d.pendingReimbursements),'Entradas: '+d.entries+' · Saídas: '+d.exits,...(d.otherMovements?['Outras movimentações não classificadas: '+d.otherMovements]:[])].join('\n')}
$('reports').onclick=task(async()=>{clearHistoryOutput();if(!can('relatorios'))return;const month=$('month').value;const d=await call('reports',{month});if(month!==$('month').value)return;$('query').textContent='Competência: '+d.month+'\n\nAPÓS A MIGRAÇÃO\n'+reportLines(d)+(d.legacy?'\n\nHISTÓRICO ANTERIOR À MIGRAÇÃO\n'+reportLines(d.legacy)+'\n\nTotal de reembolsos pendentes: '+brl(d.pendingReimbursements+d.legacy.pendingReimbursements):'\nHistórico anterior ainda não incluído neste servidor.')});
async function loadReimbursements(){clearHistoryOutput();if(!(admin()||profile?.reimbursable))return;const d=await call('ownReimbursements');$('query').textContent=d.items.map(x=>x.date+' · '+x.status+' · '+brl(x.cost)).join('\n')||'Sem reembolsos.';const groups=new Map();for(const x of d.items.filter(x=>x.status==='PENDENTE')){const k=x.legacy?'g:'+x.groupId:'r:'+x.id;const prev=groups.get(k);groups.set(k,{input:x.legacy?{groupId:x.groupId}:{reimbursementId:x.id},cost:(prev?.cost||0)+x.cost,label:x.legacy?'Grupo anterior '+x.groupId:x.date+' · '+x.productId})}settleItems=[...groups.values()];$('settleSelect').replaceChildren(new Option('Selecione uma pendência',''),...settleItems.map((x,i)=>new Option(x.label+' · '+brl(x.cost),String(i))));$('settlePanel').hidden=!writable||!admin()||!settleItems.length}
$('reimbursements').onclick=task(loadReimbursements);
$('settlePay').onclick=task(async()=>{const value=$('settleSelect').value,item=settleItems[Number(value)];if(!admin()||!value||!item)throw Error('Selecione uma pendência.');await write('settle',item.input,'Registrar baixa de '+brl(item.cost)+' já pago? Não haverá transferência de dinheiro.');$('settlePanel').hidden=true;settleItems=[];await loadReimbursements()});
const userFlags={estoque:'userEstoque',historico:'userHistorico',compras:'userCompras',relatorios:'userRelatorios'};
function fillStaff(){const u=staff.find(x=>x.subject===$('userSelect').value);$('userSubject').value=u?.subject||'';$('userName').value=u?.username||'';$('userSubject').disabled=!!u;$('userName').disabled=!!u;$('userActive').checked=u?.active??true;$('userReimbursable').checked=u?.reimbursable??false;for(const [f,id] of Object.entries(userFlags))$(id).checked=u?.permissions?.[f]===true}
async function loadStaff(){if(!admin())throw Error('Acesso administrativo necessário.');const d=await call('users');staff=d.users.filter(x=>x.role==='usuario');$('userSelect').replaceChildren(new Option('Novo funcionário',''),...staff.map(u=>new Option(u.username+(u.active?'':' (inativo)'),u.subject)));fillStaff()}
$('navUsers').onclick=task(async()=>{openPanel('usersPanel');await loadStaff()});$('loadUsers').onclick=task(loadStaff);$('userSelect').onchange=fillStaff;
$('saveUser').onclick=task(async()=>{if(!writable||!admin()||pending)throw Error('Confira operações anteriores ou permissões.');const u=staff.find(x=>x.subject===$('userSelect').value),targetSubject=$('userSubject').value.trim(),displayName=$('userName').value.trim();if(!/^[A-Za-z0-9_-]{1,80}$/.test(targetSubject)||displayName.length<2)throw Error('Confira identificador e nome.');if(!confirm('Salvar as permissões deste funcionário?'))return;await call('saveUser',{targetSubject,displayName,...(u?{expectedRevision:u.revision}:{}),active:$('userActive').checked,reimbursable:$('userReimbursable').checked,flags:Object.fromEntries(Object.entries(userFlags).map(([f,id])=>[f,$(id).checked]))});status('Cadastro confirmado.');await loadStaff()});

const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
function validate(b){if(b?.format==='estoque-producao-recuperacao-v1'){globalThis.EstoqueRecoveryFormat.validate(b,{replay:F.replay,validatePhotos:p=>Photo.validateArchive({...p,format:'estoque-homologacao-fotos-v1'})});return 'recuperacao-completa'}if(b?.format==='estoque-producao-estoque-v1'){if(!Number.isSafeInteger(b.revision)||b.revision<0)throw Error('Revisão inválida.');F.replay(b.state);return 'estoque'}if(b?.format==='estoque-producao-fotos-v1'){Photo.validateArchive({...b,format:'estoque-homologacao-fotos-v1'});return 'fotos'}throw Error('Formato de backup desconhecido.')}
async function download(action){if(!admin())throw Error('Acesso administrativo necessário.');const b=await call(action),kind=validate(b),hash=await digest(JSON.stringify(b)),data=JSON.stringify({format:'estoque-producao-envelope-v1',hash,backup:b});const url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=el('a');a.href=url;a.download='estoque-producao-'+kind+'-'+new Date().toISOString().replaceAll(':','-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);$('backupStatus').textContent='Arquivo preparado. SHA-256: '+hash+'\nGuarde em local privado.'}
function retentionBytes(value){const units=['B','KiB','MiB','GiB','TiB'];let n=value,i=0;while(n>=1024&&i<units.length-1){n/=1024;i++}return n.toLocaleString('pt-BR',{maximumFractionDigits:2})+' '+units[i]}
$('retentionPreview').onclick=task(async()=>{
 if(!admin()||$('backupPanel').hidden)return;
 const n=epoch,target=$('retentionResult');target.replaceChildren();target.hidden=true;$('retentionStatus').textContent='Consultando cópias automáticas do R2...';
 try{
  const d=await call('backupRetentionPreview');if(n!==epoch||!admin()||$('backupPanel').hidden)return;
  const fields=['scanned','protected','retained','candidates','totalBytes','retainedBytes','candidateBytes','deleted'];
  if(d.mode!=='preview-only'||d.deleted!==0||fields.some(k=>!Number.isSafeInteger(d[k])||d[k]<0)||d.scanned!==d.protected+d.retained+d.candidates||d.totalBytes!==d.retainedBytes+d.candidateBytes)throw Error('Relatório de simulação inválido.');
  for(const [label,value] of [['Cópias analisadas',d.scanned],['Cópias mantidas',d.retained],['Cópias protegidas',d.protected],['Candidatas à revisão',d.candidates],['Espaço analisado',retentionBytes(d.totalBytes)],['Espaço candidato',retentionBytes(d.candidateBytes)],['Arquivos excluídos',d.deleted]]){const item=el('div',undefined,'finance-card');item.append(el('small',label),el('strong',String(value)));target.append(item)}
  target.hidden=false;$('retentionStatus').textContent='Simulação concluída. Nenhum arquivo excluído. A classificação usa metadados; não substitui teste de restauração.';
 }catch(e){if(n===epoch&&admin())$('retentionStatus').textContent=e.message}
});
$('backupStock').onclick=task(()=>download('backup'));$('backupFull').onclick=task(()=>download('recoveryBackup'));$('backupPhotos').onclick=task(()=>download('photoBackup'));$('verifyFile').onchange=task(async()=>{const f=$('verifyFile').files[0];if(!f||f.size>6000000)throw Error('Arquivo ausente ou grande demais.');const e=JSON.parse(await f.text());if(e.format!=='estoque-producao-envelope-v1'||await digest(JSON.stringify(e.backup))!==e.hash)throw Error('Hash do arquivo não confere.');const kind=validate(e.backup);$('backupStatus').textContent='Backup de '+kind+' íntegro e estrutura validada. Nenhum dado restaurado.'});
const driveEvery=300_000;
let driveWanted=false,driveLastAt=null,driveFirst=false,driveNext=0,driveWork=false,drivePaused=false;
function drivePrefs(){
 if(!admin()||!prefKey)return null;
 return prefKey+'.drive-auto.v1';
}
function rememberDrive(){
 const k=drivePrefs();if(!k)return;
 try{local()?.setItem(k,JSON.stringify({auto:driveWanted,first:driveWanted&&driveFirst,last:driveLastAt}))}catch{}
}
function readDrivePrefs(){
 const k=drivePrefs();
 if(!k)return;try{
  const saved=JSON.parse(local()?.getItem(k)??'null');
  driveWanted=saved?.auto===true;driveFirst=driveWanted&&saved?.first===true;
  driveLastAt=Number.isSafeInteger(saved?.last)&&saved.last>0&&saved.last<=Date.now()?saved.last:null;
 }catch{}
 renderDrive();
 if(driveWanted)driveStatus('Backup automático ativado. Reconecte o Drive para retomar nesta sessão.');
}
function renderDrive(){
 const allowed=!!admin()&&!!verifiedEmail,connected=allowed&&!!drive?.connected(),button=$('driveConnect');
 const label=connected?'Drive conectado':!allowed?'Drive desconectado':driveWork?'Conectando Drive…':driveWanted?'Reconectar Drive':'Conectar Drive';
 if(button.textContent!==label)button.textContent=label;
 button.dataset.connection=connected?'connected':'disconnected';
 button.title=connected?'Abrir opções de backup':allowed?'Conectar o Drive da conta administrativa':'Entre com a conta administrativa para conectar';
 button.hidden=!!profile&&!allowed;
 button.disabled=!allowed||driveWork;
 $('driveAuto').checked=driveWanted;
 $('driveAuto').disabled=driveWork;
 $('driveSend').disabled=!connected||driveWork;
 $('driveVerify').disabled=!connected||driveWork;
 $('driveDisconnect').disabled=!connected&&(!drive||!driveWork);
 $('driveLast').textContent=driveLastAt?'Última verificação concluída: '+new Date(driveLastAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' (Brasília)':'';
}
function stopDrive(){
 if(driveTimer!==null)clearInterval(driveTimer);
 driveTimer=null;drive?.disconnect();drive=null;driveWanted=false;driveLastAt=null;driveFirst=false;driveNext=0;driveWork=false;drivePaused=false;
 renderDrive();driveTopStatus('');driveStatus('Drive desconectado.');
}
function driveSetup(){if(!admin()||!verifiedEmail)throw Error('Administrador não identificado.');if(!drive){const email=verifiedEmail,auth=globalThis.EstoqueGoogleAuth.create({clientId:client,origin:'https://controle-estoque-2u3.pages.dev'});drive=globalThis.EstoqueProductionBackup.create({auth,call,digest,validate,approveAccount:a=>admin()&&verifiedEmail===email&&a.email.toLowerCase()===email.toLowerCase()})}return drive}
const driveStatus=s=>{$('driveStatus').textContent=s};
function driveTopStatus(s){
 const line=$('driveTopStatus');line.textContent=s;line.hidden=!s;
}
async function onDrive(operation){
 if(driveWork)return false;
 const d=driveSetup(),n=epoch;driveWork=true;renderDrive();
 try{await operation(d,()=>n===epoch&&d===drive&&!!admin());return n===epoch&&d===drive}
 catch(e){if(n===epoch&&d===drive)driveStatus(e.message);return false}
 finally{if(n===epoch&&d===drive){driveWork=false;renderDrive()}}
}
async function sendDrive(d,valid,initial){
 if(!valid()||!d.connected())throw Error('Conecte o Drive.');
 if(pending)throw Error('Confira a operação pendente antes do backup.');
 async function writeIfCurrent(){
  if(!valid()||!d.connected())throw Error('A conexão mudou.');
  if(pending)throw Error('Confira a operação pendente antes do backup.');
  return d.send({initial});
 }
 const k=drivePrefs();
 const r=k&&navigator.locks
  ?await navigator.locks.request(k,{ifAvailable:true},lock=>lock?writeIfCurrent():null)
  :await writeIfCurrent();
 if(!valid())return false;
 if(!r){driveStatus('Outra aba está verificando o backup. O app tentará de novo.');return false}
 driveLastAt=Date.now();rememberDrive();
 const saved=[r.stock,r.photos].some(x=>x.status==='saved');
 driveStatus(saved?'Backup conferido: estoque e fotos.':'Estoque e fotos sem mudanças. Nenhuma cópia duplicada.');
 return true;
}
function armDrive(){
 if(driveTimer===null)driveTimer=setInterval(maybeDrive,15_000);
 driveNext=0;void maybeDrive();
}
async function maybeDrive(){
 if(!driveWanted||drivePaused||!admin()||busy||driveWork||pending||document.hidden||navigator.onLine===false||Date.now()<driveNext)return;
 if(!drive?.connected()){
  if(driveTimer!==null)clearInterval(driveTimer);driveTimer=null;
  renderDrive();driveStatus('Reconecte o Drive para retomar o backup automático.');
  return;
 }
 driveNext=Date.now()+driveEvery;
 await onDrive(async(d,valid)=>{
  try{
   const first=driveFirst;
   driveStatus('Verificando backup do estoque e das fotos…');
   const sent=await sendDrive(d,valid,first);
   if(valid()){if(sent){driveFirst=false;rememberDrive()}else driveNext=Date.now()+30_000}
  }catch(e){
   if(!valid())return;
   if(d.connected())drivePaused=true;
   if(driveTimer!==null)clearInterval(driveTimer);driveTimer=null;
   driveStatus('Backup automático pausado. '+e.message+(d.connected()?' Desative e ative para tentar de novo.':' Reconecte o Drive.'));
  }
 });
}
async function connectDrive(){
 if(!admin()||!verifiedEmail||driveWork)return;
 const initialEpoch=epoch;
 driveTopStatus('Aguardando autorização do Google…');
 driveStatus('Aguardando autorização do Google…');
 const ok=await onDrive(async(d,valid)=>{await d.connect(verifiedEmail);if(valid())driveStatus('Drive conectado à conta administrativa.')});
 if(initialEpoch!==epoch)return;
 driveTopStatus(ok?'':$('driveStatus').textContent);
 if(ok&&driveWanted){drivePaused=false;armDrive()}
}
$('driveConnect').onclick=()=>{
 if(admin()&&drive?.connected()){openPanel('backupPanel');return}
 void connectDrive();
};
$('driveDisconnect').onclick=()=>{
 if(!admin())return;
 driveWanted=false;rememberDrive();
 const last=driveLastAt;stopDrive();driveLastAt=last;renderDrive();
};
$('driveSend').onclick=()=>{
 if(!admin()||!drive?.connected()||driveWork||!confirm('Enviar cópias privadas do estoque e das fotos ao Drive desta conta, sem substituir versões anteriores?'))return;
 void onDrive(async(d,valid)=>{if(await sendDrive(d,valid,true)&&valid()&&driveWanted){driveFirst=false;rememberDrive();drivePaused=false;driveNext=Date.now()+driveEvery;if(driveTimer===null)driveTimer=setInterval(maybeDrive,15_000)}});
};
$('driveVerify').onclick=()=>{if(!admin()||!drive?.connected()||driveWork)return;
 void onDrive(async(d,valid)=>{const r=await d.verify();if(valid()){driveLastAt=Date.now();rememberDrive();driveStatus('Estoque: '+(r.stock.exact?'atualizado':'cópia anterior válida')+'\nFotos: '+(r.photos.exact?'atualizadas':'cópia anterior válida')+'\nNenhum dado restaurado.')}});
};
$('driveAuto').onchange=()=>{
 if(!admin()||driveWork)return;
 driveWanted=$('driveAuto').checked;driveFirst=driveWanted&&!driveLastAt;rememberDrive();drivePaused=false;
 if(!driveWanted){
  driveFirst=false;if(driveTimer!==null)clearInterval(driveTimer);driveTimer=null;
  driveStatus('Backup automático desativado.');return;
 }
 if(drive?.connected())armDrive();else void connectDrive();
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden){renderDrive();void maybeDrive()}});
setInterval(()=>{if(drive&&!document.hidden)renderDrive()},10_000);
window.addEventListener('online',()=>void maybeDrive());
window.addEventListener('pagehide',stopDrive);
window.addEventListener('pageshow',e=>{if(e.persisted&&admin())readDrivePrefs()});
$('search').oninput=render;$('filter').onchange=render;$('refresh').onclick=task(async()=>{await refresh();if(admin()&&!$('financePanel').hidden)await loadFinance();if(admin()&&!$('shoppingPanel').hidden)await loadShopping()});$('navStock').onclick=()=>openPanel('stockPanel');$('navHistory').onclick=()=>openPanel('historyPanel');$('navBackup').onclick=()=>openPanel('backupPanel');$('logout').onclick=()=>void endSession();
$('month').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date());
// Financial dashboard only uses existing authenticated read endpoints.
const D=globalThis.EstoqueDashboard;
let financeSeries=[],financeRankRows=[],financeSelected='',financeAnalysisGeneration=0;
function clearFinanceAnalysis(){
 financeAnalysisGeneration++;financeSeries=[];financeRankRows=[];financeSelected='';$('financeAnalysis').hidden=true;$('financeAnalysisStatus').textContent='';$('financeTrend').replaceChildren();$('financeRanking').replaceChildren();$('financeTrendDetail').textContent='';$('financeRankCategory').replaceChildren(new Option('Todas',''));
}
function clearFinance(){clearFinanceAnalysis();
 $('financeBody').hidden=true;$('financeStatus').textContent='';
 for(const id of ['financeInventory','financeMetrics','financeCompare','financeCategories'])$(id).replaceChildren();
}
function financeCard(target,label,value,detail){
 const card=el('div',undefined,'finance-card');card.append(el('small',label),el('strong',value));if(detail)card.append(el('small',detail));$(target).append(card);
}
function financeTable(month,previous,current,prior){
 const table=el('table',undefined,'finance-table'),head=el('thead'),header=el('tr');
 for(const label of ['Indicador',previous,month]){const h=el('th',label);h.scope='col';header.append(h)}head.append(header);table.append(head);
 const body=el('tbody');for(const [label,key] of [['Compras','purchases'],['Consumo total','totalConsumption'],['Reembolsos recebidos','reimbursementsReceived'],['Pendências até o mês','pendingReimbursements']]){
 const row=el('tr'),h=el('th',label);h.scope='row';row.append(h,el('td',brl(prior[key])),el('td',brl(current[key])));body.append(row)
 }table.append(body);$('financeCompare').append(table);
}
async function loadFinance(){
 clearFinance();if(!admin())return;const n=epoch,month=$('financeMonth').value;
 $('financeStatus').textContent='Consultando dados do servidor...';
 try{
  const previous=D.previousMonth(month);
  const [stock,report,priorReport]=await Promise.all([call('stock'),call('reports',{month}),call('reports',{month:previous})]);
  if(n!==epoch||!admin()||$('financePanel').hidden||month!==$('financeMonth').value)return;
  const inv=D.inventory(stock.products,C.classify),current=D.combine(report,month),prior=D.combine(priorReport,previous);
  financeCard('financeInventory','Valor total em estoque',brl(inv.value),'Inclui produtos inativos');
  financeCard('financeInventory','Saldo em produtos inativos',brl(inv.inactiveValue));
  financeCard('financeInventory','Produtos ativos',String(inv.active));
  financeCard('financeInventory','Estoque crítico',String(inv.critical),'Em falta ou muito baixo');
  financeCard('financeInventory','Precisam de reposição',String(inv.restock),'Abaixo do estoque ideal');
  for(const [label,key] of [['Compras registradas','purchases'],['Consumo total','totalConsumption'],['Consumo comercial','businessConsumption'],['Consumo reembolsável','reimbursableConsumption'],['Consumo pessoal','personalConsumption'],['Saídas sem finalidade','unclassifiedConsumption'],['Reembolsos recebidos','reimbursementsReceived'],['Reembolsos pendentes até o mês','pendingReimbursements']])financeCard('financeMetrics',label,brl(current[key]));
  financeCard('financeMetrics','Entradas / saídas',current.entries+' / '+current.exits);
  if(current.otherMovements)financeCard('financeMetrics','Outras movimentações',String(current.otherMovements),'Não classificadas como entrada ou saída');
  financeTable(month,previous,current,prior);
  for(const {name,value,share} of D.categoryShares(inv.categories)){const group=el('div',undefined,'finance-bar'),line=el('div',undefined,'row'),track=el('div',undefined,'finance-track'),fill=el('div',undefined,'finance-fill');line.append(el('span',name),el('strong',brl(value)+' · '+(share*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'));fill.style.width=(share*100)+'%';track.append(fill);group.append(line,track);$('financeCategories').append(group)}
  $('financeBody').hidden=false;$('financeStatus').textContent='Consultas atualizadas. Posição atual e competência são independentes.';
 }catch(e){if(n===epoch&&admin()){$('financeStatus').textContent='Não foi possível carregar: '+e.message;$('financeBody').hidden=true}}
}
$('financeMonth').value=$('month').value;$('financeMonth').max=$('month').value;
$('financeMonth').onchange=()=>{clearFinance();$('financeStatus').textContent='Clique em Consultar para atualizar a competência.'};
$('navFinance').onclick=task(async()=>{if(!admin())return;openPanel('financePanel');await loadFinance()});
$('financeReload').onclick=task(loadFinance);
const trendLabels={purchases:'Compras',totalConsumption:'Consumo',reimbursementsReceived:'Reembolsos recebidos',pendingReimbursements:'Pendências'};
function renderFinanceTrend(){
 const target=$('financeTrend');target.replaceChildren();if(!admin()||!financeSeries.length)return;
 const metric=$('financeTrendMetric').value,keys=metric==='comparison'?['purchases','totalConsumption']:[metric];
 const max=Math.max(1,...financeSeries.flatMap(r=>keys.map(k=>r[k])));
 for(const r of financeSeries){
  const item=el('div',undefined,'finance-trend-item'),button=el('button',r.month.split('-').reverse().join('/')),bars=el('div',undefined,'finance-trend-bars');
  button.setAttribute('aria-pressed',String(financeSelected===r.month));button.onclick=()=>{financeSelected=r.month;renderFinanceTrend();[...target.querySelectorAll('button')].find(b=>b.textContent===button.textContent)?.focus()};
  for(const k of keys){const line=el('div',undefined,'row'),track=el('div',undefined,'finance-track'),fill=el('div',undefined,'finance-fill'+(k==='totalConsumption'?' finance-consumption':''));line.append(el('span',trendLabels[k]),el('strong',brl(r[k])));fill.style.width=(r[k]/max*100)+'%';track.append(fill);bars.append(line,track)}
  item.append(button,bars);target.append(item);
 }
 const chosen=financeSeries.find(r=>r.month===financeSelected)||financeSeries.at(-1);
 $('financeTrendDetail').textContent=chosen.month.split('-').reverse().join('/')+' · '+Object.keys(trendLabels).map(k=>trendLabels[k]+': '+brl(chosen[k])).join(' · ');
}
function renderFinanceRanking(){
 const target=$('financeRanking');target.replaceChildren();if(!admin())return;
 const metric=$('financeRankMetric').value,category=$('financeRankCategory').value;
 const rank=D.consumptionRanking(financeRankRows,metric,category),max=Math.max(1,...rank.map(r=>r[metric]));
 if(!rank.length){target.append(el('p','Nenhuma saída registrada para este filtro.'));return}
 for(const [i,r] of rank.entries()){const item=el('div',undefined,'finance-rank-item'),line=el('div',undefined,'row'),track=el('div',undefined,'finance-track'),fill=el('div',undefined,'finance-fill');line.append(el('strong',(i+1)+'. '+r.name),el('span',metric==='cost'?brl(r.cost):String(r.movements)+' saída(s)'));fill.style.width=(r[metric]/max*100)+'%';track.append(fill);item.append(line,el('small',(r.category||'Sem categoria')+' · '+r.movements+' saída(s) · '+brl(r.cost)),track);target.append(item)}
}
$('financeTrendMetric').onchange=renderFinanceTrend;$('financeRankMetric').onchange=renderFinanceRanking;$('financeRankCategory').onchange=renderFinanceRanking;
$('financePeriod').onchange=()=>{clearFinanceAnalysis();$('financeAnalysisStatus').textContent='Clique em Carregar análise para consultar o período.'};
$('financeAnalyze').onclick=task(async()=>{
 clearFinanceAnalysis();if(!admin()||$('financePanel').hidden||$('financeBody').hidden)return;
 const n=epoch,g=financeAnalysisGeneration,month=$('financeMonth').value,period=Number($('financePeriod').value);
 const current=()=>n===epoch&&g===financeAnalysisGeneration&&admin()&&!$('financePanel').hidden&&month===$('financeMonth').value;
 $('financeAnalysisStatus').textContent='Consultando histórico...';
 try{
  const months=D.monthsEnding(month,period),reports=[];
  // Bound concurrent requests. Do not fabricate missing months when one query fails.
  for(let i=0;i<months.length;i+=3){const batch=await Promise.all(months.slice(i,i+3).map(month=>call('reports',{month})));if(!current())return;reports.push(...batch)}
  const [history,stock]=await Promise.all([call('history',{month}),call('stock')]);if(!current())return;
  const series=D.trend(reports,months),rows=globalThis.EstoqueHistory.prepare(history.moves,stock.products,month);
  D.consumptionRanking(rows);financeSeries=series;financeRankRows=rows;financeSelected=month;
  for(const category of [...new Set(rows.filter(r=>r.type==='SAIDA').map(r=>r.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR')))$('financeRankCategory').append(new Option(category,category));
  renderFinanceTrend();renderFinanceRanking();$('financeAnalysis').hidden=false;
  $('financeAnalysisStatus').textContent='Análise de '+months.length+' competências. Consultas independentes; movimentações simultâneas podem alterar os totais entre consultas.';
 }catch(e){if(current()){clearFinanceAnalysis();$('financeAnalysisStatus').textContent='Não foi possível concluir a análise: '+e.message}}
});
// Replenishment planning only. Selection is session-local and never posts a write.
const S=globalThis.EstoqueShopping;
let shoppingRows=[],shoppingSelection=new Map();
function clearShopping(){
 shoppingRows=[];shoppingSelection.clear();$('shoppingBody').hidden=true;$('shoppingRows').replaceChildren();$('shoppingText').value='';$('shoppingSummary').textContent='';$('shoppingStatus').textContent='';
 $('shoppingFilter').value=prefs.shoppingPriority;$('shoppingCopy').disabled=true;$('shoppingWhats').disabled=true;
}
function shoppingTotals(){
 if(!admin())return;
 const s=S.selected(shoppingRows,shoppingSelection);
 $('shoppingSummary').textContent=s.list.length+' item(ns) selecionado(s) · Subtotal estimado: '+brl(s.known)+(s.unknown?' · '+s.unknown+' sem preço de referência (total incompleto)':'');
 $('shoppingText').value=s.list.length?S.message(s.list,qty):'';
 $('shoppingCopy').disabled=!s.list.length;$('shoppingWhats').disabled=!s.list.length;
}
function renderShopping(){
 if(!admin())return;
 const filter=$('shoppingFilter').value,target=$('shoppingRows');target.replaceChildren();
 const rows=shoppingRows.filter(r=>filter==='todos'||r.priority===filter);
 if(!rows.length)target.append(el('p','Nenhum produto nesta prioridade.'));
 for(const [category,items] of C.groups(rows)){
  target.append(el('h3',category));
  for(const r of items){
   const box=el('article',undefined,'shopping-card '+r.priority),choice=el('label'),check=el('input'),amountLabel=el('label','Comprar ('+r.unit+')'),amount=el('input'),detail=el('div',undefined,'shopping-detail');
   check.type='checkbox';check.checked=shoppingSelection.has(r.id);choice.append(check,el('span',r.name));
   amount.type='number';amount.min='.001';amount.step='.001';amount.value=(shoppingSelection.get(r.id)||r.suggested||0)/1000;amountLabel.append(amount);const priceLabel=el('label','Preço manual por '+r.unit+' (R$)'),priceInput=el('input');priceInput.type='number';priceInput.min='.01';priceInput.step='.01';priceInput.placeholder='Opcional';priceInput.value=r.manualPrice==null?'':String(r.manualPrice*10);priceLabel.append(priceInput);
   const show=()=>{let cost=null;try{cost=S.estimate(r,scaled(amount.value,1000,1))}catch{}detail.textContent=C.labels[r.priority]+' · Atual: '+qty(r.quantity)+' '+r.unit+' · Meta: '+(r.target===null?'não definida':qty(r.target)+' '+r.unit)+' · Sugestão: '+qty(r.suggested)+' '+r.unit+' · '+(cost===null?'Sem estimativa':'Estimativa: '+brl(cost))+' · '+S.source(r)+(r.adjustedTarget?' · Meta ajustada ao mínimo cadastrado':'')};
   const update=()=>{if(!admin())return;try{if(check.checked)shoppingSelection.set(r.id,scaled(amount.value,1000,1));else shoppingSelection.delete(r.id);amount.setCustomValidity('');$('shoppingStatus').textContent='';shoppingTotals();show()}catch(e){shoppingSelection.delete(r.id);check.checked=false;amount.setCustomValidity('Informe uma quantidade positiva válida.');$('shoppingStatus').textContent=e.message;shoppingTotals();show()}};
   check.onchange=update;amount.onchange=()=>{amount.setCustomValidity('');update()};priceInput.onchange=()=>{if(!admin())return;try{r.manualPrice=priceInput.value===''?null:scaled(priceInput.value,100,1)/1000;priceInput.setCustomValidity('');shoppingTotals();show()}catch(e){priceInput.value=r.manualPrice==null?'':String(r.manualPrice*10);$('shoppingStatus').textContent='Preço manual inválido.'}};show();box.append(choice,amountLabel,priceLabel,detail);target.append(box);
  }
 }
 shoppingTotals();
}
async function loadShopping(){
 clearShopping();if(!admin())return;const n=epoch;$('shoppingStatus').textContent='Consultando saldos...';
 try{
  const data=await call('stock');
  if(n!==epoch||!admin()||$('shoppingPanel').hidden)return;
  shoppingRows=S.build(data.products,C.classify);
  for(const row of shoppingRows)if(row.suggested>0)shoppingSelection.set(row.id,row.suggested);
  renderShopping();$('shoppingBody').hidden=false;$('shoppingStatus').textContent=shoppingRows.length+' produto(s) abaixo da meta ou em situação crítica. Atualizar a lista redefine as sugestões.';
 }catch(e){if(n===epoch&&admin())$('shoppingStatus').textContent='Não foi possível consultar: '+e.message}
}
$('shoppingFilter').onchange=renderShopping;
$('shoppingAll').onclick=()=>{if(!admin())return;shoppingSelection.clear();for(const r of shoppingRows)if(r.suggested>0)shoppingSelection.set(r.id,r.suggested);renderShopping()};
$('shoppingNone').onclick=()=>{if(!admin())return;shoppingSelection.clear();renderShopping()};
$('shoppingReload').onclick=task(loadShopping);
$('navShopping').onclick=task(async()=>{if(!admin())return;openPanel('shoppingPanel');await loadShopping()});
$('financeShopping').onclick=$('navShopping').onclick;$('stockAlertShopping').onclick=$('navShopping').onclick;
$('stockAlertFilter').onclick=()=>{$('search').value='';$('filter').value='critico';render()};
$('shoppingCopy').onclick=async()=>{if(!admin()||!$('shoppingText').value)return;try{await navigator.clipboard.writeText($('shoppingText').value);$('shoppingStatus').textContent='Lista copiada.'}catch{$('shoppingText').focus();$('shoppingText').select();$('shoppingStatus').textContent='Copie o texto selecionado manualmente.'}};
$('shoppingWhats').onclick=()=>{if(!admin()||!$('shoppingText').value)return;const url='https://wa.me/?text='+encodeURIComponent($('shoppingText').value);if(url.length>12000){$('shoppingStatus').textContent='Lista longa: copie o texto e cole no WhatsApp.';return}window.open(url,'_blank','noopener,noreferrer')};
// Session-only notices, no private history in localStorage and no OS push.
const N=globalThis.EstoqueNotifications;
let noticeBaseline=null,noticeTimer=null,noticeUnread={entries:0,exits:0,other:0},noticeGeneration=0;
function resetNotices(){
 noticeGeneration++;if(noticeTimer!==null)clearInterval(noticeTimer);noticeTimer=null;
 noticeBaseline=null;noticeUnread={entries:0,exits:0,other:0};
 $('movementNotices').hidden=true;$('noticeAuto').checked=false;$('noticeClear').hidden=true;
 $('noticeSummary').textContent='';$('noticeStatus').textContent='Ative para acompanhar novas movimentações da competência atual.';
}
function showNotices(){
 const {entries,exits,other}=noticeUnread,total=entries+exits+other;
 $('noticeSummary').textContent=total?total+' nova(s) movimentação(ões) · '+entries+' entrada(s) · '+exits+' saída(s)'+(other?' · '+other+' outra(s)':''):'';
 $('noticeClear').hidden=!total;
}
async function checkNotices(){
 if(!can('historico')||pending)return;
 const n=epoch,g=noticeGeneration,month=N.monthNow();
 try{
  const data=await call('history',{month});
  if(n!==epoch||g!==noticeGeneration||!can('historico'))return;
  const result=N.compare(noticeBaseline,N.snapshot(data.moves,month));noticeBaseline=result.baseline;
  if(result.initial)noticeUnread={entries:0,exits:0,other:0};
  for(const k of ['entries','exits','other'])noticeUnread[k]+=result[k];
  showNotices();
  $('noticeStatus').textContent=(result.initial?'Referência inicial registrada. ':result.total?'Novas movimentações detectadas. ':'Nenhuma nova movimentação. ')+'Consulta: '+new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'});
 }catch(e){
  if(n!==epoch||g!==noticeGeneration)return;
  if(noticeTimer!==null)clearInterval(noticeTimer);noticeTimer=null;$('noticeAuto').checked=false;
  // Remove information on authorization or other server errors; never infer successful checks.
  noticeBaseline=null;noticeUnread={entries:0,exits:0,other:0};showNotices();
  $('noticeStatus').textContent='Monitoramento pausado. Não foi possível consultar o histórico.';
 }
}
const checkNoticeTask=task(checkNotices);
$('noticeCheck').onclick=checkNoticeTask;
$('noticeAuto').onchange=()=>{
 if(!can('historico'))return;
 if(noticeTimer!==null)clearInterval(noticeTimer);noticeTimer=null;
 if(!$('noticeAuto').checked){noticeGeneration++;$('noticeStatus').textContent='Monitoramento pausado nesta sessão.';return}
 if(!busy&&!pending&&!document.hidden&&navigator.onLine)void checkNoticeTask();
 noticeTimer=setInterval(()=>{if(!busy&&!pending&&!document.hidden&&navigator.onLine&&can('historico'))void checkNoticeTask()},60000);
};
$('noticeClear').onclick=()=>{if(!can('historico'))return;noticeUnread={entries:0,exits:0,other:0};showNotices()};
// Administrative reports are built in memory from existing authenticated reads.
const E=globalThis.EstoqueExports;
let exportReport=null,exportGeneration=0;
function clearExport(){
 exportGeneration++;exportReport=null;$('exportBody').hidden=true;$('exportPreview').replaceChildren();$('exportPrint').replaceChildren();$('exportPrint').hidden=true;$('exportStatus').textContent='';
}
function reportNode(report,limit=report.rows.length){
 const node=el('div'),heading=el('div',undefined,'report-heading');heading.append(el('p','CONTROLE DE ESTOQUE · QUIOSQUE', 'report-brand'),el('h1',report.title),el('p','Emitido em '+new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' · Uso administrativo','report-meta'));node.append(heading);
 for(const note of report.notes)node.append(el('p',note));
 const table=el('table',undefined,'export-table'),thead=el('thead'),header=el('tr'),tbody=el('tbody');
 for(const label of report.headers){const th=el('th',label);th.scope='col';header.append(th)}thead.append(header);table.append(thead);
 for(const row of report.rows.slice(0,limit)){const tr=el('tr');for(const [i,value] of row.entries()){const td=el('td',E.displayValue(report.headers[i],value));if(typeof value==='number')td.className='report-number';tr.append(td)}tbody.append(tr)}
 table.append(tbody);node.append(table,el('p','Total de registros: '+report.rows.length,'report-meta'));
 if(limit<report.rows.length)node.append(el('p','Prévia: '+limit+' de '+report.rows.length+' linhas. O arquivo contém todas as linhas.'));
 return node;
}
async function prepareExport(){
 clearExport();if(!admin()||$('exportPanel').hidden)return;
 const n=epoch,g=exportGeneration,kind=$('exportKind').value,month=$('exportMonth').value;
 $('exportStatus').textContent='Preparando relatório...';
 try{
  let report;
  if(kind==='stock'||kind==='critical'){const d=await call('stock');report=E.stock(d.products,C.classify,kind==='critical')}
  else if(kind==='history'){const [d,s]=await Promise.all([call('history',{month}),call('stock')]);report=E.history(H.filter(H.prepare(d.moves,s.products,month)),month)}
  else if(kind==='filtered'){
   if(!historyMonth||historyMonth!==$('month').value)throw Error('Consulte o histórico e aplique os filtros antes de exportar.');
   const rows=H.filter(historyRows,{search:$('historySearch').value,type:$('historyType').value,actor:$('historyActor').value,from:$('historyFrom').value,to:$('historyTo').value,sort:$('historySort').value});
   report=E.history(rows,historyMonth);report.notes.push('Resultados dos filtros aplicados na última consulta de histórico.');const details=[['Pesquisa','historySearch'],['Movimentação','historyType'],['Responsável','historyActor'],['De','historyFrom'],['Até','historyTo']].map(([label,id])=>$(id).value?label+': '+$(id).value:null).filter(Boolean);if(details.length)report.notes.push(details.join(' | '));
  }else if(kind==='shopping'){
   const selection=S.selected(shoppingRows,shoppingSelection);
   if(!selection.list.length)throw Error('Selecione os produtos na lista de compras antes de exportar.');
   report=E.shopping(selection);
  }else if(kind==='reimbursements'){const d=await call('ownReimbursements');report=E.reimbursements(d.items)}
  else if(kind==='finance'){const d=await call('reports',{month});report=E.finance(D.combine(d,month),month)}
  else throw Error('Relatório desconhecido.');
  if(n!==epoch||g!==exportGeneration||!admin()||$('exportPanel').hidden)return;
  exportReport=E.validate(report);$('exportPreview').append(reportNode(report,100));$('exportBody').hidden=false;$('exportStatus').textContent=report.rows.length+' linha(s). Arquivo pronto para exportar.';
 }catch(e){if(n===epoch&&g===exportGeneration&&admin())$('exportStatus').textContent='Não foi possível preparar: '+e.message}
}
$('exportMonth').value=$('month').value;$('exportMonth').max=$('month').value;
function syncExportMonth(){const kind=$('exportKind').value,field=$('exportMonth');if(kind==='filtered'){field.value=historyMonth||'';field.disabled=true}else{field.disabled=!['history','finance'].includes(kind);if(!field.value)field.value=$('month').value}}
$('exportMonth').onchange=clearExport;$('exportKind').onchange=()=>{clearExport();syncExportMonth()};
$('navExport').onclick=()=>{if(admin()){openPanel('exportPanel');syncExportMonth()}};
$('exportPrepare').onclick=task(prepareExport);
$('exportXlsx').onclick=()=>{if(!admin()||!exportReport||$('exportPanel').hidden)return;try{
 const bytes=E.workbook(exportReport),url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),a=el('a');a.href=url;a.download='estoque-'+$('exportKind').value+'-'+new Date().toISOString().slice(0,10)+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}catch(e){$('exportStatus').textContent=e.message}};
function clearPrint(){$('exportPrint').replaceChildren();$('exportPrint').hidden=true}
window.addEventListener('afterprint',clearPrint);
$('exportPdf').onclick=()=>{if(!admin()||!exportReport||$('exportPanel').hidden)return;clearPrint();$('exportPrint').append(reportNode(exportReport));$('exportPrint').hidden=false;try{window.print()}finally{clearPrint()}};
// Only allowlisted UI settings are persisted, keyed to the verified account.
const P=globalThis.EstoquePreferences,themeButton=$('themeToggle'),themeKey='estoque.production.theme.v1';
let prefs={...P.defaults},prefKey=null;
const local=()=>{try{return localStorage}catch{return null}};
const applyTheme=dark=>{document.documentElement.dataset.theme=dark?'dark':'light';themeButton.textContent=dark?'Modo claro':'Modo escuro';themeButton.setAttribute('aria-pressed',String(dark))};
function deviceDark(){let saved=null;try{saved=local()?.getItem(themeKey)}catch{}return saved==='dark'||(saved!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches)}
function applyPreferences(){document.documentElement.dataset.density=prefs.density;applyTheme(prefs.theme==='device'?deviceDark():prefs.theme==='dark')}
function prefAccess(){return {admin:!!admin(),stock:!!can('estoque'),history:!$('navHistory').hidden}}
function renderPreferences(){
 $('pushPanel').hidden=!admin();
 const access=prefAccess();$('prefTheme').value=prefs.theme;$('prefDensity').value=prefs.density;
 for(const option of $('prefStart').options)option.disabled=option.value==='stock'?!access.stock:option.value==='history'?!access.history:!access.admin;
 $('prefStart').value=P.allowedStart(prefs.start,access)||'';
 $('prefHistoryLabel').hidden=!can('historico');$('prefShoppingLabel').hidden=!admin();$('prefMonitorLabel').hidden=!can('historico');
 $('prefHistory').value=can('historico')?prefs.historyOrder:'new';$('prefShopping').value=admin()?prefs.shoppingPriority:'todos';$('prefMonitor').checked=!!can('historico')&&prefs.monitor;
}
const Push=globalThis.EstoquePushClient;
let pushConfig=null,pushManager=null,pushBusy=false,logoutRunning=false;
function resetPush(){
 pushConfig=null;pushManager=null;pushBusy=false;$('pushPanel').hidden=true;$('pushRegistration').hidden=true;$('pushDisableLocal').hidden=true;$('pushEnable').disabled=true;$('pushLabel').value='';$('pushStatus').textContent='';$('pushDevices').replaceChildren();$('pushLoad').disabled=false;
}
async function browserPushManager(){
 if(!window.isSecureContext||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return null;
 const registration=await navigator.serviceWorker.getRegistration('/production/stock');
 return registration?.active?registration.pushManager:null;
}
function pushCurrent(n){return epoch===n&&!!admin()&&!logoutRunning}
function setPushBusy(value){pushBusy=value;$('pushLoad').disabled=value;$('pushEnable').disabled=value||!pushManager||!Push.validConfig(pushConfig);$('pushDisableLocal').disabled=value;for(const button of $('pushDevices').querySelectorAll('button'))button.disabled=value}
async function showPushDevices(n){
 const result=await call('pushDevices');if(!pushCurrent(n))return;
 if(!Array.isArray(result.devices)||result.devices.length>5)throw Error('Lista de dispositivos inválida.');
 const subscription=pushManager?await pushManager.getSubscription():null,localId=subscription?await Push.deviceId(subscription.endpoint):null;if(!pushCurrent(n))return;
 $('pushDisableLocal').hidden=!localId;
 const target=$('pushDevices');target.replaceChildren();
 if(!result.devices.length)target.append(el('p','Nenhum dispositivo cadastrado.'));
 for(const device of result.devices){
  if(!/^[a-f0-9]{64}$/.test(device.id)||typeof device.label!=='string'||!Number.isSafeInteger(device.expiresAt))throw Error('Cadastro de dispositivo inválido.');
  const card=el('article'),info=el('div'),button=el('button','Revogar','secondary');
  info.append(el('strong',device.label+(device.id===localId?' · Este dispositivo':'')),el('small',(device.expiresAt<=Date.now()?'Expirado em ':'Válido até ')+new Date(device.expiresAt).toLocaleDateString('pt-BR')));
  button.onclick=()=>{if(!pushCurrent(n)||pushBusy)return;void pushAction(async()=>{const result=await Push.revoke({manager:pushManager,call,id:device.id,isCurrent:()=>pushCurrent(n)});if(!pushCurrent(n))return;await showPushDevices(n);if(pushCurrent(n))$('pushStatus').textContent=result.local?'Dispositivo revogado.':'Revogado no servidor; não foi possível remover a inscrição local.'})};
  card.append(info,button);target.append(card);
 }
}
async function pushAction(fn){
 if(!admin()||pushBusy||logoutRunning||$('preferencesPanel').hidden)return;
 const n=epoch;setPushBusy(true);try{await fn(n)}catch(e){if(pushCurrent(n))$('pushStatus').textContent=e.message||'Operação não confirmada.'}finally{if(pushCurrent(n))setPushBusy(false)}
}
$('pushLoad').onclick=()=>void pushAction(async n=>{
 $('pushStatus').textContent='Consultando configuração...';$('pushDevices').replaceChildren();$('pushRegistration').hidden=true;pushConfig=null;
 const manager=await browserPushManager();if(!pushCurrent(n))return;pushManager=manager;
 const sub=manager?await manager.getSubscription():null;if(!pushCurrent(n))return;$('pushDisableLocal').hidden=!sub;
 const config=await call('pushConfig');if(!pushCurrent(n))return;pushConfig=config;
 if(!Push.validConfig(config)){try{await showPushDevices(n)}catch{}if(pushCurrent(n))$('pushStatus').textContent='Cadastro de notificações ainda desabilitado no servidor.';return}
 $('pushRegistration').hidden=false;await showPushDevices(n);if(!pushCurrent(n))return;
 $('pushStatus').textContent=!manager?'Navegador sem suporte ou aplicativo ainda inicializando. Tente consultar novamente.':config.deliveryEnabled?'Cadastro disponível.':'Cadastro disponível; envio de notificações ainda desativado.';
});
$('pushEnable').onclick=()=>{
 if(!admin()||pushBusy||logoutRunning||!pushManager||!Push.validConfig(pushConfig)||$('preferencesPanel').hidden)return;
 const label=$('pushLabel').value.trim();if(!label||label.length>60){$('pushStatus').textContent='Informe o nome deste dispositivo.';return}
 // Permission prompt must originate from the explicit click, not from opening settings.
 void pushAction(async n=>{
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(!pushCurrent(n))return;
  const result=await Push.register({manager:pushManager,permission,config:pushConfig,label,call,isCurrent:()=>pushCurrent(n)});
  if(!pushCurrent(n))return;await showPushDevices(n);if(pushCurrent(n))$('pushStatus').textContent=result.deliveryEnabled?'Dispositivo autorizado.':'Dispositivo cadastrado; envio ainda desativado.';
 });
};
$('pushDisableLocal').onclick=()=>void pushAction(async n=>{
 const sub=pushManager?await pushManager.getSubscription():null;if(!pushCurrent(n))return;
 if(!sub){$('pushDisableLocal').hidden=true;$('pushStatus').textContent='Sem inscrição neste dispositivo.';return}
 const id=await Push.deviceId(sub.endpoint);if(!pushCurrent(n))return;
 const result=await Push.revoke({manager:pushManager,call,id,isCurrent:()=>pushCurrent(n)});if(!pushCurrent(n))return;
 $('pushDisableLocal').hidden=result.local;$('pushStatus').textContent=result.local?'Dispositivo desativado.':'Revogado no servidor; não foi possível remover a inscrição local.';
 try{await showPushDevices(n)}catch{}
});
// Browser preference marker only: the Google credential remains in memory.
const googleReturnKey='estoque.production.googleReturn.v1';
let googleReturnRequested=false,googleReturnOpen=false;
function rememberedGoogle(){try{return local()?.getItem(googleReturnKey)||null}catch{return null}}
function rememberGoogle(value){try{if(value)local()?.setItem(googleReturnKey,value);else local()?.removeItem(googleReturnKey)}catch{}}
function closeGooglePrompt(){
 googleReturnOpen=false;
 try{window.google?.accounts?.id?.cancel?.()}catch{}
}
function tryGoogleReturn(){
 const google=window.google?.accounts?.id;
 if(googleReturnRequested||!rememberedGoogle()||!google?.prompt||token||logoutRunning||document.hidden||navigator.onLine===false)return;
 googleReturnRequested=true;googleReturnOpen=true;
 try{google.prompt()}catch{googleReturnOpen=false}
}
async function endSession(){
 if(logoutRunning)return;
 const credential=token,wasAdmin=!!admin();
 logoutRunning=true;rememberGoogle(null);closeGooglePrompt();
 try{window.google?.accounts?.id?.disableAutoSelect?.()}catch{}
 reset();$('google').hidden=true;status('Sessão encerrada.');
 try{
  const manager=await browserPushManager();
  const revoke=async(action,input)=>{
   if(!credential||action!=='pushRevoke')throw Error('Sessão indisponível.');
   const res=await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json'},body:JSON.stringify({action,input}),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!res.ok)throw Error('Revogação não confirmada.');return res.json();
  };
  const result=await Push.logout({manager,call:revoke,isCurrent:()=>logoutRunning,admin:wasAdmin});
  if(!result.server||!result.local)status('Sessão encerrada. Não foi possível confirmar a revogação completa das notificações deste dispositivo. Confira nas configurações ou revogue em outro dispositivo autorizado.');
 }catch{status('Sessão encerrada. Não foi possível conferir a inscrição de notificações deste dispositivo.')}
 finally{logoutRunning=false;$('google').hidden=false}
}
function resetPreferences(){prefKey=null;prefs={...P.defaults};$('navPreferences').hidden=true;$('prefStatus').textContent='';$('prefTheme').value='device';$('prefDensity').value='normal';$('prefStart').value='stock';$('prefHistory').value='new';$('prefShopping').value='todos';$('prefMonitor').checked=false;applyPreferences()}
function updateMonitor(){const enabled=!!can('historico')&&prefs.monitor;if($('noticeAuto').checked!==enabled){$('noticeAuto').checked=enabled;$('noticeAuto').onchange()}}
$('navPreferences').onclick=()=>{if(!profile?.active)return;openPanel('preferencesPanel');renderPreferences();$('prefStatus').textContent=''};
$('prefSave').onclick=()=>{if(!profile?.active||$('preferencesPanel').hidden)return;
 const access=prefAccess();prefs=P.normalize({theme:$('prefTheme').value,density:$('prefDensity').value,start:P.allowedStart($('prefStart').value,access),historyOrder:can('historico')?$('prefHistory').value:'new',shoppingPriority:admin()?$('prefShopping').value:'todos',monitor:!!can('historico')&&$('prefMonitor').checked});
 applyPreferences();updateMonitor();$('prefStatus').textContent=P.write(local(),prefKey,prefs)?'Preferências salvas neste dispositivo.':'Preferências aplicadas à sessão; armazenamento local indisponível.';renderPreferences()
};
$('prefReset').onclick=()=>{if(!profile?.active||$('preferencesPanel').hidden)return;prefs={...P.defaults};const ok=P.remove(local(),prefKey);applyPreferences();updateMonitor();renderPreferences();$('prefStatus').textContent=ok?'Preferências restauradas.':'Padrões aplicados à sessão; não foi possível remover o armazenamento local.'};
async function login(r){
 if(logoutRunning||profile?.active||!r?.credential)return;
 const manual=r.state==='estoque-entrar'||['btn','btn_confirm'].includes(r.select_by)||
  (r.select_by===undefined&&!googleReturnRequested);
 const saved=manual?null:rememberedGoogle();
 if(!manual&&(!googleReturnOpen||!saved))return;
 if(manual)rememberGoogle(null);
 closeGooglePrompt();
 reset();token=r.credential;const n=epoch;
 try{
  const d=await call('identity');if(n!==epoch)return;
  const authorized=!!d.profile?.active&&['enabled','read-only'].includes(d.operations);
  const k=authorized?await P.accountKey(d.profile.subject):null;
  if(n!==epoch)return;
  if(!manual&&(!authorized||!k||k!==saved||rememberedGoogle()!==saved)){
   if(rememberedGoogle()===saved)rememberGoogle(null);
   reset();status('Não foi possível retomar a conta autorizada. Entre com o botão do Google.');return;
  }
  profile=d.profile;verifiedEmail=d.email||null;renderDrive();$('logout').hidden=false;
  $('profile').textContent=profile?.username||'Conta não vinculada';
  if(!profile){status('Conta não vinculada. Identificador verificado: '+d.subject+' — informe somente ao administrador.');return}
  writable=d.operations==='enabled';
  if(!authorized){status('Conta consultada. Operações ainda bloqueadas ou perfil não autorizado.');return}
  if(manual)rememberGoogle(k);
  try{const raw=sessionStorage.getItem(key());pending=raw?JSON.parse(raw):null}catch{pending=null}renderPending();$('locked').hidden=true;$('workspace').hidden=false;$('newProduct').hidden=!writable||!admin();$('openEntry').hidden=!writable||!(admin()||can('compras'));$('scanStart').hidden=!writable;$('scanStop').hidden=!writable;$('scanAdd').hidden=!writable;$('scanCode').disabled=!writable;$('navExport').hidden=!admin();$('navShopping').hidden=!admin();$('navFinance').hidden=!admin();$('navBackup').hidden=!admin();$('navUsers').hidden=!writable||!admin();$('navStock').hidden=!can('estoque');$('history').hidden=!can('historico');$('movementNotices').hidden=!can('historico');$('reports').hidden=!can('relatorios');$('reimbursements').hidden=!(admin()||profile.reimbursable);$('navHistory').hidden=$('history').hidden&&$('reports').hidden&&$('reimbursements').hidden;prefKey=k;prefs=P.read(local(),prefKey);readDrivePrefs();applyPreferences();$('navPreferences').hidden=false;
const start=P.allowedStart(prefs.start,prefAccess());openPanel(({stock:'stockPanel',history:'historyPanel',finance:'financePanel',shopping:'shoppingPanel'})[start]||'historyPanel');status(writable?'Identidade e acesso confirmados.':'Validação — somente leitura. Entradas e retiradas bloqueadas.');await refresh();if(n!==epoch)return;if(start==='finance')await loadFinance();else if(start==='shopping')await loadShopping();if(n===epoch)updateMonitor()}catch(e){if(n===epoch)status(e.message)}}
// Presentation preference only; no account or inventory data is stored here.
applyPreferences();
themeButton.onclick=()=>{const dark=document.documentElement.dataset.theme!=='dark';if(profile?.active&&prefs.theme!=='device'){prefs={...prefs,theme:dark?'dark':'light'};P.write(local(),prefKey,prefs);if(!$('preferencesPanel').hidden)renderPreferences()}else{try{local()?.setItem(themeKey,dark?'dark':'light')}catch{}}applyTheme(dark)};
const script=el('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
script.onload=()=>{
 google.accounts.id.initialize({client_id:client,auto_select:!!rememberedGoogle(),callback:login});
 google.accounts.id.renderButton($('google'),{theme:'outline',size:'large',text:'signin_with',state:'estoque-entrar',click_listener:closeGooglePrompt});
 status('Entre com sua conta Google autorizada.');tryGoogleReturn();
};
script.onerror=()=>status('Autenticação Google indisponível.');
window.addEventListener('online',tryGoogleReturn);
document.addEventListener('visibilitychange',tryGoogleReturn);
document.head.append(script);
