export const round = value => Math.round(value * 1000) / 1000

export function heightMeters(feet) {
  if (typeof feet !== 'number' && typeof feet !== 'string') return null
  const h=round(Number(feet)*0.3048)
  return Number.isFinite(h) && h>0 ? h : null
}

export function streetFrame({origin,east}) {
  // 用 WGS84 椭球在街口的曲率半径换算局部距离，再旋转到 Rivington 街轴。
  const radian = Math.PI / 180
  const lat0 = origin[1] * radian
  const e2 = 6.69437999014e-3
  const w = 1 - e2 * Math.sin(lat0) ** 2
  const lonScale = radian * 6378137 * Math.cos(lat0) / Math.sqrt(w)
  const latScale = radian * 6378137 * (1 - e2) / w ** 1.5
  const angle = Math.atan2((origin[1] - east[1]) * latScale, (east[0] - origin[0]) * lonScale)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  function project([lon, lat]) {
    const x = (lon - origin[0]) * lonScale
    const z = (origin[1] - lat) * latScale
    return [x * c + z * s, z * c - x * s]
  }
  function unproject([x,z]) {
    return [origin[0]+(x*c-z*s)/lonScale,origin[1]-(x*s+z*c)/latScale]
  }
  function bearing(dx,dz) {
    return (Math.atan2(dx*c-dz*s,-dx*s-dz*c)/radian+360)%360
  }
  return {project,unproject,bearing,rotationDegrees:round(angle / radian)}
}
