---
title: Codemagic Patch
description: Over-the-air updates for React Native and Capacitor
meta_title: Codemagic Patch
meta_description: Codemagic Patch ships JavaScript updates to React Native and Capacitor apps, with native fingerprinting, a dashboard, webhooks, and the cmpatch CLI.
weight: 1
---

**Codemagic Patch** sends JavaScript and asset updates to installed React Native and Capacitor apps without a store release. You can run the server yourself, or Codemagic can host it.

The [Patch documentation](https://patch.codemagic.io/docs/) has the full setup and command list. For a React Native app, the short path is below.

## What you get

- Native fingerprinting for React Native. Patch records the native state of a store build and blocks an update that does not match that binary.
- A web dashboard for releases, install metrics, and team access.
- Signed webhooks for release events, so your own systems can react when an update is published, promoted, or rolled back.
- A CLI you can run locally or in CI. React Native uses `cmpatch`. Capacitor uses `cmpatch-capacitor`.

Projects that already use CodePush stay on [CodePush (Legacy)](/ota-updates/codepush/).

## Get started

Install the CLI:

{{< highlight shell "style=paraiso-dark">}}
npm install -g @codemagic/patch-cli
{{< /highlight >}}

From the app root, create the apps and deployments and wire the SDK:

{{< highlight shell "style=paraiso-dark">}}
cmpatch init
{{< /highlight >}}

`init` connects to the server (or installs one), signs you in, and creates or selects one app per platform. Each app gets `Staging` and `Production` deployments. It writes `codemagic-patch.config.json`, then wires the SDK into the project.

If the project is already linked, or setup stopped halfway, run wire on its own:

{{< highlight shell "style=paraiso-dark">}}
cmpatch wire
{{< /highlight >}}

`wire` installs the package, writes each platform's deployment key and server URLs, and connects native bundle loading. It shows the plan before it edits the project.

Manual setup, Expo prebuild, and the rest of the flags are in [Native setup](https://patch.codemagic.io/docs/setup/native-setup). Capacitor uses `cmpatch-capacitor`, which has no `init` or `wire`. That setup is in the [Patch documentation](https://patch.codemagic.io/docs/).
