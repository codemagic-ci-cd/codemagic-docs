---
title: Ionic Cordova apps
description: How to build a Ionic Cordova app with codemagic.yaml
weight: 8
aliases: /getting-started/building-a-cordova-app
---

This guide will illustrate all of the necessary steps to successfully build and publish an Ionic Cordova app with Codemagic. It will cover the basic steps such as code signing and publishing.

You can find a complete project showcasing these steps in our [Sample projects repository](https://github.com/codemagic-ci-cd/codemagic-sample-projects/tree/main/ionic/ionic-cordova-demo-project).

## Adding the app to Codemagic
{{< include "/partials/quickstart/add-app-to-codemagic.md" >}}
## Creating codemagic.yaml
{{< include "/partials/quickstart/create-yaml-intro.md" >}}

## Code signing

All applications have to be digitally signed before they are made available to the public to confirm their author and guarantee that the code has not been altered or corrupted since it was signed.

{{< tabpane >}}
{{< tab header="Android" >}}
{{< include "/partials/quickstart/code-signing-android.md" >}}
{{< /tab >}}

{{< tab header="iOS" >}}
{{< include "/partials/quickstart/code-signing-ios.md" >}}
{{< /tab >}}
{{< /tabpane >}}


## Configure scripts to build the app
Add the following scripts to your `codemagic.yaml` file in order to prepare the build environment and start the actual build process.
In this step you can also define the build artifacts you are interested in. These files will be available for download when the build finishes. For more information about artifacts, see [here](../yaml/yaml-getting-started/#artifacts).

{{< tabpane >}}
{{< tab header="Android" >}}
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    node: 22
    java: 21
  scripts:
    - name: Install npm dependencies and the Cordova and Ionic CLIs
      script: | 
        npm ci # requires package-lock.json or npm-shrinkwrap.json
        # the ionic cordova commands call the Cordova CLI, so install both
        npm install -g cordova @ionic/cli
    - name: Setup Cordova Android platform
      script: | 
        ionic cordova platform remove android --nosave
        ionic cordova platform add android \
          --confirm \
          --no-interactive \
          --noresources 
    - name: Build and sign Android App Bundle
      script: | 
        # signing settings for cordova-android, taken from android_signing
        cat <<EOF > build.json
        {
          "android": {
            "release": {
              "keystore": "$CM_KEYSTORE_PATH",
              "storePassword": "$CM_KEYSTORE_PASSWORD",
              "alias": "$CM_KEY_ALIAS",
              "password": "$CM_KEY_PASSWORD",
              "packageType": "bundle"
            }
          }
        }
        EOF
        # ionic cordova build runs the Angular build that adds cordova.js
        # to index.html, then cordova build
        ionic cordova build android \
          --release \
          --prod \
          --no-interactive \
          --buildConfig=build.json
  artifacts:
    - platforms/android/app/build/outputs/**/*.aab
{{< /highlight >}}
{{< /tab >}}


{{< tab header="iOS" >}}
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    node: 22
    xcode: latest
  scripts:
    - name: Install npm dependencies and the Cordova and Ionic CLIs
      script: | 
        npm ci # requires package-lock.json or npm-shrinkwrap.json
        # the ionic cordova commands call the Cordova CLI, so install both
        npm install -g cordova @ionic/cli
    - name: Setup Cordova iOS platform
      script: | 
        ionic cordova platform remove ios --nosave
        ionic cordova platform add ios \
          --confirm \
          --no-interactive \
          --noresources
    - name: Set up code signing settings on Xcode project
      script: | 
        xcode-project use-profiles
    - name: Build ipa for distribution
      script: | 
        package_type=$(defaults read ~/export_options.plist method)
        identity=$(defaults read ~/export_options.plist signingCertificate)
        team=$(defaults read ~/export_options.plist teamID)
        profile=$(find "$HOME/Library/MobileDevice/Provisioning Profiles" -name "*.mobileprovision" | head -1)
        profile_uuid=$(grep UUID -A1 -a "$profile" | grep -io "[-A-F0-9]\{36\}")

        cat <<EOF > build.json
        {
          "ios": {
            "release": {
              "codeSignIdentity": "$identity",
              "developmentTeam": "$team",
              "packageType": "$package_type",
              "provisioningProfile": "$profile_uuid"
            }
          }
        }
        EOF
        # ionic cordova build runs the Angular build that adds cordova.js
        # to index.html, then cordova build
        ionic cordova build ios \
          --release \
          --device \
          --prod \
          --no-interactive \
          --buildConfig=build.json
  artifacts:
    - platforms/ios/build/Release-iphoneos/*.ipa
    - /tmp/xcodebuild_logs/*.log
{{< /highlight >}}
{{< /tab >}}
{{< /tabpane >}}

{{<notebox>}}
**Note:** `cordova-plugin-ionic-webview` sets the `deployment-target` preference to 11.0, and cordova-ios 8 uses that value for both iOS and Mac Catalyst. With Xcode 27 the iOS build then stops with `Could not resolve package dependencies: invalid macCatalyst version 11.0; the minimum major version should be 13`, and Xcode 27 doesn't accept iOS deployment targets below 15.0 either (`the range of supported deployment target versions is 15.0 to 27.2.x`). Set a supported version in your `config.xml`; it takes precedence over the plugin's value:

{{< highlight xml "style=paraiso-dark">}}
<platform name="ios">
    <preference name="deployment-target" value="15.0" />
    ...
</platform>
{{< /highlight >}}
{{</notebox>}}

## Publishing

{{< include "/partials/publishing-android-ios.md" >}}


## Conclusion
Having followed all of the above steps, you now have a working `codemagic.yaml` file that allows you to build, code sign and publish your project using Codemagic CI/CD.
Save your work, commit the changes to the repository, open the app in the Codemagic UI and start the build to see it in action.

Your final `codemagic.yaml` file should look something like this:

{{< tabpane >}}

{{< tab header="Android" >}}
{{< highlight yaml "style=paraiso-dark">}}
workflows:
  android-workflow:
    name: Ionic Cordova Android Workflow
    max_build_duration: 120
    instance_type: mac_mini_m2
    environment:
      android_signing:
        - keystore_reference
      groups:
        - google_play # contains GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS
      vars:
        PACKAGE_NAME: "io.codemagic.ionicsample"
      node: 22
      java: 21
    scripts:
      - name: Install npm dependencies and the Cordova and Ionic CLIs
        script: | 
          npm ci # requires package-lock.json or npm-shrinkwrap.json
          # the ionic cordova commands call the Cordova CLI, so install both
          npm install -g cordova @ionic/cli
      - name: Setup Cordova Android platform
        script: | 
          ionic cordova platform remove android --nosave
          ionic cordova platform add android \
            --confirm \
            --no-interactive \
            --noresources 
      - name: Build and sign Android App Bundle
        script: | 
          # signing settings for cordova-android, taken from android_signing
          cat <<EOF > build.json
          {
            "android": {
              "release": {
                "keystore": "$CM_KEYSTORE_PATH",
                "storePassword": "$CM_KEYSTORE_PASSWORD",
                "alias": "$CM_KEY_ALIAS",
                "password": "$CM_KEY_PASSWORD",
                "packageType": "bundle"
              }
            }
          }
          EOF
          # ionic cordova build runs the Angular build that adds cordova.js
          # to index.html, then cordova build
          ionic cordova build android \
            --release \
            --prod \
            --no-interactive \
            --buildConfig=build.json
    artifacts:
      - platforms/android/app/build/outputs/**/*.aab
    publishing:
      email:
        recipients:
          - user_1@example.com
          - user_2@example.com
        notify:
          success: true
          failure: false
      google_play:
        credentials: $GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS
        track: internal
        submit_as_draft: true
{{< /highlight >}}
{{< /tab >}}

{{< tab header="iOS" >}}
{{< highlight yaml "style=paraiso-dark">}}
workflows:
  ios-workflow:
    name: iOS Workflow
    max_build_duration: 120
    instance_type: mac_mini_m2
    integrations:
      app_store_connect: codemagic
    environment:
      ios_signing:
        distribution_type: app_store
        bundle_identifier: io.codemagic.ionicsample
      node: 22
      xcode: latest
    scripts:
      - name: Install npm dependencies and the Cordova and Ionic CLIs
        script: | 
          npm ci # requires package-lock.json or npm-shrinkwrap.json
          # the ionic cordova commands call the Cordova CLI, so install both
          npm install -g cordova @ionic/cli
      - name: Setup Cordova iOS platform
        script: | 
          ionic cordova platform remove ios --nosave
          ionic cordova platform add ios \
            --confirm \
            --no-interactive \
            --noresources
      - name: Set up code signing settings on Xcode project
        script: | 
          xcode-project use-profiles
      - name: Build ipa for distribution
        script: | 
          package_type=$(defaults read ~/export_options.plist method)
          identity=$(defaults read ~/export_options.plist signingCertificate)
          team=$(defaults read ~/export_options.plist teamID)
          profile=$(find "$HOME/Library/MobileDevice/Provisioning Profiles" -name "*.mobileprovision" | head -1)
          profile_uuid=$(grep UUID -A1 -a "$profile" | grep -io "[-A-F0-9]\{36\}")

          cat <<EOF > build.json
          {
            "ios": {
              "release": {
                "codeSignIdentity": "$identity",
                "developmentTeam": "$team",
                "packageType": "$package_type",
                "provisioningProfile": "$profile_uuid"
              }
            }
          }
          EOF
          # ionic cordova build runs the Angular build that adds cordova.js
          # to index.html, then cordova build
          ionic cordova build ios \
            --release \
            --device \
            --prod \
            --no-interactive \
            --buildConfig=build.json
    artifacts:
      - platforms/ios/build/Release-iphoneos/*.ipa
      - /tmp/xcodebuild_logs/*.log
    publishing:
      email:
        recipients:
          - user_1@example.com
          - user_2@example.com
        notify:
          success: true
          failure: false
      app_store_connect:
        auth: integration

        # Configuration related to TestFlight (optional)
        # Note: This action is performed during post-processing.
        submit_to_testflight: true
        beta_groups: # Specify the names of beta tester groups that will get access to the build once it has passed beta review.
          - group name 1
          - group name 2

        # Configuration related to App Store (optional)
        # Note: This action is performed during post-processing.
        submit_to_app_store: false
{{< /highlight >}}
{{< /tab >}}
{{< /tabpane >}}


## Next steps
{{< include "/partials/quickstart/next-steps.md" >}}