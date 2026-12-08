/* Camera stays local. QR contents are treated as codes, never opened as URLs. */
(function(root){'use strict';
const DEMO='TESTE-ESTOQUE-001';
function resolve(products,raw){const code=String(raw??'').trim();if(!code||code.length>256||/[\u0000-\u001f\u007f]/.test(code))throw Error('Código inválido.');const matches=products.filter(p=>p.active&&(String(p.barcode||'').trim()===code||(p.id==='p-homologacao'&&code===DEMO)));if(matches.length!==1)throw Error(matches.length?'Código duplicado. Confira o cadastro.':'Código não cadastrado. Nenhum item selecionado.');return matches[0]}
function create({video,Detector=globalThis.BarcodeDetector,media=globalThis.navigator?.mediaDevices,delay=ms=>new Promise(r=>setTimeout(r,ms)),onCode,onStatus}){
 let serial=0,stream=null;const release=s=>{for(const t of s?.getTracks()||[])t.stop()};
 function stop(){serial++;release(stream);stream=null;video.pause?.();video.srcObject=null;}
 async function start(){
  stop();const n=serial;
  if(!Detector||!media?.getUserMedia){onStatus('Câmera com leitura nativa indisponível neste navegador. Digite o código ou use um leitor USB/Bluetooth.');return false}
  try{
   const formats=await Detector.getSupportedFormats();if(n!==serial)return false;const supported=['qr_code','ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','codabar','data_matrix'].filter(f=>formats.includes(f));if(!supported.length)throw Error('format');
   const detector=new Detector({formats:supported});onStatus('Autorize a câmera. Aponte para um código por vez.');
   const s=await media.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(n!==serial){release(s);return false}stream=s;video.srcObject=s;await video.play();if(n!==serial)return false;
   onStatus('Aponte para um código. A câmera para assim que houver uma leitura.');
   while(n===serial){if(video.readyState>=2){const result=await detector.detect(video);if(n!==serial)return false;const codes=[...new Set(result.map(x=>x.rawValue).filter(x=>typeof x==='string'&&x.length))];if(codes.length===1){stop();onCode(codes[0]);return true}if(codes.length>1)onStatus('Mais de um código visível. Aproxime apenas um.');}await delay(160)}
   return false;
  }catch(e){if(n===serial){stop();onStatus('Não foi possível ler pela câmera. Verifique a permissão ou use a digitação/leitor externo.')}return false}
 }
 return {start,stop};
}
root.EstoqueScanner={DEMO,resolve,create};
})(globalThis);