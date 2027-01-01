import routes from './content/v7/moves.json' with {type:'json'}
import {hexCenter as xy} from './vendor/dot/map.mjs'
import {displayName} from './place-names.mjs'
import contract from './visual/map_visual_contract.json' with {type:'json'}
const paths=new Map()
function symbol(c,key,x,y,size,color){
  if(!paths.has(key))paths.set(key,new Path2D(document.querySelector('#ico-'+key+' path').getAttribute('d')))
  c.save()
  c.translate(x-size/2,y-size/2);c.scale(size/24,size/24)
  c.strokeStyle=color;c.lineWidth=2.2;c.lineJoin='round';c.stroke(paths.get(key));c.restore()
}
function circle(c,x,y,r,fill,outline,width=1.6){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill()
  if(outline){c.strokeStyle=outline;c.lineWidth=width;c.stroke()}
}
const font='"Noto Sans CJK SC","Microsoft YaHei",sans-serif'
export function marks(c,{w,h,s,project,atlas,current,seats,chosen,moving,left,top,mobiles,layer,network,colors,rename}){
  const migration=layer==='move'
  const docks=new Set(Object.keys(network?.stations??{}))
  const pixel=([col,row])=>{const [x,y]=xy(col,row);return [left+x*s,top+y*s]}
  c.save()
  c.lineJoin='round';c.lineCap='round'
  if(migration&&current.map===1029){
    for(const plan of routes.presets){
      docks.add(plan.via)
      const p=new Path2D()
      for(const point of plan.path)p.lineTo(...pixel(point))
      c.lineWidth=5;c.strokeStyle='white';c.stroke(p)
      c.strokeStyle=contract.palette.migrationCorridor;c.lineWidth=3.5;c.stroke(p)
      c.strokeStyle='#c5ffff';c.lineWidth=1;c.stroke(p)
      const i=Math.floor(plan.path.length/2)
      const [x,y]=pixel(plan.path[i]),[a,b]=pixel(plan.path[i+1])
      c.save();c.translate(x,y);c.rotate(Math.atan2(b-y,a-x));c.beginPath()
      c.moveTo(-4,-4);c.lineTo(4,0);c.lineTo(-4,4);c.lineWidth=2.8;c.strokeStyle='#00637d';c.stroke();c.restore()
    }
  }
  for(const t of atlas.cities)if(moving.has(t.id)){
    const [x,y]=pixel([t.col,t.row]);symbol(c,'old-site',x,y,19,'#566b80')
  }
  const nodes=[],bins=new Map(),clusters=[],labels=[]
  for(const t of atlas.cities){
    const capital=seats.has(t.id),selected=chosen?.id===t.id, mobile=mobiles.has(t.id),dock=migration&&docks.has(t.id)
    const [x,y]=project(t)
    if(x< -12||x>w+12||y< -12||y>h+12)continue
    if(!t.isCity&&!selected&&!capital&&!dock&&s<8&&t.strategic<50)continue
    const d={t,x,y,capital,selected,mobile,dock,priority:selected?999:capital?900:dock?830:mobile?800:t.isCity?t.strategic:0}
    if(s<2.65&&!selected&&!capital&&!mobile&&!dock&&t.isCity){
      const k=Math.floor(x/42)+':'+Math.floor(y/38)
      if(!bins.has(k))bins.set(k,[])
      bins.get(k).push(d)
    }else nodes.push(d)
  }
  c.textAlign='center';c.textBaseline='middle'
  for(const group of bins.values()){
    const count=group.length
    if(count===1){nodes.push(group[0]);continue}
    const x=group.reduce((a,t)=>a+t.x,0)/count,y=group.reduce((a,t)=>a+t.y,0)/count
    circle(c,x,y,10,'#43657cbf','#f8fdff')
    c.fillStyle='white';c.font='bold 11px sans-serif';c.fillText(count,x,y)
    clusters.push({x,y,count})
  }
  nodes.sort((a,b)=>a.priority-b.priority)
  const boxes=[]
  for(const {t,x,y,selected,capital,mobile,dock} of nodes){
    const key=moving.has(t.id)&&moving.get(t.id).phase!=='docked'?'moving':dock?'connection':capital?'capital':mobile?'mobile-city':'city'
    const tone=selected?'#0074df':dock?'#8e5fab':mobile?'#007b94':colors[t.legal]??'#556f7b'
    const r=selected?14:capital?11:mobile||dock?s<2.65?6:9:!t.isCity?2.6:s>=11?5:3.9
    if(selected) {
      circle(c,x,y,23,'#007eff2c','#007eff8c',1.5)
      circle(c,x,y,19,'#007eff44')
    }
    if(r>=6){
      circle(c,x,y,r,tone,'white',2)
      symbol(c,key,x,y,r*1.48,'white')
    }else if(t.isCity){
      c.fillStyle='#f9fdff';c.fillRect(x-r-1,y-r-1,2*r+2,2*r+2)
      c.fillStyle=tone;c.fillRect(x-r,y-r,2*r,2*r)
      if(s>=10){c.fillStyle='white';c.fillRect(x-1.6,y-1.6,3.2,3.2)}
    }else circle(c,x,y,r,'#516577','#fff')
    boxes.push([x-r-2,y-r-2,x+r+2,y+r+2])
  }
  for(const {t,x,y,selected,capital,mobile,dock} of nodes.reverse()){
    if(!selected&&!capital&&!dock&&!mobile&&(s<2.65||s<5&&t.strategic<56||!t.isCity&&s<11))continue
    if(migration&&!selected&&!mobile&&!dock&&s<9)continue
    const label=displayName(t,rename(t))+(s>=15&&t.isCity&&!selected?' · '+(mobile?'移动城':t.type):'')
    const large=selected||capital, size=selected?16:large?15:mobile?14:13
    c.font=(large?'bold ':mobile?'600 ':'500 ')+size+'px '+font
    const width=c.measureText(label).width+(large?28:10),height=large?29:19
    const dx=width/2+(mobile||dock?11:7),dy=large?37:mobile||dock?22:17
    const spots=large?[[0,-dy],[0,dy],[dx+10,0],[-dx-10,0]]:[[dx,0],[-dx,0],[0,dy],[0,-dy],[dx,dy],[-dx,dy],[dx,-dy],[-dx,-dy]]
    for(const [ox,oy] of spots){
      const a=x+ox,b=y+oy,l=a-width/2,r=l+width,u=b-height/2,v=u+height
      if(l<1||u<1||r>w-1||v>h-1||u<63&&(l<300||r>w-100)||v>h-62&&l<270||r>w-60&&v>h-190)continue
      if(!selected&&boxes.some(([x1,y1,x2,y2])=>r>x1&&v>y1&&l<x2&&u<y2))continue
      if(large){
        c.fillStyle=selected?'#113b61':'#ffffffee';c.beginPath();c.roundRect(l,u,width,height,4);c.fill()
        if(selected){c.fillStyle='#00c4ff';c.fillRect(l,u,3,height)}
      }else{
        c.strokeStyle='#f5fbffeb';c.lineWidth=3.4;c.strokeText(label,a,b)
      }
      c.fillStyle=selected?'#fff':mobile?'#005970':'#203a53';c.fillText(label,a,b)
      boxes.push([l,u,r,v]);labels.push({l,r,u,v,t,text:label});break
    }
  }
  c.restore()
  return {clusters,labels,nodes}
}
