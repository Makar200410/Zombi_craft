import * as THREE from 'three';
import { buildAtlasCanvas, getTilePx, TILE_SIZE, FACE as S, GUT as BORDER, SPRITES } from './textures.js';

import { paintMineral } from './hdMinerals.js';
import { depositSurface } from './deposits.js';
import { paintBuilding } from './hdBuilding.js';
import { paintFoliage } from './hdFoliage.js';

// Scale only the 32px artwork. The packed base atlas already uses 128px faces.
const SCALE = S / TILE_SIZE;

// Tangent normals (RGB) and gloss (A) alongside the hand-drawn albedo. The gutters
// must follow the same wrap as the colour atlas so mipmaps don't open seams.
const profiles = [
  [/bronze|copper|steel|iron|aluminum|corrugated|casing|cannon|gold|polymer|nano/, 1.1, 0.85],
  [/marble|obsidian|crystal|amethyst|ice|slate/, 0.65, 0.64],
  [/stone|cobble|brick|shingles|roof|log|plank|timber|wattle/, 1.8, 0.18],
  [/grass|leaves|thatch|sand|snow|dirt|mud|gravel|path/, 0.68, 0.045],
];
let cached;

// Tiles with detailed symbols (e.g. switches and furnaces) keep their authored design.
function tile(name) {
  const { d } = getTilePx(name);
  const data = new Uint8ClampedArray(S * S * 4);
  const source = new Uint32Array(d.buffer, d.byteOffset, d.length / 4);
  const out = new Uint32Array(data.buffer);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    out[y * S + x] = source[Math.floor(y / SCALE) * TILE_SIZE + Math.floor(x / SCALE)];
  }
  paintMineral(name, S, data);
  paintBuilding(name, S, data);
  return data;
}

function luminance(pixels) {
  const heights = new Float32Array(S * S);
  for (let i = 0; i < heights.length; i++) {
    const p = i * 4;
    heights[i] = (pixels[p] * 0.3 + pixels[p + 1] * 0.6 + pixels[p + 2] * 0.1) / 255;
  }
  return heights;
}

function pack(name, pixels, color, normals, dst, stride, deposit) {
  const [, strength, gloss] = profiles.find(([pattern]) => pattern.test(name)) || [null, 0.9, 0.12];
  const heights = deposit?.heights ?? luminance(pixels);
  const relief = deposit ? 1.65 : strength;
  const clamp = SPRITES.has(name) || name === 'ghost';
  const wrap = v => clamp ? Math.max(0, Math.min(S - 1, v)) : (v + S) % S;
  const source = new Uint32Array(pixels.buffer);
  const output = new Uint32Array(color.buffer);
  for (let y = -BORDER; y < S + BORDER; y++) {
    const row = wrap(y) * S, prev = wrap(y - 1) * S, next = wrap(y + 1) * S;
    for (let x = -BORDER; x < S + BORDER; x++) {
      const col = wrap(x), index = dst + y * stride + x;
      output[index] = source[row + col];
      const nx = (heights[row + wrap(x - 1)] - heights[row + wrap(x + 1)]) * relief;
      const ny = (heights[prev + col] - heights[next + col]) * relief;
      const k = 127.5 / Math.sqrt(1 + nx * nx + ny * ny);
      const i = index * 4;
      normals[i] = Math.round(127.5 + nx * k);
      normals[i + 1] = Math.round(127.5 + ny * k);
      normals[i + 2] = Math.round(127.5 + k);
      normals[i + 3] = deposit ? deposit.gloss[row + col] : Math.round(gloss * 255);
    }
  }
}

// Preserve existing normalized UVs (including worker meshes). Crop unused rows
// out of both GPU textures and compensate with the built-in texture transform.
export function hdAtlas() {
  if (cached) return cached;
  const { size: width, rects } = buildAtlasCanvas();
  const height = Math.max(...Array.from(rects.values(), r => r[3] * width + BORDER));
  const color = new Uint8Array(width * height * 4), normals = new Uint8Array(color.length);
  const dirt = tile('dirt');
  for (const [name, [u, v]] of rects) {
    const deposit = depositSurface(name);
    const pixels = deposit?.color ?? (name === 'dirt' ? dirt : tile(name));
    if (!deposit) paintFoliage(name, S, pixels, dirt);
    pack(name, pixels, color, normals, (v * width) * width + u * width, width, deposit);
  }
  function texture(data) {
    const map = new THREE.DataTexture(data, width, height);
    map.repeat.y = width / height;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return map;
  }
  cached = { color: texture(color), normals: texture(normals) };
  cached.color.colorSpace = THREE.SRGBColorSpace;
  return cached;
}
