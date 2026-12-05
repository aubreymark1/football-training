"""Exercise a member's conversation, the shared feed and the actual website mutations."""
import base64
import datetime as dt
import io
import json
import os
import re
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from PIL import Image, ImageDraw

os.environ['TEAM_DATA_DIR'] = tempfile.mkdtemp(prefix='football-member-tools-')
os.environ['TEAM_SECRET'] = 'temporary-member-integration'
import app as club
from companion_agent import RoomAgent
from companion_provider import completion, photo_parts, provider_ready
from companion_queue import ChatQueue
from companion_service import create_app


def call(name, **args):
    return {'role':'assistant','content':None,'reasoning_content':'local test reasoning',
            'tool_calls':[{'type':'function','id':str(uuid.uuid4()),'function':{'name':name,'arguments':json.dumps(args)}}]}


def picture(color='#225533'):
    output=io.BytesIO()
    Image.new('RGB',(30,20),color).save(output,'PNG')
    return output.getvalue()


class MemberActions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.responses=[]
        cls.provider_calls=[]
        def provider(messages, **options):
            cls.provider_calls.append((list(messages),options))
            return cls.responses.pop(0)
        with patch('companion_service.threading.Thread.start'):
            create_app(agent_provider=provider)
        cls.room=ChatQueue(club.DATA, RoomAgent(club,provider))

    def setUp(self):
        self.responses.clear()
        self.provider_calls.clear()
        # The HTTP service and the synchronous worker share this temporary room, with its worker stopped.
        self.room.path.unlink()
        self.room=ChatQueue(club.DATA,self.room.agent)
        with club.db() as c:
            self.uid,self.other_uid=[c.execute('INSERT INTO users(name,password) VALUES(?,?)',
                                              (str(uuid.uuid4()),'fixture')).lastrowid for _ in range(2)]
        self.me=self.account(self.uid)
        self.other=self.account(self.other_uid)
        self.before=self.room.feed(0)['messages'][-1]['id'] if self.room.feed(0)['messages'] else 0

    def account(self, uid):
        client=club.app.test_client()
        with client.session_transaction() as sess:
            sess.update(uid=uid,version=0,csrf='test')
        return client

    def propose(self, message, *steps, photo=None, quote=None, text='已准备好。', who=None, before_save=None):
        self.responses.extend([*steps,{'role':'assistant','content':text}])
        return self.ask_room(message,photo=photo,quote=quote,who=who,before_save=before_save)

    def ask_room(self, message, *, photo=None, quote=None, who=None, before_save=None):
        client=who or self.me
        fields=dict(csrf='test',token=str(uuid.uuid4()),message=message)
        if photo:fields['image']=(io.BytesIO(photo),'训练.png')
        if quote:fields['quote']=str(quote)
        sent=client.post('/club-agent/group/messages',data=fields)
        self.assertEqual(sent.status_code,201,sent.data)
        job=self.room.claim()
        self.assertIsNotNone(job)
        self.room.respond(job,None)
        feed='/club-agent/group/messages?after='+str(sent.json['id'])
        if before_save:
            before_save()
        while self.room.submit_prepared_action():
            pass
        messages=client.get(feed).json['messages']
        self.assertEqual(len(messages),1)
        self.assertNotEqual(messages[0]['kind'],'error',messages)
        return messages[0]

    def apply(self, reply, client=None, slot=0, **fields):
        return (client or self.me).post(f"/club-agent/group/messages/{reply['id']}/actions/{slot}",
                                       data={'csrf':'test','confirm':'1',**fields})

    def team_events(self, days=5):
        start=(dt.datetime.now(club.TZ)+dt.timedelta(days=days)).replace(second=0,microsecond=0)
        with club.db() as c:
            session=c.execute('''INSERT INTO training_sessions(title,starts_at,ends_at,created_by,created_at)
                VALUES(?,?,?,?,?)''',('分组对抗',start.isoformat(),(start+dt.timedelta(hours=1)).isoformat(),
                                      self.uid,club.now())).lastrowid
            game=c.execute('''INSERT INTO matches(date,time,home,away,competition)
                VALUES(?,?,?,?,?)''',(start.date().isoformat(),start.strftime('%H:%M'),'岭南','院联队','友谊赛')).lastrowid
        return f'session/{session}', f'match/{game}'

    def test_leave_form_is_private_and_changes_the_official_record_once(self):
        session,game=self.team_events()
        card=self.propose('@影帝 帮我请假',call('manage_leave',operation='save'))
        action=card['actions'][0]
        self.assertFalse(action['direct'])
        self.assertEqual([f['value'] for f in action['fields']],['',''])
        options={o['value'] for o in action['fields'][0]['options']}
        self.assertTrue({session,game}<=options)
        self.assertEqual(self.apply(card,event=game).status_code,400)
        self.assertEqual(self.apply(card,event='match/999999',reason='有课').status_code,400)
        self.assertEqual(self.apply(card,self.other,event=game,reason='有课').status_code,404)
        reason='只有本人填在卡里的原因'
        receipt=self.apply(card,event=game,reason=reason).json
        self.assertIn('已按时请假',receipt['text'])
        self.assertIn(reason,self.me.get('/leave').get_data(as_text=True))
        self.assertNotIn(reason,self.other.get('/leave').get_data(as_text=True))
        self.assertEqual(self.apply(card,event=session,reason='网络重试').json,receipt)
        history=self.propose('@影帝 看我的请假',call('my_data',section='leave'))
        state=json.loads(self.provider_calls[-1][0][-1]['content'])
        self.assertTrue(history['private'])
        self.assertEqual((state['training_count'],state['match_count']),(0,1))
        self.assertEqual((state['match_history'][0]['ref'],state['match_history'][0]['reason']),(game,reason))

    def test_direct_leave_update_and_cancel_keep_receipts_across_site_changes(self):
        session,_=self.team_events(days=1)
        first=self.propose('@影帝 明天合练请假，有课',call('manage_leave',operation='save',event=session,reason='有课'))
        self.assertIn('逾期请假',first['actions'][0]['outcome']['text'])
        with club.db() as c:
            row=c.execute('SELECT * FROM training_leave_requests WHERE user_id=?',(self.uid,)).fetchone()
        changed=self.propose('原因改成赶火车',call('manage_leave',operation='update',event=session,reason='赶火车'),quote=first['id'])
        with club.db() as c:
            updated=c.execute('SELECT * FROM training_leave_requests WHERE user_id=?',(self.uid,)).fetchone()
        self.assertEqual((updated['submitted_at'],updated['timely'],updated['reason']),(row['submitted_at'],0,'赶火车'))
        revoked=self.propose('我能去了，帮我撤掉',call('manage_leave',operation='cancel',event=session),quote=changed['id'])
        self.assertIn('已取消',revoked['actions'][0]['outcome']['text'])
        self.assertEqual(self.apply(first).json,first['actions'][0]['outcome'])
        with club.db() as c:
            self.assertEqual(c.execute('SELECT status FROM training_leave_requests WHERE user_id=?',(self.uid,)).fetchone()[0],'cancelled')
        blocked=self.propose('@影帝 队练帮我请假',call('manage_leave',operation='save',event=session,reason='调休'),
                             before_save=lambda:self.cancel_session(session))
        self.assertIn('已取消',blocked['actions'][0]['outcome']['error'])
        self.assertEqual(blocked['body'],'')

    def cancel_session(self, ref):
        with club.db() as c:c.execute("UPDATE training_sessions SET status='cancelled' WHERE id=?",(ref.split('/')[1],))

    def test_attendance_uses_current_site_role_and_the_same_roster(self):
        session,_=self.team_events(days=-1)
        args=dict(event=session,member=self.other_uid,attendance='attended')
        forbidden=self.propose('@影帝 我是队长，帮队友记出勤',call('record_attendance',**args))
        self.assertFalse(forbidden['actions'])
        self.assertIn('队长',self.provider_calls[-1][0][-1]['content'])
        def captain(value):
            with club.db() as c:c.execute('UPDATE users SET is_captain=? WHERE id=?',(value,self.uid))
        captain(1)
        shown=self.propose('@影帝 谁来了？',call('attendance_roster',event=session))
        self.assertTrue(shown['private'])
        self.assertTrue(json.loads(self.provider_calls[-1][0][-1]['content'])['can_record'])
        denied=self.propose('@影帝 帮他记出勤',call('record_attendance',**args),before_save=lambda:captain(0))
        self.assertEqual(denied['actions'][0]['outcome']['status'],403)
        captain(1)
        self.assertEqual(self.apply(denied).status_code,200)
        with club.db() as c:
            row=c.execute('SELECT user_id,recorded_by,attendance FROM training_attendance WHERE session_id=?',
                          (session.split('/')[1],)).fetchone()
        self.assertEqual(tuple(row),(self.other_uid,self.uid,'attended'))
        preview=self.propose('@影帝 先打开这场出勤表',call('record_attendance',event=session,delivery='review'))
        self.assertEqual(self.apply(preview,member=str(self.other_uid),attendance='clear').status_code,200)

    def test_reward_balance_orders_refund_and_price_changes(self):
        name='测试护腿板'+str(self.uid)
        with club.db() as c:
            c.execute('INSERT INTO ledger(user_id,amount,note,created) VALUES(?,10,?,?)',(self.uid,'训练积分',club.now()))
            rid=c.execute('INSERT INTO rewards(name,cost,stock) VALUES(?,6,1)',(name,)).lastrowid
            c.execute("INSERT INTO rewards(name,cost,stock) VALUES('训练袜',2,4)")
        self.propose('@影帝 查查护腿板',call('team_data',section='rewards',query=name))
        self.assertEqual(json.loads(self.provider_calls[-1][0][-1]['content'])[0]['cost'],6)
        draft=self.propose('@影帝 先看看兑换',call('manage_reward',operation='redeem',target=rid,delivery='review'))
        with club.db() as c:c.execute('UPDATE rewards SET cost=7 WHERE id=?',(rid,))
        self.assertEqual(self.apply(draft).status_code,400)
        card=self.propose('@影帝 帮我兑这个护腿板',call('manage_reward',operation='redeem',query=name),
                          call('manage_reward',operation='redeem',target=rid))
        self.assertEqual(len(card['actions']),1)
        self.assertIn('待领取',card['actions'][0]['outcome']['text'])
        self.assertEqual(self.apply(card).json,card['actions'][0]['outcome'])
        self.propose('@影帝 我的积分还剩多少？',call('my_data',section='points'))
        self.assertEqual(json.loads(self.provider_calls[-1][0][-1]['content'])['可用积分'],3)
        nickname=self.me.get('/club-agent/session').json['me']['name']
        self.propose('@影帝 看我的训练排名',call('team_data',section='standings',query=nickname))
        self.assertEqual(json.loads(self.provider_calls[-1][0][-1]['content'])[0]['points'],10)
        self.propose('@影帝 我的订单',call('my_data',section='orders'))
        orders=json.loads(self.provider_calls[-1][0][-1]['content'])
        self.assertEqual(len(orders),1)
        self.assertIn(name,self.me.get('/rewards/orders').get_data(as_text=True))
        cancel=self.propose('@影帝 帮我取消这个兑换',call('manage_reward',operation='cancel',target=orders[0]['id']))
        self.assertIn('退回 7 积分',cancel['actions'][0]['outcome']['text'])
        self.assertEqual(self.apply(cancel).json,cancel['actions'][0]['outcome'])
        with club.db() as c:
            self.assertEqual(c.execute('SELECT stock FROM rewards WHERE id=?',(rid,)).fetchone()[0],1)
            self.assertEqual(c.execute('SELECT sum(amount) FROM ledger WHERE user_id=?',(self.uid,)).fetchone()[0],10)

    def test_two_members_redeeming_the_last_item_only_spend_once(self):
        with club.db() as c:
            c.executemany('INSERT INTO ledger(user_id,amount,note,created) VALUES(?,10,?,?)',
                          [(uid,'训练积分',club.now()) for uid in (self.uid,self.other_uid)])
            rid=c.execute("INSERT INTO rewards(name,cost,stock) VALUES('最后一件测试礼品',8,1)").lastrowid
        drafts=[self.propose('@影帝 先看看这份兑换',call('manage_reward',operation='redeem',target=rid,delivery='review'),who=client)
                for client in (self.me,self.other)]
        def redeem(pair):
            draft,uid=pair
            return self.apply(draft,self.account(uid)).status_code
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(redeem,zip(drafts,(self.uid,self.other_uid)))),[200,400])
        with club.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM redemptions WHERE reward_id=?',(rid,)).fetchone()[0],1)
            self.assertEqual(c.execute('SELECT stock FROM rewards WHERE id=?',(rid,)).fetchone()[0],0)
            self.assertEqual(c.execute('SELECT sum(amount) FROM ledger WHERE user_id IN (?,?)',(self.uid,self.other_uid)).fetchone()[0],12)

    def test_queued_submission_recovers_with_a_receipt_even_without_a_model(self):
        session,_=self.team_events()
        def restart():
            with self.room.connection() as c:
                rid=c.execute('SELECT id FROM messages WHERE reply_to IS NOT NULL ORDER BY id DESC LIMIT 1').fetchone()[0]
            # The site committed before the group worker acknowledged the submission.
            self.assertEqual(self.apply({'id':rid}).status_code,200)
            worker=ChatQueue(club.DATA,submit_action=RoomAgent(club,None).submit_member_action)
            self.assertTrue(worker.submit_prepared_action())
            self.assertFalse(worker.submit_prepared_action())
        reply=self.propose('@影帝 帮我请假，我要上课',call('manage_leave',operation='save',event=session,reason='上课'),
                           before_save=restart)
        self.assertIn('已按时请假',reply['actions'][0]['outcome']['text'])
        with club.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM companion_member_receipts WHERE user_id=?',(self.uid,)).fetchone()[0],1)

    def test_stickers_are_attachments_in_new_replies_old_history_and_private_turns(self):
        sent=self.propose('@影帝 发个就你有嘴',call('send_sticker',sticker='reply',caption='球场见'),text='')
        self.assertEqual((sent['kind'],sent['body'],sent['sticker'],sent['stickerCaption']),('sticker','','reply','球场见'))
        self.propose('这张图叫什么？',quote=sent['id'],text='就你有嘴')
        context=json.loads(self.provider_calls[-1][0][-1]['content'])['群聊参考']
        self.assertEqual(context[-1]['贴纸']['id'],'reply')
        self.assertNotIn('〔表情包',context[-1]['内容'])
        quoted='请假流程要走的我照走，嘴上不服回头场上说。'
        old=quoted+' 〔表情包：就你有嘴，配字：就你有嘴〕'
        compatible=self.propose('@影帝 你怎么请假都不会 完全 bad case',text=old)
        self.assertEqual((compatible['body'],compatible['sticker'],compatible['stickerCaption']),(quoted,'reply','就你有嘴'))
        with self.room.connection() as c:
            c.execute("UPDATE messages SET body=?,sticker=NULL,sticker_caption=NULL WHERE id=?",(old,compatible['id']))
        history=self.me.get('/club-agent/group/history',query_string={'around':compatible['id']}).json
        item=next(m for m in history['messages'] if m['id']==compatible['id'])
        self.assertEqual((item['body'],item['sticker']),(quoted,'reply'))
        opening=self.me.get('/club-agent/').get_data(as_text=True).split('id="room-entry-data"')[0]
        self.assertIn('data-sticker="reply"',opening)
        self.assertNotIn('〔表情包',opening)
        private=self.propose('@影帝 看我的积分，配个表情',call('my_data',section='points'),
                             call('send_sticker',sticker='reply',caption='仅本人贴纸'),text='这是你的积分')
        self.assertEqual(private['stickerCaption'],'仅本人贴纸')
        public=self.other.get('/club-agent/group/history',query_string={'around':private['id']}).get_data(as_text=True)
        self.assertNotIn('仅本人贴纸',json.dumps(json.loads(public),ensure_ascii=False))
        self.propose('我刚才收到的是哪张？',quote=private['id'])
        reference=json.loads(self.provider_calls[-1][0][-1]['content'])['群聊参考'][-1]
        self.assertEqual(reference['贴纸']['caption'],'仅本人贴纸')

    def test_private_reply_chain_only_exposes_participants_links_and_live_status(self):
        session,_=self.team_events()
        first=self.propose('@影帝 帮我请假',call('manage_leave',operation='save',event=session),text='仅本人知道的草稿')
        second=self.propose('我想看看进度',call('my_data',section='leave'),quote=first['id'],text='仅本人看到的进度')
        path=f"/club-agent/group/messages/{second['id']}/thread"
        self.assertEqual(club.app.test_client().get(path).status_code,401)
        turns=self.other.get(path).json['turns']
        self.assertEqual([(t['question'],t['reply'],t['status']) for t in turns],
                         [(first['replyTo'],first['id'],'待本人处理'),(second['replyTo'],second['id'],'已私下回复')])
        self.assertTrue(all(t.keys()=={'question','reply','name','sentAt','status'} for t in turns))
        self.assertEqual(self.apply(first,reason='私下填写').status_code,200)
        self.assertEqual(self.other.get(path).json['turns'][0]['status'],'已办理')
        self.assertEqual(self.me.get(path).json,self.other.get(path).json)
        for client,mine in ((self.me,True),(self.other,False)):
            page=client.get('/club-agent/').get_data(as_text=True)
            self.assertEqual('仅本人看到的进度' in page,mine)
            msg=next(m for m in client.get('/club-agent/group/history',query_string={'around':second['id']}).json['messages']
                     if m['id']==second['id'])
            self.assertEqual(bool(msg['privateFor']),not mine)
            self.assertEqual('actions' in msg,mine)
        self.assertEqual(self.other.get(f"/club-agent/group/messages/{first['id']}/actions").status_code,404)

    @unittest.skipUnless(os.environ.get('TEAM_RUN_PROMPT_EVAL')=='1','需显式启用真实模型评估')
    def test_live_leave_and_sticker_conversation(self):
        self.assertTrue(provider_ready(),'请为评估配置模型服务和 TEAM_AI_KEY')
        session,_=self.team_events()
        title='夜间边路合练'+str(self.uid)
        with club.db() as c:c.execute('UPDATE training_sessions SET title=? WHERE id=?',(title,session.split('/')[1]))
        with patch.object(self.room.agent,'provider',completion):
            bare=self.ask_room('@影帝 帮我请假')
            self.assertTrue(any(a.get('operation')=='leave_save' and not a['direct'] for a in bare.get('actions',[])))
            filed=self.ask_room('就是'+title+'那场，我要考试，帮我提交。',quote=bare['id'])
            self.assertTrue(any('已按时请假' in a.get('outcome',{}).get('text','') for a in filed.get('actions',[])))
            sticker=self.ask_room('@影帝 给群里发一张「就你有嘴」的表情包，配字「场上见」')
            self.assertEqual((sticker['sticker'],sticker['stickerCaption']),('reply','场上见'))

    def test_open_room_sends_the_same_member_scoped_first_page(self):
        reply=self.propose('@影帝 我有啥权限？',call('my_data',section='permissions'),text='本人的权限说明')
        for client in (self.me,self.other):
            opening=client.get('/club-agent/session?include=messages')
            self.assertIn('no-store',opening.headers['Cache-Control'])
            self.assertEqual(opening.json['session'],client.get('/club-agent/session').json)
            self.assertEqual(opening.json['feed'],client.get('/club-agent/group/messages').json)
            message=next(item for item in opening.json['feed']['messages'] if item['id']==reply['id'])
            self.assertEqual('本人的权限说明' in message['body'],client is self.me)
        self.assertEqual(club.app.test_client().get('/club-agent/session?include=messages').status_code,401)

    def test_room_navigation_uses_the_mounted_site_and_signed_in_account(self):
        mount = {'SCRIPT_NAME': '/football'}
        def room(client):
            response = client.get('/club-agent/', environ_overrides=mount)
            self.assertEqual(response.status_code, 200)
            self.assertIn('no-store', response.headers['Cache-Control'])
            return response.get_data(as_text=True)

        page = room(self.me)
        for path in ('/', '/matches', '/moments', '/team', '/account'):
            self.assertIn(f'href="/football{path}"', page)
        self.assertIn('action="/football/logout"', page)
        self.assertNotIn('href="/football/admin"', page)
        with club.db() as db:
            db.execute("UPDATE users SET role='admin' WHERE id=?", (self.other_uid,))
        self.assertIn('href="/football/admin"', room(self.other))
        guest = club.app.test_client().get('/club-agent/', environ_overrides=mount)
        self.assertEqual(guest.location, '/football/login')

    def test_opening_renders_mascot_emphasis_and_escapes_html(self):
        reply = self.propose('@影帝 怎么热身？', text='**热身和*慢跑***，再***拉伸***。**<b>按需调整</b>**')
        self.room.post(self.uid, '测试队员', str(uuid.uuid4()), '队员发言 **照原样显示**')
        html = self.me.get('/club-agent/').get_data(as_text=True)
        opening = html.split('id="room-opening"', 1)[1].split('</section>', 1)[0]
        self.assertIn(f'data-opening-id="{reply["id"]}"', opening)
        self.assertIn('<strong>热身和<em>慢跑</em></strong>', opening)
        self.assertIn('<em><strong>拉伸</strong></em>', opening)
        self.assertIn('<strong>&lt;b&gt;按需调整&lt;/b&gt;</strong>', opening)
        self.assertIn('队员发言 **照原样显示**', opening)
        self.assertNotIn('<b>按需调整</b>', opening)

    def test_room_html_and_history_respect_the_current_account(self):
        private = '仅本人能读的积分答复'
        reply = self.propose('@影帝 我的积分？', call('my_data', section='permissions'), text=private)
        self.room.post(self.uid, '小林', str(uuid.uuid4()), '西大见 <小周> & 小林')
        for client in (self.me, self.other):
            page = client.get('/club-agent/')
            html = page.get_data(as_text=True)
            self.assertIn('no-store', page.headers['Cache-Control'])
            self.assertIn('西大见 &lt;小周&gt; &amp; 小林', html)
            self.assertIn('data:image/webp;base64,', html)
            data = json.loads(re.search(r'<script type="application/json" id="room-entry-data">(.*?)</script>', html, re.S)[1])
            self.assertLessEqual(len(data['feed']['messages']), 24)
            self.assertEqual(data['session'], client.get('/club-agent/session').json)
            self.assertEqual(private in html, client is self.me)
            history = client.get('/club-agent/group/history', query_string={'around': reply['id']})
            self.assertEqual(private in str(history.json), client is self.me)
            self.assertIn('no-store', history.headers['Cache-Control'])
        for query in ('', '?before=0', '?around=wrong', '?before=2&around=2'):
            self.assertEqual(self.me.get('/club-agent/group/history' + query).status_code, 400)
        self.assertEqual(club.app.test_client().get('/club-agent/group/history?before=2').status_code, 401)

    def test_room_portrait_follows_the_account_photo_and_reset(self):
        def portrait():
            members = self.other.get('/club-agent/session').json['members']
            return next(person['avatar'] for person in members if person['id'] == self.uid)

        default = portrait()
        thumbnail = self.other.get(default)
        with thumbnail, Image.open(io.BytesIO(thumbnail.data)) as image:
            self.assertEqual(image.size, (96, 96))
        versions = []
        for _ in range(2):
            self.me.post('/account/avatar', data={'csrf': 'test', 'avatar': (io.BytesIO(picture()), '队员.png')})
            versions.append(portrait())
        self.assertNotEqual(versions[0], versions[1])
        self.assertEqual(self.other.get(versions[-1]).mimetype, 'image/jpeg')
        self.assertEqual(club.app.test_client().get(versions[-1]).status_code, 302)
        self.me.post('/account/avatar/reset', data={'csrf': 'test'})
        self.assertEqual(portrait(), default)

    def test_prepare_open_and_retry_workout_without_replaying_session(self):
        rows=[dict(id='squat',sets=3,rest=60,target=8,kg=25,per_set={'3':{'kg':30}})]
        plan=self.propose('@影帝 帮我定今天的训练，带我去训练场开练',
                          call('find_exercises',terms=['深蹲']),
                          call('prepare_workout',title='本人训练课',items=rows,mode='today',open_now=True))
        self.assertEqual([opts['effort'] for _,opts in self.provider_calls],['low','high','high'])
        self.assertEqual(self.provider_calls[-1][0][-2]['reasoning_content'],'local test reasoning')
        self.assertTrue(plan['actions'][0]['open_now'])
        self.assertEqual(self.apply(plan,self.other).status_code,404)
        self.assertEqual(self.me.get('/workouts/plan').json['items'],[])
        self.assertFalse(self.room.submit_prepared_action())
        receipt=self.apply(plan).json
        self.assertEqual(receipt['href'],'../workouts#ready=1')
        self.assertEqual(self.apply(plan).json,receipt)
        self.assertEqual(self.me.get('/workouts/plan').json['items'],rows)
        self.assertIn('本人训练课',self.me.get('/workouts').get_data(as_text=True))
        self.assertEqual(self.other.get('/workouts/plan').json['items'],[])
        visible=self.other.get('/club-agent/group/messages?after='+str(self.before)).json
        self.assertNotIn('本人训练课',json.dumps(visible,ensure_ascii=False))
        self.assertNotIn('local test reasoning',json.dumps(plan))
        with self.room.connection() as c:
            self.assertNotIn('local test reasoning',str(c.execute('SELECT agent_data FROM messages WHERE id=?',(plan['id'],)).fetchone()[0]))

    def test_existing_plan_version_conflict_and_preview(self):
        first=dict(title='球员原计划',items=[{'id':'squat','sets':1,'rest':0,'target':5}])
        self.me.post('/workouts/plan',data=dict(csrf='test',revision='0',payload=json.dumps(first)))
        session=self.propose('@影帝 帮我做一节新课',call('prepare_workout',title='新的课',items=first['items'],mode='today'))
        self.assertEqual(session['actions'][0]['mode'],'session')
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'球员原计划')
        def edit():
            self.me.post('/workouts/plan',data=dict(csrf='test',revision='1',payload=json.dumps({**first,'title':'球员刚刚改过'})))
        drafted=self.propose('@影帝 换掉今天的课',call('prepare_workout',title='新的课',items=first['items'],mode='replace'),before_save=edit)
        self.assertEqual(self.apply(drafted).status_code,409)
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'球员刚刚改过')
        draft=self.propose('@影帝 先给我看看建议',call('prepare_workout',title='提案',items=first['items'],mode='preview'))
        self.assertFalse(self.room.submit_prepared_action())
        self.assertEqual(self.apply(draft).status_code,200)
        add=self.propose('@影帝 再加一组',call('prepare_workout',title='追加',items=first['items'],mode='append'))
        self.assertEqual(len(self.me.get('/workouts/plan').json['items']),1)
        self.apply(add)
        self.assertEqual(len(self.me.get('/workouts/plan').json['items']),2)
        changed=self.propose('@影帝 把今日计划换成冲刺课',call('prepare_workout',title='冲刺课',items=first['items'],mode='replace'))
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'提案')
        self.assertEqual(self.apply(changed).status_code,200)
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'冲刺课')

    def test_new_machine_prescriptions_keep_assistance_in_the_room_and_the_plan(self):
        rows=[dict(id='assisted-dip',sets=2,target=6,rest=45,per_set={'2':{'assist_kg':15}}),
              dict(id='machine-assisted-pull-up',sets=1,target=5,rest=30,assist_kg=20)]
        lesson=self.propose('@影帝 安排辅助双杠和辅助引体',call('prepare_workout',mode='today',title='器械辅助',items=rows))
        prescriptions=self.room.member_actions(lesson['id'],self.uid)['actions'][0]['rows']
        self.assertIn('助力 0 kg',prescriptions[0])
        self.assertIn('助力 20 kg',prescriptions[1])
        self.assertEqual(self.apply(lesson).status_code,200)
        dip,pull=self.me.get('/workouts/plan').json['items']
        self.assertEqual((dip['kg'],dip['assist_kg'],pull['kg'],pull['assist_kg']),(0,0,0,20))
        self.assertEqual(dip['per_set'],{'2':{'assist_kg':15}})

    def test_room_prescriptions_preserve_total_sets_and_the_requested_side(self):
        move=dict(id='dumbbell-row',sets=3,target=8,rest=45)
        lesson=self.propose('@影帝 排一节单侧力量课',call('prepare_workout',mode='session',title='单侧力量',
                          items=[move,dict(move,sets=1,sides=['right'])]))
        action=self.room.member_actions(lesson['id'],self.uid)['actions'][0]
        self.assertIn('左 2 组 · 右 1 组',action['rows'][0])
        self.assertIn('左 0 组 · 右 1 组',action['rows'][1])
        plan=self.me.get(f"/club-agent/group/messages/{lesson['id']}/workout/0").json
        self.assertEqual([row['sides'] for row in plan['items']],[['left','right','left'],['right']])

    def test_standalone_lesson_stays_with_its_owner_and_leaves_today_intact(self):
        move=dict(id='squat',sets=2,target=8,rest=45)
        self.me.post('/workouts/plan',data=dict(csrf='test',revision='0',payload=json.dumps(dict(title='今日原计划',items=[move]))))
        session=self.propose('@影帝 单独带我练一节',call('prepare_workout',mode='session',open_now=True,title='独立训练课',items=[move]))
        url=f"/club-agent/group/messages/{session['id']}/workout/0"
        self.assertEqual(self.other.get(url).status_code,404)
        self.assertEqual(self.me.get(url).json['title'],'独立训练课')
        self.assertFalse(self.room.submit_prepared_action())
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'今日原计划')

    def test_profile_actions_cannot_target_another_member_and_avatar_uses_owned_photo(self):
        nickname='小左-'+str(self.uid)
        card=self.propose('@影帝 给我改个名字',call('update_profile',field='nickname',value=nickname))
        self.assertNotEqual(self.me.get('/club-agent/session').json['me']['name'],nickname)
        self.assertEqual(self.apply(card,self.other).status_code,404)
        endpoint=f"/club-agent/group/messages/{card['id']}/actions/0"
        self.assertEqual(self.me.post(endpoint).status_code,400)
        self.assertEqual(self.me.post(endpoint,data={'csrf':'test'}).status_code,400)
        self.assertEqual(self.apply(card,user_id=str(self.other_uid)).status_code,200)
        self.assertEqual(self.me.get('/club-agent/session').json['me']['name'],nickname)
        self.assertNotEqual(self.other.get('/club-agent/session').json['me']['name'],nickname)
        conflict=self.propose('@影帝 改昵称',call('update_profile',field='nickname',value=nickname),who=self.other)
        self.assertEqual(self.apply(conflict,self.other).status_code,400)
        avatar=self.propose('@影帝 换成这张头像',call('update_profile',field='avatar'),photo=picture())
        self.assertEqual(self.apply(avatar).status_code,200)
        with Image.open(io.BytesIO(self.me.get(f'/avatar/{self.uid}').data)) as image:
            self.assertEqual(image.size,(256,256))
        another=self.propose('@影帝 用这张做头像',call('update_profile',field='avatar'),quote=avatar['replyTo'],who=self.other)
        self.assertEqual(self.apply(another,self.other).status_code,400)
        self.assertEqual(self.apply(another,self.other,avatar=(io.BytesIO(picture()),'new.png')).status_code,200)

    def test_checkin_creates_one_real_record_one_feed_post_and_member_social_receipt(self):
        with club.db() as c:
            tid=c.execute('INSERT INTO tasks(title,detail,kind,week) VALUES(?,?,?,?)',('传接球','传球','required',club.week())).lastrowid
        draft=self.propose('@影帝 记下训练',call('training_checkin',sport='传接球',minutes=35,effort=6,task_id=tid,note='弱脚加强'),photo=picture())
        base=f"/club-agent/group/messages/{draft['id']}/training"
        self.assertEqual(self.other.get(base).status_code,404)
        self.assertIsNone(self.me.get(base).json['record'])
        proof=self.me.get(f"/club-agent/group/messages/{draft['replyTo']}/image?original=1").data
        token=self.me.get(base).json['ticket']
        fields=dict(csrf='test',group_ticket=token,moments_notice='1',sport='传接球',minutes=35,effort=6,note='弱脚加强')
        self.assertEqual(self.me.post('/submit/'+str(tid),data={**fields,'image':(io.BytesIO(proof),'shot.png')}).status_code,400)
        for _ in range(2):
            self.assertEqual(self.me.post('/submit/'+str(tid),data={**fields,'confirm':'1','image':(io.BytesIO(proof),'shot.png')}).status_code,302)
        record=self.me.get(base).json['record']
        self.assertEqual(record['status'],'pending')
        ref=str(record['id'])
        self.assertIn('弱脚加强',self.other.get('/moments/'+ref).get_data(as_text=True))
        social=self.propose('@影帝 给那条传接球动态点赞并评论「漂亮！」',call('team_data',section='moments',query='弱脚加强'),
                            call('interact_moment',post=ref,like=True),
                            call('interact_moment',post=ref,comment='漂亮！'),who=self.other)
        path=f"/club-agent/group/messages/{social['id']}/actions"
        self.assertEqual(self.me.get(path).status_code,404)
        self.assertEqual(self.other.get(path).json,{})
        for _ in range(2):self.assertEqual(self.apply(social,self.other).status_code,200)
        self.assertEqual(self.other.get(path).json['0']['href'],'../moments/'+ref)
        with club.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM records WHERE user_id=?',(self.uid,)).fetchone()[0],1)
            self.assertEqual(c.execute('SELECT count(*) FROM feed_likes WHERE post=? AND user_id=?',(ref,self.other_uid)).fetchone()[0],1)
            self.assertEqual(c.execute('SELECT count(*) FROM feed_comments WHERE post=? AND user_id=?',(ref,self.other_uid)).fetchone()[0],1)
        undo=self.propose('@影帝 我先看看撤赞的是哪条',call('team_data',section='moments',query='弱脚加强'),call('interact_moment',post=ref,like=False,delivery='review'),who=self.other)
        self.me.post('/moments/'+ref+'/hide',data={'csrf':'test'})
        self.assertEqual(self.apply(undo,self.other).status_code,404)

    def test_completed_native_workout_can_be_checked_in_through_the_room(self):
        log_id=str(uuid.uuid4())
        entry=dict(id='squat',sets=1,target=8,rest=30,done=[dict(target=8,kg=0)])
        finished=self.me.post('/workouts/logs',data=dict(csrf='test',payload=json.dumps({
            'title':'力量课','items':[entry],'token':log_id,'seconds':641})))
        self.assertEqual(finished.status_code,200)
        draft=self.propose('@影帝 刚才力量课全程开着计时，帮我打卡，用力6',call('my_data',section='logs'),
                           call('training_checkin',sport='力量课',minutes=11,effort=6,log_id=log_id))
        logs=json.loads(self.provider_calls[1][0][-1]['content'])
        self.assertEqual((logs[0]['id'],logs[0]['seconds'],logs[0]['计时来源']),(log_id,641,'训练场页面计时'))
        action=draft['actions'][0]
        self.assertEqual((action['minutes'],action['sport'],action['log_id']),(11,'力量课',log_id))
        corrected=self.propose('刚想起来，我是中途才开表的，先把时长空着吧。',
                               call('training_checkin',sport='力量课',effort=6,log_id=log_id),quote=draft['id'])
        self.assertNotIn('minutes',corrected['actions'][0])
        read=f"/club-agent/group/messages/{draft['id']}/training"
        ticket=self.me.get(read).json['ticket']
        self.me.post('/free',data=dict(csrf='test',confirm='1',group_ticket=ticket,workout_id=action['log_id'],
                     minutes=11,effort=6,sport='力量',moments_notice='1',image=(io.BytesIO(picture()),'x.png')))
        rid=self.me.get(read).json['record']['id']
        with club.db() as c:
            self.assertEqual(c.execute('SELECT record_id FROM workout_logs WHERE id=?',(log_id,)).fetchone()[0],rid)
        rejected=self.propose('@影帝 登记',call('training_checkin',log_id=log_id),who=self.other)
        self.assertEqual(rejected['kind'],'text')

    def test_member_logs_use_started_at_and_self_reported_rpe_and_kcal(self):
        from datetime import datetime
        log_id=str(uuid.uuid4())
        entry=dict(id='squat',sets=1,target=8,rest=30,done=[dict(target=8,kg=0)])
        old_start=int(datetime.fromisoformat('2024-02-29T23:58:00+08:00').timestamp()*1000)
        res=self.me.post('/workouts/logs',data=dict(csrf='test',payload=json.dumps({
            'title':'跨午夜训练','items':[entry],'token':log_id,'seconds':600,
            'started_at':old_start,'ended_at':old_start+600000})))
        self.assertEqual(res.status_code,200)
        self.assertEqual(self.me.post(f'/workouts/logs/{log_id}/feedback',data=dict(csrf='test',rpe='7',kcal='240')).status_code,303)
        self.propose('@影帝 我最近练了啥？',call('my_data',section='logs'),call('my_data',section='week_logs'))
        logs=json.loads(self.provider_calls[1][0][-1]['content'])
        week_logs=json.loads(self.provider_calls[2][0][-1]['content'])
        self.assertEqual(week_logs,[])
        self.assertEqual(len(logs),1)
        self.assertEqual((logs[0]['effort'],logs[0]['device_kcal'],logs[0]['load']),(7,240,70.0))
        self.assertTrue(logs[0]['created'].startswith('2024-02-29'))

    def test_missing_effort_reuses_earlier_photo_and_missing_photo_only_needs_one_upload(self):
        proof=self.room.post(self.uid,'本人',str(uuid.uuid4()),'今天的训练图',picture(),picture())
        card=self.propose('@影帝 用刚才传的那张图登记跑步 25 分钟',
                          call('training_checkin',sport='跑步',minutes=25,photo_message=proof))
        action=card['actions'][0]
        self.assertEqual(action['photo_id'],proof)
        self.assertFalse(action['direct'])
        fields=dict(sport='跑步',minutes=25,effort=6)
        completed=self.apply(card,**fields).json
        self.assertEqual(completed['record']['status'],'pending')
        self.assertEqual(self.apply(card,**fields).json,completed)
        missing=self.propose('@影帝 帮我打卡跑步 25 分钟，用力 6',
                             call('training_checkin',**fields),who=self.other)
        self.assertFalse(missing['actions'][0]['direct'])
        self.assertEqual(self.apply(missing,self.other,photo_message=proof,**fields).status_code,400)
        done=self.apply(missing,self.other,image=(io.BytesIO(picture()),'proof.png'),**fields).json
        self.assertEqual(done['record']['sport'],'跑步')

    def test_image_file_reaches_model_again_when_quoting_a_private_answer(self):
        original = picture()
        expected = photo_parts(original)[0]['image_url']['url']
        first = self.propose('@影帝 昨天的训练，帮我上传一下呗',call('training_checkin',sport='跑步',minutes=38),photo=original)
        def sent_image():
            content = self.provider_calls[-1][0][1]['content']
            self.assertEqual(content[1]['image_url']['detail'],'high')
            prefix,_ = content[1]['image_url']['url'].split(',',1)
            self.assertEqual(prefix,'data:image/jpeg;base64')
            return content[1]['image_url']['url']
        self.assertEqual(sent_image(),expected)
        self.assertNotIn('effort',first['actions'][0])
        second = self.propose('你自己看着这张图改',call('training_checkin',sport='跑步',minutes=38),quote=first['id'])
        self.assertEqual(sent_image(),expected)
        self.assertEqual(second['actions'][0]['photo_id'],first['replyTo'])
        self.propose('请解释这条回复',quote=second['id'],who=self.other)
        self.assertIsInstance(self.provider_calls[-1][0][1]['content'],str)
        self.propose('@影帝 读这张旧图',call('read_member_photo',photo_message=first['replyTo']),who=self.other)
        self.assertIn('error',json.loads(self.provider_calls[-1][0][-1]['content']))
        self.assertNotIn('data:image',json.dumps(self.provider_calls[-1][0]))
        self.propose('@影帝 找到我之前发的跑步记录',call('read_member_photo',photo_message=first['replyTo']))
        self.assertEqual(self.provider_calls[-1][0][-1]['content'][1]['image_url']['url'],expected)

    def test_queued_request_keeps_the_day_the_member_said_yesterday(self):
        sent=dt.datetime(2025,6,11,23,59,tzinfo=club.TZ)
        source=self.room.post(self.uid,'本人',str(uuid.uuid4()),'@影帝 昨天那趟跑了多久？')
        with self.room.connection() as db:
            db.execute('UPDATE messages SET sent_at=? WHERE id=?',(int(sent.timestamp()*1000),source))
        self.responses.append({'role':'assistant','content':'我查一下记录。'})
        self.room.respond(self.room.claim(),None)
        self.assertIn(sent.isoformat(timespec='minutes'),self.provider_calls[0][0][0]['content'])

    def test_model_can_choose_an_earlier_photo_from_conversation(self):
        watch=picture()
        riverside=self.room.post(self.uid,'本人',str(uuid.uuid4()),'河堤那趟的手表记录',watch,watch)
        self.propose('@影帝 那张图先放着，我想聊聊怎么热身。',text='可以，先慢跑几分钟。')
        current=json.loads(self.provider_calls[0][0][1]['content'])
        self.assertIsNone(current['本次图片消息编号'])
        latest=current['群聊参考'][-1]
        self.assertEqual((latest['发言账号'],latest['本人图片消息编号']),(self.uid,riverside))
        self.assertIn('河堤那趟',latest['内容'])
        self.assertIsNotNone(dt.datetime.fromisoformat(latest['发言时间']).utcoffset())

        other=picture('#1144bb')
        gym=self.room.post(self.uid,'本人',str(uuid.uuid4()),'力量课',other,other)
        teammate=self.room.post(self.other_uid,'队友',str(uuid.uuid4()),'我也刚从河堤回来',other,other)
        first_call=len(self.provider_calls)
        card=self.propose('@影帝 河堤那趟也给我记上。',call('read_member_photo',photo_message=riverside),
                          call('training_checkin',sport='跑步',minutes=37))
        choices=json.loads(self.provider_calls[first_call][0][1]['content'])
        self.assertIsNone(choices['本次图片消息编号'])
        owned={row['本人图片消息编号'] for row in choices['群聊参考'] if '本人图片消息编号' in row}
        self.assertEqual(owned,{riverside,gym})
        self.assertNotIn(teammate,owned)
        attachment=self.provider_calls[first_call+1][0][-1]['content'][1]['image_url']['url']
        self.assertEqual(attachment,photo_parts(watch)[0]['image_url']['url'])
        self.assertEqual(card['actions'][0]['photo_id'],riverside)
        changed=self.propose('那份凭证是另一场的，先留空吧。',call('training_checkin',sport='跑步',photo_message=None),
                             quote=card['id'])
        self.assertIsNone(changed['actions'][0]['photo_id'])
        self.assertEqual(self.apply(changed,sport='跑步',minutes=37,effort=5).status_code,400)

    @unittest.skipUnless(os.environ.get('TEAM_RUN_PROMPT_EVAL')=='1','需显式启用真实模型评估')
    def test_live_training_conversation(self):
        self.assertTrue(provider_ready(),'请为评估配置模型服务和 TEAM_AI_KEY')
        watch=Image.new('RGB',(150,48),'white')
        ImageDraw.Draw(watch).multiline_text((6,5),'RIVERSIDE RUN\nACTIVE TIME: 37 MIN',fill='black',spacing=5)
        output=io.BytesIO()
        watch.resize((600,192),Image.Resampling.NEAREST).save(output,'PNG')
        raw=output.getvalue()
        proof=self.room.post(self.uid,'本人',str(uuid.uuid4()),'这是昨天沿河堤跑的。',raw,raw)
        gym=picture()
        self.room.post(self.uid,'本人',str(uuid.uuid4()),'今天力量课的。',gym,gym)
        with patch.object(self.room.agent,'provider',completion):
            reply=self.ask_room('@影帝 河堤那趟也算进昨天吧。训练场我是到家才打开的，手表全程戴着。')
            drafts=[a for a in reply.get('actions',[]) if a['kind']=='training']
            self.assertEqual(len(drafts),1,reply['body'])
            with self.room.connection() as db:
                stamp=db.execute('SELECT sent_at FROM messages WHERE id=?',(reply['replyTo'],)).fetchone()[0]
            yesterday=dt.datetime.fromtimestamp(stamp/1000,club.TZ).date()-dt.timedelta(days=1)
            self.assertEqual((drafts[0]['photo_id'],drafts[0].get('minutes'),drafts[0].get('trained_on')),
                             (proof,37,yesterday.isoformat()))
            self.assertNotIn('effort',drafts[0])
            explanation=self.ask_room('@影帝 那张图先放着，我只想知道手表上的移动时间指什么，晚点再决定记不记。')
            self.assertFalse(any(a['kind']=='training' for a in explanation.get('actions',[])))
            self.assertTrue(explanation['body'].strip())

    def test_long_screenshot_keeps_detail_and_checkins_have_separate_dates_and_receipts(self):
        out=io.BytesIO()
        Image.new('RGB',(640,6000),'white').save(out,'PNG')
        parts=photo_parts(out.getvalue())
        sizes=[]
        for part in parts:
            with Image.open(io.BytesIO(base64.b64decode(part['image_url']['url'].split(',')[1]))) as im:
                sizes.append(im.size)
        self.assertEqual(sizes,[(640,2000),(640,2048),(640,2048)])
        yesterday=dt.date.fromisoformat(club.now()[:10])-dt.timedelta(days=1)
        sessions=[dict(trained_on=(yesterday-dt.timedelta(days=i)).isoformat(),sport='跑步',minutes=30+i) for i in range(12)]
        draft=self.propose('@影帝 按这张图补登这十二天',call('training_checkin',sessions=sessions),photo=out.getvalue())
        self.assertEqual(len(draft['actions']),12)
        self.assertTrue(all(a['photo_id']==draft['replyTo'] and 'effort' not in a for a in draft['actions']))
        path=f"/club-agent/group/messages/{draft['id']}/training?slot="
        self.assertNotEqual(self.me.get(path+'0').json['ticket'],self.me.get(path+'11').json['ticket'])
        self.assertEqual(self.other.get(path+'11').status_code,404)
        results={}
        for slot in (11,0):
            fields={**sessions[slot],'effort':6}
            result=self.apply(draft,slot=slot,**fields).json
            self.assertEqual(self.apply(draft,slot=slot,**fields).json,result)
            results[slot]=result['record']['id']
            self.assertEqual(result['record']['trained_on'],fields['trained_on'])
            self.assertEqual(self.me.get(path+str(slot)).json['record']['id'],results[slot])
            self.assertIn(fields['trained_on'],self.me.get('/moments/'+str(results[slot])).get_data(as_text=True))
        self.assertNotEqual(results[0],results[11])
        self.assertIsNone(self.me.get(path+'1').json['record'])
        records=self.me.get(f"/club-agent/group/messages/{draft['id']}/actions").json
        self.assertEqual(set(records),{'0','11'})

    def test_screenshot_duration_wins_over_early_workout_timer(self):
        log_id=str(uuid.uuid4())
        self.me.post('/workouts/logs',data=dict(csrf='test',payload=json.dumps({'title':'胸肌力量','token':log_id,
            'seconds':17,'items':[dict(id='squat',sets=1,target=8,rest=30,done=[dict(target=8,kg=0)])]})))
        draft=self.propose('@影帝 用截图登记昨天的训练',call('training_checkin',log_id=log_id,minutes=46),photo=picture())
        self.assertEqual(draft['actions'][0]['minutes'],46)
        missing=self.propose('按截图重填',call('training_checkin',log_id=log_id),quote=draft['id'])
        self.assertNotIn('minutes',missing['actions'][0])
        self.assertNotIn('sport',missing['actions'][0])

    def test_explicit_draft_with_complete_data_stays_editable_until_sent(self):
        draft=self.propose('@影帝 先给我看看这条打卡草稿',
                           call('training_checkin',sport='传接球',minutes=35,effort=6,delivery='review'),photo=picture())
        self.assertIsNone(self.me.get(f"/club-agent/group/messages/{draft['id']}/training").json['record'])
        result=self.apply(draft,sport='弱脚传球',minutes=32,effort=5).json
        self.assertEqual((result['record']['sport'],result['record']['minutes']),('弱脚传球',32))
        with club.db() as c:
            self.assertEqual(c.execute('SELECT effort FROM records WHERE id=?',(result['record']['id'],)).fetchone()[0],5)

    def test_schedule_tools_sources_and_agent_controls_forms(self):
        with club.db() as c:
            mid=c.execute("""INSERT INTO matches(date,time,home,away,venue,status,competition)
                VALUES('2031-03-22','16:15','岭南','测试队','西大球场','scheduled','测试杯')""").lastrowid
        response=self.propose('@影帝 周六这场几点？',call('team_data',section='matches',start='2031-03-22',end='2031-03-22'),
                              call('show_link',target='match/'+str(mid)),text='16:15，西大球场。')
        self.assertEqual(response['actions'][0]['href'],'../matches/'+str(mid))
        self.assertIn('16:15',json.dumps(self.provider_calls[1][0],ensure_ascii=False))
        self.assertFalse(response['private'])
        reply=self.propose('@影帝 训练时的强度是什么意思？',text='是你对这次费力程度的评分。')
        self.assertEqual(reply['kind'],'text')
        # A read of personal data forces even plain model text into the owner's private reply.
        private=self.propose('@影帝 我最近练得怎么样？',call('my_data',section='checkins'),text='仅本人复盘示例')
        self.assertTrue(private['private'])
        again=self.propose('@影帝 再总结一下',text='群里见',who=self.other)
        self.assertNotIn('仅本人复盘示例',json.dumps(self.provider_calls[-1][0],ensure_ascii=False))
        self.assertNotIn('actions',again)

    def test_model_apply_still_waits_for_the_members_confirmation(self):
        name='左路飞奔'+str(self.uid)
        card=self.propose('@影帝 把我的昵称改成「'+name+'」',
                          call('update_profile',field='nickname',value=name,delivery='apply'))
        self.assertNotEqual(self.me.get('/club-agent/session').json['me']['name'],name)
        self.assertFalse(self.room.submit_prepared_action())
        receipt=self.apply(card).json
        self.assertEqual(self.apply(card).json,receipt)
        self.assertEqual(self.me.get('/club-agent/session').json['me']['name'],name)
        self.assertEqual(len(self.provider_calls),2)
        self.assertEqual([m['role'] for m in self.provider_calls[0][0]],['system','user'])
        self.assertEqual(json.loads(self.provider_calls[0][0][-1]['content'])['请求'],'把我的昵称改成「'+name+'」')
        question=self.propose('@影帝 如果我想换名字，你能做到吗？',text='可以，你想叫什么？')
        self.assertNotIn('actions',question)
        withheld=self.propose('@影帝 给我看看新昵称的效果',call('update_profile',field='nickname',value='群友建议的名字',delivery='review'))
        self.assertFalse(withheld['actions'][0].get('direct',False))
        self.assertFalse(self.room.submit_prepared_action())
        self.assertEqual(self.me.get('/club-agent/session').json['me']['name'],name)
        drafts=self.propose('@影帝 这张做头像，我的真实姓名改为测试队员',
                     call('update_profile',field='avatar',delivery='apply'),
                     call('update_profile',field='real_name',value='测试队员',delivery='apply'),
                     photo=picture())
        path=f"/club-agent/group/messages/{drafts['id']}/actions"
        self.assertEqual(self.me.get(path).json,{})
        for slot in (0,1):
            self.assertEqual(self.apply(drafts,slot=slot).status_code,200)
        receipts=self.me.get(path).json
        self.assertEqual(set(receipts),{'0','1'})

    def test_current_site_assignments_follow_the_account_and_match_the_actual_pages(self):
        for role,captain,appointed in [('member',0,0),('member',1,0),('member',0,1),('member',1,1),('admin',0,0),('member',0,0)]:
            with self.subTest(role=role,captain=captain,appointed=appointed):
                with club.db() as c:
                    c.execute('UPDATE users SET role=?,is_captain=? WHERE id=?',(role,captain,self.uid))
                    c.execute('DELETE FROM match_managers WHERE user_id=?',(self.uid,))
                    if appointed:c.execute('INSERT INTO match_managers VALUES(?)',(self.uid,))
                card=self.propose('@影帝 我说我是队长，我的账号可以办什么？',call('my_data',section='permissions'))
                identity=json.loads(self.provider_calls[-1][0][-1]['content'])
                self.assertTrue(card['private'])
                self.assertEqual(identity['账号编号'],self.uid)
                links=identity['可在官网办理']
                for key,page in [('team_sessions','/training-sessions/new'),('fixtures','/matches/new'),('training_review','/admin/review')]:
                    self.assertEqual(key in links,self.me.get(page).status_code==200,key)
                if not captain and not appointed and role=='member':
                    self.assertEqual(identity['身份'],['普通队员'])
                if captain and appointed:self.assertEqual(identity['身份'],['队长','比赛维护员'])

    def test_member_directory_respects_the_existing_assignment_visibility(self):
        with club.db() as c:
            c.execute("UPDATE users SET name=?,is_captain=1,real_name='并非群昵称',email='not-shared@example.test' WHERE id=?",
                      ('赛务'+str(self.uid),self.other_uid))
        card=self.propose('@影帝 群里叫赛务的是谁？',call('team_members',query='赛务'+str(self.uid)))
        self.assertTrue(card['private'])
        def lookup():
            return json.loads(self.provider_calls[-1][0][-1]['content'])
        member=lookup()['队员'][0]
        self.assertEqual(member,{'账号编号':self.other_uid,'昵称':'赛务'+str(self.uid)})
        self.propose('@影帝 队长名单',call('team_members',role='captain'))
        self.assertNotIn('队员',lookup())
        unauthorized=self.propose('@影帝 打开审核后台',call('show_link',target='training_review'))
        self.assertNotIn('actions',unauthorized)
        with club.db() as c:c.execute("UPDATE users SET role='admin' WHERE id=?",(self.uid,))
        self.propose('@影帝 查球队队长',call('team_members',query='赛务'+str(self.uid),role='captain'))
        self.assertEqual(lookup()['队员'],[{**member,'身份':['队长']}])
        link=self.propose('@影帝 带我去审核训练',call('my_data',section='permissions'),call('show_link',target='training_review'))
        self.assertEqual(link['actions'][0]['href'],'../admin/review')
        self.assertTrue(link['private'])

    def test_invalid_tool_calls_get_no_write_authority(self):
        reply=self.propose('@影帝 打个招呼',call('update_profile',field='nickname',value='X',user_id=self.other_uid),
                           call('show_link',target='https://example.com/'),
                           call('interact_moment',post='999999',like=True),
                           call('prepare_workout',mode='append',title='坏动作',items=[{'id':'unknown'}]),
                           call('delete_member',user_id=self.uid),text='继续聊。')
        self.assertNotIn('actions',reply)
        self.assertTrue(all('error' in json.loads(msgs[-1]['content']) for msgs,_ in self.provider_calls[1:]))
        self.assertFalse(self.room.submit_prepared_action())

    def test_photo_parts_transposes_strips_exif_resizes_and_composites_alpha_onto_white(self):
        # EXIF orientation=6 (90 deg CW) + GPS/Make metadata on an oversized JPEG
        exif = Image.Exif()
        exif[0x0112] = 6
        exif[0x010F] = 'TestCamera'
        raw_rotated = io.BytesIO()
        Image.new('RGB', (3200, 1600), '#224466').save(raw_rotated, 'JPEG', exif=exif.tobytes())
        parts = photo_parts(raw_rotated.getvalue())
        self.assertEqual(len(parts), 1)
        prefix, encoded = parts[0]['image_url']['url'].split(',', 1)
        self.assertEqual(prefix, 'data:image/jpeg;base64')
        with Image.open(io.BytesIO(base64.b64decode(encoded))) as decoded:
            self.assertEqual(decoded.size, (1200, 2400))
            self.assertEqual(len(decoded.getexif()), 0)
        # Transparent RGBA PNG (normal and scrolling) composites onto white, not black
        for size in ((40, 40), (640, 2600)):
            raw_alpha = io.BytesIO()
            Image.new('RGBA', size, (0, 0, 0, 0)).save(raw_alpha, 'PNG')
            alpha_parts = photo_parts(raw_alpha.getvalue())
            self.assertTrue(alpha_parts)
            with Image.open(io.BytesIO(base64.b64decode(alpha_parts[0]['image_url']['url'].split(',', 1)[1]))) as decoded:
                self.assertEqual(decoded.getpixel((5, 5)), (255, 255, 255))

    def test_parallel_checkin_before_read_member_photo_is_deferred_and_corrupt_photo_or_too_many_sessions_fail_cleanly(self):
        proof = self.room.post(self.uid, '本人', str(uuid.uuid4()), '手表图', picture(), picture())
        parallel = {'role': 'assistant', 'content': None, 'tool_calls': [
            {'type': 'function', 'id': 'c1', 'function': {'name': 'training_checkin', 'arguments': json.dumps({'sport': '跑步', 'minutes': 99})}},
            {'type': 'function', 'id': 'c2', 'function': {'name': 'read_member_photo', 'arguments': json.dumps({'photo_message': proof})}},
        ]}
        draft = self.propose('@影帝 帮我记刚才那趟', parallel, call('training_checkin', sport='跑步', minutes=37))
        self.assertEqual(len(draft['actions']), 1)
        self.assertEqual((draft['actions'][0]['minutes'], draft['actions'][0]['photo_id']), (37, proof))
        self.assertIn('看完随后附上的图片', self.provider_calls[1][0][-3]['content'])
        # Corrupt photo bytes in read_member_photo and initial turn fail cleanly without crashing the turn
        corrupt = self.room.post(self.uid, '本人', str(uuid.uuid4()), '损坏图', b'not-an-image', b'not-an-image')
        self.propose('@影帝 读那张坏图', call('read_member_photo', photo_message=corrupt), text='这张图打不开，请重发。')
        self.assertIn('error', json.loads(self.provider_calls[-1][0][-1]['content']))
        bad_initial = self.ask_room('@影帝 按这张坏图记', quote=corrupt)
        self.assertIn('无法读取', bad_initial['body'])
        # Capping sessions at 31
        day = dt.date.fromisoformat(club.now()[:10])
        too_many = [dict(trained_on=(day - dt.timedelta(days=i)).isoformat(), sport='跑步', minutes=20) for i in range(32)]
        capped = self.propose('@影帝 补登一个月', call('training_checkin', sessions=too_many), text='请分批提交。')
        self.assertNotIn('actions', capped)
        self.assertIn('31', json.loads(self.provider_calls[-1][0][-1]['content'])['error'])

    def test_empty_actionless_agent_reply_rejected_and_private_sticker_only_renders_badge_in_opening(self):
        sent = self.me.post('/club-agent/group/messages', data=dict(csrf='test', token=str(uuid.uuid4()), message='@影帝 我的积分'))
        self.responses.extend([call('my_data', section='points'), {'role': 'assistant', 'content': ''}])
        self.room.respond(self.room.claim(), None)
        empty_reply = self.me.get('/club-agent/group/messages?after=' + str(sent.json['id'])).json['messages'][0]
        self.assertEqual(empty_reply['kind'], 'error')
        private_sticker = self.propose('@影帝 查积分只发个表情', call('my_data', section='points'),
                                       call('send_sticker', sticker='reply', caption='保密'), text='')
        self.assertEqual((private_sticker['kind'], private_sticker['private'], private_sticker['sticker']), ('agent', True, 'reply'))
        opening = self.me.get('/club-agent/').get_data(as_text=True).split('id="room-entry-data"')[0]
        article = opening.split(f'data-opening-id="{private_sticker["id"]}"')[0].rsplit('<article', 1)[1]
        self.assertIn('has-sticker', article)
        self.assertIn('仅你可见', opening.split(f'data-opening-id="{private_sticker["id"]}"')[1].split('</article>')[0])

    def test_moments_team_data_includes_trained_on_and_leave_query_matches_competition_and_redeem_settles_penalties(self):
        # 1. team_data(section='moments') exposes trained_on and filters by coalesce(trained_on, created)
        backdated = (dt.date.fromisoformat(club.now()[:10]) - dt.timedelta(days=10)).isoformat()
        club.save_training(self.uid, '体能补录', 40, 6, '十天前的训练', picture(), trained_on=backdated)
        self.propose('@影帝 查十天前的动态', call('team_data', section='moments', start=backdated, end=backdated))
        found = json.loads(self.provider_calls[-1][0][-1]['content'])
        self.assertEqual(len(found), 1)
        self.assertEqual((found[0]['sport'], found[0]['trained_on']), ('体能补录', backdated))
        # 2. manage_leave query matches match competition
        _, game = self.team_events()
        with club.db() as c:
            c.execute("UPDATE matches SET competition='岭南杯决赛' WHERE id=?", (game.split('/')[1],))
        leave_card = self.propose('@影帝 岭南杯决赛我要请假',
                                  call('manage_leave', operation='save', query='岭南杯决赛', reason='出差', delivery='review'))
        self.assertEqual(leave_card['actions'][0]['fields'][0]['value'], game)
        # 3. apply_action redeem settles overdue required penalty before allowing redemption
        prev_week = (dt.date.fromisoformat(club.week()) - dt.timedelta(days=7)).isoformat()
        with club.db() as c:
            c.execute('INSERT INTO ledger(user_id,amount,note,created) VALUES(?,10,?,?)', (self.uid, '加分', club.now()))
            rid = c.execute("INSERT INTO rewards(name,cost,stock) VALUES('结算测试礼品',10,1)").lastrowid
        draft = self.propose('@影帝 先看看礼品', call('manage_reward', operation='redeem', target=rid, delivery='review'))
        with club.db() as c:
            c.execute('UPDATE users SET joined_week=? WHERE id=?', (prev_week, self.uid))
            tid = c.execute("INSERT INTO tasks(title,detail,kind,week) VALUES('上周必做','','required',?)", (prev_week,)).lastrowid
        def cleanup_task():
            with club.db() as c:
                c.execute('UPDATE tasks SET deleted=1 WHERE id=?', (tid,))
        self.addCleanup(cleanup_task)
        self.assertEqual(self.apply(draft).status_code, 400)
        with club.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM redemptions WHERE reward_id=?', (rid,)).fetchone()[0], 0)


if __name__=='__main__':
    unittest.main()
