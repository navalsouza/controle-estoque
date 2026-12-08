(()=>{'use strict';
const clientId='813189699634-20sv95g6mqmlhtf5ahv2pplunvql7svg.apps.googleusercontent.com',endpoint='https://controle-estoque-api-homologacao.cb-souza03.workers.dev/api/staging/identity',status=document.getElementById('status');
const show=(message,kind='')=>{status.textContent=message;status.className=kind};
let busy=false;
async function callback(result){
 if(busy)return;busy=true;
 try{
  if(typeof result?.credential!=='string'||!result.credential)throw Error('Credencial não recebida.');
  show('Verificando identidade no servidor...');
  const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+result.credential},cache:'no-store',credentials:'omit',redirect:'error'});
  const data=await r.json();
  if(!r.ok||data.identity!=='verified'||data.operations!=='disabled')throw Error('O servidor não confirmou a identidade.');
  show('Identidade Google validada no servidor. Operações de estoque continuam bloqueadas.','ok');
 }catch(e){show('Teste não confirmado. Verifique a autorização Google e a implantação do servidor.','err')}finally{busy=false}
}
const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>{try{google.accounts.id.initialize({client_id:clientId,callback,auto_select:false});google.accounts.id.renderButton(document.getElementById('googleButton'),{theme:'outline',size:'large',text:'signin_with'});show('Entre com o Google para verificar sua identidade.')}catch{show('Não foi possível iniciar a autenticação Google.','err')}};script.onerror=()=>show('Não foi possível carregar a autenticação Google.','err');document.head.append(script);
})();
