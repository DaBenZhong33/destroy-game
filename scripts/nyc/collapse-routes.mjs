// 从完好蓝图选择瞄点；实际首个受阻部件由游戏在落锤时投射。
// full 按两端、中央、其余中墩的次序尝试，观察到整楼失稳时停止。
export function routes(parts,id) {
  const walls=parts.filter(p=>p.id.startsWith(id+'/') && p.role==='wall' && Math.abs(p.y-1.6)<p.height/2)
  const o=walls.filter(p=>p.id.startsWith(id+'/o/')),r=walls.filter(p=>p.id.startsWith(id+'/r/'))
  const orchard=o.length && (!r.length || o.length<=r.length)
  const along=orchard?'z':'x',normal=orchard?'x':'z'
  const face=(orchard?o:r).sort((a,b)=>a[along]-b[along])
  const first=face[0],last=face.at(-1)
  const mid=(first[along]+last[along])/2
  const tower=Math.abs(first[normal])>10
  const distance=tower?9:orchard?(first[normal]>8?6.3:5.4):(first[normal]>7.6?5.85:5.1)
  function shot(p,y,inset=0) {
    const s=Math.sign(p[normal]), u=p[along]+inset
    const pos=(a,h,b)=>orchard?[a,h,b]:[b,h,a]
    return {from:pos(s*distance,tower?1.64:1.79,u),
      aim:pos(p[normal],y,u),tool:1}
  }
  const inner=face.slice(1,-1).sort((a,b)=>Math.abs(a[along]-mid)-Math.abs(b[along]-mid))
  // 两端共振落点以各端墙墩中心为基准向店内收，让邻楼外墙避开直接切削。
  // 每项为 [首端内收、准星高度、末端内收、准星高度]，米。
  const [a,h,b,k]=({
    1158170:[.92,2.2,1.74,1.6],122442:[1.12,1.8,1.56,1.4],127667:[1.04,1.2,.92,1],
    15298:[1.36,1.6,1.12,1.8],175067:[.96,1.4,1.12,1.4],28458:[1.12,1.1,.96,1.4],
    284703:[1.04,1.2,.6,1.4],299184:[1.04,1,.68,1.4],330336:[.72,1.6,1.04,1.4],
    382407:[1.08,1.2,1.6,1.4],455579:[1,1.4,.72,1.6],464366:[0,1.4,1.04,1.2],
    509883:[.92,1,.96,1.4],510185:[1,1.6,1.08,1.6],552817:[1.08,1.6,.68,1.6],
    719052:[.92,1.8,.96,1.8],731963:[1.04,1.2,1.04,1],788526:[1.6,1.4,.84,1.4],
    92850:[.88,1.6,1.08,1.4],93580:[1,1.8,.92,1.4],
  })[id.match(/^front\/b(\d+)-v1$/)[1]]
  const full=[shot(first,h,a),shot(last,k,-b)]
  for(const p of inner) {
    if(full.some(({aim})=>Math.abs(aim[orchard?2:0]-p[along])<1.1))continue
    full.push(shot(p,1.6))
  }
  if(id==='front/b15298-v1') {
    // 端柱外侧是另一立面的整扇玻璃。先用普通锤削薄端柱。
    const tap=shot(first,1.6,.04)
    tap.tool=0
    full.unshift(...Array(6).fill(tap))
  }
  // 只复用上轮实际命中过的临街瞄点，后续内柱按破口和当时的支承重新选取。
  const count=({1158170:7,122442:4,15298:8,382407:4,719052:3,731963:4,788526:4})[id.slice(7,-3)]??2
  full.length=Math.min(count,full.length)
  // 这些临街面仅凿底墩后，门楣仍能随首层余料托住上层；从街面再击门楣。
  if(['382407','510185','731963'].includes(id.slice(7,-3)))full.push(shot(inner[0],3.2))
  if(id==='front/b731963-v1')full.push(shot(first,3.1,1.5),shot(last,3.1,-1.5))
  return {local:[shot(inner[0],.92)],full}
}
