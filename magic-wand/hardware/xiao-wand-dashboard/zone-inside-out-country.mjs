import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Inside-Out Country: a farmed valley rolled into a tube, lit by a thread of sun down its middle.
// Everything on the land is authored on one flat strip measured as (angle, along, height). wrapPoint
// and its shader twin ioWrap are the only places that roll the strip up, so a church on the ceiling
// is upside down for the same reason a field is, and nothing can drift off the ground. — Claude Opus 5.6

const TAU = Math.PI * 2;
const RADIUS = 4.4;
const LENGTH = 38;
const BEND = 2.2;
const BENT = 1.5;
const LAND_END = LENGTH + BEND * BENT;
const WINDOW_RADIUS = RADIUS - BEND * (1 - Math.cos(BENT));
const WINDOW_DEPTH = LENGTH + BEND * Math.sin(BENT);

const CELLS_AROUND = 26;
const CELLS_ALONG = 34;
const CELL_WIDTH = TAU * RADIUS / CELLS_AROUND;
const CELL_LENGTH = LENGTH / CELLS_ALONG;
const CELL_JITTER = 0.8;
const ROW_PITCH = 0.13;
const MOWN_STRIP = 0.012;

const NIGHT_SLICES = 16;
const NIGHT_SOFT = 0.24;
const NIGHT_REST = 1.3;
const NIGHT_PAD = 0.55;

const CLOUDS = 11;
const TOUCHES = 4;
const FLEET = 7;
const LANTERNS = 40;
const BIRDS_PER_FLOCK = 26;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const smooth = (low, high, value) => {
  const amount = clamp((value - low) / (high - low), 0, 1);
  return amount * amount * (3 - 2 * amount);
};
const turn = (angle) => angle - TAU * Math.floor(angle / TAU + 0.5);
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const num = (value) => value.toFixed(6);
const tone = (hex) => {
  const colour = new T.Color(hex);
  return [colour.r, colour.g, colour.b];
};

// Water is described once, as numbers, and turned into both JavaScript and GLSL. The houses, the
// carved banks and the painted shoreline therefore always agree about where the river is. — Claude Opus 5.6
const RIVERS = [
  { middle: 0.12, sway: [0.30, 0.21, 0.6], curl: [0.11, 0.47, 2.0], width: 0.29 },
  { middle: 2.45, sway: [0.35, 0.19, 3.29], curl: [0.06, 0.50, 0.4], width: 0.24 },
  { middle: -1.90, sway: [0.35, 0.16, 1.35], curl: [0.05, 0.55, 1.1], width: 0.22 },
];
const LAKES = [
  { angle: -1.20, along: 16.5, wide: 0.92, long: 1.65, twist: 0.4 },
  { angle: 1.05, along: 20.5, wide: 0.85, long: 1.50, twist: 1.7 },
  { angle: 2.85, along: 24.0, wide: 1.05, long: 1.60, twist: 2.9 },
  { angle: -2.42, along: 21.0, wide: 0.95, long: 1.45, twist: 4.2 },
];

const riverAngle = (river, along) => river.middle
  + river.sway[0] * Math.sin(river.sway[1] * along + river.sway[2])
  + river.curl[0] * Math.sin(river.curl[1] * along + river.curl[2]);
const riverLean = (river, along) => RADIUS * (
  river.sway[0] * river.sway[1] * Math.cos(river.sway[1] * along + river.sway[2])
  + river.curl[0] * river.curl[1] * Math.cos(river.curl[1] * along + river.curl[2]));
const riverReach = (river, along) => river.width * (1 - 0.55 * clamp(along / LENGTH, 0, 1))
  - 0.45 * smooth(LENGTH - 3.2, LENGTH - 0.4, along);

function waterAt(angle, along) {
  let nearest = 9;
  for (const river of RIVERS) {
    const lean = riverLean(river, along);
    const off = turn(angle - riverAngle(river, along)) * RADIUS / Math.sqrt(1 + lean * lean);
    nearest = Math.min(nearest, Math.abs(off) - riverReach(river, along));
  }
  for (const lake of LAKES) {
    let x = turn(angle - lake.angle) * RADIUS;
    let y = along - lake.along;
    x += 0.16 * Math.sin(y * 2.3 + lake.twist);
    y += 0.20 * Math.sin(x * 2.1 + lake.twist * 1.7);
    const span = Math.hypot(x / lake.wide, y / lake.long);
    nearest = Math.min(nearest, (span - 1) * Math.min(lake.wide, lake.long));
  }
  return nearest;
}

function wrapPoint(angle, along, height, target) {
  const bend = clamp((along - LENGTH) / BEND, 0, BENT);
  const beyond = Math.max(0, along - LAND_END);
  const sine = Math.sin(bend);
  const cosine = Math.cos(bend);
  const radius = RADIUS - BEND * (1 - cosine) - beyond * sine - height * cosine;
  const depth = Math.min(along, LENGTH) + BEND * sine + beyond * cosine - height * sine;
  return target.set(Math.sin(angle) * radius, -Math.cos(angle) * radius, -depth);
}

const SPACE_GLSL = `
#define IO_TAU 6.283185307
#define IO_R ${num(RADIUS)}
#define IO_LEN ${num(LENGTH)}
#define IO_BEND ${num(BEND)}
#define IO_BENT ${num(BENT)}
#define IO_END ${num(LAND_END)}
#define IO_WINDOW ${num(WINDOW_RADIUS)}
#define IO_WINDOW_DEPTH ${num(WINDOW_DEPTH)}
#define IO_SOFT ${num(NIGHT_SOFT)}
#define IO_SLICES ${NIGHT_SLICES}
#define IO_CLOUDS ${CLOUDS}
#define IO_TOUCHES ${TOUCHES}
uniform float uTime;
uniform float uSpin;
uniform float uSlosh;
uniform float uDay;
uniform float uSun;
uniform float uOpen;
uniform vec2 uNight[IO_SLICES];
uniform vec3 uEye;
uniform sampler2D uSeason;
uniform sampler2D uNoise;
uniform vec4 uCloud[IO_CLOUDS];
uniform vec2 uCloudShadow[IO_CLOUDS];
uniform vec4 uTouch[IO_TOUCHES];

float ioTurn(float angle) { return angle - IO_TAU * floor(angle / IO_TAU + 0.5); }

vec3 ioWrap(vec3 q) {
  float bend = clamp((q.y - IO_LEN) / IO_BEND, 0.0, IO_BENT);
  float beyond = max(0.0, q.y - IO_END);
  float sb = sin(bend);
  float cb = cos(bend);
  float radius = IO_R - IO_BEND * (1.0 - cb) - beyond * sb - q.z * cb;
  float depth = min(q.y, IO_LEN) + IO_BEND * sb + beyond * cb - q.z * sb;
  return vec3(sin(q.x) * radius, -cos(q.x) * radius, -depth);
}

void ioBasis(vec3 q, out vec3 around, out vec3 up) {
  float bend = clamp((q.y - IO_LEN) / IO_BEND, 0.0, IO_BENT);
  float sa = sin(q.x);
  float ca = cos(q.x);
  around = vec3(ca, sa, 0.0);
  up = vec3(-sa * cos(bend), ca * cos(bend), sin(bend));
}

vec2 ioBand(float along) {
  float x = clamp(along / IO_END, 0.0, 1.0) * float(IO_SLICES - 1);
  int slice = min(int(x), IO_SLICES - 2);
  return mix(uNight[slice], uNight[slice + 1], x - float(slice));
}

// x is darkness, y points around the land towards the remaining day
vec2 ioNight(float angle, float along) {
  vec2 band = ioBand(along);
  float off = ioTurn(angle - band.x);
  return vec2(1.0 - smoothstep(band.y - IO_SOFT, band.y + IO_SOFT, abs(off)), sin(off));
}

float ioShade(float viewAngle, float along) {
  float light = 1.0;
  for (int i = 0; i < IO_CLOUDS; i++) {
    vec2 away = vec2(ioTurn(viewAngle - uCloud[i].x) * IO_R, (along - uCloud[i].y) * 0.9) / uCloudShadow[i].x;
    light *= 1.0 - uCloudShadow[i].y * exp(-dot(away, away) * 1.6);
  }
  return 1.0 - light;
}

// xy is the push of a passing gust over the land, z its strength
vec3 ioGust(float angle, float along) {
  vec3 gust = vec3(0.0);
  for (int i = 0; i < IO_TOUCHES; i++) {
    vec2 away = vec2(ioTurn(angle - uTouch[i].x) * IO_R, along - uTouch[i].y);
    float span = length(away);
    float crest = (span - uTouch[i].z * 3.2) * 3.4;
    float force = uTouch[i].w * exp(-crest * crest);
    gust += vec3(away / max(span, 0.05) * force, force);
  }
  return gust;
}
`;

// The sun is a line overhead, so noon is everywhere at once. Near the edge of the night only one side of
// that line is still uncovered, which tilts and reddens the light and gives every hill a sunset. — Claude Opus 5.6
const LIGHT_GLSL = `
vec3 ioLit(vec3 albedo, vec3 n, vec3 up, vec3 around, vec2 night, float shade) {
  float dusk = night.x;
  float edge = 4.0 * dusk * (1.0 - dusk);
  vec3 toSun = normalize(up + around * night.y * edge * 1.9);
  float facing = clamp(dot(n, toSun) * 0.82 + 0.18, 0.0, 1.0);
  vec3 sunlight = mix(vec3(1.06, 0.96, 0.78), vec3(1.34, 0.50, 0.25), smoothstep(0.03, 0.62, dusk));
  vec3 day = sunlight * facing * (1.0 - dusk) * (1.0 - 0.52 * shade) * uSun;
  vec3 bounce = vec3(0.17, 0.205, 0.245) * (0.65 + 0.35 * dot(n, up)) * (1.0 - 0.8 * dusk) * (0.25 + 0.75 * uSun);
  float grey = dot(albedo, vec3(0.30, 0.55, 0.15));
  vec3 cold = mix(albedo, vec3(grey), 0.62);
  vec3 moon = cold * vec3(0.15, 0.235, 0.48) * (0.48 + 0.52 * uDay) * (0.5 + 0.5 * max(dot(n, up), 0.0)) * dusk;
  return albedo * (day + bounce) + moon;
}

vec3 ioAir(vec3 colour, vec3 point, vec2 night) {
  float span = length(point - uEye);
  float veil = 1.0 - exp(-pow(span * 0.0205, 1.7));
  vec3 day = vec3(0.47, 0.63, 0.76) * mix(0.3, 1.0, uSun);
  vec3 dark = vec3(0.020, 0.038, 0.092) * (0.65 + 0.8 * uDay);
  float edge = 4.0 * night.x * (1.0 - night.x);
  vec3 air = mix(day, dark, night.x) + vec3(0.20, 0.045, 0.02) * edge * uSun;
  return mix(colour, air, veil);
}

vec3 ioFinish(vec3 colour) {
  colour = max(colour, vec3(0.0));
  vec3 over = max(colour - 0.62, vec3(0.0));
  return min(colour, vec3(0.62)) + 0.38 * (1.0 - exp(-over / 0.38));
}

// one farming year from sprout through gold, stubble and turned earth, then sprout again
vec3 ioCrop(float growth) {
  float g = fract(growth);
  vec3 crop = mix(vec3(0.115, 0.285, 0.050), vec3(0.175, 0.370, 0.060), smoothstep(0.0, 0.25, g));
  crop = mix(crop, vec3(0.700, 0.430, 0.090), smoothstep(0.26, 0.50, g));
  crop = mix(crop, vec3(0.800, 0.450, 0.075), smoothstep(0.54, 0.72, g));
  crop = mix(crop, vec3(0.700, 0.550, 0.290), smoothstep(0.735, 0.752, g));
  crop = mix(crop, vec3(0.225, 0.108, 0.058), smoothstep(0.820, 0.860, g));
  return mix(crop, vec3(0.115, 0.285, 0.050), smoothstep(0.915, 0.990, g));
}
`;

const riverGlsl = (river) => `
  off = ioTurn(angle - (${num(river.middle)}
    + ${num(river.sway[0])} * sin(${num(river.sway[1])} * along + ${num(river.sway[2])})
    + ${num(river.curl[0])} * sin(${num(river.curl[1])} * along + ${num(river.curl[2])}))) * IO_R;
  lean = IO_R * (${num(river.sway[0] * river.sway[1])} * cos(${num(river.sway[1])} * along + ${num(river.sway[2])})
    + ${num(river.curl[0] * river.curl[1])} * cos(${num(river.curl[1])} * along + ${num(river.curl[2])}));
  off /= sqrt(1.0 + lean * lean);
  span = abs(off) - ${num(river.width)} * narrow + fade;
  if (span < best.x) best = vec2(span, sign(off));`;

const lakeGlsl = (lake) => `
  p = vec2(ioTurn(angle - (${num(lake.angle)})) * IO_R, along - ${num(lake.along)});
  p.x += 0.16 * sin(p.y * 2.3 + ${num(lake.twist)});
  p.y += 0.20 * sin(p.x * 2.1 + ${num(lake.twist * 1.7)});
  p /= vec2(${num(lake.wide)}, ${num(lake.long)});
  span = length(p);
  off = clamp(p.x / max(span, 0.2), -1.0, 1.0);
  span = (span - 1.0) * ${num(Math.min(lake.wide, lake.long))};
  if (span < best.x) best = vec2(span, off);`;

const WATER_GLSL = `
// x is distance to the shore, negative in the water. y says which bank is nearer.
vec2 ioWater(float angle, float along) {
  vec2 best = vec2(9.0, 0.0);
  float off;
  float lean;
  float span;
  vec2 p;
  float narrow = 1.0 - 0.55 * clamp(along / IO_LEN, 0.0, 1.0);
  float fade = 0.45 * smoothstep(IO_LEN - 3.2, IO_LEN - 0.4, along);
  ${RIVERS.map(riverGlsl).join('\n')}
  ${LAKES.map(lakeGlsl).join('\n')}
  return best;
}
`;

const LAND_VERTEX = `
${SPACE_GLSL}
attribute vec2 aSlope;
attribute vec2 aTrait;
varying vec3 vLand;
varying vec2 vSlope;
varying vec2 vTrait;
varying vec3 vPoint;
varying vec3 vUp;
varying vec3 vAround;
void main() {
  vec3 q = vec3(position.x + uSpin, position.y, position.z + uSlosh * aTrait.y * 0.11);
  vPoint = ioWrap(q);
  ioBasis(q, vAround, vUp);
  vLand = position;
  vSlope = aSlope;
  vTrait = vec2(aTrait.x, ioShade(q.x, q.y));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.0);
}
`;

const LAND_FRAGMENT = `
${SPACE_GLSL}
${LIGHT_GLSL}
${WATER_GLSL}
#define IO_AROUND ${CELLS_AROUND}
#define IO_ALONG ${CELLS_ALONG}
uniform sampler2D uField;
varying vec3 vLand;
varying vec2 vSlope;
varying vec2 vTrait;
varying vec3 vPoint;
varying vec3 vUp;
varying vec3 vAround;

void main() {
  float a = vLand.x;
  float s = vLand.y;
  float h = vLand.z;
  vec3 up = normalize(vUp);
  vec3 around = normalize(vAround);
  vec3 along = cross(up, around);
  vec2 night = ioNight(a, s);
  vec3 gust = ioGust(a, s);

  // whole numbers of tiles go round the land, so the texture closes on itself without a join
  vec2 roll = vec2(a / IO_TAU, s / (IO_TAU * IO_R));
  vec4 broad = texture2D(uNoise, roll * 3.0);
  vec4 mid = texture2D(uNoise, roll * 10.0);
  vec4 fine = texture2D(uNoise, roll * 34.0);
  vec4 breeze = texture2D(uNoise, roll * 5.0 + vec2(uTime * 0.011, uTime * 0.017));
  vec4 rippleA = texture2D(uNoise, roll * 22.0 + vec2(0.0, uTime * 0.045));
  vec4 rippleB = texture2D(uNoise, roll * 38.0 + vec2(uTime * 0.02, -uTime * 0.06));
  vec4 season = texture2D(uSeason, vec2(a / IO_TAU + 0.5, s / IO_LEN) + (mid.rg - 0.5) * 0.045);

  vec2 grid = vec2((a / IO_TAU + 0.5) * float(IO_AROUND), s / ${num(CELL_LENGTH)});
  ivec2 home = ivec2(floor(grid));
  vec2 one = vec2(9.0);
  vec2 two = vec2(8.0);
  float oneSpan = 99.0;
  float twoSpan = 99.0;
  ivec2 cell = ivec2(0);
  vec4 trait = vec4(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 k = home + ivec2(x, y);
      ivec2 store = ivec2((k.x + IO_AROUND) % IO_AROUND, clamp(k.y, 0, IO_ALONG - 1));
      vec4 plot = texelFetch(uField, store, 0);
      vec2 away = (vec2(k) + 0.5 + (plot.xy - 0.5) * ${num(CELL_JITTER)} - grid)
        * vec2(${num(CELL_WIDTH)}, ${num(CELL_LENGTH)});
      float span = dot(away, away);
      if (span < oneSpan) {
        two = one; twoSpan = oneSpan;
        one = away; oneSpan = span;
        cell = store; trait = plot;
      } else if (span < twoSpan) {
        two = away; twoSpan = span;
      }
    }
  }
  float edge = dot(0.5 * (one + two), normalize(two - one));
  vec4 life = texelFetch(uSeason, cell, 0);

  float lie = trait.w * 3.14159265;
  vec2 across = vec2(-sin(lie), cos(lie));
  float row = dot(-one, across) / ${num(ROW_PITCH)};
  float rowSeen = 1.0 - smoothstep(0.22, 0.6, fwidth(row));
  float crest = mix(0.62, 0.5 + 0.5 * cos(row * IO_TAU), rowSeen);
  float growth = life.g + floor(row / 3.0) * ${num(MOWN_STRIP)};

  float wheat = 1.0 - step(0.60, trait.z);
  float lavender = step(0.80, trait.z) * (1.0 - step(0.86, trait.z));
  float wood = step(0.86, trait.z);
  float wild = smoothstep(33.0, 36.4, s + (broad.r - 0.5) * 3.0);
  wheat *= 1.0 - wild;
  lavender *= 1.0 - wild;

  vec3 meadow = mix(vec3(0.105, 0.255, 0.045), vec3(0.235, 0.390, 0.085), broad.r * 0.6 + mid.g * 0.5);
  meadow = mix(meadow, vec3(0.72, 0.62, 0.46), smoothstep(0.80, 0.94, fine.r) * 0.42);
  vec3 crop = ioCrop(growth) * (0.80 + 0.36 * mid.r) * (0.64 + 0.44 * crest);
  crop *= 1.0 + (breeze.r - 0.46) * (0.5 + 1.3 * vTrait.y) + gust.z * 0.75;
  crop *= 1.0 - season.b * 0.34 * (1.0 - crest);
  vec3 ground = mix(meadow * (1.0 + gust.z * 0.5), crop, wheat);
  ground = mix(ground, vec3(0.250, 0.150, 0.420) * (0.55 + 0.75 * crest) * (0.8 + 0.4 * mid.r), lavender);
  ground = mix(ground, vec3(0.055, 0.125, 0.035) * (0.55 + 0.9 * mid.r), wood * (1.0 - wild));

  float edgePixel = fwidth(edge);
  float verge = (1.0 - smoothstep(0.03, 0.065 + edgePixel, edge)) * (1.0 - wild);
  ground = mix(ground, vec3(0.045, 0.105, 0.028), verge * 0.88);
  float yard = smoothstep(0.42, 0.86, vTrait.x + (fine.g - 0.5) * 0.18);
  ground = mix(ground, vec3(0.44, 0.385, 0.290) * (0.82 + 0.3 * fine.r), yard * 0.85);

  vec2 water = ioWater(a, s);
  float lush = 1.0 - smoothstep(0.10, 0.55, water.x + (mid.b - 0.5) * 0.3);
  ground = mix(ground, vec3(0.120, 0.300, 0.060) * (0.7 + 0.6 * mid.r), lush * 0.8);

  // the ring of peaks round the far window
  float steep = length(vSlope);
  float high = smoothstep(IO_LEN - 2.6, IO_LEN - 1.3, s);
  vec3 rock = mix(vec3(0.235, 0.215, 0.265), vec3(0.440, 0.395, 0.420), mid.g * 0.7 + fine.r * 0.3);
  vec3 slope = mix(vec3(0.050, 0.110, 0.045) * (0.7 + 0.7 * fine.r), rock, smoothstep(0.38, 0.75, h + (mid.r - 0.5) * 0.45));
  slope = mix(slope, vec3(0.80, 0.85, 0.93), smoothstep(0.86, 1.10, h + (mid.b - 0.5) * 0.55 - max(steep - 1.1, 0.0) * 0.35));
  slope = mix(slope, vec3(0.42, 0.43, 0.47) * (0.85 + 0.25 * mid.r), smoothstep(IO_END - 0.75, IO_END - 0.3, s));
  ground = mix(ground, slope, high);

  float still = uSlosh * water.y * 0.30;
  float shore = water.x - still;
  float shorePixel = fwidth(shore) + 0.004;
  float wet = 1.0 - smoothstep(-shorePixel, shorePixel, shore);
  float sand = 1.0 - smoothstep(0.015, 0.075, shore + (fine.r - 0.5) * 0.05);
  ground = mix(ground, vec3(0.50, 0.40, 0.25), sand * 0.75 * (1.0 - high));
  float bared = (1.0 - smoothstep(-0.05, 0.02, water.x)) * (1.0 - wet);
  ground = mix(ground, vec3(0.105, 0.075, 0.052), bared * 0.9);

  float cold = season.r + (mid.g - 0.5) * 0.42 + (fine.r - 0.5) * 0.16;
  float snow = smoothstep(0.22, 0.66, cold) * (0.80 + 0.20 * mix(1.0, crest, wheat));
  ground = mix(ground, vec3(0.78, 0.845, 0.94), snow);

  vec2 tilt = vSlope * 1.5 + (vec2(fine.r, fine.g) - 0.5) * 0.30;
  tilt += across * -sin(row * IO_TAU) * 0.42 * rowSeen * max(wheat, lavender) * (1.0 - high) * (1.0 - snow * 0.6);
  vec3 n = normalize(up - around * tilt.x - along * tilt.y);
  vec3 land = ioLit(ground, n, up, around, night, vTrait.y);
  land += (ground * 0.8 + 0.04) * vec3(1.15, 0.66, 0.38) * vTrait.x * vTrait.x * season.b * 1.15;

  // Water mirrors the country across the way. The bright streak is found by asking how closely the
  // mirrored ray passes the sun thread, so every river carries it to the right place.
  float ice = smoothstep(0.42, 0.74, season.r + (mid.r - 0.5) * 0.3);
  vec3 toEye = normalize(uEye - vPoint);
  vec2 stir = (rippleA.rg + rippleB.gr - 1.0) * (0.11 + 0.20 * abs(uSlosh) + gust.z * 0.5) * (1.0 - ice);
  vec3 surface = normalize(up + around * stir.x + along * stir.y);
  vec3 bounce = reflect(-toEye, surface);
  float spread = max(dot(bounce.xy, bounce.xy), 0.0004);
  float miss = abs(vPoint.x * bounce.y - vPoint.y * bounce.x) / sqrt(spread);
  float meet = -dot(vPoint.xy, bounce.xy) / spread;
  float threadDepth = vPoint.z + bounce.z * meet;
  float onThread = smoothstep(-38.5, -36.5, threadDepth) * step(0.0, meet);
  float glint = (exp(-miss * miss * 9.0) * 1.7 + exp(-miss * miss * 0.8) * 0.22) * onThread * (1.0 - night.x) * uSun;
  float reach = (-IO_WINDOW_DEPTH - vPoint.z) / min(bounce.z, -0.02);
  float paneMiss = length(vPoint.xy + bounce.xy * reach);
  float pane = (1.0 - smoothstep(IO_WINDOW * 0.6, IO_WINDOW * 1.1, paneMiss)) * step(bounce.z, -0.02) * uOpen;
  float fresnel = 0.05 + 0.95 * pow(1.0 - clamp(dot(surface, toEye), 0.0, 1.0), 5.0);
  float glow = 4.0 * night.x * (1.0 - night.x);
  vec3 deep = vec3(0.020, 0.130, 0.360) * mix(vec3(0.35 + 0.65 * uSun), vec3(0.13, 0.17, 0.25), night.x);
  vec3 mirrored = mix(vec3(0.45, 0.63, 0.80) * (0.3 + 0.7 * uSun), vec3(0.030, 0.058, 0.140), night.x) + vec3(0.42, 0.14, 0.09) * glow * uSun;
  vec3 pool = mix(deep, mirrored, clamp(fresnel * 1.15, 0.0, 1.0)) * (1.0 - 0.25 * vTrait.y);
  pool += vec3(1.10, 0.95, 0.72) * glint + vec3(0.20, 0.33, 0.60) * pane;
  pool += vec3(0.80, 0.42, 0.22) * vTrait.x * season.b * 0.4;
  float cracked = 1.0 - smoothstep(0.012, 0.045, abs(mid.b - 0.5));
  vec3 frozen = ioLit(mix(vec3(0.54, 0.71, 0.82), vec3(0.86, 0.92, 0.97), cracked * 0.7 + snow * 0.25), up, up, around, night, vTrait.y);
  pool = mix(pool, frozen + glint * 0.18, ice);
  float lap = (1.0 - smoothstep(0.0, 0.05 + shorePixel, abs(shore))) * min(1.0, abs(uSlosh) * 1.8 + gust.z);
  vec3 colour = mix(land, pool, wet);
  colour = mix(colour, ioLit(vec3(0.85, 0.90, 0.92), up, up, around, night, vTrait.y), lap * 0.75);

  gl_FragColor = vec4(ioFinish(ioAir(colour, vPoint, night)), 1.0);
  #include <colorspace_fragment>
}
`;

const VARYINGS = `
varying vec4 vSkin;
varying vec3 vNormalIo;
varying vec3 vPoint;
varying vec3 vUp;
varying vec3 vAround;
varying vec4 vWeather;
varying vec3 vLamp;
varying vec3 vModel;
`;

// Objects rooted in the land. KIND picks what the season, the night and the sloshing do to each: crops
// fold, sheep huddle, boats roll. The last lines are the same for all of them. — Claude Opus 5.6
const ROOTED_VERTEX = `
${SPACE_GLSL}
${LIGHT_GLSL}
${VARYINGS}
uniform vec4 uBell;
attribute vec4 aSkin;
attribute vec4 iPlace;
attribute vec4 iSize;
attribute vec4 iTint;
attribute vec4 iMore;

void main() {
  vec3 spot = iPlace.xyz;
  float chance = iTint.w;
  vec3 skin = aSkin.rgb;
  vec3 q;
  vec3 lay;
#if KIND == 6
  float t = position.z;
  vec2 run = vec2((iSize.x - iPlace.x) * IO_R, iSize.y - iPlace.y);
  vec2 way = run / max(length(run), 0.001);
  vec2 side = vec2(-way.y, way.x);
  float bushy = 1.0 + 0.26 * sin(t * 9.0 + chance * 40.0 + position.x * 2.0);
  spot.xy = mix(iPlace.xy, iSize.xy, t);
  spot.z = iPlace.z * (1.0 - t) * (1.0 - 2.0 * t) + 4.0 * iSize.w * t * (1.0 - t) + iSize.z * t * (2.0 * t - 1.0);
  float wide = position.x * iPlace.w * bushy;
  q = vec3(spot.x + (side.x * wide + uSlosh * 0.16 * position.y * iMore.x) / IO_R, spot.y + side.y * wide, spot.z + position.y * iMore.x * bushy);
  lay = vec3(side.x * normal.x, normal.y, side.y * normal.x);
#else
  vec3 p = position * iSize.xyz;
  vec3 n = normalize(normal / max(iSize.xyz, vec3(0.0001)));
  float yaw = iPlace.w;
  vec4 local = texture2D(uSeason, vec2(spot.x / IO_TAU + 0.5, spot.y / IO_LEN));
  float sway = 0.0;
  #if KIND == 1
    vec3 gust = ioGust(spot.x, spot.y);
    sway = (sin(uTime * 1.1 + chance * 30.0 + spot.y) * 0.05 + uSlosh * 0.34 + gust.x * 0.5) * p.y;
  #endif
  #if KIND == 2
    vec4 life = texelFetch(uSeason, ivec2(iMore.xy), 0);
    float growth = life.g + iMore.z;
    float tall = smoothstep(0.02, 0.34, growth) * (1.0 - smoothstep(0.735, 0.752, growth));
    float folded = smoothstep(0.2, 0.9, life.b);
    p.y *= tall * (1.0 - 0.62 * folded) * (1.0 - 0.5 * smoothstep(0.3, 0.8, life.r));
    p.xz *= step(0.02, tall) * mix(0.7, 1.0, tall) * (1.0 + 0.5 * folded);
    skin *= ioCrop(growth);
    vec3 gust = ioGust(spot.x, spot.y);
    float under = ioShade(spot.x + uSpin, spot.y);
    float wave = sin(uTime * 1.7 + spot.x * 9.0 + spot.y * 2.4) * (0.22 + 0.55 * under);
    sway = (wave + uSlosh * 0.9 + gust.x * 1.8 + folded * 0.7) * p.y;
    p.z -= (gust.y * 1.8 + wave * 0.4) * p.y;
  #endif
  #if KIND == 3
    float huddle = smoothstep(0.3, 0.95, local.b);
    spot = mix(spot, iMore.xyz, huddle);
    spot.xy += vec2(sin(uTime * 0.11 + chance * 40.0) * 0.014, cos(uTime * 0.09 + chance * 31.0) * 0.07) * (1.0 - huddle);
    yaw += sin(uTime * 0.07 + chance * 50.0) * 0.9;
  #endif
  #if KIND == 4
    float stage = texelFetch(uSeason, ivec2(iMore.xy), 0).g;
    p *= smoothstep(0.752, 0.775, stage) * (1.0 - smoothstep(0.845, 0.875, stage));
  #endif
  #if KIND == 5
    float free = 1.0 - smoothstep(0.35, 0.7, local.r);
    float list = (sin(uTime * 0.9 + chance * 20.0) * 0.08 + uSlosh * 0.62) * free;
    p.xy = mat2(cos(list), -sin(list), sin(list), cos(list)) * p.xy;
    n.xy = mat2(cos(list), -sin(list), sin(list), cos(list)) * n.xy;
    spot.x += (sin(uTime * 0.06 + chance * 40.0) * 0.30 + uSlosh * 0.25) * free / IO_R;
    spot.y += cos(uTime * 0.05 + chance * 23.0) * 0.5;
  #endif
  float cy = cos(yaw);
  float sy = sin(yaw);
  p = vec3(cy * p.x + sy * p.z, p.y, -sy * p.x + cy * p.z);
  n = vec3(cy * n.x + sy * n.z, n.y, -sy * n.x + cy * n.z);
  q = vec3(spot.x + (p.x + sway) / IO_R, spot.y - p.z, spot.z + p.y);
  lay = vec3(n.x, n.y, -n.z);
#endif
  vec4 season = texture2D(uSeason, vec2(spot.x / IO_TAU + 0.5, spot.y / IO_LEN));
  vec2 night = ioNight(q.x, q.y);
  q.x += uSpin;
  vPoint = ioWrap(q);
  ioBasis(q, vAround, vUp);
  vNormalIo = vAround * lay.x + vUp * lay.y + cross(vUp, vAround) * lay.z;
  if (aSkin.w == 1.0 || aSkin.w == 5.0) skin *= iTint.rgb;
  vSkin = vec4(skin, aSkin.w);
  vWeather = vec4(night, ioShade(q.x, q.y), season.r);
  vec2 ringing = vec2(ioTurn(spot.x - uBell.x) * IO_R, spot.y - uBell.y);
  vLamp = vec3(season.b, uBell.z * exp(-dot(ringing, ringing) * 0.9), chance);
  vModel = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.0);
}
`;

// Things that have left the ground: birds, lanterns, the makers ring and the neighbours outside.
const LOOSE_VERTEX = `
${SPACE_GLSL}
${VARYINGS}
uniform float uReply[${FLEET}];
attribute vec4 aSkin;
attribute vec4 iPos;
attribute vec4 iFwd;
attribute vec4 iUp;
attribute vec4 iTint;

void main() {
  vec3 p = position;
  vec3 n = normal;
  vec3 skin = aSkin.rgb;
  float extra = 0.0;
#if KIND == 10
  float wide = abs(p.x);
  p.y += sin(iFwd.w) * wide * (0.7 + wide);
  p.x *= mix(cos(iFwd.w * 0.8), 0.24, iUp.w);
#endif
#if KIND == 11
  skin *= iTint.rgb;
  extra = iTint.w;
#endif
#if KIND == 13
  p.z *= iUp.w;
  extra = uReply[int(iTint.w + 0.5)];
#endif
  vec3 f = normalize(iFwd.xyz);
  vec3 u = normalize(iUp.xyz - f * dot(iUp.xyz, f));
  vec3 r = cross(f, u);
  vPoint = iPos.xyz + (r * p.x + u * p.y - f * p.z) * iPos.w;
  vNormalIo = r * n.x + u * n.y - f * n.z;
  float span = max(length(vPoint.xy), 0.05);
  vUp = vec3(-vPoint.xy / span, 0.0);
  vAround = vec3(-vPoint.y / span, vPoint.x / span, 0.0);
  vec2 night = ioNight(atan(vPoint.x, -vPoint.y + 0.00001) - uSpin, -vPoint.z);
  night.x = mix(1.0 - uSun, night.x, smoothstep(0.2, 1.3, span));
  vSkin = vec4(skin, aSkin.w);
  vWeather = vec4(night, 0.0, 0.0);
  vLamp = vec3(iUp.w, extra, iTint.w);
  vModel = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.0);
}
`;

const OBJECT_FRAGMENT = `
${SPACE_GLSL}
${LIGHT_GLSL}
${VARYINGS}
uniform float uSeed;

void main() {
  vec3 up = normalize(vUp);
  vec3 around = normalize(vAround);
  vec3 n = normalize(vNormalIo);
  vec2 night = vWeather.xy;
  vec3 albedo = vSkin.rgb;
  float part = floor(vSkin.w + 0.5);
  vec3 clump = texture2D(uNoise, vModel.xy * 0.8 + vModel.zz * vec2(0.7, 0.31) + vLamp.z * 7.0).gbr;
  float grain = clump.x;
  vec3 shine = vec3(0.0);
  vec3 colour;

#if KIND == 13
  // Other countries seen from outside: a dark hull with long panes, and farmland glowing behind them.
  float spin = atan(vModel.y, vModel.x) + uTime * 0.05;
  float pane = smoothstep(-0.15, 0.25, cos(spin * 3.0)) * (1.0 - step(0.492, abs(vModel.z)));
  vec4 farm = textureLod(uNoise, vec2(spin / IO_TAU * 2.0, vModel.z * vLamp.x * 0.14 + vLamp.z * 0.19), 1.0);
  float answered = smoothstep(0.0, 0.22, vLamp.y * 1.25 - (vModel.z + 0.5));
  vec3 hull = vec3(0.060, 0.078, 0.118) * (0.35 + 1.1 * max(dot(n, normalize(vec3(-0.5, 0.7, 0.5))), 0.0));
  vec3 inside = mix(vec3(0.17, 0.42, 0.13), vec3(0.92, 0.62, 0.25), smoothstep(0.35, 0.62, farm.r));
  inside = mix(inside, vec3(0.16, 0.45, 0.85), smoothstep(0.60, 0.68, farm.b));
  colour = hull * (1.0 - 0.6 * pane * answered) + inside * pane * answered * 1.25;
  colour += vec3(0.85, 0.80, 0.68) * step(0.492, abs(vModel.z)) * answered * 0.35;
  gl_FragColor = vec4(ioFinish(colour), 1.0);
#else
  #if KIND == 10 || KIND == 2
    if (dot(n, uEye - vPoint) < 0.0) n = -n;
  #endif
  if (part == 5.0) {
    n = normalize(n + (clump - 0.5) * 0.9);
    albedo *= 0.62 + 0.75 * grain;
  } else if (part == 0.0 || part == 1.0) {
    albedo *= 0.88 + 0.22 * grain;
  }
  if (part == 2.0) {
    float early = 0.22 + 0.70 * fract(vSkin.r * 7.31 + vLamp.z * 13.7);
    float lit = max(smoothstep(early, early + 0.05, vLamp.x), vLamp.y * (0.55 + 0.45 * sin(uTime * 5.0 + vSkin.r * 30.0)));
    albedo = vec3(0.060, 0.090, 0.130);
    shine = vec3(1.15, 0.80, 0.50) * lit;
  }
  #if KIND < 10
    if (part != 2.0 && part != 3.0) {
      float cover = smoothstep(0.20, 0.72, vWeather.w + (grain - 0.5) * 0.25) * smoothstep(0.12, 0.62, dot(n, up));
      albedo = mix(albedo, vec3(0.80, 0.86, 0.95), cover);
    }
  #endif
  #if KIND == 12
    up = normalize(up + vec3(0.0, 0.0, 0.9));
  #endif
  colour = ioLit(albedo, n, up, around, night, vWeather.z);
  if (part == 3.0) {
    float rim = pow(max(dot(n, normalize(uEye - vPoint)), 0.0), 1.5);
    shine = vec3(1.0, 0.451, 0.063) * (0.35 + 0.85 * rim) * (0.55 + 0.55 * uSeed + 0.55 * night.x);
  }
  #if KIND == 11
    float lift = clamp(vModel.y + 0.5, 0.0, 1.0);
    float folds = 0.84 + 0.16 * cos(atan(vModel.z, vModel.x) * 10.0);
    colour = albedo * folds * (mix(1.30, 0.62, lift) + 0.12 * sin(uTime * 1.3 + vLamp.z * 20.0));
    colour += vec3(1.0, 0.72, 0.52) * pow(1.0 - lift, 3.0) * 0.65;
  #endif
  gl_FragColor = vec4(ioFinish(ioAir(colour + shine, vPoint, night)), 1.0);
#endif
  #include <colorspace_fragment>
}
`;

const PATCH_VERTEX = `
${SPACE_GLSL}
attribute vec4 iPlace;
attribute vec4 iSize;
varying vec2 vCorner;
varying float vDepth;
void main() {
  vec2 off = position.xz * iSize.xy;
  vec3 q = vec3(iPlace.x + uSpin + off.x / IO_R, iPlace.y + off.y, iPlace.z + dot(off, iSize.zw));
  vCorner = position.xz;
  vDepth = iPlace.w * (1.0 - 0.75 * ioNight(iPlace.x, iPlace.y).x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(ioWrap(q), 1.0);
}
`;
const PATCH_FRAGMENT = `
varying vec2 vCorner;
varying float vDepth;
void main() {
  float span = dot(vCorner, vCorner);
  float shade = exp(-span * 2.6) * (1.0 - smoothstep(0.6, 1.0, span));
  gl_FragColor = vec4(0.012, 0.026, 0.022, shade * vDepth);
  #include <colorspace_fragment>
}
`;

// Clouds and river mist are lit puffs whose torn edges come from one continuous piece of noise per cloud.
// Neighbouring puffs share it, so they read as a single body and never as repeated soft dots. — Claude Opus 5.6
const PUFF_VERTEX = `
${SPACE_GLSL}
attribute vec4 iPuff;
attribute vec4 iWho;
varying vec2 vCorner;
varying vec2 vCloth;
varying vec3 vPoint;
varying vec4 vMood;
uniform float uShear;
void main() {
  vec3 q;
  float size = iPuff.w;
  float strength;
  float mist = step(iWho.x, -0.5);
  if (mist < 0.5) {
    vec4 cloud = uCloud[int(iWho.x + 0.5)];
    size *= cloud.w * (1.0 + 0.05 * sin(uTime * 0.21 + iWho.y * 20.0));
    q = vec3(cloud.x + (iPuff.x + uShear * iPuff.z * 1.6) * cloud.w / IO_R, cloud.y + iPuff.y * cloud.w, cloud.z + iPuff.z * cloud.w);
    strength = 0.92;
  } else {
    float damp = texture2D(uSeason, vec2(iPuff.x / IO_TAU + 0.5, iPuff.y / IO_LEN)).a;
    q = vec3(iPuff.x + uSpin + sin(uTime * 0.05 + iWho.y * 30.0) * 0.05, iPuff.y, iPuff.z + damp * 0.16);
    size *= 0.5 + 0.7 * damp;
    strength = damp * 0.52;
  }
  vec3 centre = ioWrap(q);
  vec3 around;
  vec3 up;
  ioBasis(q, around, up);
  vec4 seen = modelViewMatrix * vec4(centre, 1.0);
  vec2 rise = (modelViewMatrix * vec4(up, 0.0)).xy;
  rise /= max(length(rise), 0.001);
  vec2 lie = vec2(rise.y, -rise.x);
  vec2 corner = position.xy;
  seen.xy += lie * corner.x * size * iWho.z + rise * corner.y * size * iWho.w;
  vCorner = corner;
  vCloth = (iPuff.xz + corner * size * vec2(iWho.z, iWho.w)) * 0.31 + iWho.x * vec2(0.37, 0.61) + mist * iWho.y;
  vPoint = centre;
  vMood = vec4(ioNight(q.x - uSpin, q.y), strength, mist);
  gl_Position = projectionMatrix * seen;
}
`;
const PUFF_FRAGMENT = `
${SPACE_GLSL}
${LIGHT_GLSL}
varying vec2 vCorner;
varying vec2 vCloth;
varying vec3 vPoint;
varying vec4 vMood;
void main() {
  float span = dot(vCorner, vCorner);
  vec2 cloth = vCloth + vec2(uTime * 0.0016, 0.0);
  float torn = texture2D(uNoise, cloth).r * 0.62 + texture2D(uNoise, cloth * 2.7).g * 0.38;
  float body = 1.0 - span + (torn - 0.5) * 1.35;
  float alpha = smoothstep(0.10, 0.85, body) * (1.0 - smoothstep(0.62, 1.0, span)) * vMood.z;
  if (alpha < 0.004) discard;
  float lift = clamp(0.52 + vCorner.y * 0.48 + (torn - 0.5) * 0.9, 0.0, 1.0);
  vec2 night = vMood.xy;
  float edge = 4.0 * night.x * (1.0 - night.x);
  vec3 day = mix(vec3(0.43, 0.53, 0.68), vec3(1.0, 0.97, 0.90), lift) * (0.25 + 0.75 * uSun);
  vec3 dark = mix(vec3(0.030, 0.045, 0.100), vec3(0.090, 0.135, 0.260), lift) * (0.6 + 0.6 * uDay);
  vec3 colour = mix(day, dark, night.x);
  colour += vec3(0.62, 0.17, 0.10) * edge * lift * uSun * 0.8;
  gl_FragColor = vec4(ioFinish(ioAir(colour, vPoint, night)), alpha);
  #include <colorspace_fragment>
}
`;

// Wisps close to the eye give the tube its nearest layer. They thin out towards the middle of the view so
// they frame the country without ever sitting on top of what the hand is doing. — Claude Opus 5.6
const WISP_VERTEX = `
${SPACE_GLSL}
uniform float uCloudSpin;
attribute vec4 iPuff;
attribute vec4 iWho;
varying vec2 vCorner;
varying vec2 vCloth;
varying vec3 vClip;
varying float vDark;
void main() {
  vec3 q = vec3(iPuff.x + uCloudSpin, iPuff.y, iPuff.z);
  vec3 around;
  vec3 up;
  ioBasis(q, around, up);
  vec4 seen = modelViewMatrix * vec4(ioWrap(q), 1.0);
  vec2 rise = (modelViewMatrix * vec4(up, 0.0)).xy;
  rise /= max(length(rise), 0.001);
  seen.xy += vec2(rise.y, -rise.x) * position.x * iWho.x + rise * position.y * iWho.y;
  vCorner = position.xy;
  vCloth = position.xy * vec2(iWho.x, iWho.y * 2.2) * 0.17 + iWho.zw;
  vDark = ioNight(iPuff.x + uCloudSpin - uSpin, iPuff.y + 6.0).x;
  gl_Position = projectionMatrix * seen;
  vClip = gl_Position.xyw;
}
`;
const WISP_FRAGMENT = `
${SPACE_GLSL}
varying vec2 vCorner;
varying vec2 vCloth;
varying vec3 vClip;
varying float vDark;
void main() {
  vec2 screen = vClip.xy / max(vClip.z, 0.001);
  float span = dot(vCorner, vCorner);
  vec2 drift = vCloth + vec2(uTime * 0.003, 0.0);
  float torn = texture2D(uNoise, drift).r * 0.6 + texture2D(uNoise, drift * 2.9 + 0.3).g * 0.4;
  float alpha = smoothstep(0.42, 0.86, torn + (1.0 - span) * 0.30) * (1.0 - smoothstep(0.45, 1.0, span));
  alpha *= 0.46 * smoothstep(0.40, 1.05, length(screen));
  vec3 colour = mix(vec3(0.84, 0.90, 0.94) * (0.3 + 0.7 * uSun), vec3(0.055, 0.080, 0.150), vDark);
  gl_FragColor = vec4(colour, alpha);
  #include <colorspace_fragment>
}
`;

const HALO_VERTEX = `
${SPACE_GLSL}
attribute vec4 iPos;
attribute vec4 iTint;
varying vec2 vCorner;
varying vec3 vTint;
void main() {
  vec4 seen = modelViewMatrix * vec4(iPos.xyz, 1.0);
  seen.xy += position.xy * iPos.w * 2.1;
  vCorner = position.xy;
  float dark = ioNight(atan(iPos.x, -iPos.y + 0.00001) - uSpin, -iPos.z).x;
  vTint = iTint.rgb * mix(0.07, 0.34, max(dark, 1.0 - uSun));
  gl_Position = projectionMatrix * seen;
}
`;
const HALO_FRAGMENT = `
varying vec2 vCorner;
varying vec3 vTint;
void main() {
  float span = dot(vCorner, vCorner);
  gl_FragColor = vec4(vTint * exp(-span * 4.5) * (1.0 - smoothstep(0.6, 1.0, span)), 1.0);
  #include <colorspace_fragment>
}
`;

const THREAD_VERTEX = `
${SPACE_GLSL}
varying vec3 vPoint;
varying vec3 vOut;
void main() {
  vPoint = position;
  vOut = normalize(vec3(position.xy, 0.0));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const THREAD_FRAGMENT = `
${SPACE_GLSL}
${LIGHT_GLSL}
varying vec3 vPoint;
varying vec3 vOut;
void main() {
  float facing = max(dot(normalize(vOut), normalize(uEye - vPoint)), 0.0);
  float lit = smoothstep(0.0, 1.0, uSun * 1.6 - 0.6 * clamp(-vPoint.z / 37.0, 0.0, 1.0));
  vec3 ember = mix(vec3(0.045, 0.040, 0.050), vec3(0.85, 0.16, 0.05), smoothstep(0.0, 0.25, uSun));
  vec3 hot = mix(vec3(1.0, 0.78, 0.44), vec3(1.0, 0.985, 0.93), facing) * 1.6;
  gl_FragColor = vec4(ioFinish(mix(ember, hot, lit)), 1.0);
  #include <colorspace_fragment>
}
`;

const RIBBON_VERTEX = `
${SPACE_GLSL}
varying float vAcross;
varying float vPower;
void main() {
  vec3 centre = vec3(0.0, 0.0, -position.y);
  vec3 side = normalize(cross(vec3(0.0, 0.0, -1.0), uEye - centre));
  vAcross = position.x;
  float covered = ioNight(atan(uEye.x, -uEye.y) - uSpin, position.y).x;
  vPower = uSun * (1.0 - 0.86 * covered) * smoothstep(1.0, 6.0, position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(centre + side * position.x * 0.55, 1.0);
}
`;
const RIBBON_FRAGMENT = `
varying float vAcross;
varying float vPower;
void main() {
  float x = vAcross * vAcross;
  float light = (exp(-x * 26.0) * 0.34 + exp(-x * 5.0) * 0.13) * (1.0 - smoothstep(0.7, 1.0, abs(vAcross)));
  gl_FragColor = vec4(vec3(1.0, 0.83, 0.56) * light * vPower, 1.0);
  #include <colorspace_fragment>
}
`;

// Night is not a colour laid over the fields. It is a fan of bronze slats folded round the sun, and the
// same numbers that open the fan darken the land, so the visitor can look up and see the cause. — Claude Opus 5.6
const FAN_VERTEX = `
${SPACE_GLSL}
varying vec3 vPoint;
varying vec3 vOut;
varying vec2 vSlat;
void main() {
  vec2 band = ioBand(position.y);
  float reach = min(band.y, 3.14159265);
  float angle = band.x + uSpin + (position.x * 2.0 - 1.0) * reach;
  float radius = 0.068 + 0.010 * position.x;
  vOut = vec3(sin(angle), -cos(angle), 0.0);
  vPoint = vec3(vOut.xy * radius, -position.y);
  vSlat = vec2(position.x * reach * 7.0, position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.0);
}
`;
const FAN_FRAGMENT = `
${SPACE_GLSL}
${LIGHT_GLSL}
varying vec3 vPoint;
varying vec3 vOut;
varying vec2 vSlat;
void main() {
  float outside = smoothstep(-0.08, 0.08, dot(normalize(vOut), normalize(uEye - vPoint)));
  float slat = fract(vSlat.x);
  float slit = 1.0 - smoothstep(0.03, 0.11 + fwidth(vSlat.x), min(slat, 1.0 - slat));
  float hoop = 1.0 - smoothstep(0.02, 0.06, abs(fract(vSlat.y * 0.5) - 0.5));
  vec3 bronze = mix(vec3(0.050, 0.036, 0.034), vec3(0.150, 0.095, 0.060), slat) + hoop * vec3(0.12, 0.075, 0.045);
  bronze *= 0.45 + 0.55 * uDay;
  vec3 outer = bronze + vec3(1.0, 0.52, 0.24) * slit * uSun * 0.55;
  vec3 inner = vec3(1.0, 0.76, 0.44) * (0.15 + 0.95 * uSun) * (0.7 + 0.3 * slat);
  gl_FragColor = vec4(ioFinish(mix(inner, outer, outside)), 1.0);
  #include <colorspace_fragment>
}
`;

const IRIS_VERTEX = `
varying vec2 vPane;
varying vec3 vPoint;
void main() {
  vPane = position.xy / ${num(WINDOW_RADIUS)};
  vPoint = position + vec3(0.0, 0.0, -${num(WINDOW_DEPTH + 0.03)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vPoint, 1.0);
}
`;
const IRIS_FRAGMENT = `
${SPACE_GLSL}
${LIGHT_GLSL}
varying vec2 vPane;
varying vec3 vPoint;
void main() {
  float span = length(vPane);
  float swirl = (1.0 - span) * 0.95 + uOpen * 1.15;
  float cs = cos(swirl);
  float sn = sin(swirl);
  vec2 p = vec2(cs * vPane.x + sn * vPane.y, -sn * vPane.x + cs * vPane.y);
  float best = -9.0;
  float next = -9.0;
  float blade = 0.0;
  for (int i = 0; i < 9; i++) {
    float angle = IO_TAU * float(i) / 9.0;
    float push = dot(p, vec2(cos(angle), sin(angle)));
    if (push > best) { next = best; best = push; blade = float(i); }
    else if (push > next) next = push;
  }
  float mouth = mix(0.02, 1.04, uOpen);
  if (best < mouth) discard;
  float seam = 1.0 - smoothstep(0.004, 0.030, best - next);
  float lip = 1.0 - smoothstep(0.0, 0.035, best - mouth);
  float tilt = fract(blade * 0.618);
  vec3 day = mix(vec3(0.36, 0.57, 0.74), vec3(0.76, 0.88, 0.94), 0.35 + 0.45 * tilt + 0.2 * span);
  vec3 dark = mix(vec3(0.030, 0.050, 0.100), vec3(0.060, 0.090, 0.150), tilt);
  vec3 colour = mix(dark, day, clamp(uDay * 1.25, 0.0, 1.0) * uSun);
  colour *= 1.0 - 0.45 * seam;
  colour += vec3(0.20, 0.27, 0.32) * lip * (0.3 + 0.7 * uSun);
  vec2 night = vec2(1.0 - clamp(uDay * 1.25, 0.0, 1.0) * uSun, 0.0);
  gl_FragColor = vec4(ioFinish(mix(colour, ioAir(colour, vPoint, night), 0.35)), 1.0);
  #include <colorspace_fragment>
}
`;

const HEAVEN_VERTEX = `
varying vec2 vPane;
void main() {
  vPane = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const HEAVEN_FRAGMENT = `
${SPACE_GLSL}
varying vec2 vPane;
vec2 ioScatter(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}
float ioStars(vec2 p, float dense, float size) {
  vec2 cell = floor(p * dense);
  vec2 spot = ioScatter(cell);
  vec2 off = fract(p * dense) - 0.15 - spot * 0.7;
  float bright = fract(spot.x * 91.7 + spot.y * 37.3);
  float near = 1.0 - smoothstep(0.0, size * (0.5 + bright), length(off));
  return near * near * step(0.42, bright) * (0.4 + bright) * (0.88 + 0.12 * sin(uTime * 0.7 + bright * 60.0));
}
void main() {
  vec4 cloud = texture2D(uNoise, vPane * 0.055 + 0.2);
  vec4 grain = texture2D(uNoise, vPane * 0.15 + 0.5);
  float course = vPane.y * 0.55 - vPane.x * 0.32 - 0.3 + (cloud.r - 0.5) * 1.3;
  float river = exp(-course * course * 2.2);
  vec3 colour = mix(vec3(0.006, 0.010, 0.030), vec3(0.012, 0.032, 0.062), smoothstep(-3.0, 3.0, vPane.y));
  colour += river * (vec3(0.050, 0.070, 0.135) + vec3(0.110, 0.060, 0.090) * cloud.b) * (0.4 + 0.9 * grain.g);
  float stars = ioStars(vPane, 5.0, 0.085) + ioStars(vPane + 9.3, 9.0, 0.11) * 0.6 * (0.6 + river);
  colour += stars * mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.92, 0.84), grain.r);
  gl_FragColor = vec4(colour * (0.45 + 0.55 * uOpen), 1.0);
  #include <colorspace_fragment>
}
`;

// Collects small shapes into one buffer with a colour and a material part per vertex, because each kind
// of thing should cost a single draw however many pieces it was modelled from. — Claude Opus 5.6
class Mold {
  constructor() {
    this.points = [];
    this.normals = [];
    this.skins = [];
    this.order = [];
  }

  add(source, colour, part = 0, { move = [0, 0, 0], turned = [0, 0, 0], size = [1, 1, 1] } = {}) {
    const matrix = new T.Matrix4().compose(
      new T.Vector3(...move),
      new T.Quaternion().setFromEuler(new T.Euler(...turned)),
      new T.Vector3(...size),
    );
    const normalMatrix = new T.Matrix3().getNormalMatrix(matrix);
    const first = this.points.length / 3;
    const { position, normal } = source.attributes;
    const vector = new T.Vector3();
    for (let i = 0; i < position.count; i += 1) {
      vector.fromBufferAttribute(position, i).applyMatrix4(matrix);
      this.points.push(vector.x, vector.y, vector.z);
      const skin = typeof colour === 'function' ? colour(vector.x, vector.y, vector.z) : colour;
      this.skins.push(skin[0], skin[1], skin[2], part);
      vector.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      this.normals.push(vector.x, vector.y, vector.z);
    }
    if (source.index) {
      for (let i = 0; i < source.index.count; i += 1) this.order.push(first + source.index.getX(i));
    } else {
      for (let i = 0; i < position.count; i += 1) this.order.push(first + i);
    }
    source.dispose();
    return this;
  }

  build() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('aSkin', new T.Float32BufferAttribute(this.skins, 4));
    geometry.setIndex(this.order);
    return geometry;
  }
}

function facets(triangles, centre = [0, 0.5, 0]) {
  const points = [];
  const normals = [];
  const middle = new T.Vector3(...centre);
  for (const triangle of triangles) {
    const [a, b, c] = triangle.map((point) => new T.Vector3(...point));
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const outward = a.clone().add(b).add(c).divideScalar(3).sub(middle);
    const flipped = normal.dot(outward) < 0;
    if (flipped) normal.negate();
    for (const point of flipped ? [a, c, b] : [a, b, c]) {
      points.push(point.x, point.y, point.z);
      normals.push(normal.x, normal.y, normal.z);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  return geometry;
}
const quad = (a, b, c, d) => [[a, b, c], [a, c, d]];
const lathe = (profile, sides) => new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), sides);

function moldHouse(random) {
  const mold = new Mold();
  const cream = [0.80, 0.765, 0.680];
  mold.add(new T.BoxGeometry(1, 0.62, 0.72), (x, y) => cream.map((c) => c * (0.74 + 0.42 * y)), 0, { move: [0, 0.31, 0] });
  mold.add(facets([
    [[0.5, 0.62, -0.36], [0.5, 0.62, 0.36], [0.5, 1.03, 0]],
    [[-0.5, 0.62, -0.36], [-0.5, 0.62, 0.36], [-0.5, 1.03, 0]],
  ]), cream);
  mold.add(facets([
    ...quad([-0.57, 0.55, 0.45], [0.57, 0.55, 0.45], [0.57, 1.07, 0], [-0.57, 1.07, 0]),
    ...quad([-0.57, 0.55, -0.45], [0.57, 0.55, -0.45], [0.57, 1.07, 0], [-0.57, 1.07, 0]),
  ]), [1, 1, 1], 1);
  mold.add(new T.BoxGeometry(0.13, 0.34, 0.13), [0.62, 0.52, 0.45], 0, { move: [0.27, 1.02, 0.07] });
  const pane = (x, y, z, face, wide = 0.13, tall = 0.18) => {
    const id = random();
    mold.add(new T.PlaneGeometry(wide, tall), [id, id, id], 2, { move: [x, y, z], turned: [0, face, 0] });
  };
  for (const x of [-0.31, 0.31]) {
    pane(x, 0.36, 0.366, 0);
    pane(x, 0.36, -0.366, Math.PI);
  }
  pane(0, 0.36, -0.366, Math.PI);
  for (const side of [-1, 1]) {
    pane(side * 0.506, 0.34, 0.02, side * Math.PI / 2, 0.16, 0.2);
    pane(side * 0.506, 0.74, 0, side * Math.PI / 2, 0.1, 0.13);
  }
  mold.add(new T.PlaneGeometry(0.17, 0.32), [0.10, 0.20, 0.27], 0, { move: [0, 0.17, 0.367] });
  return mold.build();
}

function moldTower(random) {
  const mold = new Mold();
  mold.add(lathe([[0.14, 0], [0.115, 0.1], [0.095, 0.56], [0.09, 0.74], [0.13, 0.76], [0.13, 0.8], [0.085, 0.81], [0.085, 0.9]], 10),
    (x, y) => [0.82, 0.79, 0.71].map((c) => c * (0.72 + 0.3 * y)));
  mold.add(lathe([[0.145, 0.88], [0.07, 1.0], [0, 1.2]], 10), [1, 1, 1], 1);
  for (let i = 0; i < 4; i += 1) {
    const angle = i * Math.PI / 2;
    const id = random();
    mold.add(new T.PlaneGeometry(0.045, 0.09), [id, id, id], 2, { move: [Math.sin(angle) * 0.1, 0.62, Math.cos(angle) * 0.1], turned: [0, angle, 0] });
  }
  return mold.build();
}

// The tallest tower carries the seed as its lamp. It is modelled at real size, in an open lantern room,
// so it can be found by eye and brightens because night has been brought to it. — Claude Opus 5.6
function moldSeedTower(random) {
  const mold = new Mold();
  mold.add(lathe([[0.17, 0], [0.13, 0.08], [0.105, 0.5], [0.095, 0.82], [0.155, 0.85], [0.155, 0.885], [0, 0.89]], 14),
    (x, y) => [0.86, 0.83, 0.75].map((c) => c * (0.72 + 0.3 * y)));
  for (let i = 0; i < 6; i += 1) {
    const angle = i * TAU / 6;
    mold.add(new T.BoxGeometry(0.016, 0.27, 0.016), [0.70, 0.66, 0.58], 0,
      { move: [Math.sin(angle) * 0.118, 1.02, Math.cos(angle) * 0.118], turned: [0, angle, 0] });
  }
  mold.add(lathe([[0.16, 1.15], [0.155, 1.17], [0.075, 1.25], [0, 1.42]], 14), [0.20, 0.27, 0.34]);
  for (const height of [0.3, 0.56]) {
    for (let i = 0; i < 4; i += 1) {
      const angle = i * Math.PI / 2 + height;
      const id = random();
      mold.add(new T.PlaneGeometry(0.045, 0.085), [id, id, id], 2,
        { move: [Math.sin(angle) * 0.121, height, Math.cos(angle) * 0.121], turned: [0, angle, 0] });
    }
  }
  const outline = [];
  for (let i = 0; i <= 12; i += 1) {
    const t = i / 12;
    outline.push([0.058 * Math.sin(Math.PI * t ** 0.62), 0.925 + 0.19 * t]);
  }
  outline[0][0] = 0;
  outline[12][0] = 0;
  mold.add(lathe(outline, 14), [1, 0.451, 0.063], 3);
  const bronze = tone('#5b3a22');
  for (let i = 0; i < 6; i += 1) {
    const angle = i * TAU / 6 + 0.26;
    const spine = outline.filter((_, index) => index % 2 === 0).map(([radius, y]) =>
      new T.Vector3(Math.sin(angle) * (radius + 0.003), y, Math.cos(angle) * (radius + 0.003)));
    mold.add(new T.TubeGeometry(new T.CatmullRomCurve3(spine), 9, 0.0062, 4), bronze);
  }
  return mold.build();
}

function moldTree(sides, rings, trunkSides) {
  const mold = new Mold();
  const crown = new T.SphereGeometry(0.5, sides, rings);
  const point = crown.attributes.position;
  for (let i = 0; i < point.count; i += 1) {
    const x = point.getX(i);
    const y = point.getY(i);
    const z = point.getZ(i);
    const lump = 1 + 0.15 * Math.sin(x * 11 + z * 7) * Math.cos(y * 9 + x * 5);
    point.setXYZ(i, x * lump, y * lump, z * lump);
  }
  mold.add(crown, (x, y) => Array(3).fill(0.52 + 0.62 * clamp(y - 0.1, 0, 1)), 5, { move: [0, 0.62, 0], size: [1, 0.94, 1] });
  mold.add(new T.CylinderGeometry(0.05, 0.08, 0.3, trunkSides, 1, true), [0.115, 0.075, 0.050], 0, { move: [0, 0.1, 0] });
  return mold.build();
}

function moldHedge() {
  const geometry = new T.BufferGeometry();
  const points = [];
  const normals = [];
  const skins = [];
  const order = [];
  const profile = [[-1, 0, -0.92, 0.38, 0.62], [-0.7, 0.9, -0.5, 0.86, 1.1], [0.7, 0.9, 0.5, 0.86, 1.1], [1, 0, 0.92, 0.38, 0.62]];
  for (let j = 0; j < 4; j += 1) {
    for (const [x, y, nx, ny, shade] of profile) {
      points.push(x, y, j / 3);
      normals.push(nx, ny, 0);
      skins.push(shade, shade, shade, 5);
    }
  }
  for (let j = 0; j < 3; j += 1) {
    for (let i = 0; i < 3; i += 1) {
      const at = j * 4 + i;
      order.push(at, at + 1, at + 4, at + 1, at + 5, at + 4);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aSkin', new T.Float32BufferAttribute(skins, 4));
  geometry.setIndex(order);
  return geometry;
}

function moldTuft() {
  const points = [];
  const normals = [];
  const skins = [];
  const order = [];
  const blades = [[-0.42, -0.62, 0.86, -0.2], [-0.12, -0.16, 1.05, 0.25], [0.16, 0.24, 0.96, -0.25], [0.42, 0.66, 0.82, 0.2]];
  blades.forEach(([root, tip, height, depth], index) => {
    points.push(root - 0.13, 0, depth, root + 0.13, 0, depth, tip, height, depth * 1.7);
    normals.push(-0.2, 1, 0.3, 0.2, 1, 0.3, 0, 1, 0.3);
    skins.push(0.62, 0.60, 0.56, 6, 0.62, 0.60, 0.56, 6, 1.22, 1.17, 1.05, 6);
    order.push(index * 3, index * 3 + 1, index * 3 + 2);
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aSkin', new T.Float32BufferAttribute(skins, 4));
  geometry.setIndex(order);
  return geometry;
}

function moldSheep() {
  const mold = new Mold();
  mold.add(new T.SphereGeometry(0.5, 7, 4), (x, y) => [0.80, 0.76, 0.68].map((c) => c * (0.55 + 0.6 * y)), 0,
    { move: [0, 0.42, 0], size: [0.68, 0.62, 1] });
  mold.add(new T.SphereGeometry(0.5, 5, 3), [0.055, 0.050, 0.055], 0, { move: [0, 0.52, -0.56], size: [0.28, 0.32, 0.36] });
  return mold.build();
}

function moldBale() {
  const mold = new Mold();
  mold.add(new T.CylinderGeometry(0.5, 0.5, 0.9, 9, 1), (x, y) => [0.66, 0.46, 0.18].map((c) => c * (0.6 + 0.55 * y)), 0,
    { move: [0, 0.48, 0], turned: [0, 0, Math.PI / 2] });
  return mold.build();
}

function moldBoat() {
  const mold = new Mold();
  mold.add(facets([
    ...quad([-0.2, 0.2, -0.42], [0.2, 0.2, -0.42], [0.2, 0.2, 0.5], [-0.2, 0.2, 0.5]),
    ...quad([-0.2, 0.2, -0.42], [-0.2, 0.2, 0.5], [0, 0, 0.42], [0, 0, -0.42]),
    ...quad([0.2, 0.2, -0.42], [0.2, 0.2, 0.5], [0, 0, 0.42], [0, 0, -0.42]),
    [[-0.2, 0.2, -0.42], [0.2, 0.2, -0.42], [0, 0.22, -0.85]],
    [[-0.2, 0.2, -0.42], [0, 0, -0.42], [0, 0.22, -0.85]],
    [[0.2, 0.2, -0.42], [0, 0, -0.42], [0, 0.22, -0.85]],
  ], [0, 0.15, 0]), [0.24, 0.10, 0.07]);
  mold.add(facets([[[0, 0.26, 0.02], [0.13, 0.3, 0.62], [0, 1.6, 0.0]]], [-1, 0.6, 0]), [0.90, 0.87, 0.80]);
  mold.add(facets([[[0, 0.26, -0.05], [0.09, 0.3, -0.72], [0, 1.3, -0.02]]], [-1, 0.6, 0]), [0.78, 0.36, 0.28]);
  return mold.build();
}

function moldBridge() {
  const triangles = [];
  const under = [];
  const steps = 8;
  const top = (x) => 0.05 + 0.17 * (1 - x * x);
  const belly = (x) => Math.max(-0.05, 0.15 * (1 - (x / 0.8) ** 2));
  for (let i = 0; i < steps; i += 1) {
    const a = -1 + 2 * i / steps;
    const b = -1 + 2 * (i + 1) / steps;
    triangles.push(...quad([a, top(a), -0.5], [b, top(b), -0.5], [b, top(b), 0.5], [a, top(a), 0.5]));
    for (const z of [-0.5, 0.5]) under.push(...quad([a, belly(a) - 0.02, z], [b, belly(b) - 0.02, z], [b, top(b) + 0.04, z], [a, top(a) + 0.04, z]));
  }
  return new Mold()
    .add(facets(triangles, [0, -9, 0]), [0.62, 0.57, 0.48])
    .add(facets(under, [0, 0.1, 0]), [0.80, 0.76, 0.68])
    .build();
}

function moldBird() {
  const triangles = [];
  for (const side of [-1, 1]) {
    triangles.push([[side * 0.03, 0, -0.11], [side * 0.27, 0.01, -0.16], [side * 0.03, 0, 0.1]]);
    triangles.push([[side * 0.03, 0, 0.1], [side * 0.27, 0.01, -0.16], [side * 0.27, 0, 0.03]]);
    triangles.push([[side * 0.27, 0.01, -0.16], [side * 0.54, 0, 0.06], [side * 0.27, 0, 0.03]]);
    triangles.push([[0, 0.045, 0], [side * 0.045, 0, 0], [0, 0.01, -0.33]]);
    triangles.push([[0, 0.045, 0], [side * 0.045, 0, 0], [side * 0.055, 0, 0.29]]);
  }
  return new Mold().add(facets(triangles, [0, -9, 0]), (x) => {
    const shade = Math.abs(x) > 0.5 ? 0.16 : 0.92;
    return [shade, shade * 0.98, shade * 0.95];
  }).build();
}

function moldLantern() {
  return new Mold()
    .add(lathe([[0.17, -0.5], [0.24, -0.46], [0.35, -0.16], [0.37, 0.1], [0.27, 0.38], [0, 0.5]], 10), [1, 1, 1], 4)
    .build();
}

// The makers mark: a heavy ring with one gap, framing the only way to see outside.
function moldRing() {
  const mold = new Mold();
  const gap = 0.62;
  const radius = WINDOW_RADIUS + 0.17;
  const start = 2.28 + gap / 2;
  const stone = (x, y) => {
    const patina = 0.5 + 0.5 * Math.sin(x * 5.1 + y * 3.7) * Math.sin(y * 6.3 - x * 2.2);
    return [mix(0.235, 0.165, patina), mix(0.150, 0.205, patina), mix(0.095, 0.175, patina)];
  };
  mold.add(new T.TorusGeometry(radius, 0.17, 10, 84, TAU - gap), stone, 0, { turned: [0, 0, start], size: [1, 1, 1.3] });
  for (const angle of [start, start - gap]) {
    mold.add(new T.SphereGeometry(0.215, 12, 8), stone, 0, { move: [Math.cos(angle) * radius, Math.sin(angle) * radius, 0], size: [1, 1, 1.2] });
  }
  for (let i = 0; i < 18; i += 1) {
    const angle = start + 0.16 + (TAU - gap - 0.32) * i / 17;
    mold.add(new T.BoxGeometry(0.44, 0.09, 0.30), stone, 0, { move: [Math.cos(angle) * radius, Math.sin(angle) * radius, 0.12], turned: [0, 0, angle] });
  }
  mold.add(new T.SphereGeometry(0.085, 10, 8), [0.20, 0.13, 0.08], 0, { move: [0, 0, WINDOW_DEPTH - 37.1] });
  return mold.build();
}

function makeNoiseTexture(random) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const layer = new Float32Array(size * size);
  [4, 16, 8, 2].forEach((first, channel) => {
    layer.fill(0);
    let weight = 1;
    for (let octave = 0, period = first; octave < 4; octave += 1, period *= 2, weight *= 0.52) {
      const lattice = new Float32Array(period * period);
      for (let i = 0; i < lattice.length; i += 1) lattice[i] = random();
      for (let y = 0; y < size; y += 1) {
        const v = y * period / size;
        const y0 = Math.floor(v);
        const fy = v - y0;
        const ty = fy * fy * (3 - 2 * fy);
        const low = y0 % period * period;
        const high = (y0 + 1) % period * period;
        for (let x = 0; x < size; x += 1) {
          const u = x * period / size;
          const x0 = Math.floor(u);
          const fx = u - x0;
          const tx = fx * fx * (3 - 2 * fx);
          const left = x0 % period;
          const right = (x0 + 1) % period;
          layer[y * size + x] += weight * mix(
            mix(lattice[low + left], lattice[low + right], tx),
            mix(lattice[high + left], lattice[high + right], tx), ty);
        }
      }
    }
    let least = Infinity;
    let most = -Infinity;
    for (const value of layer) {
      least = Math.min(least, value);
      most = Math.max(most, value);
    }
    for (let i = 0; i < layer.length; i += 1) data[i * 4 + channel] = Math.round((layer[i] - least) / (most - least) * 255);
  });
  const texture = new T.DataTexture(data, size, size, T.RGBAFormat, T.UnsignedByteType);
  texture.wrapS = T.RepeatWrapping;
  texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

// Terrain noise is read from a solid block at the land's rolled-up position, which is why the hills meet
// themselves behind the visitor without a join. — Claude Opus 5.6
function makeTerrain(random) {
  const table = new Float32Array(4096);
  for (let i = 0; i < table.length; i += 1) table[i] = random();
  const at = (x, y, z) => table[(Math.imul(x, 1619) ^ Math.imul(y, 31337) ^ Math.imul(z, 6971)) & 4095];
  const noise = (x, y, z) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const tx = fx * fx * (3 - 2 * fx);
    const ty = fy * fy * (3 - 2 * fy);
    const tz = fz * fz * (3 - 2 * fz);
    return mix(
      mix(mix(at(ix, iy, iz), at(ix + 1, iy, iz), tx), mix(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), tx), ty),
      mix(mix(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), tx), mix(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), tx), ty), tz);
  };
  return (angle, along) => {
    const x = Math.cos(angle) * RADIUS + 40;
    const y = Math.sin(angle) * RADIUS + 40;
    const water = waterAt(angle, along);
    const swell = noise(x * 0.42, y * 0.42, along * 0.36);
    const roll = noise(x * 1.1 + 9, y * 1.1, along * 0.95);
    const calm = 1 - smooth(LAND_END - 1.0, LAND_END - 0.2, along);
    let height = -0.05 + 0.05 * smooth(-0.03, 0.13, water);
    height += smooth(0.02, 1.5, water) * (0.46 * smooth(0.18, 0.86, swell) + 0.09 * roll) * calm;
    const range = smooth(LENGTH - 2.4, LENGTH + 0.5, along) * (1 - smooth(LENGTH + 1.5, LENGTH + 2.9, along));
    if (range > 0) {
      const first = 1 - Math.abs(noise(x * 0.8, y * 0.8, along * 0.7) * 2 - 1);
      const second = 1 - Math.abs(noise(x * 1.9, y * 1.9 + 7, along * 1.6) * 2 - 1);
      const third = noise(x * 4.1, y * 4.1, along * 3.8);
      height += range * (0.18 + 1.25 * first ** 1.7 + 0.42 * second * first + 0.14 * third);
    }
    return height;
  };
}

export function create({ scene, random, glow, zonePlay = true }) {
  const between = (low, high) => low + (high - low) * random();
  scene.background = new T.Color('#04060d');

  // The camera is fixed by the host, so the country is placed round it: a little below the axis, with the
  // far window just above the middle of the strip. Floor, both walls and ceiling all stay in frame. — Claude Opus 5.6
  const valley = new T.Group();
  const heading = new T.Vector3(-0.02, 0.009, -1);
  valley.position.set(-0.5 + heading.x * 3, 1.45 + heading.y * 3, 5);
  valley.lookAt(valley.position.clone().sub(heading));
  valley.updateMatrixWorld(true);
  const intoValley = valley.matrixWorld.clone().invert();
  scene.add(valley);

  const heightAt = makeTerrain(random);
  const slopeAt = (angle, along) => {
    const step = 0.15;
    return [
      (heightAt(angle + step / RADIUS, along) - heightAt(angle - step / RADIUS, along)) / (2 * step),
      (heightAt(angle, along + step) - heightAt(angle, along - step)) / (2 * step),
    ];
  };

  const fieldData = new Uint8Array(CELLS_AROUND * CELLS_ALONG * 4);
  for (let i = 0; i < fieldData.length; i += 4) {
    fieldData[i] = Math.floor(random() * 256);
    fieldData[i + 1] = Math.floor(random() * 256);
    fieldData[i + 2] = Math.floor(random() * 256);
    fieldData[i + 3] = Math.floor(random() * 256);
  }
  const fieldTexture = new T.DataTexture(fieldData, CELLS_AROUND, CELLS_ALONG, T.RGBAFormat, T.UnsignedByteType);
  fieldTexture.needsUpdate = true;
  const plotAt = (i, j) => (clamp(j, 0, CELLS_ALONG - 1) * CELLS_AROUND + (i % CELLS_AROUND + CELLS_AROUND) % CELLS_AROUND) * 4;
  const siteX = (i, j) => (i + 0.5 + (fieldData[plotAt(i, j)] / 255 - 0.5) * CELL_JITTER) * CELL_WIDTH;
  const siteY = (i, j) => (j + 0.5 + (fieldData[plotAt(i, j) + 1] / 255 - 0.5) * CELL_JITTER) * CELL_LENGTH;
  const plotKind = (i, j) => fieldData[plotAt(i, j) + 2] / 255;
  const xToAngle = (x) => x / RADIUS - Math.PI;

  const seasonData = new Uint8Array(CELLS_AROUND * CELLS_ALONG * 4);
  const seasonTexture = new T.DataTexture(seasonData, CELLS_AROUND, CELLS_ALONG, T.RGBAFormat, T.UnsignedByteType);
  seasonTexture.wrapS = T.RepeatWrapping;
  seasonTexture.magFilter = T.LinearFilter;
  seasonTexture.minFilter = T.LinearFilter;

  const nightBand = new Float32Array(NIGHT_SLICES * 2);
  const cloudData = new Float32Array(CLOUDS * 4);
  const cloudShadow = new Float32Array(CLOUDS * 2);
  const touchData = new Float32Array(TOUCHES * 4);
  const replyData = new Float32Array(FLEET);
  const uniforms = {
    uTime: { value: 0 },
    uSpin: { value: 0 },
    uCloudSpin: { value: 0 },
    uShear: { value: 0 },
    uSlosh: { value: 0 },
    uDay: { value: 0.8 },
    uSun: { value: 1 },
    uOpen: { value: 0.12 },
    uSeed: { value: 0 },
    uNight: { value: nightBand },
    uEye: { value: new T.Vector3(0.5, -1.45, 3) },
    uSeason: { value: seasonTexture },
    uField: { value: fieldTexture },
    uNoise: { value: makeNoiseTexture(random) },
    uCloud: { value: cloudData },
    uCloudShadow: { value: cloudShadow },
    uTouch: { value: touchData },
    uBell: { value: new T.Vector4(0, 0, 0, 0) },
    uReply: { value: replyData },
  };

  const material = (vertexShader, fragmentShader, options = {}) =>
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: T.DoubleSide, ...options });
  const rooted = (kind) => material(ROOTED_VERTEX, OBJECT_FRAGMENT, { defines: { KIND: kind } });
  const loose = (kind) => material(LOOSE_VERTEX, OBJECT_FRAGMENT, { defines: { KIND: kind } });
  const show = (geometry, paint, order = 0) => {
    const mesh = new T.Mesh(geometry, paint);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    valley.add(mesh);
    return mesh;
  };
  const swarm = (base, arrays, count) => {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setIndex(base.index);
    for (const name of Object.keys(base.attributes)) geometry.setAttribute(name, base.attributes[name]);
    for (const [name, values] of Object.entries(arrays)) {
      geometry.setAttribute(name, values.isBufferAttribute ? values : new T.InstancedBufferAttribute(values, 4));
    }
    geometry.instanceCount = count;
    return geometry;
  };
  const plant = (base, records, kind) => {
    if (!records.length) return null;
    const arrays = { iPlace: 'place', iSize: 'size', iTint: 'tint', iMore: 'more' };
    for (const [name, field] of Object.entries(arrays)) {
      const values = new Float32Array(records.length * 4);
      records.forEach((record, index) => values.set(record[field] || [0, 0, 0, 0], index * 4));
      arrays[name] = values;
    }
    return show(swarm(base, arrays, records.length), rooted(kind));
  };
  const card = new T.PlaneGeometry(2, 2);

  // Villages come first, because fields, trees and lamplight all make room for them.
  const villages = [
    [-0.66, 13.5, 13], [0.62, 15.0, 13], [0.55, 24.0, 12], [-0.46, 22.0, 12], [-0.30, 30.5, 10], [1.36, 13.0, 12],
    [1.55, 27.0, 11], [-1.52, 23.5, 12], [-1.62, 10.5, 10], [2.02, 18.5, 12], [3.04, 19.5, 12], [-2.80, 27.0, 11],
    [-2.60, 15.5, 11], [2.42, 29.5, 10], [0.98, 32.0, 9], [-1.12, 30.5, 9],
  ].map(([angle, along, houses], index) => {
    for (let tries = 0; tries < 24 && waterAt(angle, along) < 0.8; tries += 1) {
      angle += waterAt(angle + 0.05, along) > waterAt(angle - 0.05, along) ? 0.05 : -0.05;
    }
    const grand = index === 0;
    return { angle, along, houses, grand, tall: grand ? 1.02 : between(0.52, 0.72), dark: 0, sent: false, wait: between(4, 9) };
  });
  const villageSpan = (angle, along) => {
    let nearest = 99;
    for (const village of villages) {
      nearest = Math.min(nearest, Math.hypot(turn(angle - village.angle) * RADIUS, along - village.along));
    }
    return nearest;
  };

  function buildLand() {
    const columns = 192;
    const lines = [];
    for (let j = 0; j <= 92; j += 1) {
      const t = j / 92;
      lines.push(35.5 * (0.55 * t + 0.45 * t * t));
    }
    for (let j = 1; j <= 46; j += 1) lines.push(35.5 + (LAND_END - 35.5) * j / 46);
    const wide = columns + 1;
    const heights = new Float32Array(wide * lines.length);
    lines.forEach((along, j) => {
      for (let i = 0; i < columns; i += 1) heights[j * wide + i] = heightAt(i / columns * TAU - Math.PI, along);
      heights[j * wide + columns] = heights[j * wide];
    });
    const position = new Float32Array(heights.length * 3);
    const slope = new Float32Array(heights.length * 2);
    const trait = new Float32Array(heights.length * 2);
    lines.forEach((along, j) => {
      const bend = clamp((along - LENGTH) / BEND, 0, BENT);
      const width = (RADIUS - BEND * (1 - Math.cos(bend))) * TAU / columns;
      const before = Math.max(0, j - 1);
      const after = Math.min(lines.length - 1, j + 1);
      for (let i = 0; i <= columns; i += 1) {
        const at = j * wide + i;
        const angle = i / columns * TAU - Math.PI;
        const left = j * wide + (i + columns - 1) % columns;
        const right = j * wide + (i + 1) % columns;
        position.set([angle, along, heights[at]], at * 3);
        slope[at * 2] = (heights[right] - heights[left]) / (2 * width);
        slope[at * 2 + 1] = (heights[after * wide + i] - heights[before * wide + i]) / (lines[after] - lines[before]);
        trait[at * 2] = Math.exp(-((villageSpan(angle, along) / 0.8) ** 2));
        for (const lake of LAKES) {
          const x = turn(angle - lake.angle) * RADIUS / lake.wide;
          const y = (along - lake.along) / lake.long;
          trait[at * 2 + 1] += clamp(x, -1, 1) * (1 - smooth(0.85, 1.15, Math.hypot(x, y)));
        }
      }
    });
    const order = [];
    for (let j = 0; j < lines.length - 1; j += 1) {
      for (let i = 0; i < columns; i += 1) {
        const at = j * wide + i;
        order.push(at, at + 1, at + wide, at + 1, at + wide + 1, at + wide);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(position, 3));
    geometry.setAttribute('aSlope', new T.BufferAttribute(slope, 2));
    geometry.setAttribute('aTrait', new T.BufferAttribute(trait, 2));
    geometry.setIndex(order);
    show(geometry, material(LAND_VERTEX, LAND_FRAGMENT));
  }

  const patches = [];
  const groundPatch = (angle, along, height, wide, strength) => {
    if (along < 25) patches.push({ place: [angle, along, height + 0.016, strength], size: [wide, wide, ...slopeAt(angle, along)] });
  };

  function buildVillages() {
    const roofs = ['#a9523b', '#b8674a', '#8f4438', '#6e6f7d', '#9c5a4a'].map(tone);
    const houses = [];
    const towers = [];
    const seedTower = [];
    for (const village of villages) {
      const far = 1 + 0.3 * smooth(16, 32, village.along);
      village.height = heightAt(village.angle, village.along);
      const heart = {
        place: [village.angle, village.along, village.height - 0.02, between(0, 6)],
        tint: [...roofs[Math.floor(random() * 5)], random()],
      };
      if (village.grand) seedTower.push({ ...heart, size: [1, 1, 1, 0] });
      else towers.push({ ...heart, size: [0.95 * far, village.tall * far, 0.95 * far, 0] });
      groundPatch(village.angle, village.along, village.height, 0.27, 0.7);
      const twist = between(0, 6);
      for (let k = 0; k < village.houses; k += 1) {
        const swing = twist + k * 2.39996;
        const reach = (0.16 + 0.158 * Math.sqrt(k + 1.4)) * far;
        const angle = village.angle + (Math.cos(swing) * reach + between(-0.03, 0.03)) / RADIUS;
        const along = village.along + Math.sin(swing) * reach + between(-0.03, 0.03);
        if (waterAt(angle, along) < 0.16) continue;
        const height = heightAt(angle, along);
        const size = between(0.17, 0.235) * far;
        houses.push({
          place: [angle, along, height - 0.018, -swing + (random() < 0.35 ? Math.PI / 2 : 0) + between(-0.2, 0.2)],
          size: [size * between(0.95, 1.3), size * between(0.9, 1.15), size, 0],
          tint: [...roofs[Math.floor(random() * 5)], random()],
        });
        groundPatch(angle, along, height, size * 1.15, 0.62);
      }
    }
    plant(moldHouse(random), houses, 0);
    plant(moldTower(random), towers, 0);
    plant(moldSeedTower(random), seedTower, 0);
  }

  // Hedges are walked along the true borders between neighbouring plots, using the same scattered points
  // the ground shader reads, so the bushes stand exactly on the painted boundaries. — Claude Opus 5.6
  function plotOutline(i, j) {
    const x = siteX(i, j);
    const y = siteY(i, j);
    let outline = [[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]].map(([px, py]) => ({ x: px, y: py, next: null }));
    for (let dj = -2; dj <= 2; dj += 1) {
      for (let di = -2; di <= 2; di += 1) {
        if (!di && !dj) continue;
        const ox = siteX(i + di, j + dj) - x;
        const oy = siteY(i + di, j + dj) - y;
        const limit = (ox * ox + oy * oy) / 2;
        const kept = [];
        for (let k = 0; k < outline.length; k += 1) {
          const p = outline[k];
          const q = outline[(k + 1) % outline.length];
          const dp = p.x * ox + p.y * oy - limit;
          const dq = q.x * ox + q.y * oy - limit;
          if (dp <= 0) kept.push(p);
          if ((dp <= 0) !== (dq <= 0)) {
            const t = dp / (dp - dq);
            kept.push({ x: mix(p.x, q.x, t), y: mix(p.y, q.y, t), next: dp <= 0 ? [di, dj] : p.next });
          }
        }
        outline = kept;
      }
    }
    return outline;
  }

  const nearTrees = [];
  const farTrees = [];
  const leaf = [[0.075, 0.170, 0.040], [0.110, 0.215, 0.045], [0.060, 0.140, 0.052], [0.165, 0.230, 0.050], [0.235, 0.190, 0.045]];
  function growTree(angle, along, shape = 'round') {
    if (waterAt(angle, along) < 0.07 || along < 4) return;
    const close = along < 15.5;
    const row = close ? nearTrees : farTrees;
    if (row.length >= (close ? 240 : 840)) return;
    const height = heightAt(angle, along);
    const bulk = between(0.8, 1.25) * (1 + 0.25 * smooth(15, 34, along));
    const width = (shape === 'round' ? 0.21 : shape === 'poplar' ? 0.095 : 0.14) * bulk;
    const tall = (shape === 'round' ? 0.25 : shape === 'poplar' ? 0.40 : 0.34) * bulk;
    const tint = shape === 'conifer' ? [0.040, 0.100, 0.055] : leaf[Math.floor(random() * leaf.length)];
    row.push({ place: [angle, along, height - 0.015, between(0, 6)], size: [width, tall, width, 0], tint: [...tint, random()] });
    groundPatch(angle, along, height, width * 0.85, 0.5);
  }

  function buildFarmland() {
    const hedges = [];
    const tufts = [];
    const bales = [];
    const sheep = [];
    const boats = [];
    const bridges = [];

    for (const river of RIVERS) {
      for (let along = 5.5; along < 34; along += 0.62) {
        if (random() < 0.38) continue;
        const lean = riverLean(river, along);
        const bank = (riverReach(river, along) + between(0.13, 0.34)) * Math.sqrt(1 + lean * lean) / RADIUS;
        growTree(turn(riverAngle(river, along) + (random() < 0.5 ? bank : -bank)), along, random() < 0.55 ? 'poplar' : 'round');
      }
    }
    for (const village of villages) {
      for (let k = 0; k < 5; k += 1) {
        const swing = between(0, TAU);
        const reach = between(0.55, 1.0);
        growTree(village.angle + Math.cos(swing) * reach / RADIUS, village.along + Math.sin(swing) * reach);
      }
    }
    for (let k = 0; k < 180; k += 1) growTree(between(-Math.PI, Math.PI), between(33.2, 37.9), 'conifer');

    for (let j = 3; j < 21; j += 1) {
      for (let i = 0; i < CELLS_AROUND; i += 1) {
        const x = siteX(i, j);
        const y = siteY(i, j);
        const outline = plotOutline(i, j);
        for (let k = 0; k < outline.length; k += 1) {
          const from = outline[k];
          const to = outline[(k + 1) % outline.length];
          if (!from.next || from.next[1] < 0 || (from.next[1] === 0 && from.next[0] < 0)) continue;
          const long = Math.hypot(to.x - from.x, to.y - from.y);
          if (long < 0.24) continue;
          const spots = [0.04, 0.5, 0.96].map((t) => [xToAngle(x + mix(from.x, to.x, t)), y + mix(from.y, to.y, t)]);
          if (spots.some(([angle, along]) => waterAt(angle, along) < 0.09)) continue;
          if (villageSpan(...spots[1]) < 0.85) continue;
          if (random() < 0.30) {
            growTree(...spots[1]);
            continue;
          }
          const [start, middle, end] = spots.map(([angle, along]) => heightAt(angle, along) - 0.016);
          const green = leaf[Math.floor(random() * 3)];
          hedges.push({
            place: [...spots[0], start, between(0.028, 0.045)],
            size: [...spots[2], end, middle],
            tint: [...green, random()],
            more: [between(0.062, 0.105), 0, 0, 0],
          });
        }
      }
    }

    const woods = [];
    const wheat = [];
    const pasture = [];
    for (let j = 4; j < 30; j += 1) {
      for (let i = 0; i < CELLS_AROUND; i += 1) {
        const kind = plotKind(i, j);
        const angle = xToAngle(siteX(i, j));
        const along = siteY(i, j);
        if (villageSpan(angle, along) < 1.0 || waterAt(angle, along) < 0.25) continue;
        if (kind >= 0.86) woods.push([i, j]);
        else if (kind < 0.6) wheat.push([i, j]);
        else if (kind < 0.8 && along > 7 && along < 23) pasture.push([i, j]);
      }
    }
    const shuffle = (list) => {
      for (let i = list.length - 1; i > 0; i -= 1) {
        const other = Math.floor(random() * (i + 1));
        [list[i], list[other]] = [list[other], list[i]];
      }
      return list;
    };
    for (const [i, j] of shuffle(woods)) {
      for (let k = 0; k < 8; k += 1) {
        growTree(xToAngle(siteX(i, j) + between(-0.42, 0.42)), siteY(i, j) + between(-0.42, 0.42), random() < 0.25 ? 'conifer' : 'round');
      }
    }

    // Crop tufts stand only where they are large enough to see. Beyond that the ground shader carries the
    // same rows and the same colours, so the change of detail has no visible border. — Claude Opus 5.6
    const nearWheat = wheat.filter(([, j]) => j <= 15);
    for (let tries = 0; tries < 26000 && tufts.length < 4300 && nearWheat.length; tries += 1) {
      const [i, j] = nearWheat[Math.floor(random() * nearWheat.length)];
      const lie = fieldData[plotAt(i, j) + 3] / 255 * Math.PI;
      const line = Math.floor(between(-5, 6));
      const step = between(-0.62, 0.62);
      const dx = Math.cos(lie) * step - Math.sin(lie) * line * ROW_PITCH;
      const dy = Math.sin(lie) * step + Math.cos(lie) * line * ROW_PITCH;
      let border = 9;
      for (let dj = -1; dj <= 1; dj += 1) {
        for (let di = -1; di <= 1; di += 1) {
          if (!di && !dj) continue;
          const ox = siteX(i + di, j + dj) - siteX(i, j);
          const oy = siteY(i + di, j + dj) - siteY(i, j);
          border = Math.min(border, ((ox * ox + oy * oy) / 2 - dx * ox - dy * oy) / Math.hypot(ox, oy));
        }
      }
      if (border < 0.085) continue;
      const angle = xToAngle(siteX(i, j) + dx);
      const along = siteY(i, j) + dy;
      if (waterAt(angle, along) < 0.14 || villageSpan(angle, along) < 0.85) continue;
      tufts.push({
        place: [angle, along, heightAt(angle, along) - 0.008, lie + (random() < 0.5 ? Math.PI : 0) + between(-0.12, 0.12)],
        size: [between(0.10, 0.145), between(0.070, 0.105), 0.10, 0],
        tint: [1, 1, 1, random()],
        more: [i, j, Math.floor((line + 0.01) / 3) * MOWN_STRIP, 0],
      });
    }
    for (const [i, j] of shuffle(wheat.filter(([, line]) => line > 5 && line < 23)).slice(0, 34)) {
      for (let k = 0; k < 2; k += 1) {
        const angle = xToAngle(siteX(i, j) + between(-0.28, 0.28));
        const along = siteY(i, j) + between(-0.28, 0.28);
        bales.push({ place: [angle, along, heightAt(angle, along), between(0, 6)], size: [0.095, 0.095, 0.095, 0], tint: [1, 1, 1, random()], more: [i, j, 0, 0] });
      }
    }
    for (const [i, j] of shuffle(pasture).slice(0, 9)) {
      const centre = xToAngle(siteX(i, j));
      const middle = siteY(i, j);
      for (let k = 0; k < 9; k += 1) {
        const angle = centre + between(-0.34, 0.34) / RADIUS;
        const along = middle + between(-0.34, 0.34);
        const closeAngle = centre + Math.cos(k * 2.4) * 0.036 * Math.sqrt(k) / RADIUS;
        const closeAlong = middle + Math.sin(k * 2.4) * 0.05 * Math.sqrt(k);
        sheep.push({
          place: [angle, along, heightAt(angle, along), between(0, 6)],
          size: [0.085, 0.085, 0.085, 0],
          tint: [1, 1, 1, random()],
          more: [closeAngle, closeAlong, heightAt(closeAngle, closeAlong), 0],
        });
      }
    }
    for (const lake of LAKES) {
      for (const side of [-0.35, 0.3]) {
        boats.push({
          place: [lake.angle + side * lake.wide / RADIUS, lake.along + side * lake.long * 0.9, -0.055, between(-0.5, 0.5)],
          size: [0.17, 0.17, 0.17, 0],
          tint: [1, 1, 1, random()],
        });
      }
    }
    for (const [which, along] of [[0, 10.5], [0, 18], [0, 25.5], [1, 20], [2, 15]]) {
      const river = RIVERS[which];
      const lean = riverLean(river, along);
      bridges.push({
        place: [riverAngle(river, along), along, -0.02, Math.atan2(-lean, 1)],
        size: [riverReach(river, along) + 0.17, 0.9, 0.16, 0],
        tint: [1, 1, 1, random()],
      });
    }

    plant(moldHedge(), hedges, 6);
    plant(moldTuft(), tufts, 2);
    plant(moldTree(8, 5, 4), nearTrees, 1);
    plant(moldTree(6, 3, 3), farTrees, 1);
    plant(moldBale(), bales, 4);
    plant(moldSheep(), sheep, 3);
    plant(moldBoat(), boats, 5);
    plant(moldBridge(), bridges, 0);

    const places = new Float32Array(patches.length * 4);
    const sizes = new Float32Array(patches.length * 4);
    patches.forEach((patch, index) => {
      places.set(patch.place, index * 4);
      sizes.set(patch.size, index * 4);
    });
    const flat = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    show(swarm(flat, { iPlace: places, iSize: sizes }, patches.length), material(PATCH_VERTEX, PATCH_FRAGMENT, {
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), 1);
  }

  const clouds = [
    [0.35, 17, 1.25, 0.75], [-0.95, 19, 1.5, 1.0], [0.88, 15.5, 1.7, 0.85], [1.70, 24, 1.6, 1.1], [2.70, 20, 1.5, 1.0], [-2.30, 17, 1.4, 0.95],
    [-1.60, 28, 1.5, 1.2], [3.30, 30, 1.6, 1.2], [0.20, 31, 1.9, 1.1], [-2.90, 25, 1.5, 1.0], [-1.28, 9, 2.0, 0.6],
  ].map(([angle, along, height, size]) => ({ angle, along, height, size, drift: between(-0.004, 0.006) }));

  function buildWeather() {
    const puffs = [];
    clouds.forEach((cloud, which) => {
      const count = which ? 10 : 7;
      for (let k = 0; k < count; k += 1) {
        const x = mix(-0.85, 0.85, (k + 0.5) / count) + between(-0.1, 0.1);
        const crown = 1 - Math.abs(x) * 0.75;
        puffs.push({
          far: which ? cloud.along : 0,
          puff: [x, between(-0.32, 0.32), between(-0.04, 0.30) * crown, between(0.30, 0.40) * (0.55 + 0.6 * crown)],
          who: [which, random(), 1.32, 0.80],
        });
      }
    });
    for (const river of RIVERS) {
      for (let along = 7; along < 31; along += 0.8) {
        const angle = riverAngle(river, along) + between(-0.05, 0.05);
        puffs.push({ far: along, puff: [angle, along, 0.07, between(0.32, 0.50)], who: [-1, random(), 1.35, 0.36] });
      }
    }
    for (const lake of LAKES) {
      for (let k = 0; k < 6; k += 1) {
        const along = lake.along + between(-0.8, 0.8) * lake.long;
        puffs.push({ far: along, puff: [lake.angle + between(-0.7, 0.7) * lake.wide / RADIUS, along, 0.08, between(0.42, 0.60)], who: [-1, random(), 1.4, 0.36] });
      }
    }
    puffs.sort((one, two) => two.far - one.far);
    const puffData = new Float32Array(puffs.length * 4);
    const whoData = new Float32Array(puffs.length * 4);
    puffs.forEach((entry, index) => {
      puffData.set(entry.puff, index * 4);
      whoData.set(entry.who, index * 4);
    });
    const veil = { transparent: true, depthWrite: false };
    show(swarm(card, { iPuff: puffData, iWho: whoData }, puffs.length), material(PUFF_VERTEX, PUFF_FRAGMENT, veil), 5);

    const wispPuff = new Float32Array([
      -1.05, 4.4, 1.95, 0, 0.75, 3.8, 2.05, 0, 2.55, 5.2, 1.3, 0, -2.45, 4.6, 1.2, 0, -0.1, 3.4, 1.85, 0, 1.65, 5.6, 1.15, 0,
    ]);
    const wispWho = new Float32Array([
      1.9, 0.62, 0.1, 0.7, 1.7, 0.50, 0.6, 0.2, 2.0, 0.70, 0.35, 0.9, 1.8, 0.62, 0.85, 0.45, 1.6, 0.44, 0.25, 0.55, 1.7, 0.6, 0.72, 0.05,
    ]);
    show(swarm(card, { iPuff: wispPuff, iWho: wispWho }, 6), material(WISP_VERTEX, WISP_FRAGMENT, veil), 8);
  }

  function gridStrip(columns, rows, map) {
    const points = [];
    const order = [];
    for (let j = 0; j <= rows; j += 1) {
      for (let i = 0; i <= columns; i += 1) points.push(...map(i / columns, j / rows));
    }
    for (let j = 0; j < rows; j += 1) {
      for (let i = 0; i < columns; i += 1) {
        const at = j * (columns + 1) + i;
        order.push(at, at + 1, at + columns + 1, at + 1, at + columns + 2, at + columns + 1);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geometry.setIndex(order);
    return geometry;
  }

  function buildSunAndWindow() {
    show(gridStrip(8, 24, (u, v) => [Math.sin(u * TAU) * 0.024, -Math.cos(u * TAU) * 0.024, 2 - 39.1 * v]), material(THREAD_VERTEX, THREAD_FRAGMENT));
    show(gridStrip(24, 44, (u, v) => [u, -1.5 + 38.4 * v, 0]), material(FAN_VERTEX, FAN_FRAGMENT));
    show(gridStrip(4, 40, (u, v) => [u * 2 - 1, 37 * v, 0]), material(RIBBON_VERTEX, RIBBON_FRAGMENT, {
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }), 4);

    show(new T.CircleGeometry(WINDOW_RADIUS + 0.12, 72), material(IRIS_VERTEX, IRIS_FRAGMENT));
    const steady = {
      iPos: new Float32Array([0, 0, -WINDOW_DEPTH + 0.06, 1]),
      iFwd: new Float32Array([0, 0, -1, 0]),
      iUp: new Float32Array([0, 1, 0, 1]),
      iTint: new Float32Array([1, 1, 1, 0]),
    };
    show(swarm(moldRing(), steady, 1), loose(12));

    const heaven = new T.PlaneGeometry(9, 9);
    heaven.translate(-0.1, 0.3, -53.8);
    show(heaven, material(HEAVEN_VERTEX, HEAVEN_FRAGMENT));

    // Neighbouring countries, hung where the open window can see them. x, y, distance, radius, length, axis.
    const fleet = [
      [-0.78, 0.72, 47.0, 0.31, 8.2, 0.92, 0.36, -0.22], [1.25, 1.35, 48.5, 0.17, 8.0, 0.72, -0.62, 0.3], [1.10, -0.80, 49.5, 0.19, 8.4, 0.96, 0.2, 0.2],
      [-1.55, -0.55, 50.5, 0.135, 7.6, 0.5, 0.82, 0.2], [0.10, -1.55, 51.5, 0.12, 7.4, 1, 0.12, 0], [0.42, 2.10, 51.5, 0.105, 7.4, 0.82, 0.5, 0],
      [-1.05, 2.05, 52.0, 0.09, 7.2, 0.25, 0.97, 0],
    ];
    const pos = new Float32Array(FLEET * 4);
    const fwd = new Float32Array(FLEET * 4);
    const up = new Float32Array(FLEET * 4);
    const tint = new Float32Array(FLEET * 4);
    fleet.forEach(([x, y, depth, radius, length, ax, ay, az], index) => {
      pos.set([x, y, -depth, radius], index * 4);
      fwd.set([ax, ay, az, 0], index * 4);
      up.set([-ay, ax, 0.31, length], index * 4);
      tint.set([1, 1, 1, index], index * 4);
    });
    const hull = new Mold().add(new T.CylinderGeometry(1, 1, 1, 18, 1), [1, 1, 1], 0, { turned: [Math.PI / 2, 0, 0] }).build();
    show(swarm(hull, { iPos: pos, iFwd: fwd, iUp: up, iTint: tint }, FLEET), loose(13));
  }

  const live = (length) => {
    const attribute = new T.InstancedBufferAttribute(new Float32Array(length * 4), 4);
    attribute.setUsage(T.DynamicDrawUsage);
    return attribute;
  };

  const flocks = [
    { angle: 0.44, along: 11.5 }, { angle: -0.34, along: 17 }, { angle: 1.75, along: 14.5 }, { angle: 0, along: 14, soaring: true },
  ].map((flock) => ({ soaring: false, ...flock, toAngle: flock.angle, toAlong: flock.along, flight: -1, wait: between(0.5, 1.6), rest: between(9, 26), hop: false, bowX: 0, bowY: 0, scare: 0, phase: between(0, 6) }));
  const birdCount = flocks.length * BIRDS_PER_FLOCK;
  const birds = Array.from({ length: birdCount }, (_, index) => {
    const swing = index * 2.39996;
    const reach = 0.11 * Math.sqrt(index % BIRDS_PER_FLOCK + 0.5);
    return { dx: Math.cos(swing) * reach, ds: Math.sin(swing) * reach * 1.5, delay: between(0, 2.3), beat: between(0, 6), yaw: between(0, 6), from: 0, to: 0 };
  });
  const birdPos = live(birdCount);
  const birdFwd = live(birdCount);
  const birdUp = live(birdCount);
  const birdTint = live(birdCount);
  birdTint.array.fill(1);

  const lanternPos = live(LANTERNS);
  const lanternFwd = live(LANTERNS);
  const lanternUp = live(LANTERNS);
  const lanternTint = live(LANTERNS);
  const lanterns = Array.from({ length: LANTERNS }, (_, index) => {
    lanternPos.array.set([0, 0, -20, 0], index * 4);
    lanternFwd.array.set([0, 0, -1, 0], index * 4);
    lanternUp.array.set([0, 1, 0, 0], index * 4);
    lanternTint.array.set([1, 1, 1, random()], index * 4);
    return { alive: false, angle: 0, along: 20, radius: 1, restAlong: 20, restRadius: 0.6, age: 0, size: 0.2, drift: 0, fade: 1, phase: random() * 6, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, foreign: false };
  });

  function buildFliers() {
    show(swarm(moldBird(), { iPos: birdPos, iFwd: birdFwd, iUp: birdUp, iTint: birdTint }, birdCount), loose(10));
    show(swarm(moldLantern(), { iPos: lanternPos, iFwd: lanternFwd, iUp: lanternUp, iTint: lanternTint }, LANTERNS), loose(11));
    show(swarm(card, { iPos: lanternPos, iTint: lanternTint }, LANTERNS), material(HALO_VERTEX, HALO_FRAGMENT, {
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }), 6);
  }

  buildLand();
  buildVillages();
  buildFarmland();
  buildWeather();
  buildSunAndWindow();
  buildFliers();

  const seedLight = glow('#ffb347', 0.62, 0.3);
  seedLight.renderOrder = 7;
  valley.add(seedLight);

  const night = {
    low: new Float32Array(NIGHT_SLICES),
    high: new Float32Array(NIGHT_SLICES),
    lead: new Int8Array(NIGHT_SLICES).fill(1),
    fetching: new Uint8Array(NIGHT_SLICES),
    way: 1,
    quiet: 9,
    cover: 0.2,
  };
  for (let i = 0; i < NIGHT_SLICES; i += 1) {
    night.low[i] = 1.72 + 0.035 * i;
    night.high[i] = night.low[i] + NIGHT_REST + 0.1;
  }
  const great = { on: false, dawn: false, age: 0, count: 0, sun: 1, open: 0.12, sent: 0 };
  const spin = { angle: 0, velocity: 0.006, rest: 0.006, push: 0, cloudAngle: 0, cloudVelocity: 0.006, slosh: 0, sloshVelocity: 0 };
  const hand = { angle: 0, along: 17, land: 0, speed: 0, omega: 0, vx: 0, still: 0, seen: false, x: 0, y: 0 };
  const press = { on: false, dragging: false, time: 0, travel: 0, startX: 0, startY: 0, turned: 0, previous: 0 };
  const eye = new T.Vector3();
  const ray = new T.Vector3();
  const point = new T.Vector3();
  const from = new T.Vector3();
  const to = new T.Vector3();
  let touchNext = 0;
  let lanternNext = FLEET;
  let lanternPause = 3;
  let seasonClock = 0;
  let clock = 0;

  function writeNight() {
    let total = 0;
    for (let i = 0; i < NIGHT_SLICES; i += 1) {
      const width = night.high[i] - night.low[i];
      total += Math.min(width, TAU);
      nightBand[i * 2] = (night.low[i] + night.high[i]) / 2;
      nightBand[i * 2 + 1] = width / 2 + smooth(TAU - 0.7, TAU, width) * (NIGHT_SOFT + 0.03);
    }
    night.cover = total / NIGHT_SLICES / TAU;
  }

  function nightAt(angle, along) {
    const x = clamp(along / LAND_END, 0, 1) * (NIGHT_SLICES - 1);
    const slice = Math.min(NIGHT_SLICES - 2, Math.floor(x));
    const middle = mix(nightBand[slice * 2], nightBand[slice * 2 + 2], x - slice);
    const reach = mix(nightBand[slice * 2 + 1], nightBand[slice * 2 + 3], x - slice);
    return 1 - smooth(reach - NIGHT_SOFT, reach + NIGHT_SOFT, Math.abs(turn(angle - middle)));
  }
  writeNight();

  // The opening scene is dressed as though night had already been going round for a while: snow and new
  // green trail behind it, ripe wheat waits ahead. The law is on show before anyone touches it. — Claude Opus 5.6
  const plots = Array.from({ length: CELLS_AROUND * CELLS_ALONG }, (_, index) => {
    const angle = ((index % CELLS_AROUND + 0.5) / CELLS_AROUND - 0.5) * TAU;
    const along = (Math.floor(index / CELLS_AROUND) + 0.5) * CELL_LENGTH;
    const slice = Math.round(clamp(along / LAND_END, 0, 1) * (NIGHT_SLICES - 1));
    const width = night.high[slice] - night.low[slice];
    let behind = (night.low[slice] - angle) % TAU;
    if (behind < 0) behind += TAU;
    const inside = behind > TAU - width;
    const age = behind / (TAU - width);
    let growth = 0.50 + 0.21 * random();
    let frost = 0;
    if (inside) {
      growth = 0.93;
      frost = clamp(1.1 - (TAU - behind) / width, 0, 1) * 0.95;
    } else if (age < 0.09) {
      growth = 0.93 + age * 0.7;
      frost = 0.75 * (1 - age / 0.09);
    } else if (age < 0.24) {
      growth = (age - 0.09) / 0.15 * 0.46 + between(-0.03, 0.05);
    }
    return { angle, along, frost, growth: (growth + 1) % 1, dusk: inside ? 1 : 0, mist: inside ? 0.5 : 0, pace: between(0.7, 1.45) };
  });

  // Ring different village bells to pass a harvest lantern between them. Three bells close
  // the circuit. Work in land coordinates so even a spinning ceiling keeps its own crops. — GPT-6.3 Astra
  function makeRelay() {
    const group = new T.Group();
    group.name = 'Village lantern relay';
    valley.add(group);
    const stops = [], intervals = 32;
    const track = new T.BufferAttribute(new Float32Array((3 * intervals + 1) * 3), 3);
    const geometry = new T.BufferGeometry().setAttribute('position', track);
    const thread = new T.Line(geometry, new T.LineBasicMaterial({ color: '#ffcb75', transparent: true, depthWrite: false }));
    thread.frustumCulled = false;
    const beacon = glow('#ffb543', 1.0), next = glow('#ffe7a4', 0.8);
    const lamp = new T.Mesh(new T.OctahedronGeometry(0.115), new T.MeshBasicMaterial({ color: '#fff4bf' }));
    group.add(thread, beacon, next, lamp);
    const guide = new T.Mesh(new T.TorusGeometry(0.18, 0.016, 5, 24),
      new T.MeshBasicMaterial({ color: '#ffe6a0', transparent: true, depthWrite: false }));
    group.add(guide);
    const visited = new Float32Array(plots.length).fill(-1);
    let travel = 0, litAt = 0, lastSweep = -1;
    const height = v => v.height + v.tall + 0.09;
    const tower = (v, out) => wrapPoint(v.angle, v.along, height(v), out);
    function choose(village) {
      if (stops.length === 3 && travel >= 3) {
        stops.length = 0;
        travel = 0;
        lastSweep = -1;
      }
      if (stops.includes(village) || stops.length === 3) return;
      stops.push(village);
      litAt = clock;
      const count = stops.length === 3 ? 3 : stops.length - 1;
      tower(stops[0], point).toArray(track.array);
      for (let leg = 0; leg < count; leg++) {
        const a = stops[leg], b = stops[(leg + 1) % stops.length];
        for (let n = 1; n <= intervals; n++) {
          const t = n / intervals;
          const arch = mix(height(a), height(b), t) + 0.96 * Math.sin(Math.PI * t);
          wrapPoint(a.angle + turn(b.angle - a.angle) * t, mix(a.along, b.along, t), arch, point);
          point.toArray(track.array, (leg * intervals + n) * 3);
        }
      }
      track.needsUpdate = true;
    }
    function advance(dt) {
      group.rotation.z = spin.angle;
      const complete = stops.length === 3;
      const end = complete ? 3 : stops.length - 1;
      const before = travel;
      if (travel < end) {
        travel = Math.min(end, travel + dt * 0.8);
        litAt = clock;
        if (Math.floor(travel) > Math.floor(before)) {
          const bell = stops[Math.floor(travel) % stops.length];
          uniforms.uBell.value.set(bell.angle, bell.along, 1, 0);
          launchLantern(bell, true);
          if (travel === 3) for (const flock of flocks) flock.scare = 1;
        }
      }
      if (stops.length && clock - litAt > (complete ? 4 : 16)) {
        stops.length = 0;
        travel = 0;
        lastSweep = -1;
      }
      lamp.visible = beacon.visible = !!stops.length;
      thread.visible = travel > 0;
      if (stops.length) {
        const at = travel * intervals, i = Math.floor(at);
        lamp.position.fromBufferAttribute(track, i);
        if (at > i) lamp.position.lerp(point.fromBufferAttribute(track, i + 1), at - i);
        lamp.rotation.y = clock * 2;
        beacon.position.copy(lamp.position);
        const fade = 1 - smooth(complete ? 2 : 14, complete ? 4 : 16, clock - litAt);
        lamp.scale.setScalar(fade);
        beacon.material.opacity = fade * (0.72 + 0.18 * Math.sin(clock * 4));
        geometry.setDrawRange(0, i + 1);
        thread.material.opacity = 0.72 * fade;
      }
      const target = nearestVillage();
      guide.visible = next.visible = !press.dragging && !complete && !stops.includes(target);
      if (next.visible) {
        tower(target, next.position);
        next.material.opacity = 0.36 + 0.18 * Math.sin(clock * 4);
        guide.position.copy(next.position);
        guide.scale.setScalar((0.78 + 0.032 * target.along) * (1 + 0.12 * Math.sin(clock * 4)));
        guide.material.opacity = stops.length ? 0.88 : 0.54;
      }
    }
    // One sweep per season tick. Plant and bale the fields directly beneath the flight,
    // then leave them to the ordinary day/night cycle. — GPT-6.3 Astra
    function sow() {
      const at = Math.floor(travel * intervals);
      if (!stops.length || at === lastSweep) return;
      for (let i = lastSweep + 1; i <= at; i++) {
        const angle = Math.atan2(track.getX(i), -track.getY(i)), along = -track.getZ(i);
        const row = Math.floor(along / CELL_LENGTH);
        for (let j = Math.max(0, row - 2); j <= Math.min(CELLS_ALONG - 1, row + 2); j++) {
          for (let k = j * CELLS_AROUND; k < (j + 1) * CELLS_AROUND; k++) {
            const plot = plots[k];
            if ((turn(plot.angle - angle) * RADIUS) ** 2 + (plot.along - along) ** 2 < 2.15) {
              visited[k] = clock;
              plot.frost *= 0.1;
              plot.growth = 0.12;
            }
          }
        }
      }
      lastSweep = at;
    }
    return { choose, advance, sow, visited };
  }
  const relay = zonePlay ? makeRelay() : null;

  function stepSeasons(dt) {
    const chill = great.on ? 0.036 : 0.078;
    relay?.sow();
    plots.forEach((plot, index) => {
      const dark = nightAt(plot.angle, plot.along);
      plot.dusk = clamp(plot.dusk + (dark > 0.5 ? 0.42 : -1.1) * dt, 0, 1);
      plot.frost = clamp(plot.frost + (dark > 0.55 ? chill : -0.017) * dt, 0, 1);
      if (plot.frost > 0.55) {
        plot.growth = 0.93;
      } else if (dark < 0.5 && plot.frost < 0.3) {
        const pace = plot.growth < 0.5 ? 1 / 88 : plot.growth < 0.72 ? 1 / 380 : 1 / 170;
        plot.growth = (plot.growth + pace * plot.pace * dt) % 1;
      }
      if (relay && relay.visited[index] >= 0 && clock - relay.visited[index] < 3) {
        plot.growth = 0.12 + 0.68 * smooth(0.15, 3, clock - relay.visited[index]);
      }
      const thaw = dark < 0.5 && plot.frost > 0.08 && plot.frost < 0.6 ? 0.5 : 0;
      const damp = Math.max(dark * (1 - smooth(0.35, 0.8, plot.frost)), thaw);
      plot.mist += clamp(damp - plot.mist, -0.16 * dt, 0.30 * dt);
      const at = index * 4;
      seasonData[at] = Math.round(plot.frost * 255);
      seasonData[at + 1] = Math.min(255, Math.floor(plot.growth * 256));
      seasonData[at + 2] = Math.round(plot.dusk * 255);
      seasonData[at + 3] = Math.round(clamp(plot.mist, 0, 1) * 255);
    });
    seasonTexture.needsUpdate = true;
  }
  stepSeasons(0);

  function findHand(frame, dt) {
    eye.copy(frame.camera.position).applyMatrix4(intoValley);
    uniforms.uEye.value.copy(eye);
    ray.copy(frame.aim).applyMatrix4(intoValley).sub(eye);
    if (ray.lengthSq() < 1e-8) ray.set(0, 0, -1);
    ray.normalize();
    const reach = RADIUS - 0.12;
    const a = Math.max(ray.x * ray.x + ray.y * ray.y, 1e-7);
    const b = eye.x * ray.x + eye.y * ray.y;
    const c = eye.x * eye.x + eye.y * eye.y - reach * reach;
    let distance = (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a;
    const wall = LENGTH + 1.4;
    if (ray.z < -0.01) distance = Math.min(distance, (-wall - eye.z) / ray.z);
    const x = eye.x + ray.x * distance;
    const y = eye.y + ray.y * distance;
    const angle = Math.hypot(x, y) > 0.03 ? Math.atan2(x, -y) : hand.angle;
    if (hand.seen && dt > 1e-4) {
      const speed = Math.min(12, Math.hypot(frame.x - hand.x, frame.y - hand.y) / dt);
      const follow = ease(16, dt);
      hand.speed += (speed - hand.speed) * follow;
      hand.vx += (clamp((frame.x - hand.x) / dt, -12, 12) - hand.vx) * follow;
      hand.omega += (clamp(turn(angle - hand.angle) / dt, -12, 12) - hand.omega) * follow;
      hand.still = speed < 0.22 ? hand.still + dt : 0;
    }
    hand.seen = true;
    hand.x = frame.x;
    hand.y = frame.y;
    hand.angle = angle;
    hand.along = clamp(-(eye.z + ray.z * distance), 4, wall);
    hand.land = turn(angle - spin.angle);
  }

  function beginDrag() {
    press.dragging = true;
    let middle = 0;
    for (let i = 0; i < NIGHT_SLICES; i += 1) middle += (night.low[i] + night.high[i]) / 2 / NIGHT_SLICES;
    press.turned = middle + turn(hand.land - middle);
    press.previous = hand.land;
    night.fetching.fill(1);
  }

  // The night belongs to the hand in two stages. First the whole band slides over to where it was called.
  // After that its leading edge keeps up with the hand and its trailing edge lags, so a long sweep really does
  // draw the dark out over the country like a blind. Resting the hand lets it pool outwards. — Claude Opus 5.6
  function stepNight(dt) {
    const holding = press.dragging && !great.on;
    if (holding) {
      night.quiet = 0;
      const moved = turn(hand.land - press.previous);
      press.turned += moved;
      press.previous = hand.land;
      if (Math.abs(hand.omega) > 0.25) night.way = Math.sign(hand.omega);
      for (let i = 0; i < NIGHT_SLICES; i += 1) {
        const span = i / (NIGHT_SLICES - 1) * LAND_END - hand.along;
        const weight = 0.32 + 0.68 * Math.exp(-((span / 10) ** 2));
        const pull = ease(8 * weight, dt);
        const h = press.turned;
        if (night.fetching[i]) {
          const inset = NIGHT_PAD * 0.7;
          const shift = h > night.high[i] - inset ? h - night.high[i] + inset : h < night.low[i] + inset ? h - night.low[i] - inset : 0;
          night.low[i] += shift * pull;
          night.high[i] += shift * pull;
          if (Math.abs(shift) < 0.12) night.fetching[i] = 0;
        } else {
          if (h + NIGHT_PAD > night.high[i]) {
            night.high[i] += (h + NIGHT_PAD - night.high[i]) * pull;
            night.lead[i] = 1;
          }
          if (h - NIGHT_PAD < night.low[i]) {
            night.low[i] += (h - NIGHT_PAD - night.low[i]) * pull;
            night.lead[i] = -1;
          }
          if (hand.still > 0.5) {
            night.high[i] += 0.45 * weight * dt;
            night.low[i] -= 0.45 * weight * dt;
          }
        }
      }
    } else {
      night.quiet += dt;
    }

    // Neighbouring slats pull on each other gently, so a sweep leaves a slow spiral. Once almost everything
    // is dark they pull harder, so a last bright sliver at the far end cannot withhold the surprise. — Claude Opus 5.6
    const knit = ease(1.6 + 5 * smooth(0.68, 0.94, night.cover), dt) * 0.5;
    for (let i = 1; i < NIGHT_SLICES; i += 1) {
      const low = (night.low[i - 1] - night.low[i]) * knit;
      const high = (night.high[i - 1] - night.high[i]) * knit;
      night.low[i] += low;
      night.low[i - 1] -= low;
      night.high[i] += high;
      night.high[i - 1] -= high;
    }

    let narrowest = TAU;
    let widest = 0;
    const drift = night.quiet > 6 && !great.on ? night.way * 0.024 * dt : 0;
    for (let i = 0; i < NIGHT_SLICES; i += 1) {
      const spare = night.high[i] - night.low[i] - NIGHT_REST;
      let rate = holding ? 0.045 : night.quiet > 2.5 ? 0.17 : 0.03;
      if (great.on) rate = great.dawn ? 0.55 : 0;
      if (spare > 0) {
        const move = Math.min(spare, rate * dt);
        if (night.lead[i] > 0) night.low[i] += move;
        else night.high[i] -= move;
      } else {
        night.high[i] += Math.min(-spare, 0.2 * dt);
      }
      if (great.on && !great.dawn) {
        const gap = TAU + 0.02 - (night.high[i] - night.low[i]);
        if (gap > 0) night.high[i] += Math.min(gap, 1.1 * dt);
      }
      const over = night.high[i] - night.low[i] - TAU - 0.03;
      if (over > 0) {
        if (night.lead[i] > 0) night.low[i] += over;
        else night.high[i] -= over;
      }
      night.low[i] += drift;
      night.high[i] += drift;
      const width = night.high[i] - night.low[i];
      narrowest = Math.min(narrowest, width);
      widest = Math.max(widest, width);
    }
    const middle = (night.low[0] + night.high[0]) / 2;
    if (Math.abs(middle) > TAU * 2) {
      const back = Math.sign(middle) * TAU * 2;
      for (let i = 0; i < NIGHT_SLICES; i += 1) {
        night.low[i] -= back;
        night.high[i] -= back;
      }
      press.turned -= back;
    }
    writeNight();
    stepGreatNight(dt, narrowest, widest);
  }

  // The surprise. When no daylight is left the country puts its own sun out, opens the window it was built
  // around, and finds that it was never the only one. Each neighbour that answers sends a lantern in its own
  // colour, and those stay here afterwards with the visitor's. — Claude Opus 5.6
  function stepGreatNight(dt, narrowest, widest) {
    if (!great.on && narrowest > TAU - 0.6) {
      great.on = true;
      great.dawn = false;
      great.age = 0;
      great.sent = 0;
      great.count += 1;
    }
    if (great.on) {
      great.age += dt;
      // On a later great night the neighbours go quiet first, then answer again. Their lanterns only come once.
      for (let i = 0; i < FLEET; i += 1) {
        const rate = great.age < 3.4 ? -0.35 : great.age > 4.6 + i * 0.95 ? 0.75 : 0;
        replyData[i] = clamp(replyData[i] + rate * dt, 0, 1);
      }
      if (great.sent < FLEET && great.age > 6.4 + great.sent * 1.05) {
        if (!lanterns[great.sent].alive) welcomeLantern(great.sent);
        great.sent += 1;
      }
      if (!great.dawn && ((great.age > 21 && !press.on) || great.age > 34)) great.dawn = true;
      if (great.dawn && widest < NIGHT_REST + 1.2) {
        great.on = false;
        night.quiet = 3;
        if (press.dragging) beginDrag();
      }
    }
    const sunGoal = great.on && !great.dawn && great.age > 0.7 ? 0 : 1;
    great.sun += clamp(sunGoal - great.sun, -0.5 * dt, 0.45 * dt);
    const openGoal = great.on && !great.dawn && great.age > 2 ? 1 : great.count ? 0.36 : 0.12;
    great.open += clamp(openGoal - great.open, -0.16 * dt, 0.34 * dt);
  }

  function stepSpin(dt) {
    const give = spin.push * ease(4.5, dt);
    spin.push -= give;
    spin.velocity += give;
    spin.velocity += (spin.rest - spin.velocity) * ease(0.19, dt);
    spin.cloudVelocity += (spin.velocity - spin.cloudVelocity) * ease(0.36, dt);
    spin.sloshVelocity -= give * 3.4;
    for (let step = 0; step < 2; step += 1) {
      const half = dt / 2;
      spin.sloshVelocity += (-5.6 * spin.slosh - 0.62 * spin.sloshVelocity) * half;
      spin.slosh = clamp(spin.slosh + spin.sloshVelocity * half, -1.1, 1.1);
    }
    spin.angle += spin.velocity * dt;
    spin.cloudAngle += spin.cloudVelocity * dt;
    if (Math.abs(spin.angle) > TAU) spin.angle -= Math.sign(spin.angle) * TAU;
    if (Math.abs(spin.cloudAngle) > TAU) spin.cloudAngle -= Math.sign(spin.cloudAngle) * TAU;
  }

  function flick(frame) {
    if (hand.speed < 2.3 || press.travel < 0.2) return;
    let kick = clamp(hand.omega * 0.24, -0.85, 0.85);
    if (Math.abs(kick) < 0.36) kick = 0.42 * (Math.sign(hand.vx) || 1) * (frame.y < 0.17 ? 1 : -1);
    spin.push = clamp(spin.push + kick, -1, 1);
    spin.rest = Math.sign(kick) * 0.008;
    for (const flock of flocks) flock.scare = 1;
  }

  function launchLantern(village, eager) {
    const lantern = lanterns[lanternNext];
    lanternNext = lanternNext + 1 >= LANTERNS ? FLEET : lanternNext + 1;
    const reach = Math.min(27, Math.max(9.5, village.along));
    Object.assign(lantern, {
      alive: true, angle: village.angle + spin.angle, along: village.along - 0.12, radius: RADIUS - village.height - village.tall * 0.95,
      restAlong: clamp(reach + between(-2.2, 2.2), 9.5, 26), restRadius: between(0.34, 1.15), age: eager ? 0.8 : 0, fade: 1, size: between(0.19, 0.25) * (1 + 0.015 * reach),
      drift: between(-0.035, 0.05), foreign: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    });
    const warmth = random();
    lanternTint.array.set([1, mix(0.17, 0.33, warmth), mix(0.09, 0.19, warmth), random()], lanterns.indexOf(lantern) * 4);
    lanternTint.needsUpdate = true;
  }

  function welcomeLantern(index) {
    const hues = [[0.62, 0.88, 1.0], [1.0, 0.52, 0.66], [0.48, 0.95, 0.74], [0.78, 0.62, 1.0], [1.0, 0.94, 0.84], [0.40, 0.72, 1.0], [1.0, 0.40, 0.48]];
    Object.assign(lanterns[index], {
      alive: true, angle: index * 2.4 + spin.cloudAngle, along: 45, radius: 0.75 + 0.12 * index, restAlong: 11.5 + index * 2.1, restRadius: between(0.45, 1.25),
      age: 1.2, fade: 1, size: 0.30, drift: between(0.02, 0.06), foreign: true, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    });
    lanternTint.array.set([...hues[index], random()], index * 4);
    lanternTint.needsUpdate = true;
  }

  function nearestVillage() {
    const along = Math.min(hand.along, 28);
    let nearest = villages[0];
    let least = Infinity;
    for (const village of villages) {
      let span = Math.hypot(turn(hand.land - village.angle) * RADIUS, along - village.along);
      if (relay) {
        // A tower stands proud of the cylinder. The aim ray can hit its tip long before
        // the ground, so pick the bell by apparent distance as well as showing its ring.
        wrapPoint(village.angle + spin.angle, village.along, village.height + village.tall, point);
        point.sub(eye).normalize();
        span = 1 - point.dot(ray);
      }
      if (span < least) {
        least = span;
        nearest = village;
      }
    }
    return nearest;
  }

  function tap() {
    const along = Math.min(hand.along, 28);
    touchData.set([hand.land, hand.along, 0, 1], touchNext * 4);
    touchNext = (touchNext + 1) % TOUCHES;
    const nearest = nearestVillage();
    relay?.choose(nearest);
    uniforms.uBell.value.set(nearest.angle, nearest.along, 1, 0);
    launchLantern(nearest, true);
    for (const flock of flocks) {
      if (Math.hypot(turn(hand.land - flock.angle) * RADIUS, along - flock.along) < 2.2) flock.scare = 1;
    }
  }

  function stepPress(frame, dt) {
    if (frame.pressed) {
      Object.assign(press, { on: true, dragging: false, time: 0, travel: 0, startX: frame.x, startY: frame.y });
    }
    if (!press.on) return;
    press.time = Math.max(press.time + dt, frame.age || 0);
    press.travel = Math.max(press.travel, Math.hypot(frame.x - press.startX, frame.y - press.startY));
    const ended = frame.released || (!frame.down && !frame.pressed);
    if (!press.dragging && !ended && (press.travel > 0.055 || press.time > 0.36)) beginDrag();
    if (!ended) return;
    if (press.dragging || press.travel > 0.2) flick(frame);
    else tap();
    press.on = false;
    press.dragging = false;
  }

  function stepClouds(dt) {
    clouds.forEach((cloud, index) => {
      if (index) {
        cloud.angle = turn(cloud.angle + (spin.cloudVelocity + cloud.drift) * dt);
      } else {
        const follow = ease(3.4, dt);
        cloud.angle += turn(hand.angle - cloud.angle) * follow;
        cloud.along += (clamp(hand.along, 8.5, 29) - cloud.along) * follow;
        cloud.size = 0.42 + 0.022 * cloud.along;
      }
      const at = index * 4;
      cloudData[at] = cloud.angle;
      cloudData[at + 1] = cloud.along;
      cloudData[at + 2] = cloud.height + 0.05 * Math.sin(clock * 0.13 + index * 2);
      cloudData[at + 3] = cloud.size;
      cloudShadow[index * 2] = index ? cloud.size * 1.05 : 0.62 + 0.026 * cloud.along;
      cloudShadow[index * 2 + 1] = index ? 0.55 : 0.78;
    });
  }

  function pickDaylight(flock) {
    let best = -9;
    let angle = flock.angle;
    let along = flock.along;
    for (let i = 0; i < 16; i += 1) {
      const tryAngle = between(-Math.PI, Math.PI);
      const tryAlong = between(9.5, 22);
      const light = 1 - nightAt(tryAngle, tryAlong);
      if (light < 0.75 || waterAt(tryAngle, tryAlong) < 0.7) continue;
      const score = Math.abs(turn(tryAngle - flock.angle)) + random() * 0.5;
      if (score > best) {
        best = score;
        angle = tryAngle;
        along = tryAlong;
      }
    }
    if (best < 0) return false;
    flock.toAngle = angle;
    flock.toAlong = along;
    return true;
  }

  function liftOff(flock, which, hop) {
    flock.hop = hop;
    flock.flight = 0;
    const lean = between(0, TAU);
    flock.bowX = Math.cos(lean) * 0.85;
    flock.bowY = Math.sin(lean) * 0.85;
    for (let k = 0; k < BIRDS_PER_FLOCK; k += 1) {
      const bird = birds[which * BIRDS_PER_FLOCK + k];
      bird.from = heightAt(flock.angle + bird.dx / RADIUS, flock.along + bird.ds);
      bird.to = heightAt(flock.toAngle + bird.dx / RADIUS, flock.toAlong + bird.ds);
    }
  }
  flocks.forEach((flock, index) => {
    if (!flock.soaring) liftOff(flock, index, true);
    flock.flight = -1;
  });

  function placeBird(index, x, y, z, size, fx, fy, fz, flap, ux, uy, uz, fold) {
    const at = index * 4;
    birdPos.array[at] = x;
    birdPos.array[at + 1] = y;
    birdPos.array[at + 2] = z;
    birdPos.array[at + 3] = size;
    birdFwd.array[at] = fx;
    birdFwd.array[at + 1] = fy;
    birdFwd.array[at + 2] = fz;
    birdFwd.array[at + 3] = flap;
    birdUp.array[at] = ux;
    birdUp.array[at + 1] = uy;
    birdUp.array[at + 2] = uz;
    birdUp.array[at + 3] = fold;
  }

  function soar(flock, which, dt) {
    flock.phase += (0.24 + 0.25 * flock.scare) * dt;
    for (let k = 0; k < BIRDS_PER_FLOCK; k += 1) {
      const index = which * BIRDS_PER_FLOCK + k;
      const bird = birds[index];
      const swing = flock.phase - k * 0.052 + bird.dx * 0.5;
      const radius = 1.62 + bird.ds * (0.45 + 1.2 * flock.scare) + 0.22 * Math.sin(clock * 0.23 + bird.beat);
      const along = 14.5 + 4.5 * Math.sin(flock.phase * 0.31 - k * 0.022) + bird.dx * 1.4;
      const sine = Math.sin(swing);
      const cosine = Math.cos(swing);
      const flap = Math.sin(clock * 7.5 + bird.beat) * 0.6 * smooth(-0.3, 0.5, Math.sin(clock * 0.5 + bird.beat * 0.5));
      placeBird(index, sine * radius, -cosine * radius, -along, 0.24, cosine, sine, -0.22, flap, -sine, cosine, 0.35, 0);
    }
  }

  function cross(flock, which) {
    const duration = flock.hop ? 2.8 : 7.6;
    const keep = flock.hop ? 0.78 : 0.10;
    let landed = true;
    for (let k = 0; k < BIRDS_PER_FLOCK; k += 1) {
      const index = which * BIRDS_PER_FLOCK + k;
      const bird = birds[index];
      const u = flock.flight < 0 ? 0 : clamp((flock.flight - bird.delay * (flock.hop ? 0.35 : 1)) / duration, 0, 1);
      if (u < 1) landed = false;
      wrapPoint(flock.angle + bird.dx / RADIUS + spin.angle, flock.along + bird.ds, bird.from + 0.02, from);
      if (u <= 0) {
        const angle = flock.angle + bird.dx / RADIUS + spin.angle;
        const peck = 0.5 + 0.5 * Math.sin(clock * 0.8 + bird.beat * 3);
        const yaw = bird.yaw + Math.sin(clock * 0.13 + bird.beat) * 0.8;
        const c = Math.cos(yaw);
        placeBird(index, from.x, from.y, from.z, 0.21, Math.cos(angle) * c, Math.sin(angle) * c, Math.sin(yaw), 0,
          -Math.sin(angle), Math.cos(angle), 0.15 * peck, 1);
        continue;
      }
      wrapPoint(flock.toAngle + bird.dx / RADIUS + spin.angle, flock.toAlong + bird.ds, bird.to + 0.02, to);
      const e = u * u * (3 - 2 * u);
      const o = 1 - e;
      const c1x = from.x * keep;
      const c1y = from.y * keep;
      const c1z = mix(from.z, to.z, 0.25);
      const c2x = to.x * keep;
      const c2y = to.y * keep;
      const c2z = mix(from.z, to.z, 0.75);
      const arch = Math.sin(Math.PI * e);
      const loose = arch * (flock.hop ? 0.16 : 0.46) * (1 + flock.scare);
      const bow = flock.hop ? 0 : arch;
      const x = o * o * o * from.x + 3 * o * o * e * c1x + 3 * o * e * e * c2x + e * e * e * to.x
        + flock.bowX * bow + Math.sin(bird.beat * 5 + clock * 0.3) * loose;
      const y = o * o * o * from.y + 3 * o * o * e * c1y + 3 * o * e * e * c2y + e * e * e * to.y
        + flock.bowY * bow + Math.cos(bird.beat * 7 + clock * 0.26) * loose;
      const z = o * o * o * from.z + 3 * o * o * e * c1z + 3 * o * e * e * c2z + e * e * e * to.z
        + Math.sin(bird.beat * 3) * loose * 1.6;
      let fx = o * o * (c1x - from.x) + 2 * o * e * (c2x - c1x) + e * e * (to.x - c2x);
      let fy = o * o * (c1y - from.y) + 2 * o * e * (c2y - c1y) + e * e * (to.y - c2y);
      let fz = o * o * (c1z - from.z) + 2 * o * e * (c2z - c1z) + e * e * (to.z - c2z);
      const speed = Math.hypot(fx, fy, fz);
      if (speed < 1e-4) {
        fx = 0;
        fy = 0;
        fz = -1;
      } else {
        fx /= speed;
        fy /= speed;
        fz /= speed;
      }
      // Wings rest in the weightless middle, where there is nothing to hold up. The back is turned towards
      // the visitor for the crossing, because no other up exists there. — Claude Opus 5.6
      const radius = Math.hypot(x, y);
      const work = 0.12 + 0.88 * smooth(0.9, 2.4, radius);
      const flap = Math.sin(clock * 10 + bird.beat) * 0.8 * work;
      const inward = 1 - smooth(0, 0.12, Math.min(u, 1 - u));
      const near = Math.max(radius, 0.05);
      const level = smooth(0.72, 0.97, Math.abs(fz));
      const fold = 1 - smooth(0, 0.04, Math.min(u, 1 - u));
      placeBird(index, x, y, z, 0.23, fx, fy, fz, flap,
        -x / near * inward + 0.3 * level, -y / near * inward + 0.8 * level, 1 - 0.6 * level, fold);
    }
    return landed;
  }

  function stepFlocks(dt) {
    flocks.forEach((flock, which) => {
      flock.scare = Math.max(0, flock.scare - dt * 0.45);
      if (flock.soaring) {
        if (hand.speed > 1.4) flock.scare = Math.min(1, flock.scare + dt * 1.6);
        soar(flock, which, dt);
        return;
      }
      if (flock.flight < 0) {
        const dark = nightAt(flock.angle, flock.along);
        flock.rest -= dt;
        const brushed = hand.speed > 1.2 && Math.hypot(turn(hand.land - flock.angle) * RADIUS, hand.along - flock.along) < 1.2;
        if (dark > 0.4) {
          flock.wait -= dt;
          if (flock.wait < 0) {
            flock.wait = between(0.5, 1.6);
            if (pickDaylight(flock)) liftOff(flock, which, false);
          }
        } else if (brushed || flock.scare > 0.8 || flock.rest < 0) {
          flock.rest = between(16, 34);
          for (let tries = 0; tries < 5; tries += 1) {
            flock.toAngle = flock.angle + between(-1.5, 1.5) / RADIUS;
            flock.toAlong = clamp(flock.along + between(-1.8, 1.8), 9, 23);
            if (waterAt(flock.toAngle, flock.toAlong) > 0.6) break;
          }
          liftOff(flock, which, true);
        }
      } else {
        flock.flight += dt;
      }
      const landed = cross(flock, which);
      if (flock.flight >= 0 && landed) {
        flock.angle = turn(flock.toAngle);
        flock.along = flock.toAlong;
        flock.flight = -1;
        for (let k = 0; k < BIRDS_PER_FLOCK; k += 1) {
          const bird = birds[which * BIRDS_PER_FLOCK + k];
          bird.from = bird.to;
        }
      }
    });
    birdPos.needsUpdate = true;
    birdFwd.needsUpdate = true;
    birdUp.needsUpdate = true;
  }

  // Lanterns rise because spin makes the middle of the country its top. Weight fades as they climb, so they
  // slow down and stay. They drag sideways on the way up as anything would in a turning room. — Claude Opus 5.6
  function stepLanterns(dt) {
    lanternPause -= dt;
    for (const village of villages) {
      const dark = nightAt(village.angle, village.along);
      if (dark < 0.3) village.sent = false;
      village.dark = dark > 0.8 ? village.dark + dt : 0;
      if (!village.sent && village.dark > village.wait && lanternPause < 0) {
        village.sent = true;
        lanternPause = 1.5;
        launchLantern(village, false);
      }
    }
    lanterns.forEach((lantern, index) => {
      if (!lantern.alive) return;
      lantern.age += dt;
      // the oldest few burn low before their places are needed, so none ever blinks out
      const queue = (index - lanternNext + LANTERNS - FLEET) % (LANTERNS - FLEET);
      if (!lantern.foreign && queue < 3) lantern.fade = Math.max(0, lantern.fade - dt * 0.35);
      const free = smooth(0, 2.4, lantern.age);
      const climb = (lantern.restRadius - lantern.radius) * ease((lantern.foreign ? 0.12 : 0.6) * free, dt);
      lantern.radius += climb;
      const height = clamp(lantern.radius / RADIUS, 0, 1);
      lantern.angle += (mix(spin.cloudVelocity, spin.velocity, height) + lantern.drift * (1 - height)) * dt - climb * 0.13;
      lantern.along += (lantern.restAlong - lantern.along) * ease((lantern.foreign ? 0.13 : 0.24) * free, dt);
      const bob = 0.05 * Math.sin(clock * 0.41 + lantern.phase * 3) * free;
      const sine = Math.sin(lantern.angle);
      const cosine = Math.cos(lantern.angle);
      point.set(sine * (lantern.radius + bob), -cosine * (lantern.radius + bob), -lantern.along + 0.07 * Math.sin(clock * 0.29 + lantern.phase));
      point.x += lantern.x;
      point.y += lantern.y;
      point.z += lantern.z;
      const px = point.x - eye.x;
      const py = point.y - eye.y;
      const pz = point.z - eye.z;
      const depth = px * ray.x + py * ray.y + pz * ray.z;
      const ox = px - ray.x * depth;
      const oy = py - ray.y * depth;
      const oz = pz - ray.z * depth;
      const miss = Math.hypot(ox, oy, oz);
      const wide = 0.30 + 0.014 * depth;
      if (miss < wide && lantern.age > 1.5) {
        const force = (1 - miss / wide) * (0.6 + Math.min(3, hand.speed)) * 1.5 * dt / Math.max(miss, 0.05);
        lantern.vx += ox * force;
        lantern.vy += oy * force;
        lantern.vz += (oz - 0.03) * force;
      }
      const drag = Math.exp(-0.9 * dt);
      lantern.vx = (lantern.vx - lantern.x * 0.35 * dt) * drag;
      lantern.vy = (lantern.vy - lantern.y * 0.35 * dt) * drag;
      lantern.vz = (lantern.vz - lantern.z * 0.35 * dt) * drag;
      lantern.x = clamp(lantern.x + lantern.vx * dt, -1.2, 1.2);
      lantern.y = clamp(lantern.y + lantern.vy * dt, -1.2, 1.2);
      lantern.z = clamp(lantern.z + lantern.vz * dt, -1.5, 1.5);
      const at = index * 4;
      lanternPos.array[at] = point.x;
      lanternPos.array[at + 1] = point.y;
      lanternPos.array[at + 2] = point.z;
      lanternPos.array[at + 3] = lantern.size * mix(0.45, 1, smooth(0, 1.4, lantern.age)) * lantern.fade;
      const tip = 0.16 * Math.sin(clock * 0.37 + lantern.phase) + spin.slosh * 0.35;
      lanternUp.array[at] = -sine + cosine * tip;
      lanternUp.array[at + 1] = cosine + sine * tip;
      lanternUp.array[at + 2] = 0;
      lanternUp.array[at + 3] = 0;
    });
    lanternPos.needsUpdate = true;
    lanternUp.needsUpdate = true;
  }

  // A few lanterns are already adrift, so the first tap is recognised as the way they got there.
  [1, 3, 9].forEach((which, order) => {
    launchLantern(villages[which], false);
    const lantern = lanterns[FLEET + order];
    lantern.age = 9;
    lantern.radius = lantern.restRadius;
    lantern.angle = order * 2.2 + 0.7;
    lantern.along = 13 + order * 3.2;
    lantern.restAlong = lantern.along;
  });

  function stepSeed() {
    const seedHome = villages[0];
    const beat = 0.5 + 0.5 * Math.sin(clock * TAU / 4);
    const pulse = beat * beat * (3 - 2 * beat);
    const dark = nightAt(seedHome.angle, seedHome.along);
    uniforms.uSeed.value = pulse;
    wrapPoint(seedHome.angle + spin.angle, seedHome.along, seedHome.height + 1.0, point);
    seedLight.position.copy(point);
    if (seedLight.material) seedLight.material.opacity = (0.07 + 0.10 * pulse) + dark * (0.26 + 0.24 * pulse);
  }

  function update(frame) {
    const dt = clamp(frame.dt || 0, 0, 0.05);
    clock = frame.time;
    findHand(frame, dt);
    stepPress(frame, dt);
    stepSpin(dt);
    hand.land = turn(hand.angle - spin.angle);
    if (press.dragging && great.on) press.previous = hand.land;
    stepNight(dt);
    relay?.advance(dt);
    seasonClock += dt;
    if (seasonClock > 0.1) {
      stepSeasons(seasonClock);
      seasonClock = 0;
    }
    stepClouds(dt);
    stepFlocks(dt);
    stepLanterns(dt);
    stepSeed();

    for (let i = 0; i < TOUCHES; i += 1) {
      const at = i * 4;
      if (touchData[at + 3] <= 0) continue;
      touchData[at + 2] += dt;
      touchData[at + 3] = Math.max(0, 1 - touchData[at + 2] / 1.9);
    }
    uniforms.uBell.value.z = Math.max(0, uniforms.uBell.value.z - dt * 0.42);
    uniforms.uTime.value = clock;
    uniforms.uSpin.value = spin.angle;
    uniforms.uCloudSpin.value = spin.cloudAngle;
    uniforms.uShear.value = clamp((spin.cloudVelocity - spin.velocity) * 2.2, -1.2, 1.2);
    uniforms.uSlosh.value = spin.slosh;
    uniforms.uSun.value = great.sun;
    uniforms.uDay.value = clamp((1 - night.cover) * 1.2, 0, 1) * great.sun;
    uniforms.uOpen.value = great.open;
  }

  stepClouds(0);
  return { update };
}
