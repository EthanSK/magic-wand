// A pinwheel seen almost face on, and a second, older disc seen obliquely.
// Stars orbit in actual depth. A tilted dust sheet in the same spiral frame
// absorbs the sky and softly lights the gaps between resolved stars.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {grain,detailAt,billboard} from './worlds.mjs';

const tau=2*Math.PI;
const dust=grain+/* glsl */`
  uniform float arms,pitch,detail;
  varying vec2 plane;
  void main(){
    vec2 p=plane;
    float r=length(p);
    if(r>1.)discard;
    float a=atan(p.y,p.x+.00001);
    float angle=a-pitch*log(1.+r*7.4);
    vec2 bent=turn(-pitch*log(1.+r*7.4))*p;
    float textureA=cloud(bent*12.+.5);
    float textureB=cloud(p*21.+textureA*1.35);
    float n=textureA+.61*textureB-.79;
    float phase=angle*arms+n*(1.4+1.1*r)+.21*sin(3.*a+4.*r);
    float wave=.5+.5*cos(phase);
    float ridge=pow(wave,3.8);
    float lane=pow(.5+.5*cos(phase-.96-1.5*n),12.);
    float back=pow(.5+.5*cos(phase+.99+.3*sin(4.*a)),5.);
    float core=exp(-r*10.);
    float h=exp(-r*2.08)*(1.-smoothstep(.53,1.,r));
    float knots=noise2(plane*(67.+36.*detail)+6.*textureA);
    float hii=smoothstep(.61,.863,textureB+.21*(knots-.5));
    float old=step(2.5,arms);
    vec3 blue=mix(vec3(.243,.52,.99),vec3(.90,.47,.2),old);
    vec3 luminous=mix(blue,vec3(1.,.884,.681),clamp(1.43*core+.56*old,0.,1.));
    vec3 arm=luminous*(.22+ridge*.96+.25*back)*(.78+1.32*n);
    arm+=vec3(.98,.18,.37)*ridge*hii*.88;
    float absorption=lane*(.49+.51*textureB)*smoothstep(.01,.24,r);
    vec3 c=arm*h*(1.-absorption);
    c+=vec3(.98,.70,.43)*(core*.80+1.9*exp(-r*28.))*(1.-.77*absorption);
    float opacity=clamp(h*(.64+absorption*1.74+ridge*.4)+.83*core,0.,1.);
    gl_FragColor=vec4(c/max(.001,opacity),opacity);
  }`;

const stars=/* glsl */`
  attribute vec2 sizeAndRank;
  uniform float pixels,limit;
  varying vec3 light;
  void main(){
    float size=sizeAndRank.x,rank=sizeAndRank.y;
    // Increase the population continuously as the apparent area grows.
    float visible=1.-smoothstep(limit*.79,limit+.001,rank);
    float width=clamp(pixels*.011,1.,3.7);
    gl_PointSize=.94+width*size;
    light=color*visible*min(1.,.38+.0057*pixels);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const halation=/* glsl */`
  varying vec3 light;
  void main(){
    vec2 p=gl_PointCoord-.5;
    float d=dot(p,p);
    gl_FragColor=vec4(light*(exp(-30.*d)+.21*exp(-10.*d)),1.);
  }`;

export function galaxy(kind,r,surface,random){
  const old=kind==='whorl',arms=old?4:2,pitch=old?-1.91:2.28;
  const orbit=new T.Group(),radius=(old?2.63:2.55)*r;
  orbit.scale.setScalar(radius);
  surface.add(orbit);
  const uniforms={arms:{value:arms},pitch:{value:pitch},time:{value:0},detail:{value:1},
    pixels:{value:100},limit:{value:1}};
  const material=new T.ShaderMaterial({uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec2 plane;void main(){
      plane=position.xy;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,fragmentShader:dust});
  material.forceSinglePass=true;
  const lanes=new T.Mesh(new T.PlaneGeometry(2,2),material);
  lanes.renderOrder=1;orbit.add(lanes);

  const count=46080;
  const positions=new Float32Array(count*3),colours=new Float32Array(count*3);
  const ranks=new Float32Array(count*2);
  const jitter=()=>random()+random()+random()-1.5;
  for(let i=0;i<count;i++){
    const bulge=random()<.136;
    const distance=bulge?.218*random()**1.5:.035+.926*Math.pow(random(),.82);
    const lane=(i%arms)*tau/arms;
    const angle=lane+pitch*Math.log1p(7.4*distance);
    const theta=angle+(random()<.155?random()*tau:
      (.18+.37*(1-distance))*jitter()+.076*Math.cos(5*angle+distance*5));
    const height=(bulge?.21:(.020+.065*(1-distance)**2))*jitter();
    const spread=(bulge?.05:.013+.019*distance);
    positions.set([distance*Math.cos(theta)+jitter()*spread,
      distance*Math.sin(theta)+jitter()*spread,height],i*3);
    const bright=random()**9,young=random()<.067;
    const tint=bulge?[1,.86,.67]:young?[1,.29,.42]:
      random()<.17?[1,.97,.86]:old?[1,.68,.44]:[.47,.78,1];
    const hot=(.048+.96*bright)*Math.min(1,(1-distance)*2.5)*(bulge?.49:1);
    colours.set(tint.map(c=>c*hot),i*3);
    ranks.set([.28+1.85*bright**2.4,i/count],i*2);
  }
  const clouds=new T.BufferGeometry();
  clouds.setAttribute('position',new T.BufferAttribute(positions,3));
  clouds.setAttribute('color',new T.BufferAttribute(colours,3));
  clouds.setAttribute('sizeAndRank',new T.BufferAttribute(ranks,2));
  const luminous=new T.Points(clouds,new T.ShaderMaterial({uniforms,vertexColors:true,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:stars,fragmentShader:halation}));
  luminous.renderOrder=2;
  orbit.add(luminous);
  const glow=billboard(1.5,uniforms,`
    void main(){
      vec2 q=abs(v-.5);float d=length(q);
      float light=exp(-d*14.)*.51+exp(-min(q.x,q.y)*180.)*exp(-d*11.)*.55;
      gl_FragColor=vec4(vec3(.99,.804,.58)*light,1.);
    }`);
  glow.renderOrder=2;
  orbit.add(glow);
  return (time,body,sun,pixels)=>{
    const radius=pixels*orbit.scale.x/r;
    uniforms.pixels.value=radius;
    uniforms.detail.value=detailAt(pixels);
    uniforms.limit.value=Math.min(1,.12+.88*(radius/208)**2);
    clouds.setDrawRange(0,Math.min(count,Math.ceil((uniforms.limit.value+.001)*count)));
    orbit.rotation.z=(old?-1.16:.22)+time*(old?-.145:.179);
  };
}
