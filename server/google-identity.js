/* Google ID tokens, not Drive access tokens. Server-only. */
(function(root){'use strict';
function create({clientId,fetcher=(...args)=>root.fetch(...args),cryptoApi=root.crypto,clock=()=>Date.now(),decode=s=>root.atob(s),encode=s=>new TextEncoder().encode(s),decodeText=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)}){
 if(typeof clientId!=='string'||!clientId.endsWith('.apps.googleusercontent.com'))throw Error('Cliente Google não configurado.');
 const check=(x,code='FORMAT')=>{if(!x){const e=Error('Sessão inválida.');e.identityCode=code;throw e}};
 function bytes(s){check(typeof s==='string'&&/^[A-Za-z0-9_-]+$/.test(s)&&s.length%4!==1);return Uint8Array.from(decode(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
 const parse=s=>JSON.parse(decodeText(bytes(s)));
 let cache=null,expires=0;
 async function keys(force=false){if(!force&&cache&&clock()<expires)return cache;const r=await fetcher('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error'});check(r.ok);const x=await r.json();check(Array.isArray(x.keys)&&x.keys.length<=30);cache=x.keys;expires=clock()+300000;return cache}
 async function verify(token){
  check(typeof token==='string'&&token.length<=8192);const parts=token.split('.');check(parts.length===3);const [h,p,s]=parts,header=parse(h),claims=parse(p);check(header.alg==='RS256'&&typeof header.kid==='string'&&header.kid.length<=200&&!header.crit);
  let list;try{list=await keys()}catch{check(false,'KEYS_UNAVAILABLE')}
  const find=list=>list.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));const jwk=find(list);check(jwk,'KEY_NOT_FOUND');
  let valid=false;try{const key=await cryptoApi.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);valid=await cryptoApi.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(s),encode(h+'.'+p))}catch{check(false,'CRYPTO_ERROR')}check(valid,'SIGNATURE');
  const now=Math.floor(clock()/1000);check(['https://accounts.google.com','accounts.google.com'].includes(claims.iss)&&claims.aud===clientId&&(!claims.azp||claims.azp===clientId),'ISSUER_OR_AUDIENCE');
  check(Number.isInteger(claims.exp)&&Number.isInteger(claims.iat)&&claims.exp>now&&claims.iat<=now+60&&claims.exp>claims.iat&&claims.exp-claims.iat<=7200&&(!Object.hasOwn(claims,'nbf')||Number.isInteger(claims.nbf)&&claims.nbf<=now),'TIME');
  check(typeof claims.sub==='string'&&/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)&&(claims.email_verified===true||claims.email_verified==='true'),'VERIFIED_SUBJECT');
  return {subject:claims.sub};
 }
 return {verify};
}
root.EstoqueGoogleIdentity={create};
})(globalThis);
