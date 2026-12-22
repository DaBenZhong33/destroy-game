import * as T from 'three/webgpu';
import type {ApartmentPart} from '../world/apartment';
import type {Cut} from '../destruction/fracture';

type Cell = Pick<ApartmentPart,'width'|'height'|'depth'> & {
  matrix?: T.Matrix4;
  floor?: number;
  eye?: {x:number; y:number; z:number};
};

// 小块首次停稳时把最近的一个面贴平地面，保留绕竖轴的朝向。
const up = new T.Vector3(0,1,0), normal = new T.Vector3(), align = new T.Quaternion();
function settle(rotation:T.Quaternion) {
  normal.copy(up).applyQuaternion(align.copy(rotation).invert());
  const x=Math.abs(normal.x), y=Math.abs(normal.y), z=Math.abs(normal.z);
  const axis = x > y ? x > z ? 0 : 2 : y > z ? 1 : 2;
  const sign = Math.sign(normal.getComponent(axis));
  normal.setScalar(0).setComponent(axis,sign).applyQuaternion(rotation);
  rotation.premultiply(align.setFromUnitVectors(normal,up));
}

// 只为本次由实心变为空的格子分配实例。弹跳和滚动是局部特效，大块仍由 Rapier 接管。
export type SurfaceHeight = (x:number,z:number,ceiling:number,rising?:boolean)=>number;
export function voxels(scene:T.Scene, height:SurfaceHeight = (_,__,___,up)=>up ? Infinity : .15,
                       surfaces?:()=>readonly ApartmentPart[]) {
  const pool = Array.from({length:3200},()=>({
    position:new T.Vector3(), velocity:new T.Vector3(), tint:new T.Color(), scale:new T.Vector3(),
    rotation:new T.Quaternion(), axis:new T.Vector3(), expires:0, spin:0, floor:0, fresh:false,
    fixed:false, bounce:0,
  }));
  const geometry = new T.BoxGeometry();
  const color = [];
  for (let i=0;i<24;i++) {
    const value = [1,.91,1.12,.53,.84,.76][i>>2];
    color.push(value,value,value);
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
  const mesh = new T.InstancedMesh(geometry,new T.MeshLambertMaterial({vertexColors:true}),pool.length);
  mesh.receiveShadow = true;
  mesh.setColorAt(0,new T.Color());
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count=0;
  mesh.name='破口散块';
  scene.add(mesh);
  const frame = new T.Quaternion(), turn = new T.Quaternion(), matrix = new T.Matrix4();
  const size = new T.Vector3(), away = new T.Vector3(), brick = new T.Color(0xa15b40);
  const subdivisions = (length:number) => Math.min(5,Math.max(1,Math.ceil(length/.135)));
  let next=0, total=0, time=0, wake=Infinity;
  let lastSurfaces = surfaces?.();
  function emit(p:ApartmentPart, cut:Cut, dir:T.Vector3, x:number,y:number,z:number, cell?:Cell) {
    // 大范围共振一次挖走数千格，仅抽样发射临时散块，保留可见的坑底和边缘。
    if (cut.radius>1 && cut.depth) {
      // 只控制临时特效密度；精凿、物理残骸和实际被挖掉的格子不受实例池压力影响。
      const load = mesh.count / pool.length;
      if (Math.random() > (load>.85 ? .035 : load>.6 ? .075 : .14)) return;
    }
    if (cell) size.set(cell.width,cell.height,cell.depth);
    else {
      const normal = p.kind==='floor' ? 'y' : p.width<p.depth && p.kind!=='step' ? 'x':'z';
      size.setScalar(.1);
      size[normal] = cut.depth ? .05 : normal==='x' ? p.width : normal==='y' ? p.height : p.depth;
    }
    if (cell?.matrix) frame.setFromRotationMatrix(cell.matrix);
    else frame.identity();
    // 整列切通时只细分长边；逐层凿掉的小格保持一个实例。格心已是世界坐标。
    const nx=p.grid ? 1 : subdivisions(size.x), ny=p.grid ? 1 : subdivisions(size.y), nz=p.grid ? 1 : subdivisions(size.z);
    const dx=size.x/nx, dy=size.y/ny, dz=size.z/nz;
    const wood = p.material==='wood', metal = p.material==='metal';
    wake=time;
    for (let i=0;i<nx;i++) for (let j=0;j<ny;j++) for (let k=0;k<nz;k++) {
      const b = pool[mesh.count < pool.length ? mesh.count++ : next++ % pool.length];
      total++;
      b.fresh=true;
      b.position.set((i+.5-nx/2)*dx,(j+.5-ny/2)*dy,(k+.5-nz/2)*dz).applyQuaternion(frame);
      b.position.x+=x; b.position.y+=y; b.position.z+=z;
      b.rotation.copy(frame);
      b.scale.set(dx,dy,dz).multiplyScalar(.82+Math.random()*.16);
      b.tint.setHex(p.color).multiplyScalar(.56+Math.random()*.66);
      if (p.material==='brick') b.tint.lerp(brick,.48+Math.random()*.32);
      b.velocity.subVectors(b.position,cut);
      const falloff = Math.min(1,b.velocity.length()/cut.radius);
      const strength = (.68+cut.radius*.55)*(1.25-falloff*.55)*(wood ? 1.16 : metal ? .78 : 1);
      const forward = !cut.depth && b.velocity.dot(dir) > .05;
      b.velocity.multiplyScalar(2.7).addScaledVector(dir,forward ? 1.4 : -.7-Math.random());
      b.velocity.x+=(Math.random()-.5)*2.8;
      b.velocity.y+=.35+Math.random()*1.9;
      b.velocity.z+=(Math.random()-.5)*2.8;
      b.velocity.multiplyScalar(strength);
      // 单格凿出的碎块从孔口弹回，避免随机初速把唯一的碎块送进墙里。
      if (cut.single) {
        const side = Math.random()<.5 ? -.74 : .74;
        b.velocity.copy(dir).multiplyScalar(-1.75);
        b.velocity.x += dir.z*side;
        b.velocity.z -= dir.x*side;
        b.velocity.y += .74;
      }
      // 水平速度按指数衰减，反向位移上界为初速除以阻尼；留出镜头前的净空。
      const eye=cell?.eye;
      if (eye) away.set(b.position.x-eye.x,0,b.position.z-eye.z);
      else away.set(dir.x,0,dir.z);
      const limit=eye ? Math.min(1.8,Math.max(0,away.length()-.45)*2.2) : 1.5;
      const closing=-b.velocity.dot(away.normalize());
      if (closing>limit) b.velocity.addScaledVector(away,closing-limit);
      b.axis.set(Math.random()-.5,Math.random()-.5,Math.random()-.5).normalize();
      b.spin=(4+Math.random()*11)*(wood ? 1.3 : metal ? .66 : 1);
      b.bounce=metal ? .32 : wood ? .24 : .19;
      b.expires=time+(cut.radius>1 && cut.depth ? 2+Math.random()*3 : 7+Math.random()*5);
      b.fixed=cell?.floor!==undefined;
      b.floor=cell?.floor ?? -Infinity;
    }
  }
  function tick(dt:number) {
    time+=dt;
    const current = surfaces?.();
    const changed = current!==lastSurfaces;
    lastSurfaces = current;
    if (!changed && time<wake) return;
    wake=Infinity;
    const drag=Math.exp(-2.2*dt);
    let moved=false, painted=false;
    for (let i=0;i<mesh.count;i++) {
      const b=pool[i], remaining=b.expires-time;
      if (remaining<=0) {
        // 末尾补位，保留连续的实例区间，避免因一个碎块消失而重写其后所有实例。
        pool[i]=pool[--mesh.count];
        pool[mesh.count]=b;
        pool[i].fresh=true;
        i--;
        continue;
      }
      // 休眠中的散块只有在固定表面变化时才检查脚下是否还在。
      if (changed && !b.spin && !b.fixed && height(b.position.x,b.position.z,b.position.y)<b.floor-1e-6) {
        b.velocity.setScalar(0);
        b.spin=1;
      }
      wake=Math.min(wake,b.spin ? time : b.expires-1);
      if (!b.spin && !b.fresh && remaining>=1) continue;
      const previous = b.position.y;
      if (b.spin) {
        b.velocity.x*=drag;
        b.velocity.z*=drag;
        b.velocity.y-=dt*12;
        b.position.addScaledVector(b.velocity,dt);
        b.rotation.premultiply(turn.setFromAxisAngle(b.axis,b.spin*dt));
      }
      matrix.compose(b.position,b.rotation,size.copy(b.scale).multiplyScalar(Math.min(1,remaining)));
      const e=matrix.elements;
      const half=.5*(Math.abs(e[1])+Math.abs(e[5])+Math.abs(e[9]));
      const bottom=b.position.y-half;
      if (!b.fixed && b.spin) {
        const rising=b.velocity.y>0;
        const face=height(b.position.x,b.position.z,previous,rising);
        if (!rising) b.floor=face;
        else if (face>=previous && b.position.y+half>=face) {
          b.position.y=e[13]=face-half;
          b.velocity.y=0;
        }
      }
      if (!b.spin || bottom<=b.floor && b.velocity.y<0) {
        if (b.spin) {
          b.velocity.x*=.51;
          b.velocity.z*=.51;
          b.velocity.y*=-b.bounce;
          b.spin=b.velocity.y>.52 ? b.spin*.4 : 0;
          if (!b.spin) {
            settle(b.rotation);
            matrix.compose(b.position,b.rotation,size);
          }
        }
        b.position.y=e[13]=b.floor+.5*(Math.abs(e[1])+Math.abs(e[5])+Math.abs(e[9]));
      }
      mesh.setMatrixAt(i,matrix);
      moved=true;
      if (b.fresh) {
        mesh.setColorAt(i,b.tint);
        painted=true;
        b.fresh=false;
      }
    }
    if (moved) mesh.instanceMatrix.needsUpdate=true;
    if (painted) mesh.instanceColor!.needsUpdate=true;
  }
  function reset() {
    next=mesh.count=total=time=0;
    wake=Infinity;
  }
  return {emit,tick,reset,count:()=>total,active:()=>mesh.count};
}
