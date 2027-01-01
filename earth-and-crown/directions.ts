import atlas from './atlas.json' with {type:'json'}
import {routing,courierDrill} from './routes.mjs'
import {locations,authority,cityAt,type Scenario} from './scenario'
import {hexCenter,createGrid,createPlaceIndex} from './vendor/dot/map.mjs'
import type {Town} from './paint'

const el=(id:string)=>document.getElementById(id)!
const btn=(id:string)=>el(id) as HTMLButtonElement
const select=(id:string)=>el(id) as HTMLSelectElement
export function routePanel(scene:Scenario,grid:ReturnType<typeof createGrid>,chosen:Town,turn:()=>number|undefined,weatherRoads:()=>string[],focus:(pts:number[][])=>void,delta={},towns:Town[]=[]){
  const {map}=scene
  const index=towns.length?createPlaceIndex([...atlas[map].cities,...towns],map):locations[map],net=routing(map,index,grid,delta)
  const dialog=el('planner') as HTMLDialogElement,trace=btn('trace')
  const from=select('from'),to=select('to'),legs=el('legs')
  const name=(id:string)=>cityAt(map,id)?.name??index.get(id)!.name
  const byName=new Intl.Collator('zh-CN')
  const sites=[...atlas[map].cities,...towns].sort((a,b)=>byName.compare(a.name,b.name))
  const entries=sites.map(t=>new Option(t.name+' · '+t.id,t.id))
  from.replaceChildren(...entries)
  to.replaceChildren(...Array.from(from.options,x=>new Option(x.text,x.value)))
  from.value=chosen.id
  to.value=map===1029?'T1':'VIC01'
  let pending:HTMLSelectElement|undefined,points:number[][]=[]
  function erase(){trace.hidden=true;points=[];focus(points)}
  function highlight(path:number[][],title:string){
    points=path.map(p=>hexCenter(p[0],p[1]))
    trace.hidden=false;trace.textContent=title+'　›'
    dialog.close();focus(points)
  }
  const travel=select('travel')
  travel.value='road'
  let closures=net.initialState()
  let drill:ReturnType<typeof courierDrill>|undefined
  const simulation=turn()===undefined
  const purpose=select('purpose')
  purpose.replaceChildren(new Option('军用','military'),new Option('医疗 · 仅物资及伤员','medical'))
  if(simulation){
    purpose.prepend(new Option('只看地理距离','distance'))
    purpose.value='distance'
  }
  let demoTurn=0
  el('border-demo').hidden=!simulation||map!==1096
  btn('expiry').hidden=true
  function exitDemo(){
    demoTurn=0
    btn('expiry').hidden=true
    btn('lungmen').textContent='龙门边检演示'
  }
  btn('lungmen').onclick=()=>{
    if(demoTurn){
      exitDemo()
      purpose.value='distance'
    }else{
      demoTurn=1
      from.value='YEN15'
      to.value='YEN02'
      purpose.value='medical'
      travel.value='road'
      btn('expiry').hidden=false
      btn('expiry').textContent='模拟到期'
      btn('lungmen').textContent='退出演示'
    }
    erase();refresh()
  }
  btn('expiry').onclick=()=>{
    demoTurn=demoTurn===1?2:1
    btn('expiry').textContent=demoTurn===1?'模拟到期':'恢复演示许可'
    erase();refresh()
  }
  purpose.onchange=()=>{
    if(purpose.value==='distance')exitDemo()
    erase();refresh()
  }
  function access(){
    if(simulation&&purpose.value==='distance')return undefined
    const actor=demoTurn?'YEN':scene.actor
    const permits=demoTurn?[{map,actor,grantor:'LGD',site:'YEN02',purpose:'medical',permitUntil:1}]:[]
    const medical=purpose.value==='medical'
    return {actor,turn:demoTurn||turn()||1,purpose:medical?'medical':'military',cargo:medical?['med']:[],permits}
  }
  el('conditions').hidden=!simulation||!net.corridors.length
  const gateControls=new Map<string,HTMLInputElement>()
  function setGates(ids:string[],closed:boolean){
    for(const id of ids)closures=net.setClosure(closures,{kind:'gate',id,closed})
    erase()
    refresh()
  }
  for(const group of ['gates','passes'])el(group).replaceChildren()
  for(const id of net.stats().gates){
    const box=document.createElement('input'),label=document.createElement('label')
    box.type='checkbox';box.id='gate-'+id
    box.onchange=()=>setGates([id],box.checked)
    gateControls.set(id,box)
    label.append(box,id+' '+name(id))
    el(net.corridors.includes(id)?'gates':'passes').append(label)
  }
  for(const id of ['conditions','drill'])(el(id) as HTMLDetailsElement).open=false
  btn('seal-seven').onclick=()=>setGates(net.corridors,true)
  btn('reopen').onclick=()=>setGates([...gateControls.keys()],false)
  travel.onchange=()=>{erase();refresh()}
  function updateDrill(available:boolean){
    const status=drill?.status()
    el('drill').hidden=!simulation||travel.value==='foot'||purpose.value!=='distance'
    const stopped=status?.at===status?.to
    btn('dispatch').disabled=!!status||!available||from.value===to.value
    btn('next-leg').disabled=!status||stopped||!available
    btn('receive').disabled=!status||!stopped||!!status.received
    btn('clear-drill').disabled=!status
    for(const id of ['swap','pick-from','pick-to','example','from','to','travel','purpose','lungmen'])btn(id).disabled=!!status
    el('delivery').textContent=status
      ?'已走 '+status.travelled+' 格 · '+name(status.at)+' · '+(status.received?'已签收 1 件':stopped?'到站待签收':available?'在途 1 件':'封路待命 · 在途 1 件')
      :'装车后可改变道口状态，从当前站重新选路。'
  }
  btn('dispatch').onclick=()=>{drill=courierDrill(net,from.value,to.value,closures);refresh()}
  btn('next-leg').onclick=()=>{
    if(!drill?.advance(closures))return
    from.value=drill.status().at
    erase();refresh()
  }
  btn('receive').onclick=()=>{drill?.receive(to.value);refresh()}
  btn('clear-drill').onclick=()=>{drill=undefined;refresh()}
  function refresh(){
    const a=from.value,b=to.value
    const closed=new Set<string>(closures.closedGates)
    for(const [id,box] of gateControls)box.checked=closed.has(id)
    el('gate-summary').textContent=closed.size?'已关闭 '+closed.size+' 处':'全部开放'
    const request=access()
    const route=net.plan(a,b,{...closures,closedRoads:weatherRoads()},request)
    const checks=el('checks')
    checks.textContent=request?authority(map,request.actor)+' · 第 '+request.turn+' 回合':''
    if(demoTurn)checks.textContent+=' · 模拟龙门医疗许可有效至第 1 回合'
    function showDenials(){
      if(route.ok||!route.denials)return
      for(const issue of route.denials){
        const row=document.createElement('div')
        const where=issue.site?name(issue.site):issue.col+','+issue.row
        row.textContent=where+' · '+authority(map,issue.party)+' · '+issue.role+' · '+issue.reason
        checks.append(row)
      }
    }
    updateDrill(route.ok)
    const info=el('distance'),follow=btn('follow')
    legs.replaceChildren()
    follow.disabled=!route.ok
    follow.onclick=null
    if(travel.value==='foot'){
      const walk=net.walk(a,b,request)
      follow.disabled=!walk.ok
      if(!('turns' in walk)||!walk.steps||!walk.path){
        info.textContent='徒步不可达 · 请检查地表与通行权'
        showDenials()
        return
      }
      info.textContent=walk.distance+' 格 · 消耗 '+walk.cost+' 行动点 · 线列步兵 '+walk.turns.length+' 回合'
      const path=walk.path
      follow.onclick=()=>highlight(path,name(a)+' → '+name(b)+' · 徒步 '+walk.cost+' 点')
      const terrain=new Map<string,number>()
      for(const cell of walk.steps)terrain.set(cell.name,(terrain.get(cell.name)??0)+cell.cost)
      legs.textContent=Array.from(terrain,([label,cost])=>label+' '+cost+' 点').join(' · ')
      for(const [i,movement] of walk.turns.entries()){
        const line=document.createElement('button')
        const {start,end,spent,bank}=movement
        const detail=bank?'蓄力 '+bank+' 点':(end-start)+' 格 · 扣 '+spent+' 点'
        line.textContent='第 '+(i+1)+' 回合 · '+detail
        line.onclick=()=>highlight(path.slice(start,end+1),line.textContent!)
        legs.append(line)
      }
      return
    }
    if(!route.ok){
      info.textContent=route.reason==='UNKNOWN_PLACE'?'请先选择两处地点':'车队不可达 · 两地没有连通的陆路'
      if(route.reason==='NO_RIGHT'){
        info.textContent='车队不可达 · 无获准路线'
        showDenials()
      }
      if(closed.size)info.textContent+=' · 已封 '+[...closed].join('、')
      return
    }
    const title=name(a)+' → '+name(b)+' · '+route.distance+' 格'
    info.textContent=route.distance?route.distance+' 格 · 轻型车至少 '+route.rounds+' 回合 · 最低运力 '+route.bottleneck:'起终点相同 · 0 格'
    if(request)info.textContent+=' · 准予通行'
    follow.onclick=()=>highlight(route.path,title)
    for(const s of route.segments){
      const line=document.createElement('button'),detail=document.createElement('small')
      const part=name(s.from)+' → '+name(s.to)+' · '+s.length+' 格'
      line.textContent=part
      detail.textContent=s.roadId+' · 运力 '+s.capacity+' · '+s.through.map((id:string)=>authority(map,id)).join(' → ')
      line.append(detail);line.onclick=()=>highlight(s.path,part);legs.append(line)
    }
  }
  function open(){
    if(pending){pending=undefined;erase()}
    refresh();dialog.showModal()
  }
  function pick(t:Town){if(pending){exitDemo();pending.value=t.id;open()}}
  for(const target of [from,to]){
    target.onchange=()=>{exitDemo();erase();refresh()}
    btn('pick-'+target.id).onclick=()=>{
      pending=target;points=[];focus(points);dialog.close()
      trace.hidden=false;trace.textContent='点选或搜索'+(target===from?'起点':'终点')+' · 取消'
    }
  }
  btn('example').hidden=map!==1029
  btn('example').onclick=()=>{from.value='G4';to.value='T1';erase();refresh()}
  btn('swap').onclick=()=>{const id=to.value;to.value=from.value;from.value=id;erase();refresh()}
  btn('dismiss').onclick=()=>dialog.close()
  btn('erase').onclick=()=>{erase();dialog.close()}
  trace.onclick=open
  function paint(c:CanvasRenderingContext2D,l:number,t:number,s:number){
    if(!points.length)return
    c.save()
    c.lineCap='round';c.lineJoin='round'
    c.beginPath()
    for(const [x,y] of points)c.lineTo(l+x*s,t+y*s)
    c.lineWidth=7;c.strokeStyle='#ffffff';c.stroke()
    c.lineWidth=4;c.strokeStyle='#0c74d9';c.stroke()
    for(const [i,[x,y]] of [points[0],points[points.length-1]].entries()){
      c.beginPath();c.arc(l+x*s,t+y*s,9,0,2*Math.PI)
      c.fillStyle=i?'#dd6147':'#14738f';c.fill()
      c.lineWidth=3;c.strokeStyle='#ffffff';c.stroke()
    }
    c.restore()
  }
  function clear(){pending=undefined;erase()}
  return {open,paint,pick,clear}
}
