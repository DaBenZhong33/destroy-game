import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,instantiate} from '../src/game/interior/furniture.ts';

const eps=1e-8;
const close=(a,b,id)=>assert.ok(Math.abs(a-b)<eps,id+'：'+a+' ≠ '+b);
const axes=[['x','width'],['y','height'],['z','depth']];

test('家具目录：部件有材质、编号唯一，面接触可追溯到底面且不相互穿插',()=>{
  const required=['bed','sofa','table','chair','wardrobe','fridge','stove','washer',
    'shelf','checkout','desk','file','sink','toilet'];
  const detailed=['singleBed','nightstand','bookcase','tvStand',
    'coffeeTable','armchair','plant','cooler','printer','sectional','kitchen','officeChair'];
  for (const key of required) assert.ok(Object.hasOwn(catalog,key),key);
  for (const key of detailed) assert.ok(catalog[key]?.parts.length>=8,key);
  for (const [key,{parts,clearance}] of Object.entries(catalog)) {
    assert.ok(clearance>=.8 && parts.length>=4,key);
    assert.equal(new Set(parts.map(p=>p.id)).size,parts.length,key);
    const contacts=new Map(parts.map(p=>[p,[]]));
    const grounded=new Set(parts.filter(p=>Math.abs(p.y-p.height/2)<eps));
    for (const [i,p] of parts.entries()) {
      assert.ok(p.id && !p.role && !p.anchor && !p.protected,key+'/'+p.id);
      assert.ok(['furniture','fixture'].includes(p.kind));
      assert.ok(['wood','metal','glass','concrete','fabric'].includes(p.material));
      assert.ok(Number.isInteger(p.color) && p.color>=0 && p.color<=0xffffff);
      for (const [axis,size] of axes) assert.ok(Number.isFinite(p[axis]) && p[size]>0);
      for (const q of parts.slice(0,i)) {
        const extents=axes.map(([a,s])=>(p[s]+q[s])/2-Math.abs(p[a]-q[a]));
        assert.ok(Math.min(...extents)<=eps,key+'：'+p.id+' 与 '+q.id+' 相交');
        if (Math.min(...extents)<-eps || extents.filter(e=>e>eps).length<2) continue;
        contacts.get(p).push(q);
        contacts.get(q).push(p);
      }
    }
    for (const p of grounded) for (const q of contacts.get(p)) grounded.add(q);
    assert.deepEqual(parts.filter(p=>!grounded.has(p)).map(p=>p.id),[],key+' 有悬空件');
  }
});

test('组合家具：书架分层、沙发留凹位、日常操作件在正面',()=>{
  const spines=catalog.bookcase.parts.filter(p=>p.id.startsWith('spine/'));
  assert.equal(new Set(spines.map(p=>(p.y-p.height/2).toFixed(3))).size,4);
  assert.ok(new Set(spines.map(p=>p.color)).size>=5);

  const sofa=catalog.sectional;
  const occupied=(x,z)=>sofa.parts.some(p=>Math.abs(p.x-x)<p.width/2 && Math.abs(p.z-z)<p.depth/2);
  assert.ok(occupied(-.65,-.25) && occupied(.65,-.25) && occupied(.65,.5));
  assert.ok(!occupied(-.65,.5));

  for (const [key,part] of [['cooler','handle/1'],['printer','panel'],['kitchen','pull/0'],
    ['nightstand','knob/0'],['tvStand','tv/glass']]) {
    const p=catalog[key].parts.find(p=>p.id===part);
    assert.ok(p && p.z>0,key+'/'+part);
    assert.ok(!catalog[key].parts.some(q=>q.z>p.z &&
      Math.abs(q.x-p.x)<(q.width+p.width)/2-eps && Math.abs(q.y-p.y)<(q.height+p.height)/2-eps),
      key+'/'+part+' 正面被挡');
  }
});

test('家具实例：四向实盒并集贴合占地及高度，净空在正前方且不占本体',()=>{
  const x=-21.2, y=3.78, z=5.95;
  const directions=[[0,1],[1,0],[0,-1],[-1,0]];
  for (const [key,spec] of Object.entries(catalog)) for (const [turn,[dx,dz]] of directions.entries()) {
    const id='b1/2/'+key;
    const {parts,bounds:b,access:a}=instantiate(key,id,x,y,z,turn);
    assert.deepEqual(parts.map(p=>p.id),spec.parts.map(p=>id+'/'+p.id));
    const width=turn%2?spec.depth:spec.width, depth=turn%2?spec.width:spec.depth;
    for (const [axis,size] of axes) {
      const min=Math.min(...parts.map(p=>p[axis]-p[size]/2));
      const max=Math.max(...parts.map(p=>p[axis]+p[size]/2));
      close(min,axis==='y'?y:b[axis+'0'],id+'/'+axis);
      close(max,axis==='y'?y+spec.height:b[axis+'1'],id+'/'+axis);
    }
    close(b.x0,x-width/2,id);
    close(b.x1,x+width/2,id);
    close(b.z0,z-depth/2,id);
    close(b.z1,z+depth/2,id);
    close(a.x1-a.x0,dx?spec.clearance:spec.width,id);
    close(a.z1-a.z0,dz?spec.clearance:spec.width,id);
    close((a.x0+a.x1)/2,x+dx*(spec.depth+spec.clearance)/2,id);
    close((a.z0+a.z1)/2,z+dz*(spec.depth+spec.clearance)/2,id);
    for (const [i,p] of parts.entries()) {
      const local=spec.parts[i];
      close(dx*(p.x-x)+dz*(p.z-z),local.z,p.id);
      close(dz*(p.x-x)-dx*(p.z-z),local.x,p.id);
    }
  }
});

test('家具实例独立且可重建，不接受无效模型、编号或位姿',()=>{
  const args=['fridge','b1/1/fridge',0,.16,0,1];
  const first=instantiate(...args), second=instantiate(...args);
  first.parts[0].x++;
  assert.notDeepEqual(first,second);
  assert.deepEqual(instantiate(...args),second);
  for (const [i,value] of [[0,'unknown'],[0,'constructor'],[1,' '],[2,NaN],[3,Infinity],[5,4]]) {
    assert.throws(()=>instantiate(...args.with(i,value)),/模型或位姿无效/);
  }
});
