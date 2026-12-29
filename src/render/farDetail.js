// Each ring uses the same seeded terrain, with a coarser grid farther from the camera.
export const HORIZON_LEVELS = {
  ultra: [{ step: 4, n: 224, drop: .7, trees: 4 }, { step: 18, n: 256, drop: 3, trees: 3 }, { step: 64, n: 256, drop: 12 }],
  ultraHigh: [{ step: 4, n: 256, drop: .6, trees: 3 }, { step: 16, n: 288, drop: 2.5, trees: 2 }, { step: 80, n: 256, drop: 12 }],
  high: [{ step: 4, n: 192, drop: .7 }, { step: 16, n: 192, drop: 3 }],
  medium: [{ step: 6, n: 128, drop: .8 }, { step: 24, n: 128, drop: 3.5 }],
};
export const HAZE = { ultra: 6144, ultraHigh: 7680, high: 1500, medium: 1100 };
export const colorByte = value => Math.max(0, Math.min(255, Math.round(value)));
