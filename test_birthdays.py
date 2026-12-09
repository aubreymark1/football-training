import datetime
import os
import unittest
from unittest.mock import patch

import birthdays
import site_updates
import test_app as base

m = base.m


class BirthdayModuleTests(unittest.TestCase):
    setUp = base.Flow.setUp
    csrf = base.Flow.csrf
    post = base.Flow.post
    login = base.Flow.login
    join_member = base.Flow.join_member

    def test_roster_matches_chen_yian_on_dec_5(self):
        items = birthdays.active_birthdays(today=datetime.date(2026, 12, 5))
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['name'], '陈奕安')
        self.assertEqual(items[0]['jersey'], '30')
        self.assertEqual(items[0]['jersey_name'], 'LELE')
        self.assertEqual(birthdays.active_birthdays(today=datetime.date(2026, 12, 6)), [])

    def test_env_disable_and_date_override_work_for_reuse(self):
        sample = [
            {
                'month': 3,
                'day': 18,
                'name': '测试队员',
                'jersey': '10',
                'jersey_name': 'TESTER',
                'message': '祝你球场顺风顺水！',
                'signature': 'LINGNAN UNITED',
                'aliases': ('测试队员',),
            }
        ]
        with patch.object(birthdays, 'ROSTER', sample):
            with patch.dict(os.environ, {'TEAM_BIRTHDAY_DATE': '03-18'}):
                items = birthdays.active_birthdays()
                self.assertEqual([x['name'] for x in items], ['测试队员'])
            with patch.dict(os.environ, {'TEAM_BIRTHDAY_DATE': '03-18', 'TEAM_BIRTHDAY_ENABLED': '0'}):
                self.assertEqual(birthdays.active_birthdays(), [])

    def test_home_and_team_render_birthday_for_teammates_and_self(self):
        teammate = m.app.test_client()
        self.join_member(teammate, 'teammate')
        bday_user = m.app.test_client()
        with patch('mail_service.configured', return_value=True), patch('mail_service.verification') as sent:
            self.assertEqual(self.post('/join/send-code', {'email': 'chen@example.org', 'code': 'invite'}, bday_user).status_code, 200)
            code = sent.call_args.args[1]
        self.post('/join', {
            'name': 'LELE',
            'real_name': '陈奕安',
            'password': 'testpassword123',
            'code': 'invite',
            'email': 'chen@example.org',
            'email_code': code,
        }, bday_user)

        with m.db() as c:
            c.execute('UPDATE users SET tour_seen=1, update_seen=?', (site_updates.CURRENT['version'],))

        with patch('birthdays._resolve_date', return_value=datetime.date(2026, 12, 5)):
            login_html = m.app.test_client().get('/login').get_data(as_text=True)
            self.assertNotIn('陈奕安', login_html)
            self.assertNotIn('birthday-stage', login_html)

            mate_home = teammate.get('/').get_data(as_text=True)
            self.assertIn('今天是 陈奕安 的生日', mate_home)
            self.assertIn('data-birthday-replay', mate_home)
            self.assertIn('id="birthday-stage"', mate_home)
            self.assertIn('data-auto-open="1"', mate_home)
            self.assertIn('LELE', mate_home)
            self.assertIn('>30<', mate_home)

            self_home = bday_user.get('/').get_data(as_text=True)
            self.assertIn('陈奕安，生日快乐', self_home)
            self.assertIn('生日快乐，陈奕安', self_home)

            team_html = teammate.get('/team').get_data(as_text=True)
            self.assertIn('is-birthday', team_html)
            self.assertIn('#30 今日寿星', team_html)

    def test_update_notice_delays_birthday_auto_open(self):
        teammate = m.app.test_client()
        self.join_member(teammate, 'mate2')
        with m.db() as c:
            c.execute("UPDATE users SET tour_seen=1, update_seen=0 WHERE name='mate2'")
        with patch('birthdays._resolve_date', return_value=datetime.date(2026, 12, 5)):
            home_html = teammate.get('/').get_data(as_text=True)
            self.assertIn('id="site-update"', home_html)
            self.assertIn('data-auto-open="0"', home_html)
            self.assertIn('data-birthday-replay', home_html)

    def test_supports_optional_users_birthday_md_column(self):
        with m.db() as c:
            c.execute(
                "INSERT INTO users(name, real_name, password, role, birthday_md) VALUES('rc', '成致远', 'x', 'member', '12-19')"
            )
            items = birthdays.active_birthdays(today=datetime.date(2026, 12, 19), conn=c)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['name'], '成致远')
        self.assertEqual(items[0]['jersey'], '')


if __name__ == '__main__':
    unittest.main()
