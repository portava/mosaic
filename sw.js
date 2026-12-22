const cacheName='mosaic-planner-shell-13'
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['./','./index.html','./planner.js?v=13','./harada.js?v=13','./harada.css?v=13','./coach.js?v=13','./regenerate.js?v=13','./area-replace.js?v=13','./accounts.js?v=13','./reminders.js?v=13','./supabase-2.121.0.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./favicon.svg'])).then(()=>self.skipWaiting())))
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
const pushURL='https://xhmrlfypjvkzeslmtlzv.supabase.co/functions/v1/mosaic-push'
const projectKey='sb_publishable_x4Z3pKAku1xbN-grDXp39w_akUN_lhQ'
const iconUrl=()=>new URL('icon-192.png',self.registration.scope).href
function actionButtons(){
 return [{action:'done',title:'Done'},{action:'snooze',title:'Snooze 10 min'}]
}
self.addEventListener('push',event=>{
 let payload
 try{payload=event.data?.json()}catch{}
 const test=payload?.test===true
 const count=Number.isSafeInteger(payload?.count)&&payload.count>0?payload.count:1
 const when=payload?.day+'T'+payload?.slot
 const stamp=!test&&/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(when)?when:''
 const items=stamp&&Array.isArray(payload?.items)?payload.items:[]
 const canAct=items.length&&self.Notification?.maxActions!==0
 if(canAct){
  event.waitUntil(Promise.all(items.map(item=>{
   const name=item.label||payload.slot+' · Habit '+item.n
   return self.registration.showNotification('Mosaic',{
    body:name+' · Still to do',tag:'mosaic-'+stamp+'-'+item.n,
    icon:iconUrl(),actions:actionButtons(),data:{stamp,key:item.key}
   })
  })))
  return
 }
 const body=count===1?'One habit is still unfinished. Tap to check in.':count+' habits are still unfinished. Tap to check in.'
 event.waitUntil(self.registration.showNotification('Mosaic',{
  body:test?'Reminders are ready on this device.':body,
  icon:iconUrl(),tag:test?'mosaic-test':'mosaic-check-in-'+stamp,data:{stamp}
 }))
})
async function applyReminder(notification,choice){
 const {stamp,key}=notification.data||{}
 const message=(body,retry=false)=>self.registration.showNotification('Mosaic',{
  body,icon:iconUrl(),tag:notification.tag,data:retry?{stamp,key}:{stamp},
  actions:retry?actionButtons():[]
 })
 try{
  const sub=await self.registration.pushManager.getSubscription()
  if(!key||!sub)return message('Reminder expired. Tap to check your plan.')
  const res=await fetch(pushURL,{method:'POST',redirect:'error',credentials:'omit',
   headers:{apikey:projectKey,Authorization:'Bearer '+projectKey,'Content-Type':'application/json'},
   body:JSON.stringify({key,choice,endpoint:sub.endpoint}),signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error('Delivery failed')
  const {result}=await res.json()
  if(result==='done'||result==='snooze'){
   const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true})
   for(const page of pages)if(page.url.startsWith(self.registration.scope))page.postMessage({action:'refresh-plan'})
   return
  }
  if(result==='too_late')return message('Less than ten minutes left today. Mark done or tap to check in.',true)
  return message('This reminder is no longer active. Tap to check your plan.')
 }catch{
  return message('Couldn’t confirm this action. Reconnect and try again.',true)
 }
}
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 if(event.action==='done'||event.action==='snooze'){
  event.waitUntil(applyReminder(event.notification,event.action))
  return
 }
 event.waitUntil((async()=>{
  const scope=self.registration.scope
  const stamp=event.notification.data?.stamp||''
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  const active=windows.find(w=>w.url.startsWith(scope))
  if(active){await active.focus();active.postMessage({action:'today',stamp});return}
  await self.clients.openWindow(scope+(stamp?'#check-in='+stamp:''))
 })())
})
