"""北岬鲸湾围猎、潜游、读档与横屏布局。"""

import os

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
            args=["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
        )
        page = Player(browser, errors, 990, 494, touch=True).page
        page.set_default_timeout(45_000)
        page.on(
            "response",
            lambda r: (
                saved.append(r) if r.url.endswith("/api/wild/orca") and r.request.method == "POST" else None
            ),
        )

        def item(k):
            return page.get_by_test_id("wild-" + k)

        def tap(k):
            item(k).tap()

        def snap(k):
            page.wait_for_timeout(460)
            scene = item("scene").locator("canvas")
            assert scene.evaluate("""e=>{
                const gl=e.getContext('webgl2');
                return !!gl&&!gl.getError()&&!gl.isContextLost()&&gl.drawingBufferWidth>256;
            }""")
            page.screenshot(path=OUTPUT / ("orca-" + k + ".png"))

        def rect(k):
            e = item(k)
            assert e.evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"), k
            return e.bounding_box()

        page.get_by_test_id("home-search").fill("虎鲸")
        page.get_by_test_id("game-card-wild").click()
        expect(item("orca")).to_be_visible(timeout=70_000)
        for width, height in ((320, 568), (592, 272), (990, 494)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(470)
            for key in ("orca", "eagle", "leopard", "otter", "config", "fullscreen", "start"):
                expect(item(key)).to_be_in_viewport(ratio=0.99)
                box = rect(key)
                assert min(box["width"], box["height"]) >= 44, key
            snap("welcome-" + str(width))
        tap("orca")
        expect(item("start")).to_contain_text("游向北岬", timeout=70_000)
        snap("welcome")
        tap("start")
        expect(item("task")).to_contain_text("围鱼")
        before = {
            k: rect(k) for k in ("distance", "guidance", "nutrition", "flash", "task", "leap", "level", "pod")
        }
        snap("start")
        tap("pod")
        expect(item("pod")).to_contain_text("聚鱼", timeout=18000)
        expect(item("pod")).to_contain_text("合围", timeout=32000)
        page.keyboard.press("Space")
        expect(item("task")).to_contain_text("回声礁", timeout=24000)
        for k, box in before.items():
            assert rect(k) == box, (k, box, rect(k))
        snap("sweep")
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=25000)
        assert saved and saved[-1].ok
        rows = saved[-1].json()["state"]
        assert rows["pod"]["sweeps"] == 1 and 2 <= rows["kills"][0] <= 3
        assert rows["chapter"] == 2
        tap("resume")
        tap("task")
        expect(item("whales")).to_contain_text("围猎成功 1 次")
        tap("waypoint")
        expect(item("distance")).to_contain_text("回声礁")
        tap("stalk")
        expect(item("stalk")).to_contain_text("定深")
        page.wait_for_timeout(1650)
        tap("stalk")
        snap("dive")
        page.keyboard.down("w")
        expect(item("task")).to_contain_text("鸥羽峡", timeout=28_000)
        page.keyboard.up("w")
        for width, height in [(320, 568), (592, 272), (844, 390)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(550)
            if item("resume").is_visible():
                tap("resume")
            for k in ("stick", "stalk", "dash", "scent", "leap", "level", "distance", "map", "eyes", "pause"):
                expect(item(k)).to_be_in_viewport(ratio=0.99)
            for k in ("flash", "nutrition", "guidance", "distance", "pod"):
                rect(k)
            snap(str(width))
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=21_000)
        tap("wolf")
        expect(item("start")).to_contain_text("踏入野境", timeout=61_000)
        tap("eagle")
        expect(item("start")).to_contain_text("展翅出巢", timeout=61_000)
        tap("orca")
        expect(item("start")).to_contain_text("继续追踪", timeout=61_000)
        page.reload(timeout=75_000)
        expect(item("start")).to_contain_text("继续追踪", timeout=65_000)
        tap("start")
        expect(item("task")).to_contain_text("鸥羽峡")
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert not errors, errors
        print("虎鲸切换、三鱼合围、读档、视角、返回和横竖屏通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
