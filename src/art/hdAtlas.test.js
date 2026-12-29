import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAtlasCanvas, FACE, GUT } from './textures.js';
import { hdAtlas } from './hdAtlas.js';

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
      if (name === 'stone') {
        assert.equal(pixels[start - GUT], pixels[start + FACE - GUT]);
        assert.equal(pixels[start - width], pixels[start + (FACE - 1) * width]);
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
