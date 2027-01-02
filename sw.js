// 앱처럼 열기: 늘 새 버전을 먼저 받고, 인터넷이 없을 때만 저장해 둔 화면을 연다
const C='pankkoji-2',CORE=['./','picks.js','genres.js?v=4','lab.js?v=3','sync.js?v=1','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>Promise.allSettled(CORE.map(u=>c.add(new Request(u,{cache:'reload'}))))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(l=>Promise.all(l.filter(k=>k.startsWith('pankkoji-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(self.registration.scope))return;
  const nav=r.mode==='navigate',key=nav?self.registration.scope:r;
  e.respondWith((async()=>{const c=await caches.open(C);try{const x=await fetch(nav?new Request(r.url,{cache:'no-cache',credentials:'same-origin'}):r);if(x.ok&&x.type==='basic'&&!x.redirected)e.waitUntil(c.put(key,x.clone()));return x}catch(err){const h=await c.match(key,{ignoreSearch:nav});if(h)return h;throw err}})())});
