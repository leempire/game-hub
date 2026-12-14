"""复测三维场景固定路线。不读账号、启动服务或访问外部网络。"""

import argparse
import gzip
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from app.game import harvest, ridge, wild, wild_sky, wild_lake, wild_frost, wild_ocean
from app.game.wild_ocean_world import Ocean
from app.game.wild_frost_world import Massif
from app.game.wild_lake_world import Lake
from app.game.wild_sky_world import Plateau
from app.game.wild_falcon_world import Isles
from app.game.harvest_world import Prairie
from app.game.wild_world import Range
from app.ridge_map import AREAS, vista, world as ridge_world


def data(name, area='songhu'):
    if name == 'ridge':
        region = ridge_world(area)
        panorama = json.loads(gzip.decompress(vista(area)[0]))
        return dict(game=name, world={**region.data, 'vista': panorama}, state=ridge.start(region))
    base = (
        "wild_frost"
        if name == "leopard"
        else "wild_lake"
        if name in ("otter", "dive")
        else "wild_sky"
        if name == "eagle"
        else name
    )
    if name in ("orca", "pod"):
        base = "wild_ocean"
    if name == "falcon":
        base = "wild_falcon"
    if name in ("terrace", "rail"):
        base = "harvest_" + name
    raw = (ROOT / "server" / "app" / "game" / f"{base}_land.bin").read_bytes()
    if name in ("orca", "pod"):
        world = Ocean(raw)
        s = wild_ocean.start(world)
        if name == "pod":
            wild_ocean.advance(world, s, [(60, 0, 0, 8)])
        return dict(game=name, world=world.data, state=s)
    if name in ("otter", "dive"):
        world = Lake(raw)
        return dict(game=name, world=world.data, state=wild_lake.start(world))
    if name == "leopard":
        world = Massif(raw)
        return dict(game=name, world=world.data, state=wild_frost.start(world))
    if name in ("eagle", "falcon"):
        world = Plateau(raw) if name == "eagle" else Isles(raw)
        return dict(game=name, world=world.data, state=wild_sky.start(world))
    if name in ("harvest", "terrace", "rail"):
        world = Prairie(raw, terrace=name == "terrace", rail=name == "rail")
        gs = harvest.create(
            [dict(id=i + 1, nickname=str(i)) for i in range(3)],
            650,
            region=world.data.get("region", "prairie"),
        )
        return dict(game=name, world={**world.data, **harvest.catalog()}, state=harvest.snapshot(gs))
    region = Range(raw)
    return dict(game=name, world=region.data, state=wild.start(region))


def serve(route):
    path = urlsplit(route.request.url).path
    if path == "/":
        return route.fulfill(body='<canvas width="844" height="390"></canvas>', content_type="text/html")
    asset = (ROOT / "app" / path.lstrip("/")).resolve()
    if asset.is_relative_to(ROOT / "app" / "assets") and asset.is_file():
        return route.fulfill(path=asset)
    return route.abort()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frames", type=int, default=30)
    parser.add_argument(
        "--game",
        choices=[
            "ridge",
            "wild",
            "leopard",
            "eagle",
            "falcon",
            "otter",
            "dive",
            "orca",
            "pod",
            "harvest",
            "terrace",
            "rail",
        ],
    )
    parser.add_argument("--quality", choices=["low", "high"])
    parser.add_argument(
        "--step", type=int, choices=range(4), default=0, help="固定内部渲染档位，0 为原始分辨率"
    )
    parser.add_argument("--compare", action="store_true", help="原始分辨率和指定档位按 ABBA 顺序各测试两轮")
    parser.add_argument("--phase", type=int, choices=range(4), default=0, help="野境的白昼、黄昏、星夜、黎明")
    parser.add_argument("--area", choices=AREAS.keys(), default="songhu", help="雾岭行记目的地")
    opts = parser.parse_args()
    if not 5 <= opts.frames <= 300:
        parser.error("帧数应为 5 到 300")
    script = subprocess.check_output(["node", Path(__file__).with_suffix(".cjs")], text=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--use-gl=angle"]
        )
        for name in (
            [opts.game]
            if opts.game
            else [
                "ridge",
                "wild",
                "leopard",
                "eagle",
                "falcon",
                "otter",
                "dive",
                "orca",
                "pod",
                "harvest",
                "terrace",
                "rail",
            ]
        ):
            scene = data(name, opts.area)
            for quality in [opts.quality] if opts.quality else ["low", "high"]:
                page = browser.new_page(viewport=dict(width=844, height=390))
                page.route("**/*", serve)
                page.goto("https://scene.invalid/")
                page.add_script_tag(content=script)
                result = page.evaluate(
                    "args=>window.landscape(args)",
                    dict(
                        scene,
                        quality=quality,
                        count=opts.frames,
                        step=opts.step,
                        compare=opts.compare,
                        phase=opts.phase,
                    ),
                )
                for row in result if opts.compare else [result]:
                    print(json.dumps(row), flush=True)
                page.close()
        browser.close()


if __name__ == "__main__":
    main()
