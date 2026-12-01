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

function memberActionCard(host,item,action,slot,question,receipts){
  const section=memberElement('section',null,'card member-action');
  const title=memberElement('h2');
  const status=memberElement('p',null,'subtle');
  status.setAttribute('role','status');
  const controls=memberElement('div',null,'actions');
  const submit=memberElement('button',null,'smallbtn');
  submit.type='button';submit.disabled=true;
  section.append(title);host.append(section);
  let file=null,auto=Boolean(action.direct);
  if(action.kind==='workout'){
    title.textContent=action.plan.title;
    const list=memberElement('ol');
    for(const row of action.rows)list.append(memberElement('li',row));
    section.append(list);
    const standalone=action.mode==='session' || (action.has_plan && action.mode!=='append');
    if(standalone){
      const href='../workouts#lesson='+item.id+'-'+slot;
      controls.append(memberLink('单独练这节课',href));
      if(action.open_now && action.mode!=='preview'){
        workoutDestinations.set(item.id,href);navigateAgentWorkout(item);
      }
    }
    if(action.mode==='append')submit.textContent='追加到今日计划并开练';
    else if(action.has_plan)submit.textContent='替换今日计划并开练';
    else submit.textContent='保存并开练';
    if(action.has_plan && action.mode!=='append')section.append(memberElement('p','单独开练会保留已有的今日计划。','subtle'));
    auto=action.mode==='append' || (action.mode==='replace' && !action.has_plan);
  }else if(action.kind==='profile'){
    const field=action.field;
    title.textContent={avatar:'更换我的头像',real_name:'修改我的真实姓名',nickname:'修改我的昵称'}[field];
    if(field==='avatar'){
      const quoted=group.turns.get(question?.quote)?.item;
      const source=question?.hasPhoto?question:quoted?.hasPhoto && String(quoted.member)===String(group.me.id)?quoted:null;
      const preview=memberElement('img');preview.width=64;preview.height=64;preview.alt='所选头像';preview.hidden=!source;
      if(source)preview.src=group.transport.imageUrl(source.id);
      const input=memberElement('input');input.type='file';input.accept='image/*';
      const picker=memberElement('label',source?'另选头像':'选择头像','field');
      picker.append(input);section.append(preview,picker);
      let objectUrl=null;
      input.onchange=()=>{
        file=input.files[0] || null;
        if(objectUrl)URL.revokeObjectURL(objectUrl);
        objectUrl=file?URL.createObjectURL(file):null;
        preview.hidden=!file&&!source;
        if(file || source)preview.src=objectUrl || group.transport.imageUrl(source.id);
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
  controls.append(submit);section.append(controls,status);
  function showReceipt(result){
    const link=memberLink(result.label,result.href);
    controls.replaceChildren(link);status.textContent=result.text;
    for(const picker of section.querySelectorAll('label'))picker.hidden=true;
    if(action.kind==='workout' && action.open_now && auto){
      workoutDestinations.set(item.id,result.href);navigateAgentWorkout(item);
    }
  }
  async function apply(go){
    submit.disabled=true;status.textContent='正在保存…';
    try{
      const result=await group.transport.applyAction(item.id,slot,file);
      showReceipt(result);
      if(action.kind==='profile')void syncGroup(true);
      if(go && action.kind==='workout')location.assign(result.href);
    }catch(error){
      status.textContent=error.message;submit.disabled=false;
      if(action.kind==='workout' && error.status===409){
        controls.replaceChildren(memberLink('查看最新计划','../workouts'));
      }
    }
  }
  submit.onclick=()=>apply(true);
  receipts.then(results=>{
    if(results[slot]){
      showReceipt(results[slot]);
      if(action.kind==='profile' && pendingAgentNavigation.has(item.replyTo))void syncGroup(true);
    }
    else if(auto && pendingAgentNavigation.has(item.replyTo))void apply(false);
    else submit.disabled=false;
  }).catch(error=>{status.textContent=error.message;submit.disabled=false;});
}

function renderAgentTurn(item,question,mine){
  const host=bot(item.body,'','filing');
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
      clubPractice('',action,host);
    }else if(mine && ['workout','moment','profile'].includes(action.kind)){
      receipts??=group.transport.receipts(item.id);
      memberActionCard(host,item,action,slot,question,receipts);
    }
  }
}
