import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
from werkzeug.middleware.proxy_fix import ProxyFix

os.environ['TEAM_DATA_DIR']=tempfile.mkdtemp(prefix='moments-initial-')
os.environ['TEAM_SECRET']='test-only'
os.environ.pop('TEAM_HTTPS',None)
import app as m
import companion_comments as companion
from companion_art import ART, MomentPublisher
from companion_notices import ClubNotices
from companion_queue import ChatQueue


class MomentsTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(prefix='moments-test-')
        self.old_db,self.old_data=m.DB,m.DATA
        m.DATA=Path(self.temp.name);(m.DATA/'uploads').mkdir();m.DB=m.DATA/'test.sqlite3';m.init()
        with m.db() as c:
            for name,role in [('alice','member'),('bob','member'),('admin','admin')]:
                c.execute('INSERT INTO users(name,password,role) VALUES(?,?,?)',(name,'unused',role))
            self.ids={r['name']:r['id'] for r in c.execute('SELECT id,name FROM users')}
            c.execute("INSERT INTO tasks(title,detail,week,kind) VALUES('跑步任务','',?,'required')",(m.week(),))
            self.tid=c.execute('SELECT id FROM tasks').fetchone()[0]
            c.execute("INSERT INTO records(user_id,task_id,sport,minutes,effort,note,image,created) VALUES(?,?,?,?,?,?,?,?)",
                      (self.ids['alice'],self.tid,'历史跑步',30,5,'历史私有','old.jpg',m.now()))
            self.old_id=c.execute('SELECT last_insert_rowid()').fetchone()[0]
        self.alice=self.client('alice');self.bob=self.client('bob');self.admin=self.client('admin')
    def tearDown(self):
        m.DB,m.DATA=self.old_db,self.old_data;self.temp.cleanup()
    def client(self,name):
        c=m.app.test_client()
        with c.session_transaction() as s:s['uid']=self.ids[name];s['version']=0;s['csrf']='token'
        return c
    def image(self):
        out=io.BytesIO();Image.new('RGB',(12,12),'green').save(out,'PNG');out.seek(0);return out
    def submit(self,client,free=False,note='今天跑得不错'):
        path='/free' if free else '/submit/'+str(self.tid)
        with patch('image_forensics.inspect_upload',return_value=(0,'')):
            return client.post(path,data={'csrf':'token','moments_notice':'1','sport':'跑步','minutes':'42','effort':'6','note':note,'image':(self.image(),'run.png')})
    def post(self,client,path,**data):return client.post(path,data={'csrf':'token',**data})
    def latest(self):
        with m.db() as c:return c.execute('SELECT max(id) FROM records').fetchone()[0]

    def test_requested_art_posts_once_with_native_social_actions(self):
        queue=ChatQueue(m.DATA)
        publisher=MomentPublisher(queue,m.db,m.now)
        member=self.ids['alice']
        topic='@影帝 发条动态，横梁挂号'
        source=queue.post(member,'alice','first',topic,model_ready=False)
        with m.db() as c:
            initial=(c.execute('SELECT count(*) FROM records').fetchone()[0],c.execute('SELECT count(*) FROM users').fetchone()[0])
        # The club post committed, but the companion process stopped before writing its receipt.
        post_id,art=publisher.publish('room/'+str(member)+'/first','横梁挂号')
        self.assertEqual(art,'crossbar-clinic')
        self.assertTrue(publisher.one())
        self.assertEqual(queue.post(member,'alice','first',topic,model_ready=False),source)
        self.assertFalse(publisher.one())
        reply=queue.feed(source)['messages']
        self.assertEqual([(r['kind'],r['momentId']) for r in reply],[('moment',post_id)])
        url=f'/moments/art-{post_id}'
        self.assertEqual(m.app.test_client().get(url).status_code,302)
        self.assertIn(ART[art]['caption'],self.bob.get(url).get_data(as_text=True))
        self.assertEqual(self.bob.post(url+'/like').status_code,400)
        updated=self.bob.post(url+'/comment',data={'csrf':'token','content':'门柱要不要拼个号？'},headers={'X-Requested-With':'fetch'}).get_json()['html']
        self.assertIn('门柱要不要拼个号',updated)
        self.post(self.bob,url+'/like')
        self.assertIn('bob',self.alice.get(url).get_data(as_text=True))
        self.assertEqual(self.post(self.alice,url+'/hide').status_code,403)
        self.assertEqual(self.post(self.alice,url+'/comment/1/delete').status_code,403)
        self.assertEqual(self.post(self.bob,url+'/comment/1/delete').status_code,302)
        self.assertNotIn('门柱要不要拼个号',self.alice.get(url).get_data(as_text=True))
        self.post(self.admin,url+'/hide')
        self.assertEqual(self.bob.get(url).status_code,404)
        self.assertEqual(self.post(self.bob,url+'/like').status_code,404)
        with m.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM companion_moments').fetchone()[0],1)
            self.assertEqual((c.execute('SELECT count(*) FROM records').fetchone()[0],c.execute('SELECT count(*) FROM users').fetchone()[0]),initial)
            self.assertEqual(c.execute('SELECT count(*) FROM ledger').fetchone()[0],0)

    def test_automatic_result_and_plan_art_is_not_replayed(self):
        import datetime as dt
        from companion_weekly import TZ
        from team_plans import valid_plan
        when=dt.datetime(2027,1,5,18,0,tzinfo=TZ)
        room=ChatQueue(m.DATA)
        watcher=ClubNotices(room,m.db,lambda:True)
        publisher=MomentPublisher(room,m.db,lambda:when.isoformat())
        with m.db() as c:
            game=c.execute("INSERT INTO matches(date,time,competition,home,away,venue,status) VALUES('2027-01-05','17:00','友谊赛','岭南','客队','东区','scheduled')").lastrowid
            draft=json.dumps(valid_plan({'title':'传接练习'}))
            plan=c.execute("INSERT INTO team_training_plans(week,draft,updated_at) VALUES('2027-01-04',?,?)",(draft,when.isoformat())).lastrowid
        watcher.observe(when)
        self.assertFalse(publisher.one())
        with m.db() as c:
            c.execute("UPDATE matches SET status='finished',home_score=1,away_score=1,report='下半场大雨，两次积水影响滚动' WHERE id=?",(game,))
            c.execute('UPDATE team_training_plans SET published=? WHERE id=?',(draft,plan))
        watcher.observe(when)
        self.assertTrue(publisher.one());self.assertTrue(publisher.one());self.assertFalse(publisher.one())
        with m.db() as c:
            c.execute('UPDATE matches SET home_score=2 WHERE id=?',(game,))
        ClubNotices(room,m.db,lambda:True).observe(when)
        self.assertFalse(publisher.one())
        page=self.bob.get('/moments').get_data(as_text=True)
        self.assertIn(f'href="/matches/{game}"',page)
        self.assertIn(ART['rain-duck']['caption'],page)
        self.assertIn(f'href="/plans/{plan}"',page)
        self.assertEqual(page.count('class="moment-image moment-art"'),2)

    def test_mixed_pagination_and_art_rotation(self):
        room=ChatQueue(m.DATA)
        publisher=MomentPublisher(room,m.db,m.now)
        self.submit(self.bob,free=True)
        keys=[publisher.publish('test/'+str(i),'')[1] for i in range(21)]
        self.assertEqual(len(set(keys[:len(ART)])),len(ART))
        import re
        first=self.alice.get('/moments').get_data(as_text=True)
        page_url=re.search(r'class="moments-more outline" href="([^"]+)"',first)[1]
        second=self.alice.get(page_url).get_data(as_text=True)
        find_cards=lambda html:re.findall(r'<article class="moment" id="moment-([^"]+)"',html)
        self.assertEqual(len(set(find_cards(first)+find_cards(second))),22)
        quiet=room.post(self.ids['alice'],'alice','no-publish','@影帝 别发动态，发张表情包',model_ready=False)
        self.assertFalse(publisher.one())
        self.assertTrue(all(item['kind']!='moment' for item in room.feed(quiet)['messages']))

    def test_personal_diary_shared_across_members_and_posted_once_after_practice(self):
        import datetime as dt
        from companion_weekly import TZ
        when=dt.datetime(2027,3,9,16,tzinfo=TZ)
        room=ChatQueue(m.DATA)
        watcher=ClubNotices(room,m.db,lambda:True)
        publisher=MomentPublisher(room,m.db,lambda:when.isoformat())
        with m.db() as c:
            c.execute('INSERT INTO training_sessions(title,starts_at,ends_at,created_by,created_at) VALUES(?,?,?,?,?)',
                      ('左脚对墙短传',when.isoformat(),(when+dt.timedelta(hours=1)).isoformat(),self.ids['admin'],when.isoformat()))
        watcher.observe(when)
        with patch('companion_queue.time.time',return_value=when.timestamp()):
            ask=room.post(self.ids['alice'],'alice','ask','@影帝 你今天练了啥？')
            line=room.feed(ask)['messages'][0]
            self.assertEqual((line['kind'],line['body']),('text',ART['wall-left']['diary'][0]))
            self.assertFalse(publisher.one())
        watcher.observe(when+dt.timedelta(minutes=59))
        self.assertFalse(publisher.one())
        watcher.observe(when+dt.timedelta(hours=1))
        self.assertTrue(publisher.one())
        with patch('companion_queue.time.time',return_value=(when+dt.timedelta(hours=2)).timestamp()):
            share=room.post(self.ids['bob'],'bob','share','@影帝 发条动态，说说你今天自己练了啥')
            second=room.post(self.ids['alice'],'alice','share-again','@影帝 晒晒你的训练日记')
            self.assertTrue(publisher.one());self.assertTrue(publisher.one())
            replies=[r for r in room.feed(share)['messages'] if r['replyTo'] in (share,second)]
            self.assertEqual(len(replies),2)
            self.assertEqual({(r['kind'],r['momentId'],r['body']) for r in replies},{('moment',1,line['body'])})
            with room.connection() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM calls').fetchone()[0],0)
        watcher.observe(when+dt.timedelta(hours=3))
        self.assertFalse(publisher.one())
        self.assertIn(line['body'],self.bob.get('/moments/art-1').get_data(as_text=True))
        self.assertNotIn('左脚对墙短传',self.bob.get('/moments/art-1').get_data(as_text=True))
        with m.db() as c:
            self.assertEqual(c.execute('SELECT COUNT(*) FROM companion_moments').fetchone()[0],1)
            self.assertEqual(c.execute('SELECT COUNT(*) FROM training_attendance').fetchone()[0],0)
            self.assertEqual(c.execute('SELECT COUNT(*) FROM ledger').fetchone()[0],0)
            self.assertEqual(c.execute('SELECT COUNT(*) FROM records').fetchone()[0],1)

    def test_diary_respects_cancellation_private_questions_and_local_date(self):
        import datetime as dt
        from companion_weekly import TZ
        from companion_art import daily_diary, diary_intent
        when=dt.datetime(2027,3,9,22,tzinfo=TZ)
        room=ChatQueue(m.DATA)
        watcher=ClubNotices(room,m.db,lambda:True)
        pub=MomentPublisher(room,m.db,m.now)
        with m.db() as c:
            c.execute("INSERT INTO training_sessions(title,starts_at,ends_at,status,created_by,created_at) VALUES(?,?,?,'cancelled',?,?)",
                      ('逆足',when.replace(hour=19).isoformat(),when.replace(hour=20).isoformat(),self.ids['admin'],when.isoformat()))
        watcher.observe(when);watcher.observe(when+dt.timedelta(minutes=1))
        self.assertFalse(pub.one())
        self.assertIsNone(diary_intent('帮我安排今天练什么'))
        self.assertIsNone(diary_intent('把我的训练日记发到动态'))
        self.assertNotEqual(diary_intent('说说你今天练了啥，先别发动态'),'publish')
        with room.connection() as c:
            before=daily_diary(c,'2027-03-09','接高球')
            self.assertEqual(daily_diary(c,'2027-03-09','放松')['caption'],before['caption'])
        with patch('companion_queue.time.time',return_value=when.replace(hour=23,minute=59).timestamp()):
            rid=room.post(self.ids['alice'],'alice','before-midnight','@影帝 今天练了啥，发条动态吧')
        next_day=when+dt.timedelta(days=1)
        with patch('companion_queue.time.time',return_value=next_day.replace(hour=0,minute=1).timestamp()):
            self.assertTrue(pub.one())
            new=room.post(self.ids['alice'],'alice','after-midnight','@影帝 你今天练了什么')
            self.assertNotEqual(room.feed(new)['messages'][0]['body'],before['caption'])
        self.assertEqual(room.feed(rid)['messages'][0]['body'],before['caption'])
        # A Sunday-night practice can finish in the next Shanghai training week.
        sunday=dt.datetime(2027,3,14,23,30,tzinfo=TZ)
        monday=sunday+dt.timedelta(minutes=45)
        with m.db() as c:
            c.execute('INSERT INTO training_sessions(title,starts_at,ends_at,created_by,created_at) VALUES(?,?,?,?,?)',
                      ('绕桩变向',sunday.isoformat(),monday.isoformat(),self.ids['admin'],sunday.isoformat()))
        watcher.observe(sunday);self.assertFalse(pub.one())
        watcher.observe(monday);self.assertTrue(pub.one())
        with m.db() as c:
            result=c.execute("SELECT artwork FROM companion_moments WHERE origin='diary/2027-03-15'").fetchone()
            self.assertEqual(result[0],'cone-slalom')

    def test_companion_under_new_post_survives_peer_interaction_and_can_be_removed(self):
        with patch.object(companion, 'provider_ready', return_value=False):
            self.submit(self.alice, free=True, note='练了十次点球')
            rid = self.latest()
            self.submit(self.alice, note='又练了十次点球')
        quip = '门将同意你发这条了吗？'
        for viewer in (self.alice, self.bob):
            page = viewer.get('/moments').get_data(as_text=True)
            self.assertEqual(page.count(quip), 1)
            self.assertIn('球你来罚，点我来骗。', page)
        ajax = self.bob.post(f'/moments/{rid}/comment', data={'csrf':'token', 'content':'我来守！'},
                             headers={'X-Requested-With':'fetch'}).get_json()['html']
        self.assertEqual(ajax.count(quip), 1)
        self.assertIn('我来守！', ajax)
        self.assertEqual(self.post(self.bob, f'/moments/{rid}/companion-comment/remove').status_code, 403)
        self.assertEqual(self.post(self.alice, f'/moments/{rid}/companion-comment/remove').status_code, 302)
        self.assertNotIn(quip, self.bob.get('/moments').get_data(as_text=True))
        with m.db() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM moment_companion').fetchone()[0], 2)
            self.assertFalse(db.execute('SELECT 1 FROM moment_companion WHERE record_id=?', (self.old_id,)).fetchone())
            self.assertFalse(db.execute('SELECT 1 FROM users WHERE name=?', (companion.AGENT,)).fetchone())

    def test_queued_comment_uses_public_context_once_and_updates_the_open_feed(self):
        with patch.object(companion, 'provider_ready', return_value=True):
            self.submit(self.alice, note='今天射门全打在横梁')
        rid = self.latest()
        status = f'/moments/companion-comments?id={rid}'
        self.assertIn(f'data-pending-quip="{rid}"', self.bob.get('/moments').get_data(as_text=True))
        self.assertEqual(self.bob.get(status).get_json(), {str(rid):None})
        self.assertEqual(m.app.test_client().get(status).status_code, 302)
        inputs = []
        def reply(messages):
            inputs.append(json.loads(messages[-1]['content']))
            return '横梁说工伤单找谁签？'
        worker = companion.MomentCommenter(m.db, m.now, reply)
        self.assertTrue(worker.one())
        self.assertFalse(worker.one())
        self.assertEqual(inputs, [{'sport':'跑步', 'title':'跑步任务', 'minutes':42, 'note':'今天射门全打在横梁'}])
        self.assertIn('横梁说工伤单找谁签？', self.bob.get(status).get_json()[str(rid)])
        self.assertNotIn('移除', self.bob.get(status).get_json()[str(rid)])
        self.assertIn('移除', self.alice.get(status).get_json()[str(rid)])
        self.assertEqual(self.bob.get('/moments').get_data(as_text=True).count('横梁说工伤单找谁签？'), 1)
        self.post(self.admin, f'/moments/{rid}/hide')
        self.assertEqual(self.bob.get(status).get_json(), {})

    def test_short_banter_fallback_recovery_and_injury(self):
        with patch.object(companion, 'provider_ready', return_value=True):
            self.submit(self.alice, note='练深蹲')
            self.submit(self.alice, note='脚踝疼，提前下场')
            self.submit(self.alice, free=True, note='对墙传球')
            interrupted = self.latest()
        with m.db() as db:
            db.execute("UPDATE moment_companion SET state='working' WHERE record_id=?", (interrupted,))
        worker = companion.MomentCommenter(m.db, m.now, lambda _: '复盘如下。'+'非常精彩'*20)
        worker.recover()
        self.assertTrue(worker.one())
        self.assertFalse(worker.one())
        page = self.bob.get('/moments').get_data(as_text=True)
        self.assertIn('明天楼梯摆低位防守。', page)
        self.assertIn('这轮我替你占个替补席。', page)
        self.assertIn('这墙一脚出球，谁签的？', page)
        self.assertNotIn('非常精彩', page)

    def test_hidden_or_removed_before_provider_returns_stays_gone(self):
        with patch.object(companion, 'provider_ready', return_value=True):
            self.submit(self.alice, note='练远射')
        rid = self.latest()
        def hide_while_working(_):
            self.post(self.alice, f'/moments/{rid}/hide')
            return '球网替你打卡。'
        self.assertTrue(companion.MomentCommenter(m.db, m.now, hide_while_working).one())
        with m.db() as db:
            stored = db.execute('SELECT state,content FROM moment_companion WHERE record_id=?',(rid,)).fetchone()
            self.assertEqual(tuple(stored), ('removed', None))

    def test_group_receipt_is_bound_to_the_member_and_training_is_saved_once(self):
        ticket = m.group_training_signer().dumps([self.ids['alice'], 'group-source'])
        def submit(client):
            return client.post('/free', data={'csrf':'token', 'moments_notice':'1', 'sport':'点球', 'minutes':'25',
                'effort':'5', 'group_ticket':ticket, 'confirm':'1', 'note':'练了十次点球', 'image':(self.image(), 'practice.png')})
        with patch('image_forensics.inspect_upload', return_value=(0, '')):
            self.assertEqual(submit(self.bob).status_code, 403)
            self.assertEqual(submit(self.alice).status_code, 302)
            self.assertEqual(submit(self.alice).status_code, 302)
        with m.db() as db:
            for table in ('group_training_receipts', 'moment_posts', 'moment_companion'):
                self.assertEqual(db.execute('SELECT COUNT(*) FROM '+table).fetchone()[0], 1, table)
        self.assertEqual(len(list((m.DATA/'uploads').iterdir())), 1)

    def test_like_and_comment_reply_with_json_for_async_forms(self):
        self.assertEqual(self.submit(self.alice).status_code,302)
        rid=self.latest();url='/moments/%s/like'%rid
        response=self.bob.post(url,data={'csrf':'token'},headers={'X-Requested-With':'fetch'})
        self.assertEqual(response.status_code,200)
        payload=response.get_json();self.assertTrue(payload['liked']);self.assertEqual(payload['label'],'♥ 取消')
        self.assertIn('bob',payload['html']);self.assertIn('moment-interactions',payload['html'])
        response=self.bob.post('/moments/%s/comment'%rid,data={'csrf':'token','content':'异步评论'},headers={'X-Requested-With':'fetch'})
        payload=response.get_json();self.assertEqual(response.status_code,200)
        self.assertIn('异步评论',payload['html'])
        self.assertIn('/moments/%s/comment/'%rid,payload['html'])
        response=self.bob.post(url,data={'csrf':'token'},headers={'X-Requested-With':'fetch'})
        self.assertFalse(response.get_json()['liked']);self.assertEqual(response.get_json()['label'],'♡ 赞')
        page=self.bob.get('/moments').get_data(as_text=True)
        self.assertIn('data-remote="comment"',page);self.assertIn('异步评论',page)

    def test_reply_to_a_reply_on_training_and_art_moments(self):
        self.submit(self.alice)
        training=str(self.latest())
        art_id,_=MomentPublisher(ChatQueue(m.DATA),m.db,m.now).publish('test/replies','横梁挂号')
        headers={'X-Requested-With':'fetch'}
        def comment(client,rid,body,target=''):
            return client.post(f'/moments/{rid}/comment',headers=headers,
                               data={'csrf':'token','content':body,'reply_to':target})
        for rid in (training,f'art-{art_id}'):
            with self.subTest(post=rid):
                first=comment(self.bob,rid,'我带球').get_json()['comment_id']
                second=comment(self.alice,rid,'几点集合？',first).get_json()['comment_id']
                last=comment(self.bob,rid,'六点',second).get_json()
                self.assertIn('<strong>alice</strong> 回复 <strong>bob</strong>：几点集合？',last['html'])
                self.assertIn('<strong>bob</strong> 回复 <strong>alice</strong>：六点',self.alice.get('/moments').text)
                self.post(self.bob,f'/moments/{rid}/comment/{first}/delete')
                self.assertEqual(comment(self.alice,rid,'旧草稿',first).status_code,409)
                self.assertIn('几点集合？',self.bob.get('/moments/'+rid).text)
        actor=comment(self.bob,training,'我记下了','actor')
        self.assertIn('回复 <strong>禁区影帝</strong>',actor.get_json()['html'])
        self.assertEqual(comment(self.bob,f'art-{art_id}','错的目标','actor').status_code,409)
        self.submit(self.alice,free=True)
        self.assertEqual(comment(self.bob,self.latest(),'另一条动态',second).status_code,409)

    def test_new_submissions_shared_old_records_private_and_image_rules(self):
        self.assertEqual(m.app.test_client().get('/moments').status_code,302)
        self.assertEqual(self.bob.get('/moments/%s/image'%self.old_id).status_code,404)
        self.assertNotIn('历史私有',self.bob.get('/moments').get_data(as_text=True))
        self.assertIn('所有登录队员可见',self.alice.get('/submit/'+str(self.tid)).get_data(as_text=True))
        self.assertEqual(self.submit(self.alice,note='<script>坏内容</script>').status_code,302)
        rid=self.latest();body=self.bob.get('/moments').get_data(as_text=True)
        self.assertIn('跑步任务',body);self.assertIn('&lt;script&gt;',body);self.assertNotIn('<script>坏内容</script>',body)
        self.assertEqual(self.bob.get('/moments/%s/image?thumb=1'%rid).status_code,200)
        self.assertIn('no-store',self.bob.get('/moments/%s/image?thumb=1'%rid).headers['Cache-Control'])
        self.assertEqual(self.bob.get('/image/%s'%rid).status_code,403)
        self.assertEqual(m.app.test_client().get('/moments/%s/image'%rid).status_code,302)
        self.assertEqual(self.submit(self.alice,free=True).status_code,302)
        self.assertIn('自主训练',self.bob.get('/moments').get_data(as_text=True))
        with m.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM moment_posts').fetchone()[0],2)
            self.assertEqual(c.execute('SELECT status FROM records WHERE id=?',(rid,)).fetchone()[0],'pending')

    def test_likes_comments_hide_and_authorization(self):
        self.submit(self.alice);rid=self.latest()
        self.assertEqual(self.bob.post(f'/moments/{rid}/like').status_code,400)
        self.assertEqual(self.post(self.bob,f'/moments/{rid}/like').status_code,302)
        self.assertIn('bob',self.alice.get('/moments').get_data(as_text=True))
        with m.db() as c:self.assertEqual(c.execute('SELECT count(*) FROM moment_likes').fetchone()[0],1)
        self.post(self.bob,f'/moments/{rid}/like')
        with m.db() as c:self.assertEqual(c.execute('SELECT count(*) FROM moment_likes').fetchone()[0],0)
        self.post(self.bob,f'/moments/{rid}/comment',content='加油 <b>队友</b>')
        self.assertIn('&lt;b&gt;队友&lt;/b&gt;',self.alice.get('/moments').get_data(as_text=True))
        with m.db() as c:cid=c.execute('SELECT id FROM moment_comments').fetchone()[0]
        self.assertEqual(self.post(self.alice,f'/moments/{rid}/comment/{cid}/delete').status_code,403)
        self.assertEqual(self.post(self.bob,f'/moments/{rid}/comment/{cid}/delete').status_code,302)
        self.assertEqual(self.post(self.bob,f'/moments/{rid}/hide').status_code,403)
        self.assertEqual(self.post(self.alice,f'/moments/{rid}/hide').status_code,302)
        self.assertEqual(self.bob.get(f'/moments/{rid}/image').status_code,404)
        self.assertEqual(self.alice.get(f'/image/{rid}').status_code,200)
        self.assertEqual(self.post(self.bob,f'/moments/{rid}/comment',content='隐藏后').status_code,404)
        with m.db() as c:self.assertIsNotNone(c.execute('SELECT id FROM records WHERE id=?',(rid,)).fetchone())

    def test_feed_pagination_and_invalid_cursor(self):
        with m.db() as c:
            for i in range(22):
                r=c.execute("INSERT INTO records(user_id,task_id,sport,minutes,effort,note,image,created) VALUES(?,?,?,?,?,?,?,?)",(self.ids['alice'],self.tid,'跑步',10,5,'条目'+str(i),'none.jpg',m.now()))
                c.execute('INSERT INTO moment_posts(record_id) VALUES(?)',(r.lastrowid,))
        first=self.bob.get('/moments').get_data(as_text=True)
        self.assertIn('查看更早的动态',first);self.assertNotIn('条目0',first)
        with m.db() as c:cursor=c.execute('SELECT record_id FROM moment_posts ORDER BY record_id DESC LIMIT 1 OFFSET 19').fetchone()[0]
        older=self.bob.get('/moments?before='+str(cursor)).get_data(as_text=True)
        self.assertIn('条目0',older);self.assertNotIn('条目21',older)
        self.assertEqual(self.bob.get('/moments?before='+'9'*5000).status_code,400)

    def test_record_and_post_are_committed_together(self):
        with m.db() as c: before=c.execute('SELECT count(*) FROM records').fetchone()[0]
        previous=m.app.testing
        m.app.testing=True
        try:
            with patch('moments.record_post',side_effect=RuntimeError('test failure')):
                with self.assertRaises(RuntimeError):self.submit(self.alice)
        finally:
            m.app.testing=previous
        with m.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM records').fetchone()[0],before)
            self.assertEqual(c.execute('SELECT count(*) FROM moment_posts').fetchone()[0],0)

    def test_old_submission_page_cannot_accidentally_share(self):
        with m.db() as c: before=c.execute('SELECT count(*) FROM records').fetchone()[0]
        for path in ('/submit/'+str(self.tid),'/free'):
            response=self.alice.post(path,data={'csrf':'token','sport':'跑步','minutes':'10','effort':'5','image':(self.image(),'run.png')},follow_redirects=True)
            self.assertIn('提交页面已更新',response.get_data(as_text=True))
        with m.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM records').fetchone()[0],before)
            self.assertEqual(c.execute('SELECT count(*) FROM moment_posts').fetchone()[0],0)

    def test_admin_moderation_and_invalid_comments(self):
        self.submit(self.alice);rid=self.latest()
        self.post(self.bob,f'/moments/{rid}/comment',content=' ')
        self.post(self.bob,f'/moments/{rid}/comment',content='字'*301)
        with m.db() as c:self.assertEqual(c.execute('SELECT count(*) FROM moment_comments').fetchone()[0],0)
        self.post(self.bob,f'/moments/{rid}/comment',content='加油')
        with m.db() as c:cid=c.execute('SELECT id FROM moment_comments').fetchone()[0]
        self.assertEqual(self.post(self.admin,f'/moments/{rid}/comment/{cid}/delete').status_code,302)
        self.assertEqual(self.post(self.admin,f'/moments/{rid}/hide').status_code,302)
        self.assertEqual(self.bob.get(f'/moments/{rid}/image').status_code,404)

    def test_reverse_proxy_prefix_in_feed_urls(self):
        self.submit(self.alice);rid=self.latest()
        original=m.app.wsgi_app
        try:
            m.app.wsgi_app=ProxyFix(original,x_for=1,x_proto=1,x_host=1,x_prefix=1)
            body=self.bob.get('/moments',headers={'X-Forwarded-Prefix':'/football','X-Forwarded-Proto':'https','X-Forwarded-Host':'example.test'}).get_data(as_text=True)
            self.assertIn('/football/moments/%s/image' % rid,body)
            self.assertIn('/football/moments/%s/like' % rid,body)
        finally:
            m.app.wsgi_app=original

    def test_feed_likes_and_comments_use_nicknames(self):
        with m.db() as c:
            c.execute('UPDATE users SET real_name=? WHERE id=?',('真实姓名甲',self.ids['alice']))
            c.execute('UPDATE users SET real_name=? WHERE id=?',('真实姓名乙',self.ids['bob']))
        self.submit(self.alice);rid=self.latest()
        self.post(self.bob,f'/moments/{rid}/like')
        self.post(self.bob,f'/moments/{rid}/comment',content='训练加油')
        body=self.alice.get('/moments').get_data(as_text=True)
        self.assertIn('alice',body);self.assertIn('bob',body)
        self.assertNotIn('真实姓名甲',body);self.assertNotIn('真实姓名乙',body)
        self.assertNotIn('一起训练，一起留下记录',body)


if __name__=='__main__':unittest.main()
