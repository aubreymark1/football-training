const messages = document.getElementById('messages');
const chat = document.getElementById('chat');
const assistantScroll = document.getElementById('assistant-scroll');
const assistantView = document.getElementById('assistant-view');
const trainingView = document.getElementById('training-view');
const dayNames = [...'一二三四五六日'];
const goals = {tech:'接球转身',endurance:'足球耐力',speed:'短距启动',strength:'下肢力量'};
const refs = {
  skill: ['FIFA 训练中心 · 接球转身和接球前观察','https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/build-and-progress/passing-activation-playing-and-receiving-in-between-opponents.php'],
  endurance: ['Helgerud 等 · 足球运动员的耐力训练试验','https://pubmed.ncbi.nlm.nih.gov/11689745/'],
  speed: ['Gil 等 · 足球运动员的短距冲刺训练试验','https://pubmed.ncbi.nlm.nih.gov/29334309/'],
  strength: ['ACSM · 健康成年人抗阻训练立场文件','https://doi.org/10.1249/MSS.0000000000003897'],
  recovery: ['Thomas 等 · 足球赛后的疲劳与恢复研究','https://pubmed.ncbi.nlm.nih.gov/29118716/'],
  load: ['Impellizzeri 等 · 球员的整节课主观用力估算','https://pubmed.ncbi.nlm.nih.gov/15179175/'],
  food: ['UEFA · 足球比赛日营养专家共识','https://bjsm.bmj.com/content/bjsports/55/8/416.full.pdf'],
  concussion: ['FIFA 与 WHO · 识别并处理疑似脑震荡','https://inside.fifa.com/campaigns/concussion'],
};
function newCoachState() {return {plan:null,records:[],food:{time:'',restrictions:''},waiting:''};}
let state=newCoachState();
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayNumber = name => dayNames.indexOf(name === '天' ? '日' : name);
const urlLink = key => `<a href="${refs[key][1]}" target="_blank" rel="noreferrer">${refs[key][0]}</a>`;
function source(text, keys, label = '查看依据') {
  return `<details class="source"><summary>${label}</summary><p>${text}</p><ul>${keys.map(k=>`<li>${urlLink(k)}</li>`).join('')}</ul></details>`;
}
function card(title, body) {
  return `<section class="card"><h2>${title}</h2>${body}</section>`;
}
function btn(action, text, primary = false, attrs = '') {
  return `<button type="button" class="${primary ? 'smallbtn' : 'outline'}" data-action="${action}"${attrs ? ' ' + attrs : ''}>${text}</button>`;
}
function submitLabel(text) {
  return `<button class="smallbtn" type="submit">${text} · 发到群里</button>`;
}
function rows(items) {
  return `<ol class="roadmap">${items.map(([when,title,description,event])=>`<li${event?' class="event"':''}>
    <span class="when">${when}</span><div><h3>${title}</h3><p>${description}</p></div>
  </li>`).join('')}</ol>`;
}
function appendAssistantEmphasis(paragraph, text) {
  const stack=[{node:paragraph}];
  const appendText=value=>stack.at(-1).node.append(document.createTextNode(value));
  const close=matched=>{
    const {node,marker}=stack.pop();
    if(matched) stack.at(-1).node.append(node);
    else {
      appendText(marker);
      stack.at(-1).node.append(...node.childNodes);
    }
  };
  const tokens=/\\([\\*_\x60])|(\x60+)(?=[^\x60\r\n])[^\r\n]*?\2(?!\x60)|\*+|_+|\r?\n/g;
  let end=0;
  for(const token of text.matchAll(tokens)) {
    const [marker,escaped,codeFence]=token;
    const start=token.index;
    appendText(text.slice(end,start));
    end=start+marker.length;
    if(escaped || codeFence || marker.endsWith('\n')) {
      if(marker.endsWith('\n')) while(stack.length>1) close(false);
      appendText(escaped || marker);
      continue;
    }
    const char=marker[0];
    const before=text[start-1] || ' ', after=text[end] || ' ';
    const word=/[\p{L}\p{N}]/u;
    if(marker.length>3 || (char==='_' && word.test(before) && word.test(after))) {
      appendText(marker);
      continue;
    }
    let remaining=marker.length;
    if(!/\s/.test(before)) {
      while(stack.at(-1).marker?.[0]===char && remaining>=stack.at(-1).marker.length) {
        remaining-=stack.at(-1).marker.length;
        close(true);
      }
    }
    if(!remaining) continue;
    if(/\s/.test(after)) appendText(char.repeat(remaining));
    else {
      for(const size of remaining===3?[1,2]:[remaining]) {
        stack.push({marker:char.repeat(size),node:document.createElement(size===1?'em':'strong')});
      }
    }
  }
  appendText(text.slice(end));
  while(stack.length>1) close(false);
}

function bot(text, block = '', expression = 'reply', target = cardDetail || messages) {
  const message=document.createElement('article');
  const shared=target===messages;
  message.className=shared?'message bot':'room-card-branch';
  if(shared) {
    message.setAttribute('aria-label',mascotName);
    message.dataset.owner=String(drawingTurn.requester);
  }
  message.dataset.pose=expression;
  if(text) {
    const paragraph=document.createElement('p');
    appendAssistantEmphasis(paragraph,text);
    if(shared) {
      const bubble=document.createElement('div');bubble.className='room-bubble';
      paragraph.className='chat-caption';bubble.append(paragraph);message.append(bubble);
    } else message.append(paragraph);
  }
  if(block) message.insertAdjacentHTML('beforeend',block);
  (shared?roomSenderGroup(drawingTurn):target).append(message);
  const nextForm=message.querySelector('form');
  if(nextForm && !nextForm.matches('.site-practice')) {
    const selector='form[data-form="'+nextForm.dataset.form+'"]';
    for(const form of (historyContainer || messages).querySelectorAll(selector)) {
      if(form!==nextForm) retire(form);
    }
    if(historyContainer && messages.querySelector(selector)) retire(nextForm);
  }
  mountClubContent(message);
  if(!shared && !drawingTurn) {
    headerAling(expression,{play:expression!=='focus',settle:expression!=='focus'});
    message.scrollIntoView({block:'nearest'});
  }
  return message;
}
function goalIn(text) {
  if (/接球|转身|有球|技术|控球/.test(text)) return 'tech';
  if (/耐力|间歇|体能/.test(text)) return 'endurance';
  if (/速度|启动|冲刺|加速|短跑/.test(text)) return 'speed';
  if (/力量|抗阻|深蹲/.test(text)) return 'strength';
  return '';
}
function minutesIn(text) {
  return /半小时/.test(text) ? 30 : Number(text.match(/(\d+)\s*分钟/)?.[1]) || 0;
}
function matchEvents(text) {
  const pattern = /周([一二三四五六日天])\s*(?:(\d{1,2})[:：](\d{2}))?\s*(?:(?:又|临时)*(?:加|有|打|踢)(?:了)?(?:一场)?\s*)?比赛/g;
  return Array.from(text.matchAll(pattern), ([,day,h,m]) => ({day:dayNumber(day),time:h && Number(h)<24 && Number(m)<60 ? h.padStart(2,'0')+':'+m : ''}));
}
function availableSlots(text) {
  const expression = /(周[一二三四五六日天](?:\s*(?:、|和|与|及|[，,])?\s*周[一二三四五六日天])*)\s*(?:都|各)?\s*(?:有|能练|能|可以)?\s*(半小时|\d+\s*分钟)/g;
  return Array.from(text.matchAll(expression)).flatMap(([,days,duration]) =>
    Array.from(days.matchAll(/周([一二三四五六日天])/g), ([,day])=>({day:dayNumber(day),minutes:minutesIn(duration)})));
}
function options(list, selected = '') {
  return Object.entries(list).map(([key,label]) => `<option value="${key}"${selected===key?' selected':''}>${label}</option>`).join('');
}
function conditions(plan) {
  const list = plan.matches.map(m=>'周'+dayNames[m.day]+(m.time?' '+m.time:'')+'比赛');
  if (plan.slots.length) list.push(plan.slots.map(s=>'周'+dayNames[s.day]+' '+s.minutes+' 分钟').join('、'));
  if (plan.goal) list.push(goals[plan.goal]);
  return list.length ? `<p class="factline"><strong>已知</strong>${esc(list.join(' · '))}</p>` : '';
}
function askPlan() {
  state.waiting = 'plan';
  const p = state.plan;
  bot('', card('补充计划条件', `${conditions(p)}
    <form class="fields" data-form="plan">
      ${p.goal?'':`<label class="field">最想提升的能力<select name="goal" required><option value="">请选择</option>${options(goals)}</select></label>`}
      ${p.slots.length?'':`<fieldset><legend>能练哪几天</legend><div class="days">
        ${dayNames.map((d,i)=>`<label><input type="checkbox" name="day" value="${i}">周${d}</label>`).join('')}
      </div></fieldset><label class="field">每次可用分钟<input name="minutes" type="number" min="1" step="1" inputmode="numeric" required><small>各天时长不同也可以在聊天里直接说。</small></label>`}
      <div class="actions">${submitLabel('按这些条件排计划')}</div>
      <p class="subtle" data-error role="status" hidden></p>
    </form>`));
}
function beginPlan(text) {
  for(const form of messages.querySelectorAll('[data-form="plan"],[data-form="recovery"]')) retire(form);
  state.plan = {goal:goalIn(text),slots:availableSlots(text),matches:matchEvents(text),fatigue:/腿沉|疲劳明显/.test(text),cycle:/周期|四周|4\s*周/.test(text),wholeWeek:isWholeWeek(text),played:null,recoveryPending:false};
  if (state.plan.goal && state.plan.slots.length) showPlan();
  else askPlan();
}
function showPlan(updated = false) {
  for(const form of messages.querySelectorAll('[data-form="plan"],[data-form="recovery"]')) retire(form);
  const p = state.plan;
  state.waiting = '';
  if (p.cycle && !updated) {
    bot('', card('四周安排 · '+goals[p.goal], `
      ${rows([
        ['第 1 周','记录起点','选一项与目标匹配的测量，记下场地、器材、条件和结果。'],
        ['第 2 周','重复可完成的训练','优先维持动作质量。上次完成质量和练后反应稳定时，再调整一个训练变量。'],
        ['第 3 周','把练习做得更接近目标','技术课可加方向信号或对手压力；体能课按实际比赛和恢复安排主训练。'],
        ['第 4 周','同条件复测','用第 1 周的规则比较。遇到双赛或状态变化，可以把复测挪到恢复后。'],
      ])}
      ${source('赛后疲劳和肌力的恢复时间可能不同，复测安排在恢复后。',['recovery'])}
      <div class="actions">${workoutLink('打开个人训练场')}</div>`));
    return;
  }
  const sorted = p.slots.slice().sort((a,b)=>a.day-b.day).filter(s=>!p.matches.some(m=>m.day===s.day));
  const planRows = sorted.map((s,i) => {
    if (p.fatigue) return [`周${dayNames[s.day]}`,'恢复或休息','你反馈疲劳明显。按当天状态选择轻量活动或休息，等状态恢复后再安排这项主课。'];
    if (p.recoveryPending) return [`周${dayNames[s.day]}`,'个人练习待确认','留出这段时间。新增比赛结束后，结合实际出场和身体感受决定怎么练。'];
    const next = p.matches.filter(m=>m.day>s.day).sort((a,b)=>a.day-b.day)[0];
    const distance = next ? next.day-s.day : 0;
    const isLight = i>0 || distance===1;
    const when = `周${dayNames[s.day]}${distance?' · 赛前'+distance+'天':''}`;
    const title = isLight ? p.goal==='tech'?'轻量有球':'轻量活动' : goals[p.goal]+'主课';
    const detail = isLight ? '保留熟悉动作。当天状态欠佳时，缩短或改为休息。' :
      p.goal==='tech'?'从固定方向接球开始，动作稳定后再加入方向信号。':
      '沿用熟悉的训练形式。练前看恢复情况，按课后主观用力和完成质量调整下次。';
    return [when,`${title} · ${isLight?'最多 ':''}${s.minutes} 分钟`,detail];
  });
  const fixed = p.matches.map(m=>[`周${dayNames[m.day]}${m.time?' · '+m.time:''}`,'比赛','赛后记录实际出场分钟和身体感受。',true]);
  const ordered = planRows.concat(fixed).sort((a,b)=>dayNumber(a[0][1])-dayNumber(b[0][1]));
  const first = sorted[0];
  const intro = updated && p.played!==null ? `新增比赛踢了 ${p.played} 分钟。` : '';
  bot(intro, card('一周安排 · '+goals[p.goal], `
    ${p.wholeWeek ? clubWeek(p,ordered) : ordered.length ? rows(ordered) : ''}
    ${!sorted.length ? '<p class="callout important">当前可练时段与比赛重合。可以告诉我其他能练的时段。</p>' : ''}
    ${p.goal==='tech'&&!p.fatigue&&first ? '<p class="callout"><strong>下次复测</strong> · 同场地、同来球方式做 10 次。记录接球前观察、第一脚触球后能控制到目标侧的次数。</p>' : ''}
    ${source('结合出场分钟和赛后感受调整训练。接球练习关注接球前观察和第一脚处理。',p.goal==='tech'?['recovery','skill']:['recovery'])}
    <div class="actions">${!p.fatigue&&!p.recoveryPending&&first?btn('lesson','展开主课',true,`data-goal="${p.goal}" data-minutes="${first.minutes}"`):''}${p.recoveryPending?btn('recovery','补充赛后反馈',true):workoutLink('打开个人训练场')}</div>`));
}
const lessonData = {
  tech: {duration:[6,10,8,6], labels:['热身','固定练习','变化练习','复测和记录'], details:[
    ['带球与逐步变向','从走动和轻带球起，逐步加入左右转向。'],
    ['对墙传球后接球转身','两组各 4 分钟，组间 2 分钟整理和回看。接球前先看目标侧。'],
    ['加入方向信号','接球前才决定出球方向。单人用自设信号，有搭档请对方给信号。'],
    ['固定条件记录成功数','保持距离、来球方式和目标区一致。记录 10 次中成功几次，下一课同条件复测。']
  ], note:'优先检查观察、首触和控球；动作开始变形时，先放慢或把方向固定。'},
  endurance: {duration:[8,14,8], labels:['热身','间歇主课','整理'], details:[
    ['轻跑和渐进提速','从能完整说话的速度开始，逐渐进到主练节奏。'],
    ['可重复的跑动组','做 4 轮 2 分钟有挑战的跑动，轮间各 2 分钟轻跑，共 14 分钟。以能维持各轮节奏为准。'],
    ['慢下来并记录','轻跑转为走动，记完成了几轮和整节课主观用力。']
  ], note:'适合已经熟悉间歇跑的球员。首次尝试可把主段改成轻松连续跑，保留热身和整理。'},
  speed: {duration:[10,14,6], labels:['热身','短距启动','整理'], details:[
    ['从轻跑到渐进加速','选干燥平整的路线，预留足够减速区。先练几次由慢到快的起步。'],
    ['短距离练起步','例做 4 次 10 米，走回起点，感觉动作和呼吸恢复再做下一次。需要更久就减少轮数。'],
    ['回看起跑质量','记录起跑距离、完成次数和动作感受。复测使用相同场地和计时方式。']
  ], note:'适合已习惯短跑加速的球员。动作明显变形或出现不适时结束这一组。'},
  strength: {duration:[6,18,6], labels:['热身','抗阻主课','整理'], details:[
    ['练习将使用的动作','用轻阻力试做，确认动作熟悉，选当天能控制的阻力。'],
    ['蹲类与髋主导动作','已有抗阻基础时，每个熟悉动作做 2 组、每组 6–8 次。保持动作质量，结束时留有余力。'],
    ['记实际阻力和完成情况','分别记录动作、组数、次数、阻力和自评余力，便于后续调整。']
  ], note:'器材不足时用熟悉的自重或弹力带动作。首次做某个动作时先练习技术和控制。'},
};
function splitTime(minutes, weights) {
  const total = weights.reduce((a,b)=>a+b,0);
  let used = 0;
  return weights.map((n,i)=>{
    const value = i===weights.length-1 ? minutes-used : Math.floor(minutes*n/total);
    used += value; return value;
  });
}
function lesson({goal,minutes,experience}) {
  for(const form of messages.querySelectorAll('[data-form="lesson"]')) retire(form);
  const data=lessonData[goal];
  const key=goal==='tech'?'skill':goal;
  const beginner = {
    endurance:['轻松连续跑或走跑交替','主段用能持续交谈的配速。按当天状态安排跑动和步行的切换。'],
    speed:['站姿起步和受控提速','在平整路面用熟悉的速度练起步。先找顺畅的第一步，休息到准备好再继续。'],
    strength:['低阻力练动作','用熟悉的自重蹲类和髋主导动作，选容易控制的幅度；每一小组有余力就结束。'],
  };
  const blocks = splitTime(minutes,data.duration).map((time,i)=>{
    let [title,description] = data.details[i];
    if (minutes!==30 && i===1) {
      if (goal==='tech') description='在这段时间内分短组练，组间整理和回看。接球前先看目标侧。';
      if (goal==='endurance') description='根据本段时间做可重复的跑动，轮间轻松活动。状态一般时用轻松连续跑。';
      if (goal==='speed') description='在可用时间内练短距起步。每次都走回起点，恢复后再做下一次。';
      if (goal==='strength') description='在可用时间内练熟悉的蹲类和髋主导动作。每组保留余力，给组间恢复留时间。';
    }
    if (i===1 && experience==='new' && beginner[goal]) [title,description]=beginner[goal];
    return [data.labels[i]+' · '+time+' 分钟',title,description];
  });
  const short = blocks.some(r=>r[0].includes(' 0 分钟'));
  bot('',card(`${minutes} 分钟 · ${goals[goal]}`,`
    ${short ? '<p class="callout">这个时段很短，可以先做熟悉的轻量活动。告诉我一个能完成热身和主练的时段，我再细排。</p>' : rows(blocks)}
    <p class="callout">${experience==='new'&&goal!=='tech'?'先固定一个容易重复的练法，记录练后感受和动作质量后再提高要求。':data.note}</p>
    ${source('复测时用相同场地、动作条件和测量方式。',[key])}
    <div class="actions">${short?'':lessonWorkoutLink(goal,minutes,experience,blocks)+btn('feedback','练完记录一下')}</div>`));
}
function askLesson({goal,minutes,experience}) {
  const needExperience=goal!=='tech'&&!experience;
  if (goal && minutes && !needExperience) {lesson({goal,minutes,experience});return;}
  bot('',card('补充这节课的条件',`
    <form class="fields" data-form="lesson" data-goal="${goal}" data-minutes="${minutes}" data-exp="${experience}">
      ${goal?'':`<label class="field">训练目标<select name="goal" required><option value="">请选择</option>${options(goals)}</select></label>`}
      ${minutes?'':`<label class="field">可用分钟<input type="number" name="minutes" min="1" step="1" inputmode="numeric" required></label>`}
      ${needExperience?'<label class="field">是否练过这类训练<select name="experience" required><option value="">请选择</option><option value="new">刚开始</option><option value="yes">已经熟悉</option></select></label>':''}
      <div class="actions">${submitLabel('生成这节课')}</div>
    </form>`));
}
function recordInputs(record={name:'',minutes:'',effort:''}) {
  return `<div class="record-row">
    <label class="field">项目<input name="sport" value="${esc(record.name)}" required></label>
    <label class="field">分钟<input name="minutes" type="number" min="1" step="1" inputmode="numeric" value="${record.minutes}" required></label>
    <label class="field">用力 0–10<input name="effort" type="number" min="0" max="10" step="1" inputmode="numeric" value="${record.effort}"></label>
  </div>`;
}
function recordsIn(text) {
  const records=[];
  for (const part of text.replace(/^.*?复盘[：:，, ]*/u,'').split(/[；;\n]/)) {
    const m=part.trim().match(/^(.+?)[，, ]*(\d+)\s*分钟[，, ]*(?:用力|自评|RPE)[：: ]*(\d{1,2}|未记)(?:\s*\/10)?[。！! ]*$/i);
    if (m && Number(m[2])>0 && (m[3]==='未记' || Number(m[3])<=10)) records.push({name:m[1].trim(),minutes:Number(m[2]),effort:m[3]==='未记'?null:Number(m[3])});
  }
  return records;
}
function askRecords(list) {
  bot('',card('确认要复盘的记录',`
    <p class="subtle">用整节课的感受评分，0 是休息，10 是极限。记不清可留空。</p>
    <form class="fields" data-form="records">
      <div class="editor-body">${list.length?list.map(recordInputs).join(''):recordInputs()}</div>
      <div class="actions">${submitLabel('计算并复盘')}${btn('more-record','再加一条')}</div>
    </form>`));
}
function report(list) {
  for(const form of messages.querySelectorAll('[data-form="records"]')) retire(form);
  const minutes=list.reduce((sum,entry)=>sum+entry.minutes,0);
  const measured=list.filter(entry=>entry.effort!==null);
  const load=measured.reduce((sum,entry)=>sum+entry.minutes*entry.effort,0);
  const groups=Object.entries(list.reduce((result,r)=>{result[r.name]=(result[r.name]||0)+r.minutes;return result;},Object.create(null))).sort((a,b)=>b[1]-a[1]);
  bot('',card('训练复盘',`
    <dl class="metrics"><div><dt>确认记录</dt><dd>${list.length}<span>条</span></dd></div><div><dt>已记时长</dt><dd>${minutes}<span>分钟</span></dd></div><div><dt>用力负荷估算</dt><dd>${measured.length?load:'—'}${measured.length?'<span>单位</span>':''}</dd></div></dl>
    <ul class="breakdown">${groups.map(([name,count])=>`<li><span>${esc(name)}</span><i class="bar" style="--width:${count/minutes*100}%" aria-hidden="true"></i><span>${count} 分钟</span></li>`).join('')}</ul>
    <p class="callout"><strong>数据范围</strong> · ${measured.length}/${list.length} 条有用力评分。训练覆盖范围由你确认，比赛出场分钟可以单独补充。</p>
    <details class="source"><summary>查看每一条怎么算</summary>
      <table class="plan-table"><thead><tr><th>项目</th><th>分钟 × 用力</th><th>结果</th></tr></thead>
      <tbody>${list.map(r=>`<tr><td>${esc(r.name)}</td><td>${r.minutes} × ${r.effort??'—'}</td><td>${r.effort===null?'—':r.effort*r.minutes}</td></tr>`).join('')}</tbody></table>
      <p>数值是记录中的主观负荷估算。用于同一名队员用一致方法记录时比较。${urlLink('load')}</p>
    </details>
    <div class="actions">${btn('review-to-plan','按目标排下一周',true)}${btn('edit-records','补充记录')}</div>`));
}
function moment(total) {
  const val = (total + 1440) % 1440;
  return (total < 0 ? '前一天 ' : '') + String(Math.floor(val/60)).padStart(2,'0')+':'+String(val%60).padStart(2,'0');
}
function nutrition(time,restrictions) {
  for(const form of messages.querySelectorAll('[data-form="food"]')) retire(form);
  const [h,m]=time.split(':').map(Number);
  bot('',card(`${time} 开球 · 比赛日饮食`,`
    ${restrictions ? '<p class="factline"><strong>你提供的忌口</strong>'+esc(restrictions)+'</p>' : ''}
    ${rows([
      [`${moment(h*60+m-240)}–${moment(h*60+m-180)}`,'安排赛前正餐',restrictions?'选熟悉且符合忌口的主食和蛋白质，核对配料；份量按你在比赛前吃得舒服的习惯调整。':'以熟悉、容易消化的主食为主，搭一点平时吃得舒服的蛋白质。食堂可选米饭或面配鸡蛋、鱼或豆腐。'],
      ['热身前和中场','提前准备饮水','结合天气、出汗情况和现场能喝水的时间安排。赛前加餐或运动饮料沿用自己已试过的选择。'],
      ['赛后回到饭点','补一餐并补水','用熟悉的主食、蛋白质和蔬菜组成一餐；若次日还有比赛，告诉我两场之间隔多久。'],
    ])}
    ${source('UEFA 精英足球共识建议在开球前 3–4 小时安排赛前正餐。',['food'])}`));
}
function askFood(text) {
  if (/训练日|短课|练完后/.test(text) && !/比赛|开球/.test(text)) {
    bot('',card('训练日吃喝安排',`${rows([
      ['练前','确认上顿饭离训练多久','离上顿饭较久且感到饿时，选熟悉易消化的加餐。'],
      ['训练时','准备饮水','根据当天气温、自己的出汗和饮水机会调整。'],
      ['训练后','接回平时吃饭节奏','正餐搭配主食、合适的蛋白质和蔬菜。遇到连续长课或比赛，再细化补给。'],
    ])}${source('进餐时间和训练量会影响加餐安排。',['food'])}`));
    return;
  }
  const parsed=text.match(/(\d{1,2})[:：](\d{2})/);
  const valid=parsed&&Number(parsed[1])<24&&Number(parsed[2])<60;
  const time=valid ? parsed[1].padStart(2,'0')+':'+parsed[2] : state.food.time;
  const newRestriction=text.match(/对([^，。；]{1,24})过敏/)?.[1]||text.match(/(?:不吃|不能吃|避开|(?:过敏|忌口)[：:])([^，。；]+)/)?.[1];
  const restrictions=newRestriction?.trim()||state.food.restrictions;
  const clarifyRestriction=/过敏|忌口/.test(text)&&!newRestriction;
  if(time&&!clarifyRestriction){state.food={time,restrictions};nutrition(time,restrictions);return;}
  bot('',card('确定比赛日吃饭条件',`
    <form class="fields" data-form="food" data-time="${time}">
      ${time?'':'<label class="field">开球时间<input type="time" name="time" required></label>'}
      <label class="field">过敏或忌口（选填）<input name="restrictions" value="${esc(restrictions)}"></label>
      <div class="actions">${submitLabel('排当天吃喝')}</div>
    </form>`));
}
function feedbackCard() {
  bot('',card('记录实际完成情况',`
    <form class="fields" data-form="feedback">
      <label class="field">实际分钟<input name="duration" type="number" min="1" step="1" inputmode="numeric" required></label>
      <label class="field">整节课用力（0–10，选填）<input name="effort" type="number" min="0" max="10" step="1" inputmode="numeric"></label>
      <label class="field">完成情况或观察到的变化<input name="comments" placeholder="例如：10 次成功 7 次，左侧更难"></label>
      <div class="actions">${submitLabel('记录本次反馈')}</div>
    </form>`));
}
function recoveryCard() {
  bot('',card('补充赛后反馈',`
    <form class="fields" data-form="recovery">
      <label class="field">实际出场分钟<input name="played" type="number" min="0" step="1" inputmode="numeric" required></label>
      <label class="field">身体感受<select name="recovery" required><option value="">请选择</option><option value="normal">接近平常</option><option value="tired">疲劳明显</option><option value="pain">不适影响跑跳</option></select></label>
      <div class="actions">${submitLabel('更新剩余安排')}</div>
    </form>`));
}
function handle(text,photo=null) {
  if (/头部|撞头|头球撞/.test(text)&&/头痛|恶心|头晕|眩晕/.test(text)) {
    bot('先离场并暂停运动，尽快让医生评估。如果症状严重或加重，立即寻求紧急医疗帮助。恢复训练和比赛请遵循医护人员的指导。',card('头部撞击后出现不适',`<p class="lede">${urlLink('concussion')}</p>`),'focus');return;
  }
  if (/伤痛|疼痛影响|膝盖疼|脚踝疼/.test(text)) {
    bot('先暂停引起疼痛的训练，请专业人员评估后再恢复。','','focus');return;
  }
  if(text.startsWith('确认训练复盘：')) {
    const list=recordsIn(text);
    if(list.length) {state.records=list;report(list);} else askRecords([]);
    return;
  }
  if(text.startsWith('训练完成反馈：')) {
    const mins=minutesIn(text), rpe=text.match(/用力(\d{1,2})/);
    bot('已记下这次 '+mins+' 分钟的训练'+(rpe && Number(rpe[1])<=10?'，整节课负荷估算为 '+mins*Number(rpe[1])+' 单位。':'。'));return;
  }
  if(text.startsWith('训练赛后反馈：') && state.plan) {
    state.plan.played=minutesIn(text);state.plan.fatigue=/疲劳明显/.test(text);state.plan.recoveryPending=false;
    if(state.plan.goal && state.plan.slots.length) showPlan(true);else askPlan();
    return;
  }
  const designingLesson=/排一节|排一堂|设计一节|设计训练|设计一堂|排一周|做个周计划/.test(text) && !/手记|训练记录/.test(text);
  if(groupPatterns.workout.test(text) && !designingLesson && !asksToSubmitPractice(text)){
    showPersonalWorkout(text);return;
  }
  if(asksToSubmitPractice(text)) {
    const form=clubPractice(text);
    if(photo) attachToPractice(form,photo);
    return;
  }
  if (/额度|余额|预算|多少钱|credit|quota|budget/i.test(text)) {clubBudget();return;}
  if (/战术板|跑位图|二过一|tactics board/i.test(text)) {clubPitch();return;}
  const wholeWeek=isWholeWeek(text);
  if (!wholeWeek&&/饮食|吃喝|营养|补水|怎么吃|吃什么|加餐|忌口|过敏/.test(text)) {state.waiting='';askFood(text);return;}
  if (/复盘|负荷|训练记录|主观用力/.test(text)) {askRecords(recordsIn(text));return;}
  if(state.plan && /又|加|改|腿沉|疲劳明显|感觉正常|感受接近/.test(text)) {
    const proposed=matchEvents(text);
    if (proposed.length || /腿沉|疲劳明显|感觉正常|感受接近/.test(text)) {
      const p=state.plan;
      for(const event of proposed) p.matches=p.matches.filter(m=>m.day!==event.day).concat(event);
      p.fatigue=/腿沉|疲劳明显/.test(text);
      const played=text.match(/踢了\s*(\d+)\s*分钟/)?.[1];
      if (played) p.played=Number(played);
      else if (proposed.length) p.played=null;
      p.recoveryPending=!p.fatigue&&Boolean(proposed.length||p.recoveryPending)&&(p.played===null||!/感觉正常|感受接近/.test(text));
      if(p.goal&&p.slots.length) showPlan(true);else askPlan();
      return;
    }
  }
  if(state.waiting==='plan') {
    const p=state.plan, newGoal=goalIn(text), slots=availableSlots(text), events=matchEvents(text);
    if(newGoal||slots.length||events.length){
      if(newGoal) p.goal=newGoal;
      if(slots.length) p.slots=slots;
      p.wholeWeek||=wholeWeek;
      for(const event of events) p.matches=p.matches.filter(m=>m.day!==event.day).concat(event);
      if(p.goal&&p.slots.length) showPlan();
      else askPlan();
      return;
    }
  }
  if(wholeWeek||/周期|四周|4\s*周|周计划|这周|下周|排一周|每周|比赛.*怎么练/.test(text)) {beginPlan(text);return;}
  if(/训练|练|冲刺|接球转身|耐力|力量/.test(text)) {
    const experience=/刚开始|第一次|不熟悉|没做过|没练过/.test(text)?'new':/熟悉|平时练|做过|经常练|常做|有基础/.test(text)?'yes':'';
    askLesson({goal:goalIn(text),minutes:minutesIn(text),experience});return;
  }
  if(/你是谁|介绍自己|你叫什么|who are you|你会什么/i.test(text)){
    bot(`队里叫我${mascotName}，赛程和训练都归我记。`,'','reply');
    return;
  }
  if (/^(?:(?:禁区)?影帝[，,、\s]*)?(?:在吗|在不在|出来)[?？!！。\s]*$/.test(text)){
    bot('在，场边呢。','','reply');
    return;
  }
  if(/^(嗨|嘿|你好|hello|hey|hi)[！!。.\s]*$/i.test(text)){
    bot('在，场边呢。','','reply');
    return;
  }
  bot('你想练哪项？');
}
const composer=document.getElementById('composer');
const defaultChatPlaceholder=chat.placeholder;
const sendButton=composer.querySelector('.send-message');
const agentNav=document.getElementById('agent-nav');
const trainingNav=document.getElementById('guide-nav-home');
const momentsNav=document.getElementById('guide-nav-moments');
const agentTitle=document.getElementById('agent-title');
const touchInput=matchMedia('(pointer:coarse)');
const mobileRoom=matchMedia('(max-width:959px)');
const keyboardViewport=window.visualViewport;
let restingViewportHeight=0,restingViewportWidth=0;
let composing=false;
let trainingScroll=0;
let conversationScroll=0;

// The Android app's pull-to-refresh reads the document scroll position.
function chatScroller(){
  return mobileRoom.matches ? document.scrollingElement : assistantScroll;
}
function chatReadingTop(){
  return assistantView.querySelector('.agent-heading').getBoundingClientRect().bottom;
}
function readFromMessage(node){
  const scroller=chatScroller();
  scroller.scrollTop+=node.getBoundingClientRect().top-chatReadingTop()-6;
}
function atEndOfChat(){
  const scroller=chatScroller();
  return scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<3;
}
function syncComposer(){
  if(assistantView.hidden) return;
  const nearEnd=atEndOfChat();
  chat.style.height='';
  chat.style.height=chat.scrollHeight+'px';
  syncInputTools();
  if(nearEnd && !atEndOfChat()) chatScroller().scrollTop=chatScroller().scrollHeight;
}
function syncViewport(){
  if(assistantView.hidden) return;
  const nearEnd=atEndOfChat();
  const height=keyboardViewport?.scale===1?keyboardViewport.height:innerHeight;
  document.body.style.setProperty('--agent-viewport',Math.floor(height)+'px');
  const inset=Math.max(0,innerHeight-height-(keyboardViewport?.offsetTop || 0));
  document.body.style.setProperty('--keyboard-inset',Math.round(inset)+'px');
  const typing=touchInput.matches && document.activeElement===chat;
  if(!typing || restingViewportWidth!==innerWidth || !restingViewportHeight){
    restingViewportWidth=innerWidth;restingViewportHeight=height;
  }
  // Native WebView resizes its layout for the IME. Safari can resize just the visual viewport.
  const obscured=Math.max(inset,restingViewportHeight-height);
  const keyboardOpen=typing && obscured>Math.max(90,restingViewportHeight*.15);
  document.body.classList.toggle('chat-keyboard',keyboardOpen);
  if(nearEnd && !atEndOfChat()) chatScroller().scrollTop=chatScroller().scrollHeight;
}
new ResizeObserver(()=>{
  if(!mobileRoom.matches || assistantView.hidden)return;
  const follow=atEndOfChat();
  assistantView.style.setProperty('--chat-bottom-inset',composer.parentElement.offsetHeight+'px');
  if(follow && !atEndOfChat()) chatScroller().scrollTop=chatScroller().scrollHeight;
}).observe(composer.parentElement);
function selectNav(link,animate){
  const previous=link.parentElement.querySelector(':scope > a[aria-current="page"]');
  if(previous===link)return;
  const previousMark=previous?.querySelector('.nav-selection');
  const from=previousMark?.getBoundingClientRect();
  previousMark?.getAnimations().forEach(animation=>animation.cancel());
  previous?.removeAttribute('aria-current');
  link.setAttribute('aria-current','page');
  if(!animate || !from?.width || matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  const mark=link.querySelector('.nav-selection');
  const to=mark.getBoundingClientRect();
  if(to.width)mark.animate([
    {transform:'translate('+(from.left-to.left)+'px,'+(from.top-to.top)+'px)'},
    {transform:'none'}
  ],{duration:190,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function renderRoute(event){
  const fragment=location.hash.slice(1);
  const momentView=document.getElementById('preview-moments');
  const showMoments=/^moments(?:\/(?:\d{4}-\d\d-\d\d|art-\d+))?$/.test(fragment) && Boolean(momentView);
  if(fragment==='training' && document.body.hasAttribute('data-club-live')) {
    location.replace('../');
    return;
  }
  const inRoom=fragment==='agent'||fragment.startsWith('agent/');
  let mode=inRoom?fragment.slice(6):'';
  if(inRoom && fragment!=='agent' && mode!=='profile' && !sentPhotos.has(mode)) {
    history.replaceState(null,'','#agent');
    mode='';
  }
  const showAgent=inRoom||(!fragment&&document.body.dataset.startView==='agent');
  const wasAgent=!assistantView.hidden;
  if(showAgent&&!wasAgent) trainingScroll=window.scrollY;
  if(!showAgent&&wasAgent){
    conversationScroll=chatScroller().scrollTop;
    finishDictation();
    chat.blur();
  }
  trainingView.hidden=showAgent || showMoments;
  if(momentView) momentView.hidden=!showMoments;
  assistantView.hidden=!showAgent;
  document.body.classList.toggle('agent-active',showAgent);
  document.title=(showAgent?agentTitle.textContent:showMoments?'动态':'本周训练')+' · LINGNAN UNITED';
  selectNav(showAgent?agentNav:showMoments?momentsNav:trainingNav,Boolean(event));
  if(showAgent){
    if(!alingHeaders[0].firstElementChild) headerAling(currentAling);
    if(!group.started || !wasAgent) startGroup();
    syncViewport();
    syncComposer();
    if(!wasAgent){
      window.scrollTo(0,0);
      chatScroller().scrollTop=conversationScroll;
    }
    if(!mode && !companionPanel.open && (!wasAgent || !event)) {
      if(!touchInput.matches) chat.focus({preventScroll:true});
      else if(event&&!wasAgent) identityButton.focus({preventScroll:true});
    }
  } else if(showMoments) {
    startGroup();
    void showLocalMoments();
    window.scrollTo(0,0);
  } else if(wasAgent) window.scrollTo(0,trainingScroll);
  syncCompanionPanel(mode);
}
chat.addEventListener('input',()=>{
  composerNotice();
  updateMention();
  syncComposer();
  alingDraft();
});
chat.addEventListener('compositionstart',()=>{composing=true;});
chat.addEventListener('compositionend',()=>{composing=false;});
chat.addEventListener('focus',syncViewport);
chat.addEventListener('blur',()=>{composing=false;syncViewport();});
assistantView.addEventListener('mousedown',event=>{
  if(event.button!==0 || document.activeElement!==chat) return;
  const control=event.target.closest('button,a,summary,.quotable');
  // Blurring on a touch-generated mousedown can move the control before WebKit dispatches its click.
  if(control && (control===sendButton || (touchInput.matches && (composer.contains(control) || messages.contains(control))))) {
    event.preventDefault();
  }
});
composer.addEventListener('click',event=>{
  if(event.target!==chat&&!event.target.closest('button,input')) chat.focus({preventScroll:true});
});
window.addEventListener('hashchange',renderRoute);
window.addEventListener('resize',()=>{syncViewport();syncComposer();});
keyboardViewport?.addEventListener('resize',syncViewport);
const themeButton=document.querySelector('[data-theme-toggle]');
function applyTheme(light){
  document.documentElement.dataset.theme=light?'light':'dark';
  document.body.toggleAttribute('data-ds-dark-theme',!light);
  document.getElementById('meta-theme-color').content=light?'#fafafa':'#141415';
  themeButton.setAttribute('aria-label',light?'切换深色':'切换浅色');
}
applyTheme(document.documentElement.dataset.theme==='light');
bindAling();
bindChatInteractions();
renderRoute();
themeButton.addEventListener('click',()=>{
  const light=document.documentElement.dataset.theme!=='light';
  applyTheme(light);
  try {localStorage.setItem('lu_theme',document.documentElement.dataset.theme);} catch {}
});
const retire=form=>{
  const owner=drawingTurn ? String(drawingTurn.requester) : cardDetail?.closest('[data-group-id]')?.dataset.owner;
  if(owner!==undefined && form.closest('[data-owner]')?.dataset.owner!==owner) return;
  form.querySelectorAll('input,select,textarea,button').forEach(element=>element.disabled=true);
};
chat.addEventListener('keydown',event=>{
  if(handleMentionKey(event)) return;
  if(event.key==='Enter'&&!touchInput.matches&&!event.shiftKey&&!event.isComposing&&!composing&&event.keyCode!==229){
    event.preventDefault();
    if(!sendButton.disabled) composer.requestSubmit();
  }
});
composer.addEventListener('submit', event => {
  event.preventDefault();
  const text=chat.value.trim();
  if((!text&&!draftPhoto)||loadingPhoto||activeDictation) return;
  void sendToGroup(text,draftPhoto);
  if(!touchInput.matches) chat.focus({preventScroll:true});
});
messages.addEventListener('submit', event=>{
  event.preventDefault();
  const form=event.target, host=form.closest('[data-group-id]');
  if(!host || host.dataset.owner!==String(group.me?.id)) return;
  useCard(form,()=>submitGroupCard(form));
});
function submitGroupCard(form) {
  if(form.dataset.form==='site-practice'){void submitClubPractice(form);return;}
  const data=new FormData(form);
  let instruction='';
  switch(form.dataset.form) {
    case 'plan': {
      const p=state.plan;
      const slots=p.slots.length?p.slots:data.getAll('day').map(day=>({day:Number(day),minutes:Number(data.get('minutes'))}));
      if(!slots.length) {const error=form.querySelector('[data-error]');error.hidden=false;error.textContent='选出能练的日期。';return;}
      const days=slots.map(s=>'周'+dayNames[s.day]+s.minutes+'分钟');
      const matches=p.matches.map(m=>'周'+dayNames[m.day]+(m.time || '')+'比赛');
      instruction=['给我排'+(p.cycle?'四周':'一周')+(p.wholeWeek?'训练、恢复和饮食周历':'训练周计划'),
        '想练'+goals[p.goal || data.get('goal')],...days,...matches,...(p.fatigue?['腿沉']:[])].join('，');
      break;
    }
    case 'lesson': {
      const goal=goals[data.get('goal') || form.dataset.goal], minutes=data.get('minutes') || form.dataset.minutes;
      const experience=(data.get('experience') || form.dataset.exp)==='new'?'我刚开始':'我已经熟悉';
      instruction='安排'+goal+'训练，'+minutes+'分钟，'+experience;break;
    }
    case 'food': {
      const note=data.get('restrictions')?.trim();
      instruction='请排比赛日饮食，'+(data.get('time') || form.dataset.time)+'开球'+(note?'，忌口：'+note:'');break;
    }
    case 'records': {
      const minutes=data.getAll('minutes'),effort=data.getAll('effort');
      const rows=data.getAll('sport').map((name,i)=>name.trim()+' '+minutes[i]+'分钟，用力'+(effort[i] || '未记'));
      instruction='确认训练复盘：'+rows.join('；');break;
    }
    case 'feedback':
      instruction='训练完成反馈：'+data.get('duration')+'分钟'+(data.get('effort')!==''?'，用力'+data.get('effort'):'')+
        (data.get('comments')?'。'+data.get('comments'):'');break;
    case 'recovery':
      instruction='训练赛后反馈：踢了'+data.get('played')+'分钟，'+({normal:'感觉正常',tired:'疲劳明显',pain:'疼痛影响跑跳'})[data.get('recovery')];break;
    default:return;
  }
  const submit=form.querySelector('[type="submit"]');
  submit.disabled=true;
  void sendToGroup('@影帝 '+instruction,null,true).then(delivered=>{if(delivered) retire(form);else submit.disabled=false;});
}
messages.addEventListener('change',event=>{
  if(event.target.matches('.site-practice input[type="file"]')) void checkPracticeImage(event.target.form);
});
messages.addEventListener('click', event=>{
  const button=event.target.closest('button[data-action]');
  if(!button||handleClubAction(button)) return;
  useCard(button,()=>activateGroupCard(button));
});
function activateGroupCard(button) {
  switch(button.dataset.action){
    case 'lesson': askLesson({goal:button.dataset.goal,minutes:Number(button.dataset.minutes),experience:''});break;
    case 'feedback': feedbackCard();break;
    case 'recovery': recoveryCard();break;
    case 'more-record': button.form.querySelector('.editor-body').insertAdjacentHTML('beforeend',recordInputs());break;
    case 'edit-records': askRecords(state.records.map(r=>({...r,effort:r.effort??''})));break;
    case 'review-to-plan': beginPlan('排一周计划');break;
  }
}
bindRoomMentions();
document.addEventListener('visibilitychange',()=>{if(!document.hidden && group.started) void syncGroup(true);});
window.addEventListener('online',()=>{if(group.started) void syncGroup(true);});
