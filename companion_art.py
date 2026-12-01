"""Original illustrations and the mascot's own posts in the club feed."""
import datetime as dt
import hashlib
import json
import re
from pathlib import Path


PACK = json.loads(Path(__file__).with_name('companion_art.json').read_text(encoding='utf-8'))
ART = PACK['art']
REQUEST = re.compile(PACK['request'], re.I)
HOLD = re.compile(PACK['hold'], re.I)
DIARY_ASK = re.compile(PACK['diary_ask'])
DIARY_PUBLISH = re.compile(PACK['diary_publish'])
DIARY_SUBJECT = re.compile(PACK['diary_subject'])
MEMBER_DIARY = re.compile(PACK['diary_own_member'])
DIARY_ART = {key: item for key,item in ART.items() if item.get('diary')}
SENSITIVE_REPORT = re.compile('受伤|伤退|重伤|送医|骨折|脑震荡|悼念|默哀|逝世')


def wants_moment(question):
    return bool(question and REQUEST.search(question) and not HOLD.search(question))


def diary_intent(question):
    if not question or MEMBER_DIARY.search(question):
        return None
    if not HOLD.search(question) and DIARY_SUBJECT.search(question) and (REQUEST.search(question) or DIARY_PUBLISH.search(question)):
        return 'publish'
    return 'ask' if DIARY_ASK.search(question) else None


def init_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS companion_moments (
        id INTEGER PRIMARY KEY, origin TEXT UNIQUE NOT NULL, artwork TEXT NOT NULL,
        caption TEXT NOT NULL, created TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)''')
    db.execute('''CREATE TABLE IF NOT EXISTS companion_moment_likes (
        post_id INTEGER NOT NULL REFERENCES companion_moments(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id), created TEXT NOT NULL, PRIMARY KEY(post_id,user_id))''')
    db.execute('''CREATE TABLE IF NOT EXISTS companion_moment_replies (
        id INTEGER PRIMARY KEY, post_id INTEGER NOT NULL REFERENCES companion_moments(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id), content TEXT NOT NULL, created TEXT NOT NULL)''')
    db.execute('CREATE INDEX IF NOT EXISTS companion_moment_replies_post ON companion_moment_replies(post_id,id)')


def init_outbox(db):
    db.execute('''CREATE TABLE IF NOT EXISTS companion_diaries (
        day TEXT PRIMARY KEY, artwork TEXT NOT NULL, caption TEXT NOT NULL)''')
    db.execute('''CREATE TABLE IF NOT EXISTS moment_requests (
        origin TEXT PRIMARY KEY, source INTEGER UNIQUE REFERENCES messages(id),
        topic TEXT NOT NULL, post_id INTEGER, diary_day TEXT REFERENCES companion_diaries(day))''')
    if 'diary_day' not in {row[1] for row in db.execute('PRAGMA table_info(moment_requests)')}:
        db.execute('ALTER TABLE moment_requests ADD COLUMN diary_day TEXT REFERENCES companion_diaries(day)')
    db.execute('CREATE INDEX IF NOT EXISTS moment_requests_pending ON moment_requests(post_id) WHERE post_id IS NULL')


def enqueue(db, origin, topic, source=None, diary_day=None):
    db.execute('INSERT OR IGNORE INTO moment_requests(origin,topic,source,diary_day) VALUES(?,?,?,?)',
               (origin,topic,source,diary_day))


def daily_diary(db, day, topic='', events=None):
    entry=db.execute('SELECT * FROM companion_diaries WHERE day=?',(day,)).fetchone()
    if entry:
        return entry
    if events is None:
        snapshot=db.execute('SELECT snapshot FROM notice_watch WHERE id=1').fetchone()
        events=json.loads(snapshot[0]) if snapshot else {}
    sessions=[e['title'] for e in events.values() if e['kind']=='session' and e['status']=='open'
              and (e['day']==day or e.get('ends_at','')[:10]==day)]
    date=dt.date.fromisoformat(day)
    week=(date-dt.timedelta(days=date.weekday())).isoformat()
    plan=[text for e in events.values() if e['kind']=='plan' and e['day']==week for text in [e['title'],*e['drills']]]
    history={row['artwork']:row for row in db.execute(
        'SELECT artwork,MAX(day) AS last,COUNT(*) AS times FROM companion_diaries GROUP BY artwork')}
    candidates=DIARY_ART
    for context in (topic,' '.join(sessions),' '.join(plan)):
        matches=[key for key,art in DIARY_ART.items() if re.search(art['match'],context,re.I)]
        if matches:
            candidates=matches
            break
    art=min(candidates,key=lambda key:(history[key]['last'] if key in history else '',
                                       hashlib.sha256((day+'/'+key).encode()).digest()))
    lines=DIARY_ART[art]['diary']
    caption=lines[(history[art]['times'] if art in history else 0)%len(lines)]
    db.execute('INSERT INTO companion_diaries(day,artwork,caption) VALUES(?,?,?)',(day,art,caption))
    return {'day':day,'artwork':art,'caption':caption}


def after_training(db, events, stamp):
    day=stamp.date().isoformat()
    finished=[e for e in events.values() if e['kind']=='session' and e['status']=='open'
              and e['ends_at'][:10]==day and e['ends_at']<=stamp.isoformat(timespec='seconds')]
    origin='diary/'+day
    if not finished or db.execute('SELECT 1 FROM moment_requests WHERE origin=?',(origin,)).fetchone():
        return
    daily_diary(db,day,' '.join(e['title'] for e in finished),events)
    enqueue(db,origin,'',diary_day=day)


def report_themes(report):
    if SENSITIVE_REPORT.search(report):
        return None
    return [art['title'] for art in ART.values() if re.search(art['match'],report,re.I)]


def from_event(db, key, previous, event):
    if event['kind']=='plan' and previous is None:
        enqueue(db, key, '战术 '+' '.join([event['title'], *event['drills']]))
    elif event['kind']=='game' and previous and previous['status']!='finished' and event['status']=='finished':
        themes=event.get('art_themes',[])
        if themes is None:
            return
        topic='零封 看台' if 0 in event['score'] else '看台 助威 替补'
        enqueue(db, key, ' '.join(themes) or topic)


def choose_art(topic, origin, last_used):
    exact=[key for key,art in ART.items() if art['title'] in topic]
    related=[key for key,art in ART.items() if re.search(art['match'],topic,re.I)]
    return min(exact or related or ART, key=lambda key: (
        last_used.get(key,0), hashlib.sha256((origin+'/'+key).encode()).digest()))


class MomentPublisher:
    def __init__(self, room, club_db, now):
        self.room, self.club_db, self.now = room, club_db, now

    def publish(self, origin, topic, diary=None):
        with self.club_db() as db:
            db.execute('BEGIN IMMEDIATE')
            existing=db.execute('SELECT id,artwork FROM companion_moments WHERE origin=?',(origin,)).fetchone()
            if existing:
                return existing['id'], existing['artwork']
            if diary:
                art,caption=diary['artwork'],diary['caption']
            else:
                history=dict(db.execute('SELECT artwork,MAX(id) FROM companion_moments GROUP BY artwork'))
                art=choose_art(topic,origin,history)
                caption=ART[art]['caption']
            post=db.execute('INSERT INTO companion_moments(origin,artwork,caption,created) VALUES(?,?,?,?)',
                            (origin,art,caption,self.now()))
            return post.lastrowid,art

    def one(self):
        with self.room.connection() as db:
            request=db.execute('SELECT origin,topic,source,diary_day FROM moment_requests WHERE post_id IS NULL ORDER BY rowid LIMIT 1').fetchone()
            diary=db.execute('SELECT * FROM companion_diaries WHERE day=?',(request['diary_day'],)).fetchone() if request and request['diary_day'] else None
        if not request:
            return False
        origin='diary/'+diary['day'] if diary else request['origin']
        post_id,art=self.publish(origin,request['topic'],diary)
        with self.room.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            updated=db.execute('UPDATE moment_requests SET post_id=? WHERE origin=? AND post_id IS NULL',
                               (post_id,request['origin'])).rowcount
            if updated and request['source'] is not None:
                if diary:
                    with self.club_db() as club:
                        hidden=club.execute('SELECT hidden FROM companion_moments WHERE id=?',(post_id,)).fetchone()[0]
                    self.room.append_reply(db,request['source'],'今天那条训练日记已经收起来了。' if hidden else diary['caption'],
                                           'text' if hidden else 'moment')
                else:
                    self.room.append_reply(db,request['source'],'发了，《'+ART[art]['title']+'》。','moment')
        return True
