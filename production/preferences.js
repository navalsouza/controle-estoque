(function(root){'use strict';
const prefix='estoque.production.preferences.v1.';
const defaults=Object.freeze({theme:'device',density:'normal',start:'stock',historyOrder:'new',shoppingPriority:'todos',monitor:false});
const choices={theme:['device','light','dark'],density:['normal','compact'],start:['stock','history','finance','shopping'],historyOrder:['new','old'],shoppingPriority:['todos','faltando','muito-baixo','baixo']};
function normalize(input){
 const out={...defaults};
 if(!input||typeof input!=='object'||Array.isArray(input))return out;
 for(const [k,values] of Object.entries(choices))if(values.includes(input[k]))out[k]=input[k];
 if(typeof input.monitor==='boolean')out.monitor=input.monitor;
 return out;
}
async function accountKey(subject){
 if(typeof subject!=='string'||!subject||subject.length>256||!root.crypto?.subtle)return null;
 try{const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode('estoque-preferences-v1:'+subject));return prefix+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}catch{return null}
}
function read(storage,key){if(!key)return {...defaults};try{return normalize(JSON.parse(storage.getItem(key)))}catch{return {...defaults}}}
function write(storage,key,value){if(!key)return false;try{storage.setItem(key,JSON.stringify(normalize(value)));return true}catch{return false}}
function remove(storage,key){if(!key)return false;try{storage.removeItem(key);return true}catch{return false}}
function allowedStart(value,access){
 if(value==='finance'&&access.admin)return value;
 if(value==='shopping'&&access.admin)return value;
 if(value==='history'&&access.history)return value;
 return access.stock?'stock':access.history?'history':null;
}
root.EstoquePreferences={defaults,normalize,accountKey,read,write,remove,allowedStart};
})(globalThis);
