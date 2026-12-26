import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';

// 直接读取提交中的单文件，不切换工作树，也不让当前构建覆盖对照组。
export async function fixedStreetPreview() {
  const file = 'checks/orchard20-2.html';
  const bytes = execFileSync('git', ['show', '8d0f4dd:纽约街角-预览.html'], { maxBuffer: 32 * 1024 * 1024 });
  await mkdir('checks', { recursive: true });
  await writeFile(file, bytes);
  return file;
}
