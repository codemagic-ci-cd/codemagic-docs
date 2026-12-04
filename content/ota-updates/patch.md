---
title: Codemagic Patch
description: Over-the-air updates for React Native and Capacitor
meta_title: Codemagic Patch
meta_description: Codemagic Patch ships JavaScript updates to React Native and Capacitor apps, with native fingerprinting, a dashboard, webhooks, and the cmpatch CLI.
weight: 1
---

**Codemagic Patch** sends JavaScript and asset updates to installed React Native and Capacitor apps without a store release. You can run the server yourself, or Codemagic can host it.

Setup, SDK wiring, and the full command list are in the [Patch documentation](https://patch.codemagic.io/docs/).

## What you get

- Native fingerprinting for React Native. Patch records the native state of a store build and blocks an update that does not match that binary.
- A web dashboard for releases, install metrics, and team access.
- Signed webhooks for release events, so your own systems can react when an update is published, promoted, or rolled back.
- A CLI you can run locally or in CI. React Native uses `cmpatch`. Capacitor uses `cmpatch-capacitor`.

Projects that already use CodePush stay on [CodePush (Legacy)](/ota-updates/codepush/).

## Use cmpatch

Install the CLI:

{{< highlight shell "style=paraiso-dark">}}
npm install -g @codemagic/patch-cli
{{< /highlight >}}

Sign in. This opens a browser to approve access:

{{< highlight shell "style=paraiso-dark">}}
cmpatch login
{{< /highlight >}}

`cmpatch --help` lists the commands in the version you installed. For Capacitor, install guidance and `cmpatch-capacitor` are in the [Patch documentation](https://patch.codemagic.io/docs/).
