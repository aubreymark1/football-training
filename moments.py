"""Team-only feed for training records and original mascot illustrations."""
import io
import re
from datetime import date, timedelta
from urllib.parse import urlsplit

from flask import abort, flash, jsonify, redirect, render_template, request, send_file, url_for
from PIL import Image

import companion_comments
import companion_art


def init_schema(connection):
    connection.execute('''CREATE TABLE IF NOT EXISTS moment_posts (
        record_id INTEGER PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
        hidden INTEGER NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)))''')
    connection.execute('''CREATE TABLE IF NOT EXISTS moment_likes (
        record_id INTEGER NOT NULL REFERENCES moment_posts(record_id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id), created TEXT NOT NULL,
        PRIMARY KEY(record_id,user_id))''')
    connection.execute('''CREATE TABLE IF NOT EXISTS moment_comments (
        id INTEGER PRIMARY KEY, record_id INTEGER NOT NULL REFERENCES moment_posts(record_id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id), content TEXT NOT NULL, created TEXT NOT NULL)''')
    connection.execute('CREATE INDEX IF NOT EXISTS moment_comments_record ON moment_comments(record_id,id)')
    companion_comments.init_schema(connection)

    companion_art.init_schema(connection)
    for table in ('moment_comments','companion_moment_replies'):
        columns = {row[1] for row in connection.execute(f'PRAGMA table_info({table})')}
        if 'reply_to' not in columns:
            connection.execute(f'ALTER TABLE {table} ADD COLUMN reply_to INTEGER REFERENCES {table}(id) ON DELETE SET NULL')
        if table == 'moment_comments' and 'reply_to_actor' not in columns:
            connection.execute('ALTER TABLE moment_comments ADD COLUMN reply_to_actor INTEGER REFERENCES moment_companion(record_id) ON DELETE SET NULL')
    connection.execute('''CREATE VIEW IF NOT EXISTS moment_feed AS
        SELECT CAST(r.id AS TEXT) AS id,r.id AS sequence,0 AS is_art,r.user_id,r.sport,r.minutes,r.note,r.created,
            COALESCE(t.title,'自主训练') AS title,u.name AS author,NULL AS artwork,NULL AS origin,
            (p.hidden=0 AND u.active=1 AND u.deleted=0) AS visible FROM moment_posts p
            JOIN records r ON r.id=p.record_id JOIN users u ON u.id=r.user_id LEFT JOIN tasks t ON t.id=r.task_id
        UNION ALL SELECT 'art-'||a.id,a.id,1,NULL,NULL,NULL,a.caption,a.created,NULL,NULL,a.artwork,a.origin,a.hidden=0
            FROM companion_moments a''')
    connection.execute('''CREATE VIEW IF NOT EXISTS feed_likes AS
        SELECT CAST(record_id AS TEXT) AS post,user_id,created FROM moment_likes
        UNION ALL SELECT 'art-'||post_id,user_id,created FROM companion_moment_likes''')
    if 'reply_member' not in {row[1] for row in connection.execute('PRAGMA table_info(feed_comments)')}:
        connection.execute('DROP VIEW IF EXISTS feed_comments')
        connection.execute('''CREATE VIEW feed_comments AS
            SELECT CAST(m.record_id AS TEXT) AS post,m.id,m.user_id,m.content,m.created,0 AS companion,
                   parent.user_id AS reply_member,actor.state='published' AS reply_actor
              FROM moment_comments m LEFT JOIN moment_comments parent ON parent.id=m.reply_to
              LEFT JOIN moment_companion actor ON actor.record_id=m.reply_to_actor
            UNION ALL SELECT 'art-'||m.post_id,m.id,m.user_id,m.content,m.created,0,parent.user_id,0
              FROM companion_moment_replies m LEFT JOIN companion_moment_replies parent ON parent.id=m.reply_to
            UNION ALL SELECT CAST(record_id AS TEXT),record_id,NULL,content,created,1,NULL,0
              FROM moment_companion WHERE state='published' ''')


def record_post(connection, record_id):
    connection.execute('INSERT INTO moment_posts(record_id) VALUES(?)', (record_id,))
    companion_comments.enqueue(connection,record_id)


def valid_ref(ref):
    return re.fullmatch(r'(?:art-)?[1-9][0-9]{0,18}',ref) and int(ref.split('-')[-1]) < 2**63

def visible_post(connection, ref):
    if not valid_ref(ref):
        abort(404)
    post=connection.execute('SELECT * FROM moment_feed WHERE id=? AND visible',(ref,)).fetchone()
    if post is None:
        abort(404)
    return post

def stores(post):
    if post['is_art']:
        return 'companion_moment_likes','companion_moment_replies','post_id'
    return 'moment_likes','moment_comments','record_id'


def set_like(c, post, uid, desired, timestamp):
    likes, _, key = stores(post)
    params = (post['sequence'], uid)
    if desired is None:
        desired = c.execute(f'SELECT 1 FROM {likes} WHERE {key}=? AND user_id=?', params).fetchone() is None
    if desired:
        c.execute(f'INSERT OR IGNORE INTO {likes}({key},user_id,created) VALUES(?,?,?)', (*params, timestamp))
    else:
        c.execute(f'DELETE FROM {likes} WHERE {key}=? AND user_id=?', params)
    return desired


def add_comment(c, post, uid, content, timestamp, reply_to=''):
    if not isinstance(content, str) or not 1 <= len(content.strip()) <= 300:
        raise ValueError('评论请填写 1–300 字。')
    _, replies, key = stores(post)
    column, parent = 'reply_to', None
    if reply_to:
        if reply_to == 'actor' and not post['is_art']:
            column = 'reply_to_actor'
            parent = c.execute("SELECT record_id FROM moment_companion WHERE record_id=? AND state='published'",
                               (post['sequence'],)).fetchone()
        elif re.fullmatch(r'[1-9][0-9]{0,18}',reply_to) and int(reply_to) < 2**63:
            parent = c.execute(f'''SELECT m.id FROM {replies} m JOIN users u ON u.id=m.user_id
                WHERE m.id=? AND m.{key}=? AND u.active=1 AND u.deleted=0''',(reply_to,post['sequence'])).fetchone()
        if parent is None:
            raise ValueError('这条评论已不可回复。可以取消回复，继续评论这条动态。')
        parent = parent[0]
    return c.execute(f'INSERT INTO {replies}({key},user_id,content,created,{column}) VALUES(?,?,?,?,?)',
                     (post['sequence'], uid, content.strip(), timestamp, parent)).lastrowid


def register(app, *, db, current, login_required, now, data):
    def wants_json():
        # 页面用 fetch 局部更新，普通表单提交继续跳回动态。
        return request.headers.get('X-Requested-With', '').lower() == 'fetch'

    def comment_rows(c, ids):
        marks=','.join('?' for _ in ids)
        return c.execute(f'''SELECT mc.*,COALESCE(u.name,?) AS author,
            CASE WHEN mc.reply_actor THEN ? ELSE recipient.name END AS reply_name FROM feed_comments mc
            LEFT JOIN users u ON u.id=mc.user_id
            LEFT JOIN users recipient ON recipient.id=mc.reply_member AND recipient.deleted=0 AND recipient.active=1
            WHERE (mc.companion OR (u.deleted=0 AND u.active=1)) AND mc.post IN ({marks})
            ORDER BY mc.created,mc.id,mc.companion DESC''',(companion_comments.AGENT,companion_comments.AGENT,*ids)).fetchall()

    def interactions(c, rid):
        like_names=[row['author'] for row in c.execute('''SELECT u.name AS author FROM feed_likes l
            JOIN users u ON u.id=l.user_id WHERE l.post=? AND u.active=1 AND u.deleted=0 ORDER BY l.created''',(rid,))]
        comments=comment_rows(c,[rid])
        return render_template('_moment_interactions.html',post={'id':rid,'user_id':visible_post(c,rid)['user_id']},like_names=like_names,
            comments=comments,before=request.form.get('before',''), feed_week=request.form.get('week',''))

    def return_to(rid=None):
        if rid and urlsplit(request.referrer or '').path==url_for('moments_feed',rid=rid):
            return redirect(url_for('moments_feed',rid=rid))
        before=request.form.get('before', '')
        options={}
        if request.form.get('week'):
            options['week']=request.form['week']
        if valid_ref(before):
            options['before']=before
        if rid is not None:
            options['_anchor']='moment-'+str(rid)
        return redirect(url_for('moments_feed', **options))

    @app.get('/moments')
    @app.get('/moments/<rid>')
    @login_required
    def moments_feed(rid=None):
        before=request.args.get('before', '')
        if before and not valid_ref(before):
            abort(400)
        user=current()
        feed_week=request.args.get('week','')
        start=end=''
        if feed_week:
            try:
                monday=date.fromisoformat(feed_week)
                if monday.isoformat()!=feed_week or monday.weekday()!=0: raise ValueError
                start,end=feed_week,(monday+timedelta(days=7)).isoformat()
            except (ValueError,OverflowError):
                abort(400)
        with db() as c:
            conditions=['f.visible']
            params=[user['id']]
            if rid is not None:
                visible_post(c,rid)
                conditions.append('f.id=?')
                params.append(rid)
            if before:
                pivot=c.execute('SELECT created,is_art,sequence FROM moment_feed WHERE id=?',(before,)).fetchone()
                if pivot is None:
                    abort(404)
                conditions.append('(f.created,f.is_art,f.sequence)<(?,?,?)')
                params.extend(pivot)
            if feed_week:
                conditions.append('NOT f.is_art AND coalesce(training.trained_on,substr(f.created,1,10))>=? AND coalesce(training.trained_on,substr(f.created,1,10))<?')
                params.extend([start,end])
            posts=c.execute('''SELECT f.*,training.trained_on,
                EXISTS(SELECT 1 FROM moment_companion q WHERE NOT f.is_art AND q.record_id=f.sequence AND q.state IN ('queued','working')) AS companion_pending,
                EXISTS(SELECT 1 FROM feed_likes l WHERE l.post=f.id AND l.user_id=?) AS liked
                FROM moment_feed f LEFT JOIN records training ON NOT f.is_art AND training.id=f.sequence WHERE '''+' AND '.join(conditions)+' ORDER BY f.created DESC,f.is_art DESC,f.sequence DESC LIMIT 21',params).fetchall()
            more=len(posts)>20; posts=posts[:20]
            comments={row['id']:[] for row in posts}
            like_names={row['id']:[] for row in posts}
            if posts:
                marks=','.join('?' for _ in posts)
                for row in c.execute('''SELECT ml.post,u.name AS author
                    FROM feed_likes ml JOIN users u ON u.id=ml.user_id
                    WHERE u.deleted=0 AND u.active=1 AND ml.post IN ('''+marks+''') ORDER BY ml.created''', tuple(comments)):
                    like_names[row['post']].append(row['author'])
                for row in comment_rows(c,tuple(comments)):
                    comments[row['post']].append(row)
        target = request.args.get('reply_to','')
        reply = next((row for row in comments.get(rid,[]) if ('actor' if row['companion'] else str(row['id']))==target),None)
        return render_template('moments.html', posts=posts, comments=comments, like_names=like_names, before=before,
                               reply_name=reply['author'] if reply else '',reply_to=target if reply else '',
                               next_before=posts[-1]['id'] if more else None, feed_week=feed_week,
                               single=rid is not None, art=companion_art.ART, mascot=companion_comments.AGENT)

    @app.get('/moments/companion-comments')
    @login_required
    def moments_companion_comments():
        ids = request.args.getlist('id')
        if len(ids) > 20 or any(not n.isascii() or not n.isdecimal() or len(n) > 18 for n in ids):
            abort(400)
        if not ids:
            return jsonify({})
        marks = ','.join('?' for _ in ids)
        with db() as c:
            rows = c.execute(f'''SELECT q.record_id AS id, r.user_id AS owner, q.state, q.content
                FROM moment_companion q JOIN moment_posts p ON p.record_id=q.record_id
                JOIN records r ON r.id=q.record_id JOIN users u ON u.id=r.user_id
                WHERE q.record_id IN ({marks}) AND {companion_comments.VISIBLE}''', ids).fetchall()
        result = {}
        for row in rows:
            if row['state'] in ('working', 'queued'):
                result[str(row['id'])] = None
            elif row['state'] == 'published':
                result[str(row['id'])] = render_template('_moment_comment.html',
                    comment={'author': companion_comments.AGENT, 'content': row['content'], 'companion': True},
                    post={'id': row['id'], 'user_id': row['owner']}, before=request.args.get('before',''),feed_week=request.args.get('week',''))
        response = jsonify(result)
        response.headers['Cache-Control'] = 'private, no-store'
        return response

    @app.get('/moments/<int:rid>/image')
    @login_required
    def moments_image(rid):
        with db() as c:
            visible_post(c,str(rid))
            post=c.execute('SELECT image FROM records WHERE id=?',(rid,)).fetchone()
        path=data()/'uploads'/post['image']
        if not path.is_file():
            abort(404)
        if request.args.get('thumb'):
            try:
                with Image.open(path) as im:
                    im.draft('RGB',(640,640));im.thumbnail((640,640))
                    small=io.BytesIO();im.convert('RGB').save(small,'JPEG',quality=72);small.seek(0)
            except (OSError, ValueError):
                abort(404)
            response=send_file(small,mimetype='image/jpeg',max_age=0)
        else:
            response=send_file(path,mimetype='image/jpeg',max_age=0)
        response.headers['Cache-Control']='private, no-store'
        return response

    @app.post('/moments/<rid>/like')
    @login_required
    def moments_like(rid):
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            post=visible_post(c,rid)
            liked=set_like(c,post,current()['id'],None,now())
            if wants_json():
                return jsonify(ok=True,liked=liked,label='♥ 取消' if liked else '♡ 赞',html=interactions(c,rid))
        return return_to(rid)

    @app.post('/moments/<rid>/comment')
    @login_required
    def moments_comment(rid):
        content=request.form.get('content','').strip()
        if not content or len(content)>300:
            if wants_json(): return jsonify(ok=False,error='评论请填写 1–300 字。'),400
            flash('评论请填写 1–300 字。','error')
            return return_to(rid)
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            post=visible_post(c,rid)
            try:
                ident=add_comment(c,post,current()['id'],content,now(),request.form.get('reply_to',''))
            except ValueError as error:
                if wants_json(): return jsonify(ok=False,error=str(error)),409
                flash(str(error),'error')
                return return_to(rid)
            if wants_json(): return jsonify(ok=True,comment_id=ident,html=interactions(c,str(rid)))
        return return_to(rid)

    @app.post('/moments/<rid>/comment/<int:comment_id>/delete')
    @login_required
    def moments_comment_delete(rid,comment_id):
        user=current()
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            post=visible_post(c,rid)
            _,replies,key=stores(post)
            comment=c.execute(f'SELECT user_id FROM {replies} WHERE id=? AND {key}=?',(comment_id,post['sequence'])).fetchone()
            if not comment: abort(404)
            if comment['user_id']!=user['id'] and user['role']!='admin': abort(403)
            c.execute(f'DELETE FROM {replies} WHERE id=?',(comment_id,))
        return return_to(rid)

    @app.post('/moments/<int:rid>/companion-comment/remove')
    @login_required
    def remove_companion_comment(rid):
        user=current()
        with db() as c:
            post=visible_post(c,str(rid))
            if user['role']!='admin' and post['user_id']!=user['id']: abort(403)
            c.execute("UPDATE moment_companion SET state='removed',content=NULL WHERE record_id=?",(rid,))
            if wants_json(): return jsonify(ok=True,html=interactions(c,str(rid)))
        return return_to(rid)

    @app.post('/moments/<rid>/hide')
    @login_required
    def moments_hide(rid):
        user=current()
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            post=visible_post(c,str(rid))
            if post['user_id']!=user['id'] and user['role']!='admin': abort(403)
            if post['is_art']:
                c.execute('UPDATE companion_moments SET hidden=1 WHERE id=?',(post['sequence'],))
            else:
                c.execute('UPDATE moment_posts SET hidden=1 WHERE record_id=?',(post['sequence'],))
        flash('已从动态隐藏。')
        return return_to()
