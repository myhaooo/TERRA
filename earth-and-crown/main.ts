import geography from './content/v7/geography.json' with {type:'json'}
import {countryGoal} from './country-stories.mjs'
import {options} from './relocation.mjs'
import {localRights} from './transit.mjs'
import {routePanel} from './directions'
import {terrainColors} from './paint'
import {fields,materials,ramps,industry} from './fields'
import {createGrid,resourceAt,createPlaceIndex} from './vendor/dot/map.mjs'
import {append,snapshot,decode,rows,restore} from './saves'
import source from './atlas.json' with { type:'json' }
import {loadDefinitions} from './definitions'
import {locations, authority, cityAt, countryAt, formatEpoch, loadScenario, openings, type Scenario} from './scenario'
import {startClock, resolveTurn, type Clock} from './turns'
import {weatherPanel} from './weather-panel'
import type {Motion} from './warehouse.mjs'
import {stockPanel, lastJournal, recoverOrders} from './stock-panel'
import {canInspect,createOrders,type Orders} from './warehouse.mjs'
import {type Atlas,type Town,xy,step,pigments,landscape,engraving} from './paint'
const el=(id:string)=>document.getElementById(id)!
const map=el('map') as HTMLCanvasElement, c=map.getContext('2d')!
const nation=el('nation') as HTMLSelectElement,query=el('query') as HTMLInputElement
const fmt=(v:number|null)=>v==null?'—':v.toLocaleString('zh-CN')
let current:Scenario,atlas:Atlas,base:ReturnType<typeof landscape>,chosen:Readonly<Town>,seats:Set<string>
const cover=el('cover') as HTMLSelectElement
const boundaries=el('boundaries') as HTMLInputElement
function updateLegend(){
  const legend=el('legend')
  legend.replaceChildren()
  if(ramps[cover.value]){
    const bar=document.createElement('div')
    bar.className='gradient';bar.style.background='linear-gradient(90deg,#f3e5bb,'+ramps[cover.value]+')'
    legend.append('0 弱',bar,'9 强')
  }
  if(cover.value==='terrain')for(const [code,color] of Object.entries(terrainColors)){
    const row=document.createElement('span')
    row.style.borderLeft='14px solid '+color
    row.textContent=String(atlas.grid.key[code as keyof typeof atlas.grid.key][0])
    legend.append(row)
  }
}
const hubs=el('hubs') as HTMLSelectElement
hubs.onchange=()=>{
  if(!hubs.value)return
  const site=cityAt(current.map,hubs.value)!
  show(site,true)
  inspect(moving.get(site.id)?.position??[site.col,site.row]);draw()
  ;(el('layer-panel') as HTMLDialogElement).close()
}
el('economy-open').onclick=()=>{
  if(!supplies)return
  const stock=el('book-stock') as HTMLDetailsElement
  stock.open=false
  ;(el('economics') as HTMLDetailsElement).open=true
  el('books-open').click()
  const select=el('book-city') as HTMLSelectElement
  if(supplies.orders.accounts().rows[chosen.id]?.workforce){
    select.value=chosen.id
    select.dispatchEvent(new Event('change'))
  }
}
el('industry').onclick=()=>{
  el('industry-title').textContent=chosen.name+' · 产业与仓储'
  el('industry-info').replaceChildren(...industry(current.map,grid,chosen,!clock||canInspect(current,chosen),supplies?.orders.view(),supplies?.orders.inventory(chosen.id),moving.get(chosen.id),supplies?.orders.accounts().rows[chosen.id]?.buildings).map(([key,desc])=>{
    const group=document.createElement('section')
    const title=document.createElement('b'),p=document.createElement('p')
    title.textContent=key;p.textContent=desc;group.append(title,p)
    return group
  }))
  ;(el('industry-panel') as HTMLDialogElement).showModal()
}
el('layers').onclick=()=>{
  const g=geography[current.map]
  const from=cityAt(current.map,g.from)!.name,to=cityAt(current.map,g.to)!.name
  el('geography').textContent=g.passable.toLocaleString('zh-CN')+' 格可通行 · '+g.count+' 城 · 每万格 '+g.density+' 城。'+g.places+' 处地点，陆路 '+g.edges+' 段。无封锁时最远为'+from+'至'+to+'，共 '+g.distance+' 格，轻型车至少 '+g.rounds+' 回合。'
  const ids=new Set([...atlas.cities.filter(t=>t.type==='矿区').map(t=>t.id),...fields[current.map].priority])
  hubs.replaceChildren(new Option('选择地点…',''),...[...ids].map(id=>{
    const t=cityAt(current.map,id)!
    return new Option(t.name+' · '+(t.type==='矿区'?t.type:fields[current.map].info[id].sector),id)
  }))
  updateLegend();(el('layer-panel') as HTMLDialogElement).showModal()}
cover.onchange=updateLegend
el('layer-panel').addEventListener('submit',()=>{inspect(selectedCell);draw()})
el('layer-panel').addEventListener('cancel',()=>{inspect(selectedCell);draw()})
let planner:ReturnType<typeof routePanel>|undefined
el('routes').onclick=()=>{
  planner??=routePanel(current,grid,chosen,()=>clock?.turn,()=>[...supplies?.orders.weather().roads??[],...upgrades.filter(e=>e.closed).map(e=>e.id)],(points)=>{
    if(points.length){
      const x=points.map(p=>p[0]),y=points.map(p=>p[1])
      const xmin=Math.min(...x),xmax=Math.max(...x),ymin=Math.min(...y),ymax=Math.max(...y)
      cx=(xmin+xmax)/2;cy=(ymin+ymax)/2
      zoom=Math.max(1,Math.min(16,.78*w/(xmax-xmin+2)/scale,.57*h/(ymax-ymin+2)/scale))
    }
    draw()
  },supplies?.orders.network().edges,supplies?.orders.towns())
  planner.open()
}
let grid:ReturnType<typeof createGrid>
let selectedCell:number[]|null=null
function cellAt(x:number,y:number){
  return grid.pick(cx+(x-w/2)/(scale*zoom),cy+(y-h/2)/(scale*zoom))
}
function inspect(cell:number[]|null){
  selectedCell=cell
  const a=cell&&grid.get(cell[0],cell[1])
  el('cell').hidden=!a
  if(a&&materials[cover.value]){
    const value=(resourceAt(fields[current.map].resource,grid,a.col,a.row) as Record<string,number>)[cover.value]
    el('cell').textContent=a.col+' , '+a.row+' · '+a.name+' · '+(!a.passable?'不可开发':materials[cover.value]+'潜力 '+value+'/9')
  }else if(a)el('cell').textContent=[a.col+' , '+a.row,a.name,a.region?countryAt(current.map,a.region)?.name:'无属地'].join(' · ')
}
let w=0,h=0,scale=1,zoom=1,cx=0,cy=0
const dim=()=>[atlas.grid.width+.5,atlas.grid.height*step]
function layout(){
  const [W,H]=dim()
  w=map.clientWidth;h=map.clientHeight
  const dpr=Math.min(devicePixelRatio,2)
  map.width=w*dpr;map.height=h*dpr
  c.setTransform(dpr,0,0,dpr,0,0)
  scale=Math.min(w/W,h/H)
  draw()
}
function fit(){
  const [W,H]=dim()
  cx=W/2;cy=H/2;zoom=1;layout()
}
const moving=new Map<string,Motion>()
let upgrades:ReturnType<Orders['network']>['edges'][string][]=[]
let roadVersion=-1
let runtimeSites:ReturnType<typeof createPlaceIndex>|undefined
function currentSite(id:string):Readonly<Town>|undefined{
  return cityAt(current.map,id)??atlas.cities.find(t=>t.id===id)
}
function refreshNetwork(){
  const network=supplies?.orders.network()
  if(roadVersion!==(network?.version??0)){
    planner=undefined
    el('trace').hidden=true
    upgrades=Object.values(network?.edges??{})
    roadVersion=network?.version??0
    const towns=supplies?.orders.towns()??[]
    const baseMap=source[current.map]
    atlas={...baseMap,cities:[...baseMap.cities,...towns]}
    runtimeSites=towns.length?createPlaceIndex(atlas.cities,current.map):undefined
    if(towns.length){
      el('count').textContent=atlas.countries.length+' 国　·　'+atlas.cities.filter(t=>t.isCity).length+' 城'
      const n=countryAt(current.map,current.actor)!
      const summary=el('summary').querySelectorAll('b')
      if(summary.length===2)summary[1].textContent=String(n.cityCount+towns.length)
    }
  }
}
function refreshPositions(){
  refreshNetwork()
  moving.clear()
  if(!supplies)return
  for(const id of options(current.map)){
    const move=supplies.orders.motion(id)
    if(move&&move.phase!=='preparing')moving.set(id,move)
  }
}
function position(t:Town){
  const point=moving.get(t.id)?.position
  return point?xy(point[0],point[1]):xy(t.col,t.row)
}
function project(t:Town){
  const [x,y]=position(t)
  return [w/2+(x-cx)*scale*zoom,h/2+(y-cy)*scale*zoom]
}
function draw(){
  const [W,H]=dim(),s=scale*zoom
  cx=Math.max(0,Math.min(cx,W));cy=Math.max(0,Math.min(cy,H))
  const left=w/2-cx*s,top=h/2-cy*s
  c.fillStyle='#decca4';c.fillRect(0,0,w,h)
  base.render(c,left,top,s,w,h,cover.value,boundaries.checked)
  for(const edge of upgrades){
    c.beginPath()
    for(const [col,row] of edge.path){
      const [x,y]=xy(col,row)
      c.lineTo(left+x*s,top+y*s)
    }
    c.strokeStyle=edge.closed?'#ab3725':edge.rail?'#133646':'#eebf57'
    c.lineWidth=2.4;c.stroke()
  }
  planner?.paint(c,left,top,s)
  weather.paint(c,left,top,s)
  c.strokeStyle='#725b37';c.lineWidth=1
  for(const n of [1,5])c.strokeRect(left-n,top-n,W*s+2*n,H*s+2*n)
  document.querySelector('output')!.textContent=Math.round(zoom*100)+'%'
  if(selectedCell){
    const [x,y]=xy(selectedCell[0],selectedCell[1])
    c.beginPath()
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3
      c.lineTo(left+x*s+Math.sin(a)*s/Math.sqrt(3),top+y*s+Math.cos(a)*s/Math.sqrt(3))
    }
    c.closePath();c.strokeStyle='#95280f';c.lineWidth=2;c.stroke()
  }
  const towns=atlas.cities.filter(t=>{
    if(!t.isCity&&t!==chosen&&!seats.has(t.id)&&zoom<2.5&&t.strategic<50)return false
    const [x,y]=project(t)
    return x>=-16&&x<=w+16&&y>=-16&&y<=h+16
  }).sort((a,b)=>rank(b)-rank(a))
  function rank(t:Town){return t===chosen?1e9:seats.has(t.id)?1e8:t.strategic*1000000+(t.population||0)}
  const occupied:number[][]=[]
  function label(text:string,x:number,y:number,size:number,large=false){
    c.font='bold '+size+'px "Noto Serif CJK SC",SimSun,serif'
    c.textAlign='center';c.textBaseline='middle'
    const width=c.measureText(text).width/2
    if(x<width||x>w-width||y<Math.max(top,0)+size*.55||y>Math.min(h,top+H*s)-size*.55||occupied.some(([a,b,r,d])=>Math.abs(a-x)<width+r+6&&Math.abs(b-y)<d+size*.56))return
    occupied.push([x,y,width,size*.6])
    c.strokeStyle=large?'#f8eac575':'#f9edcf';c.lineWidth=large?4:3
    c.lineJoin='round';c.strokeText(text,x,y);c.fillStyle=large?'#392c23cf':'#30271d';c.fillText(text,x,y)
  }
  function dot(x:number,y:number,r:number,fill:string,stroke:string){
    c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=fill;c.fill();c.strokeStyle=stroke;c.lineWidth=1.2;c.stroke()
  }
  for(const [id] of moving){
    const old=cityAt(current.map,id)!
    const [u,v]=xy(old.col,old.row),x=left+u*s,y=top+v*s
    dot(x,y,4,'#d8ccb0','#61402a')
    if(zoom>=2)label(old.name+'旧址',x,y+15,12)
  }
  for(const t of towns.slice().reverse()){
    const [x,y]=project(t)
    if(x<0||y<0||x>w||y>h)continue
    if(t===chosen){
      dot(x,y,16,'#fff1ab9e','#8a3523')
      dot(x,y,13,'#ffdc7a','#fff5cb')
    }
    if(seats.has(t.id)){
      dot(x,y,9,t===chosen?'#8c3222':'#263932','#ffeaac')
      c.fillStyle='#ffedba'
      c.fillRect(x-4,y-3,8,7);c.fillRect(x-5,y+3,10,2)
      for(let i=-4;i<=4;i+=3)c.fillRect(x+i,y-5,2,3)
    }else if(!t.isCity&&t!==chosen){
      c.fillStyle='#454532';c.fillRect(x-2.5,y-2.5,5,5)
      c.fillStyle='#ffe3a0';c.fillRect(x-1.5,y-1.5,3,3)
    }else dot(x,y,t===chosen?6:Math.min(3.6,1.25+s*.34),t===chosen?'#9f3520':'#f7e5b9','#594125')
  }
  for(const t of towns){
    const [x,y]=project(t),seat=seats.has(t.id)
    if((t===chosen||seat)&&x>=0&&x<=w&&y>=0&&y<=h)label(supplies?.orders.cityName(t.id)??t.name,x,y+(t===chosen?28:20),t===chosen?16:14)
  }
  if(current.map===1029&&zoom<2.4&&s>1.25){
    const centers=[[.245,.465],[.73,.72],[.207,.745],[.537,.126]]
    atlas.countries.forEach((n,i)=>label(n.name.split('').join(' '),left+centers[i][0]*W*s,top+centers[i][1]*H*s,Math.max(15,Math.min(32,w/37)),true))
  }
  for(const t of towns){
    if(t===chosen||seats.has(t.id))continue
    if(s<1.6)break
    if(zoom<5&&t.strategic<60&&(t.population||0)<(current.map===1029?96000:135000)/zoom)continue
    const [x,y]=project(t)
    label(t.name,x,y+13,12)
  }
}
function show(t:Town,focus=false){
  chosen=t
  el('city').textContent=supplies?.orders.cityName(t.id)??t.name;el('kind').textContent=t.type
  const owner=(id:string|null)=>authority(current.map,id)
  const move=moving.get(t.id)
  const [col,row]=move?.position??[t.col,t.row]
  el('coords').textContent='管辖 · '+owner(t.legal)+'　·　'+col+' , '+row
  const rights=localRights(t)
  el('rights').textContent='行政 · '+owner(rights.admin)+'　税权 · '+owner(rights.tax)
    +(rights.occupier?'　驻防 · '+owner(rights.occupier):'')
    +(rights.customs?'　边检 · '+owner(rights.customs):'')
  const visible=!clock||canInspect(current,t)
  const residents=supplies?.orders.population(t.id)??t.population
  const stats=[['地形',grid.get(col,row)?.name],['人口',visible?fmt(move?(residents??0)-move.old.population:residents):'未获情报'],['工业指数',visible?fmt(t.industry):'—'],['市场等级',visible?fmt(t.market):'—']]
  if(move&&visible)stats.push(['出发随行',fmt(move.manifest.population)])
  el('details').innerHTML=stats.map(([k,v])=>'<dt>'+k+'</dt><dd>'+v+'</dd>').join('')
  engraving(el('art') as HTMLCanvasElement,t)
  if(focus){
    inspect(null)
    ;[cx,cy]=position(t)
    zoom=Math.max(zoom,Math.min(16,9/scale))
  }
  draw()
}
function switchNation(focus:boolean){
  const n=countryAt(current.map,nation.value)!
  el('country').textContent=n.name
  el('crest').style.setProperty('--flag',pigments[n.id])
  el('summary').innerHTML='<div>全国人口<b>'+fmt(supplies&&current.actor===n.id?supplies.orders.population():n.population)+'</b></div><div>城市数量<b>'+(n.cityCount+(supplies&&current.actor===n.id?supplies.orders.towns().length:0))+'</b></div>'
  show(cityAt(current.map,n.seat)!,focus)
}
let clock:Clock|undefined
let supplies:ReturnType<typeof stockPanel>|undefined
const weather=weatherPanel(()=>supplies?.orders,()=>current.map,()=>chosen.id,(x,y)=>{
  ;[cx,cy]=xy(x,y)
  zoom=Math.max(zoom,5)
  draw()
})
document.addEventListener('economy-updated',()=>{
  if(!supplies)return
  clock=startClock(current,supplies.orders.view().turn)
  renderClock()
  refreshPositions()
  refreshNetwork()
  show(chosen)
  if(nation.value===current.actor)el('summary').querySelector('b')!.textContent=fmt(supplies.orders.population())
})
document.addEventListener('story-place',event=>{
  const id=(event as CustomEvent).detail
  if(typeof id!=='string'||!id)return
  const site=currentSite(id)
  if(!site)return
  for(const panel of ['books','stock-panel'])(el(panel) as HTMLDialogElement).close()
  show(site,true)
})
el('report-open').onclick=()=>{
  el('economy-open').click()
  const mode=el('econ-mode') as HTMLSelectElement
  mode.value='review'
  mode.dispatchEvent(new Event('change'))
}
function renderClock(){
  const [year,month,day]=clock?.date??current.epoch
  const hours=supplies?.orders.timer().hoursUsed??0
  const date=formatEpoch([year,month,day+Math.floor(hours/24)])
  el('date').textContent=hours?date+' '+String(hours%24).padStart(2,'0')+':00':date
  el('turn-bar').hidden=!clock
  weather.refresh()
  const state=supplies?.orders.view()
  const crisis=state?.crisis
  el('report-open').hidden=!state?.review||!!crisis
  ;(el('advance') as HTMLButtonElement).disabled=!!crisis
  if(clock){
    const remaining=hours?'剩 '+(clock.days*24-hours)+' 小时':clock.days+' 天'
    el('turn-info').textContent='第 '+clock.turn+' 回合 · '+(crisis?'危机处理中 · 前往事件与决策':remaining)
  }
}
el('advance').onclick=()=>{
  if(!clock||!supplies||setup.open||!supplies.ready())return
  const next=resolveTurn(clock)
  supplies.complete(next.turn)
  clock=next
  refreshPositions()
  if(moving.size||next.turn%6===1)show(chosen)
  if(nation.value===current.actor)el('summary').querySelector('b')!.textContent=fmt(supplies.orders.population())
  renderClock()
  if(planner)planner.clear()
  else if(weather.dirty())draw()
}
const landscapes=new Map<number,ReturnType<typeof landscape>>()
function install(next:Scenario, start=false, restored?:Orders){
  const data=source[next.map]
  const nextBase=landscapes.get(next.map)??landscape(data,next.map)
  landscapes.set(next.map,nextBase)
  const panel=start?stockPanel(next,restored):undefined
  const options=data.countries.map(n=>new Option(n.name,n.id))
  grid=nextBase.cells;inspect(null)
  planner=undefined;el('trace').hidden=true
  current=next;atlas=data;base=nextBase
  seats=new Set(data.countries.map(n=>n.seat))
  nation.replaceChildren(...options)
  nation.value=next.actor
  query.value='';el('hits').hidden=true;el('hint').hidden=true;el('error').hidden=true
  roadVersion=-1
  supplies=panel
  refreshPositions()
  clock=panel?startClock(next,panel.turn):undefined
  renderClock()
  el('count').textContent=data.countries.length+' 国　·　'+atlas.cities.filter(t=>t.isCity).length+' 城'
  document.querySelectorAll<HTMLButtonElement>('nav [data-map]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.map)===next.map)))
  fit();switchNation(false)
}

const setup=el('setup') as HTMLDialogElement, actor=el('actor') as HTMLSelectElement
const begin=el('begin') as HTMLButtonElement
let draft:Scenario|undefined, selected=0, seed=0, revision=0

// A newer selection or a closed dialog invalidates any outstanding validation.
async function preview(){
  const ticket=++revision
  const opening=openings[selected]
  draft=undefined;begin.disabled=true
  el('preview').hidden=true;el('portrait').hidden=true
  el('setup-status').textContent='正在核对开局…'
  try{
    const result=await loadScenario(opening.map,opening.epoch,actor.value,seed)
    if(ticket!==revision||!setup.open)return
    const n=countryAt(result.map,result.actor)!
    const seat=cityAt(result.map,n.seat)!
    engraving(el('portrait') as HTMLCanvasElement,seat)
    el('capital').textContent='驻地 · '+seat.name
    el('overview').textContent=n.cityCount+' 座城市　·　人口 '+fmt(n.population)
    el('setup-status').textContent='国家目标 · '+countryGoal(result.map,result.actor)
    el('preview').hidden=false;el('portrait').hidden=false
    draft=result;begin.disabled=false
  }catch(error){
    if(ticket===revision&&setup.open)el('setup-status').textContent=(error as Error).message
  }
}
function chooseOpening(index:number, preferred?:string){
  selected=index
  const options=source[openings[index].map].countries
  actor.replaceChildren(...options.map(n=>new Option(n.name,n.id)))
  if(preferred&&options.some(n=>n.id===preferred))actor.value=preferred
  el('available').textContent=options.length+' 方可选'
  Array.from(el('scenarios').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
  preview()
}
openings.forEach((opening,i)=>{
  const button=document.createElement('button')
  button.textContent=opening.name
  const date=document.createElement('small')
  date.textContent=formatEpoch(opening.epoch)
  button.append(date)
  button.onclick=()=>{if(i!==selected)chooseOpening(i)}
  el('scenarios').append(button)
})
function openSetup(id:number, preferred?:string){
  seed=crypto.getRandomValues(new Uint32Array(1))[0]
  ;(el('scenario-seed') as HTMLInputElement).value=String(seed)
  el('recover').hidden=!!clock||!lastJournal()
  setup.showModal()
  chooseOpening(openings.findIndex(o=>o.map===id),preferred)
}
el('new-game').onclick=()=>openSetup(current.map,nation.value)
actor.onchange=preview
el('scenario-seed').oninput=()=>{
  const field=el('scenario-seed') as HTMLInputElement
  seed=field.valueAsNumber
  preview()
}
el('cancel-start').onclick=()=>setup.close()
setup.onclose=()=>{draft=undefined;begin.disabled=true}
begin.onclick=()=>{
  if(!draft||draft.map!==openings[selected].map||actor.value!==draft.actor)return
  try{install(draft,true);setup.close()}
  catch{el('setup-status').textContent='开局资料不完整，未切换当前局。'}
}
el('recover').onclick=async()=>{
  const ticket=++revision
  begin.disabled=true
  try{
    const recovered=await recoverOrders(lastJournal()??'')
    if(ticket!==revision||!setup.open)return
    install(recovered.scenario,true,recovered.orders)
    setup.close()
  }catch{
    if(ticket===revision&&setup.open){
      el('preview').hidden=el('portrait').hidden=true
      el('setup-status').textContent='未能核对军需记录。原记录已保留，请重新选择开局。'
    }
  }
}

// Keep the original map browser. After a start, shortcuts propose a new game.
document.querySelectorAll<HTMLButtonElement>('nav [data-map]').forEach(b=>b.onclick=async()=>{
  const id=Number(b.dataset.map), ticket=++revision
  el('error').hidden=true
  if(current.map===id)return
  const opening=openings.find(o=>o.map===id)
  try{
    if(!opening)throw Error('未找到该地图')
    if(clock)return openSetup(id)
    const next=await loadScenario(id,opening.epoch,source[opening.map].countries[0].id,0)
    if(ticket===revision)install(next)
  }catch(error){
    if(ticket!==revision)return
    el('error').textContent=(error as Error).message+'，已保留当前画面'
    el('error').hidden=false
  }
})
nation.onchange=()=>{
  if(clock){
    const requested=nation.value
    nation.value=current.actor
    openSetup(current.map,requested)
  }else{
    planner=undefined;el('trace').hidden=true
    current=Object.freeze({...current,actor:nation.value})
    switchNation(true)
  }
}
el('archives').onclick=()=>{
  const profile=el('profile') as HTMLDialogElement
  const id=nation.value
  el('profile-body').hidden=true
  try {
    const definitions=loadDefinitions('V7')
    const polity=definitions[id]
    if(!polity)throw Error('polities.json · id · 找不到 '+id)
    if(!polity.era.includes(current.epoch[0]))throw Error('polities.json · '+id+'.era · 未包含 '+current.epoch[0]+' 年')
    el('profile-name').textContent=polity.name+' · '+current.epoch[0]+' 年'
    for(const field of ['factions','system','objective'] as const) el(field).textContent=polity[field]
    el('profile-body').hidden=false
    el('diagnostic').textContent='V7 国家表 · 已载入 '+Object.keys(definitions).length+' 个政权'
  } catch (error) {
    el('profile-name').textContent='国家档案暂不可用'
    el('diagnostic').textContent=error instanceof Error?error.message:String(error)
  }
  profile.showModal()
}
el('locate').onclick=()=>show(chosen,true)
el('reset').onclick=fit
function magnify(factor:number,x=w/2,y=h/2){
  const z=Math.max(1,Math.min(32,zoom*factor))
  if(z===1){fit();return}
  const delta=(1/zoom-1/z)/scale
  cx+=(x-w/2)*delta;cy+=(y-h/2)*delta;zoom=z;draw()
}
el('plus').onclick=()=>magnify(1.5)
el('minus').onclick=()=>magnify(1/1.5)
map.onwheel=e=>{e.preventDefault();el('hint').hidden=true;magnify(Math.exp(-e.deltaY*.0017),e.offsetX,e.offsetY)}
function closest(x:number,y:number){
  let best:Town|undefined,dist=15
  for(const t of atlas.cities){
    if(!t.isCity&&t!==chosen&&!seats.has(t.id)&&zoom<2.5&&t.strategic<50)continue
    const [a,b]=project(t),d=Math.hypot(a-x,b-y)
    if(d<dist){best=t;dist=d}
  }
  return best
}
let drag:number[]|undefined
const fingers=new Map<number,number[]>()
function pinch(){
  const [a,b]=[...fingers.values()]
  return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))]
}
map.onpointerdown=e=>{
  map.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,[e.offsetX,e.offsetY])
  if(fingers.size>1){drag=undefined;return}
  drag=[e.offsetX,e.offsetY,cx,cy];el('hint').hidden=true
}
map.onpointermove=e=>{
  if(fingers.size===2&&fingers.has(e.pointerId)){
    const [a,b,d]=pinch()
    fingers.set(e.pointerId,[e.offsetX,e.offsetY])
    const [x,y,r]=pinch()
    cx+=(a-x)/(scale*zoom);cy+=(b-y)/(scale*zoom)
    magnify(r/d,x,y);return
  }
  if(!e.isPrimary)return
  const x=e.offsetX,y=e.offsetY
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,[x,y])
  if(drag){
    cx=drag[2]-(x-drag[0])/(scale*zoom);cy=drag[3]-(y-drag[1])/(scale*zoom)
    draw();return
  }
  const t=closest(x,y),tip=el('hint')
  map.style.cursor=t?'pointer':'grab'
  tip.hidden=!t
  if(t){tip.textContent=t.name;tip.style.left=Math.min(x+12,w-145)+'px';tip.style.top=Math.max(y-45,0)+'px'}
}
map.onpointerleave=()=>el('hint').hidden=true
map.onpointercancel=e=>{fingers.delete(e.pointerId);drag=undefined}
map.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(!drag||!e.isPrimary)return
  const d=Math.hypot(e.offsetX-drag[0],e.offsetY-drag[1]);drag=undefined
  const t=closest(e.offsetX,e.offsetY)
  if(d<5){inspect(cellAt(e.offsetX,e.offsetY));if(t){show(t);planner?.pick(t)}else draw()}
}
const hits=el('hits')
function search(){
  const q=query.value.trim()
  hits.replaceChildren();hits.hidden=!q
  if(!q)return
  const rank=(p:Town)=>p.name===q||p.id===q.toUpperCase()?0:(p.historical as string[]).includes(q)?1:2
  const matches=(runtimeSites??locations[current.map]).search(q).sort((a:Town,b:Town)=>rank(a)-rank(b))
  for(const match of matches.slice(0,18)){
    const t=currentSite(match.id)
    if(!t)continue
    const b=document.createElement('button')
    b.textContent=(supplies?.orders.cityName(t.id)??t.name)+'　·　'+t.type
    b.onclick=()=>{show(t,true);hits.hidden=true;query.value='';query.blur();planner?.pick(t)}
    hits.append(b)
  }
  if(!hits.childElementCount)hits.innerHTML='<span>本图未找到地点</span>'
}
query.oninput=query.onfocus=search
query.onkeydown=e=>{
  if(e.key==='Enter')hits.querySelector('button')?.click()
  if(e.key==='Escape'){hits.hidden=true;query.blur()}
}
document.addEventListener('pointerdown',e=>{if(!(e.target as Element).closest('.search'))hits.hidden=true})
const files=el('saves') as HTMLDialogElement
const notice=el('save-message')
const capture=()=>snapshot(supplies!.orders,{id:chosen.id,placeId:chosen.placeId,cx,cy,zoom,cover:cover.value,edges:boundaries.checked})
function refreshFiles(){
  for(const id of ['save-copy','export'])(el(id) as HTMLButtonElement).disabled=!clock
  try{
    const list=rows(localStorage)
    el('saved').replaceChildren(...list.map(row=>{
      const b=document.createElement('button')
      b.textContent='读取 · '+row.label
      b.onclick=()=>readFile(()=>restore(localStorage,row.key))
      return b
    }))
  }catch{notice.textContent='无法访问本地存档，可导入或导出文件。'}
}
let loading=0
async function readFile(read:()=>Promise<Awaited<ReturnType<typeof decode>>&{notes?:string[]}>){
  const ticket=++loading
  try{
    const {scenario,orders,camera,notes,hasView}=await read()
    if(!files.open||ticket!==loading)return
    ++revision
    install(scenario,true,orders)
    if(hasView){
      cover.value=camera.cover??'realm'
      boundaries.checked=camera.edges??true
      updateLegend()
      cx=camera.cx
      cy=camera.cy
      zoom=camera.zoom
    }
    const targetSite=currentSite(camera.id)
    if(targetSite)show(targetSite)
    if(notes?.length)notice.textContent=notes.join('、')+'。已退到同战役第 '+clock!.turn+' 回合。'
    else files.close()
    refreshFiles()
  }catch(error){notice.textContent=(error as Error).message}
}
const successor=el('successor') as HTMLSelectElement
el('inherit').onclick=()=>readFile(async()=>{
  const parent=capture()
  if(parent.map!==1029)throw Error('只可从四国战争继承')
  const scenario=await loadScenario(1096,openings[1].epoch,successor.value,parent.seed)
  const orders=createOrders(scenario,Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),undefined,parent.journal)
  const t=cityAt(1096,countryAt(1096,scenario.actor)!.seat)!
  const camera={id:t.id,placeId:t.placeId,cx:t.col,cy:t.row,zoom:1}
  await append(localStorage,parent)
  await append(localStorage,snapshot(orders,camera))
  return {scenario,orders,camera,hasView:true}
})
el('files').onclick=()=>{
  el('branch').hidden=!clock||current.map!==1029
  successor.replaceChildren(...source[1096].countries.filter(n=>current.actor==='GAU'||n.id===current.actor)
    .map(n=>new Option(n.name+(current.actor==='GAU'?'（高卢国库及资产挂账）':''),n.id)))
  ++loading
  notice.textContent=clock?'每次保存均创建新副本。读取前请先保存当前局。':'选择已有副本，或导入本机文件。'
  refreshFiles()
  files.showModal()
}
el('save-copy').onclick=async()=>{
  try{await append(localStorage,capture());refreshFiles();notice.textContent='副本已保存并核验。'}
  catch(e){notice.textContent='未保存，旧档保留。'+(e as Error).message}
}
el('export').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(capture())],{type:'application/json'}))
  link.download='泰拉：帝国时代_'+current.actor+'_T'+clock!.turn+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
const upload=el('import') as HTMLInputElement
upload.onchange=()=>{
  const file=upload.files?.[0]
  if(file)readFile(async()=>decode(await file.text()))
  upload.value=''
}
install(Object.freeze({...openings[0],actor:source[1029].countries[0].id,seed:0}))
new ResizeObserver(layout).observe(map)
