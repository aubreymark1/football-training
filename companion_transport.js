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
