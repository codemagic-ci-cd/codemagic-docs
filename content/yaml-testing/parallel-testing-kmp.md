---
title: Running KMP iOS and Android tests in parallel
linkTitle: Parallel KMP tests
description: Run Kotlin Multiplatform iOS tests on a Mac and Android tests on Linux at the same time, with one merged test report
weight: 9
keywords:
  - Kotlin Multiplatform CI
  - KMP iOS tests macOS
  - KMP Android tests Linux
  - parallel iOS and Android tests
  - merge JUnit reports
  - iosSimulatorArm64Test
---

Kotlin/Native tests for iOS need macOS, while Android host tests run on any machine. On one Mac they run one after the other. This page shows how to run them at the same time on two machines, iOS on a Mac and Android on Linux, and publish one merged test report. It builds on [Parallel testing on multiple machines](/yaml-testing/parallel-testing/), which explains the coordinator, the REST API calls and failure handling.

Every configuration on this page comes from the [Kotlin Multiplatform sample project](https://github.com/codemagic-ci-cd/parallel-testing-kmp-sample), where it ran on Codemagic.

## Prerequisites

| Item | Where to get it |
|---|---|
| A KMP module with Android and iOS targets | The sample uses the [Android Gradle library plugin for KMP](https://developer.android.com/kotlin/multiplatform/plugin) (`com.android.kotlin.multiplatform.library`, AGP 9) with host tests enabled, and the `iosSimulatorArm64` target. |
| Codemagic API token in a variable group | See [Configuring environment variables](/yaml-testing/parallel-testing/#configuring-environment-variables). |
| `ci/fan_out.py` in your repository | See [The coordinator script](/yaml-testing/parallel-testing/#the-coordinator-script). |

The sample's test tasks are `:shared:testAndroidHostTest` for Android and `:shared:iosSimulatorArm64Test` for iOS. Gradle writes their JUnit XML to `shared/build/test-results/<task name>/`.

## Start with one machine

A Mac can run both platforms. Gradle runs the two test tasks one after the other, and `--continue` makes sure the iOS tests still run when an Android test fails:

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- SINGLE MACHINE ---
  # Android and iOS tests one after the other on a Mac. Simple, but the total
  # time is the sum of both platforms.
  kmp-tests-single-machine:
    name: KMP tests (single machine)
    instance_type: mac_mini_m2
    max_build_duration: 60
    environment:
      java: 21
      xcode: latest
    cache:
      cache_paths:
        - $HOME/.gradle/caches
        - $HOME/.konan
    scripts:
      - name: Test Android and iOS
        script: |
          ./gradlew :shared:testAndroidHostTest :shared:iosSimulatorArm64Test --continue
        test_report: shared/build/test-results/**/*.xml
{{< /highlight >}}

## Run iOS and Android tests in parallel

The coordinator runs on Linux. It starts the iOS tests as a child build on a Mac, runs the Android tests itself, then waits for the iOS build and merges both results.

{{< mermaid >}}
flowchart LR
    push([Push or pull request]) --> coord[Coordinator on Linux<br/>Android host tests]
    coord -->|POST /api/v3/apps/APP_ID/builds<br/>instance_type: mac_mini_m2<br/>PLATFORM=ios| ios[Child build on a Mac<br/>iOS simulator tests]
    ios -->|JUnit artifact| merge[Merged test report<br/>in the coordinator]
    coord --> merge
{{< /mermaid >}}

### One workflow for both platforms

`ci/run_platform_tests.sh` runs one platform's test task and copies the JUnit XML that Gradle writes to `test-results/<platform>/`. It keeps the test task's exit code, so a failing test still fails the build, but only after the results are collected:

{{< highlight bash "style=paraiso-dark">}}
#!/usr/bin/env bash
# Runs the shared module's tests for one platform and copies the JUnit XML to
# test-results/<platform>/ so the coordinator and test_report can find it.
set -uo pipefail

case "$1" in
  android) task=":shared:testAndroidHostTest" ;;
  ios)     task=":shared:iosSimulatorArm64Test" ;;
  *)       echo "Unknown platform '$1' (expected android or ios)"; exit 2 ;;
esac

status=0
./gradlew "$task" --continue || status=$?

mkdir -p "test-results/$1"
find shared/build/test-results -name '*.xml' -exec cp {} "test-results/$1/" \;
echo "Collected $(ls "test-results/$1" | wc -l | tr -d ' ') JUnit file(s) for $1"
exit $status
{{< /highlight >}}

The `kmp-platform-tests` workflow runs it for the platform in `PLATFORM`. It declares Linux and `PLATFORM: android`; the coordinator overrides both when it starts the iOS run:

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- PLATFORM TESTS ---
  # One workflow for both platforms. The coordinator starts it through the
  # REST API with PLATFORM=ios and instance_type mac_mini_m2, overriding the
  # Linux defaults below.
  kmp-platform-tests:
    name: KMP platform tests
    instance_type: linux_x2
    max_build_duration: 45
    environment:
      java: 21
      xcode: latest
      groups:
        - codemagic_api # used to cancel this build if its coordinator stops
      vars:
        PLATFORM: android
    cache:
      cache_paths:
        - $HOME/.gradle/caches
        - $HOME/.konan
    scripts:
      # Codemagic runs no steps in a canceled build, so the coordinator can't
      # cancel its children. Each child cancels itself instead once its
      # coordinator is no longer running.
      - name: Stop when the coordinator stops
        script: python3 ci/fan_out.py watch-parent
      - name: Check out the coordinator's commit
        script: ci/checkout_commit.sh
      - name: Run tests
        script: ci/run_platform_tests.sh "$PLATFORM"
        test_report: test-results/*/*.xml
    artifacts:
      - test-results/*/*.xml
{{< /highlight >}}

### The coordinator workflow

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- COORDINATOR ---
  # Runs on Linux: starts the iOS tests on a Mac, runs the Android tests
  # itself, then merges both results into one report.
  kmp-tests:
    name: KMP tests (Android + iOS in parallel)
    instance_type: linux_x2
    max_build_duration: 60
    environment:
      java: 21
      groups:
        - codemagic_api # CODEMAGIC_API_TOKEN
      vars:
        FAN_OUT_TIMEOUT: 2400 # cancel the iOS build if it runs longer than 40 minutes
    cache:
      cache_paths:
        - $HOME/.gradle/caches
    # Pushes to main and pull requests into main. Pushes to other branches
    # don't start a run, so an open pull request isn't tested twice.
    triggering:
      events:
        - push
        - pull_request
      branch_patterns:
        - pattern: main
          include: true
          source: false # for pull requests, match the target branch
    scripts:
      - name: Start iOS test build
        script: python3 ci/fan_out.py start --plan ci/fan-out-plan.json
      - name: Run Android tests on this machine
        script: ci/run_platform_tests.sh android
        # Keep going so the wait step always runs and reports every failure.
        ignore_failure: true
      - name: Wait for iOS tests and merge results
        script: |
          python3 ci/fan_out.py wait \
            --local-name android \
            --local-results "test-results/android/*.xml" \
            --output test-results/merged/fan-out-merged.xml
        test_report: test-results/merged/fan-out-merged.xml
    artifacts:
      - test-results/merged/fan-out-merged.xml
{{< /highlight >}}

`ci/fan-out-plan.json` describes the iOS build:

{{< highlight json "style=paraiso-dark">}}
{
  "priority": 5,
  "children": [
    {
      "name": "ios",
      "workflow_id": "kmp-platform-tests",
      "instance_type": "mac_mini_m2",
      "variables": { "PLATFORM": "ios" }
    }
  ]
}
{{< /highlight >}}

When both platforms pass, the wait step prints:

{{< highlight text "style=paraiso-dark">}}
Waiting for 1 child build(s), timeout 2400s
  ios: finished on mac_mini_m2 at ab223a1075fb85ac266dbae415ee1403b4f3915e

Results by build:
  android        tests=10    failures=0    errors=0    skipped=0    time=47ms
  ios            tests=10    failures=0    errors=0    skipped=0    time=3ms
  TOTAL          tests=20    failures=0    errors=0    skipped=0    time=50ms
Merged report: test-results/merged/fan-out-merged.xml

All child builds finished and all tests passed.
{{< /highlight >}}

The times are the test durations recorded in the JUnit files, so they don't include compiling or starting the simulator. The sample's tests take a few milliseconds each.

The coordinator's wait step shows one report with every suite prefixed by its platform, such as `[android] sample.CartTest` and `[ios] sample.CartTest`. When a test fails on both platforms, the report shows both failures and the coordinator fails, even though its own Android step failed first: `ignore_failure: true` keeps the run going until every result is in.

### When to use two machines

The sample's test suite is small: on one Mac with a warm cache, its whole build is faster than the two-machine run, because the second machine has its own setup. The two-machine setup pays off when the iOS and Android test runs are each long enough that running them side by side saves more than that setup, and it keeps Android tests off macOS machines.

## Further reading

- [Parallel testing on multiple machines](/yaml-testing/parallel-testing/): coordinator script, API calls, failure handling, concurrency
- [Sharding Flutter tests across machines](/yaml-testing/parallel-testing-flutter/)
- [Testing with codemagic.yaml](/yaml-testing/testing/)
- [Android Gradle library plugin for KMP](https://developer.android.com/kotlin/multiplatform/plugin)
- [Kotlin Multiplatform testing](https://kotlinlang.org/docs/multiplatform/multiplatform-run-tests.html)
