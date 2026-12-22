const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
function setup(LanguageModel){
 const context=vm.createContext({crypto:globalThis.crypto,document:{querySelector:()=>null},window:{},LanguageModel})
 const run=code=>vm.runInContext(code,context)
 for(const file of ['planner.js','harada.js','coach.js','regenerate.js'])run(fs.readFileSync(__dirname+'/../'+file,'utf8'))
 run(`g=sample().goals[0]
 const task0=g.tasks[0]
 Object.assign(task0,{cell:6,reminder:'09:24',reminderLabel:'Walk'})
 const before=JSON.stringify(task0),original=JSON.stringify(g)
 const replace=(name,keep)=>replaceOne(g,0,before,name,keep,today())`)
 return run
}
test('only one task changes, same position, reminder and schedule, previous check-ins archived',()=>{
 const run=setup()
 run('replace("Dance after breakfast",false);const changed=g.tasks[0]')
 assert.ok(run('JSON.stringify({...g,tasks:[task0,...g.tasks.slice(1)]})===original'))
 assert.ok(run('changed.id!==task0.id&&changed.cell===6&&changed.schedule===task0.schedule&&changed.reminder==="09:24"'))
 assert.ok(run('!changed.reminderLabel&&changed.target===1&&changed.unit===""&&!Object.keys(changed.logs).length'))
 assert.ok(run('changed.previousHabits[0].logs===task0.logs&&validData({goals:[g]})'))
 assert.match(run('previousCheckins(changed)'),/Morning walk/)
})
test('wording-only change keeps results, device settings and active state',()=>{
 const run=setup()
 run('replace("Walk around the park",true)')
 assert.ok(run('JSON.stringify({...g.tasks[0],name:task0.name})===before'))
})
test('paused ideas stay untracked and future starts stay in place',()=>{
 const run=setup()
 run(`Object.assign(task0,{pausedDays:"135",start:add(today(),3),logs:{}})
 replaceOne(g,0,JSON.stringify(task0),"Take a walk",false,today())`)
 assert.ok(run('g.tasks[0].pausedDays==="135"&&g.tasks[0].start===add(today(),3)'))
})
test('cannot overwrite stale edits, milestones or duplicate names',()=>{
 const run=setup()
 assert.throws(()=>run('replace("MORNING WALK!",false)'),/different/)
 assert.throws(()=>run('replace(g.tasks[1].name,false)'),/different/)
 assert.throws(()=>run('replaceOne(g,6,JSON.stringify(g.tasks[6]),"Other",false,today())'),/changed/)
 assert.ok(run('JSON.stringify(g)===original'))
 assert.throws(()=>run('task0.logs[today()]=33;replace("Walk outside",false)'),/changed/)
})
test('each full template has a fresh alternative per area and distinct retries',()=>{
 const run=setup()
 assert.ok(run(`cubeExamples.every(group=>reserves.get(group.examples.split(' ')[0])?.length===8)`))
 run(`for(const goalName of Object.values(goalMenu).flat()){
  const rows=localIdeas(goalName).rows
  for(const [area,current] of rows){
   const used=new Set(rows.flat().map(habitKey))
   for(let n=0;n<3;n++){
    const name=offlineReplacement(goalName,area,current,used)
    if(!name||used.has(habitKey(name)))throw Error(goalName+' '+area)
    used.add(habitKey(name))
   }
  }
 }`)
})
test('native model returns one suggestion, repeats fall back without saving',async()=>{
 let answer='Step outside before breakfast',released=0
 const run=setup({availability:async()=>'available',create:async()=>({prompt:async()=>answer,destroy:()=>released++})})
 const suggest=()=>run('suggestSingle({goalName:g.name,area:g.areas[0],current:task0.name,neighbors:[]},new Set(g.tasks.map(t=>habitKey(t.name))),{aborted:false})')
 assert.equal((await suggest()).source,'On-device AI')
 answer='Morning walk'
 assert.equal((await suggest()).source,'Offline suggestion')
 assert.equal(released,2)
 assert.ok(run('JSON.stringify(g)===original'))
})
