import { apiFetch } from '../api';
import { relief, vistas } from '../packManifest';
import { packStorage } from '../packSource';
import type { Region, Save, Vista } from './world';

export const endpoint = (area: string) =>
  area === 'songhu' ? '/api/ridge' : '/api/ridge?area=' + encodeURIComponent(area);

// 远山不参与行走和快门判定。安卓用独立的内容地址，网页由浏览器校验缓存。
async function scenery(area: string, token: string | null, signal: AbortSignal) {
  const file = vistas[area];
  if (file && packStorage?.terrain) return JSON.parse(await packStorage.terrain(file)) as Vista;
  return apiFetch<Vista>('/api/ridge/vistas/' + encodeURIComponent(area), { signal }, token);
}

// 玩家数据与地表分离。旧安装包或网页仍可从读档请求取得完整地图。
export async function loadTrip(area: string, token: string | null, signal: AbortSignal) {
  const url = endpoint(area);
  const local = packStorage?.terrain && relief[area];
  const path = local ? url + (url.includes('?') ? '&' : '?') + 'relief=' + local : url;
  const [data, vista] = await Promise.all([
    apiFetch<Save & { world: Region }>(path, { signal }, token),
    scenery(area, token, signal),
  ]);
  data.world.vista = vista;
  await prepare(data.world, local);
  return data;
}

export async function loadLandscape(area: string, token: string, signal: AbortSignal) {
  const local = packStorage?.terrain && relief[area];
  const url =
    '/api/ridge/landscape?area=' + encodeURIComponent(area) + (local ? '&relief=' + local : '');
  const [world, vista] = await Promise.all([
    apiFetch<Region>(url, { signal }, token),
    scenery(area, token, signal),
  ]);
  world.vista = vista;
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
