// The Broken Viaduct: a museum room where time runs backwards under the hand.
// Every fallen stone owns one fixed timeline, from its seat, through its fall and bounces, to its
// resting place. Holding plays that timeline backwards and letting go plays it forwards again, so a
// rebuilt arch and a collapsing one are the same event seen from two directions. — Claude Opus 5.6
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

// The bridge is turned slightly, so the near left end shows pier sides and vault undersides rather
// than a flat elevation. Bridge coordinates are u (along), y (up) and w (towards us). — Claude Opus 5.6
const YAW = 0.2;
const COS = Math.cos(YAW);
const SIN = Math.sin(YAW);
const SUN = new T.Vector3(-0.42, 0.72, 0.55).normalize();
const BAY = 1.2;
const FIRST_PIER = -2.1;
const ARCH_RADIUS = 0.42;
const RING_DEPTH = 0.12;
const SPRING = [-1.03, -0.03];
const FOOT = [-1.66, -0.38];
const COURSES = [5, 3];
const CORNICE = [-0.49, 0.51];
const CORNICE_HEIGHT = 0.11;
const DECK = 0.62;
const TROUGH_HEIGHT = 0.12;
const WALL = 0.235;
const CREST_Y = 0.86;
const CREST_U = -0.3;
const SPOUT_U = -2.75;
const RIVER_Y = -4.5;
// Slow gravity makes hand-sized blocks read as stones the size of a cart. — Claude Opus 5.6
const GRAVITY = 1.9;

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const toWorld = (u, y, w, out = new T.Vector3()) => out.set(u * COS + w * SIN, y, -u * SIN + w * COS);

function makeNoise(random) {
  const table = new Float32Array(4096);
  for (let i = 0; i < table.length; i++) table[i] = random() * 2 - 1;
  const at = (i, j) => table[(Math.imul(i, 1597) + Math.imul(j, 2663)) & 4095];
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    const fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return mix(mix(at(i, j), at(i + 1, j), sx), mix(at(i, j + 1), at(i + 1, j + 1), sx), sy);
  };
}

/* ---------------------------------------------------------------- the gorge */

const COLUMNS = 160;
const ROWS = 172;
const NEAR_EDGE = 3;
const FAR_EDGE = 57;
const SPREAD = 0.82;
const LOG_SPAN = Math.log(FAR_EDGE / NEAR_EDGE);

const riverX = (z) => {
  const up = Math.max(0, -z);
  return -0.3 + ramp(2, 20, up) * 3.2 * Math.sin((up - 4) * 0.145);
};
const cleftWidth = (z) => (z > 0
  ? 0.42 + 0.12 * z
  : Math.min(2.6, 0.42 + 0.32 * Math.max(0, -z - 0.9)));
const SLOPE = [[0, -1.62], [0.36, -1.6], [1.4, -1.22], [2.6, -0.72], [3.4, -0.1], [4.2, 0.62], [5.5, 1.2], [9, 1.7], [40, 2.1]];
function slopeHeight(e) {
  for (let i = 1; i < SLOPE.length; i++) {
    if (e < SLOPE[i][0]) {
      const [x0, y0] = SLOPE[i - 1], [x1, y1] = SLOPE[i];
      return y0 + (y1 - y0) * (e - x0) / (x1 - x0);
    }
  }
  return 2.1;
}
const gardenMask = (x, z) => ramp(0.4, 0.62, x * SIN + z * COS) * ramp(1.7, 2.15, -x) * (1 - ramp(3, 3.8, z));

// A canyon profile measured outwards from the river: water, cliff, benches, rim. The left bank swells
// towards us so the garden terraces have a stage of their own, clear of the Wand. — Claude Opus 5.6
function shapeGorge(x, z, noise) {
  const up = Math.max(0, -z);
  const width = cleftWidth(z);
  const e = Math.abs(x - riverX(z)) - width;
  const wide = Math.max(0, e) / (1 + 0.055 * Math.max(0, up - 1));
  let h = slopeHeight(wide) - ramp(1, 10, up) * 0.45;
  h -= 0.14 * Math.max(0, z - 0.35) + 0.16 * Math.max(0, z - 2);
  h += 0.75 * Math.exp(-(((x + 3) / 1.2) ** 2) - (z - 1.3) ** 2);
  const calm = ramp(0.35, 1, wide);
  h += noise(x * 0.9, z * 0.9) * 0.1 * calm + noise(x * 2.7 + 5, z * 2.7) * 0.035;
  h += noise(x * 0.23, z * 0.23 + 7) * 0.65 * ramp(3, 14, up) * ramp(0.3, 2, wide);
  const benches = mix(0.22, 0.78, ramp(2, 7, up)) * calm;
  const bench = h / 0.34, floor = Math.floor(bench);
  h = mix(h, (floor + ramp(0.5, 0.95, bench - floor)) * 0.34, benches);
  const garden = gardenMask(x, z);
  if (garden > 0) {
    const step = h / 0.17, tread = Math.floor(step);
    h = mix(h, (tread + 0.12 * (step - tread) + 0.88 * ramp(0.7, 1, step - tread)) * 0.17, garden * 0.95);
  }
  if (e < 0) {
    const cliff = Math.min(width * 0.75, 0.3 + 0.25 * up, 1.2);
    h = mix(-4.75, h, ramp(-cliff, 0, e + noise(x * 1.7, z * 1.7) * 0.05));
  }
  // The river bends out of sight, so the far end closes with hazy rims and table mountains.
  const close = ramp(34, 46, up);
  h = mix(h, 0.3 + noise(x * 0.09, z * 0.09) * 0.9, close);
  const table = ramp(0.12, 0.3, noise(x * 0.085 + 9, z * 0.085)) * ramp(22, 32, up) * Math.max(close, ramp(1, 3, wide));
  return h + table * 2.6;
}

// Heights live on a lattice that widens with distance, giving even detail on screen. The same lattice
// answers every height question, so stones and trees sit on the drawn surface. — Claude Opus 5.6
function makeGround(noise) {
  const stride = COLUMNS + 1;
  const height = new Float32Array(stride * (ROWS + 1));
  const distance = (row) => NEAR_EDGE * Math.exp(LOG_SPAN * row / ROWS);
  for (let r = 0; r <= ROWS; r++) {
    const d = distance(r);
    for (let c = 0; c <= COLUMNS; c++) {
      height[r * stride + c] = shapeGorge((c / COLUMNS * 2 - 1) * SPREAD * d, 8 - d, noise);
    }
  }
  const at = (x, z) => {
    const d = Math.max(NEAR_EDGE, 8 - z);
    const row = clamp(Math.log(d / NEAR_EDGE) / LOG_SPAN * ROWS, 0, ROWS - 0.001);
    const col = clamp((x / (SPREAD * d) + 1) * 0.5 * COLUMNS, 0, COLUMNS - 0.001);
    const r = Math.floor(row), c = Math.floor(col), fr = row - r, fc = col - c;
    const i = r * stride + c;
    return mix(mix(height[i], height[i + 1], fc), mix(height[i + stride], height[i + stride + 1], fc), fr);
  };
  const normal = (x, z, out) => out.set(at(x - 0.07, z) - at(x + 0.07, z), 0.14, at(x, z - 0.07) - at(x, z + 0.07)).normalize();
  return { at, normal, height, distance, stride };
}

// Sunlight is marched once through the lattice, which gives the gorge real cast shade without a
// shadow map. The bridge's own shadow is solved separately because it changes. — Claude Opus 5.6
function buildGorgeGeometry(ground, wateredAt) {
  const { height, distance, stride } = ground;
  const count = stride * (ROWS + 1);
  const position = new Float32Array(count * 3), bake = new Float32Array(count * 4);
  for (let r = 0, i = 0; r <= ROWS; r++) {
    const d = distance(r);
    for (let c = 0; c <= COLUMNS; c++, i++) {
      const x = (c / COLUMNS * 2 - 1) * SPREAD * d, z = 8 - d, y = height[i];
      position.set([x, y, z], i * 3);
      let sun = 1;
      for (let s = 0, t = 0.16; s < 14 && sun > 0; s++, t *= 1.42) {
        const px = x + SUN.x * t, pz = z + SUN.z * t;
        if (pz > 4.9 || Math.abs(px) > SPREAD * (8 - pz)) break;
        sun = Math.min(sun, 0.6 + (y + 0.03 + SUN.y * t - ground.at(px, pz)) / (0.05 + 0.05 * t));
      }
      const l = Math.max(0, c - 2), h = Math.min(COLUMNS, c + 2), n = Math.max(0, r - 2), f = Math.min(ROWS, r + 2);
      const around = (height[r * stride + l] + height[r * stride + h] + height[n * stride + c] + height[f * stride + c]) / 4;
      const garden = gardenMask(x, z);
      bake[i * 4] = clamp(sun);
      bake[i * 4 + 1] = clamp(1 - (around - y) / (d * 0.028), 0.3, 1.15);
      bake[i * 4 + 2] = garden;
      bake[i * 4 + 3] = garden > 0.01 ? wateredAt(x, z) : 1;
    }
  }
  const index = new Uint32Array(COLUMNS * ROWS * 6);
  for (let r = 0, k = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++, k += 6) {
      const a = r * stride + c, b = a + stride;
      index.set([a, a + 1, b, a + 1, b + 1, b], k);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.setAttribute('aBake', new T.BufferAttribute(bake, 4));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

/* ------------------------------------------------------------ shared daylight */

const vec = (v) => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;
const DAYLIGHT = `
const vec3 SUN_DIR=${vec(SUN)};
const vec3 ALONG=${vec(new T.Vector3(COS, 0, -SIN))};
const vec3 FACING=${vec(new T.Vector3(SIN, 0, COS))};
uniform float uTime,uHover,uHold,uWave,uBubble,uGreen,uCrest;
uniform vec3 uRayO,uRayD,uCrestAt;
uniform vec4 uLantern;
uniform float uRings[6];
uniform float uPiers[4];
float hash13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float grain(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  float a=mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y);
  float b=mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y);
  return mix(a,b,f.z);
}
float beamGap(vec3 p){vec3 d=p-uRayO;float along=max(dot(d,uRayD),.1);return length(d-uRayD*along)*8./along;}
float pastAt(vec3 p){
  float wave=1.-smoothstep(uWave-.9,uWave,distance(p,uCrestAt));
  if(uLantern.w>0.){
    vec3 d=p-uRayO;
    vec2 lens=uRayO.xy+d.xy*(uLantern.z-uRayO.z)/min(-.1,d.z);
    wave=max(wave,uLantern.w*(1.-smoothstep(.68,1.18,distance(lens,uLantern.xy))));
  }
  return max(wave,uBubble*(1.-smoothstep(.75,1.3,beamGap(p))));
}
vec3 rollOff(vec3 c){vec3 k=max(c-.7,0.);return min(c,vec3(.7))+.3*(1.-exp(-k/.3));}
vec3 throughAir(vec3 c,vec3 p){
  float f=1.-exp(-pow(distance(p,cameraPosition)*.0185,1.6));
  vec3 haze=mix(vec3(.40,.46,.58),vec3(.40,.60,.88),smoothstep(-5.,3.,p.y));
  return rollOff(mix(c,haze,f));
}
vec3 daylight(vec3 albedo,vec3 n,float sun,float occ){
  vec3 bounce=mix(vec3(.30,.115,.06),vec3(.16,.28,.56),n.y*.5+.5);
  return albedo*(vec3(2.05,1.86,1.52)*max(dot(n,SUN_DIR),0.)*sun+bounce*occ*1.15);
}
`;

// The bridge as a silhouette in its own plane, with each arch and pier present only when it is really
// standing. It throws the shadow on the gorge and the sun patches inside the vaults. — Claude Opus 5.6
const BRIDGE_SHADE = `
float bridgeStone(vec2 q,float soft){
  float k=(q.x+2.1)/1.2,bay=floor(k),du=(k-bay-.5)*1.2;
  float upper=step(-.44,q.y),dy=q.y-mix(-1.03,-.03,upper);
  float hole=(dy>0.?length(vec2(du,dy)):abs(du))-.42;
  float stone=smoothstep(-soft,soft,hole);
  if(bay>-.5&&bay<2.5){
    int tier=upper>.5?1:0;
    float side=du<0.?bay:bay+1.;
    float pier=1.;
    if(side>.5&&side<2.5)pier=uPiers[int(side+.1)-1+tier*2];
    float arch=uRings[int(bay+.1)+tier*3];
    stone*=dy>0.?mix(arch,pier,smoothstep(.4,.46,abs(du))):pier;
  }
  stone*=1.-smoothstep(.74-soft,.74+soft,q.y);
  vec2 c=q-vec2(-.3,.86);
  float gap=smoothstep(.2,.3,abs(atan(c.y,c.x)-.9));
  return max(stone,uCrest*gap*(1.-smoothstep(.03,.045+soft,abs(length(c)-.2))));
}
float bridgeShadow(vec3 p){
  float w=dot(p,FACING);
  if(w>-.02)return 1.;
  float lw=dot(SUN_DIR,FACING),t=-w/lw,soft=.012+.02*t;
  vec2 q=vec2(dot(p,ALONG),p.y),l=vec2(dot(SUN_DIR,ALONG),SUN_DIR.y);
  float a=bridgeStone(q+l*max(t-.4,0.),soft),b=bridgeStone(q+l*(t+.4),soft);
  return 1.-max(a,b);
}
`;

function daylightMaterial(shared, { vertex, fragment, uniforms = {}, ...options }) {
  return new T.ShaderMaterial({
    uniforms: { ...shared, ...uniforms },
    vertexShader: DAYLIGHT + vertex,
    fragmentShader: DAYLIGHT + fragment,
    ...options,
  });
}

function gorgeMaterial(shared) {
  return daylightMaterial(shared, {
    vertex: `
attribute vec4 aBake;varying vec4 vBake;varying vec3 vAt,vN;
void main(){vBake=aBake;vN=normal;vAt=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragment: BRIDGE_SHADE + `
varying vec4 vBake;varying vec3 vAt,vN;
void main(){
  vec3 n=normalize(vN);
  float d=distance(vAt,cameraPosition);
  float fine=1.-smoothstep(9.,26.,d);
  float a=grain(vAt*vec3(1.3,2.,1.3)),b=grain(vAt*7.),c=mix(.5,grain(vAt*31.),fine);
  n=normalize(n+(vec3(grain(vAt*13.+4.),grain(vAt*13.+19.),grain(vAt*13.+37.))-.5)*.5*fine);
  float wall=1.-smoothstep(.55,.86,vN.y);
  float bed=vAt.y*5.2+a*1.5+sin(vAt.x*.7+vAt.z*.4)*.35;
  float band=grain(vec3(floor(bed)*7.3,1.,2.)),seam=smoothstep(.0,.16,fract(bed))*(1.-smoothstep(.86,1.,fract(bed)));
  vec3 red=mix(vec3(.50,.155,.062),vec3(.66,.27,.115),band);
  red=mix(red,vec3(.74,.52,.36),step(.8,band)*.75);
  red*=mix(.62,1.,seam);
  vec3 dust=mix(vec3(.66,.32,.155),vec3(.74,.47,.27),a*.6+b*.4);
  vec3 col=mix(dust,red,wall)*(.72+.34*b+.22*c);
  // Chalk breaks through along the ledges, tying the ground to the bridge that was quarried from it.
  float chalk=smoothstep(.66,.8,grain(vAt*vec3(.9,3.1,.9)+11.))*smoothstep(-2.6,-1.6,vAt.y);
  col=mix(col,vec3(.78,.70,.58)*(.75+.35*b),chalk*.55);
  float scrub=smoothstep(.62,.74,grain(vAt*vec3(3.4,1.,3.4)+3.))*(1.-wall)*smoothstep(-3.,-1.5,vAt.y);
  col=mix(col,vec3(.17,.17,.07),scrub*.45*smoothstep(4.,14.,d));
  float past=pastAt(vAt);
  float wet=vBake.z*max(smoothstep(vBake.w-.04,vBake.w+.12,uGreen),past);
  vec3 straw=mix(vec3(.55,.35,.15),vec3(.68,.47,.22),b),grass=mix(vec3(.09,.24,.04),vec3(.25,.42,.08),b*.7+c*.3);
  col=mix(col,mix(straw,grass,wet),vBake.z*(1.-wall)*.86);
  col=mix(col,vec3(.72,.65,.54)*(.55+.6*b),vBake.z*wall*.8);
  col=mix(col,vec3(.16,.27,.07)*(.7+.6*b),scrub*.8*max(past,smoothstep(.75,1.,uGreen)*.55)*(1.-vBake.z));
  float sun=vBake.x*bridgeShadow(vAt);
  // The one patch of extra light in the room is the sun that came through the makers' ring.
  vec2 through=vec2(dot(vAt,ALONG),vAt.y);float w=dot(vAt,FACING);
  through+=vec2(dot(SUN_DIR,ALONG),SUN_DIR.y)*(-w/dot(SUN_DIR,FACING));
  float disc=uCrest*step(w,0.)*(1.-smoothstep(.13,.17,length(through-vec2(-.3,.86))))*smoothstep(0.,4.,uWave);
  vec3 lit=daylight(col,n,sun,vBake.y)+col*vec3(1.6,1.15,.5)*disc;
  gl_FragColor=vec4(throughAir(lit,vAt),1.);
  #include <colorspace_fragment>
}`,
  });
}

/* ---------------------------------------------------------------- masonry */

const VOUSSOIRS = 11;
const KEY = 5;
const HERO_RING = 4;
const STAGE = { pier: [0, 4], ring: [1, 5], spandrel: [2, 7], cornice: [3, 8], trough: 9 };

// Lays out the whole viaduct stone by stone. Bays 0 to 2 are the missing middle and become the fallen
// blocks; the rest is standing ruin made by exactly the same rules. — Claude Opus 5.6
function layMasonry() {
  const stones = [];
  const put = (missing, stage, u, y, w, hu, hy, hw, more) => stones.push({
    missing, stage, u, y, w, hu, hy, hw, angle: 0, taper: 0, kind: 0, ring: -1, slot: -1, pier: -1, course: -1, ...more,
  });
  const pierAt = (k) => FIRST_PIER + BAY * k;

  for (const tier of [0, 1]) {
    const [firstPier, lastPier, firstBay, lastBay] = tier ? [-3, 6, -3, 5] : [-1, 4, -1, 3];
    const rise = tier ? 0.35 / 3 : 0.126;
    for (let k = firstPier; k <= lastPier; k++) {
      const missing = k === 1 || k === 2, centre = pierAt(k);
      for (let c = 0; c < COURSES[tier]; c++) {
        const split = c % 2 ? 0.045 : -0.045;
        for (const w of [-0.1175, 0.1175]) {
          for (const [lo, hi] of [[-0.18, split], [split, 0.18]]) {
            put(missing, STAGE.pier[tier], centre + (lo + hi) / 2, FOOT[tier] + rise * (c + 0.5), w,
              (hi - lo) / 2, rise / 2, 0.1175, { pier: missing ? tier * 2 + k - 1 : -1, course: c });
          }
        }
      }
    }
    for (let b = firstBay; b <= lastBay; b++) {
      const missing = b >= 0 && b < 3, centre = pierAt(b + 0.5), ring = missing ? tier * 3 + b : -1;
      for (let i = 0; i < VOUSSOIRS; i++) {
        const phi = Math.PI * (1 - (i + 0.5) / VOUSSOIRS), middle = ARCH_RADIUS + RING_DEPTH / 2;
        if (ring === HERO_RING && i === KEY) {
          put(true, 6, centre, 0.5125, 0, 0.076, 0.1475, 0.335, { ring, slot: i, kind: 4, taper: 0.13, hero: true });
          continue;
        }
        for (const w of [-0.13, 0.13]) {
          put(missing, STAGE.ring[tier] + (ring === HERO_RING ? 1 : 0), centre + Math.cos(phi) * middle,
            SPRING[tier] + Math.sin(phi) * middle, w, 0.0685, RING_DEPTH / 2, 0.13,
            { ring, slot: i, angle: phi - Math.PI / 2, taper: 0.125, kind: i % 2 ? 2 : 2.5 });
        }
      }
    }
    // Spandrel rows tuck behind the slightly proud arch ring, which hides their square ends.
    for (let k = firstPier; k <= lastPier; k++) {
      for (const side of [-1, 1]) {
        const bay = side < 0 ? k - 1 : k;
        if (bay < firstBay || bay > lastBay) continue;
        const missing = bay >= 0 && bay < 3;
        for (let r = 0; r < 4; r++) {
          const reach = 0.6 - Math.sqrt(0.54 ** 2 - (0.135 * (r + 0.75)) ** 2);
          const pieces = r === 3 ? 2 : 1;
          for (let p = 0; p < pieces; p++) {
            const lo = reach * p / pieces, hi = reach * (p + 1) / pieces;
            for (const w of [-WALL / 2, WALL / 2]) {
              put(missing, STAGE.spandrel[tier], pierAt(k) + side * (lo + hi) / 2, SPRING[tier] + 0.135 * (r + 0.5), w,
                (hi - lo) / 2, 0.0675, WALL / 2, { needsRing: missing && (lo + hi) / 2 > 0.17 ? tier * 3 + bay : -1 });
            }
          }
        }
      }
    }
    const reach = tier ? 18 : 6;
    for (let i = -reach; i < 18 + reach; i++) {
      const missing = i >= 0 && i < 18, bay = Math.floor(i / 6);
      let lo = pierAt(0) + i * 0.2, hi = lo + 0.2;
      if (tier && i === 8) hi -= 0.079;
      if (tier && i === 9) lo += 0.079;
      const off = Math.min(i % 6 + 0.5, 5.5 - i % 6) * 0.2;
      const needsRing = missing && off > 0.17 ? tier * 3 + bay : -1;
      for (const w of [-0.1625, 0.1625]) {
        put(missing, STAGE.cornice[tier], (lo + hi) / 2, CORNICE[tier] + CORNICE_HEIGHT / 2, w,
          (hi - lo) / 2, CORNICE_HEIGHT / 2, 0.1625, { kind: 1, needsRing });
      }
      if (tier) {
        put(missing, STAGE.trough, pierAt(0) + (i + 0.5) * 0.2, DECK + TROUGH_HEIGHT / 2, -0.16,
          0.1, TROUGH_HEIGHT / 2, 0.15, { kind: 3, trough: missing ? i : -1, needsRing });
      }
    }
  }
  return stones;
}

const CHALKS = [[0.80, 0.735, 0.62], [0.74, 0.655, 0.52], [0.83, 0.785, 0.70], [0.76, 0.62, 0.46], [0.70, 0.64, 0.55], [0.81, 0.69, 0.57]];
function chalkTone(random, out) {
  const [r, g, b] = CHALKS[Math.floor(random() * CHALKS.length)], shade = 0.86 + random() * 0.18;
  return out.push(r * shade, g * shade, b * shade, random());
}

// One stone: 24 points whose worn edges come from sharing face normals, so bevels round off smoothly
// instead of catching light as hard facets. Real size and wedge shape arrive per stone. — Claude Opus 5.6
function stoneGeometry() {
  const position = [], normal = [], inset = [], index = [];
  const id = (axis, sx, sy, sz) => axis * 8 + (sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0);
  for (let axis = 0; axis < 3; axis++) {
    for (let s = 0; s < 8; s++) {
      const sign = [s & 4 ? 1 : -1, s & 2 ? 1 : -1, s & 1 ? 1 : -1];
      position.push(...sign);
      normal.push(...sign.map((v, a) => (a === axis ? v : 0)));
      inset.push(...sign.map((v, a) => (a === axis ? 0 : 1)));
    }
  }
  const point = (i) => position.slice(i * 3, i * 3 + 3).map((v, a) => v * (1 - inset[i * 3 + a] * 0.2));
  // Winding is settled by comparing each face with its outward direction, so no table can be wrong.
  const triangle = (a, b, c) => {
    const [p, q, r] = [point(a), point(b), point(c)];
    const e = q.map((v, i) => v - p[i]), f = r.map((v, i) => v - p[i]);
    const facing = (e[1] * f[2] - e[2] * f[1]) * (p[0] + q[0] + r[0]) + (e[2] * f[0] - e[0] * f[2]) * (p[1] + q[1] + r[1])
      + (e[0] * f[1] - e[1] * f[0]) * (p[2] + q[2] + r[2]);
    index.push(...(facing > 0 ? [a, b, c] : [a, c, b]));
  };
  const quad = (a, b, c, d) => { triangle(a, b, c); triangle(a, c, d); };
  const pair = [-1, 1];
  for (const s of pair) {
    quad(id(0, s, -1, -1), id(0, s, 1, -1), id(0, s, 1, 1), id(0, s, -1, 1));
    quad(id(1, -1, s, -1), id(1, 1, s, -1), id(1, 1, s, 1), id(1, -1, s, 1));
    quad(id(2, -1, -1, s), id(2, 1, -1, s), id(2, 1, 1, s), id(2, -1, 1, s));
    for (const t of pair) {
      quad(id(0, s, t, -1), id(0, s, t, 1), id(1, s, t, 1), id(1, s, t, -1));
      quad(id(0, s, -1, t), id(0, s, 1, t), id(2, s, 1, t), id(2, s, -1, t));
      quad(id(1, -1, s, t), id(1, 1, s, t), id(2, 1, s, t), id(2, -1, s, t));
      for (const v of pair) triangle(id(0, s, t, v), id(1, s, t, v), id(2, s, t, v));
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aInset', new T.Float32BufferAttribute(inset, 3));
  geometry.setIndex(index);
  return geometry;
}

function stoneMaterial(shared) {
  return daylightMaterial(shared, {
    vertex: `
attribute vec3 aInset,aHalf,aLive;attribute vec4 aTone;attribute float aTaper;
varying vec3 vAt,vN,vLocal,vLive;varying vec4 vTone;
void main(){
  vec3 corner=position;
  float bevel=min(.02,min(aHalf.x,min(aHalf.y,aHalf.z))*.32);
  vec3 seed=corner*3.1+aTone.w*57.;
  vec3 chip=vec3(hash13(seed),hash13(seed+7.),hash13(seed+13.));
  // A few corners are knocked right off; most are only rubbed.
  vec3 p=corner*(aHalf-aInset*bevel*(.7+.6*chip.x)-(chip*.008+step(.86,chip.y)*.016));
  p.x*=1.+aTaper*corner.y;
  vec3 n=normalize(normal-vec3(0.,abs(normal.x)*aTaper*aHalf.x/aHalf.y,0.));
  vec4 at=instanceMatrix*vec4(p,1.);
  vec3 home=instanceMatrix[3].xyz;
  // Hovering makes loose stone shiver before anything is asked of it.
  float near=(1.-smoothstep(.16,.62,beamGap(home)))*uHover*aLive.x;
  float beat=uTime*(23.+aTone.w*9.)+aTone.w*40.;
  at.xyz+=vec3(sin(beat),abs(sin(beat*1.3))*1.5,cos(beat*.9))*.0042*near;
  vAt=at.xyz;vN=mat3(instanceMatrix)*n;vLocal=p;vTone=aTone;vLive=aLive;
  gl_Position=projectionMatrix*viewMatrix*vec4(at.xyz,1.);
}`,
    fragment: BRIDGE_SHADE + `
varying vec3 vAt,vN,vLocal,vLive;varying vec4 vTone;
void main(){
  vec3 q=vLocal+vTone.w*31.;
  float a=grain(q*9.),b=grain(q*27.),c=grain(q*74.);
  vec3 n=normalize(vN+mat3(1.)*(vec3(grain(q*41.),grain(q*41.+9.),grain(q*41.+21.))-.5)*.34);
  float pits=smoothstep(.70,.84,b)*.42+smoothstep(.74,.86,c)*.22;
  vec3 col=vTone.rgb*(.80+.20*a+.14*c)*(1.-pits);
  col=mix(col,vec3(.62,.36,.18),smoothstep(.55,.85,grain(q*5.+3.))*.32);
  col=mix(col,vec3(.30,.27,.20),smoothstep(.62,.78,a)*smoothstep(.2,.9,n.y)*.45);
  float seated=vLive.y,w=dot(vAt,FACING),u=dot(vAt,ALONG),past=pastAt(vAt);
  // Fallen stone behind the bridge lies in the bridge's shadow just as the ground there does.
  float sun=w<-.36?bridgeShadow(vAt):1.,occ=.72+.28*smoothstep(-.6,.5,n.y);
  if(seated>.01){
    // Rain has drawn dark streaks beneath the cornices of the ruin.
    float drip=smoothstep(.5,.8,grain(vec3(u*17.,vAt.y*1.7,3.)))*(1.-past);
    float under=max(smoothstep(-.1,.5,vAt.y)*step(vAt.y,.52),smoothstep(-1.1,-.5,vAt.y)*step(vAt.y,-.48));
    col*=1.-.34*drip*under*seated;
    float lw=dot(SUN_DIR,FACING),t=max(.25-w,0.)/lw;
    vec2 hit=vec2(u,vAt.y)+vec2(dot(SUN_DIR,ALONG),SUN_DIR.y)*t;
    float inside=smoothstep(.07,.11,t)*step(-.33,w);
    float vault=1.-bridgeStone(hit,.012);
    float edge=(.325-w)*SUN_DIR.y/lw;
    float lip=vAt.y<.51?.51:9.;lip=vAt.y<-.49?-.49:lip;
    float eave=step(.18,w)*(1.-smoothstep(edge-.02,edge+.012,lip-vAt.y));
    if(lip>1.)eave=0.;
    float bay=(u+2.1)/1.2,held=1.;
    if(bay>0.&&bay<3.)held=uRings[int(bay)+(vAt.y>-.44?3:0)];
    sun=mix(1.,mix(1.,vault,inside)*(1.-eave*held),seated);
    occ*=mix(1.,mix(1.,.62,inside),seated);
  }
  float kind=vLive.z;
  // As it was: limewash, red and white arches, a blue painted cornice.
  vec3 paint=mix(col,vec3(.84,.80,.72)*(.9+.1*a),.7);
  if(kind>1.5&&kind<2.2)paint=vec3(.56,.10,.045)*(.85+.3*a);
  if(kind>.5&&kind<1.5)paint=mix(vec3(.035,.10,.38),vec3(.84,.56,.16),step(.5,fract(u*10.))*step(abs(vLocal.y),.022));
  if(kind>2.7)paint=mix(paint,vec3(.05,.30,.36),.55*step(2.7,kind)*step(kind,3.5));
  col=mix(col,paint,past*seated);
  gl_FragColor=vec4(throughAir(daylight(col,n,sun,occ),vAt),1.);
  #include <colorspace_fragment>
}`,
  });
}

// The unchanging facts about each stone go on the geometry; only its pose and state change later.
// — Claude Opus 5.6
function stoneMesh(base, material, stones, random) {
  const geometry = base.clone(), count = stones.length, tone = [];
  const half = new Float32Array(count * 3), taper = new Float32Array(count), live = new Float32Array(count * 3);
  stones.forEach((s, i) => {
    half.set([s.hu - 0.002, s.hy - 0.002, s.hw - 0.002], i * 3);
    taper[i] = s.taper;
    live.set([0, 1, s.kind], i * 3);
    chalkTone(random, tone);
  });
  geometry.setAttribute('aHalf', new T.InstancedBufferAttribute(half, 3));
  geometry.setAttribute('aTaper', new T.InstancedBufferAttribute(taper, 1));
  geometry.setAttribute('aTone', new T.InstancedBufferAttribute(new Float32Array(tone), 4));
  geometry.setAttribute('aLive', new T.InstancedBufferAttribute(live, 3).setUsage(T.DynamicDrawUsage));
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------- the ruin and its timelines */

const REST = 0, RISE = 1, SEAT = 2, FALL = 3;
const UP = new T.Vector3(0, 1, 0);
const RIGHT = new T.Vector3(1, 0, 0);
const FRONT = new T.Vector3(0, 0, 1);
const SPIN_AT = [0, 0.03, 0.74, 0.94, 1];

// A plain list of what rests on what. Piers rest course on course, arch stones on their springing,
// everything over an opening on the finished arch below it. — Claude Opus 5.6
function linkSupports(stones) {
  const overlap = (a, ha, b, hb) => Math.min(a + ha, b + hb) - Math.max(a - ha, b - hb);
  const pierTop = (tier, k) => stones.filter((o) => o.pier === tier * 2 + k - 1 && o.course === COURSES[tier] - 1).map((o) => o.id);
  for (const s of stones) {
    if (s.ring >= 0) {
      const tier = s.ring > 2 ? 1 : 0, bay = s.ring % 3, left = s.slot < KEY, foot = left ? 0 : VOUSSOIRS - 1;
      const k = left ? bay : bay + 1;
      if (s.slot === foot) s.needs = k === 1 || k === 2 ? pierTop(tier, k) : [];
      else {
        s.needs = stones.filter((o) => o.ring === s.ring && o.slot === (left ? s.slot - 1 : s.slot + 1)
          && Math.sign(o.w) === Math.sign(s.w)).map((o) => o.id);
      }
    } else {
      s.needs = stones.filter((o) => o.ring < 0 && Math.abs(o.y + o.hy - s.y + s.hy) < 0.03
        && overlap(o.u, o.hu, s.u, s.hu) > 0.02 && overlap(o.w, o.hw, s.w, s.hw) > 0.02).map((o) => o.id);
    }
  }
}

function makeRuin({ stones, mesh, shade, ground, random, puff }) {
  const yaw = new T.Quaternion().setFromAxisAngle(UP, YAW);
  const p = new T.Vector3(), q = new T.Quaternion(), q2 = new T.Quaternion(), n = new T.Vector3();
  const one = new T.Vector3(1, 1, 1), size = new T.Vector3(), matrix = new T.Matrix4();
  const live = mesh.geometry.attributes.aLive, dim = shade.geometry.attributes.aDim;
  stones.forEach((s, id) => {
    Object.assign(s, { id, needsRing: s.needsRing ?? -1, state: REST, rate: 0, wait: 0, sag: 0, sagSpeed: 0, hop: 0, hopSpeed: 0, stands: false, under: -1, stir: true });
    s.seat = toWorld(s.u, s.y, s.w);
    s.seatTurn = yaw.clone().multiply(q.setFromAxisAngle(FRONT, s.angle + (random() - 0.5) * 0.012));
    s.now = new T.Vector3();
  });
  linkSupports(stones);
  const order = [...stones].sort((a, b) => a.stage - b.stage || a.y - b.y);
  const rings = Array.from({ length: 6 }, (_, r) => stones.filter((s) => s.ring === r));
  const piers = Array.from({ length: 4 }, (_, i) => stones.filter((s) => s.pier === i));
  const troughs = stones.filter((s) => s.trough >= 0).sort((a, b) => b.u - a.u);
  const hero = stones.find((s) => s.hero);
  const ringStands = [false, false, false, false, false, false];
  const springer = (s) => s.slot <= 1 || s.slot >= VOUSSOIRS - 2;
  const footed = (s) => s.needs.every((id) => stones[id].stands);

  /* resting places */
  const pile = new Map(), heroSpot = new T.Vector3();
  const cell = (x, z) => Math.floor(x / 0.11) * 4099 + Math.floor(z / 0.11);
  function chooseRest(s) {
    const side = s.hero ? 1 : random() < 0.42 ? 1 : Math.sign(s.w) || 1;
    const u = s.hero ? -1.7 : s.u + (random() + random() - 1) * 0.62;
    const w = s.hero ? 0.55 : side > 0 ? 0.4 + random() ** 1.4 : -0.4 - random() * 0.85;
    const rest = toWorld(u, 0, w);
    const centre = riverX(rest.z), bank = rest.x >= centre ? 1 : -1;
    const e = Math.abs(rest.x - centre) - cleftWidth(rest.z);
    if (e < 0.1) rest.x += bank * (0.1 - e + random() * 0.5);
    if (s.hero) heroSpot.copy(rest);
    else {
      // Keep the view of the makers' ring clear; it is the one stone worth recognising.
      const dx = rest.x - heroSpot.x, dz = rest.z - heroSpot.z;
      if (Math.abs(dx) < 0.25 && dz > -0.16 && dz < 0.75) rest.x += dx < 0 ? -0.27 : 0.27;
    }
    const face = s.hero ? 0 : random() < 0.45 ? 0 : random() < 0.5 ? 1 : 2;
    const tall = [s.hy, s.hw, s.hu][face];
    const floor = ground.at(rest.x, rest.z);
    let heap = s.hero ? null : pile.get(cell(rest.x, rest.z));
    if (heap && heap.layers > 2) heap = null;
    s.under = heap ? heap.id : -1;
    rest.y = s.hero ? floor + 0.05 : (heap ? Math.max(floor, heap.top) : floor) + tall - 0.014;
    s.drop = heap ? Math.max(0, heap.top - floor) : 0;
    const layers = heap ? heap.layers + 1 : 1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > 1) continue;
        pile.set(cell(rest.x + dx * 0.09, rest.z + dz * 0.09), { top: rest.y + tall * (dx || dz ? 0.7 : 0.95), id: s.id, layers });
      }
    }
    ground.normal(rest.x, rest.z, n).lerp(UP, 0.25).normalize();
    const turn = new T.Quaternion().setFromUnitVectors(UP, n);
    if (s.hero) {
      // The makers' stone lies where it can be noticed: upright, leaning back, its ring in the sun.
      turn.setFromAxisAngle(UP, 0.3).multiply(q.setFromAxisAngle(RIGHT, -0.24)).multiply(q2.setFromAxisAngle(FRONT, 0.3));
    } else {
      turn.multiply(q.setFromAxisAngle(UP, random() * Math.PI * 2));
      if (face) turn.multiply(q.setFromAxisAngle(face === 1 ? RIGHT : FRONT, Math.PI / 2));
      turn.multiply(q.setFromAxisAngle(FRONT, (random() - 0.5) * 0.34)).multiply(q.setFromAxisAngle(RIGHT, (random() - 0.5) * 0.34));
    }
    return { rest, turn, side };
  }

  // Slip out of the wall, drop, bounce, bounce again, settle. Playing this backwards needs no second
  // animation and can never miss the seat. — Claude Opus 5.6
  function chartFall(s) {
    const { rest, turn, side } = chooseRest(s);
    const out = toWorld(s.u, s.y - 0.015, s.w + side * 0.15);
    const land = (f, lift) => {
      const point = new T.Vector3().lerpVectors(out, rest, f);
      point.y = ground.at(point.x, point.z) + lift;
      return point;
    };
    let first = land(0.66 + random() * 0.1, 0.07), second = land(0.91, 0.06);
    if (first.y < rest.y - 0.3) first = land(0.95, 0.08);
    if (second.y < rest.y - 0.3) second = land(0.985, 0.06);
    first.y = Math.max(first.y, rest.y - 0.25);
    second.y = Math.max(second.y, rest.y - 0.25);
    s.points = [s.seat, out, first, second, rest];
    s.spans = [0.34, Math.sqrt(2 * Math.max(0.05, out.y - first.y) / GRAVITY), 0.3 + random() * 0.2, 0.17 + random() * 0.1];
    s.length = s.spans[0] + s.spans[1] + s.spans[2] + s.spans[3];
    s.hits = [s.spans[0] + s.spans[1], s.spans[0] + s.spans[1] + s.spans[2]];
    q.copy(s.seatTurn).invert().premultiply(turn);
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    const angle = 2 * Math.acos(clamp(q.w, -1, 1)), l = Math.hypot(q.x, q.y, q.z);
    s.axis = l > 1e-4 ? new T.Vector3(q.x / l, q.y / l, q.z / l) : new T.Vector3(1, 0, 0);
    s.spin = angle + (s.hero ? 0 : (random() < 0.5 ? -1 : 1) * Math.PI * 2);
    s.time = s.length;
  }
  chartFall(hero);
  for (const s of order) if (s !== hero) chartFall(s);

  function pose(s) {
    let time = s.time, span = 0;
    while (span < 3 && time > s.spans[span]) time -= s.spans[span++];
    const d = s.spans[span], f = clamp(time / d), g = span ? f : f * f;
    p.lerpVectors(s.points[span], s.points[span + 1], g);
    if (span) p.y += 0.5 * GRAVITY * d * d * f * (1 - f);
    const spin = mix(SPIN_AT[span], SPIN_AT[span + 1], g);
    p.y += s.hop - s.sag * spin;
    q.setFromAxisAngle(s.axis, s.spin * spin + s.hop * 1.4).multiply(s.seatTurn);
    if (s.state === RISE && s.waiting) p.y += Math.sin(s.bob) * 0.012;
    s.now.copy(p);
    s.turn = s.turn ?? new T.Quaternion();
    s.turn.copy(q);
    mesh.setMatrixAt(s.id, matrix.compose(p, q, one));
    live.array[s.id * 3] = s.state === REST ? 1 : s.state === SEAT && !s.stands ? 0.7 : 0;
    live.array[s.id * 3 + 1] = 1 - clamp(s.time / s.spans[0]);
    // Its shadow slides out along the sun line as the stone climbs, which is what sells the height.
    const h = Math.max(0, p.y - ground.at(p.x, p.z));
    const x = p.x - SUN.x / SUN.y * h, z = p.z - SUN.z / SUN.y * h, y = ground.at(x, z);
    const wide = (s.hu + s.hy + s.hw) * (1.55 + h * 0.3);
    q2.setFromUnitVectors(UP, ground.normal(x, z, n));
    p.set(x, y + 0.012, z);
    shade.setMatrixAt(s.id, matrix.compose(p, q2, size.set(wide, 1, wide)));
    dim.array[s.id] = s.time < s.spans[0] ? 0 : (0.72 - 0.4 * clamp(h / 1.2)) * clamp((y + 2.6) * 2);
  }

  /* what is standing */
  let dirty = true;
  function survey() {
    let ringSeen = -1;
    for (const s of order) {
      const seated = s.state === SEAT;
      if (s.ring < 0) {
        s.stands = seated && footed(s) && (s.needsRing < 0 || ringStands[s.needsRing]);
        continue;
      }
      if (s.ring !== ringSeen && !order.surveyed[s.ring]) {
        ringSeen = s.ring;
        order.surveyed[s.ring] = true;
        const whole = rings[ringSeen];
        ringStands[ringSeen] = whole.every((o) => o.state === SEAT && (o.slot % (VOUSSOIRS - 1) !== 0 || footed(o)));
      }
      s.stands = seated && ringStands[s.ring];
    }
    // Corbelling: the lowest two stones either side of an arch can sit there unaided, which leaves the
    // stumps ragged. Everything between them needs the keystone. — Claude Opus 5.6
    for (const pass of [0, 1]) {
      for (const s of stones) {
        const low = Math.min(s.slot, VOUSSOIRS - 1 - s.slot);
        if (s.ring >= 0 && low === pass && !s.stands) s.stands = s.state === SEAT && footed(s);
      }
    }
    order.surveyed.fill(false);
  }
  order.surveyed = [false, false, false, false, false, false];

  // Some of the broken edge is still up: footings of the lost piers and a jagged bite on each stump.
  for (const s of order) {
    const alone = s.needsRing < 0 && footed(s) && (s.ring < 0 || springer(s));
    const stub = s.pier < 0 || s.pier > 1 ? 0.85 : s.course === 0 ? 0.7 : s.course === 1 ? 0.3 : 0;
    if (alone && random() < stub) Object.assign(s, { state: SEAT, time: 0, stands: true });
  }
  stones.forEach(pose);

  const awaiting = (s) => {
    for (const id of s.needs) if (stones[id].state === REST || stones[id].state === FALL) return true;
    return false;
  };
  const drop = (s, wait) => { s.state = FALL; s.rate = Math.min(s.rate, 0); s.wait = wait; s.waiting = false; s.stir = true; dirty = true; };
  function keystoneMaySeat(s) {
    if (!rings[s.ring].every((o) => o.slot === KEY || o.state === SEAT)) return false;
    // The middle arch pushes sideways harder than its thin piers can bear, so its neighbours must stand
    // first. That honest rule also makes the makers' keystone the last one home. — Claude Opus 5.6
    return !s.hero || ringStands.every((stands, r) => stands || r === HERO_RING);
  }

  return {
    stones, hero, ringStands, rings,
    get standing() { return ringStands[HERO_RING]; },
    // The nearest fallen stone goes first, counting both where it lies and the gap it came from.
    lift(beam, reach) {
      let best = null, bestValue = Infinity;
      for (const s of stones) {
        if (s.state !== REST && s.state !== FALL) continue;
        const gap = Math.min(beam.gap(s.now), beam.gap(s.seat) * 1.1);
        if (gap > reach) continue;
        const value = gap + s.stage * 0.085 + (awaiting(s) ? 0.16 : 0);
        if (value < bestValue) { bestValue = value; best = s; }
      }
      if (best) Object.assign(best, { state: RISE, rate: Math.min(best.rate, 0), stir: true, bob: random() * 6, hop: 0, hopSpeed: 0 });
      return best;
    },
    letGo() {
      for (const s of stones) if (s.state === RISE) drop(s, random() * 0.16);
      dirty = true;
    },
    // A tap finds something nothing else is leaning on; failing that, it makes the rubble jump.
    knock(beam) {
      let best = null, gap = 0.42;
      for (const s of stones) {
        if (s.state !== SEAT || s.hero || (s.ring >= 0 && ringStands[s.ring])) continue;
        const d = beam.gap(s.now);
        if (d < gap && !stones.some((o) => o.state === SEAT && o.needs.includes(s.id))) { gap = d; best = s; }
      }
      if (best) { drop(best, 0); puff(best.now, 0.5, 1); }
      for (const s of stones) {
        const d = s.state === REST ? beam.gap(s.now) : 1;
        if (d < 0.36) { s.hopSpeed = (0.62 - d) * (0.8 + random() * 0.5); s.stir = true; }
      }
      return best;
    },
    crack(ring) {
      for (const s of rings[ring]) if (s.slot === KEY) drop(s, 0.05);
      dirty = true;
    },
    // Returns true in the frame when the makers' keystone completes the bridge.
    update(dt, held) {
      let moved = false, closing = false, puffs = 0;
      const wasClosed = ringStands[HERO_RING];
      for (const s of stones) {
        const base = s.under >= 0 && stones[s.under].state !== REST ? s.drop : 0;
        if (s.state === REST && (s.hop > 0 || s.hopSpeed)) {
          s.hopSpeed -= GRAVITY * 1.4 * dt;
          s.hop += s.hopSpeed * dt;
          if (s.hop <= 0) {
            s.hop = 0;
            s.hopSpeed = s.hopSpeed < -0.25 ? -s.hopSpeed * 0.3 : 0;
            if (s.hopSpeed && puffs++ < 5) puff(s.now, 0.35, 1);
          }
          s.stir = true;
        }
        if (s.state === REST && s.sag !== base) {
          // The stone beneath has gone home, so this one drops into the space it left.
          s.sagSpeed += GRAVITY * dt;
          s.sag = s.sag < base ? Math.min(base, s.sag + s.sagSpeed * dt) : Math.max(base, s.sag - dt * 0.5);
          if (s.sag === base) s.sagSpeed = 0;
          s.stir = true;
        }
        if (s.state === RISE || s.state === FALL) {
          const before = s.time;
          if (s.state === FALL && s.wait > 0) s.wait -= dt;
          else s.rate += ((s.state === RISE ? -1.5 : 1) - s.rate) * ease(s.state === RISE ? 5 : 8, dt);
          s.time = clamp(s.time + s.rate * dt, 0, s.length);
          s.waiting = false;
          if (s.state === RISE && s.slot === KEY && !keystoneMaySeat(s)) {
            const hover = s.spans[0] + 0.05;
            if (s.time < hover) { s.time = before > hover ? hover : Math.min(before + dt * 0.3, hover); s.rate = 0; s.waiting = true; s.bob += dt * 3; }
          }
          for (let h = 0; h < 2; h++) {
            const hit = s.hits[h];
            if ((before - hit) * (s.time - hit) < 0 && puffs++ < 12) puff(s.points[h + 2], h ? 0.45 : 0.85, s.state === FALL ? 1 : -1);
          }
          if (s.state === RISE && s.time <= 0) {
            s.state = SEAT;
            s.rate = 0;
            s.sag = 0;
            dirty = true;
            if (puffs++ < 8) puff(s.seat, s.slot === KEY ? 1.2 : 0.3, 1);
          } else if (s.state === FALL && s.time >= s.length) {
            s.state = REST;
            s.rate = 0;
          }
          s.stir = true;
        }
      }
      if (dirty) {
        dirty = false;
        survey();
        if (!held) {
          for (const s of stones) {
            if (s.state === SEAT && !s.stands) drop(s, 0.06 + random() * 0.22 + (s.slot >= 0 ? Math.abs(s.slot - KEY) * 0.05 : 0.12));
          }
        }
        closing = !wasClosed && ringStands[HERO_RING];
        for (const s of stones) if (s.state === SEAT) s.stir = true;
      }
      for (const s of stones) {
        if (!s.stir) continue;
        s.stir = false;
        pose(s);
        moved = true;
      }
      if (moved) {
        mesh.instanceMatrix.needsUpdate = shade.instanceMatrix.needsUpdate = true;
        live.needsUpdate = dim.needsUpdate = true;
      }
      return closing;
    },
    ringShare: (r) => (ringStands[r] ? 1 : rings[r].reduce((sum, s) => sum + (s.state === SEAT ? 1 : 0), 0) / rings[r].length * 0.7),
    pierShare: (i) => piers[i].reduce((sum, s) => sum + (s.state === SEAT ? 1 : 0), 0) / piers[i].length,
    // Water runs from the right until it meets the first stone missing from its channel.
    waterReach() {
      for (const s of troughs) if (!s.stands) return s.u + s.hu;
      return SPOUT_U;
    },
    // Whether there is still paving under that break, so the water must first run off its edge.
    waterOnDeck() {
      for (const s of troughs) if (!s.stands) return footed(s);
      return false;
    },
    // The farthest a walker can go across standing deck from either end.
    walkable(fromLeft) {
      for (let i = 0; i < troughs.length; i++) {
        const s = troughs[fromLeft ? troughs.length - 1 - i : i];
        if (!s.stands) return s.u + (fromLeft ? -s.hu : s.hu);
      }
      return fromLeft ? 9 : -9;
    },
  };
}

/* ----------------------------------------------------- sky, dust and water */

function addSky(scene, shared) {
  const sky = new T.Mesh(new T.SphereGeometry(45, 40, 24), daylightMaterial(shared, {
    side: T.BackSide, depthTest: false, depthWrite: false,
    vertex: 'varying vec3 vAt;void main(){vAt=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragment: `
varying vec3 vAt;
void main(){
  vec3 d=normalize(vAt-cameraPosition);
  float up=max(d.y,0.);
  vec3 col=mix(vec3(.56,.73,.90),vec3(.055,.215,.60),1.-exp(-up*6.2));
  col=mix(col,vec3(.80,.74,.66),exp(-up*26.)*.42);
  // The sun is over our left shoulder, so the sky only pales a little on that side.
  col+=vec3(.40,.38,.30)*pow(max(dot(d,normalize(vec3(-.62,.62,-1.))),0.),7.)*.28;
  vec2 s=vec2(d.x/max(-d.z,.2),up);
  vec3 q=vec3(s.x*7.+uTime*.004,s.y*19.,2.);
  float heap=grain(q)*.55+grain(q*2.3+3.)*.28+grain(q*5.1+7.)*.17;
  float body=smoothstep(.565,.66,heap)*smoothstep(.015,.05,up)*(1.-smoothstep(.10,.19,up));
  float under=grain(q+vec3(.18,-.5,0.))*.6+grain(q*2.3+vec3(3.3,2.4,3.))*.4;
  col=mix(col,mix(vec3(.60,.70,.84),vec3(.97,.94,.89),smoothstep(.38,.64,under)),body*.88);
  float wisp=grain(vec3(s.x*3.+s.y*9.,s.y*34.-s.x*3.,uTime*.006));
  col=mix(col,vec3(.86,.90,.95),smoothstep(.62,.95,wisp)*smoothstep(.14,.24,up)*.38);
  gl_FragColor=vec4(rollOff(col),1.);
  #include <colorspace_fragment>
}`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
}

// Dust is written once, when it is born, and moves by formula. Its sense of time can be negative, so
// the same puff can gather itself out of the air and vanish into a rising stone. — Claude Opus 5.6
function makeDust(scene, shared) {
  const count = 460, geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const make = (name, n) => {
    const attribute = new T.InstancedBufferAttribute(new Float32Array(count * n), n).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const from = make('aFrom', 3), speed = make('aSpeed', 3), life = make('aLife', 4), tint = make('aTint', 4);
  geometry.instanceCount = count;
  for (let i = 0; i < count; i++) life.setXYZW(i, -99, 1, 1, 0);
  const mesh = new T.Mesh(geometry, daylightMaterial(shared, {
    transparent: true, depthWrite: false,
    vertex: `
attribute vec3 aFrom,aSpeed;attribute vec4 aLife,aTint;
varying vec2 vQ;varying vec4 vTint;varying vec3 vAt;varying float vSeed;
void main(){
  float run=(uTime-aLife.x)/aLife.y,f=aLife.z>0.?run:1.-run,t=f*aLife.y;
  float on=step(0.,run)*step(run,1.);
  vec3 at=aFrom+aSpeed*(1.-exp(-2.6*t))/2.6+vec3(.05,.035,0.)*t*t;
  float size=aLife.w*(.3+1.25*sqrt(clamp(f,0.,1.)))*on;
  float turn=aTint.w*40.+run*.6;
  vec2 c=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*position.xy;
  vec4 mv=viewMatrix*vec4(at,1.);mv.xy+=c*size;
  vQ=position.xy;vAt=at;vSeed=fract(aTint.w*17.);
  vTint=vec4(aTint.rgb,on*(1.-f)*(1.-f)*smoothstep(0.,.1,f));
  gl_Position=projectionMatrix*mv;
}`,
    fragment: `
varying vec2 vQ;varying vec4 vTint;varying vec3 vAt;varying float vSeed;
void main(){
  float r=length(vQ),n=grain(vec3(vQ*2.3,vSeed*31.))*.6+grain(vec3(vQ*5.7,vSeed*31.+5.))*.4;
  float a=(1.-smoothstep(.25,1.,r+(n-.5)*1.1))*vTint.a*.62;
  if(a<.004)discard;
  gl_FragColor=vec4(throughAir(vTint.rgb*(.82+.5*n),vAt),a);
  #include <colorspace_fragment>
}`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  let next = 0, dirty = true;
  return {
    emit(at, vx, vy, vz, seconds, size, sense, r, g, b, seed) {
      const i = next;
      next = (next + 1) % count;
      from.setXYZ(i, at.x, at.y, at.z);
      speed.setXYZ(i, vx, vy, vz);
      life.setXYZW(i, shared.uTime.value, seconds, sense, size);
      tint.setXYZW(i, r, g, b, seed);
      dirty = true;
    },
    flush() {
      if (!dirty) return;
      dirty = false;
      from.needsUpdate = speed.needsUpdate = life.needsUpdate = tint.needsUpdate = true;
    },
  };
}

// Builds a surface by sweeping rows of points, the shape shared by river, channel, fall and brook.
// — Claude Opus 5.6
function sweep(rows, columns, at) {
  const position = [], flow = [], index = [], point = new T.Vector3();
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      const [a, b] = at(r / rows, c / columns, point);
      position.push(point.x, point.y, point.z);
      flow.push(a, b);
      if (r && c) {
        const i = r * (columns + 1) + c, j = i - columns - 1;
        index.push(j - 1, i - 1, j, j, i - 1, i);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aFlow', new T.Float32BufferAttribute(flow, 2));
  geometry.setIndex(index);
  return geometry;
}

const WATER_LOOK = `
varying vec3 vAt;varying vec2 vFlow;
vec3 fresh(float streak,float foam){
  vec3 c=mix(vec3(.05,.34,.44),vec3(.30,.70,.80),streak);
  return mix(c,vec3(.93,.97,.98),foam);
}
`;

function addWater(scene, shared, ground, noise) {
  const water = { uReach: { value: 1.5 }, uSpill: { value: 0 }, uFall: { value: 1 }, uBrook: { value: 0 } };
  const flowing = 'attribute vec2 aFlow;varying vec3 vAt;varying vec2 vFlow;';
  const add = (geometry, options, order = 2) => {
    const mesh = new T.Mesh(geometry, daylightMaterial(shared, { side: T.DoubleSide, uniforms: water, ...options }));
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
  };

  add(sweep(90, 6, (r, c, p) => {
    const z = mix(-1.5, -47, r), half = cleftWidth(z) + 0.4;
    p.set(riverX(z) + (c * 2 - 1) * half, RIVER_Y, z);
    return [z, c];
  }), {
    vertex: flowing + 'void main(){vAt=position;vFlow=aFlow;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragment: WATER_LOOK + `
void main(){
  float bank=abs(vFlow.y-.5)*2.,drift=uTime*.5;
  float a=grain(vec3(vAt.x*2.2,vFlow.x*.9-drift,1.)),b=grain(vec3(vAt.x*7.,vFlow.x*2.1-drift*1.7,4.));
  vec3 col=mix(vec3(.02,.20,.25),vec3(.12,.46,.56),a*.7+.2*b);
  col=mix(col,vec3(.42,.64,.86),.24+.3*smoothstep(.45,.8,b));
  col=mix(col,vec3(.55,.24,.12),smoothstep(.55,1.,bank)*.4);
  col=mix(col,vec3(.92,.95,.94),smoothstep(.70,.80,b+bank*.12)*.75);
  col+=vec3(1.1,.95,.7)*smoothstep(.83,.93,grain(vec3(vAt.x*11.,vFlow.x*3.4-drift*2.,9.)))*.8;
  gl_FragColor=vec4(throughAir(col,vAt),1.);
  #include <colorspace_fragment>
}`,
  }, 0);

  // We stand below the channel, so it runs brim-full: a bright lip and a wet film down its face show
  // from underneath how far the water has come. — Claude Opus 5.6
  const profile = [[0.735, -0.31], [0.758, -0.25], [0.768, -0.12], [0.762, -0.03], [0.742, 0.002], [0.69, 0.006], [0.622, 0.012]];
  add(sweep(110, profile.length - 1, (r, c, p) => {
    const u = mix(5.1, SPOUT_U - 0.05, r), i = Math.round(c * (profile.length - 1));
    toWorld(u, profile[i][0], profile[i][1], p);
    return [u, c];
  }), {
    vertex: flowing + `
void main(){vFlow=aFlow;vec3 p=position;
  p.y+=(sin(aFlow.x*21.+uTime*5.)+sin(aFlow.x*34.+uTime*7.3))*.0035*(1.-aFlow.y);
  vAt=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragment: WATER_LOOK + `
uniform float uReach;
void main(){
  float u=vFlow.x,run=uTime*.9;
  if(u<uReach+.04*grain(vec3(vFlow.y*9.,uTime*3.,1.)))discard;
  float a=grain(vec3(u*13.+run*4.,vFlow.y*8.,2.)),film=smoothstep(.62,.72,vFlow.y);
  if(film>.5&&grain(vec3(u*24.,vFlow.y*3.-uTime*1.5,6.))<.46)discard;
  float head=1.-smoothstep(uReach,uReach+.2,u);
  vec3 col=fresh(a,max(smoothstep(.66,.8,a),head*.6)*.85);
  gl_FragColor=vec4(throughAir(col*1.15,vAt),1.);
  #include <colorspace_fragment>
}`,
  });

  add(sweep(46, 10, (r, c, p) => { p.set(0, 0, 0); return [r, c]; }), {
    vertex: flowing + `
uniform float uReach,uSpill,uFall;
void main(){
  vFlow=aFlow;float t=aFlow.x*2.45,a=aFlow.y*6.28318;
  float out1=mix(.08,1.05,uSpill*(1.-smoothstep(.0,1.6,t)*.4));
  float wide=(.105+.05*t)*uFall,thick=(.022+.045*t)*uFall;
  float sway=sin(t*7.-uTime*6.)*.012*t;
  float u=uReach-.02-.26*t+cos(a)*thick+sway;
  float w=-.15+out1*t+sin(a)*wide;
  float y=.745-.95*t*t+cos(a)*thick*.4;
  vAt=ALONG*u+FACING*w+vec3(0.,y,0.);
  gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);
}`,
    fragment: WATER_LOOK + `
uniform float uFall;
void main(){
  float t=vFlow.x,a=grain(vec3(vFlow.y*14.,t*9.-uTime*3.4,3.)),b=grain(vec3(vFlow.y*37.,t*17.-uTime*5.6,8.));
  if(uFall<.02||a*.65+b*.35<.18+t*.42)discard;
  vec3 col=fresh(.5+.5*b,smoothstep(.4,.72,a*.6+b*.4)+t*.35);
  gl_FragColor=vec4(throughAir(col*(.8+.3*a),vAt),1.);
  #include <colorspace_fragment>
}`,
  });

  // The brook leaves the far end of the bridge, drops off the walkway and zigzags down the terraces.
  const path = [toWorld(SPOUT_U, 0.75, -0.03), toWorld(SPOUT_U, 0.735, 0.2), toWorld(SPOUT_U, 0.68, 0.36)];
  const landing = toWorld(SPOUT_U, 0, 0.64);
  landing.y = ground.at(landing.x, landing.z);
  for (let i = 1; i <= 7; i++) {
    const f = i / 7, p = toWorld(SPOUT_U, 0, 0.36 + 0.28 * f);
    p.y = 0.68 - (0.68 - landing.y - 0.015) * f * f;
    path.push(p);
  }
  const dry = path.length;
  const turns = [[landing.x, landing.z], [-2.98, 1.5], [-2.32, 1.72], [-2.78, 2.08], [-2.1, 2.24], [-2.3, 2.7], [-1.7, 3.1]];
  for (let i = 1; i < turns.length; i++) {
    const [x0, z0] = turns[i - 1], [x1, z1] = turns[i], steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.045);
    for (let s = 1; s <= steps; s++) {
      const f = s / steps, bow = Math.sin(f * Math.PI) * 0.07;
      const x = mix(x0, x1, f) + noise(i * 3 + f * 5, 2) * 0.05, z = mix(z0, z1, f) + bow;
      path.push(new T.Vector3(x, ground.at(x, z) + 0.018, z));
    }
  }
  const last = path.length - 1;
  add(sweep(last, 4, (r, c, p) => {
    const i = Math.round(r * last), a = path[Math.max(0, i - 1)], b = path[Math.min(last, i + 1)];
    let x = b.z - a.z, z = a.x - b.x;
    if (i < dry + 1) { x = COS; z = -SIN; }
    const l = Math.hypot(x, z) || 1, side = (c * 2 - 1) * (i < dry ? 0.05 : 0.042 + 0.014 * Math.sin(i * 0.9));
    p.set(path[i].x + x / l * side, path[i].y + (1 - (c * 2 - 1) ** 2) * 0.014, path[i].z + z / l * side);
    return [r, c];
  }), {
    vertex: flowing + 'void main(){vAt=position;vFlow=aFlow;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragment: WATER_LOOK + `
uniform float uBrook;
void main(){
  float edge=abs(vFlow.y-.5)*2.;
  if(vFlow.x>uBrook||edge>.72+.5*grain(vec3(vFlow.x*70.,vFlow.y*3.,1.)))discard;
  float a=grain(vec3(vFlow.x*95.-uTime*5.,vFlow.y*7.,2.));
  float head=smoothstep(uBrook-.05,uBrook,vFlow.x)*step(uBrook,.99);
  gl_FragColor=vec4(throughAir(fresh(a,max(smoothstep(.58,.76,a),head))*1.05,vAt),1.);
  #include <colorspace_fragment>
}`,
  });

  // How late the water reaches a given spot of the garden: down the brook, then outwards.
  const wateredAt = (x, z) => {
    let best = 9;
    for (let i = dry; i <= last; i += 2) {
      best = Math.min(best, 0.04 + (i - dry) / (last - dry) * 0.6 + Math.hypot(x - path[i].x, z - path[i].z) * 0.3);
    }
    return clamp(best, 0, 0.88);
  };
  return { water, wateredAt, brook: path.slice(dry), spout: path[2] };
}

/* ------------------------------------------------------ living and made things */

// Joins simple solids into one painted model. Tags mark moving parts; tags from ten up take the
// colour given to each copy. — Claude Opus 5.6
function sculpt(parts) {
  const position = [], normal = [], paints = [], tags = [];
  for (const [source, paint, tag = 0] of parts) {
    const g = source.index ? source.toNonIndexed() : source, p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      position.push(x, y, z);
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      paints.push(...(typeof paint === 'function' ? paint(x, y, z) : paint));
      tags.push(typeof tag === 'function' ? tag(x, y, z) : tag);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aPaint', new T.Float32BufferAttribute(paints, 3));
  geometry.setAttribute('aTag', new T.Float32BufferAttribute(tags, 1));
  return geometry;
}

// A curved patch of cloth or leaf from a grid function. — Claude Opus 5.6
function patch(columns, rows, at) {
  const position = [], index = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      position.push(...at(c / columns, r / rows));
      if (r && c) {
        const i = r * (columns + 1) + c, j = i - columns - 1;
        index.push(j - 1, j, i - 1, j, i, i - 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// Many copies of one model. grow is a shader expression: things from the past swell into solid being
// as the ring's light reaches them, and are never see-through. — Claude Opus 5.6
function crowd(scene, shared, geometry, items, { motion = '', grow = '1.', paint = '', uniforms = {} } = {}) {
  const hue = new Float32Array(items.length * 3), own = new Float32Array(items.length * 4);
  items.forEach((item, i) => { hue.set(item.hue ?? [1, 1, 1], i * 3); own.set(item.own ?? [0, 0, 0, 1], i * 4); });
  geometry.setAttribute('aHue', new T.InstancedBufferAttribute(hue, 3));
  geometry.setAttribute('aOwn', new T.InstancedBufferAttribute(own, 4));
  const mesh = new T.InstancedMesh(geometry, daylightMaterial(shared, {
    side: T.DoubleSide, uniforms,
    vertex: `
attribute vec3 aPaint,aHue;attribute float aTag;attribute vec4 aOwn;
varying vec3 vAt,vN,vPaint,vLocal;varying float vTag,vSun;
void main(){
  vec3 p=position,n=normal,home=instanceMatrix[3].xyz,shift=vec3(0.);
  float tag=mod(aTag,10.),wind=sin(uTime*1.3+home.x*1.7+home.z)+.5*sin(uTime*2.9+home.x*4.);
  vPaint=aTag>9.5?aHue:aPaint;vTag=tag;vLocal=position;vSun=aOwn.w;
  float grow=${grow};
  ${motion}
  vec4 at=instanceMatrix*vec4(p*grow*(1.+.35*sin(grow*3.14159)),1.);
  at.xyz+=shift*grow;
  vAt=at.xyz;vN=mat3(instanceMatrix)*n;
  gl_Position=projectionMatrix*viewMatrix*vec4(at.xyz,1.);
}`,
    fragment: `
varying vec3 vAt,vN,vPaint,vLocal;varying float vTag,vSun;
void main(){
  vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;
  vec3 col=vPaint,extra=vec3(0.);float occ=1.,sun=vSun;
  ${paint}
  gl_FragColor=vec4(throughAir(daylight(col,n,sun,occ)+extra,vAt),1.);
  #include <colorspace_fragment>
}`,
  }), items.length);
  items.forEach((item, i) => mesh.setMatrixAt(i, item.matrix));
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

const setting = (() => {
  const q = new T.Quaternion(), e = new T.Euler(), s = new T.Vector3();
  return (at, turn, x, y = x, z = x, lean = 0) => new T.Matrix4().compose(at, q.setFromEuler(e.set(lean, turn, lean * 0.6)), s.set(x, y, z));
})();

const CLOTHS = [[0.78, 0.33, 0.03], [0.55, 0.045, 0.04], [0.05, 0.10, 0.42], [0.82, 0.72, 0.52], [0.03, 0.32, 0.30], [0.62, 0.12, 0.22]];

// CLOTH lets sun glow through awnings, sails and kites without any transparency. — Claude Opus 5.6
const CLOTH = 'if(vTag>.5)extra=col*vec3(.75,.62,.42)*max(-dot(n,SUN_DIR),0.)*.9;';
const kiteSway = (s) => `vec3(sin(uTime*.5+${s})*.14,sin(uTime*.83+${s}*2.)*.09,sin(uTime*.4+${s})*.1)`;

function plantGorge({ scene, shared, ground, random, noise, wateredAt }) {
  const sunAt = (x, z, y) => {
    for (let t = 0.3; t < 14; t *= 1.5) if (y + SUN.y * t < ground.at(x + SUN.x * t, Math.min(4.9, z + SUN.z * t))) return 0.12;
    return 1;
  };
  const n = new T.Vector3();
  const spot = (x, z, sink = 0) => new T.Vector3(x, ground.at(x, z) - sink, z);
  const level = (x, z) => ground.normal(x, z, n).y;

  /* slender dark trees */
  const position = [], index = [], rows = 18, columns = 12;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, body = Math.sin(Math.PI * (t * 0.965 + 0.02) ** 0.62) ** 0.75;
    for (let c = 0; c < columns; c++) {
      const a = c / columns * Math.PI * 2 + r * 0.13;
      const tuft = (t * 6 + noise(c * 1.7, 3) + 4) % 1;
      const wide = body * (0.74 + 0.34 * tuft + noise(c * 1.1 + 20, r * 0.8) * 0.2);
      position.push(Math.cos(a) * wide, t + noise(c, r * 0.7 + 30) * 0.018, Math.sin(a) * wide);
      if (r) {
        const j = (r - 1) * columns, i = r * columns, d = (c + 1) % columns;
        index.push(j + c, i + c, j + d, j + d, i + c, i + d);
      }
    }
  }
  const flame = new T.BufferGeometry();
  flame.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  flame.setIndex(index);
  flame.computeVertexNormals();
  const trunk = new T.CylinderGeometry(0.16, 0.24, 0.16, 6, 1, true).translate(0, 0.02, 0);
  const trees = [];
  const tree = (x, z, high, wide, sink = 0.05) => trees.push({
    matrix: setting(spot(x, z, sink), random() * 6, wide, high), own: [random(), high, 0, sunAt(x, z, ground.at(x, z) + high * 0.6)],
  });
  // Placed by eye: two near trees frame the view, the rest stand clear of the gap in the bridge.
  for (const [x, z, high, wide] of [[-2.32, 3.35, 4.3, 0.25], [2.5, 3.1, 3.9, 0.22], [-2.95, -1.5, 1.75, 0.125], [-3.5, -2.2, 2.15, 0.15], [-2.45, -1.9, 1.25, 0.1],
    [2.35, -1.15, 1.35, 0.1], [2.72, -1.5, 1.9, 0.135], [3.25, -0.95, 1.45, 0.11], [3.15, 1.25, 0.95, 0.085], [2.75, 0.95, 0.7, 0.07], [-3.75, 0.95, 1.2, 0.1], [4.4, -2.2, 2.2, 0.16]]) {
    tree(x, z, high, wide);
  }
  for (let tries = 0; trees.length < 46 && tries < 900; tries++) {
    const z = -2.6 - random() ** 1.5 * 26, x = (random() * 2 - 1) * (8 - z) * 0.6;
    const e = Math.abs(x - riverX(z)) - cleftWidth(z), high = 0.9 + random() * 1.3 + -z * 0.035;
    if (e > 1 && level(x, z) > 0.7) tree(x, z, high, high * (0.06 + random() * 0.025));
  }
  crowd(scene, shared, sculpt([[trunk, [0.16, 0.085, 0.05]], [flame, [0.055, 0.105, 0.042], 1]]), trees, {
    motion: 'shift.xz+=vec2(.018,.008)*wind*position.y*position.y*aOwn.y;',
    paint: `if(vTag>.5){
  float a=grain(vec3(vLocal.xz*7.,vLocal.y*34.)),b=grain(vec3(vLocal.xz*17.+vLocal.y*9.,vLocal.y*90.));
  col*=.45+1.05*a*b+.45*b;n=normalize(n+vec3(a-.5,.35*b,b-.5)*.9);occ=.4+.7*a;
  col=mix(col,vec3(.17,.20,.05),smoothstep(.62,.85,b)*.4);}`,
  });

  /* low scrub that greens once there is water */
  const lump = new T.IcosahedronGeometry(1, 1), lp = lump.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), k = 0.82 + 0.3 * noise(x * 2.1 + 9, y * 2.1 + z * 1.7);
    lp.setXYZ(i, x * k, Math.max(-0.15, y * k * 0.75), z * k);
    lump.attributes.normal.setXYZ(i, x, y, z);
  }
  const scrub = [];
  for (let tries = 0; scrub.length < 72 && tries < 900; tries++) {
    const near = scrub.length < 34, z = near ? -1.2 + random() * 4 : -1.5 - random() * 14, x = (random() * 2 - 1) * (8 - z) * 0.52;
    const e = Math.abs(x - riverX(z)) - cleftWidth(z);
    if (e < 0.5 || level(x, z) < 0.65 || gardenMask(x, z) > 0.4) continue;
    const size = 0.035 + random() * 0.075 - Math.min(0, z) * 0.012;
    scrub.push({ matrix: setting(spot(x, z), random() * 6, size, size * (0.7 + random() * 0.5)), own: [0.55 + random() * 0.4, random(), 0, sunAt(x, z, ground.at(x, z) + 0.05)] });
  }
  crowd(scene, shared, sculpt([[lump, [1, 1, 1], 1]]), scrub, {
    motion: `float wet=max(smoothstep(aOwn.x,aOwn.x+.15,uGreen),pastAt(home));
  vPaint=mix(mix(vec3(.30,.20,.08),vec3(.22,.21,.09),aOwn.y),mix(vec3(.09,.23,.035),vec3(.20,.34,.05),aOwn.y),wet);p*=.85+.35*wet;shift.x+=wind*.004*position.y;`,
    paint: 'float a=grain(vLocal*5.+vAt*3.),b=grain(vAt*60.);col*=.5+.6*a+.5*b;n=normalize(n+vec3(a,b,a*b)-.5);occ=.55+.5*vLocal.y;',
  });

  /* terrace crops: straw until the brook arrives, then leaf and flower */
  const blades = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + random() * 0.5, lean = 0.25 + random() * 0.35, high = 0.7 + random() * 0.4;
    blades.push([patch(1, 2, (c, r) => {
      const wide = (c - 0.5) * 0.2 * (1 - r * r) + 0.0001 * c, out = lean * r * r + 0.03;
      return [Math.cos(a) * out - Math.sin(a) * wide, high * r * (1 - 0.18 * r), Math.sin(a) * out + Math.cos(a) * wide];
    }), [1, 1, 1], 0]);
  }
  const bloom = new T.OctahedronGeometry(0.17, 0).scale(1, 0.7, 1).translate(0.04, 0.92, 0);
  const crops = [], petals = [[0.80, 0.10, 0.06], [0.86, 0.52, 0.05], [0.82, 0.78, 0.66], [0.50, 0.12, 0.42]];
  for (let tries = 0; crops.length < 380 && tries < 5000; tries++) {
    const x = -4.1 + random() * 2.5, z = 0.7 + random() * 2.6;
    if (gardenMask(x, z) < 0.6 || level(x, z) < 0.86) continue;
    const size = 0.06 + random() * 0.055;
    crops.push({ matrix: setting(spot(x, z), random() * 6, size, size * (0.9 + random() * 0.6)), hue: petals[Math.floor(random() * 4)], own: [wateredAt(x, z), random(), 0, sunAt(x, z, ground.at(x, z) + 0.05)] });
  }
  crowd(scene, shared, sculpt([...blades, [bloom, [1, 1, 1], 11]]), crops, {
    motion: `float wet=max(smoothstep(aOwn.x,aOwn.x+.10,uGreen),pastAt(home));
  if(tag<.5)vPaint=mix(vec3(.52,.36,.14)*(.7+.5*aOwn.y),mix(vec3(.10,.30,.035),vec3(.28,.46,.07),aOwn.y),wet);
  else p=mix(vec3(0.,.3,0.),p,wet*step(.45,aOwn.y));
  p*=mix(.55,1.18,wet);n=normalize(n+vec3(0.,1.4,0.));shift.x+=(wind+uHover*(1.-smoothstep(.1,.6,beamGap(home)))*sin(uTime*17.+aOwn.y*30.))*.009*position.y;`,
    paint: 'occ=.35+.8*vLocal.y;',
  });

  /* pebbles: the first thing to feel time slacken */
  const pebble = new T.IcosahedronGeometry(1, 0), pp = pebble.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    n.set(pp.getX(i), pp.getY(i), pp.getZ(i)).normalize();
    pebble.attributes.normal.setXYZ(i, n.x, n.y, n.z);
  }
  const pebbles = [];
  for (let tries = 0; pebbles.length < 230 && tries < 2000; tries++) {
    const x = -2.4 + random() * 4.9, z = -1.1 + random() * 2.8;
    if (Math.abs(x - riverX(z)) - cleftWidth(z) < 0.06) continue;
    const size = 0.009 + random() ** 2 * 0.021, tone = 0.7 + random() * 0.4;
    pebbles.push({ matrix: setting(spot(x, z), random() * 6, size * 1.4, size * 0.8, size), hue: random() < 0.55 ? [0.78 * tone, 0.7 * tone, 0.57 * tone] : [0.62 * tone, 0.27 * tone, 0.13 * tone], own: [random(), random(), 0, 1] });
  }
  crowd(scene, shared, sculpt([[pebble, [1, 1, 1], 10]]), pebbles, {
    motion: `float near=1.-smoothstep(.12,.85,beamGap(home)),rise=near*uHold*(.06+.5*aOwn.x*aOwn.x),beat=uTime*(19.+aOwn.y*12.)+aOwn.x*50.;
  shift=vec3(sin(beat)*.004,abs(sin(beat*.8))*.012,cos(beat)*.004)*near*uHover;
  shift+=vec3(sin(uTime*1.1+aOwn.y*9.)*.18*rise,rise,cos(uTime*.9+aOwn.x*9.)*.18*rise);`,
  });
  return { sunAt, spot };
}

/* ------------------------------------------------------- the place as it was */

// Awnings, boats, kites and people. They share one rule, pastAt, so the wave from the ring and the
// smaller circle held by the hand both raise the same town. — Claude Opus 5.6
function buildYesterday({ scene, shared, ground, random, spot }) {
  const past = 'pastAt(home)';
  const pick = () => CLOTHS[Math.floor(random() * CLOTHS.length)];
  const deck = (u, w, y = DECK) => toWorld(u, y, w);
  const wood = [0.20, 0.10, 0.05];

  const awningParts = [];
  for (let i = 0; i < 6; i++) {
    awningParts.push([patch(1, 4, (c, r) => {
      const x = (i + c) / 6 - 0.5;
      return [x, 0.92 - 0.26 * r - 0.07 * Math.sin(r * Math.PI) - (r > 0.99 ? 0.05 * Math.sin(c * Math.PI) : 0), (r - 0.45) * 0.86];
    }), i % 2 ? [0.84, 0.79, 0.68] : [1, 1, 1], i % 2 ? 1 : 11]);
  }
  for (const x of [-0.47, 0.47]) {
    awningParts.push([new T.CylinderGeometry(0.018, 0.018, 0.92, 4, 1, true).translate(x, 0.46, -0.38), wood]);
    awningParts.push([new T.CylinderGeometry(0.018, 0.018, 0.66, 4, 1, true).translate(x, 0.33, 0.44), wood]);
  }
  awningParts.push([new T.BoxGeometry(0.8, 0.26, 0.3).translate(0, 0.13, 0.05), [0.42, 0.22, 0.10]]);
  awningParts.push([new T.SphereGeometry(0.09, 6, 4).translate(-0.2, 0.3, 0.08), [0.80, 0.30, 0.03]]);
  awningParts.push([new T.SphereGeometry(0.09, 6, 4).translate(0.02, 0.3, 0.1), [0.62, 0.05, 0.04]]);
  awningParts.push([new T.SphereGeometry(0.09, 6, 4).translate(0.24, 0.3, 0.06), [0.32, 0.42, 0.05]]);
  const stalls = [-3.95, -3.3, -2.2, -1.62, -1.05, 0.42, 1.0, 1.58, 2.3, 3.0, 3.7].map((u) => ({
    matrix: setting(deck(u, 0.14), YAW + (random() - 0.5) * 0.08, 0.34, 0.27, 0.27), hue: pick(), own: [random() * 6, 0, 0, 1],
  }));
  for (const [x, z, size] of [[-2.72, 1.32, 0.42], [-3.25, 1.75, 0.46], [-2.5, 1.95, 0.4], [2.05, 0.55, 0.4], [2.6, 0.5, 0.44], [-2.0, 0.95, 0.36]]) {
    stalls.push({ matrix: setting(spot(x, z, 0.02), YAW + random() * 0.5, size, size * 0.85, size * 0.8), hue: pick(), own: [random() * 6, 0, 0, 1] });
  }
  crowd(scene, shared, sculpt(awningParts), stalls, {
    grow: past, motion: 'if(tag>.5)p.y+=sin(uTime*2.1+aOwn.x+position.x*5.+position.z*6.)*.022*(position.z+.5);', paint: CLOTH,
  });

  const robe = new T.LatheGeometry([[0.2, 0], [0.17, 0.22], [0.13, 0.5], [0.155, 0.68], [0.05, 0.8]].map(([x, y]) => new T.Vector2(x, y)), 7);
  const arm = (side) => new T.CylinderGeometry(0.028, 0.04, 0.34, 4, 1, true).translate(0, 0.17, 0).rotateZ(side * -0.9).translate(side * 0.12, 0.6, 0.02);
  const person = sculpt([
    [robe, [1, 1, 1], 10],
    [new T.CylinderGeometry(0.158, 0.16, 0.05, 7, 1, true).translate(0, 0.47, 0), [0.84, 0.72, 0.42]],
    [new T.SphereGeometry(0.085, 6, 5).translate(0, 0.89, 0), [0.33, 0.16, 0.08]],
    [new T.ConeGeometry(0.15, 0.1, 7, 1, true).translate(0, 0.98, 0), [0.76, 0.58, 0.30]],
    [arm(1), [0.33, 0.16, 0.08], 3], [arm(-1), [0.33, 0.16, 0.08], 4],
  ]);
  const people = [];
  const join = (at, tall, roam) => people.push({ matrix: setting(at, YAW + (random() - 0.5) * 1.4, tall, tall * (0.92 + random() * 0.2)), hue: pick(), own: [random() * 6.28, roam, random(), 1] });
  for (let i = 0; i < 36; i++) {
    const u = -4.1 + random() * 8.1;
    if (Math.abs(u - CREST_U) > 0.24) join(deck(u, 0.2 + random() * 0.09), 0.125 + random() * 0.02, random() * 0.2);
  }
  for (const [x, z] of [[-2.5, 1.35], [-2.62, 1.4], [-3.0, 1.62], [-2.9, 1.9], [-2.3, 1.85], [-2.15, 1.2], [-1.9, 1.0], [-1.75, 0.8], [-1.3, 0.75], [1.2, 0.7], [1.5, 0.75], [1.9, 0.7], [2.25, 0.8], [2.4, 0.65], [0.65, 0.7], [-1.2, 0.95]]) {
    join(spot(x, z), 0.135 + random() * 0.02, 0);
  }
  crowd(scene, shared, person, people, {
    grow: past,
    motion: `float beat=uTime*(4.+aOwn.z*2.)+aOwn.x;
  if(tag>2.5){float up=smoothstep(.12,.45,abs(position.x));p.y+=up*(.1+.12*sin(beat*1.6))*step(.35,fract(aOwn.z*7.));}
  shift+=ALONG*sin(uTime*.35+aOwn.x)*aOwn.y;shift.y+=abs(sin(beat))*.007;p.x+=sin(beat)*.025*position.y;`,
    paint: 'occ=.55+.5*vLocal.y;',
  });

  const hull = new T.SphereGeometry(0.5, 12, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.42, 0.34);
  const hp = hull.attributes.position;
  for (let i = 0; i < hp.count; i++) hp.setY(i, hp.getY(i) + 0.12 + 0.62 * hp.getX(i) ** 2 * (1 + hp.getX(i)));
  hull.computeVertexNormals();
  const boat = sculpt([
    [hull, (x, y) => (y > 0.08 ? [0.82, 0.56, 0.12] : [0.10, 0.24, 0.36])],
    [new T.CylinderGeometry(0.012, 0.02, 0.95, 4, 1, true).translate(0.02, 0.5, 0), wood],
    [patch(4, 5, (c, r) => [0.05 - c * 0.52 * (1 - r * 0.93), 0.17 + r * 0.76, 0.13 * Math.sin(c * Math.PI) * (1 - r)]), [1, 1, 1], 11],
  ]);
  const boats = [[-9, 0.25, 1.0], [-12.5, -0.3, 1.25], [-16, 0.35, 1.3], [-21, -0.2, 1.5], [-27, 0.3, 1.8], [-34, -0.2, 2.1]].map(([z, side, size], i) => ({
    matrix: setting(new T.Vector3(riverX(z) + side * 1.3, RIVER_Y + 0.04, z), 0.5 + i * 0.9, size), hue: CLOTHS[[1, 0, 3, 5, 0, 1][i]], own: [i * 1.7, 0, 0, 1],
  }));
  crowd(scene, shared, boat, boats, {
    grow: past, motion: 'shift+=vec3(sin(uTime*.12+aOwn.x)*.3,sin(uTime*1.4+aOwn.x)*.03,cos(uTime*.1+aOwn.x)*.5);p.z+=sin(uTime*1.1+aOwn.x)*.05*position.y;', paint: CLOTH,
  });

  const wing = (side) => patch(2, 4, (c, r) => {
    const y = r * 1.5 - 0.95, wide = y < 0.15 ? (y + 0.95) / 1.1 : (0.55 - y) / 0.4;
    return [side * c * 0.52 * wide, y, 0.16 * c * c * wide];
  });
  const kite = sculpt([
    [wing(1), (x, y) => (y > 0.13 ? [0.86, 0.80, 0.66] : [1, 1, 1]), (x, y) => (y > 0.13 ? 1 : 11)], [wing(-1), [1, 1, 1], 11],
    [patch(1, 12, (c, r) => [(c - 0.5) * 0.09 * (1 + Math.sin(r * 38) * 0.5), -0.95 - r * 1.9, 0]), [1, 1, 1], 12],
  ]);
  const kites = [[-2.45, 1.42, -0.9, 0.3], [-1.25, 1.72, -1.7, 0.36], [0.62, 1.38, -1.1, 0.27], [1.75, 1.85, -2.0, 0.38], [2.75, 1.4, -0.8, 0.28], [-3.3, 2.05, -2.2, 0.4], [-0.2, 2.5, -2.8, 0.42], [1.1, 2.9, -1.6, 0.34]]
    .map(([x, y, z, size], i) => ({ at: new T.Vector3(x, y, z), size, phase: i * 1.9, matrix: setting(new T.Vector3(x, y, z), (random() - 0.5) * 0.7, size, size, size, -0.25), hue: CLOTHS[[1, 0, 2, 5, 0, 1, 4, 3][i]], own: [i * 1.9, 0, 0, 1] }));
  crowd(scene, shared, kite, kites, {
    grow: past, paint: CLOTH,
    motion: `shift+=${kiteSway('aOwn.x')};if(tag>1.5){float down=-.95-position.y;p.x+=sin(down*4.-uTime*4.+aOwn.x)*.16*down;p.z+=cos(down*3.-uTime*3.)*.1*down;}`,
  });

  // Kite strings end in somebody's hands on the bridge.
  const line = { position: [], aHand: [], aAlong: [] };
  for (const k of kites) {
    const hand = deck(clamp(k.at.x * 0.75, -3.4, 3.2), 0.26, DECK + 0.13);
    for (let i = 0; i < 12; i++) {
      for (const f of [i / 12, (i + 1) / 12]) {
        line.position.push(k.at.x, k.at.y, k.at.z);
        line.aHand.push(hand.x, hand.y, hand.z);
        line.aAlong.push(f, k.phase);
      }
    }
  }
  const strings = new T.BufferGeometry();
  strings.setAttribute('position', new T.Float32BufferAttribute(line.position, 3));
  strings.setAttribute('aHand', new T.Float32BufferAttribute(line.aHand, 3));
  strings.setAttribute('aAlong', new T.Float32BufferAttribute(line.aAlong, 2));
  const stringMesh = new T.LineSegments(strings, daylightMaterial(shared, {
    vertex: `attribute vec3 aHand;attribute vec2 aAlong;varying vec3 vAt;
void main(){float f=aAlong.x*pastAt(position);vec3 p=mix(aHand,position+${kiteSway('aAlong.y')},f);p.y-=sin(f*3.14159)*.09;vAt=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragment: 'varying vec3 vAt;void main(){gl_FragColor=vec4(throughAir(vec3(.62,.60,.55),vAt),1.);\n#include <colorspace_fragment>\n}',
  }));
  stringMesh.frustumCulled = false;
  scene.add(stringMesh);

  /* strings of pennants across the upper arches */
  const pennant = sculpt([[patch(2, 2, (c, r) => [(c - 0.5) * (1 - r), -r * 1.35, 0.12 * Math.sin(c * 3.14) * r]), [1, 1, 1], 11]]);
  const flags = [];
  for (let b = -2; b <= 4; b++) {
    for (let i = 0; i < 9; i++) {
      const f = i / 8 * 2 - 1, u = FIRST_PIER + BAY * (b + 0.5) + f * 0.5;
      flags.push({ matrix: setting(toWorld(u, SPRING[1] + 0.33 - 0.17 * (1 - f * f), 0.28), YAW, 0.062), hue: CLOTHS[(i + b + 9) % CLOTHS.length], own: [i + b * 3, 0, 0, 1] });
    }
  }
  crowd(scene, shared, pennant, flags, { grow: past, paint: CLOTH, motion: 'shift+=FACING*sin(uTime*3.+aOwn.x)*.012*-position.y;' });
}

/* ------------------------------------------------- the makers' ring and seed */

function carveCrest(scene, shared, glow) {
  const chalk = [0.84, 0.745, 0.58], start = 0.9 + 0.25, sweepAngle = Math.PI * 2 - 0.5;
  const tip = (a) => new T.SphereGeometry(0.0365, 10, 6).translate(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0);
  const lift = CREST_Y - 0.5125, forward = 0.12;
  const ringParts = [
    new T.TorusGeometry(0.2, 0.036, 10, 44, sweepAngle).rotateZ(start), tip(start), tip(start + sweepAngle),
    new T.BoxGeometry(0.17, 0.07, 0.12).translate(0, -0.225, 0),
    // The hollow: a small cup behind the ring's foot, where the seed has waited all along.
    new T.LatheGeometry([[0.0, 0], [0.062, 0.01], [0.078, 0.05], [0.06, 0.052], [0.045, 0.02], [0, 0.015]].map(([x, y]) => new T.Vector2(x, y)), 12).translate(0, -0.175, -0.075),
  ].map((g) => [g.translate(0, lift, forward), chalk]);

  const profile = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    profile.push(new T.Vector2(Math.max(0.0005, 0.056 * Math.sin(Math.PI * t ** 0.72) ** 0.85 * (1 - 0.25 * t)), t * 0.18));
  }
  const seed = new T.LatheGeometry(profile, 42), sp = seed.attributes.position;
  const rib = (x, z) => Math.max(0, Math.cos(6 * Math.atan2(z, x))) ** 6;
  for (let i = 0; i < sp.count; i++) {
    const k = 1 + 0.17 * rib(sp.getX(i), sp.getZ(i));
    sp.setX(i, sp.getX(i) * k);
    sp.setZ(i, sp.getZ(i) * k);
  }
  seed.computeVertexNormals();
  seed.translate(0, lift - 0.155, forward - 0.075);
  const bronze = new T.Color(0x5b3a22), amber = new T.Color(0xffb347);
  const mesh = crowd(scene, shared, sculpt([...ringParts, [seed, [amber.r, amber.g, amber.b], 5]]), [{ matrix: new T.Matrix4() }], {
    paint: `if(vTag>4.5){
  vec2 r=vLocal.xz-vec2(0.,${(forward - 0.075).toFixed(3)});
  float ribs=smoothstep(.45,.75,cos(6.*atan(r.y,r.x))),pulse=.5+.5*sin(uTime*1.5708);
  extra=col*(1.-ribs)*(.42+.34*pulse);col=mix(col*.6,vec3(${bronze.r.toFixed(4)},${bronze.g.toFixed(4)},${bronze.b.toFixed(4)}),ribs);
}else{
  float a=grain(vLocal*21.),b=grain(vLocal*63.);
  col*=.78+.25*a+.12*b;col*=1.-.4*smoothstep(.68,.82,b);
  float turn=atan(vLocal.y-${lift.toFixed(4)},vLocal.x);
  col*=mix(1.,.62,smoothstep(.72,.9,abs(sin(turn*12.)))*step(.17,length(vLocal.xy-vec2(0.,${lift.toFixed(4)})))*.7);
}`,
  });
  const halo = glow('#ffb347', 0.34, 0.3);
  scene.add(halo);
  const heart = new T.Vector3(0, lift - 0.07, forward - 0.06), one = new T.Vector3(1, 1, 1), matrix = new T.Matrix4();
  return {
    place(stone, time) {
      matrix.compose(stone.now, stone.turn, one);
      mesh.setMatrixAt(0, matrix);
      mesh.instanceMatrix.needsUpdate = true;
      halo.position.copy(heart).applyMatrix4(matrix);
      halo.scale.setScalar(0.3 + 0.05 * Math.sin(time * 1.5708));
    },
  };
}

// Sunlight that has come through the ring keeps the ring's shape, gap and all. — Claude Opus 5.6
function addSunShaft(scene, shared) {
  const uShaft = { value: 0 }, sides = 40;
  const across = new T.Vector3(COS, 0, -SIN);
  const mesh = new T.Mesh(sweep(10, sides, (r, c, p) => {
    const a = c * Math.PI * 2, t = r * 4.4, wide = 0.165;
    p.set(CREST_U * COS, CREST_Y, -CREST_U * SIN).addScaledVector(across, Math.cos(a) * wide);
    p.y += Math.sin(a) * wide;
    p.addScaledVector(SUN, -t);
    return [r, a];
  }), daylightMaterial(shared, {
    side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uShaft },
    vertex: 'attribute vec2 aFlow;varying vec2 vFlow;varying vec3 vAt;void main(){vFlow=aFlow;vAt=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
    fragment: `
uniform float uShaft;varying vec2 vFlow;varying vec3 vAt;
void main(){
  float mote=.6+.8*grain(vAt*11.+vec3(0.,uTime*.12,0.));
  float a=uShaft*(1.-vFlow.x)*smoothstep(0.,.03,vFlow.x)*.17*mote;
  gl_FragColor=vec4(vec3(1.,.80,.46)*a,1.);
}`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  return uShaft;
}

/* ------------------------------------------------------- roots, swifts, goats */

// Roots are the quiet force working against the visitor. Each belongs to one bay, so it withdraws when
// time is reversed there and goes down with its arch when that falls. — Claude Opus 5.6
function growRoots(scene, shared, random, noise) {
  const uRoot = { value: [0, 0, 0, 1] };
  const position = [], normal = [], spine = [], order = [], index = [];
  const at = new T.Vector3(), across = new T.Vector3(), out = new T.Vector3(SIN, 0, COS), v = new T.Vector3(), m = new T.Vector3();
  const face = (y) => ((y > 0.49 && y < 0.64) || (y > -0.51 && y < -0.36) ? 0.34 : 0.268);
  const push = (p, n, grow, bay, leaf) => {
    position.push(p.x, p.y, p.z); normal.push(n.x, n.y, n.z); spine.push(at.x, at.y, at.z); order.push(grow, bay, leaf);
    return position.length / 3 - 1;
  };
  function vine(bay, u, y, angle, length, thick, from = 0) {
    const steps = Math.round(length / 0.045), salt = random() * 90;
    let before = -1, turn = angle;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, grow = from + f * (0.88 - from), radius = thick * (1 - 0.75 * f);
      turn = angle + noise(i * 0.21, salt) * 1.25;
      toWorld(u, y, face(y), at);
      across.set(COS * -Math.sin(turn), Math.cos(turn), SIN * Math.sin(turn));
      const first = position.length / 3;
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2;
        m.copy(across).multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a));
        push(v.copy(at).addScaledVector(m, radius), m, grow, bay, 0);
      }
      if (before >= 0) {
        for (let k = 0; k < 4; k++) {
          const l = (k + 1) % 4;
          index.push(before + k, first + k, before + l, before + l, first + k, first + l);
        }
      }
      before = first;
      if (i > 1 && random() < 0.78) {
        const a = turn + (random() < 0.5 ? 1 : -1) * (0.7 + random() * 0.8), size = 0.026 + random() * 0.026;
        const lx = Math.cos(a) * COS, ly = Math.sin(a), lz = Math.cos(a) * -SIN;
        m.set(lx * 0.4 + out.x + random() * 0.5 - 0.25, 0.5 + random() * 0.4, out.z).normalize();
        const leaf = (along, wide, lift) => push(v.set(at.x + lx * along * size - ly * COS * wide * size, at.y + ly * along * size + Math.cos(a) * wide * size, at.z + lz * along * size + ly * SIN * wide * size).addScaledVector(out, lift * size), m, Math.min(0.9, grow + 0.05), bay, 0.4 + random() * 0.6);
        const a0 = leaf(0, 0, 0.1), a1 = leaf(0.9, 0.55, 0.5), a2 = leaf(1.9, 0, 0.25), a3 = leaf(0.9, -0.55, 0.5);
        index.push(a0, a3, a1, a1, a3, a2);
      }
      u += Math.cos(turn) * 0.045;
      y += Math.sin(turn) * 0.045;
      if (thick > 0.009 && i === Math.floor(steps * 0.4)) vine(bay, u, y, turn + (random() < 0.5 ? 0.9 : -0.9), length * 0.5, thick * 0.6, grow);
    }
  }
  for (let b = 0; b < 3; b++) {
    const left = FIRST_PIER + BAY * b;
    vine(b, left + 0.13, -0.36, 1.35, 1.15, 0.013);
    vine(b, left + BAY - 0.13, -0.36, 1.85, 1.1, 0.012);
    vine(b, left + 0.42, 0.64, -1.3, 0.62, 0.0085);
    vine(b, left + 0.86, 0.64, -1.9, 0.5, 0.0085);
  }
  for (const [u, y, a, l, t] of [[-2.2, 0.64, -1.7, 1.0, 0.012], [-2.75, 0.64, -1.4, 0.75, 0.0085], [-3.35, 0.64, -1.5, 0.9, 0.012], [-3.9, 0.64, -1.3, 0.7, 0.0085], [1.6, 0.64, -1.35, 0.95, 0.012], [2.15, 0.64, -1.75, 0.7, 0.0085], [2.72, 0.64, -1.5, 0.85, 0.0085], [3.5, 0.64, -1.7, 0.8, 0.0085]]) {
    vine(3, u, y, a, l, t);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aSpine', new T.Float32BufferAttribute(spine, 3));
  geometry.setAttribute('aOrder', new T.Float32BufferAttribute(order, 3));
  geometry.setIndex(index);
  const mesh = new T.Mesh(geometry, daylightMaterial(shared, {
    side: T.DoubleSide, uniforms: { uRoot },
    vertex: `
attribute vec3 aSpine,aOrder;uniform float uRoot[4];varying vec3 vAt,vN;varying float vLeaf;
void main(){
  float grown=smoothstep(aOrder.x,aOrder.x+.1,uRoot[int(aOrder.y+.5)]);
  vec3 p=aSpine+(position-aSpine)*grown;
  if(aOrder.z>.1)p+=FACING*sin(uTime*2.+aSpine.x*9.+aSpine.y*7.)*.004;
  vAt=p;vN=normal;vLeaf=aOrder.z;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
    fragment: `
varying vec3 vAt,vN;varying float vLeaf;
void main(){
  float a=grain(vAt*70.);
  vec3 col=vLeaf>.1?mix(vec3(.075,.19,.035),vec3(.27,.33,.06),vLeaf*.6+a*.3):vec3(.21,.12,.07)*(.6+.8*a);
  gl_FragColor=vec4(throughAir(daylight(col,normalize(vN),1.,.85),vAt),1.);
  #include <colorspace_fragment>
}`,
  }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  return uRoot.value;
}

// Swifts nest in the ruin and treat every movement of stone as news. — Claude Opus 5.6
function makeSwifts(scene, shared, random) {
  const dark = [0.028, 0.026, 0.036];
  const wing = (side) => patch(4, 1, (c, r) => [side * c, 0.12 * c * (1 - c) * 2, 0.12 - 0.62 * c * c + (r - 0.5) * 0.3 * (1 - c * 0.9)]);
  const model = sculpt([[new T.SphereGeometry(0.5, 7, 5).scale(0.16, 0.14, 0.8), dark], [wing(1), dark, 1], [wing(-1), dark, 1],
    [patch(2, 1, (c, r) => [(c - 0.5) * (0.12 + 0.3 * r), 0, -0.32 - 0.3 * r + 0.14 * r * (1 - Math.abs(c - 0.5) * 2)]), dark]]);
  const birds = Array.from({ length: 24 }, () => {
    const phase = random() * 6.28, right = random() < 0.4;
    const home = right ? toWorld(1.7 + random() * 1.4, 0.55 + random() * 0.7, -0.4) : toWorld(-1.6 - random() * 1.6, 0.6 + random() * 0.9, -0.3);
    return { phase, home, wide: 0.5 + random() * 1.1, pace: 0.55 + random() * 0.4, at: home.clone(), speed: new T.Vector3(0.4, 0, 0), size: 0.05 + random() * 0.018 };
  });
  const mesh = crowd(scene, shared, model, birds.map((b) => ({ matrix: setting(b.at, 0, b.size), own: [b.phase, random(), 0, 1] })), {
    motion: 'if(tag>.5){float beat=sin(uTime*(17.+aOwn.y*6.)+aOwn.x*9.)*smoothstep(-.5,.35,sin(uTime*.8+aOwn.x));p.y+=abs(position.x)*(beat*.62+.1);p.x*=1.-.12*abs(beat);}',
  });
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const goal = new T.Vector3(), x = new T.Vector3(), y = new T.Vector3(), z = new T.Vector3(), matrix = new T.Matrix4();
  return {
    startle(point, reach, force) {
      for (const b of birds) {
        const d = b.at.distanceTo(point);
        if (d > reach) continue;
        goal.copy(b.at).sub(point);
        goal.y = Math.abs(goal.y) + 0.25;
        b.speed.addScaledVector(goal.normalize(), force * (1 - d / reach));
      }
    },
    update(time, dt, beam, hover) {
      birds.forEach((b, i) => {
        const t = time * b.pace + b.phase;
        goal.set(b.home.x + Math.cos(t) * b.wide + Math.sin(t * 0.37) * 0.8, b.home.y + Math.sin(t * 1.7 + b.phase) * 0.3 + Math.sin(t * 0.31) * 0.25, b.home.z + Math.sin(t) * b.wide * 0.8);
        goal.sub(b.at).multiplyScalar(2.6).addScaledVector(b.speed, -1.5);
        const gap = beam.gap(b.at);
        if (gap < 0.5) goal.y += (0.5 - gap) * 7 * hover;
        b.speed.addScaledVector(goal, dt).clampLength(0.18, 2.6);
        b.at.addScaledVector(b.speed, dt);
        z.copy(b.speed).normalize();
        x.crossVectors(UP, z).normalize();
        y.crossVectors(z, x).addScaledVector(x, clamp(goal.dot(x) * 0.35, -0.9, 0.9)).normalize();
        x.crossVectors(y, z);
        matrix.makeBasis(x.multiplyScalar(b.size), y.multiplyScalar(b.size), z.multiplyScalar(b.size)).setPosition(b.at);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Goats live on both stumps and have wanted to visit each other for a very long time. They only step on
// paving that is really standing, and leave a bay before it goes. — Claude Opus 5.6
function makeGoats(scene, shared, random) {
  const coat = (x, y, z) => (z > 0.12 ? [0.70, 0.62, 0.50] : z < -0.2 ? [0.20, 0.10, 0.05] : [0.46, 0.27, 0.14]);
  const dark = [0.12, 0.065, 0.04], leg = (x, z, tag) => [new T.CylinderGeometry(0.045, 0.028, 0.46, 5, 1, true).translate(x, 0.23, z), dark, tag];
  const horn = (x) => new T.ConeGeometry(0.03, 0.3, 5, 1, true).rotateX(-0.85).translate(x, 1.17, 0.4);
  const model = sculpt([
    [new T.SphereGeometry(0.5, 9, 7).scale(0.40, 0.44, 0.86).translate(0, 0.58, 0), coat],
    leg(0.11, 0.24, 1), leg(-0.11, 0.24, 2), leg(0.11, -0.26, 3), leg(-0.11, -0.26, 4),
    [new T.CylinderGeometry(0.08, 0.15, 0.4, 7, 1, true).rotateX(0.55).translate(0, 0.84, 0.4), [0.70, 0.62, 0.50], 5],
    [new T.SphereGeometry(0.5, 7, 6).scale(0.2, 0.2, 0.36).rotateX(0.45).translate(0, 1.03, 0.58), [0.62, 0.50, 0.37], 5],
    [horn(0.05), [0.30, 0.24, 0.17], 5], [horn(-0.05), [0.30, 0.24, 0.17], 5],
    [new T.ConeGeometry(0.05, 0.16, 5, 1, true).rotateX(-2.2).translate(0, 0.76, -0.46), dark],
  ]);
  const goats = [-2.35, -2.62, -3.05, -3.4, 1.9, 2.3, 2.62, 3.2].map((u, i) => ({
    u, goal: u, w: 0.13 + (i % 3) * 0.06, face: random() < 0.5 ? 1 : -1, turn: random() * 2 - 1, gait: 0, stride: 0, graze: 0, pause: random() * 5,
    size: i === 1 || i === 6 ? 0.075 : 0.112 + random() * 0.014, left: i < 4,
  }));
  const at = new T.Vector3(), matrix = new T.Matrix4(), q = new T.Quaternion(), size = new T.Vector3();
  const mesh = crowd(scene, shared, model, goats.map((g) => ({ matrix: setting(toWorld(g.u, DECK, g.w), 0, g.size) })), {
    motion: `if(tag>.5&&tag<4.5)p.z+=sin(aOwn.x+(tag<1.5||tag>3.5?0.:3.14159))*aOwn.y*(.46-position.y)*.62;
  if(tag>4.5){float c=cos(aOwn.z),s=sin(aOwn.z);vec2 d=p.yz-vec2(.72,.3);p.yz=vec2(.72,.3)+vec2(c*d.x-s*d.y,s*d.x+c*d.y);n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z);}
  shift.y+=abs(sin(aOwn.x))*aOwn.y*.006;`,
    paint: 'col*=.72+.5*grain(vLocal*vec3(19.,9.,9.));occ=.45+.55*vLocal.y;',
  });
  const own = mesh.geometry.attributes.aOwn;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  own.setUsage(T.DynamicDrawUsage);
  return {
    // Everyone sets off at once when the way first opens, nose to tail.
    invite() { goats.forEach((g, i) => { g.goal = g.left ? 2.3 + i * 0.3 : -3.5 + (i - 4) * 0.28; g.pause = 0.6 + (i % 4) * 0.55; }); },
    update(dt, leftEnd, rightEnd, danger) {
      const open = leftEnd > 8;
      goats.forEach((g, i) => {
        if (!open) g.left = g.u <= leftEnd || (g.u < rightEnd && g.u - leftEnd < rightEnd - g.u);
        else if (danger < 0) g.left = g.u < CREST_U;
        let lo = g.left || open ? -3.75 : rightEnd + 0.13, hi = g.left && !open ? leftEnd - 0.13 : 3.55, hurry = 1;
        if (danger >= 0) {
          const from = FIRST_PIER + BAY * danger - 0.25, to = from + BAY + 0.5;
          if (g.u > from && g.u < to) { g.left = g.u < (from + to) / 2; g.goal = g.left ? from - 0.2 : to + 0.2; g.pause = 0; hurry = 3; }
          else if (g.u <= from) hi = Math.min(hi, from);
          else lo = Math.max(lo, to);
        }
        if (hurry === 1) g.goal = clamp(g.goal, lo, hi);
        if (g.u < lo - 0.05 || g.u > hi + 0.05) { hurry = 4; g.pause = 0; }
        const gap = g.goal - g.u, walking = Math.abs(gap) > 0.02 && g.pause <= 0;
        if (g.pause > 0) g.pause -= dt;
        else if (!walking) { g.pause = 2 + random() * 6; g.goal = lo + random() * (hi - lo); }
        const pace = walking ? Math.sign(gap) * Math.min(Math.abs(gap) * 4, 0.21 * hurry) : 0;
        if (walking) g.face = Math.sign(gap);
        g.u += pace * dt;
        g.turn += (g.face - g.turn) * ease(5, dt);
        g.stride += ((walking ? 1 : 0) - g.stride) * ease(8, dt);
        g.gait += Math.abs(pace) * dt * 62;
        g.graze += ((walking || g.pause < 1 || i % 3 === 0 ? 0 : 1.95) - g.graze) * ease(2, dt);
        toWorld(g.u, DECK, g.w, at);
        mesh.setMatrixAt(i, matrix.compose(at, q.setFromAxisAngle(UP, YAW + g.turn * Math.PI / 2), size.setScalar(g.size)));
        own.setXYZW(i, g.gait, g.stride, g.graze, 1);
      });
      mesh.instanceMatrix.needsUpdate = own.needsUpdate = true;
    },
  };
}

// The two surviving arches teach the game before any stone is lifted. Restoring
// each of the others puts a lantern back on its hook. Light all three on one
// tier and they take off in the order you visited them. — GPT-6.3 Astra
function festival(scene, shared, ruin, swifts) {
  const bronze = [0.18, 0.073, 0.026], brass = [0.88, 0.47, 0.095];
  const skin = new T.LatheGeometry([
    [0.062, -0.117], [0.127, -0.063], [0.136, 0.012], [0.114, 0.081], [0.054, 0.122]
  ].map(([x, y]) => new T.Vector2(x, y)), 10);
  const lamp = sculpt([
    [skin, brass, 11],
    [new T.CylinderGeometry(0.069, 0.077, 0.03, 10).translate(0, -0.123, 0), bronze],
    [new T.ConeGeometry(0.092, 0.064, 10).translate(0, 0.144, 0), brass],
    [new T.TorusGeometry(0.135, 0.008, 4, 10).rotateX(Math.PI / 2), bronze],
    [new T.CylinderGeometry(0.006, 0.006, 0.26, 4).translate(0, 0.296, 0), bronze, 2],
    [new T.ConeGeometry(0.023, 0.105, 5).translate(0, -0.183, 0), [0.74, 0.09, 0.02], 3]
  ]);
  const lamps = Array.from({ length: 8 }, (_, index) => {
    const bay = index < 6 ? index % 3 : index === 6 ? -1 : 3;
    const anchor = toWorld(FIRST_PIER + BAY * (bay + 0.5), SPRING[index < 3 ? 0 : 1], 0.21);
    return { anchor, at: anchor.clone(), size: index < 6 ? 0 : 1, lit: false, heat: 0,
      tilt: 0, velocity: 0, flight: null, rank: 0 };
  });
  const mesh = crowd(scene, shared, lamp, lamps.map((l, i) => ({
    matrix: setting(l.anchor, YAW, 1), hue: CLOTHS[[0, 1, 4][i % 3]]
  })), {
    grow: 'aOwn.x',
    motion: `if(tag>1.5&&tag<2.5)p.y=mix(p.y,.16,aOwn.w);
    float angle=aOwn.z, c=cos(angle), s=sin(angle), hook=.426*(1.-aOwn.w);
    p.xy=mat2(c,s,-s,c)*(p.xy-vec2(0.,hook))+vec2(0.,hook);
    n.xy=mat2(c,s,-s,c)*n.xy;
    vSun=aOwn.y;`,
    paint: `float heat=vSun;sun=.46;
    if(vTag>.5&&vTag<1.5){
      float seam=abs(sin(atan(vLocal.z,vLocal.x)*5.));
      float ribs=.4+.6*smoothstep(.04,.19,seam);
      col*=ribs;extra=(vec3(.97,.43,.06)+col)*heat*ribs*(1.4-abs(vLocal.y)*6.);
    }`
  });
  mesh.name = 'Viaduct lanterns';
  const state = mesh.geometry.attributes.aOwn;
  state.setUsage(T.DynamicDrawUsage);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const m = new T.Matrix4().makeRotationY(YAW), point = new T.Vector3();
  const light = shared.uLantern.value;
  let serial = 0, carried = null;
  function launch(l, delay) {
    l.flight = -delay;
    l.lit = false;
    swifts.startle(l.at, 1.3, 1.4);
  }

  return (dt, frame, beam) => {
    const { time, pressed, down } = frame;
    if (!down) carried = null;
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i], flying = l.flight !== null;
      const present = flying || i >= 6 || ruin.ringStands[i];
      const near = present && beam.gap(l.at) < 0.37;
      if (!present) l.lit = false;
      if (flying) {
        // Catch a departing light and carry its patch of yesterday across
        // the ruins, even before the whole bridge stands again. — GPT-6.3 Astra
        if (pressed && near && !carried && l.flight > 0.48) carried = l;
        if (carried === l) {
          const d = shared.uRayD.value, o = shared.uRayO.value;
          point.copy(o).addScaledVector(d, (l.at.z - o.z) / d.z);
          l.at.lerp(point, ease(10, dt));
        } else {
          l.flight += dt;
          if (l.flight > 0) {
            l.at.z = l.anchor.z + ramp(0, 0.47, l.flight) * 0.75;
            l.at.x += dt * (0.14 * Math.sin(time * 1.8 + i) + (i % 3 - 1) * 0.10);
            l.at.y += dt * ramp(0.33, 0.8, l.flight) * 0.54;
            if (l.flight > 6.2) {
              l.flight = null;
              l.size = l.heat = 0;
              l.at.copy(l.anchor);
            }
          }
        }
      } else if (present && near && (pressed || down) && !l.lit && l.size > 0.65) {
        l.lit = true;
        l.rank = ++serial;
        l.velocity = i % 2 ? -3.5 : 3.5;
        if (i >= 6) launch(l, 0);
      }
      const target = present ? (l.flight === null ? 1 : 1 - ramp(5.4, 6.2, l.flight)) : 0;
      l.size += (target - l.size) * ease(7, dt);
      l.velocity += dt * (-26 * l.tilt - 3.1 * l.velocity + Math.sin(time * 2.3 + i) * 1.5);
      l.tilt += dt * l.velocity;
      const flame = l.lit || flying ? 1 : near ? 0.54 : 0.14 + 0.08 * Math.sin(time * 3 - i);
      l.heat += (flame - l.heat) * ease(11, dt);
      state.setXYZW(i, l.size, l.heat, l.tilt, l.flight !== null ? ramp(0, 0.26, l.flight) : 0);
      mesh.setMatrixAt(i, m.setPosition(l.at));
    }
    for (let row = 0; row < 6; row += 3) {
      if (!lamps[row].lit || !lamps[row + 1].lit || !lamps[row + 2].lit) continue;
      for (let i = row; i < row + 3; i++) {
        let ahead = 0;
        for (let j = row; j < row + 3; j++) if (lamps[j].rank < lamps[i].rank) ahead++;
        launch(lamps[i], 0.25 + ahead * 0.34);
      }
    }
    state.needsUpdate = mesh.instanceMatrix.needsUpdate = true;
    if (carried) light.set(carried.at.x, carried.at.y, carried.at.z, 1);
    else light.w = Math.max(0, light.w - dt * 1.6);
    return carried?.at;
  };
}

/* -------------------------------------------------------------------- the room */

function addContactShade(scene, shared, stones) {
  const geometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  geometry.setAttribute('aDim', new T.InstancedBufferAttribute(new Float32Array(stones.length), 1).setUsage(T.DynamicDrawUsage));
  const mesh = new T.InstancedMesh(geometry, daylightMaterial(shared, {
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertex: 'attribute float aDim;varying float vDim;varying vec2 vQ;varying vec3 vAt;void main(){vDim=aDim;vQ=position.xz*2.;vAt=(instanceMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.);}',
    fragment: `
varying float vDim;varying vec2 vQ;varying vec3 vAt;
void main(){
  float r=length(vQ);if(r>1.||vDim<.01)discard;
  gl_FragColor=vec4(throughAir(vec3(.050,.030,.052),vAt),vDim*(1.-smoothstep(.3,1.,r)));
  #include <colorspace_fragment>
}`,
  }), stones.length);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  return mesh;
}

export function create({ scene, random, glow, zonePlay = true }) {
  const shared = {
    uTime: { value: 0 }, uHover: { value: 0 }, uHold: { value: 0 }, uWave: { value: 0 }, uBubble: { value: 0 },
    uGreen: { value: 0 }, uCrest: { value: 0 }, uRayO: { value: new T.Vector3(0, 0, 8) }, uRayD: { value: new T.Vector3(0, 0, -1) },
    uCrestAt: { value: toWorld(CREST_U, CREST_Y, 0) }, uRings: { value: [0, 0, 0, 0, 0, 0] }, uPiers: { value: [0, 0, 0, 0] },
    uLantern: { value: new T.Vector4(0, 0, 0, 0) },
  };
  const u = shared;
  scene.background = new T.Color(0x9fc3e2);

  /* place */
  const noise = makeNoise(random);
  const ground = makeGround(noise);
  addSky(scene, shared);
  const { water, wateredAt, brook } = addWater(scene, shared, ground, noise);
  const gorge = new T.Mesh(buildGorgeGeometry(ground, wateredAt), gorgeMaterial(shared));
  gorge.frustumCulled = false;
  scene.add(gorge);
  const { spot } = plantGorge({ scene, shared, ground, random, noise, wateredAt });
  const dust = makeDust(scene, shared);

  /* bridge */
  const masonry = layMasonry(), block = stoneGeometry(), limestone = stoneMaterial(shared);
  const fallen = masonry.filter((s) => s.missing), upright = masonry.filter((s) => !s.missing);
  const ruinMesh = stoneMesh(block, limestone, fallen, random), uprightMesh = stoneMesh(block, limestone, upright, random);
  ruinMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const yaw = new T.Quaternion().setFromAxisAngle(UP, YAW), turn = new T.Quaternion(), matrix = new T.Matrix4();
  const one = new T.Vector3(1, 1, 1), at = new T.Vector3();
  upright.forEach((s, i) => {
    turn.setFromAxisAngle(FRONT, s.angle + (random() - 0.5) * 0.02).premultiply(yaw);
    uprightMesh.setMatrixAt(i, matrix.compose(toWorld(s.u, s.y, s.w + (random() - 0.5) * 0.012, at), turn, one));
  });
  scene.add(uprightMesh, ruinMesh);
  const shade = addContactShade(scene, shared, fallen);

  const puff = (point, strength, sense) => {
    for (let i = 0; i < 3; i++) {
      const a = random() * Math.PI * 2, v = (0.12 + random() * 0.3) * strength;
      dust.emit(point, Math.cos(a) * v, (0.08 + random() * 0.22) * strength, Math.sin(a) * v, 0.8 + random() * 0.9,
        (0.05 + random() * 0.05) * (0.5 + strength), sense, 0.80, 0.55 + random() * 0.08, 0.36, random());
    }
  };
  const ruin = makeRuin({ stones: fallen, mesh: ruinMesh, shade, ground, random, puff });
  const crest = carveCrest(scene, shared, glow);
  const uShaft = addSunShaft(scene, shared);
  const roots = growRoots(scene, shared, random, noise);

  /* lives */
  buildYesterday({ scene, shared, ground, random, spot });
  const swifts = makeSwifts(scene, shared, random);
  const goats = makeGoats(scene, shared, random);
  const lanterns = zonePlay && festival(scene, shared, ruin, swifts);

  /* the hand */
  const origin = shared.uRayO.value, direction = shared.uRayD.value;
  const beam = {
    gap(p) {
      const x = p.x - origin.x, y = p.y - origin.y, z = p.z - origin.z;
      const along = Math.max(0.1, x * direction.x + y * direction.y + z * direction.z);
      return Math.hypot(x - direction.x * along, y - direction.y * along, z - direction.z * along) * 8 / along;
    },
  };
  const contact = new T.Vector3(), landing = new T.Vector3(), probe = new T.Vector3();
  const foot = brook[0];

  // Is there standing stone at this point of the bridge's face? — Claude Opus 5.6
  function stoneAt(along, y) {
    if (y > DECK + TROUGH_HEIGHT || y < FOOT[0]) return false;
    const tier = y > -0.44 ? 1 : 0, bays = (along - FIRST_PIER) / BAY, bay = Math.floor(bays), du = (bays - bay - 0.5) * BAY;
    const dy = y - SPRING[tier];
    if ((dy > 0 ? Math.hypot(du, dy) : Math.abs(du)) < ARCH_RADIUS) return false;
    return bay < 0 || bay > 2 || (dy > 0 && ruin.ringStands[tier * 3 + bay]);
  }
  // Follows the pointer into the real scene, so the beam ends on stone or earth, never in mid-air
  // before them. Open sky leaves the host's own aim alone. — Claude Opus 5.6
  function findContact() {
    const facing = direction.x * SIN + direction.z * COS;
    let limit = 60;
    if (Math.abs(facing) > 1e-4) {
      const t = (0.27 - origin.x * SIN - origin.z * COS) / facing;
      const x = origin.x + direction.x * t, z = origin.z + direction.z * t;
      if (t > 0 && stoneAt(x * COS - z * SIN, origin.y + direction.y * t)) limit = t;
    }
    let before = 2.8;
    for (let t = 3; t < limit; t *= 1.055) {
      probe.copy(origin).addScaledVector(direction, t);
      if (probe.y < ground.at(probe.x, probe.z)) {
        let lo = before, hi = t;
        for (let i = 0; i < 6; i++) {
          const middle = (lo + hi) / 2;
          probe.copy(origin).addScaledVector(direction, middle);
          if (probe.y < ground.at(probe.x, probe.z)) hi = middle; else lo = middle;
        }
        contact.copy(origin).addScaledVector(direction, lo);
        return true;
      }
      before = t;
    }
    if (limit >= 60) return false;
    contact.copy(origin).addScaledVector(direction, limit);
    return true;
  }

  // Where the open end of the channel is currently emptying itself. — Claude Opus 5.6
  function findLanding() {
    const out = mix(0.08, 1.0, water.uSpill.value);
    for (let t = 0.4; t < 2.4; t += 0.06) {
      toWorld(water.uReach.value - 0.02 - 0.26 * t, 0.745 - 0.95 * t * t, -0.15 + out * t, landing);
      if (landing.y < ground.at(landing.x, landing.z)) break;
    }
    return landing;
  }

  const stood = [false, false, false, false, false, false];
  const memory = { on: false, clock: 0, known: false };
  let heldFor = 0, budget = 0, stir = 0, quiet = 0, invite = 2.6, inviting = 0, touched = false;
  let brookRun = 0, danger = -1, dangerClock = 0, motes = 0, mist = 0, trickle = 0, crossed = false;
  let lastX = 0, lastY = 0;

  // The ring's light travels slowly over the bridge, then races away to the river and the hills.
  const waveAt = (t) => 1.2 * t + 3.2 * t * t * t;

  function hold(dt, down, pressed) {
    if (pressed) {
      heldFor = 0;
      budget = 0;
      touched = true;
      for (let i = 0; i < 2; i++) ruin.lift(beam, 1.7);
      swifts.startle(contact, 1.1, 1.6);
    }
    if (!down) return;
    heldFor += dt;
    budget = Math.min(3, budget + dt * (13 + 23 * Math.min(1, heldFor / 2.5)));
    const reach = 0.42 + 0.3 * Math.min(2.6, heldFor);
    while (budget >= 1) {
      budget -= 1;
      if (!ruin.lift(beam, reach)) budget = 0;
    }
  }

  function runWater(dt) {
    const goal = ruin.waterReach(), reach = water.uReach;
    reach.value = reach.value > goal ? Math.max(goal, reach.value - dt * 0.6) : Math.min(goal, reach.value + dt * 4);
    const across = reach.value < SPOUT_U + 0.02;
    water.uFall.value += ((across ? 0 : 1) - water.uFall.value) * ease(across ? 5 : 3, dt);
    const spilling = reach.value > goal + 0.03 || ruin.waterOnDeck() ? 1 : 0;
    water.uSpill.value += (spilling - water.uSpill.value) * ease(4, dt);
    brookRun = clamp(brookRun + (across ? dt * 0.2 : -dt * 0.35));
    water.uBrook.value = brookRun;
    // Terraces green behind the brook and keep most of that life even if the bridge is later lost.
    const green = u.uGreen;
    if (brookRun > green.value) green.value = Math.min(brookRun, green.value + dt * 0.085);
    else if (!across && green.value > 0.62) green.value -= dt * 0.004;
    mist += dt * 13;
    while (mist > 1) {
      mist -= 1;
      const falling = water.uFall.value > 0.4, place = falling ? findLanding() : foot;
      if (!falling && brookRun < 0.15) continue;
      if (falling && landing.y < -3) continue;
      dust.emit(place, (random() - 0.5) * 0.4, 0.15 + random() * 0.3, (random() - 0.3) * 0.4, 0.5 + random() * 0.6, falling ? 0.06 : 0.035, 1, 0.80, 0.90, 0.95, random());
    }
    if (across && !crossed && ruin.standing) { crossed = true; goats.invite(); }
    if (!across && !ruin.standing) crossed = false;
  }

  // The surprise. While it lasts the past does the lifting, so no straggler spoils the whole bridge.
  function remember(dt) {
    if (memory.on) {
      memory.clock += dt;
      const t = memory.clock;
      u.uWave.value = t < 2.75 ? waveAt(t) : t < 12 ? waveAt(2.75) : waveAt(Math.max(0, 14.75 - t));
      if (t < 11) for (let i = 0; i < 2; i++) ruin.lift(beam, Infinity);
      if (t >= 14.75) { memory.on = false; u.uWave.value = 0; if (heldFor === 0) ruin.letGo(); }
    }
    // Once the keystone has been home, a long hold on the finished bridge calls back a small circle of
    // that day around the hand. This keeps the beam worth using after the last stone. — Claude Opus 5.6
    const recall = memory.known && !memory.on && ruin.standing && heldFor > 0.45 ? 1 : 0;
    u.uBubble.value += (recall - u.uBubble.value) * ease(recall ? 3 : 2.2, dt);
    if (!recall && u.uBubble.value < 0.004) u.uBubble.value = 0;
    uShaft.value += ((memory.on && memory.clock < 12 ? 1 : ruin.standing ? 0.3 : 0) - uShaft.value) * ease(1.6, dt);
  }

  // Left alone, roots knit over the new work, and after a long while one arch gives way. It always warns
  // first with dust, and never takes a second arch until the first has been mended. — Claude Opus 5.6
  function renew(dt, down) {
    quiet = down ? 0 : quiet + dt;
    for (let b = 0; b < 3; b++) {
      const stands = ruin.ringStands[3 + b];
      const pace = !stands ? -1.4 : heldFor > 0.2 ? -0.8 : quiet > 24 ? 1 / 42 : 0;
      roots[b] = clamp(roots[b] + pace * dt);
    }
    const whole = ruin.ringStands[3] && ruin.ringStands[4] && ruin.ringStands[5];
    if (danger < 0 && quiet > 105 && whole && !memory.on) { danger = Math.floor(random() * 3); dangerClock = 5; }
    if (danger < 0) return;
    if (down || !ruin.ringStands[3 + danger]) { danger = -1; return; }
    dangerClock -= dt;
    trickle += dt * 9;
    while (trickle > 1) {
      trickle -= 1;
      toWorld(FIRST_PIER + BAY * (danger + 0.3 + random() * 0.4), 0.38, 0.27, probe);
      dust.emit(probe, (random() - 0.5) * 0.05, -0.5 - random() * 0.4, 0.05, 0.9, 0.03, 1, 0.8, 0.62, 0.44, random());
    }
    if (dangerClock <= 0) { ruin.crack(3 + danger); danger = -1; quiet = 20; }
  }

  // Nobody is told the rule. Until the first touch, a few stones now and then start to go home by
  // themselves and lose heart, which shows both halves of it. — Claude Opus 5.6
  function beckon(dt, down) {
    if (touched || down) { if (inviting > 0 && !down) ruin.letGo(); inviting = 0; return; }
    if (inviting > 0) {
      inviting -= dt;
      if (inviting <= 0) { ruin.letGo(); invite = 7; }
      return;
    }
    invite -= dt;
    if (invite > 0) return;
    inviting = 1.05;
    for (let i = 0; i < 5; i++) ruin.lift(beam, 2.4);
  }

  function greetArches() {
    for (let r = 0; r < 6; r++) {
      const stands = ruin.ringStands[r];
      if (stands && !stood[r]) {
        const tier = r > 2 ? 1 : 0, centre = FIRST_PIER + BAY * (r % 3 + 0.5);
        for (let i = 0; i < 5; i++) {
          const a = Math.PI * (0.1 + i * 0.2);
          puff(toWorld(centre + Math.cos(a) * 0.48, SPRING[tier] + Math.sin(a) * 0.48, 0.24, probe), 0.55, 1);
        }
        swifts.startle(toWorld(centre, SPRING[tier] + 0.3, 0, probe), 3.2, 2);
      } else if (!stands && stood[r]) swifts.startle(toWorld(FIRST_PIER + BAY * (r % 3 + 0.5), 0.2, 0, probe), 4, 2.4);
      stood[r] = stands;
    }
  }

  return {
    update(frame) {
      const { time, dt, x, y, aim, down, pressed, released, camera } = frame;
      u.uTime.value = time;
      camera.getWorldPosition(origin);
      direction.copy(aim).sub(origin).normalize();
      const touching = findContact();
      if (!touching) contact.copy(aim);

      stir = Math.max(stir - dt * 0.35, Math.min(1, stir + Math.hypot(x - lastX, y - lastY) * 9));
      lastX = x;
      lastY = y;
      u.uHover.value += ((down ? 1 : 0.3 + 0.7 * stir) - u.uHover.value) * ease(7, dt);
      u.uHold.value += ((down ? 1 : 0) - u.uHold.value) * ease(down ? 2.4 : 5, dt);

      beckon(dt, down || pressed);
      hold(dt, down, pressed);
      if (released) {
        if (!memory.on) ruin.letGo();
        if (heldFor < 0.28) {
          const loosened = ruin.knock(beam);
          puff(loosened ? loosened.now : contact, 0.9, 1);
        }
        heldFor = 0;
      }

      const closing = ruin.update(dt, down || memory.on || inviting > 0);
      if (closing && !memory.on) {
        memory.on = memory.known = true;
        memory.clock = 0;
        puff(ruin.hero.now, 1.3, 1);
      }
      remember(dt);
      greetArches();

      const settle = ease(6, dt);
      for (let r = 0; r < 6; r++) u.uRings.value[r] += (ruin.ringShare(r) - u.uRings.value[r]) * settle;
      for (let i = 0; i < 4; i++) u.uPiers.value[i] += (ruin.pierShare(i) - u.uPiers.value[i]) * settle;
      u.uCrest.value += ((ruin.standing ? 1 : 0) - u.uCrest.value) * settle;
      crest.place(ruin.hero, time);

      runWater(dt);
      renew(dt, down || pressed);

      // Dust settles upwards under the hand: born wide and faint, it gathers itself and is gone.
      if (touching) motes = Math.min(4, motes + dt * (down ? 34 : 3 + 11 * stir));
      while (motes >= 1) {
        motes -= 1;
        const a = random() * Math.PI * 2, far = 0.08 + random() * 0.42;
        probe.set(contact.x + Math.cos(a) * far, contact.y + 0.12 + random() * (down ? 0.4 : 0.2), contact.z + Math.sin(a) * far * 0.6);
        dust.emit(probe, Math.cos(a) * 0.25, -0.45 - random() * 0.5, Math.sin(a) * 0.25, 0.8 + random() * 0.8, 0.028 + random() * 0.03, -1, 0.84, 0.60, 0.40, random());
      }

      const caught = lanterns && lanterns(dt, frame, beam);
      swifts.update(time, dt, beam, u.uHover.value);
      goats.update(dt, ruin.walkable(true), ruin.walkable(false), danger);
      dust.flush();
      return caught || (touching ? contact : undefined);
    },
  };
}
