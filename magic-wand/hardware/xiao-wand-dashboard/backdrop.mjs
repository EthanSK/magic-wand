// Decoration is independent of the dashboard, its polling and the IMU.
// Pointer parallax doesn't request any motion data, focus or pointer capture.
export function animateBackdrop(canvas,loadScene=()=>import('./lair.mjs')) {
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  let generation=0,engine=null,pending=false,visible=false,failed=false,frame=0,then=0,seconds=0;
  const room=canvas.parentElement, panel=document.querySelector('main');
  let x=0,y=0,wantX=0,wantY=0,dirty=true,side=0,opening=0,offset=0;
  const active=()=>visible && !document.hidden && !quiet.matches && !failed;
  function stop(){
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
    if(then && now-then<(moving?16:49) && !dirty){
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
      engine.draw(seconds,x,y,offset);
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
    if(side>=16 && (offset<opening || window.scrollY<opening)){then=0;sync();}
  },{passive:true});
  function centre(){wantX=0;wantY=0;sync();}
  window.addEventListener('blur',centre);
  document.addEventListener('pointerleave',centre);
  window.addEventListener('pointermove',event=>{
    if(!active() || event.pointerType==='touch')return;
    wantX=Math.max(-1,Math.min(1,event.clientX/window.innerWidth*2-1));
    wantY=Math.max(-1,Math.min(1,1-event.clientY/window.innerHeight*2));
    if(!frame)sync();
  },{passive:true});
}

const canvas=globalThis.document?.querySelector('canvas[data-lair]');
if(canvas && typeof IntersectionObserver!=='undefined' && typeof ResizeObserver!=='undefined')animateBackdrop(canvas);
