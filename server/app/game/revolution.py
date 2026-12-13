"""数衍。迁自 Revolution 的 Evolution，外部传入经过的秒数和随机源。

存档只保留数量、等级和解锁进度。算力、生产速度、科技与价格每次从同一套公式派生。
资源使用十进制大数，线上和离线统一按整秒递推，长时间段用二项式直接计算。
"""
from dataclasses import dataclass
from decimal import Context, Decimal as D, ROUND_FLOOR, localcontext
from functools import wraps
from math import comb
import re

from .revolution_config import ABILITIES, HARDWARE, MAX_PROCESS, PROGRAMS, TECH


PRECISION = Context(prec=40)
MIND_THRESHOLD = D("3.33e12")
OFFLINE_CAP = 86400
BATCHES = {"one": "1 次", "p10": "10%", "p25": "25%", "p50": "50%", "max": "最大"}
BATCH_STEPS = {"one": 0, "p10": 100, "p25": 250, "p50": 500, "max": 1000}
RESOURCES = {"bits": "编码", "power": "算力", "silicon": "硅晶", "mind": "智能",
             "cache": "缓存", "root": "根权限", "code": "异常代码"}
TABS = {"items": "程序", "thunder": "算力", "dirt": "硬件", "wisdom": "智能", "dark": "异常"}
TECH_RESOURCE = ("power", "time", "bits", "silicon", "power")
CODE_DECAY = tuple(D(x) for x in (
    "1.212", "1.179", "1.218", "1.149", "1.179", "1.212", "1.277",
    "1.372", "1.592", "2.533", "2", "1.364", "1.83333333",
))


def precise(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        with localcontext(PRECISION):
            return fn(*args, **kwargs)
    return wrapped


def new_save():
    amounts = {k: D(0) for k in RESOURCES}
    amounts.update(bits=D(10), item0=D(0), dirt0=D(0), price=D("5e6"), brain=D(0), neutral=D(0), science=D(0))
    return dict(amounts=amounts, levels=dict(chaos=1, material=1, secret=0, thinking=0),
                items=1, dirt=1, restarts=0, automatic=False, mind_open=False)


def decode(data):
    """Only the amounts map contains Decimals, persisted as exact strings."""
    return {**data, "amounts": {k: D(v) for k, v in data["amounts"].items()}}


def level(gs, key):
    return gs["levels"].get(key, 1)


def dark_open(gs):
    return bool(gs["restarts"] or level(gs, "chaos") > 40 or level(gs, "material") >= 80)


def check_unlocks(gs):
    a = gs["amounts"]
    if a["bits"] >= MIND_THRESHOLD:
        gs["mind_open"] = True
    for key, chain, threshold in (("item", PROGRAMS, 100), ("dirt", HARDWARE, 101)):
        count = "items" if key == "item" else "dirt"
        n = gs[count]
        if n < len(chain) and a[f"{key}{n-1}"] >= threshold:
            gs[count] += 1
            a[f"{key}{n}"] = D(0)


def neutral_speed(n):
    if n <= 100:
        return n / 10
    if n <= 1000:
        return 10 + D(".045") * (n-100)
    if n <= 10000:
        return D("50.5") + D(".004") * (n-1000)
    return D("86.5") + D(".0003") * (n-10000)


@dataclass(frozen=True)
class Rates:
    program: list[D]
    hardware: list[D]
    income: dict[str, D]
    capacity: D
    tech: tuple[D, ...]
    mirror_limit: D
    chance: D
    anomaly: tuple[D, D]
    bonuses: list[tuple[D, ...]]


@precise
def rates(gs):
    """The original ten logarithmic ability curves, expressed as percent bonuses."""
    a = gs["amounts"]
    chaos, parallel, secret, thinking = (level(gs, k) for k in ("chaos", "material", "secret", "thinking"))
    log = [(1 + a.get(f"ability{i}", D(0))).log10() for i in range(len(ABILITIES))]
    first = [D("40.034") * log[0]]
    for scale in CODE_DECAY:
        first.append(first[-1] / scale)
    bonuses = [
        tuple(first), (D("194.995") * log[1],), (D("470.455") * log[2],), (D("86.045") * log[3],),
        (min(D(100), D("8.093") * log[4]), min(D(100), D("11.958") * log[4])),
        (D("1228.658") * log[5], D("130.065") * log[5], D("270.102") * log[5]),
        (D("155.077") * log[6],), (D("30.072") * log[7],),
        (min(D(40), D("4.557") * log[8]),), (D("42.569") * log[9],),
    ]

    def mult(i, j=0):
        return 1 + bonuses[i][j] / 100

    program = [(i+1) * D(2) ** (level(gs, f"run:{i}")-1) for i in range(gs["items"])]
    base_bits = program[0] * a["item0"]
    for i in range(min(len(program), len(first))):
        program[i] *= mult(0, i)
    hardware = [D(".07") * D(45) ** (i + 11 * (level(gs, f"process:{i}")-1)) * mult(2)
                for i in range(gs["dirt"])]
    silicon = sum(rate * a[f"dirt{i}"] for i, rate in enumerate(hardware))
    power = chaos * D("1.1") ** (parallel-1) * (1 + D(chaos+20) * secret / 100) * mult(1) + a["root"]/10
    mind = D(".1") * (thinking+1) * (1 + neutral_speed(a["neutral"]) / 100) * mult(4)
    capacity = 10000 * (thinking+1) * (1 + D(".005") * a["brain"]) * mult(4, 1)
    research = (1 + D(".0006") * a["science"]) * mult(3)
    mirror_limit = 100000 * research * mult(6) * power
    tech = (2400 * research * mult(5, 2) * power, 900 * research * mult(7),
            10000 * base_bits * research * mult(5), 10000 * silicon * research * mult(5, 1),
            min(mirror_limit, a["power"] + a["cache"]))
    gains = (8000 * D("1.25") ** (chaos-41) * mult(9) if chaos > 40 else D(0),
             8000 * D("1.12") ** (parallel-80) * mult(9) if parallel >= 80 else D(0))
    return Rates(program, hardware, dict(bits=program[0]*a["item0"], power=power, silicon=silicon, mind=mind),
                 capacity, tech, mirror_limit, D(".2") + bonuses[8][0]/100, gains, bonuses)


def _chain_gain(values, speeds, target, dt):
    # (I + A)^dt where A only has the upper diagonal. Each term follows one production path.
    product = D(1)
    gain = D(0)
    for distance in range(1, min(dt, len(speeds)-target)+1):
        product *= speeds[target+distance-1]
        gain += comb(dt, distance) * product * values[target+distance]
    return gain


@precise
def advance(gs, seconds, *, grow_mind=True):
    """Explicit elapsed game time. Clock acceleration has no offline cap and never generates mind."""
    if type(seconds) is not int or seconds < 0:
        raise ValueError("生产时间无效")
    r = rates(gs)
    a = gs["amounts"]
    chain = ["bits"] + [f"item{i}" for i in range(gs["items"])]
    values = [a[key] for key in chain]
    gain = {key: _chain_gain(values, r.program, i, seconds) for i, key in enumerate(chain)}
    mind_seconds = 0
    if grow_mind and values[0] + gain["bits"] >= MIND_THRESHOLD:
        # When an offline interval crosses the threshold, only subsequent seconds earn mind.
        left, right = 0, seconds
        while left < right:
            mid = (left + right) // 2
            if values[0] + _chain_gain(values, r.program, 0, mid) >= MIND_THRESHOLD:
                right = mid
            else:
                left = mid + 1
        mind_seconds = seconds - left
    for key in ("power", "silicon"):
        gain[key] = seconds * r.income[key]
    gain["mind"] = min(max(D(0), r.capacity - a["mind"]), mind_seconds * r.income["mind"])
    for key, value in gain.items():
        a[key] += value
    check_unlocks(gs)
    return {key: gain[key] for key in r.income}


def _spend_mind(gs, amount):
    """Piecewise cost reduction across the six original restart thresholds."""
    if not dark_open(gs):
        return
    a = gs["amounts"]
    factor = D("1.12") ** gs["restarts"]
    bounds = ("3650000", "1625000", "107500", "97000", "85500", "77779")
    for bound, scale in zip(bounds, ("50", "30", "16", ".566", ".206", ".023")):
        delta = a["price"] - D(bound)*factor
        if delta > 0:
            reduce = min(delta, amount*D(scale))
            a["price"] -= reduce
            if reduce == amount*D(scale):
                return
            amount -= reduce / D(scale)

@dataclass(frozen=True)
class Recipe:
    key: str
    label: str
    costs: dict[str, D]
    effect: str
    limit: int | None = 1
    ratios: dict[str, D] | None = None
    confirm: str = ""


@dataclass(frozen=True)
class Quote:
    count: D
    costs: dict[str, D]


def _recipes(gs, r, panel):
    a = gs["amounts"]
    if panel == "items":
        for i in range(gs["items"]):
            costs = dict(bits=10 * D(90)**i, power=D(1))
            if i:
                costs[f"item{i-1}"] = D(10)**(i+1)
            yield Recipe(f"compile:{i}", "编译", costs, "增加程序数量", None)
            key = f"run:{i}"
            yield Recipe(key, "运行", {f"item{i}": 66 * D(700)**(level(gs, key)-1)},
                         "每级让单个程序的产量翻倍", 100, {f"item{i}": D(700)})
            if i+1 < gs["items"]:
                key = f"clone:{i}"
                yield Recipe(key, "克隆", {f"item{i+1}": D(10)**(level(gs, key)-1)},
                             "每级让每次编译的数量翻倍", 100, {f"item{i+1}": D(10)})
    elif panel == "dirt":
        for i in range(gs["dirt"]):
            yield Recipe(f"build:{i}", "编译", dict(bits=750 * D(450)**i, power=D(1)), "增加硬件数量", None)
            key = f"hardware_clone:{i}"
            n = level(gs, key) - 1
            yield Recipe(key, "克隆", dict(bits=100*D(500)**n, power=D(50)**n),
                         "每级让每次编译的数量翻倍", 100, dict(bits=D(500), power=D(50)))
            key = f"process:{i}"
            n = level(gs, key)
            if n < MAX_PROCESS:
                yield Recipe(key, "制程", dict(bits=750 * D(450)**(i+11*n)),
                             "提高制程，大幅提升单件产量", MAX_PROCESS-n, dict(bits=D(450)**11),
                             f"会消耗全部{HARDWARE[i][0]}，保留克隆等级。升级后需要重新编译。")
    elif panel == "thunder":
        yield Recipe("chaos", "超频", dict(bits=30 * D(10)**level(gs, "chaos")),
                     "每级提高基础算力", 100, dict(bits=D(10)))
        yield Recipe("material", "并行", dict(silicon=10 * D("2.5")**(level(gs, "material")-1)),
                     "每级让基础算力增产 10%", 100, dict(silicon=D("2.5")))
        n = level(gs, "secret")
        if n < 5:
            yield Recipe("secret", "架构", dict(bits=D(10)**(3*n+6), silicon=D(10)**(2*n+4)),
                         "结合超频等级放大算力", 5-n, dict(bits=D(1000), silicon=D(100)))
        if level(gs, "thinking") >= 4:
            yield Recipe("store", "存入", dict(power=D(1)), "存入缓存的算力不会在编译时扣除", None)
            yield Recipe("release", "取出", dict(cache=D(1)), "恢复为可用算力", None)
        if gs["restarts"] >= 2:
            yield Recipe("automatic", "关闭自动升级" if gs["automatic"] else "启用自动升级", {},
                         "结算时自动升级运行、克隆、制程、超频和并行",
                         confirm="" if gs["automatic"] else "自动升级会花费资源，制程会消耗对应硬件。可随时关闭。")
    elif panel == "wisdom" and gs["mind_open"]:
        n = level(gs, "thinking")
        if n < 4:
            yield Recipe("thinking", "认知", dict(bits=333 * D(10)**(7+6*n), power=3330 * D(10)**(2*n),
                                                  mind=D((625, 2500, 10000, 36000)[n])),
                         "提高智能产速和模型容量")
        yield Recipe("brain", "扩容", dict(power=D(1), mind=D(10)), "每级增加基础容量的 0.5%", None)
        if n >= 3:
            yield Recipe("neutral", "推理", dict(power=D(1), mind=D(10)), "持续提高智能产速", None)
        if n >= 4:
            yield Recipe("science", "科研", dict(power=D(1), mind=D(100)), "每级提高科技效果 0.06%", None)
        for i, (_, price) in enumerate(TECH):
            if r.tech[i] > 0:
                yield Recipe(f"tech:{i}", "使用", dict(mind=D(price)),
                             "快进时不产出智能" if i == 1 else "消耗智能，立即获得资源", 100)
    elif panel == "dark" and dark_open(gs):
        yield Recipe("restart", "系统重启", dict(mind=a["price"]), "将异常代码转化为根权限",
                     confirm="清空程序、硬件、算力和智能。保留根权限及已破解的能力，重新从比特起步。")
        unlocked = sum(f"ability{i}" in a for i in range(len(ABILITIES)))
        for i, (_, text) in enumerate(ABILITIES):
            if f"ability{i}" in a:
                yield Recipe(f"enhance:{i}", "强化", dict(root=D(1)), text, None)
            else:
                yield Recipe(f"unlock:{i}", "破解", dict(root=D(15625)**unlocked), text)


def recipes(gs, r, panel):
    return {recipe.key: recipe for recipe in _recipes(gs, r, panel)}


def _sum_costs(recipe, n):
    if recipe.ratios is None:
        return {key: price*n for key, price in recipe.costs.items()}
    total = {}
    for key, price in recipe.costs.items():
        ratio = recipe.ratios[key]
        total[key] = price * (ratio**n - 1) / (ratio-1)
    return total


@precise
def quote(gs, recipe, batch):
    """The same quote drives both the client buttons and the authoritative deduction."""
    if batch not in BATCHES:
        raise ValueError("批量档位无效")
    a = gs["amounts"]
    if any(a[k] < v for k, v in recipe.costs.items()):
        return Quote(D(0), recipe.costs)
    if batch == "one" or recipe.limit == 1:
        return Quote(D(1), recipe.costs)
    if recipe.ratios:
        lo, hi = 1, recipe.limit
        while lo < hi:
            mid = (lo+hi+1) // 2
            if all(a[k] >= v for k, v in _sum_costs(recipe, mid).items()):
                lo = mid
            else:
                hi = mid - 1
        maximum = D(lo)
    else:
        with localcontext() as ctx:
            ctx.rounding = ROUND_FLOOR
            maximum = min(a[k]/v for k, v in recipe.costs.items()).to_integral_value()
        if recipe.limit:
            maximum = min(maximum, D(recipe.limit))
    count = portion(maximum, BATCH_STEPS[batch])
    return Quote(count, _sum_costs(recipe, count))


def portion(maximum, step):
    """Step zero is the one-at-a-time preset, including a shortfall preview."""
    if type(step) is not int or not 0 <= step <= 1000:
        raise ValueError("比例应在 0 到 100% 之间")
    with localcontext(PRECISION) as ctx:
        ctx.rounding = ROUND_FLOOR
        return max(D(1), (maximum*D(step).scaleb(-3)).to_integral_value())


def parse_count(text):
    # An integer significand lets clients replay even astronomical counts losslessly.
    if not isinstance(text, str) or not re.fullmatch(r"[1-9][0-9]{0,39}(?:e[1-9][0-9]{0,5})?", text):
        raise ValueError("请填写正整数次数")
    n = D(text)
    if n.adjusted() > PRECISION.Emax:
        raise ValueError("次数过大")
    return n


def count_text(n):
    if n.adjusted() < PRECISION.prec:
        return format(n, "f")
    t = n.as_tuple()
    return "".join(map(str, t.digits)) + "e" + str(t.exponent)


@precise
def exact_quote(gs, recipe, n, maximum):
    # Check the upper bound before evaluating an exponential recipe.
    if n > maximum:
        raise ValueError("超出当前可用次数")
    q = Quote(n, _sum_costs(recipe, n))
    if any(gs["amounts"][k] < v for k, v in q.costs.items()):
        raise ValueError("资源不足，请稍后再试")
    return q


def _roll(gs, key, count, r, rng):
    n = level(gs, key)
    threshold, multiplier = (41, D("1.25")) if key == "chaos" else (80, D("1.12"))
    for before in range(max(n, threshold), n+count):
        if D(str(rng.random())) < r.chance:
            gs["amounts"]["code"] += 8000 * multiplier**(before-threshold) * (1 + r.bonuses[9][0]/100)


def _execute(gs, key, q, r, rng):
    a = gs["amounts"]
    action, _, index = key.partition(":")
    i = int(index) if index else 0
    n = q.count
    for currency, price in q.costs.items():
        a[currency] -= price
    if "mind" in q.costs and action != "restart":
        _spend_mind(gs, q.costs["mind"])
    if action in ("compile", "build"):
        item, clone = ("item", "clone") if action == "compile" else ("dirt", "hardware_clone")
        a[f"{item}{i}"] += D(2)**(level(gs, f"{clone}:{i}")-1) * n
    elif action in ("store", "release"):
        a["cache" if action == "store" else "power"] += n
    elif action in ("brain", "neutral", "science"):
        a[action] += n
    elif action == "tech":
        if i == 1:
            advance(gs, int(r.tech[1]) * int(n), grow_mind=False)
        elif i == 4:
            for _ in range(int(n)):
                a["power"] += min(r.mirror_limit, a["power"]+a["cache"])
        else:
            a[TECH_RESOURCE[i]] += r.tech[i]*n
    elif action == "unlock":
        a[f"ability{i}"] = D(0)
    elif action == "enhance":
        a[f"ability{i}"] += n
    elif action == "restart":
        fresh = new_save()
        fresh["restarts"] = gs["restarts"]+1
        fresh["amounts"].update({k: v for k, v in a.items() if k.startswith("ability")})
        fresh["amounts"].update(root=a["root"]+a["code"], price=D("5e6") * D("1.05")**fresh["restarts"])
        gs.update(fresh)
    elif action == "automatic":
        gs["automatic"] = not gs["automatic"]
    else:
        if action == "process":
            a[f"dirt{i}"] = D(0)
        if action in ("chaos", "material"):
            _roll(gs, key, int(n), r, rng)
        gs["levels"][key] = level(gs, key)+int(n)
    check_unlocks(gs)


@precise
def apply(gs, panel, key, batch, confirmed, rng, count=None):
    r = rates(gs)
    recipe = recipes(gs, r, panel).get(key)
    if recipe is None:
        raise ValueError("当前进度无法进行此操作")
    if recipe.confirm and confirmed is not True:
        raise ValueError("此操作需要确认")
    if count is not None:
        if batch != "one":
            raise ValueError("不能同时指定次数和批量档位")
        q = exact_quote(gs, recipe, parse_count(count), quote(gs, recipe, "max").count)
    else:
        q = quote(gs, recipe, batch)
    if not q.count:
        raise ValueError("资源不足，请稍后再试")
    _execute(gs, key, q, r, rng)
    return q.count


@precise
def auto_upgrade(gs, rng):
    """Limit each exponential series to 30 steps. Keep a reserve before cloning programs."""
    if not gs["automatic"] or gs["restarts"] < 2:
        return False
    r = rates(gs)
    changed = False
    for panel in ("items", "dirt", "thunder"):
        for key, recipe in recipes(gs, r, panel).items():
            kind = key.partition(":")[0]
            if kind not in ("run", "clone", "process", "chaos", "material"):
                continue
            q = quote(gs, recipe, "max")
            n = min(int(q.count), 30)
            if kind == "clone" and n:
                currency, price = next(iter(recipe.costs.items()))
                held = gs["amounts"][currency]
                while n and held < price * (D(10)**(n-1)*D("1e10") + (D(10)**(n-1)-1)/9):
                    n -= 1
            if n:
                _execute(gs, key, Quote(D(n), _sum_costs(recipe, n)), r, rng)
                changed = True
    return changed


def rank_item(gs):
    for i in reversed(range(gs["items"])):
        num = gs["amounts"][f"item{i}"]
        if num > 0:
            return i+1, num
    return 0, D(0)
