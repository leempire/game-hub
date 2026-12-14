"""观景册的横竖屏布局、打卡、途中改道、本机持久化与正式航线隔离。"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    if not os.environ.get("GAMEHUB_TEST_API"):
        raise SystemExit("Run with test/run_e2e_isolated.py e2e_paperwing_journal")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, saves = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
                  "--disable-gpu-shader-disk-cache"])
        page = Player(browser, errors, 844, 390, touch=True).page
        page.on("request", lambda r: saves.append(r) if r.method == "POST"
                and urlsplit(r.url).path == "/api/paperwing" else None)

        def item(key):
            return page.get_by_test_id("paperwing-" + key)

        def tap(key):
            item(key).tap()

        def picture(name):
            page.screenshot(path=OUTPUT / f"wing-journal-{name}.png")

        def geometry(*keys):
            return page.evaluate("""keys=>keys.map(k=>{
              const e=document.querySelector('[data-testid=paperwing-'+k+']');
              const {x,y,width,height}=e.getBoundingClientRect();
              if (x<-.9||y<-.9||x+width>innerWidth+1||y+height>innerHeight+1
                || e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)
                throw Error('布局溢出 '+k+' '+[innerWidth,innerHeight,x,y,width,height,e.scrollWidth,e.scrollHeight]);
              return [x,y,width,height];
            })""", list(keys))

        page.get_by_test_id("home-search").fill("沪上纸翼")
        page.get_by_test_id("game-card-paperwing").tap()
        expect(item("launch")).to_be_enabled(timeout=45_000)
        tap("route-free")
        tap("sky-sunset")
        tap("journal")
        expect(item("stamp-count")).to_contain_text("0 / 12")
        tap("area-2")
        tap("sight-window")
        expect(item("sight-title")).to_contain_text("空中之窗")
        tap("guide")
        expect(item("journal")).to_contain_text("空中之窗")
        tap("journal")
        tap("area-0")
        tap("sight-bridge")
        expect(item("sight-current")).to_contain_text("空中之窗")
        for w, h in ((568, 275), (640, 360), (844, 390), (1366, 768), (390, 844), (320, 568), (960, 540)):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(220)
            picture(f"{w}")
            geometry("panel-journal", "drop-journal", "stamp-count", "sight-bridge",
                     "sight-title", "sight-alt", "area-0", "area-2")
        tap("depart")
        expect(item("place")).to_have_text("外白渡桥")
        keys = ("speed", "alt", "bearing", "distance", "tilt", "angle", "place", "pause", "journal")
        before = geometry(*keys)
        # 此尺寸的地图按钮和弹窗关闭键重叠。一次触摸不能再次触发关闭。
        tap("map")
        expect(item("panel-chart")).to_be_visible()
        expect(item("map-picked")).to_have_text("外白渡桥")
        picture("map")
        tap("map-creek")
        expect(item("map-picked")).to_have_text("苏河转弯")
        tap("map-window")
        expect(item("map-picked")).to_have_text("空中之窗")
        for w, h in ((568, 242), (640, 320), (320, 568), (960, 540)):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(180)
            picture(f"map-{w}")
            geometry("map-picked", "map-range", "map-go", "okay", "map-count", "panel-chart")
        tap("okay")
        expect(item("distance")).to_be_visible()
        assert geometry(*keys) == before
        expect(item("place")).to_have_text("外白渡桥")
        page.wait_for_timeout(750)
        picture("guide")
        expect(item("note")).to_contain_text("新章 1/12", timeout=95_000)
        expect(item("place")).to_have_text("自由飞行")
        expect(item("distance")).to_have_count(0)
        picture("arrival")
        page.keyboard.press("j")
        expect(item("stamp-count")).to_contain_text("1 / 12")
        expect(item("sight-bridge")).to_contain_text("已盖章")
        tap("sight-bridge")
        picture("stamp")
        tap("sight-creek")
        expect(item("depart")).to_have_count(0)
        tap("guide")
        expect(item("place")).to_have_text("苏河转弯")
        tap("map")
        tap("map-window")
        tap("map-go")
        expect(item("place")).to_have_text("空中之窗")
        tap("pause")
        tap("open-journal")
        tap("drop-journal")
        expect(item("panel-pause")).to_be_visible()
        tap("open-journal")
        tap("unguided")
        expect(item("place")).to_have_text("自由飞行")
        tap("pause")
        tap("port")
        page.reload()
        expect(item("launch")).to_be_enabled(timeout=45_000)
        tap("route-free")
        tap("journal")
        expect(item("stamp-count")).to_contain_text("1 / 12")
        expect(item("sight-bridge")).to_contain_text("已盖章")
        assert not saves, "漫游不该发起正式存档请求"
        assert not errors, errors
        browser.close()
    print("观景册通过七个尺寸、两种导航入口、途中改道和本机持久化，正式航线写入 0 次")


if __name__ == "__main__":
    main()
