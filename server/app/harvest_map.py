"""地形实例由 HTTP 初始同步和房间模拟共同使用，纯引擎不接触文件系统。"""
from functools import lru_cache
from pathlib import Path

from app.game import harvest
from app.game.harvest_world import Prairie


@lru_cache(maxsize=1)
def prairie():
    return Prairie(Path(harvest.__file__).with_name("harvest_land.bin").read_bytes())
