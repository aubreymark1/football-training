const alingStrips = __ACTOR_STRIPS__;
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
  if(messages.lastElementChild?.dataset.pose==='focus') return 'focus';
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
