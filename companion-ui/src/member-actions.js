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
