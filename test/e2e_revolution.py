"""Run with python test/run_e2e_isolated.py e2e_revolution. Only the throwaway account is advanced."""
import json
from contextlib import closing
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
    with closing(sqlite3.connect(DB)) as db, db:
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
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"))
        user = Player(browser, errors, 390, 844, touch=True, nickname="星河")
        page = user.page
        page.add_init_script("""
            window.tracks = new Set();
            window.cues = [];
            const original = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function(...args) {
              if (this.src.includes('bgm_game')) window.tracks.add(this);
              return original.apply(this, args);
            };
            const start = AudioBufferSourceNode.prototype.start;
            AudioBufferSourceNode.prototype.start = function(...args) {
              window.cues.push([this.buffer.duration, this.context.state]);
              return start.apply(this, args);
            };
            window.background = hidden => {
              if (hidden) Object.defineProperty(document, 'visibilityState', {value:'hidden', configurable:true});
              else delete document.visibilityState;
              document.dispatchEvent(new Event('visibilitychange'));
            };
        """)
        commands = []
        page.on("request", lambda req: commands.append(req.post_data_json["action"])
                if req.method == "POST" and "/api/revolution/actions" in req.url else None)
        loads = []
        page.on("response", lambda r: loads.append(r.url) if r.status >= 400 else None)

        def item(key):
            return page.get_by_test_id("evo-"+key)

        def tap(key):
            item(key).tap()

        def sound(duration):
            page.wait_for_function("sec => cues.some(([n,s]) => Math.abs(n-sec) < 0.002 && s === 'running')",
                                   arg=duration, timeout=6000)

        def track(playing):
            page.wait_for_function("playing => tracks.size === 1 && [...tracks].every(t => "
                                   "playing ? t.loop && !t.paused && t.currentTime > 0 : t.paused)", arg=playing,
                                   timeout=8000)

        try:
            page.reload()
            expect(page.get_by_test_id("game-card-revolution")).to_be_visible()
            visible_games = page.locator('[data-testid^="game-card-"]').count()
            expect(page.get_by_text(f"{visible_games} 款小游戏", exact=False)).to_be_visible()
            page.get_by_test_id("game-card-revolution").tap()
            expect(item("balance-items")).to_have_text("10")
            expect(item("action-compile:0")).to_be_enabled()
            tap("action-run:0")
            expect(item("missing-0")).to_have_text("66")
            expect(item("confirm")).to_be_disabled()
            tap("dialog-close")
            screenshot(page, 390, 844, "start")
            for width, height in ((568, 320), (667, 375)):
                screenshot(page, width, height, "short-"+str(width))
                buy = item("action-compile:0").bounding_box()
                assert 0 < buy["y"] < height - 44, buy
            page.set_viewport_size(dict(width=390, height=844))
            tap("action-compile:0")
            tap("confirm")
            expect(item("value-item0")).to_have_text("1")
            expect(item("rate")).to_have_text("+1/秒")
            sound(.223)
            assert page.evaluate("tracks.size === 0")
            tap("info-item0")
            expect(item("dialog")).to_contain_text("每秒产出")
            expect(item("dialog").get_by_test_id("evo-missing-0").filter(has_text="65")).to_be_visible()
            expect(item("next")).to_be_disabled()
            expect(item("dialog")).to_contain_text("指示灯")
            screenshot(page, 390, 844, "bit")
            screenshot(page, 366, 660, "bit-small")
            for key in ("index", "dismiss-gallery", "dialog-close"):
                button = item(key).bounding_box()
                assert button["height"] >= 44 and 0 <= button["y"] <= 660 - button["height"], button
            tap("index")
            expect(item("gallery")).to_be_visible()
            expect(item("collect-item1")).to_have_count(0)
            assert commands == ["compile:0"]
            page.go_back()
            expect(item("dialog")).to_have_count(0)
            page.set_viewport_size(dict(width=390, height=844))
            tap("audio")
            expect(item("toggle-effects")).to_have_attribute("aria-checked", "true")
            expect(item("music-60")).to_be_disabled()
            tap("toggle-music")
            track(True)
            tap("music-20")
            tap("effects-80")
            for cue, seconds in (("build", .318), ("tech", .658), ("unlock", 1.434)):
                tap("preview-"+cue)
                sound(seconds)
            screenshot(page, 390, 844, "audio")
            screenshot(page, 320, 568, "audio-small")
            assert item("music-100").bounding_box()["y"] == item("music-20").bounding_box()["y"]
            tap("toggle-effects")
            expect(item("preview-compile")).to_have_count(0)
            tap("dialog-close")
            page.evaluate("background(true)")
            track(False)
            page.evaluate("background(false)")
            track(True)
            before = page.evaluate("cues.length")
            page.set_viewport_size(dict(width=390, height=844))
            tap("cloud")
            tap("backup")
            tap("confirm")
            expect(item("dialog")).to_have_count(0)
            tap("ranking")
            expect(item("dialog")).to_contain_text("星河")
            tap("dialog-close")
            assert page.evaluate("cues.length") == before
            tap("tab-dark")
            expect(item("locked")).to_contain_text("超频")
            screenshot(page, 320, 568, "locked")
            tap("back")
            expect(page.get_by_test_id("game-card-revolution")).to_be_visible()
            track(False)
            advance_fixture(user.uid)
            page.goto(BASE+"/revolution")
            expect(item("dialog")).to_contain_text("离线收益")
            tap("dialog-close")
            tap("audio")
            expect(item("music-20")).to_have_attribute("aria-checked", "true")
            expect(item("effects-80")).to_have_attribute("aria-checked", "true")
            expect(item("effects-40")).to_be_disabled()
            tap("toggle-music")
            track(False)
            tap("toggle-effects")
            tap("dialog-close")
            expect(item("action-compile:0")).to_be_enabled()
            tap("action-compile:0")
            tap("batch-max")
            tap("confirm")
            expect(item("unit-item1")).to_be_visible()
            expect(item("unlock")).to_contain_text("字节")
            sound(1.434)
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
            page.emulate_media(reduced_motion="reduce")
            page.wait_for_timeout(170)
            orbit = item("orbit").evaluate("e => e.style.transform")
            page.wait_for_timeout(275)
            assert orbit == item("orbit").evaluate("e => e.style.transform")
            submitted = len(commands)
            tap("album")
            expect(item("gallery").locator('[data-testid^="evo-collect-item"]')).to_have_count(22)
            screenshot(page, 390, 844, "gallery")
            tap("collect-item7")
            expect(item("detail-title")).to_have_text("数据包")
            tap("next")
            expect(item("detail-title")).to_have_text("节点")
            tap("index")
            tap("collect-item21")
            expect(item("detail-title")).to_have_text("奇点")
            screenshot(page, 390, 844, "singularity")
            tap("next")
            expect(item("detail-title")).to_have_text("比特")
            tap("prev")
            expect(item("detail-title")).to_have_text("奇点")
            tap("dismiss-gallery")
            assert len(commands) == submitted
            page.emulate_media(reduced_motion="no-preference")
            tap("tab-thunder")
            expect(item("action-store")).to_be_enabled()
            tap("action-store")
            tap("confirm")
            expect(item("value-storage")).to_have_text("1")
            sound(.52)
            tap("tab-dirt")
            tap("album")
            expect(item("collect-dirt1")).to_contain_text("硅锭")
            screenshot(page, 390, 844, "devices")
            tap("dialog-close")
            expect(item("action-build:0")).to_contain_text("制造")
            tap("action-build:0")
            tap("confirm")
            sound(.318)
            tap("action-process:0")
            expect(item("dialog")).to_contain_text("消耗全部")
            tap("dialog-close")
            tap("tab-wisdom")
            expect(item("action-tech:1")).to_be_enabled()
            tap("action-tech:1")
            tap("confirm")
            sound(.658)
            screenshot(page, 844, 390, "landscape")
            balance = item("balance-wisdom").bounding_box()
            assert 0 < balance["y"] < 390 - balance["height"]
            tap("album")
            expect(item("collect-tech3")).to_contain_text("晶簇迸发")
            screenshot(page, 390, 844, "wisdom")
            tap("dialog-close")
            tap("tab-dark")
            expect(item("action-restart")).to_be_enabled()
            screenshot(page, 390, 844, "dark")
            tap("album")
            expect(item("collect-dark8")).to_contain_text("异常追踪")
            screenshot(page, 390, 844, "anomaly")
            tap("dialog-close")
            tap("action-restart")
            expect(item("dialog")).to_contain_text("根权限")
            tap("confirm")
            expect(item("value-item0")).to_have_text("0")
            sound(2.8)
            tap("tab-dark")
            tap("action-unlock:0")
            tap("confirm")
            expect(item("action-enhance:0")).to_be_enabled()
            expect(item("unlock")).to_contain_text("代码优化")
            sound(1.434)
            tap("action-enhance:0")
            tap("confirm")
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
            print("Revolution passed saves, progression, gallery, audio, motion preferences, all panels, restart and auto.")
        except Exception:
            print(page.locator("body").inner_text()[-560:], errors, file=sys.stderr)
            page.screenshot(path=OUTPUT/"evo-failed.png")
            raise
        finally:
            browser.close()
