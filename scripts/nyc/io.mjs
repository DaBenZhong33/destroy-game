import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const file = path => fileURLToPath(new URL('../../'+path, import.meta.url))
export const read = path => readFileSync(file(path),'utf8')
export const json = path => JSON.parse(read(path))
export function write(path, text) {
  mkdirSync(dirname(file(path)), {recursive:true})
  writeFileSync(file(path), text.trimEnd()+'\n', 'utf8')
}

// 只请求小样本，输出留在 checks 供比对，不写回已锁定的快照。
export async function fetchTable(id, fields, where, order) {
  const params = new URLSearchParams({$select:fields,$where:where,$order:order,$limit:'100'})
  const url = 'https://data.cityofnewyork.us/resource/'+id+'.json?'+params
  const response = await fetch(url,{signal:AbortSignal.timeout(30000)})
  if (!response.ok) throw Error(id+' 请求失败 '+response.status)
  const rows = await response.json()
  if (!Array.isArray(rows) || rows.length >= 100) throw Error(id+' 请核查查询范围')
  const header = {id,url,retrieved:new Date().toISOString(),modified:response.headers.get('last-modified')}
  return JSON.stringify(header).slice(0,-1)+',"rows":[\n'+rows.map(row=>JSON.stringify(row)).join(',\n')+'\n]}\n'
}
