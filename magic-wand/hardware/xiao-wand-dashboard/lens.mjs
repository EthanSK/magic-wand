// The black hole bends the *moving* stars, arms and gas behind it. Sample
// the sky before the near worlds, brasswork, wrist and tracing light are drawn.
// This is a thin gravitational lens at play scale, with a rotating inner flow.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';

export function lensWindow(x,y,r,width,height){
  const side=Math.ceil(14*r/128)*128;
  const w=Math.min(side,width),h=Math.min(side,height);
  return {x:Math.max(0,Math.min(width-w,Math.round(x-w/2))),
    y:Math.max(0,Math.min(height-h,Math.round(y-h/2))),w,h};
}

const bend=/* glsl */`
  uniform sampler2D field;
  uniform vec2 centre,corner,extent;
  uniform float radius,power,spin;
  const vec3 amber=vec3(1.,.52,.183),blue=vec3(.24,.65,1.);
  vec3 readSky(vec2 p){
    vec2 at=centre-corner+p*radius;
    // Fade the missing ray when the portal is clipped by the window.
    vec2 border=min(at,extent-at);
    return texture2D(field,clamp(at/extent,0.,1.)).rgb*smoothstep(0.,2.,min(border.x,border.y));
  }
  void main(){
    vec2 p=(gl_FragCoord.xy-centre)/radius;
    float r=length(p);
    if(r>=6.45||r<.77)discard;
    vec2 dir=p/r,tangent=vec2(-dir.y,dir.x);
    // At the Einstein radius the entire ring sees the same source. Inside
    // the ring the second image slides round the opposite side of the hole.
    float E=2.04+.30*power;
    float fall=1.-smoothstep(2.65,6.45,r);
    float radiusInSource=r-E*E/r*fall;
    float swirl=(.48+.64*spin)*fall/(r*r);
    vec2 ray=radiusInSource*(cos(swirl)*dir+sin(swirl)*tangent);
    float arc=exp(-abs(r-E)*2.9);
    vec3 c=readSky(ray);
    // Lens arcs stretch along the tangent. Keep a sharp centre even when
    // an entire star cluster is crossing the caustic.
    vec2 side=tangent*(.013+.022*power)*fall;
    vec3 wings=.5*(readSky(ray+side)+readSky(ray-side));
    c+=wings*arc*(.81+.52*power);
    c+=c*fall*(.12+.22*power);
    vec3 bore=mix(blue,amber,.5+.46*dir.x);
    c+=bore*(.064+.054*power)*exp(-abs(r-E)*6.)+amber*.18*exp(-abs(r-1.18)*2.);
    // Roll off bright caustics when a captured cluster crosses the ring.
    vec3 hot=max(vec3(0.),c-.58);
    c=min(c,vec3(.58))+.42*(1.-exp(-hot*2.38));
    gl_FragColor=vec4(c,1.);
  }`;

export function createLens(renderer,camera){
  const at=new T.Vector3(),origin=new T.Vector2(),size=new T.Vector2();
  const centre=new T.Vector2(),viewport=new T.Vector4();
  const u={field:{value:null},centre:{value:centre},corner:{value:origin},extent:{value:size},
    radius:{value:0},power:{value:0},spin:{value:0},viewport:{value:viewport}};
  const plate=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms:u,fragmentShader:bend,
    vertexShader:`uniform vec2 centre;uniform float radius;uniform vec4 viewport;
      void main(){
        vec2 p=centre+position.xy*radius*6.46;
        gl_Position=vec4(2.*(p-viewport.xy)/viewport.zw-1.,0.,1.);
      }`
  }));
  plate.frustumCulled=false;
  const screen=new T.Scene();
  screen.add(plate);
  let texture;
  function draw(hole,r,charge,roll,width,height,y,opening){
    at.copy(hole).applyMatrix4(camera.matrixWorldInverse);
    const px=r*camera.projectionMatrix.elements[5]*opening/(-2*at.z);
    at.applyMatrix4(camera.projectionMatrix);
    centre.set((at.x+1)*width*.5,y+(at.y+1)*opening*.5);
    if(px<.5||centre.y-6.46*px>height||centre.y+6.46*px<0)return;
    const rect=lensWindow(centre.x,centre.y,px,width,height);
    // Quantise allocations, never the position, as depth changes during a throw.
    if(!texture||size.x!==rect.w||size.y!==rect.h){
      texture?.dispose();
      size.set(rect.w,rect.h);
      texture=new T.FramebufferTexture(rect.w,rect.h);
      texture.magFilter=texture.minFilter=T.LinearFilter;
      u.field.value=texture;
    }
    origin.set(rect.x,rect.y);
    viewport.set(0,y,width,opening);
    u.radius.value=px;u.power.value=charge;u.spin.value=roll;
    renderer.copyFramebufferToTexture(texture,origin);
    renderer.render(screen,camera);
  }
  return {draw,dispose(){plate.material.dispose();plate.geometry.dispose();texture?.dispose();}};
}
