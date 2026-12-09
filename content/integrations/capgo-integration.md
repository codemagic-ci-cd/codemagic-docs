---
title: Capgo integration
description: How to integrate your workflows with Capgo using codemagic.yaml
weight: 5
---

[Capgo](https://capgo.app/) is a Capacitor live-update option you can wire into your Codemagic workflows. It allows you to deploy live updates for Capacitor apps after they have been published to the App Store or Google Play. 

A sample project that shows how to configure Capgo integration is available [in our Sample projects repository](https://github.com/codemagic-ci-cd/codemagic-sample-projects/tree/main/integrations/capgo_integration_demo_project).

## Configuring Capgo in Codemagic

### Configure environment variables

In order to get live updates in your Capgo account via Codemagic, you need to complete the following steps:

1. Sign up with [Capgo](https://capgo.app/) to get your API key.
2. Open your Codemagic app settings, and go to the **Environment variables** tab.
3. Enter the desired **_Variable name_**, e.g. `CAPGO_TOKEN`.
4. Copy and paste the Capgo API key as **_Variable value_**.
5. Enter the variable group name, e.g. **_capgo_credentials_**. Click the button to create the group.
6. Make sure the **Secret** option is selected.
7. Click the **Add** button to add the variable.
8. Add the variable group to your `codemagic.yaml` file
{{< highlight yaml "style=paraiso-dark">}}
  environment:
    groups:
      - capgo_credentials
{{< /highlight >}}


### Configure your project

There are two ways of configuring your Capacitor project with Capgo: automatic and manual.

#### Automatic mode

Enable it by running the following command with your CAPGO_TOKEN:

`npx @capgo/cli init [CAPGO_TOKEN]`

#### Manual mode

1. Add the Capgo plugin to your packages. Use the plugin major version that matches your Capacitor major version, for example for Capacitor 9:

`npm i @capgo/capacitor-updater@9`

2. Modify your Capacitor project by adding the following in your **capacitor.config.json** (or the `plugins` section of **capacitor.config.ts**). You can also set a `version` key in the same block; if you don't, the plugin reads the version from the native app.

{{< highlight json "style=paraiso-dark">}}
{
  "plugins": {
    "CapacitorUpdater": {
      "autoUpdate": true
    }
  }
}
{{< /highlight >}}

3. In your app's entry file (for example `main.ts` or `index.tsx`), tell the plugin that the app started correctly:

{{< highlight TypeScript "style=paraiso-dark">}}
import { CapacitorUpdater } from '@capgo/capacitor-updater'

CapacitorUpdater.notifyAppReady()
{{< /highlight >}}


### Configure `codemagic.yaml`

Add the following scripts to your `codemagic.yaml` file to build your web app and upload it to Capgo. The upload uses the `webDir` from your Capacitor config, so build the web app first:

{{< highlight yaml "style=paraiso-dark">}}
  scripts:
    - name: Install npm dependencies
      script: npm ci
    - name: Build the web app
      script: npm run build
    - name: Upload to Capgo
      script: | 
        npx @capgo/cli@latest bundle upload --apikey "$CAPGO_TOKEN" --channel production
{{< /highlight >}}

The `--channel` option decides which devices receive the update. If the channel is public, all users on that channel get it.

As soon as users start installing app versions on their devices, a device list will be visible in the Capgo UI. You can choose any one of them in order to let specific groups of users know about updates shipped with version uploads.
