import type { GL, Target } from '../cape/gl';

// WebGL 从左下角开始读，Canvas 的第一行在顶部。整行翻转，避免逐像素交换。
export async function writePhoto(gl: GL, target: Target, filename: string) {
  const { width, height, fb } = target;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('浏览器无法生成图片');
  const bytes = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('无法读取画面，请重新打开照片');
  const rgba = ctx.createImageData(width, height);
  const stride = width * 4;
  for (let i = 0; i < height; i++) {
    rgba.data.set(bytes.subarray(i * stride, (i + 1) * stride), (height - 1 - i) * stride);
  }
  ctx.putImageData(rgba, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
  if (!blob?.size) throw Error('图片编码失败，请重试');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  try {
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    return '已发起下载';
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
