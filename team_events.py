"""The leave and attendance rules used by the site and the club room."""
import datetime as dt
from dataclasses import dataclass
from zoneinfo import ZoneInfo

from werkzeug.exceptions import BadRequest, Forbidden, NotFound

from team_access import leads_team

TZ = ZoneInfo('Asia/Shanghai')
PERSONAL = '个人原因'
PUBLIC_TAGS = ('学业', '工作', '伤病', '家事', '休息', PERSONAL)


def leave_deadline(starts_at):
    if starts_at.utcoffset() is None:
        raise ValueError('训练开始时间必须包含时区')
    return starts_at - dt.timedelta(hours=72)


def submitted_on_time(starts_at, submitted_at):
    if submitted_at.utcoffset() is None:
        raise ValueError('请假提交时间必须包含时区')
    return submitted_at <= leave_deadline(starts_at)


def match_start(game):
    return dt.datetime.combine(dt.date.fromisoformat(game['date']),
                               dt.time.fromisoformat(game['time']), TZ)


def enabled_at(c):
    row = c.execute("SELECT value FROM app_settings WHERE key='match_leave_enabled_at'").fetchone()
    return dt.datetime.fromisoformat(row['value'])


@dataclass(frozen=True)
class Event:
    kind: str
    id: int
    title: str
    start: dt.datetime
    end: dt.datetime
    status: str
    eligible: bool

    @property
    def column(self):
        return {'training':'session_id', 'match':'match_id'}[self.kind]

    def can_cancel(self, instant):
        return self.status in ('open', 'scheduled') and instant < self.start

    def can_record(self, instant):
        return self.eligible and self.status in ('open', 'finished') and instant >= self.end


def event_for(c, kind, event_id):
    if kind == 'training':
        row = c.execute('SELECT * FROM training_sessions WHERE id=?', (event_id,)).fetchone()
        if row:
            return Event(kind, event_id, row['title'], dt.datetime.fromisoformat(row['starts_at']),
                         dt.datetime.fromisoformat(row['ends_at']), row['status'], True)
    elif kind == 'match':
        row = c.execute('SELECT * FROM matches WHERE id=?', (event_id,)).fetchone()
        if row:
            start = match_start(row)
            return Event(kind, event_id, row['home']+' vs '+row['away'], start, start,
                         row['status'], start >= enabled_at(c))
    raise NotFound('找不到这场训练或比赛。')


def change_leave(c, event, uid, operation, reason, instant, *, tag=None):
    """Caller holds a write transaction. An active leave retains its original deadline and timing."""
    table, column = event.kind+'_leave_requests', event.column
    key = (event.id, uid)
    if operation == 'cancel':
        if not event.can_cancel(instant):
            raise BadRequest('只有尚未开始且仍在安排中的场次可以撤假。')
        changed = c.execute(f"UPDATE {table} SET status='cancelled' WHERE {column}=? AND user_id=? AND status='active'",
                            key).rowcount
        return '请假已取消' if changed else '没有待取消的请假'
    if not event.eligible or event.status == 'cancelled':
        raise BadRequest('这场训练或比赛已取消，或早于比赛请假功能的启用时间。')
    reason = reason.strip() if reason is not None else None
    if tag is not None and tag not in PUBLIC_TAGS:
        raise BadRequest('请选择有效的公开请假标签。')
    if not (reason or tag) or (reason is not None and len(reason) > 500):
        raise BadRequest('请填写 1 至 500 字的请假原因。')
    previous = c.execute(f"SELECT timely FROM {table} WHERE {column}=? AND user_id=? AND status='active'", key).fetchone()
    if previous:
        c.execute(f'UPDATE {table} SET reason=COALESCE(?,reason), public_tag=COALESCE(?,public_tag) WHERE {column}=? AND user_id=?',
                  (reason, tag, *key))
        timely = previous['timely']
        message = '已更新原因，'+('按时请假' if timely else '逾期请假')
    elif operation == 'update':
        raise BadRequest('这场没有可修改的有效请假。')
    else:
        timely = submitted_on_time(event.start, instant)
        c.execute(f"""INSERT INTO {table}({column},user_id,reason,public_tag,submitted_at,deadline_at_submission,timely,status)
            VALUES(?,?,?,?,?,?,?,'active') ON CONFLICT({column},user_id) DO UPDATE SET reason=excluded.reason,
            public_tag=excluded.public_tag,submitted_at=excluded.submitted_at,
            deadline_at_submission=excluded.deadline_at_submission,timely=excluded.timely,status='active'""",
            (*key, reason or '', tag, instant.isoformat(timespec='seconds'), leave_deadline(event.start).isoformat(timespec='seconds'), timely))
        message = '已按时请假' if timely else '已登记逾期请假'
    c.execute(f'DELETE FROM {event.kind}_confirmations WHERE {column}=? AND user_id=?', key)
    return message


def attendance_roster(c, event, actor):
    if not leads_team(actor):
        raise Forbidden('队长或管理员可以查看出勤名单。')
    return c.execute(f'''SELECT u.id,u.name,u.real_name,l.reason,l.public_tag,l.timely,l.status leave_status,l.submitted_at,a.attendance
        FROM users u LEFT JOIN {event.kind}_leave_requests l ON l.user_id=u.id AND l.{event.column}=?
        LEFT JOIN {event.kind}_attendance a ON a.user_id=u.id AND a.{event.column}=?
        WHERE u.active=1 AND u.deleted=0 ORDER BY u.name''', (event.id, event.id)).fetchall()


def record_attendance(c, event, actor, uid, attendance, instant):
    if not leads_team(actor):
        raise Forbidden('队长或管理员可以登记出勤。')
    if not event.can_record(instant):
        raise BadRequest('队练结束后可以登记出勤。比赛需在功能启用后举行，且已开赛并标记为结束。')
    if attendance not in ('attended', 'absent', 'clear'):
        raise BadRequest('请选择出勤状态。')
    member = c.execute('SELECT name FROM users WHERE id=? AND active=1 AND deleted=0', (uid,)).fetchone()
    if not member:
        raise NotFound('这位队员已不在出勤名单中。')
    table, column = event.kind+'_attendance', event.column
    if attendance == 'clear':
        c.execute(f'DELETE FROM {table} WHERE {column}=? AND user_id=?', (event.id, uid))
    else:
        c.execute(f'''INSERT INTO {table}({column},user_id,attendance,recorded_by,recorded_at) VALUES(?,?,?,?,?)
            ON CONFLICT({column},user_id) DO UPDATE SET attendance=excluded.attendance,
            recorded_by=excluded.recorded_by,recorded_at=excluded.recorded_at''',
            (event.id, uid, attendance, actor['id'], instant.isoformat(timespec='seconds')))
    return member['name']
