import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createElement,Building2,Footprints,PanelsTopLeft,Scan,BrickWall,Tags,RotateCcw,Minus,Plus} from 'lucide'
import {generateFloor} from '../../src/game/interior/plan.ts'
import {center} from '../../src/game/interior/grid.ts'

const el=id=>document.getElementById(id)
const icons={Building2,Footprints,PanelsTopLeft,Scan,BrickWall,Tags,RotateCcw,Minus,Plus}
for(const node of document.querySelectorAll('[data-icon]'))node.replaceWith(createElement(icons[node.dataset.icon]))
const record=JSON.parse(el('data').textContent)
const floors=record.stories.map(s=>generateFloor(record,s.level))
const origin=center(floors[1].reserved.find(r=>r.type==='stairs').bounds)
const canvas=document.querySelector('canvas')
const renderer=new T.WebGLRenderer({canvas,antialias:true})
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
const scene=new T.Scene()
scene.background=new T.Color(0xedf1f0)
const camera=new T.OrthographicCamera(-1,1,1,-1,.1,150)
const controls=new OrbitControls(camera,canvas)
controls.minZoom=.55
controls.maxZoom=9
controls.maxPolarAngle=1.46
controls.zoomToCursor=true
const sun=new T.DirectionalLight(0xfff6e9,2.1)
sun.position.set(-6,18,10)
sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-11,right:11,top:11,bottom:-11,near:.1,far:55})
sun.shadow.camera.updateProjectionMatrix()
sun.shadow.bias=-.0003
const base=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.16}))
base.rotation.x=-Math.PI/2
base.position.y=-.55
base.receiveShadow=true
scene.add(sun,new T.HemisphereLight(0xffffff,0xdbe8ed,1.82),base)
const geo=new T.BoxGeometry(),material=new T.MeshStandardMaterial({roughness:.91})
let level=2,full=false,stairs=false,top=false,tags=false,mesh
const labels=[]
function draw(){
  renderer.render(scene,camera)
  el('labels').hidden=!tags
  if(!tags)return
  const occupied=[]
  for(const [node,position] of labels){
    const p=position.clone().project(camera)
    const x=canvas.clientWidth*(1+p.x)/2,y=canvas.clientHeight*(1-p.y)/2
    node.style.left=x+'px'
    node.style.top=y+'px'
    node.hidden=false
    const w=node.offsetWidth/2+2,h=node.offsetHeight/2+2
    node.hidden=x<w||y<h||x>canvas.clientWidth-w||y>canvas.clientHeight-h||
      occupied.some(b=>Math.abs(b.x-x)<b.w+w&&Math.abs(b.y-y)<b.h+h)
    if(!node.hidden)occupied.push({x,y,w,h})
  }
}
function frame(){
  const w=canvas.clientWidth,h=canvas.clientHeight
  renderer.setSize(w,h,false)
  controls.target.set(0,top?0:full?1.35:.56,0)
  const rotation=w<h?Math.PI/2:0
  camera.position.setFromSphericalCoords(40,top ? .001 : stairs ? .81 : .61,rotation+(top?0:stairs?-.53:.19)).add(controls.target)
  camera.lookAt(controls.target)
  camera.updateMatrixWorld()
  const bounds=stairs?new T.Box3(new T.Vector3(-3.45,-.55,-1.56),new T.Vector3(2.5,2.5,1.56)):
    new T.Box3(new T.Vector3(-8.55,-.4,-4.05),new T.Vector3(8.55,full?3.4:1.68,4.05))
  const span=bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3())
  const scale=Math.max(span.x/w,span.y/h)*1.045
  Object.assign(camera,{left:-w*scale/2,right:w*scale/2,top:h*scale/2,bottom:-h*scale/2,zoom:1})
  camera.updateProjectionMatrix()
  controls.update()
  draw()
}
function refresh(){
  const floor=floors[level-1],boxes=[]
  const {base:y0}=floor
  function add(x,y,z,w,h,d,color){
    if(h>1e-6)boxes.push([x-origin.x,y-y0,z-origin.z,w,h,d,color])
  }
  const palette={wall:0x40575a,column:0x415660,window:0x64b1cc,door:0xa75e32,beam:0x577075}
  for(const {role,box:[x,y,z,w,h,d]} of record.members){
    if(role==='ground'||role==='slab'){
      if(Math.abs(y+h/2-y0)<1e-5)add(x,y,z,w,h,d,0xb9a893)
    }else if(role in palette){
      const lo=Math.max(y-h/2,y0),hi=Math.min(y+h/2,full?floor.top-.18:y0+1.02)
      add(x,(lo+hi)/2,z,w,hi-lo,d,palette[role])
    }
  }
  function furniture(p){
    if(p.id.endsWith('/ceiling')||p.id.includes('/light/'))return
    if(p.pixelPitch){
      if(full)for(const b of p.profile)add(b.x,b.y,b.z,b.width,b.height,b.depth,b.color)
      return
    }
    const bottom=p.y-p.height/2
    const h=full||p.kind!=='wall'?p.height:Math.min(p.height,y0+.85-bottom)
    add(p.x,bottom+h/2,p.z,p.width,h,p.depth,p.color)
    if(p.flooring){
      const tile=p.flooring==='tile'
      const lines=Math.round(p.depth/(tile ? .42 : .19))
      for(let i=1;i<lines;i++)add(p.x,p.y+.0106,p.z+p.depth*(i/lines-.5),p.width,.001,.009,tile?0x95ada9:0xb78e68)
      if(tile)for(let i=.41;i<p.width;i+=.41)add(p.x-p.width/2+i,p.y+.0106,p.z,.009,.001,p.depth,0x95ada9)
    }
  }
  // 剖切时保留本层的上行段和下层的到达段，避免上方回程遮住下行洞口。
  const flight=p=>p.kind==='step'||p.kind==='rail'
  for(const p of floor.parts){
    if(!full&&level>1&&flight(p)&&p.z>origin.z+.001)continue
    furniture(p)
  }
  if(level>1){
    const below=floors[level-2]
    const platform=below.parts.find(p=>p.kind==='step'&&p.depth>1.5)
    for(const p of below.parts){
      if(flight(p)&&(p.z>origin.z||p===platform||level===5)){
        furniture({...p,color:new T.Color(p.color).multiplyScalar(Math.max(.28,1-(y0-p.y)*.38)).getHex()})
      }
    }
    const bottom=platform.y-platform.height/2
    const hole=floor.reserved.find(r=>r.type==='stairs').bounds
    // 井内的下层剖切面只用于衬出深度，不加入游戏碰撞。
    add(origin.x,bottom-.02,origin.z,hole.x1-hole.x0,.04,hole.z1-hole.z0,0x34494b)
    for(const side of [-1,1]){
      add(origin.x,(bottom+y0)/2,origin.z+side*1.005,4.1,y0-bottom,.01,0x50676a)
    }
  }
  if(mesh){scene.remove(mesh);mesh.dispose()}
  mesh=new T.InstancedMesh(geo,material,boxes.length)
  const matrix=new T.Matrix4()
  boxes.forEach(([x,y,z,w,h,d,color],index)=>{
    mesh.setMatrixAt(index,matrix.makeScale(w,h,d).setPosition(x,y,z))
    mesh.setColorAt(index,new T.Color(color))
  })
  mesh.castShadow=mesh.receiveShadow=true
  scene.add(mesh)
  el('labels').replaceChildren()
  labels.length=0
  function label(text,x,z,unit=''){
    const node=document.createElement('span')
    node.textContent=text
    node.dataset.unit=unit
    el('labels').append(node)
    labels.push([node,new T.Vector3(x,.86,z)])
  }
  if(stairs){
    if(level<5)label('上行',-.64,-.55)
    if(level>1)label('下行',-.64,.55)
    label('半层平台',1.55,0)
  }else label('楼梯间',0,0)
  if(level>1)label('公共走廊',-.4,-2.48)
  for(const {name,bounds,unit} of floor.rooms){
    const {x,z}=center(bounds)
    const prefix=name==='客厅' && unit ? (unit==='front'?'前户 · ':'后户 · ') : ''
    label(prefix+name,x-origin.x,z-origin.z,unit)
  }
  el('summary').textContent=level===1?'首层商铺':'前户一室 · 后户两室'
  el('play').href='../../纽约街角-预览.html#sample&walkup='+level
  for(const b of document.querySelectorAll('nav button'))b.ariaPressed=String(+b.value===level)
  for(const [id,active] of Object.entries({top,stairs,tags,walls:full}))el(id).ariaPressed=String(active)
  frame()
}
for(const f of floors){
  const button=document.createElement('button')
  button.textContent=f.level+' 层'
  button.value=f.level
  button.onclick=()=>{level=f.level;refresh()}
  document.querySelector('nav').append(button)
}
el('top').onclick=()=>{top=!top;refresh()}
el('stairs').onclick=()=>{stairs=!stairs;refresh()}
el('walls').onclick=()=>{full=!full;refresh()}
el('tags').onclick=()=>{tags=!tags;el('tags').ariaPressed=String(tags);draw()}
el('reset').onclick=()=>{full=stairs=top=tags=false;refresh()}
for(const id of ['in','out'])el(id).onclick=()=>{
  camera.zoom=T.MathUtils.clamp(camera.zoom*(id==='in'?1.25:.8),controls.minZoom,controls.maxZoom)
  camera.updateProjectionMatrix()
  draw()
}
controls.addEventListener('change',()=>{
  if(top&&controls.getPolarAngle()>.01){top=false;el('top').ariaPressed='false'}
  draw()
})
new ResizeObserver(frame).observe(canvas)
refresh()
