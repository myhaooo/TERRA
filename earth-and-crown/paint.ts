import data from './atlas.json' with { type:'json' }
export type Atlas = typeof data[1096]
export type Town = Atlas['cities'][number]
export const step = Math.sqrt(.75)
export {hexCenter as xy} from './vendor/dot/map.mjs'
import {hexCenter as xy} from './vendor/dot/map.mjs'
export const pigments: Record<string,string> = {
  GAU:'#48796f', LEI:'#b07b32', VIC:'#a95149', URS:'#5b7292', KAZ:'#92709b',
  YEN:'#ba6041',HIG:'#48716f',KZD:'#9f4f63',SIR:'#627e58',LAT:'#97762f',IBR:'#a46452',
  RIM:'#598599',SAR:'#b48040',MIN:'#7e975e',SIE:'#436573',BOL:'#818754',COL:'#51769c',KJE:'#5c857d',SAM:'#768765'
}
function rng(seed:number){
  return ()=> (seed=seed*16807%2147483647)/2147483647
}
function paper(c:CanvasRenderingContext2D,amount:number){
  const img=c.getImageData(0,0,c.canvas.width,c.canvas.height),r=rng(492)
  for(let i=0;i<img.data.length;i+=4){
    const a=(r()-.5)*amount
    for(let j=0;j<3;j++) img.data[i+j]+=a
  }
  c.putImageData(img,0,0)
}
function line(c:CanvasRenderingContext2D,x:number,y:number,X:number,Y:number){
  c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()
}
import {createGrid} from './vendor/dot/map.mjs'
import {fields,ramps} from './fields'
import borders from './content/v7/borders.json' with {type:'json'}
export const terrainColors:Record<string,string>={'.':'#c9be81',f:'#689568',h:'#c4a06d',m:'#947660',p:'#e29553',w:'#80a98c',i:'#edeff2',d:'#edbe69',c:'#9979ac','~':'#6998a0','#':'#584f47','?':'#d5c6ad'}
const inks=Object.fromEntries(Object.entries(terrainColors).map(([code,hex])=>[code,parseInt(hex.slice(1),16)]))
const blockSize=64
export function landscape({grid:g,roads}:Atlas,map:1029|1096){
  let mode='realm',edges=true,colorblind=false
  const zones=borders[map].map(z=>{
    const path=new Path2D()
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
    for(const ring of z.rings){
      path.moveTo(ring[0][0],ring[0][1])
      for(const [x,y] of ring){
        path.lineTo(x,y)
        x0=Math.min(x,x0);y0=Math.min(y,y0);x1=Math.max(x,x1);y1=Math.max(y,y1)
      }
      path.closePath()
    }
    return {path,x0,y0,x1,y1,color:pigments[z.region]}
  })
  const cells=createGrid(g)
  const width=g.width+.5,height=g.height*step
  const cache=new Map<string,HTMLCanvasElement>()
  const paths=new Map<number,Path2D>()
  const across=Math.ceil(g.width/blockSize)
  const down=Math.ceil(g.height/blockSize)
  for(const path of roads){
    for(let k=1;k<path.length;k++){
      const a=xy(path[k-1][0],path[k-1][1]),b=xy(path[k][0],path[k][1])
      for(let j=Math.floor((Math.min(a[1],b[1])-1)/step/blockSize);j<=Math.floor((Math.max(a[1],b[1])+1)/step/blockSize);j++)
        for(let i=Math.floor((Math.min(a[0],b[0])-1)/blockSize);i<=Math.floor((Math.max(a[0],b[0])+1)/blockSize);i++){
          if(i<0||j<0||i>=across||j>=down)continue
          const id=j*across+i
          if(!paths.has(id))paths.set(id,new Path2D())
          const p=paths.get(id)!
          p.moveTo(a[0],a[1]);p.lineTo(b[0],b[1])
        }
    }
  }
  function tile(col:number,row:number,x:number,y:number,W:number,H:number){
    const id=row*across+col
    const cacheKey=mode+':'+edges+':'+(colorblind?'cb1':'cb0')+':'+id
    const old=cache.get(cacheKey)
    if(old)return old
    const canvas=document.createElement('canvas'), density=g.width>400?3:6
    canvas.width=Math.round(W*density);canvas.height=Math.round(H*density)
    const c=canvas.getContext('2d',{willReadFrequently:true})!
    c.scale(canvas.width/W,canvas.height/H);c.translate(-x,-y)
    const nearby=zones.filter(z=>z.x1>=x-1&&z.y1>=y-1&&z.x0<=x+W+1&&z.y0<=y+H+1)
    const minI=Math.max(0,col*blockSize-5),maxI=Math.min(g.width,(col+1)*blockSize+5)
    const minJ=Math.max(0,row*blockSize-5),maxJ=Math.min(g.height,(row+1)*blockSize+6)
    // Sample an odd-r hex exactly once per backing pixel, then composite the vector rings.
    const {width:pw,height:ph}=canvas
    const img=c.createImageData(pw,ph),pixels=img.data
    const resource=fields[map].resource.layers[mode]
    const ramp=resource?(colorblind?0x0072b2:parseInt(ramps[mode].slice(1),16)):0
    const shade=Array.from({length:10},(_,i)=>[16,8,0].reduce((v,b)=>{
      const a=(0xf3e5bb>>b)&255
      return v*256+Math.round(a+(((ramp>>b)&255)-a)*i/9)
    },0))
    const noise=rng(6723+id)
    for(let py=0,n=0;py<ph;py++){
      const v=(y+(py+.5)*H/ph)/step,j=Math.floor(v),frac=v-j-.5
      for(let px=0;px<pw;px++){
        const u=x+(px+.5)*W/pw,xx=u-(j&1)*.5
        const r=Math.abs(frac)*1.5>1-Math.abs(xx-Math.floor(xx)-.5)?j+Math.sign(frac):j
        const i=Math.floor(u-(r&1)*.5)
        const t=g.rows[r]?.[i]??'?'
        const rgb=mode==='terrain'||t==='~'||t==='?'||t==='#'?inks[t]:resource?shade[Number(resource[r][i])]:g.claims[r]?.[i]===' '?0xd1bd93:0xf4e3b9
        const delta=(noise()-.5)*27-('fmh#'.includes(t)?13:0)
        pixels[n++]=(rgb>>16)+delta;pixels[n++]=((rgb>>8)&255)+delta
        pixels[n++]=(rgb&255)+delta;pixels[n++]=255
      }
    }
    c.putImageData(img,0,0)
    if(mode==='realm'){
      c.globalAlpha=.52
      for(const zone of nearby){c.fillStyle=zone.color;c.fill(zone.path,'evenodd')}
    }
    c.globalAlpha=1
    for(let j=minJ;j<maxJ;j++)for(let i=minI;i<maxI;i++){
      const t=g.rows[j][i], [x,y]=xy(i,j),rand=rng(1+((j*g.width+i)*97777)%2147483646)
      if('m#h'.includes(t)&&rand()<.13){
        const a=(t==='h'?1:2.2)*(rand()+.65)
        c.fillStyle='#f4e7bd77';c.strokeStyle='#4c392d9c';c.lineWidth=.14
        c.beginPath();c.moveTo(x-a,y);c.lineTo(x,y-a);c.lineTo(x+a,y);c.fill();c.stroke()
        for(let k=0;k<6;k++)line(c,x+k*a/7,y-a+k*a/7,x+k*a/9,y)
      }else if(t==='f'&&rand()<.19){
        c.fillStyle='#304b35a0'
        c.beginPath();c.moveTo(x-.45,y);c.lineTo(x,y-1.3);c.lineTo(x+.45,y);c.fill()
        c.fillRect(x-.08,y,.16,.39)
      }else if(t==='~'&&rand()<.06){
        c.fillStyle='#f5edcb99';c.fillRect(x,y,2,.19)
      }
    }
    const road=paths.get(id)
    if(road){
      c.lineJoin='round'
      if(colorblind){
        c.strokeStyle='#f8fafc';c.lineWidth=.68;c.stroke(road)
        c.strokeStyle='#111827';c.lineWidth=.34;c.setLineDash([.9,.45]);c.stroke(road);c.setLineDash([])
      }else{
        c.strokeStyle='#fff1c396';c.lineWidth=.52;c.stroke(road)
        c.strokeStyle='#66442f9a';c.lineWidth=.24;c.setLineDash([.78,.22]);c.stroke(road);c.setLineDash([])
      }
    }
    if(edges)for(const {path} of nearby){
      if(colorblind){
        c.lineWidth=1.5;c.strokeStyle='#0f172a55';c.stroke(path)
        c.lineWidth=.66;c.strokeStyle='#0f172a';c.stroke(path)
        c.lineWidth=.24;c.strokeStyle='#ffffff';c.setLineDash([1.1,.45]);c.stroke(path);c.setLineDash([])
      }else{
        c.lineWidth=1.4;c.strokeStyle='#54361e2b';c.stroke(path)
        c.lineWidth=.52;c.strokeStyle='#483424';c.stroke(path)
        c.lineWidth=.16;c.strokeStyle='#ffeac0';c.stroke(path)
      }
    }
    if(cache.size>=(g.width>400?260:60))cache.delete(cache.keys().next().value!)
    cache.set(cacheKey,canvas)
    return canvas
  }
  function render(c:CanvasRenderingContext2D,left:number,top:number,s:number,w:number,h:number,layer:string,showEdges:boolean,highContrast=false){
    if(mode!==layer||edges!==showEdges||colorblind!==highContrast){
      mode=layer;edges=showEdges;colorblind=highContrast
    }
    const visible=cells.visibleChunks({minCol:-left/s-.5,maxCol:(w-left)/s,minRow:-top/s/step,maxRow:(h-top)/s/step},blockSize)
    c.canvas.dataset.blocks=String(visible.length)
    for(const {col,row} of visible){
      const x=col*blockSize,y=row*blockSize*step
      const W=col===across-1?width-x:blockSize,H=Math.min(blockSize*step,height-y)
      const a=Math.round(left+x*s),b=Math.round(top+y*s)
      c.drawImage(tile(col,row,x,y,W,H),a,b,Math.round(left+(x+W)*s)-a,Math.round(top+(y+H)*s)-b)
    }
  }
  return {render,cells}
}

// Decorative engraving, seeded by location. No external illustrations.
export function engraving(canvas:HTMLCanvasElement,town:Town){
  const c=canvas.getContext('2d')!,rand=rng(10+town.col*500+town.row)
  const ink='#393b31'
  c.fillStyle='#fff8e7';c.fillRect(0,0,900,375)
  c.fillStyle='#f2d49c';c.beginPath();c.arc(645,118,77,0,7);c.fill()
  for(let n=0;n<190;n++){
    c.strokeStyle='#64563d36'
    const x=rand()*900,y=rand()*220
    line(c,x,y,x+rand()*190,y)
  }
  for(let n=0;n<3;n++){
    let h=0
    for(let x=0;x<900;x++){
      h=h*.97+(rand()-.5)*12
      const y=108+n*50+Math.sin(x/75+n)*33+Math.sin(x/151)*47+h
      c.fillStyle=['#dad2b9','#bfbda6','#a9ab92'][n];c.fillRect(x,y,1,375-y)
      if(x%4===0){c.strokeStyle='#52493061';line(c,x,y,x-47,y+rand()*135)}
    }
  }
  c.strokeStyle=ink;c.lineWidth=2
  function tower(x:number,y:number,w:number,spire:number){
    c.fillStyle='#f1e4c9';c.fillRect(x,y,w,380-y);c.strokeRect(x,y,w,380-y)
    c.fillStyle='#555448';c.fillRect(x+w*.64,y,w*.36,380-y)
    c.beginPath();c.moveTo(x-4,y);c.lineTo(x+w/2,y-spire);c.lineTo(x+w+4,y);c.closePath();c.fill();c.stroke()
    if(spire>40)line(c,x+w/2,y-spire-25,x+w/2,y-spire)
    for(let i=y+7;i<370;i+=6){
      c.fillStyle='#716951';c.fillRect(x,i,w*rand()*.6,1)
      if((i-y-7)%30===0){c.fillStyle=ink;c.fillRect(x+w*.3,i,5,13)}
    }
  }
  for(let n=0;n<68;n++){
    const x=rand()*900
    tower(x,163+Math.abs(x-450)*.23+rand()*84,17+rand()*40,10+rand()*32)
  }
  tower(393,121,86,23);tower(416,85,42,52)
  for(const x of [329,490,578,268])tower(x,118+rand()*80,33+rand()*19,55+rand()*36)
  for(let i=0;i<25;i++)tower(i*37,265+rand()*50,40,rand()*30)
  c.fillStyle=ink
  for(let i=0;i<185;i++){
    const x=rand()*900,y=359-(Math.abs(x-450)/450)**3*rand()*192
    for(let j=0;j<46;j++)c.fillRect(x-rand()*j*.53,y+j*3,j*.53,5)
  }
  paper(c,42)
}
