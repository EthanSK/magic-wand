import {zoneNavigation} from './zone-nav.mjs';

// Ethan wants the taller view to stay open. Size and animation have
// separate lifetimes, so putting the sky to sleep cannot move the page.
export function aperture(){
  let progress=0,latched=false;
  return {
    get growing(){return latched&&progress<1;},
    close(){latched=false;progress=0;},
    update(dt,cast){
      if(cast)latched=true;
      if(latched)progress=Math.min(1,progress+Math.min(.1,dt)/1.14);
      return progress*progress*(3-2*progress);
    }
  };
}
// Ethan wants the physics to tend towards a very slow drift while the
// display stays smooth. Keep the same 120 Hz orbital integrator. Change
// how much simulated time passes, never the size of a gravity step.
// A press still gets an immediate frame, even between poses. — GPT-6.3 Astra
export function skyClock(){
  let speed=1,seconds=0,resting=false;
  return (elapsed,quiet,pinned)=>{
    const target=pinned?1/60:quiet?1/30:1;
    // A delayed timer belongs to the old pace. Never replay that whole
    // wait at the new interactive speed, or jump on a background restore.
    const dt=Math.min(elapsed,resting?.6:.1);
    const tau=quiet?2.8:.052;
    const old=speed;
    const waking=resting&&!quiet;
    if(pinned)speed=target;
    else if(!waking)speed+=(target-speed)*(-Math.expm1(-dt/tau));
    const delta=waking?dt*old:dt*target+(pinned?0:(old-speed)*tau);
    seconds+=Math.min(.1,delta);
    resting=quiet;
    return {seconds,speed};
  };
}

// Retain the last full-detail frame above the next one for one step.
// Two reusable buffers let the compositor finish a transition while we
// save the next image. No pixel reads, GPU fences or JS animation ticks.
// Only the visible strip above the dashboard needs a copy. — GPT-6.3 Astra
export function idleFrames(canvas){
  const room=canvas.parentElement;
  let layers=[],front=1,fade=null,disabled=false;
  function clear(){
    if(!layers.length)return;
    fade?.cancel();fade=null;
    for(const {element} of layers)element.remove();
    layers=[];front=1;
  }
  function save(opening,interval){
    if(disabled||!canvas.animate||!canvas.width||!canvas.clientHeight)return;
    const width=canvas.width;
    const height=Math.min(canvas.height,Math.ceil(opening*canvas.height/canvas.clientHeight));
    if(height<1){clear();return;}
    try{
      const previous=layers[front]?.element;
      if(previous&&(previous.width!==width||previous.height!==height))clear();
      front=1-front;
      if(!layers[front]){
        const element=document.createElement('canvas');
        element.width=width;element.height=height;
        element.setAttribute('aria-hidden','true');
        element.style.cssText='opacity:0;pointer-events:none;will-change:opacity;height:'+
          (height*canvas.clientHeight/canvas.height)+'px';
        const context=element.getContext('2d',{alpha:false});
        if(!context)throw Error('Missing idle buffer');
        room.append(element);layers[front]={element,context};
      }
      layers[front].context.drawImage(canvas,0,0,width,height,0,0,width,height);
      fade?.cancel();
      fade=layers[1-front]?.element.animate([{opacity:1},{opacity:0}],{duration:interval,easing:'linear'});
    }catch{
      // A WebGL-only canvas can still show all of the live scene.
      clear();disabled=true;
    }
  }
  return {save,clear};
}

// The title can be shorter than its box because the version row below it
// is wider. Measure the text and neighbouring controls when layout changes,
// never on physics frames. When they wrap, give Scroll down its own row.
function positionScrollDown(button){
  const header=button.parentElement,title=header.querySelector('h1');
  const brand=header.querySelector('.brand'),versions=header.querySelector('.version-line');
  const connection=header.querySelector('.connection');
  const text=document.createRange();text.selectNodeContents(title);
  const observer=new ResizeObserver(()=>{
    if(button.hidden)return;
    const pill=button.getBoundingClientRect(),box=header.getBoundingClientRect();
    const label=title.getBoundingClientRect(),right=connection.getBoundingClientRect();
    const centre=label.top+label.height/2;
    const fits=text.getBoundingClientRect().right+14<=pill.left &&
      (right.left>=pill.right+14 || right.top>=centre+pill.height/2+8) &&
      versions.getBoundingClientRect().top>=centre+pill.height/2+3;
    const above=Math.min(brand.getBoundingClientRect().top,right.top)-pill.height/2-14;
    button.style.top=(Math.max(pill.height/2+8,fits?centre-box.top:above-box.top))+'px';
  });
  for(const part of [header,brand,title,versions,connection,button])observer.observe(part);
}

// Keep an older Receiver and its previews on their original beam. Zero
// means Latest on that Receiver. Standalone has no Receiver or live mode.
// The overlay reads these details separately from the world's hit test.
export function beamTrail(snapshot){
  if(snapshot===undefined)return {element:'electricity',selection:false};
  const settings=snapshot?.settings,menu=settings?.previews?.wandAnimations;
  const value=settings?.values?.[menu?.key];
  if(!settings?.values?.wandAnimations||!(menu?.labels?.length>=8)||value!==0)return null;
  const usage=snapshot.usage;
  if(usage?.trailElement==='off')return null;
  const element=usage?.trailElement??'electricity';
  return {element,selection:usage?.selection===true};
}

// Only a primary press inside the portal captures a pointer. Hover stays passive.
export function animateBackdrop(canvas,loadScene=()=>import('./lair.mjs')) {
  const quiet=matchMedia('(prefers-reduced-motion: reduce)');
  let generation=0,engine=null,pending=false,visible=false,failed=false,frame=0,then=0;
  const clock=skyClock(),frames=idleFrames(canvas);
  const room=canvas.parentElement;
  let x=0,y=0,wantX=0,wantY=0,dirty=true,opening=0,offset=0;
  const disabled=()=>document.documentElement?.dataset?.wandStill==='1';
  const active=()=>!disabled() && visible && !document.documentElement?.hasAttribute?.("data-updating-sky") && !document.hidden && !quiet.matches && !failed;
  const button=document.getElementById?.('wand-debug-observatory-beam');
  const beam=button&&portalCast(button,room,active,sync);
  // Ethan's circular idle button affects only this view. A deliberate
  // cast always wakes it. Hovering the moon should not change the answer.
  const idle=document.getElementById?.('sky-idle');
  const scrollDown=document.getElementById?.('sky-scroll');
  if(scrollDown?.parentElement)positionScrollDown(scrollDown);
  let pinned=false;
  function showPower(mode){
    if(!idle)return;
    if(idle.hidden)idle.hidden=false;
    if(idle.dataset.mode===mode)return;
    idle.dataset.mode=mode;
    idle.setAttribute('aria-pressed',String(pinned));
    const message=pinned?'Sky held idle. Click to wake.':mode==='active'?
      'Sky active. Click to keep it idle.':mode==='quiet'?
      'Sky slowing down. Click to keep it idle.':'Sky idle. Click to keep it idle.';
    idle.setAttribute('aria-label',message);
  }
  idle?.addEventListener('click',()=>{
    pinned=!pinned;
    beam?.cancel();playing=false;rest=pinned?36:0;
    mouseY=null;over=false;wantX=x;wantY=y;
    showPower(pinned?'held':'active');sync();
  });
  const door=aperture(),root=document.documentElement;
  let open=0,hover=0,over=false,rest=0,playing=false;
  let cursor=null,drawnCursor=null,mouseY=null,nap=null,approach=0,zoom=0;
  function cancelNap(){
    if(nap!==null)window.clearTimeout(nap);
    nap=null;
  }
  // Only a continuous, still press carries through the opening. A trip
  // via the picker always lets go of the previous world.
  let travelling=false,departure=null;
  const navigation=zoneNavigation(canvas,()=>engine,throughHole=>{
    if(!throughHole)beam?.cancel();
    pinned=false;playing=true;rest=0;travelling=true;
    frames.clear();cancelNap();sync();
  });
  const outerLevels=()=>canvas.wandOuterLevels?.()===true;
  const zonePlay=()=>canvas.wandZonePlay?.()!==false;
  // Settings can change from the other Debug window. Clear the old press
  // and any idle image so they cannot play a move in the new room. — GPT-6.3 Astra
  canvas.addEventListener('wand-zone-play',async()=>{
    const live=engine;
    if(!live?.journey)return;
    beam?.cancel();frames.clear();
    try{await live.journey.setZonePlay(zonePlay());}
    catch(error){
      if(live===engine)navigation?.recover(error);
    }
    if(live===engine){frames.clear();sync();}
  });
  canvas.addEventListener('wand-outer-levels',()=>{
    if(!engine)return;
    engine.setOuterLevels?.(outerLevels());
    frames.clear();sync();
  });
  function widen(value){
    if(value===open)return;
    open=value;dirty=true;
    root?.style.setProperty('--unfold',String(value));
    // The expanded sky stays open even when idle. Give the Wand a fixed
    // click target once it stops growing, outside the beam's drag surface. — GPT-6.3 Astra
    if(scrollDown)scrollDown.hidden=value!==1;
  }
  // Ethan wants Scroll down to end this cast, too. Collapse in the capture
  // phase so the controls' scroll target uses the compact header geometry.
  // Clear both the last cast and the camera move. Only a new press can open it.
  scrollDown?.addEventListener?.('click',()=>{
    navigation?.cancel();travelling=false;beam?.cancel();door.close();approach=zoom=0;
    playing=over=false;mouseY=null;cursor=drawnCursor=null;
    hover=then=0;frames.clear();widen(0);sync();
  },true);
  function stop(){
    frames.clear();cancelNap();over=false;cursor=null;mouseY=null;dirty=true;
    beam?.cancel();
    navigation?.hide();departure=null;
    // Chrome can paint with Reduce Motion already set before the media
    // query's change callback. Both paths should show the still poster.
    if(quiet.matches||disabled())canvas.classList.remove('lit');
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
    const dt=then?Math.min(.6,(now-then)/1000):0;
    then=now;
    const cast=beam?.sample(now);
    if(cast){pinned=false;playing=true;rest=0;}
    else rest+=dt;
    const quietSky=pinned||!(cast||door.growing||moving||rest<(playing?5:.82));
    const {seconds,speed}=clock(dt,quietSky,pinned);
    // Keep taking live frames during the dolly. At rest, request one
    // new pose per gravity step and let the compositor blend in between.
    const interval=quietSky&&(!open||zoom===1)?1000*engine.step/speed:0;
    widen(door.update(dt,cast||travelling));travelling=false;
    // Keep the first throw legible as the header grows. A second,
    // slower dolly fills the width and stays there after release.
    if(open>.66)approach=Math.min(1,approach+dt/3.65);
    zoom=approach*approach*(3-2*approach);
    hover+=(Number(over)-hover)*(1-Math.exp(-dt*7));
    const aiming=cast?.held||cast?.age===0;
    if(aiming){
      wantX=cast.x*2-1;wantY=cast.y*2-1;
      if(cast.age===0){x=cast.startX*2-1;y=cast.startY*2-1;}
    }else if(mouseY!==null){
      wantY=Math.max(-1,Math.min(1,1-(mouseY+window.scrollY)/Math.max(1,dirty?room.clientHeight:opening)*2));
    }
    const mix=cast?.age===0?0:1-Math.exp(-dt*(cast?33:23));
    x+=(wantX-x)*mix;y+=(wantY-y)*mix;
    try{
      if(dirty){
        frames.clear();
        opening=room.clientHeight;
        engine.resize(canvas.clientWidth,canvas.clientHeight,window.devicePixelRatio||1,opening);
        dirty=false;
      }
      offset=Math.max(0,window.scrollY);
      if(beam){
        if(offset>=opening)beam.cancel();
        // The OS has already turned Wand movement into a cursor position.
        // Keep the sky's easing for the planets only. A press can arrive
        // before the first move, including while the scene is loading.
        if(aiming&&cast.clientX!==undefined)cursor={x:cast.clientX,y:cast.clientY};
        const cx=aiming?cast.x*2-1:cursor?cursor.x/window.innerWidth*2-1:x;
        const cy=aiming?cast.y*2-1:cursor?1-(cursor.y+offset)/Math.max(1,opening)*2:y;
        if(cast&&offset<opening)cast.trail=beamTrail(canvas.wandBeam?.(now));
        // Keep the white final frame until the new shader is ready, even
        // on a cold load. Otherwise the original sky flashes back in.
        const collapse=!departure && engine.draw(seconds,x,y,offset,offset>=opening?null:cast,open,hover,zoom,cx,cy);
        if(button.hidden)button.hidden=false;
        navigation?.show();
        if(cast?.age===0)navigation?.reveal();
        if(collapse===true){
          const trip=navigation?.leaveUniverse();
          if(trip){
            departure=trip;
            trip.finally(()=>{if(departure===trip)departure=null;});
          }
        }
      }else engine.draw(seconds,x,y,offset);
      if(!canvas.classList.contains('lit'))canvas.classList.add('lit');
      if(offset>=opening){
        frames.clear();then=0;rest=0;playing=false;if(idle)idle.hidden=true;
        return;
      }
      if(quietSky)playing=false;
      showPower(pinned?'held':!quietSky?'active':rest<30?'quiet':'auto');
      if(interval>=40){
        // Never crossfade an old cursor over a new one in the idle sky.
        if(cursor!==drawnCursor)frames.clear();
        else frames.save(opening-offset,interval);
        nap=window.setTimeout(()=>{nap=null;sync();},interval-8);
      }else{
        frames.clear();frame=requestAnimationFrame(paint);
      }
      drawnCursor=cursor;
    }catch(error){
      if(navigation?.recover(error)){beam?.cancel();frames.clear();frame=requestAnimationFrame(paint);}
      else fallback();
    }
  }
  async function sync(){
    cancelNap();
    if(!active()){
      stop();
      if(disabled()){
        navigation?.cancel();travelling=false;door.close();approach=zoom=0;
        playing=false;hover=0;drawnCursor=null;widen(0);
        generation++;engine?.dispose();engine=null;
      }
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
        const scene=await observatory(canvas,gl,{outerLevels:outerLevels(),zonePlay:zonePlay()});
        if(failed||disabled()||token!==generation){scene.dispose();return;}
        scene.setOuterLevels?.(outerLevels());
        scene.journey?.setZonePlay?.(zonePlay());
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
  document.addEventListener('wand-motion-change',sync);
  document.addEventListener('visibilitychange',sync);
  document.addEventListener('wand-room-change',sync);
  window.addEventListener('scroll',()=>{
    beam?.cancel();
    if(offset<opening || window.scrollY<opening){frames.clear();then=0;sync();}
  },{passive:true});
  function centre(){
    beam?.cancel();cursor=null;mouseY=null;over=false;wantX=0;wantY=0;
    if(offset>=opening){x=y=hover=0;return;}
    sync();
  }
  window.addEventListener('blur',centre);
  document.addEventListener('pointerleave',centre);
  window.addEventListener('pagehide',stop);
  window.addEventListener('pageshow',sync);
  window.addEventListener('pointermove',event=>{
    if(!active() || pinned || event.pointerType==='touch' || offset>=opening || navigation?.contains(event.target) || idle?.contains(event.target))return;
    cursor={x:event.clientX,y:event.clientY};
    mouseY=event.clientY;
    const dx=event.clientX-window.innerWidth*.5,dy=mouseY+window.scrollY-opening*.5;
    const rim=opening*(.78-.25*open);
    const inside=Math.hypot(dx,dy)<Math.min(rim+(window.innerWidth*.49-rim)*zoom,window.innerWidth*.49);
    if(mouseY+window.scrollY>opening&&!beam?.holding){
      // Moving over settings still points the Wand while it is visible.
      // Do not wake the physics or expand the sky just to follow the cursor.
      over=false;mouseY=null;
      if(!frame)sync();
      return;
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
    cast.clientX=event.clientX;cast.clientY=event.clientY;
    const bounds=room.getBoundingClientRect();
    cast.x=clamp((event.clientX-bounds.left)/Math.max(1,bounds.width));
    cast.y=1-clamp((event.clientY-bounds.top)/Math.max(1,bounds.height));
  }
  function start(id,event){
    if(!enabled()||owner!==null)return;
    owner=id;
    cast={x:.27,y:.68,age:0,fade:0,first:null,released:null};
    if(event){
      aim(event);
      cast.stillX=event.clientX;cast.stillY=event.clientY;
      cast.slop=event.pointerType==='touch'?12:6;
      cast.moves=0;
    }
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
    if(owner!==null&&cast&&event.isPrimary===false)cast.multiple=true;
    if(event.button!==0||event.isPrimary===false||owner!==null||!enabled()||event.ctrlKey)return;
    button.setPointerCapture(event.pointerId);
    start(event.pointerId,event);
  });
  // Remember a turn even if it starts and ends between frames. Measure
  // device-independent screen travel, not the expanding sky under the hand.
  function travel(point){
    if(Math.hypot(point.clientX-cast.stillX,point.clientY-cast.stillY)>cast.slop){
      cast.moves++;
      cast.stillX=point.clientX;cast.stillY=point.clientY;
    }
  }
  button.addEventListener('pointermove',event=>{
    if(owner!==event.pointerId)return;
    if(!(event.buttons&1)){release(owner);return;}
    // Integrate in the same frame as the visible opening. Keep the
    // click point for picking even if the first drag precedes that frame.
    for(const point of event.getCoalescedEvents?.()||[])travel(point);
    travel(event);aim(event);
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
