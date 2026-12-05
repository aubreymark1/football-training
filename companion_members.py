"""Member-scoped reads and actions shared by the room and the football site."""
import datetime as dt
import json
from dataclasses import dataclass, field

import avatars
import moments
import workouts
from team_access import leads_team, manages_matches
from werkzeug.exceptions import NotFound


PAGES = {
    'workouts': ('个人训练场', '../workouts'), 'logs': ('训练手记', '../workouts/history'),
    'history': ('我的打卡', '../history'), 'account': ('账号设置', '../account'),
    'moments': ('球队动态', '../moments'), 'matches': ('比赛中心', '../matches'),
    'sessions': ('队练安排', '../training-sessions'), 'tasks': ('本周任务', '../'),
    'team': ('球队', '../team')
}

MEMBER_FIELDS = '''u.id,u.name,u.role,u.is_captain,
    EXISTS(SELECT 1 FROM match_managers m WHERE m.user_id=u.id) AS match_manager'''


def member_roles(row):
    roles = []
    if row['role']=='admin':
        roles.append('管理员')
    if row['is_captain']:
        roles.append('队长')
    if row['match_manager']:
        roles.append('比赛维护员')
    return roles or ['普通队员']


def string(value, limit, label, *, optional=False):
    if not isinstance(value, str) or len(value.strip()) > limit or (not optional and not value.strip()):
        raise ValueError('请检查'+label)
    return value.strip()


def integer(value, low, high, label):
    if type(value) is not int or not low <= value <= high:
        raise ValueError('请检查'+label)
    return value


def exercises(terms):
    if not isinstance(terms, list) or not 1 <= len(terms) <= 12:
        raise ValueError('请提供 1–12 个动作或器材搜索词。')
    result = {}
    for term in terms:
        word = string(term, 40, '动作关键词').casefold()
        ranked = []
        for ex in workouts.EXERCISES.values():
            names = [name.casefold() for name in (ex['id'], ex['name'], *ex.get('aliases', []))]
            detail = [ex['gear'], workouts.CATALOG['groups'][ex['group']], *ex['muscles'],
                      *(workouts.CATALOG['bodyParts'][p] for p in ex['parts'])]
            score = 3 if word in names else 2 if any(word in n for n in names) else int(any(word in str(n).casefold() for n in detail))
            if score:
                ranked.append((score, ex))
        for _, ex in sorted(ranked, key=lambda pair: -pair[0])[:5]:
            result[ex['id']] = {k: ex[k] for k in ('id','name','unit','sets','target','rest','gear')}
            if ex.get('assisted'):
                result[ex['id']]['assist_kg'] = 0
            if ex.get('sideMode') == 'separate':
                sides = ['left','right'] * ((ex['sets']+1)//2)
                result[ex['id']].update(sets=len(sides), sides=sides)
            result[ex['id']]['units'] = list(dict.fromkeys([ex['unit'], *ex.get('paces', {})]))
    return list(result.values())



def dose_description(item):
    exercise = workouts.EXERCISES.get(item['id'],item)
    unit = workouts.UNITS[item.get('unit') or exercise['unit']]
    sets = f"{item['sets']} 组"
    if item.get('sides'):
        left, right = item['sides'].count('left'), item['sides'].count('right')
        sets = f'每侧 {left} 组' if left == right else f'左 {left} 组 · 右 {right} 组'
    text = f"{exercise['name']} · {sets} × {item['target']} {unit}"
    if 'assist_kg' in item:
        text += f" · 助力 {item['assist_kg']} kg"
    elif item['kg']:
        text += f" · {item['kg']} kg"
    text += f" · 休息 {item['rest']} 秒"
    if item.get('per_set'):
        text += '（有逐组调整）'
    return text


@dataclass
class MemberTurn:
    club: object
    room: object
    source: object
    requested_revision: int
    actor: object
    private: bool = False
    actions: list = field(default_factory=list)
    links: dict = field(default_factory=dict)
    plan: dict | None = None

    @property
    def uid(self):
        return self.source['member']

    def link(self, key, label, href):
        self.links[key] = {'label': label, 'href': href}
        return key

    @property
    def management(self):
        row = self.actor
        links = {}
        if leads_team(row):
            links['team_sessions'] = ('安排队练、查看请假和确认出勤','../training-sessions')
            links['match_attendance'] = ('查看比赛请假、确认比赛出勤','../matches')
            if self.club.plans_enabled():
                links['weekly_plans'] = ('编辑和发布球队周计划','../training-sessions#weekly-plans')
        if manages_matches(row,row['match_manager']):
            links['fixtures'] = ('维护赛程、比分、战报与出场名单','../matches')
        if row['role']=='admin':
            links['training_review'] = ('审核训练打卡','../admin/review')
            links['manage_members'] = ('管理球队成员及授权','../admin/members')
            links['admin'] = ('球队管理后台','../admin')
        return links

    def team_members(self, query='', role=None):
        self.private = True
        query = string(query,40,'队内昵称',optional=True)
        roles={'captain':'队长','match_manager':'比赛维护员','admin':'管理员','member':'普通队员'}
        if role and role not in roles:
            raise ValueError('未知球队身份。')
        can_view_assignments = self.actor['role']=='admin'
        if role and not can_view_assignments:
            return {'负责岗位':roles[role],'说明':'官网的全队授权名单由管理员查看。可查本人权限。'}
        with self.club.db() as c:
            rows=c.execute(f'''SELECT {MEMBER_FIELDS} FROM users u WHERE u.active=1 AND u.deleted=0
                               AND instr(u.name,?) ORDER BY u.name''',(query,)).fetchall()
        people=[]
        for row in rows:
            person={'账号编号':row['id'],'昵称':row['name']}
            if can_view_assignments or row['id']==self.uid:
                assigned=member_roles(row)
                if role and roles[role] not in assigned:
                    continue
                person['身份']=assigned
            people.append(person)
        return {'队员':people,'授权名单可见':can_view_assignments}

    def team_data(self, section, query='', start=None, end=None):
        query = string(query, 80, '关键词', optional=True)
        for date in (start, end):
            if date is not None and dt.date.fromisoformat(date).isoformat() != date:
                raise ValueError('日期格式应为 YYYY-MM-DD。')
        if start and end and start > end:
            raise ValueError('结束日期须在开始日期之后。')
        with self.club.db() as c:
            if section == 'tasks':
                rows = c.execute('''SELECT id,title,detail,kind,week FROM tasks
                    WHERE deleted=0 AND week=? AND instr(title||detail,?) ORDER BY id''', (self.club.week(),query))
                return [{**dict(r), 'source':self.link('task/'+str(r['id']),r['title'],'../submit/'+str(r['id']))} for r in rows]
            if section == 'moments':
                rows = c.execute('''SELECT id,COALESCE(author,'禁区影帝') AS author,title,sport,minutes,note,created FROM moment_feed
                    WHERE visible AND instr(COALESCE(author,'禁区影帝')||coalesce(sport,'')||coalesce(note,'')||coalesce(title,''),?)
                    AND substr(created,1,10) BETWEEN ? AND ? ORDER BY created DESC,is_art DESC,sequence DESC LIMIT 20''',
                    (query,start or '',end or '9999'))
                return [{**dict(r), 'source':self.link('moment/'+r['id'],r['author']+'的动态','../moments/'+r['id'])} for r in rows]
            if section == 'team_plans':
                if not self.club.plans_enabled():
                    return []
                rows = c.execute('''SELECT id,week,published FROM team_training_plans WHERE published IS NOT NULL
                    AND week BETWEEN ? AND ? ORDER BY week DESC,id DESC LIMIT 30''',(start or '',end or '9999'))
                published = []
                for row in rows:
                    plan = json.loads(row['published'])
                    title = plan.get('title') or '球队周计划'
                    if query and query not in title:
                        continue
                    published.append(dict(week=row['week'],title=title,schedule=plan.get('schedule'),
                        place=plan.get('location'),drills=[i.get('title') for i in plan.get('items',[])],
                        source=self.link('team-plan/'+str(row['id']),title,'../plans/'+str(row['id']))))
                return published
            if section == 'matches':
                rows = c.execute('''SELECT id,date,time,home,away,venue,status,home_score,away_score FROM matches
                    WHERE date BETWEEN ? AND ? AND instr(home||away||venue||competition,?) ORDER BY date,time,id LIMIT 40''',
                    (start or self.club.now()[:10],end or '9999',query))
                return [{**dict(r),'source':self.link('match/'+str(r['id']),r['home']+'对'+r['away'],'../matches/'+str(r['id']))} for r in rows]
            if section == 'sessions':
                rows = c.execute('''SELECT id,title,starts_at,ends_at,location,status FROM training_sessions
                    WHERE substr(starts_at,1,10) BETWEEN ? AND ? AND instr(title||location,?)
                    ORDER BY starts_at,id LIMIT 40''', (start or self.club.now()[:10],end or '9999',query))
                return [{**dict(r),'source':self.link('session/'+str(r['id']),r['title'],'../training-sessions/'+str(r['id']))} for r in rows]
        raise ValueError('未知的球队资料。')

    def personal_data(self, section):
        self.private = True
        if section=='permissions':
            return {'账号编号':self.uid,'昵称':self.actor['name'],'身份':member_roles(self.actor),
                    '可在官网办理':{key:label for key,(label,_) in self.management.items()}}
        if section == 'last_reply':
            previous = self.room.last_member_reply(self.uid,self.source['id'])
            if not previous:
                return None
            source, reply = previous
            with self.club.db() as c:
                receipts = c.execute('SELECT slot,result FROM companion_member_receipts WHERE user_id=? AND source=?',
                                     (self.uid,source))
                reply['receipts'] = {str(r['slot']):json.loads(r['result']) for r in receipts}
                record = c.execute('SELECT record_id FROM group_training_receipts WHERE user_id=? AND source=?',
                                   (self.uid,source)).fetchone()
                if record:
                    reply['training_record'] = record['record_id']
            return reply
        with self.club.db() as c:
            if section == 'plan':
                if self.plan is None:
                    self.plan = workouts.plan_for(c,self.uid)
                return self.plan
            if section == 'checkins':
                rows = c.execute('''SELECT r.sport,r.minutes,r.effort,r.status,r.created,coalesce(t.title,'自主训练') AS title
                    FROM records r LEFT JOIN tasks t ON t.id=r.task_id WHERE r.user_id=? ORDER BY r.id DESC LIMIT 20''',(self.uid,))
                return [dict(row) for row in rows]
            if section in ('logs','week_logs'):
                since = self.club.week() if section=='week_logs' else ''
                sql = '''SELECT w.id,w.title,coalesce(w.started_at,w.created) AS created,w.seconds,w.items,r.minutes,
                    coalesce(r.effort,w.rpe) AS effort,w.device_kcal FROM workout_logs w
                    LEFT JOIN records r ON r.id=w.record_id WHERE w.user_id=? AND coalesce(w.started_at,w.created)>=?
                    ORDER BY coalesce(w.started_at,w.created) DESC,w.rowid DESC'''
                rows = c.execute(sql + (' LIMIT 20' if not since else ''),(self.uid,since))
                return [{'id':r['id'],'title':r['title'],'created':r['created'],'seconds':r['seconds'],
                         'effort':r['effort'],'device_kcal':r['device_kcal'],
                         'load':round((r['minutes'] if r['minutes'] is not None else r['seconds']/60)*r['effort'],2) if r['effort'] is not None else None,
                         'sets':sum(len(item['done']) for item in json.loads(r['items'])),
                         'source':self.link('log/'+r['id'],r['title'],'../workouts/logs/'+r['id'])} for r in rows]
        raise ValueError('未知的个人资料。')

    def stage(self, kind, args):
        if kind!='moment' and any(a['kind']==kind and (kind!='profile' or a['field']==args.get('field')) for a in self.actions):
            raise ValueError('这项操作已准备好。')
        if kind == 'workout':
            mode = args['mode']
            if mode not in ('today','append','replace','preview','session') or type(args.get('open_now',False)) is not bool:
                raise ValueError('请指定训练课的保存方式。')
            plan = workouts.normalize(args, new_prescription=True)
            if not plan['items']:
                raise ValueError('训练课需要至少一个动作。')
            base = self.personal_data('plan')
            if mode=='today':
                mode = 'session' if base['items'] else 'replace'
            if mode=='append' and len(base['items'])+len(plan['items'])>40:
                raise ValueError('加入后将超过每课 40 个动作。')
            action = dict(plan=plan,mode=mode,revision=self.requested_revision,has_plan=bool(base['items']),direct=False,
                          open_now=args.get('open_now',False),
                          rows=[dose_description(item) for item in plan['items']])
        elif kind == 'training':
            action = {k:string(args[k],n,k,optional=True) for k,n in [('sport',40),('note',500)] if k in args}
            for key, high in [('minutes',1440),('effort',10),('task_id',2**53-1)]:
                if key in args:
                    action[key] = integer(args[key],1,high,key)
            if 'log_id' in args:
                log_id = string(args['log_id'],36,'本人手记编号')
                with self.club.db() as c:
                    log = workouts.own_log(c,log_id,self.uid)
                action['log_id'] = log_id
                action.setdefault('minutes',max(1,(log['seconds']+59)//60))
                if not action.get('sport'):
                    action['sport'] = log['title'][:40]
            if 'task_id' in action:
                with self.club.db() as c:
                    if not c.execute('SELECT 1 FROM tasks WHERE id=? AND week=? AND deleted=0',
                                     (action['task_id'],self.club.week())).fetchone():
                        raise ValueError('没有这项本周任务。')
        elif kind == 'profile':
            name = args['field']
            if name not in ('nickname','real_name','avatar'):
                raise ValueError('只能修改本人昵称、真实姓名或头像。')
            action = {'field':name}
            if name!='avatar':
                action['value']=string(args['value'],40 if name=='nickname' else 20,'姓名')
        elif kind == 'moment':
            ref = string(args['post'],24,'动态编号')
            if 'moment/'+ref not in self.links:
                raise ValueError('请先查找队内可见的具体动态。')
            with self.club.db() as c:
                post = moments.visible_post(c,ref)
            action = dict(post=ref,author=post['author'] or '禁区影帝',created=post['created'],excerpt=(post['note'] or post['sport'] or '')[:100])
            if 'like' in args:
                if type(args['like']) is not bool:
                    raise ValueError('请指定要点赞或取消点赞。')
                action['like']=args['like']
            if 'comment' in args:
                action['comment']=string(args['comment'],300,'评论')
            if 'comment' not in action and 'like' not in action:
                raise ValueError('请指定对这条动态的操作。')
        else:
            raise ValueError('未知操作。')
        if kind in ('training','profile','moment'):
            delivery = args.get('delivery','review')
            if delivery not in ('apply','review'):
                raise ValueError('未知的提交方式。')
            if kind=='training' or action.get('field')=='avatar':
                selected = args.get('photo_message')
                if selected is not None:
                    selected = integer(selected,1,self.source['id'],'图片消息')
                photo_id = self.room.member_photo_id(self.uid, self.source['id'], self.source['quoted_id'], selected)
                action['photo_id'] = photo_id
            action['delivery'] = 'review'
            action['direct'] = False
        self.private = True
        if kind=='moment':
            for existing in self.actions:
                if existing['kind']=='moment' and existing['post']==action['post']:
                    if 'comment' not in existing or 'comment' not in action or existing['comment']==action['comment']:
                        existing.update(action)
                        return '已合并同一条动态上的操作。'
        self.actions.append(dict(kind=kind,**action))
        if kind=='training':
            missing = [label for key,label in (('sport','项目'),('minutes','分钟'),('effort','用力'),('photo_id','截图'))
                       if not action.get(key)]
            if missing:
                return {'待补':missing,'说明':'请在卡片补齐后确认提交。'}
        return '已准备好，等队员在卡片确认。'

    def show_link(self, key):
        entry = self.management.get(key)
        if entry:
            self.private = True
            self.link(key,*entry)
        if key in PAGES:
            self.link(key,*PAGES[key])
        if key not in self.links:
            raise ValueError('请先读取对应的官网记录。')
        link = dict(kind='link',**self.links[key])
        if link not in self.actions:
            self.actions.append(link)
        return '已附上官网入口。'


def training_result(record):
    return dict(text=f"{record['sport']} · {record['minutes']} 分钟 · {record['label']}",
                label='查看这条训练动态',href='../moments/'+str(record['id']),record=record)


def apply_action(club, uid, source, slot, action, raw_photo=None):
    """The receipt and its effects commit together, including a like + comment."""
    if action['kind']=='training':
        record = club.group_training_receipt(uid,source)
        if not record:
            if not raw_photo or not all(action.get(key) for key in ('sport','minutes','effort')):
                raise ValueError('请补齐本次训练信息和截图。')
            club.save_training(uid,action['sport'],action['minutes'],action['effort'],action.get('note',''),raw_photo,
                               current_task=action.get('task_id'),log_id=action.get('log_id'),source=source)
            record = club.group_training_receipt(uid,source)
        return training_result(record)
    receipt_sql = 'SELECT result FROM companion_member_receipts WHERE user_id=? AND source=? AND slot=?'
    key = (uid, source, slot)
    image = None
    if action['kind']=='profile' and action['field']=='avatar':
        with club.db() as c:
            prior = c.execute(receipt_sql,key).fetchone()
        if prior:
            return json.loads(prior['result'])
        image = avatars.prepare_avatar(raw_photo)
    with club.db() as c:
        c.execute('BEGIN IMMEDIATE')
        if not c.execute('SELECT 1 FROM users WHERE id=? AND active=1 AND deleted=0',(uid,)).fetchone():
            raise NotFound()
        prior = c.execute(receipt_sql,key).fetchone()
        if prior:
            return json.loads(prior['result'])
        kind = action['kind']
        if kind == 'profile':
            field = action['field']
            if field=='avatar':
                avatars.save_avatar(c,uid,image)
                message = '你的头像已更新。'
            else:
                avatars.save_name(c,uid,'name' if field=='nickname' else 'real_name',action['value'])
                message = ('昵称' if field=='nickname' else '真实姓名')+'已改为「'+action['value']+'」。'
            result = dict(text=message,href=PAGES['account'][1],label='查看我的资料')
        elif kind == 'workout':
            plan = action['plan']
            base = workouts.plan_for(c,uid)
            if action['mode']=='append':
                if base['items']:
                    plan = workouts.normalize(dict(title=base['title'],items=base['items']+plan['items']))
            elif base['revision']!=action['revision']:
                raise workouts.PlanConflict('今日计划刚有更新，可以单独开练这节课。')
            revision = workouts.save_plan(c,uid,plan,base['revision'])
            result = dict(text='「'+plan['title']+'」已存入今日计划。',label='去训练场开练',
                          href='../workouts#ready='+str(revision))
        elif kind == 'moment':
            post = moments.visible_post(c,action['post'])
            results = []
            if 'like' in action:
                moments.set_like(c,post,uid,action['like'],club.now())
                results.append('已点赞' if action['like'] else '已取消点赞')
            if 'comment' in action:
                moments.add_comment(c,post,uid,action['comment'],club.now())
                results.append('评论已发出')
            result = dict(text='，'.join(results)+'。',label='查看这条动态',href='../moments/'+action['post'])
        else:
            raise ValueError('这项操作不支持在此提交。')
        c.execute('INSERT INTO companion_member_receipts VALUES(?,?,?,?)',(uid,source,slot,json.dumps(result,ensure_ascii=False)))
        return result
