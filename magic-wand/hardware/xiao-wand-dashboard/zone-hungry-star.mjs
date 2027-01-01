import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// Hungry Star: a crimson giant is fed, by hand, to its tiny dense companion until the companion
// cannot hold itself up. One law runs everywhere here: matter falls and light takes time to arrive.
// The dust sculptures are always present and always solid. They are simply unlit, so a blast (or a
// tap, which is a very small blast) reveals them only where its shell of light is passing.
// The process is stylised and enormously sped up. — Claude Opus 5.6

const STAR_HOME = new T.Vector3(0.45, 0.02, 0);
const GIANT_HOME = new T.Vector3(-4.35, 0.12, -0.9);
const GIANT_FED = new T.Vector3(-3.72, 0.06, -0.7);
const ECHOES = 5;
const COMBS = 16;
const LIGHT_SPEED = 2.2;
const DISC_RADIUS = 0.74;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const follow = (rate, dt) => 1 - Math.exp(-rate * dt);

// ---------------------------------------------------------------------------------------------
// Shared shader language
// ---------------------------------------------------------------------------------------------

const GLSL_NOISE = `
float hsHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float hsNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hsHash(i), hsHash(i + vec3(1,0,0)), f.x),
        mix(hsHash(i + vec3(0,1,0)), hsHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hsHash(i + vec3(0,0,1)), hsHash(i + vec3(1,0,1)), f.x),
        mix(hsHash(i + vec3(0,1,1)), hsHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float hsFbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * hsNoise(p); p = p * 2.07 + vec3(3.1, 1.7, 5.3); a *= 0.5; }
  return s / 0.9375;
}
vec3 hsTone(vec3 c) { return 1.0 - exp(-max(c, 0.0) * 1.25); }
`;

// The travelling light. Everything that can be lit asks the same question: how far am I from the
// source, and has its shell reached me yet? The leading edge is blue-white and the light that
// follows it cools through violet to crimson, so the eye can read which way it is going.
// — Claude Opus 5.6
const GLSL_LIGHT = `
uniform float uTime;
uniform vec3 uStar;
uniform float uLightR;
uniform float uShockR;
uniform vec4 uEcho[${ECHOES}];
uniform vec4 uEchoTone[${ECHOES}];
vec3 hsShellTint(float x) {
  vec3 c = mix(vec3(0.72, 1.25, 1.55), vec3(0.85, 0.36, 1.35), smoothstep(0.05, 1.0, x));
  return mix(c, vec3(1.35, 0.12, 0.28), smoothstep(0.8, 2.6, x));
}
float hsShell(float x, float tail) {
  return smoothstep(0.0, 0.09, x) * exp(-max(x, 0.0) / tail);
}
vec3 hsLight(vec3 p, vec3 n, float wrap) {
  vec3 toStar = uStar - p;
  float d = length(toStar);
  float x = uLightR - d;
  float face = max(0.0, (dot(n, toStar / max(d, 0.001)) + wrap) / (1.0 + wrap));
  vec3 sum = hsShellTint(x) * hsShell(x, 1.25) * face * 3.1 / (1.0 + d * 0.05);
  for (int i = 0; i < ${ECHOES}; i++) {
    vec3 e = uEcho[i].xyz - p;
    float ed = length(e);
    float ex = uEcho[i].w - ed;
    float ef = max(0.0, (dot(n, e / max(ed, 0.001)) + wrap) / (1.0 + wrap));
    float reach = max(0.0, 1.0 - ed / max(uEchoTone[i].w, 0.01));
    sum += uEchoTone[i].rgb * hsShell(ex, 0.42) * ef * reach;
  }
  return sum;
}
`;

// Unlit dust paints itself with this same function, so it vanishes against the sky and gives itself
// away only by the stars it hides. — Claude Opus 5.6
const GLSL_SKY = `
uniform vec3 uGiant;
uniform float uGiantGlow;
uniform float uFlash;
uniform float uAfterglow;
vec3 hsSky(vec3 dir) {
  float h = clamp(dir.y * 1.7 + 0.5, 0.0, 1.0);
  vec3 c = mix(vec3(0.030, 0.007, 0.040), vec3(0.007, 0.014, 0.050), h);
  float drift = hsNoise(dir * vec3(5.0, 8.0, 5.0) + 4.0);
  c += vec3(0.016, 0.004, 0.030) * drift * drift;
  float redward = max(0.0, dot(dir, normalize(uGiant - cameraPosition)));
  c += vec3(0.150, 0.008, 0.026) * pow(redward, 9.0) * uGiantGlow;
  float starward = max(0.0, dot(dir, normalize(vec3(0.45, 0.02, 0.0) - cameraPosition)));
  c += vec3(0.055, 0.020, 0.095) * pow(starward, 14.0) * uAfterglow;
  c += (vec3(0.30, 0.17, 0.42) * pow(starward, 26.0) + vec3(0.050, 0.030, 0.090)) * uFlash;
  return c;
}
`;

const FINISH = `
#include <colorspace_fragment>
`;

function shaderMaterial(uniforms, vertexShader, fragmentShader, options = {}) {
  return new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...options });
}

function additive(options = {}) {
  return { transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, ...options };
}

function addMesh(scene, geometry, material, order = 0) {
  const mesh = new T.Mesh(geometry, material);
  // Shaders move nearly every vertex, so the CPU bounds would be wrong. — Claude Opus 5.6
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  scene.add(mesh);
  return mesh;
}

function quadInstances(count) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  return geometry;
}

const instanced = (array, size) => new T.InstancedBufferAttribute(array, size);

function randomUnit(random, out = new T.Vector3()) {
  const z = random() * 2 - 1;
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return out.set(r * Math.cos(a), r * Math.sin(a), z);
}

// ---------------------------------------------------------------------------------------------
// Sky and stars
// ---------------------------------------------------------------------------------------------

function buildSky(scene, shared) {
  const material = shaderMaterial(shared, `
    varying vec3 vDir;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vDir = w.xyz - cameraPosition;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`, `
    varying vec3 vDir;
    ${GLSL_NOISE}
    ${GLSL_SKY}
    void main() {
      vec3 c = hsSky(normalize(vDir));
      gl_FragColor = vec4(c + (hsHash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) * 0.0016, 1.0);
      ${FINISH}
    }`, { side: T.BackSide, depthWrite: false });
  // The camera stands eight units off centre, so this must stay under 52 to clear its far plane.
  addMesh(scene, new T.SphereGeometry(48, 32, 20), material, -10);
}

function buildStars(scene, shared, random) {
  const count = 1700;
  const place = new Float32Array(count * 4);
  const tone = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const bright = Math.pow(random(), 5);
    place.set([(random() * 2 - 1) * 26, (random() * 2 - 1) * 34, -31 + random() * 3, 0.034 + bright * 0.125], i * 4);
    const hue = random();
    const c = hue < 0.6 ? [0.72, 0.82, 1] : hue < 0.85 ? [1, 0.86, 0.88] : [1, 0.52, 0.55];
    tone.set([c[0], c[1], c[2], 0.32 + 0.68 * Math.min(1, bright * 1.6 + random() * 0.35)], i * 4);
  }
  const geometry = quadInstances(count);
  geometry.setAttribute('aPlace', instanced(place, 4));
  geometry.setAttribute('aTone', instanced(tone, 4));
  const material = shaderMaterial(shared, `
    attribute vec4 aPlace; attribute vec4 aTone;
    uniform float uTime;
    varying vec2 vUv2; varying vec4 vTone;
    void main() {
      vUv2 = position.xy;
      vTone = aTone;
      vTone.a *= 0.86 + 0.14 * sin(uTime * 0.6 + aPlace.x * 13.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(aPlace.xyz + vec3(position.xy * aPlace.w, 0.0), 1.0);
    }`, `
    varying vec2 vUv2; varying vec4 vTone;
    void main() {
      float r = length(vUv2);
      float a = (1.0 - smoothstep(0.28, 0.85, r)) * vTone.a;
      if (a < 0.01) discard;
      gl_FragColor = vec4(vTone.rgb, a);
      ${FINISH}
    }`, additive());
  addMesh(scene, geometry, material, -5);
  return material;
}

// Taps in empty space draw a constellation. The third star ties the knot, and the
// order in which the visitor placed the stars determines the spin of the meal.
// Reuse the sky's lens and one bounded batch for the jewels, sparks and trails.
// — GPT-6.3 Astra
function buildConstellation(scene, material, star) {
  const capacity = 320;
  const geometry = quadInstances(0);
  const place = instanced(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
  const tone = instanced(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('aPlace', place);
  geometry.setAttribute('aTone', tone);
  const constellation = addMesh(scene, geometry, material, 7);
  constellation.name = 'Feeding constellation';
  const pins = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const orbit = pins.map(() => new T.Vector3());
  const tint = [[0.36, 0.92, 1.0], [1.0, 0.45, 0.72], [1.0, 0.80, 0.31]];
  let count = 0, age = 0, winding = 1, drawn = 0;

  function placeStar(point) {
    if (count === 3) return;
    for (let i = 0; i < count; i++) if (point.distanceToSquared(pins[i]) < 0.035) return;
    pins[count++].copy(point);
    age = 0;
    if (count === 3) {
      const [a, b, c] = pins;
      winding = Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) || 1;
    }
  }

  function spark(x, y, z, radius, rgb, intensity) {
    place.setXYZW(drawn, x, y, z, radius);
    tone.setXYZW(drawn++, rgb[0], rgb[1], rgb[2], intensity);
  }

  function update(frame, dt, arrive) {
    if (!count) return;
    age += dt;
    const closed = count === 3;
    if (age > (closed ? 1.95 : 14)) {
      if (closed) arrive(pins, winding);
      count = geometry.instanceCount = 0;
      return;
    }
    drawn = 0;
    const fade = 1 - ease((age - 11) / 3);
    const fall = closed ? ease((age - 0.36) / 1.59) : 0;
    const angle = winding * fall * fall * 3.9;
    const c = Math.cos(angle) * (1 - fall), s = Math.sin(angle) * (1 - fall);
    for (let i = 0; i < count; i++) {
      const x = pins[i].x - star.x, y = pins[i].y - star.y;
      const p = orbit[i].set(star.x + c * x - s * y, star.y + s * x + c * y, Math.sin(fall * Math.PI) * 0.48);
      const size = 0.11 + 0.014 * Math.cos(frame.time * 4 + i) + 0.07 * fall;
      spark(p.x, p.y, p.z, size * 2.7, tint[i], 0.19 * fade);
      spark(p.x, p.y, p.z, size, tint[i], fade);
      for (let k = -5; k <= 5; k++) {
        const ray = size * k * 0.32, power = fade * (1 - Math.abs(k) / 6);
        spark(p.x + ray, p.y, p.z, 0.042, tint[i], power);
        spark(p.x, p.y + ray, p.z, 0.042, tint[i], power);
      }
    }
    // A faint moving edge previews the next point. Leave a clear gap around the
    // pointer so the existing gas and remnant tools remain easy to see.
    for (let i = 0; i < (count === 1 ? 1 : 3); i++) {
      const j = (i + 1) % 3;
      const guide = i >= count || j >= count;
      if (guide && frame.down) continue;
      const a = i < count ? orbit[i] : frame.aim, b = j < count ? orbit[j] : frame.aim;
      const distance = a.distanceTo(b);
      const steps = Math.min(80, Math.ceil(distance / (guide ? 0.14 : 0.055)));
      for (let k = 1; k < steps; k++) {
        const u = k / steps;
        if (guide && distance * (i >= count ? u : 1 - u) < 0.24) continue;
        const flare = Math.pow(0.5 + 0.5 * Math.cos((u - frame.time * 0.8) * Math.PI * 2), 9);
        const bow = Math.sin(u * Math.PI) * (0.035 + 0.34 * Math.sin(fall * Math.PI)) * winding;
        spark(lerp(a.x, b.x, u) - (b.y - a.y) * bow, lerp(a.y, b.y, u) + (b.x - a.x) * bow,
          lerp(a.z, b.z, u), 0.064 + flare * 0.044, tint[i], (guide ? 0.22 : 0.48) * (0.57 + flare) * fade);
      }
    }
    geometry.instanceCount = drawn;
    place.needsUpdate = tone.needsUpdate = true;
  }
  return { placeStar, update };
}

// ---------------------------------------------------------------------------------------------
// The red giant
// ---------------------------------------------------------------------------------------------

// The giant is one smooth surface whose radius depends on direction, drawn out toward the companion
// as it is robbed. giantReach in create() mirrors this formula so gas leaves the real surface.
// — Claude Opus 5.6
const GLSL_GIANT_SHAPE = `
uniform float uRadius; uniform float uTip; uniform vec3 uAxis;
uniform vec4 uTouch; uniform vec4 uPull;
vec3 giantPoint(vec3 n) {
  float m = max(dot(n, uAxis), 0.0);
  float m4 = m * m * m * m;
  float r = uRadius * (1.0 + uTip * (0.45 * m4 + 0.55 * m4 * m4 * m4 * m4));
  r += (hsNoise(n * 3.3 + uTime * 0.07) - 0.5) * 0.045 * uRadius;
  vec3 p = uGiant + n * r;
  vec3 t = p - uTouch.xyz;
  float d2 = dot(t, t);
  p += n * uTouch.w * 0.085 * exp(-d2 / 0.30);
  p += uPull.xyz * uPull.w * exp(-d2 / 0.055);
  return p;
}
`;

function buildGiant(scene, shared) {
  const own = {
    uRadius: { value: 2.55 }, uTip: { value: 0.12 }, uAxis: { value: new T.Vector3(1, 0, 0) },
    uTouch: { value: new T.Vector4(0, 0, 9, 0) }, uPull: { value: new T.Vector4(0, 0, 0, 0) },
    uIrradiate: { value: 0.3 }, uStrip: { value: -10 },
  };
  const uniforms = { ...shared, ...own };
  const material = shaderMaterial(uniforms, `
    ${GLSL_NOISE}
    uniform float uTime; uniform vec3 uGiant;
    ${GLSL_GIANT_SHAPE}
    varying vec3 vDir; varying vec3 vWorld; varying vec3 vNorm;
    void main() {
      vec3 n = normalize(position);
      vec3 a = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
      vec3 b = cross(n, a);
      vec3 p = giantPoint(n);
      vec3 pa = giantPoint(normalize(n + a * 0.03));
      vec3 pb = giantPoint(normalize(n + b * 0.03));
      vNorm = normalize(cross(pa - p, pb - p));
      if (dot(vNorm, n) < 0.0) vNorm = -vNorm;
      vDir = n; vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying vec3 vDir; varying vec3 vWorld; varying vec3 vNorm;
    uniform vec4 uTouch; uniform float uIrradiate; uniform float uStrip;
    ${GLSL_NOISE}
    ${GLSL_LIGHT}
    void main() {
      vec3 view = normalize(cameraPosition - vWorld);
      float spin = uTime * 0.022;
      vec3 q = vDir;
      q.xz = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * q.xz;
      vec3 warp = vec3(hsNoise(q * 3.0 + uTime * 0.05), hsNoise(q * 3.0 + 7.7), hsNoise(q * 3.0 + 13.1 - uTime * 0.04)) - 0.5;
      // Convection: broad hot plumes separated by dark, sinking lanes, with fine grain riding on top.
      float plume = hsFbm(q * 2.4 + warp * 1.5);
      float laneA = abs(hsNoise(q * 6.0 + warp * 3.2 + uTime * 0.035) - 0.5) * 2.0;
      float laneB = abs(hsNoise(q * 15.0 + warp * 5.0 - uTime * 0.05) - 0.5) * 2.0;
      float grain = hsNoise(q * 44.0 + warp * 6.0 + uTime * 0.12);
      float lanes = smoothstep(0.0, 0.34, laneA) * (0.62 + 0.38 * smoothstep(0.0, 0.30, laneB));
      float heat = plume * 0.85 + lanes * 0.42 - 0.34 + (grain - 0.5) * 0.17;
      vec3 td = vWorld - uTouch.xyz;
      float near = exp(-dot(td, td) / 0.42) * uTouch.w;
      heat += near * (0.18 + 0.34 * lanes);

      float mu = dot(vNorm, view);
      vec3 col = mix(vec3(0.085, 0.002, 0.014), vec3(0.62, 0.022, 0.040), smoothstep(0.02, 0.46, heat));
      col = mix(col, vec3(1.30, 0.17, 0.115), smoothstep(0.36, 0.76, heat));
      col = mix(col, vec3(1.75, 0.66, 0.42), smoothstep(0.72, 1.12, heat));
      col *= mix(0.17, 1.12, pow(clamp(mu, 0.0, 1.0), 0.62));
      // A thin chromosphere keeps the limb crisp against the sky.
      col += vec3(1.05, 0.060, 0.150) * pow(1.0 - clamp(mu, 0.0, 1.0), 5.0) * (0.55 + 0.6 * lanes);

      vec3 toStar = uStar - vWorld;
      float sd = length(toStar);
      float faced = max(0.0, dot(vNorm, toStar / sd));
      col += vec3(0.62, 0.34, 0.78) * faced * faced * uIrradiate * (0.35 + lanes) * 2.2 / (1.0 + sd * sd * 0.4);
      col += hsLight(vWorld, vNorm, 0.15) * (0.35 + 0.65 * lanes);

      // The shock peels the giant from the side it arrives on.
      float torn = uStrip - sd + (hsFbm(vDir * vec3(3.0, 9.0, 9.0) + 2.0) - 0.5) * 3.0;
      if (torn > 0.75) discard;
      float rim = smoothstep(0.0, 0.75, torn);
      if (!gl_FrontFacing) col = vec3(0.42, 0.012, 0.075) * (0.35 + lanes);
      col = mix(col, mix(vec3(2.2, 0.32, 0.5), vec3(1.1, 1.9, 2.4), rim), rim * 0.9);
      gl_FragColor = vec4(hsTone(col), 1.0);
      ${FINISH}
    }`, { side: T.DoubleSide });
  const mesh = addMesh(scene, new T.SphereGeometry(1, 112, 80), material, 0);

  // The atmosphere is measured from the ray's closest approach, so it hugs the limb at any size.
  const corona = addMesh(scene, new T.SphereGeometry(1, 56, 36), shaderMaterial({ ...uniforms }, `
    uniform vec3 uGiant; uniform float uRadius;
    varying vec3 vWorld;
    void main() {
      vWorld = uGiant + normalize(position) * uRadius * 1.34;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying vec3 vWorld;
    uniform vec3 uGiant; uniform float uRadius; uniform float uTime; uniform float uGiantGlow;
    ${GLSL_NOISE}
    void main() {
      vec3 ray = normalize(vWorld - cameraPosition);
      vec3 rel = uGiant - cameraPosition;
      vec3 closest = ray * dot(rel, ray) - rel;
      float b = length(closest) / max(uRadius, 0.001);
      vec3 dir = closest / max(length(closest), 0.001);
      float fall = clamp(1.0 - (b - 0.97) / 0.33, 0.0, 1.0);
      float brush = hsNoise(dir * 15.0 + vec3(0.0, 0.0, uTime * 0.10));
      float fine = hsNoise(dir * 58.0 + vec3(0.0, uTime * 0.16, b * 5.0));
      float a = pow(fall, 3.2) * (0.35 + 0.65 * brush) + pow(fall, 11.0) * fine * 0.9;
      gl_FragColor = vec4(vec3(1.0, 0.075, 0.120), a * 0.62 * uGiantGlow);
      ${FINISH}
    }`, additive({ side: T.BackSide })), 1);
  return { ...own, mesh, corona };
}

// Magnetic loops: plasma climbs from both feet, meets at the crown, then drains and breaks up.
// Each loop is a bundle of thin solid tubes, never a glow. — Claude Opus 5.6
const LOOPS = 14;

function buildLoops(scene, shared, giant, random) {
  const strands = 5;
  const along = 34;
  const around = 4;
  const vertices = [];
  const index = [];
  for (let i = 0; i <= along; i++) for (let j = 0; j < around; j++) vertices.push(i / along, (j / around) * Math.PI * 2, 0);
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      index.push(a, a + around, b, b, a + around, b + around);
    }
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(index);
  geometry.instanceCount = LOOPS * strands;
  const strand = new Float32Array(LOOPS * strands * 4);
  for (let i = 0; i < LOOPS * strands; i++) {
    strand.set([Math.floor(i / strands), (i % strands) / (strands - 1) - 0.5, random() * 20, 0.6 + random() * 0.7], i * 4);
  }
  geometry.setAttribute('aStrand', instanced(strand, 4));
  const footA = Array.from({ length: LOOPS }, () => new T.Vector4(1, 0, 0, 0));
  const footB = Array.from({ length: LOOPS }, () => new T.Vector4(0, 1, 0, 1));
  const { mesh: _giantMesh, corona: _corona, ...giantUniforms } = giant;
  const material = shaderMaterial({ ...shared, ...giantUniforms, uFootA: { value: footA }, uFootB: { value: footB } }, `
    attribute vec4 aStrand;
    uniform float uTime; uniform vec3 uGiant;
    uniform vec4 uFootA[${LOOPS}]; uniform vec4 uFootB[${LOOPS}];
    varying float vU; varying float vSeed; varying float vLife; varying vec3 vNorm; varying vec3 vWorld;
    ${GLSL_NOISE}
    ${GLSL_GIANT_SHAPE}
    vec3 loopPoint(float u, vec4 A, vec4 B, float rise) {
      vec3 up = normalize(A.xyz + B.xyz);
      vec3 side = normalize(cross(B.xyz - A.xyz, up) + vec3(0.0001));
      float arch = pow(max(4.0 * u * (1.0 - u), 0.0), 0.62);
      float wave = sin(u * 8.0 + aStrand.z + uTime * 1.3) * 0.028 + sin(u * 17.0 - uTime * 0.9 + aStrand.z * 3.0) * 0.010;
      vec3 root = giantPoint(normalize(mix(A.xyz, B.xyz, u))) - up * 0.03;
      float h = A.w * rise * (0.72 + 0.42 * aStrand.w);
      return root + up * h * arch + side * arch * (aStrand.y * A.w * 0.62 + wave);
    }
    void main() {
      int k = int(aStrand.x + 0.5);
      vec4 A = uFootA[k], B = uFootB[k];
      float life = B.w;
      float rise = smoothstep(0.0, 0.32, life) * (1.0 - 0.35 * smoothstep(0.7, 1.0, life));
      float u = position.x;
      vec3 p = loopPoint(u, A, B, rise);
      vec3 q = loopPoint(u + 0.02, A, B, rise);
      vec3 tangent = normalize(q - p + vec3(0.00001));
      vec3 s = normalize(cross(tangent, normalize(p - uGiant) + vec3(0.001, 0.002, 0.0)));
      vec3 n = cross(s, tangent);
      vNorm = s * cos(position.y) + n * sin(position.y);
      float thick = 0.0175 * aStrand.w * (1.25 - 0.55 * 4.0 * u * (1.0 - u)) * (1.0 - smoothstep(0.86, 1.0, life)) * step(0.0005, life) * step(life, 0.999);
      p += vNorm * thick;
      vU = u; vSeed = aStrand.z; vLife = life; vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying float vU; varying float vSeed; varying float vLife; varying vec3 vNorm; varying vec3 vWorld;
    uniform float uTime;
    ${GLSL_NOISE}
    void main() {
      float fromFoot = min(vU, 1.0 - vU) * 2.0;
      if (fromFoot > smoothstep(0.0, 0.34, vLife) * 1.06) discard;
      float beads = hsNoise(vec3(fromFoot * 9.0 + uTime * 0.9, vSeed, 1.0));
      if (beads < (smoothstep(0.55, 1.0, vLife) - 0.18) * (0.55 + fromFoot * 0.6)) discard;
      float mu = abs(dot(normalize(vNorm), normalize(cameraPosition - vWorld)));
      vec3 c = mix(vec3(0.95, 0.035, 0.075), vec3(1.9, 0.46, 0.44), smoothstep(0.35, 0.85, beads) * mu);
      c = mix(vec3(0.42, 0.006, 0.05), c, 0.3 + 0.7 * mu);
      gl_FragColor = vec4(hsTone(c), 1.0);
      ${FINISH}
    }`, { side: T.DoubleSide });
  addMesh(scene, geometry, material, 0);
  return { footA, footB };
}

// ---------------------------------------------------------------------------------------------
// Falling gas
// ---------------------------------------------------------------------------------------------

// A stream is a queue of gas parcels in the order they left the giant, drawn as one braided cord.
// Because every point on the cord is a parcel that is really falling, the curve, the near miss and
// the winding into the disc are the simulation itself, not a drawn path. — Claude Opus 5.6
const FREE = 0;
const CAPTURED = 1;

function buildStream(scene, shared, capacity, girth) {
  const nodes = Array.from({ length: capacity }, () => ({
    alive: false, mode: FREE, led: false, strand: 0, age: 0, life: 7, radius: 0, angle: 0, settle: 0, heat: 0, along: 0,
    p: new T.Vector3(), v: new T.Vector3(),
  }));
  const center = new Float32Array(capacity * 2 * 3);
  const tangent = new Float32Array(capacity * 2 * 3);
  const info = new Float32Array(capacity * 2 * 4);
  const side = new Float32Array(capacity * 2 * 3);
  const index = [];
  for (let i = 0; i < capacity; i++) {
    side[i * 6] = -1;
    side[i * 6 + 3] = 1;
    if (i < capacity - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new T.InstancedBufferGeometry();
  const dynamic = (array, size) => new T.BufferAttribute(array, size).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', new T.BufferAttribute(side, 3));
  geometry.setAttribute('aCenter', dynamic(center, 3));
  geometry.setAttribute('aTangent', dynamic(tangent, 3));
  geometry.setAttribute('aInfo', dynamic(info, 4));
  geometry.setIndex(index);
  const braids = 6;
  const braid = new Float32Array(braids * 4);
  for (let i = 0; i < braids; i++) braid.set([(i / braids) * Math.PI * 2, i === 0 ? 0 : 0.75 + (i % 3) * 0.32, i === 0 ? 1.15 : 0.42, i * 3.7], i * 4);
  geometry.setAttribute('aBraid', instanced(braid, 4));
  geometry.instanceCount = braids;
  const material = shaderMaterial({ ...shared, uGirth: { value: girth } }, `
    attribute vec3 aCenter; attribute vec3 aTangent; attribute vec4 aInfo; attribute vec4 aBraid;
    uniform float uTime; uniform float uGirth;
    varying float vSide; varying vec4 vInfo; varying float vSeed;
    void main() {
      vec3 toCam = normalize(cameraPosition - aCenter);
      vec3 dir = normalize(aTangent + vec3(0.00001, 0.00002, 0.0));
      vec3 s = normalize(cross(dir, toCam) + vec3(0.00001));
      vec3 n = cross(s, dir);
      float turn = aBraid.x + aInfo.z * 3.4 + uTime * 0.8;
      float w = aInfo.x * uGirth;
      vec3 p = aCenter + (s * cos(turn) + n * sin(turn)) * aBraid.y * w + s * position.x * w * aBraid.z;
      vSide = position.x; vInfo = aInfo; vSeed = aBraid.w;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying float vSide; varying vec4 vInfo; varying float vSeed;
    uniform float uTime;
    ${GLSL_NOISE}
    void main() {
      float thread = hsNoise(vec3(vSide * 3.6 + vSeed, vInfo.z * 2.2, uTime * 0.25));
      float clot = hsNoise(vec3(vInfo.z * 5.5, vSeed * 2.0, 3.0));
      float body = 1.0 - smoothstep(0.42, 1.0, abs(vSide));
      float a = body * smoothstep(0.22, 0.62, thread + clot * 0.22) * vInfo.w;
      if (a < 0.008) discard;
      float h = vInfo.y;
      vec3 c = mix(vec3(1.0, 0.045, 0.085), vec3(1.0, 0.20, 0.46), smoothstep(0.05, 0.5, h));
      c = mix(c, vec3(0.62, 0.66, 1.0), smoothstep(0.45, 1.0, h));
      c += vec3(0.38, 0.26, 0.32) * smoothstep(0.62, 0.95, clot) * thread;
      gl_FragColor = vec4(c, a * 0.78);
      ${FINISH}
    }`, additive());
  addMesh(scene, geometry, material, 4);
  return { nodes, capacity, head: 0, strand: 0, along: 0, owed: 0, center, tangent, info, geometry };
}

function emitParcel(stream, position, velocity, led) {
  const node = stream.nodes[stream.head];
  stream.head = (stream.head + 1) % stream.capacity;
  stream.along += 0.09;
  node.alive = true;
  node.mode = FREE;
  node.led = led;
  node.strand = stream.strand;
  node.age = 0;
  node.settle = 0;
  node.heat = 0;
  node.along = stream.along;
  node.p.copy(position);
  node.v.copy(velocity);
  return node;
}

function writeStream(stream) {
  const { nodes, capacity, center, tangent, info } = stream;
  let last = null;
  for (let i = 0; i < capacity; i++) {
    const node = nodes[(stream.head + i) % capacity];
    const next = i < capacity - 1 ? nodes[(stream.head + i + 1) % capacity] : null;
    const joined = next && next.alive && node.alive && next.strand === node.strand;
    const joinedBack = last && last.alive && node.alive && last.strand === node.strand;
    const a = joinedBack ? last.p : node.p;
    const b = joined ? next.p : node.p;
    const gap = joined ? node.p.distanceTo(next.p) : 0;
    const gapBack = joinedBack ? node.p.distanceTo(last.p) : 0;
    // Ends taper, and a cord stretched too far thins out and parts. — Claude Opus 5.6
    const whole = joined && joinedBack ? 1 : 0;
    const strength = whole * clamp(1.5 - Math.max(gap, gapBack) * 2.2) * clamp((node.life - node.age) * 0.9);
    const width = whole * (0.35 + 0.65 * clamp(node.age * 2.2)) * (node.mode === CAPTURED ? 0.35 + node.radius * 0.75 : 1);
    for (let k = 0; k < 2; k++) {
      const v = i * 2 + k;
      center[v * 3] = node.p.x; center[v * 3 + 1] = node.p.y; center[v * 3 + 2] = node.p.z;
      tangent[v * 3] = b.x - a.x; tangent[v * 3 + 1] = b.y - a.y; tangent[v * 3 + 2] = b.z - a.z;
      info[v * 4] = width; info[v * 4 + 1] = node.heat; info[v * 4 + 2] = node.along; info[v * 4 + 3] = strength;
    }
    last = node;
  }
  stream.geometry.attributes.aCenter.needsUpdate = true;
  stream.geometry.attributes.aTangent.needsUpdate = true;
  stream.geometry.attributes.aInfo.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------
// The companion and its disc
// ---------------------------------------------------------------------------------------------

function polarGrid(radial, angular) {
  const vertices = [];
  const index = [];
  for (let i = 0; i <= radial; i++) for (let j = 0; j <= angular; j++) vertices.push(i / radial, (j / angular) * Math.PI * 2, 0);
  for (let i = 0; i < radial; i++) {
    for (let j = 0; j < angular; j++) {
      const a = i * (angular + 1) + j;
      index.push(a, a + angular + 1, a + 1, a + 1, a + angular + 1, a + angular + 2);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(index);
  return geometry;
}

function buildCompanion(scene, shared) {
  const own = {
    uSize: { value: 0.17 }, uMass: { value: 0.15 }, uDim: { value: 1 }, uSpin: { value: 0 }, uTremble: { value: 0 },
    uU: { value: new T.Vector3(1, 0, 0) }, uV: { value: new T.Vector3(0, 0, 1) }, uN: { value: new T.Vector3(0, 1, 0) },
    uFill: { value: 0.7 }, uImpact: { value: new T.Vector3(0, 0, 0) },
  };
  const uniforms = { ...shared, ...own };
  addMesh(scene, new T.SphereGeometry(1, 36, 26), shaderMaterial(uniforms, `
    uniform vec3 uStar; uniform float uSize; uniform float uTremble; uniform float uTime; uniform float uSpin;
    uniform vec3 uU; uniform vec3 uV; uniform vec3 uN;
    varying vec3 vLocal; varying vec3 vNorm; varying vec3 vWorld;
    void main() {
      vec3 n = normalize(position);
      float c = cos(uSpin * 1.7), s = sin(uSpin * 1.7);
      vec3 turned = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
      float bulge = 1.0 - 0.14 * n.y * n.y + uTremble * (0.10 * sin(n.y * 7.0 + uTime * 9.0) + 0.06 * sin(turned.x * 9.0 - uTime * 7.0));
      vec3 dir = uU * turned.x + uN * turned.y + uV * turned.z;
      vLocal = n; vNorm = dir;
      vWorld = uStar + dir * uSize * bulge;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying vec3 vLocal; varying vec3 vNorm; varying vec3 vWorld;
    uniform float uMass; uniform float uDim; uniform float uTime;
    ${GLSL_NOISE}
    void main() {
      float mu = max(dot(normalize(vNorm), normalize(cameraPosition - vWorld)), 0.0);
      float bands = hsNoise(vec3(vLocal.xz * 2.4, vLocal.y * 9.0));
      float spots = smoothstep(0.60, 0.84, hsNoise(vLocal * 5.2 + 3.0));
      vec3 c = mix(vec3(0.16, 0.42, 1.25), vec3(1.0, 1.35, 1.9), uMass);
      c *= 0.62 + 0.75 * bands;
      c = mix(c, vec3(2.4, 2.7, 3.2), spots * 0.85);
      c = c * (0.42 + 0.75 * mu) + vec3(0.32, 0.55, 1.4) * pow(1.0 - mu, 3.0);
      gl_FragColor = vec4(hsTone(c * uDim), 1.0);
      ${FINISH}
    }`), 1);

  // Inner gas laps outer gas, so its streaks shear. Two copies of the pattern take turns, each one
  // reset while it is invisible, and the winding never tightens into noise. — Claude Opus 5.6
  addMesh(scene, polarGrid(20, 144), shaderMaterial(uniforms, `
    uniform vec3 uStar; uniform vec3 uU; uniform vec3 uV; uniform vec3 uN;
    uniform float uSize; uniform float uFill; uniform float uSpin;
    varying float vR; varying float vR01; varying float vAng; varying vec3 vWorld;
    void main() {
      float r = mix(uSize * 1.32, max(uSize * 1.4, ${DISC_RADIUS.toFixed(2)} * uFill), position.x);
      float a = position.y;
      float h = (0.055 * sin(a * 2.0 - uSpin * 0.5 + r * 7.0) + 0.022 * sin(a * 5.0 - uSpin * 0.9 - r * 16.0)) * r;
      vWorld = uStar + (uU * cos(a) + uV * sin(a)) * r + uN * h;
      vR = r; vR01 = position.x; vAng = a;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying float vR; varying float vR01; varying float vAng; varying vec3 vWorld;
    uniform vec3 uU; uniform vec3 uV; uniform float uSpin; uniform float uSize; uniform float uDim; uniform float uMass; uniform vec3 uImpact;
    ${GLSL_NOISE}
    float gasLane(float age) {
      float a = vAng - age * 0.42 / pow(vR + 0.05, 1.35);
      vec3 q = vec3(cos(a) * 1.5, sin(a) * 1.5, vR * 21.0);
      return hsNoise(q) * 0.62 + hsNoise(q * vec3(2.6, 2.6, 2.9) + 5.0) * 0.38;
    }
    void main() {
      float f = fract(uSpin * 0.22);
      float g = fract(f + 0.5);
      float gas = mix(gasLane(f * 4.5 + 1.0), gasLane(g * 4.5 + 1.0), abs(f * 2.0 - 1.0));
      float edge = 1.0 - smoothstep(0.55, 1.0, vR01 + (gas - 0.5) * 0.55);
      float body = smoothstep(0.24, 0.60, gas + (1.0 - vR01) * 0.32);
      vec3 flowDir = -uU * sin(vAng) + uV * cos(vAng);
      float toward = dot(flowDir, normalize(cameraPosition - vWorld));
      float hot = pow(1.0 - vR01, 1.7);
      vec3 c = mix(vec3(0.75, 0.030, 0.13), vec3(0.62, 0.18, 1.05), smoothstep(0.0, 0.35, hot));
      c = mix(c, vec3(0.75, 1.15, 2.0) * (1.0 + uMass), smoothstep(0.25, 0.95, hot));
      c *= (0.35 + 1.35 * gas * gas * 1.7) * (1.0 + 0.55 * toward);
      float struck = max(0.0, dot(vec2(cos(vAng), sin(vAng)), uImpact.xy));
      c += vec3(1.7, 0.62, 0.95) * pow(struck, 22.0) * uImpact.z * smoothstep(0.45, 0.85, vR01);
      float a = edge * body * smoothstep(0.0, 0.05, vR01);
      if (a < 0.01) discard;
      gl_FragColor = vec4(hsTone(c * uDim * 1.35), a * 0.94);
      ${FINISH}
    }`, { transparent: true, depthWrite: false, side: T.DoubleSide }), 3);
  return own;
}

// Gas that misses, and gas wasted by a flare, cools into dark globules that stay where they drift.
// They are as hidden as the rest of the dust until light reaches them. — Claude Opus 5.6
const KNOTS = 54;

function buildKnots(scene, shared, random) {
  const base = new T.IcosahedronGeometry(1, 2);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', base.attributes.position);
  geometry.instanceCount = KNOTS;
  const place = new Float32Array(KNOTS * 4);
  const state = new Float32Array(KNOTS * 4);
  const flow = new Float32Array(KNOTS * 3);
  const list = Array.from({ length: KNOTS }, (_, i) => {
    state[i * 4 + 1] = random() * 50;
    return { p: new T.Vector3(0, 0, -20), v: new T.Vector3(), size: 0, target: 0, heat: 0, shocked: false };
  });
  const aPlace = instanced(place, 4).setUsage(T.DynamicDrawUsage);
  const aState = instanced(state, 4).setUsage(T.DynamicDrawUsage);
  const aFlow = instanced(flow, 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('aPlace', aPlace);
  geometry.setAttribute('aState', aState);
  geometry.setAttribute('aFlow', aFlow);
  addMesh(scene, geometry, shaderMaterial(shared, `
    attribute vec4 aPlace; attribute vec4 aState; attribute vec3 aFlow;
    varying vec3 vWorld; varying vec3 vNorm; varying float vHeat;
    ${GLSL_NOISE}
    void main() {
      vec3 n = normalize(position);
      float lump = 0.62 + 0.85 * hsNoise(n * 1.9 + aState.y);
      vec3 p = n * lump;
      float speed = length(aFlow);
      vec3 dir = aFlow / max(speed, 0.001);
      p += dir * dot(p, dir) * min(speed * 1.4, 2.6);
      vWorld = aPlace.xyz + p * aPlace.w;
      vNorm = n; vHeat = aState.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying vec3 vWorld; varying vec3 vNorm; varying float vHeat;
    ${GLSL_NOISE}
    ${GLSL_LIGHT}
    ${GLSL_SKY}
    void main() {
      vec3 view = normalize(cameraPosition - vWorld);
      vec3 n = normalize(vNorm + (vec3(hsNoise(vWorld * 26.0), hsNoise(vWorld * 26.0 + 9.0), hsNoise(vWorld * 26.0 + 17.0)) - 0.5) * 0.9);
      float mu = max(dot(n, view), 0.0);
      vec3 glowing = mix(vec3(0.85, 0.030, 0.10), vec3(1.7, 0.42, 0.62), smoothstep(0.3, 1.0, vHeat));
      vec3 c = hsLight(vWorld, n, 0.2) * vec3(0.95, 0.62, 0.95);
      c += glowing * vHeat * (0.25 + mu);
      gl_FragColor = vec4(hsSky(-view) + hsTone(c), 1.0);
      ${FINISH}
    }`), 0);
  return { list, place, state, flow, aPlace, aState, aFlow, next: 0 };
}

function dropKnot(knots, position, velocity, size, heat) {
  const knot = knots.list[knots.next];
  knots.next = (knots.next + 1) % KNOTS;
  knot.p.copy(position);
  knot.v.copy(velocity);
  knot.size = 0;
  knot.target = size;
  knot.heat = heat;
  knot.shocked = false;
  return knot;
}

// ---------------------------------------------------------------------------------------------
// The hidden sculptures
// ---------------------------------------------------------------------------------------------

function latticeNoise(random) {
  const size = 16;
  const lattice = Float32Array.from({ length: size ** 3 }, () => random());
  const at = (x, y, z) => lattice[(x & 15) + (y & 15) * size + (z & 15) * size * size];
  const noise = (x, y, z) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const u = ease(x - ix), v = ease(y - iy), w = ease(z - iz);
    return lerp(
      lerp(lerp(at(ix, iy, iz), at(ix + 1, iy, iz), u), lerp(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), u), v),
      lerp(lerp(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), u), lerp(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), u), v), w);
  };
  return (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 3, y * 2.1 + 7, z * 2.1 + 1) * 0.29 + noise(x * 4.3 + 5, y * 4.3, z * 4.3 + 9) * 0.16;
}

// Everything is one merged mesh, so the whole hidden landscape costs a single draw. The pieces are
// placed by distance from the companion, because distance decides the order they are revealed in:
// near frame, hanging tower, arch, floor, far towers, and last the wall behind it all.
// — Claude Opus 5.6
function dustGeometry(random) {
  const noise = latticeNoise(random);
  const positions = [];
  const traits = [];
  const index = [];
  const point = new T.Vector3();

  function surface(columns, rows, wrapped, lace, tone, place) {
    const base = positions.length / 3;
    const across = wrapped ? columns : columns + 1;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < across; i++) {
        place(i / columns, j / rows, point);
        positions.push(point.x, point.y, point.z);
        traits.push(lace, tone, random());
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const a = base + j * across + i;
        const b = base + j * across + ((i + 1) % across);
        index.push(a, b, a + across, b, b + across, a + across);
      }
    }
  }

  // A pillar with knuckles, overhangs and a heavy head, narrowing where the wind has been at it.
  function tower(x, y, z, height, girth, leanX, leanZ, tone) {
    const seed = random() * 40;
    surface(22, 44, true, 0, tone, (u, v, out) => {
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const lift = v * height;
      const wobble = girth * 1.5;
      const cx = x + leanX * v * v + (noise(seed, v * 2.4, 1) - 0.5) * wobble;
      const cz = z + leanZ * v * v + (noise(seed + 9, v * 2.4, 4) - 0.5) * wobble;
      const waist = 1.35 - 0.85 * v + 0.55 * Math.exp(-((v - 0.86) ** 2) / 0.010);
      const lumps = 0.38 + 1.25 * noise(ca * 1.1 + seed, v * Math.abs(height) * 0.85 / girth * 0.55, sa * 1.1 + seed);
      const crown = Math.sqrt(Math.max(0, 1 - v ** 14));
      const r = girth * waist * lumps * crown;
      out.set(cx + ca * r, y + lift + (noise(ca + seed, sa, v * 5) - 0.5) * girth * 1.1 * v, cz + sa * r);
    });
  }

  function arch(x, y, z, reach, height, girth, turn, tone) {
    const seed = random() * 40;
    const ct = Math.cos(turn), st = Math.sin(turn);
    surface(12, 76, true, 0, tone, (u, v, out) => {
      const a = u * Math.PI * 2;
      const sweep = v * Math.PI;
      const thick = girth * (0.55 + 0.75 * Math.abs(Math.cos(sweep)) ** 1.5) * (0.35 + 1.3 * noise(Math.cos(a) * 0.9 + seed, v * 11, Math.sin(a) * 0.9));
      const radial = Math.cos(a) * thick;
      const wander = (noise(seed + 3, v * 4, 2) - 0.5) * girth * 3.2;
      const px = -Math.cos(sweep) * (reach + radial);
      const pz = Math.sin(a) * thick + wander;
      out.set(x + px * ct - pz * st, y + Math.sin(sweep) * (height + radial) + (noise(seed, v * 6, 8) - 0.5) * girth * 1.4, z + px * st + pz * ct);
    });
  }

  function veil(columns, rows, lace, tone, place) {
    const seed = random() * 40;
    surface(columns, rows, false, lace, tone, (u, v, out) => place(u, v, seed, out));
  }

  // Near frame: dark shapes across the giant that hint something solid is out there.
  tower(-2.72, -3.0, 2.25, 2.15, 0.36, 0.34, -0.2, 0.15);
  tower(-3.32, -3.1, 2.0, 2.75, 0.42, 0.16, 0.1, 0.05);
  // A cathedral group on the right, stepped so its heads catch the light one after another.
  tower(2.55, -5.2, -2.2, 5.9, 0.50, -0.45, 0.3, 0.35);
  tower(3.45, -5.4, -2.9, 7.4, 0.62, -0.25, 0.2, 0.55);
  tower(4.55, -5.4, -3.4, 6.1, 0.55, 0.35, 0.1, 0.25);
  // One that hangs from above, behind the companion's shoulder.
  tower(1.75, 6.2, -4.2, -4.6, 0.55, -0.55, 0.5, 0.8);
  // Tall far towers seen between the giant and the companion.
  tower(-1.35, -8.0, -6.2, 9.9, 0.74, 0.6, 0.4, 0.6);
  tower(-2.55, -8.0, -7.0, 8.2, 0.68, -0.3, 0.2, 0.9);
  tower(6.6, -11.0, -9.6, 15.2, 1.15, -1.0, 0.4, 0.75);
  arch(0.55, -2.9, -4.7, 3.35, 5.0, 0.36, 0.22, 0.85);
  arch(-2.2, -6.0, -9.6, 6.6, 9.4, 0.62, -0.3, 0.2);

  // A rolling floor: the shell of light crosses it like a wave going up a beach.
  veil(76, 30, 0.25, 0.45, (u, v, seed, out) => {
    const x = lerp(-10, 11, u);
    const z = lerp(0.6, -11.5, v);
    const swell = noise(x * 0.34 + seed, 2, z * 0.42) * 2.1 + Math.abs(noise(x * 0.8, seed, z * 0.5) - 0.5) * 1.5;
    out.set(x, -3.35 - v * 1.1 + swell, z);
  });
  // Two hanging curtains with deep pleats.
  veil(72, 24, 0.8, 0.7, (u, v, seed, out) => {
    const x = lerp(-7.5, 1.4, u);
    const pleat = Math.sin(u * 21 + noise(u * 5, seed, 1) * 7) * 0.48 * (0.4 + v);
    out.set(x + (noise(u * 3, v * 2, seed) - 0.5) * 0.9, lerp(6.6, 0.55 + noise(u * 4, seed, 3) * 2.2, v), -8.0 + pleat + noise(u * 4, v * 3, seed) * 1.5);
  });
  veil(60, 24, 0.75, 0.3, (u, v, seed, out) => {
    const x = lerp(3.0, 9.4, u);
    const pleat = Math.sin(u * 17 + noise(u * 5, seed, 6) * 6) * 0.42 * (0.4 + v);
    out.set(x - v * 0.8, lerp(6.2, 0.9 + noise(u * 4, seed, 2) * 1.8, v), -6.6 + pleat + noise(u * 4, v * 3, seed) * 1.3);
  });
  // The last thing the light finds: a billowing lacework that closes the whole far side. Most of it is
  // holes, so ordinary stars still show through while it is dark.
  veil(80, 34, 1.24, 0.5, (u, v, seed, out) => {
    const x = lerp(-15, 15, u);
    const y = lerp(-15, 15, v);
    const billow = noise(x * 0.21 + seed, y * 0.24, 1);
    const crease = Math.abs(noise(x * 0.4, y * 0.34 + seed, 5) - 0.5);
    out.set(x, y, -14.6 + billow * 3.6 + crease * 4.2);
  });

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aTrait', new T.Float32BufferAttribute(traits, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function buildDust(scene, shared, random) {
  const own = { uEmber: { value: 1 }, uGiantSize: { value: 2.55 } };
  const material = shaderMaterial({ ...shared, ...own }, `
    attribute vec3 aTrait;
    uniform vec3 uStar; uniform float uShockR;
    varying vec3 vWorld; varying vec3 vNorm; varying vec3 vTrait; varying vec3 vHome; varying float vRest;
    ${GLSL_NOISE}
    void main() {
      vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
      vHome = p;
      vec3 away = p - uStar;
      vRest = length(away);
      vec3 dir = away / max(vRest, 0.001);
      float hit = clamp((uShockR - vRest) / 3.2, 0.0, 1.0);
      if (hit > 0.0) {
        float drag = hsNoise(p * 1.7);
        vec3 curl = vec3(hsNoise(p * 1.1 + 5.0), hsNoise(p * 1.1 + 11.0), hsNoise(p * 1.1 + 23.0)) - 0.5;
        p += dir * hit * hit * (0.25 + 1.9 * drag * drag) + curl * hit * 0.8;
      }
      vWorld = p;
      vNorm = normalize(mat3(modelMatrix) * normal);
      vTrait = aTrait;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying vec3 vWorld; varying vec3 vNorm; varying vec3 vTrait; varying vec3 vHome; varying float vRest;
    uniform float uEmber; uniform float uGiantSize;
    ${GLSL_NOISE}
    ${GLSL_LIGHT}
    ${GLSL_SKY}
    void main() {
      if (vTrait.x > 0.0) {
        float weave = hsNoise(vHome * vec3(1.5, 0.55, 1.5)) * 0.65 + hsNoise(vHome * vec3(5.2, 1.1, 5.2) + 3.0) * 0.35;
        if (weave < vTrait.x * 0.46) discard;
      }
      vec3 ray = normalize(vWorld - cameraPosition);
      vec3 col = hsSky(ray);
      float torn = uShockR - vRest;
      bool lit = uLightR > vRest && uLightR < vRest + 7.0;
      for (int i = 0; i < ${ECHOES}; i++) {
        float ex = uEcho[i].w - length(uEcho[i].xyz - vWorld);
        if (ex > 0.0 && ex < 2.6) lit = true;
      }
      vec3 n = normalize(vNorm);
      if (dot(n, ray) > 0.0) n = -n;

      if (lit) {
        // Weathered grain: fine relief is added only while there is light to see it by.
        vec3 q = vHome * 2.6;
        vec3 bump = vec3(hsFbm(q), hsFbm(q + 19.0), hsFbm(q + 37.0)) - 0.5;
        vec3 fine = vec3(hsNoise(vHome * 13.0), hsNoise(vHome * 13.0 + 5.0), hsNoise(vHome * 13.0 + 9.0)) - 0.5;
        vec3 rough = normalize(n + bump * 1.9 + fine * 0.55);
        float strata = hsNoise(vec3(vHome.x * 0.7, vHome.y * 5.5 + bump.x * 5.0, vHome.z * 0.7));
        vec3 stone = mix(vec3(1.05, 0.30, 0.46), vec3(0.62, 0.42, 1.10), smoothstep(0.2, 0.75, vTrait.y + bump.y * 0.7));
        stone = mix(stone, vec3(0.42, 0.95, 1.10), smoothstep(0.58, 0.82, strata) * 0.6);
        stone *= 0.45 + 0.75 * strata;
        vec3 light = hsLight(vWorld, rough, 0.08);
        float skim = pow(1.0 - abs(dot(n, ray)), 3.0);
        light += hsLight(vWorld, ray, 0.0) * skim * 0.6;
        col += hsTone(light * stone * 1.15);
      }

      vec3 fromGiant = uGiant - vWorld;
      float gd = length(fromGiant);
      float warm = max(0.0, dot(n, fromGiant / gd)) * exp(-max(gd - uGiantSize, 0.0) * 1.25) * uGiantGlow;
      col += vec3(0.42, 0.012, 0.030) * warm;

      // The shock arrives long after the light did. It combs stone into strands along its own
      // direction of travel. Near sculptures are destroyed; far ones survive as glowing tatters.
      if (torn > -0.6) {
        vec3 dir = normalize(vHome - uStar);
        float strand = hsNoise(dir * 34.0 + vRest * 0.55) * 0.62 + hsNoise(dir * 90.0 + vRest * 0.9) * 0.38;
        float push = torn + (strand - 0.5) * 1.5;
        float left = mix(1.05, 0.63, smoothstep(4.5, 9.0, vRest));
        float bite = min(smoothstep(0.1, 2.3, push) * 1.1, left);
        if (strand < bite) discard;
        float front = smoothstep(-0.35, 0.15, push) * (1.0 - smoothstep(0.5, 2.6, push));
        float ember = smoothstep(0.4, 2.4, push) * 0.34 * uEmber;
        vec3 hue = mix(vec3(1.35, 0.06, 0.20), vec3(0.42, 0.20, 1.45), smoothstep(0.25, 0.65, vTrait.y));
        hue = mix(hue, vec3(0.16, 1.05, 1.45), smoothstep(0.62, 0.82, strand + vTrait.y * 0.15));
        float rim = 1.0 - smoothstep(0.0, 0.16, strand - bite);
        col += hsTone(hue * (front * (0.55 + 1.9 * rim) + ember * (0.4 + rim)));
      }
      gl_FragColor = vec4(col, 1.0);
      ${FINISH}
    }`, { side: T.DoubleSide });
  const mesh = addMesh(scene, dustGeometry(random), material, 0);
  return { ...own, mesh };
}

// Fine motes hang through the whole volume. Each glints once as a shell of light passes it, which is
// what makes the empty space between the sculptures show the light moving. — Claude Opus 5.6
function buildMotes(scene, shared, random) {
  const count = 3600;
  const place = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const z = 4.2 - Math.pow(random(), 0.8) * 16;
    const spread = (8 - z) / 8;
    place.set([(random() * 2 - 1) * 4.3 * spread, (random() * 2 - 1) * 3.4 * spread, z, (0.0065 + Math.pow(random(), 4) * 0.017) * Math.sqrt(spread)], i * 4);
  }
  const geometry = quadInstances(count);
  geometry.setAttribute('aPlace', instanced(place, 4));
  addMesh(scene, geometry, shaderMaterial(shared, `
    attribute vec4 aPlace;
    varying vec2 vQuad; varying vec3 vTone;
    ${GLSL_LIGHT}
    void main() {
      vec3 p = aPlace.xyz;
      p += 0.07 * vec3(sin(uTime * 0.21 + p.y * 3.0), cos(uTime * 0.17 + p.x * 3.0), 0.0);
      vec3 away = p - uStar;
      float d = length(away);
      vec3 dir = away / max(d, 0.001);
      float swept = clamp(uShockR - d, 0.0, 6.0);
      p += dir * swept * 0.42;
      float x = uLightR - d;
      vec3 c = hsShellTint(x * 1.6) * hsShell(x, 0.42) * 1.25;
      for (int i = 0; i < ${ECHOES}; i++) {
        float ed = length(uEcho[i].xyz - p);
        c += uEchoTone[i].rgb * hsShell(uEcho[i].w - ed, 0.16) * max(0.0, 1.0 - ed / max(uEchoTone[i].w, 0.01)) * 0.8;
      }
      float shocked = smoothstep(0.0, 0.2, swept) * exp(-swept * 1.1);
      c += vec3(0.95, 0.28, 0.62) * shocked;
      float power = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
      // The trailing side of a swept mote is drawn out along its path.
      vec3 across = normalize(cross(dir, normalize(cameraPosition - p)) + vec3(0.0001));
      float size = aPlace.w * (0.45 + 0.8 * power) * step(0.012, power);
      p += (across * position.x + cross(across, normalize(cameraPosition - p)) * position.y * (1.0 + 7.0 * shocked)) * size;
      vQuad = position.xy; vTone = c;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying vec2 vQuad; varying vec3 vTone;
    void main() {
      float a = 1.0 - smoothstep(0.35, 1.0, length(vQuad));
      gl_FragColor = vec4(min(vTone, vec3(1.6)), a);
      ${FINISH}
    }`, additive()), 5);
}

// ---------------------------------------------------------------------------------------------
// The remnant
// ---------------------------------------------------------------------------------------------

// The remnant's shape comes from how the star was fed. The side that took the meal is dense, so the
// blast is dented there and escapes as a long open plume on the far side. A meal taken from all
// round gives a rounder, many-lobed shell. The sense of the swirl twists the whole web.
// Every filament and knot goes through these same functions. — Claude Opus 5.6
const GLSL_REMNANT = `
uniform float uTime; uniform vec3 uStar; uniform vec3 uGiant;
uniform vec3 uFeed; uniform float uBias; uniform float uLobes; uniform float uTwist;
uniform float uSpan; uniform float uReveal; uniform float uGather; uniform vec3 uBeam; uniform vec4 uNest;
uniform vec4 uComb[${COMBS}]; uniform vec2 uCombDir[${COMBS}];
float remnantReach(vec3 dir) {
  float f = dot(dir, uFeed);
  float plume = smoothstep(0.15, 1.0, -f);
  float dent = smoothstep(0.0, 0.95, f);
  float around = atan(dir.y, dir.x);
  float lobes = cos(around * uLobes + uTwist * 1.7) * (0.24 - 0.13 * uBias);
  return 1.0 + uBias * (1.05 * plume * plume - 0.46 * dent) + lobes * (1.0 - abs(dir.z) * 0.6);
}
vec3 remnantPoint(vec3 dir, float rad) {
  float turn = uTwist * (1.15 - rad) * 0.95;
  float c = cos(turn), s = sin(turn);
  dir = vec3(dir.x * c - dir.y * s, dir.x * s + dir.y * c, dir.z);
  vec3 p = dir * remnantReach(dir) * rad * uSpan;
  p.z *= 0.82;
  return uStar + p;
}
vec3 combed(vec3 p, out float touched) {
  touched = 0.0;
  for (int i = 0; i < ${COMBS}; i++) {
    if (uComb[i].w > 0.002) {
      vec2 off = p.xy - uComb[i].xy;
      float w = exp(-dot(off, off) / 0.17) * uComb[i].w;
      vec2 dir = uCombDir[i];
      float teeth = 0.62 + 0.38 * sin(dot(off, vec2(-dir.y, dir.x)) * 38.0);
      p.xy += dir * w * teeth * 0.46;
      touched += w;
    }
  }
  return p;
}
vec3 nested(vec3 p, float seed) {
  vec3 off = p - uNest.xyz;
  float w = uNest.w * 0.86 * exp(-dot(off, off) / 0.10);
  float a = seed * 17.0 + p.y * 9.0;
  return mix(p, uNest.xyz + vec3(cos(a), sin(a) * 1.25, sin(a * 1.7)) * 0.095, w);
}
vec3 gathered(vec3 p, float seed, out float gone) {
  gone = smoothstep(seed * 0.5, seed * 0.5 + 0.46, uGather);
  vec3 goal = fract(seed * 7.31) < 0.74 ? uGiant : uStar;
  vec3 off = (p - goal) * (1.0 - gone);
  float a = gone * (2.2 + seed);
  float c = cos(a), s = sin(a);
  return goal + vec3(off.x * c - off.y * s, off.x * s + off.y * c, off.z);
}
float beamed(vec3 p) {
  vec3 away = normalize(p - uStar + vec3(0.0001));
  float m = abs(dot(away, uBeam));
  return pow(m, 34.0);
}
vec3 remnantHue(vec3 p, float rad, float tone) {
  float side = dot(normalize(p - uStar + vec3(0.0001)), uFeed) * uBias;
  float k = rad * 0.95 + (tone - 0.5) * 0.85 - side * 0.30;
  vec3 c = mix(vec3(0.10, 0.80, 1.05), vec3(0.44, 0.20, 1.10), smoothstep(0.22, 0.62, k));
  return mix(c, vec3(1.15, 0.060, 0.20), smoothstep(0.60, 1.0, k));
}
`;

function buildFilaments(scene, shared, remnant, random) {
  const count = 470;
  const steps = 24;
  const vertices = [];
  const index = [];
  for (let i = 0; i <= steps; i++) vertices.push(i / steps, -1, 0, i / steps, 1, 0);
  for (let i = 0; i < steps; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(index);
  geometry.instanceCount = count;
  const dirs = new Float32Array(count * 3);
  const sides = new Float32Array(count * 3);
  const kinds = new Float32Array(count * 4);
  const dir = new T.Vector3();
  const side = new T.Vector3();
  for (let i = 0; i < count; i++) {
    randomUnit(random, dir);
    randomUnit(random, side).cross(dir).normalize();
    dirs.set([dir.x, dir.y, dir.z], i * 3);
    sides.set([side.x, side.y, side.z], i * 3);
    // The sign of the first value separates fingers, which point outward, from the web they feed.
    const finger = random() < 0.42;
    kinds.set([finger ? -(0.2 + random() * 0.35) : 0.45 + random() * 0.95, finger ? 0.16 + random() * 0.42 : 0.55 + random() * 0.5, random(), random()], i * 4);
  }
  geometry.setAttribute('aDir', instanced(dirs, 3));
  geometry.setAttribute('aAlong', instanced(sides, 3));
  geometry.setAttribute('aKind', instanced(kinds, 4));
  addMesh(scene, geometry, shaderMaterial({ ...shared, ...remnant }, `
    attribute vec3 aDir; attribute vec3 aAlong; attribute vec4 aKind;
    varying float vT; varying float vV; varying float vRad; varying float vSeed; varying float vTouched; varying float vShown; varying vec3 vWorld;
    ${GLSL_REMNANT}
    vec3 strandPoint(float t, out float rad, out float touched, out float gone) {
      float seed = aKind.z;
      vec3 across = cross(aDir, aAlong);
      float bend = 0.17 * sin(t * 6.0 + seed * 40.0) + 0.065 * sin(t * 15.0 + seed * 90.0 + uTime * 0.08);
      vec3 dir;
      if (aKind.x < 0.0) {
        dir = normalize(aDir + aAlong * bend * 0.8 + across * 0.12 * sin(t * 9.0 + seed * 25.0));
        rad = mix(aKind.y, 0.92 + 0.26 * fract(seed * 13.0), t);
      } else {
        dir = normalize(aDir + aAlong * (t - 0.5) * aKind.x + across * bend);
        rad = aKind.y + 0.13 * sin(t * 8.0 + seed * 60.0) + 0.05 * sin(t * 21.0 + seed * 31.0);
      }
      vec3 p = remnantPoint(dir, rad);
      p = nested(combed(p, touched), seed);
      return gathered(p, aKind.w, gone);
    }
    void main() {
      float t = position.x;
      float rad, touched, gone, r2, t2, g2;
      vec3 p = strandPoint(t, rad, touched, gone);
      vec3 q = strandPoint(t + 0.02, r2, t2, g2);
      vec3 view = normalize(cameraPosition - p);
      vec3 s = normalize(cross(normalize(q - p + vec3(0.00001)), view) + vec3(0.00001));
      // Growth order: the inner web first, and each strand from its root to its tip.
      float order = (aKind.x < 0.0 ? aKind.y : aKind.y * 0.8) * 0.62 + aKind.z * 0.20;
      vShown = clamp((uReveal - order) / 0.30, 0.0, 1.0) * 1.05;
      float taper = pow(max(sin(3.14159 * clamp(t, 0.0, 1.0)), 0.0), 0.55);
      if (aKind.x < 0.0) taper = (1.0 - t * 0.55) * smoothstep(0.0, 0.08, t) * (1.0 + 1.5 * smoothstep(0.84, 0.95, t)) * (1.0 - smoothstep(0.96, 1.0, t));
      float width = (0.0058 + 0.0098 * fract(aKind.w * 9.0)) * taper * (1.0 - gone * 0.85) * step(0.001, vShown) * step(gone, 0.995);
      width *= 1.0 + 0.55 * min(touched, 1.0);
      p += s * position.y * width;
      vT = t; vV = position.y; vRad = rad; vSeed = aKind.z; vTouched = touched; vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying float vT; varying float vV; varying float vRad; varying float vSeed; varying float vTouched; varying float vShown; varying vec3 vWorld;
    ${GLSL_NOISE}
    ${GLSL_REMNANT}
    void main() {
      if (vT > vShown) discard;
      float edge = 1.0 - smoothstep(0.45, 1.0, abs(vV));
      float core = 1.0 - smoothstep(0.0, 0.42, abs(vV));
      float knots = hsNoise(vec3(vT * 16.0, vSeed * 60.0, uTime * 0.06));
      float gleam = smoothstep(0.58, 0.88, knots);
      vec3 c = remnantHue(vWorld, vRad, fract(vSeed * 5.7));
      float ripple = pow(0.5 + 0.5 * cos((vRad - uTime * 0.075) * 12.566), 10.0);
      float power = 0.24 + 0.55 * knots + 0.9 * gleam + 0.55 * ripple + 1.35 * beamed(vWorld) + 0.7 * min(vTouched, 1.2);
      float fresh = 1.0 - smoothstep(0.0, 0.12, vShown - vT);
      c = c * power + vec3(0.62, 0.75, 0.95) * core * (0.45 * gleam + 0.45 * beamed(vWorld) + 0.8 * fresh * step(vShown, 1.04));
      gl_FragColor = vec4(c, edge * (0.55 + 0.45 * core));
      ${FINISH}
    }`, additive()), 6);
}

// Cometary knots: dense heads with short tails blown away from the pulsar. — Claude Opus 5.6
function buildEjecta(scene, shared, remnant, random) {
  const count = 1500;
  const dirs = new Float32Array(count * 4);
  const kinds = new Float32Array(count * 4);
  const dir = new T.Vector3();
  for (let i = 0; i < count; i++) {
    randomUnit(random, dir);
    dirs.set([dir.x, dir.y, dir.z, 0.25 + Math.pow(random(), 0.6) * 0.92], i * 4);
    kinds.set([0.0045 + Math.pow(random(), 5) * 0.019, random(), random(), 1.5 + random() * 5], i * 4);
  }
  const geometry = quadInstances(count);
  geometry.setAttribute('aDir', instanced(dirs, 4));
  geometry.setAttribute('aKind', instanced(kinds, 4));
  addMesh(scene, geometry, shaderMaterial({ ...shared, ...remnant }, `
    attribute vec4 aDir; attribute vec4 aKind;
    varying vec2 vQuad; varying vec3 vTone;
    ${GLSL_REMNANT}
    void main() {
      float touched, gone;
      vec3 p = remnantPoint(aDir.xyz, aDir.w + 0.02 * sin(uTime * 0.2 + aKind.y * 30.0));
      p = gathered(nested(combed(p, touched), aKind.y), aKind.z, gone);
      float shown = smoothstep(aDir.w * 0.62, aDir.w * 0.62 + 0.12, uReveal) * step(gone, 0.99);
      vec3 view = normalize(cameraPosition - p);
      vec3 away = normalize(p - uStar + vec3(0.0001));
      vec3 s = normalize(cross(away, view) + vec3(0.0001));
      vec3 u = cross(view, s);
      float lit = beamed(p);
      p += (s * position.x + u * (position.y * aKind.w * 0.5 + aKind.w * 0.35)) * aKind.x * shown * (1.0 + 0.5 * min(touched, 1.0) + 0.5 * lit);
      vQuad = position.xy;
      vTone = remnantHue(p, aDir.w, aKind.y) * (0.75 + 1.6 * lit + touched) + vec3(0.18, 0.20, 0.28);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `
    varying vec2 vQuad; varying vec3 vTone;
    void main() {
      // The outline narrows from a round head into a pointed tail.
      float along = vQuad.y * 0.5 + 0.5;
      float girth = along < 0.16 ? sqrt(max(0.0, 1.0 - pow(1.0 - along / 0.16, 2.0))) : pow(1.0 - (along - 0.16) / 0.84, 1.4);
      float a = (1.0 - smoothstep(0.55, 1.0, abs(vQuad.x) / max(girth, 0.001))) * (1.0 - along * 0.8);
      if (a < 0.01) discard;
      gl_FragColor = vec4(vTone + vec3(0.7) * (1.0 - smoothstep(0.0, 0.3, along)), a);
      ${FINISH}
    }`, additive()), 6);
}

// The pulsar's wind: broken arcs that travel outward and pile up in a torn, tilted ring. The same
// jets answer a flare on the living companion, so they are familiar by the time the pulsar has them.
// — Claude Opus 5.6
function buildWind(scene, shared, companion) {
  const own = { uWind: { value: 0 }, uJet: { value: 0 }, uJetPower: { value: 0 }, uFlow: { value: 0 } };
  const uniforms = { ...shared, ...companion, ...own };
  addMesh(scene, polarGrid(26, 120), shaderMaterial(uniforms, `
    uniform vec3 uStar; uniform vec3 uU; uniform vec3 uV; uniform vec3 uN; uniform float uWind; uniform float uFlow;
    varying float vR01; varying float vAng; varying vec3 vWorld;
    void main() {
      float a = position.y;
      float r = mix(0.10, 1.16, position.x) * uWind;
      float lift = sin(a * 3.0 + position.x * 5.0 - uFlow * 0.4) * 0.030 + sin(position.x * 26.0 - uFlow * 2.2 + a) * 0.012;
      vWorld = uStar + (uU * cos(a) + uV * sin(a)) * r * (1.0 + 0.05 * sin(a * 2.0 + 1.0)) + uN * lift * uWind;
      vR01 = position.x; vAng = a;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying float vR01; varying float vAng; varying vec3 vWorld;
    uniform vec3 uU; uniform vec3 uV; uniform float uWind; uniform float uFlow; uniform float uJetPower;
    ${GLSL_NOISE}
    void main() {
      vec2 around = vec2(cos(vAng), sin(vAng));
      float tear = hsNoise(vec3(around * 3.2, vR01 * 5.0 - uFlow * 0.30));
      float fine = hsNoise(vec3(around * 11.0, vR01 * 16.0 - uFlow * 1.0));
      float crest = 0.5 + 0.5 * sin(vR01 * 34.0 - uFlow * 2.4 + tear * 3.4);
      float arcs = pow(crest, 7.0) * smoothstep(0.36, 0.64, tear) * (1.0 - smoothstep(0.35, 1.0, vR01));
      float ringAt = vR01 - 0.40 - (tear - 0.5) * 0.085;
      float ring = exp(-ringAt * ringAt / 0.0012) * (0.35 + 1.1 * fine) + exp(-ringAt * ringAt / 0.012) * 0.26 * tear;
      float toward = dot(-uU * around.y + uV * around.x, normalize(cameraPosition - vWorld));
      float sheet = 0.075 * (1.0 - smoothstep(0.1, 0.9, vR01)) * fine;
      float a = (ring * 0.9 + arcs * (0.55 + 0.6 * uJetPower) + sheet) * (1.0 + 0.6 * toward) * uWind;
      if (a < 0.006) discard;
      vec3 c = mix(vec3(0.42, 0.95, 1.15), vec3(0.55, 0.26, 1.10), smoothstep(0.25, 0.85, vR01));
      gl_FragColor = vec4(c + vec3(0.35) * ring * fine, min(a, 1.0));
      ${FINISH}
    }`, additive()), 7);

  const steps = 40;
  const around = 12;
  const vertices = [];
  const index = [];
  for (let i = 0; i <= steps; i++) for (let j = 0; j < around; j++) vertices.push(i / steps, (j / around) * Math.PI * 2, 0);
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      index.push(a, a + around, b, b, a + around, b + around);
    }
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(index);
  geometry.instanceCount = 4;
  geometry.setAttribute('aPole', instanced(new Float32Array([1, 0, -1, 0, 1, 1, -1, 1]), 2));
  addMesh(scene, geometry, shaderMaterial(uniforms, `
    attribute vec2 aPole;
    uniform vec3 uStar; uniform vec3 uU; uniform vec3 uV; uniform vec3 uN; uniform float uJet; uniform float uFlow; uniform float uSize;
    varying float vT; varying float vAng; varying vec3 vNorm; varying vec3 vWorld; varying float vSheath;
    void main() {
      float t = position.x;
      float a = position.y;
      float sway = t * t * 0.16;
      vec3 spine = uN * aPole.x * (uSize * 0.8 + t * uJet)
        + (uU * sin(t * 6.0 - uFlow * 0.9 + aPole.x) + uV * cos(t * 4.6 - uFlow * 0.7)) * sway * min(uJet, 1.5);
      float r = (0.010 + 0.050 * pow(t, 0.8) + 0.012 * sin(t * 21.0 - uFlow * 5.0) * t) * (aPole.y > 0.5 ? 2.1 : 0.8);
      r *= smoothstep(0.0, 0.12, uJet) * (1.0 - 0.7 * smoothstep(0.75, 1.0, t));
      vNorm = uU * cos(a) + uV * sin(a);
      vWorld = uStar + spine + vNorm * r;
      vT = t; vAng = a; vSheath = aPole.y;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying float vT; varying float vAng; varying vec3 vNorm; varying vec3 vWorld; varying float vSheath;
    uniform float uFlow; uniform float uJetPower; uniform float uJet;
    ${GLSL_NOISE}
    void main() {
      float mu = abs(dot(normalize(vNorm), normalize(cameraPosition - vWorld)));
      float along = vT * max(uJet, 0.2);
      float clots = hsNoise(vec3(along * 7.0 - uFlow * 2.6, cos(vAng + along * 4.0) * 1.3, sin(vAng + along * 4.0) * 1.3 + vSheath * 9.0));
      float thread = smoothstep(0.46, 0.70, clots);
      float a = vSheath > 0.5 ? thread * (1.0 - mu * 0.55) * 0.40 : (0.28 + 0.75 * clots) * mu;
      a *= (1.0 - smoothstep(0.55, 1.0, vT)) * (0.62 + 0.5 * uJetPower) * smoothstep(0.02, 0.15, uJet);
      if (a < 0.006) discard;
      vec3 c = mix(vec3(0.72, 1.02, 1.15), vec3(0.50, 0.24, 1.15), smoothstep(0.1, 0.9, vT + vSheath * 0.25));
      gl_FragColor = vec4(c, min(a, 1.0));
      ${FINISH}
    }`, additive()), 7);
  return own;
}

// The star's own layers leaving: solid, fingered, cooling from blue-white to crimson as it thins.
// It hides the moment the companion becomes a pulsar, then opens to show it. — Claude Opus 5.6
function buildFireball(scene, shared) {
  const own = { uBall: { value: 0 }, uBallAge: { value: 0 }, uBallFeed: { value: new T.Vector3(-1, 0, 0) }, uBallBias: { value: 0 } };
  addMesh(scene, new T.SphereGeometry(1, 84, 56), shaderMaterial({ ...shared, ...own }, `
    uniform vec3 uStar; uniform float uBall; uniform float uBallAge; uniform vec3 uBallFeed; uniform float uBallBias;
    varying vec3 vDir; varying vec3 vWorld; varying float vFinger;
    ${GLSL_NOISE}
    void main() {
      vec3 n = normalize(position);
      float finger = hsNoise(n * 4.2 + 1.0) * 0.6 + hsNoise(n * 10.0) * 0.4;
      float f = dot(n, uBallFeed);
      float lop = 1.0 + uBallBias * (0.75 * smoothstep(0.1, 1.0, -f) - 0.35 * smoothstep(0.0, 1.0, f));
      float r = uBall * lop * (1.0 + (finger - 0.5) * (0.25 + 0.85 * min(uBallAge * 0.4, 1.0)));
      vDir = n; vFinger = finger;
      vWorld = uStar + n * r;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`, `
    varying vec3 vDir; varying vec3 vWorld; varying float vFinger;
    uniform float uBallAge; uniform float uTime;
    ${GLSL_NOISE}
    void main() {
      float web = abs(hsFbm(vDir * 5.5 + vec3(0.0, uBallAge * 0.12, 0.0)) - 0.5) * 2.0;
      float web2 = abs(hsNoise(vDir * 17.0 + 4.0) - 0.5) * 2.0;
      float strand = 1.0 - min(web * 1.9, web2 * 1.1 + 0.18);
      float open = smoothstep(0.7, 4.2, uBallAge);
      if (strand < open * 1.04) discard;
      float cool = clamp(uBallAge * 0.36 + (0.5 - vFinger) * 0.6, 0.0, 1.0);
      vec3 c = mix(vec3(1.7, 2.1, 2.7), vec3(0.95, 0.42, 1.9), smoothstep(0.05, 0.42, cool));
      c = mix(c, vec3(1.7, 0.09, 0.26), smoothstep(0.38, 0.95, cool));
      float mu = abs(dot(vDir, normalize(cameraPosition - vWorld)));
      c *= (0.30 + 0.95 * strand * strand) * (0.55 + 0.5 * mu);
      c += vec3(0.6, 0.8, 1.2) * (1.0 - smoothstep(0.0, 0.10, strand - open)) * open;
      gl_FragColor = vec4(hsTone(c), 1.0);
      ${FINISH}
    }`, { side: T.DoubleSide }), 1);
  return own;
}

// ---------------------------------------------------------------------------------------------
// Seeds and skates
// ---------------------------------------------------------------------------------------------

const SEEDS = 6;
const SKATES = 14;

function seedGeometry() {
  const positions = [];
  const ribs = [];
  const index = [];
  const profile = (t) => 0.047 * Math.sin(Math.PI * Math.pow(t, 0.62)) * (1 - 0.3 * t);
  const height = (t) => (t - 0.42) * 0.18;
  function ring(columns, rows, rib, place) {
    const base = positions.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i < columns; i++) { positions.push(...place((i / columns) * Math.PI * 2, j / rows)); ribs.push(rib); }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < columns; i++) {
        const a = base + j * columns + i;
        const b = base + j * columns + ((i + 1) % columns);
        index.push(a, a + columns, b, b, a + columns, b + columns);
      }
    }
  }
  ring(18, 14, 0, (a, t) => { const r = profile(t) * 0.93; return [Math.cos(a) * r, height(t), Math.sin(a) * r]; });
  for (let k = 0; k < 6; k++) {
    const turn = (k / 6) * Math.PI * 2;
    ring(5, 14, 1, (a, t) => {
      const girth = 0.0078 * (0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)));
      const out = profile(t) + 0.002 + Math.cos(a) * girth;
      const over = Math.sin(a) * girth;
      return [Math.cos(turn) * out - Math.sin(turn) * over, height(t) * 1.04, Math.sin(turn) * out + Math.cos(turn) * over];
    });
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aRib', new T.Float32BufferAttribute(ribs, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function buildSeeds(scene, shared) {
  const own = { uStir: { value: 0 } };
  const material = shaderMaterial({ ...shared, ...own }, `
    attribute float aRib;
    varying float vRib; varying vec3 vNorm; varying vec3 vWorld;
    void main() {
      vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
      vNorm = mat3(instanceMatrix) * normal;
      vWorld = w.xyz; vRib = aRib;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`, `
    varying float vRib; varying vec3 vNorm; varying vec3 vWorld;
    uniform vec3 uStar; uniform float uTime; uniform float uStir;
    void main() {
      vec3 view = normalize(cameraPosition - vWorld);
      vec3 n = normalize(vNorm + vec3(0.00001));
      if (dot(n, view) < 0.0) n = -n;
      float mu = max(dot(n, view), 0.0);
      float key = max(dot(n, normalize(uStar - vWorld + vec3(0.0, 0.0, 0.7))), 0.0);
      float breath = pow(0.5 + 0.5 * sin(uTime * 1.5708), 3.0);
      vec3 bronze = vec3(0.105, 0.042, 0.016) * (0.7 + 3.2 * key) + vec3(0.25, 0.30, 0.55) * pow(1.0 - mu, 3.0) * 0.5;
      vec3 amber = vec3(1.0, 0.45, 0.063) * (0.42 + 0.5 * mu + 0.55 * breath + 0.7 * uStir) + vec3(0.9, 0.6, 0.25) * pow(mu, 5.0) * 0.35;
      vec3 c = mix(amber, bronze, step(0.5, vRib));
      gl_FragColor = vec4(1.0 - exp(-c * 1.4), 1.0);
      ${FINISH}
    }`, { side: T.DoubleSide });
  const mesh = new T.InstancedMesh(seedGeometry(), material, SEEDS);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  return { ...own, mesh };
}

// Skates bask in starlight and trail the falling gas. They feel the collapse coming before the
// visitor can see it, so an emptying sky is the warning. Afterwards they ride the shock.
// — Claude Opus 5.6
function buildSkates(scene, shared, random) {
  const span = 14;
  const chord = 4;
  const positions = [];
  const index = [];
  for (let i = 0; i <= span; i++) {
    const u = (i / span) * 2 - 1;
    const a = Math.abs(u);
    for (let j = 0; j <= chord; j++) {
      const v = j / chord;
      const front = 0.40 - 0.62 * a * a + 0.10 * Math.cos(a * 9) * (1 - a);
      const back = -0.24 - 0.34 * a * a + 0.16 * a - 0.42 * Math.exp(-a * a * 90);
      positions.push(u, 0.10 * (1 - a) * (1 - a) * Math.sin(Math.PI * v), lerp(front, back, v));
    }
  }
  for (let i = 0; i < span; i++) {
    for (let j = 0; j < chord; j++) {
      const a = i * (chord + 1) + j;
      index.push(a, a + chord + 1, a + 1, a + 1, a + chord + 1, a + chord + 2);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const beat = new Float32Array(SKATES * 2);
  for (let i = 0; i < SKATES; i++) beat.set([random() * 20, 2.0 + random() * 1.1], i * 2);
  geometry.setAttribute('aBeat', instanced(beat, 2));
  const material = shaderMaterial(shared, `
    attribute vec2 aBeat;
    uniform float uTime;
    varying vec3 vNorm; varying vec3 vWorld; varying vec3 vLocal;
    void main() {
      float a = abs(position.x);
      float phase = uTime * aBeat.y + aBeat.x - a * 1.5;
      vec3 p = position;
      p.y += sin(phase) * 0.44 * a * a + sin(uTime * 1.3 + aBeat.x + position.z * 4.0) * 0.03;
      p.x *= 1.0 - 0.10 * abs(sin(phase)) * a;
      vec3 n = normalize(normal + vec3(-sign(position.x) * sin(phase) * 0.85 * a, 0.0, 0.0));
      vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
      vNorm = mat3(instanceMatrix) * n; vWorld = w.xyz; vLocal = position;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`, `
    varying vec3 vNorm; varying vec3 vWorld; varying vec3 vLocal;
    ${GLSL_LIGHT}
    void main() {
      vec3 view = normalize(cameraPosition - vWorld);
      vec3 n = normalize(vNorm + vec3(0.00001));
      if (dot(n, view) < 0.0) n = -n;
      vec3 toStar = uStar - vWorld;
      float d = length(toStar);
      float through = 0.35 + 0.65 * abs(dot(n, toStar / max(d, 0.001)));
      float vein = pow(0.5 + 0.5 * cos(vLocal.x * 42.0 + vLocal.z * 9.0), 5.0);
      float a = abs(vLocal.x);
      vec3 c = mix(vec3(0.16, 0.055, 0.30), vec3(0.62, 0.065, 0.26), smoothstep(0.35, 1.0, a));
      c += vec3(0.20, 0.62, 0.85) * vein * smoothstep(0.1, 0.5, a) * 0.40;
      c *= 0.55 + 1.9 * through / (0.6 + d * d * 0.35);
      c += hsLight(vWorld, n, 0.6) * 0.30;
      c += vec3(0.30, 0.42, 0.75) * pow(1.0 - max(dot(n, view), 0.0), 3.0) * 0.35;
      gl_FragColor = vec4(1.0 - exp(-c * 1.3), 1.0);
      ${FINISH}
    }`, { side: T.DoubleSide });
  const mesh = new T.InstancedMesh(geometry, material, SKATES);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const flock = Array.from({ length: SKATES }, (_, i) => {
    const a = (i / SKATES) * Math.PI * 2 + random() * 0.3;
    return {
      p: new T.Vector3(STAR_HOME.x + Math.cos(a) * 1.5, Math.sin(a) * 0.9, 0.3 + random() * 0.5), v: new T.Vector3(0.1, 0, 0),
      turn: a, pace: 0.17 + random() * 0.13, orbit: 0.95 + random() * 0.95, depth: random() * 2 - 1, size: 0.075 + random() * 0.06,
    };
  });
  return { mesh, flock };
}

// ---------------------------------------------------------------------------------------------
// The exhibit
// ---------------------------------------------------------------------------------------------

export function create({ scene, random, glow, zonePlay = true }) {
  scene.background = new T.Color('#0b0716');

  const star = STAR_HOME.clone();
  const giantAt = GIANT_HOME.clone();
  const shared = {
    uTime: { value: 0 }, uStar: { value: star }, uGiant: { value: giantAt }, uGiantGlow: { value: 1 },
    uLightR: { value: -10 }, uShockR: { value: -10 }, uFlash: { value: 0 }, uAfterglow: { value: 0 },
    uEcho: { value: Array.from({ length: ECHOES }, () => new T.Vector4(0, 0, 0, -10)) },
    uEchoTone: { value: Array.from({ length: ECHOES }, () => new T.Vector4(0, 0, 0, 1)) },
  };
  const remnant = {
    uFeed: { value: new T.Vector3(-1, 0, 0) }, uBias: { value: 0.5 }, uLobes: { value: 3 }, uTwist: { value: 0.4 },
    uSpan: { value: 0 }, uReveal: { value: 0 }, uGather: { value: 0 }, uBeam: { value: new T.Vector3(1, 0, 0) },
    uNest: { value: new T.Vector4(0, 0, 0, 0) },
    uComb: { value: Array.from({ length: COMBS }, () => new T.Vector4(0, 0, 0, 0)) },
    uCombDir: { value: Array.from({ length: COMBS }, () => new T.Vector2(1, 0)) },
  };

  buildSky(scene, shared);
  const starlight = buildStars(scene, shared, random);
  const constellation = zonePlay ? buildConstellation(scene, starlight, star) : null;
  const giant = buildGiant(scene, shared);
  const loops = buildLoops(scene, shared, giant, random);
  const dust = buildDust(scene, shared, random);
  buildMotes(scene, shared, random);
  const knots = buildKnots(scene, shared, random);
  const sip = buildStream(scene, shared, 130, 0.030);
  const cord = buildStream(scene, shared, 170, 0.052);
  const companion = buildCompanion(scene, shared);
  buildFilaments(scene, shared, remnant, random);
  buildEjecta(scene, shared, remnant, random);
  const wind = buildWind(scene, shared, companion);
  const fireball = buildFireball(scene, shared);
  const seeds = buildSeeds(scene, shared);
  const skates = buildSkates(scene, shared, random);
  // The only two soft lights: a small halo on the companion, and the eased bloom of the blast.
  const halo = glow('#8fb4ff', 1.35, 0.34);
  const bloom = glow('#dcb0ff', 5.2, 0);
  halo.renderOrder = 8;
  bloom.renderOrder = 9;
  scene.add(halo, bloom);
  const haloSize = halo.scale.x;
  const bloomSize = bloom.scale.x;

  // Simulation state. — Claude Opus 5.6
  const sim = {
    phase: 'feed', age: 0, mass: 0.16, fedShown: 0, form: 1, since: 0,
    feedX: 0, feedY: 0, feedN: 0, swirl: 0, missed: 0,
    quiet: 0, press: 0, travel: 0, held: false, grip: 'none', pulling: false,
    pull: 0, touch: 0, loopClock: 0.4, loopTravel: 0, jetPulse: 0, jetPower: 0, jetClock: 0,
    beamTurn: 0, combNext: 1, seedStir: 0, lodged: false, roll: 0, turned: true, sipOwed: 0,
  };
  const hand = { at: new T.Vector3(), last: new T.Vector3(), v: new T.Vector3(), lead: new T.Vector3(), seen: false, combAt: new T.Vector3() };
  const contact = { onFace: false, gap: 9, point: new T.Vector3(), normal: new T.Vector3(1, 0, 0) };
  const anchor = new T.Vector3(1, 0, 0);
  const anchorPoint = new T.Vector3();
  const beamEnd = new T.Vector3();
  const homeN = new T.Vector3(-0.30, 0.84, 0.46).normalize();
  const spinAxis = homeN.clone();
  const feedGoal = new T.Vector3(-1, 0, 0);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), d = new T.Vector3();
  const matrix = new T.Matrix4(), rotation = new T.Quaternion(), scale = new T.Vector3();
  const spinEuler = new T.Euler();

  const loopSlots = Array.from({ length: LOOPS }, () => ({ life: 1, pace: 0.2 }));
  const echoSlots = Array.from({ length: ECHOES }, () => ({ live: false, reach: 1, speed: 1 }));
  const combGoal = new Float32Array(COMBS);
  const seedState = Array.from({ length: SEEDS }, (_, i) => ({
    p: new T.Vector3(0, 0, -30), v: new T.Vector3(), size: 0, live: false, spin: random() * 6, tilt: random() * 6, lodges: i === 0, goal: new T.Vector3(),
  }));
  let nextEcho = 0;

  // ----- Small physical helpers -----

  function giantReach(n) {
    const m = Math.max(0, n.dot(giant.uAxis.value));
    const m4 = m ** 4;
    return giant.uRadius.value * (1 + giant.uTip.value * (0.45 * m4 + 0.55 * m4 ** 4));
  }

  function setDiscPlane(normal) {
    companion.uN.value.copy(normal).normalize();
    a.set(0, 0, 1).cross(companion.uN.value);
    if (a.lengthSq() < 0.001) a.set(1, 0, 0);
    companion.uU.value.copy(a).normalize();
    companion.uV.value.crossVectors(companion.uN.value, companion.uU.value).normalize();
  }

  function sendEcho(position, red, green, blue, reach, speed) {
    const slot = echoSlots[nextEcho];
    shared.uEcho.value[nextEcho].set(position.x, position.y, position.z, 0.02);
    shared.uEchoTone.value[nextEcho].set(red, green, blue, reach);
    slot.live = true;
    slot.reach = reach;
    slot.speed = speed;
    nextEcho = (nextEcho + 1) % ECHOES;
  }

  function raiseLoop(normal, height, width) {
    let slot = 0;
    for (let i = 1; i < LOOPS; i++) if (loopSlots[i].life > loopSlots[slot].life) slot = i;
    if (loopSlots[slot].life < 0.7) return;
    randomUnit(random, a).cross(normal).normalize();
    b.copy(normal).addScaledVector(a, width).normalize();
    c.copy(normal).addScaledVector(a, -width).normalize();
    loops.footA[slot].set(b.x, b.y, b.z, height);
    loops.footB[slot].set(c.x, c.y, c.z, 0);
    loopSlots[slot].life = 0;
    loopSlots[slot].pace = 0.17 + random() * 0.09;
  }

  // Where the hand meets the giant. A near miss counts as the limb, so a wobbling Wand still grips.
  // — Claude Opus 5.6
  function findContact(frame) {
    const eye = frame.camera.position;
    const reach = giant.uRadius.value;
    a.copy(frame.aim).sub(eye).normalize();
    b.copy(giantAt).sub(eye);
    const along = b.dot(a);
    c.copy(eye).addScaledVector(a, along).sub(giantAt);
    const off = c.length();
    if (off < reach * 0.985) {
      contact.onFace = true;
      contact.gap = 0;
      contact.point.copy(eye).addScaledVector(a, along - Math.sqrt(reach * reach - off * off));
      contact.normal.copy(contact.point).sub(giantAt).normalize();
    } else {
      contact.onFace = false;
      contact.normal.copy(c).divideScalar(Math.max(off, 0.001));
      contact.gap = Math.max(0, off - giantReach(contact.normal));
    }
    contact.point.copy(giantAt).addScaledVector(contact.normal, giantReach(contact.normal));
    // The hand's own plane runs through the inside of the giant. Over the star, gas is led to a point
    // held just above the surface instead, and eases back to the hand itself out in open space.
    // — Claude Opus 5.6
    hand.lead.copy(contact.point).addScaledVector(contact.normal, 0.48).lerp(hand.at, ease(contact.gap / 0.55));
  }

  // ----- Gas -----

  function stepParcel(node, stream, dt, gift) {
    node.age += dt;
    a.copy(node.p).sub(star);
    const distance = a.length();
    if (node.mode === CAPTURED) {
      // Orbits decay faster as the companion grows heavier, so late meals fall in visibly quicker.
      node.radius -= dt * (0.15 + 0.10 * sim.mass);
      node.angle += dt * Math.min(8, (0.62 * (1 + 0.9 * sim.mass)) / Math.pow(node.radius + 0.04, 1.35));
      node.settle *= Math.exp(-3.2 * dt);
      if (node.radius < companion.uSize.value * 1.25 + 0.015) {
        node.alive = false;
        if (sim.phase === 'feed') sim.mass += gift;
        return;
      }
      node.p.copy(star)
        .addScaledVector(companion.uU.value, Math.cos(node.angle) * node.radius)
        .addScaledVector(companion.uV.value, Math.sin(node.angle) * node.radius)
        .addScaledVector(companion.uN.value, node.settle);
      node.heat = lerp(node.heat, clamp(1.15 - node.radius * 1.1), follow(3, dt));
      return;
    }

    const pull = (1.5 + sim.mass * 1.1) / (distance * distance + 0.12);
    const v = node.v;
    if (sim.phase === 'feed' || sim.phase === 'dip') v.addScaledVector(a, (-pull * dt) / Math.max(distance, 0.05));
    // The pair is turning, so everything that falls between them curves.
    const turnRate = node.led ? 0.35 : 0.72;
    const vx = v.x;
    v.x += v.y * turnRate * dt;
    v.y -= vx * turnRate * dt;
    if (node.led) {
      b.copy(hand.lead).sub(node.p);
      const reach = b.length();
      if (reach < 0.17 || !sim.pulling || node.age > 3.2) {
        node.led = false;
        v.multiplyScalar(0.62).addScaledVector(hand.v, 0.28);
      } else {
        v.addScaledVector(b, (dt * Math.min(reach * 8, 8.5)) / reach);
        v.multiplyScalar(Math.exp(-2.7 * dt));
      }
    } else {
      v.multiplyScalar(Math.exp(-0.16 * dt));
    }
    const speed = v.length();
    if (speed > 4.5) v.multiplyScalar(4.5 / speed);
    node.p.addScaledVector(v, dt);
    node.heat = lerp(node.heat, clamp(0.85 - distance * 0.36), follow(2.5, dt));

    b.copy(node.p).sub(giantAt);
    const fromGiant = b.length();
    const surface = giantReach(b.divideScalar(Math.max(fromGiant, 0.001)));
    if (sim.form > 0.85) {
      if (node.led) {
        // A led cord slides round the limb rather than cutting through the star.
        if (fromGiant < surface * 1.01) node.p.copy(giantAt).addScaledVector(b, surface * 1.015);
      } else {
        // Gas let go too close to home is claimed back, so a strand has to be led clear to escape.
        if (stream === cord && sim.phase === 'feed') v.addScaledVector(b, -0.8 * dt * Math.exp(-2.2 * Math.max(0, fromGiant - surface)));
        if (node.age > 0.7 && fromGiant < surface * 0.97) node.alive = false;
      }
    }

    // While it is being led past, the companion can only steal gas that comes very close. That lets
    // the hand carry a cord over the top or underneath and feed the star from another side.
    const handNear = Math.hypot(hand.at.x - star.x, hand.at.y - star.y) < 0.7;
    const grasp = node.led ? (handNear ? 0.36 : 0.16) : 0.64;
    if ((sim.phase === 'feed') && distance < grasp) {
      const x = a.dot(companion.uU.value);
      const y = a.dot(companion.uV.value);
      node.mode = CAPTURED;
      node.led = false;
      node.radius = Math.max(0.2, Math.hypot(x, y));
      node.angle = Math.atan2(y, x);
      node.settle = a.dot(companion.uN.value);
      companion.uImpact.value.set(Math.cos(node.angle), Math.sin(node.angle), Math.min(1, companion.uImpact.value.z + 0.12));
      if (stream === cord) {
        // The meal remembers which side it came in from. That is what will shape the remnant.
        const flat = Math.max(0.05, Math.hypot(a.x, a.y));
        sim.feedX += a.x / flat;
        sim.feedY += a.y / flat;
        sim.swirl += clamp((a.x * v.y - a.y * v.x) * 1.4, -1, 1);
        sim.feedN += 1;
      }
    } else if (node.age > node.life || Math.abs(node.p.x) > 7 || Math.abs(node.p.y) > 6) {
      node.alive = false;
      if (stream === cord && sim.phase === 'feed' && Math.abs(node.p.x) < 4.2 && Math.abs(node.p.y) < 3) {
        sim.missed += 1;
        if (sim.missed % 7 === 1) dropKnot(knots, node.p, a.copy(node.v).multiplyScalar(0.10), 0.035 + random() * 0.05, 0.8);
      }
    }
  }

  function stepStream(stream, dt, gift) {
    for (const node of stream.nodes) if (node.alive) stepParcel(node, stream, dt, gift);
  }

  // The giant always leaks a little. It can fatten the companion only to about a third of what it
  // takes to collapse, so an untouched exhibit sips for ever and never goes off by itself.
  // — Claude Opus 5.6
  function leak(dt) {
    if (sim.phase !== 'feed' || sim.form < 0.85) return;
    sim.sipOwed += dt * 13;
    while (sim.sipOwed >= 1) {
      sim.sipOwed -= 1;
      a.copy(giant.uAxis.value);
      b.copy(giantAt).addScaledVector(a, giantReach(a) * 0.97);
      c.copy(a).multiplyScalar(0.62);
      c.y += 0.30 + 0.07 * Math.sin(shared.uTime.value * 0.7);
      emitParcel(sip, b, c, false).life = 6;
    }
  }

  function drawGas(dt) {
    // The root slides round the giant after the hand, so leading from above really does feed from above.
    anchor.lerp(contact.normal, follow(0.85, dt)).normalize();
    anchorPoint.copy(giantAt).addScaledVector(anchor, giantReach(anchor));
    cord.owed += dt * 21;
    while (cord.owed >= 1) {
      cord.owed -= 1;
      b.copy(hand.lead).sub(anchorPoint).normalize();
      d.copy(anchorPoint).addScaledVector(b, 0.10 + random() * 0.03);
      c.copy(anchor).multiplyScalar(0.7).addScaledVector(b, 0.8);
      emitParcel(cord, d, c, true).life = 5.5;
    }
  }

  // ----- Events -----

  function flare() {
    sim.mass = Math.max(0.1, sim.mass - 0.09);
    sim.jetPulse = 1;
    sendEcho(star, 1.5, 1.9, 2.5, 9, 3.2);
    for (let i = 0; i < 5; i++) {
      randomUnit(random, a);
      b.copy(companion.uN.value).multiplyScalar(i % 2 ? -1 : 1).addScaledVector(a, 0.55).normalize();
      c.copy(star).addScaledVector(b, 0.2);
      b.multiplyScalar(0.75 + random() * 0.6);
      dropKnot(knots, c, b, 0.03 + random() * 0.04, 1);
    }
  }

  function comb(position, dx, dy, strength) {
    const length = Math.hypot(dx, dy);
    if (length < 0.0001) return;
    const slot = sim.combNext;
    sim.combNext = 1 + (sim.combNext % (COMBS - 1));
    remnant.uComb.value[slot].set(position.x, position.y, position.z, 0);
    remnant.uCombDir.value[slot].set(dx / length, dy / length);
    combGoal[slot] = strength;
  }

  function planRemnant() {
    const many = Math.max(1, sim.feedN);
    const oneSided = clamp(Math.hypot(sim.feedX, sim.feedY) / many);
    const angle = sim.feedN ? Math.atan2(sim.feedY, sim.feedX) : Math.PI;
    feedGoal.set(Math.cos(angle), Math.sin(angle), 0.12).normalize();
    remnant.uFeed.value.copy(feedGoal);
    remnant.uBias.value = lerp(0.12, 1, ease(oneSided * 1.08));
    remnant.uLobes.value = oneSided > 0.75 ? 2 + (Math.abs(Math.round(angle * 1.9)) % 2) : 4 + Math.round((1 - oneSided) * 2);
    remnant.uTwist.value = clamp((sim.swirl / many) * 1.5 + (random() - 0.5) * 0.3, -1, 1);
    fireball.uBallFeed.value.copy(feedGoal);
    fireball.uBallBias.value = remnant.uBias.value;
  }

  function launchSeeds() {
    const away = Math.atan2(-feedGoal.y, -feedGoal.x);
    seedState.forEach((seed, i) => {
      seed.live = true;
      seed.p.copy(star);
      seed.size = 0;
      if (seed.lodges) {
        // One is caught by a filament beside the open plume, inside easy reach.
        const angle = away + (random() < 0.5 ? -0.55 : 0.55);
        seed.goal.set(clamp(star.x + Math.cos(angle) * 1.3, -1.9, 1.5), clamp(star.y + Math.sin(angle) * 1.05, -1.0, 1.05), 0.42);
        seed.v.set(0, 0, 0);
      } else {
        const angle = away + 0.9 + (i - 1) * 1.17 + random() * 0.4;
        seed.v.set(Math.cos(angle), Math.sin(angle), 0.10 + random() * 0.22).multiplyScalar(1.02 + random() * 0.35);
      }
    });
    sim.lodged = false;
    remnant.uNest.value.w = 0;
  }

  function detonate() {
    planRemnant();
    launchSeeds();
    combGoal.fill(0);
    for (const entry of remnant.uComb.value) entry.w = 0;
    for (const stream of [sip, cord]) {
      for (const node of stream.nodes) {
        if (!node.alive) continue;
        a.copy(node.p).sub(star);
        const near = Math.max(0.15, a.length());
        node.mode = FREE;
        node.led = false;
        node.v.addScaledVector(a, 2.6 / (near * (0.6 + near)));
        node.life = Math.min(node.life, node.age + 1.6);
      }
    }
    sim.phase = 'blast';
    sim.age = 0;
    sim.turned = false;
    sim.pulling = false;
  }

  function beginGather() {
    sim.phase = 'gather';
    sim.age = 0;
  }

  function finishGather() {
    sim.phase = 'feed';
    sim.age = 0;
    sim.mass = 0.16;
    sim.form = 1;
    sim.feedX = sim.feedY = sim.feedN = sim.swirl = sim.missed = 0;
    remnant.uReveal.value = 0;
    remnant.uGather.value = 0;
    remnant.uSpan.value = 0;
    remnant.uNest.value.w = 0;
    shared.uShockR.value = -10;
    dust.uEmber.value = 1;
    // The next blast finds the landscape from another side. — Claude Opus 5.6
    sim.roll += Math.PI + (random() - 0.5) * 0.5;
    dust.mesh.rotation.z = sim.roll;
    combGoal.fill(0);
    for (const entry of remnant.uComb.value) entry.w = 0;
    setDiscPlane(homeN);
  }

  // ----- The hand -----

  // The same sky game works on either side of the explosion. A constellation feeds
  // the living star or parts the web along the three spokes the visitor chose.
  // — GPT-6.3 Astra
  function absorbConstellation(pins, winding) {
    sendEcho(star, 1.1, 1.5, 2.3, 8, 3.6);
    sim.jetPulse = 1;
    for (const pin of pins) {
      const dx = pin.x - star.x, dy = pin.y - star.y;
      if (sim.phase === 'feed') {
        const reach = Math.max(0.1, Math.hypot(dx, dy));
        sim.feedX += 12 * dx / reach;
        sim.feedY += 12 * dy / reach;
        sim.feedN += 12;
        sim.swirl += winding * 12;
        sim.mass += 0.075;
      } else if (isTending()) comb(pin, -dy * winding, dx * winding, 1.4);
    }
  }

  function isTending() { return sim.phase === 'blast' || sim.phase === 'remnant' || sim.phase === 'gather'; }

  function chooseGrip() {
    const nearStar = Math.hypot(hand.at.x - star.x, hand.at.y - star.y);
    if (sim.phase === 'feed') return nearStar < 0.32 ? 'star' : 'gas';
    if (sim.phase === 'dip') return 'none';
    const lodged = seedState[0];
    if (sim.lodged && Math.hypot(hand.at.x - lodged.p.x, hand.at.y - lodged.p.y) < 0.26) return 'seed';
    return nearStar < 0.52 ? 'pulsar' : 'comb';
  }

  function tap() {
    if (sim.grip === 'star') {
      flare();
    } else if (sim.grip === 'gas' && contact.gap < 0.2) {
      // A poke makes the giant spit: a crown of loops and one short gout of gas that falls where it may.
      for (let i = 0; i < 3; i++) raiseLoop(contact.normal, 0.42 + i * 0.13, 0.08 + i * 0.045);
      cord.strand += 1;
      d.copy(contact.point);
      for (let i = 0; i < 9; i++) {
        c.copy(star).sub(d).normalize().multiplyScalar(1.25 + i * 0.10).addScaledVector(contact.normal, 0.55);
        b.copy(d).addScaledVector(contact.normal, 0.03 + i * 0.055);
        emitParcel(cord, b, c, false).life = 5.5;
      }
      emitParcel(cord, b, c, false).life = 0.05;
      cord.strand += 1;
    } else if (sim.grip === 'pulsar') {
      sim.jetPulse = 1;
      sendEcho(star, 0.7, 1.4, 1.9, 6, 2.6);
    } else if (sim.grip === 'comb') {
      comb(hand.at, hand.at.x - star.x, hand.at.y - star.y, 0.85);
      constellation?.placeStar(hand.at);
    } else if (sim.grip === 'gas') {
      constellation?.placeStar(hand.at);
    }
  }

  function handleHand(frame, dt) {
    hand.last.copy(hand.at);
    hand.at.copy(frame.aim);
    if (!hand.seen) { hand.seen = true; hand.last.copy(hand.at); }
    a.copy(hand.at).sub(hand.last);
    const moved = a.length();
    if (dt > 0.0001) {
      a.divideScalar(dt);
      if (a.length() > 6) a.setLength(6);
      hand.v.lerp(a, follow(16, dt));
    }
    // A Wand resting in a hand never holds perfectly still, so quiet is judged by speed, not position.
    sim.quiet = hand.v.length() > 0.45 || frame.down || frame.pressed ? 0 : sim.quiet + dt;
    findContact(frame);

    if (frame.pressed) {
      sim.held = true;
      sim.press = 0;
      sim.travel = 0;
      sim.grip = chooseGrip();
      hand.combAt.copy(hand.at);
      // Every press sends out a small shell of its own, so any click shows a little of what is hidden.
      const onGiant = sim.phase === 'feed' && contact.gap < 0.05;
      if (onGiant) sendEcho(contact.point, 1.30, 0.22, 0.42, 4.6, 3.2);
      else sendEcho(hand.at, 0.80, 1.25, 1.65, 6.4, 2.8);
    }
    if (sim.held) {
      sim.press += dt;
      // Count the drag itself, excluding a jump to a new tap between rendered frames.
      if (!zonePlay || !frame.pressed) sim.travel += moved;
    }
    if (sim.held && frame.released) {
      if (sim.press < 0.27 && sim.travel < 0.2) tap();
      sim.held = false;
      sim.grip = 'none';
    }
    // A lost release must not leave the beam pulling for ever. — Claude Opus 5.6
    if (sim.held && !frame.down && !frame.pressed) { sim.held = false; sim.grip = 'none'; }

    const willing = sim.phase === 'feed' && sim.form > 0.85 && sim.held && frame.down;
    if (willing && sim.grip === 'star' && (sim.press > 0.27 || sim.travel > 0.2)) sim.grip = 'gas';
    const pulling = willing && sim.grip === 'gas' && sim.press > (contact.gap < 0.2 ? 0.07 : 0.16);
    if (pulling && !sim.pulling) {
      cord.strand += 1;
      anchor.copy(contact.normal);
    }
    sim.pulling = pulling;

    if (sim.phase === 'feed') {
      sim.loopTravel += contact.gap < 0.14 ? moved : 0;
      if (sim.loopTravel > 0.26) {
        sim.loopTravel = 0;
        raiseLoop(contact.normal, 0.26 + random() * 0.34, 0.07 + random() * 0.09);
      }
    }
    if (isTending() && sim.held && frame.down) {
      if (sim.grip === 'seed') {
        const lodged = seedState[0];
        lodged.goal.x = clamp(lodged.goal.x + (hand.at.x - lodged.goal.x) * follow(3, dt), -3.2, 2.6);
        lodged.goal.y = clamp(lodged.goal.y + (hand.at.y - lodged.goal.y) * follow(3, dt), -1.6, 1.6);
        sim.seedStir = 1;
      } else if (sim.grip === 'comb') {
        const dx = hand.at.x - hand.combAt.x, dy = hand.at.y - hand.combAt.y;
        if (Math.hypot(dx, dy) > 0.27) {
          b.copy(hand.at).add(hand.combAt).multiplyScalar(0.5);
          comb(b, dx, dy, 1);
          hand.combAt.copy(hand.at);
        }
      }
    }
  }

  // ----- Parts that move every frame -----

  function updateEchoes(dt) {
    for (let i = 0; i < ECHOES; i++) {
      const slot = echoSlots[i];
      if (!slot.live) continue;
      const echo = shared.uEcho.value[i];
      echo.w += slot.speed * dt;
      if (echo.w > slot.reach + 2.6) { slot.live = false; echo.w = -10; }
    }
  }

  function updateLoops(dt) {
    const active = sim.phase === 'feed' && sim.form > 0.85;
    sim.loopClock -= dt * (active && contact.gap < 0.14 ? 2.2 : 1);
    if (active && sim.loopClock <= 0) {
      sim.loopClock = 1.5 + random() * 1.1;
      if (contact.gap < 0.14) d.copy(contact.normal);
      else { const angle = (random() * 2 - 1) * 1.25; d.set(Math.cos(angle), Math.sin(angle), random() * 0.55 - 0.05).normalize(); }
      raiseLoop(d, 0.24 + random() * 0.36, 0.07 + random() * 0.10);
    }
    for (let i = 0; i < LOOPS; i++) {
      const slot = loopSlots[i];
      slot.life = Math.min(1, slot.life + dt * slot.pace * (active ? 1 : 3));
      loops.footB[i].w = slot.life;
    }
  }

  function updateCombs(dt) {
    const hover = remnant.uComb.value[0];
    const speed = Math.hypot(hand.v.x, hand.v.y);
    const reaching = isTending() ? Math.min(0.6, speed * 0.24) : 0;
    hover.x = hand.at.x; hover.y = hand.at.y; hover.z = 0;
    hover.w = lerp(hover.w, reaching, follow(reaching > hover.w ? 7 : 1.8, dt));
    if (speed > 0.05) remnant.uCombDir.value[0].lerp(b.set(hand.v.x / speed, hand.v.y / speed, 0), follow(9, dt));
    for (let i = 1; i < COMBS; i++) {
      // The two oldest strokes relax early, so replacing one never makes the web jump.
      const ahead = (i - sim.combNext + COMBS - 1) % (COMBS - 1);
      combGoal[i] *= Math.exp(-dt * (ahead < 2 ? 1.6 : 0.009));
      const entry = remnant.uComb.value[i];
      entry.w = lerp(entry.w, combGoal[i], follow(6, dt));
    }
  }

  function updateGiant(dt) {
    const fed = clamp((sim.mass - 0.16) / 0.84);
    if (sim.phase === 'gather') sim.fedShown = 0;
    else sim.fedShown = lerp(sim.fedShown, fed, follow(0.9, dt));
    const t = shared.uTime.value;
    giantAt.lerpVectors(GIANT_HOME, GIANT_FED, sim.fedShown);
    giant.uRadius.value = lerp(2.55, 1.80, sim.fedShown) * sim.form * (1 + 0.006 * Math.sin(t * 0.7));
    giant.uTip.value = lerp(0.12, 0.46, sim.fedShown) + 0.05 * sim.pull;
    giant.uAxis.value.copy(star).sub(giantAt).normalize();
    giant.uIrradiate.value = lerp(0.22, 1, clamp(sim.mass)) * companion.uDim.value * (isTending() ? 0.2 : 1);
    dust.uGiantSize.value = giant.uRadius.value;

    sim.pull = lerp(sim.pull, sim.pulling ? 1 : 0, follow(sim.pulling ? 6 : 3, dt));
    const near = sim.phase === 'feed' && (sim.pulling || contact.gap < 0.14);
    sim.touch = lerp(sim.touch, near ? 1 : 0, follow(near ? 8 : 2.5, dt));
    const touch = giant.uTouch.value;
    if (sim.pulling || sim.pull > 0.05) {
      anchorPoint.copy(giantAt).addScaledVector(anchor, giantReach(anchor));
      touch.set(anchorPoint.x, anchorPoint.y, anchorPoint.z, sim.touch);
    } else if (near) {
      touch.set(contact.point.x, contact.point.y, contact.point.z, sim.touch);
    } else touch.w = sim.touch;
    a.copy(hand.lead).sub(anchorPoint).normalize().addScaledVector(anchor, 0.7).normalize().multiplyScalar(0.36);
    if (sim.pulling) giant.uPull.value.set(a.x, a.y, a.z, sim.pull);
    else giant.uPull.value.w = sim.pull;
  }

  function updateKnots(dt) {
    const shock = shared.uShockR.value;
    for (let i = 0; i < KNOTS; i++) {
      const knot = knots.list[i];
      if (knot.target > 0 || knot.size > 0.0005) {
        knot.size = lerp(knot.size, knot.target, follow(2.2, dt));
        a.copy(knot.p).sub(star);
        const distance = Math.max(0.05, a.length());
        if (!knot.shocked && isTending() && shock > distance) {
          knot.shocked = true;
          knot.v.addScaledVector(a, (0.55 + random() * 0.6) / distance);
          knot.heat = 1;
        }
        knot.v.multiplyScalar(Math.exp(-dt * (knot.shocked ? 0.35 : 0.75)));
        knot.p.addScaledVector(knot.v, dt);
        const floor = knot.shocked && sim.phase !== 'gather' && sim.phase !== 'feed' ? 0.42 : 0;
        knot.heat = lerp(knot.heat, floor, follow(0.55, dt));
        if (Math.abs(knot.p.x) > 7 || Math.abs(knot.p.y) > 6) knot.target = 0;
      }
      knots.place[i * 4] = knot.p.x; knots.place[i * 4 + 1] = knot.p.y; knots.place[i * 4 + 2] = knot.p.z; knots.place[i * 4 + 3] = knot.size;
      knots.state[i * 4] = knot.heat;
      knots.flow[i * 3] = knot.v.x; knots.flow[i * 3 + 1] = knot.v.y; knots.flow[i * 3 + 2] = knot.v.z;
    }
    knots.aPlace.needsUpdate = true;
    knots.aState.needsUpdate = true;
    knots.aFlow.needsUpdate = true;
  }

  function updateSeeds(dt) {
    const t = shared.uTime.value;
    sim.seedStir = lerp(sim.seedStir, 0, follow(1.2, dt));
    seeds.uStir.value = sim.seedStir;
    for (let i = 0; i < SEEDS; i++) {
      const seed = seedState[i];
      if (seed.live) {
        seed.size = lerp(seed.size, 1, follow(isTending() && sim.since < 0.45 ? 0.2 : 2.4, dt));
        if (seed.lodges) {
          const flight = isTending() ? clamp((sim.since - 0.4) / 4.6) : 1;
          const eased = 1 - (1 - flight) ** 3;
          seed.p.copy(star).lerp(seed.goal, eased);
          seed.p.x += Math.sin(t * 0.31) * 0.03 * eased;
          seed.p.y += Math.sin(t * 0.43 + 1) * 0.035 * eased + Math.sin(flight * Math.PI) * 0.18;
          sim.lodged = flight >= 1;
          const nest = remnant.uNest.value;
          nest.set(seed.p.x, seed.p.y, seed.p.z, sim.phase === 'blast' || sim.phase === 'remnant' ? ease((sim.since - 3.6) / 3) : nest.w * Math.exp(-dt));
        } else {
          seed.p.addScaledVector(seed.v, dt);
          if (Math.abs(seed.p.x) > 8 || Math.abs(seed.p.y) > 7 || seed.p.z > 5.5) seed.live = false;
        }
      } else seed.size = 0;
      const lively = seed.lodges && sim.lodged ? 0.16 : 0.9;
      seed.spin += dt * (lively + sim.seedStir * 2);
      seed.tilt += dt * lively * 0.7;
      spinEuler.set(seed.lodges && sim.lodged ? 0.35 + 0.15 * Math.sin(t * 0.4) : seed.tilt, seed.spin, seed.lodges ? -0.35 : seed.tilt * 0.6);
      matrix.compose(seed.p, rotation.setFromEuler(spinEuler), scale.setScalar(Math.max(seed.size * (seed.lodges ? 1.2 : 1), 0.0001)));
      seeds.mesh.setMatrixAt(i, matrix);
    }
    seeds.mesh.instanceMatrix.needsUpdate = true;
  }

  function updateSkates(frame, dt) {
    const alarm = sim.phase === 'feed' ? ease((sim.mass - 0.76) / 0.2) : 0;
    const fleeing = sim.phase === 'dip' || (sim.phase === 'blast' && sim.since < 4.5);
    for (let i = 0; i < SKATES; i++) {
      const skate = skates.flock[i];
      skate.turn += dt * skate.pace * (1 + sim.mass * 0.5);
      const orbit = skate.orbit * (1 + alarm * 0.95);
      a.set(Math.cos(skate.turn) * orbit * 1.22, Math.sin(skate.turn) * orbit * 0.72, skate.depth * 0.45 + Math.sin(skate.turn + 1) * 0.35).add(star);
      a.x += alarm * 0.7;
      if (sim.pulling && i % 3 === 0 && alarm < 0.5) a.lerp(b.copy(hand.at).setZ(0.3 + skate.depth * 0.2), 0.45);
      c.copy(a).sub(skate.p).multiplyScalar(1.3).addScaledVector(skate.v, -1.25);
      b.copy(skate.p).sub(star);
      const distance = Math.max(0.1, b.length());
      if (fleeing) {
        c.copy(b).multiplyScalar(2.3 / distance);
        if (sim.phase === 'blast' && shared.uShockR.value > distance - 0.1) c.addScaledVector(b, 1.4 / distance);
      } else if (distance < 0.72) c.addScaledVector(b, 2.4 / distance);
      b.copy(hand.at).sub(skate.p);
      const toHand = Math.hypot(b.x, b.y);
      if (frame.pressed && toHand < 0.8) skate.v.addScaledVector(b, -0.9 / Math.max(toHand, 0.15));
      else if (toHand < 0.9 && !frame.down && !fleeing) c.addScaledVector(b, 0.55);
      b.copy(skate.p).sub(giantAt);
      const fromGiant = b.length();
      const keepOut = giant.uRadius.value + 0.25;
      if (fromGiant < keepOut) c.addScaledVector(b, ((keepOut - fromGiant) * 6) / Math.max(fromGiant, 0.1));
      skate.v.addScaledVector(c, dt);
      const top = fleeing ? 2.0 : 1.1;
      if (skate.v.length() > top) skate.v.multiplyScalar(lerp(1, top / skate.v.length(), follow(6, dt)));
      skate.p.addScaledVector(skate.v, dt);
      skate.p.z = clamp(skate.p.z, -4, 2.2);

      // Bank into the turn, and keep the broad back tipped toward the viewer.
      c.copy(skate.v);
      if (c.lengthSq() < 0.0004) c.set(0.02, 0, 0);
      c.normalize();
      b.set(-c.y * 0.25, 0.42, 0.86);
      a.crossVectors(b, c);
      if (a.lengthSq() < 0.0001) a.set(1, 0, 0);
      a.normalize();
      b.crossVectors(c, a).normalize();
      matrix.makeBasis(a, b, c).scale(scale.setScalar(skate.size)).setPosition(skate.p);
      skates.mesh.setMatrixAt(i, matrix);
    }
    skates.mesh.instanceMatrix.needsUpdate = true;
  }

  // ----- The life of the star -----

  function advancePhase(dt, down) {
    sim.age += dt;
    if (isTending()) sim.since += dt;
    if (sim.phase === 'feed' && sim.mass >= 1) {
      sim.phase = 'dip';
      sim.age = 0;
      sim.pulling = false;
      sim.grip = 'none';
    } else if (sim.phase === 'dip' && sim.age >= 0.55) {
      sim.since = 0;
      detonate();
    } else if (sim.phase === 'blast' && sim.since > 8) {
      sim.phase = 'remnant';
      sim.age = 0;
    } else if (sim.phase === 'remnant' && ((sim.quiet > 22 && sim.since > 40) || (sim.since > 150 && sim.quiet > 5) || (sim.since > 260 && !sim.held))) {
      beginGather();
    } else if (sim.phase === 'gather') {
      if (down) sim.age += dt * 0.8;
      if (sim.age >= 17) finishGather();
    }
    if (sim.held && sim.grip === 'none' && sim.phase !== 'dip') {
      sim.grip = sim.phase === 'feed' ? 'gas' : 'comb';
      hand.combAt.copy(hand.at);
    }
  }

  function lightTheScene(dt) {
    const after = isTending();
    const t = sim.since;
    const g = sim.phase === 'gather' ? clamp(sim.age / 17) : 0;
    const mass = clamp(sim.mass);
    const power = sim.jetPower;

    if (after) {
      shared.uLightR.value = t < 15 ? t * LIGHT_SPEED : -10;
      shared.uShockR.value = Math.min(23, t * 0.95);
      // The flash rises over a third of a second and leaves once. It is never repeated or full white.
      shared.uFlash.value = ease(t / 0.36) * Math.exp(-Math.max(0, t - 0.36) * 1.3) * 0.9;
      shared.uAfterglow.value = ease((t - 0.4) / 3) * lerp(1, 0.5, ease((t - 6) / 24)) * (1 - ease(g * 1.3));
      remnant.uReveal.value = clamp((t - 0.8) / 6.2) * 1.32;
      remnant.uSpan.value = 1.36 * (1 - Math.exp(-Math.max(0, t - 0.15) / 2.5)) + Math.min(t, 140) * 0.0011;
      remnant.uGather.value = g;
      dust.uEmber.value = 1 - ease(g * 1.7);
      const ball = t < 5.4 ? 1.36 * (1 - Math.exp(-t * 0.68)) * ease(t / 0.22) : 0;
      fireball.uBall.value = ball;
      fireball.uBallAge.value = t;
      if (!sim.turned && t > 0.35) {
        // The pulsar's axis lies across the feeding direction, so the jets tell the same story.
        sim.turned = true;
        spinAxis.set(-feedGoal.y, feedGoal.x, 0.52).normalize();
        if (spinAxis.dot(homeN) < 0) spinAxis.set(feedGoal.y, -feedGoal.x, 0.52).normalize();
        setDiscPlane(spinAxis);
      }
      if (sim.phase === 'gather') {
        sim.form = ease((g - 0.10) / 0.88);
        giant.uStrip.value = -10;
        shared.uGiantGlow.value = sim.form;
        d.copy(spinAxis).lerp(homeN, ease(g));
        setDiscPlane(d);
      } else {
        giant.uStrip.value = shared.uShockR.value;
        sim.form = shared.uShockR.value > 10.2 ? 0 : 1;
        shared.uGiantGlow.value = 1 - ease((shared.uShockR.value - 2) / 6);
      }
    } else {
      shared.uLightR.value = -10;
      shared.uFlash.value = 0;
      shared.uAfterglow.value = 0;
      fireball.uBall.value = 0;
      giant.uStrip.value = -10;
      shared.uGiantGlow.value = 1;
      sim.form = 1;
    }

    const dipping = sim.phase === 'dip' ? ease(sim.age / 0.5) : 0;
    const dimGoal = 1 - 0.9 * dipping;
    companion.uDim.value = after ? lerp(companion.uDim.value, 1, follow(6, dt)) : dimGoal;
    companion.uMass.value = after ? lerp(1, 0.16, ease(g)) : mass;
    const size = after ? lerp(0.054, 0.17, ease(g * 1.2 - 0.2)) : lerp(0.17, 0.088, Math.pow(mass, 1.1)) * (1 - 0.45 * dipping);
    companion.uSize.value = lerp(companion.uSize.value, size, follow(7, dt));
    const fill = after ? 0.66 * ease((g - 0.45) / 0.55) : lerp(0.66, 1, mass) * (1 - 0.62 * dipping);
    companion.uFill.value = lerp(companion.uFill.value, fill, follow(after ? 5 : 8, dt));
    companion.uTremble.value = after ? 0 : ease((mass - 0.8) / 0.2);
    companion.uSpin.value += dt * (after ? lerp(2.6 + power * 2.2, 0.9, g) : lerp(0.9, 4.0, mass * mass));
    companion.uImpact.value.z *= Math.exp(-2.6 * dt);

    const holdingPulsar = after && sim.held && sim.grip === 'pulsar' && sim.phase !== 'gather';
    sim.jetPower = lerp(power, holdingPulsar ? 1 : 0, follow(holdingPulsar ? 2.2 : 0.8, dt));
    sim.jetPulse *= Math.exp(-2.1 * dt);
    const jetBase = after ? 0.78 * ease((t - 4.5) / 3.5) * (1 - ease(g * 1.8)) : 0.22 * companion.uTremble.value;
    const jetGoal = jetBase + 1.35 * sim.jetPower + 0.62 * sim.jetPulse;
    wind.uJet.value = lerp(wind.uJet.value, jetGoal, follow(4, dt));
    wind.uJetPower.value = clamp(sim.jetPower + sim.jetPulse * 0.8);
    wind.uWind.value = after ? ease((t - 3.8) / 4.2) * (1 - ease(g * 1.6)) * (1 + 0.18 * sim.jetPower) : 0;
    wind.uFlow.value += dt * (0.85 + 1.35 * sim.jetPower + 0.6 * sim.jetPulse);

    // A strengthened jet is a real wind: sustained, it blows its own lanes through the web.
    if (sim.jetPower > 0.55 && holdingPulsar) {
      sim.jetClock += dt;
      if (sim.jetClock > 0.85) {
        sim.jetClock = 0;
        sim.jetSide = -(sim.jetSide || 1);
        d.copy(companion.uN.value).multiplyScalar(sim.jetSide);
        a.copy(star).addScaledVector(d, 0.72 + random() * 0.5);
        comb(a, d.x, d.y, 0.95);
      }
    } else sim.jetClock = 0.5;

    // The lighthouse sweep. Even at full strength it passes any strand about once a second.
    sim.beamTurn += dt * (1.05 + 1.9 * sim.jetPower);
    remnant.uBeam.value.copy(companion.uN.value).multiplyScalar(0.42)
      .addScaledVector(companion.uU.value, Math.cos(sim.beamTurn) * 0.9)
      .addScaledVector(companion.uV.value, Math.sin(sim.beamTurn) * 0.9).normalize();

    halo.position.copy(star);
    halo.material.opacity = (after ? 0.30 + 0.14 * sim.jetPower : 0.24 + 0.16 * mass) * companion.uDim.value;
    halo.scale.setScalar(haloSize * (after ? 0.62 : lerp(1, 0.8, mass)));
    bloom.position.copy(star);
    bloom.material.opacity = shared.uFlash.value * 0.72;
    bloom.scale.setScalar(bloomSize * (0.5 + 0.8 * ease(after ? t / 1.4 : 0)));
  }

  setDiscPlane(homeN);
  companion.uSize.value = 0.16;

  return {
    update(frame) {
      const dt = clamp(frame.dt || 0, 0, 0.05);
      shared.uTime.value = frame.time;
      handleHand(frame, dt);
      constellation?.update(frame, dt, absorbConstellation);
      advancePhase(dt, frame.down);
      lightTheScene(dt);
      updateGiant(dt);

      const steps = Math.max(1, Math.ceil(dt / 0.017));
      const slice = dt / steps;
      for (let i = 0; i < steps; i++) {
        leak(slice);
        if (sim.pulling) drawGas(slice);
        stepStream(sip, slice, sim.mass < 0.36 ? 0.0011 : 0);
        stepStream(cord, slice, 0.0042);
      }
      writeStream(sip);
      writeStream(cord);

      updateEchoes(dt);
      updateLoops(dt);
      updateCombs(dt);
      updateKnots(dt);
      updateSeeds(dt);
      updateSkates(frame, dt);

      // The host's beam lands on what is actually being touched.
      if (sim.held && sim.grip === 'pulsar') return beamEnd.copy(star);
      if (sim.held && sim.grip === 'seed') return beamEnd.copy(seedState[0].p);
      if (sim.phase === 'feed' && !sim.pulling && contact.onFace) return beamEnd.copy(contact.point);
      return undefined;
    },
  };
}
