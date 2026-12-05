"""Regression coverage for saved doses and the existing photo approval path."""
import io
import json
import os
import re
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import uuid

os.environ['TEAM_DATA_DIR'] = tempfile.mkdtemp(prefix='club_workouts_')
os.environ['TEAM_SECRET'] = 'workout-test'
from PIL import Image
import app as club


class Workouts(unittest.TestCase):
    def setUp(self):
        with club.db() as c:
            ids = [c.execute('INSERT INTO users(name,password,role) VALUES(?,?,?)',
                             (str(uuid.uuid4()), 'fixture', role)).lastrowid
                   for role in ('member', 'member', 'admin')]
        self.member, self.other, self.admin = [self.account(uid) for uid in ids]
        self.plan = {'title': '球场力量', 'items': [
            {'id': 'pull-up', 'sets': 4, 'target': 10, 'kg': 2.5, 'rest': 90},
            {'id': 'cycle', 'sets': 1, 'target': 4.5, 'rest': 0},
            {'id': 'hike', 'unit': 'min', 'sets': 1, 'target': 15, 'rest': 0}]}

    def account(self, uid):
        client = club.app.test_client()
        with client.session_transaction() as session:
            session.update(uid=uid, version=0, csrf='fixture-token')
        return client

    def post(self, client, path, **data):
        return client.post(path, data={'csrf': 'fixture-token', **data})

    def finish(self):
        plan = json.loads(json.dumps(self.plan))
        for item, actual in zip(plan['items'], [
                [{'target': 8, 'kg': 2.5}, {'target': 9, 'kg': 5}], [{'target': 3.7}], [{'target': 2.5}]]):
            item['done'] = actual
        plan.update(token=str(uuid.uuid4()), seconds=600)
        response = self.post(self.member, '/workouts/logs', payload=json.dumps(plan))
        self.assertEqual(response.status_code, 200, response.data)
        return plan, response.json['url']

    def test_owned_plan_revision_and_ranges(self):
        self.assertEqual(club.app.test_client().get('/workouts').status_code, 302)
        self.assertEqual(self.member.get('/workouts/catalog').status_code, 200)
        post = lambda revision, payload: self.post(self.member, '/workouts/plan', revision=revision, payload=json.dumps(payload))
        self.assertEqual(post(0, self.plan).json['revision'], 1)
        self.assertEqual(post(0, self.plan).status_code, 409)
        self.assertEqual(len(self.member.get('/workouts/plan').json['items']), 3)
        self.assertEqual(self.other.get('/workouts/plan').json['items'], [])
        self.plan['items'][0]['target'] = 1.5
        self.assertEqual(post(1, self.plan).status_code, 400)
        self.plan['items'][0].update(target=5, unit='km')
        self.assertEqual(post(1, self.plan).status_code, 400)
        self.assertEqual(self.member.post('/workouts/plan', data={'revision': 1}).status_code, 400)

    def test_actuals_and_finish_retries(self):
        plan, url = self.finish()
        self.assertEqual(self.post(self.member, '/workouts/logs', payload=json.dumps(plan)).json['url'], url)
        self.assertEqual(self.other.get(url).status_code, 404)
        self.assertEqual(self.admin.get(url).status_code, 404)
        self.assertEqual(self.other.get('/workouts/logs').json['logs'], [])
        logs = self.member.get('/workouts/logs').json['logs']
        self.assertEqual(len(logs), 1)
        self.assertEqual(logs[0]['totals'], dict(sets=4, reps=17, kg=65, meters=3700, timed=150))
        self.assertIsNone(logs[0]['session_load'])
        plan['seconds'] += 1
        self.assertEqual(self.post(self.member, '/workouts/logs', payload=json.dumps(plan)).status_code, 409)

    def test_this_week_review_only_reads_this_members_current_logs(self):
        _, old_url = self.finish()
        _, current_url = self.finish()
        with club.db() as c:
            c.execute("UPDATE workout_logs SET created='2020-01-01T20:00:00+08:00' WHERE id=?", (old_url.rsplit('/',1)[1],))
        path = '/workouts/logs?period=this-week'
        self.assertEqual([row['id'] for row in self.member.get(path).json['logs']], [current_url.rsplit('/',1)[1]])
        self.assertEqual(self.other.get(path).json['logs'], [])

    def test_room_preview_checks_doses_and_preserves_plan_and_log_ownership(self):
        path = '/workouts/plan/preview'
        self.plan['items'][0]['per_set'] = {'2': {'target': 6, 'kg': 5}}
        saved = self.post(self.member, '/workouts/plan', revision=0, payload=json.dumps(self.plan))
        self.assertEqual(saved.json['revision'], 1)
        before = self.member.get('/workouts/plan').json
        proposal = {'title': '场地加练', 'items': [{'id': 'easy-run', 'sets': 1, 'target': 8, 'rest': 0}]}
        self.assertEqual(self.post(self.member, path, payload=json.dumps(proposal)).json['items'][0]['id'], 'easy-run')
        self.assertEqual(self.post(self.member, path, payload='{"items":[{"id":"missing"}]}').status_code, 400)
        self.assertEqual(self.member.post(path, data={'payload':json.dumps(proposal)}).status_code, 400)
        _, url = self.finish()
        log_id = url.rsplit('/', 1)[-1]
        copied = self.post(self.member, path, log_id=log_id).json
        self.assertEqual(copied['items'][0]['per_set'], self.plan['items'][0]['per_set'])
        self.assertNotIn('done', copied['items'][0])
        self.assertEqual(self.post(self.other, path, log_id=log_id).status_code, 404)
        self.assertEqual(self.member.get('/workouts/plan').json, before)

    def test_different_sets_survive_planning_and_logging(self):
        row = self.plan['items'][0]
        row.update(id='barbell-bench-press', sets=2, target=8, kg=40,
                   per_set={'2': {'target': 6, 'kg': 42.5, 'rest': 45}})
        self.plan['items'][2]['kg'] = 7
        self.assertEqual(self.post(self.member, '/workouts/plan', revision=0,
                                   payload=json.dumps(self.plan)).status_code, 200)
        saved = self.member.get('/workouts/plan').json['items']
        self.assertEqual(saved[0]['per_set'], row['per_set'])
        self.assertEqual(saved[2]['kg'], 7)
        _, url = self.finish()
        text = self.member.get(url).get_data(as_text=True)
        self.assertIn('6 次 · 42.5 kg', text)
        self.assertIn('9 次 · 5 kg', text)
        for bad in ({'3': {'kg': 42}}, {'1': {'target': 1.3}}, {'2': {'kg': -4}}):
            row['per_set'] = bad
            self.assertEqual(self.post(self.member, '/workouts/plan', revision=1,
                                       payload=json.dumps(self.plan)).status_code, 400)

    def test_out_of_order_sets_keep_their_numbers_in_the_log_and_totals(self):
        row = dict(self.plan['items'][0], per_set={'3': {'kg': 15}},
                   done=[{'set': 3, 'target': 6, 'kg': 17.5}, {'set': 1, 'target': 8, 'kg': 4}])
        payload = dict(title='交替训练', seconds=65, token=str(uuid.uuid4()), items=[row])
        def post():
            return self.post(self.member, '/workouts/logs', payload=json.dumps(payload))
        url = post().json['url']
        self.assertEqual(post().json['url'],url)
        html = self.member.get(url).get_data(as_text=True)
        actuals = re.findall(r'<th scope="row">(\d+)</th><td>[^<]*</td>\s*<td>([^<]+)</td>', html)
        self.assertEqual(actuals,[('1','8 次 · 4 kg'), ('2','—'), ('3','6 次 · 17.5 kg'), ('4','—')])
        log = self.member.get('/workouts/logs').json['logs'][0]
        self.assertEqual(log['items'][0]['done'],row['done'])
        self.assertEqual((log['totals']['sets'],log['totals']['reps'],log['totals']['kg']),(2,14,137))
        for bad in (3, 0, 5, True, '1'):
            row['done'][1]['set'] = bad
            self.assertEqual(post().status_code,400)

    def test_once_only_photo_link_and_review(self):
        _, url = self.finish()
        log_id = url.rsplit('/', 1)[1]
        fields = dict(workout_id=log_id, sport='力量', minutes='10', effort='6', moments_notice='1')
        with club.db() as c:
            fields['workout_task'] = c.execute("INSERT INTO tasks(title, detail, week, kind) VALUES('试训','',?,'required')",
                                               (club.week(),)).lastrowid
        self.assertEqual(self.post(self.other, '/free', **fields).status_code, 404)
        self.assertEqual(self.post(self.member, '/free', **fields).location, url)
        bad = io.BytesIO(b'invalid image')
        self.post(self.member, '/free', image=(bad, 'bad.png'), **fields)
        self.assertIsNone(self.member.get('/workouts/logs').json['logs'][0]['status'])
        proof = io.BytesIO()
        Image.new('RGB', (8, 8), 'green').save(proof, format='PNG')
        proof.seek(0)
        self.assertEqual(self.post(self.member, '/free', image=(proof, 'pitch.png'), **fields).location, url)
        self.assertEqual(self.post(self.member, '/free', **fields).location, url)
        with club.db() as c:
            row = c.execute('SELECT r.* FROM records r JOIN workout_logs w ON w.record_id=r.id WHERE w.id=?',
                            (log_id,)).fetchone()
            self.assertEqual(row['task_id'], fields['workout_task'])
            self.assertEqual(c.execute('SELECT count(*) FROM records WHERE user_id=?', (row['user_id'],)).fetchone()[0], 1)
            self.assertEqual(c.execute('SELECT count(*) FROM moment_posts WHERE record_id=?', (row['id'],)).fetchone()[0], 1)
        self.assertEqual(self.admin.get(url).status_code, 200)
        self.assertEqual(self.other.get(url).status_code, 404)
        self.post(self.admin, '/admin/review/%d' % row['id'], action='approved')
        data = self.member.get('/workouts/logs').json['logs'][0]
        self.assertEqual((data['status'], data['session_load']), ('approved', 60))
        self.assertIn(url.encode(), self.member.get('/history').data)

    def test_audio_seeking_reads_only_requested_packets(self):
        import anthem_score as score
        size = len(score.HEADER)
        first, stop = size + score.AUDIO['ranges'][0][1] - 7, size + score.AUDIO['ranges'][0][1] + 9
        spans = score.audio_segments(first, stop)
        self.assertEqual([length for _,length in spans], [7,9])
        begin, end = spans[0][0], sum(spans[-1])
        sample = bytes(n % 251 for n in range(begin, end))
        upstream = io.BytesIO(sample)
        upstream.status = 206
        upstream.headers = {'Content-Range':f'bytes {begin}-{end-1}/{score.AUDIO["sourceBytes"]}'}
        with patch('anthem_score.urlopen', return_value=upstream) as fetch:
            reply = self.member.get('/team/anthem/voice.m4a', headers={'Range':f'bytes={first}-{stop-1}'})
            self.assertEqual(reply.data, sample[:7] + sample[-9:])
        self.assertEqual(fetch.call_args.args[0].get_header('Range'), f'bytes={begin}-{end-1}')

    def test_rendering_under_production_prefix(self):
        from werkzeug.middleware.proxy_fix import ProxyFix
        original = club.app.wsgi_app
        club.app.wsgi_app = ProxyFix(original, x_prefix=1)
        self.addCleanup(setattr, club.app, 'wsgi_app', original)
        html = self.member.get('/workouts', headers={'X-Forwarded-Prefix': '/football'}).get_data(as_text=True)
        self.assertIn('data-finish="/football/workouts/logs"', html)
        self.assertIn('/football/static/workout/planner.js', html)
        for module in ('moves', 'runner', 'run-session', 'set-editor', 'body-map', 'move-media', 'motion/gym-motion', 'motion/field-motion'):
            self.assertRegex(html, rf'"/football/static/workout/{module}\.js":\s*"/football/static/workout/{module}\.js\?v=\d+"')
        self.assertIn('/football/team/anthem', self.member.get('/team', headers={'X-Forwarded-Prefix': '/football'}).get_data(as_text=True))
        sheet = self.member.get('/team/anthem', headers={'X-Forwarded-Prefix':'/football'}).get_data(as_text=True)
        self.assertIn('我们的队歌', sheet)
        self.assertIn('data-notation="staff"', sheet)
        self.assertIn('data-catalog="/football/workouts/catalog?v=', html)
        self.assertNotIn('帮我配练', html)
        self.assertNotIn('<select', html)
        for control in ('song-speed','song-loop','song-language','song-source" type="button"','<select','lettering.js'):
            self.assertNotIn(control,sheet)
        self.assertIn('/football/team/anthem/voice.m4a', sheet)
        self.assertNotIn('/football/team/anthem/print', sheet)
        self.assertEqual(sheet.count('data-bar='), 16)
        self.assertEqual(sheet.count('class="lyric-letter"'), 52)
        import anthem_score
        letters = re.findall(r'<text class="lyric-letter"[^>]*>([^<]+)</text>', sheet)
        self.assertEqual(''.join(letters), ''.join(anthem_score.DATA['lyrics']))
        starts = [float(t) for t in re.findall(r'class="score-note" data-time="([\d.]+)"', sheet)]
        self.assertEqual(len(starts),56)
        self.assertEqual(starts, sorted(set(starts)))
        self.assertLess(starts[-1],anthem_score.DATA['performance']['endSeconds'])
        self.assertEqual(sheet.count('data-glyph='),5)
        self.assertNotIn('song-woodcut',sheet)
        self.assertEqual(sheet.count('<audio'), 1)
        self.assertNotIn('<video', sheet)
        reply = self.member.get('/team/anthem/voice.m4a', headers={'Range':'bytes=2-4'})
        self.assertEqual((reply.status_code, reply.mimetype, reply.data), (206, 'audio/mp4', anthem_score.HEADER[2:5]))
        self.assertEqual(self.member.get('/team/anthem/voice.m4a', headers={'Range':'bytes=99999999-'}).status_code, 416)

    def test_catalogue_art_and_body_parts(self):
        catalog = self.member.get('/workouts/catalog').json
        exercises = catalog['exercises']
        self.assertEqual(len(catalog['bodyOrder']), 12)
        self.assertEqual(len({x['id'] for x in exercises}), len(exercises))
        equipment = catalog['equipment']
        for ex in exercises:
            self.assertTrue(ex['equipment'] and set(ex['equipment']) <= equipment.keys())
        tags = {x['id']: set(x['equipment']) for x in exercises}
        self.assertEqual(tags['hammer-curl'], {'dumbbell'})
        self.assertTrue({'machine','plate_machine'} <= tags['leg-press'])
        self.assertTrue({'cable','band'} <= tags['cable-low-to-high-lift'])
        bench = next(x for x in exercises if x['id']=='barbell-bench-press')
        self.assertEqual((bench['primaryPart'],bench['parts']['chest']),('chest',2))
        self.assertGreaterEqual(len(exercises),450)
        for ex in exercises:
            self.assertIn(ex['primaryPart'],ex['parts'])
            self.assertEqual(ex['parts'][ex['primaryPart']],2)
            self.assertTrue(ex['art']['alt'])
            self.assertIn(ex['art']['motion'],('gym','field'))
            if 'image' in ex['art']:
                self.assertTrue((Path(__file__).parent/'static/workout'/ex['art']['image']).is_file(),ex['id'])
        response = self.member.get('/workouts/catalog')
        cached = self.member.get('/workouts/catalog',headers={'If-None-Match': response.headers['ETag']})
        self.assertEqual(cached.status_code,304)

    def test_body_map_uses_completed_sets_and_custom_part(self):
        row = {'id':'custom','name':'球门前步法','part':'feet','focus':'speed','unit':'sec',
               'sets':4,'target':30,'rest':30,'done':[{'target':20},{'target':25}]}
        payload = {'title':'步法','seconds':60,'token':str(uuid.uuid4()),'items':[row]}
        response = self.post(self.member,'/workouts/logs',payload=json.dumps(payload))
        self.assertEqual(response.status_code,200)
        page = self.member.get(response.json['url']).get_data(as_text=True)
        rows = json.loads(re.search(r'<script type="application/json" data-log-body>(.*?)</script>',page).group(1))
        self.assertEqual(rows,[{'name':'球门前步法','sets':2,'focus':['speed'],'parts':{'feet':2},'muscles':{'feet':2}}])
        row['part']='unknown'
        self.assertEqual(self.post(self.member,'/workouts/plan',revision=0,payload=json.dumps(payload)).status_code,400)

    def test_families_and_static_guides_cover_each_move_once(self):
        catalog = self.member.get('/workouts/catalog').json
        moves = {move['id']:move for move in catalog['exercises']}
        seen = []
        for group, families in catalog['families'].items():
            for ids in families.values():
                self.assertTrue(ids)
                self.assertTrue(all(moves[key]['group']==group for key in ids))
                seen.extend(ids)
        self.assertCountEqual(seen, moves.keys())
        self.assertIn('band-assisted-pull-up', catalog['families']['strength']['引体与悬垂'])
        paths = [move['art']['image'] for move in moves.values()]
        self.assertEqual(len(paths), len(set(paths)))
        for rel in paths:
            path = Path(__file__).parent / 'static/workout' / rel
            if path.suffix == '.webp':
                with Image.open(path) as img:
                    img.load()
                    self.assertGreaterEqual(min(img.size), 150, rel)

    def test_assistance_and_drop_sets_keep_each_actual_load(self):
        aid = dict(id='machine-assisted-pull-up',sets=2,target=6,kg=0,assist_kg=30,rest=60,
                   per_set={'2':{'assist_kg':25}},
                   done=[dict(set=2,target=6,kg=0,assist_kg=20,
                              segments=[dict(target=4,assist_kg=25),dict(target=2,assist_kg=20)])])
        bench = dict(id='barbell-bench-press',sets=1,target=10,kg=40,rest=90,
                     done=[dict(set=1,target=10,kg=30,segments=[dict(target=6,kg=40),dict(target=4,kg=30)])])
        legacy = dict(id='assisted-dip',sets=1,target=2,kg=5,rest=60,done=[dict(target=2,kg=5)])
        payload = dict(title='逐段重量',items=[aid,bench,legacy],seconds=80,token=str(uuid.uuid4()))
        def post():
            return self.post(self.member,'/workouts/logs',payload=json.dumps(payload))
        response = post()
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(post().json['url'],response.json['url'])
        log = self.member.get('/workouts/logs').json['logs'][0]
        self.assertEqual(log['items'][0]['per_set'],aid['per_set'])
        self.assertEqual(log['items'][0]['done'][0]['assist_kg'],20)
        self.assertEqual((log['totals']['sets'],log['totals']['reps'],log['totals']['kg']), (3,18,370))
        html = self.member.get(response.json['url']).get_data(as_text=True)
        for text in ('6 次 · 助力 25 kg','2 次 · 助力 20 kg','6 次 · 40 kg','4 次 · 30 kg','2 次 · 5 kg'):
            self.assertIn(text,html)
        for changes in ({'target':11},{'kg':29},{'segments':[]},{'segments':[dict(target=10,kg=-1)]}):
            original=bench['done'][0]
            bench['done'][0]=original | changes
            self.assertEqual(post().status_code,400)
            bench['done'][0]=original
        bench['assist_kg']=12
        self.assertEqual(post().status_code,400)

    def test_booking_calendar_completion_retry_and_cross_midnight_dates(self):
        from datetime import datetime
        day=club.now()[:10]
        token=str(uuid.uuid4())
        fields=dict(day=day,token=token,payload=json.dumps(self.plan))
        booked=self.post(self.member,'/workouts/schedule',**fields)
        self.assertEqual(booked.status_code,303)
        self.assertEqual(self.post(self.member,'/workouts/schedule',**fields).location,booked.location)
        self.assertEqual(self.post(self.member,'/workouts/schedule',**dict(fields,payload=json.dumps(dict(self.plan,title='其他')))).status_code,409)
        self.assertEqual(self.member.get(booked.location).get_data(as_text=True).count('booking='+token),1)
        self.assertIn('按日程开练',self.member.get('/workouts').get_data(as_text=True))
        self.assertIn('booking-data',self.member.get('/workouts?booking='+token).get_data(as_text=True))
        self.assertEqual(self.other.get('/workouts?booking='+token).status_code,404)
        self.assertEqual(self.post(self.other,'/workouts/schedule/'+token+'/cancel').status_code,404)
        row=dict(self.plan['items'][0],done=[dict(target=9,kg=5)])
        start=int(datetime.fromisoformat('2024-02-29T23:58:00+08:00').timestamp()*1000)
        payload=dict(title=self.plan['title'],items=[row],seconds=300,token=str(uuid.uuid4()),booking=token,started_at=start,ended_at=start+300000)
        path=self.post(self.member,'/workouts/logs',payload=json.dumps(payload)).json['url']
        self.assertEqual(self.post(self.member,'/workouts/logs',payload=json.dumps(payload)).json['url'],path)
        calendar=self.member.get('/workouts/history?day=2024-02-29').get_data(as_text=True)
        self.assertIn('2024-02-29，已练 1 次，待练 0 次',calendar)
        self.assertIn(path,calendar)
        self.assertIn('23:58–03-01 00:03',self.member.get(path).get_data(as_text=True))
        self.assertNotIn('booking='+token,self.member.get(booked.location).get_data(as_text=True))
        self.assertEqual(self.member.get('/workouts?booking='+token).location,path)
        self.assertEqual(self.member.get('/workouts/plan').json['items'],[])
        self.assertNotIn(path,self.other.get('/workouts/history?day=2024-02-29').get_data(as_text=True))
        self.assertEqual(self.member.get('/workouts/history?day=2023-02-29').status_code,400)
        again=self.post(self.member,'/workouts/schedule',token=str(uuid.uuid4()),log_id=path.split('/')[-1],day=day)
        self.assertEqual(again.status_code,303)
        with club.db() as c:
            later=c.execute('SELECT id FROM workout_schedule WHERE title=? AND log_id IS NULL AND user_id=(SELECT user_id FROM workout_logs WHERE id=?)',(self.plan['title'],payload['token'])).fetchone()[0]
        self.assertEqual(self.post(self.member,'/workouts/schedule/'+later+'/cancel').status_code,303)
        self.assertEqual(self.member.get('/workouts?booking='+later).status_code,404)

    def test_previous_and_changes_separate_sides_units_occurrences_and_legacy_totals(self):
        url='/workouts/exercise-history'
        def log(items):
            saved=self.post(self.member,'/workouts/logs',payload=json.dumps(dict(
                title='单侧练习',token=str(uuid.uuid4()),items=items,seconds=90)))
            self.assertEqual(saved.status_code,200,saved.data)
            return saved.json['url']
        row=dict(id='dumbbell-row',target=8,sets=4,kg=10,rest=30,sides=['left','right','left','right'])
        log([dict(row,done=[dict(set=1,target=8,kg=11),dict(set=2,target=9,kg=15)])])
        current=log([dict(row,done=[dict(set=3,target=6,kg=12),dict(set=1,target=7,kg=16)]),
                     dict(row,done=[dict(set=2,target=5,kg=10)])])
        # Older logging clients assigned no side. This newer entry must not be called 'left' or 'right'.
        legacy={k:v for k,v in row.items() if k!='sides'}
        log([dict(legacy,done=[dict(target=17,kg=22)])])
        def previous(client,side=None,**query):
            params={'exercise':'dumbbell-row','view':'previous',**query}
            if side:params['side']=side
            return client.get(url,query_string=params).json['previous']
        self.assertEqual(previous(self.member,'left')['url'],current)
        self.assertEqual(set(previous(self.member,'left')['sets'][0]),{'1','2'})
        self.assertEqual(previous(self.member,'left')['sets'][0]['2']['kg'],12)
        self.assertEqual(previous(self.member,'right')['sets'],[{}, {'1':{'set':2,'target':5,'kg':10}}])
        self.assertEqual(previous(self.member)['sets'][0]['1']['target'],17)
        self.assertIsNone(previous(self.other,'left'))
        changes=self.member.get(url,query_string={'exercise':'dumbbell-row','side':'left'}).get_data(as_text=True)
        self.assertIn('最高负重 +5 kg',changes)
        self.assertIn('+5 次',changes)
        self.assertIn('左侧历史',self.member.get(current).get_data(as_text=True))
        custom=dict(id='custom',name='传墙',unit='min',focus='skill',sets=1,rest=0,target=5,done=[dict(target=2.5)])
        log([custom,dict(custom,unit='reps',done=[dict(target=7)])])
        self.assertEqual(previous(self.member,exercise='custom',name='传墙',unit='min')['sets'][0]['1']['target'],2.5)
        self.assertIsNone(previous(self.member,exercise='custom',name='传门',unit='min'))

    def test_input_bounds_assisted_performance_and_exact_card_data(self):
        from workouts import EXERCISES,FAMILY_FOR,normalize,summarize
        from workout_report import facts
        pass_row=dict(id='wall-pass',unit='min',sets=1,target=15,rest=0,done=[dict(target=15)])
        press=dict(id='barbell-bench-press',sets=1,target=10,kg=40,rest=60,done=[dict(
            set=1,target=10,kg=30,segments=[dict(target=6,kg=40),dict(target=4,kg=30)])])
        pull=dict(id='machine-assisted-pull-up',sets=1,target=8,kg=0,assist_kg=30,rest=0,done=[dict(target=8,assist_kg=20)])
        data=dict(title='力量与传球',items=[press,pull,pass_row],token=str(uuid.uuid4()),seconds=1200)
        path=self.post(self.member,'/workouts/logs',payload=json.dumps(data)).json['url']
        items=normalize(data,completed=True)['items']
        log=dict(title=data['title'],player='队员',seconds=1200,started_at=None,created=club.now(),device_kcal=None,rpe=None,effort=None)
        report=facts(log,items,EXERCISES,FAMILY_FOR,summarize(items))
        self.assertEqual((report['sets'],report['moves'],report['kg'],report['kcal']),(3,3,360,None))
        self.assertEqual([g['dose'] for g in report['groups']],['1 组 · 10 次','1 组 · 8 次','1 组 · 15 分钟'])
        self.assertEqual(report['groups'][0]['loads'],'最高负重 40 kg')
        self.assertEqual(report['groups'][1]['loads'],'最低助力 20 kg')
        self.assertEqual(report['primary']['chest'],1)
        self.assertEqual(report['support']['triceps'],1)
        self.assertEqual(self.member.get(path+'/card.png').mimetype,'image/png')
        for bad in (['left','right'],['centre'],None,'left'):
            with self.assertRaises(ValueError):
                normalize(dict(title='侧别',items=[dict(press,sides=bad)]))
        maximum=dict(id='dumbbell-row',sets=100,target=6,kg=10,rest=30,sides=['left','right']*50,per_set={'100':{'kg':12}})
        self.assertEqual(normalize(dict(items=[maximum]))['items'][0]['per_set']['100'],{'kg':12})
        with self.assertRaises(ValueError):
            normalize(dict(items=[dict(maximum,sides=['left']*51+['right']*49)]))

    def test_card_feedback_private_public_and_revocation(self):
        _,path=self.finish()
        private=self.member.get(path+'/card.png')
        self.assertEqual(private.mimetype,'image/png')
        with Image.open(io.BytesIO(private.data)) as png:
            self.assertEqual(png.width,960)
            self.assertGreater(png.height,800)
        self.assertEqual(self.other.get(path+'/card.png').status_code,404)
        self.assertEqual(self.admin.get(path+'/card.png').status_code,404)
        self.assertEqual(self.post(self.other,path+'/feedback',rpe='7',kcal='220').status_code,404)
        self.assertEqual(self.post(self.member,path+'/feedback',rpe='12').status_code,400)
        self.assertEqual(self.post(self.member,path+'/feedback',rpe='7',kcal='220').status_code,303)
        updated=self.member.get(path+'/card.png')
        self.assertNotEqual(private.data,updated.data)
        log=self.member.get('/workouts/logs').json['logs'][0]
        self.assertEqual((log['effort'],log['device_kcal'],log['session_load']),(7,220,70))
        self.assertEqual(self.post(self.other,path+'/share',action='create').status_code,404)
        share=self.post(self.member,path+'/share',action='create').json['url']
        self.assertEqual(self.post(self.member,path+'/share',action='create').json['url'],share)
        public=club.app.test_client()
        self.assertEqual(public.get(share).data,updated.data)
        self.assertEqual(public.get(path).status_code,302)
        self.assertNotIn(share,self.other.get('/workouts/history').get_data(as_text=True))
        self.assertEqual(self.post(self.member,path+'/share',action='revoke').json['url'],None)
        self.assertEqual(public.get(share).status_code,404)
        self.assertNotEqual(self.post(self.member,path+'/share',action='create').json['url'],share)

    def test_diary_schema_upgrades_an_existing_log_without_assigning_time_or_sides(self):
        import sqlite3
        from workouts import init_schema
        with sqlite3.connect(':memory:') as c:
            c.executescript('''CREATE TABLE users(id INTEGER PRIMARY KEY);
                CREATE TABLE records(id INTEGER PRIMARY KEY);
                CREATE TABLE workout_logs(id TEXT PRIMARY KEY,user_id INTEGER,title TEXT,items TEXT,
                    seconds INTEGER,created TEXT,record_id INTEGER);
                INSERT INTO workout_logs VALUES('old',1,'旧记录','[]',60,'2025-01-01T10:00:00+08:00',NULL);''')
            init_schema(c);init_schema(c)
            self.assertEqual(c.execute('SELECT title,started_at,ended_at,rpe,device_kcal,share_token FROM workout_logs').fetchone(),
                             ('旧记录',None,None,None,None,None))
            self.assertEqual(c.execute('SELECT count(*) FROM workout_schedule').fetchone()[0],0)

    def test_multiline_labels_bounded_timestamps_weighted_holds_and_generic_muscles(self):
        from datetime import datetime
        from workouts import EXERCISES, FAMILY_FOR, normalize, summarize
        from workout_report import facts, render
        # Multiline title and custom name normalize whitespace and render PNG safely.
        custom = dict(id='custom', name='农夫\n行走', unit='m', focus='strength', part='core',
                      sets=1, target=40, kg=24, rest=60, done=[dict(target=40, kg=24)])
        hold = dict(id='plank', sets=1, target=60, kg=10, rest=30, done=[dict(target=60, kg=10)])
        run_move = dict(id='easy-run', sets=1, target=5, rest=0, done=[dict(target=5)])
        payload = dict(title='周末\n体能\t加练', items=[custom, hold, run_move], seconds=900, token=str(uuid.uuid4()))
        saved = self.post(self.member, '/workouts/logs', payload=json.dumps(payload))
        self.assertEqual(saved.status_code, 200, saved.data)
        log_url = saved.json['url']
        log_data = self.member.get('/workouts/logs').json['logs'][0]
        self.assertEqual(log_data['title'], '周末 体能 加练')
        self.assertEqual(log_data['items'][0]['name'], '农夫 行走')
        self.assertEqual(self.member.get(log_url + '/card.png').mimetype, 'image/png')
        # Defensively render PNG even if raw multiline text reaches workout_report.render.
        items = normalize(payload, completed=True)['items']
        report_facts = facts(dict(title='原始\n标题', player='队员\r\n一号', seconds=900, started_at=None,
                                  created=club.now(), device_kcal=None, rpe=None, effort=None),
                             items, EXERCISES, FAMILY_FOR, summarize(items))
        self.assertIn('最高负重 24 kg', [g['loads'] for g in report_facts['groups']])
        self.assertIn('最高负重 10 kg', [g['loads'] for g in report_facts['groups']])
        self.assertEqual(report_facts['primary']['abs'], 1)
        self.assertEqual(report_facts['primary']['calves'], 1)
        png_bytes = render(json.dumps(report_facts, ensure_ascii=False, separators=(',', ':')))
        with Image.open(io.BytesIO(png_bytes)) as png:
            self.assertEqual(png.width, 960)
        # Bounded started_at/ended_at rejects pre-2020, far-future, and reversed timestamps without crashing.
        now_ms = int(datetime.fromisoformat(club.now()).timestamp() * 1000)
        for start_ms, end_ms in [(0, 1000), (1577836799000, 1577836800000),
                                 (now_ms + 600_000, now_ms + 660_000), (253402214399000, 253402214399000),
                                 (now_ms, now_ms - 1000)]:
            bad = dict(payload, token=str(uuid.uuid4()), started_at=start_ms, ended_at=end_ms)
            self.assertEqual(self.post(self.member, '/workouts/logs', payload=json.dumps(bad)).status_code, 400)
        boundary = dict(payload, token=str(uuid.uuid4()), started_at=1577836800000, ended_at=1577836860000)
        self.assertEqual(self.post(self.member, '/workouts/logs', payload=json.dumps(boundary)).status_code, 200)
        # companion_members personal_data('logs'/'week_logs') respects started_at, rpe, device_kcal, and safe load.
        import companion_members
        log_id = boundary['token']
        self.assertEqual(self.post(self.member, f'/workouts/logs/{log_id}/feedback', rpe='7', kcal='240').status_code, 303)
        with self.member.session_transaction() as sess:
            uid = sess['uid']
        turn = companion_members.MemberTurn(club, None, {'member': uid}, 0, {'id': uid, 'name': 'm', 'role': 'member', 'is_captain': 0, 'match_manager': 0})
        all_logs = turn.personal_data('logs')
        week_logs = turn.personal_data('week_logs')
        old_row = next(r for r in all_logs if r['id'] == log_id)
        self.assertEqual((old_row['effort'], old_row['device_kcal'], old_row['load']), (7, 240, 105.0))
        self.assertTrue(old_row['created'].startswith('2020-01-01'))
        self.assertNotIn(log_id, [r['id'] for r in week_logs])
