---
title: App Store and Google Play screenshots
description: Create store screenshots automatically on Codemagic and upload them
weight: 3
aliases:
  - /knowledge-codemagic/flutter-screenshots-stores
  - /flutter/generate-upload-screenshots-stores
  - /flutter-configuration/generate-upload-screenshots-stores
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
| [`golden_screenshot`](#flutter-screenshots-without-a-simulator) | Flutter apps that want fast runs or captions without a device | Renders your screens, not the running app |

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

The images are saved as build artifacts.

## Flutter: screenshots without a simulator

Flutter apps can render store screenshots in a test with [`golden_screenshot`](https://pub.dev/packages/golden_screenshot). No simulator or emulator is involved, so one workflow produces the images for both stores quickly. The trade-off is that you render your screens with demo data instead of running the whole app, and the status bar is drawn by the package.

### 1. Add the package

{{< highlight bash "style=paraiso-dark">}}
flutter pub add 'dev:golden_screenshot:^11.0.1'
{{< /highlight >}}

Version 11 works with apps that import `package:flutter/material.dart`. Version 12 is built for the separate `material_ui` package, so use it only if your app has moved to that.

### 2. Write the test

Save this as `test/store_screenshots_test.dart`. Replace the screens, the demo data and the theme with your own.

{{< highlight dart "style=paraiso-dark">}}
@Tags(['screenshots'])
library;

import 'package:beanline/screens/cart.dart';
import 'package:beanline/screens/menu.dart';
import 'package:beanline/screens/sign_in.dart';
import 'package:beanline/state.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:golden_screenshot/golden_screenshot.dart';

// The key is the start of each file path, laid out for the upload tools.
const devices = {
  'screenshots/en-US/iphone-': ScreenshotDevice(
    platform: TargetPlatform.iOS,
    resolution: Size(1206, 2622),
    pixelRatio: 3,
    goldenSubFolder: 'iphone/',
    frameBuilder: ScreenshotFrame.iphone,
  ),
  'screenshots/en-US/ipad-': ScreenshotDevice(
    platform: TargetPlatform.iOS,
    resolution: Size(2064, 2752),
    pixelRatio: 2,
    goldenSubFolder: 'ipad/',
    frameBuilder: ScreenshotFrame.ipad,
  ),
  'metadata/android/en-US/images/phoneScreenshots/': ScreenshotDevice(
    platform: TargetPlatform.android,
    resolution: Size(1080, 1920),
    pixelRatio: 2.625,
    goldenSubFolder: 'phone/',
    frameBuilder: ScreenshotFrame.androidPhone,
  ),
  'metadata/android/en-US/images/tenInchScreenshots/': ScreenshotDevice(
    platform: TargetPlatform.android,
    resolution: Size(1440, 2560),
    pixelRatio: 2,
    goldenSubFolder: 'tablet/',
    frameBuilder: ScreenshotFrame.androidTablet,
  ),
};

// The screens to capture, each with demo data.
final screens = <String, Widget Function()>{
  '01-sign-in': () => app(AppState(), const SignInScreen()),
  '02-menu': () => app(demoState(), const MenuScreen()),
  '03-cart': () => app(demoState(), const CartScreen()),
};

AppState demoState() => AppState()
  ..signIn('ada@example.test')
  ..add('espresso')
  ..add('flat-white');

Widget app(AppState state, Widget screen) => AppScope(state: state, child: screen);

void main() {
  for (final MapEntry(key: path, value: device) in devices.entries) {
    for (final MapEntry(key: name, value: screen) in screens.entries) {
      final file = '$path$name';
      testGoldens(file, (tester) async {
        await tester.pumpWidget(
          ScreenshotApp(
            device: device,
            theme: ThemeData(
              colorScheme: ColorScheme.fromSeed(
                seedColor: const Color(0xFF6F4E37),
              ),
            ),
            home: screen(),
          ),
        );
        await tester.loadAssets();
        await tester.pumpAndSettle();
        await expectLater(
          find.byType(MaterialApp),
          matchesGoldenFile('../out/fastlane/$file.png'),
        );
      });
    }
  }
}
{{< /highlight >}}

The images only exist after you generate them, so leave this file out of your normal test runs with `flutter test -x screenshots`.

### 3. Run it on Codemagic

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  screenshots-flutter:
    name: Screenshots Flutter
    max_build_duration: 30
    environment:
      flutter: stable
    scripts:
      - name: Create screenshots
        script: | 
          flutter pub get
          flutter test --update-goldens test/store_screenshots_test.dart
      - name: Remove the alpha channel
        script: | 
          # Neither store accepts screenshots with an alpha channel
          python3 -c "import PIL" 2>/dev/null || pip3 install -q pillow
          python3 - <<'PY'
          import pathlib
          from PIL import Image
          for f in pathlib.Path("out").rglob("*.png"):
              Image.open(f).convert("RGB").save(f)
          PY
    artifacts:
      - out/**
{{< /highlight >}}

To upload, add both steps from [Upload to the stores](#upload-to-the-stores) to this workflow, together with their environment variable groups.

### Captions and backgrounds

To put a headline above each screen, add this function to the test file and pass `captioned(device, 'Order before you arrive')` to `ScreenshotApp` in place of `device`. Change the colors, text and layout to match your brand.

{{< highlight dart "style=paraiso-dark">}}
// Puts a headline above the framed screen.
ScreenshotDevice captioned(ScreenshotDevice device, String caption) {
  return ScreenshotDevice(
    platform: device.platform,
    resolution: device.resolution,
    pixelRatio: device.pixelRatio,
    goldenSubFolder: device.goldenSubFolder,
    frameBuilder: ({required device, frameColors, required child}) {
      final size = device.resolution / device.pixelRatio;
      return Material(
        color: const Color(0xFF6F4E37),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 56, 24, 24),
              child: Text(
                caption,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.white, fontSize: 32),
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
                child: FittedBox(
                  child: SizedBox.fromSize(
                    size: size,
                    child: ScreenshotFrame.noFrame(
                      device: device,
                      frameColors: frameColors,
                      child: child,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    },
  );
}
{{< /highlight >}}

### More languages

Pass `locale`, `localizationsDelegates` and `supportedLocales` to `ScreenshotApp` as you would to `MaterialApp`, repeat the tests for each language and put the language code in the file path in place of `en-US`.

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

You can upload from the same workflows that capture the images, by adding one more step to each. Keep them separate from the workflows that build your app for release: screenshots belong to the store listing, not to a build, so you only need to run these when your interface changes.

Set up API keys first and add them to environment variable groups: see [App Store Connect publishing](../yaml-publishing/app-store-connect/) and [Google Play publishing](../yaml-publishing/google-play/).

If you want to look at the images before they reach the store, run the workflows without the upload steps first and download the artifacts.

### App Store Connect

This step uses the [App Store Connect CLI](https://asccli.sh) (`asc`). The app version you upload to must already exist in App Store Connect and still be editable, for example in **Prepare for Submission**. `--replace` makes the screenshots in the store match the files from this build.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  screenshots-ios:
    environment:
      groups:
        # APP_STORE_CONNECT_PRIVATE_KEY, APP_STORE_CONNECT_KEY_IDENTIFIER
        # and APP_STORE_CONNECT_ISSUER_ID
        - appstore_credentials
      vars:
        APP_STORE_APPLE_ID: 1234567890 # your app's Apple ID
        APP_VERSION: "1.2.0"           # the version you are preparing
    scripts:
      # ...the capture steps from above, then:
      - name: Upload to App Store Connect
        script: | 
          set -euo pipefail
          brew install asc
          export DO_NOT_TRACK=1 # turns off the tool's usage telemetry

          echo "$APP_STORE_CONNECT_PRIVATE_KEY" > /tmp/AuthKey.p8
          chmod 600 /tmp/AuthKey.p8
          asc auth login --bypass-keychain --name codemagic \
            --key-id "$APP_STORE_CONNECT_KEY_IDENTIFIER" \
            --issuer-id "$APP_STORE_CONNECT_ISSUER_ID" \
            --private-key /tmp/AuthKey.p8

          # asc takes one device size per folder
          SRC=out/fastlane/screenshots/en-US
          for SET in iphone:IPHONE_61 ipad:IPAD_PRO_3GEN_129; do
            IFS=: read -r NAME TYPE <<< "$SET"
            mkdir -p "out/asc/$NAME"
            cp "$SRC/$NAME"-* "out/asc/$NAME/"
            asc screenshots validate --path "out/asc/$NAME" --device-type "$TYPE"
            asc screenshots upload --app "$APP_STORE_APPLE_ID" --version "$APP_VERSION" \
              --locale en-US --path "out/asc/$NAME" --device-type "$TYPE" \
              --replace --confirm
          done
{{< /highlight >}}

If your app doesn't support iPad, remove the `ipad` entry here and in the capture step.

### Google Play

This step uses fastlane [`supply`](https://docs.fastlane.tools/actions/supply/) and uploads only the screenshots. They replace the ones in your store listing.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  screenshots-android:
    environment:
      groups:
        - google_play # GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS
      vars:
        PACKAGE_NAME: "com.example.app"
    scripts:
      # ...the capture steps from above, then:
      - name: Upload to Google Play
        script: | 
          echo "$GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS" > /tmp/play-key.json
          fastlane supply --package_name "$PACKAGE_NAME" \
            --json_key /tmp/play-key.json \
            --metadata_path out/fastlane/metadata/android \
            --skip_upload_apk true --skip_upload_aab true \
            --skip_upload_metadata true --skip_upload_changelogs true \
            --skip_upload_images true
{{< /highlight >}}

{{<notebox>}}
Google Play listing changes can reach your public store page once they pass review. Check your publishing settings in Play Console before uploading.
{{</notebox>}}

For App Store Connect you can also use fastlane [`deliver`](https://docs.fastlane.tools/actions/deliver/), which reads the `out/fastlane/screenshots` folder as it is.

## Limits

- The Maestro workflows add no device frames or marketing captions. Use a design tool, fastlane [`frameit`](https://docs.fastlane.tools/actions/frameit/) or `asc screenshots frame` for those.
- The Maestro workflows capture one language.
- Dark mode needs an app that has a dark theme.
