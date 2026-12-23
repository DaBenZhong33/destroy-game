import assert from 'node:assert/strict'
import {json,write} from './io.mjs'
import {measure} from './masks.mjs'
import {colorSample,colorReport} from './colors.mjs'

const frozen=json('data/nyc/segments.json')
const results=measure((region,mask,img)=>({stats:mask.stats,sample:colorSample(region,mask,img)}))
assert.deepEqual(results.map(r=>r.stats),frozen)
const colors=results.map(r=>r.sample)
write('checks/nyc/colors.json','[\n'+colors.map(s=>JSON.stringify(s)).join(',\n')+'\n]')
write('checks/nyc/colors.md',colorReport(colors))
