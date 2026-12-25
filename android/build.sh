#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-"$HOME/Library/Android/sdk"}}
tools="$sdk/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}"
platform="$sdk/platforms/android-34/android.jar"
keystore=${ANDROID_DEBUG_KEYSTORE:-"$HOME/.android/debug.keystore"}
if [[ ! -e "$keystore" ]]; then
  mkdir -p "$(dirname "$keystore")"
  keytool -genkeypair -keystore "$keystore" -alias androiddebugkey -storepass android \
    -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
fi
work=$(mktemp -d "$PWD/build/.apk.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/assets"
cp build/www/index.html "$work/assets/"
"$tools/aapt2" compile --dir android/res -o "$work/resources.zip"
"$tools/aapt2" link -o "$work/base.apk" -I "$platform" --manifest android/AndroidManifest.xml \
    -A "$work/assets" "$work/resources.zip"
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$work/classes" android/src/io/pinpilot/app/*.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$tools/d8" --min-api 26 --lib "$platform" --output "$work/dex" "$work/classes.jar"
zip -q -j "$work/base.apk" "$work/dex/classes.dex"
"$tools/zipalign" -f -p 4 "$work/base.apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias androiddebugkey \
  --ks-pass pass:android --key-pass pass:android --out "$work/pinpilot.apk" "$work/aligned.apk"
"$tools/apksigner" verify "$work/pinpilot.apk"
mv "$work/pinpilot.apk" build/PinPilot-debug.apk
echo "$PWD/build/PinPilot-debug.apk"
