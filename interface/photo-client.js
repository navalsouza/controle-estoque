/* Private, separate image history; staging only. JPEG thumbnails, never URLs or SVG. */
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
function validateArchive(x){check(x?.format==='estoque-homologacao-fotos-v1'&&Array.isArray(x.events)&&x.events.length<=1000,'Backup de fotos inválido.');const seen=new Set(),latest=new Map();let size=0;
 for(const e of x.events){id(e.id);id(e.productId);check(!seen.has(e.id)&&Number.isSafeInteger(e.version)&&e.version===(latest.get(e.productId)||0)+1,'Histórico de fotos divergente.');check(typeof e.actor==='string'&&e.actor.length>0&&e.actor.length<=120&&typeof e.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(e.date),'Registro inválido.');photo(e.jpeg);size+=e.jpeg?.length||0;seen.add(e.id);latest.set(e.productId,e.version)}
 check(size<=totalLimit,'Histórico de fotos acima do limite.');return x;
}

// Strip APP1–APP15 and COM from the browser-generated JPEG header only.
// The existing strict validator and server-side checks remain unchanged.
function stripMetadata(value){
 const b=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
 check(b[0]===255&&b[1]===216,'JPEG inválido.');
 const out=[255,216];let i=2;
 while(i<b.length-2){
  const start=i;check(b[i++]===255,'JPEG inválido.');
  while(i<b.length&&b[i]===255)i++;
  const marker=b[i++];
  if(marker===218){for(let j=start;j<b.length;j++)out.push(b[j]);return btoa(out.map(x=>String.fromCharCode(x)).join(''))}
  check(marker!==217&&i+2<=b.length,'JPEG inválido.');
  const len=b[i]*256+b[i+1];check(len>=2&&i+len<=b.length,'JPEG truncado.');
  if(!(marker>=225&&marker<=239)&&marker!==254){for(let j=start;j<i+len;j++)out.push(b[j])}
  i+=len;
 }
 throw Error('JPEG inválido.');
}
async function compress(file){
 check(file&&['image/jpeg','image/png','image/webp'].includes(file.type)&&file.size>0&&file.size<=12*1024*1024,'Escolha JPEG, PNG ou WebP de até 12 MB.');
 const img=await createImageBitmap(file);try{check(img.width>0&&img.height>0&&img.width*img.height<=50000000,'Imagem grande demais.');
 for(const side of [640,480,360,256,192]){const scale=Math.min(1,side/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
 for(const q of [.83,.72,.60,.48]){const raw=canvas.toDataURL('image/jpeg',q).split(',')[1];if(raw){const clean=stripMetadata(raw);if(clean.length<=limit)return photo(clean)}}}
 throw Error('Não foi possível reduzir a foto. Escolha outra.');
 }finally{img.close()}
}
function url(jpeg){const b=photo(jpeg);return b===null?null:'data:image/jpeg;base64,'+b}
root.EstoquePhotoClient={compress,url,validateArchive,photo};
})(globalThis);