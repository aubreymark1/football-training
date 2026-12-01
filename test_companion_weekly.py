import datetime as dt
import io
import json
import os
import sqlite3
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from companion_queue import ChatQueue, QuoteNotFound, RequestConflict
from companion_weekly import TZ, WEEK, WeeklyReporter, collect, slot
from companion_notices import ClubNotices, addressed_logistics
from companion_provider import completion


def seed_week(club, room, now, members):
    """Disposable training, fixture and group history for independent-account acceptance."""
    from team_plans import valid_plan
    monday=slot(now).replace(hour=0)
    previous=monday-dt.timedelta(days=3)
    event=monday+dt.timedelta(days=3,hours=19)
    game=monday+dt.timedelta(days=6)
    def stamp(delta):return (previous+dt.timedelta(minutes=delta)).isoformat()
    with club.db() as db:
        for uid,sport,minutes,visible,when in [(members[0],'传接球',30,1,stamp(1)),(members[1],'传接球',25,1,stamp(2)),
                (members[1],'射门',20,1,stamp(3)),(members[1],'隐藏记录',50,0,stamp(4)),(members[0],'旧私人记录',80,None,stamp(5)),
                (members[0],'本周的新记录',45,1,monday.isoformat())]:
            rid=db.execute('INSERT INTO records(user_id,sport,minutes,effort,note,image,created,review_note) VALUES(?,?,?,9,?,?,?,?)',
                           (uid,sport,minutes,'体检私人细节','test.jpg',when,'审核私信')).lastrowid
            if visible is not None:db.execute('INSERT INTO moment_posts(record_id,hidden) VALUES(?,?)',(rid,int(not visible)))
        db.execute("INSERT INTO tasks(title,detail,week,kind) VALUES('两人传接球','','%s','required')"%monday.date())
        db.execute("INSERT INTO tasks(title,detail,week,kind,deleted) VALUES('已删任务','',?,'required',1)",(monday.date().isoformat(),))
        db.execute("INSERT INTO training_sessions(title,starts_at,ends_at,location,created_by,created_at) VALUES('小场对抗',?,?,?,?,?)",
                   (event.isoformat(),(event+dt.timedelta(hours=1)).isoformat(),'西区训练场',members[0],stamp(0)))
        for day,status,h,a in [(previous,'finished',2,1),(game,'scheduled',None,None)]:
            db.execute('INSERT INTO matches(date,time,competition,home,away,venue,status,home_score,away_score) VALUES(?,?,?,?,?,?,?,?,?)',
                       (day.date().isoformat(),'15:30','队内测试赛','岭南联队','南区联队','西区大球场',status,h,a))
        db.execute('INSERT INTO team_training_plans(week,draft,published,updated_at) VALUES(?,?,?,?)',
                   (monday.date().isoformat(),json.dumps(valid_plan({'title':'未发布草稿'})),
                    json.dumps(valid_plan({'title':'压迫后的二过一','items':[{'title':'无球前插'}]})),stamp(0)))
    for i,(uid,body) in enumerate(zip(members,['上周四练的二过一，还想再来一组。','二过一我来接，谁替我跑？'])):
        source=room.post(uid,('小夏','小周')[i],'past-'+str(i),body)
        with room.connection() as db:db.execute('UPDATE messages SET sent_at=? WHERE id=?',(int(previous.timestamp()*1000)+i,source))


class WeeklyTests(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root=Path(self.directory.name)
        with patch.dict(os.environ,TEAM_DATA_DIR=str(self.root),TEAM_SECRET='weekly-test'):
            import app as club
        self.club=club
        old=(club.DB,club.DATA)
        self.addCleanup(lambda:setattr(club,'DB',old[0]));self.addCleanup(lambda:setattr(club,'DATA',old[1]))
        club.DATA=self.root;club.DB=self.root/'team.sqlite3';club.init()
        with club.db() as db:
            self.uids=[db.execute('INSERT INTO users(name,password) VALUES(?,?)',(name,'local')).lastrowid for name in ('小夏','小周')]
        self.room=ChatQueue(self.root)
        self.when=dt.datetime(2027,1,4,9,0,tzinfo=TZ)

    def test_scheduled_post_source_boundaries_and_followup(self):
        seed_week(self.club,self.room,self.when,self.uids)
        inputs=[]
        def choose(messages):
            inputs.append(json.loads(messages[-1]['content']));return '["talk","session","game"]'
        reporter=WeeklyReporter(self.room,self.club.db,lambda: True,choose)
        reporter.tick(self.when-dt.timedelta(seconds=1))
        self.assertFalse(any(m['kind']=='weekly' for m in self.room.feed(0)['messages']))
        reporter.tick(self.when.astimezone(dt.timezone.utc));reporter.tick(self.when)
        after_restart=WeeklyReporter(self.room,self.club.db,lambda:True,choose)
        after_restart.recover(self.when);after_restart.tick(self.when+dt.timedelta(days=1))
        posts=[m for m in self.room.feed(0)['messages'] if m['kind']=='weekly'];self.assertEqual(len(posts),1)
        weekly=posts[0];self.assertEqual(set(weekly['facts']),{'game','activity','result','session','tasks','talk','plan'})
        self.assertEqual(len(inputs),1);self.assertIn('2人打卡，共3次、75分钟',inputs[0]['activity'])
        for private in ['未发布草稿','旧私人记录','隐藏记录','审核私信','体检私人细节','已删任务','本周的新记录']:
            self.assertNotIn(private,str(inputs)+str(weekly))
        self.assertIn('小场对抗',weekly['body']);self.assertIn('二过一',weekly['body'])
        q=self.room.post(self.uids[0],'小夏','followup','几点开球？',model_ready=False,quote=weekly['id'])
        shared=self.room.feed(q-1)['messages'];self.assertEqual(shared[0]['quote'],weekly['id']);self.assertIn('15:30',shared[1]['body'])
        self.assertEqual(self.room.post(self.uids[0],'小夏','followup','几点开球？',quote=weekly['id']),q)
        card=self.room.post(self.uids[0],'小夏','create','帮我排个训练计划',model_ready=False,quote=weekly['id'])
        self.assertEqual(self.room.feed(card)['messages'][0]['kind'],'card')
        self.room.post(self.uids[0],'小夏','analysis','帮我分析这个比分',quote=weekly['id'])
        context=[]
        self.room.respond(self.room.claim(),lambda history,q:context.append(history[-1]['content']) or '先看赛果。')
        self.assertIn('2 比 1',context[0]);self.assertNotIn('审核私信',context[0])
        with self.assertRaises(RequestConflict):self.room.post(self.uids[0],'小夏','followup','几点开球？')
        with self.assertRaises(QuoteNotFound):self.room.post(self.uids[0],'小夏','bad','引用',quote=999999)
        self.assertNotIn('plan',collect(self.club.db,self.room,self.when,False))

    def test_member_quotes_are_public_and_model_gets_the_explicit_original(self):
        a=self.room.post(1,'A','a','下周一起练点球')
        self.room.post(2,'B','b','我报名',quote=a)
        self.assertFalse(self.room.feed(0)['working'])
        for n in range(16):self.room.post(1,'A',str(n),'后来的聊天')
        self.room.post(2,'B','c','@影帝 这条说的什么？',quote=a)
        seen=[]
        self.room.respond(self.room.claim(),lambda history,q:seen.append(history) or '点球。')
        self.assertIn('下周一起练点球',seen[0][-1]['content'])

    def test_model_failure_keeps_the_link_between_group_discussion_and_published_plan(self):
        seed_week(self.club,self.room,self.when,self.uids)
        def unavailable(_):raise OSError('offline')
        reporter=WeeklyReporter(self.room,self.club.db,lambda:True,unavailable)
        reporter.tick(self.when)
        post=self.room.feed(0)['messages'][-1]
        self.assertIn('群里聊的「二过一」，这周真排进训练计划了',post['body'])
        self.assertIn('无球前插',post['facts']['plan']['text'])
        self.assertEqual(post['kind'],'weekly')

    def test_concurrent_workers_catch_up_current_week_and_recover_without_second_call(self):
        seed_week(self.club,self.room,self.when,self.uids)
        stamp=self.when+dt.timedelta(days=4)
        def publish(_):WeeklyReporter(self.room,self.club.db,lambda:False).tick(stamp)
        with ThreadPoolExecutor(max_workers=4) as pool:list(pool.map(publish,range(4)))
        reporter=WeeklyReporter(self.room,self.club.db,lambda:True,lambda _ :self.fail('recovery repeated a provider call'))
        with self.room.connection() as db:
            # Simulate interruption after reserving the following week but before publishing its message.
            wk=(self.when+WEEK).date().isoformat()
            db.execute('INSERT INTO weekly_posts(week,facts) VALUES(?,?)',(wk,json.dumps({'tasks':{'label':'本周任务','text':'本周两项任务。'}})))
        reporter.recover(self.when+WEEK);reporter.tick(self.when+WEEK)
        reporter.tick(self.when+4*WEEK)
        posts=[m for m in self.room.feed(0)['messages'] if m['kind']=='weekly']
        self.assertEqual([m['week'] for m in posts],['2027-01-04','2027-01-11'])
        self.assertIn('本周两项任务',posts[1]['body'])

    def test_silent_baseline_and_group_changes(self):
        seed_week(self.club,self.room,self.when,self.uids)
        watcher=ClubNotices(self.room,self.club.db,lambda:True)
        watcher.observe(self.when)
        def notices():return [m for m in self.room.feed(0)['messages'] if m['kind']=='notice']
        self.assertEqual(notices(),[])
        with self.club.db() as db:
            db.execute("UPDATE training_sessions SET location='东区训练场'")
            db.execute("UPDATE team_training_plans SET draft='{}'")
        watcher.observe(self.when)
        self.assertEqual(len(notices()),1)
        self.assertIn('西区训练场改到东区训练场',notices()[0]['body'])
        self.assertEqual(len(notices()[0]['facts']),1)
        with self.club.db() as db:
            db.execute("UPDATE training_sessions SET status='cancelled'")
            db.execute("UPDATE team_training_plans SET published=?", (json.dumps({'title':'赛前配合','items':[{'title':'二过一'}]}),))
        watcher.observe(self.when)
        ClubNotices(self.room,self.club.db,lambda:True).observe(self.when)
        post=notices()[-1];self.assertEqual(len(notices()),2)
        self.assertIn('已取消',post['body']);self.assertIn('群里聊过的「二过一」',post['body'])
        self.assertIn('talk',post['facts']);self.assertNotIn('未发布',str(post))
        q=self.room.post(self.uids[0],'小夏','time','队练安排？',model_ready=False,quote=notices()[0]['id'])
        self.assertIn('已取消',self.room.feed(q)['messages'][0]['body'])

    def test_unsummoned_logistics_requires_a_unique_official_answer(self):
        seed_week(self.club,self.room,self.when,self.uids)
        watcher=ClubNotices(self.room,self.club.db,lambda:True);watcher.observe(self.when)
        def say(text):
            msg=self.room.post(self.uids[0],'小夏',str(time.time_ns()),text)
            with self.room.connection() as db:db.execute('UPDATE messages SET sent_at=? WHERE id=?',(int(self.when.timestamp()*1000),msg))
            return msg
        def notices():return [m for m in self.room.feed(0)['messages'] if m['kind']=='notice']
        say('皇马的比赛几点？');watcher.observe(self.when)
        with patch('companion_notices.dt', wraps=dt) as clock:
            clock.datetime.now.return_value=self.when
            clock.date=dt.date
            with self.room.connection() as db:
                self.assertIsNone(addressed_logistics(db,'皇马的比赛几点？'))
            question=self.room.post(self.uids[0],'小夏','direct-venue','@影帝 周四队练在哪集合？',model_ready=False)
            self.assertIn('西区训练场',self.room.feed(question)['messages'][0]['body'])
        say('周四队练在哪集合？');say('西区见');watcher.observe(self.when)
        self.assertEqual(notices(),[])
        original=say('周四训练在哪集合？');watcher.observe(self.when)
        self.assertEqual(notices()[0]['quote'],original);self.assertIn('西区训练场',notices()[0]['body'])
        say('周四队练几点？');watcher.observe(self.when);self.assertEqual(len(notices()),1)
        with self.club.db() as db:
            db.execute("INSERT INTO training_sessions(title,starts_at,ends_at,location,created_by,created_at) SELECT '另一场',starts_at,ends_at,'新场',created_by,created_at FROM training_sessions")
        watcher.observe(self.when);count=len(notices())
        say('周四队练几点？');watcher.observe(self.when);self.assertEqual(len(notices()),count)
        with self.club.db() as db:
            db.execute("UPDATE training_sessions SET status='cancelled' WHERE title='小场对抗'")
        ask=say('周四的小场对抗队训还练吗？');watcher.observe(self.when)
        self.assertEqual(notices()[-1]['quote'],ask);self.assertIn('已取消',notices()[-1]['body'])

    def test_notice_uses_shared_flash_and_can_quote_the_group_while_chat_continues(self):
        seed_week(self.club,self.room,self.when,self.uids)
        watcher=ClubNotices(self.room,self.club.db,lambda:True,completion)
        watcher.observe(self.when)
        question=self.room.post(self.uids[0],'小夏','bike','车头该往哪边拐，还是骑去西区吗？')
        now_ms=int(self.when.timestamp()*1000)
        with self.room.connection() as db:
            db.execute('UPDATE messages SET sent_at=? WHERE id=?',(now_ms,question))
        with self.club.db() as db:
            db.execute("UPDATE training_sessions SET location='东区训练场'")
            db.execute("UPDATE matches SET status='finished',home_score=2,away_score=1 WHERE status='scheduled'")

        requests=[]
        started,release=threading.Event(),threading.Event()
        generated='车头往东！小场对抗改到东区训练场了。岭南联队对南区联队，终场 2 比 1。'
        def network(request,timeout):
            requests.append((request.full_url,json.loads(request.data)))
            started.set()
            if not release.wait(5):
                raise TimeoutError('Group could not post during generation')
            answer={'text':generated,'reply_to':question,'sticker':'score'}
            return io.BytesIO(json.dumps({'choices':[{'message':{'content':json.dumps(answer)}}]}).encode())

        observe=watcher.observe
        with patch.dict(os.environ,TEAM_AI_KEY='fixture',TEAM_AI_ENDPOINT='',TEAM_AI_MODEL=''), \
             patch('urllib.request.urlopen',side_effect=network), \
             patch.object(watcher,'observe',side_effect=lambda stamp:observe(self.when)):
            watcher.run()
            try:
                self.assertTrue(started.wait(5))
                next_question=self.room.post(self.uids[1],'小周','time-after','周四队练几点？')
                with self.room.connection() as db:
                    db.execute('UPDATE messages SET sent_at=? WHERE id=?',(now_ms+1000,next_question))
                self.assertEqual(self.room.feed(question)['messages'][0]['id'],next_question)
            finally:
                release.set()
                watcher.worker.join(5)
        self.assertEqual(len(requests),1)
        url,payload=requests[0]
        self.assertEqual(url,'https://api.deepseek.com/chat/completions')
        self.assertEqual((payload['model'],payload['reasoning_effort']),('deepseek-flash','low'))
        self.assertEqual(payload['response_format'],{'type':'json_object'})
        context=json.loads(payload['messages'][-1]['content'])
        self.assertIn('东区训练场',context['关键值']);self.assertIn('2 比 1',context['关键值'])
        self.assertEqual(context['最近的公开群消息'],[{'id':question,'body':'车头该往哪边拐，还是骑去西区吗？'}])
        self.assertNotIn('未发布草稿',str(context))
        post=self.room.feed(next_question)['messages'][0]
        self.assertEqual((post['kind'],post['body'],post['quote'],post['sticker']),('notice',generated,question,'score'))
        self.assertEqual({f['type'] for f in post['facts'].values()},{'session','game'})
        # An incoming question keeps its place even if the announcement is published later.
        resumed=ClubNotices(self.room,self.club.db,lambda:True)
        resumed.observe(self.when+dt.timedelta(seconds=1))
        resumed.observe(self.when+dt.timedelta(seconds=2))
        notices=[m for m in self.room.feed(post['id'])['messages'] if m['kind']=='notice']
        self.assertEqual([m['quote'] for m in notices],[next_question])

    def test_official_notice_survives_a_model_error_or_an_incorrect_venue(self):
        seed_week(self.club,self.room,self.when,self.uids)
        watcher=ClubNotices(self.room,self.club.db,lambda:True)
        watcher.observe(self.when)
        for place,output in [('东区训练场',TimeoutError()),('北区训练场',{'content':'{"text":"都去西区吧"}'})]:
            with self.subTest(place=place):
                with self.club.db() as db:
                    db.execute('UPDATE training_sessions SET location=?',(place,))
                with patch.object(watcher,'provider') as provider:
                    if isinstance(output,Exception):
                        provider.side_effect=output
                    else:
                        provider.return_value=output
                    watcher.observe(self.when)
                    watcher.observe(self.when)
                    provider.assert_called_once()
                post=self.room.feed(0)['messages'][-1]
                self.assertIn('改到'+place,post['body'])
                self.assertIn(place,post['facts']['session/1']['text'])
                self.assertIsNone(post['sticker'])

    def test_old_room_keeps_history_and_accepts_more_than_one_quote(self):
        data=self.root/'old';data.mkdir()
        with sqlite3.connect(data/'companion-team.sqlite3') as db:
            db.execute('CREATE TABLE messages(id INTEGER PRIMARY KEY,member INTEGER,name TEXT,body TEXT,sent_at INTEGER,kind TEXT,token TEXT,photo BLOB,preview BLOB,digest TEXT,reply_to INTEGER UNIQUE,UNIQUE(member,token))')
            db.execute("INSERT INTO messages(id,member,name,body,sent_at,kind) VALUES(1,1,'A','老消息',1,'text')")
        room=ChatQueue(data);room.post(2,'B','b','嗯',quote=1);room.post(3,'C','c','收到',quote=1)
        self.assertEqual([m['quote'] for m in room.feed(0)['messages']],[None,1,1])

    def test_week_link_only_shows_visible_posts_for_that_week(self):
        seed_week(self.club,self.room,self.when,self.uids)
        c=self.club.app.test_client()
        with c.session_transaction() as session:session['uid']=self.uids[0];session['version']=0;session['csrf']='token'
        page=c.get('/moments?week=2026-12-28').get_data(as_text=True)
        self.assertIn('2026-12-28 当周',page);self.assertIn('传接球',page)
        self.assertNotIn('本周的新记录',page);self.assertNotIn('隐藏记录',page)
        self.assertEqual(c.get('/moments?week=bad').status_code,400)


if __name__=='__main__':unittest.main()
