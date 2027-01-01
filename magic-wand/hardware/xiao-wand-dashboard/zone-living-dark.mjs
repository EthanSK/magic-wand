import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Ethan's intent: your light costs you theirs. The lamp shows the animals' real
// bodies but silences them; letting go is what makes the sea answer. Everything
// here is geometry with its own crisp light pattern, never soft round blobs.
// — Claude Opus 5.6

const TAU = Math.PI * 2;
// One speed for every signal, shared with the shaders, so rock, worms and far
// lights are lit by the same front the animals pass along. It is slow on purpose:
// the wave has to be something the eye can follow. — Claude Opus 5.6
const SIGNAL_SPEED = 1.9;
const CHAIN_SPEED = 3.4;
const REACTION = 0.07;
const WAVES = 6;
const PLUME_NODES = 14;
const FLOOR_Y = -2.6;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (a, b, amount) => a + (b - a) * amount;
const ease = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const approach = (value, target, rate, dt) => target + (value - target) * Math.exp(-rate * dt);

function lattice(x, y, z) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const near = mix(
    mix(lattice(xi, yi, zi), lattice(xi + 1, yi, zi), u),
    mix(lattice(xi, yi + 1, zi), lattice(xi + 1, yi + 1, zi), u), v);
  const far = mix(
    mix(lattice(xi, yi, zi + 1), lattice(xi + 1, yi, zi + 1), u),
    mix(lattice(xi, yi + 1, zi + 1), lattice(xi + 1, yi + 1, zi + 1), u), v);
  return mix(near, far, w);
}

// ---------------------------------------------------------------- shared water

const WATER = /* glsl */`
#define LD_SPEED ${SIGNAL_SPEED.toFixed(2)}
uniform float uTime;
uniform float uLamp;
uniform float uAdapt;
uniform vec3 uLampPos;
uniform vec4 uWave[${WAVES}];

float ldHash(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

// Value noise with its exact slope, so relief is lit without blocky derivatives.
vec4 ldNoiseD(vec3 x) {
  vec3 i = floor(x), w = fract(x);
  vec3 u = w * w * w * (w * (w * 6. - 15.) + 10.);
  vec3 du = 30. * w * w * (w * (w - 2.) + 1.);
  float a = ldHash(i), b = ldHash(i + vec3(1., 0., 0.));
  float c = ldHash(i + vec3(0., 1., 0.)), d = ldHash(i + vec3(1., 1., 0.));
  float e = ldHash(i + vec3(0., 0., 1.)), f = ldHash(i + vec3(1., 0., 1.));
  float g = ldHash(i + vec3(0., 1., 1.)), h = ldHash(i + vec3(1., 1., 1.));
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d;
  float k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  return vec4(
    a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(
      k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
      k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
      k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}

float ldBell(float x, float width) { x /= width; return exp(-x * x); }

// The passing front as seen by everything that only listens: rock, worms, coral
// and the far lights. Depth counts for less so the deep still answers in time.
float ldWaveAt(vec3 w) {
  float sum = 0.;
  for (int i = 0; i < ${WAVES}; i++) {
    float x = (uTime - uWave[i].z) * LD_SPEED - length(vec3(w.xy - uWave[i].xy, w.z * .22));
    sum += uWave[i].w * smoothstep(0., .35, x) * exp(-max(x, 0.) * 1.15);
  }
  return sum * (1. - uLamp);
}
`;

const SURFACE = /* glsl */`
vec3 ldBackdrop(vec3 d) {
  vec3 c = mix(vec3(.0024, .012, .032), vec3(.0042, .036, .085), smoothstep(-.42, .02, d.y));
  c = mix(c, vec3(.009, .092, .200), smoothstep(-.05, .34, d.y));
  c = mix(c, vec3(.050, .300, .420), smoothstep(.30, 1., d.y));
  float side = d.x + .16;
  return c * (.86 + .34 * exp(-side * side * 7.));
}

// Exact single scattering from a small lamp in clear water, along one sight line.
// It stops at solid things, so chimneys and animals cut real shapes out of it.
vec3 ldScatter(vec3 rd, float depth) {
  vec3 q = cameraPosition - uLampPos;
  float b = dot(rd, q);
  float h = sqrt(max(dot(q, q) - b * b, .045));
  float reach = (atan((depth + b) / h) - atan(b / h)) / h;
  return uLamp * vec3(.50, .86, .92) * reach * exp(-h * .85) * .0100;
}

// Water eats red first, so the animals are only truly red when the lamp is near.
vec3 ldLampRaw(vec3 w) {
  vec3 l = uLampPos - w;
  float d2 = dot(l, l);
  return uLamp * vec3(1., .93, .82) * exp(-sqrt(d2) * vec3(.40, .10, .07)) * 2.5 / (.35 + d2);
}

float ldFace(vec3 w, vec3 n, float wrap) {
  return max((dot(n, normalize(uLampPos - w)) + wrap) / (1. + wrap), 0.);
}

float ldGlint(vec3 w, vec3 n, vec3 v, float power) {
  return pow(max(dot(n, normalize(normalize(uLampPos - w) + v)), 0.), power);
}

float ldFog(float depth) { return 1. - exp(-max(depth - 6.6, 0.) * .080); }
vec3 ldRoll(vec3 c) { return 1. - exp(-max(c, 0.) * 1.1); }

float ldGrain() {
  return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
}

vec4 ldSolid(vec3 color, vec3 w) {
  vec3 ray = w - cameraPosition;
  float depth = length(ray);
  ray /= depth;
  color = mix(color, ldBackdrop(ray) * uAdapt, ldFog(depth)) + ldScatter(ray, depth);
  return vec4(ldRoll(color), 1.);
}

// Premultiplied output: glass can stay thin while its own light stays bright.
vec4 ldVeil(vec3 color, float alpha, vec3 w) {
  vec3 ray = w - cameraPosition;
  float depth = length(ray);
  color = mix(color, ldBackdrop(ray / depth) * uAdapt * alpha, ldFog(depth));
  return vec4(ldRoll(color), clamp(alpha, 0., 1.));
}

// One signal running along one body. q is how far along its route a mark sits.
float ldPulse(vec3 age, vec3 amp, float q, float run) {
  vec3 x = age - q * run;
  return dot(smoothstep(vec3(0.), vec3(.07), x) * exp(-max(x, vec3(0.)) * 2.7), amp);
}
`;

const FINISH_SOLID = /* glsl */`
  #include <colorspace_fragment>
  gl_FragColor.rgb += ldGrain();
`;
const FINISH_VEIL = /* glsl */`
  #include <colorspace_fragment>
`;

// ------------------------------------------------------------------ place

const SKY_VERTEX = /* glsl */`
varying vec3 vRay;
void main() {
  vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1., 1.);
  vRay = transpose(mat3(viewMatrix)) * (v.xyz / v.w);
  gl_Position = vec4(position.xy, 1., 1.);
}
`;

const SKY_FRAGMENT = /* glsl */`
varying vec3 vRay;
void main() {
  vec3 d = normalize(vRay);
  vec3 c = ldBackdrop(d);
  float fan = (d.x + .16) / (1.15 - min(d.y, .95));
  float beams = ldNoiseD(vec3(fan * 11., uTime * .045, 1.3)).x * ldNoiseD(vec3(fan * 29., uTime * .07, 7.1)).x;
  c += vec3(.006, .060, .095) * smoothstep(.16, .55, beams) * smoothstep(-.16, .42, d.y);
  float drift = ldNoiseD(vec3(d.x * 5. + uTime * .012, d.y * 9., uTime * .02)).x;
  c *= .90 + .20 * drift;
  c = c * uAdapt + ldScatter(d, 60.);
  gl_FragColor = vec4(ldRoll(c), 1.);
  ${FINISH_SOLID}
}
`;

const ROCK_VERTEX = /* glsl */`
attribute vec4 aBody;
#ifdef USE_INSTANCING
attribute vec2 aGrow;
#endif
varying vec3 vW;
varying vec3 vN;
varying vec3 vP;
varying vec4 vBody;
varying float vFresh;
void main() {
  vec4 w = vec4(position, 1.);
  vN = normal; vP = position; vBody = aBody; vFresh = 0.;
  #ifdef USE_INSTANCING
  w = instanceMatrix * w;
  vN = mat3(instanceMatrix) * normal;
  vP = instanceMatrix[3].xyz + position * .4;
  vFresh = aGrow.y;
  #endif
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const ROCK_FRAGMENT = /* glsl */`
uniform vec4 uSeedGlow;
varying vec3 vW;
varying vec3 vN;
varying vec3 vP;
varying vec4 vBody;
varying float vFresh;
void main() {
  vec3 ray = vW - cameraPosition;
  float depth = length(ray);
  vec3 V = -ray / depth;
  vec3 n = normalize(vN);
  vec4 a = ldNoiseD(vP * vec3(7., 3.2, 7.));
  vec4 b = ldNoiseD(vP * vec3(23., 13., 23.) + a.x * 2.);
  float fine = 1. / (1. + max(depth - 7., 0.) * .22);
  vec3 slope = (a.yzw * vec3(7., 3.2, 7.) * .032 + b.yzw * vec3(23., 13., 23.) * .011) * fine;
  n = normalize(n - (slope - dot(slope, n) * n));

  float cavity = clamp(vBody.y, 0., 1.);
  float inside = clamp(vBody.x - 1., 0., 1.);
  float grain = a.x * .6 + b.x * .4;
  float crust = smoothstep(.46, .76, grain + .22 * min(vBody.x, 1.) - .34 * cavity + .30 * max(n.y, 0.));
  vec3 albedo = mix(vec3(.040, .036, .048), vec3(.34, .085, .045),
    smoothstep(.36, .64, a.x + .14 * sin(vP.y * 5. + vBody.z * 6.)));
  albedo = mix(albedo, vec3(.075, .30, .26), smoothstep(.56, .80, b.x) * .55 * (1. - crust));
  albedo = mix(albedo, vec3(.70, .60, .48), crust * .82);
  albedo = mix(albedo, vec3(.82, .72, .62), vFresh * .65);
  albedo *= mix(1., .28, cavity);

  // Natural light only comes from above. Sides stay in silhouette, ledges read.
  float up = n.y * .5 + .5;
  vec3 color = mix(vec3(.24), albedo, .5) * vec3(.016, .120, .240) * (.10 + .90 * up * up) * uAdapt * (1. - .6 * cavity);
  float rim = 1. - max(dot(n, V), 0.);
  rim *= rim; rim *= rim;
  color += vec3(.005, .045, .090) * rim * uAdapt * .75;

  vec3 lamp = ldLampRaw(vW);
  color += albedo * lamp * ldFace(vW, n, .12) * 1.05;
  color += lamp * ldGlint(vW, n, V, 46.) * smoothstep(.62, .84, b.x) * .55;

  // The answering wave briefly lights the stone it passes over.
  float wave = ldWaveAt(vW);
  color += vec3(.016, .190, .225) * wave * (.22 + .78 * max(dot(n, V), 0.)) * (1. - .7 * cavity) * .30;

  vec3 toSeed = uSeedGlow.xyz - vW;
  float seedD2 = dot(toSeed, toSeed);
  color += mix(vec3(.3), albedo, .5) * vec3(1., .42, .08) * uSeedGlow.w * .030 / (.012 + seedD2)
    * (.35 + .65 * max(dot(n, toSeed) / sqrt(seedD2 + 1e-4), 0.));

  float simmer = .72 + .28 * ldNoiseD(vec3(vP.xz * 6., uTime * .5)).x;
  color += vec3(1., .150, .045) * vBody.w * simmer
    * (smoothstep(.02, .6, inside) * 1.15 + .13 * smoothstep(.92, 1., vBody.x));
  color += vec3(1., .200, .080) * vFresh * .16 * smoothstep(.45, .8, b.x);
  gl_FragColor = ldSolid(color, vW);
  ${FINISH_SOLID}
}
`;

const PLUME_VERTEX = /* glsl */`
attribute vec4 aBody;
uniform vec4 uNode[${PLUME_NODES}];
uniform float uFlow;
uniform float uOffset;
varying vec3 vW;
varying vec3 vDir;
varying vec3 vTan;
varying vec3 vQ;
varying float vS;
vec4 ldSpine(float s) {
  float f = clamp(s, 0., 1.) * ${(PLUME_NODES - 1.001).toFixed(3)};
  int i = int(f);
  float t = f - float(i);
  vec4 a = uNode[max(i - 1, 0)], b = uNode[i];
  vec4 c = uNode[min(i + 1, ${PLUME_NODES - 1})], d = uNode[min(i + 2, ${PLUME_NODES - 1})];
  return .5 * (2. * b + (c - a) * t + (2. * a - 5. * b + 4. * c - d) * t * t + (3. * b - a - 3. * c + d) * t * t * t);
}
void main() {
  float s = aBody.y, angle = aBody.x * 6.2831853;
  vec4 c = ldSpine(s);
  vec3 tangent = normalize(ldSpine(min(s + .03, 1.)).xyz - ldSpine(max(s - .03, 0.)).xyz);
  vec3 side = normalize(cross(tangent, vec3(0., 0., 1.)));
  vec3 lift = cross(side, tangent);
  vec3 dir = side * cos(angle) + lift * sin(angle);
  // Billows ride up at the same speed as the smoke that carries them.
  vQ = vec3(cos(angle) * 1.25, (s * ${(PLUME_NODES - 1).toFixed(1)} - uTime * uFlow) * .62 + uOffset, sin(angle) * 1.25);
  vec4 n1 = ldNoiseD(vQ), n2 = ldNoiseD(vQ * 2.3 + 7.);
  float lump = abs(n1.x * 2. - 1.) * .85 + abs(n2.x * 2. - 1.) * .50;
  vS = s; vDir = dir; vTan = tangent;
  vW = c.xyz + dir * c.w * (.72 + .85 * lump * smoothstep(0., .10, s));
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}
`;

const PLUME_FRAGMENT = /* glsl */`
uniform float uHeat;
varying vec3 vW;
varying vec3 vDir;
varying vec3 vTan;
varying vec3 vQ;
varying float vS;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 dir = normalize(vDir), along = normalize(vTan);
  vec4 a = ldNoiseD(vQ), b = ldNoiseD(vQ * 2.3 + 7.), c = ldNoiseD(vQ * 5.3 + 19.);
  float sa = a.x * 2. - 1., sb = b.x * 2. - 1., sc = c.x * 2. - 1.;
  float lump = abs(sa) * .85 + abs(sb) * .50 + abs(sc) * .22;
  vec3 g = sign(sa) * a.yzw + sign(sb) * b.yzw * 1.15 + sign(sc) * c.yzw * 1.1;
  vec2 ring = vQ.xz / max(length(vQ.xz), 1e-3);
  vec3 n = normalize(dir - cross(dir, along) * dot(g.xz, vec2(-ring.y, ring.x)) * .62 - along * g.y * .46);

  float edge = smoothstep(.03, .44, dot(dir, V) + (lump - .38) * .55);
  float alpha = edge * (1. - smoothstep(.42, 1., vS)) * smoothstep(0., .02, vS) * .94;
  float crease = smoothstep(.08, .56, lump);
  float up = max(n.y * .5 + .5, 0.);
  vec3 smoke = mix(vec3(.62, .20, .13), vec3(.34, .22, .33), smoothstep(0., .55, vS));
  vec3 color = smoke * (vec3(.060, .150, .255) * uAdapt * (.12 + .88 * up * up) + vec3(.060, .022, .020)) * mix(.42, 1.15, crease);
  // Heat shows in the folds, coral rather than amber so the seed stays unique.
  color += vec3(.95, .150, .050) * exp(-vS * 7.) * (.16 + .84 * (1. - crease)) * uHeat * .62;
  vec3 lamp = ldLampRaw(vW);
  color += smoke * lamp * ldFace(vW, n, .40) * mix(.5, 1.2, crease) * 1.1;
  color += vec3(.016, .150, .180) * ldWaveAt(vW) * crease * .20;
  gl_FragColor = ldVeil(color * alpha, alpha, vW);
  ${FINISH_VEIL}
}
`;

// ---------------------------------------------------------------- the animals

const LIVING_VERTEX = /* glsl */`
attribute vec4 aBody;
attribute vec3 aAge;
attribute vec3 aAmp;
attribute vec4 aState;
attribute vec3 aTint;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
varying vec3 vAge;
varying vec3 vAmp;
varying vec4 vState;
varying vec3 vTint;
void ldShare() { vBody = aBody; vAge = aAge; vAmp = aAmp; vState = aState; vTint = aTint; vN = normal; }
vec4 ldPlace(vec3 p, vec3 n) {
  vec4 w = instanceMatrix * vec4(p, 1.);
  vW = w.xyz;
  vN = mat3(instanceMatrix) * n;
  return projectionMatrix * viewMatrix * w;
}
// Threads turn their width to the eye, so a hair of tentacle never vanishes.
vec4 ldThread(vec3 w, vec3 along, float side, float width) {
  vW = w; vN = vec3(0., 0., 1.);
  vec4 mv = viewMatrix * vec4(w, 1.);
  vec3 t = mat3(viewMatrix) * along;
  vec2 s = vec2(-t.y, t.x);
  mv.xy += s / max(length(s), 1e-4) * side * width;
  return projectionMatrix * mv;
}
`;

const LIVING_FRAGMENT = /* glsl */`
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
varying vec3 vAge;
varying vec3 vAmp;
varying vec4 vState;
varying vec3 vTint;
`;

// Comb jelly: eight rows of curved rungs. Light runs down the rows as a beat.
// — Claude Opus 5.6
const JELLY_VERTEX = LIVING_VERTEX + /* glsl */`
void main() {
  ldShare();
  vec3 p = position;
  float fear = aState.y, phase = aState.z;
  if (aBody.z < 1.5) {
    float breath = sin(uTime * 1.25 + phase);
    p.xz *= 1. + .04 * breath * (1. - .6 * aBody.y) - .14 * fear;
    p.y *= 1. - .025 * breath + .12 * fear;
    gl_Position = ldPlace(p, normal);
  } else {
    float v = aBody.y;
    vec3 root = vec3(sign(position.x) * .16, -.02, 0.);
    p = root + (p - root) * (1. - .68 * fear);
    p.x += sin(uTime * .7 + phase + v * 5.2) * .16 * v * (1. - .5 * fear) - aState.w * v * v;
    p.z += cos(uTime * .55 + phase * 1.7 + v * 4.1) * .13 * v;
    gl_Position = ldThread((instanceMatrix * vec4(p, 1.)).xyz, mat3(instanceMatrix) * normal, aBody.x, aBody.w);
  }
}
`;

const JELLY_FRAGMENT = LIVING_FRAGMENT + /* glsl */`
void main() {
  vec2 px = fwidth(vBody.xy);
  vec3 V = normalize(cameraPosition - vW);
  vec3 lamp = ldLampRaw(vW);
  float live = vState.x;
  vec3 n = normalize(vN);
  float back = 1.;
  if (!gl_FrontFacing) { n = -n; back = .36; }
  float ndv = clamp(dot(n, V), 0., 1.);
  vec3 color;
  float alpha;
  if (vBody.z < .5) {
    float rim = pow(1. - ndv, 2.3);
    float row = vBody.x * 8.;
    float d = fract(row + .5) - .5;
    float e = px.x * 6. + 1e-4;
    float reach = smoothstep(.05, .18, vBody.y) * (1. - smoothstep(.84, .97, vBody.y));
    float comb = (1. - smoothstep(.16 * reach - e, .16 * reach + e, abs(d))) * step(.02, reach);
    float rung = vBody.y * 27. + d * d * 18.;
    float er = px.y * 32. + 1e-4;
    float tick = smoothstep(.36 - er, .36 + er, abs(fract(rung) - .5) * 2.);
    tick = mix(tick, .6, smoothstep(.35, .9, er));
    float beat = .5 + .5 * sin(vBody.y * 15. - uTime * 3. + floor(row + .5) * .55 + vState.z);
    beat *= beat * beat;
    float pulse = ldPulse(vAge, vAmp, 1. - vBody.y, .42);
    vec3 own = mix(vTint, vec3(.72, 1., .97), clamp(pulse * .42, 0., .55));
    float marks = comb * tick;
    vec3 light = own * marks * (live * (.16 + .66 * beat) + pulse * 2.4);
    // A little of each pulse is caught by the glass, which outlines the body.
    light += vTint * rim * (live * .055 + pulse * .24);
    vec3 spectrum = .5 + .5 * cos(6.2832 * (vec3(0., .33, .67) + ndv * 1.9 + vBody.y * 2.2 - uTime * .22));
    light += marks * spectrum * spectrum * lamp * .60;
    vec3 glass = vec3(.026, .150, .235) * uAdapt * (.4 + .6 * (n.y * .5 + .5)) + lamp * vec3(.30, .34, .33);
    alpha = (.045 + .56 * rim) * mix(.55, 1., back);
    color = glass * alpha + (lamp * ldGlint(vW, n, V, 70.) * .85 + light) * back;
  } else if (vBody.z < 1.5) {
    alpha = .80;
    float pulse = ldPulse(vAge, vAmp, .4, .42);
    color = vec3(.012, .034, .060) * uAdapt * (.5 + .5 * n.y);
    color += lamp * vec3(.66, .030, .046) * ldFace(vW, n, .45) * 1.1 + lamp * ldGlint(vW, n, V, 30.) * .22;
    color = (color + vTint * pulse * .07) * alpha;
  } else {
    float bead = smoothstep(.34, .52, abs(fract(vBody.y * 34.) - .5) * 2.);
    alpha = .36 * (1. - .7 * vBody.y);
    color = (vec3(.035, .170, .250) * uAdapt + lamp * vec3(.62, .20, .19) * .55) * alpha;
    color += vTint * bead * (live * .10 + ldPulse(vAge, vAmp, 1. + vBody.y * 1.7, .42) * 1.0) * (1. - .55 * vBody.y);
  }
  gl_FragColor = ldVeil(color, alpha, vW);
  ${FINISH_VEIL}
}
`;

// Chained colony: every member wears a double chevron, so a signal races along
// the string as a moving arrow. Its threads hang from the world, not the body.
// — Claude Opus 5.6
const COLONY_VERTEX = LIVING_VERTEX + /* glsl */`
void main() {
  ldShare();
  if (aBody.z < 2.5) {
    gl_Position = ldPlace(position, normal);
  } else {
    float v = aBody.y;
    vec3 c = instanceMatrix[3].xyz;
    float fall = aState.w * (1. - .8 * aState.y);
    vec3 p = c + vec3(sin(uTime * .6 + aState.z + v * 3.) * .06 * v, -v * fall, cos(uTime * .5 + aState.z + v * 2.5) * .05 * v);
    gl_Position = ldThread(p, vec3(.02, -1., 0.), aBody.x, aBody.w * step(.01, aState.w));
  }
}
`;

const COLONY_FRAGMENT = LIVING_FRAGMENT + /* glsl */`
void main() {
  vec2 px = fwidth(vBody.xy);
  vec3 V = normalize(cameraPosition - vW);
  vec3 lamp = ldLampRaw(vW);
  float live = vState.x, level = vAmp.x;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float ndv = clamp(dot(n, V), 0., 1.);
  float rim = pow(1. - ndv, 2.);
  vec3 color;
  float alpha;
  if (vBody.z < .5) {
    float e = (px.x * .5 + px.y) * .8 + 1e-4;
    float line = vBody.y + .40 * abs(vBody.x);
    float chevron = 1. - smoothstep(.055 - e, .055 + e, abs(line - .82));
    chevron += .65 * (1. - smoothstep(.030 - e, .030 + e, abs(line - .60)));
    alpha = .10 + .46 * rim;
    color = (vec3(.030, .130, .230) * uAdapt + lamp * vec3(.42, .46, .48) * .7) * alpha;
    color += lamp * ldGlint(vW, n, V, 40.) * .5;
    color += mix(vTint, vec3(.86, .90, 1.), clamp(level * .32, 0., .45)) * chevron * (live * .42 + level * 2.3);
    color += vTint * rim * level * .22;
  } else if (vBody.z < 1.5) {
    alpha = .90;
    color = vec3(.014, .030, .062) * uAdapt + lamp * vec3(.72, .026, .040) * ldFace(vW, n, .4) * 1.2;
    color = (color + lamp * ldGlint(vW, n, V, 30.) * .25 + vTint * level * .10) * alpha;
  } else if (vBody.z < 2.5) {
    alpha = .62;
    color = (vec3(.030, .110, .190) * uAdapt + lamp * vec3(.70, .34, .32) * .5 + vTint * (live * .05 + level * .55)) * alpha;
  } else {
    float dash = smoothstep(.40, .56, abs(fract(vBody.y * 11.) - .5) * 2.);
    alpha = .30 * (1. - .75 * vBody.y);
    color = (vec3(.030, .140, .230) * uAdapt + lamp * vec3(.60, .24, .22) * .5) * alpha;
    color += vTint * dash * (live * .09 + level * .85) * (1. - .7 * vBody.y);
  }
  gl_FragColor = ldVeil(color, alpha, vW);
  ${FINISH_VEIL}
}
`;

// Lantern ray: whole lozenge windows on a swollen belly, commas out to the wing
// tips. A signal leaves the belly and runs outwards. — Claude Opus 5.6
const RAY_VERTEX = LIVING_VERTEX + /* glsl */`
float ldWing(float a, float phase, float lift) {
  return lift * pow(a, 1.7) * sin(phase - a * 1.5) + .05 * sin(phase);
}
void main() {
  ldShare();
  vec3 p = position;
  float phase = aState.z;
  if (aBody.z < 1.5) {
    float a = abs(aBody.x), lift = .30 + .10 * aState.y;
    float f = ldWing(a, phase, lift);
    float slope = (ldWing(a + .06, phase, lift) - f) / .057 * sign(aBody.x);
    p.y += f;
    p.x *= 1. - .10 * abs(f);
    gl_Position = ldPlace(p, vec3(normal.x - slope * normal.y, normal.y, normal.z));
  } else {
    float v = aBody.y;
    p.x += sin(uTime * 1.1 + v * 3.) * .08 * v;
    p.y += sin(phase * .5 - v * 2.2) * .11 * v + .05 * sin(phase);
    gl_Position = ldThread((instanceMatrix * vec4(p, 1.)).xyz, mat3(instanceMatrix) * normal, aBody.x, aBody.w);
  }
}
`;

const RAY_FRAGMENT = LIVING_FRAGMENT + /* glsl */`
void main() {
  vec2 px = fwidth(vBody.xy);
  vec3 V = normalize(cameraPosition - vW);
  vec3 n = normalize(vN);
  if (dot(n, V) < 0.) n = -n;
  vec3 lamp = ldLampRaw(vW);
  float s = vBody.x, a = abs(s), c = vBody.y, live = vState.x;
  float mark = 0., body = 0.;
  vec3 albedo;
  if (vBody.z < .5) {
    float mottle = ldNoiseD(vec3(s * 9., c * 7., vState.w)).x;
    albedo = vec3(.52, .026, .040) * (.55 + .75 * mottle);
    float cell = s * 17.;
    float e = px.x * 17. + 1e-4, ec = px.y + 1e-4;
    mark = (1. - smoothstep(.26 - e, .26 + e, abs(fract(cell) - .5)))
      * (1. - smoothstep(.022 - ec, .022 + ec, abs(c - .085))) * step(a, .93) * .8;
  } else if (vBody.z < 1.5) {
    albedo = mix(vec3(.70, .58, .60), vec3(.56, .05, .07), smoothstep(.40, .95, a));
    vec2 g = vec2(s * 12., c * 8.);
    float odd = mod(floor(g.y), 2.) * .5;
    g.x += odd;
    vec2 home = (floor(g) + .5 - vec2(odd, 0.)) / vec2(12., 8.);
    vec2 k = fract(g) - .5;
    float e = max(px.x * 12., px.y * 8.) * .8 + 1e-4;
    float lozenge = abs(k.x) * 1.12 + abs(k.y) * .92;
    vec2 inBelly = (home - vec2(0., .46)) / vec2(.37, .37);
    float lantern = (1. - smoothstep(.37 - e, .37 + e, lozenge)) - .7 * (1. - smoothstep(.12 - e, .12 + e, lozenge));
    lantern *= step(dot(inBelly, inBelly), 1.);
    body = exp(-dot(vec2(s / .36, (c - .46) / .36), vec2(s / .36, (c - .46) / .36)));
    float w = (a - .40) / .60;
    vec2 q = vec2(w * 8., c * 5. + w * 2.4);
    vec2 cell = floor(q);
    vec2 r = fract(q) - .5;
    float ew = px.x * 14. + 1e-4, eh = (px.y * 5. + px.x * 4.) + 1e-4;
    float comma = (1. - smoothstep(.12 - ew, .12 + ew, abs(r.x + r.y * r.y * .5)))
      * (1. - smoothstep(.30 - eh, .30 + eh, abs(r.y)))
      * step(.0, cell.x) * step(cell.x, 6.5) * smoothstep(.08, .10, c) * (1. - smoothstep(.90, .92, c));
    mark = max(lantern, 0.) + comma * .85;
  } else {
    albedo = vec3(.40, .06, .07);
    mark = smoothstep(.44, .60, abs(fract(c * 15.) - .5) * 2.) * .55;
    a = 1. + c * 1.4;
  }
  float up = n.y * .5 + .5;
  vec3 color = mix(vec3(.13), albedo, .35) * vec3(.018, .150, .290) * (.14 + .86 * up * up) * uAdapt;
  float rim = pow(1. - max(dot(n, V), 0.), 3.);
  color += vec3(.006, .055, .105) * rim * uAdapt * .8;
  color += albedo * lamp * ldFace(vW, n, .22) * 1.15 + lamp * ldGlint(vW, n, V, 26.) * .30;
  float pulse = ldPulse(vAge, vAmp, a, .50);
  float breath = .62 + .38 * sin(uTime * .9 + vState.w - a * 3.2);
  vec3 own = mix(vTint, vec3(.95, 1., .86), clamp(pulse * .38, 0., .5));
  color += own * mark * (live * .55 * breath + pulse * 2.2);
  color += vTint * body * (live * .035 + pulse * .10);
  gl_FragColor = ldSolid(color, vW);
  ${FINISH_SOLID}
}
`;

// Silver fish: mirrors under the lamp, one row of cut blue dashes without it.
// — Claude Opus 5.6
const FISH_VERTEX = LIVING_VERTEX + /* glsl */`
void main() {
  ldShare();
  vec3 p = position;
  float u = .5 - p.z;
  p.x += sin(aState.z - u * 4.) * .07 * u * u * (1. + aState.y);
  gl_Position = ldPlace(p, normal);
}
`;

const FISH_FRAGMENT = LIVING_FRAGMENT + /* glsl */`
void main() {
  vec2 px = fwidth(vBody.xy);
  vec3 V = normalize(cameraPosition - vW);
  vec3 n = normalize(vN);
  if (dot(n, V) < 0.) n = -n;
  vec3 lamp = ldLampRaw(vW);
  vec3 mirror = ldBackdrop(reflect(-V, n)) * uAdapt;
  float plates = .80 + .20 * sin(vBody.x * 90. + abs(vBody.y - .5) * 9.);
  vec3 color = mirror * .85 * plates * (.55 + .45 * vBody.y);
  color += lamp * vec3(.88, .94, 1.) * plates * (.10 + .30 * ldFace(vW, n, .3) + 1.7 * ldGlint(vW, n, V, 9.));
  float ex = px.x * 9. + 1e-4, ey = px.y + 1e-4;
  float dash = (1. - smoothstep(.30 - ex, .30 + ex, abs(fract(vBody.x * 9.) - .5)))
    * (1. - smoothstep(.065 - ey, .065 + ey, abs(vBody.y - .15))) * step(vBody.x, .89) * step(.11, vBody.x);
  vec2 eye = (vBody.xy - vec2(.11, .60)) * vec2(1., .55);
  float iris = length(eye);
  dash = max(dash, (1. - smoothstep(.045, .060, iris)) * smoothstep(.022, .034, iris));
  dash *= 1. - step(.5, vBody.z);
  float pulse = ldPulse(vAge, vAmp, vBody.x, .22);
  color += mix(vTint, vec3(.70, .88, 1.), clamp(pulse * .35, 0., .5)) * dash * (vState.x * .55 + pulse * 2.4);
  color += vec3(.16, .95, .85) * vState.w * (.36 + dash + .48 * smoothstep(.6, .95, vBody.x));
  gl_FragColor = ldSolid(color, vW);
  ${FINISH_SOLID}
}
`;

// Bamboo coral: stacked rings. It bends with the hand and sends light upwards.
// — Claude Opus 5.6
const CORAL_VERTEX = LIVING_VERTEX + /* glsl */`
void main() {
  ldShare();
  vec3 p = position;
  float v = p.y;
  // Each stalk is turned at random, so the push is brought into its own frame.
  vec3 push = vec3(.10 * sin(uTime * .5 + aState.w + v * 2.) + aState.y, 0., .07 * cos(uTime * .41 + aState.w) + aState.z);
  push = transpose(mat3(instanceMatrix)) * push / max(length(instanceMatrix[0].xyz), 1e-4);
  p.xz += push.xz * v * v;
  p.y -= dot(push.xz, push.xz) * v * v * .4;
  gl_Position = ldPlace(p, vec3(normal.x, normal.y - 1.2 * dot(push.xz, normal.xz) * v, normal.z));
}
`;

const CORAL_FRAGMENT = LIVING_FRAGMENT + /* glsl */`
void main() {
  float ey = fwidth(vBody.y) * 15.;
  vec3 V = normalize(cameraPosition - vW);
  vec3 n = normalize(vN);
  vec3 lamp = ldLampRaw(vW);
  float joint = abs(fract(vBody.y * 15.) - .5);
  float ring = 1. - smoothstep(.13 - ey, .13 + ey, joint);
  vec3 albedo = mix(vec3(.80, .66, .58), vec3(.16, .04, .05), ring);
  float up = n.y * .5 + .5;
  vec3 color = mix(vec3(.12), albedo, .3) * vec3(.018, .140, .270) * (.16 + .84 * up) * uAdapt;
  color += vec3(.006, .055, .105) * pow(1. - max(dot(n, V), 0.), 3.) * uAdapt;
  color += albedo * lamp * ldFace(vW, n, .3);
  float pulse = ldPulse(vAge, vAmp, vBody.y, .85) + ldWaveAt(vW) * .55;
  color += vTint * ring * (vState.x * .34 + pulse * 1.7);
  gl_FragColor = ldSolid(color, vW);
  ${FINISH_SOLID}
}
`;

const WORM_VERTEX = /* glsl */`
attribute vec4 aBody;
attribute vec4 aWorm;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
varying float vOut;
void main() {
  vec3 p = position;
  float home = aWorm.x, outside = aWorm.y;
  if (aBody.z > .5) {
    p.xz *= mix(.12, 1. + .09 * sin(uTime * 1.4 + aWorm.z + p.y * 3.), outside);
    p.y = mix(.72 + (p.y - 1.) * .5, p.y, outside);
  }
  p.xz *= smoothstep(0., .35, home);
  p.y *= home;
  p.x += .15 * sin(uTime * .7 + aWorm.z) * p.y * p.y;
  p.z += .11 * cos(uTime * .6 + aWorm.z * 1.3) * p.y * p.y;
  vec4 w = instanceMatrix * vec4(p, 1.);
  vW = w.xyz;
  vN = mat3(instanceMatrix) * normal;
  vBody = aBody;
  vOut = outside * home;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const WORM_FRAGMENT = /* glsl */`
uniform float uLife;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
varying float vOut;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 n = normalize(vN);
  if (dot(n, V) < 0.) n = -n;
  vec3 lamp = ldLampRaw(vW);
  bool feather = vBody.z > .5;
  float lines = .86 + .14 * sin(vBody.y * 60.);
  vec3 albedo = feather ? vec3(.68, .030, .040) * (.6 + .4 * sin(vBody.y * 40. + vBody.x * 6.)) : vec3(.86, .80, .72) * lines;
  float up = n.y * .5 + .5;
  // The tubes are pale enough to find by the blue from above alone.
  vec3 color = (feather ? vec3(.30, .10, .14) : vec3(.62)) * vec3(.030, .170, .300) * (.22 + .78 * up) * uAdapt;
  color += albedo * lamp * ldFace(vW, n, .35);
  float e = fwidth(vBody.y) + 1e-4;
  float collar = feather ? smoothstep(.62, .70, vBody.y) * .55 : 1. - smoothstep(.030 - e, .030 + e, abs(vBody.y - .93));
  color += vec3(1., .150, .200) * collar * vOut * (.12 * uLife + ldWaveAt(vW) * 1.1);
  gl_FragColor = ldSolid(color, vW);
  ${FINISH_SOLID}
}
`;

const SEED_VERTEX = /* glsl */`
attribute vec4 aBody;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  vBody = aBody;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SEED_FRAGMENT = /* glsl */`
uniform vec4 uSeedGlow;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 n = normalize(vN);
  vec3 lamp = ldLampRaw(vW);
  float ndv = max(dot(n, V), 0.);
  vec3 color;
  if (vBody.z < .5) {
    float fibre = ldNoiseD(vec3(vBody.x * 26., vBody.y * 5. - uTime * .10, 2.)).x;
    color = vec3(1., .45, .065) * (.16 + uSeedGlow.w * 1.15) * (.45 + .75 * fibre) * (.35 + .75 * ndv);
    color += vec3(1., .72, .36) * uSeedGlow.w * smoothstep(.55, 1., ndv) * .45;
    color += lamp * ldGlint(vW, n, V, 60.) * .7;
  } else {
    vec3 bronze = vec3(.105, .042, .016);
    color = bronze * (vec3(.05, .24, .42) * (.4 + .6 * n.y) * uAdapt + lamp * ldFace(vW, n, .2) * 3.);
    color += vec3(1., .40, .06) * pow(1. - ndv, 3.) * (.05 + uSeedGlow.w * .35);
    color += lamp * vec3(1., .72, .46) * ldGlint(vW, n, V, 34.) * .8;
  }
  gl_FragColor = ldSolid(color, vW);
  ${FINISH_SOLID}
}
`;

// ---------------------------------------------------------- water and distance

const MOTE_VERTEX = /* glsl */`
attribute vec4 aSpot;
attribute vec4 aFx;
attribute vec2 aGo;
varying vec2 vP;
varying vec3 vW;
varying vec4 vFx;
void main() {
  vP = position.xy; vFx = aFx; vW = aSpot.xyz;
  vec4 mv = viewMatrix * vec4(aSpot.xyz, 1.);
  float c = cos(aFx.z), s = sin(aFx.z);
  vec2 q = position.xy;
  if (aFx.y > .5 && aFx.y < 1.5) {
    float speed = length(aGo);
    vec2 d = speed > .02 ? aGo / speed : vec2(c, s);
    q = d * q.x * (1. + min(speed * 2.8, 3.6)) + vec2(-d.y, d.x) * q.y;
  } else {
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  }
  mv.xy += q * aSpot.w;
  gl_Position = projectionMatrix * mv;
}
`;

const MOTE_FRAGMENT = /* glsl */`
varying vec2 vP;
varying vec3 vW;
varying vec4 vFx;
void main() {
  vec3 lamp = ldLampRaw(vW);
  vec3 own = mix(vec3(.10, .92, .84), vec3(.34, .58, 1.), vFx.w);
  vec3 color;
  float alpha;
  if (vFx.y < .5) {
    float r = length(vP), a = atan(vP.y, vP.x), e = fwidth(r) + .02;
    float shape = .60 + .20 * sin(a * 3. + vFx.w * 20.) + .13 * sin(a * 5. + vFx.w * 47.);
    float mask = 1. - smoothstep(shape - e, shape + e, r);
    alpha = mask * .55;
    color = (vec3(.026, .125, .190) * uAdapt + lamp * vec3(.62, .60, .54) * .55) * alpha + own * mask * vFx.x * 1.7;
  } else if (vFx.y < 1.5) {
    // A pinched four-point splinter with a hard edge, stretched by its own speed.
    vec2 q = abs(vP);
    float d = q.x + q.y + 7. * q.x * q.y, e = fwidth(d) + .01;
    float mask = 1. - smoothstep(.95 - e, .95 + e, d);
    alpha = 0.;
    color = mix(own, vec3(.86, 1., .98), .55 * (1. - smoothstep(0., .5, d))) * mask * vFx.x * 1.9;
  } else {
    vec2 q = abs(vP);
    float d = max(q.x * .866 + q.y * .5, q.y), e = fwidth(d) + .01;
    float mask = 1. - smoothstep(.80 - e, .80 + e, d);
    float turn = abs(sin(uTime * 5. + vFx.w * 40.));
    alpha = mask * .85 * clamp(vFx.x, 0., 1.);
    color = (vec3(.88, .58, .46) * (.10 + .30 * turn * turn) + lamp * vec3(.86, .74, .62) * (.35 + turn)) * alpha;
  }
  if (alpha + color.r + color.g + color.b < .002) discard;
  gl_FragColor = ldVeil(color, alpha, vW);
  ${FINISH_VEIL}
}
`;

const DEEP_VERTEX = /* glsl */`
attribute vec4 aSpot;
attribute vec4 aFx;
uniform float uLife;
uniform float uDeep;
varying vec2 vP;
varying vec4 vFx;
varying float vLit;
void main() {
  vP = position.xy; vFx = aFx;
  vec3 at = aSpot.xyz;
  at.x += sin(uTime * .05 + aFx.y * 40.) * .5;
  at.y += sin(uTime * .07 + aFx.y * 70.) * .3;
  float awake = smoothstep(aFx.y - .04, aFx.y + .04, uDeep);
  vLit = awake * (uLife * (.30 + .20 * sin(uTime * .55 + aFx.y * 60.)) + ldWaveAt(at) * 1.5);
  vec4 mv = viewMatrix * vec4(at, 1.);
  float c = cos(aFx.w), s = sin(aFx.w);
  vec2 q = position.xy * vec2(1., .55);
  mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) * aSpot.w * (vLit > .004 ? 1. : .0001);
  gl_Position = projectionMatrix * mv;
}
`;

const DEEP_FRAGMENT = /* glsl */`
varying vec2 vP;
varying vec4 vFx;
varying float vLit;
void main() {
  vec2 e = fwidth(vP) + .004;
  float mask;
  if (vFx.x < .5) {
    float cell = vP.x * 3.5;
    mask = (1. - smoothstep(.24 - e.x * 3.5, .24 + e.x * 3.5, abs(fract(cell) - .5)))
      * (1. - smoothstep(.20 - e.y, .20 + e.y, abs(vP.y + .5 * vP.x * vP.x - .2)));
  } else if (vFx.x < 1.5) {
    float r = length(vP), turn = atan(vP.y, vP.x) * 1.9099;
    mask = (1. - smoothstep(.13 - e.x, .13 + e.x, abs(r - .74))) * smoothstep(.22, .42, abs(fract(turn) - .5) * 2.);
  } else {
    float cell = vP.x * 2. + abs(vP.y) * .9;
    mask = (1. - smoothstep(.17 - e.x * 2.6, .17 + e.x * 2.6, abs(fract(cell) - .5))) * (1. - smoothstep(.72, .80, abs(vP.y)));
  }
  mask *= (1. - smoothstep(.90, .97, abs(vP.x)));
  if (mask * vLit < .002) discard;
  vec3 tint = vFx.z < .5 ? mix(vec3(.10, .80, .82), vec3(.36, .36, 1.), vFx.z * 2.)
    : mix(vec3(.36, .36, 1.), vec3(.95, .38, .66), vFx.z * 2. - 1.);
  gl_FragColor = vec4(ldRoll(tint * mask * vLit * 1.05), 0.);
  ${FINISH_VEIL}
}
`;

// The enormous one. One outline shared by its body and by the plankton it wakes.
// — Claude Opus 5.6
const LEVIATHAN = /* glsl */`
#define LV_LENGTH 21.
#define LV_DEPTH -10.2
uniform vec4 uLevi;
float lvGirth(float u) {
  float front = sqrt(clamp(u / .16, 0., 1.));
  return 1.7 * front * mix(1., .13, smoothstep(.22, .93, u)) + .62 * smoothstep(.93, 1., u);
}
float lvRise(float u) {
  return uLevi.z + (.10 + .55 * u) * sin(u * 5.4 - uTime * .6) + .25 * sin(uTime * .21);
}
`;

const BODY_VERTEX = LEVIATHAN + /* glsl */`
attribute vec4 aBody;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
void main() {
  vec3 p;
  vec3 n = vec3(0., 0., 1.);
  float u = aBody.y;
  vBody = aBody;
  if (aBody.z < .5) {
    float g = lvGirth(u), thin = mix(1., .14, smoothstep(.88, 1., u));
    p = vec3(uLevi.x - uLevi.y * u * LV_LENGTH, lvRise(u) + g * position.x, LV_DEPTH + g * .7 * thin * position.y);
    n = vec3(0., position.x, position.y * 1.2);
  } else if (aBody.z < 1.5) {
    float a = position.x, b = position.y;
    u = .20 + .10 * b * (1. - .55 * a) + .13 * a;
    p = vec3(uLevi.x - uLevi.y * u * LV_LENGTH,
      lvRise(.22) - lvGirth(.22) * .45 - a * 2.1 + .40 * a * sin(uTime * .6), LV_DEPTH + lvGirth(.22) * .6 + a * .5);
  } else {
    float a = position.x, b = position.y;
    u = .42 + .30 * b;
    p = vec3(uLevi.x - uLevi.y * u * LV_LENGTH, lvRise(u) + lvGirth(u) * .90 + a * .42 * sin(3.14159 * b), LV_DEPTH);
  }
  vW = p; vN = n;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;

const BODY_FRAGMENT = LEVIATHAN + /* glsl */`
uniform vec3 uFarLamp;
varying vec3 vW;
varying vec3 vN;
varying vec4 vBody;
void main() {
  vec3 ray = normalize(vW - cameraPosition);
  vec3 n = normalize(vN);
  float u = vBody.y;
  // Barely darker than the water. What gives it away is the lights it covers.
  vec3 color = ldBackdrop(ray) * uAdapt * .30;
  float top = max(n.y, 0.);
  color += vec3(.003, .024, .048) * uAdapt * top * top * top;
  color += vec3(.004, .040, .050) * ldWaveAt(vW) * max(n.z, 0.) * .35;
  float skin = ldNoiseD(vec3(u * 90., vBody.x * 18., 3.)).x * .6 + ldNoiseD(vec3(u * 260., vBody.x * 60., 9.)).x * .4;
  if (vBody.z < .5) {
    float lower = 1. - smoothstep(-.1, .15, n.y);
    float pleat = smoothstep(0., .30, abs(sin(vBody.x * 6.2832 * 13.)));
    skin *= mix(1., .35 + .65 * pleat, lower * (1. - smoothstep(.42, .55, u)));
    float scar = ldBell(fract(u * 9. + vBody.x * 2.3 + skin * .12) - .5, .018) * step(.55, ldNoiseD(vec3(u * 14., vBody.x * 9., 5.)).x);
    skin += scar * .7;
  }
  vec2 off = vW.xy - uFarLamp.xy;
  float seen = uFarLamp.z * exp(-dot(off, off) * .16);
  color += seen * vec3(.10, .28, .30) * skin * (.25 + .75 * max(n.z, 0.));
  if (vBody.z < .5 && n.z > 0.) {
    float g = lvGirth(u);
    vec2 eye = vec2((u - .085) * LV_LENGTH, (n.y / max(length(n.yz), 1e-3) - .10) * g);
    float d = length(eye);
    float ball = 1. - smoothstep(.155, .175, d);
    float crescent = ball * smoothstep(.125, .150, length(eye - vec2(.030, -.045)));
    color = mix(color, vec3(.001, .004, .009), ball * .9);
    color += vec3(.42, .80, .82) * crescent * (.16 + seen * 1.4 + ldWaveAt(vW) * .25);
  }
  gl_FragColor = vec4(ldRoll(color), 1.);
  ${FINISH_SOLID}
}
`;

const BRUSH_VERTEX = LEVIATHAN + /* glsl */`
attribute vec4 aSpot;
varying vec2 vP;
varying float vLit;
void main() {
  vP = position.xy;
  float u = (uLevi.x - aSpot.x) * uLevi.y / LV_LENGTH;
  float along = clamp(u, 0., 1.);
  float g = max(lvGirth(along), .10);
  float k = (aSpot.y - lvRise(along)) / g;
  float lines = ldBell(abs(k) - 1.03, .10) * 1.15 + ldBell(k - .38, .045) * .65 + ldBell(k + .18, .040) * .55 + ldBell(k + .62, .05) * .5;
  float bow = ldBell(u, .012) * exp(-k * k * .8) * 1.3;
  float wake = step(1., u) * exp(-(u - 1.) * 11.) * exp(-k * k * .06) * .7;
  float flicker = .5 + .5 * sin(uTime * (2. + 3.5 * aSpot.w) + aSpot.w * 60.);
  vLit = (lines * step(0., u) * step(u, 1.) + bow + wake) * flicker * flicker * (1. + uLevi.w * 1.2);
  vec4 mv = viewMatrix * vec4(aSpot.xy, LV_DEPTH + g * .72 * sqrt(max(1. - k * k, 0.)) + .12 + aSpot.z, 1.);
  mv.xy += position.xy * vec2(.085, .022) * (.7 + .6 * aSpot.w) * (vLit > .02 ? 1. : .0001);
  gl_Position = projectionMatrix * mv;
}
`;

const BRUSH_FRAGMENT = /* glsl */`
varying vec2 vP;
varying float vLit;
void main() {
  float d = abs(vP.x) + abs(vP.y), e = fwidth(d) + .01;
  float mask = 1. - smoothstep(.92 - e, .92 + e, d);
  if (mask * vLit < .003) discard;
  gl_FragColor = vec4(ldRoll(vec3(.30, .86, .95) * mask * vLit * 1.3), 0.);
  ${FINISH_VEIL}
}
`;

// ----------------------------------------------------------------- geometry kit

// Small mesh collector. aBody carries four numbers a species shader understands:
// two surface coordinates, which part this is, and one spare. — Claude Opus 5.6
function createMesher() {
  const positions = [], normals = [], bodies = [], indices = [];
  const p = new T.Vector3(), q = new T.Vector3(), body = [0, 0, 0, 0];
  return {
    grid(cols, rows, place, { wrap = false, flip = false } = {}) {
      const start = positions.length / 3, stride = cols + 1;
      const points = new Float32Array(stride * (rows + 1) * 3);
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        body[0] = body[1] = body[2] = body[3] = 0;
        place(i / cols, j / rows, p, body);
        const at = (j * stride + i) * 3;
        points[at] = p.x; points[at + 1] = p.y; points[at + 2] = p.z;
        positions.push(p.x, p.y, p.z);
        bodies.push(body[0], body[1], body[2], body[3]);
      }
      const sign = flip ? -1 : 1;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        let left = i - 1, right = i + 1;
        if (wrap) { if (left < 0) left = cols - 1; if (right > cols) right = 1; }
        else { left = Math.max(0, left); right = Math.min(cols, right); }
        const a = (j * stride + left) * 3, b = (j * stride + right) * 3;
        const c = (Math.max(0, j - 1) * stride + i) * 3, d = (Math.min(rows, j + 1) * stride + i) * 3;
        const ux = points[b] - points[a], uy = points[b + 1] - points[a + 1], uz = points[b + 2] - points[a + 2];
        const vx = points[d] - points[c], vy = points[d + 1] - points[c + 1], vz = points[d + 2] - points[c + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const length = Math.hypot(nx, ny, nz);
        if (length < 1e-10) normals.push(0, sign, 0);
        else normals.push(nx / length * sign, ny / length * sign, nz / length * sign);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const a = start + j * stride + i, b = a + 1, c = a + stride, d = c + 1;
        if (flip) indices.push(a, d, b, a, c, d); else indices.push(a, b, d, a, d, c);
      }
    },
    // from and to place a side thread on its parent, so both sway and light together.
    thread(segments, path, part, width, from = 0, to = 1) {
      const start = positions.length / 3;
      for (let j = 0; j <= segments; j++) {
        const v = j / segments;
        path(v, p); path(v + 0.01, q);
        q.sub(p).normalize();
        for (let side = -1; side <= 1; side += 2) {
          positions.push(p.x, p.y, p.z);
          normals.push(q.x, q.y, q.z);
          bodies.push(side, mix(from, to, v), part, width * (1 - 0.7 * v));
        }
        if (j < segments) {
          const a = start + j * 2;
          indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
        }
      }
    },
    build() {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('aBody', new T.Float32BufferAttribute(bodies, 4));
      geometry.setIndex(indices);
      return geometry;
    }
  };
}

// A chimney is a leaning spine wrapped in rounded mineral pipes, with natural
// shelves where hot water once pooled and an open, glowing throat. The same
// functions seat grown ledges and steer swimmers round it. — Claude Opus 5.6
function shapeChimney(spec) {
  const { base, mouth, foot, lip, flutes, seed, twist = 0.9, flanges = [] } = spec;
  const height = mouth[1] - base[1];
  const axis = (h, out) => {
    const sway = Math.sin(h * 5.1 + seed) * 0.07 * height * h * (1 - h);
    return out.set(
      mix(base[0], mouth[0], Math.pow(Math.max(h, 0), 1.3)) + sway,
      base[1] + height * h,
      mix(base[2], mouth[2], h) + sway * 0.6);
  };
  const pipe = (h, theta) => {
    const wander = noise3(Math.cos(theta) * 1.4 + seed * 3, h * 4, Math.sin(theta) * 1.4 + 9) - 0.5;
    return theta + twist * h + wander * 0.75;
  };
  const taper = h => lip + (foot - lip) * Math.pow(1 - clamp(h, 0, 1), 1.55);
  const ridge = (h, theta) => Math.pow(Math.abs(Math.cos(pipe(h, theta) * flutes / 2)), 0.55);
  const radius = (h, theta) => {
    const knuckle = 0.90 + 0.26 * noise3(h * 7 + seed, seed * 5, Math.cos(theta) + 3);
    const depth = 0.30 * (0.55 + 0.9 * noise3(h * 5, Math.cos(theta) * 2 + 4, Math.sin(theta) * 2 + seed)) * (1 - 0.35 * h);
    const small = Math.pow(Math.abs(Math.cos(pipe(h, theta) * flutes * 1.5)), 0.8) * 0.055;
    let r = taper(h) * knuckle * (1 - depth + depth * ridge(h, theta) + small);
    for (const [level, reach, facing] of flanges) {
      const mask = ease(0.35, 0.95, Math.cos(theta - facing) * 0.5 + 0.5);
      const d = (h - level) * height;
      const shelf = d > 0 ? 1 - ease(0, 0.06, d) : Math.pow(clamp(1 + d / 0.34, 0, 1), 2.2);
      r += reach * mask * shelf * (0.82 + 0.18 * Math.abs(Math.cos(theta * 5.5 + seed)));
    }
    return r;
  };
  return { base, mouth, lip, foot, height, axis, radius, ridge, taper, seed };
}

function layChimney(mesher, shape, cols, rows, heat) {
  const tint = shape.seed % 1;
  mesher.grid(cols, rows, (u, v, p, body) => {
    const theta = u * TAU, c = Math.cos(theta), s = Math.sin(theta);
    const h = Math.min(1, v / 0.9), inside = Math.max(0, (v - 0.9) / 0.1);
    let r = shape.radius(h, theta);
    shape.axis(h, p);
    if (inside > 0) {
      r *= mix(0.88, 0.52, inside);
      p.y += shape.lip * (0.12 * (1 - inside) - 2.3 * inside * inside);
    }
    p.x += c * r; p.z += s * r;
    body[0] = h + inside;
    body[1] = (1 - shape.ridge(h, theta)) * (1 - inside);
    body[2] = tint;
    body[3] = heat;
  }, { wrap: true, flip: true });
}

function jellyGeometry() {
  const mesher = createMesher();
  mesher.grid(12, 9, (u, v, p, body) => {
    const theta = u * TAU, r = Math.sin(Math.PI * (v * 0.9 + 0.06)) * (0.55 + 0.45 * v);
    p.set(Math.cos(theta) * 0.105 * r, mix(-0.40, 0.26, v), -Math.sin(theta) * 0.05 * r);
    body[0] = u; body[1] = v; body[2] = 1;
  }, { wrap: true });
  mesher.grid(40, 18, (u, v, p, body) => {
    const theta = u * TAU;
    const r = 0.355 * Math.pow(Math.sin(Math.PI * (v * 0.93 + 0.045)), 0.62) * (1.08 - 0.16 * v) * (1 + 0.05 * Math.cos(theta * 8));
    p.set(Math.cos(theta) * r, v - 0.5 + 0.02 * Math.cos(theta * 2) * v, -Math.sin(theta) * r);
    body[0] = u; body[1] = v;
  }, { wrap: true });
  for (const side of [-1, 1]) {
    const line = (v, out) => out.set(side * (0.16 + 0.24 * Math.sin(v * 2.1)), -0.02 - v * 1.75, 0.05 * Math.sin(v * 4));
    mesher.thread(26, line, 2, 0.0050);
    const root = new T.Vector3();
    for (let k = 1; k <= 11; k++) {
      const at = k / 12;
      line(at, root);
      const lean = k % 2 ? 1 : -1;
      const x = root.x, y = root.y, z = root.z;
      mesher.thread(3, (v, out) => out.set(x + lean * v * 0.10, y - v * (0.13 + 0.06 * at) - v * v * 0.05, z + v * 0.03), 2, 0.0030, at, Math.min(1, at + 0.10));
    }
  }
  return mesher.build();
}

function rayGeometry() {
  const mesher = createMesher();
  const surface = top => (u, v, p, body) => {
    const s = u * 2 - 1, a = Math.abs(s);
    const horn = (a - 0.13) / 0.05;
    const lead = 0.42 - 0.62 * Math.pow(a, 1.5) + 0.10 * Math.exp(-horn * horn);
    const trail = -0.46 + 0.55 * a - 0.33 * a * a;
    const bulge = 0.135 * Math.exp(-(a * a) / 0.075) + 0.022 * (1 - a);
    const foil = Math.sin(Math.PI * Math.pow(v, 0.72)) * bulge;
    p.set(s * 0.95, top ? foil * 0.75 : -foil * 1.30, mix(lead, trail, v));
    body[0] = s; body[1] = v; body[2] = top ? 0 : 1;
  };
  mesher.grid(26, 12, surface(true));
  mesher.grid(26, 12, surface(false), { flip: true });
  mesher.thread(14, (v, out) => out.set(0, -0.01, -0.44 - v * 1.05), 2, 0.0085);
  return mesher.build();
}

function fishGeometry() {
  const mesher = createMesher();
  mesher.grid(8, 8, (u, v, p, body) => {
    const angle = u * TAU, x = v * 0.98 + 0.01;
    const deep = Math.pow(Math.sin(Math.PI * Math.pow(x, 0.62)), 0.8);
    const across = Math.sin(angle), upright = Math.cos(angle);
    p.set(across * 0.075 * deep, upright * (0.055 + 0.21 * deep) * (upright < 0 ? 1.15 : 0.85), 0.5 - x * 0.86);
    body[0] = x; body[1] = upright * 0.5 + 0.5;
  }, { wrap: true });
  mesher.grid(2, 2, (u, v, p, body) => {
    const s = u * 2 - 1;
    p.set(0, s * (0.05 + 0.20 * v), -0.34 - 0.20 * v - 0.07 * Math.abs(s) * v);
    body[0] = 0.95; body[1] = u; body[2] = 1;
  });
  return mesher.build();
}

function colonyGeometry() {
  const mesher = createMesher();
  mesher.grid(6, 5, (u, v, p, body) => {
    const b = u * 2 - 1, wide = 0.48 * Math.sin(Math.PI * (v * 0.86 + 0.10));
    p.set(0.10 + v * 0.98, 0.26 - 0.80 * v * v - 0.20 * b * b * wide, b * wide);
    body[0] = b; body[1] = v;
  });
  mesher.grid(6, 5, (u, v, p, body) => {
    const theta = u * TAU, r = 0.125 * Math.sin(Math.PI * (v * 0.94 + 0.03));
    p.set(0.27 + Math.cos(theta) * r, 0.02 - v * 0.56, -Math.sin(theta) * r);
    body[0] = u; body[1] = v; body[2] = 1;
  }, { wrap: true, flip: true });
  mesher.grid(5, 1, (u, v, p, body) => {
    const theta = u * TAU;
    p.set(Math.cos(theta) * 0.055, (v - 0.5) * 1.6, -Math.sin(theta) * 0.055);
    body[0] = u; body[1] = v; body[2] = 2;
  }, { wrap: true });
  mesher.thread(9, (v, out) => out.set(0, -v, 0), 3, 0.0042);
  return mesher.build();
}

function coralGeometry() {
  const mesher = createMesher();
  const stalk = (cols, rows, path, from, to, girth) => mesher.grid(cols, rows, (u, v, p, body) => {
    const theta = u * TAU;
    path(v, p);
    const r = girth * (1 - 0.6 * v) * (1 + 0.16 * Math.cos(mix(from, to, v) * 15 * TAU));
    p.x += Math.cos(theta) * r; p.z -= Math.sin(theta) * r;
    body[0] = u; body[1] = mix(from, to, v);
  }, { wrap: true });
  stalk(5, 26, (v, p) => p.set(0.05 * Math.sin(v * 5), v, 0.03 * Math.sin(v * 4 + 1)), 0, 1, 0.017);
  stalk(4, 11, (v, p) => p.set(0.05 * Math.sin(1.9) + 0.20 * Math.pow(v, 0.7), 0.38 + 0.44 * v, 0.05 * v), 0.38, 0.86, 0.011);
  stalk(4, 9, (v, p) => p.set(0.05 * Math.sin(2.8) - 0.16 * Math.pow(v, 0.7), 0.56 + 0.34 * v, 0.07 * v), 0.56, 0.93, 0.009);
  return mesher.build();
}

function wormGeometry() {
  const mesher = createMesher();
  mesher.grid(5, 6, (u, v, p, body) => {
    const theta = u * TAU, r = 0.070 + 0.035 * v + (v > 0.95 ? 0.018 : 0);
    p.set(Math.cos(theta) * r, v, -Math.sin(theta) * r);
    body[0] = u; body[1] = v;
  }, { wrap: true });
  for (let k = 0; k < 6; k++) {
    const angle = k / 6 * TAU, c = Math.cos(angle), s = Math.sin(angle);
    mesher.grid(1, 4, (u, v, p, body) => {
      const out = 0.03 + 0.25 * Math.pow(v, 1.4), wide = (u - 0.5) * 0.17 * Math.sin(Math.PI * (v * 0.85 + 0.12));
      p.set(c * out - s * wide, 0.96 + 0.50 * v - 0.16 * v * v * v, s * out + c * wide);
      body[0] = u; body[1] = v; body[2] = 1;
    });
  }
  return mesher.build();
}

// A mineral shelf: scalloped rim, shallow pool on top, dripping bracket below.
// — Claude Opus 5.6
function ledgeGeometry() {
  const mesher = createMesher();
  mesher.grid(20, 12, (u, v, p, body) => {
    const phi = mix(-1.75, 1.75, u), c = Math.cos(phi), s = Math.sin(phi);
    const lobe = Math.pow(Math.abs(Math.cos(phi * 4.5 + 0.4)), 0.6);
    const rim = 0.80 + 0.20 * lobe - 0.10 * Math.abs(phi) / 1.75;
    let r, y;
    if (v <= 0.42) { const t = v / 0.42; r = rim * t; y = 0.01 + 0.07 * t * t * t; }
    else if (v <= 0.58) { const t = (v - 0.42) / 0.16; r = rim * (1 + 0.05 * Math.sin(Math.PI * t)); y = 0.08 - 0.19 * t; }
    else {
      // The last row can round beyond one and give its radius a negative base. — GPT-6.3 Astra
      const t = Math.min(1, (v - 0.58) / 0.42);
      r = rim * Math.pow(1 - t, 1.5);
      y = -0.11 - 0.86 * Math.pow(t, 1.15) - 0.13 * lobe * Math.sin(Math.PI * Math.min(1, t * 2.2));
    }
    p.set(c * r, y, s * r);
    body[0] = 0.75; body[1] = v > 0.42 ? (1 - lobe) * 0.85 : 0; body[2] = 0.4;
  });
  return mesher.build();
}

function seedGeometry() {
  const mesher = createMesher();
  const width = v => 0.60 * Math.sqrt(v) * Math.pow(1 - v, 0.85);
  mesher.grid(20, 14, (u, v, p, body) => {
    const theta = u * TAU, r = width(v) + 0.002;
    p.set(Math.cos(theta) * r, v, -Math.sin(theta) * r);
    body[0] = u; body[1] = v;
  }, { wrap: true });
  for (let k = 0; k < 6; k++) {
    const angle = k / 6 * TAU, c = Math.cos(angle), s = Math.sin(angle);
    mesher.grid(5, 14, (u, v, p, body) => {
      const around = u * TAU, r = width(v) + 0.004 + Math.cos(around) * 0.028, side = Math.sin(around) * 0.030;
      p.set(c * r - s * side, v * 1.02 - 0.01, s * r + c * side);
      body[0] = u; body[1] = v; body[2] = 1;
    }, { wrap: true, flip: true });
  }
  return mesher.build();
}

function leviathanGeometry() {
  const mesher = createMesher();
  mesher.grid(22, 84, (u, v, p, body) => {
    p.set(Math.cos(u * TAU), Math.sin(u * TAU), v);
    body[0] = u; body[1] = v;
  });
  for (const part of [1, 2]) mesher.grid(5, 9, (u, v, p, body) => {
    p.set(u, v, 0);
    body[0] = u; body[1] = part === 1 ? 0.25 : 0.5; body[2] = part;
  });
  return mesher.build();
}

// --------------------------------------------------------------------- the zone

export function create({ scene, random, zonePlay = true }) {
  const between = (low, high) => low + (high - low) * random();
  scene.background = new T.Color(0x0c3553);

  const waves = Array.from({ length: WAVES }, () => new T.Vector4(0, 0, -99, 0));
  const shared = {
    uTime: { value: 0 }, uLamp: { value: 0 }, uAdapt: { value: 1 },
    uLampPos: { value: new T.Vector3(0, 0, 1) }, uWave: { value: waves }
  };
  const seedGlow = { value: new T.Vector4(0, 0, 0, 0) };
  const levi = { value: new T.Vector4(-400, 1, 0.5, 0) };
  const farLamp = { value: new T.Vector3() };
  const life = { value: 1 }, deep = { value: 0.52 };

  const material = (vertex, fragment, uniforms = {}, options = {}) => new T.ShaderMaterial({
    uniforms: { ...shared, ...uniforms },
    vertexShader: WATER + vertex,
    fragmentShader: WATER + SURFACE + fragment,
    ...options
  });
  const veil = { transparent: true, premultipliedAlpha: true, depthWrite: false, side: T.DoubleSide };
  const add = (object, order = 0) => {
    object.frustumCulled = false;
    object.renderOrder = order;
    scene.add(object);
    return object;
  };

  add(new T.Mesh(new T.PlaneGeometry(2, 2),
    material(SKY_VERTEX, SKY_FRAGMENT, {}, { depthTest: false, depthWrite: false })), -100);

  // ---- the leaning forest ------------------------------------------------------
  // Every chimney leans down-current. Four stand close enough to touch; the rest
  // carry the forest away into blue, two of them breathing smoke of their own.
  // — Claude Opus 5.6
  const hero = [
    { base: [-2.35, -2.95, -0.5], mouth: [-1.35, 0.36, -0.4], foot: 0.62, lip: 0.17, flutes: 9, seed: 1.37, heat: 1, cols: 54, rows: 78,
      flanges: [[0.36, 0.24, 2.5], [0.60, 0.19, 0.45], [0.80, 0.12, 2.3]] },
    { base: [-0.62, -2.95, -1.15], mouth: [0.06, -0.45, -1.0], foot: 0.46, lip: 0.145, flutes: 7, seed: 2.61, heat: 0.10, cols: 42, rows: 58,
      flanges: [[0.52, 0.17, 0.7], [0.76, 0.11, 2.4]] },
    { base: [1.10, -2.95, -1.9], mouth: [1.98, 0.78, -1.8], foot: 0.60, lip: 0.16, flutes: 8, seed: 3.83, heat: 0.95, cols: 48, rows: 74,
      flanges: [[0.40, 0.23, 1.9], [0.64, 0.17, 2.7], [0.85, 0.11, 0.8]] },
    { base: [-3.25, -2.95, 0.15], mouth: [-2.52, -0.58, 0.3], foot: 0.42, lip: 0.115, flutes: 7, seed: 4.19, heat: 0.9, cols: 40, rows: 52,
      flanges: [[0.48, 0.15, 1.2], [0.74, 0.10, 2.2]] }
  ];
  const lesser = [
    { base: [-3.35, -2.95, 2.1], mouth: [-2.15, 3.6, 2.1], foot: 0.50, lip: 0.24, flutes: 8, seed: 5.5, heat: 0, cols: 34, rows: 52, flanges: [[0.30, 0.14, 1.0], [0.62, 0.13, 0.6]] },
    { base: [-2.15, -2.95, 0.12], mouth: [-1.78, -1.02, 0.18], foot: 0.26, lip: 0.075, flutes: 6, seed: 6.2, heat: 0.3 },
    { base: [-1.75, -2.95, -0.95], mouth: [-1.02, -0.70, -0.95], foot: 0.27, lip: 0.07, flutes: 6, seed: 7.7, heat: 0.3 },
    { base: [-0.30, -2.95, -0.75], mouth: [0.34, -1.12, -0.62], foot: 0.26, lip: 0.07, flutes: 5, seed: 8.1, heat: 0.25 },
    { base: [0.55, -2.95, -2.3], mouth: [1.28, -0.35, -2.3], foot: 0.30, lip: 0.085, flutes: 6, seed: 9.4, heat: 0.3 },
    { base: [1.85, -2.95, -1.5], mouth: [2.55, -0.55, -1.4], foot: 0.30, lip: 0.08, flutes: 6, seed: 10.9, heat: 0.3 },
    { base: [3.3, -2.95, -1.0], mouth: [4.05, -0.30, -0.9], foot: 0.38, lip: 0.10, flutes: 7, seed: 11.6, heat: 0.2 }
  ];
  const distant = [
    { base: [-4.7, -2.95, -4.0], mouth: [-3.35, 0.95, -4.0], foot: 0.80, lip: 0.21, flutes: 8, seed: 12.3, heat: 0.9 },
    { base: [2.9, -2.95, -4.8], mouth: [4.05, 1.55, -4.8], foot: 0.85, lip: 0.23, flutes: 8, seed: 13.8, heat: 0.9 },
    { base: [0.5, -2.95, -5.5], mouth: [1.55, 0.42, -5.5], foot: 0.62, lip: 0.17, flutes: 7, seed: 14.4, heat: 0.5 },
    { base: [-2.4, -2.95, -7.0], mouth: [-0.95, 2.05, -7.0], foot: 0.95, lip: 0.25, flutes: 8, seed: 15.2, heat: 0.5 },
    { base: [5.4, -2.95, -6.6], mouth: [6.9, 2.7, -6.6], foot: 1.0, lip: 0.28, flutes: 8, seed: 16.7, heat: 0.4 },
    { base: [-7.9, -2.95, -7.4], mouth: [-6.2, 2.5, -7.4], foot: 1.0, lip: 0.28, flutes: 8, seed: 17.1, heat: 0.4 },
    { base: [3.1, -2.95, -8.0], mouth: [4.0, 0.45, -8.0], foot: 0.7, lip: 0.2, flutes: 7, seed: 18.6, heat: 0.4 },
    { base: [-11.5, -2.95, -14.5], mouth: [-9.0, 3.6, -14.5], foot: 1.7, lip: 0.5, flutes: 7, seed: 19.3, heat: 0, cols: 16, rows: 22 },
    { base: [-3.9, -2.95, -15.5], mouth: [-1.8, 2.6, -15.5], foot: 1.5, lip: 0.42, flutes: 7, seed: 20.9, heat: 0, cols: 16, rows: 22 },
    { base: [3.0, -2.95, -14.2], mouth: [5.2, 4.4, -14.2], foot: 1.7, lip: 0.5, flutes: 7, seed: 21.4, heat: 0, cols: 16, rows: 22 },
    { base: [10.5, -2.95, -16.0], mouth: [12.6, 3.3, -16.0], foot: 1.6, lip: 0.45, flutes: 7, seed: 22.8, heat: 0, cols: 16, rows: 22 }
  ];
  const heroShapes = hero.map(shapeChimney);
  const footings = [...hero, ...lesser, ...distant];
  const floorAt = (x, z) => {
    let y = FLOOR_Y + 0.34 * (noise3(x * 0.8 + 40, 3, z * 0.8 + 40) - 0.4) + 0.12 * noise3(x * 2.7 + 9, 8, z * 2.7 + 60);
    y += Math.max(0, -z - 7) * 0.035;
    for (const { base, foot } of footings) {
      const d2 = ((x - base[0]) ** 2 + (z - base[2]) ** 2) / (foot * foot * 3.4);
      if (d2 < 6) y += 0.42 * Math.min(1, foot) * Math.exp(-d2);
    }
    return y;
  };

  const rock = material(ROCK_VERTEX, ROCK_FRAGMENT, { uSeedGlow: seedGlow });
  {
    const mesher = createMesher();
    hero.forEach((spec, index) => layChimney(mesher, heroShapes[index], spec.cols, spec.rows, spec.heat));
    for (const spec of lesser) layChimney(mesher, shapeChimney(spec), spec.cols || 22, spec.rows || 30, spec.heat);
    for (const spec of distant) layChimney(mesher, shapeChimney(spec), spec.cols || 26, spec.rows || 36, spec.heat);
    mesher.grid(64, 42, (u, v, p, body) => {
      const across = u * 2 - 1;
      const x = 9 * across + 24 * across ** 3, z = 7.6 - 42 * Math.pow(v, 1.5);
      p.set(x, floorAt(x, z), z);
      body[0] = 0.1; body[1] = 0.15; body[2] = 0.7;
    });
    add(new T.Mesh(mesher.build(), rock));
  }

  // ---- smoke ------------------------------------------------------------------
  // Smoke is a chain of offsets carried upwards from the mouth. A push made low
  // down therefore climbs with the smoke instead of snapping back in place.
  // — Claude Opus 5.6
  const plumes = [
    { mouth: hero[0].mouth, lip: 0.17, step: 0.215, rise: 0.44, spread: 0.034, heat: 1, order: 3 },
    { mouth: hero[2].mouth, lip: 0.16, step: 0.205, rise: 0.40, spread: 0.034, heat: 1, order: 2 },
    { mouth: hero[3].mouth, lip: 0.115, step: 0.185, rise: 0.37, spread: 0.026, heat: 0.9, order: 3 },
    { mouth: distant[0].mouth, lip: 0.21, step: 0.29, rise: 0.46, spread: 0.050, heat: 0.8, order: 1 },
    { mouth: distant[1].mouth, lip: 0.23, step: 0.29, rise: 0.46, spread: 0.050, heat: 0.8, order: 1 }
  ];
  {
    const mesher = createMesher();
    mesher.grid(26, 42, (u, v, p, body) => {
      p.set(Math.cos(u * TAU), v, Math.sin(u * TAU));
      body[0] = u; body[1] = v;
    }, { flip: true });
    const tube = mesher.build();
    plumes.forEach((plume, index) => {
      plume.nodes = Array.from({ length: PLUME_NODES }, () => new T.Vector4());
      plume.ox = new Float32Array(PLUME_NODES); plume.oz = new Float32Array(PLUME_NODES);
      plume.vx = new Float32Array(PLUME_NODES); plume.vz = new Float32Array(PLUME_NODES);
      plume.flow = 0;
      for (let i = 1; i < PLUME_NODES; i++) plume.ox[i] = i * 0.05;
      add(new T.Mesh(tube, material(PLUME_VERTEX, PLUME_FRAGMENT, {
        uNode: { value: plume.nodes }, uFlow: { value: plume.rise / plume.step },
        uOffset: { value: index * 13.7 }, uHeat: { value: plume.heat }
      }, { ...veil, side: T.FrontSide })), plume.order);
    });
  }

  // ---- ledges and tube worms ----------------------------------------------------
  const slots = [
    [0, 0, 0.55, 2.35, 0.34, 1], [0, 0, 0.67, 0.55, 0.34, 0], [0, 0, 0.77, 2.50, 0.31, 0],
    [0, 0, 0.86, 0.70, 0.29, 0], [0, 0, 0.945, 2.25, 0.25, 0],
    [2, 1, 0.60, 2.55, 0.34, 1], [2, 1, 0.71, 0.75, 0.32, 0], [2, 1, 0.82, 2.35, 0.30, 0], [2, 1, 0.94, 0.85, 0.26, 0],
    [3, 2, 0.66, 0.60, 0.25, 0], [3, 2, 0.80, 2.30, 0.23, 1], [3, 2, 0.93, 0.80, 0.20, 0]
  ].map(([chimney, plume, h, facing, size, grown]) => ({ shape: heroShapes[chimney], plume, h, facing, size, grown }));
  for (const [index, plume] of [[0, 3], [1, 4]]) {
    const shape = shapeChimney(distant[index]);
    slots.push({ shape, plume, h: 0.78, facing: 0.8, size: 0.44, grown: 0 }, { shape, plume, h: 0.92, facing: 2.3, size: 0.38, grown: 0 });
  }
  const ledgeMesh = add(new T.InstancedMesh(ledgeGeometry(),
    material(ROCK_VERTEX, ROCK_FRAGMENT, { uSeedGlow: seedGlow }), slots.length));
  const ledgeGrow = new T.InstancedBufferAttribute(new Float32Array(slots.length * 2), 2).setUsage(T.DynamicDrawUsage);
  ledgeMesh.geometry.setAttribute('aGrow', ledgeGrow);
  ledgeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const axisX = new T.Vector3(), axisY = new T.Vector3(), axisZ = new T.Vector3(), scaleBy = new T.Vector3();
  const matrix = new T.Matrix4(), turn = new T.Quaternion(), tilt = new T.Euler(), spot = new T.Vector3();

  const ledges = slots.map((slot, index) => {
    const out = new T.Vector3(Math.cos(slot.facing), 0, Math.sin(slot.facing));
    const at = slot.shape.axis(slot.h, new T.Vector3());
    at.addScaledVector(out, slot.shape.taper(slot.h) * 0.62);
    return { index, plume: slot.plume, at, out, size: slot.size, grow: slot.grown, food: slot.grown, fresh: 0, bornAt: -1, stale: true };
  });
  function seatLedge(ledge) {
    const g = ledge.grow, s = g <= 0.002 ? 0.001 : ledge.size * (0.16 + 0.84 * Math.pow(g, 0.65));
    axisX.copy(ledge.out); axisY.set(0, 1, 0); axisZ.crossVectors(axisX, axisY);
    matrix.makeBasis(axisX, axisY, axisZ).scale(scaleBy.set(s, s * 0.92, s * 1.08)).setPosition(ledge.at);
    ledgeMesh.setMatrixAt(ledge.index, matrix);
    ledgeGrow.array[ledge.index * 2] = g;
    ledgeGrow.array[ledge.index * 2 + 1] = ledge.fresh;
    ledgeMesh.instanceMatrix.needsUpdate = ledgeGrow.needsUpdate = true;
  }
  ledges.forEach(seatLedge);

  const worms = [];
  const plantWorm = (x, y, z, height, leanX, leanZ, ledge) => worms.push({
    x, y, z, height, leanX, leanZ, ledge, home: ledge ? ledge.grow : 1, out: 1, shyUntil: 0,
    wait: between(0.5, 4.2), phase: random() * TAU
  });
  for (const ledge of ledges) for (let k = 0; k < 7; k++) {
    const phi = mix(-1.15, 1.15, (k + between(0.2, 0.8)) / 7), r = ledge.size * between(0.42, 0.80);
    const ox = ledge.out.x, oz = ledge.out.z, c = Math.cos(phi) * r, s = Math.sin(phi) * r;
    plantWorm(ledge.at.x + ox * c - oz * s, ledge.at.y + 0.012, ledge.at.z + oz * c + ox * s,
      ledge.size * between(0.50, 0.95), (ox * c - oz * s) / r * 0.42 + between(-0.12, 0.12), (oz * c + ox * s) / r * 0.30, ledge);
  }
  // Older families already live on the natural shelves, at a height the wide header
  // shows, so a visitor has seen what a finished ledge attracts. — Claude Opus 5.6
  heroShapes.forEach((shape, index) => {
    for (const [level, reach, facing] of hero[index].flanges) for (let k = 0; k < 3; k++) {
      const angle = facing + (k - 1) * 0.42 + between(-0.12, 0.12), c = Math.cos(angle), s = Math.sin(angle);
      const r = shape.radius(level, angle) - reach * between(0.25, 0.55);
      shape.axis(level, spot);
      plantWorm(spot.x + c * r, spot.y - 0.01, spot.z + s * r, between(0.16, 0.30), c * 0.35, s * 0.25, null);
    }
    for (let k = 0; k < 2; k++) {
      const { base, foot } = hero[index], angle = between(0.3, Math.PI - 0.3), r = foot * between(1.0, 1.5);
      const x = base[0] + 0.25 + Math.cos(angle) * r, z = base[2] + Math.sin(angle) * r;
      plantWorm(x, floorAt(x, z) - 0.03, z, between(0.34, 0.62), Math.cos(angle) * 0.3, Math.sin(angle) * 0.2, null);
    }
  });
  const wormMesh = add(new T.InstancedMesh(wormGeometry(),
    material(WORM_VERTEX, WORM_FRAGMENT, { uLife: life }, { side: T.DoubleSide }), worms.length));
  const wormState = new T.InstancedBufferAttribute(new Float32Array(worms.length * 4), 4).setUsage(T.DynamicDrawUsage);
  wormMesh.geometry.setAttribute('aWorm', wormState);
  worms.forEach((worm, index) => {
    turn.setFromEuler(tilt.set(worm.leanZ, worm.phase, -worm.leanX, 'ZXY'));
    matrix.compose(spot.set(worm.x, worm.y, worm.z), turn, scaleBy.set(worm.height * 0.85, worm.height, worm.height * 0.85));
    wormMesh.setMatrixAt(index, matrix);
  });

  // ---- the seed ---------------------------------------------------------------
  // It waits in the one chimney that has gone cold. Nothing points to it except
  // the animals round it, which keep copying its pulse. — Claude Opus 5.6
  const seed = { home: new T.Vector3(hero[1].mouth[0], hero[1].mouth[1] - 0.075, hero[1].mouth[2]), warmth: 0, known: false, beats: 0, wasHigh: false };
  const seedMesh = add(new T.Mesh(seedGeometry(), material(SEED_VERTEX, SEED_FRAGMENT, { uSeedGlow: seedGlow })));
  seedMesh.scale.setScalar(0.18);
  seedMesh.position.copy(seed.home);
  const seedTouch = new T.Vector3();

  // ---- animals -----------------------------------------------------------------
  function crowd(geometry, surface, count, order) {
    const mesh = add(new T.InstancedMesh(geometry, surface, count), order);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const stream = (name, size, fill) => {
      const attribute = new T.InstancedBufferAttribute(new Float32Array(count * size).fill(fill), size).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      return attribute;
    };
    return { mesh, age: stream('aAge', 3, 99), amp: stream('aAmp', 3, 0), state: stream('aState', 4, 0), tint: stream('aTint', 3, 1) };
  }
  const refresh = group => {
    group.mesh.instanceMatrix.needsUpdate = true;
    group.age.needsUpdate = group.amp.needsUpdate = group.state.needsUpdate = true;
  };

  const animals = [];
  function animal(kind, slot, size, agility, topSpeed, nerves) {
    const it = {
      kind, slot, size, agility, topSpeed, nerves, index: animals.length,
      pos: new T.Vector3(), vel: new T.Vector3(), phase: random() * TAU,
      live: 0.8, fear: 0, dark: false, wakeBy: 0, whisperAt: 0,
      starts: [-99, -99, -99], amps: [0, 0, 0], entries: [0, 0, 0], cursor: 0,
      points: null, count: 1, spacing: 0
    };
    animals.push(it);
    return it;
  }

  const jellyHomes = [
    [-1.05, 1.32, -2.7, 0.56], [3.25, 1.15, -2.5, 0.60], [-0.52, 0.42, -1.55, 0.46], [1.72, -0.72, -1.35, 0.44], [-3.15, -0.15, -1.2, 0.48],
    [2.70, 0.42, -0.85, 0.54], [0.62, 0.06, -0.55, 0.50], [0.98, 1.08, 0.15, 0.56], [-2.22, 0.88, 0.40, 0.80], [-0.42, -0.88, 0.62, 0.52]
  ];
  const jellies = crowd(jellyGeometry(), material(JELLY_VERTEX, JELLY_FRAGMENT, {}, veil), jellyHomes.length, 5);
  const jellyList = jellyHomes.map(([x, y, z, size], slot) => {
    const jelly = animal('jelly', slot, size, 1.6, 1.3, 1);
    jelly.home = new T.Vector3(x, y, z);
    jelly.pos.copy(jelly.home);
    jelly.sway = [between(0.10, 0.17), between(0.11, 0.19), between(0.07, 0.12)];
    const cool = random();
    jellies.tint.array.set([mix(0.06, 0.22, cool), mix(0.82, 0.96, cool), mix(0.70, 0.92, cool)], slot * 3);
    return jelly;
  });

  const rayPaths = [
    [0.0, 1.02, -0.9, 3.1, 0.34, 0.8, 0.125, 0.50], [-0.6, 0.62, -1.7, 3.0, 0.40, 0.7, -0.105, 0.52], [0.8, 1.45, -2.3, 3.6, 0.30, 0.6, 0.090, 0.60],
    [-0.2, 0.25, -3.0, 3.6, 0.50, 0.5, -0.080, 0.62], [0.3, 1.35, 0.9, 3.2, 0.22, 0.4, -0.095, 0.44], [0.0, -0.45, -2.7, 3.4, 0.30, 0.5, 0.100, 0.50],
    [-0.4, 1.9, -1.4, 3.4, 0.35, 0.7, 0.115, 0.55]
  ];
  const rays = crowd(rayGeometry(), material(RAY_VERTEX, RAY_FRAGMENT, {}, { side: T.DoubleSide }), rayPaths.length, 0);
  const rayList = rayPaths.map(([x, y, z, rx, ry, rz, speed, size], slot) => {
    const ray = animal('ray', slot, size, 1.9, 2.2, 1.1);
    ray.path = { x, y, z, rx, ry, rz, speed, start: slot * 2.42 + 0.7 };
    ray.pos.set(x + Math.cos(ray.path.start) * rx, y + Math.sin(ray.path.start * 2 + slot) * ry, z + Math.sin(ray.path.start) * rz);
    ray.face = new T.Vector3(-Math.sin(ray.path.start) * Math.sign(speed), 0, 0.2 * Math.cos(ray.path.start)).normalize();
    ray.flap = random() * TAU;
    const lime = random();
    rays.tint.array.set([mix(0.52, 0.80, lime), 1, mix(0.30, 0.46, lime)], slot * 3);
    return ray;
  });

  const FISH = 34;
  const fish = crowd(fishGeometry(), material(FISH_VERTEX, FISH_FRAGMENT, {}, { side: T.DoubleSide }), FISH, 0);
  const fishList = Array.from({ length: FISH }, (_, slot) => {
    const one = animal('fish', slot, between(0.115, 0.165), 3.4, 2.8, 1.7);
    const angle = slot * 2.39996, r = Math.sqrt((slot + 0.5) / FISH);
    one.offset = new T.Vector3(Math.cos(angle) * r * 0.98, Math.sin(angle) * r * 0.44, between(-0.38, 0.38));
    one.pos.set(-0.4, -0.2, -1.5).add(one.offset);
    one.face = new T.Vector3(1, 0, 0);
    const blue = random();
    fish.tint.array.set([mix(0.08, 0.16, blue), mix(0.36, 0.56, blue), 1], slot * 3);
    return one;
  });
  if (zonePlay) fish.mesh.name = 'Lantern fish';

  const UNITS = 36;
  const colonyPaths = [
    [-0.4, 0.82, 0.22, 2.4, 0.50, 0.40, 0.115, 1.00, 0.2, [0.38, 0.32, 1.0], [1.0, 0.34, 0.66]],
    [0.7, -0.22, -1.95, 2.9, 0.55, 0.60, -0.100, 1.10, 2.3, [0.20, 0.42, 1.0], [0.62, 0.36, 1.0]],
    [-1.4, 1.15, -2.9, 3.1, 0.65, 0.50, 0.085, 1.25, 4.1, [0.52, 0.30, 1.0], [1.0, 0.38, 0.55]],
    [1.6, 0.35, -3.5, 3.5, 0.95, 0.40, 0.075, 1.35, 5.2, [0.24, 0.36, 1.0], [0.90, 0.34, 0.86]]
  ];
  const colonies = crowd(colonyGeometry(), material(COLONY_VERTEX, COLONY_FRAGMENT, {}, veil), colonyPaths.length * UNITS, 4);
  const headAt = (path, time, out) => {
    const angle = path.start + time * path.speed;
    return out.set(path.x + Math.sin(angle) * path.rx, path.y + Math.sin(angle * 2 + path.start) * path.ry, path.z + Math.cos(angle) * path.rz);
  };
  const colonyList = colonyPaths.map(([x, y, z, rx, ry, rz, speed, size, start, headTint, tailTint], slot) => {
    const colony = animal('colony', slot, size, 1, 1, 1);
    colony.path = { x, y, z, rx, ry, rz, speed, start };
    colony.count = UNITS; colony.spacing = 0.074 * size;
    colony.points = new Float32Array(UNITS * 3);
    // Lay the chain along the route its head has just swum, already in a curve.
    for (let k = 0; k < UNITS; k++) {
      headAt(colony.path, -k * colony.spacing / (Math.abs(speed) * rx * 0.8), spot);
      colony.points[k * 3] = spot.x; colony.points[k * 3 + 1] = spot.y; colony.points[k * 3 + 2] = spot.z;
      const t = k / (UNITS - 1);
      colonies.tint.array.set([mix(headTint[0], tailTint[0], t), mix(headTint[1], tailTint[1], t), mix(headTint[2], tailTint[2], t)], (slot * UNITS + k) * 3);
    }
    return colony;
  });

  const CORALS = 20;
  const corals = crowd(coralGeometry(), material(CORAL_VERTEX, CORAL_FRAGMENT, {}, {}), CORALS, 0);
  const coralList = Array.from({ length: CORALS }, (_, slot) => {
    const near = slot < 12;
    const x = near ? mix(-2.75, 1.15, (slot + between(0.1, 0.9)) / 12) : between(-3.4, 2.9);
    const z = near ? between(0.8, 2.0) : between(-2.6, -0.2);
    const y = floorAt(x, z) - 0.04, height = near ? between(1.20, 1.95) : between(0.9, 1.5);
    matrix.makeRotationY(random() * TAU);
    matrix.scale(scaleBy.setScalar(height)).setPosition(x, y, z);
    corals.mesh.setMatrixAt(slot, matrix);
    corals.tint.array.set([1, mix(0.20, 0.34, random()), mix(0.30, 0.52, random())], slot * 3);
    return { slot, x, y, z, height, bx: 0, bz: 0, vx: 0, vz: 0, phase: random() * TAU, starts: [-99, -99, -99], amps: [0, 0, 0], cursor: 0, readyAt: 0 };
  });

  // ---- drifting water ------------------------------------------------------------
  // One pool, three crisp shapes: sinking snow that ignites when stirred, sparks
  // struck by fast hands, and mineral flakes on their way to a ledge.
  // — Claude Opus 5.6
  const SNOW = 1080, SPARKS = 460, FLAKES = 200, MOTES = SNOW + SPARKS + FLAKES;
  const quad = () => {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return geometry;
  };
  const moteGeometry = quad();
  moteGeometry.instanceCount = MOTES;
  const moteStream = (name, size) => {
    const attribute = new T.InstancedBufferAttribute(new Float32Array(MOTES * size), size).setUsage(T.DynamicDrawUsage);
    moteGeometry.setAttribute(name, attribute);
    return attribute;
  };
  const moteSpot = moteStream('aSpot', 4), moteFx = moteStream('aFx', 4), moteGo = moteStream('aGo', 2);
  const moteVel = new Float32Array(MOTES * 3), moteLife = new Float32Array(MOTES), moteSpan = new Float32Array(MOTES).fill(1);
  const flakeHome = new Int16Array(FLAKES).fill(-1);
  for (let i = 0; i < MOTES; i++) {
    const snow = i < SNOW;
    moteSpot.array[i * 4] = between(-6.5, 6.5);
    moteSpot.array[i * 4 + 1] = between(-5, 5);
    moteSpot.array[i * 4 + 2] = snow ? between(-4.2, 2.6) : 0;
    moteSpot.array[i * 4 + 3] = snow ? between(0.006, 0.017) : 0.0001;
    moteFx.array[i * 4 + 1] = snow ? 0 : i < SNOW + SPARKS ? 1 : 2;
    moteFx.array[i * 4 + 2] = random() * TAU;
    moteFx.array[i * 4 + 3] = random();
  }
  add(new T.Mesh(moteGeometry, material(MOTE_VERTEX, MOTE_FRAGMENT, {}, veil)), 7);
  let sparkCursor = 0, flakeCursor = 0;
  function strikeSpark(x, y, z, vx, vy, vz, span, size) {
    const i = SNOW + sparkCursor;
    sparkCursor = (sparkCursor + 1) % SPARKS;
    moteSpot.array[i * 4] = x; moteSpot.array[i * 4 + 1] = y; moteSpot.array[i * 4 + 2] = z; moteSpot.array[i * 4 + 3] = size;
    moteVel[i * 3] = vx; moteVel[i * 3 + 1] = vy; moteVel[i * 3 + 2] = vz;
    moteLife[i] = moteSpan[i] = span;
  }
  function shedFlake(x, y, z, vx, vy, ledge) {
    const f = flakeCursor, i = SNOW + SPARKS + f;
    flakeCursor = (flakeCursor + 1) % FLAKES;
    flakeHome[f] = ledge.index;
    moteSpot.array[i * 4] = x; moteSpot.array[i * 4 + 1] = y; moteSpot.array[i * 4 + 2] = z; moteSpot.array[i * 4 + 3] = between(0.012, 0.024);
    moteVel[i * 3] = vx; moteVel[i * 3 + 1] = vy; moteVel[i * 3 + 2] = 0;
    moteLife[i] = moteSpan[i] = 5;
  }

  // ---- the far lights and what hides them -------------------------------------------
  {
    const count = 640, geometry = quad();
    geometry.instanceCount = count;
    const at = new Float32Array(count * 4), fx = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const z = between(-24, -13.4), side = between(-1, 1);
      at.set([side * 19, between(-3.4, 8.2) * (z / -20), z, between(0.12, 0.30)], i * 4);
      fx.set([Math.floor(random() * 3), random(), random(), between(-0.8, 0.8)], i * 4);
    }
    geometry.setAttribute('aSpot', new T.InstancedBufferAttribute(at, 4));
    geometry.setAttribute('aFx', new T.InstancedBufferAttribute(fx, 4));
    add(new T.Mesh(geometry, material(DEEP_VERTEX, DEEP_FRAGMENT, { uLife: life, uDeep: deep }, veil)), 0);
  }
  const giant = add(new T.Mesh(leviathanGeometry(),
    material(BODY_VERTEX, BODY_FRAGMENT, { uLevi: levi, uFarLamp: farLamp }, { side: T.DoubleSide })));
  const brushed = quad();
  {
    const count = 1200;
    brushed.instanceCount = count;
    const at = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) at.set([between(-13, 13), between(-2.6, 3.8), between(0, 0.25), random()], i * 4);
    brushed.setAttribute('aSpot', new T.InstancedBufferAttribute(at, 4));
  }
  const brushMesh = add(new T.Mesh(brushed, material(BRUSH_VERTEX, BRUSH_FRAGMENT, { uLevi: levi }, veil)), 1);

  // ================================================================ behaviour

  let now = 0, waveCursor = 0;
  const cam = { x: 0, y: 0, z: 8 };
  const hand = { x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, speed: 0, known: false };
  const press = { on: false, at: 0, travel: 0, looked: false };
  const sea = { lamp: 0, releasedAt: -99, look: 0, totalLook: 0, still: 0, engaged: false };
  const answer = { stage: 0, at: 0, power: 0, count: 0, tries: 0, from: null };
  const taps = { count: 0, last: -99, x: 0, y: 0 };
  const giantState = { active: false, heading: 1, travel: 0, alarm: 0, drop: 0, readyAt: 0, passes: 0 };
  let nextCall = 0.9, lastTouch = 0;

  // Let someone teach the school a drawing. Each pearl left in the lamp's
  // wake marks a place for a real fish. Store only one stroke and one school
  // of targets so drawing for minutes costs the same as a brief swipe.
  // — GPT-6.3 Astra
  const trace = zonePlay && {
    marks: Array.from({ length: 128 }, () => new T.Vector3()),
    places: Array.from({ length: FISH }, () => new T.Vector2()),
    drawing: Array.from({ length: FISH }, () => new T.Vector2()),
    count: 0, spacing: 0, loop: false, start: -99, direction: 1, phase: 0,
    wake: add(new T.InstancedMesh(new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({ color: 0xb1fafd, transparent: true, opacity: 0.68, depthWrite: false }), FISH), 6)
  };
  if (trace) {
    trace.wake.name = 'Lamp scales';
    trace.wake.visible = false;
    trace.wake.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }

  // Distance along the stroke lives in z. Halving the samples retains the
  // first point and true length even for very uneven hand speeds. — GPT-6.3 Astra
  function drawWithLamp() {
    const { marks } = trace;
    const last = marks[trace.count - 1];
    const gap = Math.hypot(last.x - hand.x, last.y - hand.y);
    if (gap < trace.spacing) return;
    const length = last.z + gap;
    if (trace.count === marks.length) {
      trace.count /= 2;
      trace.spacing *= 2;
      for (let i = 1; i < trace.count; i++) marks[i].copy(marks[i * 2]);
    }
    marks[trace.count++].set(hand.x, hand.y, length);
    if (length < 0.22) return;
    const { wake } = trace;
    const closed = length > 3.1 && Math.hypot(hand.x - marks[0].x, hand.y - marks[0].y) < 0.58;
    wake.material.color.setHex(closed ? 0xffcc62 : 0xb1fafd);
    wake.count = Math.min(FISH, 1 + Math.ceil(length / 0.15));
    wake.visible = true;
    const join = closed ? Math.hypot(hand.x - marks[0].x, hand.y - marks[0].y) : 0;
    for (let k = 0, i = 1; k < FISH; k++) {
      const d = (length + join) * k / (closed ? FISH : FISH - 1);
      while (i < trace.count - 1 && marks[i].z < d) i++;
      const a = d > length ? marks[trace.count - 1] : marks[i - 1];
      const b = d > length ? marks[0] : marks[i];
      const f = (d - a.z) / (d > length ? join : b.z - a.z);
      const point = trace.drawing[k];
      point.set(mix(a.x, b.x, f), mix(a.y, b.y, f));
    }
    for (let k = 0; k < wake.count; k++) {
      const p = trace.drawing[Math.round(k * (FISH - 1) / (wake.count - 1))];
      const r = k === 0 ? 0.065 : 0.028;
      matrix.makeScale(r, r * 1.45, r).setPosition(p.x, p.y, 0);
      wake.setMatrixAt(k, matrix);
    }
    wake.instanceMatrix.needsUpdate = true;
    trace.closed = closed;
  }

  // The pointer ray meets the plane z = 0; slide along it to any other depth.
  // — Claude Opus 5.6
  const handX = z => cam.x + (hand.x - cam.x) * (cam.z - z) / cam.z;
  const handY = z => cam.y + (hand.y - cam.y) * (cam.z - z) / cam.z;
  const oldHandX = z => cam.x + (hand.px - cam.x) * (cam.z - z) / cam.z;
  const oldHandY = z => cam.y + (hand.py - cam.y) * (cam.z - z) / cam.z;
  function distanceToStroke(x, y, z) {
    const ax = oldHandX(z), ay = oldHandY(z), bx = handX(z) - ax, by = handY(z) - ay;
    const t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by + 1e-6), 0, 1);
    return Math.hypot(x - ax - bx * t, y - ay - by * t);
  }

  // ---- signals passed from neighbour to neighbour ------------------------------------
  const N = animals.length, LINKS = 7, NEAREST = 4;
  const links = new Int16Array(N * LINKS).fill(-1), rank = new Float32Array(LINKS);
  const meeting = { d: 0, a: 0, b: 0 };
  let linkCursor = 0;

  // Closest approach of two animals. A colony can be met anywhere along its chain.
  // — Claude Opus 5.6
  function meet(a, b) {
    let best = Infinity;
    for (let i = 0; i < a.count; i += 5) {
      const ax = a.points ? a.points[i * 3] : a.pos.x, ay = a.points ? a.points[i * 3 + 1] : a.pos.y, az = a.points ? a.points[i * 3 + 2] : a.pos.z;
      for (let j = 0; j < b.count; j += 5) {
        const dx = (b.points ? b.points[j * 3] : b.pos.x) - ax;
        const dy = (b.points ? b.points[j * 3 + 1] : b.pos.y) - ay;
        const dz = ((b.points ? b.points[j * 3 + 2] : b.pos.z) - az) * 0.5;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < best) { best = d2; meeting.a = i; meeting.b = j; }
      }
    }
    meeting.d = Math.sqrt(best);
    return meeting.d;
  }
  function rankIn(row, from, to, j, d) {
    for (let k = from; k < to; k++) if (d < rank[k]) {
      for (let m = to - 1; m > k; m--) { rank[m] = rank[m - 1]; links[row + m] = links[row + m - 1]; }
      rank[k] = d; links[row + k] = j;
      return;
    }
  }
  // Four nearest of any kind, then three of other kinds, so a tight school still
  // hands its signal on to somebody else. — Claude Opus 5.6
  function relink(i) {
    const row = i * LINKS;
    rank.fill(Infinity);
    links.fill(-1, row, row + LINKS);
    for (let j = 0; j < N; j++) if (j !== i) {
      const d = meet(animals[i], animals[j]);
      rankIn(row, 0, NEAREST, j, d);
      if (animals[j].kind !== animals[i].kind) rankIn(row, NEAREST, LINKS, j, d);
    }
  }
  function linked(i, j) {
    for (let k = 0; k < LINKS; k++) if (links[i * LINKS + k] === j || links[j * LINKS + k] === i) return true;
    return false;
  }

  const signals = Array.from({ length: 12 }, () => ({
    on: false, reach: 0, x: 0, y: 0, due: new Float64Array(N), power: new Float32Array(N), entry: new Int16Array(N), done: new Uint8Array(N)
  }));
  let signalCursor = 0;

  function light(it, strength, entry) {
    const k = it.cursor;
    it.cursor = (k + 1) % 3;
    it.starts[k] = now; it.amps[k] = strength;
    if (it.entries) it.entries[k] = entry;
    it.dark = false;
  }
  function callFrom(first, strength, delay, reach = 99) {
    let signal = signals.find(isFree);
    if (!signal) { signal = signals[signalCursor]; signalCursor = (signalCursor + 1) % signals.length; }
    signal.on = true; signal.reach = reach;
    signal.x = first.points ? first.points[Math.floor(first.count / 2) * 3] : first.pos.x;
    signal.y = first.points ? first.points[Math.floor(first.count / 2) * 3 + 1] : first.pos.y;
    signal.due.fill(Infinity); signal.done.fill(0);
    signal.due[first.index] = now + delay;
    signal.power[first.index] = strength;
    signal.entry[first.index] = first.points ? Math.floor(first.count / 2) : 0;
    waves[waveCursor].set(signal.x, signal.y, now + delay, strength * (reach > 6 ? 1 : 0.45));
    waveCursor = (waveCursor + 1) % WAVES;
  }
  const isFree = signal => !signal.on;
  function passOn(signal, i) {
    const from = animals[i], strength = signal.power[i] * 0.955;
    if (strength < 0.13) return false;
    let passed = false;
    for (let j = 0; j < N; j++) {
      if (signal.done[j] || !linked(i, j)) continue;
      const to = animals[j];
      meet(from, to);
      const run = from.points ? Math.abs(meeting.a - signal.entry[i]) * from.spacing / CHAIN_SPEED : 0;
      const at = now + REACTION + run + meeting.d / SIGNAL_SPEED;
      const x = to.points ? to.points[meeting.b * 3] : to.pos.x, y = to.points ? to.points[meeting.b * 3 + 1] : to.pos.y;
      if (Math.hypot(x - signal.x, y - signal.y) > signal.reach || at >= signal.due[j]) continue;
      signal.due[j] = at; signal.power[j] = strength; signal.entry[j] = meeting.b;
      passed = true;
    }
    return passed;
  }
  function runSignals() {
    for (const signal of signals) {
      if (!signal.on) continue;
      let waiting = false;
      for (let i = 0; i < N; i++) {
        if (signal.done[i]) continue;
        if (signal.due[i] <= now) {
          signal.done[i] = 1;
          light(animals[i], signal.power[i], signal.entry[i]);
          if (passOn(signal, i)) waiting = true;
        } else if (signal.due[i] < Infinity) waiting = true;
      }
      signal.on = waiting;
    }
  }
  // While the lamp opens, the shaders fade old fronts themselves; they are only
  // erased on release, so none can reappear inside the silence. — Claude Opus 5.6
  function silence(eraseFronts) {
    for (const signal of signals) signal.on = false;
    if (eraseFronts) for (const wave of waves) wave.w = 0;
    answer.stage = 0; taps.count = 0;
  }

  // Where an animal appears on the hand's own plane. — Claude Opus 5.6
  const seenX = (x, z) => cam.x + (x - cam.x) * cam.z / (cam.z - z);
  const seenY = (y, z) => cam.y + (y - cam.y) * cam.z / (cam.z - z);
  function seenDistance(it, x, y) {
    if (!it.points) return Math.hypot(seenX(it.pos.x, it.pos.z) - x, seenY(it.pos.y, it.pos.z) - y);
    let best = Infinity;
    for (let k = 0; k < it.count; k += 4) {
      const z = it.points[k * 3 + 2];
      best = Math.min(best, Math.hypot(seenX(it.points[k * 3], z) - x, seenY(it.points[k * 3 + 1], z) - y));
    }
    return best;
  }
  function nearestTo(x, y) {
    let best = animals[0], close = Infinity;
    for (const it of animals) {
      const d = seenDistance(it, x, y);
      if (d < close) { close = d; best = it; }
    }
    return best;
  }
  function farthestFrom(x, y) {
    let best = animals[0], far = -1;
    for (const it of animals) {
      if (it.points) continue;
      const sx = seenX(it.pos.x, it.pos.z), sy = seenY(it.pos.y, it.pos.z);
      if (Math.abs(sx) > 3 || Math.abs(sy) > 1.5) continue;
      const d = Math.hypot(sx - x, sy - y);
      if (d > far) { far = d; best = it; }
    }
    return best;
  }

  // ---- the hand -------------------------------------------------------------------
  function burst(count, force) {
    for (let k = 0; k < count; k++) {
      const angle = (k + random()) / count * TAU, speed = force * between(0.45, 1);
      strikeSpark(hand.x + Math.cos(angle) * 0.04, hand.y + Math.sin(angle) * 0.04, between(-0.05, 0.15),
        Math.cos(angle) * speed, Math.sin(angle) * speed, between(-0.2, 0.2), between(0.5, 1.15), between(0.012, 0.026));
    }
  }
  function beginPress() {
    press.on = true; press.at = now; press.travel = 0; press.looked = false;
    if (trace) {
      trace.count = 1; trace.spacing = 0.065;
      trace.marks[0].set(hand.x, hand.y, 0);
    }
    lastTouch = now;
    burst(24, 1.15);
  }
  function endPress(complete) {
    press.on = false;
    if (trace) trace.wake.visible = false;
    lastTouch = now;
    const held = now - press.at;
    if (press.looked) {
      // The heart of the zone. Letting go gives a full second of nothing, one small
      // answer, a breath, and only then the wave. — Claude Opus 5.6
      sea.look = held; sea.totalLook += held;
      sea.releasedAt = now; sea.still = 0; sea.engaged = true;
      silence(true);
      answer.stage = 1; answer.at = now + 1.05; answer.count = 0; answer.tries = 0;
      answer.power = clamp(0.40 + 0.15 * held, 0.44, 0.92);
      for (const it of animals) { it.dark = true; it.whisperAt = 0; it.wakeBy = now + 7 + random() * 2.5; }
      nextCall = now + 13;
      if (trace && complete && trace.marks[trace.count - 1].z >= 1.4) {
        for (let i = 0; i < FISH; i++) trace.places[i].copy(trace.drawing[i]);
        trace.loop = trace.closed; trace.start = now; trace.phase = 0; trace.direction = 1;
      }
      return;
    }
    if (trace && complete && now - trace.start > 1.2 && now - trace.start < 7 && press.travel < 0.35) {
      trace.direction *= -1;
      callFrom(fishList[trace.direction > 0 ? 0 : FISH - 1], 0.95, 0);
    }
    callFrom(nearestTo(hand.x, hand.y), 0.85, 0.10);
    nextCall = Math.max(nextCall, now + 7);
    if (press.travel < 0.35) {
      taps.count = Math.min(5, now - taps.last < 1.2 ? taps.count + 1 : 1);
      taps.last = now; taps.x = hand.x; taps.y = hand.y;
    }
  }

  // Natural calls, the answer after a look, and echoes that count the taps back.
  // — Claude Opus 5.6
  function converse() {
    if (sea.lamp > 0.25 || giantState.active) return;
    if (answer.stage === 1 && now >= answer.at) {
      answer.from = nearestTo(hand.x, hand.y);
      light(answer.from, 0.75, answer.from.points ? 18 : 0);
      answer.stage = 2; answer.at = now + 0.78;
    } else if (answer.stage === 2 && now >= answer.at) {
      callFrom(answer.from, answer.power, 0, 1.6 + answer.power * 6.2);
      answer.stage = 3; answer.at = now + 4.6; answer.count = 1;
    } else if (answer.stage === 3 && now >= answer.at) {
      if (sea.still > 2.2) {
        const power = Math.min(1.15, answer.power + 0.17 * answer.count + 0.02 * sea.still);
        callFrom(nearestTo(hand.x, hand.y), power, 0);
        answer.count++;
      }
      answer.at = now + 4.6;
      // A restless visitor gets the ordinary life of the place back after a while.
      if (++answer.tries > 4) answer.stage = 0;
      nextCall = now + 8;
    }
    if (taps.count && now - taps.last > 0.95 && !press.on) {
      const far = farthestFrom(taps.x, taps.y);
      for (let k = 0; k < taps.count; k++) callFrom(far, 0.95, 1.0 + k * 0.55);
      nextCall = now + 9;
      taps.count = 0;
    }
    if (now >= nextCall && answer.stage === 0) {
      // The largest jelly speaks first, so the opening strip shows the law at once.
      if (now < 3) callFrom(jellyList[8], 0.85, 0);
      else callFrom(animals[Math.floor(random() * N) % N], 0.62, 0);
      nextCall = now + between(8, 13);
    }
  }

  // ---- moving bodies ----------------------------------------------------------------
  const wish = new T.Vector3(), nearAxis = new T.Vector3(), hint = new T.Vector3();
  const gone = { x: 0, y: 0, d: 0 };
  function fromHand(x, y, z) {
    gone.x = x - handX(z); gone.y = y - handY(z);
    gone.d = Math.hypot(gone.x, gone.y) + 1e-4;
    gone.x /= gone.d; gone.y /= gone.d;
    return gone.d;
  }
  function calmness() {
    return press.on ? 0 : ease(3, 11, sea.still) * (sea.engaged ? 1 : 0.4);
  }
  function feel(it, d, dt) {
    const lit = sea.lamp > 0.2;
    if (lit && d < (now - press.at) * 3.0 + 0.5) it.dark = true;
    if (it.dark && !lit && now > it.wakeBy) it.dark = false;
    const rest = giantState.active ? 0.20 : 0.82;
    it.live = approach(it.live, it.dark ? 0 : rest, it.dark ? 5 : 1.3, dt);
    if (lit || now - sea.releasedAt < 1) for (let k = 0; k < 3; k++) it.amps[k] *= Math.exp(-9 * dt);
    const scare = Math.max(clamp(1.25 - d / 1.9, 0, 1) * sea.lamp, clamp(1 - d / 0.8, 0, 1) * ease(3, 6, hand.speed));
    it.fear = approach(it.fear, scare, scare > it.fear ? 6 : 0.8, dt);
    if (it.whisperAt && now >= it.whisperAt) { light(it, 0.50, 0); it.whisperAt = 0; }
  }
  function swim(it, dt) {
    const d = fromHand(it.pos.x, it.pos.y, it.pos.z);
    feel(it, d, dt);
    const push = sea.lamp * clamp(1 - d / 1.8, 0, 1) * 1.15 * it.nerves;
    wish.x += gone.x * push; wish.y += gone.y * push * 0.8; wish.z -= push * 0.55;
    const calm = calmness();
    if (calm > 0 && d < 3 && d > 0.7) { wish.x -= gone.x * calm * 0.10; wish.y -= gone.y * calm * 0.10; }
    if (hand.speed > 0.25 && d < 0.95) {
      const pull = (1 - d / 0.95) * 0.24;
      wish.x += hand.vx * pull; wish.y += hand.vy * pull;
      if (hand.speed > 2.6) { wish.x += gone.x * it.nerves * 0.7; wish.y += gone.y * it.nerves * 0.5; }
    }
    if (giantState.active) wish.x += giantState.heading * 0.07;
    for (const shape of heroShapes) {
      const h = (it.pos.y - shape.base[1]) / shape.height;
      if (h < 0 || h > 1.08) continue;
      shape.axis(h, nearAxis);
      const dx = it.pos.x - nearAxis.x, dz = it.pos.z - nearAxis.z, room = shape.taper(h) * 1.15 + it.size * 0.36;
      const gap = Math.hypot(dx, dz) + 1e-4;
      if (gap < room) {
        const force = (1 - gap / room) * 1.6;
        wish.x += dx / gap * force; wish.z += dz / gap * force;
      }
    }
    it.vel.lerp(wish, 1 - Math.exp(-it.agility * dt));
    it.vel.clampLength(0, it.topSpeed);
    it.pos.addScaledVector(it.vel, dt);
  }
  function writeState(group, it, z, w) {
    const at = it.slot * 3;
    for (let k = 0; k < 3; k++) {
      group.age.array[at + k] = Math.min(99, now - it.starts[k]);
      group.amp.array[at + k] = it.amps[k];
    }
    const s = it.slot * 4;
    group.state.array[s] = it.live; group.state.array[s + 1] = it.fear;
    group.state.array[s + 2] = z; group.state.array[s + 3] = w;
  }
  function faceAlong(it, rate, dt) {
    const speed = it.vel.length();
    if (speed > 0.03) {
      hint.copy(it.vel).divideScalar(speed);
      it.face.lerp(hint, 1 - Math.exp(-rate * dt));
      if (it.face.lengthSq() < 0.01) it.face.copy(hint);
      it.face.normalize();
    }
    return speed;
  }

  function moveJellies(dt) {
    for (const jelly of jellyList) {
      const { home, sway, phase } = jelly;
      wish.set(
        home.x + Math.sin(now * sway[0] + phase) * 0.34,
        home.y + Math.sin(now * sway[1] + phase * 2.1) * 0.20,
        home.z + Math.sin(now * sway[2] + phase * 0.7) * 0.22).sub(jelly.pos).multiplyScalar(0.42);
      swim(jelly, dt);
      turn.setFromEuler(tilt.set(jelly.vel.y * 0.25 + 0.10 * Math.sin(now * 0.31 + phase), now * 0.10 + phase, -jelly.vel.x * 0.75 + 0.12 * Math.sin(now * 0.27 + phase), 'ZXY'));
      matrix.compose(jelly.pos, turn, scaleBy.setScalar(jelly.size));
      jellies.mesh.setMatrixAt(jelly.slot, matrix);
      writeState(jellies, jelly, phase, clamp(jelly.vel.x * 0.5, -0.5, 0.5));
    }
    refresh(jellies);
  }

  function moveRays(dt) {
    for (const ray of rayList) {
      const { path } = ray, angle = path.start + now * path.speed;
      wish.set(path.x + Math.cos(angle) * path.rx, path.y + Math.sin(angle * 2 + ray.slot) * path.ry, path.z + Math.sin(angle) * path.rz)
        .sub(ray.pos).multiplyScalar(0.9);
      swim(ray, dt);
      const speed = faceAlong(ray, 2.0, dt);
      ray.flap = (ray.flap + dt * (1.5 + speed * 1.5 + ray.fear * 3)) % (TAU * 8);
      // Backs tip away from the visitor, so the lantern belly is what you see.
      axisZ.copy(ray.face);
      axisX.crossVectors(hint.set(-axisZ.x * 0.15, 0.72, -0.69), axisZ).normalize();
      axisY.crossVectors(axisZ, axisX);
      matrix.makeBasis(axisX, axisY, axisZ).scale(scaleBy.setScalar(ray.size)).setPosition(ray.pos);
      rays.mesh.setMatrixAt(ray.slot, matrix);
      writeState(rays, ray, ray.flap, ray.phase);
      if (ray.fear > 0.35 && speed > 0.5 && random() < dt * 22) {
        const tip = random() < 0.5 ? -1 : 1;
        spot.copy(ray.pos).addScaledVector(axisX, tip * ray.size * 0.92);
        strikeSpark(spot.x, spot.y, spot.z, -ray.vel.x * 0.15, -ray.vel.y * 0.15, 0, between(0.5, 1.1), between(0.010, 0.019));
      }
    }
    refresh(rays);
  }

  function moveFish(dt) {
    const lead = now * 0.135 + 0.4;
    const lx = -0.25 + Math.sin(lead) * 2.3, ly = -0.18 + Math.sin(lead * 2.3) * 0.42, lz = -1.55 + Math.cos(lead) * 0.75;
    const twist = Math.sin(now * 0.22) * 0.6, c = Math.cos(twist), s = Math.sin(twist);
    const age = trace ? now - trace.start : 99;
    const gather = ease(0, 0.9, age) * (1 - ease(6.5, 8.5, age));
    if (gather) trace.phase += dt * trace.direction * ease(1.4, 2.7, age) * 0.22;
    for (const one of fishList) {
      // phase is the tail beat and runs fast; place in the school drifts slowly.
      const { offset, phase } = one, place = one.slot * 1.7;
      wish.set(
        lx + offset.x * c - offset.z * s + Math.sin(now * 0.7 + place) * 0.06,
        ly + offset.y + Math.sin(now * 0.9 + place * 2) * 0.05,
        lz + offset.x * s + offset.z * c).sub(one.pos).multiplyScalar(1.3);
      let shine = 0;
      if (gather) {
        // Honour the sea's initial silence. Then a travelling light picks out
        // the line, or the fish circulate around a closed picture. A tap
        // reverses the current without teleporting any fish. — GPT-6.3 Astra
        const index = (one.slot + (trace.loop ? trace.phase * FISH : 0) + FISH * 2) % FISH;
        const a = trace.places[Math.floor(index)], b = trace.places[(Math.floor(index) + 1) % FISH];
        const f = index % 1, z = 0.38 + offset.z * 0.60;
        const px = mix(a.x, b.x, f), py = mix(a.y, b.y, f);
        spot.set(px + (cam.x - px) * z / cam.z, py + (cam.y - py) * z / cam.z, z);
        wish.lerp(spot.sub(one.pos).multiplyScalar(3.1), gather);
        const u = one.slot / FISH;
        const crest = 0.5 + 0.5 * Math.cos(TAU * (u - 1.9 * trace.phase));
        shine = gather * ease(1.2 + u * 0.8, 1.65 + u * 0.8, age) * (0.46 + 2.3 * crest ** 5);
      }
      swim(one, dt);
      const speed = faceAlong(one, 4.5, dt);
      one.phase = (phase + dt * (4 + speed * 9)) % (TAU * 100);
      axisZ.copy(one.face);
      axisX.crossVectors(hint.set(0, 1, 0), axisZ);
      if (axisX.lengthSq() < 0.01) axisX.set(1, 0, 0);
      axisX.normalize();
      axisY.crossVectors(axisZ, axisX);
      matrix.makeBasis(axisX, axisY, axisZ).scale(scaleBy.setScalar(one.size)).setPosition(one.pos);
      fish.mesh.setMatrixAt(one.slot, matrix);
      writeState(fish, one, one.phase, shine);
    }
    refresh(fish);
  }

  // A chain only knows its head; every member simply follows the one in front.
  // — Claude Opus 5.6
  function moveColonies(dt) {
    for (const colony of colonyList) {
      const p = colony.points;
      let closest = Infinity;
      headAt(colony.path, now, wish);
      const follow = 1 - Math.exp(-1.3 * dt);
      for (let k = 0; k < 3; k++) p[k] += (wish.getComponent(k) - p[k]) * follow;
      const link = colony.spacing * (1 - 0.36 * colony.fear);
      for (let k = 0; k < UNITS; k++) {
        const i = k * 3, d = fromHand(p[i], p[i + 1], p[i + 2]);
        closest = Math.min(closest, d);
        const push = sea.lamp * clamp(1 - d / 1.4, 0, 1) * 0.75 * dt;
        p[i] += gone.x * push; p[i + 1] += gone.y * push; p[i + 2] = Math.max(-4.5, p[i + 2] - push * 0.5);
        if (hand.speed > 0.25 && d < 0.75) {
          const pull = (1 - d / 0.75) * 0.30 * dt;
          p[i] += hand.vx * pull; p[i + 1] += hand.vy * pull;
        }
        if (k > 0) {
          const dx = p[i] - p[i - 3], dy = p[i + 1] - p[i - 2], dz = p[i + 2] - p[i - 1];
          const fit = link / (Math.hypot(dx, dy, dz) + 1e-5);
          p[i] = p[i - 3] + dx * fit; p[i + 1] = p[i - 2] + dy * fit; p[i + 2] = p[i - 1] + dz * fit;
        }
      }
      feel(colony, closest, dt);
      const middle = Math.floor(UNITS / 2) * 3;
      colony.pos.set(p[middle], p[middle + 1], p[middle + 2]);
      for (let k = 0; k < UNITS; k++) {
        const slot = colony.slot * UNITS + k, i = k * 3, a = Math.max(0, k - 1) * 3, b = Math.min(UNITS - 1, k + 1) * 3;
        axisY.set(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]).normalize();
        axisZ.set(0, 0, 1).addScaledVector(axisY, -axisY.z);
        if (axisZ.lengthSq() < 0.01) axisZ.set(1, 0, 0).addScaledVector(axisY, -axisY.x);
        axisZ.normalize();
        axisX.crossVectors(axisY, axisZ);
        // Members alternate sides with a slow twist, like leaves on a stem.
        const roll = k * Math.PI + k * 0.21 + 0.5 * Math.sin(now * 0.3 + colony.phase), c = Math.cos(roll), s = Math.sin(roll);
        hint.copy(axisX).multiplyScalar(c).addScaledVector(axisZ, s);
        axisZ.multiplyScalar(c).addScaledVector(axisX, -s);
        const bell = k < 9, t = k / UNITS;
        const size = colony.size * (bell ? mix(0.070, 0.112, k / 8) : mix(0.108, 0.052, t));
        matrix.makeBasis(hint, axisY, axisZ).scale(scaleBy.setScalar(size)).setPosition(p[i], p[i + 1], p[i + 2]);
        colonies.mesh.setMatrixAt(slot, matrix);
        let level = 0;
        for (let m = 0; m < 3; m++) {
          const x = now - colony.starts[m] - Math.abs(k - colony.entries[m]) * colony.spacing / CHAIN_SPEED;
          if (x > 0) level += colony.amps[m] * Math.min(1, x / 0.07) * Math.exp(-x * 2.5);
        }
        colonies.amp.array[slot * 3] = level;
        const state = slot * 4;
        colonies.state.array[state] = colony.live * (0.72 + 0.28 * Math.sin(now * 1.7 - k * 0.42));
        colonies.state.array[state + 1] = colony.fear;
        colonies.state.array[state + 2] = colony.phase + k * 0.55;
        colonies.state.array[state + 3] = bell ? 0 : colony.size * (0.14 + 0.36 * Math.sin(Math.PI * t)) * (0.75 + 0.25 * Math.sin(k * 2.1));
      }
    }
    refresh(colonies);
  }

  function bendCorals(dt) {
    for (const coral of coralList) {
      const midY = coral.y + coral.height * 0.72;
      const d = distanceToStroke(coral.x + coral.bx * coral.height * 0.5, clamp(handY(coral.z), midY - coral.height * 0.4, midY + coral.height * 0.35), coral.z);
      let fx = -20 * coral.bx - 2.6 * coral.vx, fz = -20 * coral.bz - 2.6 * coral.vz;
      if (d < 0.55 && hand.speed > 0.1) {
        const k = 1 - d / 0.55;
        fx += clamp(hand.vx, -5, 5) * k * 5; fz -= hand.speed * k * 1.4;
        if (hand.speed > 0.7 && sea.lamp < 0.3 && now > coral.readyAt) {
          coral.readyAt = now + 0.75;
          light(coral, 0.85, 0);
        }
      }
      if (giantState.active) fx += giantState.heading * 2.2;
      coral.vx += fx * dt; coral.vz += fz * dt;
      coral.bx = clamp(coral.bx + coral.vx * dt, -0.75, 0.75);
      coral.bz = clamp(coral.bz + coral.vz * dt, -0.6, 0.6);
      for (let k = 0; k < 3; k++) {
        corals.age.array[coral.slot * 3 + k] = Math.min(99, now - coral.starts[k]);
        corals.amp.array[coral.slot * 3 + k] = coral.amps[k] * (1 - sea.lamp);
      }
      const s = coral.slot * 4;
      corals.state.array[s] = life.value * (0.55 + 0.45 * Math.sin(now * 0.5 + coral.phase)) * 0.8;
      corals.state.array[s + 1] = coral.bx; corals.state.array[s + 2] = coral.bz; corals.state.array[s + 3] = coral.phase;
    }
    corals.age.needsUpdate = corals.amp.needsUpdate = corals.state.needsUpdate = true;
  }

  // ---- cold water into hot smoke ---------------------------------------------------
  // Continue a half-built shelf first, then start the nearest bare spot. Any swipe
  // therefore leaves something a visitor can find again. — Claude Opus 5.6
  function shelfFor(plumeIndex, x, y) {
    let best = null, score = Infinity;
    for (const ledge of ledges) {
      if (ledge.plume !== plumeIndex || ledge.food >= 1.3) continue;
      const stage = ledge.food >= 1 ? 6 : ledge.food > 0 ? 0 : 3;
      const d = stage + Math.hypot(ledge.at.x - x, ledge.at.y - y);
      if (d < score) { score = d; best = ledge; }
    }
    return best;
  }
  function blowSmoke(dt) {
    plumes.forEach((plume, index) => {
      const { ox, oz, vx, vz, nodes, mouth } = plume;
      const carry = Math.min(1, plume.rise * dt / plume.step), slow = Math.exp(-1.0 * dt);
      const drift = 0.105 + 0.045 * Math.sin(now * 0.21 + index * 1.7) + 0.035 * Math.sin(now * 0.53 + index);
      let stirred = 0, sx = 0, sy = 0;
      for (let i = PLUME_NODES - 1; i > 0; i--) {
        ox[i] += (ox[i - 1] - ox[i]) * carry; oz[i] += (oz[i - 1] - oz[i]) * carry;
        vx[i] += (vx[i - 1] - vx[i]) * carry; vz[i] += (vz[i - 1] - vz[i]) * carry;
        const x = mouth[0] + ox[i], y = mouth[1] + i * plume.step, z = mouth[2] + oz[i];
        const reach = 0.30 + plume.lip + i * 0.03, d = distanceToStroke(x, y, z);
        if (d < reach && hand.speed > 0.12) {
          const k = 1 - d / reach;
          vx[i] += clamp(hand.vx, -5, 5) * k * dt * 6.5;
          vz[i] -= Math.min(hand.speed, 5) * k * dt * 1.6;
          if (k > stirred) { stirred = k; sx = x; sy = y; }
        }
        vx[i] = clamp(vx[i] * slow, -1.7, 1.7); vz[i] = clamp(vz[i] * slow, -0.9, 0.9);
        ox[i] = clamp(ox[i] + (vx[i] + drift + (giantState.active ? giantState.heading * 0.10 : 0)) * dt, -1.7, 2.3);
        oz[i] = clamp(oz[i] + vz[i] * dt, -0.9, 0.3);
      }
      for (let i = 0; i < PLUME_NODES; i++) {
        nodes[i].set(mouth[0] + ox[i], mouth[1] - plume.lip * 0.35 + i * plume.step, mouth[2] + oz[i], plume.lip * 0.80 + i * plume.spread);
      }
      if (press.on && stirred > 0.12 && hand.speed > 0.4) {
        plume.flow += Math.min(hand.speed, 3) * stirred * dt * 30;
        const ledge = shelfFor(index, sx, sy);
        while (plume.flow >= 1) {
          plume.flow -= 1;
          if (ledge) shedFlake(sx + between(-0.16, 0.16), sy + between(-0.14, 0.14), mouth[2] + between(0.02, 0.24), hand.vx * 0.12, between(-0.05, 0.12), ledge);
        }
      }
    });
  }
  function growLedges(dt) {
    let full = 0, oldest = null;
    for (const ledge of ledges) {
      if (ledge.grow > 0.6) full++;
      if (ledge.bornAt > 0 && ledge.grow > 0.02 && (!oldest || ledge.bornAt < oldest.bornAt)) oldest = ledge;
    }
    // Only a crowded forest left alone for a long time gives one shelf back.
    if (full > 13 && oldest && now - lastTouch > 45) oldest.food = Math.max(0, oldest.food - dt * 0.05);
    for (const ledge of ledges) {
      const growing = ledge.food > ledge.grow + 1e-4, shrinking = ledge.food < ledge.grow - 1e-4;
      const before = ledge.fresh;
      ledge.fresh = growing ? approach(ledge.fresh, 1, 3, dt) : Math.max(0, ledge.fresh - dt * 0.16);
      if (growing) { if (ledge.bornAt < 0) ledge.bornAt = now; ledge.grow = Math.min(ledge.food, ledge.grow + dt * 0.42); }
      if (shrinking) ledge.grow = Math.max(ledge.food, ledge.grow - dt * 0.2);
      if (ledge.grow <= 0 && ledge.food <= 0) ledge.bornAt = -1;
      if (growing || shrinking || before !== ledge.fresh) seatLedge(ledge);
    }
  }
  function tendWorms(dt) {
    for (let i = 0; i < worms.length; i++) {
      const worm = worms[i];
      const wanted = !worm.ledge || worm.ledge.grow > 0.55;
      if (worm.ledge && wanted && worm.home < 1) {
        worm.wait -= dt;
        if (worm.wait < 0) worm.home = Math.min(1, worm.home + dt * 0.45);
      } else if (!wanted && worm.home > 0) {
        worm.home = Math.max(0, worm.home - dt * 0.3);
        worm.wait = between(0.5, 4.2);
      }
      if (worm.home > 0) {
        const d = distanceToStroke(worm.x, worm.y + worm.height * 0.7, worm.z);
        if ((hand.speed > 1.3 && d < 0.55) || (sea.lamp > 0.4 && d < 0.34)) worm.shyUntil = now + between(0.8, 2.8);
      }
      const inside = now < worm.shyUntil;
      worm.out = approach(worm.out, inside ? 0 : 1, inside ? 15 : 1.5, dt);
      const at = i * 4;
      wormState.array[at] = worm.home; wormState.array[at + 1] = worm.out; wormState.array[at + 2] = worm.phase;
    }
    wormState.needsUpdate = true;
  }

  // ---- motes ---------------------------------------------------------------------
  function trailSparks() {
    if (hand.speed < 1.0) return;
    const length = Math.hypot(hand.x - hand.px, hand.y - hand.py);
    const count = Math.min(12, Math.ceil(length * 34 * ease(0.8, 3, hand.speed)));
    for (let k = 0; k < count; k++) {
      const t = (k + random()) / count, spread = 0.10 * (random() + random() - 1);
      const across = hand.speed > 0 ? 1 / hand.speed : 0;
      strikeSpark(
        mix(hand.px, hand.x, t) - hand.vy * across * spread, mix(hand.py, hand.y, t) + hand.vx * across * spread, between(-0.15, 0.20),
        hand.vx * 0.07 + between(-0.10, 0.10), hand.vy * 0.07 + between(-0.10, 0.10), 0,
        between(0.55, 1.9), between(0.009, 0.022));
    }
  }
  function driftMotes(dt) {
    const spots = moteSpot.array, fx = moteFx.array, go = moteGo.array;
    const slow = Math.exp(-1.4 * dt), cool = Math.exp(-1.7 * dt), dim = 1 - 0.65 * sea.lamp;
    const current = 0.035 + (giantState.active ? giantState.heading * 0.16 : 0), moving = hand.speed > 0.15;
    for (let i = 0; i < SNOW; i++) {
      const p = i * 4, v = i * 3;
      let x = spots[p], y = spots[p + 1];
      const z = spots[p + 2];
      if (moving) {
        const d = distanceToStroke(x, y, z);
        if (d < 0.52) {
          const k = 1 - d / 0.52, take = Math.min(1, dt * 7) * k;
          moteVel[v] += (hand.vx * 0.42 - moteVel[v]) * take;
          moteVel[v + 1] += (hand.vy * 0.42 - moteVel[v + 1]) * take;
          if (hand.speed > 0.9 && d < 0.30) fx[p] = Math.min(1, fx[p] + k * dim * 0.8);
        }
      }
      x += (moteVel[v] + current) * dt;
      y += (moteVel[v + 1] - 0.045 - 2.6 * spots[p + 3]) * dt;
      moteVel[v] *= slow; moteVel[v + 1] *= slow;
      if (y < -5) y += 10; else if (y > 5) y -= 10;
      if (x > 6.5) x -= 13; else if (x < -6.5) x += 13;
      spots[p] = x; spots[p + 1] = y;
      fx[p] *= cool;
      fx[p + 2] += dt * (0.2 + 0.5 * fx[p + 3]);
    }
    for (let i = SNOW; i < SNOW + SPARKS; i++) {
      const p = i * 4, v = i * 3;
      if (moteLife[i] <= 0) { fx[p] = 0; spots[p + 3] = 0.0001; continue; }
      moteLife[i] -= dt;
      const left = Math.max(0, moteLife[i] / moteSpan[i]);
      spots[p] += moteVel[v] * dt; spots[p + 1] += moteVel[v + 1] * dt; spots[p + 2] += moteVel[v + 2] * dt;
      moteVel[v] *= slow; moteVel[v + 1] = moteVel[v + 1] * slow - 0.02 * dt; moteVel[v + 2] *= slow;
      go[i * 2] = moteVel[v]; go[i * 2 + 1] = moteVel[v + 1];
      fx[p] = Math.pow(left, 1.3) * (0.72 + 0.28 * Math.sin(now * 9 + i * 1.7)) * dim;
    }
    for (let f = 0; f < FLAKES; f++) {
      const i = SNOW + SPARKS + f, p = i * 4, v = i * 3;
      if (moteLife[i] <= 0 || flakeHome[f] < 0) { fx[p] = 0; spots[p + 3] = 0.0001; continue; }
      const ledge = ledges[flakeHome[f]], reach = ledge.size * 0.55;
      moteLife[i] -= dt;
      const tx = ledge.at.x + ledge.out.x * reach, ty = ledge.at.y + 0.02, tz = ledge.at.z + ledge.out.z * reach;
      const dx = tx - spots[p], dy = ty - spots[p + 1], dz = tz - spots[p + 2], brake = Math.exp(-2.1 * dt);
      moteVel[v] = (moteVel[v] + dx * 3.6 * dt) * brake;
      moteVel[v + 1] = (moteVel[v + 1] + dy * 3.0 * dt) * brake;
      moteVel[v + 2] = (moteVel[v + 2] + dz * 3.6 * dt) * brake;
      spots[p] += moteVel[v] * dt; spots[p + 1] += moteVel[v + 1] * dt; spots[p + 2] += moteVel[v + 2] * dt;
      fx[p] = Math.min(1, (moteSpan[i] - moteLife[i]) * 5);
      fx[p + 2] += dt * 2.4;
      // Growth is paid for by flakes that really arrive, not by the gesture itself.
      if (dx * dx + dy * dy + dz * dz < 0.020 || moteLife[i] <= 0) {
        ledge.food = Math.min(1.3, ledge.food + 0.05);
        moteLife[i] = 0; flakeHome[f] = -1;
      }
    }
    moteSpot.needsUpdate = moteFx.needsUpdate = moteGo.needsUpdate = true;
  }

  // ---- something enormous ------------------------------------------------------------
  function passGiant(dt, frame) {
    const edge = Math.max(3.78, frame.half * frame.aspect) * (cam.z + 10.2) / cam.z + 1.5;
    if (!giantState.active) {
      const earned = sea.totalLook > 1.5 && sea.still > 4.2 && now - sea.releasedAt > 5.4;
      if (earned && !press.on && now > giantState.readyAt) {
        giantState.active = true;
        giantState.heading = giantState.passes % 2 ? -1 : 1;
        giantState.travel = 0; giantState.alarm = 0; giantState.drop = 0;
        answer.stage = 0;
        sea.totalLook = 0;
      } else return;
    }
    // Raise the lamp now and you glimpse its flank, but it sinks away from you.
    if (sea.lamp > 0.35) giantState.alarm = Math.min(1, giantState.alarm + dt * 0.9);
    giantState.travel += dt * (2.5 + giantState.alarm * 3.4);
    giantState.drop += dt * giantState.alarm * 0.75;
    levi.value.set(giantState.heading * (giantState.travel - edge), giantState.heading, 0.62 - giantState.drop, giantState.alarm);
    if (giantState.travel > edge * 2 + 21 * 1.12) {
      giantState.active = false;
      giantState.passes++;
      giantState.readyAt = now + 16;
      levi.value.x = -400;
      // It stirs up lights that stay lit in the deep, and everyone calls after it.
      deep.value = Math.min(1.1, deep.value + 0.24);
      if (!press.on) {
        const from = giantState.heading > 0 ? -3.2 : 3.2;
        callFrom(nearestTo(from, 0.2), 1.15, 0.5);
        callFrom(nearestTo(from, 0.2), 0.95, 1.6);
        for (const it of animals) it.dark = false;
      }
      nextCall = now + 9;
    }
  }

  // ---- the seed's slow pulse --------------------------------------------------------
  function beatSeed(dt) {
    const beat = (now % 4) / 4 - 0.5, hush = sea.lamp < 0.2 && now - sea.releasedAt < 1.8 ? 0 : 1;
    const level = Math.exp(-(beat * beat) / 0.018);
    const sx = seenX(seed.home.x, seed.home.z), sy = seenY(seed.home.y + 0.08, seed.home.z);
    const touching = sea.lamp > 0.3 && Math.hypot(hand.x - sx, hand.y - sy) < 0.34;
    seed.warmth = approach(seed.warmth, touching ? 1 : 0, touching ? 1.3 : 0.5, dt);
    if (seed.warmth > 0.7 && !seed.known) seed.known = true;
    const high = beat > 0 && beat < 0.25;
    if (high && !seed.wasHigh && hush && sea.lamp < 0.2 && !giantState.active) {
      let copied = 0;
      for (const it of animals) {
        if (it.points || it.dark || copied > 5) continue;
        const d = it.pos.distanceTo(seed.home);
        if (d < 1.55) { it.whisperAt = now + 0.18 + d * 0.38; copied++; }
      }
      // Once it has been held in the light, the whole sea learns its rhythm.
      if (seed.known && ++seed.beats % 3 === 0 && answer.stage === 0) callFrom(nearestTo(sx, sy), 0.8, 0.2);
    }
    seed.wasHigh = high;
    const lift = seed.warmth * seed.warmth * 0.30;
    seedMesh.position.set(seed.home.x, seed.home.y + lift + 0.012 * Math.sin(now * 0.8) * seed.warmth, seed.home.z);
    seedMesh.rotation.y = now * (0.10 + 0.25 * seed.warmth);
    const pace = hush ? level : level * 0.15;
    seedGlow.value.set(seedMesh.position.x, seedMesh.position.y + 0.07, seedMesh.position.z, 0.14 + 0.86 * pace + 0.5 * seed.warmth);
    return touching;
  }

  // ---- one frame ---------------------------------------------------------------------
  function readHand(frame, dt) {
    if (frame.camera) { cam.x = frame.camera.position.x; cam.y = frame.camera.position.y; cam.z = Math.max(1, frame.camera.position.z); }
    if (!hand.known) { hand.x = frame.aim.x; hand.y = frame.aim.y; hand.known = true; }
    hand.px = hand.x; hand.py = hand.y;
    hand.x = clamp(frame.aim.x, -14, 14); hand.y = clamp(frame.aim.y, -14, 14);
    if (dt < 1e-4) return;
    const dx = hand.x - hand.px, dy = hand.y - hand.py;
    hand.vx = approach(hand.vx, clamp(dx / dt, -9, 9), 24, dt);
    hand.vy = approach(hand.vy, clamp(dy / dt, -9, 9), 24, dt);
    hand.speed = Math.hypot(hand.vx, hand.vy);
    if (hand.speed > 0.4) lastTouch = now;
    press.travel += Math.hypot(dx, dy);
    // A drifting hand only loses patience slowly; the sea forgives a small slip.
    if (press.on) sea.still = 0;
    else if (hand.speed < 0.35) sea.still += dt;
    else sea.still = Math.max(0, sea.still - hand.speed * dt * 1.6);
  }
  function readPress(frame) {
    if (frame.pressed || (frame.down && !press.on)) beginPress();
    if (trace && press.on && frame.down) {
      if (now - press.at > 0.27) trace.start = -99;
      drawWithLamp();
    }
    if (press.on && (frame.released || !frame.down)) endPress(!!frame.cast);
  }
  function adjustEyes(dt) {
    // Taps must stay in the dark, so the lamp waits a moment before it opens.
    const wantsLamp = press.on && now - press.at > 0.17;
    sea.lamp = approach(sea.lamp, wantsLamp ? 1 : 0, wantsLamp ? 5.5 : 14, dt);
    if (sea.lamp < 0.002 && !wantsLamp) sea.lamp = 0;
    if (wantsLamp && now - press.at > 0.27 && !press.looked) { press.looked = true; silence(false); }
    const hush = sea.engaged && now - sea.releasedAt < 1.75;
    const eyes = wantsLamp ? 0.62 : hush ? 0.50 : giantState.active ? 0.74 : 1;
    shared.uAdapt.value = approach(shared.uAdapt.value, eyes, eyes < shared.uAdapt.value ? 3.2 : 0.42, dt);
    const waking = wantsLamp || (sea.engaged && now - sea.releasedAt < 2.0) ? 0 : giantState.active ? 1.75 : 1;
    life.value = approach(life.value, waking, waking < life.value ? 4.5 : 0.85, dt);
    shared.uLamp.value = sea.lamp;
    // The lamp hangs a little in front of the scene so faces turned to us are lit.
    shared.uLampPos.value.set(handX(1.0), handY(1.0), 1.0);
    farLamp.value.set(handX(-9), handY(-9), sea.lamp);
  }

  function animate(dt) {
    moveJellies(dt); moveRays(dt); moveFish(dt); moveColonies(dt);
    bendCorals(dt); blowSmoke(dt); growLedges(dt); tendWorms(dt);
    driftMotes(dt);
  }

  animate(0);
  for (let i = 0; i < N; i++) relink(i);

  return {
    update(frame) {
      const dt = clamp(frame.dt || 0, 0, 0.05);
      now = frame.time;
      shared.uTime.value = now;
      readHand(frame, dt);
      readPress(frame);
      adjustEyes(dt);
      converse();
      runSignals();
      for (let k = 0; k < 3; k++) { relink(linkCursor); linkCursor = (linkCursor + 1) % N; }
      trailSparks();
      passGiant(dt, frame);
      animate(dt);
      // Both stay drawn for the first second so their shaders are ready long before
      // the surprise; after that they cost nothing until it comes. — Claude Opus 5.6
      giant.visible = brushMesh.visible = giantState.active || now < 1;
      if (beatSeed(dt)) return seedTouch.copy(seedMesh.position).setY(seedMesh.position.y + 0.08);
      return undefined;
    }
  };
}
