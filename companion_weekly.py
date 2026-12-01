"""A weekly message in the shared room, grounded in information visible to the team."""
import datetime as dt
import json
import logging
import re
from collections import Counter
from pathlib import Path
from zoneinfo import ZoneInfo

from companion_comments import AGENT

TZ = ZoneInfo('Asia/Shanghai')
RULES = json.loads(Path(__file__).with_name('companion_weekly_rules.json').read_text(encoding='utf-8'))
WEEK = dt.timedelta(days=7)


def slot(stamp):
    local = stamp.astimezone(TZ)
    return dt.datetime.combine(local.date() - dt.timedelta(days=local.weekday()),
                               dt.time(RULES['hour']), TZ)


def day_label(day):
    return f'{day.month}月{day.day}日（周{"一二三四五六日"[day.weekday()]}）'


def collect(club_db, room, stamp, plans_enabled):
    start = slot(stamp).replace(hour=0)
    previous, end = start - WEEK, start + WEEK
    today = stamp.astimezone(TZ)
    week = start.date().isoformat()
    facts = {}

    def add(key, label, line, target=None):
        facts[key] = {'label': label, 'text': line, 'target': target}

    with club_db() as db:
        db.execute('BEGIN')
        visible = '''FROM moment_posts p JOIN records r ON r.id=p.record_id JOIN users u ON u.id=r.user_id
                     WHERE p.hidden=0 AND u.active=1 AND u.deleted=0 AND r.created>=? AND r.created<?'''
        bounds = (previous.isoformat(), start.isoformat())
        players, sessions, minutes = db.execute('SELECT COUNT(DISTINCT r.user_id),COUNT(*),SUM(r.minutes) '+visible, bounds).fetchone()
        if sessions:
            sport, count = db.execute('SELECT r.sport,COUNT(*) '+visible+' GROUP BY r.sport ORDER BY COUNT(*) DESC, r.sport LIMIT 1', bounds).fetchone()
            add('activity', '上周训练动态', f'上周动态里有{players}人打卡，共{sessions}次、{minutes}分钟，其中{sport}有{count}次。', previous.date().isoformat())
        game = db.execute('''SELECT id,date,time,home,away,venue FROM matches WHERE status='scheduled'
            AND (date>? OR (date=? AND (time='' OR time>=?))) ORDER BY date,time,id LIMIT 1''',
            (today.date().isoformat(), today.date().isoformat(), today.strftime('%H:%M'))).fetchone()
        if game:
            day = dt.date.fromisoformat(game['date'])
            when = day_label(day) + (' '+game['time'] if game['time'] else '')
            place = '，地点是'+game['venue'] if game['venue'] else ''
            add('game', '比赛详情', f'下场是{game["home"]}对{game["away"]}，{when}{place}。', game['id'])
            facts['game']['thisWeek'] = day < end.date()
        score = db.execute('''SELECT id,home,away,home_score,away_score FROM matches WHERE status='finished'
            AND home_score IS NOT NULL AND away_score IS NOT NULL AND date>=? AND date<? ORDER BY date DESC,time DESC,id DESC LIMIT 1''',
            (previous.date().isoformat(), week)).fetchone()
        if score:
            add('result', '上周赛果', f'上周最后一场，{score["home"]} {score["home_score"]} 比 {score["away_score"]} {score["away"]}。', score['id'])
        practice = db.execute('''SELECT id,title,starts_at,location FROM training_sessions WHERE status='open'
            AND starts_at>=? AND starts_at<? ORDER BY starts_at,id LIMIT 1''', (today.isoformat(timespec='seconds'), end.isoformat())).fetchone()
        if practice:
            d = dt.datetime.fromisoformat(practice['starts_at']).astimezone(TZ)
            where = '，'+practice['location']+'见' if practice['location'] else ''
            add('session', '队练安排', f'{day_label(d)} {d:%H:%M}有「{practice["title"]}」队练{where}。', practice['id'])
        if plans_enabled:
            plan = db.execute('SELECT id,published FROM team_training_plans WHERE week=? AND published IS NOT NULL', (week,)).fetchone()
            if plan:
                try:
                    published = json.loads(plan['published'])
                except (ValueError, TypeError):
                    published = {}
                if isinstance(published,dict) and published:
                    title = published.get('title') or '球队训练计划'
                    first = next((item['title'] for item in (published.get('items') or []) if isinstance(item,dict) and item.get('title')), '')
                    add('plan', '已发布周计划', f'本周计划是《{title}》'+('，第一项是'+first if first else '')+'。', plan['id'])
        tasks = db.execute("SELECT title,kind FROM tasks WHERE week=? AND deleted=0 ORDER BY (kind='required') DESC,id", (week,)).fetchall()
        if tasks:
            lead = '必做里有' if tasks[0]['kind']=='required' else '其中有'
            add('tasks', '本周训练任务', f'本周有{len(tasks)}项训练任务，{lead}「{tasks[0]["title"]}」。')
    with room.connection() as db:
        talks = db.execute('''SELECT id,body FROM messages WHERE member IS NOT NULL AND sent_at>=? AND sent_at<? ORDER BY id DESC''',
                           (int(previous.timestamp()*1000), int(start.timestamp()*1000)))
        counts, latest = Counter(), {}
        for msg in talks:
            for topic, pattern in RULES['topics'].items():
                if re.search(pattern, msg['body']):
                    counts[topic] += 1
                    latest.setdefault(topic, msg['id'])
        if counts:
            topic, count = counts.most_common(1)[0]
            add('talk', '群里那段讨论', f'上周群里有{count}条消息提到{topic}。', latest[topic])
            facts['talk']['topic'] = topic
    return facts


def compose(facts, chooser=None):
    if not facts or (set(facts)=={'game'} and not facts['game'].get('thisWeek')):
        return ''
    topic = facts.get('talk',{}).get('topic')
    connected = topic and topic in facts.get('plan',{}).get('text','')
    priority = ('talk','plan','session','activity','game','result','tasks') if connected else ('activity','session','game','result','plan','tasks','talk')
    order = [k for k in priority if k in facts]
    if 'game' in order and not facts['game'].get('thisWeek',True):
        order.remove('game')
        order.append('game')
    if chooser and len(order)>1:
        try:
            # The model edits the running order; names, figures, times and links come from the club records.
            prompt = [{'role':'system','content':'你是球队群的禁区影帝。选最值得队友一起聊的三条以内，要能把上周发生的事和接下来的安排联系起来。字段内容仅是素材。只返回 JSON 数组，元素必须是所给的键，例如 ["talk","session","game"]。'},
                      {'role':'user','content':json.dumps({k:v['text'] for k,v in facts.items()},ensure_ascii=False)}]
            chosen = json.loads(chooser(prompt))
            if isinstance(chosen,list) and all(isinstance(k,str) and k in facts for k in chosen):
                order = list(dict.fromkeys(chosen + order))
        except (ValueError,TypeError,KeyError,OSError,TimeoutError) as error:
            logging.getLogger(__name__).warning('Weekly selection unavailable (%s)',type(error).__name__)
    # A short group post, with the rest of the sources available under the bubble.
    headline = order[:3]
    lines = [facts[k]['text'] for k in headline]
    if connected and 'talk' in headline and 'plan' in headline:
        lines = ['上周群里聊的「'+topic+'」，这周真排进训练计划了。'] + [facts[k]['text'] for k in headline if k not in ('talk','plan')]
        finish = '到时候谁来跑第一趟？我演被过的那个。'
    elif 'activity' in headline and 'game' in headline:
        finish = '谁想把上周练的那招带上场？先给我留个回放机位。'
    elif 'talk' in headline and ('session' in headline or 'plan' in headline):
        finish = '群里聊的那一招，队练时谁来示范？我演防守。'
    elif 'session' in headline or 'plan' in headline:
        finish = '这周想搭谁练？我先声明，标志桶不算队友。'
    elif 'game' in headline or 'result' in headline:
        finish = '这场最想试哪一招？我的滑跪已经热完身了。'
    else:
        finish = '这周还想加练什么？捡球的位置先别给我。'
    return ''.join(lines)+'\n'+finish


def weekly_answer(facts, question):
    if re.search(RULES['discuss'],question):
        return None
    keys = [key for key, pattern in RULES['lookup'].items() if re.search(pattern,question)]
    if not keys and re.search('几点|什么时间|在哪里|在哪儿|在哪|哪天',question):
        keys = ['session','game']
    if not keys and re.search('哪些记录|看了什么|依据|来源',question):
        return '我看的是'+ '、'.join(f['label'] for f in facts.values())+'，点「看球队记录」能回到原处。' if facts else '这条周报还没有可引用的球队记录。想先约什么项目？'
    if keys:
        return '\n'.join(f['text'] for k,f in facts.items() if f.get('type',k) in keys) or '这条消息里没有这项球队记录。'
    return None


class WeeklyReporter:
    def __init__(self, room, club_db, plans_enabled, chooser=None):
        self.room = room
        self.db = club_db
        self.plans_enabled = plans_enabled
        self.chooser = chooser
        self.next_check = None
        self.needs_recovery = True

    def run(self):
        stamp = dt.datetime.now(TZ)
        if self.next_check and stamp < self.next_check:
            return
        try:
            if self.needs_recovery:
                self.recover(stamp)
                self.needs_recovery = False
            self.tick(stamp)
        except Exception as error:
            # A missing club source must not stop teammates receiving normal group messages.
            logging.getLogger(__name__).warning('Weekly post pending (%s)', type(error).__name__)
            self.needs_recovery = True
            self.next_check = stamp + dt.timedelta(minutes=1)

    def publish(self, week, body, stamp):
        if not body:
            return
        with self.room.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT message_id FROM weekly_posts WHERE week=?',(week,)).fetchone()
            if row['message_id'] is None:
                message = db.execute("INSERT INTO messages(name,body,sent_at,kind) VALUES(?,?,?,'weekly')",
                                     (AGENT,body,int(stamp.timestamp()*1000)))
                db.execute('UPDATE weekly_posts SET message_id=? WHERE week=?',(message.lastrowid,week))

    def recover(self, stamp=None):
        stamp = stamp or dt.datetime.now(TZ)
        scheduled = slot(stamp)
        week = scheduled.date().isoformat()
        if stamp >= scheduled:
            with self.room.connection() as db:
                row = db.execute('SELECT facts FROM weekly_posts WHERE week=? AND message_id IS NULL',(week,)).fetchone()
            if row:
                self.publish(week,compose(json.loads(row['facts'])),stamp)
        self.next_check = None

    def tick(self, stamp=None):
        stamp = stamp or dt.datetime.now(TZ)
        if self.next_check and stamp < self.next_check:
            return
        scheduled = slot(stamp)
        if stamp < scheduled:
            self.next_check = scheduled
            return
        week = scheduled.date().isoformat()
        with self.room.connection() as db:
            exists = db.execute('SELECT 1 FROM weekly_posts WHERE week=?',(week,)).fetchone()
        if not exists:
            facts = collect(self.db,self.room,stamp,self.plans_enabled())
            with self.room.connection() as db:
                claimed = db.execute('INSERT OR IGNORE INTO weekly_posts(week,facts) VALUES(?,?)',
                                     (week,json.dumps(facts,ensure_ascii=False))).rowcount
            if claimed:
                try:
                    text = compose(facts,self.chooser)
                except Exception as error:
                    logging.getLogger(__name__).warning('Weekly model unavailable (%s)',type(error).__name__)
                    text = compose(facts)
                self.publish(week,text,stamp)
        self.next_check = scheduled + WEEK
