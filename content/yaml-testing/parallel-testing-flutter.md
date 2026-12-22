---
title: Sharding Flutter tests across machines
linkTitle: Sharding Flutter tests
description: Speed up the tests of a Flutter Melos workspace on one machine, then shard them across several machines with one merged report
weight: 8
keywords:
  - Flutter test sharding
  - Melos CI
  - flutter test --no-pub
  - parallel Flutter tests
  - Flutter monorepo CI
  - merge Flutter test reports
---

This page shows how to run the tests of a Flutter [Melos](https://melos.invertase.dev/) workspace faster on Codemagic: first on one machine, then split across several machines with one merged test report. It builds on [Parallel testing on multiple machines](/yaml-testing/parallel-testing/), which explains the coordinator, the REST API calls and failure handling.

Every configuration on this page comes from the [Flutter sample project](https://github.com/codemagic-ci-cd/parallel-testing-flutter-sample), where it ran on Codemagic.

## Prerequisites

| Item | Where to get it |
|---|---|
| A Flutter workspace that uses Melos 7 or later | Melos 7 and later use [pub workspaces](https://dart.dev/tools/pub/workspaces): the Melos configuration lives under `melos:` in the root `pubspec.yaml`, and there is no `melos.yaml`. |
| Codemagic API token in a variable group | See [Configuring environment variables](/yaml-testing/parallel-testing/#configuring-environment-variables). |
| `ci/fan_out.py` in your repository | See [The coordinator script](/yaml-testing/parallel-testing/#the-coordinator-script). |

## Start with one machine

Before you add machines, make the single-machine run as fast as it can be. Resolve the workspace once with `melos bootstrap`, then test several packages at the same time with `flutter test --no-pub`:

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- SINGLE MACHINE ---
  # All packages on one machine, several at a time. Start here: fan-out only
  # pays off once this is too slow.
  flutter-tests-single-machine:
    name: Flutter tests (single machine)
    instance_type: linux_x2
    max_build_duration: 30
    environment:
      flutter: stable
    cache:
      cache_paths:
        - $HOME/.pub-cache
    scripts:
      - name: Install Melos
        script: dart pub global activate melos
      - name: Resolve the workspace once
        script: melos bootstrap
      - name: Test all packages
        script: |
          melos exec --concurrency=4 --dir-exists=test -- \
            flutter test --no-pub
{{< /highlight >}}

`--no-pub` stops `flutter test` from running `pub get` in each package before testing it. After `melos bootstrap` that step is redundant, and in a pub workspace it resolves the whole workspace again for every package. In large workspaces those resolutions add up and hold Flutter's startup lock, so packages that should test in parallel wait for each other.

## Shard the tests across machines

When one machine is still too slow, split the test files into shards. The coordinator runs shard `0` itself and starts the other shards as child builds of one parameterised workflow.

### Assign test files to shards

`ci/shard_tests.py select` lists every `*_test.dart` file under `packages/*/test/`, sorts them and gives this shard every `SHARD_TOTAL`-th file, starting at `SHARD_INDEX`. Every machine computes the same split from the same two numbers, so no file is skipped or tested twice. It writes one file list per package to `.fan-out/shard/`.

Splitting files across the whole workspace, rather than whole packages, keeps the shards balanced when one package holds most of the tests.

{{< collapsible title="ci/shard_tests.py" >}}
{{< highlight python "style=paraiso-dark">}}
#!/usr/bin/env python3
"""Split the workspace's Flutter test files across shards.

  plan    Coordinator only, optional. Splits by the durations in a previous
          JUnit report and writes the full split to a JSON file.
  select  Every machine. Writes this shard's files, one list per package, to
          .fan-out/shard/<package>.txt for ci/test_package.sh.

Without a timing split, files are assigned round-robin in sorted order, so
every machine computes the same split from SHARD_INDEX and SHARD_TOTAL.
"""

import argparse
import glob
import json
import os
import re
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def package_name(package_dir):
    with open(os.path.join(ROOT, package_dir, "pubspec.yaml")) as f:
        return re.search(r"^name:\s*(\S+)", f.read(), re.M).group(1)


def all_test_files():
    files = glob.glob("packages/*/test/**/*_test.dart", root_dir=ROOT, recursive=True)
    return sorted(files)


def split_by_count(files, total):
    return {i: files[i::total] for i in range(total)}


def suite_key(test_file):
    """junitreport names a suite after its file as a dotted path without
    `_test.dart`: packages/money/test/money_test.dart -> packages.money.test.money"""
    return test_file[: -len("_test.dart")].replace("/", ".")


def durations_from_junit(path, files):
    """Sum test case durations per test file."""
    keys = {suite_key(f): f for f in files}
    seconds = {}
    for suite in ET.parse(path).getroot().iter("testsuite"):
        name = suite.get("name", "")
        # Merged reports prefix suite names with their source, as in "[shard-1] ".
        name = name.split("] ", 1)[-1]
        match = next((f for key, f in keys.items() if name == key or name.endswith("." + key)), None)
        if match:
            seconds[match] = seconds.get(match, 0.0) + sum(
                float(c.get("time") or 0) for c in suite.iter("testcase"))
    return seconds


def split_by_time(files, total, seconds):
    """Longest file first, each to the shard with the least work so far."""
    known = [s for s in seconds.values() if s > 0]
    default = sum(known) / len(known) if known else 1.0
    shards = {i: [] for i in range(total)}
    load = [0.0] * total
    for f in sorted(files, key=lambda f: (-seconds.get(f, default), f)):
        target = load.index(min(load))
        shards[target].append(f)
        load[target] += seconds.get(f, default)
    for i in range(total):
        print(f"  shard {i}: {len(shards[i])} files, about {load[i]:.0f}s of tests")
    return shards


def plan(args):
    files = all_test_files()
    if args.timings and os.path.exists(args.timings):
        seconds = durations_from_junit(args.timings, files)
        print(f"Splitting {len(files)} files by duration ({len(seconds)} with known timings)")
        shards = split_by_time(files, args.total, seconds)
    else:
        print(f"No timings found, splitting {len(files)} files by count")
        shards = split_by_count(files, args.total)
    os.makedirs(os.path.dirname(args.output) or ".", exist_ok=True)
    with open(args.output, "w") as f:
        json.dump({str(i): v for i, v in shards.items()}, f, indent=2)


def select(args):
    files = all_test_files()
    if args.split and os.path.exists(args.split):
        with open(args.split) as f:
            mine = json.load(f)[str(args.index)]
        source = args.split
    elif os.environ.get("SHARD_FILES"):
        mine = os.environ["SHARD_FILES"].split()
        source = "SHARD_FILES"
    else:
        mine = split_by_count(files, args.total)[args.index]
        source = "count split"
    print(f"Shard {args.index} of {args.total}: {len(mine)} of {len(files)} test files ({source})")

    out_dir = os.path.join(ROOT, ".fan-out", "shard")
    os.makedirs(out_dir, exist_ok=True)
    by_package = {}
    for f in mine:
        package_dir = os.path.join(*f.split("/")[:2])
        by_package.setdefault(package_name(package_dir), []).append(f)
    for name in {package_name(os.path.join(*f.split("/")[:2])) for f in files}:
        path = os.path.join(out_dir, f"{name}.txt")
        with open(path, "w") as out:
            out.writelines(f"{f}\n" for f in by_package.get(name, []))
        for f in by_package.get(name, []):
            print(f"  {f}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--total", type=int, required=True)
    p.add_argument("--timings", help="merged JUnit report from an earlier run")
    p.add_argument("--output", default=".fan-out/split.json")
    p.set_defaults(func=plan)
    s = sub.add_parser("select")
    s.add_argument("--index", type=int, required=True)
    s.add_argument("--total", type=int, required=True)
    s.add_argument("--split", help="split file written by `plan` (coordinator only)")
    s.set_defaults(func=select)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
{{< /highlight >}}
{{< /collapsible >}}

### Run one shard's files

A Melos script runs `ci/test_package.sh` in every package that has a `test/` folder, two packages at a time. Add it to the root `pubspec.yaml`:

{{< highlight yaml "style=paraiso-dark">}}
melos:
  scripts:
    # Runs this machine's share of the tests in every package that has a
    # test/ folder, two packages at a time.
    test:shard:
      description: Run the test files assigned to this shard
      exec:
        command: bash "$MELOS_ROOT_PATH/ci/test_package.sh"
        concurrency: 2
      packageFilters:
        dirExists: test
{{< /highlight >}}

`ci/test_package.sh` tests only this shard's files in the package and writes a JSON report:

{{< highlight bash "style=paraiso-dark">}}
#!/usr/bin/env bash
# Runs inside one package (called by `melos run test:shard`).
# Tests only the files that ci/shard_tests.py assigned to this machine.
set -uo pipefail

list="$MELOS_ROOT_PATH/.fan-out/shard/$MELOS_PACKAGE_NAME.txt"
if [ ! -s "$list" ]; then
  echo "$MELOS_PACKAGE_NAME: no test files in this shard"
  exit 0
fi

mkdir -p "$MELOS_ROOT_PATH/test-results"
files=()
while IFS= read -r f; do files+=("$MELOS_ROOT_PATH/$f"); done < "$list"

# --no-pub: `melos bootstrap` already resolved the workspace once. Without it,
# every package resolves the whole workspace again and waits on Flutter's
# startup lock, so packages run one after another instead of in parallel.
flutter test --no-pub \
  --file-reporter "json:$MELOS_ROOT_PATH/test-results/$MELOS_PACKAGE_NAME.json" \
  "${files[@]}"
{{< /highlight >}}

`ci/to_junit.sh` converts the JSON reports to JUnit XML with the [`junitreport`](https://pub.dev/packages/junitreport) package, so the coordinator can merge them:

{{< highlight bash "style=paraiso-dark">}}
#!/usr/bin/env bash
# Converts the JSON test reports in test-results/ to JUnit XML.
set -euo pipefail
shopt -s nullglob
for report in test-results/*.json; do
  # --base strips the clone path, so suites are named like packages.money.test.money
  dart pub global run junitreport:tojunit --base "$PWD/" \
    --input "$report" --output "${report%.json}.xml"
done
{{< /highlight >}}

### The shard workflow

The shard workflow writes its JUnit files even when tests fail and only then exits with the test command's exit code, so the coordinator always gets the results:

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- SHARD ---
  # Started only by a coordinator through the REST API. SHARD_INDEX,
  # SHARD_TOTAL and FAN_OUT_COMMIT arrive as environment overrides.
  flutter-test-shard:
    name: Flutter test shard
    instance_type: linux_x2
    max_build_duration: 45
    environment:
      flutter: stable
      groups:
        - codemagic_api # used to cancel this build if its coordinator stops
    cache:
      cache_paths:
        - $HOME/.pub-cache
    scripts:
      # Codemagic runs no steps in a canceled build, so the coordinator can't
      # cancel its children. Each child cancels itself instead once its
      # coordinator is no longer running.
      - name: Stop when the coordinator stops
        script: python3 ci/fan_out.py watch-parent
      - name: Check out the coordinator's commit
        script: ci/checkout_commit.sh
      - name: Install tools
        script: |
          dart pub global activate melos
          dart pub global activate junitreport
      - name: Resolve the workspace once
        script: melos bootstrap
      - name: Run this shard's tests
        script: |
          python3 ci/shard_tests.py select --index "$SHARD_INDEX" --total "$SHARD_TOTAL"
          status=0
          melos run test:shard --no-select || status=$?
          ci/to_junit.sh
          exit $status
        test_report: test-results/*.xml
    artifacts:
      - test-results/*.xml
{{< /highlight >}}

### The coordinator workflow

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- COORDINATOR ---
  # Starts shards 1 and 2 on other machines, runs shard 0 itself, then waits
  # for the others and publishes one merged test report.
  flutter-tests:
    name: Flutter tests (3 shards)
    instance_type: linux_x2
    max_build_duration: 60
    environment:
      flutter: stable
      groups:
        - codemagic_api # CODEMAGIC_API_TOKEN
      vars:
        SHARD_INDEX: 0
        SHARD_TOTAL: 3
        FAN_OUT_TIMEOUT: 1800 # cancel shards still running after 30 minutes
    cache:
      cache_paths:
        - $HOME/.pub-cache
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
      - name: Install tools
        script: |
          dart pub global activate melos
          dart pub global activate junitreport
      - name: Resolve the workspace once
        script: melos bootstrap
      # Start the other shards only after setup succeeded, so a broken setup
      # doesn't leave child builds running.
      - name: Start shard builds
        script: python3 ci/fan_out.py start --plan ci/fan-out-plan.json
      - name: Run shard 0 on this machine
        script: |
          python3 ci/shard_tests.py select --index 0 --total "$SHARD_TOTAL"
          melos run test:shard --no-select
        # Keep going so the wait step always runs and reports every failure.
        ignore_failure: true
      - name: Convert results to JUnit
        script: ci/to_junit.sh
      - name: Wait for shards and merge results
        script: |
          python3 ci/fan_out.py wait \
            --local-name shard-0 \
            --local-results "test-results/*.xml" \
            --output test-results/merged/fan-out-merged.xml
        test_report: test-results/merged/fan-out-merged.xml
    artifacts:
      - test-results/merged/fan-out-merged.xml
{{< /highlight >}}

`ci/fan-out-plan.json` tells the coordinator to start shards `1` and `2` of the `flutter-test-shard` workflow:

{{< highlight json "style=paraiso-dark">}}
{
  "workflow_id": "flutter-test-shard",
  "instance_type": "linux_x2",
  "priority": 5,
  "shards": 3
}
{{< /highlight >}}

The coordinator's wait step prints the results of every shard. See [What the coordinator reports](/yaml-testing/parallel-testing/#what-the-coordinator-reports) for the output of a run in which one test failed.

## Split by duration

A split by file count works well when test files take about the same time. When a few files are much slower than the rest, one shard can end up with most of the work, and the run takes as long as that shard.

The coordinator can split by duration instead:

1. `ci/fan_out.py last-report` downloads the merged report of the last passing run of the workflow, on the current branch or else on `main`.
2. `ci/shard_tests.py plan` adds up the time of each test file in it, then assigns the slowest files first, each to the shard with the least work so far. Files without a timing, such as new ones, count as an average file. Without a report it falls back to the count split.
3. `ci/fan_out.py start --split` passes each child its list of files in `SHARD_FILES`, and the coordinator reads its own list from the same split file.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  # --- COORDINATOR, SPLIT BY DURATION ---
  # Same as above, but splits test files by how long they took in the last
  # passing run instead of by file count.
  flutter-tests-by-duration:
    name: Flutter tests (3 shards, split by duration)
    instance_type: linux_x2
    max_build_duration: 60
    environment:
      flutter: stable
      groups:
        - codemagic_api
      vars:
        SHARD_INDEX: 0
        SHARD_TOTAL: 3
        FAN_OUT_TIMEOUT: 1800
    cache:
      cache_paths:
        - $HOME/.pub-cache
    scripts:
      - name: Install tools
        script: |
          dart pub global activate melos
          dart pub global activate junitreport
      - name: Resolve the workspace once
        script: melos bootstrap
      - name: Split test files by duration
        script: |
          python3 ci/fan_out.py last-report \
            --workflow-id flutter-tests-by-duration \
            --output .fan-out/timings.xml
          python3 ci/shard_tests.py plan --total "$SHARD_TOTAL" \
            --timings .fan-out/timings.xml --output .fan-out/split.json
      - name: Start shard builds
        script: |
          python3 ci/fan_out.py start --plan ci/fan-out-plan.json \
            --split .fan-out/split.json
      - name: Run shard 0 on this machine
        script: |
          python3 ci/shard_tests.py select --index 0 --total "$SHARD_TOTAL" \
            --split .fan-out/split.json
          melos run test:shard --no-select
        ignore_failure: true
      - name: Convert results to JUnit
        script: ci/to_junit.sh
      - name: Wait for shards and merge results
        script: |
          python3 ci/fan_out.py wait \
            --local-name shard-0 \
            --local-results "test-results/*.xml" \
            --output test-results/merged/fan-out-merged.xml
        test_report: test-results/merged/fan-out-merged.xml
    artifacts:
      - test-results/merged/fan-out-merged.xml
{{< /highlight >}}

The first run has no earlier report and splits by count:

{{< highlight text "style=paraiso-dark">}}
No earlier passing run with a merged report; no timings used
No timings found, splitting 17 files by count
{{< /highlight >}}

Later runs use the timings of the last passing run:

{{< highlight text "style=paraiso-dark">}}
Using timings from build <build ID> on main
Splitting 17 files by duration (17 with known timings)
  shard 0: 5 files, about 151s of tests
  shard 1: 6 files, about 157s of tests
  shard 2: 6 files, about 159s of tests
{{< /highlight >}}

Each shard receives its list in `SHARD_FILES`.

## Further reading

- [Parallel testing on multiple machines](/yaml-testing/parallel-testing/): coordinator script, API calls, failure handling, concurrency
- [Running KMP iOS and Android tests in parallel](/yaml-testing/parallel-testing-kmp/)
- [Testing with codemagic.yaml](/yaml-testing/testing/)
- [Melos documentation](https://melos.invertase.dev/)
- [Pub workspaces](https://dart.dev/tools/pub/workspaces)
