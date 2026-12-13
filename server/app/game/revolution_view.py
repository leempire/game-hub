"""数衍的展示数据。只返回当前页的明细和可执行操作，数值以字符串传输。"""
from decimal import Decimal as D, ROUND_FLOOR

from . import revolution as game
from .revolution_config import ABILITIES, HARDWARE, MAX_PROCESS, PROGRAMS, TECH


def fmt(x):
    n = D(x)
    if n == 0:
        return "0"
    if n.adjusted() >= 6 or n.adjusted() < -3:
        exponent = n.adjusted()
        mantissa = n.scaleb(-exponent).quantize(D(".001"), rounding=ROUND_FLOOR)
        return f"{mantissa.normalize():f}e{exponent}"
    return f"{n.quantize(D('.001'), rounding=ROUND_FLOOR).normalize():f}"


RESOURCE_ART = {"bits": "particle", "power": "thunder", "silicon": "dirt", "mind": "brain",
                "code": "dark", "cache": "storage", "root": "darkEnergy"}


def compact(n, width=7):
    """Round down to fit a narrow cell, never round a near-threshold balance up."""
    value = fmt(n)
    if len(value) <= width:
        return value
    if "e" not in value:
        return value[:width].rstrip("0").rstrip(".") if "." in value[:width] else value[:width]
    base, exp = value.split("e")
    prefix = base[:max(1, width-1-len(exp))]
    if "." in prefix:
        prefix = prefix.rstrip("0").rstrip(".")
    return prefix + "e" + exp


def _label(k):
    if k.startswith("item"):
        return PROGRAMS[int(k[4:])][0]
    return game.RESOURCES[k]


def _offer(gs, r, recipe, batch, q=None):
    if q is None:
        q = game.quote(gs, recipe, batch)
    a = gs["amounts"]
    costs = [dict(label=_label(k), art=RESOURCE_ART.get(k, k), need=fmt(v), have=fmt(a[k]), short=a[k] < v,
                  missing=fmt(max(D(0), v - a[k])))
             for k, v in q.costs.items()]
    action, _, index = recipe.key.partition(":")
    verb = label = "制造" if action == "build" else recipe.label
    count = max(D(1), q.count)
    if action in ("compile", "build"):
        clone = "clone" if action == "compile" else "hardware_clone"
        gain = fmt(count * D(2)**(game.level(gs, f"{clone}:{index}")-1))
        label += " +" + gain
    elif count > 1:
        label += " ×" + fmt(count)
    effect = recipe.effect
    if action == "tech":
        i = int(index)
        if i == 1:
            effect = f"快进 {fmt(count * int(r.tech[i]))} 秒，不会额外产生智能"
        elif i == 4:
            current = a["power"] + a["cache"]
            before = current
            for _ in range(int(count)):
                current += min(current, r.mirror_limit)
            effect = "获得 " + fmt(current-before) + " 算力"
        else:
            effect = "获得 " + fmt(count*r.tech[i]) + " " + game.RESOURCES[game.TECH_RESOURCE[i]]
    confirm = recipe.confirm
    if action == "hardware_clone":
        effect = "每级让每次制造的数量翻倍"
    if action == "process":
        confirm = confirm.replace("重新编译", "重新制造")
    return dict(key=recipe.key, verb=verb, label=label, enabled=bool(q.count), costs=costs,
                batchable=recipe.limit != 1, effect=effect, confirm=confirm,
                summary=effect + " +" + gain if action in ("compile", "build") else effect)


@game.precise
def selection(gs, panel, action, step, count):
    """Read-only price for a slider position or an exact, unscaled number of purchases."""
    if (step is None) == (count is None):
        raise ValueError("请指定比例或次数中的一项")
    r = game.rates(gs)
    recipe = game.recipes(gs, r, panel).get(action)
    if recipe is None:
        raise ValueError("当前进度无法进行此操作")
    most = game.quote(gs, recipe, "max")
    n = game.portion(most.count, step) if count is None else game.parse_count(count)
    if step is None:
        step = 0 if n == 1 else 1000 if n >= most.count else int(n / most.count * 1000)
    excess = n > max(D(1), most.count)
    if most.count and not excess:
        q = game.exact_quote(gs, recipe, n, most.count)
    else:
        q = game.Quote(D(0), recipe.costs)
    offer = _offer(gs, r, recipe, "one", q)
    if excess:
        # Never show the price or reward of a smaller batch beside an invalid input.
        for row in offer["costs"]:
            row["need"] = "—"
            row["short"] = False
            row.pop("missing")
        offer.update(label=offer["verb"], effect="超过当前可用次数", summary="超过当前可用次数")
    return dict(offer, maximum=game.count_text(most.count), maxLabel=fmt(most.count),
                count=game.count_text(n), amount=fmt(n), position=step, excess=excess)


def _cards(gs, r, panel, batch):
    a = gs["amounts"]
    menu = game.recipes(gs, r, panel)

    def card(art, title, value, status, intro, *actions, stats=""):
        return dict(art=art, title=title, value=value, status=status, intro=intro, stats=stats,
                    offers=[_offer(gs, r, menu[key], batch) for key in actions if key in menu])

    if panel == "items":
        for i in reversed(range(gs["items"])):
            k = f"item{i}"
            name, intro = PROGRAMS[i]
            output = PROGRAMS[i-1][0] if i else "编码"
            run, clone = f"run:{i}", f"clone:{i}"
            status = f"每秒产出 {fmt(a[k] * r.program[i])} {output}"
            info = (f"{intro}\n每个{name}每秒产出 {fmt(r.program[i])} {output}。"
                    f"运行 {game.level(gs, run)} 级，克隆 {game.level(gs, clone)} 级。")
            stats = f"单个 {fmt(r.program[i])}/秒 · 运行 {game.level(gs, run)} 级 · 克隆 {game.level(gs, clone)} 级"
            yield card(k, name, fmt(a[k]), status, info, f"compile:{i}", run, clone, stats=stats)
    elif panel == "dirt":
        for i in reversed(range(gs["dirt"])):
            k = f"dirt{i}"
            name, intro = HARDWARE[i]
            process, clone = f"process:{i}", f"hardware_clone:{i}"
            status = f"每秒产出 {fmt(a[k] * r.hardware[i])} 硅晶"
            info = (f"{intro}\n每件每秒产出 {fmt(r.hardware[i])} 硅晶。"
                    f"制程 {game.level(gs, process)}/{MAX_PROCESS}，克隆 {game.level(gs, clone)} 级。")
            stats = (f"单件 {fmt(r.hardware[i])}/秒 · 制程 {game.level(gs, process)}/{MAX_PROCESS}"
                     f" · 克隆 {game.level(gs, clone)} 级")
            yield card(k, name, fmt(a[k]), status, info, f"build:{i}", clone, process, stats=stats)
    elif panel == "thunder":
        chaos, material, secret = (game.level(gs, key) for key in ("chaos", "material", "secret"))
        for k, label, value, status, info in [
            ("chaos", "超频", chaos, "每级增加 1 基础算力", "超频超过 40 级后，再升级有机会发现异常代码。"),
            ("material", "并行", material, "每级提高 10% 产速", "使用硬件产出的硅晶。达到 80 级后，再升级有机会发现异常代码。"),
            ("secret", "架构", secret, f"额外增产 {secret*(chaos+20)}% · 上限 5 级",
             "每级增加的百分比等于超频等级加 20。"),
        ]:
            yield card(k, label, f"{value} 级", status, info, k)
        yield card("storage", "缓存", fmt(a["cache"]), "留存算力" if "store" in menu else "认知 4 级解锁",
                   "存入的算力不参与普通消费。数据镜像会把缓存也算进来。", "store", "release")
        if "automatic" in menu:
            yield card("thunder", "自动升级", "开启" if gs["automatic"] else "关闭", "每轮最多升 30 级",
                       "自动运行，余量充足时克隆。自动提高制程、超频和并行，重启后需重新开启。", "automatic")
    elif panel == "wisdom" and gs["mind_open"]:
        thinking = game.level(gs, "thinking")
        yield card("thinking", "认知", f"{thinking} / 4", "扩充容量并提高智能产速",
                   "提升认知可解锁推理、科研和缓存。编码不足 3.33e12 时，智能暂停生产。", "thinking")
        yield card("brain", "模型", fmt(a["brain"])+" 级", f"智能容量 {fmt(r.capacity)}",
                   "每级模型增加基础容量的 0.5%。容量满后停止生产智能。", "brain")
        yield card("neutral", "推理", fmt(a["neutral"])+" 级",
                   f"智能增产 {fmt(game.neutral_speed(a['neutral']))}%" if thinking >= 3 else "认知 3 级解锁",
                   "推理提升产速，越往后单级增幅越小。", "neutral")
        yield card("science", "科研", fmt(a["science"])+" 级",
                   f"科技增强 {fmt(a['science']*D('.06'))}%" if thinking >= 4 else "认知 4 级解锁",
                   "同时提升五项科技的效果。", "science")
        for i, (title, price) in enumerate(TECH):
            gain = r.tech[i]
            if i == 1:
                effect = f"快进 {fmt(int(gain))} 秒"
            else:
                effect = f"获得 {fmt(gain)} {game.RESOURCES[game.TECH_RESOURCE[i]]}"
            detail = ["按算力产速结算。", "快进程序、算力与硬件生产，不会额外产生智能。",
                      "取决于比特的基础产量。", "取决于硬件的硅晶总产量。",
                      f"复制算力和缓存，单次上限 {fmt(r.mirror_limit)}。"][i]
            yield card(f"tech{i}", title, "科技", effect if gain else "需要先建立产能",
                       f"{detail} 每次消耗 {price} 智能。", f"tech:{i}")
    elif panel == "dark" and game.dark_open(gs):
        yield card("explode", "系统重启", f"已重启 {gs['restarts']} 次", f"可转化 {fmt(a['code'])} 根权限",
                   "在其他地方消耗智能，可降低重启所需的智能。完成两次重启后，可在算力页开启自动升级。", "restart")
        yield card("darkEnergy", "根权限", fmt(a["root"]), "每 10 点提供 1 额外算力",
                   f"超频或并行升级有 {fmt(r.chance*100)}% 几率获得对应的异常代码。"
                   f"当前两者分别可获得 {fmt(r.anomaly[0])} 和 {fmt(r.anomaly[1])}。")
        for i, (title, intro) in enumerate(ABILITIES):
            invested = a.get(f"ability{i}")
            value = "未破解" if invested is None else fmt(invested)+" 级"
            indices = (("比特",), (), (), (), ("产速", "容量"), ("编码", "硅晶", "算力"), (), (), (), ())[i]
            boost = " · ".join(label+" +"+fmt(n)+"%" for label, n in zip(indices or ("效果",), r.bonuses[i]))
            detail = intro+"。能力在系统重启后保留。"
            status = intro if invested is None else boost
            if invested is not None and indices and len(indices) > 1:
                detail += "\n"+boost
                status = "、".join(indices)+"加成 · 点开查看"
            yield card(f"dark{i}", title, value, status,
                       detail, f"unlock:{i}", f"enhance:{i}")


def _goal(gs, panel):
    a = gs["amounts"]
    if panel in ("items", "dirt"):
        program = panel == "items"
        key, chain, n = ("item", PROGRAMS, 100) if program else ("dirt", HARDWARE, 101)
        count = gs[panel]
        current = a[f"{key}{count-1}"]
        if program and count == 1 and not current:
            return "编译第一个比特", "消耗 10 编码和 1 算力，每秒产出 1 编码", min(a["power"], 1)
        if count == len(chain):
            return f"已解锁全部 {count} 阶", "继续提升运行和克隆等级" if program else "继续提高制程", 1
        return f"下一阶 · {chain[count][0]}", f"{chain[count-1][0]} {fmt(current)} / {n}", current/n
    if panel == "thunder":
        if not game.dark_open(gs):
            return "发现异常代码", "超频超过 40 级或并行达到 80 级", max(D(game.level(gs, "chaos"))/41,
                                                               D(game.level(gs, "material"))/80)
        return "超频和并行可获得异常代码", "进入异常页查看本次重启收益", 1
    if panel == "wisdom":
        if a["bits"] < game.MIND_THRESHOLD:
            return "编码达到 3.33e12 后产出智能", f"当前有 {fmt(a['bits'])} 编码", a["bits"]/game.MIND_THRESHOLD
        return "提升认知", "认知 3 级解锁推理，4 级解锁科研和缓存", D(game.level(gs, "thinking"))/4
    if not game.dark_open(gs):
        return _goal(gs, "thunder")
    return "重启前积累智能", f"智能 {fmt(a['mind'])} / {fmt(a['price'])}", a["mind"]/a["price"]


@game.precise
def view(gs, panel, batch):
    r = game.rates(gs)
    a = gs["amounts"]
    resources = []
    for tab, key, art in (("items", "bits", "particle"), ("thunder", "power", "thunder"),
                          ("dirt", "silicon", "dirt"), ("wisdom", "mind", "brain"), ("dark", "code", "dark")):
        locked = (tab == "wisdom" and not gs["mind_open"]) or (tab == "dark" and not game.dark_open(gs))
        rate = r.income.get(key)
        if key == "mind" and (a["bits"] < game.MIND_THRESHOLD or a["mind"] >= r.capacity):
            rate = D(0)
        resources.append(dict(tab=tab, label=game.TABS[tab], art=art, name=game.RESOURCES[key], value=fmt(a[key]),
                              compact=compact(a[key]),
                              rate="+"+fmt(rate)+"/秒" if rate is not None else None, locked=locked))
    title, detail, progress = _goal(gs, panel)
    return dict(panel=panel, batch=batch, resources=resources,
                batches=[dict(id=k, label=v, step=game.BATCH_STEPS[k]) for k, v in game.BATCHES.items()],
                goal=dict(title=title, detail=detail, ratio=min(1, float(progress))),
                cards=list(_cards(gs, r, panel, batch)))


def offline_report(seconds, gains):
    if seconds <= 300:
        return None
    return dict(seconds=min(seconds, game.OFFLINE_CAP), capped=seconds > game.OFFLINE_CAP,
                gains=[dict(name=game.RESOURCES[k], value=fmt(v)) for k, v in gains.items() if v])
