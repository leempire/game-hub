"""实际 WebGL 游隼的三维追逐、回旋、窄屏布局和动物切换。"""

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
                saved.append(r) if r.url.endswith("/api/wild/falcon") and r.request.method == "POST" else None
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
            page.screenshot(path=OUTPUT / ("falcon-" + k + ".png"))

        def rect(k):
            e = item(k)
            assert e.evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"), k
            return e.bounding_box()

        page.get_by_test_id("home-search").fill("yjzz")
        page.get_by_test_id("game-card-wild").click()
        expect(item("falcon")).to_be_visible(timeout=72_000)
        for width, height in [(320, 568), (592, 272), (980, 480)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(440)
            for key in ("eagle", "otter", "leopard", "orca", "falcon", "start"):
                expect(item(key)).to_be_in_viewport(ratio=0.99)
                b = item(key).bounding_box()
                assert min(b["width"], b["height"]) >= 44
        tap("falcon")
        expect(item("start")).to_contain_text("展翅", timeout=72_000)
        snap("welcome")
        tap("start")
        expect(item("task")).to_contain_text("岩鸽")
        expect(item("guidance")).to_contain_text("可以俯冲")
        before = {k: rect(k) for k in ("distance", "guidance", "flash", "nutrition", "task", "level")}
        snap("start")
        tap("leap")
        expect(item("task")).to_contain_text("回旋", timeout=28_000)
        expect(item("soar")).to_contain_text("1")
        tap("soar")
        expect(item("task")).to_contain_text("海雾塔")
        for k, b in before.items():
            assert rect(k) == b, k
        snap("flight")
        tap("task")
        expect(item("sail")).to_contain_text("最高连击 1")
        tap("waypoint")
        expect(item("distance")).to_contain_text("海雾塔")
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=35_000)
        assert saved[-1].ok
        s = saved[-1].json()["state"]
        assert s["chapter"] == 2 and s["kills"] == [1, 0, 0] and s["sail"]["climbs"] == 1
        tap("resume")
        tap("map")
        expect(item("panel-map")).to_contain_text("海雾塔")
        tap("pin-3")
        expect(item("panel-map")).to_contain_text("月牙陉")
        snap("map")
        tap("close")
        tap("eyes")
        for width, height in [(320, 568), (592, 272), (844, 390)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(500)
            if item("resume").is_visible():
                tap("resume")
            for k in ("stick", "leap", "eyes", "soar", "scent", "dash", "stalk", "pause", "level"):
                expect(item(k)).to_be_in_viewport(ratio=0.99)
            for k in ("flash", "nutrition", "guidance", "distance", "soar"):
                rect(k)
            assert item("soar").evaluate("""e=>{const b=e.getBoundingClientRect();
                return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}""")
            snap(str(width))
        tap("pause")
        tap("eagle")
        expect(item("start")).to_contain_text("展翅", timeout=72_000)
        tap("start")
        expect(item("task")).to_contain_text("草兔")
        expect(item("soar")).to_have_count(0)
        tap("pause")
        tap("falcon")
        expect(item("start")).to_contain_text("继续追踪", timeout=72_000)
        page.reload(timeout=75000)
        expect(item("eagle")).to_be_visible(timeout=72_000)
        tap("start")
        expect(item("task")).to_contain_text("海雾塔")
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert not errors, errors
        print("游隼出巢、空中捕猎、回旋、横竖屏、双飞行存档和回读通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
