// Cache only this static watch shell, never mic input, model files or user history.
const prefix = 'jarvis-wrist:' + self.registration.scope + ':';
const cacheName = prefix + '2';
const base = self.registration.scope;
const files = ['index.html','app.webmanifest','wrist.css','wrist.js','core.js',
  'brain.js','engine-worker.js','orbit.js','glyphs.js','icon.png','cue.wav','halo.webp'];
const assets = new Set(files.map(file => new URL(file,base).href));
self.addEventListener('install',event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll([...assets].map(url=>new Request(url,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event => {
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) if(key.startsWith(prefix) && key!==cacheName) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event => {
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);url.search='';url.hash='';
  const key=url.href===base ? new URL('index.html',base).href : url.href;
  if(!assets.has(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    const response=await cache.match(key);
    if(!response)return fetch(request);
    const range=request.headers.get('range');
    if(!range)return response;
    const match=range.match(/^bytes=(\d+)-(\d*)$/);
    if(!match)return fetch(request);
    const bytes=await response.arrayBuffer();
    const from=Number(match[1]),to=match[2]?Math.min(Number(match[2]),bytes.byteLength-1):bytes.byteLength-1;
    if(from>to)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+bytes.byteLength}});
    return new Response(bytes.slice(from,to+1),{status:206,headers:{
      'Content-Type':response.headers.get('Content-Type')||'application/octet-stream',
      'Content-Range':'bytes '+from+'-'+to+'/'+bytes.byteLength,
      'Accept-Ranges':'bytes','Content-Length':String(to-from+1)
    }});
  })());
});
