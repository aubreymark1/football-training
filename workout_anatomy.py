"""Connect the catalogue's named muscles and training roles to anatomical regions."""
# A deep or unspecified muscle can contribute to the list without colouring an
# unrelated superficial structure on the drawing.
_GROUPS = [
    ('quads','股四头肌','quads','支撑腿伸膝，参与蹬地和减速。','股四头肌 股直肌'),
    ('hamstrings','腘绳肌','hamstrings','高速跑摆腿后段参与制动，蹬地时协助伸髋。','腘绳肌'),
    ('adductors','大腿内收肌群','adductors','侧向移动、变向和传球时参与髋内收。','大腿内收肌群 大腿内侧 长收肌 大收肌 股薄肌'),
    ('glutes','臀肌群','hips','加速时参与伸髋，单脚支撑时帮助稳定骨盆。','臀大肌 臀中肌 臀小肌 臀部 臀肌'),
    ('hip-flexors','髋屈肌群','hips','跑动提膝和踢球前摆时参与屈髋。','髋屈肌 髂腰肌'),
    ('hip-rotators','髋旋转肌群','hips','转身和改变支撑方向时参与髋部旋转。','髋部旋转肌群 髋外旋肌群 梨状肌'),
    ('calves','小腿后群','calves','蹬地、起跳和落地时参与踝跖屈和控制。','腓肠肌 比目鱼肌 小腿'),
    ('shins','胫骨前肌区','calves','摆腿时帮助抬起前脚掌。','胫骨前肌'),
    ('feet','足踝','feet','变向和单脚支撑时提供足底支撑。','踝周肌群 足部内在肌 足底内在肌'),
    ('abs','腹直肌区','core','传球和射门时帮助控制躯干姿势。','腹直肌 腹肌'),
    ('obliques','腹斜肌','core','转体出球和对抗时参与躯干旋转与抗旋转。','腹斜肌'),
    ('deep-core','深层躯干肌','core','跑动和身体接触时参与稳定躯干。','腹横肌 腰方肌'),
    ('chest','胸肌群','chest','上肢推撑时参与发力。','胸大肌 胸大肌锁骨部 胸小肌'),
    ('upper-back','背阔肌与上背','back','上肢拉动及肩胛稳定时参与发力。','背阔肌 菱形肌 肩胛周围肌群 上背肌群 大圆肌'),
    ('traps','斜方肌','back','抬臂与争顶时协助稳定肩胛。','斜方肌 斜方肌中束 斜方肌下束 斜方肌上束'),
    ('lower-back','下背伸肌群','back','身体前倾和对抗时参与维持躯干姿势。','竖脊肌'),
    ('delts','三角肌','shoulders','掷界外球与门将接球时参与抬臂。','三角肌 三角肌前束 三角肌中束 三角肌后束'),
    ('rotator-cuff','肩袖肌群','shoulders','门将伸手接球时协助稳定肩关节。','肩袖肌群 冈上肌 冈下肌 小圆肌 肩胛下肌'),
    ('biceps','上臂屈肌群','arms','拉动和抱球时参与屈肘。','肱二头肌 肱肌'),
    ('triceps','肱三头肌','arms','掷界外球和推撑时参与伸肘。','肱三头肌 肱三头肌长头'),
    ('forearms','前臂肌群','forearms','门将握球和接球时帮助控制手腕和手指。','前臂 前臂屈肌 肱桡肌 指屈肌群 指伸肌群 腕屈肌群 腕伸肌群 旋前圆肌 旋后肌')
]
GROUPS = {key:dict(label=label,part=part,football=football) for key,label,part,football,_ in _GROUPS}
ALIASES = {term:key for key,_,_,_,terms in _GROUPS for term in terms.split()}
# The broader catalogue regions remain available for exercises with no precise muscle tag.
REGIONS = {k:k for k in ('chest','forearms','quads','hamstrings','adductors','feet')}
for part, label in [('back','背部'),('shoulders','肩部'),('arms','上臂'),('core','躯干核心'),
                    ('hips','臀髋'),('calves','小腿')]:
    REGIONS[part] = 'region-'+part
    GROUPS['region-'+part] = dict(label=label+'（未细分）',part=part,football='')

def distribution(parts, names=()):
    groups = {}
    covered = set()
    for name in names:
        key = ALIASES.get(name)
        if key:
            part = GROUPS[key]['part']
            if part in parts:
                groups[key] = parts[part]
                covered.add(part)
    for part, role in parts.items():
        if part not in covered and part in REGIONS:
            groups[REGIONS[part]] = role
    return groups
