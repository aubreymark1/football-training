"""Calendar entries and comparable exercise performances from a player's own sessions."""
import calendar
import json
from datetime import date, timedelta

SIDE_NAMES = {'left':'左侧', 'right':'右侧'}

def read_day(value):
    day = date.fromisoformat(value)
    if day.isoformat() != value:
        raise ValueError('请选择有效的日期')
    return day


def day_after(day):
    return (day + timedelta(days=1)).isoformat() if day < date.max else '9999-12-32'


def diary(c, uid, today, month_value, day_value, page):
    selected = read_day(day_value) if day_value else None
    month = selected or (read_day(month_value + '-01') if month_value else read_day(today))
    first = month.replace(day=1)
    last = month.replace(day=calendar.monthrange(month.year, month.month)[1])
    bounds = (uid, first.isoformat(), day_after(last))
    finished = {r['day']: r for r in c.execute('''SELECT substr(coalesce(started_at,created),1,10) day,
        count(*) n, sum(seconds) seconds FROM workout_logs WHERE user_id=? AND coalesce(started_at,created)>=? AND coalesce(started_at,created)<?
        GROUP BY day''', bounds)}
    pending = dict(c.execute('''SELECT day,count(*) FROM workout_schedule WHERE user_id=?
        AND day>=? AND day<? AND log_id IS NULL GROUP BY day''', bounds))
    weeks = []
    for week in calendar.Calendar().monthdayscalendar(month.year, month.month):
        days = []
        for n in week:
            stamp = month.replace(day=n).isoformat() if n else None
            days.append(dict(n=n, date=stamp, planned=pending.get(stamp, 0),
                             done=finished[stamp]['n'] if stamp in finished else 0))
        weeks.append(days)

    log_query = '''SELECT w.id,w.title,w.seconds,substr(coalesce(w.started_at,w.created),1,10) day,coalesce(w.started_at,w.created) sort_time,
        r.status,'done' kind,w.rowid seq FROM workout_logs w LEFT JOIN records r ON r.id=w.record_id
        WHERE w.user_id=?'''
    args = [uid]
    if selected or month_value:
        start, stop = (selected.isoformat(), day_after(selected)) if selected else bounds[1:]
        log_query += ''' AND coalesce(w.started_at,w.created)>=? AND coalesce(w.started_at,w.created)<?
            UNION ALL SELECT id,title,NULL,day,day,NULL,'planned',rowid FROM workout_schedule
            WHERE user_id=? AND day>=? AND day<? AND log_id IS NULL'''
        args.extend([start, stop, uid, start, stop])
    rows = c.execute(log_query + ' ORDER BY sort_time DESC,seq DESC LIMIT 21 OFFSET ?',
                     (*args, (page-1)*20)).fetchall()
    return dict(month=month, selected=selected, weeks=weeks, rows=rows[:20], more=len(rows)>20,
                previous=(first-timedelta(days=1)).isoformat()[:7] if first>date.min else None,
                following=day_after(last)[:7] if last<date.max else None,
                count=sum(r['n'] for r in finished.values()),
                minutes=(sum(r['seconds'] for r in finished.values())+59)//60)


def exercise_filters(row, exercise):
    params = {'exercise': row['id'], 'unit': row.get('unit', exercise['unit'])}
    if row['id'] == 'custom':
        params['name'] = row['name']
    if 'assist_kg' in row or row['id'] == 'machine-assisted-pull-up':
        params['load'] = 'assist_kg'
    return params


def performances(c, uid, exercise, filters, *, page=1, previous=False):
    # The indexed player/date scan stops once the requested matching sessions
    # have been found. Older entries omit both their default unit and set number.
    query = '''SELECT w.id,coalesce(w.started_at,w.created) stamp,w.title,w.items FROM workout_logs w WHERE w.user_id=?
        AND EXISTS (SELECT 1 FROM json_each(w.items) AS e WHERE json_extract(e.value,'$.id')=?
        AND coalesce(json_extract(e.value,'$.unit'),?)=?
        AND coalesce(json_extract(e.value,'$.name'),'')=?
        AND (json_type(e.value,'$.assist_kg') IS NOT NULL OR json_extract(e.value,'$.id')='machine-assisted-pull-up')=?
        AND json_array_length(e.value,'$.done')>0'''
    base = dict(filters)
    side = base.pop('side', None)
    args = [uid, base['exercise'], exercise['unit'], base['unit'], base.get('name',''), int('load' in base)]
    if side:
        query += ''' AND EXISTS (SELECT 1 FROM json_each(e.value,'$.done') AS s
            WHERE json_extract(e.value,'$.sides[' || (coalesce(json_extract(s.value,'$.set'),s.key+1)-1) || ']')=?)'''
        args.append(side)
    else:
        query += " AND json_type(e.value,'$.sides') IS NULL"
    query += ') ORDER BY coalesce(w.started_at,w.created) DESC,w.rowid DESC LIMIT ? OFFSET ?'
    args.extend([1 if previous else 21, (page-1)*20])
    results = []
    for log in c.execute(query, args):
        groups = []
        for row in json.loads(log['items']):
            if row['id']!=base['exercise'] or exercise_filters(row,exercise)!=base:
                continue
            # Unlabelled historical sets stay unlabelled and retain their original numbering.
            if (side and side not in row.get('sides', ())) or (not side and row.get('sides')):
                continue
            positions = {n:i for i,n in enumerate(
                (n for n in range(1,row['sets']+1) if not side or row['sides'][n-1]==side),1)}
            actuals = {s.get('set',i):s for i,s in enumerate(row['done'],1)}
            groups.append({positions[n]:s for n,s in actuals.items() if n in positions})
        if previous:
            return [dict(day=log['stamp'][:10], id=log['id'], sets=groups)]
        sets = [s for group in groups for s in group.values()]
        load = base.get('load', 'kg')
        weights = [p.get(load, 0) for s in sets for p in s.get('segments', [s])]
        results.append(dict(id=log['id'], day=log['stamp'][:10], title=log['title'],
                            groups=len(sets), amount=round(sum(s['target'] for s in sets),3),
                            weight=min(weights) if 'load' in base else max(weights)))
    return results
