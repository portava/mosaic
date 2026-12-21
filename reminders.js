const reminders={
 times:['20:00'],zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
 record:null,working:false,loaded:false,message:'',error:false
}
const canPush=()=>window.isSecureContext&&'Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window
function pushKey(value){
 const data=value.replace(/-/g,'+').replace(/_/g,'/')
 return Uint8Array.from(atob(data.padEnd(Math.ceil(data.length/4)*4,'=')),ch=>ch.charCodeAt(0))
}
const pushFields='id,endpoint,times,zone,next_at,test,status,last_test'
const deviceKey=()=> 'mosaic-device-'+account.id
const deviceHelp=`<details><summary>Phone setup</summary>
<p class="muted">On iPhone or iPad, open Mosaic in Safari, tap Share, choose Add to Home Screen and open Mosaic from that icon. On Android, use Chrome and allow notifications. Sign in and enable reminders on each device you want to use.</p></details>`
function reminderPanel(){
 if(!account)return '<section class=card><h2>Daily reminders</h2><p>Sign in to choose when to receive a check-in notification on this device.</p></section>'
 if(!reminders.loaded&&!reminders.working)queueMicrotask(loadReminders)
 return '<section class=card id=reminders>'+reminderControls()+'</section>'
}
function reminderControls(){
 const r=reminders,active=r.record
 const title='<h2>Daily reminders</h2>'
 if(!canPush())return title+'<p>This browser can’t receive push notifications. On iPhone, open Mosaic from the Home Screen.</p>'+deviceHelp
 if(!r.loaded)return title+'<p role=status>Checking this device…</p>'
 if(!r.key)return title+'<p role=status>Couldn’t load reminders. Check your connection.</p>'+btn('Retry','loadReminders()','ghost')+deviceHelp
 const blocked=Notification.permission==='denied'
 const next=active?new Date(active.next_at).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit',timeZone:active.zone}):''
 const different=active&&active.zone!==r.zone
 const slots=r.times.map((time,i)=>`<div class="time-slot"><input type="time" required aria-label="Reminder ${i+1}" value="${esc(time)}" oninput="reminders.times[${i}]=this.value">${r.times.length>1?btn('Remove','removeTime('+i+')','muted'):''}</div>`).join('')
 return title+`<p>${active?'Next reminder · '+esc(next)+' ('+esc(active.zone)+')':'Choose up to three times a day for this device.'}</p>
 <p class=muted>${different?'Saving updates the time zone to ':'Time zone · '}${esc(r.zone)}</p>
 ${slots}${r.times.length<3?btn('+ Add time','addTime()','ghost'):''}
 <p class="status ${r.error?'fail':''}" role=status>${esc(r.message)}</p>
 ${blocked?'<p>Notifications are blocked. Allow them in your browser or device settings, then reopen Mosaic.</p>':''}
 <div class=actions>${blocked?'':btn(active?'Save times':'Enable reminders','manageReminders("save")','primary')}
 ${active?btn('Send test','manageReminders("test")','ghost')+btn('Turn off','manageReminders("off")','danger'):''}</div>
 <p class=muted>Reminders show a general check-in message. Your goal details stay off the lock screen.</p>`+deviceHelp
}
function paintReminders(){
 const panel=$('#reminders')
 if(!panel)return
 panel.innerHTML=reminderControls()
 panel.querySelectorAll('button,input').forEach(el=>el.disabled=reminders.working)
}
function addTime(){
 const r=reminders
 if(r.times.length>=3)return
 r.times.push(['08:00','13:00','20:00'].find(t=>!r.times.includes(t)))
 paintReminders()
}
function removeTime(i){
 if(reminders.times.length>1)reminders.times.splice(i,1)
 paintReminders()
}
async function pushWorker(){
 const reg=await navigator.serviceWorker.register('./sw.js')
 if(reg.active)return reg
 return Promise.race([navigator.serviceWorker.ready,new Promise((_,fail)=>setTimeout(()=>fail(Error('worker')),10000))])
}
async function loadReminders(){
 const r=reminders
 if(!canPush()||r.working||!account)return
 r.working=true
 try{
  r.reg=await pushWorker()
  const sub=await r.reg.pushManager.getSubscription()
  const {data:key}=await client.from('push_signing').select('application_key').single().throwOnError()
  const {data:rows}=await client.from('reminders').select(pushFields).eq('user_id',account.id).throwOnError()
  r.key=key.application_key
  r.record=rows.find(row=>row.endpoint===sub?.endpoint)||null
  if(r.record){
   localStorage.setItem(deviceKey(),r.record.id)
   r.times=[...r.record.times]
   if(r.record.test)watchReceipt(r.record.id)
   else if(r.record.status>=400){r.error=true;r.message='Last delivery failed. Try sending a test.'}
  }else if(localStorage.getItem(deviceKey())){
   r.message='This device needs to reconnect. Enable reminders again.'
   const old=rows.find(row=>row.id===localStorage.getItem(deviceKey()))
   if(old)r.times=[...old.times]
  }
 }catch{r.key=null}
 finally{r.working=false;r.loaded=true;paintReminders()}
}
async function stopReminders(){
 const r=reminders
 clearTimeout(r.poll)
 let id=r.record?.id||localStorage.getItem(deviceKey())
 if(id)await client.from('reminders').delete().eq('user_id',account.id).eq('id',id).throwOnError()
 localStorage.removeItem(deviceKey())
 r.record=null
 if(canPush()){
  const reg=await navigator.serviceWorker.getRegistration('./')
  const sub=await reg?.pushManager?.getSubscription()
  if(sub)await sub.unsubscribe()
 }
}
function watchReceipt(id){
 const r=reminders
 clearTimeout(r.poll)
 let count=0
 async function check(){
  if(!account||r.record?.id!==id||switching)return
  try{
   const {data:row}=await client.from('reminders').select(pushFields).eq('id',id).maybeSingle().throwOnError()
   if(r.record?.id!==id||r.working)return
   if(!row||!row.test){
    r.record=row
    r.error=!row||!(row.status>=200&&row.status<300)
    r.message=!row?'Subscription expired. Enable reminders again.':r.error?'Test delivery failed. Please try again.':'Test accepted by your push service.'
    paintReminders()
    return
   }
  }catch{}
  if(++count<10)r.poll=setTimeout(check,10000)
 }
 r.poll=setTimeout(check,10000)
}
async function manageReminders(action){
 const r=reminders
 if(r.working||!account)return
 const times=[...new Set(r.times)].sort()
 if(action==='save'&&(times.length!==r.times.length||!times.every(t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))){
  r.error=true;r.message='Choose a different, valid time for each reminder.';paintReminders();return
 }
 r.working=true;r.error=false;r.message='Updating…';paintReminders()
 try{
  if(action==='off'){
   await stopReminders();r.message='Reminders are off on this device.';return
  }
  if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted'){
   r.message='Notifications weren’t allowed.';return
  }
  const table=client.from('reminders')
  let row
  if(r.record){
   row=(await table.update(action==='test'?{test:true}:{times,zone:r.zone}).eq('id',r.record.id).eq('user_id',account.id).select(pushFields).single().throwOnError()).data
  }else{
   const old=localStorage.getItem(deviceKey())
   if(old)await table.delete().eq('id',old).eq('user_id',account.id).throwOnError()
   const previous=await r.reg.pushManager.getSubscription()
   if(previous)await previous.unsubscribe()
   const sub=await r.reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey(r.key)})
   const {endpoint,keys}=sub.toJSON()
   row=(await table.insert({user_id:account.id,endpoint,keys,times,zone:r.zone}).select(pushFields).single().throwOnError()).data
   localStorage.setItem(deviceKey(),row.id)
  }
  r.record=row
  if(action==='save')r.times=[...row.times]
  r.message=row.test?'Test queued. It should arrive in about a minute.':'Reminder times saved.'
  if(row.test)watchReceipt(row.id)
 }catch(e){
  r.error=true
  r.message=e.message?.includes('Wait one minute')?'Wait one minute between tests.':e.message?.includes('Device limit')?'The account has reached its ten-device limit.':'Couldn’t update reminders. Check your connection and browser permissions, then retry.'
 }finally{r.working=false;paintReminders()}
}
navigator.serviceWorker?.addEventListener('message',event=>{
 if(event.data?.action==='today'&&loaded&&!dlg.open){
  day=today();go(0)
 }
})
