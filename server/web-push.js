(function(root){'use strict';
// VAPID transport foundation. No payload, no stock or account details sent to push services.
// Called only by the scheduled, authenticated-subscription delivery pipeline.
const hosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com','notify.windows.com','wns2-par02p.notify.windows.com']);
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function decode(s){
 if(typeof s!=='string'||!s.length||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Chave VAPID inválida.');
 const x=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
 if(b64(x)!==s)throw Error('Chave VAPID inválida.');
 return x;
}
function endpoint(value){
 if(typeof value!=='string'||value.length>2048)throw Error('Endpoint inválido.');
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!hosts.has(url.hostname)||url.pathname==='/'||url.href!==value)throw Error('Serviço de push não permitido.');
 return url;
}
function contact(value){
 if(typeof value!=='string'||!/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)||value.length>250)throw Error('Contato VAPID inválido.');
 return value;
}
async function authorization({url,privateJwk,publicKey,subject,now=Date.now()}){
 const target=endpoint(url),pub=decode(publicKey);
 if(pub.length!==65||pub[0]!==4||!privateJwk||privateJwk.kty!=='EC'||privateJwk.crv!=='P-256')throw Error('Chave VAPID inválida.');
 const x=decode(privateJwk.x),y=decode(privateJwk.y);
 if(x.length!==32||y.length!==32||b64(pub.slice(1,33))!==privateJwk.x||b64(pub.slice(33))!==privateJwk.y)throw Error('Par de chaves VAPID inconsistente.');
 if(!Number.isSafeInteger(now)||now<0)throw Error('Horário inválido.');
 const key=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const header=b64(enc.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));
 const claims=b64(enc.encode(JSON.stringify({aud:target.origin,exp:Math.floor(now/1000)+3600,sub:contact(subject)})));
 const data=header+'.'+claims,signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(data));
 if(signature.byteLength!==64)throw Error('Assinatura VAPID inválida.');
 return 'vapid t='+data+'.'+b64(signature)+', k='+publicKey;
}
async function send(config,transport=fetch){
 const url=endpoint(config.url);
 const auth=await authorization(config);
 const response=await transport(url.href,{method:'POST',headers:{Authorization:auth,TTL:'300',Urgency:'normal'},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(response.status===201||response.status===202)return 'accepted';
 if(response.status===404||response.status===410)return 'expired';
 if(response.status===429||response.status>=500)return 'retry';
 return 'rejected';
}
root.EstoqueWebPush={endpoint,authorization,send};
})(globalThis);
