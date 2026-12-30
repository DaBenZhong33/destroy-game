import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createElement,Pause,Play,RotateCcw} from 'lucide'
import {assertPitch} from './pitch.mjs'

const {pitch:p,tracks,stages,base,damage,precut}=replay
assertPitch(p)

document.body.innerHTML=`<style>
body{margin:0;overflow:hidden;font:15px system-ui;color:#16312e}
header,footer{position:absolute;left:5%;right:5%;display:flex;align-items:center;gap:14px}
header{top:5%;justify-content:space-between;pointer-events:none}
b{font-size:21px}small{display:block;margin-top:5px}
footer{bottom:5%;background:#132d2df2;padding:10px 16px;color:white;border-radius:7px;max-width:740px;margin:auto}
button{display:grid;place-items:center;background:none;border:none;color:white;cursor:pointer;padding:4px}
button:hover{color:#7be6be}input{flex:1;min-width:0;accent-color:#67dcb6}
output{font-variant-numeric:tabular-nums}
</style><header><div><b>六层楼 · 破坏回放</b><small>15298 / ${p*100} 厘米网格 / ${precut?'预切缝':damage?'碰撞损伤开启':'碰撞损伤关闭'}</small></div><strong></strong></header>
<footer><button></button><input aria-label="回放进度" type="range" min="0" value="0"><output></output><button title="重新播放"></button></footer>`
const [toggle,reset]=document.querySelectorAll('button')
const slider=document.querySelector('input'),label=document.querySelector('strong')
const renderer=new T.WebGLRenderer({antialias:true})
document.body.prepend(renderer.domElement)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(40,1,.1,500)
scene.background=new T.Color(0xe1ebea)
scene.fog=new T.Fog(0xe1ebea,150,240)
const controls=new OrbitControls(camera,renderer.domElement)
controls.target.set(3,9,-1)
controls.maxPolarAngle=Math.PI*.49
function resize(){
  camera.aspect=innerWidth/innerHeight
  camera.position.set(.83,.42,1).normalize().multiplyScalar(Math.max(53,72/camera.aspect)).add(controls.target)
  scene.fog.near=camera.position.length()+28
  scene.fog.far=scene.fog.near+100
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,innerHeight)
  controls.update()
}
window.addEventListener('resize',resize)
resize()
const sun=new T.DirectionalLight(0xfff4d9,2.5)
sun.position.set(-20,35,15)
scene.add(sun,new T.HemisphereLight(0xffffff,0xb9c7dc,1.65))
const floor=new T.Mesh(new T.PlaneGeometry(400,400),new T.MeshLambertMaterial({color:0xc5d3d0}))
floor.rotation.x=-Math.PI/2
floor.position.y=p-.01
const grid=new T.GridHelper(180,90,0x91aaa7,0xa7bdb8)
grid.position.y=p-.005
scene.add(floor,grid)
const released=tracks.filter(t=>!t.step).reduce((sum,t)=>sum+t.cells.length/4,0)
const box=new T.BoxGeometry(p,p,p),material=new T.MeshLambertMaterial()
function mesh(cells){
  const obj=new T.InstancedMesh(box,material,cells.length/4)
  const matrix=new T.Matrix4(),color=new T.Color()
  for(let i=0;i<cells.length;i+=4){
    const [x,y,z,tint]=cells.slice(i,i+4)
    obj.setMatrixAt(i/4,matrix.makeTranslation((x+.5)*p,(y+.5)*p,(z+.5)*p))
    obj.setColorAt(i/4,color.setHex(tint).multiplyScalar(.93+.09*Math.sin(x*12.3+y*4.7+z*7.2)))
  }
  scene.add(obj)
  return obj
}
mesh(base)
const cuts=stages.map(s=>mesh(s[1]))
for(const t of tracks)t.mesh=mesh(t.cells)
const begin=(stages.length-1)*42,end=begin+239
slider.max=end
let frame=0,playing=false,last=performance.now()
function play(value){
  playing=value
  toggle.replaceChildren(createElement(value?Pause:Play))
  toggle.title=value?'暂停':'播放'
  last=performance.now()
}
reset.append(createElement(RotateCcw))
reset.onclick=()=>{frame=0;play(true)}
toggle.onclick=()=>{if(frame>=end)frame=0;play(!playing)}
slider.oninput=()=>{play(false);frame=Number(slider.value)}
play(false)
function draw(now){
  if(playing)frame=Math.min(end,frame+(now-last)*.06)
  last=now
  if(frame>=end&&playing)play(false)
  slider.value=Math.floor(frame)
  const phase=Math.floor(frame/42),step=Math.max(0,Math.floor(frame-begin))
  cuts.forEach((m,i)=>m.visible=i>phase)
  let count=0,remaining=0
  for(const t of tracks){
    const pose=t.frames[step-t.step]
    t.mesh.visible=!!pose
    if(!pose)continue
    count++
    remaining+=t.cells.length/4
    t.mesh.position.fromArray(pose)
    t.mesh.quaternion.fromArray(pose,3)
  }
  label.textContent=frame<begin?stages[phase][0]:count+' 块 · 撞损 '+(released-remaining)+' 格'
  document.querySelector('output').textContent=(frame/60).toFixed(1)+' 秒'
  renderer.render(scene,camera)
  requestAnimationFrame(draw)
}
requestAnimationFrame(draw)
