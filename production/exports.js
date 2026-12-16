(function(root){'use strict';
// Minimal native OOXML workbook with stored ZIP entries; never evaluate user text as formulas.
const enc=new TextEncoder();
const esc=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
function validate(report){
 if(!report||typeof report.title!=='string'||!Array.isArray(report.headers)||!report.headers.length||report.headers.length>26||!Array.isArray(report.rows)||report.rows.length>20000||!Array.isArray(report.notes))throw Error('Relatório inválido ou grande demais.');
 for(const row of report.rows){if(!Array.isArray(row)||row.length!==report.headers.length||row.some(v=>v!==null&&typeof v!=='string'&&!(typeof v==='number'&&Number.isFinite(v))))throw Error('Célula inválida.')}
 return report;
}
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
function crc(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function zip(files){
 const chunks=[],directory=[];let offset=0,dirSize=0;
 for(const [name,text] of Object.entries(files)){
  const n=enc.encode(name),b=enc.encode(text),sum=crc(b);
  const h=new Uint8Array(30+n.length),v=new DataView(h.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,sum,true);v.setUint32(18,b.length,true);v.setUint32(22,b.length,true);v.setUint16(26,n.length,true);h.set(n,30);
  const d=new Uint8Array(46+n.length),w=new DataView(d.buffer);
  w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,sum,true);w.setUint32(20,b.length,true);w.setUint32(24,b.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);d.set(n,46);
  chunks.push(h,b);directory.push(d);offset+=h.length+b.length;dirSize+=d.length;
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,directory.length,true);v.setUint16(10,directory.length,true);v.setUint32(12,dirSize,true);v.setUint32(16,offset,true);
 const out=new Uint8Array(offset+dirSize+22);let pos=0;for(const c of [...chunks,...directory,end]){out.set(c,pos);pos+=c.length}return out;
}
function workbook(report){
 validate(report);
 const rows=[[report.title],...report.notes.map(x=>[x]),report.headers,...report.rows];
 const data=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((value,j)=>{
  const ref=String.fromCharCode(65+j)+(i+1);
  if(value===null)return '<c r="'+ref+'"/>';
  if(typeof value==='number')return '<c r="'+ref+'"><v>'+value+'</v></c>';
  return '<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+esc(value)+'</t></is></c>';
 }).join('')+'</row>').join('');
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 return zip({
 '[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Relatório" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':xml+'<worksheet xmlns="'+ns+'"><sheetData>'+data+'</sheetData></worksheet>'
 });
}
const cash=n=>{if(!Number.isSafeInteger(n))throw Error('Valor inválido.');return n/100};
const quantity=n=>{if(!Number.isSafeInteger(n))throw Error('Quantidade inválida.');return n/1000};
function stock(products,classify,critical=false){
 const rows=products.filter(p=>!critical||p.active&&['faltando','muito-baixo'].includes(classify(p))).map(p=>[p.name,p.category,p.unit,quantity(p.quantity),quantity(p.min),quantity(p.ideal),p.active?'Ativo':'Inativo',classify(p),cash(p.cost)]);
 return {title:critical?'Estoque crítico':'Estoque atual',headers:['Produto','Categoria','Unidade','Saldo','Mínimo','Ideal','Cadastro','Situação','Valor (R$)'],rows,notes:['Posição consultada no servidor. Valores são custos, não preços de venda.']};
}
function history(rows,month){return {title:'Histórico de movimentações',headers:['Data','Tipo','Produto','Responsável','Quantidade','Unidade','Valor (R$)'],rows:rows.map(r=>[r.date,r.type,r.name,r.actor,quantity(r.quantity),r.unit,cash(r.cost)]),notes:['Competência: '+month,'Inclui registros anteriores à migração disponíveis na consulta.']}}
function shopping(selection){return {title:'Lista de compras',headers:['Produto','Categoria','Unidade','Comprar','Estimativa (R$)'],rows:selection.list.map(r=>[r.name,r.category,r.unit,quantity(r.buy),r.estimate===null?null:cash(r.estimate)]),notes:['Subtotal conhecido (R$): '+cash(selection.known),'Itens sem referência de preço: '+selection.unknown,'Planejamento, não registro de entrada. Estimativa pelo custo médio do saldo atual.']}}
function reimbursements(items){return {title:'Reembolsos',headers:['Data','Produto (ID)','Situação','Valor (R$)','Pagamento'],rows:items.map(x=>[x.date,x.productId,x.status,cash(x.cost),x.paidDate??null]),notes:['Consulta administrativa; inclui registros disponíveis no servidor.']}}
function finance(data,month){return {title:'Relatório financeiro mensal',headers:['Indicador','Valor (R$)'],rows:[['Compras',cash(data.purchases)],['Consumo comercial',cash(data.businessConsumption)],['Consumo pessoal',cash(data.personalConsumption)],['Consumo reembolsável',cash(data.reimbursableConsumption)],['Saídas sem finalidade',cash(data.unclassifiedConsumption)],['Consumo total',cash(data.totalConsumption)],['Reembolsos recebidos',cash(data.reimbursementsReceived)],['Reembolsos pendentes até o mês',cash(data.pendingReimbursements)]],notes:['Competência: '+month,'Histórico anterior e posterior à migração. Não representa lucro ou faturamento.']}}
root.EstoqueExports={validate,workbook,stock,history,shopping,reimbursements,finance};
})(globalThis);
