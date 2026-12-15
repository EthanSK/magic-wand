// Ethan wants the taller view to stay open. Size and animation have
// separate lifetimes, so putting the sky to sleep cannot move the page.
export function aperture(){
  let progress=0,latched=false;
  return {
    get growing(){return latched&&progress<1;},
    update(dt,cast){
      if(cast)latched=true;
      if(latched)progress=Math.min(1,progress+Math.min(.1,dt)/1.14);
      return progress*progress*(3-2*progress);
    }
  };
}
// Decoration is independent of the dashboard, its polling and the IMU.
// Only a primary press inside the portal captures a pointer. Hover stays passive.
export function animateBackdrop(canvas,loadScene=()=>import('./lair.mjs')) {
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  let generation=0,engine=null,pending=false,visible=false,failed=false,frame=0,then=0,seconds=0;
  const room=canvas.parentElement;
  let x=0,y=0,wantX=0,wantY=0,dirty=true,opening=0,offset=0;
  const active=()=>visible && !document.hidden && !quiet.matches && !failed;
  const button=document.getElementById?.('cast');
  const beam=button&&portalCast(button,room,active,sync);
  // Ethan's circular idle button affects only this view. A deliberate
  // cast always wakes it. Hovering the moon should not change the answer.
  const idle=document.getElementById?.('sky-idle');
  let pinned=false;
  function showPower(mode){
    if(!idle)return;
    idle.hidden=false;
    if(idle.dataset.mode===mode)return;
    idle.dataset.mode=mode;
    idle.setAttribute('aria-pressed',String(pinned));
    const message=pinned?'Sky held idle. Click to wake.':mode==='active'?
      'Sky active. Click to keep it idle.':mode==='quiet'?
      'Sky slowing down. Click to keep it idle.':'Sky idle. Click to keep it idle.';
    idle.setAttribute('aria-label',message);
    idle.querySelector('span').textContent=message;
  }
  idle?.addEventListener('click',()=>{
    pinned=!pinned;
    beam?.cancel();playing=false;rest=pinned?36:0;
    mouseY=null;over=false;wantX=x;wantY=y;
    showPower(pinned?'held':'active');sync();
  });
  const door=aperture(),root=document.documentElement;
  let open=0,hover=0,over=false,rest=0,playing=false;
  let mouseY=null,nap=null,approach=0,zoom=0;
  function cancelNap(){
    if(nap!==null)window.clearTimeout(nap);
    nap=null;
  }
  function widen(value){
    if(value===open)return;
    open=value;dirty=true;
    root?.style.setProperty('--unfold',String(value));
  }
  function stop(){
    cancelNap();over=false;mouseY=null;dirty=true;
    beam?.cancel();
    if(button)button.hidden=true;
    if(idle)idle.hidden=true;
    cancelAnimationFrame(frame);frame=then=0;
  }
  function fallback(){
    generation++;failed=true;stop();canvas.classList.remove('lit');
    engine?.dispose();engine=null;
  }
  function paint(now){
    if(!active() || !engine){stop();return;}
    frame=0;
    const moving=Math.abs(x-wantX)+Math.abs(y-wantY)>.001 || Math.abs(hover-Number(over))>.001;
    const interval=playing||moving&&!pinned?0:49;
    if(then&&now-then<interval&&!dirty&&!beam?.playing){
      frame=requestAnimationFrame(paint);return;
    }
    const dt=then?Math.min(.14,(now-then)/1000):0;
    then=now;seconds+=dt;
    const cast=beam?.sample(now);
    if(cast){pinned=false;playing=true;rest=0;}
    else rest+=dt;
    widen(door.update(dt,cast));
    // Keep the first throw legible as the header grows. A second,
    // slower dolly fills the width and stays there after release.
    if(open>.66)approach=Math.min(1,approach+dt/3.65);
    zoom=approach*approach*(3-2*approach);
    hover+=(Number(over)-hover)*(1-Math.exp(-dt*7));
    if(cast?.held||cast?.age===0){
      wantX=cast.x*2-1;wantY=cast.y*2-1;
      if(cast.age===0){x=cast.startX*2-1;y=cast.startY*2-1;}
    }else if(mouseY!==null){
      wantY=Math.max(-1,Math.min(1,1-(mouseY+window.scrollY)/Math.max(1,room.clientHeight)*2));
    }
    const mix=cast?.age===0?0:1-Math.exp(-dt*(cast?33:23));
    x+=(wantX-x)*mix;y+=(wantY-y)*mix;
    try{
      if(dirty){
        opening=room.clientHeight;
        engine.resize(canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio||1,opening);
        dirty=false;
      }
      offset=Math.max(0,window.scrollY);
      if(beam){
        if(offset>=opening)beam.cancel();
        engine.draw(seconds,x,y,offset,offset>=opening?null:cast,open,hover,playing,zoom);
        if(button.hidden)button.hidden=false;
      }else engine.draw(seconds,x,y,offset);
      if(!canvas.classList.contains('lit'))canvas.classList.add('lit');
      // Ethan wants a screensaver while the portal is still in view.
      // Allow one display frame after the timer. Input cancels the wait.
      if(offset>=opening){then=0;rest=0;playing=false;if(idle)idle.hidden=true;}
      else if(pinned){
        showPower('held');
        nap=window.setTimeout(()=>{nap=null;sync();},128);
      }
      else if(beam?.playing||door.growing||moving||rest<(playing?5:.82)){
        showPower('active');
        frame=requestAnimationFrame(paint);
      }else{
        playing=false;
        // Quiet play starts at five seconds. Ethan's deeper screensaver
        // keeps the full scene moving while waking the CPU less often.
        showPower(rest<30?'quiet':'auto');
        const sleep=Math.max(0,Math.min(1,(rest-30)/5));
        nap=window.setTimeout(()=>{nap=null;sync();},54+49*sleep*sleep*(3-2*sleep));
      }
    }catch{fallback();}
  }
  async function sync(){
    cancelNap();
    if(!active()){
      stop();
      if(quiet.matches)canvas.classList.remove('lit');
      return;
    }
    if(frame)return;
    // Ethan should be able to grab what he sees on the opening still.
    // Start the clock on the first drawn frame, even if the press and
    // release both happened while the texture or the meshes were loading.
    if(button)button.hidden=false;
    if(pending)return;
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
    if(offset<opening || window.scrollY<opening){then=0;sync();}
  },{passive:true});
  function centre(){
    beam?.cancel();mouseY=null;over=false;wantX=0;wantY=0;
    if(offset>=opening){x=y=hover=0;return;}
    sync();
  }
  window.addEventListener('blur',centre);
  document.addEventListener('pointerleave',centre);
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',sync);
  window.addEventListener('pointermove',event=>{
    if(!active() || pinned || event.pointerType==='touch' || offset>=opening || idle?.contains(event.target))return;
    mouseY=event.clientY;
    const dx=event.clientX-window.innerWidth*.5,dy=mouseY+window.scrollY-opening*.5;
    const rim=opening*(.78-.25*open);
    const inside=Math.hypot(dx,dy)<Math.min(rim+(window.innerWidth*.49-rim)*zoom,window.innerWidth*.49);
    if(mouseY+window.scrollY>opening&&!beam?.holding){
      if(over){over=false;sync();}
      mouseY=null;return;
    }
    rest=0;over=inside;
    if(beam?.holding)return;
    wantX=Math.max(-1,Math.min(1,event.clientX/window.innerWidth*2-1));
    wantY=Math.max(-1,Math.min(1,1-(event.clientY+offset)/Math.max(1,opening)*2));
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
    cast.clientY=event.clientY;
    const bounds=room.getBoundingClientRect();
    cast.x=clamp((event.clientX-bounds.left)/Math.max(1,bounds.width));
    cast.y=1-clamp((event.clientY-bounds.top)/Math.max(1,bounds.height));
  }
  function start(id,event){
    if(!enabled()||owner!==null)return;
    owner=id;
    cast={x:.27,y:.68,age:0,fade:0,first:null,released:null};
    if(event)aim(event);
    cast.startX=cast.x;cast.startY=cast.y;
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
    // Integrate in the same frame as the visible opening. Keep the
    // click point for picking even if the first drag precedes that frame.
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
    get holding(){return owner!==null;},
    get playing(){return cast!==null;},
    sample(now){
      if(!cast)return null;
      cast.held=owner!==null;
      if(cast.held&&cast.clientY!==undefined){
        const bounds=room.getBoundingClientRect();
        cast.y=1-clamp((cast.clientY-bounds.top)/Math.max(1,bounds.height));
      }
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
