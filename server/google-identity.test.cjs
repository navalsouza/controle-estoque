const assert=require('node:assert/strict');
require('./google-identity.js');
(async()=>{
const now=1796690000,clientId='test.apps.googleusercontent.com';
const pair=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',pair.publicKey),kid:'test-key',alg:'RS256',use:'sig'};
const verifier=EstoqueGoogleIdentity.create({clientId,clock:()=>now*1000,fetcher:async()=>({ok:true,json:async()=>({keys:[jwk]})})});
const claims={iss:'https://accounts.google.com',aud:clientId,exp:now+3600,iat:now,sub:'test-user',email_verified:true};
const token=async(c={},h={})=>{const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const input=enc({alg:'RS256',kid:'test-key',...h})+'.'+enc({...claims,...c});return input+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',pair.privateKey,Buffer.from(input))).toString('base64url')};
let passed=0;const valid=await token();assert.deepEqual(await verifier.verify(valid),{subject:'test-user'});passed++;
const [head,payload,sig]=valid.split('.');const changed=Buffer.from(sig,'base64url');changed[0]^=1;await assert.rejects(()=>verifier.verify(head+'.'+payload+'.'+changed.toString('base64url')));passed++;
for(const [c,h] of [[{aud:'other'},{}],[{iss:'https://other'},{}],[{exp:now-1},{}],[{iat:now+120},{}],[{email_verified:false},{}],[{sub:''},{}],[{azp:'other'},{}],[{nbf:now+100},{}],[{}, {alg:'none'}],[{}, {kid:'unknown'}],[{}, {crit:['test']}],[{exp:now+10000},{}]]){const t=await token(c,h);await assert.rejects(()=>verifier.verify(t));passed++}
console.log('RSA WebCrypto:',passed,'testes aprovados (emissor e chaves simulados; criptografia real)');
})().catch(e=>{console.error(e);process.exit(1)});
