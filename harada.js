// The middle tile is repeated at the center of the matching outer block.
// Store positions separately from array indices so old logs and backups stay valid.
let mapMode='full',zoomBlock=-1
const petals=[0,1,2,3,5,6,7,8]
function fillSlots(indexes,requested){
 const slots=Array(8).fill(-1),overflow=[]
 for(const i of indexes){
  const n=requested(i)
  if(Number.isInteger(n)&&slots[n]===-1)slots[n]=i
  else overflow.push(i)
 }
 for(let n=0;n<8&&overflow.length;n++)if(slots[n]<0)slots[n]=overflow.shift()
 return {slots,overflow}
}
function areaLayout(goal){
 return fillSlots(goal.areas.map((_,i)=>i),i=>goal.areaSlots?.[i]).slots
}
function actionLayout(goal,ai){
 return fillSlots(goal.tasks.map((t,j)=>j).filter(j=>goal.tasks[j].area===ai),j=>goal.tasks[j].cell)
}
function placeAction(t,ai,cell){
 const existing=actionLayout(g,ai)
 if(g.tasks.includes(t)&&t.area===ai)return
 const free=existing.slots.indexOf(-1)
 t.cell=Number.isInteger(cell)&&existing.slots[cell]===-1?cell:free
}
function addAreaAt(n){
 const slots=areaLayout(g)
 form('New focus area',field('What supports your goal?','name')+'<p class=muted>Build up to eight actions around this area.</p>',o=>{
  if(!o.name.trim())return false
  g.areaSlots=g.areas.map((_,i)=>slots.indexOf(i))
  g.areaSlots.push(n);g.areas.push(o.name.trim())
  if(innerWidth<740){mapMode='full';zoomBlock=petals[n]}
 })
}
function openGrid(i=index){mapMode='full';zoomBlock=-1;day=today();go(1,i)}
function selectMap(mode){mapMode=mode;zoomBlock=-1;render()}
function zoomGrid(b){mapMode='full';zoomBlock=b;render()}
function scoreKey(){return `<div>${[0,.01,.5,.8,1].map((v,i)=>'<span><i '+scoreAttr(v)+'></i>'+['0%','1–49','50–79','80–99','100%'][i]+'</span>').join('')}</div>`}
function welcomeGrid(){
 if(!loaded||page!==1||dlg.open||localStorage.getItem('mosaic-grid-guide-v2'))return
 gridHelp()
}
function gridHelp(){
 dlg.innerHTML=`<div class=cube-guide>
 <div class=line><h2>Meet the Harada cube</h2><button aria-label="Close guide" onclick="dlg.close()">✕</button></div>
 <p>This 9 × 9 grid turns one big goal into small actions. Here’s an example.</p>
 <div class=cube-example><div data-score="early"><small>Goal</small>Run a 5K</div>→<div data-score="mid"><small>Focus area</small>Training</div>→<div data-score="near"><small>Habit</small>Jog 10 min</div></div>
 <p><b>Start in the center.</b> Set your goal, then choose up to eight focus areas around it. Each area repeats in its own outer block.</p>
 <p><b>Tap a block</b> on your phone to enlarge it. Use + to add up to eight actions per area. Tap an action to log progress or set a habit reminder. A ◇ marks a saved idea. Tap it to edit or start tracking.</p>
 <p><b>Watch the colors change.</b> Each action contributes to its area. The center shows your average across scored areas.</p>
 <div class=score-key>${scoreKey()}</div>
 <details><summary>How is progress calculated?</summary>
 <p>Habits average your scheduled days over the last seven days, including today. A check mark means you met today’s target. Results and milestones use the latest entry.</p>
 <p>Each action counts equally in its area, up to 100% of its target. Empty cells and habits with no scheduled days are left out. A dash means there’s nothing to score yet.</p></details>
 ${btn('Build my cube','startCube()','primary')+btn('Go to my grid','dlg.close()','skip-guide')}</div>`
 dlg.showModal()
 dlg.addEventListener('close',()=>localStorage.setItem('mosaic-grid-guide-v2','seen'),{once:true})
}
function gridState(t,d=today()){
 const key=t.type==='Habit'?d:Object.keys(t.logs).filter(k=>k<=d).sort().pop()
 const v=t.type==='Habit'?val(t,d):t.logs[key]||0
 return {v,done:v>=t.target,scheduled:due(t,d)}
}
function gridAction(j){
 const t=g.tasks[j],{v,done,scheduled}=gridState(t)
 day=today()
 const desc=t.pausedDays?'Idea · Not tracked':t.type==='Habit'?(scheduled?'Scheduled today':'Not scheduled today'):t.type
 dlg.innerHTML=`<div class=line><small class=cap>${esc(g.areas[t.area])}</small>${btn('✕','dlg.close()')}</div>
 <h2 style="overflow-wrap:anywhere">${esc(t.name)}</h2><p>${desc} · ${v} / ${t.target} ${esc(t.unit)}</p>${bar(ratio(v,t.target))}
 <div class="row wrap">${scheduled?btn(done?'Undo today':'Mark done','dlg.close();toggle('+j+')','primary'):''}
 ${scheduled||t.type!=='Habit'?btn('Log progress','dlg.close();log('+j+')','ghost'):''}
 ${btn('Edit action','dlg.close();task('+j+')','ghost')}
 ${t.type==='Habit'?btn('↻ Regenerate','regenerateSaved('+j+')','ghost'):''}</div>
 ${t.type==='Habit'?previousCheckins(t):''}
 ${t.type==='Habit'?btn(t.pausedDays?'Start tracking':reminderTime(t)?'Stop tracking & remove reminder':'Stop tracking','toggleTracking('+j+')',t.pausedDays?'primary grid-track':'ghost grid-track'):''}
 ${t.pausedDays?'<p class=muted>Edit the name and schedule anytime. Start tracking to include this habit in your progress.</p>':''}
 ${t.type==='Habit'&&!t.pausedDays?btn('Reminder · '+(reminderTime(t)?timeLabel(t.reminder):'Off'),'dlg.close();editTime('+index+','+j+')','grid-reminder'):''}`
 dlg.showModal()
}
function cell(text,call,css,hint,tint=''){
 return `<button class="tile ${css}" ${tint} aria-label="${esc(hint)}" title="${esc(hint)}" onclick="${esc(call)}">${text}</button>`
}
function gridScores(d=today()){
 const dates=Array.from({length:7},(_,i)=>add(d,-i))
 function average(values){
  const active=values.filter(v=>v!==null)
  return active.length?active.reduce((sum,v)=>sum+v,0)/active.length:null
 }
 const groups=g.areas.map(()=>[])
 const actions=g.tasks.map(t=>{
  const fraction=v=>Math.max(0,Math.min(1,v/t.target))
  const score=t.pausedDays?null:t.type==='Habit'
   ?average(dates.filter(day=>due(t,day)).map(day=>fraction(val(t,day))))
   :fraction(gridState(t,d).v)
  groups[t.area].push(score)
  return score
 })
 const areas=groups.map(average)
 return {actions,areas,goal:average(areas)}
}
function scorePercent(v){
 if(v===null)return null
 return v===1?100:v===0?0:Math.min(99,Math.max(1,Math.round(v*100)))
}
const scoreLabel=v=>v===null?'—':scorePercent(v)+'%'
function scoreAttr(value){
 const n=scorePercent(value)
 const band=n===null?'none':n===0?'start':n<50?'early':n<80?'mid':n<100?'near':'complete'
 return 'data-score="'+band+'"'
}
function blockHTML(b,detail=false,scores=gridScores()){
 const core=b===4,pos=petals.indexOf(b),areas=areaLayout(g),ai=areas[pos]??-1
 const items=ai>=0?actionLayout(g,ai).slots:[]
 const title=core?g.name:ai<0?'New area':g.areas[ai]
 const score=core?scores.goal:scores.areas[ai]??null
 const tint=i=>'style="--wash:'+colors[i]+';--accent:'+ink[i]+'"'
 const rows=Array.from({length:9},(_,k)=>{
  const n=petals.indexOf(k)
  if(core&&k===4)return cell('<span>'+esc(g.name)+'</span><b>'+scoreLabel(score)+'</b>','edit(false)','target','Edit goal · '+g.name+' · '+scoreLabel(score),scoreAttr(score))
  if(core||k===4){
   const a=core?areas[n]:ai,p=core?n:pos
   if(a<0)return cell('<strong>+</strong><span>Add area</span>','addAreaAt('+p+')','new-area','Add focus area '+(p+1))
   const value=scores.areas[a]
   return cell('<span>'+esc(g.areas[a])+'</span><b>'+scoreLabel(value)+'</b>',core?'zoomGrid('+petals[p]+')':'area('+a+')','area-tile',(core?'Focus on ':'Edit ')+g.areas[a]+' · '+scoreLabel(value),scoreAttr(value))
  }
  if(ai<0)return cell('','addAreaAt('+pos+')','blank','Create focus area '+(pos+1))
  const j=items[n]
  if(j<0)return cell('+',"task(-1,"+ai+",'Habit',"+n+")",'empty','Add action · '+title+' · '+(n+1))
  const t=g.tasks[j],state=gridState(t)
  const mark=t.pausedDays?'◇':state.done?'✓':state.v>0?'◐':state.scheduled?'○':''
  return cell('<span>'+esc(t.name)+'</span>'+(mark?'<i>'+mark+'</i>':''),'gridAction('+j+')','filled '+(t.pausedDays?'idea':state.done?'checked':''),t.name+(t.pausedDays?' · Idea':'')+' · '+state.v+' / '+t.target+' '+t.unit+' · '+scoreLabel(scores.actions[j]),scoreAttr(scores.actions[j]))
 }).join('')
 const tiles=!detail&&innerWidth<740?rows.replaceAll('<button class="tile ', '<button inert class="tile '):rows
 const expand=core||ai>=0?'zoomGrid('+b+')':'addAreaAt('+pos+')'
 return `<div class="harada-block ${core?'core':ai<0?'unfilled':''}" ${ai>=0?tint(ai):''}>${tiles}${detail?'':btn('<span '+scoreAttr(score)+'>'+esc(title)+(score===null?'':'<b>'+scoreLabel(score)+'</b>')+'</span>',expand,'zoom-hit')}</div>`
}
function harada(){
 const [n,total,pct]=stats(today()),areas=areaLayout(g)
 const extra=g.areas.flatMap((_,i)=>actionLayout(g,i).overflow)
 const count=g.tasks.length-extra.length
 if(zoomBlock>=0&&zoomBlock!==4&&areas[petals.indexOf(zoomBlock)]<0)zoomBlock=-1
 const zoom=zoomBlock>=0
 const focus=zoomBlock===4?'Goal & focus areas':g.areas[areas[petals.indexOf(zoomBlock)]]
 const scores=gridScores()
 const board=mapMode==='small'?mapView(scores):zoom?`<div class="line zoom-head">${btn(icon(11)+'Full grid','zoomGrid(-1)','ghost')}<h2>${esc(focus)}</h2></div><div class=detail-grid>${zoomBlock===4?'':btn('↻ Regenerate area','regenerateArea('+areas[petals.indexOf(zoomBlock)]+')','ghost regen-area')}${blockHTML(zoomBlock,true,scores)}</div>`:
 `<div class=harada-board aria-label="Harada 9 by 9 goal grid">${Array.from({length:9},(_,b)=>blockHTML(b,false,scores)).join('')}</div>`
 return `<div class=goal-heading><div class=grow><div class=cap>Harada goal grid</div><h1>${esc(g.name)}</h1>${g.why?'<p>'+esc(g.why)+'</p>':''}</div>
 ${btn('<span class="mini-ring" style="--percentage:'+pct+'%"></span><span>Today <b>'+n+' / '+total+'</b></span>'+icon(12),'day=today();go(0)','grid-today')}</div>
 <div class="line map-tools"><div class=map-tabs>${btn('9 × 9 grid','selectMap("full")',mapMode==='full'?'current':'')}${btn('3 × 3 map','selectMap("small")',mapMode==='small'?'current':'')}</div>
 <div class=row><small>${g.areas.length}/8 areas · ${count}/64 actions</small>${btn('How it works','gridHelp()','how')}</div></div>
 ${count<64?'<div class="fill-line">'+btn(icon(10)+'Fill empty blocks','previewFill()','ghost')+'<small>'+(64-count)+' open '+(count===63?'cell':'cells')+'</small></div>':''}
 <div class=score-key><strong>Goal progress · ${scoreLabel(scores.goal)}</strong>${scoreKey()}</div>
 ${board}
 ${mapMode==='full'?'<div class="grid-note"><span>'+(innerWidth<740&&!zoom?'Tap a block to enlarge it.':'Select a cell to plan or check in.')+'</span><span>◇ Idea &nbsp; ○ Due &nbsp; ◐ In progress &nbsp; ✓ Done</span></div>':''}
 ${extra.length&&mapMode==='full'?'<section class=card><h2>Additional actions</h2>'+extra.map(j=>btn(esc(g.tasks[j].name),'gridAction('+j+')','ghost')).join('')+'</section>':''}`
}

function focusWeek(week){
 const rows=areaLayout(g).map((a,n)=>{
  if(a===-1)return ''
  const tasks=g.tasks.filter(t=>t.area===a&&!t.pausedDays)
  let done=0,total=0
  for(const d of week)for(const t of tasks)if(due(t,d)){
   total++
   if(val(t,d)>=t.target)done++
  }
  const status=total?done+' / '+total+' check-ins':tasks.length?tasks.length+(tasks.length===1?' action':' actions'):'Add actions'
  return btn('<span class=icon style="color:'+ink[a]+';background:'+colors[a]+'">'+icon(a)+'</span><span class=grow>'+esc(g.areas[a])+'</span><small>'+status+'</small>'+icon(12),'openArea('+petals[n]+')','area-review')
 }).join('')
 return rows?'<section class=card><h2>Focus areas</h2><p>Habit check-ins for this week. Select an area to open its grid.</p>'+rows+'</section>':''
}
function openArea(block){
 mapMode='full';zoomBlock=block;page=1;filter='';day=today();render()
 window.scrollTo(0,0)
}
