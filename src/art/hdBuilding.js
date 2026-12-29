// Seamless architectural surfaces. Coordinates are fractions of a block, independent
// of the atlas resolution. The colour differences also drive the atlas normal map.
import { makeRng, tileNoise2 } from './pixel.js';
import { hash2 } from '../core/rng.js';

const TAU = 2 * Math.PI;
const fract = x => x - Math.floor(x);
const signed = x => fract(x + 0.5) - 0.5;
const sat = x => Math.max(0, Math.min(1, x));
const near = (x, width) => sat(1 - Math.abs(x) / width);
const { abs, sin, cos, min, max, floor, sqrt } = Math;

// Broken vertical furrows, with fine fibres running along the raised ridges.
function log({ name, noise, paint }) {
  const birch = name.startsWith('birch'), spruce = name.startsWith('spruce');
  const bark = birch ? [213, 207, 193] : spruce ? [88, 62, 46] : [100, 74, 52];
  const wood = birch ? [218, 193, 149] : spruce ? [159, 117, 79] : [188, 142, 89];
  const warp = noise(4, 5), chip = noise(22, 17), rough = noise(63, 56);
  const long = noise(spruce ? 16 : 20, spruce ? 8 : 4), fibre = noise(78, 9);
  const scale = noise(7, 48), fleck = noise(25, 99);
  const end = name.endsWith('_top');
  return (x, y) => {
    const a = warp(x, y), b = chip(x, y), c = rough(x, y);
    if (end) {
      const rim = max(abs(x - 0.5), abs(y - 0.5)) + b * 0.025 + c * 0.016;
      if (rim > 0.443) return paint(bark, 31 * a + 37 * b + 45 * c - 32 * near(rim - 0.443, 0.015));
      const dx = x - 0.46, dy = y - 0.52;
      const r = sqrt(dx * dx + dy * dy * 1.08) + a * 0.048 + b * 0.012 + c * 0.005;
      const ring = r * (spruce ? 31 : 26) + sin(36 * r) * 0.24;
      const splits = min(dx > 0 ? abs(dy - dx * 0.5 + b * 0.017) : 1,
                         dy < -0.18 ? abs(dx - dy * 0.2 + b * 0.018) : 1);
      const tone = 25 * a + 18 * c - 38 * near(signed(ring), 0.26) + 8 * sin(TAU * ring)
        - 62 * near(splits, 0.008) - 54 * near(r, 0.044) - 43 * near(0.443 - rim, 0.012);
      return paint(wood, tone);
    }
    if (birch) {
      const v = y + a * 0.026 + b * 0.008;
      const scars = scale(x, v) + 0.4 * fleck(x, v) + 0.19 * b;
      // Flaking horizontal lenticels and dark crescent-shaped branch scars.
      const eye = Math.hypot((x - .32) * 5.7, (v - .37 - .03 * sin(x * 15)) * 14);
      const line = near(signed(v * 18 + .55 * a), .105) * sat(.4 + 1.9 * b);
      return paint(bark, 36 * a + 18 * b + 16 * c + 11 * fibre(x, y)
        - 61 * line - 142 * near(eye - .72, .24) * sat(.7 + 2 * b) - 120 * near(eye, .48)
        - 164 * sat((scars - 0.29) * 6) - 61 * sat((a + b - 0.47) * 5));
    }
    const u = x + a * 0.066 + b * 0.019 + c * 0.009;
    const stria = fibre(u, y), fold = long(u, y) + 0.26 * stria;
    const tone = 26 * a + 31 * b + 33 * c + 47 * stria + 27 * fold
      - 45 * near(fold, 0.095) + 17 * near(fold - 0.13, 0.085) - 17 * near(stria, 0.08);
    paint(bark, tone);
  };
}

// Staggered butt joints, paired nail heads and grain that bends around knots.
function planks({ noise, paint }) {
  const wood = [166, 118, 77], iron = [79, 67, 57];
  const broad = noise(4, 9), grain = noise(5, 85), fine = noise(16, 108), wear = noise(38);
  const ends = [0.13, 0.68, 0.37, 0.85], tones = [3, -14, 11, -3];
  return (x, y) => {
    const row = floor(y * 4), v = fract(y * 4), u = fract(x - ends[row]);
    const a = broad(x, y), b = wear(x, y);
    const edge = min(u, 1 - u, v / 4, (1 - v) / 4) + b * 0.005;
    const dx = signed(u - (row ? 0.73 : 0.42)), dy = (v - (row ? 0.66 : 0.48)) * 0.25 + a * 0.007;
    const r = row & 1 ? 1 : sqrt(dx * dx * 0.35 + dy * dy) * (row ? 1.45 : 1);
    const t = y + a * 0.034 + 0.004 * b - dy * near(r, 0.13) * 0.87;
    const vein = sin(TAU * (t * 32 + grain(x, t) * 0.22));
    const nailX = min(u, 1 - u) - 0.05, nailY = (abs(v - 0.5) - 0.25) / 4;
    const nail = sqrt(nailX * nailX + nailY * nailY);
    if (nail < 0.0125) return paint(iron, -1700 * nailY - 25 * sat((nail - 0.008) * 270));
    const split = near(dy + b * 0.005, 0.005) * near(min(u, 1 - u), 0.18);
    const tone = tones[row] + 23 * a + 15 * b + 40 * grain(x, t) + 26 * fine(x, t) - 52 * split
      - 16 * near(vein + 1, 0.5) - 65 * near(r, 0.035) - 40 * near(r - 0.03, 0.007)
      - 81 * near(edge, 0.012) - 27 * near(edge, 0.032)
      + 31 * near(min(v / 4, u) - 0.015, 0.012) - 31 * near(nail - 0.0125, 0.01);
    paint(wood, tone);
  };
}

// A woven hazel wall partly covered by eroded clay daub.
function wattle({ noise, paint }) {
  const rod = [154, 108, 67], pole = [117, 77, 48], clay = [161, 121, 85];
  const patch = noise(6), mud = noise(18), grit = noise(57);
  const twig = noise(11, 90), grain = noise(75, 5), warp = noise(5, 11);
  return (x, y) => {
    const a = patch(x, y), b = mud(x, y), c = grit(x, y);
    const coat = a + b * 0.48 + c * 0.21 - 0.105;
    if (coat > 0.035) {
      return paint(clay, 29 * a + 28 * b + 43 * c - 19 * near(b + 0.18 * c, 0.034)
        + 20 * near(coat - 0.075, 0.04) - 34 * near(coat - 0.035, 0.04));
    }
    const u = (x + warp(x, y) * 0.02) * 4;
    const v = (y + a * 0.027 + b * 0.01) * 18;
    const row = floor(v), height = fract(v);
    const weave = cos(Math.PI * (u + row)), foot = abs(signed(u));
    const shadow = -40 * near(coat - 0.035, 0.08);
    if (foot < 0.128 && (weave < 0 || height < 0.06)) {
      return paint(pole, 40 * grain(x, y) + 18 * c - 29 * sat(foot / 0.128) + shadow
        - 36 * near(height, 0.25) - 27 * near(1 - height, 0.25));
    }
    paint(rod, 29 * weave + 34 * (hash2((row + 18) % 18, 4) - 0.5) + 57 * twig(x, y) + 25 * c
      + 26 * sin(Math.PI * (height + 0.13)) - 19 - 49 * near(signed(v), 0.17) + shadow);
  };
}

function hide({ noise, paint }) {
  const leather = [156, 92, 55], cord = [223, 179, 119];
  const broad = noise(4), wrinkle = noise(11), pore = noise(75), seam = noise(2, 8);
  return (x, y) => {
    const a = broad(x, y), b = wrinkle(x, y), c = pore(x, y);
    const u = (x - 0.5 + seam(x, y) * 0.034 + b * 0.009) * 10, v = signed(y * 10);
    const hole = sqrt((abs(u) - 0.46) ** 2 + (abs(v) - 0.32) ** 2);
    const thread = min(abs(v + u * 0.7), abs(v - u * 0.7));
    if (thread < 0.1 && abs(u) < 0.46) {
      return paint(cord, 15 * cos((v - u) * 48) - 38 * thread * 10 - 46 * near(hole, 0.17));
    }
    const fold = abs(a + b * 0.38 + c * 0.09);
    paint(leather, 36 * a + 27 * b + 34 * c - 26 * near(fold, 0.055) + 9 * near(fold - 0.075, 0.04)
      - 66 * near(u, 0.22) - 75 * near(hole, 0.2) + 20 * near(abs(u) - 0.27, 0.15)
      - 29 * near(thread, 0.21) * near(u, 0.65));
  };
}

// Uneven fringes of bundled straw. The ends of each course cast a soft shadow
// onto the course below, and the reed fibres follow the lean of their bundle.
function thatch({ noise, paint }) {
  const straw = [194, 149, 76];
  const bundle = noise(10, 4), tip = noise(80, 4), warp = noise(6, 5);
  const reed = noise(99, 7), dry = noise(48, 5), joints = noise(26, 17);
  const edge = (x, row) => 0.38 + 0.31 * bundle(x, row / 4) + 0.44 * tip(x, row / 4);
  return (x, y) => {
    const base = floor(y * 4), t = fract(y * 4), overhang = edge(x, base);
    const row = t < overhang ? base - 1 : base;
    const along = y * 4 - row, end = 1 + edge(x, row + 1) - along;
    const distance = along - edge(x, row);
    const a = warp(x, y), b = bundle(x, row / 4);
    const u = x + b * 0.047 * (along - 0.5) + 0.016 * a + (row & 1 ? 0.03 : -0.03) * along;
    const stalk = reed(u, y), head = dry(u, y), joint = joints(u, y);
    const split = u * 82 + 0.38 * head + 0.29 * joint;
    const strand = hash2((floor(split) + 82) % 82, (row + 4) % 4, 129);
    paint(straw, 38 * b + 22 * a + 73 * stalk + 48 * head + 24 * joint
      + 55 * (strand - 0.5) - 39 * near(signed(split), 0.18) + 20 * near(fract(split) - 0.3, 0.21)
      - 67 * near(distance, 0.38) - 20 * near(distance, 0.74)
      + 26 * near(end, 0.095) - 34 * near(stalk + 0.32, 0.07));
  };
}

function roofing({ name, noise, paint }) {
  const tile = name === 'roof_tiles', shake = name === 'shingles';
  const base = tile ? [183, 82, 53] : shake ? [119, 92, 67] : [87, 97, 117];
  const patina = noise(11), grain = noise(shake ? 80 : 42, shake ? 9 : 42);
  const width = tile ? 4 : 6, height = tile ? 4 : 6;
  const lip = u => tile ? sqrt(max(0, 1 - (u * 2 - 1) ** 2)) * 0.29 : 0.05 + 0.08 * near(u - 0.5, 0.5);
  return (x, y) => {
    const a = patina(x, y), b = grain(x, y);
    const v = y * height + b * 0.045, row = floor(v), t = fract(v);
    const u = x * width + (row & 1) * 0.5 + a * 0.04;
    const overlap = lip(fract(u + 0.5)), upper = t < overlap;
    const pos = upper ? u + (row & 1 ? -0.5 : 0.5) : u, across = fract(pos);
    const tone = hash2((floor(pos) + width) % width, (row - (upper ? 1 : 0) + height) % height, 35);
    const rim = upper ? overlap - t : 1 + lip(across) - t;
    const shadow = upper ? 0 : near(t - overlap, 0.35);
    const arch = tile ? 34 * sin(Math.PI * (across + 0.18)) - 12 : 0;
    paint(base, 37 * (tone - 0.5) + arch + 22 * a + (shake ? 60 : 25) * b
      - 56 * shadow - 50 * near(signed(across), 0.073) - 62 * near(rim, 0.09) + 25 * near(rim - 0.12, 0.055));
  };
}

function masonry({ name, noise, paint }) {
  const brick = name === 'brick', mud = name === 'mudbrick';
  const stone = brick ? [167, 84, 56] : mud ? [175, 126, 82] : [138, 137, 139];
  const mortar = brick ? [166, 151, 134] : mud ? [112, 81, 55] : [74, 72, 71];
  const broad = noise(7), chip = noise(24), rough = noise(62), thin = noise(16, 42);
  const width = brick ? 4 : 2, height = width * 2;
  return (x, y) => {
    const a = broad(x, y), b = chip(x, y), c = rough(x, y), d = thin(x, y);
    const v = y * height + (b + c * 0.43) * 0.07, row = floor(v);
    const u = x * width + (row & 1) * 0.5 + (a + b * 0.52) * 0.07;
    const salt = hash2((floor(u) + width) % width, (row + height) % height, 291);
    const dx = 0.5 - abs(fract(u) - 0.5), dy = 0.5 - abs(fract(v) - 0.5);
    const edge = min(dx * 2, dy, dx + dy * 0.65 - 0.035) + c * 0.024;
    if (edge < 0.052) return paint(mortar, 40 * c + 21 * b - 26 * near(edge, 0.06));
    const bevel = dx * 2 < dy ? fract(u) < 0.5 : fract(v) < 0.5;
    const grit = 29 * a + 28 * b + 39 * c + 19 * d - 26 * sat((b + c - 0.49) * 6);
    paint(stone, grit + 32 * (salt - 0.5) + (bevel ? 28 : -36) * near(edge - 0.05, 0.085));
  };
}

function plaster({ name, noise, paint }) {
  const lime = name === 'stucco' ? [221, 194, 152] : [216, 203, 178], beam = [101, 68, 47];
  const sand = noise(64), cloud = noise(6), marks = noise(25), grain = noise(6, 96);
  return (x, y) => {
    const a = cloud(x, y), b = marks(x, y), c = sand(x, y);
    let shade = 0;
    if (name === 'timber_frame') {
      const vx = abs(signed(x)), vy = abs(signed(y)), diag = abs(x + y - 1) * 0.707;
      const width = min(vx, vy, diag) + b * 0.006;
      if (width < 0.06) {
        const wood = vx < 0.06 ? grain(y, x) : vy < 0.06 ? grain(x, y) : grain(x, x + y);
        return paint(beam, 51 * wood + 26 * b + 18 * c - 38 * near(width - 0.06, 0.013));
      }
      shade = -45 * near(width - 0.06, 0.04);
    }
    paint(lime, 27 * a + 17 * b + 33 * c + shade - 12 * near(a + 0.22 * b, 0.025));
  };
}

const surfaces = {
  log_top: log, log_side: log, spruce_log_top: log, spruce_log_side: log,
  birch_log_top: log, birch_log_side: log, planks, wattle, hide, thatch,
  roof_tiles: roofing, shingles: roofing, slate: roofing,
  brick: masonry, stone_bricks: masonry, mudbrick: masonry,
  plaster, stucco: plaster, timber_frame: plaster,
};

export function paintBuilding(name, size, data) {
  if (!Object.hasOwn(surfaces, name)) return;
  const rng = makeRng('building:' + name);
  const noise = (nx, ny = nx) => {
    const f = tileNoise2(rng, 1, 1, nx, ny);
    return (x, y) => f(x, y) - 0.5;
  };
  let i = 0;
  function paint(base, tone) {
    const t = tone + (rng() - 0.5) * 15;
    data[i] = base[0] + t;
    data[i + 1] = base[1] + t * 0.92;
    data[i + 2] = base[2] + t * 0.77;
    data[i + 3] = 255;
  }
  const sample = surfaces[name]({ name, noise, paint });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    sample((x + 0.5) / size, (y + 0.5) / size);
  }
}
