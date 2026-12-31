import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createElement,Play,Pause,RotateCcw,SlidersHorizontal} from 'lucide'
import {defaults,heights} from './energy.mjs'
import {drop} from './drop.mjs'
import {matchesPreset,readReplay} from './replay.mjs'
import {exteriorMesh} from './surface.mjs'
import {samplePane,glassDepth} from './detached.mjs'
import {sampleMaterial,sampleReinforcedConcrete,thresholds} from './materials.mjs'
import {buildRebar} from './rebar.mjs'
import {anvil,beamHalfSection,bendProgress,metalDefaults,sampleMetalBeam} from './metal.mjs'

const fields=[
  ['metalYield','屈服速度',1,45,.5,'m/s'],['metalBreak','断裂速度',1.5,60,.5,'m/s'],
  ['materialThreshold','材料阈值',.5,45,.1,'m/s'],
  ['brickStrength','砖体强度倍率',1.1,5,.1,'倍'],
  ['glassThreshold','玻璃阈值',.5,45,.1,'m/s'],['rebarThreshold','钢筋断裂阈值',5,60,1,'m/s'],
  ['threshold','断裂阈值',1,45,.5,'m/s'],['sensitivity','破碎强度',.2,3,.1,'倍'],
  ['budget','单次分区上限',10,180,5,'区'],['zones','接触区域',1,16,1,'处'],
  ['resistance','材料抗性',.2,4,.1,'倍'],['cooldown','冷却时间',0,.5,.05,'秒']
]
document.body.innerHTML=`<style>
*{box-sizing:border-box}body{margin:0;overflow:hidden;background:#e3eeef;color:#143933;font:14px system-ui;font-variant-numeric:tabular-nums}
header,form,footer{position:absolute;left:24px;right:24px;display:flex;align-items:center;gap:12px}
header{top:22px;justify-content:space-between;pointer-events:none}
b{font-size:21px}small{display:block;margin-top:4px;color:#43605e}
form,footer{background:#102f30f5;color:white;padding:12px 16px;border-radius:7px}
form{top:88px;right:auto;width:248px;flex-direction:column;align-items:stretch;max-height:calc(100dvh - 168px)}
form>label,form>section{flex:none}
label,section{display:flex;justify-content:space-between;align-items:center;gap:8px}
input{accent-color:#66dfaf;min-width:0;margin:0}input[type=range]{width:100%}
output{color:#90ebcb}button,select{cursor:pointer;border:none;font:inherit;border-radius:5px;padding:7px}
select{background:#315553;color:white}button{display:grid;place-items:center;color:inherit;background:transparent}
button:hover{color:#81edc0}button:disabled{opacity:.6}
#run{background:#89e8bc;color:#123a31;font-weight:bold;flex:1}
footer{bottom:20px;margin:auto;max-width:640px;padding:6px 12px}
time{white-space:nowrap}svg{width:20px;height:20px}
#more{display:grid;gap:clamp(5px,6dvh - 38px,10px);padding-block:5px;overflow-y:auto;overscroll-behavior:contain}
#settings{display:none}
@media(max-width:860px),(max-height:650px){
header,form,footer{left:12px;right:12px}header{top:14px}b{font-size:17px}
form{width:auto;top:auto;bottom:70px;max-height:calc(100dvh - 148px);gap:6px;padding:8px 12px}
#settings{display:grid}#more{display:none;gap:10px}form.open #more{display:grid}
footer{bottom:12px}header{flex-wrap:wrap;gap:4px}
}
@media(max-width:540px){form{max-height:calc(100dvh - 182px)}}
</style>
<header><div><b>六层楼 · 落地实验</b><small>15298 / ${sample.p*100} 厘米网格</small></div><div id="stats"></div></header>
<form><label>实验对象<select id="scene"><option value="building">六层楼</option><option value="glass">单窗</option><option value="wood">木板</option><option value="brick">砖墙</option><option value="concrete">混凝土</option><option value="rebarConcrete">钢筋混凝土</option><option value="metal">金属梁</option></select></label>
<section><label>下落高度<select id="height">${heights.map(h=>'<option value="'+h+'">'+h+' 米</option>').join('')}</select></label>
<button type="button" title="损伤参数" id="settings"></button><label>损伤<input id="damage" type="checkbox"></label></section>
<div id="more"><section><label>钢筋连接<input type="checkbox" id="rebar"></label><label>互撞复裂<input type="checkbox" id="mutual" checked></label></section>${fields.map(([key,title,min,max,step])=>'<label for="'+key+'">'+title+'<output></output></label><input type="range" id="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'">').join('')}</div>
<section><button id="run">重新模拟</button><button type="button" id="reset" title="恢复默认参数"></button></section></form>
<footer><button id="play"></button><input id="seek" type="range" aria-label="回放进度" min="0" value="0"><time></time></footer>`
const $=s=>document.querySelector(s)
const form=$('form'),seek=$('#seek'),play=$('#play'),run=$('#run')
$('#settings').append(createElement(SlidersHorizontal))
$('#settings').onclick=()=>form.classList.toggle('open')
$('#reset').append(createElement(RotateCcw))
function read(){
  const kind=$('#scene').value
  const opts={height:+$('#height').value,damage:$('#damage').checked,pane:kind==='glass',kind}
  const metal=kind==='metal'
  $('#mutual').parentElement.parentElement.style.display=metal?'none':''
  $('#mutual').disabled=!opts.damage||metal
  $('#rebar').disabled=!opts.damage||!['building','rebarConcrete'].includes(kind)
  $('#rebar').parentElement.style.display=['building','rebarConcrete'].includes(kind)?'':'none'
  opts.rebar=kind==='rebarConcrete'||(kind==='building'&&$('#rebar').checked)
  opts.mutual=opts.damage&&!metal&&$('#mutual').checked
  if(metal)$('#metalBreak').min=+$('#metalYield').value+.5
  for(const [key,,,,,unit] of fields){
    const input=$('#'+key)
    if((key in metalDefaults)!==metal){
      input.style.display=input.previousElementSibling.style.display='none'
      continue
    }
    if(key==='materialThreshold')input.previousElementSibling.firstChild.nodeValue=kind==='brick'?'灰缝阈值':'材料阈值'
    if(key==='brickStrength'&&kind!=='brick'){
      input.style.display=input.previousElementSibling.style.display='none'
      continue
    }
    if(key!=='materialThreshold'||kind in thresholds)opts[key]=+input.value
    input.previousElementSibling.querySelector('output').value=input.value+' '+unit
    input.disabled=!opts.damage
    const hidden=opts.pane?!['glassThreshold','resistance'].includes(key):
      kind==='rebarConcrete'?!['rebarThreshold','threshold','sensitivity','budget','zones','resistance','cooldown'].includes(key):
      metal?false:
      kind in thresholds?!['materialThreshold','brickStrength','resistance','cooldown','zones'].includes(key):key==='materialThreshold'
    input.style.display=input.previousElementSibling.style.display=hidden?'none':''
  }
  return opts
}
function reset(){
  $('#mutual').checked=true
  setThreshold()
  for(const [key,value] of Object.entries(defaults))$('#'+key)[typeof value==='boolean'?'checked':'value']=value
  read()
}
function setThreshold(){
  $('#brickStrength').value=2.5
  const value=thresholds[$('#scene').value]
  if(value!=null)$('#materialThreshold').value=value
  if($('#scene').value==='metal'){
    $('#metalBreak').min=metalDefaults.metalYield+.5
    for(const [key,value] of Object.entries(metalDefaults))$('#'+key).value=value
  }
}
form.oninput=read
reset()
const {p}=sample
const building=readReplay(sample.data)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.1,600)
const renderer=new T.WebGLRenderer({antialias:true})
document.body.prepend(renderer.domElement)
const orbit=new OrbitControls(camera,renderer.domElement)
let dirty=true
orbit.addEventListener('change',()=>{dirty=true})
orbit.maxPolarAngle=Math.PI*.49
scene.background=new T.Color(0xe3eeef)
scene.fog=new T.Fog(0xe3eeef,105,240)
const light=new T.DirectionalLight(0xfff4d9,2.6)
light.position.set(20,32,15)
const ground=new T.Mesh(new T.PlaneGeometry(600,600),new T.MeshLambertMaterial({color:0xbecfcd}))
ground.rotation.x=-Math.PI/2
ground.position.y=-.01
scene.add(light,new T.HemisphereLight(0xffffff,0xc2cee0,1.6),ground,new T.GridHelper(360,180,0x719e99,0x9bb3b0))
const geometry=new T.BoxGeometry(p,p,p),surface=new T.MeshLambertMaterial()
const exterior=new T.MeshLambertMaterial({vertexColors:true})
const steel=new T.MeshPhongMaterial({specular:0xafcad5,shininess:38})
// 弯折外侧的连接表皮随角度展开，断开后随原刚体一起隐藏。
const foldMaterial=new T.MeshPhongMaterial({color:0x84969c,side:T.DoubleSide})
function foldSurface(){
  const h=beamHalfSection
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.Float32BufferAttribute([
    0,0,h,-1,1,h,1,1,h,0,0,-h,-1,1,-h,1,1,-h
  ],3))
  shape.setIndex([0,2,1,3,4,5,1,2,4,4,2,5])
  shape.computeVertexNormals()
  return new T.Mesh(shape,foldMaterial)
}
const fixture=anvil(p)
const outline=new T.Shape(fixture.profile.map(([x,y])=>new T.Vector2(x,y)))
const support=new T.Mesh(new T.ExtrudeGeometry(outline,{depth:fixture.depth,bevelEnabled:false}),
  new T.MeshLambertMaterial({color:0xa56334}))
support.position.z=-fixture.depth/2
support.visible=false
scene.add(support)
const glass=new T.MeshPhongMaterial({color:0x268eac,transparent:true,opacity:.48,
  depthWrite:false,specular:0xffffff,shininess:75,side:T.DoubleSide})
const rim=new T.LineBasicMaterial({color:0x11617b,transparent:true,opacity:.8})
function glazing(cells,axis){
  // Keep only exterior faces; adjoining glass cells share a continuous pane.
  const solid=new Set(cells.map(c=>[c.x,c.y,c.z].join(',')))
  const vertices=[],pos=geometry.attributes.position,normal=geometry.attributes.normal
  for(const {x,y,z} of cells)for(const face of geometry.groups){
    const i=geometry.index.getX(face.start)
    if(solid.has([x+normal.getX(i),y+normal.getY(i),z+normal.getZ(i)].join(',')))continue
    for(let j=face.start;j<face.start+face.count;j++){
      const k=geometry.index.getX(j)
      vertices.push((x+.5)*p+pos.getX(k)*(axis==='x'?glassDepth:1),
        (y+.5)*p+pos.getY(k),(z+.5)*p+pos.getZ(k)*(axis==='z'?glassDepth:1))
    }
  }
  const shell=new T.BufferGeometry()
  shell.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  shell.computeVertexNormals()
  const pane=new T.Mesh(shell,glass)
  pane.add(new T.LineSegments(new T.EdgesGeometry(shell),rim))
  return pane
}
function opaque(group,material=surface){
  const obj=new T.InstancedMesh(geometry,material,group.length)
  const matrix=new T.Matrix4(),tint=new T.Color()
  group.forEach(({x,y,z,color},i)=>{
    obj.setMatrixAt(i,matrix.makeTranslation((x+.5)*p,(y+.5)*p,(z+.5)*p))
    obj.setColorAt(i,tint.setHex(color).multiplyScalar(.94+.09*Math.sin(x*12.3+y*4.7+z*7.2)))
  })
  return obj
}
// Local coordinates keep grain and aggregate fixed on the fragments after a split.
const finishes=new Map()
function finish(kind){
  if(finishes.has(kind))return finishes.get(kind)
  const data=new Uint8Array(384*256*4)
  for(let i=0;i<data.length;i+=4){
    const x=i/4%384,y=Math.floor(i/1536)
    const noise=Math.sin(13*x+153*y)*43758.5453
    const n=noise-Math.floor(noise)
    const line=y+1.3*Math.sin(.05*x+.18*y)+2*Math.sin(.017*x+.04*y)
    const shade=kind==='wood'?210+16*n+25*Math.sin(line*.98):
      n<.035?115:185+70*n
    data[i]=data[i+1]=data[i+2]=shade
    data[i+3]=255
  }
  const map=new T.DataTexture(data,384,256)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.needsUpdate=true
  const mat=new T.MeshLambertMaterial({map,vertexColors:true})
  finishes.set(kind,mat)
  return mat
}
const mortar=new T.Color(0xd7cfc0)
function specimen(group){
  const kind=group[0].material,verts=[],uv=[],colors=[],tint=new T.Color()
  const pos=geometry.attributes.position,n=geometry.attributes.normal
  const lookup=new Map(group.map(c=>[[c.x,c.y,c.z].join(','),c]))
  for(const c of group){
    const {x,y,z}=c
    tint.setHex(c.color)
    for(const face of geometry.groups){
      const i=geometry.index.getX(face.start)
      const dx=n.getX(i),dy=n.getY(i),dz=n.getZ(i)
      if(lookup.has([x+dx,y+dy,z+dz].join(',')))continue
      // Tile the exposed face in place. A missing neighbour means a bare fracture edge.
      if(kind==='brick'){
        const span=(ax,ay,az)=>{
          const edge=d=>{
            const other=lookup.get([x+ax*d,y+ay*d,z+az*d].join(','))
            return other&&other.brickId!==c.brickId
          }
          const lo=edge(-1) ? .009/p : 0,hi=edge(1) ? .009/p : 0
          const bands=[[lo,1-hi,tint]]
          if(lo)bands.push([0,lo,mortar])
          if(hi)bands.push([1-hi,1,mortar])
          return bands
        }
        const horizontal=dx?span(0,0,1):span(1,0,0)
        const vertical=dy?span(0,0,1):span(0,1,0)
        for(const [u0,u1,a] of horizontal)for(const [v0,v1,b] of vertical){
          const color=a===mortar?mortar:b
          for(let j=face.start;j<face.start+face.count;j++){
            const k=geometry.index.getX(j)
            const u=(dx?pos.getZ(k):pos.getX(k))<0?u0:u1
            const v=(dy?pos.getZ(k):pos.getY(k))<0?v0:v1
            verts.push((x+(dx?(dx+1)/2:u))*p,(y+(dy?(dy+1)/2:v))*p,(z+(dz?(dz+1)/2:dx?u:v))*p)
            uv.push((u+(dx?z:x))*p/2.4,(v+(dy?z:y))*p/1.6)
            colors.push(color.r,color.g,color.b)
          }
        }
        continue
      }
      for(let j=face.start;j<face.start+face.count;j++){
        const k=geometry.index.getX(j)
        const u=x+.5+pos.getX(k)/p,v=y+.5+pos.getY(k)/p,w=z+.5+pos.getZ(k)/p
        verts.push(u*p,v*p,w*p)
        uv.push((dx?w:u)*p/2.4,(dy?w:v)*p/1.6)
        colors.push(tint.r,tint.g,tint.b)
      }
    }
  }
  const shape=new T.BufferGeometry()
  shape.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  shape.computeVertexNormals()
  return new T.Mesh(shape,finish(kind))
}
function mesh(track){
  const {cells:group,axis}=track
  const obj=new T.Group(),windows=[],other=[]
  for(const c of group)(c.material==='glass'?windows:other).push(c)
  if(result.metal){
    if(!track.step&&result.metal.yielded){
      for(const part of result.metal.segments)obj.add(opaque(part.cells,steel))
      track.fold=foldSurface()
      obj.add(track.fold)
    }else obj.add(opaque(other,steel))
  }else if(other.length){
    if(other[0].role==='sample')obj.add(specimen(other))
    else if(other.length>=2048)obj.add(exteriorMesh(other,p,exterior))
    else obj.add(opaque(other))
  }
  if(windows.length)obj.add(glazing(windows,axis))
  if(result?.opts.kind==='rebarConcrete'&&other.length){
    const material=new T.LineBasicMaterial({color:0xc86532,transparent:true,opacity:.8,depthTest:false})
    const positions=[]
    for(const bar of buildRebar(other,p))for(let i=1;i<bar.cells.length;i++){
      const a=bar.cells[i-1],b=bar.cells[i]
      positions.push((a.x+.5)*p,(a.y+.5)*p,(a.z+.5)*p,
        (b.x+.5)*p,(b.y+.5)*p,(b.z+.5)*p)
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    obj.add(new T.LineSegments(geometry,material))
  }
  scene.add(obj)
  return obj
}
let result,frame=0,last=0,playing=false
function resize(){
  dirty=true
  const narrow=innerWidth<=860||innerHeight<=650
  camera.aspect=innerWidth/innerHeight
  const ratio=innerHeight/(innerWidth-(narrow?0:290))
  const close=result?.opts.kind in thresholds||result?.opts.kind==='rebarConcrete'||result?.opts.kind==='metal'
  scene.fog.near=result?.opts.pane||close?10:105
  scene.fog.far=result?.opts.pane||close?32:240
  if(result?.metal){
    camera.position.set(.24,.29,1).normalize().multiplyScalar(Math.max(5.6,8.1*ratio))
    scene.fog.near=24
    scene.fog.far=60
  }else if(result?.opts.pane)camera.position.set(.35,.52,1).normalize().multiplyScalar(Math.max(3.3,3.5*ratio))
  else if(close)camera.position.set(.42,.44,1).normalize().multiplyScalar(Math.max(narrow?5:4.8,5.1*ratio))
  else camera.position.set(1,.59,1).normalize().multiplyScalar(Math.max(narrow?62:56,60*ratio))
  orbit.target.set(close&&!result.metal?-.5:0,0,0)
  camera.setViewOffset(innerWidth,innerHeight,narrow?0:-124,narrow?68:0,innerWidth,innerHeight)
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,innerHeight)
  orbit.update()
}
window.onresize=resize
resize()
function pause(value){
  dirty=true
  playing=!value
  play.title=playing?'暂停':'播放'
  play.replaceChildren(createElement(playing?Pause:Play))
  last=performance.now()
}
play.onclick=()=>{if(frame>=+seek.max)frame=0;pause(playing)}
seek.oninput=()=>{pause(true);frame=+seek.value}
async function simulate(autoplay){
  pause(true)
  const opts=read()
  form.classList.remove('open')
  run.disabled=true
  $('#scene').disabled=true
  run.textContent='计算中…'
  await new Promise(resolve=>setTimeout(resolve,40))
  try{
    const {cells,replay}=await building
    const source=opts.kind==='rebarConcrete'?sampleReinforcedConcrete():
      opts.kind==='metal'?sampleMetalBeam():
      opts.kind in thresholds?sampleMaterial(opts.kind):opts.pane?samplePane():cells
    const next=matchesPreset(opts)?replay:await drop(source,p,opts)
    const switchMode=result?.opts.kind!==opts.kind
    for(const track of result?.tracks??[]){
      scene.remove(track.mesh)
      track.mesh.traverse(obj=>{
        if(obj.isInstancedMesh)obj.dispose()
        if(obj.geometry&&obj.geometry!==geometry)obj.geometry.dispose()
      })
      delete track.mesh
    }
    result=next
    result.opts=opts
    support.visible=!!result.metal
    $('header b').textContent=$('#scene').selectedOptions[0].textContent+' · 落地实验'
    if(switchMode)resize()
    for(const track of result.tracks)track.mesh=mesh(track)
    frame=0
    seek.max=result.duration-1
    pause(!autoplay)
  }catch(e){console.error(e);$('#stats').textContent='模拟失败'}
  finally{run.disabled=false;$('#scene').disabled=false;run.textContent='重新模拟'}
}
$('#scene').onchange=()=>{setThreshold();simulate(false)}
form.onsubmit=e=>{e.preventDefault();simulate(true)}
$('#reset').onclick=()=>{reset();simulate(false)}
const toPosition=new T.Vector3(),toRotation=new T.Quaternion()
function draw(now){
  requestAnimationFrame(draw)
  if(!result||(!playing&&!dirty))return
  if(playing)frame=Math.min(+seek.max,frame+Math.max(0,now-last)*.06)
  last=now
  if(frame>=+seek.max&&playing)pause(true)
  const step=Math.floor(frame)
  seek.value=step
  const {opts,impact,metal}=result
  const bend=metal?bendProgress(metal,frame):0
  let remaining=0,count=0,largest=0
  for(const track of result.tracks){
    const pose=track.frames[step-track.step]
    track.mesh.visible=!!pose
    if(!pose)continue
    track.mesh.position.fromArray(pose)
    track.mesh.quaternion.fromArray(pose,3)
    const next=track.frames[step-track.step+1]
    if(next){
      track.mesh.position.lerp(toPosition.fromArray(next),frame-step)
      track.mesh.quaternion.slerp(toRotation.fromArray(next,3),frame-step)
    }
    if(track.fold){
      metal.segments.forEach((part,i)=>{track.mesh.children[i].rotation.z=part.angle*bend})
      const a=metal.angle*bend/2
      track.fold.visible=a>0
      track.fold.scale.set(2*beamHalfSection*Math.sin(a),2*beamHalfSection*Math.cos(a),1)
    }
    remaining+=track.cells.length
    largest=Math.max(largest,track.cells.length)
    count++
  }
  const falling=result.tracks[0]
  const progress=Math.min(1,Math.max(0,(frame-impact.step)/130))
  const close=opts.kind in thresholds||opts.kind==='rebarConcrete'||opts.kind==='metal'
  const zoomOut=({glass:.6,concrete:.34,brick:.53,wood:.28,rebarConcrete:.28,metal:.20})[opts.kind]??.34
  camera.zoom=1-zoomOut*progress*progress*(3-2*progress)
  camera.updateProjectionMatrix()
  const focus=metal?fixture.height+beamHalfSection-.5*Math.min(1,progress*4):(opts.pane ? .6 : close ? .8 : 8)
  const y=focus+(step<impact.step?Math.max(0,falling.mesh.position.y-falling.frames[0][1]+opts.height):0)
  camera.position.y+=y-orbit.target.y
  orbit.target.y=y
  orbit.update()
  const mutual=result.breaks.filter(b=>b.mutual&&b.step<=step).length
  const glassBreaks=result.breaks.filter(b=>b.glass&&b.step<=step).length
  const exposed=result.breaks.filter(b=>b.step<=step).reduce((n,b)=>n+b.rebarExposed,0)
  const brokenBars=result.breaks.filter(b=>b.step<=step).reduce((n,b)=>n+b.rebarBroken,0)
  const mode=opts.kind==='rebarConcrete'?'钢筋暴露 '+exposed+' · 断裂 '+brokenBars:
    close?'断裂 '+result.breaks.filter(b=>b.step<=step).length+' 次':
    opts.pane?'玻璃破碎 '+glassBreaks+' 次':opts.rebar?'有配筋':'无配筋'
  $('header small').textContent=mode+' · 最大块 '+Math.round(largest*100/remaining)+'%'
  if(opts.kind==='brick'){
    let mortar=0,brick=0
    for(const hit of result.bondDamage)if(hit.step<=step){
      mortar+=hit.mortar
      brick+=hit.brick
    }
    $('header small').textContent='断面数：灰缝 '+mortar+' · 砖体 '+brick
  }
  if(metal){
    const state=step<impact.step?'未撞击':!opts.damage?'损伤关闭':!metal.yielded?'未屈服':
      count>1?'已断裂':'已屈服 · 弯角 '+(metal.angle*bend*180/Math.PI).toFixed(1)+'°'
    $('header small').textContent=state+' · 最大块 '+Math.round(largest*100/remaining)+'%'
  }
  const setting=metal?'中央支点':opts.mutual?'互撞复裂 '+mutual+' 次':'仅撞地断裂'
  const speed=metal&&step<impact.step?'':('首撞 '+impact.speed.toFixed(2)+' m/s · ')
  const stats=opts.height+' 米 · '+(opts.damage?setting:'损伤关闭')+(' · '+p*100+' 厘米网格')+'<small>'+speed+count+' 块 · '+remaining+' 格</small>'
  if($('#stats').innerHTML!==stats)$('#stats').innerHTML=stats
  $('time').textContent=(frame/60).toFixed(1)+' 秒'
  renderer.render(scene,camera)
  dirty=false
}
requestAnimationFrame(draw)
simulate(false)
