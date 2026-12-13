"""Run with python test/run_e2e_isolated.py e2e_color_duel."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player, BASE, OUTPUT


def tap(page, name):
    page.get_by_test_id("duel-" + name).tap()


def resize(page, width, height, name):
    page.set_viewport_size(dict(width=width, height=height))
    page.wait_for_timeout(300)
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.screenshot(path=OUTPUT / ("duel-" + name + ".png"))


def arrange(player, line):
    for i, color in enumerate(line):
        tap(player.page, "color-" + str(color))
        expect(player.page.get_by_test_id("duel-own-count")).to_have_text(str(i+1))


def lock(page):
    tap(page, "lock")
    tap(page, "dialog-yes")


def preset(page, name):
    page.get_by_test_id("room-settings-row").click()
    page.get_by_test_id("room-settings-stack_size-" + name).click()
    page.get_by_test_id("room-settings-close").click()


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        host = Player(browser, errors, 390, 844, touch=True, nickname="南山")
        peer = Player(browser, errors, 320, 568, touch=True, nickname="云上")
        a, b = host.page, peer.page
        try:
            a.get_by_test_id("game-card-color_duel").tap()
            a.get_by_text("创建房间", exact=True).click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            code = urlsplit(a.url).path.rsplit("/", 1)[-1]
            b.goto(BASE + "/room/" + code)
            preset(a, "short")
            b.get_by_text("准 备", exact=True).click()
            a.get_by_text("开始游戏", exact=True).click()
            for page in [a, b]:
                expect(page.get_by_test_id("duel-status")).to_have_text("排列棋子")
            resize(b, 320, 568, "small")
            arrange(host, [0, 2, 1])
            tap(a, "slot-2")
            tap(a, "slot-1")
            expect(a.get_by_test_id("duel-slot-1")).to_contain_text("蓝")
            tap(a, "undo")
            expect(a.get_by_test_id("duel-own-count")).to_have_text("2")
            tap(a, "fill")
            expect(a.get_by_test_id("duel-own-count")).to_have_text("9")
            resize(a, 390, 844, "arrange")
            tap(a, "clear")
            tap(a, "dialog-yes")
            expect(a.get_by_test_id("duel-own-count")).to_have_text("0")
            assert not any(m["type"] == "color_duel_state" for m in peer.frames)
            arrange(host, [0, 1, 2]*3)
            lock(a)
            expect(b.get_by_text("对手已锁定", exact=True)).to_be_visible()
            arrange(peer, [0]*3+[1]*3+[2]*3)
            lock(b)
            expect(a.get_by_test_id("duel-status")).to_have_text("轮到你报色")
            tap(a, "color-1")
            tap(a, "color-2")
            resize(a, 390, 844, "call")
            tap(a, "call")
            expect(b.get_by_test_id("duel-event")).to_contain_text("丢 7 枚")
            resize(b, 320, 568, "loss")
            b.reload()
            expect(b.get_by_test_id("duel-own-count")).to_have_text("2")
            expect(b.get_by_test_id("duel-slot-0")).to_contain_text("绿")
            for i, (page, color) in enumerate([(b, 0), (a, 0), (b, 1), (a, 2), (b, 2), (a, 2)]):
                tap(page, "color-" + str(color))
                tap(page, "call")
                if i == 1:
                    expect(a.get_by_test_id("duel-event")).to_contain_text("丢 0 枚")
                    expect(a.get_by_test_id("duel-color-0")).to_be_disabled()
                    tap(a, "log")
                    expect(a.get_by_test_id("color-duel-history")).to_contain_text("丢 7 枚")
                    a.get_by_text("返回对局", exact=True).click()
                    resize(a, 844, 390, "landscape")
            expect(a.get_by_text("你赢了", exact=True)).to_be_visible()
            expect(b.get_by_text("对手获胜", exact=True)).to_be_visible()
            b.get_by_test_id("game-result-history").click()
            b.locator("[data-testid^=history-record-]").first.click()
            expect(b.get_by_test_id("color-duel-history")).to_contain_text("丢 7 枚")
            a.get_by_test_id("game-result-room").click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            for player in [host, peer]:
                for msg in player.frames:
                    assert "lines" not in str(msg) and "game_state" not in str(msg)
            # New room with a hard bot and the larger board.
            a.goto(BASE)
            a.get_by_test_id("game-card-color_duel").tap()
            a.get_by_text("创建房间", exact=True).click()
            preset(a, "long")
            a.get_by_test_id("bot-difficulty-hard").click()
            a.get_by_text("添加人机", exact=True).click()
            a.get_by_text("开始游戏", exact=True).click()
            tap(a, "fill")
            expect(a.get_by_test_id("duel-own-count")).to_have_text("16")
            resize(a, 1180, 824, "wide")
            lock(a)
            tap(a, "color-3")
            tap(a, "call")
            expect(a.get_by_test_id("duel-event")).to_contain_text("对手报")
            a.go_back()
            expect(a.get_by_test_id("duel-leave-confirm")).to_be_visible()
            a.get_by_text("取消", exact=True).click()
            tap(a, "leave")
            tap(a, "quit")
            expect(a.get_by_test_id("game-card-color_duel")).to_be_visible()
            assert not errors, errors
            print("Color duel passed both clients, counts, privacy, reload, history, bot and browser back.")
        except Exception:
            for i, page in enumerate([a, b]):
                print("Client", i, page.locator("body").inner_text()[-420:], errors)
                page.screenshot(path=OUTPUT / f"duel-failed-{i}.png")
            raise
        finally:
            browser.close()
