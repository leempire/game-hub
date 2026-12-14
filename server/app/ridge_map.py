"""供单人路线和联机房间共用的只读地形加载器。"""

import base64
import gzip
import hashlib
import json
from functools import lru_cache
from pathlib import Path

from app.game import ridge
from app.game.ridge_scenery import AREAS
from app.game.ridge_world import World


@lru_cache(maxsize=len(AREAS))
def world(area='songhu'):
    if area not in AREAS:
        raise ValueError('没有这个目的地')
    # 地形、步道和固定物件来自同一份压缩文件。地名、物种与镜头仍由服务端决定。
    blob = (Path(ridge.__file__).parent / 'ridge_maps' / (area + '.land')).read_bytes()
    packed = json.loads(gzip.decompress(blob))
    config = AREAS[area]
    valley = World(
        base64.b64decode(packed['land']),
        area=None if area == 'songhu' else config,
        objects=packed['objects'],
    )
    valley.data.update(
        area=area,
        pitch=config['pitch'],
        raft=config.get('raft'),
        relief=hashlib.sha256(blob).hexdigest() + '.land',
        name=config['name'],
    )
    return valley


def landscape(area: str, relief: str | None):
    data = world(area).data
    if relief == data['relief']:
        return {key: value for key, value in data.items() if key not in ('land', 'objects')}
    return data.copy()
