import {root, $, el, catalog, units, artwork, artUrl, defaults, spec, prescription,
  estimate, localRead, localWrite, postData, makeRecipe, writtenPlan, matchesSearch} from './moves.js';
import {setupRunner} from './runner.js';
import {buildSetEditor} from './set-editor.js';
import {attachBodyMap} from './body-map.js';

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
const bodyMap=attachBodyMap($('focus-details').querySelector('[data-body-map]'));
const coach=$('coach'), info=$('move-info');
let written=false, sourceMove=null, animated=false;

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
  if(view==='library')renderLibrary(); else renderPlan();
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
$('back-to-plan').onclick=()=>{showView('plan',true);$('tab-plan').scrollIntoView({block:'nearest'});};
$('plan-name').onchange=e=>{plan.title=e.target.value.trim()||'我的训练';e.target.value=plan.title;changed();};
$('start').onclick=()=>{save();runner.start(plan);};
$('resume').onclick=runner.open;

function overview(){
  const count=plan.items.reduce((n,r)=>n+r.sets,0);
  $('estimate').textContent=count+' 组 · 约 '+Math.max(1,Math.round(estimate(plan.items)/60))+' 分钟';
  $('back-to-plan').textContent=plan.items.length?'查看计划（'+plan.items.length+'）':'查看计划';
  $('focus-details').hidden=!count;
  if($('focus-details').open)renderFocus();
}
function renderFocus(){
  bodyMap.update(plan.items.map(row=>{
    const x=spec(row);
    return {sets:row.sets,parts:x.parts,focus:x.focus};
  }));
}
$('focus-details').ontoggle=()=>{if($('focus-details').open)renderFocus();};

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
function thumbnail(id) {
  const art=artwork[id];
  if(!art)return null;
  const img=el('img',undefined,'exercise-thumb');
  img.loading='lazy';img.decoding='async';img.width=72;img.height=54;img.alt='';img.src=artUrl(id);
  return img;
}
function renderPlan(){
  const has=plan.items.length>0;
  $('plan-empty').hidden=has;$('plan-filled').hidden=!has;$('plan-name').value=plan.title;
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
function addMove(row){
  if(plan.items.length>=40){$('library-status').textContent='单次最多安排 40 个动作';return false;}
  plan.items.push(row);changed();overview();
  $('library-status').textContent='已加入'+spec(row).name;
  return true;
}
const group=$('group-filter'), part=$('part-filter');
for(const [id,name] of Object.entries(catalog.groups))group.add(new Option(name,id));
function renderLibrary(){
  const q=$('exercise-search').value.trim(), list=$('library-list'), chosen=part.value;
  const matches=catalog.exercises.filter(x=>(group.value==='all'||group.value===x.group)
    &&(!chosen || x.parts[chosen])
    &&(!$('bodyweight-only').checked||x.gear.includes('徒手'))&&matchesSearch(x,q));
  $('library-count').textContent=matches.length?(q||chosen||group.value!=='all'?matches.length+' 个动作':''):'没有匹配动作';
  list.replaceChildren();
  const counts=new Map();
  for(const r of plan.items)counts.set(r.id,(counts.get(r.id)||0)+1);
  const categories=chosen?[chosen]:catalog.bodyOrder;
  for(const category of categories){
    const members=matches.filter(x=>chosen||x.primaryPart===category);
    if(!members.length)continue;
    if(!chosen)list.append(el('h3',catalog.bodyParts[category],'catalog-group'));
    for(const x of members){
      const row=el('div',undefined,'catalog-line');
      const detail=button('','catalog-item',()=>showInfo(defaults(x.id),true),x.name+' 动作要领');
      const thumb=thumbnail(x.id);if(thumb)detail.append(thumb);
      const words=el('span');words.append(el('strong',x.name),el('small',x.gear));detail.append(words);
      const add=button('＋','quick-add',()=>{
        if(addMove(defaults(x.id))){const n=(counts.get(x.id)||0)+1;counts.set(x.id,n);add.textContent='＋'+n;}
      },'加入'+x.name);
      if(counts.get(x.id))add.textContent='＋'+counts.get(x.id);
      row.append(detail,add);list.append(row);
    }
  }
}
$('exercise-search').oninput=renderLibrary;
group.onchange=part.onchange=$('bodyweight-only').onchange=renderLibrary;

function showInfo(row, canAdd){
  const x=spec(row); sourceMove=x; animated=false;
  $('info-title').textContent=x.name; $('info-cue').textContent=x.cue;
  $('info-purpose').textContent=x.purpose; $('info-gear').textContent=[x.gear,...x.muscles].join(' · ');
  $('info-add').hidden=!canAdd;
  const has=!!artwork[x.id];$('info-media').hidden=!has;
  if(has){$('info-image').src=artUrl(x.id);$('info-image').alt=artwork[x.id].alt;}
  else $('info-image').removeAttribute('src');
  $('play-demo').hidden=!artwork[x.id]?.animation;
  $('play-demo').textContent='播放图解';$('play-demo').setAttribute('aria-pressed','false');
  info.showModal();
}
$('play-demo').onclick=()=>{
  animated=!animated;$('info-image').src=artUrl(sourceMove.id,animated);
  $('play-demo').textContent=animated?'静态图解':'播放图解';$('play-demo').setAttribute('aria-pressed',String(animated));
};
info.addEventListener('close',()=>{$('info-image').removeAttribute('src');});
$('info-add').onclick=()=>{if(addMove(defaults(sourceMove.id))){info.close();renderLibrary();}};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
const custom=$('custom'), fields=$('custom-form').elements;
for(const [k,v] of Object.entries(units))fields.unit.add(new Option(v,k));
for(const [k,v] of Object.entries(catalog.dimensions))fields.focus.add(new Option(v,k));
$('add-custom').onclick=()=>{$('custom-form').reset();fields.focus.value='strength';custom.showModal();};
$('custom-form').onsubmit=e=>{
  e.preventDefault();const name=fields.customName.value.trim();
  if(!name){fields.customName.focus();return;}
  const unit=fields.unit.value;
  if(addMove({id:'custom',name,unit,focus:fields.focus.value,...(fields.part.value?{part:fields.part.value}:{}),sets:1,target:{reps:8,sec:30,min:5,km:1,m:20}[unit],kg:0,rest:60})){
    custom.close();showView('plan');$('plan-list').lastElementChild?.querySelector('input')?.focus();
  }
};

function recipe(){
  if(written)return writtenPlan($('coach-text').value);
  return makeRecipe(coach.querySelector('[name=goal]:checked').value,Number(coach.querySelector('[name=budget]:checked').value));
}
function drawCoach(){
  let result;
  try{result=recipe();}
  catch(error){$('coach-preview').replaceChildren();$('use-recipe').disabled=true;$('coach-note').textContent=$('coach-text').value?error.message:'';return;}
  $('use-recipe').disabled=false;
  const list=el('ol',undefined,'recipe-list');
  for(const r of result.items){const li=el('li');li.append(el('strong',spec(r).name),el('span',prescription(r)));list.append(li);}
  $('coach-preview').replaceChildren(list);
  $('coach-note').textContent='约 '+Math.max(1,Math.round(estimate(result.items)/60))+' 分钟';
  $('use-recipe').textContent=plan.items.length?'替换今日计划':'使用计划';
}
function coachMode(value){
  written=value;$('coach-goals').hidden=value;$('coach-text-field').hidden=!value;
  $('coach-guided').setAttribute('aria-pressed',String(!value));$('coach-written').setAttribute('aria-pressed',String(value));
  drawCoach();if(value)$('coach-text').focus();
}
$('open-coach').onclick=()=>{drawCoach();coach.showModal();};
$('coach-guided').onclick=()=>coachMode(false);$('coach-written').onclick=()=>coachMode(true);
coach.addEventListener('change',drawCoach);$('coach-text').oninput=drawCoach;
$('use-recipe').onclick=()=>{plan=recipe();changed();coach.close();showView('plan',true);};
runner.refresh();overview();
showView(plan.items.length || !$('resume-box').hidden?'plan':'library');
if(dirty)save();
