import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Kelp Sky. Ethan asked for places that feel like throwing open a window, where moving the hand
// already stirs things. The one law here is that wind can be drawn and that it stays. Every moving
// thing (kelp, roots, rain, stones, pollen, rays, islands) reads the same four sampled currents, so
// a consequence is never scripted for a particular gesture. — Claude Opus 5.6

const CURRENTS = 4;
const KNOTS = 26;
const TAPS = 6;
const ISLES = 5;
const STILL = 5;
const LEFT_FRAME = 6;
const RIGHT_FRAME = 7;
const LIP = 0.4;
const CLOUD_BASE = 0.92;
const TAU = Math.PI * 2;
const DROPS_PER_ISLE = 80;
const FLECKS = 260;
const STONES = 56;
const SHOAL = 24;
const BLOOM_SECONDS_PER_UNIT = 0.82;

const BEAST_SIZE = 4.5;
const BEAST_DEPTH = -4.1;
const BEAST_RISE = 4.8;
const BEAST_SPIN = 0.62;
const BEAST_RIDE = (3 * Math.PI) / BEAST_SPIN;
const BEAST_SINK = 5.4;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const put4 = (list, slot, a, b, c, d) => {
  list[slot * 4] = a;
  list[slot * 4 + 1] = b;
  list[slot * 4 + 2] = c;
  list[slot * 4 + 3] = d;
};

// Colours are written as sRGB hex for the eye and embedded in the shaders as linear numbers.
// — Claude Opus 5.6
const paint = (hex) => {
  const c = new T.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};
const unit = (x, y, z) => {
  const m = Math.hypot(x, y, z);
  return `vec3(${(x / m).toFixed(5)}, ${(y / m).toFixed(5)}, ${(z / m).toFixed(5)})`;
};

// ---------------------------------------------------------------------------------------------
// Shared shader pieces

// SUN is where the visible sun sits. KEY is a cheated modelling light from the same side: true
// backlight would leave every island front flat, so solids use KEY and thin leaves use SUN.
// In throughAir, haze thickens with distance and also when looking steeply down, so falling stones
// and the old ray dissolve into peach rather than meeting a floor. — Claude Opus 5.6
const LIGHT = `
  const vec3 SUN = ${unit(-2.85, -0.08, -8)};
  const vec3 KEY = ${unit(-0.74, 0.5, 0.1)};
  const vec3 SUNLIGHT = ${paint('#ffe2b6')};
  const vec3 AQUA_AIR = ${paint('#a5e0de')};
  const vec3 PEACH_AIR = ${paint('#ffb997')};
  uniform float uShade;

  vec3 skyBase(vec3 d) {
    float y = d.y;
    vec3 c = mix(${paint('#c98592')}, ${paint('#f0a08a')}, smoothstep(-0.62, -0.27, y));
    c = mix(c, ${paint('#ffc6a0')}, smoothstep(-0.27, -0.10, y));
    c = mix(c, ${paint('#fde4c6')}, smoothstep(-0.12, 0.0, y));
    c = mix(c, ${paint('#b4e5dc')}, smoothstep(-0.005, 0.072, y));
    c = mix(c, ${paint('#59cad0')}, smoothstep(0.055, 0.17, y));
    c = mix(c, ${paint('#27a7be')}, smoothstep(0.15, 0.36, y));
    c = mix(c, ${paint('#157ba2')}, smoothstep(0.34, 0.8, y));
    float s = max(dot(d, SUN), 0.0);
    return c + SUNLIGHT * (pow(s, 9.0) * 0.13 + pow(s, 70.0) * 0.30) * uShade;
  }

  vec3 daylight(vec3 n, float open) {
    float key = clamp((dot(n, KEY) + 0.30) / 1.30, 0.0, 1.0);
    vec3 air = mix(PEACH_AIR, AQUA_AIR, n.y * 0.5 + 0.5);
    return (air * 0.58 + SUNLIGHT * key * 1.32 * uShade) * open;
  }

  vec3 throughAir(vec3 c, vec3 w, float thick) {
    vec3 ray = w - cameraPosition;
    float span = length(ray);
    vec3 d = ray / span;
    float below = max(-0.17 - d.y, 0.0) * 9.0 * smoothstep(4.0, 9.0, span);
    float clear = exp(-max(span - 6.5, 0.0) * 0.058 - below);
    return mix(skyBase(d), c, mix(1.0, clear, thick));
  }

  vec3 softClip(vec3 c) {
    vec3 over = max(c - 0.72, 0.0);
    return min(c, 0.72) + 0.28 * (1.0 - exp(-over / 0.28));
  }
`;

// Wind lookup happens in the plane the hand draws on. Projecting every point there first means an S
// drawn on screen reads as the same S through leaves at any depth. — Claude Opus 5.6
const AIR = `
  #define CURRENTS ${CURRENTS}
  #define KNOTS ${KNOTS}
  #define TAPS ${TAPS}
  #define ISLES ${ISLES}
  uniform float uTime;
  uniform vec4 uWind[CURRENTS * KNOTS];
  uniform vec4 uCur[CURRENTS];
  uniform float uCount[CURRENTS];
  uniform vec4 uTap[TAPS];
  uniform vec4 uHand;
  uniform vec4 uHold;
  uniform vec4 uBeast;
  uniform vec4 uIsle[8];

  float sq(float v) { return v * v; }

  float depthOf(vec3 w) {
    return max(cameraPosition.z - w.z, 0.5) / cameraPosition.z;
  }

  vec2 toPlane(vec3 w) {
    return cameraPosition.xy + (w.xy - cameraPosition.xy) / depthOf(w);
  }

  vec3 fromPlane(vec2 p, float z) {
    float k = max(cameraPosition.z - z, 0.5) / cameraPosition.z;
    return vec3(cameraPosition.xy + (p - cameraPosition.xy) * k, z);
  }

  vec3 isleToWorld(vec3 p, float id) {
    vec4 isle = uIsle[int(id + 0.5)];
    float c = cos(isle.w);
    float s = sin(isle.w);
    return isle.xyz + vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
  }

  // xy: push, z: how strongly a drawn current is passing (with its travelling wave), w: amount
  vec4 windAt(vec2 p) {
    vec2 push = vec2(0.0);
    float sheen = 0.0;
    for (int c = 0; c < CURRENTS; c++) {
      vec4 cur = uCur[c];
      int knots = int(uCount[c] + 0.5);
      vec2 away = p - cur.xy;
      if (knots < 2 || dot(away, away) > cur.z * cur.z) continue;
      vec2 flow = vec2(0.0);
      float total = 0.00001;
      float along = 0.0;
      float closest = 9.0;
      for (int i = 0; i < KNOTS - 1; i++) {
        if (i >= knots - 1) break;
        vec4 a = uWind[c * KNOTS + i];
        vec4 b = uWind[c * KNOTS + i + 1];
        vec2 ab = b.xy - a.xy;
        float q = clamp(dot(p - a.xy, ab) / max(dot(ab, ab), 0.00001), 0.0, 1.0);
        vec2 d = p - a.xy - ab * q;
        float dd = dot(d, d);
        float e = exp(-dd * 16.0);
        flow += mix(a.zw, b.zw, q) * e;
        along += (float(i) + q) * e;
        total += e;
        closest = min(closest, dd);
      }
      flow /= total;
      along = along / total * cur.w;
      float grip = exp(-closest * 6.5);
      float wave = sin(along * 4.6 - uTime * 3.6);
      push += flow * grip * (1.0 + 0.30 * wave);
      sheen += length(flow) * grip * (0.64 + 0.36 * wave);
    }
    for (int i = 0; i < TAPS; i++) {
      vec4 tap = uTap[i];
      if (tap.w <= 0.0) continue;
      vec2 d = p - tap.xy;
      float r = length(d) + 0.0001;
      float ring = tap.z * 1.5;
      float band = exp(-sq((r - ring) / 0.24)) - 0.38 * exp(-sq((r - ring + 0.46) / 0.27));
      push += d / r * band * tap.w * exp(-tap.z * 1.05);
    }
    vec2 h = p - uHand.xy;
    float hover = exp(-dot(h, h) * 5.5);
    push += (uHand.zw + h * 1.35) * hover;
    vec2 o = p - uHold.xy;
    float whirl = exp(-dot(o, o) * 2.6) * uHold.z;
    push += (vec2(-o.y, o.x) * uHold.w * 2.3 - o * 0.9) * whirl;
    push.y += uHold.z * 0.85 * exp(-sq(o.x / 0.45)) * smoothstep(-0.1, 0.5, o.y) * exp(-max(o.y, 0.0) * 0.4);
    vec2 g = p - uBeast.xy;
    push += uBeast.zw * exp(-dot(g, g) * 0.17);
    push.x += 0.07 * sin(uTime * 0.55 + p.x * 0.9 + p.y * 0.7);
    push.y += 0.03 * sin(uTime * 0.41 - p.x * 1.3);
    float m = length(push);
    push /= 1.0 + m * 0.28;
    return vec4(push, sheen, m);
  }
`;

const STEM = `
  // stem: total height, height of this point, phase, how much it gives to the wind
  vec3 stemPoint(vec3 root, vec4 stem, out vec4 air) {
    float tall = max(stem.x, 0.001);
    float k = stem.y / tall;
    vec3 p = root;
    p.x += (sin(k * 5.2 + stem.z) - sin(stem.z)) * tall * 0.035;
    p.z += (cos(k * 4.3 + stem.z * 1.7) - cos(stem.z * 1.7)) * tall * 0.03;
    p.y += stem.y;
    p.x += sin(uTime * 0.42 - k * 4.0 + stem.z) * 0.02 * tall * k;
    air = windAt(toPlane(p));
    float deep = depthOf(p);
    float loose = (1.0 - exp(-1.7 * stem.y / deep)) * stem.w;
    p.xy += air.xy * 0.36 * deep * loose;
    return p;
  }
`;

const CURVE = `
  vec4 knotAt(int c, int i, int knots) {
    return uWind[c * KNOTS + clamp(i, 0, knots - 1)];
  }

  void curveAt(int c, int knots, float u, out vec2 p, out vec2 dir, out float power) {
    int i = int(floor(u));
    float f = u - floor(u);
    vec4 a = knotAt(c, i - 1, knots);
    vec4 b = knotAt(c, i, knots);
    vec4 d = knotAt(c, i + 1, knots);
    vec4 e = knotAt(c, i + 2, knots);
    vec2 k1 = d.xy - a.xy;
    vec2 k2 = 2.0 * a.xy - 5.0 * b.xy + 4.0 * d.xy - e.xy;
    vec2 k3 = 3.0 * b.xy - a.xy - 3.0 * d.xy + e.xy;
    p = 0.5 * (2.0 * b.xy + k1 * f + k2 * f * f + k3 * f * f * f);
    vec2 v = k1 + 2.0 * k2 * f + 3.0 * k3 * f * f;
    dir = v / (length(v) + 0.00001);
    power = length(mix(b.zw, d.zw, f));
  }
`;

const FLAP = `
  float flapAt(float x, float z, vec4 beat) {
    float a = abs(x) + 0.0001;
    return beat.y * pow(a, 1.7) * sin(beat.x - a * 1.5 - z * 0.8) + 0.07 * a * a;
  }
`;

// The same wing motion on the CPU, used to keep the seed seated on the old ray's back.
// — Claude Opus 5.6
const flapAt = (x, z, phase, amount) => {
  const a = Math.abs(x) + 0.0001;
  return amount * a ** 1.7 * Math.sin(phase - a * 1.5 - z * 0.8) + 0.07 * a * a;
};

// ---------------------------------------------------------------------------------------------
// Sky, cloud, stone

const SKY_VERTEX = `
  varying vec3 vWay;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWay = w.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// The cloud floor is a real plane met by each view ray, so it recedes correctly to the horizon and
// shows there is only more sky underneath when the header opens. — Claude Opus 5.6
const SKY_FRAGMENT = `
  ${LIGHT}
  uniform sampler2D uNoise;
  uniform float uTime;
  varying vec3 vWay;
  void main() {
    vec3 d = normalize(vWay);
    vec3 c = skyBase(d);

    vec2 ground = d.xz / max(-d.y, 0.012);
    vec2 q = ground * 0.15 + vec2(uTime * 0.0022, 0.0);
    vec4 broad = texture2D(uNoise, q);
    vec4 finer = texture2D(uNoise, q * 2.7 + 0.31);
    float mass = broad.b * 0.68 + finer.b * 0.32;
    vec2 slope = (broad.rg - 0.5) + (finer.rg - 0.5) * 0.5;
    float lit = clamp(0.52 + slope.x * 1.5 + slope.y * 0.9, 0.0, 1.0);
    float cover = smoothstep(0.43, 0.68, mass) * smoothstep(0.02, 0.12, -d.y);
    vec3 cloud = mix(${paint('#d99aa4')}, ${paint('#fff0dc')}, lit);
    cloud = mix(cloud, skyBase(d), 0.25);
    c = mix(c, cloud, cover * 0.66);

    vec2 roof = d.xz / max(d.y, 0.02);
    vec2 w = vec2(roof.x * 0.10 + roof.y * 0.045, roof.y * 0.021) + vec2(uTime * 0.0012, 0.0);
    float wisp = texture2D(uNoise, w).b * 0.65 + texture2D(uNoise, w * vec2(3.1, 2.2) + 0.4).b * 0.35;
    c = mix(c, vec3(1.0, 0.97, 0.92), smoothstep(0.50, 0.80, wisp) * smoothstep(0.05, 0.22, d.y) * 0.42);

    float s = dot(d, SUN);
    c += SUNLIGHT * smoothstep(0.99950, 0.99975, s) * 0.9;
    c += SUNLIGHT * pow(max(s, 0.0), 900.0) * 0.38;
    gl_FragColor = vec4(softClip(c), 1.0);
    #include <colorspace_fragment>
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    gl_FragColor.rgb += (grain - 0.5) / 255.0;
  }
`;

const CLOUD_VERTEX = `
  attribute vec4 aCard;
  attribute vec4 aLook;
  uniform float uTime;
  varying vec2 vUv;
  varying vec2 vKind;
  varying vec3 vWorld;
  void main() {
    vec3 w = aCard.xyz;
    w.x += sin(uTime * 0.021 + aLook.w) * aCard.w * 0.11 + position.x * aCard.w * 0.5;
    w.y += sin(uTime * 0.05 + aLook.w * 3.0) * aLook.x * 0.03 + position.y * aLook.x * 0.5;
    vUv = position.xy * 0.5 + 0.5;
    vKind = aLook.yz;
    vWorld = w;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`;

// The cloud number is rounded again per pixel, because interpolation can return 1.9999 and fetch the
// wrong cloud. The band darkens wherever a lifted island is raining. — Claude Opus 5.6
const CLOUD_FRAGMENT = `
  ${LIGHT}
  uniform sampler2D uPuffs;
  uniform sampler2D uNoise;
  uniform vec4 uRain[${ISLES}];
  varying vec2 vUv;
  varying vec2 vKind;
  varying vec3 vWorld;
  void main() {
    float pick = floor(vKind.x + 0.5);
    vec4 curl = texture2D(uNoise, vUv * vec2(1.5, 0.8) + pick * 0.37);
    vec2 at = clamp(vUv + (curl.rg - 0.5) * vec2(0.030, 0.050), 0.004, 0.996);
    vec2 cell = vec2(mod(pick, 2.0), floor(pick * 0.5 + 0.01));
    vec4 puff = texture2D(uPuffs, (cell + at) * 0.5);
    float curd = texture2D(uNoise, vUv * vec2(5.2, 2.6) + pick * 0.13).b - 0.5;
    float body = clamp(puff.a + curd * 1.5 * puff.a * (1.0 - puff.a), 0.0, 1.0);
    if (body < 0.004) discard;
    float lit = clamp(puff.r + curd * 0.20, 0.0, 1.0);
    vec3 c = mix(${paint('#dba3a6')}, ${paint('#fff4e3')}, lit);
    c = mix(c, PEACH_AIR, (1.0 - smoothstep(0.08, 0.45, at.y)) * 0.42);
    vec3 d = normalize(vWorld - cameraPosition);
    c += SUNLIGHT * (1.0 - puff.b) * pow(max(dot(d, SUN), 0.0), 10.0) * 0.42;
    float gloom = 0.0;
    for (int i = 0; i < ${ISLES}; i++) {
      float dx = (vWorld.x - uRain[i].x) / 0.95;
      gloom += uRain[i].w * exp(-dx * dx);
    }
    gloom = clamp(gloom, 0.0, 1.0) * step(-4.0, vWorld.z);
    c = mix(c, mix(${paint('#5f7488')}, ${paint('#b9c3c8')}, lit), gloom * 0.72);
    c = throughAir(c, vWorld, 0.5);
    gl_FragColor = vec4(softClip(c), body * mix(vKind.y, 0.96, gloom));
    #include <colorspace_fragment>
  }
`;

const LAND_VERTEX = `
  ${AIR}
  attribute vec4 aData;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec3 vSpot;
  varying vec3 vSpotFace;
  varying vec4 vData;
  void main() {
    mat4 body = modelMatrix;
    #ifdef USE_INSTANCING
      body = modelMatrix * instanceMatrix;
    #endif
    vec4 w = body * vec4(position, 1.0);
    if (aData.w > 0.01) {
      vec4 air = windAt(toPlane(w.xyz));
      float idle = sin(uTime * 0.7 + position.y * 4.0 + position.x * 3.0) * 0.03;
      w.xy += (air.xy * 0.24 + vec2(idle, 0.0)) * aData.w * depthOf(w.xyz);
    }
    vWorld = w.xyz;
    vFace = mat3(body) * normal;
    vSpot = position;
    vSpotFace = normal;
    vData = aData;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const LAND_FRAGMENT = `
  ${LIGHT}
  uniform sampler2D uNoise;
  uniform float uGrain;
  uniform float uBands;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec3 vSpot;
  varying vec3 vSpotFace;
  varying vec4 vData;
  void main() {
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 weight = pow(abs(normalize(vSpotFace + vec3(0.0001))), vec3(4.0));
    weight /= weight.x + weight.y + weight.z;
    vec3 q = vSpot * uGrain;
    vec4 sx = texture2D(uNoise, q.zy + 0.17);
    vec4 sy = texture2D(uNoise, q.xz + 0.53);
    vec4 sz = texture2D(uNoise, q.xy);
    float grain = dot(weight, vec3(sx.b, sy.b, sz.b));
    float chips = dot(weight, vec3(sx.a, sy.a, sz.a));
    vec3 dent = weight.x * vec3(0.0, sx.g - 0.5, sx.r - 0.5)
      + weight.y * vec3(sy.r - 0.5, 0.0, sy.g - 0.5)
      + weight.z * vec3(sz.r - 0.5, sz.g - 0.5, 0.0);

    float root = vData.z;
    float moss = smoothstep(0.36, 0.62, vData.x + (grain - 0.5) * 0.9) * (1.0 - root * 0.7);
    vec3 n = normalize(normalize(vFace) - dent * mix(2.3, 1.5, moss) * (1.0 - root * 0.7));

    float band = 0.5 + 0.5 * sin(vSpot.y * uBands + grain * 7.0 + vSpot.x * 2.0);
    vec3 stone = mix(${paint('#7f5d62')}, ${paint('#b98c68')}, smoothstep(0.2, 0.8, band));
    stone = mix(stone, ${paint('#e2c4a0')}, smoothstep(0.58, 0.9, grain) * 0.65);
    stone *= 0.70 + 0.42 * chips;
    vec3 green = mix(${paint('#3d5a2f')}, ${paint('#7e8f30')}, smoothstep(0.28, 0.7, grain));
    green = mix(green, ${paint('#c4bb55')}, smoothstep(0.55, 0.9, chips) * 0.5);
    vec3 skin = mix(stone, green, moss);
    skin = mix(skin, ${paint('#6e4c3a')}, root * (1.0 - moss));

    float open = vData.y * (0.72 + 0.30 * chips);
    vec3 c = skin * daylight(n, open);
    c += skin * PEACH_AIR * max(-n.y, 0.0) * 0.42 * open;
    float rim = pow(1.0 - max(dot(-view, n), 0.0), 3.0);
    c += SUNLIGHT * rim * clamp(dot(n, KEY) + 0.25, 0.0, 1.0) * mix(0.30, 0.46, moss) * uShade;
    c = throughAir(c, vWorld, 1.0);
    gl_FragColor = vec4(softClip(c), 1.0);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------------------------
// Kelp

const LEAF_VERTEX = `
  ${AIR}
  ${STEM}
  attribute vec4 aBall;
  attribute vec4 aRoot;
  attribute vec4 aStem;
  attribute vec4 aLeaf;
  attribute vec4 aTint;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec4 vLeaf;
  varying vec4 vTint;
  void main() {
    vec4 air;
    vec3 base = stemPoint(isleToWorld(aRoot.xyz, aRoot.w), aStem, air);
    float t = position.y;
    float side = position.x;
    float seed = aTint.w;
    float force = length(air.xy);
    float obey = smoothstep(0.06, 0.92, force) * aTint.z;
    vec3 rest = vec3(cos(aLeaf.x) * cos(aLeaf.y), sin(aLeaf.y), sin(aLeaf.x) * cos(aLeaf.y));
    vec3 stream = vec3(air.xy / (force + 0.0001), 0.22 * rest.z + 0.06);
    vec3 d0 = normalize(mix(rest, stream, obey * 0.6) + vec3(0.0, 0.0, 0.03));
    vec3 d1 = normalize(mix(rest + vec3(0.0, -0.30, 0.0), stream, obey) + vec3(0.0, 0.0, 0.07));

    float flutter = sin(t * 6.0 - uTime * 6.5 + seed * 21.0) * 0.10 * min(force, 1.4)
      + sin(t * 3.0 - uTime * 1.1 + seed * 9.0) * 0.045;
    vec3 spine = base + aLeaf.z * (d0 * (t - 0.5 * t * t) + d1 * (0.5 * t * t));
    vec3 along = normalize(mix(d0, d1, t));
    vec3 across = normalize(cross(along, vec3(0.35 * sin(seed * 17.0), 0.12, 1.0)) + vec3(0.001));
    vec3 raised = cross(across, along);
    float twist = (seed - 0.5) * 1.9 + t * 1.1 * sin(seed * 31.0) + flutter * 2.0;
    vec3 wide = across * cos(twist) + raised * sin(twist);
    vec3 face = raised * cos(twist) - across * sin(twist);
    float width = aLeaf.w * pow(max(sin(3.14159 * pow(t, 0.62)), 0.0), 0.8);
    float ruffle = sin(t * 17.0 + seed * 40.0 - uTime * 1.4) * 0.42;
    vec3 p = spine + wide * side * width
      + face * (width * abs(side) * (ruffle - 0.30) + flutter * aLeaf.z * t);
    vec3 n = normalize(face + wide * side * (0.34 - ruffle * 0.5));

    vec3 ball = aBall.xyz;
    float r = aLeaf.w * 0.72;
    vec3 pod = base + d0 * r * 1.5 + ball * r + d0 * dot(ball, d0) * r * 0.55;
    p = mix(p, pod, aBall.w);
    vFace = normalize(mix(n, ball, aBall.w));
    vLeaf = vec4(t, side, air.z, aBall.w);
    vTint = aTint;
    vWorld = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

// Wind turns the pale backs of the leaves, as it does on a hillside. That is what keeps a drawn S
// readable in the forest long after the hand has stopped. — Claude Opus 5.6
const LEAF_FRAGMENT = `
  ${LIGHT}
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec4 vLeaf;
  varying vec4 vTint;
  void main() {
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 n = normalize(vFace);
    if (dot(n, view) > 0.0) n = -n;
    float t = vLeaf.x;
    float side = abs(vLeaf.y);
    float sheen = clamp(vLeaf.z, 0.0, 1.25);
    float ball = vLeaf.w;
    float open = vTint.y;
    float rib = (1.0 - smoothstep(0.03, 0.18, side)) * (1.0 - ball);
    float vein = 0.5 + 0.5 * sin(t * 46.0 - side * 7.0);
    vec3 skin = mix(${paint('#62701f')}, ${paint('#c98a2c')}, clamp(vTint.x * 0.8 + t * 0.32, 0.0, 1.0));
    skin = mix(skin, ${paint('#2b4a2c')}, (1.0 - t) * 0.36 * (1.0 - ball));
    skin *= mix(1.0, 0.84 + 0.20 * vein, 1.0 - ball);
    skin = mix(skin, ${paint('#dcb860')}, rib * 0.35);
    skin = mix(skin, ${paint('#d58f34')}, ball * 0.8);
    skin = mix(skin, ${paint('#efe6ae')}, clamp(sheen, 0.0, 1.0) * 0.58 * (1.0 - ball * 0.7));

    vec3 c = skin * daylight(n, open);
    float through = 0.24 + 0.95 * pow(max(dot(view, SUN), 0.0), 5.0);
    vec3 glowing = mix(${paint('#f0c85e')}, skin, 0.45);
    c += glowing * through * (0.35 + 0.65 * abs(dot(n, KEY))) * open * uShade * (1.0 - rib * 0.5) * 0.55;
    vec3 halfway = normalize(KEY - view);
    c += SUNLIGHT * pow(max(dot(n, halfway), 0.0), 34.0) * (0.20 + ball * 0.35) * open * uShade;
    c = throughAir(c, vWorld, 1.0);
    gl_FragColor = vec4(softClip(c), 1.0);
    #include <colorspace_fragment>
  }
`;

const STIPE_VERTEX = `
  ${AIR}
  ${STEM}
  attribute vec4 aRoot;
  attribute vec4 aStem;
  attribute vec4 aTint;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec4 vLeaf;
  varying vec4 vTint;
  void main() {
    vec4 air;
    vec3 middle = stemPoint(isleToWorld(aRoot.xyz, aRoot.w), vec4(aStem.x, position.y * aStem.x, aStem.zw), air);
    vec3 around = vec3(position.x, 0.0, position.z);
    float girth = aTint.z * (1.0 - 0.72 * position.y) * (1.0 + 0.9 * exp(-position.y * 26.0));
    vec3 p = middle + around * girth;
    vFace = around;
    vLeaf = vec4(0.25 + position.y * 0.4, 0.6, air.z * 0.5, 0.0);
    vTint = aTint;
    vWorld = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

// ---------------------------------------------------------------------------------------------
// Flowers

// Each garden has one pollen colour. A stripe on a passing ray and the
// petals it opens use the same dye, even after the island moves. — GPT-6.3 Astra
const POLLEN_COLOUR = `
  vec3 pollenColour(float id) {
    if (id < 1.5) return ${paint('#ff5178')};
    if (id < 2.5) return ${paint('#54f8ed')};
    if (id < 3.5) return ${paint('#ffe65a')};
    if (id < 4.5) return ${paint('#be87ff')};
    return ${paint('#ff9752')};
  }
`;

const FLOWER_VERTEX = `
  ${AIR}
  uniform vec4 uPollination[ISLES];
  attribute vec4 aPart;
  attribute vec4 aRoot;
  attribute vec4 aBloom;
  attribute float aOpen;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec4 vPart;
  varying vec4 vMood;
  void main() {
    vec3 root = isleToWorld(aRoot.xyz, aRoot.w);
    vec4 air = windAt(toPlane(root));
    float open = aOpen;
    vec4 dye = uPollination[int(aRoot.w)];
    float age = uTime - dye.y - length(aRoot.xz - dye.zw) * ${BLOOM_SECONDS_PER_UNIT};
    float wave = step(0.5, dye.x) * smoothstep(0.0, 0.32, age) * (1.0 - smoothstep(0.65, 3.5, age));
    float size = aBloom.x * (0.32 + 0.68 * open + 0.20 * sin(open * 3.14159) + 0.66 * wave);
    vec3 axis = normalize(vec3(aBloom.z + air.x * 0.45, 1.0 + min(air.y, 0.0) * 0.4, aBloom.w));
    vec3 ea = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
    vec3 eb = cross(ea, axis);
    float along = aPart.x;
    float side = aPart.y;
    float ct = cos(aPart.z);
    float st = sin(aPart.z);
    vec3 dir = ea * ct + eb * st;
    vec3 lateral = eb * ct - ea * st;
    float stalk = size * 0.95;
    vec3 head = root + axis * stalk;
    vec3 p;
    vec3 n;
    if (aPart.w < 0.5) {
      float tilt = mix(0.10, 0.92, open) + along * mix(0.05, 0.52, open);
      p = head + (dir * sin(tilt) + axis * cos(tilt)) * along * size;
      float width = size * 0.40 * sin(3.14159 * (0.10 + along * 0.82));
      p += lateral * side * width + axis * side * side * size * 0.07;
      n = normalize(axis * sin(tilt) - dir * cos(tilt) - lateral * side * 0.35);
    } else if (aPart.w < 1.5) {
      p = head + axis * size * (0.20 - 0.13 * along) + dir * size * 0.13 * along;
      n = normalize(axis + dir * along * 0.9);
    } else {
      p = root + axis * along * stalk + dir * size * 0.045;
      n = dir;
    }
    vWorld = p;
    vFace = n;
    vPart = aPart;
    vMood = vec4(aBloom.y, open, dye.x, wave);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const FLOWER_FRAGMENT = `
  ${LIGHT}
  ${POLLEN_COLOUR}
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec4 vPart;
  varying vec4 vMood;
  void main() {
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 n = normalize(vFace);
    if (dot(n, view) > 0.0) n = -n;
    float mood = vMood.x;
    vec3 petal = mix(${paint('#ff7159')}, ${paint('#fff0dd')}, smoothstep(0.24, 0.30, mood));
    petal = mix(petal, ${paint('#df4c86')}, smoothstep(0.52, 0.58, mood));
    petal = mix(petal, ${paint('#9a80dd')}, smoothstep(0.80, 0.86, mood));
    vec3 throat = mix(${paint('#8c2348')}, ${paint('#ffd9b0')}, step(0.27, mood) * (1.0 - step(0.55, mood)));
    vec3 skin = mix(throat, petal, smoothstep(0.05, 0.45, vPart.x));
    skin = mix(skin, vec3(1.0, 0.94, 0.88), smoothstep(0.75, 1.0, vPart.x) * 0.35);
    skin *= 0.90 + 0.10 * cos(vPart.y * 9.0);
    float heart = step(0.5, vPart.w) * (1.0 - step(1.5, vPart.w));
    float stalk = step(1.5, vPart.w);
    skin = mix(skin, ${paint('#ffe9a8')}, heart);
    vec3 bud = ${paint('#a9b45a')};
    skin = mix(bud, skin, smoothstep(0.08, 0.55, vMood.y));
    skin = mix(skin, pollenColour(vMood.z) * 1.6, vMood.w * (1.0 - heart));
    skin = mix(skin, ${paint('#6d8235')}, stalk);
    vec3 c = skin * daylight(n, 1.0);
    c += skin * SUNLIGHT * (0.22 + 0.5 * abs(dot(n, KEY))) * 0.42 * uShade * (1.0 - stalk);
    c = throughAir(c, vWorld, 1.0);
    gl_FragColor = vec4(softClip(c), 1.0);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------------------------
// Rays, small and ancient

const RAY_VERTEX = `
  ${FLAP}
  #ifdef ANCIENT
    uniform vec4 uBeat;
  #else
    attribute vec4 aFlap;
  #endif
  attribute vec4 aData;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec3 vSpanWay;
  varying vec3 vNoseWay;
  varying vec3 vSpot;
  varying vec4 vData;
  varying float vMark;
  varying float vPollen;
  void main() {
    #ifdef ANCIENT
      vec4 beat = uBeat;
      mat4 body = modelMatrix;
    #else
      vec4 beat = aFlap;
      mat4 body = modelMatrix * instanceMatrix;
    #endif
    vec3 p = position;
    float rise = flapAt(p.x, p.z, beat);
    float fx = (flapAt(p.x + 0.02, p.z, beat) - flapAt(p.x - 0.02, p.z, beat)) / 0.04;
    float fz = (flapAt(p.x, p.z + 0.02, beat) - flapAt(p.x, p.z - 0.02, beat)) / 0.04;
    p.y += rise;
    float tail = aData.w;
    p.y += sin(beat.x * 0.6 - tail * 4.0) * 0.16 * tail * tail;
    p.x += sin(beat.x * 0.45 - tail * 3.2 + 1.0) * 0.15 * tail;
    vec3 n = normalize(vec3(normal.x - fx * normal.y, normal.y, normal.z - fz * normal.y) + vec3(0.00001));
    vec4 w = body * vec4(p, 1.0);
    vWorld = w.xyz;
    vFace = mat3(body) * n;
    vSpanWay = mat3(body) * vec3(1.0, 0.0, 0.0);
    vNoseWay = mat3(body) * vec3(0.0, 0.0, 1.0);
    vSpot = position;
    vData = aData;
    vMark = beat.z;
    vPollen = beat.w;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// The shoal is smooth and dappled with thin coral wing edges. The ancient one wears scars, shells and
// a travelling garden, with its bumps taken from the baked slopes. — Claude Opus 5.6
const RAY_FRAGMENT = `
  ${LIGHT}
  ${POLLEN_COLOUR}
  uniform sampler2D uNoise;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec3 vSpanWay;
  varying vec3 vNoseWay;
  varying vec3 vSpot;
  varying vec4 vData;
  varying float vMark;
  varying float vPollen;
  void main() {
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 n = normalize(vFace);
    float a = vData.x;
    float trailing = 1.0 - smoothstep(0.0, 0.20, vData.y);
    float top = smoothstep(-0.12, 0.22, vData.z);
    vec2 print = vec2(abs(vSpot.x), vSpot.z);
    float thin = clamp(max(smoothstep(0.35, 0.98, a), trailing) * (1.0 - vData.w), 0.0, 1.0);
    vec3 c;

    #ifdef ANCIENT
      vec4 broad = texture2D(uNoise, vec2(vSpot.x, vSpot.z) * 0.8 + 0.2);
      vec4 finer = texture2D(uNoise, vec2(vSpot.x, vSpot.z) * 3.1);
      vec2 dent = (broad.rg - 0.5) * 0.9 + (finer.rg - 0.5) * 0.9;
      n = normalize(n - normalize(vSpanWay) * dent.x - normalize(vNoseWay) * dent.y);
      vec3 back = mix(${paint('#2b4a58')}, ${paint('#5d7f83')}, smoothstep(0.30, 0.75, broad.b));
      back = mix(back, ${paint('#8d7f78')}, smoothstep(0.55, 0.85, finer.b) * 0.45);
      float scar = 1.0 - smoothstep(0.0, 0.035, abs(broad.b - 0.47 - a * 0.05));
      back = mix(back, ${paint('#c9c6b4')}, scar * 0.30);
      float shells = smoothstep(0.70, 0.80, finer.a) * smoothstep(0.42, 0.62, broad.a);
      back = mix(back, ${paint('#e6d8bb')}, shells * 0.7);
      float moss = smoothstep(0.50, 0.68, broad.b * 0.55 + finer.b * 0.25 + 0.42 * (1.0 - a * 1.5)) * top;
      vec3 green = mix(${paint('#3f5a2c')}, ${paint('#9ba043')}, smoothstep(0.25, 0.75, finer.b));
      back = mix(back, green, moss);
      float eye = length(print - vec2(0.145, 0.345));
    #else
      float dots = smoothstep(0.70, 0.79, texture2D(uNoise, print * 0.95 + vMark * 0.7).a);
      vec3 back = mix(${paint('#1d5f6e')}, ${paint('#3b4f74')}, vMark);
      back = mix(back, ${paint('#103a4a')}, exp(-a * a * 60.0) * 0.55);
      back = mix(back, ${paint('#ffe3c2')}, dots * 0.75 * smoothstep(0.06, 0.2, a));
      float stripe = smoothstep(0.14, 0.42, a) * (1.0 - smoothstep(0.64, 0.94, a));
      back = mix(back, pollenColour(vPollen) * (1.25 + dots), stripe * step(0.5, vPollen));
      float eye = length(print - vec2(0.15, 0.335));
    #endif

    vec3 belly = mix(${paint('#f7e8d4')}, ${paint('#e9b8a2')}, a * 0.6);
    vec3 skin = mix(belly, back, top);
    skin = mix(skin, ${paint('#f08a6c')}, thin * 0.52);
    c = skin * daylight(n, 1.0);
    float behind = 0.25 + 0.95 * pow(max(dot(view, SUN), 0.0), 4.0);
    c += ${paint('#ff9d7a')} * thin * behind * 0.42 * uShade;
    float rim = pow(1.0 - clamp(abs(dot(view, n)), 0.0, 1.0), 3.0);
    c += mix(AQUA_AIR, SUNLIGHT, clamp(dot(n, KEY) + 0.4, 0.0, 1.0)) * rim * 0.34;
    vec3 halfway = normalize(KEY - view);
    c += SUNLIGHT * pow(max(dot(n, halfway), 0.0), 40.0) * 0.22 * top * uShade;

    #ifdef ANCIENT
      float lid = 1.0 - smoothstep(0.030, 0.036, eye);
      float globe = 1.0 - smoothstep(0.020, 0.023, eye);
      float pupil = 1.0 - smoothstep(0.008, 0.012, eye);
      c = mix(c, c * 0.45, lid);
      c = mix(c, ${paint('#c98d5a')}, globe);
      c = mix(c, vec3(0.012, 0.02, 0.025), pupil);
      float wet = 1.0 - smoothstep(0.002, 0.005, length(print - vec2(0.139, 0.352)));
      c += vec3(0.8) * wet;
    #else
      c = mix(c, vec3(0.012, 0.02, 0.025), (1.0 - smoothstep(0.022, 0.032, eye)) * (1.0 - vData.w));
    #endif
    c = throughAir(c, vWorld, 1.0);
    gl_FragColor = vec4(softClip(c), 1.0);
    #include <colorspace_fragment>
  }
`;

const GARDEN_VERTEX = `
  ${FLAP}
  uniform vec4 uBeat;
  uniform float uTime;
  attribute vec4 aBall;
  attribute vec4 aSpot;
  attribute vec4 aBlade;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec4 vLeaf;
  varying vec4 vTint;
  void main() {
    float t = position.y;
    float side = position.x;
    vec3 base = aSpot.xyz;
    base.y += flapAt(base.x, base.z, uBeat) - 0.004;
    float lean = aBlade.z;
    float sway = sin(uTime * 1.3 - t * 3.0 + aSpot.w * 20.0) * 0.28;
    vec3 d0 = normalize(vec3(0.5 * sin(lean), 1.0, 0.35 * cos(lean)));
    vec3 d1 = normalize(vec3(0.35 * sin(lean) + sway, 0.38 + 0.3 * sway, -1.0));
    vec3 along = normalize(mix(d0, d1, t));
    vec3 across = normalize(cross(along, vec3(sin(aSpot.w * 40.0) * 0.6, 1.0, 0.45)) + vec3(0.001));
    float width = aBlade.y * pow(max(sin(3.14159 * pow(t, 0.6)), 0.0), 0.8);
    vec3 p = base + aBlade.x * (d0 * (t - 0.5 * t * t) + d1 * (0.5 * t * t)) + across * side * width;
    p = mix(p, base + d0 * aBlade.y * 1.2 + aBall.xyz * aBlade.y * 0.7, aBall.w);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    vFace = mat3(modelMatrix) * mix(cross(across, along), aBall.xyz, aBall.w);
    vLeaf = vec4(t, side, 0.12, aBall.w);
    vTint = vec4(aBlade.w, 0.95, 1.0, aSpot.w);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// ---------------------------------------------------------------------------------------------
// Things carried by the air

const RIBBON_VERTEX = `
  ${AIR}
  ${CURVE}
  attribute vec4 aLine;
  attribute vec4 aLook;
  varying vec2 vUv;
  varying float vPower;
  varying vec3 vWorld;
  void main() {
    int c = int(aLine.x + 0.5);
    int knots = int(uCount[c] + 0.5);
    vUv = position.xy;
    vPower = 0.0;
    vWorld = vec3(0.0);
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    if (knots > 1) {
      float gap = uCur[c].w;
      float total = float(knots - 1) * gap;
      float s = mod(aLine.y * 9.0 + uTime * aLook.w, 9.0) - position.y * aLine.w;
      vec2 at;
      vec2 dir;
      float power;
      curveAt(c, knots, clamp(s, 0.0, total) / gap, at, dir, power);
      vec2 across = vec2(-dir.y, dir.x);
      float lane = aLine.z * (0.21 + 0.06 * sin(s * 2.3 + aLook.z * 9.0));
      float taper = sin(3.14159 * position.y);
      at += across * (lane + position.x * aLook.x * taper);
      vec3 p = fromPlane(at, aLook.y);
      vPower = min(power, 1.2) * taper * smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(total - 0.35, total, s));
      vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }
  }
`;

const RIBBON_FRAGMENT = `
  ${LIGHT}
  varying vec2 vUv;
  varying float vPower;
  varying vec3 vWorld;
  void main() {
    float soft = 1.0 - vUv.x * vUv.x;
    vec3 c = mix(vec3(1.0, 0.98, 0.93), SUNLIGHT, 0.35);
    gl_FragColor = vec4(softClip(c), soft * soft * vPower * 0.46);
    #include <colorspace_fragment>
  }
`;

// Most pollen streams along the drawn currents. The rest drifts idly through the whole volume and
// still leans away from the hand. — Claude Opus 5.6
const POLLEN_VERTEX = `
  ${AIR}
  ${CURVE}
  attribute vec4 aLine;
  attribute vec4 aLook;
  varying vec2 vUv;
  varying vec4 vLook;
  void main() {
    int c = int(aLine.x + 0.5);
    vUv = position.xy;
    vec3 p;
    float alpha;
    if (c >= CURRENTS) {
      vec3 drift = vec3(uTime * 0.045, sin(uTime * 0.23 + aLook.z * 30.0) * 0.12, 0.0);
      vec3 seat = vec3(aLine.y, aLine.z, aLine.w) + drift;
      seat.x = mod(seat.x + 5.0, 10.0) - 5.0;
      vec4 air = windAt(toPlane(seat));
      seat.xy += air.xy * 0.30;
      p = seat;
      alpha = 0.75 * (1.0 - smoothstep(4.2, 5.0, abs(seat.x)));
    } else {
      int knots = int(uCount[c] + 0.5);
      p = vec3(0.0, -60.0, 0.0);
      alpha = 0.0;
      if (knots > 1) {
        float gap = uCur[c].w;
        float total = float(knots - 1) * gap;
        float s = mod(aLine.y * 9.0 + uTime * aLook.w, 9.0);
        vec2 at;
        vec2 dir;
        float power;
        curveAt(c, knots, clamp(s, 0.0, total) / gap, at, dir, power);
        float weave = aLine.z * 0.24 + 0.07 * sin(s * 3.1 + aLook.z * 40.0);
        at += vec2(-dir.y, dir.x) * weave;
        p = fromPlane(at, aLine.w);
        alpha = min(power, 1.0) * smoothstep(0.0, 0.2, s) * (1.0 - smoothstep(total - 0.25, total, s));
      }
    }
    vLook = vec4(alpha, aLook.z, 0.0, 0.0);
    vec4 v = viewMatrix * vec4(p, 1.0);
    v.xy += position.xy * aLook.x * step(0.01, alpha);
    gl_Position = projectionMatrix * v;
  }
`;

const FLECK_VERTEX = `
  attribute vec4 aFleck;
  attribute vec4 aLook;
  varying vec2 vUv;
  varying vec4 vLook;
  void main() {
    vUv = position.xy;
    vLook = vec4(aLook.x, aLook.z, aLook.w, 0.0);
    float c = cos(aLook.y);
    float s = sin(aLook.y);
    vec2 q = position.xy;
    if (aLook.w > 0.5) q.y *= 0.16 + 0.30 * abs(cos(aLook.y * 1.7));
    vec4 v = viewMatrix * vec4(aFleck.xyz, 1.0);
    v.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * aFleck.w;
    gl_Position = projectionMatrix * v;
  }
`;

const FLECK_FRAGMENT = `
  ${LIGHT}
  varying vec2 vUv;
  varying vec4 vLook;
  void main() {
    float r = length(vUv);
    float kind = vLook.z;
    float shape = 1.0 - smoothstep(0.55, 1.0, r);
    if (shape * vLook.x < 0.01) discard;
    float lit = 1.0 - smoothstep(0.0, 1.1, length(vUv - vec2(-0.35, 0.35)));
    vec3 grain = mix(${paint('#cf7a34')}, ${paint('#fff0c4')}, clamp(lit + vLook.y * 0.25, 0.0, 1.0));
    vec3 leaf = mix(${paint('#6a7424')}, ${paint('#d79b3e')}, vLook.y);
    vec3 petal = mix(${paint('#ff8268')}, ${paint('#ffe9dc')}, vLook.y);
    vec3 grit = mix(${paint('#a98468')}, ${paint('#ead3b4')}, lit);
    vec3 c = grain;
    c = mix(c, leaf * (0.8 + 0.4 * lit), step(0.5, kind));
    c = mix(c, petal, step(1.5, kind));
    c = mix(c, grit, step(2.5, kind));
    gl_FragColor = vec4(softClip(c), shape * vLook.x);
    #include <colorspace_fragment>
  }
`;

const RAIN_VERTEX = `
  ${AIR}
  uniform vec4 uRain[ISLES];
  uniform float uSpread[ISLES];
  uniform float uReach[ISLES];
  attribute vec4 aDrop;
  varying vec2 vUv;
  varying float vWet;
  varying vec3 vWorld;
  void main() {
    int cloud = int(aDrop.x + 0.5);
    vec4 from = uRain[cloud];
    float fall = fract(aDrop.w + uTime * 0.62);
    float turn = aDrop.y * 6.28318;
    float r = sqrt(aDrop.z) * uSpread[cloud];
    vec3 p = vec3(from.x + cos(turn) * r + 0.22 * fall, from.y - fall * 4.4, from.z * 0.4 + sin(turn) * r * 0.6);
    float wet = from.w * smoothstep(0.0, 0.05, fall) * (1.0 - smoothstep(0.75, 1.0, fall));
    for (int i = 0; i < ISLES; i++) {
      if (i == cloud) continue;
      vec4 isle = uIsle[i];
      vec2 d = (p.xz - isle.xz) / uReach[i];
      if (dot(d, d) < 1.0 && p.y < isle.y + 0.04 && isle.y < from.y) wet = 0.0;
    }
    vUv = position.xy;
    vWet = wet;
    vWorld = p;
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    if (wet > 0.01) {
      vec4 air = windAt(toPlane(p));
      p.xy += air.xy * 0.16;
      p += vec3(position.x * 0.0052 - position.y * 0.008, position.y * 0.10, 0.0);
      vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }
  }
`;

const RAIN_FRAGMENT = `
  ${LIGHT}
  varying vec2 vUv;
  varying float vWet;
  varying vec3 vWorld;
  void main() {
    vec3 d = normalize(vWorld - cameraPosition);
    vec3 c = mix(${paint('#dff3f1')}, ${paint('#fff1d2')}, pow(max(dot(d, SUN), 0.0), 3.0));
    float soft = (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y * vUv.y);
    gl_FragColor = vec4(softClip(c), soft * vWet * 0.72);
    #include <colorspace_fragment>
  }
`;

const SEED_VERTEX = `
  attribute vec4 aData;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec2 vRib;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vFace = mat3(modelMatrix) * normal;
    vRib = aData.xy;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const SEED_FRAGMENT = `
  ${LIGHT}
  uniform float uPulse;
  varying vec3 vWorld;
  varying vec3 vFace;
  varying vec2 vRib;
  void main() {
    vec3 view = normalize(vWorld - cameraPosition);
    vec3 n = normalize(vFace);
    float metal = smoothstep(0.35, 0.60, vRib.x);
    vec3 bounce = skyBase(reflect(view, n));
    vec3 bronze = ${paint('#5b3a22')} * daylight(n, 1.0) + bounce * ${paint('#5b3a22')} * 0.9;
    float core = 0.55 + 0.45 * max(dot(-view, n), 0.0);
    vec3 amber = ${paint('#ffb347')} * (0.55 + 0.75 * uPulse) * core + SUNLIGHT * pow(1.0 - max(dot(-view, n), 0.0), 4.0) * 0.3;
    vec3 c = throughAir(mix(amber, bronze, metal), vWorld, 0.7);
    gl_FragColor = vec4(softClip(c), 1.0);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------------------------
// Baked textures and geometry

function makeNoise(random) {
  const table = new Float32Array(4096);
  for (let i = 0; i < table.length; i++) table[i] = random();
  const corner = (x, y, z) =>
    table[((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 7) & 4095];
  const one = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const fx = smooth(0, 1, x - xi), fy = smooth(0, 1, y - yi), fz = smooth(0, 1, z - zi);
    const layer = (k) => mix(
      mix(corner(xi, yi, k), corner(xi + 1, yi, k), fx),
      mix(corner(xi, yi + 1, k), corner(xi + 1, yi + 1, k), fx), fy);
    return mix(layer(zi), layer(zi + 1), fz);
  };
  return (x, y, z) => one(x, y, z) * 0.6 + one(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.27 + one(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.13;
}

// One tileable texture serves stone, moss, cloud and skin: slopes in RG, height in B, cells in A.
// Storing the slopes avoids extra fetches for bump lighting. — Claude Opus 5.6
function bakeNoise(random) {
  const n = 256;
  const height = new Float32Array(n * n);
  let gain = 0.5;
  for (let f = 4; f <= 64; f *= 2) {
    const grid = new Float32Array(f * f);
    for (let i = 0; i < grid.length; i++) grid[i] = random();
    for (let y = 0; y < n; y++) {
      const v = (y / n) * f, y0 = Math.floor(v), fy = smooth(0, 1, v - y0), y1 = (y0 + 1) % f;
      for (let x = 0; x < n; x++) {
        const u = (x / n) * f, x0 = Math.floor(u), fx = smooth(0, 1, u - x0), x1 = (x0 + 1) % f;
        height[y * n + x] += gain * mix(
          mix(grid[y0 * f + x0], grid[y0 * f + x1], fx),
          mix(grid[y1 * f + x0], grid[y1 * f + x1], fx), fy);
      }
    }
    gain *= 0.55;
  }
  let low = Infinity, high = -Infinity;
  for (const h of height) { low = Math.min(low, h); high = Math.max(high, h); }
  for (let i = 0; i < height.length; i++) height[i] = (height[i] - low) / (high - low);

  const cells = 10;
  const jitter = new Float32Array(cells * cells * 2);
  for (let i = 0; i < jitter.length; i++) jitter[i] = 0.15 + random() * 0.7;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)];
      const dy = height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x];
      const u = (x / n) * cells, v = (y / n) * cells;
      const cx = Math.floor(u), cy = Math.floor(v);
      let near = 9;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const k = ((cy + oy + cells) % cells) * cells + ((cx + ox + cells) % cells);
          const ex = cx + ox + jitter[k * 2] - u, ey = cy + oy + jitter[k * 2 + 1] - v;
          near = Math.min(near, ex * ex + ey * ey);
        }
      }
      data[i * 4] = Math.round(clamp(0.5 + dx * 9, 0, 1) * 255);
      data[i * 4 + 1] = Math.round(clamp(0.5 + dy * 9, 0, 1) * 255);
      data[i * 4 + 2] = Math.round(height[i] * 255);
      data[i * 4 + 3] = Math.round(clamp(1 - Math.sqrt(near) * 1.05, 0, 1) * 255);
    }
  }
  const texture = new T.DataTexture(data, n, n, T.RGBAFormat, T.UnsignedByteType);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function blurred(source, w, h, radius) {
  const span = radius * 2 + 1;
  const across = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += source[y * w + clamp(k, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      across[y * w + x] = sum / span;
      sum += source[y * w + Math.min(w - 1, x + radius + 1)] - source[y * w + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += across[clamp(k, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / span;
      sum += across[Math.min(h - 1, y + radius + 1) * w + x] - across[Math.max(0, y - radius) * w + x];
    }
  }
  return out;
}

// Four cumulus, each heaped up from spheres on spheres and lit once from the sun's side. Baking the
// form gives real cauliflower shapes for one fetch, where live volume noise would cost far more and
// tend towards fog. — Claude Opus 5.6
function bakeClouds(random) {
  const w = 1024, h = 512, cw = 512, ch = 256, floor = 34;
  const depth = new Float32Array(w * h);
  const splat = (left, base, x, y, z, r) => {
    const y0 = Math.max(4, Math.floor(y - r)), y1 = Math.min(ch - 5, Math.ceil(y + r));
    const x0 = Math.max(6, Math.floor(x - r)), x1 = Math.min(cw - 7, Math.ceil(x + r));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dd = ((px - x) ** 2 + (py - y) ** 2) / (r * r);
        if (dd >= 1) continue;
        const i = (base + py) * w + left + px;
        depth[i] = Math.max(depth[i], z + r * Math.sqrt(1 - dd));
      }
    }
  };
  for (let cell = 0; cell < 4; cell++) {
    const left = (cell % 2) * cw, base = Math.floor(cell / 2) * ch;
    const lobes = 6 + cell, peak = -0.3 + 0.2 * cell;
    for (let k = 0; k < lobes; k++) {
      const u = ((k + 0.5) / lobes) * 2 - 1;
      const big = Math.max(0.05, 1 - (u - peak * 0.5) ** 2);
      const r = 21 + 38 * big * (0.7 + 0.5 * random());
      const x = cw / 2 + u * 165 + (random() - 0.5) * 16;
      const y = floor + r * 0.5 + big * 34 * random();
      splat(left, base, x, y, 0, r);
      for (let j = 0; j < 9; j++) {
        const a = -0.25 + (j + random()) * 0.4;
        const r1 = r * (0.3 + 0.24 * random());
        const x1 = x + Math.cos(a) * r * 0.82, y1 = y + Math.sin(a) * r * 0.82, z1 = r * 0.3 * random();
        splat(left, base, x1, y1, z1, r1);
        for (let m = 0; m < 4; m++) {
          const b = a + (random() - 0.5) * 2.6;
          splat(left, base, x1 + Math.cos(b) * r1 * 0.85, y1 + Math.sin(b) * r1 * 0.85,
            z1 + r1 * 0.35 * random(), r1 * (0.32 + 0.24 * random()));
        }
      }
    }
  }
  const form = blurred(depth, w, h, 1), hollow = blurred(depth, w, h, 12);
  const cover = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const up = y % ch;
    const sole = smooth(floor - 14, floor + 24, up);
    for (let x = 0; x < w; x++) cover[y * w + x] = smooth(0, 15, depth[y * w + x]) * sole;
  }
  const soft = blurred(cover, w, h, 2);
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let light = 0.72, thick = 0;
      if (form[i] > 0.5) {
        const nx = -(form[y * w + Math.min(w - 1, x + 1)] - form[y * w + Math.max(0, x - 1)]) * 0.5;
        const ny = -(form[Math.min(h - 1, y + 1) * w + x] - form[Math.max(0, y - 1) * w + x]) * 0.5;
        const facing = (nx * -0.62 + ny * 0.6 + 0.5) / Math.sqrt(nx * nx + ny * ny + 1);
        const raised = clamp(0.5 + (form[i] - hollow[i]) / 34, 0, 1);
        light = clamp((facing * 0.5 + 0.5) * 0.74 + raised * 0.26 + ((y % ch) - floor) / 900 - 0.06, 0, 1);
        thick = clamp(form[i] / 58, 0, 1);
      }
      data[i * 4] = Math.round(light * 255);
      data[i * 4 + 1] = 255;
      data[i * 4 + 2] = Math.round(thick * 255);
      data[i * 4 + 3] = Math.round(clamp(soft[i], 0, 1) * 255);
    }
  }
  const texture = new T.DataTexture(data, w, h, T.RGBAFormat, T.UnsignedByteType);
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const newBuild = () => ({ points: [], data: [], index: [] });

function vertex(build, x, y, z, a, b, c, d) {
  build.points.push(x, y, z);
  build.data.push(a, b, c, d);
  return build.points.length / 3 - 1;
}

function everywhere(geometry) {
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 60);
  return geometry;
}

function finish(build) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(build.points, 3));
  geometry.setAttribute('aData', new T.Float32BufferAttribute(build.data, 4));
  geometry.setIndex(build.index);
  geometry.computeVertexNormals();
  return everywhere(geometry);
}

// A closed skin of rings with single poles. Vertices are shared all the way round, so there is no
// seam and no facet. — Claude Opus 5.6
function addShell(build, rings, around, at) {
  const o = { x: 0, y: 0, z: 0, moss: 0, shade: 1 };
  const put = (v, turn) => {
    at(v, turn, o);
    return vertex(build, o.x, o.y, o.z, o.moss, o.shade, 0, 0);
  };
  const top = put(0, 0), first = top + 1;
  for (let r = 1; r < rings; r++) for (let a = 0; a < around; a++) put(r / rings, (a / around) * TAU);
  const foot = put(1, 0), last = first + (rings - 2) * around;
  for (let a = 0; a < around; a++) {
    const n = (a + 1) % around;
    build.index.push(top, first + n, first + a, foot, last + a, last + n);
    for (let r = 0; r < rings - 2; r++) {
      const A = first + r * around + a, C = first + r * around + n, B = A + around, D = C + around;
      build.index.push(A, C, B, C, D, B);
    }
  }
}

function addTube(build, points, radius, sides, data) {
  const d = new T.Vector3(), u = new T.Vector3(), v = new T.Vector3(), steady = new T.Vector3(0.88, 0.28, 0.38);
  const first = build.points.length / 3, count = points.length;
  for (let i = 0; i < count; i++) {
    const p = points[i], before = points[Math.max(0, i - 1)], after = points[Math.min(count - 1, i + 1)];
    const t = i / (count - 1), r = radius(t), extra = data(t);
    d.set(after[0] - before[0], after[1] - before[1], after[2] - before[2]).normalize();
    u.crossVectors(d, steady).normalize();
    v.crossVectors(d, u);
    for (let s = 0; s < sides; s++) {
      const c = Math.cos((s / sides) * TAU) * r, q = Math.sin((s / sides) * TAU) * r;
      vertex(build, p[0] + u.x * c + v.x * q, p[1] + u.y * c + v.y * q, p[2] + u.z * c + v.z * q, ...extra);
    }
    if (i === count - 1) break;
    for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides;
      const A = first + i * sides + s, C = first + i * sides + n, B = A + sides, D = C + sides;
      build.index.push(A, C, B, C, D, B);
    }
  }
}

function addRoot(build, start, turn, length, girth, steps, sides, range, moss) {
  let [x, y, z] = start;
  let dx = Math.cos(turn) * 0.7, dy = -0.35, dz = Math.sin(turn) * 0.6;
  const points = [[x, y, z]];
  for (let i = 0; i < steps; i++) {
    const m = Math.hypot(dx, dy, dz) || 1;
    x += (dx / m) * (length / steps);
    y += (dy / m) * (length / steps);
    z += (dz / m) * (length / steps);
    points.push([x, y, z]);
    dx = (dx / m) * 0.7 + range(-0.3, 0.3);
    dy = (dy / m) * 0.8 - 0.34;
    dz = (dz / m) * 0.7 + range(-0.24, 0.24);
  }
  addTube(build, points, (t) => girth * (1 - 0.86 * t), sides, (t) => [moss, 0.62 + 0.3 * t, 1, t * t]);
}

// An island's outline is a pure function of (ring, turn). Kelp, moss, flowers and roots all ask it
// where the ground is, so nothing planted ever floats off the surface. — Claude Opus 5.6
function islandForm(spec, noise, salt) {
  return (v, turn, out) => {
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const rim = spec.r * (1 + 0.1 * Math.sin(2 * turn + salt * 1.7) + 0.07 * Math.sin(3 * turn + salt * 2.9 + 1)
      + 0.045 * Math.sin(5 * turn + salt * 4.3 + 2));
    let radius;
    if (v <= LIP) {
      const k = v / LIP;
      const lump = noise(cs * k * 2.6 + salt * 7, 3.1, sn * k * 2.6 + salt * 3) - 0.5;
      radius = rim * k;
      out.y = spec.r * (0.25 * (1 - k ** 2.4) + lump * 0.24 * (1 - k ** 4));
      out.moss = 1;
      out.shade = clamp(0.88 + lump * 0.6, 0.55, 1);
    } else {
      const k = (v - LIP) / (1 - LIP);
      const belly = Math.sin(Math.PI * k);
      const crag = noise(cs * 2.3 + salt * 5, k * 3.4 + salt, sn * 2.3 - salt * 2) - 0.5;
      const spur = noise(cs * 1.5 - salt * 3, 9.7, sn * 1.5 + salt * 4) - 0.5;
      const lipSwell = 1 + 0.07 * Math.sin(Math.PI * Math.min(1, k / 0.2));
      radius = rim * Math.pow(Math.max(0, 1 - k), 0.68) * (1 + 0.62 * crag * belly) * lipSwell;
      out.y = -spec.drop * (k + 1.5 * spur * k * (1 - k));
      out.moss = 1 - smooth(0.02, 0.34, k + crag * 0.45);
      out.shade = clamp(1 - 0.46 * Math.exp(-(((k - 0.24) / 0.13) ** 2)) + crag * 0.45, 0.32, 1.05);
    }
    out.x = cs * radius;
    out.z = sn * radius * spec.deep;
  };
}

function leafGeometry(steps, across, pod) {
  const position = [], ball = [], index = [];
  for (let i = 0; i <= steps; i++) {
    for (let s = 0; s <= across; s++) {
      position.push((s / across) * 2 - 1, i / steps, 0);
      ball.push(0, 0, 0, 0);
      if (i < steps && s < across) {
        const A = i * (across + 1) + s, B = A + across + 1;
        index.push(A, A + 1, B, B, A + 1, B + 1);
      }
    }
  }
  if (pod) {
    const first = position.length / 3, rings = 4, around = 5;
    for (let r = 0; r <= rings; r++) {
      for (let a = 0; a < around; a++) {
        const p = (r / rings) * Math.PI, q = (a / around) * TAU;
        position.push(0, 0.02, 0);
        ball.push(Math.sin(p) * Math.cos(q), Math.cos(p), Math.sin(p) * Math.sin(q), 1);
        if (r === rings) continue;
        const n = (a + 1) % around, A = first + r * around + a, C = first + r * around + n;
        if (r > 0) index.push(A, C, A + around);
        if (r < rings - 1) index.push(C, C + around, A + around);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aBall', new T.Float32BufferAttribute(ball, 4));
  geometry.setIndex(index);
  return geometry;
}

function stipeGeometry(steps, sides) {
  const position = [], index = [];
  for (let i = 0; i <= steps; i++) {
    for (let s = 0; s < sides; s++) {
      position.push(Math.cos((s / sides) * TAU), i / steps, Math.sin((s / sides) * TAU));
      if (i === steps) continue;
      const n = (s + 1) % sides, A = i * sides + s, C = i * sides + n;
      index.push(A, A + sides, C, C, A + sides, C + sides);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

function quadGeometry(steps = 1, upright = false) {
  const position = [], index = [];
  for (let i = 0; i <= steps; i++) {
    const y = upright ? i / steps : (i / steps) * 2 - 1;
    position.push(-1, y, 0, 1, y, 0);
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

function flowerGeometry() {
  const part = [], position = [], index = [];
  const put = (along, side, turn, kind) => {
    part.push(along, side, turn, kind);
    position.push(side, along, 0);
    return part.length / 4 - 1;
  };
  for (let p = 0; p < 5; p++) {
    const turn = (p / 5) * TAU;
    for (let i = 0; i <= 3; i++) {
      for (let s = -1; s <= 1; s++) {
        const A = put(i / 3, s, turn, 0);
        if (i < 3 && s < 1) index.push(A, A + 1, A + 3, A + 3, A + 1, A + 4);
      }
    }
  }
  const middle = put(0, 0, 0, 1);
  for (let s = 0; s < 6; s++) put(1, 0, (s / 6) * TAU, 1);
  for (let s = 0; s < 6; s++) index.push(middle, middle + 1 + s, middle + 1 + ((s + 1) % 6));
  const foot = part.length / 4;
  for (let i = 0; i < 2; i++) for (let s = 0; s < 3; s++) put(i, 0, (s / 3) * TAU, 2);
  for (let s = 0; s < 3; s++) {
    const n = (s + 1) % 3;
    index.push(foot + s, foot + n, foot + 3 + s, foot + n, foot + 3 + n, foot + 3 + s);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aPart', new T.Float32BufferAttribute(part, 4));
  geometry.setIndex(index);
  return geometry;
}

// Shoal and ancient ray share one planform: broad swept wings, a thick shoulder, two curling lobes
// at the mouth and a long tail. The old one gets a frayed trailing edge. — Claude Opus 5.6
function wingPoint(u, ring, ancient, out) {
  const a = Math.abs(u);
  const front = 0.46 - 0.3 * a ** 1.5 - 0.42 * a ** 3 - 0.05 * Math.exp(-((a / 0.05) ** 2));
  let back = -0.44 + 0.5 * a - 0.32 * a ** 3;
  if (ancient) back += (0.018 * Math.sin(a * 41) + 0.014 * Math.sin(a * 23 + 1)) * smooth(0.08, 0.3, a) * (1 - a);
  const thick = 0.115 * (1 - a) ** 1.5 + 0.008 + 0.055 * Math.exp(-((a / 0.17) ** 2));
  const v = 0.5 + 0.5 * Math.cos(ring), top = Math.sin(ring);
  out.x = u;
  out.y = top * thick * (top > 0 ? 1 : 0.6) * (0.55 + 0.6 * v);
  out.z = mix(back, front, v);
  out.v = v;
  out.top = top;
  return out;
}

function rayGeometry(span, loop, ancient) {
  const build = newBuild(), o = {};
  for (let i = 0; i <= span; i++) {
    const u = ((i / span) * 2 - 1) * 0.975;
    for (let j = 0; j < loop; j++) {
      wingPoint(u, (j / loop) * TAU, ancient, o);
      const A = vertex(build, o.x, o.y, o.z, Math.abs(u), o.v, o.top, 0);
      if (i === span) continue;
      const C = A - j + ((j + 1) % loop), B = A + loop, D = C + loop;
      build.index.push(A, B, C, B, D, C);
    }
  }
  const tail = [], joints = ancient ? 26 : 9, tailLength = ancient ? 1.5 : 1.15;
  for (let i = 0; i <= joints; i++) tail.push([0, 0.012, -0.36 - (i / joints) * tailLength]);
  addTube(build, tail, (t) => 0.024 * (1 - t) ** 1.3 + 0.0025, ancient ? 8 : 4, (t) => [0.05, 0.6, 0.5, t]);
  for (const s of [-1, 1]) {
    addTube(build, [[0.105 * s, 0, 0.38], [0.135 * s, -0.004, 0.49], [0.14 * s, -0.02, 0.585], [0.105 * s, -0.04, 0.655]],
      (t) => 0.036 * (1 - t * t) + 0.004, ancient ? 8 : 4, () => [0.2, 0.7, 0.6, 0]);
  }
  return finish(build);
}

function seedGeometry() {
  const build = newBuild(), rings = 18, around = 48;
  addShell(build, rings, around, (v, turn, out) => {
    const rib = Math.pow(0.5 + 0.5 * Math.cos(turn * 6), 5);
    const r = 0.056 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(v, 1.55))), 0.86) * (1 + 0.13 * rib);
    out.x = Math.cos(turn) * r;
    out.y = 0.1 - v * 0.18;
    out.z = Math.sin(turn) * r;
    out.moss = v < 0.12 || v > 0.96 ? 1 : rib;
    out.shade = 1;
  });
  return finish(build);
}

function instanced(base, attributes) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(base.index.clone());
  for (const name of Object.keys(base.attributes)) geometry.setAttribute(name, base.attributes[name]);
  let count = 0;
  for (const [name, list] of Object.entries(attributes)) {
    const attribute = list.isBufferAttribute ? list : new T.InstancedBufferAttribute(new Float32Array(list), 4);
    geometry.setAttribute(name, attribute);
    count = attribute.count;
  }
  geometry.instanceCount = count;
  return everywhere(geometry);
}

// ---------------------------------------------------------------------------------------------

export function create({ scene, random, glow, zonePlay = true }) {
  const range = (a, b) => a + (b - a) * random();
  const noise = makeNoise(random);

  const field = {
    wind: new Float32Array(CURRENTS * KNOTS * 4),
    body: new Float32Array(CURRENTS * 4),
    count: new Float32Array(CURRENTS),
    taps: new Float32Array(TAPS * 4),
    isles: new Float32Array(8 * 4),
    rain: new Float32Array(ISLES * 4),
    spread: new Float32Array(ISLES),
    reach: new Float32Array(ISLES),
    pollination: new Float32Array(ISLES * 4),
  };
  const shared = {
    uTime: { value: 0 },
    uShade: { value: 1 },
    uNoise: { value: bakeNoise(random) },
    uWind: { value: field.wind },
    uCur: { value: field.body },
    uCount: { value: field.count },
    uTap: { value: field.taps },
    uHand: { value: new T.Vector4(0, 0, 0, 0) },
    uHold: { value: new T.Vector4(0, 0, 0, 1) },
    uBeast: { value: new T.Vector4(0, -30, 0, 0) },
    uIsle: { value: field.isles },
    uRain: { value: field.rain },
    uSpread: { value: field.spread },
    uReach: { value: field.reach },
    uPollination: { value: field.pollination },
    uBeat: { value: new T.Vector4(0, 0.15, 0, 0) },
    uPulse: { value: 0 },
  };
  const paintWith = (vertexShader, fragmentShader, { uniforms = {}, ...rest } = {}) =>
    new T.ShaderMaterial({ uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader, ...rest });
  const veil = { transparent: true, depthWrite: false };
  const add = (geometry, material, order = 0, parent = scene) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    parent.add(mesh);
    return mesh;
  };

  // --- Sky and clouds ---

  const dome = add(new T.SphereGeometry(52, 32, 20),
    paintWith(SKY_VERTEX, SKY_FRAGMENT, { side: T.BackSide, depthWrite: false }), 10);
  dome.position.set(0, 0, 8);

  // Far towers first, then the near band that lifted islands rise into. Order is back to front
  // because one draw cannot sort itself. The towers stay low: in the header strip their tops should
  // pass for pale banks behind a reef, and only the opened view gives the sky away. — Claude Opus 5.6
  const cards = { aCard: [], aLook: [] };
  const cloud = (x, y, z, width, height, cell, alpha) => {
    cards.aCard.push(x, y, z, width);
    cards.aLook.push(height, cell, alpha, range(0, TAU));
  };
  cloud(-14, -3.4, -37, 23, 11, 1, 0.95);
  cloud(12, -3.6, -36.5, 24, 13, 2, 0.97);
  cloud(1, 12.5, -36, 20, 6, 0, 0.6);
  cloud(-15, 9.5, -35.5, 18, 6, 3, 0.62);
  cloud(23, -5, -35, 20, 10, 3, 0.95);
  cloud(-2, -8, -33, 27, 10, 0, 0.92);
  cloud(12, -16, -31, 24, 11, 1, 0.9);
  cloud(-10, -17, -30, 22, 11, 2, 0.9);
  cloud(14, -9.5, -28, 20, 8, 2, 0.92);
  cloud(-13, -9.5, -26, 18, 7, 3, 0.9);
  cloud(7.6, -5.2, -20, 10, 4, 1, 0.9);
  cloud(-7.5, -5.7, -18, 9.5, 3.8, 0, 0.9);
  cloud(1.0, 1.95, -2.2, 3.9, 1.15, 2, 0.8);
  cloud(-3.1, 1.86, -2.0, 3.7, 1.1, 1, 0.82);
  cloud(3.6, 1.82, -1.9, 3.4, 1.05, 3, 0.82);
  cloud(-1.0, 1.9, -1.6, 3.2, 0.95, 0, 0.72);
  cloud(0.95, 1.78, 0.5, 2.1, 0.58, 1, 0.55);
  cloud(-2.0, 1.86, 0.62, 2.3, 0.6, 3, 0.5);
  add(instanced(quadGeometry(), cards), paintWith(CLOUD_VERTEX, CLOUD_FRAGMENT, {
    ...veil, uniforms: { uPuffs: { value: bakeClouds(random) } },
  }), 1);

  // --- Islands ---

  // The small island above the main one is deliberately easy to lift: one stroke beneath it brings
  // the first rain, which teaches the chain without a word. — Claude Opus 5.6
  const isles = [
    { x: -0.95, y: -0.42, z: 0, r: 0.92, deep: 0.76, drop: 1.0, lift: 1.62, mass: 3, rings: 44, around: 64, roots: 34, plants: 15, moss: 230, fringe: 78, flowers: 90, tall: [2.9, 4.9] },
    { x: 1.55, y: -0.12, z: -0.55, r: 0.56, deep: 0.8, drop: 0.68, lift: 1.42, mass: 1.4, rings: 30, around: 44, roots: 18, plants: 7, moss: 110, fringe: 46, flowers: 45, tall: [2.4, 3.8] },
    { x: 0.62, y: -1.12, z: 0.25, r: 0.35, deep: 0.88, drop: 0.46, lift: 2.45, mass: 0.7, rings: 26, around: 34, roots: 10, plants: 3, moss: 66, fringe: 30, flowers: 34, tall: [0.9, 1.7] },
    { x: -2.72, y: 0.36, z: -0.9, r: 0.42, deep: 0.86, drop: 0.54, lift: 1.25, mass: 0.9, rings: 26, around: 34, roots: 11, plants: 5, moss: 66, fringe: 32, flowers: 30, tall: [2.0, 3.4] },
    { x: 0.42, y: 0.62, z: -0.7, r: 0.33, deep: 0.86, drop: 0.43, lift: 0.9, mass: 0.6, rings: 26, around: 34, roots: 10, plants: 4, moss: 56, fringe: 30, flowers: 26, tall: [1.8, 3.0] },
  ];
  const land = paintWith(LAND_VERTEX, LAND_FRAGMENT, { uniforms: { uGrain: { value: 0.55 }, uBands: { value: 30 } } });
  const farLand = paintWith(LAND_VERTEX, LAND_FRAGMENT, { uniforms: { uGrain: { value: 0.2 }, uBands: { value: 8 } } });
  const looseLand = paintWith(LAND_VERTEX, LAND_FRAGMENT, { uniforms: { uGrain: { value: 0.22 }, uBands: { value: 3 } } });
  const at = { x: 0, y: 0, z: 0, moss: 0, shade: 1 };
  const pebble = (x, y, z, r, salt) => (v, turn, out) => {
    const cs = Math.cos(turn), sn = Math.sin(turn), p = v * Math.PI;
    const k = r * (0.75 + 0.6 * noise(cs * Math.sin(p) * 1.4 + salt, Math.cos(p) * 1.4, sn * Math.sin(p) * 1.4 + salt));
    out.x = x + cs * Math.sin(p) * k;
    out.y = y + Math.cos(p) * k * 0.8;
    out.z = z + sn * Math.sin(p) * k;
    out.moss = 0.55 - v * 0.9;
    out.shade = 0.9;
  };
  isles.forEach((isle, i) => {
    isle.form = islandForm(isle, noise, i * 1.31 + 0.7);
    const build = newBuild();
    addShell(build, isle.rings, isle.around, isle.form);
    for (let k = 0; k < isle.roots; k++) {
      const turn = range(0, TAU), v = range(LIP + 0.06, 0.9);
      isle.form(v, turn, at);
      addRoot(build, [at.x * 0.93, at.y + 0.02, at.z * 0.93], turn, isle.drop * range(0.3, 0.95),
        range(0.011, 0.026) * Math.sqrt(isle.r + 0.25), 9, 5, range, range(0, 0.55));
    }
    const loose = i === 0 ? 7 : 3;
    for (let k = 0; k < loose; k++) {
      const turn = range(0, TAU), reach = isle.r * range(0.75, 1.2);
      addShell(build, 6, 8, pebble(Math.cos(turn) * reach, -isle.drop * range(0.35, 1.15),
        Math.sin(turn) * reach * isle.deep, range(0.022, 0.06), k * 3.7 + i));
    }
    isle.mesh = add(finish(build), land);
    isle.home = { x: isle.x, y: isle.y };
    Object.assign(isle, { vx: 0, vy: 0, roll: 0, spin: 0, support: 0, slant: 0, pushX: 0, pushY: 0, soak: 0, calm: 0 });
    field.spread[i] = isle.r + 0.36;
    field.reach[i] = isle.r;
  });

  // --- Kelp, moss and distant islands ---

  const near = { aRoot: [], aStem: [], aLeaf: [], aTint: [] };
  const plain = { aRoot: [], aStem: [], aLeaf: [], aTint: [] };
  const stems = { aRoot: [], aStem: [], aTint: [] };

  const growKelp = (list, o) => {
    const phase = range(0, TAU);
    stems.aRoot.push(o.x, o.y, o.z, o.isle);
    stems.aStem.push(o.height, 0, phase, 1);
    stems.aTint.push(range(0.15, 0.55), o.shade * 0.92, o.girth, random());
    for (let j = 0; j < o.leaves; j++) {
      const k = 0.05 + (0.95 * (j + range(0.1, 0.9))) / o.leaves;
      const crown = smooth(0.86, 1, k);
      list.aRoot.push(o.x, o.y, o.z, o.isle);
      list.aStem.push(o.height, k * o.height, phase, 1);
      list.aLeaf.push((j % 2 ? 0 : Math.PI) + range(-0.65, 0.65), mix(range(0.1, 0.78), 1.2, crown),
        o.leaf * range(0.75, 1.25) * (1 - 0.35 * k), o.leaf * range(0.085, 0.118));
      const lit = Math.min(1, (k * o.height) / o.dusk);
      list.aTint.push(clamp(range(0, 0.72) + 0.18 * k, 0, 1), o.shade * (0.62 + 0.38 * lit) * range(0.84, 1.08), 1, random());
    }
  };
  const blade = (x, y, z, isle, turn, pitch, length, width, amber, shade, give) => {
    plain.aRoot.push(x, y, z, isle);
    plain.aStem.push(0, 0, 0, 0);
    plain.aLeaf.push(turn, pitch, length, width);
    plain.aTint.push(amber, shade, give, random());
  };

  isles.forEach((isle, i) => {
    for (let k = 0; k < isle.plants; k++) {
      const turn = (k / isle.plants) * TAU * 1.62 + range(-0.3, 0.3);
      isle.form(LIP * Math.sqrt((k + 0.4) / isle.plants) * 0.8, turn, at);
      const height = range(isle.tall[0], isle.tall[1]);
      growKelp(near, { x: at.x, y: at.y - 0.02, z: at.z, isle: i, height, leaves: Math.round(height * 6.1),
        leaf: i === 0 ? range(0.38, 0.5) : range(0.28, 0.38), girth: i === 0 ? 0.015 : 0.011, shade: 0.94, dusk: 1.1 });
    }
    for (let k = 0; k < isle.moss; k++) {
      const turn = range(0, TAU);
      isle.form(LIP * Math.sqrt(random()) * 1.04, turn, at);
      blade(at.x, at.y - 0.008, at.z, i, turn + range(-0.6, 0.6), range(0.7, 1.45), range(0.06, 0.17), range(0.007, 0.014),
        range(0, 0.4), range(0.7, 1), 0.6);
    }
    for (let k = 0; k < isle.fringe; k++) {
      const turn = range(0, TAU);
      isle.form(LIP + range(0, 0.07), turn, at);
      blade(at.x, at.y, at.z, i, turn, range(-1.45, -0.9), range(0.12, 0.44) * Math.sqrt(isle.r + 0.1), range(0.008, 0.018),
        range(0, 0.45), range(0.6, 0.95), 0.62);
    }
  });

  const horizon = [
    [3.7, -1.15, -7.6, 0.85], [-5.4, 1.5, -8.4, 0.8], [0.8, -2.7, -9.5, 1.05], [6.1, 1.9, -10.5, 1.2],
    [-2.4, -3.5, -12, 1.3], [2.1, 1.7, -13.5, 1.0], [-8.4, -1.5, -13, 1.7], [9.0, -2.8, -14.5, 1.9],
    [-4.5, 3.5, -17, 1.6], [4.6, -4.7, -18, 1.8], [0.3, 0.1, -21, 1.6], [12, 2.6, -21, 2.3],
    [-13, 1.9, -22, 2.5], [-6, -6.1, -23, 2.1], [7.4, 0.3, -26, 2.1],
  ];
  const distance = newBuild();
  horizon.forEach(([x, y, z, r], i) => {
    const form = islandForm({ r, deep: 0.8, drop: r * range(0.9, 1.35) }, noise, i * 2.17 + 11);
    addShell(distance, 14, 22, (v, turn, out) => {
      form(v, turn, out);
      out.x += x;
      out.y += y;
      out.z += z;
    });
    for (let k = 0; k < 5; k++) {
      const turn = range(0, TAU);
      form(range(0.5, 0.8), turn, at);
      addRoot(distance, [x + at.x * 0.9, y + at.y, z + at.z * 0.9], turn, r * range(0.5, 1.1), 0.03 * r, 4, 3, range, 0.3);
    }
    const plants = 3 + (i % 3);
    for (let k = 0; k < plants; k++) {
      const turn = (k / plants) * TAU + range(-0.4, 0.4);
      form(LIP * range(0.2, 0.75), turn, at);
      const height = r * range(4.6, 8.5);
      growKelp(plain, { x: x + at.x, y: y + at.y - 0.03, z: z + at.z, isle: STILL, height, leaves: 14,
        leaf: r * range(0.85, 1.1), girth: 0.026 * r, shade: 0.9, dusk: height * 0.3 });
    }
  });
  add(finish(distance), farLand);

  // Two dark clumps stand between us and everything else. They follow the window's edges, so they
  // frame both the header strip and the opened view. — Claude Opus 5.6
  const frameKelp = [[LEFT_FRAME, -0.02, 0], [LEFT_FRAME, -0.17, 0.35], [LEFT_FRAME, 0.15, -0.5],
    [RIGHT_FRAME, 0.05, 0], [RIGHT_FRAME, -0.12, -0.45], [RIGHT_FRAME, 0.2, 0.3]];
  for (const [isle, x, z] of frameKelp) {
    growKelp(near, { x, y: 0, z, isle, height: range(3.9, 4.7), leaves: 19, leaf: range(0.36, 0.46), girth: 0.013,
      shade: 0.2, dusk: 0.8 });
  }

  const podLeaf = leafGeometry(8, 2, true);
  add(instanced(podLeaf, near), paintWith(LEAF_VERTEX, LEAF_FRAGMENT, { side: T.DoubleSide }));
  add(instanced(leafGeometry(5, 1, false), plain), paintWith(LEAF_VERTEX, LEAF_FRAGMENT, { side: T.DoubleSide }));
  add(instanced(stipeGeometry(26, 3), stems), paintWith(STIPE_VERTEX, LEAF_FRAGMENT, { side: T.DoubleSide }));

  // --- Flowers: rain, the old ray and windborne pollen all leave open flowers behind. — Claude Opus 5.6, GPT-6.3 Astra

  const flowers = [];
  const beds = { aRoot: [], aBloom: [] };
  isles.forEach((isle, i) => {
    for (let k = 0; k < isle.flowers; k++) {
      const turn = random() < 0.74 ? range(0.12, Math.PI - 0.12) : range(Math.PI, TAU);
      const out = range(0.3, 1.04);
      isle.form(LIP * out, turn, at);
      beds.aRoot.push(at.x, at.y - 0.01, at.z, i);
      beds.aBloom.push(range(0.055, 0.105) * (i === 0 ? 1.12 : 0.92), random(), Math.cos(turn) * out * 0.7 + range(-0.2, 0.2),
        Math.sin(turn) * out * 0.85 + 0.25);
      const nursery = zonePlay && k < 5;
      flowers.push({ isle: i, x: at.x, y: at.y, z: at.z, dose: 0, need: range(0.5, 5.5),
        open: nursery ? 1 : 0, wake: nursery, arrival: Infinity });
    }
  });
  const openness = new T.InstancedBufferAttribute(new Float32Array(flowers.length), 1);
  flowers.forEach((f, i) => { openness.array[i] = f.open; });
  openness.setUsage(T.DynamicDrawUsage);
  add(instanced(flowerGeometry(), { ...beds, aOpen: openness }), paintWith(FLOWER_VERTEX, FLOWER_FRAGMENT, { side: T.DoubleSide }));

  // --- Wind made visible ---

  const ribbons = { aLine: [], aLook: [] }, motes = { aLine: [], aLook: [] };
  for (let c = 0; c < CURRENTS; c++) {
    for (let k = 0; k < 40; k++) {
      ribbons.aLine.push(c, (k + random()) / 40, range(-1, 1), range(0.5, 1.5));
      ribbons.aLook.push(range(0.004, 0.017), range(-0.3, 0.6), random(), range(1.25, 1.75));
    }
    for (let k = 0; k < 190; k++) {
      motes.aLine.push(c, random(), range(-1, 1), range(-0.4, 0.7));
      motes.aLook.push(range(0.006, 0.015), 0, random(), range(0.9, 1.7));
    }
  }
  for (let k = 0; k < 150; k++) {
    motes.aLine.push(CURRENTS, range(-5, 5), range(-2.6, 3.0), range(-3.2, 1.6));
    motes.aLook.push(range(0.006, 0.014), 0, random(), 0);
  }
  add(instanced(quadGeometry(22, true), ribbons), paintWith(RIBBON_VERTEX, RIBBON_FRAGMENT, { ...veil, side: T.DoubleSide }), 4);
  add(instanced(quadGeometry(), motes), paintWith(POLLEN_VERTEX, FLECK_FRAGMENT, veil), 5);

  const fleckAt = new T.InstancedBufferAttribute(new Float32Array(FLECKS * 4), 4);
  const fleckLook = new T.InstancedBufferAttribute(new Float32Array(FLECKS * 4), 4);
  fleckAt.setUsage(T.DynamicDrawUsage);
  fleckLook.setUsage(T.DynamicDrawUsage);
  add(instanced(quadGeometry(), { aFleck: fleckAt, aLook: fleckLook }), paintWith(FLECK_VERTEX, FLECK_FRAGMENT, veil), 6);
  const flecks = Array.from({ length: FLECKS }, () => ({ x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, size: 0, age: 1, life: 1, spin: 0, whirl: 0, tint: 0, kind: 0 }));
  let nextFleck = 0;

  const drops = [];
  for (let i = 0; i < ISLES; i++) for (let k = 0; k < DROPS_PER_ISLE; k++) drops.push(i, random(), random(), random());
  add(instanced(quadGeometry(), { aDrop: drops }), paintWith(RAIN_VERTEX, RAIN_FRAGMENT, { ...veil, side: T.DoubleSide }), 3);

  const rock = newBuild();
  addShell(rock, 7, 9, pebble(0, 0, 0, 1, 4.2));
  const stoneMesh = new T.InstancedMesh(finish(rock), looseLand, STONES);
  stoneMesh.frustumCulled = false;
  stoneMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(stoneMesh);
  const stones = Array.from({ length: STONES }, () => ({ on: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, size: 0, a: 0, b: 0, wa: 0, wb: 0 }));
  let nextStone = 0;

  // --- Rays ---

  const shoalGeometry = rayGeometry(18, 12, false);
  const beats = new T.InstancedBufferAttribute(new Float32Array(SHOAL * 4), 4);
  beats.setUsage(T.DynamicDrawUsage);
  shoalGeometry.setAttribute('aFlap', beats);
  const shoalMesh = new T.InstancedMesh(shoalGeometry, paintWith(RAY_VERTEX, RAY_FRAGMENT), SHOAL);
  shoalMesh.frustumCulled = false;
  shoalMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(shoalMesh);
  const shoal = Array.from({ length: SHOAL }, (_, i) => ({
    x: range(-2.6, 2.4), y: range(-0.2, 0.9), z: range(-1.4, 0.7), vx: range(0.3, 0.7), vy: 0, vz: 0,
    ax: 0, ay: 0, size: i % 6 === 5 ? range(0.12, 0.15) : range(0.2, 0.31), lag: range(0, 1.5), lane: range(-1, 1),
    depth: range(-0.4, 0.55), beat: range(0, TAU), effort: 0.25, mark: random(), ride: null, serial: 0, s: 0, rest: range(0, 1.2), again: false,
  }));

  const beastMesh = add(rayGeometry(72, 32, true), paintWith(RAY_VERTEX, RAY_FRAGMENT, { defines: { ANCIENT: '' } }));
  beastMesh.scale.setScalar(BEAST_SIZE);
  beastMesh.position.set(0, -60, -9);
  const garden = { aSpot: [], aBlade: [] };
  for (let k = 0; k < 170; k++) {
    const u = clamp((random() + random() + random() - 1.5) * 0.62, -0.7, 0.7);
    wingPoint(u, range(0.75, 2.6), true, at);
    garden.aSpot.push(at.x, at.y, at.z, random());
    const tuft = random() < 0.6;
    garden.aBlade.push(tuft ? range(0.03, 0.075) : range(0.1, 0.24), tuft ? range(0.003, 0.006) : range(0.006, 0.013), range(0, TAU), range(0, 0.75));
  }
  add(instanced(podLeaf, garden), paintWith(GARDEN_VERTEX, LEAF_FRAGMENT, { side: T.DoubleSide }), 0, beastMesh);
  const beast = { time: -1, cx: 0, cy: 0, rx: 1, ry: 1, turn: 1, presence: 0, px: 0, py: -30, dx: 0, dy: 1, shed: 0, blossom: 0 };

  // --- The seed ---

  const seedSpot = wingPoint(0.12, 1.25, true, {});
  const seedGroup = new T.Group();
  add(seedGeometry(), paintWith(SEED_VERTEX, SEED_FRAGMENT), 0, seedGroup);
  const seedHalo = glow('#ffb347', 0.4, 0.3);
  seedHalo.renderOrder = 7;
  seedHalo.frustumCulled = false;
  seedGroup.add(seedHalo);
  scene.add(seedGroup);
  isles[0].form(LIP * 0.86, 1.25, at);
  const seed = { state: 'back', x: 0, y: -60, z: -9, vx: 0, vy: 0, vz: 0, nestX: at.x, nestY: at.y + 0.07, nestZ: at.z };

  // -------------------------------------------------------------------------------------------
  // Wind you can draw

  let now = 0;
  let serial = 1;
  let quiet = 0;
  let nextBreeze = 0;
  let introduced = false;
  const hand = { known: false, x: 0, y: 0, vx: 0, vy: 0, busy: false };
  const hold = { x: 0, y: 0, power: 0, turn: 1 };
  const press = { on: false, x: 0, y: 0 };
  const pen = { current: null, x: 0, y: 0, byHand: true, stroke: 0, garden: -1 };
  const breath = { current: null, byHand: false, time: -1, kind: 0, stroke: -1 };
  const trail = { x: new Float32Array(220), y: new Float32Array(220), n: 0, closed: false };
  const air = { x: 0, y: 0 };
  const spot = { s: 0, d: 0, x: 0, y: 0, tx: 1, ty: 0, q: 0 };
  const taps = Array.from({ length: TAPS }, () => ({ x: 0, y: 0, age: 9, power: 0 }));
  let nextTap = 0;

  const currents = Array.from({ length: CURRENTS }, () => ({
    live: false, open: false, byHand: false, serial: 0, stroke: 0, n: 0, step: 0.14, last: 0, life: 17, gust: 1,
    fade: 1, dying: false, loop: -1, weight: 0, cx: 0, cy: 0, reach: 0,
    x: new Float32Array(KNOTS), y: new Float32Array(KNOTS), tx: new Float32Array(KNOTS), ty: new Float32Array(KNOTS),
    q: new Float32Array(KNOTS), born: new Float32Array(KNOTS), power: new Float32Array(KNOTS),
  }));

  function openCurrent(x, y, gust, owner) {
    let pick = null;
    for (const c of currents) if (!c.live) { pick = c; break; }
    if (!pick) {
      for (const c of currents) if (!c.open && (!pick || c.last < pick.last)) pick = c;
    }
    if (!pick) pick = currents[0];
    Object.assign(pick, { live: true, open: true, byHand: owner.byHand, serial: serial++, stroke: owner.stroke, n: 1, step: 0.14,
      last: now, life: 17, gust, fade: 1, dying: false, loop: -1, weight: 0, garden: owner.garden ?? -1, visited: 0 });
    pick.x[0] = x;
    pick.y[0] = y;
    pick.born[0] = now;
    pick.power[0] = gust;
    // Retire the oldest wind early to keep a slot free, so it fades instead of vanishing when the next
    // stroke begins. — Claude Opus 5.6
    let busy = 0, oldest = null;
    for (const c of currents) {
      if (!c.live || c.dying) continue;
      busy++;
      if (!c.open && (!oldest || c.last < oldest.last)) oldest = c;
    }
    if (busy >= CURRENTS && oldest) oldest.dying = true;
    return pick;
  }

  function closeCurrent(owner) {
    const c = owner.current;
    owner.current = null;
    if (!c) return;
    c.open = false;
    if (c.n < 2) c.live = false;
  }

  // Knots stay evenly spaced, so arc length is just an index. A long stroke first halves its detail,
  // then carries on in a fresh current. — Claude Opus 5.6
  function blowTo(owner, x, y) {
    for (let guard = 0; guard < 90; guard++) {
      const c = owner.current, end = c.n - 1;
      const dx = x - c.x[end], dy = y - c.y[end], gap = Math.hypot(dx, dy);
      if (gap < c.step) return;
      if (c.n === KNOTS) {
        if (c.step < 0.2) {
          const kept = Math.ceil(KNOTS / 2);
          for (let i = 0; i < kept; i++) {
            for (const list of [c.x, c.y, c.born, c.power]) list[i] = list[i * 2];
          }
          c.n = kept;
          c.step *= 2;
          if (c.loop >= 0) c.loop = c.loop >> 1;
        } else {
          const fromX = c.x[end], fromY = c.y[end], gust = c.gust;
          closeCurrent(owner);
          owner.current = openCurrent(fromX, fromY, gust, owner);
        }
        continue;
      }
      const i = c.n++;
      c.x[i] = c.x[end] + (dx / gap) * c.step;
      c.y[i] = c.y[end] + (dy / gap) * c.step;
      c.born[i] = now;
      c.power[i] = c.gust;
      c.last = now;
      if (owner.byHand) followTrail(c.x[i], c.y[i]);
    }
  }

  function followTrail(x, y) {
    if (trail.n === trail.x.length) {
      const cut = trail.n >> 1;
      trail.x.copyWithin(0, cut);
      trail.y.copyWithin(0, cut);
      trail.n -= cut;
    }
    trail.x[trail.n] = x;
    trail.y[trail.n++] = y;
    if (random() < 0.7) puffOfKelp(x, y, 1);
    lookForLoop(0.3, 0);
  }

  // A loop only has to come close to itself. The Wand is held in the air, so the gap that counts as
  // joined is generous, and wider still when the button is let go. — Claude Opus 5.6
  function lookForLoop(gap, onlyStart) {
    if (trail.closed) return;
    const n = trail.n, hx = trail.x[n - 1], hy = trail.y[n - 1];
    const limit = onlyStart ? Math.ceil(n * onlyStart) : n - 10;
    for (let j = 0; j < limit && j < n - 10; j++) {
      if (Math.hypot(trail.x[j] - hx, trail.y[j] - hy) > gap) continue;
      let area = 0, cx = 0, cy = 0;
      for (let k = j; k < n; k++) {
        const m = k + 1 < n ? k + 1 : j;
        area += trail.x[k] * trail.y[m] - trail.x[m] * trail.y[k];
        cx += trail.x[k];
        cy += trail.y[k];
      }
      area *= 0.5;
      if (Math.abs(area) < 0.2) continue;
      cx /= n - j;
      cy /= n - j;
      let radius = 0;
      for (let k = j; k < n; k++) radius += Math.hypot(trail.x[k] - cx, trail.y[k] - cy);
      trail.closed = true;
      joinLoop(cx, cy, radius / (n - j), Math.sign(area), hx, hy);
      return;
    }
  }

  function joinLoop(cx, cy, radius, turn, hx, hy) {
    for (const c of currents) {
      if (!c.live || !c.byHand || c.stroke !== pen.stroke) continue;
      c.life = 27;
      let best = 0.5;
      for (let i = 0; i < c.n - 6; i++) {
        const d = Math.hypot(c.x[i] - hx, c.y[i] - hy);
        if (c === pen.current && d < best) { best = d; c.loop = i; }
      }
    }
    ring(cx, cy, 1.15);
    for (let k = 0; k < 34; k++) {
      const a = range(0, TAU);
      spawnFleck(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, range(-0.3, 0.5), -Math.sin(a) * turn * 1.1, Math.cos(a) * turn * 1.1 + 0.3, 0,
        range(0.011, 0.024), range(2.2, 4.5), 0);
    }
    if (beast.time >= 0) return;
    const nearer = (8 - BEAST_DEPTH) / 8;
    Object.assign(beast, {
      time: 0, turn: turn || 1, shed: 0, blossom: 0,
      cx: clamp(cx, -1.6, 1.4) * nearer, cy: clamp(cy, -0.45, 0.55) * nearer,
      rx: clamp(radius * nearer * 1.1, 1.0, 2.1), ry: clamp(radius * nearer * 0.95, 0.8, 1.6),
    });
  }

  function updateCurrents(dt) {
    currents.forEach((c, slot) => {
      const o = slot * KNOTS * 4;
      field.count[slot] = c.live ? c.n : 0;
      if (!c.live) { c.weight = 0; return; }
      // Young knots relax into their neighbours, so a trembling stroke becomes something air would
      // really do. The newest knot is left alone, which keeps the wind exactly under the hand with
      // no lag. — Claude Opus 5.6
      for (let i = 1; i < c.n - 1; i++) {
        if (now - c.born[i] > 0.3) continue;
        c.x[i] += 0.18 * ((c.x[i - 1] + c.x[i + 1]) * 0.5 - c.x[i]);
        c.y[i] += 0.18 * ((c.y[i - 1] + c.y[i + 1]) * 0.5 - c.y[i]);
      }
      if (c.dying) c.fade = Math.max(0, c.fade - dt / 1.3);
      const age = now - c.last;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, weight = 0;
      for (let i = 0; i < c.n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(c.n - 1, i + 1);
        const tx = c.x[b] - c.x[a], ty = c.y[b] - c.y[a], m = Math.hypot(tx, ty) || 1;
        const grown = 1 - Math.exp(-(now - c.born[i]) * 5);
        const late = c.life + (3 * i) / c.n;
        const gone = 1 - smooth(late, late + 3.2, age);
        const ends = c.loop >= 0 ? 1 : Math.min(1, 0.35 + (i * c.step) / 0.3) * Math.min(1, 0.35 + ((c.n - 1 - i) * c.step) / 0.3);
        const q = c.n < 2 ? 0 : c.power[i] * grown * gone * c.fade * ends;
        c.tx[i] = tx / m;
        c.ty[i] = ty / m;
        c.q[i] = q;
        weight = Math.max(weight, q);
        x0 = Math.min(x0, c.x[i]); x1 = Math.max(x1, c.x[i]);
        y0 = Math.min(y0, c.y[i]); y1 = Math.max(y1, c.y[i]);
        field.wind[o + i * 4] = c.x[i];
        field.wind[o + i * 4 + 1] = c.y[i];
        field.wind[o + i * 4 + 2] = c.tx[i] * q;
        field.wind[o + i * 4 + 3] = c.ty[i] * q;
      }
      c.weight = weight;
      c.cx = (x0 + x1) / 2;
      c.cy = (y0 + y1) / 2;
      c.reach = Math.hypot(x1 - x0, y1 - y0) / 2 + 1.05;
      field.body[slot * 4] = c.cx;
      field.body[slot * 4 + 1] = c.cy;
      field.body[slot * 4 + 2] = c.reach;
      field.body[slot * 4 + 3] = c.step;
      if ((!c.open && age > c.life + 6.4) || c.fade <= 0) { c.live = false; field.count[slot] = 0; }
    });
  }

  function airAt(x, y) {
    air.x = 0;
    air.y = 0;
    for (const c of currents) {
      if (!c.live || c.weight < 0.02 || (x - c.cx) ** 2 + (y - c.cy) ** 2 > c.reach * c.reach) continue;
      let best = 9, k = 0;
      for (let i = 0; i < c.n; i++) {
        const d = (x - c.x[i]) ** 2 + (y - c.y[i]) ** 2;
        if (d < best) { best = d; k = i; }
      }
      const g = Math.exp(-6.5 * best) * c.q[k];
      air.x += c.tx[k] * g;
      air.y += c.ty[k] * g;
    }
    for (const tap of taps) {
      if (tap.power <= 0) continue;
      const dx = x - tap.x, dy = y - tap.y, r = Math.hypot(dx, dy) + 1e-4;
      const g = Math.exp(-(((r - tap.age * 1.5) / 0.24) ** 2)) * tap.power * Math.exp(-tap.age * 1.05);
      air.x += (dx / r) * g;
      air.y += (dy / r) * g;
    }
    if (hold.power > 0.02) {
      const dx = x - hold.x, dy = y - hold.y, g = Math.exp(-2.6 * (dx * dx + dy * dy)) * hold.power;
      air.x += (-dy * hold.turn * 2.3 - dx * 0.9) * g;
      air.y += (dx * hold.turn * 2.3 - dy * 0.9) * g + 0.5 * g;
    }
    const hx = x - hand.x, hy = y - hand.y, g = Math.exp(-5.5 * (hx * hx + hy * hy));
    air.x += (shared.uHand.value.z + hx) * g;
    air.y += (shared.uHand.value.w + hy) * g;
    return air;
  }

  function pointOn(c, s) {
    const u = clamp(s / c.step, 0, c.n - 1.0001), i = Math.floor(u), f = u - i, j = Math.min(c.n - 1, i + 1);
    spot.x = mix(c.x[i], c.x[j], f);
    spot.y = mix(c.y[i], c.y[j], f);
    spot.tx = mix(c.tx[i], c.tx[j], f);
    spot.ty = mix(c.ty[i], c.ty[j], f);
    spot.q = mix(c.q[i], c.q[j], f);
    return spot;
  }

  function nearestOn(c, x, y, from, to) {
    spot.d = 1e9;
    const a = clamp(Math.floor(from / c.step), 0, c.n - 1), b = clamp(Math.ceil(to / c.step), 0, c.n - 1);
    for (let i = a; i <= b; i++) {
      const d = Math.hypot(x - c.x[i], y - c.y[i]);
      if (d < spot.d) { spot.d = d; spot.s = i * c.step; }
    }
    return spot;
  }

  // -------------------------------------------------------------------------------------------
  // The hand

  function ring(x, y, power) {
    Object.assign(taps[nextTap], { x, y, age: 0, power });
    nextTap = (nextTap + 1) % TAPS;
  }

  function spawnFleck(x, y, z, vx, vy, vz, size, life, kind) {
    const f = flecks[nextFleck];
    nextFleck = (nextFleck + 1) % FLECKS;
    Object.assign(f, { x, y, z, vx, vy, vz, size, life, age: 0, kind, tint: random(), spin: range(0, TAU), whirl: range(-3, 3) });
  }

  function puffOfKelp(x, y, count) {
    for (let k = 0; k < count; k++) {
      spawnFleck(x + range(-0.12, 0.12), y + range(-0.12, 0.12), range(-0.3, 0.6), hand.vx * 0.12 + range(-0.2, 0.2), hand.vy * 0.12 + range(-0.1, 0.3), 0,
        range(0.014, 0.034), range(1.6, 3.6), random() < 0.6 ? 1 : 0);
    }
  }

  function burst(x, y) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * TAU + range(-0.1, 0.1), v = range(0.5, 1.5);
      spawnFleck(x, y, range(-0.2, 0.6), Math.cos(a) * v, Math.sin(a) * v + 0.15, 0, range(0.009, 0.022), range(1.4, 3.4), 0);
    }
    puffOfKelp(x, y, 5);
  }

  function spawnStone(x, y, z, vx, vy, size) {
    Object.assign(stones[nextStone], { on: true, x, y, z, vx, vy, size, a: range(0, TAU), b: range(0, TAU), wa: range(-3, 3), wb: range(-3, 3) });
    nextStone = (nextStone + 1) % STONES;
  }

  function shedStones(isle, x, y, count) {
    for (let k = 0; k < count; k++) {
      spawnStone(x + range(-0.08, 0.08), y + range(-0.08, 0.04), isle.z + range(-0.1, 0.35) * isle.r, isle.vx * 0.5 + range(-0.28, 0.28), range(-0.1, 0.35), range(0.014, 0.044));
      spawnFleck(x, y, isle.z + 0.3, range(-0.35, 0.35), range(-0.2, 0.3), 0, range(0.012, 0.03), range(0.8, 1.8), 3);
    }
  }

  function knockIsles(x, y) {
    for (const isle of isles) {
      const k = 8 / (8 - isle.z), ex = (x - isle.x * k) / (isle.r * 1.08), ey = (y - (isle.y - isle.drop * 0.34) * k) / (isle.drop * 0.66 + 0.1);
      if (ex * ex + ey * ey > 1.1) continue;
      const give = 1 / Math.sqrt(isle.mass);
      isle.vx -= ex * 0.42 * give;
      isle.vy += (ey < -0.1 ? 0.55 : -0.42) * give;
      isle.spin += (ey < 0 ? ex : -ex) * 0.5 * give;
      shedStones(isle, x / k, Math.min(y / k, isle.y - 0.04), 5);
    }
  }

  function startleShoal(x, y) {
    for (const r of shoal) {
      const k = 8 / (8 - r.z), dx = r.x * k - x, dy = r.y * k - y, d = Math.hypot(dx, dy) + 1e-3;
      if (d > 1.1) continue;
      const kick = 1.9 * (1 - d / 1.1);
      r.vx += (dx / d) * kick;
      r.vy += (dy / d) * kick;
      r.ride = null;
      r.rest = range(0.4, 1.0);
      r.effort = 0.42;
    }
  }

  function feelHand(frame, dt) {
    const x = clamp(frame.aim.x, -7, 7), y = clamp(frame.aim.y, -7, 7);
    if (!hand.known) Object.assign(hand, { known: true, x, y });
    const pace = dt > 1e-4 ? 1 / dt : 0, ease = 1 - Math.exp(-dt * 10);
    const moved = Math.hypot(x - hand.x, y - hand.y);
    hand.vx += (clamp((x - hand.x) * pace, -8, 8) - hand.vx) * ease;
    hand.vy += (clamp((y - hand.y) * pace, -8, 8) - hand.vy) * ease;
    hand.x = x;
    hand.y = y;
    hand.busy = moved > 0.002 || frame.down || frame.pressed;
    quiet = hand.busy ? 0 : quiet + dt;
    const speed = Math.hypot(hand.vx, hand.vy), carry = speed > 1e-3 ? Math.min(0.85, speed * 0.24) / speed : 0;
    shared.uHand.value.set(x, y, hand.vx * carry, hand.vy * carry);

    if (frame.pressed) {
      if (breath.current) closeCurrent(breath);
      breath.time = -1;
      introduced = true;
      Object.assign(press, { on: true, x, y });
      Object.assign(pen, { current: null, x, y, stroke: pen.stroke + 1 });
      if (zonePlay) {
        pen.garden = gardenAt(x, y);
        if (pen.garden >= 0) paintGarden(pen.garden, pen.garden, x);
      }
      trail.n = 0;
      trail.closed = false;
      ring(x, y, 0.95);
      burst(x, y);
      knockIsles(x, y);
      startleShoal(x, y);
    }
    let gathering = 0;
    if (press.on) {
      const gust = clamp(0.8 + speed * 0.1, 0.85, 1.25);
      // After a long pause mid-stroke, start afresh. Otherwise wind that had begun to fade would
      // spring back to full strength when the hand moved again. — Claude Opus 5.6
      if (pen.current && (!pen.current.live || now - pen.current.last > 6)) {
        if (pen.current.live) closeCurrent(pen);
        pen.current = null;
        press.x = pen.x;
        press.y = pen.y;
      }
      pen.x = x;
      pen.y = y;
      if (!pen.current && Math.hypot(x - press.x, y - press.y) > 0.1) {
        pen.current = openCurrent(press.x, press.y, gust, pen);
        if (!trail.n) followTrail(press.x, press.y);
      }
      if (pen.current) {
        pen.current.gust = gust;
        blowTo(pen, pen.x, pen.y);
      }
      if (frame.down && speed < 0.55 && frame.age > 0.28) gathering = 1;
      if (frame.released || (!frame.down && !frame.pressed)) {
        if (trail.n > 12) lookForLoop(0.58, 0.34);
        closeCurrent(pen);
        press.on = false;
        if (hold.power > 0.3) {
          ring(x, y, 0.6 + hold.power * 0.8);
          burst(x, y);
        }
      }
    }
    // Holding still winds up a thermal: it turns under the hand and lifts whatever floats above it.
    // — Claude Opus 5.6
    if (gathering && hold.power < 0.03) hold.turn = hand.x < 0 ? 1 : -1;
    hold.power += (gathering - hold.power) * (1 - Math.exp(-dt * (gathering ? 1.5 : 2.6)));
    hold.x += (x - hold.x) * (hold.power < 0.05 ? 1 : 1 - Math.exp(-dt * 5));
    hold.y += (y - hold.y) * (hold.power < 0.05 ? 1 : 1 - Math.exp(-dt * 5));
    shared.uHold.value.set(hold.x, hold.y, hold.power, hold.turn);
    if (hold.power > 0.25 && random() < dt * 22) {
      const a = range(0, TAU);
      spawnFleck(hold.x + Math.cos(a) * 0.5, hold.y + Math.sin(a) * 0.5, range(-0.2, 0.5), 0, 0.2, 0, range(0.01, 0.024), range(1.5, 3), random() < 0.35 ? 1 : 0);
    }
  }

  // The sky draws for itself: once on arrival as a demonstration, then after quiet spells. One of
  // its figures is a loop left unfinished, which invites a hand to complete it. — Claude Opus 5.6
  const breezes = [
    (p) => [-3.2 + p * 5.9, 0.16 + 0.48 * Math.sin(p * TAU * 1.05 + 0.3)],
    (p) => [-0.75 + p * 2.5, 0.0 + 0.07 * Math.sin(p * 7)],
    (p) => [0.25 + Math.cos(-2.4 + p * 5.1) * 0.95, 0.1 + Math.sin(-2.4 + p * 5.1) * 0.68],
    (p) => [-2.5 + p * 3.9, -1.62 + 0.12 * Math.sin(p * 5)],
  ];

  function breathe(dt) {
    if (breath.time < 0) {
      if (press.on) return;
      const first = !introduced && now > 1.1;
      if (first || (quiet > 15 && now > nextBreeze)) {
        if (introduced) breath.kind = (breath.kind + 1) % breezes.length;
        introduced = true;
        breath.time = 0;
        nextBreeze = now + range(21, 27);
        const [x, y] = breezes[breath.kind](0);
        breath.current = openCurrent(x, y, 0.95, breath);
      }
      return;
    }
    breath.time += dt;
    const p = Math.min(1, breath.time / 3.2);
    if (breath.current) {
      const [x, y] = breezes[breath.kind](p);
      blowTo(breath, x, y);
    }
    if (p >= 1) {
      closeCurrent(breath);
      breath.time = -1;
    }
  }

  // -------------------------------------------------------------------------------------------
  // Islands, rain, stones and flowers

  function weighIsles() {
    for (const isle of isles) {
      const k = 8 / (8 - isle.z), X = isle.x * k, Y = isle.y * k, R = isle.r * k * 1.2, sole = isle.drop * 0.4;
      let support = 0, slant = 0, pushX = 0, pushY = 0;
      for (const c of currents) {
        if (!c.live || c.weight < 0.03) continue;
        for (let i = 0; i < c.n; i++) {
          const dx = (c.x[i] - X) / R;
          if (Math.abs(dx) >= 1) continue;
          const below = Y - sole - c.y[i], q = c.q[i] * (c.step / R);
          if (below > -0.15 && below < 3.4) {
            const w = q * (1 - dx * dx) * (0.8 + 0.6 * c.ty[i]) * smooth(-0.15, 0.2, below) * (1 - smooth(2.4, 3.4, below));
            support += w;
            slant += w * dx;
          }
          const ey = (c.y[i] - (Y - isle.drop * 0.34)) / (isle.drop * 0.75);
          if (dx * dx + ey * ey < 1) {
            pushX += q * c.tx[i];
            pushY += q * c.ty[i];
          }
        }
      }
      if (hold.power > 0.05) {
        const dx = (hold.x - X) / R, below = Y - sole - hold.y;
        if (Math.abs(dx) < 1.2 && below > -0.15) {
          const w = hold.power * Math.max(0, 1 - dx * dx * 0.7) * smooth(-0.15, 0.2, below) * (1 - smooth(2.2, 3.4, below));
          support += w;
          slant += w * dx;
        }
      }
      if (beast.presence > 0.02) {
        const d = ((beast.px - X) ** 2 + (beast.py - Y) ** 2) * 0.17;
        pushX += beast.dx * 0.5 * beast.presence * Math.exp(-d);
        pushY += beast.dy * 0.7 * beast.presence * Math.exp(-d);
      }
      isle.support = support > 1 ? 1 + (1 - Math.exp(1 - support)) * 0.12 : support;
      isle.slant = clamp(slant, -1, 1);
      isle.pushX = clamp(pushX, -1.4, 1.4);
      isle.pushY = clamp(pushY, -1.4, 1.4);
    }
  }

  function moveIsles(dt) {
    isles.forEach((isle, i) => {
      const seat = isle.home.y + isle.lift * isle.support + 0.03 * Math.sin(now * 0.36 + i * 1.7);
      isle.vy += ((seat - isle.y) * 1.5 - isle.vy * 1.35 + (isle.pushY * 0.5) / isle.mass) * dt;
      isle.vx += ((isle.home.x - isle.x) * 0.9 - isle.vx * 1.1 + (isle.pushX * 1.1) / Math.sqrt(isle.mass)) * dt;
      const lean = isle.slant * 0.24 - isle.vx * 0.13 + 0.012 * Math.sin(now * 0.29 + i * 2.3);
      isle.spin += ((lean - isle.roll) * 3.2 - isle.spin * 1.9) * dt;
      isle.vx = clamp(isle.vx, -1.6, 1.6);
      isle.vy = clamp(isle.vy, -1.8, 1.8);
      isle.spin = clamp(isle.spin, -0.8, 0.8);
      isle.x += isle.vx * dt;
      isle.y += isle.vy * dt;
      isle.roll = clamp(isle.roll + isle.spin * dt, -0.26, 0.26);
      isle.calm -= dt;
    });
    for (let i = 0; i < ISLES; i++) {
      for (let j = i + 1; j < ISLES; j++) {
        const a = isles[i], b = isles[j];
        const wide = a.r + b.r, high = (a.drop + b.drop) * 0.52 + 0.12;
        const ex = (b.x - a.x) / wide, ey = (b.y - b.drop * 0.36 - (a.y - a.drop * 0.36)) / high;
        const m = Math.hypot(ex, ey) || 1e-3;
        if (m >= 1) continue;
        let nx = ex / wide, ny = ey / high;
        const n = Math.hypot(nx, ny) || 1;
        nx /= n;
        ny /= n;
        const share = b.mass / (a.mass + b.mass), gap = (1 - m) * Math.min(wide, high) * 0.35;
        a.x -= nx * gap * share;
        a.y -= ny * gap * share;
        b.x += nx * gap * (1 - share);
        b.y += ny * gap * (1 - share);
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing <= 0) continue;
        const kick = closing * 1.45;
        a.vx -= nx * kick * share;
        a.vy -= ny * kick * share;
        b.vx += nx * kick * (1 - share);
        b.vy += ny * kick * (1 - share);
        a.spin += nx * 0.12;
        b.spin -= nx * 0.12;
        if (closing > 0.07 && a.calm < 0 && b.calm < 0) {
          a.calm = b.calm = 0.7;
          const x = mix(a.x, b.x, a.r / wide), y = mix(a.y - a.drop * 0.3, b.y - b.drop * 0.3, 0.5);
          shedStones(a, x, y, 5);
          shedStones(b, x, y, 5);
        }
      }
    }
  }

  function settleIsles(dt) {
    isles.forEach((isle, i) => {
      isle.mesh.position.set(isle.x, isle.y, isle.z);
      isle.mesh.rotation.z = isle.roll;
      put4(field.isles, i, isle.x, isle.y, isle.z, isle.roll);
      const wet = isle.y > CLOUD_BASE ? 1 : 0;
      isle.soak += (wet - isle.soak) * (1 - Math.exp(-dt * (wet ? 1.3 : 0.45)));
      if (isle.soak < 0.004) isle.soak = 0;
      put4(field.rain, i, isle.x, isle.y - isle.drop * 0.3, isle.z, isle.soak);
    });
  }

  // Start a wind over a flowering island. The shoal must actually visit a
  // different garden before its buds open. The automatic breeze and a stroke
  // drawn across empty sky cannot sow anything. — GPT-6.3 Astra
  function gardenAt(x, y) {
    let nearest = -1, score = 1;
    for (let i = 0; i < ISLES; i++) {
      const b = isles[i], k = (8 - b.z) / 8;
      const d = ((x * k - b.x) / (b.r + 0.19)) ** 2 + ((y * k - b.y - 0.08) / 0.52) ** 2;
      if (d < score) { nearest = i; score = d; }
    }
    return nearest;
  }

  function paintGarden(i, source, x) {
    const bed = isles[i], across = clamp(x * (8 - bed.z) / 8 - bed.x, -bed.r, bed.r);
    put4(field.pollination, i, source + 1, now, across, 0);
    if (i === source) return;
    for (const f of flowers) {
      if (f.isle !== i || f.wake) continue;
      f.arrival = now + Math.hypot(f.x - across, f.z) * BLOOM_SECONDS_PER_UNIT;
    }
    bed.vy += 0.18 / bed.mass;
  }

  function carryPollen(r) {
    const c = r.ride;
    if (!c || c.garden < 0) return 0;
    const k = 8 / (8 - r.z), x = r.x * k, y = r.y * k;
    const here = gardenAt(x, y);
    if (here === c.garden) r.collected = c.serial;
    if (r.collected !== c.serial) return 0;
    if (here >= 0 && here !== c.garden && !(c.visited & (1 << here))) {
      c.visited |= 1 << here;
      paintGarden(here, c.garden, x);
    }
    return c.garden + 1;
  }

  function waterFlowers(dt) {
    let changed = false;
    flowers.forEach((f, i) => {
      if (f.open >= 1) return;
      if (!f.wake) {
        const bed = isles[f.isle], x = bed.x + f.x, y = bed.y + f.y;
        for (let k = 0; k < ISLES; k++) {
          const from = isles[k];
          if (k === f.isle || from.soak < 0.25 || from.y - from.drop * 0.3 < y) continue;
          if (Math.abs(x - from.x - 0.1) < field.spread[k]) f.dose += dt * from.soak;
        }
        if (f.dose > f.need || now >= f.arrival) {
          f.wake = true;
          if (random() < 0.5) spawnFleck(x, y + 0.1, bed.z + f.z, range(-0.2, 0.2), 0.3, 0, range(0.014, 0.026), range(2, 4), 2);
        }
        return;
      }
      f.open = Math.min(1, f.open + dt * 0.62);
      openness.array[i] = f.open * f.open * (3 - 2 * f.open);
      changed = true;
    });
    if (changed) openness.needsUpdate = true;
  }

  const pose = new T.Object3D();

  function moveStones(dt) {
    stones.forEach((s, i) => {
      if (s.on) {
        const k = 8 / (8 - s.z);
        airAt(s.x * k, s.y * k);
        s.vx += (air.x * 2.4 - s.vx * 0.35) * dt;
        s.vy += (-1.5 + air.y * 2.6 - s.vy * 0.3) * dt;
        const before = s.y;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        for (const isle of isles) {
          const ex = (s.x - isle.x) / isle.r, top = isle.y + isle.r * 0.2 * (1 - ex * ex);
          if (Math.abs(ex) < 0.95 && Math.abs(s.z - isle.z) < isle.r * 0.8 && before > top && s.y <= top) {
            s.y = top + 0.005;
            s.vy = Math.abs(s.vy) * 0.34;
            s.vx += ex * 0.55 + (ex >= 0 ? 0.12 : -0.12);
          }
        }
        s.a += s.wa * dt;
        s.b += s.wb * dt;
        if (s.y < -8.5) s.on = false;
      }
      pose.position.set(s.x, s.y, s.z);
      pose.rotation.set(s.a, s.b, 0);
      pose.scale.setScalar(s.on ? s.size : 0);
      pose.updateMatrix();
      pose.matrix.toArray(stoneMesh.instanceMatrix.array, i * 16);
    });
    stoneMesh.instanceMatrix.needsUpdate = true;
  }

  function moveFlecks(dt) {
    flecks.forEach((f, i) => {
      f.age += dt;
      const t = f.age / f.life, o = i * 4;
      if (t < 1) {
        const k = 8 / (8 - f.z);
        airAt(f.x * k, f.y * k);
        const drag = Math.min(1, dt * (f.kind === 3 ? 1.2 : 2.1));
        f.vx += (air.x * 1.5 + 0.05 - f.vx) * drag;
        f.vy += (air.y * 1.5 - (f.kind === 0 ? 0.02 : f.kind === 3 ? 0.35 : 0.13) - f.vy) * drag;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.z += f.vz * dt;
        f.spin += f.whirl * dt;
      }
      fleckAt.array[o] = f.x;
      fleckAt.array[o + 1] = f.y;
      fleckAt.array[o + 2] = f.z;
      fleckAt.array[o + 3] = t < 1 ? f.size : 0;
      fleckLook.array[o] = t < 1 ? smooth(0, 0.08, t) * (1 - smooth(0.6, 1, t)) : 0;
      fleckLook.array[o + 1] = f.spin;
      fleckLook.array[o + 2] = f.tint;
      fleckLook.array[o + 3] = f.kind;
    });
    fleckAt.needsUpdate = true;
    fleckLook.needsUpdate = true;
  }

  // -------------------------------------------------------------------------------------------
  // The ancient ray

  const ahead = new T.Vector3(), behind = new T.Vector3(), nose = new T.Vector3(), roof = new T.Vector3(), wing = new T.Vector3();
  const basis = new T.Matrix4();

  // Rise, one and a half turns, sink. The three pieces meet with matching speed, so the old animal
  // never appears to switch from one track to another. — Claude Opus 5.6
  function beastPath(t, out) {
    const { cx, cy, rx, ry, turn } = beast, start = turn > 0 ? 0 : Math.PI, side = Math.cos(start);
    if (t < BEAST_RISE) {
      const left = BEAST_RISE - t;
      return out.set(cx + side * rx + turn * 0.06 * left * left, cy - (BEAST_SPIN * ry * left + 0.17 * left * left), BEAST_DEPTH - 0.19 * left * left);
    }
    if (t < BEAST_RISE + BEAST_RIDE) {
      const swept = BEAST_SPIN * (t - BEAST_RISE), a = start + turn * swept;
      return out.set(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, BEAST_DEPTH + 0.2 * (1 - Math.cos(swept)));
    }
    const gone = t - BEAST_RISE - BEAST_RIDE;
    return out.set(cx - side * rx - turn * 0.06 * gone * gone, cy - (BEAST_SPIN * ry * gone + 0.2 * gone * gone), BEAST_DEPTH + 0.4 - 0.2 * gone * gone);
  }

  function moveBeast(dt) {
    const beat = shared.uBeat.value;
    beat.x += dt * 1.15;
    if (beast.time < 0) {
      beast.presence = 0;
      beastMesh.position.set(0, -60, -9);
      shared.uBeast.value.set(0, -30, 0, 0);
      shared.uShade.value += (1 - shared.uShade.value) * Math.min(1, dt * 2);
      return;
    }
    beast.time += dt;
    const t = beast.time, riding = BEAST_RISE + BEAST_RIDE;
    beastPath(t + 0.08, ahead);
    beastPath(t - 0.08, behind);
    nose.subVectors(ahead, behind).normalize();
    beastPath(t, beastMesh.position);
    const p = beastMesh.position, bank = smooth(BEAST_RISE - 1.6, BEAST_RISE + 1.2, t) * (1 - smooth(riding - 1, riding + 1.2, t));
    roof.set((beast.cx - p.x) * 0.13 * bank, 0.27 + (beast.cy - p.y) * 0.13 * bank, 0.96);
    wing.crossVectors(roof, nose).normalize();
    roof.crossVectors(nose, wing);
    basis.makeBasis(wing, roof, nose);
    beastMesh.quaternion.setFromRotationMatrix(basis);
    beat.y = 0.15 + 0.05 * (1 - bank);

    const k = 8 / (8 - p.z);
    beast.px = p.x * k;
    beast.py = p.y * k;
    beast.dx = nose.x;
    beast.dy = nose.y;
    beast.presence = smooth(-6.2, -2.6, p.y);
    shared.uBeast.value.set(beast.px, beast.py, nose.x * 0.5 * beast.presence, nose.y * 0.5 * beast.presence);
    // Its wing passes between us and the sun, and the whole place cools for a moment. — Claude Opus 5.6
    const cover = Math.exp(-((beast.px + 2.85) ** 2 + (beast.py + 0.08) ** 2) / 5.8) * beast.presence;
    shared.uShade.value += (1 - 0.46 * cover - shared.uShade.value) * Math.min(1, dt * 3);

    beast.shed += dt * beast.presence * 16;
    while (beast.shed > 1) {
      beast.shed--;
      const u = range(-3.2, 3.2);
      spawnFleck(p.x + wing.x * u + nose.x * range(-1.4, 0.6), p.y + wing.y * u + nose.y * range(-1.4, 0.6), p.z + 0.7, nose.x * 0.3, nose.y * 0.3 - 0.1, 0.32,
        range(0.018, 0.04), range(2.6, 5), random() < 0.7 ? 0 : 1);
    }
    // Pollen from its garden opens a scatter of buds, so the visit leaves something behind.
    // — Claude Opus 5.6
    beast.blossom += dt * beast.presence * 3.2;
    while (beast.blossom > 1) {
      beast.blossom--;
      flowers[Math.floor(random() * flowers.length) % flowers.length].wake = true;
    }
    if (t > riding + BEAST_SINK) beast.time = -1;
  }

  // -------------------------------------------------------------------------------------------
  // The shoal

  function chooseWind(r) {
    let best = null, score = 0.3, s = 0;
    const k = 8 / (8 - r.z);
    for (const c of currents) {
      if (!c.live || c.weight < 0.3 || (c.n - 1) * c.step < 0.55) continue;
      nearestOn(c, r.x * k, r.y * k, 0, 1e3);
      const value = c.weight * 1.6 + (c.byHand ? 0.7 : 0) - spot.d * 0.18 + 0.25 * Math.sin(r.lag * 40 + c.serial);
      if (value > score) {
        score = value;
        best = c;
        s = spot.s;
      }
    }
    if (!best) return;
    r.ride = best;
    r.serial = best.serial;
    r.s = best.loop < 0 && (r.again || s > (best.n - 1) * best.step * 0.6) ? 0 : s;
    r.again = false;
  }

  function steerShoal(dt) {
    const reply = 1 - Math.exp(-dt * 4.4), settle = 1 - Math.exp(-dt * 5);
    for (let i = 0; i < SHOAL; i++) {
      const r = shoal[i], k = 8 / (8 - r.z);
      r.rest -= dt;
      if (r.ride && (!r.ride.live || r.ride.serial !== r.serial || r.ride.weight < 0.14)) r.ride = null;
      if (!r.ride && r.rest <= 0) {
        chooseWind(r);
        r.rest = 0.35;
      }
      let gx, gy, gz, pace;
      if (r.ride) {
        const c = r.ride, length = (c.n - 1) * c.step;
        nearestOn(c, r.x * k, r.y * k, r.s - 0.2, r.s + 0.75);
        const gap = spot.d;
        if (gap < 0.75) r.s = Math.max(r.s, spot.s);
        if (r.s >= length - 0.2 && !c.open) {
          if (c.loop >= 0) r.s = c.loop * c.step;
          else {
            // Carried off the end of the wind, they wheel round behind and join the start again.
            // — Claude Opus 5.6
            r.ride = null;
            r.rest = range(0.3, 1.1);
            r.again = true;
          }
        }
        pointOn(c, r.s + 0.42);
        const lane = r.lane * 0.2 + 0.05 * Math.sin(now * 1.3 + r.lag * 9);
        gx = (spot.x - spot.ty * lane) / k;
        gy = (spot.y + spot.tx * lane) / k;
        gz = gap > 0.9 ? -0.9 : r.depth;
        pace = 1.05 + 0.75 * Math.min(1.2, spot.q) + (gap > 0.7 ? 0.45 : 0);
      } else if (beast.presence > 0.25) {
        gx = beast.px + Math.cos(r.lag * 7 + now * 0.2) * 1.5;
        gy = beast.py + Math.sin(r.lag * 11) * 0.8;
        gz = -1.7 + r.depth * 0.5;
        pace = 1.35;
      } else {
        const a = now * 0.15 + r.lag;
        gx = -0.1 + Math.sin(a) * 2.35;
        gy = 0.32 + Math.sin(now * 0.21 + r.lag * 1.6) * 0.55 + r.lane * 0.2;
        gz = -0.45 + Math.cos(a) * 1.15 + r.depth * 0.4;
        pace = 0.72;
      }
      let dx = gx - r.x, dy = gy - r.y, dz = gz - r.z;
      const d = Math.hypot(dx, dy, dz) || 1, stride = pace * Math.min(1, 0.35 + d * 1.4);
      dx = (dx / d) * stride;
      dy = (dy / d) * stride;
      dz = (dz / d) * stride;
      for (let j = 0; j < SHOAL; j++) {
        if (j === i) continue;
        const o = shoal[j], ox = r.x - o.x, oy = r.y - o.y, oz = r.z - o.z, room = 0.34, m2 = ox * ox + oy * oy + oz * oz;
        if (m2 > room * room || m2 < 1e-8) continue;
        const m = Math.sqrt(m2), push = ((room - m) / room) * 1.1;
        dx += (ox / m) * push;
        dy += (oy / m) * push;
        dz += (oz / m) * push * 1.2;
      }
      for (const isle of isles) {
        if (Math.abs(r.z - isle.z) > isle.r * isle.deep + 0.18) continue;
        const ex = (r.x - isle.x) / (isle.r + 0.16), ey = (r.y - (isle.y - isle.drop * 0.34)) / (isle.drop * 0.62 + 0.2);
        const m = Math.hypot(ex, ey) || 1e-3;
        if (m > 1.1) continue;
        dx += (ex / m) * (1.1 - m) * 7;
        dy += (ey / m) * (1.1 - m) * 7;
        dz += (r.z > isle.z ? 1 : -1) * (1.1 - m) * 3;
      }
      const wx = r.vx, wy = r.vy;
      r.vx += (dx - r.vx) * reply;
      r.vy += (dy - r.vy) * reply;
      r.vz += (dz - r.vz) * reply;
      const speed = Math.hypot(r.vx, r.vy, r.vz) || 1e-3, limit = Math.min(1, 2.7 / speed);
      r.vx *= limit;
      r.vy *= limit;
      r.vz *= limit;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z = clamp(r.z + r.vz * dt, -2.6, 1.3);
      if (dt > 1e-4) {
        r.ax += (clamp((r.vx - wx) / dt, -5, 5) - r.ax) * settle;
        r.ay += (clamp((r.vy - wy) / dt, -5, 5) - r.ay) * settle;
      }
      // Gliding on wind needs few strokes. Rowing through still air needs more. — Claude Opus 5.6
      const effort = r.ride ? 0.13 + 0.1 * Math.max(0, Math.sin(now * 0.8 + r.lag * 8)) : 0.3;
      r.effort += (effort - r.effort) * Math.min(1, dt * 1.8);
      r.beat += dt * (r.ride ? 3.6 : 4.8) * (0.35 / (r.size + 0.12));

      // They always roll their backs towards us, because a ray seen edge-on is only a line.
      // — Claude Opus 5.6
      nose.set(r.vx, r.vy, r.vz * 0.6);
      if (nose.lengthSq() < 1e-5) nose.set(1, 0, 0);
      nose.normalize();
      roof.set(r.ax * 0.2, 0.6 + r.ay * 0.1, 0.8);
      wing.crossVectors(roof, nose);
      if (wing.lengthSq() < 1e-5) wing.set(1, 0, 0);
      wing.normalize();
      roof.crossVectors(nose, wing);
      basis.makeBasis(wing.multiplyScalar(r.size), roof.multiplyScalar(r.size), nose.multiplyScalar(r.size));
      basis.setPosition(r.x, r.y, r.z);
      basis.toArray(shoalMesh.instanceMatrix.array, i * 16);
      put4(beats.array, i, r.beat, r.effort, r.mark, zonePlay ? carryPollen(r) : 0);
    }
    shoalMesh.instanceMatrix.needsUpdate = true;
    beats.needsUpdate = true;
  }

  // -------------------------------------------------------------------------------------------
  // The seed rides among the moss until a hand loosens it, then comes to rest in the main garden and
  // stays there for the visit. — Claude Opus 5.6

  const seedAt = new T.Vector3();

  function moveSeed(dt) {
    const pulse = Math.pow(0.5 + 0.5 * Math.sin((now * TAU) / 4), 3);
    shared.uPulse.value = pulse;
    seedHalo.material.opacity = 0.14 + 0.26 * pulse;
    if (seed.state === 'back') {
      const beat = shared.uBeat.value;
      beastMesh.updateMatrix();
      seedAt.set(seedSpot.x, seedSpot.y + flapAt(seedSpot.x, seedSpot.z, beat.x, beat.y) + 0.012, seedSpot.z).applyMatrix4(beastMesh.matrix);
      const k = 8 / (8 - seedAt.z), reach = Math.hypot(hand.x - seedAt.x * k, hand.y - seedAt.y * k);
      seed.vx = beast.dx * 0.5;
      seed.vy = beast.dy * 0.5 + 0.3;
      seed.vz = 0.5;
      if (beast.presence > 0.5 && reach < 0.42 && (press.on || Math.hypot(hand.vx, hand.vy) > 0.8)) {
        seed.state = 'air';
        for (let q = 0; q < 12; q++) spawnFleck(seedAt.x, seedAt.y, seedAt.z + 0.2, range(-0.5, 0.5), range(-0.3, 0.7), 0.3, range(0.012, 0.028), range(1.5, 3), 0);
      }
      seed.x = seedAt.x;
      seed.y = seedAt.y;
      seed.z = seedAt.z;
      seedGroup.quaternion.copy(beastMesh.quaternion);
      seedGroup.rotateX(-1.1);
    } else {
      const isle = isles[0], c = Math.cos(isle.roll), s = Math.sin(isle.roll);
      const hx = isle.x + seed.nestX * c - seed.nestY * s, hy = isle.y + seed.nestX * s + seed.nestY * c, hz = isle.z + seed.nestZ;
      if (seed.state === 'air') {
        const k = 8 / (8 - seed.z);
        airAt(seed.x * k, seed.y * k);
        const far = Math.hypot(hx - seed.x, hy - seed.y, hz - seed.z), pull = 0.42 + 1.4 * Math.exp(-far * 1.6);
        seed.vx += ((hx - seed.x) * pull + air.x * 0.7 - seed.vx * 1.15) * dt;
        seed.vy += ((hy + 0.35 * Math.min(1, far) - seed.y) * pull + air.y * 0.7 - seed.vy * 1.15) * dt;
        seed.vz += ((hz - seed.z) * (pull + 0.4) - seed.vz * 1.3) * dt;
        seed.x += seed.vx * dt;
        seed.y += seed.vy * dt;
        seed.z += seed.vz * dt;
        seedGroup.rotation.set(0.3 * Math.sin(now * 0.7), now * 0.6, 0.35 * Math.sin(now * 0.9));
        if (far < 0.05 && Math.hypot(seed.vx, seed.vy) < 0.25) seed.state = 'home';
      } else {
        seed.x = hx;
        seed.y = hy;
        seed.z = hz;
        seedGroup.rotation.set(0.16, 0.4, -0.2 + isle.roll);
      }
    }
    seedGroup.position.set(seed.x, seed.y, seed.z);
  }

  // -------------------------------------------------------------------------------------------

  function frameEdges(frame) {
    const half = Number.isFinite(frame.half) ? frame.half : 2;
    const wide = half * (Number.isFinite(frame.aspect) ? frame.aspect : 1.89);
    const z = 3.6, k = (8 - z) / 8, foot = -half * k - 0.25;
    put4(field.isles, LEFT_FRAME, -wide * k, foot, z, 0);
    put4(field.isles, RIGHT_FRAME, wide * k, foot, z, 0);
  }

  function ageTaps(dt) {
    taps.forEach((tap, i) => {
      if (tap.power > 0) {
        tap.age += dt;
        if (tap.age > 4) tap.power = 0;
      }
      put4(field.taps, i, tap.x, tap.y, tap.age, tap.power);
    });
  }

  function update(frame) {
    const dt = clamp(frame.dt || 0, 0, 0.05);
    now += dt;
    shared.uTime.value = now;
    frameEdges(frame);
    ageTaps(dt);
    feelHand(frame, dt);
    breathe(dt);
    updateCurrents(dt);
    weighIsles();
    const steps = Math.max(1, Math.ceil(dt / 0.0171));
    for (let i = 0; i < steps; i++) moveIsles(dt / steps);
    settleIsles(dt);
    waterFlowers(dt);
    moveBeast(dt);
    moveStones(dt);
    moveFlecks(dt);
    steerShoal(dt);
    moveSeed(dt);
  }

  return { update };
}
