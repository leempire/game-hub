import type { Manifest } from './packTransfer';

// 由 Metro 启动时生成，与 APK 签名一起固定，运行时不向服务器查询清单。
export const relief: Record<string, string> = require('../game-pack-build/relief.json');
export const vistas: Record<string, string> = require('../game-pack-build/vistas.json');
export const packs: Manifest = require('../game-pack-build/manifest.json');
