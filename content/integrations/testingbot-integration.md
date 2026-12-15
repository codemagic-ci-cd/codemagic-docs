---
title: TestingBot integration
description: How to integrate your workflows with TestingBot using codemagic.yaml
weight: 24
---

**TestingBot** is a cloud-based testing platform for running manual and automated tests of iOS and Android apps on real devices, emulators and simulators. TestingBot can be used as a part of your Codemagic CI/CD pipeline to test the apps you build.

There are two ways to run your tests on TestingBot from Codemagic:

- Upload the **.apk** or **.ipa** you built to **TestingBot Storage** with a cURL request and run your **Appium** tests against the TestingBot hub.
- Use the **TestingBot CLI** (`testingbot`) to upload your app and test suite, run **Espresso**, **XCUITest** or **Maestro** tests and wait for the results.

## Configure TestingBot in Codemagic

Signing up with TestingBot is required in order to get the **key** and **secret** used to authenticate with the TestingBot API. You can sign up [here](https://testingbot.com/users/sign_up). Once logged in, you can find your key and secret on the [Account security](https://testingbot.com/members/user/security) page.

1. Open your Codemagic app settings, and go to the **Environment variables** tab.
2. Enter the desired **_Variable name_**, e.g. `TESTINGBOT_KEY`.
3. Copy and paste your TestingBot key as **_Variable value_**.
4. Enter the variable group name, e.g. **_testingbot_credentials_**. Click the button to create the group.
5. Make sure the **Secret** option is selected.
6. Click the **Add** button to add the variable.
7. Repeat the process to add your TestingBot secret as `TESTINGBOT_SECRET`.

8. Add the variable group to your `codemagic.yaml` file
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    groups:
      - testingbot_credentials
{{< /highlight >}}

## Uploading your app to TestingBot Storage

After your **.apk** or **.ipa** has been built, upload it to TestingBot Storage with a cURL request. The response contains an `app_url` in the form `tb://...`, which is used to refer to the uploaded app when starting a test. The script below saves it in the `TESTINGBOT_APP_URL` environment variable, so it is available to the scripts that follow:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Upload app to TestingBot
      script: |
        APP_URL=$(curl -s -u "$TESTINGBOT_KEY:$TESTINGBOT_SECRET" \
          -X POST "https://api.testingbot.com/v1/storage" \
          -F "file=@android/app/build/outputs/apk/release/app-release.apk" \
          | jq -r '.app_url')
        echo "TESTINGBOT_APP_URL=$APP_URL" >> $CM_ENV
{{< /highlight >}}

The response of the cURL request looks like this:

{{< highlight bash "style=paraiso-dark">}}
{"app_url":"tb://8d7c5e3f2a1b4c6d9e0f1a2b"}
{{< /highlight >}}

{{<notebox>}}
**Note:** Make sure that you add this cURL request after building the **.ipa** or **.apk**, otherwise the file does not exist yet. For iOS apps, use the path to your **.ipa**, e.g. `build/ios/ipa/your_app.ipa`.
{{</notebox>}}

## Running Appium tests

To run your Appium tests on TestingBot, point them to the TestingBot hub at `https://hub.testingbot.com/wd/hub` and set the `appium:app` capability to the `app_url` returned by the upload. TestingBot-specific options, such as your credentials and whether to use a real device, go in the `tb:options` capability:

{{< tabpane >}}
{{< tab header="Android" >}}
{{< highlight java "style=paraiso-dark">}}
    UiAutomator2Options options = new UiAutomator2Options()
        .setPlatformName("Android")
        .setDeviceName("Pixel.*") // the first available Pixel device
        .setApp(System.getenv("TESTINGBOT_APP_URL"))
        .setAutomationName("UiAutomator2");

    options.setCapability("tb:options", Map.of(
        "key", System.getenv("TESTINGBOT_KEY"),
        "secret", System.getenv("TESTINGBOT_SECRET"),
        "realDevice", true,
        "build", "Codemagic build " + System.getenv("CM_BUILD_ID")
    ));

    AndroidDriver driver = new AndroidDriver(
        new URL("https://hub.testingbot.com/wd/hub"), options);
{{< /highlight >}}
{{< /tab >}}

{{< tab header="iOS" >}}
{{< highlight java "style=paraiso-dark">}}
    XCUITestOptions options = new XCUITestOptions()
        .setPlatformName("iOS")
        .setDeviceName("iPhone.*") // the first available iPhone
        .setApp(System.getenv("TESTINGBOT_APP_URL"))
        .setAutomationName("XCUITest");

    options.setCapability("tb:options", Map.of(
        "key", System.getenv("TESTINGBOT_KEY"),
        "secret", System.getenv("TESTINGBOT_SECRET"),
        "realDevice", true,
        "build", "Codemagic build " + System.getenv("CM_BUILD_ID")
    ));

    IOSDriver driver = new IOSDriver(
        new URL("https://hub.testingbot.com/wd/hub"), options);
{{< /highlight >}}
{{< /tab >}}
{{< /tabpane >}}

Then run your test suite in a script after the upload step, for example with `./gradlew test` or `mvn test`. The tests read the credentials and the `app_url` from the environment variables. Use `appium:deviceName` and `appium:platformVersion` to select a specific device and OS version; see the [TestingBot Appium documentation](https://testingbot.com/support/app-automate/appium) for all options and examples in other languages.

## Running Espresso, XCUITest and Maestro tests with the TestingBot CLI

The [TestingBot CLI](https://github.com/testingbot/testingbotctl) uploads your app and tests, starts the run and waits for the results. It requires Node.js 20 or higher. Install it in your workflow with:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Install TestingBot CLI
      script: npm install -g @testingbot/cli
{{< /highlight >}}

The CLI reads the credentials from the `TB_KEY` and `TB_SECRET` environment variables, or from the `--api-key` and `--api-secret` options used in the examples below. It exits with code `0` when all tests passed, `2` when one or more tests failed and `1` on errors such as a failed upload, so a failing test run fails your Codemagic build. With `--report junit`, a JUnit XML report is downloaded that Codemagic can show with `test_report`.

{{< tabpane >}}
{{< tab header="Espresso" >}}
{{<markdown>}}
Build both the app and the test **.apk**, then run the tests on a real Android device:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Build app and test APK
      script: |
        cd android # change folder if necessary
        ./gradlew assembleDebug assembleDebugAndroidTest
    - name: Run Espresso tests on TestingBot
      script: |
        testingbot espresso \
          android/app/build/outputs/apk/debug/app-debug.apk \
          android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk \
          --device "Pixel.*" \
          --real-device \
          --api-key "$TESTINGBOT_KEY" \
          --api-secret "$TESTINGBOT_SECRET" \
          --branch "$CM_BRANCH" \
          --commit-sha "$CM_COMMIT" \
          --report junit \
          --report-output-dir test-results
      test_report: test-results/*.xml
{{< /highlight >}}

See the [TestingBot Espresso documentation](https://testingbot.com/support/app-automate/espresso) for more options.
{{</markdown>}}
{{< /tab >}}

{{< tab header="XCUITest" >}}
{{<markdown>}}
XCUITest needs the app as an **.ipa** and the test runner (`<YourAppUITests>-Runner.app`) as a **.zip** file. Code signing is not required: TestingBot re-signs the app and the test runner before installing them on its devices.

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Build app and XCUITest runner
      script: |
        xcodebuild build-for-testing \
          -scheme "YourApp" \
          -destination "generic/platform=iOS" \
          -derivedDataPath build \
          CODE_SIGNING_ALLOWED=NO
        cd build/Build/Products/Debug-iphoneos
        zip --symlinks -r YourAppUITests.zip YourAppUITests-Runner.app
        mkdir Payload
        cp -R YourApp.app Payload/
        zip -r YourApp.ipa Payload
    - name: Run XCUITest tests on TestingBot
      script: |
        testingbot xcuitest \
          build/Build/Products/Debug-iphoneos/YourApp.ipa \
          build/Build/Products/Debug-iphoneos/YourAppUITests.zip \
          --device "iPhone.*" \
          --real-device \
          --api-key "$TESTINGBOT_KEY" \
          --api-secret "$TESTINGBOT_SECRET" \
          --branch "$CM_BRANCH" \
          --commit-sha "$CM_COMMIT" \
          --report junit \
          --report-output-dir test-results
      test_report: test-results/*.xml
{{< /highlight >}}

Replace `YourApp` and `YourAppUITests` with the names of your app and UI test targets. If your Xcode project is not in the repository root, add `-workspace` or `-project` with its path to the `xcodebuild` command. See the [TestingBot XCUITest documentation](https://testingbot.com/support/app-automate/xcuitest) and [Build XCUITest](https://testingbot.com/support/app-automate/xcuitest/build-testsuite) for more details.
{{</markdown>}}
{{< /tab >}}

{{< tab header="Maestro" >}}
{{<markdown>}}
Pass the app and the directory that contains your Maestro flows:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Run Maestro flows on TestingBot
      script: |
        testingbot maestro \
          android/app/build/outputs/apk/release/app-release.apk \
          .maestro \
          --device "Pixel 9" \
          --api-key "$TESTINGBOT_KEY" \
          --api-secret "$TESTINGBOT_SECRET" \
          --branch "$CM_BRANCH" \
          --commit-sha "$CM_COMMIT" \
          --report junit \
          --report-output-dir test-results
      test_report: test-results/*.xml
{{< /highlight >}}

Add `--real-device` to run the flows on a real device instead of an emulator or simulator. For iOS, pass an **.ipa** for real devices or a zipped **.app** simulator build. Run `testingbot devices` to list the available device names and OS versions. See the [TestingBot Maestro documentation](https://testingbot.com/support/app-automate/maestro) for more options.
{{</markdown>}}
{{< /tab >}}
{{< /tabpane >}}

## Further information

- [TestingBot documentation](https://testingbot.com/support)
- [Uploading apps to TestingBot Storage](https://testingbot.com/support/app-automate/help/upload)
- [TestingBot CLI on GitHub](https://github.com/testingbot/testingbotctl)
- [TestingBot website](https://testingbot.com)
