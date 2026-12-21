const reminders={
 zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
 record:null,working:false,loaded:false,message:'',error:false
}
const canPush=()=>window.isSecureContext&&'Notification' in window&&'serviceWorker' in navigator&&'PushManager' in window
function pushKey(value){
 const data=value.replace(/-/g,'+').replace(/_/g,'/')
 return Uint8Array.from(atob(data.padEnd(Math.ceil(data.length/4)*4,'=')),ch=>ch.charCodeAt(0))
}
const pushFields='id,endpoint,zone,test,status,last_test'
const deviceKey=()=> 'mosaic-device-'+account.id
const deviceHelp=`<details><summary>Phone setup</summary>
<p class="muted">On iPhone or iPad, open Mosaic in Safari, tap Share, choose Add to Home Screen and open Mosaic from that icon. On Android, use Chrome and allow notifications. Sign in and enable reminders on each device you want to use.</p></details>`
const reminderPattern=/^([01]\d|2[0-3]):[0-5]\d$/
const reminderTime=t=>t.type==='Habit'&&typeof t.reminder==='string'&&reminderPattern.test(t.reminder)?t.reminder:''
const timeLabel=t=>new Date('2000-01-01T'+t).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})
function reminderField(t){
 const time=reminderTime(t)
 return `<div class="habit-time">
 <label><input type=checkbox name=notify ${time?'checked':''} onchange="toggleTimeField()"> Remind me if unfinished</label>
 <input type=time aria-label="Reminder time" name=reminder value="${time||'20:00'}" required ${time?'':'disabled hidden'}>
 <input name="reminderLabel" aria-label="Optional lock screen label" maxlength="24" placeholder="Optional lock screen label" value="${esc(t.reminderLabel||'')}" ${time?'':'disabled hidden'}>
 <small>Leave the label empty to keep habit names private. Only on scheduled days. ${account?'Enable notifications on this device in Settings.':'Sign in and enable notifications in Settings for delivery.'}</small></div>`
}
function toggleTimeField(){
 for(const input of dlg.querySelectorAll('[name=reminder],[name=reminderLabel]'))
 input.hidden=input.disabled=!dlg.querySelector('[name=notify]').checked
}
function storeTime(t,options){
 if(t.type==='Habit'&&options.notify&&reminderPattern.test(options.reminder)){
  t.reminder=options.reminder
  if(options.reminderLabel?.trim())t.reminderLabel=options.reminderLabel.trim()
  else delete t.reminderLabel
 }else {delete t.reminder;delete t.reminderLabel}
}
function editTime(gi,ti){
 const t=db.goals[gi].tasks[ti]
 form('Habit reminder','<p><b>'+esc(t.name)+'</b></p>'+reminderField(t),options=>storeTime(t,options))
 if(!reminderTime(t)){dlg.querySelector('[name=notify]').checked=true;toggleTimeField()}
}
function habitTimes(){
 const numbered={}
 const groups=db.goals.map((goal,i)=>{
  const items=goal.tasks.map((t,j)=>{
   if(t.type!=='Habit'||t.pausedDays)return ''
   const time=reminderTime(t)
   if(time)numbered[time]=(numbered[time]||0)+1
   const label=time?'<br><small>'+esc(t.reminderLabel||'Habit '+numbered[time])+'</small>':''
   return '<div class="line habit-row"><span class=grow>'+esc(t.name)+label+'</span>'+btn(time?timeLabel(time):'Set time','editTime('+i+','+j+')',time?'chosen':'ghost')+'</div>'
  }).join('')
  return items?'<h3>'+esc(goal.name)+'</h3>'+items:''
 }).join('')
 return groups||'<p class=muted>Add a habit in Today to choose its reminder time.</p>'
}
function reminderPanel(){
 if(account&&!reminders.loaded&&!reminders.working)queueMicrotask(loadReminders)
 return `<section class=card id=reminders><h2>Habit reminders</h2>
 <p>Choose a time for each habit. Only unfinished habits trigger an alert. On supported devices, expand the notification and choose Done or Snooze 10 min.</p>
 <div id=deviceControls>${reminderControls()}</div>
 <div class=habit-times>${habitTimes()}</div></section>`
}
function reminderControls(){
 const r=reminders,active=r.record
 if(!account)return '<p class=muted>Sign in to sync times and enable notifications on this device.</p>'
 if(!canPush())return '<p>This browser can’t receive push notifications. On iPhone, open Mosaic from the Home Screen.</p>'+deviceHelp
 if(!r.loaded)return '<p role=status>Checking this device…</p>'
 if(!r.key)return '<p role=status>Couldn’t load reminders. Check your connection.</p>'+btn('Retry','loadReminders()','ghost')+deviceHelp
 const blocked=Notification.permission==='denied'
 const different=active&&active.zone!==r.zone
 return `<b>${blocked?'Blocked':active?'Enabled':'Off'} on this device</b>
 <div class=muted>Time zone · ${esc(active?.zone||r.zone)}</div>
 <p class="status ${r.error?'fail':''}" role=status>${esc(r.message)}</p>
 ${blocked?'<p>Allow notifications in your browser or device settings, then reopen Mosaic.</p>':''}
 <div class=actions>${blocked?'':active?(different?btn('Use '+esc(r.zone),'manageReminders("save")','primary'):'')+btn('Send test','manageReminders("test")','ghost'):btn('Enable reminders','manageReminders("save")','primary')}
 ${active?btn('Turn off','manageReminders("off")','danger'):''}</div>
 <p class=muted>Times sync across devices. The latest synced check-in determines whether a reminder is sent. Optional labels appear on the lock screen. Without a label, alerts use the time and habit number.</p>`+deviceHelp
}
function paintReminders(){
 const panel=$('#deviceControls')
 if(!panel)return
 panel.innerHTML=reminderControls()
 panel.querySelectorAll('button,input').forEach(el=>el.disabled=reminders.working)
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
   if(r.record.test)watchReceipt(r.record.id)
   else if(r.record.status>=400){r.error=true;r.message='Last delivery failed. Try sending a test.'}
  }else if(localStorage.getItem(deviceKey())){
   r.message='This device needs to reconnect. Enable reminders again.'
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
   row=(await table.update(action==='test'?{test:true}:{zone:r.zone}).eq('id',r.record.id).eq('user_id',account.id).select(pushFields).single().throwOnError()).data
  }else{
   const old=localStorage.getItem(deviceKey())
   if(old)await table.delete().eq('id',old).eq('user_id',account.id).throwOnError()
   const previous=await r.reg.pushManager.getSubscription()
   if(previous)await previous.unsubscribe()
   const sub=await r.reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey(r.key)})
   const {endpoint,keys}=sub.toJSON()
   row=(await table.insert({user_id:account.id,endpoint,keys,zone:r.zone}).select(pushFields).single().throwOnError()).data
   localStorage.setItem(deviceKey(),row.id)
  }
  r.record=row
  r.message=row.test?'Test queued. It should arrive in about a minute.':'Enabled. Set or change times below.'
  if(row.test)watchReceipt(row.id)
 }catch(e){
  r.error=true
  r.message=e.message?.includes('Wait one minute')?'Wait one minute between tests.':e.message?.includes('Device limit')?'The account has reached its ten-device limit.':'Couldn’t update reminders. Check your connection and browser permissions, then retry.'
 }finally{r.working=false;paintReminders()}
}
function unfinishedAt(plan,d,slot){
 const pending=[]
 plan.goals.forEach((goal,i)=>goal.tasks.forEach((t,j)=>{
  if(reminderTime(t)===slot&&due(t,d)&&val(t,d)<t.target)pending.push({i,j,goal,t})
 }))
 return pending
}
function openCheckin(i,j,d){
 dlg.close();day=d;go(0,i);log(j)
}
async function openReminder(stamp){
 if(!loaded||dlg.open)return
 if(account&&!dirty&&!busy)await sync()
 if(dlg.open)return
 day=today();go(0)
 if(!account||typeof stamp!=='string'||!stamp.startsWith(day+'T'))return
 const slot=stamp.slice(11)
 if(!reminderPattern.test(slot))return
 const items=unfinishedAt(db,day,slot)
 if(!items.length)return
 dlg.innerHTML='<div class=line><h2>'+timeLabel(slot)+' check-in</h2>'+btn('✕','dlg.close()')+'</div><p>Still to do today</p>'+
  items.map(({i,j,goal,t})=>'<div class="line habit-row"><span class=grow><b>'+esc(t.name)+'</b><br><small>'+esc(goal.name)+' · '+val(t,day)+' / '+t.target+' '+esc(t.unit)+'</small></span>'+btn('Log','openCheckin('+i+','+j+',day)','ghost')+'</div>').join('')
 dlg.showModal()
}
navigator.serviceWorker?.addEventListener('message',event=>{
 if(event.data?.action==='refresh-plan'&&loaded)sync()
 if(event.data?.action==='today')openReminder(event.data.stamp)
})
function openReminderFromLink(){
 if(!location.hash.startsWith('#check-in='))return
 const stamp=location.hash.slice(10)
 history.replaceState(null,'',location.pathname+location.search)
 openReminder(stamp)
}
