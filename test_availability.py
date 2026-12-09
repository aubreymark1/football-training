import datetime
import os
import tempfile
import unittest
from pathlib import Path

os.environ['TEAM_DATA_DIR'] = tempfile.mkdtemp(prefix='availability-initial-')
os.environ['TEAM_SECRET'] = 'test-only'
import app as club
from team_events import change_leave, event_for


class AvailabilityTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(setattr, club, 'DB', club.DB)
        club.DB = Path(temp.name) / 'team.sqlite3'
        club.init()
        self.start = (datetime.datetime.now(club.TZ) + datetime.timedelta(days=5)).replace(second=0, microsecond=0)
        self.kickoff = self.start - datetime.timedelta(hours=2)
        with club.db() as c:
            c.execute("UPDATE matches SET status='cancelled'")
            self.player = c.execute("INSERT INTO users(name,password) VALUES ('球员甲','x')").lastrowid
            self.peer = c.execute("INSERT INTO users(name,password,role) VALUES ('队友乙','x','admin')").lastrowid
            c.execute("INSERT INTO users(name,password,active) VALUES ('停用队员','x',0)")
            c.execute("INSERT INTO users(name,password,deleted) VALUES ('已注销队员','x',1)")
            self.training = c.execute('''INSERT INTO training_sessions(title,starts_at,ends_at,created_by,created_at)
                VALUES ('队内合练',?,?,?,?)''', (self.start.isoformat(), (self.start + datetime.timedelta(hours=2)).isoformat(),
                                              self.peer, club.now())).lastrowid
            self.match = c.execute('''INSERT INTO matches(date,time,competition,home,away) VALUES (?,?,'友谊赛','岭南','来访队')''',
                                   (self.kickoff.date().isoformat(), self.kickoff.strftime('%H:%M'))).lastrowid
        self.me = self.client(self.player)
        self.other = self.client(self.peer)

    def client(self, uid):
        client = club.app.test_client()
        with client.session_transaction() as session:
            session.update(uid=uid, version=0, csrf='test')
        return client

    def reply(self, kind, value, **extra):
        event_id, start = (self.training, self.start) if kind == 'training' else (self.match, self.kickoff)
        return self.me.post(f'/availability/{kind}/{event_id}',
                            data={'csrf': 'test', 'reply': value, 'start': start.isoformat(), **extra},
                            headers={'X-Requested-With': 'fetch'})

    def group(self, kind, state):
        html = self.other.get('/availability', query_string={'event': kind}).get_data(as_text=True)
        return html.split(f'data-group="{state}"', 1)[1].split('</section>', 1)[0]

    def test_home_picks_next_event_and_keeps_anonymous_and_inactive_users_out(self):
        self.assertEqual(club.app.test_client().get('/availability').status_code, 302)
        html = self.me.get('/').get_data(as_text=True)
        self.assertIn('data-event="match"', html)
        self.assertLess(html.index('id="team-availability"'), html.index('class="home-header"'))
        pending = self.group('training', 'pending')
        self.assertIn('球员甲', pending)
        self.assertIn('队友乙', pending)
        self.assertNotIn('停用队员', pending)
        self.assertNotIn('已注销队员', pending)
        with club.db() as c:
            c.execute("UPDATE matches SET status='finished' WHERE id=?", (self.match,))
        self.assertIn('data-event="training"', self.me.get('/availability').get_data(as_text=True))
        with club.db() as c:
            c.execute("UPDATE training_sessions SET starts_at=?", (club.now(),))
        self.assertIn('暂无即将开始', self.me.get('/availability').get_data(as_text=True))
        self.assertEqual(self.reply('training', 'going').status_code, 409)

    def test_both_event_types_share_replies_across_accounts_without_recording_actual_attendance(self):
        for kind in ('training', 'match'):
            with self.subTest(kind=kind):
                self.assertEqual(self.reply(kind, 'going', user_id=self.peer).status_code, 200)
                self.assertEqual(self.reply(kind, 'going').status_code, 200)
                self.assertIn('球员甲', self.group(kind, 'going'))
                self.assertNotIn('队友乙', self.group(kind, 'going'))
                self.assertEqual(self.reply(kind, 'leave', tag='休息').status_code, 200)
                self.assertIn('休息', self.group(kind, 'leave'))
                self.assertNotIn('球员甲', self.group(kind, 'going'))
                self.assertEqual(self.reply(kind, 'going').status_code, 200)
                self.assertNotIn('球员甲', self.group(kind, 'leave'))
                self.assertEqual(self.reply(kind, 'pending').status_code, 200)
                self.assertIn('球员甲', self.group(kind, 'pending'))
                with club.db() as c:
                    self.assertEqual(c.execute(f'SELECT count(*) FROM {kind}_attendance').fetchone()[0], 0)

    def test_existing_private_leave_and_72_hour_snapshot_survive_public_tag_edits(self):
        note = '仅队长可见的具体安排'
        for kind, path in [('training', f'/training-sessions/{self.training}/leave'), ('match', f'/account/match-leave/{self.match}')]:
            with self.subTest(kind=kind):
                self.reply(kind, 'going')
                self.me.post(path, data={'csrf': 'test', 'reason': note})
                self.assertIn('个人原因', self.group(kind, 'leave'))
                self.assertNotIn(note, self.other.get('/availability?event=' + kind).get_data(as_text=True))
                with club.db() as c:
                    c.execute(f"UPDATE {kind}_leave_requests SET submitted_at='original',timely=0")
                self.reply(kind, 'leave', tag='家事')
                self.assertIn('家事', self.group(kind, 'leave'))
                with club.db() as c:
                    row = c.execute(f'SELECT reason,submitted_at,timely FROM {kind}_leave_requests').fetchone()
                    self.assertEqual(tuple(row), (note, 'original', 0))
                self.me.post(path + '/cancel', data={'csrf': 'test'})
                self.assertIn('球员甲', self.group(kind, 'pending'))

    def test_chat_leave_clears_home_confirmation_even_after_cancellation(self):
        for kind, event_id in [('training', self.training), ('match', self.match)]:
            with self.subTest(kind=kind):
                self.assertEqual(self.reply(kind, 'going').status_code, 200)
                instant = datetime.datetime.fromisoformat(club.now())
                with club.db() as c:
                    c.execute('BEGIN IMMEDIATE')
                    change_leave(c, event_for(c, kind, event_id), self.player, 'save', '私下请假说明', instant)
                self.assertIn('球员甲', self.group(kind, 'leave'))
                with club.db() as c:
                    c.execute('BEGIN IMMEDIATE')
                    change_leave(c, event_for(c, kind, event_id), self.player, 'cancel', '', instant)
                self.assertIn('球员甲', self.group(kind, 'pending'))
                self.assertNotIn('球员甲', self.group(kind, 'going'))

    def test_avatar_stack_is_bounded_and_the_full_squad_is_available(self):
        with club.db() as c:
            photo = club.avatars.prepare_avatar((club.ROOT / 'static/avatars/chat-1.webp').read_bytes())
            club.avatars.save_avatar(c, self.peer, photo)
            c.executemany('INSERT INTO users(name,password) VALUES (?,?)',
                          [(f'测试队员{i:03}', 'x') for i in range(80)])
        pending = self.group('training', 'pending')
        summary, roster = pending.split('</summary>', 1)
        self.assertEqual(summary.count('<img '), 4)
        self.assertIn('+78</span>', summary)
        self.assertIn(f'/avatar/{self.peer}?v=', summary)
        self.assertIn('/static/avatars/chat-', summary)
        self.assertEqual(roster.count('<li>'), 82)
        self.assertIn('测试队员079', roster)
        self.assertNotIn('<summary', self.group('training', 'going'))

    def test_rescheduled_training_needs_a_new_reply_and_stale_forms_cannot_confirm_it(self):
        self.reply('training', 'going')
        later = self.start + datetime.timedelta(days=1)
        response = self.other.post(f'/training-sessions/{self.training}/edit', data={
            'csrf': 'test', 'title': '合练改期', 'starts_at': later.strftime('%Y-%m-%dT%H:%M'),
            'ends_at': (later + datetime.timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M')})
        self.assertEqual(response.status_code, 302)
        self.assertIn('球员甲', self.group('training', 'pending'))
        self.assertEqual(self.reply('training', 'going').status_code, 409)
        self.assertEqual(self.reply('training', 'going', start=later.isoformat(), csrf='wrong').status_code, 400)
        self.assertEqual(self.reply('match', 'leave', tag='私密细节').status_code, 400)
        self.assertIn('球员甲', self.group('match', 'pending'))
        self.assertIn('球员甲', self.group('training', 'pending'))


if __name__ == '__main__':
    unittest.main()
