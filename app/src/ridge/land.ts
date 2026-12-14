import { apiFetch } from '../api';
import { relief } from '../packManifest';
import { packStorage } from '../packSource';
import type { Region, Save } from './world';

export const endpoint = (area: string) =>
  area === 'songhu' ? '/api/ridge' : '/api/ridge?area=' + encodeURIComponent(area);

// 玩家数据与地表分离。旧安装包或网页仍可从读档请求取得完整地图。
export async function loadTrip(area: string, token: string | null, signal: AbortSignal) {
  const url = endpoint(area);
  const local = packStorage?.terrain && relief[area];
  const path = local ? url + (url.includes('?') ? '&' : '?') + 'relief=' + local : url;
  const data = await apiFetch<Save & { world: Region }>(path, { signal }, token);
  await prepare(data.world, local);
  return data;
}

export async function loadLandscape(area: string, token: string, signal: AbortSignal) {
  const local = packStorage?.terrain && relief[area];
  const url =
    '/api/ridge/landscape?area=' + encodeURIComponent(area) + (local ? '&relief=' + local : '');
  const world = await apiFetch<Region>(url, { signal }, token);
  await prepare(world, local);
  return world;
}

async function prepare(world: Region, local: string | undefined) {
  if (world.land) return;
  if (local && local === world.relief && packStorage?.terrain) {
    const { land, objects } = JSON.parse(await packStorage.terrain(local));
    if (typeof land === 'string' && Array.isArray(objects)) {
      world.land = land;
      world.objects = objects;
      return;
    }
  }
  throw Error('地图资源无法读取，请返回游戏库重新进入。');
}
