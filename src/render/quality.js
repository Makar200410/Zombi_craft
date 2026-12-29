// Ascending order. The adaptive renderer steps down one entry at a time.
export const QUALITY = {
  low:    { label: 'Низкое',  chunks: 4,  shadow: 0,    bloom: false },
  medium: { label: 'Среднее', chunks: 6,  shadow: 1024, bloom: false },
  high:   { label: 'Высокое', chunks: 8,  shadow: 2048, bloom: true },
  ultra:  { detailRadius: 80, bevelRadius: 48, label: 'Ультра', chunks: 16, shadow: 4096, bloom: true },
  ultraHigh: { detailRadius: 128, bevelRadius: 72, label: 'Ультравысокое', chunks: 20, shadow: 4096, bloom: true },
};
export const QUALITY_LEVELS = Object.keys(QUALITY);
export const MIN_CHUNKS = 4;
export const MAX_CHUNKS = 20;
export const isUltra = quality => quality === 'ultra' || quality === 'ultraHigh';

// Zero (or a missing setting from an earlier version) follows the preset.
export function viewChunks(quality, requested, touch) {
  if (Number.isInteger(requested) && requested > 0) {
    return Math.max(MIN_CHUNKS, Math.min(MAX_CHUNKS, requested));
  }
  const chunks = (QUALITY[quality] || QUALITY.high).chunks;
  return touch ? Math.min(10, chunks) : chunks;
}

// Limit pixel count before applying dynamic resolution, on phones as well as large desktop displays.
export function pixelRatioFor(quality, dpr, width, height, touch, scale = 1) {
  const native = Math.max(0.5, Number(dpr) || 1);
  const max = quality === 'low' ? 1 : quality === 'medium' ? (touch ? 1.25 : 1.5) : 2;
  const superSample = quality === 'ultraHigh' && !touch ? 1.4 : 1;
  const budget = touch ? 2_600_000 : quality === 'ultraHigh' ? 11_000_000 : 8_400_000;
  const cap = Math.sqrt(budget / Math.max(1, width * height));
  return Math.min(native * superSample, max, cap) * Math.max(0.55, Math.min(1, scale));
}
export function nextRenderScale(scale, fps, cap = 60, goodWindows = 2) {
  const goal = Math.min(60, cap || 60);
  if (fps < goal * 0.76) return Math.max(0.55, Math.round((scale - 0.1) * 100) / 100);
  if (fps >= goal * 0.96 && goodWindows >= 2) return Math.min(1, Math.round((scale + 0.05) * 100) / 100);
  return scale;
}
