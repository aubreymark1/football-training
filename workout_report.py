"""A shareable PNG built from completed sets, including the unit actually recorded."""
import io
import json
import threading
from collections import Counter
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import workout_anatomy as anatomy

ROOT = Path(__file__).parent
ASSETS = ROOT/'report_assets'
PATTERNS = {
    '推': '''push-up wall-push-up incline-push-up knee-push-up decline-push-up close-grip-push-up
        parallel-bar-dip weighted-dip assisted-dip barbell-bench-press incline-barbell-press
        dumbbell-bench-press incline-dumbbell-press dumbbell-floor-press machine-chest-press
        seated-dumbbell-press barbell-overhead-press landmine-press pike-pushup plate-squeeze-press floor-press-bridge''',
    '拉': '''pull-up machine-assisted-pull-up band-assisted-pull-up foot-assisted-pull-up eccentric-pull-up
        chin-up neutral-grip-pull-up weighted-pull-up inverted-row dumbbell-row barbell-bent-over-row
        seated-cable-row seated-band-row machine-row chest-supported-row lat-pulldown neutral-grip-pulldown
        split-stance-cable-row renegade-row cable-face-pull band-face-pull''',
    '蹲': '''squat box-squat goblet-squat front-squat barbell-back-squat smith-squat assisted-pistol
        leg-press single-leg-press cossack-squat''',
    '髋伸与硬拉': '''barbell-deadlift sumo-deadlift barbell-rdl dumbbell-rdl single-leg-rdl kettlebell-hinge
        glute-bridge hip-thrust single-leg-glute-bridge single-leg-hip-thrust''',
    '弓步与登阶': '''split-squat reverse-lunge walking-lunge bulgarian-split-squat low-step-up lateral-lunge
        slider-lateral-lunge lateral-step-up step-down split-squat-hold'''
}
PATTERN_FOR = {key:label for label,ids in PATTERNS.items() for key in ids.split()}
CATEGORY = {'strength':'其他力量','outdoor':'户外体能','field':'无球训练','hybrid':'综合训练','mobility':'活动度','ball':'有球技术'}
INK = '#1c2e2b'
MUTED = '#50645d'
BURGUNDY = '#9f294d'
PAPER = '#fafbf8'
LINE = '#d2dbd4'

def duration(seconds):
    if seconds<60:
        return f'{seconds:g} 秒'
    minutes,remaining = divmod(round(seconds),60)
    return f'{minutes} 分 {remaining} 秒' if remaining else f'{minutes} 分钟'

def facts(log, items, catalog, families, summary):
    groups = {}
    moves = set()
    for row in items:
        if not row['done']:
            continue
        ex = catalog.get(row['id'],row)
        name = ex['name']
        group = ex.get('group')
        family = families.get(row['id'])
        pattern = PATTERN_FOR.get(row['id']) or (
            family if group=='ball' or family=='核心与支撑' else CATEGORY.get(group,'自定义动作'))
        key = (row['id'],name if row['id']=='custom' else '')
        moves.add(key)
        g = groups.setdefault(pattern,dict(sets=0,reps=0,seconds=0,meters=0,names=[],left=0,right=0,max_kg=0,assistance=[]))
        if name not in g['names']:
            g['names'].append(name)
        unit = row.get('unit',ex['unit'])
        for i,s in enumerate(row['done'],1):
            g['sets'] += 1
            if row.get('sides'):
                g[row['sides'][s.get('set',i)-1]] += 1
            amount = s['target']
            if unit=='reps':
                g['reps'] += amount
            elif unit in ('min','sec'):
                g['seconds'] += amount*(60 if unit=='min' else 1)
            else:
                g['meters'] += amount*(1000 if unit=='km' else 1)
            for part in s.get('segments',[s]):
                g['max_kg'] = max(g['max_kg'],part.get('kg',0))
                if 'assist_kg' in part:
                    g['assistance'].append(part['assist_kg'])
    lines = []
    for name,g in groups.items():
        amounts = [f"{g['sets']} 组"]
        if g['reps']:
            amounts.append(f"{g['reps']} 次")
        if g['seconds']:
            amounts.append(duration(round(g['seconds'],2)))
        if g['meters']:
            meters=round(g['meters'],2)
            amounts.append(f'{meters/1000:g} km' if meters>=1000 else f'{meters:g} 米')
        if g['left'] or g['right']:
            amounts.append(f"左 {g['left']} / 右 {g['right']} 组")
        loads = []
        if g['max_kg']:
            loads.append(f"最高负重 {g['max_kg']:g} kg")
        if g['assistance']:
            loads.append(f"最低助力 {min(g['assistance']):g} kg")
        lines.append(dict(label=name,dose=' · '.join(amounts),names='、'.join(g['names']),loads=' · '.join(loads)))
    roles = {2:Counter(),1:Counter()}
    for row in summary['body_rows']:
        for key,role in row['muscles'].items():
            roles[role][key] += row['sets']
    return dict(title=log['title'],player=log['player'],day=(log['started_at'] or log['created'])[:10],
                duration=duration(log['seconds']),sets=summary['totals']['sets'],moves=len(moves),
                kg=round(summary['totals']['kg'],2),rpe=log['effort'] or log['rpe'],kcal=log['device_kcal'],
                groups=lines,primary=dict(roles[2].most_common()),support=dict(roles[1].most_common()))

_RENDER_LOCK = threading.Lock()

@lru_cache(maxsize=20)
def font(size):
    return ImageFont.truetype(str(ASSETS/'workout-sc.otf'),size)

def fit(draw, value, size, width):
    value=' '.join(str(value).split())
    if draw.textlength(value,font=font(size))<=width:
        return value
    low,high=0,len(value)
    while low<high:
        mid=(low+high+1)//2
        if draw.textlength(value[:mid]+'…',font=font(size))<=width:
            low=mid
        else:
            high=mid-1
    return value[:low]+'…'

def wrapped_muscles(values):
    lines=[]
    for key,n in values.items():
        label=f"{anatomy.GROUPS[key]['label']} {n}组"
        if lines and font(21).getlength(lines[-1]+'、'+label)<=487:
            lines[-1]+='、'+label
        else:
            lines.append(label)
    return lines or ['未标注']

def muscle_image(primary,support):
    with Image.open(ASSETS/'anatomy-mask.png') as source:
        diagram = source.copy()
        keys = json.loads(source.info['muscle_keys'])
    colors = ['#fafbf8','#768983','#dce4de']
    colors.extend('#a52a4d' if k in primary else '#f1cb8b' if k in support else '#bfcac5' for k in keys)
    marked=[0,0,0]+[255 if k in support and k not in primary else 0 for k in keys]
    support_mask=diagram.point(marked+[0]*(256-len(marked)),'L')
    palette = [int(color[i:i+2],16) for color in colors for i in (1,3,5)]
    diagram.putpalette(palette+[0]*(768-len(palette)))
    body=diagram.convert('RGB')
    hatching=body.copy()
    pen=ImageDraw.Draw(hatching)
    for x in range(-body.height,body.width,9):
        pen.line((x,body.height,x+body.height,0),fill='#a26823',width=3)
    body.paste(hatching,mask=support_mask)
    return body.resize((330,320),Image.Resampling.LANCZOS)

@lru_cache(maxsize=32)
def _render(serialized):
    f = json.loads(serialized)
    extra = []
    if f['kg']:
        extra.append(f"外加训练量 {f['kg']:g} kg·次")
    if f['rpe'] is not None:
        extra.append(f"自评用力 {f['rpe']}/10")
    if f['kcal'] is not None:
        extra.append(f"设备估算 {f['kcal']} kcal")
    muscle_y = 320 + (62 if extra else 0)
    primary,support=wrapped_muscles(f['primary']),wrapped_muscles(f['support'])
    table_y = muscle_y+max(380,193+32*(len(primary)+len(support)))
    image = Image.new('RGB',(960,table_y+65+len(f['groups'])*85+35),PAPER)
    draw = ImageDraw.Draw(image)
    def put(x,y,value,size,color=INK,width=860):
        draw.text((x,y),fit(draw,value,size,width),font=font(size),fill=color,anchor='lt')
    draw.rectangle((0,0,960,10),fill=BURGUNDY)
    with Image.open(ROOT/'static/brand/logo-96.png') as asset:
        badge=asset.convert('RGBA').resize((62,62),Image.Resampling.LANCZOS)
        image.paste(badge,(44,30),badge)
    put(122,40,'LINGNAN UNITED',27)
    put(685,42,f['day'],24,MUTED,239)
    put(44,114,f['title'],48,width=870)
    put(46,179,f['player'],24,MUTED)
    draw.line((44,222,916,222),fill=LINE,width=2)
    for x,title,value in [(46,'训练用时',f['duration']),(397,'实做组数',str(f['sets'])+' 组'),(682,'完成动作',str(f['moves'])+' 项')]:
        put(x,237,title,20,MUTED);put(x,267,value,34,width=340)
    if extra:
        put(46,330,'   ·   '.join(extra),23,INK,866)
    draw.line((44,muscle_y+8,916,muscle_y+8),fill=LINE,width=2)
    image.paste(muscle_image(f['primary'],f['support']),(44,muscle_y+30))
    put(107,muscle_y+352,'正面',18,MUTED)
    put(273,muscle_y+352,'背面',18,MUTED)
    put(410,muscle_y+38,'参与肌群',32)
    y=muscle_y+93
    for label,lines,color in [('主练',primary,BURGUNDY),('辅助',support,'#99651f')]:
        put(410,y,label,22,color)
        y+=34
        for line in lines:
            put(410,y,line,21,INK,496);y+=32
        y+=14
    draw.line((44,table_y,916,table_y),fill=LINE,width=2)
    put(46,table_y+20,'动作与实做量',30)
    for i,g in enumerate(f['groups']):
        y=table_y+76+i*85
        put(46,y,g['label'],26,width=280);put(350,y,g['dose'],24,INK,565)
        put(46,y+35,g['names'],20,MUTED,480 if g['loads'] else 868)
        if g['loads']:
            put(535,y+35,g['loads'],19,MUTED,380)
        draw.line((44,y+69,916,y+69),fill=LINE,width=1)
    out=io.BytesIO();image.save(out,format='PNG')
    return out.getvalue()

def render(serialized):
    with _RENDER_LOCK:
        return _render(serialized)
