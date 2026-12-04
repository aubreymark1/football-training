"""Authenticated HTTP entry for the team's shared room."""
import io
import json
import re
import secrets
import sqlite3
import threading
from datetime import datetime
from itertools import groupby
from operator import itemgetter
from uuid import UUID

from flask import Blueprint, Response, abort, jsonify, render_template, request, send_from_directory, session, url_for
from markupsafe import Markup, escape
from PIL import Image, ImageOps, UnidentifiedImageError
from werkzeug.exceptions import BadRequest, Forbidden, NotFound

import app as club
import avatars
from companion_agent import MANAGER_VOICE, RoomAgent
from companion_members import apply_action, reply_status, training_result, training_source_key
from companion_provider import completion
from companion_stickers import STICKER_TILES
import workouts
from companion_queue import ChatQueue, QuoteNotFound, RequestConflict, resolve_member_mentions
from companion_comments import MomentCommenter, provider_ready
from companion_weekly import WeeklyReporter
from companion_stickers import STICKERS
from companion_notices import ClubNotices
from companion_art import MomentPublisher


ROOM_PAGE_SIZE = 24
EMPHASIS_TOKENS = re.compile(r"\\([\\*_\x60])|(\x60+)(?=[^\x60\r\n])[^\r\n]*?\2(?!\x60)|\*+|_+|\r?\n")


def opening_emphasis(text):
    """Match the client emphasis rules and escape every piece of message text."""
    stack = [('', [])]
    end = 0

    def close(matched):
        marker, parts = stack.pop()
        output = stack[-1][1]
        if matched:
            tag = 'em' if len(marker) == 1 else 'strong'
            output.append(Markup(f'<{tag}>') + Markup('').join(parts) + Markup(f'</{tag}>'))
        else:
            output.append(escape(marker))
            output.extend(parts)

    for token in EMPHASIS_TOKENS.finditer(text):
        start = token.start()
        stack[-1][1].append(escape(text[end:start]))
        end = token.end()
        marker = token[0]
        if marker.endswith('\n'):
            while len(stack) > 1:
                close(False)
        if token[1] or token[2] or marker.endswith('\n'):
            stack[-1][1].append(escape(token[1] or marker))
            continue
        char = marker[0]
        before = text[start - 1] if start else ' '
        after = text[end] if end < len(text) else ' '
        if len(marker) > 3 or (char == '_' and before.isalnum() and after.isalnum()):
            stack[-1][1].append(escape(marker))
            continue
        remaining = len(marker)
        if not before.isspace():
            while len(stack) > 1 and stack[-1][0][0] == char and remaining >= len(stack[-1][0]):
                remaining -= len(stack[-1][0])
                close(True)
        if remaining and after.isspace():
            stack[-1][1].append(escape(char * remaining))
        elif remaining:
            for size in ((1, 2) if remaining == 3 else (remaining,)):
                stack.append((char * size, []))
    stack[-1][1].append(escape(text[end:]))
    while len(stack) > 1:
        close(False)
    return Markup('').join(stack[0][1])


def valid_id(value):
    try:
        return str(UUID(value)) == value
    except (ValueError, TypeError, AttributeError):
        return False


def club_reply(history, question):
    if club.restricted_ai_request(question):
        return club.AI_REFUSAL
    role = (MANAGER_VOICE +
        "你可以自行从图库选一张契合当下的表情，消息末尾用 [[sticker:编号]]，也可以只发表情。"
        "还可以按当前对话自己编配字做梗图，写 [[sticker:编号|配字]]，配字要像看台喊的那一句。"
        "不要逢回必贴。同一张已经发过就换个角度。可用编号及画面为 "
        + "，".join(key+"="+entry[1] for key,entry in STICKERS.items()) + "。"
        "不同队员的发言前有昵称。用本次提问之前可见的群消息作上下文，分清谁说了什么。"
        "只在信息充分时给出个人训练建议，遇到伤病建议找专业人员评估。"
        "依据本轮实际收到的资料回答。队员确认后才正式登记。"
    )
    answer = club.ai_call([{"role": "system", "content": role}, *history, {"role": "user", "content": question}])
    return club.AI_REFUSAL if club.restricted_ai_output(answer) else answer


def moment_reply(messages):
    if club.restricted_ai_request(messages[-1]['content']):
        return None
    answer = club.ai_call(messages)
    if isinstance(answer, str) and not club.restricted_ai_output(answer):
        return answer
    return None


def group_photo(upload):
    if upload is None:
        return None, None
    data = upload.read()
    try:
        # Preserve the same evidence bytes for the site's existing training verification.
        with Image.open(io.BytesIO(data)) as image:
            if image.format not in ("JPEG", "PNG", "WEBP", "GIF"):
                raise ValueError("unsupported")
            image.verify()
        with Image.open(io.BytesIO(data)) as original:
            picture = ImageOps.exif_transpose(original)
            picture.thumbnail((2400, 2400))
            preview = io.BytesIO()
            picture.convert("RGB").save(preview, "JPEG", quality=85, exif=b"")
    except (OSError, UnidentifiedImageError, ValueError, Image.DecompressionBombError):
        abort(400, description="请选择可打开的 JPG、PNG、WebP 或 GIF 图片。")
    return data, preview.getvalue()


def create_app(model=None, comment_model=None, weekly_model=None, agent_provider=None):
    site = club.app
    provider = agent_provider or (completion if model is None and provider_ready() else None)
    agent = RoomAgent(club,provider)
    queue = ChatQueue(club.DATA,agent if provider else None,submit_action=agent.submit_member_action)
    ui = club.ROOT / "companion-ui"
    api = Blueprint("club_companion", __name__, url_prefix="/club-agent", template_folder=str(ui))

    def member():
        user = club.current()
        if not user:
            abort(401)
        return user

    @api.after_request
    def cache_policy(response):
        if request.endpoint not in ("club_companion.sprite", "club_companion.card_asset"):
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @api.get("/")
    @club.login_required
    def page():
        user = member()
        identity = room_identity(user)
        recent = queue.feed(0, member=user["id"], latest=ROOM_PAGE_SIZE)
        groups = [(sender, list(items)) for sender, items in groupby(recent["messages"][-8:], itemgetter("member"))]
        return render_template("agent.html", opening={"session": identity, "feed": recent},
                               opening_groups=groups, portraits={m["id"]: m["avatar"] for m in identity["members"]},
                               opening_emphasis=opening_emphasis,sticker_tiles=STICKER_TILES,
                               room_clock=lambda ms: datetime.fromtimestamp(ms / 1000, club.TZ).strftime("%H:%M"))

    @api.get("/pet-assets/<name>")
    def sprite(name):
        response = send_from_directory(ui / "pet-assets", name, max_age=31536000)
        response.cache_control.immutable = True
        return response

    @api.get("/assets/dsh-genui-0.17.0/<name>")
    def card_asset(name):
        response = send_from_directory(ui / "vendor" / "dsh-genui-0.17.0", name, max_age=31536000)
        response.cache_control.immutable = True
        return response

    def room_identity(user):
        if "csrf" not in session:
            session["csrf"] = secrets.token_urlsafe(24)
        with club.db() as db:
            tasks = db.execute("SELECT id,title FROM tasks WHERE week=? AND deleted=0 ORDER BY id",
                               (club.week(),)).fetchall()
            roster = db.execute("""SELECT u.id,u.name,a.updated_at FROM users u
                LEFT JOIN user_avatars a ON a.user_id=u.id
                WHERE u.active=1 AND u.deleted=0 ORDER BY u.name""").fetchall()
        members = []
        for row in roster:
            uid = row["id"]
            avatar = (url_for("avatar_image", uid=uid, v=row["updated_at"]) if row["updated_at"]
                      else url_for("static", filename=f"avatars/chat-{avatars.default_number(uid)}.webp"))
            members.append({"id": uid, "name": row["name"], "avatar": avatar})
        return dict(csrf=session["csrf"], me={"id":user["id"],"name":user["name"]},
                    members=members, tasks=[dict(row) for row in tasks])

    @api.get("/session")
    def connection():
        user = member()
        identity = room_identity(user)
        if request.args.get("include") == "messages":
            return jsonify(session=identity, feed=queue.feed(0, 0, user["id"]))
        return jsonify(identity)

    @api.get("/group/messages")
    def feed():
        user = member()
        cursors = [request.args.get(key, "0") for key in ("after","reactions_after")]
        if any(not value.isascii() or not value.isdecimal() or len(value)>18 for value in cursors):
            abort(400)
        return jsonify(queue.feed(int(cursors[0]), int(cursors[1]), user["id"]))

    @api.get("/group/history")
    def history():
        uid = member()["id"]
        if set(request.args) not in ({"before"}, {"around"}):
            abort(400)
        key = next(iter(request.args))
        value = request.args[key]
        if not value.isascii() or not value.isdecimal() or len(value)>18 or int(value)<1:
            abort(400)
        return jsonify(queue.feed(0, member=uid, latest=ROOM_PAGE_SIZE, **{key: int(value)}))

    @api.post("/group/messages/<int:message_id>/reactions")
    def react(message_id):
        user = member()
        active = request.form.get("active")
        if active not in ("0","1"):
            return jsonify(error="请选择添加或取消回应。"), 400
        if message_id > 2**63-1:
            abort(404)
        try:
            return jsonify(queue.react(message_id, user["id"], request.form.get("key",""), active=="1"))
        except ValueError:
            return jsonify(error="找不到这个表情。"), 400
        except LookupError:
            return jsonify(error="找不到这条群消息。"), 404

    @api.post("/group/messages")
    def post():
        user = member()
        token = request.form.get("token", "")
        body = club.textfield("message", 3000)
        if not valid_id(token) or (not body and "image" not in request.files):
            return jsonify(error="请填写群消息或选择图片。"), 400
        quote = request.form.get('quote')
        if quote is not None and (not quote.isascii() or not quote.isdigit() or len(quote)>18 or int(quote)<1):
            return jsonify(error="引用的群消息无效。"), 400
        photo, preview = group_photo(request.files.get("image"))
        ready = bool(queue.agent or model or provider_ready())
        mentions = None
        if '@' in body or '＠' in body:
            with club.db() as db:
                mentions = resolve_member_mentions(body, db.execute('SELECT id,name FROM users WHERE active=1 AND deleted=0'))
        try:
            message_id = queue.post(user["id"], user["name"], token, body, photo, preview, ready, int(quote) if quote else None, mentions)
        except QuoteNotFound:
            return jsonify(error="找不到引用的群消息。"), 404
        except RequestConflict:
            return jsonify(error="这次发送编号已经用于另一条群消息。"), 409
        return jsonify(id=message_id), 201

    @api.get("/group/messages/<int:message_id>/image")
    def image(message_id):
        user = member()
        raw = queue.photo(message_id, user["id"] if request.args.get("original")=="1" else None)
        if raw is None:
            abort(404)
        with Image.open(io.BytesIO(raw)) as pic:
            mime = Image.MIME[pic.format]
        return Response(raw, mimetype=mime)

    @api.get("/group/messages/<int:message_id>/training")
    def training_draft(message_id):
        uid = member()["id"]
        if 'slot' in request.args:
            slot = request.args.get('slot',type=int)
            proposal = queue.member_actions(message_id,uid)
            if not proposal or slot is None or not 0<=slot<len(proposal['actions']) or proposal['actions'][slot]['kind']!='training':
                abort(404)
            source = training_source_key(proposal['source'],proposal['actions'][slot])
        else:
            source = queue.training_source(message_id, uid)
        if source is None:
            abort(404)
        receipt = club.group_training_receipt(uid,source)
        return jsonify(ticket=club.group_training_signer().dumps([uid,source]),record=receipt)

    @api.get('/group/messages/<int:reply>/workout/<int:slot>')
    def prepared_workout(reply,slot):
        proposal = queue.member_actions(reply,member()['id'])
        if not proposal or slot>=len(proposal['actions']):
            abort(404)
        action = proposal['actions'][slot]
        if action['kind']!='workout':
            abort(404)
        return jsonify(action['plan'])

    @api.get('/group/messages/<int:reply>/actions')
    def receipts(reply):
        uid = member()['id']
        proposal = queue.member_actions(reply,uid)
        if not proposal:
            abort(404)
        with club.db() as db:
            rows = db.execute('SELECT slot,result FROM companion_member_receipts WHERE user_id=? AND source=?',
                              (uid,proposal['source'])).fetchall()
        results = {row['slot']:json.loads(row['result']) for row in rows}
        for slot, action in enumerate(proposal['actions']):
            if action['kind']=='training':
                record = club.group_training_receipt(uid,training_source_key(proposal['source'],action))
                if record:
                    results[slot] = training_result(record)
        return jsonify(results)

    @api.get('/group/messages/<int:reply>/thread')
    def reply_thread(reply):
        member()
        chain = queue.reply_chain(reply)
        if not chain:
            abort(404)
        with club.db() as db:
            return jsonify(turns=[dict(question=r['question'],reply=r['id'],name=r['name'],sentAt=r['sent_at'],
                                      status=reply_status(db,r)) for r in chain])

    @api.post('/group/messages/<int:reply>/actions/<int:slot>')
    def commit_action(reply,slot):
        uid = member()['id']
        proposal = queue.member_actions(reply,uid)
        if not proposal or slot>=len(proposal['actions']):
            abort(404)
        if request.form.get('confirm') != '1':
            return jsonify(error='请在卡片上确认这项操作。'), 400
        action = proposal['actions'][slot]
        if action['kind']=='training' and 'sport' in request.form:
            task = request.form.get('task','free')
            action.update(sport=club.textfield('sport',40),minutes=club.positive('minutes',1,1440),
                          effort=club.positive('effort',1,10),note=club.textfield('note'),
                          task_id=None if task=='free' else club.positive('task',1,2**53-1))
            if 'trained_on' in request.form:
                action['trained_on'] = request.form['trained_on'] or None
            if 'photo_message' in request.form:
                action['photo_id'] = club.positive('photo_message',1,2**63-1)
            upload = request.files.get('image')
        else:
            upload = request.files.get('avatar') if action.get('field')=='avatar' else None
        raw = upload.read() if upload and upload.filename else queue.action_photo(action,uid,proposal['origin'],proposal['quote'])
        try:
            return jsonify(apply_action(club,uid,proposal['source'],slot,action,raw,submitted=request.form))
        except workouts.PlanConflict as exc:
            return jsonify(error=str(exc)),409
        except ValueError as exc:
            return jsonify(error=str(exc)),400
        except (BadRequest, Forbidden) as exc:
            return jsonify(error=exc.description),exc.code
        except NotFound:
            return jsonify(error='这条官网记录已不可用。'),404

    site.register_blueprint(api)
    stopping = threading.Event()
    commenter = MomentCommenter(club.db, club.now, comment_model or moment_reply)
    weekly = WeeklyReporter(queue, club.db, club.plans_enabled, weekly_model or (club.ai_call if provider_ready() else None))
    notices = ClubNotices(queue, club.db, club.plans_enabled, provider)
    publisher = MomentPublisher(queue, club.db, club.now)
    def dispatch():
        while not stopping.is_set():
            try:
                queue.serve(model or club_reply, stopping, commenter, weekly, notices, publisher)
            except sqlite3.Error as error:
                site.logger.error("Companion group database unavailable (%s)", type(error).__name__)
                stopping.wait(2)
    thread = threading.Thread(target=dispatch, name="club-model-queue", daemon=True)
    thread.start()
    def chat_only(environ, start_response):
        if not environ.get("PATH_INFO", "").startswith("/club-agent/"):
            return NotFound()(environ, start_response)
        return site(environ, start_response)
    return chat_only
