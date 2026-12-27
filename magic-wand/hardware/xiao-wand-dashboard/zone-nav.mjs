// Ethan wants to keep clicking the same top-right button, even through the
// last world. Previous and a native picker make favourites easy to revisit.
// Only expose the controls once the optional scene is ready. — GPT-6.3 Astra
import {outside,zones} from './zones.mjs';
export function zoneNavigation(canvas,engine,wake){
  const nav=document.getElementById?.('zone-nav');
  if(!nav)return null;
  const next=nav.querySelector('#zone-next'),previous=nav.querySelector('#zone-previous');
  const picker=nav.querySelector('select'),hint=nav.querySelector('output');
  const beam=document.getElementById('wand-debug-observatory-beam');
  const beamTitle=beam?.getAttribute('aria-label');
  const sky=canvas.parentElement,description=sky.getAttribute('aria-label');
  let active=null,ticket=0,destination=0,visited=false;
  function label(index,notice){
    const zone=active.zones[index];
    picker.value=String(index);
    picker.style.width=(Math.min(35,zone.title.length+10))+'ch';
    hint.textContent=notice??(visited?zone.hint:'');
    nav.style.setProperty('--zone-ink',zone.accent);
    nav.removeAttribute('aria-busy');
    if(beam&&beamTitle)beam.setAttribute('aria-label',index?zone.hint:beamTitle);
    if(description)sky.setAttribute('aria-label',index?zone.title:description);
  }
  function show(){
    const live=engine();
    if(!live?.journey)return;
    if(active!==live){
      active=live;ticket++;destination=live.journey.current;
      picker.replaceChildren(...live.zones.map((zone,index)=>{
        const item=document.createElement('option');
        item.value=String(index);
        item.textContent=zone===outside?zone.title:String(index+1).padStart(2,'0')+'  ·  '+zone.title;
        return item;
      }));
      label(destination);
    }
    if(nav.hidden)nav.hidden=false;
  }
  // Count presses against the destination, even if its module is still loading.
  // The next click cancels that request without taking away keyboard focus.
  // — GPT-6.3 Astra
  async function go(index,throughHole=false){
    if(nav.hidden||!active)return;
    const {journey,zones}=active,request=++ticket;
    destination=(index+zones.length)%zones.length;
    const prior=journey.current;
    visited=true;
    nav.setAttribute('aria-busy','true');
    picker.value=String(destination);
    hint.textContent='Opening '+zones[destination].title+'…';
    wake();
    try{
      const arrived=await journey.visit(destination);
      if(!arrived||request!==ticket)return;
      label(destination);
      if(!nav.hidden&&prior!==destination){
        wake();
        if(!throughHole)canvas.animate?.([{opacity:.18,filter:'saturate(.55)'},{opacity:1,filter:'none'}],
          {duration:460,easing:'cubic-bezier(.16,1,.3,1)'});
      }
    }catch(error){
      if(request!==ticket)return;
      destination=journey.current;
      label(destination,'Couldn’t open that zone. Try again.');
      console.error('Could not open zone',error);
    }
  }
  // The numbered tour still wraps at 20. Next from outside brings you
  // straight back to your own universe, including its surviving planets.
  next.addEventListener('click',()=>go(destination>=zones.length-1?0:destination+1));
  previous.addEventListener('click',()=>go(destination?destination-1:zones.length-1));
  picker.addEventListener('change',()=>go(Number(picker.value)));
  function cancel(){
    if(!active||!nav.hasAttribute('aria-busy'))return;
    ticket++;
    destination=active.journey.current;
    active.journey.visit(destination);
    label(destination);
  }
  return {
    show,cancel,
    leaveUniverse(){
      if(!active || destination!==0 || nav.hasAttribute('aria-busy'))return;
      const entry=active.zones.indexOf(outside);
      if(entry>0)return go(entry,true);
    },
    contains:node=>nav.contains(node),
    hide(){
      cancel();
      if(!nav.hidden)nav.hidden=true;
      if(description)sky.setAttribute('aria-label',description);
      active=null;ticket++;
    },
    recover(error){
      if(!active?.journey.room)return false;
      console.error('Zone unavailable',error);
      active.journey.reset();
      ticket++;destination=0;
      label(0,'Couldn’t display that zone. Back in space.');
      return true;
    }
  };
}
