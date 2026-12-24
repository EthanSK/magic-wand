// The lower grip is for the little, ring and middle fingers. Index and thumb
// stay free for the controls. These illustrative poses never enter the STL,
// the printed parts list or the whole-rod installation sequence.
import { CatmullRomCurve3, Vector3 } from '../../../../docs/lib/three-0.185.1/three.module.min.js';

const TAU = 2 * Math.PI;
const smooth = x => (x = Math.max(0, Math.min(1, x)), x * x * (3 - 2 * x));
const frameCount = 12;

// A sweep with a varying section. All poses share vertex order, so the viewer
// can scrub in either direction with its existing sampled pose interpolation.
function sweep(mesh, sections) {
  const n = 20;
  const curve = new CatmullRomCurve3(sections.map(([x,y,z]) => new Vector3(x,y,z)));
  const count = (sections.length - 1) * 3;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const centre = curve.getPoint(t), tangent = curve.getTangent(t);
    const up = new Vector3(0, 1, 0);
    const u = up.cross(tangent).normalize();
    const v = tangent.clone().cross(u).normalize();
    const index = Math.min(Math.floor(i / 3), sections.length - 2);
    const radius = k => sections[index][k] + (sections[index + 1][k] - sections[index][k]) * (i / 3 - index);
    const offset = mesh.vertices.length / 3;
    for (let j = 0; j < n; j++) {
      const a = TAU * j / n;
      const point = centre.clone().addScaledVector(u, radius(3) * Math.cos(a))
        .addScaledVector(v, radius(4) * Math.sin(a));
      mesh.vertices.push(point.x, point.y, point.z);
      const k = offset + j, l = offset + (j+1)%n;
      if (i) mesh.faces.push(k-n, l-n, k, k, l-n, l);
      if (j && j < n-1) {
        if (!i) mesh.faces.push(offset,l,k);
        if (i === count) mesh.faces.push(offset,k,l);
      }
    }
  }
}

// X points out along the rests. The three closing fingers sweep up from
// behind the rod, flexing first at the knuckles, then towards the tips.
function skin(seats, fraction) {
  const mesh = {vertices: [], faces: []};
  const middle = seats[2][1], little = seats[0][1];
  const y = (little + middle) / 2;
  const reach = (middle - little) / 2;
  const lean = 5 * (1 - smooth(fraction * 1.5));
  const palm = [
    [-66,y-7, 4,16,24],[-56,y-6, 4,16,25],[-45,y-3, 3,18,reach+4],
    [-35,y+1, 1,21,reach+10],[-26,y+3,-3,22,reach+11],
    [-20,y+4,-8,17,reach+9],[-15,y+4,-16,8.6,reach+6],[-12,y+4,-19,3.8,reach+2],
  ];
  sweep(mesh, palm.map(([x,h,z,a,b]) => [x-lean,h,z,a,b]));
  // Thenar pad, thumb and relaxed index above the working three fingers.
  sweep(mesh, [[-47,y,11,7,10],[-36,y+10,12,12,18],[-26,y+18,14,11,19],
    [-21,middle+1,18,9,13],[-13,middle+12,22,9,10],[-4,middle+22,24,8.6,9],
    [3,middle+30,23,8,8.3],[9,middle+33,22,5.7,6],[11,middle+34,21,.5,.55]]
    .map(([x,h,z,a,b]) => [x-lean,h,z,a,b]));
  sweep(mesh, [[-31,middle+1,-14,8,11],[-20,middle+12,-20,9.1,10],
    [-2,middle+19,-24,8,9],[14,middle+22,-21,8.1,9],
    [30,middle+22,-11,7.5,8.4],[36,middle+21,1,6.8,7.9],
    [36,middle+20,10,6.2,7.1],[35,middle+19,15,.6,.65]]
    .map(([x,h,z,a,b]) => [x-lean,h,z,a,b]));
  seats.forEach(([x,h], i) => {
    const size = [6.45,7.35,7.8][i];
    const close = smooth((fraction - i*.11)/.78);
    const bend = smooth((fraction - .08 - i*.11)/.7);
    const hook = smooth((fraction - .2 - i*.11)/.58);
    const spread = (i-1)*2*(1-close);
    const origin = new Vector3(-16-lean, h+spread, -22);
    // Rotate links about the side of the tube, keeping each link's length.
    const link = (p,length,theta) => p.clone().add(new Vector3(length*Math.cos(theta),0,length*Math.sin(theta)));
    const length = Math.hypot(x+16,7);
    const pip = link(origin,length, -.11 + (.11+Math.atan2(7,x+16))*close);
    const dip = link(pip, i===0?21:24, .09+(Math.PI/2-.09)*bend);
    const tip = link(dip, i===0?14:17, .25+2.16*hook);
    const profile = [[-24-lean,y+(h-y)*.89,-18,8,9]];
    const add = (point,s) => profile.push([...point.toArray(),size*s,size*s*1.11]);
    add(origin,1.15);
    add(origin.clone().lerp(pip,.55),1.02);
    add(origin.clone().lerp(pip,.87),.94);
    add(pip,1.04);
    add(pip.clone().lerp(dip,.24),.95);
    add(pip.clone().lerp(dip,.68),.90);
    add(dip,.93);
    add(dip.clone().lerp(tip,.33),.84);
    add(dip.clone().lerp(tip,.75),.88);
    add(tip,.72);
    add(dip.clone().lerp(tip,1.18),.48);
    add(dip.clone().lerp(tip,1.25),.08);
    sweep(mesh,profile);
  });
  return mesh;
}

function handView(mod, spec) {
  const seated = mod.steps.at(-1).samples.at(-1);
  const seats = spec.seats.map(([x,h]) => [x, h+spec.bottom]);
  const bounds = [[-70,seats[0][1]-21,-36],[66,seats[2][1]+44,36]];
  const hand = {label:'Example hand',color:'#84bada',opacity:.86};
  // Only the active view allocates a skinned hand.
  const geometry = skin(seats,0);
  hand.geometry = geometry;
  hand.morphGeometries = Array.from({length:frameCount},(_,i) =>
    ({vertices:skin(seats,(i+1)/frameCount).vertices,faces:geometry.faces}));
  const poses = Array.from({length:frameCount+1},(_,i) => ({
    ...seated, hand: [1,0,0,0,0,1,0,0,0,0,1,0],
    morphs:{hand:Array.from({length:frameCount},(_,k) => +(i === k+1))},
  }));
  const move = (title, caption, duration, samples) => ({title,caption,duration,samples,frameBounds:bounds});
  return {...mod, label:spec.label, frameBounds:bounds, rotation:[.07,-.36,-.06],
    note:'Example hand. Turn the grip so the rests face your fingers and the smooth side sits against your palm.',
    actors:{...mod.actors,hand},
    helperActions:[{id:'grip-hand',actors:['hand'],hideLabel:'Hide hand',showLabel:'Show hand'}],
    steps:[
      move('Place your little finger',spec.cue,1.55,poses.slice(0,6)),
      move('Curl your other fingers','Wrap your ring and middle fingers around the grip. Leave your index finger free.',2.1,poses.slice(5)),
      move('Check your grip','Turn the view to check where each finger rests. Uncurl your fingers to let go.',1.4,[poses.at(-1)]),
    ]};
}

// Each choice carries the real sleeve mesh and installation motion. The views
// share the one rod, one set of controls and one set of physical parts.
export function addGripViews(components, guide, makeWhole) {
  if (!components.grip) return;
  const base = components.grip.views.grip;
  let options = guide.gripTrials;
  if (!options && guide.revision === 'R130') {
    // Illustrative relaxed finger positions on the original, in assembly mm.
    options = [{id:'original',label:'R130',cue:'Rest your little finger between the two rests.',
      bottom:base.frameBounds[0][1]+7,seats:[[17,18],[16.3,52],[16.4,73]]}];
  }
  if (!options) return;
  const views = components.grip.views;
  const original = options[0];
  for (const spec of options) {
    const mod = spec.module ?? base;
    const id = 'hold-' + spec.id;
    // The menu enumerates values for labels, so defer only the hand geometry.
    const entry = { label:spec.label+' · Hand position' };
    let built;
    for (const key of ['steps','actors','frameBounds','rotation','note','helperActions','stagedActors','status']) {
      Object.defineProperty(entry,key,{enumerable:true,get:()=> (built ??= handView(mod,spec))[key]});
    }
    views[id] = entry;
    if (spec === original) {
      views.grip = {...base,label:spec.label+' · Fit on rod'};
      if (guide.gripTrials) components.grip.defaultView = id;
    } else {
      views['fit-'+spec.id] = {...mod,label:spec.label+' · Fit on rod'};
      if (components.whole) {
        const all = components.whole;
        const alt = 'grip-'+spec.id;
        Object.defineProperty(all.views,alt,{enumerable:true,get() {
          const whole = {...makeWhole(mod),label:spec.label};
          Object.defineProperty(all.views,alt,{value:whole,enumerable:true});
          return whole;
        },configurable:true});
      }
    }
  }
  if (guide.gripTrials && components.whole) {
    components.whole.views.whole = {...components.whole.views.whole,label:original.label};
  }
}
