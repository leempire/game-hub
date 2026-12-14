import { Platform } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import * as fs from 'expo-file-system/legacy';
import { packStorage } from '../packSource';
import type { GL, Target } from '../cape/gl';

async function saveToDirectory(source: string, name: string) {
  const saf = fs.StorageAccessFramework;
  const choice = await saf.requestDirectoryPermissionsAsync(saf.getUriForDirectoryInRoot('Pictures'));
  if (!choice.granted) return '已取消';
  const encoding = fs.EncodingType.Base64;
  const bytes = await fs.readAsStringAsync(source, { encoding });
  const item = await saf.createFileAsync(choice.directoryUri, name.slice(0, -4), 'image/jpeg');
  try {
    await saf.writeAsStringAsync(item, bytes, { encoding });
    return '已保存';
  } catch (e) {
    await fs.deleteAsync(item, { idempotent: true }).catch(() => {});
    throw e;
  }
}

export async function writePhoto(gl: GL, target: Target, filename: string) {
  const context = gl as ExpoWebGLRenderingContext;
  const { width, height, fb } = target;
  context.flushEXP();
  const result = await GLView.takeSnapshotAsync(context, {
    framebuffer: fb,
    rect: { x: 0, y: 0, width, height },
    format: 'jpeg',
    compress: 0.96,
  });
  if (typeof result.uri !== 'string' || !result.uri.startsWith('file:')) throw Error('未生成照片');
  try {
    if (Number(Platform.Version) < 29) return await saveToDirectory(result.uri, filename);
    if (!packStorage?.savePhoto) throw Error('请先更新 GameHub');
    await packStorage.savePhoto(result.uri, filename);
    return '已存相册';
  } finally {
    await fs.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
  }
}
