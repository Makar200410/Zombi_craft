// Ascending order. The adaptive renderer steps down one entry at a time.
export const QUALITY = {
  low:    { label: 'Низкое',  chunks: 4,  shadow: 0,    bloom: false },
  medium: { label: 'Среднее', chunks: 6,  shadow: 1024, bloom: false },
  high:   { label: 'Высокое', chunks: 8,  shadow: 2048, bloom: true },
  ultra:  { detailRadius: 80, label: 'Ультра',  chunks: 16, shadow: 4096, bloom: true },
  ultra_plus: { detailRadius: 128, label: 'Ультравысокое', chunks: 20, shadow: 4096, bloom: true },
};
export const isUltra = q => !!QUALITY[q]?.detailRadius;
export const QUALITY_LEVELS = Object.keys(QUALITY);
export const MIN_CHUNKS = 4;
export const MAX_CHUNKS = 24;

// Zero (or a missing setting from an earlier version) follows the preset.
export function viewChunks(quality, requested, touch) {
  if (Number.isInteger(requested) && requested > 0) {
    return Math.max(MIN_CHUNKS, Math.min(MAX_CHUNKS, requested));
  }
  return touch ? Math.min(10, QUALITY[quality].chunks) : QUALITY[quality].chunks;
}

// Scale only the 3D buffer. Apply dynamic resolution after the pixel budget
// so even screens above 4K respond immediately to a reduction.
export function pixelRatio(q, width, height, dpr, touch, scale = 1) {
  let ratio = Math.min(dpr, q === 'low' ? 1 : q === 'medium' ? (touch ? 1.25 : 1.5) : 2);
  if (isUltra(q)) {
    const plus = q === 'ultra_plus' && !touch;
    const pixels = touch ? 2600000 : plus ? 12000000 : 8400000;
    ratio = Math.min(plus ? Math.max(ratio, 1.25) : ratio, Math.sqrt(pixels / (width * height)));
  }
  return ratio * scale;
}

// One decision per multi-second window. Recover more slowly than we reduce
// resolution to avoid bouncing when the player looks into and out of a forest.
export function nextScale(scale, fps, cap, goodWindows) {
  const target = Math.min(cap || 60, 60);
  if (fps < target * .7) return Math.max(.65, scale - .1);
  if (fps >= target * .93 && goodWindows >= 2) return Math.min(1, scale + .05);
  return scale;
}
