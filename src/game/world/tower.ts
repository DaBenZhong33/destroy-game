import type {Part} from '../engine/types.ts';

// 保留旧档部件号和外包围盒。支架下方是空的，金属箍占独立的一层，不与罐身重叠。
export function roofTower():Part {
  const tower:Part={id:'120/tower',kind:'fixture',material:'metal',x:-11.05,y:10.33,z:11.2,
    width:2.76,height:5.16,depth:2.76,color:0x956646};
  const boxes:Part[]=[];
  const iron=0x383535, base=tower.y-tower.height/2;
  function block(x:number,y:number,z:number,width:number,height:number,depth:number,color:number) {
    boxes.push({...tower,x:tower.x+x,y:base+y+height/2,z:tower.z+z,width,height,depth,color,anchor:y===0});
  }
  for (const x of [-.86,.86]) for (const z of [-.86,.86]) {
    block(x,0,z,.22,.12,.22,iron);
    block(x,.12,z,.14,1.38,.14,iron);
  }
  for (let band=0;band<=5;band++) {
    const bottom=1.5+band*.55;
    block(0,bottom,0,2.68,.06,2.68,iron);
    if (band===5) break;
    for (let i=0;i<8;i++) block((i-3.5)*.32,bottom+.06,0,.32,.49,2.56,
      [0x946343,0xa57650,0x825437,0x986a49][i%4]);
  }
  for (let i=0;i<5;i++) {
    const side=2.76-i*.52;
    block(0,4.31+i*.17,0,side,.17,side,0x4b433b+i*0x030303);
  }
  tower.profile=boxes;
  return tower;
}
