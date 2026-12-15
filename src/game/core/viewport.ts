export function viewport(width: number, height: number, pixelRatio: number) {
  const aspect = Math.max(1, width) / Math.max(1, height);
  return {
    aspect,
    fov: Math.min(88, 66 + Math.max(0, 1.2 - aspect) * 28),
    scale: Math.min(pixelRatio, 1.5, Math.sqrt(2_073_600 / Math.max(1, width * height))),
  };
}
