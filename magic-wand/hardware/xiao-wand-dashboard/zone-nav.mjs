// Ethan wants to keep clicking the same top-right button, even through the
// last world. Previous and a native picker make favourites easy to revisit.
// Only expose the controls once the optional scene is ready. — GPT-6.3 Astra
import {outside,zones} from './zones.mjs';

// These are stops within one world. Keep names, preview order and time
// between them together, without adding destinations to the numbered tour.
export const outerStops=[
  {...outside,key:'white',hint:'Drag a drop to stretch it. Hold still to split the light.'},
  {key:'rainbow',title:'Rainbow',accent:'#ff99c2',seconds:6,
    hint:'Drag to bend the colours. Hold still to see where they meet.'},
  ...Array.from({length:8},(_,i)=>({key:(4+i)+'d',title:(4+i)+'D',seconds:i?2:8,
    accent:'#75eaf6',hint:i<7?'Drag to rotate. Hold still to add a dimension.':
      'Hold still to see who’s on the other side.'})),
  {key:'entities',title:'Luminous beings',accent:'#ffbc78',seconds:8,
    hint:'Drag to throw a spark. Choose Next to head home.'}
];

export function zoneNavigation(canvas,engine,wake){
  const nav=document.getElementById?.('zone-nav');
  if(!nav)return null;
  const next=nav.querySelector('#zone-next'),previous=nav.querySelector('#zone-previous');
  const picker=nav.querySelector('select'),hint=nav.querySelector('output');
  const beam=document.getElementById('wand-debug-observatory-beam');
  const beamTitle=beam?.getAttribute('aria-label');
  const sky=canvas.parentElement,description=sky.getAttribute('aria-label');
  let active=null,ticket=0,destination=0,visited=false,extended=false,shown=null;
  const key=(index,stage)=>stage&&stage!=='white'?stage:String(index);
  const entry=(index,stage)=>extended&&stage?outerStops.find(stop=>stop.key===stage):active.zones[index];
  function label(index,notice){
    shown=active.journey.stage;
    const zone=entry(index,shown);
    picker.value=key(index,shown);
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
    // Let the current request settle before rebuilding the picker. Changing
    // the flag during compilation must not strand a stale destination.
    const busy=nav.hasAttribute('aria-busy');
    if(active!==live||(!busy&&extended!==!!live.journey.outerLevels)){
      active=live;ticket++;destination=live.journey.current;
      extended=!!live.journey.outerLevels;
      const choices=extended?[...live.zones,...outerStops.slice(1)]:live.zones;
      picker.replaceChildren(...choices.map((zone,index)=>{
        const item=document.createElement('option');
        item.value=key(index,zone.key);
        item.textContent=zone===outside||zone.key?zone.title:String(index+1).padStart(2,'0')+'  ·  '+zone.title;
        return item;
      }));
      label(destination);
    }else if(shown!==live.journey.stage&&!busy)label(live.journey.current);
    if(nav.hidden)nav.hidden=false;
  }
  // Count presses against the destination, even if its module is still loading.
  // The next click cancels that request without taking away keyboard focus.
  // — GPT-6.3 Astra
  async function go(index,throughHole=false,stage=null){
    if(nav.hidden||!active)return;
    const {journey,zones}=active,request=++ticket;
    destination=(index+zones.length)%zones.length;
    const prior=journey.current;
    visited=true;
    nav.setAttribute('aria-busy','true');
    picker.value=key(destination,stage);
    hint.textContent='Opening '+entry(destination,stage).title+'…';
    wake(throughHole);
    try{
      const arrived=await (stage?journey.preview(stage):journey.visit(destination));
      if(request!==ticket)return;
      if(!arrived){destination=journey.current;label(destination);return;}
      label(destination);
      if(!nav.hidden&&prior!==destination){
        wake(throughHole);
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
  picker.addEventListener('change',()=>{
    const entry=active.zones.indexOf(outside);
    const stage=outerStops.find(stop=>key(entry,stop.key)===picker.value);
    if(stage&&extended)return go(entry,false,stage.key);
    return go(Number(picker.value));
  });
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
