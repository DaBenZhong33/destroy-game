import type {ApartmentPart as Part} from '../world/apartment.ts';
import type {Point} from './damage.ts';

const axes = ['x','y','z'] as const;
const size = {x:'width',y:'height',z:'depth'} as const;

// 沿最长边从落点开裂，再从两侧分别切分；端部留最小宽度，细杆只横断。
export function fragments(part:Part, hit:Point, budget:number) {
  const glass=part.material==='glass';
  const minimum = glass ? .105 : .135;
  const limit = Math.min(budget, glass ? 9 : part.material==='wood' ? 4 : 2);
  const pieces = [part];
  while (pieces.length < limit) {
    let best = -1, score = 0;
    let axis:typeof axes[number] = 'x';
    for (const [i,b] of pieces.entries()) {
      const length = Math.max(b.width,b.height,b.depth);
      if (length < minimum*2) continue;
      const weight = length * Math.sqrt(b.width*b.height*b.depth);
      if (weight<=score) continue;
      best=i;
      score=weight;
      axis=axes.find(a=>b[size[a]]===length)!;
    }
    if (best<0) break;
    const b = pieces[best], dim = size[axis];
    const length = b[dim], start=b[axis]-length/2;
    const border = Math.max(minimum,length*.22);
    const at = pieces.length===1 ? hit[axis]-start :
      length*(.48+.15*Math.sin(31*b.x+17*b.y+13*b.z+hit[axis]));
    const span = Math.max(border,Math.min(length-border,at));
    pieces.splice(best,1,
      {...b,[axis]:start+span/2,[dim]:span},
      {...b,[axis]:start+(span+length)/2,[dim]:length-span});
  }
  return pieces;
}
