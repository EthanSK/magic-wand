import * as T from '../../../docs/lib/three-0.185.1/three.module.min.js';
import {destinations as zones,outside} from './zones.mjs';
import {outerStops} from './zone-nav.mjs';

// Reuse one radial texture for lights within a zone. Make a fresh one on entry
// so that no other room depends on a disposed map. — GPT-6.3 Astra
function lamp(){
  const n=96,rgba=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const r=Math.hypot(x+.5-n/2,y+.5-n/2)*2/n;
    rgba.set([255,255,255,Math.round(255*Math.max(0,1-r)**2.9)],(y*n+x)*4);
  }
  const texture=new T.DataTexture(rgba,n,n);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

// Many organisms share a single material or mesh. Release the final forest,
// including shader textures and instance attributes, exactly once. — GPT-6.3 Astra
function release(scene,map){
  const resources=new Set(),materials=new Set();
  scene.traverse(node=>{
    if(node.geometry)resources.add(node.geometry);
    if(node.isInstancedMesh)resources.add(node);
    for(const material of [node.material].flat())if(material)materials.add(material);
  });
  for(const material of materials){
    resources.add(material);
    for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
    for(const u of Object.values(material.uniforms||{})){
      const value=u?.value;
      if(value?.isTexture)resources.add(value);
      if(Array.isArray(value))for(const item of value)if(item?.isTexture)resources.add(item);
    }
  }
  for(const texture of [map,scene.background,scene.environment])if(texture?.isTexture)resources.add(texture);
  for(const resource of resources)resource.dispose();
  scene.clear();
}

// The tip and picking share a camera ray even while the aperture is opening.
// A quick click can supply both edges in one frame. Distinguish a beam's
// visible afterglow from a button still being held. — GPT-6.3 Astra
export function createRoom(zone,create,options={}){
  const scene=new T.Scene(),aim=new T.Vector3(),ray=new T.Vector3();
  const ink=new T.Color(zone.accent).convertLinearToSRGB();
  const tone={a:ink,b:ink.clone().lerp(new T.Color(1,1,1),.68),twist:1.6,flare:.33};
  let seed=zone.title.split('').reduce((s,c)=>Math.imul(s^c.charCodeAt(0),16777619),2166136261);
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  let map,exhibit,previous=null,held=false,dropped=false,beam;
  const frame={time:0,dt:0,aim,age:0,pressed:false,released:false,down:false};
  function glow(color,size,opacity=1){
    const sprite=new T.Sprite(new T.SpriteMaterial({color,opacity,transparent:true,
      depthWrite:false,blending:T.AdditiveBlending,map:map??=lamp()}));
    sprite.scale.setScalar(size);
    return sprite;
  }
  function dispose(){
    if(dropped)return;
    dropped=true;
    try{exhibit?.dispose?.();}finally{release(scene,map);}
  }
  try{
    exhibit=create({scene,random,glow,...options});
    if(typeof exhibit?.update!=='function')throw new Error('Missing zone animation');
  }catch(error){dispose();throw error;}
  const contact={kind:'sky',tone,radius:.064,grip:1,holes:[],target:aim};
  function update(time,x,y,cast,half,camera,rows=900){
    frame.dt=previous===null?0:Math.min(.05,Math.max(0,time-previous));
    previous=time;
    frame.time+=frame.dt;
    frame.half=half;frame.aspect=camera.aspect;frame.camera=camera;frame.rows=rows;
    frame.down=!!cast?.held;
    frame.cast=cast;
    frame.pressed=!!cast&&cast!==beam&&(frame.down||cast.age===0);
    frame.released=(held||frame.pressed)&&!frame.down;
    frame.age=frame.down||frame.released?(cast?.age??frame.age):0;
    held=frame.down;beam=cast;
    const aiming=frame.down||frame.released;
    frame.x=aiming&&cast?cast.x*2-1:x;
    frame.y=aiming&&cast?cast.y*2-1:y;
    ray.set(frame.x,frame.y,.5).unproject(camera).sub(camera.position);
    aim.copy(camera.position).addScaledVector(ray,-camera.position.z/ray.z);
    aim.z=0;
    const point=exhibit.update(frame);
    contact.target=point?.isVector3&&Number.isFinite(point.lengthSq())&&point.z<7.8?point:aim;
    return contact;
  }
  return {scene,update,dispose,
    get stage(){return exhibit.stage??null;},
    preview:stage=>exhibit.preview?.(stage),
    setOuterLevels:value=>exhibit.setOuterLevels?.(value)};
}

// The first zone is Ethan's original universe. Keep its simulation frozen
// while away. Only the most recent destination may take over the viewport,
// including when someone rapidly clicks through a cold module cache. — GPT-6.3 Astra
export function tour(catalogue=zones,prepare=null,{outerLevels=false,zonePlay=true,home,seed=0}={}){
  let current=0,room=null,generation=0,closed=false,loading=null;
  let pending=null,roomPlay=zonePlay;
  const entry=catalogue.indexOf(outside);
  async function visit(index,stage=null){
    if(closed||!catalogue[index])return false;
    if(stage&&(index!==entry||!outerStops.some(stop=>stop.key===stage)||
      (!outerLevels&&stage!=='white')))return false;
    const token=++generation;
    pending=null;
    if(index===current&&(!room||roomPlay===zonePlay)){
      if(stage)room.preview(stage);
      return true;
    }
    const request=enter(index,stage,token);
    pending=request;
    try{return await request;}
    finally{if(pending===request)pending=null;}
  }
  async function enter(index,stage,token){
    let next=null;
    if(index){
      const zone=catalogue[index];
      const {create}=await zone.load();
      if(token!==generation)return false;
      // Leave the previous world moving during shader compilation. Coalesce
      // rapid presses so at most one more scene ever occupies GPU memory.
      // — GPT-6.3 Astra
      if(loading)await loading;
      if(token!==generation)return false;
      const play=zonePlay;
      next=createRoom(zone,create,index===entry?{zonePlay,outerLevels,home,seed}:{zonePlay});
      if(prepare){
        try{
          const pending=prepare(next.scene);
          loading=pending.catch(()=>{});
          await pending;
        }catch(error){next.dispose();throw error;}
        finally{loading=null;}
        if(token!==generation){next.dispose();return false;}
        // The switch can change while the GPU is preparing a world. Keep
        // the requested destination and release the stale scene first.
        if(play!==zonePlay){next.dispose();return enter(index,stage,token);}
      }
      if(index===entry){
        if(stage&&stage!=='white'&&!outerLevels){next.dispose();return false;}
        next.setOuterLevels(outerLevels);
        if(stage&&outerLevels)next.preview(stage);
      }
    }
    room?.dispose();
    room=next;current=index;roomPlay=zonePlay;
    return true;
  }
  return {
    get current(){return current;},get room(){return room;},
    get stage(){return room?.stage??null;},
    // Keep Ethan's place when he compares the extra things to do with
    // the original world. Rebuild only that room, never the planets or
    // the rest of Debug. A newer navigation request always wins. — GPT-6.3 Astra
    get zonePlay(){return room?roomPlay:zonePlay;},
    async setZonePlay(value){
      if(closed)return false;
      zonePlay=value!==false;
      if(pending)await pending;
      if(closed||pending||!room||roomPlay===zonePlay)return false;
      return visit(current,room.stage);
    },
    get outerLevels(){return outerLevels;},
    setOuterLevels(value){
      outerLevels=value===true;
      room?.setOuterLevels(outerLevels);
    },
    preview(stage){return visit(entry,stage);},
    visit,
    reset(){generation++;room?.dispose();room=null;current=0;},
    dispose(){closed=true;this.reset();}
  };
}

// Ethan wants to keep playing at the current level while dragging. Only
// holding still starts a trip, anywhere in the sky. portalCast supplies
// screen motion between frames. Synthetic casts use the normalised point.
export function stillPress(){
  let beam=null,moves=0,x=0,y=0,elapsed=0;
  return (cast,dt)=>{
    if(!cast?.held||cast.multiple){beam=null;return 0;}
    const moved=cast.moves!==undefined?moves!==cast.moves:Math.hypot(x-cast.x,y-cast.y)>.006;
    if(beam!==cast||moved){
      elapsed=beam===cast||cast.moves>0?-1.2:-.9;
      beam=cast;moves=cast.moves;x=cast.x;y=cast.y;
      return 0;
    }
    elapsed+=Math.min(.1,Math.max(0,dt));
    return Math.max(0,elapsed);
  };
}

export function collapseClock(){
  const hold=stillPress();
  let previous=null,completed=false;
  return (time,cast,away=false)=>{
    const dt=previous==null?0:Math.min(.1,Math.max(0,time-previous));
    previous=time;
    const elapsed=hold(away?null:cast,dt);
    if(!elapsed)completed=false;
    if(completed)return 0;
    // Preserve the long, quiet pull and the final fast contraction.
    const amount=elapsed<5?.3*elapsed/5:.3+.7*(elapsed-5)/3.75;
    completed=amount>=1;
    return Math.min(amount,1);
  };
}

// Each filament in the cosmic web is a family of stars, with a shared
// orbit and its own travel time towards the captured lens. The white field
// appears once the last strands have fallen into it. — GPT-6.3 Astra
export function collapseLight(seed){
  const advance=collapseClock(),layer=new T.Scene();
  let displayed=0,last=null;
  const centre=new T.Vector3(),origin=new T.Vector3(),u={centre:{value:centre},progress:{value:0},aspect:{value:1},time:{value:0}};
  const veil=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:u,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}`,
    fragmentShader:`uniform vec3 centre;uniform float progress,aspect;varying vec2 p;
      void main(){
        float r=length((p-centre.xy)*vec2(aspect,1.));
        float iris=4.*(1.-smoothstep(.3,.8,progress));
        float cover=smoothstep(iris-.33,iris+.32,r);
        float light=smoothstep(.85,1.,progress);
        float shock=exp(-38.*abs(r-iris));
        vec3 edge=vec3(.1,.42,.95)*shock+vec3(.25,.08,.03)*exp(-3.*abs(r-iris));
        float opacity=mix(.55*smoothstep(.0,.52,progress),1.,cover);
        gl_FragColor=vec4(mix(edge+vec3(.004,.008,.025),vec3(.97,.99,1.),light),
          max(opacity,smoothstep(.85,1.,progress))*smoothstep(0.,.23,progress));
      }`
  }));
  const geometry=new T.BufferGeometry(),noise=new Float32Array(8192*3);
  for(let i=0;i<noise.length;i++)noise[i]=(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  geometry.setAttribute('position',new T.BufferAttribute(noise,3));
  const stars=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:u,transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false,
    vertexShader:`uniform vec3 centre;uniform float progress,aspect,time;varying vec3 tint;
      void main(){
        float arm=floor(position.x*38.),size=position.z;
        float u=fract(position.y-time*.14);
        float zoom=1.-smoothstep(.53,.91,progress);
        float radius=(.01+3.2*u*u)*zoom;
        float braid=sin(arm*51.7+6.*u+.27*time);
        float a=arm*2.4+.81*braid+1.9*u+progress*7.*(1.-u)+time*.18;
        float spread=(fract(position.x*38.)-.5)*(.008+.13*size*size);
        vec2 v=radius*vec2(cos(a+spread),sin(a+spread));
        v.y+=.09*zoom*sin(arm*1.3+u*8.)*smoothstep(0.,.25,u);
        gl_Position=vec4(centre.xy+v/vec2(aspect,1.),0.,1.);
        gl_PointSize=1.55+4.*pow(size,6.);
        float gain=smoothstep(0.,.31,progress)*(1.-smoothstep(.79,.91,progress));
        tint=mix(vec3(.18,.4,1.),vec3(1.,.64,.26),.5+.5*sin(arm*18.7))*gain*(.24+.74*size);
      }`,
    fragmentShader:`varying vec3 tint;void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(tint*exp(-14.*dot(p,p)),1.);}`
  }));
  veil.frustumCulled=stars.frustumCulled=false;stars.renderOrder=1;
  layer.add(veil,stars);
  return {
    draw(renderer,camera,contact,cast,time,away){
      const next=advance(time,cast,away);
      const dt=last===null?0:Math.max(0,Math.min(.1,time-last));
      last=time;
      displayed=away?0:Math.max(next,displayed-dt*2.25);
      const amount=displayed;
      if(!amount)return false;
      if(amount<=.31){
        const source=contact.target;
        if(source)origin.copy(source).project(camera);
      }
      centre.copy(origin).multiplyScalar(1-T.MathUtils.smoothstep(amount,.31,.77));
      u.progress.value=amount;u.time.value=time;u.aspect.value=camera.aspect;
      renderer.render(layer,camera);
      return next===1;
    },
    dispose(){
      for(const node of layer.children){node.geometry.dispose();node.material.dispose();}
      layer.clear();
    }
  };
}
