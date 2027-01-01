// Rain Canopy: a jungle where water has weight and every leaf is a spring.
// Ethan asked for worlds that are "very interactive", so nothing here is a canned sequence. Leaves
// only know their own water, bend and twist. Cascades, flowers, frog accidents and the waking
// bough all follow from where the water really lands. — Claude Opus 5.6
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const MAIN = 9; // leaves that hold water
const LEAVES = 22; // plus framing and middle-distance leaves that share the same springs
const PARCELS = 42; // falling samples per pouring stream
const DROPS = 210;
const BUDS = 62;
const FERNS = 150;
const GRAVITY = 5;
const WATER_PULL = 0.8; // how hard a full leaf's water bends it
const TIP_POINT = 0.42; // sag at which the skin of water at the drip tip breaks
const BOUGH_Z = -0.2;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const boughY = x => -1.74 + 0.045 * Math.sin(x * 1.25 + 0.4) + 0.022 * x;
const boughR = x => 0.21 + 0.02 * Math.sin(x * 2.3) + 0.012 * x;
const glslColour = hex => {
  const c = new T.Color(hex);
  return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`;
};

// ---------------------------------------------------------------------------------------------
// Shading language shared by every surface. One sky function feeds the backdrop, the mist, the
// reflections and the inside of each droplet, so the whole room agrees on where the sun is.
// — Claude Opus 5.6
const GL_NOISE = `
uniform float uTime;
float rcSat(float x){return clamp(x,0.,1.);}
float rcHash(vec3 p){p=fract(p*.3183099+vec3(.71,.113,.419));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float rcNoise(vec3 x){
  vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(rcHash(i),rcHash(i+vec3(1,0,0)),f.x),mix(rcHash(i+vec3(0,1,0)),rcHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(rcHash(i+vec3(0,0,1)),rcHash(i+vec3(1,0,1)),f.x),mix(rcHash(i+vec3(0,1,1)),rcHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;

const GL_LIGHT = `
const vec3 rcSun=vec3(-.2074,.2640,-.9420);
vec3 rcSky(vec3 d){
  vec2 p=d.xy/max(.2,-d.z);
  vec3 c=mix(${glslColour('#c4c47c')},${glslColour('#2a6a45')},smoothstep(.0,.27,p.y));
  c=mix(c,${glslColour('#2c6957')},1.-smoothstep(-.31,-.02,p.y));
  float r=length((p-vec2(-.095,.075))*vec2(.85,1.15));
  return c+vec3(1.,.69,.25)*(.9*exp(-r*8.)+.24*exp(-r*2.4))+vec3(1.,.9,.62)*exp(-r*34.);
}
float rcDapple(vec3 p){
  vec2 q=p.xy-p.z*vec2(.22,-.28);
  float n=rcNoise(vec3(q*1.7,uTime*.045))*.64+rcNoise(vec3(q*4.3+7.,uTime*.07))*.36;
  return smoothstep(.3,.62,n);
}
vec3 rcAir(vec3 c,vec3 p){
  vec3 d=p-cameraPosition;float far=length(d),deep=max(far-8.8,0.);
  return mix(c,rcSky(d/far),1.-exp(-deep*(.033+.014*rcSat(-p.y*.12))));
}
vec3 rcRoll(vec3 c){vec3 k=max(c-.7,0.);return min(c,vec3(.7))+.3*k/(k+.34);}
vec3 rcLit(vec3 alb,vec3 N,vec3 P,float thin){
  vec3 V=normalize(cameraPosition-P);
  float back=rcSat(dot(N,rcSun)*.5+.5),rim=pow(1.-abs(dot(N,V)),2.5);
  vec3 light=mix(vec3(.15,.19,.12),vec3(.52,.64,.5),N.y*.5+.5)+vec3(.36,.4,.35)*rcSat(N.z*.6+.4);
  light+=vec3(1.,.78,.38)*(back*.45+thin*.75);
  return alb*light+vec3(1.,.78,.4)*rim*back*.32;
}
vec3 rcBump(vec3 N,vec3 p,float h,float k){
  vec3 a=dFdx(p),b=dFdy(p),r1=cross(b,N),r2=cross(N,a);float det=dot(a,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  return normalize((abs(det)+1e-7)*N-k*g);
}
// A droplet is a tiny lens: the bright world behind it appears upside down.
vec3 rcDrop(vec3 N,vec3 V){
  float f=pow(1.-rcSat(dot(N,V)),3.);
  vec3 c=rcSky(normalize(vec3(-N.x*.55-.05,-N.y*.5+.03,-1.)))*(1.05-.75*f);
  c+=vec3(1.,.95,.8)*smoothstep(.93,.985,dot(N,normalize(vec3(-.35,.62,.7))));
  return c+vec3(.9,.75,.4)*f*rcSat(-N.y+.2)*.5;
}
`;

const GL_END = 'gl_FragColor.rgb=rcRoll(gl_FragColor.rgb);\n#include <colorspace_fragment>\n';

// The one definition of a leaf's bent shape for the graphics card. leafPoint() below is the same
// arithmetic for the physics, so water, frogs and beads always sit on the visible surface.
// — Claude Opus 5.6
const GL_LEAF = `
uniform vec4 uLA[${LEAVES}];uniform vec4 uLB[${LEAVES}];uniform vec4 uLC[${LEAVES}];
uniform vec4 uLD[${LEAVES}];uniform vec4 uLE[${LEAVES}];
float rcHalf(int i,float s){float t=clamp(s,.0006,.9994);return uLB[i].y*pow(t,uLD[i].z)*pow(1.-t,uLD[i].w);}
vec3 rcLeaf(int i,float s,float w,float lift){
  vec4 A=uLA[i],B=uLB[i],C=uLC[i],E=uLE[i];
  float hw=rcHalf(i,s),se=s-E.x*w*w*pow(1.-s,3.),k=B.w*se;
  float ch=se*B.x*(1.-k*k/24.),at=B.z+k,am=B.z+k*.5,ro=C.x+C.y*se,u=w*hw,e=abs(w);
  float y=C.z*w*w*hw+lift+.028*(1.-.8*s)*exp(-u*u*2600.);
  y+=e*e*e*hw*(.055*sin(se*24.+w*3.+A.x*9.)+E.y*sin(uTime*1.9+se*8.+A.x*5.+w*2.));
  float sd=u*cos(ro)+y*sin(ro),up=-u*sin(ro)+y*cos(ro);
  float al=cos(am)*ch+sin(at)*up,hy=-sin(am)*ch+cos(at)*up;
  vec2 h=vec2(cos(A.w),sin(A.w));float g=h.x<0.?-1.:1.;
  return A.xyz+vec3(h.x*al-h.y*g*sd,hy,h.y*al+h.x*g*sd);
}
`;

// ---------------------------------------------------------------------------------------------
// Geometry helpers.

// Collects bark-like surfaces (trunks, stems, lianas, roots) into one draw.
class BarkBatch {
  constructor() { this.position = []; this.normal = []; this.surf = []; this.tint = []; this.sway = []; this.index = []; }
  get count() { return this.position.length / 3; }
  vertex(p, n, s, tint, moss, sway) {
    this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.surf.push(s.x, s.y, s.z);
    this.tint.push(tint.r, tint.g, tint.b, moss); this.sway.push(sway);
  }
  grid(start, columns, rows) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const a = start + r * (columns + 1) + c, b = a + columns + 1;
      this.index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('aSurf', new T.Float32BufferAttribute(this.surf, 3));
    g.setAttribute('aTint', new T.Float32BufferAttribute(this.tint, 4));
    g.setAttribute('aSway', new T.Float32BufferAttribute(this.sway, 1));
    g.setIndex(this.index);
    return g;
  }
}

function addTube(batch, points, radius, sides, segments, hex, { sway = 0, moss = 0.8, flat = 1, seed = 0 } = {}) {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
  const tint = new T.Color(hex), start = batch.count;
  const p = new T.Vector3(), tangent = new T.Vector3(), up = new T.Vector3(0.12, 0.2, 1), side = new T.Vector3();
  const n = new T.Vector3(), v = new T.Vector3(), s = new T.Vector3(), last = new T.Vector3();
  let along = 0;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPoint(t, p); curve.getTangent(t, tangent);
    if (i) along += p.distanceTo(last);
    last.copy(p);
    up.addScaledVector(tangent, -up.dot(tangent)).normalize();
    side.crossVectors(tangent, up).normalize();
    const r = radius(t);
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
      n.set(0, 0, 0).addScaledVector(side, c / flat).addScaledVector(up, q).normalize();
      v.copy(p).addScaledVector(side, c * r * flat).addScaledVector(up, q * r);
      s.set(c * r + seed * 3.7, along, q * r + seed * 1.9);
      batch.vertex(v, n, s, tint, moss, sway * t);
    }
  }
  batch.grid(start, sides, segments);
}

// One great trunk, too wide for the window, with flutes that flare into buttresses below.
function addGreatTrunk(batch) {
  const columns = 110, rows = 26, start = batch.count, cx = 13.6, cz = -24, tint = new T.Color('#7d6746');
  const wall = (a, y, out) => {
    const flare = 1 - smooth(-9, 7, y), flute = Math.pow(Math.abs(Math.sin(a * 7.5 + 0.35 * Math.sin(y * 0.16 + a * 3))), 0.7);
    const r = 12.6 + flute * (0.75 + flare * 2.1) + 0.3 * Math.sin(a * 31 + y * 0.35) + flare * 0.8;
    return out.set(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r);
  };
  const p = new T.Vector3(), a1 = new T.Vector3(), a2 = new T.Vector3(), s = new T.Vector3();
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) {
    const a = mix(-1.95, 0.75, c / columns), y = mix(-17, 15, r / rows);
    wall(a, y, p); wall(a + 0.006, y, a1).sub(p); wall(a, y + 0.1, a2).sub(p);
    a1.cross(a2).normalize();
    s.copy(p).multiplyScalar(0.3);
    batch.vertex(p, a1, s, tint, 0.75, 0);
  }
  batch.grid(start, columns, rows);
}

function gridGeometry(columns, rows, map) {
  const position = [], index = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) position.push(...map(c / columns, r / rows));
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const a = r * (columns + 1) + c, b = a + columns + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return { position, index };
}

function instancedGrid(columns, rows, map, count) {
  const { position, index } = gridGeometry(columns, rows, map), g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.instanceCount = count;
  return g;
}

function instancedCopy(source, count) {
  const g = new T.InstancedBufferGeometry();
  g.setIndex(source.index);
  for (const name of ['position', 'normal']) g.setAttribute(name, source.attributes[name]);
  g.instanceCount = count;
  return g;
}

// Soft-bodied animals are assembled in two poses with matching vertices, so a jump is a blend.
class PoseBatch {
  constructor() { this.a = []; this.b = []; this.n = []; this.c = []; this.index = []; }
  blob(ca, ra, cb, rb, colour, kind, wide = 10, high = 7) {
    const start = this.a.length / 3, tint = new T.Color(colour);
    for (let r = 0; r <= high; r++) for (let c = 0; c <= wide; c++) {
      const u = c / wide * Math.PI * 2, v = r / high * Math.PI;
      const x = Math.cos(u) * Math.sin(v), y = Math.cos(v), z = Math.sin(u) * Math.sin(v);
      this.a.push(ca[0] + x * ra[0], ca[1] + y * ra[1], ca[2] + z * ra[2]);
      this.b.push(cb[0] + x * rb[0], cb[1] + y * rb[1], cb[2] + z * rb[2]);
      this.n.push(x, y, z); this.c.push(tint.r, tint.g, tint.b, kind);
    }
    this.stitch(start, wide, high);
  }
  limb(pa, pb, radius, colour, kind, sides = 6, segments = 9) {
    const start = this.a.length / 3, tint = new T.Color(colour), n = new T.Vector3(), t = new T.Vector3();
    const curves = [pa, pb].map(list => new T.CatmullRomCurve3(list.map(p => new T.Vector3(...p))));
    const side = new T.Vector3(), up = new T.Vector3(), p = new T.Vector3();
    curves.forEach((curve, pose) => {
      for (let i = 0; i <= segments; i++) {
        const f = i / segments, r = radius(f);
        curve.getPoint(f, p); curve.getTangent(f, t);
        side.set(0.13, 0.2, 1).cross(t).normalize(); up.crossVectors(t, side);
        for (let j = 0; j <= sides; j++) {
          const a = j / sides * Math.PI * 2;
          n.set(0, 0, 0).addScaledVector(side, Math.cos(a)).addScaledVector(up, Math.sin(a));
          (pose ? this.b : this.a).push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r);
          if (!pose) { this.n.push(n.x, n.y, n.z); this.c.push(tint.r, tint.g, tint.b, kind); }
        }
      }
    });
    this.stitch(start, sides, segments);
  }
  stitch(start, columns, rows) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      const a = start + r * (columns + 1) + c, b = a + columns + 1;
      this.index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  build(count) {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.a, 3));
    g.setAttribute('aPose', new T.Float32BufferAttribute(this.b, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aTint', new T.Float32BufferAttribute(this.c, 4));
    g.setIndex(this.index);
    g.instanceCount = count;
    return g;
  }
}

// ---------------------------------------------------------------------------------------------
// Leaves on the processor.

function makeLeaf(i, o) {
  const a = o.a ?? 0.5, b = o.b ?? 1.05, peak = a / (a + b);
  return {
    i, x: o.x ?? 0, y: o.y ?? 0, z: o.z ?? 0, yaw: o.yaw, d: Math.cos(o.yaw) < 0 ? -1 : 1,
    length: o.length, width: o.width / (peak ** a * (1 - peak) ** b), a, b,
    restPitch: o.pitch ?? -0.35, restCurl: o.curl ?? 0.75, pitch: 0, curl: 0, twist: 0,
    roll: o.roll ?? 0.58, cup: o.cup ?? 0.5, lobe: o.lobe ?? 0.12, hue: o.hue ?? 0.5,
    m: o.water ?? 0, q: 0, qv: 0, r: 0, rv: 0, pool: 0.35, open: false, flow: 0, dew: 1, ripple: 0, hand: 0,
    seep: o.seep ?? 0, seepTimer: 0.3 + i * 0.13, emit: 0, frogs: 0, frogPull: 0, held: false, target: 0, aimTwist: 0,
    breeze: 0.6 + (i * 0.37) % 1, wasOpen: false,
  };
}

// Sag lowers the stalk a little and curls the blade a lot. Pulling sideways straightens the blade
// so it throws further, or curls it under so it pours back towards its stem. — Claude Opus 5.6
function poseLeaf(l) {
  l.pitch = l.restPitch + 0.25 * l.q;
  l.curl = Math.max(0.05, l.restCurl + 0.7 * l.q - l.d * l.r * 0.78);
  l.twist = l.r * 0.5;
}

function halfWidth(l, s) { const t = clamp(s, 0.0006, 0.9994); return l.width * t ** l.a * (1 - t) ** l.b; }

function leafPoint(l, s, w, lift, out) {
  const hw = halfWidth(l, s), se = s - l.lobe * w * w * (1 - s) ** 3, k = l.curl * se;
  const ch = se * l.length * (1 - k * k / 24), at = l.pitch + k, am = l.pitch + k * 0.5, ro = l.roll + l.twist * se;
  const u = w * hw, y = l.cup * w * w * hw + lift;
  const sd = u * Math.cos(ro) + y * Math.sin(ro), up = -u * Math.sin(ro) + y * Math.cos(ro);
  const al = Math.cos(am) * ch + Math.sin(at) * up, hx = Math.cos(l.yaw), hz = Math.sin(l.yaw);
  return out.set(l.x + hx * al - hz * l.d * sd, l.y - Math.sin(am) * ch + Math.cos(at) * up, l.z + hz * al + hx * l.d * sd);
}

function tipVelocity(l, out) {
  const at = l.pitch + l.curl, speed = 0.55 + 0.85 * l.flow + 1.0 * Math.max(0, l.d * l.r);
  return out.set(Math.cos(l.yaw) * Math.cos(at) * speed, -Math.sin(at) * speed, Math.sin(l.yaw) * Math.cos(at) * speed);
}

// Finds where a falling point crosses a leaf. Depth is judged generously, because nobody can tell
// from the front that a stream missed a leaf by a hand's breadth. — Claude Opus 5.6
const landing = { s: 0, w: 0, y: 0 };
function crossesLeaf(l, x, y0, y1, z) {
  if (y1 > l.y + 0.5 || y0 < l.y - l.length) return false;
  const hx = Math.cos(l.yaw), hz = Math.sin(l.yaw), dx = x - l.x, dz = z - l.z;
  const along = dx * hx + dz * hz;
  if (along < 0.03 || along > l.length) return false;
  let s = along / l.length;
  for (let n = 0; n < 3; n++) s = along / (l.length * Math.max(0.25, Math.cos(l.pitch + l.curl * s * 0.5)));
  if (s > 0.96) return false;
  const hw = halfWidth(l, s), ro = l.roll + l.twist * s;
  const w = (dz * hx - dx * hz) * l.d * 0.55 / Math.max(0.05, hw * Math.cos(ro));
  if (Math.abs(w) > 1.08) return false;
  const k = l.curl * s, chord = s * l.length * (1 - k * k / 24);
  const surface = l.y - Math.sin(l.pitch + k * 0.5) * chord + Math.cos(l.pitch + k) * (-w * hw * Math.sin(ro) + l.cup * w * w * hw * Math.cos(ro));
  if (y0 < surface - 0.03 || y1 > surface) return false;
  landing.s = s; landing.w = w; landing.y = surface;
  return true;
}

// Each lower leaf is grown where the leaf above really pours, using the same falling path as the
// live water. That is what lets one tipped leaf set off the others by weight alone, without any
// script linking them. — Claude Opus 5.6
function plantLeaves(random) {
  const PI = Math.PI;
  const leaves = [
    makeLeaf(0, { x: -3.28, y: 1.66, z: -0.3, yaw: 0.18, length: 1.52, width: 0.54, water: 0.52, seep: 0.021, hue: 0.35, lobe: 0.16 }),
    makeLeaf(1, { yaw: -0.08, length: 1.42, width: 0.5, water: 0.5, seep: 0.019, hue: 0.7, a: 0.62, b: 1.0 }),
    makeLeaf(2, { yaw: PI - 0.2, length: 1.42, width: 0.52, water: 0.52, seep: 0.019, hue: 0.2, lobe: 0.17 }),
    makeLeaf(3, { yaw: 0.05, length: 1.32, width: 0.48, water: 0.5, seep: 0.018, hue: 0.55 }),
    makeLeaf(4, { x: -0.38, y: 1.5, z: -0.3, yaw: 0.2, length: 1.42, width: 0.5, water: 0.44, seep: 0.022, hue: 0.8, a: 0.6 }),
    makeLeaf(5, { yaw: PI - 0.1, length: 1.42, width: 0.52, water: 0.5, seep: 0.019, hue: 0.3, lobe: 0.18 }),
    makeLeaf(6, { yaw: 0.1, length: 1.4, width: 0.48, water: 0.48, seep: 0.019, hue: 0.6 }),
    makeLeaf(7, { yaw: PI - 0.15, length: 1.24, width: 0.46, water: 0.42, seep: 0.018, hue: 0.42, lobe: 0.15 }),
    makeLeaf(8, { x: -3.3, y: 0.1, z: -0.2, yaw: 0.2, length: 1.36, width: 0.46, water: 0.4, seep: 0.02, hue: 0.9, a: 0.62 }),
  ];
  const tip = new T.Vector3(), v = new T.Vector3(), spot = new T.Vector3();
  const pourSpot = (l, drop) => {
    l.q = 0.62; l.flow = 0.7; poseLeaf(l);
    leafPoint(l, 0.985, 0, 0, tip); tipVelocity(l, v);
    const t = (v.y + Math.sqrt(v.y * v.y + 2 * GRAVITY * drop)) / GRAVITY;
    l.q = 0; l.flow = 0;
    return tip.set(tip.x + v.x * t, tip.y - drop, tip.z + v.z * t);
  };
  const settle = (parent, child, drop, s) => {
    const land = pourSpot(parent, drop);
    child.q = 0.25; poseLeaf(child); child.x = child.y = child.z = 0;
    leafPoint(child, s, 0.25, 0, spot);
    child.x = land.x - spot.x; child.y = land.y - spot.y; child.z = land.z - spot.z;
  };
  settle(leaves[0], leaves[1], 0.17, 0.4);
  settle(leaves[1], leaves[2], 0.18, 0.4);
  settle(leaves[2], leaves[3], 0.17, 0.42);
  settle(leaves[4], leaves[5], 0.18, 0.42);
  settle(leaves[5], leaves[6], 0.18, 0.38);
  settle(leaves[6], leaves[7], 0.17, 0.4);
  // The far left leaf joins the first staircase at its last step.
  const land = pourSpot(leaves[8], 0.18).clone();
  leaves[3].q = 0.25; poseLeaf(leaves[3]); leafPoint(leaves[3], 0.27, 0.1, 0, spot);
  leaves[8].x += spot.x - land.x; leaves[8].y += spot.y - land.y; leaves[8].z += spot.z - land.z;

  const others = [
    // Dark leaves close to the glass.
    [-3.35, -1.62, 2.5, 0.5, 1.75, 0.5], [3.1, 1.62, 2.3, PI - 0.35, 1.5, 0.42], [-2.75, 1.72, 2.7, 0.2, 1.1, 0.36], [3.3, -1.1, 2.2, PI - 0.3, 1.2, 0.36],
    // Softer leaves behind the staircase.
    [-5.0, 2.15, -2.4, 0.15, 2.3, 0.75], [3.9, 1.95, -1.9, PI - 0.1, 2.0, 0.62], [4.9, 0.55, -2.8, PI - 0.2, 2.3, 0.72], [3.6, -0.75, -1.7, PI - 0.05, 1.7, 0.5],
    [-5.3, -0.75, -2.3, 0.1, 2.2, 0.66], [0.75, 2.45, -2.2, 0.15, 1.9, 0.6], [-1.5, 2.55, -2.6, PI - 0.1, 1.9, 0.6], [2.35, 0.95, -1.5, 0.1, 1.5, 0.44], [-4.3, -1.75, -1.4, 0.2, 1.8, 0.5],
  ];
  others.forEach(([x, y, z, yaw, length, width], n) => leaves.push(makeLeaf(MAIN + n, {
    x, y, z, yaw, length, width, pitch: -0.3 + random() * 0.2, curl: 0.7 + random() * 0.4, roll: 0.42 + random() * 0.25, hue: random(), lobe: 0.1 + random() * 0.08, a: 0.48 + random() * 0.16,
  })));
  for (const l of leaves) {
    // Begin already at rest under the water each leaf is carrying.
    l.q = 0.3 * WATER_PULL * l.m / (1 - 1.2 * WATER_PULL * l.m);
    l.pool = clamp(0.3 + 1.2 * l.q, 0.2, 0.93); l.dew = 1;
    poseLeaf(l);
  }
  return leaves;
}

// ---------------------------------------------------------------------------------------------
// The still parts of the jungle, built once.

function buildWood(leaves, random) {
  const wood = new BarkBatch();
  addGreatTrunk(wood);

  // Neighbouring trees between us and the sun, each with its own flare and lean.
  for (const [x, z, r, lean, seed] of [[-9.6, -15, 1.05, 0.5, 1], [-5.7, -20, 0.95, -0.4, 2], [-14, -23, 1.7, 0.3, 3], [-4.1, -31, 1.0, 0.4, 4], [-9.8, -34, 1.5, -0.6, 5], [-17.5, -31, 1.4, 0, 6]]) {
    addTube(wood, [[x - lean, -18, z], [x, -7, z], [x + lean * 0.4, 0, z], [x + lean, 8, z], [x + lean * 1.6, 17, z]],
      t => r * (1 + 1.5 * Math.exp(-t * 7) + 0.06 * Math.sin(t * 40)), 14, 14, '#6d5a3c', { moss: 0.65, seed });
  }
  // Buttress roots: tall thin fins arching out of the great trunk across the middle distance.
  addTube(wood, [[7.5, 2.6, -13], [4.3, 0.4, -10.6], [1.5, -1.9, -9], [-0.6, -5.2, -8.6], [-1.6, -11, -8.4]], t => 0.3 - 0.12 * t + 0.04 * Math.sin(t * 9), 12, 26, '#7a6442', { moss: 1, flat: 1.9, seed: 8 });
  addTube(wood, [[9.5, 1.6, -11], [6.2, -0.9, -8.6], [3.9, -3.1, -7.4], [2.6, -6.4, -7], [2.2, -12, -7]], t => 0.26 - 0.09 * t, 12, 24, '#6f5a3b', { moss: 1, flat: 1.9, seed: 9 });
  addTube(wood, [[-13, 3.4, -12], [-8.8, 0.6, -9.4], [-6.2, -2.0, -8.2], [-5.1, -5.4, -8], [-4.9, -12, -8]], t => 0.25 - 0.08 * t, 12, 24, '#6a573a', { moss: 1, flat: 1.8, seed: 10 });

  // The bough everything stands on. The bark of the sleeper matches it on purpose.
  const bough = [];
  for (let x = -11; x <= 10.01; x += 1.5) bough.push([x, boughY(x), BOUGH_Z]);
  addTube(wood, bough, t => boughR(mix(-11, 10, t)), 16, 90, '#7b6140', { moss: 1, seed: 11 });
  addTube(wood, [[-2.9, boughY(-2.9), BOUGH_Z], [-3.6, -2.05, 0.2], [-4.6, -2.9, 0.5]], t => 0.15 * (1 - t * 0.6), 9, 10, '#7b6140', { moss: 0.9, seed: 12 });
  addTube(wood, [[2.4, boughY(2.4), BOUGH_Z], [2.9, -2.2, -0.5], [3.3, -3.6, -0.7]], t => 0.13 * (1 - t * 0.5), 9, 10, '#7b6140', { moss: 0.9, seed: 13 });

  // Climbing stems carry the leaves. Their curves are taken from where the leaves were planted.
  const at = i => leaves[i], stem = (points, seed) => addTube(wood, points, t => 0.062 - 0.02 * t, 9, 40, '#6f7440', { moss: 0.6, sway: 0.02, seed });
  stem([[-4.0, -3.2, -0.8], [-3.72, -1.2, -0.65], [at(8).x - 0.2, at(8).y - 0.3, -0.55], [at(0).x - 0.2, at(0).y - 0.35, -0.55], [at(0).x - 0.5, 2.9, -0.7], [-4.1, 7, -1]], 21);
  stem([[at(3).x + 0.05, boughY(-2.3), -0.35], [at(3).x - 0.16, at(3).y - 0.25, -0.5], [at(1).x - 0.05, at(1).y - 0.8, -0.62], [at(1).x - 0.17, at(1).y - 0.2, -0.55], [at(1).x + 0.1, 2.7, -0.8], [-2.0, 7, -1]], 22);
  stem([[at(2).x - 0.05, boughY(-0.4), -0.35], [at(2).x + 0.12, at(2).y - 0.8, -0.55], [at(6).x - 0.1, at(6).y - 0.1, -0.6], [at(4).x + 0.05, at(4).y - 0.8, -0.62], [at(4).x - 0.16, at(4).y - 0.2, -0.55], [-0.75, 2.9, -0.7], [-0.4, 7, -1]], 23);
  stem([[at(7).x + 0.35, boughY(1.8), -0.35], [at(7).x + 0.17, at(7).y - 0.25, -0.5], [at(5).x + 0.3, at(5).y - 0.8, -0.65], [at(5).x + 0.17, at(5).y - 0.2, -0.55], [at(5).x + 0.4, 2.8, -0.7], [2.2, 7, -1]], 24);
  for (const l of leaves) {
    const hx = Math.cos(l.yaw), near = l.i < MAIN, back = near ? -0.55 : l.z - 0.25;
    addTube(wood, near
      ? [[l.x - hx * 0.17, l.y - 0.3, back], [l.x - hx * 0.13, l.y - 0.12, mix(back, l.z, 0.45)], [l.x - hx * 0.03, l.y - 0.012, l.z], [l.x + hx * 0.07, l.y + 0.012, l.z]]
      : [[l.x - hx * 1.4, l.y - 0.9, back], [l.x - hx * 0.6, l.y - 0.25, l.z - 0.1], [l.x, l.y, l.z], [l.x + hx * 0.08, l.y + 0.02, l.z]],
    t => near ? mix(0.042, 0.02, t) : mix(0.06, 0.024, t), 7, 12, l.z > 1 ? '#1d2a17' : '#7f9a45', { moss: 0.1, seed: 30 + l.i });
  }

  // Lianas: some hang straight, some swing between trees. They stir when the hand goes past.
  for (const [x, z, low, bow, r, seed] of [[-2.9, -2.6, -9, 0.5, 0.045, 41], [-0.9, -3.4, -2.2, -0.35, 0.035, 42], [0.35, -1.6, 0.5, 0.2, 0.024, 43], [2.75, -1.3, -1.0, 0.25, 0.03, 44], [3.5, -3.8, -9, -0.6, 0.06, 45], [5.4, -5.5, -9, 0.7, 0.08, 46], [-5.6, -4.4, -9, 0.4, 0.06, 47], [-1.9, -6.5, -9, 0.7, 0.06, 48], [1.7, -6, -9, -0.5, 0.05, 49], [-7.6, -7, -9, -0.6, 0.08, 50]]) {
    addTube(wood, [[x - bow, 9, z], [x + bow * 0.7, 4.5, z], [x - bow * 0.4, 1.4, z + 0.1], [x + bow * 0.35, mix(1.4, low, 0.5), z], [x, low, z + 0.1]], t => r * (1 - 0.35 * t), 7, 34, '#6c6a3a', { moss: 0.7, sway: 0.5, seed });
  }
  for (const [x0, y0, x1, y1, z, sag, seed] of [[-8, 3.6, -1.2, 3.1, -5, 2.4, 61], [-1.6, 4.4, 7, 3.0, -6.5, 2.9, 62], [-9.5, 1.2, 2.4, 2.2, -9.5, 3.1, 63], [2.0, 2.9, 5.4, 1.3, -2.6, 1.2, 64]]) {
    const points = [];
    for (let n = 0; n <= 6; n++) { const t = n / 6; points.push([mix(x0, x1, t), mix(y0, y1, t) - sag * 4 * t * (1 - t), z + 0.3 * Math.sin(n * 2 + seed)]); }
    addTube(wood, points, t => 0.05 + 0.012 * Math.sin(t * 30), 7, 40, '#645d38', { moss: 1, sway: 0.1, seed });
  }
  // The fruit vine hangs in the open air to the right of the staircase.
  addTube(wood, [[2.55, 7, -0.9], [2.3, 3, -0.5], [2.05, 1.9, -0.1], [2.12, 1.1, 0.05], [1.98, 0.55, 0.1], [2.02, 0.28, 0.1]], t => 0.03 - 0.014 * t, 7, 36, '#6b7a3c', { moss: 0.3, sway: 0.03, seed: 65 });
  return wood.build();
}

function smallLeafGeometry(count) {
  const { position, index } = gridGeometry(2, 4, (u, v) => {
    const w = u * 2 - 1, half = 0.3 * Math.pow(v, 0.6) * Math.pow(1 - v, 0.85) * 2.1;
    return [w * half, v, -v * v * 0.28 + Math.abs(w) * half * 0.35];
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
  g.userData.count = count;
  return g;
}

function fernGeometry() {
  const position = [], index = [], spine = v => [0, 0.92 * Math.sin(v * 1.5) * 0.78, v * 0.25 + 0.75 * v * v];
  for (let n = 0; n < 11; n++) {
    const v = 0.08 + n / 11 * 0.9, reach = 0.34 * Math.pow(Math.sin(Math.PI * Math.pow(v, 0.7)), 0.8) + 0.015, c = spine(v), d = spine(v + 0.055);
    for (const side of [-1, 1]) {
      const k = position.length / 3;
      position.push(...c, side * reach * 0.45, d[1] + 0.03, d[2] + 0.02, side * reach, c[1] - reach * 0.22, c[2] + reach * 0.42, side * reach * 0.4, c[1] - 0.035, c[2] - 0.015);
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  for (let n = 0; n < 6; n++) {
    const k = position.length / 3, a = spine(n / 6), b = spine((n + 1) / 6), w = 0.016 * (1 - n / 7);
    position.push(-w, ...a.slice(1), w, ...a.slice(1), -w * 0.8, ...b.slice(1), w * 0.8, ...b.slice(1));
    index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

// aPetal: angle round the flower, distance along the petal, side to side, and which ring it is in.
function flowerGeometry() {
  const position = [], petal = [], index = [];
  for (let n = 0; n < 9; n++) {
    const inner = n >= 5, angle = inner ? (n - 5) / 4 * Math.PI * 2 + 0.5 : n / 5 * Math.PI * 2, start = position.length / 3;
    for (let r = 0; r <= 4; r++) for (let c = 0; c <= 2; c++) { position.push(0, r / 4, 0); petal.push(angle, r / 4, c - 1, inner ? 1 : 0); }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) { const a = start + r * 3 + c; index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  for (let n = 0; n < 5; n++) {
    const start = position.length / 3, angle = n / 5 * Math.PI * 2;
    for (const [r, c] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { position.push(0, r, 0); petal.push(angle, r, c, 2); }
    index.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('aPetal', new T.Float32BufferAttribute(petal, 4)); g.setIndex(index);
  return g;
}

function frogGeometry(count) {
  const g = new PoseBatch(), blue = '#1668f0', deep = '#0b2f9e';
  g.blob([-0.1, 0.31, 0], [0.45, 0.25, 0.31], [-0.02, 0.3, 0], [0.52, 0.2, 0.26], blue, 0, 14, 9);
  g.blob([0.3, 0.43, 0], [0.27, 0.19, 0.26], [0.4, 0.34, 0], [0.28, 0.17, 0.24], blue, 0, 12, 8);
  g.blob([0.3, 0.33, 0], [0.24, 0.13, 0.22], [0.4, 0.25, 0], [0.25, 0.11, 0.2], '#8fd0ff', 1, 10, 6);
  for (const s of [-1, 1]) {
    g.blob([0.36, 0.56, s * 0.17], [0.115, 0.1, 0.1], [0.45, 0.46, s * 0.16], [0.115, 0.1, 0.1], blue, 0, 8, 6);
    g.blob([0.4, 0.575, s * 0.215], [0.085, 0.085, 0.07], [0.49, 0.475, s * 0.205], [0.085, 0.085, 0.07], '#050607', 2, 9, 7);
    g.limb([[-0.36, 0.3, s * 0.2], [0.02, 0.36, s * 0.46], [-0.36, 0.08, s * 0.46], [0.02, 0.02, s * 0.62]], [[-0.42, 0.28, s * 0.18], [-0.85, 0.2, s * 0.3], [-1.22, 0.08, s * 0.24], [-1.62, -0.06, s * 0.32]], f => 0.105 - 0.075 * f + 0.02 * Math.sin(f * 9), deep, 0);
    g.limb([[0.2, 0.3, s * 0.2], [0.27, 0.16, s * 0.42], [0.4, 0.02, s * 0.42]], [[0.3, 0.28, s * 0.2], [0.58, 0.2, s * 0.36], [0.9, 0.24, s * 0.34]], f => 0.07 - 0.035 * f, deep, 0);
    for (const spread of [-0.09, 0.02, 0.13]) {
      g.blob([0.1 + spread * 0.4, 0.015, s * 0.62 + spread], [0.05, 0.018, 0.03], [-1.7, -0.08 + spread * 0.3, s * 0.33 + spread], [0.05, 0.02, 0.03], deep, 0, 6, 4);
      g.blob([0.47, 0.015, s * 0.42 + spread * 0.8], [0.04, 0.018, 0.028], [0.97, 0.25, s * 0.34 + spread], [0.04, 0.018, 0.028], deep, 0, 6, 4);
    }
  }
  return g.build(count);
}

function birdGeometry(count) {
  const g = new PoseBatch(), profile = [[0.98, 0.006], [0.7, 0.014], [0.47, 0.024], [0.42, 0.075], [0.33, 0.115], [0.22, 0.108], [0.08, 0.15], [-0.1, 0.165], [-0.28, 0.12], [-0.45, 0.05], [-0.5, 0.0]];
  const shape = f => { const x = f * (profile.length - 1), n = Math.min(profile.length - 2, Math.floor(x)), t = x - n; return [mix(profile[n][0], profile[n + 1][0], t), mix(profile[n][1], profile[n + 1][1], t)]; };
  const start = 0, wide = 10, high = 20;
  for (let r = 0; r <= high; r++) for (let c = 0; c <= wide; c++) {
    const [x, q] = shape(r / high), a = c / wide * Math.PI * 2, bend = x < 0 ? -0.35 * x * x : 0.0;
    g.a.push(x, Math.cos(a) * q + bend * 0.9, Math.sin(a) * q); g.b.push(0, 0, 0);
    g.n.push(0.15, Math.cos(a), Math.sin(a));
    const beak = x > 0.44, throat = !beak && x > 0.1 && Math.cos(a) < -0.1, belly = x <= 0.1 && Math.cos(a) < -0.45;
    const tint = new T.Color(beak ? '#161616' : throat ? '#e01e4e' : belly ? '#d9dfcf' : '#0f8f5b');
    g.c.push(tint.r, tint.g, tint.b, beak || belly ? 1 : 0);
  }
  g.stitch(start, wide, high);
  const sheet = (map, columns, rows, colour, kind) => {
    const from = g.a.length / 3, tint = new T.Color(colour);
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) { const [p, wing] = map(c / columns, r / rows); g.a.push(...p); g.b.push(wing, 0, 0); g.n.push(0, 1, 0); g.c.push(tint.r, tint.g, tint.b, kind); }
    g.stitch(from, columns, rows);
  };
  for (const s of [-1, 1]) {
    sheet((u, v) => { const chord = 0.3 * Math.pow(1 - v, 0.45) + 0.03; return [[0.14 - v * v * 0.24 - u * chord, 0.09 + 0.05 * Math.sin(u * 3), s * 0.09], s * v * 0.82]; }, 3, 8, '#5d6b63', 3);
    sheet((u, v) => [[-0.4 - v * 0.42, -0.05 - v * 0.14, s * (0.012 + u * (0.04 + v * 0.13))], 0], 2, 3, '#0a4f47', 0);
  }
  return g.build(count);
}

// ---------------------------------------------------------------------------------------------
// Surfaces.

const VERTEX_BARK = `
attribute vec3 aSurf;attribute vec4 aTint;attribute float aSway;
uniform vec3 uAim;uniform vec3 uPush;
varying vec3 vP;varying vec3 vN;varying vec3 vS;varying vec4 vC;
void main(){
  vec3 p=position;vec2 q=p.xy*8./(8.-p.z)-uAim.xy;float near=exp(-dot(q,q)*1.6);
  p.x+=aSway*(sin(uTime*.55+p.y*.7+p.z*2.)*.09+uPush.x*near*.7);
  p.z+=aSway*sin(uTime*.41+p.y*.5+p.x)*.06;
  vP=p;vN=normal;vS=aSurf;vC=aTint;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const FRAGMENT_BARK = `
uniform float uWet;
varying vec3 vP;varying vec3 vN;varying vec3 vS;varying vec4 vC;
void main(){
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
  float broad=rcNoise(vS*vec3(8.,1.5,8.)),fine=rcNoise(vS*vec3(25.,5.5,25.)+broad*2.5),patch1=rcNoise(vS*vec3(5.,3.6,5.)+3.);
  float groove=smoothstep(.2,.62,broad*.6+fine*.4),near=1.-smoothstep(-4.,-1.,-vP.z-6.);
  float fuzz=rcNoise(vS*vec3(48.,40.,48.))*near+.5*(1.-near);
  float moss=smoothstep(.42,.72,N.y*.42+.3+(patch1-.5)*1.1)*vC.a;
  N=rcBump(N,vP,mix(groove*.05,.05+patch1*.05+fuzz*.016,moss),clamp(-vP.z*.3,1.,3.4));
  vec3 bark=vC.rgb*mix(.3,1.2,groove)*(.75+.5*patch1);
  vec3 green=mix(${glslColour('#234f1e')},${glslColour('#93ad33')},fuzz*.55+patch1*.4);
  vec3 c=rcLit(mix(bark,green,moss),N,vP,moss*.12)*(.68+.55*rcDapple(vP));
  float edge=pow(1.-rcSat(dot(N,V)),4.),sheen=pow(rcSat(dot(N,normalize(vec3(-.3,.75,.6)))),26.);
  c+=uWet*(vec3(.85,.76,.5)*edge*.3+vec3(.7,.8,.75)*sheen*.22*groove*(1.-moss));
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

// Small leaves and ferns. aLook is sway phase, hue (1 or more means fern) and darkness.
const VERTEX_FOLIAGE = `
attribute vec3 aLook;uniform vec3 uAim;uniform vec3 uPush;
varying vec3 vP;varying vec3 vN;varying vec3 vL;varying vec2 vU;
void main(){
  vec3 p=(instanceMatrix*vec4(position,1.)).xyz,root=instanceMatrix[3].xyz;
  vec2 q=root.xy*8./(8.-root.z)-uAim.xy;float near=exp(-dot(q,q)*1.5),bend=length(p-root);
  p+=bend*vec3(sin(uTime*.9+aLook.x)*.09,cos(uTime*.73+aLook.x*1.7)*.07,sin(uTime*.6+aLook.x*2.3)*.05);
  p+=bend*near*vec3(uPush.x,uPush.y,-.3*length(uPush.xy))*.9;
  vP=p;vN=normalize(mat3(instanceMatrix)*normal);vL=aLook;vU=position.xy;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const FRAGMENT_FOLIAGE = `
varying vec3 vP;varying vec3 vN;varying vec3 vL;varying vec2 vU;
void main(){
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);if(dot(N,V)<0.)N=-N;
  float fern=step(1.,vL.y),hue=fract(vL.y),rib=(1.-fern)*(1.-smoothstep(.008,.035,abs(vU.x)));
  float through=rcSat(.45-dot(N,rcSun))*(.45+.75*rcDapple(vP));
  vec3 thin=mix(vec3(.34,.60,.085),vec3(.12,.40,.085),hue);
  vec3 c=thin*(.2+through*vec3(1.05,.92,.5))*(1.-.35*rib);
  c+=vec3(.035,.10,.03)*(.6+N.y*.5)+vec3(.55,.65,.5)*pow(1.-rcSat(dot(N,V)),5.)*.2;
  c*=vL.z*(.55+.45*smoothstep(-.1,.5,vU.y));
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

const FRAGMENT_BACKDROP = `
varying vec3 vD;
void main(){
  vec3 d=normalize(vD);vec2 p=d.xy/max(.2,-d.z);vec3 c=rcSky(d);
  float trunk=smoothstep(.58,.73,rcNoise(vec3(p.x*15.+3.,p.y*.7,2.)))*smoothstep(-.13,-.01,p.y);
  c=mix(c,c*vec3(.6,.72,.66),trunk*.62);
  float leaf=rcNoise(vec3(p*10.,1.))*.5+rcNoise(vec3(p*25.,4.))*.32+rcNoise(vec3(p*61.,9.))*.18;
  float crown=smoothstep(.03,.2,p.y+(leaf-.5)*.4-.02);
  c=mix(c,c*vec3(.3,.5,.34)+vec3(.002,.016,.006),crown*.82);
  float bank=rcNoise(vec3(p.x*6.+uTime*.012,p.y*22.,uTime*.018));
  c+=vec3(.42,.36,.17)*bank*.4*exp(-pow((p.y+.075)*12.,2.));
  // A river very far below: the first clue to how high this garden hangs.
  float down=-p.y-.115,line=-.14+.05*sin(p.y*40.)-down*.35;
  float river=(1.-smoothstep(.003+down*.05,.007+down*.075,abs(p.x-line)))*smoothstep(0.,.025,down);
  c=mix(c,vec3(1.05,.86,.48)*(.75+.35*rcNoise(vec3(p.x*40.,p.y*190.+uTime*.12,3.))),river*.8);
  gl_FragColor=vec4(c,1.);
  ${GL_END}
}`;

function buildScenery(scene, random, make, leaves) {
  const add = (geometry, material, order = 0) => { const m = new T.Mesh(geometry, material); m.frustumCulled = false; m.renderOrder = order; scene.add(m); return m; };
  const dummy = new T.Object3D(), spread = amount => (random() - 0.5) * 2 * amount;

  add(new T.PlaneGeometry(2, 2), make({}, `varying vec3 vD;
    void main(){vec4 v=inverse(projectionMatrix)*vec4(position.xy,1.,1.);vD=transpose(mat3(viewMatrix))*(v.xyz/v.w);gl_Position=vec4(position.xy,1.,1.);}`,
  FRAGMENT_BACKDROP, { depthWrite: false }), -10);

  const barkMaterial = make({ uWet: { value: 0.5 } }, VERTEX_BARK, FRAGMENT_BARK, { side: T.DoubleSide });
  add(buildWood(leaves, random), barkMaterial);

  // Crowns of ordinary tall trees, seen from above.
  const crowns = new T.InstancedMesh(new T.IcosahedronGeometry(1, 2), make({}, `varying vec3 vP;varying vec3 vN;varying float vH;
    void main(){vec3 root=instanceMatrix[3].xyz;float n=rcNoise(normal*2.3+root)*.7+rcNoise(normal*5.+root)*.35;vH=n;
      vec3 p=(instanceMatrix*vec4(position*(.72+n*.5),1.)).xyz;p.x+=sin(uTime*.25+root.x)*.05;vP=p;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  `varying vec3 vP;varying vec3 vN;varying float vH;
    void main(){float a=rcNoise(vP*3.1),b=rcNoise(vP*8.);vec3 N=rcBump(normalize(vN),vP,a*.3+b*.1,1.);
      vec3 c=rcLit(mix(${glslColour('#1f4d22')},${glslColour('#7f9c36')},rcSat(a*.7+vH*.5-.1)),N,vP,.25*a)*(.5+.7*vH);
      gl_FragColor=vec4(rcAir(c,vP),1.);${GL_END}}`), 46);
  for (let n = 0; n < 46; n++) {
    let z = 0, x = 0, slope = 0;
    // Leave a gap where the river shows.
    for (let tries = 0; tries < 8; tries++) {
      z = -13 - 40 * Math.pow(random(), 0.8); x = spread(0.62) * (8 - z); slope = x / (8 - z);
      if (Math.abs(slope + 0.17) > 0.045) break;
    }
    const size = 1.5 + random() * 1.5;
    dummy.position.set(x, -7.6 + spread(0.6), z); dummy.rotation.set(0, random() * 6, 0); dummy.scale.set(size * 1.2, size * 0.8, size); dummy.updateMatrix();
    crowns.setMatrixAt(n, dummy.matrix);
  }
  crowns.frustumCulled = false; scene.add(crowns);

  // Thin waterfalls that never reach the ground as water, only as mist.
  const falls = { position: [], uv: [], index: [] };
  for (const [x, top, z, width, lean, seed] of [[-1.9, 6.4, -17.5, 0.34, 0.5, 1], [-7.4, 7.5, -14, 0.24, -0.4, 2], [3.6, 2.2, -10.2, 0.2, -0.5, 3], [7.6, 5.2, -10, 0.3, 0.35, 4]]) {
    const start = falls.position.length / 3;
    for (let r = 0; r <= 30; r++) for (let c = 0; c <= 3; c++) {
      const v = r / 30, u = c / 3;
      falls.position.push(x + lean * Math.sqrt(v) + (u - 0.5) * width * (0.6 + v * 1.5), top - v * 17, z + 0.3 * Math.sin(u * Math.PI)); falls.uv.push(u + seed * 10, v);
    }
    for (let r = 0; r < 30; r++) for (let c = 0; c < 3; c++) { const a = start + r * 4 + c; falls.index.push(a, a + 4, a + 1, a + 4, a + 5, a + 1); }
  }
  const fallGeometry = new T.BufferGeometry();
  fallGeometry.setAttribute('position', new T.Float32BufferAttribute(falls.position, 3)); fallGeometry.setAttribute('uv', new T.Float32BufferAttribute(falls.uv, 2)); fallGeometry.setIndex(falls.index);
  add(fallGeometry, make({}, 'varying vec2 vU;varying vec3 vP;void main(){vU=uv;vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    `varying vec2 vU;varying vec3 vP;
    void main(){float u=fract(vU.x),v=vU.y,t=uTime*.62;
      float a=rcNoise(vec3(vU.x*13.,sqrt(v)*21.-t*2.6,1.)),b=rcNoise(vec3(vU.x*31.,sqrt(v)*34.-t*3.7,5.));
      float body=smoothstep(.0,.25,u)*smoothstep(.0,.25,1.-u),strand=smoothstep(.3+v*.25,.72,a*.6+b*.4);
      vec3 c=rcAir(vec3(.95,.93,.74),vP);
      gl_FragColor=vec4(c,body*(.18+.72*strand)*(1.-smoothstep(.35,.95,v)));${GL_END}}`, { transparent: true, depthWrite: false, side: T.DoubleSide }), 1);

  // Sun shafts fan from the gap in the trees. They are wide and faint so they read as wet air.
  const rays = instancedGrid(4, 8, (u, v) => [u * 2 - 1, v, 0], 7), fan = [];
  for (const [angle, width] of [[-2.75, 0.5], [-2.3, 0.75], [-1.85, 0.4], [-1.35, 0.8], [-0.85, 0.5], [-0.3, 0.7], [2.9, 0.6]]) fan.push(angle, width, random() * 10);
  rays.setAttribute('aRay', new T.InstancedBufferAttribute(new Float32Array(fan), 3));
  add(rays, make({}, `attribute vec3 aRay;varying vec3 vR;
    void main(){float a=aRay.x+.05*sin(uTime*.06+aRay.z);vec2 d=vec2(cos(a),sin(a)),s=vec2(-d.y,d.x);float v=position.y;
      vec3 p=vec3(vec2(-1.7,1.3)+d*v*8.5+s*position.x*aRay.y*(.12+v*1.3),-8.+v*6.);
      vR=vec3(position.xy,aRay.z);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  `varying vec3 vR;void main(){float w=1.-vR.x*vR.x,n=rcNoise(vec3(vR.x*2.2+vR.z,vR.y*1.4,uTime*.05+vR.z));
      float a=w*w*smoothstep(.05,.25,vR.y)*(1.-smoothstep(.3,1.,vR.y))*(.35+.9*n);
      gl_FragColor=vec4(vec3(1.,.77,.36)*a*.2,1.);${GL_END}}`, { transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }), 2);

  // Pollen and gnats drifting in the light; the hand's draught carries them.
  const motes = instancedGrid(1, 1, (u, v) => [u * 2 - 1, v * 2 - 1, 0], 130), seeds = new Float32Array(130 * 4);
  for (let n = 0; n < 130; n++) seeds.set([spread(5.2), spread(3.2), -4.2 + random() * 5.4, random()], n * 4);
  motes.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  add(motes, make({}, `attribute vec4 aSeed;uniform vec3 uAim;uniform vec3 uPush;varying vec2 vU;varying float vA;
    void main(){float k=aSeed.w*6.28;vec3 p=aSeed.xyz;p.x+=sin(uTime*.13+k*3.)*.5+sin(uTime*.7+k*9.)*.05;p.y+=cos(uTime*.11+k*5.)*.4+sin(uTime*.9+k*7.)*.04;
      vec2 q=p.xy-uAim.xy;p.xy+=uPush.xy*exp(-dot(q,q)*1.2)*.5;
      vU=position.xy;vA=.35+.65*sin(uTime*.5+k*4.)*sin(uTime*.5+k*4.);
      gl_Position=projectionMatrix*(viewMatrix*vec4(p,1.)+vec4(position.xy*(.007+.011*aSeed.w),0.,0.));}`,
  `varying vec2 vU;varying float vA;void main(){float r=dot(vU,vU);gl_FragColor=vec4(vec3(1.,.82,.45)*(1.-smoothstep(.15,1.,r))*vA*.6,1.);${GL_END}}`,
  { transparent: true, depthWrite: false, blending: T.AdditiveBlending }), 6);

  // Small leaves gather where a plant would find light: on lianas, ledges and the roof above.
  const foliageMaterial = make({}, VERTEX_FOLIAGE, FRAGMENT_FOLIAGE, { side: T.DoubleSide });
  const COUNT = 640, small = smallLeafGeometry(COUNT), look = new Float32Array(COUNT * 3), foliage = new T.InstancedMesh(small, foliageMaterial, COUNT);
  const clumps = [
    [-3.8, 2.7, -1.2, 1.1, 0.4, 46, 0.42, 0.62], [-1.3, 2.75, -1.5, 1.1, 0.32, 44, 0.4, 0.6], [1.2, 2.7, -1.3, 1.2, 0.35, 46, 0.42, 0.6], [3.6, 2.5, -1.4, 1.1, 0.5, 44, 0.45, 0.55],
    [0.2, 4.8, -1.8, 4.6, 1.2, 60, 0.6, 0.5], [2.95, 0.4, -2.2, 0.35, 1.1, 34, 0.34, 0.85], [-4.4, 0.2, -2.6, 0.5, 1.2, 34, 0.38, 0.8], [3.9, -1.3, -1.7, 0.8, 0.5, 36, 0.36, 0.7],
    [-3.4, -1.55, -0.8, 0.5, 0.3, 26, 0.26, 0.8], [5.5, 1.1, -6.6, 1.5, 1.0, 42, 0.62, 1], [3.7, 2.4, -9.9, 1.1, 0.5, 34, 0.7, 1], [-2.2, 2.2, -5.8, 1.6, 0.9, 40, 0.5, 1],
    [0.9, -1.2, -6.6, 0.8, 0.5, 28, 0.5, 1], [-6.6, 2.6, -6.5, 1.3, 1.0, 34, 0.6, 1], [7.4, -1.4, -8, 1.6, 0.8, 34, 0.7, 1], [0.2, -4.3, -1.5, 4.5, 1.0, 58, 0.55, 0.45],
  ];
  let k = 0;
  for (const [x, y, z, wx, wy, count, size, dark] of clumps) for (let n = 0; n < count && k < COUNT; n++, k++) {
    const a = random() * 6.283, q = Math.sqrt(random());
    dummy.position.set(x + Math.cos(a) * q * wx, y + Math.sin(a) * q * wy, z + spread(0.35));
    dummy.rotation.set(0.5 + spread(0.7), spread(0.9), Math.PI + Math.cos(a) * 1.25 + spread(0.6)); dummy.scale.setScalar(size * (0.55 + random() * 0.7)); dummy.updateMatrix();
    foliage.setMatrixAt(k, dummy.matrix); look.set([random() * 20, random() * 0.98, dark * (0.75 + random() * 0.4)], k * 3);
  }
  foliage.count = k; small.setAttribute('aLook', new T.InstancedBufferAttribute(look, 3)); foliage.frustumCulled = false; scene.add(foliage);
  return { barkMaterial, foliageMaterial, add };
}

// The leaf is lit by how much sun gets through it. Green pigment absorbs red and blue, veins hold
// less pigment, and the thick midrib holds light back. — Claude Opus 5.6
// Truly level pools would be edge-on from this eye height, so water here clings a little to the
// tilted blade like a thick lens and shows its face to the visitor. — Claude Opus 5.6
const GL_POOL = 'float rcReach(int i){return .13+.33*sqrt(max(uLC[i].w,0.));}\nfloat rcLow(float ro,float cup){return clamp(tan(ro)*.15/cup,-.8,.8);}\n';

const VERTEX_LEAF = `${GL_LEAF}${GL_POOL}
attribute float aLeaf;
varying vec3 vP;varying vec3 vN;varying vec3 vT;varying vec4 vL;varying vec4 vM;varying vec3 vE;
void main(){
  int i=int(aLeaf+.5);float s=position.x,w=position.y,m=clamp(s,.012,.985),g=cos(uLA[i].w)<0.?-1.:1.;
  vec3 ds=rcLeaf(i,m+.008,w,0.)-rcLeaf(i,m-.008,w,0.),dw=rcLeaf(i,m,w+.04,0.)-rcLeaf(i,m,w-.04,0.);
  vP=rcLeaf(i,s,w,0.);vN=normalize(cross(dw,ds))*g;vT=normalize(ds);
  vL=vec4(s,w,rcHalf(i,s),uLE[i].z);vM=vec4(uLD[i].x,uLD[i].y,uLC[i].x+uLC[i].y*s,uLC[i].z);
  vE=vec3(float(i)*3.7,1.-.82*smoothstep(1.,2.,uLA[i].z),rcReach(i));
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_LEAF = `
varying vec3 vP;varying vec3 vN;varying vec3 vT;varying vec4 vL;varying vec4 vM;varying vec3 vE;
void main(){
  vec3 V=normalize(cameraPosition-vP),N=normalize(vN);
  float s=vL.x,aw=abs(vL.y),u=aw*vL.z;
  float ph=s*9.5-aw*1.75*(1.-.3*s),fw=fwidth(ph)+1e-4,f=fract(ph),d=.5-abs(f-.5);
  float lateral=1.-smoothstep(0.,.045*(1.25-aw)+fw,d);
  float q=aw*13.+rcNoise(vec3(s*38.,aw*9.,vE.x))*1.7,fq=fwidth(q),e=.5-abs(fract(q)-.5);
  float net=(1.-smoothstep(0.,.14+fq,e))*rcSat(1.4-fq*2.4)*.55;
  float mid=1.-smoothstep(.006*(1.3-s),.024*(1.2-s)+.003,u);
  N=normalize(N-normalize(vT)*sin(f*6.2832)*.3*(1.-mid)*smoothstep(0.,.25,aw)*(1.-.5*aw));
  float age=rcNoise(vec3(s*5.,vL.y*3.,vE.x));
  float green=(.7+.55*age)*(1.-.64*max(lateral,net*.6))*(1.-.7*mid);
  float thick=.2+.8*mid+.2*lateral+.3*(1.-aw)*(1.-s);
  vec3 through=exp(-green*vec3(1.35,.3,3.1)*(.72+.55*vL.w)-thick*.55);
  vec3 F=dot(N,V)<0.?-N:N,D=-V;
  float sunny=rcSat(.42-dot(F,rcSun)),dapple=rcDapple(vP),nv=rcSat(dot(F,V));
  vec3 c=through*(rcSky(D)*.27+vec3(1.15,.94,.48)*sunny*(.26+.9*dapple));
  c+=vec3(.026,.078,.02)*(.7+.6*F.y);
  vec3 R=reflect(-V,F),env=R.z<0.?rcSky(R)*.8:mix(vec3(.05,.1,.05),vec3(.6,.76,.68),smoothstep(-.1,.9,R.y));
  c+=env*(.035+.55*pow(1.-nv,5.))+vec3(.75,.9,.78)*pow(rcSat(dot(F,normalize(vec3(-.35,.8,.5)))),24.)*.15;
  // Under standing water the blade darkens and carries a moving net of light.
  float across=vL.y-clamp(tan(vM.z)*.15/vM.w,-.8,.8),reach=(s-vM.x)/vE.z;
  float wet=smoothstep(0.,.014,vM.y*(1.-reach*reach)-vM.w*vL.z*across*across)*step(.001,vM.y);
  float net2=abs(rcNoise(vec3(vP.xz*15.,uTime*.5))-.5)+abs(rcNoise(vec3(vP.xz*23.+4.,uTime*.4))-.5);
  c=mix(c,c*.7+through*vec3(1.,.9,.5)*(1.-smoothstep(.0,.2,net2))*.7,wet);
  c=mix(c,c*1.35+vec3(.03,.035,0.),smoothstep(.95,.985,aw)*.55);
  c=c*vE.y+(1.-vE.y)*vec3(.3,.25,.09)*pow(1.-nv,3.)*.35;
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

// Standing water: a level lens lying in the lowest fold of the bent leaf.
const VERTEX_POOL = `${GL_LEAF}${GL_POOL}
attribute float aLeaf;varying vec3 vP;varying vec4 vW;
void main(){
  int i=int(aLeaf+.5);float reach=rcReach(i),s=clamp(uLD[i].x+(position.x*2.-1.)*reach,.02,.985),v=position.y*2.-1.;
  float e=(s-uLD[i].x)/reach,depth=uLD[i].y*max(0.,1.-e*e),cup=uLC[i].z,low=rcLow(uLC[i].x+uLC[i].y*s,cup);
  float half1=min(sqrt(depth/(cup*rcHalf(i,s)+.002)),.97-abs(low));
  vP=rcLeaf(i,s,low+v*half1,depth*(1.-v*v)+.005);
  vW=vec4(v,e,rcSat((uLE[i].y-.02)*9.),step(.002,uLD[i].y));
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_POOL = `
varying vec3 vP;varying vec4 vW;
void main(){
  if(vW.w<.5)discard;
  vec3 V=normalize(cameraPosition-vP);vec2 k=vP.xz;
  vec2 wave=vec2(rcNoise(vec3(k*vec2(11.,8.),uTime*1.1)),rcNoise(vec3(k*vec2(9.,12.)+5.,uTime*1.2+3.)))-.5;
  wave+=(vec2(rcNoise(vec3(k*31.,uTime*2.6)),rcNoise(vec3(k*31.+9.,uTime*2.4)))-.5)*vW.z;
  vec3 N=normalize(vec3(wave.x*(.14+.9*vW.z)+vW.y*.12,1.,wave.y*(.14+.9*vW.z)+.1+vW.x*abs(vW.x)*.6));
  float nv=rcSat(dot(N,V)),fr=.05+.95*pow(1.-nv,4.);
  vec3 R=reflect(-V,N),c=mix(vec3(.10,.23,.05),rcSky(R)*.98+.03,fr);
  float edge=abs(vW.x),line=smoothstep(.74,.9,edge)*(1.-smoothstep(.92,1.,edge));
  c=mix(c,c*.45,line*.7)+vec3(1.,.9,.62)*smoothstep(.93,1.,edge)*.45;
  c+=vec3(1.,.93,.7)*pow(rcSat(dot(R,rcSun)),180.)*.9;
  gl_FragColor=vec4(rcAir(c,vP),mix(.5,.95,fr));
  ${GL_END}
}`;

const FRAGMENT_DROP = `
varying vec3 vP;varying vec3 vN;
void main(){vec3 V=normalize(cameraPosition-vP);gl_FragColor=vec4(rcAir(rcDrop(normalize(vN),V),vP),1.);${GL_END}}`;

// Dew sits on named places on a leaf and vanishes as the leaf is shaken.
const VERTEX_BEAD = `${GL_LEAF}
attribute vec4 aBead;attribute float aLeaf;varying vec3 vP;varying vec3 vN;
void main(){
  int i=int(aLeaf+.5);float live=smoothstep(aBead.w-.06,aBead.w+.06,uLE[i].w),size=aBead.z*live;
  vP=rcLeaf(i,aBead.x,aBead.y,size*.45)+position*vec3(1.,.72,1.)*size;vN=normalize(position*vec3(1.,1.3,1.));
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const VERTEX_DROP = `
attribute vec4 aDrop;attribute vec3 aMove;varying vec3 vP;varying vec3 vN;
void main(){
  float speed=length(aMove);vec3 dir=aMove/max(speed,.001);
  vP=aDrop.xyz+(position+dir*dot(position,dir)*min(speed*.24,1.7))*aDrop.w;vN=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_STREAM = `
varying vec3 vP;varying vec4 vF;
void main(){
  float v=vF.x,along=vF.y,broken=vF.w;
  float a=rcNoise(vec3(v*2.6+3.,along*2.1,1.)),b=rcNoise(vec3(v*6.,along*5.3,7.));
  vec3 V=normalize(cameraPosition-vP),N=normalize(vec3(v*1.25+(a-.5)*1.3,(b-.5)*.9,sqrt(max(0.,1.-v*v))+.2));
  vec3 c=rcDrop(N,V)*.92+vec3(.95,.9,.66)*smoothstep(.62,.82,b)*.35;
  float body=smoothstep(0.,.18,1.-abs(v))*smoothstep(broken-.16,broken+.12,a*.65+b*.35+.1);
  gl_FragColor=vec4(rcAir(c,vP),body*(.6+.36*abs(v))*vF.z);
  ${GL_END}
}`;

const VERTEX_FLOWER = `
attribute vec4 aPetal;attribute vec4 aBloom;varying vec3 vP;varying vec3 vN;varying vec4 vB;varying vec3 vK;
void main(){
  float o=aBloom.w,r=aPetal.y,side=aPetal.z,ring=aPetal.w,wide=1.-step(1.5,ring);
  float len=ring<.5?1.:ring<1.5?.66:.52,lean=mix(.08,ring<.5?1.2:ring<1.5?.6:.3,o),g=lean+mix(-.2,ring<.5?.6:.25,o)*r;
  float half1=mix(.022,.31*len*sin(3.1416*pow(r,.62))+.012,wide)*mix(.4,1.,o);
  vec3 e=vec3(cos(aPetal.x),0.,sin(aPetal.x)),t=vec3(-e.z,0.,e.x);
  vec3 q=e*(sin(g)*r*len+.03*o)+vec3(0.,cos(g)*r*len+side*side*.09*r*o,0.)+t*side*half1;
  vec3 n=normalize(vec3(0.,1.,0.)*sin(g)-e*cos(g)-t*side*.4);
  q*=mix(.45,1.,o);q.x+=sin(uTime*1.1+instanceMatrix[3].x*7.)*.05*q.y;
  vP=(instanceMatrix*vec4(q,1.)).xyz;vN=normalize(mat3(instanceMatrix)*n);vB=aBloom;vK=vec3(r,side,ring);
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_FLOWER = `
varying vec3 vP;varying vec3 vN;varying vec4 vB;varying vec3 vK;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP);if(dot(N,V)<0.)N=-N;
  float r=vK.x,line=smoothstep(.55,.95,abs(sin(vK.y*8.+r*1.5)))*(1.-r);
  vec3 a=mix(vB.rgb,vB.rgb*vB.rgb*.75,line*.6);a=mix(mix(vec3(1.,.86,.42),vec3(1.),.25),a,smoothstep(.02,.34,r));
  a=mix(a,vec3(1.,.84,.38),step(1.5,vK.z));a=mix(vec3(.16,.34,.06),a,smoothstep(.0,.5,vB.w+r*.25));
  vec3 c=rcLit(a,N,vP,.55*rcSat(.5-dot(N,rcSun)))*.92;
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

const VERTEX_FROG = `
attribute vec3 aPose;attribute vec4 aTint;attribute vec2 aLeap;varying vec3 vP;varying vec3 vN;varying vec3 vO;varying vec4 vC;
void main(){
  vec3 q=mix(position,aPose,aLeap.x);float throat=1.-step(.5,abs(aTint.w-1.));q.y-=throat*aLeap.y*.035;
  vP=(instanceMatrix*vec4(q,1.)).xyz;vN=normalize(mat3(instanceMatrix)*normal);vO=position;vC=aTint;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_FROG = `
varying vec3 vP;varying vec3 vN;varying vec3 vO;varying vec4 vC;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP),a=vC.rgb*1.15;float eye=step(1.5,vC.a);
  float spot=rcNoise(vO*vec3(9.,9.,8.)+2.)*.65+rcNoise(vO*19.)*.35;
  a=mix(a,vec3(.008,.012,.045),(1.-smoothstep(.34,.41,spot))*(1.-step(.5,vC.a)));
  vec3 c=rcLit(a,N,vP,0.);float key=pow(rcSat(dot(N,normalize(vec3(-.3,.75,.6)))),mix(28.,90.,eye));
  c+=vec3(.9,.95,.9)*key*(.45+.5*eye)+rcSky(reflect(-V,N)*vec3(1.,1.,-1.))*pow(1.-rcSat(dot(N,V)),4.)*.35;
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

const VERTEX_BIRD = `
attribute vec3 aPose;attribute vec4 aTint;attribute vec2 aBird;varying vec3 vP;varying vec3 vN;varying vec4 vC;varying float vH;
void main(){
  vec3 q=position,n=normal;float d=aPose.x,wing=step(.001,abs(d)),flap=sin(uTime*46.+aBird.x)*.95;
  q.y+=sin(flap)*abs(d);q.z+=cos(flap)*d;q.x+=cos(uTime*46.+aBird.x)*abs(d)*.14;
  n=mix(n,vec3(0.,cos(flap),-sign(d)*sin(flap)),wing);
  vP=(instanceMatrix*vec4(q,1.)).xyz;vN=normalize(mat3(instanceMatrix)*n);vC=aTint;vH=aBird.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_BIRD = `
varying vec3 vP;varying vec3 vN;varying vec4 vC;varying float vH;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP);if(dot(N,V)<0.)N=-N;float nv=rcSat(dot(N,V)),shine=1.-step(.5,vC.a),wing=step(2.5,vC.a);
  vec3 a=mix(vC.rgb,vC.rgb*vec3(.5,.7,2.6),vH*shine*(1.-step(.3,vC.r)));
  vec3 c=rcLit(a,N,vP,wing*.8);
  c+=shine*a*(pow(nv,3.)*1.5+.2)+shine*vec3(.2,.7,.75)*pow(1.-nv,3.)*.4;
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

const VERTEX_PLAIN = `
attribute vec2 aFruit;
varying vec2 vFruit;
varying vec3 vP;varying vec3 vN;varying vec3 vO;
void main(){
  vFruit=aFruit;
  vP=(instanceMatrix*vec4(position,1.)).xyz;vN=normalize(mat3(instanceMatrix)*normal);vO=position;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
}`;

const FRAGMENT_FRUIT = `
varying vec2 vFruit;
varying vec3 vP;varying vec3 vN;varying vec3 vO;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float bloom=rcNoise(vO*5.+vP.y*2.);
  vec3 a=mix(${glslColour('#5a1138')},${glslColour('#c23a52')},rcSat(vO.y*.5+bloom*.7));a=mix(a,${glslColour('#6f8f3a')},smoothstep(.8,.93,vO.y));
  a=mix(vec3(.12,.36,.03),a,smoothstep(.2,.85,vFruit.y));
  vec3 c=rcLit(a,N,vP,.18)+vec3(.9,.95,.9)*pow(rcSat(dot(N,normalize(vec3(-.3,.7,.65)))),40.)*.5;
  c+=vec3(1.,.24,.04)*vFruit.x*(.25+pow(1.-rcSat(abs(dot(V,N))),2.));
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

// The makers' seed: six bronze ribs over an amber heart that brightens about every four seconds.
const VERTEX_SEED = `
varying vec3 vP;varying vec3 vN;varying float vR;varying float vY;
void main(){
  float rib=smoothstep(.55,.9,cos(atan(position.z,position.x+1e-5)*6.));vec3 q=position;q.xz*=1.+.16*rib;vec4 w=modelMatrix*vec4(q,1.);
  vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vR=rib;vY=position.y;gl_Position=projectionMatrix*viewMatrix*w;
}`;

const FRAGMENT_SEED = `
varying vec3 vP;varying vec3 vN;varying float vR;varying float vY;
void main(){
  vec3 N=normalize(vN),V=normalize(cameraPosition-vP);float beat=pow(.5-.5*cos(uTime*1.5708),3.),nv=rcSat(dot(N,V));
  vec3 core=${glslColour('#ffb347')}*(.62+.6*beat)*(.55+.6*nv),rib=rcLit(${glslColour('#5b3a22')}*1.3,N,vP,0.)+vec3(.9,.7,.4)*pow(rcSat(dot(N,normalize(vec3(-.3,.7,.65)))),30.)*.6;
  gl_FragColor=vec4(rcAir(mix(core,rib,max(smoothstep(.3,.7,vR),smoothstep(.075,.09,abs(vY)))),vP),1.);
  ${GL_END}
}`;

const VERTEX_EYE = `
attribute vec4 aGaze;varying vec3 vP;varying vec3 vN;varying vec4 vG;
void main(){vP=(instanceMatrix*vec4(position,1.)).xyz;vN=normal;vG=aGaze;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`;

// A turret eye: a cone of bark-coloured scales with a small wet window that swivels to look.
const FRAGMENT_EYE = `
varying vec3 vP;varying vec3 vN;varying vec4 vG;
void main(){
  vec3 N=normalize(vN),G=normalize(vG.xyz);float g=dot(N,G),window=mix(.72,1.02,vG.w);
  float ring=.5+.5*sin(acos(clamp(g,-1.,1.))*34.);
  vec3 c=rcLit(mix(vec3(.13,.09,.035),vec3(.26,.27,.08),ring),N,vP,0.);
  float a=atan(dot(N,normalize(cross(G,vec3(.1,1.,.2)))),dot(N,normalize(cross(cross(G,vec3(.1,1.,.2)),G))));
  vec3 iris=mix(vec3(.24,.62,.33),vec3(.8,.86,.42),rcNoise(vec3(a*7.,g*22.,1.)))*1.1;
  iris=mix(iris,vec3(.004),smoothstep(.925,.94,g));iris*=.55+.45*smoothstep(window,window+.05,g);
  iris+=vec3(1.)*smoothstep(.965,.985,dot(N,normalize(G+vec3(-.22,.3,.12))));
  c=mix(c,iris,smoothstep(window-.012,window+.012,g));
  gl_FragColor=vec4(rcAir(c,vP),1.);
  ${GL_END}
}`;

// ---------------------------------------------------------------------------------------------
// The sleeper: a bark-skinned walker that passes for part of the bough until it has been soaked
// three times. Its body is one bent tube, updated in place, so its garden can ride on it.
// — Claude Opus 5.6

const SPINE = [
  // length to the next joint, radius, height when standing
  [0.12, 0.03, 0.3], [0.1, 0.085, 0.34], [0.12, 0.108, 0.33], [0.13, 0.08, 0.25], [0.21, 0.135, 0.17], [0.21, 0.185, 0.18], [0.2, 0.195, 0.18],
  [0.18, 0.155, 0.16], [0.19, 0.1, 0.13], [0.19, 0.068, 0.08], [0.17, 0.046, 0.05], [0.15, 0.028, 0.07], [0, 0.01, 0.12],
];
const CHEST = 4, HIPS = 7, RINGS = 60, ROUND = 14, LEG_RINGS = 11, LEG_ROUND = 8;
const HOMES = [-0.9, -2.2, 1.2]; // each keeps its back under at least one staircase of leaves

function createSleeper({ add, make }) {
  const joints = SPINE.length, px = new Float32Array(joints), py = new Float32Array(joints), pz = new Float32Array(joints), angle = new Float32Array(joints).fill(Math.PI);
  const ringP = [], ringUp = [], ringSide = [], ringR = new Float32Array(RINGS + 1);
  for (let n = 0; n <= RINGS; n++) { ringP.push(new T.Vector3()); ringUp.push(new T.Vector3()); ringSide.push(new T.Vector3()); }
  const bodyCount = (RINGS + 1) * (ROUND + 1), legCount = LEG_RINGS * (LEG_ROUND + 1), total = bodyCount + legCount * 4;
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), surf = new Float32Array(total * 3), tint = new Float32Array(total * 4), bump = new Float32Array(bodyCount), index = [];
  const skin = new T.Color('#806441');
  const stitch = (start, columns, rows) => { for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) { const a = start + r * (columns + 1) + c, b = a + columns + 1; index.push(a, b, a + 1, b, b + 1, a + 1); } };
  const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const sample = (list, u) => { const x = clamp(u, 0, 1) * (joints - 1), n = Math.min(joints - 2, Math.floor(x)), t = x - n; return catmull(list[Math.max(0, n - 1)], list[n], list[n + 1], list[Math.min(joints - 1, n + 2)], t); };
  const radii = SPINE.map(s => s[1]);
  let along = 0;
  for (let r = 0; r <= RINGS; r++) {
    const u = r / RINGS, base = Math.max(0.006, sample(radii, u)); along += 2 / RINGS;
    for (let c = 0; c <= ROUND; c++) {
      const v = r * (ROUND + 1) + c, a = c / ROUND * Math.PI * 2, top = Math.max(0, Math.sin(a));
      // A knotted ridge along the back; the belly stays smooth.
      bump[v] = 1 + 0.05 * Math.sin(a * 5 + r * 0.6) + Math.pow(top, 6) * (0.13 + 0.1 * Math.sin(r * 1.15)) * smooth(0.12, 0.3, u);
      surf.set([Math.cos(a) * base * 1.1 + 40, along, Math.sin(a) * base * 1.1 + 20], v * 3);
      tint.set([skin.r, skin.g, skin.b, 0.95 * smooth(0.14, 0.34, u)], v * 4);
    }
  }
  stitch(0, ROUND, RINGS);
  for (let leg = 0; leg < 4; leg++) {
    const start = bodyCount + leg * legCount;
    for (let r = 0; r < LEG_RINGS; r++) for (let c = 0; c <= LEG_ROUND; c++) {
      const v = start + r * (LEG_ROUND + 1) + c, a = c / LEG_ROUND * Math.PI * 2;
      surf.set([Math.cos(a) * 0.06 + 50 + leg * 3, r * 0.045, Math.sin(a) * 0.06], v * 3); tint.set([skin.r * 0.95, skin.g * 0.95, skin.b * 0.9, 0.35], v * 4);
    }
    stitch(start, LEG_ROUND, LEG_RINGS - 1);
  }
  const geometry = new T.BufferGeometry();
  const positionAttribute = new T.BufferAttribute(position, 3).setUsage(T.DynamicDrawUsage), normalAttribute = new T.BufferAttribute(normal, 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', positionAttribute); geometry.setAttribute('normal', normalAttribute);
  geometry.setAttribute('aSurf', new T.BufferAttribute(surf, 3)); geometry.setAttribute('aTint', new T.BufferAttribute(tint, 4));
  geometry.setAttribute('aSway', new T.BufferAttribute(new Float32Array(total), 1)); geometry.setIndex(index);
  const wet = { value: 0.5 };
  add(geometry, make({ uWet: wet }, VERTEX_BARK, FRAGMENT_BARK, { side: T.DoubleSide }));

  const eyeGeometry = new T.SphereGeometry(1, 18, 14), gazes = new T.InstancedBufferAttribute(new Float32Array(8), 4).setUsage(T.DynamicDrawUsage);
  eyeGeometry.setAttribute('aGaze', gazes);
  const eyes = new T.InstancedMesh(eyeGeometry, make({}, VERTEX_EYE, FRAGMENT_EYE), 2);
  eyes.frustumCulled = false;
  const gaze = [new T.Vector3(-0.3, 0, 1), new T.Vector3(-0.8, 0.2, -1)], lids = [1, 1];

  const me = { x: HOMES[0], home: 0, goal: HOMES[0], heading: Math.PI, phase: 'sleep', clock: 0, stand: 0, soak: 0, count: 0, cool: 0, stir: 0, peek: 0, dry: 0, gait: 0, speed: 0, look: 0 };
  const ground = x => boughY(x) + boughR(x);
  const feet = [[CHEST, 1], [CHEST, -1], [HIPS, 1], [HIPS, -1]].map(([joint, side]) => ({ joint, side, ring: Math.round(joint / (joints - 1) * RINGS), p: new T.Vector3(), from: new T.Vector3(), to: new T.Vector3(), swing: 1, placed: false }));
  const tangent = new T.Vector3(), hip = new T.Vector3(), knee = new T.Vector3(), wish = new T.Vector3(), a1 = new T.Vector3(), a2 = new T.Vector3(), n = new T.Vector3(), look = new T.Vector3();
  const matrix = new T.Matrix4(), scale = new T.Vector3(), level = new T.Quaternion();

  function bendSpine(time, dt) {
    const s = me.stand, sway = s * Math.min(1, me.speed * 6);
    angle[CHEST] = me.heading;
    for (let k = CHEST + 1; k < joints; k++) angle[k] += (angle[k - 1] - angle[k]) * Math.min(1, dt * 3.4);
    for (let k = CHEST - 1; k >= 0; k--) angle[k] = me.heading + me.look * s * (CHEST - k) / CHEST;
    const shiver = me.stir * Math.sin(time * 26) * 0.007, breath = Math.sin(time * 1.1) * 0.006;
    const height = k => SPINE[k][1] * mix(0.5, 0.75, s) + SPINE[k][2] * s + (k > 2 && k < 9 ? breath : 0);
    px[CHEST] = me.x; pz[CHEST] = BOUGH_Z; py[CHEST] = ground(me.x) + height(CHEST) + shiver + sway * 0.012 * Math.sin(me.gait * 2);
    for (let k = CHEST - 1; k >= 0; k--) {
      const a = angle[k], step = SPINE[k][0];
      px[k] = px[k + 1] + Math.cos(a) * step; pz[k] = pz[k + 1] + Math.sin(a) * step;
      py[k] = ground(px[k]) + height(k) + shiver * 1.5 + s * 0.05 * Math.sin(time * 0.6) * (CHEST - k) / CHEST;
    }
    for (let k = CHEST + 1; k < joints; k++) {
      const a = angle[k] + sway * 0.2 * Math.sin(me.gait - k * 0.9), step = SPINE[k - 1][0];
      px[k] = px[k - 1] - Math.cos(a) * step; pz[k] = pz[k - 1] - Math.sin(a) * step;
      // Asleep, the tail winds forward round the bough; awake, it lifts and curls.
      const tail = Math.max(0, k - 8) / 4;
      py[k] = ground(px[k]) + height(k) + shiver - (1 - s) * tail * tail * 0.2 + s * tail * tail * (0.12 + 0.05 * Math.sin(time * 0.9));
      if (k > 8) pz[k] += (1 - s) * 0.07 * tail;
    }
  }

  function skinBody() {
    for (let r = 0; r <= RINGS; r++) { const u = r / RINGS; ringP[r].set(sample(px, u), sample(py, u), sample(pz, u)); ringR[r] = Math.max(0.006, sample(radii, u)); }
    // Carry the frame outwards from the chest, so it never spins when the body bends steeply.
    const middle = feet[0].ring;
    const carry = (r, from) => {
      tangent.subVectors(ringP[Math.min(RINGS, r + 1)], ringP[Math.max(0, r - 1)]).normalize();
      if (from < 0) ringUp[r].set(0, 1, 0); else ringUp[r].copy(ringUp[from]);
      ringUp[r].addScaledVector(tangent, -ringUp[r].dot(tangent)).normalize(); ringSide[r].crossVectors(tangent, ringUp[r]).normalize();
    };
    carry(middle, -1);
    for (let r = middle + 1; r <= RINGS; r++) carry(r, r - 1);
    for (let r = middle - 1; r >= 0; r--) carry(r, r + 1);
    for (let r = 0; r <= RINGS; r++) {
      const p = ringP[r], up = ringUp[r], side = ringSide[r];
      for (let c = 0; c <= ROUND; c++) {
        const v = r * (ROUND + 1) + c, a = c / ROUND * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), q = ringR[r] * bump[v], o = v * 3;
        const nx = side.x * cs + up.x * sn, ny = side.y * cs + up.y * sn, nz = side.z * cs + up.z * sn;
        position[o] = p.x + nx * q; position[o + 1] = p.y + ny * q; position[o + 2] = p.z + nz * q;
        normal[o] = nx; normal[o + 1] = ny; normal[o + 2] = nz;
      }
    }
  }

  function placeLegs(dt) {
    const hx = Math.cos(me.heading), hz = Math.sin(me.heading);
    feet.forEach((f, leg) => {
      const p = ringP[f.ring], side = ringSide[f.ring], up = ringUp[f.ring], r = ringR[f.ring];
      hip.copy(p).addScaledVector(side, f.side * r * 0.72).addScaledVector(up, -r * 0.15);
      // Feet grip the shoulders of the bough, never the air beside it.
      const dz = clamp(side.z * f.side * 0.17, -0.17, 0.17), reach = (f.joint === CHEST ? 0.07 : -0.02) + (me.speed > 0.02 ? 0.07 : 0);
      wish.x = hip.x + hx * reach + side.x * f.side * 0.05;
      wish.z = BOUGH_Z + dz; wish.y = boughY(wish.x) + Math.sqrt(Math.max(0.004, boughR(wish.x) ** 2 - dz * dz)) + 0.02;
      if (!f.placed) { f.p.copy(wish); f.placed = true; }
      const partner = feet[3 - leg], neighbour = feet[leg ^ 2];
      if (f.swing >= 1 && f.p.distanceTo(wish) > (me.stand > 0.5 ? 0.13 : 0.2) && neighbour.swing >= 1 && (partner.swing >= 1 || partner.swing < 0.4)) { f.swing = 0; f.from.copy(f.p); }
      if (f.swing < 1) {
        f.swing = Math.min(1, f.swing + dt * 2.3); f.to.copy(wish);
        f.p.lerpVectors(f.from, f.to, smooth(0, 1, f.swing)); f.p.y += Math.sin(f.swing * Math.PI) * 0.09;
      }
      knee.copy(hip).lerp(f.p, 0.45).addScaledVector(side, f.side * mix(0.05, 0.13, me.stand)); knee.y += 0.07 * me.stand + 0.02;
      const start = bodyCount + leg * legCount;
      a2.copy(side);
      for (let i = 0; i < LEG_RINGS; i++) {
        const t = i / (LEG_RINGS - 1), k = 1 - t, w0 = k * k - t * k, w1 = 4 * t * k, w2 = t * t - t * k;
        const cx = hip.x * w0 + knee.x * w1 + f.p.x * w2, cy = hip.y * w0 + knee.y * w1 + f.p.y * w2, cz = hip.z * w0 + knee.z * w1 + f.p.z * w2;
        tangent.set(0, 0, 0).addScaledVector(hip, 4 * t - 3).addScaledVector(knee, 4 - 8 * t).addScaledVector(f.p, 4 * t - 1).normalize();
        a2.addScaledVector(tangent, -a2.dot(tangent)).normalize(); a1.crossVectors(tangent, a2);
        const thick = mix(0.07, 0.034, smooth(0, 0.75, t)) + 0.026 * smooth(0.8, 0.95, t) - 0.03 * smooth(0.97, 1, t);
        for (let c = 0; c <= LEG_ROUND; c++) {
          const a = c / LEG_ROUND * Math.PI * 2, o = (start + i * (LEG_ROUND + 1) + c) * 3;
          n.set(0, 0, 0).addScaledVector(a1, Math.cos(a)).addScaledVector(a2, Math.sin(a));
          position[o] = cx + n.x * thick; position[o + 1] = cy + n.y * thick; position[o + 2] = cz + n.z * thick;
          normal[o] = n.x; normal[o + 1] = n.y; normal[o + 2] = n.z;
        }
      }
    });
  }

  function turnEyes(time, dt, aim) {
    const ring = 9, p = ringP[ring];
    for (let e = 0; e < 2; e++) {
      const sign = e ? -1 : 1, viewer = ringSide[ring].z * sign > 0;
      const wake = me.phase === 'sleep' || me.phase === 'settle' ? (viewer && me.peek > 0 ? 1 : 0) : 1;
      const blink = wake && Math.sin(time * 0.9 + e * 1.3) > 0.985 ? 1 : 0;
      lids[e] += ((wake && !blink ? 0 : 1) - lids[e]) * Math.min(1, dt * (blink ? 16 : 4));
      look.copy(p).addScaledVector(ringSide[ring], sign * ringR[ring] * 0.75).addScaledVector(ringUp[ring], ringR[ring] * 0.5);
      scale.setScalar(0.052 * mix(0.9, 1.08, 1 - lids[e])); matrix.compose(look, level, scale); eyes.setMatrixAt(e, matrix);
      // The eye on our side follows the hand. The other one minds its own business.
      if (viewer) a1.copy(aim).sub(look).add(a2.set(0, 0, 0.9)).normalize();
      else a1.copy(ringSide[ring]).multiplyScalar(sign).add(a2.set(Math.sin(time * 0.7), Math.sin(time * 0.43) * 0.6, 0)).normalize();
      gaze[e].lerp(a1, Math.min(1, dt * 5)).normalize();
      gazes.setXYZW(e, gaze[e].x, gaze[e].y, gaze[e].z, lids[e]);
    }
    eyes.instanceMatrix.needsUpdate = true; gazes.needsUpdate = true;
  }

  // Returns the height of its back at x, or null when it is not there.
  function backAt(x) {
    let best = 0.07, y = null;
    for (let r = 4; r <= RINGS - 4; r += 2) { const d = Math.abs(ringP[r].x - x); if (d < best) { best = d; y = ringP[r].y + ringR[r] * 0.95; } }
    return y;
  }

  // Three separate soakings wake it. Water nobody aimed keeps it green, but does not count.
  function soak(mass, hand) {
    me.stir = Math.max(me.stir, 0.25);
    if (me.phase !== 'sleep' || hand < 0.15) return false;
    me.soak += mass; me.dry = 0;
    if (me.soak < 0.4 || me.cool > 0) return false;
    me.soak = 0; me.count++; me.cool = 1.7; me.stir = 1; me.peek = 2.6;
    if (me.count >= 3) { me.phase = 'rise'; me.clock = 0; }
    return true;
  }

  function update(time, dt, aim) {
    me.clock += dt; me.cool -= dt; me.peek -= dt; me.stir *= Math.exp(-dt * 1.6); me.dry += dt;
    if (me.dry > 50 && me.count > 0 && me.phase === 'sleep') { me.count--; me.dry = 0; }
    wet.value += ((me.soak + me.count * 0.35 + me.stir > 0.2 ? 1.2 : 0.5) - wet.value) * dt;
    let stand = me.phase === 'sleep' ? (me.count === 2 && me.peek > 0 ? 0.3 : 0) : me.phase === 'settle' ? 0 : 1, speed = 0, gaitRate = 0;
    if (me.phase === 'rise' && me.clock > 3.4) { me.phase = 'look'; me.clock = 0; me.home = (me.home + 1) % HOMES.length; me.goal = HOMES[me.home]; }
    if (me.phase === 'look') { me.look += (Math.sin(me.clock * 1.35) * 1.15 - me.look) * Math.min(1, dt * 3); if (me.clock > 4.6) { me.phase = 'walk'; me.clock = 0; } }
    else me.look += ((me.phase === 'walk' ? 0.25 * Math.sin(time * 0.5) : 0) - me.look) * Math.min(1, dt * 2);
    if (me.phase === 'walk') {
      // It turns by swinging round towards us, which lets the whole garden be seen.
      const want = me.goal < me.x ? Math.PI : 0, turn = want - me.heading;
      me.heading += clamp(turn, -0.75 * dt, 0.75 * dt); gaitRate = 2;
      if (Math.abs(turn) < 0.5) speed = 0.2 * smooth(0, 0.35, Math.abs(me.goal - me.x) + 0.04);
      if (Math.abs(me.goal - me.x) < 0.02) { me.phase = 'settle'; me.clock = 0; }
    }
    if (me.phase === 'settle' && me.clock > 3.5) { me.phase = 'sleep'; me.count = 0; me.soak = 0; me.dry = 0; }
    me.speed += (speed - me.speed) * Math.min(1, dt * 2.5);
    if (me.phase === 'walk') me.x += clamp(me.goal - me.x, -me.speed * dt, me.speed * dt);
    me.stand += clamp((stand - me.stand) * dt * 1.6, -0.5 * dt, 0.42 * dt);
    me.gait += dt * (gaitRate + me.speed * 14);
    bendSpine(time, dt); skinBody(); placeLegs(dt); turnEyes(time, dt, aim);
    positionAttribute.needsUpdate = true; normalAttribute.needsUpdate = true;
  }

  function poke() { me.stir = 1; me.peek = Math.max(me.peek, 1.8); }
  function distanceTo(aim) {
    let best = 9;
    for (let r = 4; r < RINGS; r += 3) best = Math.min(best, Math.hypot(ringP[r].x - aim.x, ringP[r].y - aim.y) - ringR[r]);
    return best;
  }
  update(0, 0.001, new T.Vector3());
  return { me, eyes, update, soak, poke, backAt, distanceTo, ground, ringP, ringUp, ringSide, ringR };
}

// ---------------------------------------------------------------------------------------------

export function create({ scene, random, glow, zonePlay = true }) {
  const uniforms = { uTime: { value: 0 }, uAim: { value: new T.Vector3(-1, 0.4, 0) }, uPush: { value: new T.Vector3() } };
  const make = (own, vertexShader, fragmentShader, options = {}) => new T.ShaderMaterial({
    uniforms: { ...uniforms, ...own }, vertexShader: GL_NOISE + vertexShader, fragmentShader: GL_NOISE + GL_LIGHT + fragmentShader, ...options,
  });
  const range = (a, b) => a + (b - a) * random();
  scene.background = new T.Color('#93a866');

  const leaves = plantLeaves(random), main = leaves.slice(0, MAIN);
  const { foliageMaterial, add } = buildScenery(scene, random, make, leaves);
  const sleeper = createSleeper({ add, make });
  scene.add(sleeper.eyes);

  // Scratch vectors, reused so nothing is created while the room runs.
  const v0 = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), v4 = new T.Vector3(), beam = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
  const q0 = new T.Quaternion(), q1 = new T.Quaternion(), m0 = new T.Matrix4();

  // --- Leaves, their pools and their dew -------------------------------------------------------
  const leafData = {};
  for (const name of ['uLA', 'uLB', 'uLC', 'uLD', 'uLE']) leafData[name] = { value: leaves.map(() => new T.Vector4()) };
  const numbered = (geometry, list) => geometry.setAttribute('aLeaf', new T.InstancedBufferAttribute(new Float32Array(list), 1));
  const blade = instancedGrid(18, 40, (u, v) => { const t = u * 2 - 1; return [0.5 - 0.5 * Math.cos(Math.PI * v), Math.sign(t) * Math.abs(t) ** 1.6, 0]; }, LEAVES);
  numbered(blade, leaves.map(l => l.i));
  add(blade, make(leafData, VERTEX_LEAF, FRAGMENT_LEAF, { side: T.DoubleSide }));
  const pool = instancedGrid(8, 24, (u, v) => [v, u, 0], MAIN);
  numbered(pool, main.map(l => l.i));
  add(pool, make(leafData, VERTEX_POOL, FRAGMENT_POOL, { transparent: true, depthWrite: false, side: T.DoubleSide }), 3);

  const BEADS = MAIN * 20, bead = instancedCopy(new T.SphereGeometry(1, 8, 6), BEADS), beadData = new Float32Array(BEADS * 4), beadLeaf = new Float32Array(BEADS);
  for (let n = 0; n < BEADS; n++) { beadLeaf[n] = n % MAIN; beadData.set([range(0.1, 0.93), range(-0.88, 0.88), 0.008 + 0.018 * random() ** 2.5, range(0.08, 0.93)], n * 4); }
  bead.setAttribute('aBead', new T.InstancedBufferAttribute(beadData, 4)); numbered(bead, beadLeaf);
  add(bead, make(leafData, VERTEX_BEAD, FRAGMENT_DROP));

  function writeLeaves() {
    for (const l of leaves) {
      poseLeaf(l);
      leafData.uLA.value[l.i].set(l.x, l.y, l.z, l.yaw);
      leafData.uLB.value[l.i].set(l.length, l.width, l.pitch, l.curl);
      leafData.uLC.value[l.i].set(l.roll, l.twist, l.cup, l.m);
      leafData.uLD.value[l.i].set(l.pool, l.m > 0.015 ? 0.085 * l.m ** 0.55 * smooth(0.015, 0.09, l.m) : 0, l.a, l.b);
      leafData.uLE.value[l.i].set(l.lobe, 0.02 + 0.11 * l.ripple, l.hue, l.dew);
    }
  }

  // --- Loose drops -----------------------------------------------------------------------------
  const dropData = new Float32Array(DROPS * 4), dropMove = new Float32Array(DROPS * 3), dropSize = new Float32Array(DROPS), dropMass = new Float32Array(DROPS), dropHand = new Float32Array(DROPS), dropAge = new Float32Array(DROPS);
  const dropGeometry = instancedCopy(new T.SphereGeometry(1, 8, 6), DROPS);
  const dropAttribute = new T.InstancedBufferAttribute(dropData, 4).setUsage(T.DynamicDrawUsage), moveAttribute = new T.InstancedBufferAttribute(dropMove, 3).setUsage(T.DynamicDrawUsage);
  dropGeometry.setAttribute('aDrop', dropAttribute); dropGeometry.setAttribute('aMove', moveAttribute);
  add(dropGeometry, make({}, VERTEX_DROP, FRAGMENT_DROP));
  let nextDrop = 0;
  function spawnDrop(x, y, z, vx, vy, vz, size, mass, hand) {
    const n = nextDrop; nextDrop = (nextDrop + 1) % DROPS;
    dropData[n * 4] = x; dropData[n * 4 + 1] = y; dropData[n * 4 + 2] = z;
    dropMove[n * 3] = vx; dropMove[n * 3 + 1] = vy; dropMove[n * 3 + 2] = vz;
    dropSize[n] = size; dropMass[n] = mass; dropHand[n] = hand; dropAge[n] = 0;
  }
  function shakeDew(l, amount) {
    if (l.dew < 0.04) return;
    const lost = Math.min(l.dew, amount); l.dew -= lost; l.shed = (l.shed || 0) + lost * 15;
    while (l.shed >= 1) {
      l.shed--;
      leafPoint(l, range(0.15, 0.95), range(-0.95, 0.95), 0.02, v4);
      spawnDrop(v4.x, v4.y - 0.03, v4.z, range(-0.35, 0.35), range(-0.3, 0.5), range(-0.1, 0.25), range(0.011, 0.02), 0.007, l.hand);
    }
  }

  // --- Pouring streams: real parcels of water, joined into a ribbon ----------------------------
  const streams = main.map(() => ({ x: new Float32Array(PARCELS), y: new Float32Array(PARCELS), z: new Float32Array(PARCELS), vx: new Float32Array(PARCELS), vy: new Float32Array(PARCELS), vz: new Float32Array(PARCELS), mass: new Float32Array(PARCELS), hand: new Float32Array(PARCELS), width: new Float32Array(PARCELS), top: new Float32Array(PARCELS), mark: new Float32Array(PARCELS), state: new Uint8Array(PARCELS), head: 0, serial: 0, clock: 0, pending: 0, fresh: true }));
  const ROWS = PARCELS + 1, streamPosition = new Float32Array(MAIN * ROWS * 6), streamFlow = new Float32Array(MAIN * ROWS * 8), streamIndex = [];
  for (let s = 0; s < MAIN; s++) for (let r = 0; r < PARCELS; r++) { const a = (s * ROWS + r) * 2; streamIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const streamGeometry = new T.BufferGeometry();
  const streamP = new T.BufferAttribute(streamPosition, 3).setUsage(T.DynamicDrawUsage), streamF = new T.BufferAttribute(streamFlow, 4).setUsage(T.DynamicDrawUsage);
  streamGeometry.setAttribute('position', streamP); streamGeometry.setAttribute('aFlow', streamF); streamGeometry.setIndex(streamIndex);
  add(streamGeometry, make({}, 'attribute vec4 aFlow;varying vec3 vP;varying vec4 vF;void main(){vP=position;vF=aFlow;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', FRAGMENT_STREAM, { transparent: true, depthWrite: false, side: T.DoubleSide }), 4);

  function emitParcel(l, st, width) {
    leafPoint(l, 0.99, 0, 0.008, v0); tipVelocity(l, v1);
    const n = st.head = (st.head + 1) % PARCELS;
    st.x[n] = v0.x; st.y[n] = v0.y; st.z[n] = v0.z; st.vx[n] = v1.x; st.vy[n] = v1.y + clamp(-l.qv * 0.12, -0.7, 0.5); st.vz[n] = v1.z;
    st.mass[n] = st.pending; st.pending = 0; st.hand[n] = l.hand; st.width[n] = width; st.top[n] = v0.y; st.mark[n] = st.serial++ * 0.16; st.state[n] = 1;
  }

  function writeStream(l, st) {
    let row = l.i * ROWS, x = 0, y = -20, z = 0;
    const end = row + ROWS;
    const put = (px, py, pz, vx, vy, width, mark, fallen) => {
      const length = Math.hypot(vx, vy) || 1, sx = -vy / length * width, sy = vx / length * width, p = row * 6, f = row * 8;
      streamPosition[p] = px - sx; streamPosition[p + 1] = py - sy; streamPosition[p + 2] = pz; streamPosition[p + 3] = px + sx; streamPosition[p + 4] = py + sy; streamPosition[p + 5] = pz;
      const broken = 0.12 + Math.min(0.42, fallen * 0.17);
      streamFlow[f] = -1; streamFlow[f + 1] = mark; streamFlow[f + 2] = 1; streamFlow[f + 3] = broken; streamFlow[f + 4] = 1; streamFlow[f + 5] = mark; streamFlow[f + 6] = 1; streamFlow[f + 7] = broken;
      x = px; y = py; z = pz; row++;
    };
    if (l.open && !st.fresh) { leafPoint(l, 0.985, 0, 0.008, v0); tipVelocity(l, v1); put(v0.x, v0.y, v0.z, v1.x, v1.y, 0.012 + 0.03 * l.flow, st.serial * 0.16, 0); }
    for (let k = 0; k < PARCELS && row < end; k++) {
      const n = (st.head - k + PARCELS) % PARCELS;
      if (!st.state[n]) break;
      const fallen = Math.max(0, st.top[n] - st.y[n]);
      put(st.x[n], st.y[n], st.z[n], st.vx[n], st.vy[n], st.width[n] / Math.sqrt(1 + fallen * 1.1), st.mark[n], fallen);
      if (st.state[n] === 2) break; // landed: the ribbon ends on the surface it struck
    }
    while (row < end) put(x, y, z, 0, 1, 0, 0, 0);
  }

  // --- Flowers and ferns -----------------------------------------------------------------------
  const flowers = new T.InstancedMesh(flowerGeometry(), make({}, VERTEX_FLOWER, FRAGMENT_FLOWER, { side: T.DoubleSide }), BUDS);
  const bloom = new T.InstancedBufferAttribute(new Float32Array(BUDS * 4), 4).setUsage(T.DynamicDrawUsage);
  flowers.geometry.setAttribute('aBloom', bloom); flowers.frustumCulled = false; scene.add(flowers);
  const petals = ['#ee1f3f', '#8a38f5', '#fff5ea', '#f2355a', '#a452ff'].map(hex => new T.Color(hex)), buds = [];
  const addBud = o => { const tint = petals[Math.floor(random() * petals.length)]; buds.push({ p: new T.Vector3(), n: new T.Vector3(0, 1, 0), tint, wet: 0, open: 0, rate: 0, size: range(0.085, 0.13), leaf: -1, ride: null, place: 'bough', spin: random() * 6, ...o }); };
  for (const l of main) for (let k = 0; k < 3; k++) {
    const h = Math.cos(l.yaw);
    addBud({ place: 'leaf', leaf: l.i, p: new T.Vector3(l.x - h * range(0.06, 0.24), l.y - 0.02 - k * 0.1 + range(-0.02, 0.03), l.z * 0.5 - 0.2 + range(0, 0.1)), n: new T.Vector3(-h * range(0, 0.7), range(0.1, 0.7), 1).normalize() });
  }
  for (let k = 0; k < 22; k++) {
    const x = mix(-3.5, 2.7, (k + random() * 0.8) / 22), a = range(0.25, 1.25);
    addBud({ p: new T.Vector3(x, boughY(x) + Math.sin(a) * boughR(x), BOUGH_Z + Math.cos(a) * boughR(x)), n: new T.Vector3(range(-0.3, 0.3), Math.sin(a) + 0.2, Math.cos(a) + 0.2).normalize() });
  }
  for (let k = 0; k < 10; k++) addBud({ place: 'back', ride: { ring: 21 + k * 2 + Math.floor(random() * 2), a: range(0.7, 2.4) }, size: range(0.075, 0.115) });
  for (let k = 0; k < 3; k++) addBud({ place: 'seed', tint: petals[2], size: 0.12, p: new T.Vector3(1.5 + k * 0.1, boughY(1.5) + 0.1, 0) });
  const place = (mesh, n, p, normal, spin, size) => { q0.setFromUnitVectors(UP, normal); q1.setFromAxisAngle(UP, spin); q0.multiply(q1); m0.compose(p, q0, v4.set(size, size, size)); mesh.setMatrixAt(n, m0); };
  // A few are open on arrival so birds have somewhere to be.
  for (const n of [2, 13, 31, 38]) { buds[n].wet = 1; buds[n].open = 1; }

  const fernMesh = new T.InstancedMesh(fernGeometry(), foliageMaterial, FERNS), fernLook = new Float32Array(FERNS * 3), ferns = [];
  const addFern = (p, n, size, dark, ride = null, live = false) => { fernLook.set([random() * 20, 1 + random() * 0.95, dark], ferns.length * 3); ferns.push({ p, n, size, ride, live, grow: 0, shown: -1, spin: random() * 6.28 }); };
  for (let k = 0; k < 14; k++) addFern(new T.Vector3(), new T.Vector3(0, 1, 0), range(0.15, 0.27), 1, { ring: 19 + Math.floor(random() * 26), a: range(0.5, 2.7) });
  for (let k = 0; k < 66; k++) { const x = range(-5.4, 5.2), a = range(0.2, 2.6); addFern(new T.Vector3(x, boughY(x) + Math.sin(a) * boughR(x) * 0.95, BOUGH_Z + Math.cos(a) * boughR(x) * 0.95), new T.Vector3(range(-0.4, 0.4), Math.sin(a) + 0.15, Math.cos(a)).normalize(), range(0.14, 0.3), 1, null, true); }
  for (let k = 0; k < 26; k++) { const l = main[k % MAIN]; addFern(new T.Vector3(l.x - Math.cos(l.yaw) * range(0.12, 0.26), l.y - range(0.05, 0.5), -0.5), new T.Vector3(range(-0.7, 0.7), range(0.2, 1), 0.8).normalize(), range(0.16, 0.34), 0.9); }
  while (ferns.length < FERNS) { const t = random(), near = random() < 0.5; addFern(near ? new T.Vector3(mix(4.2, 1.4, t), mix(0.4, -1.9, t) + 0.35, mix(-10.4, -8.7, t)) : new T.Vector3(mix(6.2, 3.8, t), mix(-0.9, -3.1, t) + 0.3, mix(-8.4, -7.1, t)), new T.Vector3(range(-0.5, 0.5), 1, 0.5).normalize(), range(0.4, 0.85), 1); }
  fernMesh.geometry.setAttribute('aLook', new T.InstancedBufferAttribute(fernLook, 3)); fernMesh.frustumCulled = false; scene.add(fernMesh);

  function ridePoint(ride, outP, outN) {
    const r = sleeper.ringP[ride.ring];
    outN.set(0, 0, 0).addScaledVector(sleeper.ringSide[ride.ring], Math.cos(ride.a)).addScaledVector(sleeper.ringUp[ride.ring], Math.sin(ride.a)).normalize();
    outP.copy(r).addScaledVector(outN, sleeper.ringR[ride.ring] * 0.98);
  }

  function updateGarden(dt) {
    let moved = false;
    buds.forEach((b, n) => {
      const goal = smooth(0.03, 0.13, b.wet);
      b.rate += ((goal - b.open) * 26 - b.rate * 6) * dt; b.open = clamp(b.open + b.rate * dt, 0, 1.12);
      if (b.ride) ridePoint(b.ride, b.p, b.n);
      place(flowers, n, b.p, b.n, b.spin, b.size); bloom.setXYZW(n, b.tint.r, b.tint.g, b.tint.b, b.open);
    });
    flowers.instanceMatrix.needsUpdate = true; bloom.needsUpdate = true;
    ferns.forEach((f, n) => {
      const size = f.size * (f.live ? 0.7 + 0.95 * f.grow : 1);
      if (f.ride) ridePoint(f.ride, f.p, f.n); else if (Math.abs(size - f.shown) < 0.0015) return;
      f.shown = size; place(fernMesh, n, f.p, f.n, f.spin, size); moved = true;
    });
    if (moved) fernMesh.instanceMatrix.needsUpdate = true;
  }

  // Water opens the next closed flower near where it landed, and that flower stays open.
  function feedLeafFlowers(i, mass) { for (const b of buds) if (b.leaf === i && b.wet < 0.14) { b.wet += mass * 0.55; return; } }
  function feedGround(x, mass) {
    let best = null, distance = 0.45;
    for (const b of buds) if (b.place === 'bough' && b.wet < 0.14 && Math.abs(b.p.x - x) < distance) { distance = Math.abs(b.p.x - x); best = b; }
    if (best) best.wet += mass * 0.6;
    for (const f of ferns) if (f.live && f.grow < 1 && Math.abs(f.p.x - x) < 0.32) f.grow = Math.min(1, f.grow + mass * 0.5);
  }
  function feedBack(amount) { for (const b of buds) if (b.place === 'back' && b.wet < 0.14) { b.wet += amount; return; } }

  // --- Fruit and the seed ----------------------------------------------------------------------
  const fruits = [[2.12, 1.12, 0.07], [1.98, 0.98, 0.075], [2.17, 0.82, 0.085], [1.95, 0.72, 0.08], [2.1, 0.56, 0.09], [1.93, 0.47, 0.075], [2.15, 0.36, 0.08], [2.02, 0.17, 0]].map(([x, y, size]) => ({ x, y, z: 0.14, size, swing: 0, rate: 0, soak: 0 }));
  const fruitMesh = new T.InstancedMesh(new T.SphereGeometry(1, 12, 9), make({}, VERTEX_PLAIN, FRAGMENT_FRUIT), 7);
  fruitMesh.frustumCulled = false; scene.add(fruitMesh);
  const fruitLook = new T.InstancedBufferAttribute(new Float32Array(fruitMesh.count * 2), 2).setUsage(T.DynamicDrawUsage);
  fruitMesh.geometry.setAttribute('aFruit', fruitLook);
  for (const f of fruits) {
    f.p = new T.Vector3(f.x, f.y, f.z);
    f.v = new T.Vector3();
    f.phase = 'ripe'; f.scale = 1; f.leaf = null; f.light = 0;
  }
  const outline = [[0, 0.09], [0.008, 0.078], [0.02, 0.055], [0.037, 0.025], [0.049, -0.008], [0.053, -0.036], [0.045, -0.064], [0.026, -0.083], [0, -0.09]].map(([r, y]) => new T.Vector2(r, y));
  const seedMesh = add(new T.LatheGeometry(outline, 36), make({}, VERTEX_SEED, FRAGMENT_SEED, { side: T.DoubleSide }));
  const seed = { state: 'hang', p: new T.Vector3(2.02, 0.17, 0.14), v: new T.Vector3(), leaf: null, s: 0.5, tilt: 0 };
  const halo = glow('#ffb347', 0.42, 0.2); scene.add(halo);

  function strikeFruit(x, y0, y1, vx, mass) {
    fruits.forEach((f, n) => {
      if (Math.abs(x - f.x) > 0.13 || y0 < f.y - 0.09 || y1 > f.y + 0.09) return;
      if (f.phase !== 'ripe') {
        if (f.phase === 'grow') f.scale = Math.min(1, f.scale + mass * 1.7);
        return;
      }
      f.rate += clamp(vx, -2, 2) * 0.5 + (x < f.x ? 0.3 : -0.3); f.soak += mass;
      if (n === 7 && seed.state === 'hang' && f.soak > 0.4) { seed.state = 'fall'; seed.v.set(-0.42, 0.25, -0.12); }
    });
  }

  // The seven red berries can be plucked, caught again, or rolled down a
  // staircase of leaves. The gold seed on the same vine keeps its own rule.
  // Match the position on the glass rather than the depth of the branch. — GPT-6.3 Astra
  let nearBerry = null;
  function pickBerry(aim, eye) {
    let best = null, gap = 0.15;
    for (const f of fruits) {
      if (!f.size || f.phase === 'grow' || f.phase === 'sink') continue;
      const k = eye.z / (eye.z - f.p.z);
      const d = Math.hypot(eye.x + (f.p.x - eye.x) * k - aim.x, eye.y + (f.p.y - eye.y) * k - aim.y);
      if (d < gap) { best = f; gap = d; }
    }
    return best;
  }

  // The berry loads the same spring as a frog. Tipping a leaf changes
  // the path of the berry and the rain it displaced.
  // Landing on the branch sows nearby flowers. Water the empty stem to
  // ripen the next berry faster. — GPT-6.3 Astra
  function moveBerry(f, dt) {
    if (f.phase === 'drop') {
      const y0 = f.p.y - f.size;
      f.v.y -= GRAVITY * dt;
      f.p.addScaledVector(f.v, dt);
      f.swing -= f.v.x * dt * 4;
      if (f.v.y >= 0) return;
      for (const l of main) {
        if (l === f.leaf || !crossesLeaf(l, f.p.x, y0, f.p.y - f.size, f.p.z)) continue;
        f.phase = 'roll'; f.leaf = l; f.s = landing.s; f.w = landing.w;
        f.v.x = clamp(f.v.x * l.d, -0.2, 0.9);
        l.qv += Math.min(5, 1.5 + Math.abs(f.v.y)) * f.s;
        l.rv += f.w * 0.8; l.hand = 1; l.ripple = 1; shakeDew(l, 0.45);
        break;
      }
      if (f.phase === 'drop') {
        const back = sleeper.backAt(f.p.x), floor = back ?? sleeper.ground(f.p.x);
        if (f.p.y - f.size > floor) return;
        f.p.y = floor + f.size; f.phase = 'sink';
        if (back !== null) { sleeper.poke(); feedBack(0.2); }
        else for (let i = -1; i <= 1; i++) feedGround(f.p.x + i * 0.24, 0.3);
      }
    }
    if (f.phase === 'roll') {
      const l = f.leaf;
      l.frogPull += 0.46 * f.s;
      f.v.x += (GRAVITY * Math.sin(l.pitch + l.curl * f.s) + l.flow - 1.7 * f.v.x) * dt;
      f.s = clamp(f.s + f.v.x * dt / l.length, 0.04, 1);
      f.w *= Math.exp(-dt * 7);
      f.swing -= l.d * f.v.x * dt / f.size;
      leafPoint(l, f.s, f.w, f.size, f.p);
      if (f.s >= 1) { tipVelocity(l, f.v).multiplyScalar(0.82); f.phase = 'drop'; }
      else if (f.s <= 0.04 && f.v.x < 0) {
        // The narrow stem cannot catch a berry rolling backwards off a leaf.
        f.v.set(Math.cos(l.yaw) * f.v.x, -0.2, Math.sin(l.yaw) * f.v.x);
        f.phase = 'drop';
      }
    } else if (f.phase === 'sink') {
      f.scale = Math.max(0, f.scale - dt * 2);
      f.p.y -= dt * f.size;
      if (!f.scale) { f.phase = 'grow'; f.leaf = null; f.swing = f.rate = 0; }
    } else if (f.phase === 'grow') {
      f.p.set(f.x, f.y, f.z);
      f.scale = Math.min(1, f.scale + dt * 0.24);
      if (f.scale >= 1) f.phase = 'ripe';
    }
  }

  function updateFruit(time, dt) {
    fruits.forEach((f, n) => {
      if (f.phase === 'ripe') {
        f.rate += (-f.swing * 34 - f.rate * 1.7) * dt; f.swing = clamp(f.swing + f.rate * dt, -0.9, 0.9);
        f.p.set(f.x + f.swing * 0.09, f.y + f.swing * f.swing * 0.03, f.z);
      } else moveBerry(f, dt);
      if (n === 7) return;
      if (zonePlay) {
        const highlight = f === nearBerry || f.phase === 'held' ? 1 :
          f.phase === 'ripe' ? 0.25 * Math.max(0, Math.cos(time * 1.6 - n * 0.63)) ** 8 : 0.42;
        f.light += (highlight - f.light) * (1 - Math.exp(-13 * dt));
      }
      const r = f.size * f.scale * (1 + 0.28 * f.light);
      q0.setFromAxisAngle(v0.set(0, 0, 1), f.swing);
      m0.compose(f.p, q0, v4.set(r, r * 1.12, r)); fruitMesh.setMatrixAt(n, m0);
      fruitLook.setXY(n, f.light, f.scale);
    });
    fruitLook.needsUpdate = true;
    fruitMesh.instanceMatrix.needsUpdate = true;
    const hang = fruits[7];
    if (seed.state === 'hang') { seed.p.set(hang.x + hang.swing * 0.12, hang.y + hang.swing * hang.swing * 0.04, hang.z); seed.tilt = hang.swing + 0.05 * Math.sin(time * 0.8); }
    else if (seed.state === 'fall') {
      const y0 = seed.p.y; seed.v.y -= GRAVITY * dt; seed.p.addScaledVector(seed.v, dt); seed.tilt += dt * 5;
      for (const l of main) if (crossesLeaf(l, seed.p.x, y0, seed.p.y, seed.p.z)) { seed.state = 'leaf'; seed.leaf = l; seed.s = landing.s; l.qv += 2.4; l.ripple = 1; shakeDew(l, 0.4); break; }
      if (seed.state === 'fall' && seed.p.y < sleeper.ground(seed.p.x) + 0.07) { seed.state = 'rest'; plantSeed(); }
    } else if (seed.state === 'leaf') {
      const l = seed.leaf; seed.s = Math.min(0.9, seed.s + (l.pool - seed.s) * dt * 1.5); l.frogPull += 0.05 * seed.s;
      leafPoint(l, seed.s, 0.35, 0.05, seed.p); seed.tilt += (1.3 - seed.tilt % 6.283) * Math.min(1, dt * 4);
      if (l.open && l.q > 0.5) { tipVelocity(l, seed.v); seed.p.y -= 0.16; seed.state = 'fall'; }
    } else { seed.tilt += (0.35 - seed.tilt % 6.283) * Math.min(1, dt * 3); seed.p.y += (sleeper.ground(seed.p.x) + 0.075 - seed.p.y) * Math.min(1, dt * 6); }
    seedMesh.position.copy(seed.p); seedMesh.rotation.set(0.15, time * 0.12, seed.tilt); halo.position.copy(seed.p);
  }
  // Where the seed comes to rest, white flowers and tall ferns take the ground for good.
  function plantSeed() {
    seed.p.x = clamp(seed.p.x, -3.2, 2.6); seed.p.z = 0.0; let k = 0;
    for (const b of buds) if (b.place === 'seed') { const x = seed.p.x + [-0.17, 0.12, 0.24][k]; b.p.set(x, boughY(x) + boughR(x) * 0.8, BOUGH_Z + boughR(x) * 0.6); b.n.set([-0.4, 0.2, 0.5][k], 0.8, 0.6).normalize(); b.wet = 1; k++; }
    for (const f of ferns) if (f.live && Math.abs(f.p.x - seed.p.x) < 0.7) f.grow = 1;
    for (let n = 0; n < 6; n++) feedGround(seed.p.x + range(-0.5, 0.5), 0.3);
  }

  // --- Frogs: small weights that move about by themselves --------------------------------------
  const FROGS = 3, frogMesh = new T.InstancedMesh(frogGeometry(FROGS), make({}, VERTEX_FROG, FRAGMENT_FROG, { side: T.DoubleSide }), FROGS);
  const leaps = new T.InstancedBufferAttribute(new Float32Array(FROGS * 2), 2).setUsage(T.DynamicDrawUsage);
  frogMesh.geometry.setAttribute('aLeap', leaps); frogMesh.frustumCulled = false; scene.add(frogMesh);
  const frogs = [[4, 0.52, 2.4, 0.155], [8, 0.5, 7.5, 0.135], [7, 0.5, 11, 0.145]].map(([leaf, s, timer, size]) => ({ leaf, s, w: 0.2, timer, size, air: false, t: 0, span: 0.6, to: leaf, pose: 0, face: main[leaf].d, p: new T.Vector3(), from: new T.Vector3(), up: new T.Vector3(0, 1, 0), ahead: new T.Vector3(main[leaf].d, 0, 0.2), first: true }));

  function leafNormal(l, s, w, out) {
    leafPoint(l, s + 0.02, w, 0, v0).sub(leafPoint(l, s - 0.02, w, 0, v1));
    leafPoint(l, s, w + 0.1, 0, v2).sub(leafPoint(l, s, w - 0.1, 0, v1));
    return out.crossVectors(v2, v0).multiplyScalar(l.d).normalize();
  }

  function chooseLeaf(frog) {
    let best = null, score = -1;
    const here = main[frog.leaf], cx = here.x + here.d * here.length * 0.5;
    for (const l of main) {
      if (l.i === frog.leaf || l.open || frogs.some(f => f !== frog && (f.leaf === l.i || f.to === l.i))) continue;
      const distance = Math.hypot(l.x + l.d * l.length * 0.5 - cx, l.y - here.y);
      if (distance > 2.3) continue;
      const value = random() * 0.75 + l.m * 0.9 - distance * 0.12; // full leaves look inviting
      if (value > score) { score = value; best = l; }
    }
    return best;
  }

  function leap(frog, target) {
    const l = main[frog.leaf];
    frog.air = true; frog.t = 0; frog.from.copy(frog.p); frog.to = target.i;
    const distance = Math.hypot(target.x + target.d * target.length * 0.5 - frog.p.x, target.y - frog.p.y);
    frog.span = 0.46 + 0.13 * distance; frog.s = range(0.44, 0.62); frog.w = range(0, 0.35);
    l.qv += 2.2; l.ripple = Math.min(1, l.ripple + 0.5); shakeDew(l, 0.25);
  }

  function updateFrogs(time, dt, aim, pressed) {
    frogs.forEach((f, n) => {
      if (!f.air) {
        const l = main[f.leaf];
        leafPoint(l, f.s, f.w, 0.004, f.p); leafNormal(l, f.s, f.w, v3); f.up.lerp(v3, Math.min(1, dt * 14)).normalize();
        l.frogPull += 0.145 * f.s * (f.size / 0.145);
        f.pose += (0 - f.pose) * Math.min(1, dt * 11);
        f.timer -= dt;
        const startled = pressed && Math.hypot(f.p.x - aim.x, f.p.y - aim.y) < 0.24, slipping = l.q > 0.5;
        if (startled || (slipping && f.timer > 0.22)) f.timer = startled ? 0 : 0.22;
        if (f.timer <= 0) {
          const target = f.first && n === 0 && !main[5].open ? main[5] : chooseLeaf(f);
          f.first = false; f.timer = range(5, 11);
          if (target) leap(f, target); else f.timer = 0.8;
        }
      }
      if (f.air) {
        const l = main[f.to]; f.t += dt / f.span; const t = Math.min(1, f.t);
        leafPoint(l, f.s, f.w, 0.004, v3); v2.copy(f.p);
        f.p.lerpVectors(f.from, v3, t); f.p.y += GRAVITY * 1.25 * f.span * f.span * 0.5 * t * (1 - t) + 0.12 * Math.sin(t * Math.PI);
        v2.subVectors(f.p, v2);
        if (v2.lengthSq() > 1e-7) { v2.normalize(); f.ahead.lerp(v2, Math.min(1, dt * 16)).normalize(); }
        f.up.lerp(UP, Math.min(1, dt * 9)).normalize();
        const want = t < 0.72 ? 1 : 0; f.pose += (want - f.pose) * Math.min(1, dt * 18);
        if (t >= 1) {
          // The landing is only an impact and a weight. Everything after it is the leaf's doing.
          f.air = false; f.leaf = f.to; l.qv += 3.3 * f.s + 0.8; l.rv += f.w * 1.5; l.ripple = 1; shakeDew(l, 0.35);
          for (let k = 0; k < 5; k++) spawnDrop(f.p.x, f.p.y + 0.03, f.p.z, range(-0.7, 0.7), range(0.7, 1.6), range(-0.2, 0.4), range(0.009, 0.017), 0, 0);
        }
      }
      v0.copy(f.ahead); v0.z += 0.12; v0.addScaledVector(f.up, -v0.dot(f.up)).normalize(); v1.crossVectors(v0, f.up);
      m0.makeBasis(v0, f.up, v1).scale(v4.setScalar(f.size)).setPosition(f.p); frogMesh.setMatrixAt(n, m0);
      leaps.setXY(n, clamp(f.pose, 0, 1), 0.5 + 0.5 * Math.sin(time * 7 + n * 2) * smooth(-0.2, 0.4, Math.sin(time * 0.6 + n * 2)));
    });
    frogMesh.instanceMatrix.needsUpdate = true; leaps.needsUpdate = true;
  }

  // --- Birds that live on whatever has been watered into flower --------------------------------
  const BIRDS = 3, birdMesh = new T.InstancedMesh(birdGeometry(BIRDS), make({}, VERTEX_BIRD, FRAGMENT_BIRD, { side: T.DoubleSide }), BIRDS);
  birdMesh.geometry.setAttribute('aBird', new T.InstancedBufferAttribute(new Float32Array([0, 0, 2.1, 0.9, 4.2, 0.35]), 2)); birdMesh.frustumCulled = false; scene.add(birdMesh);
  const birds = [[-0.6, 1.1, 0.7], [-6, 2.6, -1.5], [6, 2.8, -1.5]].map((p, n) => ({ p: new T.Vector3(...p), v: new T.Vector3(), ahead: new T.Vector3(1, 0, 0), bud: null, timer: 0.4 + n, fed: 0, n }));

  function updateBirds(time, dt, aim, haste) {
    let open = 0; for (const b of buds) if (b.open > 0.6) open++;
    for (const bird of birds) {
      bird.timer -= dt;
      if (bird.timer <= 0 || (bird.bud && bird.bud.open < 0.5)) {
        if (bird.bud && bird.fed > 0.5) { const near = buds.find(b => b !== bird.bud && b.place !== 'seed' && b.wet < 0.13 && b.p.distanceTo(bird.bud.p) < 0.6); if (near) near.wet += 0.05; }
        bird.bud = null; bird.fed = 0; bird.timer = range(2.2, 4.6);
        if (open > bird.n * 5) for (let k = 0; k < 14 && !bird.bud; k++) { const b = buds[Math.floor(random() * buds.length)]; if (b.open > 0.6 && b.p.y > -2.1 && !birds.some(o => o.bud === b)) bird.bud = b; }
      }
      if (bird.bud) {
        // Hover just clear of the flower with the beak at its throat, backing off now and then.
        v1.copy(bird.bud.n); v1.y = v1.y * 0.35 + 0.15; v1.z = Math.max(0.35, v1.z); v1.x += bird.bud.n.x >= 0 ? 0.75 : -0.75; v1.normalize();
        v0.copy(bird.bud.p).addScaledVector(bird.bud.n, 0.075).addScaledVector(v1, 0.17 + 0.09 * smooth(0.55, 1, Math.sin(time * 1.9 + bird.n * 2)));
        v2.copy(v1).negate();
        if (bird.p.distanceTo(v0) < 0.12) bird.fed += dt;
      } else if (open > bird.n * 5) { v0.set(-0.5 + 2 * Math.sin(time * 0.31 + bird.n * 2), 0.9 + 0.5 * Math.sin(time * 0.47 + bird.n), 0.8); v2.copy(bird.v).setY(0); }
      else { v0.set(bird.n === 1 ? -6 : 6, 2.7, -1.5); v2.copy(bird.v).setY(0); }
      bird.v.addScaledVector(v3.subVectors(v0, bird.p), 21 * dt).multiplyScalar(Math.exp(-dt * 7.5));
      const away = Math.hypot(bird.p.x - aim.x, bird.p.y - aim.y);
      if (haste > 1.4 && away < 0.42) { bird.v.x += (bird.p.x - aim.x) / (away + 0.1) * 1.6; bird.v.y += 0.9; bird.timer = Math.min(bird.timer, 0.15); }
      bird.v.clampLength(0, 3.6); bird.p.addScaledVector(bird.v, dt); bird.p.y += Math.sin(time * 6 + bird.n) * 0.0006;
      if (v2.lengthSq() > 0.01) bird.ahead.lerp(v2.normalize(), Math.min(1, dt * 8)).normalize();
      // Upright in a hover, stretched level when it darts away.
      v0.copy(bird.ahead); v0.y += 0.12; v0.normalize(); v1.crossVectors(v0, UP).normalize(); v2.crossVectors(v1, v0).normalize();
      m0.makeBasis(v0, v2, v1).scale(v4.setScalar(0.165)).setPosition(bird.p); birdMesh.setMatrixAt(bird.n, m0);
    }
    birdMesh.instanceMatrix.needsUpdate = true;
  }

  // --- The water's law -------------------------------------------------------------------------
  function receive(l, s, w, x, z, vy, mass, hand, parcel) {
    l.m += mass; l.qv += Math.abs(vy) * mass * s * 5; l.rv += w * Math.abs(vy) * mass * 1.6;
    l.pool += (s - l.pool) * Math.min(0.2, mass * 2); l.ripple = Math.min(1, l.ripple + (parcel ? 0.16 : 0.05)); l.hand = Math.max(l.hand, hand * 0.97);
    feedLeafFlowers(l.i, mass);
    if (parcel && random() < 0.4) spawnDrop(x, landing.y + 0.03, z, range(-0.8, 0.8), range(0.6, 1.5), range(-0.2, 0.5), range(0.008, 0.017), 0.002, hand);
  }

  // Water reaching the bough lands on the sleeper if it is there, otherwise on the garden.
  function strikeGround(x, y, z, mass, hand, parcel) {
    if (y > -0.8 || Math.abs(x) > 5.5 || Math.abs(z - BOUGH_Z) > 1.1) return false;
    const back = sleeper.backAt(x), top = back === null ? sleeper.ground(x) : back;
    if (y > top || y < top - 0.45) return false;
    if (mass > 0) {
      if (back !== null) { if (sleeper.soak(mass, hand)) { feedBack(0.2); feedBack(0.2); feedBack(0.2); } else feedBack(mass * 0.12); }
      feedGround(x, back === null ? mass : mass * 0.35);
    }
    if (parcel && random() < 0.65) spawnDrop(x, top + 0.02, z + 0.1, range(-0.9, 0.9), range(0.5, 1.4), range(0, 0.6), range(0.009, 0.018), 0, 0);
    return true;
  }

  // A leaf is a spring loaded by its own water. As it sags the water runs towards the tip, which
  // makes it sag further, until the skin of water at the drip tip breaks. — Claude Opus 5.6
  function stepLeaf(l, time, h) {
    const wet = l.i < MAIN, settle = l.open ? 0.93 : clamp(0.3 + 1.2 * l.q, 0.2, 0.93);
    l.pool += (settle - l.pool) * Math.min(1, h * (l.open ? 5 : 3));
    const pull = WATER_PULL * l.m * l.pool * (l.open ? 1.36 : 1) + l.frogPull;
    let force = 40 * (pull - l.q) - 5.4 * l.qv + 0.55 * Math.sin(time * l.breeze * 1.1 + l.i * 1.7);
    let turn = 44 * ((l.held ? l.aimTwist : 0.05 * Math.sin(time * l.breeze * 0.8 + l.i)) - l.r) - 5.2 * l.rv;
    if (l.held) { force += 120 * (l.target - l.q) - 10 * l.qv; turn -= 5 * l.rv; }
    l.qv = clamp(l.qv + force / (1 + 0.6 * l.m) * h, -9, 9); l.q = clamp(l.q + l.qv * h, -0.55, 1.28);
    l.rv = clamp(l.rv + turn * h, -9, 9); l.r = clamp(l.r + l.rv * h, -1.1, 1.1);
    if (!wet) return;
    const st = streams[l.i];
    if (!l.open && l.q > TIP_POINT && l.m > 0.02) { l.open = true; st.fresh = true; st.clock = 0; }
    else if (l.open && (l.q < 0.11 || l.m < 0.01)) l.open = false;
    if (l.open) { const rate = (0.22 + 1.15 * l.m) * smooth(0.02, 0.3, l.q), out = Math.min(l.m, rate * h); l.m -= out; st.pending += out; l.flow = rate; }
    else l.flow = 0;
  }

  function updateWater(dt) {
    for (const l of main) {
      const st = streams[l.i]; poseLeaf(l);
      if (l.open) {
        st.clock += dt;
        while (st.clock > 0) { st.clock -= 0.036; emitParcel(l, st, st.fresh ? 0 : 0.012 + 0.03 * l.flow); st.fresh = false; }
      } else if (l.wasOpen) emitParcel(l, st, 0);
      l.wasOpen = l.open;
      for (let n = 0; n < PARCELS; n++) {
        if (st.state[n] !== 1) continue;
        const y0 = st.y[n]; st.vy[n] -= GRAVITY * dt; st.x[n] += st.vx[n] * dt; st.y[n] += st.vy[n] * dt; st.z[n] += st.vz[n] * dt;
        const x = st.x[n], y = st.y[n], z = st.z[n], mass = st.mass[n];
        strikeFruit(x, y0, y, st.vx[n], mass * 0.6);
        if (strikeGround(x, y, z, mass, st.hand[n], true) || y < -9) { st.state[n] = 2; continue; }
        for (const other of main) if (other !== l && crossesLeaf(other, x, y0, y, z)) { st.y[n] = landing.y; st.state[n] = 2; receive(other, landing.s, landing.w, x, z, st.vy[n], mass * 0.95, st.hand[n], true); break; }
      }
      writeStream(l, st);

      // The forest keeps dripping, so every leaf slowly fills again. An empty leaf catches more than
      // a brimming one, which leaves the staircase ready to play for longer. — Claude Opus 5.6
      l.seepTimer -= dt;
      if (l.seepTimer <= 0) {
        l.seepTimer = range(0.75, 1.35); leafPoint(l, range(0.3, 0.62), 0.25, 0, v0);
        spawnDrop(v0.x, v0.y + range(0.32, 0.55), v0.z, 0, 0, 0, range(0.014, 0.022), l.seep * 1.05 * Math.max(0.35, 1.6 - 1.7 * l.m), 0);
      }
    }
    streamP.needsUpdate = true; streamF.needsUpdate = true;
    for (let n = 0; n < DROPS; n++) {
      if (dropSize[n] <= 0) { dropData[n * 4 + 3] = 0; continue; }
      const p = n * 4, v = n * 3, y0 = dropData[p + 1]; dropAge[n] += dt;
      dropMove[v + 1] = Math.max(-7, dropMove[v + 1] - GRAVITY * dt);
      dropData[p] += dropMove[v] * dt; dropData[p + 1] += dropMove[v + 1] * dt; dropData[p + 2] += dropMove[v + 2] * dt;
      dropData[p + 3] = dropSize[n] * Math.min(1, dropAge[n] * 9);
      const x = dropData[p], y = dropData[p + 1], z = dropData[p + 2], mass = dropMass[n];
      if (dropMove[v + 1] < 0) {
        if (mass > 0) strikeFruit(x, y0, y, dropMove[v], mass);
        if (y < -9 || strikeGround(x, y, z, mass, dropHand[n], false)) { dropSize[n] = 0; continue; }
        for (const l of main) if (crossesLeaf(l, x, y0, y, z)) { receive(l, landing.s, landing.w, x, z, dropMove[v + 1], mass, dropHand[n], false); dropSize[n] = 0; break; }
      }
    }
    dropAttribute.needsUpdate = true; moveAttribute.needsUpdate = true;
  }

  // --- The hand --------------------------------------------------------------------------------
  const press = { kind: '', leaf: null, berry: null, s: 0.7, w: 0, x: 0, y: 0, age: 0, clock: 0 }, picked = { leaf: null, s: 0, w: 0, distance: 9 };
  const lastAim = new T.Vector3(), speed = new T.Vector3(); let seen = false;

  function pickLeaf(aim, camera) {
    picked.leaf = null; picked.distance = 9;
    const eye = camera.position;
    for (const l of main) for (let a = 0; a < 11; a++) for (let c = -1; c <= 1; c++) {
      const s = 0.06 + a * 0.09, w = c * 0.55; leafPoint(l, s, w, 0, v0);
      const k = eye.z / Math.max(1, eye.z - v0.z), x = eye.x + (v0.x - eye.x) * k, y = eye.y + (v0.y - eye.y) * k;
      const distance = Math.hypot(x - aim.x, y - aim.y) - v0.z * 0.02;
      if (distance < picked.distance) { picked.distance = distance; picked.leaf = l; picked.s = s; picked.w = w; }
    }
    return picked;
  }

  function stirBackLeaves(aim, camera, amount, sideways) {
    const eye = camera.position;
    for (let n = MAIN; n < LEAVES; n++) {
      const l = leaves[n]; leafPoint(l, 0.5, 0, 0, v0);
      const k = eye.z / Math.max(1, eye.z - v0.z), distance = Math.hypot(eye.x + (v0.x - eye.x) * k - aim.x, eye.y + (v0.y - eye.y) * k - aim.y);
      const near = 1 - smooth(0.2, 1, distance / (l.length * 0.55));
      l.qv += amount * near; l.rv += sideways * near;
    }
  }

  function condense(aim, count, mass, burst) {
    for (let k = 0; k < count; k++) {
      const a = random() * 6.283, r = Math.sqrt(random()) * (burst ? 0.2 : 0.27);
      spawnDrop(aim.x + Math.cos(a) * r, aim.y + Math.sin(a) * r * 0.8, range(-0.05, 0.4), Math.cos(a) * burst * range(0.3, 1), Math.sin(a) * burst + burst * 0.7, 0, range(0.016, 0.03), mass, 1);
    }
  }

  function beginPress(aim, camera) {
    const hit = pickLeaf(aim, camera); press.age = 0; press.clock = 0; press.x = aim.x; press.y = aim.y;
    if (nearBerry) {
      press.kind = 'berry'; press.berry = nearBerry;
      nearBerry.phase = 'held'; nearBerry.leaf = null;
    } else if (hit.leaf && hit.distance < 0.17) {
      const l = hit.leaf; press.kind = 'leaf'; press.leaf = l; press.s = Math.max(0.25, hit.s); press.w = hit.w;
      l.held = true; l.hand = 1; l.aimTwist = 0; l.target = 0.72; l.qv += 5; l.ripple = 1; shakeDew(l, 0.45);
    } else if (sleeper.distanceTo(aim) < 0.05) { press.kind = 'sleeper'; sleeper.poke(); condense(aim, 6, 0.004, 0.8); }
    else { press.kind = 'air'; condense(aim, 15, 0.014, 0.9); uniforms.uPush.value.y -= 0.45; }
    stirBackLeaves(aim, camera, 4, 0);
  }

  function endPress() {
    const l = press.leaf;
    if (press.kind === 'berry') {
      press.berry.phase = 'drop';
      // A tap's arrival speed belongs to the hand before picking anything up.
      if (press.age === 0) press.berry.v.setScalar(0);
      else press.berry.v.copy(speed).multiplyScalar(0.38).clampLength(0, 1.9);
      press.berry = null;
    }
    if (press.kind === 'leaf') {
      l.held = false; l.hand = 1;
      if (press.age < 0.24) {
        // A flick breaks the skin of water and throws some of it into the air to rain elsewhere.
        const thrown = Math.min(l.m * 0.24, 0.14); l.m -= thrown; l.qv = Math.max(l.qv, 5.4);
        for (let k = 0; k < 11; k++) { leafPoint(l, range(0.5, 0.95), range(-0.4, 0.5), 0.05, v0); spawnDrop(v0.x, v0.y, v0.z, l.d * range(0, 1.5), range(1.1, 2.7), range(-0.2, 0.3), range(0.014, 0.027), thrown / 11, 1); }
      } else {
        // Letting go shakes the leaves overhead, which send down a little fresh rain.
        shakeDew(l, 0.5);
        for (let k = 0; k < 7; k++) { leafPoint(l, range(0.25, 0.8), 0.2, 0, v0); spawnDrop(v0.x + range(-0.1, 0.1), v0.y + range(0.5, 0.95), v0.z, 0, range(-0.5, 0), 0, range(0.015, 0.026), 0.022, 1); }
      }
    }
    press.kind = ''; press.leaf = null;
  }

  function moveHand(frame, dt) {
    const { aim, camera } = frame, push = uniforms.uPush.value;
    if (!seen) { lastAim.copy(aim); seen = true; }
    speed.subVectors(aim, lastAim).divideScalar(Math.max(dt, 0.008)).clampLength(0, 9); lastAim.copy(aim);
    const haste = speed.length();
    push.multiplyScalar(Math.exp(-dt * 3.2)); push.x += speed.x * dt * 0.55; push.y += speed.y * dt * 0.55; push.clampLength(0, 0.6);
    uniforms.uAim.value.copy(aim);

    if (zonePlay) nearBerry = pickBerry(aim, camera.position);
    if (frame.pressed) { if (press.kind) endPress(); beginPress(aim, camera); }
    if (press.kind && frame.down) press.age += dt;
    if (press.kind === 'berry') {
      const f = press.berry;
      f.p.copy(aim);
      f.swing += (clamp(-speed.x * 0.12, -1, 1) - f.swing) * Math.min(1, dt * 9);
    } else if (press.kind === 'leaf') {
      const l = press.leaf; l.hand = 1; press.s = Math.max(0.25, press.s);
      l.target = 0.72 + 0.24 * Math.min(1, press.age * 1.5) + clamp((press.y - aim.y) * 0.5, -0.45, 0.28);
      l.aimTwist = clamp((aim.x - press.x) * 1.25, -1, 1);
      // A leaf held down becomes a spout: the shaken roof keeps feeding it for as long as it is held.
      if (press.age > 0.5) { press.clock += dt * 6; while (press.clock >= 1) { press.clock--; leafPoint(l, range(0.3, 0.75), 0.2, 0, v0); spawnDrop(v0.x, v0.y + range(0.4, 0.8), v0.z, 0, -0.4, 0, range(0.015, 0.024), 0.03, 1); } }
    } else if (press.kind === 'air' && frame.down) { press.clock += dt * 26; while (press.clock >= 1) { press.clock--; condense(aim, 1, 0.013, 0); } }
    else if (press.kind === 'sleeper' && frame.down && press.age > 1.2) { press.age = 0; sleeper.poke(); }
    if (press.kind && (frame.released || (!frame.down && !frame.pressed))) endPress();

    if (!press.kind && haste > 0.15) {
      const hit = pickLeaf(aim, camera);
      if (hit.leaf && hit.distance < 0.16) {
        // Brushing past bends the leaf the way the hand moved and shakes its beads loose.
        const l = hit.leaf, lever = 0.3 + hit.s;
        l.qv += clamp(-speed.y * 0.9 + Math.abs(speed.x) * 0.25, -3, 3) * lever * dt * 7; l.rv += clamp(speed.x, -4, 4) * dt * 2.4;
        l.ripple = Math.min(1, l.ripple + haste * dt * 0.7); l.hand = Math.max(l.hand, 0.5); shakeDew(l, haste * dt * 0.42);
      }
      stirBackLeaves(aim, camera, clamp(-speed.y, -3, 3) * dt * 5, clamp(speed.x, -4, 4) * dt * 2.2);
    }
    return haste;
  }

  writeLeaves();
  updateGarden(0.001);

  return {
    update(frame) {
      const { time, dt, aim } = frame; uniforms.uTime.value = time;
      const haste = moveHand(frame, dt), steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
      for (let n = 0; n < steps; n++) for (const l of leaves) stepLeaf(l, time, h);
      updateWater(dt);
      for (const l of leaves) { l.frogPull = 0; l.ripple *= Math.exp(-dt * 1.7); l.hand = Math.max(0, l.hand - dt / 7); l.dew = Math.min(1, l.dew + dt * 0.03); }
      updateFrogs(time, dt, aim, frame.pressed);
      sleeper.update(time, dt, aim);
      if (sleeper.me.phase === 'walk') feedGround(sleeper.me.x, dt * 0.09); // flowers open along its path
      updateGarden(dt); updateFruit(time, dt); updateBirds(time, dt, aim, haste); writeLeaves();
      if (press.kind === 'leaf') return leafPoint(press.leaf, press.s, press.w, 0.01, beam);
      if (press.kind === 'berry') return press.berry.p;
      return undefined;
    },
  };
}
