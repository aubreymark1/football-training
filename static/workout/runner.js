import {root, $, spec, units, artwork, setDose, configureTarget, weightField, weightText, localRead, localWrite, postData} from './moves.js';
import {clearMedia, showMedia} from './move-media.js';
import {partnerSet, setLabel, setPosition, sideName, sideCount, sideSummary} from './set-sides.js';
import {openLesson, restoreRun, draftFor, resultFor, firstPending, elapsedMs, pauseClock,
  selectSet, beginSet, nextPending, finishSet, closeExercise, endRest, endRun, startedSet,
  changeSetWeight, recordWeightChange, undoWeightChange, addRunSet, removableSet, removeRunSet} from './run-session.js';

const clock = seconds => String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
const isTimed = unit => unit === 'sec' || unit === 'min';

export function setupRunner() {
  const key = 'lu:workout:run:' + root.dataset.user;
  const dialog = $('runner'), dial = dialog.querySelector('.run-dial');
  const exercises = $('run-exercises'), sets = $('run-sets');
  const weightInput=$('actual-weight'), changePanel=$('weight-change');
  const changeToggle=changePanel.querySelector('summary'), segmentForm=$('segment-form');
  const segmentReps=$('segment-reps'), segmentWeight=$('segment-weight');
  const previousCache=new Map();
  let comparison=null;
  function actualDose(item,part,segmented) {
    const load=weightField(item);
    const showLoad=segmented || load==='assist_kg' || part[load]>0;
    return (showLoad?weightText(item,part[load] ?? 0)+' × ':'')+part.target+' '+units[spec(item).unit];
  }
  function exerciseQuery(item,side) {
    const params=new URLSearchParams({exercise:item.id,unit:spec(item).unit});
    if (item.id==='custom') params.set('name',item.name);
    if (weightField(item)==='assist_kg') params.set('load','assist_kg');
    if (side) params.set('side',side);
    return params.toString();
  }
  function showPrevious(item,hidden) {
    const hint=$('previous-set'), side=item.sides?.[run.set-1], position=setPosition(item,run.set);
    const query=exerciseQuery(item,side), marker=run.token+'/'+run.index+'/'+query+'/'+position;
    if (hidden) { comparison=null;hint.hidden=true;return; }
    if (comparison===marker) return;
    comparison=marker; hint.hidden=true;
    if (!previousCache.has(query)) {
      previousCache.set(query,fetch(root.dataset.history+'?view=previous&'+query,{credentials:'same-origin'})
        .then(response=>response.ok?response.json():Promise.reject())
        .then(data=>data.previous).catch(()=>{previousCache.delete(query);return null;}));
    }
    const occurrence=run.items.slice(0,run.index).filter(prior=>
      (side?prior.sides?.includes(side):!prior.sides) && exerciseQuery(prior,side)===query).length;
    previousCache.get(query).then(last=>{
      if (comparison!==marker) return;
      const actual=last?.sets[occurrence]?.[position];
      if (!actual) return;
      const parts=actual.segments || [actual];
      const dose=parts.slice(0,3).map(part=>actualDose(item,part,!!actual.segments)).join(' ＋ ');
      hint.textContent='上次'+(side?sideName[side]:'')+'第 '+position+' 组（'+last.day.slice(5)+'） '+dose+(parts.length>3?' 等 '+parts.length+' 段':'');
      hint.hidden=false;
    });
  }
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
      const held=!active && startedSet(run,run.index,number);
      const label=done?'已完成':active?'进行中':held?'已暂停':'待练';
      b.dataset.state=done?'done':active?'active':held?'held':'pending';
      const side=item.sides?.[number-1];
      b.firstChild.textContent=side?sideName[side][0]+setPosition(item,number):String(number);
      b.lastChild.textContent=done?'✓':held?'Ⅱ':'';
      b.setAttribute('aria-label',setLabel(item,number)+'，'+label);
      b.setAttribute('aria-pressed',String(number === run.set));
      b.disabled=busy;
    }
    sets.hidden=run.phase==='end';
    $('run-set-actions').hidden=!!item.sides;$('run-side-actions').hidden=!item.sides;
    if (item.sides) {
      for(const b of $('run-side-actions').querySelectorAll('button')){
        const side=b.dataset.side, count=sideCount(item,side);
        $('count-'+side).textContent=sideName[side]+' '+count+' 组';
        b.disabled=busy || (b.dataset.change==='1'?count>=50:removableSet(run,side)===null);
      }
    }
    const removable=removableSet(run);
    $('remove-run-set').disabled=busy || removable===null;
    $('remove-run-set').hidden=run.phase==='end';
    $('remove-run-set').title=removable===null?'仅可减少未开始的组':'移除待练的第 '+removable+' 组';
    $('add-run-set').disabled=busy || item.sets>=50;
    $('add-run-set').textContent=run.phase==='end'?'＋ 再做一组'+spec(item).name:'＋ 加一组';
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
    const side=item.sides?.[run.set-1], partner=partnerSet(item,run.set);
    $('run-set').textContent=end?'已记录 '+count+' / '+total+' 组':(side?sideName[side]+' · ':info.sideMode==='alternating'?'左右交替合计 · ':'')+'第 '+setPosition(item,run.set)+' / '+(side?sideCount(item,side):item.sets)+' 组';
    $('run-progress-bar').style.width=(100*count/total)+'%';
    dialog.dataset.phase=run.phase;
    renderChoices();

    const showDose=!end && !rest && (!work || !timed);
    dial.classList.toggle('has-dose',showDose);
    const started=startedSet(run);
    $('run-clock').hidden=!end && !rest && !work && !started;
    $('run-dose').hidden=!showDose;
    if (showDose) $('run-dose').textContent=(work?'目标 ':'')+(recorded?.target ?? dose.target)+' '+units[info.unit];
    $('run-phase').textContent=end?'本次训练用时':rest?(paused?'休息已暂停':'休息倒计时'):
      recorded?'本组已完成':work?(paused?'本组已暂停':timed?'本组倒计时':'本组用时'):started?'本组已暂停':'本组目标';
    const load=weightField(item), kind=load==='assist_kg'?'助力':'负重';
    const next=$('run-next');
    let detail='';
    if (rest) detail='下一组 '+dose.target+' '+units[info.unit];
    else if (recorded) {
      if (recorded.segments) detail=recorded.segments.map(part=>actualDose(item,part,true)).join(' ＋ ');
      else if (load==='assist_kg' || recorded[load]>0) detail=weightText(item,recorded[load] ?? 0);
    } else if (work && partner && !resultFor(item,partner) && !item.per_set?.[run.set]?.rest) detail='完成后换'+sideName[item.sides[partner-1]];
    else if (work && dose.rest) detail='组后休息 '+dose.rest+' 秒';
    next.textContent=detail; next.hidden=!detail;
    showPrevious(item,end || !!recorded);

    const actual=$('actual-target');
    $('run-actual').hidden=!!recorded || end;
    $('actual-target-field').hidden=!work;
    const segments=draft?.segments || [], used=segments.reduce((sum,part)=>sum+part.target,0);
    if (!recorded && !end) {
      $('weight-label').textContent=(rest?'下一组':used?'本段':'本组')+kind+'（kg）';
      weightInput.value=draft?.kg ?? dose[load] ?? 0;
      updateStepper();
    }
    if (work) {
      configureTarget(actual,info.unit); actual.required=!timed;
      if (info.unit==='min') { actual.min=actual.step='0.001'; actual.inputMode='decimal'; }
      if (used) {actual.min='0';actual.max=2000-used;}
      $('actual-label').textContent=(used?'本段实做':'实做')+'（'+units[info.unit]+'）';
      actual.placeholder=timed?'按计时':'';
      actual.value=draft.target ?? (timed?'':dose.target);
    }
    changePanel.hidden=!work || info.unit!=='reps';
    const edit=!changePanel.hidden && draft?.weightEdit;
    changePanel.open=!!edit;
    changeToggle.textContent=edit?'组内换重 · 取消':'组内换重';
    if (edit) {
      $('segment-reps-label').textContent=weightText(item,currentWeight())+' 已做（次）';
      segmentReps.value=edit.reps;
      segmentWeight.value=edit.next;
    }
    $('segment-weight-label').textContent='下一段'+kind+'（kg）';
    segmentReps.max=2000-used;
    $('segment-history').hidden=!work || !used;
    $('segment-summary').textContent=segments.map(part=>weightText(item,part.kg)+' × '+part.target+' 次').join('，');
    const main=$('run-main');
    main.textContent=busy?'保存中…':end?(count?'保存训练手记':'结束计时'):
      recorded?(nextPending(run)?'选择下一待练组':'保存训练手记'):
      rest?(paused?'继续休息':'提前开始本组'):work?(paused?'继续本组':'完成本组'):
      run.closed.includes(run.index)?'继续此动作':started?'继续本组':'开始本组';
    const pause=$('run-pause');
    pause.hidden=!work && !rest;
    pause.textContent=paused?(work?'完成本组':'现在开始本组'):'暂停';
    updateRunActions();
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
    const held=Array.from({length:item.sets},(_,i)=>i+1).find(set=>startedSet(run,index,set));
    selectSet(run,index,held || firstPending(item) || 1,Date.now()); changed();
  };
  sets.onclick=event=>{
    const b=event.target.closest('button');
    if (!b || !run || busy) return;
    selectSet(run,run.index,Number(b.dataset.index)+1,Date.now()); changed();
  };
  $('add-run-set').onclick=()=>{
    if (!busy && addRunSet(run)) { changed(); $('run-message').textContent=spec(row()).name+'已增至 '+row().sets+' 组。'; }
  };
  $('remove-run-set').onclick=()=>{
    const item=row();
    if (!busy && removeRunSet(run,Date.now())) { changed(); $('run-message').textContent=spec(item).name+'已调整为 '+item.sets+' 组。'; }
  };
  $('run-side-actions').onclick=event=>{
    const button=event.target.closest('button');
    if(!button || busy)return;
    const item=row(), side=button.dataset.side;
    const adjusted=button.dataset.change==='1'?addRunSet(run,side):removeRunSet(run,Date.now(),side);
    if(adjusted){changed();$('run-message').textContent=spec(item).name+' · '+sideSummary(item);}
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
      const payload={token:run.token,title:run.title,items:run.items,seconds,booking:run.booking};
      if (run.startedAt!=null && run.endedAt!=null) Object.assign(payload,{started_at:run.startedAt,ended_at:run.endedAt});
      const data=await postData(root.dataset.finish,{payload:JSON.stringify(payload)});
      const saved=read();
      [run,...parked]=(saved.length?saved:[run,...parked]).filter(session=>session && session.token!==saving);
      persist(); location.assign(data.url);
    } catch (err) { $('run-message').textContent=err.message; }
    finally { busy=false; if (run) render(); }
  }
  function complete() {
    if (changePanel.open || !weightInput.reportValidity() || !$('actual-target').reportValidity()) return;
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
  $('actual-target').oninput=()=>{
    if (run?.phase==='work') { draftFor(run).target=$('actual-target').value; persist(); }
  };
  function currentWeight() {
    const value=weightInput.valueAsNumber;
    if (Number.isFinite(value) && weightInput.validity.valid) return value;
    const item=row(), saved=Number(draftFor(run)?.kg ?? setDose(item,run.set-1)[weightField(item)]);
    return Number.isFinite(saved)?saved:0;
  }
  function updateStepper() {
    const kg=currentWeight();
    $('weight-less').disabled=kg<=0;
    $('weight-more').disabled=kg>=1000;
  }
  function storeWeight() {
    if (run && weightInput.validity.valid && changeSetWeight(run,weightInput.valueAsNumber)) {
      persist(); updateStepper();
      if (changePanel.open) $('segment-reps-label').textContent=weightText(row(),weightInput.valueAsNumber)+' 已做（次）';
    }
  }
  weightInput.oninput=storeWeight;
  weightInput.onblur=()=>{
    if (!run || weightInput.validity.valid) return;
    weightInput.value=currentWeight();
    $('run-message').textContent='重量可填 0 到 1000 kg，最多三位小数。'; updateStepper();
  };
  for (const [id,delta] of [['weight-less',-2.5],['weight-more',2.5]]) {
    $(id).onclick=()=>{
      const next=currentWeight()+delta;
      weightInput.value=Number(Math.max(0,Math.min(1000,next)).toFixed(3)); storeWeight();
    };
  }
  function updateRunActions() {
    const editing=run?.phase==='work' && changePanel.open;
    $('run-main').disabled=busy || (editing && run.since!==null);
    $('run-pause').disabled=busy || (editing && run.since===null);
  }
  changePanel.ontoggle=updateRunActions;
  changeToggle.onclick=event=>{
    event.preventDefault();
    if (busy || run?.phase!=='work') return;
    const draft=draftFor(run);
    if (draft.weightEdit) delete draft.weightEdit;
    else draft.weightEdit={reps:draft.target || '',next:''};
    persist(); render();
  };
  segmentForm.oninput=()=>{
    if (!run || !changePanel.open) return;
    draftFor(run).weightEdit={reps:segmentReps.value,next:segmentWeight.value};
    persist();
  };
  segmentForm.onsubmit=event=>{
    event.preventDefault();
    if (!changePanel.open || !run || busy || !weightInput.reportValidity()) return;
    if (recordWeightChange(run,segmentReps.valueAsNumber,currentWeight(),segmentWeight.valueAsNumber)) {
      delete draftFor(run).weightEdit;
      changed(); $('actual-target').focus(); $('actual-target').select();
    }
  };
  $('undo-segment').onclick=()=>{ if (run?.phase==='work' && undoWeightChange(run)) changed(); };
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
    $('run-demo-play').setAttribute('aria-pressed','false'); $('run-demo-play').textContent='播放示范';
    if (demo.open && artwork[demo.dataset.move]) showMedia(img,demo.dataset.move,false);
    else clearMedia(img);
  });
  $('run-demo-play').onclick=async()=>{
    const demo=$('run-demo'), toggle=$('run-demo-play'), id=demo.dataset.move;
    const play=toggle.getAttribute('aria-pressed')==='false';
    toggle.setAttribute('aria-pressed',String(play));
    const shown=await showMedia($('run-demo-image'),id,play);
    if (!demo.open || demo.dataset.move!==id || toggle.getAttribute('aria-pressed')!==String(play)) return;
    toggle.setAttribute('aria-pressed',String(play && shown));
    toggle.textContent=play && shown?'查看静态图':'播放示范';
  };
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
