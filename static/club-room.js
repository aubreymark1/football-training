(function connectTeamRoom() {
  async function api(path,options={}) {
    const response=await fetch(path,{...options,credentials:'same-origin',cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok || response.redirected) {
      const message=response.status===401 || response.redirected?'请重新登录球队账号。':
        response.status===413?'图片太大，请选择小于 8 MB 的图片。':
        response.status===400?'群消息或图片格式不受支持。':'暂时连不上球队群。';
      const error=new Error(data.error || message);error.status=response.status;throw error;
    }
    return data;
  }
  let credentials=null;
  function historyPage(key,id) {
    return api('group/history?'+key+'='+encodeURIComponent(id));
  }
  async function openRoom() {
    const entry=document.getElementById('room-entry-data');
    const opening=entry?JSON.parse(entry.textContent):await api('session?include=messages');
    credentials=opening.session;
    const linked=Number(new URLSearchParams(location.search).get('at'));
    if(Number.isSafeInteger(linked) && linked>0) opening.anchor={id:linked,offset:6};
    else try{opening.anchor=JSON.parse(sessionStorage.getItem('club-room-reading/'+location.pathname+'/'+credentials.me.id));}catch{}
    if(opening.anchor?.id>0 && opening.anchor.id<opening.feed.older) {
      opening.latest=opening.feed.messages.at(-1).id;
      opening.feed=await historyPage('around',opening.anchor.id);
    }
    entry?.remove();
    return opening;
  }
  async function sessionInfo(refresh=false) {
    if(refresh || !credentials) credentials=await api('session');
    return credentials;
  }
  async function post(text,photo,token,quote) {
    const {csrf}=await sessionInfo();
    const data=new FormData();
    data.append('csrf',csrf);data.append('token',token);data.append('message',text);
    if(quote!=null) data.append('quote',String(quote));
    if(photo) data.append('image',photo.file);
    return api('group/messages',{method:'POST',body:data});
  }
  async function react(id,key,active) {
    const {csrf}=await sessionInfo();
    return api('group/messages/'+id+'/reactions',{method:'POST',
      body:new URLSearchParams({csrf,key,active:active?'1':'0'})});
  }
  async function prepareTraining(form,id,taskId) {
    const initial=form.elements.task.selectedOptions[0].textContent;
    const button=form.querySelector('[type="submit"]');
    button.disabled=true;
    try {
      const slot=form.dataset.slot;
      const draftPath='group/messages/'+id+'/training'+(slot===undefined?'':'?slot='+encodeURIComponent(slot));
      const [{tasks,csrf},draft]=await Promise.all([sessionInfo(),api(draftPath)]);
      if(draft.record) {showGroupReceipt(form,draft.record);return;}
      form.dataset.source=id;
      const select=form.elements.task;
      select.replaceChildren(new Option('自主训练','free'));
      for(const task of tasks) select.add(new Option(task.title,String(task.id)));
      const requested=[...select.options].find(option=>taskId?option.value===String(taskId):option.text===initial);
      if(requested) select.value=requested.value;
      else {select.add(new Option('选择本周任务',''),0);select.value='';}
      if(form.dataset.compact){
        const details=form.querySelector('details');
        if(!select.value)details.open=true;
        else details.querySelector('summary').prepend(select.selectedOptions[0].text+' · ');
      }
      for(const [name,value] of [['csrf',csrf],['moments_notice','1'],['group_ticket',draft.ticket]]) {
        const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;form.append(input);
      }
      button.disabled=false;
    } catch(error) {
      const notice=form.querySelector('[data-practice-error]');notice.hidden=false;notice.textContent=error.message;
    }
  }
  async function submitTraining(form) {
    const fields=new FormData(form);
    fields.set('confirm','1');
    if(form.dataset.slot!==undefined){
      if(form.dataset.photoId)fields.set('photo_message',form.dataset.photoId);
      const result=await api('group/messages/'+form.dataset.source+'/actions/'+form.dataset.slot,{method:'POST',body:fields});
      showGroupReceipt(form,result.record);
      return;
    }
    const path=form.elements.task.value==='free'?'../free':'../submit/'+encodeURIComponent(form.elements.task.value);
    try {await fetch(path,{method:'POST',credentials:'same-origin',body:fields});}
    catch { /* The training service may still have committed the request. */ }
    const draft=await api('group/messages/'+form.dataset.source+'/training');
    if(!draft.record) throw new Error('网站还没有这条记录，请核对字段后重试。');
    showGroupReceipt(form,draft.record);
  }
  function imageUrl(id){return 'group/messages/'+id+'/image';}
  async function evidence(id) {
    const response=await fetch(imageUrl(id)+'?original=1',{credentials:'same-origin',cache:'no-store'});
    if(!response.ok) throw new Error('截图读取失败，请重新选择。');
    const blob=await response.blob(),type=blob.type.split('/')[1] || 'png';
    return new File([blob],'训练截图.'+type,{type:blob.type});
  }
  const actionPath=id=>'group/messages/'+id+'/actions';
  async function applyAction(id,slot,file,fields) {
    const {csrf}=await sessionInfo();
    const data=fields || new FormData();
    data.set('csrf',csrf);
    data.set('confirm','1');
    if(file)data.append('avatar',file);
    return api(actionPath(id)+'/'+slot,{method:'POST',body:data});
  }
  let catalog;
  async function workoutPlan(){
    if(!catalog)catalog=api('../workouts/catalog').then(data=>new Map(data.exercises.map(ex=>[ex.id,ex]))).catch(error=>{catalog=null;throw error;});
    const [plan,moves]=await Promise.all([api('../workouts/plan'),catalog]);
    return {plan,moves};
  }
  window.clubChat={openRoom,sessionInfo,post,react,receipts:id=>api(actionPath(id)),applyAction,
    replyThread:id=>api('group/messages/'+id+'/thread'),
    historyBefore:id=>historyPage('before',id),feed:(after,changes)=>api('group/messages?after='+after+'&reactions_after='+changes),imageUrl,evidence,prepareTraining,submitTraining,
    workoutPlan,workoutLogs:(thisWeek=false)=>api('../workouts/logs'+(thisWeek?'?period=this-week':''))};
})();

const alingStrips = {"expression":[["pet-assets/expression-0-128.5c3a2942b887bf1e.webp","pet-assets/expression-0.5c3a2942b887bf1e.webp"],["pet-assets/expression-1-128.5c3a2942b887bf1e.webp","pet-assets/expression-1.5c3a2942b887bf1e.webp"],["pet-assets/expression-2-128.5c3a2942b887bf1e.webp","pet-assets/expression-2.5c3a2942b887bf1e.webp"],["pet-assets/expression-3-128.5c3a2942b887bf1e.webp","pet-assets/expression-3.5c3a2942b887bf1e.webp"]],"assistant":[["pet-assets/assistant-0-128.9c524bfc77a33600.webp","pet-assets/assistant-0.9c524bfc77a33600.webp"],["pet-assets/assistant-1-128.9c524bfc77a33600.webp","pet-assets/assistant-1.9c524bfc77a33600.webp"],["pet-assets/assistant-2-128.9c524bfc77a33600.webp","pet-assets/assistant-2.9c524bfc77a33600.webp"],["pet-assets/assistant-3-128.9c524bfc77a33600.webp","pet-assets/assistant-3.9c524bfc77a33600.webp"]],"pitch":[["pet-assets/pitch-0-128.c94f9e0ce1ee1ed5.webp","pet-assets/pitch-0.c94f9e0ce1ee1ed5.webp"],["pet-assets/pitch-1-128.c94f9e0ce1ee1ed5.webp","pet-assets/pitch-1.c94f9e0ce1ee1ed5.webp"],["pet-assets/pitch-2-128.c94f9e0ce1ee1ed5.webp","pet-assets/pitch-2.c94f9e0ce1ee1ed5.webp"],["pet-assets/pitch-3-128.c94f9e0ce1ee1ed5.webp","pet-assets/pitch-3.c94f9e0ce1ee1ed5.webp"]],"touchline":[["pet-assets/touchline-0-128.fdc2a101e225177f.webp","pet-assets/touchline-0.fdc2a101e225177f.webp"],["pet-assets/touchline-1-128.fdc2a101e225177f.webp","pet-assets/touchline-1.fdc2a101e225177f.webp"],["pet-assets/touchline-2-128.fdc2a101e225177f.webp","pet-assets/touchline-2.fdc2a101e225177f.webp"],["pet-assets/touchline-3-128.fdc2a101e225177f.webp","pet-assets/touchline-3.fdc2a101e225177f.webp"]]};
const decodedStrips = new Map();
const alingActions = {
  idle:['expression',0,0,'叉腰、斜眼、眨一下眼',[[0,140],[1,180],[2,95],[3,180]]],
  listen:['expression',1,3,'偏头，伸手拢住耳朵',[[0,110],[1,140],[2,150],[3,220]]],
  think:['expression',2,3,'托着下巴想一想，再抬手示意',[[0,220],[1,220],[2,230],[3,180]]],
  reply:['expression',3,2,'挑眉摊手，得意一笑',[[0,140],[1,150],[2,260],[3,180]]],
  focus:['expression',2,0,'皱眉专注',[[0,240]]],
  wink:['assistant',0,0,'抬眉眨一只眼',[[0,155],[1,165],[2,260],[3,155]]],
  var:['assistant',1,2,'捂眼，突然从指缝偷看',[[0,185],[1,260],[2,260],[3,160]]],
  filing:['assistant',2,3,'掏夹板、低头记笔记、盖个章',[[0,160],[1,230],[2,180],[3,270]]],
  score:['assistant',3,2,'蹲一下再蹦起来庆祝',[[0,155],[1,135],[2,255],[3,180]]],
  dive:['pitch',0,3,'飞出去摔倒，睁一只眼偷瞄',[[0,185],[1,105],[2,240],[3,310]]],
  bicycle:['pitch',1,2,'起脚倒钩，落地后假装镇定',[[0,180],[1,130],[2,230],[3,260]]],
  turtle:['pitch',2,1,'缩进龟壳，再拔腿冲刺',[[0,175],[1,195],[2,155],[3,230]]],
  desert:['pitch',3,2,'热到吐舌头，举起两瓶水',[[0,190],[1,150],[2,300],[3,250]]],
  card:['touchline',0,2,'被罚下，反手掏一张更大的红牌',[[0,170],[1,170],[2,280],[3,225]]],
  sleep:['touchline',1,2,'等传球等睡着，被足球吓醒',[[0,140],[1,170],[2,370],[3,250]]],
  snack:['touchline',2,2,'掏出面包，一口啃下去',[[0,160],[1,150],[2,270],[3,180]]],
  video:['touchline',3,3,'把电视举过头顶要回放',[[0,155],[1,170],[2,160],[3,290]]],
};
const petReactions = ['dive','var','turtle','card','bicycle','sleep','desert','snack','video','wink'];
const alingReduceMotion = matchMedia('(prefers-reduced-motion:reduce)');
const alingHeaders = document.querySelectorAll('[data-aling-header]');
let currentAling = 'idle';
let nextPetReaction = 0;
let alingRestTimer;
let poseRevision=0;

function alingSprite(action = 'idle', standalone = false) {
  const [sheet,row,rest,label] = alingActions[action];
  return `<span class="aling-sprite" data-aling="${action}" role="img" aria-label="${label}" style="--sprite-col:${rest}">
    <img loading="lazy" decoding="async" src="${alingStrips[sheet][row][standalone ? 1 : 0]}" alt="" draggable="false" aria-hidden="true">
  </span>`;
}
function playAling(sprite) {
  const [,,rest,,beats]=alingActions[sprite.dataset.aling];
  const duration=beats.reduce((sum,[,hold])=>sum+hold,0);
  if (alingReduceMotion.matches) return duration;
  const image=sprite.firstElementChild;
  image.getAnimations().forEach(animation=>animation.cancel());
  let elapsed=0;
  const frame=(column,offset)=>({transform:`translateX(${-25*column}%)`,offset,easing:'steps(1,end)'});
  const keyframes=beats.map(([column,hold])=>{
    const keyframe=frame(column,elapsed/duration);
    elapsed+=hold;
    return keyframe;
  });
  keyframes.push(frame(rest,1));
  image.animate(keyframes,{duration});
  return duration;
}
async function headerAling(action = 'idle', {play = false, settle = false} = {}) {
  clearTimeout(alingRestTimer);
  currentAling=action;
  const revision=++poseRevision;
  if(assistantView.hidden) return;
  const [sheet,row]=alingActions[action];
  const url=alingStrips[sheet][row][0];
  if(!decodedStrips.has(url)) {
    const image=new Image();
    image.src=url;
    decodedStrips.set(url,image.decode().then(()=>image));
  }
  const pending=decodedStrips.get(url);
  try {await pending;}
  catch {
    if(decodedStrips.get(url)===pending) decodedStrips.delete(url);
    if(revision===poseRevision) currentAling=alingHeaders[0].firstElementChild?.dataset.aling || 'idle';
    return;
  }
  if(revision!==poseRevision || assistantView.hidden) return;
  let duration=0;
  for (const header of document.querySelectorAll('[data-aling-header],[data-pet-sprite]')) {
    if (header.firstElementChild?.dataset.aling!==action) header.innerHTML=alingSprite(action);
    if (play && header.getClientRects().length) duration=playAling(header.firstElementChild);
  }
  if (settle) {
    alingRestTimer=setTimeout(()=>headerAling(restingAling()),duration+260);
  }
}
function restingAling() {
  if(loadingPhoto || group.working) return 'think';
  if(activeDictation || groupQuestion(chat.value)!==null) return 'listen';
  if(messages.querySelector('[data-remote-state="running"]')) return 'think';
  if(messages.querySelector('.site-practice:not([data-completed])')) return 'filing';
  if(messages.querySelector('.fields button[type="submit"]:enabled')) return 'think';
  if(lastRoomMessage()?.dataset.pose==='focus') return 'focus';
  return 'idle';
}
function alingDraft() {
  const rest=restingAling();
  if(currentAling!==rest) headerAling(rest,{play:rest==='listen'});
}
function bindAling() {
  window.addEventListener('online',()=>{if(!assistantView.hidden) headerAling(restingAling());});
  for (const header of alingHeaders) {
    header.addEventListener('pointerenter',()=>{
      if (currentAling==='idle' && header.firstElementChild) playAling(header.firstElementChild);
    });
  }
  setInterval(()=>{
    if (currentAling!=='idle' || document.hidden || alingReduceMotion.matches) return;
    for (const header of document.querySelectorAll('[data-aling-header],[data-pet-sprite]')) {
      if (header.getClientRects().length && header.firstElementChild) playAling(header.firstElementChild);
    }
  },10000);
  alingReduceMotion.addEventListener('change', ()=>{
    if (alingReduceMotion.matches) {
      for (const image of document.querySelectorAll('.aling-sprite img')) {
        image.getAnimations().forEach(animation=>animation.cancel());
      }
    }
  });
}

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
  if(supplied){
    const label=document.createElement('label');label.className='field';label.textContent='训练日期';
    const date=document.createElement('input');date.type='date';date.name='trained_on';date.value=supplied.trained_on || '';
    label.append(date);form.prepend(label);
  }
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
    if(!supplied.trained_on)details.append(form.elements.trained_on.closest('label'));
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
    void window.clubChat.prepareTraining(form,drawingTurn.id,supplied?.task_id);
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
  const text=document.createElement('p');text.textContent=[record.trained_on,record.sport,record.minutes+' 分钟'].filter(Boolean).join(' · ');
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

function workoutLink(label,path='',proposal=null){
  const base=window.clubChat?'../workouts':'https://lingnanunited.site/football/workouts';
  const fragment=proposal?'#room-plan='+encodeURIComponent(JSON.stringify(proposal)):'';
  return '<a class="smallbtn" href="'+esc(base+path+fragment)+'">'+esc(label)+'</a>';
}

function lessonWorkoutLink(goal,minutes,experience,blocks){
  const times=splitTime(minutes,lessonData[goal].duration);
  const focus={tech:'skill',endurance:'engine',strength:'strength',speed:'speed'}[goal];
  const row=(id,sets,target,rest=0)=>({id,sets,target,rest,kg:0});
  const items=blocks.map(([,name],i)=>{
    if(i===0)return row(goal==='endurance'?'easy-run':'dynamic-warmup',1,times[i]);
    if(goal==='endurance' && i===2)return row('cooldown-walk',1,times[i]);
    if(goal==='endurance' && i===1 && experience==='new')return row('easy-run',1,times[i]);
    const custom={...row('custom',1,times[i]),name,focus,unit:'min'};
    if(i===1 && minutes===30){
      if(goal==='tech')Object.assign(custom,{sets:2,target:4,rest:120});
      if(goal==='endurance' && experience!=='new')Object.assign(custom,{sets:4,target:2,rest:120});
    }
    return custom;
  });
  return workoutLink('带到个人训练场','',{title:minutes+' 分钟 · '+goals[goal],items});
}

function showPersonalWorkout(text){
  const add=text.match(/^(?:请|麻烦|帮我|请帮我|影帝|把|将|给我|\s)*(.+?)(?:加到|加入|添加到|放进|放到|存入|保存到)(?:我[的]?|今天的|今日的|个人|的|\s)*(?:训练场|今日计划)[。！!\s]*$/s)
    || text.match(/(?:训练场|今日计划)[里中]?(?:加入|添加|加上|加|录入)[：:\s]*(.+)$/s);
  if(add){
    const prescription=add[1].trim().replace(/^(?:帮我|把|将)\s*/,'').replace(/[。！!]+$/,'');
    bot('',card('加入今日计划','<p>'+esc(prescription)+'</p><div class="actions">'+workoutLink('去训练场核对动作','',{text:prescription})+'</div>'),'filing');
    return;
  }
  const review=/复盘|分析|训练量|训练负荷|练得怎么样|训练怎么样|看看(?:我(?:的)?(?:最近|本周|这周)|最近|本周|这周)(?:的)?训练/.test(text);
  const logs=review||/手记|训练记录|练了什么/.test(text);
  const thisWeek=/本周|这周/.test(text);
  const title=review?(thisWeek?'本周训练复盘':'最近训练复盘'):logs?'我的训练手记':'我的今日计划';
  if(!window.clubChat){
    bot('',card(title,'<div class="actions">'+workoutLink(logs?'在官网看我的手记':'打开官网个人训练场',logs?'/history':'')+'</div>'),'filing');
    return;
  }
  const node=bot('',card(title,'<details class="source personal-workout"><summary>查看'+(logs?(thisWeek?'本周手记':'最近手记'):'计划动作')+'</summary><div data-private-workout aria-live="polite"></div></details><div class="actions">'+workoutLink(logs?'打开训练手记':'打开个人训练场',logs?'/history':'')+'</div>'),'filing');
  const details=node.querySelector('.personal-workout'), content=details.lastElementChild;
  let version=0;
  async function readMine(){
    const current=++version;
    if(!details.open)return;
    const owner=String(drawingTurn?.requester ?? node.dataset.owner);
    if(owner!==String(group.me?.id))return;
    const pinned=()=>node===lastRoomMessage() && atEndOfChat();
    const followLoading=pinned();
    content.textContent='读取中…';
    if(followLoading)chatScroller().scrollTop=chatScroller().scrollHeight;
    let follow;
    try{
      const result=logs?await window.clubChat.workoutLogs(thisWeek):await window.clubChat.workoutPlan();
      if(current!==version || !node.isConnected || owner!==String(group.me?.id))return;
      follow=pinned();
      content.replaceChildren();
      const list=document.createElement('ul');
      if(logs){
        if(review && result.logs.length){
          const records=/上次/.test(text)?result.logs.slice(0,1):result.logs;
          const seconds=records.reduce((n,x)=>n+x.seconds,0),sets=records.reduce((n,x)=>n+x.totals.sets,0);
          const duration=seconds>=60?Math.floor(seconds/60)+' 分钟'+(seconds%60?' '+seconds%60+' 秒':''):seconds+' 秒';
          const headline=document.createElement('strong');
          headline.textContent=(thisWeek?'本周':'最近')+' '+records.length+' 次 · '+duration+' · 实做 '+sets+' 组';
          content.append(headline);
          const rated=records.filter(x=>Number.isFinite(x.session_load));
          if(rated.length || /负荷/.test(text)){
            const load=document.createElement('p');
            load.textContent=rated.length?'已填用力评分的 '+rated.length+'/'+records.length+' 次，训练负荷合计 '+rated.reduce((n,x)=>n+x.session_load,0)+' 单位。':'补上训练用力评分后，可以估算训练负荷。';
            content.append(load);
          }
          result.logs=records;
        }
        for(const log of result.logs){
          const li=document.createElement('li'),link=document.createElement('a');
          link.href='../workouts/logs/'+encodeURIComponent(log.id);
          link.textContent=log.title+' · '+log.created.slice(5,10)+' · 实做 '+log.totals.sets+' 组';
          const repeat=document.createElement('a');
          repeat.className='section-link';repeat.textContent='沿用原计划';
          repeat.href='../workouts#room-plan='+encodeURIComponent(JSON.stringify({logId:log.id}));
          li.append(link,' · ',repeat);list.append(li);
        }
      }else{
        const heading=document.createElement('strong');heading.textContent=result.plan.title;content.append(heading);
        const units={reps:'次',sec:'秒',min:'分钟',m:'米',km:'公里'};
        for(const row of result.plan.items){
          const ex=result.moves.get(row.id)||row,li=document.createElement('li');
          const weight=row.assist_kg!==undefined?' · 助力 '+row.assist_kg+' kg':row.kg?' · '+row.kg+' kg':'';
          let sets=row.sets+' 组';
          if(row.sides){
            const left=row.sides.filter(side=>side==='left').length,right=row.sets-left;
            sets=left===right?'每侧 '+left+' 组':'左 '+left+' 组 · 右 '+right+' 组';
          }
          li.textContent=(ex.name||row.id)+' · '+sets+' × '+row.target+' '+units[row.unit||ex.unit]+weight+(row.per_set?'（有逐组调整）':'');
          list.append(li);
        }
      }
      if(list.children.length)content.append(list);
      else content.append(logs?'还没有完成的训练手记。':'今天还没有安排动作。');
    }catch(error){
      if(current!==version)return;
      follow=pinned();content.textContent=error.message;
    }
    if(follow)chatScroller().scrollTop=chatScroller().scrollHeight;
  }
  details.addEventListener('toggle',readMine);
  if(group.hydrated)details.open=true;
}

const identityButton=document.getElementById('identity');
const companionPanel=document.getElementById('companion-panel');
const panelTitle=document.getElementById('panel-title');
const panelContent=document.getElementById('panel-content');
const photoInput=document.getElementById('chat-photo');
const attachmentDraft=document.getElementById('attachment-draft');
const attachmentStatus=document.getElementById('composer-status');
const micButton=document.getElementById('dictate');
const SpeechInput=window.SpeechRecognition || window.webkitSpeechRecognition;
const sentPhotos=new Map();
const photoIds=new WeakMap();
let draftPhoto=null;
let loadingPhoto=null;
let activeDictation=null;
let panelOpener=null;
let panelReturnScroll=null;
let afterPanelClose=null;
let panelClosing=false;

function composerNotice(text='') {
  attachmentStatus.textContent=text;
  attachmentStatus.hidden=!text;
}
function resetDraftPhoto() {
  loadingPhoto=null;
  draftPhoto=null;
  photoInput.value='';
  attachmentDraft.hidden=true;
  attachmentDraft.querySelector('img').removeAttribute('src');
  syncComposer();
}
async function stagePhoto(file) {
  if(!file) return;
  if(draftPhoto) resetDraftPhoto();
  const selection={file};
  loadingPhoto=selection;
  headerAling('think',{play:true});
  composerNotice();
  syncComposer();
  try {
    const photo=await readClubPhoto(file);
    if(loadingPhoto!==selection) return;
    draftPhoto=photo;
    attachmentDraft.querySelector('img').src=photo.src;
    attachmentDraft.hidden=false;
  } catch(error) {
    if(loadingPhoto===selection) composerNotice(error.message);
  } finally {
    if(loadingPhoto===selection) {
      loadingPhoto=null;
      photoInput.value='';
      if(currentAling==='think') headerAling(restingAling());
      syncComposer();
    }
  }
}
function attachToPractice(form,photo) {
  if(!form?.isConnected || form.dataset.completed || form.dataset.submitting) return false;
  const transfer=new DataTransfer();
  transfer.items.add(photo.file);
  form.elements.image.files=transfer.files;
  void checkPracticeImage(form);
  return true;
}
function practiceLabel(form) {
  const sport=form.elements.sport.value || form.elements.task.selectedOptions[0].text;
  return [sport,form.elements.minutes.value && form.elements.minutes.value+' 分钟'].filter(Boolean).join(' · ');
}
function practiceStatus(form) {
  if(!form.dataset.photoId && !form.elements.image.files.length) return '待补截图';
  return form.matches(':valid')?'待确认':'待补训练信息';
}
function photoId(photo) {
  if(photoIds.has(photo.file || photo)) return photoIds.get(photo.file || photo);
  const id='photo-'+(sentPhotos.size+1);
  sentPhotos.set(id,photo);
  photoIds.set(photo.file || photo,id);
  return id;
}
function addSentPhoto(message,photo) {
  const id=photoId(photo);
  const button=document.createElement('button');
  button.type='button';button.className='chat-photo';button.dataset.photo=id;
  button.setAttribute('aria-label','放大这张图片');
  button.setAttribute('aria-haspopup','dialog');
  const img=document.createElement('img');
  img.loading='lazy';img.src=photo.src;img.alt='发送的图片';
  button.append(img);
  button.onclick=()=>openCompanionPanel(id,button);
  message.prepend(button);
}
function syncInputTools() {
  const hasContent=Boolean(chat.value.trim() || draftPhoto);
  const useMic=Boolean(SpeechInput && (!hasContent || activeDictation) && !loadingPhoto);
  micButton.hidden=!useMic;
  sendButton.hidden=useMic;
  sendButton.disabled=!hasContent || !group.transport || Boolean(loadingPhoto || activeDictation || group.sending);
}
function finishDictation(cancel=false) {
  if(!activeDictation) return;
  const session=activeDictation;
  activeDictation=null;
  session.engine.onresult=session.engine.onerror=session.engine.onend=session.engine.onstart=null;
  if(cancel) chat.value=session.before;
  try {session.engine.abort();} catch {}
  micButton.setAttribute('aria-pressed','false');
  micButton.setAttribute('aria-label','语音输入');
  micButton.title='语音输入';
  chat.placeholder=session.placeholder;
  chat.readOnly=false;
  syncComposer();alingDraft();
}
function toggleDictation() {
  if(activeDictation) {
    try {activeDictation.engine.stop();} catch {finishDictation();}
    return;
  }
  composerNotice();
  try {
    const engine=new SpeechInput();
    const session={engine,before:chat.value,placeholder:chat.placeholder};
    activeDictation=session;
    engine.lang=document.documentElement.lang;
    engine.interimResults=true;
    engine.continuous=false;
    chat.readOnly=true;chat.placeholder='正在听…';
    micButton.setAttribute('aria-pressed','true');
    micButton.setAttribute('aria-label','结束语音输入');
    micButton.title='结束语音输入';
    syncComposer();
    engine.onstart=()=>headerAling('listen',{play:true});
    engine.onresult=event=>{
      chat.value=session.before+Array.from(event.results,result=>result[0].transcript).join('');
      syncComposer();
    };
    engine.onerror=event=>{
      const hint={'not-allowed':'麦克风权限未开启，可以继续打字。','service-not-allowed':'浏览器语音识别未开启，可以继续打字。','audio-capture':'没有找到可用的麦克风。','no-speech':'没听清，再说一次？',network:'语音识别连接失败，可以继续打字。'};
      if(event.error!=='aborted') composerNotice(hint[event.error] || '语音输入暂时不可用，可以继续打字。');
      finishDictation();
    };
    engine.onend=()=>finishDictation();
    engine.start();
  } catch {
    finishDictation();
    composerNotice('语音输入暂时不可用，可以继续打字。');
  }
}
function jumpToMessage(message) {
  if(!message?.isConnected || assistantView.hidden) return;
  readFromMessage(message);
  message.tabIndex=-1;
  message.focus({preventScroll:true});
  const previous=messages.querySelector('.located-message');
  previous?.classList.remove('located-message');
  message.classList.add('located-message');
  clearTimeout(jumpToMessage.timer);
  jumpToMessage.timer=setTimeout(()=>message.classList.remove('located-message'),1100);
}
function positionCompanionPanel() {
  const mode=companionPanel.dataset.mode;
  if(mode==='image' || !mode || matchMedia('(max-width:959px)').matches) return;
  const anchor=identityButton.getBoundingClientRect();
  const width=companionPanel.offsetWidth;
  const x=anchor.left+(anchor.width-width)/2;
  companionPanel.style.setProperty('--panel-top',Math.round(anchor.bottom+7)+'px');
  companionPanel.style.setProperty('--panel-left',Math.round(Math.max(8,Math.min(x,innerWidth-width-8)))+'px');
}
function openCompanionPanel(mode,opener) {
  if(companionPanel.open) return;
  finishDictation();
  panelReturnScroll=atEndOfChat()?'end':chatScroller().scrollTop;
  panelOpener=opener;
  history.pushState({clubPanel:true},'','#agent/'+mode);
  renderRoute();
}
function closeCompanionPanel(after) {
  if(!companionPanel.open || panelClosing) return;
  panelClosing=true;
  afterPanelClose=typeof after==='function'?after:null;
  if(history.state?.clubPanel) history.back();
  else {
    history.replaceState(null,'','#agent');
    renderRoute();
  }
}
function panelRows(items,title) {
  if(!items.length) return;
  if(title) {
    const heading=document.createElement('h3');heading.textContent=title;panelContent.append(heading);
  }
  const list=document.createElement('ul');list.className='panel-list';
  for(const {label,detail,target,openTrail} of items) {
    const li=document.createElement('li'),button=document.createElement('button'),name=document.createElement('span');
    button.className='panel-row';button.type='button';name.textContent=label;
    if(detail) {const small=document.createElement('small');small.textContent=detail;name.append(small);}
    button.append(name);button.onclick=()=>closeCompanionPanel(()=>{
      if(openTrail)target.querySelector('.reply-trail').open=true;
      jumpToMessage(target);
    });
    li.append(button);list.append(li);
  }
  panelContent.append(list);
}
function renderProfile() {
  const cards=[...messages.querySelectorAll('.message.bot:has(.card)')].reverse();
  const pending=messages.querySelectorAll('.site-practice:not([data-completed])');
  const last=cards[0];
  const waiting=pending.length?practiceStatus(pending[pending.length-1]):'';
  const statusText={'待确认':'等你确认训练','待补截图':'等你的训练截图','待补训练信息':'等你补训练信息'};
  const lastReceipt=last?.querySelector('.practice-receipt .status');
  const status=(group.working?'影帝在想…':statusText[waiting]) || (lastReceipt?'训练已提交 · '+lastReceipt.textContent:'场边待命');
  panelContent.innerHTML='<div class="profile-line"><button type="button" class="profile-pet" aria-label="逗一下"><span data-pet-sprite aria-hidden="true"></span><span class="pet-cue">逗一下</span></button><div><strong></strong><small>岭南联队 · 球队助手</small></div></div>';
  panelContent.querySelector('strong').textContent=status;
  const pet=panelContent.querySelector('.profile-pet');
  pet.querySelector('[data-pet-sprite]').innerHTML=alingSprite(currentAling);
  pet.onclick=()=>{
    const action=petReactions[nextPetReaction];
    nextPetReaction=(nextPetReaction+1)%petReactions.length;
    headerAling(action,{play:true,settle:true});
  };
  panelContent.querySelector('.profile-line small').textContent=mascotName+' · '+group.scope;
  groupRoster();
  const themeControl=document.createElement('button');
  themeControl.type='button';themeControl.className='panel-theme';
  themeControl.textContent=themeButton.getAttribute('aria-label');
  themeControl.onclick=()=>{themeButton.click();themeControl.textContent=themeButton.getAttribute('aria-label');};
  panelContent.append(themeControl);
  const entries=[];
  for(const message of cards) {
    const form=message.querySelector('form'), receipt=message.querySelector('.practice-receipt');
    if(!receipt && form && !form.querySelector('button[type="submit"]:enabled')) continue;
    const label=receipt?receipt.querySelector('p').textContent:form?.matches('.site-practice')?practiceLabel(form):message.querySelector('h2').textContent;
    const detail=receipt?receipt.querySelector('.status').textContent:form?.matches('.site-practice')?practiceStatus(form):form?'待补充':'';
    entries.push({label,detail,target:message});
  }
  panelRows(entries,'最近事项');
  const privateReplies=[...messages.querySelectorAll('.message:has(.reply-trail)')].reverse();
  panelRows(privateReplies.map(target=>{
    const item=group.turns.get(Number(target.dataset.groupId)).item;
    return {label:item.privateFor?'回复'+item.privateFor:'回复我',detail:roomTime.format(item.sentAt),target,openTrail:true};
  }),'已载入的私下回复（'+privateReplies.length+'）');
}
function syncCompanionPanel(mode) {
  if(!mode) {
    if(!companionPanel.open) return;
    companionPanel.close();
    companionPanel.style.removeProperty('--drag-y');
    identityButton.setAttribute('aria-expanded','false');
    panelContent.replaceChildren();
    panelClosing=false;
    if(!assistantView.hidden && panelReturnScroll!==null) {
      chatScroller().scrollTop=panelReturnScroll==='end'?chatScroller().scrollHeight:panelReturnScroll;
    }
    panelReturnScroll=null;
    if(afterPanelClose) afterPanelClose();
    else if(!assistantView.hidden) panelOpener?.focus({preventScroll:true});
    panelOpener=afterPanelClose=null;
    return;
  }
  if(companionPanel.open && companionPanel.dataset.route===mode) return;
  const photo=sentPhotos.get(mode);
  panelClosing=false;
  companionPanel.dataset.mode=photo?'image':mode;
  companionPanel.dataset.route=mode;
  panelContent.replaceChildren();
  panelTitle.textContent=photo?'群聊图片':agentTitle.textContent;
  identityButton.setAttribute('aria-expanded',String(mode==='profile'));
  if(photo) {
    const img=document.createElement('img');img.className='panel-image';img.src=photo.src;img.alt=photo.file?.name || photo.label || '群聊图片';panelContent.append(img);
  } else renderProfile();
  if(!companionPanel.open) companionPanel.showModal();
  positionCompanionPanel();
  if(mode==='profile' && group.started) void syncGroup(true);
}
function bindChatInteractions() {
  identityButton.onclick=()=>openCompanionPanel('profile',identityButton);
  companionPanel.querySelector('.panel-close').onclick=()=>closeCompanionPanel();
  companionPanel.addEventListener('cancel',event=>{event.preventDefault();closeCompanionPanel();});
  companionPanel.addEventListener('click',event=>{
    if(event.target!==companionPanel) return;
    const r=companionPanel.getBoundingClientRect();
    if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) closeCompanionPanel();
  });
  const grip=companionPanel.querySelector('.panel-head');
  let drag=null;
  grip.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0 || event.target.closest('button') || companionPanel.dataset.mode==='image' || !matchMedia('(max-width:959px)').matches) return;
    drag={id:event.pointerId,y:event.clientY};grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove',event=>{
    if(drag?.id===event.pointerId) companionPanel.style.setProperty('--drag-y',Math.max(0,event.clientY-drag.y)+'px');
  });
  function endDrag(event) {
    if(drag?.id!==event.pointerId) return;
    const dy=event.clientY-drag.y;
    drag=null;companionPanel.style.removeProperty('--drag-y');
    if(event.type==='pointerup' && dy>grip.offsetHeight*.7) closeCompanionPanel();
  }
  grip.addEventListener('pointercancel',endDrag);
  grip.addEventListener('pointerup',endDrag);
  window.addEventListener('resize',positionCompanionPanel);
  document.getElementById('add-photo').onclick=()=>photoInput.click();
  photoInput.onchange=()=>stagePhoto(photoInput.files[0]);
  document.getElementById('remove-photo').onclick=()=>{resetDraftPhoto();composerNotice();document.getElementById('add-photo').focus({preventScroll:true});};
  composer.addEventListener('paste',event=>{
    const file=[...event.clipboardData.files].find(f=>f.type.startsWith('image/'));
    if(file) {event.preventDefault();void stagePhoto(file);}
  });
  composer.addEventListener('dragover',event=>{
    if(!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();event.dataTransfer.dropEffect='copy';composer.classList.add('drag-over');
  });
  composer.addEventListener('dragleave',event=>{if(!composer.contains(event.relatedTarget)) composer.classList.remove('drag-over');});
  composer.addEventListener('drop',event=>{
    composer.classList.remove('drag-over');
    if(!event.dataTransfer.files.length) return;
    event.preventDefault();void stagePhoto(event.dataTransfer.files[0]);
  });
  micButton.onclick=toggleDictation;
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && activeDictation) {event.preventDefault();finishDictation(true);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finishDictation();});
  window.addEventListener('pagehide',()=>finishDictation());
}

const stickerPack={
  "actor": [
    ["dive","草皮先动的","假摔|跳水|草皮先|骗点|影帝倒地","人还没碰我，草皮先把我放倒了。"],
    ["var","我没眼看","捂眼|没眼看|睁一只眼","我捂得很严，指缝是导播开的。"],
    ["bicycle","倒钩未遂","倒钩|倒挂金钩","人倒了，钩也做了。球你们自己联系。"],
    ["card","反向罚下","红牌|罚下|主裁|掏牌","你掏红的？巧了，我这张比你大。"],
    ["turtle","龟速超跑","龟速|神龟|超跑|龟壳","启动确实慢了点。尾灯你看清了吗？"],
    ["desert","双瓶续命","骆驼|沙漠|双瓶|渴了","别问我为啥背两瓶。技术特点。"],
    ["sleep","传醒我","催眠|传控|睡着|倒脚|困了","传到前场叫我，我先眯个上半场。"],
    ["snack","边线开饭","吃瓜|看戏|开饭|饿了|面包","你们先对线，我这边半场开饭。"],
    ["video","回放给我","回放|var|划线|慢镜头","导播，倒回去。我要换个角度继续嘴硬。"],
    ["score","滑跪预备","滑跪|绝杀|进球了|帽子戏法","助攻算你的，滑跪这十米算我的。"],
    ["reply","就你有嘴","嘴硬|摊手|串子|拱火","我就摊个手，你们怎么还开发布会了？"],
    ["wink","懂的都懂","眨眼|懂的都懂|暗示|懂我","这球没剧本。我只是提前眨了下眼。"],
    ["listen","大点声","听不见|大点声|听我说|听好了","刚才谁说我越位？过来，对着我这只角说。"],
    ["think","战术沉思","沉思|思考人生|沉默了","我在读比赛。刚才那页粘住了。"],
    ["filing","记小本本","记下了|记仇|记账|小本本","记下了。赛后采访我连标点都给你念。"],
    ["idle","叉腰首发","叉腰|站桩|摆造型","本场跑动两步，全是为了站进镜头。"]
  ],
  "terrace": [
    ["butter","黄油手","黄油手|奶油手|脱手|漏勺","这手套拿去煎蛋，锅都不用放油。"],
    ["bus","大巴焊门","摆大巴|摆巴士|大巴|铁桶阵","司机呢？把手刹也拉上，他们还想进一个。"],
    ["pancake","饼到嘴边","吐饼|喂饼|吃饼|空门不进","饼都喂到扁桃体了，你还能给我吐成角球。"],
    ["post","门柱工伤","打铁|门柱|横梁|门框","门柱叫我转告你，明天它请工伤假。"],
    ["offside","鞋尖越位","越位|提前启动","人没越，鞋大了半码。找装备主管去。"],
    ["rocket","看台收球","踢飞|飞机|高射炮|看台|上天台|打飞","建议把球童编制挪两个到停车场。"],
    ["cooler","饮水机金球","饮水机|替补席|板凳|没上场","出场零分钟，桶装水整个赛季零封。"],
    ["dryer","吹风机启动","吹风机|更衣室|发火","更衣室门一关，湿球衣三秒就干。"],
    ["sheep","传控摇篮曲","摇篮曲|横传|来回传|西式催眠","这脚回传有哄睡专利吗？我想给枕头联名。"],
    ["rain","客场雨夜","雨战|雨夜|下雨|湿滑","球还没开，袜子已经踢满九十分钟。"],
    ["concrete","意式水泥","链式防守|混凝土|意式|水泥","你们禁区这堵墙，物业批过吗？"],
    ["flask","野球养生局","保温杯|养生局|枸杞|野球","金杯拿去插花，我的枸杞只认原装杯。"],
    ["banana","手搓香蕉球","香蕉球|圆月弯刀|弧线","这弧线谁画的？圆规赛后记得来尿检。"],
    ["camera","角旗合影","角旗|合影|抢镜","人可以越位，镜头里的中心位得是我的。"],
    ["board","战术鬼才","战术板|战术大师|玄学|白板","箭头绕了三圈，最后还是把球给最快的。"],
    ["wok","这锅我背","背锅|甩锅|我的锅|赖我","锅我背。你射门要有甩锅这么准，早进了。"]
  ],
  "emoji":{"😂":"笑哭","❤️":"红心","⚽":"足球","🔥":"火热","🐐":"山羊","🟥":"红牌","👏":"鼓掌","🫡":"敬礼","👀":"围观","🤡":"小丑","🥲":"含泪微笑","🤝":"握手"},
  "request":"表情包|梗图|贴纸|动图|发(?:个|张|一个|一张)?表情|sticker|meme",
  "compose":"做|整张|自制|生成|制作|画|配字|配文|加字|写上|上面写",
  "caption":"(?:配字|配文|加字|写上|上面写)\\s*[：:，,]?\\s*(?:「([^」]+)」|『([^』]+)』|“([^”]+)”|\u0022([^\u0022]+)\u0022|(.+))",
  "again":"^(?:(?:再|还想|又)(?:来|发|整|要)|换)(?:一?[个张套种]|个新的)?(?:呗|吧|看看)?[！!。？? ]*$",
  "serious":"受伤|伤病|疼|痛|扭伤|拉伤|撞头|脑震荡|不舒服|晕|骨折|就医|康复|术后|恢复|过敏|饮食|营养|怎么练|怎么防|怎么办|如何|为什么|训练计划|训练设计|请假|练习方法|战术分析",
  "roast":"锐评|吐槽|调侃|整活|开喷|开串|开麦|喷我|损我|来点狠的|嘴臭|毒舌|开个玩笑|(?:说|讲|来|接)(?:一?个|点)(?:足球)?(?:笑话|梗)",
  "social":"哈哈|笑死|笑不活|又|嘴硬|离谱|你评评|草皮先|大巴焊|空门不进|上看台|打上看台|真有你的|^.{0,12}[！!]+$"
}
;
const illustratedStickers=[...stickerPack.actor,...stickerPack.terrace];
const stickerIndex=new Map();
for(const section of ['actor','terrace']) {
  stickerPack[section].forEach(([key,name],index)=>stickerIndex.set(key,{section,name,index}));
}
const reactionOrder=[...stickerIndex.keys(),...Object.keys(stickerPack.emoji)];
const stickerName=key=>stickerIndex.get(key)?.name || stickerPack.emoji[key] || key;

function stickerArt(key) {
  const art=document.createElement('span'),data=stickerIndex.get(key);
  art.setAttribute('aria-hidden','true');
  if(data) {
    art.className='sticker-art art-'+data.section;
    art.style.backgroundPosition=(data.index%4*100/3)+'% '+(Math.floor(data.index/4)*100/3)+'%';
  } else {art.className='sticker-art art-emoji';art.textContent=key;}
  return art;
}
function makePostedSticker(key,caption,standalone) {
  const sticker=document.createElement('div');
  sticker.className='posted-sticker';sticker.dataset.sticker=key;
  sticker.setAttribute('aria-label','表情包「'+stickerName(key)+'」');sticker.setAttribute('role','img');
  if(stickerIndex.get(key).section==='actor') {
    sticker.innerHTML=alingSprite(key,standalone);
    sticker.onpointerenter=()=>playAling(sticker.firstElementChild);
  } else sticker.append(stickerArt(key));
  if(caption) {
    sticker.classList.add('captioned-sticker');
    const words=document.createElement('span');words.className='meme-caption';words.textContent=caption;
    sticker.append(words);sticker.setAttribute('aria-label','表情包「'+stickerName(key)+'」，配字「'+caption+'」');
  }
  return sticker;
}

const picker=document.createElement('div');
picker.id='reaction-picker';picker.setAttribute('role','dialog');picker.setAttribute('aria-label','选择消息回应');
picker.hidden=true;document.body.append(picker);
const quickReactions=['dive','card','butter','post','😂'];
const reactionWrites=new Set();
let picking=null;
function closeReactionPicker(restore=false) {
  const opener=picking?.opener;
  if(!picking) return;
  group.turns.get(picking.id)?.node.querySelector('.reaction-trigger')?.setAttribute('aria-expanded','false');
  picking=null;picker.hidden=true;picker.replaceChildren();
  if(restore && opener?.isConnected) opener.focus({preventScroll:true});
}
function placeReactionPicker() {
  if(!picking) return;
  const rect=picking.anchor.getBoundingClientRect(), scroll=document.getElementById('assistant-scroll').getBoundingClientRect();
  const box=picker.getBoundingClientRect(),vv=window.visualViewport;
  const left=vv?.offsetLeft||0, top=vv?.offsetTop||0, h=vv?.height||innerHeight, w=vv?.width||innerWidth;
  const lo=Math.max(left+8,scroll.left+8),hi=Math.min(left+w-8,scroll.right-8);
  const x=picking.mine?rect.right-box.width:rect.left;
  const y=rect.top-box.height-7>=top+8?rect.top-box.height-7:
    rect.bottom+7+box.height<=top+h-8?rect.bottom+7:top+(h-box.height)/2;
  picker.style.left=Math.max(lo,Math.min(x,hi-box.width))+'px';
  picker.style.top=Math.max(top+8,Math.min(y,top+h-box.height-8))+'px';
}
function reactionOption(key,withLabel) {
  const button=document.createElement('button');button.type='button';
  button.className='reaction-option';button.dataset.reactionKey=key;
  button.title=stickerName(key);button.setAttribute('aria-label',stickerName(key));
  button.setAttribute('aria-pressed',String(Boolean(group.reactions.get(picking.id)?.items.find(r=>r.key===key)?.mine)));
  button.append(stickerArt(key));
  if(withLabel) {const label=document.createElement('span');label.className='sticker-label';label.textContent=stickerName(key);button.append(label);}
  button.onclick=()=>{const id=picking.id;closeReactionPicker(true);void toggleMessageReaction(id,key);};
  return button;
}
function showReactionChoices(section) {
  picker.replaceChildren();picker.classList.toggle('expanded',Boolean(section));
  if(!section) {
    const quick=document.createElement('div');quick.className='quick-reactions';
    quick.append(...quickReactions.map(key=>reactionOption(key,false)));
    const more=document.createElement('button');more.type='button';more.className='reaction-more';
    more.textContent='＋';more.title='更多表情';more.setAttribute('aria-label','更多表情');
    more.onclick=()=>{showReactionChoices('actor');picker.querySelector('[aria-pressed="true"]').focus({preventScroll:true});};
    quick.append(more);picker.append(quick);
  } else {
    const tabs=document.createElement('div');tabs.className='sticker-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','表情分类');
    for(const [key,label] of [['actor','影帝'],['terrace','球场梗'],['emoji','常用']]) {
      const tab=document.createElement('button');tab.type='button';tab.textContent=label;tab.dataset.section=key;
      tab.setAttribute('aria-pressed',String(key===section));
      tab.onclick=()=>{showReactionChoices(key);picker.querySelector('[data-section="'+key+'"]').focus({preventScroll:true});};tabs.append(tab);
    }
    const grid=document.createElement('div');grid.className='sticker-grid';
    const keys=section==='emoji'?Object.keys(stickerPack.emoji):stickerPack[section].map(r=>r[0]);
    grid.append(...keys.map(key=>reactionOption(key,true)));picker.append(tabs,grid);
  }
  placeReactionPicker();
}
function openReactionPicker(id,anchor,opener) {
  closeReactionPicker();
  picking={id,anchor,opener,mine:anchor.closest('.is-mine')!==null};
  group.turns.get(id)?.node.querySelector('.reaction-trigger')?.setAttribute('aria-expanded','true');
  picker.hidden=false;showReactionChoices(null);
  picker.querySelector('button').focus({preventScroll:true});
}
function acceptMessageReactions(change) {
  if((group.reactions.get(change.id)?.revision ?? -1)>=change.revision) return;
  group.reactions.set(change.id,change);paintMessageReactions(change.id);
  if(picking?.id===change.id) {
    for(const b of picker.querySelectorAll('[data-reaction-key]'))
      b.setAttribute('aria-pressed',String(Boolean(change.items.find(i=>i.key===b.dataset.reactionKey)?.mine)));
  }
}
function paintMessageReactions(id) {
  const node=group.turns.get(id)?.node, change=group.reactions.get(id);
  if(!node || !change) return;
  let strip=node.querySelector('.message-reactions');
  if(!change.items.length) {
    if(strip?.contains(document.activeElement)) node.querySelector('.reaction-trigger')?.focus({preventScroll:true});
    strip?.remove();return;
  }
  if(!strip) {
    strip=document.createElement('div');strip.className='message-reactions';strip.setAttribute('role','group');strip.setAttribute('aria-label','表情回应');
    const anchor=node.querySelector('.posted-sticker')||node.querySelector('.room-bubble, :scope > .quotable');
    if(!anchor) return;
    anchor.after(strip);
  }
  const selected=strip.contains(document.activeElement)?document.activeElement.dataset.reactionKey:null;
  strip.replaceChildren();
  for(const {key,count,mine} of [...change.items].sort((a,b)=>reactionOrder.indexOf(a.key)-reactionOrder.indexOf(b.key))) {
    const pill=document.createElement('button');pill.type='button';pill.className='reaction-pill';pill.dataset.reactionKey=key;
    pill.setAttribute('aria-pressed',String(mine));pill.title=stickerName(key)+' · '+count+'人';
    pill.setAttribute('aria-label',stickerName(key)+'，'+count+'人回应');pill.append(stickerArt(key),String(count));
    pill.onclick=()=>void toggleMessageReaction(id,key);strip.append(pill);
    if(selected===key) pill.focus({preventScroll:true});
  }
}
async function toggleMessageReaction(id,key) {
  if(!group.me) return;
  const user=group.me.id, token=user+'/'+id+'/'+key;
  if(reactionWrites.has(token)) return;
  reactionWrites.add(token);
  const active=!group.reactions.get(id)?.items.find(i=>i.key===key)?.mine;
  try {
    const updated=await group.transport.react(id,key,active);
    if(group.me?.id===user) acceptMessageReactions(updated);
  } catch(error) {
    composerNotice(error.message || '表情回应暂时没送达。');
  } finally {reactionWrites.delete(token);void syncGroup();}
}
function bindMessageReactions(node,text,id) {
  const trigger=document.createElement('button');trigger.type='button';trigger.className='reaction-trigger';
  trigger.setAttribute('aria-label','添加表情回应');trigger.title='添加表情回应';
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',picker.id);trigger.setAttribute('aria-expanded','false');
  trigger.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8.5 8.5 0 1 1-8-8.5M17.5 5h5m-2.5-2.5v5M8.5 14c1.6 2 4.3 2.4 6.5.1"/><path d="M8.8 9.5h.1m4.8 0h.1" stroke-width="2.6"/></svg>';
  trigger.onclick=()=>openReactionPicker(id,text,trigger);
  node.append(trigger);
  bindChatHold(text,()=>openReactionPicker(id,text,text));
  text.addEventListener('keydown',event=>{
    if(event.key==='ContextMenu'||(event.shiftKey && event.key==='F10')){
      event.preventDefault();openReactionPicker(id,text,text);
    }
  });
}
function bindChatHold(element,activate) {
  let hold=0,origin=null,consumed=false;
  const cancel=()=>{clearTimeout(hold);origin=null;};
  const fire=()=>{
    if(consumed || !element.isConnected) return;
    consumed=true;activate();
  };
  element.addEventListener('pointerdown',event=>{
    cancel();consumed=false;
    if(event.pointerType==='mouse' || !event.isPrimary) return;
    origin=[event.clientX,event.clientY];
    hold=setTimeout(fire,460);
  });
  element.addEventListener('pointermove',event=>{
    if(origin && Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>9) cancel();
  });
  for(const name of ['pointerup','pointercancel','pointerleave']) element.addEventListener(name,cancel);
  element.addEventListener('contextmenu',event=>{
    event.preventDefault();cancel();fire();
  });
  element.addEventListener('click',event=>{
    if(consumed){consumed=false;event.preventDefault();event.stopImmediatePropagation();}
  },true);
}
document.addEventListener('pointerdown',e=>{
  if(picking && !picker.contains(e.target) && !picking.opener.contains(e.target)) closeReactionPicker();
},true);
document.addEventListener('focusin',e=>{
  if(picking && !picker.contains(e.target) && e.target!==picking.opener) closeReactionPicker();
});
picker.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();closeReactionPicker(true);return;}
  const buttons=[...picker.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
  const step=picker.classList.contains('expanded') && document.activeElement.closest('.sticker-grid')?4:1;
  const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-step,ArrowDown:step}[e.key];
  if(delta){e.preventDefault();buttons[(i+delta+buttons.length)%buttons.length].focus();}
});
document.getElementById('assistant-scroll').addEventListener('scroll',()=>closeReactionPicker(),{passive:true});
window.addEventListener('scroll',()=>closeReactionPicker(),{passive:true});
window.addEventListener('hashchange',()=>closeReactionPicker());
window.addEventListener('resize',placeReactionPicker);
window.visualViewport?.addEventListener('resize',placeReactionPicker);

// Navigation is opt-in for this submission and this tab. Replaying group history never takes over the page.
const pendingAgentNavigation=new Set();
const workoutDestinations=new Map();

function navigateAgentWorkout(item){
  const destination=workoutDestinations.get(item.id);
  if(destination && pendingAgentNavigation.has(item.replyTo) && !document.hidden && !assistantView.hidden){
    pendingAgentNavigation.delete(item.replyTo);
    location.assign(destination);
  }
}

function memberElement(tag,content,style){
  const node=document.createElement(tag);
  if(content)node.textContent=content;
  if(style)node.className=style;
  return node;
}

function memberLink(label,path){
  const link=memberElement('a',label,'section-link');
  link.href=path;return link;
}

function actionFields(fields){
  const form=memberElement('form',null,'fields site-action-fields');
  for(const field of fields){
    if(field.options?.length===1 && field.value){
      const fixed=memberElement('p',null,'fixed-choice');
      fixed.append(memberElement('small',field.label),memberElement('span',field.options[0].label));
      const input=memberElement('input');
      input.type='hidden';input.name=field.name;input.value=field.value;
      form.append(fixed,input);
      continue;
    }
    const label=memberElement('label',field.label,'field');
    const input=memberElement(field.options?'select':'textarea');
    input.name=field.name;
    input.required=true;
    if(field.options){
      input.add(new Option('请选择'+field.label,''));
      for(const option of field.options)input.add(new Option(option.label,option.value));
    }else{
      input.maxLength=field.max_length;
      input.rows=2;
    }
    input.value=field.value;
    label.append(input);
    form.append(label);
  }
  return form;
}

function memberActionCard(host,item,action,slot,question,receipts){
  const section=memberElement('section',null,'card member-action');
  const title=memberElement('h2');
  const status=memberElement('p',null,'subtle');
  status.setAttribute('role','status');
  const controls=memberElement('div',null,'actions');
  const submit=memberElement('button',null,'smallbtn');
  submit.type='button';submit.disabled=true;
  section.append(title);host.append(section);
  let file=null,form=null;
  const lessonHref='../workouts#lesson='+item.id+'-'+slot;
  if(action.kind==='workout'){
    title.textContent=action.plan.title;
    const list=memberElement('ol');
    for(const row of action.rows)list.append(memberElement('li',row));
    section.append(list);
    if(action.mode==='session'){
      controls.append(memberLink('去训练场开练',lessonHref));section.append(controls);
      if(action.open_now){
        workoutDestinations.set(item.id,lessonHref);navigateAgentWorkout(item);
      }
      return;
    }
    if(action.has_plan && action.mode!=='append')controls.append(memberLink('单独练这节课',lessonHref));
    if(action.mode==='append')submit.textContent='追加到今日计划并开练';
    else if(action.has_plan)submit.textContent='替换今日计划并开练';
    else submit.textContent='保存并开练';
  }else if(action.kind==='site_action'){
    title.textContent=action.title;
    if(action.detail)section.append(memberElement('p',action.detail,'subtle'));
    form=actionFields(action.fields);
    section.append(form);
    submit.type='submit';
    submit.textContent=action.button;
  }else if(action.kind==='profile'){
    const field=action.field;
    title.textContent={avatar:'更换我的头像',real_name:'修改我的真实姓名',nickname:'修改我的昵称'}[field];
    if(field==='avatar'){
      const quoted=group.turns.get(question?.quote)?.item;
      const source=action.photo_id ?? (question?.hasPhoto?question.id:quoted?.hasPhoto && String(quoted.member)===String(group.me.id)?quoted.id:null);
      const preview=memberElement('img');preview.width=64;preview.height=64;preview.alt='所选头像';preview.hidden=!source;
      if(source)preview.src=group.transport.imageUrl(source);
      const input=memberElement('input');input.type='file';input.accept='image/*';
      const picker=memberElement('label',source?'另选头像':'选择头像','field');
      picker.append(input);section.append(preview,picker);
      let objectUrl=null;
      input.onchange=()=>{
        file=input.files[0] || null;
        if(objectUrl)URL.revokeObjectURL(objectUrl);
        objectUrl=file?URL.createObjectURL(file):null;
        preview.hidden=!file&&!source;
        if(file || source)preview.src=objectUrl || group.transport.imageUrl(source);
      };
      submit.textContent='使用这张头像';
    }else{
      section.append(memberElement('p',action.value));
      if(field==='nickname')section.append(memberElement('p','用昵称登录时，请使用新名字。','subtle'));
      submit.textContent='保存'+(field==='nickname'?'昵称':'真实姓名');
    }
  }else if(action.kind==='moment'){
    title.textContent=action.author+'的动态';
    section.append(memberLink(action.excerpt || '查看原动态','../moments/'+encodeURIComponent(action.post)));
    if(action.comment)section.append(memberElement('blockquote',action.comment));
    const labels=[];
    if('like' in action)labels.push(action.like?'点赞':'取消赞');
    if(action.comment)labels.push('发表评论');
    submit.textContent=labels.join('并');
  }
  controls.append(submit);(form || section).append(controls,status);
  function showReceipt(result){
    const href=action.kind==='workout' && result.href.includes('#ready=')?result.href+'&from='+item.id+'-'+slot:result.href;
    const link=memberLink(result.label,href);
    controls.replaceChildren(link);
    if(action.kind==='workout')status.textContent=result.text;
    else {title.textContent=result.text;section.replaceChildren(title,controls);}
    return href;
  }
  function showProblem(message,code){
    status.textContent=message;submit.disabled=false;
    if(action.kind==='workout' && code===409){
      controls.replaceChildren(memberLink('单独练这节课',lessonHref));
    }
  }
  async function apply(){
    submit.disabled=true;status.textContent='正在保存…';
    try{
      const result=await group.transport.applyAction(item.id,slot,file,form && new FormData(form));
      const href=showReceipt(result);
      if(action.kind==='profile')void syncGroup(true);
      if(action.kind==='workout')location.assign(href);
    }catch(error){
      showProblem(error.message,error.status);
    }
  }
  if(form)form.onsubmit=event=>{event.preventDefault();void apply();};
  else submit.onclick=apply;
  if(action.outcome && !action.outcome.error){
    showReceipt(action.outcome);
    if(action.kind==='profile' && pendingAgentNavigation.has(item.replyTo))void syncGroup(true);
    return;
  }
  receipts.then(results=>{
    if(results[slot]){
      showReceipt(results[slot]);
      if(action.kind==='profile' && pendingAgentNavigation.has(item.replyTo))void syncGroup(true);
    }
    else if(action.outcome?.error)showProblem(action.outcome.error,action.outcome.status);
    else submit.disabled=false;
  }).catch(error=>{status.textContent=error.message;submit.disabled=false;});
}

function renderAgentTurn(item,question,mine){
  const pose=item.actions.length?'filing':item.sticker && Object.hasOwn(alingActions,item.sticker)?item.sticker:'reply';
  const host=bot(item.body,'',pose);
  let receipts=null;
  for(const [slot,action] of item.actions.entries()){
    if(action.kind==='link')host.append(memberLink(action.label,action.href));
    else if(action.kind==='component'){
      const prior=cardDetail;cardDetail=host;
      try{
        const draw={pitch:clubPitch,week:()=>beginPlan('排一周计划'),nutrition:()=>askFood(''),review:()=>askRecords([])};
        draw[action.component]?.();
      }finally{cardDetail=prior;}
    }else if(mine && action.kind==='training'){
      clubPractice('',action,host,slot);
    }else if(mine && ['workout','moment','profile','site_action'].includes(action.kind)){
      if(action.mode!=='session' && (!action.outcome || action.outcome.error))receipts??=group.transport.receipts(item.id);
      memberActionCard(host,item,action,slot,question,receipts);
    }
  }
}

const mascotName='禁区影帝';
const roomTime=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const groupPatterns=Object.fromEntries(Object.entries({
  "mention": "[@＠](?:禁区影帝|影帝)(?![a-zA-Z0-9_])",
  "conversation": "总结|汇总|群里|群聊|刚才大家|刚才是谁|谁说|几点集合|大家说|前面说|上一条消息",
  "workout": "训练场|训练手记|今日计划|今天练什么|我的(?:最近|上次|这周|本周)?训练记录|我最近练了什么|(?:复盘|分析|看看)(?:一下)?(?:我(?:的)?(?:最近|本周|这周|上次)?|最近|本周|这周)(?:的)?训练|我(?:最近|本周|这周)(?:的训练(?:量|负荷|怎么样)|练得怎么样)",
  "card": "撞头|头球撞|头部|膝盖疼|脚踝疼|伤痛|疼痛影响|训练|练习|耐力|力量|接球转身|复盘|负荷|战术板|跑位图|二过一|饮食|吃喝|补水|营养|怎么吃|吃什么|加餐|忌口|过敏|周期|这周|下周|周计划|周安排|周历|比赛.*怎么练|冲刺|额度|余额|预算|打卡|登记|补交|多少钱|tactics board|credit|budget|quota"
}
).map(([key,value])=>[key,new RegExp(value,'i')]));
const group={transport:null,me:null,members:new Map(),scope:'球队成员可见',cursor:0,reactionCursor:0,reactions:new Map(),turns:new Map(),states:new Map(),
  working:false,sending:false,syncing:null,refreshAgain:false,timer:null,retry:null,quote:null,started:false,hydrated:false};
let drawingTurn=null;
let cardDetail=null;
let readingPosition=null;
let lastRoomScroll=0;
let historyContainer=null, olderBefore=null, olderRequest=null, resumeUntil=0;
const olderButton=document.getElementById('room-older');
const newerButton=document.getElementById('room-newer');
let forwardRequested=false;

// Remember only an anchor in this tab. Fetch the transcript with the current account on each visit.
function readingKey(){return 'club-room-reading/'+location.pathname+'/'+group.me.id;}
window.addEventListener('pagehide',()=>{
  if(!window.clubChat || !group.me || !group.hydrated || assistantView.hidden)return;
  try{
    const key=readingKey();
    if(atEndOfChat()){sessionStorage.removeItem(key);return;}
    const notes=messages.querySelectorAll('[data-group-id]'),top=chatReadingTop();
    let start=0,end=notes.length;
    while(start<end){
      const index=Math.floor((start+end)/2);
      if(notes[index].getBoundingClientRect().bottom<=top)start=index+1;
      else end=index;
    }
    const note=notes[start];
    if(note)sessionStorage.setItem(key,JSON.stringify({id:Number(note.dataset.groupId),offset:note.getBoundingClientRect().top-top}));
  }catch{}
});
function groupQuestion(text) {
  if(!groupPatterns.mention.test(text)) return null;
  let addressed=false,offset=0,question='';
  const actor=new RegExp(groupPatterns.mention.source,'gi');
  const strip=part=>part.replace(actor,()=>{addressed=true;return '';});
  for(const tag of roomTags(text)){
    if(tag.person.id==='actor') continue;
    question+=strip(text.slice(offset,tag.start))+text.slice(tag.start,tag.end);offset=tag.end;
  }
  question+=strip(text.slice(offset));
  return addressed?(question.replace(/^[\s，,、]+|[\s，,、]+$/g,'') || '在吗？'):null;
}
function quoteText(item) {
  const node=group.turns.get(item.id)?.node;
  const text=item.member===null && (node?.querySelector('.card h2') || node?.querySelector('.chat-caption'));
  return text?.textContent || item.body || (item.sticker?'[表情] '+(item.stickerCaption || stickerName(item.sticker)):'图片');
}
function quoteMessage(item) {
  group.quote=item?.id ?? null;
  document.getElementById('reply-draft').hidden=!item;
  document.getElementById('quote-author').textContent=item?'回复 '+item.name:'';
  document.getElementById('quote-excerpt').textContent=item?quoteText(item):'';
  chat.placeholder=item?'回复'+item.name+'…':defaultChatPlaceholder;
  syncComposer();
}
document.getElementById('cancel-quote').onclick=()=>{quoteMessage(null);chat.focus({preventScroll:true});};
function bindQuote(node,item) {
  const text=node.querySelector(':scope > .room-bubble > .chat-caption, :scope > .posted-sticker');
  const reply=()=>{
    quoteMessage(item);
    chat.focus({preventScroll:true});
  };
  if(text) {
    text.classList.add('quotable');text.setAttribute('role','button');text.tabIndex=0;
    text.title='引用回复';text.setAttribute('aria-label','回复'+item.name+'：'+quoteText(item));
    const surface=text.closest('.room-bubble') || text;
    surface.onclick=event=>{
      if(event.target.closest('button,a,input,summary')) return;
      const selection=window.getSelection();
      if(selection && !selection.isCollapsed && surface.contains(selection.anchorNode)) return;
      reply();
    };
    text.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();reply();}};
    bindMessageReactions(node,text,item.id);
  } else {
    const button=document.createElement('button');button.type='button';button.className='stamp-reply';
    button.textContent='↩';button.title='引用回复';button.setAttribute('aria-label','回复'+item.name+'的消息');
    button.onclick=reply;
    const clock=node.querySelector('.bubble-time');
    const footer=document.createElement('div');footer.className='message-footer';
    clock.replaceWith(footer);footer.append(button,clock);
  }
  const source=group.turns.get(item.quote)?.item || item.quoteContext;
  if(source) {
    const ref=document.createElement('button');ref.type='button';ref.className='quoted-source';
    const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');arrow.textContent='↩';
    const excerpt=document.createElement('span');excerpt.textContent=source.name+' · '+quoteText(source);
    ref.append(arrow,excerpt);
    ref.title='查看被引用的消息';ref.onclick=()=>jumpToRoomId(source.id);
    messageContext(node).append(ref);
  }
}
function weeklySources(item) {
  const facts=Object.entries(item.facts || {});
  if(!facts.length) return null;
  const details=document.createElement('details');details.className='week-sources';
  const title=document.createElement('summary');title.textContent='看球队记录';details.append(title);
  for(const [idKey,fact] of facts) {
    const key=fact.type || idKey;
    const link=document.createElement(key==='talk'?'button':'a');
    if(key==='talk'){
      link.type='button';link.onclick=()=>jumpToRoomId(fact.target);
    } else {
      const id=encodeURIComponent(fact.target ?? '');
      const urls={game:'../matches/'+id,result:'../matches/'+id,session:'../training-sessions/'+id,
        plan:'../plans/'+id,activity:'../moments?week='+id,tasks:'../'};
      if(document.body.hasAttribute('data-club-live')){
        link.href=urls[key];link.target='_blank';link.rel='noopener';link.title='在新页面查看'+fact.label;
      } else link.href=key==='activity'?'#moments/'+id:'#training';
    }
    const label=document.createElement('strong');label.textContent=fact.label;
    const detail=document.createElement('span');detail.textContent=fact.text;
    link.append(label,detail);details.append(link);
  }
  return details;
}
function memberState(owner) {
  if(!group.states.has(owner)) group.states.set(owner,newCoachState());
  return group.states.get(owner);
}
function updateSenderAvatar(avatar,person) {
  avatar.setAttribute('aria-label','提及'+person.name);
  avatar.title='长按提及'+person.name;
  const initials=Array.from(person.name.trim())[0] || '队';
  if(avatar.dataset.initial!==initials) avatar.dataset.initial=initials;
  const current=avatar.firstElementChild;
  if(current?.getAttribute('src')===person.avatar) return;
  if(!person.avatar) {avatar.replaceChildren();return;}
  const image=new Image(32,32);
  image.alt='';image.loading='lazy';image.decoding='async';image.draggable=false;
  image.onload=()=>image.classList.add('loaded');
  image.src=person.avatar;
  avatar.replaceChildren(image);
}
function roomSenderGroup(item) {
  const container=historyContainer || messages;
  const sender=item.member===null?'actor':String(item.member);
  const previous=container.lastElementChild;
  if(previous?.dataset.sender===sender) return previous;
  const section=document.createElement('div');section.className='sender-group';section.dataset.sender=sender;
  if(sender!==String(group.me.id)) {
    const track=document.createElement('div');track.className='avatar-track';
    const avatar=document.createElement('button');avatar.type='button';avatar.className='sender-avatar';
    updateSenderAvatar(avatar,item.member===null?actorMention:
      group.members.get(sender) || {name:item.name});
    const mention=()=>insertMention(group.members.get(sender)?.name || (item.member===null?mascotName:item.name));
    bindChatHold(avatar,mention);
    if(item.member===null){
      avatar.setAttribute('aria-label','查看影帝的群聊回复');
      avatar.title='查看影帝的群聊回复，长按提及';
    }
    avatar.addEventListener('click',event=>{
      if(item.member===null)openCompanionPanel('profile',avatar);
      else if(!event.detail || !touchInput.matches || event.pointerType==='mouse') mention();
    });
    track.append(avatar);section.append(track);section.classList.add('incoming');
  }
  container.append(section);
  return section;
}
function lastRoomMessage() {return (historyContainer || messages).lastElementChild?.lastElementChild;}
function setOlderBefore(id) {
  olderBefore=id || null;
  if(olderButton) olderButton.hidden=!olderBefore;
}
function jumpToRoomId(id) {
  const target=group.turns.get(Number(id));
  if(target) return jumpToMessage(target.node);
  if(window.clubChat && Number(id)>0) {
    const url=new URL(location.href);
    url.searchParams.set('at',id);
    location.assign(url);
  }
}
function prependHistory(chunk) {
  const first=messages.firstElementChild;
  const anchor=first?.querySelector('[data-group-id]');
  const top=anchor?.getBoundingClientRect().top;
  const latest=group.cursor, fragment=document.createDocumentFragment();
  historyContainer=fragment;group.cursor=0;
  try {for(const item of chunk.messages) renderGroupTurn(item);}
  finally {historyContainer=null;group.cursor=latest;}
  const older=fragment.lastElementChild;
  if(older && first && older.dataset.sender===first.dataset.sender) {
    const last=older.lastElementChild;
    const a=group.turns.get(Number(last.dataset.groupId)).item;
    const b=group.turns.get(Number(anchor.dataset.groupId)).item;
    if(Math.floor(a.sentAt/60000)===Math.floor(b.sentAt/60000)) last.classList.add('shared-minute');
    if(!last.classList.contains('private-reply')) anchor.querySelector('.sender-name')?.remove();
    older.append(...first.querySelectorAll(':scope > .message'));
    first.remove();
  }
  messages.prepend(fragment);
  for(const change of chunk.reactions) acceptMessageReactions(change);
  setOlderBefore(chunk.older);
  if(anchor)chatScroller().scrollTop+=anchor.getBoundingClientRect().top-top;
}
async function loadOlderPage() {
  if(!olderBefore || olderRequest || !group.hydrated) return;
  const before=olderBefore, owner=group.me.id;
  olderButton.disabled=true;
  try {
    olderRequest=group.transport.historyBefore(before);
    const chunk=await olderRequest;
    if(group.me?.id===owner && before===olderBefore) prependHistory(chunk);
  } catch(error) {
    composerNotice(error.message);
  } finally {olderRequest=null;olderButton.disabled=false;}
}
function loadNewerPage() {
  if(!resumeUntil || group.syncing) return;
  forwardRequested=true;
  void syncGroup();
}
if(olderButton) {
  olderButton.onclick=loadOlderPage;
  newerButton.onclick=loadNewerPage;
  let readerMoved=false;
  const nearEnd=scroller=>scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<140;
  document.addEventListener('wheel',event=>{
    readerMoved=true;
    if(event.deltaY>0 && resumeUntil && nearEnd(chatScroller()))loadNewerPage();
  },{passive:true});
  for(const type of ['touchstart','pointerdown','keydown']){
    document.addEventListener(type,()=>{readerMoved=true;},{passive:true});
  }
  document.addEventListener('scroll',event=>{
    const scroller=chatScroller();
    if(event.target!==document && event.target!==scroller)return;
    const top=scroller.scrollTop;
    if(top<lastRoomScroll && top<160)void loadOlderPage();
    if(readerMoved && top>lastRoomScroll && resumeUntil && nearEnd(scroller))loadNewerPage();
    lastRoomScroll=top;
  },{capture:true,passive:true});
}
function messageContext(node) {
  const surface=node.querySelector(':scope > .room-bubble, :scope > .card') || node;
  let line=surface.querySelector(':scope > .message-context');
  if(!line) {
    line=document.createElement('div');line.className='message-context';
    const name=surface.querySelector(':scope > .sender-name');
    if(name) name.after(line);else surface.prepend(line);
  }
  return line;
}
function placeMessageMeta(node,item) {
  const surface=node.querySelector(':scope > .room-bubble, :scope > .card');
  const previous=group.turns.get(group.cursor);
  if(previous?.node.parentElement===node.parentElement &&
     Math.floor(previous.item.sentAt/60000)===Math.floor(item.sentAt/60000)) {
    previous.node.classList.add('shared-minute');
  }
  if(node.parentElement.classList.contains('incoming') && !item.privateFor && !node.previousElementSibling?.matches('.message:not(.private-reply)')) {
    const name=document.createElement('span');name.className='sender-name';name.textContent=item.member===null?mascotName:item.name;
    (surface || node).prepend(name);
  }
  const clock=document.createElement('time');clock.className='bubble-time';
  clock.dateTime=new Date(item.sentAt).toISOString();clock.textContent=roomTime.format(item.sentAt);
  const caption=surface?.querySelector(':scope > .chat-caption');
  if(caption) caption.dataset.time=clock.textContent;
  (surface || node.querySelector(':scope > .posted-sticker') || node).append(clock);
}
function cardDetails(node) {
  let details=node.querySelector(':scope > .room-card-details');
  if(!details) {details=document.createElement('div');details.className='room-card-details';node.append(details);}
  return details;
}
function useCard(target,action) {
  const host=target.closest('[data-group-id]');
  if(!host) return;
  const previous=state, prior=cardDetail;
  state=memberState(host.dataset.owner);
  cardDetail=cardDetails(host);
  try {return action();} finally {state=previous;cardDetail=prior;}
}
function replyTrail(item,label){
  const trail=memberElement('details',null,'reply-trail');
  const summary=memberElement('summary',label);
  const turns=memberElement('div');
  const questionLink=(id,text)=>{
    const link=memberElement('a',text);
    link.href='?at='+id;
    link.onclick=event=>{event.preventDefault();jumpToRoomId(id);};
    return link;
  };
  turns.append(questionLink(item.replyTo,'查看群里的原消息'));
  trail.append(summary,turns);
  trail.ontoggle=async()=>{
    if(!trail.open || !group.transport.replyThread)return;
    try{
      const result=await group.transport.replyThread(item.id);
      if(!trail.open)return;
      const list=memberElement('ol');
      for(const turn of result.turns){
        const row=memberElement('li');
        row.append(questionLink(turn.question,turn.name+'的提问'),memberElement('span',turn.status+' · '+roomTime.format(turn.sentAt)));
        list.append(row);
      }
      turns.replaceChildren(memberElement('small',result.turns.length+' 轮回复'),list);
    }catch(error){
      turns.replaceChildren(questionLink(item.replyTo,'查看群里的原消息'),memberElement('small',error.message));
    }
  };
  return trail;
}
function actorPost(item) {
  const post=group.turns.get(item.replyTo);
  const question=post?.item || item.replyContext;
  const owner=String(item.requester);
  const mine=owner===String(group.me.id);
  const previous=state;
  drawingTurn=item;
  state=memberState(owner);
  try {
    if(item.privateFor){
      const node=bot('');
      node.classList.add('private-reply');
      node.append(replyTrail(item,'影帝已私下回复'+item.privateFor));
      return node;
    }
    if(item.kind==='agent' && item.actions){
      renderAgentTurn(item,question,mine);
    } else if(item.kind==='card') {
      if(asksToSubmitPractice(item.body) && !mine) bot('给'+(question?.name || '队友')+'的训练登记卡已准备好，由本人确认。','','filing');
      else if(groupPatterns.workout.test(item.body) && !mine) bot((question?.name || '队友')+'可以去个人训练场查看了。','','filing');
      else handle(item.body);
    } else bot(item.body,'',item.sticker && Object.hasOwn(alingActions,item.sticker)?item.sticker:item.kind==='error'?'focus':'reply');
    const node=lastRoomMessage();
    if(item.kind==='moment' && item.momentId){
      const link=document.createElement('a');link.className='section-link';link.textContent='查看动态';
      link.href=(window.clubChat?'../moments/art-':'#moments/art-')+encodeURIComponent(item.momentId);
      node.append(link);
    }
    if(item.sticker && stickerIndex.has(item.sticker)) {
      const sticker=makePostedSticker(item.sticker,item.stickerCaption,!item.body);
      node.append(sticker);node.classList.add('has-sticker');
      if(group.hydrated && !historyContainer && sticker.firstElementChild?.matches('.aling-sprite')) playAling(sticker.firstElementChild);
    }
    node.dataset.owner=owner;
    const name=question?.name;
    if(item.private){
      const scope=document.createElement('span');scope.textContent='仅你可见';messageContext(node).append(scope);
      node.append(replyTrail(item,'查看回复链'));
    }
    if(item.kind==='weekly' || item.kind==='notice'){
      node.classList.add(item.kind==='weekly'?'weekly-post':'notice-post');
      const mark=document.createElement('span');mark.className='weekly-date';
      mark.textContent=item.kind==='weekly'?'周报 · '+item.week.slice(5).replace('-','/'):'球队消息';
      messageContext(node).append(mark);
      const sources=weeklySources(item);if(sources)node.append(sources);
    }
    if(question && name) {
      const anchor=document.createElement('button');
      anchor.type='button';anchor.className='reply-source';anchor.textContent='回复 '+name;
      anchor.onclick=()=>jumpToRoomId(item.replyTo);
      messageContext(node).append(anchor);
    }
    for(const form of node.querySelectorAll('form')) {
      if(!mine) {
        form.replaceWith(Object.assign(document.createElement('p'),{className:'subtle',textContent:'等'+(name || '队友')+'补充条件'}));
      }
    }
    if(!mine) {
      for(const action of node.querySelectorAll('[data-action]')) {
        if(!['pitch-next','pitch-prev','lesson'].includes(action.dataset.action)) action.remove();
      }
    }
    const practice=mine && node.querySelector('.site-practice');
    const quotedPhoto=group.turns.get(question?.quote)?.item || question?.quoteContext;
    if(practice && item.kind!=='agent' && !practice.dataset.photoId){
      if(question?.hasPhoto)void groupEvidence(practice,question.id);
      else if(quotedPhoto?.hasPhoto && String(quotedPhoto.member)===owner)void groupEvidence(practice,quotedPhoto.id);
    }
    return node;
  } finally {drawingTurn=null;state=previous;}
}
async function groupEvidence(form,id) {
  if(form.dataset.slot!==undefined){
    if(form.dataset.completed || form.elements.image.files.length || form.dataset.photoId)return;
    form.dataset.photoId=id;form.elements.image.required=false;
    form.querySelector('[type="submit"]').hidden=false;
    void checkPracticeImage(form);
    return;
  }
  try {
    const file=await group.transport.evidence(id);
    if(!file || !form.isConnected || form.dataset.completed || !form.elements.image || form.elements.image.files.length) return;
    const photo=await readClubPhoto(file);
    if(!form.dataset.completed && form.elements.image && !form.elements.image.files.length) attachToPractice(form,photo);
  } catch(error) {
    const tip=form.querySelector('[data-practice-error]');if(tip){tip.textContent='训练截图没有带入，可以在卡片里重新选择。';tip.hidden=false;}
  }
}
function renderGroupTurn(item) {
  if(group.turns.has(item.id)) return;
  let node;
  if(item.member===null) node=actorPost(item);
  else {
    node=document.createElement('article');const mine=String(item.member)===String(group.me.id);
    node.className='message group-human'+(mine?' is-mine':'');
    node.setAttribute('aria-label',item.name);
    const bubble=document.createElement('div');bubble.className='room-bubble';
    if(item.hasPhoto) addSentPhoto(bubble,{src:group.transport.imageUrl(item.id),label:item.name+'发的群聊图片'});
    if(item.body) {
      const text=document.createElement('p');text.className='chat-caption';appendMentionText(text,item);bubble.append(text);
    }
    node.append(bubble);roomSenderGroup(item).append(node);
    if(!historyContainer && mine && item.hasPhoto && !item.body) {
      const forms=[...messages.querySelectorAll('.site-practice:not([data-completed])')].filter(f=>!f.dataset.photoId && !f.elements.image.files.length);
      if(forms.length===1) void groupEvidence(forms[0],item.id);
    }
  }
  node.dataset.groupId=item.id;
  placeMessageMeta(node,item);
  group.turns.set(item.id,{node,item});
  if(!item.privateFor)bindQuote(node,item);
  if(group.reactions.has(item.id)) paintMessageReactions(item.id);
  group.cursor=item.id;
}
function updateAccountInNav(name,avatar) {
  for(const label of document.querySelectorAll('[data-account-name]')) label.textContent=name;
  const picture=document.querySelector('[data-account-avatar]');
  picture.hidden=!avatar;
  if(!avatar) picture.removeAttribute('src');
  else if(picture.getAttribute('src')!==avatar) picture.src=avatar;
}
function applyGroupIdentity(info) {
  const logoutToken=document.querySelector('.logout-form input[name="csrf"]')?.value;
  if(logoutToken && logoutToken!==info.csrf) location.reload();
  if(group.me && String(group.me.id)!==String(info.me.id)) {
    clearGroup();chat.value='';resetDraftPhoto();
  }
  const members=new Map(info.members.map(person=>[String(person.id),person]));
  const changedSenders=new Set();
  for(const [id,person] of members) {
    const previous=group.members.get(id);
    if(previous?.name!==person.name || previous?.avatar!==person.avatar) changedSenders.add(id);
  }
  for(const id of group.members.keys()) if(!members.has(id)) changedSenders.add(id);
  if(group.hydrated && changedSenders.size) {
    for(const section of messages.querySelectorAll('.sender-group.incoming')) {
      const id=section.dataset.sender;
      if(changedSenders.has(id)) updateSenderAvatar(section.querySelector('.sender-avatar'),
        members.get(id) || {name:section.querySelector('.message').getAttribute('aria-label')});
    }
  }
  group.me=info.me;group.members=members;group.scope=info.scope || '球队成员可见';
  if(changedSenders.size) updateMention();
  updateAccountInNav(info.me.name,members.get(String(info.me.id))?.avatar);
  if(changedSenders.size && companionPanel.open && companionPanel.dataset.mode==='profile' && !panelContent.querySelector('.preview-nick:focus-within')) {
    const expanded=panelContent.querySelector('.group-roster')?.open;renderProfile();
    if(expanded) panelContent.querySelector('.group-roster').open=true;
  }
}
function clearGroup() {
  setOlderBefore(null);resumeUntil=0;forwardRequested=false;
  if(newerButton)newerButton.hidden=true;
  document.getElementById('room-opening')?.remove();
  closeReactionPicker();closeMentions();readingPosition=null;group.reactionCursor=0;group.reactions.clear();
  visibleCards.disconnect();artifactQueue.clear();
  messages.replaceChildren();sentPhotos.clear();group.turns.clear();group.states.clear();group.members.clear();group.cursor=0;group.hydrated=false;
  updateAccountInNav('队员',null);
  pendingAgentNavigation.clear();workoutDestinations.clear();
  quoteMessage(null);
}
async function syncGroup(refreshIdentity=false) {
  if(!group.started || assistantView.hidden || document.hidden) return;
  if(group.syncing) {
    group.refreshAgain=true;return group.syncing;
  }
  clearTimeout(group.timer);
  group.syncing=(async()=>{
    try {
      let chunk;
      if(!group.me && group.transport.openRoom){
        const opening=await group.transport.openRoom();
        applyGroupIdentity(opening.session);
        readingPosition=opening.anchor;
        resumeUntil=opening.latest || 0;
        chunk=opening.feed;
        setOlderBefore(chunk.older);
      }else if(!group.me || refreshIdentity){
        applyGroupIdentity(await group.transport.sessionInfo(refreshIdentity));
      }
      if(!chunk && resumeUntil && !group.sending && !forwardRequested) return;
      forwardRequested=false;
      let newReply=false, firstNew=null, follow=false, scrollBeforeInsert;
      do {
        chunk??=await group.transport.feed(group.cursor,group.reactionCursor);
        if(!firstNew && chunk.messages.length) {
          scrollBeforeInsert=chatScroller().scrollTop;
          follow=atEndOfChat() || !group.hydrated;
        }
        const animateLatest=group.hydrated && follow && !resumeUntil && !alingReduceMotion.matches;
        for(const item of chunk.messages) {
          const fresh=!group.turns.has(item.id);
          renderGroupTurn(item);
          const node=group.turns.get(item.id).node;
          firstNew??=node;
          if(fresh && animateLatest && item===chunk.messages.at(-1)){
            node.firstElementChild?.animate([{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
              {duration:180,easing:'cubic-bezier(.2,.7,.3,1)'});
          }
          if(item.member===null) newReply=true;
          else if(group.hydrated && !group.members.has(String(item.member))) group.refreshAgain=true;
        }
        for(const change of chunk.reactions) acceptMessageReactions(change);
        group.reactionCursor=chunk.reactionCursor;
        if(group.cursor>=resumeUntil) resumeUntil=0;
        if(!chunk.more || (resumeUntil && !group.sending))break;
        chunk=null;
      } while(true);
      if(newerButton) newerButton.hidden=!resumeUntil;
      if(!group.hydrated){
        messages.hidden=false;
        document.getElementById('room-opening')?.remove();
        if(new URLSearchParams(location.search).has('at')){
          const url=new URL(location.href);url.searchParams.delete('at');history.replaceState(null,'',url);
        }
        scrollBeforeInsert=undefined;
      }
      const anchor=group.turns.get(readingPosition?.id)?.node;
      if(scrollBeforeInsert===undefined || Math.abs(chatScroller().scrollTop-scrollBeforeInsert)<1) {
        if(anchor) chatScroller().scrollTop+=anchor.getBoundingClientRect().top-chatReadingTop()-readingPosition.offset;
        else if(!group.hydrated && lastRoomMessage()) readFromMessage(lastRoomMessage());
        else if(follow && firstNew) readFromMessage(firstNew);
      }
      // WebKit can coalesce the initial scroll with a quick jump back to the top.
      if(!group.hydrated)lastRoomScroll=chatScroller().scrollTop;
      readingPosition=null;
      const wasWorking=group.working;group.working=chunk.working;
      if(group.working && !wasWorking) headerAling('think',{play:true});
      else if(newReply && group.hydrated) headerAling(lastRoomMessage()?.dataset.pose || 'reply',{play:true,settle:true});
      else if(wasWorking && !group.working) headerAling(restingAling());
      if(group.syncError) {group.syncError=false;composerNotice();}
      group.hydrated=true;
      if(newReply && companionPanel.open && companionPanel.dataset.mode==='profile' && !panelContent.contains(document.activeElement)) renderProfile();
    } catch(error) {
      group.syncError=true;
      if(error.status===401) {
        group.me=null;clearGroup();chat.value='';resetDraftPhoto();
        if(companionPanel.open) closeCompanionPanel();
      }
      composerNotice(error.message || '群消息暂时无法同步。');
    } finally {
      syncInputTools();group.syncing=null;
    }
  })();
  await group.syncing;
  const again=group.refreshAgain;group.refreshAgain=false;
  if(!assistantView.hidden && !document.hidden) group.timer=setTimeout(()=>syncGroup(again),again?0:2200);
}
function startGroup() {
  if(!group.started) {
    group.transport=document.body.hasAttribute('data-club-live')?window.clubChat:createGroupPreview();
    group.started=true;
  }
  if(!assistantView.hidden) void syncGroup(true);
}
async function sendToGroup(text,photo,fromCard=false) {
  if(group.sending || !group.transport) return;
  const original=chat.value;
  const quote=fromCard?null:group.quote;
  const prior=group.retry;
  const token=prior && prior.text===text && prior.photo===photo && prior.quote===quote?prior.token:crypto.randomUUID();
  group.retry={text,photo,quote,token};
  group.sending=true;syncComposer();composerNotice();
  try {
    if(!group.me)applyGroupIdentity(await group.transport.sessionInfo());
    const sent=await group.transport.post(text,photo,token,quote);
    if(window.clubChat && sent?.id){
      pendingAgentNavigation.clear();
      pendingAgentNavigation.add(sent.id);
      const reply=[...group.turns.values()].find(turn=>turn.item.replyTo===sent.id);
      if(reply)void navigateAgentWorkout(reply.item);
    }
    group.retry=null;
    if(!fromCard) {
      if(group.quote===quote) quoteMessage(null);
      if(chat.value===original) chat.value='';
      if(draftPhoto===photo) resetDraftPhoto();
    }
    updateMention();
    await syncGroup();
    const own=group.turns.get(sent?.id);
    if(own)readFromMessage(own.node);
    return true;
  } catch(error) {
    composerNotice(error.message || '群消息未确认送达，可以再次发送。');
    return false;
  } finally {group.sending=false;syncComposer();}
}
function groupRoster() {
  const list=document.createElement('details');list.className='group-roster';
  const summary=document.createElement('summary');summary.textContent='群成员 · '+(group.members.size+1);list.append(summary);
  for(const person of [actorMention,...group.members.values()]) {
    const row=document.createElement('button');row.type='button';row.className='mention-member';
    row.textContent='@'+person.name+(String(person.id)===String(group.me?.id)?'（我）':'');
    row.onclick=()=>closeCompanionPanel(()=>insertMention(person.name));list.append(row);
  }
  panelContent.append(list);
  if(group.transport?.rename) {
    const profile=document.createElement('form');profile.className='preview-nick';profile.innerHTML='<label>预览昵称<input name="nick" required maxlength="40" autocomplete="off"></label><button class="outline" type="submit">保存</button>';
    profile.elements.nick.value=group.me?.name || '';
    profile.onsubmit=async e=>{e.preventDefault();const name=profile.elements.nick.value.trim();if(!name)return;applyGroupIdentity(await group.transport.rename(name));renderProfile();};
    list.append(profile);
  }
}

const actorMention={id:'actor',name:mascotName,avatar:'../static/companion-moments/actor.webp?v=6a05fba97792'};
const mentionList=document.getElementById('mention-pick');
let selectedMention=-1;

function mentionQuery() {
  if(chat.selectionStart!==chat.selectionEnd) return null;
  const before=chat.value.slice(0,chat.selectionStart);
  const match=/(?:^|[^a-z0-9_.+@＠-])([@＠]([^@＠\n]{0,40}))$/iu.exec(before);
  if(!match || /\s$/.test(match[2])) return null;
  return {start:before.length-match[1].length,query:match[2].toLocaleLowerCase()};
}
function closeMentions() {
  mentionList.hidden=true;
  mentionList.replaceChildren();
  selectedMention=-1;
  chat.removeAttribute('aria-activedescendant');
}
function insertMention(name,fromList=false) {
  const query=mentionQuery();
  const start=query && (fromList || !mentionList.hidden || !query.query)?query.start:chat.selectionStart;
  let end=chat.selectionEnd;
  if(chat.value[end]===' ') end++;
  const gap=start && !/\s/u.test(chat.value[start-1])?' ':'';
  chat.setRangeText(gap+'@'+name+' ',start,end,'end');
  closeMentions();
  chat.focus({preventScroll:true});
  chat.dispatchEvent(new Event('input',{bubbles:true}));
}
function selectMention(index) {
  const options=mentionList.children;
  options[selectedMention]?.setAttribute('aria-selected','false');
  selectedMention=(index+options.length)%options.length;
  const option=options[selectedMention];
  option.setAttribute('aria-selected','true');
  chat.setAttribute('aria-activedescendant',option.id);
  // Only scroll the list; scrollIntoView would also move the chat history.
  if(option.offsetTop<mentionList.scrollTop) mentionList.scrollTop=option.offsetTop;
  else if(option.offsetTop+option.offsetHeight>mentionList.scrollTop+mentionList.clientHeight)
    mentionList.scrollTop=option.offsetTop+option.offsetHeight-mentionList.clientHeight;
}
function updateMention() {
  const token=mentionQuery();
  if(document.activeElement!==chat || composing || !token){closeMentions();return;}
  const people=[actorMention,...group.members.values()].filter(p=>p.name.toLocaleLowerCase().includes(token.query));
  if(!people.length){closeMentions();return;}
  const fragment=document.createDocumentFragment();
  for(const person of people){
    const option=document.createElement('button');
    option.type='button';option.tabIndex=-1;option.setAttribute('role','option');
    option.id='mention-option-'+person.id;option.dataset.name=person.name;
    option.setAttribute('aria-selected','false');
    const face=document.createElement('span');face.className='mention-face';face.setAttribute('aria-hidden','true');
    if(person.avatar){
      const img=new Image(24,24);img.alt='';img.loading='lazy';
      img.onerror=()=>{face.textContent=Array.from(person.name)[0] || '';};
      img.src=person.avatar;face.append(img);
    }else face.textContent=Array.from(person.name)[0] || '';
    option.append(face,person.name);fragment.append(option);
  }
  mentionList.replaceChildren(fragment);mentionList.hidden=false;
  selectedMention=-1;selectMention(0);
}
function handleMentionKey(event) {
  if(mentionList.hidden || composing || event.isComposing || event.keyCode===229) return false;
  switch(event.key){
    case 'ArrowDown': selectMention(selectedMention+1);break;
    case 'ArrowUp': selectMention(selectedMention-1);break;
    case 'Enter':
      if(event.shiftKey) return false;
      insertMention(mentionList.children[selectedMention].dataset.name,true);break;
    case 'Escape': closeMentions();break;
    default:return false;
  }
  event.preventDefault();return true;
}
function bindRoomMentions() {
  mentionList.addEventListener('mousedown',event=>event.preventDefault());
  mentionList.addEventListener('click',event=>{
    const option=event.target.closest('[role=option]');
    if(option) insertMention(option.dataset.name,true);
  });
  chat.addEventListener('click',updateMention);
  chat.addEventListener('keyup',event=>{
    if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) updateMention();
  });
  chat.addEventListener('focus',updateMention);
  chat.addEventListener('blur',closeMentions);
  chat.addEventListener('compositionstart',closeMentions);
  chat.addEventListener('compositionend',updateMention);
  bindChatHold(document.querySelector('[data-aling-header]'),()=>insertMention(mascotName));
}
function roomTags(body,members=group.members.values()) {
  if(!/[@＠]/u.test(body))return [];
  const people=[actorMention,{id:'actor',name:'影帝'},...members].sort((a,b)=>b.name.length-a.name.length);
  const tags=[];
  for(const at of body.matchAll(/[@＠]/gu)){
    if(at.index<(tags.at(-1)?.end || 0) || (at.index && /[\w.+@＠-]/u.test(body[at.index-1])))continue;
    const tail=body.slice(at.index+1);
    const person=people.find(p=>tail.startsWith(p.name) && !/^[A-Za-z0-9_]/.test(tail.slice(p.name.length)));
    if(person)tags.push({person,start:at.index,end:at.index+1+person.name.length});
  }
  return tags;
}
function appendMentionText(paragraph,item) {
  let offset=0;
  for(const {person,start,end} of roomTags(item.body,item.mentions)){
    const mark=document.createElement('span');mark.className='chat-mention';
    if(String(person.id)===String(group.me?.id))mark.classList.add('mentions-me');
    mark.textContent=item.body.slice(start,end);
    paragraph.append(item.body.slice(offset,start),mark);offset=end;
  }
  paragraph.append(item.body.slice(offset));
}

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
