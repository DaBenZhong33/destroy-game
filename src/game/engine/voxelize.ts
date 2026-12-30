import {assertPitch} from './pitch.ts';
import { Box3, Matrix4, Triangle, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three/webgpu';
import type { BakeOptions, MeshRule, Region, VoxelAsset, VoxelBox } from './types.ts';

type Size = VoxelAsset['size'];
const epsilon = 1e-5;
const maxTriangles = 250_000;
const tooComplex = () => new Error('模型过于复杂，请精简网格或降低体素分辨率。');

// 只用实际参与绘制的三角形计算边界；未引用的顶点、隐藏子树和不可见材质不影响比例。
function surfaces(root: Object3D, resolve: BakeOptions['resolve']) {
  const bounds = new Box3(), point = new Vector3();
  const batches: { vertices: Float64Array; id: number; mirrored: boolean }[] = [];
  const palette: MeshRule[] = [], rules = new Map<string, number>();
  const transform = new Matrix4();
  let triangles = 0, passes = 0;
  root.updateWorldMatrix(true, true);
  root.traverseVisible(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const { index, drawRange } = geometry;
    const positions = geometry.getAttribute('position');
    if (!positions) return;
    const total = index?.count ?? positions.count;
    const groups = Array.isArray(material) && geometry.groups.length ? geometry.groups :
      [{ start: 0, count: total, materialIndex: 0 }];
    const instances = mesh as InstancedMesh;
    const copies = instances.isInstancedMesh ? instances.count : 1;
    passes += copies * groups.length;
    if (passes > 50_000) throw tooComplex();
    for (const group of groups) {
      const mat = Array.isArray(material) ? material[group.materialIndex ?? 0] : material;
      if (!mat?.visible) continue;
      const start = Math.max(0, drawRange.start, group.start);
      const end = Math.min(total, drawRange.start + drawRange.count, group.start + group.count);
      const count = Math.floor((end - start) / 3);
      if (count <= 0) continue;
      triangles += count * copies;
      if (!Number.isSafeInteger(triangles) || triangles > maxTriangles) throw tooComplex();
      const rule = resolve(mesh, mat);
      const key = [rule.material, rule.color, !!rule.anchor, !!rule.protected].join('/');
      let id = rules.get(key);
      if (!id) {
        id = palette.push({ ...rule });
        rules.set(key, id);
      }
      for (let instance = 0; instance < copies; instance++) {
        if (instances.isInstancedMesh) {
          instances.getMatrixAt(instance, transform);
          transform.premultiply(mesh.matrixWorld);
        } else transform.copy(mesh.matrixWorld);
        const vertices = new Float64Array(count * 9);
        for (let j = 0; j < count * 3; j++) {
          const vertex = index ? index.getX(start + j) : start + j;
          mesh.getVertexPosition(vertex, point).applyMatrix4(transform);
          if (!Number.isFinite(point.x + point.y + point.z)) throw new Error('模型中存在无效的顶点或索引。');
          bounds.expandByPoint(point);
          point.toArray(vertices, j * 3);
        }
        batches.push({ vertices, id, mirrored: transform.determinant() < 0 });
      }
    }
  });
  return { bounds, batches, palette };
}

function rasterize({ bounds, batches }: ReturnType<typeof surfaces>, length: number, pitch: number) {
  const extent = bounds.getSize(new Vector3());
  const longest = Math.max(extent.x, extent.y, extent.z);
  if (!(longest > 0)) throw new Error('模型中没有可用的三角面。');
  const scale = Math.round(length / pitch) / longest;
  if (!Number.isFinite(scale)) throw new Error('模型尺寸无效。');
  const size = extent.toArray().map(n => Math.max(1, Math.ceil(n * scale - epsilon))) as Size;
  const stride = [1, size[0], size[0] * size[1]];
  const cells = new Int32Array(stride[2] * size[2]);
  const tri = new Triangle(), normal = new Vector3(), cell = new Box3();
  const lo = [0, 0, 0], hi = [0, 0, 0], pos = [0, 0, 0];
  let budget = 3_000_000;
  for (const { vertices, id, mirrored } of batches) {
    for (let offset = 0; offset < vertices.length; offset += 9) {
      tri.a.fromArray(vertices, offset).sub(bounds.min).multiplyScalar(scale);
      tri.b.fromArray(vertices, offset + 3).sub(bounds.min).multiplyScalar(scale);
      tri.c.fromArray(vertices, offset + 6).sub(bounds.min).multiplyScalar(scale);
      tri.getNormal(normal);
      if (!normal.lengthSq()) continue;
      if (mirrored) normal.negate();
      let k = 0;
      for (let axis = 0; axis < 3; axis++) {
        const a = tri.a.getComponent(axis), b = tri.b.getComponent(axis), c = tri.c.getComponent(axis);
        const n = normal.getComponent(axis);
        if (Math.abs(n) > Math.abs(normal.getComponent(k))) k = axis;
        lo[axis] = Math.floor(Math.min(a,b,c) + epsilon);
        hi[axis] = Math.ceil(Math.max(a,b,c) - epsilon) - 1;
        // 面恰在格线上时只标记朝向网格内部的一侧，不能把相邻的通孔填小一圈。
        if (lo[axis] > hi[axis]) {
          const inside = lo[axis] - Number(n > 0);
          lo[axis] = hi[axis] = Math.max(0, Math.min(size[axis] - 1, inside));
        }
      }
      // 沿法线最大分量投影，斜三角形每列至多检查四格，避免扫描整个三维包围盒。
      const u = (k + 1) % 3, v = (k + 2) % 3;
      const nu = normal.getComponent(u), nv = normal.getComponent(v), nk = normal.getComponent(k);
      const half = .5 * (Math.abs(nu) + Math.abs(nv)) / Math.abs(nk) + epsilon;
      const plane = normal.dot(tri.a);
      budget -= (hi[u] - lo[u] + 1) * (hi[v] - lo[v] + 1);
      if (budget < 0) throw tooComplex();
      for (let j = lo[v]; j <= hi[v]; j++) for (let i = lo[u]; i <= hi[u]; i++) {
        const center = (plane - nu * (i + .5) - nv * (j + .5)) / nk;
        const lower = Math.max(lo[k], Math.floor(center - half));
        const upper = Math.min(hi[k], Math.floor(center + half));
        pos[u] = i;
        pos[v] = j;
        for (let depth = lower; depth <= upper; depth++) {
          pos[k] = depth;
          cell.min.fromArray(pos).addScalar(-epsilon);
          cell.max.fromArray(pos).addScalar(1 + epsilon);
          if (cell.intersectsTriangle(tri)) cells[i * stride[u] + j * stride[v] + depth * stride[k]] = id;
        }
      }
    }
  }
  return { cells, size };
}

// 从六个边界淹没外部空气，再从所有表面向封闭空腔传播最近的材质和规则。
function fill(cells: Int32Array, [w,h,d]: Size) {
  const queue = new Int32Array(cells.length), plane = w * h;
  let end = 0;
  function visit(i: number, value: number) {
    if (cells[i] !== 0) return;
    cells[i] = value;
    queue[end++] = i;
  }
  function flood() {
    for (let head = 0; head < end; head++) {
      const i = queue[head], value = cells[i], x = i % w, row = i % plane;
      if (x > 0) visit(i-1, value);
      if (x < w-1) visit(i+1, value);
      if (row >= w) visit(i-w, value);
      if (row < plane-w) visit(i+w, value);
      if (i >= plane) visit(i-plane, value);
      if (i < cells.length-plane) visit(i+plane, value);
    }
  }
  for (let z=0; z<d; z++) for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    if (!x || x===w-1 || !y || y===h-1 || !z || z===d-1) visit(x + w*y + plane*z, -1);
  }
  flood();
  end = 0;
  for (let i=0; i<cells.length; i++) if (cells[i] > 0) queue[end++] = i;
  flood();
}

// 区域是模型局部的半开格坐标，只覆盖已有材料；空洞不会被保护区填平。
function overrideRegions(cells:Int32Array,size:Size,palette:MeshRule[],regions:Region[]) {
  if (regions.length>64) throw new Error('每个模型最多设置 64 个区域');
  const [width,height] = size;
  for (const {min,max,set} of regions) {
    for (let i=0;i<3;i++) if (!Number.isInteger(min[i]) || !Number.isInteger(max[i]) ||
      min[i]<0 || max[i]>size[i] || max[i]<=min[i]) throw new Error('区域超出体素网格');
    const remap = new Map<number,number>();
    for (let z=min[2];z<max[2];z++) for (let y=min[1];y<max[1];y++) {
      let i = (z*height+y)*width + min[0];
      for (let x=min[0];x<max[0];x++,i++) {
        const id = cells[i];
        if (id<=0) continue;
        if (!remap.has(id)) remap.set(id,palette.push({...palette[id-1],...set}));
        cells[i] = remap.get(id)!;
      }
    }
  }
}

// 原地消耗色号网格，0 为空格，正数从 1 开始索引调色板。
export function mergeCells(cells: Int32Array, [width,height,depth]: Size, palette: MeshRule[], foundation: boolean) {
  const result: VoxelBox[] = [], plane = width * height;
  for (let z=0; z<depth; z++) for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const start = x + y*width + z*plane, id = cells[start];
    if (id <= 0) continue;
    const bottom = foundation && y === 0;
    let w = 1, h = 1, d = 1;
    while (x+w < width && cells[start+w] === id) w++;
    rows: while (!bottom && y+h < height) {
      for (let i=0; i<w; i++) if (cells[start+h*width+i] !== id) break rows;
      h++;
    }
    slabs: while (z+d < depth) {
      for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
        if (cells[start+d*plane+j*width+i] !== id) break slabs;
      }
      d++;
    }
    for (let k=0; k<d; k++) for (let j=0; j<h; j++) {
      const first = start + k*plane + j*width;
      cells.fill(0, first, first+w);
    }
    const box: VoxelBox = { x, y, z, w, h, d, ...palette[id-1] };
    if (bottom) box.anchor = true;
    result.push(box);
    if (result.length > 4500) throw new Error('体素合并后超过 4500 个盒子，请增大格子尺寸或简化模型。');
  }
  if (!result.length) throw new Error('模型中没有可用的三角面。');
  return result;
}

export function voxelize(root: Object3D, options: BakeOptions): VoxelAsset {
  const { name, length, pitch, solid, foundation, resolve } = options;
  assertPitch(pitch);
  if (!(length >= 1 && length <= 6)) throw new Error('模型尺寸或体素精度超出范围。');
  const source = surfaces(root, resolve);
  const { cells, size } = rasterize(source, length, pitch);
  if (solid) fill(cells, size);
  if (options.regions) overrideRegions(cells,size,source.palette,options.regions);
  return { name, pitch, size, boxes: mergeCells(cells, size, source.palette, foundation) };
}
