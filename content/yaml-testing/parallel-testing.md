---
title: Parallel testing on multiple machines
linkTitle: Parallel testing on multiple machines
description: Run tests on several machines at once with the Codemagic REST API and publish one merged test report
weight: 7
keywords:
  - parallel testing
  - fan-out fan-in
  - parallel tests multiple machines
  - test sharding CI
  - merge JUnit reports
  - Kotlin Multiplatform iOS Android tests in parallel
  - Flutter test sharding
  - Codemagic REST API start build
---

When your tests take too long on one machine, or need two operating systems, you can run them on several build machines at the same time and publish one merged test report. This pattern is often called fan-out / fan-in: the work is split across several machines (the fan-out), and their results are collected and combined (the fan-in). You can do this with the [Codemagic REST API](/rest-api/builds/): one workflow, the **coordinator**, starts the other builds, runs its own share of the work, waits for the rest and publishes one merged test report.

Two cases come up most often:

- **Cross-platform tests.** A Kotlin Multiplatform project runs its iOS tests on a Mac and its Android tests on Linux at the same time, and the build shows one combined result.
- **Test sharding.** A test suite is too slow for one machine, so it is split into shards that run on several machines, and the results are merged.

This page explains the shared pattern: how the coordinator works, the API calls it makes, failure handling and the limits to plan for. The framework pages build on it with complete configurations:

- [Sharding Flutter tests across machines](/yaml-testing/parallel-testing-flutter/): tune Melos on one machine, then shard `flutter test` across machines.
- [Running KMP iOS and Android tests in parallel](/yaml-testing/parallel-testing-kmp/): iOS tests on a Mac and Android tests on Linux in parallel.

Every configuration on these pages comes from two sample projects where it ran on Codemagic: the [Flutter sample](https://github.com/codemagic-ci-cd/parallel-testing-flutter-sample) and the [Kotlin Multiplatform sample](https://github.com/codemagic-ci-cd/parallel-testing-kmp-sample).

## Do you need more than one machine?

Every extra machine uses one of your team's concurrent builds and repeats the setup work: starting the machine, cloning the repository, installing tools and resolving dependencies. Get the most out of one machine first:

- Run independent packages or modules in parallel: `melos exec --concurrency` for Flutter, `org.gradle.parallel=true` for Gradle.
- [Cache dependencies](/knowledge-codemagic/caching/) such as `~/.pub-cache`, `~/.gradle/caches` and `~/.konan`.
- In a Melos workspace, resolve dependencies once with `melos bootstrap` and run `flutter test --no-pub`. See [Start with one machine](/yaml-testing/parallel-testing-flutter/#start-with-one-machine).
- Use a larger [instance type](/knowledge-codemagic/machine-type/).

Move to several machines when the tests are still too slow after that, so that the time saved on tests is clearly larger than the setup time of the extra machines, or when the work needs two operating systems, such as iOS tests that need macOS next to Android tests that run on Linux.

## How it works

{{< mermaid >}}
flowchart TD
    trigger([Push or pull request]) --> setup
    subgraph coord[Coordinator build]
        setup[Set up] --> start[Start child builds<br/>POST /api/v3/apps/APP_ID/builds]
        start --> own[Run its own share of the tests]
        own --> wait[Poll the child builds<br/>GET /api/v3/builds/BUILD_ID]
        wait --> merge[Download their JUnit files<br/>and merge them]
        merge --> report[Publish the merged test_report]
    end
    start -.-> c1[Child build 1]
    start -.-> c2[Child build 2]
    c1 -.->|JUnit artifact| merge
    c2 -.->|JUnit artifact| merge
{{< /mermaid >}}

1. A push or pull request starts the **coordinator** workflow.
2. When its own setup has succeeded, the coordinator starts the **child** builds through the API. They can all use one parameterised workflow: the start request sets the machine type and passes environment variables such as `SHARD_INDEX` or `PLATFORM`.
3. The coordinator runs its own share of the tests, so its machine isn't idle while it waits.
4. It polls every child until all of them have ended. It doesn't stop at the first failure, so one run shows every failing test.
5. It downloads each child's JUnit XML, merges it with its own results and publishes the merged file with `test_report`. The coordinator fails if any test failed or any child didn't deliver results.

Each child also checks on the coordinator in the background and cancels itself if the coordinator stops early, for example because someone canceled it.

## Prerequisites

| Item | Where to get it |
|---|---|
| A Codemagic team with enough concurrent builds | Every machine in the fan-out runs at the same time. See [Concurrency](#concurrency). |
| Codemagic API token | **Account settings > API token**. See [Authentication](/rest-api/codemagic-rest-api/#authentication). |
| Tests that write JUnit XML | Gradle writes JUnit XML by default. Flutter's JSON test output can be converted, as shown on the [Flutter page](/yaml-testing/parallel-testing-flutter/#run-one-shards-files). |
| Python 3 on the build machine | Available on Codemagic's macOS and Linux machines. The coordinator script uses only the standard library. |

## Configuring environment variables

Store the API token in a variable group and add the group to the coordinator workflow and to every child workflow. The coordinator uses it to start and follow the children, and each child uses it to [cancel itself when the coordinator stops](#canceling-the-children-with-the-coordinator).

| Variable | Required | Description | Where to set it |
|---|---|---|---|
| `CODEMAGIC_API_TOKEN` | Yes | Codemagic API token. The coordinator uses it to start, poll and cancel child builds and to download their artifacts. Children use it to check on the coordinator and cancel themselves. Mark it **Secret**. | Variable group, for example `codemagic_api`, added to the coordinator and child workflows |
| `FAN_OUT_TIMEOUT` | No | Seconds after the children start before unfinished ones are canceled. Default `3600`. | `vars` in the coordinator workflow |
| `FAN_OUT_FORWARD_VARS` | No | Comma-separated names of variables to copy from the coordinator to every child, for example feature flags set when starting the coordinator. Their values are printed in each child's build log, so never list secrets here. Add the variable group to the child workflow instead. | `vars`, or when starting the coordinator |

The coordinator reads these [built-in variables](/yaml-basic-configuration/environment-variables/):

| Variable | Used for |
|---|---|
| `CM_PROJECT_ID` | The app ID. Children are started in the same app. |
| `CM_BRANCH`, `CM_TAG` | The ref the children are started from. For pull request builds, `CM_BRANCH` is the source branch. |
| `CM_PULL_REQUEST`, `CM_COMMIT` | In pull request builds, `CM_PULL_REQUEST` is `true` and `CM_COMMIT` is the pull request's own commit. If the commit the coordinator tested differs from `CM_COMMIT`, Codemagic's merge made a new commit, and the coordinator tells the children how to redo it. See [Testing the same code on every machine](#testing-the-same-code-on-every-machine). |
| `CM_BUILD_ID` | Passed to children as `FAN_OUT_PARENT_BUILD_ID` and added as a `parent-<build ID>` label, so you can find a coordinator's children in the builds list. In a child, the build that cancels itself when the coordinator stops. |

## The API calls

The script uses three endpoints of the [Builds API](/rest-api/builds/). Every request sends the token in the `x-auth-token` header.

| Endpoint | Used for |
|---|---|
| `POST /api/v3/apps/{app_id}/builds` | Start a child build. Responds `202` with the new build's ID in `data.id`. |
| `GET /api/v3/builds/{build_id}` | In the coordinator, read a child's `status` and, once it has ended, its `artifacts`. In a child, read the coordinator's `status`. |
| `POST /api/v3/builds/{build_id}/cancel` | In the coordinator, cancel unfinished children. In a child, cancel its own build. Responds `204`, or `409` if the build had already finished. |

The start request for a child looks like this:

{{< highlight json "style=paraiso-dark">}}
{
  "workflow_id": "kmp-platform-tests",
  "branch": "main",
  "instance_type": "mac_mini_m2",
  "priority": 5,
  "labels": ["fan-out", "parent-<coordinator build ID>"],
  "environment": {
    "variables": {
      "PLATFORM": "ios",
      "FAN_OUT_COMMIT": "<commit the coordinator tested>",
      "FAN_OUT_TREE": "<tree hash of the coordinator's files>",
      "FAN_OUT_PARENT_BUILD_ID": "<coordinator build ID>"
    }
  }
}
{{< /highlight >}}

- `instance_type` overrides the machine type the workflow declares. The sample's `kmp-platform-tests` workflow declares `linux_x2`; started with `mac_mini_m2`, it runs on a Mac.
- `environment.variables` override variables with the same name in the workflow's `vars`. The same workflow sets `PLATFORM: android` in `vars`; the request's `PLATFORM=ios` replaces it. These values are printed in the child's build log under **User-defined environment variables**, so never pass secrets this way. Use [variable groups](/yaml-basic-configuration/configuring-environment-variables/) for those.
- `priority` (0 to 10) makes children start before builds that were queued with a lower priority. Builds started by webhooks always have priority `0`. See [Priority builds](/yaml-running-builds/priority-builds/) and [Concurrency](#concurrency).
- `branch` or `tag`: exactly one is required. There is no field for a commit. See [Testing the same code on every machine](#testing-the-same-code-on-every-machine).
- The request also accepts `inputs` for workflows with [build inputs](/knowledge-codemagic/build-inputs/), plus `environment.groups` and `environment.software_versions`. See the [API reference](https://codemagic.io/api/v3/schema#tag/builds) for every field.

Right after a start request returns, `GET /api/v3/builds/{build_id}` can respond `404` for a short while. The script keeps polling.

## The coordinator script

`ci/fan_out.py` has four commands:

- `start` reads a plan file and starts the child builds. If one start request fails, it cancels the children that already started.
- `wait` polls the children, cancels unfinished ones at the timeout, downloads their JUnit files, merges them with the coordinator's own results and exits with a non-zero code if anything failed.
- `last-report` downloads the merged report of the last passing coordinator build. The Flutter page uses it to [split tests by duration](/yaml-testing/parallel-testing-flutter/#split-by-duration).
- `watch-parent` runs in a child build and cancels it when its coordinator stops. See [Canceling the children with the coordinator](#canceling-the-children-with-the-coordinator).

The plan file lists the child builds, in one of two forms. With `shards`, the coordinator is shard `0` and the script starts shards `1` to `N-1` of one workflow, each with `SHARD_INDEX` and `SHARD_TOTAL` set:

{{< highlight json "style=paraiso-dark">}}
{
  "workflow_id": "flutter-test-shard",
  "instance_type": "linux_x2",
  "priority": 5,
  "shards": 3
}
{{< /highlight >}}

With `children`, each entry is one build with its own workflow, machine and variables:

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

Copy `ci/fan_out.py` from either sample project, or expand it here:

{{< collapsible title="ci/fan_out.py" >}}
{{< highlight python "style=paraiso-dark">}}
#!/usr/bin/env python3
"""Fan-out / fan-in coordinator for Codemagic builds.

Starts child builds through the Codemagic REST API (v3), waits for all of
them, downloads their JUnit XML artifacts, and merges them with the
coordinator's own results into one report for `test_report`.

Usage (from codemagic.yaml):

    python3 ci/fan_out.py start --plan ci/fan-out-plan.json
    ... run the coordinator's own share of the tests ...
    python3 ci/fan_out.py wait --local-results "test-results/*.xml" \
        --output test-results/merged/junit.xml

In each child workflow, as the first step:

    python3 ci/fan_out.py watch-parent

Environment:
    CODEMAGIC_API_TOKEN   Codemagic API token (store it as a secret)
    CM_PROJECT_ID         Set by Codemagic. Children are started in the same app.
    CM_BRANCH / CM_TAG    Set by Codemagic. Children are started from the same ref.
    CM_PULL_REQUEST,      Set by Codemagic. When a pull request build tests a merge
    CM_COMMIT             commit (HEAD differs from CM_COMMIT, the source commit),
                          children are told how to make the same merge.
    CM_BUILD_ID           Set by Codemagic. In a child, the build that watch-parent
                          cancels when the coordinator stops.
    FAN_OUT_FORWARD_VARS  Optional. Comma-separated names of variables to copy
                          from the coordinator to every child build.

Python 3 standard library only.
"""

import argparse
import glob
import io
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

API = os.environ.get("CODEMAGIC_API_URL", "https://codemagic.io/api/v3")
STATE_FILE = os.path.join(os.environ.get("CM_BUILD_DIR", "."), ".fan-out", "state.json")
TERMINAL = {"finished", "failed", "canceled", "timeout", "skipped"}


def log(message):
    print(message, flush=True)


def token():
    value = os.environ.get("CODEMAGIC_API_TOKEN")
    if not value:
        sys.exit("CODEMAGIC_API_TOKEN is not set. Add it to a secret variable group.")
    return value


def request(method, path_or_url, body=None, raw=False, attempts=5):
    """Call the API with retries for rate limits, 5xx responses and network errors."""
    url = path_or_url if path_or_url.startswith("http") else API + path_or_url
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(1, attempts + 1):
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("x-auth-token", token())
        if data is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                payload = resp.read()
                if raw:
                    return resp.status, payload
                return resp.status, json.loads(payload) if payload else None
        except urllib.error.HTTPError as err:
            if err.code == 429 and attempt < attempts:
                wait = min(int(err.headers.get("ratelimit-reset", "30")), 120)
                log(f"  Rate limited, retrying in {wait}s")
                time.sleep(wait)
                continue
            if err.code >= 500 and attempt < attempts:
                time.sleep(5 * attempt)
                continue
            return err.code, err.read().decode(errors="replace")
        except (urllib.error.URLError, TimeoutError) as err:
            if attempt < attempts:
                log(f"  Network error ({err}), retrying")
                time.sleep(5 * attempt)
                continue
            raise
    raise RuntimeError("unreachable")


def cancel(build_id):
    status, _ = request("POST", f"/builds/{build_id}/cancel")
    # 204: canceled. 409: the build had already finished.
    return status in (204, 409)


def build_url(app_id, build_id):
    return f"https://codemagic.io/app/{app_id}/build/{build_id}"


def download_matching(artifact, pattern, target_dir):
    """Download an artifact and return the local files whose names match pattern.

    Codemagic packs the files a workflow's artifact globs match into one
    <app>_<n>_artifacts.zip, so zip artifacts are opened and searched too.
    """
    status, payload = request("GET", artifact["short_lived_download_url"], raw=True)
    if status != 200:
        raise RuntimeError(f"downloading {artifact['name']} failed with HTTP {status}")
    os.makedirs(target_dir, exist_ok=True)
    found = []
    if artifact["name"].endswith(".zip"):
        archive = zipfile.ZipFile(io.BytesIO(payload))
        for member in archive.namelist():
            if member.endswith("/") or not pattern.search(os.path.basename(member)):
                continue
            # Flatten the member's path so files from different folders don't collide.
            target = os.path.join(target_dir, member.strip("/").replace("/", "__"))
            with open(target, "wb") as f:
                f.write(archive.read(member))
            found.append(target)
    elif pattern.search(artifact["name"]):
        target = os.path.join(target_dir, os.path.basename(artifact["name"]))
        with open(target, "wb") as f:
            f.write(payload)
        found.append(target)
    return found


def load_plan(path):
    with open(path) as f:
        plan = json.load(f)
    children = [{"priority": plan.get("priority"), **child} for child in plan.get("children", [])]
    if "shards" in plan:
        # Shorthand: shard 0 runs in the coordinator, children get 1..N-1.
        total = int(plan["shards"])
        for index in range(1, total):
            children.append({
                "name": f"shard-{index}",
                "workflow_id": plan["workflow_id"],
                "instance_type": plan.get("instance_type"),
                "priority": plan.get("priority"),
                "variables": {"SHARD_INDEX": str(index), "SHARD_TOTAL": str(total),
                              **plan.get("variables", {})},
            })
    return children


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout.strip()


def tested_code():
    """Describe the files this build tests, so children can test the same files.

    For pull requests, Codemagic checks out the target branch and merges the
    pull request into it on the build machine. CM_COMMIT is then the source
    commit, and the merge commit exists only on this machine, so children get
    the two commits to merge instead.
    """
    try:
        head = git("rev-parse", "HEAD")
        tree = git("rev-parse", "HEAD^{tree}")
        parents = git("rev-list", "--parents", "-n", "1", "HEAD").split()[1:]
    except (OSError, subprocess.CalledProcessError):
        return {"FAN_OUT_COMMIT": os.environ.get("CM_COMMIT", "")}
    code = {"FAN_OUT_COMMIT": head, "FAN_OUT_TREE": tree}
    # Codemagic's merge is a fast-forward when the pull request already contains
    # the target commit. HEAD is then the pull request's own commit, which can
    # itself be a merge commit, and children can check it out directly.
    pr_merge = (os.environ.get("CM_PULL_REQUEST") == "true"
                and head != os.environ.get("CM_COMMIT") and len(parents) == 2)
    if pr_merge:
        code["FAN_OUT_MERGE"] = " ".join(parents)
    return code


def start(args):
    app_id = os.environ.get("FAN_OUT_APP_ID") or os.environ["CM_PROJECT_ID"]
    ref = {"tag": os.environ["CM_TAG"]} if os.environ.get("CM_TAG") else {"branch": os.environ["CM_BRANCH"]}
    code = tested_code()
    commit = code["FAN_OUT_COMMIT"]
    parent = os.environ.get("CM_BUILD_ID", "local")
    forwarded = {}
    for name in filter(None, os.environ.get("FAN_OUT_FORWARD_VARS", "").split(",")):
        if name.strip() in os.environ:
            forwarded[name.strip()] = os.environ[name.strip()]

    children = load_plan(args.plan)
    if args.split and os.path.exists(args.split):
        # Optional precomputed split (for example by test duration): each shard
        # gets its file list in SHARD_FILES instead of computing a count split.
        with open(args.split) as f:
            split = json.load(f)
        for child in children:
            index = child.get("variables", {}).get("SHARD_INDEX")
            if index is not None:
                child["variables"]["SHARD_FILES"] = " ".join(split[str(index)])
    started = []
    log(f"Starting {len(children)} child build(s) on {ref} at commit {commit or 'unknown'} "
        f"(CM_COMMIT {os.environ.get('CM_COMMIT', 'unset')})")
    if "FAN_OUT_MERGE" in code:
        log(f"  Pull request merge: children merge {code['FAN_OUT_MERGE'].split()[1]} "
            f"into {code['FAN_OUT_MERGE'].split()[0]}")
    try:
        for child in children:
            variables = {**forwarded, **child.get("variables", {}),
                         **code, "FAN_OUT_PARENT_BUILD_ID": parent}
            body = {
                "workflow_id": child["workflow_id"],
                **ref,
                "environment": {"variables": variables},
                "labels": ["fan-out", f"parent-{parent}"],
            }
            if child.get("instance_type"):
                body["instance_type"] = child["instance_type"]
            if child.get("priority") is not None:
                # Children start ahead of newly queued builds with a lower priority.
                body["priority"] = child["priority"]
            status, resp = request("POST", f"/apps/{app_id}/builds", body)
            if status != 202:
                raise RuntimeError(f"Starting {child['name']} failed: HTTP {status} {resp}")
            build_id = resp["data"]["id"]
            started.append({"name": child["name"], "build_id": build_id,
                            "instance_type": child.get("instance_type")})
            log(f"  {child['name']}: {build_url(app_id, build_id)}")
    except Exception:
        for child in started:
            cancel(child["build_id"])
        log("Canceled the child builds that had already started.")
        raise

    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    with open(STATE_FILE, "w") as f:
        json.dump({"app_id": app_id, "started_at": time.time(), "children": started}, f, indent=2)


def last_report(args):
    """Fetch the merged JUnit report from the last passing coordinator build.

    Never fails the build: without a report the caller falls back to a count split.
    """
    app_id = os.environ.get("FAN_OUT_APP_ID") or os.environ["CM_PROJECT_ID"]
    status, resp = request("GET", f"/apps/{app_id}")
    if status != 200:
        log(f"Could not read the app (HTTP {status}); no timings used")
        return
    team_id = resp["data"]["team_id"]
    pattern = re.compile(args.artifact_pattern)
    for branch in dict.fromkeys(filter(None, [os.environ.get("CM_BRANCH"), args.fallback_branch])):
        query = urllib.parse.urlencode({"app_id": app_id, "workflow_id": args.workflow_id,
                                        "branch": branch, "status": "finished", "page_size": 1})
        status, resp = request("GET", f"/teams/{team_id}/builds?{query}")
        if status != 200 or not resp["data"]:
            continue
        build = resp["data"][0]
        for artifact in build.get("artifacts", []):
            files = download_matching(artifact, pattern, os.path.dirname(args.output) or ".")
            if files:
                os.replace(files[0], args.output)
                log(f"Using timings from build {build['id']} on {branch}")
                return
    log("No earlier passing run with a merged report; no timings used")


def read_suites(path, source):
    """Return the <testsuite> elements in a JUnit file, tagged with their source."""
    root = ET.parse(path).getroot()
    suites = [root] if root.tag == "testsuite" else root.iter("testsuite")
    result = []
    for suite in suites:
        # Nested suites are flattened; only suites that hold test cases are kept.
        if suite.find("testcase") is None:
            continue
        suite.set("name", f"[{source}] {suite.get('name', os.path.basename(path))}")
        result.append(suite)
    return result


def count(suite):
    cases = suite.findall("testcase")
    failures = sum(1 for c in cases if c.find("failure") is not None)
    errors = sum(1 for c in cases if c.find("error") is not None)
    skipped = sum(1 for c in cases if c.find("skipped") is not None)
    duration = sum(float(c.get("time") or 0) for c in cases)
    return len(cases), failures, errors, skipped, duration


def fmt_time(seconds):
    # Unit tests often take milliseconds, which would round to 0.0s.
    return f"{seconds:.1f}s" if seconds >= 1 else f"{seconds * 1000:.0f}ms"


def merge(sources, output):
    merged = ET.Element("testsuites", name="fan-out merged results")
    totals = [0, 0, 0, 0, 0.0]
    per_source = {}
    for source, files in sources.items():
        per_source[source] = [0, 0, 0, 0, 0.0]
        for path in files:
            for suite in read_suites(path, source):
                tests, failures, errors, skipped, duration = count(suite)
                suite.set("tests", str(tests))
                suite.set("failures", str(failures))
                suite.set("errors", str(errors))
                suite.set("skipped", str(skipped))
                suite.set("time", f"{duration:.3f}")
                merged.append(suite)
                for i, value in enumerate((tests, failures, errors, skipped, duration)):
                    totals[i] += value
                    per_source[source][i] += value
    for key, value in zip(("tests", "failures", "errors", "skipped"), totals):
        merged.set(key, str(value))
    merged.set("time", f"{totals[4]:.3f}")
    os.makedirs(os.path.dirname(output) or ".", exist_ok=True)
    ET.ElementTree(merged).write(output, encoding="utf-8", xml_declaration=True)
    return totals, per_source


def wait(args):
    with open(STATE_FILE) as f:
        state = json.load(f)
    app_id, children = state["app_id"], state["children"]
    deadline = state["started_at"] + args.timeout
    pending = {c["build_id"]: c for c in children}
    builds = {}

    def cancel_pending(reason):
        log(f"{reason}: canceling {len(pending)} unfinished child build(s)")
        for build_id, child in pending.items():
            log(f"  {child['name']}: {'canceled' if cancel(build_id) else 'cancel request failed'}")

    log(f"Waiting for {len(pending)} child build(s), timeout {args.timeout}s")
    while pending:
        for build_id in list(pending):
            status, resp = request("GET", f"/builds/{build_id}")
            if status == 404 and time.time() - state["started_at"] < 300:
                continue  # A newly accepted build can 404 for a short while.
            if status != 200:
                log(f"  {pending[build_id]['name']}: HTTP {status} {resp}")
                continue
            build = resp["data"]
            if build["status"] in TERMINAL:
                builds[build_id] = build
                log(f"  {pending.pop(build_id)['name']}: {build['status']} "
                    f"on {build.get('instance_type')} at {(build.get('commit') or {}).get('hash')}")
        if not pending:
            break
        if time.time() > deadline:
            cancel_pending("Timeout reached")
            break
        time.sleep(args.poll)

    problems = []
    local = sorted(f for pattern in args.local_results for f in glob.glob(pattern, recursive=True))
    sources = {args.local_name: local}
    if not local:
        problems.append(f"{args.local_name}: no local JUnit results found")

    pattern = re.compile(args.artifact_pattern)
    for child in children:
        name, build_id = child["name"], child["build_id"]
        build = builds.get(build_id)
        sources[name] = []
        if build is None:
            problems.append(f"{name}: did not finish before the timeout ({build_url(app_id, build_id)})")
            continue
        if build["status"] != "finished":
            problems.append(f"{name}: ended with status '{build['status']}' ({build_url(app_id, build_id)})")
        for artifact in build.get("artifacts", []):
            try:
                sources[name] += download_matching(artifact, pattern, os.path.join(args.download_dir, name))
            except RuntimeError as err:
                problems.append(f"{name}: {err}")
        if not sources[name]:
            problems.append(f"{name}: no JUnit artifact matching '{args.artifact_pattern}'")

    totals, per_source = merge(sources, args.output)
    log("\nResults by build:")
    for source, (tests, failures, errors, skipped, duration) in per_source.items():
        log(f"  {source:<14} tests={tests:<5} failures={failures:<4} errors={errors:<4} "
            f"skipped={skipped:<4} time={fmt_time(duration)}")
    tests, failures, errors, skipped, duration = totals
    log(f"  {'TOTAL':<14} tests={tests:<5} failures={failures:<4} errors={errors:<4} "
        f"skipped={skipped:<4} time={fmt_time(duration)}")
    log(f"Merged report: {args.output}")

    if failures or errors:
        problems.append(f"{failures} failed and {errors} errored test(s)")
    if problems:
        log("\nFan-in failed:")
        for problem in problems:
            log(f"  - {problem}")
        sys.exit(1)
    log("\nAll child builds finished and all tests passed.")


def watch_parent(args):
    """In a child build: cancel the child once its coordinator stops.

    Codemagic doesn't run any step of a build that is canceled or times out, so
    the coordinator can't clean up after itself. Each child checks on its
    coordinator instead and cancels itself when the coordinator is no longer
    running, for example because someone canceled it.

    The first check runs in the foreground so that problems such as a missing
    token show in the build log. Then the watcher moves to the background,
    logs to --log and the step finishes.
    """
    parent = os.environ.get("FAN_OUT_PARENT_BUILD_ID")
    own = os.environ.get("CM_BUILD_ID")
    if not parent or not own:
        log("Not started by a coordinator, nothing to watch.")
        return

    def check():
        """Return True when this build should stop."""
        try:
            status, resp = request("GET", f"/builds/{parent}")
        except Exception as err:  # keep watching through network trouble
            log(f"Checking the coordinator failed ({err})")
            return False
        if status != 200:
            log(f"Checking the coordinator returned HTTP {status}")
            return False
        parent_status = resp["data"]["status"]
        if parent_status not in TERMINAL:
            return False
        log(f"Coordinator {parent} is {parent_status}, canceling this build ({own})")
        if cancel(own):
            return True
        log("Canceling this build failed, retrying")
        return False

    if args.loop:
        while True:
            time.sleep(args.poll)
            if check():
                return
    if check():
        # Wait here for the cancel to stop the build.
        time.sleep(600)
        return
    log(f"Coordinator {parent} is running. Checking every {args.poll}s in the background, log: {args.log}")
    # A new process in its own session keeps running after this step ends.
    with open(args.log, "a") as out:
        subprocess.Popen([sys.executable, os.path.abspath(__file__), "watch-parent", "--loop",
                          "--poll", str(args.poll), "--log", args.log],
                         stdin=subprocess.DEVNULL, stdout=out, stderr=out, start_new_session=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)

    p_start = sub.add_parser("start", help="start the child builds")
    p_start.add_argument("--plan", required=True, help="JSON file describing the child builds")
    p_start.add_argument("--split", help="optional JSON file mapping shard index to test files")
    p_start.set_defaults(func=start)

    p_last = sub.add_parser("last-report", help="download the merged report of the last passing run")
    p_last.add_argument("--workflow-id", required=True, help="the coordinator workflow")
    p_last.add_argument("--artifact-pattern", default=r"fan-out-merged\.xml$")
    p_last.add_argument("--fallback-branch", default="main",
                        help="branch to look at when the current branch has no passing run")
    p_last.add_argument("--output", required=True)
    p_last.set_defaults(func=last_report)

    p_wait = sub.add_parser("wait", help="wait for the child builds and merge their results")
    p_wait.add_argument("--local-results", action="append", default=[],
                        help="glob for the coordinator's own JUnit files (repeatable)")
    p_wait.add_argument("--local-name", default="coordinator",
                        help="label for the coordinator's own results in the merged report")
    p_wait.add_argument("--output", required=True, help="path of the merged JUnit file")
    p_wait.add_argument("--artifact-pattern", default=r"\.xml$",
                        help="regex matching the names of the JUnit files in child artifacts")
    p_wait.add_argument("--download-dir", default="fan-out-results")
    p_wait.add_argument("--timeout", type=int, default=int(os.environ.get("FAN_OUT_TIMEOUT", "3600")),
                        help="seconds from start until unfinished children are canceled")
    p_wait.add_argument("--poll", type=int, default=20, help="seconds between status checks")
    p_wait.set_defaults(func=wait)

    p_watch = sub.add_parser("watch-parent", help="in a child build: cancel it when its coordinator stops")
    p_watch.add_argument("--poll", type=int, default=30, help="seconds between status checks")
    p_watch.add_argument("--log", default="/tmp/fan-out-watch.log", help="log file of the background watcher")
    p_watch.add_argument("--loop", action="store_true", help=argparse.SUPPRESS)
    p_watch.set_defaults(func=watch_parent)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
{{< /highlight >}}
{{< /collapsible >}}

## Setting up the workflows

### Child workflow

A child workflow is an ordinary workflow that follows a few rules:

- It has no `triggering` section. Only the coordinator starts it.
- It reads its share of the work from environment variables, with defaults in `vars` so that you can also start it by hand.
- It lists its JUnit files under `artifacts`, so the coordinator can download them. A `test_report` on the same files shows the results in the child build too.
- It writes its JUnit files even when tests fail, and only then exits with the test command's exit code. Codemagic publishes the artifacts of failed builds, so the coordinator still gets the results.
- Its first step runs `python3 ci/fan_out.py watch-parent`, and it loads the variable group with the API token, so it stops when its coordinator stops. See [Canceling the children with the coordinator](#canceling-the-children-with-the-coordinator).
- Its next step makes it test the same code as the coordinator. See [Testing the same code on every machine](#testing-the-same-code-on-every-machine).

This is the child workflow of the Kotlin Multiplatform sample. It runs on Linux for Android, and on a Mac when the coordinator asks for iOS:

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

### Coordinator workflow

The coordinator starts the children only after its own setup has succeeded, so a broken setup doesn't leave children running. Its own test step uses `ignore_failure: true`, so the wait step always runs and reports every failure.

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

Set `max_build_duration` higher than `FAN_OUT_TIMEOUT` plus the coordinator's own work, so the script can cancel the children before the coordinator itself times out.

## What the coordinator reports

The wait step prints the final status of every child, a line of results per build and the totals. This is the output of a sharded run in which one test failed in shard 2:

{{< highlight text "style=paraiso-dark">}}
Waiting for 2 child build(s), timeout 1800s
  shard-1: finished on linux_x2 at 0458ee5b2544b7ece63d9eb4c8dd83f6d035c90f
  shard-2: failed on linux_x2 at 0458ee5b2544b7ece63d9eb4c8dd83f6d035c90f

Results by build:
  shard-0        tests=17    failures=0    errors=0    skipped=0    time=155.5s
  shard-1        tests=18    failures=0    errors=0    skipped=0    time=153.5s
  shard-2        tests=15    failures=1    errors=0    skipped=0    time=157.8s
  TOTAL          tests=50    failures=1    errors=0    skipped=0    time=466.8s
Merged report: test-results/merged/fan-out-merged.xml

Fan-in failed:
  - shard-2: ended with status 'failed' (https://codemagic.io/app/<app ID>/build/<build ID>)
  - 1 failed and 0 errored test(s)
{{< /highlight >}}

In the build overview, the coordinator's wait step shows the merged report. Every suite is prefixed with the build it came from, such as `[shard-2]` or `[ios]`, and failing suites are listed first.

## Failure handling

| What happens | What the coordinator does |
|---|---|
| A test fails in a child | Waits for every child, merges all results, lists every failing test with the child it came from, and fails. |
| A child fails before writing results | Reports `no JUnit artifact` for that child and fails. |
| A child ends `skipped`, `canceled` or `timeout` | Reports the status with a link to the build. Missing tests count as a failure. |
| Children are still running at `FAN_OUT_TIMEOUT` | Cancels them through the cancel endpoint, keeps the results it already has, reports each canceled child as `did not finish before the timeout` and fails. |
| A start request fails | Cancels the children that already started and fails. |
| The coordinator itself is canceled or times out | Nothing, because Codemagic runs no more steps in it. Each child notices that the coordinator has stopped and cancels its own build. See the next section. |

### Canceling the children with the coordinator

When a build is canceled or times out, Codemagic stops it without running any more steps, [publishing scripts](/yaml-distributing/post-publish/) included. The coordinator can't clean up after itself, so each child watches its coordinator instead.

The first step of every child workflow runs `python3 ci/fan_out.py watch-parent`:

1. It reads the coordinator's status once, in the foreground, and prints it to the build log. A missing token or another problem shows up here.
1. It moves to the background, so the step finishes and the child goes on with its work.
1. Every 30 seconds it reads the coordinator's status again. When the coordinator is no longer running, it cancels its own build through the API.

If a child is still queued when its coordinator is canceled, it cancels itself in its first step, as soon as it gets a machine.

These cases were tested on Codemagic:

| What was canceled | Result |
|---|---|
| A Flutter coordinator, while its two shards were running their tests | Both shards were canceled 26 seconds after the coordinator. |
| A Kotlin Multiplatform coordinator, while its iOS child was still preparing its machine | The iOS child was canceled in its first step. |

Keep these limits in mind:

- A child can run for up to 30 seconds after its coordinator stops, plus the time it takes to start if it was queued. Set `--poll` to check more often.
- The watcher treats every status that means the coordinator has ended as a signal to stop, including `finished`. In the setup on this page, a coordinator finishes only after its wait step, when every child has already ended.
- A child you start by hand has no `FAN_OUT_PARENT_BUILD_ID`, so the watcher does nothing.
- If the API can't be reached, the watcher keeps trying. Keep each child's `max_build_duration` close to how long it normally takes, as a last limit.

## Testing the same code on every machine

The start request takes a branch or a tag, not a commit. Two things can make a child test different code than its coordinator:

- **The branch moves.** If someone pushes to the branch while the coordinator is running, the children start from the newer commit.
- **The build is for a pull request.** Codemagic checks out a commit of the target branch and merges the pull request into it on the build machine. `CM_COMMIT` is the pull request's own commit. If the merge makes a new commit, that commit exists only on the coordinator's machine, and a child started from the source branch would test the pull request without the target branch's changes.

So the coordinator passes every child what it tested:

| Variable | Value |
|---|---|
| `FAN_OUT_COMMIT` | The commit the coordinator tested. |
| `FAN_OUT_MERGE` | Only when Codemagic's pull request merge made a new commit: the target commit and the pull request commit it merged. |
| `FAN_OUT_TREE` | The tree hash of the coordinator's files, which identifies their exact contents. |

The child workflow's checkout step, which runs right after the watcher, uses them:

{{< highlight bash "style=paraiso-dark">}}
#!/usr/bin/env bash
# Make this child build test exactly the files its coordinator tested.
#
# Child builds are started by branch name, so a push that lands while the
# coordinator runs would make them test a newer commit. And for a pull request,
# Codemagic tests the pull request merged into its target branch: the
# coordinator's machine makes that merge itself, so the merge commit exists
# only there. The coordinator passes what it tested:
#
#   FAN_OUT_COMMIT  the commit to check out
#   FAN_OUT_MERGE   for pull requests: "<target commit> <source commit>" to merge
#   FAN_OUT_TREE    the tree hash of the coordinator's files, checked at the end
set -euo pipefail

if [ -z "${FAN_OUT_COMMIT:-}" ]; then
  echo "Not started by a coordinator. Testing $(git rev-parse HEAD)."
  exit 0
fi

have_commit() {
  # Fetch a commit by its hash if the clone doesn't have it, for example in a shallow clone.
  git cat-file -e "$1^{commit}" 2>/dev/null || git fetch -q --no-tags --depth=50 origin "$1"
}

if [ -n "${FAN_OUT_MERGE:-}" ]; then
  read -r target source <<<"$FAN_OUT_MERGE"
  echo "Pull request build: merging $source into $target, as the coordinator did."
  have_commit "$target"
  have_commit "$source"
  if ! git merge-base "$target" "$source" >/dev/null; then
    # The two commits' common history isn't in the clone yet.
    git fetch -q --no-tags --unshallow origin "$target" "$source"
  fi
  git checkout -q --detach --force "$target"
  git -c user.name="Codemagic" -c user.email="builder@codemagic.io" merge -q --no-edit "$source"
elif [ "$(git rev-parse HEAD)" != "$FAN_OUT_COMMIT" ]; then
  echo "Branch is at $(git rev-parse HEAD), coordinator is at $FAN_OUT_COMMIT. Checking out $FAN_OUT_COMMIT."
  have_commit "$FAN_OUT_COMMIT"
  git checkout -q --detach --force "$FAN_OUT_COMMIT"
fi

tree=$(git rev-parse "HEAD^{tree}")
if [ -n "${FAN_OUT_TREE:-}" ] && [ "$tree" != "$FAN_OUT_TREE" ]; then
  echo "The files here (tree $tree) differ from the coordinator's (tree $FAN_OUT_TREE). Stopping." >&2
  exit 1
fi
echo "Testing the same files as the coordinator (tree $tree)."
{{< /highlight >}}

- If `FAN_OUT_MERGE` is set, it fetches both commits if the clone doesn't have them, checks out the target commit and merges the pull request commit into it, the same way Codemagic built the coordinator's checkout.
- Otherwise, if the branch has moved, it checks out the coordinator's commit, fetching it first if the clone doesn't have it, for example with a shallow clone. On GitHub this works for any commit that is part of the repository's history.
- Finally it compares the tree hash with the coordinator's and stops if they differ, so a child never tests other code without telling you. A commit that can't be fetched also stops the build, with `not our ref`.

In every pull request build we ran on Codemagic, the target commit was one the pull request already contained. The merge was a fast-forward, so the coordinator tested the pull request's own commit, including when that commit merged `main` into the pull request branch. The children checked out the same commit and confirmed the same tree hash. Redoing a merge in a child was tested only outside Codemagic, with the same script.

{{<notebox>}}
**Note:** Pull requests from forks weren't tested. The children are started from the pull request's source branch by name, and a fork's branches aren't part of your repository.
{{</notebox>}}

{{<notebox>}}
**Note:** The child build reads `codemagic.yaml` from the branch before this step runs, so if the workflow definition itself changed in the newer commit, the child uses the newer definition with the older code.
{{</notebox>}}

## Child build artifacts

- **Files are zipped.** Codemagic packs the files a workflow's `artifacts` patterns match into one `<app name>_<build number>_artifacts.zip`, even when only one file matches. The coordinator downloads the zip and reads the JUnit files from it.
- **Artifacts of failed builds are published.** A child whose tests failed still delivers its JUnit files.
- **Download links.** `GET /api/v3/builds/{build_id}` returns a new `short_lived_download_url` for every artifact each time you call it. The link works without the API token, so treat it like a password and don't print it in build logs. It stops working after a while: a link tested 67 minutes after it was issued still worked, and links tested after three hours returned `400` with `URL is expired`.

Read the artifacts right after the child finishes, as the coordinator does, and pass build IDs rather than download links between builds. A build that needs another build's files can always ask the API for a fresh link.

## Concurrency

Every machine in the fan-out is a concurrent build: a coordinator with two children uses three. If your team runs more builds than its concurrency allows, children wait in the queue while their coordinator keeps its slot.

- Count machines per run, not per workflow. Three pull requests that each fan out to three machines need nine concurrent builds to run without waiting.
- Make sure one event starts one coordinator. See [Pull request status checks](#pull-request-status-checks) for a trigger setup that doesn't run a pull request twice.
- Start children with a `priority` above `0`. Builds started by webhooks always have priority `0`, so queued children start before newly triggered coordinators take the free slots.
- Keep `FAN_OUT_TIMEOUT` and the coordinator's `max_build_duration` realistic. If children can't start because every slot is taken, the timeout ends the run and cancels them instead of holding the slots.

## Pull request status checks

Child builds post their own checks to the pull request, next to the coordinator's. Each check is named after its workflow's `name`, so a Flutter run with three shards shows **Flutter tests (3 shards)** for the coordinator and **Flutter test shard** for the children.

Children of one workflow share a check name, and the pull request shows only the latest run for each name. If shard 1 fails and shard 2 passes after it, the shard check can show as passing. The coordinator's check is the one that covers every result:

- In branch protection, require the coordinator's check only.
- Give child workflows a `name` that makes clear they are part of a run, such as `Flutter test shard`, so reviewers know to look at the coordinator first.

If a coordinator triggers on pushes to every branch and on pull requests, a push to a branch with an open pull request starts two coordinators for the same commit, each with its own children, and both post checks. The sample coordinators avoid this by triggering on pushes to `main` and pull requests into `main` only, as in the [coordinator workflow](#coordinator-workflow) above.

## `when: changeset` and API-started builds

[`when: changeset`](/yaml-running-builds/starting-builds-automatically/#using-changeset-inside-when) doesn't skip builds started through the API. Three builds of a workflow with a `changeset` condition, started through the API one after another on the same commit with no change in the watched folder, all ran.

Don't add `when` conditions to child workflows anyway. A skipped child means tests that didn't run, and the coordinator treats a `skipped` child as a failure. To run fewer tests when only part of the repository changed, decide in the coordinator which children to start.

## Further reading

- [Sharding Flutter tests across machines](/yaml-testing/parallel-testing-flutter/)
- [Running KMP iOS and Android tests in parallel](/yaml-testing/parallel-testing-kmp/)
- [Builds API](/rest-api/builds/) and the [API reference](https://codemagic.io/api/v3/schema#tag/builds)
- [Build statuses](/yaml-running-builds/build-statuses/)
- [Priority builds](/yaml-running-builds/priority-builds/)
- [Testing with codemagic.yaml](/yaml-testing/testing/)
- [Environment variables](/yaml-basic-configuration/environment-variables/)
