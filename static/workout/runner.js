import {root, $, spec, units, artwork, setDose, configureTarget, localRead, localWrite, postData} from './moves.js';
import {clearMedia, showMedia} from './move-media.js';

const clock = seconds => String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
const isTimed = unit => unit === 'sec' || unit === 'min';
export function setupRunner() {
  const key = 'lu:workout:run:' + root.dataset.user;
  const dialog = $('runner'), dial=dialog.querySelector('.run-dial');
  function readRun() {
    const saved=localRead(key);
    if(saved && !saved.manualTime){
      const current=saved.items[saved.index];
      if(saved.phase==='work' && current && isTimed(spec(current).unit))saved.actualTarget='';
      saved.manualTime=true;
    }
    return saved;
  }
  let run = readRun(), busy = false, sound, tickId, wakeLock;
  const row = () => run.items[run.index];
  function persist() {
    if (!localWrite(key,run)) $('run-message').textContent='此浏览器无法保留进度，请在本页完成训练。';
  }
  function phaseMs() {
    const delta = run.since === null ? 0 : Math.max(0, Date.now()-run.since);
    const ms=run.heldMs+delta;
    return run.phase==='rest' ? Math.min(run.rest*1000,ms) : ms;
  }
  function phase(name) {
    run.bankedMs += phaseMs();
    run.phase=name; run.heldMs=0; run.since=['work','rest'].includes(name)?Date.now():null;
    run.bell=false;
    $('run-message').textContent='';
  }
  function phasesDone() {return run.items.reduce((n,r)=>n+r.done.length,0);}
  function refresh() {
    $('resume-box').hidden=!run;
    $('start').hidden=!!run || $('plan-filled').hidden;
    if(run)$('resume-title').textContent=run.title+(run.phase==='end'?' · 待保存':' · 进行中');
  }
  async function wake() {
    if (!navigator.wakeLock || !dialog.open || !run || run.since === null || document.hidden || wakeLock) return;
    try {
      wakeLock=await navigator.wakeLock.request('screen');
      const lock=wakeLock;
      lock.addEventListener('release',()=>{if(wakeLock===lock)wakeLock=null;});
      if (!dialog.open || !run || run.since===null) lock.release().catch(()=>{});
    } catch {}
  }
  async function enableAudio() {
    try {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(Audio){sound ||= new Audio(); if(sound.state==='suspended') await sound.resume();}
    } catch {}
  }
  function bell() {
    try {
      if(sound?.state==='running'){
        const tone=sound.createOscillator(), gain=sound.createGain();
        tone.frequency.value=760; gain.gain.setValueAtTime(0.075,sound.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001,sound.currentTime+0.18);
        tone.connect(gain); gain.connect(sound.destination); tone.start(); tone.stop(sound.currentTime+0.19);
      }
    } catch {}
  }
  function tick() {
    if(!run) return;
    if(run.phase==='rest' && phaseMs()>=run.rest*1000){
      phase('ready');persist();bell();render();return;
    }
    const current=row(), unit=current && spec(current).unit;
    const elapsed=phaseMs()/1000;
    let seconds=Math.floor(elapsed), fraction;
    if(run.phase==='rest') {
      seconds=Math.max(0,run.rest-seconds);
      fraction=1-elapsed/run.rest;
    }
    else if(run.phase==='work'&&isTimed(unit)){
      const target=setDose(current,current.done.length).target*(unit==='min'?60:1);
      if(seconds>=target&&!run.bell){run.bell=true;persist();bell();}
      seconds=Math.max(0,target-seconds);
      fraction=1-elapsed/target;
      if(run.bell&&run.since!==null)$('run-phase').textContent='目标时间已到';
    } else if(run.phase==='end')seconds=Math.floor(run.bankedMs/1000);
    $('run-clock').textContent=clock(seconds);
    if(fraction!==undefined)dial.style.setProperty('--filled',Math.max(0,fraction)*100+'%');
  }
  function resetActual() {
    const r=row();
    if(!r) return;
    const dose=setDose(r,r.done.length);
    run.actualTarget=isTimed(spec(r).unit)?'':dose.target; run.actualKg=dose.kg;
  }
  function render() {
    if(!run)return;
    const current=row(), entry=current && spec(current), work=run.phase==='work', rest=run.phase==='rest';
    const ready=run.phase==='ready', end=run.phase==='end', paused=(work||rest)&&run.since===null;
    const dose=current && setDose(current,current.done.length);
    $('run-kicker').textContent=entry?.name===run.title?'':run.title;
    $('run-title').textContent=end?'训练完成':rest?'组间休息':ready?'准备下一组':entry.name;
    $('run-set').textContent=end?'已记录 '+phasesDone()+' 组':
      (work?'':'下一项 · '+entry.name+' · ')+'第 '+(current.done.length+1)+' / '+current.sets+' 组';
    const showDose=ready || (work&&!isTimed(entry.unit));
    dial.classList.toggle('has-dose',showDose);
    $('run-clock').hidden=ready;
    $('run-dose').hidden=!showDose;
    if(showDose)$('run-dose').textContent=dose.target+' '+units[entry.unit];
    $('run-phase').textContent=paused?'已暂停':end?'本次训练用时':rest?'休息倒计时':ready?'下一组目标':isTimed(entry.unit)?'本组倒计时':'本组用时';
    $('run-cue').textContent=entry?.cue || '';
    const upNext=work && (current.done.length+1<current.sets ? current : run.items[run.index+1]);
    const next=$('run-next');
    if (work) {
      const weight=dose.kg?dose.kg+' kg · ':'';
      const restAfter=dose.rest?'休 '+dose.rest+' 秒 · ':'';
      next.textContent=weight+(upNext?restAfter+'下一组 '+spec(upNext).name:'最后一组');
    } else {
      next.textContent=end?'':ready?(dose.kg?dose.kg+' kg':''):dose.target+' '+units[entry.unit]+(dose.kg?' · '+dose.kg+' kg':'');
    }
    const demo=$('run-demo'), moveId=work?current.id:'';
    demo.hidden=!work || !entry?.cue;
    if(demo.dataset.move!==moveId){
      demo.open=false;demo.dataset.move=moveId;clearMedia($('run-demo-image'));
    }
    $('run-demo-image').hidden=!artwork[moveId];
    const total=run.items.reduce((n,x)=>n+x.sets,0);
    $('run-progress-bar').style.width=(end?100:100*phasesDone()/total)+'%';
    dial.style.setProperty('--filled','100%');
    $('run-actual').hidden=!work;
    if(work){
      const input=$('actual-target'), timed=isTimed(entry.unit);
      configureTarget(input,entry.unit); input.required=!timed;
      if(entry.unit==='min'){input.step=input.min='0.001';input.inputMode='decimal';}
      input.placeholder=timed?'按计时':'';
      $('actual-label').textContent='实做（'+units[entry.unit]+'）';
      input.value=run.actualTarget??(timed?'':dose.target);
      $('actual-weight').value=run.actualKg??dose.kg;
    }
    $('run-main').textContent=busy?'保存中…':end?'保存训练手记':paused?'继续计时':rest?'提前开始下一组':ready?'开始下一组':'完成本组';
    $('run-main').disabled=busy;
    $('run-pause').hidden=end||ready||paused;
    $('extend-rest').hidden=!rest;
    $('extend-rest').disabled=rest&&run.rest>=900;
    $('run-more').hidden=end;$('skip-ex').hidden=!work;
    dialog.dataset.phase=run.phase;
    tick(); refresh();
  }
  function open() {
    if(!run)return;
    enableAudio();
    if(!dialog.open)dialog.showModal();
    $('run-message').textContent=''; render();wake();
    clearInterval(tickId);tickId=setInterval(tick,250);
  }
  function start(plan) {
    run=readRun()||run;
    if(run){open();return;}
    if(!plan.items.length)return;
    run={token:crypto.randomUUID(),title:plan.title,items:JSON.parse(JSON.stringify(plan.items)).map(r=>({...r,done:[]})),
      index:0, phase:'work',rest:0, bankedMs:0, heldMs:0,since:Date.now(),bell:false,manualTime:true};
    resetActual();persist();open();
  }
  function end() {
    phase('end');persist();render();
  }
  async function saveLog() {
    if(busy || !run)return;
    busy=true;render();
    try {
      const seconds=Math.min(86400,Math.max(1,Math.round(run.bankedMs/1000)));
      const data=await postData(root.dataset.finish,{payload:JSON.stringify({token:run.token,title:run.title,items:run.items,seconds})});
      run=null;persist();location.assign(data.url);
    } catch(err){$('run-message').textContent=err.message;}
    finally{busy=false;if(run)render();}
  }
  function completeSet() {
    const r=row(), entry=spec(r), unit=entry.unit;
    if(!$('actual-weight').reportValidity() || !$('actual-target').reportValidity())return;
    const kg=Number($('actual-weight').value)||0;
    const restAfter=setDose(r,r.done.length).rest;
    let target=Number($('actual-target').value);
    if(isTimed(unit) && !$('actual-target').value){
      const seconds=Math.min(86400,Math.max(1,Math.round(phaseMs()/1000)));
      target=unit==='min'?Number((seconds/60).toFixed(3)):seconds;
    }
    r.done.push({target,kg});
    if(r.done.length>=r.sets)run.index+=1;
    if(run.index>=run.items.length){end();saveLog();return;}
    run.rest=restAfter; phase(run.rest?'rest':'ready');resetActual();persist();render();
  }
  $('run-main').onclick=()=>{
    if(!run)return;
    enableAudio();
    if(run.phase==='end'){saveLog();return;}
    if(['rest','work'].includes(run.phase)&&run.since===null){
      run.since=Date.now();persist();render();wake();return;
    }
    if(run.phase==='rest'||run.phase==='ready'){phase('work');resetActual();persist();render();wake();return;}
    completeSet();
  };
  $('run-pause').onclick=()=>{run.heldMs=phaseMs();run.since=null;persist();render();wakeLock?.release().catch(()=>{});};
  $('extend-rest').onclick=()=>{
    if(!run||run.phase!=='rest')return;
    run.rest=Math.min(900,run.rest+15);
    render();persist();
    $('run-message').textContent='本次组间休息已调至 '+run.rest+' 秒';
  };
  for(const [id,prop] of [['actual-target','actualTarget'],['actual-weight','actualKg']]){
    $(id).addEventListener('input',()=>{if(run){run[prop]=$(id).value;persist();}});
  }
  function discardEmpty() {
    if(!confirm('还没有记录已完成的组。结束这次计时？今日计划会保留。'))return false;
    run=null;persist();dialog.close();refresh();return true;
  }
  $('skip-ex').onclick=()=>{
    if(!run)return;
    if(run.index===run.items.length-1 && !phasesDone()){discardEmpty();return;}
    run.index+=1;
    if(run.index>=run.items.length){end();return;}
    phase('ready');resetActual();persist();render();$('run-more').open=false;
  };
  $('finish-early').onclick=()=>{
    if(!phasesDone()){discardEmpty();return;}
    if(confirm('结束计时并保留已完成的 '+phasesDone()+' 组？')){end();saveLog();}
  };
  $('run-demo').addEventListener('toggle',()=>{
    const demo=$('run-demo'), img=$('run-demo-image');
    if(demo.open && artwork[demo.dataset.move]) {
      showMedia(img,demo.dataset.move,!matchMedia('(prefers-reduced-motion: reduce)').matches);
    } else clearMedia(img);
  });
  $('fold-run').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{clearInterval(tickId);$('run-demo').open=false;clearMedia($('run-demo-image'));wakeLock?.release().catch(()=>{});refresh();});
  window.addEventListener('storage',event=>{
    if(event.key!==key)return;
    run=readRun();refresh();
    if(!run&&dialog.open)dialog.close();
    else if(run&&dialog.open)render();
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&dialog.open&&run){tick();wake();}});
  return {start,open,refresh};
}
