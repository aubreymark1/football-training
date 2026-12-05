import {root, $, el, artwork, spec, prescription,
  estimate, localRead, localWrite, postData, writtenPlan} from './moves.js';
import {setupLibrary} from './library.js';
import {setupRunner} from './runner.js';
import {buildSetEditor} from './set-editor.js';
import {attachBodyMap} from './body-map.js';
import {thumbnail, clearMedia, showMedia} from './move-media.js';

const server=JSON.parse($('plan-data').textContent);
const draftKey='lu:workout:draft:'+root.dataset.user;
let plan={title:server.title,items:server.items}, revision=server.revision;
let dirty=false, sending=false, timer, conflict=null;
const saved=localRead(draftKey);
if(saved?.plan && Number.isInteger(saved.revision)){
  plan=saved.plan; revision=saved.revision; dirty=true;
  if(revision!==server.revision)conflict=server;
}
const runner=setupRunner();
const bodyMap=attachBodyMap(root.querySelector('[data-body-map]'),browsePart);
const info=$('move-info');
let sourceMove=null, animated=false;
const library=setupLibrary({
  planItems:()=>plan.items, commit:appendToPlan, showInfo,
  goToPlan:()=>{showView('plan',true);$('tab-plan').scrollIntoView({block:'nearest'});}
});

function status(message, retry=false){
  $('save-state').textContent=message; $('retry-save').hidden=!retry; $('reload-plan').hidden=!conflict;
}
function changed(){
  dirty=true; localWrite(draftKey,{revision,plan});
  clearTimeout(timer); timer=setTimeout(save,250);
}
async function save(){
  if(conflict){status('计划已在另一处更新，本机草稿已保留。');return;}
  if(!dirty||sending)return;
  const snapshot=JSON.stringify(plan); sending=true;
  try{
    const result=await postData(root.dataset.plan,{revision,payload:snapshot});
    revision=result.revision; dirty=JSON.stringify(plan)!==snapshot;
    localWrite(draftKey,dirty?{revision,plan}:null);status('');
  }catch(error){conflict=error.current||null;status(error.message,!conflict);return;}
  finally{sending=false;}
  if(dirty)save();
}
$('reload-plan').onclick=()=>{
  if(!conflict||!confirm('用最新计划替换本机草稿？'))return;
  plan={title:conflict.title,items:conflict.items};revision=conflict.revision;
  dirty=false;conflict=null;localWrite(draftKey,null);status('');renderPlan();
};
$('retry-save').onclick=save;
addEventListener('online',save);
addEventListener('pagehide',()=>{if(dirty)localWrite(draftKey,{revision,plan});});

function button(label,style,handler,accessible){
  const b=el('button',label,style); b.type='button'; b.onclick=handler;
  if(accessible)b.setAttribute('aria-label',accessible); return b;
}
function showView(view,focus=false){
  for(const key of ['plan','library']){
    const active=key===view, tab=$('tab-'+key);
    tab.setAttribute('aria-selected',String(active)); tab.tabIndex=active?0:-1;
    $('view-'+key).hidden=!active;
  }
  $('add-movement').hidden=view==='library';
  if(view==='library')library.render(); else renderPlan();
  if(focus)$('tab-'+view).focus();
}
for(const key of ['plan','library']){
  const tab=$('tab-'+key); tab.onclick=()=>showView(key);
  tab.onkeydown=e=>{
    if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
      e.preventDefault();
      const next=e.key==='Home'?'plan':e.key==='End'?'library':key==='plan'?'library':'plan';
      showView(next,true);
    }
  };
}
$('add-movement').onclick=()=>showView('library',true);
$('plan-name').onchange=e=>{plan.title=e.target.value.trim()||'我的训练';e.target.value=plan.title;changed();};
$('start').onclick=()=>{save();runner.start(plan);};
$('resume').onclick=runner.open;
$('schedule-form').onsubmit=event=>{
  if (!plan.items.length || conflict) { event.preventDefault(); status('请先核对今日计划。'); return; }
  $('schedule-form').elements.payload.value=JSON.stringify(plan);
};

function overview(){
  const count=plan.items.reduce((n,r)=>n+r.sets,0);
  $('estimate').textContent=count+' 组 · 约 '+Math.max(1,Math.round(estimate(plan.items)/60))+' 分钟';

  bodyMap.update(plan.items.map(row=>{
    const x=spec(row);
    return {name:x.name,sets:row.sets,parts:x.parts,muscles:x.muscleGroups,focus:x.focus,
      sides:row.sides?{left:row.sides.filter(s=>s==='left').length,right:row.sides.filter(s=>s==='right').length}:null};
  }));
}

function reorder(index, by){
  const to=index+by;
  [plan.items[to],plan.items[index]]=[plan.items[index],plan.items[to]];
  changed();renderPlan();$('plan-list').children[to].querySelector('summary').focus();
}
function rowMenu(row,index){
  const menu=el('details',undefined,'row-menu'), trigger=el('summary','···'), list=el('div',undefined,'row-menu-list');
  trigger.setAttribute('aria-label',spec(row).name+' 更多操作');
  const up=button('上移','',()=>reorder(index,-1)), down=button('下移','',()=>reorder(index,1));
  up.disabled=index===0;down.disabled=index===plan.items.length-1;
  const remove=button('移除','danger-action',()=>{plan.items.splice(index,1);changed();renderPlan();});
  list.append(up,down,remove);menu.append(trigger,list);return menu;
}
document.addEventListener('click',event=>{
  document.querySelectorAll('.row-menu[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')document.querySelectorAll('.row-menu[open]').forEach(menu=>{menu.open=false;menu.querySelector('summary').focus();});
});
function renderPlan(){
  const has=plan.items.length>0;
  $('plan-empty').hidden=has;$('plan-filled').hidden=!has;$('plan-name').value=plan.title;
  $('schedule-picker').hidden=!has;
  const list=$('plan-list');list.replaceChildren();
  plan.items.forEach((row,index)=>{
    const li=el('li'), head=el('div',undefined,'move-head');
    const name=spec(row).name;
    if(row.id==='custom')head.append(el('h3',name,'move-name'));
    else{
      const item=button('','move-name plan-move',()=>showInfo(row,false),name+' 动作要领');
      const thumb=thumbnail(row.id);if(thumb)item.append(thumb);
      item.append(el('span',name));head.append(item);
    }
    head.append(rowMenu(row,index));
    li.append(head,buildSetEditor(row,()=>{changed();overview();}));list.append(li);
  });
  overview();runner.refresh();
}
function appendToPlan(rows,title='') {
  const status=$('library-status');
  if(conflict){status.textContent='今日计划已在别处更新，请先回到计划核对。';return false;}
  if(plan.items.length+rows.length>40){status.textContent='单次最多安排 40 个动作。';return false;}
  if(!plan.items.length && title)plan.title=title;
  plan.items.push(...rows); changed(); return true;
}
function browsePart(value) {
  library.browsePart(value);
  showView('library',true); $('tab-library').scrollIntoView({block:'nearest'});
}

function showInfo(row, canAdd) {
  const x=spec(row); sourceMove=x; animated=false;
  $('info-title').textContent=x.name; $('info-cue').textContent=x.cue;
  $('info-purpose').textContent=x.purpose; $('info-gear').textContent=[x.gear,...x.muscles].join(' · ');
  $('info-add').hidden=!canAdd;
  $('info-add').textContent=library.selectedCount(x.id)?'取消选择':'选用此动作';
  const has=!!artwork[x.id];$('info-media').hidden=!has;$('play-demo').hidden=!has;
  clearMedia($('info-image'));
  if(has)showMedia($('info-image'),x.id,false);
  $('play-demo').textContent='播放示范';$('play-demo').setAttribute('aria-pressed','false');
  info.showModal();
}
$('play-demo').onclick=async()=>{
  animated=!animated;
  const id=sourceMove.id, requested=animated;
  const played=await showMedia($('info-image'),id,requested);
  if(sourceMove.id!==id || animated!==requested)return;
  if(!played) animated=false;
  $('play-demo').textContent=animated?'查看静态图':'播放示范';
  $('play-demo').setAttribute('aria-pressed',String(animated));
};
info.addEventListener('close',()=>clearMedia($('info-image')));
$('info-add').onclick=()=>{
  if(library.toggle(sourceMove.id))info.close();
  else $('info-add').textContent=$('library-status').textContent;
};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();

const custom=$('custom'), fields=$('custom-form').elements;
$('add-custom').onclick=()=>{$('custom-form').reset();$('custom-note').textContent='';custom.showModal();};
$('custom-form').onsubmit=event=>{
  event.preventDefault();
  const name=fields.customName.value.trim(), unit=fields.unit.value;
  if(!name){fields.customName.focus();return;}
  if(library.stage([{id:'custom',name,unit,focus:fields.focus.value,...(fields.part.value?{part:fields.part.value}:{}),sets:1,target:{reps:8,sec:30,min:5,km:1,m:20}[unit],kg:0,rest:60}])){
    custom.close();library.render();
  } else $('custom-note').textContent=$('library-status').textContent;
};
const written=$('written'), input=$('written-text'), submit=$('apply-written');
let imported=null, stageWritten=false;
function readWritten() {
  imported=null; submit.disabled=true; $('written-preview').replaceChildren(); $('written-note').textContent='';
  if(!input.value.trim())return;
  try {
    const parsed=writtenPlan(input.value);
    previewImport(parsed);
  } catch(error){$('written-note').textContent=error.message;return;}
}
function previewImport(parsed){
  if(!parsed.items.length || plan.items.length+(stageWritten?library.size:0)+parsed.items.length>40)throw new Error('每份计划需有动作，最多安排 40 个。');
  imported=parsed;
  const list=el('ol',undefined,'recipe-list');
  for(const r of imported.items){
    const li=el('li');li.append(el('strong',spec(r).name),el('span',prescription(r)));list.append(li);
  }
  $('written-preview').replaceChildren(list);submit.disabled=false;
}
function openWritten(text='',fromLibrary=false){
  stageWritten=fromLibrary; submit.textContent=stageWritten?'选用这些动作':'加入计划';
  $('written-title').textContent='批量录入';input.closest('label').hidden=false;
  input.value=text;readWritten();written.showModal();input.focus();
}
$('open-written').onclick=()=>openWritten('',true);
input.oninput=readWritten;
submit.onclick=()=>{
  if(!imported)return;
  if(conflict){$('written-note').textContent='今日计划已在别处更新，先核对当前版本再加入。';return;}
  if(stageWritten){
    if(!library.stage(imported.items,imported.title)){$('written-note').textContent=$('library-status').textContent;return;}
  } else {
    if(!appendToPlan(imported.items,imported.title)){$('written-note').textContent=$('library-status').textContent;return;}
  }
  imported=null;submit.disabled=true;written.close();
  if(stageWritten)library.render();else showView('plan',true);
};
showView('plan');
if(dirty)save();

async function acceptRoomDraft(){
  const draft=new URLSearchParams(location.hash.slice(1)).get('room-plan');
  if(draft===null)return;
  history.replaceState(history.state,'',location.pathname+location.search);
  try{
    const proposal=JSON.parse(draft);
    if(typeof proposal?.text==='string'){openWritten(proposal.text);return;}
    stageWritten=false;submit.textContent='加入计划';imported=null;submit.disabled=true;input.closest('label').hidden=true;
    $('written-title').textContent='来自影帝的训练课';$('written-preview').replaceChildren();
    $('written-note').textContent='正在核对动作…';written.showModal();
    const fields=typeof proposal?.logId==='string'?{log_id:proposal.logId}:{payload:JSON.stringify(proposal)};
    const checked=await postData(root.dataset.plan+'/preview',fields);
    if(!written.open || !input.closest('label').hidden)return;
    $('written-title').textContent=checked.title;$('written-note').textContent='';previewImport(checked);
  }catch(error){
    if(!written.open){openWritten();} $('written-note').textContent=error.message||'这份训练课无法读取。';
  }
}
async function openRoomLesson(lesson){
  const match=/^(\d{1,18})-(\d{1,3})$/.exec(lesson);
  history.replaceState(history.state,'',location.pathname+location.search);
  if(!match){status('这节课的入口无效。');return;}
  try{
    const url=new URL('club-agent/group/messages/'+match[1]+'/workout/'+match[2],location.href);
    const response=await fetch(url,{credentials:'same-origin',cache:'no-store'});
    if(!response.ok || response.redirected)throw new Error('这节课只对发起排课的队员开放。');
    runner.start(await response.json());
  }catch(error){status(error.message || '没有读取到这节训练课。');}
}

const entry=new URLSearchParams(location.hash.slice(1));
const readyRevision=entry.get('ready');
if($('booking-data'))runner.start(JSON.parse($('booking-data').textContent));
else if(entry.has('lesson'))void openRoomLesson(entry.get('lesson'));
else if(readyRevision!==null){
  history.replaceState(history.state,'',location.pathname+location.search);
  if(Number(readyRevision)===server.revision)runner.start(server);
  else if(entry.has('from'))void openRoomLesson(entry.get('from'));
  else status('今日计划已有更新，可从这里打开最新的训练。');
}else void acceptRoomDraft();
