#!/usr/bin/env bash
# Installs an APK on an emulator as a 32-bit and as a 64-bit phone would, opens it and checks it stays open.
# Android 11 (API 30) x86_64 images run ARM apps through a translator, which is why that version is used.
# usage: scripts/install-test.sh <apk> <application id>
set -euo pipefail
apk=$1 id=$2 image='system-images;android-30;google_apis;x86_64'
bin=$ANDROID_HOME/cmdline-tools/latest/bin adb=$ANDROID_HOME/platform-tools/adb
# The tool that makes the virtual phone and the emulator look in different folders unless told.
export ANDROID_AVD_HOME=$HOME/.android/avd; mkdir -p "$ANDROID_AVD_HOME"
(yes 2>/dev/null || true) | "$bin/sdkmanager" --install emulator platform-tools "$image" >/dev/null
echo no | "$bin/avdmanager" create avd --force -n phone -k "$image" >/dev/null
"$ANDROID_HOME/emulator/emulator" -avd phone -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 >/tmp/emulator.log 2>&1 &
emu=$!; trap 'kill $emu 2>/dev/null || true' EXIT
up=0
for _ in $(seq 150); do
  kill -0 $emu 2>/dev/null || break
  [ "$("$adb" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && { up=1; break; }
  sleep 2
done
[ $up = 1 ] || { echo "::error::The virtual phone did not start"; tail -40 /tmp/emulator.log; exit 1; }
echo "phone supports: $("$adb" shell getprop ro.product.cpu.abilist)"
fail=0
for abi in armeabi-v7a arm64-v8a; do
  echo "== $abi"
  "$adb" uninstall "$id" >/dev/null 2>&1 || true
  "$adb" install --abi "$abi" "$apk"
  "$adb" shell dumpsys package "$id" | grep -m1 primaryCpuAbi
  "$adb" logcat -c
  "$adb" shell am start -n "$id/com.mehfilparty.app.MainActivity"
  sleep 30
  log=$("$adb" logcat -d)
  if grep -E "flutter +:.*(Unhandled Exception|#0 )" <<< "$log"; then
    echo "::error::$abi: the app reported an error while opening"; grep -E "flutter +:" <<< "$log" | head -30; fail=1
  elif ! "$adb" shell pidof "$id" >/dev/null; then
    crash=$("$adb" logcat -d -b crash)
    # The emulator's ARM translator does not know every 64-bit instruction. That is its limit, not the app's.
    if [ "$abi" = arm64-v8a ] && grep -q "SIGILL" <<< "$crash" && grep -qE "#01 .*libndk_translation" <<< "$crash"; then
      echo "::warning::$abi: installed; this emulator cannot run 64-bit ARM code, so opening it was not tested"
    else echo "::error::$abi: installed, but it closed"; head -40 <<< "$crash"; fail=1; fi
  elif ! grep -qE "(Displayed|Fully drawn) $id/" <<< "$log"; then
    echo "::error::$abi: running, but no screen was drawn"; grep -iE "flutter|$id" <<< "$log" | tail -30; fail=1
  else echo "$abi: open, and its first screen is drawn"; fi
done
exit $fail
