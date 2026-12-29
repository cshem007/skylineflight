#!/bin/bash
# Used by .github/workflows/app-test.yml, on a running emulator.
P=io.github.cshem007.skyline
adb install public/app/skyline.apk || exit 1
adb logcat -c
adb shell am start -W -n $P/.MainActivity
for i in $(seq 1 24); do sleep 5; adb logcat -d -s SkylineUsb:I | grep -q "ways" && break; done
sleep 25
echo "--- app log"; adb logcat -d -s SkylineUsb:I SkylineWeb:I AndroidRuntime:E | tail -40
echo "--- webview"; adb shell dumpsys webviewupdate | grep -i "current" | head -2
adb shell input keyevent KEYCODE_BACK; sleep 2
echo "--- alive after one back:"; adb shell pidof $P || exit 1
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am start -n $P/.MainActivity; sleep 3; adb shell pidof $P || exit 1
if adb logcat -d -s AndroidRuntime:E | grep -q "$P"; then echo CRASHED; exit 1; fi
echo "APP OK"
