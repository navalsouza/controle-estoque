// Static UI contract: keep operational controls, security flags and script references.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const html=readFileSync(new URL('../production/stock.html',import.meta.url),'utf8');
const js=readFileSync(new URL('../production/stock.js',import.meta.url),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
assert.equal(new Set(ids).size,ids.length,'IDs duplicados');
for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),'Controle ausente: '+id);
for(const id of ['workspace','navBackup','navShopping','navPreferences','preferencesPanel','pushPanel','pushRegistration','shoppingPanel','shoppingBody','historyBody','movementNotices','navExport','exportPanel','exportBody','exportPrint','navFinance','financePanel','financeBody','financeAnalysis','navUsers','newProduct','openEntry','editor','entryPanel','cartPanel','purchasePanel','purchaseImport','purchaseImportReview','purchasePdfReview','usersPanel','backupPanel','retentionResult','settlePanel','photoPanel','logout']){
 const tag=html.match(new RegExp('<[^>]+\\bid="'+id+'"[^>]*>'))?.[0];
 assert.match(tag||'',/\bhidden\b/,'Controle sensível visível antes do login: '+id);
}
for(const [,src] of html.matchAll(/<script src="([^"]+)"/g))assert.ok(existsSync(new URL('../production/'+src.split('?')[0],import.meta.url)),'Script ausente: '+src);
assert.match(html,/\[hidden\]\{display:none!important\}/);
assert.match(html,/grid-template-columns:218px minmax\(0,1fr\)/);
assert.match(html,/@media\(max-width:800px\)/);
assert.match(html,/data-theme="dark"/);
assert.match(html,/stock\.js\?v=16\.25/);
assert.match(js,/estoque\.production\.theme\.v1/);
assert.match(js,/Authorization:'Bearer '\+credential/);
assert.match(js,/\$\('navBackup'\)\.hidden=!admin\(\)/);
assert.match(js,/\$\('navUsers'\)\.hidden=!writable\|\|!admin\(\)/);
assert.match(js,/if\(admin\(\)&&typeof p\.cost==='number'\)/);
assert.match(js,/\$\('navFinance'\)\.hidden=!admin\(\)/);
assert.match(js,/\$\('navShopping'\)\.hidden=!admin\(\)/);
assert.match(js,/\$\('movementNotices'\)\.hidden=!can\('historico'\)/);
assert.match(js,/\$\('navExport'\)\.hidden=!admin\(\)/);
console.log('Contrato visual V16.25: controles existentes, estados iniciais, scripts, responsividade e regras de exibição preservados.');

assert.match(html,/id="entryContext" role="status"/);
assert.match(html,/id="saveEntry" disabled/);
assert.match(js,/openEntryFor\(p.id\)/);

assert.match(html,/id="entryPreview" class="entry-context" aria-live="polite"/);
assert.match(js,/Math.round\(total\/1000\)/);

assert.match(html,/id="entrySuggestions" class="note" hidden/);
assert.match(js,/function entrySuggestions\(p\)/);

assert.match(html,/id="addPurchase" class="secondary" disabled/);
assert.match(js,/await write\('shopping',\{items\}/);

assert.match(html,/purchase-nfe\.js\?v=3/);
assert.match(js,/N\.parse\(raw\)/);
assert.match(html,/id="purchaseImportAdd" disabled/);

assert.match(js,/N\.reserve\(local\(\),refs,requestId\)/);
assert.match(js,/N\.confirmRefs\(local\(\),refs,requestId\)/);

assert.match(html,/purchase-pdf\.js\?v=4/);
assert.match(js,/EstoquePurchasePdf\.extract\(file\)/);

assert.match(js,/EstoquePurchasePdf\.extractImage\(file\)/);
assert.match(html,/image\/jpeg,image\/png/);

assert.match(js,/N\.saveAlias\(local\(\),prefKey,line,p,products\)/);
assert.match(js,/N\.aliasReference\(line\)/);

assert.match(html,/id="purchaseProtection"/);
assert.match(js,/invoiceProtection:data|invoiceProtection===1/);

assert.match(html,/id="purchaseAliasScope"/);
assert.match(js,/function changeAlias\(/);
