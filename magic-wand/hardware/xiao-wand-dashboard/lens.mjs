// The black hole bends the *moving* stars, arms and gas behind it. Sample
// the sky before the near worlds, brasswork, wrist and tracing light are drawn.
// This is a thin gravitational lens at play scale, with a rotating inner flow.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {grain,lightLines} from './worlds.mjs';

export function lensWindow(x,y,r,width,height){
  const side=Math.ceil(14*r/128)*128;
  const w=Math.min(side,width),h=Math.min(side,height);
  return {x:Math.max(0,Math.min(width-w,Math.round(x-w/2))),
    y:Math.max(0,Math.min(height-h,Math.round(y-h/2))),w,h};
}

const bend=grain+lightLines+/* glsl */`
  uniform sampler2D field;
  uniform vec2 centre,corner,extent;
  uniform float radius,power,spin,flow,turnway;
  // The disc's own left-to-right, which turns with its axis.
  uniform vec2 beside;
  // Ripples in space. x is how far the ring from a merger has got, y how
  // strong it still is. z is the angle of two circling holes, w how strongly
  // they pull. w is below zero when they circle clockwise.
  uniform vec4 ripple;
  const vec3 amber=vec3(1.,.52,.183),blue=vec3(.24,.65,1.);
  // A sheaf of light crosses the sky, swings round the hole and leaves. Each
  // line is an open orbit with the hole at its focus, so it turns hardest at
  // its closest point. The next sheaf comes from another direction.
  vec2 passing(vec2 p,float fine,float girth,float seed){
    float life=flow*.36+seed*.5,born=floor(life),age=life-born;
    p=turn(TAU*hash(vec2(born,seed+17.)))*p;
    float r=length(p),e=1.45+.5*seed;
    // Closest approach of the line through this pixel, and how quickly that
    // changes across the screen. Lines spread apart as they leave the hole.
    float nearest=(r+e*p.x)/(1.+e);
    float slope=length(p/r+vec2(e,0.))/(1.+e);
    float lane=nearest/.21,id=floor(lane);
    float a=hash(vec2(id+born*13.,seed+23.)),b=hash(vec2(id+born*29.,seed+31.));
    float y=(lane-id-.5-.5*(a-.5))*.21/(fine*slope);
    float head=(age-.5)*17.+5.*(b-.5);
    float glow=streak(y,(head-p.y)/fine,(.5+2.1*a*a)/fine,girth);
    glow*=smoothstep(0.,.08,age)*(1.-smoothstep(.86,1.,age));
    glow*=smoothstep(1.35,1.7,nearest)*(1.-smoothstep(2.5,4.1,nearest));
    glow*=(.2+.9*sq(fract(b*19.3)))*(.35+.65*exp(-.6*max(0.,r-nearest)));
    return vec2(glow,a);
  }
  // Light on the left is coming towards us, like the disc. It is bluer and
  // brighter there. Only the head burns white.
  vec3 starlight(vec2 light,float away){
    vec3 ink=mix(vec3(.58,.79,1.),vec3(1.,.70,.39),smoothstep(.2,.9,light.y+.28*away));
    return (ink+.45*light.x)*light.x*(1.-.3*away);
  }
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
    float swirl=(.48+.64*spin)*fall/(r*r)*turnway;
    float pixel=1./radius,girth=max(1.15,radius*.011);
    float angle=atan(p.y,p.x)*turnway,away=dot(dir,beside);
    // Two circling holes wind ripples outwards like a garden sprinkler, two
    // arms because there are two of them. The merger sends one last train
    // of rings that dies away. They bend the real sky, so nothing is drawn.
    float crest=0.;
    if(ripple.w!=0.)crest+=abs(ripple.w)*sin(2.*sign(ripple.w)*(angle-ripple.z)+2.3*r)*smoothstep(1.4,2.6,r);
    if(ripple.y>.001)crest+=ripple.y*sin(4.6*(r-ripple.x))*(1.-smoothstep(ripple.x-.3,ripple.x+.2,r));
    crest*=fall;
    swirl+=.16*crest;
    vec2 ray=radiusInSource*(1.+.17*crest)*(cos(swirl)*dir+sin(swirl)*tangent);
    vec3 c=readSky(ray)*(1.+.55*crest);
    if(r<3.7){
      // Adding shifted copies of the sky here gave every star twins. Drag
      // each real star into one short tail instead. Taking the brightest
      // sample keeps the star sharp where an average would blur it. The step
      // is about one small star, so the tail doesn't break into dots.
      float inner=1.-smoothstep(2.9,3.7,r),hold=inner;
      float stride=max(2.,radius*.022)*pixel/max(r,abs(radiusInSource));
      mat2 onward=turn(stride*turnway);
      vec2 q=ray;
      for(int i=0;i<6;i++){
        q=onward*q;hold*=.8;
        c=max(c,readSky(q)*hold);
      }
      // The ring magnifies a few pixels of nebula into a wide soft smear.
      // Comb it into fine threads that sweep round with the light.
      float silk=.5+.62*(ringNoise(r*15.,(angle-2.1*flow)/TAU,6.,2.)-.5)*keep(15.*pixel)
        +.38*(ringNoise(r*37.,(angle-1.6*flow)/TAU,11.,9.)-.5)*keep(37.*pixel);
      c*=mix(1.,.42+2.*silk*silk,.8*inner*exp(-abs(r-E)*1.5));
      // Inside the ring is a small mirrored second sky. Dim it so that it
      // supports the ring rather than reading as a pasted repeat.
      c*=mix(.42,1.,smoothstep(1.25,E,r));
    }
    c+=c*fall*(.12+.22*power);
    // The fast lines on the outside. They are drawn after the bend, at full
    // screen resolution, and before the worlds so that planets still cover
    // them. Close in they are circles. Further out each set leans its own way
    // so the lines cross at shallow angles instead of looking like a record.
    if(r>1.3){
      vec3 lines=vec3(0.);
      float lean=smoothstep(1.7,4.2,r);
      for(int i=0;i<5;i++){
        float f=float(i),way=2.4*f+.7;
        float u=r*(1.+(.03+.045*f)*lean*dot(dir,vec2(cos(way),sin(way))));
        lines+=starlight(orbiting(u,angle,.17+.03*f,6.4,pixel,girth,flow,3.*f+2.),away);
      }
      lines+=starlight(passing(p,pixel,girth,0.),away)+starlight(passing(p,pixel,girth,1.),away);
      c+=lines*(.34+.8*exp(-abs(r-E)*.95))*smoothstep(1.3,1.65,r)*fall*(1.+.55*power);
    }
    vec3 bore=mix(blue,amber,.5+.46*away);
    c+=bore*(.05+.054*power)*exp(-abs(r-E)*8.)+amber*.11*exp(-abs(r-1.18)*3.4);
    // Roll off bright caustics when a captured cluster crosses the ring.
    vec3 hot=max(vec3(0.),c-.58);
    c=min(c,vec3(.58))+.42*(1.-exp(-hot*2.38));
    gl_FragColor=vec4(c,1.);
  }`;

export function createLens(renderer,camera){
  const at=new T.Vector3(),origin=new T.Vector2();
  const centre=new T.Vector2(),viewport=new T.Vector4(),beside=new T.Vector2(1,0),ripple=new T.Vector4();
  const u={field:{value:null},centre:{value:centre},corner:{value:origin},extent:{value:null},
    radius:{value:0},power:{value:0},spin:{value:0},flow:{value:0},turnway:{value:1},
    beside:{value:beside},ripple:{value:ripple},viewport:{value:viewport}};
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
  // Each hole keeps its own copy of the sky and its own light. The second is
  // drawn over the first, so while they circle each one bends the other.
  const slots=[0,17].map(flow=>({texture:null,size:new T.Vector2(),flow,last:null}));
  function draw({centre:hole,radius:r,charge,roll,turn=1,quake=9,merger=null},index,width,height,y,opening,time=0){
    const slot=slots[index],{size}=slot;
    // Catching or feeding the hole whips the light round faster. Add up the
    // distance travelled, because scaling the clock itself would make every
    // line jump. This is the sky's own eased clock, so it idles with it.
    if(slot.last!==null)slot.flow+=Math.max(0,time-slot.last)*(1+.85*charge);
    slot.last=time;
    at.copy(hole).applyMatrix4(camera.matrixWorldInverse);
    const px=r*camera.projectionMatrix.elements[5]*opening/(-2*at.z);
    at.applyMatrix4(camera.projectionMatrix);
    centre.set((at.x+1)*width*.5,y+(at.y+1)*opening*.5);
    if(px<.5||centre.y-6.46*px>height||centre.y+6.46*px<0)return;
    const rect=lensWindow(centre.x,centre.y,px,width,height);
    // Quantise allocations, never the position, as depth changes during a throw.
    if(!slot.texture||size.x!==rect.w||size.y!==rect.h){
      slot.texture?.dispose();
      size.set(rect.w,rect.h);
      slot.texture=new T.FramebufferTexture(rect.w,rect.h);
      slot.texture.magFilter=slot.texture.minFilter=T.LinearFilter;
    }
    u.field.value=slot.texture;u.extent.value=size;u.flow.value=slot.flow;
    origin.set(rect.x,rect.y);
    viewport.set(0,y,width,opening);
    // The axis now goes all the way round, so it only nudges the twist.
    u.radius.value=px;u.power.value=charge;u.spin.value=.19+.12*Math.sin(roll);u.turnway.value=turn;
    beside.set(Math.cos(roll),Math.sin(roll)).multiplyScalar(turn);
    ripple.set(4.4*quake,Math.exp(-1.15*quake)*(quake<5?1:0),merger?merger.angle:0,
      merger?.75*merger.sense*merger.strength**2:0);
    renderer.copyFramebufferToTexture(slot.texture,origin);
    renderer.render(screen,camera);
  }
  return {draw,dispose(){
    plate.material.dispose();plate.geometry.dispose();for(const {texture} of slots)texture?.dispose();
  }};
}
