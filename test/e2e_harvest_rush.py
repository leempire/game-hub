"""两人冲刺、改装选择、队员、触控、断线后计时与数值布局。"""

import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from e2e_gold_miner_smoke import BASE, OUTPUT, Player
from e2e_harvest_rail import el, stable, state


def capture(page, label):
    page.screenshot(path=OUTPUT / f"rush-{label}.png")


def single(page, *ids):
    for key in ids:
        assert el(page, key).evaluate(
            "v=>v.scrollHeight<=v.clientHeight+1 && v.scrollWidth<=v.clientWidth+1"
        ), key


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--use-gl=angle"],
        )
        host = Player(browser, errors, 1120, 560, nickname="领机手")
        guest = Player(browser, errors, 844, 390, touch=True, nickname="调度员")
        a, b = host.page, guest.page
        for page in (a, b):
            page.set_default_timeout(30000)
            page.evaluate("localStorage.setItem('harvest.options.v1',JSON.stringify({quality:'low'}))")
        try:
            a.get_by_test_id("home-search").fill("fsyy")
            a.get_by_test_id("game-card-harvest").click()
            a.get_by_text("创建房间", exact=True).click()
            a.get_by_test_id("guide-skip").click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            code = urlsplit(a.url).path.rsplit("/", 1)[-1]
            a.get_by_test_id("room-settings-row").click()
            a.get_by_test_id("room-settings-season-rush").click()
            a.get_by_test_id("room-settings-close").click()
            b.goto(f"{BASE}/harvest/{code}", timeout=90000)
            b.get_by_test_id("guide-skip").tap()
            b.get_by_text("准 备", exact=True).tap()
            a.get_by_text("开始游戏", exact=True).click()
            initial = host.message("game_start")["game"]
            assert initial == guest.message("game_start")["game"]
            assert initial["rush"]["limit"] == 3600 and initial["mode"] == "rush"
            for page in (a, b):
                expect(el(page, "play")).to_be_visible(timeout=55000)
            before = stable(a)
            single(a, "mods", "countdown", "total")
            a.keyboard.press("j")
            expect(el(a, "rush-count")).to_contain_text("可选 1")
            capture(a, "offers")
            el(a, "reroll").click()
            expect(el(a, "reroll")).to_contain_text("换牌 1")
            a.keyboard.press("1")
            expect(el(a, "rush-count")).to_contain_text("暂无")
            el(a, "rally-team").click()
            el(a, "team-rally").click()
            el(a, "close").click()
            el(a, "auto").click()
            el(a, "wind").click()
            el(b, "mills").tap()
            for width, height in [(592, 272), (320, 568), (844, 390)]:
                b.set_viewport_size(dict(width=width, height=height))
                b.wait_for_timeout(450)
                single(
                    b,
                    "effect-0",
                    "effect-1",
                    "effect-2",
                    "rush-time",
                    "rush-count",
                    "rush-score",
                    "rush-tier-3",
                )
                for k in range(3):
                    rect = el(b, "draft-" + str(k)).bounding_box()
                    assert min(rect["width"], rect["height"]) >= 44
                assert b.evaluate("document.body.scrollWidth<=innerWidth")
                capture(b, str(width))
            el(b, "draft-1").tap()
            sent = state(host, lambda s: s["players"][1]["draft"]["revision"] == 1)
            p, q = sent["players"]
            assert p["draft"]["branches"] == [1, 0, 0] and q["draft"]["branches"] == [0, 1, 0]
            assert p["draft"]["rerolls"] == 1 and q["draft"]["rerolls"] == 2
            el(b, "close").tap()
            el(b, "auto").tap()
            el(b, "wind").tap()
            state(host, lambda s: all(row["stock"] > 0 for row in s["players"]))
            assert before == stable(a)
            capture(a, "drive")
            off = len(guest.frames)
            b.reload(timeout=90000)
            sync = guest.message("sync", lambda m: (m.get("game") or {}).get("full"), offset=off, timeout=45)[
                "game"
            ]
            assert sync["frame"] >= sent["frame"] and sync["players"][1]["draft"]["revision"] == 1
            assert sync["rush"]["thresholds"] == initial["rush"]["thresholds"]
            expect(el(b, "play")).to_be_visible(timeout=45000)
            expect(el(b, "countdown")).to_be_visible()
            single(b, "mods", "countdown", "total")
            for page in (b, a):
                el(page, "menu").click()
                el(page, "menu-leave").click()
                el(page, "confirm-leave").click()
                expect(page.get_by_test_id("home-search")).to_be_visible()
            assert not errors, errors
            print("双人改装、换牌、倒计时、队伍、触控、重连与窄屏数值布局通过")
        except Exception:
            for page, key in ((a, "host"), (b, "guest")):
                print(key, page.locator("body").inner_text()[-370:])
                capture(page, "error-" + key)
            print(errors[:3])
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
