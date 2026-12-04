import {el, moves, units, limits, spec, setDose, configureTarget, weightField} from './moves.js';
import {allocateSides, partnerSet, setLabel, setPosition, sideCount, sideName} from './set-sides.js';

const labels = {sets:'组数', target:'每组', kg:'负重 kg', rest:'休息 秒'};
const picks = {
  sets:[1,2,3,4,5,6], kg:[0,2.5,5,10,20,40,60], rest:[0,15,30,45,60,90,120,180],
  reps:[5,6,8,10,12,15,20], sec:[15,20,30,45,60,90], min:[1,3,5,10,15,20,30],
  m:[5,10,15,20,30,50,100], km:[0.5,1,2,3,5,10]
};
let openPicks;
document.addEventListener('click', event => {
  if (openPicks && event.target!==openPicks.input && !openPicks.presets.contains(event.target)) openPicks.close();
});
document.addEventListener('keydown', event => {
  if (event.key==='Escape' && openPicks) openPicks.close();
});
function cleanOverrides(row) {
  for (const [index, fields] of Object.entries(row.per_set || {})) {
    for (const name of Object.keys(fields)) if (fields[name]===row[name] && !(name==='rest' && row.sides)) delete fields[name];
    if (+index>row.sets || !Object.keys(fields).length) delete row.per_set[index];
  }
  if (!Object.keys(row.per_set || {}).length) delete row.per_set;
}

export function buildSetEditor(row, onChange) {
  const box=el('div',undefined,'dose-editor'), grid=el('div',undefined,'dose-grid');
  const presets=el('div',undefined,'dose-presets');
  const feedback=el('p',undefined,'studio-note field-error');
  feedback.setAttribute('role','status');
  const details=el('details',undefined,'set-details'), summary=el('summary','逐组设置');
  const lines=el('div',undefined,'set-lines');
  const unit=()=>spec(row).unit;
  const load=weightField(row);
  presets.hidden=true;
  function clearPicks() {
    if(openPicks?.presets===presets) openPicks=null;
    presets.replaceChildren(); presets.hidden=true;
  }
  function showPicks(input, key, commit) {
    openPicks?.close();
    openPicks={input,presets,close:clearPicks};
    const type=key==='target'?unit():key;
    const suffix=key==='target'?units[unit()]:{sets:'组',rest:'秒',kg:'kg'}[key];
    presets.replaceChildren();
    presets.setAttribute('aria-label',input.getAttribute('aria-label')+'常用值');
    for (const value of picks[type]) {
      const button=el('button',value+' '+suffix); button.type='button';
      button.setAttribute('aria-label','选 '+value+' '+suffix);
      button.onpointerdown=e=>e.preventDefault();
      button.onclick=()=>{input.value=value; commit(); clearPicks();};
      presets.append(button);
    }
    input.closest('.dose-grid').after(presets);
    presets.hidden=false;
  }
  function changeUnit(next) {
    const old=unit(), exercise=moves[row.id];
    if (old===next) return;
    const convert=value=>{
      const raw=value*exercise.paces[old]/exercise.paces[next];
      return Math.min(limits[next],next==='km'?Math.max(.001,Math.round(raw*1000)/1000):Math.max(1,Math.round(raw)));
    };
    const countOrTime=old==='reps' || next==='reps';
    row.target=countOrTime?(next==='reps'?exercise.target:1):convert(row.target);
    for (const fields of Object.values(row.per_set || {})) {
      if (countOrTime) delete fields.target;
      else if (fields.target!==undefined) fields.target=convert(fields.target);
    }
    if (next===exercise.unit) delete row.unit; else row.unit=next;
    cleanOverrides(row); clearPicks(); buildBase(); if(details.open)buildSets(); onChange();
  }
  function numberField(key, index=null) {
    const base=index===null, field=el('label',undefined,'number-field');
    const property=key==='kg'?load:key;
    const display=key==='target'?units[unit()]+'/组':property==='assist_kg'?'助力 kg':
      base && key==='rest' && row.sides?'轮后休息 秒':labels[key];
    const caption=el('span',!base && key==='target'?units[unit()]:display);
    const name=spec(row).name+(base?'':' '+setLabel(row,index+1))+' '+display;
    const input=el('input');
    input.type='number'; input.required=true; input.setAttribute('aria-label',name);
    if(key==='target') configureTarget(input,unit());
    else {
      input.min=key==='sets'?1:0; input.max={sets:50,kg:1000,rest:900}[key];
      input.step=key==='kg'?'0.001':'1'; input.inputMode=key==='kg'?'decimal':'numeric';
    }
    const getValue=()=>{
      if(base)return row[property];
      if(key==='rest' && partnerSet(row,index+1)>index+1) return row.per_set?.[index+1]?.rest ?? 0;
      return setDose(row,index)[property];
    };
    input.value=getValue();
    let originalOverrides;
    function commit() {
      if(!input.value || !input.validity.valid) return;
      feedback.textContent='';
      input.removeAttribute('aria-invalid');
      const value=Number(input.value);
      if(value===getValue())return;
      if(base) {
        if(originalOverrides!==undefined) row.per_set=JSON.parse(originalOverrides);
        row[property]=value;
      }
      else {
        row.per_set ||= {};
        (row.per_set[index+1] ||= {})[property]=value;
      }
      cleanOverrides(row);
      if(base && details.open)buildSets();
      updateSummary(); onChange();
    }
    input.onfocus=()=>{
      originalOverrides=base?JSON.stringify(row.per_set||{}):undefined;
      showPicks(input,key,commit);input.select();
    };
    input.oninput=commit;
    input.onchange=commit;
    input.onblur=()=>{
      if(!input.value || !input.validity.valid){
        const range=input.min+'–'+input.max+(input.step==='1'?' 的整数':'');
        feedback.textContent=display+'须为 '+range+'，已保留 '+getValue()+'。';
        input.value=getValue();
      } else commit();
      originalOverrides=undefined;
    };
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur();clearPicks();}};
    if(base && key==='target' && moves[row.id]?.paces) {
      const group=el('div',undefined,'number-field'), choices=el('div',undefined,'unit-choices');
      choices.setAttribute('role','group');choices.setAttribute('aria-label',spec(row).name+' 每组计量单位');
      for(const key of Object.keys(moves[row.id].paces)) {
        const option=el('button',units[key]);option.type='button';option.dataset.unit=key;
        option.setAttribute('aria-pressed',String(key===unit()));
        option.onclick=()=>{changeUnit(key);grid.querySelector('[data-unit="'+key+'"]')?.focus();};
        choices.append(option);
      }
      group.append(choices,input); return group;
    }
    field.append(caption,input); return field;
  }
  function sideFields() {
    const pair=el('div',undefined,'side-counts');
    for (const side of ['left','right']) {
      const label=el('label',undefined,'number-field'), input=el('input');
      label.append(el('span',sideName[side]+'组数'),input);
      input.type='number';input.min=0;input.max=50;input.step=1;input.required=true;input.inputMode='numeric';
      input.setAttribute('aria-label',spec(row).name+' '+sideName[side]+'组数');
      input.value=sideCount(row,side);
      input.onchange=()=>{
        const other=sideCount(row,side==='left'?'right':'left'), n=input.valueAsNumber;
        if (!input.validity.valid || !allocateSides(row,side==='left'?n:other,side==='right'?n:other)) {
          input.value=sideCount(row,side);feedback.textContent='每侧可填 0–50 组，两侧合计至少一组。';return;
        }
        feedback.textContent=''; if(details.open)buildSets();updateSummary();onChange();
      };
      pair.append(label);
    }
    return pair;
  }
  function buildBase(){
    grid.classList.toggle('has-sides',!!row.sides);
    grid.replaceChildren(row.sides?sideFields():numberField('sets'),...['target','kg','rest'].map(key=>numberField(key)));
    box.querySelector('.choose-foot')?.remove();
    if(spec(row).sideMode==='optional' && !row.sides){
      const choice=el('div',undefined,'choose-foot filter-buttons');
      for(const side of ['left','right']){
        const b=el('button','只练'+sideName[side]);b.type='button';
        b.onclick=()=>{
          allocateSides(row,side==='left'?row.sets:0,side==='right'?row.sets:0);
          buildBase();if(details.open)buildSets();onChange();
        };
        choice.append(b);
      }
      box.prepend(choice);
    }
  }
  function buildSets(){
    lines.replaceChildren();
    const mode=el('label',undefined,'side-mode'), check=el('input'); check.type='checkbox';check.checked=!!row.sides;
    mode.append(check,' 分左右记录');lines.append(mode);
    check.onchange=()=>{
      if(check.checked)allocateSides(row,Math.ceil(row.sets/2),Math.floor(row.sets/2));
      else if(row.sets<=50)delete row.sides;
      else {check.checked=true;feedback.textContent='合计记录最多 50 组，请先调整组数。';return;}
      feedback.textContent='';buildBase();buildSets();updateSummary();onChange();
    };
    for(let index=0;index<row.sets;index++){
      const line=el('div',undefined,'dose-grid per-set-line');
      const side=row.sides?.[index];
      line.append(el('span',side?sideName[side][0]+setPosition(row,index+1):String(index+1).padStart(2,'0'),'set-index'));
      for(const key of ['target','kg','rest'])line.append(numberField(key,index));
      lines.append(line);
    }
  }
  function updateSummary() {summary.textContent=row.per_set?'逐组设置 · 已自定义':!row.sides && spec(row).sideMode==='alternating'?'逐组设置 · 左右交替合计':'逐组设置';}
  details.append(summary,lines);
  details.ontoggle=()=>{clearPicks();if(details.open)buildSets();else lines.replaceChildren();};
  box.addEventListener('keyup',e=>{
    if(e.key==='Tab' && openPicks?.presets===presets && !presets.contains(e.target) && e.target!==openPicks.input)clearPicks();
  });
  buildBase(); updateSummary(); box.append(grid,presets,feedback,details);
  return box;
}
