import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

// Bake six octaves of periodic value noise once. A single filtered lookup per sample
// then gives the height field, including the fine wisps at the edge of each bank.
function cloudNoise() {
  const random = mulberry32(391), size = 256;
  const sum = new Float32Array(size * size);
  const fade = x => x * x * (3 - 2 * x);
  const lerp = (a, b, f) => a + (b - a) * f;
  let weight = 1, total = 0;
  for (let n = 8; n <= size; n *= 2) {
    const lattice = Float32Array.from({ length: n * n }, random);
    for (let y = 0; y < size; y++) {
      const v = y * n / size, j = Math.floor(v), fy = fade(v - j);
      const row = j * n, next = ((j + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const u = x * n / size, i = Math.floor(u), fx = fade(u - i), right = (i + 1) % n;
        const a = lerp(lattice[row + i], lattice[row + right], fx);
        const b = lerp(lattice[next + i], lattice[next + right], fx);
        sum[y * size + x] += weight * lerp(a, b, fy);
      }
    }
    total += weight;
    weight *= 0.67;
  }
  const pixels = Uint8Array.from(sum, x => Math.round(x * 255 / total));
  const tex = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createAtmosphere(sky) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sky, uNoise: { value: cloudNoise() }, uCloud: { value: new THREE.Color() },
      uHeight: { value: 108 }, uCover: { value: 0.1 }, uDrift: { value: new THREE.Vector4() },
    },
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uHorizon, uBottom, uSunDir, uSunColor, uCloud;
      uniform float uNight, uTime, uOvercast, uCover, uHeight;
      uniform vec4 uDrift;
      uniform sampler2D uNoise;

      vec3 hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.xxy + q.yzz) * q.zyx);
      }

      vec3 stars(vec3 d) {
        // Stereographic projection keeps the constellations fixed without a polar seam.
        vec2 uv = d.xz / (1.0 + d.y);
        vec2 grid = uv * 120.0;
        vec3 seed = hash(floor(grid));
        vec2 dist = abs(fract(grid) - .2 - .6 * seed.xy);
        float mag = smoothstep(.944, 1.0, seed.z);
        float core = 1.0 - smoothstep(.015, .08 + mag * .08, length(dist));
        float twinkle = .82 + .18 * sin(uTime * 1.9 + seed.x * 51.0);
        vec3 tint = mix(vec3(.48, .69, 1.0), vec3(1.0, .84, .63), seed.y);
        float dust = texture2D(uNoise, uv * vec2(.75, 1.8)).r;
        float band = dot(d, vec3(.35, .52, .78));
        vec3 nebula = vec3(.065, .056, .15) * exp(-26.0 * band * band) * smoothstep(.28, .78, dust);
        return nebula + tint * core * mag * twinkle;
      }

      vec3 clouds(vec3 sky, vec3 d, float sunset, float sd) {
        vec2 ray = d.xz * inversesqrt(d.y * d.y + .006);
        // A second, thinner ice cloud layer at a higher altitude, with its own parallax.
        vec2 high = (cameraPosition.xz - uDrift.zw + ray * (uHeight + 104.0)) * vec2(.0008, .0027);
        float veil = smoothstep(.52, .78, texture2D(uNoise, high).r);
        vec3 background = mix(sky, uCloud, .27 * veil * smoothstep(.02, .3, d.y));

        // Integrate a shallow volume front-to-back. A second sample towards the
        // light estimates how much of each slice is shadowed by the neighbouring tower.
        vec2 base = cameraPosition.xz - uDrift.xy + ray * uHeight;
        vec2 light = uSunDir.xz * (1.0 - 2.0 * uNight) * 22.0;
        float threshold = .59 - .29 * uCover;
        float voxel = smoothstep(.1, .53, d.y);
        // Compress the path at grazing angles, so samples still overlap at the horizon.
        vec2 span = mix(d.xz, ray, .12) * 18.0;
        float beam = pow(max(0.0, sd), 10.0) * (1.0 - uOvercast);
        vec3 shade = mix(uTop * .78, uCloud, .21) * mix(.85, .38, uOvercast);
        vec3 lit = uCloud * (1.31 + .37 * sunset - .59 * uOvercast);
        vec3 silver = uSunColor * (1.0 - uNight) * beam;
        vec3 color = vec3(0.0);
        float transmission = 1.0;
        for (int i = 0; i < 8; ++i) {
          float h = float(i) / 7.0;
          vec2 p = (base + span * h) / 1024.0;
          // Gently step the texture filter nearby to echo the blocks below.
          vec2 cells = p * 256.0 - .5;
          vec2 stepped = (floor(cells) + .5 + smoothstep(.12, .88, fract(cells))) / 256.0;
          float density = texture2D(uNoise, mix(p, stepped, voxel)).r;
          float profile = threshold + .21 * (h - .31) * (h - .31);
          float alpha = .76 * smoothstep(profile - .027, profile + .065, density);
          float shadow = texture2D(uNoise, p + light / 1024.0).r;
          float edge = 1.0 - smoothstep(.44, .69, shadow - h * .12);
          float glow = (1.0 - alpha) * .21 + edge * .79;
          vec3 slice = mix(shade, lit, glow) + silver * glow * glow * 2.4;
          color += transmission * alpha * slice;
          transmission *= 1.0 - alpha;
        }
        float visibility = smoothstep(.027, .195, d.y) * .72 + smoothstep(.0, .51, d.y) * .28;
        return mix(background, color + transmission * background, visibility);
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y, sd = clamp(dot(d, uSunDir), -1.0, 1.0);
        float clear = 1.0 - uOvercast;
        float sunset = (1.0 - smoothstep(.03, .48, abs(uSunDir.y))) * smoothstep(-.29, -.06, uSunDir.y) * clear;
        vec3 zenith = uTop * mix(vec3(.31, .73, 1.0), vec3(1.0), uOvercast);
        vec3 col = mix(uHorizon, zenith, smoothstep(0.0, .80, sqrt(max(h, 0.0))));
        col = mix(col, uBottom, smoothstep(.0, .32, -h));
        // Amber and rose around the setting sun, blue-violet on the opposite horizon.
        float towards = .5 + .5 * sd;
        vec3 blush = mix(vec3(.30, .14, .55), vec3(1.35, .27, .058), towards * towards);
        col = mix(col, blush, sunset * .59 * smoothstep(.0, .15, h) * (1.0 - smoothstep(.15, .64, h)));
        if (h > 0.0 && uNight > 0.0) {
          col += stars(d) * uNight * uNight * clear * smoothstep(.02, .23, h);
        }
        // Keep the square silhouettes legible through the soft scattering halos.
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir));
        vec2 uv = vec2(dot(d, right), dot(d, cross(uSunDir, right)));
        float r = max(abs(uv.x), abs(uv.y));
        float exposure = clear * smoothstep(-.045, .06, h);
        if (sd > 0.0) {
          float a = 1.0 - sd;
          float halo = .20 * exp(-6.0 * a) + .45 * exp(-54.0 * a) + 1.32 * exp(-300.0 * a);
          float disc = 1.0 - smoothstep(.049, .052, r);
          col += (uSunColor * halo + vec3(3.8, 3., 1.7) * disc) * exposure * (1.0 - uNight);
        } else {
          float a = 1.0 + sd;
          float halo = .065 * exp(-11.0 * a) + .25 * exp(-146.0 * a);
          float crater = hash(floor(uv * 168.0)).z;
          float disc = (1.0 - smoothstep(.041, .043, r)) * (.92 + .50 * step(.33, crater));
          col += vec3(.54, .74, 1.0) * (halo + disc) * exposure * uNight;
        }
        if (h > 0.0) col = clouds(col, d, sunset, sd);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
