"""Exercise a member's conversation, the shared feed and the actual website mutations."""
import io
import json
import os
import tempfile
import unittest
import uuid
from unittest.mock import patch

from PIL import Image

os.environ['TEAM_DATA_DIR'] = tempfile.mkdtemp(prefix='football-member-tools-')
os.environ['TEAM_SECRET'] = 'temporary-member-integration'
import app as club
from companion_agent import RoomAgent
from companion_queue import ChatQueue
from companion_service import create_app


def call(name, **args):
    return {'role':'assistant','content':None,'reasoning_content':'local test reasoning',
            'tool_calls':[{'type':'function','id':str(uuid.uuid4()),'function':{'name':name,'arguments':json.dumps(args)}}]}


def picture():
    output=io.BytesIO()
    Image.new('RGB',(30,20),'#225533').save(output,'PNG')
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

    def propose(self, message, *steps, photo=None, quote=None, text='已准备好。', who=None, direct=None):
        client=who or self.me
        fields=dict(csrf='test',token=str(uuid.uuid4()),message=message)
        if photo:fields['image']=(io.BytesIO(photo),'训练.png')
        if quote:fields['quote']=str(quote)
        sent=client.post('/club-agent/group/messages',data=fields)
        self.assertEqual(sent.status_code,201,sent.data)
        self.responses.extend([*steps,{'role':'assistant','content':text}])
        if direct is not None:self.responses.append({'role':'assistant','content':json.dumps(direct)})
        job=self.room.claim()
        self.assertIsNotNone(job)
        self.room.respond(job,None)
        messages=client.get('/club-agent/group/messages?after='+str(sent.json['id'])).json['messages']
        self.assertEqual(len(messages),1)
        self.assertNotEqual(messages[0]['kind'],'error',messages)
        return messages[0]

    def apply(self, reply, client=None, slot=0, **fields):
        return (client or self.me).post(f"/club-agent/group/messages/{reply['id']}/actions/{slot}",
                                       data={'csrf':'test',**fields})

    def test_birthday_gate_also_blocks_the_group_api(self):
        with self.me.session_transaction() as session:
            session['birthday_pending'] = True
        for path in ('/club-agent/', '/club-agent/session', '/club-agent/group/messages'):
            self.assertEqual(self.me.get(path).location, '/account/birthday')
        posted = self.me.post('/club-agent/group/messages', data={
            'csrf': 'test', 'token': str(uuid.uuid4()), 'message': '测试消息',
        })
        self.assertEqual((posted.status_code, posted.location), (303, '/account/birthday'))
        self.assertEqual(self.me.get('/club-agent/session').location, '/account/birthday')
        self.me.post('/account/birthday', data={'csrf': 'test', 'month': '2', 'day': '29'})
        self.assertEqual(self.me.get('/club-agent/session').status_code, 200)

    def test_prepare_open_and_retry_workout_without_replaying_session(self):
        rows=[dict(id='squat',sets=3,rest=60,target=8,kg=25,per_set={'3':{'kg':30}})]
        plan=self.propose('@影帝 帮我定今天的训练，带我去训练场开练',
                          call('find_exercises',terms=['深蹲']),
                          call('prepare_workout',title='本人训练课',items=rows,mode='replace',open_now=True))
        self.assertEqual([opts['effort'] for _,opts in self.provider_calls],['low','high','high'])
        self.assertEqual(self.provider_calls[-1][0][-2]['reasoning_content'],'local test reasoning')
        self.assertTrue(plan['actions'][0]['open_now'])
        self.assertEqual(self.apply(plan,self.other).status_code,404)
        self.assertTrue(self.room.submit_prepared_action())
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
        drafted=self.propose('@影帝 帮我做一节新课',call('prepare_workout',title='新的课',items=first['items'],mode='replace'))
        self.assertFalse(self.room.submit_prepared_action())
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'球员原计划')
        self.me.post('/workouts/plan',data=dict(csrf='test',revision='1',payload=json.dumps({**first,'title':'球员刚刚改过'})))
        self.assertEqual(self.apply(drafted).status_code,409)
        self.assertEqual(self.me.get('/workouts/plan').json['title'],'球员刚刚改过')
        draft=self.propose('@影帝 先给我看看建议',call('prepare_workout',title='提案',items=first['items'],mode='preview'))
        self.assertFalse(self.room.submit_prepared_action())
        self.assertEqual(self.apply(draft).status_code,200)
        add=self.propose('@影帝 再加一组',call('prepare_workout',title='追加',items=first['items'],mode='append'))
        self.assertTrue(self.room.submit_prepared_action())
        self.apply(add)
        self.assertEqual(len(self.me.get('/workouts/plan').json['items']),2)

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
        self.assertEqual(self.apply(card,self.other).status_code,404)
        self.assertEqual(self.me.post(f"/club-agent/group/messages/{card['id']}/actions/0").status_code,400)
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
        proof=self.me.get(f"/club-agent/group/messages/{draft['replyTo']}/image?original=1").data
        token=self.me.get(base).json['ticket']
        fields=dict(csrf='test',group_ticket=token,moments_notice='1',sport='传接球',minutes=35,effort=6,note='弱脚加强')
        for _ in range(2):
            self.assertEqual(self.me.post('/submit/'+str(tid),data={**fields,'image':(io.BytesIO(proof),'shot.png')}).status_code,302)
        record=self.me.get(base).json['record']
        self.assertEqual(record['status'],'pending')
        ref=str(record['id'])
        self.assertIn('弱脚加强',self.other.get('/moments/'+ref).get_data(as_text=True))
        social=self.propose('@影帝 给那条传接球动态点赞并评论「漂亮！」',call('team_data',section='moments',query='弱脚加强'),
                            call('interact_moment',post=ref,like=True,comment='漂亮！',delivery='apply'),who=self.other,direct=['0'])
        self.assertTrue(self.room.submit_prepared_action())
        path=f"/club-agent/group/messages/{social['id']}/actions"
        self.assertEqual(self.me.get(path).status_code,404)
        for _ in range(2):self.assertEqual(self.apply(social,self.other).status_code,200)
        self.assertEqual(self.other.get(path).json['0']['href'],'../moments/'+ref)
        with club.db() as c:
            self.assertEqual(c.execute('SELECT count(*) FROM records WHERE user_id=?',(self.uid,)).fetchone()[0],1)
            self.assertEqual(c.execute('SELECT count(*) FROM feed_likes WHERE post=? AND user_id=?',(ref,self.other_uid)).fetchone()[0],1)
            self.assertEqual(c.execute('SELECT count(*) FROM feed_comments WHERE post=? AND user_id=?',(ref,self.other_uid)).fetchone()[0],1)
        undo=self.propose('@影帝 撤赞',call('team_data',section='moments',query='弱脚加强'),call('interact_moment',post=ref,like=False),who=self.other)
        self.me.post('/moments/'+ref+'/hide',data={'csrf':'test'})
        self.assertEqual(self.apply(undo,self.other).status_code,404)

    def test_completed_native_workout_can_be_checked_in_through_the_room(self):
        log_id=str(uuid.uuid4())
        entry=dict(id='squat',sets=1,target=8,rest=30,done=[dict(target=8,kg=0)])
        finished=self.me.post('/workouts/logs',data=dict(csrf='test',payload=json.dumps({
            'title':'力量课','items':[entry],'token':log_id,'seconds':641})))
        self.assertEqual(finished.status_code,200)
        draft=self.propose('@影帝 把刚才的训练打卡，用力6',call('my_data',section='logs'),
                           call('training_checkin',sport='力量',effort=6,log_id=log_id,view='summary'))
        action=draft['actions'][0]
        self.assertEqual((action['minutes'],action['log_id']),(11,log_id))
        read=f"/club-agent/group/messages/{draft['id']}/training"
        ticket=self.me.get(read).json['ticket']
        self.me.post('/free',data=dict(csrf='test',group_ticket=ticket,workout_id=action['log_id'],
                     minutes=11,effort=6,sport='力量',moments_notice='1',image=(io.BytesIO(picture()),'x.png')))
        rid=self.me.get(read).json['record']['id']
        with club.db() as c:
            self.assertEqual(c.execute('SELECT record_id FROM workout_logs WHERE id=?',(log_id,)).fetchone()[0],rid)
        rejected=self.propose('@影帝 登记',call('training_checkin',log_id=log_id),who=self.other)
        self.assertEqual(rejected['kind'],'text')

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

    def test_only_caller_instruction_can_authorize_direct_changes(self):
        name='左路飞奔'+str(self.uid)
        self.propose('@影帝 把我的昵称改成「'+name+'」',
                     call('update_profile',field='nickname',value=name,delivery='apply'),direct=['0'])
        self.assertTrue(self.room.submit_prepared_action())
        self.assertEqual(self.me.get('/club-agent/session').json['me']['name'],name)
        self.assertIsNone(self.provider_calls[-1][1]['tools'])
        self.assertNotIn('local test reasoning',json.dumps(self.provider_calls[-1][0]))
        withheld=self.propose('@影帝 如果我想换名字，你能做到吗？',
                     call('update_profile',field='nickname',value='群友建议的名字',delivery='apply'),direct=[])
        self.assertFalse(withheld['actions'][0].get('direct',False))
        self.assertFalse(self.room.submit_prepared_action())
        self.assertEqual(self.me.get('/club-agent/session').json['me']['name'],name)
        drafts=self.propose('@影帝 这张做头像，我的真实姓名改为测试队员',
                     call('update_profile',field='avatar',delivery='apply'),
                     call('update_profile',field='real_name',value='测试队员',delivery='apply'),
                     photo=picture(),direct=['0','1'])
        self.assertTrue(self.room.submit_prepared_action())
        self.assertTrue(self.room.submit_prepared_action())
        receipts=self.me.get(f"/club-agent/group/messages/{drafts['id']}/actions").json
        self.assertEqual(set(receipts),{'0','1'})

    def test_invalid_tool_calls_get_no_write_authority(self):
        reply=self.propose('@影帝 打个招呼',call('update_profile',field='nickname',value='X',user_id=self.other_uid),
                           call('show_link',target='https://example.com/'),
                           call('interact_moment',post='999999',like=True),
                           call('prepare_workout',mode='append',title='坏动作',items=[{'id':'unknown'}]),
                           call('delete_member',user_id=self.uid),text='继续聊。')
        self.assertNotIn('actions',reply)
        self.assertTrue(all('error' in json.loads(msgs[-1]['content']) for msgs,_ in self.provider_calls[1:]))
        self.assertFalse(self.room.submit_prepared_action())


if __name__=='__main__':
    unittest.main()
