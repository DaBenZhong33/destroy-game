import ts from 'typescript'
import {readFile} from 'node:fs/promises'
import {basename} from 'node:path'

// 仅测量构建插桩。嵌套调用的耗时归最内层，避免把分组和重建重复计入损伤。
const scopes={
  'sign.ts':{stepRigidScene:'solve',replace:'rebuild'},
  'rubble.ts':{spawn:'rebuild',remove:'rebuild',split:'damage',chip:'damage',cleave:'group'},
  'connectivity.ts':{connected:'group',cutGroups:'group'},
  'materialRules.ts':{materialImpact:'damage',fractureByMaterial:'damage'},
}
export default {name:'p1',setup(build){
  build.onLoad({filter:/[\\/](sign|rubble|connectivity|materialRules|main)\.ts$/},async ({path})=>{
    let contents=await readFile(path,'utf8')
    const labels=scopes[basename(path)]
    if(labels){
      const edits=[]
      const visit=node=>{
        if(ts.isFunctionDeclaration(node) && node.body){
          const label=labels[node.name?.text]
          if(label){
            edits.push([node.body.getStart()+1,`globalThis.p1.enter('${label}');try{`],
              [node.body.end-1,'}finally{globalThis.p1.leave()}'])
          }
        }
        ts.forEachChild(node,visit)
      }
      visit(ts.createSourceFile(path,contents,ts.ScriptTarget.Latest,true))
      for(const [i,s] of edits.sort((a,b)=>b[0]-a[0])) contents=contents.slice(0,i)+s+contents.slice(i)
    }else if(contents.includes('materialStrike:')){
      contents=contents.replace('materialStrike: (id:string)',`
        release(id:string,x:number,y:number,z:number,speed:number){
          const part=view.parts.get(id)!
          grip.remove(id)
          world.missing.add(id)
          world.supports.retained.set(id,[])
          world.remnants.set(id,[])
          world.refreshSurfaces([id])
          const d=rubble.spawn([part],0,new Vector3(0,-speed,0),new Vector3())
          d.body.setTranslation({x,y,z},true)
        },
        materialStrike: (id:string,keep=false)`)
        .replace('.normalize(),false,true,hit);','.normalize(),keep,!keep,hit);')
        .replace(/rebuild\(\);\s*walk.rubble\(world.debris\);\s*view.sync\(\);\s*return \{id,hit:true/,
          'if(!keep){rebuild();walk.rubble(world.debris);view.sync()} return {id,hit:true')
    }
    return {contents,loader:'ts'}
  })
}}
