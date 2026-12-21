const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
function setup(LanguageModel){
 const context=vm.createContext({window:{},document:{querySelector:()=>null},crypto:globalThis.crypto,LanguageModel})
 const run=code=>vm.runInContext(code,context)
 for(const file of ['planner.js','coach.js'])run(fs.readFileSync(__dirname+'/../'+file,'utf8'))
 return run
}
test('all local suggestions offer eight distinct areas with two habit choices',()=>{
 const run=setup()
 assert.ok(run('cubeExamples.every(({rows})=>rows.length===8&&new Set(rows.map(r=>r[0])).size===8&&rows.every(r=>r.length===3&&r.every(Boolean)))'))
 for(const [name,area] of [['Learn Japanese','Vocabulary'],['Run my first 5K','Easy runs'],['Launch a business','Customers'],['Learn to cook','Recipes'],['Travel to Japan','Route'],['Read 30 books','Book list'],['Learn to code','Fundamentals'],['Build muscle','Movement']]){
  assert.equal(run('localIdeas('+JSON.stringify(name)+').rows[0][0]'),area,name)
 }
})
test('native suggestions are validated and model sessions released',async()=>{
 let released=0,rows=Array.from({length:8},(_,i)=>['Custom '+i,'Walk','Talk'])
 const run=setup({availability:async()=>'available',create:async()=>({prompt:async()=>JSON.stringify(rows),destroy:()=>released++})})
 const ideas=()=>run('cubeIdeas("Run a marathon",{aborted:false})')
 assert.equal((await ideas()).rows[0][0],'Custom 0')
 rows.pop()
 assert.equal((await ideas()).rows[0][0],'Easy runs')
 assert.equal(released,2)
})
test('draft creates a valid sparse plan, preserves schedule and excludes unchecked habits',()=>{
 const run=setup()
 run(`const plan=buildCube({name:'Race',rows:[{name:''},{name:'Training',habits:[{name:'Jog',on:true,days:'135'},{name:'Walk',on:false}]}]},'2026-12-21')`)
 assert.ok(run('validData({goals:[plan]})'))
 assert.equal(run('plan.areaSlots[0]'),1)
 assert.equal(run('plan.tasks.length'),1)
 assert.ok(run("due(plan.tasks[0],'2026-12-21')"))
 assert.ok(!run("due(plan.tasks[0],'2026-12-22')"))
})
