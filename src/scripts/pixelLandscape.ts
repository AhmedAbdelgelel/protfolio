/**
 * Optimized Full-Viewport WebGL2 Painterly Pixel-Art + 4x4 Ordered Bayer Dither Landscape Engine
 *
 * Rendering & caching architecture:
 *   - Pre-baked 256x256 tileable RGBA noise LUT (uNoiseTex) replaces procedural 4-octave FBM loops
 *   - Two-pass pipeline with offscreen Sky FBO cache (uSkyTex):
 *       Pass 1 (SKY_FRAG_SRC): twilight sky, stars, shooting stars, moon/sun orbital arc,
 *         day bird flocks, and 2-tap Beer-Lambert volumetric clouds rendered into an offscreen FBO.
 *         Temporally throttled during calm idle and updated at full rate during transitions,
 *         parallax motion, or active shooting stars.
 *       Pass 2 (SCENE_FRAG_SRC): composites cached uSkyTex above the horizon, mirrors uSkyTex
 *         in 1 texture lookup for true water reflections (eliminating duplicate cloud/celestial
 *         raymarching on water pixels), renders dispersive waves, splashes, fish school,
 *         specular glints, droplets, optimized 3-tier arching grass, and the water-drop reveal.
 *   - Zero-allocation palette interpolation with dirty-flagged uniform uploads
 *   - Constant-time Bayer 4x4 LUT + adaptive virtual resolution guard
 */

export type PaletteId = 'nile-silt' | 'deep-moss' | 'basalt' | 'nocturne';

type RGB = [number, number, number];

interface WorldPalette {
  skyTop: RGB;
  skyMid: RGB;
  skyLow: RGB;
  cloudHi: RGB;
  cloudLit: RGB;
  cloudShad: RGB;
  moon: RGB;
  sun: RGB;
  seaTop: RGB;
  seaMid: RGB;
  seaDeep: RGB;
  seaGlint: RGB;
  grassBack: RGB;
  grassMid: RGB;
  grassFront: RGB;
  grassTip: RGB;
}

const PALETTE_KEYS = [
  'skyTop',
  'skyMid',
  'skyLow',
  'cloudHi',
  'cloudLit',
  'cloudShad',
  'moon',
  'sun',
  'seaTop',
  'seaMid',
  'seaDeep',
  'seaGlint',
  'grassBack',
  'grassMid',
  'grassFront',
  'grassTip'
] as const;

type PaletteKey = (typeof PALETTE_KEYS)[number];

const hex = (h: string): RGB => {
  const c = h.replace('#', '');
  const n = parseInt(c, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const PALETTES: Record<PaletteId, { night: WorldPalette; day: WorldPalette }> = {
  'nile-silt': {
    night: {
      skyTop: hex('#080707'),
      skyMid: hex('#130f0d'),
      skyLow: hex('#40291c'),
      cloudHi: hex('#dfa366'),
      cloudLit: hex('#6b3d25'),
      cloudShad: hex('#1f1310'),
      moon: hex('#f6e5c4'),
      sun: hex('#f7c779'),
      seaTop: hex('#1a2736'),
      seaMid: hex('#101924'),
      seaDeep: hex('#080d14'),
      seaGlint: hex('#e8c68e'),
      grassBack: hex('#6e5839'),
      grassMid: hex('#30281c'),
      grassFront: hex('#090808'),
      grassTip: hex('#c4985a')
    },
    day: {
      skyTop: hex('#96abbc'),
      skyMid: hex('#d7cab3'),
      skyLow: hex('#f7ebd4'),
      cloudHi: hex('#fffaf2'),
      cloudLit: hex('#ebd4b7'),
      cloudShad: hex('#b5977c'),
      moon: hex('#f7edd8'),
      sun: hex('#ffd478'),
      seaTop: hex('#4f7487'),
      seaMid: hex('#335263'),
      seaDeep: hex('#1e3442'),
      seaGlint: hex('#fff2cf'),
      grassBack: hex('#8c7a52'),
      grassMid: hex('#52482f'),
      grassFront: hex('#211e15'),
      grassTip: hex('#e0b363')
    }
  },
  'deep-moss': {
    night: {
      skyTop: hex('#070b09'),
      skyMid: hex('#101915'),
      skyLow: hex('#2e4237'),
      cloudHi: hex('#dfd0af'),
      cloudLit: hex('#567363'),
      cloudShad: hex('#192620'),
      moon: hex('#ece6d2'),
      sun: hex('#ebd096'),
      seaTop: hex('#172c2a'),
      seaMid: hex('#0e1e1d'),
      seaDeep: hex('#081211'),
      seaGlint: hex('#e2d4b1'),
      grassBack: hex('#5d6e56'),
      grassMid: hex('#26362b'),
      grassFront: hex('#09100c'),
      grassTip: hex('#cbb894')
    },
    day: {
      skyTop: hex('#80a69d'),
      skyMid: hex('#bcd4c9'),
      skyLow: hex('#ebf2eb'),
      cloudHi: hex('#fbfdfb'),
      cloudLit: hex('#d2e0d7'),
      cloudShad: hex('#92ad9f'),
      moon: hex('#eef5ef'),
      sun: hex('#f7da92'),
      seaTop: hex('#45736e'),
      seaMid: hex('#2c524e'),
      seaDeep: hex('#193330'),
      seaGlint: hex('#f8f1d8'),
      grassBack: hex('#5e7a5d'),
      grassMid: hex('#334d39'),
      grassFront: hex('#15241a'),
      grassTip: hex('#cfb882')
    }
  },
  basalt: {
    night: {
      skyTop: hex('#090809'),
      skyMid: hex('#191213'),
      skyLow: hex('#5c3227'),
      cloudHi: hex('#f2b28d'),
      cloudLit: hex('#944b3a'),
      cloudShad: hex('#2e1918'),
      moon: hex('#f5e0d4'),
      sun: hex('#f7a97e'),
      seaTop: hex('#1b2633'),
      seaMid: hex('#111822'),
      seaDeep: hex('#0a0e14'),
      seaGlint: hex('#f2bc99'),
      grassBack: hex('#7d5e48'),
      grassMid: hex('#382822'),
      grassFront: hex('#0b0909'),
      grassTip: hex('#e08a6c')
    },
    day: {
      skyTop: hex('#9e8e94'),
      skyMid: hex('#dec0b4'),
      skyLow: hex('#f7e8df'),
      cloudHi: hex('#fff8f4'),
      cloudLit: hex('#ebd0c3'),
      cloudShad: hex('#b58f82'),
      moon: hex('#f7ebe4'),
      sun: hex('#ffb57d'),
      seaTop: hex('#536d7d'),
      seaMid: hex('#374d5c'),
      seaDeep: hex('#22313d'),
      seaGlint: hex('#ffe9d6'),
      grassBack: hex('#82634f'),
      grassMid: hex('#4c382d'),
      grassFront: hex('#211714'),
      grassTip: hex('#e08666')
    }
  },
  nocturne: {
    night: {
      skyTop: hex('#070a10'),
      skyMid: hex('#101724'),
      skyLow: hex('#293c54'),
      cloudHi: hex('#b9d4c4'),
      cloudLit: hex('#4f6a87'),
      cloudShad: hex('#162130'),
      moon: hex('#e6f0fc'),
      sun: hex('#ebd8a4'),
      seaTop: hex('#192c40'),
      seaMid: hex('#101d2c'),
      seaDeep: hex('#08101a'),
      seaGlint: hex('#cbe3d8'),
      grassBack: hex('#536b64'),
      grassMid: hex('#233333'),
      grassFront: hex('#080d12'),
      grassTip: hex('#96c2a8')
    },
    day: {
      skyTop: hex('#749bc4'),
      skyMid: hex('#b0cae3'),
      skyLow: hex('#e7f0f8'),
      cloudHi: hex('#fafdff'),
      cloudLit: hex('#cfe0f0'),
      cloudShad: hex('#8ea8c2'),
      moon: hex('#edf4fc'),
      sun: hex('#ffe094'),
      seaTop: hex('#446f96'),
      seaMid: hex('#2c4f70'),
      seaDeep: hex('#19314a'),
      seaGlint: hex('#f5faff'),
      grassBack: hex('#56786b'),
      grassMid: hex('#2f4a41'),
      grassFront: hex('#142420'),
      grassTip: hex('#96c2a8')
    }
  }
};

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

// Shared GLSL helpers (constant-time Bayer 4x4, hash, ditherMix, LUT noise samplers)
const COMMON_GLSL = `
const float BAYER[16] = float[16](
  0.03125, 0.53125, 0.15625, 0.65625,
  0.78125, 0.28125, 0.90625, 0.40625,
  0.21875, 0.71875, 0.09375, 0.59375,
  0.96875, 0.46875, 0.84375, 0.34375
);

float bayer4(vec2 p) {
  int x = int(p.x) & 3;
  int y = int(p.y) & 3;
  return BAYER[(y << 2) | x];
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

vec3 ditherMix(vec3 c0, vec3 c1, float val, float thresh, float steps) {
  float s = clamp(val, 0.0, 1.0) * steps;
  float base = floor(s);
  float frac = s - base;
  float level = (base + step(thresh, frac)) / steps;
  return mix(c0, c1, clamp(level, 0.0, 1.0));
}
`;

// Sky FBO maps world uv.y in [SKY_Y_MIN, 1.0] into skyTex v in [0.0, 1.0]
const SKY_Y_MIN = 0.34;
const SKY_Y_SPAN = 1.0 - SKY_Y_MIN;

// PASS 1: Offscreen Sky, Stars, Shooting Stars, Moon/Sun, Bird Flocks & Volumetric Clouds
const SKY_FRAG_SRC = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform sampler2D uNoiseTex;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uSkyRes;
uniform vec2 uMouse;
uniform float uDayProgress;
uniform float uReducedMotion;
uniform float uCloudOffset;
uniform vec2 uMoonPos;
uniform vec2 uSunPos;
uniform float uCelestialHover;

uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uCloudHi;
uniform vec3 uCloudLit;
uniform vec3 uCloudShad;
uniform vec3 uMoonCol;
uniform vec3 uSunCol;

${COMMON_GLSL}

// Period-16 tileable LUT samplers (1 hardware texture fetch vs 16 procedural hashes)
float lutFbm3(vec2 p) {
  return texture(uNoiseTex, p * 0.0625).b;
}

float lutFbm2(vec2 p) {
  return texture(uNoiseTex, p * 0.0625).g;
}

float puff(vec2 p, vec2 c, vec2 r) {
  vec2 d = (p - c) / r;
  return 1.0 - dot(d, d);
}

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.00001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

float birdSilhouette(vec2 p, float flap, float size) {
  float side = p.x < 0.0 ? -1.0 : 1.0;
  float tipY = mix(-0.30, 0.48, flap);
  vec2 root = vec2(side * 0.035, 0.005);
  vec2 inner = vec2(side * 0.30, 0.065 + flap * 0.16);
  vec2 elbow = vec2(side * 0.62, 0.085 + flap * 0.30);
  vec2 tip = vec2(side, tipY);

  float wingD = sdSegment(p, root, inner);
  wingD = min(wingD, sdSegment(p, inner, elbow));
  wingD = min(wingD, sdSegment(p, elbow, tip));
  float wingWidth = mix(0.082, 0.018, smoothstep(0.04, 1.0, abs(p.x)));
  float aa = 0.55 / max(1.0, size);
  float wing = 1.0 - smoothstep(wingWidth, wingWidth + aa, wingD);

  float bodyD = (length(p / vec2(0.26, 0.078)) - 1.0) * 0.078;
  float body = 1.0 - smoothstep(0.0, aa, bodyD);
  float headD = length(p - vec2(0.235, 0.018)) - 0.064;
  float head = 1.0 - smoothstep(0.0, aa, headD);

  float beakD = max(max(0.26 - p.x, p.x - 0.40), abs(p.y - 0.012) - max(0.0, 0.40 - p.x) * 0.12);
  float beak = 1.0 - smoothstep(0.0, aa, beakD);
  float tailWidth = max(0.0, -p.x - 0.14) * 0.30;
  float tailD = max(max(-0.40 - p.x, p.x + 0.16), abs(p.y) - tailWidth);
  float tail = 1.0 - smoothstep(0.0, aa, tailD);

  return max(max(wing, body), max(max(head, beak), tail));
}

vec3 applyBirdFlocks(vec3 col, vec2 uv, float t, float thresh) {
  float dayVis = smoothstep(0.12, 0.58, uDayProgress);
  if (dayVis < 0.01) return col;

  float coverage = 0.0;
  for (int flock = 0; flock < 2; flock++) {
    float ff = float(flock);
    float direction = flock == 0 ? 1.0 : -1.0;
    float baseX = flock == 0 ? 0.36 : 1.02;
    float speed = 0.0080 - ff * 0.0018;
    float flockX = mod(baseX + direction * t * speed + 0.18, 1.36) - 0.18;
    float flockY = 0.81 + ff * 0.065 + sin(t * 0.22 + ff * 2.4) * 0.012;
    vec2 flockCenter = vec2(flockX, flockY) * uResolution;
    vec2 flockDelta = uv * uResolution - flockCenter;
    if (abs(flockDelta.x) > 76.0 || abs(flockDelta.y) > 44.0) continue;

    float flapBout = mix(0.06, 0.48, smoothstep(-0.25, 0.45, sin(t * 0.43 + ff * 2.1)));
    for (int i = 0; i < 5; i++) {
      if (flock == 1 && i == 4) continue;
      float fi = float(i);
      float rank = floor((fi + 1.0) * 0.5);
      float side = i == 0 ? 0.0 : (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0);
      float seed = hash11(fi * 17.31 + ff * 61.7 + 4.2);
      vec2 offset = vec2(
        -direction * rank * (11.5 + ff * 1.5) + sin(fi * 2.3) * 2.5,
        side * rank * (3.8 + ff * 0.6) + (seed - 0.5) * 3.0
      );
      offset += vec2(
        sin(t * 0.47 + fi * 1.9 + ff) * 1.6,
        sin(t * 0.73 + fi * 1.3 + ff * 0.8) * 1.3
      );

      float size = (6.0 + seed * 1.6) * (1.0 - ff * 0.16);
      vec2 center = floor(flockCenter + offset) + 0.5;
      vec2 localPx = uv * uResolution - center;
      if (abs(localPx.x) > size * 1.25 || abs(localPx.y) > size * 0.95) continue;

      vec2 q = localPx / size;
      q.x *= direction;
      q.y -= q.x * sin(t * 0.31 + fi * 0.8 + ff) * 0.035;
      float flap = clamp(0.48 + sin(t * (7.2 + ff * 0.80) + ff * 1.7 - rank * 0.32 + side * 0.12) * flapBout, 0.02, 0.98);
      float bird = birdSilhouette(q, flap, size);
      coverage = max(coverage, bird * (0.68 - ff * 0.10));
    }
  }

  coverage *= 0.92 + 0.08 * step(thresh, coverage);
  vec3 birdCol = mix(uCloudShad, uSkyTop, 0.28) * 0.82;
  return mix(col, birdCol, clamp(coverage * dayVis, 0.0, 0.82));
}

vec3 applyShootingStars(vec3 col, vec2 px, float nightVis, float t, float thresh) {
  for (int i = 0; i < 2; i++) {
    if (uReducedMotion > 0.5 && i == 1) continue;
    float fi = float(i);
    float period = i == 0 ? 23.0 : 37.0;
    float offset = i == 0 ? 22.0 : 9.0;
    float timeline = t + offset;
    float cycle = floor(timeline / period);
    float age = mod(timeline, period);
    if (uReducedMotion > 0.5) {
      cycle = 0.0;
      age = 0.46;
    }
    if (age > 1.18) continue;

    float seed = hash11(cycle * 17.13 + fi * 53.1 + 7.7);
    float seed2 = hash11(cycle * 31.71 + fi * 19.3 + 2.9);
    vec2 start = vec2(mix(0.18, 0.68, seed), mix(0.78, 0.93, seed2)) * uResolution;
    if (i == 0 && cycle < 0.5) start = vec2(0.44, 0.90) * uResolution;
    vec2 direction = normalize(vec2((i == 0 ? 1.0 : -1.0) * 0.86, -0.50));
    vec2 head = start + direction * (150.0 + seed * 45.0) * age;
    vec2 delta = px + 0.5 - head;
    float maxTrail = 42.0 + seed2 * 30.0;
    if (abs(delta.x) > maxTrail + 5.0 || abs(delta.y) > maxTrail + 5.0) continue;

    float fade = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.72, 1.18, age));
    float along = dot(delta, -direction);
    float across = abs(dot(delta, vec2(-direction.y, direction.x)));
    float trailLength = maxTrail * smoothstep(0.0, 0.16, age);
    if (along > 0.0 && along < trailLength && across < 2.5) {
      float trailT = along / max(0.001, trailLength);
      float trailWidth = mix(1.15, 0.18, pow(trailT, 0.70));
      float trail = (1.0 - smoothstep(trailWidth, trailWidth + 0.65, across))
                  * pow(1.0 - trailT, 1.6) * fade * nightVis;
      if (trail > thresh * 0.14) {
        col = mix(col, mix(uMoonCol, uSkyLow, 0.16), clamp(trail * 0.82, 0.0, 0.88));
      }
    }

    float headDist = length(delta);
    float glow = exp(-headDist * 0.65) * 0.22 * fade * nightVis;
    col = mix(col, uMoonCol, glow);
    float headMask = (1.0 - smoothstep(0.65, 1.65, headDist)) * fade * nightVis;
    if (headMask > thresh * 0.08) {
      col = mix(col, mix(uMoonCol, vec3(1.0), 0.65), clamp(headMask, 0.0, 0.98));
    }
  }
  return col;
}

vec3 evalCumulus(vec2 p) {
  // Fast spatial rejection for open central night sky
  if (p.y < 0.49 || (p.x > 0.39 && p.x < 0.56 && p.y > 0.60)) {
    return vec3(-1.0, 0.0, 0.0);
  }

  float gentleSway = sin(uCloudOffset * 2.1) * 0.012;
  vec2 pl = p - vec2(gentleSway, 0.0);
  vec2 pr = p - vec2(gentleSway * 0.85, 0.0);

  float nFine = lutFbm3(vec2(p.x * 14.5 - uCloudOffset * 2.15, p.y * 16.5)) - 0.5;
  float nMed  = lutFbm2(vec2(p.x * 6.5 - uCloudOffset * 0.96, p.y * 8.2)) - 0.5;
  float ruffle = nFine * 0.30 + nMed * 0.24;

  float leftMain = -1.0;
  float leftWisp = -1.0;
  if (pl.x < 0.42) {
    leftMain = max(leftMain, puff(pl, vec2(0.025, 0.885), vec2(0.068, 0.088)));
    leftMain = max(leftMain, puff(pl, vec2(0.088, 0.875), vec2(0.058, 0.072)));
    leftMain = max(leftMain, puff(pl, vec2(0.128, 0.825), vec2(0.056, 0.058)));
    leftMain = max(leftMain, puff(pl, vec2(0.185, 0.815), vec2(0.048, 0.052)));
    leftMain = max(leftMain, puff(pl, vec2(0.232, 0.778), vec2(0.055, 0.036)));
    leftMain = max(leftMain, puff(pl, vec2(0.285, 0.752), vec2(0.055, 0.022)));
    leftMain = max(leftMain, puff(pl, vec2(0.06, 0.785), vec2(0.145, 0.046)));
    float leftBaseCut = smoothstep(0.735 + nMed * 0.022, 0.766, pl.y);
    leftMain = (leftMain + ruffle) * leftBaseCut;

    leftWisp = max(leftWisp, puff(pl, vec2(0.04, 0.675), vec2(0.095, 0.017)));
    leftWisp = max(leftWisp, puff(pl, vec2(0.14, 0.722), vec2(0.055, 0.010)));
    leftWisp = max(leftWisp, puff(pl, vec2(0.095, 0.545), vec2(0.115, 0.022)));
    leftWisp = max(leftWisp, puff(pl, vec2(0.175, 0.528), vec2(0.072, 0.015)));
    leftWisp = (leftWisp + nFine * 0.32) * smoothstep(0.508, 0.528, pl.y);
  }

  float rightMain = -1.0;
  float rightWisp = -1.0;
  if (pr.x > 0.54) {
    rightMain = max(rightMain, puff(pr, vec2(0.955, 0.835), vec2(0.075, 0.078)));
    rightMain = max(rightMain, puff(pr, vec2(0.895, 0.818), vec2(0.060, 0.065)));
    rightMain = max(rightMain, puff(pr, vec2(0.835, 0.788), vec2(0.055, 0.052)));
    rightMain = max(rightMain, puff(pr, vec2(0.775, 0.752), vec2(0.062, 0.036)));
    rightMain = max(rightMain, puff(pr, vec2(0.705, 0.726), vec2(0.068, 0.024)));
    rightMain = max(rightMain, puff(pr, vec2(0.645, 0.708), vec2(0.048, 0.016)));
    rightMain = max(rightMain, puff(pr, vec2(0.915, 0.746), vec2(0.145, 0.042)));
    float rightBaseCut = smoothstep(0.698 + nMed * 0.022, 0.728, pr.y);
    rightMain = (rightMain + ruffle) * rightBaseCut;

    rightWisp = max(rightWisp, puff(pr, vec2(0.895, 0.682), vec2(0.088, 0.014)));
    rightWisp = max(rightWisp, puff(pr, vec2(0.785, 0.695), vec2(0.055, 0.010)));
    rightWisp = max(rightWisp, puff(pr, vec2(0.84, 0.555), vec2(0.115, 0.024)));
    rightWisp = max(rightWisp, puff(pr, vec2(0.76, 0.538), vec2(0.068, 0.016)));
    rightWisp = (rightWisp + nFine * 0.32) * smoothstep(0.518, 0.538, pr.y);
  }

  float density = max(max(leftMain, rightMain), max(leftWisp, rightWisp));
  if (density <= 0.0) return vec3(density, 0.0, 0.0);

  float isLeft = step(p.x, 0.5);
  float baseY = mix(0.70, 0.73, isLeft);
  float hNorm = clamp((p.y - baseY) / 0.21, 0.0, 1.0);
  float ridgeNoise = lutFbm3(vec2(p.x * 18.0 - uCloudOffset * 2.55, p.y * 22.0 + 3.1));
  float wispRidge = smoothstep(0.46, 0.78, ridgeNoise);
  float lit = clamp(hNorm * 0.32 + wispRidge * 0.62 + (1.0 - smoothstep(0.04, 0.42, density)) * 0.10 - (1.0 - hNorm) * 0.22, 0.0, 1.0);

  return vec3(density, hNorm, lit);
}

vec2 evalTravelingClouds(vec2 p) {
  if (p.y < 0.49 || p.y > 0.80) return vec2(-1.0, 0.0);
  float bestDensity = -1.0;
  float bestLight = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float x = fract(0.14 + fi * 0.37 + uCloudOffset * (0.92 + fi * 0.12)) * 1.38 - 0.19;
    float y = 0.57 + fi * 0.073;
    if (abs(p.x - x) > 0.14 || abs(p.y - y) > 0.075) continue;
    float density = -1.0;
    density = max(density, puff(p, vec2(x - 0.035, y - 0.003), vec2(0.052, 0.014)));
    density = max(density, puff(p, vec2(x, y + 0.010), vec2(0.044, 0.025)));
    density = max(density, puff(p, vec2(x + 0.035, y), vec2(0.048, 0.018)));
    density = max(density, puff(p, vec2(x + 0.010, y - 0.008), vec2(0.074, 0.012)));
    density += (lutFbm2(vec2((p.x - x) * 19.0, (p.y - y) * 27.0 + fi * 3.7)) - 0.5) * 0.16;
    if (density > bestDensity) {
      bestDensity = density;
      bestLight = clamp(0.48 + (p.y - y) * 13.0 + fi * 0.06, 0.0, 1.0);
    }
  }
  return vec2(bestDensity, bestLight);
}

vec3 evalSkyGradient(vec2 uv, float horizonY, float thresh) {
  float skyH = clamp((uv.y - horizonY) / max(0.01, 1.0 - horizonY), 0.0, 1.0);
  float centerGlow = exp(-pow((uv.x - 0.5) * 1.45, 2.0)) * 0.14;
  float lowCurve = pow(max(0.0, 1.0 - skyH), 1.65) + centerGlow * (1.0 - skyH);

  vec3 col;
  if (skyH < 0.44) {
    col = ditherMix(uSkyLow, uSkyMid, clamp(skyH / 0.44, 0.0, 1.0), thresh, 7.0);
  } else {
    col = ditherMix(uSkyMid, uSkyTop, clamp((skyH - 0.44) / 0.56, 0.0, 1.0), thresh, 6.0);
  }

  if (lowCurve * 0.32 > thresh && skyH < 0.35) {
    col = mix(col, uSkyLow, 0.22);
  }

  float horizonHaze = exp(-skyH * 13.0) * (0.055 + centerGlow * 0.12);
  return mix(col, mix(uSkyLow, uCloudLit, 0.24), horizonHaze);
}

vec3 applyCelestials(vec3 col, vec2 uv, vec2 celOff, float horizonY, float aspect, float t, float thresh) {
  vec2 mPos = uMoonPos - celOff;
  if (mPos.y > horizonY - 0.06) {
    vec2 md = (uv - mPos) * vec2(aspect, 1.0);
    float mDist = length(md);
    float mRad = 0.027;
    float mVis = smoothstep(horizonY - 0.04, horizonY + 0.04, mPos.y)
               * (1.0 - smoothstep(0.52, 0.92, uDayProgress));
    float halo = (exp(-mDist * 19.0) * (0.19 + uCelestialHover * 0.14) + exp(-mDist * 6.5) * 0.022) * mVis;
    col = mix(col, uMoonCol, halo * (0.82 + thresh * 0.18));
    if (uCelestialHover > 0.02 && mVis > 0.05) {
      float ring = exp(-pow((mDist - (mRad + 0.016)) * 125.0, 2.0)) * uCelestialHover * mVis;
      if (ring > thresh * 0.55) {
        col = mix(col, uMoonCol, clamp(ring * 0.72, 0.0, 0.72));
      }
    }
    if (mDist < mRad && mVis > 0.05) {
      vec2 cut = md - vec2(0.011, 0.007);
      if (length(cut) > mRad * 0.84) {
        col = mix(col, uMoonCol, clamp(mVis * 0.96, 0.0, 1.0));
      } else if (0.16 * mVis > thresh) {
        col = mix(col, uMoonCol, 0.14);
      }
    }
  }

  vec2 sPos = uSunPos - celOff;
  if (sPos.y > horizonY - 0.06) {
    vec2 sd = (uv - sPos) * vec2(aspect, 1.0);
    float sDist = length(sd);
    float sRad = 0.036;
    float sVis = smoothstep(horizonY - 0.04, horizonY + 0.04, sPos.y)
               * smoothstep(0.08, 0.48, uDayProgress);
    float ang = (abs(sd.x) + abs(sd.y) > 0.0001) ? atan(sd.y, sd.x) : 0.0;
    float rays = 0.5 + 0.5 * sin(ang * 8.0 + t * 0.3);
    float sunHalo = (exp(-sDist * 15.0) * (0.25 + uCelestialHover * 0.14 + 0.035 * rays) + exp(-sDist * 5.5) * 0.03) * sVis;
    col = mix(col, uSunCol, sunHalo * (0.80 + thresh * 0.20));
    if (uCelestialHover > 0.02 && sVis > 0.05) {
      float ring = exp(-pow((sDist - (sRad + 0.018)) * 115.0, 2.0)) * uCelestialHover * sVis;
      if (ring > thresh * 0.55) {
        col = mix(col, uSunCol, clamp(ring * 0.75, 0.0, 0.75));
      }
    }
    if (sDist < sRad && sVis > 0.05) {
      vec3 core = mix(uSunCol, vec3(1.0, 0.98, 0.92), smoothstep(sRad, 0.0, sDist) * 0.55);
      col = mix(col, core, clamp(sVis, 0.0, 1.0));
    }
  }
  return col;
}

vec3 applyCloudLayers(vec3 col, vec2 uv, vec2 par, vec2 activeCelPos, float thresh) {
  vec2 cloudUv = uv + par * 0.12;
  vec3 cl = evalCumulus(cloudUv);
  float cDens = cl.x;
  if (cDens > 0.02) {
    float edgeSoft = smoothstep(0.02, 0.22, cDens);
    if (edgeSoft > thresh * 0.82) {
      vec2 toLight = activeCelPos - cloudUv;
      vec2 lightDir = toLight / max(0.001, length(toLight));

      float tap1 = max(0.0, evalCumulus(cloudUv + lightDir * 0.018).x);
      float tap2 = max(0.0, evalCumulus(cloudUv + lightDir * 0.044).x);
      float beer = exp(-(tap1 * 0.65 + tap2 * 0.95) * 2.4);

      float edgeBand = 1.0 - smoothstep(0.02, 0.24, cDens);
      float rimSilver = edgeBand * smoothstep(0.30, 0.84, beer);
      float lit = clamp(beer * 0.54 + cl.z * 0.44 + rimSilver * 0.22 - (1.0 - cl.y) * 0.14, 0.0, 1.0);

      vec3 cCol = lit < 0.56
        ? ditherMix(uCloudShad, uCloudLit, lit / 0.56, thresh, 4.0)
        : ditherMix(uCloudLit, uCloudHi, (lit - 0.56) / 0.44, thresh, 3.0);
      if (rimSilver > 0.34 && edgeSoft > 0.26) {
        cCol = mix(cCol, uCloudHi, clamp(rimSilver * 0.68, 0.0, 0.76));
      }
      col = mix(col, cCol, 0.96);
    }
  }

  vec2 travelUv = uv + par * 0.18;
  vec2 driftingCloud = evalTravelingClouds(travelUv);
  if (driftingCloud.x > -0.02) {
    float cloudEdge = smoothstep(-0.02, 0.20, driftingCloud.x);
    if (cloudEdge > thresh * 0.72) {
      vec2 tToLight = activeCelPos - travelUv;
      vec2 tLightDir = tToLight / max(0.001, length(tToLight));
      float tTap1 = max(0.0, evalTravelingClouds(travelUv + tLightDir * 0.014).x);
      float tTap2 = max(0.0, evalTravelingClouds(travelUv + tLightDir * 0.032).x);
      float tBeer = exp(-(tTap1 * 0.65 + tTap2 * 0.95) * 2.4);
      float tRim = (1.0 - smoothstep(-0.02, 0.18, driftingCloud.x)) * smoothstep(0.32, 0.85, tBeer);
      float tLit = clamp(tBeer * 0.50 + driftingCloud.y * 0.48 + tRim * 0.20, 0.0, 1.0);

      vec3 driftingCol = tLit < 0.58
        ? ditherMix(uCloudShad, uCloudLit, tLit / 0.58, thresh, 4.0)
        : ditherMix(uCloudLit, uCloudHi, (tLit - 0.58) / 0.42, thresh, 3.0);
      driftingCol = mix(driftingCol, uCloudHi, tRim * 0.45);
      col = mix(col, driftingCol, cloudEdge * 0.62);
    }
  }
  return col;
}

void main() {
  vec2 skyPx = floor(gl_FragCoord.xy);
  vec2 skyUv = (skyPx + 0.5) / uSkyRes;
  vec2 uv = vec2(skyUv.x, ${SKY_Y_MIN.toFixed(4)} + skyUv.y * ${SKY_Y_SPAN.toFixed(4)});
  vec2 worldPx = floor(uv * uResolution);
  float aspect = uResolution.x / max(1.0, uResolution.y);
  float thresh = bayer4(worldPx);
  float t = uReducedMotion > 0.5 ? 0.0 : uTime;

  vec2 par = (uReducedMotion > 0.5) ? vec2(0.0) : (uMouse - 0.5) * vec2(0.018, 0.011);
  float horizonY = 0.365 + par.y * 0.22;
  vec2 celOff = par * 0.22;
  vec2 activeCelPos = mix(uMoonPos, uSunPos, uDayProgress) - celOff;

  float skyH = clamp((uv.y - horizonY) / max(0.01, 1.0 - horizonY), 0.0, 1.0);
  vec3 col = evalSkyGradient(uv, horizonY, thresh);

  float skyGrain = (texture(uNoiseTex, worldPx * 0.00390625).a - 0.5) * 0.012;
  col += skyGrain * mix(vec3(0.35), uCloudLit, 0.28);

  float nightVis = smoothstep(0.55, 0.05, uDayProgress);
  if (nightVis > 0.01 && skyH > 0.32) {
    vec2 starGrid = floor((uv + par * 0.08) * uResolution);
    float h = hash12(starGrid);
    float fadeY = smoothstep(0.32, 0.72, skyH);
    if (h > 0.9974) {
      float tw = 0.5 + 0.5 * sin(t * (1.5 + fract(h * 73.0) * 2.5) + h * 110.0);
      col = mix(col, uMoonCol, clamp(tw * nightVis * fadeY * 0.92, 0.18, 0.92));
    } else {
      float hL = hash12(starGrid + vec2(-1.0, 0.0));
      float hR = hash12(starGrid + vec2( 1.0, 0.0));
      float hD = hash12(starGrid + vec2( 0.0,-1.0));
      float hU = hash12(starGrid + vec2( 0.0, 1.0));
      float hMax = max(max(hL, hR), max(hD, hU));
      if (hMax > 0.99945) {
        float tw = 0.45 + 0.55 * sin(t * 2.1 + hMax * 95.0);
        col = mix(col, uMoonCol, clamp(tw * nightVis * fadeY * 0.52, 0.1, 0.55));
      }
    }
  }

  if (nightVis > 0.01 && skyH > 0.22) {
    col = applyShootingStars(col, worldPx, nightVis, t, thresh);
  }
  col = applyCelestials(col, uv, celOff, horizonY, aspect, t, thresh);
  col = applyBirdFlocks(col, uv + par * 0.09, t, thresh);
  col = applyCloudLayers(col, uv, par, activeCelPos, thresh);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// PASS 2: Fast Scene Composite (Cached Sky Sample + Reflected Sea + Fish + Optimized Grass + Intro)
const SCENE_FRAG_SRC = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform sampler2D uNoiseTex;
uniform sampler2D uSkyTex;
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform float uDayProgress;
uniform float uWindGust;
uniform float uMicroRipple;
uniform float uReducedMotion;
uniform vec4 uComet;
uniform vec4 uCometPath;
uniform vec4 uWavePhases;
uniform float uGrassBend[3];
uniform vec2 uMoonPos;
uniform vec2 uSunPos;

uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uSeaTop;
uniform vec3 uSeaMid;
uniform vec3 uSeaDeep;
uniform vec3 uSeaGlint;
uniform vec3 uGrassBack;
uniform vec3 uGrassMid;
uniform vec3 uGrassFront;
uniform vec3 uGrassTip;

uniform vec4 uSplashes[3];
uniform vec4 uDrops[8];

${COMMON_GLSL}

float lutNoise(vec2 p) {
  return texture(uNoiseTex, p * 0.0625).r;
}

float lutFbm3(vec2 p) {
  return texture(uNoiseTex, p * 0.0625).b;
}

vec3 sampleSky(vec2 uv) {
  float v = clamp((uv.y - ${SKY_Y_MIN.toFixed(4)}) / ${SKY_Y_SPAN.toFixed(4)}, 0.001, 0.999);
  return texture(uSkyTex, vec2(clamp(uv.x, 0.001, 0.999), v)).rgb;
}

float fishSilhouette(vec2 p, float tailSwing, float size) {
  float aa = 0.50 / max(1.0, size);
  float bodyX = (p.x - 0.02) / 0.82;
  float bodyH = 0.28 * sqrt(max(0.0, 1.0 - bodyX * bodyX));
  bodyH *= mix(0.76, 1.0, smoothstep(-0.78, 0.70, p.x));
  float bodyD = max(abs(p.y) - bodyH, max(-0.80 - p.x, p.x - 0.84));
  float body = 1.0 - smoothstep(0.0, aa, bodyD);

  vec2 tailP = p;
  tailP.y -= (p.x + 0.64) * tailSwing;
  float tailWidth = 0.055 + max(0.0, -p.x - 0.62) * 0.48;
  float tailD = max(abs(tailP.y) - tailWidth, max(-1.30 - p.x, p.x + 0.60));
  float tail = 1.0 - smoothstep(0.0, aa, tailD);
  float notchWidth = max(0.0, -p.x - 1.0) * 0.52;
  float notchZone = 1.0 - smoothstep(-1.18, -0.98, p.x);
  float notch = (1.0 - smoothstep(notchWidth, notchWidth + aa, abs(tailP.y))) * notchZone;
  tail *= 1.0 - notch;

  float dorsalPeak = 0.13 + 0.34 * max(0.0, 1.0 - abs((p.x + 0.06) / 0.32));
  float dorsalD = max(max(-0.38 - p.x, p.x - 0.26), max(0.12 - p.y, p.y - dorsalPeak));
  float dorsal = 1.0 - smoothstep(0.0, aa, dorsalD);
  float ventralDepth = -0.12 - 0.30 * max(0.0, 1.0 - abs((p.x - 0.06) / 0.28));
  float ventralD = max(max(-0.22 - p.x, p.x - 0.34), max(ventralDepth - p.y, p.y + 0.12));
  float ventral = 1.0 - smoothstep(0.0, aa, ventralD);

  return max(max(body, tail), max(dorsal, ventral));
}

vec3 applyFishSchool(vec3 col, vec2 uv, float horizonY, float t, float thresh) {
  float schoolX = mod(0.24 + t * 0.010 + 0.18, 1.36) - 0.18;
  float schoolY = horizonY - 0.105 + sin(t * 0.25) * 0.008;
  vec2 schoolCenter = vec2(schoolX, schoolY) * uResolution;
  vec2 schoolDelta = uv * uResolution - schoolCenter;
  if (abs(schoolDelta.x) > 105.0 || abs(schoolDelta.y) > 48.0) return col;

  float coverage = 0.0;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float seed = hash11(fi * 23.17 + 8.4);
    vec2 offset = vec2(
      6.0 - fi * 10.5 + sin(fi * 2.2) * 3.0,
      sin(fi * 1.85 + 0.4) * 11.0 + (seed - 0.5) * 4.0
    );
    offset += vec2(
      sin(t * 0.48 + fi * 0.72) * 1.2,
      sin(t * 0.82 + fi * 0.65) * 1.8
    );

    float size = 4.2 + seed * 1.6;
    vec2 center = floor(schoolCenter + offset) + 0.5;
    vec2 localPx = uv * uResolution - center;
    if (abs(localPx.x) > size * 1.55 || abs(localPx.y) > size * 0.85) continue;

    vec2 q = localPx / size;
    q.y -= q.x * sin(t * 0.55 + fi * 0.8) * 0.055;
    float tailSwing = sin(t * (5.2 + seed * 0.90) - fi * 0.42) * 0.24;
    float fish = fishSilhouette(q, tailSwing, size);
    coverage = max(coverage, fish * (0.76 + seed * 0.12));
  }

  coverage *= 0.90 + 0.10 * step(thresh, coverage);
  float waterClarity = mix(0.46, 0.52, uDayProgress);
  vec3 fishCol = mix(uSeaDeep, uSeaMid, 0.22 + uDayProgress * 0.10);
  return mix(col, fishCol, clamp(coverage * waterClarity, 0.0, 0.56));
}

vec3 applyAmbientComet(vec3 col, vec2 px, vec2 uv, float horizonY, float t, float thresh) {
  float vis = uComet.z;
  float splashFlash = uComet.w;
  if (vis <= 0.005 && splashFlash <= 0.005) return col;

  // Brief natural water-entry foam glint right where a sea-plunging comet hits the water
  if (splashFlash > 0.005 && uv.y < horizonY) {
    vec2 fPx = (px + 0.5) - (floor(uCometPath.zw * uResolution) + 0.5);
    float fDist = length(vec2(fPx.x * 0.42, fPx.y * 1.35));
    float fGlow = exp(-fDist * 0.28) * splashFlash * splashFlash;
    if (fGlow > thresh * 0.42) {
      vec3 foamCol = mix(uSeaGlint, vec3(1.0, 0.99, 0.95), clamp(splashFlash * 0.75, 0.0, 0.85));
      col = mix(col, foamCol, clamp(fGlow * 0.76, 0.0, 0.80));
    }
  }

  // Natural pixel-art shooting star / comet streaking diagonally across the live sky
  if (vis > 0.005) {
    vec2 headPx = floor(uComet.xy * uResolution) + 0.5;
    vec2 pathVec = (uCometPath.zw - uCometPath.xy) * uResolution;
    float pathLen = max(1.0, length(pathVec));
    vec2 velDir = pathVec / pathLen;
    vec2 perpDir = vec2(-velDir.y, velDir.x);

    vec2 dPx = (px + 0.5) - headPx;
    float headDist = length(dPx);
    float along = -dot(dPx, velDir);
    float perp = abs(dot(dPx, perpDir));

    // Subtle Bayer-dithered atmospheric glow around the comet head
    float coma = exp(-headDist * 0.22) * 0.34 * vis;
    if (coma > thresh * 0.42) {
      col = mix(col, mix(uSkyLow, uSeaGlint, 0.76), clamp(coma, 0.0, 0.44));
    }

    // Slender, natural diagonal shooting-star tail dissolving into crisp pixel sparks
    float tailLen = 64.0;
    if (along >= -1.0 && along <= tailLen * 1.2 && perp <= 4.2) {
      float tailFrac = clamp(along / tailLen, 0.0, 1.0);
      float fade = pow(max(0.0, 1.0 - tailFrac), 1.65) * vis;
      float halfW = mix(1.55, 0.28, pow(tailFrac, 0.68));

      if (along >= 0.0 && along <= tailLen && perp <= halfW) {
        float coreFrac = clamp(1.0 - perp / max(0.30, halfW), 0.0, 1.0);
        float intensity = fade * (0.48 + 0.52 * coreFrac);
        if (intensity > thresh * 0.52) {
          vec3 emberCol = mix(uSkyLow, uSeaGlint, 0.72);
          vec3 hotCol = mix(uSeaGlint, vec3(1.0, 0.99, 0.94), clamp((1.0 - tailFrac * 1.45) * coreFrac, 0.0, 1.0));
          vec3 tailCol = mix(emberCol, hotCol, clamp(coreFrac * 0.72 + (1.0 - tailFrac) * 0.48, 0.0, 1.0));
          col = mix(col, tailCol, clamp(intensity * 1.12, 0.22, 0.95));
        }
      } else if (along > 4.0 && perp <= halfW + 1.8) {
        // Sparse fine 1px pixel embers shedding naturally behind the comet
        float sparkChance = hash12(px + floor(t * 28.0) * 7.13);
        float wakeFade = max(0.0, 1.0 - along / (tailLen * 1.2));
        if (sparkChance > 0.91 - wakeFade * 0.07) {
          col = mix(col, mix(uSeaGlint, vec3(1.0, 0.98, 0.92), 0.5), wakeFade * vis * 0.82);
        }
      }
    }

    // Crisp luminous pixel-art comet nucleus + delicate 1px star glint
    bool onCross = (abs(dPx.x) < 0.55 && abs(dPx.y) <= 2.6) || (abs(dPx.y) < 0.55 && abs(dPx.x) <= 2.6);
    if (onCross && headDist > 1.2) {
      float armFade = clamp(1.0 - headDist / 3.2, 0.0, 1.0) * vis;
      col = mix(col, vec3(1.0, 0.98, 0.92), armFade * 0.65);
    }
    if (headDist <= 1.85) {
      vec3 coreCol = headDist <= 1.05
        ? vec3(1.0, 0.995, 0.96)
        : mix(uSeaGlint, vec3(1.0, 0.98, 0.92), 0.72);
      col = mix(col, coreCol, vis);
    }
  }
  return col;
}

void main() {
  vec2 px = floor(gl_FragCoord.xy);
  vec2 uv = (px + 0.5) / uResolution;
  float aspect = uResolution.x / max(1.0, uResolution.y);
  float thresh = bayer4(px);
  float t = uReducedMotion > 0.5 ? 0.0 : uTime;

  vec2 par = (uReducedMotion > 0.5) ? vec2(0.0) : (uMouse - 0.5) * vec2(0.018, 0.011);
  float horizonY = 0.365 + par.y * 0.22;
  vec2 celOff = par * 0.22;
  vec2 activeCelPos = mix(uMoonPos, uSunPos, uDayProgress) - celOff;

  vec3 col;

  if (uv.y >= horizonY) {
    // O(1) cached sky lookup (twilight, stars, shooting stars, moon/sun, birds, clouds)
    col = sampleSky(uv);
  } else {
    float depth = clamp((horizonY - uv.y) / max(0.01, horizonY), 0.0, 1.0);
    vec2 seaUv = uv + par * 0.40;
    float rowY = px.y;

    vec3 waterBody = depth < 0.42
      ? ditherMix(uSeaTop, uSeaMid, depth / 0.42, thresh, 5.0)
      : ditherMix(uSeaMid, uSeaDeep, (depth - 0.42) / 0.58, thresh, 5.0);

    float perspY = 1.0 / (0.048 + depth);
    float nearMask = smoothstep(0.0, 0.11, depth);
    float chopBoost = 1.0 + uWindGust * 0.35 + uMicroRipple * 0.45;

    float c0 = cos(seaUv.x * 8.5 + perspY * 1.45 - uWavePhases.x);
    float c1 = cos(-seaUv.x * 16.0 + perspY * 2.95 - uWavePhases.y);
    float c2 = cos(seaUv.x * 28.0 + perspY * 5.60 - uWavePhases.z);
    float c3 = cos(-seaUv.x * 46.0 + perspY * 10.20 - uWavePhases.w);

    float dWaveX = (c0 * 0.24 - c1 * 0.28 + c2 * 0.24 * chopBoost - c3 * 0.16 * chopBoost) * (0.35 + 0.65 * nearMask);
    float dWaveY = (c0 * 0.34 + c1 * 0.36 + c2 * 0.28 * chopBoost + c3 * 0.18 * chopBoost) * (0.28 + 0.72 * nearMask);

    float splashRingVis = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 sp = uSplashes[i];
      if (sp.w <= 0.001 || sp.z > 1.85) continue;
      float age = sp.z;
      float rad = age * 0.125;
      vec2 scaled = (uv - sp.xy) * vec2(aspect * 0.48, 2.55);
      float dist = length(scaled);
      if (dist > 0.0005 && dist < rad + 0.065) {
        vec2 dir = scaled / dist;
        float decay = max(0.0, 1.0 - age / 1.85) * sp.w;
        float d1 = dist - rad;
        float d2 = dist - rad * 0.58;
        float g1 = -d1 * exp(-(d1 * d1) * 5555.5) * 120.0;
        float g2 = -d2 * exp(-(d2 * d2) * 10000.0) * 58.5;
        float radialSlope = (g1 + g2) * decay;
        dWaveX += dir.x * radialSlope * 0.42;
        dWaveY += dir.y * radialSlope * 0.72;

        float ring1 = smoothstep(0.015, 0.0, abs(d1)) * decay;
        float ring2 = smoothstep(0.010, 0.0, abs(d2)) * decay * 0.65;
        splashRingVis = max(splashRingVis, max(ring1, ring2));
      }
    }

    // 1-tap mirror reflection directly from cached uSkyTex
    vec2 reflUv = vec2(
      seaUv.x + dWaveX * 0.032,
      clamp(horizonY + (horizonY - uv.y) * 1.12 + dWaveY * 0.025, horizonY + 0.001, 0.999)
    );
    vec3 reflCol = sampleSky(reflUv);

    float fresnelBase = max(0.0, 1.0 - clamp(depth * 1.35, 0.0, 1.0));
    float f2 = fresnelBase * fresnelBase;
    float fresnel = clamp(0.06 + 0.84 * (f2 * f2) + dWaveY * 0.045 * (1.0 - depth * 0.45), 0.04, 0.94);
    col = mix(waterBody, reflCol, fresnel);

    float marineHaze = exp(-depth * 9.0) * 0.12;
    col = mix(col, mix(uSkyLow, uSeaTop, 0.36), marineHaze);

    float fromHor = (horizonY - uv.y) * uResolution.y;
    if (fromHor < 1.35) {
      col = mix(col, mix(uSeaTop, uSeaGlint, 0.35), 0.58);
    } else if (fromHor < 6.0) {
      float hReflect = (1.0 - fromHor / 6.0) * 0.18;
      if (hReflect > thresh * 0.85) {
        col = mix(col, uSkyLow, 0.36);
      }
    }

    col = applyFishSchool(col, uv, horizonY, t, thresh);

    // Slope-aligned moonlight/sunlight specular glints (LUT noise)
    float activeRefX = mix(mix(0.45, activeCelPos.x, 0.42), activeCelPos.x, uDayProgress);
    float coneHalfW = 0.046 + depth * 0.095;
    float distFromCenter = abs((uv.x + dWaveX * 0.015) - activeRefX);
    float envelope = exp(-(distFromCenter * distFromCenter) / (2.0 * coneHalfW * coneHalfW));

    float slopeAlign = smoothstep(0.08, 0.74, dWaveY * 0.82 + 0.36 - abs(dWaveX) * 0.22);
    float rowHash = hash11(rowY * 1.37);
    float rowActive = step(0.56 - uMicroRipple * 0.16 - uWindGust * 0.12, rowHash);
    float dashFreq = mix(64.0, 28.0, depth);
    float dashShift = t * (0.48 + rowHash * 0.55 + uWindGust * 1.15) * (rowHash > 0.5 ? 1.0 : -1.0);
    float dashVal = lutNoise(vec2(seaUv.x * dashFreq + dashShift, rowY * 0.92));
    float shimmer = envelope * rowActive * slopeAlign * smoothstep(0.52 - envelope * 0.14, 0.78, dashVal);
    shimmer *= (1.0 - depth * 0.35) * (1.0 + uWindGust * 0.30 + uMicroRipple * 0.55);

    if (shimmer > 0.24) {
      float bright = smoothstep(0.24, 0.70, shimmer);
      vec3 gCol = mix(uSeaGlint, vec3(1.0, 0.96, 0.86), bright * 0.44);
      col = mix(col, gCol, clamp(0.44 + bright * 0.48, 0.0, 0.92));
    }

    float ambGlint = lutNoise(vec2(seaUv.x * 46.0 - t * 0.35, rowY * 0.9));
    if (ambGlint > 0.85 && slopeAlign > 0.52 && depth < 0.58 && rowHash > 0.60) {
      col = mix(col, uSeaGlint, 0.28 * (1.0 - depth));
    }

    if (splashRingVis > thresh * 0.60) {
      col = mix(col, uSeaGlint, clamp(splashRingVis * 0.85, 0.30, 0.88));
    }
  }

  // 8 gravity water droplets
  for (int i = 0; i < 8; i++) {
    vec4 dr = uDrops[i];
    if (dr.z <= 0.01) continue;
    vec2 dPos = dr.xy - par * 0.40;
    vec2 dPx = abs(floor((uv - dPos) * uResolution));
    if (dPx.x < 1.1 && dPx.y < 1.1 && dr.z > thresh * 0.45) {
      col = mix(col, uSeaGlint, 0.92);
    }
  }

  // LAYER 4 — Optimized 3-tier arching wind-driven coastal grass meadow
  if (uv.y < 0.37) {
    float edgeDist = abs(uv.x - 0.5) * 2.0;

    float bankH = (0.048 + 0.068 * (edgeDist * sqrt(max(0.0, edgeDist))))
                * (0.86 + 0.24 * sin(uv.x * 16.0) + 0.12 * sin(uv.x * 39.0));
    if (uv.y < bankH) {
      float soilGrain = lutFbm3(vec2(uv.x * 92.0, uv.y * 58.0));
      float bankTone = clamp(uv.y / max(0.001, bankH) * 0.66 + soilGrain * 0.34, 0.0, 1.0);
      col = ditherMix(uGrassFront, uGrassMid, bankTone, thresh, 5.0);
      if (soilGrain > 0.79 && uv.y > bankH * 0.45 && thresh > 0.42) {
        col = mix(col, uGrassBack, 0.24);
      }
    }

    float mouseDy = max(0.0, uMouse.y - 0.24);
    float mouseProxY = exp(-(mouseDy * mouseDy) * 15.432) * 28.0 * uMouseActive;
    bool mouseActive = (uMouseActive > 0.01 && uReducedMotion < 0.5 && mouseProxY > 0.25);

    for (int layer = 0; layer < 3; layer++) {
      float layerMaxY = (layer == 0) ? 0.365 : (layer == 1) ? 0.315 : 0.275;
      if (uv.y > layerMaxY) continue;

      float lf = float(layer);
      float layerParallax = 0.65 + lf * 0.175;
      float parShiftPx = par.x * uResolution.x * layerParallax;
      float layerBend = (layer == 0) ? uGrassBend[0] : (layer == 1) ? uGrassBend[1] : uGrassBend[2];
      float springSway = layerBend * (26.0 + lf * 6.0);
      float gxPx = px.x + parShiftPx;
      float mousePxX = uMouse.x * uResolution.x + parShiftPx;

      float spacing = (layer == 0) ? 3.2 : (layer == 1) ? 3.8 : 4.6;
      float baseCell = floor(gxPx / spacing);
      float maxFrac = (layer == 0) ? 0.265 : (layer == 1) ? 0.215 : 0.175;
      float baseW = (layer == 0) ? 1.45 : (layer == 1) ? 1.90 : 2.55;
      int span = (layer == 0) ? 3 : (layer == 1) ? 3 : 2;

      bool hitBlade = false;
      bool hitRim = false;
      bool hitSeedHead = false;
      float bestTY = 0.0;
      float bestSeed = 0.0;
      float bestLightCatch = 0.5;

      for (int dc = -3; dc <= 3; dc++) {
        if (dc < -span || dc > span) continue;
        float cellId = baseCell + float(dc);
        float seed  = hash11(cellId * 1.17 + lf * 97.3);
        float seed2 = hash11(cellId * 2.71 + lf * 53.7);
        float cellCenter = (cellId + 0.12 + seed2 * 0.76) * spacing;

        float rootU = clamp((cellCenter - parShiftPx) / max(1.0, uResolution.x), 0.0, 1.0);
        float rootEdge = abs(rootU - 0.5) * 2.0;
        float rootBowl = 0.44 + 0.56 * (rootEdge * sqrt(max(0.0, rootEdge)));
        float clump = 0.80 + 0.24 * sin(cellId * 0.27 + lf * 2.1) + 0.14 * sin(cellId * 0.71 - lf * 1.3);

        float bladeH = uResolution.y * (0.085 + seed * maxFrac) * rootBowl * clump;
        float tY = px.y / max(1.0, bladeH);
        if (tY < 0.0 || tY > 1.0) continue;

        float seed3 = hash11(cellId * 4.13 + lf * 31.1);
        float sideBias = (rootU < 0.5) ? 0.22 : -0.22;
        float dirSign = (seed3 + sideBias > 0.5) ? 1.0 : -1.0;
        float baseArch = dirSign * (11.0 + seed2 * 22.0) * (0.68 + 0.42 * rootBowl);

        float gSin = max(0.0, 0.5 + 0.5 * sin(rootU * 5.2 - t * 0.95));
        float gustFront = gSin * gSin * gSin;
        float rollingWave = sin(rootU * 11.5 - t * 2.25 + lf * 0.45 + seed * 0.32) * (4.4 + seed * 3.2);
        float crossRipple = sin(rootU * 19.0 - t * 3.6 + cellId * 0.11) * 1.85;
        float tipFlutter = sin(t * (4.2 + seed * 1.8) + cellId * 0.83) * 1.2;
        float interactiveGust = uWindGust * (7.5 + 11.5 * sin(rootU * 8.2 - t * 5.9));
        float windSway = (2.2 + gustFront * 8.5 + rollingWave + crossRipple + springSway + interactiveGust)
                       * (0.76 + rootBowl * 0.30);

        float cursorBend = 0.0;
        if (mouseActive) {
          float dx = cellCenter - mousePxX;
          float adx = abs(dx);
          if (adx < 120.0) {
            float proxX = exp(-(dx * dx) * 0.0002583);
            cursorBend = (dx >= 0.0 ? 1.0 : -1.0) * proxX * mouseProxY * (1.0 - exp(-adx * 0.12));
          }
        }

        // Fast algebraic curve powers (zero pow() inside inner loop)
        float rtY = sqrt(tY);
        float tY2 = tY * tY;
        float tY15 = tY * rtY;
        float totalLean = baseArch + windSway + cursorBend;
        float bladeCurve = baseArch * mix(tY15, tY2, 0.44)
                         + windSway * mix(tY, tY15, 0.60)
                         + tipFlutter * tY2
                         + cursorBend * tY15
                         + sin(tY * 3.4 + seed * 6.2831) * 1.25 * tY;

        float dxBlade = gxPx - (cellCenter + bladeCurve);
        float halfW = mix(baseW, 0.38, mix(rtY, tY, 0.44));

        if (abs(dxBlade) <= halfW) {
          hitBlade = true;
          bestTY = tY;
          bestSeed = seed;
          float toLight = (activeCelPos.x >= rootU) ? 1.0 : -1.0;
          float leanDir = (totalLean >= 0.0) ? -1.0 : 1.0;
          float litSide = mix(leanDir, toLight, 0.45) >= 0.0 ? 1.0 : -1.0;
          hitRim = (dxBlade * litSide > halfW - 1.15) && (tY > 0.28);
          hitSeedHead = (layer == 0 && tY > 0.80 && seed2 > 0.56);
          float towardLight = clamp((totalLean * toLight) / 26.0, -0.35, 1.0);
          float sunDx = (rootU - activeCelPos.x) * 1.85;
          float sunProx = exp(-(sunDx * sunDx));
          bestLightCatch = clamp(0.42 + towardLight * 0.42 + sunProx * 0.22, 0.18, 1.0);
        }
      }

      if (hitBlade) {
        vec3 gCol = (layer == 0) ? uGrassBack : (layer == 1) ? uGrassMid : uGrassFront;
        float rootAO = smoothstep(0.0, 0.38, bestTY);
        gCol = mix(uGrassFront * 0.65, gCol, 0.32 + 0.68 * rootAO);
        float tipCurveGlow = smoothstep(0.26, 0.97, bestTY) * bestLightCatch;

        if (layer == 0) {
          gCol = mix(uGrassMid, uGrassBack, 0.28 + 0.72 * tipCurveGlow);
          gCol = mix(uGrassFront * 0.70, gCol, 0.34 + rootAO * 0.66);
          if (hitRim || hitSeedHead || (tipCurveGlow * (0.48 + 0.52 * bestSeed) > thresh)) {
            gCol = mix(gCol, uGrassTip, hitSeedHead ? 0.92 : clamp(0.55 + bestLightCatch * 0.32, 0.0, 0.90));
          }
        } else if (layer == 1) {
          if (hitRim && bestTY > 0.32) {
            gCol = mix(gCol, mix(uGrassBack, uGrassTip, bestLightCatch * 0.42), 0.74);
          } else if (bestTY > 0.64 && (tipCurveGlow - 0.36) > thresh * 0.85) {
            gCol = mix(gCol, uGrassTip, 0.38 * bestLightCatch);
          }
        } else {
          gCol = mix(gCol, uGrassMid, bestTY * 0.20 * bestLightCatch);
          if (hitRim && bestTY > 0.42 && bestSeed > 0.30) {
            gCol = mix(gCol, mix(uGrassBack, uGrassTip, bestLightCatch * 0.32), 0.68);
          } else if (bestTY > 0.80 && bestSeed > 0.58) {
            gCol = mix(gCol, uGrassTip, 0.42 * bestLightCatch);
          }
        }
        col = gCol;
      }
    }
  }

  col = applyAmbientComet(col, px, uv, horizonY, t, thresh);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export interface LandscapeOptions {
  onIntroImpact?: () => void;
}

export interface LandscapeController {
  setTheme: (isLight: boolean, instant?: boolean) => void;
  setPalette: (id: PaletteId, instant?: boolean) => void;
  triggerWindGust: () => void;
  triggerMicroRipple: () => void;
  handleBackgroundClick: (clientX: number, clientY: number) => 'toggle-theme' | 'sea-splash' | 'none';
  isOverCelestial: (clientX: number, clientY: number) => boolean;
  setCelestialHover: (hovered: boolean) => void;
  destroy: () => void;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpRGB = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t)
];

const mixWorldPaletteCopy = (a: WorldPalette, b: WorldPalette, t: number): WorldPalette => ({
  skyTop: lerpRGB(a.skyTop, b.skyTop, t),
  skyMid: lerpRGB(a.skyMid, b.skyMid, t),
  skyLow: lerpRGB(a.skyLow, b.skyLow, t),
  cloudHi: lerpRGB(a.cloudHi, b.cloudHi, t),
  cloudLit: lerpRGB(a.cloudLit, b.cloudLit, t),
  cloudShad: lerpRGB(a.cloudShad, b.cloudShad, t),
  moon: lerpRGB(a.moon, b.moon, t),
  sun: lerpRGB(a.sun, b.sun, t),
  seaTop: lerpRGB(a.seaTop, b.seaTop, t),
  seaMid: lerpRGB(a.seaMid, b.seaMid, t),
  seaDeep: lerpRGB(a.seaDeep, b.seaDeep, t),
  seaGlint: lerpRGB(a.seaGlint, b.seaGlint, t),
  grassBack: lerpRGB(a.grassBack, b.grassBack, t),
  grassMid: lerpRGB(a.grassMid, b.grassMid, t),
  grassFront: lerpRGB(a.grassFront, b.grassFront, t),
  grassTip: lerpRGB(a.grassTip, b.grassTip, t)
});

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error('PixelLandscape shader compile error:', gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function linkProgram(gl: WebGL2RenderingContext, vs: WebGLShader, fs: WebGLShader): WebGLProgram | null {
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('PixelLandscape link error:', gl.getProgramInfoLog(p));
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

/**
 * Generates a tileable 256x256 RGBA8 noise LUT in <2ms on CPU:
 *   R = periodic value noise (period 16)
 *   G = 2-octave FBM (periods 16, 32)
 *   B = 3-octave FBM (periods 16, 32, 64)
 *   A = crisp per-pixel hash grain
 */
function createNoiseTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
  const size = 256;
  const data = new Uint8Array(size * size * 4);

  const hash2 = (ix: number, iy: number, seed: number) => {
    let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967295;
  };

  const samplePeriodic = (x: number, y: number, period: number, seed: number) => {
    const fx = (x / size) * period;
    const fy = (y / size) * period;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const mask = period - 1;
    const x0 = ix & mask;
    const x1 = (ix + 1) & mask;
    const y0 = iy & mask;
    const y1 = (iy + 1) & mask;

    const a = hash2(x0, y0, seed);
    const b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed);
    const d = hash2(x1, y1, seed);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
  };

  let ptr = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o1 = samplePeriodic(x, y, 16, 11);
      const o2 = samplePeriodic(x, y, 32, 37);
      const o3 = samplePeriodic(x, y, 64, 73);
      const fbm2 = (o1 * 0.6667 + o2 * 0.3333);
      const fbm3 = (o1 * 0.5714 + o2 * 0.2857 + o3 * 0.1429);
      const grain = hash2(x, y, 131);

      data[ptr++] = Math.round(o1 * 255);
      data[ptr++] = Math.round(fbm2 * 255);
      data[ptr++] = Math.round(fbm3 * 255);
      data[ptr++] = Math.round(grain * 255);
    }
  }

  const tex = gl.createTexture();
  if (!tex) return null;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  return tex;
}

export function initPixelLandscape(
  canvas: HTMLCanvasElement,
  initialPalette: PaletteId,
  initialLight: boolean,
  opts?: LandscapeOptions
): LandscapeController | null {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: 'default',
    preserveDrawingBuffer: false
  });

  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const skyFs = compileShader(gl, gl.FRAGMENT_SHADER, SKY_FRAG_SRC);
  const sceneFs = compileShader(gl, gl.FRAGMENT_SHADER, SCENE_FRAG_SRC);
  if (!vs || !skyFs || !sceneFs) return null;

  const skyProg = linkProgram(gl, vs, skyFs);
  const sceneProg = linkProgram(gl, vs, sceneFs);
  if (!skyProg || !sceneProg) return null;

  const noiseTex = createNoiseTexture(gl);
  const skyTex = gl.createTexture();
  const skyFbo = gl.createFramebuffer();
  if (!noiseTex || !skyTex || !skyFbo) return null;

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, skyTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const USky = (name: string) => gl.getUniformLocation(skyProg, name);
  const skyLoc = {
    uNoiseTex: USky('uNoiseTex'),
    uTime: USky('uTime'),
    uResolution: USky('uResolution'),
    uSkyRes: USky('uSkyRes'),
    uMouse: USky('uMouse'),
    uDayProgress: USky('uDayProgress'),
    uReducedMotion: USky('uReducedMotion'),
    uCloudOffset: USky('uCloudOffset'),
    uMoonPos: USky('uMoonPos'),
    uSunPos: USky('uSunPos'),
    uCelestialHover: USky('uCelestialHover'),
    skyTop: USky('uSkyTop'),
    skyMid: USky('uSkyMid'),
    skyLow: USky('uSkyLow'),
    cloudHi: USky('uCloudHi'),
    cloudLit: USky('uCloudLit'),
    cloudShad: USky('uCloudShad'),
    moon: USky('uMoonCol'),
    sun: USky('uSunCol')
  };

  const UScene = (name: string) => gl.getUniformLocation(sceneProg, name);
  const sceneLoc = {
    uNoiseTex: UScene('uNoiseTex'),
    uSkyTex: UScene('uSkyTex'),
    uTime: UScene('uTime'),
    uResolution: UScene('uResolution'),
    uMouse: UScene('uMouse'),
    uMouseActive: UScene('uMouseActive'),
    uDayProgress: UScene('uDayProgress'),
    uWindGust: UScene('uWindGust'),
    uMicroRipple: UScene('uMicroRipple'),
    uReducedMotion: UScene('uReducedMotion'),
    uComet: UScene('uComet'),
    uCometPath: UScene('uCometPath'),
    uWavePhases: UScene('uWavePhases'),
    uGrassBend: UScene('uGrassBend[0]'),
    uMoonPos: UScene('uMoonPos'),
    uSunPos: UScene('uSunPos'),
    uSplashes: UScene('uSplashes[0]'),
    uDrops: UScene('uDrops[0]'),
    skyTop: UScene('uSkyTop'),
    skyMid: UScene('uSkyMid'),
    skyLow: UScene('uSkyLow'),
    seaTop: UScene('uSeaTop'),
    seaMid: UScene('uSeaMid'),
    seaDeep: UScene('uSeaDeep'),
    seaGlint: UScene('uSeaGlint'),
    grassBack: UScene('uGrassBack'),
    grassMid: UScene('uGrassMid'),
    grassFront: UScene('uGrassFront'),
    grassTip: UScene('uGrassTip')
  };

  // Bind static texture unit samplers once
  gl.useProgram(skyProg);
  gl.uniform1i(skyLoc.uNoiseTex, 0);
  gl.useProgram(sceneProg);
  gl.uniform1i(sceneLoc.uNoiseTex, 0);
  gl.uniform1i(sceneLoc.uSkyTex, 1);

  let reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onMqChange = (e: MediaQueryListEvent) => {
    reducedMotion = e.matches;
    skyDirty = true;
    if (reducedMotion) renderSingleFrame(performance.now());
  };
  mq.addEventListener?.('change', onMqChange);

  // Crisp painterly virtual pixel resolution + adaptive quality scaler
  let vw = 560;
  let vh = 315;
  let skyH = 210;
  let resScale = 1.0;
  let skyDirty = true;

  const resize = () => {
    const cw = Math.max(1, window.innerWidth);
    const ch = Math.max(1, window.innerHeight);
    const baseW = Math.max(360, Math.min(580, Math.round(cw / 2.5)));
    vw = Math.max(300, Math.round(baseW * resScale));
    vh = Math.max(176, Math.round(vw * (ch / cw)));
    skyH = Math.max(120, Math.ceil(vh * SKY_Y_SPAN) + 2);

    canvas.width = vw;
    canvas.height = vh;

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, skyTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, vw, skyH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, skyFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, skyTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    skyDirty = true;
  };
  resize();

  // Day/Night orbital transition (900ms cubic ease-in-out)
  let dayProgress = initialLight ? 1 : 0;
  let dayFrom = dayProgress;
  let dayTarget = dayProgress;
  let dayStart = 0;
  const DAY_DURATION = 900;

  // Palette smooth lerp (400ms) with pre-allocated Float32Array buffers (0 per-frame allocs)
  let currentPaletteId: PaletteId = PALETTES[initialPalette] ? initialPalette : 'nile-silt';
  let palFromNight: WorldPalette = PALETTES[currentPaletteId].night;
  let palFromDay: WorldPalette = PALETTES[currentPaletteId].day;
  let palToNight: WorldPalette = PALETTES[currentPaletteId].night;
  let palToDay: WorldPalette = PALETTES[currentPaletteId].day;
  let palStart = 0;
  let palLerp = 1;
  const PAL_DURATION = 400;

  const activePal: Record<PaletteKey, Float32Array> = {
    skyTop: new Float32Array(3),
    skyMid: new Float32Array(3),
    skyLow: new Float32Array(3),
    cloudHi: new Float32Array(3),
    cloudLit: new Float32Array(3),
    cloudShad: new Float32Array(3),
    moon: new Float32Array(3),
    sun: new Float32Array(3),
    seaTop: new Float32Array(3),
    seaMid: new Float32Array(3),
    seaDeep: new Float32Array(3),
    seaGlint: new Float32Array(3),
    grassBack: new Float32Array(3),
    grassMid: new Float32Array(3),
    grassFront: new Float32Array(3),
    grassTip: new Float32Array(3)
  };

  let paletteDirtySky = true;
  let paletteDirtyScene = true;

  const recomputeActivePalette = () => {
    for (let i = 0; i < PALETTE_KEYS.length; i++) {
      const k = PALETTE_KEYS[i];
      const fn = palFromNight[k];
      const tn = palToNight[k];
      const fd = palFromDay[k];
      const td = palToDay[k];
      const out = activePal[k];
      for (let c = 0; c < 3; c++) {
        const nVal = fn[c] + (tn[c] - fn[c]) * palLerp;
        const dVal = fd[c] + (td[c] - fd[c]) * palLerp;
        out[c] = nVal + (dVal - nVal) * dayProgress;
      }
    }
    paletteDirtySky = true;
    paletteDirtyScene = true;
  };
  recomputeActivePalette();

  // Interactive pointer + gust + ripples + atmospheric phases
  const mouse = { tx: 0.5, ty: 0.5, x: 0.5, y: 0.5, active: 0, targetActive: 0 };
  let lastSkyMouseX = 0.5;
  let lastSkyMouseY = 0.5;
  let lastSkyRenderMs = -9999;

  let windGust = 0;
  let microRipple = 0;
  let cloudOffset = 0;
  let simulationTime = 0;
  let celestialHover = 0;
  let celestialHoverTarget = 0;
  let lastPointerMoveMs = -9999;
  let lastFramePaintMs = -9999;
  const wavePhases = new Float32Array(4);
  const waveOmegas = [6.0, 2.7, 1.1, 0.43].map((len) => {
    const k = (Math.PI * 2) / len;
    return Math.sqrt(9.81 * k * Math.tanh(k * 3.2));
  });
  const grassBendBuf = new Float32Array(3);
  const grassMotion = [0.55, 0.8, 1.1].map((frequency, i) => ({
    angle: 0.035,
    velocity: 0,
    omega: Math.PI * 2 * frequency,
    damping: 0.42 + i * 0.04
  }));
  grassMotion.forEach((blade, i) => { grassBendBuf[i] = blade.angle; });

  const scalarHash = (n: number) => {
    const x = Math.sin(n * 127.1 + 31.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const sampleGust = (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    return lerp(scalarHash(i), scalarHash(i + 1), s);
  };

  interface Splash { x: number; y: number; born: number; strength: number; }
  const splashes: Splash[] = [];
  const pushSplash = (x: number, y: number, strength = 1.0) => {
    splashes.push({ x, y, born: performance.now(), strength });
    if (splashes.length > 3) splashes.shift();
  };

  interface Droplet { x: number; y: number; vx: number; vy: number; alpha: number; }
  const drops: Droplet[] = Array.from({ length: 8 }, () => ({ x: -1, y: -1, vx: 0, vy: 0, alpha: 0 }));

  const spawnDroplets = (x: number, y: number) => {
    for (let i = 0; i < drops.length; i++) {
      const spread = (i / (drops.length - 1) - 0.5) * 0.11 + (Math.random() - 0.5) * 0.018;
      drops[i].x = x;
      drops[i].y = y + 0.005;
      drops[i].vx = spread;
      drops[i].vy = 0.085 + Math.random() * 0.07;
      drops[i].alpha = 1.0;
    }
  };

  const getCelestialCoords = (dp: number): { moon: [number, number]; sun: [number, number] } => {
    const mt = dp;
    const moonX = 0.37 - mt * 0.14;
    const moonY = 0.87 - mt * mt * 0.56 - mt * 0.05;

    const st = 1 - dp;
    const sunX = 0.63 + st * 0.14;
    const sunY = 0.86 - st * st * 0.56 - st * 0.05;

    return { moon: [moonX, moonY], sun: [sunX, sunY] };
  };

  const onPointerMove = (e: PointerEvent) => {
    mouse.tx = e.clientX / Math.max(1, window.innerWidth);
    mouse.ty = 1.0 - e.clientY / Math.max(1, window.innerHeight);
    mouse.targetActive = 1;
    lastPointerMoveMs = performance.now();
  };
  const onPointerLeave = () => {
    mouse.targetActive = 0;
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', resize);

  const splashBuf = new Float32Array(3 * 4);
  const dropBuf = new Float32Array(8 * 4);

  const startTime = performance.now();
  let lastTime = startTime;
  let rafId = 0;

  // Living ambient comets & occasional ocean-breach ripples in the background
  interface AmbientComet {
    active: boolean;
    bornMs: number;
    durationMs: number;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    hitsSea: boolean;
    splashed: boolean;
    splashBornMs: number;
  }

  const comet: AmbientComet = {
    active: false,
    bornMs: 0,
    durationMs: 700,
    startX: 0.25,
    startY: 1.04,
    endX: 0.55,
    endY: 0.25,
    hitsSea: true,
    splashed: false,
    splashBornMs: -9999
  };

  let nextCometMs = startTime + 2400 + Math.random() * 1400;
  let nextAmbientRippleMs = startTime + 8500 + Math.random() * 5500;

  const spawnAmbientComet = (now: number) => {
    const hitsSea = Math.random() < 0.65;
    if (hitsSea) {
      const endX = 0.14 + Math.random() * 0.72;
      const endY = 0.19 + Math.random() * 0.12;
      const fromLeft = endX > 0.5 ? (Math.random() < 0.76) : (Math.random() < 0.24);
      const slant = 0.20 + Math.random() * 0.26;
      comet.startX = Math.max(0.04, Math.min(0.96, endX + (fromLeft ? -slant : slant)));
      comet.startY = 1.04;
      comet.endX = endX;
      comet.endY = endY;
      comet.durationMs = 620 + Math.random() * 240;
    } else {
      // High-sky grazing shooting star
      const fromLeft = Math.random() < 0.5;
      comet.startX = fromLeft ? (0.06 + Math.random() * 0.42) : (0.52 + Math.random() * 0.42);
      comet.startY = 0.92 + Math.random() * 0.10;
      const spanX = 0.24 + Math.random() * 0.22;
      comet.endX = Math.max(0.06, Math.min(0.94, comet.startX + (fromLeft ? spanX : -spanX)));
      comet.endY = 0.54 + Math.random() * 0.18;
      comet.durationMs = 540 + Math.random() * 220;
    }
    comet.hitsSea = hitsSea;
    comet.splashed = false;
    comet.bornMs = now;
    comet.active = true;
    nextCometMs = now + 6000 + Math.random() * 7000;
  };

  // Adaptive frame-time guard (steps resolution down smoothly if a weak GPU lags)
  let frameCount = 0;
  let frameDeltaEma = 16.6;
  let lastScaleDropMs = startTime;

  // Immediate entrance callback — no waiting on any intro animation
  opts?.onIntroImpact?.();

  const uploadSkyPalette = () => {
    gl.uniform3fv(skyLoc.skyTop, activePal.skyTop);
    gl.uniform3fv(skyLoc.skyMid, activePal.skyMid);
    gl.uniform3fv(skyLoc.skyLow, activePal.skyLow);
    gl.uniform3fv(skyLoc.cloudHi, activePal.cloudHi);
    gl.uniform3fv(skyLoc.cloudLit, activePal.cloudLit);
    gl.uniform3fv(skyLoc.cloudShad, activePal.cloudShad);
    gl.uniform3fv(skyLoc.moon, activePal.moon);
    gl.uniform3fv(skyLoc.sun, activePal.sun);
    paletteDirtySky = false;
  };

  const uploadScenePalette = () => {
    gl.uniform3fv(sceneLoc.skyTop, activePal.skyTop);
    gl.uniform3fv(sceneLoc.skyMid, activePal.skyMid);
    gl.uniform3fv(sceneLoc.skyLow, activePal.skyLow);
    gl.uniform3fv(sceneLoc.seaTop, activePal.seaTop);
    gl.uniform3fv(sceneLoc.seaMid, activePal.seaMid);
    gl.uniform3fv(sceneLoc.seaDeep, activePal.seaDeep);
    gl.uniform3fv(sceneLoc.seaGlint, activePal.seaGlint);
    gl.uniform3fv(sceneLoc.grassBack, activePal.grassBack);
    gl.uniform3fv(sceneLoc.grassMid, activePal.grassMid);
    gl.uniform3fv(sceneLoc.grassFront, activePal.grassFront);
    gl.uniform3fv(sceneLoc.grassTip, activePal.grassTip);
    paletteDirtyScene = false;
  };

  const renderSingleFrame = (now: number) => {
    const rawDeltaMs = now - lastTime;
    const dt = Math.min(0.05, Math.max(0.001, rawDeltaMs * 0.001));
    lastTime = now;
    if (!reducedMotion) simulationTime += dt;
    const elapsed = simulationTime;

    // 1. Day/Night orbital arc & palette lerp (only recompute activePal when animating)
    let palChanged = false;
    if (dayProgress !== dayTarget) {
      const p = Math.min(1, (now - dayStart) / DAY_DURATION);
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      dayProgress = lerp(dayFrom, dayTarget, eased);
      if (p >= 1) dayProgress = dayTarget;
      palChanged = true;
    }

    if (palLerp < 1) {
      const p = Math.min(1, (now - palStart) / PAL_DURATION);
      palLerp = 1 - Math.pow(1 - p, 3);
      if (p >= 1) palLerp = 1;
      palChanged = true;
    }

    if (palChanged) {
      recomputeActivePalette();
    }

    // 2. Pointer inertia + wind, micro-ripple & celestial hover decay
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 8.5);
    mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 8.5);
    mouse.active += (mouse.targetActive - mouse.active) * Math.min(1, dt * 6.0);
    const prevCelHover = celestialHover;
    celestialHover += (celestialHoverTarget - celestialHover) * Math.min(1, dt * 10.0);
    if (Math.abs(celestialHover - celestialHoverTarget) < 0.005) celestialHover = celestialHoverTarget;
    const celHoverChanged = Math.abs(celestialHover - prevCelHover) > 0.002;
    windGust = windGust > 0.001 ? windGust * Math.pow(0.18, dt) : 0;
    microRipple = microRipple > 0.001 ? microRipple * Math.pow(0.08, dt) : 0;

    // 3. Living background comets & subtle ambient ocean ripples
    let cometHeadX = comet.endX;
    let cometHeadY = comet.endY;
    let cometVis = 0.0;
    let cometSplashFlash = 0.0;

    if (!reducedMotion) {
      if (!comet.active && now >= nextCometMs) {
        spawnAmbientComet(now);
      }

      if (comet.active) {
        const tComet = (now - comet.bornMs) / comet.durationMs;
        if (tComet < 1.0) {
          const travel = tComet * (0.42 + 0.58 * tComet);
          cometHeadX = lerp(comet.startX, comet.endX, travel);
          cometHeadY = lerp(comet.startY, comet.endY, travel);
          const fadeIn = Math.min(1.0, tComet * 5.0);
          const fadeOut = comet.hitsSea ? 1.0 : Math.max(0.0, 1.0 - Math.max(0, (tComet - 0.68) / 0.32));
          // Slightly softer in full bright daylight so comets still feel natural
          const skyScale = lerp(1.0, 0.58, dayProgress);
          cometVis = fadeIn * fadeOut * skyScale;
        } else {
          if (comet.hitsSea && !comet.splashed) {
            comet.splashed = true;
            comet.splashBornMs = now;
            pushSplash(comet.endX, comet.endY, 1.45);
            spawnDroplets(comet.endX, comet.endY);
            windGust = Math.max(windGust, 0.72);
            microRipple = Math.max(microRipple, 0.65);
          }
          comet.active = false;
        }
      }

      if (comet.splashed) {
        const flashAge = (now - comet.splashBornMs) / 280;
        if (flashAge >= 0 && flashAge < 1.0) {
          cometSplashFlash = 1.0 - flashAge;
        }
      }

      // Subtle random open-sea water ripple every ~9-16s for living ocean feel
      if (now >= nextAmbientRippleMs) {
        nextAmbientRippleMs = now + 9000 + Math.random() * 7000;
        if (splashes.length === 0) {
          const rx = 0.16 + Math.random() * 0.68;
          const ry = 0.19 + Math.random() * 0.13;
          pushSplash(rx, ry, 0.78);
        }
      }
    }

    // 4. Update atmospheric cloud drift, dispersive wave phases, grass springs & droplets
    if (!reducedMotion) {
      cloudOffset += dt * 0.0035 * (1 + windGust * 0.22);
      for (let i = 0; i < 4; i++) {
        wavePhases[i] += waveOmegas[i] * dt;
      }
      for (let i = 0; i < grassMotion.length; i++) {
        const blade = grassMotion[i];
        const gust = sampleGust(elapsed * 0.48 - i * 0.41);
        const target = 0.025 + gust * gust * 0.19 + windGust * 0.045;
        const acceleration = blade.omega * blade.omega * (target - blade.angle)
          - 2 * blade.damping * blade.omega * blade.velocity;
        blade.velocity += acceleration * dt;
        blade.angle += blade.velocity * dt;
        grassBendBuf[i] = blade.angle;
      }

      for (let i = 0; i < drops.length; i++) {
        const dr = drops[i];
        if (dr.alpha > 0.01) {
          dr.x += dr.vx * dt;
          dr.y += dr.vy * dt;
          dr.vy -= 0.42 * dt;
          dr.alpha = Math.max(0, dr.alpha - dt * 1.35);
        }
      }
    }

    while (splashes.length > 0 && (now - splashes[0].born) * 0.001 > 1.85) {
      splashes.shift();
    }

    splashBuf.fill(0);
    for (let i = 0; i < splashes.length; i++) {
      const sp = splashes[i];
      splashBuf[i * 4] = sp.x;
      splashBuf[i * 4 + 1] = sp.y;
      splashBuf[i * 4 + 2] = (now - sp.born) * 0.001;
      splashBuf[i * 4 + 3] = sp.strength;
    }

    dropBuf.fill(0);
    for (let i = 0; i < drops.length; i++) {
      const dr = drops[i];
      dropBuf[i * 4] = dr.x;
      dropBuf[i * 4 + 1] = dr.y;
      dropBuf[i * 4 + 2] = dr.alpha;
      dropBuf[i * 4 + 3] = 0;
    }

    const cel = getCelestialCoords(dayProgress);

    // 5. Pass 1: Update Offscreen Sky FBO only when needed (temporal cache)
    const meteorActive = dayProgress < 0.55 && (
      ((elapsed + 22.0) % 23.0) < 1.25 || ((elapsed + 9.0) % 37.0) < 1.25
    );
    const mouseMovedSky = Math.abs(mouse.x - lastSkyMouseX) > 0.0008
      || Math.abs(mouse.y - lastSkyMouseY) > 0.0008;
    const skyIntervalMs = dayProgress > 0.12 ? 33 : 50; // 30fps for day birds, 20fps for calm night drift
    const shouldRenderSky = skyDirty
      || palChanged
      || celHoverChanged
      || mouseMovedSky
      || meteorActive
      || (now - lastSkyRenderMs) >= skyIntervalMs;

    if (shouldRenderSky) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, skyFbo);
      gl.viewport(0, 0, vw, skyH);
      gl.useProgram(skyProg);
      if (paletteDirtySky) uploadSkyPalette();

      gl.uniform1f(skyLoc.uTime, elapsed);
      gl.uniform2f(skyLoc.uResolution, vw, vh);
      gl.uniform2f(skyLoc.uSkyRes, vw, skyH);
      gl.uniform2f(skyLoc.uMouse, mouse.x, mouse.y);
      gl.uniform1f(skyLoc.uDayProgress, dayProgress);
      gl.uniform1f(skyLoc.uReducedMotion, reducedMotion ? 1.0 : 0.0);
      gl.uniform1f(skyLoc.uCloudOffset, cloudOffset);
      gl.uniform2f(skyLoc.uMoonPos, cel.moon[0], cel.moon[1]);
      gl.uniform2f(skyLoc.uSunPos, cel.sun[0], cel.sun[1]);
      gl.uniform1f(skyLoc.uCelestialHover, celestialHover);

      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      skyDirty = false;
      lastSkyMouseX = mouse.x;
      lastSkyMouseY = mouse.y;
      lastSkyRenderMs = now;
    }

    // 6. Pass 2: Full-viewport Scene Composite (cached sky + reflected sea + grass + intro)
    gl.viewport(0, 0, vw, vh);
    gl.useProgram(sceneProg);
    if (paletteDirtyScene) uploadScenePalette();

    gl.uniform1f(sceneLoc.uTime, elapsed);
    gl.uniform2f(sceneLoc.uResolution, vw, vh);
    gl.uniform2f(sceneLoc.uMouse, mouse.x, mouse.y);
    gl.uniform1f(sceneLoc.uMouseActive, mouse.active);
    gl.uniform1f(sceneLoc.uDayProgress, dayProgress);
    gl.uniform1f(sceneLoc.uWindGust, windGust);
    gl.uniform1f(sceneLoc.uMicroRipple, microRipple);
    gl.uniform1f(sceneLoc.uReducedMotion, reducedMotion ? 1.0 : 0.0);
    gl.uniform4f(sceneLoc.uComet, cometHeadX, cometHeadY, cometVis, cometSplashFlash);
    gl.uniform4f(sceneLoc.uCometPath, comet.startX, comet.startY, comet.endX, comet.endY);
    gl.uniform4fv(sceneLoc.uWavePhases, wavePhases);
    gl.uniform1fv(sceneLoc.uGrassBend, grassBendBuf);
    gl.uniform2f(sceneLoc.uMoonPos, cel.moon[0], cel.moon[1]);
    gl.uniform2f(sceneLoc.uSunPos, cel.sun[0], cel.sun[1]);
    gl.uniform4fv(sceneLoc.uSplashes, splashBuf);
    gl.uniform4fv(sceneLoc.uDrops, dropBuf);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 7. Adaptive resolution guard (steps down gently on slow/integrated GPUs)
    frameCount++;
    if (!reducedMotion && frameCount > 12 && rawDeltaMs > 4 && rawDeltaMs < 250) {
      frameDeltaEma = frameDeltaEma * 0.9 + rawDeltaMs * 0.1;
      if (
        frameCount > 36 &&
        frameDeltaEma > 28 &&
        resScale > 0.68 &&
        now - lastScaleDropMs > 2500
      ) {
        resScale = resScale > 0.85 ? 0.80 : 0.65;
        frameDeltaEma = 18;
        lastScaleDropMs = now;
        resize();
      }
    }
  };

  let running = true;
  const loop = (now: number) => {
    if (!running || document.hidden) return;
    if (!reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    // Adaptive FPS pacing: 60fps burst during interaction/transitions, 30fps calm idle
    // Also caps 120Hz/144Hz monitors to 60fps max so GPU never burns double frames.
    const isInteractive =
      comet.active ||
      dayProgress !== dayTarget ||
      palLerp < 1 ||
      (now - lastPointerMoveMs) < 480 ||
      windGust > 0.04 ||
      microRipple > 0.04 ||
      splashes.length > 0 ||
      Math.abs(celestialHover - celestialHoverTarget) > 0.01;
    const minIntervalMs = isInteractive ? 15.5 : 32.5;
    if (now - lastFramePaintMs < minIntervalMs) return;
    lastFramePaintMs = now;
    renderSingleFrame(now);
  };

  const onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
    } else if (running) {
      lastTime = performance.now();
      skyDirty = true;
      if (reducedMotion) renderSingleFrame(lastTime);
      else rafId = requestAnimationFrame(loop);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  // Render frame 0 immediately so the sky FBO is primed before the first RAF tick
  renderSingleFrame(startTime);
  if (!reducedMotion) {
    rafId = requestAnimationFrame(loop);
  }

  const isOverCelestial = (clientX: number, clientY: number): boolean => {
    const ux = clientX / Math.max(1, window.innerWidth);
    const uy = 1.0 - clientY / Math.max(1, window.innerHeight);
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const cel = getCelestialCoords(dayProgress);
    const target = dayProgress < 0.5 ? cel.moon : cel.sun;
    const dx = (ux - target[0]) * aspect;
    const dy = uy - target[1];
    return dx * dx + dy * dy <= 0.075 * 0.075;
  };

  return {
    setTheme(isLight: boolean, instant = false) {
      const next = isLight ? 1 : 0;
      if (instant || reducedMotion) {
        dayProgress = next;
        dayFrom = next;
        dayTarget = next;
        recomputeActivePalette();
        skyDirty = true;
        renderSingleFrame(performance.now());
      } else {
        dayFrom = dayProgress;
        dayTarget = next;
        dayStart = performance.now();
        skyDirty = true;
      }
    },
    setPalette(id: PaletteId, instant = false) {
      if (!PALETTES[id]) return;
      const now = performance.now();
      const curNight = mixWorldPaletteCopy(palFromNight, palToNight, palLerp);
      const curDay = mixWorldPaletteCopy(palFromDay, palToDay, palLerp);
      currentPaletteId = id;
      palFromNight = curNight;
      palFromDay = curDay;
      palToNight = PALETTES[id].night;
      palToDay = PALETTES[id].day;
      if (instant || reducedMotion) {
        palLerp = 1;
        recomputeActivePalette();
        skyDirty = true;
        renderSingleFrame(now);
      } else {
        palStart = now;
        palLerp = 0;
        skyDirty = true;
      }
    },
    triggerWindGust() {
      if (reducedMotion) return;
      windGust = Math.min(1.6, windGust + 1.05);
    },
    triggerMicroRipple() {
      if (reducedMotion) return;
      microRipple = Math.min(1.4, microRipple + 0.9);
    },
    handleBackgroundClick(clientX: number, clientY: number) {
      if (isOverCelestial(clientX, clientY)) {
        return 'toggle-theme';
      }
      const ux = clientX / Math.max(1, window.innerWidth);
      const uy = 1.0 - clientY / Math.max(1, window.innerHeight);
      if (uy >= 0.14 && uy <= 0.37) {
        const wy = Math.min(0.35, Math.max(0.18, uy));
        pushSplash(ux, wy, 1.25);
        if (!reducedMotion) {
          spawnDroplets(ux, wy);
          microRipple = Math.min(1.4, microRipple + 0.5);
        }
        return 'sea-splash';
      }
      return 'none';
    },
    isOverCelestial,
    setCelestialHover(hovered: boolean) {
      celestialHoverTarget = hovered ? 1 : 0;
      skyDirty = true;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      mq.removeEventListener?.('change', onMqChange);
      gl.deleteFramebuffer(skyFbo);
      gl.deleteTexture(skyTex);
      gl.deleteTexture(noiseTex);
      gl.deleteProgram(skyProg);
      gl.deleteProgram(sceneProg);
      gl.deleteShader(vs);
      gl.deleteShader(skyFs);
      gl.deleteShader(sceneFs);
      gl.deleteVertexArray(vao);
    }
  };
}
