import routing from './visual/study.json' with {type:'json'}
import maps from './atlas.json' with {type:'json'}
import {hexCenter} from './vendor/dot/map.mjs'
// These references are uploaded study material. Production builds do not package them.
const imports=import.meta.env.MODE==='review'?import.meta.glob('./visual/study/*.webp',{query:'?inline',eager:true,import:'default'}):{}
const images=new Map()
const later=new Set(['URS01','URS03','VIC01','YEN01','YEN04','KZD01','BOL01','SAR03','MIN04'])
export function reference(era,t,unsafe){
  const ref=routing[era+'/'+t.id]
  if(!ref||unsafe)return null
  const url=imports['./visual/study/'+ref+'.webp']
  if(!url)return null
  if(!images.has(ref)){const img=new Image();img.src=url;images.set(ref,img)}
  return {id:ref,image:images.get(ref)}
}
export const needsMap=(era,t,unsafe)=>unsafe||!t.isCity||later.has(t.placeId)||['YEN02','YEN03','URS07','LAT01'].includes(t.placeId)
// Preserve an identified but unlicensed or anachronistic scene slot. Use surveyed geography in its place.
export function sitePlan(canvas,era,t,position){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  const [cx,cy]=hexCenter(...(position??[t.col,t.row])),scale=w/70
  const data=maps[era]
  c.fillStyle='#173852';c.fillRect(0,0,w,h)
  c.strokeStyle='#75b3e030';c.lineWidth=1;c.beginPath()
  for(let x=0;x<w;x+=32){c.moveTo(x,0);c.lineTo(x,h)}
  for(let y=0;y<h;y+=32){c.moveTo(0,y);c.lineTo(w,y)}
  c.stroke()
  c.save();c.translate(w/2,h*.435);c.scale(scale,scale);c.translate(-cx,-cy)
  c.strokeStyle='#75b9dc';c.lineWidth=.19;c.beginPath()
  for(const road of data.roads){
    let on=false
    for(const [col,row] of road){
      const x=col+.5+.5*(row&1),y=(row+.5)*Math.sqrt(.75)
      if(Math.abs(cx-x)>38||Math.abs(cy-y)>18){on=false;continue}
      if(on)c.lineTo(x,y);else c.moveTo(x,y)
      on=true
    }
  }
  c.stroke()
  c.fillStyle='#e6f8ff'
  for(const a of data.cities)if(a.isCity){
    const [x,y]=hexCenter(a.col,a.row)
    if(Math.abs(cx-x)<36&&Math.abs(cy-y)<16)c.fillRect(x-.48,y-.48,.96,.96)
  }
  c.restore()
  for(const r of [9,23,39,63]){
    c.beginPath();c.arc(w/2,h*.435,r,0,2*Math.PI)
    c.fillStyle='#24caff24';c.fill()
    c.strokeStyle=r>30?'#41ddff77':'#56e8ff';c.lineWidth=2;c.stroke()
  }
  canvas.dataset.scene='local-map'
}
