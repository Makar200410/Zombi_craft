import { BLOCKS } from '../core/blocks.js';

export const MAX_SIDE = 40, MAX_BLOCKS = 16000;

/** Compact text form of a blueprint (for the workshop): JSON with the blocks packed as base64 bytes. */
export function encodeBlueprint(bp) {
  const facing = {};
  const bytes = new Uint8Array(bp.blocks.length * 4);
  bp.blocks.forEach(([x, y, z, id, face], i) => { if (face != null) facing[i] = face; bytes[i * 4] = x; bytes[i * 4 + 1] = y; bytes[i * 4 + 2] = z; bytes[i * 4 + 3] = id; });
  let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'ZCBP1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ name: bp.name, facing, w: bp.w, h: bp.h, d: bp.d, author: bp.author || '' })))) + ':' + btoa(bin);
}
export function decodeBlueprint(text) {
  const m = /ZCBP1:([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]*)/.exec(String(text || '').replace(/\s+/g, ''));
  if (!m) return null;
  try {
    const head = JSON.parse(decodeURIComponent(escape(atob(m[1])))), bin = atob(m[2]), blocks = [];
    if (![head.w, head.d, head.h].every(n => Number.isInteger(n) && n > 0 && n <= MAX_SIDE)) return null;
    for (let i = 0; i + 3 < bin.length; i += 4) {
      const b = [bin.charCodeAt(i), bin.charCodeAt(i + 1), bin.charCodeAt(i + 2), bin.charCodeAt(i + 3)];
      const face = head.facing?.[i / 4];
      if (Number.isInteger(face) && face >= 0 && face < 6) b.push(face);
      if (b[3] && BLOCKS[b[3]] && b[0] < head.w && b[2] < head.d && b[0] < MAX_SIDE && b[1] < head.h && b[2] < MAX_SIDE) blocks.push(b);
    }
    if (!blocks.length || blocks.length > MAX_BLOCKS) return null;
    return { name: String(head.name || 'Чертёж').slice(0, 40), w: head.w | 0, h: head.h | 0, d: head.d | 0, author: String(head.author || '').slice(0, 40), blocks };
  } catch (e) { return null; }
}
