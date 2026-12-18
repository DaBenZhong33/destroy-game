import * as T from 'three/webgpu';
import type {ApartmentPart} from '../world/apartment';
import type {Cut} from '../destruction/fracture';

// 只为本次由实心变为空的格子分配实例。弹跳和滚动是局部特效，大块仍由 Rapier 接管。
export function voxels(scene:T.Scene) {
  const pool = Array.from({length:3200},()=>({
    position:new T.Vector3(), velocity:new T.Vector3(), tint:new T.Color(), scale:new T.Vector3(),
    age:0, life:0, angle:0, spin:0, floor:0,
  }));
  const geometry = new T.BoxGeometry();
  const color = [];
  for (let i=0;i<24;i++) {
    const value = [1,.91,1.12,.53,.84,.76][i>>2];
    color.push(value,value,value);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
  const mesh = new T.InstancedMesh(geometry,new T.MeshLambertMaterial({vertexColors:true}),pool.length);
  mesh.setColorAt(0,new T.Color());
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count=0;
  mesh.name='破口散块';
  scene.add(mesh);
  const helper = new T.Object3D();
  let next=0, total=0;
  function emit(p:ApartmentPart, cut:Cut, dir:T.Vector3, x:number,y:number,z:number) {
    const normal = p.kind==='floor' ? 'y' : p.width<p.depth && p.kind!=='step' ? 'x':'z';
    const thickness = normal==='x' ? p.width : normal==='y' ? p.height : p.depth;
    const falloff = Math.min(1,Math.hypot(x-cut.x,y-cut.y,z-cut.z)/cut.radius);
    const strength = (.45+cut.radius*.56)*(1.4-falloff*.8);
    const sides = !cut.depth && thickness >= .14 ? 2 : 1;
    for (let j=0;j<sides;j++) {
      const b = pool[next++ % pool.length];
      total++;
      b.position.set(x,y,z);
      b.position[normal] += (j-(sides-1)*.5)*thickness/sides;
      const d = !cut.depth && (b.position[normal]-p[normal])*dir[normal] > 0 ? 1 : -1;
      b.velocity.set((x-cut.x)*2.3+(Math.random()-.5)*2.7,
        (y-cut.y)*1.9+.45+Math.random()*3.1,(z-cut.z)*2.3+(Math.random()-.5)*2.7);
      b.velocity.addScaledVector(dir,d*(1.3+Math.random()*3.45)).multiplyScalar(strength);
      b.scale.set(.096,.096,.096);
      b.scale[normal] = cut.depth ? .047 : thickness/sides*.96;
      b.scale.multiplyScalar(.76+Math.random()*.32);
      b.tint.setHex(p.color).multiplyScalar(.56+Math.random()*.66);
      if ((j || cut.depth) && p.material==='brick') b.tint.lerp(new T.Color(0xa15b40),.56);
      b.angle=0;
      b.spin=(Math.random()-.5)*24;
      b.life=7+Math.random()*5;
      b.age=-falloff*.092-Math.random()*.039;
      b.floor=(y>4 && p.kind!=='floor'?3.95:.15)+.045+Math.random()*.05;
    }
  }
  function tick(dt:number) {
    let count=0;
    for (const b of pool) {
      if (b.age>=b.life) continue;
      b.age+=dt;
      if (b.age>0 && b.spin) {
        b.velocity.y-=dt*11;
        b.position.addScaledVector(b.velocity,dt);
        b.angle+=b.spin*dt;
        if (b.position.y<=b.floor && b.velocity.y<0) {
          b.position.y=b.floor;
          b.velocity.multiplyScalar(.6);
          b.velocity.y*=-.57;
          b.spin=b.velocity.y>.38?b.spin*.61:0;
        }
      }
      helper.rotation.set(b.angle,b.angle*.74,b.angle*.53);
      helper.position.copy(b.position);
      helper.scale.copy(b.scale).multiplyScalar(T.MathUtils.clamp(b.life-b.age,0,1));
      helper.updateMatrix();
      mesh.setMatrixAt(count,helper.matrix);
      mesh.setColorAt(count++,b.tint);
    }
    mesh.count=count;
    if (count) mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true;
  }
  function reset() {
    for (const b of pool) b.life=b.age=0;
    next=mesh.count=total=0;
  }
  return {emit,tick,reset,count:()=>total};
}
