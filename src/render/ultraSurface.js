// Limit the filter footprint to one gutter at grazing angles. Coarser
// mipmaps would blend the next tile into distant leaves, grass and snow.
export const sampleAtlas = /* glsl */`
  vec2 dim = vec2(textureSize(map, 0));
  vec2 coord = vMapUv;
  vec2 dx = dFdx(coord), dy = dFdy(coord);
  dx *= min(1.0, 8.0 / max(.001, length(dx * dim)));
  dy *= min(1.0, 8.0 / max(.001, length(dy * dim)));
  diffuseColor *= textureGrad(map, coord, dx, dy);
`;

export const detailNormal = /* glsl */`
  vec4 surface = textureGrad(normalMap, coord, dx, dy);
  vec3 relief = surface.xyz * 2.0 - 1.0;
  relief.xy *= (1.0 - snow * 0.8) * (1.0 - smoothstep(10.0, 38.0, vViewPosition.z));
  // Use a second scale of the same face's relief at arm's length.
  // A neighbour tap follows the original atlas gradients and stays in the gutter.
  if (vViewPosition.z < 8.) {
    vec2 d = vec2(1.0 / dim.x, 0.);
    vec2 nearby = textureGrad(normalMap, coord + d, dx, dy).xy +
                  textureGrad(normalMap, coord + d.yx, dx, dy).xy - 1.;
    float fine = .2 * (1. - smoothstep(2., 8., vViewPosition.z)) * (1. - snow);
    relief.xy += (relief.xy - nearby) * fine;
  }
  normal = normalize(tbn * relief);
`;

export const surfaceLighting = /* glsl */`
  vec3 n = transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 eye = normalize(cameraPosition - vPos);
  float facing = clamp(dot(eye, n), 0.0, 1.0);
  float fresnel = pow(1.0 - facing, 4.0);
  // Infer sun visibility from the already shadowed diffuse term. No extra PCF taps.
  float ndl = max(0.0, dot(n, uSunDir));
  float lit = clamp(reflectedLight.directDiffuse.r * PI /
    max(0.0001, diffuseColor.r * uSunColor.r * uSunPower * max(0.04, ndl)), 0.0, 1.0);
  vec3 reflected = reflect(-eye, n);
  float spec = max(0.0, dot(reflected, uSunDir));
  vec3 environment = mix(uHorizon, uSkyTop, smoothstep(0.0, 0.68, reflected.y));
  #ifdef USE_NORMALMAP
    float wet = uWet * open * (1.0 - snow) * (0.28 + 0.72 * max(0.0, vUp));
    float gloss = mix(surface.a, 0.85, wet);
    float shine = pow(spec, 9.0 + 100.0 * gloss) * gloss * (0.04 + 0.32 * gloss);
    float env = (0.05 + 0.38 * fresnel) * gloss * gloss;
    // A thin wet film gathers more light on horizontal faces.
    env += wet * (0.018 + 0.19 * fresnel);
    totalEmissiveRadiance += environment * env * sky * ao * smoothstep(-0.1, 0.22, reflected.y);
    totalEmissiveRadiance += uSunColor * uSunPower * lit * shine * ndl;
  #elif defined(VOXEL_GLASS)
    totalEmissiveRadiance += environment * (0.16 + 0.74 * fresnel) * sky;
    totalEmissiveRadiance += uSunColor * uSunPower * lit * pow(spec, 128.0);
    diffuseColor.a = mix(diffuseColor.a, 1.0, 0.12 + 0.42 * fresnel);
  #endif
`;

// Large, slowly varying patches of cool and golden greens keep the ground and canopy
// from reading as a single repeating tile. Preserve flowers, stone and torch colours.
export const vegetationTint = /* glsl */`
  float green = smoothstep(0.015, 0.12, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
  vec2 meadowUV = (vPos.xz + vPos.y * vec2(.37, .23)) * .017;
  float patchTone = clamp(4.7 * (texture2D(uCloudNoise, meadowUV).r - .5), -1., 1.);
  vec3 leafTint = mix(vec3(.61, .83, 1.27), vec3(1.29, 1.03, .86), patchTone * .5 + .5);
  diffuseColor.rgb *= mix(vec3(1.0), leafTint, green * open);
`;

// Triplanar-like projections elongated along avalanche gullies. Use the same
// periodic noise map as the atmosphere, without another texture allocation.
export const alpineColour = /* glsl */`
  uniform float uSea, uSnowLine;
  uniform bool uMountainBelts;
  uniform sampler2D uCloudNoise;
  vec3 ridgeColour(vec3 terrain, vec3 vFarPos, float vIncline) {
  float altitude = vFarPos.y - uSea;
  vec2 p = vFarPos.xz;
  if (altitude > 1.) {
    vec2 cliff = p + vFarPos.y * vec2(.29, -.13);
    float ribs = texture2D(uCloudNoise, cliff * .017).r - .5;
    float crack = texture2D(uCloudNoise, cliff * .061 + ribs * .023).r - .5;
    float grain = texture2D(uCloudNoise, p * .12 + vFarPos.y * .065).r - .5;
    float roughness = ribs * .84 + crack * .57 + grain * .43;
    float steep = 1.0 - clamp(vIncline, .0, 1.);
    if (uMountainBelts) {
      // The sampled albedo already carries the meadow edge and snow patches.
      // Keep that evidence across LODs, even on ridges with the same elevation.
      float green = smoothstep(.015, .09, terrain.g - max(terrain.r, terrain.b));
      float white = smoothstep(.34, .70, min(terrain.r, terrain.g));
      // Vertical fluting and fractured rock faces cut through the snow.
      // Anchor veins to the mountain rather than the horizontal block layers.
      vec2 stria = vec2(p.x * .033 + p.y * .009, p.y * .012 + altitude * .005);
      float vein = texture2D(uCloudNoise, stria + vec2(.06*ribs, .024*crack)).r - .5;
      float fissure = 1. - smoothstep(.005, .045, abs(vein + .23*crack + .08*grain));
      float scree = smoothstep(74., 92., altitude + steep * 12. + roughness * 36.);
      float frost = altitude - uSnowLine + 74. * ribs + 33. * crack + 15. * grain - 24. * steep - 12. * fissure;
      float cover = mix(smoothstep(-5., 5., frost), white, .36);
      float bare = smoothstep(.29, .70, steep + .83*vein + .42*crack + .22*fissure);
      vec3 stone = vec3(.101, .115, .135) * clamp(.96 + roughness * 3.1 - .41*fissure, .22, 1.72);
      vec3 drift = mix(vec3(.39,.52,.67), vec3(.88,.93,1.), smoothstep(-.30, .13, roughness));
      vec3 ground = terrain * clamp(.95 + roughness * 1.48, .67, 1.28);
      vec3 ridge = mix(stone, drift, cover * (1. - bare * .91));
      return mix(ground, ridge, scree * (1. - green * .94));
    }
    float rock = smoothstep(15., 26., altitude);
    terrain *= clamp(.86 + roughness * 2.7, .36, 1.46);
    vec3 slate = vec3(.092, .109, .133) * clamp(.86 + roughness * 3.9, .18, 2.2);
    // Narrow fissures break the snow line and expose slate in the gullies.
    float gully = 1. - smoothstep(.0, .042, abs(ribs - .06 + .21 * grain));
    slate *= 1. - .43 * gully;
    float line = altitude - gully * 10. - uSnowLine - steep * 21. + ribs * 54. + crack * 29. + grain * 12.;
    // Wind scours steep faces even above the snow line. Keep exposed
    // seams of slate visible high on a ridge instead of a solid white cap.
    float cliffFace = smoothstep(.28, .70, steep + ribs * .56 + crack * .32);
    float snow = smoothstep(-3., 3., line) * (1. - .94 * cliffFace);
    vec3 glacier = mix(vec3(.50, .61, .73), vec3(1.), smoothstep(-.4, .13, roughness));
    glacier *= clamp(1. + .84 * roughness - .32 * gully, .48, 1.16);
    terrain = mix(terrain, mix(slate, glacier, snow), rock);
  }
  return terrain;
  }
`;

// Project folds in world space so they carry around corners and across
// blocks, chunks and bevels. -2 marks natural rock, -1 the far ridges.
export const rockStrata = /* glsl */`
  float seep = 0.;
  if (vLight.w < -1.5 && vViewPosition.z < 40.) {
    float nearRock = 1. - smoothstep(18., 40., vViewPosition.z);
    vec2 foldUV = vPos.xz * vec2(.019, .024) + vPos.y * vec2(.011, -.017);
    float fold = texture2D(uCloudNoise, foldUV).r - .5;
    vec2 veinUV = vPos.xz * .042 + vPos.y * vec2(.17, .09) + fold * .08;
    float vein = texture2D(uCloudNoise, veinUV).r - .5;
    float fissure = 1. - smoothstep(.0, .037, abs(vein + fold * .44 - .045));
    vec3 pigment = mix(vec3(.77, .88, 1.06), vec3(1.17, 1.02, .85),
      smoothstep(-.16, .16, fold));
    pigment *= clamp(1. + .92 * vein - .19 * fissure, .58, 1.34);
    // Water seeps into shaded fissures even when it isn't raining outside.
    seep = nearRock * (1. - open) * smoothstep(.01, .22, -fold + .08 * fissure);
    diffuseColor.rgb *= mix(vec3(1.), pigment, nearRock) * (1. - .22 * seep);
  }
`;

// Reconstruct a local direction along the face from the existing voxel
// light field. Derivatives must run before the light-dependent branch.
export const localLight = /* glsl */`
  vec3 sx = -dFdx(vViewPosition), sy = -dFdy(vViewPosition);
  vec3 slopeX = cross(sy, nonPerturbedNormal);
  vec3 slopeY = cross(nonPerturbedNormal, sx);
  vec3 gradient = slopeX * dFdx(vLight.z) + slopeY * dFdy(vLight.z);
  if (blk > .001 && vViewPosition.z < 36.) {
    float area = max(1.0e-10, abs(dot(sx, slopeX)));
    vec3 blockDir = normalize(nonPerturbedNormal + gradient * (11. / area));
    float detail = 1. - smoothstep(16., 36., vViewPosition.z);
    float reliefLight = dot(normal - nonPerturbedNormal, blockDir);
    blk *= 1. + detail * clamp(1.6 * reliefLight, -.53, .53);
    float glint = max(.0, dot(reflect(-blockDir, normal), normalize(vViewPosition)));
    float gloss = mix(surface.a, .65, seep);
    totalEmissiveRadiance += uBlockLightColor * detail * blk * ao * gloss
      * (.075 + .32 * gloss) * pow(glint, 8. + 46. * gloss);
  }
`;

export const minerLamp = /* glsl */`
  // The lamp hangs slightly below the eye. A warm centre and softer
  // reflected fill keep relief visible without losing the edges in black.
  vec3 toLamp = vViewPosition + vec3(.22, -.32, .0);
  vec3 lampDir = toLamp / max(.001, length(toLamp));
  float lampN = max(.0, dot(lampDir, normal));
  float beam = smoothstep(.68, .99, vViewPosition.z / max(.001, ld));
  float lamp = lk * lk * uLamp * ao * (1. - sky);
  vec3 direct = vec3(1., .80, .55) * lampN * (.56 + .50 * beam);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * lamp * (vec3(.18, .21, .27) + direct);
  float gloss = mix(surface.a, .72, seep);
  float shine = max(.0, dot(reflect(-lampDir, normal), normalize(vViewPosition)));
  totalEmissiveRadiance += vec3(1., .88, .68) * lamp * gloss * .18
    * pow(shine, 9. + gloss * 43.);
`;
