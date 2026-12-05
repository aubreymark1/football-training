import {allocateSides, partnerSet, sideSummary} from './set-sides.js';
export const units = {reps: '次', sec: '秒', min: '分钟', m: '米', km: '公里'};
export const limits = {reps: 2000, sec: 86400, min: 1440, m: 200000, km: 200};
export const regions = {upper: '上肢', lower: '下肢', core: '躯干'};
export const root = document.getElementById('studio');
async function loadCatalog() {
  try {
    const response = await fetch(root.dataset.catalog, {credentials:'same-origin'});
    if (!response.ok) throw new Error('Catalogue request failed');
    return await response.json();
  } catch (error) {
    const message = document.getElementById('save-state');
    message.textContent = '动作库暂未载入。';
    const retry = document.getElementById('retry-save');
    retry.hidden = false; retry.onclick = () => location.reload();
    throw error;
  }
}
export const catalog = await loadCatalog();
export const moves = Object.fromEntries(catalog.exercises.map(move => [move.id, move]));
export const artwork=Object.fromEntries(catalog.exercises.filter(move=>move.art).map(move=>[move.id,move.art]));
export function artUrl(id) {
  const url = new URL(root.dataset.art, location.href);
  const art=artwork[id];
  url.pathname += art.image;
  return url.href;
}
export const $ = id => document.getElementById(id);
export function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
export function spec(row) {
  if (row.id !== 'custom') {
    const ex=moves[row.id];
    return row.unit && ex.paces?.[row.unit] ? {...ex, unit:row.unit, pace:ex.paces[row.unit]} : ex;
  }
  return {name: row.name, unit: row.unit, focus: [row.focus], weighted: row.unit === 'reps', regions: [], parts:row.part?{[row.part]:2}:{},
    cue: '',
    pace: {reps: 3, sec: 1, min: 60, m: 0.4, km: 400}[row.unit]};
}
export function defaults(id) {
  const {sets, target, rest, assisted} = moves[id];
  const row={id, sets, target, rest, kg: 0, ...(assisted ? {assist_kg:0} : {})};
  if (moves[id].sideMode==='separate') {
    const perSide=Math.ceil(sets/2);
    allocateSides(row,perSide,perSide);
  }
  return row;
}
export const weightField = row => row.assist_kg === undefined ? 'kg' : 'assist_kg';
export function weightText(row, value) {
  return (weightField(row)==='assist_kg' ? '助力 ' : '') + value + ' kg';
}
export function prescription(row) {
  const load = weightField(row), weight = row[load];
  return sideSummary(row) + ' × ' + row.target + ' ' + units[spec(row).unit] +
    (load==='assist_kg' || weight>0 ? ' · ' + weightText(row,weight) : '') + (row.rest ? ' · 休 ' + row.rest + ' 秒' : '');
}
export function setDose(row, index) {
  return {target:row.target, [weightField(row)]:row[weightField(row)], rest:row.rest, ...row.per_set?.[index + 1]};
}
export function estimate(items) {
  let seconds = 0, lastRest = 0;
  for (const row of items) {
    const pace = spec(row).pace;
    for (let i = 0; i < row.sets; i++) {
      const dose = setDose(row, i);
      lastRest = partnerSet(row,i+1)>i+1 ? row.per_set?.[i+1]?.rest ?? 0 : dose.rest;
      seconds += dose.target * pace + lastRest;
    }
  }
  return seconds - lastRest;
}
export function configureTarget(input, unit) {
  input.min = input.step = unit === 'km' ? '0.001' : '1';
  input.max = limits[unit];
  input.inputMode = unit === 'km' ? 'decimal' : 'numeric';
}
export function localRead(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
export function localWrite(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}
export async function postData(url, fields) {
  const response = await fetch(url, {method: 'POST', credentials: 'same-origin',
    body: new URLSearchParams({csrf: root.dataset.csrf, ...fields})});
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('保存失败，请检查网络和登录状态后重试。');
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || '保存失败，请重试。');
    error.current = data.current;
    throw error;
  }
  return data;
}

// Short, explicit prescriptions can also be entered without a model service.
const aliases = {
  '卧推':'barbell-bench-press','背蹲':'barbell-back-squat','传统硬拉':'barbell-deadlift','杠铃硬拉':'barbell-deadlift','硬拉':'barbell-deadlift',
  '腿举':'leg-press','臀推':'hip-thrust','上斜卧推':'incline-dumbbell-press','农夫走':'farmers-carry',
  '慢跑':'easy-run','跑步':'easy-run','步行':'brisk-walk','走路':'brisk-walk','爬山':'hike','骑车':'cycle',
  '自行车':'cycle','攀岩':'climbing','平板支撑':'plank','引体':'pull-up','带球绕桩':'cone-dribble',
  '绕桩带球':'cone-dribble','热身':'dynamic-warmup','滑步':'lateral-shuffle','pull up':'pull-up',
  'pull-up':'pull-up','push-up':'push-up','squat':'squat','run':'easy-run','cycling':'cycle'
};
const names = [...catalog.exercises.flatMap(x=>[x.name,x.id,...(x.aliases || [])].map(name=>[name,x.id])), ...Object.entries(aliases)]
  .map(([name,id]) => [name.normalize('NFKC').toLowerCase(),id])
  .sort((a,b)=>b[0].length-a[0].length);

const searchNames = {'守门员':'门将','脚踝':'足踝','有氧':'耐力','心肺':'耐力','冲刺跑':'加速','冲刺':'加速','灵敏':'变向','灵活性':'活动度'};
const normalizeSearch = text => text.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');
export const familyOf = new Map();
for (const families of Object.values(catalog.families)) {
  for (const [family, ids] of Object.entries(families)) {
    for (const id of ids) familyOf.set(id,family);
  }
}
const searchIndex = new Map(catalog.exercises.map(move => {
  const labels = [move.name,move.id,...(move.aliases || []),...Object.keys(aliases).filter(name=>aliases[name]===move.id)].map(normalizeSearch);
  const tags = [move.gear, familyOf.get(move.id), catalog.groups[move.group], ...move.muscles,
    ...Object.keys(move.parts).map(key=>catalog.bodyParts[key]), ...move.regions.map(key=>regions[key]),
    ...move.focus.map(key=>catalog.dimensions[key]), ...move.equipment.map(key=>catalog.equipment[key].label)];
  const fields = [...labels,...tags.map(normalizeSearch)].join('\n');
  return [move.id,{labels,fields,all:fields+'\n'+normalizeSearch(move.cue)+'\n'+normalizeSearch(move.purpose)}];
}));
export function searchRanker(query) {
  const compact = normalizeSearch(query);
  const terms = query.normalize('NFKC').trim().split(/\s+/).map(normalizeSearch).filter(Boolean);
  if (!terms.length) return () => Infinity;
  function contains(field,term) {
    return field.includes(term) || field.includes(term.replace(/守门员|脚踝|有氧|心肺|冲刺跑?|灵敏|灵活性/g,word=>searchNames[word]));
  }
  return move => {
    const {labels,fields,all} = searchIndex.get(move.id);
    if (labels[0]===compact) return 0;
    if (labels.includes(compact)) return 1;
    if (terms.every(term=>labels.some(label=>contains(label,term)))) return 2;
    if (terms.every(term=>contains(fields,term))) return 3;
    return terms.every(term=>contains(all,term)) ? 4 : Infinity;
  };
}

export function writtenPlan(text) {
  const lines=text.trim().split(/[\n；;]/).map(x=>x.trim()).filter(Boolean);
  if(!lines.length)throw new Error('可以输入「引体向上 共40次 分4组 休息90秒」。');
  if(lines.length>40)throw new Error('最多录入 40 个动作。');
  const items=lines.map((line,index)=>{
    let words=line.normalize('NFKC').toLowerCase();
    const fail=message=>{throw new Error('第 '+(index+1)+' 行 · '+message);};
    const found=names.find(([name])=>words.includes(name));
    if(!found)fail('没有识别出动作，请使用动作库中的名称。');
    const [name,id]=found, ex=moves[id], row=defaults(id);
    words=words.replace(name,'');
    const perSide=/每侧|左右各|两侧各/.test(words);
    words=words.replace(/每侧|左右各|两侧各/g,'');
    delete row.sides;
    const rest=words.match(/(?:组间休息|组后休息|休息|组间歇|rest)\s*(\d+)\s*(分钟|分|秒钟|秒|s|min)?/);
    if(rest){row.rest=Number(rest[1])*(/分|min/.test(rest[2]||'')?60:1);words=words.replace(rest[0],'');}
    const weight=words.match(/(助力|配重|负重)?\s*(\d+(?:\.\d+)?)\s*(kg|公斤|千克)/);
    if(weight){
      if (weight[1]==='助力' && !ex.assisted) fail('此动作没有可记录的器械助力。');
      if (weight[1]==='负重' && ex.assisted) fail('请用「助力」填写辅助器械的配重。');
      row[weightField(row)]=Number(weight[2]);words=words.replace(weight[0],'');
    }
    const splitTotal=/分(?:成)?\s*\d+\s*组/.test(words);
    const sets=words.match(/(?:分成|分|做)?\s*(\d+)\s*(?:组|sets?)/);
    if(sets){row.sets=Number(sets[1]);words=words.replace(sets[0],'');}
    const dose=words.match(/(总共|共计|一共|总计|合计|共|每组)?\s*(\d+(?:\.\d+)?)\s*(公里|千米|分钟|秒钟|次|下|秒|米|分|km|min|reps?|m|s)/);
    if(dose){
      const map={次:'reps',下:'reps',rep:'reps',reps:'reps',秒:'sec',秒钟:'sec',s:'sec',分:'min',分钟:'min',min:'min',米:'m',m:'m',公里:'km',千米:'km',km:'km'};
      let unit=map[dose[3]], amount=Number(dose[2]);
      if(unit==='min'&&ex.unit==='sec'){unit='sec';amount*=60;}
      else if(unit==='m' && (ex.unit==='km'||ex.paces?.km)){unit='km';amount/=1000;}
      if(unit!==ex.unit&&!ex.paces?.[unit])fail('此动作用「'+units[ex.unit]+'」计量。');
      if(unit!==ex.unit)row.unit=unit;
      if(!sets)row.sets=1;
      if((dose[1] || splitTotal) && dose[1]!=='每组')amount/=row.sets;
      if(!Number.isFinite(amount)||amount<=0||amount>limits[unit]||(unit!=='km'&&!Number.isInteger(amount)))fail('总量需要能平分到各组，或直接填写每组目标。');
      row.target=amount;words=words.replace(dose[0],'');
    }
    if(!dose&&!sets)fail('请写明本次的次数、组数、时长或距离。');
    if(row.sets<1||row.sets>50||row.rest>900||row[weightField(row)]>1000)fail('请检查组数、重量或休息时间。');
    if(perSide)allocateSides(row,row.sets,row.sets);
    else if(ex.sideMode==='separate' && row.sets>1)allocateSides(row,Math.ceil(row.sets/2),Math.floor(row.sets/2));
    if(words.replace(/每组|负重|组间|目标|做|练|×|[x*,，。:\s]/g,'').length)fail('有未识别的内容，请每行写一个动作，并注明单位。');
    return row;
  });
  return {title:items.length===1?spec(items[0]).name:'我的组合训练',items};
}
