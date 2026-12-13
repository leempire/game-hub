"""Run with python test/run_e2e_isolated.py e2e_revolution. Only the throwaway account is advanced."""
import json
import os
from pathlib import Path
import sqlite3
import sys
from time import time

from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player, BASE, OUTPUT

DB = None


def advance_fixture(uid, *, late=False):
    assert DB and Path(DB).parent.name.startswith("gamehub-release-e2e-")
    with sqlite3.connect(DB) as db:
        save, = db.execute("SELECT state FROM revolution_saves WHERE user_id=?", (uid,)).fetchone()
        state = json.loads(save)
        if late:
            state["mind_open"] = True
            state["levels"].update(chaos=41, material=80, thinking=4)
            state.update(restarts=1, items=22, dirt=11)
            state["amounts"].update(bits="1e188", power="1e150", mind="110000", price="80000", code="9000",
                                    brain="12000", silicon="1e88")
            for key, count in (("item", 22), ("dirt", 11)):
                state["amounts"].update({f"{key}{i}": "100" for i in range(count)})
        db.execute("UPDATE revolution_saves SET state=?,saved_at=?,revision=revision+1 WHERE user_id=?",
                   (json.dumps(state), int(time())-(0 if late else 7200), uid))


def screenshot(page, width, height, name):
    page.set_viewport_size(dict(width=width, height=height))
    page.wait_for_timeout(380)
    page.screenshot(path=OUTPUT / ("evo-"+name+".png"))
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    for box in page.locator('[data-testid^="evo-action-"]').all():
        b = box.bounding_box()
        if b:
            assert b["x"] >= -1 and b["x"] + b["width"] <= width+1 and b["height"] >= 44, b


def main():
    assert os.environ.get("GAMEHUB_TEST_API") and DB
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        user = Player(browser, errors, 390, 844, touch=True, nickname="星河")
        page = user.page
        page.add_init_script("""window.played = []; const original = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function(...args) {
              window.played.push(this.src); return original.apply(this, args);
            };""")
        loads = []
        page.on("response", lambda r: loads.append(r.url) if r.status >= 400 else None)

        def item(key):
            return page.get_by_test_id("evo-"+key)

        def tap(key):
            item(key).tap()

        try:
            page.reload()
            expect(page.get_by_test_id("game-card-revolution")).to_be_visible()
            visible_games = page.locator('[data-testid^="game-card-"]').count()
            expect(page.get_by_text(f"{visible_games} 款小游戏", exact=False)).to_be_visible()
            page.get_by_test_id("game-card-revolution").tap()
            expect(item("balance-items")).to_have_text("10")
            expect(item("action-compile:0")).to_be_enabled()
            screenshot(page, 390, 844, "start")
            tap("action-compile:0")
            expect(item("value-item0")).to_have_text("1")
            expect(item("rate")).to_have_text("+1/秒")
            tap("info-item0")
            expect(item("dialog")).to_contain_text("每秒产出")
            page.go_back()
            expect(item("dialog")).to_have_count(0)
            tap("audio")
            tap("toggle-music")
            page.wait_for_function("played.some(src => src.includes('bgm_game'))")
            tap("dialog-close")
            tap("cloud")
            tap("backup")
            tap("confirm")
            expect(item("dialog")).to_have_count(0)
            tap("ranking")
            expect(item("dialog")).to_contain_text("星河")
            tap("dialog-close")
            tap("tab-dark")
            expect(item("locked")).to_contain_text("超频")
            screenshot(page, 320, 568, "locked")
            tap("back")
            expect(page.get_by_test_id("game-card-revolution")).to_be_visible()
            advance_fixture(user.uid)
            page.goto(BASE+"/revolution")
            expect(item("dialog")).to_contain_text("离线收益")
            tap("dialog-close")
            tap("batch-max")
            expect(item("action-compile:0")).to_be_enabled()
            tap("action-compile:0")
            expect(item("unit-item1")).to_be_visible()
            screenshot(page, 320, 568, "phone")
            tap("tab-dirt")
            expect(item("unit-dirt0")).to_be_visible()
            tap("cloud")
            tap("restore")
            tap("confirm")
            expect(item("value-item0")).to_have_text("1")
            page.reload()
            expect(item("value-item0")).to_have_text("1")
            expect(item("dialog")).to_have_count(0)
            tap("back")
            expect(page.get_by_test_id("game-card-revolution")).to_be_visible()
            advance_fixture(user.uid, late=True)
            page.goto(BASE+"/revolution")
            expect(item("unit-item21")).to_be_visible()
            screenshot(page, 1200, 842, "desktop")
            screenshot(page, 320, 568, "late")
            tap("tab-thunder")
            expect(item("action-store")).to_be_enabled()
            tap("action-store")
            expect(item("value-storage")).to_have_text("1")
            tap("tab-dirt")
            tap("action-process:0")
            expect(item("dialog")).to_contain_text("消耗全部")
            tap("dialog-close")
            tap("tab-wisdom")
            expect(item("action-tech:1")).to_be_enabled()
            tap("action-tech:1")
            screenshot(page, 844, 390, "landscape")
            tap("tab-dark")
            expect(item("action-restart")).to_be_enabled()
            screenshot(page, 390, 844, "dark")
            tap("action-restart")
            expect(item("dialog")).to_contain_text("根权限")
            tap("confirm")
            expect(item("value-item0")).to_have_text("0")
            tap("tab-dark")
            tap("action-unlock:0")
            expect(item("action-enhance:0")).to_be_enabled()
            tap("action-enhance:0")
            expect(item("value-dark0")).to_have_text("1 级")
            tap("tab-thunder")
            tap("action-automatic")
            tap("confirm")
            expect(item("value-thunder")).to_have_text("开启")
            page.reload()
            tap("tab-thunder")
            expect(item("value-thunder")).to_have_text("开启")
            assert not errors, errors
            assert not [url for url in loads if '/revolution' in url], loads
            print("Revolution passed entry, compile, music, backup, offline, batching, ranks, all panels, restart and auto.")
        except Exception:
            print(page.locator("body").inner_text()[-560:], errors, file=sys.stderr)
            page.screenshot(path=OUTPUT/"evo-failed.png")
            raise
        finally:
            browser.close()
