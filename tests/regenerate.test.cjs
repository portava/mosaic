const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
function setup(LanguageModel){
 const context=vm.createContext({crypto:globalThis.crypto,document:{querySelector:()=>null},window:{},LanguageModel})
 const run=code=>vm.runInContext(code,context)
 for(const file of ['planner.js','harada.js','coach.js','regenerate.js','area-replace.js'])run(fs.readFileSync(__dirname+'/../'+file,'utf8'))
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
test('one area changes, including sparse cells, without altering other tasks or their indices',()=>{
 const run=setup()
 run(`const context=areaContext(g,0),row=localArea(context)
 const next=replaceArea(g,0,original,row,today())
 const slots=actionLayout(next,0).slots`)
 assert.ok(run('JSON.stringify(g)===original&&validData({goals:[next]})'))
 assert.ok(run('next.areas[0]!==g.areas[0]&&g.areas.slice(1).every((v,i)=>v===next.areas[i+1])'))
 assert.ok(run('g.tasks.every((t,j)=>t.area===0||next.tasks[j]===t)'))
 assert.ok(run('slots.every((j,k)=>j>=0&&next.tasks[j].name===row[k+1]&&next.tasks[j].type==="Habit")'))
 assert.ok(run('next.tasks[0].reminder===task0.reminder&&!next.tasks[0].reminderLabel&&next.tasks[0].schedule===task0.schedule'))
 assert.ok(run('next.tasks[0].previousHabits[0].logs===task0.logs&&slots[6]===0'))
 assert.ok(run('next.tasks[7].pausedDays&&next.tasks[7].previousHabits[0].logs===g.tasks[7].logs'))
 assert.ok(run('next.tasks.slice(g.tasks.length).every(t=>t.pausedDays)'))
 assert.ok(run('next.name===g.name&&next.notes===g.notes'))
})
test('all full templates can regenerate with a fresh offline area and retry',()=>{
 const run=setup()
 run(`for(const goal of Object.values(goalMenu).flat()){
  const rows=localIdeas(goal).rows
  const context={goal,area:rows[0][0],areas:rows.map(r=>r[0]),names:rows.flatMap(r=>r.slice(1)),current:rows[0].slice(1)}
  for(let i=0;i<3;i++){
   const [area,...names]=checkArea(localArea(context),context)
   context.areas.push(area)
   context.names.push(...names)
  }
 }`)
})
test('area changes reject stale previews and duplicates atomically',()=>{
 const run=setup()
 run('const row=localArea(areaContext(g,0))')
 assert.throws(()=>run('replaceArea(g,0,original,[g.areas[1],...row.slice(1)],today())'),/focus area/)
 assert.throws(()=>run('replaceArea(g,0,original,[...row.slice(0,8),g.tasks[1].name],today())'),/different habits/)
 assert.equal(run('JSON.stringify(g)===original'),true)
 assert.throws(()=>run('g.tasks[1].logs[today()]=9;replaceArea(g,0,original,row,today())'),/changed/)
})
test('extra tasks are preserved and stopped habits remain untracked',()=>{
 const run=setup()
 run(`g.tasks=g.tasks.slice(0,11).map(t=>({...t,area:0}))
 g.tasks[0].pausedDays='135'
 const proposal=localArea(areaContext(g,0))
 const next=replaceArea(g,0,JSON.stringify(g),proposal,today())`)
 assert.ok(run('actionLayout(g,0).overflow.every(j=>next.tasks[j]===g.tasks[j])'))
 assert.equal(run('next.tasks[0].pausedDays'),'135')
})
test('area AI requests one area, validates all eight habits and falls back on malformed output',async()=>{
 let answer=['New focus',...Array.from({length:8},(_,i)=>'Fresh idea '+i)]
 const run=setup({availability:async()=>'available',create:async()=>({prompt:async()=>JSON.stringify(answer),destroy(){}})})
 const suggest=()=>run('suggestArea(areaContext(g,0),{aborted:false})')
 assert.equal((await suggest()).source,'On-device AI')
 answer[1]=answer[2]
 assert.equal((await suggest()).source,'Offline suggestion')
 assert.ok(run('JSON.stringify(g)===original'))
})
