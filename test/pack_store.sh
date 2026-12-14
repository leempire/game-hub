#!/usr/bin/env bash
# 首次构建 Android 后可直接复用 Gradle 自带的编译器。
set -eu
cd "$(dirname "$0")/.."
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
files=(app/modules/game-packs/android/src/main/java/gamehub/packs/PackStore.kt test/PackStoreTest.kt)
if command -v kotlinc >/dev/null; then
  kotlinc "${files[@]}" -include-runtime -d "$temp/test.jar"
  java -jar "$temp/test.jar"
else
  lib="$(find "${GRADLE_USER_HOME:-$HOME/.gradle}/wrapper/dists" -path '*/lib/kotlin-compiler-embeddable-*.jar' | sort -V | tail -1)"
  if [ -z "$lib" ]; then echo "请先构建一次 Android 或安装 kotlinc" >&2; exit 1; fi
  lib="$(dirname "$lib")"
  kotlin="$(find "$lib" -maxdepth 1 -name 'kotlin-stdlib-[0-9]*.jar' | head -1)"
  java -cp "$lib/*" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$kotlin" \
    -d "$temp" "${files[@]}"
  java -cp "$temp:$kotlin" gamehub.packs.PackStoreTestKt
fi
