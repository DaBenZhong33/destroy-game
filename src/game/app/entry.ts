// 双击离线 HTML 时两个线程复用同一份内联包，无需网络、跨域隔离或独立脚本文件。
if (typeof document==='undefined') {
  void import('./physicsWorker');
} else {
  const source=document.currentScript!.textContent!;
  void import('./main').then(({start})=>start(source));
}
