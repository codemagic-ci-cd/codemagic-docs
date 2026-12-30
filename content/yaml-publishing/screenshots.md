---
title: App Store and Google Play screenshots
description: Capture store screenshots automatically with Maestro or e2e on Codemagic
weight: 3
---

Both stores ask for screenshots, and they go out of date every time your interface changes. This guide adds Codemagic workflows that open your app, walk through it and save a screenshot of each screen in sizes the stores accept.

The examples use [Maestro](../integrations/maestro-integration/), a free and open source UI testing tool, and the Flutter app from [codemagic-e2e-flutter-sample](https://github.com/codemagic-ci-cd/codemagic-e2e-flutter-sample). The same approach works for any app that builds for the iOS Simulator and the Android emulator: replace the Flutter build commands and app paths with your own.

## Which sizes you need

| Store | Device | Size used here |
|---|---|---|
| App Store | iPhone 17 Pro simulator | 1206 × 2622 |
| App Store | iPad Pro 13-inch simulator (only if your app supports iPad) | 2064 × 2752 |
| Google Play | Phone | 1080 × 1920 |
| Google Play | 10-inch tablet | 1440 × 2560 |

Check the current rules before you rely on these: [Apple](https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/), [Google Play](https://support.google.com/googleplay/android-developer/answer/9866151).

## Choosing a capture tool

| Tool | Good choice when | Keep in mind |
|---|---|---|
| **Maestro** (used below) | You want one short YAML file for both platforms | Free CLI, no code needed |
| [e2e](#using-e2e-instead) | You already test with e2e | Needs a small helper to save full-size images |
| fastlane [`snapshot`](https://docs.fastlane.tools/actions/snapshot/) and [`screengrab`](https://docs.fastlane.tools/actions/screengrab/) | Native apps that already have XCUITest or Espresso tests | You write and maintain separate UI tests for iOS and Android |
| [Detox](../yaml-testing/detox-testing/) `device.takeScreenshot()` | React Native apps already tested with Detox | |
| [Flutter golden tests](../knowledge-codemagic/flutter-screenshots-stores/) | Flutter apps that want decorated images without a device | Renders widgets, not the running app |

## Create screenshots with Maestro

### 1. Write the flow

Add `.maestro/screenshots.yaml` to your repository. Each `takeScreenshot` saves one image. Replace the steps with a path through your own app.

{{< highlight yaml "style=paraiso-dark">}}
appId: io.codemagic.samples.beanline # your bundle id / application id
---
- launchApp:
    clearState: true
- assertVisible:
    id: "send-code"
- takeScreenshot: 01-sign-in
- tapOn:
    id: "email"
- inputText: "ada@example.test"
- tapOn:
    id: "send-code"
- tapOn:
    id: "code"
- inputText: "424242"
- tapOn:
    id: "verify"
- assertVisible:
    id: "welcome"
- tapOn:
    id: "add-espresso"
- tapOn:
    id: "add-flat-white"
- takeScreenshot: 02-menu
- tapOn:
    id: "cart-button"
- assertVisible:
    id: "cart-total"
- takeScreenshot: 03-cart
- tapOn:
    id: "place-order"
- assertVisible:
    id: "order-confirmation"
- takeScreenshot: 04-confirmation
{{< /highlight >}}

The `id` values are accessibility identifiers. In Flutter, set them with a `Semantics` widget's `identifier`.

Use demo data only. Everything on screen ends up on your public store page.

If your other workflows run every flow in `.maestro`, keep this file in a separate folder.

### 2. Capture on iOS

This workflow creates an iPhone and an iPad simulator, sets a clean status bar, runs the flow on each and saves JPEG files.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  screenshots-ios:
    name: Screenshots iOS
    max_build_duration: 45
    environment:
      flutter: 3.44.6
      xcode: latest
      java: 17
    scripts:
      - name: Install Maestro
        script: | 
          curl -fsSL "https://get.maestro.mobile.dev" | bash
          echo "PATH=$HOME/.maestro/bin:$PATH" >> "$CM_ENV"
      - name: Build for the simulator
        script: | 
          flutter pub get
          flutter build ios --simulator --debug
      - name: Capture on iPhone and iPad
        script: | 
          set -euo pipefail
          cat > /tmp/sim.py <<'PY'
          # Prints "runtime devicetype": the newest iOS runtime that supports a matching device.
          import json, re, subprocess, sys
          runtimes = json.loads(subprocess.check_output(["xcrun", "simctl", "list", "runtimes", "-j"]))["runtimes"]
          ios = [r for r in runtimes if r["platform"] == "iOS" and r["isAvailable"]]
          ios.sort(key=lambda r: [int(n) for n in r["version"].split(".")], reverse=True)
          for r in ios:
              for d in r["supportedDeviceTypes"]:
                  if re.match(sys.argv[1], d["name"]):
                      print(r["identifier"], d["identifier"])
                      sys.exit()
          sys.exit("No simulator matches " + sys.argv[1])
          PY
          OUT="$CM_BUILD_DIR/out/fastlane/screenshots/en-US"; mkdir -p "$OUT"
          for SET in iphone ipad; do
            if [ $SET = iphone ]; then MATCH='^iPhone 17 Pro$'; else MATCH='^iPad Pro 13-inch \(M5\)'; fi
            FOUND=$(python3 /tmp/sim.py "$MATCH")
            read -r RT TYPE <<< "$FOUND"
            UDID=$(xcrun simctl create shots-$SET "$TYPE" "$RT")
            xcrun simctl boot "$UDID"; xcrun simctl bootstatus "$UDID" > /dev/null
            xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4
            xcrun simctl install "$UDID" build/ios/iphonesimulator/Runner.app
            maestro --device "$UDID" test .maestro/screenshots.yaml --test-output-dir "maestro-output/$SET"
            # App Store Connect does not accept an alpha channel, so save as JPEG
            find "maestro-output/$SET" -path '*takeScreenshot*' -name '*.png' | while read -r f; do
              sips -s format jpeg -s formatOptions 100 "$f" --out "$OUT/$SET-$(basename "$f" .png).jpg" > /dev/null
            done
            xcrun simctl shutdown "$UDID"
          done
    artifacts:
      - out/**
{{< /highlight >}}

### 3. Capture on Android

This workflow needs a `linux_x2` machine for the emulator. It changes the screen size for each device type, turns on demo mode for a clean status bar and saves 24-bit PNG files, because Google Play does not accept an alpha channel. A second attempt covers the case where the first run after a size change fails.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  screenshots-android:
    name: Screenshots Android
    instance_type: linux_x2
    max_build_duration: 45
    environment:
      flutter: 3.44.6
      java: 17
    scripts:
      - name: Start the emulator
        script: | 
          adb kill-server || true
          mkdir -p "$HOME/.android"
          [ -f "$HOME/.android/adbkey" ] || adb keygen "$HOME/.android/adbkey"
          adb start-server
          nohup emulator -avd emulator-35 -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > "$HOME/emulator.log" 2>&1 &
      - name: Install Maestro
        script: | 
          curl -fsSL "https://get.maestro.mobile.dev" | bash
          echo "PATH=$HOME/.maestro/bin:$PATH" >> "$CM_ENV"
      - name: Build the APK
        script: | 
          flutter pub get
          flutter build apk --release --target-platform android-x64
      - name: Capture on phone and tablet
        script: | 
          set -euo pipefail
          for i in $(seq 1 150); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && break; sleep 2; done
          sleep 10
          adb install -r build/app/outputs/flutter-apk/app-release.apk
          adb shell settings put global sysui_demo_allowed 1
          demo() { adb shell am broadcast -a com.android.systemui.demo "$@" > /dev/null; }
          for SET in phone:1080x1920:420 tablet10:1440x2560:320; do
            IFS=: read -r NAME SIZE DENSITY <<< "$SET"
            adb shell wm size "$SIZE"; adb shell wm density "$DENSITY"; sleep 20
            demo -e command enter
            demo -e command clock -e hhmm 0941
            demo -e command battery -e level 100 -e plugged false
            demo -e command network -e wifi show -e level 4 -e fully true
            demo -e command network -e mobile hide
            demo -e command notifications -e visible false
            for TRY in 1 2; do
              rm -rf "maestro-output/$NAME"
              if maestro test .maestro/screenshots.yaml --test-output-dir "maestro-output/$NAME"; then break; fi
              [ $TRY = 2 ] && exit 1
            done
          done
      - name: Prepare for Google Play
        script: | 
          set -euo pipefail
          python3 -c "import PIL" 2>/dev/null || pip3 install -q pillow
          python3 - <<'PY'
          import pathlib
          from PIL import Image
          out = pathlib.Path("out/fastlane/metadata/android/en-US/images")
          for name, folder in (("phone", "phoneScreenshots"), ("tablet10", "tenInchScreenshots")):
              d = out / folder
              d.mkdir(parents=True, exist_ok=True)
              for f in sorted(pathlib.Path("maestro-output", name).rglob("takeScreenshot/*.png")):
                  Image.open(f).convert("RGB").save(d / f.name)
          PY
    artifacts:
      - out/**
{{< /highlight >}}

Download the images from the build artifacts and look through them before you upload anything.

## Using e2e instead

If your tests are written with [e2e](../yaml-testing/e2e/), you can use them for screenshots too. Note that `app.screenshot()` saves images at point size (402 × 874 on an iPhone 17 Pro), which is too small for the stores, so capture with `simctl` or `adb` from the test:

{{< highlight typescript "style=paraiso-dark">}}
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join('store-screenshots', process.env.SHOTS_SET ?? 'default');

function capture(name: string) {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.png`);
  if (process.env.SHOTS_PLATFORM === 'android') {
    const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
    writeFileSync(file, png);
  } else {
    execFileSync('xcrun', ['simctl', 'io', process.env.E2E_IOS_DEVICE ?? 'booted', 'screenshot', file]);
  }
}
{{< /highlight >}}

Call `capture('02-menu')` on each screen. In the workflows above, install the e2e dependencies with Node.js 24 and replace the `maestro` command with `npx e2e run`, setting `SHOTS_SET`, `E2E_IOS_DEVICE` and `SHOTS_PLATFORM=android` where needed. Then convert the files from `store-screenshots`.

## Upload to the stores

Capturing and uploading are separate steps, so you can pick any uploader. Set up API keys first: see [App Store Connect publishing](../yaml-publishing/app-store-connect/) and [Google Play publishing](../yaml-publishing/google-play/).

| Tool | Stores |
|---|---|
| [App Store Connect CLI](https://asccli.sh) (`asc`) | App Store |
| fastlane [`deliver`](https://docs.fastlane.tools/actions/deliver/) | App Store |
| fastlane [`supply`](https://docs.fastlane.tools/actions/supply/) | Google Play |

The folders produced above follow the layout `deliver` and `supply` expect.

### App Store Connect CLI

`asc` takes one device size per folder, so split the images first. `validate` checks the files on the build machine without contacting Apple, and `--dry-run` shows what an upload would change.

{{< highlight bash "style=paraiso-dark">}}
brew install asc
export DO_NOT_TRACK=1 # turns off the tool's usage telemetry

SRC=out/fastlane/screenshots/en-US
mkdir -p out/asc/iphone out/asc/ipad
cp $SRC/iphone-* out/asc/iphone/
cp $SRC/ipad-* out/asc/ipad/

asc screenshots validate --path out/asc/iphone --device-type IPHONE_61
asc screenshots validate --path out/asc/ipad --device-type IPAD_PRO_3GEN_129

# Needs App Store Connect API key authentication
asc screenshots upload --app "$APP_STORE_APPLE_ID" --version "$APP_VERSION" --locale en-US \
  --path out/asc/iphone --device-type IPHONE_61 --dry-run
{{< /highlight >}}

Repeat the upload for the iPad folder, and remove `--dry-run` when the preview looks right.

{{<notebox>}}
Google Play listing changes can reach your public store page once they pass review. Check your publishing settings in Play Console before uploading.
{{</notebox>}}

## Limits

- No device frames or marketing captions. Use a design tool, fastlane [`frameit`](https://docs.fastlane.tools/actions/frameit/) or `asc screenshots frame` for those.
- The workflows above capture one language.
- Dark mode needs an app that has a dark theme.
