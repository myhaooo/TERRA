import {reference,needsMap,sitePlan} from './scene-review.mjs'
import {table} from './events.mjs'
import sprite from './visual/terra_icons_bridge.svg?raw'
import first from './visual/panoramas.webp?inline'
import second from './visual/landscapes.webp?inline'
import scenes from './visual/covers.json' with {type:'json'}
import {displayName,displayText} from './place-names.mjs'
import {candidates,options} from './relocation.mjs'
import {createOrders} from './warehouse.mjs'
import {engraving,pigments} from './paint'
const el=id=>document.getElementById(id)
const txt=(id,v)=>{el(id).textContent=v}
const num=v=>v?.toLocaleString('zh-CN',{maximumFractionDigits:1})??'—'
const icon=name=>'<svg class="terra-icon" aria-hidden="true"><use href="#ico-'+name+'"/></svg>'
function add(p,tag,text='',cls=''){
  const e=document.createElement(tag);e.className=cls;e.textContent=text;p.append(e);return e
}
function link(p,text,run,ic){
  const b=add(p,'button')
  if(ic)b.innerHTML=icon(ic)
  add(b,'span',text);b.onclick=run
  return b
}
const sheets=[first,second].map(url=>{const img=new Image();img.src=url;return img})
const latest=new WeakMap()
export function paintScene(canvas,era,t,live){
  const position=live?.motion(t.id)?.position
  const unsafe=!!position||!!live?.weather().impacts.some(e=>e.city===t.id&&e.facilities>0)
  const match=reference(era,t,unsafe)
  if(!match&&needsMap(era,t,unsafe)){
    latest.set(canvas,null)
    sitePlan(canvas,era,t,position)
    return
  }
  const index=match?.id??scenes[era][t.id]
  latest.set(canvas,index)
  if(index===undefined){delete canvas.dataset.scene;engraving(canvas,t);return}
  const img=match?.image??sheets[Math.floor(index/8)]
  function render(){
    if(latest.get(canvas)!==index)return
    if(!img.naturalWidth){engraving(canvas,t);return}
    if(match){
      const s=Math.min(img.width/canvas.width,img.height/canvas.height)
      const w=canvas.width*s,h=canvas.height*s
      canvas.getContext('2d').drawImage(img,(img.width-w)/2,(img.height-h)/2,w,h,0,0,canvas.width,canvas.height)
      canvas.dataset.scene=index
      return
    }
    const w=canvas.width,h=canvas.height,scale=Math.min(760/w,248/h)
    const x=(index%2+.5)*768,y=(Math.floor(index%8/2)+.5)*256
    canvas.getContext('2d').drawImage(img,x-w*scale/2,y-h*scale/2,w*scale,h*scale,0,0,w,h)
    canvas.dataset.scene=String(index)
  }
  if(img.complete)render()
  else img.addEventListener('load',render,{once:true})
}
export function countryGrid(countries){
  const grid=el('nation-grid'),box=el('actor')
  grid.replaceChildren()
  for(const n of countries){
    const b=add(grid,'button');b.dataset.actor=n.id
    add(b,'small',n.id).style.background=pigments[n.id];add(b,'span',n.name)
    b.onclick=()=>{box.value=n.id;box.dispatchEvent(new Event('change'))}
  }
}
export function initDesk({choose,start,open,layer}){
  document.body.insertAdjacentHTML('afterbegin',sprite)
  for(const mark of document.querySelectorAll('[data-ic]'))mark.innerHTML=icon(mark.dataset.ic)
  // Only legacy dialog text nodes need translation. Do not touch select values, engine strings or saves.
  const aliasObserver=new MutationObserver(changes=>{
    for(const m of changes)for(const n of m.addedNodes){
      if(!/凡尔登|科隆/.test(n.textContent))continue
      const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT)
      let text=n.nodeType===3?n:walker.nextNode()
      while(text){
        const localized=displayText(text.data)
        if(localized!==text.data&&text.parentNode.tagName!=='TEXTAREA')text.data=localized
        text=walker.nextNode()
      }
    }
  })
  for(const dialog of document.querySelectorAll('dialog'))aliasObserver.observe(dialog,{subtree:true,childList:true})
  let scenario,atlas,orders,playing=false,selected,accounts,view,sky,events,slots,mobiles,capitals,queued
  let category='all',byPop=true,mobileLayer=false,towns,active
  const modeFor={military:'formation',focus:'tree',personnel:'appointments',diplomacy:'foreign',governance:'policy'}
  el('books-open').addEventListener('click',()=>{el('book-context').hidden=true})
  const name=t=>displayName(t,orders.cityName(t.id))
  const country=id=>atlas.countries.find(n=>n.id===id)?.name??'地方机构'
  const classify=t=>capitals.has(t.id)?'capital':mobiles.has(t.id)?'mobile-city':'city'
  const population=t=>playing?orders.population(t.id):t.population
  function list(){
    const box=el('towns');box.replaceChildren()
    const rows=towns.filter(t=>category==='global'||(category==='mobile'?mobiles.has(t.id):t.legal===scenario.actor))
    rows.sort((a,b)=>Number(capitals.has(b.id))-Number(capitals.has(a.id))||
      (byPop?(population(b)??0)-(population(a)??0):name(a).localeCompare(name(b),'zh-CN')))
    txt('list-count',rows.length+' 座城市')
    const frag=document.createDocumentFragment()
    for(const t of rows){
      const b=add(frag,'button','','town');b.dataset.town=t.id
      b.innerHTML=icon(classify(t))
      const content=add(b,'span')
      add(content,'b',name(t))
      const kind=capitals.has(t.id)?'首府':mobiles.has(t.id)?'移动城':t.type
      add(content,'small',category==='all'?kind:country(t.legal)+' · '+kind)
      const count=population(t)
      add(b,'span',count==null?'—':num(count),'number')
      b.onclick=()=>{el('left').classList.remove('shown');choose(t)}
    }
    box.append(frag);active=null;highlight()
  }
  function highlight(){
    active?.removeAttribute('aria-current')
    active=el('towns').querySelector('[data-town="'+CSS.escape(selected.id)+'"]')
    if(!active)return
    active.setAttribute('aria-current','true')
  }
  function brief(){
    const t=selected,own=t.legal===scenario.actor,move=mobiles.has(t.id)
    const kind=capitals.has(t.id)?'首府':t.type
    txt('kind',kind+(move&&kind!=='移动城'?'  /  移动城':''))
    txt('identity',country(t.legal)+'　/　'+(t.isCity?move?'可迁城体':'固定节点':kind))
    const card=el('move-card')
    card.hidden=!move;card.replaceChildren()
    if(!move)return
    const b=link(card,'行城调度',()=>go('relocate'),'migration')
    const m=own&&orders.motion(t.id)
    let detail='无调度权'
    if(m)detail=({preparing:'准备',driving:'行驶',docking:'接驳',docked:'已接驳'})[m.phase]+' · '+m.remaining+' 回合 · 已耗 '+m.spent+' 能源'
    else if(own){
      const station=scenario.map===1096?(Object.keys(orders.network().stations)[0]??candidates(scenario.map,t.id)[0]):undefined
      const q=orders.moveQuote({city:t.id,station,percent:100})
      const via=atlas.cities.find(a=>a.id===q.via)
      detail=q.ok?'经 '+(via?name(via):q.via)+'  /  '+q.rounds+' 回合  /  能源 '+q.fuel:
        q.reason==='NO_RIGHT'?'无调度权':q.reason
      if(q.ok&&q.available<q.fuel)detail+=' · 库存不足'
    }
    b.disabled=!own;add(card,'p',detail)
  }
  function refresh(){
    accounts=orders.accounts();sky=orders.weather()
    events=orders.economy(view.account,'events')
    slots=orders.economy(view.account,'research').slots
    const cities=towns.filter(t=>t.legal===scenario.actor)
    txt('funds',(accounts.treasury/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}))
    txt('power',num(accounts.stocks.energy));txt('residents',num(orders.population()))
    txt('science',slots.filter(Boolean).length+' / '+slots.length)
    txt('sky',sky.events.length?sky.events.length+' 项':sky.temperature.toFixed(1)+' °C')
    el('climate').classList.toggle('warn',!!sky.events.length)
    txt('story-count',events.rows.length||'')
    el('summary').querySelectorAll('b')[1].textContent=cities.length
    el('summary').querySelector('b').textContent=num(orders.population())
    el('orders').querySelector('span').textContent=view.pending?' · '+view.pending:''
    const todo=el('concerns');todo.replaceChildren();add(todo,'h3','国家待办')
    if(view.pending)link(todo,'军需预留待锁定',()=>go('energy'),'pending')
    if(events.rows.length)link(todo,events.rows.length+' 项事件待决策',()=>go('events'),'event')
    if(sky.events.length)link(todo,sky.events.length+' 项灾害预警',()=>go('weather'),'warning')
    if(slots.includes(null))link(todo,slots.filter(x=>!x).length+' 个科研槽空闲',()=>go('research'),'research')
    if(todo.children.length<4)link(todo,'稳定度 '+accounts.stability+' · 查看政策',()=>go('governance'),'stability')
    if(todo.children.length<4)link(todo,'查看财政与收支',()=>go('budget'),'funds')
    list()
  }
  function overview(news){
    const p=el('desk-body');p.replaceChildren()
    txt('desk-title',country(scenario.actor)+(news?' · 战时报刊':' · 国家总览'))
    add(p,'small',el('date').textContent+'  /  第 '+view.turn+' 回合')
    if(news){
      if(scenario.map===1029&&scenario.actor==='GAU'){
        const focus=orders.economy(view.account,'focus',{catalog:'v10'})
        const history=focus.charter?.history
        if(history){
          const site=atlas.cities.find(t=>t.id===history.city)
          add(p,'h3','科西嘉的法典 · '+(history.path==='A'?'帝国巡回审理署':'城市代表会议'))
          add(p,'p','第 '+history.turn+' 回合归档 · '+(site?name(site):history.city)+' · 履约 '+history.completed+' 期 · 暂停或复议 '+history.failed+' 期')
          add(p,'p','服务开支 '+(history.spending/100).toFixed(2)+' · 地方留用 '+(history.retained/100).toFixed(2)+' · '+
            (history.path==='A'?'消解动荡 ':'本城信任增加 ')+history.resolved)
          if(history.lastIssue)add(p,'small','最近复议 · '+history.lastIssue.reason)
          link(p,'查看国策执行记录',()=>go('focus'),'policy')
        }
      }
      const entries=events.decisions.slice()
      add(p,'h3','决策纪要')
      if(!entries.length)add(p,'p','本局暂无已执行的事件决策。')
      for(const d of entries.reverse()){
        const def=table.get(d.event)
        add(p,'h4',def?.title??d.event)
        add(p,'p','第 '+d.turn+' 回合 · '+(def?.choices.find(x=>x.id===d.choice)?.text??d.choice))
        for(const x of d.evidence??[])if(x.text)add(p,'p',x.text)
      }
      for(const job of events.pending){
        const status=job.cancelled?'已终止':job.done?'已结算':job.wait??(job.at?'待第 '+job.at+' 回合结算':'等待签收')
        add(p,'small',job.meta.choice+' · '+status)
      }
      for(const e of sky.events)add(p,'p',e.name+' · 气象预警')
      link(p,'查看历史与海岸',()=>go('historic'),'archive')
    }else{
      const rows=Object.values(accounts.rows)
      const count=k=>rows.reduce((n,r)=>n+(r.buildings?.[k]??0),0)
      const links=add(p,'div','','overview-grid')
      for(const [ic,title,mode] of [
        ['funds','国库 '+el('funds').textContent,'budget'],['stability','稳定度 '+accounts.stability,'governance'],
        ['population','全国人口 '+el('residents').textContent,'people'],['factory','民厂 '+count('CIV')+' · 军厂 '+count('MIL'),'produce'],
        ['science-slot','科研槽 '+el('science').textContent,'research'],['military','驻军与编制','military'],
        ['event',events.rows.length+' 项待决事件','events'],['order','运输与签收','freight']])link(links,title,()=>go(mode),ic)
      add(p,'p','本国法理城市 '+towns.filter(t=>t.legal===scenario.actor).length+' 座 · 其中可迁城体 '+towns.filter(t=>t.legal===scenario.actor&&mobiles.has(t.id)).length+' 座')
    }
    el('desk-modal').showModal()
  }
  function go(id){
    if(el('desk-modal').open)el('desk-modal').close()
    if(id==='overview'||id==='news')return overview(id==='news')
    if(!playing){queued=id;start();return}
    if(id==='energy'||id==='orders')return el('stock-open').click()
    if(id==='weather')return el('forecast').click()
    if(id==='freight'||id==='relocate'){
      el('freight-open').click()
      if(id==='relocate'){
        const select=el('mobile');el('relocate').open=true
        if([...select.options].some(o=>o.value===selected.id)){
          select.value=selected.id;select.dispatchEvent(new Event('change'))
        }
        el('relocate').scrollIntoView({block:'nearest'})
      }
      return
    }
    open(modeFor[id]??id)
  }
  el('setup').addEventListener('close',()=>{queued=undefined})
  for(const b of document.querySelectorAll('[data-panel]'))b.onclick=()=>go(b.dataset.panel)
  el('book-city').addEventListener('change',event=>{if(event.isTrusted)el('book-context').hidden=true})
  el('play').onclick=()=>start()
  el('climate').onclick=()=>go('weather')
  el('search-open').onclick=()=>el('query').focus()
  el('switch-level').onclick=function(){
    const advanced=document.body.classList.toggle('advanced')
    this.setAttribute('aria-pressed',String(advanced));this.querySelector('span').textContent=advanced?'进阶':'基础'
  }
  for(const b of document.querySelectorAll('[data-list]'))b.onclick=()=>{
    category=b.dataset.list
    for(const x of document.querySelectorAll('[data-list]'))x.setAttribute('aria-pressed',String(x===b))
    list()
  }
  el('sort').onclick=function(){byPop=!byPop;this.textContent=byPop?'人口 ↓':'名称 ↑';list()}
  for(const [b,id] of [['town-toggle','left'],['detail-toggle','right'],['collapse-detail','right']])el(b).onclick=()=>{
    el(id==='left'?'right':'left').classList.remove('shown');el(id).classList.toggle('shown')
  }
  function legend(){
    const migration=mobileLayer
    for(const b of document.querySelectorAll('[data-layer]'))b.setAttribute('aria-pressed',String(b.dataset.layer===(migration?'move':el('cover').value)))
    el('map-key').innerHTML=migration?icon('mobile-city')+(scenario.map===1029?'预设航道 10 条':'无预设航道')+icon('connection')+'接驳站':
      icon('capital')+'首府'+icon('mobile-city')+'移动城'+icon('city')+'固定城'
  }
  for(const b of document.querySelectorAll('[data-layer]'))b.onclick=()=>{
    mobileLayer=b.dataset.layer==='move';legend();layer(mobileLayer?'realm':b.dataset.layer);legend()
  }
  el('cover').addEventListener('change',()=>{mobileLayer=false;legend()})
  return {
    migration:()=>mobileLayer,
    enter(){
      const next=queued;queued=undefined
      if(next)go(next)
    },
    update(scene,data,t,live){
      const changed=scenario!==scene||atlas!==data||playing!==!!live||live&&orders!==live
      selected=t
      if(changed){
        scenario=scene;atlas=data;playing=!!live
        orders=live??createOrders(scene,'preview')
        towns=atlas.cities.filter(t=>t.isCity)
        capitals=new Set(atlas.countries.map(n=>n.seat))
        mobiles=new Set(options(scenario.map))
        txt('crest',scene.actor)
        el('lobby').hidden=playing;legend()
      }
      const next=orders.view()
      if(changed||view.revision!==next.revision||view.turn!==next.turn){
        view=next;refresh()
      }else highlight()
      brief()
    }
  }
}
