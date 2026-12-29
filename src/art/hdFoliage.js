import { makeRng, mix, tileNoise } from './pixel.js';

const TAU = 2 * Math.PI;
const turf = {
  grass: [[39, 84, 36], [142, 193, 77]],
  dry_grass: [[123, 95, 35], [237, 207, 99]],
  jungle_grass: [[21, 71, 36], [96, 175, 62]],
};
const canopy = {
  leaves: [[15, 43, 28], [106, 146, 59]],
  birch_leaves: [[30, 62, 31], [155, 180, 70]],
  acacia_leaves: [[39, 60, 26], [157, 175, 60]],
  spruce_leaves: [[12, 37, 32], [77, 134, 82]],
};

// Draw in 128-unit coordinates. Sample a bent, tapered strip in its local frame.
// Canopies and ground wrap, grass ledges only wrap horizontally, sprites clip.
function brush(data, size, wrap, wrapY) {
  const s = size / 128;
  return (x, y, dx, dy, width, color, bend = 0, shape = 'blade') => {
    const pad = width + Math.abs(bend) + .5 / s;
    const x0 = Math.floor((x + Math.min(dx, 0) - pad) * s);
    const x1 = Math.ceil((x + Math.max(dx, 0) + pad) * s);
    const y0 = Math.floor((y + Math.min(dy, 0) - pad) * s);
    const y1 = Math.ceil((y + Math.max(dy, 0) + pad) * s);
    const inv = 1 / Math.sqrt(dx * dx + dy * dy);
    const nx = -dy * inv, ny = dx * inv;
    const leaf = shape === 'leaf', petal = shape === 'petal', twig = shape === 'twig';
    const shadow = leaf ? .61 : .89;
    for (let j = y0; j < y1; j++) {
      if (!wrapY && (j < 0 || j >= size)) continue;
      const py = (j + .5) / s - y;
      const row = ((j + size) % size) * size;
      for (let i = x0; i < x1; i++) {
        if (!wrap && (i < 0 || i >= size)) continue;
        const px = (i + .5) / s - x;
        const t = (px * ny - py * nx) * inv;
        if (t < 0 || t > 1) continue;
        const bulge = 4 * t * (1 - t);
        const across = px * nx + py * ny - bend * bulge;
        let radius = width * (1 - t * t * .91);
        if (leaf) radius = width * bulge * (1.25 - .57 * t);
        if (petal) radius = width * Math.sqrt(bulge) * (.5 + .86 * t);
        if (twig) radius = width * (1 - .38 * t);
        const edge = .5 + (radius - Math.abs(across)) * s;
        if (edge <= 0) continue;
        const side = across / radius;
        // Crease, light-catching tips and a paler central vein.
        let light = .69 + .42 * t - .10 * side;
        if (leaf) {
          const vein = Math.max(0, 1 - Math.abs(across) * 1.45);
          const ribs = Math.cos((t - Math.abs(across) * .058) * 29);
          light += .21 * vein + .045 * ribs + .12 * bulge;
        }
        if (petal) light = .54 + .61 * t + .07 * Math.cos(side * 10);
        const col = (i + size) % size;
        const p = (row + col) * 4;
        if (wrap && edge > .5 && (wrapY || j + 1 < size)) {
          // Offset the contact shadow by one pixel. Later strokes cover it.
          const q = (((row + size) % (size * size)) + (col + 1) % size) * 4;
          data[q] *= shadow; data[q + 1] *= shadow; data[q + 2] *= shadow;
        }
        const alpha = Math.min(1, edge);
        const old = data[p + 3] / 255 * (1 - alpha);
        const opacity = old + alpha;
        for (let k = 0; k < 3; k++) data[p + k] = (old * data[p + k] + color[k] * light * alpha) / opacity;
        data[p + 3] = opacity * 255;
      }
    }
  };
}

function branches(name, r, paint) {
  const pine = name === 'spruce_leaves', fine = name === 'acacia_leaves';
  const birch = name === 'birch_leaves';
  const [dark, bright] = canopy[name];
  const count = pine ? 87 : fine ? 66 : birch ? 63 : 48;
  const pairs = pine ? 13 : fine ? 7 : 4;
  for (let i = 0; i < count; i++) {
    const x = r() * 128, y = r() * 128;
    const angle = pine ? Math.PI / 2 + r.range(-1.55, 1.55) : r() * TAU;
    const span = r.range(23, 44);
    const dx = Math.cos(angle) * span, dy = Math.sin(angle) * span;
    const light = i / count * .45 + r.range(-.13, .32);
    paint(x, y, dx, dy, 1.15, [75, 63, 35], 0, 'twig');
    for (let j = 0; j <= pairs * 2; j++) {
      const t = j / (pairs * 2), side = j % 2 ? -1 : 1;
      const turn = j === pairs * 2 ? 0 : side * r.range(.65, 1.35);
      const a = angle + turn;
      const len = r.range(.73, 1.26) * (fine ? 11 : pine ? 13 : birch ? 12 : 15);
      const w = len * (fine ? .19 : pine ? .076 : birch ? .36 : .33);
      const color = mix(dark, bright, light + t * .19 + r.range(-.13, .17));
      paint(x + dx * t, y + dy * t, len * Math.cos(a), len * Math.sin(a) + 1.5,
        w, color, -side * w * .25, pine ? 'blade' : 'leaf');
    }
  }
}

function grass(name, r, paint, data, size, dirt) {
  const side = name.endsWith('_side');
  const type = name.slice(0, name.lastIndexOf('_'));
  const [dark, bright] = turf[type];
  const tone = tileNoise(r, 128, 7), grain = tileNoise(r, 128, 21);
  const depth = x => (type === 'dry_grass' ? 8 : 13) + 10 * tone(x, 0) + 6 * grain(x, 0);
  const wet = type === 'jungle_grass';
  if (side && dirt) data.set(dirt);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * 128 / size, v = y * 128 / size, p = 4 * (y * size + x);
    const ledge = side ? depth(u) : 128;
    if (v < ledge) {
      const light = .07 + .23 * tone(u, v) + .16 * grain(u, v) + r() * .12 - (side ? .31 * v / ledge : 0);
      for (let k = 0; k < 3; k++) data[p + k] = dark[k] + (bright[k] - dark[k]) * light;
    } else {
      const shadow = (wet ? .69 : 1) * (1 - .54 * Math.exp((ledge - v) / 5));
      for (let k = 0; k < 3; k++) data[p + k] *= shadow;
    }
    data[p + 3] = 255;
  }
  // Fine roots exposed under the lip of the sod.
  if (side) for (let i = 0; i < 45; i++) {
    const x = r() * 128;
    paint(x, depth(x) - 2, r.range(-5, 5), r.range(6, 20), .71, [150, 109, 63], r.range(-2, 2));
  }
  for (let i = 0; i < (side ? 175 : 630); i++) {
    const x = r() * 128, y = side ? r() * depth(x) : r() * 128;
    const a = side ? Math.PI / 2 : TAU * (tone(x, y) + r.range(-.3, .3));
    const light = .333 + tone(x, y) * .37 + r.range(-.17, .20);
    for (let j = 0; j < 4; j++) {
      const angle = a + r.range(-.8, .8), len = r.range(4, 12);
      const c = mix(dark, bright, light + r.range(-.19, .21));
      paint(x, y, len * Math.cos(angle), len * Math.sin(angle), r.range(.62, 1.4), c, r.range(-1, 1));
    }
  }
  if (!side && type !== 'dry_grass') {
    for (let i = 0; i < (wet ? 24 : 8); i++) {
      const x = r() * 128, y = r() * 128, offset = r() * TAU;
      for (let j = 0; j < 3; j++) {
        const a = offset + j * TAU / 3;
        paint(x, y, Math.cos(a) * 4, Math.sin(a) * 4, 2.2, mix(dark, bright, r.range(.45, .88)), 0, 'petal');
      }
    }
  }
}

function tuft(r, paint, reeds) {
  const count = reeds ? 7 : 9;
  for (let i = 0; i < count; i++) {
    const x = 64 + (i % 2 ? 1 : -1) * i * 4.4;
    const h = reeds ? r.range(76, 110) : r.range(100, 120) * (1 - i * .065);
    for (let j = 0; j < (reeds ? 4 : 7); j++) {
      const dx = (x - 64) * .21 + r.range(-20, 20);
      const col = mix([38, 86, 35], [149, 193, 79], r.range(.14, .85));
      paint(x + r.range(-3, 3), 130, dx, -h * r.range(.50, 1), r.range(1.65, 3.3), col, -dx * .23);
    }
    if (reeds && i % 3 !== 1) {
      const dx = r.range(-10, 10);
      paint(x, 130, dx, -h, 1.8, [119, 149, 57], 0, 'twig');
      paint(x + dx, 130 - h, dx * .16, -17, 3.5, [129, 76, 41], 0, 'petal');
    }
  }
}

function flower(r, paint, red) {
  paint(64, 130, 0, -88, 3, [103, 146, 45], 3, 'twig');
  for (let i = 0; i < 5; i++) {
    const side = i % 2 ? -1 : 1;
    paint(66, 122 - 11 * i, r.range(16, 31) * side, r.range(-22, -9), 5.3,
      mix([44, 91, 37], [147, 169, 50], r()), side * 3, 'leaf');
  }
  for (let j = 0; j < 3; j++) {
    const count = red ? 5 : 24;
    for (let i = 0; i < count; i++) {
      const angle = TAU * (i / count + .12 * j);
      const len = r.range(19, red ? 26 : 23) * (1 - j * .23);
      const col = red ? [237, 44 + r() * 25, 35] : [248, 165 + r() * 55, 34];
      paint(64, 41, len * Math.cos(angle), len * .83 * Math.sin(angle), red ? 10 - j * 2 : 2.4, col, .8, 'petal');
    }
  }
  for (let i = 0; i < 22; i++) {
    const angle = i / 22 * TAU;
    paint(64, 41, 7 * Math.cos(angle), 5 * Math.sin(angle), 1.7,
      red ? [53, 21, 30] : [198, 112, 15], 0, 'twig');
  }
}

/** Replace selected albedo tiles in place. The tile name seeds the whole drawing. */
export function paintFoliage(name, size, data, dirt) {
  const ground = /^(dry_|jungle_)?grass_(side|top)$/.test(name);
  const tree = Object.hasOwn(canopy, name);
  if (!tree && !ground && !['tall_grass', 'reeds', 'flower_red', 'flower_yellow'].includes(name)) return;
  const r = makeRng('hd:' + name), paint = brush(data, size, tree || ground, tree || name.endsWith('_top'));
  if (ground) return grass(name, r, paint, data, size, dirt);
  // Colour the invisible pixels too, keeping the alpha-tested edges green in mipmaps.
  const base = tree ? canopy[name][0] : turf.grass[0];
  for (let i = 0; i < data.length; i += 4) {
    data[i] = base[0]; data[i + 1] = base[1]; data[i + 2] = base[2]; data[i + 3] = 0;
  }
  if (tree) branches(name, r, paint);
  else if (name.startsWith('flower')) flower(r, paint, name === 'flower_red');
  else tuft(r, paint, name === 'reeds');
}
