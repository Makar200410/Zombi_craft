// Ascending order. The adaptive renderer steps down one entry at a time.
export const QUALITY = {
  low:    { label: 'Низкое',  chunks: 4,  shadow: 0,    bloom: false },
  medium: { label: 'Среднее', chunks: 6,  shadow: 1024, bloom: false },
  high:   { label: 'Высокое', chunks: 8,  shadow: 2048, bloom: true },
  ultra:  { label: 'Ультра',  chunks: 16, shadow: 3072, bloom: true },
};
export const QUALITY_LEVELS = Object.keys(QUALITY);
export const MIN_CHUNKS = 4;
export const MAX_CHUNKS = 16;

// Zero (or a missing setting from an earlier version) follows the preset.
export function viewChunks(quality, requested, touch) {
  if (Number.isInteger(requested) && requested > 0) {
    return Math.max(MIN_CHUNKS, Math.min(MAX_CHUNKS, requested));
  }
  return touch ? Math.min(10, QUALITY[quality].chunks) : QUALITY[quality].chunks;
}
