"""Typed club-room forms. Their choices come from the same records as the website."""
import datetime as dt

from werkzeug.exceptions import BadRequest

import match_leave
import reward_shop
import team_events


def select(name, label, options, selected=None, *, choose_single=True):
    if not options:
        raise ValueError('目前没有可选的'+label+'。')
    value = '' if selected is None else str(selected)
    if not value and choose_single and len(options)==1:
        value = options[0]['value']
    if value and not any(option['value'] == value for option in options):
        raise ValueError('没有找到对应的'+label+'。')
    return dict(name=name, label=label, options=options, value=value)


def form(operation, title, button, fields, delivery, **context):
    if delivery not in ('apply', 'review'):
        raise ValueError('请选择直接办理或先看草稿。')
    return dict(kind='site_action', operation=operation, title=title, button=button, fields=fields,
                direct=delivery=='apply' and all(f['value'] for f in fields), **context)


def form_values(action, submitted):
    values = {}
    for field in action['fields']:
        name = field['name']
        value = submitted.get(name, field['value'])
        if 'options' in field:
            option = next((o for o in field['options'] if o['value']==value), None)
            if option is None:
                raise ValueError('请选择'+field['label']+'。')
            values[name] = option
        else:
            if not isinstance(value,str) or not value.strip() or len(value.strip()) > field['max_length']:
                raise ValueError('请填写 1 至 '+str(field['max_length'])+' 字的'+field['label']+'。')
            values[name] = value.strip()
    return values


def same_request(first, second):
    if first==second:
        return True
    if first['kind']!='site_action' or first['operation']!=second['operation'] or first.get('event')!=second.get('event'):
        return False
    # Finding a gift by name and then by ID can yield different option lists for the same purchase.
    values = {f['name']:f['value'] for f in second['fields']}
    return all(values.values()) and values=={f['name']:f['value'] for f in first['fields']}


def event_by_ref(c, ref):
    kind, sep, number = ref.partition('/') if isinstance(ref,str) else ('','','')
    if kind not in ('session','match') or not sep or not number.isascii() or not number.isdigit() or len(number)>18:
        raise ValueError('请使用赛程里的场次编号，如 session/12 或 match/7。')
    return team_events.event_for(c, 'training' if kind=='session' else 'match', int(number))


def leave_events(state):
    events = []
    instant = dt.datetime.fromisoformat(state['now'])
    for kind, rows in (('training',state['training']), ('match',state['matches'])):
        for row in rows:
            training = kind == 'training'
            start = dt.datetime.fromisoformat(row['starts_at']) if training else team_events.match_start(row)
            title = row['title'] if training else row['home']+' vs '+row['away']
            ref = ('session/' if training else 'match/')+str(row['id'])
            events.append(dict(ref=ref, activity=kind, title=title, starts_at=start.isoformat(timespec='seconds'),
                               location=row['location' if training else 'venue'],
                               competition='' if training else row['competition'],
                               leave_status=row['leave_status'],
                               upcoming=(training or row['status']=='scheduled') and start>instant))
    return sorted(events, key=lambda e:(e['starts_at'],e['ref']))


def my_leave(c, uid, stamp):
    state = match_leave.account_data(c,uid,stamp)
    return dict(training_count=state['training_count'], match_count=state['match_count'],
                upcoming=[e for e in leave_events(state) if e['upcoming']][:40],
                training_history=[dict(r,ref='session/'+str(r['id'])) for r in state['training_history']],
                match_history=[dict(r,ref='match/'+str(r['id'])) for r in state['match_history']])


def leave_form(c, uid, stamp, operation, *, event=None, activity=None, date=None, query='', reason='', delivery='apply'):
    titles = {'save':'提交请假', 'update':'修改请假原因', 'cancel':'取消请假'}
    if operation not in titles or activity not in (None,'training','match'):
        raise ValueError('请选择训练或比赛，以及要办理的请假事项。')
    if date is not None and dt.date.fromisoformat(date).isoformat()!=date:
        raise ValueError('日期格式应为 YYYY-MM-DD。')
    if not isinstance(query,str) or not isinstance(reason,str) or len(reason.strip())>500:
        raise ValueError('请检查场次关键词和请假原因（最多 500 字）。')
    rows = leave_events(match_leave.account_data(c,uid,stamp))
    matching = []
    for row in rows:
        if (event is not None and event!=row['ref']) or (activity and row['activity']!=activity):
            continue
        if (date and date!=row['starts_at'][:10]) or query.strip() not in ' '.join((row['title'],row['location'],row['competition'])):
            continue
        if operation in ('update','cancel') and row['leave_status']!='active':
            continue
        if operation=='cancel' and not row['upcoming']:
            continue
        matching.append(row)
    choose_single = True
    if operation=='save' and not (event or date or query.strip()):
        upcoming = [r for r in matching if r['upcoming']]
        choose_single = bool(upcoming)
        matching = upcoming or list(reversed(matching))
    candidates = []
    for row in matching:
        prefix = '队练' if row['activity']=='training' else '比赛'
        label = f"{row['starts_at'][:16].replace('T',' ')} · {prefix} · {row['title']}"
        candidates.append(dict(value=row['ref'], label=label, start=row['starts_at']))
    fields = [select('event','场次',candidates,event,choose_single=choose_single)]
    if operation!='cancel':
        fields.append(dict(name='reason',label='请假原因',value=reason.strip(),max_length=500))
    return form('leave_'+operation, titles[operation], titles[operation], fields, delivery)


ATTENDANCE = {'attended':'已出勤', 'absent':'未出勤', 'clear':'清除登记'}


def roster(c, actor, event):
    rows = team_events.attendance_roster(c,event,actor)
    return [dict(id=r['id'], name=r['name'], real_name=r['real_name'], attendance=r['attendance'],
                 leave_status=r['leave_status'], reason=r['reason'] if r['leave_status']=='active' else None,
                 timely=r['timely'] if r['leave_status']=='active' else None) for r in rows]


def attendance_form(c, actor, stamp, event, member=None, attendance=None, delivery='apply'):
    game = event_by_ref(c,event)
    people = roster(c,actor,game)
    if not game.can_record(dt.datetime.fromisoformat(stamp)):
        raise ValueError('这场暂未开放出勤登记，可查询当前请假和出勤名单。')
    members = [dict(value=str(p['id']),label=p['name']+(' · '+p['real_name'] if p['real_name'] else '')) for p in people]
    fields = [select('member','队员',members,member),
              select('attendance','出勤状态',[dict(value=k,label=v) for k,v in ATTENDANCE.items()],attendance)]
    return form('attendance','登记出勤','保存出勤',fields,delivery,event=event,
                detail=game.start.strftime('%Y-%m-%d %H:%M')+' · '+game.title)


def reward_form(c, uid, operation, target=None, query='', delivery='apply'):
    if not isinstance(query,str):
        raise ValueError('请填写礼品名称。')
    query = query.strip()
    if operation=='redeem':
        options = [dict(value=str(r['id']),label=f"{r['name']} · {r['cost']} 积分",cost=r['cost'])
                   for r in reward_shop.catalog(c) if r['stock']>0 and query in r['name']]
        return form('redeem','积分兑换','兑换礼品',[select('reward','礼品',options,target,choose_single=bool(query))],delivery,
                    detail=f'当前可用 {reward_shop.balance(c,uid)} 积分')
    if operation=='cancel':
        options = [dict(value=str(r['id']),label=f"#{r['id']} · {r['name']} · {r['cost']} 积分")
                   for r in reward_shop.orders(c,uid) if r['status']=='pending' and query in r['name']]
        return form('cancel_order','取消兑换','取消并退回积分',
                    [select('order','待领取的兑换',options,target,choose_single=bool(query))],delivery)
    raise ValueError('请选择兑换礼品或取消订单。')


def apply(c, actor, action, submitted, stamp):
    fields = form_values(action,submitted)
    uid, op = actor['id'], action['operation']
    instant = dt.datetime.fromisoformat(stamp)
    if op in ('leave_save','leave_update','leave_cancel'):
        selected = fields['event']
        event = event_by_ref(c,selected['value'])
        if event.start != dt.datetime.fromisoformat(selected['start']):
            raise BadRequest('场次已改期，请按新的时间重新选择。')
        result = team_events.change_leave(c,event,uid,op.removeprefix('leave_'),fields.get('reason',''),instant)
        return dict(text=selected['label']+' · '+result, label='查看我的请假', href=f'../leave#{event.kind}-{event.id}')
    if op=='attendance':
        event = event_by_ref(c,action['event'])
        status = fields['attendance']['value']
        name = team_events.record_attendance(c,event,actor,int(fields['member']['value']),status,instant)
        href = f'../training-sessions/{event.id}' if event.kind=='training' else f'../matches/{event.id}/attendance'
        return dict(text=f'{event.title} · {name} · {ATTENDANCE[status]}',label='查看出勤表',href=href)
    if op=='redeem':
        reward = fields['reward']
        order = reward_shop.redeem(c,uid,int(reward['value']),stamp,reward['cost'])
        text = f"兑换 #{order} 已提交 · {reward['label']} · 待领取"
    elif op=='cancel_order':
        order = fields['order']['value']
        refund = reward_shop.cancel(c,uid,int(order),stamp)
        text = f'兑换 #{order} 已取消，已退回 {refund} 积分。'
    else:
        raise ValueError('未知的队务操作。')
    return dict(text=text,label='查看我的兑换',href='../rewards/orders')
