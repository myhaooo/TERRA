// Strategy console. Views come from the active player's authorities, not the map selection.
import {controls} from './departments.mjs'
import {refund} from './policy.mjs'
import army from './content/v7/forces.json' with {type:'json'}

const routes=[
  ['军事指挥',{formation:'编制与驻地',forces:'军械与训练',maneuver:'军令',logistics:'补给与卫勤',combat:'交战',aviation:'低空',towers:'塔网',purchase:'采购'}],
  ['人事任免',{appointments:'军官档案',officers:'任免名册',formation:'编制与驻地'}],
  ['国家路线与行政',{tree:'国策树',focus:'基础路线',policy:'国内政策',council:'政治点与议事'}],
  ['科研中心',{research:'通用科技',national:'国家专研'}],
  ['外交事务',{foreign:'双边关系',bargain:'外交博弈',war:'同盟与战争'}],
  ['经济事务',{budget:'财政与债券',market:'市场价格',trade:'贸易',people:'迁徙安置',gather:'采集诊疗',build:'建设',produce:'工厂排产',purchase:'采购'}],
  ['事件与记录',{events:'事件与决策',historic:'历史与海岸',review:'阶段评定'}]
]
const names={
  laborBP:'劳动力',stability:'稳定',infectionStress:'感染压力',recoveryBP:'救护',monthlyCash:'月收支',taxBP:'税率',
  tariffBP:'关税',goodwill:'信誉',tradeRiskBP:'贸易风险',civilIPBP:'民用工时',milIPBP:'军用工时',foodYield:'粮食',
  mineBP:'采矿',pp:'政治点',monthlyPP:'月政治点',heat:'供暖',intel:'情报',repair:'维修',steel:'钢铁',food:'粮食',
  energy:'能源',med:'医疗',supply:'军需',water:'水源',study:'研究',forecast:'预警',credit:'信用',guardNeed:'卫戍需求',
  justice:'公正',beds:'床位',rescue:'救助',reserve:'预备',tradeLicense:'商照',autonomy:'自治',mandate:'授权',shelter:'安置',
  mobilizeBP:'动员',upkeepBP:'维护',winterCostBP:'冬季消耗',researchBP:'科研',debtRateBP:'债息',railCapacity:'铁路容量',
  repairBP:'维修',housing:'住房',towerPowerBP:'塔网供能',desertCapacity:'荒漠运量',taxLeakBP:'漏税',surveyTurns:'测量耗时',
  intelAge:'情报时效',jointTurns:'联合行动'
}
const sum=(xs,k)=>xs.reduce((n,x)=>n+x[k],0)
const num=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:2})
const unit=id=>army.units.find(u=>u.id===id)?.name??id
const rank=id=>id==='deputy'?'副官':'主官'
const describe=effects=>Object.entries(effects).map(([k,n])=>
  (names[k]??k)+' '+(n>0?'+':'')+(k.endsWith('BP')?num(n/100)+'%':num(n))).join('  ·  ')
function add(parent,tag,cls='',text=''){
  const n=document.createElement(tag)
  if(cls)n.className=cls
  if(text!==undefined)n.textContent=text
  parent.append(n)
  return n
}
const div=(p,cls)=>add(p,'div',cls)
const heading=(p,text)=>add(p,'h3','act-heading',text)
const note=(p,text)=>add(p,'p','act-note',text)
const sub=(p,text)=>add(p,'small','act-sub',text)
const badge=(p,text,tone='')=>add(p,'span','act-badge '+tone,text)
function btn(p,text,run,cls='',disabled=false,key){
  const b=add(p,'button','act-btn '+cls,text)
  b.type='button'
  if(key)b.dataset.action=key
  b.disabled=!!disabled
  b.onclick=()=>{if(!b.disabled&&b.isConnected)run()}
  return b
}
function select(p,title,items,value,change){
  const field=add(p,'select','act-select')
  field.setAttribute('aria-label',title)
  for(const [id,name,disabled] of items){
    const opt=new Option(name,id)
    opt.disabled=!!disabled
    field.add(opt)
  }
  if(value!=null)field.value=value
  if(change)field.onchange=()=>change(field.value)
  return field
}
function stats(p,rows){
  const box=div(p,'act-stats')
  for(const [label,value] of rows){
    const cell=div(box,'act-stat')
    sub(cell,label)
    add(cell,'strong','',String(value))
  }
}
function progress(p,value,max){
  const bar=add(p,'progress','act-progress')
  bar.setAttribute('aria-label','国策进度')
  bar.max=Math.max(max,1)
  bar.value=value
}
function line(p,left,right,tone=''){
  const row=div(p,'act-line')
  add(row,'span','',left)
  add(row,'strong',tone,right)
  return row
}
function entry(p,name,meta,active,fn,key){
  const b=btn(p,'',fn,'act-entry',false,key)
  add(b,'strong','',name)
  sub(b,meta)
  b.setAttribute('aria-pressed',String(active))
  return b
}
function chips(p,items){
  for(const [name,fn] of items)btn(p,name,fn,'act-link')
}

// Keep the select as the single source of navigation for the toolbar and the book.
export function actionPanels({body,tabs,mode,citySelect,orders,label,send,render,choices}){
  const screens={tree,formation,appointments}
  let observer
  function observe(element,draw){
    observer=new ResizeObserver(draw)
    observer.observe(element)
  }
  function switchTo(next){
    mode.value=next
    mode.dispatchEvent(new Event('change'))
  }
  function clear(){
    observer?.disconnect()
    tabs.replaceChildren()
  }
  function show(city,accounts,{turn,locked,crisis}){
    const route=routes.find(([,links])=>Object.hasOwn(links,mode.value))
    if(!route)return
    const [title,links]=route
    tabs.setAttribute('role','group')
    tabs.setAttribute('aria-label',title)
    for(const [id,text] of Object.entries(links)){
      const tab=btn(tabs,text,()=>switchTo(id),'act-tab',crisis&&id!=='events','tab-'+id)
      tab.setAttribute('aria-pressed',String(mode.value===id))
      tab.setAttribute('aria-controls',body.id)
    }
    const screen=screens[mode.value]
    if(!screen)return
    function issue(parent,text,domain,action,values,blocked){
      const {execute}=controls({send,city},domain)
      const id=domain==='focus'?(action==='start'?'focus-'+values.id:'stop-focus'):action+'-'+values.id
      const b=btn(parent,text,()=>execute(action,values),'act-primary',locked||blocked,id)
      b.id=id
    }
    const canChoose=id=>!!accounts.rows[id]?.workforce
    function chooseCity(id){
      if(!canChoose(id)||citySelect.value===id)return
      citySelect.value=id
      citySelect.dispatchEvent(new Event('change'))
    }
    screen({body,city,turn,label,state:choices,render,observe,switchTo,issue,chooseCity,canChoose,
      view:(domain,query)=>orders.economy(city,domain,query)})
    if(locked)note(body,'本回合已锁定，请推进回合后操作。')
  }
  return {show,clear}
}

// Derive levels from the data. Alternatives and hard dependencies are distinct.
export function focusLevels(rows){
  const lookup=new Map(rows.map(r=>[r.id,r]))
  const depths=new Map(),visiting=new Set(),levels=[]
  function depth(id){
    if(depths.has(id))return depths.get(id)
    if(visiting.has(id)||!lookup.has(id))throw Error('国策依赖不完整')
    visiting.add(id)
    const row=lookup.get(id)
    const n=1+Math.max(-1,...[...row.allOf,...row.anyOf].map(depth))
    visiting.delete(id)
    depths.set(id,n)
    return n
  }
  for(const row of rows)(levels[depth(row.id)]??=[]).push(row)
  return levels
}
function tree(ui){
  const {body,view,state,render}=ui
  const model=view('focus',{catalog:'v10'})
  const {pp,current,reports,rows}=model
  const byId=new Map(rows.map(r=>[r.id,r]))
  const selected=byId.get(state.focus)??byId.get(current?.id)??rows.find(x=>!x.reason)??rows[0]
  if(!selected)return note(body,'本剧本无可查看的国策。')
  const selectNode=id=>{state.focus=id;render()}
  const explain=msg=>rows.reduce((s,r)=>s.replaceAll(r.id,r.name),msg)
  const running=current&&byId.get(current.id)
  const status=r=>r===running?'推行中':r.reason==='已完成'?'已完成':r.binding==='UNBOUND'?'未绑定':!r.reason?'可推行':r.reason.startsWith('互斥')?'互斥':
    r.reason==='国策槽已占用'?'等待空槽':r.reason==='政治点不足'?'点数不足':'待解锁'
  if(rows.some(r=>r.branch))return catalogTree(ui,model,{byId,selected,explain,running,status})
  stats(body,[['政治点',pp+' / 200'],['已完成',rows.filter(r=>status(r)==='已完成').length+' / '+rows.length],
    ['国策槽',running?.name??'空闲'],['预计完成',running?(current.reason?'暂缓':'第 '+current.end+' 回合'):'—']])
  const wrap=div(body,'act-two')
  const tree=div(wrap,'act-graph')
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('aria-hidden','true')
  tree.append(svg)
  const nodes=new Map()
  for(const level of focusLevels(rows)){
    const band=div(tree,'act-level')
    for(const r of level){
      const chosen=r.id===selected.id
      const node=btn(band,'',()=>selectNode(r.id),'act-node',false,'node-'+r.id)
      nodes.set(r.id,node)
      node.setAttribute('aria-pressed',String(chosen))
      node.dataset.phase=status(r)
      add(node,'strong','',r.name)
      sub(node,status(r)+' · '+r.pp+' 点 / '+r.turns+' 回合')
    }
  }
  ui.observe(tree,()=>drawLinks(svg,rows,nodes,selected))
  sub(tree,'实线需全部完成，虚线任选一项。')
  const info=div(wrap,'act-card act-detail')
  const r=selected
  badge(info,status(r),r.reason&&r!==running?'':'positive')
  heading(info,r.name)
  note(info,r.description)
  line(info,'启动消耗',r.pp+' 政治点')
  line(info,'推行周期',r.turns+' 回合')
  line(info,'最早年份',r.minYear+' 年')
  for(const [key,title] of [['allOf','全部前置'],['anyOf','任一前置'],['exclusive','互斥路线']]){
    if(!r[key].length)continue
    const linked=div(info,'act-row')
    sub(linked,title)
    chips(linked,r[key].map(id=>[byId.get(id).name,()=>selectNode(id)]))
  }
  if(Object.keys(r.effects).length)note(info,'完成效果 · '+describe(r.effects))
  if(Object.keys(r.onComplete).length)note(info,'完成时交付 · '+describe(r.onComplete))
  focusCommand(ui,info,r,model,explain)
  focusReports(body,reports,byId)
}
function drawLinks(svg,rows,nodes,selected,edges){
  const fragment=document.createDocumentFragment()
  const local=new Set(rows.map(r=>r.id))
  for(const r of rows)for(const dep of [...r.allOf,...r.anyOf]){
    if(!local.has(dep))continue // Other branches are reached via the prerequisite links.
    const a=nodes.get(dep),b=nodes.get(r.id)
    const x=a.offsetLeft+a.offsetWidth/2,y=a.offsetTop+a.offsetHeight
    const u=b.offsetLeft+b.offsetWidth/2,v=b.offsetTop
    const path=document.createElementNS(svg.namespaceURI,'path')
    path.setAttribute('d','M'+x+' '+y+' V'+(v+y)/2+' H'+u+' V'+v)
    path.setAttribute('stroke',selected?.id===r.id||dep===selected?.id?'#0677c8':'#9db9cf')
    if(r.anyOf.includes(dep))path.setAttribute('stroke-dasharray','4 3')
    fragment.append(path)
    if(edges)for(const id of [dep,r.id]){
      if(!edges.has(id))edges.set(id,[])
      edges.get(id).push(path)
    }
  }
  svg.replaceChildren(fragment)
}
function focusCommand({turn,issue},info,r,{pp,current},explain){
  if(r.id===current?.id){
    const elapsed=current.progress??turn-current.start
    progress(info,elapsed,r.turns)
    const charter=current.progress!=null
    const remaining=charter?r.turns-elapsed:current.end-turn
    note(info,current.reason?explain(current.reason):'剩余 '+Math.max(0,remaining)+' 回合')
    const credit=charter?refund({cost:current.cost,start:0,end:r.turns},elapsed):refund(current,turn)
    const back=Math.max(0,Math.min(200-pp,credit))
    const budget=charter?' · 预算 '+(Math.floor(current.budget*(r.turns-elapsed)/r.turns)/100).toFixed(2):''
    issue(info,'撤回 · 返还 '+back+' 点'+budget,'focus','cancel',{id:r.id})
  }else if(r.reason!=='已完成'){
    const unbound=r.binding==='UNBOUND'
    if(r.reason||unbound)add(info,'small','act-sub focus-reason',explain(r.reason||'未绑定执行条件'))
    issue(info,unbound?'未绑定 · 暂不可推行':'推行国策 · '+r.pp+' 点','focus','start',{id:r.id},unbound||r.reason)
  }
}
function focusReports(body,reports,byId){
  if(reports.length)heading(body,'已完成的国策')
  for(const report of reports.slice().reverse()){
    const card=div(body,'act-card')
    line(card,byId.get(report.id)?.name??report.id,'第 '+report.turn+' 回合')
    if(report.summary){
      note(card,report.summary)
      sub(card,report.city+' · 实付 '+report.paid+' 点 · 预算 '+(report.budget/100).toFixed(2)+' · 工时 '+num(report.workerTurns)+' 人回合')
    }else note(card,'实付 '+report.paid+' 点 · '+(report.applied?describe(report.applied):'返还 '+report.credited+' 点'))
    for(const d of report.deliveries)sub(card,(names[d.key]??d.key)+' '+d.n+' · '+d.status)
  }
}

// Keep the national order and progress controls shared with the original tree.
// Search, expansion and zoom live only in the current book, never in a save.
const roles={
  admin:'行政',factory:'工厂',extract:'采矿',farm:'农业',research:'科研',service:'服务',build:'建设',trade:'贸易'
}
const branchId=r=>r.branch||'LEGACY'
const branchTitle=r=>r.branchName||'帝国主线'
const shortTitle=r=>r.name.split('・').at(-1)
function symbol(parent,id='ico-policy'){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  const use=document.createElementNS(svg.namespaceURI,'use')
  svg.setAttribute('class','terra-icon')
  svg.setAttribute('aria-hidden','true')
  use.setAttribute('href','#'+id)
  svg.append(use)
  parent.prepend(svg)
}
function criterionText(c){
  if(!c)return ''
  if(c.kind==='actual_receipt')return '实际回执至少 '+c.minimum+' 份'
  if(c.kind==='consecutive_periods')return '连续 '+c.minimum+' 个结算周期'
  if(c.kind==='quarterly_actual')return '至少 '+c.minimum+' 次季度实绩'
  if(c.kind==='relative_delta_proposal_bp')return '建议相对变化 '+num(c.target/100)+'%，上限 '+num(c.cap/100)+'%'+
    (c.onlyOnActualEligibleActivity?'，仅计实际发生的合格活动':'')
  return ''
}
function catalogTree(ui,model,{byId,selected,explain,running,status}){
  const {body,state,city,label}=ui
  const {rows,reports,review=[],current,pp}=model
  const ready=rows.filter(r=>status(r)==='可推行')
  const completed=rows.filter(r=>status(r)==='已完成').length
  const added=rows.filter(r=>r.branch).length
  const unbound=rows.filter(r=>r.binding==='UNBOUND').length
  const priority=running?[running]:ready.slice(0,5)
  const levels=focusLevels(rows)
  const mode=document.body.classList.contains('advanced')
  const prefs=state.catalog??={zoom:100,open:new Set(),folded:new Set(),query:''}
  if(prefs.mode!==mode){prefs.advanced=prefs.mode=mode}
  if(state.focus&&state.focus!==prefs.selected&&byId.has(state.focus)){
    prefs.all=true
    prefs.query=''
    prefs.hideDone=false
  }
  const panel=div(body,'focus-catalog')
  const top=div(panel,'focus-overview')
  const title=div(top,'focus-counts')
  symbol(title)
  const head=div(title,'')
  add(head,'strong','','高卢国策 · '+rows.length+' 项')
  sub(head,'原版 '+(rows.length-added)+' ＋ 新增 '+added)
  for(const [k,v] of [['政治点',pp+' / 200'],['已完成',completed+' / '+rows.length],['已绑定 / 未绑定',(rows.length-unbound)+' / '+unbound]]){
    const cell=div(top,'focus-stat')
    sub(cell,k)
    add(cell,'strong','',v)
  }
  if(running){
    const now=btn(top,'',()=>locate(running),'focus-running')
    sub(now,current.reason?'国策暂缓':'推行至第 '+current.end+' 回合')
    add(now,'strong','',shortTitle(running))
  }else{
    const slot=div(top,'focus-stat')
    sub(slot,'国策槽')
    add(slot,'strong','','空闲')
  }
  function tool(parent,id,text,run,cls=''){
    const b=btn(parent,text,run,cls)
    b.id='focus-'+id
    return b
  }
  const pressed=(b,on)=>b.setAttribute('aria-pressed',String(!!on))
  const toolbar=div(panel,'focus-tools')
  const views=div(toolbar,'focus-views')
  const quick=tool(views,'priority','当前优先',()=>switchView(false))
  const all=tool(views,'all','完整国策树',()=>switchView(true))
  const field=div(toolbar,'focus-find')
  symbol(field,'ico-search')
  const input=add(field,'input')
  input.id='focus-search'
  input.type='search'
  input.placeholder='搜索国策、分支或 ID'
  input.setAttribute('aria-label',input.placeholder)
  input.value=prefs.query
  input.oninput=()=>{prefs.query=input.value;refresh()}
  const advanced=tool(toolbar,'advanced','进阶详情',()=>{
    prefs.advanced=!prefs.advanced
    inspect()
  })
  const zoom=div(toolbar,'focus-zoom')
  const out=tool(zoom,'zoom-out','−',()=>scale(-20))
  const amount=tool(zoom,'zoom-reset','',()=>scale(100-prefs.zoom))
  const into=tool(zoom,'zoom-in','＋',()=>scale(20))
  for(const [b,description] of [[out,'缩小国策树'],[amount,'恢复原始大小'],[into,'放大国策树']]){
    b.title=description
    b.setAttribute('aria-label',description)
  }
  const wrap=div(panel,'act-two focus-layout')
  const left=div(wrap,'focus-directory')
  const tools=div(left,'focus-options')
  const summary=add(tools,'span')
  summary.setAttribute('role','status')
  const hide=tool(tools,'completed','隐藏已完成',()=>{
    prefs.hideDone=!prefs.hideDone
    refresh()
  })
  const expand=tool(tools,'expand','',()=>{
    const collapsed=[...list.querySelectorAll('details')].some(d=>!d.open)
    for(const d of list.querySelectorAll('details'))d.open=collapsed
    saveFolders()
  })
  const scroll=div(left,'focus-scroll')
  const list=div(scroll,'focus-results')
  const info=div(wrap,'act-card act-detail focus-inspector')
  info.id='focus-detail'
  const nodes=new Map(),edges=new Map()
  const graphs=[]
  let shown=[]
  function scale(step){
    prefs.zoom=Math.max(80,Math.min(160,prefs.zoom+step))
    list.style.setProperty('--focus-scale',prefs.zoom+'%')
    amount.textContent=prefs.zoom+'%'
    out.disabled=prefs.zoom===80
    into.disabled=prefs.zoom===160
  }
  function switchView(full){
    prefs.all=full
    prefs.query=input.value=''
    refresh(full)
  }
  function locate(r){
    selected=r
    prefs.hideDone=false
    switchView(true)
    nodes.get(r.id)?.focus({preventScroll:true})
  }
  function selectRow(r){
    selected=r
    inspect()
    if(window.matchMedia('(max-width:760px)').matches)info.scrollIntoView({block:'nearest'})
  }
  function makeNode(parent,r,card){
    const b=btn(parent,'',()=>selectRow(r),'act-node'+(card?' focus-choice':''),false,'node-'+r.id)
    nodes.set(r.id,b)
    pressed(b,r===selected)
    b.dataset.phase=status(r)
    b.dataset.binding=r.binding??'BOUND'
    b.setAttribute('aria-controls',info.id)
    b.setAttribute('aria-label',r.name+' · '+status(r)+' · '+r.pp+' 点 / '+r.turns+' 回合')
    b.title=r.id
    const payment=r.pp+' 点 / '+r.turns+' 回合'
    if(card){
      symbol(b,r.iconId)
      const description=add(b,'span','focus-topic')
      add(description,'strong','',r.name)
      sub(description,branchTitle(r)+' · '+(prefs.query?r.id:payment))
      add(b,'span','focus-phase',status(r))
    }else{
      if(r.stage)sub(b,r.stage+' · '+r.phase)
      add(b,'strong','',shortTitle(r))
      sub(b,status(r)+' · '+payment)
    }
  }
  function folder(parent,attribute,key,title,open){
    const d=add(parent,'details')
    d.dataset[attribute]=key
    add(d,'summary','',title)
    d.open=open
    d.ontoggle=()=>{if(d.isConnected)saveFolders()}
    return d
  }
  function saveFolders(){
    const folders=list.querySelectorAll('details')
    for(const d of folders){
      if(d.dataset.era){
        if(d.open)prefs.folded.delete(d.dataset.era)
        else prefs.folded.add(d.dataset.era)
      }else{
        const key=d.parentElement.dataset.era+'-'+d.dataset.branch
        if(d.open)prefs.open.add(key)
        else prefs.open.delete(key)
      }
    }
    expand.textContent=[...folders].some(d=>!d.open)?'全部展开':'全部折叠'
  }
  function draw(){
    edges.clear()
    for(const {svg,items} of graphs){
      if(svg.parentElement.offsetWidth)drawLinks(svg,items,nodes,selected,edges)
    }
  }
  function treeRows(){
    const years=new Map()
    for(const r of shown){
      const year=String(r.minYear)
      if(!years.has(year))years.set(year,new Map())
      const groups=years.get(year)
      if(!groups.has(branchId(r)))groups.set(branchId(r),[])
      groups.get(branchId(r)).push(r)
    }
    for(const [year,groups] of years){
      const era=folder(list,'era',year,year+' 年 · '+[...groups.values()].flat().length+' 项',!prefs.folded.has(year))
      sub(era.firstElementChild,'实线全部完成 · 虚线任选其一')
      for(const [key,items] of groups){
        const first=items[0]
        const branch=folder(era,'branch',key,'',prefs.open.has(year+'-'+key))
        const bar=branch.firstElementChild
        symbol(bar,rows.find(r=>branchId(r)===key).iconId)
        const text=add(bar,'span','focus-topic')
        add(text,'strong','',branchTitle(first))
        if(first.branch)sub(text,first.name.split('・')[0])
        sub(bar,items.length+' 项')
        const group=new Set(items)
        const sources=new Set(items.flatMap(r=>[...r.allOf,...r.anyOf]).map(id=>byId.get(id)).filter(r=>!group.has(r)))
        if(sources.size){
          const links=div(branch,'act-row focus-sources')
          sub(links,'关联前置')
          chips(links,[...sources].map(r=>[r.name,()=>locate(r)]))
        }
        const graph=div(branch,'act-graph')
        const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
        svg.setAttribute('aria-hidden','true')
        graph.append(svg)
        graphs.push({svg,items})
        for(const level of levels){
          const members=level.filter(r=>group.has(r))
          if(!members.length)continue
          const band=div(graph,'act-level')
          for(const r of members)makeNode(band,r,false)
        }
      }
    }
    saveFolders()
  }
  function refresh(reveal=false){
    const q=prefs.query.trim().toLowerCase()
    const full=prefs.all&&!q
    pressed(quick,!full&&!q)
    pressed(all,full)
    pressed(hide,prefs.hideDone)
    hide.hidden=!full&&!q
    expand.hidden=!full
    shown=q?rows.filter(r=>[r.name,r.id,branchTitle(r)].some(s=>s.toLowerCase().includes(q))):full?rows:priority
    if(prefs.hideDone)shown=shown.filter(r=>r.reason!=='已完成')
    selected=shown.find(r=>r.id.toLowerCase()===q)??(shown.includes(selected)?selected:shown[0])
    summary.textContent=q?'找到 '+shown.length+' 项':full?'显示 '+shown.length+' / '+rows.length+' 项':
      running?'正在推行 · 单槽':'可推行 '+ready.length+' 项'+(ready.length>5?' · 优先显示 5 项':' · 单槽')
    list.replaceChildren()
    nodes.clear()
    edges.clear()
    graphs.length=0
    if(!shown.length){
      note(list,q?'未找到匹配国策，请更换关键词或检查筛选条件。':full?'当前筛选下没有国策。':'本回合暂无可推行国策。')
    }else if(full){
      if(reveal){
        prefs.folded.delete(String(selected.minYear))
        prefs.open.add(selected.minYear+'-'+branchId(selected))
      }
      treeRows()
      draw()
    }else{
      for(const r of shown)makeNode(list,r,true)
    }
    inspect()
    scroll.scrollTop=0
    if(full&&reveal&&selected){
      const b=nodes.get(selected.id)
      if(b.getBoundingClientRect().bottom>scroll.getBoundingClientRect().bottom){
        scroll.scrollTop=b.getBoundingClientRect().top-scroll.getBoundingClientRect().top-scroll.clientHeight/2
      }
    }
  }
  function inspect(){
    pressed(advanced,prefs.advanced)
    info.replaceChildren()
    if(!selected){
      note(info,'展开完整国策树，查看启动条件和互斥路线。')
      btn(info,'查看完整国策树',()=>{prefs.hideDone=false;switchView(true)},'act-secondary')
      return
    }
    const r=selected
    // Selection changes only a few strokes. Geometry follows list resizes.
    if(nodes.has(prefs.selected))pressed(nodes.get(prefs.selected),false)
    pressed(nodes.get(r.id),true)
    for(const path of edges.get(prefs.selected)??[])path.setAttribute('stroke','#9db9cf')
    for(const path of edges.get(r.id)??[])path.setAttribute('stroke','#0677c8')
    state.focus=prefs.selected=r.id
    const tags=div(info,'focus-tags')
    badge(tags,status(r),r.reason&&r!==running?'':'positive')
    sub(tags,[branchTitle(r),r.phase].filter(Boolean).join(' · '))
    if(!prefs.all||prefs.query)btn(tags,'查看路线',()=>locate(r),'act-link')
    heading(info,r.name)
    if(prefs.advanced)sub(info,r.id+' · '+r.minYear+' 年起')
    const proposal=r.binding==='UNBOUND'
    const summary=r.branch?r.implementation:r.description
    if(!proposal&&summary)note(info,summary)
    line(info,'推行周期',r.turns+' 回合 · '+r.pp+' 政治点')
    if(r.branch){
      const costs=Object.entries(r.budget).map(([k,n])=>(({cash:'资金',timber:'木材'})[k]??names[k]??k)+' '+num(n))
      line(info,proposal?'设计预算':'预算',costs.join(' · ')||'无')
      line(info,(roles[r.role]??'')+'岗位 / 持续月支出',num(r.workers)+' 人 / '+num(r.monthly))
      if(!proposal&&r.reason!=='已完成')sub(info,'办理账户 · '+label(r===running?current.city??city:city))
      if(r.cost)note(info,'设计代价 · '+r.cost)
    }
    if(Object.keys(r.effects).length)note(info,'完成效果 · '+describe(r.effects))
    if(Object.keys(r.onComplete).length)note(info,'完成时交付 · '+describe(r.onComplete))
    focusCommand(ui,info,r,model,explain)
    if(!prefs.advanced)return
    const deps=div(info,'focus-extra')
    const next=rows.filter(x=>x.allOf.includes(r.id)||x.anyOf.includes(r.id)).map(x=>x.id)
    for(const [ids,title] of [[r.allOf,'全部前置'],[r.anyOf,'任一前置'],[r.exclusive,'互斥路线'],[next,'后续国策']]){
      const links=div(deps,'act-row')
      sub(links,title)
      if(!ids.length)sub(links,'无')
      chips(links,ids.map(id=>[byId.get(id).name,()=>locate(byId.get(id))]))
    }
    if(r.branch){
      heading(deps,proposal?'设计方案 · 尚未绑定':'设计目标与验收')
      for(const [k,v] of [['启动条件',r.requirement],['行动',r.action],['预期结果',r.result],['验收指标',[r.metric,criterionText(r.criterion)].filter(Boolean).join(' · ')]]){
        if(!v)continue
        const item=div(deps,'focus-spec')
        sub(item,k)
        add(item,'span','',v)
      }
    }
  }
  scale(0)
  refresh(prefs.all)
  ui.observe(list,draw)
  if(review.length){
    const ledger=add(panel,'details','focus-receipts')
    ledger.open=true
    add(ledger,'summary','','制度运行与履约 · '+review.length)
    for(const row of review)note(ledger,row)
  }
  if(reports.length){
    const ledger=add(panel,'details','focus-receipts')
    add(ledger,'summary','','完成回执 · '+reports.length)
    focusReports(ledger,reports,byId)
  }
}

function formation({body,view,city,label,state,render,switchTo,chooseCity,canChoose}){
  const {groups,spare,training}=view('forces')
  const officers=view('officers')
  const living=groups.flatMap(g=>g.units.filter(u=>u.hp>0))
  stats(body,[['作战编组',num(groups.length)],['在编人员',num(sum(living,'people'))],['本城待编',num(spare)],['训练中',num(training.filter(t=>!t.done).length)]])
  if(!groups.length)return note(body,'暂无可调度编组。')
  const g=groups.find(g=>g.id===state.group)??groups.find(g=>g.at===city)??groups[0]
  const wrap=div(body,'act-two act-roster'),nav=div(wrap,'act-list')
  for(const item of groups){
    const units=item.units.filter(u=>u.hp>0)
    entry(nav,item.id+'　'+(item.at?label(item.at):'行军中'),units.length+' 支部队 · '+num(sum(units,'people'))+' 人',item===g,
      ()=>{state.group=item.id;render()},'group-'+item.id)
  }
  const info=div(wrap,'act-card')
  const loc=g.at?label(g.at):'在途'
  line(info,g.id+' · '+loc,'疲劳 '+num(g.fatigue))
  for(const id of ['chief','deputy']){
    const o=officers.rows.find(o=>o.group===g.id&&o.roleId===id)
    line(info,rank(id),o?o.name+(o.ready>officers.turn?' · 交接中':''):'空缺')
  }
  const actions=div(info,'act-row')
  btn(actions,'任免军官',()=>{
    state.group=g.id
    state.role=state.officer=undefined
    switchTo('appointments')
  },'act-secondary')
  btn(actions,'下达军令',()=>{state.march=g.id;switchTo('maneuver')},'act-secondary')
  if(g.at&&canChoose(g.at))btn(actions,'驻地训练与军械',()=>{chooseCity(g.at);switchTo('forces')},'act-secondary')
  else sub(info,g.at?'此驻地无本国城市账户，无法在此训练。':'编组行军中，抵达驻地后可训练。')
  const units=g.units.filter(u=>!u.retired)
  heading(info,'所属部队')
  if(!units.length)note(info,'尚无编入单位，可在驻地训练。')
  for(const u of units){
    const card=div(info,'act-unit')
    line(card,unit(u.type),num(u.people)+' 人')
    sub(card,'战力 '+num(u.hp)+' · 士气 '+num(u.morale)+' · 军需 '+num(u.supply))
  }
}

function appointments({body,view,city,label,state,render,issue,switchTo}){
  const {rows,turn}=view('officers')
  const {groups}=view('forces')
  const focuses=new Map(view('focus').rows.map(f=>[f.id,f.name]))
  const g=groups.find(g=>g.id===state.group)??groups.find(g=>g.at===city)??groups[0]
  if(!g)return note(body,'暂无可任职的编组。')
  const eligible=rows.filter(o=>o.available&&!o.group)
  const picks=div(body,'act-row')
  sub(picks,'任职编组')
  select(picks,'任职编组',groups.map(t=>[t.id,t.id+' · '+(t.at?label(t.at):'在途')]),g.id,id=>{
    state.group=id
    state.role=state.officer=undefined
    render()
  })
  badge(picks,'可任命 '+eligible.length+' / '+rows.length)
  const slots=div(body,'act-slots')
  const roles=['chief','deputy']
  const occupant=role=>rows.find(o=>o.group===g.id&&o.roleId===role)
  const role=state.role??roles.find(k=>!occupant(k))??'chief'
  for(const k of roles){
    const current=occupant(k)
    entry(slots,rank(k)+'　'+(current?.name??'空缺'),k==='chief'?'按指挥能力统率部队':'技能效果减半',k===role,()=>{
      state.role=k;state.officer=current?.id??eligible[0]?.id;render()
    },'post-'+k)
  }
  const detail=o=>o.injuredUntil>=turn?'伤停至第 '+o.injuredUntil+' 回合':
    o.ready>turn?'交接至第 '+o.ready+' 回合':o.group?o.group+' · '+rank(o.roleId):o.available?'可任命':'需 '+(focuses.get(o.unlock)??o.unlock)
  const selected=rows.find(o=>o.id===state.officer)??occupant(role)??eligible[0]??rows[0]
  state.role=role
  state.officer=selected?.id
  if(!selected)return note(body,'本年无在册军官。')
  const wrap=div(body,'act-two act-roster'),nav=div(wrap,'act-list')
  for(const o of rows)entry(nav,o.name+'　'+o.role,detail(o),o===selected,()=>{state.officer=o.id;render()},'officer-'+o.id)
  const info=div(wrap,'act-card act-detail')
  const o=selected
  badge(info,detail(o),o.available&&!o.group?'positive':'')
  heading(info,o.name+' · '+o.organization)
  note(info,o.bio)
  stats(info,[['指挥',o.command],['筹划',o.planning],['后勤',o.logistics]])
  line(info,'等级 '+o.level,'经验 '+o.xp)
  note(info,'擅长 · '+o.specialties.map(unit).join('、'))
  note(info,o.skill.name+' · '+o.skill.text)
  if(o.cooldown>turn)sub(info,'冷却至第 '+o.cooldown+' 回合')
  if(o.group){
    sub(info,'免职后需交接一回合，不能同时兼任其他席位。')
    issue(info,'免去 '+o.group+' '+rank(o.roleId),'officers','recall',{group:o.group,id:o.id})
  }else{
    const busy=occupant(role)
    if(!o.available&&o.ready<=turn&&!(o.injuredUntil>=turn)&&focuses.has(o.unlock)){
      btn(info,'查看解锁国策 · '+focuses.get(o.unlock),()=>{state.focus=o.unlock;switchTo('tree')},'act-link')
    }
    sub(info,busy?busy.name+' 已任职，须先免职。':!o.available?detail(o):'任命后于第 '+(turn+1)+' 回合到岗。')
    issue(info,'任命为 '+g.id+' '+rank(role),'officers','appoint',{group:g.id,roleId:role,id:o.id},!o.available||busy)
  }
}
