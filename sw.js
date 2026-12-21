const cacheName='mosaic-planner-shell-2'
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['./','./index.html','./planner.js','./accounts.js','./supabase-2.121.0.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./favicon.svg'])).then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const r=event.request
 if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return
 event.respondWith((async()=>{
 const cache=await caches.open(cacheName)
 try{
 const res=await fetch(r)
 if(res.ok&&res.type==='basic')await cache.put(r,res.clone())
 return res
 }catch{return await cache.match(r,{ignoreSearch:true})||await cache.match('./')}
 })())
})
