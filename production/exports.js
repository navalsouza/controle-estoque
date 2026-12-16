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
const moneyHeader=h=>h.includes('(R$)');
const dateHeader=h=>h==='Data'||h==='Pagamento';
function dateSerial(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-03-01')return null;
 const time=Date.parse(value+'T00:00:00Z');
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)return null;
 return time/86400000+25569;
}
function displayValue(header,value){
 if(value===null)return '—';
 if(typeof value==='number')return moneyHeader(header)?value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):value.toLocaleString('pt-BR',{maximumFractionDigits:3});
 if(dateHeader(header)&&dateSerial(value)!==null)return value.split('-').reverse().join('/');
 return value;
}
function workbook(report){
 validate(report);
 const last=String.fromCharCode(64+report.headers.length),headerRow=report.notes.length+2;
 const rows=[[report.title],...report.notes.map(x=>[x]),report.headers,...report.rows];
 const data=rows.map((row,i)=>{
  const intro=i<headerRow,style=i===0?1:i<headerRow-1?2:i===headerRow-1?3:0;
  const height=i===0?' ht="30" customHeight="1"':i<headerRow-1?' ht="30" customHeight="1"':i===headerRow-1?' ht="25" customHeight="1"':'';
  return '<row r="'+(i+1)+'"'+height+'>'+row.map((value,j)=>{
   const ref=String.fromCharCode(65+j)+(i+1),h=report.headers[j];
   if(value===null)return '<c r="'+ref+'"/>';
   if(!intro&&dateHeader(h)&&dateSerial(value)!==null)return '<c r="'+ref+'" s="6"><v>'+dateSerial(value)+'</v></c>';
   if(typeof value==='number')return '<c r="'+ref+'" s="'+(moneyHeader(h)?4:5)+'"><v>'+value+'</v></c>';
   return '<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+esc(value)+'</t></is></c>';
  }).join('')+'</row>';
 }).join('');
 const cols=report.headers.map((h,j)=>{
  let width=h.length+4;
  for(const row of report.rows)width=Math.max(width,String(displayValue(h,row[j])).length+3);
  return '<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+Math.min(48,Math.max(12,width))+'" customWidth="1"/>';
 }).join('');
 const merges=report.headers.length>1?'<mergeCells count="'+(headerRow-1)+'">'+Array.from({length:headerRow-1},(_,i)=>'<mergeCell ref="A'+(i+1)+':'+last+(i+1)+'"/>').join('')+'</mergeCells>':'';
 const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
 const styles=xml+'<styleSheet xmlns="'+ns+'"><numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00;[Red]-&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.###"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF174F78"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'+[164,165,166].map(id=>'<xf numFmtId="'+id+'" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip({
 '[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><bookViews><workbookView/></bookViews><sheets><sheet name="Relatório" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles,
 'xl/worksheets/sheet1.xml':xml+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="'+headerRow+'" topLeftCell="A'+(headerRow+1)+'" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A'+(headerRow+1)+'" sqref="A'+(headerRow+1)+'"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+data+'</sheetData><autoFilter ref="A'+headerRow+':'+last+rows.length+'"/>'+merges+'</worksheet>'
 });
}
const cash=n=>{if(!Number.isSafeInteger(n))throw Error('Valor inválido.');return n/100};
const sumMoney=rows=>{const n=rows.reduce((s,x)=>s+x,0);return displayValue('Valor (R$)',cash(n))};
const quantity=n=>{if(!Number.isSafeInteger(n))throw Error('Quantidade inválida.');return n/1000};
function stock(products,classify,critical=false){
 const selected=products.filter(p=>!critical||p.active&&['faltando','muito-baixo'].includes(classify(p)));const rows=selected.map(p=>[p.name,p.category,p.unit,quantity(p.quantity),quantity(p.min),quantity(p.ideal),p.active?'Ativo':'Inativo',classify(p),cash(p.cost)]);
 return {title:critical?'Estoque crítico':'Estoque atual',headers:['Produto','Categoria','Unidade','Saldo','Mínimo','Ideal','Cadastro','Situação','Valor (R$)'],rows,notes:['Posição consultada no servidor. Valores são custos, não preços de venda.','Total dos produtos listados: '+sumMoney(selected.map(p=>p.cost))]};
}
function history(rows,month){return {title:'Histórico de movimentações',headers:['Data','Tipo','Produto','Responsável','Quantidade','Unidade','Valor (R$)'],rows:rows.map(r=>[r.date,r.type,r.name,r.actor,quantity(r.quantity),r.unit,cash(r.cost)]),notes:['Competência: '+month,'Inclui registros anteriores à migração disponíveis na consulta.','Entradas: '+sumMoney(rows.filter(r=>r.type==='ENTRADA').map(r=>r.cost))+' | Saídas: '+sumMoney(rows.filter(r=>r.type==='SAIDA').map(r=>r.cost))]}}
function shopping(selection){return {title:'Lista de compras',headers:['Produto','Categoria','Unidade','Comprar','Estimativa (R$)','Referência'],rows:selection.list.map(r=>[r.name,r.category,r.unit,quantity(r.buy),r.estimate===null?null:cash(r.estimate),root.EstoqueShopping?.source(r)||'Não informada']),notes:['Subtotal conhecido: '+displayValue('Valor (R$)',cash(selection.known)),'Itens sem referência de preço: '+selection.unknown,'Planejamento, não registro de entrada. Estimativa pela última entrada positiva, custo médio atual ou preço manual; não é cotação.']}}
function reimbursements(items){return {title:'Reembolsos',headers:['Data','Produto (ID)','Situação','Valor (R$)','Pagamento'],rows:items.map(x=>[x.date,x.productId,x.status,cash(x.cost),x.paidDate??null]),notes:['Consulta administrativa; inclui registros disponíveis no servidor.','Pendentes: '+sumMoney(items.filter(x=>x.status==='PENDENTE').map(x=>x.cost))]}}
function finance(data,month){return {title:'Relatório financeiro mensal',headers:['Indicador','Valor (R$)'],rows:[['Compras',cash(data.purchases)],['Consumo comercial',cash(data.businessConsumption)],['Consumo pessoal',cash(data.personalConsumption)],['Consumo reembolsável',cash(data.reimbursableConsumption)],['Saídas sem finalidade',cash(data.unclassifiedConsumption)],['Consumo total',cash(data.totalConsumption)],['Reembolsos recebidos',cash(data.reimbursementsReceived)],['Reembolsos pendentes até o mês',cash(data.pendingReimbursements)]],notes:['Competência: '+month,'Histórico anterior e posterior à migração. Não representa lucro ou faturamento.']}}
root.EstoqueExports={validate,workbook,stock,history,shopping,reimbursements,finance,displayValue};
})(globalThis);
