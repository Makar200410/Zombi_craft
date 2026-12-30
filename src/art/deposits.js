// Biome minerals share a periodic grain field. Separate relief and gloss keep a
// polished vein smooth even where its colours change sharply across the stone.
import { makeRng, tileNoise2, tileVoronoi } from './pixel.js';
import { FACE as N } from './surface.js';
import { BIOME_BLOCKS, BLOCKS } from '../core/blocks.js';

const tau = 2 * Math.PI;
const clamp = n => Math.min(1, Math.max(0, n));
const wrap = n => (n + N) % N;
const cache = new Map();
export const depositNames = new Set(BIOME_BLOCKS.map(id => BLOCKS[id].name));

export function depositSurface(name) {
  if (!depositNames.has(name)) return null;
  if (cache.has(name)) return cache.get(name);
  const rand = makeRng('outcrop/' + name);
  const noise = (x, y = x) => tileNoise2(rand, N, N, x, y);
  const broad = noise(5, 4), clumps = noise(14, 17), grain = noise(58, 59);
  const strata = noise(6, 32), grainWood = noise(31, 5);
  const cells = tileVoronoi(rand, N, name === 'frost_quartz' ? 6 : 4, 0.94);
  const color = new Uint8ClampedArray(N * N * 4);
  const heights = new Float32Array(N * N), gloss = new Uint8Array(N * N);

  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = x + y * N;
    const a = broad(x, y) - 0.5, b = clumps(x, y) - 0.5;
    const f = grain(x, y) - 0.5, grit = rand() + rand() - 1;
    const warp = 12 * a + 3 * b + f;
    const layer = strata(x, y + warp) - 0.5;
    const texture = a * 36 + b * 33 + f * 20 + grit * 14;
    let h = a * .28 + b * .12 + f * .054 + grit * .019, g = .09;
    let r, green, blue;

    switch (name) {
      case 'meadow_chalk': {
        const chip = Math.abs(layer + .34 * b + .1 * a);
        const seam = clamp((.046 - chip) * 23) * clamp(.65 - a * 2);
        const l = texture * .74 + layer * 27 - seam * 60 - (grit < -.81 ? 46 : 0);
        r = 221 + l; green = 206 + l; blue = 159 + l - a * 32;
        h += layer * .13 - seam * .09; g = .035;
        break;
      }
      case 'moss_agate': {
        const field = Math.abs(a + b * .38 + f * .12);
        const vein = clamp((.145 - field) * 14);
        const rim = clamp(1 - Math.abs(field - .173) * 45);
        const l = texture * .52 + 14 * Math.cos(85 * field) + 49 * rim;
        r = 125 + l - vein * 91; green = 157 + l - vein * 46; blue = 114 + l - vein * 53;
        h = h * .35 + .029 * rim - .022 * vein; g = .42 + vein * .35;
        break;
      }
      case 'blue_granite': {
        const mica = f + grit * .25 + b * .27;
        const dark = clamp((-mica - .21) * 9), light = clamp((mica - .24) * 9);
        const l = texture + light * 65 - dark * 45 + 25 * layer;
        r = 84 + l; green = 111 + l; blue = 141 + l - light * 19;
        h += (light - dark) * .043; g = .16 + light * .58;
        break;
      }
      case 'shell_limestone': {
        // Spiralled shell cross-sections and radial ribs in worn limestone.
        const c = cells(x + b * 1.8, y + f);
        const u = wrap(x - c.p.x + N / 2) - N / 2, v = wrap(y - c.p.y + N / 2) - N / 2;
        const angle = Math.atan2(v, u) + c.p.v * 13;
        const radius = c.d1 * (1 + .23 * Math.cos(2 * angle)) / (4 + c.p.v * 8);
        const shell = clamp((1 - radius) * 8) * clamp((c.d2 - c.d1) / 2);
        const spiral = c.id % 2 ? Math.cos(radius * 13 + angle) : Math.sin(10 * angle) * radius;
        const ribs = Math.sin(17 * angle) * radius;
        const l = texture + 23 * layer + shell * (21 + 43 * spiral + 16 * ribs) - 16 * 4 * shell * (1 - shell);
        r = 177 + l; green = 156 + l; blue = 126 + l + shell * 13;
        h += shell * (.067 + .065 * spiral + .03 * ribs); g = .08 + .27 * shell;
        break;
      }
      case 'ember_basalt': {
        const c = cells(x + warp * .38, y + (b * 5 + f * 1.4));
        const edge = c.d2 - c.d1;
        const heat = clamp(1 - edge / (3.6 + 5 * a) + f * .22);
        const l = texture * .67 + 15 * c.p.v - 14 * clamp(1 - edge / 7);
        r = 46 + l + 216 * heat; green = 39 + l + 80 * heat ** 2; blue = 43 + l + 14 * heat;
        h += .09 * c.p.v - .17 * heat; g = .24 - .2 * heat;
        break;
      }
      case 'honey_amber': {
        const bark = grainWood(x + warp * .45, y) - .5;
        const pool = clamp((a + b * .25 + bark * .18 - .15) * 10);
        const rim = 4 * pool * (1 - pool);
        const scar = clamp((-layer - .25) * 8), glint = clamp((f - .21) * 5) * pool;
        const l = texture * .75 + 83 * bark + 32 * layer - 32 * scar * (1 - pool) - 29 * rim + 49 * glint;
        r = 120 + l + 135 * pool; green = 88 + l + 54 * pool; blue = 62 + l - 51 * pool;
        h = (h + .29 * bark) * (1 - .84 * pool) + .08 * pool + .035 * rim;
        g = .06 + .8 * pool;
        break;
      }
      case 'banded_sandstone': {
        const wave = tau * (y * 5 + x + 3 * warp) / N;
        const stripe = Math.sin(wave) + .56 * Math.cos(3 * wave);
        const l = texture * .77 + 22 * stripe + 31 * layer;
        r = 203 + l; green = 134 + l + 8 * stripe; blue = 73 + l + 14 * stripe;
        h += .08 * stripe + .12 * layer; g = .065;
        break;
      }
      case 'red_laterite': {
        const pores = clamp((-b - .14 - f * .5 - grit * .1) * 8);
        const oxide = clamp((a + f * .57) * 2);
        const l = texture + 16 * layer - 49 * pores;
        r = 157 + l + 18 * oxide; green = 80 + l - 17 * oxide; blue = 47 + l - 13 * oxide;
        h -= pores * .14; g = .12 + clamp(4 * f - 1) * .33;
        break;
      }
      case 'peat': {
        const fibre = strata(x, 2 * y + warp + x) - .5;
        const root = clamp((fibre + layer * .46 - .27) * 9);
        const wet = clamp((-a - b * .48 - .1) * 5);
        const l = texture * .65 + 27 * layer + 43 * root - wet * 11;
        r = 76 + l; green = 57 + l; blue = 40 + l * .78;
        h = (h + .11 * fibre + .06 * root) * (1 - .75 * wet);
        g = .035 + .54 * wet;
        break;
      }
      case 'frost_quartz': {
        const c = cells(wrap(2 * x + warp * .3 + y), y + b);
        const rim = clamp(1 - (c.d2 - c.d1) / 2.7);
        const l = texture * .45 + (c.p.v - .5) * 74 + rim * 43 + (grit > .88 ? 80 : 0);
        r = 151 + l; green = 207 + l; blue = 231 + l;
        h = .17 * h + c.p.v * .15 + c.d1 * .005 - rim * .08;
        g = .49 + c.p.v * .34;
        break;
      }
      default: throw new Error('Unknown deposit ' + name);
    }
    color[i * 4] = r; color[i * 4 + 1] = green; color[i * 4 + 2] = blue; color[i * 4 + 3] = 255;
    heights[i] = h; gloss[i] = g * 255;
  }
  // Shallow baked relief keeps the same texture readable on low settings.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = heights[y * N + wrap(x + 1)] - heights[y * N + wrap(x - 1)];
    const dy = heights[wrap(y + 1) * N + x] - heights[wrap(y - 1) * N + x];
    const shade = (dx * .6 + dy) * 86;
    for (let j = 0; j < 3; j++) color[i * 4 + j] += shade;
  }
  const result = { color, heights, gloss };
  cache.set(name, result);
  return result;
}
