import {SENSE_CONTROL_ROLES,KEY_LINKS} from './control-roles.mjs';

export function keyLayout(settings){
  const positions={...SENSE_CONTROL_ROLES.positions};
  if(settings?.swapBottomKeys)[positions.hud,positions.speech]=[positions.speech,positions.hud];
  // Only the two lower keys remain on the shelves. The screenshot and
  // current-app actions still work via their mouse-button shortcuts.
  const keys={
    hud:['Agentic Mouse HUD','Requires Agentic Mouse for the main menu of actions.', 'hud',['mouse']],
    speech:['Dictation','Requires Agent Flow to turn speech into text.', 'speech',['flow']]
  };
  return Object.entries(keys).map(([role,[title,description,link,icons]])=>({
    position:positions[role],title,description,href:KEY_LINKS[link],icons
  })).sort((a,b)=>a.position.localeCompare(b.position));
}

// A local icon can be absent on someone else's Mac. Keep a readable mark
// and the same dependency link in that case. — GPT-6.3 Astra
export function libraryKeys(nav,local){
  const letters={mouse:'M',flow:'F'};
  const anchors=new Map();
  let previous;
  function render(settings){
    if(!nav)return;
    const key=String(!!settings?.swapBottomKeys);
    if(previous===key)return;
    previous=key;
    for(const {position,title,description,href,icons} of keyLayout(settings)){
      let link=anchors.get(position);
      if(!link){
        link=document.createElement('a');anchors.set(position,link);
        link.dataset.place=position;link.target='_blank';link.rel='noopener noreferrer';
        nav.append(link);
      }
      const location=position.replace('-',' ');
      link.href=href;link.setAttribute('aria-label',location+' · '+title+'. '+description);
      const badge=document.createElement('span');
      badge.className='insignia';badge.setAttribute('aria-hidden','true');
      for(const name of icons){
        const mark=document.createElement('span');mark.textContent=letters[name];
        if(!local){badge.append(mark);continue;}
        const icon=document.createElement('img');icon.alt='';
        icon.addEventListener('error',()=>icon.replaceWith(mark),{once:true});
        icon.src='icons/'+name+'.png';badge.append(icon);
      }
      const text=document.createElement('span'),heading=document.createElement('strong');
      text.className='explain';heading.textContent=title;
      text.append(heading,location[0].toUpperCase()+location.slice(1)+' key. '+description);
      link.replaceChildren(badge,text);
    }
  }
  render();return render;
}
