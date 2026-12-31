import * as T from 'three/webgpu';

// 细砂与不同尺度的水泥色差共用一张可平铺贴图。
function concrete() {
  let seed = 6513;
  const rand = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(1024,1024);
  for (let i=0;i<pixels.data.length;i+=4) {
    const v = 175 + (rand()+rand()-1)*22 - (rand()<.012 ? 46 : 0);
    pixels.data[i] = v;
    pixels.data[i+1] = v+2;
    pixels.data[i+2] = v+1;
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels,0,0);
  for (const size of [8,32,128]) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = size;
    const paint = tile.getContext('2d')!;
    for (let x=0;x<size;x++) for (let y=0;y<size;y++) {
      paint.fillStyle = rand() > .5 ? '#ffffff0a' : '#2f383f0c';
      paint.fillRect(x,y,1,1);
    }
    ctx.drawImage(tile,0,0,1024,1024);
  }
  for (let x=0;x<1024;x+=256) for (let y=0;y<1024;y+=256) {
    ctx.fillStyle = rand() > .5 ? '#fff6e609' : '#42525c08';
    ctx.fillRect(x,y,256,256);
    ctx.strokeStyle = '#51575882';
    ctx.strokeRect(x+.5,y+.5,255,255);
    ctx.strokeStyle = '#f7f8f62b';
    ctx.strokeRect(x+2.5,y+2.5,251,251);
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(24,24);
  map.offset.set(.125,.125);
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function yard(scene: T.Scene,limit=8.6) {
  const floor = new T.Mesh(new T.PlaneGeometry(288,288),new T.MeshLambertMaterial({map:concrete()}));
  floor.rotation.x = -Math.PI/2;
  floor.name = '试拆场水泥地面';
  floor.receiveShadow = true;
  scene.add(floor);

  const parts: {matrix:T.Matrix4; color:number}[] = [];
  const yellow = 0xffbf32, rail = 0x53636c;
  for (let side=0;side<4;side++) {
    const rotation = new T.Matrix4().makeRotationY(side*Math.PI/2);
    function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
      const local = new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z);
      parts.push({matrix:local.premultiply(rotation),color});
    }
    // 齐平的油漆标记不参与碰撞，外围护栏和挡墙位于活动区以外。
    box(0,.001,-8.43,16.86,.002,.095,yellow);
    for (const sign of [-1,1]) {
      box(sign*2.86,.001,-3.32,.92,.002,.09,yellow);
      box(sign*3.65,.001,-8.06,.8,.002,.055,0xe8e9db);
    }
    for (let i=-2;i<=2;i++) box(i,.001,-3.32,.04,.002,i === 0 ? .24 : .11,0xe9eadb);
    box(0,.13,-9.04,18.4,.26,.68,0x787e7d);
    for (let i=0;i<8;i++) {
      const x = (i-3.5)*2.25;
      box(x,.63,-9.04,2.235,.74,.42,i%3 === 0 ? 0xb6b7b2 : 0xbec1be);
      box(x,1.03,-9.04,2.235,.06,.49,0x99a19e);
      for (const offset of [-.81,.81]) box(x+offset,.76,-8.824,.055,.055,.012,0x7a8385);
      if (i === 0 || i === 7) box(x,.63,-8.812,.17,.69,.035,yellow);
    }
    for (const sign of [-1,1]) {
      for (let j=0;j<=3;j++) box(sign*(4.5+1.46*j),1.35,-9.04,.07,.6,.07,rail);
      for (const y of [1.3,1.65]) box(sign*6.69,y,-9.04,4.45,.055,.055,rail);
    }
  }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),parts.length);
  mesh.scale.set(limit/8.6,1,limit/8.6);
  mesh.name = '试拆场界线与围挡';
  const color = new T.Color();
  parts.forEach((part,i) => {
    mesh.setMatrixAt(i,part.matrix);
    mesh.setColorAt(i,color.setHex(part.color));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
