const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
function setup(LanguageModel){
 const context=vm.createContext({window:{},document:{querySelector:()=>null},crypto:globalThis.crypto,LanguageModel})
 const run=code=>vm.runInContext(code,context)
 for(const file of ['planner.js','harada.js','coach.js'])run(fs.readFileSync(__dirname+'/../'+file,'utf8'))
 return run
}
test('all local suggestions offer eight distinct areas with 64 unique habits',()=>{
 const run=setup()
 assert.ok(run('cubeExamples.every(({rows})=>rows.length===8&&new Set(rows.flatMap(r=>r.slice(1).map(h=>h.toLowerCase()))).size===64&&new Set(rows.map(r=>r[0])).size===8&&rows.every(r=>r.length===9&&r.every(Boolean)))'))
 for(const [name,area] of [['Learn Japanese','Vocabulary'],['Run my first 5K','Easy runs'],['Launch a business','Customers'],['Learn to cook','Recipes'],['Travel to Japan','Route'],['Read 30 books','Book list'],['Learn to code','Fundamentals'],['Build muscle','Movement']]){
  assert.equal(run('localIdeas('+JSON.stringify(name)+').rows[0][0]'),area,name)
 }
})
test('native suggestions are validated and model sessions released',async()=>{
 let released=0,rows=Array.from({length:8},(_,i)=>['Custom '+i,...Array.from({length:8},(_,j)=>'Task '+i+'-'+j)])
 const run=setup({availability:async()=>'available',create:async()=>({prompt:async()=>JSON.stringify(rows),destroy:()=>released++})})
 const ideas=()=>run('cubeIdeas("Run a marathon",{aborted:false})')
 assert.equal((await ideas()).rows[0][0],'Custom 0')
 rows[0][1]=rows[1][1]
 assert.equal((await ideas()).rows[0][0],'Easy runs')
 rows.pop()
 assert.equal((await ideas()).rows[0][0],'Easy runs')
 assert.equal(released,3)
})
test('draft creates a valid sparse plan, preserves schedule and saves unchecked ideas',()=>{
 const run=setup()
 run(`const plan=buildCube({name:'Race',rows:[{name:''},{name:'Training',habits:[{name:'Jog',on:true,days:'135'},{name:'Walk',on:false,days:'0123456'}]}]},'2026-12-21')`)
 assert.ok(run('validData({goals:[plan]})'))
 assert.equal(run('plan.areaSlots[0]'),1)
 assert.equal(run('plan.tasks.length'),2)
 assert.ok(!run("due(plan.tasks[1],'2026-12-21')"))
 assert.ok(run("due(plan.tasks[0],'2026-12-21')"))
 assert.ok(!run("due(plan.tasks[0],'2026-12-22')"))
})
test('the 37 goal choices each reach a distinct, non-generic plan',()=>{
 const run=setup()
 run('const choices=Object.values(goalMenu).flat().map(name=>localIdeas(name))')
 assert.equal(run('new Set(choices.map(x=>x.rows)).size'),37)
 assert.ok(run('choices.every(x=>x.source==="Offline suggestions")'))
})
test('weight and morning phrases have dedicated plans and morning defaults',()=>{
 const run=setup()
 for(const phrase of ['losing weight','Lose 10 pounds','Weight loss','lose weight and get fit']){
  assert.equal(run('localIdeas('+JSON.stringify(phrase)+').rows[0][0]'),'Meal planning')
 }
 for(const phrase of ['waking up early','Wake up at 5 am','Wake up earlier']){
  assert.equal(run('localIdeas('+JSON.stringify(phrase)+').rows[0][0]'),'Wake time')
  assert.equal(run('defaultRhythm('+JSON.stringify(phrase)+',0)'),'0123456')
 }
})
test('64 ideas persist while just the selected habits contribute to daily and weekly scores',()=>{
 const run=setup()
 run(`const start=today()
 const rows=localIdeas("Wake up early").rows.map(([name,...ideas])=>({name,habits:ideas.map((name,i)=>({name,on:i===0,days:'0123456'}))}))
 db=JSON.parse(JSON.stringify({goals:[buildCube({name:"Wake up early",rows},start)]}))
 g=db.goals[0]
 g.tasks.filter(t=>!t.pausedDays).forEach(t=>t.logs[start]=1)
 dlg={close(){}}
 queueSave=()=>{}
 render=()=>{}`)
 assert.equal(run('validData(db)'),true)
 assert.equal(run('g.tasks.length'),64)
 assert.equal(run('stats(start).join()'),'8,8,100')
 assert.equal(run('gridScores(start).goal'),1)
 run('toggleTracking(1)')
 assert.equal(run('stats(start)[1]'),9)
 assert.ok(run('gridScores(start).goal<1'))
 run('g.tasks[1].reminder="09:00";g.tasks[1].logs[start]=1;toggleTracking(1)')
 assert.equal(run('stats(start)[1]'),8)
 assert.equal(run('g.tasks[1].reminder'),undefined)
 assert.equal(run('g.tasks[1].logs[start]'),1)
 assert.equal(run('gridScores(start).actions[1]'),null)
})
test('filling sparse areas preserves every existing task, position, score and note',()=>{
 const run=setup()
 run(`const d=today()
 g=sample().goals[0]
 g.name='Wake up early'
 g.areas=['Bedtime','Wake time']
 g.areaSlots=[6,2]
 g.tasks=[g.tasks[0],g.tasks[6],g.tasks[7],g.tasks[1]]
 g.tasks[0].cell=7
 g.tasks[0].reminder='08:15'
 g.tasks[0].reminderLabel='Morning'
 g.tasks[3].name='Get up at my chosen time'
 g.notes[d]='Keep this'
 const prior=JSON.stringify(g),scores=JSON.stringify([stats(d),gridScores().goal]),before=g
 const cells=g.tasks.map((t,j)=>actionLayout(g,t.area).slots.indexOf(j))
 const suggestions=fillProposals(g,localIdeas(g.name).rows)
 const updated=appendIdeas(g,suggestions,d)`)
 assert.ok(run('JSON.stringify(g)===prior'))
 assert.ok(run('validData({goals:[updated]})'))
 assert.equal(run('updated.tasks.length'),64)
 assert.ok(run('JSON.stringify(updated.tasks.slice(0,before.tasks.length))===JSON.stringify(before.tasks)'))
 assert.ok(run('JSON.stringify(updated.notes)===JSON.stringify(before.notes)'))
 assert.ok(run('before.tasks.every((t,j)=>actionLayout(updated,t.area).slots[cells[j]]===j)'))
 assert.ok(run('areaLayout(updated)[6]===0&&areaLayout(updated)[2]===1'))
 assert.ok(run('updated.tasks.slice(before.tasks.length).every(t=>t.pausedDays&&!due(t,d)&&!t.reminder)'))
 assert.ok(run('updated.tasks.filter(t=>t.name==="Get up at my chosen time").length===1'))
 assert.ok(run('g=updated;JSON.stringify([stats(d),gridScores().goal])===scores'))
 assert.equal(run('fillProposals(g,localIdeas(g.name).rows).length'),0)
})
test('unselected areas stay empty, edits persist and occupied cells cannot be overwritten',()=>{
 const run=setup()
 run(`const original=goal('Learn Japanese')
 const groups=fillProposals(original,localIdeas(original.name).rows)
 groups.forEach(r=>r.habits.forEach(h=>h.include=false))
 const chosen=groups[5].habits[7]
 chosen.include=true
 chosen.name='Custom idea'
 const partial=appendIdeas(original,groups,today())`)
 assert.equal(run('partial.areas.length'),1)
 assert.equal(run('areaLayout(partial)[5]'),0)
 assert.equal(run('partial.tasks[0].name'),'Custom idea')
 assert.equal(run('partial.tasks[0].cell'),7)
 assert.throws(()=>run('appendIdeas(partial,groups,today())'),/changed/)
 assert.equal(run('original.tasks.length'),0)
 assert.throws(()=>run("groups[5].area=0;chosen.name='Another';appendIdeas(partial,groups,today())"),/already filled/)
})
test('legacy overflow stays in place while the seven remaining areas fill',()=>{
 const run=setup()
 run(`const legacy=sample().goals[0];legacy.areas=['Movement']
 legacy.tasks=legacy.tasks.slice(0,10).map(t=>({...t,area:0}))
 const filled=appendIdeas(legacy,fillProposals(legacy,localIdeas(legacy.name).rows),today())`)
 assert.equal(run('actionLayout(filled,0).overflow.join()'),'8,9')
 assert.equal(run('filled.tasks.length'),66)
})
