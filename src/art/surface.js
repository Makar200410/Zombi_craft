import { makeRng, tileNoise, tileNoise2 } from './pixel.js';

// The atlas wraps these finished faces, including blade tips and relief.
export const FACE = 128;
const N = FACE;
const wrap = x => (x + N) % N;

function meadow(data, rng, side) {
  const wind = tileNoise(rng, N, 5);
  for (let i = 0; i < 2600; i++) {
    const x = rng.int(0, N - 1), y = rng.int(0, N - 1);
    const root = (y * N + x) * 4;
    if (side && data[root + 1] <= data[root]) continue;
    const angle = side ? rng.range(-0.6, 0.6) : wind(x,y) * 6 + rng.range(-1.4, 1.4);
    const dx = Math.sin(angle), dy = Math.cos(angle);
    const length = rng.int(3, 9), straw = rng.chance(0.08);
    const light = rng.range(-32, 22);
    for (let j = 0; j < length; j++) {
      const u = wrap(Math.round(x + dx * j)), v = wrap(Math.round(y + dy * j));
      const k = (v * N + u) * 4;
      const tint = light + 60 * j / length - 25;
      data[k] = data[k] * .48 + (straw ? 82 : 40) + tint;
      data[k+1] = data[k+1] * .48 + 65 + tint;
      data[k+2] = data[k+2] * .48 + 21 + tint * .55;
    }
  }
}

export function surface(name, px) {
  const grass = name.includes('grass_');
  const bark = name.endsWith('log_side') || name === 'palisade_side';
  const board = name === 'planks' || name === 'shingles';
  const rock = /stone|cobble|_ore$|bricks?|marble|slate|obsidian/.test(name);
  if (!(grass || bark || board || rock || /^(dirt|mud|sand|red_sand|gravel|path_top|farmland|snow|snow_side|ice|packed_ice)$/.test(name))) return null;

  const rng = makeRng('surface/' + name);
  const broad = tileNoise(rng, N, 5);
  const rough = tileNoise(rng, N, 19);
  const grain = tileNoise2(rng, N, N, board ? 5 : 56, bark ? 5 : 56);
  const height = new Float32Array(N*N);
  const data = new Uint8ClampedArray(N*N*4);
  const scale = px.w / N;
  const index = (x,y) => ((y + px.w) % px.w * px.w + (x + px.w) % px.w) * 4;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y*N+x;
    const a = broad(x,y) - .5, b = rough(x,y) - .5;
    const g = grain(x + a*5, y + a*5) - .5;
    const seam = rock ? Math.max(0, 1 - Math.abs(a + b*.3 + g*.08)*30) : 0;
    const fiber = bark || board ? Math.sin((board ? y : x)*Math.PI*.5 + a*9 + g*2) : 0;
    height[i] = a*25 + b*12 + g*10 + fiber*3 - seam*9;
    // Warp the original pattern before sampling to break up the pixel grid.
    const u = (x + b*3 + g)*scale, v = (y + b*2 - g)*scale;
    const l = Math.floor(u), t = Math.floor(v), fx = u-l, fy = v-t;
    const p = index(l,t), q = index(l+1,t), r = index(l,t+1), s = index(l+1,t+1);
    const shade = height[i] + (rng()-.5)*16 - seam*24;
    for (let c = 0; c < 3; c++) {
      const top = px.d[p+c]*(1-fx) + px.d[q+c]*fx;
      const bottom = px.d[r+c]*(1-fx) + px.d[s+c]*fx;
      data[i*4+c] = top*(1-fy) + bottom*fy + shade + (1-c)*a*15;
    }
    data[i*4+3] = 255;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y*N+x;
    const light = (height[wrap(y-1)*N+wrap(x-1)] - height[wrap(y+1)*N+wrap(x+1)]) * 1.35;
    for (let c = 0; c < 3; c++) data[i*4+c] += light;
  }
  if (grass) meadow(data, rng, name.endsWith('_side'));
  return data;
}
