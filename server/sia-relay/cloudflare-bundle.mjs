/* Motor de diárias. Dados monetários em centavos inteiros. Não acessa servidores. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const date=x=>{check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),'Data inválida.');const d=new Date(x+'T00:00:00Z');check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===x,'Data inválida.');return x};
const cents=x=>{check(Number.isSafeInteger(x)&&x>=0,'Valor inválido em centavos.');return x};
const id=x=>{check(typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x),'Identificador inválido.');return x};
const name=x=>{check(typeof x==='string'&&x.trim().length>0&&x.length<=120,'Nome inválido.');return x.trim()};
const unique=(arr,key)=>{check(new Set(arr.map(x=>x[key])).size===arr.length,'Registros duplicados.')};
function empty(){return {schema:1,employees:[],rates:[],shifts:[],payments:[],allocations:[],legacy:[]}}
function applied(s,p,until='9999-12-31'){return (s.allocations||[]).filter(a=>a.paymentId===p.id&&a.date<=until).reduce((n,a)=>n+a.amount,0)}
function shiftBalance(s,r,until='9999-12-31'){return r.rate+r.extra-r.discount-s.payments.filter(p=>p.shiftId===r.id&&p.date<=until).reduce((n,p)=>n+p.amount,0)-(s.allocations||[]).filter(a=>a.shiftId===r.id&&a.date<=until).reduce((n,a)=>n+a.amount,0)}
function creditBalance(s,p,until='9999-12-31'){return !p.shiftId&&p.date<=until?p.amount-applied(s,p,until):0}
function verify(s){
 check(s&&s.schema===1,'Formato de diárias incompatível.');
 for(const k of ['employees','rates','shifts','payments','legacy'])check(Array.isArray(s[k]),'Campo inválido: '+k);
 for(const k of ['employees','rates','shifts','payments'])unique(s[k],'id');
 for(const e of s.employees){id(e.id);name(e.name);check(typeof e.active==='boolean','Situação inválida.');}
 const employee=e=>check(s.employees.some(x=>x.id===e),'Funcionário não encontrado.');
 for(const r of s.rates){id(r.id);employee(r.employeeId);date(r.from);cents(r.rate);}
 check(new Set(s.rates.map(x=>x.employeeId+'|'+x.from)).size===s.rates.length,'Reajuste duplicado.');
 for(const r of s.shifts){id(r.id);employee(r.employeeId);date(r.date);cents(r.rate);cents(r.extra);cents(r.discount);check(r.discount<=r.rate+r.extra,'Desconto maior que diária.');}
 check(new Set(s.shifts.map(x=>x.employeeId+'|'+x.date)).size===s.shifts.length,'Presença duplicada.');
 for(const p of s.payments){id(p.id);employee(p.employeeId);date(p.date);cents(p.amount);check(p.amount>0,'Pagamento zero.');check(['payment','advance'].includes(p.kind),'Tipo inválido.');if(p.shiftId){const r=s.shifts.find(x=>x.id===p.shiftId);check(r&&r.employeeId===p.employeeId,'Pagamento vinculado inválido.');}}
 if(s.allocations!==undefined)check(Array.isArray(s.allocations),'Conciliações inválidas.');
 unique(s.allocations||[],'id');
 for(const a of s.allocations||[]){id(a.id);date(a.date);cents(a.amount);check(a.amount>0,'Conciliação zero.');const p=s.payments.find(p=>p.id===a.paymentId),r=s.shifts.find(r=>r.id===a.shiftId);check(p&&r&&!p.shiftId&&p.employeeId===r.employeeId,'Adiantamento ou jornada incompatível.');check(a.date>=p.date&&a.date>=r.date,'Conciliação anterior ao adiantamento ou jornada.');}
 for(const p of s.payments)check(applied(s,p)<=p.amount,'Crédito excedido.');
 for(const r of s.shifts)check(shiftBalance(s,r)>=0,'Pagamento excede diária.');
 return s;
}
function apply(state,command){
 verify(state);const s=clone(state),c=command;s.allocations=s.allocations||[];check(c&&typeof c.type==='string','Ação inválida.');
 const getEmployee=x=>{const e=s.employees.find(e=>e.id===x);check(e,'Funcionário não encontrado.');return e};
 switch(c.type){
 case 'employee':s.employees.push({id:id(c.id),name:name(c.name),active:true});break;
 case 'status':{const e=getEmployee(c.employeeId);check(typeof c.active==='boolean','Situação inválida.');e.active=c.active;break;}
 case 'rate':{const e=getEmployee(c.employeeId);check(e.active,'Funcionário inativo.');s.rates.push({id:id(c.id),employeeId:e.id,from:date(c.from),rate:cents(c.rate)});break;}
 case 'shift':{const e=getEmployee(c.employeeId);check(e.active,'Funcionário inativo.');date(c.date);const rate=s.rates.filter(x=>x.employeeId===e.id&&x.from<=c.date).sort((a,b)=>b.from.localeCompare(a.from))[0];check(rate,'Cadastre uma diária válida para esta data.');s.shifts.push({id:id(c.id),employeeId:e.id,date:c.date,rate:rate.rate,rateId:rate.id,extra:cents(c.extra??0),discount:cents(c.discount??0),note:String(c.note??'').slice(0,500)});break;}
 case 'payment':{const e=getEmployee(c.employeeId);s.payments.push({id:id(c.id),employeeId:e.id,date:date(c.date),kind:c.kind||'payment',shiftId:c.shiftId||null,amount:cents(c.amount),note:String(c.note??'').slice(0,500)});break;}
 case 'allocate':{const p=s.payments.find(p=>p.id===c.paymentId),r=s.shifts.find(r=>r.id===c.shiftId);check(p&&r&&!p.shiftId&&p.employeeId===r.employeeId,'Selecione crédito e jornada do mesmo funcionário.');s.allocations.push({id:id(c.id),paymentId:p.id,shiftId:r.id,date:date(c.date),amount:cents(c.amount)});break;}
 default:throw Error('Ação desconhecida.');
 }
 return verify(s);
}
function report(s,from,to){
 verify(s);date(from);date(to);check(from<=to,'Período inválido.');
 const within=x=>x.date>=from&&x.date<=to;
 const employees=s.employees.map(e=>{
 const shifts=s.shifts.filter(x=>x.employeeId===e.id&&within(x)),payments=s.payments.filter(x=>x.employeeId===e.id&&within(x));
 const earned=shifts.reduce((n,x)=>n+x.rate+x.extra-x.discount,0),paid=payments.reduce((n,x)=>n+x.amount,0);
 const outstanding=shifts.reduce((n,x)=>n+shiftBalance(s,x,to),0);
 const unallocated=s.payments.filter(x=>x.employeeId===e.id).reduce((n,x)=>n+creditBalance(s,x,to),0);
 return {employeeId:e.id,name:e.name,active:e.active,days:shifts.length,earned,paid,outstanding,unallocated};
 });
 return {from,to,employees,expenseAccrued:employees.reduce((n,x)=>n+x.earned,0),cashPaid:employees.reduce((n,x)=>n+x.paid,0),outstanding:employees.reduce((n,x)=>n+x.outstanding,0),unallocated:employees.reduce((n,x)=>n+x.unallocated,0)};
}
root.BarracaDiarias={empty,verify,apply,report,shiftBalance,creditBalance};
})(typeof globalThis!=='undefined'?globalThis:this);

;
/* Arquivo histórico somente leitura. Nenhuma informação pessoal pré-cadastrada.
 * Todas as quantias normalizadas são centavos inteiros; as tabelas de origem são preservadas.
 */
(function(root){
'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const clone=x=>JSON.parse(JSON.stringify(x));
const blank=v=>v==null||v==='';
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const text=v=>String(v??'').trim();
function date(v){
 let s;
 if(typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<100000){s=new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10)}
 else if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)){s=v}
 else if(typeof v==='string'&&/^\d{2}\/\d{2}\/\d{4}$/.test(v)){const [d,m,y]=v.split('/');s=y+'-'+m+'-'+d}
 else throw Error('Data de lançamento inválida.');
 const dt=new Date(s+'T00:00:00Z');check(Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===s,'Data inválida.');return s
}
function cents(v,field){if(blank(v))return 0;check(typeof v==='number'&&Number.isFinite(v),'Valor numérico inválido: '+field);const c=Math.round(v*100);check(Number.isSafeInteger(c)&&Math.abs(v*100-c)<0.00001,'Precisão monetária inválida: '+field);return c}
function sheet(s,k){check(Array.isArray(s[k])&&s[k].every(Array.isArray),'Aba ausente: '+k);return s[k]}
const required=['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação'];
function importArchive(tables){
 check(tables&&typeof tables==='object','Arquivo inválido.');
 const launches=sheet(tables,'Lançamentos'),employees=sheet(tables,'Funcionários'),shifts=sheet(tables,'_Jornadas');
 for(const k of ['Despesas','Investimentos'])sheet(tables,k);
 check(required.every((k,i)=>norm(launches[0]?.[i])===norm(k)),'Cabeçalho de Lançamentos diferente do esperado.');
 const h=employees[2]||[];check(['Nome','Regime','Valor diária (R$)','Ativo','Observação'].every((x,i)=>norm(x)===norm(h[i])),'Cabeçalho de Funcionários incompatível.');
 const sh=shifts[2]||[];check(['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID'].every((x,i)=>norm(x)===norm(sh[i])),'Cabeçalho de Jornadas incompatível.');
 const history=[],warnings=[],dates=new Set();
 for(let i=1;i<launches.length;i++){
  const a=launches[i];if(a.slice(0,12).every(blank))continue;
  check(!blank(a[0]),'Lançamento sem data na linha '+(i+1));
  const day=date(a[0]);check(!dates.has(day),'Data duplicada no histórico: '+day);dates.add(day);
  const record={id:'legacy-day-'+day,date:day,sales:cents(a[1],'vendas'),commission:cents(a[2],'comissão'),extra:cents(a[3],'extra'),advance:cents(a[4],'adiantamento'),commissionBalance:cents(a[5],'saldo'),attendance:text(a[6]),daily:cents(a[7],'diária'),labor:cents(a[8],'funcionários'),expense:cents(a[9],'despesas'),result:cents(a[10],'resultado'),note:text(a[11]),sourceRow:i+1};
  if(record.sales-record.labor-record.expense!==record.result)warnings.push({row:i+1,type:'resultado-divergente'});
  if(record.commission+record.extra-record.advance!==record.commissionBalance)warnings.push({row:i+1,type:'saldo-comissao-divergente'});
  history.push(record);
 }
 const byMonth={};
 for(const r of history){const m=r.date.slice(0,7);const z=byMonth[m]||(byMonth[m]={days:0,sales:0,labor:0,expense:0,result:0});z.days++;for(const k of ['sales','labor','expense','result'])z[k]+=r[k]}
 // Preserve old employee schedules, payments and all raw cells. Do not reinterpret these as new obligations.
 return {schema:'barraca-legacy-v1',history,byMonth,warnings,lastDate:history.map(r=>r.date).sort().pop()||null,raw:clone(tables)};
}
function combined(archive,daily,from,to){
 check(archive?.schema==='barraca-legacy-v1','Histórico inválido.');const f=date(from),t=date(to);check(f<=t,'Período inválido.');
 check(daily&&Array.isArray(daily.shifts),'Diárias inválidas.');
 if(archive.lastDate)check(!daily.shifts.some(x=>x.date<=archive.lastDate),'Jornada nova sobrepõe o período histórico. Separe a competência antes de consolidar.');
 const old=archive.history.filter(x=>x.date>=f&&x.date<=t);
 const report=root.BarracaDiarias.report(daily,f,t);
 return {from:f,to:t,legacyDays:old.length,legacySales:old.reduce((n,r)=>n+r.sales,0),legacyLabor:old.reduce((n,r)=>n+r.labor,0),legacyExpense:old.reduce((n,r)=>n+r.expense,0),legacyResult:old.reduce((n,r)=>n+r.result,0),newLabor:report.expenseAccrued,newCashPaid:report.cashPaid,newOutstanding:report.outstanding};
}
root.BarracaLegacy={importArchive,combined,date};
})(globalThis);

;
/* Operações comerciais do novo painel. Não grava na planilha de origem. */
(function(root){
'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},clone=x=>JSON.parse(JSON.stringify(x));
const date=x=>{check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),'Data inválida.');const d=new Date(x+'T00:00:00Z');check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===x,'Data inválida.');return x};
const id=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x),'ID inválido.');return x};
const cents=x=>{check(Number.isSafeInteger(x)&&x>=0,'Valor inválido.');return x};
const label=x=>{check(typeof x==='string'&&x.trim().length>0&&x.length<=120,'Informe uma descrição válida.');return x.trim()};
const note=x=>String(x??'').slice(0,500);
function empty(){return {schema:1,cutover:null,archive:null,sales:[],expenses:[],investments:[],labor:root.BarracaDiarias.empty()}}
function verify(s){
 check(s&&s.schema===1,'Formato incompatível.');
 root.BarracaDiarias.verify(s.labor);
 if(s.archive!==null){check(s.archive?.schema==='barraca-legacy-v1','Histórico incompatível.');const rebuilt=root.BarracaLegacy.importArchive(s.archive.raw);check(JSON.stringify(rebuilt)===JSON.stringify(s.archive),'Histórico não confere com origem.');check(s.cutover&&(!rebuilt.lastDate||s.cutover>rebuilt.lastDate),'Data de transição inválida.');}
 if(s.cutover!==null)date(s.cutover);
 const after=d=>check(!s.cutover||d>=s.cutover,'Data anterior à transição. Consulte o histórico.');
 for(const k of ['sales','expenses','investments']){
  check(Array.isArray(s[k]),'Tabela inválida: '+k);
  check(new Set(s[k].map(x=>x.id)).size===s[k].length,'ID duplicado: '+k);
  for(const r of s[k]){id(r.id);date(r.date);after(r.date);cents(r.amount);check(typeof r.note==='string'&&r.note.length<=500,'Observação inválida.');if(k!=='sales')label(r.description);if(k==='expenses')label(r.category);if(k==='investments')check(['contribution','withdrawal','asset'].includes(r.kind),'Tipo de investimento inválido.');}
 }
 check(new Set(s.sales.map(x=>x.date)).size===s.sales.length,'Já existe fechamento de vendas nesta data.');
 for(const x of [...s.labor.shifts,...s.labor.payments,...(s.labor.allocations||[])])after(x.date);
 return s;
}
function apply(state,c){
 verify(state);const s=clone(state);
 switch(c.type){
 case 'archive':{
  check(!s.archive&&!s.sales.length&&!s.expenses.length&&!s.investments.length&&!s.labor.shifts.length&&!s.labor.payments.length,'Importe o histórico antes dos registros novos.');
  const a=root.BarracaLegacy.importArchive(c.tables);check(!a.warnings.length||(c.acceptHistoricalCommission===true&&a.warnings.every(w=>w.type==='saldo-comissao-divergente')),'Há divergências no histórico. Confira a origem.');
  s.archive=a;s.cutover=date(c.cutover);break;
 }
 case 'sale':s.sales.push({id:id(c.id),date:date(c.date),amount:cents(c.amount),note:note(c.note)});break;
 case 'expense':s.expenses.push({id:id(c.id),date:date(c.date),amount:cents(c.amount),category:label(c.category),description:label(c.description),note:note(c.note)});break;
 case 'investment':s.investments.push({id:id(c.id),date:date(c.date),amount:cents(c.amount),kind:c.kind,description:label(c.description),note:note(c.note)});break;
 case 'labor':s.labor=root.BarracaDiarias.apply(s.labor,c.command);break;
 default:throw Error('Ação desconhecida.');
 }
 return verify(s);
}
// Build the entire daily closing in memory; callers persist only the final verified state.
function closeDay(state,c){
 verify(state);check(state.archive&&state.cutover,'Importe o histórico antes do fechamento.');
 const day=date(c.date);check(day>=state.cutover,'Data anterior à transição.');
 check(!state.sales.some(x=>x.date===day),'Já existe fechamento de vendas nesta data.');
 check(Array.isArray(c.shifts)&&c.shifts.length<=100&&Array.isArray(c.expenses)&&c.expenses.length<=100,'Fechamento inválido.');
 check(new Set(c.shifts.map(x=>x.employeeId)).size===c.shifts.length,'Funcionário repetido.');
 let next=apply(state,{type:'sale',id:c.id,date:day,amount:c.amount,note:c.note});
 for(const x of c.shifts)next=apply(next,{type:'labor',command:{type:'shift',id:x.id,employeeId:x.employeeId,date:day,extra:x.extra??0,discount:x.discount??0}});
 for(const x of c.expenses){check(cents(x.amount)>0,'Despesa deve ser positiva.');next=apply(next,{type:'expense',id:x.id,date:day,amount:x.amount,category:x.category,description:x.description});}
 return {state:next,report:report(next,day,day)};
}
function report(s,from,to){
 verify(s);date(from);date(to);check(from<=to,'Período inválido.');
 const within=x=>x.date>=from&&x.date<=to;
 const total=(a)=>a.filter(within).reduce((n,x)=>n+x.amount,0);
 const history=(s.archive?.history||[]).filter(within);
 const old=Object.fromEntries(['sales','labor','expense','result'].map(k=>[k,history.reduce((n,x)=>n+x[k],0)]));
 const labor=root.BarracaDiarias.report(s.labor,from,to);
 const sales=total(s.sales),expenses=total(s.expenses);
 const investments=Object.fromEntries(['contribution','withdrawal','asset'].map(k=>[k,total(s.investments.filter(x=>x.kind===k))]));
 // Histórico preserva o resultado registrado. Novas despesas operacionais assumem pagamento na data.
 // Compras de estoque, transferências e integração externa ainda não incluídas.
 return {from,to,legacyDays:history.length,newDays:s.sales.filter(within).length,
 sales:old.sales+sales,operatingExpense:old.expense+expenses,laborAccrued:old.labor+labor.expenseAccrued,
 operatingResult:old.result+sales-expenses-labor.expenseAccrued,
 newOperatingCash:sales-expenses-labor.cashPaid,
 newNetCash:sales-expenses-labor.cashPaid+investments.contribution-investments.withdrawal-investments.asset,
 historicalCashAvailable:history.length===0,investments,labor,legacy:old};
}
root.BarracaBusiness={empty,verify,apply,report,closeDay};
})(globalThis);

;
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

;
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

;
/* Consolidação somente leitura de estados validados da Barraca e do Estoque.
 * Não mistura finanças pessoais, capital, consumo reembolsável e CMV.
 * O caixa histórico não é inferido quando faltam datas de pagamento/recebimento.
 */
(function(root){'use strict';
const check=(v,m)=>{if(!v)throw Error(m)};
const integer=n=>{check(Number.isSafeInteger(n)&&n>=0,'Valor em centavos inválido.');return n};
const money=n=>{const c=Math.round(n*100);check(typeof n==='number'&&Number.isFinite(n)&&Math.abs(n*100-c)<0.00001,'Valor monetário inválido.');return integer(c)};
const day=n=>{check(typeof n==='number'&&Number.isFinite(n)&&n>0&&n<100000,'Data de origem inválida.');return new Date((Math.floor(n)-25569)*86400000).toISOString().slice(0,10)};
const kinds=['sale','laborAccrued','laborPaid','expense','stockConsumed','stockPurchased','reimbursable','personal','reimbursementReceived','contribution','withdrawal','asset','legacyAdvance','legacyInvestment','legacyExpenseDetail'];
function collect(barraca,estoque){
 check(!estoque?.archive?.products?.some(p=>p.id==='p-homologacao'),'Estoque de homologação não pode integrar resultados reais.');
 root.BarracaBusiness.verify(barraca);check(barraca.archive,'Histórico da Barraca obrigatório.');
 const stock=root.EstoqueFIFO.replay(estoque),events=[],warnings=[];
 const add=(origin,id,date,kind,cents,extra={})=>{integer(cents);check(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date),'Data inválida.');events.push({origin,id,date,kind,cents,...extra})};
 const b=(...a)=>add('barraca',...a),s=(...a)=>add('estoque',...a);
 for(const x of barraca.archive.history){
  const extra={legacy:true};b(x.id+'-sale',x.date,'sale',x.sales,extra);b(x.id+'-labor',x.date,'laborAccrued',x.labor,extra);b(x.id+'-expense',x.date,'expense',x.expense,extra);
  if(x.advance)b(x.id+'-advance',x.date,'legacyAdvance',x.advance,extra);
 }
 for(const [i,a] of (barraca.archive.raw.Despesas||[]).slice(1).entries()){if(a[0]==null||a[0]==='')continue;const d=root.BarracaLegacy.date(a[0]);b('legacy-expense-detail-'+i,d,'legacyExpenseDetail',money(a[3]),{legacy:true});}
 for(const [i,a] of (barraca.archive.raw.Investimentos||[]).slice(1).entries()){if(a[0]==null||a[0]==='')continue;const d=root.BarracaLegacy.date(a[0]);b('legacy-investment-'+i,d,'legacyInvestment',money(a[3]),{legacy:true});}
 if(events.some(e=>e.kind==='legacyExpenseDetail'))warnings.push('Despesas detalhadas antigas preservadas separadamente; confira correspondência com o fechamento diário antes de somar.');
 for(const x of barraca.sales)b(x.id+'-sale',x.date,'sale',x.amount);
 for(const x of barraca.expenses)b(x.id+'-expense',x.date,'expense',x.amount);
 for(const x of barraca.investments)b(x.id+'-capital',x.date,x.kind,x.amount);
 for(const x of barraca.labor.shifts)b(x.id+'-labor',x.date,'laborAccrued',x.rate+x.extra-x.discount);
 for(const x of barraca.labor.payments)b(x.id+'-cash',x.date,'laborPaid',x.amount);
 for(const x of estoque.archive.raw.Movimentacoes.slice(1).filter(r=>r[0])){
  const type=String(x[2]).toUpperCase(),tag=String(x[10]||'').match(/\[FINALIDADE:([^\]]+)\]/i)?.[1]?.toUpperCase();
  let kind;if(type==='ENTRADA')kind='stockPurchased';else if(type==='SAIDA'&&tag==='CONSUMO_BARRACA')kind='stockConsumed';else if(type==='SAIDA'&&tag==='REEMBOLSAVEL')kind='reimbursable';else if(type==='SAIDA'&&tag==='PESSOAL')kind='personal';else{warnings.push('Movimento histórico com finalidade não confirmada: '+String(x[0]));continue}
  s('legacy-move-'+x[0],day(x[1]),kind,money(x[8]),{legacy:true,productId:String(x[3]),product:String(x[4]),quantity:x[6]});
 }
 for(const x of stock.moves){const kind=x.type==='ENTRADA'?'stockPurchased':({BUSINESS:'stockConsumed',REIMBURSABLE:'reimbursable',PERSONAL:'personal'}[x.purpose]);check(kind,'Finalidade inválida.');s('move-'+x.id,x.date,kind,x.cost,{productId:x.productId,product:stock.products.find(p=>p.id===x.productId)?.name||'',quantity:x.quantity/1000})}
 for(const x of stock.reimbursements.filter(x=>x.paidDate))s('receipt-'+x.id,x.paidDate,'reimbursementReceived',x.cost);
 for(const x of stock.legacyReimbursements.filter(x=>x.settlementDate))s('legacy-receipt-'+x.id,x.settlementDate,'reimbursementReceived',x.cost);
 if(stock.quarantine.length)warnings.push('Lotes em conferência: '+stock.quarantine.length+'. Seu valor não integra o saldo utilizável.');
 const unique=new Set();for(const e of events){const k=e.origin+'|'+e.id;check(!unique.has(k),'ID de evento repetido: '+k);unique.add(k)}
 return {schema:'central-integrated-v1',events,warnings,coverage:{barracaCutover:barraca.cutover,estoqueCutover:estoque.cutover},inventory:{activeProducts:stock.products.filter(p=>p.active).length,openLots:stock.lots.filter(l=>l.remaining>0).length,valueCents:stock.balances.reduce((n,x)=>n+x.cost,0),quarantineCents:stock.quarantine.reduce((n,x)=>n+Math.round(x.remaining*x.unitCents/1000),0),pendingReimbursements:[...stock.legacyReimbursements,...stock.reimbursements].filter(x=>x.status==='PENDENTE').reduce((n,x)=>n+x.cost,0)}};
}
function summary(data,month){
 check(data?.schema==='central-integrated-v1'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Competência inválida.');
 const v=Object.fromEntries(kinds.map(k=>[k,0])),seen=new Map(),costs=new Map();let historical=false,salesRecorded=false,consumptionRecorded=false;
 for(const e of data.events){check(kinds.includes(e.kind),'Evento desconhecido.');integer(e.cents);const key=e.origin+'|'+e.id,signature=JSON.stringify(e);if(seen.has(key)){check(seen.get(key)===signature,'Evento conflitante.');continue}seen.set(key,signature);if(e.date.slice(0,7)!==month)continue;v[e.kind]+=e.cents;if(e.kind==='sale')salesRecorded=true;if(e.kind==='stockConsumed')consumptionRecorded=true;if(e.legacy)historical=true;if(e.kind==='stockConsumed'){const k=e.productId;const x=costs.get(k)||{productId:k,product:e.product,cents:0,quantity:0};x.cents+=e.cents;x.quantity+=e.quantity;costs.set(k,x)}}
 const gross=v.sale-v.stockConsumed,operatingResult=gross-v.laborAccrued-v.expense;
 const fullNewPeriod=!!data.coverage.barracaCutover&&!!data.coverage.estoqueCutover&&month+'-01'>=data.coverage.barracaCutover&&month+'-01'>=data.coverage.estoqueCutover&&!historical;
 const estimatedCash=fullNewPeriod&&salesRecorded?v.sale-v.laborPaid-v.expense-v.stockPurchased+v.reimbursementReceived+v.contribution-v.withdrawal-v.asset:null;
 return {...v,month,gross,operatingResult,salesRecorded,consumptionRecorded,resultKnown:salesRecorded&&consumptionRecorded,margin:salesRecorded&&consumptionRecorded&&v.sale?operatingResult/v.sale*100:null,estimatedCash,cashStatus:fullNewPeriod&&salesRecorded?'estimado: vendas e compras consideradas recebidas/pagas no dia':'histórico ou período de transição: caixa não comprovado',costs:[...costs.values()].sort((a,b)=>b.cents-a.cents),warnings:data.warnings};
}
root.CentralIntegrated={collect,summary};
})(globalThis);

;
/* Fixed source; GET only, explicit separate Google Sheets read-only authorization. */
(function(root){'use strict';
const id='131XN2chQUktyQrQ6tyZ0a5eoU3FTO4hklc-7jqKqhaQ';
const ranges=Object.freeze([['Lançamentos','A1:L'],['Funcionários','A1:E'],['_Jornadas','A1:F'],['Despesas','A1:D'],['Investimentos','A1:D']].map(Object.freeze));
const scope='https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/userinfo.email openid';
const check=(v,m)=>{if(!v)throw Error(m)};
const email=x=>typeof x==='string'?x.trim().toLowerCase():'';
function convert(tables){
 const archive=root.BarracaLegacy.importArchive(tables);
 check(archive.history.length>0&&archive.lastDate,'Planilha sem lançamentos.');
 check(!archive.warnings.some(x=>x.type==='resultado-divergente'),'Fechamento diário divergente na origem; confira os valores na Barraca.');
 const next=new Date(archive.lastDate+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);
 // Projection of historical data for reading only; not a migration or restore.
 const state={...root.BarracaBusiness.empty(),archive,cutover:next.toISOString().slice(0,10)};
 root.BarracaBusiness.verify(state);
 const commission=archive.warnings.filter(x=>x.type==='saldo-comissao-divergente').length;
 const warnings=['Barraca: planilha original consultada diretamente. Custos históricos de funcionários são os totais registrados nos fechamentos; caixa e pagamentos não são inferidos.'];
 if(commission)warnings.push('Barraca: '+commission+' divergências históricas de saldo de comissão. Totais de funcionários preservados; confira pagamentos na origem.');
 return {backup:{format:'barraca-pilot-v1',data:state},warnings,lastDate:archive.lastDate,rows:archive.history.length};
}
function create({getToken,getAccount,fetcher=(...a)=>fetch(...a)}){
 let busy=false;
 async function get(url,token){
  const r=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
  check(getToken()===token,'Autorização da planilha alterada.');
  check(r.ok,r.status===401?'Autorização da planilha expirada.':r.status===403?'Google Sheets sem acesso. Confira a autorização de leitura e a ativação da API.':'Consulta da planilha indisponível (HTTP '+r.status+').');
  return r.json();
 }
 async function account(token){
  check(token,'Conecte a planilha atual da Barraca.');
  const a=await get('https://www.googleapis.com/oauth2/v3/userinfo',token);
  check(typeof a.sub==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(a.sub)&&email(a.email).includes('@')&&a.email_verified===true,'Identidade Google não confirmada.');
  return {id:a.sub,email:email(a.email)};
 }
 async function load(expectedEmail){
  check(!busy,'Consulta da planilha em andamento.');busy=true;
  try{
   const token=getToken(),expected=getAccount();check(token&&expected,'Conecte a planilha atual da Barraca.');
   const a=await account(token);check(a.id===expected&&a.email===email(expectedEmail),'As contas Google da planilha e do estoque são diferentes.');
   const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+id+'/values:batchGet');
   for(const [name,range] of ranges)url.searchParams.append('ranges',"'"+name+"'!"+range);
   url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');url.searchParams.set('dateTimeRenderOption','SERIAL_NUMBER');url.searchParams.set('majorDimension','ROWS');
   const x=await get(url.href,token);check(x?.spreadsheetId===id&&Array.isArray(x.valueRanges)&&x.valueRanges.length===ranges.length,'Resposta da planilha incompleta.');
   const tables={};
   for(const [i,[name]] of ranges.entries()){
    const v=x.valueRanges[i];check(typeof v?.range==='string'&&v.range.split('!')[0].replace(/^'|'$/g,'')===name&&v.majorDimension==='ROWS'&&Array.isArray(v.values)&&v.values.length<=10000&&v.values.every(row=>Array.isArray(row)&&row.every(cell=>cell===null||['string','number','boolean'].includes(typeof cell))),'Aba ausente ou inválida: '+name);
    tables[name]=v.values;
   }
   check(new TextEncoder().encode(JSON.stringify(tables)).length<=5*1024*1024,'Planilha excede limite de leitura.');
   const result=convert(tables),final=await account(token);check(final.id===expected&&final.email===a.email&&getAccount()===expected&&getToken()===token,'Conta da planilha alterada.');
   return {...result,source:'sheet',email:final.email,version:result.lastDate};
  }finally{busy=false}
 }
 return {identify:()=>account(getToken()),load};
}
root.CentralBarracaSheet={create,convert,scope};
})(globalThis);

;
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

;
// Google Sheets read-only collector. Credentials live only in Worker secrets.
const sheetsId='131XN2chQUktyQrQ6tyZ0a5eoU3FTO4hklc-7jqKqhaQ';
const sheetsRanges=[['Lançamentos','A1:L'],['Funcionários','A1:E'],['_Jornadas','A1:F'],['Despesas','A1:D'],['Investimentos','A1:D']];
const scope='https://www.googleapis.com/auth/spreadsheets.readonly';
const tokenUrl='https://oauth2.googleapis.com/token';
const check=(ok,code)=>{if(!ok){const e=Error(code);e.safeCode=code;throw e;}};
const utf8=s=>new TextEncoder().encode(s);
const b64url=arr=>btoa(Array.from(arr,b=>String.fromCharCode(b)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const part=obj=>b64url(utf8(JSON.stringify(obj)));
const timeZone='America/Sao_Paulo';

async function googleToken(raw,fetcher,now){
 let credential;
 try{credential=JSON.parse(raw)}catch{}
 check(credential?.type==='service_account'&&typeof credential.client_email==='string'&&/^[a-z0-9][a-z0-9._-]*@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(credential.client_email)&&typeof credential.private_key==='string'&&credential.private_key.length<=12000,'SHEETS_CREDENTIAL_MISSING');
 const m=credential.private_key.match(/^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----\s*$/);check(m,'SHEETS_CREDENTIAL_INVALID');
 let jwt;
 try{
  const pk=Uint8Array.from(atob(m[1].replace(/\s/g,'')),x=>x.charCodeAt(0));
  const key=await crypto.subtle.importKey('pkcs8',pk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const iat=Math.floor(now/1000);
  const unsigned=part({alg:'RS256',typ:'JWT'})+'.'+part({iss:credential.client_email,scope,aud:tokenUrl,iat,exp:iat+600});
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,utf8(unsigned));
  jwt=unsigned+'.'+b64url(new Uint8Array(signature));
 }catch{check(false,'SHEETS_CREDENTIAL_INVALID')}
 const response=await fetcher(tokenUrl,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt})});
 check(response.ok,'SHEETS_AUTH_FAILED');
 const result=await response.json();check(typeof result.access_token==='string'&&/^[a-zA-Z0-9._~-]{1,8192}$/.test(result.access_token),'SHEETS_AUTH_FAILED');
 return result.access_token;
}
export async function readSheets(env,{fetcher=fetch,now=Date.now()}={}){
 const token=await googleToken(env.SIA_SHEETS_SERVICE_ACCOUNT,fetcher,now);
 const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+sheetsId+'/values:batchGet');
 for(const [sheet,range] of sheetsRanges)url.searchParams.append('ranges',"'"+sheet+"'!"+range);
 url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
 url.searchParams.set('dateTimeRenderOption','SERIAL_NUMBER');
 url.searchParams.set('majorDimension','ROWS');
 const response=await fetcher(url,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)});
 check(response.ok,response.status===403||response.status===404?'SHEETS_ACCESS_MISSING':'SHEETS_READ_FAILED');
 const reader=response.body?.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});check(reader,'SHEETS_INVALID');
 let bytes=0,raw='';
 for(;;){const item=await reader.read();if(item.done)break;bytes+=item.value.length;if(bytes>5*1024*1024){await reader.cancel();check(false,'SHEETS_TOO_LARGE');}raw+=decoder.decode(item.value,{stream:true});}
 const result=JSON.parse(raw+decoder.decode()),tables={};
 check(result?.spreadsheetId===sheetsId&&Array.isArray(result.valueRanges)&&result.valueRanges.length===sheetsRanges.length,'SHEETS_INVALID');
 for(const [i,[name]] of sheetsRanges.entries()){
  const v=result.valueRanges[i];
  check(typeof v?.range==='string'&&v.range.split('!')[0].replace(/^'|'$/g,'')===name&&v.majorDimension==='ROWS'&&Array.isArray(v.values)&&v.values.length<=10000&&v.values.every(row=>Array.isArray(row)&&row.length<=12&&row.every(c=>c===null||['string','boolean','number'].includes(typeof c))),'SHEETS_INVALID');
  tables[name]=v.values;
 }
 return tables;
}
function months(now){
 const entries=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit'}).formatToParts(now);
 const year=Number(entries.find(p=>p.type==='year').value),month=Number(entries.find(p=>p.type==='month').value);
 return [`${year}-${String(month).padStart(2,'0')}`,new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7)];
}
export async function collectScheduled(env,{write,read=readSheets,now=Date.now()}){
 if(env.SIA_CRON_ENABLED!=='true'||env.SIA_ENABLED!=='true')return {status:'disabled',saved:0};
 check(env.STOCK_ACCOUNTS&&env.SIA_DB,'D1_BINDING_MISSING');
 check(/^[A-Za-z0-9_-]{1,80}$/.test(env.SIA_SYNC_OWNER_SUB||''),'SYNC_OWNER_MISSING');
 const owner=env.SIA_SYNC_OWNER_SUB;
 const bank=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
 check(bank?.environment==='production','STOCK_ENVIRONMENT');
 async function checkOwner(){
  const a=await env.STOCK_ACCOUNTS.prepare('SELECT active,role FROM stock_users WHERE subject=?').bind(owner).first();
  check(a?.active===1&&a.role==='admin','SYNC_OWNER_NOT_AUTHORIZED');
 }
 await checkOwner();
 const [stock,tables]=await Promise.all([
  env.STOCK_ACCOUNTS.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first(),
  read(env,{now})
 ]);
 check(Number.isSafeInteger(stock?.revision)&&stock.revision>=0&&typeof stock.payload==='string'&&utf8(stock.payload).length<=1800000,'STOCK_INVALID');
 const S=globalThis.CentralBarracaSheet,C=globalThis.CentralIntegrated;
 check(typeof S?.convert==='function'&&typeof C?.collect==='function','CENTRAL_BUILD_MISSING');
 let data;
 try{data=C.collect(S.convert(tables).backup.data,JSON.parse(stock.payload));}catch{check(false,'SOURCES_VALIDATION_FAILED');}
 const at=new Date(now).toISOString(),summary=[];
 for(const month of months(now)){
  const r=C.summary(data,month);
  if(!r.salesRecorded)continue;
  summary.push({format:'central-personal-summary-v1',month,exportedAt:at,sales:r.sale,labor:r.laborAccrued,expenses:r.expense,cmv:r.consumptionRecorded?r.stockConsumed:null,purchases:r.stockPurchased,operatingResult:r.resultKnown?r.operatingResult:null});
 }
 await checkOwner();
 let saved=0;
 for(const value of summary)if((await write(env.SIA_DB,owner,value)).status==='saved')saved++;
 return {status:summary.length?'checked':'no_sales',saved};
}

;
// Dates are the business key shared by the Barraca app and the old Sheet.
// Never sum two observations of the same date. Unresolved months keep their last verified summary.
const dateMatch=/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const money=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12;
const metrics=['sales','labor','expenses'];
function validDate(x){return typeof x==='string'&&dateMatch.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x}
export function normalizeDays(rows,periods){
 if(!Array.isArray(rows)||rows.length>63)throw Error('invalid_days');
 const seen=new Set(),normalized=[];
 for(const r of rows){
  if(!r||Object.keys(r).length!==4||!validDate(r.day)||!periods.includes(r.day.slice(0,7))||seen.has(r.day)||!(r.sales===null||money(r.sales))||!money(r.labor)||!money(r.expenses))throw Error('invalid_day');
  seen.add(r.day);normalized.push({day:r.day,sales:r.sales,labor:r.labor,expenses:r.expenses});
 }
 return normalized.sort((a,b)=>a.day.localeCompare(b.day));
}
export function toPeriods(now){
 const p=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'America/Sao_Paulo'}).formatToParts(now);
 const y=Number(p.find(i=>i.type==='year').value),m=Number(p.find(i=>i.type==='month').value);
 return [new Date(Date.UTC(y,m-1,1)).toISOString().slice(0,7),new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7)];
}
export function reconcileDays(sheet,app){
 const merged=new Map(),conflicts=new Set();
 for(const row of [...sheet,...app]){
  const older=merged.get(row.day);
  if(older){if(!metrics.every(k=>older[k]===row[k]))conflicts.add(row.day.slice(0,7));}
  else merged.set(row.day,row);
 }
 const sums=new Map();
 for(const day of merged.values()){
  const month=day.day.slice(0,7);
  if(conflicts.has(month))continue;
  const row=sums.get(month)||{month,sales:0,labor:0,expenses:0,hasSales:false};
  row.sales+=day.sales??0;row.labor+=day.labor;row.expenses+=day.expenses;row.hasSales||=day.sales!==null;
  sums.set(month,row);
 }
 const months=[...sums.values()].filter(x=>x.hasSales).map(({hasSales,...x})=>x);
 return {months,conflicts:[...conflicts].sort()};
}
export async function storeDays(db,owner,source,at,rows,periods){
 // Reject misuse of this helper even if a future caller supplies a new source.
 if(!['sheet','app'].includes(source))throw Error('invalid_source');
 const ordered=normalizeDays(rows,periods),data=JSON.stringify(ordered);
 const prev=await db.prepare('SELECT observed_at,payload FROM sia_barraca_days WHERE subject=? AND source=?').bind(owner,source).first();
 if(prev?.observed_at===at&&prev.payload!==data)throw Error('source_conflict');
 if(prev&&at>prev.observed_at){
  const expected=JSON.parse(prev.payload).filter(v=>periods.includes(v.day.slice(0,7)));
  const incoming=new Set(ordered.map(v=>v.day));
  if(expected.some(v=>!incoming.has(v.day)))throw Error('source_incomplete');
 }
 await db.prepare('INSERT INTO sia_barraca_days(subject,source,observed_at,payload) VALUES(?,?,?,?) ON CONFLICT(subject,source) DO UPDATE SET observed_at=excluded.observed_at,payload=excluded.payload WHERE excluded.observed_at>sia_barraca_days.observed_at').bind(owner,source,at,data).run();
 const result=await db.prepare('SELECT source,payload FROM sia_barraca_days WHERE subject=?').bind(owner).all();
 const inputs={sheet:[],app:[]};
 for(const record of result.results){
  if(!Object.hasOwn(inputs,record.source))continue;
  const filtered=JSON.parse(record.payload).filter(x=>periods.includes(x.day.slice(0,7)));
  inputs[record.source]=normalizeDays(filtered,periods);
 }
 return {ready:result.results.some(x=>x.source==='sheet'),...reconcileDays(inputs.sheet,inputs.app)};
}

;
const {acceptAppsPush,consolidateBarraca}=(()=>{
// Apps Script sends only current/prior monthly totals, never the sheet or user tokens.
const deny=(status,code)=>Response.json({code},{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const e=s=>new TextEncoder().encode(s);
const hm=/^[a-f0-9]{64}$/;
const period=/^20\d{2}-(0[1-9]|1[0-2])$/;
const safeInt=x=>Number.isSafeInteger(x)&&x>=0&&x<=1e12;
const blankBarraca={
 'Lançamentos':[['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação']],
 'Funcionários':[[],[],['Nome','Regime','Valor diária (R$)','Ativo','Observação']],
 '_Jornadas':[[],[],['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID']],
 'Despesas':[],'Investimentos':[]
};
async function acceptAppsPush(req,env,{now=Date.now(),write}){
 if(req.method!=='POST')return deny(405,'method');
 if(env.SIA_ENABLED!=='true'||env.SIA_APPS_PUSH_ENABLED!=='true'||!env.SIA_DB||!env.STOCK_ACCOUNTS||!hm.test(env.SIA_APPS_PUSH_SECRET||'')||!/^[A-Za-z0-9_-]{1,80}$/.test(env.SIA_SYNC_OWNER_SUB||''))return deny(503,'disabled');
 const signature=req.headers.get('X-SIA-Signature');
 if(!hm.test(signature||''))return deny(401,'unauthorized');
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')||!req.body)return deny(400,'format');
 const rd=req.body.getReader(),chunks=[];let size=0;
 while(true){const {value,done}=await rd.read();if(done)break;size+=value.length;if(size>10500){await rd.cancel();return deny(413,'too_large');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 const key=await crypto.subtle.importKey('raw',e(env.SIA_APPS_PUSH_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(signature.match(/../g),x=>parseInt(x,16)),bytes))return deny(401,'unauthorized');
 let payload;
 try{payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return deny(400,'format');}
 const stamp=typeof payload?.collectedAt==='string'?Date.parse(payload.collectedAt):NaN;
 if(!Number.isFinite(stamp)||Math.abs(now-stamp)>300000||new Date(stamp).toISOString()!==payload.collectedAt)return deny(400,'expired');
 const periods=toPeriods(stamp),daily=payload.format==='sia-barraca-daily-v2';
 if(!daily&&env.SIA_DAILY_ENABLED==='true'){
  const ready=await env.SIA_DB.prepare("SELECT observed_at FROM sia_barraca_days WHERE subject=? AND source='sheet'").bind(env.SIA_SYNC_OWNER_SUB).first();
  if(ready)return deny(409,'daily_required');
 }
 if(daily&&env.SIA_DAILY_ENABLED!=='true')return deny(503,'daily_disabled');
 if(Object.keys(payload).length!==3)return deny(400,'format');
 if(!daily&&(payload.format!=='sia-barraca-monthly-v1'||!Array.isArray(payload.months)||!payload.months.length||payload.months.length>2))return deny(400,'format');
 if(!daily&&(new Set(payload.months.map(row=>row?.month)).size!==payload.months.length||!payload.months.every(x=>x&&Object.keys(x).length===4&&period.test(x.month)&&periods.includes(x.month)&&[x.sales,x.labor,x.expenses].every(safeInt))))return deny(400,'format');
 let rows;
 if(daily)try{rows=normalizeDays(payload.days,periods);}catch{return deny(400,'format');}
 try{
  let batch={ready:true,months:payload.months,conflicts:[]};
  if(daily)batch=await storeDays(env.SIA_DB,env.SIA_SYNC_OWNER_SUB,'sheet',payload.collectedAt,rows,periods);
  return await consolidateBarraca(env,env.SIA_SYNC_OWNER_SUB,payload.collectedAt,batch,write);
 }catch{return deny(503,'sources_unavailable');}
}
async function consolidateBarraca(env,owner,at,batch,write){
 if(!batch.ready)return Response.json({status:'awaiting_sheet',saved:0},{headers:{'Cache-Control':'no-store'}});
 try{
  const scope=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
  if(scope?.environment!=='production')return deny(503,'stock_unavailable');
  const admin=()=>env.STOCK_ACCOUNTS.prepare('SELECT role,active FROM stock_users WHERE subject=?').bind(owner).first();
  const user=await admin();if(user?.role!=='admin'||user.active!==1)return deny(403,'owner_unavailable');
  const row=await env.STOCK_ACCOUNTS.prepare('SELECT revision,payload FROM stock_state WHERE id=1').first();
  if(!Number.isSafeInteger(row?.revision)||typeof row.payload!=='string'||e(row.payload).length>1800000)return deny(503,'stock_unavailable');
  const B=globalThis.BarracaBusiness,L=globalThis.BarracaLegacy,C=globalThis.CentralIntegrated;
  const consolidated=C.collect({...B.empty(),cutover:'1900-01-01',archive:L.importArchive(blankBarraca)},JSON.parse(row.payload));
  const present=await admin();if(present?.role!=='admin'||present.active!==1)return deny(403,'owner_unavailable');
  let saved=0;
  for(const row of batch.months){
   const r=C.summary(consolidated,row.month),cmv=r.consumptionRecorded?r.stockConsumed:null;
   const value={format:'central-personal-summary-v1',month:row.month,exportedAt:at,sales:row.sales,labor:row.labor,expenses:row.expenses,cmv,purchases:r.stockPurchased,operatingResult:cmv===null?null:row.sales-row.labor-row.expenses-cmv};
   const status=(await write(env.SIA_DB,owner,value)).status;
   if(status==='missing')return deny(503,'publish_unavailable');
   if(status==='saved')saved++;
  }
  return Response.json({status:batch.conflicts.length?'conflict':'checked',saved,conflicts:batch.conflicts},{headers:{'Cache-Control':'no-store'}});
 }catch{return deny(503,'sources_unavailable');}
}

return {acceptAppsPush,consolidateBarraca};
})();
;




const sources={
 'https://central-financeira-5oc.pages.dev':{method:'PUT',aud:'813189699634-3q83oirrh1743qptn2i2ij9q9ud10r17.apps.googleusercontent.com'},
 'https://personal-financeiro.pages.dev':{method:'GET',aud:'813189699634-kavqlsrb1sa3m0aeb5anhahd2oqhh6ba.apps.googleusercontent.com'}
};
const period=/^20\d{2}-(0[1-9]|1[0-2])$/;
const stamp=/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const fields=['sales','labor','expenses','cmv','operatingResult','purchases'];
const amount=v=>Number.isSafeInteger(v)&&Math.abs(v)<=10**12;
function validate(s,month,now){
 if(!s||typeof s!=='object'||Object.keys(s).length!==9||s.format!=='central-personal-summary-v1'||s.month!==month||typeof s.exportedAt!=='string'||!stamp.test(s.exportedAt)||!Number.isFinite(Date.parse(s.exportedAt))||new Date(s.exportedAt).toISOString()!==s.exportedAt||Date.parse(s.exportedAt)>now+300000)throw Error('Resumo inválido.');
 if(!['sales','labor','expenses','cmv'].every(k=>s[k]===null||amount(s[k])&&s[k]>=0)||!amount(s.purchases)||s.purchases<0||!(s.operatingResult===null||amount(s.operatingResult)))throw Error('Valores inválidos.');
 if(s.sales===null?(s.labor!==null||s.expenses!==null):(s.labor===null||s.expenses===null))throw Error('Cobertura inválida.');
 if(s.sales===null||s.cmv===null?s.operatingResult!==null:s.operatingResult!==s.sales-s.labor-s.expenses-s.cmv)throw Error('Resultado não confere.');
 return {format:s.format,month,exportedAt:s.exportedAt,...Object.fromEntries(fields.map(k=>[k,s[k]]))};
}
async function readJson(req,max=4096){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')||!req.body)throw Error('Formato inválido.');
 const reader=req.body.getReader();const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,raw='';
 while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>max){await reader.cancel();throw Error('Resumo excede o limite.');}raw+=decoder.decode(value,{stream:true})}
 return JSON.parse(raw+decoder.decode());
}
async function writeSummary(db,subject,summary){
 const {month,exportedAt}=summary;
 const payload=JSON.stringify(summary),metrics=JSON.stringify(fields.map(k=>summary[k]));
 const write=await db.prepare('INSERT INTO sia_business_summary(subject, month, observed_at, metrics, payload) VALUES(?,?,?,?,?) ON CONFLICT(subject, month) DO UPDATE SET observed_at=excluded.observed_at, metrics=excluded.metrics, payload=CASE WHEN excluded.metrics=sia_business_summary.metrics THEN sia_business_summary.payload ELSE excluded.payload END WHERE excluded.observed_at>sia_business_summary.observed_at').bind(subject,month,exportedAt,metrics,payload).run();
 const row=await db.prepare('SELECT observed_at,metrics,payload FROM sia_business_summary WHERE subject=? AND month=?').bind(subject,month).first();
 if(!row)return {status:'missing'};
 if(row.metrics!==metrics)return {status:'conflict'};
 return {status:write.meta?.changes&&row.payload===payload?'saved':'unchanged'};
}
export function createRelay({verify,now=Date.now}={}){
 const identity=new Map();
 const auth=verify||((token,aud)=>{
  if(!identity.has(aud))identity.set(aud,globalThis.EstoqueGoogleIdentity.create({clientId:aud}));
  return identity.get(aud).verify(token);
 });
 return {async fetch(req,env){
  const origin=req.headers.get('Origin'),policy=origin&&Object.hasOwn(sources,origin)?sources[origin]:null;
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin',...(policy?{'Access-Control-Allow-Origin':origin}:{})};
  const json=(status,data)=>Response.json(data,{status,headers});
  const url=new URL(req.url),month=url.searchParams.get('month');
  if(url.pathname!=='/v1/business-summary')return json(404,{error:'Rota inexistente.'});
  if(!policy)return json(403,{error:'Origem não autorizada.'});
  if(env.SIA_ENABLED!=='true'||!env.SIA_DB||!env.STOCK_ACCOUNTS)return json(503,{error:'Sincronização ainda não ativada.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':policy.method,'Access-Control-Allow-Headers':'Authorization, Content-Type'}});
  if(req.method!==policy.method)return json(405,{error:'Método não permitido.'});
  if(!month||url.searchParams.getAll('month').length!==1||!period.test(month))return json(400,{error:'Competência inválida.'});
  const bearer=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
  if(!bearer)return json(401,{error:'Autenticação necessária.'});
  let subject;
  try{subject=(await auth(bearer,policy.aud)).subject;if(typeof subject!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(subject))throw Error();}
  catch{return json(401,{error:'Sessão inválida.'});}
  try{
   const scope=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
   if(scope?.environment!=='production')return json(503,{error:'Cadastro de origem indisponível.'});
   const user=await env.STOCK_ACCOUNTS.prepare('SELECT role,active FROM stock_users WHERE subject=?').bind(subject).first();
   if(user?.active!==1||user.role!=='admin')return json(403,{error:'Acesso administrativo necessário.'});
   const db=env.SIA_DB;
   const read=()=>db.prepare('SELECT observed_at,metrics,payload FROM sia_business_summary WHERE subject=? AND month=?').bind(subject,month).first();
   if(req.method==='GET'){
    const row=await read();
    return row?json(200,{summary:validate(JSON.parse(row.payload),month,now()),observedAt:row.observed_at}):json(404,{code:'summary_missing',error:'Resumo ainda indisponível.'});
   }
   if(env.SIA_DAILY_ENABLED==='true'&&subject===env.SIA_SYNC_OWNER_SUB){
    const authoritative=await db.prepare("SELECT observed_at FROM sia_barraca_days WHERE subject=? AND source='sheet'").bind(subject).first();
    if(authoritative)return json(409,{error:'Esta competência é atualizada pela integração diária.'});
   }
   let summary;try{summary=validate(await readJson(req),month,now());}catch{return json(400,{error:'Resumo inválido.'});}
   const result=await writeSummary(db,subject,summary);
   if(result.status==='missing')return json(503,{error:'Gravação não confirmada.'});
   if(result.status==='conflict')return json(409,{error:'Já existe um resumo mais recente ou conflitante.'});
   return json(200,{status:result.status,checkedAt:new Date(now()).toISOString()});
  }catch{return json(503,{error:'Sincronização indisponível.'});}
 }};
}
const barracaOrigin='https://controle-barraca.pages.dev';
const barracaAudience='813189699634-1ed33gp9lstfkev1q492po6tqnhmnjr0.apps.googleusercontent.com';
function createClosingIngress(verify,now){
 let verifier;
 return async(req,env)=>{
  const origin=req.headers.get('Origin');
  if(origin!==barracaOrigin)return Response.json({code:'origin'},{status:403});
  const headers={'Access-Control-Allow-Origin':barracaOrigin,'Vary':'Origin','Cache-Control':'no-store'};
  const json=(status,code)=>Response.json({code},{status,headers});
  if(env.SIA_ENABLED!=='true'||env.SIA_DAILY_ENABLED!=='true'||!env.SIA_DB||!env.STOCK_ACCOUNTS)return json(503,'disabled');
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'PUT','Access-Control-Allow-Headers':'Authorization, Content-Type'}});
  if(req.method!=='PUT')return json(405,'method');
  const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
  if(!token)return json(401,'authorization');
  let subject;
  try{
   const checkToken=verify||((value,aud)=>{verifier??=globalThis.EstoqueGoogleIdentity.create({clientId:aud});return verifier.verify(value);});
   subject=(await checkToken(token,barracaAudience)).subject;
  }catch{return json(401,'authorization');}
  if(typeof subject!=='string'||!/^[-_a-zA-Z0-9]{1,80}$/.test(subject)||subject!==env.SIA_SYNC_OWNER_SUB)return json(403,'owner');
  try{
   const account=await env.STOCK_ACCOUNTS.prepare('SELECT role,active FROM stock_users WHERE subject=?').bind(subject).first();
   if(account?.role!=='admin'||account.active!==1)return json(403,'owner');
   const bank=await env.STOCK_ACCOUNTS.prepare('SELECT environment FROM stock_environment WHERE id=1').first();
   if(bank?.environment!=='production')return json(503,'source');
   let at,rows;
   const time=now(),periods=toPeriods(time);
   try{
    const payload=await readJson(req,10500);
    const stamp=Date.parse(payload?.collectedAt);
    if(payload?.format!=='sia-barraca-daily-v2'||Object.keys(payload).length!==3||!Number.isFinite(stamp)||Math.abs(stamp-time)>300000||new Date(stamp).toISOString()!==payload.collectedAt)throw Error();
    at=payload.collectedAt;rows=normalizeDays(payload.days,periods);
   }catch{return json(400,'packet');}
   const batch=await storeDays(env.SIA_DB,subject,'app',at,rows,periods);
   const result=await consolidateBarraca(env,subject,at,batch,(db,owner,value)=>writeSummary(db,owner,validate(value,value.month,now())));
   return new Response(result.body,{status:result.status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  }catch{return json(503,'publish');}
 };
}
export function createSiaWorker({verify,now=Date.now,read}={}){
 const relay=createRelay({verify,now});
 const closing=createClosingIngress(verify,now);
 return {async fetch(req,env){
  if(new URL(req.url).pathname==='/v1/barraca/closing')return closing(req,env);
  if(new URL(req.url).pathname==='/v1/barraca/scheduled'){
   try{return await acceptAppsPush(req,env,{now:now(),write:(db,subject,summary)=>writeSummary(db,subject,validate(summary,summary.month,now()))});}
   catch{return Response.json({code:'push_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
  return relay.fetch(req,env);
 },async scheduled(_controller,env){
  try{
   const result=await collectScheduled(env,{read,now:now(),write:(db,subject,summary)=>writeSummary(db,subject,validate(summary,summary.month,now()))});
   // Emit status/count only; never identities, transaction contents or credentials.
   console.log('SIA_CRON',result.status,result.saved);
  }catch(e){
   console.error('SIA_CRON_FAILED',e.safeCode||'COLLECTION_FAILED');
   throw Error('SIA_CRON_FAILED');
  }
 }};
}
export default createSiaWorker();
