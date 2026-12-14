---
title: Ionic Capacitor apps 
description: How to build an Ionic Capacitor app with codemagic.yaml
weight: 8
aliases:
  - '../yaml/building-an-ionic-app'
  - /getting-started/building-an-ionic-app
---

This guide will illustrate all of the necessary steps to successfully build and publish an Ionic Capacitor app with Codemagic. It will cover the basic steps such as build versioning, code signing and publishing.

You can find a complete project showcasing these steps in our [Sample projects repository](https://github.com/codemagic-ci-cd/codemagic-sample-projects/tree/main/ionic/ionic-capacitor-demo-project).

## Before you start

A Capacitor app has two parts: your web app, which your build command (for example `npm run build`) writes to a folder, and the native projects in `ios/` and `android/`, which load that folder at runtime. The workflows on this page expect the following.

**`capacitor.config.ts` (or `capacitor.config.json`) in the repository root.** Its `webDir` must point to the folder your build command writes to, because `npx cap sync` copies that folder into the native projects. Ionic Angular projects usually use `www`; Ionic React, Ionic Vue and other Vite-based projects usually use `dist`. If your web build writes somewhere else, change `webDir`, not the workflow.

**The `ios/` and `android/` folders committed to the repository.** Capacitor creates them once with `npx cap add ios` and `npx cap add android`, and you then edit and commit them like any other source code. If you don't commit them, add a step that creates them before `npx cap sync`, for example `[ -d android ] || npx cap add android`. Anything you would normally change inside those folders, such as app icons, `Info.plist` usage descriptions or Gradle settings, then has to be applied by a script on every build.

**The iOS dependency manager your project uses.** Since Capacitor 8, new iOS projects use Swift Package Manager. They contain `ios/App/App.xcodeproj` and no `.xcworkspace`. Projects that use CocoaPods contain `ios/App/App.xcworkspace` and a `Podfile`. The examples on this page use the Swift Package Manager layout and show the CocoaPods alternative in comments. You don't need a separate `pod install` step in either case, because `npx cap sync` runs it for CocoaPods projects.

**Tool versions that match your Capacitor version.** Set them in the `environment` section of each workflow instead of relying on the build machine defaults, which change over time. Capacitor 9 needs the following:

| **Tool** | **Capacitor 9 requirement** | **Build machine default** |
|----------|-----------------------------|---------------------------|
| Node.js | 24 or newer | 22 on Linux, newer on macOS |
| Java (Android builds) | 21 | 17 |
| Xcode (iOS builds) | 27 or newer | `latest` |

{{< highlight yaml "style=paraiso-dark">}}
    environment:
      node: 24        # the Capacitor 9 CLI exits on older Node.js versions
      java: 21        # Android only: Capacitor 9 compiles with Java 21
      xcode: latest   # iOS only: pin a version such as 27.2 for reproducible builds
{{< /highlight >}}

For other Capacitor versions, see the [Capacitor upgrade guides](https://capacitorjs.com/docs/updating/9-0). See [Linux](../specs-linux/ubuntu-24.04/) and [macOS](../specs/versions-macos/) build machine specifications for the installed versions.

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
    node: 24
    java: 21
  scripts:
    - name: Set up local.properties
      script: | 
        echo "sdk.dir=$ANDROID_SDK_ROOT" > "$CM_BUILD_DIR/android/local.properties"
    - name: Install npm dependencies for Ionic Capacitor project
      script: | 
        npm ci # requires package-lock.json; use npm install if you don't commit one
    - name: Build the web app into webDir
      script: npm run build
    - name: Update dependencies and copy web assets to native project
      script: | 
        # if you don't need to update native dependencies, use this:
        # npx cap copy android
        #
        # to update native dependencies, use this command:
        npx cap sync android
    - name: Build Android App Bundle
      script: | 
        cd android
        ./gradlew bundleRelease
  artifacts:
    - android/app/build/outputs/**/*.aab
{{< /highlight >}}

Google Play requires an Android App Bundle (`.aab`) for new apps. If you need an APK for direct installs instead, run `./gradlew assembleRelease` and collect `android/app/build/outputs/**/*.apk`.
{{< /tab >}}


{{< tab header="iOS" >}}
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    vars:
      XCODE_PROJECT: "ios/App/App.xcodeproj" # Swift Package Manager projects (default since Capacitor 8)
      # XCODE_WORKSPACE: "ios/App/App.xcworkspace" # CocoaPods projects only
      XCODE_SCHEME: "App" # the scheme Capacitor creates
    node: 24
    xcode: latest
  scripts:
    - name: Install npm dependencies for Ionic Capacitor project
      script: | 
        npm ci
    - name: Build the web app into webDir
      script: npm run build
    - name: Update dependencies and copy web assets to native project
      script: | 
        # if you don't need to update native dependencies, use this:
        # npx cap copy ios
        #
        # to update native dependencies, use this command
        # (it also runs pod install in CocoaPods projects):
        npx cap sync ios
    - name: Set up code signing settings on Xcode project
      script: | 
        xcode-project use-profiles --project "$XCODE_PROJECT"
    - name: Build ipa for distribution
      script: | 
        # CocoaPods projects: replace --project "$XCODE_PROJECT" with --workspace "$XCODE_WORKSPACE"
        xcode-project build-ipa \
          --project "$XCODE_PROJECT" \
          --scheme "$XCODE_SCHEME"
  artifacts:
    - build/ios/ipa/*.ipa
    - /tmp/xcodebuild_logs/*.log
    - $HOME/Library/Developer/Xcode/DerivedData/**/Build/**/*.dSYM
{{< /highlight >}}
{{< /tab >}}
{{< /tabpane >}}


## Build versioning

If you are going to publish your app to App Store Connect or Google Play, each uploaded artifact must have a new version satisfying each app store’s requirements. Codemagic allows you to easily automate this process and increment the version numbers for each build. For more information and details, see [here](../configuration/build-versioning).


{{< tabpane >}}
{{< tab header="Android" >}}
{{< include "/partials/quickstart/build-versioning-android.md" >}}
{{< /tab >}}

{{< tab header="iOS" >}}
{{< include "/partials/quickstart/build-versioning-ios.md" >}}
{{< /tab >}}
{{< /tabpane >}}


## Publishing

{{< include "/partials/publishing-android-ios.md" >}}


## Conclusion
Having followed all of the above steps, you now have a working `codemagic.yaml` file that allows you to build, code sign, automatically version and publish your project using Codemagic CI/CD.
Save your work, commit the changes to the repository, open the app in the Codemagic UI and start the build to see it in action.

Your final `codemagic.yaml` file should look something like this:

{{< tabpane >}}

{{< tab header="Android" >}}
{{< highlight yaml "style=paraiso-dark">}}
workflows:
  android-workflow:
    name: Ionic Capacitor Android Workflow
    max_build_duration: 120
    instance_type: mac_mini_m2
    environment:
      android_signing:
        - keystore_reference
      groups:
        - google_play # contains GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS
      vars:
        PACKAGE_NAME: "io.codemagic.ionicsample"
      node: 24 # Capacitor 9 requires Node.js 24 or newer
      java: 21 # Capacitor 9 compiles with Java 21
    scripts:
      - name: Set up local.properties
        script: | 
          echo "sdk.dir=$ANDROID_SDK_ROOT" > "$CM_BUILD_DIR/android/local.properties"
      - name: Install npm dependencies for Ionic Capacitor project
        script: | 
          npm ci
      - name: Build the web app into webDir
        script: npm run build
      - name: Update dependencies and copy web assets to native project
        script: | 
          npx cap sync android
      - name: Build Android App Bundle
        script: | 
          LATEST_GOOGLE_PLAY_BUILD_NUMBER=$(google-play get-latest-build-number --package-name "$PACKAGE_NAME")
          if [ -z "$LATEST_GOOGLE_PLAY_BUILD_NUMBER" ]; then
            # fallback in case no build number was found from Google Play.
            # Alternatively, you can `exit 1` to fail the build
            # BUILD_NUMBER is a Codemagic built-in variable tracking the number
            # of times this workflow has been built
            UPDATED_BUILD_NUMBER=$BUILD_NUMBER
          else
            UPDATED_BUILD_NUMBER=$(($LATEST_GOOGLE_PLAY_BUILD_NUMBER + 1))
          fi
          cd android
          ./gradlew bundleRelease \
            -PversionCode=$UPDATED_BUILD_NUMBER \
            -PversionName=1.0.$UPDATED_BUILD_NUMBER
    artifacts:
      - android/app/build/outputs/**/*.aab
      - android/app/build/outputs/**/mapping.txt # R8 is on by default in Capacitor 9 release builds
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
      vars:
        APP_STORE_APPLE_ID: 1555555551
        XCODE_PROJECT: "ios/App/App.xcodeproj" # Swift Package Manager projects (default since Capacitor 8)
        # XCODE_WORKSPACE: "ios/App/App.xcworkspace" # CocoaPods projects only
        XCODE_SCHEME: "App"
      node: 24 # Capacitor 9 requires Node.js 24 or newer
      xcode: latest # Capacitor 9 requires Xcode 27 or newer
    scripts:
      - name: Install npm dependencies for Ionic Capacitor project
        script: | 
          npm ci
      - name: Build the web app into webDir
        script: npm run build
      - name: Update dependencies and copy web assets to native project
        script: | 
          # also runs pod install in CocoaPods projects
          npx cap sync ios
      - name: Set up code signing settings on Xcode project
        script: | 
          xcode-project use-profiles --project "$XCODE_PROJECT"
      - name: Increment build number
        script: | 
          cd $CM_BUILD_DIR/ios/App
          LATEST_BUILD_NUMBER=$(app-store-connect get-latest-app-store-build-number "$APP_STORE_APPLE_ID")
          agvtool new-version -all $(($LATEST_BUILD_NUMBER + 1))
      - name: Build ipa for distribution
        script: | 
          # CocoaPods projects: replace --project "$XCODE_PROJECT" with --workspace "$XCODE_WORKSPACE"
          xcode-project build-ipa \
            --project "$XCODE_PROJECT" \
            --scheme "$XCODE_SCHEME"
    artifacts:
      - build/ios/ipa/*.ipa
      - /tmp/xcodebuild_logs/*.log
      - $HOME/Library/Developer/Xcode/DerivedData/**/Build/**/*.dSYM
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
