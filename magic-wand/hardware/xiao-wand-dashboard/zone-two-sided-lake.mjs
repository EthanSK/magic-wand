import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Two-Sided Lake: throw things through the water and they become something else.
//
// Ethan asked for a really intricate world where the wand controls different parts and everything
// is very interactive. The whole zone therefore runs on one rule: above the waterline a thing has
// its day shape, below it has its night shape, and both skies pull towards the water. Kites, trees,
// clouds, salt and even the sun obey it. No effect here is a special case.
//
// The camera sits level with the lake, so a flat surface would be a single invisible line. The two
// shores instead open away from the waterline like a very shallow book. A ring drawn on both shores
// then reads as one complete ellipse lying on the water. — Claude Opus 5.6

const TAU = Math.PI * 2;
const SLOPE = 0.07;        // how gently each shore rises away from the waterline
const CREASE = 0.35;       // the shores meet this far behind the things, so nothing is ever buried
const NODES = 128;         // waterline samples; the GLSL and the physics read the same ones
const HALF_LINE = 6.4;
const NODE_STEP = (HALF_LINE * 2) / (NODES - 1);
const RINGS = 24;
const PACE = 1.4;          // one wave speed for the drawn rings and the moving waterline
const GROVE = 12;
const PULL = 2.9;          // gravity towards the water, on both sides
const TURN_SECONDS = 4.2;
const SUN_FAR = 5.6;       // depth factor that keeps the resting sun behind every hill
const SUN_SIZE = 0.36;

const FLOAT = 0, FLY = 1, REST = 2, HELD = 3, ROOTED = 4;
const KITE = 0, BOAT = 1, STONE = 2, PARASOL = 3, FLOWER = 4, POD = 5, SEED = 6;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeTo = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrapAngle = a => a - TAU * Math.round(a / TAU);
const ink = hex => new T.Color(hex);
const blend = (a, b, t) => a.clone().lerp(b, clamp(t));
const lin = hex => { const c = ink(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

const latticeHash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function hillNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(latticeHash(ix, iy), latticeHash(ix + 1, iy), fx),
    lerp(latticeHash(ix, iy + 1), latticeHash(ix + 1, iy + 1), fx), fy);
}

// Height of either shore at a distance behind the waterline. The far ranges share a silhouette so
// the narrow strip passes for a true reflection; only the detail differs. — Claude Opus 5.6
function shoreHeight(x, d, side) {
  const range = smooth(15, 31, d);
  if (range <= 0) return SLOPE * d;
  const mass = hillNoise(x * 0.12 + 5.3, d * 0.06 + 2.1);
  const detail = side > 0 ? 0.82 + 0.3 * hillNoise(x * 0.33 + 9, d * 0.1) : 0.5 + hillNoise(x * 0.72 + 9, d * 0.22);
  return SLOPE * d + range * mass * mass * 3 * detail;
}

// ---------------------------------------------------------------- shared shader code

const LAKE_GLSL = `
uniform float uTime;
uniform vec4 uWave[32];
uniform vec3 uWindow;
uniform vec4 uSun;
uniform vec3 uHours;
varying vec3 vOwn;
varying vec3 vWorld;
varying vec3 vNormalOwn;
varying vec3 vEye;
varying float vCopy;

float lakeNode(int i) { return uWave[i >> 2][i & 3]; }

float lakeLine(float x) {
  float f = clamp((x + 6.4) * 9.921875, 1.0, 126.0);
  float n = floor(f + 0.5);
  float d = f - n;
  int i = int(clamp(n, 1.0, 126.0));
  return lakeNode(i - 1) * 0.5 * (0.5 - d) * (0.5 - d)
    + lakeNode(i) * (0.75 - d * d)
    + lakeNode(i + 1) * 0.5 * (0.5 + d) * (0.5 + d);
}

vec2 lakeHand(vec3 w) {
  return cameraPosition.xy + (w.xy - cameraPosition.xy) * (cameraPosition.z / max(cameraPosition.z - w.z, 0.05));
}

float lakeWobble(float a) {
  return 1.0 + 0.016 * sin(3.0 * a + uTime * 1.7) + 0.011 * sin(5.0 * a - uTime * 2.3);
}

float lakeWindow(vec2 q) {
  if (uWindow.z < 0.004) return 1.0;
  vec2 d = q - uWindow.xy;
  return length(d) - uWindow.z * lakeWobble(atan(d.y, d.x + 0.00001));
}
`;

// Every vertex goes through one function. It keeps the lake's own coordinates, where above is always
// day, separate from what is on screen, so the world can turn over without any shape knowing.
// The mirrored copy of the world is drawn only inside the round window, slightly magnified in the
// middle and exact at the rim. — Claude Opus 5.6
const PLACE_GLSL = `
void lakePlace(vec3 p, vec3 n, float mirrorY) {
  #ifdef USE_INSTANCING
    mat3 im = mat3(instanceMatrix);
    n = im * (n / max(vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])), vec3(0.0000001)));
    p = (instanceMatrix * vec4(p, 1.0)).xyz;
  #endif
  p.y *= mirrorY;
  n.y *= mirrorY;
  mat3 turn = mat3(modelMatrix);
  vec3 w = (modelMatrix * vec4(p, 1.0)).xyz;
  vCopy = determinant(turn) < 0.0 ? -1.0 : 1.0;
  if (vCopy < 0.0 && uWindow.z > 0.004) {
    vec2 d = lakeHand(w) - uWindow.xy;
    float r = length(d) / uWindow.z;
    if (r < 1.0) w.xy += d * 0.2 * (1.0 - r * r) * ((cameraPosition.z - w.z) / cameraPosition.z);
  }
  vOwn = p;
  vWorld = w;
  vNormalOwn = n;
  vEye = transpose(turn) * (cameraPosition - w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const SURFACE_GLSL = `
const vec3 K_CREAM = ${lin('#fff0bd')};
const vec3 K_SUNLIGHT = ${lin('#ffe9a8')};
const vec3 K_SHALLOW = ${lin('#86b5a8')};
const vec3 K_AQUA = ${lin('#5fd2c8')};

float lakeHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float lakeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lakeHash(i), lakeHash(i + vec2(1.0, 0.0)), f.x),
    mix(lakeHash(i + vec2(0.0, 1.0)), lakeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float lakeFbm(vec2 p) {
  float sum = 0.0;
  float gain = 0.5;
  for (int i = 0; i < 4; i++) {
    sum += gain * lakeNoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    gain *= 0.5;
  }
  return sum;
}

vec3 lakeTone(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c, 1.0 - 0.3 * exp(-(c - 0.7) / 0.3), step(vec3(0.7), c));
}

void lakeGate() {
  if (lakeWindow(lakeHand(vWorld)) * vCopy < 0.0) discard;
}

vec3 lakeFacing() {
  vec3 n = normalize(vNormalOwn + vec3(0.0, 0.0, 0.000001));
  return dot(n, vEye) < 0.0 ? -n : n;
}

vec2 lakeScreen() { return vOwn.xy * (8.0 / max(8.0 - vOwn.z, 0.05)); }

vec3 lakeDayRamp(float h) {
  vec3 c = mix(K_CREAM, ${lin('#f8dd7e')}, smoothstep(0.05, 0.62, h));
  c = mix(c, ${lin('#f3a5a4')}, smoothstep(0.5, 1.5, h));
  c = mix(c, ${lin('#ac9fd2')}, smoothstep(1.4, 3.1, h));
  vec3 late = mix(${lin('#f0784a')}, ${lin('#6b3f7c')}, smoothstep(0.05, 1.3, h));
  c = mix(c, late, uHours.y * 0.82);
  return c * mix(vec3(0.1, 0.13, 0.26), vec3(1.0), uHours.x);
}

vec3 lakeNightRamp(float h) {
  vec3 c = mix(K_SHALLOW, ${lin('#14707a')}, smoothstep(0.0, 0.5, h));
  c = mix(c, ${lin('#08404f')}, smoothstep(0.3, 1.25, h));
  c = mix(c, ${lin('#031622')}, smoothstep(1.0, 2.7, h));
  float leak = mix(0.45, 1.0, uHours.x);
  return c * mix(leak, 1.0, smoothstep(0.2, 1.0, h)) * (1.0 + uHours.z * 0.9);
}

vec3 lakeHourTint() {
  return mix(vec3(0.12, 0.15, 0.3), vec3(1.0), uHours.x) * mix(vec3(1.0), vec3(1.08, 0.7, 0.56), uHours.y * 0.75);
}

vec3 lakeSunward() {
  return normalize(vec3(uSun.x - vOwn.x * 0.25, max(uSun.y, 0.05) + 0.35, 0.62));
}

vec3 lakeDayLight(vec3 base, vec3 n, vec3 v, float thin) {
  float d = dot(n, lakeSunward());
  float lit = clamp(d * 0.65 + 0.35, 0.0, 1.0);
  float through = thin * clamp(0.5 - d * 0.5, 0.0, 1.0);
  vec3 fill = mix(${lin('#f7e3c8')}, ${lin('#e6c3cf')}, n.y * 0.5 + 0.5);
  vec3 c = base * (fill * 0.5 + K_SUNLIGHT * (lit * 0.72 + through * 0.5));
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
  c += K_CREAM * edge * 0.16;
  return c * lakeHourTint();
}

vec3 lakeNightLight(vec3 base, vec3 n, vec3 v, float shine) {
  float roof = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 leak = ${lin('#bfe6d0')} * roof * roof * (0.3 + 0.55 * uHours.x) * exp(min(vOwn.y, 0.0) * 0.4);
  vec3 c = base * (${lin('#2f7f8c')} * 0.55 + leak);
  vec3 moonward = normalize(vec3(uSun.x - vOwn.x * 0.4, uSun.y - vOwn.y * 0.4, 0.8));
  c += base * ${lin('#cfe4ea')} * clamp(dot(n, moonward) * 0.7 + 0.3, 0.0, 1.0) * uHours.z * 0.8;
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);
  c += K_AQUA * edge * 0.24;
  return c + base * shine;
}

vec3 lakeDayAir(vec3 c) {
  float f = 1.0 - exp(-max(-vOwn.z - 1.0, 0.0) * 0.05);
  return mix(c, lakeDayRamp(0.34), f * 0.82);
}

vec3 lakeNightAir(vec3 c) {
  float f = 1.0 - exp(-max(-vOwn.z - 1.0, 0.0) * 0.05);
  return mix(c, lakeNightRamp(0.42), f * 0.8);
}

void lakeFinish(vec3 c) {
  gl_FragColor = vec4(lakeTone(c), 1.0);
  #include <colorspace_fragment>
}
`;

const SKY_VERTEX = `
void main() { lakePlace(position, normal, 1.0); }
`;

const SKY_FRAGMENT = `
uniform vec2 uTurn;

float starLayer(vec2 p, float scale, float keep) {
  vec2 g = p * scale;
  vec2 cell = floor(g);
  vec2 offset = vec2(lakeHash(cell), lakeHash(cell + 17.3)) - 0.5;
  float b = lakeHash(cell + 41.7);
  float d = length(fract(g) - 0.5 - offset * 0.7) / scale;
  float size = 0.004 + 0.009 * b * b;
  float beat = 0.72 + 0.28 * sin(uTime * (0.25 + b * 0.5) + b * 40.0);
  return step(keep, b) * (1.0 - smoothstep(size * 0.3, size, d)) * beat;
}

vec3 daySky(vec2 p) {
  vec3 c = lakeDayRamp(p.y);
  float veil = lakeFbm(vec2(p.x * 0.62 + uTime * 0.006, p.y * 2.5 - p.x * 0.24));
  float combed = lakeNoise(vec2(p.x * 1.4 - uTime * 0.01, p.y * 13.0 - p.x * 1.5));
  float bands = smoothstep(0.42, 0.74, veil + combed * 0.12) * smoothstep(0.3, 1.0, p.y);
  c = mix(c, mix(${lin('#fff3dc')}, ${lin('#ffc2ae')}, smoothstep(0.6, 1.9, p.y)) * lakeHourTint(), bands * 0.55);
  vec2 s = p - uSun.xy;
  float d = length(s);
  vec2 dir = s / max(d, 0.001);
  float rays = lakeNoise(dir * 3.4 + uTime * 0.03) * lakeNoise(dir * 7.0 - uTime * 0.02);
  float halo = 0.42 * exp(-d * 2.7) + 0.2 * exp(-d * 0.95) + rays * 0.42 * exp(-d * 1.35);
  c += mix(K_SUNLIGHT, ${lin('#ff9a5c')}, uHours.y * 0.6) * halo * uHours.x * (1.0 + uSun.z * 0.5);
  return c;
}

vec3 nightSky(vec2 p) {
  vec3 c = lakeNightRamp(p.y);
  float bed = (p.y - 1.28 - 0.26 * sin(p.x * 0.8 + 0.6)) * 2.1;
  float river = exp(-bed * bed);
  float silt = lakeFbm(vec2(p.x * 1.1 + p.y * 0.5, p.y * 1.6 - p.x * 0.35) + 3.0);
  float lanes = lakeNoise(vec2(p.x * 2.6 - p.y, p.y * 4.2) + 11.0);
  c += mix(${lin('#2aa79c')}, ${lin('#8f7fd0')}, silt) * river * silt * silt * (0.35 + 0.65 * lanes) * 0.62;
  float lean = p.x + p.y * 0.36;
  float shafts = lakeNoise(vec2(lean * 2.3, uTime * 0.045)) * lakeNoise(vec2(lean * 6.1, 4.0 - uTime * 0.05));
  c += K_SHALLOW * shafts * exp(-p.y * 1.15) * 0.75 * uHours.x;
  float clear = smoothstep(0.35, 1.1, p.y);
  float dust = starLayer(p, 9.0, 0.62) + starLayer(p + 5.7, 17.0, 0.66 - river * 0.3) * 0.7;
  c += mix(${lin('#dffcf0')}, ${lin('#ffd9e2')}, lakeHash(floor(p * 9.0))) * dust * clear * 0.95;
  float d = length(vec2(p.x, -p.y) - uSun.xy);
  c += ${lin('#c8e8ea')} * (0.5 * exp(-d * 2.6) + 0.16 * exp(-d * 0.9)) * uHours.z;
  return c;
}

void main() {
  vec2 q = lakeHand(vWorld);
  float inside = lakeWindow(q) < 0.0 ? -1.0 : 1.0;
  if (inside < 0.0) {
    vec2 d = q - uWindow.xy;
    float r = length(d) / uWindow.z;
    q = uWindow.xy + d * (0.835 + 0.165 * r * r);
  }
  vec2 p = vec2(q.x * uTurn.x + q.y * uTurn.y, -q.x * uTurn.y + q.y * uTurn.x);
  p.y *= inside;
  lakeFinish(p.y >= 0.0 ? daySky(p) : nightSky(vec2(p.x, -p.y)));
}
`;

const SHORE_VERTEX = `
attribute float aSide;
varying float vSide;
void main() {
  vec3 p = position;
  p.y += lakeLine(p.x) * exp(-max(-p.z - 0.35, 0.0) * 1.3);
  vSide = aSide;
  lakePlace(p, normal, 1.0);
}
`;

// Rings are computed from recent touches rather than drawn as sprites. The slope of each ring picks
// a different height of sky to reflect, which is what makes the ripples look wet. — Claude Opus 5.6
const SHORE_FRAGMENT = `
uniform vec4 uTouch[${RINGS}];
uniform vec4 uGrove[${GROVE}];
varying float vSide;

vec3 lakeRipples(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 t = uTouch[i];
    if (t.w < 0.002) continue;
    vec2 d = p - t.xy;
    float r = length(d) + 0.0001;
    float u = r - t.z * ${PACE.toFixed(2)};
    float env = t.w * exp(-u * u * (u > 0.0 ? 16.0 : 2.4)) * exp(-t.z * 0.42) / (1.0 + r * 0.3);
    sum.xy += d / r * cos(u * 11.5) * env;
    sum.z += max(0.0, cos(u * 11.5)) * env;
  }
  return sum;
}

float lakeHex(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 0.8660254)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  vec2 a = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
  return 0.5 - max(dot(a, s * 0.5), a.x);
}

void main() {
  vec2 p = vec2(vOwn.x, max(-vOwn.z - 0.35, 0.0));
  vec2 scr = lakeScreen();
  float up = abs(scr.y);
  vec3 ring = lakeRipples(p);
  vec2 drift = vec2(lakeNoise(p * vec2(1.1, 0.8) + uTime * vec2(0.1, 0.05)),
    lakeNoise(p * vec2(0.9, 0.7) - uTime * vec2(0.05, 0.1) + 9.0)) - 0.5;
  vec2 g = ring.xy + drift * 0.24;
  float grain = lakeFbm(p * vec2(0.55, 0.4));
  float wet = 1.0 - smoothstep(1.0, 9.0, p.y + (grain - 0.5) * 7.0);
  vec2 hp = p * 0.42 + (vec2(lakeNoise(p * 1.3), lakeNoise(p * 1.3 + 31.0)) - 0.5) * 0.16;
  float e = lakeHex(hp);
  float fe = fwidth(e);
  float ridge = (1.0 - smoothstep(0.012, 0.045 + fe * 1.4, e)) * clamp(0.1 / (fe + 0.0001), 0.0, 1.0);
  float inner = (1.0 - smoothstep(0.05, 0.16 + fe * 2.0, e)) * clamp(0.16 / (fe + 0.0001), 0.0, 1.0);
  float far = smoothstep(15.0, 30.0, p.y);
  vec3 n = normalize(vNormalOwn);
  vec3 c;

  if (vSide > 0.0) {
    vec3 water = lakeDayRamp(max(0.3 + up * 1.2 + g.y * 1.7 + g.x * 0.5, 0.0));
    float dx = scr.x - uSun.x + g.x * 1.6;
    float glint = exp(-dx * dx * 6.0) * (0.22 + 1.15 * smoothstep(0.04, 0.5, abs(g.x) + abs(g.y)));
    water += K_SUNLIGHT * glint * 0.55 * uHours.x * (1.0 - uHours.y * 0.35);
    vec3 salt = mix(${lin('#e4cfda')}, ${lin('#fffaf0')}, smoothstep(0.25, 0.62, grain + 0.12));
    float relief = clamp(dot(n, normalize(vec3(uSun.x - scr.x * 0.4, 1.1, 0.5))), 0.0, 1.0);
    salt = mix(salt, mix(${lin('#a883b0')}, ${lin('#f6cdbb')}, relief), far);
    salt = mix(salt, salt * vec3(0.9, 0.78, 0.88), inner * 0.32);
    salt = mix(salt, vec3(1.0, 0.985, 0.94), ridge * 0.6);
    salt *= lakeHourTint();
    vec2 away = normalize(vec2(-uSun.x * 0.4, -1.0));
    float shade = 0.0;
    for (int i = 0; i < ${GROVE}; i++) {
      vec4 tree = uGrove[i];
      vec2 q = p - tree.xy;
      float along = dot(q, away);
      float across = abs(dot(q, vec2(-away.y, away.x)));
      float reach = tree.z * 2.3;
      float trunk = (1.0 - smoothstep(0.02, 0.09 * tree.z, across)) * (1.0 - smoothstep(reach * 0.6, reach, along));
      float crown = 1.0 - smoothstep(0.35, 1.0, length(vec2((along - reach) / (reach * 0.5), across / (tree.z * 0.52))));
      shade = max(shade, max(trunk, crown * 0.8) * step(-0.04, along));
    }
    c = mix(salt, water, wet * 0.82);
    c = mix(c, c * vec3(0.66, 0.58, 0.84), shade * (0.78 - wet * 0.32) * uHours.x);
    c += K_CREAM * (ridge * wet * 0.07 + ring.z * 0.2) * lakeHourTint();
    c = lakeDayAir(c);
  } else {
    vec3 water = lakeNightRamp(max(0.1 + up * 1.35 + g.y * 1.2 + g.x * 0.4, 0.0));
    vec3 sand = ${lin('#0f5260')} * (0.45 + grain * 0.95);
    float relief = clamp(-n.y * 0.55 + n.x * 0.35 + n.z * 0.25, 0.0, 1.0);
    sand = mix(sand, mix(${lin('#052a38')}, ${lin('#1a6d78')}, relief), far);
    sand *= 1.0 - inner * 0.3;
    sand += K_AQUA * ridge * (0.16 + 0.14 * sin(uTime * 0.4 + p.x * 0.6 + p.y * 0.3));
    c = mix(sand, water, wet * 0.75);
    for (int i = 0; i < ${GROVE}; i++) {
      vec4 reef = uGrove[i];
      vec2 q = (p - reef.xy) / max(reef.z, 0.1);
      vec3 hue = reef.w < 0.5 ? ${lin('#ff6078')} : (reef.w < 1.5 ? ${lin('#ff8a5c')} : ${lin('#6fe0d6')});
      c += hue * exp(-dot(q, q) * 1.6) * 0.17;
    }
    c += K_AQUA * ring.z * (0.5 + 0.5 * lakeNoise(p * 9.0)) * 0.85;
    float dx = scr.x - uSun.x + g.x * 1.6;
    c += ${lin('#d5eef0')} * exp(-dx * dx * 7.0) * (0.15 + smoothstep(0.04, 0.5, abs(g.x) + abs(g.y))) * uHours.z * 0.6;
    c = lakeNightAir(c);
  }
  lakeGate();
  lakeFinish(c);
}
`;

const THING_VERTEX = `
attribute vec3 aTint;
attribute vec4 aAct;
attribute vec4 aSoul;
uniform float uSide;
varying vec3 vTint;
varying vec3 vShape;
varying float vGlow;
varying float vMode;
varying float vWake;
void main() {
  vec3 p = position;
  float t = aSoul.x;
  float mode = aAct.x;
  float w = aAct.y;
  if (mode > 0.5 && mode < 1.5) {
    p.z += w * 0.085 * sin(t * 4.6 + p.y * 10.0);
  } else if (mode > 1.5 && mode < 2.5) {
    float side = p.x < 0.0 ? -1.0 : 1.0;
    float a = abs(p.x);
    float lift = w * (0.22 + 0.72 * sin(t * 4.0 - a * 4.0));
    p.x = side * a * cos(lift);
    p.z += a * sin(lift);
  } else if (mode > 2.5 && mode < 3.5) {
    float beat = sin(t * 1.9);
    p.xz *= 1.0 - w * 0.11 * beat;
    p.y += w * 0.02 * beat;
  } else if (mode > 3.5 && mode < 4.5) {
    p.x += w * 0.075 * sin(t * 2.7 + p.y * 13.0 + aAct.z * 6.2832);
    p.z += w * 0.05 * cos(t * 2.1 + p.y * 11.0 + aAct.z * 4.0);
  } else if (mode > 4.5 && mode < 5.5) {
    p.z += w * 0.06 * sin(t * 1.6 + aAct.z * 6.2832);
  } else if (mode > 5.5) {
    p.y += w * 0.15 * sin(t + p.x * 2.0);
  }
  vTint = aTint;
  vShape = position;
  vGlow = aAct.w;
  vMode = mode;
  vWake = aSoul.z;
  #ifdef FARAWAY
    lakePlace(p, normal, uSide);
  #else
    lakePlace(p, normal, 1.0);
  #endif
}
`;

// Each thing is drawn twice, once per shape, from the same matrix. Both draws cut themselves against
// the same moving waterline, one keeping above and one keeping below, so there is never a gap or an
// overlap however the water moves. — Claude Opus 5.6
const THING_FRAGMENT = `
uniform float uSide;
varying vec3 vTint;
varying vec3 vShape;
varying float vGlow;
varying float vMode;
varying float vWake;
void main() {
  lakeGate();
  float h = vOwn.y - lakeLine(vOwn.x);
  #ifndef FARAWAY
    if (h * uSide < 0.0) discard;
  #endif
  vec3 n = lakeFacing();
  vec3 v = normalize(vEye);
  vec3 base = vTint * (0.9 + 0.18 * lakeNoise(vShape.xy * vec2(88.0, 112.0) + vShape.z * 40.0));
  vec3 c;

  #if defined(KEEPSAKE)
    float beat = pow(0.5 + 0.5 * sin(uTime * 1.5708), 2.0);
    float lit = clamp(dot(n, normalize(vec3(-0.4, 0.5, 0.8))) * 0.6 + 0.4, 0.0, 1.0);
    c = base * (0.3 + 0.7 * lit) + base * vGlow * (0.45 + 0.85 * beat + vWake * 0.6);
    c += vec3(1.0, 0.86, 0.62) * pow(max(dot(reflect(-v, n), normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 26.0) * 0.5;
  #elif defined(CLOUD)
    float d = dot(n, lakeSunward());
    vec3 body = mix(${lin('#d79fb6')}, ${lin('#fff4dd')}, smoothstep(-0.55, 0.75, d + (lakeFbm(vShape.xy * 6.0) - 0.5) * 0.35));
    float rim = 1.0 - clamp(dot(n, v), 0.0, 1.0);
    c = body * (0.72 + 0.28 * clamp(d * 0.5 + 0.5, 0.0, 1.0)) * lakeHourTint();
    c = mix(c, lakeDayRamp(lakeScreen().y), 0.14 + 0.6 * rim * rim * rim);
  #elif defined(WHALE)
    c = lakeNightLight(base, n, v, 0.0);
    vec2 cell = vec2(vShape.x * 13.0, atan(vShape.y, vShape.z) * 4.6);
    float b = lakeHash(floor(cell));
    float spot = step(0.52, b) * (1.0 - smoothstep(0.05, 0.11 + 0.17 * b, length(fract(cell) - 0.5)));
    c += K_AQUA * spot * vGlow * (0.4 + 0.3 * sin(uTime * 0.5 + b * 20.0) + vWake * 1.5);
    c = lakeNightAir(c);
  #else
    if (uSide > 0.0) {
      c = lakeDayLight(base, n, v, vGlow);
      c *= 1.0 + vWake * 0.14;
    } else {
      if (vMode > 0.5 && vMode < 1.5) {
        float scales = abs(sin(vShape.y * 58.0 + vShape.x * 34.0) * sin(vShape.y * 58.0 - vShape.x * 34.0));
        base *= 0.72 + 0.55 * scales;
      } else if (vMode > 2.5 && vMode < 3.5) {
        float a = atan(vShape.z, vShape.x);
        base *= 0.78 + 0.6 * pow(abs(cos(a * 8.0)), 10.0);
      }
      c = lakeNightLight(base, n, v, vGlow * (0.62 + 0.12 * sin(uTime * 0.9 + vOwn.x * 3.0) + vWake * 0.45));
    }
    c += mix(K_AQUA, K_CREAM, step(0.0, h)) * exp(-h * h * 2600.0) * 0.3;
  #endif
  lakeFinish(c);
}
`;

const TREE_VERTEX = `
attribute vec3 aTint;
attribute vec3 aPivot;
attribute vec2 aBud;
attribute vec4 aTree;
uniform float uSide;
varying vec3 vTint;
varying float vLeaf;
varying float vLight;
varying float vRise;
void main() {
  float g = clamp((aTree.x * 1.3 - aBud.x) / 0.3, 0.0, 1.0);
  g = g * g * (3.0 - 2.0 * g);
  g *= 1.0 + 0.3 * sin(g * 3.14159);
  vec3 p = aPivot + (position - aPivot) * g;
  float h = p.y;
  p.x += h * h * (sin(uTime * 0.55 + aTree.z + h * 1.7) * 0.022 + aTree.y);
  p.z += h * h * 0.013 * sin(uTime * 0.43 + aTree.z * 1.7);
  p += normal * aBud.y * 0.007 * sin(uTime * 2.0 + aPivot.x * 37.0 + aPivot.y * 23.0);
  vTint = aTint;
  vLeaf = aBud.y;
  vLight = aTree.w;
  vRise = h;
  lakePlace(p, normal, uSide);
}
`;

const TREE_FRAGMENT = `
uniform float uSide;
varying vec3 vTint;
varying float vLeaf;
varying float vLight;
varying float vRise;
void main() {
  lakeGate();
  vec3 n = lakeFacing();
  vec3 v = normalize(vEye);
  vec3 c;
  if (uSide > 0.0) {
    float bark = lakeNoise(vec2(vOwn.x * 42.0, vOwn.y * 11.0));
    c = lakeDayLight(vTint * mix(0.72 + 0.5 * bark, 1.0, vLeaf), n, v, vLeaf * 0.95);
    c = lakeDayAir(c * (1.0 + vLight * 0.12));
  } else {
    float tide = 0.5 + 0.5 * sin(uTime * 0.6 + vOwn.x * 1.7 + vRise * 5.0);
    float pores = lakeNoise(vOwn.xy * 46.0);
    c = lakeNightLight(vTint * (0.78 + 0.45 * pores), n, v, 0.1 + vLeaf * (0.32 + 0.3 * tide) + vLight * (0.22 + vLeaf * 1.1));
    c = lakeNightAir(c);
  }
  lakeFinish(c);
}
`;

const CRYSTAL_VERTEX = `
varying float vCut;
void main() {
  vCut = fract(float(gl_InstanceID) * 0.618034);
  lakePlace(position, normal, 1.0);
}
`;

const CRYSTAL_FRAGMENT = `
varying float vCut;
void main() {
  lakeGate();
  vec3 n = lakeFacing();
  vec3 v = normalize(vEye);
  float h = vOwn.y - lakeLine(vOwn.x);
  float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.0);
  float glint = pow(max(dot(reflect(-v, n), lakeSunward()), 0.0), 22.0);
  vec3 c;
  if (h > 0.0) {
    vec3 through = lakeDayRamp(clamp(0.55 + n.x * 0.9 + n.y * 0.7, 0.0, 2.6));
    vec3 body = mix(${lin('#fff9ee')}, ${lin('#ffd3cf')}, vCut * 0.7);
    c = mix(lakeDayLight(body, n, v, 0.6), through, 0.36) + K_CREAM * (edge * 0.24 + glint * 0.8 * uHours.x);
  } else {
    vec3 body = mix(${lin('#1f8790')}, ${lin('#7f8fe0')}, vCut * 0.6);
    c = lakeNightLight(body, n, v, 0.22 + 0.2 * sin(uTime * 0.7 + vCut * 6.28) * 0.5);
    c += ${lin('#b9fff0')} * edge * 0.42;
  }
  lakeFinish(c);
}
`;

const DROP_VERTEX = `
varying float vPick;
void main() {
  vPick = fract(float(gl_InstanceID) * 0.754877);
  lakePlace(position, normal, 1.0);
}
`;

const DROP_FRAGMENT = `
varying float vPick;
void main() {
  lakeGate();
  vec3 n = lakeFacing();
  vec3 v = normalize(vEye);
  float edge = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  vec3 c;
  if (vOwn.y > 0.0) {
    c = lakeDayRamp(clamp(0.9 - n.y * 1.3, 0.0, 2.6)) * 0.86 + K_CREAM * pow(max(n.y * 0.7 + n.z * 0.5, 0.0), 14.0);
    c = mix(c, ${lin('#8fa8c0')} * lakeHourTint(), edge * edge * 0.55);
  } else {
    c = mix(K_AQUA, ${lin('#f4ffe9')}, 0.35 + 0.4 * vPick) * (0.55 + 0.7 * (1.0 - edge));
  }
  lakeFinish(c);
}
`;

const PETAL_FRAGMENT = `
varying float vPick;
void main() {
  lakeGate();
  vec3 n = lakeFacing();
  vec3 v = normalize(vEye);
  vec3 c;
  if (vOwn.y > 0.0) {
    c = lakeDayAir(lakeDayLight(mix(${lin('#ff9fb0')}, ${lin('#fff0e2')}, vPick), n, v, 0.9));
  } else {
    c = lakeNightAir(mix(K_AQUA, ${lin('#ff9dae')}, step(0.66, vPick)) * (0.75 + 0.35 * sin(uTime * 0.8 + vPick * 40.0)));
  }
  lakeFinish(c);
}
`;

const SUN_FRAGMENT = `
void main() {
  lakeGate();
  vec2 scr = lakeScreen();
  float h = scr.y - lakeLine(scr.x);
  vec3 n = normalize(vNormalOwn);
  float face = clamp(dot(n, normalize(vEye)), 0.0, 1.0);
  vec3 c;
  if (h > 0.0) {
    float grain = lakeFbm(n.xy * 5.5 + vec2(uTime * 0.03, -uTime * 0.02));
    c = mix(${lin('#f7a83e')}, ${lin('#fff6cf')}, smoothstep(0.08, 0.72, face + (grain - 0.5) * 0.4));
    c = mix(c, c * vec3(1.05, 0.66, 0.42), uHours.y * 0.75) * (1.12 + uSun.z * 0.2);
  } else {
    float maria = smoothstep(0.42, 0.62, lakeFbm(n.xy * 2.3 + 4.0));
    vec2 cell = n.xy * 5.2;
    float pick = lakeHash(floor(cell) + 3.0);
    float pit = length(fract(cell) - 0.5);
    float size = 0.14 + 0.26 * pick;
    float bowl = (1.0 - smoothstep(size * 0.7, size, pit)) * step(0.35, pick);
    float lip = (1.0 - smoothstep(0.0, 0.08, abs(pit - size))) * step(0.35, pick);
    c = mix(${lin('#e8f2e6')}, ${lin('#86aeb0')}, maria * 0.62 + bowl * 0.16);
    c += lip * 0.09;
    c *= 0.5 + 0.55 * clamp(dot(n, normalize(vec3(-0.35, 0.75, 0.6))) + 0.35, 0.0, 1.0);
    c += K_AQUA * pow(1.0 - face, 3.0) * 0.4;
  }
  c += mix(K_AQUA, K_CREAM, step(0.0, h)) * exp(-h * h * 1400.0) * 0.35;
  lakeFinish(c);
}
`;

const MENISCUS_VERTEX = `
varying float vAcross;
varying float vTilt;
void main() {
  float a = lakeLine(position.x - 0.05);
  float b = lakeLine(position.x + 0.05);
  vAcross = position.y;
  vTilt = (b - a) * 10.0;
  vec3 p = vec3(position.x, lakeLine(position.x) + position.y * (0.0065 + min(abs(vTilt) * 0.006, 0.006)), 0.32);
  lakePlace(p, normal, 1.0);
}
`;

const MENISCUS_FRAGMENT = `
varying float vAcross;
varying float vTilt;
void main() {
  lakeGate();
  vec3 upper = mix(K_CREAM, vec3(1.0, 0.98, 0.93), 0.5) * lakeHourTint();
  vec3 lower = ${lin('#2b8f92')};
  vec3 c = mix(lower, upper, smoothstep(-0.35, 0.3, vAcross));
  float dx = vOwn.x - uSun.x;
  c += K_SUNLIGHT * (exp(-dx * dx * 3.0) * 0.35 + clamp(abs(vTilt) * 0.5, 0.0, 0.35)) * uHours.x;
  lakeFinish(c);
}
`;

const RIM_VERTEX = `
varying vec3 vRim;
void main() {
  float a = atan(position.y, position.x);
  float tube = length(position.xy) - 1.0;
  float thick = min(1.0, uWindow.z * 2.2);
  float r = max(uWindow.z * lakeWobble(a) + tube * thick, 0.0);
  vec3 w = vec3(uWindow.xy + vec2(cos(a), sin(a)) * r, position.z * thick);
  vRim = normal;
  vOwn = w;
  vWorld = w;
  vNormalOwn = normal;
  vEye = cameraPosition - w;
  vCopy = 1.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const RIM_FRAGMENT = `
varying vec3 vRim;
void main() {
  if (uWindow.z < 0.004) discard;
  vec3 n = normalize(vRim);
  vec3 v = normalize(vEye);
  float face = clamp(dot(n, v), 0.0, 1.0);
  vec3 r = reflect(-v, n);
  vec3 c = mix(${lin('#0d5b66')}, ${lin('#fbe3b4')}, smoothstep(-0.6, 0.7, r.y + 0.15 * sin(uTime + vOwn.x * 9.0)));
  c = mix(c, ${lin('#cfeee6')}, pow(face, 4.0) * 0.45);
  c += vec3(1.0, 0.97, 0.88) * pow(max(dot(r, normalize(vec3(-0.45, 0.7, 0.55))), 0.0), 18.0);
  c += K_AQUA * pow(max(dot(r, normalize(vec3(0.5, -0.7, 0.5))), 0.0), 14.0) * 0.5;
  gl_FragColor = vec4(lakeTone(c), 0.62 + 0.36 * (1.0 - face));
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------- hand-made shapes

// Smooth parametric sheets with real normals, so nothing that should be soft shows facets. Folded
// paper and salt are the only flat-faced things here, because they are flat in life. Motion is
// written into the surface as [kind, weight, phase, glow]. — Claude Opus 5.6
const STILL = [0, 0, 0, 0];

function sculptor() {
  const position = [], normal = [], tint = [], act = [], index = [];
  const du = new T.Vector3(), dv = new T.Vector3(), n = new T.Vector3();
  const pick = (value, u, v) => (typeof value === 'function' ? value(u, v) : value);
  const kit = {
    sheet(nu, nv, point, colour, motion = STILL) {
      const first = position.length / 3, e = 0.002;
      for (let j = 0; j <= nv; j += 1) {
        for (let i = 0; i <= nu; i += 1) {
          const u = i / nu, v = j / nv;
          const a = clamp(u, 0.004, 0.996), b = clamp(v, 0.004, 0.996);
          const p = point(u, v), a0 = point(a - e, b), a1 = point(a + e, b), b0 = point(a, b - e), b1 = point(a, b + e);
          du.set(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]);
          dv.set(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]);
          n.crossVectors(du, dv);
          if (n.lengthSq() < 1e-24) n.set(0, 0, 1);
          n.normalize();
          const c = pick(colour, u, v), m = pick(motion, u, v);
          position.push(p[0], p[1], p[2]);
          normal.push(n.x, n.y, n.z);
          tint.push(c.r, c.g, c.b);
          act.push(m[0], m[1], m[2], m[3]);
          if (i < nu && j < nv) {
            const k = first + j * (nu + 1) + i;
            index.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1);
          }
        }
      }
      return kit;
    },
    ball(centre, radius, nu, nv, colour, motion) {
      const [rx, ry, rz] = Array.isArray(radius) ? radius : [radius, radius, radius];
      return kit.sheet(nu, nv, (u, v) => {
        const a = u * TAU, b = v * Math.PI, s = Math.sin(b);
        return [centre[0] + Math.cos(a) * s * rx, centre[1] - Math.cos(b) * ry, centre[2] + Math.sin(a) * s * rz];
      }, colour, motion);
    },
    rod(curve, radius, sides, steps, colour, motion) {
      return kit.sheet(sides, steps, (u, v) => {
        const c = curve(v), f = curve(v + 0.01), b = curve(v - 0.01);
        let tx = f[0] - b[0], ty = f[1] - b[1], tz = f[2] - b[2];
        const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        let sx = ty, sy = -tx; const sl = Math.hypot(sx, sy);
        if (sl < 1e-4) { sx = 1; sy = 0; } else { sx /= sl; sy /= sl; }
        const ux = -sy * tz, uy = sx * tz, uz = sy * tx - sx * ty;
        const r = typeof radius === 'function' ? radius(v) : radius;
        const ca = Math.cos(u * TAU) * r, sa = Math.sin(u * TAU) * r;
        return [c[0] + sx * ca + ux * sa, c[1] + sy * ca + uy * sa, c[2] + uz * sa];
      }, colour, motion);
    },
    facet(a, b, c, colour, motion = STILL) {
      const first = position.length / 3;
      du.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      dv.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      n.crossVectors(du, dv).normalize();
      for (const p of [a, b, c]) {
        position.push(p[0], p[1], p[2]); normal.push(n.x, n.y, n.z);
        tint.push(colour.r, colour.g, colour.b); act.push(motion[0], motion[1], motion[2], motion[3]);
      }
      index.push(first, first + 1, first + 2);
      return kit;
    },
    build() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
      g.setAttribute('aTint', new T.Float32BufferAttribute(tint, 3));
      g.setAttribute('aAct', new T.Float32BufferAttribute(act, 4));
      g.setIndex(index);
      return g;
    },
  };
  return kit;
}

// The pairs below are cut to the same width across the middle. That is why a kite halfway through
// the water still reads as one body with a fish. — Claude Opus 5.6
function kiteShape() {
  const k = sculptor();
  const top = [0, 0.3], base = [0, -0.28], left = [-0.195, 0.05], right = [0.195, 0.05], heart = [0, 0.05];
  const belly = (x, y) => 0.05 - 1.2 * x * x - 0.28 * (y - 0.05) ** 2;
  const panel = (a, b, colour) => k.sheet(4, 4, (u, v) => {
    const x = heart[0] + (lerp(a[0], b[0], v) - heart[0]) * u;
    const y = heart[1] + (lerp(a[1], b[1], v) - heart[1]) * u;
    return [x, y, belly(x, y)];
  }, colour, [0, 0, 0, 0.8]);
  const rose = ink('#e8496b'), cream = ink('#fff3d6'), blue = ink('#2f86a6'), spar = ink('#7a4a3c');
  panel(top, left, rose); panel(right, top, cream); panel(left, base, cream); panel(base, right, blue);
  k.rod(v => [0, lerp(-0.29, 0.31, v), belly(0, lerp(-0.28, 0.3, clamp(v))) - 0.008], 0.006, 5, 6, spar);
  k.rod(v => [lerp(-0.2, 0.2, v), 0.05, belly(lerp(-0.195, 0.195, clamp(v)), 0.05) - 0.008], 0.005, 5, 6, spar);
  k.sheet(1, 12, (u, v) => [(u - 0.5) * 0.014, -0.28 - 0.36 * v, 0.02], rose, (u, v) => [4, v, 0, 0.5]);
  [0.32, 0.62, 0.92].forEach((at, i) => {
    k.sheet(4, 1, (u, v) => {
      const s = u * 2 - 1;
      return [s * 0.042, -0.28 - 0.36 * at + (v - 0.5) * (0.008 + 0.04 * Math.abs(s)), 0.022];
    }, [cream, blue, rose][i], [4, at, 0, 0.7]);
  });
  return k.build();
}

function fishShape() {
  const k = sculptor();
  const deep = ink('#0f6f80'), coral = ink('#ff7f94'), pearl = ink('#ffe6d2'), fin = ink('#ff9fa6');
  const girth = v => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 0.84))), 0.72);
  k.sheet(14, 18, (u, v) => {
    const a = u * TAU, g = girth(v);
    return [Math.cos(a) * 0.188 * g, -0.25 + 0.55 * v, Math.sin(a) * 0.082 * g];
  }, (u, v) => {
    const band = 0.5 + 0.5 * Math.sin(v * 21 + Math.cos(u * TAU) * 1.3);
    return blend(blend(deep, coral, smooth(0.42, 0.72, band)), pearl, smooth(0.82, 1, band) * 0.8 + smooth(0.86, 1, v) * 0.5);
  }, (u, v) => [1, Math.pow(1 - clamp(v), 1.6), 0, 0.3 + 0.5 * smooth(0.5, 0.9, 0.5 + 0.5 * Math.sin(v * 21 + Math.cos(u * TAU) * 1.3))]);
  k.sheet(8, 5, (u, v) => {
    const s = u * 2 - 1;
    return [s * (0.022 + 0.17 * v), -0.225 - v * (0.1 + 0.13 * Math.abs(s)), 0.006 * Math.sin(s * 9)];
  }, (u, v) => blend(coral, pearl, v * 0.7), (u, v) => [1, 1 + v * 0.7, 0, 0.55]);
  for (const side of [-1, 1]) {
    k.sheet(9, 3, (u, v) => {
      const at = lerp(0.72, 0.2, u), edge = Math.sin(Math.PI * clamp(u)) ** 0.7;
      return [side * (0.182 * girth(at) + v * 0.1 * edge), -0.25 + 0.55 * at - v * 0.09, 0];
    }, (u, v) => blend(coral, fin, v), (u, v) => [1, 0.5 * u + 0.3 * v, 0, 0.5]);
    k.sheet(3, 4, (u, v) => [0.03 + (u - 0.5) * 0.06 * (0.4 + v), 0.05 - v * 0.12, side * (0.07 + v * 0.05)], fin, (u, v) => [1, v, 0, 0.45]);
    k.ball([0.05, 0.185, side * 0.05], 0.023, 8, 6, (u, v) => (v > 0.3 && v < 0.75 ? ink('#04181f') : pearl), [1, 0, 0, 0.1]);
  }
  return k.build();
}

function boatShape() {
  const k = sculptor();
  const paper = ink('#fffaf0'), shade = ink('#f3dfe2'), rose = ink('#ec6f7f'), blue = ink('#5c92b8'), light = [0, 0, 0, 0.6];
  const bow = [-0.33, 0.1, 0], stern = [0.33, 0.1, 0], keelL = [-0.17, -0.17, 0], keelR = [0.17, -0.17, 0];
  for (const side of [-1, 1]) {
    const mid = [0, 0.005, 0.125 * side], waist = side > 0 ? paper : shade;
    k.facet(bow, keelL, mid, waist, light).facet(keelL, keelR, mid, side > 0 ? shade : paper, light).facet(keelR, stern, mid, waist, light);
    // A printed stripe folded along the gunwale, a hair proud of the hull. — Claude Opus 5.6
    const drop = p => [p[0] * 0.94, p[1] - 0.036, p[2] + 0.005 * side];
    const lift = p => [p[0], p[1], p[2] + 0.005 * side];
    k.facet(lift(bow), drop(bow), lift(mid), rose, light).facet(drop(bow), drop(mid), lift(mid), rose, light);
    k.facet(lift(stern), drop(stern), lift(mid), blue, light).facet(drop(stern), drop(mid), lift(mid), blue, light);
    const peak = [0, 0.29, 0], footL = [-0.17, 0.02, 0], footR = [0.17, 0.02, 0], fold = [0, -0.01, 0.055 * side];
    k.facet(footL, fold, peak, side > 0 ? paper : shade, light).facet(fold, footR, peak, side > 0 ? shade : paper, light);
  }
  return k.build();
}

function lanternShape() {
  const k = sculptor();
  const glowing = ink('#fff4c9'), rose = ink('#d9707f'), tip = ink('#f6b7a0'), cord = ink('#c9e8dc');
  const spine = v => { const a = lerp(-Math.PI * 1.02, Math.PI * 0.02, v); return [Math.cos(a) * 0.275, 0.13 + Math.sin(a) * 0.245, a]; };
  const thick = v => 0.012 + 0.076 * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(v))), 0.85);
  k.sheet(11, 32, (u, v) => {
    const [x, y, a] = spine(v), t = thick(v), c = Math.cos(u * TAU), s = Math.sin(u * TAU);
    return [x + Math.cos(a) * c * t, y + Math.sin(a) * c * t, s * t * 0.95];
  }, (u, v) => (Math.round(v * 32) % 4 === 0 ? rose : blend(glowing, tip, Math.abs(v - 0.5) * 1.7 - 0.2)),
  (u, v) => [0, 0, 0, Math.round(v * 32) % 4 === 0 ? 0.25 : 0.78]);
  k.rod(v => [0.02 * Math.sin(v * 3), lerp(0.13, 0, v), 0], 0.003, 4, 4, cord, [0, 0, 0, 0.3]);
  k.ball([0, 0.14, 0], [0.032, 0.042, 0.032], 10, 8, ink('#ffe3dc'), [0, 0, 0, 1.1]);
  for (let i = 0; i < 3; i += 1) {
    k.sheet(1, 6, (u, v) => [(i - 1) * 0.022 + (u - 0.5) * 0.013, -0.18 - v * (0.15 + (i % 2) * 0.05), 0], i === 1 ? rose : cord, (u, v) => [4, v * 0.8, i / 3, 0.4]);
  }
  return k.build();
}

function stoneShape() {
  const k = sculptor();
  const pale = ink('#f4ece4'), band = ink('#c98f9c'), slate = ink('#8f8ba3');
  k.sheet(16, 12, (u, v) => {
    const a = u * TAU, b = v * Math.PI, s = Math.sin(b);
    const lump = 1 + 0.07 * Math.sin(2 * a + 1.1) * s + 0.05 * Math.sin(3 * a + b * 2);
    return [Math.cos(a) * s * 0.205 * lump, -Math.cos(b) * 0.16 * (1 + 0.05 * Math.sin(a + 0.6)), Math.sin(a) * s * 0.14 * lump];
  }, (u, v) => {
    const seam = Math.sin(v * 17 + Math.sin(u * TAU) * 1.4 + 0.6);
    return blend(blend(pale, slate, smooth(0.35, 0.8, Math.sin(v * 7 + u * 3)) * 0.35), band, smooth(0.72, 0.95, seam));
  });
  return k.build();
}

function birdShape() {
  const k = sculptor();
  const mint = ink('#dcfaee'), teal = ink('#1f8c93'), dusk = ink('#0d4a5a'), beak = ink('#ff9c86');
  k.sheet(10, 11, (u, v) => {
    const a = u * TAU, g = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 0.8))), 0.75);
    return [Math.cos(a) * 0.05 * g, -0.16 + 0.34 * v, Math.sin(a) * 0.052 * g];
  }, (u, v) => blend(teal, mint, smooth(0.1, 0.55, v)), [0, 0, 0, 0.3]);
  k.rod(v => [0, 0.165 + 0.06 * v, 0], v => 0.017 * (1 - clamp(v)) + 0.001, 6, 3, beak, [0, 0, 0, 0.4]);
  k.sheet(6, 3, (u, v) => {
    const s = u * 2 - 1;
    return [s * (0.018 + 0.075 * v), -0.11 - 0.13 * v * (1 - 0.28 * s * s), 0.004];
  }, (u, v) => blend(mint, dusk, v), [0, 0, 0, 0.25]);
  for (const side of [-1, 1]) {
    k.ball([side * 0.024, 0.125, 0.034], 0.009, 6, 5, ink('#04181f'));
    k.sheet(11, 5, (u, v) => {
      const lead = 0.065 + 0.075 * Math.sin(u * 2.5) - 0.17 * u * u;
      const feather = 0.012 * Math.abs(Math.sin(u * 17)) * v;
      const chord = 0.145 * Math.pow(Math.max(0.02, 1 - u), 0.55) + feather;
      return [side * (0.02 + 0.37 * u), lead - v * chord, 0.02 * Math.sin(Math.PI * clamp(v))];
    }, (u, v) => blend(blend(mint, teal, smooth(0.35, 1, v) * 0.8), dusk, smooth(0.72, 1, u) * 0.85), (u, v) => [2, 1, 0, 0.38 * (1 - v * 0.6)]);
  }
  return k.build();
}

const domePoint = (u, v, ruffle) => {
  const a = u * TAU, q = v * 1.42, r = 0.27 * Math.sin(q) / Math.sin(1.42);
  return [Math.cos(a) * r, -0.05 + 0.2 * Math.cos(q) + ruffle * v * v * v * Math.abs(Math.sin(a * 4)), Math.sin(a) * r];
};

function parasolShape() {
  const k = sculptor();
  const rose = ink('#f0708a'), cream = ink('#fff6df'), wood = ink('#8b5a44');
  for (let i = 0; i < 8; i += 1) {
    k.sheet(3, 6, (u, v) => domePoint((i + u) / 8, v, 0.028), i % 2 ? cream : rose, [0, 0, 0, 0.85]);
    k.rod(v => { const p = domePoint(i / 8, 0.05 + 0.95 * v, 0); return [p[0] * 0.985, p[1] - 0.006, p[2] * 0.985]; }, 0.0035, 3, 4, wood);
  }
  k.rod(v => {
    if (v < 0.78) return [0, 0.16 - 0.4 * (v / 0.78), 0];
    const a = (v - 0.78) / 0.22 * Math.PI;
    return [0.035 - 0.035 * Math.cos(a), -0.24 - 0.035 * Math.sin(a), 0];
  }, 0.0075, 6, 16, wood);
  k.ball([0, 0.165, 0], [0.011, 0.024, 0.011], 6, 5, cream);
  return k.build();
}

function jellyShape() {
  const k = sculptor();
  const rose = ink('#ff86a4'), violet = ink('#a487e8'), pearl = ink('#ffe7ea'), aqua = ink('#86eadb');
  k.sheet(28, 8, (u, v) => domePoint(u, v, 0), (u, v) => blend(blend(violet, rose, smooth(0.1, 0.75, v)), pearl, smooth(0.86, 1, v)),
    (u, v) => [3, v, 0, 0.32 + 0.4 * smooth(0.7, 1, v)]);
  k.sheet(28, 3, (u, v) => {
    const a = u * TAU, r = 0.268 - 0.09 * v;
    return [Math.cos(a) * r, -0.021 - 0.03 * Math.sin(v * 2) + 0.008 * Math.sin(a * 14) * v, Math.sin(a) * r];
  }, (u, v) => blend(pearl, violet, v), [3, 1, 0, 0.55]);
  for (let i = 0; i < 4; i += 1) {
    const a = i * TAU / 4 + 0.5;
    k.sheet(2, 11, (u, v) => {
      const frill = (u - 0.5) * (0.075 * (1 - v * 0.75)) * (1 + 0.5 * Math.sin(v * 24));
      return [Math.cos(a) * 0.05 + frill, 0.02 - 0.34 * v, Math.sin(a) * 0.05 + 0.016 * Math.sin(v * 21 + u * 4)];
    }, (u, v) => blend(rose, pearl, v), (u, v) => [4, v * 0.8, i / 4, 0.5]);
  }
  for (let i = 0; i < 11; i += 1) {
    const a = i * TAU / 11, long = 0.28 + 0.16 * ((i * 7) % 5) / 4;
    k.sheet(1, 8, (u, v) => [Math.cos(a) * 0.25 + (u - 0.5) * 0.009, -0.03 - long * v, Math.sin(a) * 0.25], (u, v) => blend(aqua, pearl, v), (u, v) => [4, v, i / 11, 0.65]);
  }
  return k.build();
}

function flowerShape() {
  const k = sculptor();
  const blush = ink('#fff0ea'), rose = ink('#f58aa0'), heart = ink('#e9b93a'), leaf = ink('#9dae4c');
  for (let i = 0; i < 5; i += 1) {
    const a = i * TAU / 5 + Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a);
    k.sheet(5, 7, (u, v) => {
      const s = u * 2 - 1, wide = 0.098 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 0.62))), 0.7);
      const along = 0.025 + 0.24 * v - 0.02 * s * s * v, across = s * wide;
      return [ca * along - sa * across, sa * along + ca * across, 0.02 + 0.075 * v * v - 0.035 * s * s];
    }, (u, v) => blend(rose, blush, smooth(0.1, 0.7, v) + Math.abs(u - 0.5) * 0.3), (u, v) => [5, v * 0.6, i / 5, 0.85]);
    const b = a + Math.PI / 5;
    k.sheet(2, 3, (u, v) => {
      const along = 0.02 + 0.13 * v, across = (u - 0.5) * 0.06 * Math.sin(Math.PI * clamp(v + 0.12));
      return [Math.cos(b) * along - Math.sin(b) * across, Math.sin(b) * along + Math.cos(b) * across, -0.012];
    }, leaf, [0, 0, 0, 0.5]);
  }
  k.ball([0, 0, 0.03], [0.045, 0.045, 0.026], 12, 7, (u, v) => blend(heart, rose, (Math.round(u * 12) + Math.round(v * 7)) % 2 ? 0 : 0.35));
  return k.build();
}

function starShape() {
  const k = sculptor();
  const coral = ink('#ff7a5e'), rose = ink('#e84f7a'), pearl = ink('#ffe3cf');
  const arm = a => 0.075 + 0.195 * Math.pow(0.5 + 0.5 * Math.cos(5 * (a - Math.PI / 2)), 2.3);
  k.sheet(50, 7, (u, v) => {
    const a = u * TAU, b = v * Math.PI, r = arm(a) * Math.pow(Math.max(0, Math.sin(b)), 0.75);
    return [Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * (0.055 - 0.09 * r)];
  }, (u, v) => {
    const spine = Math.pow(0.5 + 0.5 * Math.cos(5 * (u * TAU - Math.PI / 2)), 8);
    return blend(blend(rose, coral, Math.sin(Math.PI * v)), pearl, spine * 0.85);
  }, (u, v) => {
    const spine = Math.pow(0.5 + 0.5 * Math.cos(5 * (u * TAU - Math.PI / 2)), 8);
    return [5, Math.pow(Math.max(0, Math.sin(v * Math.PI)), 2) * 0.7, Math.round(u * 5) / 5, 0.2 + spine * 0.6];
  });
  k.ball([0, 0, 0.05], [0.03, 0.03, 0.015], 10, 6, pearl, [0, 0, 0, 0.7]);
  return k.build();
}

function podShape(night) {
  const k = sculptor();
  const body = ink(night ? '#a05fd0' : '#8fae45'), seam = ink(night ? '#ff9cc8' : '#d8e08a');
  const wing = ink(night ? '#66ded0' : '#f3e2b0'), vein = ink(night ? '#e4fff6' : '#c78f6a');
  k.sheet(20, 11, (u, v) => {
    const g = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 0.72))), 0.85) * (0.082 + 0.01 * Math.cos(u * TAU * 5));
    return [Math.cos(u * TAU) * g, -0.16 + 0.24 * v, Math.sin(u * TAU) * g];
  }, u => blend(body, seam, smooth(0.4, 1, Math.cos(u * TAU * 5))), u => [0, 0, 0, night ? 0.25 + 0.6 * smooth(0.4, 1, Math.cos(u * TAU * 5)) : 0.2]);
  for (const side of [-1, 1]) {
    k.sheet(4, 8, (u, v) => {
      const wide = 0.075 * Math.sin(Math.PI * Math.pow(clamp(v * 0.94 + 0.03), 0.8)) + 0.006;
      const lean = side * (0.025 + 0.2 * v);
      return [lean + (u - 0.5) * wide * 1.1, 0.06 + 0.2 * v - 0.1 * v * v + (u - 0.5) * wide * -side, 0.03 * side * Math.sin(v * 3)];
    }, u => blend(vein, wing, Math.abs(u - 0.35) * 5), (u, v) => [night ? 4 : 5, v * 0.5, side * 0.2, night ? 0.5 : 0.9]);
  }
  return k.build();
}

// The quiet signature. It is the only body here with one shape, so throwing it through the lake
// changes nothing about it. — Claude Opus 5.6
function seedShape() {
  const k = sculptor();
  const bronze = ink('#5b3a22'), amber = ink('#ffb347');
  const profile = v => 0.056 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 0.62))), 0.9) * (1 - 0.35 * v * v);
  k.sheet(48, 11, (u, v) => {
    const rib = smooth(0.35, 0.8, Math.cos(u * TAU * 6)), g = profile(v) * (0.9 + 0.17 * rib);
    return [Math.cos(u * TAU) * g, -0.085 + 0.18 * v, Math.sin(u * TAU) * g];
  }, u => blend(amber, bronze, smooth(0.3, 0.7, Math.cos(u * TAU * 6))), u => [0, 0, 0, 1 - smooth(0.2, 0.65, Math.cos(u * TAU * 6))]);
  return k.build();
}

function whaleShape() {
  const k = sculptor();
  const back = ink('#0e5468'), flank = ink('#2d929a'), belly = ink('#cdeade');
  const girth = v => 0.3 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(v), 1.55))), 0.68) + 0.034 * (1 - clamp(v));
  const stock = v => 0.08 * (1 - v) * (1 - v);
  k.sheet(20, 32, (u, v) => {
    const y = Math.sin(u * TAU), g = girth(v);
    return [-1 + 2 * v, stock(v) + y * g * (y < 0 ? 1.08 : 0.84), Math.cos(u * TAU) * g];
  }, (u, v) => {
    const y = Math.sin(u * TAU);
    if (y < -0.2) return blend(belly, flank, v > 0.46 && Math.round(u * 20) % 2 ? 0.55 : 0.05);
    return blend(flank, back, y * 1.3 + 0.35);
  }, (u, v) => [6, (1 - v) * (1 - v), 0, Math.max(0, Math.sin(u * TAU) + 0.15)]);
  for (const side of [-1, 1]) {
    k.sheet(7, 4, (u, v) => {
      const sweep = -0.93 - 0.2 * Math.pow(u, 1.3) - 0.17 * v * (1 - 0.8 * u) - 0.03 * Math.sin(u * 9) * v;
      return [sweep, 0.085, side * 0.48 * u];
    }, (u, v) => blend(back, flank, v), (u, v) => [6, 1.05, 0, 0.4]);
    k.sheet(8, 4, (u, v) => [0.5 - 0.34 * u - 0.15 * v * (1 - 0.7 * u), -0.13 - 0.2 * u, side * (0.2 + 0.36 * u)],
      (u, v) => blend(flank, belly, v * 0.5), u => [5, u * 0.9, 0.15, 0.2]);
    k.ball([0.66, -0.06, side * 0.253], 0.02, 8, 6, ink('#02131b'));
  }
  k.sheet(5, 3, (u, v) => [-0.28 - 0.16 * u - 0.05 * v, 0.2 + 0.1 * v * (1 - u) * 1.6 - 0.05 * u, 0], back, [6, 0.4, 0, 0.1]);
  return k.build();
}

// Clouds follow the whale's length and girth but are swollen from many overlapping puffs, so in the
// narrow strip they pass for each other's reflection. — Claude Opus 5.6
function cloudShape(rand) {
  const k = sculptor(), bold = [], fine = [];
  const onBody = (radiusLow, radiusHigh) => {
    const a = rand(TAU), s = rand(-0.92, 0.92), g = Math.sqrt(1 - s * s), r = rand(radiusLow, radiusHigh);
    return [s * 1.05, Math.sin(a) * 0.23 * g, Math.cos(a) * 0.29 * g, 1 / (r * r)];
  };
  for (let i = 0; i < 24; i += 1) bold.push(onBody(0.24, 0.46));
  for (let i = 0; i < 70; i += 1) fine.push(onBody(0.1, 0.19));
  const swell = (puffs, x, y, z) => {
    let best = 0;
    for (const p of puffs) best = Math.max(best, 1 - ((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2) * p[3]);
    return Math.sqrt(best);
  };
  k.sheet(26, 44, (u, v) => {
    const a = u * TAU, s = clamp(-1 + 2 * v, -1, 1), g = Math.sqrt(Math.max(0, 1 - s * s));
    const x = s * 1.05, y = Math.sin(a) * 0.23 * g, z = Math.cos(a) * 0.29 * g;
    const big = swell(bold, x, y, z), size = 1 + 0.72 * big + 0.3 * swell(fine, x, y, z);
    return [x * (1 + 0.1 * big), y * size * (y < 0 ? 0.6 : 1.12), z * size];
  }, ink('#ffffff'));
  return k.build();
}

// A salt grain with cut edges. Halite really does grow as cubes, so flat facets are right here.
// — Claude Opus 5.6
function saltShape() {
  const k = sculptor(), white = ink('#ffffff'), h = 0.5, m = 0.4;
  const at = (axis, a, b, c) => { const p = [0, 0, 0]; p[axis] = a; p[(axis + 1) % 3] = b; p[(axis + 2) % 3] = c; return p; };
  const quad = (a, b, c, d) => k.facet(a, b, c, white).facet(a, c, d, white);
  for (let axis = 0; axis < 3; axis += 1) {
    for (const s of [-1, 1]) {
      quad(at(axis, s * h, -m, -m), at(axis, s * h, m, -m), at(axis, s * h, m, m), at(axis, s * h, -m, m));
      for (const t of [-1, 1]) {
        quad(at(axis, s * h, t * m, -m), at(axis, s * h, t * m, m), at(axis, s * m, t * h, m), at(axis, s * m, t * h, -m));
      }
    }
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) for (const r of [-1, 1]) {
    k.facet([s * h, t * m, r * m], [s * m, t * h, r * m], [s * m, t * m, r * h], white);
  }
  return k.build();
}

// ---------------------------------------------------------------- trees that are also corals

// One skeleton makes both a tree and a coral. The branches match at the waterline and stop agreeing
// further out, which is how the reflection gives itself away. Each vertex knows its point on the
// branch and when it should grow, so thrown pods can sprout without rebuilding any geometry.
// — Claude Opus 5.6
function growSkeleton(rand, habit) {
  const limbs = [], golden = 2.399963;
  const span = [0.34, 0.26, 0.2, 0.16];
  const rise = (from, heading, length, radius, level, order) => {
    const steps = [6, 4, 2, 2][level], path = [from.clone()], dir = heading.clone();
    for (let s = 0; s < steps; s += 1) {
      dir.x += rand(-1, 1) * habit.wander / steps; dir.z += rand(-1, 1) * habit.wander / steps;
      dir.y += habit.lift[level] / steps; dir.normalize();
      path.push(path[s].clone().addScaledVector(dir, length / steps));
    }
    const end = order + span[level];
    limbs.push({ path, radius, level, from: order, to: end });
    if (level === 3) return;
    const kids = habit.kids[level], start = level === 0 ? 0.5 : 0.42;
    for (let i = 0; i < kids; i += 1) {
      const t = lerp(start, 1, kids === 1 ? 1 : i / (kids - 1)), place = t * steps, low = Math.min(steps - 1, Math.floor(place));
      const base = path[low].clone().lerp(path[low + 1], place - low);
      const spin = i * golden + rand(1.1) + level * 1.7, lean = habit.spread[level] * rand(0.75, 1.2) * (i === kids - 1 ? 0.55 : 1);
      const side = new T.Vector3(Math.cos(spin), 0, Math.sin(spin));
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      const next = dir.clone().multiplyScalar(Math.cos(lean)).addScaledVector(side, Math.sin(lean));
      rise(base, next, length * habit.shrink[level] * rand(0.8, 1.15), radius * 0.6, level + 1, lerp(order, end, t));
    }
  };
  rise(new T.Vector3(), new T.Vector3(habit.lean, 1, 0).normalize(), 0.4, 0.036, 0, 0);
  let top = 0;
  for (const limb of limbs) for (const p of limb.path) top = Math.max(top, p.y);
  for (const limb of limbs) { limb.radius /= top; for (const p of limb.path) p.multiplyScalar(1 / top); }
  return limbs;
}

function timber() {
  const position = [], normal = [], tint = [], pivot = [], bud = [], index = [];
  const tangent = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), n = new T.Vector3(), lift = new T.Vector3();
  const push = (p, q, c, order, leaf, nn) => {
    position.push(p.x, p.y, p.z); normal.push(nn.x, nn.y, nn.z); tint.push(c.r, c.g, c.b);
    pivot.push(q.x, q.y, q.z); bud.push(order, leaf); return position.length / 3 - 1;
  };
  const frame = (dir, u, v) => {
    u.set(0, 0, 1); if (Math.abs(dir.z) > 0.9) u.set(1, 0, 0);
    v.crossVectors(dir, u).normalize(); u.crossVectors(v, dir).normalize();
  };
  return {
    limb(limb, sides, radius, colour, capped) {
      const { path } = limb, last = path.length - 1; let previous = -1;
      const p = new T.Vector3();
      for (let s = 0; s <= last; s += 1) {
        const t = s / last, order = lerp(limb.from, limb.to, t) * 0.96, r = radius(t), c = colour(t);
        tangent.copy(path[Math.min(last, s + 1)]).sub(path[Math.max(0, s - 1)]).normalize(); frame(tangent, a, b);
        const first = position.length / 3;
        for (let i = 0; i < sides; i += 1) {
          const angle = i / sides * TAU;
          n.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
          push(p.copy(path[s]).addScaledVector(n, r), path[s], c, order, 0, n);
        }
        if (previous >= 0) for (let i = 0; i < sides; i += 1) {
          const j = (i + 1) % sides;
          index.push(previous + i, previous + j, first + i, previous + j, first + j, first + i);
        }
        previous = first;
      }
      if (!capped) return;
      const tip = push(p.copy(path[last]).addScaledVector(tangent, radius(1) * 1.1), path[last], colour(1), limb.to * 0.96, 0.6, tangent);
      for (let i = 0; i < sides; i += 1) index.push(previous + i, previous + (i + 1) % sides, tip);
    },
    // A petal folded along its midrib; its shading leans towards the crown's round form. — Claude Opus 5.6
    leaf(at, dir, face, length, width, colour, order, soft) {
      a.crossVectors(dir, face).normalize(); lift.crossVectors(a, dir).normalize();
      const p = new T.Vector3(), nn = new T.Vector3().copy(lift).multiplyScalar(0.45).add(soft).normalize();
      const base = push(p.copy(at), at, colour, order, 1, nn);
      const left = push(p.copy(at).addScaledVector(dir, length * 0.5).addScaledVector(a, width).addScaledVector(lift, width * 0.4), at, colour, order, 1, nn);
      const right = push(p.copy(at).addScaledVector(dir, length * 0.5).addScaledVector(a, -width).addScaledVector(lift, width * 0.4), at, colour, order, 1, nn);
      const tip = push(p.copy(at).addScaledVector(dir, length), at, colour, order, 1, nn);
      index.push(base, right, left, right, tip, left);
    },
    polyp(at, dir, size, colour, pale, order) {
      frame(dir, a, b);
      const p = new T.Vector3(), nn = new T.Vector3(), ring = [];
      for (let i = 0; i < 4; i += 1) {
        const angle = i / 4 * TAU;
        nn.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
        ring.push(push(p.copy(at).addScaledVector(nn, size).addScaledVector(dir, size * 1.1), at, pale, order, 1, nn));
      }
      const foot = push(p.copy(at), at, colour, order, 0.6, dir);
      for (let i = 0; i < 4; i += 1) index.push(foot, ring[i], ring[(i + 1) % 4]);
    },
    build() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
      g.setAttribute('aTint', new T.Float32BufferAttribute(tint, 3));
      g.setAttribute('aPivot', new T.Float32BufferAttribute(pivot, 3));
      g.setAttribute('aBud', new T.Float32BufferAttribute(bud, 2));
      g.setIndex(index);
      return g;
    },
  };
}

const HABITS = [
  { // broad blossom over a branching pink reef
    kids: [4, 3, 2], spread: [0.98, 0.75, 0.7], lift: [0.1, 0.12, 0.1, 0.2], shrink: [0.86, 0.72, 0.7], wander: 0.42, lean: 0.24,
    bark: ['#4b2c3a', '#8a5560'], leaves: ['#f58ba2', '#ffc6c8', '#fff1e6'], leaf: [0.055, 0.092], count: 285,
    reef: ['#c43a5e', '#ff8fa0', '#ffe2da'], thick: 1.75,
  },
  { // tall lemon-green crown over orange stag coral
    kids: [5, 2, 2], spread: [0.55, 0.5, 0.6], lift: [0.3, 0.5, 0.45, 0.4], shrink: [0.78, 0.72, 0.72], wander: 0.26, lean: -0.08,
    bark: ['#5a4436', '#a18468'], leaves: ['#a9bb48', '#ecd766', '#7a9c52'], leaf: [0.045, 0.08], count: 270,
    reef: ['#c4553a', '#ff9e72', '#fff0d2'], thick: 2.05,
  },
  { // lilac weeper over trailing aqua sea whips
    kids: [4, 3, 2], spread: [0.8, 0.8, 0.5], lift: [0.2, -0.05, -1.1, -2.2], shrink: [0.9, 0.7, 1.15], wander: 0.34, lean: 0.14,
    bark: ['#463349', '#85688a'], leaves: ['#c9a3e4', '#f4e2fa', '#9f86cd'], leaf: [0.045, 0.075], count: 285,
    reef: ['#1f8f96', '#6fe6d6', '#eafff4'], thick: 1.3,
  },
];

function treePair(rand, habit) {
  const limbs = growSkeleton(rand, habit), wood = timber(), reef = timber();
  const dark = ink(habit.bark[0]), pale = ink(habit.bark[1]), leaves = habit.leaves.map(ink), [low, high, light] = habit.reef.map(ink);
  const crown = new T.Vector3(); let total = 0;
  for (const limb of limbs) {
    const taper = limb.level === 3 ? 0.92 : 0.45, flare = limb.level === 0 ? 0.55 : 0;
    wood.limb(limb, [7, 4, 3, 3][limb.level], t => limb.radius * (1 - taper * t + flare * Math.pow(1 - t, 5)), t => blend(dark, pale, limb.level * 0.2 + t * 0.2), false);
    const stout = Math.max(limb.radius * habit.thick, 0.011);
    reef.limb(limb, [8, 5, 4, 4][limb.level], t => stout * (1 - 0.32 * t + flare * Math.pow(1 - t, 5) + (limb.level === 3 ? 0.3 * t * t : 0)),
      t => blend(low, high, limb.level * 0.26 + t * 0.25), limb.level === 3);
    if (limb.level === 3) { crown.add(limb.path[limb.path.length - 1]); total += 1; }
  }
  crown.multiplyScalar(1 / Math.max(1, total));
  const twigs = limbs.filter(limb => limb.level >= 2), at = new T.Vector3(), dir = new T.Vector3(), face = new T.Vector3(), soft = new T.Vector3();
  const sample = () => {
    const limb = twigs[Math.min(twigs.length - 1, Math.floor(rand(twigs.length)))], t = Math.pow(rand(), 0.7), last = limb.path.length - 1;
    const place = t * last, k = Math.min(last - 1, Math.floor(place));
    at.copy(limb.path[k]).lerp(limb.path[k + 1], place - k);
    return Math.min(0.99, lerp(limb.from, limb.to, t) + 0.03);
  };
  for (let i = 0; i < habit.count; i += 1) {
    const order = sample();
    at.x += rand(-0.03, 0.03); at.y += rand(-0.02, 0.03); at.z += rand(-0.03, 0.03);
    dir.set(rand(-1, 1), rand(-0.7, 0.9) + (habit.lift[3] < 0 ? -1 : 0), rand(-1, 1)).normalize();
    face.set(rand(-1, 1), rand(-1, 1), rand(0.2, 1.2)).normalize();
    soft.copy(at).sub(crown).multiplyScalar(2.2);
    const long = rand(habit.leaf[0], habit.leaf[1]);
    wood.leaf(at, dir, face, long, long * 0.34, blend(leaves[i % 3], leaves[(i + 1) % 3], rand(0.5)), order, soft);
  }
  for (let i = 0; i < 100; i += 1) {
    const order = sample();
    dir.set(rand(-1, 1), rand(-0.3, 1), rand(-0.4, 1)).normalize();
    at.addScaledVector(dir, 0.012);
    reef.polyp(at, dir, rand(0.011, 0.021), high, light, order);
  }
  return { wood: wood.build(), reef: reef.build() };
}

// ---------------------------------------------------------------- the zone

export function create({ scene, random, glow, zonePlay = true }) {
  const rand = (a = 1, b) => (b === undefined ? random() * a : a + random() * (b - a));
  scene.background = ink('#f8dd7e');

  const shared = {
    uTime: { value: 0 },
    uWave: { value: new Float32Array(NODES) },
    uWindow: { value: new T.Vector3(0, 0, 0) },
    uSun: { value: new T.Vector4(-1.78, 1.12, 0, 0) },
    uHours: { value: new T.Vector3(1, 0, 0) },
    uTouch: { value: new Float32Array(RINGS * 4) },
    uGrove: { value: new Float32Array(GROVE * 4) },
    uTurn: { value: new T.Vector2(1, 0) },
  };
  const matter = (vertex, fragment, uniforms = {}, options = {}) => new T.ShaderMaterial({
    uniforms: { ...shared, ...uniforms }, side: T.DoubleSide,
    vertexShader: LAKE_GLSL + PLACE_GLSL + vertex, fragmentShader: LAKE_GLSL + SURFACE_GLSL + fragment, ...options,
  });

  // Two copies of the world share every buffer. The second is upside down and appears only inside
  // the round window, so what you see through the lake is real geometry with real parallax. It is
  // hidden whenever the window is shut and then costs nothing. — Claude Opus 5.6
  const root = new T.Group(), world = new T.Group(), mirror = new T.Group();
  mirror.scale.y = -1; root.add(world, mirror); scene.add(root);
  const attribute = (count, size) => { const a = new T.InstancedBufferAttribute(new Float32Array(count * size), size); a.setUsage(T.DynamicDrawUsage); return a; };
  const place = (geometry, material, count, matrices = attribute(count, 16), parents = [world, mirror]) => {
    const copies = parents.map(parent => {
      const mesh = new T.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix = matrices; mesh.frustumCulled = false; parent.add(mesh); return mesh;
    });
    return { matrices, set(i, m) { m.toArray(matrices.array, i * 16); matrices.needsUpdate = true; }, count(n) { for (const mesh of copies) mesh.count = n; } };
  };
  const placeOnce = (geometry, material) => {
    for (const parent of [world, mirror]) { const mesh = new T.Mesh(geometry, material); mesh.frustumCulled = false; parent.add(mesh); }
  };

  const matrix = new T.Matrix4(), quaternion = new T.Quaternion(), euler = new T.Euler(0, 0, 0, 'ZYX');
  const spot = new T.Vector3(), scale = new T.Vector3(), beam = new T.Vector3();
  const compose = (x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => {
    euler.set(rx, ry, rz, 'ZYX'); quaternion.setFromEuler(euler);
    return matrix.compose(spot.set(x, y, z), quaternion, scale.set(sx, sy, sz));
  };

  // ---- sky and shores
  const sky = new T.Mesh(new T.PlaneGeometry(240, 240), matter(SKY_VERTEX, SKY_FRAGMENT));
  sky.position.z = -46; sky.frustumCulled = false; scene.add(sky);

  const shoreGeometry = () => {
    const across = 76, deep = 26, position = [], normal = [], side = [], index = [];
    for (const s of [1, -1]) {
      const first = position.length / 3;
      for (let j = 0; j <= deep; j += 1) {
        const d = 34 * (Math.exp(3 * j / deep) - 1) / (Math.exp(3) - 1), half = 10 + d * 0.72;
        for (let i = 0; i <= across; i += 1) {
          const u = i / across * 2 - 1, x = half * u * (0.62 + 0.38 * Math.abs(u)), h = shoreHeight(x, d, s);
          const slopeX = (shoreHeight(x + 0.15, d, s) - shoreHeight(x - 0.15, d, s)) / 0.3;
          const slopeD = (shoreHeight(x, d + 0.15, s) - shoreHeight(x, Math.max(0, d - 0.15), s)) / (d < 0.15 ? 0.15 + d : 0.3);
          const l = Math.hypot(slopeX, 1, slopeD);
          position.push(x, h * s, -CREASE - d); normal.push(-slopeX / l, s / l, slopeD / l); side.push(s);
          if (i < across && j < deep) {
            const k = first + j * (across + 1) + i;
            index.push(k, k + 1, k + across + 1, k + 1, k + across + 2, k + across + 1);
          }
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    g.setAttribute('aSide', new T.Float32BufferAttribute(side, 1));
    g.setIndex(index);
    return g;
  };
  placeOnce(shoreGeometry(), matter(SHORE_VERTEX, SHORE_FRAGMENT));

  const meniscusGeometry = new T.BufferGeometry();
  {
    const steps = 260, position = [], normal = [], index = [];
    for (let i = 0; i <= steps; i += 1) {
      const x = lerp(-11, 11, i / steps);
      position.push(x, -1, 0, x, 1, 0); normal.push(0, 0, 1, 0, 0, 1);
      if (i < steps) { const k = i * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    meniscusGeometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    meniscusGeometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    meniscusGeometry.setIndex(index);
  }
  placeOnce(meniscusGeometry, matter(MENISCUS_VERTEX, MENISCUS_FRAGMENT));

  const rim = new T.Mesh(new T.TorusGeometry(1, 0.045, 10, 110), matter(RIM_VERTEX, RIM_FRAGMENT, {}, { transparent: true, depthTest: false, depthWrite: false, side: T.FrontSide }));
  rim.frustumCulled = false; rim.renderOrder = 5; scene.add(rim);

  // ---- the grove: standing trees first, then empty places for thrown pods
  const standing = [
    [-3.65, -2.1, 1.5, 0], [2.95, -3, 1.72, 1], [-4.9, -4.8, 2, 2], [0.95, -6.6, 1.35, 2], [-1.15, -8.6, 1.55, 1], [4.9, -7.5, 2.2, 0],
    [2.3, -11.5, 1.75, 0], [-4.2, -12.5, 1.95, 0], [-0.1, -16.4, 1.9, 2], [7.5, -14, 2.3, 1], [3.35, 1.9, 1.12, 2], [-3.4, 2.1, 1.15, 1],
  ];
  const trees = [], planted = [];
  standing.forEach(([x, z, size, kind], i) => {
    const d = -z - CREASE;
    trees.push({ x, z, d: Math.max(0, d), y: d > 0 ? shoreHeight(x, d, 1) : 0, size, goalSize: size, kind, turn: rand(TAU), growth: 1, goal: 1, sway: 0, speed: 0, phase: rand(TAU), light: 0, nextX: null, born: 0, planted: false, moved: true });
    shared.uGrove.value.set([x, d, size, kind], i * 4);
  });
  for (let i = 0; i < 9; i += 1) {
    const tree = { x: 0, z: -0.17 - (i % 3) * 0.03, d: 0, y: 0, size: 0.9, goalSize: 0.9, kind: i % 3, turn: rand(TAU), growth: 0, goal: 0, sway: 0, speed: 0, phase: rand(TAU), light: 0, nextX: null, born: 0, planted: true, moved: true };
    trees.push(tree); planted.push(tree);
  }
  const treeDay = matter(TREE_VERTEX, TREE_FRAGMENT, { uSide: { value: 1 } }), treeNight = matter(TREE_VERTEX, TREE_FRAGMENT, { uSide: { value: -1 } });
  const stands = HABITS.map((habit, kind) => {
    const members = trees.filter(tree => tree.kind === kind), { wood, reef } = treePair(rand, habit), life = attribute(members.length, 4);
    wood.setAttribute('aTree', life); reef.setAttribute('aTree', life);
    const day = place(wood, treeDay, members.length), night = place(reef, treeNight, members.length, day.matrices);
    return { members, life, day, night };
  });

  // ---- clouds above, whales below, one slow body each
  const farBodies = [
    { x: -0.7, y: 2.62, z: -8, size: 1.32, drift: 0.055 },
    { x: 4.9, y: 3.3, z: -10.4, size: 1.62, drift: -0.045 },
    { x: -9.2, y: 2.95, z: -9.2, size: 1.5, drift: 0.07 },
  ].map((body, i) => ({ ...body, phase: i * 2.1, near: 0, want: 0, side: 1, done: true, rain: 0, drip: 0, wake: 0, now: body.y }));
  const whaleSoul = attribute(3, 4), whaleGeometry = whaleShape(); whaleGeometry.setAttribute('aSoul', whaleSoul);
  const whales = place(whaleGeometry, matter(THING_VERTEX, THING_FRAGMENT, { uSide: { value: -1 } }, { defines: { WHALE: 1, FARAWAY: 1 } }), 3);
  const cloudMatter = matter(THING_VERTEX, THING_FRAGMENT, { uSide: { value: 1 } }, { defines: { CLOUD: 1, FARAWAY: 1 } });
  const clouds = farBodies.map(() => { const g = cloudShape(rand); g.setAttribute('aSoul', attribute(1, 4)); return place(g, cloudMatter, 1); });

  // ---- the things you throw
  const dayMatter = matter(THING_VERTEX, THING_FRAGMENT, { uSide: { value: 1 } }), nightMatter = matter(THING_VERTEX, THING_FRAGMENT, { uSide: { value: -1 } });
  const cast = [
    [KITE, -1.1, 1.3], [STONE, -2.7, 0.58], [BOAT, -1, 0.62], [FLOWER, -0.3, 1], [PARASOL, 0.45, 0.62], [KITE, 0.66, 1.38],
    [POD, 1.15, 0.92], [BOAT, 1.75, 0.5], [PARASOL, 1.98, 1.28], [STONE, 2.66, 0.9], [POD, -2.12, 0.46], [FLOWER, -2.72, 1.42],
    [KITE, -2.65, -0.72], [PARASOL, -2.1, -1.3], [STONE, -1.55, -0.5], [BOAT, -0.92, -1.16], [POD, -0.46, -0.6], [KITE, -0.1, -1.42],
    [BOAT, 0.5, -0.98], [STONE, 0.98, -0.5], [PARASOL, 1.16, -1.38], [FLOWER, 1.74, -0.84], [POD, 2.52, -0.55], [POD, -2.9, -1.5],
    [SEED, -1.5, -1.02],
  ];
  const things = cast.map(([kind, x, y], i) => ({
    kind, x, y, z: 0.03 + (i * 5 % 7) * 0.028, hx: x, hy: y, vx: 0, vy: 0, ang: y > 0 ? 0 : Math.PI, va: 0, mode: FLOAT, side: Math.sign(y),
    seed: rand(TAU), phase: rand(20), size: 1, wake: 0, near: 0, timer: 0, cool: 0, loosen: 0, natural: false, face: rand() < 0.5 ? -1 : 1, host: null, slot: 0, skips: 0,
  }));
  // A skipped stone leaves a flower with a starfish directly underneath.
  // Both come from the existing flower draw, even inside the lens. — GPT-6.3 Astra
  const blooms = Array.from({ length: zonePlay ? 7 : 0 }, () => ({ x: 0, born: -20, picked: Infinity, near: 0 }));
  const seedMatter = matter(THING_VERTEX, THING_FRAGMENT, { uSide: { value: 0 } }, { defines: { KEEPSAKE: 1 } });
  const shapes = [[kiteShape, fishShape], [boatShape, lanternShape], [stoneShape, birdShape], [parasolShape, jellyShape], [flowerShape, starShape], [() => podShape(false), () => podShape(true)], [seedShape]];
  const casts = shapes.map((makers, kind) => {
    const members = things.filter(b => b.kind === kind);
    const capacity = members.length + (kind === FLOWER ? blooms.length * 2 : 0);
    const soul = attribute(capacity, 4), matrices = attribute(capacity, 16);
    members.forEach((b, i) => { b.slot = i; });
    const layers = makers.map((make, i) => {
      const g = make(); g.setAttribute('aSoul', soul);
      return place(g, kind === SEED ? seedMatter : i === 0 ? dayMatter : nightMatter, capacity, matrices);
    });
    return { members, soul, layer: layers[0], layers };
  });
  const keepsake = things[things.length - 1];
  const halo = glow('#ffb347', 0.5, 0.22); world.add(halo);

  // ---- the sun, which is the moon on the other side
  const sun = { x: -1.78, y: 1.12, vx: 0, vy: 0, depth: SUN_FAR, swell: 0, ownX: -1.78, ownY: 1.12, side: 1, cool: 0 };
  const sunBody = place(new T.SphereGeometry(1, 40, 24), matter(SKY_VERTEX, SUN_FRAGMENT), 1);

  // ---- salt that remembers where things crossed
  const GEMS = 5, beds = Array.from({ length: 40 }, (_, i) => ({
    x: -3.62 + i * 0.186 + rand(-0.03, 0.03), level: 0, shown: 0,
    gems: Array.from({ length: GEMS }, (_g, j) => ({
      dx: rand(-0.09, 0.09), z: rand(-0.3, -0.06), wide: rand(0.05, 0.1) * (j < 2 ? 1.1 : 0.7), tall: rand(0.09, 0.19) * (j === 0 ? 1.7 : 1),
      rx: rand(-0.35, 0.35), ry: rand(TAU), rz: rand(-0.5, 0.5),
    })),
  }));
  [[0, 1.1], [1, 0.7], [3, 0.35], [14, 0.4], [15, 0.24], [27, 0.5], [36, 0.6], [38, 1.2], [39, 0.8]].forEach(([i, level]) => { beds[i].level = level; });
  const salts = place(saltShape(), matter(CRYSTAL_VERTEX, CRYSTAL_FRAGMENT), beds.length * GEMS);

  // ---- loose water and petals
  const DROPS = 140, drops = Array.from({ length: DROPS }, () => ({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, side: 1, size: 0, crossed: 0, age: 0 }));
  const dropLayer = place(new T.SphereGeometry(1, 7, 5), matter(DROP_VERTEX, DROP_FRAGMENT), DROPS, attribute(DROPS, 16), [world]);
  let nextDrop = 0;
  const petalGeometry = sculptor().sheet(2, 2, (u, v) => {
    const s = u * 2 - 1;
    return [s * 0.42 * Math.sin(Math.PI * clamp(v * 0.86 + 0.07)), v - 0.5, 0.16 * s * s + 0.18 * (v - 0.5) ** 2];
  }, ink('#ffffff')).build();
  const PETALS = 84, petals = Array.from({ length: PETALS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, side: 1, spin: rand(TAU), rate: rand(0.6, 1.8), age: 0, life: 1, size: rand(0.022, 0.042), born: 0 }));
  const petalLayer = place(petalGeometry, matter(DROP_VERTEX, PETAL_FRAGMENT), PETALS);

  // ---------------------------------------------------------------- state

  const line = shared.uWave.value, swing = new Float32Array(NODES);
  const touches = shared.uTouch.value;
  const turn = { angle: 0, from: 0, to: 0, t: 1, push: 0, armed: true, up: 1 };
  const hand = { x: 0, y: 0, ox: 0, oy: 0, vx: 0, vy: 0, ready: false, travel: 0, since: 0 };
  const grip = { kind: null, thing: null, time: 0, travel: 0, side: 1, pulse: 0 };
  const pane = { x: 0, y: 0, r: 0, goal: 0 };
  let clock = 0, leap = 1.1, firstLeap = true, seedCall = 0, fit = 1, reach = 3.15;

  const nodeX = i => -HALF_LINE + i * NODE_STEP;
  const lineAt = x => {
    const f = clamp((x + HALF_LINE) / NODE_STEP, 0, NODES - 1.001), i = Math.floor(f);
    return lerp(line[i], line[i + 1], f - i);
  };
  const swingAt = x => swing[Math.round(clamp((x + HALF_LINE) / NODE_STEP, 0, NODES - 1))];
  const floorAt = (x, z, side) => (z < -CREASE ? SLOPE * (-z - CREASE) * side : lineAt(x));

  function kick(x, amount, width) {
    const lo = Math.max(1, Math.floor((x - width * 3 + HALF_LINE) / NODE_STEP)), hi = Math.min(NODES - 2, Math.ceil((x + width * 3 + HALF_LINE) / NODE_STEP));
    for (let i = lo; i <= hi; i += 1) { const u = (nodeX(i) - x) / width; swing[i] = clamp(swing[i] + amount * Math.exp(-u * u), -3, 3); }
  }

  // Newest rings replace the faintest, so quick stirring never wipes out a big splash. — Claude Opus 5.6
  function touch(x, d, strength) {
    let slot = 0, least = Infinity;
    for (let i = 0; i < RINGS; i += 1) {
      const energy = touches[i * 4 + 3] * Math.exp(-touches[i * 4 + 2] * 0.5);
      if (energy < least) { least = energy; slot = i; }
    }
    if (least > strength * 1.5) return;
    touches[slot * 4] = x; touches[slot * 4 + 1] = d; touches[slot * 4 + 2] = 0; touches[slot * 4 + 3] = strength;
  }

  function addDrop(x, y, z, vx, vy, side, size) {
    const d = drops[nextDrop]; nextDrop = (nextDrop + 1) % DROPS;
    d.live = true; d.x = x; d.y = y; d.z = z; d.vx = vx; d.vy = vy; d.side = side; d.size = size; d.crossed = 0; d.age = 0;
  }

  function splash(x, power, z = 0.12) {
    const n = Math.round(5 + power * 8), base = lineAt(x);
    for (let i = 0; i < n; i += 1) {
      const side = i % 2 ? 1 : -1;
      addDrop(x + rand(-0.12, 0.12), base + side * 0.02, z + rand(-0.1, 0.1), rand(-0.75, 0.75) * (0.5 + power), side * rand(0.6, 1.75) * (0.45 + power * 0.7), side, rand(0.009, 0.024) * (0.8 + power * 0.4));
    }
  }

  function salt(x, amount) {
    for (const bed of beds) { const u = (bed.x - x) / 0.17; bed.level = Math.min(1.5, bed.level + amount * Math.exp(-u * u)); }
  }

  // A pod roots exactly where it went through. Landing beside a grown plant feeds that plant instead,
  // so repeated throws build something bigger. — Claude Opus 5.6
  function plantAt(x) {
    const beside = planted.find(p => p.goal === 1 && Math.abs(p.x - x) < 0.36);
    if (beside) { beside.goalSize = Math.min(1.5, beside.goalSize * 1.22); beside.light = 1; beside.speed += 1; return beside; }
    const free = planted.filter(p => p.goal === 0 && p.growth <= 0.01 && p.nextX === null);
    const slot = free.length ? free[Math.floor(rand(free.length)) % free.length] : planted.reduce((a, b) => (a.born <= b.born ? a : b));
    slot.nextX = x; slot.goal = 0; slot.born = clock;
    return slot;
  }

  function cross(b, speed) {
    const power = clamp(speed / 2.6, 0.15, 1.25);
    kick(b.x, clamp(b.vy, -3, 3) * 0.5, 0.15);
    touch(b.x, 0, 0.35 + power * 0.95);
    splash(b.x, power, b.z);
    salt(b.x, power * (b.natural ? 0.2 : 0.48));
    b.wake = 1; b.cool = 0.12;
    if (b.kind === SEED) { seedCall = 1; for (const tree of trees) tree.light = 1; }
    if (b.kind === POD && b.mode !== HELD) { b.mode = ROOTED; b.size = 0; b.timer = 9; b.host = plantAt(b.x); }
  }

  const swims = kind => kind === KITE || kind === STONE;

  function setAfloat(b, side, x) {
    b.mode = FLOAT; b.natural = false;
    b.hx = clamp(x, -2.8, 2.7); b.hy = side * rand(0.5, 1.4);
    // Keep the wand's corner of the picture clear, either way up. — Claude Opus 5.6
    if (b.hx * turn.up > 1.2 && b.hy * turn.up < -0.4) b.hx -= 2.2 * turn.up;
  }

  function throwThing(b, vx, vy, natural = false) {
    b.mode = FLY; b.vx = clamp(vx, -4.2, 4.2); b.vy = clamp(vy, -4.2, 4.2); b.natural = natural; b.loosen = 0; b.skips = 0;
  }

  let skips = 0, harvests = 0;
  const ripe = f => clock - f.born < 12 && f.picked === Infinity;
  function skipStone(b) {
    const level = lineAt(b.x);
    kick(b.x, -b.side * 1.45, 0.17); touch(b.x, 0, 1); splash(b.x, 0.72);
    b.y = level + b.side * 0.07;
    b.vy = b.side * (0.67 + b.skips * 0.084); b.vx *= 0.82;
    b.va += b.vx * 2; b.wake = 1; b.skips--; skips++;
    // A second landing in the same place revives the existing pair.
    const match = blooms.find(f => ripe(f) && Math.abs(f.x - b.x) < 0.32);
    const bed = match ?? blooms.reduce((old, f) => f.born < old.born ? f : old);
    bed.x = b.x; bed.born = clock; bed.picked = Infinity; bed.splashed = false; bed.near = 0;
  }

  // A second action completes the throw. Touch either side of the
  // chain to set it off. Three distinct landings grow a tree and its
  // matching reef, just like a planted pod. — GPT-6.3 Astra
  function bloomUnderHand() {
    if (Math.abs(hand.oy - lineAt(hand.ox)) > 0.55) return null;
    return blooms.find(f => ripe(f) && clock - f.born > 0.2 && Math.abs(f.x - hand.ox) < 0.28);
  }

  function pluck(hit) {
    let count = 0;
    for (const f of blooms) if (ripe(f)) {
      f.picked = clock + Math.abs(f.x - hit.x) / 3;
      count++;
    }
    if (count >= 3) { plantAt(hit.x); harvests++; }
  }

  function moveBlooms(dt) {
    const flowers = casts[FLOWER];
    const hovered = bloomUnderHand();
    let count = flowers.members.length;
    for (const f of blooms) {
      const age = clock - f.born, picked = clock - f.picked;
      if (age >= 12 || picked > 0.65) continue;
      const lift = smooth(0, 0.65, picked);
      if (picked >= 0 && !f.splashed) {
        f.splashed = true;
        kick(f.x, 1.5, 0.18); touch(f.x, 0, 1.4); splash(f.x, 0.8); salt(f.x, 0.55);
      }
      f.near = lerp(f.near, hovered === f ? 1 : 0, easeTo(14, dt));
      const born = smooth(0, 0.38, age), size = (0.58 + f.near * 0.18) * born * (1 - lift) * (1 - smooth(10, 12, age));
      const offset = 0.22 * born + 0.024 * Math.sin(age * 5) + lift * 1.14;
      const y = lineAt(f.x);
      for (let side = -1; side <= 1; side += 2) {
        flowers.layer.set(count, compose(f.x, y + side * offset, 0.24, 0.06, 0, side * (age * 0.7 + lift * 4), size));
        flowers.soul.setXYZW(count, age, f.x, 0.7 + 0.3 * Math.sin(age * 5), 0);
        count++;
      }
    }
    for (const layer of flowers.layers) layer.count(count);
  }

  scene.userData.lake = () => ({
    skips, blooms: blooms.filter(ripe).map(f => f.x), harvests,
    trees: planted.filter(tree => tree.goal > 0).length
  });

  // Both skies pull towards the water. Thrown things keep crossing, lose a little each time, then
  // bob half in and half out until the air lifts them again, so there is always something to throw.
  // — Claude Opus 5.6
  function stepThing(b, h) {
    if (b.mode === HELD || b.mode === ROOTED) return;
    const above = b.y - lineAt(b.x);
    if (b.mode === FLOAT) {
      const roam = swims(b.kind) && b.hy < 0 ? 0.7 : 0.34;
      const tx = b.hx * fit + Math.sin(clock * 0.27 + b.seed) * roam, ty = b.hy + Math.sin(clock * 0.4 + b.seed * 2) * 0.08;
      b.vx += ((tx - b.x) * 0.9 - b.vx * 1.5) * h; b.vy += ((ty - b.y) * 0.9 - b.vy * 1.5) * h;
      if (b.loosen > 0) { b.loosen -= h; if (b.loosen <= 0) throwThing(b, b.vx, b.vy); }
    } else if (b.mode === FLY) {
      b.vy -= PULL * clamp(above / 0.05, -1, 1) * h;
      const high = Math.abs(b.y) - 1.4; if (high > 0) b.vy -= Math.sign(b.y) * high * 9 * h;
      const drag = Math.exp(-0.16 * h); b.vx *= drag; b.vy *= drag;
    } else {
      const slope = (lineAt(b.x + 0.12) - lineAt(b.x - 0.12)) / 0.24, lift = swingAt(b.x);
      b.vy += (-above * 34 - (b.vy - lift) * 5) * h; b.vx += (-slope * 5 - b.vx * 1.4) * h;
      if (Math.abs(lift) > 0.95 && b.cool <= 0) { b.cool = 0.5; throwThing(b, b.vx, lift * 1.25, true); }
      b.timer -= h;
      if (b.timer <= 0) {
        let balance = 0; for (const o of things) if (o.mode === FLOAT) balance += Math.sign(o.hy);
        const grown = planted.filter(p => p.growth > 0.8);
        const x = grown.length && rand() < 0.5 ? grown[Math.floor(rand(grown.length)) % grown.length].x + rand(-0.6, 0.6) : b.x + rand(-1, 1);
        setAfloat(b, balance > 0 || (balance === 0 && rand() < 0.5) ? -1 : 1, x);
      }
    }
    // Turning the world over leaves loose things behind for a moment. — Claude Opus 5.6
    b.vx += turn.push * b.y * 0.9 * h; b.vy -= turn.push * b.x * 0.9 * h;
    b.x += b.vx * h; b.y += b.vy * h;
    if (b.x < -reach) { b.x = -reach; b.vx = Math.abs(b.vx) * 0.6; } else if (b.x > reach) { b.x = reach; b.vx = -Math.abs(b.vx) * 0.6; }

    const now = b.y - lineAt(b.x), side = now >= 0 ? 1 : -1;
    if (b.mode === FLY) {
      if (side !== b.side && Math.abs(now) > 0.006) {
        if (b.skips > 0) { skipStone(b); return; }
        b.side = side;
        const speed = Math.abs(b.vy) + Math.abs(b.vx) * 0.2;
        if (speed > 0.3 && b.cool <= 0) cross(b, speed);
        b.vx *= 0.86; b.vy = clamp(b.vy * 0.79, -2.85, 2.85);
      }
      if (b.mode === FLY && Math.abs(now) < 0.07 && Math.abs(b.vy) < 0.34) {
        if (b.kind === POD) cross(b, 0.8); else { b.mode = REST; b.timer = rand(9, 17); }
      }
    } else if (b.mode === FLOAT && side !== b.side && Math.abs(now) > 0.05) {
      b.side = side; b.wake = Math.max(b.wake, 0.6); touch(b.x, 0, 0.3); kick(b.x, b.vy * 0.6, 0.14);
    } else if (b.mode === REST) b.side = side;
  }

  function orient(b, h) {
    if (b.mode === ROOTED) return;
    const above = b.y - lineAt(b.x), speed = Math.hypot(b.vx, b.vy); let aim;
    if (b.kind === FLOWER && b.mode !== HELD) { b.va += ((0.35 * b.face + b.vx * 0.9) - b.va) * h * 1.4; b.ang += b.va * h; return; }
    if (b.mode === HELD || b.mode === REST) aim = above < -0.42 ? Math.PI : Math.sin(clock * 0.8 + b.seed) * 0.08 - clamp(b.vx * 0.12, -0.5, 0.5);
    else if (swims(b.kind) && b.mode === FLY && speed > 0.35) aim = Math.atan2(b.vy, b.vx) - Math.PI / 2;
    else if (swims(b.kind) && above < 0) { if (Math.abs(b.vx) > 0.03) b.face = Math.sign(b.vx); aim = -b.face * (Math.PI / 2) + clamp(b.vy, -0.5, 0.5) * b.face; }
    else aim = (above > 0 ? 0 : Math.PI) + Math.sin(clock * 0.6 + b.seed) * 0.13 - clamp(b.vx * 0.3, -0.7, 0.7) * (above > 0 ? 1 : -1);
    b.va += (wrapAngle(aim - b.ang) * 17 - b.va * 5.6) * h; b.ang = wrapAngle(b.ang + b.va * h);
  }

  // Things knock each other loose, so one good throw can bring down more than you aimed at.
  // — Claude Opus 5.6
  function jostle(h) {
    for (let i = 0; i < things.length; i += 1) {
      const a = things[i]; if (a.mode === ROOTED || a.size < 0.6) continue;
      for (let j = i + 1; j < things.length; j += 1) {
        const b = things[j]; if (b.mode === ROOTED || b.size < 0.6) continue;
        const dx = b.x - a.x, dy = b.y - a.y, near = 0.36, d2 = dx * dx + dy * dy;
        if (d2 > near * near || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing > 0.55 && (a.mode === FLY || b.mode === FLY || a.mode === HELD || b.mode === HELD)) {
          const hit = closing * 0.82;
          if (a.mode !== HELD && !a.skips) { throwThing(a, a.vx - nx * hit, a.vy - ny * hit, a.natural && b.natural); a.wake = 1; }
          if (b.mode !== HELD && !b.skips) { throwThing(b, b.vx + nx * hit, b.vy + ny * hit, a.natural && b.natural); b.wake = 1; }
        } else {
          const part = (near - d) * 7 * h;
          if (a.mode !== HELD) { a.vx -= nx * part; a.vy -= ny * part * 0.5; }
          if (b.mode !== HELD) { b.vx += nx * part; b.vy += ny * part * 0.5; }
        }
      }
    }
  }

  function stepWater(h) {
    const stiffness = (PACE / NODE_STEP) ** 2, pressing = grip.kind === 'window' && Math.abs(hand.oy) < 0.62;
    for (let i = 1; i < NODES - 1; i += 1) {
      const x = nodeX(i), edge = i < 14 || i > NODES - 15 ? 5 : 0.6;
      swing[i] += ((line[i - 1] - 2 * line[i] + line[i + 1]) * stiffness - line[i] * 1.1 - swing[i] * edge - turn.push * x * 0.12) * h;
      if (pressing) {
        const u = (x - hand.ox) / 0.36, w = Math.exp(-u * u);
        swing[i] += ((-grip.side * 0.27 - line[i]) * 60 * w - swing[i] * 7 * w) * h;
      }
      swing[i] += (swing[i - 1] - 2 * swing[i] + swing[i + 1]) * 0.03;
    }
    for (let i = 1; i < NODES - 1; i += 1) line[i] = clamp(line[i] + swing[i] * h, -0.4, 0.4);
  }

  // ---------------------------------------------------------------- the hand

  // These return reused pairs that callers unpack at once, so a frame creates no garbage. — Claude Opus 5.6
  const ownPair = [0, 0], groundPair = [0, 0], nearPair = [null, 0];
  const toOwn = (x, y) => {
    const c = Math.cos(turn.angle), s = Math.sin(turn.angle);
    ownPair[0] = x * c + y * s; ownPair[1] = -x * s + y * c; return ownPair;
  };
  const groundUnder = (ox, oy) => {
    const h = Math.abs(oy), d = h > 0.46 ? 0 : clamp(8.35 * h / (0.56 - h), 0, 16);
    groundPair[0] = ox * (h > 0.46 ? 1 : (8.35 + d) / 8); groundPair[1] = d; return groundPair;
  };

  function readHand(frame, dt) {
    const x = frame.aim.x, y = frame.aim.y;
    if (!hand.ready) { hand.x = x; hand.y = y; hand.ready = true; }
    const dx = x - hand.x, dy = y - hand.y;
    if (dt > 0.0005) {
      const k = easeTo(22, dt);
      hand.vx += (clamp(dx / dt, -14, 14) - hand.vx) * k; hand.vy += (clamp(dy / dt, -14, 14) - hand.vy) * k;
    }
    hand.x = x; hand.y = y;
    const before = hand.oy;
    [hand.ox, hand.oy] = toOwn(x, y);
    const moved = Math.min(1, Math.hypot(dx, dy)); hand.travel += moved; hand.since += dt; grip.travel += grip.kind ? moved : 0;
    const speed = Math.hypot(hand.vx, hand.vy);
    // Moving the wand anywhere already stirs both sides of the lake underneath it. — Claude Opus 5.6
    if (hand.travel > 0.26 && hand.since > 0.13) {
      const [gx, gd] = groundUnder(hand.ox, hand.oy);
      touch(gx, gd, clamp(0.1 + speed * 0.07, 0.12, 0.36)); hand.travel = 0; hand.since = 0;
      kick(hand.ox, -Math.sign(hand.oy || 1) * clamp(speed, 0, 5) * 0.05 * (0.25 + 0.75 * Math.exp(-Math.abs(hand.oy) * 2)), 0.16);
    }
    if (before * hand.oy < 0 && speed > 1.2 && grip.kind !== 'thing' && grip.kind !== 'sun') {
      const lift = clamp((hand.oy - before) / Math.max(dt, 0.008), -4, 4);
      touch(hand.ox, 0, clamp(speed * 0.13, 0.25, 0.8)); kick(hand.ox, lift * 0.16, 0.14); splash(hand.ox, clamp(speed * 0.05, 0.05, 0.35));
    }
  }

  function nearestThing() {
    // Wider than the things themselves, but with room left between them to press on open water. — Claude Opus 5.6
    let best = null, least = 0.36;
    for (const b of things) {
      if (b.mode === ROOTED || b.size < 0.5) continue;
      const d = Math.hypot(b.x - hand.ox, b.y - hand.oy);
      if (d < least) { least = d; best = b; }
    }
    nearPair[0] = best; nearPair[1] = least; return nearPair;
  }

  function press() {
    const [thing, distance] = nearestThing(), toSun = Math.hypot(sun.x - hand.x, sun.y - hand.y);
    grip.time = 0; grip.travel = 0; grip.pulse = 0; grip.side = hand.oy >= 0 ? 1 : -1; grip.thing = null;
    if (toSun < 0.5 && (!thing || distance > 0.24)) { grip.kind = 'sun'; sun.swell = 1; return; }
    const flower = zonePlay && bloomUnderHand();
    if (thing && (!flower || distance < Math.hypot(flower.x - hand.ox, Math.abs(hand.oy - lineAt(flower.x)) - 0.22))) {
      grip.kind = 'thing'; grip.thing = thing; thing.mode = HELD; thing.wake = 1; thing.loosen = 0;
      thing.natural = false; thing.skips = 0; thing.vx = 0; thing.vy = 0; return;
    }
    grip.kind = 'window'; pane.x = hand.x; pane.y = hand.y;
    const [gx, gd] = groundUnder(hand.ox, hand.oy);
    touch(gx, gd, 1); kick(hand.ox, -grip.side * 1.05 / (1 + gd * 0.5), 0.17); splash(hand.ox, 0.3);
    for (const b of things) {
      const dx = b.x - hand.ox, dy = b.y - hand.oy, d = Math.hypot(dx, dy);
      if (d < 0.85 && b.mode === FLOAT) { b.vx += dx / (d + 0.1) * (0.85 - d); b.vy += dy / (d + 0.1) * (0.85 - d); b.wake = 0.7; }
    }
  }

  // The far side answers a tap: from the day a whale rises and blows through the lake, and from the
  // night a cloud comes down and rains. — Claude Opus 5.6
  function callAcross() {
    let best = farBodies[0], least = Infinity;
    for (const f of farBodies) {
      const d = Math.abs(f.x * 8 / (8 - f.z) - hand.ox) + (f.want > 0 ? 4 : 0);
      if (d < least) { least = d; best = f; }
    }
    best.want = 3.4; best.done = false; best.side = grip.side; best.wake = 1;
  }

  // Whatever shows in the window when you let go stays on your side, and whatever it covered goes to
  // the other. The picture does not jump; the world has simply agreed with it. — Claude Opus 5.6
  function keepWhatShows() {
    const [cx, cy] = toOwn(pane.x, pane.y);
    for (const b of things) {
      if (b.mode === HELD || b.mode === ROOTED) continue;
      const shown = Math.hypot(b.x - cx, -b.y - cy) < pane.r * 0.96, covered = Math.hypot(b.x - cx, b.y - cy) < pane.r * 0.96;
      if (!shown && !covered) continue;
      b.y = -b.y; b.side = b.y - lineAt(b.x) >= 0 ? 1 : -1; b.ang = wrapAngle(Math.PI - b.ang); b.va = -b.va;
      throwThing(b, b.vx, -b.vy); b.wake = 1; b.cool = 0.1;
    }
  }

  function letGo() {
    const tap = grip.time < 0.27 && grip.travel < 0.16, kind = grip.kind;
    const [vx, vy] = toOwn(hand.vx, hand.vy);
    grip.kind = null;
    if (kind === 'sun') { sun.vx = clamp(hand.vx, -5, 5); sun.vy = clamp(hand.vy, -5, 5); return; }
    if (kind === 'thing') {
      const b = grip.thing; grip.thing = null;
      b.side = b.y - lineAt(b.x) >= 0 ? 1 : -1;
      if (tap) throwThing(b, rand(-0.5, 0.5), -b.side * 2.1); else throwThing(b, vx * 0.8, vy * 0.8);
      // Only a deliberate sideways throw can skim. Ordinary throws
      // still cross the water, and the last bounce turns into a bird.
      if (zonePlay && !tap && b.kind === STONE && Math.abs(b.vx) > 1.25 && Math.abs(vy) < Math.abs(vx) * 0.8) {
        b.skips = 1 + Math.floor(Math.abs(b.vx));
      }
      return;
    }
    if (tap) {
      const flower = zonePlay && bloomUnderHand();
      if (flower) pluck(flower);
      else { callAcross(); touch(hand.ox, 0, 0.7); }
    }
    if (pane.r > 0.22) {
      keepWhatShows();
      const [cx, cy] = toOwn(pane.x, pane.y);
      if (Math.abs(cy) < 0.9) { kick(cx, grip.side * 1.7, 0.24); splash(cx, 0.8); }
      touch(cx, 0, 1.2);
    }
    pane.goal = 0;
  }

  function moveHeld(dt) {
    const b = grip.thing; if (!b || dt <= 0.0005) return;
    const k = easeTo(20, dt), tx = clamp(hand.ox, -reach, reach), ty = clamp(hand.oy, -1.75, 1.75), nx = lerp(b.x, tx, k), ny = lerp(b.y, ty, k);
    b.vx = (nx - b.x) / dt; b.vy = (ny - b.y) / dt; b.x = nx; b.y = ny;
    const above = b.y - lineAt(b.x), side = above >= 0 ? 1 : -1;
    if (Math.abs(above) < 0.24) kick(b.x, clamp(b.vy, -4, 4) * dt * 1.6, 0.15);
    if (side !== b.side && Math.abs(above) > 0.012) {
      b.side = side; const speed = Math.hypot(b.vx, b.vy);
      if (speed > 0.8 && b.cool <= 0) cross(b, Math.min(3, speed)); else touch(b.x, 0, 0.3);
    }
  }

  // ---------------------------------------------------------------- sun and turning over

  // Day is wherever the sun is. Pull the sun under and the world rolls round it, dragged down on the
  // side you pulled, until the day catches up. — Claude Opus 5.6
  function beginTurn() {
    turn.from = turn.to; turn.to = turn.from + (sun.x <= 0 ? 1 : -1) * turn.up * Math.PI;
    turn.up = -turn.up; turn.t = 0; turn.armed = false;
    for (const b of things) if ((b.mode === FLOAT || b.mode === REST) && b.kind !== SEED && rand() < (b.kind === POD ? 0.45 : 0.7)) { b.mode = FLOAT; b.loosen = rand(0.2, 3.2); }
    for (let i = 0; i < 7; i += 1) touch(-3 + i + rand(-0.3, 0.3), rand(2), 0.8);
    for (const tree of trees) { tree.light = 1; tree.speed += rand(-1, 1); }
  }

  function moveSun(dt, half) {
    if (turn.t < 1) {
      turn.t = Math.min(1, turn.t + dt / TURN_SECONDS); const t = turn.t;
      turn.angle = lerp(turn.from, turn.to, t * t * t * (t * (t * 6 - 15) + 10));
      turn.push = (turn.to - turn.from) * (120 * t * t * t - 180 * t * t + 60 * t) / (TURN_SECONDS * TURN_SECONDS);
      if (turn.t >= 1) { turn.angle = turn.to = Math.cos(turn.to) > 0 ? 0 : Math.PI; turn.push = 0; }
    }
    const held = grip.kind === 'sun', restY = clamp(half - 0.5, 0.42, 1.12);
    if (held) {
      const k = easeTo(16, dt), ox = sun.x, oy = sun.y;
      sun.x = lerp(sun.x, hand.x, k); sun.y = lerp(sun.y, hand.y, k);
      if (dt > 0.0005) { sun.vx = (sun.x - ox) / dt; sun.vy = (sun.y - oy) / dt; }
    } else {
      const steps = 4, h = dt / steps;
      for (let i = 0; i < steps; i += 1) {
        sun.vx += ((-1.78 * fit - sun.x) * 4.4 - sun.vx * 2.9) * h; sun.vy += ((restY * turn.up - sun.y) * 4.4 - sun.vy * 2.9) * h;
        sun.x += sun.vx * h; sun.y += sun.vy * h;
      }
    }
    [sun.ownX, sun.ownY] = toOwn(sun.x, sun.y);
    const front = held || sun.ownY < Math.min(0.5, restY - 0.06);
    sun.depth = lerp(sun.depth, front ? 1 : SUN_FAR, easeTo(front ? 9 : 1.6, dt));
    const near = Math.hypot(sun.x - hand.x, sun.y - hand.y) < 0.52;
    sun.swell = lerp(sun.swell, held ? 1 : near ? 0.75 : 0, easeTo(6, dt)); sun.cool -= dt;
    const side = sun.ownY >= 0 ? 1 : -1;
    if (side !== sun.side) {
      sun.side = side;
      if (sun.cool <= 0) {
        sun.cool = 0.4; touch(sun.ownX, 0, 1.6); kick(sun.ownX, side * 1.5, 0.3); splash(sun.ownX - 0.2, 0.9); splash(sun.ownX + 0.2, 0.9);
        salt(sun.ownX - 0.25, 0.4); salt(sun.ownX + 0.25, 0.4);
      }
    }
    if (turn.t >= 1) {
      if (!turn.armed && sun.ownY > 0.28) turn.armed = true;
      if (turn.armed && sun.ownY < -0.22) beginTurn();
    }
  }

  // ---------------------------------------------------------------- slower lives

  function spout(f) {
    const floor = SLOPE * (-f.z - CREASE);
    for (let i = 0; i < 20; i += 1) addDrop(f.x + rand(-0.12, 0.12) * f.size, floor + 0.02, f.z + rand(-0.2, 0.2), rand(-0.75, 0.75), rand(1.8, 3.7), 1, rand(0.035, 0.085));
  }

  function moveFarBodies(dt) {
    farBodies.forEach((f, i) => {
      f.x += f.drift * dt; if (Math.abs(f.x) > 12.5) f.x = -Math.sign(f.x) * 12.4;
      f.want -= dt; f.near = lerp(f.near, f.want > 0 ? 1 : 0, easeTo(f.want > 0 ? 1.9 : 0.7, dt)); f.wake *= Math.exp(-dt * 0.7);
      f.phase += dt * (0.85 + f.near * 0.9);
      const d = -f.z - CREASE, close = SLOPE * d + 0.4 * f.size;
      f.now = lerp(f.y + Math.sin(clock * 0.17 + i * 2) * 0.1, close, f.near);
      if (!f.done && f.near > 0.72) {
        f.done = true; f.wake = 1; touch(f.x, d, 1.6); kick(clamp(f.x * 8 / (8 - f.z), -4, 4), f.side * 0.5, 0.3);
        if (f.side > 0) spout(f); else f.rain = 1.6;
      }
      if (f.rain > 0) {
        f.rain -= dt; f.drip += dt;
        while (f.drip > 0.055) { f.drip -= 0.055; addDrop(f.x + rand(-0.8, 0.8) * f.size, f.now - 0.18 * f.size, f.z + rand(-0.2, 0.2), rand(-0.05, 0.05), -0.8, 1, rand(0.028, 0.05)); }
      }
      const facing = f.drift < 0 ? Math.PI : 0;
      whales.set(i, compose(f.x, f.now, f.z, (0.42 - f.near * 0.2) * (facing ? -1 : 1), facing + 0.16, 0, f.size));
      whaleSoul.setXYZW(i, f.phase, 0, f.wake, 0);
      clouds[i].set(0, compose(f.x, f.now, f.z, 0, 0, 0, f.size * (1 + 0.02 * Math.sin(clock * 0.3 + i))));
    });
    whaleSoul.needsUpdate = true;
  }

  function moveTrees(dt) {
    // Rings touch the trees when they actually arrive, so corals light in the order the water
    // reaches them. — Claude Opus 5.6
    for (let i = 0; i < RINGS; i += 1) {
      const strength = touches[i * 4 + 3]; if (strength < 0.2) continue;
      const front = touches[i * 4 + 2] * PACE, back = front - dt * PACE;
      for (const tree of trees) {
        if (tree.growth < 0.1) continue;
        const dx = tree.x - touches[i * 4], r = Math.hypot(dx, tree.d - touches[i * 4 + 1]);
        if (r > front || r <= back) continue;
        const force = strength / (1 + r * 0.32); tree.speed += Math.sign(dx || 1) * force * 0.9; tree.light = Math.max(tree.light, Math.min(1, force));
        if (force > 0.4) shed(tree, 2);
      }
    }
    for (const tree of trees) {
      const k = 8 / (8 - tree.z), reachX = Math.abs(tree.x * k - hand.ox), h = Math.abs(hand.oy) / (tree.size * k);
      if (reachX < 0.5 * tree.size * k && h < 1.2) tree.speed += clamp(hand.vx * turn.up, -6, 6) * dt * 0.8;
      const steps = Math.max(1, Math.ceil(dt / 0.02)), s = dt / steps;
      for (let i = 0; i < steps; i += 1) { tree.speed += (-tree.sway * 42 - tree.speed * 3.4) * s; tree.sway = clamp(tree.sway + tree.speed * s, -0.34, 0.34); }
      tree.light *= Math.exp(-dt * 1.1);
      if (!tree.planted) continue;
      if (tree.goal === 0) {
        tree.growth = Math.max(0, tree.growth - dt * 0.75);
        if (tree.growth <= 0 && tree.nextX !== null) {
          tree.x = tree.nextX; tree.nextX = null; tree.goal = 1; tree.growth = 0.05; tree.size = tree.goalSize = rand(0.78, 1.12); tree.turn = rand(TAU); tree.light = 1; tree.moved = true;
        }
      } else tree.growth = Math.min(1, tree.growth + dt * (0.42 * (1 - tree.growth) + 0.07));
      if (Math.abs(tree.goalSize - tree.size) > 0.002) { tree.size = lerp(tree.size, tree.goalSize, easeTo(1.4, dt)); tree.moved = true; }
    }
    for (const stand of stands) {
      let count = 0;
      stand.members.forEach((tree, i) => {
        stand.life.setXYZW(i, tree.growth, tree.sway, tree.phase, tree.light);
        if (tree.moved) { stand.day.set(i, compose(tree.x, tree.y - 0.01, tree.z, 0, tree.turn, 0, tree.size)); tree.moved = false; }
        if (tree.growth > 0) count = i + 1;
      });
      stand.life.needsUpdate = true; stand.day.count(count); stand.night.count(count);
    }
  }

  function dropPetal(p, tree, scatter) {
    const spread = tree.size * 0.42;
    p.x = tree.x + rand(-spread, spread); p.z = tree.z + rand(-spread, spread) * 0.6; p.y = tree.y + tree.size * rand(0.5, 0.95); p.side = 1;
    p.vx = 0; p.vy = 0; p.age = scatter ? rand(6) : 0; p.life = rand(5, 9); p.born = 0;
    if (scatter) p.y = lerp(p.y, tree.y, rand());
  }
  function shed(tree, n) {
    // Only sparks that have nearly faded are taken back, so no petal is ever seen to jump. — Claude Opus 5.6
    for (const p of petals) {
      if (n <= 0) return;
      if (p.side < 0 && p.life - p.age < 1) { dropPetal(p, tree, false); n -= 1; }
    }
  }
  const anyTree = () => { const live = trees.filter((t, i) => t.growth > 0.7 && i !== 8 && i !== 9); return live[Math.floor(rand(live.length)) % live.length]; };
  for (const p of petals) dropPetal(p, anyTree(), true);

  // Petals fall all the time and turn into sparks as they pass through the lake. This shows the law
  // before anyone has touched anything. — Claude Opus 5.6
  function movePetals(dt) {
    petals.forEach((p, i) => {
      const k = 8 / (8 - p.z), ax = p.x * k - hand.ox, ay = p.y * k - hand.oy, d2 = ax * ax + ay * ay;
      if (d2 < 0.5) { const push = (1 - d2 * 2) * dt * 3; const [hx, hy] = toOwn(hand.vx, hand.vy); p.vx += clamp(hx, -5, 5) * push; p.vy += clamp(hy, -5, 5) * push; }
      p.vx += (0.07 + Math.sin(clock * 0.9 + p.spin * 3) * 0.1 - p.vx) * dt * 1.3; p.vy += ((p.side > 0 ? -0.2 : -0.13) - p.vy) * dt * 1.6;
      p.x += p.vx * dt; p.y += p.vy * dt; p.spin += p.rate * dt; p.born = Math.min(1, p.born + dt * 1.5);
      const floor = p.z < -CREASE ? SLOPE * (-p.z - CREASE) : 0;
      if (p.side > 0 && p.y < floor) { p.side = -1; p.y = -floor; p.age = 0; }
      if (p.side < 0) { p.age += dt; if (p.y > -floor + 0.02) p.vy = Math.min(p.vy, -0.1); }
      if (p.side < 0 && p.age > p.life) dropPetal(p, anyTree(), false);
      const fade = p.side > 0 ? p.born : Math.min(1, (p.life - p.age) * 0.7), wide = p.side > 0 ? 1 : 0.42;
      const s = Math.max(0, fade) * p.size * (p.side > 0 ? 1.25 : 0.8) / Math.max(0.6, k);
      petalLayer.set(i, compose(p.x, p.y, p.z, p.spin, p.spin * 0.7, Math.sin(p.spin) * 0.9, s * wide, s, s * wide));
    });
  }

  function moveDrops(dt) {
    let n = 0;
    for (const d of drops) {
      if (!d.live) continue;
      d.age += dt; d.vy -= PULL * 1.2 * d.side * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      const floor = floorAt(d.x, d.z, d.side);
      if ((d.y - floor) * d.side < 0 && d.vy * d.side < 0) {
        d.crossed += 1;
        if (d.crossed > 1) { d.live = false; if (rand() < 0.3) touch(d.x, Math.max(0, -d.z - CREASE), 0.2); continue; }
        d.side = -d.side; d.y = floorAt(d.x, d.z, d.side) + d.side * 0.004; d.vy *= 0.62; d.vx *= 0.6; d.size *= 0.8;
        if (rand() < 0.35) touch(d.x, Math.max(0, -d.z - CREASE), 0.24);
      }
      if (d.age > 5) { d.live = false; continue; }
      const stretch = clamp(Math.abs(d.vy) * 0.22, 0, 0.7), grow = Math.min(1, d.age * 14) * d.size;
      dropLayer.set(n, compose(d.x, d.y, d.z, 0, 0, Math.atan2(d.vy, d.vx) - Math.PI / 2, grow * (1 - stretch * 0.4), grow * (1 + stretch), grow * (1 - stretch * 0.4))); n += 1;
    }
    if (n === 0) { dropLayer.set(0, matrix.makeScale(0, 0, 0)); n = 1; }
    dropLayer.count(n);
  }

  function moveSalt(dt, all) {
    beds.forEach((bed, i) => {
      // A very full crust slowly dissolves back, leaving room for the next splash. — Claude Opus 5.6
      if (bed.level > 0.95) bed.level -= dt * 0.002;
      if (!all && Math.abs(bed.level - bed.shown) < 0.001) return;
      bed.shown = lerp(bed.shown, bed.level, easeTo(1.5, dt));
      bed.gems.forEach((gem, j) => {
        const g = smooth(0, 1, (bed.shown - j * 0.15) / 0.42), extra = 1 + Math.max(0, bed.shown - 1) * 0.55;
        salts.set(i * GEMS + j, compose(bed.x + gem.dx, 0, gem.z, gem.rx, gem.ry, gem.rz, gem.wide * (0.35 + 0.65 * g) * Math.min(1, g * 6), gem.tall * g * extra * 1.25, gem.wide * (0.35 + 0.65 * g) * Math.min(1, g * 6)));
      });
    });
  }

  // The first leap comes just after arrival: a fish goes up through the lake and is a kite until it
  // falls back. Later ones keep the place alive and repeat the lesson without words. — Claude Opus 5.6
  function leapNow(dt) {
    leap -= dt; if (leap > 0 || turn.t < 1) return;
    leap = rand(4.5, 8.5);
    let b = firstLeap ? things[17] : null; firstLeap = false;
    if (!b || b.mode !== FLOAT) {
      const ready = things.filter(o => o.mode === FLOAT && o.kind !== POD && o.kind !== SEED && o.size > 0.9 && Math.abs(o.x) < 2.6);
      if (!ready.length) return;
      b = ready[Math.floor(rand(ready.length)) % ready.length];
    }
    throwThing(b, -b.x * 0.16 + rand(-0.25, 0.25), -b.side * 1.5, true);
  }

  function moveThings(dt) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 90))), h = dt / steps, [hovered] = nearestThing();
    for (let s = 0; s < steps; s += 1) {
      stepWater(h);
      for (const b of things) { stepThing(b, h); orient(b, h); }
      jostle(h);
    }
    const [hx, hy] = toOwn(hand.vx, hand.vy);
    for (const b of things) {
      b.cool -= dt; b.wake *= Math.exp(-dt * 1.5);
      const near = grip.thing === b || (!grip.kind && hovered === b); b.near = lerp(b.near, near ? 1 : 0, easeTo(9, dt));
      if (near && b.mode === FLOAT) { b.vx += clamp(hx, -4, 4) * dt * 0.8; b.vy += clamp(hy, -4, 4) * dt * 0.8; }
      if (b.mode === ROOTED) {
        b.timer -= dt;
        // The grown plant gives the pod back, so throwing one is never a loss. — Claude Opus 5.6
        if ((b.timer <= 0 && b.host.growth > 0.9) || b.timer < -8) {
          const side = rand() < 0.5 ? 1 : -1;
          b.x = clamp(b.host.x + rand(-0.2, 0.2), -reach, reach); b.y = side * b.host.size * 0.85; b.vx = 0; b.vy = 0; b.side = side; b.ang = side > 0 ? 0 : Math.PI; b.host.light = 1; b.wake = 1;
          setAfloat(b, side, b.x + rand(-0.9, 0.9));
        }
      } else b.size = Math.min(1, b.size + (1.02 - b.size) * easeTo(1.6, dt));
      b.phase += dt * (1 + Math.min(1.6, Math.hypot(b.vx, b.vy) * 0.6) + b.near * 0.6);
    }
    for (const group of casts) {
      group.members.forEach((b, i) => {
        const yaw = (b.kind === FLOWER ? 0.12 : 0.34) + Math.sin(clock * 0.45 + b.seed) * 0.26 + clamp(b.vx * 0.12, -0.4, 0.4);
        const pitch = (b.kind === FLOWER ? 0.1 : 0.14) + Math.sin(clock * 0.37 + b.seed * 1.7) * 0.12;
        const s = b.mode === ROOTED ? 0 : b.size * (1 + b.near * 0.13 + b.wake * 0.06) * (b.kind === SEED ? 1.12 : 1);
        group.layer.set(i, compose(b.x, b.y, b.z, pitch, yaw, b.ang, s));
        group.soul.setXYZW(i, b.phase, b.seed, Math.min(1, b.wake * 0.8 + b.near * 0.7 + (b.kind === SEED ? seedCall : 0)), 0);
      });
      group.soul.needsUpdate = true;
    }
    const pulse = Math.pow(0.5 + 0.5 * Math.sin(clock * 1.5708), 2);
    halo.position.set(keepsake.x, keepsake.y, keepsake.z - 0.02); halo.material.opacity = 0.1 + 0.16 * pulse + seedCall * 0.2;
  }

  // ---------------------------------------------------------------- frame

  function update(frame) {
    const dt = clamp(frame.dt || 0, 0, 0.05), half = frame.half || 2;
    clock += dt; seedCall *= Math.exp(-dt * 0.9);
    reach = clamp(half * (frame.aspect || 1.89) - 0.3, 0.9, 3.15); fit = Math.min(1, reach / 2.95);

    for (let i = 0; i < RINGS; i += 1) { touches[i * 4 + 2] += dt; if (touches[i * 4 + 2] > 7.5) touches[i * 4 + 3] = 0; }
    readHand(frame, dt);
    if (frame.pressed) { if (grip.kind) letGo(); press(); }
    if (grip.kind) grip.time += dt;
    if (grip.kind && (frame.released || (!frame.down && !frame.pressed))) letGo();

    // Holding on open water or sky opens the round window, which then follows the hand like a lens.
    // — Claude Opus 5.6
    if (grip.kind === 'window') {
      pane.goal = clamp((grip.time - 0.2) * 1.2, 0, 1) * Math.min(0.92, half * 0.78);
      grip.pulse += dt; if (grip.pulse > 0.6 && pane.r > 0.3) { grip.pulse = 0; touch(hand.ox, 0, 0.45); }
    } else pane.goal = 0;
    pane.r = lerp(pane.r, pane.goal, easeTo(pane.goal > pane.r ? 6 : 10, dt)); if (pane.goal === 0 && pane.r < 0.006) pane.r = 0;
    if (grip.kind === 'window') { const k = easeTo(16, dt); pane.x = lerp(pane.x, hand.x, k); pane.y = lerp(pane.y, hand.y, k); }

    moveSun(dt, half);
    moveHeld(dt);
    moveThings(dt);
    if (zonePlay) moveBlooms(dt);
    leapNow(dt);
    moveFarBodies(dt);
    moveTrees(dt);
    movePetals(dt);
    moveDrops(dt);
    moveSalt(dt, clock <= dt);

    root.rotation.z = turn.angle;
    mirror.visible = pane.r > 0 || clock < 0.25;
    shared.uTime.value = clock;
    shared.uTurn.value.set(Math.cos(turn.angle), Math.sin(turn.angle));
    shared.uWindow.value.set(pane.x, pane.y, pane.r);
    const eye = frame.camera ? frame.camera.position : null, lag = 1 - 1 / sun.depth;
    const [sx, sy] = toOwn(sun.x + (eye ? eye.x * lag : 0), sun.y + (eye ? eye.y * lag : 0));
    shared.uSun.value.set(sx, sy, sun.swell, sun.depth);
    shared.uHours.value.set(smooth(-0.35, 0.25, sun.ownY), 1 - smooth(0, 0.55, sun.ownY), 1 - smooth(-0.3, 0.12, sun.ownY));
    sunBody.set(0, compose(sun.ownX * sun.depth, sun.ownY * sun.depth, 8 - 8 * sun.depth, 0, 0, 0, SUN_SIZE * sun.depth * (1 + sun.swell * 0.09)));

    // Aim the wand's light at whatever is actually in the hand. — Claude Opus 5.6
    if (grip.kind === 'sun') return beam.set(sun.x, sun.y, 0.2);
    if (grip.thing) {
      const c = Math.cos(turn.angle), s = Math.sin(turn.angle), b = grip.thing;
      return beam.set(b.x * c - b.y * s, b.x * s + b.y * c, b.z);
    }
    return undefined;
  }

  return { update };
}
