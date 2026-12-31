// Ethan wants Try a trail in the app and in a browser. The app owns freehand
// drawing. The browser plays the same renderer's samples locally, without
// sending pointer positions. Only Set, Save and Restore can change a
// mode. Browsing, playing and closing leave every choice alone. — GPT-6.3 Astra
export function installTrailPreview({page,localMode,native,controlHint,setBlocked,readSettings,applyLook}){
  const host=page.defaultView, get=id=>page.getElementById(id);
  const button=get('try-trail'),note=get('trail-location'),panel=get('trail-lab');
  const choice=get('trail-choice'),random=get('trail-random'),done=get('trail-done');
  const previous=get('trail-previous'),next=get('trail-next');
  const assignment=get('trail-assignment'),target=get('trail-target'),current=get('trail-current');
  const set=get('trail-set'),save=get('trail-save'),restore=get('trail-restore'),receipt=get('trail-receipt');
  const useDefault=get('trail-default');
  const canvas=get('trail-pad'),position=get('trail-position'),play=get('trail-play');
  const reduced=host.matchMedia('(prefers-reduced-motion: reduce)');
  let blocked='',opening=false,request,album,sheet,animation,observer,pending=false;

  if(native){
    button.removeAttribute('aria-expanded');
    button.removeAttribute('aria-controls');
  }
  controlHint(button,()=>blocked||(native
    ?'Move the pointer to try a trail or pick one at random. Your live trail stays the same.'
    :'Play a sample or pick a trail at random. Your live trail stays the same.'));
  button.addEventListener('click',()=>{
    if(blocked||opening||page.hidden)return;
    if(native)openNative();
    else if(panel.hidden)openSamples();
    else close();
  });
  controlHint(choice,'Preview a trail without setting it.');
  controlHint(previous,'Preview the previous trail.');
  controlHint(next,'Preview the next trail.');
  controlHint(random,'Try a different trail at random.');
  controlHint(done,'Close the preview. Any trail you set stays in place.');
  controlHint(play,()=>play.textContent==='Pause'?'Pause this sample.':'Play this sample.');
  controlHint(position,'Move through the sample at your own pace.');
  controlHint(target,'Choose which mode to change. This won’t switch modes or start a recording.');
  controlHint(set,'Use this look until Wand Receiver restarts, or choose Restore saved to end this trial.');
  controlHint(save,'Keep this look for the selected mode after Wand Receiver restarts.');
  controlHint(restore,'End the trial for this mode only. Keep the other modes and session choices.');
  controlHint(useDefault,'Replace the saved look with this mode’s original trail. Leave the other modes alone.');
  previous.addEventListener('click',()=>step(-1));
  next.addEventListener('click',()=>step(1));
  target.addEventListener('change',()=>{receipt.hidden=true;showAssignment();});
  set.addEventListener('click',()=>assign('session'));
  save.addEventListener('click',()=>assign('saved'));
  restore.addEventListener('click',()=>assign('restore'));
  useDefault.addEventListener('click',()=>assign('saved',true));
  done.addEventListener('click',()=>close(true));
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!event.defaultPrevented)close(true);
  });
  choice.addEventListener('change',load);
  random.addEventListener('click',()=>{
    if(!album||panel.hidden)return;
    const others=album.choices.filter(item=>item.id!==choice.value);
    if(!others.length)return;
    choice.value=others[Math.floor(Math.random()*others.length)].id;
    load();
  });
  position.addEventListener('input',()=>{pause();draw(Number(position.value));});
  play.addEventListener('click',()=>animation==null?start():pause());
  reduced.addEventListener('change',()=>{
    pause();
    play.hidden=reduced.matches;
  });
  page.addEventListener('visibilitychange',()=>{if(page.hidden)close();});
  host.addEventListener('pagehide',()=>close());
  update();
  return update;

  // A fresh Receiver setting gates previews even with a sleeping Wand. A
  // deliberately hidden live trail can still be sampled. — GPT-6.3 Astra
  function update(view){
    const power=view?.available?view.flags.find(item=>item.setting==='wandAnimations')?.selected:undefined;
    const reason=!localMode||power===true?'':power===false?'Turn on Power Mode to try a trail.':'Waiting for Wand Receiver to confirm Power Mode.';
    if(blocked!==reason){
      blocked=reason;
      if(blocked)close();
      status(blocked);
    }
    setBlocked(button,!!blocked||opening);
    if(!panel.hidden)showAssignment();
  }
  function step(direction){
    if(!album||panel.hidden)return;
    const list=album.choices,index=list.findIndex(entry=>entry.id===choice.value);
    choice.value=list[(index+list.length+direction)%list.length].id;
    load();
  }
  function showAssignment(){
    assignment.hidden=!localMode||!readSettings||!applyLook;
    if(assignment.hidden||panel.hidden||!album)return;
    const {settings,busy,problem}=readSettings();
    const state=trailAssignment(settings,album.choices,target.value,choice.value);
    const wait=pending||busy||!!problem||!!blocked;
    target.disabled=pending;
    set.disabled=wait||!sheet||!state.canSet;
    save.disabled=wait||!sheet||!state.canSave;
    restore.disabled=wait||!state.canRestore;
    useDefault.hidden=!state.custom;
    useDefault.disabled=wait||!state.canDefault;
    const text=problem||state.message;
    if(current.textContent!==text)current.textContent=text;
    return state;
  }
  async function assign(scope,reset=false){
    const button=reset?useDefault:scope==='session'?set:scope==='saved'?save:restore;
    const state=showAssignment();
    if(!state||button.disabled||page.hidden)return;
    const setting=target.value,trail=choice.value;
    const request={setting,scope};
    if(scope!=='restore')request.value=reset?0:state.value;
    const confirmation=reset?'Saved the default trail for '+state.mode+'.':
      scope==='restore'?'Restored the saved trail for '+state.mode+'.':
      state.name+(scope==='session'?' set for this session in ':' saved for ')+state.mode+'.';
    pending=true;
    receipt.hidden=true;
    showAssignment();
    try{
      const result=await applyLook(request,state.mode+' trail',confirmation);
      if(panel.hidden||target.value!==setting||choice.value!==trail)return;
      receipt.textContent=result?.message||'Check the current trail before trying again.';
      receipt.toggleAttribute('data-problem',!result||result.problem);
      receipt.hidden=false;
    }finally{
      pending=false;
      showAssignment();
    }
  }
  function status(message){
    note.textContent=message;
    note.hidden=!message;
  }
  async function openNative(){
    opening=true;
    setBlocked(button,true);
    status('');
    let timer;
    const retry='Wand Receiver didn’t confirm the preview. Try again.';
    try{
      const result=await Promise.race([native.postMessage('open'),new Promise(resolve=>{
        timer=host.setTimeout(()=>resolve(null),3000);
      })]);
      if(result!=='opened'&&!blocked)status(typeof result==='string'&&result||retry);
    }catch(error){
      if(!blocked)status(error?.message||retry);
    }finally{
      host.clearTimeout(timer);
      opening=false;
      setBlocked(button,!!blocked);
    }
  }
  async function openSamples(){
    const task=request=new AbortController();
    panel.hidden=false;
    button.setAttribute('aria-expanded','true');
    choice.disabled=random.disabled=previous.disabled=next.disabled=true;
    position.disabled=play.disabled=true;
    assignment.hidden=receipt.hidden=true;
    const active=readSettings?.().settings?.trailTarget;
    target.value=Object.hasOwn(modes,active)?active:'mouseTrailLook';
    canvas.hidden=true;
    play.hidden=reduced.matches;
    status('Loading the trail samples…');
    try{
      if(!album){
        const response=await sample('manifest.json',task);
        const data=await response.json();
        if(task!==request)return;
        if(!validAlbum(data))throw new Error('Invalid trail catalogue');
        choice.replaceChildren(...data.choices.map(({id,name})=>{
          const option=page.createElement('option');
          option.value=id;
          option.textContent=name;
          return option;
        }));
        album=data;
        canvas.width=album.width;
        canvas.height=album.height;
        position.max=String(album.frames-1);
      }
      choice.disabled=false;
      previous.disabled=next.disabled=random.disabled=album.choices.length<2;
      if(host.IntersectionObserver){
        observer=new host.IntersectionObserver(entries=>{
          if(!entries.at(-1).isIntersecting)pause();
        });
        observer.observe(panel);
      }
      load();
    }catch{
      if(task!==request)return;
      close();
      status('Trail samples are unavailable. Reload Debug View and try again.');
    }
  }
  async function load(){
    if(!album||panel.hidden||blocked)return;
    const item=album.choices.find(entry=>entry.id===choice.value);
    if(!item)return;
    clear();
    receipt.hidden=true;
    showAssignment();
    const task=request=new AbortController();
    canvas.hidden=false;
    canvas.setAttribute('aria-label',item.name+' sample');
    status('Loading '+item.name+'…');
    try{
      const response=await sample(item.id+'.jpg',task);
      const blob=await response.blob();
      if(task!==request)return;
      const image=await host.createImageBitmap(blob);
      if(task!==request){image.close();return;}
      sheet=image;
      if(sheet.width!==album.width*album.columns||sheet.height!==album.height*Math.ceil(album.frames/album.columns))
        throw new Error('Incorrect trail sample size');
      position.disabled=play.disabled=false;
      showAssignment();
      status('');
      draw(0);
      start();
    }catch{
      if(task!==request)return;
      clear();
      showAssignment();
      canvas.hidden=true;
      status('Couldn’t load '+item.name+'. Choose another trail or try again.');
    }
  }
  async function sample(file,task){
    const response=await host.fetch('./trail-samples.noindex/'+file,{signal:task.signal,mode:'same-origin'});
    if(!response.ok)throw new Error('Missing sample');
    return response;
  }
  function draw(frame){
    if(!sheet)return;
    const {width,height,columns,frames}=album;
    const x=(frame%columns)*width,y=Math.floor(frame/columns)*height;
    canvas.getContext('2d').drawImage(sheet,x,y,width,height,0,0,width,height);
    position.value=String(frame);
    if(animation==null)play.textContent=frame===frames-1?'Replay':'Play';
  }
  function start(){
    if(!sheet||reduced.matches||panel.hidden||page.hidden||blocked)return;
    if(Number(position.value)===album.frames-1)draw(0);
    const startFrame=Number(position.value);
    let began;
    play.textContent='Pause';
    const tick=now=>{
      began??=now;
      const frame=Math.min(album.frames-1,startFrame+Math.floor((now-began)*album.fps/1000));
      if(frame!==Number(position.value))draw(frame);
      if(frame===album.frames-1)pause();
      else animation=host.requestAnimationFrame(tick);
    };
    animation=host.requestAnimationFrame(tick);
  }
  function pause(){
    if(animation!=null)host.cancelAnimationFrame(animation);
    animation=null;
    play.textContent=Number(position.value)===album?.frames-1?'Replay':'Play';
  }
  function clear(){
    request?.abort();
    request=null;
    pause();
    sheet?.close();
    sheet=null;
    canvas.width=canvas.width;
    position.value='0';
    position.disabled=play.disabled=true;
    play.textContent='Play';
  }
  function close(restore=false){
    if(panel.hidden)return;
    observer?.disconnect();
    observer=null;
    clear();
    panel.hidden=true;
    button.setAttribute('aria-expanded','false');
    status('');
    if(restore)button.focus({preventScroll:true});
  }
}

const modes={mouseTrailLook:'Mouse',recordingTrailLook:'Recording',hudTrailLook:'HUD'};

// Pin the selected target while the preview is open. Entering or leaving
// the HUD mid-preview must never redirect a save to another mode. — GPT-6.3 Astra
export function trailAssignment(settings,choices,setting,id){
  const looks=settings?.trailLooks,mode=modes[setting],value=choices.findIndex(row=>row.id===id)+1;
  const selected=settings?.values?.[setting],trial=settings?.sessionOnly?.includes(setting);
  const saved=trial?settings?.resetValues?.[setting]:selected;
  const valid=n=>Number.isInteger(n)&&n>=0&&n<=choices.length;
  const name=n=>n===0?'Mode default':choices[n-1].name;
  if(!mode||!value||!Array.isArray(looks)||looks.length!==choices.length||
     looks.some((item,i)=>item?.id!==choices[i].id||item.name!==choices[i].name)||
     !valid(selected)||!valid(saved))
    return {message:'Waiting for Wand Receiver to confirm the available trails.'};
  const reason=!settings.sessionSelectable?.includes(setting)
    ?settings.unavailable?.[setting]||'This mode can’t change trails right now.':'';
  const active=modes[settings.trailTarget];
  const notice=settings.values.wandAnimations===false?'Power Mode is off.':
    settings.values.pointerTrail===false?'Magic Trail is off. Choose Show trail to see it.':
    active?'Current mode · '+active+'.':'';
  const text=mode+' · '+name(selected)+(trial?' for this session. Saved · '+name(saved)+'.':' saved.');
  return {mode,name:name(value),value,canSet:!reason&&selected!==value,
    canSave:!reason&&(trial||selected!==value),canRestore:trial,custom:saved!==0,canDefault:!reason&&saved!==0,
    message:[text,reason||notice].filter(Boolean).join(' ')};
}

function validAlbum(data){
  if(!data)return false;
  const {choices,width,height,frames,columns,fps}=data;
  return Array.isArray(choices)&&choices.length>0&&choices.length<=32&&
    choices.every(item=>typeof item?.id==='string'&&/^[a-z][a-z0-9-]{0,31}$/.test(item.id)&&
      typeof item.name==='string'&&item.name.trim())&&new Set(choices.map(item=>item.id)).size===choices.length&&
    [width,height,frames,columns,fps].every(n=>Number.isInteger(n)&&n>0)&&
    fps<=60&&columns<=frames&&width*columns*height*Math.ceil(frames/columns)<=8*1024*1024;
}
