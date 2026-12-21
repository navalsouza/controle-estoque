/* Biblioteca aprovada de 62 ilustrações. Nenhum dado operacional. */
(function extend(root, keys){
 const prev=root.EstoqueImages;
 if(!prev||typeof prev.choose!=='function')throw Error('Biblioteca anterior indisponível.');
 const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const clean=s=>norm(s).replace(/^teste\s+/,'').replace(/(\d)\s*(ml|l)\b/g,'$1 $2');
 const updated={
  banana_caramelada:'banana_caramelada',fini_banana:'fini_bananinha',fini_beijinho:'fini_beijinho',
  porto_ice:'porto_ice',tutti_frutti:'tutti_frutti'
 };
 const changed=(id,key='foto_'+id)=>({key,src:'product-images/sabores-v1/'+id+'.jpg',kind:'ilustracao'});
 const entries=keys.map(k=>Object.hasOwn(updated,k)?changed(updated[k],'foto_'+k):
  {key:'foto_'+k,src:'product-images/'+k+'.jpg',kind:'ilustracao'});
 const byKey=new Map(entries.map(e=>[e.key,e]));
 const names=new Map(keys.map(k=>[clean(k),byKey.get('foto_'+k)]));
 const aliases={'choc avela':'chocolate_avela','choc belga':'chocolate_belga','choc branco':'chocolate_branco','choc f negra':'chocolate_f_negra','choc suico':'chocolate_suico','choco menta':'chocomenta','choc menta':'chocomenta','chocolate com menta':'chocomenta','banana canela':'banana_e_canela','fini de banana':'fini_banana','fruta vermelha':'frutas_vermelhas','frutas vermelha':'frutas_vermelhas','fruta vermelhas':'frutas_vermelhas','tutti fruti':'tutti_frutti','tutty fruti':'tutti_frutti','tutty frutti':'tutti_frutti','chocobol':'chocoball','choco ball':'chocoball','choco bol':'chocoball','amendoin':'amendoim','pote 1 litro':'pote_1_l','pote 1000 ml':'pote_1_l','sacola plastica':'sacola_de_plastico','sacola plastico':'sacola_de_plastico','saco de lixo':'sacola_de_lixo','saco lixo':'sacola_de_lixo','granulado chocolate':'granulado_de_chocolate'};
 for(const size of [200,250,300,400,500,700]){aliases['copo '+size]='copo_'+size+'_ml';aliases['copos '+size+' ml']='copo_'+size+'_ml';aliases['copo descartavel '+size+' ml']='copo_'+size+'_ml'}
 for(const [name,k] of Object.entries(aliases))if(byKey.has('foto_'+k))names.set(clean(name),byKey.get('foto_'+k));
 // Apply only to the requested names (including common label variants). Keep
 // existing image keys and preserve any separately uploaded personal photo.
 const replacements=new Map(Object.entries({
  'banana caramelada':'banana_caramelada','chocolate malte':'chocolate_malte','choc malte':'chocolate_malte',
  'chocolate com malte':'chocolate_malte','fini bananinha':'fini_bananinha','fini banana':'fini_bananinha',
  'fini de banana':'fini_bananinha','fini beijinho':'fini_beijinho','fini de beijinho':'fini_beijinho',
  'tutti frutti':'tutti_frutti','tutti fruti':'tutti_frutti','tutty fruti':'tutti_frutti','tutty frutti':'tutti_frutti',
  'porto ice':'porto_ice','porto blue':'porto_blue','pistache':'pistache','framboesa':'framboesa'
 }));
 const updatedFor=name=>replacements.get(clean(name).replace(/^(?:cobertura|calda|sabor) (?:de |sabor )?/,'')
  .replace(/ (?:du porto|fini)$/,'').replace(/ \d+(?: \d+)? ?(?:kg|g|ml|l)$/,'').replace(/ du porto$/,''));
 const pick=(p,custom=null)=>{
  const original=prev.choose(p,custom);
  if(original.kind==='personalizada')return original;
  const revised=updatedFor(p?.name);
  if(revised)return changed(revised);
  const key=p?.imageKey;
  if(typeof key==='string'&&key!=='')return byKey.get(key)||original;
  return names.get(clean(p?.name))||original;
 };
 const gallery=()=>[...entries,...prev.gallery()];
 root.EstoqueImages={...prev,choose:pick,gallery,extraCount:entries.length};
})(globalThis,["abacaxi","acai","acucar","amendoim","aveia","banana_caramelada","banana_e_canela","brigadeiro","caramelo","cassis","cereja","chiclete","chocoball","chocolate","chocolate_avela","chocolate_belga","chocolate_branco","chocolate_f_negra","chocolate_suico","chocomenta","colher_colorida","colher_grande","copo_200_ml","copo_250_ml","copo_300_ml","copo_400_ml","copo_500_ml","copo_700_ml","descartaveis","doce_de_leite","fini_banana","fini_beijinho","fini_dentadura","flocos_de_arroz","frutas_vermelhas","granola","granulado_de_chocolate","graviola","guarana","guardanapo","leite","leite_condensado","leite_em_po","limao","luva","maca_verde","maracuja","mel","menta","morango","morango_ao_leite","morango_fruta","morango_silvestre","ovomaltine","pacoca","porto_ice","pote_1_l","sacola_de_lixo","sacola_de_plastico","sucrilhos","tutti_frutti","uva"]);
