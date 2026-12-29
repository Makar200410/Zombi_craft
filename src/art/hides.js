// One deterministic, mipmapped coat per species, shared across the herd.
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

const cache = new Map();
export function coat(kind, tint, spots) {
  const key = kind + tint;
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), rnd = mulberry32(325 + tint);
  const slime = kind === 'slime', spider = kind === 'spider';
  const tintHex = n => '#' + n.toString(16).padStart(6, '0');
  g.fillStyle = tintHex(tint); g.fillRect(0, 0, 128, 128);
  if (spots) {
    g.fillStyle = tintHex(spots);
    for (let j = 0; j < 5; j++) {
      const x = rnd()*128, y = rnd()*128;
      for (let i = 0; i < 22; i++) {
        g.beginPath(); g.arc(x + rnd()*42 - 21, y + rnd()*35 - 17, 6 + rnd()*11, 0, 6.284); g.fill();
      }
    }
  }
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,237,208,.11)');
  grad.addColorStop(.4, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(20,10,16,.26)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const wool = kind === 'sheep', feathers = kind === 'chicken';
  const length = kind === 'bear' || kind === 'wolf' ? 16 : 6;
  for (let i = 0; i < (slime ? 84 : 2600); i++) {
    const x = rnd()*142-7, y = rnd()*142-7;
    g.strokeStyle = rnd() < .56 ? 'rgba(24,9,4,.15)' : 'rgba(255,238,211,.18)';
    g.beginPath();
    if (slime || wool || feathers) {
      g.arc(x, y, 1+rnd()*5, 0, slime ? 6.28 : feathers ? 3.14 : 5);
    } else {
      const f = Math.sin(x*.12 + y*.06) * 4;
      g.moveTo(x,y); g.quadraticCurveTo(x+f,y+3,x+f+rnd()*3-1.5,y+2+rnd()*length);
    }
    g.stroke();
  }
  if (spider) {
    g.strokeStyle = 'rgba(220,146,73,.42)'; g.lineWidth = 4;
    for (let i=16; i<120; i+=23) {
      g.beginPath(); g.moveTo(24,i); g.lineTo(64,i+13); g.lineTo(104,i); g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, map);
  return map;
}
