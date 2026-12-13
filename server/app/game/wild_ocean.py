"""虎鲸存档。与水獭共用鱼群、下潜和换气，围猎状态只属于虎鲸。"""

from . import wild, wild_lake, wild_pod
from .wild_ocean_world import ORCA

advance = wild_lake.advance


def start(world):
    s = wild_lake.start(world)
    wild_pod.gather(world, s)
    return s


def travel(world, s, i):
    wild_lake.travel(world, s, i)
    wild_pod.gather(world, s)


def learn(s, i):
    wild.learn(s, i, ORCA)
