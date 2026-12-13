"""工坊的备料、个人配方、续做与重连。"""

import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

from e2e_gold_miner_smoke import BASE, OUTPUT, Player
from e2e_harvest_terrace import el, stable, state


def photo(page, name):
    page.screenshot(path=OUTPUT / f"kitchen-{name}.png")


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
            assert len(initial["millhouse"]["raw"]) == 4
            for page in (a, b):
                expect(el(page, "play")).to_be_visible(timeout=55000)
            original = stable(a)
            a.keyboard.press("k")
            expect(el(a, "queue")).to_contain_text("停机")
            el(a, "cook").click()
            expect(el(a, "queue")).to_contain_text("行囊饼")
            el(a, "close").click()
            el(b, "lab").tap()
            el(b, "kitchen").tap()
            el(b, "recipe-3").tap()
            el(b, "cook").tap()
            expect(el(b, "queue")).to_contain_text("四季宴")
            el(b, "close").tap()
            el(b, "wind").tap()
            el(b, "auto").tap()
            el(a, "wind").click()
            el(a, "auto").click()
            state(host, lambda g: g["millhouse"]["until"][0] > 0)

            def split(g):
                one, two = [p["kitchen"] for p in g["players"]]
                return (
                    one["active"] == 0 and one["stock"][0] == 0 and two["next"] == 3 and two["stock"][0] == 1
                )

            s = state(host, split)
            state(guest, split)
            assert s["millhouse"]["bags"][0] == 1
            assert original == stable(a)
            a.keyboard.press("k")
            expect(el(a, "batch")).to_contain_text("行囊饼")
            photo(a, "active")
            el(a, "cook").click()
            expect(el(a, "queue")).to_contain_text("停机")
            el(a, "close").click()
            el(b, "garage").tap()
            el(b, "kitchen").tap()
            expect(el(b, "bags-0")).to_contain_text("1袋")
            expect(el(b, "queue")).to_contain_text("四季宴")
            photo(b, "team")
            off = len(guest.frames)
            b.reload(timeout=90000)
            sync = guest.message("sync", lambda m: (m.get("game") or {}).get("full"), offset=off, timeout=45)[
                "game"
            ]
            assert sync["players"][1]["kitchen"]["next"] == 3
            expect(el(b, "play")).to_be_visible(timeout=45000)
            for width, height in [(320, 568), (592, 272)]:
                b.set_viewport_size(dict(width=width, height=height))
                el(b, "resume").tap()
                el(b, "lab").tap()
                el(b, "kitchen").tap()
                for key in ["recipe-0", "recipe-3", "cook", "flour-2", "close"]:
                    rect = el(b, key).bounding_box()
                    assert min(rect["width"], rect["height"]) >= 44, key
                for key in ["batch", "queue", "mill-dose", "recipe-effect", "recipe-duration", "made-1"] + [
                    "bags-" + str(i) for i in range(4)
                ]:
                    assert el(b, key).evaluate(
                        "e=>e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1"
                    ), key
                assert b.evaluate("document.body.scrollWidth<=innerWidth")
                photo(b, str(width))
                el(b, "flour-1").tap()
                expect(el(b, "guide")).to_be_visible()
            for page in (b, a):
                el(page, "menu").click()
                el(page, "menu-leave").click()
                el(page, "confirm-leave").click()
                expect(page.get_by_test_id("home-search")).to_be_visible()
            assert not errors, errors
            print("合作磨粉、独立备料、配方切换与重连通过")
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
