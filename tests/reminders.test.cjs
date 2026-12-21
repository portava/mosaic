const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const source=file=>fs.readFileSync(__dirname+'/../'+file,'utf8')
const scope='https://portava.github.io/mosaic/'
function worker(clients){
 const listeners={},alerts=[]
 const self={clients,registration:{scope,showNotification:(...args)=>alerts.push(args)},addEventListener:(k,f)=>listeners[k]=f}
 vm.runInNewContext(source('sw.js'),{self,URL})
 function fire(type,event){let work;listeners[type]({...event,waitUntil(p){work=p}});return work}
 return {alerts,fire}
}
test('check-ins keep personal information out of lock screen messages',async()=>{
 const {fire,alerts}=worker()
 await fire('push',{data:{json:()=>({test:false,body:'Private habit'})}})
 await fire('push',{data:{json:()=>({test:true})}})
 assert.equal(alerts.length,2)
 assert.equal(alerts[0][1].icon,scope+'icon-192.png')
 assert(!alerts[0][1].body.includes('Private'))
 assert.match(alerts[1][1].body,/ready/)
})
test('tapping opens the actual project path or focuses the planner',async()=>{
 const tabs=[{url:'https://portava.github.io/elsewhere/'}]
 const {fire}=worker({matchAll:()=>tabs,openWindow:url=>opened=url})
 let opened,focused,action
 const event={notification:{close(){}}}
 await fire('notificationclick',event)
 assert.equal(opened,scope)
 tabs.push({url:scope,focus:()=>{focused=true},postMessage:m=>{action=m.action}})
 await fire('notificationclick',event)
 assert.equal(focused,true)
 assert.equal(action,'today')
})
test('choosing daily times, rejecting duplicates, and handling denied permission',async()=>{
 const context=vm.createContext({navigator:{serviceWorker:{addEventListener(){}}},Notification:{permission:'denied'},window:{Notification:true,PushManager:true,isSecureContext:true},btn:s=>s,esc:String,$:()=>null,account:{}})
 const run=s=>vm.runInContext(s,context)
 run(source('reminders.js'))
 const r=run('reminders')
 r.loaded=true;r.key='fixture'
 assert.match(run('reminderControls()'),/blocked/)
 run('addTime();addTime();addTime()')
 assert.equal(r.times.length,3)
 run('removeTime(1);removeTime(0);removeTime(0)')
 assert.equal(r.times.length,1)
 r.times=['08:00','08:00']
 await run('manageReminders("save")')
 assert.match(r.message,/different/)
})
