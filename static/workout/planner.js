import {root, $, el, catalog, regions, units, artwork, artUrl, moves, defaults, spec, prescription,
  estimate, configureTarget, localRead, localWrite, postData, makeRecipe, writtenPlan, matchesSearch} from './moves.js';
import {setupRunner} from './runner.js';

const server = JSON.parse($('plan-data').textContent);
const draftKey = 'lu:workout:draft:' + root.dataset.user;
let plan = {title: server.title, items: server.items};
let revision = server.revision, dirty = false, sending = false, timer, conflict = null;
const saved = localRead(draftKey);
if (saved?.plan && Number.isInteger(saved.revision)) {
  plan = saved.plan; revision = saved.revision; dirty = true;
  if (revision !== server.revision) conflict = server;
}
const runner = setupRunner();
const edit = $('editor'), editForm = $('edit-form'), library = $('library'), coach = $('coach');
let selected = 'all', editing = null, editIndex = -1, animated = false;
function setSave(text, retry = false) {
  $('save-state').textContent = text;
  $('retry-save').hidden = !retry;
  $('reload-plan').hidden = !conflict;
}
function changed() {
  dirty = true;
  localWrite(draftKey, {revision, plan});
  setSave('正在保存…');
  clearTimeout(timer);
  timer = setTimeout(save, 160);
}
async function save() {
  if (conflict) { setSave('另一处已更新计划，本机草稿仍在。'); return; }
  if (!dirty || sending) return;
  sending = true;
  const snapshot = JSON.stringify(plan);
  try {
    const data = await postData(root.dataset.plan, {revision, payload: snapshot});
    revision = data.revision;
    dirty = JSON.stringify(plan) !== snapshot;
    localWrite(draftKey, dirty ? {revision, plan} : null);
    setSave(dirty ? '正在保存…' : '已保存至账号');
  } catch (err) {
    conflict = err.current || null;
    setSave(err.message, !conflict);
    return;
  } finally { sending = false; }
  if (dirty) save();
}
$('reload-plan').onclick = () => {
  if (!conflict || !confirm('读取账号中的最新安排并替换本机草稿？')) return;
  plan = {title: conflict.title, items: conflict.items}; revision = conflict.revision;
  conflict = null; dirty = false; localWrite(draftKey, null); setSave('已读取账号计划'); draw();
};
$('retry-save').onclick = save;
addEventListener('online', save);
addEventListener('pagehide', () => { if (dirty) localWrite(draftKey, {revision, plan}); });
function swap(from, to) {
  const rows = plan.items; [rows[from], rows[to]] = [rows[to], rows[from]];
  changed(); draw();
  $('plan-list').children[to]?.querySelector('.row-edit')?.focus();
}
function action(label, className, fn) {
  const b = el('button', label, className); b.type = 'button'; b.onclick = fn; return b;
}
function draw() {
  const has = plan.items.length > 0;
  $('plan-empty').hidden = has; $('plan-filled').hidden = !has;
  $('plan-name').value = plan.title;
  const list = $('plan-list'); list.replaceChildren();
  plan.items.forEach((r, i) => {
    const li = el('li'), entry = spec(r);
    const b = action('', 'row-edit', () => openEditor(r, i));
    const art = artwork[r.id];
    if (art) { const img = el('img'); img.src = artUrl(r.id); img.alt = ''; b.append(img); }
    const words = el('span'); words.append(el('strong', entry.name), el('small', prescription(r))); b.append(words);
    const order = el('div', undefined, 'order-tools');
    for (const [n, label, char] of [[i-1,'上移','↑'],[i+1,'下移','↓']]) {
      const step = action(char, '', () => swap(i,n)); step.disabled = n<0 || n>=plan.items.length;
      step.setAttribute('aria-label', label + entry.name); order.append(step);
    }
    li.append(b,order); list.append(li);
  });
  const score = Object.fromEntries(Object.keys(catalog.dimensions).map(k=>[k,0])), used = new Set();
  plan.items.forEach(r => {const x=spec(r); x.focus.forEach((k,i)=>score[k]+=r.sets*(i ? 1 : 2)); x.regions.forEach(k=>used.add(k));});
  const max = Math.max(1,...Object.values(score));
  const bars=$('focus-bars'); bars.replaceChildren();
  for (const [k,v] of Object.entries(catalog.dimensions)) {
    const row=el('div'), track=el('b'), bar=el('i'); bar.style.width=score[k]*100/max+'%';
    track.append(bar); row.append(el('span',v),track,el('small',String(score[k]))); bars.append(row);
  }
  const missing=Object.keys(regions).filter(k=>!used.has(k)).map(k=>regions[k]);
  $('estimate').textContent = has ? '约 ' + Math.max(1,Math.round(estimate(plan.items)/60)) + ' 分钟' : '';
  $('body-mix').textContent = !has ? '加入动作后，查看训练覆盖了哪些方向。' :
    (missing.length ? '想兼顾全身，还可以加入' + missing.join('、') + '动作。' : '这套安排已覆盖上肢、下肢和躯干。') + ' 每组主方向记 2、次方向记 1。';
  runner.refresh();
}
$('plan-name').onchange = e => {plan.title=e.target.value.trim() || '我的训练'; e.target.value=plan.title; changed();};
$('start').onclick = () => { save(); runner.start(plan); };
$('resume').onclick = runner.open;

for (const b of document.querySelectorAll('[data-open]')) b.onclick = () => {
  if (b.dataset.open === 'library') { $('library-status').textContent=''; drawLibrary(); library.showModal(); }
  else { drawCoach(); coach.showModal(); }
};
for (const b of document.querySelectorAll('[data-close]')) b.onclick=()=>b.closest('dialog').close();
for (const b of document.querySelectorAll('[data-exercise]')) b.onclick=()=>openEditor(defaults(b.dataset.exercise));
const filters=$('filters');
for (const [id, name] of Object.entries({all:'全部', ...catalog.groups})) {
  const b=action(name, '', () => {selected=id; drawLibrary();}); b.dataset.filter=id; filters.append(b);
}
function drawLibrary() {
  for (const b of filters.children) b.setAttribute('aria-pressed',String(b.dataset.filter===selected));
  const q=$('exercise-search').value.trim();
  const matches=catalog.exercises.filter(x=>(selected==='all'||x.group===selected) &&
    (!$('bodyweight-only').checked || x.gear.includes('徒手')) &&
    (!$('illustrated-only').checked || artwork[x.id]) && matchesSearch(x,q));
  $('library-count').textContent=matches.length ? matches.length+' 个动作' : '没有找到匹配动作，可换个关键词或自定义。';
  const list=$('library-list'); list.replaceChildren();
  for (const x of matches) {
    const line=el('div', undefined, 'catalog-line');
    const b=action('', 'catalog-item', ()=>openEditor(defaults(x.id)));
    if (artwork[x.id]) {
      const img=el('img'); img.alt=''; img.loading='lazy'; img.src=artUrl(x.id); b.append(img);
    }
    const copy=el('span'); copy.append(el('strong',x.name),el('small',catalog.groups[x.group]+' · '+x.gear));
    const dose=el('span',x.sets+' × '+x.target+' '+units[x.unit], 'catalog-dose');
    const quick=action('＋', 'quick-add', ()=>{if(appendMove(defaults(x.id))){changed();draw();}});
    quick.setAttribute('aria-label','按默认组数加入'+x.name); quick.title='按默认组数加入';
    b.append(copy,dose); line.append(b,quick); list.append(line);
  }
}
function appendMove(row) {
  if(plan.items.length>=40){
    const feedback=edit.open ? $('edit-total') : $('library-status');
    feedback.textContent='每份计划最多 40 个动作'; return false;
  }
  plan.items.push(row);
  $('library-status').textContent='已加入'+spec(row).name+' · 计划共 '+plan.items.length+' 项';
  return true;
}
$('exercise-search').oninput=drawLibrary;
$('bodyweight-only').onchange=$('illustrated-only').onchange=drawLibrary;
const f=editForm.elements;
for (const [k,v] of Object.entries(units)) f.unit.add(new Option(v,k));
for (const [k,v] of Object.entries(catalog.dimensions)) f.focus.add(new Option(v,k));
$('add-custom').onclick=()=>openEditor({id:'custom',name:'',unit:'reps',focus:'strength',sets:3,target:8,kg:0,rest:60});
function showArt(id) {
  const art=artwork[id]; animated=false; $('edit-media').hidden=!art;
  $('play-demo').textContent='播放动作示意'; $('play-demo').setAttribute('aria-pressed','false');
  if (!art) { $('edit-img').removeAttribute('src'); return; }
  $('edit-img').src=artUrl(id); $('edit-img').alt=spec(editing).name+'起始与完成姿势';
}
$('play-demo').onclick=()=>{
  animated=!animated; $('edit-img').src=artUrl(editing.id, animated?'gif':'webp');
  $('play-demo').textContent=animated?'停在图解':'播放动作示意'; $('play-demo').setAttribute('aria-pressed',String(animated));
};
edit.addEventListener('close',()=>{if(animated){animated=false;$('edit-img').removeAttribute('src');}});
function editUnit() {
  const custom=editing.id==='custom', unit=custom ? f.unit.value : f.measure.value || spec(editing).unit;
  $('target-label').textContent='每组目标（'+units[unit]+'）'; configureTarget(f.target,unit);
  $('weight-field').hidden=!(custom ? unit==='reps' : spec(editing).weighted);
  f.kg.disabled=$('weight-field').hidden; if(f.kg.disabled)f.kg.value=0;
  const total=Number(f.sets.value)*Number(f.target.value);
  $('edit-total').textContent=Number.isFinite(total)&&total>0?'共 '+Number(total.toFixed(3))+' '+units[unit]:'';
}
function openEditor(row, index=-1) {
  editing={...row}; editIndex=index; const x=spec(row), custom=row.id==='custom';
  $('editor-title').textContent=custom?'自定义动作':x.name;
  $('edit-cue').textContent=custom?'':x.cue; $('edit-purpose').textContent=custom?'':x.purpose+' · '+x.gear;
  const muscleTags=$('edit-muscles'); muscleTags.replaceChildren();
  if(!custom) x.muscles.forEach(m=>muscleTags.append(el('span',m)));
  $('custom-fields').hidden=!custom; f.customName.required=custom;
  f.customName.value=custom?row.name:''; f.unit.value=x.unit; f.focus.value=x.focus[0];
  f.measure.replaceChildren();
  const paces=moves[row.id]?.paces;
  $('measure-field').hidden=!paces;
  if(paces) {
    for(const k of Object.keys(paces))f.measure.add(new Option(units[k],k));
    f.measure.value=x.unit; f.measure.dataset.previous=x.unit;
  }
  for(const k of ['sets','target','rest','kg'])f[k].value=row[k];
  $('remove-exercise').hidden=index===-1;
  $('edit-submit').textContent=index===-1?'加入计划':'保存修改';
  showArt(row.id); editUnit(); edit.showModal();
}
f.measure.addEventListener('change',()=>{
  const paces=moves[editing.id]?.paces;
  if(!paces)return;
  const value=Number(f.target.value)*paces[f.measure.dataset.previous]/paces[f.measure.value];
  f.target.value=f.measure.value==='km' ? Math.max(.1,Math.round(value*10)/10) : Math.max(1,Math.round(value));
  f.measure.dataset.previous=f.measure.value; editUnit();
});
editForm.addEventListener('input', editUnit);
$('remove-exercise').onclick=()=>{plan.items.splice(editIndex,1); changed(); draw(); edit.close();};
editForm.onsubmit=e=>{
  e.preventDefault();
  const row={id:editing.id};
  for(const k of ['sets','target','rest','kg'])row[k]=Number(f[k].value)||0;
  if(f.measure.value && f.measure.value!==moves[row.id]?.unit)row.unit=f.measure.value;
  if(row.id==='custom'){
    const name=f.customName.value.trim();
    if(!name){f.customName.focus();return;}
    Object.assign(row,{name,unit:f.unit.value,focus:f.focus.value});
  }
  if(editIndex===-1) {
    if(!appendMove(row))return;
  } else plan.items[editIndex]=row;
  changed(); draw(); edit.close();
};
let written=false;
function setCoachMode(value) {
  written=value; $('coach-goals').hidden=value; $('coach-text-field').hidden=!value;
  $('coach-guided').setAttribute('aria-pressed',String(!value));
  $('coach-written').setAttribute('aria-pressed',String(value));
  drawCoach(); if(value)$('coach-text').focus();
}
$('coach-guided').onclick=()=>setCoachMode(false);
$('coach-written').onclick=()=>setCoachMode(true);
$('coach-text').oninput=drawCoach;
function currentRecipe() {
  if(written)return writtenPlan($('coach-text').value);
  return makeRecipe(coach.querySelector('[name=goal]:checked').value,Number(coach.querySelector('[name=budget]:checked').value));
}
function drawCoach() {
  let recipe;
  try {recipe=currentRecipe();}
  catch(err){$('coach-preview').replaceChildren();$('coach-note').textContent=err.message;$('use-recipe').disabled=true;return;}
  $('use-recipe').disabled=false;
  const list=el('ol',undefined,'recipe-list');
  for(const r of recipe.items){const li=el('li'); li.append(el('strong',spec(r).name),el('span',prescription(r)));list.append(li);}
  $('coach-preview').replaceChildren(list);
  $('coach-note').textContent='预计 '+Math.round(estimate(recipe.items)/60)+' 分钟，含组后休息。'+
    (plan.items.length?'使用后会替换今日计划，已完成的手记会保留。':'使用后可以调整每一项。');
}
coach.addEventListener('change',drawCoach);
$('use-recipe').onclick=()=>{plan=currentRecipe(); changed(); draw(); coach.close(); $('start').focus();};
draw();
if(dirty)save(); else setSave(server.revision?'已保存至账号':'');
