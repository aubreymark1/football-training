export const units = {reps: '次', sec: '秒', min: '分钟', m: '米', km: '公里'};
export const limits = {reps: 2000, sec: 86400, min: 1440, m: 200000, km: 200};
export const regions = {upper: '上肢', lower: '下肢', core: '躯干'};
export const artwork = {
  squat: 'squat', 'pull-up': 'pull-up', 'cone-dribble': 'dribble', acceleration: 'accelerate',
  'push-up': 'push-up', 'reverse-lunge': 'reverse-lunge', 'glute-bridge': 'glute-bridge',
  'kettlebell-hinge': 'kettlebell-hinge', 'lateral-shuffle': 'lateral-shuffle', 'wall-pass': 'wall-pass',
  hike: 'hike', cycle: 'cycle', 'easy-run': 'jog', 'brisk-walk': 'walk', climbing: 'boulder'
};
export const catalog = JSON.parse(document.getElementById('catalog-data').textContent);
export const moves = Object.fromEntries(catalog.exercises.map(move => [move.id, move]));
export const root = document.getElementById('studio');
export function artUrl(id, format = 'webp') {
  const url = new URL(root.dataset.art, location.href);
  url.pathname += artwork[id] + '.' + format;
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
  return {name: row.name, unit: row.unit, focus: [row.focus], weighted: row.unit === 'reps', regions: [],
    cue: '',
    pace: {reps: 3, sec: 1, min: 60, m: 0.4, km: 400}[row.unit]};
}
export function defaults(id) {
  const {sets, target, rest} = moves[id];
  return {id, sets, target, rest, kg: 0};
}
export function prescription(row) {
  return row.sets + ' 组 × ' + row.target + ' ' + units[spec(row).unit] +
    (row.kg ? ' · ' + row.kg + ' kg' : '') + (row.rest ? ' · 休 ' + row.rest + ' 秒' : '');
}
export function setDose(row, index) {
  return {target: row.target, kg: row.kg, rest: row.rest, ...row.per_set?.[index + 1]};
}
export function estimate(items) {
  let seconds = 0, lastRest = 0;
  for (const row of items) {
    const pace = spec(row).pace;
    for (let i = 0; i < row.sets; i++) {
      const dose = setDose(row, i);
      seconds += dose.target * pace + dose.rest;
      lastRest = dose.rest;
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

const recipes = {
  hybrid: ['球场混合训练', ['dynamic-warmup','push-up','lateral-shuffle','glute-bridge','dribble-sprint','cooldown-walk']],
  strength: ['全身力量训练', ['dynamic-warmup','squat','push-up','reverse-lunge','dead-bug','cooldown-walk']],
  ball: ['球感与传接训练', ['dynamic-warmup','inside-touches','wall-pass','cone-dribble','scan-receive','cooldown-walk']],
  outdoor: ['户外耐力训练', ['brisk-walk','easy-run','cooldown-walk']]
};
export function makeRecipe(goal, minutes) {
  const [title, ids] = recipes[goal];
  const budget = minutes * 60;
  const items = ids.map(id => ({...defaults(id), sets: 1}));
  items[0].target = minutes === 15 ? 3 : 5;
  items.at(-1).target = minutes === 15 ? 2 : 3;
  if (goal === 'outdoor') {
    items[1].target = Math.max(1, Math.floor((budget - estimate(items) + items[1].target * 60) / 60));
  } else {
    const body = items.slice(1,-1);
    while (true) {
      let increased = false;
      for (const row of body) {
        const cost = row.target * spec(row).pace + row.rest;
        if (row.sets < Math.min(6, defaults(row.id).sets + 2) && estimate(items) + cost <= budget) {
          row.sets += 1;
          increased = true;
        }
      }
      if (!increased) break;
    }
    const room = Math.floor((budget - estimate(items)) / 60);
    if (room >= 4) items.splice(-1, 0, {...defaults('easy-run'), sets: 1, target: room, rest: 0});
  }
  return {title, items};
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
const names = [...catalog.exercises.flatMap(x=>[[x.name,x.id],[x.id,x.id]]), ...Object.entries(aliases)]
  .sort((a,b)=>b[0].length-a[0].length);

export function matchesSearch(move, query) {
  const normalize = text => text.toLowerCase().replace(/[\s_-]+/g, '');
  const needle = normalize(query);
  const words = [move.name, move.id, move.gear, catalog.groups[move.group], ...move.muscles,
    ...move.regions.map(key => regions[key]), ...move.focus.map(key => catalog.dimensions[key]),
    ...Object.keys(aliases).filter(name => aliases[name] === move.id)];
  return words.some(word => normalize(word).includes(needle));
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
    const rest=words.match(/(?:组间休息|组后休息|休息|组间歇|rest)\s*(\d+)\s*(分钟|分|秒钟|秒|s|min)?/);
    if(rest){row.rest=Number(rest[1])*(/分|min/.test(rest[2]||'')?60:1);words=words.replace(rest[0],'');}
    const weight=words.match(/(\d+(?:\.\d+)?)\s*(kg|公斤|千克)/);
    if(weight){row.kg=Number(weight[1]);words=words.replace(weight[0],'');}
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
    if(row.sets<1||row.sets>50||row.rest>900||row.kg>1000)fail('请检查组数、重量或休息时间。');
    if(words.replace(/每组|负重|组间|目标|做|练|×|[x*,，。:\s]/g,'').length)fail('有未识别的内容，请每行写一个动作，并注明单位。');
    return row;
  });
  return {title:items.length===1?spec(items[0]).name:'我的组合训练',items};
}
