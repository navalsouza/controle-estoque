(()=>{'use strict';
const clientId='813189699634-20sv95g6mqmlhtf5ahv2pplunvql7svg.apps.googleusercontent.com',endpoint='https://controle-estoque-api-homologacao.cb-souza03.workers.dev/api/staging/identity',status=document.getElementById('status');
const show=(message,kind='')=>{status.textContent=message;status.className=kind};
let busy=false;
const probe=endpoint.replace(/identity$/,'status');
async function checkServer(){const r=await fetch(probe,{cache:'no-store',credentials:'omit',redirect:'error'});const d=await r.json();if(!r.ok||d.version!=='identity-diagnostic-v5'||d.operations!=='disabled')throw Error('Servidor ainda não está na versão de diagnóstico.');}
async function checkRoute(){const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer diagnostic'},cache:'no-store',credentials:'omit',redirect:'error'});const d=await r.json();if(r.status!==401||d.code!=='TOKEN_REJECTED')throw Error('Rota de autenticação não confirmada (HTTP '+r.status+').');}
async function callback(result){
 if(busy)return;busy=true;
 try{
  if(typeof result?.credential!=='string'||!result.credential)throw Error('Credencial não recebida.');
  show('Verificando comunicação com o servidor...');
  try{await checkServer()}catch(e){throw Error('Etapa 1: servidor de diagnóstico indisponível ou versão ainda não publicada.')}
  try{await checkRoute()}catch(e){throw Error('Etapa 2: comunicação com a rota de autenticação falhou (rede/CORS ou implantação).')}
  show('Verificando identidade no servidor...');
  const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+result.credential},cache:'no-store',credentials:'omit',redirect:'error'});
  const data=await r.json();
  if(!r.ok||data.identity!=='verified'||data.operations!=='disabled')throw Error('Etapa 3: servidor respondeu HTTP '+r.status+(data.code==='TOKEN_REJECTED'?' — credencial Google rejeitada. Código: '+(['FORMAT','KEYS_UNAVAILABLE','KEY_CERT_FORMAT','KEY_JSON','KEY_HTTP','KEY_NETWORK','KEY_NOT_FOUND','CRYPTO_ERROR','SIGNATURE','ISSUER_OR_AUDIENCE','TIME','VERIFIED_SUBJECT','VALIDATOR_ERROR'].includes(data.reason)?data.reason:'INDEFINIDO')+'.':'.'));
  show('Identidade Google validada no servidor. Operações de estoque continuam bloqueadas.','ok');
 }catch(e){show('Teste não confirmado. '+(typeof e.message==='string'&&/^(Etapa [123]:|Credencial não recebida)/.test(e.message)?e.message:'Etapa 3: falha de comunicação ao verificar a identidade.'),'err')}finally{busy=false}
}
const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>{try{google.accounts.id.initialize({client_id:clientId,callback,auto_select:false});google.accounts.id.renderButton(document.getElementById('googleButton'),{theme:'outline',size:'large',text:'signin_with'});show('Entre com o Google para verificar sua identidade.')}catch{show('Não foi possível iniciar a autenticação Google.','err')}};script.onerror=()=>show('Não foi possível carregar a autenticação Google.','err');document.head.append(script);
})();
