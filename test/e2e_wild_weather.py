"""风雪挑战切换、自动存档、回读、连续点击与横竖屏画面。"""

import os
import re

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get("GAMEHUB_TEST_API"), "请通过 test/run_e2e_isolated.py 运行"
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, saved = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader"],
        )
        page = Player(browser, errors, 844, 390, touch=True).page
        page.set_default_timeout(35000)
        page.on(
            "response",
            lambda r: saved.append(r) if r.url.endswith("/api/wild") and r.request.method == "POST" else None,
        )

        def item(k):
            return page.get_by_test_id("wild-" + k)

        def tap(k):
            item(k).tap()

        def snap(k):
            page.screenshot(path=OUTPUT / ("weather-" + k + ".png"))

        def box(k):
            e = item(k)
            assert e.evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"), k
            return e.bounding_box()

        def graphics():
            scene = item("scene").locator("canvas")
            assert scene.evaluate("""e=>{
                const gl=e.getContext('webgl2');
                return !!gl&&!gl.getError()&&!gl.isContextLost()&&gl.drawingBufferWidth>256&&gl.drawingBufferHeight>220;
            }""")
            assert len(scene.screenshot()) > 15000

        page.get_by_test_id("home-search").fill("yjzz")
        page.get_by_test_id("game-card-wild").click()
        expect(item("start")).to_be_visible(timeout=65_000)
        tap("start")
        tap("task")
        tap("weather-entry")
        expect(item("weather-records")).to_contain_text("0/3")
        for width, height in ((320, 568), (592, 272), (844, 390)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(450)
            box("weather-records")
            for i in range(3):
                box(f"front-{i}")
                box(f"sprint-{i}")
                b = box(f"forecast-{i}")
                assert min(b["width"], b["height"]) >= 44
            snap(str(width))
        tap("forecast-1")
        expect(item("task")).to_contain_text("松林雨")
        assert saved[-1].json()["state"]["weather"]["run"]["id"] == 1
        page.wait_for_timeout(1350)
        graphics()
        snap("rain")
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=28000)
        tap("to-weather")
        expect(item("weather-progress")).to_contain_text("松林雨")
        box("weather-progress")
        previous = saved[-1].json()["state"]["weather"]["run"]
        page.reload(timeout=85000)
        expect(item("start")).to_contain_text("继续追踪", timeout=65000)
        tap("start")
        expect(item("task")).to_contain_text("松林雨")
        tap("task")
        expect(item("weather-progress")).to_contain_text("松林雨")
        tap("weather-end")
        expect(item("task")).not_to_contain_text("松林雨")
        assert saved[-1].json()["state"]["weather"]["run"] is None
        assert previous["id"] == 1
        for idx, name, label in [(2, "初雪", "snow"), (0, "穿林风", "wind")]:
            page.keyboard.press("l")
            tap("forecast-" + str(idx))
            expect(item("task")).to_contain_text(name)
            page.keyboard.down("w")
            page.wait_for_timeout(1900)
            page.keyboard.up("w")
            graphics()
            snap(label)
            tap("task")
            expect(item("weather-progress")).to_contain_text(name)
            if idx == 0:
                expect(item("weather-progress")).to_have_text(re.compile(r"^穿林风\s+[1-9]\d*/120\s+\d+s$"))
            tap("weather-end")
            expect(item("task")).not_to_contain_text(name)
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert all(r.ok for r in saved)
        assert not errors, errors
        print("天气挑战三种画面、离线读档、计数与横竖屏通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
