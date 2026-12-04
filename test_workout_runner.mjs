import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRun, openLesson, restoreRun, draftFor, resultFor, firstPending, elapsedMs, pauseClock,
  selectSet, beginSet, finishSet, closeExercise, endRest, endRun, changeSetWeight,
  recordWeightChange, undoWeightChange, startedSet} from './static/workout/run-session.js';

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
  assert.ok(recordWeightChange(run,6,30,20));
  assert.equal(draftFor(run).target,4);
  assert.ok(undoWeightChange(run));
  assert.equal(draftFor(run).kg,30);
  assert.ok(recordWeightChange(run,6,30,20));
  run=restoreRun(JSON.parse(JSON.stringify(run)),()=>false);
  assert.ok(finishSet(run,{target:4,kg:20},20,1100));
  assert.deepEqual(run.items[0].done,[{set:1,target:10,kg:0,assist_kg:20,
    segments:[{target:6,kg:0,assist_kg:30},{target:4,kg:0,assist_kg:20}]}]);
  assert.equal(run.phase,'end');
});
