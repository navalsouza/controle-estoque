(function(){'use strict';
const button=document.getElementById('pwaInstall'),help=document.getElementById('pwaHelp');
if(!button||!help)return;
let deferred=null;
const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function refresh(){button.hidden=installed();if(installed())help.hidden=true}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferred=event;refresh()});
window.addEventListener('appinstalled',()=>{deferred=null;button.hidden=true;help.hidden=true});
button.addEventListener('click',async()=>{
 if(installed()){refresh();return}
 if(deferred){const prompt=deferred;deferred=null;try{await prompt.prompt();await prompt.userChoice;refresh();return}catch{}}
 help.hidden=!help.hidden;
});
refresh();
if('serviceWorker' in navigator&&window.isSecureContext){navigator.serviceWorker.register('/production/pwa-sw.js',{scope:'/production/',updateViaCache:'none'}).catch(()=>{/* installation may still be available; normal site remains usable */})}
})();
