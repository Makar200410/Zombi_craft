// Preserve square texels up close, with a one-screen-pixel transition at their
// boundaries. Sample with the original gradients for stable anisotropic filtering.
export const sampleAtlas = /* glsl */`
  vec2 dim = vec2(textureSize(map, 0));
  vec2 pixel = vMapUv * dim;
  vec2 edge = floor(pixel + 0.5);
  vec2 coord = (edge + clamp((pixel - edge) / clamp(fwidth(pixel), 0.001, 1.0), -0.5, 0.5)) / dim;
  vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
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
  float patchTone = sin(dot(vPos.xz, vec2(.23, .35))) * .55 + sin(dot(vPos.xz, vec2(.65, -.31))) * .45;
  vec3 leafTint = mix(vec3(.76, .91, 1.3), vec3(1.30, 1.05, .82), patchTone * .5 + .5);
  diffuseColor.rgb *= mix(vec3(1.0), leafTint, green * open);
`;
