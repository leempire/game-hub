package gamehub.packs

import android.content.ContentValues
import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File

// 不查询相册。只接收 GLView 在应用缓存内刚生成的 JPEG，只写本次新建的媒体条目。
internal fun savePhoto(context: Context, uri: String, filename: String) {
  require(Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
  val location = Uri.parse(uri)
  require(location.scheme == "file" && location.authority.isNullOrEmpty())
  val file = File(requireNotNull(location.path)).canonicalFile
  require(file.parentFile == File(context.cacheDir, "GLView").canonicalFile)
  require(file.extension == "jpeg" && file.length() in 1L..(12L * 1024 * 1024))
  require(Regex("""Wuling-[0-9]{10,16}-[0-9]{1,16}\.jpg""").matches(filename))
  val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
  BitmapFactory.decodeFile(file.path, bounds)
  require(bounds.outMimeType == "image/jpeg" && bounds.outWidth in 1..1920 && bounds.outHeight in 1..1920)

  val resolver = context.contentResolver
  val row = ContentValues().apply {
    put(MediaStore.Images.Media.DISPLAY_NAME, filename)
    put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
    put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/GameHub")
    put(MediaStore.Images.Media.IS_PENDING, 1)
  }
  val album = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
  val item = checkNotNull(resolver.insert(album, row))
  try {
    checkNotNull(resolver.openOutputStream(item, "w")).use { out ->
      file.inputStream().use { input -> check(input.copyTo(out) == file.length()) }
    }
    val ready = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
    check(resolver.update(item, ready, null, null) == 1)
  } catch (failure: Exception) {
    runCatching { resolver.delete(item, null, null) }
    throw failure
  }
}
