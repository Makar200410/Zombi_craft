import * as THREE from 'three';
import { worldUniforms } from './chunkMaterials.js';

// Triplanar-like projections elongated along avalanche gullies. Use the same
// periodic noise map as the atmosphere, without another texture allocation.
export const alpineColour = /* glsl */`
  float altitude = vFarPos.y - uSea;
  vec2 p = vFarPos.xz;
  float rock = smoothstep(15., 26., altitude);
  if (altitude > 1.) {
    vec2 cliff = p + vFarPos.y * vec2(.29, -.13);
    float ribs = texture2D(uRelief, cliff * .017).r - .5;
    float crack = texture2D(uRelief, cliff * .061 + ribs * .023).r - .5;
    float grain = texture2D(uRelief, p * .12 + vFarPos.y * .065).r - .5;
    float roughness = ribs * .84 + crack * .57 + grain * .43;
    diffuseColor.rgb *= clamp(.86 + roughness * 2.7, .36, 1.46);
    vec3 slate = vec3(.092, .109, .133) * clamp(.86 + roughness * 3.9, .18, 2.2);
    float steep = 1.0 - clamp(vIncline, .0, 1.);
    // Narrow fissures break the snow line and expose slate in the gullies.
    float gully = 1. - smoothstep(.0, .042, abs(ribs - .06 + .21 * grain));
    slate *= 1. - .43 * gully;
    float line = altitude - gully * 7. - 32. - steep * 20. + ribs * 54. + crack * 29. + grain * 12.;
    float snow = smoothstep(-2., 1., line);
    vec3 glacier = mix(vec3(.50, .61, .73), vec3(1.), smoothstep(-.4, .13, roughness));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(slate, glacier, snow), rock);
  }
`;

// One instanced, camera-facing quad per distant crown. No individual meshes,
// shadow passes or texture atlas accesses for these distant trees.
export function distantTrees(data, uni) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-.5,0,0, .5,0,0, .5,1,0, -.5,1,0], 3));
  geo.setAttribute('tree', new THREE.InstancedBufferAttribute(data, 4));
  geo.setIndex([0,1,2, 0,2,3]);
  geo.instanceCount = data.length / 4;
  const material = new THREE.ShaderMaterial({
    fog: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uHole: uni.hole, uSq: uni.sq, uSun: worldUniforms.uSunDir, uPower: worldUniforms.uSunPower,
      uVibrance: worldUniforms.uVibrance, uSky: worldUniforms.uSkyLight, uSnow: worldUniforms.uSnowCover, uNoise: worldUniforms.uCloudNoise,
    },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform vec3 uHole, uSq, uSun;
      attribute vec4 tree;
      varying vec2 v;
      varying float pine, tone, sideLight;
      void main(){
        vec3 pos = (modelMatrix * vec4(tree.xyz, 1.)).xyz;
        vec2 delta = abs(pos.xz - uSq.xy);
        if (distance(pos.xz, uHole.xy) < uHole.z + 3. || max(delta.x, delta.y) < uSq.z) {
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        v = position.xy;
        pine = step(0., tree.w);
        tone = fract(abs(tree.w) * 14.12);
        vec3 right = normalize(vec3(viewMatrix[0].x, 0., viewMatrix[2].x));
        sideLight = dot(right, uSun);
        pos += (right * v.x * mix(.97, .6, pine) + vec3(0.,v.y,0.)) * abs(tree.w);
        vec4 mvPosition = viewMatrix * vec4(pos,1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform sampler2D uNoise;
      uniform float uPower, uSky, uSnow, uVibrance;
      varying vec2 v;
      varying float pine, tone, sideLight;
      void main(){
        float n = texture2D(uNoise, v * .7 + tone).r - .5;
        float tier = fract(v.y * 6. + tone + n * .8);
        float radius = mix(.45 - pow(abs(v.y - .56), 2.) * 2.2,
          (.99 - v.y) * (.53 - .185 * tier), pine) + n * .53;
        if (abs(v.x) > max(.016, radius)) discard;
        vec3 base = mix(vec3(.066,.157,.022), vec3(.018,.083,.029), pine);
        base *= 1. + vec3(.42,.86,-.26) * (uVibrance - 1.);
        base = mix(base, vec3(.72, .78, .88), uSnow * v.y);
        float shine = clamp(v.y + 1.6 * v.x * sideLight + n + tone * .25, 0., 1.);
        gl_FragColor = vec4(base * (.15 * uSky + shine * shine * uPower * .48) * clamp(1. + n * 4., .26, 1.6), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const trees = new THREE.Mesh(geo, material);
  trees.frustumCulled = false;
  return trees;
}
