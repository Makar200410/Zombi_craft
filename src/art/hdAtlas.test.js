import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAtlasCanvas, FACE, GUT, getTilePx } from './textures.js';
import { hdAtlas } from './hdAtlas.js';
import { BIOME_BLOCKS, BLOCKS } from '../core/blocks.js';

test('each biome has a distinct mineable deposit with a painted, opaque icon', () => {
  const icons = new Set();
  assert.equal(BIOME_BLOCKS.length, 10);
  BIOME_BLOCKS.forEach((id, biome) => {
    assert.equal(id, 143 + biome);
    const block = BLOCKS[id];
    assert.ok(block.solid && !block.placeable && Number.isFinite(block.hardness));
    assert.ok(Object.values(block.drop).some(n => n > 0));
    const { d } = getTilePx(block.tiles.side);
    for (let i = 3; i < d.length; i += 4) assert.equal(d[i], 255);
    assert.ok(new Set(new Uint32Array(d.buffer)).size > 32, block.name);
    icons.add(d.join(','));
  });
  assert.equal(icons.size, BIOME_BLOCKS.length);
});

test('Ultra colour and normal maps use the same face UVs and gutters as the base atlas', t => {
  // Exercise the real CPU atlas generators without a WebGL context.
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData(image) { this.pixels = new Uint32Array(image.data.buffer); },
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });

  const { size, rects } = buildAtlasCanvas();
  const { color, normals } = hdAtlas();
  // Keep the base atlas on the original mobile texture budget.
  assert.ok(size <= 2048);
  const deposits = new Set(BIOME_BLOCKS.map(id => BLOCKS[id].tiles.side));
  for (const map of [color, normals]) {
    const { width, height, data } = map.image;
    assert.equal(width, size);
    assert.equal(height * map.repeat.y, size);
    const pixels = new Uint32Array(data.buffer);
    for (const [name, rect] of rects) {
      const [x, y, right, bottom] = rect.map(v => v * size);
      assert.equal(right - x, FACE, name);
      assert.equal(bottom - y, FACE, name);
      assert.ok(x >= GUT && y >= GUT && right + GUT <= width && bottom + GUT <= height, name);
      const start = y * width + x;
      if (name === 'stone' || deposits.has(name)) {
        assert.equal(pixels[start - GUT], pixels[start + FACE - GUT]);
        assert.equal(pixels[start - width], pixels[start + (FACE - 1) * width]);
      }
      if (deposits.has(name)) {
        const row = pixels.subarray(start, start + FACE);
        assert.ok(new Set(row).size > 24, name);
        if (map === color) assert.deepEqual(row, ctx.pixels.subarray(start, start + FACE));
        if (map === normals && name === 'honey_amber') {
          let min = 255, max = 0;
          for (let v = 0; v < FACE; v++) for (let u = 0; u < FACE; u++) {
            const gloss = data[(start + v * width + u) * 4 + 3];
            min = Math.min(min, gloss); max = Math.max(max, gloss);
          }
          assert.ok(max - min > 120);
        }
      }
      if (name === 'torch' && map === color) {
        // Authored sprites must remain aligned, including their transparent pixels.
        for (let i = start; i < start + FACE * width; i += width) {
          assert.deepEqual(pixels.subarray(i, i + FACE), ctx.pixels.subarray(i, i + FACE));
        }
      }
    }
  }
});
