#!/bin/sh
# This repository's own JDK and Android SDK, in android/.toolchain/<platform>/, at the
# versions and SHA-256 sums below. It also points android/local.properties at that SDK.
#
#   android/toolchain.sh
#   . android/loadenv.bash
#
# It fetches only what is missing, so a second run downloads nothing, and it installs
# nothing outside android/.toolchain/. The SDK's packages are fetched straight from Google's
# repository rather than through sdkmanager: since the command-line tools 24.0, sdkmanager
# hands over to the "Android CLI", which downloads itself into ~/.android, unpinned, and
# sends usage metrics. To move to a newer version of anything here, change its URL and its
# SHA-256 together, check the file against what its publisher lists, and run this again.

# Run it; never source it. Sourced, $0 is the shell rather than this file, so it would
# install into the current directory, and its set -e and exit would close that shell.
if { [ -n "${BASH_SOURCE:-}" ] && [ "${BASH_SOURCE:-}" != "$0" ]; } ||
  case "${ZSH_EVAL_CONTEXT:-}" in *:file*) true ;; *) false ;; esac; then
  echo "toolchain: run android/toolchain.sh, don't source it (only loadenv.bash is sourced)" >&2
  return 1
fi

set -eu

ANDROID_DIR=$(cd "$(dirname "$0")" && pwd)

# Temurin 21, from https://api.adoptium.net/v3/assets/latest/21/hotspot
JDK_VERSION="21.0.13.1+2"
JDK_URL_DARWIN_X64="https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_mac_hotspot_21.0.13.1_2.tar.gz"
JDK_SHA256_DARWIN_X64="1b5eff1741bb83d32e2e19aade71452bb42e40f047c01d3e178d438304c9a26d"
JDK_URL_LINUX_X64="https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_linux_hotspot_21.0.13.1_2.tar.gz"
JDK_SHA256_LINUX_X64="bb8a93f9ae6e7a693b2b721e85dbeff26ae1a77447985a8d7afcdd9c7cf6222e"

# The SDK's packages, from https://dl.google.com/android/repository/repository2-3.xml, which
# lists each archive's SHA-1. The SHA-256 here were computed from files whose SHA-1 matched.
REPOSITORY="https://dl.google.com/android/repository"
PLATFORM_TOOLS_VERSION="37.0.3"
PLATFORM_TOOLS_URL_DARWIN_X64="$REPOSITORY/platform-tools_r37.0.3-darwin.zip"
PLATFORM_TOOLS_SHA256_DARWIN_X64="df21339b9371fef9b19264404338dc686f59a88a1dce634b963da344909001d6"
PLATFORM_TOOLS_URL_LINUX_X64="$REPOSITORY/platform-tools_r37.0.3-linux.zip"
PLATFORM_TOOLS_SHA256_LINUX_X64="214548146cadb2ca3508143d8a1d4be4c59de5bb837253e3ede89ed74cf450d1"
# The build-tools the Android Gradle Plugin asks for; a build names the version it misses.
BUILD_TOOLS_VERSION="36.0.0"
BUILD_TOOLS_URL_DARWIN_X64="$REPOSITORY/build-tools_r36_macosx.zip"
BUILD_TOOLS_SHA256_DARWIN_X64="04e7f3a72044de4926fa038fa0e251a37bba1e1c3fb8beab6f8401bfd9eb4bf3"
BUILD_TOOLS_URL_LINUX_X64="$REPOSITORY/build-tools_r36_linux.zip"
BUILD_TOOLS_SHA256_LINUX_X64="5d9ac77fb6ff43d9da518a337b4fcf8f9097113df531d99ccefe80ef7ce8250b"
# The platform compileSdk names: Android 17, API 37.
PLATFORM_DIR="android-37.0"
PLATFORM_VERSION="37.0 r02"
PLATFORM_URL="$REPOSITORY/platform-37.0_r02.zip"
PLATFORM_SHA256="840b23e827f96e64aea4c89a1194aac3dc5f6bad37edb231c5c795d890330e8d"

fail() {
  echo "toolchain: $*" >&2
  exit 1
}

case "$(uname -s)-$(uname -m)" in
  Darwin-x86_64)
    PLATFORM=darwin-x64
    JDK_URL=$JDK_URL_DARWIN_X64 JDK_SHA256=$JDK_SHA256_DARWIN_X64
    PLATFORM_TOOLS_URL=$PLATFORM_TOOLS_URL_DARWIN_X64 PLATFORM_TOOLS_SHA256=$PLATFORM_TOOLS_SHA256_DARWIN_X64
    BUILD_TOOLS_URL=$BUILD_TOOLS_URL_DARWIN_X64 BUILD_TOOLS_SHA256=$BUILD_TOOLS_SHA256_DARWIN_X64
    ;;
  Linux-x86_64)
    PLATFORM=linux-x64
    JDK_URL=$JDK_URL_LINUX_X64 JDK_SHA256=$JDK_SHA256_LINUX_X64
    PLATFORM_TOOLS_URL=$PLATFORM_TOOLS_URL_LINUX_X64 PLATFORM_TOOLS_SHA256=$PLATFORM_TOOLS_SHA256_LINUX_X64
    BUILD_TOOLS_URL=$BUILD_TOOLS_URL_LINUX_X64 BUILD_TOOLS_SHA256=$BUILD_TOOLS_SHA256_LINUX_X64
    ;;
  *) fail "no pinned JDK or SDK for $(uname -s) $(uname -m); add one to android/toolchain.sh" ;;
esac

TOOLCHAIN="$ANDROID_DIR/.toolchain/$PLATFORM"
JDK="$TOOLCHAIN/jdk"
SDK="$TOOLCHAIN/sdk"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# install <directory> <version> <url> <sha256>: downloads the archive, refuses it unless its
# SHA-256 is the pinned one, and puts the one directory it holds at <directory>. A marker
# with the version is written last, so an install that was interrupted is redone, not
# trusted, and one already at <version> is left alone.
install() {
  dest=$1 version=$2 url=$3 sha256=$4
  if [ -f "$dest/.toolchain-version" ] && [ "$(cat "$dest/.toolchain-version")" = "$version" ]; then
    return
  fi
  name=$(basename "$url")
  echo "toolchain: downloading $name" >&2
  rm -rf "$WORK/unpacked" && mkdir "$WORK/unpacked"
  curl -fsSL --retry 3 -o "$WORK/$name" "$url"
  actual=$(sha256_of "$WORK/$name")
  [ "$actual" = "$sha256" ] || fail "$name has SHA-256 $actual, not the pinned $sha256; nothing was installed"
  case "$name" in
    *.tar.gz) tar -xzf "$WORK/$name" -C "$WORK/unpacked" ;;
    *.zip) unzip -q "$WORK/$name" -d "$WORK/unpacked" ;;
    *) fail "$name is neither a .tar.gz nor a .zip" ;;
  esac
  rm "$WORK/$name"
  [ "$(ls "$WORK/unpacked" | wc -l)" -eq 1 ] || fail "$name does not hold exactly one directory"
  top="$WORK/unpacked/$(ls "$WORK/unpacked")"
  # A macOS JDK is a bundle; JAVA_HOME is its Contents/Home, which stands on its own.
  [ -d "$top/Contents/Home" ] && top="$top/Contents/Home"
  rm -rf "$dest"
  mkdir -p "$(dirname "$dest")"
  mv "$top" "$dest"
  echo "$version" >"$dest/.toolchain-version"
}

install "$JDK" "$JDK_VERSION" "$JDK_URL" "$JDK_SHA256"
[ -x "$JDK/bin/java" ] || fail "the JDK has no bin/java"
install "$SDK/platform-tools" "$PLATFORM_TOOLS_VERSION" "$PLATFORM_TOOLS_URL" "$PLATFORM_TOOLS_SHA256"
install "$SDK/platforms/$PLATFORM_DIR" "$PLATFORM_VERSION" "$PLATFORM_URL" "$PLATFORM_SHA256"
# The platform's archive has no package.xml, which sdkmanager writes from Google's repository
# index, and without which the Android Gradle Plugin does not see an API 37.0 platform. This
# is that file, from the index's entry for platforms;android-37.0, with what a local package
# leaves out (the archive and its channel).
cat >"$SDK/platforms/$PLATFORM_DIR/package.xml" <<'EOF'
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ns2:repository xmlns:ns2="http://schemas.android.com/repository/android/common/02" xmlns:ns3="http://schemas.android.com/sdk/android/repo/repository2/03"><localPackage path="platforms;android-37.0" obsolete="false"><type-details xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="ns3:platformDetailsType"><api-level>37.0</api-level><codename></codename><extension-level>22</extension-level><base-extension>true</base-extension><layoutlib api="15"/></type-details><revision><major>2</major></revision><display-name>Android SDK Platform 37.0</display-name></localPackage></ns2:repository>
EOF
install "$SDK/build-tools/$BUILD_TOOLS_VERSION" "$BUILD_TOOLS_VERSION" "$BUILD_TOOLS_URL" "$BUILD_TOOLS_SHA256"

# The other two archives have only the older source.properties. The Android Gradle Plugin
# would write their package.xml itself on its first build, printing a progress bar into the
# build's output, which in CI is every build. These are what it writes.
write_generic_package_xml() { # <dir> <path> <version X.Y.Z> <display name>
  major=${3%%.*}
  rest=${3#*.}
  cat >"$1/package.xml" <<EOF
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ns2:repository xmlns:ns2="http://schemas.android.com/repository/android/common/02" xmlns:ns5="http://schemas.android.com/repository/android/generic/02"><localPackage path="$2" obsolete="false"><type-details xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="ns5:genericDetailsType"/><revision><major>$major</major><minor>${rest%%.*}</minor><micro>${rest#*.}</micro></revision><display-name>$4</display-name></localPackage></ns2:repository>
EOF
}
write_generic_package_xml "$SDK/platform-tools" "platform-tools" "$PLATFORM_TOOLS_VERSION" \
  "Android SDK Platform-Tools $PLATFORM_TOOLS_VERSION"
write_generic_package_xml "$SDK/build-tools/$BUILD_TOOLS_VERSION" "build-tools;$BUILD_TOOLS_VERSION" \
  "$BUILD_TOOLS_VERSION" "Android SDK Build-Tools ${BUILD_TOOLS_VERSION%%.*}"

# The Gradle wrapper's jar runs before anything else in a build, so it is checked here, by
# the SHA-256 Gradle publishes at services.gradle.org/distributions/gradle-<v>-wrapper.jar.sha256.
# The distribution it downloads is checked by distributionSha256Sum in its properties.
WRAPPER_JAR_SHA256="621008afc4f5d59357fcf06ffa644dd5aade5e091bdc363742710445f73cdaf8"
actual=$(sha256_of "$ANDROID_DIR/gradle/wrapper/gradle-wrapper.jar")
[ "$actual" = "$WRAPPER_JAR_SHA256" ] ||
  fail "gradle/wrapper/gradle-wrapper.jar has SHA-256 $actual, not the pinned $WRAPPER_JAR_SHA256. If the wrapper was upgraded on purpose, check the jar against services.gradle.org and pin the new sum here"

echo "sdk.dir=$SDK" >"$ANDROID_DIR/local.properties"
echo "toolchain: JDK $JDK_VERSION and the SDK are in android/.toolchain/$PLATFORM" >&2
