"""Players' structured plans and training logs, linked to ordinary photo check-ins."""
import json
import math
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path

from flask import Response, abort, jsonify, redirect, render_template, request, url_for
import anthem_score
import workout_anatomy as anatomy
import workout_diary as diary
import workout_report as report

CATALOG = json.loads(Path(__file__).with_name('workout_catalog.json').read_text(encoding='utf-8'))
ILLUSTRATIONS = json.loads(Path(__file__).with_name('workout_illustrations.json').read_text(encoding='utf-8'))
CATALOG['bodyOrder'] = list(CATALOG['bodyParts'])
for exercise in CATALOG['exercises']:
    exercise['primaryPart'] = next(iter(exercise['parts']))
    exercise['muscleGroups'] = anatomy.distribution(exercise['parts'],exercise['muscles'])
    if exercise['group'] in ('ball','hybrid') and exercise['unit']=='reps':
        exercise['paces'] = {'reps':exercise['pace'], 'min':60}
    guide = {'image': f"guides/{exercise['id']}.webp", 'alt': exercise['name'] + '的两阶段动作图解'}
    exercise['art'] = {**ILLUSTRATIONS.get(exercise['id'], guide),
                       'motion': 'gym' if exercise['group'] in ('strength', 'mobility') else 'field'}
EXERCISES = {item['id']: item for item in CATALOG['exercises']}
FAMILY_FOR = {key:name for families in CATALOG['families'].values() for name,keys in families.items() for key in keys}
CATALOG_BYTES = json.dumps(CATALOG, ensure_ascii=False, separators=(',', ':')).encode()
CATALOG_TAG = sha256(CATALOG_BYTES).hexdigest()
UNITS = {'reps': '次', 'sec': '秒', 'min': '分钟', 'm': '米', 'km': '公里'}
LIMITS = {'reps': 2000, 'sec': 86400, 'min': 1440, 'm': 200000, 'km': 200}
REGIONS = {'upper': '上肢', 'lower': '下肢', 'core': '躯干'}


def init_schema(c):
    c.execute('''CREATE TABLE IF NOT EXISTS workout_plans (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL, plan TEXT NOT NULL)''')
    c.execute('''CREATE TABLE IF NOT EXISTS workout_logs (
        id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL, items TEXT NOT NULL, seconds INTEGER NOT NULL, created TEXT NOT NULL,
        started_at TEXT, ended_at TEXT, rpe INTEGER, device_kcal INTEGER, share_token TEXT,
        record_id INTEGER UNIQUE REFERENCES records(id) ON DELETE SET NULL)''')
    columns = {r[1] for r in c.execute('PRAGMA table_info(workout_logs)')}
    for name,kind in [('started_at','TEXT'),('ended_at','TEXT'),('rpe','INTEGER'),('device_kcal','INTEGER'),('share_token','TEXT')]:
        if name not in columns:
            c.execute(f'ALTER TABLE workout_logs ADD COLUMN {name} {kind}')
    c.execute('CREATE UNIQUE INDEX IF NOT EXISTS workout_logs_share ON workout_logs(share_token) WHERE share_token IS NOT NULL')
    c.execute('CREATE INDEX IF NOT EXISTS workout_logs_player ON workout_logs(user_id, created DESC)')
    c.execute('CREATE INDEX IF NOT EXISTS workout_logs_date ON workout_logs(user_id,coalesce(started_at,created) DESC)')
    c.execute('''CREATE TABLE IF NOT EXISTS workout_schedule (
        id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day TEXT NOT NULL, title TEXT NOT NULL, items TEXT NOT NULL,
        log_id TEXT UNIQUE REFERENCES workout_logs(id) ON DELETE CASCADE)''')
    c.execute('CREATE INDEX IF NOT EXISTS workout_schedule_player ON workout_schedule(user_id,day)')


def number(value, low, high, *, whole=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
        raise ValueError('训练数值超出范围')
    if whole and value != int(value):
        raise ValueError('该项需要填写整数')
    return int(value) if value == int(value) else round(value, 3)


def label(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError('请检查训练名称')
    return ' '.join(value.split())


def normalize(payload, *, completed=False, new_prescription=False):
    if not isinstance(payload, dict) or not isinstance(payload.get('items'), list) or len(payload['items']) > 40:
        raise ValueError('每份计划最多容纳 40 个动作')
    title = label(payload.get('title', '我的训练'), 40)
    rows = []
    for raw in payload['items']:
        if not isinstance(raw, dict) or not isinstance(raw.get('id'), str):
            raise ValueError('动作格式有误')
        key = raw['id']
        entry = {'id': key}
        if key == 'custom':
            unit, focus = raw.get('unit'), raw.get('focus')
            if not isinstance(unit, str) or unit not in UNITS or not isinstance(focus, str) or focus not in CATALOG['dimensions']:
                raise ValueError('请选择自定义动作的计量方式和训练方向')
            entry.update(name=label(raw.get('name'), 30), unit=unit, focus=focus)
            if raw.get('part'):
                if not isinstance(raw['part'], str) or raw['part'] not in CATALOG['bodyParts']:
                    raise ValueError('请选择有效的训练部位')
                entry['part'] = raw['part']
        elif key in EXERCISES:
            ex = EXERCISES[key]
            unit = raw.get('unit', ex['unit'])
            if not isinstance(unit, str) or (unit != ex['unit'] and unit not in ex.get('paces', {})):
                raise ValueError('这个动作不支持该计量方式')
            if unit != ex['unit']:
                entry['unit'] = unit
        else:
            raise ValueError('动作不在当前动作库中')
        # Older assisted-dip records used kg for external weight. New picks store
        # counterweight separately so historical training volume keeps its meaning.
        move = EXERCISES.get(key, {})
        machine_assisted = move.get('assisted', False)
        assisted = 'assist_kg' in raw or key == 'machine-assisted-pull-up' or (new_prescription and machine_assisted)
        if assisted and not machine_assisted:
            raise ValueError('只有助力器械动作可以记录助力重量')
        weight_key = 'assist_kg' if assisted else 'kg'

        def target_value(value, *, actual=False):
            fractional = unit == 'km' or (actual and unit == 'min')
            return number(value, 0.001 if fractional else 1, LIMITS[unit], whole=not fractional)
        def dose(data, *, actual=False):
            result = {'target': target_value(data.get('target'), actual=actual),
                      'kg': number(data.get('kg', 0), 0, 1000)}
            if (assisted and result['kg'] != 0) or (not assisted and 'assist_kg' in data):
                raise ValueError('请分别填写外加负重或器械助力')
            if assisted:
                result['assist_kg'] = number(data.get('assist_kg', 0), 0, 1000)
            return result
        entry.update(dose(raw))
        entry.update(sets=number(raw.get('sets'), 1, 100 if 'sides' in raw else 50, whole=True),
                     rest=number(raw.get('rest'), 0, 900, whole=True))
        if 'sides' in raw:
            sides = raw['sides']
            if (not isinstance(sides, list) or len(sides)!=entry['sets']
                    or any(side not in ('left','right') for side in sides)
                    or max(sides.count('left'),sides.count('right'))>50):
                raise ValueError('请为每一组指定左侧或右侧，每侧最多 50 组')
            entry['sides'] = sides
        elif new_prescription and move.get('sideMode') == 'separate':
            entry['sides'] = ['left' if i % 2 == 0 else 'right' for i in range(entry['sets'])]
        overrides = raw.get('per_set', {})
        if not isinstance(overrides, dict) or len(overrides) > entry['sets']:
            raise ValueError('请检查逐组安排')
        for position in sorted(overrides, key=str):
            fields = overrides[position]
            if not isinstance(position, str) or not position.isascii() or not position.isdigit() or len(position)>3 or str(int(position))!=position or not 1<=int(position)<=entry['sets']:
                raise ValueError('逐组安排的组号有误')
            if not isinstance(fields, dict) or fields.keys() - {'target',weight_key,'rest'}:
                raise ValueError('逐组安排仅支持目标、重量和休息')
            values = {}
            if 'target' in fields:
                values['target'] = target_value(fields['target'])
            if weight_key in fields:
                values[weight_key] = number(fields[weight_key], 0, 1000)
            if 'rest' in fields:
                values['rest'] = number(fields['rest'], 0, 900, whole=True)
            differences = {key:value for key,value in values.items()
                           if value != entry[key] or (key=='rest' and entry.get('sides'))}
            if differences:
                entry.setdefault('per_set', {})[position] = differences
        if completed:
            done = raw.get('done')
            if not isinstance(done, list) or len(done) > entry['sets'] or any(not isinstance(s, dict) for s in done):
                raise ValueError('完成组数有误')
            numbered = set()
            entry['done'] = []
            for index, actual in enumerate(done, 1):
                position = number(actual.get('set', index), 1, entry['sets'], whole=True)
                if position in numbered:
                    raise ValueError('同一组不能重复记录')
                numbered.add(position)
                result = dose(actual, actual=True)
                if 'segments' in actual:
                    segments = actual['segments']
                    if (unit != 'reps' or not isinstance(segments, list) or
                            not 2 <= len(segments) <= result['target'] or
                            any(not isinstance(part, dict) for part in segments)):
                        raise ValueError('请检查本组各段的次数和重量')
                    parts = [dose(part, actual=True) for part in segments]
                    if sum(part['target'] for part in parts) != result['target'] or parts[-1][weight_key] != result[weight_key]:
                        raise ValueError('本组总次数和最后重量须与分段记录相符')
                    result['segments'] = parts
                if 'set' in actual:
                    result['set'] = position
                entry['done'].append(result)
        rows.append(entry)
    if completed and not any(row['done'] for row in rows):
        raise ValueError('至少记录一组实际完成的动作')
    return {'title': title, 'items': rows}


def summarize(items):
    focus = {key: 0 for key in CATALOG['dimensions']}
    totals = {'sets': 0, 'reps': 0, 'kg': 0, 'meters': 0, 'timed': 0}
    regions = set()
    detail, body_rows = [], []
    for row in items:
        ex = EXERCISES.get(row['id']) or row
        sets = row['done']
        unit = row.get('unit', ex['unit'])
        if sets:
            areas = [ex['focus']] if row['id'] == 'custom' else ex['focus']
            parts = ex.get('parts') or ({row['part']:2} if row.get('part') else {})
            body_row = dict(name=ex['name'],sets=len(sets),parts=parts,focus=areas,
                            muscles=ex.get('muscleGroups') or anatomy.distribution(parts))
            if row.get('sides'):
                recorded_sides = [row['sides'][s.get('set',i)-1] for i,s in enumerate(sets,1)]
                body_row['sides'] = {s:recorded_sides.count(s) for s in diary.SIDE_NAMES}
            body_rows.append(body_row)
            regions.update(ex.get('regions', []))
            for index, key in enumerate(areas):
                focus[key] += len(sets) * (2 if index == 0 else 1)
        totals['sets'] += len(sets)
        for s in sets:
            target = s['target']
            if unit == 'reps':
                totals['reps'] += target
                totals['kg'] += sum(part['target'] * part['kg'] for part in s.get('segments', [s]))
            elif unit in ('m', 'km'):
                totals['meters'] += target * (1000 if unit == 'km' else 1)
            else:
                totals['timed'] += target * (60 if unit == 'min' else 1)
        base = {key:row[key] for key in ('target', 'kg', 'assist_kg', 'rest') if key in row}
        planned = [base |
                   row.get('per_set', {}).get(str(i), {}) for i in range(1, row['sets']+1)]
        counts = {'left':0, 'right':0}
        for side, step in zip(row.get('sides', []),planned):
            counts[side] += 1
            step['side_label'] = f"{diary.SIDE_NAMES[side]} {counts[side]}"
        by_set = {actual.get('set', index): actual for index, actual in enumerate(sets, 1)}
        detail.append(dict(name=ex['name'], sets=row['sets'], target=row['target'], kg=row['kg'],
                           unit=UNITS[unit], done=sets, by_set=by_set, planned=planned, varied=bool(row.get('per_set'))))
    return dict(totals=totals, focus=focus, regions=[s for s in REGIONS if s in regions], detail=detail, body_rows=body_rows)


def plan_for(c, uid):
    row = c.execute('SELECT plan, revision FROM workout_plans WHERE user_id=?', (uid,)).fetchone()
    if row is None:
        return {'revision': 0, 'title': '我的训练', 'items': []}
    return dict(json.loads(row['plan']), revision=row['revision'])


class PlanConflict(ValueError):
    pass


def save_plan(c, uid, plan, revision):
    if plan_for(c, uid)['revision'] != revision:
        raise PlanConflict('另一处已更新计划，请重新读取后再编辑。')
    c.execute('''INSERT INTO workout_plans(user_id,revision,plan) VALUES(?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan, revision=excluded.revision''',
        (uid, revision+1, json.dumps(plan, ensure_ascii=False)))
    return revision+1


def own_log(c, log_id, uid):
    row = c.execute('SELECT * FROM workout_logs WHERE id=? AND user_id=?', (log_id, uid)).fetchone()
    if row is None:
        abort(404)
    return row


def register(app, *, db, current, login_required, now, week):
    @app.get('/workouts')
    @login_required
    def workout_studio():
        uid = current()['id']
        today = now()[:10]
        chosen = request.args.get('on')
        try:
            schedule_day = diary.read_day(chosen).isoformat() if chosen else today
        except ValueError:
            abort(400)
        booking = None
        with db() as c:
            plan = plan_for(c, uid)
            upcoming = c.execute('''SELECT id,title,day FROM workout_schedule WHERE user_id=?
                AND day>=? AND log_id IS NULL ORDER BY day,rowid LIMIT 3''', (uid,today)).fetchall()
            if request.args.get('booking'):
                slot = c.execute('SELECT * FROM workout_schedule WHERE id=? AND user_id=?',
                                 (request.args['booking'],uid)).fetchone()
                if not slot:
                    abort(404)
                if slot['log_id']:
                    return redirect(url_for('workout_log', log_id=slot['log_id']))
                booking = dict(booking=slot['id'], title=slot['title'], items=json.loads(slot['items']))
        return render_template('workouts.html', catalog=CATALOG, catalog_tag=CATALOG_TAG, plan=plan, body_parts=CATALOG['bodyParts'],
                               dimensions=CATALOG['dimensions'], muscle_groups=anatomy.GROUPS, muscle_regions=anatomy.REGIONS,
                               upcoming=upcoming, booking=booking, today=today,
                               schedule_day=max(today,schedule_day), chose_day=bool(chosen), form_id=str(uuid.uuid4()))

    @app.get('/workouts/catalog')
    @login_required
    def workout_catalog():
        response = Response(CATALOG_BYTES, mimetype='application/json')
        response.cache_control.private = True
        response.cache_control.no_cache = True
        response.set_etag(CATALOG_TAG)
        return response.make_conditional(request)

    @app.route('/workouts/plan', methods=['GET', 'POST'])
    @login_required
    def workout_plan():
        uid = current()['id']
        with db() as c:
            if request.method == 'GET':
                return jsonify(plan_for(c, uid))
            try:
                incoming = normalize(json.loads(request.form.get('payload', '')))
                revision = int(request.form.get('revision', ''))
            except (TypeError, ValueError) as exc:
                return jsonify(error=str(exc) or '计划格式有误'), 400
            c.execute('BEGIN IMMEDIATE')
            try:
                save_plan(c, uid, incoming, revision)
            except PlanConflict:
                return jsonify(error='另一处已更新计划，请重新读取后再编辑。', current=plan_for(c, uid)), 409
        return jsonify(revision=revision+1)

    @app.post('/workouts/plan/preview')
    @login_required
    def workout_preview():
        try:
            if request.form.get('log_id'):
                with db() as c:
                    previous = own_log(c, request.form['log_id'], current()['id'])
                    payload = {'title': previous['title'], 'items': json.loads(previous['items'])}
            else:
                payload = json.loads(request.form.get('payload', ''))
            return jsonify(normalize(payload))
        except (TypeError, ValueError) as exc:
            return jsonify(error=str(exc) or '计划格式有误'), 400

    @app.post('/workouts/schedule')
    @login_required
    def workout_schedule():
        uid = current()['id']
        try:
            day = diary.read_day(request.form.get('day', '')).isoformat()
            booking = str(uuid.UUID(request.form.get('token', '')))
            with db() as c:
                if request.form.get('log_id'):
                    log = own_log(c, request.form['log_id'], uid)
                    payload = dict(title=log['title'], items=json.loads(log['items']))
                else:
                    payload = json.loads(request.form.get('payload', ''))
                plan = normalize(payload)
                if not plan['items']:
                    abort(400, '请先添加训练动作')
                snapshot = json.dumps(plan['items'], ensure_ascii=False)
                c.execute('BEGIN IMMEDIATE')
                existing = c.execute('SELECT user_id,day,title,items FROM workout_schedule WHERE id=?',
                                     (booking,)).fetchone()
                if existing:
                    if tuple(existing) != (uid,day,plan['title'],snapshot):
                        abort(409, '这份训练安排已经保存，请刷新日程')
                else:
                    if day < now()[:10]:
                        abort(400, '请选择今天或以后的训练日期')
                    c.execute('INSERT INTO workout_schedule(id,user_id,day,title,items) VALUES(?,?,?,?,?)',
                              (booking,uid,day,plan['title'],snapshot))
        except (ValueError, TypeError):
            abort(400, '请检查日期和训练内容')
        return redirect(url_for('workout_history',day=day,_anchor='agenda'), code=303)

    @app.post('/workouts/schedule/<booking>/cancel')
    @login_required
    def workout_cancel(booking):
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            slot = c.execute('SELECT day FROM workout_schedule WHERE id=? AND user_id=?',
                             (booking,current()['id'])).fetchone()
            if slot is None:
                abort(404)
            c.execute('DELETE FROM workout_schedule WHERE id=? AND log_id IS NULL', (booking,))
        return redirect(url_for('workout_history',day=slot['day'],_anchor='agenda'), code=303)

    @app.post('/workouts/logs')
    @login_required
    def workout_finish():
        uid = current()['id']
        try:
            payload = json.loads(request.form.get('payload', ''))
            plan = normalize(payload, completed=True)
            log_id = str(uuid.UUID(payload.get('token', '')))
            seconds = number(payload.get('seconds'), 1, 86400, whole=True)
            started = ended = None
            stamp = now()
            if 'started_at' in payload or 'ended_at' in payload:
                current_dt = datetime.fromisoformat(stamp)
                max_ms = int(current_dt.timestamp()*1000) + 300_000
                start_ms = number(payload.get('started_at'),1577836800000,max_ms,whole=True)
                end_ms = number(payload.get('ended_at'),start_ms,max_ms,whole=True)
                epoch = datetime(1970,1,1,tzinfo=timezone.utc)
                started,ended = [(epoch + timedelta(milliseconds=t)).astimezone(current_dt.tzinfo).isoformat(timespec='seconds')
                                 for t in (start_ms,end_ms)]
        except (ValueError, AttributeError, TypeError, OSError, OverflowError) as exc:
            return jsonify(error=str(exc) or '训练记录格式有误'), 400
        items = json.dumps(plan['items'], ensure_ascii=False)
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            found = c.execute('SELECT user_id,title,items,seconds,started_at,ended_at FROM workout_logs WHERE id=?', (log_id,)).fetchone()
            if found is not None:
                if tuple(found) != (uid, plan['title'], items, seconds, started, ended):
                    return jsonify(error='这场训练已保存，不能重复写入'), 409
            else:
                c.execute('INSERT INTO workout_logs(id,user_id,title,items,seconds,created,started_at,ended_at) VALUES(?,?,?,?,?,?,?,?)',
                          (log_id, uid, plan['title'], items, seconds, stamp, started, ended))
                if isinstance(payload.get('booking'), str):
                    c.execute('''UPDATE workout_schedule SET log_id=? WHERE id=? AND user_id=? AND log_id IS NULL''',
                              (log_id, payload['booking'], uid))
        return jsonify(url=url_for('workout_log', log_id=log_id))

    @app.get('/workouts/logs')
    @login_required
    def workout_data():
        limit = max(1, min(50, request.args.get('limit', 10, type=int)))
        query = '''SELECT w.id,w.title,w.created,w.started_at,w.ended_at,w.seconds,w.items,r.status,
            coalesce(r.effort,w.rpe) effort,w.device_kcal,r.minutes
            FROM workout_logs w LEFT JOIN records r ON r.id=w.record_id WHERE w.user_id=?'''
        params = [current()['id']]
        this_week = request.args.get('period') == 'this-week'
        if this_week:
            query += ' AND coalesce(w.started_at,w.created)>=?'
            params.append(week())
        query += ' ORDER BY coalesce(w.started_at,w.created) DESC,w.rowid DESC'
        if not this_week:
            query += ' LIMIT ?'
            params.append(limit)
        with db() as c:
            rows = c.execute(query, params).fetchall()
        result = []
        for row in rows:
            data = dict(row)
            data['items'] = json.loads(data['items'])
            analysis = summarize(data['items'])
            data.update(totals=analysis['totals'], focus=analysis['focus'])
            data['session_load'] = round(data['effort'] * (data['minutes'] or data['seconds']/60),2) if data['effort'] else None
            result.append(data)
        return jsonify(logs=result)

    @app.get('/workouts/history')
    @login_required
    def workout_history():
        page = max(1, min(1000000, request.args.get('page', 1, type=int)))
        today = now()[:10]
        with db() as c:
            try:
                view = diary.diary(c,current()['id'],today,request.args.get('month'),request.args.get('day'),page)
            except ValueError:
                abort(400, '请选择有效的日期')
        return render_template('workout_history.html', **view, today=today, page=page,
                               month_filter=request.args.get('month') if not view['selected'] else None)

    @app.get('/workouts/exercise-history')
    @login_required
    def workout_exercise_history():
        key = request.args.get('exercise')
        unit = request.args.get('unit')
        if key == 'custom':
            name = request.args.get('name', '').strip()
            if not name or len(name)>30 or unit not in UNITS:
                abort(404)
            exercise = dict(id=key, name=name, unit=unit)
        else:
            exercise = EXERCISES.get(key)
            if not exercise:
                abort(404)
            unit = unit or exercise['unit']
            if unit != exercise['unit'] and unit not in exercise.get('paces', {}):
                abort(404)
        move = dict(id=key, unit=unit, name=exercise['name'])
        if request.args.get('load') == 'assist_kg':
            if not exercise.get('assisted'):
                abort(404)
            move['assist_kg'] = 0
        filters = diary.exercise_filters(move,exercise)
        if 'side' in request.args:
            side = request.args['side']
            if side not in diary.SIDE_NAMES:
                abort(404)
            filters['side'] = side
        previous = request.args.get('view') == 'previous'
        page = max(1,min(1000000,request.args.get('page',1,type=int))) if not previous else 1
        with db() as c:
            rows = diary.performances(c,current()['id'],exercise,filters,page=page,previous=previous)
        if previous:
            if not rows:
                return jsonify(previous=None)
            row = rows[0]
            return jsonify(previous=dict(day=row['day'], sets=row['sets'],url=url_for('workout_log',log_id=row['id'])))
        return render_template('workout_exercise.html', name=exercise['name'], unit=UNITS[unit], filters=filters,
                               rows=rows, page=page, assistance='load' in filters)

    @app.get('/workouts/logs/<log_id>')
    @login_required
    def workout_log(log_id):
        user = current()
        with db() as c:
            row = c.execute('''SELECT w.*,r.status,r.effort,r.minutes,r.review_note FROM workout_logs w
                LEFT JOIN records r ON r.id=w.record_id WHERE w.id=?''', (log_id,)).fetchone()
            if row is None or (row['user_id'] != user['id'] and not (user['role']=='admin' and row['record_id'])):
                abort(404)
            tasks = c.execute('SELECT id,title FROM tasks WHERE deleted=0 AND week=? ORDER BY id',
                              (week(),)).fetchall() if row['user_id']==user['id'] and not row['record_id'] else []
        items = json.loads(row['items'])
        summary = summarize(items)
        if row['user_id'] == user['id']:
            for detail, item in zip(summary['detail'], items):
                ex = EXERCISES.get(item['id']) or item
                filters = diary.exercise_filters(item,ex)
                sides = {item['sides'][n-1] for n in detail['by_set']} if item.get('sides') else {None}
                detail['history_links'] = [
                    dict(label=(diary.SIDE_NAMES[side]+'历史') if side else '动作历史',
                         url=url_for('workout_exercise_history', side=side, **filters))
                    for side in (None,'left','right') if side in sides]
        today = now()[:10]
        return render_template('workout_log.html', log=row, summary=summary, dimensions=CATALOG['dimensions'],
                               body_parts=CATALOG['bodyParts'], muscle_groups=anatomy.GROUPS, muscle_regions=anatomy.REGIONS,
                               tasks=tasks, minutes=math.ceil(row['seconds']/60) if row['seconds']>=60 else '',
                               today=today, schedule_day=diary.day_after(diary.read_day(today)), form_id=str(uuid.uuid4()))

    @app.post('/workouts/logs/<log_id>/feedback')
    @login_required
    def workout_feedback(log_id):
        with db() as c:
            own_log(c,log_id,current()['id'])
            try:
                effort = request.form.get('rpe','')
                kcal = request.form.get('kcal','')
                effort = number(int(effort),1,10) if effort else None
                kcal = number(int(kcal),0,100000) if kcal else None
            except ValueError:
                abort(400,'请检查用力评分和设备消耗')
            c.execute('UPDATE workout_logs SET rpe=?,device_kcal=? WHERE id=?',(effort,kcal,log_id))
        return redirect(url_for('workout_log',log_id=log_id,_anchor='report'),code=303)

    @app.post('/workouts/logs/<log_id>/share')
    @login_required
    def workout_share(log_id):
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            log = own_log(c,log_id,current()['id'])
            if request.form.get('action')=='revoke':
                token = None
            elif request.form.get('action')=='create':
                token = log['share_token'] or secrets.token_urlsafe(32)
            else:
                abort(400)
            c.execute('UPDATE workout_logs SET share_token=? WHERE id=?',(token,log_id))
        return jsonify(url=url_for('workout_shared_card',token=token) if token else None)

    def card_response(log):
        items = json.loads(log['items'])
        facts = report.facts(log,items,EXERCISES,FAMILY_FOR,summarize(items))
        data = report.render(json.dumps(facts,ensure_ascii=False,separators=(',',':')))
        response = Response(data,mimetype='image/png')
        response.headers.update({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
                                 'X-Robots-Tag':'noindex, nofollow'})
        if request.args.get('download')=='1':
            response.headers['Content-Disposition']='attachment; filename="training-'+facts['day']+'.png"'
        return response

    card_query = '''SELECT w.*,r.effort,u.name player FROM workout_logs w JOIN users u ON u.id=w.user_id
        LEFT JOIN records r ON r.id=w.record_id'''

    @app.get('/workouts/logs/<log_id>/card.png')
    @login_required
    def workout_card(log_id):
        user = current()
        with db() as c:
            row = c.execute(card_query+' WHERE w.id=?',(log_id,)).fetchone()
        if row is None or (row['user_id']!=user['id'] and not (user['role']=='admin' and row['record_id'])):
            abort(404)
        return card_response(row)

    @app.get('/workouts/cards/<token>.png')
    def workout_shared_card(token):
        if len(token)!=43:
            abort(404)
        with db() as c:
            row = c.execute(card_query+' WHERE w.share_token=? AND u.active=1 AND u.deleted=0',(token,)).fetchone()
        if row is None:
            abort(404)
        return card_response(row)

    @app.get('/team/anthem')
    @login_required
    def team_anthem():
        return render_template('anthem.html', official=anthem_score.OFFICIAL,
                               choir=url_for('anthem_voice'), phrases=anthem_score.layout(),
                               lyrics=anthem_score.DATA['lyrics'], score_end=anthem_score.DATA['performance']['endSeconds'])

    @app.get('/team/anthem/voice.m4a')
    @login_required
    def anthem_voice():
        length, etag = anthem_score.VOICE_LENGTH, anthem_score.AUDIO['sha256']
        headers = {'Accept-Ranges':'bytes', 'Cache-Control':'private, max-age=86400',
                   'ETag':f'"{etag}"', 'X-Accel-Buffering':'no'}
        if request.if_none_match.contains(etag):
            return Response(status=304, headers=headers)
        start, stop, status = 0, length, 200
        if 'Range' in request.headers and request.headers.get('If-Range') in (None, headers['ETag']):
            part = request.range and request.range.range_for_length(length)
            if not part:
                return Response(status=416, headers={**headers, 'Content-Range':f'bytes */{length}'})
            start, stop = part
            headers['Content-Range'] = f'bytes {start}-{stop-1}/{length}'
            status = 206
        headers['Content-Length'] = str(stop-start)
        return Response(anthem_score.voice_range(start, stop), status=status, headers=headers, mimetype='audio/mp4')
