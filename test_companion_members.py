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
        first = self.propose('@影帝 昨天的训练，帮我上传一下呗',call('training_checkin',sport='跑步',minutes=38),photo=original)
        def sent_image():
            content = self.provider_calls[-1][0][1]['content']
            self.assertEqual(content[1]['image_url']['detail'],'high')
            prefix,encoded = content[1]['image_url']['url'].split(',',1)
            self.assertEqual(prefix,'data:image/png;base64')
            return base64.b64decode(encoded)
        self.assertEqual(sent_image(),original)
        self.assertNotIn('effort',first['actions'][0])
        second = self.propose('你自己看着这张图改',call('training_checkin',sport='跑步',minutes=38),quote=first['id'])
        self.assertEqual(sent_image(),original)
        self.assertEqual(second['actions'][0]['photo_id'],first['replyTo'])
        self.propose('请解释这条回复',quote=second['id'],who=self.other)
        self.assertIsInstance(self.provider_calls[-1][0][1]['content'],str)
        self.propose('@影帝 读这张旧图',call('read_member_photo',photo_message=first['replyTo']),who=self.other)
        self.assertIn('error',json.loads(self.provider_calls[-1][0][-1]['content']))
        self.assertNotIn('data:image',json.dumps(self.provider_calls[-1][0]))
        self.propose('@影帝 找到我之前发的跑步记录',call('read_member_photo',photo_message=first['replyTo']))
        self.assertEqual(self.provider_calls[-1][0][-1]['content'][1]['image_url']['url'],
                         'data:image/png;base64,'+base64.b64encode(original).decode())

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
        self.assertEqual(base64.b64decode(attachment.split(',',1)[1]),watch)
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


if __name__=='__main__':
    unittest.main()
