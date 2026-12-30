import { isUltra } from './quality.js';
import * as THREE from 'three';
import { hdAtlas } from '../art/hdAtlas.js';
import { alpineColour, detailNormal, localLight, minerLamp, rockStrata, sampleAtlas, surfaceLighting, vegetationTint } from './ultraSurface.js';
import { waterLighting, waterPars } from './ultraWater.js';

// Shared uniforms driven by the Renderer every frame.
export const worldUniforms = {
  uVibrance: { value: 1 },
  uSunDir: { value: new THREE.Vector3() },
  uSunColor: { value: new THREE.Color() },
  uSunPower: { value: 0 },
  uHorizon: { value: new THREE.Color() },
  uSkyTop: { value: new THREE.Color() },
  uSea: { value: 320 }, uSnowLine: { value: 45 }, uMountainBelts: { value: false },
  uCloudNoise: { value: null },
  uReflectLand: { value: null },
  uReflectGrid: { value: new THREE.Vector3() },  // centre XZ and inverse texture span
  uCloudColor: { value: new THREE.Color() },
  uCloudDeck: { value: new THREE.Vector4() },  // wind offset x,z, world height, cover
  uOvercast: { value: 0 },
  uNight: { value: 0 },
  uRain: { value: 0 },
  uTime: { value: 0 },
  uSkyLight: { value: 1 },          // multiplier for skylight-lit areas (1 day, ~0.25 night)
  uBlockLightColor: { value: new THREE.Color(1.0, 0.72, 0.42) },
  uBlockLightStrength: { value: 1.6 },
  uWind: { value: 1 },
  uWet: { value: 0 },               // 0..1 rain-soaked ground (darker, cooler)
  uSnowCover: { value: 0 },         // 0..1 snow settled on surfaces open to the sky
  uLampPos: { value: new THREE.Vector3() },   // the player's miner's lamp underground
  uLamp: { value: 0 },              // 0..1 its strength (0 on the surface)
};

const wind = `float sw = light.w > 0. && light.w < 1.5 ? light.w : 0.0;
float ph = position.x * 0.7 + position.z * 0.9;
transformed.x += sin(uTime * 1.7 + ph) * 0.06 * sw * uWind;
transformed.z += cos(uTime * 1.3 + ph * 1.3) * 0.05 * sw * uWind;`;

/**
 * Patches a Lambert material so that it uses the per-vertex `light` attribute:
 *   x = ambient occlusion (0..1), y = sky light (0..1), z = block light (0..1),
 *   w = 0..1 wind sway weight, or 2 = self-emissive (glowing block)
 */
function patch(mat, { sway = false, water = false } = {}) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, worldUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 light;
varying vec4 vLight;
varying float vUp;
varying vec3 vPos;
uniform float uTime;
uniform float uWind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vLight = light;
vUp = normal.y;
vPos = position;
${sway ? wind : ''}
${water ? `
if (normal.y > 0.5) transformed.y += (sin(uTime * 1.6 + position.x * 0.9) * 0.03 + cos(uTime * 1.2 + position.z * 1.1) * 0.03) - 0.04;` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vLight;
varying float vUp;
varying vec3 vPos;
uniform vec3 uLampPos;
uniform float uLamp, uVibrance;
uniform float uWet;
uniform float uSnowCover;
uniform float uSkyLight;
uniform vec3 uBlockLightColor;
uniform float uBlockLightStrength;
uniform float uTime;
#ifdef ULTRA
uniform vec3 uSunDir, uSunColor, uHorizon, uSkyTop;
uniform float uSunPower, uNight, uOvercast, uRain;
uniform vec4 uCloudDeck;
${alpineColour}
${water ? waterPars : ''}
#endif`)
      .replace('#include <normal_fragment_maps>', `#ifdef USE_NORMALMAP
${detailNormal}
#else
#include <normal_fragment_maps>
#endif`)
      .replace('#include <map_fragment>', `#ifdef ULTRA
${sampleAtlas}
#else
#include <map_fragment>
#endif
${water ? `
if (vLight.w > 0.35 && vLight.w < 1.45) {
  // the current (Minecraft's flowing water): bright ripples sliding along the flow, falling down waterfalls
  float a = vLight.x * 6.2831853;
  vec2 fd = vec2(cos(a), sin(a));
  bool pour = vLight.w > 1.35 || vUp < 0.5;
  float ph = pour ? (vPos.y * 2.6 + uTime * 6.0 + dot(vPos.xz, vec2(1.7, 2.3))) : (dot(vPos.xz, fd) * 2.6 - uTime * 3.4 + dot(vPos.xz, vec2(-fd.y, fd.x)) * 0.6);
  float r = sin(ph) * 0.5 + 0.5;
  float s = pour ? 1.0 : clamp(vLight.w - 0.4, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 + 0.28 * s * (r * r - 0.3);
  diffuseColor.a = min(1.0, diffuseColor.a + 0.06 * s);
}` : `
  // weather on surfaces open to the sky (sky light ~1): wet = darker and a bit cooler, snow on top faces
  float open = smoothstep(0.82, 0.97, vLight.y);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.7, 0.73, 0.79), uWet * open);
  #ifdef ULTRA
    ${vegetationTint}
    #ifdef USE_NORMALMAP
      ${rockStrata}
      // Match the outlying terrain to the same rock and snow fields as the horizon.
      if (abs(vLight.w + 1.) < .1 && vPos.y > uSea + 14.) {
        float fade = smoothstep(38., 102., vViewPosition.z);
        vec3 strata = ridgeColour(diffuseColor.rgb, vPos, vUp);
        diffuseColor.rgb = mix(diffuseColor.rgb, strata, fade);
      }
    #endif
    // Amber light along the thin upper edges of blades and fronds.
    #ifdef VOXEL_PLANT
      diffuseColor.rgb *= mix(vec3(1.), vec3(1.24, 1.12, .93),
        open * smoothstep(.12,.75,vLight.w) * green);
    #endif
  #endif
  // Saturate the pigment before lighting, preserving neutral snow, specular
  // highlights and the darkness of caves. Boost lime tips in the high range.
  float vivid = uVibrance - 1.;
  vec3 base = diffuseColor.rgb;
  float peak = max(max(base.r, base.g), base.b);
  float chroma = peak - min(min(base.r, base.g), base.b);
  float lime = smoothstep(.0, .07, base.g - max(base.r, base.b));
  float amount = vivid * smoothstep(.006, .06, chroma);
  vec3 enhanced = base * (1. + amount * (1.18 * base / max(.01, peak) - .54));
  enhanced.g += amount * lime * base.g * .68;
  enhanced.r += amount * lime * base.g * .13;
  diffuseColor.rgb = min(vec3(1.), enhanced);
  float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  float snow = uSnowCover * open * smoothstep(0.55, 0.9, vUp) * (vLight.w > 1.5 ? 0.0 : 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96) * (0.9 + lum * 0.25), clamp(snow * 1.15, 0.0, 0.92));
`}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{
  float ao = ${water ? '1.0' : 'vLight.x'};
  float sky = vLight.y * vLight.y;               // perceptual falloff
  float blk = pow(vLight.z, 1.6);
  float skyVis = sky * uSkyLight;
  #ifdef ULTRA
    // Project the atmosphere's moving cloud deck along the sun. Filtering
    // softens its penumbra and leaves indirect skylight in shaded clearings.
    vec2 slope = uSunDir.xz * inversesqrt(uSunDir.y * uSunDir.y + .006);
    vec2 shadeUV = (vPos.xz - uCloudDeck.xy + slope * (uCloudDeck.z - vPos.y)) * (1.48 / 1024.);
    float shade = smoothstep(.51, .69, texture2D(uCloudNoise, shadeUV).r + .263 * uCloudDeck.w);
    reflectedLight.directDiffuse *= 1. - .36 * shade * smoothstep(.03, .33, uSunDir.y);
    if (vLight.w < -.5 && vLight.w > -1.5) {
      float farSlope = smoothstep(36., 112., vViewPosition.z);
      ao = mix(ao, 1., farSlope * .85);
      sky = mix(sky, smoothstep(.04, .68, sky), farSlope);
    }
    // Localise the orange pools of torch light, keeping moonlit areas cool.
    blk *= mix(1.0, pow(max(vLight.z, 0.0), 1.15), sky);
  #endif
  #ifdef USE_NORMALMAP
    ${localLight}
  #endif
  reflectedLight.directDiffuse *= sky * ao;
  reflectedLight.indirectDiffuse *= (0.08 + 0.92 * sky) * ao;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uBlockLightColor * blk * uBlockLightStrength * ao * (1.0 - 0.55 * skyVis);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.03 * ao;    // cave minimum so it's never pitch black
  if (uLamp > 0.0 && vViewPosition.z < 15.) {
    // the miner's lamp: a soft warm light around the player in caves
    float ld = distance(vPos, uLampPos);
    float lk = clamp(1.0 - ld / 15.0, 0.0, 1.0);
    #ifdef USE_NORMALMAP
      ${minerLamp}
    #else
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * lk * lk * uLamp * 0.75 * ao * (1.0 - sky);
    #endif
  }
  if (vLight.w > 1.5) {
    float emission = .9;
    #ifdef ULTRA
      // Bloom only on the luminous inlays and the hot centres of flames.
      emission += 1.25 * smoothstep(.35, .91, dot(diffuseColor.rgb, vec3(.30,.59,.11)));
    #endif
    totalEmissiveRadiance += diffuseColor.rgb * emission;
  }
  // foliage translucency: light scattering through leaves so canopies don't turn black in their own shadow
  #if defined(VOXEL_PLANT)
    float transmission = vLight.w < 1.5 ? smoothstep(0.0, 0.8, vLight.w) * 0.18 : 0.0;
  #else
    float transmission = abs(vLight.w - 0.25) < 0.001 ? 0.42 : 0.0;
  #endif
  reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.96, 1.08, 0.71) * transmission * sky * uSkyLight * ao;
  #ifdef ULTRA
    ${water ? waterLighting : surfaceLighting}
    #if defined(VOXEL_PLANT)
      float rim = (.46 + .5 * (uVibrance - 1.)) * pow(max(0., dot(-eye, uSunDir)), 3.);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, .84, .24) * rim * transmission * sky * uSunPower;
    #endif
  #endif
}`);
  };
  mat.customProgramCacheKey = () => 'chunk_' + (sway ? 's' : '') + (water ? 'w' : '');
  return mat;
}

export function createChunkMaterials(atlasTexture) {
  const solid = patch(new THREE.MeshLambertMaterial({ map: atlasTexture, alphaTest: 0.5 }), { sway: true });
  const plants = patch(new THREE.MeshLambertMaterial({ map: atlasTexture, alphaTest: 0.5 }), { sway: true });
  const water = patch(new THREE.MeshLambertMaterial({ map: atlasTexture, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide }), { water: true });
  const glass = patch(new THREE.MeshLambertMaterial({ map: atlasTexture, transparent: true, depthWrite: true }), {});
  // plants cast shadows with alpha test
  const plantDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlasTexture, alphaTest: 0.5 });
  const solidDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlasTexture, alphaTest: 0.5 });
  plants.defines = { VOXEL_PLANT: 1 };
  glass.defines = { VOXEL_GLASS: 1 };
  // Match the moving cutouts in the shadow map, including the anchored roots of grass.
  for (const depth of [plantDepth, solidDepth]) {
    depth.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, worldUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 light; uniform float uTime, uWind;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
${wind}`);
    };
  }
  return { solid, plants, water, glass, plantDepth, solidDepth, atlasTexture };
}

export function setChunkQuality(materials, q) {
  const ultra = isUltra(q);
  const hd = ultra ? hdAtlas() : null;
  materials.solid.normalMap = hd?.normals ?? null;
  const texture = hd?.color ?? materials.atlasTexture;
  materials.plantDepth.map = materials.solidDepth.map = texture;
  for (const mat of [materials.solid, materials.plants, materials.water, materials.glass]) {
    mat.map = texture;
    mat.defines ??= {};
    if (ultra) mat.defines.ULTRA = 1;
    else delete mat.defines.ULTRA;
    mat.needsUpdate = true;
  }
}
