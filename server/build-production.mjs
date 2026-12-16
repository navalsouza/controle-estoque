// Regenera ou confere o arquivo único usado pelo editor Cloudflare.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=new URL('../',import.meta.url);
const paths=['migration/legacy.js','migration/fifo.js','server/policy.js','server/google-identity.js','server/service.js','server/d1-store.js','server/photo.js','server/backup-retention.js','server/web-push.js','server/push-devices.js','server/push-delivery.js','production/recovery-format.js','server/production-worker.mjs'];
const output=new URL('server/production-dashboard.mjs',root);
const parts=paths.map(p=>'// Source: '+p+'\n'+readFileSync(new URL(p,root),'utf8').replace(/^import ['"][^'"]+['"];\s*$/gm,'').replace(/^export function createProduction/m,'function createProduction'));
const bundle='// Generated from production modules. Do not edit independently.\n'+parts.join('\n\n')+'\n';
if(process.argv.includes('--check')){
 if(readFileSync(output,'utf8')!==bundle)throw Error('Worker unificado desatualizado. Execute node server/build-production.mjs');
 console.log('Worker unificado corresponde aos módulos de produção.');
}else{writeFileSync(output,bundle);console.log('Worker unificado atualizado.')}
