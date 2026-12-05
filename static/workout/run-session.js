import {partnerSet, sideCount} from './set-sides.js';

// Positions in a saved session refer to a plan row and a one-based set number.
// Two rows may prescribe the same exercise with different targets or weights.
export function createRun(plan, token) {
  return {
    version: 2, token, title: plan.title, ...(plan.booking ? {booking:plan.booking} : {}),
    items: plan.items.map(item => ({...structuredClone(item), done:[]})),
    index:0, set:1, phase:'ready', since:null, bankedMs:0, startedAt:null, endedAt:null,
    rest:0, restHeldMs:0, drafts:{}, closed:[]
  };
}

function sameLesson(run, plan) {
  if (plan.token) return run.token === plan.token;
  if (run.booking || plan.booking) return run.booking === plan.booking;
  if (run.title !== plan.title || run.items.length !== plan.items.length) return false;
  const fields = ['id','name','focus','part','unit','sets','target','kg','assist_kg','rest'];
  return run.items.every((item,i) => {
    const row = run.originalRows?.[i] || item;
    const next = plan.items[i];
    if (!fields.every(key => row[key] === next[key])) return false;
    if (!!row.sides !== !!next.sides || row.sides?.some((side,j)=>side!==next.sides[j])) return false;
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
  if (current && (current.since !== null || current.bankedMs || current.originalRows || Object.keys(current.drafts).length ||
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

function rememberRow(run, row) {
  // Group changes belong to this session. Keep the starting prescription for
  // matching a reopened lesson, including lessons saved by older clients.
  run.originalRows ??= {};
  if (!run.originalRows[run.index]) {
    const {done,...prescription} = row;
    run.originalRows[run.index] = structuredClone(prescription);
  }
}

export function addRunSet(run, side=run.items[run.index].sides?.[run.set-1]) {
  const row = run.items[run.index];
  if (row.sides && !['left','right'].includes(side)) return false;
  if ((row.sides ? sideCount(row,side) : row.sets) >= 50) return false;
  const last = row.sides ? row.sides.lastIndexOf(side)+1 : row.sets;
  rememberRow(run,row);
  const dose = {...row.per_set?.[last]}, load = 'assist_kg' in row ? 'assist_kg' : 'kg';
  const weight = draftFor(run,run.index,last)?.kg ?? resultFor(row,last)?.[load];
  if (weight != null && weight !== '' && validWeight(Number(weight))) dose[load] = Number(weight);
  const alreadyDone=row.done.length===row.sets;
  row.sets++;
  if (row.sides) row.sides.push(side);
  if (Object.keys(dose).length) (row.per_set ??= {})[row.sets] = dose;
  if (run.phase === 'end' || alreadyDone || run.closed.includes(run.index)) {
    run.closed = run.closed.filter(i => i !== run.index);
    run.set = row.sets;
    if (run.phase === 'end') run.phase = 'ready';
  }
  return true;
}

export function removableSet(run, side=run.items[run.index].sides?.[run.set-1]) {
  const row = run.items[run.index];
  if (row.sets <= 1 || run.phase === 'end') return null;
  for (let n=row.sets; n>=1; n--) {
    if ((!row.sides || row.sides[n-1]===side) && !resultFor(row,n) && !startedSet(run,run.index,n)) return n;
  }
  return null;
}

export function removeRunSet(run, now, side) {
  const n = removableSet(run,side);
  if (n === null) return false;
  const row = run.items[run.index];
  rememberRow(run,row);
  row.done.forEach((actual,i) => {
    const position = actual.set ?? i+1;
    if (position > n) actual.set = position-1;
  });
  for (let i=n; i<=row.sets; i++) {
    const key = entryKey(run.index,i), next = draftFor(run,run.index,i+1);
    if (next) run.drafts[key] = next; else delete run.drafts[key];
    if (row.per_set?.[i+1]) row.per_set[i] = row.per_set[i+1];
    else if (row.per_set) delete row.per_set[i];
  }
  row.sets--;
  row.sides?.splice(n-1,1);
  if (run.set > n) run.set--;
  else if (run.set === n) {
    const next = firstPending(row,Math.min(n,row.sets));
    if (next) run.set = next;
    else {
      run.set = row.sets;
      const pending = nextPending(run);
      if (pending) { run.index = pending.index; run.set = pending.set; }
      else endRun(run,now);
    }
  }
  if (run.phase!=='end' && !nextPending(run)) endRun(run,now);
  return true;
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
function appendDose(draft, current, planned) {
  const segments = draft.segments ??= [];
  segments.push(current);
  const total = segments.reduce((sum,part)=>sum+(Number(part.target) || 0),0);
  draft.target = segments.every(part=>part.target>0) && planned>total ? planned-total : '';
  draft.kg = '';
}
export function addWeightRow(run, current) {
  const draft=draftFor(run), row=run.items[run.index];
  if (run.phase!=='work' || !draft || (draft.segments?.length || 0)>=1999) return false;
  appendDose(draft,current,row.per_set?.[run.set]?.target ?? row.target);
  return true;
}
export function removeWeightRow(run, index) {
  const draft=draftFor(run);
  if (run.phase!=='work' || !draft?.segments?.length || !Number.isInteger(index) || index<0 || index>draft.segments.length) return false;
  if (index===draft.segments.length) {
    const last=draft.segments.pop();
    draft.kg=last.kg; draft.target=last.target;
  } else draft.segments.splice(index,1);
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
  if (saved.version === 2) {
    // Older sessions kept an open weight-change form separately from the set.
    for (const [key,draft] of Object.entries(saved.drafts || {})) {
      const edit=draft?.weightEdit;
      if (!edit) continue;
      delete draft.weightEdit;
      if (edit.reps!=='' || edit.next!=='') {
        const [index,set]=key.split('/').map(Number), row=saved.items[index];
        if (!row) continue;
        const load='assist_kg' in row?'assist_kg':'kg', override=row.per_set?.[set];
        appendDose(draft,{kg:draft.kg ?? override?.[load] ?? row[load] ?? 0, target:edit.reps},
          override?.target ?? row.target);
        draft.kg=edit.next;
      }
    }
    return saved;
  }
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
  if ('startedAt' in run) { run.startedAt ??= now; run.endedAt=null; }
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

function advance(run, rest, now, next=nextPending(run)) {
  if (!next) { endRun(run,now); return; }
  run.index = next.index; run.set = next.set; run.rest = rest; run.restHeldMs = 0;
  run.phase = rest ? 'rest' : startedSet(run) ? 'work' : 'ready';
  run.since = rest ? now : null;
}

export function finishSet(run, actual, rest, now) {
  const row = run.items[run.index];
  if (run.phase !== 'work' || resultFor(row,run.set)) return false;
  const weight = row.assist_kg === undefined ? 'kg' : 'assist_kg';
  const parts = [...(draftFor(run).segments || [])];
  const split=parts.length>0, target=Number(actual.target);
  if (!Number.isFinite(target) || target<0) return false;
  if (target>0) parts.push(actual);
  if (parts.some(part=>{
    const count=Number(part.target);
    return part.kg==null || part.kg==='' || !validWeight(Number(part.kg)) ||
      !Number.isFinite(count) || count<=0 || (split && (!Number.isInteger(count) || count>2000));
  })) return false;
  const segments = parts.map(p=>({target:Number(p.target), kg:0, [weight]:Number(p.kg)}));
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
  const partner=partnerSet(row,run.set);
  if (partner && !resultFor(row,partner)) {
    advance(run,row.per_set?.[run.set]?.rest ?? 0,now,{index:run.index,set:partner});
  } else advance(run,rest,now);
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
  if (run.startedAt != null) run.endedAt ??= Math.max(now,run.startedAt);
}
