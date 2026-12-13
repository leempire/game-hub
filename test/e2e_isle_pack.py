"""Run with python test/run_e2e_isolated.py e2e_isle_pack."""
import os
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player, BASE, OUTPUT


def field(page, name):
    return page.get_by_test_id("isle-"+name)


def tap(page, name):
    field(page, name).tap()


def photo(page, name, width, height):
    page.set_viewport_size(dict(width=width, height=height))
    page.wait_for_timeout(360)
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.screenshot(path=OUTPUT/("isle-"+name+".png"))
    if name in ("small", "short", "start", "land", "team-small"):
        for control in ["detail", "ready", "offer-0", "slot-0", "slot-4", "route"]:
            expect(field(page, control)).to_be_in_viewport(ratio=.97)
        slots = [field(page, "slot-"+str(i)).bounding_box() for i in range(5)]
        assert len({s["y"] for s in slots}) == 1 and slots[-1]["x"]+slots[-1]["width"] <= width
        assert all(s["width"] >= 44 for s in slots)


def open_lobby(p, query, preset):
    p.get_by_test_id("home-search").fill(query)
    p.get_by_test_id("game-card-isle_pack").tap()
    p.get_by_text("创建房间", exact=True).click()
    expect(p.get_by_text("房间号", exact=True)).to_be_visible()
    p.get_by_test_id("room-settings-row").click()
    p.get_by_test_id("room-settings-voyage-"+preset).click()
    p.get_by_test_id("room-settings-close").click()
    return urlsplit(p.url).path.rsplit("/", 1)[-1]


def buy(player, item, slot):
    p = player.page
    tap(p, "offer-"+str(item))
    expect(field(p, "offer-"+str(item))).to_have_attribute("aria-pressed", "true")
    i = len(player.frames)
    tap(p, "slot-"+str(slot))
    expect(field(p, "offer-"+str(item))).to_contain_text("售出")
    return player.message("isle_pack_state", lambda m: m["game"]["market"][item] is None, offset=i)["game"]


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        host = Player(browser, errors, 390, 844, touch=True, nickname="山间听风")
        guest = Player(browser, errors, 320, 568, touch=True, nickname="泊云")
        a, b = host.page, guest.page
        try:
            code = open_lobby(a, "自走棋", "short")
            tap(a, "logbook")
            expect(field(a, "profile")).to_contain_text("0 / 33")
            tap(a, "logbook-tab-2")
            expect(field(a, "starter-sprout")).to_be_disabled()
            tap(a, "logbook-close")
            b.goto(BASE+"/room/"+code)
            b.get_by_text("准 备", exact=True).click()
            a.get_by_text("开始游戏", exact=True).click()
            for p in (a, b):
                expect(field(p, "draft")).to_be_visible()
                expect(field(p, "ready")).to_be_disabled()
                expect(field(p, "money")).to_contain_text("10")
                expect(field(p, "hint")).to_be_visible()
            photo(b, "small", 320, 568)
            photo(a, "start", 390, 844)
            tap(a, "book")
            tap(a, "tab-3")
            tap(a, "guide-kirin")
            expect(field(a, "guide")).to_contain_text("乘风")
            photo(a, "guide", 390, 844)
            a.go_back()
            expect(field(a, "guide")).not_to_be_visible()
            tap(a, "offer-3")
            tap(a, "freeze")
            expect(field(a, "freeze")).to_contain_text("解锁")
            tap(a, "roll")
            expect(field(a, "money")).to_contain_text("9")
            first = buy(host, 1, 0)
            assert first["market"][3]["frozen"] and first["team"][0]
            tap(a, "offer-2")
            photo(a, "select", 390, 844)
            tap(a, "slot-1")
            expect(field(a, "money")).to_contain_text("3")
            tap(a, "slot-0")
            tap(a, "sell")
            expect(field(a, "confirm")).to_contain_text("送别")
            tap(a, "decline")
            tap(a, "slot-2")
            expect(field(a, "slot-2")).to_have_attribute("aria-label", "第 3 位，"+first["team"][0]["name"]+
                " 1 星，攻击 "+str(first["team"][0]["attack"])+"，生命 "+str(first["team"][0]["health"]))
            tap(a, "slot-2")
            tap(a, "route")
            expect(field(a, "flag")).to_contain_text("3 号")
            photo(a, "land", 844, 390)
            photo(a, "short", 568, 320)
            photo(a, "wide", 1180, 824)
            assert not any(m["type"] == "isle_pack_state" for m in guest.frames)
            tap(a, "ready")
            expect(field(a, "ready")).to_contain_text("撤回")
            tap(a, "ready")
            expect(field(a, "ready")).to_contain_text("确认出战")
            buy(guest, 0, 0)
            buy(guest, 2, 1)
            tap(a, "ready")
            tap(b, "ready")
            for p in (a, b):
                expect(field(p, "battle")).to_be_visible()
            tap(a, "play")
            tap(a, "speed")
            tap(a, "next")
            photo(a, "battle", 390, 844)
            tap(a, "prev")
            photo(b, "play-small", 320, 568)
            tap(a, "skip")
            expect(field(a, "tally")).to_contain_text("我方最高输出")
            tap(a, "continue")
            expect(field(a, "offer-3")).to_have_attribute("aria-pressed", "false")
            expect(field(a, "freeze")).to_have_count(0)
            tap(a, "offer-3")
            expect(field(a, "freeze")).to_contain_text("解锁")
            tap(a, "freeze")
            expect(field(a, "freeze")).to_contain_text("锁货")
            tap(a, "offer-3")
            tap(b, "continue")
            expect(field(b, "draft")).to_be_visible()
            buy(host, 0, 0)
            buy(host, 1, 3)
            buy(host, 2, 4)
            buy(guest, 0, 2)
            buy(guest, 1, 3)
            buy(guest, 2, 4)
            buy(host, 4, 0)
            photo(a, "team", 390, 844)
            photo(b, "team-small", 320, 568)
            tap(a, "audio")
            expect(field(a, "audio")).to_have_attribute("aria-label", "开启音效")
            a.reload()
            expect(field(a, "battle")).to_be_visible()
            tap(a, "continue")
            expect(field(a, "audio")).to_have_attribute("aria-label", "开启音效")
            expect(field(a, "money")).to_contain_text("1")
            tap(a, "audio")
            tap(a, "log")
            expect(field(a, "battle")).to_be_visible()
            a.go_back()
            expect(field(a, "draft")).to_be_visible()
            tap(a, "rival")
            tap(a, "rival-0")
            expect(field(a, "detail")).to_contain_text("上轮")
            tap(a, "rival")
            tap(a, "route")
            expect(field(a, "flags")).to_contain_text("5 号")
            tap(a, "anchor-4")
            expect(field(a, "flag")).to_contain_text("5 号")
            last = None
            for number in range(2, 6):
                pos = len(host.frames)
                tap(a, "ready")
                expect(field(a, "ready")).to_contain_text("撤回")
                tap(b, "ready")
                last = host.message("isle_pack_state", lambda m: (m["game"].get("last") or {}).get("number") == number,
                                    offset=pos)["game"]
                for page in (a, b):
                    expect(field(page, "battle")).to_be_visible()
                assert len(last["last"]["lineup"]) == 10 and last["last"]["anchors"][0] == 4
                if number == 2:
                    tap(a, "play")
                    tap(a, "next")
                    photo(a, "duel", 390, 844)
                    photo(a, "duel-wide", 1180, 820)
                    photo(a, "duel-flat", 568, 320)
                    photo(a, "duel-phone", 390, 844)
                tap(a, "continue")
                tap(b, "continue")
                if last["winner"]:
                    break
                expect(field(a, "draft")).to_be_visible()
                if number == 2:
                    replacement = next(m for m in last["legal"] if m["op"] == "replace")
                    tap(a, "offer-"+str(replacement["source"]))
                    tap(a, "slot-"+str(replacement["target"]))
                    expect(field(a, "confirm")).to_contain_text("换将")
                    tap(a, "accept")
                    expect(field(a, "offer-"+str(replacement["source"]))).to_contain_text("售出")
            assert last and last["winner"]
            for p in [a, b]:
                expect(p.get_by_test_id("game-result")).to_be_visible()
            expect(field(a, "earned")).to_contain_text("初航者")
            tap(a, "earnings-log")
            expect(field(a, "profile")).to_contain_text("1 航程")
            tap(a, "badge-sprout")
            expect(field(a, "badge-sprout")).to_contain_text("佩戴中")
            photo(a, "book", 390, 844)
            tap(a, "logbook-tab-1")
            photo(a, "collection", 390, 844)
            tap(a, "logbook-tab-2")
            tap(a, "starter-sprout")
            expect(field(a, "starter-sprout")).to_contain_text("已选")
            photo(a, "starter", 390, 844)
            tap(a, "logbook-close")
            tap(a, "final-replay")
            expect(field(a, "continue")).to_contain_text("查看结算")
            tap(a, "continue")
            b.get_by_test_id("game-result-history").click()
            b.locator('[data-testid^="history-record-"]').first.click()
            expect(field(b, "history")).to_be_visible()
            tap(b, "rewatch")
            expect(field(b, "history-dialog")).to_be_visible()
            tap(b, "skip")
            expect(field(b, "tally")).to_be_visible()
            photo(b, "review", 390, 844)
            tap(b, "continue")
            expect(field(b, "history-dialog")).not_to_be_visible()
            a.get_by_test_id("game-result-room").click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            for player in [host, guest]:
                for msg in player.frames:
                    assert "captains" not in str(msg) and "game_state" not in str(msg)
            a.goto(BASE)
            open_lobby(a, "fdst", "long")
            a.get_by_test_id("bot-difficulty-hard").tap()
            a.get_by_text("添加人机", exact=True).click()
            a.get_by_text("开始游戏", exact=True).click()
            expect(field(a, "draft")).to_contain_text("先胜 4 轮")
            expect(field(a, "offer-0")).to_contain_text("荷蛙")
            expect(field(a, "offer-1")).to_contain_text("巡犬")
            expect(field(a, "draft")).to_contain_text("初航者")
            buy(host, 0, 0)
            buy(host, 1, 1)
            tap(a, "ready")
            expect(field(a, "battle")).to_be_visible(timeout=12000)
            tap(a, "play")
            for _ in range(30):
                if "巡犬 · 接力" in field(a, "comment").inner_text():
                    break
                tap(a, "next")
            expect(field(a, "combo-black")).to_contain_text("2 连携")
            expect(field(a, "fighter-0")).to_have_attribute("aria-label", re.compile("露灵"))
            photo(a, "summon", 390, 844)
            tap(a, "continue")
            a.go_back()
            expect(field(a, "leave-confirm")).to_be_visible()
            tap(a, "stay")
            tap(a, "leave")
            tap(a, "quit")
            expect(a.get_by_test_id("home-search")).to_be_visible()
            assert not errors, errors
            print("Isle pack passed private shops, a five-pet line, progression, replay, record, bot and back.")
        except Exception:
            for i, p in enumerate([a, b]):
                print("Client", i, p.locator("body").inner_text()[-480:], errors)
                p.screenshot(path=OUTPUT/f"isle-failed-{i}.png")
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    raise SystemExit(main())
