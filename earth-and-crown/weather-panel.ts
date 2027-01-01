import type {Orders,Forecast} from './warehouse.mjs'
import {cityAt} from './scenario'
import {xy} from './paint'

export function weatherPanel(orders:()=>Orders|undefined,map:()=>number,chosen:()=>string,focus:(x:number,y:number)=>void){
  const el=(id:string)=>document.getElementById(id)!
  const opener=el('forecast'),panel=el('weather-panel') as HTMLDialogElement
  let sky:Forecast|undefined,changed=false
  function refresh(){
    const next=orders()?.weather()
    changed=!!(next?.events.length||sky?.events.length)
    sky=next
    opener.hidden=!sky
    if(sky)opener.textContent=sky.season+' '+sky.temperature.toFixed(1)+' °C · '+(sky.events.length?'预警 '+sky.events.length:'气象')
  }
  opener.onclick=()=>{
    if(!sky)return
    const id=chosen(),heat=sky.heating[id]
    el('season').textContent=sky.season+' · '+sky.temperature.toFixed(1)+' °C · 积雪 '+sky.snow+' 厘米 · 供暖不足累计稳定损失 '+sky.cold+' · 占床 '+sky.beds
    const alerts=el('warnings')
    alerts.textContent=sky.events.length?'':'未来'+(sky.warning===3?'三':sky.warning)+'回合暂未发现灾害。'
    for(const e of sky.events){
      const b=document.createElement('button')
      b.textContent=e.name+' · '+e.kind+' · 第 '+e.start+'–'+e.end+' 回合 · 置信 '+e.confidence+'% · 半径 '+e.radius+' 格 · '+e.center.join(',')+' → '+e.last.join(',')+(e.road?' · 封闭 '+e.road:'')
      b.onclick=()=>{panel.close();focus(e.center[0],e.center[1])}
      alerts.append(b)
    }
    el('heating').textContent=heat?'第 '+heat.turn+' 回合 · '+(cityAt(map(),id)??orders()?.towns().find(t=>t.id===id))?.name+' 供暖需求 '+heat.demand+' · 能源 '+heat.energy+' · 木材 '+heat.wood+' · 缺口 '+heat.missing:''
    el('damage').replaceChildren(...sky.impacts.slice(-12).reverse().map(i=>{
      const row=document.createElement('p')
      row.textContent='第 '+i.turn+' 回合 · '+(cityAt(map(),i.city)??orders()?.towns().find(t=>t.id===i.city))?.name+(i.entity===i.city?' · 城体 '+i.hull:'旧址')+' · 设施 '+i.facilities+'% · 受影响 '+i.present+' 人 · 避开 '+i.evacuated+' 人'
      return row
    }))
    panel.showModal()
  }
  function paint(c:CanvasRenderingContext2D,left:number,top:number,s:number){
    if(!sky?.events.length)return
    c.save()
    for(const e of sky.events){
      const [a,b]=xy(e.center[0],e.center[1]),[x,y]=xy(e.last[0],e.last[1])
      c.strokeStyle='#943a24';c.lineWidth=2
      c.fillStyle='#e872383d'
      c.setLineDash(sky.turn<e.start?[5,3]:[])
      c.beginPath();c.arc(left+a*s,top+b*s,Math.max(8,(e.radius+.5)*s),0,2*Math.PI);c.fill();c.stroke()
      c.beginPath();c.moveTo(left+a*s,top+b*s);c.lineTo(left+x*s,top+y*s);c.stroke()
    }
    c.restore()
  }
  return {refresh,paint,dirty:()=>changed}
}
