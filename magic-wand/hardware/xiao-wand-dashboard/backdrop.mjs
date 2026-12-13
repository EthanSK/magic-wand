// Decoration is independent of the dashboard, its polling and the IMU.
// Pointer parallax doesn't request any motion data, focus or pointer capture.
export function animateBackdrop(canvas,loadScene=()=>import('./lair.mjs')) {
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  let engine=null,pending=false,visible=false,failed=false,frame=0,then=0,seconds=0;
  let x=0,y=0,wantX=0,wantY=0,dirty=true;
  const active=()=>visible && !document.hidden && !quiet.matches && !failed;
  function stop(){
    cancelAnimationFrame(frame);frame=then=0;
  }
  function fallback(){
    failed=true;stop();canvas.classList.remove('lit');
    engine?.dispose();engine=null;
  }
  function paint(now){
    if(!active() || !engine){stop();return;}
    frame=requestAnimationFrame(paint);
    // 20 ambient frames/s, smooth high-rate parallax only during interaction.
    const moving=Math.abs(x-wantX)+Math.abs(y-wantY)>.004;
    if(then && now-then<(moving?16:49) && !dirty)return;
    const dt=then?Math.min(.1,(now-then)/1000):0;
    then=now;seconds+=dt;
    const mix=1-Math.exp(-dt*6);
    x+=(wantX-x)*mix;y+=(wantY-y)*mix;
    try{
      if(dirty){
        engine.resize(canvas.clientWidth,canvas.clientHeight);
        dirty=false;
      }
      engine.draw(seconds,x,y);
      if(!canvas.classList.contains('lit'))canvas.classList.add('lit');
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
      pending=true;
      try{
        const {observatory}=await loadScene();
        if(!active())return;
        const gl=canvas.getContext('webgl2',{antialias:true,powerPreference:'low-power'});
        if(!gl){fallback();return;}
        engine=observatory(canvas,gl);
      }catch{fallback();}
      finally{pending=false;}
    }
    if(active() && engine && !frame)frame=requestAnimationFrame(paint);
  }
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();fallback();});
  canvas.addEventListener('webglcontextrestored',()=>{failed=false;dirty=true;sync();});
  new ResizeObserver(()=>{dirty=true;}).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(canvas);
  quiet.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pointermove',event=>{
    if(!active() || event.pointerType==='touch')return;
    wantX=event.clientX/innerWidth*2-1;
    wantY=1-event.clientY/innerHeight*2;
  },{passive:true});
}

const canvas=globalThis.document?.querySelector('canvas[data-lair]');
if(canvas && typeof IntersectionObserver!=='undefined' && typeof ResizeObserver!=='undefined')animateBackdrop(canvas);
