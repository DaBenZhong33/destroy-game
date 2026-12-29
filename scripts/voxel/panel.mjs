import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createElement,Play,Pause,RotateCcw,SlidersHorizontal} from 'lucide'
import {defaults,heights} from './energy.mjs'
import {drop} from './drop.mjs'

const fields=[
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
form{top:100px;right:auto;width:248px;display:grid;max-height:calc(100dvh - 200px);overflow:auto}
label,section{display:flex;justify-content:space-between;align-items:center;gap:8px}
input{accent-color:#66dfaf;min-width:0;margin:0}input[type=range]{width:100%}
output{color:#90ebcb}button,select{cursor:pointer;border:none;font:inherit;border-radius:5px;padding:7px}
select{background:#315553;color:white}button{display:grid;place-items:center;color:inherit;background:transparent}
button:hover{color:#81edc0}button:disabled{opacity:.6}
#run{background:#89e8bc;color:#123a31;font-weight:bold;flex:1}
footer{bottom:20px;margin:auto;max-width:640px;padding:6px 12px}
time{white-space:nowrap}svg{width:20px;height:20px}
#more{display:grid;gap:10px;padding-block:5px}
#settings{display:none}
@media(max-width:860px),(max-height:650px){
header,form,footer{left:12px;right:12px}header{top:14px}b{font-size:17px}
form{width:auto;top:auto;bottom:70px;max-height:calc(100dvh - 148px);gap:6px;padding:8px 12px}
#settings{display:grid}#more{display:none}form.open #more{display:grid}
footer{bottom:12px}header{flex-wrap:wrap;gap:4px}
}
</style>
<header><div><b>六层楼 · 落地实验</b><small>15298 / 20 厘米网格</small></div><div id="stats"></div></header>
<form><section><label>下落高度<select id="height">${heights.map(h=>'<option value="'+h+'">'+h+' 米</option>').join('')}</select></label>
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
  const opts={height:+$('#height').value,damage:$('#damage').checked}
  $('#mutual').disabled=!opts.damage
  $('#rebar').disabled=!opts.damage
  opts.rebar=$('#rebar').checked
  opts.mutual=opts.damage&&$('#mutual').checked
  for(const [key,,,,,unit] of fields){
    const input=$('#'+key)
    opts[key]=+input.value
    input.previousElementSibling.querySelector('output').value=input.value+' '+unit
    input.disabled=!opts.damage
  }
  return opts
}
function reset(){
  $('#mutual').checked=true
  for(const [key,value] of Object.entries(defaults))$('#'+key)[typeof value==='boolean'?'checked':'value']=value
  read()
}
form.oninput=read
reset()
const {p,packed}=sample
const cells=packed.map(([x,y,z,color,material,role])=>({x,y,z,color,material,role}))
const scene=new T.Scene(),camera=new T.PerspectiveCamera(39,1,.1,600)
const renderer=new T.WebGLRenderer({antialias:true})
document.body.prepend(renderer.domElement)
const orbit=new OrbitControls(camera,renderer.domElement)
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
function mesh(group){
  const obj=new T.InstancedMesh(geometry,surface,group.length)
  const matrix=new T.Matrix4(),tint=new T.Color()
  group.forEach(({x,y,z,color},i)=>{
    obj.setMatrixAt(i,matrix.makeTranslation((x+.5)*p,(y+.5)*p,(z+.5)*p))
    obj.setColorAt(i,tint.setHex(color).multiplyScalar(.94+.09*Math.sin(x*12.3+y*4.7+z*7.2)))
  })
  scene.add(obj)
  return obj
}
function resize(){
  const narrow=innerWidth<=860||innerHeight<=650
  camera.aspect=innerWidth/innerHeight
  camera.position.set(1,.59,1).normalize().multiplyScalar(Math.max(narrow?62:56,60*innerHeight/(innerWidth-(narrow?0:290))))
  orbit.target.set(0,0,0)
  camera.setViewOffset(innerWidth,innerHeight,narrow?0:-124,narrow?46:0,innerWidth,innerHeight)
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,innerHeight)
  orbit.update()
}
window.onresize=resize
resize()
let result,frame=0,last=0,playing=false
function pause(value){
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
  run.textContent='计算中…'
  await new Promise(resolve=>setTimeout(resolve,40))
  try{
    const next=await drop(cells,p,opts)
    for(const track of result?.tracks??[]){
      scene.remove(track.mesh)
      track.mesh.dispose()
    }
    result=next
    result.opts=opts
    for(const track of result.tracks)track.mesh=mesh(track.cells)
    frame=0
    seek.max=result.duration-1
    pause(!autoplay)
  }catch(e){console.error(e);$('#stats').textContent='模拟失败'}
  finally{run.disabled=false;run.textContent='重新模拟'}
}
form.onsubmit=e=>{e.preventDefault();simulate(true)}
$('#reset').onclick=()=>{reset();simulate(false)}
const toPosition=new T.Vector3(),toRotation=new T.Quaternion()
function draw(now){
  requestAnimationFrame(draw)
  if(!result)return
  if(playing)frame=Math.min(+seek.max,frame+Math.max(0,now-last)*.06)
  last=now
  if(frame>=+seek.max&&playing)pause(true)
  const step=Math.floor(frame)
  seek.value=step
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
    remaining+=track.cells.length
    largest=Math.max(largest,track.cells.length)
    count++
  }
  const {opts,impact}=result
  const falling=result.tracks[0]
  const progress=Math.min(1,Math.max(0,(frame-impact.step)/130))
  camera.zoom=1-.34*progress*progress*(3-2*progress)
  camera.updateProjectionMatrix()
  const y=8+(step<impact.step?Math.max(0,falling.mesh.position.y-falling.frames[0][1]+opts.height):0)
  camera.position.y+=y-orbit.target.y
  orbit.target.y=y
  orbit.update()
  const mutual=result.breaks.filter(b=>b.mutual&&b.step<=step).length
  $('header small').textContent=(opts.rebar?'有配筋':'无配筋')+' · 最大块 '+Math.round(largest*100/cells.length)+'%'
  const stats=opts.height+' 米 · '+(opts.damage?(opts.mutual?'互撞复裂 '+mutual+' 次':'仅撞地断裂'):'损伤关闭')+'<small>首撞 '+impact.speed.toFixed(2)+' m/s · '+count+' 块 · '+remaining+' 格</small>'
  if($('#stats').innerHTML!==stats)$('#stats').innerHTML=stats
  $('time').textContent=(frame/60).toFixed(1)+' 秒'
  renderer.render(scene,camera)
}
requestAnimationFrame(draw)
simulate(false)
