---
title: Fan-out / fan-in builds
linkTitle: Fan-out / fan-in builds
description: Run independent module builds in parallel across CPU cores or multiple VMs and assemble the results in a single host app build
weight: 6
aliases:
  - /yaml-running-builds/fan-out-fan-in
keywords:
  - fan-out fan-in
  - parallel builds
  - modular Android builds
  - Gradle parallel execution
  - KMP parallel builds
  - Flutter Melos CI
  - Codemagic REST API orchestration
  - mobile monorepo CI/CD
  - super-app build pipeline
  - Gradle build cache CI
---

## Overview

Fan-out/fan-in is a build pattern where independent modules compile in parallel (the fan-out), and a subsequent step waits for all of them to complete before proceeding (the fan-in). It is the natural CI topology for any modular mobile app: compile the pieces independently, then assemble the whole.

In a sequential CI pipeline, 12 modules averaging 8 minutes each means 96 minutes of waiting before your app binary starts building — even if those modules have no dependency on each other and could all run simultaneously. Fan-out/fan-in eliminates that wait. The total pipeline time becomes the duration of the slowest single module, not the sum of all of them.

{{< mermaid >}}
flowchart TD
    trigger([Git push to main]) --> build

    subgraph build[Single build — or coordinator]
        step[Trigger module builds]
    end

    build --> modA & modB & modC

    subgraph parallel[Parallel module builds]
        modA[Module A]
        modB[Module B]
        modC[Module C]
    end

    modA & modB & modC --> fanin{All succeeded?}
    fanin -->|Yes| host[Host app build]
    fanin -->|No| fail([Pipeline failed])
{{< /mermaid >}}

This page covers three approaches. Choose based on your framework, team size, and how much parallelism you need.

| Approach | Best for | Machines used |
|---|---|---|
| [Gradle parallel execution](#approach-1-gradle-parallel-execution-android--kmp) | Android and KMP teams, any size | Single VM |
| [Melos](#approach-2-melos-flutter) | Flutter teams | Single VM |
| [Multi-machine coordinator](#approach-3-multi-machine-coordinator) | Large teams, 20+ modules, or KMP cross-platform builds | Multiple VMs |

---

## Prerequisites

| Item | Where to get it |
|---|---|
| Codemagic account | [Sign up free](https://codemagic.io/signup) |
| Multi-module Android, KMP, or Flutter monorepo | Your existing project |
| Codemagic API token (Approach 3 only) | **Personal Account → Settings → Integrations → Codemagic API → Show** |
| App ID (Approach 3 only) | Browser address bar at `https://codemagic.io/app/<APP_ID>/settings` |

---

## Approach 1: Gradle parallel execution (Android / KMP)

Gradle understands your module dependency graph. When you enable parallel execution, it compiles all modules that have no dependency on each other simultaneously — automatically, on the same VM, with no changes to your project structure or workflow configuration beyond two lines in `gradle.properties`.

This is the right starting point for any Android or KMP project with more than a handful of modules.

### Step 1: Enable parallel execution and build cache

Add the following to `gradle.properties` at the root of your repository:

{{< highlight properties "style=paraiso-dark">}}
# Build independent modules simultaneously across CPU cores
org.gradle.parallel=true

# Cache compiled task outputs — skip recompiling unchanged modules
org.gradle.caching=true

# Disable the daemon on CI (VMs are ephemeral, the daemon adds no benefit)
org.gradle.daemon=false
{{< /highlight >}}

`org.gradle.parallel=true` makes Gradle walk your dependency graph and run tasks on independent modules concurrently. `org.gradle.caching=true` enables the local build cache, which stores the output of every Gradle task keyed by a hash of its inputs. If a module and all its dependencies are unchanged since the last build, Gradle replays the cached output instead of recompiling. On Codemagic, the Gradle cache directory is preserved between builds using `cache_paths`, so cache hits carry over from run to run.

### Step 2: Configure codemagic.yaml

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  android-modular-build:
    name: Android Modular Build
    instance_type: linux_x2
    max_build_duration: 60
    environment:
      android_signing:
        - keystore_reference   # reference name from Team Settings → Code signing identities
    cache:
      cache_paths:
        # Gradle dependency and build output cache.
        # Do NOT cache ~/.gradle — only the caches subdirectory.
        - ~/.gradle/caches
        - ~/.gradle/wrapper
    triggering:
      events:
        - push
        - pull_request
      branch_patterns:
        - pattern: main
          include: true
      cancel_previous_builds: true
    scripts:
      - name: Build release AAB
        script: |
          ./gradlew bundleRelease \
            --parallel \
            --build-cache \
            --no-daemon
    artifacts:
      - app/build/outputs/bundle/**/*.aab
      - app/build/outputs/apk/**/*.apk
{{< /highlight >}}

The `--parallel`, `--build-cache`, and `--no-daemon` flags passed on the command line override any project-level settings, so you do not need to rely on `gradle.properties` alone.

### KMP variant

For Kotlin Multiplatform projects, iOS framework compilation (Kotlin/Native) requires macOS. Use `mac_mini_m2` or `mac_mini_m4` and add the Kotlin/Native toolchain cache:

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  kmp-build:
    name: KMP Build (iOS + Android)
    instance_type: mac_mini_m2
    max_build_duration: 120
    environment:
      android_signing:
        - keystore_reference
      ios_signing:
        distribution_type: app_store
        bundle_identifier: YOUR_BUNDLE_ID
      xcode: latest
    cache:
      cache_paths:
        - ~/.gradle/caches
        - ~/.gradle/wrapper
        # Kotlin/Native compiler toolchain — large download, worth caching
        - ~/.konan
    scripts:
      - name: Set up code signing
        script: xcode-project use-profiles

      - name: Build KMP shared framework and Android app
        script: |
          ./gradlew \
            :androidApp:bundleRelease \
            :shared:assembleMobileReleaseXCFramework \
            --parallel \
            --build-cache \
            --no-daemon

      - name: Build iOS app
        script: |
          xcodebuild archive \
            -workspace iosApp/iosApp.xcworkspace \
            -scheme iosApp \
            -archivePath build/iosApp.xcarchive \
            -destination "generic/platform=iOS" \
            OTHER_CODE_SIGN_FLAGS="--keychain /Users/builder/Library/Keychains/ios-build.keychain"

          xcodebuild -exportArchive \
            -archivePath build/iosApp.xcarchive \
            -exportOptionsPlist exportOptions.plist \
            -exportPath build/ios-output

    artifacts:
      - androidApp/build/outputs/bundle/**/*.aab
      - build/ios-output/**/*.ipa
{{< /highlight >}}

{{<notebox>}}
**Note:** `--parallel` in Gradle parallelises tasks across CPU cores on the same machine. On `mac_mini_m2` (8-core CPU) and `mac_mini_m4` (10-core CPU), a project with 20 independent modules can saturate all cores simultaneously. For a project with 50+ modules, or where individual module builds take 5+ minutes, consider [Approach 3](#approach-3-multi-machine-coordinator) to distribute work across multiple VMs.
{{</notebox>}}

### Remote Gradle build cache

The local build cache persists across builds on the same Codemagic workflow via `cache_paths`. For cross-run caching shared across all team members and all workflows — including local developer builds — configure a remote Gradle build cache backend.

Gradle's remote build cache uses a simple HTTP protocol. Add the following to your `settings.gradle.kts`, reading the backend URL from an environment variable:

{{< highlight kotlin "style=paraiso-dark">}}
buildCache {
    local { isEnabled = true }
    remote(HttpBuildCache::class) {
        url = uri(System.getenv("GRADLE_BUILD_CACHE_URL") ?: "")
        isPush = System.getenv("CI") != null   // Only CI agents push to the cache
        isEnabled = System.getenv("GRADLE_BUILD_CACHE_URL") != null
    }
}
{{< /highlight >}}

Set `GRADLE_BUILD_CACHE_URL` as an environment variable in your Codemagic environment group pointing at your cache backend. Any HTTP server implementing the Gradle build cache protocol works — [Hazel](https://github.com/gradle/hazel) is a popular open-source option. [Develocity](https://gradle.com/develocity/product/build-cache/) (formerly Gradle Enterprise) provides a managed remote cache with build analytics.

> ⚠️ Verify before publishing: Confirm the Hazel link is current and that the Gradle HttpBuildCache API is unchanged in the latest Gradle version.

---

## Approach 2: Melos (Flutter)

[Melos](https://melos.invertase.dev/) is the standard monorepo tool for Flutter and Dart projects. It is the Flutter equivalent of Turborepo: it runs commands across packages, executes independent packages in parallel, and supports change-aware filtering so you only process packages affected by the current commit.

### Step 1: Install and configure Melos

Add Melos as a dev dependency in the root `pubspec.yaml`:

{{< highlight yaml "style=paraiso-dark">}}
dev_dependencies:
  melos: ^7.0.0
{{< /highlight >}}

Create `melos.yaml` at the root of your repository:

{{< highlight yaml "style=paraiso-dark">}}
name: my_flutter_app

packages:
  - packages/**
  - apps/**

command:
  bootstrap:
    usePubspecOverrides: true

scripts:
  # Run tests across all packages in parallel
  test:
    run: flutter test
    exec:
      concurrency: 4
      failFast: true    # Stop all packages if any one fails

  # Run Dart analysis across all packages in parallel
  analyze:
    run: dart analyze --fatal-infos
    exec:
      concurrency: 6

  # Generate code in packages that need it (e.g. build_runner)
  generate:
    run: dart run build_runner build --delete-conflicting-outputs
    exec:
      concurrency: 4
{{< /highlight >}}

### Step 2: Configure codemagic.yaml

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  flutter-modular-build:
    name: Flutter Modular Build
    instance_type: mac_mini_m2
    max_build_duration: 120
    environment:
      flutter: stable
      xcode: latest
      cocoapods: default
      ios_signing:
        distribution_type: app_store
        bundle_identifier: YOUR_BUNDLE_ID
      android_signing:
        - keystore_reference
    cache:
      cache_paths:
        - $HOME/.pub-cache        # Dart/Flutter package cache
        - $CM_BUILD_DIR/.dart_tool  # Dart tooling cache
    triggering:
      events:
        - push
        - pull_request
      branch_patterns:
        - pattern: main
          include: true
      cancel_previous_builds: true
    scripts:
      - name: Install Melos
        script: dart pub global activate melos

      - name: Bootstrap workspace
        script: melos bootstrap

      - name: Analyze changed packages
        script: |
          # On PR builds, compare against the target branch.
          # On push builds, compare against origin/main.
          BASE_REF="${CM_PULL_REQUEST_BASE_BRANCH:-origin/main}"
          melos exec \
            --diff="$BASE_REF...HEAD" \
            --concurrency=6 \
            -- dart analyze --fatal-infos

      - name: Test changed packages
        script: |
          BASE_REF="${CM_PULL_REQUEST_BASE_BRANCH:-origin/main}"
          melos exec \
            --diff="$BASE_REF...HEAD" \
            --concurrency=4 \
            --dir-exists=test \
            -- flutter test

      - name: Set up iOS code signing
        script: xcode-project use-profiles

      - name: Build iOS
        script: |
          cd apps/flutter_app
          flutter build ipa --release \
            --export-options-plist=/Users/builder/export_options.plist

      - name: Build Android
        script: |
          cd apps/flutter_app
          flutter build appbundle --release

    artifacts:
      - build/ios/ipa/*.ipa
      - apps/flutter_app/build/app/outputs/bundle/**/*.aab
{{< /highlight >}}

{{<notebox>}}
**Note:** The `--diff` flag compares the working tree against a git ref and includes only packages with changed files. It also includes packages that *depend* on a changed package — if `analytics_repository` changes and `user_repository` depends on it, both are included. This is Melos's equivalent of Nx's `affected` computation.
{{</notebox>}}

{{<notebox>}}
💡 **Tip:** `melos exec` with `--diff` and `--concurrency` runs analysis and tests for changed packages simultaneously. On a `mac_mini_m4` with 10 cores, 10 packages can be analysed at once. For very large projects with dozens of packages where even parallel single-VM testing is too slow, see [Approach 3](#approach-3-multi-machine-coordinator).
{{</notebox>}}

---

## Approach 3: Multi-machine coordinator

This approach uses the Codemagic REST API to start multiple independent build workflows simultaneously, each on its own VM, and assembles the results when all complete.

It is the right choice when:
- Your Gradle or Melos single-VM parallel builds are still too slow (typically 20+ modules with multi-minute individual build times)
- You are building a KMP project where iOS framework compilation and Android builds should run on separate machines simultaneously
- You need independently observable per-module build results for debugging or CI attribution

### How it works

1. A `coordinator` workflow triggers on a git push.
2. It calls `POST /builds` for each module workflow simultaneously via the REST API.
3. It polls each build until completion.
4. If all module builds succeed, it triggers the host app build, injecting artifact URLs or status signals as environment variables.
5. If any module fails, the coordinator exits immediately with a non-zero code.

### Configuring environment variables

Add these to an environment variable group (for example, `orchestration_credentials`):

| Variable | Required | Description |
|---|---|---|
| `CM_API_TOKEN` | Yes | Codemagic API token. Mark as **Secret**. |
| `CM_APP_ID` | Yes | App ID of the repository containing the module workflows. |
| `CM_TEAM_ID` | Yes | Your Codemagic team ID, from the URL at `https://codemagic.io/teams/<TEAM_ID>/`. |

### Step 1: Define module workflows

Each module workflow is a standard build workflow. Its `id` must be stable because the coordinator references it by name. Add a `when: changeset` block so that a module workflow skips itself automatically if none of its source files changed — saving concurrency slots on incremental pushes.

The examples below show three realistic module types. Adjust build commands and artifact paths to match your project structure.

#### Android feature module

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  build-feature-foryou:
    name: Build feature:forYou
    instance_type: linux_x2
    # Skip this build if nothing in this module changed since the last
    # successful build. The build is still triggered and provisioned —
    # it exits early with a 'skipped' status.
    when:
      changeset:
        includes:
          - 'feature/foryou/**'
          - 'core/**'            # also rebuild if shared core modules changed
    environment:
      groups:
        - orchestration_credentials
    cache:
      cache_paths:
        - ~/.gradle/caches
        - ~/.gradle/wrapper
    scripts:
      - name: Build and test feature:forYou
        script: |
          ./gradlew \
            :feature:foryou:assembleRelease \
            :feature:foryou:test \
            --parallel \
            --build-cache \
            --no-daemon
    artifacts:
      - feature/foryou/build/outputs/**/*.aar
{{< /highlight >}}

#### KMP shared module (iOS + Android)

This workflow compiles the KMP shared module for both targets simultaneously on a macOS VM. The iOS XCFramework and Android AAR are produced in a single build and collected as artifacts, ready to be consumed by the platform-specific host app builds.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  build-shared-module:
    name: Build KMP shared module
    instance_type: mac_mini_m2   # macOS required for Kotlin/Native iOS compilation
    when:
      changeset:
        includes:
          - 'shared/**'
    environment:
      groups:
        - orchestration_credentials
    cache:
      cache_paths:
        - ~/.gradle/caches
        - ~/.gradle/wrapper
        - ~/.konan              # Kotlin/Native compiler toolchain
    scripts:
      - name: Compile shared module for all targets
        script: |
          ./gradlew \
            :shared:assembleRelease \
            :shared:assembleMobileReleaseXCFramework \
            --parallel \
            --build-cache \
            --no-daemon
    artifacts:
      - shared/build/outputs/**/*.aar
      - shared/build/XCFrameworks/**/*.xcframework
{{< /highlight >}}

#### Parameterised workflow (many identical modules)

For large projects with many feature modules that follow the same build pattern, one parameterised workflow can replace dozens of near-identical workflow definitions. The coordinator passes `FEATURE_MODULE` and `MODULE_PATH` at trigger time.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  build-feature-generic:
    name: Build feature module (parameterised)
    instance_type: linux_x2
    when:
      changeset:
        # Watches all feature modules — more broad than per-module, but
        # avoids needing a separate changeset config per module.
        # For precise per-module filtering, use dedicated workflows instead.
        includes:
          - 'feature/**'
    environment:
      groups:
        - orchestration_credentials
      vars:
        # Defaults allow manual test runs from the UI.
        # Coordinator overrides these at trigger time.
        FEATURE_MODULE: "feature:search"
        MODULE_PATH: "feature/search"
    cache:
      cache_paths:
        - ~/.gradle/caches
        - ~/.gradle/wrapper
    scripts:
      - name: Build and test module
        script: |
          ./gradlew \
            :${FEATURE_MODULE}:assembleRelease \
            :${FEATURE_MODULE}:test \
            --parallel \
            --build-cache \
            --no-daemon

          # Copy artifact to a fixed output path so the glob below can find it
          mkdir -p build/module-output
          find "${MODULE_PATH}/build/outputs" -name "*.aar" \
            -exec cp {} build/module-output/ \;
    artifacts:
      - build/module-output/*.aar
{{< /highlight >}}

{{<notebox>}}
**Note:** A `skipped` build still provisions a VM, clones the repository, and evaluates the `changeset` condition before exiting. It does not prevent VM allocation — it exits early once Codemagic determines nothing relevant changed. The coordinator treats `skipped` as a success and moves on without collecting an artifact for that module.
{{</notebox>}}

### Step 2: Write the coordinator script

Save this as `ci/orchestrate.py` in your repository. Python 3 is pre-installed on all Codemagic instance types.

{{< highlight python "style=paraiso-dark">}}
#!/usr/bin/env python3
"""
Fan-out / fan-in coordinator for Codemagic.

Triggers module builds in parallel via the REST API, waits for all to
complete, collects artifact URLs, and triggers the host app build with
those URLs injected as environment variables.

Required environment variables:
  CM_API_TOKEN   - Codemagic API token (mark as Secret)
  CM_APP_ID      - Codemagic App ID for this repository
  CM_TEAM_ID     - Codemagic team ID
  CM_BRANCH      - Branch to build (set automatically by Codemagic)
"""

import os, sys, json, time, urllib.request, urllib.error

# --- CONFIGURATION ---
# Each entry is a dict with:
#   workflow_id   - must match the key in codemagic.yaml exactly
#   artifact_ext  - file extension of the artifact this workflow produces
#   env           - (optional) extra variables passed at trigger time
MODULE_BUILDS = [
    {
        "workflow_id":  "build-feature-foryou",
        "artifact_ext": ".aar",
    },
    {
        "workflow_id":  "build-shared-module",
        "artifact_ext": ".xcframework",
    },
    # Parameterised workflow: same workflow_id, different runtime variables
    {
        "workflow_id":  "build-feature-generic",
        "artifact_ext": ".aar",
        "env": {"FEATURE_MODULE": "feature:search", "MODULE_PATH": "feature/search"},
    },
    {
        "workflow_id":  "build-feature-generic",
        "artifact_ext": ".aar",
        "env": {"FEATURE_MODULE": "feature:trending", "MODULE_PATH": "feature/trending"},
    },
    # Add more modules here. For additional parameterised modules, duplicate
    # the last entry and change FEATURE_MODULE / MODULE_PATH.
]

HOST_WORKFLOW_ID  = "build-host-app"
POLL_INTERVAL     = 30       # seconds between status checks
TIMEOUT_SECONDS   = 7200     # 2 hours maximum wait
TERMINAL_STATUSES = {"finished", "failed", "canceled", "timeout", "skipped"}

API_BASE    = "https://api.codemagic.io"
API_V3_BASE = "https://codemagic.io/api/v3"

def get_env(name):
    value = os.environ.get(name)
    if not value:
        print(f"ERROR: Required environment variable '{name}' is not set.")
        sys.exit(1)
    return value

def api_request(method, url, data=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["x-auth-token"] = token
    body = json.dumps(data).encode() if data else None
    req  = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        print(f"HTTP {e.code} for {method} {url}: {e.read().decode()}")
        raise

def trigger_build(app_id, workflow_id, branch, token, extra_env=None):
    payload = {"appId": app_id, "workflowId": workflow_id, "branch": branch}
    if extra_env:
        payload["environment"] = {"variables": extra_env}
    result   = api_request("POST", f"{API_BASE}/builds", data=payload, token=token)
    build_id = result.get("buildId")
    if not build_id:
        print(f"ERROR: No buildId returned for {workflow_id}. Response: {result}")
        sys.exit(1)
    print(f"  Triggered {workflow_id} → {build_id}")
    return build_id

def get_build(build_id, team_id, token):
    url    = f"{API_V3_BASE}/teams/{team_id}/builds?id={build_id}"
    result = api_request("GET", url, token=token)
    builds = result.get("data", [])
    return builds[0] if builds else {"status": "initializing", "artifacts": []}

def wait_for_builds(build_ids, team_id, token):
    """Poll until all builds reach a terminal status. Abort on any failure."""
    pending = set(build_ids)
    results = {}
    elapsed = 0
    while pending:
        if elapsed >= TIMEOUT_SECONDS:
            print(f"ERROR: Timed out after {TIMEOUT_SECONDS}s. Still pending: {pending}")
            sys.exit(1)
        time.sleep(POLL_INTERVAL)
        elapsed += POLL_INTERVAL
        for bid in list(pending):
            build  = get_build(bid, team_id, token)
            status = build.get("status", "unknown")
            if status in TERMINAL_STATUSES:
                pending.discard(bid)
                results[bid] = build
                print(f"  Build {bid} → {status}")
                if status not in {"finished", "skipped"}:
                    print(f"ERROR: Build {bid} ended with '{status}'. Aborting.")
                    sys.exit(1)
        if pending:
            print(f"  Waiting ({elapsed}s elapsed, {len(pending)} build(s) still running)...")
    return results

def extract_artifact_url(build_result, ext):
    for artifact in build_result.get("artifacts", []):
        if artifact.get("name", "").endswith(ext):
            return artifact.get("short_lived_download_url")
    return None

def main():
    token   = get_env("CM_API_TOKEN")
    app_id  = get_env("CM_APP_ID")
    branch  = get_env("CM_BRANCH")
    team_id = get_env("CM_TEAM_ID")

    # FAN OUT: trigger all module builds simultaneously
    print(f"\n=== Fanning out to {len(MODULE_BUILDS)} module build(s) on '{branch}' ===")
    triggered = []
    for module in MODULE_BUILDS:
        wf_id    = module["workflow_id"]
        extra    = module.get("env")
        build_id = trigger_build(app_id, wf_id, branch, token, extra_env=extra)
        triggered.append((build_id, module))

    # WAIT: poll until every module build is done
    print("\n=== Waiting for all module builds ===")
    build_id_map = {build_id: module for build_id, module in triggered}
    results      = wait_for_builds(list(build_id_map.keys()), team_id, token)

    # COLLECT artifacts — skipped builds produce no artifact and are silently skipped
    print("\n=== Collecting artifact URLs ===")
    artifact_env = {}
    for build_id, result in results.items():
        module = build_id_map[build_id]
        wf_id  = module["workflow_id"]
        if result.get("status") == "skipped":
            print(f"  {wf_id} was skipped (no changes detected) — no artifact")
            continue
        ext = module.get("artifact_ext", ".aar")
        url = extract_artifact_url(result, ext)
        if not url:
            print(f"ERROR: No {ext} artifact found for {wf_id} (build {build_id})")
            sys.exit(1)
        key = wf_id.upper().replace("-", "_").replace("BUILD_", "") + "_ARTIFACT_URL"
        artifact_env[key] = url
        print(f"  {key} = {url[:60]}...")

    # FAN IN: trigger host app build with all artifact URLs
    print(f"\n=== Fanning in: triggering {HOST_WORKFLOW_ID} ===")
    trigger_build(app_id, HOST_WORKFLOW_ID, branch, token, extra_env=artifact_env)
    print("\n=== Done. All module builds succeeded. Host build triggered. ===")

if __name__ == "__main__":
    main()
{{< /highlight >}}

### Step 3: Define coordinator and host app workflows

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- COORDINATOR ---
  # Triggered by git push. Runs no builds itself — orchestrates via API.
  # Linux is sufficient: the coordinator only runs a Python script.
  coordinator:
    name: Coordinator (fan-out / fan-in)
    instance_type: linux_x2
    max_build_duration: 180   # Must exceed the longest expected full-run time
    environment:
      groups:
        - orchestration_credentials   # CM_API_TOKEN, CM_APP_ID, CM_TEAM_ID
    triggering:
      events:
        - push
      branch_patterns:
        - pattern: main
          include: true
      cancel_previous_builds: true
    scripts:
      - name: Run fan-out / fan-in orchestration
        script: python3 ci/orchestrate.py

  # --- HOST APP (Android) ---
  # API-triggered only — no triggering block.
  # Receives module artifact URLs as environment variables.
  build-host-app:
    name: Build Host App
    instance_type: linux_x2
    max_build_duration: 60
    environment:
      groups:
        - orchestration_credentials
      android_signing:
        - keystore_reference
      vars:
        # Defaults allow manual test runs. Coordinator overrides at runtime.
        FEATURE_FORYOU_ARTIFACT_URL: ""
        SHARED_MODULE_ARTIFACT_URL: ""
        FEATURE_GENERIC_ARTIFACT_URL: ""
    scripts:
      - name: Download module artifacts
        script: |
          mkdir -p artifacts/modules
          for VAR in \
            FEATURE_FORYOU_ARTIFACT_URL \
            SHARED_MODULE_ARTIFACT_URL \
            FEATURE_GENERIC_ARTIFACT_URL; do
            URL="${!VAR}"
            [ -z "$URL" ] && echo "INFO: $VAR is empty — skipping" && continue
            FILENAME=$(basename "$URL" | cut -d'?' -f1)
            echo "Downloading $FILENAME..."
            curl -fsSL "$URL" -o "artifacts/modules/$FILENAME"
          done

      - name: Build host app with pre-built module artifacts
        script: |
          # Point Gradle at the local Maven repo containing the pre-built AARs.
          # Your build.gradle should reference localModules as a repository.
          cp artifacts/modules/*.aar localModules/
          ./gradlew :app:bundleRelease \
            --build-cache \
            --no-daemon

    artifacts:
      - app/build/outputs/bundle/**/*.aab
{{< /highlight >}}

{{<notebox>}}
**Note:** The `short_lived_download_url` returned by the v3 API expires after a limited window.

⚠️ Verify before publishing: Confirm the exact expiry window of `short_lived_download_url` and add it here. For pipelines where the host app build may be delayed by concurrency queuing, publish module artifacts to a stable store (S3, Artifactory, Nexus) in the module workflow and pass a stable URL to the host build instead.
{{</notebox>}}

---

## Choosing an approach

**Start with Approach 1 or 2.** For most teams, enabling Gradle `--parallel` and the build cache on a single VM provides a 30–60% build time reduction immediately, with no external services and no coordination complexity. Add `cache_paths` for `~/.gradle/caches` and Gradle handles the rest.

**Move to Approach 3 when:**
- Single-VM parallel builds are still too slow — typically when individual module builds take 5+ minutes and you have 15+ modules
- You are building KMP and want iOS framework compilation (macOS) and Android module builds (Linux) to run simultaneously on separate machines
- You need per-module build status visibility for CI attribution across large multi-team projects

For KMP specifically, Approach 3 provides a strong argument for Codemagic even beyond speed: iOS framework compilation via Kotlin/Native requires macOS and Xcode. Codemagic's Apple Silicon Mac mini VMs (M2 and M4) are the natural home for this workload.

| | Approach 1: Gradle | Approach 2: Melos | Approach 3: Multi-machine |
|---|---|---|---|
| **Framework** | Android, KMP | Flutter | Any |
| **Machines used** | 1 | 1 | N (one per module group) |
| **External services needed** | None (or optional remote cache) | None | None |
| **Setup complexity** | Low | Low | Medium |
| **Per-module build visibility** | ❌ | ❌ | ✅ |
| **iOS + Android in parallel** | ⚠️ (sequential on one machine) | ⚠️ (sequential on one machine) | ✅ |
| **Scales to 50+ modules** | ⚠️ (CPU-bound) | ⚠️ (CPU-bound) | ✅ |

---

## Handling failures

**A module build fails (Approach 3).** The coordinator exits non-zero immediately. The host app build is never triggered. Add a Slack or email notification in the coordinator workflow's `publishing` section to alert the relevant team.

**The coordinator times out.** Set `max_build_duration` on the coordinator generously — it must cover the full time from triggering module builds to the host build being dispatched, not just the coordinator script's own execution time.

**An artifact URL expires (Approach 3).** The `short_lived_download_url` has a limited validity window. For production pipelines, publish module artifacts to a stable external store in each module workflow's `publishing` step and pass a stable URL to the host build instead.

---

## Further reading

- [Starting builds automatically — changeset conditions](https://docs.codemagic.io/yaml-running-builds/starting-builds-automatically/)
- [Codemagic REST API — Builds](https://docs.codemagic.io/rest-api/builds/)
- [Environment variable groups](https://docs.codemagic.io/yaml-basic-configuration/configuring-environment-variables/)
- [Dependency caching](https://docs.codemagic.io/knowledge-codemagic/caching/)
- [Monorepo support in Codemagic](https://docs.codemagic.io/partials/monorepo-apps/)
- [Google: Now in Android — multi-module reference project](https://github.com/android/nowinandroid)
- [Melos documentation](https://melos.invertase.dev/)
- [Gradle Build Cache](https://docs.gradle.org/current/userguide/build_cache.html)
- [Gradle parallel project execution](https://docs.gradle.org/current/userguide/multi_project_configuration_and_execution.html#parallel_execution)