// The valley, the distant rings and the playable terrain all use world-space
// samples. Distances are in blocks and elevations are relative to sea level.
import { B } from '../core/blocks.js';

// The road network follows the same ellipse as the glacial lake.
export const TARN = { centre: -163, radius: 225, width: 81 };

function smooth(lo, hi, value) {
  const x = Math.max(0, Math.min(1, (value-lo)/(hi-lo)));
  return x*x*(3-2*x);
}

// Rounded shoulders rather than a linear ridge with a cusp at its summit.
// The much slower variation along a ridge keeps neighbouring peaks connected.
export function mountainRise(gen, x, z, along, across, dist, base) {
  // One block is a metre. The main crest is about 730 m from the village.
  const range = 2.45;
  along /= range;
  across /= range;
  dist /= range;
  const bend = gen.n4.noise2(along/365, across/510) * 29;
  const flank = gen.n2.noise2(along/106, across/206);
  const u = across + bend + 9*flank;
  const north = 1 - smooth(8, 177, Math.abs(u + 298));
  const south = 1 - smooth(5, 151, Math.abs(u - 222));
  const neck = gen.n3.noise2(along/213 + 81, across/318);
  const valley = Math.max(north, south * (.82 + .14*neck));
  // Beyond the first valley the ranges follow long, gently winding folds
  // with gaps between them, leaving room for the original climate biomes.
  const belt = gen.n5.noise2((along + 32*flank)/720 + 23, u/479);
  const outer = smooth(.03, .76, belt);
  const mix = smooth(340, 620, dist);
  const edge = Math.min(x,z,gen.world.size-1-x,gen.world.size-1-z);
  const mass = (valley + (outer-valley)*mix) * smooth(15, 170, edge);
  // Keep the glacial valley free of the abrupt mesa terraces of hot climates.
  // Blend them back in outside the watershed, including along the valley floor.
  const floor = smooth(78, 133, dist*range) * (1 - smooth(276, 444, dist));
  base += floor * (5 + 2.8*flank + 1.6*neck + 1.2*gen.n3.noise2(x/58,z/58) - base);
  if (mass <= 0) return base;

  const crown = gen.n.noise2(along/141, u/174);
  const rib = gen.n4.noise2(along/56, u/136 + 34);
  const ravine = Math.abs(gen.n2.noise2(along/38 + 13, u/99));
  const rock = gen.n5.noise2(x/24, z/28);
  // Two glacial basins open up the view between the summits. Vary their
  // axis along the slope so the descending spurs overlap from the lake.
  const axis = along + 14*flank + 8*rib + .19*(u + 275);
  const pass = 1 - smooth(2, 54, Math.abs(axis + 48));
  const cirque = 1 - smooth(12, 95, Math.abs(axis - 132));
  const peak = 1 - smooth(0, 68, Math.abs(axis - 34));
  const shoulder = 1 - smooth(0, 64, Math.abs(axis + 127));
  const relief = (23*peak + 13*shoulder - 34*pass - 47*cirque) * north * (1-mix);
  const summit = 83 + 20*neck + 19*crown + 9*rib - 8*ravine + 2.3*rock + relief + 5*north;
  // Suppress the old short-wavelength hills as the ascent begins. Long,
  // broad shoulders leave space to walk around the high snowfields.
  const rise = mass * (summit > 111 ? 111 + 7*Math.tanh((summit-111)/7) : summit);
  const edgeRock = Math.abs(gen.n2.noise2(along/22 + .1*rock, u/42));
  const crags = smooth(55,105,rise) * (4*rib - 13*edgeRock + 2.5*rock);
  const bench = 5*smooth(14,32,rise) * (1-smooth(40,74,rise));
  return base * (1 - .86*smooth(.03,.46,mass)) + 2*(rise - bench) + crags;
}

// Sheltered gullies retain snow and patches of forest at slightly different
// elevations. Fine variation breaks up the edges of the bands, not the slope.
function exposure(gen,x,z) {
  return 9*gen.n3.noise2(x/125,z/133) + 4*gen.n5.noise2(x/29,z/27);
}

export function mountainBiome(gen, x, z, height, original, uplift) {
  const altitude = height - gen.sea;
  if (altitude < 9 || (altitude < 27 && uplift < 6)) return original;
  const band = altitude + exposure(gen,x,z);
  if (band < 30) return original === 5 || gen.n2.noise2(x/85,z/85) > .42 ? 5 : 1;
  if (band < 56) return 2;  // conifers, thinning near the tree line
  if (band < 82) return 0;  // alpine meadows
  // Snow accumulates in long runnels below the general snowline.
  if (band + 16*gen.n2.noise2(x/42, z/110) < 116) return 2;
  return 9;                // permanent snow
}

export function mountainTop(gen, x, z, height) {
  const altitude = height - gen.sea;
  if (altitude < 60) return B.GRASS;
  const band = altitude + exposure(gen,x,z) + 1.7*gen.n.noise2(x/7,z/7);
  return band < 78 ? B.GRASS : band < 88 ? B.GRAVEL : B.STONE;
}

// Used for both real trees and distant crowns. Returning zero prevents a
// separate line of conifers from appearing on the high tundra at the horizon.
export function canopy(biome, altitude) {
  if (biome === 9) return altitude > 48 ? 0 : .3;
  if (biome === 2) return 1 - smooth(32, 58, altitude);
  if (biome === 1 || biome === 5) return 1;
  return biome === 8 ? .55 : 0;
}

export function mountainName(biome, altitude) {
  if (biome === 9 && altitude > 80) return 'Снежное плато';
  if (biome === 0 && altitude > 40) return 'Альпийские луга';
  if (biome === 2) {
    if (altitude >= 68) return 'Каменные осыпи';
    return altitude >= 44 ? 'Редколесье' : 'Горная тайга';
  }
  return null;
}
