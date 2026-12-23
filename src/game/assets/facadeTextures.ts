import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';

type Context = CanvasRenderingContext2D;
type Ink = string | CanvasGradient;

export const shops = [
  ['ORCHARD  DELI', '#15523e'], ['LAUNDROMAT', '#226780'],
  ['MOTT  BOOKS', '#224550'], ['PIZZA  &  PASTA', '#9b3424'],
  ['RIVINGTON  SUPPLY', '#384343'], ['FRESH  BAGELS', '#9b5630'],
  ['RECORD SHOP', '#33303a'], ['FLOWERS', '#47624c'],
  ['COFFEE  ROASTERS', '#423c35'], ['BARBER', '#842b2b'],
  ['BAKERY', '#5f4136'], ['MARKET', '#315643'],
] as const;

function surface(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { ctx, texture };
}

function stream() {
  let state = 120;
  return () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296;
}

function rect(ctx: Context, x: number, y: number, w: number, h: number, ink: Ink) {
  ctx.fillStyle = ink;
  ctx.fillRect(x, y, w, h);
}

function shade(ctx: Context, top: string, bottom: string, y = 0, height = 512) {
  const g = ctx.createLinearGradient(0, y, 0, y + height);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

function text(ctx: Context, word: string, x: number, y: number, font: string, width: number, ink: string) {
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font;
  ctx.fillText(word, x, y, width);
}

// 16 块砖、48 皮，贴图跨立面按实际米数重复。
export function brickTexture() {
  const { ctx, texture } = surface(1024);
  const rand = stream();
  rect(ctx, 0, 0, 1024, 1024, '#f4efe7');
  for (let j = 0; j < 48; j++) {
    const y = j * 1024 / 48;
    for (let i = -1; i < 16; i++) {
      const x = i * 64 + (j % 2) * 32;
      const tone = Math.floor(174 + rand() * 61);
      rect(ctx, x, y, 62, 19.8, '#78736f');
      rect(ctx, x + 0.6, y + 1.7, 61.2, 18.2, `rgb(${tone} ${tone - rand() * 13} ${tone - rand() * 9})`);
      rect(ctx, x + 2, y + 18, 60, 1, '#fffbdd50');
    }
  }
  const pixels = ctx.getImageData(0, 0, 1024, 1024);
  for (let p = 0; p < pixels.data.length; p += 4) {
    const noise = (rand() - 0.5) * 38;
    for (let channel = 0; channel < 3; channel++) pixels.data[p + channel] += noise;
  }
  ctx.putImageData(pixels, 0, 0);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

export function tileBounds(tile: number) {
  if (tile < 8) return [tile * 256, 0, 256, 512];
  if (tile < 12) return [(tile - 8) * 512, 512, 512, 512];
  if (tile < 16) return [(tile - 12) * 256, 1024, 256, 512];
  if (tile < 24) return [1024, 1024 + (tile - 16) * 128, 1024, 128];
  if (tile < 28) return [0, 1536 + (tile - 24) * 128, 1024, 128];
  // 样本复用原样板的两格门牌与广告，20 块门牌、卷帘和素门共占 512×512。
  if (tile < 48) return [512+(tile-28)%5*102,1024+Math.floor((tile-28)/5)*64,102,64];
  return [512+(tile-48)*256,1280,256,256];
}

function reflections(ctx: Context, width: number, rand: () => number) {
  for (let x = -8; x < width; x += 60) {
    const y = 154 + rand() * 112;
    rect(ctx, x, y, 61, 310, '#152d3c42');
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 3; i++) rect(ctx, x + i * 19 + 4, y + j * 39 + 12, 11, 21, '#aec9de24');
    }
  }
  ctx.save();
  ctx.transform(1, 0, -0.47, 1, 0, 0);
  rect(ctx, width * 0.74, 0, width * 0.18, 512, '#c4f3ff17');
  rect(ctx, width * 0.96, 0, width * 0.035, 512, '#e9ffff12');
  ctx.restore();
  rect(ctx, 0, 0, width, 66, shade(ctx, '#131d23bb', '#15191c00', 0, 66));
}

function windowTile(ctx: Context, tile: number, rand: () => number) {
  const frame = tile % 3 === 1 ? '#e3dac7' : '#292d30';
  rect(ctx, 0, 0, 256, 512, '#1c2224');
  rect(ctx, 15, 14, 226, 486, shade(ctx, '#9db4bf', '#182a39'));
  if (tile === 2 || tile === 7) {
    rect(ctx, 16, 48, 223, 431, shade(ctx, '#835036', '#ffbd75'));
    rect(ctx, 100, 93, 60, 28, '#fff3b5');
    for (const x of [19, 175]) rect(ctx, x, 16, 62, 463, '#e8c49b99');
  }
  reflections(ctx, 256, rand);
  const bottom = [70, 187, 10, 319, 25, 120, 383, 8][tile];
  rect(ctx, 15, 10, 226, bottom, tile === 3 ? '#817e74' : '#b1b2a7');
  for (let y = 17; y < bottom + 10; y += 7) rect(ctx, 15, y, 226, 2, '#22273158');
  for (const x of [5, 233]) rect(ctx, x, 4, 18, 504, frame);
  for (const y of [5, 244, 489]) {
    rect(ctx, 5, y, 244, 18, frame);
    rect(ctx, 5, y, 244, 3, '#ffffff4a');
    rect(ctx, 5, y + 18, 244, 5, '#1717136e');
  }
  if (tile % 2 === 0) rect(ctx, 124, 14, 8, 480, frame);
}

function storefront(ctx: Context, tile: number, rand: () => number) {
  rect(ctx, 0, 0, 512, 512, shade(ctx, '#22353b', '#645345'));
  for (let i = 0; i < 3; i++) rect(ctx, 32 + i * 164, 68, 119, 9, '#fff2c9');
  if (tile === 9) {
    rect(ctx, 0, 123, 512, 380, '#39657a');
    for (const x of [86, 256, 426]) {
      for (const y of [226, 410]) {
        rect(ctx, x - 79, y - 94, 158, 177, shade(ctx, '#e8e4d8', '#94a1a1', y - 94, 177));
        rect(ctx, x - 61, y - 81, 66, 17, '#33444d');
        rect(ctx, x + 48, y - 78, 8, 8, '#ad4627');
        for (const [r, ink] of [[63, '#575f63'], [56, '#babebe'], [46, '#1d303c']] as const) {
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(x, y + 7, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (tile === 11) {
    // 店内的天花灯、冷柜和前方柜台。
    rect(ctx, 0, 112, 512, 270, '#263537');
    for (let x = 0; x < 512; x += 128) {
      rect(ctx, x, 117, 119, 236, '#809692');
      rect(ctx, x + 4, 122, 111, 226, '#233f4e');
      for (let y = 138; y < 336; y += 44) {
        for (let k = 0; k < 6; k++) {
          const ink = ['#9e7636', '#ba3022', '#478760', '#ddc37a'][Math.floor(4 * rand())];
          const left = x + 7 + k * 18;
          rect(ctx, left + 4, y, 6, 8, ink);
          rect(ctx, left, y + 6, 14, 26, ink);
          rect(ctx, left + 1, y + 11, 12, 12, '#ddd8af');
        }
        rect(ctx, x + 4, y + 33, 111, 5, '#9ba9a8');
      }
    }
    rect(ctx, 0, 373, 512, 139, '#795139');
    rect(ctx, 0, 362, 512, 12, '#d0bda5');
    for (let x = 0; x < 512; x += 18) rect(ctx, x, 374, 2, 138, '#352719');
  } else {
    const labels = ['#eeb44c', '#de5c31', '#6e9345', '#dfdfc7', '#327586', '#a94437'];
    for (let y = 187; y < 512; y += 72) {
      rect(ctx, 0, y - 61, 512, 65, '#2b2a23');
      for (let x = 2; x < 512; x += tile === 10 ? 14 : 33) {
        const h = 28 + rand() * 30;
        const w = tile === 10 ? 12 : 30;
        rect(ctx, x, y - h, w, h, labels[Math.floor(rand() * labels.length)]);
        rect(ctx, x + 2, y - h + 7, w - 4, 9, '#f6e5bcaf');
        rect(ctx, x, y - h, w * 0.23, h, '#38342352');
      }
      rect(ctx, 0, y, 512, 5, '#ad8e65');
    }
  }
  rect(ctx, 0, 0, 512, 512, shade(ctx, '#18415426', '#10182073'));
  reflections(ctx, 512, rand);
}

function detail(ctx: Context, tile: number, rand: () => number) {
  if (tile === 12) {
    rect(ctx, 0, 0, 256, 512, '#262f31');
    rect(ctx, 16, 15, 224, 394, shade(ctx, '#5c7883', '#20303a'));
    reflections(ctx, 256, rand);
    rect(ctx, 18, 426, 220, 67, '#3e4545');
    rect(ctx, 19, 25, 217, 40, '#303639');
    rect(ctx, 32, 123, 192, 75, '#0c2629');
    ctx.strokeStyle = '#2ad5ce';
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 127, 184, 67);
    text(ctx, 'OPEN', 128, 164, 'bold 57px Arial', 173, '#ff7f64');
    rect(ctx, 33, 221, 8, 101, '#d3b17d');
  } else if (tile === 13) {
    rect(ctx, 0, 0, 256, 512, '#d0271c');
    ctx.strokeStyle = '#ffe2a1';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, 228, 484);
    for (let i = 0; i < 4; i++) {
      text(ctx, 'DELI'[i], 128, 94 + i * 111, '900 136px Arial', 181, '#fff2bf');
    }
  } else if (tile === 14) {
    rect(ctx, 0, 0, 256, 512, '#123e36');
    ctx.scale(1, 2.4);
    text(ctx, '120', 128, 106, 'bold 114px Georgia', 230, '#efdfb4');
    for (const y of [42, 168]) rect(ctx, 32, y, 192, 3, '#d1ad6a');
  } else {
    rect(ctx, 0, 0, 256, 512, '#f6e9c0');
    text(ctx, 'HOT', 128, 86, '900 93px Arial', 215, '#be3822');
    text(ctx, 'COFFEE', 128, 166, '900 64px Arial', 231, '#252323');
    rect(ctx, 22, 217, 212, 12, '#be3822');
    text(ctx, '$1.50', 128, 329, 'bold 125px Georgia', 219, '#b72f1b');
    text(ctx, 'FRESH DAILY', 128, 453, 'bold 35px Arial', 213, '#252323');
  }
}

export function frontageTexture(sample?: readonly string[]) {
  const { ctx, texture } = surface(2048);
  const rand = stream();
  for (let tile = 0; tile < (sample ? 50 : 16 + shops.length); tile++) {
    if (sample && (tile===14 || tile===15)) continue;
    const [x, y, w, h] = tileBounds(tile);
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    if (tile < 8) windowTile(ctx, tile, rand);
    else if (tile < 12) storefront(ctx, tile, rand);
    else if (sample && tile === 13) {
      // 样本无 120 号侧招，此格给玻璃塔使用。
      rect(ctx,0,0,w,h,shade(ctx,'#b5ccd7','#3c5365'));
      reflections(ctx,w,rand);
      for (const edge of [0,w-6]) rect(ctx,edge,0,6,h,'#1d282e');
    } else if (tile < 16) detail(ctx, tile, rand);
    else if (tile === 48) {
      rect(ctx,0,0,w,h,shade(ctx,'#585756','#aaa69f',0,h));
      for (let j=0;j<h;j+=8) {
        rect(ctx,0,j,w,2,'#37363885');
        rect(ctx,0,j+2,w,1,'#e8e1d77a');
      }
      rect(ctx,0,h-11,w,11,'#474445');
    } else if (tile === 49) {
      rect(ctx,0,0,w,h,'#27272a');
      rect(ctx,18,9,w-36,h-42,shade(ctx,'#68838d','#203036',0,h));
      rect(ctx,18,58,w-36,7,'#262d30');
      rect(ctx,36,102,8,55,'#d6ae6c');
    } else if (tile >= 28) {
      rect(ctx,0,0,w,h,'#213235');
      rect(ctx,5,5,w-10,2,'#cbaa76');
      rect(ctx,5,h-7,w-10,2,'#cbaa76');
      text(ctx,sample![tile-28],w/2,h/2+1,'bold 42px Georgia',w-10,'#fff3d8');
    } else {
      const [name, color] = shops[tile - 16];
      rect(ctx, 0, 0, w, h, color);
      for (const edge of [10, 114]) rect(ctx, 13, edge, 998, 3, '#e3c488');
      text(ctx, name, 512, 69, tile % 2 ? '900 101px Arial' : 'bold 98px Georgia', 917, '#fff1ce');
    }
    ctx.restore();
  }
  return texture;
}
