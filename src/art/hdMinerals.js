// Natural surfaces for the high-resolution atlas. All distances here are in a
// periodic 128-unit square, independent of the requested texture resolution.
import { makeRng, tileNoise2, tileVoronoi } from './pixel.js';

const rock = {
  stone: [109, 108, 107], dark_stone: [57, 55, 65], bedrock: [68, 66, 72],
  cobblestone: [115, 112, 110], mossy_cobble: [115, 112, 110],
  amethyst: [109, 77, 163], obsidian: [32, 24, 48], packed_ice: [151, 191, 224], magma: [50, 40, 44],
};
const earth = {
  dirt: [117, 80, 52], mud: [73, 58, 39], gravel: [83, 79, 75],
  path_top: [162, 131, 85], farmland: [77, 49, 30],
  sand: [222, 200, 151], red_sand: [205, 138, 87], ash: [75, 69, 69], snow: [231, 239, 248],
};
const ore = {
  coal_ore: [32, 34, 42], iron_ore: [191, 114, 67], gold_ore: [245, 176, 37],
  crystal_ore: [91, 197, 255],
};

const saturate = x => Math.min(1, Math.max(0, x));
const tau = Math.PI * 2;
function tint(d, i, r, g, b, amount) {
  d[i] += (r - d[i]) * amount;
  d[i + 1] += (g - d[i + 1]) * amount;
  d[i + 2] += (b - d[i + 2]) * amount;
}

// A small amount of relief in the colour itself keeps distant details legible
// when the corresponding normal map has mipmapped down to a flat surface.
function relief(d, size, heights, strength) {
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = x + y * size;
    const dx = heights[x === size - 1 ? i - size + 1 : i + 1] - heights[x ? i - 1 : i + size - 1];
    const dy = heights[y === size - 1 ? x : i + size] - heights[y ? i - size : i + size * (size - 1)];
    const slope = Math.max(-38, Math.min(38, (dx * 0.6 + dy) * strength * size / 128));
    d[i * 4] += slope;
    d[i * 4 + 1] += slope;
    d[i * 4 + 2] += slope;
  }
}

function stone(name, size, d) {
  const cobble = name === 'cobblestone' || name === 'mossy_cobble';
  const ice = name === 'packed_ice', glass = name === 'obsidian' || name === 'amethyst', lava = name === 'magma';
  const layered = name === 'dark_stone' || name === 'stone';
  const rand = makeRng(cobble ? 'cobble' : name);
  const [red, green, blue] = rock[name];
  const height = new Float32Array(size * size);
  const grain = tileNoise2(rand, 128, 128, 47, 62), aggregate = tileNoise2(rand, 128, 128, 16, 21);
  const strata = tileNoise2(rand, 128, 128, 5, layered ? 24 : 9);
  const warp = tileNoise2(rand, 128, 128, 5, 4), mottling = tileNoise2(rand, 128, 128, 7, 6);
  const cells = tileVoronoi(rand, 128, cobble || lava ? 5 : 4, 0.93);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = 128 * x / size, v = 128 * y / size, i = y * size + x, j = 4 * i;
    const fine = grain(u, v) - 0.5, chips = aggregate(u, v) - 0.5;
    const w = warp(u, v) - 0.5, m = mottling(u, v) - 0.5;
    const grit = (rand() + rand()) - 1;
    const bend = (chips * 3.4 + fine * 1.7 + grit * 0.6) * (ice || glass ? 0.3 : 1);
    const band = strata(u, v + w * 10 + bend) - 0.5;
    // Distort the joints with stone chips. A second vertical repeat exposes
    // horizontal sedimentary layers in the uncut rock.
    const layerY = (v + w * 6 - bend) * (layered ? 3 : 1);
    const cell = cells(u + m * 5 + bend, (layerY + 128) % 128);
    const edge = cell.d2 - cell.d1;
    const bevel = Math.min(1, edge / (cobble ? 10 : 5));
    const fissure = saturate(1 - edge / (cobble ? 4.1 : 2.5));
    const facet = cell.p.v - 0.5;
    const grainValue = (grit * 16 + fine * 20 + chips * 22) * (ice || glass ? 0.3 : 1);
    let tone = facet * 29 + band * 34 + m * 13 + grainValue;
    let h = band * 0.65 + chips * 0.42 + fine * 0.22 + grit * 0.07;
    let warmth = w * 20 + facet * 10;
    if (cobble) {
      tone += (bevel - 1) * 36 - fissure * 43;
      h += (1 - (1 - bevel) ** 2) * 1.5 - 0.45 * fissure;
    } else if (ice) {
      tone = tone * 0.8 + fissure * 54 + w * 35 + (grit > 0.88 ? 52 : 0);
      h *= 0.15;
    } else {
      const fracture = fissure * saturate(0.5 + m * 2 + band * 0.5);
      const seam = Math.max(0, 1 - Math.abs(band + m * 0.5 - 0.13) * 20);
      tone += seam * (glass ? 18 : 9) - fracture * 46 - (1 - bevel) * 9;
      h += facet * 0.5 - fracture * 0.72 + seam * 0.16;
      if (layered) {
        const joint = saturate(1 - Math.abs(band + chips * .24 + .17) * 39);
        tone += 17 * band - 10 * facet - joint * 27 + (grit > .87 ? 45 : 0);
        h += band * .24 - joint * .25;
        warmth *= .57;
      }
      if (name === 'amethyst') tone += 75 * facet + 43 * seam;
      if (glass) { warmth = -8 * seam; h *= 0.7; }
    }
    height[i] = h;
    d[j] = red + tone + warmth;
    d[j + 1] = green + tone;
    d[j + 2] = blue + tone - warmth;
    d[j + 3] = 255;
    if (name === 'mossy_cobble') {
      const moss = saturate((m + 0.17 * fine + 0.26 * chips + fissure * 0.26 - 0.025) * 8);
      const tufts = fine * 53 + grit * 25 + chips * 22 - (1 - bevel) * 32;
      tint(d, j, 78 + tufts, 103 + tufts, 44 + tufts * 0.5, moss);
    } else if (lava) {
      const heat = saturate(1 - edge / (5 + w * 8) + chips * 0.24);
      tint(d, j, 340 * heat, 176 * heat ** 2, 56 * heat ** 4, saturate(heat * 2));
    }
  }
  relief(d, size, height, 34);
}

function ground(name, size, d) {
  const [r, g, b] = earth[name];
  const snow = name === 'snow', sand = name === 'sand' || name === 'red_sand', farm = name === 'farmland';
  const rand = makeRng(name);
  const base = tileNoise2(rand, 128, 128, 5, 5), lumps = tileNoise2(rand, 128, 128, 17, 19);
  const gravel = tileNoise2(rand, 128, 128, 36, 34), grains = tileNoise2(rand, 128, 128, 69, 73);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * 128 / size, v = y * 128 / size, i = y * size + x, j = 4 * i;
    const broad = base(u, v) - 0.5, medium = lumps(u, v) - 0.5;
    const small = gravel(u, v) - 0.5, fine = grains(u, v) - 0.5, dust = rand() + rand() - 1;
    let tone, h, warmth;
    if (sand || snow) {
      // Drifts with a slightly steeper lee side and isolated quartz/ice specks.
      const wave = Math.sin(tau * (v * (snow ? 4 : 7) + u) / 128 + 2.5 * broad + 0.35 * medium);
      h = wave * 0.27 - wave * wave * 0.09 + fine * 0.09 + medium * 0.12;
      tone = (wave * 4 + broad * 15 + medium * 6 + dust * 16 + fine * 11) * (snow ? 0.56 : 1);
      if (dust > 0.86) tone += 29;
      warmth = (snow ? tone * 0.5 : 0) + broad * 5;
    } else {
      const clod = medium * 0.9 + small * 0.7 + fine * 0.54 + dust * 0.24;
      h = broad * 0.5 + clod * 0.65 + saturate(0.5 + clod * 3) * 0.28;
      tone = broad * 32 + clod * 39 + dust * 17;
      warmth = medium * 13 + broad * 8;
      if (farm) {
        const ridge = Math.sin(tau * v / 32 + broad * 0.6 + clod * 0.3);
        h += ridge * 2;
        tone += ridge * 23;
      } else if (name === 'mud') {
        // Glossy, smoother pools in depressions between dark clumps.
        const pool = saturate((-broad - clod * 0.25 - 0.11) * 8);
        h *= 1 - pool * 0.91;
        tone = tone * (1 - pool * 0.78) - pool * 6 + small * 5;
        warmth -= pool * 16;
      } else if (name === 'path_top') { h *= 0.68; tone *= 0.82; }
    }
    height[i] = h;
    d[j] = r + tone + warmth;
    d[j + 1] = g + tone;
    d[j + 2] = b + tone - warmth;
    d[j + 3] = 255;
  }
  relief(d, size, height, sand || snow ? 21 : 27);
}

const deposits = { gravel: 710, path_top: 123, dirt: 95, farmland: 40, mud: 30, ash: 75, sand: 24, red_sand: 27 };

// Fragments of rock, embedded gravel and metallic inclusions share an irregular
// elliptical footprint, a shallow contact shadow and a bevel towards the light.
function scatter(name, size, d) {
  const rand = makeRng('fragments/' + name);
  const metal = ore[name], crystal = name === 'crystal_ore', gravel = name === 'gravel';
  const scale = size / 128;
  const count = metal ? 42 : deposits[name];
  let cx, cy;
  for (let n = 0; n < count; n++) {
    if (!metal) { cx = rand() * size; cy = rand() * size; }
    else if (n % 7 === 0) {
      // Keep a few large, readable groups on every exposed face of an ore block.
      const group = n / 7;
      cx = (group % 3 + rand.range(0.34, 0.66)) * size / 3;
      cy = (Math.floor(group / 3) + rand.range(0.28, 0.72)) * size / 2;
    }
    const x = cx + (metal ? rand.range(-10, 10) * scale : 0);
    const y = cy + (metal ? rand.range(-8, 8) * scale : 0);
    const angle = crystal ? rand.range(-0.55, 0.55) : rand() * tau;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const wide = gravel ? 6 : name.includes('sand') ? 1.4 : 3.6;
    const radiusUnits = metal ? (8.6 - n % 7) * rand.range(0.83, 1.08) : 0.75 + (1 - n / count) ** 2 * wide;
    const a = radiusUnits * scale, b = a * rand.range(0.46, 0.94);
    const radius = Math.ceil(a * 1.35 + 1);
    const shade = rand.range(-35, 31);
    const value = (gravel ? 110 : name === 'path_top' ? 153 : earth[name]?.[0] || 0) + shade;
    const color = metal || [value + 10, value, value - 8 - shade * 0.32];
    for (let py = Math.floor(y - radius); py <= y + radius; py++) for (let px = Math.floor(x - radius); px <= x + radius; px++) {
      const dy = (py - y) / a, dx = (px - x) / a;
      const vx = (dx * cos + dy * sin) * a / b, vy = dy * cos - dx * sin;
      const r = crystal ? Math.max(Math.abs(vx), Math.abs(vy) + 0.44 * Math.abs(vx)) : Math.sqrt(vx * vx + vy * vy) + rand.range(-0.13, 0.13);
      if (r >= 1.3) continue;
      const i = ((py + size * 2) % size * size + (px + size * 2) % size) * 4;
      const lighting = -dx * 0.6 - dy;
      const shadow = saturate((1.23 - r - lighting * 0.16) * 2.4);
      tint(d, i, 22, 17, 21, shadow * 0.74);
      if (r > 1.04) continue;
      let tone = lighting * 33 + rand.range(-12, 12) - Math.max(0, r - 0.6) * 45;
      if (metal) {
        tone += shade + (vx + vy < -0.3 ? 36 : -18) + (r > 0.74 && lighting > 0.24 ? 58 : 0);
        if (name === 'coal_ore') tone *= 0.47;
      }
      const blend = saturate((1.05 - r) * 6) * (metal || gravel ? 1 : 0.72);
      if (crystal && vx > 0.1) tint(d, i, 102 + tone, 64 + tone, 225 + tone, blend);
      else tint(d, i, color[0] + tone, color[1] + tone, color[2] + tone, blend);
    }
  }
}

export function paintMineral(name, size, data) {
  if (Object.hasOwn(rock, name)) stone(name, size, data);
  else if (Object.hasOwn(ore, name)) {
    stone('stone', size, data);
    scatter(name, size, data);
  } else if (Object.hasOwn(earth, name)) {
    ground(name, size, data);
    if (deposits[name]) scatter(name, size, data);
  } else if (name === 'snow_side') {
    paintMineral('dirt', size, data);
    const cap = new Uint8ClampedArray(data.length);
    ground('snow', size, cap);
    const drift = tileNoise2(makeRng('snowcap'), size, size, 9, 2);
    for (let x = 0; x < size; x++) {
      const bottom = size * (0.14 + drift(x, 0) * 0.15 + drift(x * 3, 0) * 0.05);
      for (let y = 0; y < bottom + size * 0.05; y++) {
        const i = (y * size + x) * 4;
        if (y < bottom) {
          const rim = saturate(1 - (bottom - y) / size * 18);
          tint(data, i, cap[i] - 59 * rim, cap[i + 1] - 38 * rim, cap[i + 2] - 15 * rim, 1);
        } else tint(data, i, 17, 16, 23, (1 - (y - bottom) / size * 20) * 0.64);
      }
    }
  }
}
