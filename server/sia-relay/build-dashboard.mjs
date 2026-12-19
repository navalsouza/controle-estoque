import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const identity=await readFile(new URL('../google-identity.js',import.meta.url),'utf8');
const entry=await readFile(new URL('./worker.mjs',import.meta.url),'utf8');
const out=process.argv[2];
if(!out)throw Error('Informe o caminho de saída do bundle.');
await writeFile(resolve(out),identity+'\n'+entry.replace(/^import '..\/google-identity\.js';\s*/,''));
console.log('Bundle independente gerado.');
