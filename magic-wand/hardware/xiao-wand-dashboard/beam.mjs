// Ethan's "click and hold" beam is light inside the portal. No input or
// telemetry lives here. The filaments share the projected 3D Wand tip,
// a moving endpoint and a clock, in units of one aperture height.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

const light=/* glsl */`
  varying vec2 uvBeam;
  uniform vec2 source,target,lag;
  uniform float aspect,age,fade,height,bodyRadius;
  // Silk-sized threads with separate velocities. Width is measured in
  // pixels, so opening the whole sky never turns the cast into a floodlight.
  void main(){
    vec2 delta=target-source;
    float span=max(.0001,length(delta));
    if(span<.002)discard;
    vec2 axis=delta/span,across=vec2(-axis.y,axis.x);
    vec2 p=uvBeam-source;
    float t=clamp(dot(p,axis)/span,0.,1.);
    float belly=sin(t*3.1415926);
    float offset=dot(p,across)-belly*(.45*dot(lag,across)+.012*sin(t*6.-age*4.));
    float edge=length(p-delta);
    if((abs(offset)>.09||t==0.||t==1.)&&abs(edge-bodyRadius)>.018)discard;
    float width=clamp(.88/height,.00065,.0022);
    vec3 ice=vec3(.33,.78,1.);
    vec3 gold=vec3(1.,.64,.28);
    vec3 iris=vec3(.61,.48,1.);
    vec3 c=vec3(0.);
    float pulse=exp(-pow(abs(fract(age*1.32-t*.72)-.5)*8.,2.));
    for(int i=0;i<5;i++){
      float j=float(i);
      float phase=7.5*t-age*(4.2+j*.45)+j*2.4;
      float r=(.008+.007*j)*belly*smoothstep(.02,.36,span);
      float d=abs(offset-r*sin(phase));
      vec3 hue=mix(ice,i==1||i==3?gold:iris,.64+.33*sin(phase));
      float strength=(.47+.20*cos(phase)+.26*pulse)*(1.-.084*j);
      c+=hue*strength*(exp(-d/width)+.095*exp(-d/(width*5.)));
    }
    c*=smoothstep(.0,.025,belly)*smoothstep(.84,1.1,edge/bodyRadius);
    float arc=.5+.5*cos(atan(p.y-delta.y,p.x-delta.x+.00001)*2.-age*3.);
    c+=mix(ice,gold,arc)*(.12+.6*arc*arc)*exp(-abs(edge-bodyRadius)/width);
    gl_FragColor=vec4(c*(1.-fade)*(.93+.52*exp(-age*12.)),1.);
  }`;

export function createBeam(scene,renderer,camera){
  const projected=new T.Vector3(),trail=new T.Vector2(),aim=new T.Vector2();
  const uniforms={source:{value:new T.Vector2()},target:{value:aim},lag:{value:new T.Vector2()},
    bodyRadius:{value:.05},aspect:{value:1},height:{value:1},age:{value:0},fade:{value:0}};
  const style={uniforms,transparent:true,depthWrite:false,depthTest:false,
    blending:T.AdditiveBlending,toneMapped:false};
  const ribbon=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({...style,
    vertexShader:`uniform float aspect; varying vec2 uvBeam;
      void main(){uvBeam=uv*vec2(aspect,1.);gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:light}));
  ribbon.frustumCulled=false;ribbon.renderOrder=9;scene.add(ribbon);
  // Compile with the room so the first click pays no shader startup cost.
  renderer.compile(scene,camera);
  ribbon.visible=false;
  let lastAge=0;
  return function update(cast,tip,body,radius,camera,height){
    ribbon.visible=!!cast;
    if(!cast)return;
    const aspect=camera.aspect;
    camera.updateMatrixWorld();
    projected.copy(tip).project(camera);
    uniforms.source.value.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    uniforms.aspect.value=aspect;uniforms.height.value=height;
    uniforms.age.value=cast.age;uniforms.fade.value=cast.fade;
    projected.copy(body).applyMatrix4(camera.matrixWorldInverse);
    uniforms.bodyRadius.value=radius*camera.projectionMatrix.elements[5]/(-2*projected.z);
    projected.applyMatrix4(camera.projectionMatrix);
    aim.set((projected.x+1)*aspect*.5,(projected.y+1)*.5);
    if(!cast.age)trail.copy(aim);
    trail.lerp(aim,1-Math.exp(-Math.max(0,cast.age-lastAge)*7));
    lastAge=cast.age;
    uniforms.lag.value.copy(trail).sub(aim).clampLength(0,.47);
  };
}
