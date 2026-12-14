// Decoration is independent of the dashboard, its polling and the IMU.
// Only a primary press inside the portal captures a pointer. Hover stays passive.
export function animateBackdrop(canvas,loadScene=()=>import('./lair.mjs')) {
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  let generation=0,engine=null,pending=false,visible=false,failed=false,frame=0,then=0,seconds=0;
  const room=canvas.parentElement, panel=document.querySelector('main');
  let x=0,y=0,wantX=0,wantY=0,dirty=true,side=0,opening=0,offset=0;
  const active=()=>visible && !document.hidden && !quiet.matches && !failed;
  const button=document.getElementById?.('cast');
  const beam=button&&portalCast(button,room,active,sync);
  function stop(){
    beam?.cancel();
    if(button)button.hidden=true;
    cancelAnimationFrame(frame);frame=then=0;
  }
  function fallback(){
    generation++;failed=true;stop();canvas.classList.remove('lit');
    engine?.dispose();engine=null;
  }
  function paint(now){
    if(!active() || !engine){stop();return;}
    frame=0;
    // When only the shelves remain, rest until the next mouse move or scroll.
    const moving=Math.abs(x-wantX)+Math.abs(y-wantY)>.004;
    if(!beam?.playing && then && now-then<(moving?16:49) && !dirty){
      frame=requestAnimationFrame(paint);return;
    }
    const dt=then?Math.min(.1,(now-then)/1000):0;
    then=now;seconds+=dt;
    const mix=1-Math.exp(-dt*11);
    x+=(wantX-x)*mix;y+=(wantY-y)*mix;
    try{
      if(dirty){
        opening=room.clientHeight;
        side=panel?Math.max(0,panel.offsetLeft-16):0;
        engine.resize(canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio||1,opening,side);
        dirty=false;
      }
      offset=side>=16?Math.max(0,window.scrollY):0;
      if(beam){
        if(offset>=opening)beam.cancel();
        engine.draw(seconds,x,y,offset,beam.sample(now));
        if(button.hidden)button.hidden=false;
      }else engine.draw(seconds,x,y,offset);
      if(!canvas.classList.contains('lit'))canvas.classList.add('lit');
      if(offset<opening || moving)frame=requestAnimationFrame(paint);
      else then=0;
    }catch{fallback();}
  }
  async function sync(){
    if(!active()){
      stop();
      if(quiet.matches)canvas.classList.remove('lit');
      return;
    }
    if(pending||frame)return;
    if(!engine){
      const token=++generation;
      pending=true;
      try{
        const {observatory}=await loadScene();
        if(!active()||token!==generation)return;
        const gl=canvas.getContext('webgl2',{antialias:true,powerPreference:'low-power'});
        if(!gl){fallback();return;}
        const scene=await observatory(canvas,gl);
        if(failed||token!==generation){scene.dispose();return;}
        engine=scene;
      }catch{if(token===generation)fallback();}
      finally{
        pending=false;
        if(token!==generation && active())sync();
      }
    }
    if(active() && engine && !frame)frame=requestAnimationFrame(paint);
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();fallback();});
  canvas.addEventListener('webglcontextrestored',()=>{failed=false;dirty=true;return sync();});
  new ResizeObserver(()=>{dirty=true;sync();}).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;return sync();}).observe(canvas);
  quiet.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('scroll',()=>{
    beam?.cancel();
    if(side>=16 && (offset<opening || window.scrollY<opening)){then=0;sync();}
  },{passive:true});
  function centre(){beam?.cancel();wantX=0;wantY=0;sync();}
  window.addEventListener('blur',centre);
  document.addEventListener('pointerleave',centre);
  window.addEventListener('pagehide',centre);
  window.addEventListener('pointermove',event=>{
    if(!active() || event.pointerType==='touch')return;
    wantX=Math.max(-1,Math.min(1,event.clientX/window.innerWidth*2-1));
    wantY=Math.max(-1,Math.min(1,1-event.clientY/window.innerHeight*2));
    if(!frame)sync();
  },{passive:true});
}

// A tap must survive a down/up pair between display frames. The press has
// full light on its first frame. A held cast never times out or compounds.
export function portalCast(button,room,active,wake){
  let cast=null,owner=null;
  const enabled=()=>!button.hidden&&active();
  const clamp=v=>Math.max(0,Math.min(1,v));
  function aim(event){
    const bounds=room.getBoundingClientRect();
    cast.x=clamp((event.clientX-bounds.left)/Math.max(1,bounds.width));
    cast.y=1-clamp((event.clientY-bounds.top)/Math.max(1,bounds.height));
  }
  function start(id,event){
    if(!enabled()||owner!==null)return;
    owner=id;
    cast={x:.27,y:.68,age:0,fade:0,first:null,released:null};
    if(event)aim(event);
    wake();
  }
  function release(id){
    if(owner!==id)return;
    owner=null;
    if(typeof id==='number' && button.hasPointerCapture(id))button.releasePointerCapture(id);
  }
  function cancel(){
    if(owner!==null)release(owner);
    cast=null;
  }
  button.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.isPrimary===false||owner!==null||!enabled()||event.ctrlKey)return;
    button.setPointerCapture(event.pointerId);
    start(event.pointerId,event);
  });
  button.addEventListener('pointermove',event=>{
    if(owner!==event.pointerId)return;
    if(!(event.buttons&1)){release(owner);return;}
    aim(event);
  });
  button.addEventListener('pointerup',event=>release(event.pointerId));
  for(const name of ['pointercancel','lostpointercapture']){
    button.addEventListener(name,event=>{if(event.pointerId===owner)cancel();});
  }
  // Native button semantics for keyboard and assistive technology. Do not
  // fire again on the click that the browser sends after a pointer release.
  button.addEventListener('keydown',event=>{
    if(event.key!==' '&&event.key!=='Enter')return;
    event.preventDefault();
    if(!event.repeat)start(event.key);
  });
  button.addEventListener('keyup',event=>release(event.key));
  button.addEventListener('click',event=>{
    if(event.detail===0 && owner===null){start('click');release('click');}
  });
  button.addEventListener('blur',cancel);
  return {cancel,
    get playing(){return cast!==null;},
    sample(now){
      if(!cast)return null;
      cast.first??=now;
      cast.age=(now-cast.first)*.001;
      if(owner===null){
        cast.released??=Math.max(cast.first+155,now);
        const a=clamp((now-cast.released)/330);
        if(a>=1){cast=null;return null;}
        cast.fade=a*a*(3-2*a);
      }
      return cast;
    }
  };
}

const canvas=globalThis.document?.querySelector('canvas[data-lair]');
if(canvas && typeof IntersectionObserver!=='undefined' && typeof ResizeObserver!=='undefined')animateBackdrop(canvas);
