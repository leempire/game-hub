package gamehub.packs

import com.sun.net.httpserver.HttpServer
import java.net.InetAddress
import java.net.InetSocketAddress
import java.nio.file.Files
import java.security.MessageDigest
import java.util.concurrent.Executors

// 独立 JVM 验证 Android 下载器的真实字节、请求次数与中断恢复，不依赖设备或公网。
fun main() {
  val dir = Files.createTempDirectory("pack-store").toFile()
  val store = PackStore(dir)
  val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
  val bytes = ByteArray(330000) { (it % 83).toByte() }
  val hash = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
  val name = "$hash.png"
  val base = "http://localhost:${server.address.port}"
  val final = dir.resolve(name)
  val part = dir.resolve("$name.part")
  val ranges = mutableListOf<String?>()
  var mode = "normal"
  server.createContext("/media/game-packs/$name") { ex ->
    val range = ex.requestHeaders.getFirst("Range")
    ranges.add(range)
    val partial = range != null && mode != "ignore"
    val from = if (partial) range!!.removePrefix("bytes=").removeSuffix("-").toInt() else 0
    val length = bytes.size - from
    if (partial) ex.responseHeaders.add("Content-Range", "bytes $from-${bytes.size - 1}/${bytes.size}")
    ex.sendResponseHeaders(if (partial) 206 else 200, length.toLong())
    val body = if (mode == "bad") ByteArray(length) else bytes.copyOfRange(from, bytes.size)
    runCatching {
      ex.responseBody.use { it.write(body, 0, if (mode == "cut") 30000 else body.size) }
    }
    ex.close()
  }
  server.start()
  val pool = Executors.newFixedThreadPool(3)
  fun fetch() = store.fetch(base, name, bytes.size.toLong()) {}
  try {
    fun terrain(data: ByteArray): String {
      val buffer = java.io.ByteArrayOutputStream()
      java.util.zip.GZIPOutputStream(buffer).use { it.write(data) }
      val packed = buffer.toByteArray()
      val id = MessageDigest.getInstance("SHA-256").digest(packed).joinToString("") { "%02x".format(it) } + ".land"
      dir.resolve(id).writeBytes(packed)
      return id
    }
    val webp = "$hash.webp"
    val image = dir.resolve(webp)
    image.writeBytes(bytes)
    check(store.checkedWebp(webp) == image)
    check(runCatching { store.checkedWebp("../$webp") }.isFailure)
    check(runCatching { store.checkedWebp(name) }.isFailure)
    image.writeBytes(bytes.reversedArray())
    check(runCatching { store.checkedWebp(webp) }.isFailure)
    val hill = terrain("山河".toByteArray())
    check(store.terrain(hill) == "山河")
    check(runCatching { store.terrain("../$hill") }.isFailure)
    check(runCatching { store.terrain(terrain(ByteArray(2097153))) }.isFailure)
    dir.resolve(hill).appendBytes(bytes)
    check(runCatching { store.terrain(hill) }.isFailure)
    store.prune(setOf(name))
    check(!dir.resolve(hill).exists())
    val apk = "gamehub-update-121-arm64-v8a.apk"
    dir.resolve(apk).writeBytes(bytes)
    check(verifyCachedApk(dir, apk, hash))
    check(!verifyCachedApk(dir, apk, "0".repeat(64)))
    check(!verifyCachedApk(dir, "gamehub-update-121-armeabi-v7a.apk", hash))
    check(runCatching { verifyCachedApk(dir, "../$apk", hash) }.isFailure)
    check(runCatching { verifyCachedApk(dir, name, hash) }.isFailure)
    check(runCatching { verifyCachedApk(dir, apk, "../wrong") }.isFailure)
    dir.resolve(apk).delete()
    check(store.missing(listOf(name)) == listOf(name))
    check(store.installed().isEmpty())
    check(runCatching { store.remember("../unsafe") }.isFailure)
    mode = "cut"
    check(runCatching { fetch() }.isFailure)
    check(!final.exists() && part.length() == 30000L)
    mode = "normal"
    fetch()
    check(ranges.last() == "bytes=30000-")
    check(final.readBytes().contentEquals(bytes) && !part.exists())
    check(store.missing(listOf(name)).isEmpty())
    repeat(5) { fetch() }
    check(ranges.size == 2)
    final.writeBytes(ByteArray(bytes.size))
    check(store.missing(listOf(name)) == listOf(name))
    mode = "bad"
    check(runCatching { fetch() }.isFailure)
    check(!part.exists() && final.readBytes().contentEquals(ByteArray(bytes.size)))
    mode = "normal"
    part.writeBytes(ByteArray(135))
    fetch()
    check(ranges.takeLast(2) == listOf("bytes=135-", null))
    check(final.readBytes().contentEquals(bytes))
    check(final.delete())
    mode = "ignore"
    part.writeBytes(bytes.copyOf(190))
    val before = ranges.size
    val jobs = List(3) { pool.submit { fetch() } }
    jobs.forEach { it.get() }
    check(ranges.size == before + 1 && ranges.last() == "bytes=190-")
    check(final.readBytes().contentEquals(bytes))
    store.remember("isle_pack")
    store.remember("isle_pack")
    check(PackStore(dir).installed() == listOf("isle_pack"))
    val old = dir.resolve("a".repeat(64) + ".wav")
    old.writeBytes(bytes)
    store.prune(setOf(name))
    check(!old.exists() && final.isFile)
    listOf("../$name", "notahash.wav", "$hash.js", "$hash.exe").forEach {
      check(runCatching { store.fetch(base, it, 100) {} }.isFailure)
    }
    check(runCatching { store.remove("isle_pack", listOf(name, "../bad")) }.isFailure && final.isFile)
    check(runCatching { store.remove("../bad", listOf(name)) }.isFailure && final.isFile)
    check(store.installed() == listOf("isle_pack"))
    part.writeBytes(bytes.copyOf(64))
    store.remove("isle_pack", listOf(name))
    store.remove("isle_pack", listOf(name))
    check(!final.exists() && !part.exists() && store.installed().isEmpty())
    println("PackStore OK: remove, resume, reuse, corrupt, ignore range, concurrent, prune, names")
  } finally {
    server.stop(0)
    pool.shutdownNow()
    dir.deleteRecursively()
  }
}
