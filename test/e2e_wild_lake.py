"""碧流湖真实追鱼、下潜、采贝、换气与三份旅程读档。"""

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
                saved.append(r) if r.url.endswith("/api/wild/otter") and r.request.method == "POST" else None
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
            page.screenshot(path=OUTPUT / ("otter-" + k + ".png"))

        def rect(k):
            e = item(k)
            assert e.evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1"), k
            return e.bounding_box()

        page.get_by_test_id("home-search").fill("yjzz")
        page.get_by_test_id("game-card-wild").click()
        expect(item("otter")).to_be_visible(timeout=70_000)
        tap("otter")
        expect(item("start")).to_contain_text("游入碧流湖", timeout=70_000)
        snap("welcome")
        tap("start")
        expect(item("task")).to_contain_text("银鲫")
        expect(item("guidance")).to_contain_text("可以突进")
        before = {
            k: rect(k) for k in ("distance", "guidance", "oxygen", "nutrition", "flash", "level", "task")
        }
        snap("start")
        tap("leap")
        expect(item("task")).to_contain_text("河蚌", timeout=25_000)
        expect(item("distance")).to_contain_text("河蚌")
        snap("catch")
        tap("stalk")
        page.keyboard.down("w")
        expect(item("task")).to_contain_text("月牙汀", timeout=34_000)
        page.keyboard.up("w")
        expect(item("oxygen")).to_contain_text("剩余气息")
        snap("bed")
        for k, box in before.items():
            assert rect(k) == box, (k, box, rect(k))
        tap("eyes")
        snap("first")
        tap("map")
        expect(item("shells")).to_contain_text("1 / 12")
        snap("map")
        tap("close")
        tap("dash")
        expect(item("oxygen")).to_contain_text("水面换气", timeout=20_000)
        tap("eyes")
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=23_000)
        assert saved and saved[-1].ok
        s = saved[-1].json()["state"]
        assert s["water"]["shells"] == [0] and s["chapter"] == 2 and s["kills"][0] == 1
        print("水獭追鱼、采贝、换气和保存通过", flush=True)
        tap("resume")
        tap("task")
        tap("waypoint")
        expect(item("distance")).to_contain_text("月牙汀")
        for width, height in [(320, 568), (592, 272), (844, 390)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(550)
            if item("resume").is_visible():
                tap("resume")
            for k in ("stick", "stalk", "dash", "scent", "leap", "level", "distance", "map", "eyes", "pause"):
                expect(item(k)).to_be_in_viewport(ratio=0.99)
            for k in ("flash", "nutrition", "guidance", "distance", "oxygen"):
                rect(k)
            snap(str(width))
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=21_000)
        tap("wolf")
        expect(item("start")).to_contain_text("踏入野境", timeout=61_000)
        tap("eagle")
        expect(item("start")).to_contain_text("展翅出巢", timeout=61_000)
        tap("otter")
        expect(item("start")).to_contain_text("继续追踪", timeout=61_000)
        page.reload(timeout=75_000)
        expect(item("start")).to_contain_text("继续追踪", timeout=65_000)
        tap("start")
        expect(item("task")).to_contain_text("月牙汀")
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert not errors, errors
        print("陆空水切换、读档、视角、返回和横竖屏通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
