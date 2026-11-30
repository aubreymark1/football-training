"""Players' structured plans and training logs, linked to ordinary photo check-ins."""
import json
import math
import uuid
from pathlib import Path

from flask import abort, jsonify, render_template, request, url_for

CATALOG = json.loads(Path(__file__).with_name('workout_catalog.json').read_text(encoding='utf-8'))
EXERCISES = {item['id']: item for item in CATALOG['exercises']}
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
        record_id INTEGER UNIQUE REFERENCES records(id) ON DELETE SET NULL)''')
    c.execute('CREATE INDEX IF NOT EXISTS workout_logs_player ON workout_logs(user_id, created DESC)')


def number(value, low, high, *, whole=False):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
        raise ValueError('训练数值超出范围')
    if whole and value != int(value):
        raise ValueError('该项需要填写整数')
    return int(value) if value == int(value) else round(value, 3)


def label(value, limit):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError('请检查训练名称')
    return value.strip()


def normalize(payload, *, completed=False):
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
            weighted = unit == 'reps'
        elif key in EXERCISES:
            ex = EXERCISES[key]
            unit = raw.get('unit', ex['unit'])
            if not isinstance(unit, str) or (unit != ex['unit'] and unit not in ex.get('paces', {})):
                raise ValueError('这个动作不支持该计量方式')
            if unit != ex['unit']:
                entry['unit'] = unit
            weighted = ex['weighted']
        else:
            raise ValueError('动作不在当前动作库中')
        def dose(data, *, actual=False):
            fractional = unit == 'km' or (actual and unit == 'min')
            target = number(data.get('target'), 0.001 if fractional else 1, LIMITS[unit], whole=not fractional)
            kg = number(data.get('kg', 0), 0, 1000)
            if kg and not weighted:
                raise ValueError('这个动作不使用外加重量')
            return {'target': target, 'kg': kg}
        entry.update(dose(raw))
        entry.update(sets=number(raw.get('sets'), 1, 50, whole=True),
                     rest=number(raw.get('rest'), 0, 900, whole=True))
        if completed:
            done = raw.get('done')
            if not isinstance(done, list) or len(done) > entry['sets'] or any(not isinstance(s, dict) for s in done):
                raise ValueError('完成组数有误')
            entry['done'] = [dose(s, actual=True) for s in done]
        rows.append(entry)
    if completed and not any(row['done'] for row in rows):
        raise ValueError('至少记录一组实际完成的动作')
    return {'title': title, 'items': rows}


def summarize(items):
    focus = {key: 0 for key in CATALOG['dimensions']}
    totals = {'sets': 0, 'reps': 0, 'kg': 0, 'meters': 0, 'timed': 0}
    regions = set()
    detail = []
    for row in items:
        ex = EXERCISES.get(row['id']) or row
        sets = row['done']
        unit = row.get('unit', ex['unit'])
        if sets:
            areas = [ex['focus']] if row['id'] == 'custom' else ex['focus']
            regions.update(ex.get('regions', []))
            for index, key in enumerate(areas):
                focus[key] += len(sets) * (2 if index == 0 else 1)
        totals['sets'] += len(sets)
        for s in sets:
            target = s['target']
            if unit == 'reps':
                totals['reps'] += target
                totals['kg'] += target * s['kg']
            elif unit in ('m', 'km'):
                totals['meters'] += target * (1000 if unit == 'km' else 1)
            else:
                totals['timed'] += target * (60 if unit == 'min' else 1)
        detail.append(dict(name=ex['name'], sets=row['sets'], target=row['target'], kg=row['kg'],
                           unit=UNITS[unit], done=sets))
    return dict(totals=totals, focus=focus, regions=[s for s in REGIONS if s in regions], detail=detail)


def plan_for(c, uid):
    row = c.execute('SELECT plan, revision FROM workout_plans WHERE user_id=?', (uid,)).fetchone()
    if row is None:
        return {'revision': 0, 'title': '我的训练', 'items': []}
    return dict(json.loads(row['plan']), revision=row['revision'])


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
        with db() as c:
            plan = plan_for(c, uid)
            recent = c.execute('''SELECT w.id,w.title,w.seconds,w.created,r.status FROM workout_logs w
                LEFT JOIN records r ON r.id=w.record_id WHERE w.user_id=? ORDER BY w.created DESC,w.rowid DESC LIMIT 4''',
                (uid,)).fetchall()
        return render_template('workouts.html', catalog=CATALOG, plan=plan, recent=recent)

    @app.get('/workouts/catalog')
    @login_required
    def workout_catalog():
        return jsonify(CATALOG)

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
            stored = plan_for(c, uid)
            if stored['revision'] != revision:
                return jsonify(error='另一处已更新计划，请重新读取后再编辑。', current=stored), 409
            c.execute('''INSERT INTO workout_plans(user_id,revision,plan) VALUES(?,?,?)
                ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan, revision=excluded.revision''',
                (uid, revision+1, json.dumps(incoming, ensure_ascii=False)))
        return jsonify(revision=revision+1)

    @app.post('/workouts/logs')
    @login_required
    def workout_finish():
        uid = current()['id']
        try:
            payload = json.loads(request.form.get('payload', ''))
            plan = normalize(payload, completed=True)
            log_id = str(uuid.UUID(payload.get('token', '')))
            seconds = number(payload.get('seconds'), 1, 86400, whole=True)
        except (ValueError, AttributeError, TypeError) as exc:
            return jsonify(error=str(exc) or '训练记录格式有误'), 400
        items = json.dumps(plan['items'], ensure_ascii=False)
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            found = c.execute('SELECT user_id, title, items, seconds FROM workout_logs WHERE id=?', (log_id,)).fetchone()
            if found is not None:
                if tuple(found) != (uid, plan['title'], items, seconds):
                    return jsonify(error='这场训练已保存，不能重复写入'), 409
            else:
                c.execute('INSERT INTO workout_logs(id,user_id,title,items,seconds,created) VALUES(?,?,?,?,?,?)',
                          (log_id, uid, plan['title'], items, seconds, now()))
        return jsonify(url=url_for('workout_log', log_id=log_id))

    @app.get('/workouts/logs')
    @login_required
    def workout_data():
        limit = max(1, min(50, request.args.get('limit', 10, type=int)))
        with db() as c:
            rows = c.execute('''SELECT w.id,w.title,w.created,w.seconds,w.items,r.status,r.effort,r.minutes
                FROM workout_logs w LEFT JOIN records r ON r.id=w.record_id WHERE w.user_id=?
                ORDER BY w.created DESC,w.rowid DESC LIMIT ?''', (current()['id'], limit)).fetchall()
        result = []
        for row in rows:
            data = dict(row)
            data['items'] = json.loads(data['items'])
            analysis = summarize(data['items'])
            data.update(totals=analysis['totals'], focus=analysis['focus'])
            data['session_load'] = data['effort'] * data['minutes'] if data['effort'] else None
            result.append(data)
        return jsonify(logs=result)

    @app.get('/workouts/history')
    @login_required
    def workout_history():
        page = max(1, min(1000000, request.args.get('page', 1, type=int)))
        with db() as c:
            rows = c.execute('''SELECT w.id,w.title,w.seconds,w.created,r.status FROM workout_logs w
                LEFT JOIN records r ON r.id=w.record_id WHERE w.user_id=?
                ORDER BY w.created DESC,w.rowid DESC LIMIT 21 OFFSET ?''',
                (current()['id'], (page-1)*20)).fetchall()
        return render_template('workout_history.html', rows=rows[:20], more=len(rows)>20, page=page)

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
        summary = summarize(json.loads(row['items']))
        return render_template('workout_log.html', log=row, summary=summary, dimensions=CATALOG['dimensions'],
                               regions=REGIONS, tasks=tasks, minutes=max(1, math.ceil(row['seconds']/60)))

    @app.get('/team/anthem')
    @login_required
    def team_anthem():
        return render_template('anthem.html')
