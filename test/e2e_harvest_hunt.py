"""农场风仪分工，双方各自改造、重连与最窄横屏。"""

import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

from e2e_gold_miner_smoke import BASE, OUTPUT, Player
from e2e_harvest_terrace import el, stable, state


def photo(page, name):
    page.screenshot(path=OUTPUT / f"hunt-{name}.png")


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--use-gl=angle"],
        )
        host = Player(browser, errors, 1080, 536, nickname="南风")
        guest = Player(browser, errors, 844, 390, touch=True, nickname="拾穗")
        a, b = host.page, guest.page
        try:
            for p in (a, b):
                p.set_default_timeout(30000)
            a.get_by_test_id("home-search").fill("fsyy")
            a.get_by_test_id("game-card-harvest").click()
            a.get_by_text("创建房间", exact=True).click()
            a.get_by_test_id("guide-skip").click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            code = urlsplit(a.url).path.rsplit("/", 1)[-1]
            b.evaluate("localStorage.setItem('harvest.options.v1', JSON.stringify({quality:'low'}))")
            b.goto(f"{BASE}/harvest/{code}", timeout=90000)
            b.get_by_test_id("guide-skip").tap()
            b.get_by_text("准 备", exact=True).tap()
            a.get_by_text("开始游戏", exact=True).click()
            initial = host.message("game_start")["game"]
            assert initial == guest.message("game_start")["game"]
            assert len(initial["relics"]["pieces"]) == 6
            for page in (a, b):
                expect(el(page, "play")).to_be_visible(timeout=55000)
            original = stable(a)
            el(b, "map").tap()
            el(b, "hunt").tap()
            expect(el(b, "gears")).to_have_text("铜齿 0")
            el(b, "piece-1").tap()
            expect(el(b, "guide-status")).to_contain_text("寻宝")
            assert el(b, "guide-status").evaluate("v=>v.scrollWidth<=v.clientWidth+1")
            el(b, "guide").tap()
            a.keyboard.press("h")
            el(a, "piece-0").click()
            el(a, "auto").click()
            state(host, lambda g: "x" in g["relics"]["pieces"][0])
            expect(el(a, "guide-status")).to_contain_text("指针")
            photo(a, "start")
            s = state(host, lambda g: g["relics"]["count"] >= 1)
            assert all(p["gears"] == 1 for p in s["players"])
            assert s["relics"]["pieces"][0]["by"] == s["players"][0]["id"]
            el(a, "auto").click()
            assert original == stable(a)
            a.keyboard.press("h")
            el(b, "map").tap()
            el(b, "hunt").tap()
            for pg in (a, b):
                expect(el(pg, "gears")).to_have_text("铜齿 1")
                expect(el(pg, "piece-0")).to_be_disabled()
            photo(a, "team")
            el(a, "modify-0").click()
            el(b, "modify-1").tap()

            def both(g):
                return [p["mods"] for p in g["players"]] == [[1, 0, 0], [0, 1, 0]]

            state(host, both)
            state(guest, both)
            expect(el(a, "gears")).to_have_text("铜齿 0")
            el(a, "close").click()
            off = len(guest.frames)
            b.reload(timeout=90000)
            sync = guest.message("sync", lambda m: (m.get("game") or {}).get("full"), offset=off, timeout=45)[
                "game"
            ]
            assert both(sync) and sync["relics"]["count"] == 1
            expect(el(b, "play")).to_be_visible(timeout=45000)
            for width, height in [(320, 568), (592, 272)]:
                b.set_viewport_size(dict(width=width, height=height))
                el(b, "resume").tap()
                el(b, "map").tap()
                el(b, "hunt").tap()
                for k in ["piece-0", "piece-5", "modify-2", "close"]:
                    rect = el(b, k).bounding_box()
                    assert min(rect["width"], rect["height"]) >= 44, k
                for key in ["gears", "treasures"] + ["distance-" + str(i) for i in range(6)]:
                    assert el(b, key).evaluate(
                        "v=>v.scrollHeight<=v.clientHeight+1 && v.scrollWidth<=v.clientWidth+1"
                    ), key
                assert b.evaluate("document.body.scrollWidth<=innerWidth")
                photo(b, str(width))
                el(b, "close").tap()
            for page in (b, a):
                el(page, "menu").click()
                el(page, "menu-leave").click()
                el(page, "confirm-leave").click()
                expect(page.get_by_test_id("home-search")).to_be_visible()
            assert not errors, errors
            print("Wind compass pickup, separate spending, controls and reconnect OK")
        except Exception:
            for p, label in ((a, "host"), (b, "guest")):
                print(label, p.locator("body").inner_text()[-400:])
                photo(p, "error-" + label)
            print(errors[:3])
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
