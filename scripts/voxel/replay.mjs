import {defaults} from './energy.mjs'

export const preset={...defaults,kind:'building',mutual:true}
export function matchesPreset(options){
  return Object.entries(preset).every(([key,value])=>options[key]===value)
}

// 轨迹只存原始体素的索引，避免每次分裂都复制材质和坐标。
export function packReplay(cells,result){
  const ids=new Map()
  const packed=cells.map((c,i)=>{
    ids.set(c,i)
    return [c.x,c.y,c.z,c.color,c.material,c.role]
  })
  const tracks=result.tracks.map(track=>({
    ...track,cells:track.cells===cells?null:track.cells.map(c=>ids.get(c))
  }))
  return {packed,replay:{...result,tracks}}
}

export async function readReplay(data){
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))
  const raw=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {packed,replay}=await new Response(raw).json()
  const cells=packed.map(([x,y,z,color,material,role])=>({x,y,z,color,material,role}))
  for(const track of replay.tracks)track.cells=track.cells?track.cells.map(i=>cells[i]):cells
  return {cells,replay}
}
