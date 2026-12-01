import {root, $, spec, units, artwork, setDose, configureTarget, localRead, localWrite, postData} from './moves.js';
import {clearMedia, showMedia} from './move-media.js';
import {openLesson, restoreRun, draftFor, resultFor, firstPending, elapsedMs, pauseClock,
  selectSet, beginSet, nextPending, finishSet, closeExercise, endRest, endRun} from './run-session.js';

const clock = seconds => String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
const isTimed = unit => unit === 'sec' || unit === 'min';

export function setupRunner() {
  const key = 'lu:workout:run:' + root.dataset.user;
  const dialog = $('runner'), dial = dialog.querySelector('.run-dial');
  const exercises = $('run-exercises'), sets = $('run-sets');
  function read() {
    const saved = localRead(key);
    if (!saved) return [];
    const {parked=[],...active} = saved;
    return [active,...parked].map(item => restoreRun(item,row => isTimed(spec(row).unit))).filter(Boolean);
  }
  const row = () => run.items[run.index];
  const completed = () => run.items.reduce((n,item) => n + item.done.length,0);
  let [run,...parked] = read();
  let busy = false, sound, tickId, wakeLock;

  function persist() {
    const session = run && parked.length ? {...run,parked} : run || null;
    if (!localWrite(key,session)) $('run-message').textContent = '此浏览器无法保留进度，请在本页完成训练。';
  }
  function refresh() {
    $('resume-box').hidden = !run;
    $('start').hidden = !!run || $('plan-filled').hidden;
    if (run) $('resume-title').textContent = run.title + (run.phase === 'end' ? ' · 待保存' : ' · 进行中');
    const list = $('parked-runs');
    list.replaceChildren();
    for (const previous of parked) {
      const button = document.createElement('button');
      button.type='button'; button.className='text-action'; button.textContent='继续「'+previous.title+'」';
      button.onclick=()=>start(previous);
      list.append(button);
    }
  }
  async function wake() {
    if (!navigator.wakeLock || !dialog.open || !run || run.since === null || document.hidden || wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
      if (!dialog.open || !run || run.since === null) lock.release().catch(()=>{});
    } catch {}
  }
  async function enableAudio() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (Audio) { sound ||= new Audio(); if (sound.state === 'suspended') await sound.resume(); }
    } catch {}
  }
  function bell() {
    if (sound?.state !== 'running') return;
    try {
      const oscillator = sound.createOscillator(), gain = sound.createGain();
      oscillator.frequency.value=760; gain.gain.setValueAtTime(.075,sound.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001,sound.currentTime+.18);
      oscillator.connect(gain); gain.connect(sound.destination); oscillator.start(); oscillator.stop(sound.currentTime+.19);
    } catch {}
  }
  function tick() {
    if (!run) return;
    const now = Date.now(), elapsed = elapsedMs(run,now) / 1000;
    let seconds = Math.floor(elapsed), fraction = 1;
    if (run.phase === 'rest') {
      if (elapsed >= run.rest) {
        endRest(run,now); bell(); persist(); render(); wakeLock?.release().catch(()=>{}); return;
      }
      seconds = Math.max(0,run.rest-seconds); fraction = 1-elapsed/run.rest;
    } else if (run.phase === 'work' && isTimed(spec(row()).unit)) {
      const target = setDose(row(),run.set-1).target * (spec(row()).unit === 'min' ? 60 : 1);
      const draft = draftFor(run);
      if (elapsed >= target && !draft.bell) { draft.bell=true; persist(); bell(); }
      if (draft.bell && run.since !== null) $('run-phase').textContent = '目标时间已到';
      seconds = Math.max(0,target-seconds); fraction = 1-elapsed/target;
    } else if (run.phase === 'end') {
      seconds = Math.floor(run.bankedMs/1000);
    }
    $('run-clock').textContent = clock(seconds);
    dial.style.setProperty('--filled',Math.max(0,fraction)*100+'%');
  }

  function fitButtons(container, count) {
    while (container.children.length > count) container.lastElementChild.remove();
    while (container.children.length < count) {
      const b = document.createElement('button');
      b.type='button'; b.dataset.index=String(container.children.length);
      b.append(document.createElement('span'),document.createElement('small'));
      container.append(b);
    }
  }
  function revealChoice(container, active) {
    const outer=container.getBoundingClientRect(), box=active.getBoundingClientRect();
    if (box.left<outer.left) container.scrollLeft+=box.left-outer.left;
    if (box.right>outer.right) container.scrollLeft+=box.right-outer.right;
    if (box.top<outer.top) container.scrollTop+=box.top-outer.top;
    if (box.bottom>outer.bottom) container.scrollTop+=box.bottom-outer.bottom;
  }
  function renderChoices() {
    fitButtons(exercises,run.items.length);
    run.items.forEach((item,index) => {
      const b=exercises.children[index], name=spec(item).name;
      const ended=run.closed.includes(index) && item.done.length < item.sets;
      b.firstChild.textContent=name;
      b.lastChild.textContent=(ended?'已结束 ':'')+item.done.length+'/'+item.sets;
      b.setAttribute('aria-label',name+'，'+(ended?'已结束，':'')+'已完成 '+item.done.length+' / '+item.sets+' 组');
      b.setAttribute('aria-pressed',String(index===run.index));
      b.disabled=busy;
    });
    const item=row();
    fitButtons(sets,item.sets);
    for (const b of sets.children) {
      const number=Number(b.dataset.index)+1;
      const done=!!resultFor(item,number), active=number===run.set && run.phase==='work' && run.since!==null;
      const held=!active && !!draftFor(run,run.index,number);
      const label=done?'已完成':active?'进行中':held?'已暂停':'待练';
      b.dataset.state=done?'done':active?'active':held?'held':'pending';
      b.firstChild.textContent=String(number);
      b.lastChild.textContent=done?'✓':held?'Ⅱ':'';
      b.setAttribute('aria-label','第 '+number+' 组，'+label);
      b.setAttribute('aria-pressed',String(number === run.set));
      b.disabled=busy;
    }
    sets.hidden=run.phase==='end';
    revealChoice(exercises,exercises.children[run.index]);
    if (!sets.hidden) revealChoice(sets,sets.children[run.set-1]);
  }

  function render() {
    if (!run) return;
    const item=row(), info=spec(item), dose=setDose(item,run.set-1);
    const work=run.phase==='work', rest=run.phase==='rest', end=run.phase==='end';
    const recorded=!end && resultFor(item,run.set), timed=isTimed(info.unit);
    const draft=draftFor(run), paused=run.since===null;
    const count=completed(), total=run.items.reduce((n,r)=>n+r.sets,0);
    $('run-kicker').textContent=run.title;
    $('run-title').textContent=end?'训练结束':info.name;
    $('run-set').textContent=end?'已记录 '+count+' / '+total+' 组':'第 '+run.set+' / '+item.sets+' 组';
    $('run-progress-bar').style.width=(100*count/total)+'%';
    dialog.dataset.phase=run.phase;
    renderChoices();

    const showDose=!end && !rest && (!work || !timed);
    dial.classList.toggle('has-dose',showDose);
    $('run-clock').hidden=!end && !rest && !work && !draft;
    $('run-dose').hidden=!showDose;
    if (showDose) $('run-dose').textContent=(recorded?.target ?? dose.target)+' '+units[info.unit];
    $('run-phase').textContent=end?'本次训练用时':rest?(paused?'休息已暂停':'休息倒计时'):
      recorded?'本组已完成':work?(paused?'本组已暂停':timed?'本组倒计时':'本组用时'):draft?'本组已暂停':'本组目标';
    const kg=recorded?.kg ?? dose.kg;
    $('run-next').textContent=end?'':rest?'下一组 '+dose.target+' '+units[info.unit]+(kg?' · '+kg+' kg':''):
      [kg?kg+' kg':'',work && dose.rest?'组后休息 '+dose.rest+' 秒':''].filter(Boolean).join(' · ');
    $('run-next').hidden=!$('run-next').textContent;

    const actual=$('actual-target');
    $('run-actual').hidden=!work;
    if (work) {
      configureTarget(actual,info.unit); actual.required=!timed;
      if (info.unit==='min') { actual.min=actual.step='0.001'; actual.inputMode='decimal'; }
      $('actual-label').textContent='实做（'+units[info.unit]+'）';
      actual.placeholder=timed?'按计时':'';
      actual.value=draft.target ?? (timed?'':dose.target);
      $('actual-weight').value=draft.kg ?? dose.kg;
    }
    const main=$('run-main');
    main.textContent=busy?'保存中…':end?(count?'保存训练手记':'结束计时'):
      recorded?(nextPending(run)?'选择下一待练组':'保存训练手记'):
      rest?(paused?'继续休息':'提前开始本组'):work?(paused?'继续本组':'完成本组'):
      run.closed.includes(run.index)?'继续此动作':draft?'继续本组':'开始本组';
    main.disabled=busy;
    const pause=$('run-pause');
    pause.hidden=!work && !rest;
    pause.textContent=paused?(work?'完成本组':'现在开始本组'):'暂停';
    $('extend-rest').hidden=!rest; $('extend-rest').disabled=rest && run.rest>=900;
    const finishAction=$('end-exercise');
    finishAction.hidden=end || run.closed.includes(run.index) || item.done.length===item.sets;
    finishAction.title='结束'+info.name+'，只记录已完成的组';
    $('finish-early').hidden=end;

    const demo=$('run-demo'), moveId=!end?item.id:'';
    demo.hidden=end || !info.cue;
    if (demo.dataset.move!==moveId) { demo.open=false; demo.dataset.move=moveId; clearMedia($('run-demo-image')); }
    $('run-cue').textContent=info.cue || '';
    $('run-demo-image').hidden=!artwork[moveId];
    tick(); refresh();
  }
  function changed() {
    $('run-message').textContent='';
    persist(); render();
    if (run.since === null) wakeLock?.release().catch(()=>{}); else wake();
  }
  function open() {
    if (!run) return;
    enableAudio();
    if (!dialog.open) dialog.showModal();
    $('run-message').textContent=''; render(); wake();
    clearInterval(tickId); tickId=setInterval(tick,250);
  }
  function start(plan) {
    if (!plan.items.length || busy) return;
    const saved=read(), current=run?[run,...parked]:[];
    [run,...parked]=openLesson(saved.length?saved:current,plan,crypto.randomUUID(),Date.now());
    persist(); open();
  }
  exercises.onclick=event=>{
    const b=event.target.closest('button');
    if (!b || !run || busy) return;
    const index=Number(b.dataset.index), item=run.items[index];
    if (index===run.index && run.phase!=='end') return;
    const held=Array.from({length:item.sets},(_,i)=>i+1).find(set=>draftFor(run,index,set));
    selectSet(run,index,held || firstPending(item) || 1,Date.now()); changed();
  };
  sets.onclick=event=>{
    const b=event.target.closest('button');
    if (!b || !run || busy) return;
    selectSet(run,run.index,Number(b.dataset.index)+1,Date.now()); changed();
  };

  function discardEmpty() {
    if (!confirm('还没有完成的组。结束本次计时？')) return;
    run=parked.shift(); persist(); dialog.close(); refresh();
  }
  async function saveLog() {
    if (busy || !run) return;
    if (!completed()) { discardEmpty(); return; }
    endRun(run,Date.now()); persist(); busy=true; render();
    const saving=run.token;
    try {
      const seconds=Math.min(86400,Math.max(1,Math.round(run.bankedMs/1000)));
      const data=await postData(root.dataset.finish,{payload:JSON.stringify({token:run.token,title:run.title,items:run.items,seconds})});
      const saved=read();
      [run,...parked]=(saved.length?saved:[run,...parked]).filter(session=>session && session.token!==saving);
      persist(); location.assign(data.url);
    } catch (err) { $('run-message').textContent=err.message; }
    finally { busy=false; if (run) render(); }
  }
  function complete() {
    if (!$('actual-weight').reportValidity() || !$('actual-target').reportValidity()) return;
    const now=Date.now(), unit=spec(row()).unit, dose=setDose(row(),run.set-1);
    const kg=Number($('actual-weight').value) || 0;
    let target=Number($('actual-target').value);
    if (isTimed(unit) && !$('actual-target').value) {
      const seconds=Math.min(86400,Math.max(1,Math.round(elapsedMs(run,now)/1000)));
      target=unit==='min'?Number((seconds/60).toFixed(3)):seconds;
    }
    if (finishSet(run,{target,kg},dose.rest,now)) changed();
  }
  $('run-main').onclick=()=>{
    if (!run || busy) return;
    enableAudio();
    if (run.phase==='end') { saveLog(); return; }
    if (resultFor(row(),run.set)) {
      const next=nextPending(run);
      if (next) { selectSet(run,next.index,next.set,Date.now()); changed(); }
      else saveLog();
      return;
    }
    if (run.phase==='work' && run.since!==null) { complete(); return; }
    if (run.phase==='rest' && run.since===null) run.since=Date.now();
    else beginSet(run,Date.now());
    changed();
  };
  $('run-pause').onclick=()=>{
    if (busy || !run) return;
    if (run.since!==null) { pauseClock(run,Date.now()); changed(); }
    else if (run.phase==='work') complete();
    else { beginSet(run,Date.now()); changed(); }
  };
  $('extend-rest').onclick=()=>{
    if (!run || run.phase!=='rest') return;
    run.rest=Math.min(900,run.rest+15); changed();
  };
  for (const [id,field] of [['actual-target','target'],['actual-weight','kg']]) {
    $(id).addEventListener('input',()=>{ if (run?.phase==='work') { draftFor(run)[field]=$(id).value; persist(); } });
  }
  $('end-exercise').onclick=()=>{
    if (!run || busy) return;
    const item=row();
    closeExercise(run,Date.now()); changed();
    $('run-message').textContent=spec(item).name+'已结束，已记录 '+item.done.length+' 组。';
  };
  $('finish-early').onclick=()=>{
    if (!run || busy) return;
    const count=completed();
    if (!count) discardEmpty();
    else if (confirm('结束训练并保存已完成的 '+count+' 组？')) saveLog();
  };
  $('run-demo').addEventListener('toggle',()=>{
    const demo=$('run-demo'), img=$('run-demo-image');
    if (demo.open && artwork[demo.dataset.move]) showMedia(img,demo.dataset.move,!matchMedia('(prefers-reduced-motion: reduce)').matches);
    else clearMedia(img);
  });
  $('fold-run').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    clearInterval(tickId); $('run-demo').open=false; clearMedia($('run-demo-image')); wakeLock?.release().catch(()=>{}); refresh();
  });
  window.addEventListener('storage',event=>{
    if (event.key!==key) return;
    [run,...parked]=read(); refresh();
    if (!run && dialog.open) dialog.close();
    else if (run && dialog.open) render();
  });
  document.addEventListener('visibilitychange',()=>{if (!document.hidden && dialog.open && run) { tick(); wake(); }});
  return {start,open,refresh};
}
