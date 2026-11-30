(() => {
  const get=id=>document.getElementById(id), track=get('practice-track'), video=get('college-video');
  const buttons=Array.from(document.querySelectorAll('[data-phrase]')), beatDots=Array.from(get('beat-lights').children);
  const beat=60/84, starts=[4,20,36,52].map(n=>n*beat), end=68*beat;
  const names=['第一句','第二句','第三句','第四句'];
  // Pixel positions in the college's 1200 × 1697 score. At phone widths the
  // second pair of bars starts on a new line, at the original barline.
  const scoreRows=[325,647,969,1291], barlines=[729,726,723,719];
  const score=get('phrase-score'), scoreImage=get('score-line').querySelector('img');
  let looping=-1, active=-2, frame=0, restarting=false;
  function at(time) { return starts.reduce((idx,n,i)=>time+0.02>=n?i:idx,-1); }
  function paint() {
    const time=track.currentTime, i=at(time);
    if(i!==active) {
      active=i; get('phrase-name').textContent=i<0?'四拍预备':names[i];
      const selected=Math.max(0,i);
      score.style.setProperty('--score-top',(-100*scoreRows[selected]/300)+'%');
      score.style.setProperty('--second-left',(-100*(barlines[selected]-3)/690)+'%');
      score.style.setProperty('--first-width',((barlines[selected]+4-42)/690*100)+'%');
      scoreImage.alt=names[selected]+'五线谱及粤语、普通话歌词';
      get('score-caption').textContent=names[selected]+' · 第 '+(selected*4+1)+'–'+(selected*4+4)+' 小节';
      get('next-phrase').textContent=selected===3?'回到第一句':'下一句 →';
      buttons.forEach((b,k)=>{if(k===selected)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});
    }
    beatDots.forEach((b,k)=>b.classList.toggle('on',!track.paused&&k===Math.floor((time+0.015)/beat)%4));
  }
  function seek(time) {
    try {track.currentTime=time;} catch {}
  }
  async function playFrom(i) {
    video.pause();
    if(get('phrase-loop').checked)looping=i;
    get('audio-status').textContent='';
    const position=starts[i];
    // Some mobile players ignore seeks before they have loaded the first metadata.
    const play=()=>{seek(position);paint();track.play().catch(()=>{get('audio-status').textContent='请点击音频播放键继续。';});};
    if(track.readyState<1) {
      track.addEventListener('loadedmetadata',play,{once:true});track.load();
    } else play();
  }
  function update() {
    if(looping>=0&&!track.paused&&!restarting) {
      const boundary=starts[looping+1]??end;
      if(track.currentTime>=boundary-0.035){restarting=true;seek(starts[looping]);restarting=false;}
    }
    paint();
  }
  function loopFrame() { update(); if(!track.paused) frame=requestAnimationFrame(loopFrame); }
  buttons.forEach((b,i)=>b.onclick=()=>playFrom(i));
  get('repeat-phrase').onclick=()=>playFrom(Math.max(0,active));
  get('next-phrase').onclick=()=>playFrom((Math.max(0,active)+1)%buttons.length);
  get('phrase-loop').onchange=e=>{
    looping=e.target.checked?Math.max(0,at(track.currentTime)):-1;
    if(looping>=0 && at(track.currentTime)!==looping)seek(starts[looping]);
  };
  get('practice-speed').onchange=e=>{track.defaultPlaybackRate=track.playbackRate=Number(e.target.value);};
  track.addEventListener('play',()=>{video.pause();cancelAnimationFrame(frame);loopFrame();});
  track.addEventListener('pause',()=>{cancelAnimationFrame(frame);paint();});
  track.addEventListener('timeupdate',update);
  track.addEventListener('seeking',()=>{if(looping>=0&&!restarting)looping=Math.max(0,at(track.currentTime));paint();});
  track.addEventListener('ended',()=>{if(looping>=0)playFrom(looping);else paint();});
  track.addEventListener('error',()=>{get('audio-status').textContent='练习轨加载失败，可先播放学院示范。';});
  video.addEventListener('play',()=>track.pause());
  function videoFailure(){get('video-status').textContent='学院视频暂时未能加载。可使用本页钢琴练习轨，或打开学院原页。';}
  video.addEventListener('error',videoFailure);
  video.querySelector('source').addEventListener('error',videoFailure);
  get('listen-demo').onclick=()=>{track.pause();video.play().catch(videoFailure);};
  const dialog=get('score-dialog');get('zoom-score').onclick=()=>dialog.showModal();get('close-score').onclick=()=>dialog.close();
  const checkImage=img=>{
    if(!img.naturalWidth || Math.abs(img.naturalWidth/img.naturalHeight-1200/1697)>0.025){
      score.hidden=true;
      get('score-help').hidden=false;
    }
  };
  if(scoreImage.complete)checkImage(scoreImage);else{scoreImage.onload=()=>checkImage(scoreImage);scoreImage.onerror=()=>checkImage(scoreImage);}
  paint();
})();
