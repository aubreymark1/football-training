(() => {
  'use strict';
  const root=document.getElementById('anthem'), audio=document.getElementById('song-audio');
  const playButton=document.getElementById('song-play'), notice=document.getElementById('song-error');
  const view=document.getElementById('song-view'), kind=document.getElementById('score-kind');
  const phrases=Array.from(root.querySelectorAll('.score-row')), notes=Array.from(root.querySelectorAll('.score-note'));
  const boundaries=[8.55,17.24,25.88,34.65,43.55];
  let pending=null, lastPhrase=-1, sounding=null, animation=0, notation='staff', scrubbing=false;
  function sync(){
    const time=audio.currentTime;
    const phrase=boundaries.findIndex((start,i)=>i<4 && time>=start && time<boundaries[i+1]);
    if(lastPhrase!==phrase){
      phrases[lastPhrase]?.removeAttribute('aria-current');phrases[phrase]?.setAttribute('aria-current','true');lastPhrase=phrase;
    }
    let active;
    if(phrase>=0 && !audio.paused){
      const beat=phrase*16+16*(time-boundaries[phrase])/(boundaries[phrase+1]-boundaries[phrase]);
      active=notes.find(n=>beat>=+n.dataset.beat && beat<+n.dataset.beat + +n.dataset.length);
    }
    if(active!==sounding){sounding?.classList.remove('sounding');active?.classList.add('sounding');sounding=active;}
  }
  function paint(){
    const playing=!audio.paused && !audio.ended;
    playButton.dataset.playing=String(playing);
    const label=playing?'暂停队歌':'播放队歌';
    playButton.setAttribute('aria-label',label);playButton.title=label;
  }
  function seekWhenReady(){
    if(pending===null || audio.readyState<1)return;
    try{audio.currentTime=pending;pending=null;}catch{}
  }
  function playAt(time){
    notice.textContent='';
    if(audio.error)audio.load();
    if(time!==null)pending=time;
    seekWhenReady();
    audio.play().catch(error=>{if(error.name!=='AbortError'){playButton.removeAttribute('aria-busy');notice.textContent='音频未能播放，请再点播放键。';}});
  }
  function frame(){sync();if(!audio.paused)animation=requestAnimationFrame(frame);}
  playButton.onclick=()=>{
    if(!audio.paused && !audio.ended){pending=null;audio.pause();return;}
    playAt(audio.ended?0:null);
  };
  for(const [i,line] of phrases.entries()){
    line.onpointerdown=()=>{scrubbing=false;};
    line.onpointermove=e=>{if(e.buttons && window.getSelection()?.toString())scrubbing=true;};
    line.onclick=()=>{if(!scrubbing)playAt(boundaries[i]);};
  }
  function setView(mode){
    root.dataset.notation=mode;
    const score=mode!=='lyrics';
    view.textContent=score?'看歌词':'看乐谱';view.setAttribute('aria-pressed',String(score));
    kind.hidden=!score;kind.textContent=mode==='numbered'?'切到五线谱':'切到简谱';
    sync();
  }
  view.onclick=()=>setView(root.dataset.notation==='lyrics'?notation:'lyrics');
  kind.onclick=()=>{notation=notation==='staff'?'numbered':'staff';setView(notation);};
  audio.addEventListener('loadedmetadata',seekWhenReady);
  audio.addEventListener('timeupdate',sync);
  audio.addEventListener('play',()=>{paint();cancelAnimationFrame(animation);frame();});
  audio.addEventListener('pause',()=>{cancelAnimationFrame(animation);playButton.removeAttribute('aria-busy');paint();sync();});
  audio.addEventListener('waiting',()=>{if(!audio.paused)playButton.setAttribute('aria-busy','true');});
  audio.addEventListener('playing',()=>playButton.removeAttribute('aria-busy'));
  audio.addEventListener('ended',()=>{paint();sync();});
  audio.addEventListener('error',()=>{playButton.removeAttribute('aria-busy');notice.textContent='音频未能播放，请再点播放键。';});
  playButton.hidden=view.hidden=false;setView('lyrics');paint();
})();
