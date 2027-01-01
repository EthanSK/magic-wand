// Beyond the white gallery. update-room.mjs feeds this one clock and one
// beam, shared by the optional stops, their puzzles and the held ascent.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {outerStops} from './zone-nav.mjs';
import {stillPress} from './zone-tour.mjs';

// Ethan wants the same sky folded inside a black drop, then colour, extra
// dimensions and living light beyond it. Each stop has a stable play state.
// A release or a throw unwinds only the unfinished part of a transition.
export function ascent(){
  const still=stillPress();
  let stop=0,arc=0,spent=0,position=0;
  return {
    get stage(){return outerStops[stop].key;},
    preview(stage){
      stop=Math.max(0,outerStops.findIndex(s=>s.key===stage));
      position=stop;arc=spent=0;still(null,0);
    },
    update(cast,dt){
      const elapsed=still(cast,dt);
      if(!elapsed){spent=arc=0;}
      if(stop+1<outerStops.length){
        const duration=outerStops[stop+1].seconds;
        arc=Math.max(0,elapsed-spent)/duration;
        if(arc>=1){
          stop++;arc=0;
          // Give the viewer a moment in each world. Rapid axis additions
          // are part of one continuous projection, with no rest between.
          spent=elapsed+(stop===1||stop===2?1.5:0);
        }
      }
      const target=stop+T.MathUtils.smootherstep(arc,0,1);
      position=target>=position?target:Math.max(target,position-dt*1.9);
      return position;
    }
  };
}

// Each interaction changes the actual projection. The same six landmarks
// drive picking and drawing. Work in units of half the shorter screen edge
// so a circle stays a circle while the header expands. Never capture input
// or spend the still hold used to travel between levels.
function lightGames(uniforms){
  const marks=Array.from({length:6},()=>new T.Vector4());
  const play=new T.Vector4(),waves=new T.Vector4();
  Object.assign(uniforms,{uMarks:{value:marks},uPlay:{value:play},uWaves:{value:waves}});
  let stage=null,stop=0,gripped=false,lit=0,goal=0,celebrate=0,previousX=0,previousY=0;
  let winding=0,handed=1,span=0;
  const tau=Math.PI*2;
  function reset(){
    gripped=false;
    lit=goal=celebrate=winding=span=0;
    handed=1;
    waves.set(-.67,-10,.67,-10);
    play.set(0,0,0,1);
    for(const mark of marks)mark.set(0,0,0,0);
  }
  function light(i){
    if(!(lit&(1<<i)))marks[i].w=1;
    lit|=1<<i;
  }
  function mark(i,x,y,ready=true){
    const m=marks[i];
    m.x=x;m.y=y;m.z=(lit&(1<<i))?2:ready?1:.34;
  }
  // Test the whole swept segment, including a drag that began and ended
  // between paints. A fast pass mustn't tunnel through a narrow gate.
  function crosses(i,x,y,radius=.16){
    const m=marks[i],dx=x-previousX,dy=y-previousY;
    const t=T.MathUtils.clamp(((m.x-previousX)*dx+(m.y-previousY)*dy)/(dx*dx+dy*dy||1),0,1);
    return Math.hypot(m.x-previousX-dx*t,m.y-previousY-dy*t)<=radius;
  }
  function ring(i,n,radius,direction=1){
    const a=direction*tau*i/n+Math.PI/2;
    mark(i,radius*Math.cos(a),radius*Math.sin(a));
  }
  function paint(frame,current,phase){
    if(current!==stage){reset();stage=current;stop=outerStops.findIndex(item=>item.key===stage);}
    if(stage==='white')return;
    const {pressed,down,released,cast,aspect,dt}=frame;
    const k=Math.min(aspect,1),time=uniforms.uTime.value;
    const x=frame.x*aspect/k,y=frame.y/k;
    const fresh=pressed&&!cast?.multiple;
    if(fresh){
      if(celebrate>0)reset();
      gripped=true;
      previousX=cast?.startX==null?x:(cast.startX*2-1)*aspect/k;
      previousY=cast?.startY==null?y:(cast.startY*2-1)/k;
    }
    if(cast?.multiple||!cast)gripped=false;
    const active=gripped&&(down||released)&&celebrate===0;
    let count=0;
    for(const m of marks)m.w=Math.max(0,m.w-dt*1.7);
    switch(stage){
      case 'rainbow':
        count=3;
        for(let i=0;i<count;i++){
          mark(i,(i-1)*.8,0);
          if(active&&crosses(i,x,y,.22))light(i);
        }
        break;
      case '4d':
        // One unbroken stroke separates the two nested cubes. Either
        // direction works, but two unrelated taps can't open the gates.
        count=2;
        if(fresh){lit=0;handed=previousX>0?-1:1;}
        for(let i=0;i<2;i++){
          mark(i,i ? .74 : -.74,0);
          if(active&&crosses(i,x,y,.2))light(i);
        }
        break;
      case '5d':{
        // Pull a reflection out of the centre, then tuck it back inside.
        if(fresh){lit=0;span=0;}
        mark(0,0,0);mark(1,-.76,0,lit!==0);mark(2,.76,0,lit!==0);
        if(active){
          // An inward stroke alone must not count as a pull AND a fold.
          if(!lit&&crosses(0,x,y,.23))light(0);
          if(lit){
            span=Math.min(1,Math.abs(x)/.76);
            if(!(lit&6)&&Math.abs(x)>.52&&crosses(x<0?1:2,x,y,.24)){
              handed=x<0?-1:1;
              light(x<0?1:2);
            }else if((lit&6)&&Math.hypot(x,y)<.2){
              light(1);light(2);celebrate=3.5;
            }
          }
        }else if(!down)span*=Math.exp(-5*dt);
        goal=span;
        break;
      }
      case '6d':
      case '7d':
        // Tune three axis pairs, or open six individual petals. Keep
        // unfinished flowers alive between strokes.
        count=stage==='6d'?3:6;
        for(let i=0;i<count;i++){
          ring(i,count,.69);
          if(active&&crosses(i,x,y,.19))light(i);
        }
        break;
      case '8d':
        // A partner copies every motion on the far side of the mirror.
        // Each end of the stroke turns a pair of petals into one.
        count=6;
        for(let i=0;i<6;i++)mark(i,i%2 ? .66 : -.66,(Math.floor(i/2)-1)*.54);
        for(let i=0;i<6;i+=2){
          if(active&&(crosses(i,x,y,.22)||crosses(i+1,x,y,.22))){
            light(i);light(i+1);
          }
        }
        break;
      case '9d':
        // Thread the eyes in sequence, advancing only the bright needle.
        count=4;
        for(let i=0;i<count;i++){
          const ready=lit===(1<<i)-1;
          mark(i,(i-1.5)*.56,i%2 ? -.44 : .44,ready);
          if(active&&ready&&crosses(i,x,y,.22))light(i);
        }
        break;
      case '10d':{
        // The spring keeps its winding between drags. Changing direction
        // unwinds it. Crossing the centre cannot add half a turn.
        count=6;
        if(active){
          const near=Math.hypot(x,y),before=Math.hypot(previousX,previousY);
          const turn=Math.atan2(previousX*y-previousY*x,previousX*x+previousY*y);
          if(Math.min(near,before)>.32&&Math.max(near,before)<1.24&&Math.abs(turn)<1.55)
            winding+=turn;
          handed=winding<0?-1:1;
        }
        goal=Math.min(1,Math.abs(winding)/tau);
        for(let i=0;i<count;i++){
          if(goal*6+.04>=i+1)light(i);else lit&=~(1<<i);
          ring(i,count,.7,handed);
        }
        break;
      }
      case '11d':
        // Two water drops race across the sheet. The second has to land
        // while the first crest can still be met, on the opposite side.
        count=2;
        if(fresh){
          const offset=x<0?0:2;
          waves.setComponent(offset,T.MathUtils.clamp(x,-.91,.91));
          waves.setComponent(offset+1,time);
          light(offset/2);
        }
        for(let i=0;i<2;i++){
          if(!celebrate&&time-waves.getComponent(2*i+1)>1.55)lit&=~(1<<i);
          mark(i,i ? .67 : -.67,0);
        }
        break;
      case 'entities':{
        // Throw the sky into each outer cradle. The positions are those
        // of the actual tips, including their bob, gaze and compact pose.
        count=2;
        for(let i=0;i<2;i++){
          const body=uniforms.uSeats.value[2*i];
          const cx=body.x+body.z*.18*T.MathUtils.clamp(frame.x-body.x,-.8,.8);
          const cy=body.y+body.z*(-.225+.18*T.MathUtils.clamp(frame.y-body.y,-.8,.8));
          mark(i,cx/k,cy/k);
          if(active&&released&&Math.hypot(x-cx/k,y-cy/k)<.36)light(i);
        }
        break;
      }
    }
    if(count&&stage!=='10d'){
      let filled=0;
      for(let i=0;i<count;i++)if(lit&(1<<i))filled++;
      goal=filled/count;
    }
    if(count&&lit===(1<<count)-1&&!celebrate)celebrate=3.5;
    previousX=x;previousY=y;
    if(!down)gripped=false;
    for(let i=0;i<marks.length;i++)if(lit&(1<<i))marks[i].z=2;
    const fade=celebrate>0?T.MathUtils.smoothstep(celebrate,0,.68):1;
    play.x=fade*(1-T.MathUtils.smoothstep(phase,stop+.25,stop+.99));
    play.y+=(goal*fade-play.y)*(1-Math.exp(-dt*7));
    play.z=T.MathUtils.smoothstep(celebrate,0,.8)*(1-T.MathUtils.smoothstep(celebrate,3.05,3.5));
    play.w=handed;
    if(celebrate>0&&(celebrate-=dt)<=0)reset();
  }
  return {paint,reset};
}

// The light in each hand, the moving release targets and the creatures
// use the same pose. Keep all three in step even during a resize.
function poseBeings(seats,time,aspect,seed){
  const stretch=Math.min(aspect,1.72),compact=1-T.MathUtils.smoothstep(stretch,.6,1.35);
  for(let id=-1;id<=1;id++){
    const beat=time*(.87+.14*id)+3*id+seed*2*Math.PI;
    const sx=.57*stretch*id+.06*Math.cos(.61*beat);
    const sy=.12+.045*Math.sin(beat)+(.11+.34*compact)*id+.06*Math.sin(.72*beat);
    const size=.76+.05*Math.sin(beat)+(id===0 ? .27 : -.27*compact);
    seats[id+1].set(sx,sy,size,beat);
  }
}

// One path for the offered jewel and the light cradling it.
const OFFER=`
uniform vec3 uThrow;
uniform vec4 uSeats[3];
#ifdef OUTER_PLAY
uniform vec4 uMarks[6]; // anchor xy, availability and light pulse
uniform vec4 uPlay;     // visibility, progress, resolution, direction
uniform vec4 uWaves;
float crest(float x,float age){
  float r=abs(x)-age*.82;
  return sin(r*13.)*exp(-3.8*abs(r))*max(0.,1.-age*.35);
}
#endif
vec2 offered(vec2 seat,vec2 gaze,float stretch,float aspect,float size){
  float flight=smoothstep(0.,1.,uThrow.z);
  vec2 target=vec2(uThrow.x*stretch,uThrow.y)-seat;
  #ifdef OUTER_PLAY
  target=(uThrow.xy*vec2(aspect,1.)-seat)/size-vec2(0.,-.225)-.18*gaze;
  #endif
  return vec2(0.,-.225)+.18*gaze+target*(1.-flight)+vec2(0.,.32*sin(flight*3.14159));
}`;
export const BEYOND=`
${OFFER}
uniform vec4 uLevels; // prism, engine, number of dimensions, beings
uniform vec4 uHand;   // position, pressure, local phase of the current sky
uniform sampler2D uHome;
uniform float uHomeAspect;
vec3 spectrum(float hue){
  return .53+.47*cos(6.283185*(hue+vec3(0.,-.3333,-.6667)));
}
float hashCell(vec2 cell){
  vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float diamonds(vec2 uv){
  float seed=hashCell(floor(uv));
  vec2 p=fract(uv)-.5+.64*(fract(seed*vec2(91.4,76.2))-.5);
  return smoothstep(.6,1.,seed)*exp2(-dot(p,p)*104.);
}
vec3 horizon(vec2 q){
  float now=uTime*.32;
  #ifdef OUTER_PLAY
  vec2 field=q;
  float extent=min(1.,uLens.x/uLens.y);
  vec3 glass=vec3(0.);
  if(uLevels.y<1.){
    // Cut a triangle into each colour band. Once struck, the prism
    // lenses the cloth behind it. Three beams recombine as a white arc.
    for(int i=0;i<3;i++){
      vec4 m=uMarks[i];
      vec2 v=field/extent-m.xy;
      float edge=max(-v.y,abs(v.x)*.866+.5*v.y)-.074;
      float charged=step(1.5,m.z);
      float flare=.22+.14*sin(3.*uTime+float(i))+.49*charged;
      vec3 ink=spectrum(float(i)/3.);
      glass+=ink*(.12+.3*charged)*exp(-3.*length(v));
      glass+=vec3(.98,.96,.85)*flare*exp(-85.*abs(edge));
      glass-=.45*exp(-80.*abs(edge-.025));
      float distortion=.06+.29*charged+.12*m.w;
      q+=uPlay.x*distortion*extent*vec2(v.y,-v.x)/(.17+dot(v,v));
      float ray=abs(v.y-.18*sin(v.x*4.+now+2.*float(i)));
      glass+=.35*ink*charged*exp(-60.*ray);
    }
    q.y+=.15*uPlay.z*sin(5.*field.x+now);
  }
  #endif
  vec2 pull=vec2(uHand.x*uLens.x/uLens.y,uHand.y);
  vec2 dist=q-pull;
  q+=.07*dist*uHand.z/(.12+dot(dist,dist));
  float twist=.17*sin(now+.68*q.x)+.05*cos(2.7*q.y-now);
  vec2 r=q+twist;
  float bend=.29*sin(r.x*1.3+now)+.11*sin(2.7*r.y+1.9*r.x-now);
  float hue=.45*(r.y+bend)+.14*r.x+.12*now;
  vec3 silk=spectrum(hue);
  float fold=abs(sin(9.4248*hue+.22*sin(r.x*2.2+r.y-now)));
  vec3 pearl=spectrum(.34+hue-.07*fold);
  vec3 arc=mix(.16+.73*silk,.33+.59*pearl,.24*fold);
  #ifdef OUTER_PLAY
  arc+=glass*uPlay.x+.54*uPlay.z*exp(-35.*abs(field.y-.28*cos(2.*field.x-now)));
  #endif
  arc*=.92+.16*sin(fold*4.-2.);
  arc+=.16*exp(-32.*fold)+.09*pow(fold,28.);
  if(uLevels.y==0.)return arc;
  // When the band turns edge-on its colours remain in the construction
  // lines. The floor and ceiling are two views of one rippling membrane.
  float t=uTime*.36;
  float ripple=smoothstep(10.,11.,uLevels.z);
  vec2 b=q+.04*uHand.xy;
  b.y+=ripple*.10*sin(b.x*5.+t+2.5*b.y)*cos(4.*b.y-t);
  #ifdef OUTER_PLAY
  if(ripple>0.&&uLevels.w==0.){
    float w1=crest(field.x/extent-uWaves.x,uTime-uWaves.y);
    float w2=crest(field.x/extent-uWaves.z,uTime-uWaves.w);
    b.y+=uPlay.x*(.22*(w1+w2)+.16*uPlay.z*cos(12.*length(field)-8.*uTime));
  }
  #endif
  float z=1./(.11+abs(b.y));
  vec2 uv=vec2(b.x*z,z+t*.44)*3.;
  vec2 g=abs(fract(uv-.5)-.5)/max(fwidth(uv),vec2(.001));
  float grid=(1.-smoothstep(.1,1.1,min(g.x,g.y)))*smoothstep(.08,.64,abs(b.y));
  float dusk=uLevels.w;
  vec3 night=mix(vec3(.008,.014,.053),vec3(.034,.012,.103),dusk);
  night+=(.02+.14*silk)*(.6+.6*dusk)*exp(-1.5*length(b));
  night+=spectrum(.66+.1*b.x+.14*sign(b.y))*.18*exp(-abs(b.y)*12.);
  night+=.24*(.3+.7*silk)*grid*(1.-dusk);
  night+=diamonds(18.*q+vec2(0.,-.14*t))*(.2+.45*pearl);
  night+=.42*dusk*diamonds(q*36.+vec2(.2*t,0.))*silk;
  if(dusk>0.){
    vec2 seat=uSeats[1].xy;
    vec2 gaze=clamp(uHand.xy-seat,vec2(-.8),vec2(.8));
    float size=uSeats[1].z;
    vec2 point=seat+offered(seat,gaze,min(1.72,uLens.x/uLens.y),uLens.x/uLens.y,size)*size;
    vec2 near=(q-point)/.071;
    float radius=dot(near,near);
    vec3 gem=vec3(.13,.56,1.)*.23;
    if(radius<1.&&uHomeAspect>0.){
      vec2 st=.5+.5*near*vec2(1./uHomeAspect,1.);
      gem+=pow(texture(uHome,st).rgb,vec3(.4545));
    }
    night+=vec3(1.,.57,.18)*exp(-.56*radius)*dusk*.35;
    night+=dusk*gem*(1.-smoothstep(.65,1.,radius));
    #ifdef OUTER_PLAY
    // When both cradles have caught the jewel they share its light.
    // A pair of curved bridges meets at the live view of the first sky.
    if(uPlay.z>0.&&dusk==1.)for(int i=0;i<2;i++){
      vec2 tip=uMarks[i].xy*extent;
      vec2 chord=point-tip;
      float s=clamp(dot(field-tip,chord)/max(.0001,dot(chord,chord)),0.,1.);
      vec2 line=mix(tip,point,s);
      line.y+=.26*sin(s*3.14159);
      float d=length(line-field);
      night+=dusk*uPlay.z*spectrum(.15+.24*s-.08*uTime)*(.48+.4*cos(27.*s-5.*uTime))*exp(-43.*d);
    }
    #endif
  }
  return mix(arc,night,uLevels.y);
}
// A different optical world for every drop. Find it in deformed, local
// coordinates so the image moves with the spring, not with the screen.
vec3 interior(vec3 pos,vec3 n,vec3 rd,float facing,vec3 liquid){
  float best=1e3;
  int id=0;
  vec3 local=vec3(0.);
  for(int i=0;i<count;i++){
    vec3 d=pos-uBlob[i].xyz;
    d-=uPull[i]*dot(d,uPull[i]);
    float gap=length(d)-uBlob[i].w;
    if(gap<best){id=i;local=d/uBlob[i].w;best=gap;}
  }
  float t=uTime*.17+uHand.w;
  float seed=fract(float(id)*.618034+uHand.w);
  vec2 v=local.xy*.8+.18*n.xy+.24*rd.xy;
  vec2 p=v*(.81+.28*dot(v,v));
  float f=length(p),angle=atan(p.y,p.x+.00001);
  float glow=diamonds(p*13.-rd.xy);
  vec3 ink=spectrum(seed+.20*f+.035*t);
  vec3 depth=.02+.84*glow*(.42+.58*ink);
  float phase=t*(.61+seed)+6.*seed;
  int design=(id+int(floor(6.*uHand.w)))%6;
  if(id==14&&uHomeAspect>0.){
    vec2 uv=.5+.63*p*vec2(1./uHomeAspect,1.);
    depth+=1.25*pow(texture(uHome,clamp(uv,.001,.999)).rgb,vec3(.4545));
  }else if(design==0){
    float arms=1.+cos(3.*angle+5.6*log(.05+f)-phase);
    depth+=(.35+.65*ink)*arms*exp(-3.*f)*(.45+.55*hashCell(floor(p*96.)));
    depth+=vec3(1.,.78,.58)*exp(-11.*f);
  }else if(design==1){
    vec2 a=p*(2.+.23*sin(phase));
    for(int i=0;i<3;i++){
      a=abs(a)/max(.20,dot(a,a))-vec2(.8,.64);
      depth+=ink*.55*exp(-18.*abs(length(a)-.65));
    }
  }else if(design==2){
    depth+=ink*exp(-14.*f);
    for(int i=1;i<=3;i++){
      float size=.22*float(i),a=phase*2./size;
      depth+=.24*ink*exp(-105.*abs(f-size));
      depth+=vec3(1.,.72,.27)*exp(-25.*length(p-size*vec2(cos(a),sin(a))));
    }
  }else if(design==3){
    float fork=sin(13.*angle+3.*sin(7.*f-phase)+.4*cos(39.*f+phase));
    depth+=(ink+.34)*exp(-8.*abs(fork))*(.9-.8*f);
  }else if(design==4){
    vec2 a=p*7.;
    for(int i=0;i<3;i++){
      a+=sin(a.yx+vec2(phase,-phase));
      depth+=.35*ink*exp(-2.4*abs(sin(a.x)+cos(a.y)));
    }
  }else{
    vec2 cell=fract((p-.04*phase)*4.)-.5;
    depth+=ink*(.4*exp(-38.*min(abs(cell.x),abs(cell.y)))+.7*exp(-64.*dot(cell,cell)));
  }
  float edge=pow(1.-facing,1.9);
  vec3 shine=spectrum(.3+edge-.23*pos.y+.09*t)*edge*uLevels.x;
  return liquid+.58*depth*smoothstep(.14,.82,facing)*(1.-smoothstep(.5,1.18,f))+.78*shine;
}
`;

const THREADS=`
${OFFER}
uniform vec4 uLevels,uHand;
uniform float uTime;
uniform vec3 uLens;
uniform vec2 uSpin;
varying vec3 tint;
const float tau=6.283185;
mat2 spin(float angle){
  float c=cos(angle),s=sin(angle);
  return mat2(c,s,-s,c);
}
vec3 dye(float h){
  return .52+.48*cos(tau*(h+vec3(0.,-.3333,-.6667)));
}
// Each new axis duplicates the previous figure and joins corresponding
// vertices. All 192 edges of the 6-cube fit this one immutable buffer.
vec3 higher(float edge,float u,out float gain,out float hue){
  int axis=int(edge)/32;
  int bits=int(edge)%32;
  float d=uLevels.z;
  float fifth=smoothstep(4.,5.,d),sixth=smoothstep(5.,6.,d);
  float strength=1.;
  float a[6];
  for(int i=0;i<6;i++){
    if(i==axis)a[i]=2.*u-1.;
    else{
      a[i]=float(bits%2)*2.-1.;
      bits/=2;
    }
    if(i>=4){
      float amount=i==4?fifth:sixth;
      if(axis==i||a[i]>0.)strength*=amount;
      a[i]*=amount;
    }
  }
  float t=.36*uTime+uHand.w*tau;
  vec4 b=vec4(a[0],a[1],a[2],a[3]);
  vec2 c=vec2(a[4],a[5]);
  b.xw=spin(t+uSpin.x)*b.xw;
  b.zy=spin(.71*t+uSpin.y)*b.zy;
  vec2 x=spin(fifth*(.7+.52*sin(t)))*vec2(b.y,c.x);
  vec2 y=spin(sixth*(1.+.48*cos(t)))*vec2(b.z,c.y);
  b.y=x.x;b.z=y.x;
  vec3 p=b.xyz*(.346/(1.15-.27*b.w-.12*x.y-.10*y.y));
  p.xz=spin(.48*t)*p.xz;
  #ifdef OUTER_PLAY
  float build=uPlay.x*uPlay.y,answer=uPlay.x*uPlay.z;
  // Keep the current shape while the next one emerges. uPlay.x fades
  // the solved figure out across the seam, even on an aborted ascent.
  float puzzle=uLevels.y==1.&&uLevels.w<1.?floor(d):0.;
  if(puzzle==4.){
    // Pull the nested cubes through each other. A strand joining the
    // two halves must stretch, so use its actual fourth coordinate.
    p.x+=uPlay.w*a[3]*(.32*build+.26*answer*sin(t*5.));
    p.yz=spin(a[3]*answer*1.3)*p.yz;
  }else if(puzzle==5.){
    p.x+=a[4]*uPlay.w*(.48*build+.2*answer);
    p.yz=spin(.92*build*a[4])*p.yz;
    p.xy=spin(answer*1.4*sin(t*3.))*p.xy;
  }else if(puzzle==6.){
    // Each corner unfolds another pair of the cube's six axes.
    for(int i=0;i<3;i++){
      float amount=uPlay.x*step(1.5,uMarks[i].z)*(1.-uMarks[i].w*uMarks[i].w);
      p.xy+=uMarks[i].xy*amount*.19*(a[i]+a[i+3]);
    }
    p.xz=spin(answer*1.4)*p.xz;
  }
  #endif
  // Beyond six the hidden axes curl the edges into flowers, split into
  // counter-rotating partners and finally undulate as a sheet. These are
  // artistic projections, not a physical simulation of the extra dimensions.
  float bend=smoothstep(6.,7.,d),twin=smoothstep(7.,8.,d),turn=smoothstep(8.,9.,d);
  float ring=smoothstep(9.,10.,d),wave=smoothstep(10.,11.,d);
  p*=1./(1.12-.19*p.z);
  hue=float(axis)/6.+.28*p.z+.05*t;
  gain=strength*(1./(1.+.72*fifth+.86*sixth))*(1.+.55*p.z);
  if(bend>0.){
    // Keep neighbouring strands on the same sheet. Folding each edge
    // separately turns the flower into a ball of noise at header scale.
    float side=mod(edge,2.);
    float lane=floor(mod(edge,32.)*.5)/15.-.5;
    float phi=tau*u;
    float theta=float(axis)*tau/6.;
    float pulse=t*.72+theta*2.;
    float petals=.5-.5*cos(phi);
    float radius=.13+.55*petals+.09*lane;
    float tilt=.28*sin(pulse)+.5*lane;
    float turnBack=twin*side;
    float arc=theta+.46*t+uSpin.x+tilt*.21-twin*side*(t+.6);
    vec3 petal=vec3(radius,.15*sin(phi)+.16*lane,.32*sin(phi+tilt));
    petal.yz=spin(.59*tilt+turn*2.*phi+turn*.85*t+uSpin.y)*petal.yz;
    petal.xy=spin(arc+.32*turn*sin(phi+.24*t)+ring*1.8*radius)*petal.xy;
    petal.xz=spin(.29*sin(.53*t)+.5*uSpin.y)*petal.xz;
    petal.y+=wave*.115*sin(10.*petal.x+t)*cos(5.*petal.z-1.8*t);
    petal.x+=wave*.095*sin(9.*petal.y-t*1.3+lane);
    #ifdef OUTER_PLAY
    if(puzzle==7.){
      // Lift the individual petals off the sheet as they open.
      vec4 m=uMarks[axis];
      float bloom=uPlay.x*.53*step(1.5,m.z)*(1.-m.w*m.w);
      petal.xy=mix(petal.xy,m.xy*petals*1.36,bloom);
      petal.z+=petals*bloom*sin(phi+2.*t);
      petal.xy=spin(.68*answer*sin(2.*t))*petal.xy;
    }else if(puzzle==8.){
      float mirror=2.*side-1.;
      petal.x+=mirror*(build*.43+answer*.14);
      petal.y+=uPlay.x*uHand.z*.33*uHand.y;
      petal.xy=spin(answer*mirror*.56)*petal.xy;
    }else if(puzzle==9.){
      // Unpick the spinning braid, one eye at a time.
      float stitch=(float(axis)+u)/6.;
      vec3 lace=vec3((stitch-.5)*1.84,.30*cos(3.*tau*stitch+.7*side+.6*t),
                     .17*sin(3.*tau*stitch+lane));
      lace.y+=.05*lane+.14*answer*sin(6.*tau*stitch-4.*t);
      petal=mix(petal,lace,.79*build);
    }else if(puzzle==10.){
      petal.xy=spin(uPlay.w*(3.2*build*radius+answer*2.*sin(3.*t)))*petal.xy;
      petal.z+=.16*build*cos(4.*phi+uPlay.w*t);
    }else if(puzzle==11.){
      float a1=crest(petal.x-uWaves.x,uTime-uWaves.y);
      float a2=crest(petal.x-uWaves.z,uTime-uWaves.w);
      petal.y+=.39*uPlay.x*(a1+a2);
      petal.z+=.26*answer*sin(12.*length(petal.xy)-8.*uTime);
    }
    #endif
    petal*=1./(1.03-petal.z*.29);
    p=mix(p,petal,bend);
    hue=mix(hue,theta/tau+.28*petals+.08*lane+.10*t+.5*turnBack,bend);
    gain=mix(gain,(1.+.68*petal.z)*(.12+.17*petals+.16*abs(lane)),bend);
  }
  #ifdef OUTER_PLAY
  hue+=.22*answer+.06*build;
  gain*=1.+.29*answer;
  #endif
  return p;
}
vec3 living(float row,float u,out float hue,out float gain){
  float id=floor(row/64.)-1.;
  float strand=mod(row,64.);
  float key=fract(strand*.618034);
  float centre=1.-abs(id);
  vec4 pose=uSeats[int(id)+1];
  float beat=pose.w;
  float stretch=min(uLens.x/uLens.y,1.72);
  vec2 seat=pose.xy;
  vec2 gaze=clamp(uHand.xy-seat,vec2(-.8),vec2(.8));
  float phase=u*tau;
  float w=key*tau;
  float energy=.5+.5*cos(beat);
  float squeeze=pose.z;
  vec3 p;
  hue=.46+.20*id+.18*key+.047*energy;
  gain=.33;
  if(strand<30.){
    // A folded, translucent bell. The pleats repeatedly inflate as the
    // filaments pull the creature along, like a swimming sea nettle.
    float arc=(strand+1.)*.052;
    float scar=.89+.11*cos(8.*phase+2.1*arc+beat);
    float width=(.31+.05*energy)*sin(arc)*scar;
    p=vec3(cos(phase)*width,.06+.31*cos(arc)+.04*sin(phase*4.+beat)*sin(arc),
           sin(phase)*width);
    p.y+=.23*p.z;
    p.xy+=gaze*.06;
    gain=.12+.19*pow(abs(sin(phase)),6.)+.48*pow(arc/1.56,17.);
  }else if(strand<55.){
    float angle=w+beat*.41;
    float root=.25+.055*energy;
    float twist=.052*sin(8.*u-2.2*beat+w);
    p=vec3(cos(angle)*(root-.17*u),.06-(.42+.24*key)*u,sin(angle)*root);
    p.xy+=gaze*(.06+.14*u);
    p.x+=u*(twist+.13*sin(4.*u+beat+w)+.05*cos(6.*u-beat));
    p.y+=.16*p.z+.055*u*cos(w+beat);
    gain=(.46-.39*u)+.72*exp(-110.*abs(u-fract(.20*beat+key)));
    hue+=.22*u;
  }else if(strand<61.){
    // Small pairs of tracking lights, cradled in a common crescent.
    float side=mod(strand,2.)*2.-1.;
    float radius=.014+.006*floor((strand-55.)*.5);
    p=vec3(.085*side+radius*cos(phase),.134+radius*sin(phase),.32);
    p.xy+=.10*gaze;
    gain=.42;hue=.11+.38*centre;
  }else{
    // Two outer arms form a cradle for a spark. A throw follows the hand
    // from one creature to another, without touching the physical cursor.
    float side=mod(strand,2.)*2.-1.;
    p=vec3(side*(.31+.14*sin(3.14*u)-.29*u*u),.03-.50*u+.21*u*u,.15);
    p.xy+=gaze*(.06+.12*u);
    hue=.10+.07*sin(beat);gain=.83;
    if(strand==63.){
      p=vec3(.067*cos(phase),-.225+.064*sin(phase),.26);
      p.xy+=.18*gaze;
      if(centre>.5){
        p.xy=offered(seat,gaze,stretch,uLens.x/uLens.y,squeeze)+vec2(.067*cos(phase),.064*sin(phase));
      }
      gain=.81;
    }
  }
  #ifdef OUTER_PLAY
  float fed=step(1.5,uMarks[id<0.?0:1].z)*(1.-centre);
  if(strand<55.&&uLevels.w==1.){
    p.x*=1.+.15*fed+.22*uPlay.z*cos(2.*beat);
    p.y+=.10*uPlay.z*sin(phase+uTime*2.);
    hue+=fed*.19+uPlay.z*.15;
    gain*=1.+.42*fed+.36*uPlay.z;
  }
  #endif
  p.xy=p.xy*squeeze+seat;
  return p;
}
void main(){
  float aspect=uLens.x/uLens.y;
  float row=position.x,u=position.y;
  #ifdef OUTER_PLAY
  if(row>=203.){
    // A breathing broken halo becomes a solid gold seal, with a white
    // pulse on contact. Draw it in the existing filament pass.
    int i=int(row)-203;
    vec4 mark=uMarks[i];
    if(mark.z==0.||uPlay.x==0.||uLevels.y<1.){
      gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;tint=vec3(0.);return;
    }
    float closed=step(1.5,mark.z);
    float phase=uTime*1.45+float(i)*.63;
    float near=1.-smoothstep(.08,.31,length(mark.xy-uHand.xy*vec2(aspect,1.)/min(aspect,1.)));
    float radius=.080+.011*sin(phase*2.)+.05*mark.w+.016*near;
    float theta=u*tau;
    vec2 glyph=vec2(cos(theta),sin(theta));
    // The dots trace the kind of movement the figure expects.
    float puzzle=floor(uLevels.z);
    if(uLevels.w==1.)glyph.y*=.84;
    else if(puzzle==4.)glyph/=max(abs(glyph.x),abs(glyph.y));
    else if(puzzle==5.)glyph.x*=1.36;
    else if(puzzle==6.)glyph*=1.-.21*sin(theta*3.);
    else if(puzzle==7.)glyph*=1.+.28*cos(theta*6.);
    else if(puzzle==8.)glyph.x+=.24*cos(2.*theta)*sign(mark.x);
    else if(puzzle==9.)glyph=vec2(.65*glyph.x,1.36*glyph.y);
    else if(puzzle==10.)glyph=spin(phase*uPlay.w)*glyph*(.48+.84*u);
    else if(puzzle==11.)glyph*=1.+.24*sin(phase*3.);
    vec2 p=(mark.xy+radius*glyph)*min(aspect,1.);
    float pulse=.26+.62*pow(abs(cos(4.*theta-phase*6.)),8.);
    float energy=mix(pulse,.62,closed)*min(mark.z,1.)+.5*mark.w+.24*near;
    tint=mix(vec3(.34,.84,1.),vec3(1.,.61,.19),closed)*uPlay.x*energy;
    gl_PointSize=clamp(uLens.y*2./uLens.z/120.,4.5,10.);
    gl_Position=vec4(p.x/aspect,p.y,0.,1.);
    return;
  }
  #endif
  float power,hue,life,colour;
  vec3 q=higher(min(191.,row),u,power,hue);
  q*=min(1.,aspect);
  float e=uLevels.w;
  vec3 c=dye(hue)*.86+.14;
  if(e>0.){
    vec3 creature=living(min(row,191.),u,colour,life);
    q=mix(q,creature,e);
    q.xy+=.065*sin(e*3.14159)*vec2(sin(row*.2+uTime),cos(row*.2-uTime));
    c=mix(c,.14+.90*dye(colour),e);
    power=mix(power,life,e);
  }
  // Free axis handles register each new dimension in the top left.
  // They fold back into the light once the operators appear.
  if(row>=192.){
    float n=row-192.;
    float angle=n*2.39996+.25*sin(uTime*.39+n);
    float length=.075+.056*fract(n*.41+.2);
    vec2 dir=vec2(cos(angle),sin(angle));
    q=vec3(vec2(-min(.72*aspect,1.30),.56)+dir*u*length,.1);
    c=.09+.96*dye(n/11.+.04);
    power=smoothstep(n,n+1.,uLevels.z)*(1.-e)*(.17+1.28*pow(u,36.));
  }
  q.xy+=.065*uHand.z*uHand.xy*(1.-e);
  float density=clamp(uLens.y*2./uLens.z/840.,.7,2.);
  float core=pow(abs(2.*u-1.),26.);
  float light=power*uLevels.y;
  gl_PointSize=density*(4.8+core*(4.2-2.*e));
  tint=c*light*(.39+.14*core);
  gl_Position=vec4(q.x/aspect,q.y,clamp(-.45*q.z,-.8,.8),1.);
}
`;

const GLOW=`
varying vec3 tint;
void main(){
  vec2 v=gl_PointCoord-.5;
  float d=dot(v,v);
  gl_FragColor=vec4(tint*(exp(-54.*d)+.23*exp(-12.*d)),1.);
}
`;

// One point per filament sample. The same vertices carry all eight
// projections, then become the bells, threads and arms. No frame-by-frame
// geometry uploads and no render loop independent of the existing sky.
function threads(scene,uniforms,zonePlay){
  const rows=192+11,samples=72;
  const data=new Float32Array((rows*samples+(zonePlay?6*60:0))*3);
  for(let i=0;i<rows;i++)for(let k=0;k<samples;k++){
    const j=3*(i*samples+k);data[j]=i;data[j+1]=k/(samples-1);
  }
  if(zonePlay)for(let i=0;i<6;i++)for(let k=0;k<60;k++){
    const j=3*(rows*samples+i*60+k);data[j]=rows+i;data[j+1]=k/60;
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(data,3));
  const material=new T.ShaderMaterial({uniforms,vertexShader:THREADS,fragmentShader:GLOW,
    defines:zonePlay?{OUTER_PLAY:1}:{},
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false});
  const cloud=new T.Points(geo,material);
  cloud.visible=false;cloud.frustumCulled=false;
  scene.add(cloud);
  return cloud;
}

export function beyond(scene,surface,shards,{outerLevels=false,home,seed=0,zonePlay=true}){
  const state=ascent(),uniforms=surface.uniforms;
  const levels=new T.Vector4(),hand=new T.Vector4(0,0,0,(seed>>>0)/4294967296);
  const spin=new T.Vector2(),spark=new T.Vector3(0,0,1);
  Object.assign(uniforms,{
    uLevels:{value:levels},uHand:{value:hand},uSpin:{value:spin},
    uHome:{value:null},uHomeAspect:{value:0},uThrow:{value:spark},
    uSeats:{value:Array.from({length:3},()=>new T.Vector4())}
  });
  const games=zonePlay?lightGames(uniforms):null;
  if(games)surface.defines.OUTER_PLAY=1;
  let points=null,enabled=false,previousX=0,previousY=0;
  function setOuterLevels(on){
    if(enabled===on)return;
    enabled=on;
    state.preview('white');games?.reset();
    if(enabled){
      points??=threads(scene,uniforms,zonePlay);
      surface.defines.BEYOND=1;
    }else{
      delete surface.defines.BEYOND;
      points.visible=false;
      shards.visible=true;
      uniforms.uHome.value=null;
    }
    surface.needsUpdate=true;
  }
  setOuterLevels(outerLevels);
  return {
    setOuterLevels,
    get stage(){return state.stage;},
    preview(stage){state.preview(enabled?stage:'white');games?.reset();},
    // The observatory owns the render target. Detach its texture before
    // the room releases the materials and their private maps.
    dispose(){uniforms.uHome.value=null;},
    paint(frame){
      if(!enabled)return;
      const {dt,x,y,down,pressed,cast}=frame;
      const phase=state.update(cast,dt);
      if(phase>9)poseBeings(uniforms.uSeats.value,uniforms.uTime.value,frame.aspect,hand.w);
      games?.paint(frame,state.stage,phase);
      levels.set(Math.min(1,phase),T.MathUtils.smoothstep(phase,1,2),
        T.MathUtils.clamp(phase+2,4,11),Math.max(0,phase-9));
      const image=home?.();
      uniforms.uHome.value=image??null;
      uniforms.uHomeAspect.value=image?image.image.width/image.image.height:0;
      hand.x=x;hand.y=y;
      hand.z+=(Number(down)-hand.z)*(1-Math.exp(-dt*8));
      if(down){
        if(!pressed){
          spin.x+=(x-previousX)*3;spin.y+=(y-previousY)*3;
        }
        if(phase>9)spark.set(x,y,0);
        previousX=x;previousY=y;
      }else{
        if(games&&frame.released&&cast&&phase>9)spark.set(x,y,0);
        spark.z=Math.min(1,spark.z+dt*.94);
      }
      points.visible=phase>1;
      shards.visible=phase<2;
    }
  };
}
