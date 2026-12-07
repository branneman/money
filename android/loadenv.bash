# Puts this repository's own JDK and Android SDK first, for this shell. Source it, after
# android/toolchain.sh has fetched them:
#
#   . android/loadenv.bash

_money_android_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

case "$(uname -s)-$(uname -m)" in
  Darwin-x86_64) _money_platform=darwin-x64 ;;
  Linux-x86_64) _money_platform=linux-x64 ;;
  *) _money_platform="" ;;
esac

if [ -z "$_money_platform" ]; then
  echo "loadenv: no pinned toolchain for $(uname -s) $(uname -m)" >&2
elif [ ! -d "$_money_android_dir/.toolchain/$_money_platform/jdk" ]; then
  echo "loadenv: run android/toolchain.sh first (run it, don't source it), then source this again" >&2
else
  export JAVA_HOME="$_money_android_dir/.toolchain/$_money_platform/jdk"
  export ANDROID_HOME="$_money_android_dir/.toolchain/$_money_platform/sdk"
  # Gradle's own home too: its caches, the wrapper's distribution, and no settings from
  # ~/.gradle, whose org.gradle.java.home would otherwise override JAVA_HOME.
  export GRADLE_USER_HOME="$_money_android_dir/.toolchain/$_money_platform/gradle"
  export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
fi

unset _money_android_dir _money_platform
