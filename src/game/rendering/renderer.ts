import { WebGPURenderer } from 'three/webgpu';

interface ActualBackend {
  isWebGPUBackend?: boolean;
  isWebGLBackend?: boolean;
  device?: GPUDevice;
  gl?: WebGL2RenderingContext;
}

export async function initialize(canvas: HTMLCanvasElement, forceWebGL: boolean, antialias: boolean) {
  const renderer = new WebGPURenderer({ canvas, antialias, forceWebGL, powerPreference: 'high-performance' });
  await renderer.init();
  // r180 的公共类型只声明了抽象后端，必须在异步回退完成后再检查具体设备。
  const backend: ActualBackend = renderer.backend as ActualBackend;
  const gl = backend.gl;
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const info = backend.device?.adapterInfo;
  if (backend.isWebGPUBackend && info) {
    canvas.dataset.adapter = [info.vendor, info.architecture, info.description].filter(Boolean).join(' ');
    canvas.dataset.fallback = String(info.isFallbackAdapter);
  } else if (gl && ext) {
    canvas.dataset.adapter = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  }
  if (!backend.isWebGPUBackend && !backend.isWebGLBackend) throw new Error('渲染后端不可用');
  canvas.dataset.backend = backend.isWebGPUBackend ? 'webgpu' : 'webgl2';
  return renderer;
}
