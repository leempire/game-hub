"""云脊雪岭跃扑、连跳、读档与横屏布局。"""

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
                saved.append(r)
                if r.url.endswith("/api/wild/leopard") and r.request.method == "POST"
                else None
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
            page.screenshot(path=OUTPUT / ("leopard-" + k + ".png"))

        def rect(k):
            e = item(k)
            assert e.evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"), k
            return e.bounding_box()

        page.get_by_test_id("home-search").fill("yjzz")
        page.get_by_test_id("game-card-wild").click()
        expect(item("leopard")).to_be_visible(timeout=70_000)
        for width, height in ((320, 568), (592, 272), (990, 494)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(470)
            for key in ("leopard", "eagle", "leopard", "config", "fullscreen", "start"):
                expect(item(key)).to_be_in_viewport(ratio=0.99)
                box = rect(key)
                assert min(box["width"], box["height"]) >= 44, key
            snap("welcome-" + str(width))
        tap("leopard")
        expect(item("start")).to_contain_text("走入雪岭", timeout=70_000)
        snap("welcome")
        tap("start")
        expect(item("task")).to_contain_text("捕获山兔")
        expect(item("guidance")).to_contain_text("高处伏击")
        before = {
            k: rect(k)
            for k in ("distance", "guidance", "nutrition", "flash", "task", "climb", "leap", "level")
        }
        snap("start")
        tap("leap")
        expect(item("task")).to_contain_text("岩台", timeout=22_000)
        expect(item("distance")).to_contain_text("岩台")
        expect(item("leap")).to_contain_text("跃扑")
        snap("catch")
        tap("climb")
        expect(item("task")).to_contain_text("1/2")
        expect(item("climb")).to_contain_text("连跳")
        expect(item("leap")).to_contain_text("跃扑")
        page.keyboard.press("g")
        expect(item("task")).to_contain_text("西风坳")
        snap("ledge")
        for k, box in before.items():
            assert rect(k) == box, (k, box, rect(k))
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=21_000)
        assert saved and saved[-1].ok
        s = saved[-1].json()["state"]
        assert s["cat"]["prints"] == [0, 1] and s["cat"]["best"] == 2, s["cat"]
        assert s["cat"]["drops"] == 1 and s["chapter"] == 2 and s["kills"][0] == 1
        print("雪豹高处伏击、触屏键盘连跳、存档与数字变动前后布局通过", flush=True)
        tap("resume")
        tap("task")
        expect(item("shelves")).to_contain_text("寻找岩台")
        tap("waypoint")
        expect(item("distance")).to_contain_text("西风坳")
        for width, height in [(320, 568), (592, 272), (844, 390)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(550)
            if item("resume").is_visible():
                tap("resume")
            for k in ("stick", "stalk", "dash", "scent", "leap", "level", "distance", "map", "eyes", "pause"):
                expect(item(k)).to_be_in_viewport(ratio=0.99)
            for k in ("flash", "nutrition", "guidance", "distance", "climb"):
                rect(k)
            snap(str(width))
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=21_000)
        tap("wolf")
        expect(item("start")).to_contain_text("踏入野境", timeout=61_000)
        tap("eagle")
        expect(item("start")).to_contain_text("展翅出巢", timeout=61_000)
        tap("leopard")
        expect(item("start")).to_contain_text("继续追踪", timeout=61_000)
        page.reload(timeout=75_000)
        expect(item("start")).to_contain_text("继续追踪", timeout=65_000)
        tap("start")
        expect(item("task")).to_contain_text("西风坳")
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert not errors, errors
        print("雪豹切换、读档、视角、返回和横竖屏通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
