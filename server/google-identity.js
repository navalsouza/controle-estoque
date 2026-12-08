/* Google ID tokens, not Drive access tokens. Server-only. */
(function(root){'use strict';
function create({clientId,fetcher=(...args)=>root.fetch(...args),cryptoApi=root.crypto,clock=()=>Date.now(),decode=s=>root.atob(s),encode=s=>new TextEncoder().encode(s),decodeText=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)}){
 if(typeof clientId!=='string'||!clientId.endsWith('.apps.googleusercontent.com'))throw Error('Cliente Google não configurado.');
 const check=(x,code='FORMAT')=>{if(!x){const e=Error('Sessão inválida.');e.identityCode=code;throw e}};
 function bytes(s){check(typeof s==='string'&&/^[A-Za-z0-9_-]+$/.test(s)&&s.length%4!==1);return Uint8Array.from(decode(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
 const parse=s=>JSON.parse(decodeText(bytes(s)));
 // Both endpoints belong to Google's OAuth2 signing-key service.
 const sources=['https://www.googleapis.com/oauth2/v3/certs','https://www.googleapis.com/oauth2/v1/certs'];
 let cache=null,expires=0,lastLoad=0;
 function spki(pem){
  check(typeof pem==='string'&&pem.length<=20000,'KEY_CERT_FORMAT');
  const m=pem.match(/^-----BEGIN CERTIFICATE-----\s+([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----\s*$/);
  check(m,'KEY_CERT_FORMAT');
  const b=Uint8Array.from(decode(m[1].replace(/\s/g,'')),c=>c.charCodeAt(0));
  function tlv(i,end){const start=i;check(i+2<=end,'KEY_CERT_FORMAT');const tag=b[i++];let n=b[i++];if(n&128){const size=n&127;check(size>0&&size<=3&&i+size<=end,'KEY_CERT_FORMAT');n=0;for(let j=0;j<size;j++)n=n*256+b[i++];}check(i+n<=end,'KEY_CERT_FORMAT');return {tag,start,body:i,end:i+n}}
  const outer=tlv(0,b.length);check(outer.tag===48&&outer.end===b.length,'KEY_CERT_FORMAT');
  const tbs=tlv(outer.body,outer.end);check(tbs.tag===48,'KEY_CERT_FORMAT');let x=tlv(tbs.body,tbs.end);if(x.tag===160)x=tlv(x.end,tbs.end);
  for(const tag of [2,48,48,48,48]){check(x.tag===tag,'KEY_CERT_FORMAT');x=tlv(x.end,tbs.end)}
  check(x.tag===48,'KEY_CERT_FORMAT');return b.slice(x.start,x.end);
 }
 async function download(url){
  let r;try{r=await fetcher(url,{method:'GET',redirect:'manual',headers:{Accept:'application/json'}})}catch{check(false,'KEY_NETWORK')}
  check(r.status>=300&&r.status<400?false:r.ok,'KEY_HTTP');let x;try{x=await r.json()}catch{check(false,'KEY_JSON')}
  const ttl=Number((r.headers?.get('Cache-Control')||'').match(/(?:^|,)\s*max-age=(\d+)/i)?.[1]??60);
  const age=Number(r.headers?.get('Age')||0);const expiresAt=clock()+Math.max(0,Math.min(300,ttl-(Number.isFinite(age)?age:0)))*1000;
  if(url===sources[0]){
   check(Array.isArray(x?.keys)&&x.keys.length>0&&x.keys.length<=30,'KEY_JSON');
   return {keys:x.keys.filter(k=>k&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig')).map(k=>({kid:k.kid,format:'jwk',key:k})),expiresAt};
  }
  check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length>0&&Object.keys(x).length<=30,'KEY_JSON');
  return {keys:Object.entries(x).map(([kid,pem])=>({kid,format:'spki',key:spki(pem)})),expiresAt};
 }
 async function keys(kid){
  if(cache&&clock()<expires){const found=cache.find(k=>k.kid===kid);if(found||clock()-lastLoad<30000)return found;}
  let failure='KEYS_UNAVAILABLE',loaded=false;for(const url of [sources[0],sources[1]]){
   try{const data=await download(url);check(data.keys.length,'KEY_JSON');loaded=true;lastLoad=clock();cache=data.keys;expires=data.expiresAt;const match=cache.find(k=>k.kid===kid);if(match)return match;}catch(e){failure=e.identityCode||'KEYS_UNAVAILABLE'}
  }
  check(loaded, failure);return undefined;
 }
 async function verify(token){
  check(typeof token==='string'&&token.length<=8192);const parts=token.split('.');check(parts.length===3);const [h,p,s]=parts,header=parse(h),claims=parse(p);check(header.alg==='RS256'&&typeof header.kid==='string'&&header.kid.length<=200&&!header.crit);
  const material=await keys(header.kid);check(material,'KEY_NOT_FOUND');
  let valid=false;try{const key=await cryptoApi.subtle.importKey(material.format,material.key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);valid=await cryptoApi.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(s),encode(h+'.'+p))}catch{check(false,'CRYPTO_ERROR')}check(valid,'SIGNATURE');
  const now=Math.floor(clock()/1000);check(['https://accounts.google.com','accounts.google.com'].includes(claims.iss)&&claims.aud===clientId&&(!claims.azp||claims.azp===clientId),'ISSUER_OR_AUDIENCE');
  check(Number.isInteger(claims.exp)&&Number.isInteger(claims.iat)&&claims.exp>now&&claims.iat<=now+60&&claims.exp>claims.iat&&claims.exp-claims.iat<=7200&&(!Object.hasOwn(claims,'nbf')||Number.isInteger(claims.nbf)&&claims.nbf<=now),'TIME');
  check(typeof claims.sub==='string'&&/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)&&(claims.email_verified===true||claims.email_verified==='true'),'VERIFIED_SUBJECT');
  return {subject:claims.sub,email:typeof claims.email==='string'?claims.email:null};
 }
 return {verify};
}
root.EstoqueGoogleIdentity={create};
})(globalThis);
