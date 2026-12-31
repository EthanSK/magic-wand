// Ethan wants Try a trail in the app and in a browser. The app owns freehand
// drawing. The browser plays the same renderer's samples locally, without
// sending pointer positions or changing live or session settings. — GPT-6.3 Astra
export function installTrailPreview({page,localMode,native,controlHint,setBlocked}){
  const host=page.defaultView, get=id=>page.getElementById(id);
  const button=get('try-trail'),note=get('trail-location'),panel=get('trail-lab');
  const choice=get('trail-choice'),random=get('trail-random'),done=get('trail-done');
  const canvas=get('trail-pad'),position=get('trail-position'),play=get('trail-play');
  const reduced=host.matchMedia('(prefers-reduced-motion: reduce)');
  let blocked='',opening=false,request,album,sheet,animation,observer;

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
  controlHint(random,'Try a different trail at random.');
  controlHint(done,'Close the preview. Your live trail stays the same.');
  controlHint(play,()=>play.textContent==='Pause'?'Pause this sample.':'Play this sample.');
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
    choice.disabled=random.disabled=true;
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
      random.disabled=album.choices.length<2;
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
      status('');
      draw(0);
      start();
    }catch{
      if(task!==request)return;
      clear();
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

function validAlbum(data){
  if(!data)return false;
  const {choices,width,height,frames,columns,fps}=data;
  return Array.isArray(choices)&&choices.length>0&&choices.length<=32&&
    choices.every(item=>typeof item?.id==='string'&&/^[a-z][a-z0-9-]{0,31}$/.test(item.id)&&
      typeof item.name==='string'&&item.name.trim())&&new Set(choices.map(item=>item.id)).size===choices.length&&
    [width,height,frames,columns,fps].every(n=>Number.isInteger(n)&&n>0)&&
    fps<=60&&columns<=frames&&width*columns*height*Math.ceil(frames/columns)<=8*1024*1024;
}
