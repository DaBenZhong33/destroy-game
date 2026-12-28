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
  singleBed:model('单人床','furniture',1000,830,2000,800,box=>{
    legs(box,442,925,190,68,'wood',oak);
    box('frame','wood',oak,0,190,0,1000,108,2000);
    for (const i of sides) box('post/'+i,'wood',oak,i*457,298,-965,68,532,70);
    for (let i=0;i<3;i++) box('slat/'+i,'wood',walnut,0,508+104*i,-965,846,72,44);
    box('mattress','fabric',linen,0,298,30,956,176,1900);
    box('pillow','fabric',0xffdda2,0,474,-670,650,110,380);
    box('cover','fabric',0x4d769b,0,474,280,966,68,1400);
    for (let i=0;i<3;i++) box('band/'+i,'fabric',0x9cbfda,0,542,635+110*i,966,12,54);
  }),
  nightstand:model('床头柜与台灯','furniture',460,954,420,800,box=>{
    legs(box,182,158,145,36,'wood',walnut);
    box('chest','wood',walnut,0,145,-20,436,356,358);
    for (let i=0;i<2;i++) {
      box('drawer/'+i,'wood',oak,0,157+i*171,171,416,160,24);
      box('knob/'+i,'metal',0xc78f3c,0,219+i*171,196,48,36,26);
    }
    box('top','wood',oak,0,501,0,460,34,420);
    box('lamp/plinth','metal',graphite,66,535,-45,175,34,175);
    box('lamp/stem','metal',0xc79146,66,569,-45,34,190,34);
    box('lamp/shade','fabric',0xffcf7a,66,759,-45,258,150,258);
    box('lamp/crown','fabric',0xffedbd,66,909,-45,210,45,210);
  }),
  bookcase:model('彩色藏书架','furniture',920,1720,340,800,box=>{
    box('back','wood',walnut,0,0,-156,920,1720,28);
    for (const i of sides) box('side/'+i,'wood',oak,i*442,0,14,36,1720,312);
    const spines=[0x235c71,0xd58f41,0xb9473f,0x699068,0x6682af,0xe6cc9c];
    for (let i=0;i<5;i++) box('shelf/'+i,'wood',oak,0,420*i,14,848,40,312);
    for (let i=0;i<4;i++) {
      const side=i%2?1:-1, y=40+420*i;
      for (let j=0;j<7;j++) box('spine/'+i+'/'+j,'wood',spines[(j+2*i)%spines.length],
        side*(378-69*j),y,18,66,214+(j*43+i*57)%119,232+(i+j)%3*24);
      for (let j=0;j<3;j++) box('stack/'+i+'/'+j,'wood',spines[(j+i)%spines.length],
        -260*side,y+j*56,24,289-j*22,56,240);
    }
  }),
  tvStand:model('电视与矮柜','furniture',1400,1200,400,800,box=>{
    legs(box,640,143,106,48,'metal',graphite);
    box('base','wood',walnut,0,106,0,1400,40,400);
    for (const i of sides) {
      box('cabinet/'+i,'wood',oak,i*478,146,-10,444,238,380);
      box('pull/'+i,'metal',graphite,i*478,318,190,145,30,20);
      box('tv/foot/'+i,'metal',graphite,i*362,426,-10,64,66,264);
    }
    box('speaker','metal',graphite,0,146,70,428,102,198);
    box('top','wood',walnut,0,384,0,1400,42,400);
    box('tv/case','metal',graphite,0,492,-20,1210,708,60);
    box('tv/glass','glass',0x1a384b,0,524,16,1176,658,12);
    box('tv/indicator','glass',0x40b69b,445,502,15,36,10,10);
  }),
  coffeeTable:model('双层茶几','furniture',900,452,520,800,box=>{
    legs(box,401,206,380,38,'metal',graphite);
    box('shelf','wood',walnut,0,125,0,764,34,446);
    box('magazine','wood',teal,-140,159,20,290,38,240);
    box('top','wood',oak,0,380,0,900,44,520);
    box('tray','wood',walnut,154,424,0,317,28,248);
  }),
  armchair:model('休闲单椅','furniture',820,870,800,800,box=>{
    legs(box,327,312,167,56,'wood',walnut);
    box('frame','wood',oak,0,167,0,820,92,800);
    for (const i of sides) {
      box('arm/post/'+i,'wood',walnut,350*i,259,280,70,272,65);
      box('arm/'+i,'wood',oak,350*i,531,97,108,54,588);
    }
    box('back','fabric',0xbf762e,0,259,-300,814,611,200);
    box('seat','fabric',0xe8a546,0,259,100,612,174,600);
    box('pillow','fabric',0xffd077,0,433,-108,502,221,184);
  }),
  plant:model('陶盆绿植','furniture',520,1070,520,800,box=>{
    box('pot/foot','concrete',0xac6948,0,0,0,252,80,252);
    box('pot/body','concrete',clay,0,80,0,330,235,330);
    box('pot/rim','concrete',0xef9d6f,0,315,0,372,60,372);
    box('soil','wood',0x543728,0,375,0,308,22,308);
    box('trunk','wood',0x476334,0,397,0,60,552,60);
    for (const i of sides) {
      const y=i>0?683:464;
      box('leaf/x/'+i,'fabric',0x418359,i*145,y,0,230,95,136);
      box('tip/x/'+i,'fabric',0x6eaf57,i*204,y+95,0,112,92,136);
      box('leaf/z/'+i,'fabric',0x28694b,0,y+101,i*145,136,106,230);
      box('tip/z/'+i,'fabric',0x96c768,0,y+207,i*204,136,82,112);
    }
    box('crown','fabric',0x609f50,0,949,0,155,121,155);
  }),
  cooler:model('双门商用冷柜','fixture',1080,1980,720,900,box=>{
    box('case','metal',0x425963,0,0,-51,1080,1980,618);
    box('header','metal',0x158c93,0,1740,282,1080,240,48);
    box('strip','glass',0xc0eee9,0,1775,315,976,68,18);
    for (const i of sides) {
      box('door/'+i,'metal',steel,i*267,192,276,530,1548,36);
      box('glass/'+i,'glass',0x548da3,i*267,233,304,446,1465,20);
      box('handle/'+i,'metal',graphite,i*78,735,337,40,550,46);
    }
    for (let i=0;i<4;i++) box('vent/'+i,'metal',graphite,0,35+i*38,267,995,22,18);
  }),
  printer:model('办公复印机','fixture',580,1120,620,900,box=>{
    box('plinth','metal',graphite,0,0,0,510,86,528);
    box('base','metal',enamel,0,86,-30,580,568,560);
    for (let i=0;i<3;i++) {
      box('drawer/'+i,'metal',steel,0,110+175*i,265,528,158,30);
      box('grip/'+i,'metal',graphite,0,198+175*i,295,196,36,30);
    }
    box('rear','metal',graphite,0,654,-209,580,210,202);
    box('support','metal',graphite,-208,654,71,164,210,358);
    box('paper','wood',0xfff9ed,86,654,74,380,46,312);
    box('scanner','metal',enamel,0,864,-30,580,120,560);
    box('panel','metal',graphite,-119,864,280,286,120,60);
    box('screen','glass',0x4fb7c4,-119,984,280,240,14,50);
    box('feeder','metal',steel,0,984,-100,542,136,395);
  }),
  sectional:model('转角沙发','furniture',2400,880,1450,800,box=>{
    box('plinth','wood',walnut,0,0,-310,2270,112,724);
    box('extension/plinth','wood',walnut,770,0,385,717,112,620);
    box('frame','fabric',0x30596a,0,112,-300,2400,166,850);
    box('extension/frame','fabric',0x30596a,771,112,425,858,166,600);
    for (const i of sides) {
      box('arm/'+i,'fabric',0x436d7f,i*1113,278,-300,174,346,850);
      box('pillow/'+i,'fabric',i>0?0xe7aa53:0xafd9ce,782*i,454,-379,388,305,178);
    }
    for (let i=-1;i<=1;i++) {
      const chaise=i===1;
      box('back/'+i,'fabric',0x436d7f,684*i,278,-600,678,602,250);
      box('seat/'+i,'fabric',0x54899b,684*i,278,chaise?125:-175,678,176,chaise?1200:600);
    }
  }),
  kitchen:model('备餐台与水槽','fixture',1360,1160,620,900,box=>{
    box('toe','wood',graphite,0,0,-30,1280,95,530);
    box('cabinet','wood',walnut,0,95,-36,1340,717,548);
    for (let i=0;i<4;i++) {
      const x=(i-1.5)*332;
      box('door/'+i,'wood',0x668878,x,109,256,324,697,36);
      box('pull/'+i,'metal',0xc9a262,x,704,291,188,32,34);
    }
    box('counter','concrete',linen,0,812,0,1360,64,620);
    box('basin','metal',steel,-342,876,41,540,26,405);
    box('drain','metal',graphite,-342,902,-10,72,10,72);
    box('tap','metal',steel,-342,876,-218,38,246,38);
    box('spout','metal',steel,-342,1122,-128,38,38,218);
    box('board','wood',oak,344,876,42,438,40,324);
  }),
  officeChair:model('办公转椅','furniture',600,1030,600,800,box=>{
    for (const i of sides) {
      box('wheel/x/'+i,'metal',graphite,i*272,0,0,56,62,66);
      box('wheel/z/'+i,'metal',graphite,0,0,i*272,66,62,56);
      box('spoke/'+i,'metal',steel,0,62,i*166,64,54,268);
      box('arm/post/'+i,'metal',steel,i*247,432,0,36,200,58);
      box('arm/rest/'+i,'metal',graphite,i*247,632,0,64,52,342);
    }
    box('spine','metal',steel,0,62,0,600,54,64);
    box('piston','metal',graphite,0,116,0,104,264,104);
    box('base','metal',graphite,0,380,0,542,52,528);
    box('seat','fabric',teal,0,432,25,458,88,468);
    box('back','fabric',0x244a57,0,432,-252,436,504,82);
    box('headrest','fabric',teal,0,936,-252,320,94,96);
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
