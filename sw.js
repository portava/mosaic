const cacheName='mosaic-planner-shell-4'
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
 let payload
 try{payload=event.data?.json()}catch{}
 const test=payload?.test===true
 const count=Number.isSafeInteger(payload?.count)&&payload.count>0?payload.count:1
 const when=payload?.day+'T'+payload?.slot
 const stamp=!test&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(when)?when:''
 const body=count===1?'One habit is still unfinished. Tap to check in.':count+' habits are still unfinished. Tap to check in.'
 event.waitUntil(self.registration.showNotification('Mosaic',{
  body:test?'Reminders are ready on this device.':body,
  icon:new URL('icon-192.png',self.registration.scope).href,
  tag:test?'mosaic-test':'mosaic-check-in-'+stamp,
  data:{stamp}
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil((async()=>{
  const scope=self.registration.scope
  const stamp=event.notification.data?.stamp||''
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  const active=windows.find(w=>w.url.startsWith(scope))
  if(active){await active.focus();active.postMessage({action:'today',stamp});return}
  await self.clients.openWindow(scope+(stamp?'#check-in='+stamp:''))
 })())
})
