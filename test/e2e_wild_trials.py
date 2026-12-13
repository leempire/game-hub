"""归途试炼的真实移动、捕猎、领奖、计时与重连。"""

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
            page.screenshot(path=OUTPUT / ("wild-" + k + ".png"))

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
        expect(item("task")).to_contain_text("雪兔")
        bounds = {k: box(k) for k in ("distance", "task", "flash")}
        tap("task")
        tap("trial-entry")
        expect(item("panel-trials")).to_contain_text("留给幼狼")
        for width, height in ((320, 568), (592, 272), (844, 390)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(520)
            for key in ("trial-best", "trial-goal", "trial-go"):
                box(key)
            for i in range(3):
                size = box(f"trial-{i}")
                assert min(size["width"], size["height"]) >= 44
        tap("trial-2")
        expect(item("panel-trials")).to_contain_text("长草原")
        snap("trials")
        tap("trial-0")
        tap("trial-go")
        expect(item("task")).to_contain_text("捕猎", timeout=22_000)
        tap("stalk")
        page.keyboard.down("w")
        page.wait_for_function(
            """() => /[　 ][4567] m/.test(
            document.querySelector('[data-testid=wild-distance]').innerText)""",
            timeout=23_000,
        )
        page.keyboard.up("w")
        tap("leap")
        expect(item("task")).to_contain_text("落叶坡", timeout=15_000)
        graphics()
        snap("trail")
        for key, rect in bounds.items():
            assert box(key) == rect, key
        tap("task")
        text = item("trial-time").inner_text()
        page.wait_for_timeout(950)
        expect(item("trial-time")).to_have_text(text)
        tap("trial-follow")
        page.keyboard.down("w")
        expect(item("task")).not_to_contain_text("落叶坡", timeout=18_000)
        page.keyboard.up("w")
        page.keyboard.press("h")
        expect(item("trial-result")).to_contain_text("新纪录")
        best = item("trial-best").inner_text()
        assert re.search(r"[0-9]+:[0-9]+[.][0-9]+", best)
        snap("trial-medal")
        tap("trial-1")
        tap("trial-go")
        expect(item("task")).to_contain_text("双桦林", timeout=18_000)
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=18_000)
        state = saved[-1].json()["state"]["trail"]
        assert state["run"]["id"] == 1 and state["best"][0]
        page.reload(timeout=70_000)
        expect(item("start")).to_have_text(re.compile("继续追踪"), timeout=60_000)
        tap("start")
        expect(item("task")).to_contain_text("双桦林")
        tap("task")
        tap("trial-stop")
        expect(item("panel-trials")).to_have_count(0)
        page.keyboard.press("h")
        tap("trial-0")
        expect(item("trial-best")).to_have_text(best)
        assert not errors, errors
        print("归途试炼捕猎、返程、暂停、奖章、重载折返与取消试炼通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
