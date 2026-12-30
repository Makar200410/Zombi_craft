import test from 'node:test';
import assert from 'node:assert/strict';
import { World, WORLD_FORMATS } from './World.js';
import { B } from '../core/blocks.js';
import { oak, oakProfile } from './trees.js';
import { mulberry32 } from '../core/rng.js';
import { meshChunk } from './mesher.js';
import { BIOME } from './terrain.js';
import { canopy } from './mountains.js';

const world = (format, seed = 1234) => new World(null, { ...WORLD_FORMATS[format], seed, format });

test('format 8 preserves the home clearing and village sites with real snowy peaks and valleys', () => {
  const old = world(4)._makeGen(), w = world(8), gen = w._makeGen();
  const centre = w.size / 2;
  assert.deepEqual(old.sites, gen.sites);
  for (const {x, z, h} of gen.sites) assert.equal(gen.column(x + 31, z).h, h);
  let peaks = 0, valleys = 0, rock = 0, sample;
  for (let i = -210; i <= 210; i += 5) for (let j = -210; j <= 210; j += 5) {
    const x = centre + i, z = centre + j, dist = Math.hypot(i, j);
    const c = gen.column(x, z);
    if (dist < 74) assert.deepEqual(c, old.column(x, z));
    if (dist < 110 || dist > 195) continue;
    if (c.h < w.sea + 10) valleys++;
    assert.ok(c.h < w.height - 5);
    const top = gen.surfaceTop(x, z, c.h, c.b);
    if (top === B.STONE) rock++;
    if (top === B.SNOW && c.h > w.sea + 35) {
      peaks++;
      if (!sample || sample.h < c.h) sample = {x, z, h: c.h};
      assert.equal(gen.treeAt(x, z, c.h, c.b, top, c.dist), null);
    }
  }
  assert.ok(peaks > 35 && valleys > 35 && rock > 35);
  w.ensureChunk(sample.x >> 4, sample.z >> 4, false);
  assert.equal(w.getBlock(sample.x, sample.h, sample.z), B.SNOW);
});

// Walk perpendicular to the valley, which rotates with the seed.
function* ascent(gen, along) {
  const expanded = gen.world.format === 9;
  if (expanded) along *= 2.45;
  const start = expanded ? 165 : 115, end = expanded ? 858 : 350;
  for (let d = start; d <= end; d++) {
    const x = Math.round(gen.cx + along * gen.cos + d * gen.sin);
    const z = Math.round(gen.cz + along * gen.sin - d * gen.cos);
    const { h, b, dist } = gen.column(x, z);
    yield { x, z, h, b, dist, altitude: h - gen.sea, top: gen.surfaceTop(x, z, h, b) };
  }
}

test('format 9 preserves the home clearing and reproducibly seats villages below the peaks', () => {
  const gen = world(9)._makeGen(), old = world(8)._makeGen();
  assert.equal(gen.sites.length, 8);
  assert.deepEqual(gen.sites, world(9)._makeGen().sites);
  for (const {x, z, h} of gen.sites) {
    assert.ok(h > gen.sea && h <= gen.sea + 40);
    assert.equal(gen.column(x + 31, z).h, h);
  }
  for (let dx = -70; dx <= 70; dx += 5) for (let dz = -70; dz <= 70; dz += 5) {
    if (Math.hypot(dx, dz) >= 74) continue;
    const x = gen.cx + dx, z = gen.cz + dz;
    assert.deepEqual(gen.column(x, z), old.column(x, z));
  }
});

test('the climb from the lake crosses forest, taiga, alpine grass, rock and permanent snow in order', () => {
  const w = world(9), gen = w._makeGen();
  const route = [...ascent(gen, 0)];
  assert.ok(route[0].h < gen.sea);
  const belts = [
    c => c.b === BIOME.FOREST || c.b === BIOME.BIRCH,
    c => c.b === BIOME.HILLS && c.top === B.GRASS,
    c => c.b === BIOME.PLAINS && c.top === B.GRASS && c.altitude > 40,
    c => c.b === BIOME.HILLS && (c.top === B.GRAVEL || c.top === B.STONE),
    c => c.b === BIOME.TUNDRA && c.top === B.SNOW && c.altitude > 80,
  ];
  let next = 0;
  for (const c of route) if (belts[next]?.(c)) next++;
  assert.equal(next, belts.length);
  const peak = [...ascent(gen, 25)].reduce((a, b) => a.h > b.h ? a : b);
  assert.ok(peak.h >= 512 && peak.h < w.height - 5);
  w.ensureChunk(peak.x >> 4, peak.z >> 4, false);
  assert.equal(w.getBlock(peak.x, peak.h, peak.z), B.SNOW);
});

test('format 9 has gentler slopes, continuous snowfields and a tree line across seeds', () => {
  function survey(seed, format) {
    const gen = world(format, seed)._makeGen();
    let steps = 0, steep = 0, snowfields = 0, trees = 0;
    for (let along = -100; along <= 100; along += 25) {
      let prev, snow = 0, widest = 0;
      for (const { x, z, h, b, dist, altitude, top } of ascent(gen, along)) {
        if (prev !== undefined) {
          steps++;
          if (Math.abs(h - prev) > 1) steep++;
        }
        prev = h;
        snow = altitude > 80 && top === B.SNOW ? snow + 1 : 0;
        widest = Math.max(widest, snow);
        if (format === 9) {
          const tree = gen.treeAt(x, z, h, b, top, dist);
          if (altitude >= 68) {
            assert.equal(tree, null);
            assert.equal(canopy(b, altitude), 0);
          } else if (tree) trees++;
        }
      }
      if (widest >= 80) snowfields++; // At least five chunks of uninterrupted snow.
    }
    return { steepFraction: steep / steps, snowfields, trees };
  }
  for (const seed of [1234, 42, 1]) {
    const old = survey(seed, 8), current = survey(seed, 9);
    assert.ok(current.steepFraction < old.steepFraction * .7, `steep steps, seed ${seed}`);
    assert.ok(current.snowfields >= 4, `snowfields, seed ${seed}`);
    assert.ok(current.trees > 0, `forest, seed ${seed}`);
  }
});

test('four oak crowns have reproducible branches and a lighter distant mesh without editing blocks', () => {
  const shapes = new Set();
  for (let x = 4; x <= 11; x++) for (let z = 4; z <= 11; z++) {
    const shape = oakProfile(x, z);
    if (shapes.has(shape)) continue;
    shapes.add(shape);
    const w = new World(null, { size: 16, height: 32, format: 5 });
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) w.rawSet(x+i,1,z+j,B.GRASS);
    oak(w,x,2,z,mulberry32(135));
    w.lcols[0].fill(0xf0);
    const blocks = w.cols[0].slice();
    const mesh = details => meshChunk(w,0,0,0,{ uv: () => [0,0,1,1] },{ ultra: true, details });
    const near = mesh(true), far = mesh(false);
    assert.ok(near.solid.index.length > far.solid.index.length);
    assert.ok(near.plants && !far.plants);
    for (const bucket of [near.solid, near.plants]) {
      for (const data of Object.values(bucket)) assert.ok(data.every(Number.isFinite));
    }
    assert.deepEqual(mesh(true), near);
    assert.deepEqual(w.cols[0], blocks);
  }
  assert.equal(shapes.size, 4);
});

test('the expanded lake leaves a long ascent and caravan roads follow its banks', async () => {
  const { Caravans } = await import('../systems/caravans.js');
  const w = world(9), gen = w.gen = w._makeGen();
  const route = [...ascent(gen, 0)];
  const shore = route.findIndex(c => c.altitude >= 0);
  const frost = route.findIndex(c => c.altitude > 80 && c.top === B.SNOW);
  assert.ok(shore > 60 && frost - shore > 250);
  const caravans = new Caravans({ bus: { on() {} } });
  caravans._makeRoads(w);
  assert.equal(caravans.roads.filter(r => r.a === -1).length, gen.sites.length);
  for (const { ax, az, bx, bz } of caravans.segs) {
    for (let k = 0; k <= 4; k++) {
      const dx = ax + (bx-ax)*k/4 - gen.cx, dz = az + (bz-az)*k/4 - gen.cz;
      const along = dx*gen.cos + dz*gen.sin, across = dz*gen.cos - dx*gen.sin;
      if (Math.abs(along) < 225 && Math.abs(across + 163) < 81) {
        const c = gen.column(Math.round(gen.cx + dx), Math.round(gen.cz + dz));
        assert.ok(c.h > w.sea - 6, 'a caravan road crosses deep water');
      }
    }
  }
});
