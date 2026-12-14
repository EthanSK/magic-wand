import {SENSE_CONTROL_ROLES,KEY_LINKS} from './control-roles.mjs';

export function keyLayout(settings){
  const positions={...SENSE_CONTROL_ROLES.positions};
  if(settings?.swapBottomKeys)[positions.hud,positions.speech]=[positions.speech,positions.hud];
  const shot=settings?.circleScreenshot===false?'Draw to screenshot is off. ':'';
  const keys={
    circleScreenshot:['Draw to screenshot',shot+'Wand Receiver needs screen recording permission. Open the Mac setup guide.', 'screen',['screenshot']],
    appHUD:['Current app HUD','Requires Agentic Mouse. Opens actions for the front app, such as Codex or Chrome.', 'hud',['codex','chrome']],
    hud:['Agentic Mouse HUD','Requires Agentic Mouse for the main menu of actions.', 'hud',['mouse']],
    speech:['Dictation','Requires Agent Flow to turn speech into text.', 'speech',['flow']]
  };
  return Object.entries(keys).map(([role,[title,description,link,icons]])=>({
    position:positions[role],title,description,href:KEY_LINKS[link],icons
  })).sort((a,b)=>['top-left','top-right','bottom-left','bottom-right'].indexOf(a.position)-
    ['top-left','top-right','bottom-left','bottom-right'].indexOf(b.position));
}

// A local icon can be absent on someone else's Mac. Keep a readable mark
// and the same dependency link in that case. — GPT-6.3 Astra
export function libraryKeys(nav,local){
  const letters={mouse:'M',flow:'F',screenshot:'⌗',codex:'C',chrome:'◎'};
  const anchors=new Map();
  let previous;
  function render(settings){
    if(!nav)return;
    const key=String(!!settings?.swapBottomKeys)+String(settings?.circleScreenshot===false);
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
      badge.className=icons.length===2?'insignia pair':'insignia';badge.setAttribute('aria-hidden','true');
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
