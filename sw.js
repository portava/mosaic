const cacheName='mosaic-planner-shell-3'
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['./','./index.html','./planner.js','./accounts.js','./reminders.js','./supabase-2.121.0.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./favicon.svg'])).then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const old=(await caches.keys()).filter(n=>n.startsWith('mosaic-planner-shell-')&&n!==cacheName)
 await Promise.all(old.map(n=>caches.delete(n)))
 await self.clients.claim()
})()))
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
self.addEventListener('push',event=>{
 let test=false
 try{test=event.data?.json()?.test===true}catch{}
 event.waitUntil(self.registration.showNotification('Mosaic',{
  body:test?'Reminders are ready on this device.':'Time for your check-in. How are your habits going today?',
  icon:new URL('icon-192.png',self.registration.scope).href,
  tag:test?'mosaic-test':'mosaic-check-in'
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil((async()=>{
  const scope=self.registration.scope
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  const active=windows.find(w=>w.url.startsWith(scope))
  if(active){await active.focus();active.postMessage({action:'today'});return}
  await self.clients.openWindow(scope)
 })())
})
