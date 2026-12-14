import { album, type Postcard } from './postcard';
export type Options = {
  sound: boolean;
  music: boolean;
  steady: boolean;
  invert: boolean;
  assist: boolean;
  high: boolean;
  skin: number;
  guides: boolean;
  ghost: boolean;
  album: Postcard[];
  stamps: string[];
};

export function preferences(raw: string | null): Options {
  let value: Record<string, unknown> = {};
  try {
    value = JSON.parse(raw ?? '{}') ?? {};
  } catch {
    // 下载新包或重置偏好后采用同一套起始参数。
  }
  return {
    sound: value.sound !== false,
    music: value.music !== false,
    steady: value.steady === true,
    invert: value.invert === true,
    assist: value.assist !== false,
    high: value.high !== false,
    skin: value.skin === 1 || value.skin === 2 ? value.skin : 0,
    guides: value.guides !== false,
    ghost: value.ghost !== false,
    album: album(value.album),
    stamps: Array.isArray(value.stamps)
      ? [
          ...new Set(
            value.stamps.filter((k): k is string => typeof k === 'string' && /^[a-z0-9_]{1,24}$/.test(k)),
          ),
        ].slice(0, 64)
      : [],
  };
}
