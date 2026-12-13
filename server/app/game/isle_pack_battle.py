"""浮岛兽团。用两份阵容副本结算，输出可逐帧回放的公开战报。"""

from dataclasses import dataclass

from .isle_pack_catalog import FLAGS, GOODS, PETS, ROUTES, SIDES, stats


def public_pet(pet):
    if not pet:
        return None
    atk, hp = stats(pet)
    return dict(key=pet["key"], name=PETS[pet["key"]]["name"], stars=pet["stars"], attack=atk, health=hp, charm=pet["charm"])


@dataclass(slots=True)
class _Fighter:
    slot: int
    key: str
    power: int
    hp: int
    max_hp: int
    amount: int
    charm: str | None
    shield: int = 0
    attacks: int = 0
    triggers: int = 0
    saved: bool = False
    damage: int = 0

    @property
    def team(self):
        return self.slot // 4

    @property
    def lane(self):
        return self.slot % 4 // 2

    @property
    def name(self):
        return PETS[self.key]["name"]

    def grow(self, attack=0, health=0, shield=0):
        self.power = max(1, self.power + attack)
        self.hp += health
        self.max_hp += health
        self.shield += shield

    def once(self, limit=1):
        if self.triggers >= limit:
            return False
        self.triggers += 1
        return True

    def take(self, amount):
        block = min(self.shield, amount)
        self.shield -= block
        hurt = amount - block
        self.hp = max(0, self.hp - hurt)
        if self.hp == 0 and self.charm == "seed" and not self.saved:
            self.saved = True
            self.hp = GOODS["seed"]["amount"]
            return hurt, True
        return hurt, False


def _fighter(i, p):
    n = PETS[p["key"]]["amounts"][p["stars"]-1]
    return _Fighter(i, p["key"], p["attack"], p["health"], p["health"], n, p["charm"])


class _Battle:
    """每次交锋先确定双方全部打击，再结算存活及退场触发，不使用座位打破平局。"""

    def __init__(self, teams, flag, lanes, recording):
        self.lineup = [public_pet(p) for team in teams for p in team]
        self.grid = [_fighter(i, p) if p else None for i, p in enumerate(self.lineup)]
        self.flag = flag
        self.lanes = lanes
        self.recording = recording
        self.steps = []

    def live(self, team=None, lane=None):
        return [p for p in self.grid if p and p.hp and (team is None or p.team == team)
                and (lane is None or p.lane == lane)]

    def front(self, team, lane=None):
        return next(iter(self.live(team, lane)), None)

    def partner(self, unit):
        other = self.grid[unit.slot ^ 1]
        return other if other and other.hp else None

    def step(self, kind, label, sources=(), targets=()):
        if self.recording:
            self.steps.append(dict(kind=kind, text=label,
                                   sources=[p.slot for p in sources], targets=[p.slot for p in targets],
                                   state=[[p.power, p.hp, p.shield] if p else None for p in self.grid]))

    def open(self):
        self.step("start", "两队登岛，准备交锋")
        flag = FLAGS[self.flag]
        flagged = []
        for team in range(2):
            units = self.live(team, self.lanes[team])
            if self.flag == "moon":
                units = units[:1]
            for u in units:
                u.grow(flag.get("atk", 0), flag.get("hp", 0), flag.get("shield", 0))
                flagged.append(u)
        if flagged:
            self.step("flag", flag["name"] + " · " + flag["detail"], targets=flagged)
        # 珍珠扣和同路护盾先于镜鳐，所有加攻在眠貘削弱之前，同类加成可叠加。
        for phase in ("shell", "allies", "ray", "tapir"):
            for u in self.live():
                pair = self.partner(u)
                n = u.amount
                targets, gain = [], {}
                if phase == "shell" and u.charm == "shell":
                    targets, gain = [u], dict(shield=GOODS["shell"]["amount"])
                elif phase == "allies":
                    if u.key == "turtle":
                        targets, gain = [u], dict(shield=n)
                    elif u.key == "otter" and pair:
                        targets, gain = [pair], dict(shield=n)
                    elif u.key == "fox" and pair:
                        targets, gain = [pair], dict(attack=n)
                    elif u.key == "bear":
                        targets, gain = self.live(u.team, 1-u.lane), dict(health=n)
                    elif u.key == "moth" and len({p.key for p in self.live(u.team)}) == 4:
                        targets, gain = self.live(u.team), dict(attack=n)
                elif phase == "ray" and u.key == "ray":
                    targets, gain = [p for p in self.live(u.team) if p.shield], dict(attack=n)
                elif phase == "tapir" and u.key == "tapir":
                    targets = self.live(1-u.team, u.lane)[:1]
                    if not targets or targets[0].power == 1:
                        continue
                    gain = dict(attack=-min(n, targets[0].power-1))
                if targets:
                    for p in targets:
                        p.grow(**gain)
                    name = GOODS["shell"]["name"] if phase == "shell" else PETS[u.key]["ability"]
                    labels = {"attack": "攻击", "health": "生命", "shield": "护盾"}
                    desc = "、".join(f"{labels[k]}{v:+}" for k, v in gain.items() if v)
                    self.step("buff", f"{u.name} · {name}  {desc}", [u], targets)

    def pair(self, lane):
        for route in (lane, 1-lane):
            a, b = self.front(0, route), self.front(1, route)
            if a and b:
                return a, b, route
        return self.front(0), self.front(1), None

    def strikes(self, attacker, defender, hits, cues):
        pair = self.partner(attacker)
        value = attacker.power
        if not attacker.attacks:
            if attacker.charm == "feather":
                value += GOODS["feather"]["amount"]
                cues.append("赤羽")
            if attacker.key == "lion" and pair:
                value += attacker.amount
                cues.append("昂首")
        attacker.attacks += 1
        hits.append((attacker, defender, value))
        reserve = self.partner(defender)
        if attacker.key == "raccoon" and reserve and attacker.once(2):
            hits.append((attacker, reserve, attacker.amount))
            cues.append("飞墨")
        if pair and pair.key == "owl" and pair.once(2):
            hits.append((pair, defender, pair.amount))
            cues.append("星引")

    def hit(self, hits, kind, label, duel=()):
        totals, notes = {}, []
        for attacker, target, amount in hits:
            totals[target.slot] = totals.get(target.slot, 0) + amount
            attacker.damage += amount
        injured, dead = [], []
        for slot, amount in totals.items():
            p = self.grid[slot]
            hurt, saved = p.take(amount)
            if saved:
                notes.append(p.name + "新芽护身")
            if not p.hp:
                dead.append(p)
            elif hurt:
                injured.append(p)
        self.step(kind, " · ".join([label, *notes]), [a for a, _, _ in hits],
                  [self.grid[i] for i in totals])
        for p in injured:
            pair = self.partner(p)
            if p.key == "ram" and p.once(2):
                p.grow(attack=p.amount)
                self.step("buff", f"岩羊 · 冲劲  攻击 +{p.amount}", [p], [p])
            if pair and pair.key == "hare" and p.hp < p.max_hp and pair.once(2):
                heal = min(pair.amount, p.max_hp-p.hp)
                p.hp += heal
                self.step("heal", f"芽兔 · 草药  回复 {heal} 生命", [pair], [p])
        for u in duel:
            if not u.hp:
                continue
            if u.key == "leopard" and any(not other.hp for other in duel):
                u.grow(shield=u.amount)
                self.step("buff", f"雪豹 · 追风  护盾 +{u.amount}", [u], [u])
        return dead

    def depart(self, dead):
        # 退场效果只取这一批伤害结算后仍在场的伙伴。余烬可能引发下一批退场。
        while dead:
            bursts = []
            self.step("out", "、".join(u.name for u in dead) + "退场", dead)
            for u in dead:
                pair, n = self.partner(u), u.amount
                if u.key == "finch" and pair:
                    pair.grow(attack=n, health=n)
                    self.step("buff", f"铃雀 · 回铃  攻击和生命 +{n}", [u], [pair])
                if u.key == "whale":
                    allies = self.live(u.team)
                    if allies:
                        for other in allies:
                            other.grow(attack=n, health=n)
                        self.step("buff", f"霞鲸 · 云潮  全队攻击和生命 +{n}", [u], allies)
                if u.key == "ferret":
                    foe = self.front(1-u.team, u.lane) or self.front(1-u.team)
                    if foe:
                        bursts.append((u, foe, n))
                for deer in self.live(u.team):
                    allies = [p for p in self.live(u.team) if p is not deer]
                    if deer.key == "deer" and allies and deer.once(2):
                        for other in allies:
                            other.grow(shield=deer.amount)
                        self.step("buff", f"苔鹿 · 森歌  队友护盾 +{deer.amount}", [deer], allies)
            dead = self.hit(bursts, "spark", "焰貂 · 余烬") if bursts else []

    def run(self, number):
        self.open()
        lane = (number-1) % 2
        # 伤害最小为 1，恢复、增益、复活都有触发上限。另设保护，未来新增技能不能卡住房间。
        for _ in range(80):
            a, b, route = self.pair(lane)
            if not a or not b:
                break
            for fighter in (a, b):
                for u in self.live(fighter.team, 1-fighter.lane):
                    if u.key == "kirin" and u.once(3):
                        u.grow(attack=u.amount, health=u.amount)
                        self.step("buff", f"青麟 · 乘风  攻击和生命 +{u.amount}", [u], [u])
            hits, cues = [], []
            self.strikes(a, b, hits, cues)
            self.strikes(b, a, hits, cues)
            where = ROUTES[route] if route is not None else "两路会合"
            label = " · ".join([where, f"{a.name} 对阵 {b.name}", *dict.fromkeys(cues)])
            self.depart(self.hit(hits, "clash", label, (a, b)))
            lane = 1-route if route is not None else 1-lane
        remaining = [len(self.live(i)) for i in range(2)]
        winner = SIDES[0] if remaining[0] and not remaining[1] else (
            SIDES[1] if remaining[1] and not remaining[0] else "draw")
        return dict(number=number, flag=self.flag, flag_name=FLAGS[self.flag]["name"], lanes=list(self.lanes), lineup=self.lineup,
                    steps=self.steps, remaining=remaining, winner=winner,
                    damage=[p.damage if p else 0 for p in self.grid])


def resolve(teams, flag, lanes, number, *, recording=True):
    """teams[0] 是第一席。每队为上路先锋、上路后援、下路先锋、下路后援。"""
    return _Battle(teams, flag, lanes, recording).run(number)
