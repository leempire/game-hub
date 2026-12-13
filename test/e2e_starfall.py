"""Run with python test/run_e2e_isolated.py e2e_starfall."""
import os

from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        host = Player(browser, errors, 390, 844, touch=True)
        page = host.page
        try:
            page.add_init_script("""window.audioPlays = [];
                const original = AudioBufferSourceNode.prototype.start;
                AudioBufferSourceNode.prototype.start = function(...args) {
                    window.audioPlays.push({loop: this.loop, duration: this.buffer?.duration});
                    return original.apply(this,args);
                };""")
            page.reload()
            page.get_by_test_id("game-card-starfall").click()
            page.get_by_text("创建房间", exact=True).click()
            page.get_by_text("青翎", exact=True).click()
            page.get_by_text("加入 · 赤曜", exact=False).click()
            page.get_by_text("＋ 苍蓝人机").click()
            page.get_by_text("一键补齐人机").click()
            expect(page.get_by_test_id("starfall-fill")).to_have_count(0)
            expect(page.get_by_text("开始游戏", exact=True)).to_be_enabled()
            page.screenshot(path=OUTPUT / "starfall-lobby.png")
            page.get_by_text("开始游戏", exact=True).click()
            first = host.message("game_start")["game"]
            assert len(first["players"]) == 10 and first["you"] == host.uid
            me = next(row for row in first["roster"] if row["id"] == host.uid)
            assert me["team"] == 1 and me["hero"] == "青翎"
            expect(page.get_by_test_id("starfall-field")).to_be_visible()
            assert first["world"]["size"] == 2400 and len(first["world"]["camps"]) == 8
            origin = next(u for u in first["units"] if u[0] == f"h{host.uid}")
            assert len([u for u in first["units"] if u[1] == "hero"]) == 5
            assert len([u for u in first["units"] if u[1] == "tower"]) == 12
            page.wait_for_timeout(1200)
            page.screenshot(path=OUTPUT / "starfall-mobile.png")
            page.get_by_text("商店 ", exact=False).first.click()
            page.get_by_text("逐风靴").click()
            expect(page.get_by_text("已装备")).to_be_visible()
            page.wait_for_timeout(350)
            page.screenshot(path=OUTPUT / "starfall-shop.png")
            page.get_by_text("返回战场").click()
            stick = page.get_by_test_id("starfall-stick").bounding_box()
            cdp = page.context.new_cdp_session(page)
            def touch(kind, *points):
                cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [
                    {"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]})
            x, y = stick["x"] + 54, stick["y"] + 54
            touch("touchStart", (x, y))
            touch("touchMove", (x, y + 38))
            page.wait_for_timeout(340)
            button = page.get_by_test_id("skill-1").bounding_box()
            touch("touchStart", (x, y + 38), (button["x"]+26, button["y"]+26))
            page.wait_for_timeout(90)
            touch("touchEnd", (x, y + 38))
            page.wait_for_timeout(320)
            touch("touchEnd")
            host.message("starfall_state", lambda m: any(
                p["id"] == host.uid and p["boost"] for p in m["game"]["players"]), timeout=3)
            host.message("starfall_state", lambda m: any(
                u[0] == f"h{host.uid}" and u[4] > origin[4]+12 for u in m["game"]["units"]))
            page.keyboard.down("a")
            page.wait_for_timeout(1600)
            page.keyboard.up("a")
            def moved(msg):
                view = msg["game"]
                player = next(p for p in view["players"] if p["id"] == host.uid)
                return player["cd"][1] > 0 and player["items"] == [0] and any(
                    u[0] == f"h{host.uid}" and u[3] < origin[3]-90 for u in view["units"])
            page.wait_for_timeout(500)
            host.message("starfall_state", moved)
            page.wait_for_function("audioPlays.some(e=>e.loop) && audioPlays.some(e=>!e.loop)")
            page.get_by_test_id("starfall-preferences").click()
            page.get_by_test_id("starfall-music").click()
            page.get_by_test_id("starfall-motion").click()
            page.get_by_text("返回战场").click()
            page.reload()
            expect(page.get_by_test_id("starfall-field")).to_be_visible()
            page.get_by_test_id("starfall-preferences").click()
            for pref in ("music", "motion"):
                toggle = page.get_by_test_id("starfall-"+pref)
                expect(toggle).to_contain_text("关闭")
                toggle.click()
            page.get_by_text("返回战场").click()
            radar = page.get_by_test_id("starfall-minimap").bounding_box()
            page.mouse.move(radar["x"]+40, radar["y"]+40)
            page.mouse.down()
            expect(page.get_by_test_id("starfall-peek")).to_be_visible()
            page.mouse.up()
            expect(page.get_by_test_id("starfall-peek")).not_to_be_visible()
            skill = page.get_by_test_id("skill-2").bounding_box()
            sx, sy = skill["x"]+26, skill["y"]+26
            page.mouse.move(sx, sy)
            page.mouse.down()
            page.mouse.move(sx-152, sy-10, steps=5)
            expect(page.get_by_text("松开取消施法")).to_be_visible()
            page.mouse.up()
            page.mouse.move(sx, sy)
            page.mouse.down()
            page.mouse.move(sx-47, sy-3, steps=4)
            expect(page.get_by_test_id("starfall-aim")).to_be_visible()
            page.screenshot(path=OUTPUT / "starfall-aim.png")
            page.mouse.up()
            cue = host.message("starfall_state", lambda m: bool(m["game"].get("warnings")), timeout=4)
            assert cue["game"]["warnings"][0]["team"] == 1
            for width, height in [(844,390), (320,568), (1280,760)]:
                page.set_viewport_size({"width": width, "height": height})
                page.wait_for_timeout(450)
                expect(page.get_by_test_id("skill-2")).to_be_in_viewport()
                page.screenshot(path=OUTPUT / f"starfall-{width}.png")
            page.keyboard.down("s")
            page.keyboard.down("a")
            page.wait_for_timeout(3400)
            page.keyboard.up("s")
            page.keyboard.up("a")
            page.keyboard.press("l")
            page.wait_for_timeout(220)
            page.screenshot(path=OUTPUT / "starfall-lane.png")
            page.go_back()
            page.get_by_text("继续战斗", exact=True).click()
            page.get_by_label("退出对局").click()
            page.get_by_text("确认退出", exact=True).click()
            expect(page.get_by_test_id("game-card-starfall")).to_be_visible()
            assert not errors, errors
        except Exception:
            print(errors, page.locator("body").inner_text()[-700:])
            page.screenshot(path=OUTPUT / "starfall-error.png")
            raise
        finally:
            browser.close()
