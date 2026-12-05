import {root, $, spec, units, artwork, setDose, configureTarget, weightField, weightText, localRead, localWrite, postData} from './moves.js';
import {clearMedia, showMedia} from './move-media.js';
import {setLabel, setPosition, sideName, sideCount} from './set-sides.js';
import {openLesson, restoreRun, draftFor, resultFor, firstPending, elapsedMs, pauseClock,
  selectSet, beginSet, nextPending, finishSet, closeExercise, endRest, endRun, startedSet,
  changeSetWeight, addWeightRow, removeWeightRow, addRunSet, removableSet, removeRunSet} from './run-session.js';

const clock = seconds => String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
const isTimed = unit => unit === 'sec' || unit === 'min';

export function setupRunner() {
  const key = 'lu:workout:run:' + root.dataset.user;
  const dialog = $('runner'), dial = dialog.querySelector('.run-dial');
  const exercises = $('run-exercises'), sets = $('run-sets');
  const weightInput=$('actual-weight'), actual=$('actual-target'), weightRows=$('weight-rows');
  const fields=$('run-actual'), addRow=$('add-weight-row'), main=$('run-main'), pause=$('run-pause');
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
      hint.textContent='上次'+(side?sideName[side]:'')+'　'+dose+(parts.length>3?' …':'');
      hint.title=last.day+' · 第 '+position+' 组';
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
    if (run) {
      $('resume-title').textContent=run.title;
      $('resume').textContent=run.phase==='end'?'保存手记':'继续训练';
    }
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
        endRest(run,now); bell(); changed(); return;
      }
      seconds = Math.max(0,run.rest-seconds); fraction = 1-elapsed/run.rest;
    } else if (run.phase === 'work' && isTimed(spec(row()).unit)) {
      const target = setDose(row(),run.set-1).target * (spec(row()).unit === 'min' ? 60 : 1);
      const draft = draftFor(run);
      if (elapsed >= target && !draft.bell) { draft.bell=true; persist(); bell(); }
      if (draft.bell && run.since !== null) $('run-phase').textContent = '时间到';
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
    const ended=run.phase==='end';
    exercises.hidden=run.items.length===1 || ended;
    run.items.forEach((item,index) => {
      const b=exercises.children[index], name=spec(item).name;
      const skipped=run.closed.includes(index) && item.done.length < item.sets;
      b.firstChild.textContent=name;
      b.lastChild.textContent=(skipped?'已结束 ':'')+item.done.length+'/'+item.sets;
      b.setAttribute('aria-label',name+'，'+(skipped?'已结束，':'')+'已完成 '+item.done.length+' / '+item.sets+' 组');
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
    sets.hidden=ended || item.sets===1;
    $('run-set-actions').hidden=!!item.sides || ended;
    $('run-side-actions').hidden=!item.sides || ended;
    if (item.sides) {
      for(const b of $('run-side-actions').querySelectorAll('button')){
        const side=b.dataset.side, count=sideCount(item,side);
        $('count-'+side).textContent=sideName[side]+' '+count+' 组';
        b.disabled=busy || (b.dataset.change==='1'?count>=50:removableSet(run,side)===null);
      }
    }
    const removable=removableSet(run);
    $('remove-run-set').disabled=busy || removable===null;
    $('remove-run-set').title=removable===null?'仅可减少未开始的组':'移除待练的第 '+removable+' 组';
    $('add-run-set').disabled=busy || item.sets>=50;
    if (!exercises.hidden) revealChoice(exercises,exercises.children[run.index]);
    if (!sets.hidden) revealChoice(sets,sets.children[run.set-1]);
  }

  function showInputs(item,info,dose,draft,work,inactive) {
    const load=weightField(item), segments=draft?.segments || [];
    const earlier=work?segments:[], timed=isTimed(info.unit);
    const weighted=load==='assist_kg' || info.weighted || (info.group==='strength' && info.unit==='reps') ||
      dose[load]>0 || draft?.kg>0 || earlier.length>0;
    fields.hidden=inactive || (!work && (!weighted || segments.length>0));
    addRow.hidden=inactive || !work || !weighted || info.unit!=='reps';
    addRow.disabled=earlier.length>=1999;
    if (fields.hidden) return;
    fields.classList.toggle('has-parts',earlier.length>0);
    fields.classList.toggle('no-weight',!weighted);
    fields.classList.toggle('no-amount',!work);
    weightInput.disabled=!weighted;
    actual.disabled=!work;
    const weightLabel=load==='assist_kg'?'助力（kg）':'重量（kg）';
    $('weight-label').textContent=weightLabel;
    $('actual-label').textContent=info.unit==='reps'?'次数':(timed?'时长':'距离')+'（'+units[info.unit]+'）';
    weightInput.value=draft?.kg ?? dose[load] ?? 0;
    updateStepper();
    configureTarget(actual,info.unit);
    if (info.unit==='min') { actual.min=actual.step='0.001'; actual.inputMode='decimal'; }
    if (earlier.length) actual.min='0';
    actual.required=!timed;
    actual.setCustomValidity('');
    actual.placeholder=timed?'按计时':'';
    actual.value=draft?.target ?? (timed?'':dose.target);
    while (weightRows.children.length>earlier.length) weightRows.lastElementChild.remove();
    earlier.forEach((part,index)=>{
      if (!weightRows.children[index]) weightRows.append($('weight-row-template').content.cloneNode(true));
      const line=weightRows.children[index];
      line.dataset.index=index;
      const [weight,reps]=line.querySelectorAll('input');
      weight.value=part.kg; reps.value=part.target;
      weight.setAttribute('aria-label','第 '+(index+1)+' 行'+weightLabel);
      reps.setAttribute('aria-label','第 '+(index+1)+' 行次数');
      line.querySelector('button').setAttribute('aria-label','移除第 '+(index+1)+' 行');
    });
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
    const side=item.sides?.[run.set-1];
    $('run-set').textContent=end?count+' / '+total+' 组':(side?sideName[side]+' · ':info.sideMode==='alternating'?'左右交替 · ':'')+setPosition(item,run.set)+' / '+(side?sideCount(item,side):item.sets)+' 组';
    $('run-progress-bar').style.width=(100*count/total)+'%';
    dialog.dataset.phase=run.phase;
    renderChoices();

    dial.classList.toggle('countdown',rest || (work && timed));
    $('run-clock').hidden=!!recorded || (!end && !rest && !work);
    $('run-dose').hidden=!recorded;
    if (recorded) $('run-dose').textContent=recorded.target+' '+units[info.unit];
    $('run-phase').textContent=rest?'休息':recorded?'已完成':end?'用时':'';
    const load=weightField(item);
    const next=$('run-next');
    let detail='';
    if (recorded) {
      if (recorded.segments) detail=recorded.segments.map(part=>actualDose(item,part,true)).join(' ＋ ');
      else if (load==='assist_kg' || recorded[load]>0) detail=weightText(item,recorded[load] ?? 0);
    }
    next.textContent=detail; next.hidden=!detail;
    showPrevious(item,end || rest || !!recorded);

    showInputs(item,info,dose,draft,work,!!recorded || end);
    const nextAction=rest || !!recorded;
    main.dataset.icon=end && !busy && count?'retry':nextAction?'next':'check';
    const action=busy?'正在保存':end?(count?'保存手记':'结束训练'):rest?'跳过休息':recorded?'下一组':'完成当前组';
    main.setAttribute('aria-label',action);
    main.setAttribute('aria-busy',String(busy));
    main.title=action;
    main.disabled=busy;
    pause.hidden=!work && !rest;
    pause.classList.toggle('paused',paused);
    pause.setAttribute('aria-label',paused?'继续计时':'暂停计时');
    pause.title=pause.getAttribute('aria-label');
    pause.disabled=busy;
    $('run-options').hidden=end;
    $('extend-rest').hidden=!rest; $('extend-rest').disabled=rest && run.rest>=900;
    const finishAction=$('end-exercise');
    const otherPending=run.items.some((other,index)=>index!==run.index && !run.closed.includes(index) && other.done.length<other.sets);
    finishAction.hidden=end || !otherPending || run.closed.includes(run.index) || item.done.length===item.sets;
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
    if (run.phase==='end' && completed()) { saveLog(); return; }
    startReady();
    persist(); render();
    if (run.since === null) wakeLock?.release().catch(()=>{}); else wake();
  }
  function startReady() {
    if (run.phase==='ready' && dialog.open && !document.hidden && !resultFor(row(),run.set)) {
      beginSet(run,Date.now());
    }
  }
  function open() {
    if (!run) return;
    enableAudio();
    if (!dialog.open) dialog.showModal();
    $('run-options').open=false;
    $('run-message').textContent=''; startReady(); persist(); render(); wake();
    clearInterval(tickId); tickId=setInterval(tick,250);
    if (run.phase==='end' && completed()) saveLog();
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
    if (!busy && addRunSet(run)) changed();
  };
  $('remove-run-set').onclick=()=>{
    if (!busy && removeRunSet(run,Date.now())) changed();
  };
  $('run-side-actions').onclick=event=>{
    const button=event.target.closest('button');
    if(!button || busy)return;
    const side=button.dataset.side;
    const adjusted=button.dataset.change==='1'?addRunSet(run,side):removeRunSet(run,Date.now(),side);
    if(adjusted) changed();
  };

  function discardEmpty() {
    if (!confirm('还没有完成的组。结束本次计时？')) return;
    run=parked.shift(); persist(); dialog.close(); refresh();
  }
  async function saveLog() {
    if (busy || !run) return;
    if (!completed()) { discardEmpty(); return; }
    endRun(run,Date.now()); persist(); busy=true; render();
    wakeLock?.release().catch(()=>{}); wakeLock=null;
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
    if (![...fields.querySelectorAll('input:enabled')].every(input=>input.reportValidity())) return;
    const now=Date.now(), unit=spec(row()).unit, dose=setDose(row(),run.set-1);
    const kg=weightInput.disabled?0:weightInput.valueAsNumber;
    let target=Number(actual.value);
    if (isTimed(unit) && !actual.value) {
      const seconds=Math.min(86400,Math.max(1,Math.round(elapsedMs(run,now)/1000)));
      target=unit==='min'?Number((seconds/60).toFixed(3)):seconds;
    }
    const total=(draftFor(run).segments || []).reduce((sum,part)=>sum+Number(part.target),target);
    if (unit==='reps' && total>2000) {
      actual.setCustomValidity('每组最多 2000 次'); actual.reportValidity(); return;
    }
    if (finishSet(run,{target,kg},dose.rest,now)) changed();
  }
  main.onclick=event=>{
    if (!run || busy || event.detail>1) return;
    enableAudio();
    if (run.phase==='end') { saveLog(); return; }
    if (resultFor(row(),run.set)) {
      const next=nextPending(run);
      if (next) { selectSet(run,next.index,next.set,Date.now()); changed(); }
      else saveLog();
      return;
    }
    if (run.phase==='work') { complete(); return; }
    beginSet(run,Date.now());
    changed();
  };
  pause.onclick=()=>{
    if (busy || !run) return;
    if (run.since!==null) pauseClock(run,Date.now());
    else if (run.phase==='rest') run.since=Date.now();
    else beginSet(run,Date.now());
    changed();
  };
  $('extend-rest').onclick=()=>{
    if (!run || run.phase!=='rest') return;
    run.rest=Math.min(900,run.rest+15); changed();
  };
  actual.oninput=()=>{
    if (run?.phase==='work') { actual.setCustomValidity(''); draftFor(run).target=actual.value; persist(); }
  };
  function currentWeight() {
    const value=weightInput.valueAsNumber;
    if (Number.isFinite(value) && weightInput.validity.valid) return value;
    const draftKg=draftFor(run)?.kg;
    const saved=draftKg==null || draftKg===''?NaN:Number(draftKg);
    if (Number.isFinite(saved) && saved>=0 && saved<=1000) return saved;
    const item=row(), planned=Number(setDose(item,run.set-1)[weightField(item)]);
    return Number.isFinite(planned)?planned:0;
  }
  function updateStepper() {
    const kg=currentWeight();
    $('weight-less').disabled=kg<=0;
    $('weight-more').disabled=kg>=1000;
  }
  function storeWeight() {
    if (run && weightInput.validity.valid && changeSetWeight(run,weightInput.valueAsNumber)) {
      persist(); updateStepper();
    } else if (run?.phase==='work') {
      draftFor(run).kg=weightInput.value; persist(); updateStepper();
    }
  }
  weightInput.oninput=storeWeight;
  for (const [id,delta] of [['weight-less',-2.5],['weight-more',2.5]]) {
    $(id).onclick=()=>{
      const next=currentWeight()+delta;
      weightInput.value=Number(Math.max(0,Math.min(1000,next)).toFixed(3)); storeWeight();
    };
  }
  addRow.onclick=()=>{
    if (!run || busy) return;
    const current={kg:weightInput.value===''?'':weightInput.valueAsNumber,
      target:actual.value===''?'':actual.valueAsNumber};
    if (addWeightRow(run,current)) {
      changed(); weightInput.focus(); weightInput.select();
    }
  };
  weightRows.oninput=event=>{
    const input=event.target, field=input.dataset.field;
    if (!field || run?.phase!=='work') return;
    const index=Number(input.closest('.dose-line').dataset.index);
    draftFor(run).segments[index][field]=input.value===''?'':input.valueAsNumber;
    actual.setCustomValidity(''); persist();
  };
  function removeLine(index) {
    if (run && !busy && removeWeightRow(run,index)) { changed(); weightInput.focus(); }
  }
  weightRows.onclick=event=>{
    const button=event.target.closest('button');
    if (button) removeLine(Number(button.closest('.dose-line').dataset.index));
  };
  $('remove-last-weight').onclick=()=>removeLine(weightRows.children.length);
  $('end-exercise').onclick=()=>{
    if (!run || busy) return;
    $('run-options').open=false;
    closeExercise(run,Date.now()); changed();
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
  document.addEventListener('visibilitychange',()=>{if (!document.hidden && dialog.open && run) {
    if (run.phase==='ready') changed(); else { tick(); wake(); }
  }});
  return {start,open,refresh};
}
