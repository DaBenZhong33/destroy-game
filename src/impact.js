import * as T from 'three';

const materials = {
  brick: { tint: 0xbd6a47, dust: 0xd9ad8a, puffs: 9, shape: [1, .54, .8] },
  stone: { tint: 0xb4afa4, dust: 0xdbd5c7, puffs: 10, shape: [1, .59, .84] },
  wood:  { tint: 0xebae68, dust: 0xd8b883, puffs: 4, shape: [1.85, .22, .33] },
  glass: { tint: 0xbfeaff, dust: 0xdeefff, puffs: 2, shape: [1.38, .065, .82] },
  metal: { tint: 0x9ba6b0, dust: 0xadb0ac, puffs: 1, shape: [.92, .17, .45] },
  cloth: { tint: 0xc5b497, dust: 0xdac9bd, puffs: 2, shape: [1.44, .08, 1.05] }
};

// Only consider nearby top faces, including stairs and furniture. Large ground
// slabs are cheaper to check directly than to duplicate across the entire grid.
function floorLookup(colliders) {
  const cells = new Map(), slabs = [];
  const cell = x => Math.floor(x / 2);
  const key = (x,z) => x * 65536 + z;
  for (const part of colliders) {
    const {min,max} = part.bounds;
    const left = cell(min.x), right = cell(max.x), back = cell(min.z), front = cell(max.z);
    if ((right-left+1)*(front-back+1) > 128) { slabs.push(part); continue; }
    for (let x=left; x<=right; x++) for (let z=back; z<=front; z++) {
      const k = key(x,z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(part);
    }
  }
  function scan(list, p, before, best) {
    if (!list) return best;
    for (const part of list) {
      const {min,max} = part.bounds;
      if (part.group.active && max.y<=before+.001 && max.y>=p.y &&
          p.x>=min.x && p.x<=max.x && p.z>=min.z && p.z<=max.z &&
          (!best || max.y>best.bounds.max.y)) best=part;
    }
    return best;
  }
  return (p,before) => scan(cells.get(key(cell(p.x),cell(p.z))), p,before,scan(slabs,p,before,null));
}

// Soft, camera-facing dust in one batch. The diagonal carries size and opacity.
function dustMaterial() {
  return new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader: `
      varying vec2 coord;
      varying vec4 tint;
      void main(){
        coord = uv * 2.0 - 1.0;
        tint = vec4(instanceColor, instanceMatrix[2][2]);
        vec4 eye = modelViewMatrix * instanceMatrix[3];
        eye.xy += position.xy * vec2(instanceMatrix[0][0], instanceMatrix[1][1]);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying vec4 tint;
      void main(){
        float d = max(0.0, 1.0 - dot(coord, coord));
        gl_FragColor = vec4(tint.rgb, tint.a * d * d);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
}

export function createImpacts(world) {
  const floor = floorLookup(world.colliders);
  const proxy = new T.Object3D(), color = new T.Color(), up = new T.Vector3(0,1,0);
  const normal = new T.Vector3(), tangent = new T.Vector3(), across = new T.Vector3();
  const rand = Math.random;
  function pool(geometry, material, limit) {
    const mesh = new T.InstancedMesh(geometry,material,limit);
    mesh.setColorAt(0,color);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    world.scene.add(mesh);
    const slots = Array.from({length:limit},()=>({
      pos:new T.Vector3(), vel:new T.Vector3(), scale:new T.Vector3(), tint:new T.Color(),
      spin:0, angle:0, life:0, age:0, support:null, kind:'', bounce:false
    }));
    return {mesh,slots,cursor:0,live:0,dirty:false};
  }
  const chips = pool(new T.OctahedronGeometry(.58),new T.MeshLambertMaterial(),144);
  const residue = pool(chips.mesh.geometry,chips.mesh.material,224);
  const sparks = pool(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),64);
  const dust = pool(new T.PlaneGeometry(),dustMaterial(),40);
  const pools = [chips,residue,sparks,dust];
  function next(batch) {
    batch.dirty=true;
    const slot = batch.slots[batch.cursor];
    batch.cursor = (batch.cursor+1) % batch.slots.length;
    if (!slot.life) batch.live++;
    slot.age=0; slot.support=null; slot.bounce=false;
    return slot;
  }
  function emit({part,point,normal:face},ratio=0,broken=false) {
    const kind = part.group.kind, mat = materials[kind];
    if (!mat) return;
    const power = broken ? 1 : .46 + .26*ratio;
    normal.copy(face).normalize();
    tangent.set(Math.abs(normal.y)>.95 ? 1 : 0,Math.abs(normal.y)>.95 ? 0 : 1,0).cross(normal).normalize();
    across.crossVectors(normal,tangent);
    function scatter(batch, n) {
      for (let i=0; i<n; i++) {
        const p=next(batch), a=rand()*Math.PI*2, r=rand()*(broken?.145:.045);
        const side=Math.cos(a), sideZ=Math.sin(a);
        p.pos.copy(point).addScaledVector(normal,.039).addScaledVector(tangent,r*side).addScaledVector(across,r*sideZ);
        const spread=.45+rand()*2.4;
        p.vel.copy(normal).multiplyScalar(.65+rand()*1.5)
          .addScaledVector(tangent,side*spread).addScaledVector(across,sideZ*spread).multiplyScalar(power);
        p.vel.y+=power*(.55+rand()*1.7);
        p.spin=(rand()-.5)*29; p.angle=a; p.kind=kind;
        if (batch===dust) {
          p.tint.set(mat.dust);
          p.vel.multiplyScalar(.31);
          p.life=(.39+rand()*.53)*power;
          p.scale.set((.75+rand()*.76)*power,.71+rand()*.31,.3+rand()*.3);
        } else if (batch===sparks) {
          p.life=.11+rand()*.24;
          p.tint.set(rand()<.5 ? 0xffd14a : 0xfff2b5);
          p.vel.multiplyScalar(2.4);
          p.scale.set(.009,.09+rand()*.14,.009);
        } else {
          p.life=4;
          p.tint.set(mat.tint).lerp(color.set(part.color),kind==='glass'?.09:kind==='cloth'?.85:.44)
            .multiplyScalar(.72+rand()*.56);
          p.scale.fromArray(mat.shape).multiplyScalar((.036+rand()*.067)*power);
          if (kind==='cloth') p.vel.multiplyScalar(.73);
        }
      }
    }
    scatter(chips, broken ? (kind==='glass' ? 28 : 18) : 5+Math.floor(ratio*4));
    scatter(dust, Math.ceil(mat.puffs*power*power));
    if (kind==='metal') scatter(sparks,broken ? 26 : 11);
  }
  function settle(p, support) {
    const q = next(residue);
    q.life=Infinity;
    q.pos.copy(p.pos); q.scale.copy(p.scale); q.tint.copy(p.tint);
    q.kind=p.kind; q.angle=p.angle; q.support=support;
    q.pos.y=support.bounds.max.y + .5*q.scale.y + .002;
  }
  function update(p, batch, dt) {
    const before=p.pos.y;
    p.age+=dt;
    if (p.age>=p.life) return false;
    if (batch===dust) {
      p.pos.addScaledVector(p.vel,dt);
      const t=p.age/p.life, s=p.scale.x*(.24+t);
      proxy.rotation.set(0,0,0);
      proxy.scale.set(s,s*p.scale.y,p.scale.z*(1-t)*(1-t));
      p.vel.multiplyScalar(Math.exp(-2*dt));
    } else if (batch===sparks) {
      p.vel.y-=9*dt;
      p.pos.addScaledVector(p.vel,dt);
      proxy.quaternion.setFromUnitVectors(up,tangent.copy(p.vel).normalize());
      proxy.scale.copy(p.scale).multiplyScalar(1-p.age/p.life);
    } else if (batch===residue) {
      if (!p.support.group.active) {
        const q=next(chips);
        q.pos.copy(p.pos); q.vel.set(0,0,0); q.scale.copy(p.scale); q.tint.copy(p.tint);
        q.kind=p.kind; q.life=4; q.bounce=true; q.spin=2; q.angle=p.angle;
        return false;
      }
      proxy.rotation.set(0,p.angle,0);
      proxy.scale.copy(p.scale);
    } else {
      if (p.kind==='cloth') {
        p.vel.y=Math.max(-2.5,p.vel.y-4.3*dt);
        p.pos.x+=Math.cos(p.angle+p.age*9)*dt*.58;
      } else p.vel.y-=12*dt;
      p.pos.addScaledVector(p.vel,dt);
      const support=p.vel.y<0 && floor(p.pos,before);
      if (support) {
        if (p.bounce || p.vel.y> -2 || p.kind==='cloth') { settle(p,support); return false; }
        p.pos.y=support.bounds.max.y+.004;
        p.vel.multiplyScalar(.34); p.vel.y*=-.67; p.spin*=.42; p.bounce=true;
      }
      proxy.rotation.set(p.spin*p.age,p.angle,p.angle+p.age*p.spin*.63);
      proxy.scale.copy(p.scale);
    }
    proxy.position.copy(p.pos);
    return true;
  }
  function tick(dt) {
    for (const batch of pools) {
      if (!batch.live) continue;
      const {mesh,slots}=batch;
      if (batch===residue && !batch.dirty && !slots.some(p=>p.life&&!p.support.group.active)) continue;
      batch.dirty=false;
      let n=0;
      for (const p of slots) {
        if (!p.life) continue;
        if (!update(p,batch,dt)) { p.life=0; batch.live--; continue; }
        proxy.updateMatrix();
        mesh.setMatrixAt(n,proxy.matrix);
        mesh.setColorAt(n++,p.tint);
      }
      mesh.count=n;
      mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  }
  function reset() {
    for (const batch of pools) {
      batch.mesh.count=batch.cursor=batch.live=0;
      for (const p of batch.slots) { p.life=0; p.support=null; }
    }
  }
  return {emit,tick,reset,
    get count(){return chips.live+sparks.live+dust.live;},
    get residueCount(){return residue.live;}
  };
}
