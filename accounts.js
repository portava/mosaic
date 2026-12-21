// The publishable key identifies the project. Postgres policies enforce ownership.
const client=supabase.createClient('https://xhmrlfypjvkzeslmtlzv.supabase.co',
 'sb_publishable_x4Z3pKAku1xbN-grDXp39w_akUN_lhQ',
 {auth:{storageKey:'mosaic-session-v1',detectSessionInUrl:false}})
const localPlan=()=>JSON.parse(localStorage.getItem('mosaicV1')||'null')
let switching=false,loaded=false
function accountBar(extra=''){
 const tools=account?
 '<button role="status" id="sync" onclick="go(3)">'+esc(syncText)+'</button>'+btn('My account','go(3)','ghost'):
 '<span>On this device only</span>'+btn('Sign in','authDialog()','primary')
 return '<div class="cloud">'+(extra?'<div class="account-tools">'+tools+'</div>'+extra:tools)+'</div>'
}
function notice(text){
 syncText=text
 for(const el of document.querySelectorAll('#sync,#lastSync')){
  el.textContent=text
  el.classList.toggle('warn',/offline|again|review|error|paused|too large/i.test(text))
 }
}
function cachePlan(){
 if(!account)return localStorage.setItem('mosaicV1',JSON.stringify(db))
 localStorage.setItem(queueKey,JSON.stringify({revision,dirty,data:db}))
}
function queueSave(){
 dirty=!!account
 try{cachePlan()}catch{alert('Device storage is full. Export your plan before closing this tab.')}
 if(!account)return
 notice(conflict?'Review changes in Settings':'Saving…')
 clearTimeout(delay);delay=setTimeout(sync,300)
}
function sorted(value){
 if(Array.isArray(value))return value.map(sorted)
 if(!value||typeof value!=='object')return value
 return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]))
}
const samePlan=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b))
async function readPlan(changedOnly=false){
 const query=client.from('plans').select('revision,data').eq('user_id',account.id)
 if(changedOnly)query.neq('revision',revision)
 const {data,error}=await query.maybeSingle()
 if(error)throw error
 if(data&&!validData(data.data))throw Error('format')
 return data||{revision:0,data:null}
}
async function writePlan(snapshot){
 const next=revision+1
 const values={revision:next,data:snapshot}
 const table=client.from('plans')
 const query=revision?table.update(values).eq('user_id',account.id).eq('revision',revision):
 table.insert({...values,user_id:account.id})
 const {data,error}=await query.select('revision').maybeSingle()
 if(error&&error.code!=='23505')throw error
 return data?.revision
}
async function sync(){
 if(!account||busy||conflict||switching||!loaded)return
 if(!navigator.onLine){notice(dirty?'Offline · Changes pending':'Offline · Saved copy');return}
 busy=true
 let repeat=false
 try{
  if(dirty){
   const snapshot=JSON.parse(JSON.stringify(db))
   const saved=await writePlan(snapshot)
   if(saved){
    revision=saved;dirty=!samePlan(db,snapshot);repeat=dirty;cachePlan()
   }else{
    const other=await readPlan()
    if(!samePlan(other.data,db)){
     conflict=other;notice('Review changes in Settings')
     if(page===3)render()
     return
    }
    dirty=false;revision=other.revision;cachePlan()
   }
  }else{
   const remote=await readPlan(true)
   if(dirty){repeat=true;return}
   if(dlg.open||document.activeElement.matches('input,textarea,select'))return
   if(remote.revision!==revision&&remote.data){
    revision=remote.revision;db=remote.data;cachePlan();render()
   }
  }
  notice(dirty?'Saving…':revision?'Synced':'Cloud connected')
 }catch(e){
  notice(e.code==='23514'?'Plan too large · Export a backup':!navigator.onLine?'Offline · Changes pending':'Sync paused · Retrying')
 }finally{busy=false;if(repeat)setTimeout(sync,60)}
}
function resolveChanges(keep){
 if(!confirm(keep?'Replace the cloud plan with the current copy?':'Discard pending changes on this device and use the cloud plan?'))return
 revision=conflict.revision
 if(!keep)db=conflict.data||sample()
 dirty=keep;conflict=null;cachePlan();render();sync()
}
function bringPlan(confirmed=false){
 const local=localPlan()
 if(!local||!validData(local)||busy||conflict)return alert('Wait for sync or check your device plan.')
 if(!confirmed&&!confirm('Copy the device plan into this account? This replaces the current account plan on every device.'))return
 db=local;index=0;queueSave();openGrid(0)
}
function settings(){
 return `<div id=account><section class=card><h2>Account & sync</h2>
 ${account?`<p><b>${esc(displayAccount())}</b></p><p id=lastSync>${esc(syncText)}</p>
 ${conflict?'<p>Another device saved a different version. Export this copy before choosing which one to keep.</p>'+btn('Use cloud plan','resolveChanges(false)','primary')+btn('Keep this version','resolveChanges(true)','ghost'):btn('Sync now','sync()','ghost')}
 ${btn('Change password','authDialog("change")','ghost')}${btn('Sign out','signOut()')}
 ${localStorage.mosaicV1&&!localPlan()?.demo?'<p>A separate plan is saved in this browser.</p>'+btn('Copy device plan to account','bringPlan()','ghost'):''}`:
 '<p>Sign in to sync your goals, check-ins and reflections across your devices. Each person gets a private plan.</p>'+btn('Sign in','authDialog()','primary')+btn('Create account','authDialog("create")','ghost')}
 </section>${reminderPanel()}<section class=card><h2>Backups</h2><p>Import an earlier Mosaic backup to replace the current plan. Signed-in changes sync across devices.</p>${btn('Export backup','backup()','ghost')}<label>Import backup<input type=file accept=".json" onchange="restore(this.files[0])"></label></section></div>`
}
async function signOut(){
 if(dirty||busy)return alert('Finish syncing your changes before signing out.')
 if(reminders.working)return alert('Wait for your reminder settings to finish saving.')
 switching=true
 try{await stopReminders()}catch{
  if(!confirm('Unable to disconnect reminders. Sign out anyway? Reminders may continue on this device.')){switching=false;return}
 }
 const {error}=await client.auth.signOut({scope:'local'})
 if(error){switching=false;alert('Reconnect before signing out.');return}
 localStorage.removeItem(queueKey)
 location.reload()
}
async function start(){
 try{
  const {data:{session}}=await client.auth.getSession()
  account=session?.user
  let cached=false
  if(account){
   queueKey='mosaic-cloud-v1-'+account.id
   const cache=JSON.parse(localStorage.getItem(queueKey)||'null')
   if(cache&&validData(cache.data)){
    cached=true;revision=cache.revision;dirty=cache.dirty;db=cache.data
    notice('Checking for changes…')
   }else{
    const remote=await readPlan()
    revision=remote.revision
    db=remote.data||sample()
    notice(revision?'Synced':'Cloud connected')
    cachePlan()
   }
  }else db=localPlan()||sample()
  loaded=true
  render()
  if(account){
   if(cached&&!dlg.open)await sync()
   if(!cached&&!revision&&!dirty&&localStorage.mosaicV1&&!localPlan()?.demo){
    dlg.innerHTML='<h2>Bring your progress?</h2><p>Copy the plan saved in this browser to your new account. Your device copy stays separate.</p>'+btn('Copy my plan','dlg.close();bringPlan(true)','primary')+btn('Skip','dlg.close()')
    dlg.showModal()
   }
  }
  client.auth.onAuthStateChange((event,session)=>{
   if(!switching&&session?.user?.id!==account?.id){
    switching=true
    if(account&&!dirty)localStorage.removeItem(queueKey)
    location.reload()
   }
  })
 }catch{
  $('main').innerHTML='<h2>Unable to load your plan</h2><p>Reconnect and try again. Your saved changes are still on this device.</p>'+btn('Retry','location.reload()','primary')
 }
}
function refresh(){
 if(!loaded||document.hidden)return
 if(lastDate!==today()&&!dlg.open&&!document.activeElement.matches('textarea,input,select')){
  if(day===lastDate)day=today()
  lastDate=today();render()
 }
 sync()
}
setInterval(refresh,20000)
window.addEventListener('online',refresh)
window.addEventListener('focus',refresh)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();else if(dirty)sync()})
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
const displayAccount=()=>account.email.split('@')[0]
function authDialog(mode='login'){
 const create=mode==='create',change=mode==='change'
 const title=change?'Change password':create?'Create account':'Sign in'
 dlg.innerHTML=`<div class=line><h2>${title}</h2>${btn('✕','dlg.close()')}</div>
 <p>${change?'Choose a new password for this account.':create?'Keep your username and password safe. There is no email recovery.':'Sign in to your Mosaic account to sync this device.'}</p>
 <form id="authForm">
 ${change?'':'<label>Username<input required name="username" autocorrect="off" autocapitalize="none" autocomplete="username" pattern="[A-Za-z0-9_]{3,32}" maxlength="32" title="Use 3 to 32 letters, numbers or underscores"></label>'}
 <label>${change?'New password':'Password'}<input name="password" type="password" required minlength="10" maxlength="72" autocomplete="${mode==='login'?'current-password':'new-password'}" placeholder="At least 10 characters"></label>
 ${mode==='login'?'':'<label>Confirm password<input name="repeat" required type="password" autocomplete="new-password"></label>'}
 <p role="alert" id="authError"></p><button type="submit" class="primary">${title}</button></form>
 ${change?'':btn(create?'Already registered? Sign in':'Create account',create?'authDialog()':'authDialog("create")')}`
 if(!dlg.open)dlg.showModal()
 const form=$('#authForm')
 form.onsubmit=async event=>{
  event.preventDefault()
  const data=new FormData(form),password=data.get('password'),submit=form.querySelector('button')
  const message=$('#authError')
  if(mode!=='login'&&data.get('repeat')!==password){message.textContent='Passwords do not match.';return}
  if(new TextEncoder().encode(password).length>72){message.textContent='Use a shorter password (72 bytes maximum).';return}
  submit.disabled=true;message.textContent='Connecting…';switching=true
  try{
   if(change){
    const {error}=await client.auth.updateUser({password})
    if(error)throw error
    dlg.close();alert('Password updated.')
    return
   }
   const email=String(data.get('username')).toLowerCase()+'@users.mosaic.invalid'
   const result=create?await client.auth.signUp({email,password}):await client.auth.signInWithPassword({email,password})
   if(result.error)throw result.error
   if(!result.data.session)throw Error('Sign-in is unavailable. Try again later.')
   location.reload()
   return
  }catch(e){
   message.textContent=e.status===429?'Too many attempts. Wait a few minutes and retry.':
    e.code==='user_already_exists'?'That username is taken. Choose another.':
    e.code==='invalid_credentials'?'Check your username and password.':e.message||'Could not connect.'
  }finally{switching=false;submit.disabled=false}
 }
}
start().then(()=>location.hash.startsWith("#check-in=")?openReminderFromLink():welcomeGrid())
