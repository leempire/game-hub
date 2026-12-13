"""浮岛兽团。用两份阵容副本结算，输出可逐帧回放的公开战报。"""

from dataclasses import dataclass

from .isle_pack_catalog import FLAGS, GOODS, PETS, SIDES, SIZE, SUMMONS, SUMMON_BY, stats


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

    @property
    def team(self):
        return self.slot // SIZE

    @property
    def name(self):
        return PETS[self.key]["name"] if self.key in PETS else SUMMONS[self.key][0]

    def frame(self):
        row = [self.power, self.hp, self.shield]
        if self.key in SUMMONS:
            row.append(self.key)
        return row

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
    """用位置追踪回放，实际队序总是跳过空位。双方同一批的伤害一起生效。"""

    def __init__(self, teams, flag, anchors, recording):
        self.lineup = [public_pet(p) for team in teams for p in team]
        self.grid = [_fighter(i, p) if p else None for i, p in enumerate(self.lineup)]
        self.flag = flag
        self.anchors = list(anchors)
        self.recording = recording
        self.steps = []
        self.feats = [dict(heals=0, summons=0, breaks=0, chain=0) for _ in SIDES]
        self.damage = [0] * len(self.grid)
        self.chain = [0, 0]
        self.beat = 0

    def live(self, side=None):
        units = self.grid if side is None else self.grid[side*SIZE:(side+1)*SIZE]
        return [u for u in units if u and u.hp]

    def behind(self, unit):
        return next((u for u in self.live(unit.team) if u.slot > unit.slot), None)

    def trigger(self, unit):
        if self.beat:
            side = unit.team
            self.chain[side] += 1
            self.feats[side]["chain"] = max(self.feats[side]["chain"], self.chain[side])

    def step(self, kind, label, sources=(), targets=()):
        if self.recording:
            self.steps.append(dict(
                kind=kind, text=label, beat=self.beat, chain=self.chain.copy(),
                sources=list(dict.fromkeys(u.slot for u in sources)),
                targets=list(dict.fromkeys(u.slot for u in targets)),
                state=[u.frame() if u else None for u in self.grid],
            ))

    def boost(self, unit, targets, label=None, *, attack=0, health=0, shield=0):
        if not targets:
            return
        self.trigger(unit)
        for target in targets:
            target.grow(attack, health, shield)
        if self.recording:
            name = label or PETS[unit.key]["ability"]
            desc = "、".join(f"{k}{v:+}" for k, v in
                             (("攻击", attack), ("生命", health), ("护盾", shield)) if v)
            self.step("buff", f"{unit.name} · {name}  {desc}", [unit], targets)

    def open(self):
        self.step("start", "两队登岛，准备交锋")
        flag, marked = FLAGS[self.flag], []
        for side, anchor in enumerate(self.anchors):
            team = self.live(side)
            if team:
                p = next((p for p in team if p.slot % SIZE == anchor), team[0])
                self.anchors[side] = p.slot % SIZE
                p.grow(flag.get("atk", 0), flag.get("hp", 0), flag.get("shield", 0))
                marked.append(p)
        self.step("flag", flag["name"] + " · " + flag["detail"], targets=marked)
        # 先叠盾、加攻，再映潮、减攻，最后双方的夜蝠同时出手。
        for side in range(2):
            team = self.live(side)
            for i, u in enumerate(team):
                n = u.amount
                if u.charm == "shell":
                    self.boost(u, [u], GOODS["shell"]["name"], shield=GOODS["shell"]["amount"])
                if u.key == "turtle":
                    self.boost(u, [u], shield=n)
                elif u.key == "otter" and i:
                    self.boost(u, [team[i-1]], shield=n)
                elif u.key == "fox" and i:
                    self.boost(u, [team[i-1]], attack=n)
                elif u.key == "bear":
                    self.boost(u, [p for p in team if p is not u][:2], health=n)
                elif u.key == "moth" and len({p.key for p in team}) == SIZE:
                    self.boost(u, team, attack=n)
            for u in team:
                if u.key == "ray":
                    self.boost(u, [p for p in team if p.shield], attack=u.amount)
        hits = []
        for u in self.live():
            rivals = self.live(1-u.team)
            if u.key == "tapir" and rivals and rivals[0].power > 1:
                self.boost(u, rivals[:1], attack=-min(u.amount, rivals[0].power-1))
            if u.key == "bat" and rivals:
                hits.append((u, rivals[-1], u.amount))
        if hits:
            self.batches(hits, "spark", "夜蝠 · 逐月  突袭队尾")

    def strikes(self, team, rivals, hits, cues):
        u = team[0]
        value = u.power
        if not u.attacks:
            if u.charm == "feather":
                value += GOODS["feather"]["amount"]
                cues.append("赤羽")
                self.trigger(u)
            if u.key == "lion" and len(team) > 1:
                value += u.amount
                cues.append("昂首")
                self.trigger(u)
        u.attacks += 1
        hits.append((u, rivals[0], value))
        if u.key == "raccoon" and len(rivals) > 1 and u.once(2):
            hits.append((u, rivals[1], u.amount))
            cues.append("飞墨")
            self.trigger(u)
        if len(team) > 1 and team[1].key == "owl" and team[1].once(2):
            hits.append((team[1], rivals[0], team[1].amount))
            cues.append("星引")
            self.trigger(team[1])
        for i, ally in enumerate(team):
            if i and ally.key == "kirin" and ally.once(3):
                self.boost(ally, [ally], attack=ally.amount, health=ally.amount)
            if ally.key == "octopus" and self.beat in (2, 4, 6):
                self.trigger(ally)
                hits.append((ally, rivals[-1], ally.amount))
                cues.append("观星")

    def damage_batch(self, hits, kind, label, duel):
        totals, notes = {}, []
        for source, target, amount in hits:
            totals[target.slot] = totals.get(target.slot, 0) + amount
            self.damage[source.slot] += amount
        injured, dead, broken = [], [], []
        for slot in sorted(totals):
            unit = self.grid[slot]
            armor = unit.shield
            hurt, saved = unit.take(totals[slot])
            if armor and not unit.shield:
                broken.append(unit)
                self.feats[unit.team]["breaks"] += 1
            if saved:
                self.trigger(unit)
                notes.append(unit.name + "新芽护身")
            if not unit.hp:
                dead.append(unit)
            elif hurt:
                injured.append(unit)
        self.step(kind, " · ".join([label, *notes]), [a for a, _, _ in hits],
                  [self.grid[i] for i in totals])
        replies = []
        for unit in injured:
            if unit.key == "ram" and unit.once(2):
                self.boost(unit, [unit], attack=unit.amount)
            hare = self.behind(unit)
            if hare and hare.key == "hare" and unit.hp < unit.max_hp and hare.once(2):
                n = min(hare.amount, unit.max_hp-unit.hp)
                unit.hp += n
                self.trigger(hare)
                self.feats[unit.team]["heals"] += 1
                self.step("heal", f"芽兔 · 草药  回复 {n} 生命", [hare], [unit])
                for other in self.live(unit.team):
                    if other.key == "heron" and other.once(3):
                        replies.append((other, other.amount, "风鹭听泉", -1))
        for unit in duel:
            if unit.hp and unit.key == "leopard" and any(not other.hp for other in duel):
                self.boost(unit, [unit], shield=unit.amount)
        for unit in broken:
            for other in self.live(unit.team):
                if other.key == "crab" and other.once(3):
                    replies.append((other, other.amount, "潮蟹回潮", 0))
        if dead:
            self.depart(dead, replies)
        return replies

    def summon(self, source, slot, key, n):
        power = n
        hp = n if key == "frog" else 2 if key == "bee" else 1
        spirit = _Fighter(slot, SUMMON_BY[key], power, hp, hp, 0, None)
        self.grid[slot] = spirit
        self.trigger(source)
        self.feats[source.team]["summons"] += 1
        self.step("summon", f"{source.name} · 召唤{spirit.name}  {power} 攻 {hp} 血", [source], [spirit])
        for u in self.live(source.team):
            if u.key == "penguin" and u.once(3):
                self.boost(u, [spirit], shield=u.amount)
            elif u.key == "pup" and u.once(3):
                self.boost(u, [u], attack=u.amount, health=u.amount)

    def depart(self, dead, replies):
        self.step("out", "、".join(u.name for u in dead) + "退场", dead)
        effects, copies = [], []
        for u in dead:
            if u.key in ("finch", "whale", "ferret") or u.key in SUMMON_BY:
                for p in self.live(u.team):
                    if p.key == "chameleon" and p.slot > u.slot and not p.triggers:
                        copies.append((p, u))
            if u.key in SUMMON_BY:
                self.summon(u, u.slot, u.key, u.amount)
            else:
                effects.append((u, u.key, u.amount))
        # 原位召唤优先。霓蜥取身前最近的可模仿退场技能，无空位不消耗次数。
        for p, u in reversed(copies):
            n = PETS[u.key]["amounts"][p.amount-1]
            if u.key in SUMMON_BY:
                spaces = [i for i in range(p.team*SIZE, (p.team+1)*SIZE)
                          if not self.grid[i] or not self.grid[i].hp]
                if spaces and p.once():
                    self.summon(p, min(spaces, key=lambda i: abs(i-u.slot)), u.key, n)
            elif p.once():
                effects.append((p, u.key, n))
        for u, key, n in effects:
            if key == "finch":
                other = self.behind(u)
                if other:
                    self.boost(u, [other], "回铃", attack=n, health=n)
            elif key == "whale":
                self.boost(u, self.live(u.team), "云潮", attack=n, health=n)
            elif key == "ferret":
                replies.append((u, n, u.name + "余烬", 0))
            elif key == "nectar":
                self.boost(u, self.live(u.team)[:1], "甘露", health=2)
            elif key == "ember":
                replies.append((u, 3, "焰灵余火", 0))
        for u in dead:
            team = self.live(u.team)
            for deer in team:
                if deer.key == "deer" and deer.once(2):
                    self.boost(deer, team[:2], shield=deer.amount)

    def batches(self, hits, kind, label, duel=()):
        """次生伤害等双方增益、退场和补位全部结束后再一起选目标。"""
        while hits:
            replies = self.damage_batch(hits, kind, label, duel)
            hits, cues, duel = [], [], ()
            for source, amount, reason, pos in replies:
                targets = self.live(1-source.team)
                if targets:
                    self.trigger(source)
                    hits.append((source, targets[pos], amount))
                    cues.append(reason)
            kind, label = "spark", " · ".join(dict.fromkeys(cues))

    def run(self, number):
        self.open()
        # 每击至少 1 点，治疗和二次伤害均有上限，召唤物不再召唤。
        for i in range(1, 81):
            a, b = self.live(0), self.live(1)
            if not a or not b:
                break
            self.beat, self.chain = i, [0, 0]
            hits, cues = [], []
            self.strikes(a, b, hits, cues)
            self.strikes(b, a, hits, cues)
            label = " · ".join([f"{a[0].name} 对阵 {b[0].name}", *dict.fromkeys(cues)])
            self.batches(hits, "clash", label, (a[0], b[0]))
        remaining = [len(self.live(i)) for i in range(2)]
        winner = SIDES[0] if remaining[0] and not remaining[1] else (
            SIDES[1] if remaining[1] and not remaining[0] else "draw")
        return dict(number=number, flag=self.flag, flag_name=FLAGS[self.flag]["name"],
                    anchors=self.anchors, lineup=self.lineup, steps=self.steps,
                    summons={k: v[0] for k, v in SUMMONS.items()},
                    remaining=remaining, winner=winner, damage=self.damage, feats=self.feats)


def resolve(teams, flag, anchors, number, *, recording=True):
    """两队各五个位置，由前至后。战斗不修改集市阵容，也不消耗随机数。"""
    return _Battle(teams, flag, anchors, recording).run(number)
