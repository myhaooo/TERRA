import data from './atlas.json' with {type:'json'}
import {createGrid,hexCenter as xy} from './vendor/dot/map.mjs'
import {fields,ramps} from './fields'
import borders from './content/v7/borders.json' with {type:'json'}

export type Atlas = typeof data[1096]
export type Town = Atlas['cities'][number]
export const step = Math.sqrt(.75)
export {xy}

// The more saturated UI swatches and the map backgrounds share faction IDs.
export const pigments: Record<string,string> = {
  GAU:'#267fbb',LEI:'#7278b4',VIC:'#238f8e',URS:'#567da2',KAZ:'#8278c4',
  YEN:'#c27162',HIG:'#3989a1',KZD:'#aa6993',SIR:'#5f978b',LAT:'#a18654',
  IBR:'#9c7280',RIM:'#5079a8',SAR:'#b39467',MIN:'#739485',SIE:'#3496b5',
  BOL:'#a18b6c',COL:'#317cb4',KJE:'#718b9f',SAM:'#519a9f'
}
const region:Record<string,number>={
  GAU:0xb0d6ef,LEI:0xcacde8,VIC:0xaae0dc,URS:0xc5d7e3,KAZ:0xc2b9e4,
  YEN:0xe9c9c3,HIG:0xb7dce2,KZD:0xe1c1d1,SIR:0xb2d5cd,LAT:0xe6d8b9,
  IBR:0xd6c3cf,RIM:0xb6ceea,SAR:0xe9d7b9,MIN:0xc7dbcf,SIE:0xb0e0ed,
  BOL:0xd6ccbd,COL:0x9dc9ed,KJE:0xe0e8ef,SAM:0xb7dedf
}
export const terrainColors:Record<string,string>={
  '.':'#e1ecee',f:'#92c7bd',h:'#b0c7d3',m:'#859fb8',p:'#edc18a',
  w:'#8ac7d4',i:'#f3f9ff',d:'#e7d6b2',c:'#ae99d8','~':'#8ac5e2','#':'#637891','?':'#e9f2f8'
}
const blockSize=64
const tone=(hex:string)=>parseInt(hex.slice(1),16)
const inks=Object.fromEntries(Object.entries(terrainColors).map(([code,hex])=>[code,tone(hex)]))
const blend=(a:number,b:number,f:number)=>{
  const channel=(n:number)=>Math.round((a>>n&255)*(1-f)+(b>>n&255)*f)
  return channel(16)<<16|channel(8)<<8|channel(0)
}

// Display relief derives from land classes and their immediate neighbours. It
// never becomes simulation elevation, a movement cost or an inferred water body.
const relief:Record<string,number>={'.':0,f:1,h:5,m:12,p:3,w:0,i:1,d:1,c:3,'~':0,'#':18,'?':0}
const tint:Record<string,number>={'.':.85,f:.55,h:.69,m:.41,p:.12,w:.48,i:.4,d:.53,c:.2,'#':.18}
function survey(g:Atlas['grid']){
  const {width:w,height:h,rows}=g
  const altitude=new Float32Array(w*h), light=new Int8Array(w*h)
  // Distance to the nearest surveyed shore. Unknown cells don't seed the field.
  const water=new Uint8Array(w*h)
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k++){
    const t=rows[j][i]
    water[k]=t==='~'||t==='?'?100:0
    const v=Math.imul(k+37,0x6a09e667)
    const n=((Math.imul(v^(v>>>15),0x1b873593)>>>24)/255)-.5
    altitude[k]=relief[t]*(1+.78*n)
  }
  for(let j=0,k=0;j<h;j++)for(let i=0;i<w;i++,k++){
    if(water[k]){
      if(rows[j][i]==='?')continue
      const a=k-w+(j&1)
      water[k]=Math.min(100,1+Math.min(i?water[k-1]:100,
        j&&i+(j&1)>0?water[a-1]:100,j&&i+(j&1)<w?water[a]:100))
      continue
    }
    const nw=k-w-(1-(j&1)),se=k+w+(j&1)
    const l=i?altitude[k-1]:altitude[k], r=i+1<w?altitude[k+1]:altitude[k]
    const top=j&&i+(j&1)>0?altitude[nw]:altitude[k]
    const bottom=j+1<h&&i+(j&1)<w?altitude[se]:altitude[k]
    const value=((r-l)*.9+(bottom-top)*1.17)*1.6
    light[k]=Math.max(-29,Math.min(41,Math.round(value)))
  }
  for(let j=h-1,k=w*h-1;j>=0;j--)for(let i=w-1;i>=0;i--,k--){
    if(rows[j][i]!=='~')continue
    const a=k+w+(j&1)
    water[k]=Math.min(water[k],1+Math.min(i+1<w?water[k+1]:100,
      j+1<h&&i+(j&1)>0?water[a-1]:100,j+1<h&&i+(j&1)<w?water[a]:100))
  }
  return {light,water}
}
const depth=Array.from({length:101},(_,n)=>{
  const blue=blend(0xc5edf7,0x76aed3,1-Math.exp(-n/26))
  return n===1?0xe2fbff:n===8||n===21||n===44?blend(blue,0xedfdff,.26):blue
})
const nativeLE=new Uint8Array(new Uint32Array([1]).buffer)[0]===1
function rgba(rgb:number,delta:number){
  const r=Math.max(0,Math.min(255,(rgb>>16)+delta))
  const g=Math.max(0,Math.min(255,(rgb>>8&255)+delta))
  const b=Math.max(0,Math.min(255,(rgb&255)+delta))
  return nativeLE?0xff000000|b<<16|g<<8|r:(r<<24)|(g<<16)|(b<<8)|255
}
function surface(g:Atlas['grid'],map:1029|1096,mode:string,aux:ReturnType<typeof survey>,highContrast:boolean){
  const resource=fields[map].resource.layers[mode]
  const heat=resource?Array.from({length:10},(_,i)=>blend(0xf0f7fa,highContrast?0x0072b2:tone(ramps[mode]),i/9)):undefined
  const colors=g.codes.map(code=>Object.fromEntries(Object.keys(tint).map(t=>[t,blend(inks[t],region[code]??0xdae5eb,tint[t])])))
  const pixels=new Uint32Array(g.width*g.height)
  for(let j=0,k=0;j<g.height;j++)for(let i=0;i<g.width;i++,k++){
    const t=g.rows[j][i]
    if(t==='~'){pixels[k]=rgba(depth[aux.water[k]],0);continue}
    if(t==='?'){pixels[k]=rgba(inks[t],0);continue}
    const owner=colors[g.claims[j].charCodeAt(i)-65]
    const fill=heat&&t!=='#'?heat[resource[j].charCodeAt(i)-48]:
      mode==='realm'&&owner?owner[t]:inks[t]
    pixels[k]=rgba(fill,heat?0:aux.light[k])
  }
  return pixels
}

// A repeating overlay aligned to the very same pointy-top odd-r hex centres
// as grid.pick. Only reveal individual edges once cells can be resolved.
function bevel(){
  const tile=document.createElement('canvas')
  tile.width=96;tile.height=166
  const c=tile.getContext('2d')!
  c.scale(tile.width,tile.height/(step*2))
  const radius=1/Math.sqrt(3)
  for(let row=-1;row<=2;row++)for(let col=-1;col<=1;col++){
    const [x,y]=xy(col,row)
    c.beginPath()
    c.moveTo(x-.5,y+radius/2);c.lineTo(x-.5,y-radius/2)
    c.lineTo(x,y-radius);c.lineTo(x+.5,y-radius/2)
    c.strokeStyle='#ffffff';c.lineWidth=.075;c.stroke()
    c.beginPath()
    c.moveTo(x+.5,y-radius/2);c.lineTo(x+.5,y+radius/2)
    c.lineTo(x,y+radius);c.lineTo(x-.5,y+radius/2)
    c.strokeStyle='#517399';c.lineWidth=.033;c.stroke()
  }
  const pattern=c.createPattern(tile,'repeat')!
  pattern.setTransform(new DOMMatrix([1/tile.width,0,0,2*step/tile.height,0,0]))
  return pattern
}
function background(c:CanvasRenderingContext2D,left:number,top:number,s:number,w:number,h:number){
  c.fillStyle=terrainColors['?'];c.fillRect(0,0,w,h)
  // Survey registration marks remain anchored to world coordinates while panning.
  const spacing=s*Math.pow(2,Math.ceil(Math.log2(52/s)))
  c.beginPath()
  for(let y=top%spacing;y<h;y+=spacing)for(let x=left%spacing;x<w;x+=spacing){
    c.moveTo(x-3,y);c.lineTo(x+3,y);c.moveTo(x,y-3);c.lineTo(x,y+3)
  }
  c.strokeStyle='#89adc851';c.lineWidth=1;c.stroke()
}

export function landscape({grid:g,roads}:Atlas,map:1029|1096){
  const cells=createGrid(g), aux=survey(g)
  const width=g.width+.5,height=g.height*step
  const across=Math.ceil(g.width/blockSize),down=Math.ceil(g.height/blockSize)
  const blocks=Array.from({length:across*down},()=>new Path2D())
  for(const path of roads)for(let k=1;k<path.length;k++){
    const a=xy(path[k-1][0],path[k-1][1]),b=xy(path[k][0],path[k][1])
    for(let j=Math.max(0,Math.floor((Math.min(a[1],b[1])-1)/step/blockSize));j<=Math.min(down-1,Math.floor((Math.max(a[1],b[1])+1)/step/blockSize));j++)
      for(let i=Math.max(0,Math.floor((Math.min(a[0],b[0])-1)/blockSize));i<=Math.min(across-1,Math.floor((Math.max(a[0],b[0])+1)/blockSize));i++){
        const p=blocks[j*across+i]
        p.moveTo(...a as [number,number]);p.lineTo(...b as [number,number])
      }
  }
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
    return {path,x0,y0,x1,y1,region:z.region}
  })
  const gridPattern=bevel()
  let mode='',colorblind=false,colors:Uint32Array
  const cache=new Map<number,HTMLCanvasElement>()
  const outside=rgba(inks['?'],0)
  function tile(id:number,x:number,y:number,W:number,H:number){
    const old=cache.get(id)
    if(old)return old
    const canvas=document.createElement('canvas'), density=g.width>400?3:4
    canvas.width=Math.round(W*density);canvas.height=Math.round(H*density)
    const c=canvas.getContext('2d')!
    const {width:pw,height:ph}=canvas
    const img=c.createImageData(pw,ph),pixels=new Uint32Array(img.data.buffer)
    for(let py=0,n=0;py<ph;py++){
      const v=(y+(py+.5)*H/ph)/step,j=Math.floor(v),frac=v-j-.5
      for(let px=0;px<pw;px++){
        const u=x+(px+.5)*W/pw,xx=u-(j&1)*.5
        const r=Math.abs(frac)*1.5>1-Math.abs(xx-Math.floor(xx)-.5)?j+Math.sign(frac):j
        const i=Math.floor(u-(r&1)*.5)
        pixels[n++]=i>=0&&i<g.width&&r>=0&&r<g.height?colors[r*g.width+i]:outside
      }
    }
    c.putImageData(img,0,0)
    cache.set(id,canvas)
    return canvas
  }
  function render(c:CanvasRenderingContext2D,left:number,top:number,s:number,w:number,h:number,layer:string,showEdges:boolean,highContrast=false,activeNation?:string){
    if(mode!==layer||colorblind!==highContrast){
      mode=layer;colorblind=highContrast
      cache.clear()
      colors=surface(g,map,mode,aux,colorblind)
    }
    const visible=cells.visibleChunks({minCol:-left/s-.5,maxCol:(w-left)/s,minRow:-top/s/step,maxRow:(h-top)/s/step},blockSize)
    c.canvas.dataset.blocks=String(visible.length)
    c.save()
    background(c,left,top,s,w,h)
    for(const {col,row} of visible){
      const id=row*across+col,x=col*blockSize,y=row*blockSize*step
      const W=col===across-1?width-x:blockSize,H=Math.min(blockSize*step,height-y)
      const a=Math.round(left+x*s),b=Math.round(top+y*s)
      c.drawImage(tile(id,x,y,W,H),a,b,Math.round(left+(x+W)*s)-a,Math.round(top+(y+H)*s)-b)
    }
    c.translate(left,top);c.scale(s,s)
    c.beginPath();c.rect(0,0,width,height);c.clip()
    if(s>4){
      c.globalAlpha=Math.min(.52,(s-4)/10)
      c.fillStyle=gridPattern;c.fillRect(0,0,width,height)
      c.globalAlpha=1
    }
    c.lineJoin='round';c.lineCap='round'
    const roadWidth=Math.min(1.7,.38+s*.115)
    // Road centre-lines come exclusively from the transport graph.
    for(const {col,row} of visible){
      const path=blocks[row*across+col]
      if(colorblind){
        c.lineWidth=(roadWidth+1.7)/s;c.strokeStyle='#f8fafc';c.stroke(path)
        c.lineWidth=(roadWidth+.35)/s;c.strokeStyle='#111827'
        // Each road segment is one hex long and starts a fresh subpath.
        c.lineCap='butt';c.setLineDash([.7,.3]);c.stroke(path)
        c.setLineDash([]);c.lineCap='round'
        continue
      }
      if(s>=4){
        c.lineWidth=(roadWidth+1.7)/s;c.strokeStyle='#f5fcffbf';c.stroke(path)
      }
      c.lineWidth=roadWidth/s;c.strokeStyle=s<4?'#38688c67':'#467198a6';c.stroke(path)
    }
    if(showEdges){
      const nearby=zones.filter(z=>z.x1*s+left>=-2&&z.y1*s+top>=-2&&z.x0*s+left<=w+2&&z.y0*s+top<=h+2)
      c.lineWidth=(colorblind?3:2.7)/s;c.strokeStyle=colorblind?'#0f172a':'#f7fcffdb'
      for(const z of nearby)c.stroke(z.path)
      c.lineWidth=1/s;c.strokeStyle=colorblind?'#ffffff':'#486580cf'
      if(colorblind)c.setLineDash([5/s,3/s])
      for(const z of nearby)c.stroke(z.path)
      if(colorblind)c.setLineDash([])
      const outline=nearby.find(z=>z.region===activeNation)
      if(outline){
        c.lineWidth=1.75/s;c.strokeStyle=colorblind?'#56b4e9':'#157ab6';c.stroke(outline.path)
      }
    }
    c.restore()
  }
  return {render,cells}
}

// Neutral offline fallback while the selected city's scene is loading.
export function engraving(canvas:HTMLCanvasElement,town:Town){
  const c=canvas.getContext('2d')!,w=canvas.width,h=canvas.height
  const sky=c.createLinearGradient(0,0,0,h)
  sky.addColorStop(0,'#c2e2f7');sky.addColorStop(.57,'#f4fbff');sky.addColorStop(1,'#6c9ab5')
  c.fillStyle=sky;c.fillRect(0,0,w,h)
  for(let i=0;i<50;i++){
    const x=i*w/48,H=h*(.16+((town.col*11+town.row*97+i*i*7+i*19)%43)/100)
    c.fillStyle=i%3?'#7a9ab3':'#a5c3d8';c.fillRect(x,h-H,w/37,H)
    c.fillStyle='#4e718c';c.fillRect(x,h-H,w/120,H)
    c.fillStyle='#c1e8ff';c.fillRect(x,h-H+7,w/37,4)
  }
  c.fillStyle='#426177';c.fillRect(0,h*.84,w,h*.16)
}
