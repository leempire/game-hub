"""双人进房，真实 GL 场景、同图收割、改良、转屏和离场。仅连隔离 API。"""

import base64
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import BASE, OUTPUT, Player


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--use-gl=angle"],
        )
        host = Player(browser, errors, 1080, 535, nickname="谷仓车手")
        guest = Player(browser, errors, 844, 390, touch=True, nickname="沿着溪流前进的原野探索者")
        a, b = host.page, guest.page
        for page in [a, b]:
            page.set_default_timeout(22000)

        def el(page, key):
            return page.get_by_test_id("harvest-" + key)

        def image(page, name):
            return page.screenshot(path=OUTPUT / ("harvest-" + name + ".png"))

        def verify_grain(page, name):
            # 车前左侧应是成熟小麦。GL 正常返回、产量增长也不能证明庄稼真的绘出。
            data = base64.b64encode(image(page, name)).decode("ascii")
            gold = page.evaluate(
                """async bytes => {
                    const img = new Image();
                    img.src = 'data:image/png;base64,' + bytes;
                    await img.decode();
                    const ctx = document.createElement('canvas').getContext('2d');
                    ctx.drawImage(img, .09*img.width, .37*img.height, .28*img.width, .16*img.height,
                                  0, 0, 64, 32);
                    const pixels = ctx.getImageData(0, 0, 64, 32).data;
                    let count = 0;
                    for (let i=0; i<pixels.length; i+=4) {
                        const [r,g,b] = pixels.subarray(i, i+3);
                        if (r > 165 && r-g > 19 && g-b > 43) count++;
                    }
                    return count / (64 * 32);
                }""",
                data,
            )
            assert gold > 0.45, (name, gold)

        def game(player, condition, offset=0):
            return player.message(
                "harvest_state", lambda msg: condition(msg["game"]), offset=offset, timeout=25
            )["game"]

        def verify(page):
            expect(el(page, "play")).to_be_visible(timeout=36000)
            assert page.locator('canvas[aria-label="风穗原野三维农场"]').count() == 1
            for key in ("cash", "mills", "lab", "view", "map", "menu", "wind", "auto", "garage", "stick"):
                btn = el(page, key)
                expect(btn).to_be_in_viewport(ratio=0.95)
                box = btn.bounding_box()
                assert min(box["height"], box["width"]) >= 44, (key, box)
            assert page.evaluate("document.body.scrollWidth <= innerWidth")
            for key in ("coins", "rate", "total", "lab-count", "contract"):
                assert el(page, key).evaluate(
                    "v=>v.scrollHeight<=v.clientHeight+1 && v.scrollWidth<=v.clientWidth+1"
                ), key

        try:
            a.get_by_test_id("home-search").fill("fsyy")
            a.get_by_test_id("game-card-harvest").click()
            a.get_by_text("创建房间", exact=True).click()
            a.get_by_test_id("guide-skip").click()
            expect(a.get_by_text("房间号", exact=True)).to_be_visible()
            code = urlsplit(a.url).path.rsplit("/", 1)[-1]
            a.get_by_test_id("room-settings-row").click()
            a.get_by_test_id("room-settings-season-short").click()
            a.get_by_test_id("room-settings-close").click()
            b.evaluate("""localStorage.setItem('harvest.options.v1', JSON.stringify({quality:'low'}))""")
            b.goto(f"{BASE}/harvest/{code}", timeout=80000)
            b.get_by_test_id("guide-skip").tap()
            b.get_by_text("准 备", exact=True).tap()
            a.get_by_text("开始游戏", exact=True).click()
            initial = host.message("game_start")["game"]
            assert guest.message("game_start")["game"] == initial
            assert initial["mode"] == "short" and len(initial["players"]) == 2
            verify(a)
            verify(b)
            verify_grain(a, "start")
            verify_grain(b, "touch")
            initial_size = {k: el(a, k).bounding_box() for k in ("cash", "mills", "garage", "wind")}
            a.keyboard.down("w")
            a.keyboard.press("Space")
            first = game(host, lambda s: s["players"][0]["coins"] > 0)
            assert first["players"][0]["z"] < initial["players"][0]["z"]
            assert first["players"][0]["power"] > 0
            shared = game(guest, lambda s: s["frame"] == first["frame"])
            assert shared["stock"] == first["stock"] and shared["cuts"] == first["cuts"]
            el(b, "auto").tap()
            el(b, "wind").tap()
            game(host, lambda s: s["players"][1]["stock"] > 0)
            game(host, lambda s: s["players"][0]["coins"] >= 64)
            contract = game(host, lambda s: s["order"]["batch"] >= 1)
            assert contract["order"]["until"] > contract["frame"]
            assert all(p["papers"] >= 1 for p in contract["players"])
            a.keyboard.up("w")
            el(b, "auto").tap()
            verify(a)
            assert initial_size == {k: el(a, k).bounding_box() for k in initial_size}
            image(a, "field")
            a.keyboard.press("b")
            expect(el(a, "panel-garage")).to_be_visible()
            row = el(a, "row-0").bounding_box()
            el(a, "buy-0").click()
            # 购买回执与下一帧广播之间可能刚好结束顺风。对比两端同一帧的常规割幅。
            receipt = game(host, lambda s: s["players"][0]["levels"][0] == 1)
            after = max(receipt["frame"], receipt["players"][0]["power"])
            bought = game(host, lambda s: s["frame"] > after and s["players"][0]["levels"][0] == 1)
            seen = game(guest, lambda s: s["frame"] == bought["frame"] and s["players"][0]["levels"][0] == 1)
            assert (
                seen["players"][0]["width"] == bought["players"][0]["width"] > initial["players"][0]["width"]
            )
            assert row == el(a, "row-0").bounding_box(), (row, el(a, "row-0").bounding_box())
            image(a, "garage")
            el(a, "garage-lab").click()
            expect(el(a, "delivery")).to_contain_text("琥珀麦")
            el(a, "branch-1").click()
            node_boxes = [el(a, "skill-row-" + str(i)).bounding_box() for i in range(4)]
            el(a, "research-0").click()
            expect(el(a, "branch-1")).to_contain_text("1/4")
            assert node_boxes == [el(a, "skill-row-" + str(i)).bounding_box() for i in range(4)]
            el(b, "lab").tap()
            expect(el(b, "branch-1")).to_contain_text("0/4")
            el(b, "branch-2").tap()
            el(b, "research-0").tap()
            expect(el(b, "branch-2")).to_contain_text("1/4")
            tech = game(host, lambda s: s["players"][1]["tech"][2] == 1)
            assert tech["players"][0]["tech"] == [0, 1, 0]
            assert tech["players"][1]["tech"] == [0, 0, 1]
            image(a, "research")
            image(b, "crew")
            for page, role, name in ((a, 0, "领机手"), (b, 1, "育种师")):
                el(page, "licenses").click()
                el(page, "job-" + str(role)).click()
                el(page, "assign").click()
                expect(el(page, "rank")).to_contain_text(name)
                el(page, "year-tech").click()
            game(host, lambda s: [p["career"]["job"] for p in s["players"]] == [0, 1])
            el(b, "order-guide").tap()
            expect(el(b, "guide")).to_be_visible()
            # 途中已有目的地时仍能从驾驶界面继续研究。
            el(b, "lab").tap()
            expect(el(b, "panel-lab")).to_be_visible()
            el(b, "close").tap()
            el(a, "close").click()
            assert contract["pilot_ready"] and contract["yields"][0] == 2
            el(a, "map").click()
            el(a, "field-0").click()
            expect(el(a, "stage")).to_contain_text("1/4")
            el(a, "work").click()
            expect(el(a, "guide-status")).to_contain_text("自动")
            expect(el(a, "auto")).to_contain_text("接管")
            work = game(guest, lambda m: m["players"][0]["guided"] > 4)
            assert work["players"][0]["pilot"]["field"] == 0
            el(b, "map").tap()
            el(b, "field-0").tap()
            expect(el(b, "field-ready")).to_contain_text("派车 1 台")
            expect(el(b,"map-frame")).to_be_in_viewport(ratio=.99)
            image(b, "pilot")
            el(b, "field-5").tap()
            el(b, "work").tap()
            expect(el(b, "guide-status")).to_contain_text("石桥东")
            observed = game(host, lambda m: m["players"][1]["pilot"] is not None)
            assert observed["players"][1]["pilot"]["field"] == 5
            el(a, "map").click()
            expect(el(a, "tune")).to_be_enabled(timeout=50000)
            baseline = {k: el(a, k).bounding_box() for k in ("auto-area", "stage", "tune", "work")}
            el(a, "tune").click()
            expect(el(a, "stage")).to_contain_text("2/4")
            assert baseline == {k: el(a, k).bounding_box() for k in baseline}
            assert game(guest, lambda m: m["players"][0]["navigator"] == 1)["players"][1]["navigator"] == 0
            el(a, "close").click()
            el(b, "auto").tap()
            expect(el(b, "auto")).to_contain_text("巡航")
            offset = len(host.frames)
            a.keyboard.down("d")
            game(host, lambda m: not any(p["pilot"] for p in m["players"]), offset=offset)
            a.keyboard.up("d")
            expect(el(a, "guide-status")).to_be_hidden()
            print("地图派车、合作分田、导航仪升级与手动接管通过", flush=True)
            el(a, "map").click()
            el(a, "field-8").click()
            expect(el(a, "selected")).to_contain_text("白风岭")
            image(a, "atlas")
            el(a, "mark").click()
            expect(el(a, "guide")).to_be_visible()
            el(a, "view").click()
            image(a, "raised")
            el(b, "mills").tap()
            expect(el(b, "panel-score")).to_contain_text("本季贡献")
            image(b, "score")
            el(b, "close").tap()
            offset = len(guest.frames)
            b.reload(timeout=90000)
            fresh = guest.message(
                "sync", lambda msg: msg.get("game", {}).get("full"), offset=offset, timeout=35
            )["game"]
            assert [p["tech"] for p in fresh["players"]] == [[0, 1, 0], [0, 0, 1]]
            assert fresh["stock"] >= bought["stock"] and fresh["players"][0]["levels"][0] == 1
            verify(b)
            b.set_viewport_size(dict(width=320, height=568))
            el(b, "resume").tap()
            verify(b)
            image(b, "portrait")
            el(b, "map").tap()
            for key in ("stage", "auto-area", "field-ready", "next-gear"):
                assert el(b, key).evaluate(
                    "e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1"
                ), key
            image(b, "portrait-map")
            el(b, "close").tap()
            el(b, "lab").tap()
            expect(el(b, "panel-lab")).to_be_visible(timeout=2400)
            image(b, "portrait-lab")
            el(b, "licenses").tap()
            expect(el(b, "rank")).to_contain_text("育种师")
            image(b, "portrait-license")
            el(b, "close").tap()
            b.set_viewport_size(dict(width=592, height=272))
            el(b, "resume").tap()
            verify(b)
            image(b, "compact")
            el(b, "map").tap()
            for key in ("stage", "auto-area", "field-ready", "next-gear"):
                assert el(b, key).evaluate(
                    "e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1"
                ), key
            expect(el(b,"map-frame")).to_be_in_viewport(ratio=.99)
            image(b, "small-map")
            el(b, "close").tap()
            el(b, "lab").tap()
            expect(el(b, "panel-lab")).to_be_visible(timeout=2400)
            image(b, "compact-lab")
            el(b, "licenses").tap()
            expect(el(b, "rank")).to_contain_text("育种师")
            for k in range(4):
                card = el(b, "job-" + str(k))
                bounds = card.bounding_box()
                assert min(bounds["width"], bounds["height"]) >= 44
                card.tap()
                expect(el(b, "assign")).to_be_in_viewport(ratio=.99)
                assert el(b, "job-effect").evaluate("e => e.scrollWidth <= e.clientWidth+1")
            image(b, "compact-license")
            el(b, "close").tap()
            el(b, "garage").tap()
            image(b, "small-garage")
            b.go_back()
            expect(el(b, "panel-garage")).not_to_be_visible()
            el(b, "menu").tap()
            el(b, "menu-leave").tap()
            el(b, "confirm-leave").tap()
            departed = game(host, lambda s: s["players"][1]["departed"])
            assert departed["targets"][-1] < bought["targets"][-1]
            a.go_back()
            el(a, "stay").click()
            if el(a, "resume").is_visible():
                el(a, "resume").click()
            el(a, "menu").click()
            el(a, "menu-adaptive").click()
            expect(el(a, "menu-adaptive")).to_contain_text("动态分辨率 · 关")
            el(a, "menu-home").click()
            game(
                host,
                lambda s: s["players"][0]["z"] == initial["players"][0]["z"],
                offset=len(host.frames) - 1,
            )
            el(a, "menu").click()
            el(a, "menu-leave").click()
            el(a, "confirm-leave").click()
            expect(a.get_by_test_id("home-search")).to_be_visible()
            assert not errors, errors
            print("harvest co-op, movement, income, map, workshop, rotation, reconnect and exit OK")
        except Exception:
            for page, name in ((a, "host"), (b, "guest")):
                image(page, "failure-" + name)
                print(name, page.locator("body").inner_text()[-500:])
            print("browser errors", errors[:3])
            raise
        finally:
            browser.close()


if __name__ == "__main__":
    main()
