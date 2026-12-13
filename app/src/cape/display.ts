import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { Device, type GL, type Maps, type MapSource } from './gl';
import { createScene, type Quality } from './scene';
import type { Pilot } from './pilot';

export interface DisplayProps {
  pilot: Pilot;
  quality: Quality;
  failed: (message: string) => void;
}
async function loadTexture(id: number): Promise<MapSource> {
  const asset = Asset.fromModule(id);
  if (Platform.OS === 'web') {
    const image = new Image();
    image.src = asset.uri;
    await image.decode();
    return image;
  }
  // 离线 APK 中的图片可能解析成 drawable 的逻辑名称。GL 解码器只能打开本地文件。
  let { localUri } = await asset.downloadAsync();
  if (!localUri?.startsWith('file://') || localUri.startsWith('file:///android_res/')) {
    const file = await Asset.fromURI(asset.uri).downloadAsync();
    localUri = file.localUri;
  }
  if (!localUri?.startsWith('file://')) throw Error('海湾贴图加载失败');
  return { localUri };
}
async function textures(): Promise<Maps> {
  const [pine, limestone, clouds] = await Promise.all([
    loadTexture(require('../../assets/cape/pine.png')),
    loadTexture(require('../../assets/cape/limestone.jpg')),
    loadTexture(require('../../assets/cape/clouds.jpg')),
  ]);
  return { pine, limestone, clouds };
}

export function mount(
  gl: GL,
  { pilot, quality, failed }: DisplayProps,
  present: () => void,
  canDraw: () => boolean = () => true,
) {
  const device = new Device(gl);
  let stopped = false,
    frame = 0;
  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    pilot.setReady(false);
    device.release();
  }
  const fail = (error: unknown) => {
    if (stopped) return;
    stop();
    failed(error instanceof Error ? error.message : '无法绘制场景');
  };
  async function init() {
    if (!gl.createVertexArray) throw Error('此设备需要支持 OpenGL ES 3.0');
    pilot.loading(3);
    const images = await textures();
    if (stopped) return;
    let start = performance.now();
    const render = await createScene(device, pilot.chart, images, quality, async value => {
      if (stopped) throw Error('已关闭');
      if (performance.now() - start > 12) {
        pilot.loading(value);
        await new Promise<void>(ok => setTimeout(ok, 0));
        start = performance.now();
      }
      if (stopped) throw Error('已关闭');
    });
    if (stopped) return;
    pilot.loading(98);
    let last = 0,
      still = '',
      repaint = false;
    const loop = (now: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(loop);
      const { phase, panel, ready } = pilot.get();
      const dt = last ? Math.max(0, (now - last) / 1000) : 0;
      if (ready && dt < (panel || phase === 'result' ? 0.205 : phase === 'port' ? 0.049 : 0.0156)) return;
      last = now;
      try {
        if (!gl.drawingBufferWidth || !gl.drawingBufferHeight) return;
        const current = pilot.tick(dt);
        if (!current) return;
        // 页面弹窗期间保留上一帧。浏览器优先处理触控，避免慢 GPU 积压已过时的帧。
        const key =
          panel || phase === 'result'
            ? [phase, panel, gl.drawingBufferWidth, gl.drawingBufferHeight].join('-')
            : '';
        if (ready && key && key === still && !repaint) return;
        repaint = !canDraw();
        if (repaint) return;
        still = key;
        pilot.aimAt(render(current));
        present();
        if (!ready) pilot.setReady(true);
      } catch (error) {
        fail(error);
      }
    };
    if (!stopped) frame = requestAnimationFrame(loop);
  }
  void init().catch(fail);
  return stop;
}
