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
test('time-specific pushes use separate tags and route to their own check-in',async()=>{
 let opened
 const {fire,alerts}=worker({matchAll:()=>[],openWindow:url=>opened=url})
 for(const slot of ['08:30','14:00']){
  await fire('push',{data:{json:()=>({day:'2026-12-21',slot,count:2})}})
 }
 assert.notEqual(alerts[0][1].tag,alerts[1][1].tag)
 assert.match(alerts[0][1].body,/2 habits/)
 await fire('notificationclick',{notification:{close(){},data:alerts[0][1].data}})
 assert.equal(opened,scope+'#check-in=2026-12-21T08:30')
})
function planner(){
 const context=vm.createContext({window:{Notification:true,PushManager:true,isSecureContext:true},document:{querySelector:()=>null},navigator:{serviceWorker:{addEventListener(){}}},Notification:{permission:'denied'}})
 const run=s=>vm.runInContext(s,context)
 run(source('planner.js'))
 run(source('reminders.js'))
 run('account={};reminders.loaded=true;reminders.key="fixture"')
 return run
}
test('reminders are optional and only apply to habits',()=>{
 const run=planner()
 run('const t={type:"Habit"};storeTime(t,{notify:"on",reminder:"07:45"})')
 assert.equal(run('reminderTime(t)'),'07:45')
 run('storeTime(t,{})')
 assert.equal(run('reminderTime(t)'),'')
 for(const type of ['Result','Milestone']){
  assert.equal(run('reminderTime({type:"'+type+'",reminder:"07:45"})'),'')
 }
 assert.match(run('reminderControls()'),/blocked/i)
})
test('only unfinished habits in the current time slot across all goals are listed',()=>{
 const run=planner()
 run(`const taskDef={start:'2026-12-01',type:'Habit',target:10,logs:{},schedule:{'2026-01-01':'1'},reminder:'08:00'}
 const plan={goals:[{tasks:[
  {...taskDef,name:'full',logs:{'2026-12-21':10}},
  {...taskDef,name:'extra',logs:{'2026-12-21':15}},
  {...taskDef,name:'later',reminder:'09:00'},
  {...taskDef,name:'partial',logs:{'2026-12-21':4}},
  {...taskDef,name:'tomorrow',start:'2026-12-22'},
  {...taskDef,name:'day off',schedule:{'2026-01-01':'1','2026-12-21':'2'}}
 ]},{tasks:[{...taskDef,name:'fresh day',logs:{'2026-12-20':10}}]}]}`)
 assert.equal(run("unfinishedAt(plan,'2026-12-21','08:00').map(x=>x.t.name).join(',')"),'partial,fresh day')
})
