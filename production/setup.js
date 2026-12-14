'use strict';
const $=id=>document.getElementById(id),api='https://controle-estoque-api-producao.cb-souza03.workers.dev/api/stock',client='813189699634-20sv95g6mqmlhtf5ahv2pplunvql7svg.apps.googleusercontent.com';
let token=null,identity=null,verified=null,busy=false,generation=0;
const status=s=>{$('status').textContent=s};
const quote=s=>"'"+s.replace(/'/g,"''")+"'";
function update(){ $('commit').disabled=busy||!verified||verified.positiveOrphans>0||!$('confirmed').checked; $('preview').disabled=busy; $('makeSql').disabled=busy; $('refreshIdentity').disabled=busy; }
function clearPreview(){verified=null;$('confirmed').checked=false;$('summary').textContent='Nenhum arquivo conferido.';update()}
function reset(){generation++;token=null;identity=null;busy=false;clearPreview();$('identity').hidden=true;$('migration').hidden=true;$('logout').hidden=true;$('sql').textContent='';$('username').value='';$('file').value='';$('copySql').disabled=true;}
async function call(action,input={}){
 if(!token)throw Error('Entre com o Google.');
 const res=await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,input}),credentials:'omit',cache:'no-store',redirect:'error'});
 const data=await res.json().catch(()=>({}));if(!res.ok)throw Error((data.error||'Falha no servidor')+' (HTTP '+res.status+')');return data;
}
async function refresh(){
 const n=generation,d=await call('identity');if(n!==generation)return;identity=d;
 $('identity').hidden=false;$('logout').hidden=false;
 $('profile').textContent=d.email+' — '+(d.profile?d.profile.username+' / '+d.profile.role:'Conta ainda não vinculada');
 $('bootstrap').hidden=!!d.profile;$('migration').hidden=!(d.profile?.role==='admin'&&d.profile.active&&d.operations==='disabled');
 status(d.profile?'Identidade confirmada.':'Identidade Google confirmada; falta vincular a conta administrativa.');
}
async function task(fn){if(busy)return;busy=true;update();const n=generation;try{await fn()}catch(e){if(n===generation)status(e.message)}finally{if(n===generation){busy=false;update()}}}
$('makeSql').onclick=()=>{const name=$('username').value.trim();if(!identity||identity.profile||!name||name.length<2||name.length>80||/[\u0000-\u001f\u007f]/.test(name)){status('Informe o nome exato do administrador no histórico.');return}
 const sub=identity.subject;if(!/^[A-Za-z0-9_-]{1,80}$/.test(sub)){status('Identidade inválida.');return}
 $('sql').textContent="INSERT INTO stock_users(subject,username,role,active,reimbursable,permissions,revision) SELECT "+quote(sub)+","+quote(name)+",'admin',1,0,'{}',0 WHERE EXISTS (SELECT 1 FROM stock_environment WHERE id=1 AND environment='production') AND NOT EXISTS (SELECT 1 FROM stock_users WHERE role='admin') ON CONFLICT DO NOTHING;";
 $('copySql').disabled=false;
};
$('copySql').onclick=()=>navigator.clipboard.writeText($('sql').textContent).then(()=>status('SQL copiado. Execute no D1 de produção.')).catch(()=>status('Selecione e copie o SQL manualmente.'));
$('refreshIdentity').onclick=()=>task(refresh);
$('file').onchange=clearPreview;$('date').onchange=clearPreview;$('confirmed').onchange=update;
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());$('date').value=['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
$('preview').onclick=()=>task(async()=>{
 clearPreview();const n=generation,f=$('file').files[0],cutover=$('date').value;if(!f||f.size>1750000)throw Error('Selecione JSON de até 1,75 MB.');
 const input={archive:JSON.parse(await f.text()),cutover},d=await call('importPreview',input);
 if(n!==generation||$('file').files[0]!==f||$('date').value!==cutover)return;
 verified={input,hash:d.hash,positiveOrphans:d.positiveOrphans};
 $('summary').textContent=JSON.stringify(d,null,2);status('Conferência concluída. Nenhum dado gravado.');
});
$('commit').onclick=()=>task(async()=>{
 if(!verified||verified.positiveOrphans||!$('confirmed').checked)return;
 if(!confirm('Confirmar a importação única no banco de produção? Nenhum dado existente poderá ser substituído.'))return;
 const n=generation,d=await call('importCommit',{...verified.input,expectedHash:verified.hash});if(n!==generation)return;
 $('summary').textContent=JSON.stringify(d,null,2);verified=null;$('confirmed').checked=false;status('Importação confirmada pelo servidor. As operações reais permanecem bloqueadas.');
});
$('logout').onclick=()=>{reset();status('Sessão encerrada.')};
const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>{google.accounts.id.initialize({client_id:client,auto_select:false,callback:r=>{reset();token=r.credential;task(refresh)}});google.accounts.id.renderButton($('google'),{theme:'outline',size:'large',text:'signin_with'});status('Entre com a conta Google administrativa.');};script.onerror=()=>status('Autenticação Google indisponível.');document.head.append(script);update();
