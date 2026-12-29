// Keep the original UV layout, palette, facial features and profession insignia.
// Only the in-world material uses this enlarged atlas. Portraits keep the source.
import { SKIN_LAYOUT } from './skins.js';

export function characterDetail(source, undead) {
  if (source.width !== 64 || !source.getContext) return source;
  const canvas = document.createElement('canvas');
  const scale = 4, size = canvas.width = canvas.height = 64 * scale;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size), data = image.data;
  let seed = 813;
  const grain = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
  for (const part of ['head', 'body', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']) {
    const head = part === 'head';
    for (const [face, rect] of Object.entries(SKIN_LAYOUT[part].faces)) {
      const [u,v,w,h] = rect.map(n => n * scale);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = ((v+y) * size + u+x)*4;
        const rim = Math.min(x, w-1-x, y, h-1-y);
        const fiber = Math.sin(x * 2.46 + Math.sin(y*.25) * .7);
        const weave = ((x + (y >> 1)) % 2 ? .055 : -.055) + .072 * Math.cos(x*.72 + y*.13);
        const hair = head && (face==='top' || (face==='back' && y<20) || y<8);
        const metal = !head && data[i+2] >= data[i] && data[i] > 96 && data[i+2]-data[i] < 38;
        let k = 1 + grain() * (undead ? .25 : .12);
        if (hair) k += fiber * .22;
        else if (metal) k += .22 * Math.sin(x*.27 + y*.34) + (y%4===0 ? .14 : -.04);
        else if (!head) k += weave;
        else if (undead) k += .12 * Math.cos(y*.6 + Math.sin(x*.6)*2);
        if (rim < 2) k *= rim ? .95 : .79;
        if (part==='body' && (x===2 || x===w-3) && y%5<3) k += .29;
        for (let j=0; j<3; j++) data[i+j] *= k;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  // Recessed upper eyelids and a pinpoint reflection; keep emissive undead eyes clear.
  if (!undead) for (const x of [40,52]) {
    ctx.fillStyle = '#251b1b88'; ctx.fillRect(x-2,48,8,1);
    ctx.fillStyle = '#171416'; ctx.fillRect(x+1,49,2,3);
    ctx.fillStyle = '#fff7d9'; ctx.fillRect(x+1,49,1,1);
  }
  return canvas;
}
