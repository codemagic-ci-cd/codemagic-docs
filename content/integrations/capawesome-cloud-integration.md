---
title: Capawesome Cloud integration
description: How to integrate your workflows with Capawesome Cloud using codemagic.yaml
weight: 4
---

[Capawesome Cloud](https://capawesome.io/cloud/) is a powerful platform that provides a suite of tools to help you deploy [Live Updates](https://capawesome.io/blog/announcing-the-capacitor-live-update-plugin/) to your [Capacitor](https://capacitorjs.com/) apps after they have been published to the App Store or Google Play.

## Configure access to Capawesome Cloud

Follow these steps to configure access to Capawesome Cloud:

1. Sign up with [Capawesome Cloud](https://cloud.capawesome.io) and generate a new token via the [Settings](https://cloud.capawesome.io/settings/tokens) page
2. Open your Codemagic app settings, and go to the **Environment variables** tab.
3. Enter the desired **_Variable name_**, e.g. `CAPAWESOME_TOKEN`.
4. Copy and paste the Capawesome Cloud token string as **_Variable value_**.
5. Enter the variable group name, e.g. **_capawesome_credentials_**. Click the button to create the group.
6. Make sure the **Secret** option is selected.
7. Click the **Add** button to add the variable.
8. Add the variable group to your `codemagic.yaml` file

{{< highlight yaml "style=paraiso-dark">}}
  environment:
    groups:
      - capawesome_credentials
{{< /highlight >}}

## Deploy a Live Update to Capawesome Cloud

The Capawesome Cloud CLI reads the token from the `CAPAWESOME_TOKEN` environment variable, so you don't need a separate login step. Build your web app first, then upload the output folder:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Install npm dependencies
      script: npm ci
    - name: Build the web app
      script: npm run build
    - name: Deploy to Capawesome Cloud
      script: | 
        npx @capawesome/cli@latest apps:liveupdates:upload \
          --app-id <app-id> \
          --path <path-to-bundle> \
          --channel <channel-name> \
          --yes
{{< /highlight >}}

Make sure to replace `<app-id>` with the ID of your app on Capawesome Cloud and `<path-to-bundle>` with the folder your web build writes to (your Capacitor `webDir`, e.g. `www` or `dist`).

The [Channel](https://capawesome.io/cloud/live-updates/channels/) lets you restrict live updates to specific versions of your app and prevent incompatible updates. You can also limit a bundle to a range of native versions with options such as `--android-min` and `--ios-min`.

The Capawesome Cloud CLI then automatically creates a zip archive of the bundle and uploads it to the Capawesome Cloud where it becomes immediately available for download.
