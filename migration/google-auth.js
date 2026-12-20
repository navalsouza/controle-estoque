/* Google Identity Services: token apenas em memória, sem segredo de cliente.
 * Exige origem HTTPS e client ID configurados para a Estoque.
 */
(function(root){'use strict';
const scope='https://www.googleapis.com/auth/drive.file';
const check=(v,m)=>{if(!v)throw Error(m)};
function create({clientId,origin,getOrigin=()=>location.origin,gis=()=>window.google?.accounts?.oauth2,now=()=>Date.now(),notify=()=>{}}){
 check(typeof clientId==='string'&&/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId),'Configure o cliente OAuth da Estoque.');
 check(typeof origin==='string'&&/^https:\/\/[A-Za-z0-9.-]+$/.test(origin)&&getOrigin()===origin,'Origem não autorizada.');
 let token=null,expires=0,account=null,attempt=0,busy=false;
 function status(){const valid=!!token&&now()<expires;if(!valid){token=null;account=null}return {connected:valid&&!!account,busy,account:account?{...account}:null}}
 function getToken(){status();return token}
 function getAccount(){status();return account?.id||null}
 function disconnect(){attempt++;token=null;expires=0;account=null;busy=false;notify(status())}
 function connect({identify,approve=async()=>true,hint=null}){
  check(!busy,'Autorização em andamento.');check(getOrigin()===origin,'Origem mudou.');
  const g=gis();check(g&&typeof g.initTokenClient==='function'&&typeof g.hasGrantedAllScopes==='function','Autorização Google não carregada.');
  disconnect();const seq=++attempt;busy=true;notify(status());
  return new Promise((resolve,reject)=>{
   const fail=e=>{if(seq!==attempt){reject(Error('Autorização cancelada.'));return}disconnect();reject(e instanceof Error?e:Error(String(e)))};
   try{g.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,...(hint?{hint}:{}),
    callback:async r=>{if(seq!==attempt){reject(Error('Autorização cancelada.'));return}try{
     check(!r.error&&typeof r.access_token==='string'&&r.access_token&&g.hasGrantedAllScopes(r,scope),'Permissão Drive não concedida.');
     const seconds=Number(r.expires_in);check(Number.isFinite(seconds)&&seconds>30,'Validade de autorização insuficiente.');
     token=r.access_token;expires=now()+seconds*1000-30000;
     const a=await identify();check(seq===attempt&&getToken()&&a?.id&&a?.email,'Conta não identificada.');
     check(await approve(a),'Vinculação não aprovada.');
     check(seq===attempt&&getToken(),'Autorização expirou ou foi cancelada.');
     account={id:a.id,email:a.email};busy=false;notify(status());resolve({...account});
    }catch(e){fail(e)}},
    error_callback:e=>fail(Error('Autorização Google não concluída: '+(e?.type||'pop-up')))
   }).requestAccessToken({prompt:hint?'':'select_account'})}catch(e){fail(e)}
  })
 }
 return {connect,disconnect,getToken,getAccount,status};
}
root.EstoqueGoogleAuth={create,scope};
})(globalThis);
