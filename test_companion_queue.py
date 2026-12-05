import concurrent.futures
import http.client
import io
import json
import os
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.parse
import uuid
from pathlib import Path

from flask import Flask
from PIL import Image

from companion_queue import ChatQueue, RequestConflict, resolve_member_mentions


ROOT = Path(__file__).resolve().parent


class LocalHTTP(http.client.HTTPConnection):
    def __init__(self, path):
        super().__init__("localhost", timeout=8)
        self.path = str(path)

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self.path)


def request(path, endpoint, *, cookie="", fields=None, file=None):
    headers = {"Cookie": "football_session=" + cookie} if cookie else {}
    body = None
    if file:
        boundary = uuid.uuid4().hex
        parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
                 for k, v in fields.items()]
        parts.extend([f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="training.png"\r\nContent-Type: image/png\r\n\r\n'.encode(),
                      file, f"\r\n--{boundary}--\r\n".encode()])
        headers["Content-Type"] = "multipart/form-data; boundary=" + boundary
        body = b"".join(parts)
    elif fields is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        body = urllib.parse.urlencode(fields).encode()
    connection = LocalHTTP(path)
    try:
        connection.request("POST" if fields is not None else "GET", endpoint, body=body, headers=headers)
        response = connection.getresponse()
        return response.status, response.read(), dict(response.getheaders())
    finally:
        connection.close()


def wait_until(condition, timeout=15):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        try:
            result = condition()
            if result:
                return result
        except (FileNotFoundError, ConnectionRefusedError):
            pass
        time.sleep(.04)
    raise AssertionError("Timed out waiting for the test condition")


class QueueSemantics(unittest.TestCase):
    def test_member_mentions_survive_reopen_and_do_not_summon_the_actor(self):
        roster=[{'name':'影帝球迷','id':2},{'name':'阿远','id':3},{'name':'alice','id':4}]
        body='@影帝球迷今晚来吗 ＠阿远看一下，@阿远 明天见 @alice2'
        mentions=resolve_member_mentions(body,roster)
        self.assertEqual(mentions,[{'name':'影帝球迷','id':2},{'name':'阿远','id':3}])
        with tempfile.TemporaryDirectory() as directory:
            room=ChatQueue(Path(directory))
            first=room.post(1,'小林','mention',body,mentions=mentions)
            self.assertEqual(first,room.post(1,'小林','mention',body,mentions=[]))
            messages=ChatQueue(Path(directory)).feed(0)['messages']
            self.assertEqual(len(messages),1)
            self.assertEqual(messages[0]['mentions'],mentions)
            self.assertFalse(room.feed(0)['working'])

    def test_prepared_action_exception_records_error_and_unblocks_feed(self):
        with tempfile.TemporaryDirectory() as directory:
            def broken(*args):
                raise RuntimeError('transient db failure')
            room = ChatQueue(Path(directory), submit_action=broken)
            source = room.post(1, '小林', 'tok1', '请假')
            with room.connection() as db:
                room.append_reply(db, source, '影帝已私下回复小林', 'agent', agent_data={
                    'private': True, 'body': '已帮你提交', 'actions': [{'kind': 'site_action', 'direct': True}],
                })
                db.execute('INSERT INTO member_submissions(source,slot) VALUES(?,0)', (source,))
            self.assertEqual(len(room.feed(0, member=1)['messages']), 1)
            self.assertTrue(room.submit_prepared_action())
            self.assertFalse(room.submit_prepared_action())
            msgs = room.feed(0, member=1)['messages']
            self.assertEqual(len(msgs), 2)
            self.assertEqual(msgs[1]['body'], '')
            self.assertEqual(msgs[1]['actions'][0]['outcome'], {'error': '自动办理失败，请在卡片上重试。', 'status': 500})

    def test_reference_context_preserves_private_sticker_only_for_recipient(self):
        with tempfile.TemporaryDirectory() as directory:
            room = ChatQueue(Path(directory))
            source = room.post(1, '小林', 'q1', '@影帝 查积分', model_ready=False)
            with room.connection() as db:
                db.execute('DELETE FROM messages WHERE reply_to=?', (source,))
                room.append_reply(db, source, '影帝已私下回复小林', 'agent', agent_data={
                    'private': True, 'body': '', 'actions': [], 'sticker': 'reply', 'stickerCaption': '仅本人可见贴纸',
                })
                reply_id = db.execute('SELECT id FROM messages WHERE reply_to=?', (source,)).fetchone()[0]
            for i in range(30):
                room.post(2, '阿远', f'pad-{i}', f'聊天 {i}')
            room.post(1, '小林', 'q2', '看这张', quote=reply_id)
            owner_ctx = room.feed(0, member=1, latest=10)['messages'][-1]['quoteContext']
            other_ctx = room.feed(0, member=2, latest=10)['messages'][-1]['quoteContext']
            self.assertEqual((owner_ctx['sticker'], owner_ctx['stickerCaption']), ('reply', '仅本人可见贴纸'))
            self.assertEqual((other_ctx['sticker'], other_ctx['stickerCaption']), (None, None))

    def test_tail_backfill_restore_and_live_updates_have_independent_cursors(self):
        with tempfile.TemporaryDirectory() as directory:
            room = ChatQueue(Path(directory))
            for i in range(1,81):
                room.post(1, '小林', str(i), f'训练 {i}', quote=2 if i==80 else None)
            room.react(8, 1, '⚽', True)
            revision = room.react(78, 1, '⚽', True)['revision']
            def ids(page):
                return [item['id'] for item in page['messages']]
            tail = room.feed(0, member=1, latest=24)
            self.assertEqual(ids(tail), list(range(57,81)))
            self.assertEqual((tail['older'], tail['more'], tail['reactionCursor']), (57, False, revision))
            self.assertEqual([item['id'] for item in tail['reactions']], [78])
            self.assertEqual(tail['messages'][-1]['quoteContext']['body'], '训练 2')
            room.post(1, '小林', 'new', '刚到')
            room.react(8, 1, '⚽', False)
            live = room.feed(80, revision, 1)
            self.assertEqual(ids(live), [81])
            self.assertEqual(live['reactions'][0]['items'], [])
            collected = ids(tail)
            page = tail
            while page['older']:
                page = room.feed(0, member=1, latest=24, before=page['older'])
                collected = ids(page) + collected
            self.assertEqual(collected, list(range(1,81)))
            around = room.feed(0, member=1, latest=24, around=17)
            self.assertEqual(len(ids(around)), 24)
            self.assertIn(17, ids(around))
            self.assertEqual(around['reactions'][0]['id'], 8)
            self.assertIn(1, ids(room.feed(0, member=1, latest=24, around=1)))

    def test_reactions_sync_on_old_messages_and_survive_retries_and_reopening(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            with sqlite3.connect(root/'companion-team.sqlite3') as db:
                db.execute('''CREATE TABLE messages (id INTEGER PRIMARY KEY,member INTEGER,name TEXT NOT NULL,
                    body TEXT NOT NULL,sent_at INTEGER NOT NULL,kind TEXT NOT NULL,token TEXT,photo BLOB,preview BLOB,
                    digest TEXT,reply_to INTEGER UNIQUE, UNIQUE(member,token))''')
                db.execute("INSERT INTO messages(id,member,name,body,sent_at,kind) VALUES(1,1,'A','旧群消息',1,'text')")
            room=ChatQueue(root)
            with concurrent.futures.ThreadPoolExecutor(4) as pool:
                list(pool.map(lambda uid:room.react(1,uid,'dive',True),[1,2,1,2]))
            view=room.feed(1,0,1)
            self.assertEqual(view['messages'],[])
            self.assertEqual(view['reactions'],[{'id':1,'revision':2,'items':[{'key':'dive','count':2,'mine':True}]}])
            self.assertFalse(room.feed(1,0,3)['reactions'][0]['items'][0]['mine'])
            room.react(1,1,'dive',False)
            self.assertEqual(room.react(1,1,'dive',False)['revision'],3)
            self.assertEqual(room.react(1,2,'dive',False)['items'],[])
            self.assertEqual(ChatQueue(root).feed(1,2,1)['reactions'],[{'id':1,'revision':4,'items':[]}])
            self.assertEqual(room.feed(1,4,1)['reactions'],[])
            with self.assertRaises(ValueError):room.react(1,1,'unknown',True)
            with self.assertRaises(LookupError):room.react(999,1,'😂',True)
            self.assertIsNone(room.claim())

    def test_authored_stickers_model_choice_and_serious_questions(self):
        with tempfile.TemporaryDirectory() as directory:
            room=ChatQueue(Path(directory))
            room.post(1,'A','s1','@影帝 发张大巴焊门的表情包')
            bus=room.feed(0)['messages'][-1]
            self.assertEqual((bus['kind'],bus['sticker'],bus['body']),('sticker','bus',''))
            room.post(2,'B','s2','再来一张',quote=bus['id'])
            self.assertNotEqual(room.feed(0)['messages'][-1]['sticker'],'bus')
            room.post(1,'A','s3','@影帝 我又把球踢上看台了。')
            self.assertIn('停车场',room.feed(0)['messages'][-1]['body'])
            self.assertIsNone(room.claim())
            room.post(2,'B','s4','@影帝 这场比赛像什么？')
            room.respond(room.claim(),lambda history,question:'[[sticker:wok]]')
            self.assertEqual(room.feed(0)['messages'][-1]['sticker'],'wok')
            room.post(2,'B','s5','@影帝 我扭伤了')
            room.respond(room.claim(),lambda history,question:'先停下来。[[sticker:wok]]')
            item=room.feed(0)['messages'][-1]
            self.assertEqual((item['body'],item['sticker']),('先停下来。',None))
            original=room.post(1,'A','s6','今天大巴焊门，谁也别想进。')
            room.post(2,'B','s7','@影帝 把这句做成梗图，配字「本禁区暂停营业」',quote=original)
            meme=room.feed(0)['messages'][-1]
            self.assertEqual((meme['sticker'],meme['stickerCaption'],meme['body']),('bus','本禁区暂停营业',''))
            room.post(1,'A','s8','@影帝 还有别的说法吗？')
            room.respond(room.claim(),lambda history,question:'[[sticker:cooler|桶装水零封]]')
            self.assertEqual(room.feed(0)['messages'][-1]['stickerCaption'],'桶装水零封')

    def test_reaction_change_pagination_does_not_skip_edits_between_pages(self):
        with tempfile.TemporaryDirectory() as directory:
            room=ChatQueue(Path(directory))
            for i in range(103):
                message=room.post(1,'A',str(i),'球场见')
                room.react(message,1,'⚽',True)
            page=room.feed(103,0,1)
            self.assertTrue(page['more'])
            self.assertEqual(len(page['reactions']),100)
            room.react(1,1,'⚽',False)
            following=room.feed(103,page['reactionCursor'],1)
            self.assertEqual([r['id'] for r in following['reactions']],[101,102,103,1])
            self.assertEqual(following['reactions'][-1]['items'],[])
            self.assertFalse(following['more'])

    def test_shared_context_uses_only_public_posts_before_the_mention(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            with sqlite3.connect(root/"companion-queue.sqlite3") as old:
                old.execute("CREATE TABLE jobs(question,answer)")
                old.execute("INSERT INTO jobs VALUES('old private training detail','never publish')")
            room=ChatQueue(root)
            room.post(1,"守门员","1","周三南门集合")
            room.post(2,"边锋","2","@影帝 谁说的？")
            room.post(1,"守门员","3","这句在提问之后")
            calls=[]
            def answer(history,question):
                calls.append((history,question));return "守门员说的。"
            room.respond(room.claim(),answer)
            self.assertEqual(calls,[([{"role":"user","content":"守门员：周三南门集合"}],"边锋：谁说的？")])
            turns=room.feed(0)["messages"]
            self.assertEqual([row["name"] for row in turns],["守门员","边锋","守门员","禁区影帝"])
            self.assertEqual(turns[-1]["replyTo"],turns[1]["id"])
            self.assertNotIn('old private',str(turns))
            self.assertIsNone(room.claim())

    def test_recovery_retries_and_unsummoned_team_chat(self):
        with tempfile.TemporaryDirectory() as directory:
            room=ChatQueue(Path(directory))
            message=room.post(1,"A","first","@影帝 你好")
            self.assertEqual(message,room.post(1,"A","first","@影帝 你好"))
            with self.assertRaises(RequestConflict):room.post(1,"A","first","edited")
            room.post(1,"A","later","@影帝 再补一句")
            room.post(1,"A","plain","影帝这个名字不错")
            room.claim()
            room.post(2,"B","rest","@影帝 嗨")
            answered=[]
            def respond(history,question):answered.append(question);return "收到"
            stop=threading.Event()
            thread=threading.Thread(target=room.serve,args=(respond,stop));thread.start()
            try:
                wait_until(lambda:not room.feed(0)["working"])
                self.assertEqual(answered,["A：再补一句","B：嗨"])
                self.assertEqual([r["kind"] for r in room.feed(0)["messages"]],["text","text","text","text","error","text","text"])
            finally:
                stop.set();room.wake.set();thread.join(4)

    def test_card_dedup_and_owner_original(self):
        with tempfile.TemporaryDirectory() as directory:
            room=ChatQueue(Path(directory))
            def publish(_):return room.post(1,"小夏","a","@影帝 帮我登记训练",b"original",b"public",False)
            with concurrent.futures.ThreadPoolExecutor(5) as pool:
                self.assertEqual(set(pool.map(publish,range(10))),{1})
            self.assertEqual(room.photo(1),b"public")
            self.assertEqual(room.photo(1,1),b"original")
            self.assertIsNone(room.photo(1,2))
            self.assertEqual(room.training_source(2,1),"a")
            self.assertIsNone(room.training_source(2,2))
            self.assertFalse(room.feed(0)["working"])
            self.assertEqual(len(room.feed(0)["messages"]),2)
            room.post(1,"小夏","no-model","@影帝 你好",model_ready=False)
            self.assertEqual(room.feed(2)["messages"][1]["kind"],"error")


class TrainingIsolation(unittest.TestCase):
    def test_check_in_while_all_model_replies_are_blocked(self):
        # Two real gunicorn pools with the production worker/thread counts, accessed over private sockets.
        count = 20
        with tempfile.TemporaryDirectory(prefix="luq-", dir="/tmp") as directory:
            temp = Path(directory)
            env = {**os.environ, "TEAM_DATA_DIR": str(temp / "data"), "TEAM_SECRET": uuid.uuid4().hex,
                   "TEAM_HTTPS": "0", "TEAM_TRUST_PROXY": "0", "TEAM_AI_KEY": "", "TEAM_AI_MODEL": "",
                   "TEAM_AI_ENDPOINT": "", "CHAT_TEST_GATE": directory}
            (temp / "gated_model.py").write_text("""
import json, os, time
from pathlib import Path
from companion_service import create_app
gate = Path(os.environ['CHAT_TEST_GATE'])
def respond(history, question):
    with (gate/'calls').open('a') as output:
        print(json.dumps({'question': question, 'history': history}), file=output)
    while not (gate/'release').exists():
        time.sleep(.025)
    return 'received ' + question
app = create_app(respond)
""")
            services = []
            def start(name, target, workers):
                path = temp / (name + ".sock")
                process = subprocess.Popen(
                    [sys.executable, "-m", "gunicorn", "--bind", "unix:" + str(path), "--workers", str(workers),
                     "--threads", "2", "--pythonpath", directory, "--error-logfile", str(temp / (name + ".log")), target],
                    cwd=ROOT, env=env)
                services.append(process)
                def ready():
                    if process.poll() is not None:
                        self.fail((temp / (name + ".log")).read_text()[-1600:])
                    return (request(path, "/club-agent/")[0] == 302 if name == "chat"
                            else request(path, "/login")[0] == 200)
                wait_until(ready)
                return path
            try:
                training = start("training", "app:app", 2)
                chat = start("chat", "gated_model:app", 1)
                dbfile = temp / "data" / "team.sqlite3"
                with sqlite3.connect(dbfile) as db:
                    db.executemany("INSERT INTO users(id,name,password) VALUES(?,?,?)",
                                   [(i, f"test-player-{i}", "unused") for i in range(1, count + 1)])
                shell = Flask("local-test")
                shell.secret_key = env["TEAM_SECRET"]
                signer = shell.session_interface.get_signing_serializer(shell)
                csrf = uuid.uuid4().hex
                members = [(signer.dumps({"uid": i, "version": 0, "csrf": csrf}), str(uuid.uuid4()), str(uuid.uuid4()))
                           for i in range(1, count + 1)]
                def enqueue(index):
                    cookie, room, token = members[index]
                    return request(chat, "/club-agent/group/messages", cookie=cookie, fields={
                        "csrf": csrf, "token": token, "conversation": room, "message": "@影帝 test shot " + str(index)})
                with concurrent.futures.ThreadPoolExecutor(max_workers=count) as pool:
                    self.assertEqual([r[0] for r in pool.map(enqueue, range(count))], [201]*count)
                wait_until(lambda: (temp / "calls").exists())
                pending = temp / "data" / "companion-team.sqlite3"
                with sqlite3.connect(pending) as db:
                    self.assertEqual(dict(db.execute("SELECT status,count(*) FROM calls GROUP BY status")),
                                     {"running": 1, "queued": count - 1})
                    order = [row[0] for row in db.execute("SELECT name || '：' || substr(body,5) FROM messages WHERE member IS NOT NULL ORDER BY id")]
                cookie, room, token = members[0]
                self.assertEqual(enqueue(0)[0], 201)
                self.assertEqual(request(chat, "/club-agent/jobs/"+token, cookie=members[1][0])[0], 404)
                self.assertEqual(request(chat, "/club-agent/group/messages", cookie=cookie, fields={"csrf": "incorrect"})[0], 400)
                self.assertEqual(request(training, "/club-agent/jobs/"+token, cookie=cookie)[0], 404)
                self.assertEqual(request(chat, "/free", cookie=cookie)[0], 404)
                image = io.BytesIO()
                Image.new("RGB", (24, 24), "#246842").save(image, "PNG")
                start_at = time.perf_counter()
                status, _, _ = request(training, "/free", cookie=cookie, fields={
                    "csrf": csrf, "moments_notice": "1", "sport": "传接球", "minutes": "25",
                    "effort": "4", "note": "local isolation test"}, file=image.getvalue())
                elapsed = time.perf_counter() - start_at
                self.assertEqual(status, 302)
                with sqlite3.connect(dbfile) as db:
                    record = db.execute("SELECT sport,status,image FROM records WHERE user_id=1").fetchone()
                self.assertEqual(record[:2], ("传接球", "pending"))
                self.assertTrue((temp / "data" / "uploads" / record[2]).is_file())
                self.assertEqual(len((temp / "calls").read_text().splitlines()), 1)
                (temp / "release").touch()
                def completed():
                    with sqlite3.connect(pending) as db:
                        return db.execute("SELECT count(*) FROM messages WHERE reply_to IS NOT NULL").fetchone()[0] == count
                wait_until(completed)
                self.assertEqual([json.loads(line)["question"] for line in (temp/"calls").read_text().splitlines()], order)
                info=request(chat,"/club-agent/group/messages?after=0",cookie=members[1][0])
                feed=json.loads(info[1])["messages"]
                self.assertIn("received test-player-1：test shot 0",[r["body"] for r in feed])
                self.assertEqual(sum(r["kind"] != "weekly" for r in feed),count*2)
                print(f"Isolated peak: {count} questions, 1 provider call in flight, training persisted in {elapsed*1000:.1f} ms.")
            finally:
                (temp / "release").touch()
                for process in services:
                    process.terminate()
                for process in services:
                    try:
                        process.wait(timeout=8)
                    except subprocess.TimeoutExpired:
                        process.kill(); process.wait()


if __name__ == "__main__":
    unittest.main()
