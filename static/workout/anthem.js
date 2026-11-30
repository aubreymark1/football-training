(() => {
  'use strict';
  const get=id=>document.getElementById(id), root=get('anthem'), audio=get('song-audio');
  const source=get('song-source'), language=get('song-language'), speed=get('song-speed'), repeat=get('song-loop');
  const buttons=Array.from(root.querySelectorAll('.score-row'));
  const notes=Array.from(root.querySelectorAll('.score-note'));
  const pianoBeat=60/84;
  const windows={piano:[4,20,36,52,68].map(n=>n*pianoBeat),choir:[8.55,17.24,25.88,34.65,43.55]};
  let currentPhrase=0, loopPhrase=null, lastNote=null, animation=0, pending=null, generation=0;
  const times=()=>windows[source.value];
  function phraseAt(time){
    const t=times();let index=-1;
    for(let i=0;i<4;i++)if(time+.012>=t[i])index=i;
    return time<t[4]?index:-1;
  }
  function highlight(){
    const position=audio.currentTime, phrase=phraseAt(position);
    if(phrase>=0)currentPhrase=phrase;
    buttons.forEach((button,i)=>{
      if(i===currentPhrase)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
    });
    let note=null;
    if(phrase>=0){
      const t=times();
      const beat=phrase*16+16*(position-t[phrase])/(t[phrase+1]-t[phrase]);
      note=notes.find(n=>beat>=+n.dataset.beat && beat<+n.dataset.beat + +n.dataset.length);
    }
    if(note!==lastNote){lastNote?.classList.remove('sounding');note?.classList.add('sounding');lastNote=note;}
  }
  function goTo(time){try{audio.currentTime=time;}catch{}}
  function play(){
    const request=generation;
    audio.play().catch(error=>{
      if(request===generation && error.name!=='AbortError')get('song-error').textContent='请再点一次播放。';
    });
  }
  function usePosition(time,playing){
    pending={time,playing};
    if(audio.readyState>=1)applyPosition();
    else if(playing)play();
  }
  function applyPosition(){
    if(!pending)return;
    const request=pending;pending=null;
    goTo(request.time);
    if(request.playing)play();highlight();
  }
  function rehearse(i){
    currentPhrase=i; if(loopPhrase!==null)loopPhrase=i;
    get('song-error').textContent='';usePosition(times()[i],true);
  }
  function tick(){
    if(loopPhrase!==null && !audio.paused && !audio.seeking && !pending && audio.currentTime>=times()[loopPhrase+1]-.025)goTo(times()[loopPhrase]);
    highlight();
  }
  function frame(){tick();if(!audio.paused)animation=requestAnimationFrame(frame);}
  function selectTrack(next){
    const shouldPlay=!audio.paused, wasAtStart=audio.currentTime<.1 && !pending;
    const remembered=currentPhrase;
    generation++;audio.pause();pending=null;source.value=next;
    if(next==='choir'){language.value='cantonese';root.dataset.language='cantonese';}
    audio.preload='metadata';audio.src=root.dataset[next];
    audio.defaultPlaybackRate=audio.playbackRate=Number(speed.value);
    get('song-error').textContent='';
    if(!wasAtStart||shouldPlay||loopPhrase!==null)usePosition(times()[remembered],shouldPlay);
    highlight();
  }
  buttons.forEach((button,i)=>button.onclick=()=>rehearse(i));
  source.onchange=()=>selectTrack(source.value);
  language.onchange=()=>{
    if(language.value==='mandarin' && source.value==='choir')selectTrack('piano');
    root.dataset.language=language.value;
  };
  speed.onchange=()=>{audio.defaultPlaybackRate=audio.playbackRate=Number(speed.value);};
  repeat.onclick=()=>{
    loopPhrase=loopPhrase===null?currentPhrase:null;
    repeat.setAttribute('aria-pressed',String(loopPhrase!==null));
    if(loopPhrase!==null && phraseAt(audio.currentTime)!==loopPhrase)usePosition(times()[loopPhrase],!audio.paused);
  };
  for(const [id,mode] of [['show-staff','staff'],['show-degrees','numbered']]){
    get(id).onclick=()=>{
      root.dataset.notation=mode;
      get('show-staff').setAttribute('aria-pressed',String(mode==='staff'));
      get('show-degrees').setAttribute('aria-pressed',String(mode==='numbered'));
    };
  }
  audio.addEventListener('loadedmetadata',()=>{audio.playbackRate=Number(speed.value);applyPosition();});
  audio.addEventListener('play',()=>{cancelAnimationFrame(animation);frame();});
  audio.addEventListener('pause',()=>{cancelAnimationFrame(animation);highlight();});
  audio.addEventListener('timeupdate',tick);
  audio.addEventListener('seeking',()=>{
    const i=phraseAt(audio.currentTime);
    if(i>=0 && loopPhrase!==null)loopPhrase=i;
    highlight();
  });
  audio.addEventListener('ended',()=>{if(loopPhrase!==null)rehearse(loopPhrase);else highlight();});
  audio.addEventListener('error',()=>{get('song-error').textContent=source.value==='choir'?'学院音频暂时无法播放，可切换钢琴导唱。':'音频暂时无法播放。';});

  async function engraveLetters(){
    const boxes=JSON.parse(get('letter-boxes').textContent);
    const manifest={referenceWidth:1200,referenceHeight:1697,phrases:boxes.map((languages,i)=>({
      number:i+1, rows:Object.fromEntries(Object.entries(languages).map(([key,value])=>[key,value.map(([x,y,width,height],j)=>({x,y,width,height,syllable:j+1}))]))
    }))};
    const cacheKey='lingnan:score:20261119:1';
    let rows;
    try{rows=JSON.parse(localStorage.getItem(cacheKey));}catch{}
    if(!Array.isArray(rows) || rows.length!==buttons.length){
      const image=new Image();image.src=root.dataset.print;
      rows=await LingnanLettering.trace(image,manifest);
      try{localStorage.setItem(cacheKey,JSON.stringify(rows));}catch{}
    }
    buttons.forEach((button,i)=>{
      for(const slot of button.querySelectorAll('.lyric-letter')){
        const glyph=rows[i].rows[slot.dataset.lang][Number(slot.dataset.syllable)];
        slot.querySelector('path').setAttribute('d',glyph.d);
      }
    });
    root.dataset.lettering='ready';
  }
  engraveLetters().catch(()=>{
    root.dataset.lettering='unavailable';get('letter-status').textContent='学院原谱暂未加载。';
    const retry=document.createElement('button');retry.type='button';retry.className='text-action';retry.textContent='重试歌词';
    retry.onclick=()=>{retry.disabled=true;engraveLetters().then(()=>get('letter-status').replaceChildren()).catch(()=>{retry.disabled=false;});};
    get('letter-status').append(' ',retry);
  });
  highlight();
})();
