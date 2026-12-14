const { withAppBuildGradle } = require('expo/config-plugins');

// 保留日常开发的单个 APK。仅发布时启用，所有产物共用同一份编译与签名配置。
const splits = `
// @generated gamehub-abi
if (project.findProperty("gameHubApkSplits") == "true") {
    def targets = project.property("reactNativeArchitectures").split(",")*.trim()
    // 开启 splits 时部分依赖会把模拟器预编译库并入 universal 输出。
    (["arm64-v8a", "armeabi-v7a", "x86_64", "x86"] - targets).each { arch ->
        android.packagingOptions.jniLibs.excludes += ["**/" + arch + "/*.so"]
    }
    // RN 为重复库设置跨架构 pickFirsts。AGP 的 pickFirsts 优先于 excludes，
    // 将这些匹配式限定到已编译的架构，避免在通用包中重新带回其余架构。
    androidComponents.onVariants(androidComponents.selector().withBuildType("release")) { variant ->
        def runtime = ["fbjni", "reactnative", "jsi", "c++_shared", "hermesvm", "hermestooling"]
        variant.packaging.jniLibs.pickFirsts.set(targets.collectMany { arch ->
            runtime.collect { lib -> "**/" + arch + "/lib" + lib + ".so" }
        })
    }
    android.splits.abi {
        reset()
        enable true
        include(*targets)
        universalApk true
    }
}
`;

module.exports = function withGameHubApks(config) {
  return withAppBuildGradle(config, mod => {
    if (mod.modResults.language !== 'groovy') throw new Error('无法配置 Android 分架构安装包');
    if (!mod.modResults.contents.includes('// @generated gamehub-abi')) mod.modResults.contents += splits;
    return mod;
  });
};
