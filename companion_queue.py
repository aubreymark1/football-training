"""One authenticated club room and its single background model queue."""
import fcntl
import datetime as dt
import hashlib
import json
import logging
import re
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
import companion_art
from companion_notices import addressed_logistics, latest_notice_facts
from companion_weekly import RULES as WEEKLY_RULES, TZ, weekly_answer
from companion_stickers import REACTIONS, STICKERS, attachment, authored_reply, for_context, read_model_reply


PATTERNS = {key: re.compile(value, re.I) for key, value in
            json.loads(Path(__file__).with_name("companion_intents.json").read_text(encoding="utf-8")).items()}
AGENT = "禁区影帝"


class RequestConflict(Exception):
    pass


class QuoteNotFound(Exception):
    pass


def member_tag_pattern(names):
    choices = '|'.join(re.escape(name) for name in sorted(names,key=len,reverse=True))
    return rf'(?<![A-Za-z0-9_.+@＠-])[@＠]({choices})(?![A-Za-z0-9_])'


def resolve_member_mentions(body, roster):
    names = {row['name']:row['id'] for row in roster if row['name'] not in (AGENT,'影帝')
             and ('@'+row['name'] in body or '＠'+row['name'] in body)}
    if not names:
        return []
    matches = re.finditer(member_tag_pattern(names),body)
    return [{'name':name,'id':names[name]} for name in dict.fromkeys(match[1] for match in matches)]


def addressed_question(body, mentions=()):
    actor = PATTERNS["mention"]
    if mentions:
        # A teammate's nickname may start with the mascot's nickname.
        actor = re.compile(f'(?!{member_tag_pattern(p["name"] for p in mentions)}){actor.pattern}',actor.flags)
    if actor.search(body):
        return actor.sub("", body).strip(" ，,、") or "在吗？"
    return None


def uses_card(question):
    return bool(PATTERNS["workout"].search(question) or
                (PATTERNS["card"].search(question) and not PATTERNS["conversation"].search(question)))


class ChatQueue:
    def __init__(self, directory: Path, agent=None, *, submit_action=None):
        self.agent = agent
        self.submit_action = submit_action or (agent.submit_member_action if agent else None)
        # A new store gives the shared room a clean history, including on upgrade.
        self.path = directory / "companion-team.sqlite3"
        self.wake = threading.Event()
        with self.connection() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript("""
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY, member INTEGER, name TEXT NOT NULL, body TEXT NOT NULL,
                    sent_at INTEGER NOT NULL, kind TEXT NOT NULL, token TEXT, photo BLOB, preview BLOB, digest TEXT,
                    reply_to INTEGER UNIQUE REFERENCES messages(id), quoted_id INTEGER REFERENCES messages(id), UNIQUE(member,token)
                );
                CREATE TABLE IF NOT EXISTS calls (
                    source INTEGER PRIMARY KEY REFERENCES messages(id), member INTEGER NOT NULL,
                    status TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS member_submissions (
                    source INTEGER NOT NULL REFERENCES messages(id), slot INTEGER NOT NULL, PRIMARY KEY(source,slot)
                );
                CREATE INDEX IF NOT EXISTS call_queue ON calls(status,source);
                CREATE TABLE IF NOT EXISTS weekly_posts (
                    week TEXT PRIMARY KEY, facts TEXT NOT NULL, message_id INTEGER UNIQUE REFERENCES messages(id)
                );
                CREATE TABLE IF NOT EXISTS room_notices (
                    message_id INTEGER PRIMARY KEY REFERENCES messages(id), facts TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS notice_watch (
                    id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL, cursor INTEGER NOT NULL, answers TEXT NOT NULL
                );
                CREATE VIEW IF NOT EXISTS room_post_sources AS
                    SELECT week,facts,message_id FROM weekly_posts WHERE message_id IS NOT NULL
                    UNION ALL SELECT NULL,facts,message_id FROM room_notices;
                CREATE TABLE IF NOT EXISTS reactions (
                    message_id INTEGER NOT NULL REFERENCES messages(id), symbol TEXT NOT NULL, member INTEGER NOT NULL,
                    PRIMARY KEY(message_id,symbol,member)
                );
                CREATE TABLE IF NOT EXISTS reaction_updates (
                    message_id INTEGER PRIMARY KEY REFERENCES messages(id), revision INTEGER NOT NULL UNIQUE
                );
            """)
            db.execute('BEGIN IMMEDIATE')
            companion_art.init_outbox(db)
            columns = {row['name'] for row in db.execute('PRAGMA table_info(messages)')}
            if 'quoted_id' not in columns:
                db.execute('ALTER TABLE messages ADD COLUMN quoted_id INTEGER REFERENCES messages(id)')
            if 'agent_data' not in columns:
                db.execute('ALTER TABLE messages ADD COLUMN agent_data TEXT')
            if 'sticker' not in columns:
                db.execute('ALTER TABLE messages ADD COLUMN sticker TEXT')
            if 'sticker_caption' not in columns:
                db.execute('ALTER TABLE messages ADD COLUMN sticker_caption TEXT')
            if 'mentions' not in columns:
                db.execute('ALTER TABLE messages ADD COLUMN mentions TEXT')
            db.execute('CREATE INDEX IF NOT EXISTS sticker_history ON messages(sticker,id) WHERE sticker IS NOT NULL')

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    @staticmethod
    def append_reply(db, source, body, kind="text", sticker=None, caption=None, agent_data=None):
        db.execute("""INSERT INTO messages(member,name,body,sent_at,kind,reply_to,sticker,sticker_caption,agent_data)
                      VALUES(NULL,?,?,?,?,?,?,?,?)""", (AGENT, body, int(time.time()*1000), kind, source, sticker, caption,
                      json.dumps(agent_data,ensure_ascii=False) if agent_data else None))

    def post(self, member, name, token, body, photo=None, preview=None, model_ready=True, quote=None, mentions=None):
        question = addressed_question(body,mentions)
        digest = hashlib.sha256(photo).hexdigest() if photo else None
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            old = db.execute("SELECT id,body,digest,quoted_id FROM messages WHERE member=? AND token=?",
                             (member, token)).fetchone()
            if old:
                if old["body"] != body or old["digest"] != digest or old["quoted_id"] != quote:
                    raise RequestConflict
                return old["id"]
            source_kind, direct, quoted_sticker, quoted_text = None, None, None, None
            if quote is not None:
                target = db.execute('''SELECT m.member,m.kind,m.sticker,m.body,m.sticker_caption,w.facts FROM messages m LEFT JOIN room_post_sources w
                    ON w.message_id=m.id WHERE m.id=?''', (quote,)).fetchone()
                if target is None:
                    raise QuoteNotFound
                source_kind = target['kind']
                quoted_sticker = target['sticker']
                quoted_text = target['sticker_caption'] or target['body']
                if target['member'] is None and body and question is None:
                    question = body
                if not self.agent and source_kind in ('weekly','notice') and question and not re.search(WEEKLY_RULES['create'],question) and not PATTERNS['workout'].search(question):
                    facts = json.loads(target['facts'])
                    if source_kind=='notice':
                        facts = latest_notice_facts(db, facts)
                    direct = weekly_answer(facts, question)
            elif not self.agent and question is not None:
                direct = addressed_logistics(db, question)
            sent_at=int(time.time()*1000)
            art_request, show_card, sticker_reply = False, False, None
            if self.agent is None or not model_ready:
                diary=companion_art.diary_intent(question)
                art_request=diary=='publish' or companion_art.wants_moment(question)
                if diary:
                    day=dt.datetime.fromtimestamp(sent_at/1000,TZ).date().isoformat()
                    entry=companion_art.daily_diary(db,day,question)
                    if diary=='ask':
                        direct=entry['caption']
                elif art_request and companion_art.MEMBER_DIARY.search(question):
                    art_request=False
                    direct='你的训练可以在打卡时发到动态，我把署名留给你。'
                show_card = question is not None and uses_card(question) and (source_kind not in ('weekly','notice') or bool(re.search(WEEKLY_RULES['create'],question)) or PATTERNS['workout'].search(question))
                sticker_reply = authored_reply(question, quoted_sticker, quoted_text, db) if direct is None and not art_request else None
            use_model = question is not None and not art_request and direct is None and not sticker_reply and not show_card and model_ready
            row = db.execute("""INSERT INTO messages(member,name,body,sent_at,kind,token,photo,preview,digest,quoted_id,mentions)
                                VALUES(?,?,?,?,'text',?,?,?,?,?,?)""",
                             (member, name, body, sent_at, token, photo, preview, digest,quote,
                              json.dumps(mentions,ensure_ascii=False) if mentions is not None else None))
            source = row.lastrowid
            if question is not None:
                if art_request:
                    companion_art.enqueue(db, f'room/{member}/{token}', question, source, day if diary else None)
                elif direct is not None:
                    self.append_reply(db, source, direct)
                elif sticker_reply:
                    line, sticker, caption = sticker_reply
                    self.append_reply(db, source, line, "sticker", sticker, caption)
                elif show_card:
                    self.append_reply(db, source, question, "card")
                elif model_ready:
                    db.execute("INSERT INTO calls VALUES(?,?,'queued')", (source, member))
                else:
                    self.append_reply(db, source, "模型服务尚未连接，这条提问已经留在群里。", "error")
        if use_model or art_request:
            self.wake.set()
        return source

    @staticmethod
    def reaction_states(db, revisions, member):
        states = {item_id: {'id': item_id, 'revision': rev, 'items': []} for item_id, rev in revisions}
        if states:
            marks = ','.join('?' for _ in states)
            for row in db.execute(f'''SELECT message_id,symbol,COUNT(*),MAX(member IS ?) FROM reactions
                    WHERE message_id IN ({marks}) GROUP BY message_id,symbol''', (member,*states)):
                states[row[0]]['items'].append({'key':row[1], 'count':row[2], 'mine':bool(row[3])})
        return list(states.values())

    def react(self, message_id, member, symbol, active):
        if symbol not in REACTIONS:
            raise ValueError('unknown reaction')
        with self.connection() as db:
            db.execute('BEGIN IMMEDIATE')
            if not db.execute('SELECT 1 FROM messages WHERE id=?', (message_id,)).fetchone():
                raise LookupError('message')
            args = (message_id, symbol, member)
            if active:
                changed = db.execute('INSERT OR IGNORE INTO reactions VALUES(?,?,?)', args).rowcount
            else:
                changed = db.execute('DELETE FROM reactions WHERE message_id=? AND symbol=? AND member=?', args).rowcount
            if changed:
                db.execute('''INSERT INTO reaction_updates VALUES(?,(SELECT COALESCE(MAX(revision),0)+1 FROM reaction_updates))
                    ON CONFLICT(message_id) DO UPDATE SET revision=excluded.revision''', (message_id,))
            row = db.execute('SELECT revision FROM reaction_updates WHERE message_id=?', (message_id,)).fetchone()
            return self.reaction_states(db, [(message_id,row[0] if row else 0)], member)[0]

    def feed(self, after, reactions_after=0, member=None, *, latest=None, before=None, around=None):
        page_size = 100 if latest is None else latest
        order = "ASC" if latest is None else "DESC"
        with self.connection() as db:
            db.execute("BEGIN")
            # Deliver the owner's reply together with its actual result, including on reload.
            pending = db.execute('''SELECT min(m.id) FROM member_submissions w JOIN messages q ON q.id=w.source
                                    JOIN messages m ON m.reply_to=q.id WHERE q.member=?''', (member,)).fetchone()[0]
            ceiling = min(pending or 2**63-1, before or 2**63-1)
            if around is not None:
                following = db.execute('SELECT id FROM messages WHERE id>=? AND id<? ORDER BY id LIMIT 1 OFFSET ?',
                                       (around, ceiling, page_size//2)).fetchone()
                if following:
                    ceiling = following[0] + 1
            rows = db.execute("""SELECT m.id,m.member,m.name,m.body,m.sent_at AS sentAt,m.kind,m.sticker,m.sticker_caption AS stickerCaption,
                            m.photo IS NOT NULL AS hasPhoto,m.reply_to AS replyTo,m.quoted_id AS quote,q.member AS requester,m.mentions,
                            w.week,w.facts,a.post_id AS momentId,
                            CASE WHEN q.member IS NOT ? AND json_extract(m.agent_data,'$.private')=1 THEN q.name END AS privateFor,
                            CASE WHEN q.member=? OR json_extract(m.agent_data,'$.private')=0 THEN m.agent_data END AS payload
                         FROM messages m LEFT JOIN messages q ON q.id=m.reply_to
                         LEFT JOIN room_post_sources w ON w.message_id=m.id
                         LEFT JOIN moment_requests a ON a.source=m.reply_to AND m.kind='moment'
                         WHERE m.id>? AND m.id<? ORDER BY m.id """ + order + " LIMIT ?",
                              (member, member, after, ceiling, page_size + 1)).fetchall()
            page = rows[:page_size]
            working = pending or db.execute("SELECT 1 FROM calls WHERE status IN ('queued','running') LIMIT 1").fetchone()
            if latest is None:
                changes = db.execute('SELECT message_id,revision FROM reaction_updates WHERE revision>? ORDER BY revision LIMIT 101',
                                     (reactions_after,)).fetchall()
                more = len(rows)>page_size or len(changes)>100
                changes = changes[:100]
                cursor = changes[-1]['revision'] if changes else reactions_after
            else:
                cursor = db.execute('SELECT coalesce(max(revision),0) FROM reaction_updates').fetchone()[0]
                marks = ','.join('?' for row in page)
                changes = db.execute(f'SELECT message_id,revision FROM reaction_updates WHERE message_id IN ({marks})',
                                     [row['id'] for row in page]).fetchall() if page else []
                more = False
            reactions = self.reaction_states(db, changes, member)
            context = self.reference_context(db, page, member)
        messages = []
        for row in (page if latest is None else reversed(page)):
            item = dict(row)
            mentions = item.pop('mentions')
            if mentions is not None:
                item['mentions'] = json.loads(mentions)
            payload = item.pop('payload')
            if payload:
                item.update(json.loads(payload))
            if item['privateFor']:
                item['body'] = '影帝已私下回复'+item['privateFor']
            elif item['member'] is None and item['kind'] in ('text','agent','sticker') and item['body']:
                body, sticker, caption = read_model_reply(item['body'])
                if sticker:
                    item['body'] = body
                    if not item['sticker']:
                        item.update(sticker=sticker,stickerCaption=caption)
            facts = item.pop('facts')
            if facts:
                item['facts'] = json.loads(facts)
            for key in ('quote', 'replyTo'):
                if item[key] in context:
                    item['quoteContext' if key == 'quote' else 'replyContext'] = context[item[key]]
            messages.append(item)
        result = {"messages": messages, "more": more, "working": bool(working), "reactions": reactions, "reactionCursor": cursor}
        if latest is not None:
            result["older"] = messages[0]["id"] if len(rows)>page_size else None
        return result

    @staticmethod
    def reference_context(db, page, member):
        # A quote or the question behind a card can precede the currently loaded window.
        references = {row[key] for row in page for key in ('quote', 'replyTo')} - {None} - {row['id'] for row in page}
        if not references:
            return {}
        marks = ','.join('?' for source in references)
        rows = db.execute(f'''SELECT m.id,m.member,m.name,m.kind,m.quoted_id AS quote,m.photo IS NOT NULL AS hasPhoto,
                    coalesce(CASE WHEN q.member=? THEN json_extract(m.agent_data,'$.sticker') END,m.sticker) AS sticker,
                    coalesce(CASE WHEN q.member=? THEN json_extract(m.agent_data,'$.stickerCaption') END,m.sticker_caption) AS stickerCaption,
                    CASE WHEN q.member=? OR json_extract(m.agent_data,'$.private')=0 THEN coalesce(json_extract(m.agent_data,'$.body'),m.body)
                         WHEN json_extract(m.agent_data,'$.private')=1 THEN '影帝已私下回复'||q.name
                         ELSE m.body END AS body
                    FROM messages m LEFT JOIN messages q ON q.id=m.reply_to WHERE m.id IN ({marks})''', (member,member,member,*references))
        return {row['id']: dict(row) for row in rows}

    def photo(self, message_id, original_for=None):
        with self.connection() as db:
            if original_for is not None:
                row = db.execute("SELECT photo FROM messages WHERE id=? AND member=?",
                                 (message_id, original_for)).fetchone()
            else:
                row = db.execute("SELECT preview FROM messages WHERE id=?", (message_id,)).fetchone()
        return row[0] if row else None

    def member_photo_id(self, member, source, quote, selected=None):
        with self.connection() as db:
            row = db.execute('SELECT id FROM messages WHERE id=? AND id<=? AND member=? AND photo IS NOT NULL',
                             (selected or source,source,member)).fetchone()
            if row or selected is not None:
                return row['id'] if row else None
            # Follow only this member's quote/reply chain. The decreasing ids also bound old or malformed links.
            previous = source
            while quote and quote < previous:
                row = db.execute('''SELECT m.member,m.quoted_id,m.reply_to,m.photo IS NOT NULL AS picture,
                    origin.member AS requester,json_extract(m.agent_data,'$.photo_id') AS seen_photo
                    FROM messages m LEFT JOIN messages origin ON origin.id=m.reply_to WHERE m.id=?''',(quote,)).fetchone()
                if not row:
                    break
                previous = quote
                if row['member'] == member:
                    if row['picture']:
                        return quote
                    quote = row['quoted_id']
                elif row['member'] is None and row['requester'] == member:
                    quote = row['seen_photo'] or row['reply_to']
                else:
                    break
        return None

    def action_photo(self, action, member, source, quote):
        if action['kind']=='training' or action.get('field')=='avatar':
            photo_id = action.get('photo_id') if 'photo_id' in action else self.member_photo_id(member,source,quote)
            if photo_id:
                return self.photo(photo_id,member)

    def training_source(self, reply, member):
        with self.connection() as db:
            row = db.execute("""SELECT q.token,r.kind,r.body,r.agent_data FROM messages r JOIN messages q ON q.id=r.reply_to
                                WHERE r.id=? AND q.member=?""", (reply,member)).fetchone()
        if row:
            if row['kind']=='card' and re.search("提交|补交|上传|登记|打卡|填",row["body"]):
                return row['token']
            if row['agent_data'] and any(a['kind']=='training' for a in json.loads(row['agent_data'])['actions']):
                return row['token']

    def member_actions(self, reply, member):
        if not 0 < reply < 2**63:
            return None
        with self.connection() as db:
            row = db.execute("""SELECT m.agent_data,q.token,q.id AS origin,q.quoted_id
                FROM messages m JOIN messages q ON q.id=m.reply_to
                WHERE m.id=? AND q.member=? AND m.agent_data IS NOT NULL""",(reply,member)).fetchone()
        if row:
            return dict(source=row['token'],origin=row['origin'],quote=row['quoted_id'],actions=json.loads(row['agent_data'])['actions'])

    def last_member_reply(self, member, before):
        with self.connection() as db:
            row = db.execute("""SELECT q.token,m.agent_data FROM messages m JOIN messages q ON q.id=m.reply_to
                WHERE q.member=? AND q.id<? AND m.agent_data IS NOT NULL
                ORDER BY q.id DESC LIMIT 1""",(member,before)).fetchone()
        return (row[0],json.loads(row[1])) if row else None

    def reply_chain(self, reply):
        """Walk actual quote and reply links, including turns outside the loaded page."""
        if not 0 < reply < 2**63:
            return []
        with self.connection() as db:
            return db.execute('''WITH RECURSIVE chain(id,parent) AS (
                SELECT id,reply_to FROM messages WHERE id=? AND reply_to IS NOT NULL
                UNION ALL SELECT m.id,coalesce(m.reply_to,m.quoted_id) FROM messages m
                JOIN chain ON m.id=chain.parent AND m.id<chain.id)
                SELECT m.id,m.kind,m.sent_at,m.agent_data,q.id AS question,q.name,q.member,q.token
                FROM chain JOIN messages m ON m.id=chain.id JOIN messages q ON q.id=m.reply_to
                ORDER BY m.id''',(reply,)).fetchall()

    def claim(self):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            job = db.execute("""SELECT m.id,m.member,m.token,m.name,m.body,m.quoted_id,m.sent_at,m.mentions,m.photo IS NOT NULL AS picture FROM calls c JOIN messages m ON m.id=c.source
                                WHERE c.status='queued' ORDER BY c.source LIMIT 1""").fetchone()
            if job:
                db.execute("UPDATE calls SET status='running' WHERE source=?", (job["id"],))
            return job

    def respond(self, job, model):
        private_recipient = job['member'] if self.agent else None
        with self.connection() as db:
            previous = db.execute("""SELECT m.id,m.member,m.name,m.body,m.sent_at,m.kind,m.sticker,m.sticker_caption,m.photo IS NOT NULL AS picture,w.facts
                                     FROM messages m LEFT JOIN room_post_sources w ON w.message_id=m.id
                                     WHERE m.id<? AND m.id IS NOT ? AND m.kind<>'error'
                                     ORDER BY m.id DESC LIMIT 12""", (job["id"],job['quoted_id'])).fetchall()
            quote = db.execute('''SELECT m.id,m.member,m.name,m.kind,m.sent_at,m.photo IS NOT NULL AS picture,w.facts,
                coalesce(CASE WHEN q.member=:uid THEN json_extract(m.agent_data,'$.sticker') END,m.sticker) AS sticker,
                coalesce(CASE WHEN q.member=:uid THEN json_extract(m.agent_data,'$.stickerCaption') END,m.sticker_caption) AS sticker_caption,
                coalesce(CASE WHEN q.member=:uid THEN json_extract(m.agent_data,'$.body') END,m.body) AS body,
                CASE WHEN q.member=:uid THEN q.body END AS request,
                CASE WHEN q.member=:uid THEN json_extract(m.agent_data,'$.private') END AS private_context
                FROM messages m LEFT JOIN room_post_sources w ON w.message_id=m.id
                LEFT JOIN messages q ON q.id=m.reply_to WHERE m.id=:quote''',
                dict(uid=private_recipient,quote=job['quoted_id'])).fetchone() if job['quoted_id'] else None
        history = []

        def add_reference(row, content, sticker, caption, private=False):
            reference = {'role':'assistant' if row['member'] is None else 'user','content':content}
            if self.agent:
                reference.update(member_id=row['member'],sent_at=row['sent_at'])
                if sticker in STICKERS:
                    reference['sticker'] = dict(id=sticker,name=STICKERS[sticker][1],caption=caption)
                if row['picture'] and row['member']==job['member']:
                    reference['photo_id'] = row['id']
                if private:
                    reference['private'] = True
            history.append(reference)

        for row in reversed(previous):
            body, sticker, caption = attachment(row)
            if row["member"] is None:
                content = body if self.agent else for_context(body,sticker,caption)
                if row["kind"]=="card":
                    content = "已在群里给出卡片，队员的请求为「"+body+"」。"
                if row['facts']:
                    content += '\n这条周报所据的公开记录：'+' '.join(f['text'] for f in json.loads(row['facts']).values())
            else:
                body = row["body"] + ("〔附图〕" if row["picture"] else "")
                content = row["name"]+"："+body
            add_reference(row,content,sticker,caption)
        if quote:
            body, sticker, caption = attachment(quote)
            quote_body = body if self.agent else for_context(body,sticker,caption)
            content = '当前提问引用的群消息：'+quote['name']+'「'+(quote_body or ('贴纸' if sticker else '图片'))+'」'
            if quote['request']:
                content += '。当时本人的请求：'+quote['request']
            if quote['facts']:
                content += '\n发周报时可见的球队记录：'+' '.join(f['text'] for f in json.loads(quote['facts']).values())
            add_reference(quote,content,sticker,caption,quote['private_context'])
        try:
            question = addressed_question(job["body"],json.loads(job['mentions'] or '[]')) or job['body']
            reply = self.agent.reply(self,job,history,question) if self.agent else None
            if reply and reply.publication:
                topic, day = reply.publication
                with self.connection() as db:
                    db.execute('BEGIN IMMEDIATE')
                    companion_art.enqueue(db,f"room/{job['member']}/{job['token']}",topic,job['id'],day)
                    db.execute("DELETE FROM calls WHERE source=?", (job['id'],))
                return
            answer = reply.text if reply else model(history, job["name"]+"："+question)
            answer, sticker, caption = read_model_reply(answer, '' if self.agent else question)
            if reply and reply.sticker:
                sticker, caption = reply.sticker
            if not (reply and reply.actions) and not answer and not sticker:
                raise ValueError("empty reply")
            payload = None
            if reply and (reply.actions or reply.private or reply.photo_id):
                kind = 'agent'
                payload = dict(private=reply.private,actions=reply.actions,body=answer)
                if reply.photo_id:
                    payload['photo_id'] = reply.photo_id
                if reply.private:
                    if sticker:
                        payload.update(sticker=sticker,stickerCaption=caption)
                    answer,sticker,caption = '影帝已私下回复'+job['name'],None,None
            else:
                kind = "sticker" if sticker else "text"
        except Exception as exc:
            logging.getLogger(__name__).warning("Group reply %s failed (%s)", job["id"], type(exc).__name__)
            answer, kind, sticker, caption, payload = "这次回复中断了。可以再 @影帝 提问。", "error", None, None, None
        with self.connection() as db:
            self.append_reply(db, job["id"], answer, kind, sticker, caption, payload)
            if payload:
                db.executemany('INSERT INTO member_submissions(source,slot) VALUES(?,?)',
                               ((job['id'],slot) for slot,a in enumerate(payload['actions']) if a.get('direct')))
            db.execute("DELETE FROM calls WHERE source=?", (job["id"],))

    def submit_prepared_action(self):
        if self.submit_action is None:
            return False
        with self.connection() as db:
            row = db.execute("""SELECT w.source,w.slot,q.member,q.token,q.quoted_id,m.agent_data
                FROM member_submissions w JOIN messages q ON q.id=w.source
                JOIN messages m ON m.reply_to=q.id ORDER BY w.source,w.slot LIMIT 1""").fetchone()
        if not row:
            return False
        try:
            # A restart between the two commits retries the same club-side receipt.
            result = self.submit_action(self,row['member'],row['token'],row['slot'],
                json.loads(row['agent_data'])['actions'][row['slot']],row['source'],row['quoted_id'])
        except Exception:
            logging.getLogger(__name__).exception("Prepared action %s/%s failed", row['source'], row['slot'])
            result = {'error': '自动办理失败，请在卡片上重试。', 'status': 500}
        with self.connection() as db:
            db.execute('UPDATE messages SET agent_data=json_set(agent_data,?,json(?)) WHERE reply_to=?',
                       (f"$.actions[{row['slot']}].outcome",json.dumps(result,ensure_ascii=False),row['source']))
            if 'error' in result:
                # Show the authoritative card error if the model anticipated success.
                db.execute("UPDATE messages SET agent_data=json_set(agent_data,'$.body','') WHERE reply_to=?", (row['source'],))
            db.execute('DELETE FROM member_submissions WHERE source=? AND slot=?',(row['source'],row['slot']))
        return True

    def serve(self, model, stop, commenter=None, weekly=None, notices=None, publisher=None):
        with self.path.with_suffix(".lock").open("a") as lock:
            while not stop.is_set():
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except BlockingIOError:
                    stop.wait(.5)
            else:
                return
            # The provider might already have charged a request interrupted by a restart.
            with self.connection() as db:
                for job in db.execute("SELECT source FROM calls WHERE status='running'").fetchall():
                    self.append_reply(db, job["source"], "上次回复在服务重启时中断了。可以再 @影帝 提问。", "error")
                db.execute("DELETE FROM calls WHERE status='running'")
            if commenter is not None:
                commenter.recover()
            if weekly is not None:
                weekly.next_check = None
                weekly.needs_recovery = True
            while not stop.is_set():
                self.wake.clear()
                if weekly is not None:
                    weekly.run()
                if notices is not None:
                    notices.run()
                if publisher is not None:
                    publisher.one()
                if self.submit_prepared_action():
                    continue
                job = self.claim()
                if job:
                    self.respond(job, model)
                elif commenter is None or not commenter.one():
                    self.wake.wait(2)
