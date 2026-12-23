// Distant events are lensed with the background. Each is a single bounded
// population of stars. No timers, DOM overlays or emitter queues per event.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

export const phenomena=['shock front','pulsar','wind nebula','comet fragments',
  'polar curtain','ejecta','binary merger','planetary nebula','interstellar dust',
  'light echo','magnetic loops','shepherd moons','meteor train','stellar nursery',
  'eclipse corona','gravitational waves','jets','globular cluster','radio wave','spiral wake'];

// A different scene unfolds on a sustained cast. The three gestures also
// work between objects. Never make the user hold a particular spot to play.
const signatures={ocean:4,void:16,sun:10,rings:11,whorl:6,spiral:19,station:18,
  shuttle:12,saucer:9,telescope:13,tug:3,sail:8,lander:5,ark:7,habitat:15,
  voyager:1,explorer:2,asteroid:0,skiff:3,clipper:14,relic:17,rover:8,yard:11,
  courier:12,capsule:0,sky:9,sputnik:18,apollo:5,cassini:11,webb:13,pioneer:1,
  horizons:8,juno:4,soyuz:12,world:4,star:10,cloud:7,rogue:15};

export function skyEvents(first=0){
  let next=4.7,pass=first,last=null,triggered=false,turn=0,stroke=0;
  let x=0,y=0,angle=null,swaps=0,dir=0,startX=0;
  // One event at a time per layer. Deliberate gestures take priority.
  return (time,cast,aim,kind)=>{
    if(last!==cast){
      last=cast;triggered=false;turn=stroke=swaps=dir=0;angle=null;
      startX=x=aim.x;y=aim.y;
    }
    if(cast?.held&&!triggered){
      const dx=aim.x-x,dy=aim.y-y,d=Math.hypot(dx,dy);
      if(d>.035){
        const a=Math.atan2(dy,dx);
        if(angle!==null)turn+=Math.atan2(Math.sin(a-angle),Math.cos(a-angle));
        if(Math.abs(dx)>.028&&Math.sign(dx)!==dir){
          if(dir&&Math.abs(startX-x)>.45)swaps++;
          startX=x;dir=Math.sign(dx);
        }
        angle=a;stroke+=d;x=aim.x;y=aim.y;
      }
      const circle=stroke>2.25&&Math.abs(turn)>5.05&&swaps<3;
      if(circle||swaps>=3||cast.age>2.15){
        triggered=true;
        const code=swaps>=3?12:circle?(turn>0?19:15):signatures[kind]??9;
        next=time+10;
        return {code,x:aim.x,y:aim.y,spell:true};
      }
    }
    if(!cast&&time>=next){
      const k=pass++,code=(7*k+3)%phenomena.length;
      next=time+7.8+1.6*Math.sin(k*1.7);
      return {code,x:1.86*Math.sin(k*2.4+.6),y:1.06*Math.cos(k*3.7),spell:false};
    }
    return null;
  };
}

const drift=/* glsl */`
  uniform int kind;
  uniform float age,resolution,signum,power;
  varying vec3 light;
  varying float soft;
  const float tau=6.283185307;
  vec2 unit(float a){return vec2(cos(a),sin(a));}
  float sq(float a){return a*a;}
  void main(){
    float t=age,u=position.x,v=position.y,w=position.z;
    float a=u*tau,h=2.*v-1.,j=2.*w-1.,r=sqrt(max(0.,1.-h*h));
    float sector=floor(7.*u);
    vec3 p=vec3(unit(a)*r,h);
    float warm=w,lum=.65;
    float pulse=.7+.3*sin(16.*t+a);
    // Project the cloud in 3D. Reuse the front with different differential
    // velocities for the two lobes, low surface brightness in the interior.
    if(kind==0){
      p*=(.08+1.34*pow(t,.64))*(1.+.09*j+.08*sin(a*7.+h*11.));
      warm=smoothstep(-.5,.5,j);lum=.87-.45*t;
    }else if(kind==1){
      float sweep=4.7*t+v*.49,side=sign(j);
      p=vec3(unit(sweep)*side*u*(1.8+.3*w),h*.21);
      p.xy+=unit(sweep+1.57)*(.09*u*j+.012*h);warm=.07;lum=.38+1.65*u*u;
    }else if(kind==2){
      float shell=pow(w,.4)*(.15+1.23*t);
      p.xy=unit(a+2.7*h+1.83*t)*shell*(.52+.26*h);
      p.z=h*shell;p.x+=.56*sin(h*3.+4.*t);warm=.56+.42*h;
    }else if(kind==3||kind==12){
      float k=floor(u*17.),s=fract(17.*u),speed=.77+.26*sin(13.*k);
      float age=t*1.75*speed-.47*fract(3.712*k);
      float dx=(age-.5)*7.-s*(.88+.33*w);
      p=vec3(dx,(kind==3?.15:1.28)*sin(23.75*k)+.08*h*s-.14*dx,.13*j);
      if(kind==3)p.y+=.31*sin(k)*dx-.046*dx*dx;
      warm=kind==3?.29:.68;lum=4.6*exp(-s*5.)*(.8+.2*cos(51.*age));
    }else if(kind==4){
      float x=(u-.5)*3.72,fold=sin(4.*x+t*7.)+.41*cos(9.*x-3.*t);
      p=vec3(x,.17*fold+.55*w*w+.26*x*x-.34,.7*cos(x*2.+t));
      p.y+=h*.018;warm=.1+.58*w;lum=.7*(1.-w)*(.8+.2*cos(a*18.));
    }else if(kind==5){
      p*=t*(.42+1.57*w);p.y-=.75*t*t;
      p.z+=.4*sign(j)*sin(2.*a);warm=1.-w;lum=.38+.71*w;
    }else if(kind==6){
      float s=sign(j),phase=t*5.+3.9*t*t;
      p*=.13+.64*pow(t,4.);
      p.xy+=unit(phase-.93*abs(j))*s*(1.02-t);
      warm=step(0.,j);lum=.37+.75*t;
    }else if(kind==7){
      float radius=(.19+1.22*abs(h))*(.62+.52*t);
      p=vec3(radius*r*unit(a),h*1.65)*(1.+.075*j);
      p.y+=.57*p.z;warm=.15+.76*abs(h);
    }else if(kind==8){
      p=vec3(3.1*h+.62*t,.19*sin(6.*h+t*4.)+.22*j+.16*sin(a*3.+h*11.),r*cos(a));
      p.y+=.11*h*h;warm=.82-.64*v;lum=.25+.8*pow(w,7.);
    }else if(kind==9||kind==15||kind==18){
      float k=floor(w*4.),radius=fract((1.42*t+.25*k))*(1.83+.055*h);
      p=vec3(unit(a)*radius,.14*h);
      if(kind==15){p.y*=.55;p.x+=.13*sin(5.*a+11.*t);}
      if(kind==18){p.y*=.76; p.y+=.27*cos(2.*a)*radius;}
      warm=kind==9?.94-v*.43:.16;lum=.4*min(1.,2.-radius);
    }else if(kind==10){
      float lift=u*3.14159,angle=sector*.132+.46*sin(t*3.);
      float height=(.47+.26*abs(j))*sin(lift)*sin(t*3.14);
      p=vec3(.38*cos(lift)+.14*j,.36+height+.016*h,.15*j);
      p.xy=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.xy;
      warm=.97;lum=.7*pulse;
    }else if(kind==11){
      float k=floor(w*5.),radius=.55+.112*k+.025*h+.08*sin(a*3.+t*5.);
      p=vec3(radius*unit(a+t*(3.-radius)),.014*h);
      p.z+=p.y*.79;p.y*=.37;p.y+=p.x*.19;
      warm=.54+.35*w;lum=.35+.64*pow(max(0.,cos(a*2.+k)),8.);
    }else if(kind==13){
      vec2 hub=unit(sector*2.4)*(.29+.82*sin(sector*9.));
      p*=.066+.49*w*w;p.xy+=hub*(1.36-.59*t);
      warm=.5+.45*cos(sector);lum=.24+1.78*pow(v,15.);
    }else if(kind==14){
      float radius=(.41+.41*pow(v,4.))*(.83+.26*t);
      p=vec3(unit(a)*radius,.11*j);
      warm=.62+.36*w;lum=(1.-v)*(.36+1.1*pow(max(0.,cos(a-5.*t)),24.));
    }else if(kind==16){
      float y=sign(h)*fract(abs(h)+1.1*t)*1.8;
      p=vec3(unit(a+4.*t)*(.032+.14*abs(y))*w,y).xzy;
      p.x+=.21*y;warm=.23+.65*abs(h);lum=1.13-.44*abs(y);
    }else if(kind==17){
      p*=.09+1.15*w*w;p.xy=unit(a+t/(.31+w))*length(p.xy);
      warm=.66+.32*cos(9.*v);lum=.19+1.65*pow(v,12.);
    }else{
      float radius=pow(v,.6)*1.44;
      p=vec3(radius*unit(sector*tau/7.+radius*2.24-4.21*t/(.81+radius)+.16*j),.16*j);
      warm=.67-.63*v;lum=.53+.36*v;
    }
    p.x*=signum;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    float star=step(.972,w);
    soft=.75-.65*star;
    gl_PointSize=clamp((1.19+star*2.4)*resolution*8./max(2.,-mv.z),1.,9.);
    float fade=smoothstep(.0,.16,t)*(1.-smoothstep(.62,1.,t));
    vec3 ink=mix(vec3(.46,.71,1.),vec3(1.,.69,.41),warm);
    if(kind==4)ink=mix(vec3(.24,1.,.76),vec3(.54,.4,1.),w);
    light=ink*lum*fade*power*(.48+star*.58)*(.64+.36*pulse);
  }`;

// Use one sparse cloud independent of the population of the main sky.
export function deepSky(parent,random,first){
  const trigger=skyEvents(first);
  const g=new T.BufferGeometry(),seed=new Float32Array(3*5700);
  for(let i=0;i<seed.length;i++)seed[i]=random();
  g.setAttribute('position',new T.BufferAttribute(seed,3));
  const u={kind:{value:0},age:{value:0},signum:{value:1},power:{value:1},resolution:{value:1}};
  const cloud=new T.Points(g,new T.ShaderMaterial({uniforms:u,vertexShader:drift,
    fragmentShader:`varying vec3 light;varying float soft;
      void main(){float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(light*(1.-smoothstep(.0,.5,r))*(1.-soft*r),1.);}`,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  cloud.frustumCulled=false;parent.add(cloud);
  let start=-12,life=4;
  return (time,cast,aim,selected,height,half)=>{
    const event=trigger(time,cast,aim,selected?.kind||'sky');
    if(event){
      start=time;life=event.spell?3.9:5.5;
      u.kind.value=event.code;u.signum.value=event.x>0?-1:1;
      // Something faint to notice in the background, not a firework over
      // the nebula. A deliberate cast still earns a brighter one.
      u.power.value=event.spell?.78:.36;
      cloud.position.set(event.x,event.y,-1.59);
      cloud.scale.setScalar(event.spell?.94:.79);
    }
    u.age.value=(time-start)/life;
    u.resolution.value=height/Math.max(320,half*310.);
    cloud.visible=u.age.value<1;
  };
}
