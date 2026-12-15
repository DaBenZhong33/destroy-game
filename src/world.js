import * as T from 'three';

export function randomStream(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function canvas(w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el.getContext('2d');
}
function texture(c) {
  const tex = new T.CanvasTexture(c.canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function tile(type) {
  const c = canvas(512,512);
  const rand = randomStream(358);
  c.fillStyle = '#f6f6f6';
  c.fillRect(0,0,512,512);
  if (type === 'brick' || type === 'tile') {
    const brick = type === 'brick', bw = brick ? 64 : 128, bh = brick ? 24 : 128;
    const rows = brick ? 22 : 4;
    c.fillStyle = brick ? '#fef4ea' : '#aaa9a6';
    c.fillRect(0,0,512,512);
    for (let j=0;j<rows;j++) for(let i=-1; i<512/bw;i++) {
      const x = bw*i + (brick && j%2 ? bw/2 : 0), y = Math.floor(j*512/rows);
      const b = Math.floor((brick?193:227)+rand()*(brick?55:27));
      c.fillStyle = 'rgb('+b+','+(b-rand()*6)+','+(b-rand()*9)+')';
      c.fillRect(x+1,y+1,bw-2,bh-2);
      c.fillStyle = 'rgba(50,30,20,.23)';
      c.fillRect(x+1,y+1,bw-2,1);
    }
  } else if (type==='wood') {
    for(let i=0;i<3900;i++){
      c.fillStyle='rgba(76,38,12,'+(rand()*.14)+')';
      c.fillRect(rand()*512,rand()*512,rand()*98,rand()*2);
    }
  }
  const img = c.getImageData(0,0,512,512);
  const scale = type==='asphalt'?95:type==='concrete'?43:25;
  for(let i=0; i<img.data.length; i+=4) {
    const v = (rand() - .62)*scale;
    for(let j=0;j<3;j++) img.data[i+j]+=v;
  }
  c.putImageData(img,0,0);
  for(let i=0;i<450;i++) {
    c.fillStyle='rgba(42,38,30,'+(rand()*.08)+')';
    c.fillRect(rand()*512,rand()*512,rand()*6+1,rand()*3+1);
  }
  const map=texture(c);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return map;
}

// Pack independent store signs into atlases so a block costs only a few draw calls.
function lettering() {
  let ctx, tex, x=2048, y=2048, row=0;
  return function make(w,h,text,fg,bg,opt) {
    const width = Math.max(80,Math.min(1000,Math.round(w*176)));
    const height = Math.max(48, Math.min(480,Math.round(h*176)));
    if(x+width+4>2048){y+=row+4;x=2;row=0;}
    if(y+height+4>2048){
      ctx=canvas(2048,2048);tex=texture(ctx);x=y=2;row=0;
    }
    ctx.save();
    ctx.translate(x,y);
    ctx.fillStyle=bg||'transparent';ctx.fillRect(0,0,width,height);
    ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=opt.font||'bold 96px Arial, sans-serif';
    const fontSize=Number(ctx.font.match(/([\d.]+)px/)?.[1]||96);
    const m=ctx.measureText(text);
    const s=Math.min(width*.94/Math.max(1,m.width),height*.85/fontSize);
    ctx.translate(width/2,height*.52);ctx.scale(s,s);
    ctx.fillText(text,0,0);
    ctx.restore();
    const uv=[(x+.5)/2048,1-(y+height-.5)/2048,(width-1)/2048,(height-1)/2048];
    x+=width+4;row=Math.max(height,row);
    return {tex,uv};
  };
}

export function makeWorld(scene) {
  const pieces=[], groups=new Map(), batches=new Map(), maps={}, colliders=[], targets=[];
  const boxGeo=new T.BoxGeometry(), plane=new T.PlaneGeometry(), cylinders=new Map();
  const print=lettering(), v=new T.Vector3(), normal=new T.Vector3();
  const rot=new T.Euler(), mat=new T.Matrix4(), nmat=new T.Matrix3(), tint=new T.Color();
  function add(geo,x,y,z,w,h,d,color,o={},label=null) {
    const size=new T.Vector3(w,h,d);
    const p=new T.Vector3(x,y,z);
    rot.set(o.rx||0,o.ry||0,o.rz||0,'YXZ');
    mat.makeRotationFromEuler(rot).scale(size).setPosition(p);
    nmat.getNormalMatrix(mat);
    const bounds=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5)).applyMatrix4(mat);
    if(label)bounds.expandByScalar(.01);
    const k=o.group??pieces.length;
    if(!groups.has(k)) groups.set(k,{parts:[],active:true,kind:null,bounds:new T.Box3()});
    const group=groups.get(k);
    if(o.attachedTo)groups.get(o.attachedTo).attachment=group;
    if(o.kind) group.kind=o.kind;
    group.bounds.union(bounds);
    const id=[label?.tex.uuid||o.texture||'',o.opacity??1,!!o.unlit].join(':');
    if(!batches.has(id)) {
      let map=label?.tex;
      if(!map&&o.texture) map=maps[o.texture]??=tile(o.texture);
      const Material=o.unlit?T.MeshBasicMaterial:T.MeshLambertMaterial;
      const material=new Material({map:map||null,vertexColors:true,transparent:o.opacity<1,opacity:o.opacity??1,
        depthWrite:!(o.opacity<1),alphaTest:label ? .25 : 0,side:label||o.opacity<1?T.DoubleSide:T.FrontSide});
      batches.set(id,{material,positions:[],colors:[],uv:[],normals:[],indices:[],label:!!label});
    }
    const batch=batches.get(id), base=batch.positions.length/3;
    const part={p,size,color,bounds,group,solid:!!o.solid,batch,start:batch.indices.length,count:geo.index.count,
      matrix:mat.clone(),geometry:geo,shape:label?'sign':geo===boxGeo?'box':'cyl'};
    pieces.push(part);
    group.parts.push(part);
    if(part.solid) colliders.push(part);
    const {position,normal:norm,uv}=geo.attributes;
    tint.set(color);
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(mat);
      normal.fromBufferAttribute(norm,i).applyNormalMatrix(nmat);
      batch.positions.push(v.x,v.y,v.z);batch.normals.push(normal.x,normal.y,normal.z);
      const shade = label || o.unlit ? 1 : .935 + .065*position.getY(i)*2;
      batch.colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      if(label){
        const [u0,v0,du,dv]=label.uv;
        batch.uv.push(u0+uv.getX(i)*du,v0+uv.getY(i)*dv);
      } else {
        const repeat=o.texture==='brick'?2.5:o.texture==='tile'?1.6:o.texture==='wood'?1.2:3.5;
        batch.uv.push((Math.abs(normal.x)>.6?v.z:v.x)/repeat,(Math.abs(normal.y)>.6?v.z:v.y)/repeat);
      }
    }
    for(const j of geo.index.array) batch.indices.push(base+j);
    return part;
  }
  function finish(){
    for(const part of pieces) if(part.solid||part.group.kind)targets.push(part);
    for(const b of batches.values()){
      const g=new T.BufferGeometry();
      for(const [attr,name,stride] of [['position','positions',3],['normal','normals',3],['color','colors',3],['uv','uv',2]]){
        g.setAttribute(attr,new T.Float32BufferAttribute(b[name],stride));
        delete b[name];
      }
      g.setIndex(b.indices);
      b.original=g.index.array.slice();b.index=g.index;
      delete b.indices;
      const mesh=new T.Mesh(g,b.material);
      mesh.castShadow=!b.material.transparent&&!b.label;
      mesh.receiveShadow=true;
      scene.add(mesh);
    }
  }
  function show(group,visible) {
    if(group.active===visible) return;
    group.active=visible;
    if(group.extra) group.extra.visible=visible;
    for(const {batch:b,start,count} of group.parts) {
      if(visible) b.index.array.set(b.original.subarray(start,start+count),start);
      else b.index.array.fill(0,start,start+count);
      b.index.addUpdateRange(start,count); b.index.needsUpdate=true;
    }
  }
  // Broad-phase boxes are cheap, but a mark must hit the real face, including tilted surfaces.
  const probe=new T.Mesh(boxGeo,new T.MeshBasicMaterial({side:T.DoubleSide}));
  const picker=new T.Raycaster(), intersections=[];
  function hit(ray,range){
    let result=null;
    picker.ray.copy(ray);
    for(const a of targets){
      if(!a.group.active||!ray.intersectBox(a.bounds,v)) continue;
      if(v.distanceTo(ray.origin)>range&&!a.bounds.containsPoint(ray.origin)) continue;
      probe.geometry=a.geometry;probe.matrixWorld.copy(a.matrix);
      picker.far=range;intersections.length=0;
      probe.raycast(picker,intersections);
      for(const {distance,point,face} of intersections){
        if(distance>=range)continue;
        const normal=face.normal.clone().applyNormalMatrix(nmat.getNormalMatrix(a.matrix));
        if(normal.dot(ray.direction)>0)normal.negate();
        range=distance;result={part:a,point,normal,distance};
      }
    }
    return result;
  }
  return {scene,groups,colliders,finish,show,hit,
    box:(...args)=>add(boxGeo,...args),
    cyl(x,y,z,rt,rb,h,color,o={}){
      const r=Math.max(rt,rb,.0001), key=(rt/r)+':'+(rb/r)+':'+(o.segments||12);
      if(!cylinders.has(key)) cylinders.set(key,new T.CylinderGeometry(rt/r/2,rb/r/2,1,o.segments||12));
      return add(cylinders.get(key),x,y,z,2*r,h,2*r,color,o);
    },
    sign(x,y,z,w,h,text,fg,bg,o={}){
      return add(plane,x,y,z,w,h,.012,0xffffff,o,print(w,h,text,fg,bg,o));
    }
  };
}
