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
