import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createElement,Building2,Footprints,PanelsTopLeft,Scan,BrickWall,Tags,RotateCcw,Minus,Plus} from 'lucide'
import {generateFloor} from '../../src/game/interior/plan.ts'
import {center} from '../../src/game/interior/grid.ts'
import {walkupSite,stairAxes} from '../../src/game/interior/walkup.ts'

const el=id=>document.getElementById(id)
const icons={Building2,Footprints,PanelsTopLeft,Scan,BrickWall,Tags,RotateCcw,Minus,Plus}
for(const node of document.querySelectorAll('[data-icon]'))node.replaceWith(createElement(icons[node.dataset.icon]))
const records=JSON.parse(el('data').textContent)
let record,floors,axes,origin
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
sun.position.set(-10,30,16)
sun.castShadow=true
sun.shadow.mapSize.set(2048,2048)
Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:.1,far:60})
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
  const {u,sign,length,width,rect}=axes
  const bounds=mesh.boundingBox.clone()
  bounds.min.y=-.4
  if(stairs){
    const r=rect(-length/2-1.4,length/2+.45,-width/2-.56,width/2+.56)
    bounds.min.set(r.x0-origin.x,-.55,r.z0-origin.z)
    bounds.max.set(r.x1-origin.x,full?bounds.max.y:2.45,r.z1-origin.z)
  }
  bounds.getCenter(controls.target)
  const rotation=(u==='x'?0:-Math.PI/2)+(sign<0?Math.PI:0)+(w<h?Math.PI/2:0)
  camera.position.setFromSphericalCoords(40,top ? .001 : stairs ? .81 : .61,rotation+(top?0:stairs?-.53:.19)).add(controls.target)
  camera.lookAt(controls.target)
  camera.updateMatrixWorld()
  const span=bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3())
  const scale=Math.max(span.x/w,span.y/h)*1.045
  Object.assign(camera,{left:-w*scale/2,right:w*scale/2,top:h*scale/2,bottom:-h*scale/2,zoom:1})
  camera.updateProjectionMatrix()
  controls.update()
  draw()
}
function refresh(){
  const floor=floors[level-1],boxes=[]
  const {v,width,length,rect}=axes
  const last=level===floors.length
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
    if(!full&&level>1&&flight(p)&&p[v]>origin[v]+.001)continue
    furniture(p)
  }
  if(level>1){
    const below=floors[level-2]
    const steps=below.parts.filter(p=>p.kind==='step')
    const platform=steps[steps.length/2-1]
    for(const p of below.parts){
      if(flight(p)&&(p[v]>origin[v]||p===platform||last)){
        furniture({...p,color:new T.Color(p.color).multiplyScalar(Math.max(.28,1-(y0-p.y)*.38)).getHex()})
      }
    }
    const bottom=platform.y-platform.height/2
    const hole=floor.reserved.find(r=>r.type==='stairs').bounds
    // 井内的下层剖切面只用于衬出深度，不加入游戏碰撞。
    add(origin.x,bottom-.02,origin.z,hole.x1-hole.x0,.04,hole.z1-hole.z0,0x34494b)
    for(const side of [-1,1]){
      const edge=rect(-length/2,length/2,side*width/2,side*(width/2+.01))
      const {x,z}=center(edge)
      add(x,(bottom+y0)/2,z,edge.x1-edge.x0,y0-bottom,edge.z1-edge.z0,0x50676a)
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
  mesh.computeBoundingBox()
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
    function mark(text,a,b){
      const {x,z}=center(rect(a,a,b,b))
      label(text,x-origin.x,z-origin.z)
    }
    if(!last)mark('上行',-length*.16,-width*.28)
    if(level>1)mark('下行',-length*.16,width*.28)
    mark('半层平台',length/2-width/4,0)
  }else label('楼梯间',0,0)
  const hall=floor.parts.find(p=>p.id.endsWith('/lobby/flooring')||p.id.endsWith('/hall-1/flooring'))
  if(!stairs&&hall)label('公共走廊',hall.x-origin.x,hall.z-origin.z)
  if(!stairs)for(const {name,bounds,unit} of floor.rooms){
    const {x,z}=center(bounds)
    const front=unit==='front'
    const prefix=name==='客厅' && unit ? (front?'前户 · ':'后户 · ') : ''
    const text=name==='客厅兼厨房'?(front?'前户客厨':'后户客厨'):prefix+name
    label(text,x-origin.x,z-origin.z,unit)
  }
  function type(unit){
    const rooms=floor.rooms.filter(r=>r.unit===unit)
    if(rooms.some(r=>r.name==='客厅兼厨房'))return '紧凑一室'
    return rooms.some(r=>r.name==='次卧')?'两室':'一室'
  }
  el('summary').textContent=level===1?'首层商铺':'前户'+type('front')+' · 后户'+type('rear')
  el('play').href='../../纽约街角-预览.html#sample&walkup='+level+'&building='+record.id
  for(const b of document.querySelectorAll('nav button'))b.ariaPressed=String(+b.value===level)
  for(const [id,active] of Object.entries({top,stairs,tags,walls:full}))el(id).ariaPressed=String(active)
  frame()
}
function choose(){
  record=records.find(r=>r.id===el('building').value)
  floors=record.stories.map(s=>generateFloor(record,s.level))
  axes=stairAxes(floors[0])
  origin=axes.at
  level=Math.min(level,floors.length)
  document.title=record.id.slice(1,-3)+' 号楼 · 公寓试装'
  const nav=document.querySelector('nav')
  nav.replaceChildren()
  if(floors.length>6){
    const select=document.createElement('select')
    select.id='level'
    select.ariaLabel='选择楼层'
    for(const f of floors)select.add(new Option(f.level+' 层',f.level))
    select.value=level
    select.onchange=()=>{level=+select.value;refresh()}
    nav.append(select)
  }else for(const f of floors){
    const button=document.createElement('button')
    button.textContent=f.level+' 层'
    button.value=f.level
    button.onclick=()=>{level=f.level;refresh()}
    nav.append(button)
  }
  refresh()
}
records.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}))
for(const r of records)el('building').add(new Option(r.id.slice(1,-3)+' 号楼',r.id))
el('building').value=walkupSite
el('building').onchange=choose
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
choose()
new ResizeObserver(frame).observe(canvas)
