"""Players' pre-event replies for the signed-in team homepage."""
import datetime
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from flask import abort, flash, redirect, render_template, request, url_for
from avatars import small_avatar_url


TZ = ZoneInfo('Asia/Shanghai')
PERSONAL = '个人原因'
PUBLIC_TAGS = ('学业', '工作', '伤病', '家事', '休息', PERSONAL)
SOURCES = {'training': ('training_sessions', 'session_id'), 'match': ('matches', 'match_id')}


@dataclass(frozen=True)
class Event:
    kind: str
    id: int
    title: str
    start: datetime.datetime
    location: str


def init_schema(c):
    for kind, (events, key) in SOURCES.items():
        leave = f'{kind}_leave_requests'
        if 'public_tag' not in {r['name'] for r in c.execute(f'PRAGMA table_info({leave})')}:
            c.execute(f'ALTER TABLE {leave} ADD COLUMN public_tag TEXT')
        c.execute(f'''CREATE TABLE IF NOT EXISTS {kind}_confirmations (
            {key} INTEGER NOT NULL REFERENCES {events}(id) ON DELETE CASCADE,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            PRIMARY KEY ({key}, user_id))''')


def leave_deadline(starts_at):
    if starts_at.tzinfo is None or starts_at.utcoffset() is None:
        raise ValueError('训练开始时间必须包含时区')
    return starts_at - datetime.timedelta(hours=72)


def submitted_on_time(starts_at, submitted_at):
    if submitted_at.tzinfo is None or submitted_at.utcoffset() is None:
        raise ValueError('请假提交时间必须包含时区')
    return submitted_at <= leave_deadline(starts_at)


def match_start(game):
    return datetime.datetime.combine(datetime.date.fromisoformat(game['date']),
                                     datetime.time.fromisoformat(game['time'])).replace(tzinfo=TZ)


def match_leave_enabled_at(c):
    row = c.execute("SELECT value FROM app_settings WHERE key='match_leave_enabled_at'").fetchone()
    return datetime.datetime.fromisoformat(row['value'])


def save_leave(c, kind, event_id, uid, start, stamp, *, reason, tag):
    """Update an active leave in place. A new or reactivated leave gets a new deadline snapshot."""
    if tag is not None and tag not in PUBLIC_TAGS:
        abort(400)
    if not (reason or tag) or (reason is not None and len(reason) > 500):
        abort(400)
    _, key = SOURCES[kind]
    table = f'{kind}_leave_requests'
    args = (event_id, uid)
    # A tag-only reply from home leaves any existing private note in place.
    active = c.execute(f'''UPDATE {table} SET reason=COALESCE(?, reason), public_tag=COALESCE(?, public_tag)
                           WHERE {key}=? AND user_id=? AND status='active' ''', (reason, tag, *args))
    if not active.rowcount:
        c.execute(f'''INSERT INTO {table}
            ({key}, user_id, reason, public_tag, submitted_at, deadline_at_submission, timely, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
            ON CONFLICT ({key}, user_id) DO UPDATE SET reason=excluded.reason, public_tag=excluded.public_tag,
            submitted_at=excluded.submitted_at, deadline_at_submission=excluded.deadline_at_submission,
            timely=excluded.timely, status='active' ''',
            (*args, reason or '', tag, stamp.isoformat(timespec='seconds'),
             leave_deadline(start).isoformat(timespec='seconds'), int(submitted_on_time(start, stamp))))
    c.execute(f'DELETE FROM {kind}_confirmations WHERE {key}=? AND user_id=?', args)


def upcoming_events(c, stamp):
    training = c.execute('''SELECT id, title, starts_at, location FROM training_sessions
        WHERE status='open' AND julianday(starts_at)>julianday(?) ORDER BY julianday(starts_at), id LIMIT 1''',
        (stamp.isoformat(),)).fetchone()
    events = {}
    if training:
        events['training'] = Event('training', training['id'], training['title'],
                                   datetime.datetime.fromisoformat(training['starts_at']), training['location'])
    enabled = match_leave_enabled_at(c)
    games = c.execute('''SELECT id, date, time, home, away, venue FROM matches
        WHERE status='scheduled' AND date>=? ORDER BY date, time, id''',
        (max(stamp, enabled).astimezone(TZ).date().isoformat(),))
    for game in games:
        start = match_start(game)
        if start > stamp and start >= enabled:
            events['match'] = Event('match', game['id'], f"{game['home']} vs {game['away']}", start, game['venue'])
            break
    return events


def board_data(c, uid, stamp, selected):
    events = upcoming_events(c, stamp)
    if not events:
        return {'event': None}
    event = events.get(selected) or min(events.values(), key=lambda e: e.start)
    kind = event.kind
    _, key = SOURCES[kind]
    roster = c.execute(f'''SELECT u.id, COALESCE(NULLIF(u.real_name,''),u.name) AS name, a.updated_at AS avatar_version,
            CASE WHEN l.user_id IS NOT NULL THEN 'leave'
                 WHEN yes.user_id IS NOT NULL THEN 'going' ELSE 'pending' END AS reply, l.public_tag
        FROM users u LEFT JOIN {kind}_leave_requests l ON l.user_id=u.id AND l.{key}=? AND l.status='active'
        LEFT JOIN {kind}_confirmations yes ON yes.user_id=u.id AND yes.{key}=?
        LEFT JOIN user_avatars a ON a.user_id=u.id
        WHERE u.active=1 AND u.deleted=0 ORDER BY u.id=? DESC, name, u.id''', (event.id, event.id, uid))
    groups = {'going': [], 'leave': [], 'pending': []}
    own_reply, own_tag = 'pending', None
    for row in roster:
        mine = row['id'] == uid
        tag = row['public_tag'] if row['public_tag'] in PUBLIC_TAGS else PERSONAL
        if mine:
            own_reply, own_tag = row['reply'], tag
        groups[row['reply']].append({'name': row['name'], 'mine': mine, 'tag': tag,
                                     'avatar': small_avatar_url(row['id'], row['avatar_version'])})
    deadline = leave_deadline(event.start)
    return dict(event=event, events=events, groups=groups, own_reply=own_reply, own_tag=own_tag,
                tags=PUBLIC_TAGS, deadline=deadline, late=stamp > deadline)


def register(app, *, db, current, login_required, now):
    @app.get('/availability')
    @login_required
    def availability_panel():
        uid = current()['id']
        with db() as c:
            board = board_data(c, uid, datetime.datetime.fromisoformat(now()), request.args.get('event'))
        return render_template('_availability.html', board=board)

    @app.post('/availability/<kind>/<int:event_id>')
    @login_required
    def availability_reply(kind, event_id):
        if kind not in SOURCES:
            abort(404)
        reply = request.form.get('reply')
        if reply not in ('going', 'leave', 'pending'):
            abort(400)
        uid = current()['id']
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            stamp = datetime.datetime.fromisoformat(now())
            event = upcoming_events(c, stamp).get(kind)
            stale = not event or event.id != event_id or event.start.isoformat() != request.form.get('start')
            if stale:
                message = '场次已更新，请重新确认。'
            elif reply == 'leave':
                save_leave(c, kind, event_id, uid, event.start, stamp, reason=None, tag=request.form.get('tag'))
                message = '已保存请假。'
            else:
                _, key = SOURCES[kind]
                args = (event_id, uid)
                c.execute(f"UPDATE {kind}_leave_requests SET status='cancelled' WHERE {key}=? AND user_id=? AND status='active'", args)
                if reply == 'going':
                    c.execute(f'INSERT OR IGNORE INTO {kind}_confirmations ({key}, user_id) VALUES (?, ?)', args)
                    message = '已确认到场。'
                else:
                    c.execute(f'DELETE FROM {kind}_confirmations WHERE {key}=? AND user_id=?', args)
                    message = '已撤回回应。'
            if request.headers.get('X-Requested-With') == 'fetch':
                board = board_data(c, uid, stamp, kind)
                return render_template('_availability.html', board=board, feedback=message), 409 if stale else 200
        flash(message, 'error' if stale else 'message')
        return redirect(url_for('home', event=kind, _anchor='team-availability'), code=303)
