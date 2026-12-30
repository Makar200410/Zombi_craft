import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { AirLightPass } from './AirLightPass.js';
import { CHUNK } from '../world/World.js';
import { QUALITY, isUltra, viewChunks, pixelRatioFor } from './quality.js';
import { Sky } from './Sky.js';
import { HAZE } from './FarTerrain.js';
import { worldUniforms } from './chunkMaterials.js';

// Sky color keyframes over timeOfDay (0 midnight, .25 sunrise, .5 noon, .75 sunset)
const KEYS = [
  { t: 0.00, top: 0x02040c, horizon: 0x0a1226, bottom: 0x020308, fog: 0x070b18, sun: 0x8899ff, amb: 0.16, sunI: 0.0, moonI: 0.22, cloud: 0x1a2030 },
  { t: 0.20, top: 0x07102a, horizon: 0x1d2446, bottom: 0x05060d, fog: 0x151a33, sun: 0xff9955, amb: 0.2, sunI: 0.0, moonI: 0.18, cloud: 0x2a2f45 },
  { t: 0.25, top: 0x3a5a9a, horizon: 0xf39a5a, bottom: 0x2a2030, fog: 0xc88a6a, sun: 0xffa060, amb: 0.45, sunI: 0.9, moonI: 0.0, cloud: 0xffc9a0 },
  { t: 0.32, top: 0x3d7fe0, horizon: 0xa8d0ff, bottom: 0x6a88a8, fog: 0xa9cdf5, sun: 0xfff0d8, amb: 0.8, sunI: 2.3, moonI: 0, cloud: 0xffffff },
  { t: 0.50, top: 0x2f78e8, horizon: 0xb6dcff, bottom: 0x7f9ab8, fog: 0xb4d6fb, sun: 0xfff6e8, amb: 0.9, sunI: 2.7, moonI: 0, cloud: 0xffffff },
  { t: 0.68, top: 0x3a76d8, horizon: 0xb0d2f5, bottom: 0x6a88a8, fog: 0xadcff3, sun: 0xffecd0, amb: 0.8, sunI: 2.3, moonI: 0, cloud: 0xffffff },
  { t: 0.75, top: 0x34427e, horizon: 0xff7a45, bottom: 0x2a1c28, fog: 0xc66a4e, sun: 0xff7a40, amb: 0.45, sunI: 0.9, moonI: 0, cloud: 0xff9a7a },
  { t: 0.80, top: 0x0a1030, horizon: 0x3a2a4a, bottom: 0x06060d, fog: 0x1c1a33, sun: 0xff6040, amb: 0.22, sunI: 0.0, moonI: 0.18, cloud: 0x2a2840 },
  { t: 1.00, top: 0x02040c, horizon: 0x0a1226, bottom: 0x020308, fog: 0x070b18, sun: 0x8899ff, amb: 0.16, sunI: 0.0, moonI: 0.22, cloud: 0x1a2030 },
];
const C = (h) => new THREE.Color(h);
const WHITE = new THREE.Color(0xffffff);
const KC = KEYS.map(k => ({ ...k, top: C(k.top), horizon: C(k.horizon), bottom: C(k.bottom), fog: C(k.fog), sun: C(k.sun), cloud: C(k.cloud) }));

export class Renderer {
  constructor(game, canvasParent = document.body) {
    this.game = game;
    const q = game.quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: q !== 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.id = 'game-canvas';
    canvasParent.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.08, 800);
    this.scene.fog = new THREE.Fog(0xb4d6fb, 40, this.fogFar);

    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x5b4a3a, 0.8);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff6e8, 2.5);
    const sc = this.sun.shadow.camera;
    sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.moon = new THREE.DirectionalLight(0x8fa8ff, 0.2);
    this.scene.add(this.moon, this.moon.target);

    // A single two-cascade atlas follows the sun by day and the moon at night.
    this.keyLight = new SunLight();
    this.keyLight.castShadow = true;
    const shadow = this.keyLight.shadow;
    shadow.camera.far = 120;
    shadow.normalBias = 0.04;
    shadow.bias = -0.00018;
    shadow.radius = 1.55;
    this.scene.add(this.keyLight);
    this.sky = new Sky(this.scene);
    this.shadowFocus = new THREE.Vector3();
    this.sunDir = new THREE.Vector3();
    this._c = {};
    for (const k of ['top', 'horizon', 'bottom', 'fog', 'sun', 'cloud']) this._c[k] = new THREE.Color();

    this.composer = null;
    this.renderScale = 1;
    this.setQuality(q);
    addEventListener('resize', () => this.resize());
    try { new ResizeObserver(() => this.resize()).observe(this.renderer.domElement); } catch (e) { /* old browsers */ }
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
  }
  get chunks() { return viewChunks(this.game.quality, this.game.settings?.viewChunks, this.game.isTouch); }
  get fogFar() { return CHUNK * this.chunks; }
  get domElement() { return this.renderer.domElement; }

  enableBloom(ultra) {
    const r = this.renderer;
    if (!r.extensions.has('EXT_color_buffer_float') && !r.extensions.has('EXT_color_buffer_half_float')) return;
    const gl = r.getContext();
    const samples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
    const size = r.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false });
    this.composer = new EffectComposer(r, rt);
    // Only the first buffer holds geometry. The two swapping passes (lighting and
    // output) restore this order every frame. Bloom only needs colour.
    const sceneTarget = this.composer.readBuffer;
    sceneTarget.depthBuffer = true;
    sceneTarget.samples = samples.find(n => n <= 4) || 0;
    if (ultra) sceneTarget.depthTexture = new THREE.DepthTexture(size.x, size.y);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Some Windows (Direct3D) drivers leave stray NaN/Inf pixels in the half-float scene buffer; the bloom
    // blur spreads each one into a black square. Scrub them before bloom sees the image.
    this.composer.addPass(ultra ? new AirLightPass(this) : new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
          gl_FragColor = clamp(c, 0.0, 32.0);
        }`,
    }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.35, 0.5, ultra ? 1.08 : 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  setQuality(q) {
    if (q === this._quality) { this.resize(); return; }
    this.game.quality = this._quality = q;
    const r = this.renderer, config = QUALITY[q], ultra = isUltra(q);
    this.sky.setQuality(q);
    r.shadowMap.enabled = config.shadow > 0;
    this.sun.visible = this.moon.visible = !ultra;
    this.keyLight.visible = ultra;
    for (const { shadow } of [this.sun, this.keyLight]) {
      shadow.map?.dispose();
      shadow.map = null;
    }
    if (ultra) {
      const size = Math.min(config.shadow, this.game.isTouch ? 2048 : Infinity, r.capabilities.maxTextureSize >> 1);
      this.keyLight.shadow.mapSize.set(size, size);
    } else if (config.shadow) this.sun.shadow.mapSize.set(config.shadow, config.shadow);

    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose();
      this.composer.dispose();
      this.composer = this.bloom = null;
    }
    if (config.bloom) this.enableBloom(ultra);
    this.scene.fog.far = this.fogFar;
    this.game.chunkRenderer?.setQuality(q);
    this.resize();
  }

  resize() {
    const q = this.game.quality;
    const dpr = window.devicePixelRatio || 1;
    const touch = this.game.isTouch;
    // size from the actual element box (falls back to the window); CSS keeps the canvas at 100% of the window,
    // so a missed resize event can never leave it stuck at an old, narrower width
    const el = this.renderer.domElement;
    const W = Math.max(1, Math.round(el.clientWidth || innerWidth)), H = Math.max(1, Math.round(el.clientHeight || innerHeight));
    const pr = pixelRatioFor(q, dpr, W, H, touch, this.renderScale);
    this._dpr = dpr;
    this._size = W + 'x' + H + '@' + pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(W, H);
    }
  }
  /** Cheap per-frame guard: resize if the canvas box changed without an event (window snapping, DPI change…). */
  checkSize() {
    const el = this.renderer.domElement;
    const W = Math.round(el.clientWidth || innerWidth), H = Math.round(el.clientHeight || innerHeight);
    const pr = this.renderer.getPixelRatio();
    // compare the real drawing buffer with the box it is shown in (catches any stale size)
    if (Math.abs(el.width - Math.floor(W * pr)) > 1 || Math.abs(el.height - Math.floor(H * pr)) > 1 || this._dpr !== (window.devicePixelRatio || 1)) {
      this._dpr = window.devicePixelRatio || 1;
      this.resize();
    }
  }

  /** Project a world position to CSS pixels. Returns null when behind the camera. */
  worldToScreen(v, out = { x: 0, y: 0 }) {
    const p = this._proj || (this._proj = new THREE.Vector3());
    p.copy(v).project(this.camera);
    if (p.z > 1 || p.z < -1) return null;
    out.x = (p.x * 0.5 + 0.5) * innerWidth; out.y = (-p.y * 0.5 + 0.5) * innerHeight;
    return out;
  }

  updateDayNight(dt) {
    const st = this.game.state;
    const t = st.timeOfDay;
    let i = 0; while (i < KC.length - 2 && KC[i + 1].t <= t) i++;
    const a = KC[i], b = KC[i + 1];
    const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const c = this._c;
    for (const k of ['top', 'horizon', 'bottom', 'fog', 'sun', 'cloud']) c[k].copy(a[k]).lerp(b[k], f);
    const night = st.nightFactor;
    if (this.keyLight.visible) {
      // Hold the warm colours of the low sun longer than the direct linear blend.
      const elevation = Math.sin((t - 0.25) * Math.PI * 2);
      const gold = 1 - THREE.MathUtils.smoothstep(elevation, .09, .52);
      c.sun.g *= 1 - gold * .34;
      c.sun.b *= 1 - gold * .71;
      c.cloud.b *= 1 - gold * (1 - night) * .35;
    }
    // weather: overcast sky turns grey, fog paints everything a misty white, lightning flashes the sky
    const W = this.game.weather;
    const cloud = W ? Math.max(0, (W.cloud - 0.35) / 0.65) : 0, fogW = W ? W.fog : 0, flash = W?.fx?.skyFlash || 0;
    const rain = cloud;
    if (cloud > 0 || fogW > 0) {
      const grey = this._grey || (this._grey = new THREE.Color());
      for (const k of ['top', 'horizon', 'fog', 'cloud']) {
        const l = c[k].r * 0.3 + c[k].g * 0.55 + c[k].b * 0.15;
        grey.setRGB(l * 0.82, l * 0.86, l * 0.93);
        c[k].lerp(grey, cloud * (k === 'cloud' ? 0.6 : 0.8));
      }
      if (fogW > 0) {
        const day = 1 - night * 0.85;
        grey.setRGB(0.62 * day + 0.03, 0.66 * day + 0.035, 0.7 * day + 0.05);
        for (const k of ['horizon', 'fog', 'top']) c[k].lerp(grey, fogW * (k === 'top' ? 0.45 : 0.85));
      }
      // storms are darker still
      const dark = 1 - (W.storm || 0) * 0.35 - cloud * 0.12;
      for (const k of ['top', 'horizon', 'fog', 'cloud']) c[k].multiplyScalar(dark);
    }
    if (flash > 0) {
      const fc = this._flashC || (this._flashC = new THREE.Color(0xc4ccff));
      for (const k of ['top', 'horizon', 'fog', 'cloud']) c[k].lerp(fc, Math.min(0.85, flash * 0.9));
    }
    // underground the sky is gone: dark fog (glowing red in the underworld) instead of the horizon colour
    const cave = this._caveFactor(dt);
    if (cave > 0.001) {
      const hell = this._hell || 0;
      const dark = this._caveC || (this._caveC = new THREE.Color());
      dark.setRGB(0.028 + hell * 0.12, 0.03 + hell * 0.03, 0.038 - hell * 0.02);
      for (const k of ['top', 'horizon', 'bottom', 'fog', 'cloud']) c[k].lerp(dark, cave);
    }
    const amb = a.amb + (b.amb - a.amb) * f, sunI = a.sunI + (b.sunI - a.sunI) * f, moonI = a.moonI + (b.moonI - a.moonI) * f;
    // sun travels east → west; tilt a bit so shadows are never perfectly axis aligned
    const ang = (t - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(ang), Math.sin(ang), 0.35).normalize();
    const focus = this.shadowFocus;
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 120);
    this.sun.target.position.copy(focus);
    this.sun.color.copy(c.sun);
    this.sun.intensity = sunI * (this.sunDir.y > 0 ? 1 : 0) * (1 - rain * 0.6) * (1 - fogW * 0.35);
    this.sun.castShadow = this.game.quality !== 'low' && this.sunDir.y > 0.05;
    this.moon.position.copy(focus).addScaledVector(this.sunDir, -120);
    this.moon.target.position.copy(focus);
    this.moon.intensity = moonI * (1 - rain * 0.5);
    this.hemi.intensity = amb * (1 - rain * 0.15) * (1 - (W?.storm || 0) * 0.3) + flash * 2.2;
    this.hemi.color.copy(c.horizon).lerp(WHITE, 0.4);
    this.hemi.groundColor.set(0x6b6656).multiplyScalar(0.45 + amb * 0.55);
    if (this.keyLight.visible) {
      const day = this.sunDir.y >= 0;
      const key = this.keyLight;
      key.position.copy(this.sunDir).multiplyScalar(day ? 1 : -1);
      key.color.copy(day ? this.sun.color : this.moon.color);
      key.intensity = day ? this.sun.intensity * 1.27 : this.moon.intensity * 1.85;
      key.intensity *= THREE.MathUtils.smoothstep(key.position.y, 0, .07);
      // Cool skylight in shade balances the warm direct and torch light.
      this.hemi.color.setRGB(0.59, 0.76, 1.0).lerp(c.horizon, .22);
      this.hemi.groundColor.setRGB(0.49, 0.4, 0.33);
      this.hemi.intensity *= 1.18 + .69 * night;
      worldUniforms.uSunDir.value.copy(this.sunDir);
      worldUniforms.uSunColor.value.copy(c.sun);
      worldUniforms.uSunPower.value = day ? key.intensity : 0;
      worldUniforms.uSkyTop.value.copy(c.top);
      worldUniforms.uHorizon.value.copy(c.horizon);
      worldUniforms.uOvercast.value = cloud;
      worldUniforms.uNight.value = night;
    }
    this.scene.fog.color.copy(c.fog);
    // anything not covered by geometry shows the horizon colour instead of black
    this.renderer.setClearColor(c.horizon, 1);
    // fog closes in a bit at night — spookier waves
    let fogFar = this.fogFar;
    if (this.game.mode === 'command') {
      // high strategy camera: push the fog out by the camera's distance to what it looks at
      const d = this.camera.position.distanceTo(this.shadowFocus);
      fogFar = Math.max(fogFar, d + 45);
    }
    if (cave > 0.001) fogFar = fogFar + (Math.min(fogFar, 72) - fogFar) * cave;
    // weather fog: rain shortens the view, real fog closes it right in (less so from the strategy camera)
    const fogK = this.game.mode === 'command' ? 0.45 : 1;
    this.scene.fog.near = (Math.min(30, fogFar * 0.45) - night * 10) * (1 - fogW * 0.8 * fogK);
    // viewFar: how far the real chunks reach (what the fog used to end at); chunk loading and culling use it
    this.viewFar = fogFar * (1 - night * 0.25) * (1 - rain * 0.25) * (1 - fogW * 0.62 * fogK);
    let far = this.viewFar;
    const ft = this.game.farTerrain;
    ft?.update(this.viewFar, cave);
    if (ft?.active) {
      // the horizon is drawn: a long haze instead of the wall of fog; real fog and caves still close it in
      const haze = HAZE[ft.quality] * (1 - night * 0.3) * (1 - rain * 0.45);
      far = haze + (far - haze) * Math.max(cave, Math.min(1, fogW * 1.3));
      this.scene.fog.near = Math.max(this.scene.fog.near, far * 0.04);
    }
    // In clear daylight only fade the outer edge of the rendered world.
    // Retain the close fog in caves and blend back to night at dusk.
    const clearDay = THREE.MathUtils.smoothstep(t, .25, .30) * (1 - THREE.MathUtils.smoothstep(t, .78, .82));
    this.scene.fog.near = THREE.MathUtils.lerp(this.scene.fog.near, far * .82, clearDay * (1 - cave));
    this.scene.fog.far = far;
    const camFar = ft?.active ? HAZE[ft.quality] + 100 : 800;
    if (this.camera.far !== camFar) { this.camera.far = camFar; this.camera.updateProjectionMatrix(); }
    worldUniforms.uVibrance.value = THREE.MathUtils.clamp(Number(this.game.settings?.saturation) || 1, .8, 2.4);
    worldUniforms.uSkyLight.value = 1 - night * 0.7;
    worldUniforms.uBlockLightStrength.value = 1.1 + night * 0.6;
    this.renderer.toneMappingExposure = 1.0 + night * 0.25;
    worldUniforms.uSea.value = this.game.world?.sea ?? 20;
    const format = this.game.world?.format ?? 1;
    worldUniforms.uMountainBelts.value = format >= 9;
    worldUniforms.uSnowLine.value = format >= 9 ? 116 : format >= 7 ? 45 : 32;
    this.sky.baseY = (this.game.world?.sea ?? 20) - 20;      // cloud decks sit at the same height above the sea in every world
    this.sky.update(dt, this.camera.position, this.sunDir, c, night, this.game.time, W);
    if (this.sky.ultra) {
      const clouds = this.sky.atmosphere.uniforms;
      const drift = clouds.uDrift.value;
      worldUniforms.uCloudNoise.value = clouds.uNoise.value;
      worldUniforms.uCloudColor.value.copy(clouds.uCloud.value);
      worldUniforms.uCloudDeck.value.set(drift.x, drift.y, this.camera.position.y + clouds.uHeight.value, clouds.uCover.value);
    }
    this.sky.group.visible = cave < 0.95;
    worldUniforms.uLamp.value = this.keyLight.visible ? this._lamp : cave;
    if (worldUniforms.uLamp.value > 0) worldUniforms.uLampPos.value.copy(this.camera.position);
    if (this.keyLight.visible) {
      worldUniforms.uBlockLightColor.value.setRGB(1.0, 0.61, 0.31);
      worldUniforms.uBlockLightStrength.value = .86 + night * .42;
      this.renderer.toneMappingExposure = 1.07 + night * .16;
    } else worldUniforms.uBlockLightColor.value.setRGB(1.0, 0.72, 0.42);
    if (this.bloom) this.bloom.strength = this.keyLight.visible ? .31 + night * .13 : .25 + night * .35;
  }

  /** 0 on the surface … 1 deep underground (eased), from how far the camera is below the ground of its column. */
  _caveFactor(dt) {
    const w = this.game.world, cam = this.camera.position;
    let target = 0, hell = 0, entrance = 0;
    if (w && this.game.mode !== 'command') {
      const x = Math.floor(cam.x), z = Math.floor(cam.z);
      if (x >= 0 && z >= 0 && x < w.size && z < w.size) {
        const depth = w.heightAt(x, z) - cam.y;
        target = Math.min(1, Math.max(0, (depth - 5) / 10));
        // The lamp comes on in shallow tunnels before the sky fades.
        // Daylight in open pits and buildings above ground keep it off.
        if (this.keyLight.visible && depth > 0 && depth < 15) {
          const sky = w.getLight(x, Math.floor(cam.y), z) >> 4;
          entrance = THREE.MathUtils.smoothstep(depth, 0, 6) * (1 - THREE.MathUtils.smoothstep(sky, 1, 11));
        }
        if (w.format >= 3 && cam.y < 92) hell = 1;
      }
    }
    const k = Math.min(1, dt * 1.5);
    this._cave = (this._cave || 0) + (target - (this._cave || 0)) * k;
    this._hell = (this._hell || 0) + (hell - (this._hell || 0)) * k;
    this._lamp = THREE.MathUtils.lerp(this._lamp || 0, Math.max(entrance, target), Math.min(1, dt * 6));
    if (this._lamp < .001) this._lamp = 0;
    return this._cave;
  }

  render(dt) {
    this.checkSize();
    worldUniforms.uTime.value = this.game.time;
    this.updateDayNight(dt);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}
