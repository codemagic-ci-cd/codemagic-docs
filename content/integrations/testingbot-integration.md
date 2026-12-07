---
title: TestingBot integration
description: How to integrate your workflows with TestingBot using codemagic.yaml
weight: 24
---

**TestingBot** is a cloud testing platform with real iOS and Android devices, emulators, simulators and desktop browsers. You can run Maestro, Espresso, XCUITest and Appium tests on TestingBot as part of your Codemagic workflow.

## Configure TestingBot access

You need a [TestingBot account](https://testingbot.com/users/sign_up). Your key and secret are on the [account page](https://testingbot.com/members/user/edit) in TestingBot.

1. Open your Codemagic app settings, and go to the **Environment variables** tab.
2. Enter the desired **_Variable name_**, e.g. `TB_KEY`.
3. Copy and paste your TestingBot key as **_Variable value_**.
4. Enter the variable group name, e.g. **_testingbot_credentials_**. Click the button to create the group.
5. Make sure the **Secret** option is selected.
6. Click the **Add** button to add the variable.
7. Repeat the steps to add your TestingBot secret as `TB_SECRET` to the same group.

8. Add the variable group to your `codemagic.yaml` file
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    groups:
      - testingbot_credentials
{{< /highlight >}}

## Run Maestro, Espresso or XCUITest tests

The [TestingBot CLI](https://github.com/testingbot/testingbotctl) uploads your app and tests, runs them on TestingBot and waits for the results. It reads your credentials from the `TB_KEY` and `TB_SECRET` environment variables. When a test fails, the command exits with a non-zero code, so the Codemagic build fails too.

Add a script step after the step that builds your app. For example, to run the Maestro flows in your `.maestro` folder on an Android device:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Install the TestingBot CLI
      script: npm install -g @testingbot/cli
    - name: Run Maestro tests on TestingBot
      script: |
        testingbot maestro \
          app/build/outputs/apk/release/app-release.apk \
          .maestro/ \
          --device "Pixel 8" \
          --name "Codemagic build $BUILD_NUMBER"
{{< /highlight >}}

Espresso and XCUITest tests run the same way, with the app and the test app as arguments:

{{< highlight yaml "style=paraiso-dark">}}
    - name: Run Espresso tests on TestingBot
      script: |
        testingbot espresso \
          app/build/outputs/apk/debug/app-debug.apk \
          app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk \
          --device "Pixel 8"
{{< /highlight >}}

Add `--real-device` to run on a real device instead of an emulator or simulator. Run `testingbot devices` to list the available devices, and see the [CLI documentation](https://github.com/testingbot/testingbotctl) for all options, such as retries, timeouts and downloading videos and logs.

## Upload your app for Appium tests

To run Appium tests, first upload your **.apk** or **.ipa** to TestingBot Storage with a cURL request:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Upload app to TestingBot
      script: |
        APP_URL=$(curl -s -u "$TB_KEY:$TB_SECRET" \
          -X POST "https://api.testingbot.com/v1/storage" \
          -F "file=@app/build/outputs/apk/release/app-release.apk" | jq -r '.app_url')
        echo "TESTINGBOT_APP_URL=$APP_URL" >> $CM_ENV
{{< /highlight >}}

The response contains the app's `app_url`:

{{< highlight bash "style=paraiso-dark">}}
{"app_url":"tb://b2e40b5f117f3e6d3eb699e1"}
{{< /highlight >}}

The script stores it in the `TESTINGBOT_APP_URL` environment variable for the next steps. Use it as the `appium:app` capability in your Appium tests, and connect them to `https://hub.testingbot.com/wd/hub`. See the [TestingBot Appium documentation](https://testingbot.com/support/app-automate/appium) for the other capabilities.
