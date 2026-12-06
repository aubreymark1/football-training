import datetime as dt
import unittest
import test_app as base

m = base.m


class LapSettlementTests(unittest.TestCase):
    setUp = base.Flow.setUp
    csrf = base.Flow.csrf
    post = base.Flow.post
    login = base.Flow.login
    join_member = base.Flow.join_member

    def test_settlement_records_tasks_and_never_refunds_twice(self):
        member = m.app.test_client()
        self.join_member(member)
        self.login('coach')
        previous = (dt.date.fromisoformat(m.week()) - dt.timedelta(days=7)).isoformat()
        with m.db() as c:
            uid = c.execute("SELECT id FROM users WHERE name='player'").fetchone()[0]
            c.execute('UPDATE users SET joined_week=? WHERE id=?', (previous, uid))
            tasks = [c.execute("INSERT INTO tasks(title,detail,week,kind) VALUES(?,'',?,'required')", (name, previous)).lastrowid for name in ('跑步', '力量')]
        member.get('/')
        response = self.post('/admin/laps/%s/settle' % uid, {'task_id': [str(t) for t in tasks]})
        self.assertEqual(response.status_code, 302)
        self.post('/admin/laps/%s/settle' % uid, {'task_id': [str(t) for t in tasks]})
        with m.db() as c:
            self.assertEqual(c.execute('SELECT sum(amount) FROM ledger WHERE user_id=?', (uid,)).fetchone()[0], 0)
            self.assertEqual(c.execute('SELECT count(*) FROM lap_settlement_tasks WHERE user_id=?', (uid,)).fetchone()[0], 2)
        for tid in tasks:
            self.post('/admin/exempt', {'user_id': str(uid), 'task_id': str(tid)})
        with m.db() as c:
            self.assertEqual(c.execute('SELECT sum(amount) FROM ledger WHERE user_id=?', (uid,)).fetchone()[0], 0)

    def test_pending_task_prevents_settlement(self):
        member = m.app.test_client()
        self.join_member(member)
        self.login('coach')
        previous = (dt.date.fromisoformat(m.week()) - dt.timedelta(days=7)).isoformat()
        with m.db() as c:
            uid = c.execute("SELECT id FROM users WHERE name='player'").fetchone()[0]
            c.execute('UPDATE users SET joined_week=? WHERE id=?', (previous, uid))
            tid = c.execute("INSERT INTO tasks(title,detail,week,kind) VALUES('跑步','',?,'required')", (previous,)).lastrowid
            c.execute("INSERT INTO ledger(user_id,amount,note,created) VALUES(?,-10,?,?)", (uid, previous+' 周未完成必做任务', m.now()))
            c.execute("INSERT INTO records(user_id,task_id,sport,minutes,effort,note,image,created) VALUES(?,?,'跑步',10,5,'','x.jpg',?)", (uid, tid, m.now()))
        self.post('/admin/laps/%s/settle' % uid, {'task_id': str(tid)})
        with m.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM lap_settlements').fetchone()[0], 0)
