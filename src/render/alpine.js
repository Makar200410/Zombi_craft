import * as THREE from 'three';
import { worldUniforms } from './chunkMaterials.js';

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
      uMountainBelts: worldUniforms.uMountainBelts,
      uHole: uni.hole, uSq: uni.sq, uSun: worldUniforms.uSunDir, uPower: worldUniforms.uSunPower,
      uVibrance: worldUniforms.uVibrance, uSky: worldUniforms.uSkyLight, uSnow: worldUniforms.uSnowCover, uNoise: worldUniforms.uCloudNoise,
    },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform vec3 uHole, uSq, uSun;
      uniform bool uMountainBelts;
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
        float stretch = uMountainBelts ? mix(1.13, 1.56, pine) : 1.;
        pos += (right * v.x * mix(.97, .6, pine) + vec3(0.,v.y * stretch,0.)) * abs(tree.w);
        vec4 mvPosition = viewMatrix * vec4(pos,1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      uniform sampler2D uNoise;
      uniform bool uMountainBelts;
      uniform float uPower, uSky, uSnow, uVibrance;
      varying vec2 v;
      varying float pine, tone, sideLight;
      void main(){
        float n = texture2D(uNoise, v * .7 + tone).r - .5;
        float tier = fract(v.y * 6. + tone + n * .8);
        float radius = mix(.45 - pow(abs(v.y - .56), 2.) * 2.2,
          (.99 - v.y) * (.53 - .185 * tier), pine) + n * .53;
        if (uMountainBelts && pine > .5) {
          float bough = fract(v.y * (4. + tone * 2.) + abs(v.x) * .68 + n * .5);
          radius = (1. - v.y) * (.56 - .24 * bough + n * .4) * smoothstep(.08, .20, v.y);
        }
        if (abs(v.x) > max(.016, radius)) discard;
        // Dense firs read as a cool, dark canopy even on sunlit slopes.
        vec3 fir = uMountainBelts ? mix(vec3(.014,.043,.028), vec3(.044,.094,.035), tone)
                                 : vec3(.018,.083,.029);
        vec3 base = mix(uMountainBelts ? vec3(.042,.083,.024) : vec3(.066,.157,.022), fir, pine);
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
