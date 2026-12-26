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
  return {local:[shot(inner[0],.92)],full}
}

// 从路口沿车道中线走到机位。遇到停车或灯杆时提前/延后转上人行道。
// 每 5 厘米实际调用一次玩家移动，返回可重放的拐点，不改动游戏中的玩家。
export function verifyApproach(walk,[x,h,z]) {
  const orchard=Math.abs(x)<Math.abs(z)
  const [along,normal]=orchard?[z,x]:[x,z]
  const pos=(u,v)=>orchard?[v,u]:[u,v]
  if(!walk.safe({x,y:h-1.64,z}))return null
  for(const offset of [0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6]) {
    const turn=along+offset
    const path=[[0,0],pos(turn,0),pos(turn,normal),[x,z]]
    const player={x:0,y:0,z:0,yaw:0,pitch:0,grounded:true,vy:0}
    if(!walk.safe(player))return null
    const clear=path.every(([tx,tz])=>{
      const dx=tx-player.x,dz=tz-player.z
      const len=Math.hypot(dx,dz),n=Math.ceil(len/.05)
      for(let i=0;i<n;i++)walk(player,dx/len,-dz/len,len/n,false,1/60)
      return Math.hypot(tx-player.x,tz-player.z)<1e-5 && walk.safe(player)
    })
    if(clear && Math.abs(player.y+1.64-h)<.01)return path
  }
  return null
}
