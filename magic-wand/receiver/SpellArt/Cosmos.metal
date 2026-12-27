// Magic Trail. One bounded compute pass in the local coordinates of the
// hand-drawn ellipse. Nothing in this shader sees screen coordinates.
constexpr sampler orbitMap(coord::normalized, s_address::repeat, t_address::clamp_to_edge, filter::linear, mip_filter::linear);
constant float tau = 6.28318530718f;
float2 orbitRotate(float2 p, float a) {
    float c=cos(a), s=sin(a);
    return float2(c*p.x-s*p.y, s*p.x+c*p.y);
}
float3 orbitRandom(float2 p) {
    float3 q=fract(p.xyx*float3(.1031,.1030,.0973));
    q+=dot(q,q.yxz+33.33);
    return fract((q.xxy+q.yxx)*q.zyx);
}
float dust(float2 p) {
    float2 b=floor(p), f=fract(p);
    f=f*f*(3-2*f);
    return mix(mix(orbitRandom(b).x,orbitRandom(b+float2(1,0)).x,f.x),
               mix(orbitRandom(b+float2(0,1)).x,orbitRandom(b+1).x,f.x),f.y);
}
float gas(float2 p) {
    float v=0, a=.52;
    for(int i=0;i<5;++i) {
        v+=a*dust(p);
        p=float2(1.62*p.x-1.28*p.y,1.28*p.x+1.62*p.y)+13.1;
        a*=.49;
    }
    return v;
}
float3 starlight(float2 p,float density,float radius,float seed) {
    float2 at=p*density;
    float3 rand=orbitRandom(floor(at)+seed);
    float2 d=(fract(at)-.14-.72*rand.xy)*radius;
    float q=dot(d,d);
    float light=exp(-q*3.2)+(density<30 ? .06*exp(-q*.33) : 0.f);
    return mix(float3(.39,.63,1),float3(1,.72,.45),rand.y)*light*pow(rand.z,90.f)*6;
}
float2 sphereUV(float3 n,float spin) {
    return float2(.5+atan2(n.x,n.z)/tau+spin,.5+asin(clamp(n.y,-1.f,1.f))/M_PI_F);
}
float3 starCore(float2 p, float size, float seconds, float seed, float aa, texture2d<float> sun) {
    float2 q=p/max(size,.002f);
    float r=length(q), theta=atan2(q.y,q.x);
    float g=gas(normalize(q+.00001)*6+seconds*.12+seed);
    float3 colour=float3(1,.218,.032);
    float corona=exp(-max(0.f,r-1.f)*(5-2*g)) * (g*g*2.8+.18);
    float rays=pow(g,4.f)*1.2;
    float3 outside=colour*(corona + (.29+rays)*exp(-r*.84)+.23*exp(-abs(length(p)-size)*75));
    if(r>1+aa) return outside;
    float3 n=float3(q,sqrt(max(0.f,1-r*r)));
    float2 uv=sphereUV(n,seconds*.018+seed);
    float3 tex=sun.sample(orbitMap,uv+.013*(g-.5),level(max(0.f,log2(163.f*aa)-.4f))).rgb;
    float heat=tex.r*.8+tex.g*.34;
    float granules=dust(q*84+seed+seconds*.32);
    float3 surface=mix(float3(1.5,.20,.015),float3(3.2,1.5,.51),saturate(heat*heat+.1*granules));
    surface*=max(.12f,.22f+heat*1.13f)*(.59+.41*n.z)*(.82+.32*granules);
    return mix(surface,outside,smoothstep(1-aa,1+aa,r));
}
// An orbit passes behind the Sun as well as across its face. Falling
// planets ablate into the same rotating stream that feeds the disc.
float3 orrery(float2 p, float lap, float t, float seed, float turn, float px,
              texture2d<float> sun,texture2d<float> world,float3 backdrop) {
    float size=(.054+.187*smoothstep(0.f,2.1f,lap))*(1-.92*smoothstep(4.25f,5.2f,lap));
    float tilt=.46+.27*seed;
    float angle=-.38+.74*seed;
    float2 pos=orbitRotate(p,-angle);
    float3 light=starCore(p,size,t,seed,px/size,sun)*(1-smoothstep(4.45f,5.45f,lap));
    float3 scene=backdrop*(1-smoothstep(0.f,px*2,size-length(p)))+light;
    for(int i=0;i<4;++i) {
        float a=float(i);
        float age=smoothstep(.38+a*.83,.98+a*.83,lap);
        float fall=smoothstep(4.08+.70*a,5.4+.70*a,lap);
        float distance=(.33+.152*a)*(1-.95*fall);
        float rad=(.060+.025*cos(4.1*a+seed))*age*(1-fall*.88);
        if(rad<px || fall>=1) continue;
        float phase=turn*(t*(.95-.13*a)+lap*.25+fall*2.65)+tau*seed+a*4.4;
        float3 body=distance*float3(cos(phase),sin(phase)*tilt,sin(phase)*sqrt(1-tilt*tilt));
        float2 d=pos-body.xy;
        float r=length(d)/rad;
        if(r>1.8 || (body.z<0 && length(p)<size)) continue;
        float3 n=float3(d/rad,sqrt(max(0.f,1-r*r)));
        float3 key=normalize(-body);
        float diffuse=saturate(dot(n,key));
        float3 colour=world.sample(orbitMap,sphereUV(n,t*.039+seed+a*.37),level(max(0.f,log2(163.f*px/rad)-.4f))).rgb;
        if(i==1) colour=colour.bgr*float3(1.6,.74,.42);
        if(i==2) colour=mix(colour,float3(.41,.16,.08),.32);
        float3 haze=mix(float3(.07,.4,1),float3(1,.28,.055),float(i%2));
        float rim=pow(1-n.z,4.f)*saturate(.35+dot(key,n));
        float3 core=colour*(.035+float3(1.75,1.21,.92)*diffuse)+haze*rim*1.85;
        core+=float3(1,.18,.04)*fall*2;
        scene=mix(scene,core,1-smoothstep(1-px/rad,1+px/rad,r));
        scene+=.46*haze*exp(-abs(r-1)*15)*saturate(.45+dot(n,key));
    }
    return scene;
}
float3 cradle(float2 p,float t,float seed,float birth) {
    float2 q=orbitRotate(p,.92+seed*4);
    q.y*=1.68;
    float w=gas(q*2.6+seed*132+t*.015);
    float clouds=gas(q*4.8+w*1.65+seed*94-t*.013);
    float lace=gas(q*14+clouds*6+w*3);
    float density=pow(saturate((clouds-.36)*2.05),2.f)*smoothstep(.16f,.54f,w);
    float dustLane=smoothstep(.26f,.81f,lace)*.87+.13;
    float3 oxygen=float3(.037,.24,.43), hydrogen=float3(.60,.032,.058);
    float3 ion=mix(oxygen,hydrogen,smoothstep(.25f,.7f,w+.22*q.y));
    float3 fog=density*dustLane*(ion+.72*float3(.55,.31,.13)*pow(lace,5.f));
    return fog*birth*1.8;
}
// A thin disc inclined to the viewer. Rays passing over and under the
// shadow reveal the far face as two image arcs. The approaching edge
// runs hotter, the receding edge reddens, and each annulus shears.
float3 accretion(float2 p,float r,float t,float spin,float seed,float px) {
    float2 q=orbitRotate(p,.41*seed-.29);
    float a=length(q);
    float x=q.x/r,y=q.y/r;
    float h=length(float2(x,y*5.6));
    float b=a/r, angle=atan2(y*5.6,x);
    float lens=abs(b-1.17);
    float bent=1.1+lens*3.6+max(0.f,y)*1.5;
    float orbit=min(h,bent+smoothstep(.18f,1.f,abs(x))*1.36);
    float veil=1-smoothstep(3.3f,4.35f,orbit);
    float radial=smoothstep(1.02f,1.65f,orbit)*veil;
    float shift=spin*x/(.7+orbit);
    float theta=angle+spin*t*(1.6/pow(max(1.f,orbit),1.45f));
    float knots=dust(float2(orbit*19,cos(theta)*4+seed*17))*.54+
                dust(float2(orbit*53,sin(theta)*2.8))*.21+.25;
    float glow=exp(-lens*5.2);
    float photon=exp(-lens*min(98.f,r/px*1.25f));
    float volume=radial*knots*(.51+.46/(max(.15f,orbit-1.f)))+.28*glow+photon;
    float temp=saturate(1.21-.32*orbit+.42*shift+.33*knots);
    float3 hue=mix(float3(1,.103,.019),float3(1,.82,.56),temp*temp);
    float shadow=smoothstep(.975f,1.06f,b);
    return hue*volume*shadow*pow(max(.1f,1+.35*shift),1.5f)*.97;
}
float3 webOfLight(float2 p,float seed,float phase) {
    float d1=10,d2=10,d3=10;
    float2 q=p*4.2+seed*47 +phase*.3;
    q+=float2(gas(q*.65+seed),gas(q*.52+2.7))*1.48;
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) {
        float2 tile=floor(q)+float2(i,j);
        float2 v=q-tile-.13-.74*orbitRandom(tile).xy;
        float d=dot(v,v);
        d3=min(d3,max(d2,d));
        d2=min(d2,max(d,d1));d1=min(d,d1);
    }
    float filament=exp(-32*(d2-d1))*smoothstep(.22f,.68f,gas(q*.68+phase));
    float3 clusters=float3(2,1.16,.48)*exp(-17*(d3-d1))*(.45+filament);
    float3 drift=float3(.22,.12,.32)*exp(-7*(d2-d1))*smoothstep(.48f,.84f,gas(q*2.7));
    float3 stars=starlight(p,39,6,seed);
    return clusters+drift+filament*(.2+.85*gas(q*1.6))*float3(.145,.29,.65)+stars*(.3+filament);
}
float3 birthOfSpace(float2 p,float lap,float t,float seed,float turn,float px,texture2d<float> sun,texture2d<float> planet) {
    float r=length(p);
    float eclipse=smoothstep(4.95f,5.95f,lap);
    float recul=smoothstep(7.f,9.27f,lap);
    float closing=smoothstep(9.7f,10.97f,lap);
    float singularity=(.023+.142*eclipse)*(1-.968*recul);
    float2 source=orbitRotate(p,turn*(.026*t+seed*.5));
    source*=1-eclipse*1.3*singularity*singularity/(.0001+r*r);
    source=orbitRotate(source,turn*eclipse*.3/(r+.22));
    float birth=smoothstep(.1f,2.1f,lap);
    float3 space=(starlight(source+seed,53,3.9,seed)+starlight(source*.96,23,5.9,seed+.32))*birth;
    if(lap<8.7) {
        float3 neb=cradle(source,t,seed,birth*(1-smoothstep(6.f,8.7f,lap)));
        space=space*(.24+.85*smoothstep(.001f,.05f,length(neb)))+neb;
    }
    if(lap<7.7) {
        float3 lit=orrery(p,lap,t,seed,turn,px,sun,planet,space);
        space=mix(lit,space,eclipse);
        if(lap>4.25) {
            // The last planet stays visible outside the horizon while it falls.
            float shell=smoothstep(singularity,singularity+px*3,r);
            space=mix(space,lit,shell*eclipse*(1-smoothstep(6.25f,7.28f,lap)));
        }
    }
    if(lap>4.25) {
        space*=1-eclipse*(1-smoothstep(singularity-px,singularity+px,r));
        space+=accretion(p,singularity,t,turn,seed,px)*eclipse*(1-smoothstep(7.3f,8.7f,lap));
    }
    if(lap>6.7) {
        float a=atan2(p.y,p.x)-turn*(2.05*log(.009+r)+t*.22);
        float radius=r/mix(1.8f,.35f,recul);
        float nebula=gas(float2(cos(a),sin(a))*3+radius*5+t*.06);
        float arms=exp(-radius*1.53)*(1+cos(3*a+seed*9+nebula*3));
        float3 galaxy=arms*(.22+nebula)*float3(.29,.46,.97)+exp(-radius*12)*float3(2,1,.63);
        float furrow=smoothstep(.24f,.81f,gas(2.8*p+nebula*3));
        galaxy=galaxy*(1-.72*furrow)+float3(.80,.09,.17)*arms*pow(nebula,5.f);
        galaxy+=float3(2.4,1.3,.27)*exp(-radius*5.2);
        space+=galaxy*smoothstep(singularity,singularity+px*2,r)*smoothstep(6.7f,7.85f,lap)*(1-smoothstep(8.45f,9.3f,lap));
    }
    if(lap>8.25) {
        float scope=1-.98*closing;
        float2 q=p/scope;
        if(length(q)<1.15) space=mix(space,webOfLight(q,seed,t*.08)*(1+closing*3),smoothstep(8.25f,9.42f,lap));
        space*=1-smoothstep(.85f,1.f,length(q));
        space+=float3(1,.75,.41)*exp(-r*(45+120*closing))*closing*2.8;
    }
    return space;
}
kernel void wandCosmos(texture2d<float> sun [[texture(0)]], texture2d<float> planet [[texture(1)]],
                        texture2d<float,access::write> dest [[texture(2)]],
                        constant float4 *u [[buffer(0)]], uint2 gid [[thread_position_in_grid]]) {
    float px=2.f/dest.get_width();
    float2 p=(float2(gid)+.5)*px-1;
    float r=length(p);
    if(r>=1) {dest.write(float4(0),gid);return;}
    float lap=u[0].x,t=u[0].y,seed=u[0].z,turn=u[0].w;
    float3 light;
    if(lap<11) {
        light=birthOfSpace(p,lap,t,seed,turn,px,sun,planet);
    } else {
        float opening=smoothstep(11.f,12.2f,lap);
        float glow=exp(-abs(r-opening)*64);
        light=float3(1,.75,.41)*(glow+exp(-r*160)*1.8)*(1-opening);
        float feather=px+.068*sin(opening*M_PI_F);
        if(r<opening+feather) light=mix(light,beyond(p,lap,t,seed,turn,u[1].xy),1-smoothstep(opening-feather,opening+feather,r));
    }
    float alpha=(1-smoothstep(.955f,1.f,r))*mix(.19f,1.f,smoothstep(0.f,1.15f,lap));
    alpha=mix(alpha,1.f-smoothstep(.96f,1.f,r),smoothstep(23.25f,23.96f,lap));
    // Smooth filmic shoulder, true black wherever radiance is zero.
    light=max(light,float3(0));
    float3 rgb=saturate((light*(2.51*light+.03))/(light*(2.43*light+.59)+.14));
    if(lap>=11) rgb=saturate(rgb*(1+.24*smoothstep(11.f,12.2f,lap)*(1-smoothstep(21.f,23.f,lap))));
    dest.write(float4(pow(rgb,float3(.454545))*alpha,alpha),gid);
}
