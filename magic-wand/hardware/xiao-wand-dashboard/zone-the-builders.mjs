import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Zone 13, The Builders. Ethan asked for places you persuade rather than buttons you press, so everything here
// follows one law: small six-limbed animals build beside what is already built, wherever light lingers, with a fixed
// number of bricks. The city, the bridge and the long wave all come out of that rule. — Claude Opus 5.6

// The grid is only bookkeeping. foldPlace() leans, bulges and ripples it, so no visible wall is straight.
// One empty cell of padding on every side lets the surface walk skip bounds checks. — Claude Opus 5.6
const NX = 58, NY = 58, NZ = 8;
const SJ = NX, SK = NX * NY, CELLS = NX * NY * NZ;
const DX = 0.125, DY = 0.082, DZ = 0.145;
const U0 = -4.225, W0 = -0.5, GROUND = -1.55;
const TOWER_A = -1.45, TOWER_B = 1.72;
const MAX_BRICKS = 2600, CREW = 230, MAX_REACH = 9;
const FAR = 65535;

// Faces a builder may stand on: top, front, right, left. Undersides and backs are left out because nobody can see
// them there, and a crowd that hides itself reads as an empty city. — Claude Opus 5.6
const TOP = 0, FRONT = 1, RIGHT = 2, LEFT = 3;
const FACE_STEP = [SJ, SK, 1, -1];
// For each face: stride travelled, face reached round an outside corner, face reached at an inside corner.
const WALK_WAYS = [
  [[1, RIGHT, LEFT], [-1, LEFT, RIGHT], [SK, FRONT, -1], [-SK, -1, FRONT]],
  [[1, RIGHT, LEFT], [-1, LEFT, RIGHT], [SJ, TOP, -1], [-SJ, -1, TOP]],
  [[SJ, TOP, -1], [-SJ, -1, TOP], [SK, FRONT, -1], [-SK, -1, FRONT]],
  [[SJ, TOP, -1], [-SJ, -1, TOP], [SK, FRONT, -1], [-SK, -1, FRONT]]
];

const PLACED = 0, CARRIED = 1, FALLING = 2, RUBBLE = 3;
const WALK = 0, HOP = 1, CHAIN = 2, CROSS = 3, FLY = 4, GONE = 5;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const ramp = (a, b, v) => ease01((v - a) / (b - a));

// Every surface shares one sun, one heat haze and one shoulder, so white ceramic holds detail without tone mapping.
// — Claude Opus 5.6
const LIGHT_GLSL = `
const vec3 SUN_DIR = vec3(-0.4801, 0.6201, 0.6201);
const vec3 HEAT = vec3(0.945, 0.800, 0.680);
uniform float uDim;
vec3 skyTone(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(HEAT, vec3(0.400, 0.590, 0.830), smoothstep(0.0, 0.115, h));
  return mix(c, vec3(0.048, 0.175, 0.610), smoothstep(0.07, 0.42, h));
}
vec3 shoulder(vec3 c) {
  vec3 over = max(c - 0.78, 0.0);
  return min(c, vec3(0.78)) + 0.22 * (1.0 - exp(-over / 0.22));
}
vec3 heatHaze(vec3 c, float dist) {
  float f = 1.0 - exp(-max(dist - 7.6, 0.0) * 0.058);
  f = mix(f, 1.0, smoothstep(26.0, 50.0, dist));
  return mix(c, HEAT, f);
}
vec3 shadeTone(vec3 n) {
  return mix(vec3(0.050, 0.085, 0.400), vec3(0.150, 0.225, 0.590), 0.5 + 0.5 * n.y);
}
float grain(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 45758.5453); }
float softNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(grain(i), grain(i + vec2(1.0, 0.0)), f.x), mix(grain(i + vec2(0.0, 1.0)), grain(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const HAND_GLSL = `
uniform vec4 uHand;
vec3 handLight(vec3 at, vec3 n) {
  vec3 to = uHand.xyz + vec3(0.0, 0.0, 0.32) - at;
  float d2 = dot(to, to);
  float facing = 0.35 + 0.65 * max(dot(n, to * inversesqrt(max(d2, 0.0004))), 0.0);
  return vec3(1.0, 0.86, 0.63) * uHand.w * facing * exp(-d2 * 4.2);
}
`;

const BRICK_VERT = `
attribute vec4 aShade;
attribute vec4 aTraits;
varying vec3 vWorld, vNormalW, vFace, vNormalL;
varying vec4 vShade, vTraits;
void main() {
  mat3 m = mat3(instanceMatrix);
  vec3 s2 = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  vNormalL = normal;
  vNormalW = normalize(m * (normal / max(s2, vec3(0.0001))));
  vFace = position / vec3(${DX.toFixed(4)}, ${DY.toFixed(4)}, ${DZ.toFixed(4)});
  vShade = aShade;
  vTraits = aTraits;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

// Ultramarine lives in the shade and in the glaze, never as a glow. Shade arrives per corner from the grid and is
// interpolated, which gives soft painted shadows that move as the city is rebuilt. — Claude Opus 5.6
const BRICK_FRAG = `
varying vec3 vWorld, vNormalW, vFace, vNormalL;
varying vec4 vShade, vTraits;
${LIGHT_GLSL}
${HAND_GLSL}
void main() {
  vec3 n = normalize(vNormalW);
  vec3 eye = normalize(cameraPosition - vWorld);
  float rnd = vTraits.w;
  vec2 q = clamp(vFace.xy + 0.5, 0.0, 1.0);
  float frontShade = mix(mix(vShade.x, vShade.y, q.x), mix(vShade.z, vShade.w, q.x), q.y);
  float shade = mix(frontShade, vTraits.x, smoothstep(0.35, 0.8, vNormalL.y));
  shade = mix(shade, 1.0, smoothstep(0.3, 0.8, -vNormalL.y));
  float open = 1.0 - smoothstep(0.12, 0.88, shade);

  float mottle = softNoise(vWorld.xy * 23.0 + rnd * 19.0) * 0.6 + softNoise(vWorld.xy * 71.0) * 0.4;
  vec3 clay = mix(vec3(0.93, 0.895, 0.835), vec3(0.84, 0.80, 0.75), smoothstep(0.35, 1.0, fract(rnd * 7.31)) * 0.75);
  clay = mix(clay, vec3(0.80, 0.86, 0.92), step(0.86, fract(rnd * 13.7)) * 0.55);
  clay *= 0.93 + 0.11 * mottle;
  clay *= 1.0 - 0.16 * step(0.83, softNoise(vWorld.xy * 118.0 + rnd * 31.0));

  float wet = vTraits.z;
  float curtain = 0.10 * sin(vFace.x * 8.0 + rnd * 40.0) + 0.06 * sin(vFace.x * 19.0 + rnd * 71.0);
  float line = 1.12 - wet * (1.05 + 0.55 * fract(rnd * 5.77));
  float glaze = smoothstep(line - 0.05, line + 0.05, q.y + curtain) * step(0.02, wet);
  float bead = glaze * (1.0 - smoothstep(line + 0.03, line + 0.20, q.y + curtain));
  vec3 cobalt = mix(vec3(0.018, 0.050, 0.400), vec3(0.055, 0.175, 0.700), bead * 0.7 + mottle * 0.28);
  vec3 body = mix(clay, cobalt, glaze);

  vec2 rim = abs(vFace.xy);
  float joint = max(smoothstep(0.36, 0.52, rim.x), smoothstep(0.32, 0.53, rim.y));
  float ao = vTraits.y * (1.0 - 0.26 * joint);
  float sun = max(dot(n, SUN_DIR), 0.0) * 1.30 * open;
  vec3 light = vec3(1.02, 0.905, 0.715) * sun + shadeTone(n) * (0.35 + 0.65 * ao) * (0.78 + 0.22 * ao) * (1.0 - 0.45 * open * step(0.02, sun));
  float low = exp(-(vWorld.y + 1.55) * 1.6);
  light += vec3(0.150, 0.120, 0.105) * (0.35 + low) * ao * (0.6 - 0.4 * n.y);
  vec3 c = body * light * uDim;
  c += body * handLight(vWorld, n) * (0.55 + 0.45 * ao);

  vec3 h = normalize(SUN_DIR + eye);
  float gloss = mix(0.05, 0.75, glaze);
  c += vec3(1.0, 0.96, 0.88) * pow(max(dot(n, h), 0.0), mix(26.0, 120.0, glaze)) * gloss * open;
  float edge = pow(1.0 - max(dot(n, eye), 0.0), 4.0);
  vec3 bounce = skyTone(normalize(reflect(-eye, n) + vec3(0.0, 0.16, 0.0)));
  c += bounce * (0.03 + 0.42 * edge) * mix(0.18, 0.75, glaze) * (0.35 + 0.65 * open) * ao;
  c = heatHaze(shoulder(c), distance(cameraPosition, vWorld));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

// One mesh holds the whole animal and this shader poses it: walking, carrying overhead, looking up, waving, linking
// bodies and unfolding wings. Two hundred separate rigs would cost far more than they would show. — Claude Opus 5.6
const CREW_VERT = `
attribute vec2 aPart;
attribute float aTone;
attribute vec4 aPose;
attribute vec4 aMood;
uniform float uTime;
varying vec3 vWorld, vNormalW, vBody;
varying float vTone, vShadeC, vTint;
void main() {
  vec3 p = position, n = normal;
  float id = aPart.x;
  float gait = aPose.x, carry = aPose.y, wave = aPose.z, look = aPose.w;
  float wing = aMood.x, link = aMood.y;
  if (id > -0.5) {
    float side = mod(id, 2.0) * 2.0 - 1.0;
    float pairId = floor(id * 0.5 + 0.01);
    float ph = gait + mod(pairId + step(0.0, side), 2.0) * 3.14159;
    vec3 hip = vec3(side * 0.08, 0.32, 0.15 - 0.11 * pairId);
    vec3 foot = vec3(side * (0.34 + 0.05 * pairId), max(cos(ph), 0.0) * 0.13, 0.40 - 0.36 * pairId + sin(ph) * 0.13);
    vec3 bendOut = vec3(side * 0.11, 0.21, 0.0);
    if (pairId < 0.5) {
      foot = mix(foot, vec3(side * 0.17, 0.68, 0.12), carry);
      foot = mix(foot, vec3(side * 0.13, 0.30, 0.74), link);
      bendOut = mix(bendOut, vec3(side * 0.16, 0.02, 0.02), max(carry, link));
      foot = mix(foot, vec3(side * 0.20, 0.38, 0.44), look * (1.0 - carry) * 0.8);
      if (side > 0.0) {
        foot = mix(foot, vec3(0.25 + 0.13 * sin(uTime * 6.0 + aMood.w * 1.5), 1.12, 0.20), wave);
        bendOut = mix(bendOut, vec3(0.13, 0.0, 0.0), wave);
      }
    } else if (pairId > 1.5) {
      foot = mix(foot, vec3(side * 0.13, 0.27, -0.74), link);
      bendOut = mix(bendOut, vec3(side * 0.12, 0.05, 0.0), link);
    }
    foot = mix(foot, hip + vec3(side * 0.12, -0.17, -0.20), wing);
    vec3 knee = mix(hip, foot, 0.5) + bendOut * (1.0 - 0.6 * wing);
    float s = aPart.y;
    p += s < 0.5 ? hip : (s < 1.5 ? knee : foot);
    if (s < 1.5) p.y += look * 0.10;
  } else {
    if (id < -2.5) {
      float side = aPart.y;
      float beat = sin(uTime * 15.0 + aMood.w * 40.0) * 0.75 + 0.18;
      float out1 = (p.x - side * 0.05) * wing;
      p.x = side * 0.05 + out1 * cos(beat);
      p.y += abs(out1) * sin(beat);
      p.z = mix(-0.12, p.z, wing);
      n = normalize(vec3(-side * sin(beat), cos(beat), 0.0));
    } else if (id < -1.5) {
      float a = look * 0.85 + wave * 0.35;
      vec3 r = p - vec3(0.0, 0.36, 0.20);
      float ca = cos(a), sa = sin(a);
      p = vec3(r.x, r.y * ca + r.z * sa, r.z * ca - r.y * sa) + vec3(0.0, 0.36, 0.20);
      n = vec3(n.x, n.y * ca + n.z * sa, n.z * ca - n.y * sa);
    } else {
      float breathe = 1.0 + 0.05 * sin(uTime * 2.6 + aMood.w * 30.0);
      p.xy = vec2(p.x, p.y - 0.34) * breathe + vec2(0.0, 0.34);
    }
    p.y += 0.022 * sin(gait * 2.0) + look * 0.15 * smoothstep(-0.35, 0.35, p.z);
  }
  vBody = p;
  vTone = aTone;
  vShadeC = aMood.z;
  vTint = aMood.w;
  mat3 m = mat3(instanceMatrix);
  vNormalW = normalize(m * n);
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const CREW_FRAG = `
varying vec3 vWorld, vNormalW, vBody;
varying float vTone, vShadeC, vTint;
${LIGHT_GLSL}
${HAND_GLSL}
void main() {
  vec3 n = normalize(vNormalW);
  vec3 eye = normalize(cameraPosition - vWorld);
  if (dot(n, eye) < 0.0 && vTone > 1.5 && vTone < 2.5) n = -n;
  vec3 skin = mix(vec3(0.70, 0.075, 0.026), vec3(0.80, 0.150, 0.075), vTint);
  skin *= 1.0 - 0.45 * smoothstep(0.2, 0.9, sin(vBody.z * 34.0 + 0.6)) * step(vBody.z, -0.14);
  if (vTone > 2.5) skin = vec3(0.235, 0.030, 0.045);
  else if (vTone > 1.5) skin = mix(vec3(0.90, 0.88, 0.86), vec3(0.35, 0.50, 0.90), smoothstep(0.35, 0.9, abs(vBody.x)));
  else if (vTone > 0.5) skin = vec3(0.012, 0.010, 0.030);
  float open = 1.0 - 0.88 * vShadeC;
  float sun = max(dot(n, SUN_DIR) * 0.85 + 0.15, 0.0) * 1.25 * open;
  vec3 light = vec3(1.02, 0.905, 0.715) * sun + shadeTone(n) * 0.95 + vec3(0.16, 0.13, 0.11);
  vec3 c = skin * light * uDim + skin * handLight(vWorld, n);
  vec3 h = normalize(SUN_DIR + eye);
  c += vec3(1.0, 0.93, 0.85) * pow(max(dot(n, h), 0.0), 38.0) * 0.38 * open;
  c += skyTone(vec3(0.0, 0.3, 0.0)) * pow(1.0 - max(dot(n, eye), 0.0), 3.0) * 0.16;
  c = heatHaze(shoulder(c), distance(cameraPosition, vWorld));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

const FOOT_VERT = `
attribute float aFade;
varying vec2 vUvS;
varying float vFade;
void main() {
  vUvS = position.xz * 2.0;
  vFade = aFade;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const FOOT_FRAG = `
varying vec2 vUvS;
varying float vFade;
void main() {
  float a = 1.0 - smoothstep(0.15, 1.0, length(vUvS));
  gl_FragColor = vec4(0.030, 0.050, 0.270, a * a * vFade);
  #include <colorspace_fragment>
}
`;

const SPIRES = 12;
const GROUND_VERT = `
attribute vec2 aGround;
varying vec3 vWorld;
varying vec2 vCast;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vCast = aGround;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const GROUND_FRAG = `
varying vec3 vWorld;
varying vec2 vCast;
uniform vec4 uSpires[${SPIRES}];
${LIGHT_GLSL}
${HAND_GLSL}
vec2 plateEdge(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  float near1 = 9.0, near2 = 9.0, who = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    float g = grain(cell + o);
    vec2 r = o + 0.18 + 0.64 * vec2(g, fract(g * 57.31)) - f;
    float d = dot(r, r);
    if (d < near1) { near2 = near1; near1 = d; who = g; } else if (d < near2) near2 = d;
  }
  return vec2(sqrt(near2) - sqrt(near1), who);
}
void main() {
  vec2 p = vWorld.xz;
  vec3 eye = normalize(cameraPosition - vWorld);
  float dist = distance(cameraPosition, vWorld);
  float swell = softNoise(p * 0.55) - 0.5;
  vec3 n = normalize(vec3(swell * 0.10, 1.0, (softNoise(p * 0.55 + 7.7) - 0.5) * 0.10));
  float shade = vCast.x;
  for (int i = 0; i < ${SPIRES}; i++) {
    vec4 s = uSpires[i];
    vec2 along = vec2(0.774, -1.0) * s.z;
    vec2 to = p - s.xy;
    float t = clamp(dot(to, along) / max(dot(along, along), 0.001), 0.0, 1.0);
    float wide = s.w * (1.0 - 0.72 * t) + 0.02;
    float d = length(to - along * t);
    shade = max(shade, (1.0 - smoothstep(wide * 0.75, wide * 1.12 + 0.05 * t, d)) * step(0.05, s.z));
  }
  float open = 1.0 - shade;
  vec2 plate = plateEdge(p * 0.82);
  float fine = clamp(fwidth(p.y) * 1.4, 0.012, 0.6);
  float seam = (1.0 - smoothstep(0.012, 0.012 + fine, plate.x)) * (1.0 - smoothstep(9.0, 21.0, dist));
  vec3 clay = mix(vec3(0.90, 0.865, 0.81), vec3(0.82, 0.80, 0.79), plate.y * 0.55);
  clay *= 0.95 + 0.07 * softNoise(p * 9.0);
  float pool = softNoise(p * vec2(0.42, 0.60) + 3.1) * 0.68 + softNoise(p * vec2(1.3, 1.9)) * 0.32;
  float wet = smoothstep(0.665, 0.680, pool);
  float lip = smoothstep(0.645, 0.668, pool) * (1.0 - wet);
  vec3 body = mix(clay, vec3(0.022, 0.070, 0.460), wet);
  body *= 1.0 - 0.42 * seam * (1.0 - wet) - 0.10 * lip;
  vec3 light = vec3(1.02, 0.905, 0.715) * max(dot(n, SUN_DIR), 0.0) * 1.28 * open + shadeTone(n) * (1.0 - 0.5 * vCast.y) * (1.0 - 0.5 * open);
  vec3 c = body * light * uDim + body * handLight(vWorld, n) * 0.8;
  float edge = pow(1.0 - max(dot(n, eye), 0.0), 5.0);
  vec3 r = reflect(-eye, normalize(n + vec3(swell * 0.12, 0.0, 0.0)));
  c += skyTone(r) * mix(0.10, 0.62, wet) * (0.10 + 0.55 * edge) * (0.45 + 0.55 * open);
  c += vec3(1.0, 0.95, 0.85) * pow(max(dot(n, normalize(SUN_DIR + eye)), 0.0), 240.0) * wet * open;
  c = heatHaze(shoulder(c), dist);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

const SKY_VERT = `
varying vec3 vDir;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vDir = w.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const SKY_FRAG = `
varying vec3 vDir;
uniform float uTime;
${LIGHT_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyTone(d);
  vec2 q = vec2(d.x * 5.0 + d.y * 3.0 + uTime * 0.0035, d.y * 24.0 - d.x * 3.0);
  float veil = softNoise(q) * 0.5 + softNoise(q * 2.3 + 4.0) * 0.3 + softNoise(q * vec2(4.1, 6.3)) * 0.2;
  veil = smoothstep(0.50, 0.86, veil) * smoothstep(0.035, 0.12, d.y);
  c = mix(c, vec3(0.93, 0.90, 0.88), veil * 0.55);
  c += vec3(0.10, 0.07, 0.03) * (1.0 - smoothstep(-0.6, 0.5, d.x)) * smoothstep(0.0, 0.2, d.y);
  c *= mix(1.0, uDim, 0.6);
  gl_FragColor = vec4(shoulder(c), 1.0);
  #include <colorspace_fragment>
}
`;

// Far cities are lathed towers whose arcades are carved in the shader. They tell the visitor that this has been done
// many times before, and give the departing third somewhere believable to go. — Claude Opus 5.6
const SPIRE_VERT = `
attribute vec4 aLean;
uniform float uTime;
varying vec3 vWorld, vNormalW;
varying vec3 vCarve;
varying float vRnd;
void main() {
  vec3 p = position;
  float h = p.y;
  vec4 w = instanceMatrix * vec4(p, 1.0);
  w.x += aLean.x * h * h + aLean.y * sin(h * 5.0) * 0.12;
  w.x += sin(uTime * 1.1 + w.y * 7.0 + aLean.w * 9.0) * 0.006 * (1.0 - smoothstep(-26.0, -8.0, w.z)) * (1.0 - h);
  w = modelMatrix * w;
  vWorld = w.xyz;
  vCarve = vec3(uv.x * aLean.z, h / 0.90 * 7.0, h);
  vRnd = aLean.w;
  vNormalW = normalize(mat3(instanceMatrix) * vec3(normal.x, normal.y * 0.12, normal.z));
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const SPIRE_FRAG = `
varying vec3 vWorld, vNormalW;
varying vec3 vCarve;
varying float vRnd;
${LIGHT_GLSL}
void main() {
  vec3 n = normalize(vNormalW);
  float tier = floor(vCarve.y);
  vec2 cell = vec2(fract(vCarve.x + tier * 0.5), fract(vCarve.y));
  float wide = 0.25 + 0.07 * grain(vec2(tier, vRnd));
  vec2 a = vec2(cell.x - 0.5, max(cell.y - 0.50, 0.0) * 0.85);
  float soft = clamp(fwidth(vCarve.x), 0.01, 0.2);
  float hole = (1.0 - smoothstep(wide - soft, wide + soft, length(a))) * smoothstep(0.10, 0.10 + soft, cell.y);
  hole *= step(vCarve.y, 7.0) * step(0.16, grain(vec2(tier, floor(vCarve.x + tier * 0.5)) + vRnd));
  float lit = (cell.x - 0.5) * 1.5 - (cell.y - 0.25) * 0.9;
  float inside = smoothstep(-0.05, 0.12, lit) * 0.55;
  float ledge = smoothstep(0.80, 0.93, cell.y) * step(vCarve.y, 7.0);
  float course = 0.94 + 0.06 * smoothstep(0.1, 0.3, abs(fract(vCarve.y * 6.0) - 0.5));
  float glaze = step(7.0, vCarve.y) * step(0.45, vRnd);
  vec3 body = mix(vec3(0.91, 0.87, 0.81), vec3(0.035, 0.095, 0.50), glaze) * course;
  float open = (1.0 - ledge * 0.65) * mix(1.0, inside, hole);
  float sun = max(dot(n, SUN_DIR), 0.0) * 1.35 * open;
  vec3 c = body * (vec3(1.02, 0.905, 0.715) * sun + shadeTone(n) * mix(0.95, 0.62, hole) * (1.0 - 0.45 * min(sun, 1.0)));
  c = heatHaze(shoulder(c * uDim), distance(cameraPosition, vWorld) + 0.8);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

const RIB_VERT = `
varying vec3 vWorld, vNormalW;
varying vec2 vTile;
void main() {
  vTile = uv;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const RIB_FRAG = `
varying vec3 vWorld, vNormalW;
varying vec2 vTile;
${LIGHT_GLSL}
${HAND_GLSL}
void main() {
  vec3 n = normalize(vNormalW), eye = normalize(cameraPosition - vWorld);
  float row = floor(vTile.y);
  vec2 q = vec2(fract(vTile.x + 0.5 * mod(row, 2.0)), fract(vTile.y));
  float r = grain(vec2(floor(vTile.x + 0.5 * mod(row, 2.0)), row));
  vec2 e = min(q, 1.0 - q);
  float joint = 1.0 - smoothstep(0.02, 0.09, min(e.x * 1.6, e.y));
  float drip = smoothstep(0.42, 0.47, q.y + 0.09 * sin(q.x * 11.0 + r * 30.0)) * step(0.52, r);
  vec3 body = mix(vec3(0.83, 0.80, 0.78) * (0.86 + 0.18 * r), vec3(0.020, 0.060, 0.42), drip);
  float rake = smoothstep(0.05, 0.75, dot(n, normalize(vec3(-0.75, 0.45, 0.10))));
  vec3 c = body * (shadeTone(n) * 0.72 * (1.0 - 0.45 * joint) + vec3(1.0, 0.88, 0.70) * rake * 0.95);
  c += body * handLight(vWorld, n) * 0.35;
  c += skyTone(reflect(-eye, n)) * mix(0.03, 0.16, drip) * pow(1.0 - max(dot(n, eye), 0.0), 2.0);
  gl_FragColor = vec4(shoulder(c * uDim), 1.0);
  #include <colorspace_fragment>
}
`;

const SEED_VERT = `
attribute vec3 aSeed;
varying vec3 vNormalW, vWorld, vTone;
void main() {
  vTone = aSeed;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
const SEED_FRAG = `
varying vec3 vNormalW, vWorld, vTone;
uniform float uPulse;
${LIGHT_GLSL}
void main() {
  vec3 n = normalize(vNormalW), eye = normalize(cameraPosition - vWorld);
  float face = max(dot(n, eye), 0.0);
  vec3 c = vTone * (shadeTone(n) + vec3(0.62, 0.55, 0.44) * max(dot(n, SUN_DIR), 0.0) + 0.18);
  float core = step(0.5, vTone.x) * step(vTone.z, 0.4);
  c = mix(c, vec3(1.0, 0.462, 0.063) * (0.42 + 0.50 * face + 0.38 * uPulse), core);
  c += vec3(1.0, 0.9, 0.7) * pow(max(dot(n, normalize(SUN_DIR + eye)), 0.0), 46.0) * 0.5;
  gl_FragColor = vec4(shoulder(c), 1.0);
  #include <colorspace_fragment>
}
`;

// ---- Geometry -----------------------------------------------------------------------------------------------------

function convexMesh(points, normals, triangles) {
  // Orient every face away from the middle, so the brick can be described by its corners alone. — Claude Opus 5.6
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), index = [];
  for (const [i, j, k] of triangles) {
    a.fromArray(points, i * 3); b.fromArray(points, j * 3); c.fromArray(points, k * 3);
    const mid = a.clone().add(b).add(c);
    b.sub(a); c.sub(a);
    if (b.cross(c).dot(mid) < 0) index.push(i, k, j); else index.push(i, j, k);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  g.setIndex(index);
  return g;
}

function makeBrick() {
  // Bevelled, slightly tapered and softly pillowed, like hand-pressed clay. 44 triangles. — Claude Opus 5.6
  const half = [DX * 0.515, DY * 0.515, DZ * 0.525], bevel = 0.0115;
  const points = [], normals = [], tris = [];
  const n = new T.Vector3();
  for (let c = 0; c < 8; c++) {
    const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1];
    for (let axis = 0; axis < 3; axis++) {
      const p = s.map((v, i) => v * (half[i] - (i === axis ? 0 : bevel)));
      p[0] *= s[1] > 0 ? 0.955 : 1.0;
      points.push(p[0], p[1], p[2]);
      n.set(s[0], s[1], s[2]).multiplyScalar(0.2);
      n.setComponent(axis, s[axis]);
      n.normalize();
      normals.push(n.x, n.y, n.z);
    }
    tris.push([c * 3, c * 3 + 1, c * 3 + 2]);
  }
  for (let axis = 0; axis < 3; axis++) {
    const b1 = 1 << ((axis + 1) % 3), b2 = 1 << ((axis + 2) % 3), b0 = 1 << axis;
    for (const s of [0, b0]) {
      const q = [s, s | b1, s | b1 | b2, s | b2].map(v => v * 3 + axis);
      tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
    }
    const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3;
    for (const s of [0, b1, b2, b1 | b2]) {
      const p = s * 3, q = (s | b0) * 3;
      tris.push([p + a1, q + a1, q + a2], [p + a1, q + a2, p + a2]);
    }
  }
  return convexMesh(points, normals, tris);
}

function makeBuilder() {
  const pos = [], nor = [], part = [], tone = [], index = [];
  const put = (x, y, z, nx, ny, nz, id, s, colour) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); part.push(id, s); tone.push(colour);
    return pos.length / 3 - 1;
  };
  const blob = (cx, cy, cz, rx, ry, rz, seg, rings, id, colour) => {
    const base = pos.length / 3;
    for (let r = 0; r <= rings; r++) for (let s = 0; s < seg; s++) {
      const a = r / rings * Math.PI, b = s / seg * Math.PI * 2;
      const x = Math.sin(a) * Math.cos(b), y = Math.sin(a) * Math.sin(b), z = Math.cos(a);
      const l = Math.hypot(x / rx, y / ry, z / rz);
      put(cx + x * rx, cy + y * ry, cz + z * rz, x / rx / l, y / ry / l, z / rz / l, id, 0, colour);
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
      const p = base + r * seg + s, q = base + r * seg + (s + 1) % seg;
      if (r > 0) index.push(p, p + seg, q);
      if (r < rings - 1) index.push(q, p + seg, q + seg);
    }
  };
  blob(0, 0.35, -0.29, 0.165, 0.155, 0.27, 7, 4, -1, 0);
  blob(0, 0.33, 0.07, 0.105, 0.105, 0.17, 6, 3, -1, 0);
  blob(0, 0.42, 0.31, 0.135, 0.120, 0.125, 7, 4, -2, 0);
  for (const side of [-1, 1]) blob(side * 0.088, 0.475, 0.385, 0.042, 0.046, 0.042, 4, 2, -2, 1);
  for (let limb = 0; limb < 6; limb++) {
    const base = pos.length / 3;
    for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2 + 0.5, r = [0.036, 0.032, 0.020][s];
      put(Math.cos(a) * r, Math.sin(a) * r * 0.6, Math.sin(a) * r, Math.cos(a), Math.sin(a) * 0.6, Math.sin(a) * 0.8, limb, s, 3);
    }
    for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) {
      const p = base + s * 3 + k, q = base + s * 3 + (k + 1) % 3;
      index.push(p, q, p + 3, q, q + 3, p + 3);
    }
  }
  for (const side of [-1, 1]) {
    const outline = [[0.05, 0.10], [0.42, 0.20], [0.86, 0.02], [0.78, -0.24], [0.34, -0.34]];
    const base = pos.length / 3;
    for (const [x, z] of outline) put(side * x, 0.47, z, 0, 1, 0, -3, side, 2);
    for (let k = 1; k < 4; k++) index.push(base, base + k, base + k + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new T.Float32BufferAttribute(part, 2));
  g.setAttribute('aTone', new T.Float32BufferAttribute(tone, 1));
  g.setIndex(index);
  return g;
}

function makeSpire() {
  const profile = [];
  const radius = t => 0.105 * Math.pow(1 - t * 0.86, 0.8) + 0.02 * Math.exp(-t * 9);
  for (let i = 0; i < 7; i++) {
    const r = radius(i / 7), next = radius((i + 1) / 7);
    profile.push(new T.Vector2(r, i / 7 * 0.9), new T.Vector2(r * 0.95, (i + 0.86) / 7 * 0.9));
    profile.push(new T.Vector2(Math.max(r, next) * 1.08, (i + 0.94) / 7 * 0.9));
  }
  profile.push(new T.Vector2(0.040, 0.905), new T.Vector2(0.036, 0.935), new T.Vector2(0.018, 0.965), new T.Vector2(0.0008, 1));
  return new T.LatheGeometry(profile, 16);
}

function makeRib() {
  // A near, broken arch in shade. It frames the plain and says the city is older than what the visitor can see.
  // — Claude Opus 5.6
  const path = new T.CatmullRomCurve3([
    new T.Vector3(-0.34, -4.6, 0.25), new T.Vector3(-0.26, -2.6, 0.12), new T.Vector3(-0.25, -0.9, 0),
    new T.Vector3(-0.20, 0.55, -0.05), new T.Vector3(0.02, 1.55, -0.10), new T.Vector3(0.55, 2.32, -0.18),
    new T.Vector3(1.22, 2.74, -0.28)
  ]);
  const steps = 60, ring = 12, pos = [], uv = [], index = [];
  const p = new T.Vector3(), t = new T.Vector3(), side = new T.Vector3(), depth = new T.Vector3(0, 0, 1);
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    path.getPoint(u, p); path.getTangent(u, t);
    side.set(t.y, -t.x, 0).normalize();
    const w = 0.29 - 0.10 * u + 0.018 * Math.sin(u * 47), d = 0.24 - 0.06 * u;
    for (let k = 0; k <= ring; k++) {
      const a = k / ring * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      const x = Math.sign(cs) * Math.pow(Math.abs(cs), 0.45) * w, z = Math.sign(sn) * Math.pow(Math.abs(sn), 0.45) * d;
      pos.push(p.x + side.x * x + depth.x * z, p.y + side.y * x, p.z + z);
      uv.push(k / ring * 8, u * 46);
    }
  }
  const row = ring + 1;
  for (let i = 0; i < steps; i++) for (let k = 0; k < ring; k++) {
    const q = i * row + k;
    index.push(q, q + row, q + 1, q + 1, q + row, q + row + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function makeSeed() {
  // The shared museum seed: an amber teardrop with six bronze ribs, held in a glazed open ring. — Claude Opus 5.6
  const pos = [], nor = [], tint = [], index = [];
  const v = new T.Vector3();
  const add = (geometry, r, g, b) => {
    const base = pos.length / 3, gp = geometry.attributes.position, gn = geometry.attributes.normal;
    for (let i = 0; i < gp.count; i++) {
      v.fromBufferAttribute(gp, i); pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(gn, i); nor.push(v.x, v.y, v.z);
      tint.push(r, g, b);
    }
    for (let i = 0; i < geometry.index.count; i++) index.push(base + geometry.index.getX(i));
    geometry.dispose();
  };
  const outline = t => 0.050 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.85) * (1 - 0.25 * t);
  const profile = [];
  for (let i = 0; i <= 12; i++) profile.push(new T.Vector2(Math.max(outline(i / 12), 0.0006), -0.09 + 0.18 * i / 12));
  add(new T.LatheGeometry(profile, 16), 1.0, 0.46, 0.06);
  for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) / 6 * Math.PI * 2, line = [];
    for (let i = 0; i <= 7; i++) {
      const r = outline(i / 7) + 0.003;
      line.push(new T.Vector3(Math.cos(a) * r, -0.093 + 0.188 * i / 7, Math.sin(a) * r));
    }
    add(new T.TubeGeometry(new T.CatmullRomCurve3(line), 9, 0.0062, 5), 0.105, 0.042, 0.016);
  }
  const hoop = new T.TorusGeometry(0.150, 0.020, 8, 34, Math.PI * 2 - 0.62);
  hoop.rotateZ(Math.PI / 2 + 0.31);
  add(hoop, 0.030, 0.085, 0.50);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('aSeed', new T.Float32BufferAttribute(tint, 3));
  g.setIndex(index);
  return g;
}

export function create({ scene, random, glow, zonePlay = true }) {
  const uTime = { value: 0 }, uDim = { value: 1 }, uHand = { value: new T.Vector4(0, 0, 0, 0) }, uPulse = { value: 0 };
  const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), v4 = new T.Vector3(), v5 = new T.Vector3();
  const q1 = new T.Quaternion(), q2 = new T.Quaternion(), m1 = new T.Matrix4();
  const spread = (a, b) => a + (b - a) * random();
  scene.background = new T.Color().setRGB(0.945, 0.800, 0.680, T.LinearSRGBColorSpace);

  // ---- The leaning grid -------------------------------------------------------------------------------------------

  function towerShift(u, h) {
    const wa = 1 - ramp(-0.6, 1.3, u), hb = Math.min(h, 2.6);
    return wa * (0.030 * h + 0.028 * h * h) - (1 - wa) * (0.02 * hb + 0.03 * hb * hb) + 0.030 * Math.sin(h * 2.3 + u) * Math.min(1, h);
  }
  function towerBulge(u) {
    const a = (u - TOWER_A) / 0.95, b = (u - TOWER_B) / 0.58;
    return 0.62 * Math.exp(-a * a) + 0.40 * Math.exp(-b * b);
  }
  // The city leans, swells into round towers and ripples along its courses, all in this one function. Bricks, feet,
  // shadows and the hand all use it, so nothing slides against anything else. — Claude Opus 5.6
  function foldPlace(i, j, k, out) {
    const u = U0 + i * DX, h = Math.max(0, (j - 0.5) * DY), wa = 1 - ramp(-0.6, 1.3, u), hb = Math.min(h, 2.6);
    const tilt = wa * (0.03 + 0.056 * h) * 1.2 * Math.tanh((u - TOWER_A) / 1.2)
      - (1 - wa) * (0.02 + 0.06 * hb) * 0.8 * Math.tanh((u - TOWER_B) / 0.8);
    const rise = Math.min(1, h / 0.7);
    return out.set(
      u + towerShift(u, h),
      GROUND + h - tilt * 0.5 * rise + 0.028 * Math.sin(u * 1.9 + 0.6) * rise,
      W0 + k * DZ + towerBulge(u) - 0.03 * h
    );
  }
  const spot = { i: 0, j: 0 };
  function unfold(x, y) {
    let u = x, h = y - GROUND;
    for (let n = 0; n < 7; n++) {
      foldPlace((u - U0) / DX, h / DY + 0.5, 3, v5);
      u += x - v5.x; h = Math.max(0, h + y - v5.y);
    }
    spot.i = (u - U0) / DX; spot.j = h / DY + 0.5;
    return spot;
  }

  const cPos = new Float32Array(CELLS * 3), cRight = new Float32Array(CELLS * 3);
  const cUp = new Float32Array(CELLS * 3), cFront = new Float32Array(CELLS * 3), cSize = new Float32Array(CELLS * 2);
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const c = i + j * SJ + k * SK, o = c * 3, bond = j & 1 ? 0.22 : -0.22;
    foldPlace(i + bond, j, k, v1).toArray(cPos, o);
    foldPlace(i + bond + 0.5, j, k, v2).sub(foldPlace(i + bond - 0.5, j, k, v3));
    foldPlace(i + bond, j + 0.5, k, v4).sub(foldPlace(i + bond, j - 0.5, k, v3));
    cSize[c * 2] = clamp(v2.length() / DX, 0.45, 1.35);
    cSize[c * 2 + 1] = j < 1 ? 1 : clamp(v4.length() / DY, 0.7, 1.3);
    v2.normalize();
    if (j < 1) v4.set(0, 1, 0);
    v3.crossVectors(v2, v4).normalize();
    v4.crossVectors(v3, v2).normalize();
    v2.toArray(cRight, o); v4.toArray(cUp, o); v3.toArray(cFront, o);
  }

  // occ holds a brick number plus one, 0 for air and -1 for the ground, which is solid but never walked on.
  // — Claude Opus 5.6
  const occ = new Int16Array(CELLS), blocked = new Uint8Array(CELLS);
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) occ[i + k * SK] = -1;
  const inside = (i, j, k) => i > 0 && i < NX - 1 && j > 0 && j < NY - 1 && k > 0 && k < NZ - 1;
  const cellAt = (i, j, k) => i + j * SJ + k * SK;
  const colOf = c => c % SJ, rowOf = c => ((c % SK) / SJ) | 0, layOf = c => (c / SK) | 0;

  // ---- The first city ---------------------------------------------------------------------------------------------

  const NICHE_I = 25, NICHE_J = 27.6;
  const plan = new Uint8Array(CELLS), planGlaze = new Float32Array(CELLS);
  function drawCity() {
    const put = (i, j, k, glaze = 0) => {
      if (!inside(i, j, k)) return;
      const c = cellAt(i, j, k);
      plan[c] = 1; planGlaze[c] = Math.max(planGlaze[c], glaze);
    };
    const arcade = (i0, i1, j0, j1, k, bay, half, spring, shift = 0) => {
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const p = ((i - i0 + shift) % bay + bay) % bay - (bay - 1) / 2, r = j - j0 - spring;
        const vault = p * p / (half * half) + Math.max(0, r) * Math.max(0, r) / (half * half * 2.32);
        const post = i === i0 || i === i1;
        if (vault < 1 && !post) continue;
        const rim = vault < 2.1 && r > 0 && !post;
        put(i, j, k, rim && ((i * 7 + k * 3 + j0) % 5) < 2 ? 0.55 : 0);
      }
    };
    const deck = (i0, i1, j, k0, k1, glaze = 0) => {
      for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) put(i, j, k, k === k1 ? glaze : 0);
    };
    const ends = (i0, i1, j0, j1, k0, k1) => {
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) { put(i0, j, k); put(i1, j, k); }
    };
    const merlons = (i0, i1, j, k, every) => { for (let i = i0; i <= i1; i += every) put(i, j, k, 1); };

    arcade(13, 31, 1, 11, 5, 6, 2.1, 4, 0); arcade(13, 31, 1, 11, 2, 6, 1.5, 4, 3); ends(13, 31, 1, 11, 2, 5);
    deck(13, 31, 12, 2, 6, 0.7);
    arcade(14, 30, 13, 22, 4, 4, 1.4, 4, 0); arcade(14, 30, 13, 22, 2, 5, 1.2, 3, 2); ends(14, 30, 13, 22, 2, 4);
    deck(14, 30, 23, 2, 5, 0.9);
    arcade(16, 30, 24, 32, 4, 5, 1.6, 3, 1); arcade(16, 30, 24, 32, 2, 40, 0.1, 0, 0); ends(16, 30, 24, 32, 2, 4);
    deck(15, 30, 33, 2, 5, 0.7);
    arcade(17, 28, 34, 43, 3, 4, 1.4, 5, 0); arcade(17, 28, 34, 43, 2, 4, 1.4, 4, 0); ends(17, 28, 34, 43, 2, 3);
    deck(17, 28, 44, 2, 4, 0.9);
    arcade(19, 26, 45, 51, 3, 4, 1.4, 2, 0); arcade(19, 26, 45, 51, 2, 8, 1.5, 2, 0);
    deck(19, 26, 52, 2, 4, 1);
    for (let j = 53; j < NY - 1; j++) for (let i = 20; i <= 25; i++) if (Math.abs(i - 22.5) < 3.1 - (j - 53) * 0.75) { put(i, j, 2, 1); put(i, j, 3, 1); }
    merlons(15, 30, 24, 5, 3); merlons(16, 30, 34, 5, 3); merlons(17, 28, 45, 4, 2);

    arcade(1, 12, 1, 9, 4, 5, 1.7, 4, 1); arcade(1, 12, 1, 9, 2, 5, 1.2, 3, 3); deck(1, 12, 10, 2, 5, 0.6);
    arcade(1, 10, 11, 18, 4, 4, 1.4, 3, 2); arcade(1, 10, 11, 18, 2, 5, 1.2, 3, 0); deck(1, 11, 19, 2, 5, 0.9);
    arcade(3, 9, 20, 26, 3, 7, 1.6, 2, 0); arcade(3, 9, 20, 26, 2, 7, 1.6, 2, 0); deck(3, 9, 27, 2, 4, 0.8);
    for (let j = 28; j < 41; j++) for (let i = 4; i <= 7; i++) if (!((j % 5) > 1 && (i === 5) && j < 38)) { put(i, j, 2, j > 37 ? 1 : 0); if (j < 40) put(i, j, 3, j > 37 ? 1 : 0); }
    merlons(1, 11, 20, 5, 3);

    arcade(43, 53, 1, 10, 5, 5, 1.7, 4, 0); arcade(43, 53, 1, 10, 2, 5, 1.2, 4, 2); ends(43, 53, 1, 10, 2, 5);
    deck(42, 54, 11, 2, 6, 0.6);
    arcade(43, 53, 12, 20, 4, 5, 1.7, 3, 0); arcade(43, 53, 12, 20, 2, 5, 1.2, 3, 2); ends(43, 53, 12, 20, 2, 4);
    deck(42, 53, 21, 2, 5, 0.3);
    const broken = [3, 5, 7, 6, 3, 2, 1, 2, 4, 3, 1];
    broken.forEach((top, n) => {
      for (let j = 22; j < 22 + top; j++) { put(43 + n, j, 4); if (j < 21 + top) put(43 + n, j, 2); }
    });

    // Two flights of stairs with walkable undercuts, so the first view already shows how these animals think.
    // — Claude Opus 5.6
    for (let i = 20; i <= 31; i++) {
      const top = i - 19, leg = (i - 20) % 4 === 0;
      for (let j = leg ? 1 : Math.max(1, top - 1); j <= top; j++) put(i, j, 6, j === top ? 0.35 : 0);
    }
    for (let i = 16; i <= 21; i++) {
      const top = 24 + Math.floor((21 - i) * 1.6);
      for (let j = Math.max(24, top - 2); j <= top; j++) put(i, j, 5, j === top ? 0.35 : 0);
    }

    // The seed's niche. These cells stay empty for ever, which is what makes the builders seem to honour it.
    // — Claude Opus 5.6
    for (let i = 21; i <= 29; i++) for (let j = 24; j <= 32; j++) {
      const a = (i - NICHE_I) / 2.0, b = (j - NICHE_J) / 3.0, r = a * a + b * b;
      if (r < 1) for (let k = 3; k <= 6; k++) { const c = cellAt(i, j, k); plan[c] = 0; blocked[c] = k < 5 ? 2 : 1; }
      else { put(i, j, 4, r < 2.5 ? 1 : 0); blocked[cellAt(i, j, 5)] = blocked[cellAt(i, j, 6)] = r < 3.2 ? 1 : 0; if (r < 3.2) plan[cellAt(i, j, 5)] = 0; }
      if (r < 1.6) put(i, j, 2, 1);
    }
    // Back-wall bricks nobody could see through an arch are left out, and the budget goes to the skyline instead.
    // — Claude Opus 5.6
    const floors = [[10, 19, 27], [12, 23, 33, 44, 52], [11, 21]];
    const covered = (i, j) => { for (let k = 3; k < NZ - 1; k++) if (plan[cellAt(i, j, k)]) return true; return false; };
    for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
      if (!plan[cellAt(i, j, 2)] || floors[i < 13 ? 0 : i < 38 ? 1 : 2].includes(j)) continue;
      const aside = i < 38 ? 1 : -1;
      let hidden = true;
      for (let dj = -1; dj <= 1 && hidden; dj++) hidden = j + dj < 1 || (covered(i, j + dj) && covered(i + aside, j + dj));
      if (hidden) plan[cellAt(i, j, 2)] = 0;
    }
    let total = 0;
    for (let c = 0; c < CELLS; c++) total += plan[c];
    for (let n = 0; n < 9000 && total > 2440; n++) {
      const c = cellAt(1 + ((random() * (NX - 2)) | 0), 1 + ((random() * 34) | 0), 2);
      if (plan[c]) { plan[c] = 0; total--; }
    }
    // Back walls double as the city's quarry, so new work has material before the visible skyline has to give way.
    // — Claude Opus 5.6
    for (let j = 1; j <= 22 && total < 2240; j++) for (let i = 14; i <= 53 && total < 2240; i++) {
      if (i === 31) i = 43;
      const c = cellAt(i, j, 1);
      if (!plan[c]) { plan[c] = 1; total++; }
    }
  }
  drawCity();

  // ---- Support: the rule that nothing floats ----------------------------------------------------------------------

  // reach counts how many bricks sideways a brick is from something standing on the ground. Weight passes straight
  // up for free and sideways at a cost, so walls, corbels, arches and bridges all obey one short rule.
  // — Claude Opus 5.6
  const reach = new Uint8Array(CELLS);
  let levelNow = new Int32Array(MAX_BRICKS * 7), levelNext = new Int32Array(MAX_BRICKS * 7);
  const SIDEWAYS = [1, -1, SK, -SK, SJ + 1, SJ - 1];
  function solveSupport() {
    reach.fill(255);
    let nowCount = 0;
    for (let k = 1; k < NZ - 1; k++) for (let i = 1; i < NX - 1; i++) {
      const c = i + SJ + k * SK;
      if (occ[c] > 0) { reach[c] = 0; levelNow[nowCount++] = c; }
    }
    for (let level = 0; level <= MAX_REACH && nowCount; level++) {
      let nextCount = 0;
      for (let n = 0; n < nowCount; n++) {
        const c = levelNow[n];
        if (reach[c] !== level) continue;
        const above = c + SJ;
        if (occ[above] > 0 && reach[above] > level && nowCount < levelNow.length) { reach[above] = level; levelNow[nowCount++] = above; }
        if (level === MAX_REACH) continue;
        for (let s = 0; s < 6; s++) {
          const o = c + SIDEWAYS[s];
          if (occ[o] > 0 && reach[o] > level + 1 && nextCount < levelNext.length) { reach[o] = level + 1; levelNext[nextCount++] = o; }
        }
      }
      const swap = levelNow; levelNow = levelNext; levelNext = swap;
      nowCount = nextCount;
    }
  }
  function reachIfPlaced(c) {
    if (occ[c - SJ] < 0) return 0;
    let best = occ[c - SJ] > 0 ? reach[c - SJ] : 255;
    for (let s = 0; s < 6; s++) {
      const o = c - SIDEWAYS[s];
      if (occ[o] > 0 && reach[o] + 1 < best) best = reach[o] + 1;
    }
    return best;
  }

  // ---- Bricks -----------------------------------------------------------------------------------------------------

  const bCell = new Int32Array(MAX_BRICKS).fill(-1), bState = new Uint8Array(MAX_BRICKS), bAwake = new Uint8Array(MAX_BRICKS);
  const bP = new Float32Array(MAX_BRICKS * 3), bQ = new Float32Array(MAX_BRICKS * 4), bS = new Float32Array(MAX_BRICKS * 3);
  const seatP = new Float32Array(MAX_BRICKS * 3), seatQ = new Float32Array(MAX_BRICKS * 4), seatS = new Float32Array(MAX_BRICKS * 3);
  const bV = new Float32Array(MAX_BRICKS * 3), bSpin = new Float32Array(MAX_BRICKS * 3);
  const bRnd = new Float32Array(MAX_BRICKS), bCare = new Float32Array(MAX_BRICKS);
  const bGlaze = new Float32Array(MAX_BRICKS), bGlazeTo = new Float32Array(MAX_BRICKS), bFresh = new Uint8Array(MAX_BRICKS);
  const bSalvage = new Uint8Array(MAX_BRICKS), bClaim = new Int16Array(MAX_BRICKS).fill(-1), bRest = new Float32Array(MAX_BRICKS);
  let brickCount = 0;

  function archLean(c) {
    if (occ[c - SJ] !== 0) return 0;
    const l = occ[c - 1 - SJ] !== 0, r = occ[c + 1 - SJ] !== 0;
    if (l !== r) return l ? 0.52 : -0.52;
    if (l) return 0;
    const l2 = occ[c - 2 - SJ] !== 0, r2 = occ[c + 2 - SJ] !== 0;
    return l2 === r2 ? 0 : l2 ? 0.24 : -0.24;
  }
  // Bricks beside an opening turn to face it like real arch stones, and the course above turns by less. Because this
  // reads the grid each time, arches the visitor leads get the same treatment as the first city. — Claude Opus 5.6
  function seatBrick(b) {
    const c = bCell[b], o = c * 3, r = bRnd[b];
    let lean = archLean(c);
    if (!lean && occ[c - SJ] > 0) lean = archLean(c - SJ) * 0.42;
    m1.makeBasis(v1.fromArray(cRight, o), v2.fromArray(cUp, o), v3.fromArray(cFront, o));
    q1.setFromRotationMatrix(m1);
    q2.setFromAxisAngle(v4.set(0, 0, 1), lean + (r - 0.5) * 0.055); q1.multiply(q2);
    q2.setFromAxisAngle(v4.set(0, 1, 0), (r * 7.3 % 1 - 0.5) * 0.11); q1.multiply(q2);
    q1.toArray(seatQ, b * 4);
    v1.fromArray(cPos, o).addScaledVector(v3, (r * 3.7 % 1 - 0.5) * 0.020).toArray(seatP, b * 3);
    const swell = 1 + Math.abs(lean) * 0.16 + (r * 5.1 % 1 - 0.5) * 0.035;
    seatS[b * 3] = cSize[c * 2] * swell; seatS[b * 3 + 1] = cSize[c * 2 + 1] * (1 + Math.abs(lean) * 0.1); seatS[b * 3 + 2] = 1;
    bAwake[b] = 1;
  }
  function reseatAround(c) {
    for (let dj = 0; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const b = occ[c + di + dj * SJ] - 1;
      if (b >= 0 && c + di + dj * SJ < CELLS) seatBrick(b);
    }
  }

  for (let c = 0; c < CELLS; c++) if (plan[c]) occ[c] = 1;
  solveSupport();
  for (let c = 0; c < CELLS; c++) if (plan[c]) {
    if (reach[c] > MAX_REACH || brickCount >= MAX_BRICKS - 120) { occ[c] = 0; plan[c] = 0; continue; }
    const b = brickCount++;
    occ[c] = b + 1; bCell[b] = c; bRnd[b] = random(); bCare[b] = -spread(30, 150);
    bGlaze[b] = bGlazeTo[b] = planGlaze[c] ? clamp(planGlaze[c] * spread(0.75, 1.15), 0, 1) : random() < 0.018 ? 0.4 : 0;
  }
  solveSupport();
  const CITY_BRICKS = brickCount;

  const lit = (material, more = {}) => {
    material.uniforms = Object.assign({ uDim, uHand, uTime }, more);
    return material;
  };
  const brickGeo = makeBrick();
  const TOTAL = CITY_BRICKS + 96;
  brickCount = TOTAL;
  const aShade = new T.InstancedBufferAttribute(new Float32Array(TOTAL * 4), 4).setUsage(T.DynamicDrawUsage);
  const aTraits = new T.InstancedBufferAttribute(new Float32Array(TOTAL * 4), 4).setUsage(T.DynamicDrawUsage);
  brickGeo.setAttribute('aShade', aShade); brickGeo.setAttribute('aTraits', aTraits);
  const bricks = new T.InstancedMesh(brickGeo, lit(new T.ShaderMaterial({ vertexShader: BRICK_VERT, fragmentShader: BRICK_FRAG })), TOTAL);
  bricks.frustumCulled = false;
  bricks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(bricks);

  function writeBrick(b) {
    m1.compose(v1.fromArray(bP, b * 3), q1.fromArray(bQ, b * 4), v2.fromArray(bS, b * 3));
    m1.toArray(bricks.instanceMatrix.array, b * 16);
  }

  // ---- Shade, solved on the grid ----------------------------------------------------------------------------------

  function sunBlocked(i, j, k) {
    let sum = 0;
    for (let n = 0; n < 24; n++) {
      i -= 0.326; j += 0.643; k += 0.363;
      if (k > NZ - 1.5 || j > NY - 1.5 || i < 0.5) break;
      if (k < 0.5 || i > NX - 1.5 || j < 0.5) continue;
      if (occ[Math.round(i) + Math.round(j) * SJ + Math.round(k) * SK] > 0) { sum += 0.55; if (sum >= 1) return 1; }
    }
    return sum;
  }
  function shadeBrick(b, blend) {
    const s = aShade.array, t = aTraits.array, o = b * 4;
    t[o + 2] = bGlaze[b]; t[o + 3] = bRnd[b];
    if (bState[b] !== PLACED) {
      for (let n = 0; n < 4; n++) s[o + n] += (0.12 - s[o + n]) * blend;
      t[o] += (0 - t[o]) * blend; t[o + 1] += (1 - t[o + 1]) * blend;
      return;
    }
    const c = bCell[b], i = colOf(c), j = rowOf(c), k = layOf(c);
    for (let n = 0; n < 4; n++) {
      const to = sunBlocked(i + (n & 1 ? 0.5 : -0.5), j + (n & 2 ? 0.46 : -0.46), k + 0.45);
      s[o + n] += (to - s[o + n]) * blend;
    }
    t[o] += (sunBlocked(i, j + 0.4, k) - t[o]) * blend;
    let crowd = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const f = c + di + dj * SJ + SK;
      if (occ[f] !== 0) crowd += 1;
      if (k < NZ - 2 && occ[f + SK] !== 0) crowd += 0.8;
    }
    t[o + 1] += (Math.max(0.24, 1 - crowd * 0.075) - t[o + 1]) * blend;
  }

  // ---- Walking the surface ----------------------------------------------------------------------------------------

  // A foothold is a brick face with open air in front of it: cell * 4 + face. Builders only ever stand on these,
  // so they climb walls, round corners and duck through arches without any scripted route. — Claude Opus 5.6
  const footholds = CELLS * 4;
  const nodeLoad = new Uint8Array(footholds);
  const siteDist = new Uint16Array(footholds).fill(FAR), sourceDist = new Uint16Array(footholds).fill(FAR);
  const careDist = new Uint16Array(footholds).fill(FAR);
  const queue = new Int32Array(MAX_BRICKS * 4 + 64);
  let queued = 0, linkL = -1, linkR = -1;

  function standable(node) {
    if (node < 0) return false;
    const c = node >> 2, air = c + FACE_STEP[node & 3];
    return occ[c] > 0 && occ[air] === 0 && blocked[air] !== 2;
  }
  function stepTo(c, f, way) {
    const ahead = c + way[0], over = ahead + FACE_STEP[f], o = occ[over];
    if (o > 0) return way[2] >= 0 ? over * 4 + way[2] : -1;
    if (o < 0) return -1;
    const a = occ[ahead];
    if (a > 0) return blocked[over] === 2 ? -1 : ahead * 4 + f;
    return a < 0 || way[1] < 0 || blocked[ahead] === 2 ? -1 : c * 4 + way[1];
  }
  function footPoint(node, out, across = 0) {
    const c = node >> 2, f = node & 3, o = c * 3;
    out.fromArray(cPos, o);
    if (f === TOP) return out.addScaledVector(v5.fromArray(cUp, o), DY * 0.5 * cSize[c * 2 + 1]).addScaledVector(v5.fromArray(cFront, o), across + 0.02);
    if (f === FRONT) return out.addScaledVector(v5.fromArray(cFront, o), DZ * 0.52).addScaledVector(v5.fromArray(cRight, o), across);
    return out.addScaledVector(v5.fromArray(cRight, o), (f === RIGHT ? 0.5 : -0.5) * DX * cSize[c * 2]).addScaledVector(v5.fromArray(cFront, o), across + 0.02);
  }
  function footUp(node, out) {
    const f = node & 3, o = (node >> 2) * 3;
    if (f === TOP) return out.fromArray(cUp, o);
    if (f === FRONT) return out.fromArray(cFront, o);
    out.fromArray(cRight, o);
    return f === LEFT ? out.negate() : out;
  }
  function seedFoot(dist, node) {
    if (dist[node] === 0 || queued >= queue.length || !standable(node)) return;
    dist[node] = 0; queue[queued++] = node;
  }
  function seedAround(dist, c, itself) {
    for (let f = 0; f < 4; f++) {
      if (itself) seedFoot(dist, c * 4 + f);
      seedFoot(dist, (c + 1) * 4 + f); seedFoot(dist, (c - 1) * 4 + f);
      seedFoot(dist, (c - SJ) * 4 + f); seedFoot(dist, (c + SJ) * 4 + f);
      seedFoot(dist, (c + SK) * 4 + f); seedFoot(dist, (c - SK) * 4 + f);
    }
  }
  // One flood per errand spreads outwards from the work, and every builder just steps downhill. — Claude Opus 5.6
  function flood(dist) {
    for (let head = 0; head < queued; head++) {
      const node = queue[head], c = node >> 2, f = node & 3, d = dist[node] + 1, ways = WALK_WAYS[f];
      for (let w = 0; w < 4; w++) {
        const next = stepTo(c, f, ways[w]);
        if (next >= 0 && dist[next] > d && queued < queue.length) { dist[next] = d; queue[queued++] = next; }
      }
      if (node === linkL || node === linkR) {
        const other = node === linkL ? linkR : linkL;
        if (other >= 0 && dist[other] > d && queued < queue.length) { dist[other] = d; queue[queued++] = other; }
      }
    }
  }
  function nearestFoot(p, wide = 3) {
    unfold(p.x, p.y);
    const ci = Math.round(spot.i), cj = Math.round(spot.j);
    let best = -1, bestD = 1e9;
    for (let k = 1; k < NZ - 1; k++) for (let j = Math.max(1, cj - wide - 1); j <= Math.min(NY - 2, cj + wide + 1); j++)
      for (let i = Math.max(1, ci - wide); i <= Math.min(NX - 2, ci + wide); i++) {
        const c = i + j * SJ + k * SK;
        if (occ[c] <= 0) continue;
        for (let f = 0; f < 4; f++) {
          const node = c * 4 + f;
          if (!standable(node)) continue;
          const d = footPoint(node, v4).distanceToSquared(p) + nodeLoad[node] * 0.004;
          if (d < bestD) { bestD = d; best = node; }
        }
      }
    if (best < 0 && wide < 12) return nearestFoot(p, wide * 2 + 2);
    return best;
  }

  // ---- Jobs: where to build, what to spend, what to glaze ---------------------------------------------------------

  let now = 0, supportDirty = false, sitesDirty = true, siteCount = 0, sourceCount = 0, glazeCount = 0, rubbleCount = 0;
  const desire = new Float32Array(CELLS), desireUntil = new Float32Array(CELLS), ready = new Uint8Array(CELLS);
  const wants = new Int32Array(900), salvage = new Int32Array(26), glazeNeed = new Uint8Array(MAX_BRICKS);
  let wantCount = 0, salvageCount = 0;
  const light = new T.Vector3(), seedAt = new T.Vector3();
  foldPlace(NICHE_I, NICHE_J, 3.75, seedAt);

  const BRIDGE = 3;
  function want(i, j, k, weight, life) {
    if (!inside(i, j, k)) return;
    const c = cellAt(i, j, k);
    if (occ[c] !== 0 || blocked[c]) return;
    if (!desire[c]) {
      if (wantCount >= wants.length) return;
      wants[wantCount++] = c;
    }
    desire[c] = Math.max(desire[c], weight);
    desireUntil[c] = Math.max(desireUntil[c], now + life);
    sitesDirty = true;
  }
  const canPlace = c => occ[c] === 0 && reachIfPlaced(c) <= (desire[c] >= BRIDGE ? MAX_REACH : 6);

  function refreshSites() {
    sitesDirty = false; siteCount = 0; queued = 0;
    siteDist.fill(FAR);
    let kept = 0;
    for (let n = 0; n < wantCount; n++) {
      const c = wants[n];
      ready[c] = 0;
      // A promised bridge is finished even after the light has gone, and nothing is forgotten during the wave.
      // — Claude Opus 5.6
      const stale = desireUntil[c] < now && !festival.on && !(chain.on && desire[c] >= BRIDGE);
      if (occ[c] !== 0 || stale) { desire[c] = 0; desireUntil[c] = 0; continue; }
      wants[kept++] = c;
      if (canPlace(c)) { ready[c] = 1; siteCount++; seedAround(siteDist, c, false); }
    }
    wantCount = kept;
    flood(siteDist);
  }
  function refreshSources() {
    sourceDist.fill(FAR); queued = 0; sourceCount = 0; rubbleCount = 0;
    let kept = 0;
    for (let n = 0; n < salvageCount; n++) {
      const b = salvage[n];
      if (bState[b] !== PLACED || !bSalvage[b] || now - bCare[b] < 6) { bSalvage[b] = 0; continue; }
      salvage[kept++] = b; sourceCount++;
      seedAround(sourceDist, bCell[b], true);
    }
    salvageCount = kept;
    for (let b = 0; b < TOTAL; b++) if (bState[b] === RUBBLE) {
      rubbleCount++; sourceCount++;
      const ci = clamp(Math.round((bP[b * 3] - U0) / DX), 1, NX - 2);
      search: for (let di = 0; di < 12; di++) for (let side = -1; side <= 1; side += 2) for (let k = NZ - 2; k > 0; k--) {
        const i = ci + di * side;
        if (i < 1 || i > NX - 2) continue;
        const node = (i + SJ + k * SK) * 4 + FRONT;
        if (standable(node)) { bClaim[b] = i; seedFoot(sourceDist, node); seedFoot(sourceDist, node + SJ * 4); break search; }
      }
    }
    flood(sourceDist);
  }

  function loseSupport(c) {
    // Take the brick away, look at everything again, and report whether anything would now float. — Claude Opus 5.6
    const kept = occ[c];
    occ[c] = 0;
    solveSupport();
    let falls = false;
    for (let b = 0; b < TOTAL && !falls; b++) if (bState[b] === PLACED && bCell[b] !== c && reach[bCell[b]] > MAX_REACH) falls = true;
    occ[c] = kept;
    supportDirty = true;
    return falls;
  }
  // Nothing is created. New work is paid for by the least visited, least glazed bricks, mostly from the top down,
  // so attention in one place slowly shows as neglect somewhere else. — Claude Opus 5.6
  function chooseSalvage() {
    if (salvageCount >= salvage.length) return;
    let best = -1, bestScore = -1e9;
    for (let n = 0; n < 34; n++) {
      const b = (random() * TOTAL) | 0;
      if (bState[b] !== PLACED || bSalvage[b] || glazeNeed[b] || now - bCare[b] < 28) continue;
      const c = bCell[b], k = layOf(c);
      if (occ[c + SJ] !== 0 || (blocked[c + SK] && k < 5)) continue;
      const o = b * 3, dx = bP[o] - light.x, dy = bP[o + 1] - light.y;
      if (dx * dx + dy * dy < 0.30) continue;
      let walk = FAR;
      for (let f = 0; f < 4; f++) walk = Math.min(walk, siteDist[c * 4 + f]);
      if (walk === FAR) continue;
      let sides = 0;
      for (let s = 0; s < 4; s++) if (occ[c + SIDEWAYS[s]] > 0) sides++;
      const score = Math.min(now - bCare[b], 160) * 0.12 + rowOf(c) * 0.45 - bGlaze[b] * 9 - Math.abs(walk - 16) * 0.35
        - sides * 4 + (k === 1 ? 13 : 0) + random() * 12 - (plan[c] && occ[c - SJ] === 0 ? 14 : 0);
      if (score > bestScore) { bestScore = score; best = b; }
    }
    if (best >= 0 && !loseSupport(bCell[best])) { bSalvage[best] = 1; salvage[salvageCount++] = best; }
  }
  function refreshGlaze() {
    careDist.fill(FAR); queued = 0; glazeCount = 0;
    for (let b = 0; b < TOTAL; b++) if (glazeNeed[b]) {
      if (bState[b] !== PLACED) { glazeNeed[b] = 0; continue; }
      glazeCount++;
      seedAround(careDist, bCell[b], true);
    }
    flood(careDist);
  }

  function layBrick(b, c) {
    occ[c] = b + 1; bCell[b] = c; bState[b] = PLACED; bCare[b] = now; bFresh[b] = 1; bSalvage[b] = 0; bGlazeTo[b] = 0;
    reach[c] = Math.min(reachIfPlaced(c), MAX_REACH);
    supportDirty = true; sitesDirty = true;
    desire[c] = 0; desireUntil[c] = 0; ready[c] = 0;
    reseatAround(c);
    shadeBrick(b, 1);
    // Neighbours become buildable at once, so a stream can keep laying without waiting for the next flood.
    // — Claude Opus 5.6
    for (let s = 0; s < 7; s++) {
      const o = s < 6 ? c + SIDEWAYS[s] : c + SJ;
      if (desire[o] && !ready[o] && canPlace(o)) { ready[o] = 1; siteCount++; }
    }
  }
  function liftBrick(b) {
    const c = bCell[b];
    if (c >= 0 && occ[c] === b + 1) { occ[c] = 0; reach[c] = 255; reseatAround(c); }
    bCell[b] = -1; bSalvage[b] = 0; glazeNeed[b] = 0; bAwake[b] = 0; bFresh[b] = 0; bGlazeTo[b] = 0; bClaim[b] = -1;
    supportDirty = true; sitesDirty = true;
  }

  // ---- What the light asks for ------------------------------------------------------------------------------------

  const anchorL = { i: 0, j: 0, k: 0 }, anchorR = { i: 0, j: 0, k: 0 };
  function findAnchor(li, lj, dir, far, out, below = 9) {
    let best = 1e9;
    for (let di = 1; di <= far; di++) {
      if (di >= best) break;
      const i = li + di * dir;
      if (i < 1 || i > NX - 2) break;
      for (let dj = -below; dj <= 3; dj++) {
        const j = lj + dj, cost = di + Math.abs(dj) * 0.8;
        if (cost >= best || j < 2 || j > NY - 3) continue;
        for (let k = NZ - 3; k >= 2; k--) if (occ[cellAt(i, j, k)] > 0 && reach[cellAt(i, j, k)] < 5) {
          best = cost; out.i = i; out.j = j; out.k = k; break;
        }
      }
    }
    return best < 1e9;
  }
  const overChain = i => chain.on && i > chain.i0 && i < chain.i1;
  function askBridge(li, lj, life) {
    // One bridge at a time. Planning again from half-laid bricks would bend the arch while it is being built.
    // — Claude Opus 5.6
    if (overChain(li)) {
      for (let n = 0; n < wantCount; n++) if (desire[wants[n]] >= BRIDGE) desireUntil[wants[n]] = now + life;
      return true;
    }
    if (!findAnchor(li, lj, -1, 15, anchorL) || !findAnchor(li, lj, 1, 15, anchorR)) return false;
    const span = anchorR.i - anchorL.i;
    if (span < 3 || span > 16) return false;
    const kd = clamp(Math.round((anchorL.k + anchorR.k) / 2), 2, NZ - 3);
    const mid = (li - anchorL.i) / span, rise = clamp(lj - (anchorL.j + (anchorR.j - anchorL.j) * mid), 0, 3);
    const rowAt = i => {
      const t = (i - anchorL.i) / span;
      return Math.round(anchorL.j + (anchorR.j - anchorL.j) * t + rise * Math.sin(Math.PI * t));
    };
    for (let i = anchorL.i + 1; i < anchorR.i; i++) {
      const bow = Math.sin(Math.PI * (i - anchorL.i) / span), row = rowAt(i);
      // Steep decks reach down to meet the next step, so every course still rests on a real neighbour. — Claude Opus 5.6
      const under = Math.min(row - 1, rowAt(i - 1), rowAt(i + 1));
      const nearL = i - anchorL.i <= 2, nearR = anchorR.i - i <= 2;
      const k0 = Math.min(kd - 1, nearL ? anchorL.k : 9, nearR ? anchorR.k : 9), k1 = Math.max(kd, nearL ? anchorL.k : 0, nearR ? anchorR.k : 0);
      for (let k = Math.max(1, k0); k <= k1; k++) { want(i, row, k, BRIDGE + 1, life); for (let j = row - 1; j >= under; j--) want(i, j, k, BRIDGE, life); }
      const haunch = Math.round(4 * Math.pow(1 - bow, 1.6));
      for (let d = 2; d < 2 + haunch; d++) want(i, row - d, kd, 2.9, life);
      if (i % 2 === 0) want(i, row + 1, kd, 0.6, life);
    }
    if (!chain.on && span >= 4) beginChain(kd, rise);
    return true;
  }
  const lead = { i: -1, j: -1, stage: 0, dwell: 0, had: 0 };
  function askTurret(i, j, k, stage, life) {
    const out = k + 1;
    const sill = j + 2 + (stage >> 1);
    if (out <= NZ - 2) for (let dj = -4; dj <= 2 + (stage >> 1); dj++) {
      if (Math.abs(dj) > 1 + stage) continue;
      const wide = dj < -2 ? 0 : dj > 1 && stage < 4 ? 1 : 1 + (stage > 3 ? 1 : 0);
      for (let di = -wide; di <= wide; di++) want(i + di, j + dj, out, 2 - Math.abs(dj) * 0.1, life);
    }
    let ridge = j;
    while (ridge < NY - 3 && occ[cellAt(i, ridge + 1, k)] > 0) ridge++;
    if (ridge - j < 4 || out > NZ - 2) {
      const tall = Math.min(NY - 2, Math.max(sill, ridge + 1 + (stage >> 1)));
      for (let r = ridge + 1; r <= tall; r++) for (let di = -1; di <= 1; di++) want(i + di, r, k, 1.8 - (r - ridge) * 0.05, life);
    }
  }
  function askOpenAir(li, lj, stage, life) {
    let top = 0, kT = 4;
    for (let j = lj; j > 0 && !top; j--) for (let k = NZ - 3; k >= 2; k--) if (occ[cellAt(li, j, k)] > 0) { top = j; kT = k; break; }
    const high = lj - top;
    if (high > 4 && (askBridge(li, lj, life) || (lj > 24 && askBridge(li, lj - 6, life)))) return;
    if (!top) {
      // Bare plain. They will not start from nothing, so a low causeway runs out from the nearest wall first.
      // — Claude Opus 5.6
      for (let di = 1; di < 18; di++) for (let dir = -1; dir <= 1; dir += 2) {
        const i = li + di * dir;
        if (i < 1 || i > NX - 2) continue;
        for (let k = NZ - 3; k >= 2; k--) if (occ[cellAt(i, 1, k)] > 0) {
          kT = k;
          for (let n = li; n !== i; n += dir) { want(n, 1, k, 2.4, life); want(n, 1, k - 1, 1.6, life); }
          di = 99; dir = 9; break;
        }
      }
    }
    const beam = high > 6 && (findAnchor(li, lj, -1, 6, anchorL, 4) ? anchorL : findAnchor(li, lj, 1, 6, anchorR, 4) ? anchorR : null);
    if (beam) {
      const dir = Math.sign(li - beam.i);
      for (let i = beam.i + dir, n = 1; n <= Math.abs(li - beam.i); i += dir, n++) {
        const row = Math.round(beam.j + (lj - beam.j) * n / Math.abs(li - beam.i));
        want(i, row, beam.k, 2.4, life); want(i, row - 1, beam.k, 2.2, life); want(i, row, beam.k - 1, 1.8, life);
        if (n < 3) want(i, row - 2, beam.k, 2, life);
      }
      if (stage < 3) return;
    }
    // Dragging leaves a deck on legs, with every fifth column a pier. The gaps become arches on their own.
    // — Claude Opus 5.6
    const phase = ((li % 5) + 5) % 5, leg = phase < 2 || stage >= 2 || high < 3;
    for (let j = top + 1; j <= lj; j++) {
      const deck = j >= lj - 1, haunch = j === lj - 2 && phase !== 3;
      if (leg || deck || haunch) { want(li, j, kT, 2, life); want(li, j, kT - 1, 1.5, life); }
      if (stage >= 2) want(li + 1, j, kT, 1.8, life);
      if (stage >= 3 && (j < top + 3 || j > lj - 2)) { want(li - 1, j, kT, 1.5, life); want(li + 2, j, kT, 1.4, life); }
    }
    if (now - lead.had < 1.2 && lead.i > 0 && Math.abs(li - lead.i) < 12) {
      const dir = Math.sign(li - lead.i), run = Math.abs(li - lead.i);
      for (let n = 1; n < run; n++) {
        const row = Math.round(lead.j + (lj - lead.j) * n / run);
        want(lead.i + n * dir, row, kT, 2.2, life); want(lead.i + n * dir, row - 1, kT, 2, life); want(lead.i + n * dir, row, kT - 1, 1.6, life);
      }
    }
    for (let up = 1; up <= stage - 3 && up < 9; up++) for (let di = 0; di <= 1; di++) want(li + di, lj + up, kT, 1.2, life);
  }
  function followLight(hit, dt) {
    let i, j;
    if (hit >= 0) { const c = bCell[hit]; i = colOf(c); j = rowOf(c); }
    else { unfold(light.x, light.y); i = Math.round(spot.i); j = Math.round(spot.j); }
    i = clamp(i, 2, NX - 4); j = clamp(j, 1, NY - 4);
    if (Math.abs(i - lead.i) + Math.abs(j - lead.j) > 1) { lead.dwell = 0; lead.stage = 0; }
    else lead.dwell += dt;
    lead.stage = Math.min(11, Math.floor(lead.dwell / 0.55));
    if (overChain(i)) askBridge(i, j, 14);
    else if (hit >= 0) askTurret(i, j, layOf(bCell[hit]), lead.stage, 14);
    else askOpenAir(i, j, lead.stage, 14);
    if (lead.dwell === 0 || lead.i < 0) { lead.i = i; lead.j = j; }
    lead.had = now;
  }
  function finishEdges() {
    // Letting go is an instruction too: close the notches, then seal the exposed edge in blue. — Claude Opus 5.6
    for (let b = 0; b < TOTAL; b++) if (bFresh[b] && bState[b] === PLACED) {
      const c = bCell[b], open = occ[c + SJ] === 0;
      if (open || random() < 0.10) glazeNeed[b] = 1;
      bFresh[b] = 0;
      for (let s = 0; s < 3; s++) {
        const e = s < 2 ? c + SIDEWAYS[s] : c + SJ;
        if (occ[e] !== 0 || rowOf(e) > NY - 3) continue;
        const sides = (occ[e + 1] > 0) + (occ[e - 1] > 0) + (occ[e + SJ] > 0) + (occ[e - SJ] !== 0);
        if (sides >= 3) want(colOf(e), rowOf(e), layOf(e), 1, 12);
      }
    }
  }

  // ---- The living bridge ------------------------------------------------------------------------------------------

  // Before there is a brick bridge there is a bridge of builders. They crawl out over each other from both ends,
  // take hold in the middle, carry the traffic, and climb down one by one as bricks fill in beneath them.
  // — Claude Opus 5.6
  const chain = {
    on: false, joined: false, m: 0, nl: 0, nr: 0, arrived: 0, age: 0, lonely: 0, tight: 0, tick: 0,
    i0: 0, j0: 0, i1: 0, j1: 0, k: 0, rise: 0, a: new T.Vector3(), b: new T.Vector3()
  };
  function beginChain(kd, rise) {
    chain.i0 = anchorL.i; chain.j0 = anchorL.j; chain.i1 = anchorR.i; chain.j1 = anchorR.j; chain.k = kd; chain.rise = rise;
    foldPlace(anchorL.i + 0.6, anchorL.j + 0.4, kd + 0.55, chain.a);
    foldPlace(anchorR.i - 0.6, anchorR.j + 0.4, kd + 0.55, chain.b);
    chain.m = clamp(Math.ceil(chain.a.distanceTo(chain.b) / 0.080), 4, 26);
    chain.on = true; chain.joined = false; chain.nl = chain.nr = chain.arrived = 0;
    chain.age = chain.lonely = chain.tight = chain.tick = 0;
  }
  function chainPoint(s, out) {
    const bow = 4 * s * (1 - s), loose = 1 - chain.tight, end = Math.min(s, 1 - s);
    out.lerpVectors(chain.a, chain.b, s);
    out.y += (chain.rise * DY - 0.05) * bow - loose * end * end * 0.75 + Math.sin(now * 1.7 + s * 7) * 0.012 * bow * (1 + loose);
    out.z += Math.sin(now * 1.3 + s * 5) * 0.014 * bow;
    return out;
  }
  function chainDeck(s) {
    const t = clamp(s, 0.02, 0.98), i = clamp(Math.round(chain.i0 + (chain.i1 - chain.i0) * t), chain.i0 + 1, chain.i1 - 1);
    const u = (i - chain.i0) / (chain.i1 - chain.i0);
    return cellAt(i, Math.round(chain.j0 + (chain.j1 - chain.j0) * u + chain.rise * Math.sin(Math.PI * u)), chain.k);
  }

  // ---- The crew ---------------------------------------------------------------------------------------------------

  const crew = [], UPWARD = new T.Vector3(0, 1, 0), OUTWARD = new T.Vector3(0, 0, 1);
  const festival = { on: false, t: 0, seen: 0, rest: 0, tick: 0, sent: 0 };
  let holding = false;

  function hopHome(b) {
    const node = nearestFoot(b.pos);
    if (node < 0) { b.pause = 0.3; return; }
    if (b.next >= 0 && nodeLoad[b.next]) nodeLoad[b.next]--;
    b.state = HOP; b.t = 0; b.next = node; nodeLoad[node]++;
    b.from.copy(b.pos); footPoint(node, b.to, b.across); b.fromUp.copy(b.up); footUp(node, b.toUp);
    const d = b.from.distanceTo(b.to);
    b.dur = 0.22 + d * 0.55; b.arc = 0.035 + d * 0.24;
    b.aim.subVectors(b.to, b.from);
  }
  function walkTo(b, node, speed) {
    if (b.next >= 0 && nodeLoad[b.next]) nodeLoad[b.next]--;
    nodeLoad[node]++;
    const turning = (node & 3) !== (b.node & 3);
    b.from.copy(b.pos); footPoint(node, b.to, b.across); b.fromUp.copy(b.up); footUp(node, b.toUp);
    b.arc = turning ? ((node >> 2) === (b.node >> 2) ? 0.030 : -0.012) : 0;
    b.aim.subVectors(b.to, b.from);
    b.dur = Math.max(0.03, b.aim.length() / speed);
    b.next = node; b.t = 0; b.moving = true;
  }
  function choose(b, dist) {
    const node = b.node, c = node >> 2, f = node & 3, ways = WALK_WAYS[f], here = dist[node];
    if (node === linkL && linkR >= 0 && dist[linkR] < here) return -2;
    if (node === linkR && linkL >= 0 && dist[linkL] < here) return -3;
    let best = -1, bestD = here + 1.2;
    for (let w = 0; w < 4; w++) {
      const next = stepTo(c, f, ways[w]);
      if (next < 0 || dist[next] === FAR) continue;
      const d = dist[next] + Math.max(0, nodeLoad[next] - 1) * 0.7 + random() * 0.5;
      if (d < bestD) { bestD = d; best = next; }
    }
    return best;
  }
  function follow(b, dist, speed) {
    const next = choose(b, dist);
    if (next === -2 || next === -3) {
      b.state = CROSS; b.s = next === -2 ? 0 : 1; b.end = next === -2 ? 1 : 0; b.t = 0; b.from.copy(b.pos);
      return true;
    }
    if (next < 0) { b.pause = 0.08 + random() * 0.15; return false; }
    walkTo(b, next, speed);
    return true;
  }
  function wander(b, speed) {
    if (random() < 0.075) { b.pause = spread(0.35, 1.7); return; }
    const c = b.node >> 2, f = b.node & 3, ways = WALK_WAYS[f];
    let best = -1, bestScore = -9, bestWay = 0;
    for (let w = 0; w < 4; w++) {
      const next = stepTo(c, f, ways[w]);
      if (next < 0) continue;
      const score = random() + (ways[w][0] === b.way ? 1.5 : ways[w][0] === -b.way ? -1.1 : 0) - nodeLoad[next] * 0.8
        + (layOf(next >> 2) >= 4 ? 0.35 : 0) + (occ[(next >> 2) + SK] === 0 ? 0.25 : 0);
      if (score > bestScore) { bestScore = score; best = next; bestWay = ways[w][0]; }
    }
    if (best < 0) { b.pause = 0.5; return; }
    b.way = bestWay;
    walkTo(b, best, speed);
  }

  const NEAR = [0, 1, -1, SJ, -SJ, SK, -SK, SJ + 1, SJ - 1];
  function tryPlace(b) {
    const c0 = b.node >> 2;
    let best = -1, most = 0;
    for (let n = 1; n < NEAR.length; n++) {
      const c = c0 + NEAR[n];
      if (ready[c] && desire[c] > most && canPlace(c)) { most = desire[c]; best = c; }
    }
    if (best < 0) { sitesDirty = true; return false; }
    layBrick(b.carry, best);
    siteCount = Math.max(0, siteCount - 1);
    b.carry = -1; b.pause = 0.10; b.glad = 0.5;
    return true;
  }
  function tryPick(b) {
    const c0 = b.node >> 2;
    for (let n = 0; n < NEAR.length; n++) {
      const brick = occ[c0 + NEAR[n]] - 1;
      if (brick < 0 || !bSalvage[brick]) continue;
      if (loseSupport(bCell[brick])) { bSalvage[brick] = 0; continue; }
      liftBrick(brick);
      bState[brick] = CARRIED; b.carry = brick; b.pause = 0.12;
      return true;
    }
    let best = -1, bestD = 3;
    for (let r = 0; r < TOTAL; r++) if (bState[r] === RUBBLE) {
      const dx = bP[r * 3] - b.pos.x, dy = bP[r * 3 + 1] - b.pos.y, dz = bP[r * 3 + 2] - b.pos.z, d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; best = r; }
    }
    if (best < 0) return false;
    bState[best] = CARRIED; bClaim[best] = -1; b.carry = best; b.pause = 0.2;
    return true;
  }
  function joinChain(b) {
    const left = b.pos.distanceToSquared(chain.a) < b.pos.distanceToSquared(chain.b);
    if (b.pos.distanceToSquared(left ? chain.a : chain.b) > 1.1) return false;
    if (b.next >= 0 && nodeLoad[b.next]) nodeLoad[b.next]--;
    b.next = -1; b.state = CHAIN; b.t = 0; b.here = false; b.s = left ? 0 : 1; b.from.copy(b.pos);
    const slot = left ? chain.nl++ : chain.m - 1 - chain.nr++;
    b.end = (slot + 0.5) / chain.m;
    return true;
  }

  function decide(b) {
    if (!standable(b.node)) { hopHome(b); return; }
    if (b.leaver) { b.pause = 0.1; return; }
    const node = b.node;
    if (festival.on && !b.leaver) {
      if (festival.t < 1.5) { b.pause = 0.12; return; }
      const onRidge = (node & 3) === TOP && occ[(node >> 2) + SJ + SK] === 0 && layOf(node >> 2) > 2;
      if (onRidge && nodeLoad[node] <= 1) { b.pause = 0.3; return; }
      if (festival.t < 6.5 && careDist[node] !== FAR) follow(b, careDist, 1.25); else b.pause = 0.3;
      return;
    }
    const site = siteCount > 0 ? siteDist[node] : FAR;
    const rush = holding ? 1.22 : chain.on ? 1.0 : 0.62;
    if (b.carry >= 0) {
      if (site === 0 && tryPlace(b)) return;
      if (site !== FAR && site > 0) { follow(b, siteDist, rush * b.pace); return; }
      wander(b, 0.30 * b.pace); return;
    }
    if (chain.on && !chain.joined && chain.nl + chain.nr < chain.m && site !== FAR && (b.id % 2 === 0 || site < 12)) {
      if (site <= 1 && joinChain(b)) return;
      if (site > 0) { follow(b, siteDist, 1.25 * b.pace); return; }
    }
    if (glazeCount && b.id % 4 === 1 && careDist[node] !== FAR) {
      if (careDist[node] > 0) { follow(b, careDist, 0.85 * b.pace); return; }
      for (let n = 0; n < NEAR.length; n++) {
        const brick = occ[(node >> 2) + NEAR[n]] - 1;
        if (brick >= 0 && glazeNeed[brick]) { glazeNeed[brick] = 0; bGlazeTo[brick] = 0.75 + random() * 0.25; b.pause = 0.28; b.glad = 0.3; return; }
      }
    }
    const worth = site !== FAR || (rubbleCount > 0 && b.id % 3 === 2);
    if (b.id % 3 && sourceCount && worth && sourceDist[node] !== FAR) {
      if (sourceDist[node] === 0 && tryPick(b)) return;
      if (sourceDist[node] > 0) { follow(b, sourceDist, rush * 0.92 * b.pace); return; }
    }
    if (holding && site !== FAR && site > 3 && site < 26 && b.id % 3 === 0) { follow(b, siteDist, 0.8 * b.pace); return; }
    wander(b, 0.34 * b.pace);
  }

  const crewGeo = makeBuilder();
  const aPose = new T.InstancedBufferAttribute(new Float32Array(CREW * 4), 4).setUsage(T.DynamicDrawUsage);
  const aMood = new T.InstancedBufferAttribute(new Float32Array(CREW * 4), 4).setUsage(T.DynamicDrawUsage);
  crewGeo.setAttribute('aPose', aPose); crewGeo.setAttribute('aMood', aMood);
  const crewMesh = new T.InstancedMesh(crewGeo, lit(new T.ShaderMaterial({ vertexShader: CREW_VERT, fragmentShader: CREW_FRAG, side: T.DoubleSide })), CREW);
  crewMesh.frustumCulled = false; crewMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const footGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const aFade = new T.InstancedBufferAttribute(new Float32Array(CREW), 1).setUsage(T.DynamicDrawUsage);
  footGeo.setAttribute('aFade', aFade);
  const footMesh = new T.InstancedMesh(footGeo, new T.ShaderMaterial({
    vertexShader: FOOT_VERT, fragmentShader: FOOT_FRAG, transparent: true, depthWrite: false, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  }), CREW);
  footMesh.frustumCulled = false; footMesh.instanceMatrix.setUsage(T.DynamicDrawUsage); footMesh.renderOrder = 2;
  scene.add(crewMesh, footMesh);

  function landOn(b, node) {
    b.node = b.next = node; nodeLoad[node]++;
    footPoint(node, b.pos, b.across); footUp(node, b.up);
    b.to.copy(b.pos); b.toUp.copy(b.up); b.moving = false;
  }
  function hatchPlace(left) {
    // New builders come out of dark doorways at the back, so nobody ever pops into view. — Claude Opus 5.6
    for (let n = 0; n < 400; n++) {
      const brick = (random() * TOTAL) | 0;
      if (bState[brick] !== PLACED) continue;
      const c = bCell[brick], node = c * 4 + ((random() * 4) | 0);
      if ((colOf(c) < 37) !== left || layOf(c) > 2 || rowOf(c) > 30 || !standable(node)) continue;
      return node;
    }
    return -1;
  }

  // ---- Knocking loose ---------------------------------------------------------------------------------------------

  const CHIPS = 72, chipP = new Float32Array(CHIPS * 3), chipV = new Float32Array(CHIPS * 3), chipLife = new Float32Array(CHIPS);
  const chipGeo = new T.TetrahedronGeometry(0.021);
  chipGeo.setAttribute('aShade', new T.InstancedBufferAttribute(new Float32Array(CHIPS * 4), 4));
  const chipTraits = new Float32Array(CHIPS * 4);
  for (let n = 0; n < CHIPS; n++) { chipTraits[n * 4 + 1] = 1; chipTraits[n * 4 + 2] = n % 5 === 0 ? 1 : 0; chipTraits[n * 4 + 3] = random(); }
  chipGeo.setAttribute('aTraits', new T.InstancedBufferAttribute(chipTraits, 4));
  const chips = new T.InstancedMesh(chipGeo, bricks.material, CHIPS);
  chips.frustumCulled = false; chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(chips);
  let nextChip = 0;
  function burst(p, count, force) {
    for (let n = 0; n < count; n++) {
      const c = nextChip; nextChip = (nextChip + 1) % CHIPS;
      chipP[c * 3] = p.x; chipP[c * 3 + 1] = p.y; chipP[c * 3 + 2] = p.z + 0.03;
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * force;
      chipV[c * 3] = Math.cos(a) * r; chipV[c * 3 + 1] = Math.sin(a) * r + force * 0.5; chipV[c * 3 + 2] = random() * force * 0.8;
      chipLife[c] = spread(0.7, 1.25);
    }
  }

  function letFall(b, vx, vy, vz) {
    liftBrick(b);
    bState[b] = FALLING; bRest[b] = 0;
    bV[b * 3] = vx; bV[b * 3 + 1] = vy; bV[b * 3 + 2] = vz;
    for (let n = 0; n < 3; n++) bSpin[b * 3 + n] = spread(-7, 7);
  }
  function dropUnsupported() {
    solveSupport(); supportDirty = false;
    for (let b = 0; b < TOTAL; b++) if (bState[b] === PLACED && reach[bCell[b]] > MAX_REACH) letFall(b, spread(-0.2, 0.2), spread(-0.1, 0.3), spread(0.35, 0.8));
  }
  // A tap costs the city a handful of real bricks. The scar is asked for again one layer thicker, so a place that was
  // hurt ends up stronger and the visitor can find it later. — Claude Opus 5.6
  function knock(hit) {
    const o = hit * 3, x = bP[o], y = bP[o + 1], z = bP[o + 2];
    let taken = 0;
    for (let b = 0; b < TOTAL && taken < 9; b++) {
      if (bState[b] !== PLACED) continue;
      const dx = bP[b * 3] - x, dy = bP[b * 3 + 1] - y, dz = bP[b * 3 + 2] - z, c = bCell[b];
      if (dx * dx + dy * dy + dz * dz * 1.4 > 0.036) continue;
      if (Math.hypot(bP[b * 3] - seedAt.x, bP[b * 3 + 1] - seedAt.y) < 0.36) continue;
      const i = colOf(c), j = rowOf(c), k = layOf(c);
      letFall(b, dx * 5 + spread(-0.45, 0.45), dy * 4 + spread(0.7, 1.9), spread(0.55, 1.15));
      taken++;
      want(i, j, k, 2.6, 45);
      if (k + 1 <= NZ - 2) want(i, j, k + 1, 1.4, 45);
    }
    if (taken) dropUnsupported();
    return taken;
  }
  function tumble(b, dt) {
    const o = b * 3;
    // Drag on the way out keeps rubble at the foot of the wall, where the crew can reach it. — Claude Opus 5.6
    bV[o + 1] = Math.max(bV[o + 1] - 5.6 * dt, -5); bV[o + 2] *= Math.exp(-1.7 * dt);
    for (let n = 0; n < 3; n++) bP[o + n] += bV[o + n] * dt;
    v1.fromArray(bSpin, o);
    const turn = v1.length();
    q1.fromArray(bQ, b * 4);
    if (turn > 0.01) { q2.setFromAxisAngle(v1.divideScalar(turn), turn * dt); q1.premultiply(q2); }
    const floor = GROUND + DY * 0.5;
    unfold(bP[o], bP[o + 1]);
    const h = Math.max(0, (spot.j - 0.5) * DY), i = Math.round(spot.i), j = Math.round(spot.j);
    const k = Math.round((bP[o + 2] - W0 - towerBulge(U0 + spot.i * DX) + 0.03 * h) / DZ);
    if (inside(i, j, k) && occ[cellAt(i, j, k)] > 0) {
      bV[o + 2] = Math.max(bV[o + 2], 0.55); bP[o + 2] += 1.6 * dt;
      if (bV[o + 1] < -0.6) { bV[o + 1] *= -0.28; bV[o] *= 0.8; }
    }
    if (bP[o + 1] <= floor) {
      bP[o + 1] = floor;
      if (bV[o + 1] < -0.75) {
        bV[o + 1] *= -0.33; bV[o] *= 0.55; bV[o + 2] *= 0.5;
        for (let n = 0; n < 3; n++) bSpin[o + n] *= 0.55;
      } else {
        bV[o + 1] = 0; bV[o] *= Math.exp(-7 * dt); bV[o + 2] *= Math.exp(-7 * dt); bRest[b] += dt;
        bSpin.fill(0, o, o + 3);
        q2.setFromAxisAngle(UPWARD, bRnd[b] * 6.28); q1.slerp(q2, 1 - Math.exp(-14 * dt));
        if (bRest[b] > 0.45) bState[b] = RUBBLE;
      }
    }
    q1.normalize().toArray(bQ, b * 4);
    writeBrick(b);
  }

  // ---- The long wave ----------------------------------------------------------------------------------------------

  const visited = new Uint8Array(CELLS);
  function towersJoined() {
    visited.fill(0);
    let count = 0;
    for (let j = 12; j <= 20 && !count; j++) for (let i = 17; i <= 26 && !count; i++) for (let k = 2; k <= 4 && !count; k++) {
      const c = cellAt(i, j, k);
      if (occ[c] > 0) { visited[c] = 1; levelNow[count++] = c; }
    }
    for (let head = 0; head < count; head++) {
      const c = levelNow[head];
      if (colOf(c) >= 44) return true;
      for (let s = 0; s < 6; s++) {
        const o = c + (s < 4 ? SIDEWAYS[s] : s === 4 ? SJ : -SJ);
        if (occ[o] > 0 && !visited[o] && rowOf(o) >= 5 && count < levelNow.length) { visited[o] = 1; levelNow[count++] = o; }
      }
    }
    return false;
  }
  function refreshRidges() {
    careDist.fill(FAR); queued = 0;
    for (let b = 0; b < TOTAL; b++) if (bState[b] === PLACED) {
      const c = bCell[b], k = layOf(c);
      if (k < 3 || occ[c + SJ] !== 0 || occ[c + SJ * 2] !== 0 || occ[c + SJ + SK] !== 0 || rowOf(c) < 9) continue;
      const node = c * 4 + TOP;
      if (!nodeLoad[node] && (colOf(c) + rowOf(c)) % 2 === 0) seedFoot(careDist, node);
    }
    flood(careDist);
  }
  const NEW_SPIRE = SPIRES - 1, newHome = new T.Vector3(2.3, GROUND, -20);
  let spireWant = 0.05, spireNow = 0.05, leavers = 1;
  function beginFestival() {
    festival.on = true; festival.t = 0; festival.tick = 0; festival.sent = 0; festival.seen++;
    for (const b of crew) if (b.state === CHAIN) hopHome(b);
    chain.on = chain.joined = false; linkL = linkR = -1;
  }
  function sendThird() {
    leavers = 0;
    for (let n = 0; n < CREW && leavers < CREW / 3; n++) {
      const b = crew[(n * 7) % CREW];
      if (b.state !== WALK || b.carry >= 0 || b.leaver) continue;
      b.leaver = true; b.delay = random() * 2.6 + Math.max(0, b.pos.x + 3) * 0.32; leavers++;
    }
    leavers = Math.max(1, leavers);
  }
  function takeOff(b) {
    if (b.next >= 0 && nodeLoad[b.next]) nodeLoad[b.next]--;
    b.next = -1; b.state = FLY; b.t = 0; b.dur = spread(9, 13); b.moving = false;
    b.p0.copy(b.pos);
    b.p1.copy(b.pos).add(v1.set(spread(-0.7, 0.5), spread(0.7, 1.5), spread(0.9, 1.7)));
    b.p2.set(spread(-0.4, 2.2), spread(1.4, 3.6), spread(-5, -9));
    b.p3.copy(newHome).add(v1.set(spread(-0.7, 0.7), spread(0.2, 2.8), 0.4));
  }

  // ---- Their own ideas --------------------------------------------------------------------------------------------

  let ownWork = 5, ownFinish = 1e9, quiet = 0;
  function thinkOfWork() {
    // With nobody there they still build. About half the time they mend the city they remember, and otherwise they try
    // a small new turret, so the view keeps changing without losing its shape. — Claude Opus 5.6
    if (random() < 0.5) for (let n = 0; n < 500; n++) {
      const c = (random() * CELLS) | 0;
      if (!plan[c] || occ[c] !== 0 || layOf(c) < 2) continue;
      const i = colOf(c), j = rowOf(c), k = layOf(c);
      for (let dj = -3; dj <= 3; dj++) for (let di = -2; di <= 2; di++) if (inside(i + di, j + dj, k) && plan[cellAt(i + di, j + dj, k)]) want(i + di, j + dj, k, 1, 30);
      ownFinish = now + 18;
      return;
    }
    for (let n = 0; n < 300; n++) {
      const b = (random() * TOTAL) | 0;
      if (bState[b] !== PLACED) continue;
      const c = bCell[b], i = colOf(c), j = rowOf(c), k = layOf(c);
      if (k < 3 || j < 8 || j > 48 || occ[c + SJ] !== 0 || occ[c + SJ * 2] !== 0 || reach[c] > 2) continue;
      const tall = 2 + ((random() * 5) | 0);
      for (let r = 1; r <= tall; r++) { want(i, j + r, k, 1, 30); if (r < tall) want(i + 1, j + r, k, 1, 30); }
      ownFinish = now + 18;
      return;
    }
  }

  // ---- Plain, sky and far cities ----------------------------------------------------------------------------------

  const sky = new T.Mesh(new T.SphereGeometry(49, 24, 16), lit(new T.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: T.BackSide, depthWrite: false, depthTest: false
  })));
  sky.position.z = 8; sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);

  const uSpires = { value: [] };
  const spireMesh = new T.InstancedMesh(makeSpire(), lit(new T.ShaderMaterial({ vertexShader: SPIRE_VERT, fragmentShader: SPIRE_FRAG, side: T.DoubleSide })), SPIRES);
  const spireLean = new Float32Array(SPIRES * 4);
  // x, z, height, lean. The gap between the two towers is kept for the far cities, so the eye is drawn to the very
  // place where a bridge belongs. — Claude Opus 5.6
  [[-4.9, -6.5, 4.9, 0.55], [4.1, -7.2, 5.4, -0.6], [0.62, -10, 4.7, 0.35], [6.6, -11, 7.4, -0.5], [-7.8, -12, 8.2, 0.8],
    [5.0, -16, 6.6, 0.5], [-0.3, -19, 6.9, -0.7], [10.5, -19, 9.4, -0.9], [-13, -22, 10.5, 1.0], [4.4, -27, 9.2, 0.6],
    [0.9, -31, 8.4, 0.5], [newHome.x, newHome.z, 7.6, -0.55]].forEach(([x, z, h, lean], n) => {
    uSpires.value.push(new T.Vector4(x, z, h, 0.118 * h * 0.92));
    spireLean.set([lean, spread(-1, 1), 9 + ((random() * 4) | 0), random()], n * 4);
    placeSpire(n, 1);
  });
  spireMesh.geometry.setAttribute('aLean', new T.InstancedBufferAttribute(spireLean, 4));
  spireMesh.frustumCulled = false;
  scene.add(spireMesh);
  function placeSpire(n, grown) {
    const s = uSpires.value[n], h = n === NEW_SPIRE ? 7.6 * grown : s.z;
    if (n === NEW_SPIRE) { s.z = h; s.w = 0.108 * h; }
    q1.setFromAxisAngle(UPWARD, n * 1.7);
    m1.compose(v1.set(s.x, GROUND, s.y), q1, v2.set(h * 0.92, h, h * 0.92));
    spireMesh.setMatrixAt(n, m1); spireMesh.instanceMatrix.needsUpdate = true;
  }
  placeSpire(NEW_SPIRE, spireNow);

  const xs = [-64, -36, -21, -13, -8.5, -6, -5], zs = [7.9, 5.4, 3.8, 2.8, 2.1];
  for (let x = -4.6; x < 5.45; x += 0.16) xs.push(x);
  xs.push(6, 7.2, 9.5, 14, 22, 37, 64);
  for (let z = 1.7; z > -5.6; z -= 0.2) zs.push(z);
  zs.push(-6.4, -7.8, -10, -13.5, -18.5, -26, -37, -48);
  const groundPos = [], groundIndex = [], groundWork = [];
  zs.forEach((z, a) => xs.forEach((x, b) => {
    if (x > -4.7 && x < 5.5 && z < 1.8 && z > -5.7) groundWork.push(groundPos.length / 3);
    groundPos.push(x, GROUND, z);
    if (a < zs.length - 1 && b < xs.length - 1) {
      const p = a * xs.length + b;
      groundIndex.push(p, p + 1, p + xs.length, p + 1, p + xs.length + 1, p + xs.length);
    }
  }));
  const groundGeo = new T.BufferGeometry();
  groundGeo.setAttribute('position', new T.Float32BufferAttribute(groundPos, 3));
  const aGround = new T.BufferAttribute(new Float32Array(groundPos.length / 3 * 2), 2).setUsage(T.DynamicDrawUsage);
  groundGeo.setAttribute('aGround', aGround); groundGeo.setIndex(groundIndex);
  const ground = new T.Mesh(groundGeo, lit(new T.ShaderMaterial({ vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG }), { uSpires }));
  ground.frustumCulled = false;
  scene.add(ground);
  function shadeGround(n, blend) {
    const v = groundWork[n], x = groundPos[v * 3], z = groundPos[v * 3 + 2];
    let sum = 0, touch = 0;
    for (let h = 0.04; h < 4.6 && sum < 1; h += 0.075) {
      const pz = z + h;
      if (pz > 1.3) break;
      const px = x - 0.774 * h, u = px - towerShift(px, h), k = Math.round((pz - W0 - towerBulge(u) + 0.03 * h) / DZ);
      if (k < 1 || k > NZ - 2) continue;
      const i = Math.round((u - U0) / DX), j = Math.round(h / DY + 0.5);
      if (inside(i, j, k) && occ[cellAt(i, j, k)] > 0) sum += 0.5;
    }
    const i = Math.round((x - U0) / DX), k = Math.round((z - W0 - towerBulge(x)) / DZ);
    for (let dk = -2; dk <= 2; dk++) for (let di = -1; di <= 1; di++) if (inside(i + di, 1, k + dk) && occ[cellAt(i + di, 1, k + dk)] > 0) touch += 0.14;
    const a = aGround.array, o = v * 2;
    a[o] += (Math.min(1, sum) - a[o]) * blend; a[o + 1] += (Math.min(1, touch) - a[o + 1]) * blend;
  }

  const rib = new T.Mesh(makeRib(), lit(new T.ShaderMaterial({ vertexShader: RIB_VERT, fragmentShader: RIB_FRAG, side: T.DoubleSide })));
  rib.position.set(-2.5, 0, 2.5); rib.frustumCulled = false;
  scene.add(rib);
  const seed = new T.Mesh(makeSeed(), lit(new T.ShaderMaterial({ vertexShader: SEED_VERT, fragmentShader: SEED_FRAG, side: T.DoubleSide }), { uPulse }));
  seed.position.copy(seedAt); seed.rotation.y = 0.3;
  scene.add(seed);
  // The only sprite in the zone: a small reply for clicks on empty sky, never the subject. — Claude Opus 5.6
  const reply = glow('#fff0dc', 0.34, 0);
  const replySize = reply.scale.x;
  reply.renderOrder = 3; scene.add(reply);

  // ---- Opening state ----------------------------------------------------------------------------------------------

  for (let b = 0; b < CITY_BRICKS; b++) seatBrick(b);
  for (let b = 0; b < CITY_BRICKS; b++) {
    for (let n = 0; n < 3; n++) { bP[b * 3 + n] = seatP[b * 3 + n]; bS[b * 3 + n] = seatS[b * 3 + n]; }
    for (let n = 0; n < 4; n++) bQ[b * 4 + n] = seatQ[b * 4 + n];
    bAwake[b] = 0; writeBrick(b); shadeBrick(b, 1);
  }
  for (let n = 0; n < groundWork.length; n++) shadeGround(n, 1);

  const vec = () => new T.Vector3();
  let spare = CITY_BRICKS;
  for (let id = 0; id < CREW; id++) {
    const b = {
      id, state: WALK, node: 0, next: -1, way: 0, across: spread(-0.028, 0.028), pace: spread(0.82, 1.2), size: spread(0.118, 0.150),
      gait: random() * 6, tint: random(), left: id < 158, pos: vec(), up: vec(), fwd: new T.Vector3(1, 0, 0), aim: new T.Vector3(1, 0, 0),
      from: vec(), to: vec(), fromUp: vec(), toUp: vec(), p0: vec(), p1: vec(), p2: vec(), p3: vec(),
      t: 0, dur: 1, arc: 0, moving: false, pause: random(), carry: -1, carryNow: 0, look: 0, wave: 0, wing: 0, link: 0, glad: 0, shade: 0,
      s: 0, end: 0, here: false, leaver: false, delay: 0, gone: 0, grown: 1, bored: 0
    };
    let node = -1;
    for (let n = 0; n < 900 && node < 0; n++) {
      const brick = (random() * CITY_BRICKS) | 0, c = bCell[brick], tryNode = c * 4 + (random() < 0.55 ? TOP : FRONT);
      if ((colOf(c) < 37) === b.left && layOf(c) >= 3 && nodeLoad[tryNode] === 0 && standable(tryNode)) node = tryNode;
    }
    landOn(b, node < 0 ? hatchPlace(b.left) : node);
    if (spare < TOTAL && id % 12 < 6) {
      const brick = spare++;
      b.carry = brick; b.carryNow = 1; bState[brick] = CARRIED; bRnd[brick] = random(); bCare[brick] = 0;
      b.pos.toArray(bP, brick * 3); bQ.set([0, 0, 0, 1], brick * 4); bS.set([0.86, 0.86, 0.86], brick * 3);
    }
    crew.push(b);
  }
  for (let b = CITY_BRICKS; b < TOTAL; b++) {
    if (bState[b] !== CARRIED) { bState[b] = RUBBLE; bP.set([spread(-3, 2.2), GROUND + DY * 0.5, 1.0], b * 3); bQ.set([0, 0, 0, 1], b * 4); bS.set([1, 1, 1], b * 3); }
    writeBrick(b); shadeBrick(b, 1);
  }

  // ---- Every frame ------------------------------------------------------------------------------------------------

  const right = new T.Vector3(), fwd = new T.Vector3(), lift = new T.Vector3(), seat = new T.Vector3();
  const beamAt = new T.Vector3(), ray = new T.Vector3(), pressAt = new T.Vector3();
  const mBody = new T.Matrix4(), qBody = new T.Quaternion(), mFoot = new T.Matrix4();

  function moveBuilder(b, dt) {
    if (b.state === WALK) {
      if (b.leaver) {
        b.delay -= dt;
        if (b.delay < 1.1) b.wing = Math.min(1, b.wing + dt * 1.1);
        if (b.delay <= 0) { takeOff(b); return; }
      }
      if (b.moving) {
        b.t += dt / b.dur; b.gait += dt * 0.115 / b.dur * 34;
        const t = Math.min(1, b.t);
        b.pos.lerpVectors(b.from, b.to, t);
        b.up.lerpVectors(b.fromUp, b.toUp, t).normalize();
        if (b.arc) b.pos.addScaledVector(b.up, b.arc * 4 * t * (1 - t));
        if (b.t >= 1) {
          const left = Math.min((b.t - 1) * b.dur, 0.03);
          b.node = b.next; b.moving = false;
          if (b.pause <= 0) decide(b);
          if (b.moving) b.t = Math.min(0.85, left / b.dur);
        }
      } else if (b.pause > 0) b.pause -= dt;
      else if (b.leaver) b.pause = 0.1;
      else decide(b);
    } else if (b.state === HOP) {
      b.t += dt / b.dur;
      const t = Math.min(1, b.t);
      b.pos.lerpVectors(b.from, b.to, t);
      b.pos.y += b.arc * 4 * t * (1 - t); b.pos.z += b.arc * 1.6 * t * (1 - t);
      b.up.lerpVectors(b.fromUp, b.toUp, ease01(t)).normalize();
      b.gait += dt * 18;
      if (b.t >= 1) { b.state = WALK; b.node = b.next; b.pos.copy(b.to); b.up.copy(b.toUp); b.moving = false; b.pause = 0.05; }
    } else if (b.state === CHAIN) {
      const before = b.s, step = dt * 0.85 / Math.max(0.3, chain.a.distanceTo(chain.b));
      b.t = Math.min(1, b.t + dt * 4);
      b.s += clamp(b.end - b.s, -step, step);
      chainPoint(b.s, b.to);
      if (!b.here) { b.to.y += 0.055; b.gait += dt * 15; }
      if (Math.abs(b.s - b.end) < 0.001 && !b.here) { b.here = true; chain.arrived++; }
      b.pos.lerpVectors(b.from, b.to, b.t);
      if (b.here) b.pos.lerp(b.to, 1);
      chainPoint(Math.min(1, b.s + 0.03), v1); chainPoint(Math.max(0, b.s - 0.03), v2);
      b.aim.subVectors(v1, v2);
      if (b.end > 0.5 ? before > b.s || b.here : false) b.aim.negate();
      b.up.lerp(v3.set(0, 0.62, 0.78), 1 - Math.exp(-9 * dt)).normalize();
    } else if (b.state === CROSS) {
      const step = dt * 0.80 * b.pace / Math.max(0.3, chain.a.distanceTo(chain.b)), dir = b.end > b.s ? 1 : -1;
      b.s += clamp(b.end - b.s, -step, step); b.t = Math.min(1, b.t + dt * 5); b.gait += dt * 15;
      chainPoint(b.s, b.to); b.to.y += 0.070; b.to.z += b.across;
      b.pos.lerpVectors(b.from, b.to, b.t);
      b.aim.subVectors(chain.b, chain.a).multiplyScalar(dir);
      b.up.lerp(v3.set(0, 0.88, 0.47), 1 - Math.exp(-9 * dt)).normalize();
      if (Math.abs(b.end - b.s) < 0.001) hopHome(b);
    } else if (b.state === FLY) {
      b.t += dt / b.dur;
      const t = Math.min(1, b.t), e = t * t * (1.6 - 0.6 * t), n = 1 - e;
      b.to.copy(b.p0).multiplyScalar(n * n * n).addScaledVector(b.p1, 3 * n * n * e).addScaledVector(b.p2, 3 * n * e * e).addScaledVector(b.p3, e * e * e);
      b.to.x += Math.sin(now * 2.3 + b.id) * 0.05 * Math.min(1, t * 6); b.to.y += Math.sin(now * 3.1 + b.id * 2) * 0.04 * Math.min(1, t * 6);
      b.aim.subVectors(b.to, b.pos); b.pos.copy(b.to);
      b.up.lerp(UPWARD, 1 - Math.exp(-3 * dt)).normalize();
      if (b.t >= 1) { b.state = GONE; b.gone = spread(12, 44); b.leaver = false; spireWant = Math.min(1.3, spireWant + 0.75 / leavers); }
    } else if (b.state === GONE) {
      b.gone -= dt; b.grown = 0;
      if (b.gone <= 0) {
        const node = hatchPlace(b.left);
        if (node < 0) b.gone = 2; else { landOn(b, node); b.state = WALK; b.wing = 0; b.pause = 0.8; }
      }
    }
  }

  function poseBuilder(b, n, dt) {
    const walking = b.state === WALK;
    if (b.state !== GONE) b.grown = Math.min(1, b.grown + dt * 0.9);
    // Curiosity. Hovering is enough to make the nearest stop and look up at the light. — Claude Opus 5.6
    const lx = light.x - b.pos.x, ly = light.y - b.pos.y, near = Math.hypot(lx, ly);
    let look = walking && near < 0.62 && !festival.on ? 1 - near * 0.8 : 0;
    if (look > 0.62 && !holding && !b.moving && b.carry < 0 && b.bored >= 0) {
      b.pause = Math.max(b.pause, 0.2); b.bored += dt;
      if (b.bored > 3) b.bored = -6;
    } else if (b.bored < 0) b.bored = Math.min(0, b.bored + dt);
    if (b.moving) look *= 0.45;
    let wave = 0;
    if (festival.on && walking) {
      const w = festival.t - 7.0 - (b.pos.x + 3.2) * 0.42;
      wave = ramp(0, 0.35, w) * (1 - ramp(1.7, 2.3, w));
      look = Math.max(look, 0.35 + wave * 0.6);
      if (!b.moving) b.aim.set(0.75 - b.pos.x, 0.2, 2.2);
    } else if (look > 0.5 && !b.moving) b.aim.set(lx, ly, light.z + 0.5 - b.pos.z);
    const quick = 1 - Math.exp(-9 * dt);
    b.look += (look - b.look) * quick; b.wave += (wave - b.wave) * quick;
    b.link += ((b.state === CHAIN && b.here ? 1 : 0) - b.link) * quick;
    b.carryNow += ((b.carry >= 0 ? 1 : 0) - b.carryNow) * quick;
    if (b.state === FLY) b.wing = Math.min(1, b.wing + dt * 2); else if (!b.leaver) b.wing = Math.max(0, b.wing - dt * 2);
    b.glad = Math.max(0, b.glad - dt);

    fwd.copy(b.aim).addScaledVector(b.up, -b.aim.dot(b.up));
    if (fwd.lengthSq() < 1e-7) fwd.copy(b.fwd);
    fwd.normalize();
    if (fwd.dot(b.fwd) < -0.9) b.fwd.addScaledVector(right.crossVectors(b.up, b.fwd), 0.3);
    b.fwd.lerp(fwd, 1 - Math.exp(-12 * dt)); b.fwd.addScaledVector(b.up, -b.fwd.dot(b.up));
    if (b.fwd.lengthSq() < 1e-6) b.fwd.set(b.up.y, -b.up.x, 0.01).addScaledVector(b.up, -0.01 * b.up.z);
    b.fwd.normalize();
    right.crossVectors(b.up, b.fwd).normalize();
    const size = b.size * Math.max(0.0001, ease01(b.grown)) * (b.state === FLY ? 1 + 1.1 * ease01(b.t * 1.4) : 1);
    lift.copy(b.pos).addScaledVector(b.up, Math.abs(Math.sin(b.glad * 12.6)) * 0.022 * Math.min(1, b.glad * 4));
    mBody.makeBasis(right, b.up, b.fwd);
    qBody.setFromRotationMatrix(mBody);
    mBody.compose(lift, qBody, v1.set(size, size, size));
    mBody.toArray(crewMesh.instanceMatrix.array, n * 16);
    let shade = 0;
    if (walking && standable(b.node)) {
      const o = (occ[b.node >> 2] - 1) * 4;
      shade = (b.node & 3) === TOP ? aTraits.array[o] : (aShade.array[o] + aShade.array[o + 1] + aShade.array[o + 2] + aShade.array[o + 3]) * 0.25;
    }
    b.shade += (shade - b.shade) * (1 - Math.exp(-10 * dt));
    aPose.setXYZW(n, b.gait, b.carryNow, b.wave, b.look);
    aMood.setXYZW(n, b.wing, b.link, b.shade, b.tint);

    const air = b.state === FLY || b.state === GONE || b.state === CHAIN || b.state === CROSS ? 0 : b.state === HOP ? 1 - Math.sin(Math.PI * Math.min(1, b.t)) : 1;
    aFade.array[n] = air * 0.62 * b.grown;
    v2.copy(b.pos).addScaledVector(b.up, 0.006);
    mFoot.compose(v2, qBody, v1.set(size * 0.95, 1, size * 1.25));
    mFoot.toArray(footMesh.instanceMatrix.array, n * 16);

    if (b.carry >= 0) {
      const c = b.carry, o = c * 3, pull = 1 - Math.exp(-17 * dt);
      seat.copy(lift).addScaledVector(b.up, size * 0.90 + 0.006 * Math.sin(b.gait * 2)).addScaledVector(b.fwd, size * 0.08);
      v1.fromArray(bP, o).lerp(seat, pull).toArray(bP, o);
      q1.fromArray(bQ, c * 4).slerp(qBody, pull).toArray(bQ, c * 4);
      for (let k = 0; k < 3; k++) bS[o + k] += (0.86 - bS[o + k]) * pull;
      writeBrick(c);
    }
  }

  function tendChain(dt) {
    if (!chain.on) return;
    chain.age += dt;
    chain.tight += ((chain.joined ? 1 : 0) - chain.tight) * (1 - Math.exp(-2.2 * dt));
    if (!chain.joined) {
      chain.lonely = holding ? 0 : chain.lonely + dt;
      if (chain.nl + chain.nr >= chain.m && chain.arrived >= chain.m) { chain.joined = true; chain.tick = 0; }
    }
    chain.tick -= dt;
    if (chain.tick > 0) return;
    chain.tick = 0.2; sitesDirty = true;
    const giveUp = !chain.joined && (chain.lonely > 7 || chain.age > 45);
    let members = 0, let_go = 0, pending = false;
    for (let n = 0; n < wantCount && !pending; n++) pending = desire[wants[n]] >= BRIDGE;
    for (const b of crew) if (b.state === CHAIN) {
      members++;
      const deck = chainDeck(b.s), paved = occ[deck] > 0 || occ[deck - SJ] > 0;
      const idle = chain.joined && ((!pending && chain.age > 6) || chain.age > 50);
      if (giveUp || (chain.joined && let_go < (idle ? 1 : 3) && (paved || idle))) { hopHome(b); let_go++; }
    }
    if (giveUp || (chain.joined && !members)) { chain.on = chain.joined = false; linkL = linkR = -1; }
    else if (chain.joined) {
      linkL = nearestFoot(chain.a); linkR = nearestFoot(chain.b);
      if (linkL === linkR) linkL = linkR = -1;
    }
  }

  function moveChips(dt) {
    for (let c = 0; c < CHIPS; c++) {
      const o = c * 3;
      chipLife[c] = Math.max(0, chipLife[c] - dt);
      if (chipLife[c] > 0) {
        chipV[o + 1] -= 4.6 * dt;
        for (let n = 0; n < 3; n++) chipP[o + n] += chipV[o + n] * dt;
        if (chipP[o + 1] < GROUND + 0.012) { chipP[o + 1] = GROUND + 0.012; chipV[o + 1] *= -0.3; chipV[o] *= 0.6; chipV[o + 2] *= 0.6; }
      }
      const s = Math.max(0.0001, Math.min(1, chipLife[c] * 3)) * (0.7 + (c % 7) * 0.12);
      q1.setFromAxisAngle(v3.set(0.6, 0.64, 0.48), chipLife[c] * 9 + c);
      m1.compose(v1.fromArray(chipP, o), q1, v2.set(s, s, s)).toArray(chips.instanceMatrix.array, c * 16);
    }
    chips.instanceMatrix.needsUpdate = true;
  }

  // Drag between two walls to string a cable. The car brings work to each stop. These are
  // orders for the crew, so the city still has to pay for every new brick. — GPT-6.3 Astra
  function makeCableway() {
    const span = new T.Group();
    span.name = 'Builders cableway';
    span.visible = false;
    scene.add(span);
    const samples = 26;
    const path = new T.BufferAttribute(new Float32Array((samples + 3) * 3), 3);
    const line = new T.Line(new T.BufferGeometry().setAttribute('position', path),
      new T.LineBasicMaterial({ color: 0x303858 }));
    line.frustumCulled = false;
    const ink = 0x272544, amber = 0xf59f34, blue = 0x213f9d, ivory = 0xffedc0;
    const parts = [
      [0, 0, 0, 0.105, 0.042, 0.07, ink],
      [0, -0.067, 0, 0.029, 0.10, 0.045, ink],
      [0, -0.127, 0, 0.32, 0.037, 0.18, amber],
      [0, -0.213, 0, 0.265, 0.144, 0.145, ink],
      [0, -0.289, 0, 0.28, 0.086, 0.161, blue],
      [0, -0.34, 0, 0.24, 0.018, 0.14, amber],
      ...[-1, 0, 1].map(i => [i * 0.081, -0.194, 0.075, 0.066, 0.078, 0.01, ivory]),
      ...[-1, 1].map(i => [i * 0.11, -0.282, 0.085, 0.019, 0.026, 0.013, amber]),
    ];
    const car = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), parts.length);
    car.name = 'Cable car';
    const tint = new T.Color();
    parts.forEach(([x, y, z, w, h, d, colour], i) => {
      car.setMatrixAt(i, m1.makeScale(w, h, d).setPosition(x, y, z));
      car.setColorAt(i, tint.setHex(colour));
    });
    const wheels = new T.InstancedMesh(new T.TorusGeometry(0.073, 0.019, 5, 18), car.material, 2);
    wheels.frustumCulled = false;
    for (let i = 0; i < 2; i++) wheels.setColorAt(i, tint.setHex(blue));
    span.add(line, wheels, car);
    const a = new T.Vector3(), b = new T.Vector3(), p = new T.Vector3();
    const stops = [-1, -1], deliveries = [0, 0];
    let anchor = -1, reversing = false, at = 0, way = 1, dwell = 0, sway = 0;
    const fixed = index => index >= 0 && bState[index] === PLACED;
    function deliver(index) {
      const brick = stops[index], c = bCell[brick];
      glazeNeed[brick] = 1;
      if (deliveries[index] < 4) {
        deliveries[index]++;
        askTurret(colOf(c), rowOf(c), layOf(c), deliveries[index], 16);
        ownFinish = now + 9;
      }
      p.fromArray(bP, brick * 3);
      for (const worker of crew) if (worker.pos.distanceToSquared(p) < 0.25) worker.glad = 0.55;
    }
    const cableAt = (t, ceiling, sag) => {
      p.lerpVectors(a, b, t);
      p.y = Math.min(ceiling, p.y + 0.46) - 4 * sag * t * (1 - t);
      p.z = Math.max(a.z, b.z, 0.96) + 0.18;
      return p;
    };
    function advance(frame, target, dt) {
      if (frame.pressed) {
        anchor = target;
        p.copy(car.position);
        p.y -= 0.2;
        p.sub(frame.camera.position);
        reversing = span.visible && car.visible && p.cross(ray).lengthSq() < 0.038;
      }
      const turnBack = frame.released && reversing && pressClock < 0.24;
      const plan = fixed(anchor) && (holding || (frame.released && pressClock >= 0.24));
      const longEnough = plan && Math.abs(bP[anchor * 3] - beamAt.x) > 0.78;
      const landing = longEnough && fixed(target) && Math.abs(bP[anchor * 3] - bP[target * 3]) > 0.78;
      if (frame.released) {
        if (landing) {
          stops[0] = anchor; stops[1] = target;
          deliveries.fill(0);
          at = 0; way = 1; dwell = 0; sway = 0;
        } else if (turnBack) {
          if (at > 0 && at < 1) way *= -1;
          dwell = 0; sway = way * 0.22;
        }
        anchor = -1;
        reversing = false;
      }
      if (!fixed(stops[0]) || !fixed(stops[1])) stops.fill(-1);
      const preview = holding && longEnough;
      span.visible = preview || stops[0] >= 0;
      if (!span.visible) return turnBack;
      car.visible = !preview;
      if (preview) {
        a.fromArray(bP, anchor * 3);
        if (landing) b.fromArray(bP, target * 3);
        else b.copy(beamAt);
      } else {
        a.fromArray(bP, stops[0] * 3); b.fromArray(bP, stops[1] * 3);
        bCare[stops[0]] = bCare[stops[1]] = now;
      }
      const distance = a.distanceTo(b), sag = Math.min(0.31, distance * 0.065);
      const ceiling = frame.half * 0.82 - 0.1;
      line.material.color.setHex(preview ? (landing ? amber : blue) : ink);
      a.toArray(path.array, 0);
      for (let i = 0; i <= samples; i++) cableAt(i / samples, ceiling, sag).toArray(path.array, (i + 1) * 3);
      b.toArray(path.array, (samples + 2) * 3);
      path.needsUpdate = true;
      for (let i = 0; i < 2; i++) {
        const docking = !preview && i === at;
        const size = docking ? 1.48 : 1;
        wheels.setMatrixAt(i, m1.makeScale(size, size, size).setPosition(cableAt(i, ceiling, sag)));
        wheels.setColorAt(i, tint.setHex(docking || (preview && landing) ? amber : blue));
      }
      wheels.instanceMatrix.needsUpdate = wheels.instanceColor.needsUpdate = true;
      if (preview) return false;
      dwell = Math.max(0, dwell - dt);
      if (!dwell) {
        at = clamp(at + way * dt * 1.32 / Math.max(1, distance), 0, 1);
        if (way > 0 ? at === 1 : at === 0) {
          deliver(at);
          dwell = 0.68; way *= -1; sway = -way * 0.29;
        }
      }
      car.position.copy(cableAt(at, ceiling, sag));
      sway *= Math.exp(-dt * 3.6);
      car.rotation.z = sway * Math.cos(dwell * 13) + 0.055 * way * Math.sin(at * Math.PI * 2);
      return turnBack;
    }
    return advance;
  }
  const cableway = zonePlay ? makeCableway() : null;

  let pressClock = 9, wasHolding = false, flash = 0, replyAge = 9, leadClock = 0, siteClock = 0, sourceClock = 0.1, glazeClock = 0.2;
  let salvageClock = 0, joinClock = 3, bridged = false, apart = 99, joinedFor = 0, shadeAt = 0, groundAt = 0, carriers = 96;
  refreshSites(); refreshSources();

  function update(frame) {
    const dt = Math.min(0.05, Math.max(0, frame.dt));
    now += dt; uTime.value = now;
    rib.position.x = -frame.half * frame.aspect * 0.6875 + 0.16;
    rib.scale.setScalar(Math.max(1, frame.half * 0.42));

    // Find the brick under the pointer. A slim cylinder test is generous enough for a shaky hand. — Claude Opus 5.6
    const eye = frame.camera.position;
    ray.subVectors(frame.aim, eye).normalize();
    let hit = -1, hitT = 1e9, close = -1, closeD = 0.20;
    for (let b = 0; b < TOTAL; b++) {
      if (bState[b] !== PLACED) continue;
      const o = b * 3, x = bP[o] - eye.x, y = bP[o + 1] - eye.y, z = bP[o + 2] - eye.z, t = x * ray.x + y * ray.y + z * ray.z;
      const d = x * x + y * y + z * z - t * t;
      if (d < 0.0050 && t < hitT) { hitT = t; hit = b; }
      if (d < closeD) { closeD = d; close = b; }
    }
    if (hit >= 0) beamAt.fromArray(bP, hit * 3).addScaledVector(ray, -0.075);
    else beamAt.copy(eye).addScaledVector(ray, (0.28 - eye.z) / Math.min(-0.2, ray.z));
    if (hit < 0 && beamAt.y < GROUND) beamAt.copy(eye).addScaledVector(ray, (GROUND - eye.y) / Math.min(-0.02, ray.y));
    light.lerp(beamAt, 1 - Math.exp(-(frame.pressed ? 200 : 20) * dt));

    if (frame.pressed) { pressClock = 0; flash = 1; pressAt.copy(beamAt); burst(beamAt, 3, 0.45); }
    else if (frame.down) pressClock += dt;
    holding = !!frame.down && pressClock >= 0.17;
    const target = hit >= 0 ? hit : close;
    const calledCar = cableway?.(frame, target, dt);
    if (frame.released && pressClock < 0.24 && !calledCar) {
      const taken = target >= 0 ? knock(target) : 0;
      if (target >= 0) v4.fromArray(bP, target * 3); else v4.copy(beamAt);
      burst(v4, taken ? 16 : 7, taken ? 1.35 : 0.8);
      replyAge = 0; reply.position.copy(v4); reply.position.z += 0.12;
      pressAt.copy(v4);
      if (taken) for (const b of crew) if (b.state === WALK && b.pos.distanceToSquared(pressAt) < 0.09) hopHome(b);
    }
    if (holding) {
      quiet = 0; leadClock -= dt;
      if (leadClock <= 0) { followLight(hit, 0.12); leadClock = 0.12; }
      for (let b = 0; b < TOTAL; b++) if (bState[b] === PLACED) {
        const dx = bP[b * 3] - light.x, dy = bP[b * 3 + 1] - light.y;
        if (dx * dx + dy * dy < 0.36) bCare[b] = now;
      }
    } else {
      quiet += dt; leadClock = 0;
      if (wasHolding) { finishEdges(); lead.i = -1; lead.dwell = lead.stage = 0; ownFinish = now + 9; ownWork = 12; }
    }
    wasHolding = holding;

    // Their own rhythm once the visitor has been quiet for a while. — Claude Opus 5.6
    ownWork -= dt;
    if (ownWork <= 0 && quiet > 4 && !festival.on && wantCount < 10) { thinkOfWork(); ownWork = spread(6, 11); }
    if (now > ownFinish && !holding) { finishEdges(); ownFinish = 1e9; }

    if (supportDirty) dropUnsupported();
    tendChain(dt);
    siteClock -= dt; sourceClock -= dt; glazeClock -= dt; salvageClock -= dt; joinClock -= dt;
    if (siteClock <= 0 && (sitesDirty || wantCount)) { refreshSites(); siteClock = 0.17; }
    else if (sourceClock <= 0) { refreshSources(); sourceClock = 0.30; }
    else if (glazeClock <= 0) {
      if (festival.on) refreshRidges(); else refreshGlaze();
      glazeClock = 0.36;
    } else if (salvageClock <= 0 && siteCount && !festival.on && carriers + salvageCount < wantCount + 58) { chooseSalvage(); salvageClock = 0.055; }

    if (joinClock <= 0) {
      joinClock = 0.4;
      if (!festival.on) {
        if (towersJoined()) {
          joinedFor += 0.4; apart = 0;
          if (!bridged && joinedFor > 1.5) { bridged = true; beginFestival(); refreshRidges(); }
        } else { joinedFor = 0; apart += 0.4; if (apart > 25) bridged = false; }
      }
    }
    if (festival.on) {
      const before = festival.t;
      festival.t += dt;
      if (before < 12.2 && festival.t >= 12.2) sendThird();
      if (festival.t > 18) {
        festival.on = false; careDist.fill(FAR); glazeClock = 0;
        for (let n = 0; n < wantCount; n++) desireUntil[wants[n]] = now + 20;
        sitesDirty = true; ownFinish = now + 12;
      }
    }
    if (Math.abs(spireWant - spireNow) > 0.0005) { spireNow += clamp(spireWant - spireNow, -0.03 * dt, 0.03 * dt); placeSpire(NEW_SPIRE, spireNow); }

    carriers = 0;
    for (let n = 0; n < CREW; n++) { const b = crew[n]; moveBuilder(b, dt); poseBuilder(b, n, dt); if (b.carry >= 0) carriers++; }
    crewMesh.instanceMatrix.needsUpdate = footMesh.instanceMatrix.needsUpdate = true;
    aPose.needsUpdate = aMood.needsUpdate = aFade.needsUpdate = true;

    const settle = 1 - Math.exp(-13 * dt);
    for (let b = 0; b < TOTAL; b++) {
      if (bState[b] === FALLING) tumble(b, dt);
      else if (bAwake[b] && bState[b] === PLACED) {
        const o = b * 3, q = b * 4;
        let far = 0;
        for (let n = 0; n < 3; n++) {
          const dp = seatP[o + n] - bP[o + n], ds = seatS[o + n] - bS[o + n];
          bP[o + n] += dp * settle; bS[o + n] += ds * settle; far += Math.abs(dp) + Math.abs(ds);
        }
        q1.fromArray(bQ, q); q2.fromArray(seatQ, q);
        far += q1.angleTo(q2);
        q1.slerp(q2, settle).toArray(bQ, q);
        if (far < 0.003) bAwake[b] = 0;
        writeBrick(b);
      }
      if (bGlaze[b] !== bGlazeTo[b]) {
        bGlaze[b] += clamp(bGlazeTo[b] - bGlaze[b], -1.5 * dt, 1.1 * dt);
        aTraits.array[b * 4 + 2] = bGlaze[b];
      }
    }
    for (let n = 0; n < 120; n++) { shadeBrick(shadeAt, 0.6); shadeAt = (shadeAt + 1) % TOTAL; }
    for (let n = 0; n < 36; n++) { shadeGround(groundAt, 0.6); groundAt = (groundAt + 1) % groundWork.length; }
    bricks.instanceMatrix.needsUpdate = aShade.needsUpdate = aTraits.needsUpdate = aGround.needsUpdate = true;
    moveChips(dt);

    flash = Math.max(0, flash - dt * 2.6); replyAge += dt;
    const glowNow = Math.max(0, 1 - replyAge * 2.4);
    reply.material.opacity = 0.75 * glowNow * glowNow;
    reply.scale.setScalar(replySize * (0.5 + 1.1 * ease01(replyAge * 2.4)));
    const strength = holding ? 0.95 : 0.17 + 0.4 * flash;
    uHand.value.set(light.x, light.y, light.z, uHand.value.w + (strength - uHand.value.w) * (1 - Math.exp(-11 * dt)));
    // The plain dims a little while the light is held, as eyes do, so a lamp still reads as a lamp at noon.
    // — Claude Opus 5.6
    uDim.value += ((holding ? 0.80 : 1) - uDim.value) * (1 - Math.exp(-5 * dt));
    uPulse.value = Math.pow(0.5 + 0.5 * Math.sin(now * 1.55), 3);
    return hit >= 0 || holding ? beamAt : undefined;
  }

  return { update };
}
