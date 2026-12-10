---
title: Codemagic Patch
description: Over-the-air updates for React Native and Capacitor
meta_title: Codemagic Patch
meta_description: Codemagic Patch ships over-the-air updates to React Native and Capacitor apps, with native fingerprinting, a dashboard, webhooks, and the cmpatch CLI.
weight: 1
---

**Codemagic Patch** sends updates to installed apps without a store release. A React Native update is JavaScript and assets. A Capacitor update is the built web directory: HTML, CSS, and JavaScript. You can run the server yourself, or Codemagic can host it.

The [Patch documentation](https://patch.codemagic.io/docs/) has the full setup and command list. For a React Native app, the short path is below.

## What you get

- Native fingerprinting for React Native. The fingerprint is a hash of the native project. Patch stores one per deployment and binary version, from `cmpatch binary register` on a store build or from the first release to that version. A later release whose hash disagrees is blocked when you publish it. Override that with `--allow-fingerprint-mismatch`, or confirm the prompt when you publish locally.
- A web dashboard for releases, adoption, downloads, `Applied`, and `Ready`, plus team access.
- Signed webhooks for release events, so your own systems can react when an update is published, promoted, or rolled back.
- A CLI you can run locally or in CI. React Native uses `cmpatch`. Capacitor uses `cmpatch-capacitor`.

Projects that already use CodePush stay on [CodePush (Legacy)](/ota-updates/codepush/).

## Get started

Install the CLI:

{{< highlight shell "style=paraiso-dark">}}
npm install -g @codemagic/patch-cli
{{< /highlight >}}

Sign in to Patch hosted by Codemagic:

{{< highlight shell "style=paraiso-dark">}}
cmpatch login --server-url https://ota.codemagicpatch.dev
{{< /highlight >}}

From the app root, create the apps and deployments and wire the SDK:

{{< highlight shell "style=paraiso-dark">}}
cmpatch init
{{< /highlight >}}

`init` creates or selects one app per platform. Each app gets `Staging` and `Production` deployments. It writes `codemagic-patch.config.json`, then wires the SDK into the project. If you run your own server, `init` can connect to that server or install one and sign you in. That setup is in the [Patch documentation](https://patch.codemagic.io/docs/).

If the project is already linked, or setup stopped halfway, run wire on its own:

{{< highlight shell "style=paraiso-dark">}}
cmpatch wire
{{< /highlight >}}

`wire` installs the package, writes each platform's deployment key and server URLs, and connects native bundle loading. It shows the plan before it edits the project.

Manual setup and Expo prebuild are in [Native setup](https://patch.codemagic.io/docs/setup/native-setup). Flags for `init` and `wire` are in `cmpatch wire --help` and the [CLI reference](https://patch.codemagic.io/docs/reference/cli-reference). Capacitor uses `cmpatch-capacitor`, which has no `init` or `wire`. That setup is in [Native setup for Capacitor](https://patch.codemagic.io/docs/setup/native-setup-capacitor).
