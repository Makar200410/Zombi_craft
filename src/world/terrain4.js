// Format-4 terrain: the deep format-3 world, 16 km across, with the sites of the rival villages (see
// src/systems/rivals.js) levelled into flat, tree-free plateaus. Sites are picked from the seed alone, so the
// generator and the rivals agree on them without any saved data.
import { B } from '../core/blocks.js';
import { mulberry32 } from '../core/rng.js';
import { TerrainGen } from './terrain.js';

export const SITE_FLAT = 58;      // fully flat within this radius of a site
const SITE_BLEND = 84;            // and blended back into the land by here
const SITES = 8;

const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class TerrainGen4 extends TerrainGen {
  constructor(world) {
    super(world);
    this.sites = this._pickSites();
    const bearing = (mulberry32(this.seed ^ 0x5192)() - .5) * 1.2;
    this.cos = Math.cos(bearing);
    this.sin = Math.sin(bearing);
  }

  /** Rival village sites: one per direction, 320–840 blocks out, on dry and fairly even land. */
  _pickSites() {
    const rnd = mulberry32((this.seed ^ 0x51735) >>> 0), sea = this.sea, out = [];
    for (let i = 0; i < SITES; i++) {
      const a0 = (i / SITES) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const r0 = 320 + rnd() * 520;
      let best = null;
      for (let t = 0; t < 90 && !best; t++) {
        const spread = 1 + t / 30;          // look further around the wanted spot when it is under water
        const a = a0 + (rnd() - 0.5) * 0.35 * spread, r = Math.max(300, r0 + (rnd() - 0.5) * 160 * spread);
        const x = Math.round(this.cx + Math.cos(a) * r), z = Math.round(this.cz + Math.sin(a) * r);
        if (out.some(o => Math.hypot(o.x - x, o.z - z) < 240)) continue;     // villages keep their distance
        const hs = [];
        let wet = false;
        for (let k = 0; k < 13; k++) {
          const ang = k / 12 * Math.PI * 2, rr = k ? 34 : 0;
          const c = super.column(Math.round(x + Math.cos(ang) * rr), Math.round(z + Math.sin(ang) * rr));
          hs.push(c.h); if (c.h <= sea + 1 || c.b === 8) wet = true;
        }
        if (wet) continue;
        hs.sort((p, q) => p - q);
        if (hs[hs.length - 1] - hs[0] > 18) continue;
        best = { x, z, h: hs[hs.length >> 1] };
      }
      if (best) out.push({ i, ...best });
    }
    return out;
  }

  // Ridged spurs with gaps for valleys, outside the spawn meadow. Elevations
  // are shared by the playable voxels, the far worker and network peers.
  _alpine(c, x, z) {
    if (c.dist < 78 || c.b === 4) return;
    const warp = this.n4.noise2(x / 85, z / 85);
    const belt = Math.max(0, 1 - Math.abs(c.dist - 154 + warp * 23) / 74);
    const chain = this.n3.noise2(x / 210 + 41, z / 210);
    const mass = Math.max(belt * smoothstep(-.53, .04, chain),
      smoothstep(180, 260, c.dist) * smoothstep(.32, .77, chain));
    if (mass <= 0) return;
    const ridge = 1 - Math.abs(this.n5.noise2(x / 62 + warp * .26, z / 62));
    const spur = 1 - Math.abs(this.n2.noise2(x / 21, z / 21));
    const uplift = mass * (19 + 27 * ridge + 10 * spur + 4 * this.n.noise2(x / 8, z / 8));
    c.h = Math.min(this.world.height - 7, c.h + Math.round(uplift));
    if (c.h > this.sea + 14) c.b = 2;
    else if (c.h > this.sea + 1 && c.b === 3) c.b = 0;
  }

  // Format 7. A river follows the floor of a glacial trough. Its two flanks
  // rise into broken ridgelines, then give way to longer, seed-dependent chains.
  // All fields are sampled in world space, including beyond the loaded chunks.
  _highlands(c, x, z) {
    if (c.dist <= 74 || c.b === 4) return;
    const dx = x - this.cx, dz = z - this.cz;
    const along = dx * this.cos + dz * this.sin, across = dz * this.cos - dx * this.sin;
    const drift = this.n3.noise2(x / 207, z / 207);
    const fold = this.n4.noise2(x / 79, z / 79);
    const warp = across + drift * 32 + fold * 6;
    const local = 1 - smoothstep(220, 510, c.dist);
    const chain = this.n5.noise2(along / 390 + 23, warp / 265);
    const crest = 1 - Math.abs(this.n.noise2(along / 111 + fold * .12, warp / 146));
    const spur = 1 - Math.abs(this.n2.noise2(along / 45, warp / 83 + 17));
    const gully = Math.abs(this.n4.noise2(along / 17 + 5, warp / 35));
    const rock = 30 + crest * (16 + 22 * crest) + 20 * spur - 8 * gully + 4 * fold;

    const wall = Math.max(0, 1 - Math.abs(warp + 192) / 93);
    const saddle = smoothstep(-.62, .46, this.n2.noise2(along / 164, warp / 403));
    const foothill = Math.max(0, 1 - Math.abs(warp - 159) / 112);
    const near = Math.max(wall * (.69 + .54 * saddle), foothill * (.29 + .53 * saddle));
    const distant = smoothstep(.07, .71, chain) * (.85 + .28 * crest);
    const mass = near * local + distant * (1 - local);
    let altitude = c.h - this.sea + mass * rock;

    // Carve only downwards. A variable-width gravel shore and a broad floodplain
    // keep the water connected without producing a trench on the surrounding land.
    const river = Math.abs(across + 100 + 15 * drift + 6 * fold + 1.5 * this.n.noise2(x/27, z/27));
    const width = 7 + 3 * this.n2.noise2(x/91, z/91);
    const bed = -6 + 8 * smoothstep(0, width + 5, river);
    let cut = (1 - smoothstep(width + 4, width + 25, river)) * local;
    altitude -= Math.max(0, altitude - bed) * cut;
    // Behind the village the glacial river broadens into a long tarn. Use
    // the same coordinates as the valley, with a broken shoreline and shallow
    // shelves, so that chunks and the distant height map sample one shoreline.
    if (this.world.format >= 8 && Math.abs(along) < 150 && Math.abs(across + 115) < 85) {
      const u = (along + drift * 26) / 101;
      const v = (across + 115 + fold * 6 + drift * 9) / 42;
      const shore = Math.sqrt(u*u + v*v) + .085 * this.n2.noise2(x/32,z/32) + .036*fold;
      const lake = 1 - smoothstep(.91, 1.26, shore);
      const floor = -13 + 11 * smoothstep(.21,.89,shore) + 5 * smoothstep(.89,1.18,shore) + fold;
      altitude -= Math.max(0, altitude - floor) * lake;
      cut = Math.max(cut, lake);
    }
    const blend = smoothstep(74, 96, c.dist);
    c.h = Math.min(this.world.height - 8, Math.round(c.h + (this.sea + altitude - c.h) * blend));
    if (c.h > this.sea + 13 || (mass * blend > .12 && c.h > this.sea + 6)) c.b = 2;
    else if (cut * blend > .15 && c.h <= this.sea + 1) c.b = 3;
    else if (c.h > this.sea + 1 && c.b === 3) c.b = 0;
  }

  surfaceTop(x, z, h, b) {
    if (this.world.format < 5 || b !== 2) return super.surfaceTop(x, z, h, b);
    const altitude = h - this.sea;
    if (altitude <= 21) return B.GRASS;
    const streak = this.n2.noise2(x / 8, z / 16) + .48 * this.n4.noise2(x / 4, z / 4);
    if (this.world.format >= 7) {
      // Long tongues of snow in the gullies, wind-scoured rock on the crests.
      const drift = this.n5.noise2(x / 35, z / 48);
      if (altitude > 48 + drift * 11 + streak * 8) return B.SNOW;
      if (altitude > 26 + streak * 5) return B.STONE;
      return altitude > 24 + 3 * drift ? B.GRAVEL : B.GRASS;
    }
    if (altitude > 37 + 10 * streak) return B.SNOW;
    return altitude < 26 + 4 * streak ? B.GRASS : B.STONE;
  }

  treeAt(x, z, h, b, top, dist) {
    if (this.world.format >= 5 && b === 2 && h > this.sea + 27) return null;
    return super.treeAt(x, z, h, b, top, dist);
  }

  column(x, z) {
    const c = super.column(x, z);
    if (this.world.format >= 7) this._highlands(c, x, z);
    else if (this.world.format >= 5) this._alpine(c, x, z);
    for (const s of this.sites) {
      const dx = x - s.x, dz = z - s.z;
      if (dx > SITE_BLEND || dx < -SITE_BLEND || dz > SITE_BLEND || dz < -SITE_BLEND) continue;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= SITE_BLEND) continue;
      const k = 1 - smoothstep(SITE_FLAT, SITE_BLEND, d);
      c.h = Math.round(c.h * (1 - k) + s.h * k);
      // a village clearing: no forest, no cave mouths, no trees (the generator treats it like the home village)
      if (d < SITE_FLAT + 6) { if (c.b === 1 || c.b === 5 || c.b === 2 || c.b === 4) c.b = 0; c.dist = Math.min(c.dist, d * 0.3); }
    }
    return c;
  }
}
