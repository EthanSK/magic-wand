// Ethan's wand absorbs the look of the world under its tip. Colour and
// movement travel together, then linger a little when the aim changes.
// Values are display RGB for the light shaders, followed by twist and flare.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const spectra={
  sky:    [0x86daff,0xb8aaff,1.05,.12],
  station:[0xf9e4b3,0x628dff,1.8,.35],
  probe:  [0xf2954f,0xfff7be,-2.6,.42],
  saucer: [0x39ffd4,0x4ea9ff,-4.2,.54],
  geode:  [0xf0bbff,0x56f9ff,2.7,.40],
  pod:    [0xcaff67,0x23ffa1,4.3,.57],
  ocean: [0x32e9dd,0x5987ff,1.8,.21],
  rings: [0xffbf59,0xff855f,1.2,.44],
  spiral:[0x6fbaff,0xff67b9,3.6,.55],
  whorl: [0xffab62,0x66daff,-2.8,.63],
  sun:   [0xff6431,0xffde67,4.2,1],
  void:  [0xff881e,0x7794ff,-4.7,.92]
};
function tint(hex){return new T.Color(hex).convertLinearToSRGB();}
const palette=Object.fromEntries(Object.entries(spectra).map(([kind,[a,b,twist,flare]])=>
  [kind,{a:tint(a),b:tint(b),twist,flare}]));

export function resonance(){
  let previous,phase=0,charge=0,twist=1.6,flare=0;
  const a=tint(0x5aceff),b=tint(0xffc360);
  return (now,kind,hover,cast)=>{
    const dt=previous===undefined?0:Math.max(0,Math.min(.1,now-previous));
    previous=now;
    const goal=palette[kind],mix=1-Math.exp(-dt*(cast?5.8:3.85));
    if(cast||hover>.01){
      a.lerp(goal.a,mix);b.lerp(goal.b,mix);
      twist+=(goal.twist-twist)*mix;
      flare+=(goal.flare-flare)*mix;
    }
    const force=cast?1-cast.fade:0;
    charge+=(force-charge)*(1-Math.exp(-dt*(cast?10:5.7)));
    phase+=dt*twist*(1.56+charge);
    const attack=cast?Math.exp(-cast.age*8)*force:0;
    return {a,b,phase,twist,flare,attack,charge,
      power:Math.max(charge,attack)+.22*attack,hover};
  };
}

const light=/* glsl */`
  varying vec2 uvBeam;
  uniform vec2 source,target,lag;
  uniform vec3 a,b;
  uniform float age,fade,height,bodyRadius,phase,twist,flare,grip;
  float sq(float x){return x*x;}
  void main(){
    vec2 delta=target-source;
    float span=max(.0001,length(delta));
    vec2 axis=delta/span,across=vec2(-axis.y,axis.x);
    vec2 p=uvBeam-source,q=uvBeam-target;
    float t=clamp(dot(p,axis)/span,0.,1.);
    float belly=sin(t*3.1415926);
    float edge=length(q);
    float arcRadius=bodyRadius*(1.16+.12*sin(phase));
    float transverse=dot(p,across);
    float offset=transverse-belly*(.36*dot(lag,across)+.014*sin(t*6.-phase));
    float attack=exp(-age*7.);
    if((abs(offset)>.091||t<=0.||t>=1.)&&edge>bodyRadius*2.8+.045)discard;
    float width=max(1.03/height,.00083);
    vec3 c=vec3(0.);
    // A travelling pressure wave lifts the strands in turn. Each loop
    // crosses the bright core once in front and once in shadow.
    float wave=fract(age*1.54-t*.79+.5)-.5;
    float pulse=exp(-sq(wave*7.5));
    float envelope=smoothstep(.018,.29,span)*belly;
    if(t>0.&&t<1.&&abs(offset)<.091){
      float bend=phase*.7-7.*t;
      float filament=offset-.0065*envelope*sin(bend);
      float d=abs(filament)/width;
      c=(.41+.27*pulse)*a*exp(-d*.104);
      c+=mix(a,vec3(1.),.73)*(.97+.57*pulse)*exp(-d*1.3);
      for(int i=0;i<8;i++){
        float j=float(i),winding=(i<5?1.:-1.);
        float angle=winding*(t*(6.5+.67*abs(twist)) - phase)+j*2.40+.58*sin(j*4.+t*8.-age*4.);
        float radius=(.009+.004*j+.009*pulse+.013*attack)*envelope;
        float d=abs(offset-radius*sin(angle))/width;
        vec3 hue=mix(a,b,.5+.49*cos(j*3.7+t*3.-phase*.45));
        float face=.56+.44*cos(angle);
        float strength=(.26+.65*face+.34*pulse)*(1.-.05*j);
        c+=hue*strength*(exp(-d*1.53)+.112*exp(-d*.22));
      }
      c*=smoothstep(0.,.022,belly)*mix(1.,smoothstep(.65,1.22,edge/bodyRadius),grip);
      c*=.88+.3*flare+.66*attack;
    }
    // Split into two tapered, counter-rotating arcs on reaching the world.
    c+=a*(1.-grip)*exp(-edge*195.);
    if(grip>0.&&edge<bodyRadius*2.8+.045){
      float angle=atan(q.y,q.x+1e-6);
      for(int i=0;i<2;i++){
        float side=i==0?1.:-1.;
        float theta=angle*side-phase*1.25;
        float arc=.5+.5*cos(theta);
        float orbit=arcRadius*(1.07+.19*sin(theta*2.+side*.67));
        float r=abs(edge-orbit)/width;
        c+=grip*mix(a,b,float(i))*(.92*exp(-r*1.24)+.19*exp(-r*.135))*arc*arc;
      }
      float shell=bodyRadius*(.72+2.*(1.-exp(-age*4.7)));
      c+=grip*b*attack*exp(-abs(edge-shell)/(1.5*width));
      c+=grip*a*.19*exp(-sq((edge-bodyRadius)/(.42*bodyRadius)));
    }
    gl_FragColor=vec4(c*(1.-fade),1.);
  }`;

export function createBeam(scene,renderer,camera){
  const projected=new T.Vector3(),trail=new T.Vector2(),aim=new T.Vector2();
  const uniforms={source:{value:new T.Vector2()},target:{value:aim},lag:{value:new T.Vector2()},
    grip:{value:0},bodyRadius:{value:.05},aspect:{value:1},height:{value:1},age:{value:0},fade:{value:0},
    a:{value:new T.Color()},b:{value:new T.Color()},phase:{value:0},twist:{value:0},flare:{value:0}};
  const ribbon=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,depthTest:false,
    blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`uniform float aspect; varying vec2 uvBeam;
      void main(){uvBeam=uv*vec2(aspect,1.);gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:light}));
  ribbon.frustumCulled=false;ribbon.renderOrder=9;scene.add(ribbon);
  renderer.compile(scene,camera);
  ribbon.visible=false;
  let lastAge=0,previous;
  return function update(cast,tip,body,radius,camera,height,energy,grip=1){
    uniforms.grip.value=grip;
    ribbon.visible=!!cast;
    if(!cast){previous=null;return;}
    const aspect=camera.aspect;
    projected.copy(tip).project(camera);
    uniforms.source.value.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    uniforms.aspect.value=aspect;uniforms.height.value=height;
    uniforms.age.value=cast.age;uniforms.fade.value=cast.fade;
    for(const key of ['a','b','phase','twist','flare'])uniforms[key].value=energy[key];
    projected.copy(body).applyMatrix4(camera.matrixWorldInverse);
    uniforms.bodyRadius.value=radius*camera.projectionMatrix.elements[5]/(-2*projected.z);
    projected.applyMatrix4(camera.projectionMatrix);
    aim.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    if(previous!==cast)trail.copy(aim);
    previous=cast;
    trail.lerp(aim,1-Math.exp(-Math.max(0,cast.age-lastAge)*7));
    lastAge=cast.age;
    uniforms.lag.value.copy(trail).sub(aim).clampLength(0,.29);
  };
}
