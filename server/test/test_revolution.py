"""数衍的原版公式、整秒结算、批量价格和重启隔离。"""
from copy import deepcopy
from decimal import Decimal as D
import json
import random

import pytest

from app.game import revolution as game


def buy(gs, key, tab="items", count="one", confirm=False):
    return game.apply(gs, tab, key, count, confirm, random.Random(1))


def test_first_bit_chains_cloning_and_hardware():
    s = game.new_save()
    a = s["amounts"]
    with pytest.raises(ValueError):
        buy(s, "compile:0")
    game.advance(s, 1)
    assert buy(s, "compile:0") == 1
    assert a["item0"] == 1 and a["bits"] == a["power"] == 0
    game.advance(s, 1000)
    assert buy(s, "compile:0", count="max") == 100 and s["items"] == 2
    game.advance(s, 9)
    buy(s, "compile:1")
    assert a["item0"] == 1 and a["item1"] == 1 and a["bits"] == 9
    game.advance(s, 10)
    assert a["bits"] == 109 and a["item0"] == 21
    buy(s, "clone:0")
    assert a["item1"] == 0
    buy(s, "compile:0")
    assert a["item0"] == 23
    game.advance(s, 100)
    buy(s, "build:0", "dirt")
    assert game.advance(s, 100)["silicon"] == 7
    game.advance(s, 50)
    buy(s, "material", "thunder")
    assert game.rates(s).income["power"] == D("1.1")
    assert game.decode(json.loads(json.dumps(s, default=str))) == s


def test_offline_equals_second_by_second_even_across_unlock():
    rng = random.Random(357)
    for count in (1, 2, 5, 12, 22):
        s = game.new_save()
        s["items"] = count
        for i in range(count):
            s["amounts"][f"item{i}"] = D(rng.randint(1, 99))
            s["levels"][f"run:{i}"] = rng.randint(1, 3)
        s["amounts"]["bits"] = game.MIND_THRESHOLD-1400
        each = deepcopy(s)
        for _ in range(90):
            game.advance(each, 1)
        game.advance(s, 90)
        assert s.keys() == each.keys()
        for key, expected in each["amounts"].items():
            assert s["amounts"][key] == pytest.approx(expected, rel=D("1e-35"))
        assert s["mind_open"] == each["mind_open"]
    s = game.new_save()
    s["amounts"].update(bits=game.MIND_THRESHOLD-10, item0=D(2))
    assert game.advance(s, 15)["mind"] == 1
    assert game.advance(s, 10, grow_mind=False)["mind"] == 0
    assert game.advance(s, 200000)["mind"] == 9999
    assert not game.advance(s, 100)["mind"]


@pytest.mark.parametrize("tab,key", [("items", "run:0"), ("items", "clone:0"), ("thunder", "chaos"),
                                    ("thunder", "material"), ("thunder", "secret"), ("dirt", "process:0"),
                                    ("dirt", "hardware_clone:0")])
def test_batch_charges_exact_geometric_sum(tab, key):
    s = game.new_save()
    a = s["amounts"]
    a.update(bits=D("1e125"), item0=D("1e34"), dirt0=D(101), power=D("1e10"), silicon=D("1e7"))
    game.check_unlocks(s)
    a["item1"] = D("1e9")
    original = deepcopy(s)
    single = deepcopy(s)
    n = int(buy(s, key, tab, "max", True))
    assert 1 < n <= 100
    for _ in range(n):
        buy(single, key, tab, "one", True)
    assert single["levels"] == s["levels"]
    for resource, value in single["amounts"].items():
        if resource != "code":  # independent RNG instances per manual purchase
            assert s["amounts"][resource] == pytest.approx(value, rel=D("1e-35"))
    if key == "process:0":
        assert a["dirt0"] == 0
        with pytest.raises(ValueError):
            buy(original, key, tab, "max")


def test_mind_unlocks_technologies_and_storage():
    s = game.new_save()
    a = s["amounts"]
    with pytest.raises(ValueError):
        buy(s, "tech:0", "wisdom")
    a.update(bits=D("1e33"), power=D("1e16"), item0=D(1), dirt0=D(1))
    game.check_unlocks(s)
    with pytest.raises(ValueError):
        buy(s, "store", "thunder")
    for n in range(4):
        game.advance(s, 150000)
        buy(s, "thinking", "wisdom")
        assert game.level(s, "thinking") == n+1
    game.advance(s, 150000)
    assert a["mind"] == 50000
    buy(s, "brain", "wisdom")
    assert game.rates(s).capacity == 50250
    buy(s, "neutral", "wisdom")
    assert game.rates(s).income["mind"] == D(".5005")
    buy(s, "science", "wisdom")
    assert game.rates(s).tech[0] == D("2401.44")
    old = a["power"]
    cached = buy(s, "store", "thunder", "p50")
    assert cached == a["cache"] and a["power"] == old-cached
    buy(s, "release", "thunder", "max")
    assert a["power"] == old and a["cache"] == 0
    for i, resource in enumerate(("power", "bits", "bits", "silicon", "power")):
        before = dict(a)
        gain = game.rates(s).tech[i]
        buy(s, f"tech:{i}", "wisdom")
        assert a[resource] - before[resource] == (int(gain) if i == 1 else gain)
        assert a["mind"] == before["mind"] - game.TECH[i][1]


def test_dark_unlock_restarts_and_automatic_upgrade_are_not_shared():
    s = game.new_save()
    s["amounts"].update(bits=D("1e50"), power=D("1e18"), mind=D("1e8"))
    s["levels"]["chaos"] = 41
    game.check_unlocks(s)
    buy(s, "chaos", "thunder")
    assert s["amounts"]["code"] == 8000
    buy(s, "brain", "wisdom", "max")
    assert s["amounts"]["price"] == 77779
    s["amounts"]["mind"] = D(77779)
    with pytest.raises(ValueError):
        buy(s, "restart", "dark")
    buy(s, "restart", "dark", confirm=True)
    assert s["restarts"] == 1 and s["amounts"]["bits"] == 10
    assert game.rates(s).income["power"] == 801
    with pytest.raises(ValueError):
        buy(s, "automatic", "thunder", confirm=True)
    with pytest.raises(ValueError):
        buy(s, "enhance:0", "dark")
    buy(s, "unlock:0", "dark")
    with pytest.raises(ValueError):
        buy(s, "unlock:0", "dark")
    buy(s, "enhance:0", "dark", "max")
    assert game.rates(s).program[0] > 2
    s["amounts"]["mind"] = s["amounts"]["price"]
    buy(s, "restart", "dark", confirm=True)
    assert s["amounts"]["ability0"] == 7999
    buy(s, "automatic", "thunder", confirm=True)
    s["amounts"].update(item0=D(100), bits=D(300))
    assert game.auto_upgrade(s, random.Random(2))
    assert s["levels"]["run:0"] == s["levels"]["chaos"] == 2
    assert game.new_save()["amounts"]["bits"] == 10 and "ability0" not in game.new_save()["amounts"]


def test_oversized_resources_stay_precise_and_finite():
    s = game.new_save()
    s["amounts"].update(bits=D("1e9999"), power=D("1e9999"))
    assert buy(s, "compile:0", count="p25") == D("2.5e9997")
    buy(s, "run:0", count="max")
    game.advance(s, game.OFFLINE_CAP)
    assert all(v.is_finite() and v >= 0 for v in s["amounts"].values())
    assert len(json.dumps(s, default=str)) < 900


def test_catalog_uses_existing_save_indices_and_authoritative_quotes():
    from app.game.revolution_view import view, fmt

    s = game.new_save()
    s.update(items=22, dirt=11, mind_open=True, restarts=2)
    s["levels"].update(chaos=41, thinking=4)
    s["amounts"].update(bits=D("1e100"), power=D("1e21"), mind=D("1e6"))
    for prefix, n in (("item", 22), ("dirt", 11)):
        s["amounts"].update({prefix+str(i): D(10)**(i+3) for i in range(n)})
    original = deepcopy(s)
    assert [price for _, price in game.TECH] == [1600, 500, 1600, 1600, 12000]
    assert len(game.ABILITIES) == 10 and game.MAX_PROCESS == 24

    for panel in game.TABS:
        recipes = game.recipes(s, game.rates(s), panel)
        for batch in game.BATCHES:
            data = view(s, panel, batch)
            cards = {c["art"]: c for c in data["cards"]}
            assert len(cards) == len(data["cards"])
            offers = {o["key"]: o for c in cards.values() for o in c["offers"]}
            assert offers.keys() == recipes.keys()
            for key, recipe in recipes.items():
                quote = game.quote(s, recipe, batch)
                assert offers[key]["enabled"] == bool(quote.count)
                assert bool(offers[key]["confirm"]) == bool(recipe.confirm)
                assert [cost["need"] for cost in offers[key]["costs"]] == list(map(fmt, quote.costs.values()))
                assert [cost["missing"] for cost in offers[key]["costs"]] == [
                    fmt(max(0, need - s["amounts"][resource])) for resource, need in quote.costs.items()
                ]
        if panel == "items":
            assert len(cards) == 22 and cards["item7"]["title"] == "数据包"
            assert "数据包" in cards["item8"]["status"]
            assert offers["compile:8"]["costs"][-1]["label"] == "数据包"
        elif panel == "dirt":
            assert len(cards) == 11 and cards["dirt1"]["title"] == "硅锭"
            assert "硅晶" in cards["dirt1"]["status"]
            assert "硅锭" in offers["process:1"]["confirm"] and "重新制造" in offers["process:1"]["confirm"]
    assert s == original
