// The guardians wear the same minerals that grow in the cave walls.
import * as THREE from 'three';
import { depositSurface } from '../art/deposits.js';
import { FACE } from '../art/surface.js';

const textures = new Map(), materials = new Map();
const box = new THREE.BoxGeometry(), crystal = new THREE.OctahedronGeometry(.5);

export function mineralMap(name) {
  if (!textures.has(name)) {
    const { color } = depositSurface(name);
    const map = new THREE.DataTexture(new Uint8Array(color.buffer), FACE, FACE);
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.generateMipmaps = map.needsUpdate = true;
    textures.set(name, map);
  }
  return textures.get(name);
}

function metal(color, mineral, strength = .16) {
  const key = color + '/' + mineral + '/' + strength;
  if (!materials.has(key)) {
    const map = mineral ? mineralMap(mineral) : null;
    materials.set(key, new THREE.MeshPhongMaterial({ color, map, emissive: color, emissiveMap: map,
      emissiveIntensity: strength, specular: 0xa4acb6, shininess: 45, flatShading: true }));
  }
  return materials.get(key);
}

function part(parent, mat, x, y, z, w, h, d, geo = box) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z); mesh.scale.set(w, h, d);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function equipGuardian(m, fire) {
  m.zombie = false;  // leave the arms down until a sword swing or spell cast
  const plate = fire ? metal(0xffdfcb, 'ember_basalt', .76) : metal(0x9fb3aa, 'blue_granite');
  const trim = metal(fire ? 0x754536 : 0xb48a4f);
  const core = metal(fire ? 0xff740e : 0x69eaff, null, 1.45);
  const w = fire ? 11.5 : 9;
  const fit = (pivot, mat, ...args) => {
    const mesh = part(pivot, mat, ...args);
    mesh.scale.multiplyScalar(m.px); mesh.position.multiplyScalar(m.px);
    return mesh;
  };
  fit(m.head, plate, 0, 6.65, 0, 9, 4, 9);
  fit(m.head, trim, 0, 4.95, 0, 9.35, .72, 9.35);
  fit(m.head, trim, 0, 4.6, 4.56, 1, 5.6, .64);
  fit(m.body, plate, 0, 6.5, 0, w, 10, 5);
  fit(m.body, trim, 0, 2, 0, w + .25, 1.25, 5.4);
  fit(m.body, core, 0, 8, 2.5, fire ? 6 : 2.7, 5, 2, crystal);
  for (const side of [-1, 1]) {
    const arm = side < 0 ? m.rarm : m.larm;
    fit(m.head, plate, side * 3.6, 2.35, 0, 1.5, 4.8, 8.6);
    fit(arm, plate, side * .5, 0, 0, fire ? 7 : 5.4, 5, 6);
    fit(arm, fire ? core : trim, side * .5, -2.2, 0, fire ? 7.1 : 5.5, .6, 6.2);
    fit(arm, plate, 0, -7.6, 0, fire ? 6 : 4.6, 5.2, fire ? 6 : 4.6);
    fit(m.body, trim, side * w * .28, 9.4, 2.58, w * .52, .7, .48).rotation.z = side * .51;
    if (fire) fit(arm, plate, side * 1.4, 3, 0, 4, 8, 4, crystal).rotation.z = -side * .48;
  }
  if (fire) {
    fit(m.head, plate, 0, 1.3, 0, 8.7, 2.8, 9);
  } else {
    // A pale double-edged blade and luminous central fuller.
    fit(m.hand, trim, 0, 0, 0, 1.2, 1.2, 6.5);
    fit(m.hand, trim, 0, 0, 2.8, 1.5, 6.2, 1.2);
    fit(m.hand, metal(0xffffff, 'frost_quartz', .56), 0, 0, 8, 1, 2.4, 10);
    fit(m.hand, core, 0, 0, 8, 1.1, .48, 8);
    fit(m.hand, core, 0, 0, 13, 1, 2.5, 4, crystal);
  }
}

export function wispCluster(body, ice) {
  const heart = part(body, metal(0x67eaff, null, 1.6), 0, 0, 0, .32, .56, .32, crystal);
  const shards = Array.from({ length: 7 }, (_, i) =>
    part(body, ice, 0, 0, 0, .15, i % 2 ? .36 : .56, .15, crystal));
  let time = 0;
  return (dt, pulse) => {
    time += dt;
    body.position.y = 1 + .075 * Math.sin(time * 2.5);
    heart.rotation.y = -time * 2;
    heart.scale.set(.32 + .17 * pulse, .56 + .18 * pulse, .32 + .17 * pulse);
    const radius = .305 + .105 * pulse;
    shards.forEach((shard, i) => {
      const a = time * 1.75 + i * Math.PI * 2 / shards.length;
      shard.position.set(radius * Math.sin(a), .14 * Math.sin(a * 3 - time), radius * Math.cos(a));
      shard.rotation.set(.4 + pulse * .56, a, .24, 'YXZ');
    });
  };
}
