"""队内生日配置与复用逻辑。

后续如有其他队员过生日，只需在 ROSTER 中追加一条记录（按月、日配置），
或由账号表 users.birthday_md（MM-DD）自动匹配，即可复用全屏开场庆典、
首页重播入口与球队榜单寿星标识。
"""
import datetime
import os
from zoneinfo import ZoneInfo

DEFAULT_TZ = ZoneInfo('Asia/Shanghai')

ROSTER = [
    {
        'month': 12,
        'day': 5,
        'name': '陈奕安',
        'jersey': '30',
        'jersey_name': 'LELE',
        'message': '绿茵场上始终保持热爱与锋芒，新的一岁继续奔跑、享受每一脚触球，生日快乐！',
        'signature': 'LINGNAN UNITED · 全体队友',
        'aliases': ('陈奕安', 'LELE'),
    },
    # 后续新增队员生日可按如下格式追加：
    # {
    #     'month': 3,
    #     'day': 18,
    #     'name': '队员姓名',
    #     'jersey': '10',
    #     'jersey_name': 'PRINT_NAME',
    #     'message': '定制生日祝福语……',
    #     'signature': 'LINGNAN UNITED · 全体队友',
    #     'aliases': ('队员姓名', '账号昵称'),
    # },
]


def _resolve_date(tz=DEFAULT_TZ, today=None):
    """返回生效日期；可通过 TEAM_BIRTHDAY_DATE（MM-DD 或 YYYY-MM-DD）临时预览。"""
    if today is not None:
        return today
    real_today = datetime.datetime.now(tz).date()
    override = os.environ.get('TEAM_BIRTHDAY_DATE', '').strip()
    if not override:
        return real_today
    try:
        if len(override) == 5 and override[2] == '-':
            month, day = (int(part) for part in override.split('-'))
            return datetime.date(real_today.year, month, day)
        return datetime.date.fromisoformat(override)
    except ValueError:
        return real_today


def _norm(value):
    return str(value or '').strip().casefold()


def matches_user(person, user):
    """判断登录账号是否为当前生日主角本人。"""
    if not user:
        return False
    row = dict(user)
    candidates = {_norm(row.get('name')), _norm(row.get('real_name'))}
    candidates.discard('')
    if not candidates:
        return False
    targets = {_norm(person.get('name'))}
    targets.update(_norm(alias) for alias in (person.get('aliases') or ()))
    targets.discard('')
    return bool(candidates & targets)


def _db_birthdays(conn, day, existing):
    """兼容线上 users.birthday_md（MM-DD）字段，避免与 ROSTER 重复。"""
    if conn is None:
        return []
    cols = {r['name'] for r in conn.execute('PRAGMA table_info(users)')}
    if 'birthday_md' not in cols:
        return []
    md = f'{day.month:02d}-{day.day:02d}'
    rows = conn.execute(
        'SELECT id, name, real_name, birthday_md FROM users WHERE deleted=0 AND active=1 AND birthday_md=?',
        (md,),
    ).fetchall()
    extra = []
    for row in rows:
        if any(matches_user(item, row) for item in existing):
            continue
        display_name = str(row['real_name'] or row['name']).strip()
        if not display_name:
            continue
        aliases = tuple({a for a in (row['name'], row['real_name']) if a})
        item = {
            'month': day.month,
            'day': day.day,
            'name': display_name,
            'jersey': '',
            'jersey_name': '',
            'message': '绿茵场上始终保持热爱与锋芒，新的一岁继续奔跑、享受每一脚触球，生日快乐！',
            'signature': 'LINGNAN UNITED · 全体队友',
            'aliases': aliases,
        }
        extra.append(item)
        existing.append(item)
    return extra


def active_birthdays(tz=DEFAULT_TZ, today=None, conn=None):
    """返回指定日期（默认上海时区今天）过生日的队员配置列表。"""
    if os.environ.get('TEAM_BIRTHDAY_ENABLED', '1') == '0':
        return []
    day = _resolve_date(tz=tz, today=today)
    matched = []
    for entry in ROSTER:
        if entry.get('month') == day.month and entry.get('day') == day.day:
            matched.append({
                'month': int(entry['month']),
                'day': int(entry['day']),
                'name': str(entry['name']),
                'jersey': str(entry.get('jersey') or '').strip(),
                'jersey_name': str(entry.get('jersey_name') or '').strip(),
                'message': str(entry.get('message') or '新的一岁继续在球场发光，生日快乐！'),
                'signature': str(entry.get('signature') or 'LINGNAN UNITED · 全体队友'),
                'aliases': tuple(entry.get('aliases') or ()),
            })
    _db_birthdays(conn, day, matched)
    return matched


def for_page(user, tz=DEFAULT_TZ, today=None, conn=None):
    """组装页面展示与动画所需的生日数据；非生日当天或未登录返回 None。"""
    if not user:
        return None
    day = _resolve_date(tz=tz, today=today)
    entries = active_birthdays(tz=tz, today=day, conn=conn)
    if not entries:
        return None
    people = []
    for item in entries:
        enriched = dict(item)
        enriched['is_self'] = matches_user(item, user)
        people.append(enriched)
    primary = next((p for p in people if p['is_self']), people[0])
    names_text = '、'.join(p['name'] for p in people)
    is_self = any(p['is_self'] for p in people)
    return {
        'key': f"{day.isoformat()}-{'-'.join(p['name'] for p in people)}",
        'iso_date': day.isoformat(),
        'date_label': f"{day.month:02d}.{day.day:02d}",
        'people': people,
        'primary': primary,
        'is_self': is_self,
        'names_text': names_text,
    }


def birthday_names_today(tz=DEFAULT_TZ, today=None, conn=None):
    """返回今天过生日队员的可匹配名称集合（用于榜单高亮）。"""
    names = set()
    for entry in active_birthdays(tz=tz, today=today, conn=conn):
        n = _norm(entry['name'])
        if n:
            names.add(n)
        for alias in entry.get('aliases') or ():
            a = _norm(alias)
            if a:
                names.add(a)
    return names
