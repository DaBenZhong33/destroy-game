import {Scene, Texture} from 'three/webgpu'
import {city as source} from '../nyc/sites.mjs'
import {Blocks} from '../../src/game/assets/facadeGeometry.ts'
import {sampleDistrict} from '../../src/game/city/sample.ts'
import {sampleFacade} from '../../src/game/city/sampleFacade.ts'
import {structureRecord} from '../../src/game/city/structureRecord.ts'
import {assemblies} from '../../src/game/destruction/assemblies.ts'
import {frontage} from '../../src/game/world/frontage.ts'

// 与 V2.11 验算使用同一投影；压缩的 structure.json 清单没有实体坐标。
export function samples() {
  const {city,plans}=sampleDistrict(source)
  const buildings=city.buildings.filter(b=>plans.has(b.id))
  const layer=frontage(), fixed=new Blocks()
  for(const b of buildings) sampleFacade(fixed,layer,b,plans.get(b.id))
  const groups=assemblies(layer.finish(new Scene(),new Texture(),new Texture()).fronts)
  return buildings.map(b=>{
    const plan=plans.get(b.id)
    return {...structureRecord(b,plan,groups.get('front/'+b.id)),
      shopEvidence:plan.record.faces.map(({id,shops})=>({face:id,...shops}))}
  }).sort((a,b)=>a.id.localeCompare(b.id,'en'))
}
