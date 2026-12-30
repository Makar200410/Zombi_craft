import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const vertexShader = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const depth = /* glsl */`
  uniform highp sampler2D tDepth;
  uniform vec2 uNearFar, uTan;
  varying vec2 vUv;
  float distanceAt(vec2 uv) {
    float z = texture2D(tDepth, uv).x;
    return uNearFar.x * uNearFar.y / (uNearFar.y * (1.0 - z) + uNearFar.x * z);
  }
  vec3 rayAt(vec2 uv) {
    return vec3((uv * 2.0 - 1.0) * uTan, -1.0);
  }
`;

// The first cascade covers the first 32 blocks of view depth. Integrate only
// inside it so a ray cannot leak into the neighbouring tile of the shadow atlas.
const gather = /* glsl */`
  ${depth}
  uniform highp sampler2DShadow tSun;
  uniform mat4 uViewToShadow;

  float lightPath(vec3 ray, float z, float jitter) {
    float extent = min(30.0, z);
    vec3 stepV = mat3(uViewToShadow) * ray * (extent / 20.0);
    vec3 p = uViewToShadow[3].xyz + stepV * jitter;
    float sum = 0.0;
    for (int i = 0; i < 20; ++i) {
      sum += texture(tSun, p);
      p += stepV;
    }
    return sum * extent / 600.0;
  }

  // Occlusion in a one-block neighbourhood. Choose the nearer depth difference
  // on each axis so silhouettes don't tip the reconstructed normal into the sky.
  vec3 delta(vec2 offset, vec3 p) {
    vec3 a = rayAt(vUv + offset) * distanceAt(vUv + offset) - p;
    vec3 b = p - rayAt(vUv - offset) * distanceAt(vUv - offset);
    return abs(a.z) < abs(b.z) ? a : b;
  }
  float contact(vec3 p, float jitter) {
    vec2 pixel = 1.0 / vec2(textureSize(tDepth, 0));
    vec3 n = normalize(cross(delta(vec2(pixel.x, 0), p), delta(vec2(0, pixel.y), p)));
    vec2 dir = vec2(cos(6.283 * jitter), sin(6.283 * jitter));
    vec2 radius = 0.5 * min(0.98 / -p.z, 0.22) / uTan;
    float ao = 0.0;
    for (int i = 0; i < 12; ++i) {
      vec2 uv = vUv + dir * radius * ((float(i) + 0.7) / 12.0);
      vec3 v = rayAt(uv) * distanceAt(uv) - p;
      float d = max(0.001, length(v));
      ao += max(0.0, dot(n, v) / d - 0.09) * (1.0 - smoothstep(0.15, 1.2, d));
      dir = mat2(-0.73737, 0.67549, -0.67549, -0.73737) * dir;
    }
    return min(0.52, ao * 0.14);
  }
  void main() {
    vec3 ray = rayAt(vUv);
    float z = distanceAt(vUv);
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float ao = z > 0.15 && z < 48.0 ? contact(ray * z, jitter) : 0.0;
    gl_FragColor = vec4(ao, lightPath(ray, z, jitter), z, 1.0);
  }
`;

const composite = /* glsl */`
  ${depth}
  uniform sampler2D tDiffuse, tField;
  uniform vec3 uSource, uRadiance, uMist;
  uniform float uDay, uSurface;
  uniform mat4 uViewToWorld;
  uniform sampler2D tCloud;
  uniform float uSea, uDrift, uWeather;
  vec2 field(float z) {
    // Bilateral upsampling keeps foreground edges clear of distant haze.
    vec2 size = vec2(textureSize(tField, 0));
    vec2 cell = vUv * size - 0.5;
    vec3 result = vec3(0.0);
    for (int i = 0; i < 4; ++i) {
      vec2 corner = vec2(i % 2, i / 2);
      vec3 val = texture2D(tField, (floor(cell) + corner + 0.5) / size).rgb;
      vec2 w = 1.0 - abs(fract(cell) - corner);
      float weight = (w.x * w.y + .06) / (1.0 + abs(z - val.z) * 32.0 / (1.0 + z));
      result += vec3(val.xy, 1.0) * weight;
    }
    return result.xy / max(0.00001, result.z);
  }
  void main() {
    vec3 rgb = texture2D(tDiffuse, vUv).rgb;
    float z = distanceAt(vUv);
    vec3 ray = rayAt(vUv);
    if (z > .15) {
      vec2 light = field(z);
      rgb *= 1.0 - light.x;
      float front = clamp(dot(normalize(ray), uSource), 0.0, 1.0);
      if (z < uNearFar.y * .999) {
        float dist = length(ray) * z;
        // Reconstruct world height from depth for both the playable chunks and
        // the far mesh. Cool haze settles in low passes and thins over crests.
        float haze = 1.0 - exp(-max(0.0, dist - 12.0) * .00083);
        if (uWeather > .001 && dist > 40.0 && uSurface > .01) {
          vec3 p = (uViewToWorld * vec4(ray * z, 1.)).xyz;
          vec2 uv = (p.xz - vec2(uDrift, .35 * uDrift)) / 620.;
          float drift = texture2D(tCloud, uv).r - .5;
          float banks = texture2D(tCloud, uv * 2.8 + p.y * .002).r - .5;
          float altitude = p.y - uSea - 12. - 34. * drift - 14. * banks;
          float valley = exp(-.0038 * altitude * altitude);
          float mist = valley * smoothstep(44., 168., dist) * (.21 + .22 * uWeather);
          vec3 cool = mix(vec3(.56,.73,.92), vec3(1.11,1.01,.87), pow(front, 6.));
          rgb = mix(rgb, uMist * cool, mist * uSurface * uWeather);
          haze *= mix(.72, 1.03, smoothstep(140., 700., dist));
        }
        rgb = mix(rgb, uMist, haze * .74 * uSurface * uWeather);
        // Cool suspended dust separates distant galleries from the lamp's
        // pool of light. Fade to the red fog already used in the underworld.
        if (uSurface < .99 && dist > 3.) {
          float depth = 1. - exp(-.055 * (dist - 3.));
          vec3 dust = mix(vec3(.020, .045, .070), vec3(.148, .060, .018),
            smoothstep(.01, .13, uMist.r - uMist.b));
          rgb = mix(rgb, dust, depth * .47 * (1. - uSurface));
        }
      }
      // Forward scattering is strongest at grazing angles, looking into the sun.
      rgb += uRadiance * light.y * (.003 + .055 * pow(front, 7.0) + .096 * pow(front, 40.0));
    }
    // Lift deep shaded colours slightly before the filmic shoulder. Preserve black.
    float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb += sqrt(max(rgb, vec3(0.0))) * vec3(.038, .052, .079) * (1.0 - smoothstep(.0, .3, luma)) * uDay;
    rgb = mix(vec3(luma), rgb, .99);
    // A very soft edge falloff leaves the HUD, drawn separately, untouched.
    vec2 edge = vUv * 2.0 - 1.0;
    rgb *= 1.0 - 0.075 * smoothstep(0.42, 1.9, dot(edge, edge));
    // Prevent an invalid HDR sample spreading to its neighbours through bloom.
    if (any(isnan(rgb)) || any(isinf(rgb))) rgb = vec3(0.0);
    gl_FragColor = vec4(clamp(rgb, 0.0, 32.0), 1.0);
  }
`;

/** A half-resolution lighting buffer reuses the scene depth and the sun's shadow
 * texture. No second geometry pass, even with animated or cutout meshes. */
export class AirLightPass extends ShaderPass {
  constructor(view) {
    super({
      vertexShader, fragmentShader: composite,
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null }, tField: { value: null },
        uTan: { value: new THREE.Vector2() }, uNearFar: { value: new THREE.Vector2() },
        uSource: { value: new THREE.Vector3() }, uRadiance: { value: new THREE.Color() },
        uViewToWorld: { value: new THREE.Matrix4() }, tCloud: { value: null },
        uSea: { value: 0 }, uDrift: { value: 0 }, uWeather: { value: 0 },
        uMist: { value: new THREE.Color() }, uSurface: { value: 1 }, uDay: { value: 1 },
      },
    });
    this.view = view;
    this.field = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.uniforms.tField.value = this.field.texture;
    this.gather = new ShaderPass(new THREE.ShaderMaterial({
      vertexShader, fragmentShader: gather, depthTest: false, depthWrite: false,
      uniforms: {
        tDepth: this.uniforms.tDepth, uNearFar: this.uniforms.uNearFar, uTan: this.uniforms.uTan,
        tSun: { value: null }, uViewToShadow: { value: new THREE.Matrix4() },
      },
    }));
  }
  setSize(w, h) {
    this.field.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
  }
  render(renderer, write, read) {
    const { camera, keyLight, scene, game } = this.view;
    const u = this.uniforms, g = this.gather.uniforms;
    u.tDepth.value = read.depthTexture;
    u.uNearFar.value.set(camera.near, camera.far);
    const proj = camera.projectionMatrixInverse.elements;
    u.uTan.value.set(proj[0], proj[5]);
    u.uViewToWorld.value.copy(camera.matrixWorld);
    u.tCloud.value = this.view.sky.atmosphere.uniforms.uNoise.value;
    u.uSea.value = game.world?.sea ?? 20;
    u.uDrift.value = game.time * .51;
    u.uWeather.value = Math.min(1, (game.weather?.fog || 0) * 3);
    u.uMist.value.copy(scene.fog.color);
    u.uSurface.value = 1 - this.view._cave;
    u.uDay.value = 1 - game.state.nightFactor * .55;
    u.uSource.value.copy(keyLight.position).transformDirection(camera.matrixWorldInverse);
    const grazing = 1 - Math.min(1, keyLight.position.y * 1.8);
    const clear = 1 - (game.weather?.cloud || 0) * .75;
    u.uRadiance.value.copy(keyLight.color);
    if (this.view.sunDir.y > 0) u.uRadiance.value.multiply(new THREE.Color(1.0, 0.76, 0.48));
    u.uRadiance.value.multiplyScalar(keyLight.intensity * (.43 + grazing) * clear * u.uSurface.value);
    g.tSun.value = keyLight.shadow.map.depthTexture;
    g.uViewToShadow.value.multiplyMatrices(keyLight.shadow.getMatrix(0), camera.matrixWorld);
    this.gather.render(renderer, this.field, read);
    super.render(renderer, write, read);
  }
  dispose() {
    this.field.dispose();
    this.gather.dispose();
    super.dispose();
  }
}
