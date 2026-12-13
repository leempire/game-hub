"""两套独立账号分开装车、核对列车奖励、重连及触控选田。"""

import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect
from e2e_gold_miner_smoke import BASE, OUTPUT, Player


def el(page, key):
    return page.get_by_test_id("harvest-" + key)


def state(p, condition):
    return p.message("harvest_state", lambda m: condition(m["game"]), timeout=45)["game"]


def stable(page):
    for k in ("coins", "total", "rate", "contract", "lab-count"):
        assert el(page, k).evaluate(
            "v=>v.scrollHeight <= v.clientHeight+1 && v.scrollWidth <= v.clientWidth+1"
        ), k
    return {k: el(page, k).bounding_box() for k in ("cash", "mills", "garage", "wind", "auto", "map")}


def photo(p, name):
    p.screenshot(path=OUTPUT / ("rail-" + name + ".png"))


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--use-gl=angle"],
        )
        host = Player(browser, errors, 1120, 560, nickname="西站")
        guest = Player(browser, errors, 844, 390, touch=True, nickname="货场")
        a, b = host.page, guest.page
        urls = []
        for p in (a, b):
            p.set_default_timeout(30000)
            p.on(
                "response",
                lambda r: urls.append(r.url) if r.ok and urlsplit(r.url).path == "/api/harvest" else None,
            )
        try:
            a.get_by_test_id("home-search").fill("fsyy")
            a.get_by_test_id("game-card-harvest").click()
            a.get_by_text("创建房间", exact=True).click()
            a.get_by_test_id("guide-skip").click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            code = urlsplit(a.url).path.rsplit("/", 1)[-1]
            a.get_by_test_id("room-settings-row").click()
            a.get_by_test_id("room-settings-region-rail").click()
            a.get_by_test_id("room-settings-close").click()
            b.evaluate("localStorage.setItem('harvest.options.v1', JSON.stringify({quality:'low'}))")
            b.goto(f"{BASE}/harvest/{code}", timeout=90000)
            b.get_by_test_id("guide-skip").tap()
            b.get_by_text("准 备", exact=True).tap()
            a.get_by_text("开始游戏", exact=True).click()
            initial = host.message("game_start")["game"]
            assert initial == guest.message("game_start")["game"]
            assert initial["region"] == "rail" and initial["train"]["need"] == 98
            for page in (a, b):
                expect(el(page, "play")).to_be_visible(timeout=55000)
            assert len(urls) >= 2 and all(urlsplit(u).query == "region=rail" for u in urls)
            start = stable(a)
            photo(a, "start")
            el(a, "auto").click()
            el(a, "wind").click()
            el(b, "auto").tap()
            el(b, "wind").tap()
            state(guest, lambda s: s["pilot_ready"] and all(p["stock"] for p in s["players"]))
            for page, zone in ((a, 0), (b, 1)):
                el(page, "map").click()
                el(page, "load-" + str(zone)).click()
                if page is b:
                    photo(b, "split")
                el(page, "work").click()
            state(host, lambda s: s["train"]["bins"][0] >= 98 or s["train"]["trips"] > 0)
            state(host, lambda s: s["frame"] >= 395)
            photo(a, "incoming")
            ready = state(host, lambda s: s["train"]["trips"] > 0)
            reported = state(guest, lambda s: s["train"]["trips"] > 0)
            for s in [ready, reported]:
                assert s["train"]["permanent"] >= 5 and 0 in s["train"]["last"] and s["train"]["extra"] >= 9
            assert ready["train"]["last"] == reported["train"]["last"]
            assert start == stable(a)
            el(a, "mills").click()
            expect(el(a, "trips")).to_contain_text("运出")
            expect(el(a, "freight-bonus")).not_to_contain_text("+0%")
            photo(a, "team")
            el(a, "close").click()
            off = len(guest.frames)
            b.reload(timeout=90000)
            sync = guest.message("sync", lambda m: (m.get("game") or {}).get("full"), offset=off, timeout=45)[
                "game"
            ]
            assert sync["region"] == "rail" and sync["train"]["trips"] >= 1
            expect(el(b, "play")).to_be_visible(timeout=45000)
            for width, height in [(320, 568), (592, 272)]:
                b.set_viewport_size(dict(width=width, height=height))
                el(b, "resume").tap()
                stable(b)
                el(b, "map").tap()
                for k in range(4):
                    button = el(b, f"load-{k}")
                    rect = button.bounding_box()
                    assert min(rect["width"], rect["height"]) >= 44
                    button.tap()
                    expect(button).to_have_attribute("aria-pressed", "true")
                for key in ["selected", "field-ready", "freight", "freight-bonus", "premium"] + [
                    "bin-" + str(i) for i in range(4)
                ]:
                    assert el(b, key).evaluate(
                        "v=>v.scrollHeight <= v.clientHeight+1 && v.scrollWidth <= v.clientWidth+1"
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
            print("双人分头装车、发运加成、重连和数值布局通过")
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
