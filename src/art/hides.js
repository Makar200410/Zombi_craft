// One deterministic, mipmapped coat per species, shared across the herd.
import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

// Pigment follows the body rather than being a single flat tint. Details
// under the fine strands are kept wide enough to survive lower mip levels.
function markings(g, kind, rnd) {
  if (kind === 'zebra' || kind === 'ashHound') {
    const hot = kind === 'ashHound';
    g.fillStyle = hot ? '#c95b2d' : '#242127';
    for (let i = -8; i < 140; i += hot ? 24 : 15) {
      const end = hot ? 44 + 58 * rnd() : 120 + 48 * rnd();
      g.beginPath(); g.moveTo(i, -4);
      g.quadraticCurveTo(i + 19, end / 2, i - 7, end);
      g.quadraticCurveTo(i + 30, end / 2, i + (hot ? 4 : 8), -4);
      g.fill();
    }
  }
  if (kind === 'turtle' || kind === 'crocodile') {
    for (let row = 0; row < 15; row++) for (let x = row % 2 ? -7 : 0; x < 140; x += 14) {
      const y = row * 9, r = 5 + rnd();
      g.fillStyle = rnd() < .5 ? 'rgba(31,44,20,.3)' : 'rgba(208,188,91,.24)';
      g.strokeStyle = 'rgba(12,27,20,.4)';
      g.beginPath(); g.moveTo(x-r, y); g.lineTo(x-r+2, y-4); g.lineTo(x+r-2, y-4);
      g.lineTo(x+r, y); g.lineTo(x+r-1, y+3); g.lineTo(x, y+6); g.lineTo(x-r, y+3);
      g.closePath(); g.fill(); g.stroke();
    }
  }
  if (['fox', 'stag', 'oryx', 'hare', 'ibex', 'muskox'].includes(kind)) {
    const field = g.createLinearGradient(0, 0, 0, 128);
    field.addColorStop(0, 'rgba(42,24,15,.52)');
    field.addColorStop(.4, 'rgba(45,29,17,0)');
    field.addColorStop(.74, 'rgba(250,230,187,.05)');
    field.addColorStop(1, 'rgba(255,241,207,.66)');
    g.fillStyle = field; g.fillRect(0, 0, 128, 128);
  }
}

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
  markings(g, kind, rnd);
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
  const length = ['bear', 'wolf', 'fox', 'ashHound', 'muskox'].includes(kind) ? 16 : 6;
  const scales = kind === 'turtle' || kind === 'crocodile';
  for (let i = 0; i < (slime ? 84 : scales ? 800 : 2600); i++) {
    const x = rnd()*142-7, y = rnd()*142-7;
    g.strokeStyle = rnd() < .56 ? 'rgba(24,9,4,.15)' : 'rgba(255,238,211,.18)';
    g.beginPath();
    if (scales) g.arc(x, y, rnd(), 0, 6.28);
    else if (slime || wool || feathers) {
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
  map.anisotropy = 4;
  cache.set(key, map);
  return map;
}
