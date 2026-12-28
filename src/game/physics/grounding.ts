import type R from '@dimforge/rapier3d-compat';
import {Matrix4,Quaternion,Vector3} from 'three/webgpu';
import type {Debris} from './rubble.ts';

const tolerance=.006;

// 固定件之间没有持续接触事件。支承复核和撞击唤醒都按当前旋转盒查询。
export function supportQuery(physics:R.World) {
  const half=new Vector3(), rotation=new Quaternion(), matrix=new Matrix4();
  return (body:R.RigidBody, visit:(box:R.Collider,other:R.Collider)=>void)=>{
    for (let i=0;i<body.numColliders();i++) {
      const box=body.collider(i);
      if (!box.isEnabled() || box.isSensor()) continue;
      const extents=box.halfExtents();
      if (!extents) continue;
      const {x,y,z}=extents;
      const m=matrix.makeRotationFromQuaternion(rotation.copy(box.rotation())).elements;
      half.set(Math.abs(m[0])*x+Math.abs(m[4])*y+Math.abs(m[8])*z,
        Math.abs(m[1])*x+Math.abs(m[5])*y+Math.abs(m[9])*z,
        Math.abs(m[2])*x+Math.abs(m[6])*y+Math.abs(m[10])*z).addScalar(tolerance);
      physics.collidersWithAabbIntersectingAabb(box.translation(),half,other=>{
        if (other?.isEnabled() && !other.isSensor()) visit(box,other);
        return true;
      });
    }
  };
}

// 包围盒重叠不代表实体相接。正值表示 box 托住 other，纯侧接触无效。
export function supportNormal(box:R.Collider,other:R.Collider) {
  const hit=box.contactCollider(other,tolerance);
  if (!hit) return 0;
  let ny=hit.normal1.y;
  // 完全贴合时 Rapier 可能取到退化边的切向法线，交换形状再求一次。
  if (Math.abs(ny)<=.05 && Math.abs(hit.distance)<1e-5) {
    ny=other.contactCollider(box,tolerance)?.normal2.y ?? ny;
  }
  return Math.abs(ny)<=.05 ? 0 : ny;
}

// 固定步结束后调用。冻结会清掉固定件之间的接触流，不能依赖 contactPairsWith。
// 每个停稳刚体指向链上下一刚体、最终静态支点，或 null（整组均无支承）。
export function grounding(physics:R.World,debris:Iterable<Pick<Debris,'body'|'serial'>>,
                          fixedId?:(handle:number)=>string|undefined) {
  const resting=new Map<number,number>();
  const bodies=new Map<number,R.RigidBody>();
  const support=new Map<number,number|string|null>();
  for (const {body,serial} of debris) if (body.isFixed() || body.isSleeping()) {
    resting.set(body.handle,serial);
    bodies.set(serial,body);
    support.set(serial,null);
  }
  const above=new Map<number,Set<number>>();
  const rooted:number[]=[];
  const nearby=supportQuery(physics);
  for (const [serial,body] of bodies) {
    nearby(body,(box,other)=>{
      const parent=other.parent();
      const peer=parent ? resting.get(parent.handle) : undefined;
      if (peer!==undefined ? peer<=serial : parent && !parent.isFixed()) return;
      const ny=supportNormal(box,other);
      if (!ny) return;
      if (peer!==undefined) {
        const below=ny<0 ? peer : serial;
        if (!above.has(below)) above.set(below,new Set());
        above.get(below)!.add(below===serial ? peer : serial);
      } else if (ny<0 && support.get(serial)===null) {
        support.set(serial,fixedId?.(other.handle) ?? 'bedrock');
        rooted.push(serial);
      }
    });
  }
  // 从真实固定支点向上传播；没有出口的互相搭接不能给自己提供支撑。
  for (const below of rooted) for (const serial of above.get(below)??[]) {
    if (support.get(serial)!==null) continue;
    support.set(serial,below);
    rooted.push(serial);
  }
  return support;
}
