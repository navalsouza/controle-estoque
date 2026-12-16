'use strict';
// No Cache Storage, no background synchronization, no persisted private responses.
// Only the operational document receives a generic offline fallback.
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(req.method!=='GET'||req.mode!=='navigate'||url.origin!==self.location.origin||!['/production/stock','/production/stock.html'].includes(url.pathname))return;
 event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Estoque — Sem conexão</title><style>body{font:16px system-ui;margin:32px auto;padding:20px;max-width:520px;background:#f1f5f9;color:#152b3e}main{background:white;padding:24px;border-radius:16px}a{display:inline-block;padding:12px 18px;background:#174f78;color:white;border-radius:8px;text-decoration:none}</style><main><h1>Sem conexão</h1><p>Conecte-se à internet para consultar o estoque atualizado e entrar com sua conta Google. Nenhum dado privado foi carregado.</p><a href="/production/stock">Tentar novamente</a></main></html>`,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
