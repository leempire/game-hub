"""藏色对决的人机只接收玩家视图。困难档按每次报色的前缀长度更新余量分布。"""
from collections import defaultdict


def arrange(view, difficulty, rng):
    stock = view["stock"]
    if difficulty == "easy":
        line = [i for i, count in enumerate(stock) for _ in range(count)]
        rng.shuffle(line)
        return line
    # Keep early runs short. The strongest bot hides each colour once per layer.
    line = []
    for n in range(max(stock)):
        layer = [i for i, count in enumerate(stock) if count > n]
        rng.shuffle(layer)
        if line and len(layer) > 1 and line[-1] == layer[0]:
            layer.reverse()
        line.extend(layer)
    if difficulty == "normal":
        a, b = rng.sample(range(len(line)), 2)
        line[a], line[b] = line[b], line[a]
    return line


def _prefix(counts, color, lost):
    """Distribution of what remains after a hit with exactly lost-1 other pieces above it."""
    if lost == 0:
        if not counts[color]:
            yield counts, 1
        return
    if not counts[color] or lost > sum(counts):
        return
    states = {counts: 1}
    for _ in range(lost-1):
        following = defaultdict(int)
        for left, weight in states.items():
            for i, n in enumerate(left):
                if i != color and n:
                    key = left[:i] + (n-1,) + left[i+1:]
                    following[key] += weight*n
        states = following
    for left, weight in states.items():
        yield left[:color] + (left[color]-1,) + left[color+1:], weight * left[color]


def _estimates(view):
    # All sequences start with identical counts. Each observation length is fixed,
    # so the denominator (number of possible prefixes) cancels in the posterior.
    initial = (view["copies"],) * len(view["colors"])
    states = {initial: 1}
    for event in view["history"]:
        if event["side"] != view["your_color"]:
            continue
        following = defaultdict(int)
        for counts, weight in states.items():
            for left, factor in _prefix(counts, event["color"], event["lost"]):
                following[left] += weight * factor
        states = following
    scores = defaultdict(float)
    for counts, weight in states.items():
        n = sum(counts)
        for i in view["legal"]:
            if counts[i]:
                # Expected first matching position plus a bonus for ending immediately.
                scores[i] += weight * ((n+1)/(counts[i]+1) + (2/n if counts[i] == 1 else 0))
    return scores


def choose(view, difficulty, rng):
    legal = view["legal"]
    if difficulty == "easy":
        return rng.choice(legal)
    if difficulty == "hard":
        score = _estimates(view)
    else:
        # A colour absent throughout a long discarded prefix is probably still present.
        score = {i: 0 for i in legal}
        for event in view["history"]:
            if event["side"] == view["your_color"] and event["color"] in score:
                score[event["color"]] += event["lost"]-2
    best = max(score[i] for i in legal)
    return rng.choice([i for i in legal if score[i] == best])
