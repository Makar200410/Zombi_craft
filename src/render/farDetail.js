// Each ring samples the same terrain at a different scale.
export const HORIZON_LEVELS = {
  // The far grid still covers 6144 blocks when snapped and off-centre.
  // The second ring also covers the distant peaks reflected by alpine lakes.
  ultra: [
    { step: 2, n: 200, drop: 0.7 }, { step: 8, n: 208, drop: 1.6 },
    { step: 28, n: 144, drop: 3 }, { step: 96, n: 176, drop: 5 },
  ],
  ultraHigh: [
    { step: 2, n: 224, drop: 0.7 }, { step: 7, n: 238, drop: 1.4 },
    { step: 24, n: 184, drop: 3 }, { step: 96, n: 224, drop: 5 },
  ],
  high: [{ step: 4, n: 192, drop: 0.7 }, { step: 16, n: 192, drop: 3 }],
  medium: [{ step: 6, n: 128, drop: 0.8 }, { step: 24, n: 128, drop: 3.5 }],
};
export const HAZE = { ultraHigh: 8192, ultra: 6144, high: 1500, medium: 1100 };       // how far the haze lets you see when the horizon is drawn

export const colorByte = value => Math.max(0, Math.min(255, Math.round(value)));

// Water samples the existing second ring, including the terrain hidden
// beneath the playable chunks. Pack elevation, X/Z normal and canopy tint
// in one filterable texel. Sea samples (height 0.9) must never count as land.
export function packReflectionGrid(data, { pos, nor, col }, sea, drop) {
  for (let i = 0, k = 0; i < pos.length; i += 3, k += 4) {
    const h = pos[i + 1] + drop - sea;
    data[k] = h < 1.5 ? 0 : colorByte(h);
    data[k + 1] = colorByte(127.5 * (1 + nor[i]));
    data[k + 2] = colorByte(127.5 * (1 + nor[i + 2]));
    data[k + 3] = colorByte((col[i + 1] - col[i]) * 8);
  }
}
