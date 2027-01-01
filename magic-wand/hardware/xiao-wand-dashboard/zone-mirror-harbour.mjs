import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Mirror Harbour. Ethan asked for intricate places where the Wand controls
// different parts and keeps being fun. The one law here: gathered starlight can
// push, melt and wake things. The hand only chooses where the light goes; every
// later effect (steering a comet, filling a sail, waking the relay, thawing the
// planet) is that same light arriving somewhere. — Claude Opus 5.6

const STAR_RADIUS = 8.03;
const PLANET_RADIUS = 3.1;
const RIBBON_WIDTH = 2.2;
const TRAIL = 24;
const TRAIL_STEP = 0.07;
const CHIPS = 150;
const TAU = Math.PI * 2;

// Every surface shares this light, so the ice, metal, sails and mirrors all agree
// on where the star is. The star covers a quarter of the sky, which is why direct
// light wraps past the terminator instead of cutting off. Colours are linear and
// roll off here because the host applies no tone mapping. — Claude Opus 5.6
const DAYLIGHT = /* glsl */`
const vec3 STAR_AT = vec3(-11.5, 1.4, -5.0);
const vec3 SKY_AXIS = vec3(-0.66043, 0.08040, -0.74657);
const vec3 TITANIUM = vec3(0.50, 0.545, 0.58);
const vec3 VERMILION = vec3(0.78, 0.085, 0.030);
uniform float uTime;

float hashAt(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float valueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hashAt(i), hashAt(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hashAt(i + vec3(0.0, 1.0, 0.0)), hashAt(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hashAt(i + vec3(0.0, 0.0, 1.0)), hashAt(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hashAt(i + vec3(0.0, 1.0, 1.0)), hashAt(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float layered(vec3 p) {
  return (valueNoise(p) * 0.5 + valueNoise(p * 2.03 + 11.7) * 0.25
    + valueNoise(p * 4.11 + 23.1) * 0.125 + valueNoise(p * 8.23 + 5.3) * 0.0625) / 0.9375;
}
// q is the angle away from the star's edge, so sky and reflections match.
vec3 skyRamp(float q) {
  vec3 c = mix(vec3(0.82, 0.95, 1.0), vec3(0.33, 0.70, 0.96), smoothstep(0.0, 0.09, q));
  c = mix(c, vec3(0.070, 0.315, 0.68), smoothstep(0.05, 0.28, q));
  c = mix(c, vec3(0.022, 0.135, 0.41), smoothstep(0.22, 0.52, q));
  return mix(c, vec3(0.010, 0.058, 0.21), smoothstep(0.45, 0.98, q));
}
vec3 skyToward(vec3 d) {
  return skyRamp(max(acos(clamp(dot(d, SKY_AXIS), -1.0, 1.0)) - 0.479, 0.0));
}
vec3 rollOff(vec3 c) {
  vec3 over = max(c - 0.68, 0.0);
  return min(c, vec3(0.68)) + 0.32 * (1.0 - exp(-over / 0.32));
}
vec3 airBetween(vec3 c, vec3 world) {
  vec3 ray = world - cameraPosition;
  float depth = length(ray);
  return mix(c, skyToward(ray / depth), 1.0 - exp(-max(depth - 9.0, 0.0) * 0.0105));
}
vec3 solidLight(vec3 base, float metal, vec3 world, vec3 n, vec3 v) {
  vec3 toStar = normalize(STAR_AT - world);
  float direct = clamp((dot(n, toStar) + 0.28) / 1.28, 0.0, 1.0);
  vec3 key = vec3(1.22, 1.30, 1.34) * direct * (0.55 + 0.45 * direct);
  vec3 fill = mix(vec3(0.045, 0.11, 0.22), vec3(0.13, 0.29, 0.48), n.y * 0.5 + 0.5);
  float offStar = acos(clamp(dot(reflect(-v, n), toStar), -1.0, 1.0));
  vec3 mirrored = skyRamp(max(offStar - 0.42, 0.0)) * 0.55
    + vec3(1.2, 1.3, 1.34) * (1.0 - smoothstep(0.08, 0.60, offStar));
  float graze = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
  vec3 matte = base * (key + fill) + mirrored * (0.035 + 0.22 * graze);
  vec3 metallic = base * (key * 0.45 + fill * 0.75) + mix(base, vec3(1.0), graze) * mirrored * 0.85;
  return mix(matte, metallic, metal);
}
`;

const FINISH = /* glsl */`
  #include <colorspace_fragment>
}`;

// One recent history of the hand drives mirrors and beams alike. Each mirror reads
// the history a little late, in proportion to its distance, so a movement visibly
// runs away along the ribbon and everything still settles on one point.
// — Claude Opus 5.6
const FOLLOW = /* glsl */`
uniform vec4 uTrail[24];
uniform float uTrailPhase;
uniform float uBank[5];
uniform vec3 uUnion;
const vec3 PLANET_AT = vec3(7.12, 4.18, -30.0);
const vec3 RELAY_END = vec3(5.42, 2.12, -9.0);
vec4 focusAt(float delay) {
  if (delay < uTrailPhase) return mix(uTrail[0], uTrail[1], delay / max(uTrailPhase, 0.0001));
  float place = min((delay - uTrailPhase) / 0.07 + 1.0, 22.99);
  int older = int(place);
  return mix(uTrail[older], uTrail[older + 1], fract(place));
}
// How far this mirror has turned from the hand towards the frozen planet. Far
// mirrors keep that duty for good; near ones come back to the visitor.
// — Claude Opus 5.6
float unionAt(vec3 centre) {
  float duty = mix(uUnion.y, uUnion.z, smoothstep(13.0, 18.0, -centre.z));
  return duty * smoothstep(0.0, 5.0, uUnion.x - distance(centre, RELAY_END));
}
`;

const SKY_VERTEX = /* glsl */`
varying vec3 vRay;
void main() {
  vRay = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 30.0, 1.0);
  gl_Position.z = gl_Position.w * 0.99999;
}`;

const SKY_FRAGMENT = /* glsl */`
varying vec3 vRay;
void main() {
  vec3 d = normalize(vRay);
  float q = max(acos(clamp(dot(d, SKY_AXIS), -1.0, 1.0)) - 0.479, 0.0);
  // Long streamers of thin gas blow straight away from the star.
  vec3 outward = normalize(d - SKY_AXIS * dot(d, SKY_AXIS) + 0.00001);
  float streamer = valueNoise(outward * 7.0 + vec3(0.0, 0.0, uTime * 0.02)) * 0.6
    + valueNoise(outward * 23.0 - vec3(uTime * 0.03, 0.0, 0.0)) * 0.4;
  vec3 c = skyRamp(q + (0.5 - streamer) * 0.11 * smoothstep(0.0, 0.12, q));
  float veil = layered(d * vec3(5.0, 9.0, 5.0) + outward * 1.4 + vec3(uTime * 0.006, 0.0, 0.0));
  c += vec3(0.055, 0.17, 0.27) * smoothstep(0.50, 0.78, veil) * smoothstep(0.02, 0.2, q) * (1.0 - smoothstep(0.35, 0.95, q));
  vec3 cell = d * 64.0;
  float chance = hashAt(floor(cell));
  float speck = 1.0 - smoothstep(0.03, 0.17, length(fract(cell) - 0.5));
  c += vec3(0.75, 0.88, 1.0) * speck * step(0.986, chance) * smoothstep(0.24, 0.62, q) * 0.55;
  c += (hashAt(vec3(gl_FragCoord.xy, 3.0)) - 0.5) / 220.0;
  gl_FragColor = vec4(rollOff(c), 1.0);
${FINISH}`;

const BODY_VERTEX = /* glsl */`
varying vec3 vBody;
varying vec3 vWorld;
void main() {
  vBody = normalize(position);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const STAR_FRAGMENT = /* glsl */`
varying vec3 vBody;
varying vec3 vWorld;
uniform vec4 uTouch;
void main() {
  vec3 p = normalize(vBody);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 swirl = vec3(valueNoise(p * 4.0 + uTime * 0.045), valueNoise(p * 4.0 + 7.3 - uTime * 0.038), valueNoise(p * 4.0 + 13.1));
  float rising = layered(p * 7.0 + swirl * 2.6 + vec3(0.0, uTime * 0.03, 0.0));
  float lanes = 1.0 - abs(valueNoise(p * 24.0 + swirl * 4.0 + uTime * 0.09) * 2.0 - 1.0);
  float grain = valueNoise(p * 62.0 + swirl * 6.0 - uTime * 0.17);
  float stir = exp(-dot(vWorld.xy - uTouch.xy, vWorld.xy - uTouch.xy) * 0.35) * uTouch.w;
  float heat = rising * 0.80 + lanes * 0.27 + grain * 0.15 + stir * 0.16;
  vec3 c = mix(vec3(0.045, 0.31, 0.88), vec3(0.32, 0.75, 1.0), smoothstep(0.42, 0.66, heat));
  c = mix(c, vec3(1.02, 1.10, 1.14), smoothstep(0.60, 0.84, heat));
  float edge = clamp(dot(p, v), 0.0, 1.0);
  c *= mix(vec3(0.55, 0.82, 1.0), vec3(1.04), smoothstep(0.0, 0.42, edge));
  c += vec3(0.55, 0.86, 1.0) * pow(1.0 - edge, 7.0) * 0.8;
  gl_FragColor = vec4(rollOff(c), 1.0);
${FINISH}`;

const LOOP_VERTEX = /* glsl */`
attribute vec3 aFoot;
attribute vec2 aLoop;
uniform vec4 uLoops;
varying vec3 vWorld;
varying vec3 vFacing;
varying vec2 vRun;
void main() {
  float rise = uLoops[int(aLoop.x + 0.5)];
  vec3 world = mix(aFoot, position, clamp(rise, 0.0, 1.4));
  vWorld = world;
  vFacing = normal;
  vRun = vec2(aLoop.y, rise);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const LOOP_FRAGMENT = /* glsl */`
varying vec3 vWorld;
varying vec3 vFacing;
varying vec2 vRun;
void main() {
  float facing = abs(dot(normalize(vFacing), normalize(cameraPosition - vWorld)));
  float flow = valueNoise(vec3(vRun.x * 15.0 - uTime * 0.9, vWorld.y * 3.0, vWorld.z));
  float crest = sin(vRun.x * 3.14159);
  vec3 c = mix(vec3(0.42, 0.80, 1.0), vec3(1.06, 1.12, 1.14), facing * (0.45 + 0.55 * flow));
  float a = facing * (0.30 + 0.60 * flow) * smoothstep(0.02, 0.25, vRun.y) * (1.0 - crest * 0.35);
  gl_FragColor = vec4(rollOff(c), a);
${FINISH}`;

const SOLID_VERTEX = /* glsl */`
attribute vec4 aTint;
attribute vec2 aPulse;
varying vec3 vWorld;
varying vec3 vFacing;
varying vec4 vTint;
varying vec2 vPulse;
void main() {
  mat4 place = modelMatrix;
  #ifdef USE_INSTANCING
    place = modelMatrix * instanceMatrix;
  #endif
  vec4 world = place * vec4(position, 1.0);
  vWorld = world.xyz;
  vFacing = mat3(place) * normal;
  vTint = aTint;
  vPulse = aPulse;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const SOLID_FRAGMENT = /* glsl */`
varying vec3 vWorld;
varying vec3 vFacing;
varying vec4 vTint;
varying vec2 vPulse;
uniform vec4 uCharge;
uniform vec4 uBeacon;
void main() {
  vec3 n = normalize(vFacing + vec3(0.0, 0.0, 0.00001));
  vec3 v = normalize(cameraPosition - vWorld);
  // Brushing: fine unequal streaks, strongest on bare metal.
  float brush = valueNoise(vWorld * vec3(9.0, 95.0, 9.0)) * 0.6 + valueNoise(vWorld * 21.0) * 0.4;
  vec3 base = vTint.rgb * (0.80 + 0.40 * brush);
  vec3 c = solidLight(base, vTint.a, vWorld, n, v);
  if (vPulse.x > 8.5) {
    // The seed brightens softly about every four seconds in every zone.
    float breath = 0.5 + 0.5 * sin(uTime * 1.5708);
    c = c * 0.25 + vec3(1.0, 0.45, 0.063) * (0.50 + 0.55 * breath) * (0.65 + 0.5 * max(dot(n, v), 0.0));
  } else if (vPulse.x > 3.5) {
    c += vec3(1.0, 0.12, 0.035) * uBeacon[int(vPulse.x - 3.5)] * 1.5;
  } else if (vPulse.x > -0.5) {
    float level = uCharge[int(vPulse.x + 0.5)];
    float filled = (1.0 - smoothstep(level - 0.04, level + 0.01, vPulse.y)) * step(0.01, level);
    c = mix(c * 0.45, vec3(0.78, 1.0, 1.08), filled);
  }
  gl_FragColor = vec4(rollOff(airBetween(c, vWorld)), 1.0);
${FINISH}`;

// The mirrors are the main craft here. Every petal faces exactly halfway between the
// star and its target, so a real reflected ray from each one lands on that target.
// The bright pool behind the hand is the star's own image seen in those petals, not
// an added glow. Hovering leaves each gimbal a little loose; holding removes that
// error, so the whole ribbon visibly comes into agreement. — Claude Opus 5.6
const PETAL_VERTEX = /* glsl */`
attribute float aPart;
attribute vec3 aCentre;
attribute vec3 aFolded;
attribute vec3 aFoldFacing;
attribute vec3 aAcross;
attribute vec4 aTrait;
attribute float aMark;
uniform vec4 uSignal[4];
uniform vec4 uAnswer;
uniform float uAnswerReach;
varying vec3 vWorld;
varying vec3 vFacing;
varying vec2 vLocal;
varying vec4 vLook;
void main() {
  float unfold = 1.0;
  if (aTrait.z > 0.5) unfold = smoothstep(0.0, 1.0, clamp(uBank[int(aTrait.z + 0.5)] * 1.7 - aTrait.w * 0.7, 0.0, 1.0));
  vec3 centre = mix(aFolded, aCentre, unfold) + aFoldFacing * sin(unfold * 3.14159) * 0.16;

  vec4 focus = focusAt(min(distance(centre, uTrail[0].xyz) * 0.055, 1.5));
  vec3 toStar = normalize(STAR_AT - centre);
  vec3 toFocus = normalize(focus.xyz - centre + vec3(0.0001, 0.0002, 0.0));
  vec3 facing = normalize(toStar + toFocus + vec3(0.0001));
  vec3 toPlanet = normalize(toStar + normalize(PLANET_AT - centre) + vec3(0.0001));
  facing = normalize(mix(facing, toPlanet, unionAt(centre)));

  float distant = smoothstep(6.0, 20.0, -centre.z);
  float loose = mix(0.085, 0.007, focus.w) * (0.30 + 0.70 * distant);
  vec3 sideways = normalize(cross(aAcross, facing));
  facing = normalize(facing + aAcross * sin(uTime * 0.51 + aTrait.y * 6.2832) * loose
    + sideways * cos(uTime * 0.37 + aTrait.y * 41.0) * loose);

  // A signal is not extra light: mirrors briefly turn to show the visitor the star.
  float wink = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uTime - uSignal[i].w;
    float gap = (distance(centre, uSignal[i].xyz) - age * 5.0 - age * age * 5.0) / (0.55 + age * 1.3);
    wink = max(wink, exp(-gap * gap) * step(0.0, age) * (1.0 - smoothstep(2.0, 3.2, age)));
  }
  float replyAge = uTime - uAnswer.w;
  float beatA = (replyAge - 0.22) * 6.5;
  float beatB = (replyAge - 0.86) * 6.5;
  float reply = (exp(-beatA * beatA) + exp(-beatB * beatB))
    * (1.0 - smoothstep(uAnswerReach * 0.55, uAnswerReach, distance(centre, uAnswer.xyz)));
  wink = clamp(max(wink, reply), 0.0, 1.0);
  vec3 toEye = normalize(cameraPosition - centre);
  facing = normalize(mix(facing, normalize(toStar + toEye + vec3(0.0001)), wink));
  facing = normalize(mix(aFoldFacing, facing, unfold));

  vec3 right = normalize(cross(aAcross, facing) + vec3(0.00001, 0.0, 0.0));
  vec3 up = cross(facing, right);
  vec3 world = centre + (right * position.x + up * position.y + facing * position.z) * aTrait.x * mix(0.86, 1.0, unfold);
  vWorld = world;
  vFacing = right * normal.x + up * normal.y + facing * normal.z;
  vLocal = position.xy;
  vLook = vec4(aPart, unfold, aMark, aTrait.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const PETAL_FRAGMENT = /* glsl */`
varying vec3 vWorld;
varying vec3 vFacing;
varying vec2 vLocal;
varying vec4 vLook;
// The star as one mirror sees it: white core, blue churning face, crisp edge, sky.
vec3 reflectedStar(vec3 ray, float off) {
  float churn = valueNoise(ray * 9.0 + vec3(0.0, uTime * 0.10, 0.0)) * 0.6
    + valueNoise(ray * 23.0 - vec3(uTime * 0.13, 0.0, 0.0)) * 0.4;
  float core = 1.0 - smoothstep(0.05, 0.29, off);
  vec3 face = mix(vec3(0.10, 0.46, 0.96), vec3(1.18, 1.28, 1.32), clamp(core + (churn - 0.5) * 0.55, 0.0, 1.0));
  vec3 around = skyRamp(max(off - 0.42, 0.0) + 0.12) * 0.60;
  return mix(face, around, smoothstep(0.405, 0.435, off));
}
void main() {
  vec3 n = normalize(vFacing);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 c;
  if (vLook.x < 0.5) {
    vec3 ray = reflect(-v, n);
    float off = acos(clamp(dot(ray, normalize(STAR_AT - vWorld)), -1.0, 1.0));
    float polish = valueNoise(vec3(vLocal.x * 3.0, vLocal.y * 46.0, vLook.w * 90.0));
    c = reflectedStar(ray, off + (polish - 0.5) * 0.035) * (0.95 + 0.07 * polish);
  } else if (vLook.x < 1.5) {
    c = solidLight(mix(TITANIUM, VERMILION, vLook.z), mix(0.9, 0.12, vLook.z), vWorld, n, v);
  } else {
    // The backs are seen when the ribbon turns away towards the frozen planet.
    float hub = 1.0 - smoothstep(0.24, 0.29, length(vLocal));
    float bar = (1.0 - smoothstep(0.06, 0.09, abs(vLocal.y))) * step(0.0, vLocal.x);
    c = solidLight(mix(TITANIUM * 0.62, VERMILION, max(hub, bar)), 0.55, vWorld, n, v);
  }
  c = mix(c * vec3(0.13, 0.17, 0.23) + vec3(0.004, 0.009, 0.017), c, vLook.y);
  gl_FragColor = vec4(rollOff(airBetween(c, vWorld)), 1.0);
${FINISH}`;

const BEAM_VERTEX = /* glsl */`
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec4 aBeam;
uniform float uRelay[4];
varying vec2 vRun;
varying vec2 vLight;
void main() {
  vec3 to = aTo;
  float power;
  float reach = position.y;
  if (aBeam.z < -0.5) {
    vec4 focus = focusAt(min(distance(aFrom, uTrail[0].xyz) * 0.055, 1.5));
    float together = unionAt(aFrom);
    float away = step(0.5, together);
    to = mix(focus.xyz, PLANET_AT, away);
    power = mix(0.13 + 0.87 * focus.w, 0.8, away) * abs(together * 2.0 - 1.0);
    power *= smoothstep(0.75, 1.0, uBank[int(aBeam.x + 0.5)]);
  } else {
    power = uRelay[int(aBeam.z + 0.5)];
    reach *= clamp(power, 0.0, 1.0);
    power *= 0.72;
  }
  vec3 at = mix(aFrom, to, reach);
  vec3 toEye = cameraPosition - at;
  float width = aBeam.w * mix(1.0, 0.28, position.y) + 0.0009 * length(toEye);
  vec3 side = normalize(cross(to - aFrom, toEye) + vec3(0.00001));
  vRun = vec2(position.x, position.y);
  vLight = vec2(power, aBeam.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + side * position.x * width, 1.0);
}`;

const BEAM_FRAGMENT = /* glsl */`
varying vec2 vRun;
varying vec2 vLight;
void main() {
  float soft = 1.0 - vRun.x * vRun.x;
  soft *= soft;
  float drifting = 0.70 + 0.30 * valueNoise(vec3(vRun.y * 15.0 - uTime * 0.7, vLight.y * 37.0, 0.0));
  float a = soft * vLight.x * drifting * 0.40 * smoothstep(0.0, 0.03, vRun.y);
  gl_FragColor = vec4(mix(vec3(0.45, 0.82, 1.0), vec3(1.0), soft * 0.6), a);
${FINISH}`;

// Six-sided mirrors focus to a six-pointed star, so the focal point keeps that shape.
// — Claude Opus 5.6
const FOCUS_VERTEX = /* glsl */`
uniform vec4 uFocus;
varying vec2 vPoint;
void main() {
  vPoint = position.xy * 2.0;
  vec4 view = viewMatrix * vec4(uFocus.xyz, 1.0);
  view.xy += position.xy * (0.9 + 0.7 * uFocus.w);
  gl_Position = projectionMatrix * view;
}`;

const FOCUS_FRAGMENT = /* glsl */`
uniform vec4 uFocus;
varying vec2 vPoint;
void main() {
  float r = length(vPoint);
  float rays = 0.0;
  for (int i = 0; i < 3; i++) {
    float turn = float(i) * 1.0471976 + 0.5235988;
    vec2 d = vec2(cos(turn), sin(turn));
    float along = abs(dot(vPoint, d));
    float across = abs(dot(vPoint, vec2(-d.y, d.x)));
    rays += exp(-across * (58.0 + 70.0 * along)) * exp(-along * 5.0) * (0.78 + 0.22 * cos(along * 62.0));
  }
  float core = exp(-r * r * 240.0);
  float a = clamp(core * 1.2 + rays * 0.8, 0.0, 1.0) * uFocus.w * (1.0 - smoothstep(0.75, 1.0, r));
  gl_FragColor = vec4(mix(vec3(0.55, 0.84, 1.0), vec3(1.0), clamp(core + rays * 0.4, 0.0, 1.0)), a);
${FINISH}`;

const COMET_VERTEX = /* glsl */`
attribute float aMelt;
varying vec3 vLocal;
varying vec3 vFacing;
varying vec3 vWorld;
varying vec3 vToStar;
varying vec3 vToEye;
varying float vMelt;
void main() {
  vLocal = position;
  vFacing = normal;
  vMelt = aMelt;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  // Lighting runs in the comet's own space so its rough surface can tumble freely.
  mat3 body = transpose(mat3(modelMatrix));
  vToStar = body * (vec3(-11.5, 1.4, -5.0) - world.xyz);
  vToEye = body * (cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const COMET_FRAGMENT = /* glsl */`
uniform vec4 uHot;
uniform vec3 uGrain;
uniform float uEmber;
varying vec3 vLocal;
varying vec3 vFacing;
varying vec3 vWorld;
varying vec3 vToStar;
varying vec3 vToEye;
varying float vMelt;
float crust(vec3 p) {
  return valueNoise(p * 15.0 + uGrain) * 0.62 + valueNoise(p * 37.0 + uGrain) * 0.38;
}
void main() {
  vec3 l = normalize(vToStar + vec3(0.00001));
  vec3 v = normalize(vToEye + vec3(0.00001));
  float smoothness = clamp(vMelt * 2.2, 0.0, 1.0);
  float here = crust(vLocal);
  vec3 slope = vec3(crust(vLocal + vec3(0.012, 0.0, 0.0)), crust(vLocal + vec3(0.0, 0.012, 0.0)), crust(vLocal + vec3(0.0, 0.0, 0.012))) - here;
  vec3 n = normalize(normalize(vFacing + vec3(0.00001)) - slope * mix(2.6, 0.7, smoothness));
  float direct = clamp((dot(n, l) + 0.26) / 1.26, 0.0, 1.0);
  float dirt = smoothstep(0.47, 0.64, layered(vLocal * 8.0 + uGrain * 1.7)) * (1.0 - smoothness);
  vec3 ice = mix(vec3(0.50, 0.73, 0.88), vec3(0.88, 0.95, 0.98), here);
  ice = mix(ice, vec3(0.24, 0.62, 0.84), smoothness * 0.65);
  vec3 base = mix(ice, vec3(0.075, 0.095, 0.125), dirt * 0.88);
  vec3 c = base * (vec3(1.24, 1.32, 1.35) * direct + vec3(0.075, 0.165, 0.29));
  // Light leaks through clean ice near the edge that faces away from the star.
  c += vec3(0.08, 0.38, 0.58) * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2) * (1.0 - dirt) * 0.7;
  float shine = pow(max(dot(reflect(-v, n), l), 0.0), mix(14.0, 70.0, smoothness));
  c += vec3(1.0, 1.08, 1.12) * shine * (0.18 + smoothness * 0.9) * (1.0 - dirt * 0.8);
  float hot = exp((dot(normalize(vLocal + vec3(0.00001)), uHot.xyz) - 1.0) * 8.0) * uHot.w;
  c += vec3(0.78, 1.02, 1.12) * hot * (0.9 + 0.5 * here);
  float breath = 0.5 + 0.5 * sin(uTime * 1.5708);
  c += vec3(1.0, 0.45, 0.063) * uEmber * (0.22 + 0.24 * breath) * smoothstep(0.18, 0.62, vMelt) * clamp(dot(n, v), 0.0, 1.0);
  gl_FragColor = vec4(rollOff(c), 1.0);
${FINISH}`;

// One tapering shell serves as a comet's coma, its tail and its boiling jet. A real
// surface with streaks running along it keeps the vapour crisp, where overlapping
// soft sprites would turn into the fuzzy blobs Ethan dislikes. — Claude Opus 5.6
const PLUME_VERTEX = /* glsl */`
uniform float uTime;
uniform vec3 uOrigin;
uniform vec3 uAxis;
uniform vec3 uBend;
uniform vec4 uShape;
varying vec4 vRun;
varying vec3 vWorld;
varying vec3 vFacing;
void main() {
  float u = position.x;
  float a = position.y * 6.2831853;
  vec3 side = normalize(cross(uAxis, vec3(0.0, 0.05, 1.0)) + vec3(0.00001));
  vec3 lift = cross(side, uAxis);
  vec3 ring = side * cos(a) + lift * sin(a);
  float wide = mix(uShape.x, uShape.y, pow(u, 0.75)) * mix(1.0, sqrt(1.0 - exp(-u * 20.0)), uShape.w);
  wide *= (1.0 - position.z * 0.45) * (1.0 + 0.13 * u * sin(a * 3.0 + u * 7.0 - uTime * 1.1 + position.z * 2.0));
  vec3 world = uOrigin + uAxis * uShape.z * u + uBend * u * u + ring * wide;
  vWorld = world;
  vFacing = normalize(ring - uAxis * 0.16);
  vRun = vec4(u, a, position.z, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const PLUME_FRAGMENT = /* glsl */`
uniform vec4 uVapour;
varying vec4 vRun;
varying vec3 vWorld;
varying vec3 vFacing;
void main() {
  float u = vRun.x;
  float facing = clamp(dot(normalize(vFacing), normalize(cameraPosition - vWorld)), 0.0, 1.0);
  vec2 around = vec2(cos(vRun.y), sin(vRun.y));
  float thread = valueNoise(vec3(around * 2.6, u * 2.2 - uTime * uVapour.y + vRun.z * 9.0));
  float fibre = valueNoise(vec3(around * 9.0, u * 3.6 - uTime * uVapour.y * 1.5));
  float body = smoothstep(0.26, 0.80, thread * 0.6 + fibre * 0.4);
  float head = mix(1.0, smoothstep(0.03, 0.30, u), uVapour.z);
  float a = facing * facing * (0.16 + 0.84 * body) * pow(max(1.0 - u, 0.0), 1.4) * head * uVapour.x;
  gl_FragColor = vec4(mix(vec3(0.60, 0.86, 1.0), vec3(1.0), facing * body), clamp(a, 0.0, 0.92));
${FINISH}`;

// Sails open like an umbrella: folded, five gores lie back along the hull; filled,
// they swing out into a shallow bowl. The painted ring crosses only four of the five
// gores, so every open sail carries the makers' open ring. — Claude Opus 5.6
const SAIL_VERTEX = /* glsl */`
uniform float uTime;
attribute vec4 aState;
varying vec3 vWorld;
varying vec3 vFacing;
varying vec3 vCloth;
varying float vLit;
varying float vCargo;
vec3 clothAt(float u, float v, float gore, float open, float phase) {
  float swing = mix(3.02, 1.72, open) + (u - 0.45) * open * 0.95;
  float span = 0.36 * u * (1.0 - 0.15 * v * v * open);
  float turn = gore * 1.2566371 + v * mix(0.40, 0.605, open);
  float r = 0.024 + sin(swing) * span + (1.0 - open) * 0.010 * abs(v);
  float x = 0.17 + cos(swing) * span + sin(u * 5.0 + phase * 6.3 + uTime * 1.3 + v) * 0.007 * open * u;
  return vec3(x, r * cos(turn), r * sin(turn));
}
void main() {
  float u = position.x;
  float v = position.y;
  float gore = position.z;
  vec3 p = clothAt(u, v, gore, aState.x, aState.z);
  vec3 along = clothAt(u + 0.03, v, gore, aState.x, aState.z) - p;
  vec3 across = clothAt(u, v + 0.05, gore, aState.x, aState.z) - p;
  mat4 place = modelMatrix * instanceMatrix;
  vec4 world = place * vec4(p, 1.0);
  vWorld = world.xyz;
  vFacing = mat3(place) * (cross(along, across) * 400.0);
  vCloth = vec3(u, v, gore);
  vLit = aState.y;
  vCargo = aState.w;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const SAIL_FRAGMENT = /* glsl */`
varying vec3 vWorld;
varying vec3 vFacing;
varying vec3 vCloth;
varying float vLit;
varying float vCargo;
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vFacing + vec3(0.00001));
  if (dot(n, v) < 0.0) n = -n;
  vec3 toStar = normalize(STAR_AT - vWorld);
  float ring = 1.0 - smoothstep(0.045, 0.060, abs(vCloth.x - 0.56));
  ring *= step(0.5, vCloth.z);
  float hem = smoothstep(0.93, 0.95, vCloth.x);
  float batten = 1.0 - smoothstep(0.02, 0.05, min(abs(vCloth.y), 1.0 - abs(vCloth.y)));
  vec3 cloth = mix(vec3(0.84, 0.87, 0.88), VERMILION, max(ring, hem));
  cloth *= 1.0 - 0.28 * batten;
  float front = clamp((dot(n, toStar) + 0.2) / 1.2, 0.0, 1.0);
  float through = clamp(-dot(n, toStar), 0.0, 1.0);
  vec3 c = cloth * (vec3(1.20, 1.27, 1.30) * (front + through * 0.62) + mix(vec3(0.09, 0.19, 0.32), vec3(0.17, 0.33, 0.50), n.y * 0.5 + 0.5));
  // Thin foil: a faint colour shift where the cloth turns away.
  float turn = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  c += vec3(0.10, 0.02, 0.13) * turn * turn * 0.5;
  c += cloth * vec3(0.75, 1.0, 1.1) * vLit * 0.55;
  if (vCargo > 0.0) {
    float loaded = step(vCloth.z + 0.5, vCargo);
    c = mix(c, vec3(1.0, 0.48, 0.075), 0.7 * max(hem, ring));
    c += loaded * vec3(0.15, 0.77, 0.68) * (1.0 - batten);
  }
  gl_FragColor = vec4(rollOff(airBetween(c, vWorld)), 1.0);
${FINISH}`;

// Tumbling ice flakes make the empty air answer too: gathered light shoves them
// outwards and each one flashes only when its own flat face catches the star.
// — Claude Opus 5.6
const FLAKE_VERTEX = /* glsl */`
uniform float uTime;
uniform vec4 uFocus;
attribute vec3 aHome;
attribute vec4 aSeed;
varying vec3 vWorld;
varying vec3 vFacing;
void main() {
  vec3 p = aHome;
  p.x = mod(p.x + uTime * (0.07 + 0.11 * aSeed.x) + 6.0, 12.0) - 6.0;
  p.y += sin(uTime * 0.23 + aSeed.y * 6.2832) * 0.15;
  vec3 gap = p - uFocus.xyz;
  float near = exp(-dot(gap, gap) * 1.7);
  p += normalize(gap + vec3(0.0001)) * near * (0.08 + 0.62 * uFocus.w);
  p.xy += vec2(-gap.y, gap.x) * near * 0.35;
  vec3 axis = normalize(aSeed.xyz - 0.5 + vec3(0.001));
  float turn = uTime * (0.35 + aSeed.w * 0.8) + aSeed.w * 41.0;
  float c = cos(turn);
  float s = sin(turn);
  vec3 q = position * c + cross(axis, position) * s + axis * dot(axis, position) * (1.0 - c);
  vec3 z = vec3(0.0, 0.0, 1.0);
  vFacing = z * c + cross(axis, z) * s + axis * axis.z * (1.0 - c);
  float size = (0.006 + 0.019 * aSeed.w * aSeed.w * aSeed.w) * smoothstep(0.0, 0.8, 6.0 - abs(p.x));
  vWorld = p + q * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const FLAKE_FRAGMENT = /* glsl */`
uniform vec4 uFocus;
varying vec3 vWorld;
varying vec3 vFacing;
void main() {
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vFacing + vec3(0.00001));
  if (dot(n, v) < 0.0) n = -n;
  float flash = pow(max(dot(reflect(-v, n), normalize(STAR_AT - vWorld)), 0.0), 16.0);
  vec3 gap = vWorld - uFocus.xyz;
  vec3 c = vec3(0.26, 0.50, 0.70) + vec3(1.0, 1.08, 1.1) * (flash * 1.3 + exp(-dot(gap, gap) * 2.5) * uFocus.w * 0.9);
  gl_FragColor = vec4(rollOff(c), 1.0);
${FINISH}`;

// The planet waits as a dark disc behind the relay. Its morning is one number:
// how long light has been resting on each place. Cold shores get it later, so the
// front has a coastline instead of a wipe. Ice, then blue, then green.
// — Claude Opus 5.6
const PLANET_FRAGMENT = /* glsl */`
varying vec3 vBody;
varying vec3 vWorld;
uniform float uDawn;
uniform float uStirring;
uniform vec4 uSpot;
void main() {
  vec3 n = normalize(vBody);
  vec3 v = normalize(cameraPosition - vWorld);
  float level = clamp(dot(n, v), 0.0, 1.0);
  vec3 daySide = normalize(vec3(-0.52, 0.14, 0.84));
  float land = layered(n * 2.3 + vec3(4.1, 1.7, 8.2));
  float ridges = layered(n * 7.0 + vec3(2.2, 9.1, 3.7));
  float along = acos(clamp(dot(n, normalize(vec3(-0.70, -0.10, 0.70))), -1.0, 1.0)) / 2.2;
  float age = uDawn * 2.42 - along - 0.20 + (land - 0.5) * 0.34 + (ridges - 0.5) * 0.14;
  float arrived = smoothstep(0.0, 0.12, age);
  float thaw = smoothstep(0.30, 0.58, age);
  float life = smoothstep(0.70, 1.02, age);

  float crack = 1.0 - smoothstep(0.0, 0.035, abs(ridges - 0.5));
  vec3 ice = mix(vec3(0.74, 0.86, 0.93), vec3(0.36, 0.62, 0.80), crack * 0.75);
  float shore = smoothstep(0.505, 0.525, land);
  vec3 sea = mix(vec3(0.010, 0.115, 0.32), vec3(0.03, 0.40, 0.46), smoothstep(0.43, 0.515, land));
  vec3 forest = mix(vec3(0.060, 0.33, 0.085), vec3(0.27, 0.44, 0.15), smoothstep(0.46, 0.60, ridges));
  vec3 ground = mix(ice, mix(vec3(0.22, 0.33, 0.34), forest, life), thaw);
  vec3 surface = mix(mix(ice, sea, thaw), ground, shore);
  float alwaysCold = max(smoothstep(0.80, 0.90, abs(n.y) + (ridges - 0.5) * 0.3), smoothstep(0.66, 0.72, land));
  surface = mix(surface, ice, alwaysCold);
  float cloud = smoothstep(0.53, 0.67, layered(n * vec3(2.6, 4.6, 2.6) + vec3(uTime * 0.012 + ridges * 0.9, 0.0, uTime * 0.007)));
  cloud = max(cloud, exp((dot(n, uSpot.xyz) - 1.0) * 60.0) * uSpot.w) * thaw * 0.9;
  surface = mix(surface, vec3(0.94, 0.96, 0.97), cloud);

  float lamp = smoothstep(-0.18, 0.92, dot(n, daySide));
  vec3 c = surface * lamp * arrived * 1.22;
  float front = age - 0.06;
  c += vec3(1.0, 0.36, 0.30) * exp(-front * front * 170.0) * step(0.001, uDawn) * 0.42 * lamp;
  float glint = pow(max(dot(reflect(-daySide, n), v), 0.0), 46.0);
  c += vec3(1.0) * glint * thaw * (1.0 - shore) * (1.0 - cloud) * 0.65;
  c += vec3(0.16, 0.50, 1.0) * pow(1.0 - level, 2.4) * thaw * 0.85;

  // Before the finale: a cold rim, brighter with each woken relay, and a small
  // patch of ice that shows the hand alone is not enough light.
  c += vec3(0.003, 0.008, 0.020);
  c += vec3(0.12, 0.36, 0.56) * pow(1.0 - level, 3.0) * clamp(-n.x + 0.2, 0.0, 1.0) * (0.22 + 0.70 * uStirring) * (1.0 - arrived);
  c += ice * exp((dot(n, uSpot.xyz) - 1.0) * 24.0) * uSpot.w * (1.0 - arrived) * 0.75;
  c = mix(c, skyToward(-v), mix(0.085, 0.13, arrived));
  gl_FragColor = vec4(rollOff(c), 1.0);
${FINISH}`;

const HALO_FRAGMENT = /* glsl */`
varying vec3 vBody;
varying vec3 vWorld;
uniform float uDawn;
void main() {
  float depth = clamp(-dot(normalize(vBody), normalize(cameraPosition - vWorld)) / 0.36, 0.0, 1.0);
  gl_FragColor = vec4(vec3(0.42, 0.78, 1.0), depth * depth * smoothstep(0.25, 0.9, uDawn) * 0.75);
${FINISH}`;

// The dock and its destinations share the harbour's open-ring insignia.
// A gap points towards the next unvisited light. Each carried colour
// opens its own moving curtain over the planet's night side. — GPT-6.3 Astra
const BUOY_VERTEX = /* glsl */`
attribute vec2 aLamp;
varying vec2 vArc;
varying vec2 vLamp;
void main() {
  vArc = position.xy;
  vLamp = aLamp;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.);
}`;
const BUOY_FRAGMENT = /* glsl */`
varying vec2 vArc;
varying vec2 vLamp;
void main() {
  float edge = 1. - smoothstep(0.01, 0.068, abs(length(vArc) - 0.93));
  float angle = atan(vArc.y, vArc.x);
  float lead = pow(max(cos(angle - uTime * 1.8), 0.), 8.);
  float gap = smoothstep(0.12, 0.34, abs(angle));
  vec3 tint = mix(vec3(1.0, 0.49, 0.075), vec3(0.045, 1., .77), vLamp.y);
  gl_FragColor = vec4(tint, gap * edge * (0.55 + 0.45 * lead) * vLamp.x);
${FINISH}`;

const AURORA_VERTEX = /* glsl */`
uniform float uTime;
uniform vec4 uPolar;
varying vec3 vPolar;
varying vec3 vTint;
void main() {
  float i = position.z, a = position.x, h = position.y;
  float tide = uTime * 0.54 + i;
  float band = 0.50 + 0.16 * i + 0.085 * sin(3. * a + tide) + 0.041 * sin(7. * a - tide);
  float reach = 0.21 + 0.08 * cos(8. * a + tide) + 0.06 * sin(13. * a - tide);
  float power = uPolar[int(i)];
  vec3 n = vec3(cos(a) * cos(band), sin(band), sin(a) * cos(band));
  vec3 p = n * ${PLANET_RADIUS.toFixed(2)} * (1.004 + h * reach * power);
  vPolar = vec3(a, h, power);
  if (i < 0.5) vTint = vec3(0.025, 1.0, 0.48);
  else if (i < 1.5) vTint = vec3(0.03, 0.62, 1.0);
  else if (i < 2.5) vTint = vec3(0.57, 0.2, 1.0);
  else vTint = vec3(1.0, 0.35, 0.12);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const AURORA_FRAGMENT = /* glsl */`
varying vec3 vPolar;
varying vec3 vTint;
void main() {
  float stripe = cos(vPolar.x * 95. + 4. * sin(17. * vPolar.x + uTime) + 2. * uTime);
  float edge = 1. - vPolar.y;
  gl_FragColor = vec4(vTint, vPolar.z * edge * edge * (.68 + .29 * stripe));
${FINISH}`;

const V = T.Vector3;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

// Built things go into one batch, so all the bevels, rivets, lacing and masts cost a
// single draw. Winding is repaired from the normals supplied with each triangle.
// — Claude Opus 5.6
function createForge() {
  const positions = [], normals = [], tints = [], pulses = [];
  const edgeA = new V(), edgeB = new V(), cross = new V();
  let tint = [0.5, 0.545, 0.58, 0.85];
  let channel = -1;

  const put = (p, n, along) => {
    positions.push(p.x, p.y, p.z);
    normals.push(n.x, n.y, n.z);
    tints.push(tint[0], tint[1], tint[2], tint[3]);
    pulses.push(channel, along);
  };
  const triangle = (a, b, c, na, nb, nc, ta = 0, tb = 0, tc = 0) => {
    cross.crossVectors(edgeA.subVectors(b, a), edgeB.subVectors(c, a));
    const outward = cross.x * (na.x + nb.x + nc.x) + cross.y * (na.y + nb.y + nc.y) + cross.z * (na.z + nb.z + nc.z);
    put(a, na, ta);
    if (outward >= 0) { put(b, nb, tb); put(c, nc, tc); } else { put(c, nc, tc); put(b, nb, tb); }
  };
  const quad = (a, b, c, d, n) => { triangle(a, b, c, n, n, n); triangle(a, c, d, n, n, n); };

  // A box with real chamfers: the lit edge is what makes near metal look machined.
  const box = (centre, axes, half, bevel) => {
    const corner = (signs, full) => {
      const p = centre.clone();
      for (let i = 0; i < 3; i++) p.addScaledVector(axes[i], signs[i] * (half[i] - (i === full ? 0 : bevel)));
      return p;
    };
    for (let k = 0; k < 3; k++) {
      const i = (k + 1) % 3, j = (k + 2) % 3;
      const signs = [0, 0, 0];
      const at = (full, s, u, v) => { signs[k] = s; signs[i] = u; signs[j] = v; return corner(signs, full); };
      for (const s of [-1, 1]) {
        const flat = axes[k].clone().multiplyScalar(s);
        quad(at(k, s, -1, -1), at(k, s, 1, -1), at(k, s, 1, 1), at(k, s, -1, 1), flat);
        for (const u of [-1, 1]) {
          const slant = flat.clone().addScaledVector(axes[i], u).normalize();
          quad(at(k, s, u, -1), at(k, s, u, 1), at(i, s, u, 1), at(i, s, u, -1), slant);
        }
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const signs = [x, y, z];
      const n = new V().addScaledVector(axes[0], x).addScaledVector(axes[1], y).addScaledVector(axes[2], z).normalize();
      triangle(corner(signs, 0), corner(signs, 1), corner(signs, 2), n, n, n);
    }
  };

  const tube = (points, radius, sides = 6) => {
    const last = points.length - 1;
    const rings = [];
    const tangent = new V(), normal = new V(), binormal = new V();
    tangent.subVectors(points[1], points[0]).normalize();
    normal.set(Math.abs(tangent.y) > 0.9 ? 1 : 0, Math.abs(tangent.y) > 0.9 ? 0 : 1, 0);
    points.forEach((point, i) => {
      tangent.subVectors(points[Math.min(i + 1, last)], points[Math.max(i - 1, 0)]).normalize();
      normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
      binormal.crossVectors(tangent, normal);
      const r = typeof radius === 'function' ? radius(i / last) : radius;
      const ring = [];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU;
        const n = normal.clone().multiplyScalar(Math.cos(a)).addScaledVector(binormal, Math.sin(a));
        ring.push({ n, p: point.clone().addScaledVector(n, r) });
      }
      rings.push(ring);
    });
    for (let i = 0; i < last; i++) for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides, t0 = i / last, t1 = (i + 1) / last;
      const a = rings[i][j], b = rings[i][k], c = rings[i + 1][k], d = rings[i + 1][j];
      triangle(a.p, b.p, c.p, a.n, b.n, c.n, t0, t0, t1);
      triangle(a.p, c.p, d.p, a.n, c.n, d.n, t0, t1, t1);
    }
  };

  // profile is a list of [radius, height] pairs along axis.
  const lathe = (centre, axis, profile, sides = 10) => {
    const right = new V().crossVectors(axis, Math.abs(axis.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0)).normalize();
    const up = new V().crossVectors(right, axis);
    const last = profile.length - 1;
    const rows = profile.map(([r, h], i) => {
      const before = profile[Math.max(0, i - 1)], after = profile[Math.min(last, i + 1)];
      const dr = after[0] - before[0], dh = after[1] - before[1];
      const row = [];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * TAU;
        const radial = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        row.push({
          p: centre.clone().addScaledVector(radial, r).addScaledVector(axis, h),
          n: radial.multiplyScalar(dh).addScaledVector(axis, -dr).normalize(),
        });
      }
      return row;
    });
    for (let i = 0; i < last; i++) for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      const a = rows[i][j], b = rows[i][k], c = rows[i + 1][k], d = rows[i + 1][j];
      triangle(a.p, b.p, c.p, a.n, b.n, c.n);
      triangle(a.p, c.p, d.p, a.n, c.n, d.n);
    }
  };

  return {
    box, tube, lathe,
    paint(r, g, b, metal = 0.85, pulse = -1) { tint = [r, g, b, metal]; channel = pulse; },
    strut(a, b, radius, sides = 4) { tube([a, b], radius, sides); },
    rivet(at, facing, radius) { lathe(at, facing, [[radius, 0], [radius * 0.72, radius * 0.55], [0.0004, radius * 0.75]], 5); },
    finish() {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('aTint', new T.Float32BufferAttribute(tints, 4));
      geometry.setAttribute('aPulse', new T.Float32BufferAttribute(pulses, 2));
      return geometry;
    },
  };
}

// One mirror: a slightly dished hexagon, a raised lip and a closed back.
function addPetalShape(geometry) {
  const position = [], normal = [], part = [], index = [];
  const put = (x, y, z, nx, ny, nz, p) => {
    position.push(x, y, z);
    normal.push(nx, ny, nz);
    part.push(p);
    return part.length - 1;
  };
  const dish = 0.10;
  const hub = put(0, 0, 0, 0, 0, 1, 0);
  const face = [], lip = [], edge = [], back = [];
  for (let k = 0; k < 6; k++) {
    const c = Math.cos(k * Math.PI / 3), s = Math.sin(k * Math.PI / 3);
    face.push(put(c * 0.87, s * 0.87, 0.04, -c * dish, -s * dish, 1, 0));
    lip.push(put(c * 0.87, s * 0.87, 0.04, c * 0.45, s * 0.45, 0.89, 1));
    edge.push(put(c, s, -0.05, c * 0.9, s * 0.9, 0.35, 1));
    back.push(put(c, s, -0.05, c * 0.35, s * 0.35, -0.93, 2));
  }
  const tail = put(0, 0, -0.26, 0, 0, -1, 2);
  for (let k = 0; k < 6; k++) {
    const m = (k + 1) % 6;
    index.push(hub, face[k], face[m], lip[k], edge[k], edge[m], lip[k], edge[m], lip[m], tail, back[m], back[k]);
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aPart', new T.Float32BufferAttribute(part, 1));
  geometry.setIndex(index);
}

// Shared vertices matter here: melting ice needs smooth normals after every bite.
// — Claude Opus 5.6
function createRoundBody(detail) {
  const t = (1 + Math.sqrt(5)) / 2;
  const points = [];
  const add = (x, y, z) => {
    const length = Math.hypot(x, y, z);
    points.push([x / length, y / length, z / length]);
    return points.length - 1;
  };
  [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
    .forEach(p => add(...p));
  let faces = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
    3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  for (let level = 0; level < detail; level++) {
    const seen = new Map(), next = [];
    const middle = (a, b) => {
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      if (!seen.has(key)) {
        const p = points[a], q = points[b];
        seen.set(key, add(p[0] + q[0], p[1] + q[1], p[2] + q[2]));
      }
      return seen.get(key);
    };
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i], b = faces[i + 1], c = faces[i + 2];
      const ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
      next.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    faces = next;
  }
  return { directions: new Float32Array(points.flat()), index: new Uint16Array(faces) };
}

function createPlumeShape(along, around) {
  const position = [], index = [];
  for (let shell = 0; shell < 2; shell++) {
    const start = position.length / 3;
    for (let i = 0; i <= along; i++) for (let j = 0; j <= around; j++) position.push(i / along, j / around, shell);
    for (let i = 0; i < along; i++) for (let j = 0; j < around; j++) {
      const a = start + i * (around + 1) + j, b = a + around + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

export function create({ scene, random, zonePlay = true }) {
  const between = (low, high) => low + (high - low) * random();
  // Places a point where it will appear at the given spot on the z = 0 plane.
  const onScreen = (x, y, z) => new V(x * (8 - z) / 8, y * (8 - z) / 8, z);
  const star = new V(-11.5, 1.4, -5);
  const planet = new V(7.12, 4.18, -30);
  const eye = new V(0, 0, 8);

  const trail = Array.from({ length: TRAIL }, () => new T.Vector4(0, 0, 0, 0));
  const signals = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, -100));
  const shared = {
    uTime: { value: 0 },
    uTrail: { value: trail },
    uTrailPhase: { value: 0 },
    uFocus: { value: new T.Vector4(0, 0, 0, 0) },
    uBank: { value: [1, 0, 0, 0, 0] },
    uUnion: { value: new V(0, 0, 0) },
    uSignal: { value: signals },
    uAnswer: { value: new T.Vector4(0, 0, 0, -100) },
    uAnswerReach: { value: 2.6 },
    uCharge: { value: new T.Vector4(0, 0, 0, 0) },
    uBeacon: { value: new T.Vector4(0, 0, 0, 0) },
    uRelay: { value: [0, 0, 0, 0] },
    uDawn: { value: 0 },
    uStirring: { value: 0 },
    uSpot: { value: new T.Vector4(0, 0, 1, 0) },
    uTouch: { value: new T.Vector4(0, 0, 0, 0) },
    uLoops: { value: new T.Vector4(0.3, 0.3, 0.3, 0.3) },
  };

  scene.background = new T.Color(0x2b7dc0);
  const material = (vertexShader, fragmentShader, options = {}, extra = {}) => new T.ShaderMaterial({
    uniforms: { ...shared, ...extra }, vertexShader, fragmentShader: DAYLIGHT + fragmentShader, ...options,
  });
  const light = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
  const vapour = { transparent: true, depthWrite: false };
  // Shaders move most vertices, so stored bounds would cull things that are in view.
  const place = (object, order = 0) => {
    object.frustumCulled = false;
    object.renderOrder = order;
    scene.add(object);
    return object;
  };

  place(new T.Mesh(new T.SphereGeometry(1, 32, 20), material(SKY_VERTEX, SKY_FRAGMENT, { side: T.BackSide, depthWrite: false })), -20);
  place(new T.Mesh(new T.SphereGeometry(STAR_RADIUS, 72, 52), material(BODY_VERTEX, STAR_FRAGMENT))).position.copy(star);

  // ---- Plasma loops, rooted on the part of the star's edge that is in view ----
  const loopHeights = [];
  {
    const toEye = eye.clone().sub(star);
    const nearness = STAR_RADIUS / toEye.length();
    toEye.normalize();
    const rightward = new V(toEye.z, 0, -toEye.x).normalize();
    const upward = new V().crossVectors(toEye, rightward);
    const position = [], normal = [], foot = [], run = [], index = [];
    [0.10, -0.15, -0.40, 0.52].forEach((angle, loop) => {
      const limb = rightward.clone().multiplyScalar(Math.cos(angle)).addScaledVector(upward, Math.sin(angle));
      const out = toEye.clone().multiplyScalar(nearness).addScaledVector(limb, Math.sqrt(1 - nearness * nearness)).normalize();
      const sweep = new V().crossVectors(toEye, limb).normalize();
      const root = star.clone().addScaledVector(out, STAR_RADIUS);
      loopHeights.push(root.y * 8 / (8 - root.z));
      const wide = between(0.55, 0.95), high = between(0.75, 1.25);
      for (let strand = 0; strand < 5; strand++) {
        const spread = 0.72 + strand * 0.10 + between(-0.02, 0.02);
        const lean = between(-0.16, 0.16), depth = between(-0.22, 0.22);
        const points = [], feet = [];
        for (let i = 0; i <= 34; i++) {
          const a = i / 34 * Math.PI;
          const across = Math.cos(a) * wide * spread + lean * Math.sin(a);
          const lift = Math.sin(a) * high * spread * (1 + 0.05 * Math.sin(a * 5 + strand));
          points.push(root.clone().addScaledVector(sweep, across).addScaledVector(out, lift - 0.12).addScaledVector(toEye, depth * Math.sin(a)));
          feet.push(out.clone().addScaledVector(sweep, across / STAR_RADIUS).normalize().multiplyScalar(STAR_RADIUS - 0.3).add(star));
        }
        const base = position.length / 3;
        const tangent = new V(), one = new V(), two = new V(), n = new V();
        points.forEach((point, i) => {
          tangent.subVectors(points[Math.min(34, i + 1)], points[Math.max(0, i - 1)]).normalize();
          one.crossVectors(tangent, toEye).normalize();
          two.crossVectors(tangent, one);
          const thick = (0.022 + 0.018 * random()) * (0.6 + 0.8 * Math.abs(Math.cos(i / 34 * Math.PI)));
          for (let j = 0; j < 5; j++) {
            const a = j / 5 * TAU;
            n.copy(one).multiplyScalar(Math.cos(a)).addScaledVector(two, Math.sin(a));
            position.push(point.x + n.x * thick, point.y + n.y * thick, point.z + n.z * thick);
            normal.push(n.x, n.y, n.z);
            foot.push(feet[i].x, feet[i].y, feet[i].z);
            run.push(loop, i / 34);
          }
          if (i < 34) for (let j = 0; j < 5; j++) {
            const a = base + i * 5 + j, b = base + i * 5 + (j + 1) % 5;
            index.push(a, b, a + 5, b, b + 5, a + 5);
          }
        });
      }
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('aFoot', new T.Float32BufferAttribute(foot, 3));
    geometry.setAttribute('aLoop', new T.Float32BufferAttribute(run, 2));
    geometry.setIndex(index);
    place(new T.Mesh(geometry, material(LOOP_VERTEX, LOOP_FRAGMENT, { ...vapour, side: T.DoubleSide })), 2);
  }

  // ---- The ribbon ----
  // It comes out from behind the star, sweeps close to us, then hooks up and back
  // overhead. In the shallow header that is only a line of glitter; the opening
  // shows the return arc and how big the whole thing is. — Claude Opus 5.6
  const path = new T.CatmullRomCurve3([
    [-10, -2.6, -15], [-5.6, -2.1, -10], [-1.6, -1.25, -5.2], [1.6, -0.35, -4.2], [5.2, 0.62, -7.5],
    [9.5, 2.2, -14], [13.5, 5.2, -23], [13.2, 9.0, -33], [6, 12.3, -43], [-6, 13.9, -50], [-20, 14.3, -51],
  ].map(p => new V(...p)), false, 'centripetal');
  path.arcLengthDivisions = 600;
  const pathLength = path.getLength();
  const ribbonAt = distance => {
    const u = clamp(distance / pathLength, 0, 1);
    const at = path.getPointAt(u), along = path.getTangentAt(u);
    const across = new V(0, 0.75 + 0.2 * u, -0.66 + 0.4 * u).normalize();
    across.addScaledVector(along, -across.dot(along)).normalize();
    return { at, along, across, facing: new V().crossVectors(along, across) };
  };

  const petals = { centre: [], folded: [], foldFacing: [], across: [], trait: [], mark: [] };
  const beamSources = [];
  const addPetal = (centre, folded, foldFacing, across, radius, bank, order, mark) => {
    petals.centre.push(centre.x, centre.y, centre.z);
    petals.folded.push(folded.x, folded.y, folded.z);
    petals.foldFacing.push(foldFacing.x, foldFacing.y, foldFacing.z);
    petals.across.push(across.x, across.y, across.z);
    petals.trait.push(radius, random(), bank, order);
    petals.mark.push(mark);
  };
  {
    // Fewer, larger petals far away: they stay readable as hexagons at a distance.
    let column = 0;
    for (let distance = 3.2; distance < pathLength - 0.4;) {
      const rows = distance < 34 ? 9 : distance < 54 ? 7 : 5;
      const radius = RIBBON_WIDTH / (rows * 1.8187);
      const { at, across, facing } = ribbonAt(distance);
      for (let row = 0; row < rows; row++) {
        const offset = (row - (rows - 1) / 2 + (column % 2 ? 0.25 : -0.25)) * 1.8187 * radius;
        const centre = at.clone().addScaledVector(across, offset).addScaledVector(facing, offset * offset * 0.12);
        addPetal(centre, centre, facing, across, radius, 0, 0, column % 16 === 0 ? 1 : 0);
        const reachable = distance > 7 && distance < 31;
        if (reachable && random() < 0.034 && beamSources.length < 26) beamSources.push({ from: centre, bank: 0, width: 0.021 });
        if (distance > 44 && distance < 72 && random() < 0.016 && beamSources.length < 33) beamSources.push({ from: centre, bank: 0, width: 0.035 });
      }
      column++;
      distance += radius * 1.575;
    }
  }

  // ---- Four sleeping relays, each with a folded bank of 61 mirrors ----
  const pylons = [
    { head: onScreen(-1.45, -0.20, -6), size: 0.70 },
    { head: onScreen(0.15, -1.10, -3.6), size: 0.58 },
    { head: onScreen(0.52, 0.52, -5.5), size: 0.66 },
    { head: onScreen(2.55, 1.0, -9), size: 0.76 },
  ];
  pylons.forEach((pylon, bank) => {
    let nearest = Infinity;
    for (let distance = 5; distance < 34; distance += 0.12) {
      const frame = ribbonAt(distance);
      const gap = frame.at.distanceTo(pylon.head);
      if (gap < nearest) {
        nearest = gap;
        const side = Math.sign(new V().subVectors(pylon.head, frame.at).dot(frame.across)) || 1;
        pylon.base = frame.at.clone().addScaledVector(frame.across, side * RIBBON_WIDTH * 0.53);
      }
    }
    pylon.axis = pylon.head.clone().sub(pylon.base).normalize();
    const toStar = star.clone().sub(pylon.head).normalize();
    const facing = eye.clone().sub(pylon.head).normalize().multiplyScalar(1.4).add(toStar).normalize();
    const right = new V().crossVectors(new V(0, 1, 0), facing).normalize();
    const up = new V().crossVectors(facing, right);
    pylon.facing = facing;
    pylon.lens = pylon.head.clone().addScaledVector(facing, 0.16);
    const grid = pylon.size / 7.8;
    let count = 0;
    for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) {
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (ring > 4) continue;
      const x = 1.5 * grid * q, y = 1.7321 * grid * (r + q / 2);
      const bowl = (x * x + y * y) * 0.34 / pylon.size;
      const centre = pylon.head.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(facing, 0.10 + bowl);
      // Folded, the same mirrors overlap like scales around a closed bud.
      const turn = count * 2.39996, climb = count / 60;
      const radial = right.clone().multiplyScalar(Math.cos(turn)).addScaledVector(facing, Math.sin(turn));
      radial.addScaledVector(pylon.axis, -radial.dot(pylon.axis)).normalize();
      const girth = pylon.size * (0.07 + 0.13 * Math.sin(Math.PI * Math.min(1, climb * 0.86 + 0.12)));
      const folded = pylon.head.clone().addScaledVector(pylon.axis, (climb - 0.42) * pylon.size * 0.72).addScaledVector(radial, girth);
      const foldFacing = radial.clone().addScaledVector(pylon.axis, 0.45).normalize();
      addPetal(centre, folded, foldFacing, up, grid / 1.05, bank + 1, 1 - ring / 4, ring === 4 && (q === 0 || r === 0 || q + r === 0) ? 1 : 0);
      if (ring === 3 && (count % 7 === 0) && beamSources.length < 45) beamSources.push({ from: centre, bank: bank + 1, width: 0.016 });
      count++;
    }
  });

  const petalGeometry = new T.InstancedBufferGeometry();
  addPetalShape(petalGeometry);
  const perPetal = (name, list, size) => petalGeometry.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(list), size));
  perPetal('aCentre', petals.centre, 3);
  perPetal('aFolded', petals.folded, 3);
  perPetal('aFoldFacing', petals.foldFacing, 3);
  perPetal('aAcross', petals.across, 3);
  perPetal('aTrait', petals.trait, 4);
  perPetal('aMark', petals.mark, 1);
  petalGeometry.instanceCount = petals.mark.length;
  place(new T.Mesh(petalGeometry, material(DAYLIGHT + FOLLOW + PETAL_VERTEX, PETAL_FRAGMENT)));

  // ---- A few dozen visible beams, plus the four links the relay passes along ----
  {
    const links = pylons.map((pylon, i) => ({
      from: pylon.lens, to: i < 3 ? pylons[i + 1].lens : planet, bank: 0, link: i, width: i < 3 ? 0.030 : 0.05,
    }));
    const all = [...beamSources, ...links];
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const from = [], to = [], trait = [];
    for (const beam of all) {
      const end = beam.to || beam.from;
      from.push(beam.from.x, beam.from.y, beam.from.z);
      to.push(end.x, end.y, end.z);
      trait.push(beam.bank, random(), beam.link === undefined ? -1 : beam.link, beam.width);
    }
    geometry.setAttribute('aFrom', new T.InstancedBufferAttribute(new Float32Array(from), 3));
    geometry.setAttribute('aTo', new T.InstancedBufferAttribute(new Float32Array(to), 3));
    geometry.setAttribute('aBeam', new T.InstancedBufferAttribute(new Float32Array(trait), 4));
    geometry.instanceCount = all.length;
    place(new T.Mesh(geometry, material(FOLLOW + BEAM_VERTEX, BEAM_FRAGMENT, { ...light, side: T.DoubleSide })), 6);
  }
  place(new T.Mesh(new T.PlaneGeometry(1, 1), material(FOCUS_VERTEX, FOCUS_FRAGMENT, { ...light, depthTest: false })), 8);

  // ---- Everything the makers built: ribbon frame, masts, harbour ring, gantry ----
  const forge = createForge();
  const pale = () => forge.paint(0.50, 0.545, 0.58, 0.85);
  const dark = () => forge.paint(0.15, 0.18, 0.215, 0.6);
  const red = () => forge.paint(0.78, 0.085, 0.03, 0.12);
  {
    const stations = [];
    for (let distance = 3; distance < pathLength; distance += distance < 34 ? 0.5 : 1.0) stations.push(ribbonAt(distance));
    for (const side of [-1, 1]) {
      pale();
      forge.tube(stations.map(s => s.at.clone().addScaledVector(s.across, side * RIBBON_WIDTH * 0.53).addScaledVector(s.facing, 0.05)), 0.028, 5);
    }
    dark();
    forge.tube(stations.map(s => s.at.clone().addScaledVector(s.facing, -0.24)), 0.055, 6);
    for (let i = 0, distance = 3.4; distance < pathLength - 1; i++, distance += distance < 34 ? 1.06 : 2.0) {
      const s = ribbonAt(distance);
      const major = i % 5 === 0;
      const spine = s.at.clone().addScaledVector(s.facing, -0.24);
      if (major) red(); else pale();
      for (const side of [-1, 1]) {
        const rail = s.at.clone().addScaledVector(s.across, side * RIBBON_WIDTH * 0.53).addScaledVector(s.facing, 0.05);
        forge.strut(spine, rail, major ? 0.026 : 0.014, 4);
        if (major && distance < 34) forge.box(rail, [s.along, s.across, s.facing], [0.11, 0.045, 0.045], 0.014);
      }
    }
  }
  pylons.forEach((pylon, i) => {
    const { base, head, axis, facing, size } = pylon;
    const length = base.distanceTo(head);
    const up = facing.clone().addScaledVector(axis, -facing.dot(axis)).normalize();
    const side = new V().crossVectors(axis, up);
    dark();
    forge.tube([base, base.clone().lerp(head, 0.5), head.clone().addScaledVector(axis, size * 0.28)], t => 0.060 - 0.032 * t, 8);
    forge.box(base, [axis, up, side], [0.09, 0.11, 0.11], 0.025);
    red();
    for (const t of [0.24, 0.58]) {
      const wide = 0.060 - 0.032 * t * length / (length + size * 0.28);
      forge.lathe(base.clone().lerp(head, t), axis, [[wide, -0.045], [wide + 0.014, -0.032], [wide + 0.014, 0.032], [wide, 0.045]], 8);
    }
    // A strip along the mast fills with light as the relay charges.
    forge.paint(0.05, 0.075, 0.10, 0.2, i);
    forge.tube([base.clone().addScaledVector(up, 0.066), head.clone().addScaledVector(up, 0.048)], 0.013, 5);
    forge.paint(0.05, 0.075, 0.10, 0.2, i);
    forge.lathe(head.clone().addScaledVector(facing, 0.02), facing, [[0.055, 0], [0.060, 0.05], [0.040, 0.09], [0.001, 0.105]], 10);
    forge.paint(0.30, 0.035, 0.015, 0.1, 4 + i);
    forge.lathe(head.clone().addScaledVector(axis, size * 0.28), axis, [[0.030, 0], [0.042, 0.03], [0.030, 0.062], [0.001, 0.078]], 8);
  });

  // The dock is the makers' open ring, used honestly as a harbour: ships lie inside
  // the wall and leave through the gap. — Claude Opus 5.6
  const dockAt = new V(-0.93, 0.97, -1.5);
  const dockFacing = new V(-0.26, 0.30, 0.92).normalize();
  const dockRight = new V().crossVectors(new V(0, 1, 0), dockFacing).normalize();
  const dockUp = new V().crossVectors(dockFacing, dockRight);
  const inDock = (x, y, z = 0) => dockAt.clone().addScaledVector(dockRight, x).addScaledVector(dockUp, y).addScaledVector(dockFacing, z);
  const slots = [[0.25, 0.015], [-0.02, 0.27], [-0.05, -0.27], [-0.31, 0.0]].map(([x, y]) => inDock(x, y, 0.02));
  {
    const gap = 0.44, turn = TAU - gap * 2, parts = 28;
    const rim = (radius, depth, i, count) => {
      const a = gap + turn * i / count;
      return inDock(Math.cos(a) * radius, Math.sin(a) * radius, depth);
    };
    const arc = (radius, depth) => Array.from({ length: 65 }, (_, i) => rim(radius, depth, i, 64));
    pale();
    forge.tube(arc(0.68, 0), 0.024, 7);
    forge.tube(arc(0.575, 0), 0.016, 6);
    dark();
    forge.tube(arc(0.628, -0.085), 0.014, 5);
    for (let i = 0; i <= parts; i++) {
      const outer = rim(0.68, 0, i, parts), inner = rim(0.575, 0, i, parts), keel = rim(0.628, -0.085, i, parts);
      if (i % 7 === 3) red(); else pale();
      forge.strut(outer, inner, i % 7 === 3 ? 0.014 : 0.007);
      dark();
      forge.strut(inner, keel, 0.006);
      if (i < parts) forge.strut(outer, rim(0.575, 0, i + 1, parts), 0.006);
      pale();
      forge.rivet(outer.clone().addScaledVector(dockFacing, 0.021), dockFacing, 0.010);
    }
    for (const end of [0, 1]) {
      const a = gap + turn * end;
      const radial = dockRight.clone().multiplyScalar(Math.cos(a)).addScaledVector(dockUp, Math.sin(a));
      const along = new V().crossVectors(dockFacing, radial);
      red();
      forge.box(inDock(Math.cos(a) * 0.628, Math.sin(a) * 0.628, -0.02), [radial, along, dockFacing], [0.088, 0.034, 0.066], 0.014);
      pale();
      forge.lathe(inDock(Math.cos(a) * 0.628, Math.sin(a) * 0.628, 0.045), dockFacing, [[0.030, 0], [0.030, 0.018], [0.001, 0.034]], 8);
    }
    dark();
    slots.forEach((slot, i) => {
      const [x, y] = [[0.25, 0.015], [-0.02, 0.27], [-0.05, -0.27], [-0.31, 0]][i];
      const a = [1.25, 1.75, 4.55, Math.PI][i];
      forge.strut(inDock(Math.cos(a) * 0.575, Math.sin(a) * 0.575), inDock(x - 0.05, y, -0.045), 0.007);
      forge.strut(inDock(x - 0.09, y, -0.045), inDock(x + 0.08, y, -0.045), 0.011, 5);
    });
  }

  // The gantry is close enough to read rivets, and stays at the edges so it never
  // covers what the hand is doing. It extends past every window shape.
  // — Claude Opus 5.6
  {
    const lattice = (a, b, across, width, panels) => {
      const along = b.clone().sub(a);
      const step = along.length() / panels;
      along.normalize();
      const out = new V().crossVectors(along, across).normalize();
      if (out.z < 0) out.negate();
      const node = (i, side, depth = 0) => a.clone().addScaledVector(along, step * i).addScaledVector(across, side * width).addScaledVector(out, depth);
      for (let i = 0; i < panels; i++) {
        for (const side of [-1, 1]) {
          if (i % 5 === 2) red(); else dark();
          forge.box(node(i + 0.5, side), [along, across, out], [step / 2 - 0.0015, 0.018, 0.028], 0.005);
          dark();
          forge.box(node(i, side * 0.92, 0.026), [along, across, out], [0.036, 0.030, 0.005], 0.003);
          for (const [x, y] of [[-0.022, 0.012], [0.022, 0.012], [0, -0.014]]) {
            forge.rivet(node(i, side * 0.92, 0.031).addScaledVector(along, x).addScaledVector(across, y), out, 0.0062);
          }
          const from = node(i, side, side * 0.010), to = node(i + 1, -side, side * 0.010);
          const run = to.clone().sub(from);
          const half = run.length() / 2;
          run.normalize();
          const wide = new V().crossVectors(out, run).normalize();
          forge.box(from.clone().add(to).multiplyScalar(0.5), [run, wide, out], [half, 0.0095, 0.004], 0.002);
        }
      }
    };
    lattice(new V(-1.665, -3.3, 4.3), new V(-1.665, 3.3, 4.3), new V(1, 0, 0), 0.070, 25);
    // Set slightly behind the column so crossing plates never fight for one depth.
    lattice(new V(-2.05, -0.905, 4.27), new V(2.15, -0.905, 4.27), new V(0, 1, 0), 0.052, 17);
    lattice(new V(-2.05, 1.03, 4.27), new V(2.15, 1.03, 4.27), new V(0, 1, 0), 0.052, 17);
    dark();
    const brace = (ax, ay, bx, by) => {
      const from = new V(ax, ay, 4.3), to = new V(bx, by, 4.3), run = to.clone().sub(from), half = run.length() / 2;
      run.normalize();
      forge.box(from.add(to).multiplyScalar(0.5), [run, new V(-run.y, run.x, 0), new V(0, 0, 1)], [half, 0.017, 0.022], 0.005);
    };
    brace(-1.62, -0.52, -1.26, -0.87);
    brace(-1.62, 0.66, -1.26, 0.99);
    // A crane line with a small open ring for a hook.
    forge.strut(new V(-1.16, 1.0, 4.3), new V(-1.16, 0.80, 4.3), 0.0035, 5);
    red();
    forge.box(new V(-1.16, 0.795, 4.3), [new V(1, 0, 0), new V(0, 1, 0), new V(0, 0, 1)], [0.017, 0.022, 0.014], 0.005);
    forge.tube(Array.from({ length: 25 }, (_, i) => {
      const a = 1.5 - i / 24 * 5.3;
      return new V(-1.16 + Math.cos(a) * 0.036, 0.735 + Math.sin(a) * 0.036, 4.3);
    }), 0.0065, 6);
    dark();
    for (const [height, sag] of [[0.93, 0.05], [0.985, 0.10]]) {
      forge.tube(Array.from({ length: 33 }, (_, i) => new V(-1.6 + i / 32 * 3.7, height - Math.sin(i / 32 * Math.PI) * sag, 4.22)), 0.0036, 5);
    }
  }
  place(new T.Mesh(forge.finish(), material(SOLID_VERTEX, SOLID_FRAGMENT)));

  // ---- The frozen planet ----
  place(new T.Mesh(new T.SphereGeometry(PLANET_RADIUS, 72, 52), material(BODY_VERTEX, PLANET_FRAGMENT))).position.copy(planet);
  place(new T.Mesh(new T.SphereGeometry(PLANET_RADIUS * 1.07, 56, 36), material(BODY_VERTEX, HALO_FRAGMENT, { ...light, side: T.BackSide })), 1).position.copy(planet);

  // ---- Drifting ice flakes ----
  {
    const geometry = new T.InstancedBufferGeometry();
    const corners = [];
    for (let i = 0; i < 6; i++) corners.push(Math.cos(i * TAU / 6), Math.sin(i * TAU / 6), 0);
    geometry.setAttribute('position', new T.Float32BufferAttribute(corners, 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
    const home = [], seed = [];
    for (let i = 0; i < 420; i++) {
      home.push(between(-6, 6), between(-1, 1) * (random() < 0.7 ? 2.2 : 6), between(-5.5, 2.6));
      seed.push(random(), random(), random(), random());
    }
    geometry.setAttribute('aHome', new T.InstancedBufferAttribute(new Float32Array(home), 3));
    geometry.setAttribute('aSeed', new T.InstancedBufferAttribute(new Float32Array(seed), 4));
    geometry.instanceCount = 420;
    place(new T.Mesh(geometry, material(FLAKE_VERTEX, FLAKE_FRAGMENT, { side: T.DoubleSide })));
  }

  // ---- Comets ----
  const ball = createRoundBody(4);
  const tailShape = createPlumeShape(34, 24);
  const jetShape = createPlumeShape(14, 16);
  const addPlume = (shape, flow, hood, order) => {
    const uniforms = {
      uOrigin: { value: new V(0, 0, 0) }, uAxis: { value: new V(1, 0, 0) }, uBend: { value: new V(0, 0, 0) },
      uShape: { value: new T.Vector4(0.1, 0.3, 1, hood) }, uVapour: { value: new T.Vector4(0, flow, hood, 0) },
    };
    place(new T.Mesh(shape, material(PLUME_VERTEX, PLUME_FRAGMENT, vapour, uniforms)), order);
    return uniforms;
  };

  const sculpt = comet => {
    const { radii, rest } = comet;
    const directions = ball.directions, faces = ball.index;
    const p = comet.position.array, n = comet.normal.array, melt = comet.melt.array;
    for (let i = 0, j = 0; i < radii.length; i++, j += 3) {
      const r = radii[i];
      p[j] = directions[j] * r;
      p[j + 1] = directions[j + 1] * r;
      p[j + 2] = directions[j + 2] * r;
      melt[i] = 1 - r / rest[i];
    }
    n.fill(0);
    for (let f = 0; f < faces.length; f += 3) {
      const a = faces[f] * 3, b = faces[f + 1] * 3, c = faces[f + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
      const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
      n[a] += x; n[a + 1] += y; n[a + 2] += z;
      n[b] += x; n[b + 1] += y; n[b + 2] += z;
      n[c] += x; n[c + 1] += y; n[c + 2] += z;
    }
    for (let j = 0; j < n.length; j += 3) {
      const length = Math.hypot(n[j], n[j + 1], n[j + 2]) || 1;
      n[j] /= length; n[j + 1] /= length; n[j + 2] /= length;
    }
    comet.position.needsUpdate = comet.normal.needsUpdate = comet.melt.needsUpdate = true;
  };

  const makeComet = ({ x, y, z, size, holdsSeed }) => {
    const directions = ball.directions, count = directions.length / 3;
    const phase = Array.from({ length: 4 }, () => between(0, TAU));
    const hollows = Array.from({ length: 8 }, () => ({
      d: new V(between(-1, 1), between(-1, 1), between(-1, 1) + 0.001).normalize(), wide: between(0.86, 0.965), deep: between(0.05, 0.13),
    }));
    const rest = new Float32Array(count);
    let full = 0;
    for (let i = 0, j = 0; i < count; i++, j += 3) {
      const a = directions[j], b = directions[j + 1], c = directions[j + 2];
      let r = 1 + 0.17 * Math.sin(a * 2.4 + phase[0]) * Math.cos(b * 2.1 + phase[1])
        + 0.09 * Math.sin(c * 4.3 + phase[2] + a * 2.2) + 0.04 * Math.sin(b * 7.1 + phase[3] + c * 3);
      for (const { d, wide, deep } of hollows) {
        const k = clamp((a * d.x + b * d.y + c * d.z - wide) / (1 - wide), 0, 1);
        r -= deep * k * k * (3 - 2 * k);
      }
      rest[i] = r * size * 0.94;
      full += rest[i] / count;
    }
    const geometry = new T.BufferGeometry();
    const attribute = itemSize => new T.BufferAttribute(new Float32Array(count * itemSize), itemSize).setUsage(T.DynamicDrawUsage);
    const position = attribute(3), normal = attribute(3), melt = attribute(1);
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setAttribute('aMelt', melt);
    geometry.setIndex(new T.BufferAttribute(ball.index, 1));
    const uniforms = { uHot: { value: new T.Vector4(-1, 0, 0, 0) }, uGrain: { value: new V(between(0, 40), between(0, 40), between(0, 40)) }, uEmber: { value: holdsSeed ? 1 : 0 } };
    const comet = {
      mesh: place(new T.Mesh(geometry, material(COMET_VERTEX, COMET_FRAGMENT, {}, uniforms))), uniforms,
      tail: addPlume(tailShape, 0.55, 1, 3), jet: addPlume(jetShape, 1.7, 0, 4),
      position, normal, melt, rest, radii: rest.slice(), full, core: Math.min(size * 0.38, 0.105), size, holdsSeed,
      at: new V(x, y, z), velocity: new V(0.02, 0.01, 0), depth: z, home: x, lane: y,
      hot: new V(-1, 0, 0), hotWorld: new V(-1, 0, 0), contact: new V(-1, 0, 0), away: new V(1, 0, 0),
      axis: new V(between(-0.4, 0.4), between(-0.3, 0.3), 1).normalize(), spin: between(0.10, 0.18) * (random() < 0.5 ? -1 : 1),
      heat: 0, warm: 0.05, reach: full, ice: 1, fade: 1, absent: 0, exposure: 0, chips: 0,
    };
    sculpt(comet);
    return comet;
  };
  const comets = [
    makeComet({ x: 0.12, y: -0.08, z: 0.05, size: 0.31, holdsSeed: true }),
    makeComet({ x: -0.95, y: -1.02, z: -0.15, size: 0.18, holdsSeed: false }),
    makeComet({ x: 1.42, y: -0.42, z: -0.35, size: 0.23, holdsSeed: false }),
  ];

  // ---- Ships ----
  const hullForge = createForge();
  {
    const nose = new V(1, 0, 0), centre = new V(0, 0, 0);
    hullForge.paint(0.62, 0.66, 0.69, 0.55);
    hullForge.lathe(centre, nose, [[0.001, -0.212], [0.013, -0.203], [0.024, -0.13], [0.0285, -0.02], [0.025, 0.09], [0.014, 0.166]], 12);
    hullForge.paint(0.78, 0.085, 0.03, 0.12);
    hullForge.lathe(centre, nose, [[0.024, -0.142], [0.0290, -0.134], [0.0300, -0.108], [0.0272, -0.098]], 12);
    hullForge.lathe(centre, nose, [[0.014, 0.176], [0.012, 0.194], [0.001, 0.226]], 10);
    hullForge.paint(0.20, 0.23, 0.27, 0.6);
    hullForge.lathe(centre, nose, [[0.017, 0.158], [0.026, 0.163], [0.026, 0.177], [0.015, 0.182]], 10);
    hullForge.paint(0.03, 0.06, 0.10, 0.8);
    hullForge.lathe(new V(0.045, 0.020, 0), new V(0, 1, 0), [[0.021, 0], [0.019, 0.010], [0.010, 0.017], [0.001, 0.019]], 9);
    hullForge.paint(0.40, 0.44, 0.48, 0.8);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU + 0.5, out = new V(0, Math.cos(a), Math.sin(a));
      hullForge.box(new V(-0.172, 0, 0).addScaledVector(out, 0.033), [nose, out, new V().crossVectors(nose, out)], [0.030, 0.021, 0.0032], 0.0015);
    }
  }
  const sailGeometry = new T.BufferGeometry();
  {
    const position = [], index = [];
    for (let gore = 0; gore < 5; gore++) {
      const start = position.length / 3;
      for (let i = 0; i <= 9; i++) for (let j = 0; j <= 6; j++) position.push(0.03 + i / 9 * 0.97, j / 3 - 1, gore);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) {
        const a = start + i * 7 + j;
        index.push(a, a + 7, a + 1, a + 1, a + 7, a + 8);
      }
    }
    sailGeometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    sailGeometry.setIndex(index);
  }
  const SHIPS = 5;
  const fleet = SHIPS + (zonePlay ? 1 : 0);
  const sailState = new T.InstancedBufferAttribute(new Float32Array(fleet * 4), 4).setUsage(T.DynamicDrawUsage);
  sailGeometry.setAttribute('aState', sailState);
  const hulls = place(new T.InstancedMesh(hullForge.finish(), material(SOLID_VERTEX, SOLID_FRAGMENT), fleet));
  const sails = place(new T.InstancedMesh(sailGeometry, material(SAIL_VERTEX, SAIL_FRAGMENT, { side: T.DoubleSide }), fleet));

  // The sailing route leaves the harbour, follows the ribbon out, rounds the planet
  // and comes home, so one launch keeps paying off for a minute or more.
  // — Claude Opus 5.6
  const mouth = inDock(1.02, 0.03, 0.05);
  const route = [
    mouth, new V(2.0, 0.85, -3.5), new V(5.0, 2.9, -12), new V(12.0, 4.4, -25), new V(11.4, 7.8, -34),
    new V(4.0, 8.4, -35), new V(0.6, 4.7, -27), new V(-1.0, 3.3, -13), new V(0.35, 1.45, -3.0),
  ];
  const ships = Array.from({ length: SHIPS }, (_, i) => {
    const wanders = i === SHIPS - 1;
    const at = wanders ? new V(8.6, 3.1, -17.5) : slots[i].clone();
    const heading = wanders ? new V(0.42, 0.14, -0.9).normalize() : dockRight.clone().addScaledVector(dockUp, [0.02, -0.10, 0.10, 0.0][i]).normalize();
    return {
      at, wanders, slot: wanders ? null : slots[i], rest: heading.clone(), heading, velocity: heading.clone().multiplyScalar(wanders ? 0.8 : 0),
      turn: new T.Quaternion().setFromUnitVectors(new V(1, 0, 0), heading), state: wanders ? 1 : 0, next: wanders ? 3 : 0,
      open: wanders ? 1 : 0, peek: 0, lit: 0, exposure: 0, phase: random(), called: Infinity,
    };
  });

  // ---- The seed: hidden in the first comet until its ice is gone ----
  const seedForge = createForge();
  {
    const profile = [[0.001, -0.090], [0.024, -0.081], [0.041, -0.056], [0.047, -0.022], [0.041, 0.012], [0.026, 0.046], [0.011, 0.074], [0.001, 0.090]];
    seedForge.paint(1.0, 0.45, 0.063, 0.1, 9);
    seedForge.lathe(new V(0, 0, 0), new V(0, 1, 0), profile, 16);
    seedForge.paint(0.105, 0.042, 0.016, 0.45);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU;
      seedForge.tube(profile.map(([r, h]) => new V(Math.cos(a) * (r + 0.003), h * 1.03, Math.sin(a) * (r + 0.003))), 0.0052, 5);
    }
  }
  const seed = { mesh: place(new T.Mesh(seedForge.finish(), material(SOLID_VERTEX, SOLID_FRAGMENT))), state: 0, at: new V(), velocity: new V(), size: 0.7, age: 0 };

  // ---- Ice chips thrown off by boiling ----
  const chipForge = createForge();
  chipForge.paint(0.66, 0.86, 0.95, 0.35);
  chipForge.lathe(new V(0, 0, 0), new V(0, 1, 0), [[0.001, -1], [0.52, -0.25], [0.40, 0.30], [0.001, 1.1]], 5);
  const chipMesh = place(new T.InstancedMesh(chipForge.finish(), material(SOLID_VERTEX, SOLID_FRAGMENT), CHIPS));
  chipMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const chips = Array.from({ length: CHIPS }, () => ({
    at: new V(0, 0, 0), velocity: new V(0, 0, 0), size: 0, life: 0, span: 1,
    turn: new T.Quaternion().setFromAxisAngle(new V(between(-1, 1), between(-1, 1), 1).normalize(), between(0, TAU)),
  }));
  let nextChip = 0;
  const throwChip = (from, direction, speed, size) => {
    const chip = chips[nextChip];
    nextChip = (nextChip + 1) % CHIPS;
    chip.at.copy(from);
    chip.velocity.set(direction.x + between(-0.5, 0.5), direction.y + between(-0.5, 0.5), direction.z * 0.6 + between(-0.4, 0.4)).multiplyScalar(speed);
    chip.size = size;
    chip.span = chip.life = between(0.8, 2.0);
  };

  // ---- State. Everything below reuses these; update creates no objects. ----
  const forwardAxis = new V(1, 0, 0), unitScale = new V(1, 1, 1);
  const focus = new V(0, 0, 0), desired = new V(), landing = new V(), probe = new V();
  const push = new V(), local = new V(), scaled = new V();
  const before = new T.Vector4();
  const turnStep = new T.Quaternion(), turnGoal = new T.Quaternion();
  const matrix = new T.Matrix4();
  const planetToEye = eye.clone().sub(planet).normalize();
  const planetRight = new V().crossVectors(new V(0, 1, 0), planetToEye).normalize();
  const planetUp = new V().crossVectors(planetToEye, planetRight);
  const seedShore = planet.clone().addScaledVector(planetToEye, PLANET_RADIUS * 0.93).addScaledVector(planetRight, -PLANET_RADIUS * 0.30).addScaledVector(planetUp, PLANET_RADIUS * 0.24);
  const farReplies = [ribbonAt(40), ribbonAt(60), ribbonAt(50)].map(frame => frame.at);
  const charge = [0, 0, 0, 0], awake = [false, false, false, false], pylonExposure = [0, 0, 0, 0];
  const loops = shared.uLoops.value, loopLevel = [0.3, 0.3, 0.3, 0.3];
  // Ships leave and enter by a clear lane in front of their neighbours.
  const lanes = [inDock(0.62, 0.02, 0.05), inDock(0.42, 0.17, 0.24), inDock(0.40, -0.17, 0.24), inDock(0.16, 0.05, 0.42)];
  let time = 0, power = 0, trailPhase = 0, signalTurn = 0, pressedAt = -10, lastTouch = 0;
  let replyDue = 3.0, replyStarted = -100, replyPylon = -1, replyTurn = 0, nextQuietReply = 16;
  let finaleTime = -1, unionNear = 0, spotPower = 0;

  // How strongly the gathered light falls on something, judged on screen. The edge
  // is generous because the Wand should never demand precision. — Claude Opus 5.6
  const exposureOn = (point, reach, spread, frame) => {
    probe.copy(point).project(frame.camera);
    const wide = frame.half * frame.aspect;
    probe.x *= wide;
    probe.y *= frame.half;
    const gap = Math.max(0, Math.hypot(probe.x - frame.x * wide, probe.y - frame.y * frame.half) - reach);
    return gap > spread * 3 ? 0 : Math.exp(-(gap * gap) / (spread * spread));
  };

  const exposeComet = (comet, frame) => {
    comet.exposure = 0;
    if (comet.absent > 0) return;
    const dx = frame.aim.x - comet.at.x, dy = frame.aim.y - comet.at.y;
    const distance = Math.hypot(dx, dy);
    const gap = Math.max(0, distance - comet.reach);
    if (gap < 0.75) comet.exposure = Math.exp(-(gap * gap) / 0.055);
    const side = Math.min(1, distance / comet.reach);
    const scale = distance > 0.0001 ? side / distance : 0;
    // A dead-centre hit still leans to the star's side, so holding always moves it.
    comet.contact.set(dx * scale - 0.22, dy * scale + 0.03, Math.sqrt(Math.max(0.02, 1 - side * side))).normalize();
  };

  const returnComet = comet => {
    comet.radii.set(comet.rest);
    comet.reach = comet.full;
    comet.ice = 1;
    comet.fade = 1;
    comet.absent = comet.heat = 0;
    comet.at.set(4.6, between(-0.75, 0.95), comet.depth);
    comet.velocity.set(-0.32, 0, 0);
    comet.home = between(-0.7, 1.5);
    comet.lane = comet.at.y;
    sculpt(comet);
  };

  const meltComet = (comet, amount) => {
    const { radii, core, hot } = comet;
    const directions = ball.directions;
    let sum = 0;
    for (let i = 0, j = 0; i < radii.length; i++, j += 3) {
      const facing = directions[j] * hot.x + directions[j + 1] * hot.y + directions[j + 2] * hot.z;
      const r = Math.max(core, radii[i] - amount * (Math.exp((facing - 1) * 2.6) + 0.12));
      radii[i] = r;
      sum += r;
    }
    comet.reach = sum / radii.length;
    comet.ice = (comet.reach - core) / (comet.full - core);
    sculpt(comet);
  };

  // Boiling throws vapour out of the heated side, and the recoil goes the other way.
  // The star obeys the same rule: a comet that drifts too close boils on that side
  // and is pushed back, so the comets keep breathing in and out by themselves.
  // — Claude Opus 5.6
  const stepComet = (comet, dt, gathered, tap, gust) => {
    const { at, velocity, mesh, hot, hotWorld, away } = comet;
    if (comet.absent > 0) {
      comet.absent -= dt;
      comet.fade = Math.max(0, comet.fade - dt * 3.4);
      comet.heat = 0;
      if (comet.absent <= 0) returnComet(comet);
    }
    const present = comet.absent <= 0;
    const fromStar = Math.max(0.12, at.x + 2.05);
    const settled = comet.home + 2.05 + 0.3 * Math.sin(time * 0.11 + comet.uniforms.uGrain.value.x);
    const boil = Math.min(2.2, 0.05 * settled * settled / (fromStar * fromStar));
    comet.warm += (boil - comet.warm) * ease(dt, 0.65);

    if (present) {
      const incoming = comet.exposure * gathered;
      const starHeat = clamp((0.5 - fromStar) * 1.6, 0, 0.7);
      const heatGoal = Math.max(incoming, starHeat);
      if (heatGoal > 0.05) {
        if (incoming >= starHeat) local.copy(comet.contact); else local.set(-0.97, 0.08, 0.2);
        turnStep.copy(mesh.quaternion).invert();
        local.applyQuaternion(turnStep);
        hot.lerp(local, tap && comet.exposure > 0.3 ? 1 : ease(dt, 9)).normalize();
      }
      comet.heat += (heatGoal - comet.heat) * ease(dt, heatGoal > comet.heat ? 5.5 : 1.6);
      if (tap) comet.heat = Math.min(1, comet.heat + comet.exposure * 0.6);
    }
    turnStep.setFromAxisAngle(comet.axis, comet.spin * dt);
    mesh.quaternion.premultiply(turnStep).normalize();
    hotWorld.copy(hot).applyQuaternion(mesh.quaternion);

    if (present) {
      const recoil = 1.4 * comet.heat * Math.sqrt(0.25 / comet.size) * dt;
      velocity.x -= hotWorld.x * recoil;
      velocity.y -= hotWorld.y * recoil;
      velocity.x += (comet.warm - 0.05 + gust * 0.35 - (at.x > 2.2 ? 0.26 : 0)) * dt;
      velocity.y += (comet.lane + 0.09 * Math.sin(time * 0.17 + comet.uniforms.uGrain.value.y) - at.y) * 0.12 * dt;
      if (Math.abs(at.y) > 1.35) velocity.y -= Math.sign(at.y) * (Math.abs(at.y) - 1.35) * 1.1 * dt;
      const speed = Math.hypot(velocity.x, velocity.y);
      velocity.multiplyScalar(Math.exp(-(0.2 + 1.4 * speed) * dt));
      at.addScaledVector(velocity, dt);
      at.z += (comet.depth - at.z) * ease(dt, 1);
      comet.lane = clamp(comet.lane + (at.y - comet.lane) * ease(dt, 0.3), -1.2, 1.2);
      comet.home += (clamp(at.x, -1.0, 1.8) - comet.home) * ease(dt, 0.06);
      if (at.x > 4.7 && velocity.x > 0) { comet.absent = between(4, 7); comet.heat = 0; }
    }

    if (present && comet.heat > 0.1) {
      meltComet(comet, comet.heat * dt * 0.11 * (0.6 + comet.size * 1.3));
      comet.chips += dt * comet.heat * 30;
      for (let i = 0; i < 2 && comet.chips >= 1; i++) {
        comet.chips -= 1;
        push.copy(at).addScaledVector(hotWorld, comet.reach);
        throwChip(push, hotWorld, between(0.45, 1.05), between(0.006, 0.017));
      }
      if (comet.ice < 0.34) {
        for (let i = 0; i < 26; i++) {
          push.set(between(-1, 1), between(-1, 1), between(-1, 1)).normalize();
          scaled.copy(at).addScaledVector(push, comet.reach * 0.7);
          throwChip(scaled, push, between(0.25, 0.8), between(0.010, 0.030));
        }
        comet.absent = between(9, 14);
        if (comet.holdsSeed) {
          comet.holdsSeed = false;
          comet.uniforms.uEmber.value = 0;
          seed.state = 1;
          seed.at.copy(at);
          seed.velocity.copy(velocity).multiplyScalar(0.35);
        }
      }
    }

    const r = Math.max(0.0001, comet.reach * comet.fade);
    mesh.position.copy(at);
    mesh.scale.setScalar(Math.max(0.0001, comet.fade));
    comet.uniforms.uHot.value.set(hot.x, hot.y, hot.z, comet.heat);
    away.subVectors(at, star);
    away.z *= 0.3;
    away.normalize();
    const vigour = clamp(comet.warm * 9, 0.3, 1.25) + comet.heat * 0.9 + gust * 0.5;
    const tail = comet.tail, jet = comet.jet;
    tail.uOrigin.value.copy(at).addScaledVector(away, -r * 1.3);
    tail.uAxis.value.copy(away);
    tail.uBend.value.copy(velocity).multiplyScalar(-0.6);
    tail.uShape.value.set(r * 1.45, r * (2.3 + comet.heat * 0.8), (0.85 + 1.05 * vigour) * (0.5 + comet.size * 2.3), 1);
    tail.uVapour.value.x = Math.min(0.85, 0.30 + 0.30 * vigour) * comet.fade;
    jet.uOrigin.value.copy(at).addScaledVector(hotWorld, r * 0.78);
    jet.uAxis.value.copy(hotWorld);
    jet.uBend.value.copy(away).multiplyScalar(0.25 + 0.45 * comet.heat);
    jet.uShape.value.set(r * 0.28, r * 1.2, 0.28 + 0.80 * comet.heat, 0);
    jet.uVapour.value.x = clamp((comet.heat - 0.03) * 1.25, 0, 1) * comet.fade;
  };

  // Light fills a sail until the ship slips its mooring; after that the star's own
  // light is enough. A boiling comet's tail fills sails as well, so steering a comet
  // past the harbour can launch ships nobody touched. — Claude Opus 5.6
  const stepShip = (ship, i, dt, gathered, tap, gust) => {
    const { at, velocity } = ship;
    const far = (8 - at.z) / 8;
    const incoming = ship.exposure * gathered;
    ship.lit += (incoming - ship.lit) * ease(dt, 6);
    let breeze = 0;
    for (const comet of comets) {
      if (comet.heat < 0.22 || comet.absent > 0) continue;
      const dx = at.x / far - comet.at.x, dy = at.y / far - comet.at.y;
      const along = dx * comet.away.x + dy * comet.away.y;
      const aside = Math.abs(dx * comet.away.y - dy * comet.away.x);
      if (along > 0.05 && along < 2.2 && aside < 0.42) breeze = Math.max(breeze, comet.heat * (1 - along / 2.4));
    }
    let settle = false;
    if (ship.state === 0) {
      const called = time > ship.called ? 0.5 : 0;
      const filling = incoming * 0.80 + breeze * 0.40 + gust * 0.12 + called;
      ship.open = clamp(ship.open + (filling - (filling < 0.09 ? 0.11 : 0)) * dt + (tap ? ship.exposure * 0.36 : 0), 0, 1);
      at.copy(ship.slot);
      at.y += Math.sin(time * 0.5 + ship.phase * TAU) * 0.007;
      velocity.multiplyScalar(Math.exp(-3 * dt));
      settle = true;
      if (ship.open > 0.74) { ship.state = 1; ship.next = -1; ship.called = Infinity; }
    } else if (ship.state === 1) {
      ship.open += (1 - ship.open) * ease(dt, 1.3);
      const goal = ship.next < 0 ? lanes[i] : route[ship.next];
      push.subVectors(goal, at);
      const d = Math.max(0.0001, push.length());
      const pace = (0.34 + 0.95 * incoming + 0.25 * breeze + 0.2 * gust) * far;
      velocity.lerp(push.multiplyScalar(pace / d), ease(dt, ship.next < 1 ? 1.5 : 0.85));
      at.addScaledVector(velocity, dt);
      // A ship driven hard by light turns wide, so it counts a mark as passed sooner.
      const rush = velocity.length();
      if (d < (ship.next < 1 ? Math.max(0.16, rush * 0.5) : Math.max(0.62 * far, rush * 0.9))) {
        ship.next++;
        if (ship.next === route.length) {
          if (ship.wanders) ship.next = 1; else { ship.state = 2; ship.next = 0; }
        }
      }
    } else {
      const goal = ship.next === 0 ? mouth : ship.next === 1 ? lanes[i] : ship.slot;
      ship.open += ((ship.next === 0 ? 0.5 : 0) - ship.open) * ease(dt, 0.9);
      push.subVectors(goal, at);
      const d = Math.max(0.0001, push.length());
      const pace = ship.next === 2 ? Math.min(0.20, d * 0.9 + 0.012) : 0.27 * far;
      velocity.lerp(push.multiplyScalar(pace / d), ease(dt, 2.4));
      at.addScaledVector(velocity, dt);
      settle = ship.next === 2;
      if (ship.next < 2 ? d < 0.14 : d < 0.016) {
        ship.next++;
        if (ship.next > 2) { ship.state = 0; ship.open = 0; }
      }
    }
    if (settle) ship.heading.copy(ship.rest);
    else if (velocity.lengthSq() > 0.0004) ship.heading.copy(velocity).normalize();
    turnGoal.setFromUnitVectors(forwardAxis, ship.heading);
    ship.turn.slerp(turnGoal, ease(dt, 2.6));
    ship.peek += (ship.exposure * 0.13 - ship.peek) * ease(dt, 4);
    matrix.compose(at, ship.turn, unitScale);
    hulls.setMatrixAt(i, matrix);
    sails.setMatrixAt(i, matrix);
    sailState.setXYZW(i, clamp(Math.max(ship.open, ship.peek), 0, 1), ship.lit, ship.phase, 0);
  };

  const stepPylons = (dt, gathered, tap) => {
    const beacon = shared.uBeacon.value;
    const replyAge = time - replyStarted;
    const beatA = (replyAge - 0.22) * 6.5, beatB = (replyAge - 0.86) * 6.5;
    const beats = Math.exp(-beatA * beatA) + Math.exp(-beatB * beatB);
    let stirring = 0;
    for (let i = 0; i < 4; i++) {
      const bank = shared.uBank.value;
      if (!awake[i]) {
        charge[i] += pylonExposure[i] * gathered * 0.62 * dt + (tap ? pylonExposure[i] * 0.22 : 0);
        // A woken neighbour passes its beam along and half charges the next one.
        const fed = (i > 0 && bank[i] > 0.9) || (i < 3 && bank[i + 2] > 0.9);
        if (fed && charge[i] < 0.55) charge[i] += 0.07 * dt;
        if (charge[i] >= 1) { charge[i] = 1; awake[i] = true; }
      }
      bank[i + 1] = clamp(bank[i + 1] + (awake[i] ? dt / 2.6 : 0), 0, 1);
      if (i < 3) shared.uRelay.value[i] = clamp(shared.uRelay.value[i] + (bank[i + 1] > 0.7 ? dt / 0.9 : 0), 0, 1);
      stirring += bank[i + 1] / 4;
      const rest = awake[i] ? 0.10 : 0.12 + 0.24 * (0.5 + 0.5 * Math.sin(time * 1.1 + i * 1.4)) + charge[i] * 0.5 + pylonExposure[i] * 0.35;
      beacon.setComponent(i, rest + (i === replyPylon ? beats * 1.5 : 0));
      shared.uCharge.value.setComponent(i, charge[i]);
    }
    shared.uStirring.value = stirring;
  };

  // The relay finishes, every mirror leaves the hand and turns to the dark planet.
  // It must stay earned but reachable: charge never drains, and each woken relay
  // half fills its neighbours. The far mirrors keep the planet lit for good.
  // — Claude Opus 5.6
  const stepFinale = dt => {
    const bank = shared.uBank.value;
    if (finaleTime < 0) {
      if (Math.min(bank[1], bank[2], bank[3], bank[4]) < 0.92) return;
      finaleTime = 0;
      unionNear = 1;
      for (let i = 0; i < ships.length; i++) {
        if (ships[i].state !== 1) ships[i].called = time + 6 + i * 2.1;
        // Two of the ships now trade with the new world and never lie idle again.
        if (i < 2) ships[i].wanders = true;
      }
    }
    finaleTime += dt;
    const visitorWantsLight = finaleTime > 7 && power > 0.3;
    const goal = finaleTime < 19 && !visitorWantsLight ? 1 : 0;
    unionNear += (goal - unionNear) * ease(dt, 1.5);
    shared.uUnion.value.set(Math.min(200, finaleTime * 15), unionNear, 1);
    const morning = clamp((finaleTime - 2.6) / 13, 0, 1);
    shared.uDawn.value = morning * (1.35 - 0.35 * morning);
    shared.uRelay.value[3] = clamp((finaleTime - 0.8) / 1.5, 0, 1);
  };

  const stepSeed = (dt, gathered, frame) => {
    const { mesh, at, velocity } = seed;
    if (seed.state === 0) {
      at.copy(comets[0].at);
    } else {
      seed.age += dt;
      if (seed.state === 1 && seed.age > 7 && shared.uDawn.value > 0.999) { seed.state = 2; seed.age = 0; }
      if (seed.state === 1) {
        push.set(0.17 + 0.10 * Math.sin(time * 0.13), 1.20 + 0.07 * Math.sin(time * 0.19), 0.3).sub(at);
        velocity.addScaledVector(push, 0.28 * dt);
        const dx = at.x - frame.aim.x, dy = at.y - frame.aim.y, d = Math.hypot(dx, dy);
        if (d < 0.6 && d > 0.001) {
          const shove = gathered * 1.1 * (1 - d / 0.6) * dt / d;
          velocity.x += dx * shove;
          velocity.y += dy * shove;
        }
        velocity.multiplyScalar(Math.exp(-0.75 * dt));
        at.addScaledVector(velocity, dt);
        seed.size += (1 - seed.size) * ease(dt, 1.5);
      } else {
        // With both the seed and the morning set free, it goes where it was meant to.
        at.lerp(seedShore, ease(dt, 0.30 * clamp(seed.age / 5, 0, 1)));
        seed.size += (2.6 - seed.size) * ease(dt, 0.25);
      }
    }
    mesh.position.copy(at);
    mesh.scale.setScalar(seed.state === 0 ? 0.7 * Math.max(0.0001, comets[0].fade) : seed.size);
    mesh.rotation.set(0.35 + Math.sin(time * 0.31) * 0.3, time * 0.4, 0.5 + Math.sin(time * 0.23) * 0.35);
  };

  const stepChips = dt => {
    for (let i = 0; i < CHIPS; i++) {
      const chip = chips[i];
      if (chip.life > 0) {
        chip.life -= dt;
        chip.velocity.x += 0.55 * dt;
        chip.velocity.multiplyScalar(Math.exp(-0.7 * dt));
        chip.at.addScaledVector(chip.velocity, dt);
        turnStep.setFromAxisAngle(forwardAxis, dt * (1.2 + (i % 7) * 0.4));
        chip.turn.multiply(turnStep).normalize();
      }
      scaled.setScalar(chip.life > 0 ? chip.size * Math.sqrt(chip.life / chip.span) : 0);
      matrix.compose(chip.at, chip.turn, scaled);
      chipMesh.setMatrixAt(i, matrix);
    }
    chipMesh.instanceMatrix.needsUpdate = true;
  };

  // Holding the star itself raises its loops, and the gust they let go leans on
  // every tail and sail in the harbour. — Claude Opus 5.6
  const stepLoops = (dt, frame) => {
    const near = clamp((-1.35 - frame.aim.x) / 0.7, 0, 1);
    let gust = 0;
    for (let i = 0; i < 4; i++) {
      const dy = frame.aim.y - loopHeights[i];
      const called = near * Math.exp(-dy * dy * 1.6) * (0.35 + 0.75 * power);
      const goal = 0.34 + 0.24 * Math.sin(time * (0.11 + i * 0.017) + i * 2.1) + called;
      loopLevel[i] += (goal - loopLevel[i]) * ease(dt, goal > loopLevel[i] ? 2.2 : 0.6);
      loops.setComponent(i, clamp(loopLevel[i], 0.04, 1.4));
      gust = Math.max(gust, called * power);
    }
    return gust;
  };

  // The ring starts at the ribbon's depth along the same line of sight. Started at
  // the hand it took half a second to reach a mirror, and a tap has to answer at once.
  // — Claude Opus 5.6
  const flashSignal = point => {
    push.copy(point).sub(eye).multiplyScalar(1.6).add(eye);
    signals[signalTurn].set(push.x, push.y, push.z, time);
    signalTurn = (signalTurn + 1) % signals.length;
  };

  // A harbour pilot waits at the gate, independent of the five ships'
  // minute-long trade routes. Dragging from the dock takes the helm. A tap
  // or stationary hold still fills the ordinary sails. — GPT-6.3 Astra
  const createPilot = () => {
    const berth = inDock(0.61, 0, 0.17), at = berth.clone(), turn = new T.Quaternion();
    const start = new V(), previous = new V(), pointer = new V(), heading = new V();
    const ports = [dockAt, ...pylons.map(p => p.lens), planet];
    const finish = ports.length - 1, dockRadius = 0.62, gateRadius = 0.37;
    const finishRadius = PLANET_RADIUS * 8 / (8 - planet.z) + 0.08;
    const centres = ports.map(() => new V());
    const rings = new T.RingGeometry(0.86, 1, 54);
    const lamps = new T.InstancedBufferAttribute(new Float32Array(ports.length * 2), 2).setUsage(T.DynamicDrawUsage);
    rings.setAttribute('aLamp', lamps);
    const buoys = place(new T.InstancedMesh(rings, material(BUOY_VERTEX, BUOY_FRAGMENT,
      { ...light, depthTest: false }), ports.length), 7);
    buoys.instanceMatrix.setUsage(T.DynamicDrawUsage);

    const curtains = new T.BufferGeometry(), points = [], faces = [], polar = new T.Vector4(0, 0, 0, 0);
    const segments = 144;
    for (let i = 0; i < pylons.length; i++) {
      for (let j = 0; j <= segments; j++) {
        const k = points.length / 3, a = j / segments * TAU;
        points.push(a, 0, i, a, 1, i);
        if (j < segments) faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    curtains.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    curtains.setIndex(faces);
    const aurora = place(new T.Mesh(curtains, material(AURORA_VERTEX, AURORA_FRAGMENT,
      { ...light, side: T.DoubleSide, forceSinglePass: true }, { uPolar: { value: polar } })), 2);
    aurora.position.copy(planet);
    aurora.rotation.z = -0.32;
    aurora.visible = false;
    const litAt = pylons.map(() => -100);
    let held = false, sailing = false, cargo = 0, visits = 0, voyages = 0, lastCargo = 0, spread = 0;
    scene.userData.harbour = () => ({
      sailing, cargo, visits, voyages, lastCargo, awake: awake.slice(), dawn: shared.uDawn.value,
      aurora: polar.toArray(), sail: at.toArray(),
    });

    // Crossing a light between two frames counts. Check on the same camera
    // plane as the guide rings, even at the edges of a wide header. — GPT-6.3 Astra
    const across = point => {
      const x = pointer.x - previous.x, y = pointer.y - previous.y;
      const dx = point.x - previous.x, dy = point.y - previous.y;
      const k = clamp((dx * x + dy * y) / Math.max(0.000001, x * x + y * y), 0, 1);
      return Math.hypot(dx - k * x, dy - k * y);
    };

    return (frame, dt) => {
      const wide = frame.half * frame.aspect;
      for (let i = 0; i < ports.length; i++) {
        const p = centres[i].copy(ports[i]).project(frame.camera);
        p.set(p.x * wide, p.y * frame.half, 0);
      }
      pointer.set(frame.x * wide, frame.y * frame.half, 0);
      const nearDock = pointer.distanceTo(centres[0]) < dockRadius;
      const nearPlanet = pointer.distanceTo(centres[finish]) < finishRadius;
      if (frame.pressed) {
        // A whole sweep can arrive before the first paint. The beam keeps
        // the pickup point separately from its current position.
        const cast = frame.cast;
        if (cast && cast.moves !== 0 && Number.isFinite(cast.startX) && Number.isFinite(cast.startY)) {
          start.set((cast.startX * 2 - 1) * wide, (cast.startY * 2 - 1) * frame.half, 0);
        } else start.copy(pointer);
        held = start.distanceTo(centres[0]) < dockRadius;
        sailing = false;
        visits = cargo = 0;
        previous.copy(start);
      }
      if (held && (frame.down || (frame.released && frame.cast !== null))) {
        if (start.distanceTo(pointer) > 0.24) sailing = true;
        if (sailing) {
          for (let i = 0; i < pylons.length; i++) {
            if ((visits & (1 << i)) || across(centres[i + 1]) > gateRadius) continue;
            visits |= 1 << i;
            cargo++;
            charge[i] = 1;
            flashSignal(centres[i + 1]);
          }
          if (frame.released && nearPlanet && cargo) {
            voyages++;
            lastCargo = cargo;
            for (let i = 0; i < pylons.length; i++) if (visits & (1 << i)) litAt[i] = time;
            flashSignal(frame.aim);
          }
        }
        previous.copy(pointer);
      }
      if (frame.cast === null) sailing = false;
      heading.subVectors(sailing ? frame.aim : berth, at);
      if (heading.lengthSq() > 0.00001) {
        heading.normalize();
        heading.z -= 0.65;
        turnGoal.setFromUnitVectors(forwardAxis, heading.normalize());
      } else turnGoal.copy(turn);
      turn.slerp(turnGoal, ease(dt, 10));
      if (sailing) at.copy(frame.aim);
      else at.lerp(berth, ease(dt, 4));
      spread += ((sailing ? 1 : nearDock ? 0.44 : 0.17) - spread) * ease(dt, 7);
      if (!frame.down) {
        held = sailing = false;
        cargo = visits = 0;
      }
      matrix.compose(at, turn, scaled.setScalar(0.79));
      hulls.setMatrixAt(SHIPS, matrix);
      sails.setMatrixAt(SHIPS, matrix);
      sailState.setXYZW(SHIPS, spread, 0.65, 0.7, cargo + 0.1);

      let next = finish;
      for (let i = 0; i < pylons.length; i++) {
        const age = Math.max(0, time - litAt[i]);
        const energy = Math.min(polar.getComponent(i) + dt * 1.6, clamp((18 - age) / 6, 0, 1));
        polar.setComponent(i, energy);
        if (next === finish && !(visits & (1 << i))) next = i + 1;
      }
      aurora.visible = polar.lengthSq() > 0;
      for (let i = 0; i < ports.length; i++) {
        const p = centres[i], goal = centres[i === next ? (i + 1) % ports.length : next];
        const filled = i > 0 && i < finish && (visits & (1 << (i - 1)));
        const radius = i === 0 ? dockRadius : i === finish ? finishRadius : gateRadius;
        let brightness = i === 0 ? (sailing ? 0 : nearDock ? 0.9 : 0.32) : 0;
        if (i === finish) brightness = cargo ? (nearPlanet ? 1 : 0.72) : 0;
        else if (i && (nearDock || held)) brightness = filled ? 0.30 : 0.76;
        lamps.setXY(i, brightness, filled || i === finish ? 1 : 0);
        matrix.makeRotationZ(Math.atan2(goal.y - p.y, goal.x - p.x));
        matrix.scale(scaled.setScalar(radius * (8 - ports[i].z) / 8));
        buoys.setMatrixAt(i, matrix.setPosition(ports[i]));
      }
      lamps.needsUpdate = buoys.instanceMatrix.needsUpdate = true;
      return sailing ? at : null;
    };
  };
  const pilot = zonePlay ? createPilot() : null;

  // The reply comes from the next sleeping relay, so it doubles as directions: a
  // visitor who only taps is shown where light is wanted. — Claude Opus 5.6
  const sendReply = () => {
    replyStarted = time;
    replyPylon = awake.indexOf(false);
    const at = replyPylon >= 0 ? pylons[replyPylon].head : farReplies[replyTurn++ % farReplies.length];
    shared.uAnswer.value.set(at.x, at.y, at.z, time);
    shared.uAnswerReach.value = replyPylon >= 0 ? 2.9 : 5.5;
  };

  const recordFocus = dt => {
    before.copy(trail[0]);
    trail[0].set(focus.x, focus.y, focus.z, power);
    trailPhase += dt;
    if (trailPhase >= TRAIL_STEP) {
      trailPhase -= TRAIL_STEP;
      for (let i = TRAIL - 1; i > 1; i--) trail[i].copy(trail[i - 1]);
      // The stored sample falls between two frames; interpolating avoids a shimmer.
      trail[1].lerpVectors(before, trail[0], clamp(1 - trailPhase / Math.max(dt, 0.0001), 0, 1));
    }
    shared.uTrailPhase.value = trailPhase;
  };

  // Every instance gets a valid transform before the first draw.
  stepChips(0);
  for (let i = 0; i < SHIPS; i++) stepShip(ships[i], i, 0, 0, false, 0);

  return {
    update(frame) {
      const dt = clamp(frame.dt || 0, 0, 0.05);
      time = frame.time;
      shared.uTime.value = time;

      const tap = Boolean(frame.pressed);
      power += ((frame.down ? 1 : 0) - power) * ease(dt, frame.down ? 7 : 4.5);
      if (tap) {
        power = Math.max(power, 0.6);
        pressedAt = time;
        flashSignal(frame.aim);
      }
      if (tap || frame.down) lastTouch = time;
      if (frame.released && time - pressedAt < 0.4 && time - replyStarted > 1.4) replyDue = time + 0.5;
      if (time > nextQuietReply && time - lastTouch > 13) {
        replyDue = time;
        nextQuietReply = time + 12;
      }
      if (time >= replyDue) { replyDue = Infinity; sendReply(); }

      // Even the unfocused mirrors carry a little warmth, so hovering stirs things.
      const gathered = 0.06 + 0.94 * power;
      let best = 0;
      for (const comet of comets) {
        exposeComet(comet, frame);
        if (comet.exposure > best) {
          best = comet.exposure;
          landing.copy(comet.at).addScaledVector(comet.contact, comet.reach);
        }
      }
      // A comet in the way takes most of the light from whatever is behind it.
      const shade = best > 0.5 ? 0.12 : 1;
      for (const ship of ships) {
        ship.exposure = ship.at.z < -11 ? 0 : exposureOn(ship.at, 1.1 / (8 - ship.at.z), 0.15, frame) * shade;
        if (ship.exposure > best) { best = ship.exposure; landing.copy(ship.at); }
      }
      for (let i = 0; i < 4; i++) {
        pylonExposure[i] = awake[i] ? 0 : exposureOn(pylons[i].lens, 0.15, 0.22, frame) * shade;
        if (pylonExposure[i] > best) { best = pylonExposure[i]; landing.copy(pylons[i].lens); }
      }
      const pilotAt = pilot?.(frame, dt);
      if (pilotAt) landing.copy(pilotAt);
      const attached = !!pilotAt || (best > 0.35 && (frame.down || power > 0.35));
      desired.copy(attached ? landing : frame.aim);

      const gust = stepLoops(dt, frame);
      for (const comet of comets) stepComet(comet, dt, gathered, tap, gust);
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        const a = comets[i], b = comets[j];
        if (a.absent > 0 || b.absent > 0) continue;
        const dx = b.at.x - a.at.x, dy = b.at.y - a.at.y, d = Math.max(0.001, Math.hypot(dx, dy));
        const overlap = a.reach + b.reach + 0.10 - d;
        if (overlap <= 0) continue;
        const shove = Math.min(0.4, overlap * 5) * dt / d, share = a.size / (a.size + b.size);
        a.velocity.x -= dx * shove * (1 - share); a.velocity.y -= dy * shove * (1 - share);
        b.velocity.x += dx * shove * share; b.velocity.y += dy * shove * share;
      }
      for (let i = 0; i < SHIPS; i++) stepShip(ships[i], i, dt, gathered, tap, gust);
      hulls.instanceMatrix.needsUpdate = sails.instanceMatrix.needsUpdate = sailState.needsUpdate = true;
      stepPylons(dt, gathered, tap);
      stepFinale(dt);
      stepSeed(dt, gathered, frame);
      stepChips(dt);

      focus.lerp(desired, ease(dt, 12));
      recordFocus(dt);
      shared.uFocus.value.set(focus.x, focus.y, focus.z, power);
      shared.uTouch.value.set(frame.aim.x * 1.65, frame.aim.y * 1.65, 0, 0.25 + 0.75 * power);

      // Light sent on past everything else lands on the planet's face.
      exposureOn(planet, 0, 1, frame);
      const wide = frame.half * frame.aspect;
      const discRadius = PLANET_RADIUS * 8 / (8 - planet.z);
      const dx = (frame.x * wide - probe.x) / discRadius, dy = (frame.y * frame.half - probe.y) / discRadius;
      const inside = 1 - dx * dx - dy * dy;
      spotPower += ((inside > 0 && !attached ? gathered : 0) - spotPower) * ease(dt, 3.5);
      const spot = shared.uSpot.value;
      if (inside > 0) {
        push.copy(planetToEye).multiplyScalar(Math.sqrt(inside)).addScaledVector(planetRight, dx).addScaledVector(planetUp, dy).normalize();
        const k = ease(dt, 6);
        push.set(spot.x + (push.x - spot.x) * k, spot.y + (push.y - spot.y) * k, spot.z + (push.z - spot.z) * k).normalize();
        spot.set(push.x, push.y, push.z, spotPower);
      } else spot.w = spotPower;

      return attached ? landing : undefined;
    },
  };
}
