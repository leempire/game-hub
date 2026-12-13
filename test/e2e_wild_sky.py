"""实际 WebGL 金雕旅程，验证俯冲、气流、两种动物存档隔离及屏幕旋转。"""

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
                saved.append(r) if r.url.endswith("/api/wild/eagle") and r.request.method == "POST" else None
            ),
        )

        def item(k):
            return page.get_by_test_id("wild-" + k)

        def tap(k):
            item(k).tap()

        def snap(k):
            scene = item("scene").locator("canvas")
            assert scene.evaluate("""e=>{
                const gl=e.getContext('webgl2');
                return !!gl&&!gl.getError()&&!gl.isContextLost()&&gl.drawingBufferWidth>256;
            }""")
            page.screenshot(path=OUTPUT / ("eagle-" + k + ".png"))

        def rect(k):
            e = item(k)
            assert e.evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"), k
            return e.bounding_box()

        page.get_by_test_id("home-search").fill("yjzz")
        page.get_by_test_id("game-card-wild").click()
        expect(item("eagle")).to_be_visible(timeout=72_000)
        tap("eagle")
        expect(item("start")).to_contain_text("展翅", timeout=72_000)
        snap("welcome")
        tap("start")
        expect(item("task")).to_contain_text("草兔")
        expect(item("guidance")).to_contain_text("可以俯冲")
        before = {k: rect(k) for k in ("distance", "guidance", "nutrition", "flash", "level", "task")}
        snap("start")
        tap("leap")
        expect(item("task")).to_contain_text("上升气流", timeout=24_000)
        expect(item("distance")).to_contain_text("风线")
        page.keyboard.down("w")
        expect(item("task")).to_contain_text("折翼崖", timeout=32_000)
        page.keyboard.up("w")
        tap("dash")
        expect(item("flash")).not_to_have_text("100", timeout=16_000)
        snap("flying")
        for k, box in before.items():
            assert rect(k) == box, k
        tap("stalk")
        expect(item("guidance")).to_contain_text("压翼", timeout=14_000)
        tap("stalk")
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=25_000)
        assert saved[-1].ok
        s = saved[-1].json()["state"]
        assert s["chapter"] >= 2 and s["kills"][0] == 1 and s["air"]["used"] == [0] and s["air"]["flying"]
        print("俯冲、捕获、上升气流、压翼振翅、数值布局与服务端回放通过", flush=True)
        tap("resume")
        tap("level")
        expect(item("panel-learn")).to_contain_text("长翼")
        tap("learn-0")
        expect(item("panel-learn")).to_contain_text("1/3")
        tap("close")
        tap("task")
        tap("waypoint")
        expect(item("distance")).to_contain_text("折翼崖")
        tap("map")
        expect(item("panel-map")).to_contain_text("上升气流")
        snap("map")
        tap("wind")
        expect(item("distance")).to_contain_text("风线")
        tap("eyes")
        for width, height in ((320, 568), (592, 272), (844, 390)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(570)
            if item("resume").is_visible():
                tap("resume")
            for k in ("stick", "stalk", "dash", "scent", "leap", "level", "distance", "map", "eyes", "pause"):
                expect(item(k)).to_be_in_viewport(ratio=0.99)
            for k in ("flash", "nutrition", "guidance", "distance"):
                rect(k)
            snap(str(width))
        tap("eyes")
        tap("task")
        tap("story-home")
        expect(item("panel-story")).to_have_count(0)
        tap("pause")
        expect(item("summary")).to_contain_text("已保存")
        expect(item("summary")).to_contain_text("储粮 2")
        tap("wolf")
        expect(item("start")).to_contain_text("踏入野境", timeout=65_000)
        tap("start")
        expect(item("task")).to_contain_text("雪兔")
        tap("pause")
        tap("eagle")
        expect(item("start")).to_contain_text("继续追踪", timeout=65_000)
        page.reload(timeout=75000)
        expect(item("wolf")).to_be_visible(timeout=65_000)
        tap("start")
        expect(item("task")).to_contain_text("折翼崖")
        tap("level")
        expect(item("panel-learn")).to_contain_text("1/3")
        tap("close")
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert not errors, errors
        print("横竖屏、切换灰狼、存档独立、刷新读档、天赋和返回通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
