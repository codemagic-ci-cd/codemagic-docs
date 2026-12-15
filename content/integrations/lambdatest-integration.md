---
title: TestMu AI (formerly LambdaTest) integration
description: How to integrate your workflows with TestMu AI (formerly LambdaTest) using codemagic.yaml
weight: 15
---

**TestMu AI** (formerly LambdaTest) is a cloud-based testing platform that provides the ability to test your applications on real mobile devices. TestMu AI can be used as a part of your Codemagic CI/CD pipeline to test your applications.

**TestMu AI** offers two testing environments, **Real Time** and **App Automation**. Applications can be submitted to both testing environments through Codemagic using a cURL request.

A sample project that shows how to configure the TestMu AI integration is available [in our Sample projects repository](https://github.com/codemagic-ci-cd/codemagic-sample-projects/tree/main/integrations/lambdatest_integration_demo_project).


## Configure TestMu AI in Codemagic

Registering with TestMu AI is required in order to be able to get the username and access token. You can sign up for free [here](https://www.testmuai.com/register/).

The `LAMBDATEST_AUTH` environment variable is a `base64` encoded string which consists of the **username** you log into TestMu AI with and the TestMu AI access key you created: 

`username:api_token`

You can encode these credentials in the **macOS Terminal** using:

{{< highlight bash "style=paraiso-dark">}}
echo -n '<username>:<api_token>' | openssl base64
{{< /highlight >}}

Alternatively, use an [online tool](https://mixedanalytics.com/knowledge-base/api-connector-encode-credentials-to-base-64/) to base64 encode this string. 

This value is used in the Authorization header used in cURL requests to the TestMu AI API. The API hosts keep their `lambdatest.com` names, so the requests below work as before.

1. Open your Codemagic app settings, and go to the **Environment variables** tab.
2. Enter the desired **_Variable name_**, e.g. `LAMBDATEST_AUTH`.
3. Copy and paste the `base64` encoded authentication string as **_Variable value_**.
4. Enter the variable group name, e.g. **_lambdatest_credentials_**. Click the button to create the group.
5. Make sure the **Secret** option is selected.
6. Click the **Add** button to add the variable.

7. Add the variable group to your `codemagic.yaml` file
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    groups:
      - lambdatest_credentials
{{< /highlight >}}


## TestMu AI Real Time

You can test your **.ipa** and **.apk** directly on real devices by submitting them to the **TestMu AI** environment via a cURL request:

{{< highlight yaml "style=paraiso-dark">}}

  scripts:
    - name: Submitting app to TestMu AI:
      script: | 
        curl --location --request POST 'https://manual-api.lambdatest.com/app/upload/realDevice' \ 
          --header "Authorization: Basic $LAMBDATEST_AUTH" --form 'name="lambda1"' \ 
          --form 'appFile=@"app/build/outputs/apk/release/app-release.apk"'
{{< /highlight >}}

As soon as your **.ipa** and **.apk** are successfully built, they will appear in the **TestMu AI** dashboard under **Real Device => Real Time**. Any preferred devices can be selected for testing with **Real Time**. 


## TestMu AI App Automation

In order to see your tests being uploaded to the **App Automation**, tests need to be included in your project. As soon as tests are detected, they will be automatically uploaded to the **App Automation** section and all the results can be viewed there. However, in order to enable it, some capabilities must be injected into your project's test scripts:

{{< tabpane >}}
{{< tab header="Android" >}}
{{< highlight java "style=paraiso-dark">}}
    DesiredCapabilities capabilities = new DesiredCapabilities();
    capabilities.setCapability("platformName", "Android");
    capabilities.setCapability("deviceName", "Google Pixel 3");
    capabilities.setCapability("isRealMobile", true);
    capabilities.setCapability("platformVersion","10");
    capabilities.setCapability("app","lt://APP100202151634649275590734");
    capabilities.setCapability("deviceOrientation", "PORTRAIT");
    capabilities.setCapability("console",true);
    capabilities.setCapability("network",true);
    capabilities.setCapability("visual",true);
{{< /highlight >}}
{{< /tab >}}

{{< tab header="iOS" >}}
{{< highlight java "style=paraiso-dark">}}
    DesiredCapabilities capabilities = new DesiredCapabilities();
    capabilities.setCapability("platformName", "iOS");
    capabilities.setCapability("deviceName", "iPhone 16");
    capabilities.setCapability("isRealMobile", true);
    capabilities.setCapability("platformVersion","10");
    capabilities.setCapability("app","lt://APP100202151634649275590734");
    capabilities.setCapability("deviceOrientation", "PORTRAIT");
    capabilities.setCapability("console",true);
    capabilities.setCapability("network",true);
    capabilities.setCapability("visual",true);
{{< /highlight >}}

{{< /tab >}}
{{< /tabpane >}}


These capabilities will allow **TestMu AI** to detect which platform you want to execute your test scripts with. In these capabilities, the main part is the **app URL**, which is generated in the response of the cURL request:

{{< highlight bash "style=paraiso-dark">}}

{"app_id":"APP10020171164383758036593","name":"lambda1","type":"android","app_url":"lt://APP10020171444643838005433352"}
{{< /highlight >}}

## TestMu AI XCUITest

To run your XCUITest suite on real iOS devices, upload two `.ipa` files: the app, and a test suite built from your test runner. Build both for **Generic iOS Device** (arm64). To package the test runner as a test suite `.ipa`:

{{< highlight bash "style=paraiso-dark">}}
mkdir Payload
cp -r <YOUR_TEST_RUNNER>.app Payload/
zip -r <YOUR_TEST_SUITE>.ipa Payload
{{< /highlight >}}

Upload the app and the test suite, then start a build on the devices you choose:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Upload the app to TestMu AI
      script: |
        curl --location --request POST 'https://manual-api.lambdatest.com/app/uploadFramework' \
          --header "Authorization: Basic $LAMBDATEST_AUTH" \
          --form 'appFile=@"<PATH_OF_YOUR_iOS_APP>"' --form 'type="xcuit-ios"'
    - name: Upload the test suite to TestMu AI
      script: |
        curl --location --request POST 'https://manual-api.lambdatest.com/app/uploadFramework' \
          --header "Authorization: Basic $LAMBDATEST_AUTH" \
          --form 'appFile=@"<PATH_OF_YOUR_TEST_SUITE_APP>"' --form 'type="xcuit-ios"'
    - name: Run the XCUITest build on TestMu AI
      script: |
        curl --location --request POST 'https://mobile-api.lambdatest.com/framework/v1/xcui/build' \
          --header "Authorization: Basic $LAMBDATEST_AUTH" \
          --header 'Content-Type: application/json' \
          --data-raw '{"app": "APP_ID", "testSuite": "TEST_SUITE_ID", "device": ["iPhone 11-14"], "video": true, "devicelog": true, "build": "Codemagic XCUITest"}'
{{< /highlight >}}

Replace `APP_ID` (in the format `lt://APP123456789123456789`) and `TEST_SUITE_ID` with the IDs returned by the two uploads. Devices use the `DeviceName-OSVersion` format. Results appear in the **App Automation** section of the TestMu AI dashboard. See the [TestMu AI XCUITest documentation](https://www.testmuai.com/support/docs/getting-started-with-xcuitest/) for all build options.
