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
              texture2d<float> sun,texture2d<float> world,float3 backdrop,float fresh) {
    float size=(.054+.187*smoothstep(0.f,2.1f,lap))*(1-.92*smoothstep(4.25f,5.2f,lap));
    float tilt=.46+.27*seed;
    float angle=-.38+.74*seed;
    float2 pos=orbitRotate(p,-angle);
    float3 light=lap<5.45f ? starCore(p,size,t,seed,px/size,sun)*(1-smoothstep(4.45f,5.45f,lap)) : float3(0);
    float3 scene=backdrop*(1-smoothstep(0.f,px*2,size-length(p)))+light;
    // Each cast has the same four kinds of planet in an order of its own.
    int order=fresh>0 ? int(orbitRandom(float2(seed*397+1,3.1f)).x*4) : 0;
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
        int look=(i+order)&3;
        if(look==1) colour=colour.bgr*float3(1.6,.74,.42);
        if(look==2) colour=mix(colour,float3(.41,.16,.08),.32);
        float3 haze=mix(float3(.07,.4,1),float3(1,.28,.055),float(look%2));
        float rim=pow(1-n.z,4.f)*saturate(.35+dot(key,n));
        float3 core=colour*(.035+float3(1.75,1.21,.92)*diffuse)+haze*rim*1.85;
        core+=float3(1,.18,.04)*fall*2;
        scene=mix(scene,core,1-smoothstep(1-px/rad,1+px/rad,r));
        scene+=.46*haze*exp(-abs(r-1)*15)*saturate(.45+dot(n,key));
    }
    return scene;
}
float3 cradle(float2 p,float t,float seed,float birth,float fresh) {
    float2 q=orbitRotate(p,.92+seed*4);
    q.y*=1.68;
    float w=gas(q*2.6+seed*132+t*.015);
    float clouds=gas(q*4.8+w*1.65+seed*94-t*.013);
    float density=pow(saturate((clouds-.36)*2.05),2.f)*smoothstep(.16f,.54f,w);
    if(density<=0) return float3(0);
    float lace=gas(q*14+clouds*6+w*3);
    float dustLane=smoothstep(.26f,.81f,lace)*.87+.13;
    float3 oxygen=float3(.037,.24,.43), hydrogen=float3(.60,.032,.058);
    if(fresh>0) {
        // Rose and blue, amber and blue, rose and violet, or amber and violet.
        float3 k=orbitRandom(float2(seed*613+9,4.7f));
        oxygen=mix(oxygen,float3(.23,.075,.42),smoothstep(.50f,.62f,k.x));
        hydrogen=mix(hydrogen,float3(.47,.22,.035),smoothstep(.44f,.56f,k.y));
    }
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
float3 birthOfSpace(float2 p,float lap,float t,float seed,float turn,float px,texture2d<float> sun,texture2d<float> planet,float fresh) {
    float r=length(p);
    float eclipse=smoothstep(4.95f,5.95f,lap);
    float recul=smoothstep(7.f,9.27f,lap);
    float closing=smoothstep(9.7f,10.97f,lap);
    float singularity=(.023+.142*eclipse)*(1-.968*recul);
    float2 source=orbitRotate(p,turn*(.026*t+seed*.5));
    source*=1-eclipse*1.3*singularity*singularity/(.0001+r*r);
    source=orbitRotate(source,turn*eclipse*.3/(r+.22));
    float birth=smoothstep(.1f,2.1f,lap);
    float3 space=float3(0);
    // From lap 9.42 the web has replaced everything drawn before it.
    if(lap<9.42f) space=(starlight(source+seed,53,3.9,seed)+starlight(source*.96,23,5.9,seed+.32))*birth;
    if(lap<8.7) {
        float3 neb=cradle(source,t,seed,birth*(1-smoothstep(6.f,8.7f,lap)),fresh);
        space=space*(.24+.85*smoothstep(.001f,.05f,length(neb)))+neb;
    }
    if(lap<7.7) {
        float3 lit=orrery(p,lap,t,seed,turn,px,sun,planet,space,fresh);
        space=mix(lit,space,eclipse);
        if(lap>4.25) {
            // The last planet stays visible outside the horizon while it falls.
            float shell=smoothstep(singularity,singularity+px*3,r);
            space=mix(space,lit,shell*eclipse*(1-smoothstep(6.25f,7.28f,lap)));
        }
    }
    if(lap>4.25) {
        space*=1-eclipse*(1-smoothstep(singularity-px,singularity+px,r));
        if(lap<8.7f) space+=accretion(p,singularity,t,turn,seed,px)*eclipse*(1-smoothstep(7.3f,8.7f,lap));
    }
    if(lap>6.7 && lap<9.3f) {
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
// The remnant of the first universe kindles a different system on every
// crossing. The same continuous stellar field is visible through each one.
float3 wandEpoch(float2 p, float id, float t, float seed, float turn, float px, texture2d<float> sun) {
    int key=int(id), event=key>>7, form=key&15, course=(key>>4)&7;
    float k=2.f+float(form%5), phase=seed*tau+id*.317;
    float clock=t*turn, spin=clock*.18+phase;
    float2 q=orbitRotate(p,.31*float(form));
    q.y*=1.f+.95*abs(sin(.43*float(form)));
    float r=length(q);
    float a=atan2(q.y,q.x+1e-6f);
    float w=spin + course*.47;
    switch(course) {
        case 0: a+=log(.08+r)*1.73; break;
        case 1: r*=1+.15*cos(k*a+w); break;
        case 2: a+=sin(2*r-w)*1.9; break;
        case 3: r=abs(r-.14*sin(2*a+w)); break;
        case 4: a+=cos(k*r+w)*1.2; break;
        case 5: r*=.91+.14*cos(5*r+k*a-w); break;
        case 6: a+=.3*sin(2*a+k*r+w); break;
        default: a+=.85/(.2+r)+.27*sin(3*a-w); break;
    }
    float2 field=r*float2(cos(a-w),sin(a-w));
    float filament=gas(5.1*field+phase+.07*t);
    float3 ion=mix(float3(.035,.16,1.7),float3(1.35,.032,.005),.5+.5*sin(phase));
    float3 dustLight=mix(ion,float3(1.25,.65,.24),smoothstep(.48f,.89f,filament));
    float spiral=pow(saturate(.5+.5*cos(k*(a-w)+filament*5)),3.f);
    float ring=.38+.095*sin(w)+.05*sin(k*a+phase);
    float3 neb=dustLight*pow(filament,3.f)*exp(-r*1.8)*(1.5+6*spiral);
    float3 c=neb*.42;
    float2 axis=orbitRotate(float2(.20+.09*cos(phase+w),0),clock*.47+phase);
    switch(event) {
        case 0: { // Binary dawn, each sun lights the other's dust lane.
            float2 pair=p+axis*.83;
            c+=neb+starCore(pair,.105,t,seed,px,sun);
            c+=starCore(p-axis,.064,t,seed+.25,px,sun)*float3(.5,1,2);
            c+=dustLight*.35*exp(-14*abs(r-ring));
            break;
        }
        case 1: { // The shock parts a turbulent shell into scalloped arcs.
            float front=ring+.11*sin(w*1.8)+.10*filament;
            c+=neb*2+ion*exp(-80*abs(r-front))*(.8+3*spiral);
            c+=float3(3,1.2,.2)*exp(-length(p)*24);
            c+=dustLight*exp(-24*abs(r-.78*front));
            break;
        }
        case 2: { // A spinning pulsar sweeps its beams over the gas.
            float2 jet=orbitRotate(p,clock*.64+phase);
            float shaft=abs(jet.x+.07*sin(5*jet.y+w)*jet.y);
            c+=float3(.4,1,2.8)*exp(-70*shaft-3*abs(jet.y))*(2+filament);
            c+=ion*exp(-60*abs(r-ring*.62))+float3(5)*exp(-length(p)*34);
            break;
        }
        case 3: { // A tilted accretion disc obscures the old stars.
            float h=.137+.038*sin(w);
            c*=smoothstep(h,h+.04,length(p));
            c+=accretion(orbitRotate(p,.43*form),h,t,turn,seed,px);
            break;
        }
        case 4: { // Two small galaxies tidally strip one another.
            for(int i=-1;i<=1;i+=2){
                float2 g=q+float(i)*axis;
                float d=length(g);
                float b=atan2(g.y,g.x+1e-6f)+float(i)*(w+2.53*log(.015+d));
                c+=dustLight*exp(-d*6)*(.36+2.4*pow(.5+.5*sin(2*b+filament*3),3.f));
                c+=float3(4,2,.6)*exp(-d*47);
            }
            break;
        }
        case 5: { // A planetary eclipse with a refracting rim.
            float2 body=p-axis*.57;
            float limb=length(body)-.187;
            c+=neb*1.4+starCore(p+axis*.34,.144,t,seed,px,sun);
            c*=smoothstep(-px,px,limb);
            c+=mix(ion,float3(2.6,.6,.05),filament)*exp(-abs(limb)*113);
            break;
        }
        case 6: { // The filament web condenses into a ring of protostars.
            c+=webOfLight(field*1.3,seed,t*.09);
            c+=dustLight*4*exp(-abs(r-ring)*47)*pow(spiral,4.f);
            c+=neb;
            break;
        }
        default: { // Bright gravitational echoes in a black lens.
            float lens=.28+.065*sin(w);
            float edge=length(p)-lens;
            c+=neb*2.2+ion*exp(-abs(edge)*61)*(2+4*spiral);
            c+=float3(1,.93,.7)*exp(-abs(edge+.031)*155);
            c*=smoothstep(-.07f,-.043f,edge);
            break;
        }
    }
    return c+starlight(orbitRotate(p,clock*.019),38,7,seed)*.92;
}

// Sample the density and its gradient together. Lighting a moving bank this
// way avoids marching a second ray through it for every pixel. — GPT-6.3 Astra
float3 wssVapour(float2 q) {
    float2 b=floor(q), f=fract(q), u=f*f*(3.f-2.f*f);
    float4 x=b.x+float4(0,1,0,1), y=b.y+float4(0,0,1,1);
    float4 a=fract(x*.1031f), c=fract(y*.1030f), d=fract(x*.0973f);
    float4 h=a*(c+33.33f)+c*(d+33.33f)+d*(a+33.33f);
    float4 v=fract((a+c+2.f*h)*(d+h));
    float2 rows=mix(v.xz,v.yw,u.x);
    float2 slope=float2(mix(v.y-v.x,v.w-v.z,u.y),rows.y-rows.x);
    return float3(mix(rows.x,rows.y,u.y),slope*(6.f*f*(1.f-f)));
}

// A stroke keeps its fracture pattern through the return flash. Each fork
// leaves the parent channel at the actual bend in the wire. — GPT-6.3 Astra
float wssFracture(float x,float salt) {
    float4 k=x*float4(8,21,52,119)+salt*float4(5,3,7,2);
    float4 a=fract(floor(k)*.1031f), b=fract((floor(k)+1.f)*.1031f);
    a*=a+33.33f;
    b*=b+33.33f;
    float4 jag=mix(fract(2.f*a*a),fract(2.f*b*b),fract(k))-.5f;
    return dot(jag,float4(.133,.066,.031,.014));
}

float3 wssLightning(float2 q,float salt,float px) {
    if(q.x<.025f || q.x>.82f || abs(q.y)>.37f) return float3(0);
    float y=wssFracture(q.x,salt);
    float width=max(px*.73f,.0026f);
    float dist=abs(q.y-y);
    float envelope=smoothstep(.025f,.19f,q.x)*(1.f-smoothstep(.48f,.82f,q.x));
    float channel=envelope*(1.f-smoothstep(.12f,1.65f,dist/width));
    float glow=envelope*exp(-dist*58.f);
    for(int j=0;j<3;++j) {
        float root=.31f+.15f*float(j), dx=root-q.x;
        if(dx<=0.f || dx>.24f) continue;
        float s=salt+float(j)*8.7f+1.3f;
        float split=wssFracture(root,salt)+dx*(j==1 ? -.91f : .69f);
        split+=.56f*(wssFracture(q.x,s)-wssFracture(root,s));
        float d=abs(q.y-split);
        float taper=1.f-smoothstep(.018f,.24f,dx);
        channel+=taper*.56f*(1.f-smoothstep(0.f,1.15f,d/width));
        glow+=taper*.27f*exp(-d*84.f);
    }
    return channel*float3(2.6,3.6,4.7)+glow*float3(.14,.44,1.2);
}

// What the eye of the storm opens on: low sun, a moon or an aurora. It gives him one thing to look
// at, and its light is what colours the clouds round it. — Claude Opus 5.6
static float3 wssOutlook(float k) {
    return k<.34f ? float3(1,0,0) : (k<.67f ? float3(0,1,0) : float3(0,0,1));
}
static float3 wssBeyondEye(float2 q, float2 key, float3 view, float t, float seed, float px) {
    float3 light=starlight(q,38,7,seed)*.8f*(view.y+view.z);
    if(view.y>.01f) {
        float2 c=q-key*.05f;
        float d=length(c), size=.105f;
        float disc=1.f-smoothstep(size-px*1.6f,size+px*1.6f,d);
        if(disc>0.f) {
            float seas=.62f*dust(c*25.f+seed*31.f)+.38f*dust(c*58.f+seed*17.f);
            float ball=sqrt(max(0.f,1.f-d*d/(size*size)));
            light=mix(light,float3(1.08,1.02,.90)*(.34f+.66f*smoothstep(.22f,.62f,seas))*(.45f+.55f*ball),disc*view.y);
        }
        light+=view.y*float3(.26,.33,.44)*exp(-15.f*max(0.f,d-size))*(1.f-disc)*.55f;
    }
    if(view.z>.01f) {
        // Two curtains. Each has a sharp lower hem and fades upwards into violet.
        for(int k=0;k<2;++k) {
            float f=float(k);
            float hem=.13f-.15f*f+.060f*sin(5.6f*q.x+2.3f*f+.13f*t)+.028f*sin(12.7f*q.x-.09f*t+f);
            float up=hem-q.y;
            if(up<-.014f) continue;
            float rays=.30f+.70f*dust(float2(21.f*q.x+2.6f*sin(4.f*q.x+.08f*t)+7.f*f,.11f*t+5.f*f));
            float sheet=smoothstep(-.014f,.018f,up)*exp(-up*(6.f+2.f*f))*rays;
            light+=view.z*sheet*mix(float3(.10,.92,.48),float3(.44,.15,.82),saturate(up*3.8f))*(.80f-.28f*f);
        }
    }
    return light;
}

// Look up the tilted throat of a supercell. Thin distant clouds turn faster
// than the heavy foreground shelf. A chapter changes the shear, the angle of
// the sun and the width of the eye without resetting the wind. — GPT-6.3 Astra
float3 wandStormSky(float2 p, float lap, float t, float seed, float turn, float px, float4 world, float4 past, float fresh) {
    float book=saturate(world.w), tier=book*saturate(past.x/7.f);
    float3 first=orbitRandom(float2(17.2f,seed*71.f+5.f));
    float3 here=orbitRandom(float2(world.x+37.f,seed*71.f+5.f));
    float3 next=world.y<0.f ? first : orbitRandom(float2(world.y+37.f,seed*71.f+5.f));
    float3 weather=mix(first,mix(here,next,smoothstep(.71f,1.f,world.z)),book);
    float rise=mix(smoothstep(.4f,11.f,lap),1.f,book);
    float beat=book*smoothstep(.05f,.41f,world.z)*(1.f-smoothstep(.46f,.88f,world.z));
    float roll=.35f+.44f*(weather.x-.5f)+.052f*sin(.21f*t+seed*tau);
    float2 q=orbitRotate(p,-roll);
    q.y=q.y*1.24f+.09f+.08f*weather.z;
    q.x-=.063f*sin(.32f*t+seed*tau)+.09f*(weather.y-.5f);
    float r=length(q);
    float2 dir=q/max(.03f,r);
    float2 key=orbitRotate(float2(-.84f,-.54f),1.55f*(weather.y-.5f)+.23f*beat);
    float lit=saturate(.46f+.55f*dot(dir,key));
    float twist=turn*(1.01f+.38f*rise+.36f*weather.x+.24f*tier);
    float a=twist*log(.24f+r)-turn*(.135f*t+.44f*rise+.33f*beat);
    float2 wind=orbitRotate(q,a);
    float2 eddy=float2(dust(wind*2.23f+seed*43.f),dust(wind*2.64f+seed*19.f+11.f))-.5f;
    float throat=r+dot(eddy,dir)*.18f+.022f*sin(.62f*t+seed*tau);
    float aperture=.16f+.091f*weather.z-.05f*rise-.047f*beat;
    float3 view=float3(0), core=float3(.24,.49,.78);
    float3 beam=float3(.36,.48,.63), shade=float3(.021,.068,.16), fill=float3(.024,.11,.34);
    if(fresh>0.f) {
        // A cast starts with one view and closes over it before it finds the next.
        // Later every chapter has its own.
        float begin=orbitRandom(float2(5.3f,seed*97.f+2.f)).x;
        view=mix(wssOutlook(begin),wssOutlook(fract(begin+.36f)),smoothstep(12.f,16.f,lap))*smoothstep(3.f,7.5f,lap);
        float3 now=wssOutlook(orbitRandom(float2(world.x+211.f,seed*59.f+8.f)).x);
        if(world.y>=0.f) now=mix(now,wssOutlook(orbitRandom(float2(world.y+211.f,seed*59.f+8.f)).x),smoothstep(.71f,1.f,world.z));
        view=mix(view,now,book);
        core=mix(core,float3(1.25,.60,.21),.9f*view.x)*(1.f-.82f*(view.y+view.z));
        beam=mix(mix(mix(beam,float3(.88,.46,.24),.85f*view.x),float3(.47,.51,.56),.6f*view.y),float3(.17,.51,.44),.5f*view.z);
        shade=mix(shade,float3(.075,.040,.105),.8f*view.x);
        fill=mix(fill,float3(.23,.085,.15),.8f*view.x);
        float blink=smoothstep(11.5f,13.2f,lap)*(1.f-smoothstep(14.4f,16.5f,lap))*(1.f-book);
        aperture+=.055f*(view.x+view.y+view.z)+.145f*beat-.10f*blink;
    }
    // Lightning is an event. In the newest version it is rarer, and it glows more than it flashes.
    float rate=fresh>0.f ? .21f : .39f;
    float clock=t*rate+seed*12.6f;
    float3 strike=orbitRandom(float2(floor(clock),31.f+seed*17.f));
    float age=(fract(clock)-(.16f+.58f*strike.z))/rate;
    float flash=smoothstep(-.093f,.009f,age)*exp(-max(0.f,age)*12.f);
    flash+=.63f*smoothstep(.067f,.119f,age)*exp(-max(0.f,age-.119f)*16.f);
    flash*=smoothstep(.02f,.29f,strike.x)*(.48f+.52f*rise)*(fresh>0.f ? .5f : 1.f);
    float2 bolt=orbitRotate(q,tau*strike.y);
    float2 source=bolt-float2(.47f,.016f);
    float sheet=flash*exp(-dot(source,source)*8.6f);

    // From the nearest shelf to the farthest. The same picture as laying them the other way, but the
    // work stops where nothing behind can be seen. — Claude Opus 5.6
    float3 light=float3(0);
    float through=1.f;
    for(int i=3;i>=0;--i) {
        float layer=float(i)/3.f;
        if(i==1 && flash>.003f) light+=through*flash*wssLightning(bolt,17.f*strike.x,px);
        float front=aperture+layer*(.61f+.08f*weather.x);
        float base=throat-front+q.y*.115f*layer, depth=.76f+.54f*layer;
        float bend=turn*(t*(.091f-.194f*layer)+2.18f*layer);
        float2 pos=orbitRotate(wind+eddy*(.22f+.086f*layer),bend);
        float2 uv=pos*mix(6.2f,2.9f,layer)+float2(41.f*seed,12.7f*float(i));
        float2 sun=orbitRotate(key+float2(-dir.y,dir.x)*(twist*dot(dir,key)*r/(.24f+r)),a+bend);
        sun*=rsqrt(max(.01f,dot(sun,sun)));
        float height=0.f, slope=0.f, amp=.525f, relief=.92f;
        float coarse=0.f;
        bool open=false;
        for(int k=0;k<5;++k) {
            float3 billow=wssVapour(uv);
            height+=amp*(billow.x-.5f);
            slope-=relief*dot(billow.yz,sun);
            if(k==1) {
                coarse=height;
                // The three finer octaves can add .11 at most. If that is not enough to
                // make cloud here, there is none.
                if(base+(height+.11f)*depth<-.063f) { open=true; break; }
            }
            uv=float2(1.62f*uv.x-1.28f*uv.y,1.28f*uv.x+1.62f*uv.y)+13.1f;
            sun=float2(.785f*sun.x-.62f*sun.y,.62f*sun.x+.785f*sun.y);
            amp*=.49f;
            relief*=.655f;
        }
        if(open) continue;
        float cloud=base+height*depth;
        float density=smoothstep(-.063f,.16f,cloud);
        float rim=exp(-8.4f*abs(cloud-.014f));
        float face=smoothstep(-.46f,.89f,slope+.18f);
        float scatter=(.28f+.72f*lit)*(.27f+.73f*face);
        float crest=smoothstep(-.17f,.27f,coarse+.41f*height);
        float3 bank=float3(.003,.008,.025)+shade*(.18f+.82f*crest);
        bank+=beam*scatter*(.08f+.77f*crest*crest+rim*(.5f+lit));
        bank+=float3(.31,.64,1.43)*sheet*(.32f+rim+.68f*face);
        bank*=1.f-.54f*layer;
        bank+=fill*(1.f-layer)*(.18f+.82f*lit);
        float cover=density*(.82f+.16f*layer);
        light+=through*cover*bank;
        through*=1.f-cover;
        if(through<.008f) break;
    }
    if(through>=.008f) {
        float gap=length(q-key*.19f+eddy*.11f);
        float3 far=float3(.0008,.0028,.011)+float3(.007,.045,.145)*exp(-5.f*r);
        far+=core*exp(-10.4f*gap)*(.62f+.38f*rise)+float3(.22,.47,1.18)*sheet;
        if(view.y+view.z>.01f) far+=wssBeyondEye(q,key,view,t,seed,px);
        light+=through*far;
    }
    return light*(1.f-.54f*smoothstep(.64f,1.13f,length(p)));
}

// The nature portal. A single view through a canopy onto a spring.
// A reflected ray sees the same banks, falls and light as the direct ray.
// The six paths above it still own the travelling seed and its carriers.
static float springSq(float x) { return x*x; }

// The time of year. High summer is the wood as it has always been. The others are copper autumn,
// blossom, and moonlight on blue leaves. The trees stay and only their colours turn, so one place
// can be four without a cut. — Claude Opus 5.6
struct SpringSeason { float3 dark, pale, vein, wood; };
static float4 springYear(float k) {
    return k<.30f ? float4(1,0,0,0) : (k<.55f ? float4(0,1,0,0) : (k<.78f ? float4(0,0,1,0) : float4(0,0,0,1)));
}
static SpringSeason springColours(float4 y, float fresh) {
    SpringSeason s;
    s.dark=float3(.009f,.064f,.020f); s.pale=float3(.175f,.393f,.039f);
    s.vein=float3(.32f,.42f,.09f); s.wood=float3(1.f);
    if(fresh<=0.f) return s;
    s.dark=s.dark*y.x+float3(.055f,.016f,.006f)*y.y+float3(.030f,.058f,.030f)*y.z+float3(.006f,.028f,.044f)*y.w;
    s.pale=s.pale*y.x+float3(.58f,.200f,.028f)*y.y+float3(.70f,.35f,.44f)*y.z+float3(.060f,.25f,.29f)*y.w;
    s.vein=s.vein*y.x+float3(.60f,.33f,.08f)*y.y+float3(.68f,.42f,.45f)*y.z+float3(.14f,.48f,.50f)*y.w;
    s.wood=s.wood*y.x+float3(2.2f,.60f,.55f)*y.y+float3(1.35f,.86f,1.5f)*y.z+float3(.42f,.80f,2.4f)*y.w;
    return s;
}

// A folded leaf in its own tangent frame, with subsurface light at the
// thin edge, raised midrib, branch veins and a reflected patch of sky.
// `scene` is the light of the leaves so far, and how much still shows between them.
static float4 springBlade(float4 scene, float2 uv, float2 axis, float span,
                          float ivy, float key, float3 sun, float px,
                          float3 daylight, float sway, float shade, thread const SpringSeason &season) {
    float u=uv.x, aa=px/span;
    if(u < -aa || u > 1.f+aa || abs(uv.y)>.49f) return scene;
    u=saturate(u);
    float ridge=u*(1.f-u);
    float v=uv.y-ridge*.23f*sway;
    float halfWidth=sqrt(ridge)*(.39f+.56f*ivy)*(1.21f-.81f*u);
    // Lower lobes open first. The upper tooth stays continuous with the rib.
    float shoulder=exp(-springSq((u-.37f)/.115f));
    halfWidth*=1.f+ivy*(.34f*shoulder-.19f*exp(-springSq((u-.55f)/.092f)));
    halfWidth*=1.f+.046f*sin(58.f*u+key)+.031f*sin(87.f*u+17.f*v);
    float margin=halfWidth-abs(v);
    if(margin < -aa*1.3f) return scene;
    float w=v/max(.018f,halfWidth);
    float side=clamp(w*8.f,-1.f,1.f);
    float rib=1.f-smoothstep(.004f,.015f+aa*.71f,abs(v));
    float veins=(u-.46f*abs(v)-.085f*w*w)*7.f+side*.11f;
    float d=abs(fract(veins+.5f)-.5f);
    float branches=(1.f-smoothstep(.007f,.035f+aa*2.8f,d))*(1.f-saturate(abs(w)));
    float grain=dust(uv*float2(34.f,64.f)+key);
    float relief=.07f*sin(tau*veins)+.075f*(grain-.5f);
    float2 slope=float2(.59f*(u-.52f)+.29f*sway,
                         .40f*side-.63f*w+relief+side*rib*.33f);
    float2 across=float2(-axis.y,axis.x);
    float3 n=normalize(float3(axis*slope.x+across*slope.y,1.f));
    float lambert=saturate(dot(n,sun));
    float spec=pow(saturate(dot(n,normalize(sun+float3(0,0,1)))),49.f);
    float edge=exp(-max(0.f,margin)*49.f);
    float fleck=dust(uv*8.f+key);
    float3 pigments=mix(season.dark,season.pale,
                        saturate(.25f+.50f*fleck+.25f*grain+.21f*w-.25f*ivy));
    float3 tint=pigments*(.18f+1.46f*lambert);
    tint+=season.vein*(.42f*rib+.37f*branches+.37f*edge);
    tint+=float3(.32f,.47f,.40f)*spec*(.55f+.45f*grain);
    float3 blade=(.082f+daylight*shade)*tint;
    float cover=smoothstep(-aa,aa,margin)*smoothstep(-aa,aa,min(u,1.f-u));
    return mix(scene,float4(blade,0.f),cover);
}

// Only adjacent branches can reach a pixel. Both ends of the angular
// seam use the same branch number. Each shoot unfurls from a fixed root.
static float4 springCanopy(float2 p, float t, float seed, float px,
                           float growth, float3 sun, float3 daylight, float variety, thread const SpringSeason &season) {
    float4 scene=float4(0,0,0,1);
    if(length(p)<.38f) return scene;
    float a=atan2(p.y,p.x+1e-6f)/tau+.5f;
    float cell=floor(a*13.f);
    for(int i=-1;i<=1;++i) {
        float index=fract((cell+float(i)+.5f)/13.f)*13.f;
        float3 k=orbitRandom(float2(floor(index),seed*77.f));
        float phi=(index/13.f-.5f)*tau+.084f*(k.y-.5f);
        float2 axis=-float2(cos(phi),sin(phi));
        float2 crossAxis=float2(-axis.y,axis.x);
        float sway=sin(t*1.06f+k.y*tau)+.44f*sin(2.1f*t+phi);
        float stem=.015f*sway+.055f*(k.z-.5f);
        float2 at=float2(dot(axis,p)+1.025f,dot(crossAxis,p));
        if(at.x<0.f || abs(at.y)>.31f) continue;
        float reach=(.21f+.26f*k.x)*(.42f+.58f*growth);
        float along=at.x/reach;
        if(along>1.61f) continue;
        at.y-=along*(stem+.053f*(along-.45f));
        float soft=px*(.96f+.77f*k.z);
        float line=.009f*saturate(1.f-along);
        float core=1.f-smoothstep(line-soft,line+soft,abs(at.y));
        float shade=.31f+.85f*smoothstep(.15f,.87f,dust(p*3.6f+t*.094f+seed*14.f));
        scene=mix(scene,float4(float3(.082f,.159f,.025f)*season.wood*daylight*shade,0.f),
                  core*saturate((1.f-along)*13.f));
        float ivy=smoothstep(.20f,.69f,k.z+.22f*variety);
        float side=at.y<0.f ? -1.f : 1.f;
        float slope=.66f+.22f*k.x+.083f*sway;
        float stride=mix(.19f,.36f,ivy);
        float nearIndex=(along-slope*abs(at.y)/reach-.15f)/stride;
        for(int blade=0;blade<2;++blade) {
            float j=floor(nearIndex)+float(blade);
            float base=.15f+j*stride;
            if(base<.03f || base>.89f) continue;
            float h=saturate(base);
            float span=reach*(.45f+.12f*ivy)*(1.f-.49f*h);
            float2 x=normalize(float2(slope,side));
            float2 delta=at-float2(base*reach,0);
            float2 uv=float2(dot(delta,x),dot(delta,float2(-x.y,x.x)))/span;
            float2 bladeAxis=axis*x.x+crossAxis*x.y;
            scene=springBlade(scene,uv,bladeAxis,span,ivy,k.x*43.f+j,sun,soft,
                              daylight,sway*.47f,shade,season);
        }
        if(along>.73f) {
            float span=reach*(.38f+.22f*ivy);
            float2 uv=(at-float2(.745f*reach,0))/span;
            scene=springBlade(scene,uv,axis,span,ivy,k.y*49.f,sun,soft,
                              daylight,sway*.61f,shade,season);
        }
    }
    return scene;
}

// A corridor of trunks in three planes. Haze obscures the farther ones.
// Projecting the shafts through each plane gives them a common direction.
static float3 springWoods(float2 q, float t, float seed, float2 source,
                          float3 daylight, float shaft, float wet, float px, float3 leaves) {
    float2 v=q-source;
    float sun=exp(-3.6f*length(v));
    float3 fog=mix(float3(.013f,.062f,.059f),float3(.22f,.36f,.166f),sun);
    float3 col=fog+sun*sun*float3(.62f,.49f,.214f);
    float2 at=q*4.7f+seed*39.f;
    float canopy=gas(at+float2(.17f*sin(.53f*t),0));
    float mesh=dust(q*27.f+seed*53.f+.22f*canopy);
    float detail=dust(q*83.f+seed*17.f);
    float top=canopy*.62f+mesh*.23f+detail*.15f;
    for(int i=0;i<3;++i) {
        float layer=float(i);
        float scale=14.f-4.8f*layer;
        float x=q.x*scale+.27f*q.y+sin(3.8f*q.y+seed*12.f)*.071f+seed*7.f;
        float3 k=orbitRandom(float2(floor(x),layer+seed*49.f));
        float z=fract(x)-.5f+(k.x-.5f)*.44f;
        float width=(.054f+.13f*k.y)*(.85f+.32f*q.y);
        float low=abs(q.x-source.x*.47f)+.17f*k.x;
        float frame=smoothstep(.13f*layer,.13f*layer+.16f,low);
        float soft=(px+.011f*(2.f-layer))*scale;
        float tree=1.f-smoothstep(-soft,soft,abs(z)-width);
        float bark=.33f+.53f*dust(float2(x*43.f,q.y*4.3f))+.45f*mesh;
        float rim=exp(-abs(z*sign(v.x)+width)*17.f)*sun;
        float3 wood=float3(.063f,.040f,.018f)*bark+float3(.15f,.22f,.038f)*rim;
        col=mix(col,wood,tree*frame*(.33f+layer*.28f));
    }
    float mask=smoothstep(.36f,.57f,top-.44f*sun-.34f*(q.y+.52f));
    float3 crown=mix(float3(.004f,.020f,.013f),float3(.112f,.27f,.018f),
                     saturate(mesh*mesh+.3f*canopy))*(.23f+1.35f*detail)*leaves;
    col=mix(col,crown,mask);
    float gold=exp(-11.f*length(v))*(1.f-.67f*mask);
    col+=float3(1.f,.76f,.32f)*(4.1f*gold+shaft*sun*.44f);
    // Moss overhangs the stream. The bank recedes behind the falls.
    float h=q.y+.08f+.18f*q.x*q.x+.16f*(canopy-.38f)+.047f*mesh;
    float moss=smoothstep(-.033f,.005f,h+.023f*detail);
    float bright=exp(-abs(h)*15.f)*(.075f+.81f*top*top);
    float3 bank=float3(.007f,.012f,.008f)+float3(.21f,.35f,.035f)*mix(float3(1.f),leaves,.6f)*bright;
    bank*=.34f+1.16f*mesh+detail*.46f;
    col=mix(col,bank*(1.f-.29f*wet),moss);
    return col*daylight;
}

// Suspended pollen and close, unfocused light. The particle in each cell
// follows its own orbit while the whole volume drifts across the pool.
static float3 springPollen(float2 p,float t,float seed,float grid,float px,float glow) {
    float2 uv=p*grid+float2(.11f,-.31f)*t;
    float3 k=orbitRandom(floor(uv)+seed*19.f);
    float2 d=fract(uv)-.5f-.48f*(k.xy-.5f)-.087f*sin(t*float2(.95f,.61f)+k.yz*tau);
    float depth=k.z*k.z, r=length(d);
    float radius=.014f+.068f*depth;
    float soft=.52f*px*grid+.016f*depth;
    float mote=1.f-smoothstep(radius-soft,radius+soft,r);
    float flare=exp(-springSq(r/(radius+.032f)));
    float pulse=.58f+.42f*sin(2.f*t+k.x*39.f);
    float bright=smoothstep(.59f,.98f,k.y)*pulse*(1.f-.88f*depth);
    return mix(float3(1.f,.63f,.11f),float3(.27f,1.f,.33f),glow)
        *bright*(mote+flare*.32f)*(1.26f+2.9f*glow);
}

float3 wandNatureSky(float2 p, float lap, float t, float seed, float turn, float px,
                     float4 world, float4 past, float fresh) {
    // A chapter changes the weather, current, light and plant varieties.
    // Interpolate the causes so the same trees persist through every cut.
    // Every cast opens in a season of its own, and is in another by lap 15.
    float begin=orbitRandom(float2(8.1f,seed*89.f+4.f)).x;
    float4 year=mix(springYear(begin),springYear(fract(begin+.37f)),smoothstep(8.f,15.f,lap));
    float4 later=springYear(orbitRandom(float2(world.x+307.f,seed*67.f+6.f)).x);
    if(world.y>=0.f) later=mix(later,springYear(orbitRandom(float2(world.y+307.f,seed*67.f+6.f)).x),smoothstep(.71f,1.f,world.z));
    year=mix(year,later,world.w)*fresh;
    SpringSeason leaf=springColours(year,fresh);
    float3 season=orbitRandom(float2(world.x,seed*37.f));
    float3 following=orbitRandom(float2(max(0.f,world.y),seed*37.f));
    float handoff=world.y<0.f ? 0.f : smoothstep(.71f,1.f,world.z);
    float3 climate=mix(orbitRandom(float2(seed*47.f,2.f)),mix(season,following,handoff),world.w);
    float progress=mix(lap,24.f,world.w);
    float growth=smoothstep(.2f,6.f,progress);
    float sway=sin(.21f*t+seed*tau);
    float flight=springSq(sin(M_PI_F*world.z))*world.w*saturate(past.x/7.f);
    float glow=saturate(.44f*smoothstep(7.f,16.f,progress)+.67f*flight+.5f*(climate.x-.5f)+.62f*year.w-.34f*(year.y+year.z));
    float wet=.25f+.49f*climate.y+.23f*growth;
    float3 daylight=mix(float3(1.f,.965f,.73f),float3(.26f,.62f,.93f),glow);
    float2 source=float2(mix(-.46f,.04f,climate.z)+.056f*sway,-.46f-.11f*climate.x);
    float3 sun=normalize(float3(source.x-.37f,-.69f,.62f));
    float2 lens=float2(.018f*sway,.009f*cos(t*.28f));
    // The leaves are nearest, so find out what they hide before drawing it.
    float4 leaves=springCanopy(p+lens*2.f,t,seed,px,growth,sun,daylight,climate.x,leaf);
    float3 color=float3(0);
    if(leaves.w>.004f) {
    float2 q=p*(1.12f-.14f*growth)+lens;
    float line=-.041f+.024f*sin(q.x*4.f+seed*31.f);
    float fallX=.32f*(.5f-seed)+.14f*(climate.z-.5f);
    float2 hit=float2(fallX,line+.012f);
    float2 delta=(q-hit)*float2(1.f,1.96f);
    float range=length(delta);
    float water=smoothstep(line-px,line+px,q.y);
    float y=max(q.y-line,0.f);
    // The same wave changes both the reflected image and the lake bed.
    float rings=sin(59.f*range-5.6f*t)*exp(-1.7f*range);
    float wave=.45f*sin(54.f*y+3.7f*q.x+t*1.2f)+.27f*sin(103.f*y-8.1f*q.x+t*1.73f);
    float chop=dust(float2(12.f*q.x,98.f*y)+float2(t*.49f,t*1.68f))-.5f;
    float2 slope=float2(chop+.31f*wave, wave+1.29f*chop);
    slope+=delta/max(.001f,range)*rings*wet;
    float2 reflection=float2(q.x,line-y*.86f)+slope*(.032f+.066f*y);
    float2 view=mix(q,reflection,water);
    float ray=(view.x-source.x+.38f*(view.y-source.y))/max(.5f,view.y+1.76f);
    float slit=dust(float2(ray*22.f+t*.11f,seed*91.f));
    float shaft=springSq(slit)*(.28f+.72f*dust(float2(ray*78.f,seed*47.f+t*.16f)));
    color=springWoods(view,t,seed,source,daylight,shaft,wet,px,leaf.wood);

    // Narrow braids separate as they fall. A second curtain glints
    // through the first and scatters into mist at the point of impact.
    float h=line-view.y;
    float height=.17f+.16f*wet+.12f*flight;
    float width=(.062f+.124f*wet)*(1.f-.32f*saturate(h/height));
    float x=(view.x-fallX+.031f*sin(h*14.f+seed*41.f))/width;
    float spray=exp(-springSq(x*.73f)-springSq(h*9.4f));
    if(abs(x)<1.58f && h<height+.03f) {
        float down=1.f-saturate(h/height);
        float speed=sqrt(down+.036f)*2.4f-t*1.79f;
        float stream=dust(float2(x*17.f,speed+seed*21.f));
        float veil=dust(float2(x*6.f+1.4f*stream,speed*.45f));
        float fringe=abs(x)+.53f*(veil-.43f)+.19f*stream;
        float flow=(1.f-smoothstep(.77f,1.18f,fringe))*smoothstep(-.03f,.07f,height-h);
        float threadLight=pow(saturate(stream),3.f);
        float3 falls=float3(.49f,.83f,.87f)*(.12f+.43f*veil+threadLight);
        color=mix(color,falls*daylight,flow*(.57f+.4f*wet));
    }
    color+=daylight*spray*(.085f+.22f*wet);
    if(water>0.f) {
        float2 bed=q*float2(1.f,1.67f)-slope*.037f;
        float stones=gas(bed*7.8f+seed*18.f);
        float2 f=bed*13.f+stones*2.2f;
        float2 curl=sin(f.yx*1.18f+float2(t*.73f,-.42f*t*turn));
        float cell=cos(f.x+curl.x)+cos(1.42f*f.y+curl.y)+.58f*sin(f.y+f.x+t*.53f);
        float caustic=exp(-abs(cell)*9.f);
        float depth=smoothstep(.02f,.81f,y+.27f*stones);
        float3 turquoise=mix(float3(.025f,.21f,.16f),float3(.002f,.044f,.057f),depth);
        float3 pool=turquoise*(.43f+.84f*stones+caustic*.71f);
        float fresnel=.14f+.69f*exp(-y*4.8f);
        float glimmer=pow(saturate(.41f+.51f*slope.y),6.f);
        float sparkle=glimmer*exp(-springSq((q.x-source.x)*3.6f));
        pool+=float3(.18f,.73f,.64f)*max(0.f,rings)*.16f;
        pool=mix(pool,color,fresnel)+daylight*(sparkle*.84f+spray*.19f);
        color=mix(color,pool,water);
    }
    float haze=dust(view*4.f+seed*57.f+float2(.19f*t,.11f*t));
    float beam=smoothstep(-.64f,.02f,view.y)*exp(-springSq((ray-.19f)*1.36f));
    color+=daylight*(.17f*shaft*beam+.032f*haze*spray);
    // Mist lies on the water in the cooler seasons, and parts the near bank from the far trees.
    float mist=(.42f*year.y+.62f*year.w)*saturate(1.5f*haze-.12f)*exp(-6.5f*abs(q.y-line-.02f));
    color=mix(color,daylight*float3(.21f,.27f,.28f),mist);
    color+=springPollen(q,t,seed,14.f,px,glow)*growth;
    }
    float3 result=leaves.rgb+leaves.w*color;
    result+=springPollen(p,t*.77f,seed+.293f,5.f,px,glow)*(.36f+.51f*flight);
    // Shade the perimeter like a lens hood to separate it from the pointer.
    return result*(1.f-.61f*smoothstep(.71f,1.f,length(p)));
}

// Ethan's safari. The river runs through the same portal as the rain forest.
// A slow-moving camera follows a family across the floodplain. Feet plant on
// alternate beats. At the shoreline the same silhouettes reflect in the ripples.
// All distances below are in local animal coordinates. +Y points towards the sky.
static float floodLimb(float2 q,float2 a,float2 b,float base,float tip) {
    float2 v=b-a;
    float f=saturate(dot(q-a,v)/max(dot(v,v),1e-6f));
    return length(q-a-f*v)-mix(base,tip,f);
}
static float floodOval(float2 p,float x,float y,float w,float h,float lean=0.f) {
    float2 q=p-float2(x,y);
    q.y+=lean*q.x;
    return (length(q/float2(w,h))-1.f)*min(w,h);
}
static float floodLegs(float2 q,float step,float len,float stride,float breadth,float width,float rake) {
    float d=10.f;
    for(int i=0;i<4;i++) {
        float side=(i&1) ? -1.f:1.f;
        float angle=step+float(i&1)*3.141593f+float(i>>1)*1.73f;
        float swing=sin(angle);
        float lift=max(0.f,-cos(angle));
        float x=side*breadth;
        float2 hip=float2(x,len+side*rake);
        float2 toe=float2(x+swing*stride,lift*lift*stride*.43f+width*.6f);
        float2 knee=mix(hip,toe,.54f)+float2(side*(.035f+lift*.19f)*len,0);
        d=min(d,floodLimb(q,hip,knee,width*1.54f,width*.95f));
        d=min(d,floodLimb(q,knee,toe,width*.95f,width*.74f));
        d=min(d,floodOval(q,toe.x+width*.2f,toe.y,width,width*.62f));
    }
    return d;
}
static float floodElephant(float2 q,float walk,float size) {
    float phase=walk*2.65f;
    float d=floodLegs(q,phase,.51f,.115f,.292f,.071f,0.f);
    q.y-=.012f*cos(phase*2.f);
    float2 root=float2(-.48f,.71f);
    float2 tail=float2(-.55f-.053f*sin(phase),.275f);
    d=min(d,floodLimb(q,root,tail,.018f,.006f));
    d=min(d,floodLimb(q,tail,tail+float2(-.021f,-.079f),.018f,.01f));
    d=min(d,floodOval(q,-.24f,.637f,.277f,.306f));
    d=min(d,floodOval(q,.045f,.642f,.436f,.322f));
    d=min(d,floodOval(q,.257f,.669f,.22f,.299f));
    float2 h=q-float2(.474f,.714f+.016f*sin(phase));
    d=min(d,floodOval(h,.023f,.006f,.18f,.216f,.18f));
    d=min(d,floodOval(h,.14f,.015f,.084f,.123f));
    float ear=floodOval(h,-.135f+.02f*sin(walk),.014f,.155f,.25f,-.32f);
    d=min(d,ear);
    // Root follows the skull. Successive sections respond later, with a
    // curled tip. A calf has no tusks and a relatively shorter trunk.
    float2 a=float2(.156f,.036f);
    float sway=sin(walk*1.94f);
    for(int i=1;i<=7;i++) {
        float z=float(i)/7.f;
        float bend=.17f+.24f*sway+.35f*sin(walk*1.94f-z*2.8f)*z+1.59f*z*z*z*z;
        float2 b=a+float2(sin(bend),-cos(bend))*(size<.7f?.081f:.099f);
        d=min(d,floodLimb(h,a,b,.067f-.045f*(z-1.f/7.f),.067f-.045f*z));
        a=b;
    }
    if(size>.7f) {
        float2 tusk=h-float2(.341f,.024f);
        float ivory=abs(length(tusk)-.214f)-.007f+.026f*tusk.x;
        if(tusk.y<-.112f && tusk.x<.178f) d=min(d,ivory);
    }
    return d;
}
static float floodBrowser(float2 q,float walk,bool tall) {
    float d=floodLegs(q,walk*3.1f,.48f,.135f,.198f,.024f,.045f);
    q.y-=.009f*cos(walk*6.2f);
    d=min(d,floodOval(q,0,.563f,.257f,.121f,-.242f));
    d=min(d,floodOval(q,-.166f,.524f,.101f,.119f));
    float2 root=float2(.161f,.62f);
    float lean=(tall?.31f:.51f)+.087f*sin(walk);
    float2 head=root+float2(sin(lean),cos(lean))*(tall?.56f:.186f);
    d=min(d,floodLimb(q,root,head,.084f,.031f));
    d=min(d,floodOval(q-head,.043f,.002f,.096f,.048f,.33f));
    d=min(d,floodLimb(q,head,head+float2(-.065f,.048f),.019f,.006f));
    float2 horns=tall ? float2(.015f,.085f):float2(-.099f,.17f);
    d=min(d,floodLimb(q,head,head+horns,.014f,.004f));
    d=min(d,floodLimb(q,head+float2(.036f,0),head+horns+float2(.035f,-.005f),.012f,.004f));
    float2 tail=float2(-.272f-.04f*sin(1.7f*walk),.297f);
    d=min(d,floodLimb(q,float2(-.224f,.561f),tail,.012f,.003f));
    return min(d,floodOval(q,tail.x,tail.y,.014f,.047f));
}
static float3 floodPlain(float2 p,float time,float seed,float turn,float px,float journey) {
    float3 rand=orbitRandom(float2(seed*31.f,journey+18.f));
    float t=time+.61f*seed;
    float2 q=p;
    q.x*=turn<0.f ? -1.f:1.f;
    float sunX=.37f-.71f*rand.y;
    float horizon=.277f;
    bool lake=q.y>horizon;
    float ripples=0.f;
    if(lake) {
        float depth=q.y-horizon;
        ripples=gas(q*float2(4,69)-float2(.16f,-.79f)*t);
        q.y=horizon-depth*.94f+(ripples-.5f)*(.02f+.24f*depth);
        q.x+=(ripples-.5f)*.059f;
    }
    float2 sun=float2(sunX,-.205f-.13f*rand.x);
    float dist=length(q-sun);
    float day=saturate(.18f-q.y);
    float3 haze=mix(float3(1.24f,.283f,.056f),float3(.8f,.253f,.104f),rand.x);
    float3 zenith=mix(float3(.03f,.036f,.14f),float3(.019f,.116f,.207f),rand.z);
    float3 c=mix(haze,zenith,smoothstep(.19f,1.04f,day));
    float air=gas(float2(q.x*2.8f-t*.015f,q.y*8.2f)+seed*18.f);
    float bright=exp(-dist*3.21f);
    c+=float3(2.1f,.78f,.104f)*bright;
    c+=float3(3.1f,1.84f,.86f)*(1.f-smoothstep(.139f,.139f+px,dist));
    c*=.19f+.96f*smoothstep(.285f,.656f,air+.19f*bright);
    c+=float3(.34f,.103f,.032f)*exp(-abs(air-.39f)*43.f)*bright;
    // Three ridges seen through progressively less dust.
    for(int i=0;i<3;i++) {
        float z=float(i);
        float ridge=gas(float2(q.x*(2.f+z)+t*.009f,23.f*seed+43.f*z));
        float distant=dust(float2(192.f*q.x,z*26.f+seed));
        float land=smoothstep(-px,px,q.y+.16f-.079f*z-(ridge-.36f)*.173f+.018f*distant);
        c=mix(c,(.87f-.30f*z)*float3(.163f,.043f,.036f)+haze*(bright+.07f)*(.30f-.096f*z),land);
    }
    float flecks=gas(q*float2(6.f,44.f)+float2(t*.046f,seed));
    c+=float3(.091f,.034f,.014f)*flecks*exp(-abs(q.y-.014f)*14.f);
    float ridge=.069f+.018f*gas(q*float2(7,33))-.017f*dust(float2(q.x*233.f,seed));
    c=mix(c,float3(.026f,.005f,.004f),smoothstep(ridge-px,ridge+px,q.y));
    // Umbrella thorn over the bank. An articulated fork supports each canopy.
    for(int j=0;j<2;j++) {
        float scale=j==0?.63f:.27f;
        float2 r=(q-float2(j==0?-.69f+.068f*rand.x:.766f,j==0?.148f:.103f))/scale;
        r.y*=-1.f;
        if(abs(r.x)>.91f || r.y<-.012f || r.y>.96f) continue;
        float2 fork=float2(.02f,.34f);
        float2 knot=float2(.061f,.21f);
        float wood=min(floodLimb(r,float2(0,0),knot,.032f,.023f),floodLimb(r,knot,fork,.024f,.019f));
        float leaf=10.f;
        for(int i=0;i<7;i++){
            float2 f=orbitRandom(float2(42.f*seed+float(i),float(j))).xy;
            float2 end=float2(float(i)*.203f-.61f,.72f-abs(float(i)-3.f)*.064f+.12f*f.y);
            float2 stem=mix(fork,knot,.88f*f.x);
            float2 elbow=mix(stem,end,.62f)+float2(-.114f+f.x*.151f,-.103f+f.y*.21f);
            wood=min(wood,floodLimb(r,stem,elbow,.018f,.008f));
            wood=min(wood,floodLimb(r,elbow,end,.014f,.004f));
            float2 limb=end+float2(f.x-.4f,f.y-.7f)*.23f;
            wood=min(wood,floodLimb(r,elbow,limb,.008f,.002f));
            leaf=min(leaf,floodOval(r,limb.x,limb.y,.123f,.064f));
            leaf=min(leaf,floodOval(r,end.x,end.y,.242f,.065f+f.y*.061f));
        }
        leaf+=(gas(r*17.f+seed*6.f)-.46f)*.22f;
        c=mix(c,j==0?float3(.009f,.003f,.004f):float3(.078f,.014f,.01f),1.f-smoothstep(-px,px,scale*min(wood,leaf)));
    }
    float road=gas(float2(4.f*q.x+seed,t*.034f));
    float fine=dust(q*float2(287.f,14.f)+t*.11f);
    float hill=.16f+.051f*(road-.51f)-.026f*fine;
    float grass=smoothstep(-px,px,q.y-hill);
    float kicked=gas(float2(q.x*7.f+t*.28f,q.y*33.f+seed));
    c+=haze*(.23f+bright*1.51f)*kicked*exp(-abs(q.y-.129f)*16.f);
    c=mix(c,float3(.013f,.004f,.006f)+haze*(.067f+.15f*bright)*fine*kicked,grass);
    // The path through the river is longer than the aperture, so a new
    // animal always enters behind the rim. Calves follow the adults.
    float d=10.f;
    float along=.275f*sin(.184f*t+seed*tau);
    for(int j=0;j<7;j++) {
        float i=float(j);
        bool elephant=j<3, calf=j==1;
        bool tall=j<5;
        float size=elephant ? (calf?.185f:.342f) : (tall?.266f:.156f);
        float x=elephant ? along+(j==0?.45f:(calf?.04f:-.31f)) : (seed+.32f)*2.62f-t*.044f-.385f*(i-3.f)-.68f;
        x=x-3.14f*floor(x/3.14f+.5f);
        float base=elephant?.237f:(tall?.089f:.132f);
        float2 r=(float2(q.x-x,base-q.y))/size;
        if(!elephant) r.x*=-1.f;
        if(abs(r.x)>1.21f||r.y<-.085f||r.y>1.39f) continue;
        float w=t*(.52f/size)*.36f+2.6f*i;
        float body=elephant ? floodElephant(r,w,size/.342f) : floodBrowser(r,w,tall);
        float edge=body*size;
        if(elephant) d=min(d,edge);
        else c=mix(c,float3(.019f,.0038f,.004f),1.f-smoothstep(-px,px,edge));
    }
    float3 shadow=float3(.0038f,.0017f,.003f);
    c=mix(c,shadow,1.f-smoothstep(-px*.68f,px*.68f,d));
    c+=haze*bright*.078f*exp(-abs(d-px)*1.28f/px);
    // Wind moves the grass in little patches, leaving long sections still.
    float blade=dust(float2((q.x+.012f*q.y*sin(q.x*6.f+t))*211.f,seed));
    float bank=.233f+.024f*(road-.5f)+.024f*fine-.022f*blade;
    c=mix(c,shadow+.013f*haze*bright*fine,smoothstep(-px,px,q.y-bank));
    if(q.y<-.124f) {
        for(int j=0;j<7;j++) {
            float2 f=orbitRandom(float2(float(j),seed*34.f)).xy;
            float2 a=q-float2(fract(t*.063f+f.x*.2f+seed)*2.28f-1.14f,f.y*.155f-.565f);
            a.x=abs(a.x);
            float beat=.012f*sin(t*5.f+f.y*tau);
            float wing=floodLimb(a,float2(0,0),float2(.018f,beat-.005f),.0038f,.001f);
            c=mix(c,shadow,1.f-smoothstep(-px,px,wing));
        }
    }
    if(lake) {
        c*=float3(.59f,.58f,.68f)*(.39f+.82f*ripples);
        c+=float3(1.41f,.56f,.15f)*pow(saturate(ripples+.28f),8.f)*exp(-abs(q.x-sunX)*6.3f);
    }
    return c;
}

// V3. Ethan kept meeting the same black hole in different costumes. Move
// the horizon, gravity, matter and even the number of light sources. Each
// page inherits the previous light through a travelling refraction front.
// Work stays independent of cast length. No particle history buffer.
static float3 travelField(float2 p, float id, float page, float element, float time,
                          float turn, float seed, float px) {
    int shape=int(id)&15, motion=(int(id)>>4)&7, event=int(id)>>7;
    float3 key=orbitRandom(float2(id+31.f*seed,seed*61.f));
    float k=float(shape)/15.f, tide=time*(.24f+.34f*key.y)*turn;
    float t=tide+key.x*tau;
    // Deal a fresh order after every six chapters. Alternating parity
    // guarantees the last of one deal and first of the next always differ.
    int lane=int(page)&1;
    float3 deal=orbitRandom(float2(floor(page/6.f)+seed*59.f,element+float(lane)));
    int slot=((int(page)/2)%3*(deal.y>.5f?2:1)+int(deal.x*3.f))%3;
    int family=slot*2+((lane+int(seed*97.f))&1);
    float2 q=orbitRotate(p,(key.y-.5f)*1.82f+.08f*sin(t*.37f));
    float2 wind=orbitRotate(float2(1,0),float(motion)*.78539816f);
    // A changing down direction carries debris into the next terrain.
    // A curl in the hand changes the handedness of the transport.
    q=orbitRotate(q,turn*(key.z-.5f)*.75f*sin(t*.54f));
    float phase=dot(q,wind)*(1.9f+3.f*k)+t;
    float wave=sin(phase)+.4f*sin(phase*2.23f-t*.83f);
    float2 crosswind=float2(-wind.y,wind.x);
    float surge=.5f+.5f*sin(.63f*t+float(event)*.7854f);
    // Advection, specular folds, shear and compression. The perturbation
    // travels across the field independently of the camera.
    if(motion<2) q+=crosswind*wave*.095f;
    else if(motion<4) q-=wind*(.13f*cos(phase)+.05f*sin(3.f*q.x+t));
    else if(motion<6) q+=crosswind*(.18f*sin(q.y*3.f+t))+.12f*sin(q.yx*4.f-t);
    else q=orbitRotate(q,.37f*wave);
    if(element>1.5f) {
        // Veins follow branching growth away from a moving central stem.
        float stem=q.x+.21f*sin(3.f*q.y-t*.4f);
        q.y-=.21f*abs(stem);
        q.x+=.085f*sin(7.f*q.y-t)*sin(5.f*stem);
    } else if(element>.5f) {
        // Wind shear and a travelling fracture in the front.
        float crack=wssFracture(q.y+.08f*sin(t),key.y*97.f);
        q.x+=.064f*crack;
        q.y+=.097f*wave*smoothstep(-.028f,.028f,q.x+.3f*crack-.53f*sin(t));
    } else {
        // Curved space shears the field around two travelling masses.
        float2 knot=.54f*float2(cos(t*.78f),sin(t*.59f));
        float2 a=q-knot, b=q+knot;
        q-=.063f*a/(.042f+dot(a,a))+.039f*b/(.022f+dot(b,b));
    }
    float2 offset=wind*(surge*1.7f-.85f)+crosswind*(key.z-.5f);
    float2 v=q-offset;
    float lens=exp(-dot(v,v)*(4.f+12.f*key.x));
    if(event<2) q-=.73f*v*lens;
    else if(event<4) q+=crosswind*smoothstep(-.05f,.05f,dot(v,wind))*.15f*lens;
    else if(event<6) q+=float2(-v.y,v.x)*lens*1.8f;
    else q+=wind*(.16f*lens*sin(24.f*length(v)-5.f*t));

    float3 deep, glint;
    if(element>1.5f) {
        deep=mix(float3(.008,.094,.037),float3(.004,.13,.16),key.y);
        glint=mix(float3(.93,1,.24),float3(.24,1,.72),key.x);
    } else if(element>.5f) {
        deep=mix(float3(.013,.025,.16),float3(.062,.008,.17),key.x);
        glint=mix(float3(.05,.61,1),float3(.49,.33,1),key.z);
    } else {
        deep=mix(float3(.123,.005,.017),float3(.035,.007,.11),key.y);
        glint=mix(float3(1,.234,.045),float3(.96,.049,.39),key.x);
    }
    float3 hot=mix(glint,float3(1),.76f);
    float3 c=deep*.08f;
    float grain=dust(5.f*q-t*.16f+key.x*21.f);
    // Shadowed fault scarps. Depth-ordered summits cut off the storm
    // behind them. Filaments split into the valleys, never into one eye.
    if(family==0){
        float sunX=offset.x-.24f;
        float2 sky=q-float2(sunX,-.28f);
        float glow=exp(-2.2f*length(sky));
        c+=deep*grain+glint*glow*(.16f+.62f*gas(q*4.f-float2(t*.4f,0)));
        for(int j=0;j<5;j++){
            float z=float(j)*.25f;
            float x=q.x*(1.55f+2.f*k)+t*(.12f+.27f*z);
            float n=gas(float2(x,key.y*57.f+float(j)*2.2f));
            float d=q.y+.72f-.35f*float(j)-.67f*n+.15f*wave;
            float shade=.12f+.4f*(1.f-z);
            c=mix(c,deep*shade*(grain+.25f),smoothstep(-px,px,d));
            c+=glint*(.22f+.78f*glow)*exp(-abs(d)*42.f)*(.15f+.85f*n);
        }
        float2 arc=float2(sky.x+.19f*wave,sky.y+.4f);
        if(element>.5f && element<1.5f)
            c+=wssLightning(arc,15.f*key.x,px)*(.36f+.5f*surge);
    } else if(family==1) {
        // Crossing pressure fronts. Highlights refract into the lower
        // surface. Backlit islands pierce it, splitting the reflections.
        float2 a=q*(4.5f+4.f*k);
        float h=0;
        for(int j=0;j<5;j++){
            a=orbitRotate(a,1.21f);
            float crest=sin(a.x+t*(1.18f+.33f*float(j))+.6f*sin(a.y-h));
            h+=crest*.3f;
            a=a*1.27f+.35f*crest;
        }
        float depth=h+.92f*(grain-.52f)+q.y*.45f;
        float2 refractAt=q+.085f*sin(a*.25f+h);
        float water=gas(refractAt*4.f+t*.34f);
        c+=deep*(.6f+1.5f*water)+glint*(.05f+.32f*water)*exp(-3.f*abs(depth));
        c=mix(c,deep*(.04f+.66f*grain),smoothstep(.05f,.13f,depth));
        c+=hot*.94f*exp(-30.f*abs(depth-.05f))*(.2f+grain);
        c+=glint*.23f*pow(saturate(.5f+.5f*sin(17.f*h+a.x*.3f)),8.f);
    } else if(family==2) {
        // Cleavage planes advance in sixty-degree steps through a
        // birefringent lattice. Polished facets give way to veins.
        float2 a=(q+wind*t*.10f)*(2.5f+k*4.3f);
        float2 cell=float2(1.f,1.73205f);
        float2 l=(fract(a/cell)-.5f)*cell, b=(fract(a/cell+.5f)-.5f)*cell;
        float2 hex=dot(l,l)<dot(b,b)?l:b;
        float3 salt=orbitRandom(floor(3.f*(a-hex)+.5f));
        float2 f=abs(hex);
        float edge=.5f-max(f.x,dot(f,float2(.5f,.8660254f)));
        float cut=dot(hex,orbitRotate(float2(1,0),floor(6.f*salt.z)*1.0472f));
        float light=.5f+.5f*sin(t+salt.x*5.f+cut*2.5f+q.x*3.f);
        float vein=abs(cut+.2f*wave+.1f*cos(t));
        c+=deep*(.45f+.67f*salt.y)+glint*(light*light)*(.18f+.63f*edge);
        c+=glint*exp(-edge*22.f)*(.06f+light*.67f);
        c+=hot*exp(-38.f*vein)*light*light;
        c+=hot*smoothstep(.86f,1.f,light)*smoothstep(0.f,.02f,cut)*.53f;
    } else if(family==3) {
        // A shear fault reverses gravity. Upper and lower material
        // condense along opposing paths at different depths.
        float seam=q.y+.23f*wave;
        c+=deep*(.4f+grain)*exp(-abs(seam));
        for(int j=0;j<4;j++){
            float z=float(j)*.33f;
            float2 a=float2(q.x+t*(z-.54f)*.17f,seam);
            a.y+=.31f*tanh(seam*5.f)*tide*(.26f+z);
            a*=float2(12.f+14.f*z,3.f+5.f*z);
            float3 salt=orbitRandom(floor(a)+float(j)*23.f);
            float2 f=fract(a)-.5f;
            float d=length(float2(f.x,f.y*(.44f+salt.y)));
            float halo=exp(-d*9.f)*salt.x*salt.x;
            c+=mix(glint,hot,salt.z)*halo*(.45f+z)*smoothstep(0.f,.16f,abs(seam));
        }
        c+=glint*.35f*exp(-abs(seam)*6.f)+hot*.84f*exp(-abs(seam)*94.f)*grain;
    } else if(family==4) {
        // Transparent curtains fold over one another with grazing light.
        c+=starlight(q,23.f,4.f,seed*100.f);
        for(int j=0;j<7;j++){
            float z=float(j)/6.f;
            float x=q.x*(2.3f+1.4f*k)+z*2.f;
            float fold=sin(x+t*.42f)+.4f*sin(x*3.1f-t+z);
            float d=q.y+fold*.29f+.7f-z*1.44f;
            float rib=dust(float2(x*18.f+z,t*.39f));
            float shine=exp(-max(d,0.f)*8.f)*smoothstep(-.019f,0.f,d);
            c=c*(1.f-.25f*shine)+deep*shine+glint*shine*(rib*grain+.06f);
            c+=hot*(rib*.31f+.04f)*exp(-abs(d)*96.f);
        }
    } else {
        // A branching canopy is built from a recursive fork. Light
        // travels from the roots to the newest growth and back.
        float2 a=float2(q.x+.28f*sin(t*.4f),.93f-q.y);
        c+=deep*gas(q*4.f+t*.21f)*1.2f;
        for(int j=0;j<7;j++){
            float z=float(j)/7.f;
            float dist=length(a-float2(0,clamp(a.y,0.f,.54f)));
            float pulse=.5f+.5f*cos(z*5.f-t*2.f+a.y);
            c+=glint*exp(-dist*13.f)*(.09f+.26f*pulse);
            c+=hot*exp(-dist*52.f)*(.12f+.55f*pulse);
            a.x=abs(a.x);
            a=orbitRotate(a-float2(0,.46f),.39f+.39f*k+.12f*wave)*1.33f;
        }
    }
    if(element>1.5f) {
        float2 spores=q+.015f*wave-float2(.015f*t,.08f*t);
        c+=glint*starlight(spores,18.f,2.9f,key.z*98.f);
    } else if(element>.5f) {
        // Keep the branches narrow and local. No whole-screen flashes.
        float2 fork=orbitRotate(q-offset,.29f*sin(t));
        c+=wssLightning(fork,19.f*key.x,px)*pow(surge,4.f)*.52f;
    } else {
        c+=starlight(q,34.f,2.8f,key.z*45.f)*(.44f+.51f*grain);
    }
    return c*(.82f+.35f*lens)+glint*.075f*lens;
}

kernel void wandCosmos(texture2d<float> sun [[texture(0)]], texture2d<float> planet [[texture(1)]],
                        texture2d<float,access::write> dest [[texture(2)]],
                        constant float4 *u [[buffer(0)]], uint2 gid [[thread_position_in_grid]]) {
    float px=2.f/dest.get_width();
    float2 p=(float2(gid)+.5)*px-1;
    float r=length(p);
    if(r>=1) {dest.write(float4(0),gid);return;}
    float lap=u[0].x,t=u[0].y,seed=u[0].z,turn=u[0].w;
    float4 world=u[2];
    float3 light=float3(0);
    // What comes after the white, for the version that asks for it. u[1].w is 0 for all the earlier
    // ones, so `cover` stays 0 and they draw as before. We are already flying down the clear tunnel
    // when the white sets, so the new system arrives at its far end and opens outwards. One scene
    // then runs through every chapter. The last one fades into the young sun of the first lap.
    // Only the ring where two pictures meet pays for both. — Claude Opus 5.6
    // The same switch gives every cast its own seasons, skies and planets, in all three elements.
    float fresh=u[1].w>.5f ? 1.f : 0.f;
    // Exposure uses the negative half of the reserved intensity lane
    // only for the new nature journey. Earlier visual versions are exact.
    bool wildlife=u[1].w<0.f && u[1].z>=4.f;
    float stageKey=u[1].z;
    int stage=int(stageKey)/4;
    float element=stageKey-float(4*stage);
    float travel=stage>0 ? world.w : 0.f;
    if(travel<.9999f){
    bool wild=fresh>0.f && element<=.5f;
    float cover=0;
    if(wild) cover=lap<11.f ? world.w : smoothstep(0.f,.34f,1.34f*smoothstep(18.3f,20.7f,lap)-r);
    if(element>1.5f) {
        float across=lap+.74f*p.x+.26f*sin(5.f*p.y);
        float plain=wildlife ? smoothstep(6.f,8.f,across)*(1.f-smoothstep(19.f,22.f,across)) : 0.f;
        if(plain<1.f) light=wandNatureSky(p,lap,t,seed,turn,px,world,u[3],fresh);
        if(plain>0.f) light=mix(light,floodPlain(p,t,seed,turn,px,0.f),plain);
    }
    else if(element>.5f) light=wandStormSky(p,lap,t,seed,turn,px,world,u[3],fresh);
    else if(cover<.999f) {
    if(world.w<1) {
    if(lap<11) {
        light=birthOfSpace(p,lap,t,seed,turn,px,sun,planet,fresh);
    } else {
        float opening=smoothstep(11.f,12.2f,lap);
        float glow=exp(-abs(r-opening)*64);
        light=float3(1,.75,.41)*(glow+exp(-r*160)*1.8)*(1-opening);
        float feather=px+.068*sin(opening*M_PI_F);
        if(r<opening+feather) light=mix(light,beyond(p,lap,t,seed,turn,u[1].xy),1-smoothstep(opening-feather,opening+feather,r));
    }
    }
    if(world.w>0 && !wild) {
        // Later worlds bend around images of the ones left behind. Three
        // small lenses share the current pass. No history textures or
        // second render loop, even hours into the same continuous cast.
        const float4 past=u[3];
        float depth=saturate(past.x/7.f);
        float2 q=p;
        float3 rim=float3(0);
        float transmission=1.f;
        float settle=smoothstep(.0f,.09f,world.z)*(1.f-smoothstep(.89f,1.f,world.z));
        if(depth>0.f) {
            float shear=sin(t*.31f+4.f*length(q))*depth*.31f;
            q=orbitRotate(q,shear+depth*.15f*sin(5.f*q.y+t*.11f));
            for(int i=0;i<3;i++) {
                float ancestry=past[i+1];
                float weight=smoothstep(float(i)*2.f,float(i)*2.f+1.7f,past.x);
                float phase=ancestry*.38f;
                float radius=(.069f+.029f*sin(phase)+.05f*depth)*weight*settle;
                if(radius<=.002f) continue;
                float2 axis=orbitRotate(float2(.54f+.21f*sin(.22f*t+phase),0),
                    float(i)*2.094395f+turn*t*(.13f+.02f*float(i))+.34f*sin(phase));
                float2 delta=p-axis;
                float d=length(delta)/radius;
                if(d>3.f) continue;
                float2 dir=delta/max(length(delta),.0001f);
                float bend=sin((d-1.f)*1.9f)*exp(-1.8f*abs(d-1.f));
                q+=dir*(radius*1.4f*bend)*(1.f-smoothstep(2.f,3.f,d));
                float3 hue=.49f+.47f*cos(phase+float3(0,2.1f,4.2f));
                float gleam=pow(saturate(dot(dir,float2(-.71f,-.704f))),6.f);
                rim+=(.12f+hue)*exp(-abs(d-1.f)*15.f)*(.39f+3.f*gleam);
                transmission*=.24f+.76f*smoothstep(.46f,1.f,d);
            }
        }
        // On the last passage the field turns through itself. The
        // original sun shines through the throat as it closes.
        if(world.y<0.f) {
            float closure=smoothstep(.61f,.99f,world.z);
            q=orbitRotate(q,closure*(1.68f+3.7f*r));
            q*=1.f+closure*1.9f;
            rim+=float3(1.4f,.67f,.18f)*exp(-abs(r-(1.f-closure)) * 38.f)*sin(closure*M_PI_F);
        }
        float3 field=wandEpoch(q,world.x,t,seed,turn,px,sun);
        if(world.y>=0 && world.z>.71) {
            // Each front sweeps outward, carrying the stars into the next
            // encounter. Both ends of the handoff meet the same geometry.
            float age=smoothstep(.71f,1.f,world.z);
            float curtain=age*(1.36f+.12f)-length(p)*.82f;
            float u=smoothstep(0.f,.66f,curtain);
            if(u>0) field=mix(field,wandEpoch(q,world.y,t,seed,turn,px,sun),u);
            field+=float3(.14,.19,.26)*u*(1-u);
        }
        light=mix(light,field*transmission+rim,world.w);
    }
    }
    if(cover>.001f)
        light=mix(light,wilds(p,lap,t,seed,turn,u[1].xy,world,u[3],saturate(u[1].w-1.f)),cover);
    }
    if(travel>0.f) {
        float page=max(0.f,float(stage-2));
        float front=world.y<0.f ? 0.f : smoothstep(.71f,1.f,world.z);
        // Resolve just the lit side except in the band at a boundary.
        float split=.47f*p.x+.14f*sin(4.f*p.y+t*.54f+seed);
        float blend=smoothstep(-.29f,.29f,2.f*front-1.f-split);
        float2 bent=p+float2(.065f,.017f)*(4.f*blend*(1.f-blend));
        float3 incoming=float3(0);
        if(blend<1.f) incoming=travelField(bent,world.x,page,element,t,turn,seed,px);
        if(blend>0.f) incoming=mix(incoming,travelField(bent,world.y,page+1.f,element,t,turn,seed,px),blend);
        light=mix(light,incoming,travel);
    }
    float alpha=(1-smoothstep(.955f,1.f,r))*mix(.19f,1.f,smoothstep(0.f,1.15f,lap));
    alpha=mix(alpha,1.f-smoothstep(.96f,1.f,r),smoothstep(23.25f,23.96f,lap));
    // Smooth filmic shoulder, true black wherever radiance is zero.
    light=max(light,float3(0));
    float3 rgb=saturate((light*(2.51*light+.03))/(light*(2.43*light+.59)+.14));
    if(lap>=11) rgb=saturate(rgb*(1+.24*smoothstep(11.f,12.2f,lap)*(1-smoothstep(21.f,23.f,lap))));
    dest.write(float4(pow(rgb,float3(.454545))*alpha,alpha),gid);
}
