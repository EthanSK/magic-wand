// Ethan's "click and hold" beam is light inside the portal. No input or
// telemetry lives here. The two GPU passes share the projected 3D Wand tip,
// a moving endpoint and a clock, in units of one aperture height.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const wave=/* glsl */`
  uniform vec2 source, target, lag;
  uniform float aspect, age, fade, height;
  const float TAU=6.2831853;
  const vec3 ice=vec3(.10,.78,1.);
  const vec3 blue=vec3(.14,.25,1.);
  const vec3 gold=vec3(1.,.51,.075);
  const vec3 pink=vec3(1.,.085,.38);
  vec3 spectrum(float t){
    vec3 c=.5+.5*cos(TAU*(vec3(.02,.68,.36)+t));
    return c*c;
  }
  // Bending vanishes at both ends. Lag bows the stream around quick turns.
  float bow(float t,vec2 across){
    float k=4.*t*(1.-t);
    return k*(.56*dot(lag,across)+.019*sin(t*8.-age*6.)+.006*cos(t*18.-age*12.));
  }
`;

const light=/* glsl */`
  varying vec2 uvBeam;
  float halo(float distance,float radius){
    float d=distance/radius;
    return 1./(1.+d*d);
  }
  // A star with fine diffraction spikes and travelling rings at the impact.
  vec3 burst(vec2 p,float t){
    float r=length(p),a=atan(p.y,p.x+.00001);
    float rays=pow(.5+.5*cos(a*12.+sin(a*4.)+t),14.);
    float axis=min(abs(p.y),abs(p.x));
    vec3 c=mix(gold,ice,.5+.48*sin(t*2.))*halo(r,.058)*.75;
    c+=vec3(.94,.98,1.)*(halo(r,.022)*2.6+halo(axis,.0017)*exp(-r*10.));
    c+=gold*rays*exp(-r*17.);
    for(int i=0;i<2;i++){
      float h=fract(t*1.04+float(i)*.5);
      float radius=.014+.247*(1.-(1.-h)*(1.-h));
      c+=mix(ice,gold,float(i))*halo(r-radius,.0025)*sin(h*TAU*.5)*.48;
    }
    return c;
  }
  void main(){
    vec2 delta=target-source;
    float span=max(.0001,length(delta));
    vec2 axis=span>.0002?delta/span:vec2(1.,0.);
    vec2 across=vec2(-axis.y,axis.x);
    vec2 p=uvBeam-source;
    float along=dot(p,axis);
    float t=clamp(along/span,0.,1.);
    float y=dot(p,across)-bow(t,across);
    float endDistance=along-span*t;
    float r=length(vec2(endDistance,y));
    vec2 impact=p-delta;
    if(r>.55 && length(impact)>.55 && length(p)>.55)discard;
    float beat=TAU*(along*1.7-age*2.25);
    float pulse=.5+.5*cos(beat);
    float power=1.-fade;
    float width=(.68+.32*power)*(1.+.22*pulse+.31*exp(-age*7.));
    float endFade=exp(-abs(endDistance)*39.);
    float belly=sqrt(max(0.,t*(1.-t)*4.))*smoothstep(0.,.38,span);
    vec3 tint=mix(blue,mix(pink,ice,.5+.5*sin(beat*.45)),.72);
    vec3 c=tint*(.22*halo(r,.136*width)+.47*halo(r,.032*width));
    // Interlaced filaments wrap around a white-hot spine. Their phases
    // advance continuously from the source even when the cursor is still.
    for(int i=0;i<5;i++){
      float n=float(i);
      float twist=along*(11.+.95*n)-age*(8.5+n*.7)+n*2.4;
      float orbit=(.037+.016*n)*width*belly*(1.+.27*cos(beat));
      float strand=y-orbit*(sin(twist)+.17*sin(2.8*twist+n));
      float depth=.72+.28*cos(twist);
      vec3 hue=mix(spectrum(n*.21+age*.115-t*.24),i==1?gold:ice,.085);
      c+=hue*endFade*depth*(1.27*halo(strand,.0032*width)+.39*halo(strand,.011));
    }
    // Ripples travel down the beam like successive expanding wave fronts.
    float phase=along*1.76-age*2.22;
    float hoop=fract(phase+.5)-.5;
    float radius=.065+.061*fract(phase+.5);
    float ring=length(vec2(hoop*.20,y)) - radius;
    c+=mix(ice,gold,.5+.5*sin(age*3.+t*4.))*halo(ring,.0025)
       *cos(hoop*3.14159)*belly*.81*endFade;
    c+=mix(ice,gold,.5+.5*cos(beat*.57))*halo(r,width*.013);
    c+=vec3(1.,.96,.82)*halo(r,width*.0057)*1.8;
    c+=burst(impact,age)*(.9+.40*exp(-age*9.));
    c+=mix(ice,gold,.5+.5*cos(age*4.))*halo(length(p),.065)*(.83+1.12*exp(-age*12.));
    gl_FragColor=vec4(c*power,1.);
  }`;

const embers=/* glsl */`
  attribute vec4 seed;
  varying vec3 ink;
  void main(){
    vec2 delta=target-source;
    float span=max(.0001,length(delta));
    vec2 axis=span>.0002?delta/span:vec2(1.,0.);
    vec2 across=vec2(-axis.y,axis.x);
    float t=fract(seed.x+age*(.85+seed.y*1.65));
    float theta=TAU*seed.z+t*5.;
    float spread=(.024+.20*seed.w*seed.w)*sin(t*TAU*.5);
    vec2 pos=mix(source,target,t)+across*(bow(t,across)+spread*cos(theta));
    pos+=axis*spread*.38*sin(theta);
    if(seed.y<.27){
      // Comet spray after impact. Earlier sparks drop as they cool.
      float travel=(.05+.32*seed.w)*(1.-pow(1.-t,3.));
      pos=target+vec2(cos(seed.z*TAU),sin(seed.z*TAU))*travel;
      pos.y-=.14*t*t;
    }
    float sparkle=pow(.5+.5*sin(age*12.+seed.w*123.),6.);
    float gain=sin(t*3.14159)*(1.-fade*fade);
    ink=mix(ice,gold,step(.53,seed.x));
    if(seed.z<.25)ink=mix(pink,vec3(1.,.87,.73),sparkle);
    ink*=gain*(.76+sparkle*1.82);
    gl_PointSize=max(1.,height*(.005+seed.w*.015+sparkle*.031)*gain);
    gl_Position=vec4(pos*vec2(2./aspect,2.)-1.,0.,1.);
  }`;

export function createBeam(scene,renderer,camera){
  const projected=new T.Vector3(),trail=new T.Vector2(),aim=new T.Vector2();
  const uniforms={source:{value:new T.Vector2()},target:{value:aim},lag:{value:new T.Vector2()},
    aspect:{value:1},height:{value:1},age:{value:0},fade:{value:0}};
  const style={uniforms,transparent:true,depthWrite:false,depthTest:false,
    blending:T.AdditiveBlending,toneMapped:false};
  const ribbon=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({...style,
    vertexShader:wave+`varying vec2 uvBeam;
      void main(){uvBeam=uv*vec2(aspect,1.);gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:wave+light}));
  const geometry=new T.BufferGeometry();
  const seeds=new Float32Array(4*900);
  let state=2875;
  for(let i=0;i<seeds.length;i++)seeds[i]=((state=Math.imul(state,1664525)+1013904223|0)>>>0)/4294967296;
  geometry.setAttribute('seed',new T.BufferAttribute(seeds,4));
  geometry.setDrawRange(0,seeds.length/4);
  const sparks=new T.Points(geometry,new T.ShaderMaterial({...style,vertexShader:wave+embers,
    fragmentShader:`varying vec3 ink;
      void main(){
        vec2 p=abs(gl_PointCoord-.5)*2.;
        float glint=exp(-min(p.x,p.y)*19.)*max(0.,1.-length(p));
        gl_FragColor=vec4(ink*(exp(-dot(p,p)*10.)+.85*glint),1.);
      }`}));
  for(const obj of [ribbon,sparks]){
    obj.frustumCulled=false;obj.renderOrder=9;scene.add(obj);
  }
  // Compile with the room so the first click pays no shader startup cost.
  renderer.compile(scene,camera);
  ribbon.visible=sparks.visible=false;
  let lastAge=0;
  return function update(cast,tip,camera,height){
    ribbon.visible=sparks.visible=!!cast;
    if(!cast)return;
    const aspect=camera.aspect;
    camera.updateMatrixWorld();
    projected.copy(tip).project(camera);
    uniforms.source.value.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    uniforms.aspect.value=aspect;uniforms.height.value=height;
    uniforms.age.value=cast.age;uniforms.fade.value=cast.fade;
    aim.set(cast.x*aspect,cast.y);
    if(!cast.age)trail.copy(aim);
    trail.lerp(aim,1-Math.exp(-Math.max(0,cast.age-lastAge)*14));
    lastAge=cast.age;
    uniforms.lag.value.copy(trail).sub(aim).clampLength(0,.34);
  };
}
