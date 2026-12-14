package gamehub.audio

import android.net.Uri
import java.io.File
import android.media.AudioAttributes
import android.media.SoundPool
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 只接收 APK 的短样本名或自有资源目录内已校验的声音。播放请求可先于异步解码完成，离开场景会同时取消待播请求。
class SceneSoundModule : Module() {
  private class Clip(val id: Int) {
    var stream = 0
    var volume = 0f
    var rate = 1f
    var pending = false
    var loop = false
    var loaded = false
  }

  private val lock = Any()
  private val clips = mutableMapOf<Int, Clip>()
  private val local = Regex("assets_(ridge|wild|harvest)_[a-z0-9_]+")
  private val packed = Regex("[a-f0-9]{64}\\.(mp3|wav)")
  private var pool: SoundPool? = null
  private var foreground = true

  private fun newPool(): SoundPool {
    val usage = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_GAME)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    val sounds = SoundPool.Builder().setMaxStreams(12).setAudioAttributes(usage).build()
    sounds.setOnLoadCompleteListener { source, id, status ->
      synchronized(lock) {
        val clip = clips[id]
        if (source === pool && clip != null && status == 0) {
          clip.loaded = true
          if (clip.pending) start(clip)
        }
      }
    }
    return sounds
  }

  private fun start(clip: Clip) {
    val sounds = pool ?: return
    clip.pending = foreground
    if (!foreground || !clip.loaded) return
    clip.pending = false
    if (clip.stream != 0) sounds.stop(clip.stream)
    clip.stream = sounds.play(clip.id, clip.volume, clip.volume, if (clip.loop) 2 else 1,
      if (clip.loop) -1 else 0, clip.rate)
  }

  private fun stop(clip: Clip) {
    clip.pending = false
    if (clip.stream != 0) pool?.stop(clip.stream)
    clip.stream = 0
  }

  private fun dispose() {
    val sounds = pool
    pool = null
    clips.clear()
    sounds?.setOnLoadCompleteListener(null)
    sounds?.release()
  }

  override fun definition() = ModuleDefinition {
    Name("GameHubSceneSound")
    Function("load") { name: String ->
      val ctx = appContext.reactContext ?: return@Function 0
      val raw = if (local.matches(name)) ctx.resources.getIdentifier(name, "raw", ctx.packageName) else 0
      val file = if (name.startsWith("file:///")) Uri.parse(name).lastPathSegment?.let {
        if (packed.matches(it)) File(ctx.noBackupFilesDir, "game-packs/$it") else null
      } else null
      if (raw == 0 && (file == null || name != Uri.fromFile(file).toString() || !file.isFile)) return@Function 0
      synchronized(lock) {
        val sounds = pool ?: newPool().also { pool = it }
        val id = if (file == null) sounds.load(ctx, raw, 1) else sounds.load(file.path, 1)
        if (id != 0) clips[id] = Clip(id)
        else if (clips.isEmpty()) dispose()
        id
      }
    }
    Function("play") { id: Int, repeat: Boolean ->
      synchronized(lock) {
        clips[id]?.let { it.loop = repeat; start(it) }
      }
    }
    Function("change") { id: Int, gain: Double, speed: Double ->
      synchronized(lock) {
        clips[id]?.let {
          it.volume = gain.toFloat().coerceIn(0f, 1f)
          it.rate = speed.toFloat().coerceIn(0.5f, 2f)
          if (it.stream != 0) {
            pool?.setVolume(it.stream, it.volume, it.volume)
            pool?.setRate(it.stream, it.rate)
          }
        }
      }
    }
    Function("stop") { id: Int ->
      synchronized(lock) { clips[id]?.let { stop(it) } }
    }
    Function("free") { id: Int ->
      synchronized(lock) {
        clips.remove(id)?.let { stop(it) }
        if (clips.isEmpty()) dispose() else pool?.unload(id)
        Unit
      }
    }
    OnActivityEntersBackground {
      synchronized(lock) {
        foreground = false
        clips.values.forEach { stop(it) }
      }
    }
    OnActivityEntersForeground { synchronized(lock) { foreground = true } }
    OnDestroy { synchronized(lock) { dispose() } }
  }
}
