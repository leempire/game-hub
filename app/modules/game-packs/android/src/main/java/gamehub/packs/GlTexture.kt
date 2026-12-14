package gamehub.packs

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.nio.ByteBuffer
import java.nio.ByteOrder

// expo-gl 的本地图片解码器不支持 WebP。只在上传纹理时展开到 RGBA，不写第二份缓存。
// Android 的 ARGB_8888 在小端设备上按 R、G、B、A 存放。保留透明像素的原色。
internal fun decodeGlTexture(store: PackStore, name: String, width: Int, height: Int): ByteArray {
  require(width in 1..4096 && height in 1..4096 && width * height <= 4096 * 2048)
  val path = store.checkedWebp(name).absolutePath
  val options = BitmapFactory.Options().apply {
    inJustDecodeBounds = true
    inScaled = false
    inPreferredConfig = Bitmap.Config.ARGB_8888
    inPremultiplied = false
  }
  BitmapFactory.decodeFile(path, options)
  require(options.outWidth == width && options.outHeight == height && options.outMimeType == "image/webp")
  options.inJustDecodeBounds = false
  val bitmap = requireNotNull(BitmapFactory.decodeFile(path, options))
  try {
    require(bitmap.config == Bitmap.Config.ARGB_8888 && ByteOrder.nativeOrder() == ByteOrder.LITTLE_ENDIAN)
    require(bitmap.rowBytes == width * 4 && bitmap.height == height)
    val raw = ByteArray(width * height * 4)
    bitmap.copyPixelsToBuffer(ByteBuffer.wrap(raw))
    return raw
  } finally {
    bitmap.recycle()
  }
}
