// Extra shading for the Ultra water material. Work in world coordinates so the ripples
// continue across both atlas tiles and chunk seams, without a reflection render pass.
export const waterPars = /* glsl */`
uniform vec3 uCloudColor;
uniform sampler2D uReflectLand;
uniform vec3 uReflectGrid;

// Walk the reflected ray over the far worker's elevation grid. Quadratic
// spacing resolves the bank first, then the peaks. Soft intersections keep
// the silhouette stable as ripples bend the ray between coarse samples.
vec4 reflectTerrain(vec3 ray) {
  vec4 hit = vec4(0.);
  float inv = inversesqrt(max(.001, dot(ray.xz, ray.xz)));
  vec2 dir = ray.xz * inv;
  float rise = max(.012, ray.y * inv);
  vec2 start = (vPos.xz - uReflectGrid.xy) * uReflectGrid.z + .5;
  float prevGap = uSea - vPos.y;
  // The expanded valley reaches the outer part of the second ring. Keep
  // the near-bank spacing unchanged and march to 696 m only in that world.
  for (int i = 0; i < 16; i++) {
    if (!uMountainBelts && i >= 11) break;
    float j = float(i);
    float d = 6. + j * (7. + 2.6 * j);
    float y = vPos.y - uSea + d * rise;
    if (y > (uMountainBelts ? 255. : 132.)) break;
    vec2 uv = start + dir * (d * uReflectGrid.z);
    vec2 edge = abs(uv - .5);
    float fade = 1. - smoothstep(uMountainBelts ? .46 : .43, .5, max(edge.x, edge.y));
    if (fade <= 0.) break;
    vec4 terrain = textureLod(uReflectLand, uv, 0.);
    float h = terrain.r * 255.;
    // The grid has the ground and a canopy mask but omits the tree cards.
    // Lift just the wooded slopes, leaving meadows and the shoreline open.
    float forest = terrain.a * smoothstep(4., 9., h) *
                   (1. - (uMountainBelts ? smoothstep(36., 58., h) : smoothstep(19., 26., h)));
    float gap = h + 4.5 * forest - y;
    float blur = .48 + .008 * d;
    float cover = fade * smoothstep(1., 3., h) * smoothstep(-blur, blur, gap);
    if (cover > .001) {
      vec2 tilt = terrain.gb * 2. - 1.;
      vec3 n = vec3(tilt.x, sqrt(max(0., 1. - dot(tilt, tilt))), tilt.y);
      // Interpolate the crossing between samples to keep the reflected snow
      // line from moving in steps as the camera travels across the shore.
      float span = i == 0 ? 6. : 4.4 + 5.2 * j;
      float rewind = span * clamp(gap / max(.01, gap - prevGap), 0., 1.);
      float elevation = y - rise * rewind;
      float frost = elevation - uSnowLine - (1. - n.y) * (uMountainBelts ? 24. : 20.);
      vec3 ground = mix(vec3(.12, .14, .16), vec3(.086, .17, .043), terrain.a);
      ground = mix(ground, vec3(.015, .048, .026), forest);
      if (uMountainBelts) {
        // Sample at the ray's intersection, not along the discrete grid
        // rows. The reflected crowns and seams stay anchored to the bank.
        vec2 point = vPos.xz + dir * (d - rewind);
        float grove = textureLod(uCloudNoise, point * .018, 0.).r - .5;
        float detail = textureLod(uCloudNoise, point * .065 + grove * .08, 0.).r - .5;
        float mottling = clamp(4. * grove + 2.4 * detail, -1., 1.);
        vec3 trees = mix(vec3(.006, .019, .016), vec3(.076, .152, .053),
                         smoothstep(-.40, 1., mottling));
        ground = mix(ground * (1. + .57 * mottling), trees, forest);
        frost += 41. * grove + 16. * detail;
      }
      float snow = smoothstep(-4., 5., frost);
      vec3 pigment = mix(ground, vec3(.80, .88, .98), snow);
      vec3 light = uHorizon * .38 + uSunColor * uSunPower * max(.0, dot(n, uSunDir)) * .32;
      vec3 land = mix(pigment * light, uHorizon, .009 + .085 * smoothstep(80., uMountainBelts ? 680. : 345., d));
      hit += vec4(land, 1.) * cover * (1. - hit.a);
      if (hit.a > .98) break;
    }
    prevGap = gap;
  }
  return hit;
}

vec2 waterRain(vec2 p, float t) {
  // One expanding ring per cell, faded before it reaches the edge of the cell.
  vec3 seed = fract(floor(p).xyx * vec3(0.1031, 0.1030, 0.0973));
  seed += dot(seed, seed.yzx + 33.33);
  vec3 rnd = fract((seed.xxy + seed.yzz) * seed.zyx);
  float age = fract(t * 1.65 + rnd.z);
  vec2 d = fract(p) - 0.5 + (rnd.xy - 0.5) * 0.25;
  float r = length(d);
  float delta = r - age * 0.34;
  float ring = (1.0 - smoothstep(0.0, 0.04, abs(delta))) * (1.0 - age);
  return d / max(r, 0.01) * ring;
}
`;

// Injected after the Lambert and voxel lighting terms, before fog and tone mapping.
export const waterLighting = /* glsl */`
{
  // Recover the light on the blue atlas tile, including shadows, block lights and the
  // miner's lamp. Tint shallows separately and keep a hint of the painted pixel texture.
  vec3 albedo = max(diffuseColor.rgb, vec3(0.008));
  vec3 lightOnWater = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / albedo;
  float depth = vLight.w > 0.35 || vUp < 0.5 ? 0.38 : vLight.x;
  vec3 body = mix(vec3(.023, .26, .235), vec3(.006, .062, .097), depth);
  body *= .94 + albedo.g * .38;
  body *= vec3(1. - (uVibrance - 1.) * .28, 1. + (uVibrance - 1.) * .34, 1. + (uVibrance - 1.) * .27);
  vec3 water = mix(body, albedo, 0.58 * smoothstep(0.35, 0.8, vLight.w)) * lightOnWater;
  float opacityWater = 0.44 + depth * 0.39 + (diffuseColor.a - 0.60) * 0.65;

  if (vUp > 0.5 && gl_FrontFacing) {
    vec2 p = vPos.xz;
    float t = uTime;
    float footprint = max(length(dFdx(p)), length(dFdy(p)));
    float detail = 1.0 - smoothstep(0.035, 0.25, footprint);
    float openSky = smoothstep(0.38, 0.98, vLight.y);
    float rain = uRain * openSky * detail;

    // The swell follows the vertex displacement. Smaller cross-waves soften with distance.
    vec2 swell = vec2(-0.027 * cos(0.9 * p.x + 1.6 * t), 0.033 * sin(1.1 * p.y + 1.2 * t));
    vec2 q = p + 0.47 * sin(p.yx * vec2(0.75, 0.93) + p * 0.42 + vec2(0.48, -0.41) * t);
    float a = sin(dot(q, vec2(2.1, 3.7)) - 1.8 * t);
    float b = sin(dot(q, vec2(-5.8, 2.3)) + 2.4 * t + a);
    float c = sin(dot(q, vec2(7.4, 11.5)) - 3.1 * t + b);
    vec2 tilt = swell + (vec2(.023, .034) * a + vec2(-.031, .013) * b + vec2(.020, .032) * c * detail)
          * (.30 + detail * .70) * (1.0 + rain * .65);
    if (rain > 0.01) tilt += waterRain(p * 1.6, t) * rain * 0.46;

    vec3 n = normalize(vec3(tilt.x, 1.0, tilt.y));
    vec3 eye = normalize(cameraPosition - vPos);
    vec3 ray = reflect(-eye, n);
    vec3 zenith = uSkyTop * mix(vec3(.31, .73, 1.0), vec3(1.0), uOvercast);
    vec3 skyReflection = mix(uHorizon, zenith, smoothstep(0.0, .8, sqrt(max(0.0, ray.y))));
    // Intersect the reflected ray with the same drifting deck as atmosphere.js.
    // A single soft slice plus a shadow tap replaces the sky's volume integration.
    vec2 slope = ray.xz * inversesqrt(ray.y * ray.y + .006);
    vec2 cloudUV = (p - uCloudDeck.xy + slope * (uCloudDeck.z - vPos.y)
                  + mix(ray.xz, slope, .08) * 5.0) * (1.48 / 1024.0);
    float density = texture2D(uCloudNoise, cloudUV).r + .263 * uCloudDeck.w;
    float cloud = smoothstep(.54, .64, density) * smoothstep(.035, .26, ray.y);
    vec2 sunOffset = uSunDir.xz * (1.0 - 2.0 * uNight) * (22.0 / 1024.0);
    float shadow = smoothstep(.46, .72, texture2D(uCloudNoise, cloudUV + sunOffset).r);
    vec3 bank = mix(uCloudColor * (1.2 - .54 * uOvercast), mix(uSkyTop, uCloudColor, .32) * .78, shadow);
    skyReflection = mix(skyReflection, bank, cloud);
    // Broad waves bend the ridge line. The steeper short ripples above
    // drive glitter, but would tear apart the reflected mountain silhouette.
    float blocked = 0.;
    if (uReflectGrid.z > 0. && openSky > .01 && vPos.y > uSea - .5 && eye.y < .88) {
      vec2 bend = swell * .14 + tilt * (.085 + .12 * rain);
      if (uMountainBelts) {
        // A second moving wave train breaks up smooth reflection bands.
        // Filter short ripples by their projected footprint on the lake.
        vec2 wave = vec2(a + .57 * b, .65 * a - b);
        bend += wave * (.003 + .004 * detail) + tilt * .065;
      }
      vec4 land = reflectTerrain(reflect(-eye, normalize(vec3(bend.x, 1., bend.y))));
      float weight = (1. - smoothstep(.68, .88, eye.y)) * (1. - .42 * rain);
      blocked = land.a * weight;
      skyReflection = skyReflection * (1. - blocked) + land.rgb * weight;
    }
    float grazing = 1.0 - clamp(dot(n, eye), 0., 1.);
    float fresnel = .052 + .89 * pow(grazing, 3.2);
    fresnel += blocked * .43 * (1. - fresnel);
    water = mix(water, skyReflection, fresnel * openSky);
    // The view path through the water lengthens at grazing angles. Let the
    // lake bed show through in the shallows and absorb it in the deep basin.
    float basin = smoothstep(.16, 1., depth) * openSky;
    float transmittance = exp2(-basin * (1.4 + 4.8 * grazing));
    if (uMountainBelts) {
      // Hide the stepped lake bed beyond the shallows, while retaining a
      // clear view of the gravel when looking down close to the shore.
      transmittance *= 1. - smoothstep(.55, 1., basin) * smoothstep(.1, .52, grazing);
    }
    opacityWater = 1. - (1. - opacityWater) * transmittance * (1. - fresnel * openSky);

    // Reuse shadowed direct light so sun glitter disappears in the shade of a bridge.
    float lit = clamp(reflectedLight.directDiffuse.r * PI /
      max(0.0002, albedo.r * uSunColor.r * uSunPower * max(0.0, uSunDir.y)), 0.0, 1.0);
    float sun = max(0.0, dot(ray, uSunDir));
    float moon = max(0.0, dot(ray, -uSunDir));
    vec3 glints = uSunColor * uSunPower * lit * (0.24 * pow(sun, 36.0) + 2.8 * pow(sun, 620.0));
    glints += vec3(0.38, 0.56, 1.0) * uNight * smoothstep(0.0, 0.14, -uSunDir.y)
            * (0.15 * pow(moon, 48.0) + 1.3 * pow(moon, 560.0));
    water += glints * openSky * (1. - blocked) * (1.0 - uOvercast) * (1.0 - .78 * cloud);

    // Still water encodes the fraction of adjacent bank cells as negative w.
    float foam = smoothstep(0.30, 0.46, -vLight.w + (a * 0.045 + b * 0.05 + c * 0.035) * detail);
    water = mix(water, lightOnWater * vec3(0.62, 0.87, 0.92), foam * 0.78);
    opacityWater = mix(opacityWater, 0.90, foam);
  }
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = water;
  diffuseColor.a = clamp(opacityWater, 0.0, 1.0);
}
`;
