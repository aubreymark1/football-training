import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRun, openLesson, restoreRun, draftFor, resultFor, firstPending, elapsedMs, pauseClock,
  selectSet, beginSet, finishSet, closeExercise, endRest, endRun, changeSetWeight,
  addWeightRow, removeWeightRow, startedSet, addRunSet, removeRunSet, removableSet} from './static/workout/run-session.js';
import {allocateSides, setLabel} from './static/workout/set-sides.js';

const plan = {title:'交替练习',items:[
  {id:'squat',sets:3,target:8,rest:15,kg:20,per_set:{3:{kg:35}}},
  {id:'squat',sets:2,target:6,rest:30,kg:10}
]};

test('opening a room lesson resumes the right set and pauses the prior workout only when switching', () => {
  const run=createRun(plan,'first');
  selectSet(run,0,3,0); beginSet(run,1000);
  assert.equal(openLesson([run],structuredClone(plan),'unused',2000)[0],run);
  const other=structuredClone(plan); other.items[0].per_set[3].kg=40;
  const switched=openLesson([run],other,'second',4000);
  assert.deepEqual(switched.map(r=>r.token),['second','first']);
  assert.equal(run.since,null);
  assert.equal(draftFor(run,0,3).ms,3000);
  const returned=openLesson(switched,plan,'unused',10000);
  assert.deepEqual(returned.map(r=>r.token),['first']);
  assert.equal(returned[0].set,3);
  assert.equal(elapsedMs(returned[0],10000),3000);
});

test('a player can start with set three, park it, and finish another row of the same exercise', () => {
  let run=createRun(plan,'session');
  assert.equal(run.since,null);
  selectSet(run,0,3,0); beginSet(run,1000);
  Object.assign(draftFor(run), {target:'7',kg:'37.5'});
  selectSet(run,1,2,4000);
  assert.equal(run.phase,'ready');
  assert.equal(run.bankedMs,3000);
  beginSet(run,5000);
  finishSet(run,{kg:10,target:6},15,7000);
  assert.deepEqual(run.items[1].done,[{set:2,kg:10,target:6}]);
  assert.deepEqual([run.index,run.set,run.phase],[1,1,'rest']);
  selectSet(run,0,3,9000);
  assert.equal(run.phase,'rest');
  assert.equal(elapsedMs(run,10000),3000);
  endRest(run,50000);
  assert.equal(run.bankedMs,20000);
  assert.equal(run.phase,'work');
  assert.equal(run.since,null);
  run=restoreRun(JSON.parse(JSON.stringify(run)),()=>false);
  assert.deepEqual(draftFor(run), {ms:3000,bell:false,target:'7',kg:'37.5'});
  beginSet(run,51000);
  assert.equal(elapsedMs(run,53000),5000);
  finishSet(run,{kg:37.5,target:7},0,53000);
  assert.equal(run.bankedMs,22000);
  assert.deepEqual([run.index,run.set],[0,1]);
  assert.equal(resultFor(run.items[0],1),undefined);
  assert.equal(resultFor(run.items[0],3).kg,37.5);
  assert.equal(finishSet(run,{target:99,kg:99},0,53000),false);
});

test('ending an exercise leaves its untrained sets empty and permits an explicit return', () => {
  const run=createRun(plan,'session');
  selectSet(run,0,3,0); beginSet(run,100);
  finishSet(run,{target:7,kg:35},0,500);
  beginSet(run,500);
  closeExercise(run,600);
  assert.deepEqual([run.index,run.set,run.closed],[1,1,[0]]);
  closeExercise(run,600);
  assert.equal(run.phase,'end');
  selectSet(run,0,1,1000); beginSet(run,1000);
  assert.deepEqual(run.closed,[1]);
  finishSet(run,{target:8,kg:20},0,3000);
  assert.deepEqual(run.items[0].done.map(s=>s.set),[3,1]);
  assert.equal(firstPending(run.items[0]),2);
  assert.equal(beginSet(Object.assign(run,{set:3}),3010),false);
  endRun(run,5000);
  assert.equal(run.bankedMs,2500);
});

test('resume a legacy running or paused set without adding previously elapsed time twice', () => {
  const legacy={token:'old',title:'旧训练',index:0,phase:'work',rest:5,items:[{...plan.items[0],done:[{target:6,kg:15}]}],
    since:7000,heldMs:1000,bankedMs:4500,actualTarget:8,actualKg:22.5,bell:false};
  const run=restoreRun(legacy,()=>true);
  assert.equal(run.set,2);
  assert.equal(draftFor(run).target,'');
  assert.equal(resultFor(run.items[0],1).kg,15);
  pauseClock(run,9000); assert.equal(elapsedMs(run,30000),3000);
  assert.equal(run.bankedMs,7500);
  finishSet(run,{target:3,kg:22.5},0,35000);
  assert.equal(run.bankedMs,7500);
  assert.deepEqual(run.items[0].done.map(s=>s.set),[undefined,2]);
});

test('rest can be paused or ended early without stealing time from the next set', () => {
  const run=createRun(plan,'session');
  beginSet(run,0); finishSet(run,{target:5,kg:0},30,1000);
  pauseClock(run,6000);
  assert.equal(elapsedMs(run,100000),5000);
  selectSet(run,1,2,100000); beginSet(run,110000);
  assert.equal(elapsedMs(run,113000),3000);
  assert.equal(run.bankedMs,6000);
  endRun(run,113000);
  assert.equal(run.bankedMs,9000);
});

test('changing a weight before work or during a rest persists without starting or altering other sets', () => {
  let run=createRun(plan,'weight');
  assert.ok(changeSetWeight(run,32.5));
  assert.equal(startedSet(run),false);
  selectSet(run,0,2,0); selectSet(run,0,1,0);
  assert.equal(run.phase,'ready'); beginSet(run,100);
  assert.equal(draftFor(run).kg,32.5);
  finishSet(run,{kg:32.5,target:6},15,1100);
  assert.ok(changeSetWeight(run,0));
  selectSet(run,0,3,3000);
  assert.equal(draftFor(run),undefined);
  selectSet(run,0,2,5000);
  run=restoreRun(JSON.parse(JSON.stringify(run)),()=>false);
  endRest(run,30000);
  assert.equal(run.phase,'ready'); assert.equal(draftFor(run).kg,0);
  assert.equal(run.bankedMs,16000);
  assert.equal(run.items[0].kg,plan.items[0].kg);
  assert.equal(run.items[0].done[0].kg,32.5);
});

test('in-set weight changes, undo and resume retain all segments under one set number', () => {
  let run=createRun({title:'助力引体',items:[{id:'machine-assisted-pull-up',sets:1,target:10,rest:20,kg:0,assist_kg:30}]},'assistance');
  beginSet(run,100);
  assert.ok(addWeightRow(run,{target:6,kg:30}));
  assert.equal(draftFor(run).target,4);
  assert.ok(removeWeightRow(run,1));
  assert.equal(draftFor(run).kg,30);
  assert.ok(addWeightRow(run,{target:6,kg:30}));
  changeSetWeight(run,20);
  run=restoreRun(JSON.parse(JSON.stringify(run)),()=>false);
  assert.ok(finishSet(run,{target:4,kg:20},20,1100));
  assert.deepEqual(run.items[0].done,[{set:1,target:10,kg:0,assist_kg:20,
    segments:[{target:6,kg:0,assist_kg:30},{target:4,kg:0,assist_kg:20}]}]);
  assert.equal(run.phase,'end');
});

test('restoring a pending weight change keeps both entries editable and counts them once', () => {
  const run=createRun(plan,'older-editor');
  beginSet(run,100);
  Object.assign(draftFor(run),{kg:40,weightEdit:{reps:'5',next:'30'}});
  const restored=restoreRun(JSON.parse(JSON.stringify(run)));
  const draft=draftFor(restored);
  assert.deepEqual(draft.segments,[{target:'5',kg:40}]);
  assert.equal(draft.target,3);
  assert.equal(draft.kg,'30');
  assert.equal(draft.weightEdit,undefined);
  restoreRun(restored);
  assert.equal(draft.segments.length,1);
  assert.ok(finishSet(restored,{target:3,kg:30},0,200));
  assert.deepEqual(restored.items[0].done[0].segments,[{target:5,kg:40},{target:3,kg:30}]);
});

test('changing group counts retains the active clock, out-of-order results, doses and original lesson', () => {
  const run=createRun(plan,'extra');
  selectSet(run,0,3,0);beginSet(run,1000);changeSetWeight(run,37.5);
  assert.ok(addRunSet(run));assert.equal(run.items[0].per_set[4].kg,37.5);
  assert.ok(removeRunSet(run,2000));assert.equal(elapsedMs(run,2000),1000);
  assert.ok(removeRunSet(run,2500));assert.equal(run.set,2);
  assert.equal(run.items[0].per_set[2].kg,35);assert.equal(draftFor(run).kg,37.5);
  finishSet(run,{target:6,kg:37.5},15,3000);
  const moved=openLesson([run],{title:'另一节课',items:[plan.items[1]]},'other',4000);
  const restored=openLesson(moved,plan,'unused',4500)[0];
  assert.equal(restored.token,'extra');assert.equal(restored.items[0].sets,2);
  assert.equal(resultFor(restored.items[0],2).kg,37.5);assert.equal(plan.items[0].sets,3);
  assert.equal(removableSet(restored),1);removeRunSet(restored,5000);
  assert.equal(resultFor(restored.items[0],1).target,6);
  assert.equal(restored.index,1);assert.equal(restored.phase,'rest');
});

test('either side can go first, then its partner, then rest; extras and unfinished sides stay independent', () => {
  const row={id:'dumbbell-row',target:8,kg:12,sets:4,rest:45};
  allocateSides(row,2,2);row.per_set={2:{kg:10},3:{target:6}};
  const lesson={title:'单侧划船',items:[row]};
  const run=createRun(lesson,'side');
  selectSet(run,0,2,0);beginSet(run,1000);finishSet(run,{target:5,kg:10},45,3000);
  assert.equal(run.set,1);assert.equal(run.phase,'ready');
  beginSet(run,4000);changeSetWeight(run,13);addWeightRow(run,{target:4,kg:13});changeSetWeight(run,10);
  assert.ok(removeRunSet(run,5000,'right'));assert.equal(removableSet(run,'right'),null);
  assert.ok(addRunSet(run,'left'));assert.equal(run.items[0].sets,4);
  assert.equal(draftFor(run).segments[0].kg,13);assert.equal(elapsedMs(run,6000),2000);
  finishSet(run,{target:4,kg:10},45,7000);
  assert.equal(run.phase,'rest');assert.equal(setLabel(run.items[0],run.set),'左侧 第 2 组');
  assert.deepEqual(restoreRun(JSON.parse(JSON.stringify(run))).items[0].sides,['left','right','left','left']);
  assert.equal(resultFor(run.items[0],2).target,5);
  assert.equal(run.startedAt,1000);endRun(run,9000);endRun(run,19000);
  assert.equal(run.endedAt,9000);
  assert.ok(addRunSet(run,'right'));assert.equal(run.phase,'ready');
  assert.equal(setLabel(run.items[0],run.set),'右侧 第 2 组');
  beginSet(run,20000);finishSet(run,{target:8,kg:10},45,22000);endRun(run,22000);
  assert.equal(run.endedAt,22000);assert.equal(run.startedAt,1000);
});

test('asymmetric plans preserve side-specific overrides and respect the per-side limit', () => {
  const row={sets:4,target:10,kg:0,rest:30};allocateSides(row,2,2);
  row.per_set={2:{kg:5},3:{kg:20},4:{kg:7}};
  assert.ok(allocateSides(row,1,3));assert.deepEqual(row.sides,['left','right','right','right']);
  assert.deepEqual(row.per_set,{2:{kg:5},3:{kg:7}});
  assert.ok(allocateSides(row,0,50));assert.equal(allocateSides(row,0,0),false);
  const run=createRun({title:'满组',items:[row]},'max');
  assert.equal(addRunSet(run,'right'),false);assert.equal(addRunSet(run,'left'),true);
  const scheduled={title:'满组',items:[row],booking:'appointment'};
  const separate=openLesson([run],scheduled,'booked',0);
  assert.deepEqual(separate.map(r=>r.token),['booked','max']);
  assert.equal(openLesson(separate,scheduled,'retry',100)[0].token,'booked');
});

test('restoreRun tolerates missing drafts and orphaned weightEdit entries', () => {
  const withoutDrafts={version:2,token:'nodrafts',title:'恢复',items:[structuredClone(plan.items[0])],index:0,set:1,phase:'ready',since:null,bankedMs:0,rest:0,restHeldMs:0,closed:[]};
  assert.equal(restoreRun(withoutDrafts)?.token,'nodrafts');
  const orphaned={...withoutDrafts,token:'orphan',drafts:{'9/1':{weightEdit:{reps:'5',next:'20'}}}};
  const restored=restoreRun(orphaned);
  assert.equal(restored.drafts['9/1'].weightEdit,undefined);
});

test('share-card opens the sheet without eager fetch and caches the lazy image fetch', async () => {
  const fs=await import('node:fs'), vm=await import('node:vm');
  let fetches=0, shown=0, shared=null;
  const sendFile={hidden:true};
  const elements={
    report:{dataset:{share:'/share',csrf:'tok'},querySelector:()=>({href:'/card.png'})},
    'share-card':{},'share-sheet':{showModal(){shown++;},close(){}},
    'share-url':{value:'',hidden:true,dataset:{url:''}},'copy-card':{},'revoke-card':{hidden:true},
    'share-status':{textContent:'old'},'send-card-file':sendFile,'close-share':{}
  };
  class FakeFile { constructor(parts,name,opts){ this.name=name; this.type=opts?.type; } }
  const ctx={
    document:{getElementById:id=>elements[id]}, location:{href:'https://example.test/workouts/logs/1'}, URL,
    File:FakeFile, navigator:{canShare:()=>true,share:async data=>{shared=data;}},
    fetch:async()=>{ fetches++; return {ok:true,blob:async()=>({type:'image/png'})}; }
  };
  vm.runInNewContext(fs.readFileSync(new URL('./static/workout/share-card.js',import.meta.url),'utf8'),ctx);
  assert.equal(fetches,0);
  elements['share-card'].onclick();
  assert.equal(shown,1);
  assert.equal(elements['share-status'].textContent,'');
  await new Promise(r=>setTimeout(r,0));
  assert.equal(fetches,1);
  assert.equal(sendFile.hidden,false);
  elements['share-card'].onclick();
  assert.equal(shown,2);
  assert.equal(fetches,1);
  await sendFile.onclick();
  assert.equal(shared.files[0].name,'training.png');
});
