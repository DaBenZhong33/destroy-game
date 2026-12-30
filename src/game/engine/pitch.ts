// D-12：材料、形状和导入配置均不得改变基础格距。
export const pitch = .1;
export function assertPitch(value: number) {
  if (value !== pitch) throw new RangeError('体素精度固定为 10 厘米，请用原模型重新生成。');
}
