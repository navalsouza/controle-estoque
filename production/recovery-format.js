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
