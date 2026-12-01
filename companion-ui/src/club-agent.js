const artifactQueue = new Map();
const practiceImages = new WeakMap();
const decodedPhotos = new WeakMap();
let uiCount = 0;

function genuiSlot(items) {
  const id = 'genui-'+ ++uiCount;
  artifactQueue.set(id,{
    format:'dsh-genui',version:1,spec:{items},
    presentation:{locale:'zh',theme:document.documentElement.dataset.theme},
  });
  return `<div class="club-genui" id="${id}" data-genui></div>`;
}
let cardRuntime;
function loadCardRuntime(){
  if(!cardRuntime){
    cardRuntime=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=document.body.dataset.cardRuntime;
      script.onload=()=>window.__GenuiStandalone__ ? resolve(window.__GenuiStandalone__) : reject();
      script.onerror=reject;
      document.head.append(script);
    }).catch(error=>{cardRuntime=null;throw error;});
  }
  return cardRuntime;
}
const visibleCards=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    visibleCards.unobserve(entry.target);
    mountCard(entry.target);
  }
},{rootMargin:'160px'});
async function mountCard(slot){
  const artifact=artifactQueue.get(slot.id);
  try{
    const runtime=window.__GenuiStandalone__ || await loadCardRuntime();
    if(slot.isConnected)runtime.mount(slot,artifact);
    artifactQueue.delete(slot.id);
  }catch{
    const retry=document.createElement('button');
    retry.type='button';retry.textContent='重新加载卡片';
    retry.onclick=()=>{slot.replaceChildren();mountCard(slot);};
    slot.replaceChildren(retry);
  }
}
function mountClubContent(message) {
  for(const slot of message.querySelectorAll('[data-genui]')){
    if(window.__GenuiStandalone__)mountCard(slot);
    else visibleCards.observe(slot);
  }
  for (const pitch of message.querySelectorAll('[data-pitch]')) drawClubPitch(pitch);
}
function clubWeek(plan, ordered) {
  const timeline = rows => ({type:'timeline',items:rows.map(([time,title,desc])=>({time,title,desc}))});
  const recovery = [
    ['训练后','记录实际分钟和整节课用力','再记一条可观察的完成情况，例如第一脚能控制到目标侧的次数。'],
    ...plan.matches.map(match=>[`周${dayNames[match.day]}赛后`,'按实际出场调整下一课','结合实际出场和赛后身体感受，决定是否保留原计划。']),
    ['次日','回看身体反馈','如果活动和平常差别明显，先把个人主课改轻或推迟。'],
  ];
  const food = [
    ['平日','正餐搭配主食、蛋白质和蔬菜','训练日根据训练时间安排正餐，留意赛前吃过、胃里舒服的搭配。'],
    ...plan.matches.map(match=>[`周${dayNames[match.day]}${match.time?' '+match.time:''}`,'比赛日吃喝','优先用试过的食物。告诉我开球时间和忌口，我可以把餐次与加餐倒推到当天。']),
    ['训练后','补水和下一餐','按天气、出汗及当天后续安排调整。训练较晚时选一份容易准备的饭。'],
  ];
  const tabs=[{label:'训练',items:[timeline(ordered)]},{label:'恢复',items:[timeline(recovery)]},{label:'饮食',items:[timeline(food)]}];
  return genuiSlot([{type:'tabs',tabs}]);
}
function clubBudget() {
  bot('当前没有设置个人周额度或全队预算门槛。');
}
const practiceTasks={free:'自主训练',aerobic:'有氧与耐力',passing:'传接球',strength:'下肢力量'};
const practiceSport=/(?:折返跑|跑步|有氧|接球转身|传接球|二过一|点球|任意球|扑救|颠球|射门|力量|深蹲|冲刺|间歇|游泳|骑行|足球专项|热身|踢球|比赛)/;
function asksToSubmitPractice(text) {
  return /(?:提交|补交|上传|登记|填).*(?:训练|记录|练习|打卡)|(?:训练|练习).*(?:帮我|帮忙).*(?:提交|登记|打卡)|(?:帮我|替我).*(?:训练打卡|练习打卡)/.test(text) ||
    /提交|补交|登记|打卡/.test(text) && practiceSport.test(text);
}
function clubPractice(text, supplied=null, target, slot) {
  const effort=supplied?supplied.effort:text.match(/(?:用力(?:程度|自评)?|RPE)\s*[:：]?\s*(\d{1,2})/i)?.[1];
  const minutes=supplied?supplied.minutes:minutesIn(text);
  const parts=text.match(practiceSport);
  const sport=supplied?(supplied.sport || ''):text.match(/项目(?:是|为|[:：])\s*([^，。；,\n]{1,40})/)?.[1]?.trim() || parts?.[0] || '';
  const task=/自主|自由训练/.test(text)?'free':/有氧与耐力/.test(text)?'aerobic':/传接球任务/.test(text)?'passing':/下肢力量任务/.test(text)?'strength':'free';
  const note=supplied?(supplied.note || ''):text.match(/备注(?:是|为|[:：])\s*(.+)/)?.[1]?.trim()||'';
  const message=bot('',card('提交训练',`<form class="fields site-practice" data-form="site-practice">
    <label class="field">任务<select name="task" required>${options(practiceTasks,task)}</select></label>
    <div class="record-row">
      <label class="field">训练项目<input name="sport" maxlength="40" value="${esc(sport)}" required></label>
      <label class="field">分钟<input type="number" name="minutes" min="1" max="1440" step="1" value="${minutes||''}" inputmode="numeric" required></label>
      <label class="field">用力 1–10<input type="number" name="effort" min="1" max="10" step="1" value="${effort||''}" inputmode="numeric" required></label>
    </div>
    <div class="field"><span>训练截图</span><div class="practice-proof">
      <button class="proof-preview" type="button" aria-label="放大训练截图" aria-haspopup="dialog" hidden><img class="practice-image" alt="本次提交的训练截图" hidden></button>
      <label class="practice-picker"><span>添加截图</span><input type="file" aria-label="训练截图" name="image" accept="image/*" required></label>
    </div></div>
    <label class="field">备注（选填）<textarea name="note" maxlength="500" rows="2">${esc(note)}</textarea></label>
    <p class="subtle" id="notice-${++uiCount}">打卡后，项目、时长、备注和截图会出现在球队动态。</p>
    <div class="actions"><button type="submit" class="smallbtn" aria-describedby="notice-${uiCount}">提交训练记录</button></div>
    <p class="practice-error" data-practice-error role="status" hidden></p>
  </form>`),'filing',target);
  const form=message.querySelector('form');
  if(slot!==undefined)form.dataset.slot=slot;
  if(supplied?.photo_id){
    form.dataset.photoId=supplied.photo_id;
    form.elements.image.required=false;
    void checkPracticeImage(form);
  }
  if(supplied && (supplied.delivery || supplied.view==='summary')){
    const details=document.createElement('details');
    const summary=document.createElement('summary');
    summary.textContent=[sport,minutes && minutes+' 分钟',effort && '用力 '+effort+'/10',note].filter(Boolean).join(' · ') || '更多选项';
    details.append(summary);
    const taskField=form.elements.task.closest('label');
    taskField.before(details);details.append(taskField);
    const doseRow=form.querySelector('.record-row');
    for(const input of doseRow.querySelectorAll('input')){
      if(input.value)details.append(input.closest('label'));
    }
    if(!doseRow.children.length)doseRow.remove();
    details.append(form.elements.note.closest('label'));
    if(supplied.photo_id)details.append(form.elements.image.closest('.field'));
    form.dataset.compact='true';
  }
  if(supplied?.log_id){
    const log=document.createElement('input');log.type='hidden';log.name='workout_id';log.value=supplied.log_id;form.append(log);
  }
  form.dataset.source=drawingTurn.id;
  if(window.clubChat){
    const ready=window.clubChat.prepareTraining(form,drawingTurn.id,supplied?.task_id);
    if(supplied?.delivery==='apply' && sport && minutes && effort && !supplied.photo_id){
      const button=form.querySelector('[type="submit"]');
      const label=form.querySelector('.practice-picker span');
      label.textContent='选截图并提交';
      button.hidden=true;
      form.elements.image.addEventListener('change',async()=>{
        await ready;
        if(form.dataset.completed || !form.elements.image.files.length)return;
        button.hidden=false;
        if(!button.disabled && form.reportValidity())form.requestSubmit();
      });
    }
  }
  else {
    const button=form.querySelector('[type="submit"]');button.disabled=true;
    group.transport.localReceipt(drawingTurn.id).then(receipt=>{
      if(receipt) showGroupReceipt(form,receipt);else button.disabled=false;
    }).catch(()=>{button.disabled=false;composerNotice('本机训练记录暂时无法读取。');});
  }
  return form;
}
function readClubPhoto(file) {
  if(decodedPhotos.has(file)) return decodedPhotos.get(file);
  const preview=(async()=>{
    if(file.size>=8*1024*1024) throw new Error('图片需要小于 8 MB。');
    if(file.type && !file.type.startsWith('image/')) throw new Error('请选择一张图片。');
    const reader=new FileReader();
    const src=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(new Error('图片读取失败，请再选一次。'));
      reader.readAsDataURL(file);
    });
    const image=new Image();
    image.src=src;
    try { await image.decode(); }
    catch { throw new Error('这张图无法打开，请换一张。'); }
    return {file,src};
  })();
  decodedPhotos.set(file,preview);
  return preview;
}
async function checkPracticeImage(form) {
  const input=form.elements.image;
  const file=input.files[0];
  const error=form.querySelector('[data-practice-error]');
  const preview=form.querySelector('.practice-image');
  const opener=form.querySelector('.proof-preview');
  const label=form.querySelector('.practice-picker span');
  if(practiceImages.get(form)===file && file && !preview.hidden) return true;
  practiceImages.set(form,file);
  preview.hidden=true;
  opener.hidden=true;
  label.textContent='添加截图';
  preview.removeAttribute('src');
  error.hidden=true;
  input.setCustomValidity('');
  if(!file && form.dataset.photoId){
    const src=group.transport.imageUrl(form.dataset.photoId);
    preview.src=src;preview.hidden=false;opener.hidden=false;
    opener.onclick=()=>openCompanionPanel(photoId({src,label:'训练截图'}),opener);
    label.textContent='更换截图';
    return true;
  }
  if(!file) return false;
  try {
    const photo=await readClubPhoto(file);
    if(input.files[0]!==file) return false;
    preview.src=photo.src;
    preview.hidden=false;
    opener.hidden=false;
    opener.onclick=()=>openCompanionPanel(photoId(photo),opener);
    label.textContent='更换截图';
    return true;
  } catch(problem) {
    if(input.files[0]!==file) return false;
    input.setCustomValidity(problem.message);
    error.textContent=problem.message;
    error.hidden=false;
    return false;
  }
}
async function submitClubPractice(form) {
  if(form.dataset.submitting||form.dataset.completed) return;
  const button=form.querySelector('button[type="submit"]');
  form.dataset.submitting='true';
  button.disabled=true;
  try {
    if(!await checkPracticeImage(form)||!form.reportValidity()) return;
    const fields=new FormData(form);
    const sport=String(fields.get('sport')).trim();
    if(!sport){
      form.elements.sport.value='';
      form.reportValidity();
      return;
    }
    if(window.clubChat) {
      await window.clubChat.submitTraining(form);
      headerAling('score',{play:true,settle:true});
      return;
    }
    const receipt=await group.transport.localReceipt(Number(form.dataset.source),{
      task:practiceTasks[fields.get('task')],sport,minutes:Number(fields.get('minutes')),
      status:'pending',label:'待审核',when:Date.now()
    },{note:String(fields.get('note') || ''),file:form.elements.image.files[0]});
    showGroupReceipt(form,receipt);
    headerAling('score',{play:true,settle:true});
  } catch(error) {
    const tip=form.querySelector('[data-practice-error]');
    if(tip){tip.textContent=error.message || '提交未确认，可以重试。';tip.hidden=false;}
  } finally {
    delete form.dataset.submitting;
    if(!form.dataset.completed) button.disabled=false;
  }
}
function showGroupReceipt(form,record) {
  form.dataset.completed='true';
  const receipt=document.createElement('div');receipt.className='practice-receipt';
  const text=document.createElement('p');text.textContent=record.sport+' · '+record.minutes+' 分钟';
  const status=document.createElement('span');status.className='status status-'+record.status;status.textContent=record.label;
  receipt.append(text,status);
  const link=document.createElement('a');link.className='section-link';link.textContent='查看我的训练记录';
  if(window.clubChat) {link.href=record.id?'../moments/'+encodeURIComponent(record.id):'../history';
    if(record.id)link.textContent='查看这条训练动态';}
  else {
    const id='practice-preview-'+form.dataset.source;
    if(!document.getElementById(id)) {
      const date=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',timeZone:'Asia/Shanghai'}).format(record.when);
      document.querySelector('.home-records').insertAdjacentHTML('afterbegin',`<div class="listrow" id="${id}" tabindex="-1"><div><strong>${esc(record.task)}</strong><p class="mono">${esc(record.sport)} · ${record.minutes} min · ${date}</p></div><span class="status status-pending">待审核</span></div>`);
    }
    link.href='#training';link.onclick=()=>window.addEventListener('hashchange',()=>requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:'center'})),{once:true});
  }
  form.closest('.card').querySelector('h2').textContent=window.clubChat?'训练已提交':'本机训练记录';form.replaceChildren(receipt,link);
}

const pitchSteps=[
  {runner:[.35,.70],second:[.53,.43],ball:[.35,.70],text:'持球人吸引防守，接应队友在斜前方给出传球线。'},
  {runner:[.45,.61],second:[.53,.43],ball:[.53,.43],text:'持球人把球传给接应队友，自己沿防守者身后启动。'},
  {runner:[.64,.37],second:[.53,.43],ball:[.64,.37],text:'接应队友将球送到前方空当，让跑动中的队友接回传。'},
];
function drawClubPitch(figure) {
  const index=Number(figure.dataset.pitch);
  const width=560,height=282;
  const canvas=figure.querySelector('canvas');
  const c=canvas.getContext('2d');
  c.fillStyle='#263d32';c.fillRect(0,0,width,height);
  c.strokeStyle='#a1b6a39d';c.lineWidth=2;
  c.strokeRect(15,15,width-30,height-30);
  c.beginPath();c.moveTo(width/2,15);c.lineTo(width/2,height-15);
  c.moveTo(width/2+36,height/2);c.arc(width/2,height/2,36,0,Math.PI*2);c.stroke();
  c.strokeRect(15,78,77,126);c.strokeRect(width-92,78,77,126);
  const position=([x,y])=>[x*width,y*height];
  const step=pitchSteps[index];
  const drawDot=(point,fill,label)=>{
    const [x,y]=position(point);
    c.fillStyle=fill;c.beginPath();c.arc(x,y,label?15:5.5,0,Math.PI*2);c.fill();
    if(label){c.fillStyle='#14221a';c.textAlign='center';c.textBaseline='middle';c.font='bold 15px sans-serif';c.fillText(label,x,y);}
  };
  if(index){
    const previous=pitchSteps[index-1];
    c.strokeStyle='#e3eda9';c.setLineDash([5,7]);
    c.beginPath();c.moveTo(...position(previous.runner));c.lineTo(...position(step.runner));c.stroke();
    c.setLineDash([]);
    c.strokeStyle='#fff9';c.beginPath();c.moveTo(...position(previous.ball));c.lineTo(...position(step.ball));c.stroke();
  }
  drawDot([.47,.57],'#e99e85','守');
  drawDot(step.runner,'#d9edab','1');
  drawDot(step.second,'#d9edab','2');
  drawDot([step.ball[0]+.036,step.ball[1]+.029],'#fff');
  figure.querySelector('[data-pitch-text]').textContent=step.text;
  figure.querySelector('[data-action="pitch-prev"]').disabled=index===0;
  figure.querySelector('[data-action="pitch-next"]').disabled=index===pitchSteps.length-1;
}
function clubPitch() {
  bot('',card('战术板 · 二过一',`<figure class="club-pitch" data-pitch="0">
    <canvas width="560" height="282" role="img" aria-label="二过一传跑示意" aria-describedby="pitch-${++uiCount}"></canvas>
    <figcaption id="pitch-${uiCount}" data-pitch-text aria-live="polite"></figcaption>
    <div class="actions">${btn('pitch-prev','上一步')}${btn('pitch-next','下一步',true)}</div>
  </figure>`));
}
function handleClubAction(button) {
  switch(button.dataset.action){
    case 'pitch-prev':
    case 'pitch-next': {
      const pitch=button.closest('[data-pitch]');
      pitch.dataset.pitch=Number(pitch.dataset.pitch)+(button.dataset.action==='pitch-next'?1:-1);
      drawClubPitch(pitch);return true;
    }
    default:return false;
  }
}
function isWholeWeek(text) {
  return /多维|周历|周安排|周计划/.test(text)&&/饮食|营养|恢复|多维|周历/.test(text) ||
    /训练/.test(text)&&/饮食|营养/.test(text)&&/恢复|比赛|这周|一周|下周/.test(text);
}
