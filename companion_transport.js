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
  async function prepareTraining(form,id) {
    const initial=form.elements.task.selectedOptions[0].textContent;
    const button=form.querySelector('[type="submit"]');
    button.disabled=true;
    try {
      const [{tasks,csrf},draft]=await Promise.all([sessionInfo(),api('group/messages/'+id+'/training')]);
      if(draft.record) {showGroupReceipt(form,draft.record);return;}
      form.dataset.source=id;
      const select=form.elements.task;
      select.replaceChildren(new Option('自主训练','free'));
      for(const task of tasks) select.add(new Option(task.title,String(task.id)));
      const requested=[...select.options].find(option=>option.text===initial);
      if(requested) select.value=requested.value;
      else {select.add(new Option('选择本周任务',''),0);select.value='';}
      for(const [name,value] of [['csrf',csrf],['moments_notice','1'],['group_ticket',draft.ticket]]) {
        const input=document.createElement('input');input.type='hidden';input.name=name;input.value=value;form.append(input);
      }
      button.disabled=false;
    } catch(error) {
      const notice=form.querySelector('[data-practice-error]');notice.hidden=false;notice.textContent=error.message;
    }
  }
  async function submitTraining(form) {
    const path=form.elements.task.value==='free'?'../free':'../submit/'+encodeURIComponent(form.elements.task.value);
    try {await fetch(path,{method:'POST',credentials:'same-origin',body:new FormData(form)});}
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
  let catalog;
  async function workoutPlan(){
    if(!catalog)catalog=api('../workouts/catalog').then(data=>new Map(data.exercises.map(ex=>[ex.id,ex]))).catch(error=>{catalog=null;throw error;});
    const [plan,moves]=await Promise.all([api('../workouts/plan'),catalog]);
    return {plan,moves};
  }
  window.clubChat={sessionInfo,post,react,feed:(after,changes)=>api('group/messages?after='+after+'&reactions_after='+changes),imageUrl,evidence,prepareTraining,submitTraining,
    workoutPlan,workoutLogs:(thisWeek=false)=>api('../workouts/logs'+(thisWeek?'?period=this-week':''))};
})();
