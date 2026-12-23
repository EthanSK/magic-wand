// Worn brass, gilding, lacquer, carved walnut and bound books share one set
// of lights. The warm light on the metal follows the sconces, the cool
// reflection moves with the Wand. Texture sources are in SOURCES.md.
import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {grain} from './worlds.mjs';

export const finish=Object.freeze({
  bronze:0,gold:1,steel:2,blue:3,wood:4,ebony:5,dial:6,
  binding:7,glass:8,star:9,flame:10,wax:11,pages:12,objective:13,desk:14
});

// Unwrap the chapter ring to engrave the fine scale just once. Texture
// mip levels carry the fine hairlines down to the small header view.
function chapterRing(){
  const face=document.createElement('canvas');
  face.width=8192;face.height=128;
  const c=face.getContext('2d'),pitch=face.width/24;
  c.fillStyle='black';c.fillRect(0,0,face.width,face.height);
  c.fillStyle=c.strokeStyle='white';c.textAlign='center';c.textBaseline='middle';
  c.font='600 56px Times,serif';
  const hours=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
  for(let i=0;i<24;i++){
    const x=(i+.5)*pitch;
    c.fillText(hours[i%12],x,70);
    for(let n=-10;n<10;n++){
      const h=n===0?31:n%5===0?23:n%2===0?14:8;
      c.fillRect(x+n*pitch/20-1,3,n%5===0?4:2,h);
      c.fillRect(x+n*pitch/20-1,126-h*.55,2,h*.55);
    }
    c.save();c.translate(x+pitch*.5-21,66);
    c.rotate(Math.PI/4);
    c.lineWidth=2;c.strokeRect(-16,-16,32,32);c.fillRect(-7,-7,14,14);
    c.rotate(Math.PI/4);c.strokeRect(-14,-14,28,28);c.restore();
  }
  const image=new T.CanvasTexture(face);
  image.wrapS=T.RepeatWrapping;image.anisotropy=8;
  return image;
}

export async function chamberMaps(){
  const loader=new T.TextureLoader();
  const pairs=await Promise.all(['patina','tarnish','wood'].map(async key=>{
    const image=await loader.loadAsync(new URL('./'+key+'.jpg',import.meta.url).href);
    image.wrapS=image.wrapT=T.RepeatWrapping;image.anisotropy=8;
    return [key,image];
  }));
  return {...Object.fromEntries(pairs),dial:chapterRing()};
}

const vertexShader=/* glsl */`
  varying vec3 object,world,n,unit,properties;
  #ifndef USE_INSTANCING
    attribute vec3 local,finish;
    uniform float time,pulse;
  #endif
  void main(){
    #ifdef USE_INSTANCING
      unit=position;
      properties=instanceColor;
      vec4 p=instanceMatrix*vec4(position,1.);
      mat3 basis=mat3(instanceMatrix);
      vec3 scales=vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      n=normalize(mat3(modelMatrix)*basis*(normal/scales));
    #else
      unit=local;
      properties=finish/vec3(1.,251.,180.);
      vec4 p=vec4(position,1.);
      if(properties.x==10.){
        // Lift only the tips. Each wick stays embedded in the wax.
        float t=time+properties.y*9.1+modelMatrix[3].x;
        float weight=pow(.5+.5*unit.y,2.);
        p.x+=weight*(.016*sin(8.*t)+.008*cos(15.*t)+.035*pulse);
        p.y+=weight*(.014*cos(10.*t)+.008*sin(17.*t));
      }
      n=normalize(mat3(modelMatrix)*normal);
    #endif
    object=p.xyz;
    vec4 w=modelMatrix*p;
    world=w.xyz;
    gl_Position=projectionMatrix*viewMatrix*w;
  }`;

const fragmentShader=grain+/* glsl */`
  varying vec3 object,world,n,unit,properties;
  uniform float time,pulse;uniform vec3 spell;
  uniform vec3 tip;
  uniform sampler2D patina,tarnish,wood,dial;
  uniform sampler2D contact;
  uniform vec4 stations;
  uniform float span;

  vec3 leather(float seed){
    if(seed<.21)return vec3(.41,.13,.074);
    if(seed<.41)return vec3(.155,.211,.213);
    if(seed<.53)return vec3(.168,.145,.184);
    if(seed<.79)return vec3(.51,.255,.123);
    if(seed<.91)return vec3(.42,.192,.13);
    return vec3(.155,.23,.312);
  }

  // Half vectors for the light inside each lantern. Rough gilding carries
  // broad warm reflections underneath a sharper glint on the polished lips.
  vec3 lamp(vec3 p,vec3 N,vec3 V,vec3 base,vec3 metal,float rough,vec3 bulb,float power){
    vec3 l=bulb-p;
    float r2=dot(l,l);
    vec3 L=normalize(l);
    float lambert=max(0.,dot(N,L));
    float nh=max(0.,dot(N,normalize(V+L)));
    float shine=pow(nh,10.+rough*20.)*.51+pow(nh,88.+rough*151.)*2.61;
    return vec3(1.,.65,.333)*power/(.54+r2)*
      (base*(.156+1.15*lambert)+metal*shine*smoothstep(-.07,.12,dot(N,L)));
  }

  void main(){
    int kind=int(properties.x+.5);
    float seed=properties.y,ao=properties.z;
    vec3 p=world,N=normalize(n),V=normalize(cameraPosition-p);
    if(!gl_FrontFacing)N=-N;
    vec3 c=vec3(.53,.29,.107),spec=vec3(.93,.603,.298);
    float hardness=.72;
    // Map wear in the object's frame. Its grain stays attached through
    // rotations and the moving camera never drags highlights across a seam.
    vec2 q=object.xy+object.z*vec2(-.648,.791)+seed*15.;
    vec2 uv=q*.38;
    float wear=clamp((texture2D(tarnish,uv).r-.385)*6.,0.,1.);
    vec2 bump=texture2D(patina,uv).xy-vec2(.456,.451);
    float wax=0.,emission=0.;
    vec3 flame=vec3(1.,.66,.28);
    float graininess=noise2(q*69.);
    float patinaMix=.34;
    if(kind==1){
      c=vec3(.934,.616,.253);spec=vec3(1.,.79,.43);hardness=.99;patinaMix=.193;
    }else if(kind==2){
      c=vec3(.182,.196,.207);spec=vec3(.61,.64,.689);
    }else if(kind==3||kind==6){
      c=vec3(.047,.106,.159);spec=vec3(.326,.457,.65);patinaMix=.11;
      if(kind==6){
        float r=length(unit.xy);
        float a=atan(unit.x,unit.y)/TAU;
        vec2 dialUV=vec2(a+.5+1./48.,(r-4.055)/.38);
        // Differentiate before wrapping around midnight.
        vec2 tangent=vec2(unit.y,-unit.x)/(r*r*TAU);
        vec2 dx=vec2(dot(tangent,dFdx(unit.xy)),dFdx(dialUV.y));
        vec2 dy=vec2(dot(tangent,dFdy(unit.xy)),dFdy(dialUV.y));
        float stamp=textureGrad(dial,dialUV,dx,dy).r;
        c=mix(c,vec3(.994,.741,.393),stamp);
        spec=mix(spec,vec3(1.,.85,.55),stamp);
        emission=stamp*.25;
      }
    }else if(kind==4||kind==5||kind==14){
      vec2 timber=vec2(q.y,q.x)*vec2(.19,.41);
      vec3 w=texture2D(wood,timber).rgb;
      float knots=noise2(q*vec2(9.,.71)+.15*noise2(q*3.));
      c=(w*1.68-vec3(.059,.076,.068))*(.68+knots*.51);
      c*=kind==5?vec3(.416,.53,.714):vec3(1.15,.95,.93);
      spec=vec3(.41,.27,.184);hardness=.46;patinaMix=.23;
    }else if(kind==7){
      float y=unit.y+.5,x=unit.x;
      float offset=abs(y-.5);
      float bevel=smoothstep(.72,.97,abs(x));
      float ribs=min(abs(offset-.44),min(abs(offset-.308),abs(offset-.16)));
      float aa=min(.022,.42*fwidth(y));
      float raised=1.-smoothstep(.004,.012+aa,ribs);
      float foil=1.-smoothstep(.002,.005+aa,abs(ribs-.021));
      float diamond=abs(.47*abs(x)+abs(y-.5)*3.82-.33);
      float crest=abs(length(vec2(.42*x,(y-.5)*3.72))-.219);
      float device=mix(diamond,crest,step(.62,seed));
      foil+=step(.41,fract(seed*31.))*(1.-smoothstep(.016,.05+aa,device));
      foil*=.56+.42*fract(seed*123.);
      float faded=clamp(.76+.41*graininess-.42*wear,.03,1.);
      c=leather(seed)*(.59+.64*graininess)*(.67+.53*fract(163.4*seed));
      c=mix(c,vec3(.91,.626,.307),clamp(foil*faded+raised*.17,0.,1.));
      spec=mix(vec3(.193,.141,.112),vec3(.79,.51,.28),min(1.,foil+.32*raised));
      ao*=(1.-.56*bevel)*(.42+.58*smoothstep(0.,.17,.5-offset));
      hardness=.2;patinaMix=.21;
    }else if(kind==13){
      // A convex, coated objective with a reflected window and lamp.
      vec2 lens=unit.xz;
      float radius=length(lens);
      float glow=exp(-sq((radius-.86)*7.));
      float streak=exp(-sq((lens.x-lens.y*.64+.41)*7.));
      vec2 reflection=.44*reflect(-V,N).xy;
      float lamp=exp(-length(lens-vec2(-.36,.38)-reflection*.41)*9.);
      vec3 blue=vec3(.044,.251,.381)*(.65+.45*lens.y)+vec3(.13,.29,.38)*glow;
      blue+=vec3(.38,.57,.88)*streak*max(.02,lens.y+.14)+vec3(1.,.71,.36)*lamp;
      gl_FragColor=vec4(blue*(1.-smoothstep(.83,1.,radius)*.86),1.);
      return;
    }else if(kind==8){
      c=vec3(.023,.17,.26);spec=vec3(.5,.87,1.);
      // Glass set in brass, so it mostly catches light. The steady pulsing
      // made it look like a row of LEDs. It still answers the Wand.
      emission=.11+.02*sin(time*.9+71.*seed)+pulse*.42;
      flame=vec3(.36,.81,1.);patinaMix=.04;
    }else if(kind==9){
      emission=.72+.43*pulse;c=vec3(.95,.73,.34);
    }else if(kind==10){
      float d=length(unit.xz);
      float pulse=.75+.21*sin(6.*time+9.*seed)+.13*cos(time*10.+7.*seed);
      gl_FragColor=vec4(mix(vec3(1.,.329,.03),vec3(1.,1.,.91),exp(-d*d)*pulse*1.64),1.);
      return;
    }else if(kind==11){
      c=vec3(.763,.602,.411);spec=vec3(.32,.22,.16);
      wax=.76*smoothstep(.13,.5,unit.y);
    }else if(kind==12){
      c=vec3(.78,.63,.378)*(.92+.12*sin(unit.y*49.));spec*=.2;
    }
    float cracks=patinaMix*(.76*wear+.43*(1.-graininess));
    c=mix(c,c*vec3(.22,.37,.48),cracks);
    spec*=1.-cracks;
    N=normalize(N+vec3(bump,0.)*patinaMix*3.);
    vec3 mirror=reflect(-V,N);
    vec3 qWorld=vec3(abs(p.x),p.yz);
    vec3 norm=vec3(sign(p.x)*N.x,N.yz);
    vec3 sight=vec3(sign(p.x)*V.x,V.yz);
    float edge=pow(1.-clamp(dot(N,V),0.,1.),3.);
    vec3 torch=vec3(5.36,.21,.35);
    float flicker=.96+.027*sin(time*3.7)+.029*cos(time*5.87);
    float sky=max(0.,dot(N,normalize(vec3(-p.x,1.6-p.y,-1.5-p.z))));
    // Less even light from nowhere, more from the portal. The room gains
    // depth and the sky stays the brightest thing in it.
    vec3 irradiance=vec3(.245,.272,.325)+vec3(.33,.45,.62)*sky;
    vec3 light=c*irradiance;
    light+=lamp(qWorld,norm,sight,c,spec,hardness,torch,1.72*flicker);
    light+=lamp(qWorld,norm,sight,c,spec,hardness,vec3(8.71,-.73,2.42),1.32*flicker);
    light+=lamp(p,N,V,c,spec,hardness,tip,.45+1.54*pulse)*mix(vec3(.35,1.06,2.72),spell*2.8,min(pulse,1.));
    // Long reflected windows above and a grazing pool of light from the portal.
    float lintel=exp(-sq((mirror.y-.68)*7.))*.40+exp(-sq((mirror.y-.84)*26.))*.62;
    float strip=exp(-sq((abs(mirror.x)-.74)*16.))*(.34+.38*mirror.y*mirror.y);
    float central=exp(-sq((mirror.y+.19)*3.1))*.127;
    light+=spec*(vec3(.99,.721,.41)*(lintel+strip)+vec3(.48,.72,.99)*(central+edge*(.74+pulse*.108)));
    light+=vec3(.12,.36,.6)*sky*edge;
    // A cool reflection from the opening sweeps across the engraved brass
    // as the viewpoint changes. Give relief to the recessed hour marks.
    vec2 orbit=normalize(p.xy+vec2(.001));
    float region=1.-smoothstep(4.8,5.63,length(p.xy));
    float sweep=dot(orbit,normalize(vec2(.43,.93)+cameraPosition.xy*.91));
    float gloss=exp(-sq(sweep*4.61))*.48+exp(-sq((sweep-.169)*16.))*.27;
    light+=spec*gloss*vec3(.68,.847,1.13)*region*(.63+pulse*.74);
    if(kind==6){
      float rim=clamp(abs(length(unit.xy)-4.245)/.19,0.,1.);
      light*=1.-.53*pow(rim,3.);
    }
    // Light falls off into the high stacks and down the aisle.
    float distance=abs(p.x);
    float recess=1.-smoothstep(5.27,13.,distance);
    float shaft=exp(-sq((abs(p.x)-5.37+.31*p.y)*.64));
    float darkness=mix(.23,1.,recess);
    if(kind==7)darkness*=.58+.35*shaft;
    if(kind==4||kind==5||kind==14)darkness*=.89;
    light*=ao*darkness;
    // Only a trace of haze in the air. More than this is a flat orange and
    // blue wash that turns every black in the room to grey.
    light+=vec3(.052,.022,.006)*shaft*(.51+.35*flicker);
    light+=vec3(.010,.016,.027)*smoothstep(1.1,4.,p.y);
    light+=flame*(emission+wax);
    if(kind==14){
      // Each pedestal shades just the ledge it sits on. Use the desk's
      // local coordinates so the shadow travels with the moving assembly.
      vec2 base=object.x<0.?stations.xy:stations.zw;
      vec2 shade=texture2D(contact,.5+(object.xz-base)/span).rg;
      light*=1.-.96*(object.x<0.?shade.r:shade.g);
    }
    gl_FragColor=vec4(1.-exp(-light*1.06),1.);
  }`;

export function workshop(maps,stations,span){
  const uniforms={time:{value:0},pulse:{value:0},spell:{value:new T.Color()},tip:{value:new T.Vector3()},stations:{value:stations},span:{value:span}};
  for(const [key,value] of Object.entries(maps))uniforms[key]={value};
  return new T.ShaderMaterial({vertexShader,fragmentShader,uniforms});
}
