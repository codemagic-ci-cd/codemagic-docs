---
title: CodePush (Legacy)
description: Reference for projects that already use CodePush
meta_title: CodePush (Legacy)
meta_description: CLI commands for existing Codemagic CodePush projects, including releases, rollouts, rollbacks, access keys, and app wiring.
weight: 2
aliases:
  - /rn-codepush/reference/
  - /rn-codepush/concepts/
  - /rn-codepush/setup/
  - /rn-codepush/codepush-integration/
  - /rn-codepush/releasing-updates/
  - /rn-codepush/production-control/
  - /rn-codepush/security-and-access/
  - /rn-codepush/ci-integration/
  - /rn-codepush/debugging-and-common-issues/
  - /rn-codepush/codepush-analytics/
  - /rn-codepush/cli-quick-reference/
  - /rn-codepush/advanced-sync-options/
  - /rn-codepush/migrating-from-expo-ota/
  - /rn-codepush/ionic-capacitor-codepush/
---

{{<notebox>}}
**Note:** CodePush is being sunset. Use [Codemagic Patch](/ota-updates/patch/), our improved over-the-air update tool for React Native and Capacitor.
{{</notebox>}}

This page is for projects that already run CodePush. Publish, promote, and roll back from the CLI, on a machine or in CI. The Codemagic UI does not publish updates.

Examples use `MyApp-Android` and `MyApp-iOS`. Replace them with your app names. For React Native, the platform argument for `release-react` is `android` or `ios`. Capacitor releases are [below](#capacitor).

## Access keys

Open **OTA Updates**, then **Manage Access Keys**. **Generate key** shows the key once. **Revoke access** removes a key.

{{< highlight shell "style=paraiso-dark">}}
code-push login "https://codepush.pro" --accessKey $CODEPUSH_ACCESS_KEY
{{< /highlight >}}

In CI, store the key as a secret environment variable.

## What is deployed

{{< highlight shell "style=paraiso-dark">}}
code-push app list
code-push deployment list MyApp-Android -k
code-push deployment history MyApp-Android Production
{{< /highlight >}}

`deployment list -k` prints deployment keys. `deployment history` shows Active, Total, Pending, and Rollbacks for recent releases. The **OTA Updates** page shows downloads, installs, and failures.

## Release

Run `release-react` from the root of the React Native project. The default deployment is usually `Staging`. Pass `-d Production` to release there.

{{< highlight shell "style=paraiso-dark">}}
code-push release-react MyApp-Android android
code-push release-react MyApp-iOS ios
{{< /highlight >}}

{{< highlight shell "style=paraiso-dark">}}
code-push release-react MyApp-Android android -d Production --targetBinaryVersion "1.2.x" --description "Short release notes" --mandatory --rollout 25% --privateKeyPath ./codepush_private.key
{{< /highlight >}}

| Flag | Purpose |
|------|---------|
| `-d` | Deployment name, such as `Staging` or `Production` |
| `--targetBinaryVersion` | Store versions that may install the update |
| `--description` | Release notes |
| `--mandatory` | Require eligible clients to install this release |
| `--rollout` | Percentage of eligible users who receive the update, written as `25%` |
| `--privateKeyPath` | Sign the update with the private key the app already trusts |

For every flag your installed CLI accepts, run `code-push release-react --help`.

### Rollouts

One deployment can have one partial rollout. Write the value with a `%` sign, from `1%` to `100%`. Bring that rollout to `100%`, or stop it, before you publish another release to the same deployment.

{{< highlight shell "style=paraiso-dark">}}
code-push patch MyApp-Android Production --rollout 50%
{{< /highlight >}}

### Mandatory updates

{{< highlight shell "style=paraiso-dark">}}
code-push patch MyApp-Android Production --mandatory true
{{< /highlight >}}

If a device skipped an earlier mandatory release, a later optional release is still delivered as mandatory.

### Promote

Promote moves an existing release to another deployment. It does not rebuild the bundle.

{{< highlight shell "style=paraiso-dark">}}
code-push promote MyApp-Android Staging Production
{{< /highlight >}}

### Roll back

{{< highlight shell "style=paraiso-dark">}}
code-push rollback MyApp-Android Production
{{< /highlight >}}

This disables the latest release and restores the previous one for that deployment.

The client also rolls back on its own if an update never reports a successful start. A custom install path (`checkForUpdate`, then `install()`) has to call `notifyAppReady()` after the new bundle starts. `sync()` does that for you.

## When an update does not install

Check these first:

- `--targetBinaryVersion` does not match the store build on the device. Update the range after a new store release.
- The deployment key in the app points at the other channel.
- `release-react` ran outside the project root. The command needs `package.json` in the working directory.
- `deployment history` shows the release and active installs stay at zero. The installed binary has to include the CodePush SDK before it can download an update.

Android logs:

{{< highlight shell "style=paraiso-dark">}}
code-push debug android
{{< /highlight >}}

This needs `adb` and a single connected device. On iOS, `code-push debug` only reads logs from the simulator.

## Release from CI

Store `CODEPUSH_ACCESS_KEY` as a secret environment variable.

{{< highlight yaml "style=paraiso-dark">}}
scripts:
  - name: Install CodePush CLI
    script: |
      npm install -g @codemagic/code-push-cli

  - name: Release CodePush update
    script: |
      code-push login "https://codepush.pro" --accessKey $CODEPUSH_ACCESS_KEY
      code-push release-react MyApp-Android android
{{< /highlight >}}

## Add CodePush to a React Native app

Install the client SDK:

{{< highlight shell "style=paraiso-dark">}}
npm install @code-push-next/react-native-code-push
{{< /highlight >}}

{{< highlight shell "style=paraiso-dark">}}
yarn add @code-push-next/react-native-code-push
{{< /highlight >}}

List deployment keys:

{{< highlight shell "style=paraiso-dark">}}
code-push deployment list <app_name> -k
{{< /highlight >}}

Use the `Staging` key in development builds and the `Production` key in release builds.

Set the server URL and deployment key in the native project. The hosted server URL is `https://codepush.pro/`.

iOS, in `Info.plist`:

{{< highlight xml "style=paraiso-dark">}}
<key>CodePushServerURL</key>
<string>https://codepush.pro/</string>
<key>CodePushDeploymentKey</key>
<string>YOUR_DEPLOYMENT_KEY</string>
{{< /highlight >}}

Android, in `strings.xml`:

{{< highlight xml "style=paraiso-dark">}}
<string moduleConfig="true" name="CodePushServerUrl">https://codepush.pro/</string>
<string moduleConfig="true" name="CodePushDeploymentKey">YOUR_DEPLOYMENT_KEY</string>
{{< /highlight >}}

If you have more than one build variant, set the key per variant so a debug build does not check Production.

Wrap the root component:

{{< highlight javascript "style=paraiso-dark">}}
import codePush from '@code-push-next/react-native-code-push';

function App() {
  // Your app code here
}

export default codePush(App);
{{< /highlight >}}

By default the SDK checks for an update on launch, downloads it in the background, and applies it on the next restart. To check when the app returns from the background:

{{< highlight javascript "style=paraiso-dark">}}
let codePushOptions = {
  checkFrequency: codePush.CheckFrequency.ON_APP_RESUME,
};

class MyApp extends Component {}

MyApp = codePush(codePushOptions)(App);
{{< /highlight >}}

To check only when your code calls `sync()`:

{{< highlight javascript "style=paraiso-dark">}}
let codePushOptions = { checkFrequency: codePush.CheckFrequency.MANUAL };

class MyApp extends Component {
  onButtonPress() {
    codePush.sync({
      updateDialog: true,
      installMode: codePush.InstallMode.IMMEDIATE,
    });
  }

  render() {
    return (
      <View>
        <TouchableOpacity onPress={this.onButtonPress}>
          <Text>Check for updates</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

MyApp = codePush(codePushOptions)(App);
{{< /highlight >}}

### iOS

Install pods:

{{< highlight shell "style=paraiso-dark">}}
cd ios && pod install && cd ..
{{< /highlight >}}

### Objective-C

In `AppDelegate.m`, import the header:

{{< highlight objc "style=paraiso-dark">}}
#import <CodePush/CodePush.h>
{{< /highlight >}}

Replace the main bundle URL with CodePush. `sourceURLForBridge` should look like this:

{{< highlight objc "style=paraiso-dark">}}
- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  #if DEBUG
    return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
  #else
    return [CodePush bundleURL];
  #endif
}
{{< /highlight >}}

### Swift

In `AppDelegate.swift`, add `import CodePush` and return `CodePush.bundleURL()` from `bundleURL`:

{{< highlight swift "style=paraiso-dark">}}
override func bundleURL() -> URL? {
#if DEBUG
   RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
   CodePush.bundleURL()
#endif
}
{{< /highlight >}}

### Android

These steps are for React Native 0.76 to 0.81.

At the end of `android/app/build.gradle`:

{{< highlight gradle "style=paraiso-dark">}}
apply from: "../../node_modules/@code-push-next/react-native-code-push/android/codepush.gradle"
{{< /highlight >}}

In `MainApplication`, load the bundle from CodePush:

{{< highlight kotlin "style=paraiso-dark">}}
import com.microsoft.codepush.react.CodePush

class MainApplication : Application(), ReactApplication {
   override val reactNativeHost: ReactNativeHost =
       object : DefaultReactNativeHost(this) {
           override fun getPackages(): List<ReactPackage> = PackageList(this).packages.apply {
             // Packages that cannot be autolinked yet can be added manually here, for example:
             // add(MyReactNativePackage())
            }

           override fun getJSBundleFile(): String {
             return CodePush.getJSBundleFile()
           }
    };
}
{{< /highlight >}}

For React Native 0.82 and above, set `jsBundleFilePath` on the React host in `MainApplication.kt`:

{{< highlight kotlin "style=paraiso-dark">}}
import com.microsoft.codepush.react.CodePush

class MainApplication : Application(), ReactApplication {

    override val reactHost: ReactHost by lazy {
        getDefaultReactHost(
        context = applicationContext,
        packageList =
            PackageList(this).packages.apply {
            // Packages that cannot be autolinked yet can be added manually here, for example:
            // add(MyReactNativePackage())
            },
        jsBundleFilePath = CodePush.getJSBundleFile(),
        )
    }
}
{{< /highlight >}}

Publish a test release to the default deployment (usually `Staging`):

{{< highlight shell "style=paraiso-dark">}}
code-push release-react <app_name> <platform_ios_or_android>
{{< /highlight >}}

Add `-d <deployment_name>` to target another deployment.

## Capacitor

Access keys, deployment history, rollouts, promote, and rollback work the same way as above. The release command and the app config do not.

Put the deployment keys and server URL in `capacitor.config.ts` or `capacitor.config.json`, under `plugins.CodePush`. Leave `Info.plist` and `strings.xml` unchanged.

{{< highlight json "style=paraiso-dark">}}
"CodePush": {
  "IOS_DEPLOY_KEY": "YOUR_IOS_DEPLOYMENT_KEY",
  "ANDROID_DEPLOY_KEY": "YOUR_ANDROID_DEPLOYMENT_KEY",
  "SERVER_URL": "https://codepush.pro/"
}
{{< /highlight >}}

`SERVER_URL` needs the trailing slash. After you change this file, run `npx cap sync` and rebuild the native binary. Use the `Staging` key in development builds and the `Production` key in release builds.

There is no root-component wrap. Call `codePush.sync()` from `cap-codepush`:

{{< highlight javascript "style=paraiso-dark">}}
import { codePush } from 'cap-codepush';

codePush.sync();
{{< /highlight >}}

Build the web app, then copy it into the native project with `npx cap copy`. That copies web assets only. `npx cap sync` can update native plugins that an over-the-air release will not ship.

{{< highlight shell "style=paraiso-dark">}}
ionic build
npx cap copy
code-push release MyApp-iOS ios/App/App/public/ "1.0.0" --deploymentName Staging
code-push release MyApp-Android android/app/src/main/assets/public/ "1.0.0" --deploymentName Staging
{{< /highlight >}}

The version string must match `version` in `package.json`. Pass `"*"` to target every installed binary.
