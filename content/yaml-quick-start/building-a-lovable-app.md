---
title: Android and iOS apps from Lovable projects
description: Turn a web app made in Lovable into real Android and iOS apps with Codemagic, without installing anything on your computer
weight: 16
---

This guide shows you how to turn a web app made in Lovable into a native Android app and a native iOS app with Codemagic, and how to keep building new versions as you change your app in Lovable.

You don't need to install any developer tools, open a terminal or learn Git. You add one file to your project by sending Lovable a message, click a button in Codemagic and download the result.

By the end of this guide you'll have:

- an **Android app** (an `.apk` file) that you can install on an Android phone or open in the Android emulator
- an **iOS app** that you can run in the **iOS Simulator** on a Mac

These first builds are for trying out your app and showing it to people. Putting your app on real iPhones and in the App Store and Google Play needs code signing and store accounts, which have their own pages in these docs. [What comes next](#what-comes-next) links to them.

The guide uses a small example app called **Water Tracker**: one screen that counts the glasses of water you drink today.

{{<notebox>}}
**Note:** The steps also work for single-page web apps made with other app builders, as long as the project is in a GitHub repository and builds with `npm run build`. Only one step in the build file is specific to Lovable, and it switches itself off for other apps.
{{</notebox>}}


## If your project has a Lovable mobile app

Lovable can also [create a mobile app](https://docs.lovable.dev/features/mobile-apps) for you. It has its
own screens, built for phones, and lives in the same project as your website. This guide takes a different
route: your web app **is** the mobile app. You design your screens once, and each new build packages the
latest version.

- Follow this guide if you like your web app as it is and want the same screens on the web and on phones.
- If Lovable has already created a mobile app in your project (your repository has an `expo` folder), go to
  [Build a Lovable mobile app](#build-a-lovable-mobile-app).

## What you need

| **You need** | **Where to get it** |
|--------------|---------------------|
| A Lovable account | [lovable.dev](https://lovable.dev) |
| A GitHub account | [github.com/signup](https://github.com/signup). [Step 2](#step-2-create-a-github-account) shows how to create one. |
| A Codemagic account | [codemagic.io/signup](https://codemagic.io/signup). Sign up with your GitHub account. |
| To try the Android app | An Android phone, or the Android emulator that comes with [Android Studio](https://developer.android.com/studio) (Windows, Mac or Linux) |
| To try the iOS app | A Mac with [Xcode](https://apps.apple.com/app/xcode/id497799835) installed |

## Step 1: Build your app in Lovable

Build your app in Lovable the way you normally would. Before you turn it into a mobile app, try it in Lovable's preview: click through every screen, check that buttons do what they should, and make sure you're happy with how it works. Everything you build here carries over to the mobile apps.

The example app in this guide was made with a single Lovable prompt:

{{< highlight text "style=paraiso-dark">}}
Build a very small one-screen app called Water Tracker. It shows
today's number of glasses of water, a large "+1 glass" button and a
"Reset" button. Save the count in the browser's localStorage. No login,
no backend, no extra pages. Keep it simple.
{{< /highlight >}}

{{<notebox>}}
**Note:** Lovable's preview and the mobile apps run the same code, but not everything that works in a browser works the same way inside an app. We tested screens, buttons and data saved on the device. Signing in (for example with Google), the camera, notifications and apps that use Lovable Cloud or another online database may need extra setup that this guide doesn't cover.
{{</notebox>}}

## Step 2: Create a GitHub account

GitHub is a website that stores the code of your app. Lovable saves your app there, and Codemagic reads it from there. If you already have a GitHub account, skip to Step 3.

1. Go to [github.com/signup](https://github.com/signup).
2. Sign up with your email address, or click **Continue with Google** to use your Google account.
3. Follow the prompts and verify your email address. GitHub won't let you create repositories until it's verified.

Stay signed in to GitHub in your browser. You'll use the same account in Lovable and in Codemagic.

You don't need to sign in to Lovable with GitHub. Lovable lets you sign up with email, Google, GitHub or Apple, and connecting a project to GitHub is a separate step that works with any of them.

## Step 3: Connect your Lovable project to GitHub

Lovable can copy your project to GitHub and keep it up to date there: every change you make in Lovable is saved to GitHub automatically, and changes saved on GitHub show up in Lovable.

1. Open your project in Lovable.
2. At the top of the preview, click the **⋮** button next to **Preview** and choose **More**.
3. In the narrow list of icons on the left of the panel, click **Developer** (the `</>` icon at the bottom).
4. Under **Git**, click **GitHub**.
5. The first time, click **Add connection**. A GitHub window opens. Choose your GitHub account, choose **All repositories** or **Only select repositories**, and click **Install & Authorize**.
6. Back in Lovable, under **Account**, click **Connect** next to your GitHub account.

Lovable shows "Syncing project with GitHub" and then **Repository connection** with the name of your new repository (for example `janedoe/water-tracker`), the branch `main` and **In sync with GitHub**. A repository is a folder for your project's code on GitHub. Lovable creates it for you, and it's **private**, so only you can see it.


{{<notebox>}}
**Note:** Right after connecting, Lovable's chat may show an entry **Pushed from GitHub · Add project README** marked **Build unsuccessful** and **Preview is out of date**. The preview keeps working. Click **Update preview** and carry on.
{{</notebox>}}

## Step 4: Add the build file

Codemagic builds your app by following the instructions in a file called `codemagic.yaml` in the main folder of your project. You'll ask Lovable to create this file.

Before you send it, change the two lines marked `CHANGE ME` in the text below:

- **`APP_NAME`** is the name shown under the app icon, for example `"Water Tracker"`. Keep the quotes.
- **`APP_ID`** is a unique ID for your app. It looks like a web address written backwards, for example `"com.janedoe.watertracker"`. Use only lowercase letters and numbers separated by dots, with no spaces or dashes. Choose it carefully: once an app is in a store, its ID can't change.

Then:

1. Copy the whole text below (the instruction and the file content) into a note on your computer and change the two lines there.
2. Copy the edited text, paste it into the Lovable chat box and send it.

   Lovable may turn a long paste into an attachment and show **Paste attached**. That's fine. Type a short message next to it, such as `Please do what the attached text says.`, and send.


{{< highlight yaml "style=paraiso-dark">}}

Create a new file named codemagic.yaml in the root folder of this
project, next to package.json. Put exactly the content below into it,
character for character. Don't change, reformat or shorten it, and
don't change any other file. The file is only used by an external build
service, not by the app.

# codemagic.yaml
# Builds a web app made with Lovable (or a similar AI app builder) into:
#   - an Android app you can install on a phone (unsigned debug APK)
#   - an iOS app you can run in the iOS Simulator on a Mac (unsigned)
#
# You only need to change the two lines marked CHANGE ME below.

definitions:
  app_settings: &app_settings
    # CHANGE ME: the name shown under the app icon.
    APP_NAME: "Water Tracker"
    # CHANGE ME: a unique ID for your app, written like a reversed web
    # address: lowercase letters and numbers, at least one dot, no spaces
    # or dashes. Pick it once and keep it: app stores use it to tell your
    # app apart from others.
    APP_ID: "com.yourname.watertracker"
    CAPACITOR_VERSION: "9"

  # --- STEPS SHARED BY BOTH WORKFLOWS ---
  steps:
    check_settings: &check_settings
      name: Check app name and ID
      script: | 
        echo "App name: $APP_NAME"
        echo "App ID:   $APP_ID"
        PART='[a-z][a-z0-9]*'
        if ! echo "$APP_ID" | grep -Eq "^$PART(\.$PART)+$"; then
          echo "APP_ID '$APP_ID' is not valid."
          echo "Use something like com.yourname.yourapp:"
          echo "lowercase letters and numbers, separated by dots."
          exit 1
        fi

    install_dependencies: &install_dependencies
      name: Install web dependencies
      script: npm install --no-audit --no-fund

    # Lovable apps use TanStack Start, which renders pages on a server.
    # A mobile app has no server, so this step switches the build to
    # single-page mode. It only runs for TanStack Start apps and changes
    # the file on the build machine only, not in your repository.
    spa_mode: &spa_mode
      name: Lovable (TanStack Start) only - switch to single-page build
      script: | 
        if ! grep -q '"@tanstack/react-start"' package.json; then
          echo "Not a TanStack Start app, nothing to change."
          exit 0
        fi
        python3 - <<'EOF'
        import re, sys
        path = "vite.config.ts"
        try:
            text = open(path).read()
        except FileNotFoundError:
            sys.exit("vite.config.ts not found. This step expects "
                     "a Lovable (TanStack Start) project.")
        if re.search(r"^\s*spa\s*:\s*\{", text, re.M):
            print("Single-page setting already present in "
                  "vite.config.ts, nothing to change.")
            sys.exit(0)
        marker = "tanstackStart: {"
        if marker not in text:
            sys.exit("Could not find '" + marker + "' in "
                     "vite.config.ts. The file has changed since this "
                     "guide was written; add "
                     "'spa: { enabled: true },' inside tanstackStart "
                     "yourself.")
        spa_line = "\n    spa: { enabled: true },"
        text = text.replace(marker, marker + spa_line, 1)
        open(path, "w").write(text)
        print("Added spa: { enabled: true } to vite.config.ts")
        EOF

    build_web: &build_web
      name: Build the web app into www
      script: | 
        rm -rf www
        if grep -q '"@tanstack/react-start"' package.json; then
          # TanStack Start in single-page mode writes the start page
          # as _shell.html.
          npx vite build
          if [ ! -f .output/public/_shell.html ]; then
            echo "No .output/public/_shell.html."
            echo "Single-page mode did not take effect."
            exit 1
          fi
          cp -R .output/public www
          cp www/_shell.html www/index.html
        else
          # Other single-page web apps (for example plain Vite + React).
          npm run build
          for dir in dist build out; do
            if [ -f "$dir/index.html" ]; then
              cp -R "$dir" www
              break
            fi
          done
          if [ ! -f www/index.html ]; then
            echo "No index.html in dist, build or out after npm run build."
            exit 1
          fi
        fi
        ls www

    capacitor_config: &capacitor_config
      name: Install Capacitor and create its config if missing
      script: | 
        # Installed for this build only; package.json in your
        # repository does not change.
        npm install --no-save --no-audit --no-fund \
          "@capacitor/core@^$CAPACITOR_VERSION" \
          "@capacitor/cli@^$CAPACITOR_VERSION" \
          "@capacitor/android@^$CAPACITOR_VERSION" \
          "@capacitor/ios@^$CAPACITOR_VERSION"
        if ls capacitor.config.* >/dev/null 2>&1; then
          echo "Using the Capacitor config from your repository:"
          ls capacitor.config.*
          echo "APP_NAME and APP_ID in codemagic.yaml are not used."
          if ! grep -Eq "webDir[\"']?[[:space:]]*:[[:space:]]*[\"']www[\"']" \
               capacitor.config.*; then
            echo "webDir in your Capacitor config must be \"www\"."
            echo "This build puts your web app in the www folder."
            exit 1
          fi
        else
          python3 - <<'EOF'
        import json, os
        config = {
            "appId": os.environ["APP_ID"],
            "appName": os.environ["APP_NAME"],
            "webDir": "www",
        }
        with open("capacitor.config.json", "w") as f:
            json.dump(config, f, indent=2)
        EOF
          cat capacitor.config.json
        fi

workflows:
  # --- ANDROID ---
  android-debug:
    name: Android debug APK
    # The build machine type, see "Build machines" in the guide.
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      vars: *app_settings
      node: 24   # Capacitor 9 needs Node.js 24 or newer
      java: 21   # Capacitor 9 builds Android apps with Java 21
    cache:
      cache_paths:
        - $HOME/.npm
        - $HOME/.gradle/caches
    scripts:
      - *check_settings
      - *install_dependencies
      - *spa_mode
      - *build_web
      - *capacitor_config
      - name: Create the Android project
        script: | 
          # Your repository has no android folder, so it is created
          # fresh on every build.
          [ -d android ] || npx cap add android
          npx cap sync android
      - name: Build the debug APK
        script: | 
          echo "sdk.dir=$ANDROID_SDK_ROOT" > android/local.properties
          cd android && ./gradlew assembleDebug
    artifacts:
      - android/app/build/outputs/apk/debug/*.apk

  # --- iOS ---
  ios-simulator:
    name: iOS simulator app
    # The build machine type, see "Build machines" in the guide.
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      vars: *app_settings
      node: 24
      xcode: latest   # Capacitor 9 needs Xcode 27 or newer
    cache:
      cache_paths:
        - $HOME/.npm
    scripts:
      - *check_settings
      - *install_dependencies
      - *spa_mode
      - *build_web
      - *capacitor_config
      - name: Create the iOS project
        script: | 
          [ -d ios ] || npx cap add ios
          npx cap sync ios
      - name: Add iOS settings Lovable does not create
        script: | 
          # iOS closes an app that opens the camera or photo library
          # without these explanations. The App Store also asks for the
          # encryption answer and a privacy manifest.
          PLIST=ios/App/App/Info.plist
          CAMERA_TEXT="$APP_NAME uses the camera so you can take photos."
          PHOTOS_TEXT="$APP_NAME lets you choose photos from your library."
          plutil -replace NSCameraUsageDescription \
            -string "$CAMERA_TEXT" "$PLIST"
          plutil -replace NSPhotoLibraryUsageDescription \
            -string "$PHOTOS_TEXT" "$PLIST"
          plutil -replace ITSAppUsesNonExemptEncryption -bool NO "$PLIST"
          cat > ios/App/App/PrivacyInfo.xcprivacy <<'XML'
          <?xml version="1.0" encoding="UTF-8"?>
          <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
            "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
          <plist version="1.0">
          <dict>
            <key>NSPrivacyTracking</key>
            <false/>
            <key>NSPrivacyTrackingDomains</key>
            <array/>
            <key>NSPrivacyCollectedDataTypes</key>
            <array/>
            <key>NSPrivacyAccessedAPITypes</key>
            <array/>
          </dict>
          </plist>
          XML
          # Add the privacy manifest to the app target so it is copied
          # into the app.
          ruby -e '
            require "xcodeproj"
            name = "PrivacyInfo.xcprivacy"
            project = Xcodeproj::Project.open("ios/App/App.xcodeproj")
            target = project.targets.find { |t| t.name == "App" }
            abort("App target not found") unless target
            group = project.main_group.find_subpath("App", false)
            abort("App group not found") unless group
            file = group.files.find { |f| f.path == name }
            file ||= group.new_file(name)
            target.resources_build_phase.add_file_reference(file, true)
            project.save
          '
          plutil -lint "$PLIST" ios/App/App/PrivacyInfo.xcprivacy
          plutil -p "$PLIST" |
            grep -E "UsageDescription|ITSAppUsesNonExemptEncryption"
      - name: Build the app for the iOS Simulator
        script: | 
          xcodebuild -project ios/App/App.xcodeproj -scheme App \
            -configuration Debug -sdk iphonesimulator \
            -destination 'generic/platform=iOS Simulator' \
            -derivedDataPath build CODE_SIGNING_ALLOWED=NO build
          mkdir -p out
          ditto -c -k --sequesterRsrc --keepParent \
            build/Build/Products/Debug-iphonesimulator/App.app \
            out/ios-simulator-app.zip
    artifacts:
      - out/ios-simulator-app.zip
{{< /highlight >}}

Lovable replies that it added `codemagic.yaml`. To check that the file arrived on GitHub:

1. In Lovable, open **⋮** > **More** > **Developer** > **Git** > **GitHub** again. Under **Clone repository** you see your repository's address.
2. Open `github.com/YOUR_GITHUB_NAME/YOUR_REPOSITORY` in your browser. `codemagic.yaml` is in the list of files. Click it and check that `APP_NAME` and `APP_ID` show your values.

### What the build file does

You don't need to understand the file to use it, but here is what it does on the build machine, in order:

1. Checks that `APP_ID` has the right format.
2. Installs the packages your app uses.
3. **Lovable apps only:** switches the build to single-page mode. Lovable apps are built with a framework called TanStack Start, which normally needs a web server. A phone app has no server, so the build turns on TanStack Start's single-page mode (`spa: { enabled: true }` in `vite.config.ts`). This change happens on the build machine only. Your project in Lovable stays as it is.
4. Builds the web app into a folder called `www`.
5. Installs **Capacitor**, an open-source tool that puts a web app inside a native Android or iOS app, and creates its settings file from your `APP_NAME` and `APP_ID`.
6. Creates the Android or iOS project. A Lovable web app doesn't contain one, so the build creates a fresh one every time.
7. For iOS, adds settings that every iOS app needs and Lovable doesn't create: the messages iOS shows when the app asks for the camera or photos, the answer to Apple's encryption question, and a privacy file.
8. Builds the app and saves it so you can download it.

None of this changes your project in Lovable or GitHub.

### Build machines

Both workflows run on a Mac mini M2 (`mac_mini_m2`), set by the `instance_type` lines in the file. This is the machine type included in every plan, and Android apps build on it as well as iOS apps. Faster machines, such as `mac_mini_m4` and `linux_x2`, are available for teams and users with billing enabled. To use one, change the `instance_type` line; see [Instance type](../yaml-basic-configuration/yaml-getting-started/#instance-type) for the values you can use and [Pricing](../billing/pricing/) for what each plan includes.

## Step 5: Build your app in Codemagic

### Sign up and add your app

1. Go to [codemagic.io/signup](https://codemagic.io/signup) and sign up with **GitHub**, using the GitHub account from Step 2.
2. On the **Applications** page, click **Add application**.
3. If Codemagic asks you to **Select team**, choose **Personal account**. Click **Next: Connect repository**.
4. Select **GitHub**. The first time, click **Next: Authorize integration** and allow Codemagic to use your GitHub account. GitHub then asks where to install the **Codemagic CI/CD** app: choose your account and either **All repositories** or **Only select repositories** with the repository Lovable created. If you've done this before, click **Next: Select repository**.
5. Under **Select repository**, start typing your repository's name and select it.
6. Under **Select project type**, choose **Ionic**.
7. Click **Finish: Add application**.

Codemagic opens your app and shows the `codemagic.yaml` it found in your repository.

If your repository isn't in the list, click **Check your integration settings** under **Select repository** and give the Codemagic CI/CD app access to it.


### Start a build

1. Click **Start your first build** (later: **Start new build**).
2. In **Specify build configuration**, keep **Build branch** selected and choose `main` under **Select branch**.
3. Under **Select file workflow**, choose **Android debug APK**.
4. Click **Start new build**.
5. Go back to your app and start a second build with the workflow **iOS simulator app**.

The build page shows each step as it runs. When the build is finished, the files it made are listed under **Artifacts**. If a step turns red, click it to see what went wrong, and look it up in [Troubleshooting](#troubleshooting).

## Step 6: Try your app

{{< tabpane >}}

{{< tab header="Android" >}}
{{<markdown>}}
**On an Android phone**

1. On your phone, open [codemagic.io](https://codemagic.io) in the browser and sign in.
2. Open the finished **Android debug APK** build and tap **app-debug.apk** under **Artifacts** to download it.
3. Open the downloaded file. Android asks whether to allow your browser to install apps. Allow it for this one install.
4. Tap **Install**. Google Play Protect may warn you that the app is from an unknown developer. That's expected for an app you built yourself; choose to install anyway.
5. Open the app from your home screen.

You can also download the `.apk` on your computer and send it to your phone, for example by email.

**In the Android emulator**

1. Install [Android Studio](https://developer.android.com/studio) and open it.
2. Open **Device Manager**, create a virtual device if there isn't one, and start it. A virtual phone appears.
3. Download **app-debug.apk** from the build page and drag it onto the virtual phone. It installs, and its icon appears in the app list.
{{</markdown>}}
{{< /tab >}}

{{< tab header="iOS Simulator (Mac)" >}}
{{<markdown>}}
The iOS Simulator is part of Xcode, Apple's app-building program, and it only runs on a Mac. If you don't have a Mac, use the Android build for now, or see [What comes next](#what-comes-next) for putting your app on a real iPhone.

1. Install **Xcode** from the Mac App Store and open it once. If it offers to install iOS components or a simulator, accept. This is a large download.
2. In Xcode, choose **Xcode** > **Open Developer Tool** > **Simulator**. A virtual iPhone appears.
3. In Codemagic, open the finished **iOS simulator app** build and download **ios-simulator-app.zip** under **Artifacts**.
4. Double-click the downloaded file to unzip it. You get a file called **App.app**.
5. Drag **App.app** onto the virtual iPhone. Your app's icon appears on its home screen.
6. Click the icon to open the app.
{{</markdown>}}
{{< /tab >}}
{{< /tabpane >}}

## Step 7: Change your app and build again

You keep building your app in Lovable. Codemagic picks up your changes from GitHub.

1. Change your app in Lovable as usual, for example "Change the heading to My Water Today".
2. Lovable saves the change to GitHub automatically.
3. In Codemagic, open your app, click **Start new build**, choose a workflow and start it.
4. Install the new build the same way as before. On Android, the new version replaces the old one.

Don't ask Lovable to edit or "fix" `codemagic.yaml`. If you need to change it, open the file on GitHub and click the pencil icon.

{{<notebox>}}
💡 **Tip:** Codemagic can also start a build automatically every time Lovable saves a change. Lovable saves after every message, so start with manual builds and switch to automatic builds once your app settles down. See [Starting builds automatically](../yaml-running-builds/starting-builds-automatically/).
{{</notebox>}}

## Troubleshooting

**"Could not find 'tanstackStart: {' in vite.config.ts" or "No .output/public/_shell.html"**

Lovable apps render pages on a server by default, and a mobile app has no server. The build file turns on single-page mode by adding one line to `vite.config.ts`. If Lovable has changed the layout of that file, the build stops here instead of producing an app that shows a blank screen. Open `vite.config.ts` on GitHub, find the `tanstackStart: {` block, add `spa: { enabled: true },` as the first line inside it and commit. The build then reports "Single-page setting already present" and continues.

**"The Capacitor CLI requires NodeJS >=24.0.0"**

Capacitor 9 needs Node.js 24 or newer. Check that the workflow still has `node: 24` under `environment`.

**"error: invalid source release: 21" in the Android build**

Capacitor 9 builds Android apps with Java 21. Check that the Android workflow still has `java: 21` under `environment`. Set the Java version with this key rather than with `JAVA_HOME` in a script, because Codemagic sets the Java version for Gradle separately.

**The iOS app closes when you open the camera or photo library**

iOS closes any app that asks for the camera or photos without explaining why. The build file adds generic explanations for both. If you removed that step, put it back. Before you publish to the App Store, change the two messages to describe what your app actually does with the camera and photos.

**"APP_ID ... is not valid"**

`APP_ID` must look like `com.yourname.yourapp`: lowercase letters and numbers separated by dots, no spaces, dashes or other characters. Each part must start with a letter.

**The build can't use the machine type**

If you changed an `instance_type` line to `mac_mini_m4` or `linux_x2` and the build doesn't start, those machine types need billing enabled. Change the line back to `mac_mini_m2`, or enable billing. See [Build machines](#build-machines).

**"webDir in your Capacitor config must be "www""**

Your repository already has a Capacitor config, and the build uses it instead of creating one. The build puts your web app in a folder called `www`, so set `webDir` to `www` in `capacitor.config.ts` or `capacitor.config.json`.

**Lovable changed `codemagic.yaml`**

If the file on GitHub doesn't match the text in this guide, open it on GitHub, click the pencil icon, replace the whole content with the file from [Step 4](#step-4-add-the-build-file) (everything from `# codemagic.yaml` onwards, without the instruction paragraph above it), change the two `CHANGE ME` lines and click **Commit changes**. Lovable picks up the change automatically.

**"Using the Capacitor config from your repository"**

This is not an error. If your repository already has a `capacitor.config.ts` or `capacitor.config.json`, the build uses it, and `APP_NAME` and `APP_ID` in `codemagic.yaml` are ignored. Change the name and ID in that file instead.

## What comes next

The builds in this guide are unsigned, so they are for trying out your app. The logical next step is to
release it, and Codemagic can do that too: it signs your app and publishes it to TestFlight, the App Store
and Google Play from the same `codemagic.yaml` file. These pages show how. They work the same way for any
Capacitor app, including one made with Lovable:

- **Sign your apps.** Android apps for Google Play must be signed with your own key. iOS apps for iPhones need an [Apple Developer Program](https://developer.apple.com/programs/) membership. See [Signing Android apps](../yaml-code-signing/signing-android/) and [Signing iOS apps](../yaml-code-signing/signing-ios/).
- **Test with real users.** Publish to [TestFlight](../yaml-publishing/app-store-connect/) for iPhones and to [Google Play internal testing](../yaml-publishing/google-play/) for Android phones. You need a Google Play developer account for the latter.
- **Build release versions.** [Ionic Capacitor apps](../yaml-quick-start/building-an-ionic-app/) shows signed release workflows for Capacitor 9, including version numbers.
- **Send updates without a new store release.** [Codemagic Patch](../ota-updates/patch/) can update the web part of a Capacitor app over the air.


Before you submit to the App Store, check two settings the build file makes for you:

- It tells Apple that your app uses no encryption beyond the standard kind (`ITSAppUsesNonExemptEncryption` set to `NO`). If your app uses its own encryption, this answer is wrong.
- Its privacy file says the app collects no data and doesn't track users. If your app uses an online database, sign-in or analytics, update the privacy file to match.

Apple also rejects apps that are little more than a website in a wrapper (App Review Guideline 4.2), so make sure your app works well as an app.


## Build a Lovable mobile app

This section is for projects where Lovable has created a mobile app. That app is a standard
[Expo](https://docs.expo.dev/) and React Native project in the `expo` folder, so Codemagic can build, sign
and publish it. Lovable can publish it too. Building it with Codemagic gives you control over the build
steps, code signing, and when builds run.

You need the project on GitHub and added to Codemagic, as in [Step 3](#step-3-connect-your-lovable-project-to-github)
and [Step 5](#step-5-build-your-app-in-codemagic). Choose **React Native** as the project type.

### Try an unsigned build first

Create `codemagic.yaml` in the main folder of your repository on GitHub with the content below. If you
already have the file from the steps above, add the two workflows under its `workflows:` key.

Install the dependencies with [Bun](https://bun.sh), as below. Lovable ships a Bun lockfile, and
`npm install` can stop with an `ERESOLVE` dependency conflict.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- ANDROID: an APK you can install for testing ---
  lovable-mobile-android-test:
    name: Lovable mobile - Android test
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      node: 24
      java: 17
    scripts:
      - name: Install dependencies with Lovable's lockfile
        script: |
          npm install -g bun
          cd expo && bun install --frozen-lockfile
      - name: Generate the Android project
        # The repository has no android folder; create it on each build.
        script: cd expo && npx expo prebuild --platform android --no-install
      - name: Build the APK
        # A release build contains the app code, so it runs on its own.
        script: |
          cd expo/android
          echo "sdk.dir=$ANDROID_SDK_ROOT" > local.properties
          ./gradlew assembleRelease
    artifacts:
      - expo/android/app/build/outputs/apk/release/*.apk

  # --- iOS: an app for the iOS Simulator ---
  lovable-mobile-ios-test:
    name: Lovable mobile - iOS test
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      node: 24
      xcode: latest
    scripts:
      - name: Install dependencies with Lovable's lockfile
        script: |
          npm install -g bun
          cd expo && bun install --frozen-lockfile
      - name: Generate the iOS project
        script: cd expo && npx expo prebuild --platform ios --no-install
      - name: Install CocoaPods dependencies
        script: cd expo/ios && pod install
      - name: Build for the iOS Simulator
        script: |
          cd expo/ios
          # The workspace is named after your app, so look it up.
          WORKSPACE=$(ls -d *.xcworkspace | head -1)
          xcodebuild -workspace "$WORKSPACE" \
            -scheme "${WORKSPACE%.xcworkspace}" \
            -configuration Release -sdk iphonesimulator \
            -destination 'generic/platform=iOS Simulator' \
            -derivedDataPath build CODE_SIGNING_ALLOWED=NO build
          mkdir -p "$CM_BUILD_DIR/out"
          ditto -c -k --sequesterRsrc --keepParent \
            build/Build/Products/Release-iphonesimulator/*.app \
            "$CM_BUILD_DIR/out/ios-simulator-app.zip"
    artifacts:
      - out/ios-simulator-app.zip
{{< /highlight >}}

### Sign and publish

Before you add the release workflows, set up the following:

| **You need** | **Where to set it up** |
|--------------|------------------------|
| An Apple Developer Program membership and an app record in App Store Connect | [Publishing to App Store Connect](../yaml-publishing/app-store-connect/) |
| An App Store Connect API key in Codemagic, and iOS signing files | [Signing iOS apps](../yaml-code-signing/signing-ios/) |
| An Android upload keystore added to Codemagic | [Signing Android apps](../yaml-code-signing/signing-android/) |
| A Google Play developer account and a service account key, saved as `GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS` in a group called `google_play` | [Publishing to Google Play](../yaml-publishing/google-play/) |

Your bundle ID and Android package name are already set in `expo/app.json`. Use the same values in the
workflows below and in the stores.

{{<notebox>}}
**Note:** Lovable signs Google Play bundles with its own upload key and doesn't offer it for download. If
you have already uploaded a bundle from Lovable to Google Play, you need to
[reset the upload key](https://support.google.com/googleplay/android-developer/answer/9842756) in Play
Console before you can upload one signed with your key. Also, the first bundle of a new app has to be
uploaded to Google Play manually.
{{</notebox>}}

Add these workflows under the same `workflows:` key, and replace the values that start with `YOUR_`:

{{< highlight yaml "style=paraiso-dark">}}
  # --- ANDROID: signed bundle for Google Play ---
  lovable-mobile-android-release:
    name: Lovable mobile - Google Play
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      android_signing:
        - YOUR_KEYSTORE_REFERENCE_NAME
      groups:
        - google_play
      vars:
        PACKAGE_NAME: "YOUR_ANDROID_PACKAGE_NAME"
      node: 24
      java: 17
    scripts:
      - name: Install dependencies with Lovable's lockfile
        script: |
          npm install -g bun
          cd expo && bun install --frozen-lockfile
      - name: Set the version code
        # Google Play needs a higher number for every upload.
        script: |
          LATEST=$(google-play get-latest-build-number \
            --package-name "$PACKAGE_NAME")
          if [ -z "$LATEST" ]; then LATEST=$BUILD_NUMBER; fi
          export VERSION_CODE=$((LATEST + 1))
          cd expo && node -e '
            const fs = require("fs");
            const config = require("./app.json");
            const code = Number(process.env.VERSION_CODE);
            config.expo.android.versionCode = code;
            fs.writeFileSync("app.json", JSON.stringify(config, null, 2));
          '
      - name: Generate the Android project
        script: cd expo && npx expo prebuild --platform android --no-install
      - name: Build the signed bundle
        # These properties replace the debug signing set by Expo.
        script: |
          cd expo/android
          echo "sdk.dir=$ANDROID_SDK_ROOT" > local.properties
          ./gradlew bundleRelease \
            -Pandroid.injected.signing.store.file="$CM_KEYSTORE_PATH" \
            -Pandroid.injected.signing.store.password="$CM_KEYSTORE_PASSWORD" \
            -Pandroid.injected.signing.key.alias="$CM_KEY_ALIAS" \
            -Pandroid.injected.signing.key.password="$CM_KEY_PASSWORD"
    artifacts:
      - expo/android/app/build/outputs/bundle/release/*.aab
    publishing:
      google_play:
        credentials: $GOOGLE_PLAY_SERVICE_ACCOUNT_CREDENTIALS
        track: internal
        submit_as_draft: true

  # --- iOS: signed app for TestFlight ---
  lovable-mobile-ios-release:
    name: Lovable mobile - TestFlight
    instance_type: mac_mini_m2
    max_build_duration: 60
    integrations:
      app_store_connect: YOUR_APP_STORE_CONNECT_KEY_NAME
    environment:
      ios_signing:
        distribution_type: app_store
        bundle_identifier: YOUR_APP_BUNDLE_ID
      vars:
        # App Store Connect > App Information > Apple ID
        APP_STORE_APPLE_ID: YOUR_APP_APPLE_ID
      node: 24
      xcode: latest
    scripts:
      - name: Install dependencies with Lovable's lockfile
        script: |
          npm install -g bun
          cd expo && bun install --frozen-lockfile
      - name: Set the build number
        # App Store Connect needs a higher number for every upload.
        script: |
          LATEST=$(app-store-connect get-latest-testflight-build-number \
            "$APP_STORE_APPLE_ID")
          if [ -z "$LATEST" ]; then LATEST=$BUILD_NUMBER; fi
          export IOS_BUILD=$((LATEST + 1))
          cd expo && node -e '
            const fs = require("fs");
            const config = require("./app.json");
            config.expo.ios.buildNumber = process.env.IOS_BUILD;
            fs.writeFileSync("app.json", JSON.stringify(config, null, 2));
          '
      - name: Generate the iOS project
        script: cd expo && npx expo prebuild --platform ios --no-install
      - name: Install CocoaPods dependencies
        script: cd expo/ios && pod install
      - name: Set up code signing
        script: xcode-project use-profiles
      - name: Build the ipa
        script: |
          cd expo/ios
          WORKSPACE=$(ls -d *.xcworkspace | head -1)
          xcode-project build-ipa \
            --workspace "$WORKSPACE" \
            --scheme "${WORKSPACE%.xcworkspace}"
    artifacts:
      - build/ios/ipa/*.ipa
    publishing:
      app_store_connect:
        auth: integration
        submit_to_testflight: true
{{< /highlight >}}

Keep in mind:

- **Publish your website first** if your mobile app uses it for data or sign-in. Installed apps connect to
  your published website. We tested an app without sign-in or a database, so such apps may need extra setup.
- **Version number:** the version users see comes from `version` in `expo/app.json`. Raise it for each new
  release in the App Store.
- **Apple features:** if your app uses a capability such as push notifications, make sure it is enabled for
  your bundle ID in your Apple Developer account.

## Further reading

- [Adding apps to Codemagic](../getting-started/adding-apps/)
- [Using codemagic.yaml](../yaml-basic-configuration/yaml-getting-started/)
- [Building an unsigned iOS app for the simulator](../yaml-code-signing/ios-simulator-builds/)
- [Ionic Capacitor apps](../yaml-quick-start/building-an-ionic-app/)
- [React Native apps](../yaml-quick-start/building-a-react-native-app/)
- [Lovable: Mobile apps](https://docs.lovable.dev/features/mobile-apps)
- [Lovable: GitHub integration](https://docs.lovable.dev/integrations/github)
- [GitHub: Creating an account](https://docs.github.com/en/get-started/start-your-journey/creating-an-account-on-github)
- [Capacitor documentation](https://capacitorjs.com/docs)
