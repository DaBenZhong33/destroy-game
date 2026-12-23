import {measure,maskReport} from './masks.mjs'
import {write} from './io.mjs'

const rows=measure((r,{kept,stats},{width})=>{
  const runs=[]
  for(const i of kept.sort((a,b)=>a-b)) {
    const x=i%width,y=Math.floor(i/width),last=runs.at(-1)
    if(last && last[1]===y && last[0]+last[2]===x)last[2]++
    else runs.push([x,y,1])
  }
  return {stats,runs}
})
write('checks/nyc/masks.json',JSON.stringify(rows))
write('checks/nyc/segments.md',maskReport(rows.map(r=>r.stats)))
write('checks/nyc/segments.json','[\n'+rows.map(r=>JSON.stringify(r.stats)).join(',\n')+'\n]')
