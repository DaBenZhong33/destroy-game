import * as THREE from 'three/webgpu';

function canvas(width: number, height = width) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  const ctx = surface.getContext('2d');
  if (!ctx) throw new Error('无法创建街面纹理');
  return ctx;
}

function texture(ctx: CanvasRenderingContext2D, tile = false) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  if (tile) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export function pavement(kind: 'asphalt' | 'concrete' | 'paint') {
  let seed = 120;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const size = kind === 'paint' ? 256 : 1024;
  const ctx = canvas(size);
  const image = ctx.createImageData(size, size);
  const pixels = image.data;
  const base = { asphalt: [81, 81, 83], concrete: [175, 170, 160], paint: [230, 227, 211] }[kind];
  const grain = kind === 'concrete' ? 23 : 42;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = (random() + random() - 1) * grain + (random() > .98 ? 35 : 0);
    pixels[i] = base[0] + value;
    pixels[i + 1] = base[1] + value;
    pixels[i + 2] = base[2] + value;
    pixels[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);

  // 周期性低频色斑叠加在细颗粒上，避免铺装远看只有纯色。
  for (const resolution of [8, 32, 128]) {
    const field = canvas(resolution + 2);
    for (let j = 0; j < resolution; j++) {
      for (let i = 0; i < resolution; i++) {
        field.fillStyle = random() > .5 ? '#fff' : '#000';
        field.fillRect(1 + i, 1 + j, 1, 1);
      }
    }
    field.drawImage(field.canvas, 1, 1, 1, resolution, resolution + 1, 1, 1, resolution);
    field.drawImage(field.canvas, resolution, 1, 1, resolution, 0, 1, 1, resolution);
    field.drawImage(field.canvas, 0, 1, resolution + 2, 1, 0, resolution + 1, resolution + 2, 1);
    field.drawImage(field.canvas, 0, resolution, resolution + 2, 1, 0, 0, resolution + 2, 1);
    const step = size / resolution;
    ctx.globalAlpha = .045;
    ctx.drawImage(field.canvas, -step, -step, size + step * 2, size + step * 2);
  }
  ctx.globalAlpha = 1;
  if (kind === 'concrete') {
    const slab = size / 4;
    for (let x = 0; x < size; x += slab) {
      for (let z = 0; z < size; z += slab) {
        ctx.fillStyle = random() > .5 ? '#402e1d13' : '#ffffff11';
        ctx.fillRect(x, z, slab, slab);
        ctx.strokeStyle = '#3c38334d';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, z, slab, slab);
        ctx.strokeStyle = '#f5eee04a';
        ctx.strokeRect(x + 3, z + 3, slab - 6, slab - 6);
      }
    }
  }
  if (kind === 'paint') {
    ctx.fillStyle = '#565556';
    for (let i = 0; i < 1300; i++) {
      ctx.fillRect(random() * size, random() * size, random() * 2, random() * 4);
    }
  } else {
    ctx.strokeStyle = '#28241e69';
    for (let i = 0; i < 7; i++) {
      let x = 160 + random() * (size - 320);
      let y = 160 + random() * (size - 320);
      const angle = random() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 22; j++) {
        x += Math.cos(angle) * 5 + random() * 11 - 5.5;
        y += Math.sin(angle) * 5 + random() * 11 - 5.5;
        ctx.lineTo(x, y);
      }
      ctx.lineWidth = .65 + random() * 1.5;
      ctx.stroke();
    }
  }
  return texture(ctx, true);
}

export function signTexture(street: string) {
  const ctx = canvas(768, 160);
  ctx.fillStyle = '#076340';
  ctx.fillRect(0, 0, 768, 160);
  ctx.strokeStyle = '#eef6eb';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(7, 7, 754, 146, 10);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 124px Arial';
  ctx.fillText(street, 40, 120, 567);
  ctx.font = 'bold 85px Arial';
  ctx.textAlign = 'right';
  ctx.fillText('St', 727, 119);
  return texture(ctx);
}

export function oneWayTexture(right: boolean) {
  const ctx = canvas(512, 160);
  ctx.fillStyle = '#111517';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#eae9de';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 502, 150);
  ctx.fillStyle = '#f7f5ef';
  ctx.beginPath();
  for (const [x, y] of [[23, 39], [389, 39], [389, 16], [493, 80], [389, 144], [389, 121], [23, 121]]) {
    ctx.lineTo(right ? x : 512 - x, y);
  }
  ctx.fill();
  ctx.fillStyle = '#101316';
  ctx.font = 'bold 66px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('ONE WAY', right ? 211 : 301, 104, 340);
  return texture(ctx);
}

export function coverTexture() {
  const ctx = canvas(64);
  const rect = (color:string,x:number,y:number,w:number,h:number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x,y,w,h);
  };
  const dark = '#19181a', iron = '#39383a', light = '#726c64';
  [dark,light,iron,iron,dark,light,iron].forEach((color,i)=>rect(color,i,i,64-2*i,64-2*i));
  for (let y=9;y<=49;y+=8) for (let x=9;x<=49;x+=8) {
    const across = (x+y)%16===2;
    const w = across ? 6 : 3, h = across ? 3 : 6;
    rect(dark,x,y,w+1,h+1);
    rect(light,x,y,w,h);
    rect('#5e5a55',x+1,y+1,w-1,h-1);
  }
  for (const x of [5,53]) for (const y of [5,53]) {
    rect(dark,x,y,6,6);
    rect(light,x+1,y+1,4,4);
    rect(iron,x+1,y+2,4,1);
  }
  rect(dark,11,19,42,26);
  rect(iron,12,20,40,24);
  // 压铸铭文逐格绘制，避免系统字体抗锯齿使近景发糊。
  const glyphs = {
    N:[17,25,21,19,17], Y:[17,10,4,4,4], C:[15,16,16,16,15],
    S:[15,16,14,1,30], E:[31,16,30,16,31], W:[17,17,21,21,10], R:[30,17,30,20,18],
  };
  function stamp(text:(keyof typeof glyphs)[],y:number,scale:number) {
    const start = 32-Math.floor((text.length*6-1)*scale/2);
    text.forEach((letter,i)=>glyphs[letter].forEach((row,j)=>{
      for (let k=0;k<5;k++) if (row & (16>>k)) {
        rect('#a59d8e',start+(i*6+k)*scale,y+j*scale,scale,scale);
      }
    }));
  }
  stamp(['N','Y','C'],23,2);
  stamp(['S','E','W','E','R'],36,1);
  const map = texture(ctx);
  map.magFilter = THREE.NearestFilter;
  return map;
}
