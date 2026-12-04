// Positions in a saved session refer to a plan row and a one-based set number.
// Two rows may prescribe the same exercise with different targets or weights.
export function createRun(plan, token) {
  return {
    version: 2, token, title: plan.title,
    items: plan.items.map(item => ({...structuredClone(item), done:[]})),
    index:0, set:1, phase:'ready', since:null, bankedMs:0,
    rest:0, restHeldMs:0, drafts:{}, closed:[]
  };
}

function sameLesson(run, plan) {
  if (run.title !== plan.title || run.items.length !== plan.items.length) return false;
  const fields = ['id','name','focus','part','unit','sets','target','kg','assist_kg','rest'];
  return run.items.every((row,i) => {
    const next = plan.items[i];
    if (!fields.every(key => row[key] === next[key])) return false;
    for (let set=1; set<=row.sets; set++) {
      if (!['target','kg','assist_kg','rest'].every(key => row.per_set?.[set]?.[key] === next.per_set?.[set]?.[key])) return false;
    }
    return true;
  });
}

// Only the first session owns a running clock. Prior sessions keep their set times and results.
export function openLesson(sessions, plan, token, now) {
  const [current,...paused] = sessions;
  if (current && sameLesson(current,plan)) return sessions;
  const existing = paused.find(session => sameLesson(session,plan));
  const next = existing || createRun(plan,token);
  const others = paused.filter(session => session !== existing);
  if (current && (current.since !== null || current.bankedMs || Object.keys(current.drafts).length ||
      current.closed.length || current.items.some(item => item.done.length))) {
    pauseClock(current,now);
    others.unshift(current);
  }
  return [next,...others];
}

const entryKey = (index, set) => index + '/' + set;

export function draftFor(run, index = run.index, set = run.set) {
  return run.drafts[entryKey(index,set)];
}
export function startedSet(run, index = run.index, set = run.set) {
  return draftFor(run,index,set)?.ms !== undefined;
}
function validWeight(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1000;
}
// A weight entered during a rest belongs to the selected set, independently of its clock.
export function changeSetWeight(run, weight) {
  if (!validWeight(weight) || run.phase==='end' || resultFor(run.items[run.index],run.set)) return false;
  const draft = run.drafts[entryKey(run.index,run.set)] ??= {};
  draft.kg = weight;
  return true;
}
export function recordWeightChange(run, reps, currentWeight, nextWeight) {
  if (run.phase!=='work' || !Number.isInteger(reps) || reps<1 || !validWeight(currentWeight) || !validWeight(nextWeight)) return false;
  const draft = draftFor(run), row = run.items[run.index];
  const segments = draft.segments || [];
  const recorded = segments.reduce((sum,part)=>sum+part.target,0)+reps;
  if (recorded>2000) return false;
  segments.push({target:reps,kg:currentWeight});
  draft.segments = segments;
  draft.kg = nextWeight;
  draft.target = Math.max(0,(row.per_set?.[run.set]?.target ?? row.target)-recorded);
  return true;
}
export function undoWeightChange(run) {
  const draft=draftFor(run), previous=draft?.segments?.pop();
  if (!previous) return false;
  draft.kg=previous.kg; draft.target=previous.target;
  if (!draft.segments.length) delete draft.segments;
  return true;
}

export function resultFor(row, set) {
  return row.done.find((result, index) => (result.set ?? index+1) === set);
}

export function firstPending(row, start = 1) {
  const completed = new Set(row.done.map((result,index) => result.set ?? index+1));
  for (let offset=0; offset<row.sets; offset++) {
    const set = 1 + (start-1+offset) % row.sets;
    if (!completed.has(set)) return set;
  }
  return null;
}

export function restoreRun(saved, isTimedRow) {
  if (!saved?.items?.length) return null;
  if (saved.version === 2) return saved;
  const row = saved.items[saved.index];
  const set = Math.min(row?.sets || 1, (row?.done.length || 0) + 1);
  const run = {...saved, version:2, index:row ? saved.index : saved.items.length-1, set,
    drafts:{}, closed:[], bankedMs:saved.bankedMs + saved.heldMs,
    restHeldMs:saved.phase === 'rest' ? saved.heldMs : 0};
  if (saved.phase === 'work' && row) {
    run.drafts[entryKey(run.index,set)] = {ms:saved.heldMs, bell:saved.bell,
      target:!saved.manualTime && isTimedRow(row) ? '' : saved.actualTarget, kg:saved.actualKg};
  }
  // The former skip action moved forward without recording the outstanding sets.
  run.closed = saved.items.flatMap((item,i) => i < saved.index && item.done.length < item.sets ? [i] : []);
  for (const field of ['heldMs','bell','manualTime','actualTarget','actualKg']) delete run[field];
  return run;
}

function liveMs(run, now) {
  if (run.since === null) return 0;
  const delta = Math.max(0, now - run.since);
  return run.phase === 'rest' ? Math.min(delta, Math.max(0,run.rest*1000 - run.restHeldMs)) : delta;
}

export function elapsedMs(run, now) {
  const held = run.phase === 'rest' ? run.restHeldMs : (draftFor(run)?.ms || 0);
  return held + liveMs(run,now);
}

export function pauseClock(run, now) {
  if (run.since === null) return;
  const delta = liveMs(run,now);
  run.bankedMs += delta;
  if (run.phase === 'work') draftFor(run).ms += delta;
  if (run.phase === 'rest') run.restHeldMs += delta;
  run.since = null;
}

export function selectSet(run, index, set, now) {
  const row = run.items[index];
  if (!row || !Number.isInteger(set) || set<1 || set>row.sets) return;
  if (run.phase !== 'end' && index === run.index && set === run.set) return;
  // An unfinished set keeps its own stopwatch and inputs. Choosing another pending
  // set during a rest only changes which one is next.
  if (run.phase !== 'rest' || resultFor(row,set)) {
    pauseClock(run,now);
    run.phase = startedSet(run,index,set) ? 'work' : 'ready';
  }
  run.index = index; run.set = set;
}

export function beginSet(run, now) {
  if (resultFor(run.items[run.index],run.set)) return false;
  pauseClock(run,now);
  run.closed = run.closed.filter(index => index !== run.index);
  const draft = run.drafts[entryKey(run.index,run.set)] ??= {};
  draft.ms ??= 0; draft.bell ??= false;
  run.phase = 'work'; run.since = now;
  return true;
}

export function nextPending(run) {
  for (let offset=0; offset<run.items.length; offset++) {
    const index = (run.index + offset) % run.items.length;
    if (run.closed.includes(index)) continue;
    const set = firstPending(run.items[index],offset === 0 ? run.set+1 : 1);
    if (set !== null) return {index,set};
  }
  return null;
}

function advance(run, rest, now) {
  const next = nextPending(run);
  if (!next) { run.phase = 'end'; return; }
  run.index = next.index; run.set = next.set; run.rest = rest; run.restHeldMs = 0;
  run.phase = rest ? 'rest' : startedSet(run) ? 'work' : 'ready';
  run.since = rest ? now : null;
}

export function finishSet(run, actual, rest, now) {
  const row = run.items[run.index];
  if (run.phase !== 'work' || resultFor(row,run.set)) return false;
  const weight = row.assist_kg === undefined ? 'kg' : 'assist_kg';
  const dose = part => ({target:part.target, kg:0, [weight]:part.kg});
  const segments = (draftFor(run).segments || []).map(dose);
  if (actual.target>0) segments.push(dose(actual));
  if (!segments.length) return false;
  const result = {...segments.at(-1),set:run.set};
  if (segments.length>1) {
    result.target=segments.reduce((sum,part)=>sum+part.target,0);
    if (result.target>2000) return false;
    result.segments=segments;
  }
  pauseClock(run,now);
  row.done.push(result);
  delete run.drafts[entryKey(run.index,run.set)];
  advance(run,rest,now);
  return true;
}

export function closeExercise(run, now) {
  pauseClock(run,now);
  if (!run.closed.includes(run.index)) run.closed.push(run.index);
  advance(run,0,now);
}

export function endRest(run, now) {
  if (run.phase !== 'rest') return;
  pauseClock(run,now);
  run.phase = startedSet(run) ? 'work' : 'ready';
}

export function endRun(run, now) {
  pauseClock(run,now);
  run.phase = 'end';
}
