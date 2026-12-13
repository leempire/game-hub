import { Platform } from 'react-native';

let session = 0;

/** 浏览器限制全屏或方向锁时仍可使用组件里的横屏布局。 */
export function requestLandscapeFullscreen(onExit: () => void, onResult?: (entered: boolean) => void): () => void {
  let stopped = false;
  const unavailable = () => { if (!stopped) onResult?.(false); };
  if (Platform.OS !== 'web' || !document.documentElement.requestFullscreen) {
    void Promise.resolve().then(unavailable);
    return () => { stopped = true; };
  }
  const id = ++session;
  const element = document.documentElement;
  let entered = false;
  let locked = false;
  const release = () => {
    if (id !== session) return;
    if (locked) { window.screen.orientation?.unlock(); locked = false; }
    if (entered && document.fullscreenElement === element) void document.exitFullscreen().catch(() => {});
  };
  const changed = () => {
    if (entered && document.fullscreenElement !== element) onExit();
  };
  document.addEventListener('fullscreenchange', changed);
  try {
    void element.requestFullscreen().then(async () => {
      entered = true;
      if (stopped) { release(); return; }
      onResult?.(true);
      try {
        if (window.screen.orientation?.lock) {
          await window.screen.orientation.lock('landscape');
          locked = true;
          if (stopped) release();
        }
      } catch { /* 不支持方向锁时保留横屏布局。 */ }
    }).catch(unavailable);
  } catch { void Promise.resolve().then(unavailable); }
  return () => {
    stopped = true;
    document.removeEventListener('fullscreenchange', changed);
    release();
  };
}
