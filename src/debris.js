import * as T from 'three';
import * as C from 'cannon-es';
import materials from './materials.json';

export function createDebris(world,audio) {
  const simulation=new C.World({gravity:new C.Vec3(0,-12,0),allowSleep:true});
  simulation.broadphase=new C.SAPBroadphase(simulation);
  simulation.solver.iterations=5;
  simulation.defaultContactMaterial.restitution=.19;
  const V=C.Vec3, objects=[], walls=new Map();
  const cube=new T.BoxGeometry(),material=new T.MeshLambertMaterial();
  const max=96,mesh=new T.InstancedMesh(cube,material,max);
  mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.count=0;world.scene.add(mesh);
  const proxy=new T.Object3D(), center=new T.Vector3(),size=new T.Vector3(),dest=new T.Vector3();
  let held=null;
  for(const part of world.colliders) {
    const b=part.bounds;
    b.getCenter(center);b.getSize(size);
    const body=new C.Body({mass:0,shape:new C.Box(new V(size.x*.5,size.y*.5,size.z*.5)),
      position:new V(center.x,center.y,center.z),collisionFilterGroup:2,collisionFilterMask:1});
    walls.set(part,body);
    simulation.addBody(body);
  }
  function remove(obj){
    if(obj===held)held=null;
    simulation.removeBody(obj.body);objects.splice(objects.indexOf(obj),1);
  }
  function chunk(p,dimensions,color,kind,drift=1) {
    if(objects.length>=max)remove(objects.find(o=>o!==held));
    const {x,y,z}=dimensions;
    const body=new C.Body({mass:Math.max(.1,x*y*z*5),shape:new C.Box(new V(x/2,y/2,z/2)),
      position:new V(p.x,p.y,p.z),angularDamping:.45,linearDamping:.28,sleepSpeedLimit:.26,sleepTimeLimit:.52});
    const rnd=()=>(Math.random()-.5)*drift;
    body.velocity.set(rnd()*4,(1.1+Math.random()*2)*drift,rnd()*4);
    body.angularVelocity.set(rnd()*9,rnd()*9,rnd()*9);
    body.addEventListener('collide',({contact})=>{
      const speed=Math.abs(contact.getImpactVelocityAlongNormal());
      if(speed>1.6)audio.land(kind,speed);
    });
    simulation.addBody(body);
    const obj={body,dimensions,color:new T.Color(color),life:drift?16+Math.random()*6:Infinity};
    objects.push(obj);return obj;
  }
  function breakPart({part,point:at,normal},grab=false) {
    const g=part.group;
    if(!g.kind||!g.active)return false;
    world.show(g,false);
    for(const member of g.parts) if(walls.has(member))simulation.removeBody(walls.get(member));
    if(grab) {
      const extent=g.bounds.getSize(new T.Vector3());
      extent.multiplyScalar(Math.min(1,.78/Math.max(extent.x,extent.y,extent.z)));
      extent.max(new T.Vector3(.09,.09,.09));
      held=chunk(at,extent,part.color,g.kind,0);
    } else {
      const glass=g.kind==='glass';
      const {fragments,dimensions}=materials[g.kind];
      const scale=Math.min(1,g.bounds.getSize(size).length()*.85);
      for(let i=0;i<fragments;i++){
        const h=(.075+Math.random()*.19)*(glass?.76:1)*scale;
        const offset=new T.Vector3().randomDirection().multiplyScalar(Math.random()*.32*scale);
        const pos=offset.projectOnPlane(normal).addScaledVector(normal,.04+Math.random()*.16).add(at);
        const dims=new T.Vector3(...dimensions).multiplyScalar(h);
        dims.z*=.68+Math.random()*.56;
        const tint=new T.Color(glass?0xaedff3:part.color).multiplyScalar(.76+Math.random()*.42);
        const obj=chunk(pos,dims,tint,g.kind);
        obj.body.velocity.x+=normal.x*1.4;
        obj.body.velocity.z+=normal.z*1.4;
      }
    }
    return true;
  }
  function catchLoose(ray,distance) {
    let nearest=distance;
    for(const obj of objects) {
      center.copy(obj.body.position);
      if(ray.distanceSqToPoint(center)>Math.pow(obj.dimensions.length()*.5+.19,2))continue;
      const d=ray.origin.distanceTo(center);
      if(d<nearest){nearest=d;held=obj;}
    }
    return !!held;
  }
  function tick(dt,ray){
    if(held) {
      const body=held.body;
      const obstruction=world.hit(ray,2.5);
      ray.at(Math.max(.5,obstruction?obstruction.distance-.46:2.2),dest);
      body.wakeUp();
      body.velocity.set((dest.x-body.position.x)*12,(dest.y-body.position.y)*12+.62,(dest.z-body.position.z)*12);
      body.angularVelocity.scale(.8,body.angularVelocity);
      held.life=Infinity;
    }
    if(!objects.length){mesh.count=0;return;}
    simulation.step(1/60,dt,5);
    for(let i=objects.length-1;i>=0;i--) {
      const obj=objects[i];
      if((obj.life-=dt)<0||obj.body.position.y< -8)remove(obj);
    }
    mesh.count=objects.length;
    objects.forEach((obj,i)=>{
      proxy.position.copy(obj.body.position);proxy.quaternion.copy(obj.body.quaternion);
      proxy.scale.copy(obj.dimensions).multiplyScalar(Math.min(1,obj.life*2));
      proxy.updateMatrix();mesh.setMatrixAt(i,proxy.matrix);mesh.setColorAt(i,obj.color);
    });
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
  function reset(){
    for(const obj of [...objects])remove(obj);
    for(const [part,body] of walls)if(!part.group.active)simulation.addBody(body);
    for(const group of world.groups.values())if(!group.active)world.show(group,true);
    mesh.count=0;
  }
  return {breakPart,catchLoose,tick,reset,release(){held=null;},get held(){return !!held;},get count(){return objects.length;}};
}
