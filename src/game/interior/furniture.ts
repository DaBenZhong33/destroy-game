import type {Rect} from '../city/structureRecord.ts';
import type {MaterialId, Part} from '../engine/types.ts';

// 设计尺寸是游戏推断，不是实楼量测。制模用毫米，x/z 为中心，y 为底面；对外统一为米。
type Box = (id:string, material:MaterialId, color:number, x:number, y:number, z:number,
            width:number, height:number, depth:number) => void;
export type Turn = 0 | 1 | 2 | 3;

function model(name:string, kind:'furniture'|'fixture', width:number, height:number,
               depth:number, clearance:number, build:(box:Box)=>void) {
  const parts:Part[]=[];
  build((id,material,color,x,y,z,w,h,d)=>{
    parts.push(Object.freeze({id,kind,material,color,x:x/1000,y:(y+h/2)/1000,z:z/1000,
      width:w/1000,height:h/1000,depth:d/1000}));
  });
  return Object.freeze({name,width:width/1000,height:height/1000,depth:depth/1000,
    clearance:clearance/1000,parts:Object.freeze(parts)});
}

const oak=0xc89159, walnut=0x76492f, graphite=0x303942, steel=0x97a6ae, enamel=0xe3e8df;
const pane=0x304f5b, linen=0xfff1db, teal=0x31786f, clay=0xc75736;
const sides=[-1,1];

function legs(box:Box, x:number, z:number, h:number, size:number, material:MaterialId, color:number) {
  for (const i of sides) for (const j of sides) {
    box('leg/'+i+'/'+j,material,color,x*i,0,z*j,size,h,size);
  }
}

export const catalog=Object.freeze({
  bed:model('双人床','furniture',1400,880,2050,800,box=>{
    legs(box,620,900,150,80,'wood',walnut);
    box('frame','wood',oak,0,150,0,1400,140,2050);
    box('head','wood',walnut,0,290,-990,1400,590,70);
    box('mattress','fabric',linen,0,290,35,1380,210,1960);
    for (const i of sides) box('pillow/'+i,'fabric',0xf6e3c8,340*i,500,-680,570,115,390);
    box('quilt','fabric',teal,0,500,330,1400,80,1380);
    box('fold','fabric',0x87bcb1,0,580,-250,1400,40,220);
  }),
  sofa:model('双人沙发','furniture',1850,850,840,800,box=>{
    legs(box,828,320,115,72,'wood',walnut);
    box('plinth','wood',walnut,0,115,0,1810,80,810);
    box('frame','fabric',0x9e452d,0,195,0,1850,105,840);
    for (const i of sides) {
      box('arm/'+i,'fabric',clay,835*i,300,0,180,300,840);
      box('back/'+i,'fabric',0xbd4e32,372*i,300,-310,740,550,220);
      box('seat/'+i,'fabric',0xdb7043,372*i,300,110,740,155,620);
    }
  }),
  table:model('餐桌','furniture',1200,750,760,800,box=>{
    legs(box,532,312,700,64,'wood',walnut);
    for (const i of sides) box('apron/'+i,'wood',walnut,0,610,312*i,1000,90,38);
    box('top','wood',oak,0,700,0,1200,50,760);
  }),
  chair:model('靠背椅','furniture',450,860,480,800,box=>{
    legs(box,194,203,395,38,'wood',walnut);
    box('seat','wood',oak,0,395,0,450,40,480);
    box('pad','fabric',teal,0,435,30,426,35,400);
    for (const i of sides) box('post/'+i,'wood',walnut,194*i,435,-203,38,275,38);
    box('back','wood',oak,0,710,-203,450,150,50);
  }),
  wardrobe:model('双开衣柜','furniture',1200,2000,600,900,box=>{
    box('toe','wood',walnut,0,0,-20,1140,90,520);
    box('body','wood',walnut,0,90,-40,1200,1910,520);
    for (const i of sides) {
      box('door/'+i,'wood',oak,298*i,110,240,590,1870,40);
      box('pull/'+i,'metal',graphite,50*i,895,280,28,240,40);
    }
  }),
  fridge:model('双门冰箱','fixture',700,1810,730,900,box=>{
    box('toe','metal',graphite,0,0,-30,640,65,620);
    box('body','metal',steel,0,65,-65,700,1745,600);
    box('cool','metal',enamel,0,65,275,700,1135,80);
    box('freeze','metal',enamel,0,1220,275,700,590,80);
    box('handle/lower','metal',graphite,-275,815,340,40,320,50);
    box('handle/upper','metal',graphite,-275,1280,340,40,270,50);
  }),
  stove:model('灶台烤箱','fixture',600,910,640,900,box=>{
    box('body','metal',steel,0,0,-40,600,885,560);
    box('door','metal',graphite,0,95,260,570,580,40);
    box('pane','glass',pane,0,155,290,490,380,20);
    box('pull','metal',steel,0,585,300,520,45,40);
    for (let i=0;i<4;i++) box('knob/'+i,'metal',graphite,135*i-202.5,745,265,65,65,50);
    for (const x of sides) for (const z of sides) {
      box('hob/'+x+'/'+z,'metal',graphite,x*141,885,z*130-40,215,25,215);
    }
  }),
  washer:model('滚筒洗衣机','fixture',600,850,640,900,box=>{
    box('body','metal',enamel,0,0,-35,600,850,570);
    box('drum','metal',graphite,0,140,270,444,444,40);
    box('window','glass',0x547481,0,184,305,356,356,30);
    box('drawer','metal',steel,-163,695,265,206,100,30);
    box('dial','metal',graphite,0,700,275,90,90,50);
    box('display','glass',pane,181,710,260,158,70,20);
  }),
  shelf:model('商品陈列架','furniture',1200,1750,450,900,box=>{
    box('back','metal',steel,0,0,-205,1200,1750,40);
    for (const i of sides) box('side/'+i,'metal',graphite,580*i,0,20,40,1750,410);
    const colors=[clay,0xe6b542,teal,0xf5d5a6,0x5e79a1];
    for (let i=0;i<5;i++) {
      const y=60+i*410;
      box('shelf/'+i,'metal',enamel,0,y,20,1120,38,410);
      if (i===4) break;
      for (let j=0;j<5;j++) box('goods/'+i+'/'+j,'wood',colors[(i+j)%5],
        (j-2)*218,y+38,25,188,180+((i+j)%3)*48,260);
    }
  }),
  checkout:model('收银台','furniture',1400,1320,680,900,box=>{
    box('plinth','wood',graphite,0,0,0,1260,80,540);
    box('counter','wood',teal,0,80,0,1320,800,600);
    box('stripe','wood',oak,0,675,310,1320,62,20);
    box('top','wood',oak,0,880,0,1400,65,680);
    box('till','metal',graphite,350,945,0,420,120,390);
    box('stand','metal',steel,350,1065,-50,72,75,66);
    box('screen','metal',graphite,350,1140,-50,326,180,65);
    box('display','glass',0x649898,350,1160,-7.5,286,140,20);
  }),
  desk:model('电脑工位','furniture',1240,1260,680,900,box=>{
    legs(box,555,272,705,50,'metal',graphite);
    box('top','wood',oak,0,705,0,1240,45,680);
    box('foot','metal',graphite,0,750,-142,320,25,220);
    box('stand','metal',steel,0,775,-142,65,135,45);
    box('monitor','metal',graphite,0,910,-142,590,350,54);
    box('screen','glass',0x51788f,0,940,-107,550,300,16);
    box('keyboard','metal',graphite,0,750,140,440,25,148);
    box('mouse','metal',enamel,330,750,140,58,38,100);
  }),
  file:model('文件柜','furniture',480,1220,560,900,box=>{
    box('body','metal',0x415564,0,0,-38,480,1220,484);
    for (let i=0;i<4;i++) {
      const y=28+296*i;
      box('drawer/'+i,'metal',0x7493a1,0,y,222,450,276,36);
      box('handle/'+i,'metal',graphite,0,y+112,260,190,40,40);
    }
  }),
  sink:model('洗手台','fixture',700,1080,540,800,box=>{
    box('cabinet','wood',teal,0,0,0,650,760,490);
    box('basin','concrete',enamel,0,760,0,700,50,540);
    box('back','concrete',enamel,0,810,-200,700,85,140);
    box('front','concrete',enamel,0,810,245,700,85,50);
    for (const i of sides) box('edge/'+i,'concrete',enamel,i*315,810,45,70,85,350);
    box('tap','metal',steel,0,895,-195,48,150,48);
    box('spout','metal',steel,0,1045,-109,48,35,220);
  }),
  toilet:model('坐便器','fixture',420,810,680,800,box=>{
    box('base','concrete',enamel,0,0,10,284,275,485);
    box('bowl','concrete',enamel,0,275,0,380,130,680);
    box('seat','wood',0xc2cece,0,405,110,390,42,460);
    box('tank','concrete',enamel,0,405,-235,420,375,210);
    box('flush','metal',steel,0,780,-235,104,30,54);
  }),
});

export type ModelId=keyof typeof catalog;

// 正面依次朝 +z、+x、-z、-x。bounds 只供布局排斥，access 可共用，碰撞以分件为准。
export function instantiate(model:ModelId,id:string,x:number,base:number,z:number,turn:Turn) {
  if (!Object.hasOwn(catalog,model) || !id.trim() || ![x,base,z].every(Number.isFinite)
    || ![0,1,2,3].includes(turn)) throw new Error('家具模型或位姿无效：'+id);
  const spec=catalog[model], swap=turn%2===1;
  const dx=[0,1,0,-1][turn], dz=[1,0,-1,0][turn];
  const w=(swap?spec.depth:spec.width)/2, d=(swap?spec.width:spec.depth)/2;
  const bounds:Rect={x0:x-w,x1:x+w,z0:z-d,z1:z+d};
  const access:Rect={...bounds};
  if (dx) {
    access.x0=x+dx*w+Math.min(dx,0)*spec.clearance;
    access.x1=access.x0+spec.clearance;
  } else {
    access.z0=z+dz*d+Math.min(dz,0)*spec.clearance;
    access.z1=access.z0+spec.clearance;
  }
  const parts=spec.parts.map(p=>({...p,id:id+'/'+p.id,
    x:x+dz*p.x+dx*p.z, y:base+p.y, z:z+dz*p.z-dx*p.x,
    width:swap?p.depth:p.width,depth:swap?p.width:p.depth}));
  return {parts,bounds,access};
}
