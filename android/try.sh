#!/bin/bash
# Used by .github/workflows/app-test.yml, on a running emulator. It uses the live site, so first wait until this very app is published there.
P=io.github.cshem007.skyline
for i in $(seq 1 30); do curl -fsS https://cshem007.github.io/skylineflight/app/skyline.apk -o /tmp/live.apk && cmp -s /tmp/live.apk public/app/skyline.apk && break; sleep 10; done
cmp /tmp/live.apk public/app/skyline.apk || exit 1
adb install public/app/skyline.apk || exit 1
# first without internet: the app must say so, and go on by itself when the internet is back
adb shell svc wifi disable; adb shell svc data disable; sleep 4
adb logcat -c
adb shell am start -W -n $P/.MainActivity
sleep 6; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; echo "--- without internet: $(adb shell cat /sdcard/u.xml | grep -oE 'No internet[^"]*|too old' | head -1)"
adb shell svc wifi enable; adb shell svc data enable
# what a person would see: the home screen, or on an old system the advice to update
seen=""
for i in $(seq 1 20); do sleep 6; adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; seen=$(adb shell cat /sdcard/u.xml | grep -o 'text="[^"]\+"' | tr '\n' ' '); echo "$seen" | grep -qE "First flight|too old" && break; done
echo "--- on screen: $seen"
echo "--- app log"; adb logcat -d -s SkylineUsb:I SkylineWeb:I AndroidRuntime:E | tail -20
echo "--- webview"; adb shell dumpsys webviewupdate | grep -i "current" | head -2
adb shell input keyevent KEYCODE_BACK; sleep 2
echo "--- alive after one back:"; adb shell pidof $P || exit 1
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell am start -n $P/.MainActivity; sleep 3; adb shell pidof $P || exit 1
if adb logcat -d -s AndroidRuntime:E | grep -q "$P"; then echo CRASHED; exit 1; fi
echo "$seen" | grep -qE "First flight|too old" || { echo "NO HOME SCREEN"; exit 1; }
echo "$seen" | grep -q "too old" || adb logcat -d -s SkylineUsb:I | grep -q "ways" || { echo "NO USB BRIDGE"; exit 1; }
echo "APP OK"
