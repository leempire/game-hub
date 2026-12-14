package gamehub.packs

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.GZIPInputStream
import java.io.ByteArrayOutputStream

private fun valid(f: File, name: String): Boolean {
  if (!f.isFile) return false
  val sha = MessageDigest.getInstance("SHA-256")
  val buffer = ByteArray(64 * 1024)
  f.inputStream().use { input ->
    while (true) {
      val count = input.read(buffer)
      if (count < 0) break
      sha.update(buffer, 0, count)
    }
  }
  val raw = sha.digest()
  return raw.indices.all { (raw[it].toInt() and 255) == name.substring(it * 2, it * 2 + 2).toInt(16) }
}

// 只在本应用的缓存目录核对版本安装包。媒体目录独立，不接收路径。
internal fun verifyCachedApk(cache: File, filename: String, sha256: String): Boolean {
  require(Regex("gamehub-update-[0-9]+(-(arm64-v8a|armeabi-v7a|universal))?[.]apk").matches(filename))
  require(Regex("[0-9a-f]{64}").matches(sha256))
  return valid(File(cache, filename), sha256)
}

/** 只接收安装包中列出的媒体文件。按内容寻址，版本号和玩家 ID 不参与路径。 */
internal class PackStore(val dir: File) {
  private val fileName = Regex("[0-9a-f]{64}\\.(png|jpg|webp|wav|mp3|land)")

  private val receipt = Regex("installed-([a-z][a-z0-9_]{0,63})")

  private fun marker(game: String): File {
    val name = "installed-$game"
    require(receipt.matches(name))
    return File(dir, name)
  }

  // 零字节标记和资源同寿命。只记游戏编号，不随账号备份到另一台设备。
  @Synchronized
  fun installed(): List<String> = dir.listFiles().orEmpty().mapNotNull {
    if (it.isFile) receipt.matchEntire(it.name)?.groupValues?.get(1) else null
  }

  @Synchronized
  fun remember(game: String) {
    val f = marker(game)
    if (!dir.isDirectory && !dir.mkdirs()) throw IOException("PACK_STORAGE")
    if (!f.isFile && !f.createNewFile()) throw IOException("PACK_STORAGE")
  }

  private fun file(name: String): File {
    require(fileName.matches(name))
    return File(dir, name)
  }

  @Synchronized
  fun checkedWebp(name: String): File {
    val image = file(name)
    require(name.endsWith(".webp") && valid(image, name))
    return image
  }

  // 只有校验成功的 .land 能解压。限制解压后大小，分块读并检查压缩流尾部。
  @Synchronized
  fun terrain(name: String): String {
    val input = file(name)
    require(name.endsWith(".land") && valid(input, name))
    val out = ByteArrayOutputStream()
    input.inputStream().use { raw ->
      GZIPInputStream(raw).use { gz ->
        val buffer = ByteArray(32768)
        while (true) {
          val n = gz.read(buffer)
          if (n < 0) break
          require(out.size() + n <= 2 * 1024 * 1024)
          out.write(buffer, 0, n)
        }
      }
    }
    return out.toString("UTF-8")
  }

  @Synchronized
  fun missing(names: List<String>) = names.filter { !valid(file(it), it) }

  // 删新版清单已不再引用的对象，共用的对象只需任意一款仍在使用就保留。
  @Synchronized
  fun prune(keep: Set<String>) {
    if (keep.isEmpty() || !keep.all(fileName::matches)) return
    dir.listFiles()?.forEach {
      val key = it.name.removeSuffix(".part")
      if (fileName.matches(key) && key !in keep) it.delete()
    }
  }

  @Synchronized
  fun remove(game: String, names: List<String>) {
    // 全部路径通过校验后才开始删除。先撤销标记，避免又被放进更新队列。
    val targets = names.map(::file)
    val all = listOf(marker(game)) + targets + targets.map { it.resolveSibling(it.name + ".part") }
    all.forEach { f ->
      if (f.exists() && !f.delete()) throw IOException("PACK_STORAGE")
    }
  }

  /** 同一进程的多个入口串行写入，不会同时改同一个临时文件。 */
  @Synchronized
  fun fetch(base: String, name: String, size: Long, progress: (Long) -> Unit) {
    val target = file(name)
    require(size in 1..(128L * 1024 * 1024))
    if (valid(target, name)) return
    if (!dir.isDirectory && !dir.mkdirs()) throw IOException("PACK_STORAGE")
    val part = file(name).resolveSibling(name + ".part")
    if (part.length() > size) part.delete()
    if (dir.usableSpace < size - part.length() + 512 * 1024) throw IOException("PACK_SPACE")
    val url = URL(base.trimEnd('/') + "/media/game-packs/" + name)
    require(url.protocol in setOf("https", "http") && url.userInfo == null)
    val resumed = part.length() > 0
    if (part.length() < size) transfer(url, part, size, progress)
    if (!valid(part, name)) {
      // 上次中断的前缀如果已损坏，自动完整重取一次。
      part.delete()
      if (resumed) transfer(url, part, size, progress)
      if (!resumed || !valid(part, name)) {
        part.delete()
        throw IOException("PACK_DIGEST")
      }
    }
    if (!part.renameTo(target)) throw IOException("PACK_STORAGE")
  }

  private fun transfer(url: URL, part: File, size: Long, progress: (Long) -> Unit) {
    val offset = part.length()
    val connection = url.openConnection() as HttpURLConnection
    try {
      connection.connectTimeout = 12000
      connection.readTimeout = 18000
      connection.instanceFollowRedirects = false
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (offset > 0) connection.setRequestProperty("Range", "bytes=$offset-")
      val partial = when (connection.responseCode) {
        200 -> false
        206 -> {
          if (connection.getHeaderField("Content-Range") != "bytes $offset-${size - 1}/$size") {
            part.delete()
            throw IOException("PACK_RANGE")
          }
          true
        }
        else -> throw IOException("PACK_HTTP_${connection.responseCode}")
      }
      var bytes = if (partial) offset else 0
      var sent = bytes
      val chunk = ByteArray(64 * 1024)
      connection.inputStream.use { input ->
        FileOutputStream(part, partial).use { output ->
          while (true) {
            val n = input.read(chunk)
            if (n < 0) break
            if (bytes + n > size) throw IOException("PACK_LENGTH")
            output.write(chunk, 0, n)
            bytes += n
            if (bytes - sent >= 96 * 1024) {
              progress(bytes)
              sent = bytes
            }
          }
          output.fd.sync()
        }
      }
      if (bytes != size) throw IOException("PACK_LENGTH")
    } finally {
      connection.disconnect()
    }
  }
}
