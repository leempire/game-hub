package gamehub.packs

import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class GamePacksModule : Module() {
  private val store by lazy {
    val context = requireNotNull(appContext.reactContext)
    PackStore(File(context.noBackupFilesDir, "game-packs"))
  }

  override fun definition() = ModuleDefinition {
    Name("GameHubPacks")
    Events("progress")
    Constant("root") { Uri.fromFile(store.dir).toString() }
    Constant("deviceAbi") { Build.SUPPORTED_ABIS.firstOrNull() ?: "" }
    AsyncFunction("verifyApk") { filename: String, sha256: String ->
      val cache = requireNotNull(appContext.reactContext).cacheDir
      verifyCachedApk(cache, filename, sha256)
    }
    AsyncFunction("savePhoto") { uri: String, filename: String ->
      savePhoto(requireNotNull(appContext.reactContext), uri, filename)
    }
    AsyncFunction("glTexture") { name: String, width: Int, height: Int ->
      decodeGlTexture(store, name, width, height)
    }
    AsyncFunction("terrain") { name: String -> store.terrain(name) }
    AsyncFunction("missing") { files: List<String> -> store.missing(files) }
    AsyncFunction("installed") { store.installed() }
    AsyncFunction("remember") { game: String -> store.remember(game) }
    AsyncFunction("remove") { game: String, files: List<String> -> store.remove(game, files) }
    AsyncFunction("prune") { files: List<String> -> store.prune(files.toSet()) }
    AsyncFunction("fetch") { base: String, name: String, size: Int ->
      store.fetch(base, name, size.toLong()) { bytes ->
        sendEvent("progress", mapOf("file" to name, "bytes" to bytes.toDouble()))
      }
    }
  }
}
