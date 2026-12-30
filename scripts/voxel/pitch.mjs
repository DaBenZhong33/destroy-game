// D-12：所有材料、试件和碎块共用同一个米制格距。
export const pitch=.1

export function assertPitch(p){
  if(p!==pitch)throw new RangeError('基础体素边长固定为 10 厘米')
}
