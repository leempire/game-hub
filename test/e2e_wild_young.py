"""幼伴以捕猎、交粮和喂养开启，验证同行、留巢、重读与小屏。"""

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
            page.screenshot(path=OUTPUT / ("young-" + k + ".png"))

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
        tap("pup-entry")
        expect(item("nurture")).to_be_disabled()
        tap("close")
        expect(item("task")).to_contain_text("雪兔")
        tap("stalk")
        page.keyboard.down("w")
        page.wait_for_function(
            """() => /[　 ][4567] m/.test(
            document.querySelector('[data-testid=wild-distance]').innerText)""",
            timeout=23_000,
        )
        page.keyboard.up("w")
        tap("leap")
        expect(item("task")).not_to_contain_text("雪兔", timeout=19_000)
        tap("task")
        tap("story-home")
        expect(item("panel-story")).to_have_count(0, timeout=32000)
        page.keyboard.press("y")
        expect(item("nurture")).to_be_enabled()
        tap("nurture")
        expect(item("child-name")).to_contain_text("1/4")
        expect(item("child-mode")).to_contain_text("一起觅食")
        assert all(r.ok for r in saved)
        q = saved[-1].json()["state"]["pup"]
        assert q["stage"] == 1 and q["mode"] == 1 and q["fed"] == 2
        tap("young-mode-2")
        expect(item("child-mode")).to_contain_text("同行助力")
        snap("panel")
        tap("close")
        page.keyboard.down("w")
        page.wait_for_timeout(1800)
        page.keyboard.up("w")
        graphics()
        snap("follow")
        tap("pause")
        expect(item("summary")).to_contain_text("已保存", timeout=24000)
        latest = saved[-1].json()["state"]
        assert latest["pup"]["distance"] > 0 and latest["stock"] >= 2
        tap("to-young")
        tap("young-mode-0")
        expect(item("child-mode")).to_contain_text("留在家中")
        for width, height in ((320, 568), (592, 272), (844, 390)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(430)
            for k in (
                "child-name",
                "child-stock",
                "child-mode",
                "young-gain",
                "child-goal-0",
                "child-goal-3",
            ):
                box(k)
            for i in range(3):
                b = box("young-mode-" + str(i))
                assert min(b["width"], b["height"]) >= 44
            snap(str(width))
        page.reload(timeout=85000)
        expect(item("start")).to_contain_text("继续追踪", timeout=65000)
        tap("start")
        page.keyboard.press("y")
        expect(item("child-mode")).to_contain_text("留在家中")
        tap("young-mode-1")
        expect(item("child-mode")).to_contain_text("一起觅食")
        tap("close")
        tap("pause")
        tap("to-leave")
        tap("exit")
        expect(page.get_by_test_id("home-search")).to_be_visible()
        assert not errors, errors
        print("捕猎后回巢、喂养、切换训练、跟随运动、离线读档与横竖屏通过", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
