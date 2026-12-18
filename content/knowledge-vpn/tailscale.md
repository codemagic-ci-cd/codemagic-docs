---
description: How to connect Codemagic workflows to a Tailscale network
title: Tailscale mesh VPN
weight: 1
---

[Tailscale](https://tailscale.com/) is a mesh VPN that connects devices into a private network called a tailnet. When a Codemagic build machine joins your tailnet, the build can reach private resources such as internal APIs, package registries or test servers without exposing them to the internet.

This guide shows how to connect Linux and macOS build machines to your tailnet at the start of a build and disconnect them when the build finishes.

## Prerequisites

1. In the [Tailscale access controls](https://login.tailscale.com/admin/acls), add a tag for your build machines, for example `tag:ci`, to `tagOwners`, and make sure your access rules allow that tag to reach the resources the build needs.
2. In the Tailscale admin console, go to **Settings** > **OAuth clients** and create an OAuth client with write access to **Auth Keys**, assigned to the `tag:ci` tag.
3. In Codemagic, add the OAuth client secret as an environment variable named `TAILSCALE_OAUTH_CLIENT_SECRET` in a group called `tailscale`, and mark it as **Secret**. See [Configuring environment variables](/yaml-basic-configuration/configuring-environment-variables/) for details.

The workflows below pass the OAuth client secret to `tailscale up` as an auth key. The `ephemeral=true` parameter registers the build machine as an ephemeral node, so Tailscale removes it automatically if the build is cancelled or times out before it disconnects. The `preauthorized=true` parameter skips manual device approval.

## Workflow configuration

Select the tab for the operating system of your build machine:

{{< tabpane >}}

{{< tab header="Linux" >}}
{{<markdown>}}
On Linux machines, Tailscale is installed with its official install script and runs as a `systemd` service.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  tailscale-linux:
    name: Tailscale on Linux
    instance_type: linux_x4
    environment:
      groups:
        # Add TAILSCALE_OAUTH_CLIENT_SECRET as a Secret in this group.
        - tailscale
    pre_clone_scripts:
      - name: Install and connect Tailscale
        script: |
          #!/usr/bin/env bash
          set -euo pipefail
          set +x
          : "${TAILSCALE_OAUTH_CLIENT_SECRET:?Add this Secret to the tailscale group}"

          curl --fail --show-error --silent --location \
            --connect-timeout 10 --max-time 60 \
            https://tailscale.com/install.sh | sh
          sudo systemctl start tailscaled

          # Ephemeral: the node is removed automatically if the build is
          # cancelled or times out before the publishing logout runs.
          sudo tailscale up \
            --auth-key="${TAILSCALE_OAUTH_CLIENT_SECRET}?ephemeral=true&preauthorized=true" \
            --advertise-tags=tag:ci \
            --hostname="codemagic-${CM_BUILD_ID}" \
            --accept-dns=true \
            --timeout=60s

    scripts:
      - name: Access private resources
        script: |
          # ... your steps that use hosts on the tailnet

    publishing:
      scripts:
        # Publishing scripts run even when the build fails.
        - name: Disconnect Tailscale
          script: sudo tailscale logout || true
{{< /highlight >}}
{{</markdown>}}
{{< /tab >}}

{{< tab header="macOS" >}}
{{<markdown>}}
On macOS machines, Tailscale is installed with Homebrew and the `tailscaled` daemon is started as a `launchd` service with `brew services`.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  tailscale-macos:
    name: Tailscale on macOS
    instance_type: mac_mini_m6
    environment:
      groups:
        # Add TAILSCALE_OAUTH_CLIENT_SECRET as a Secret in this group.
        - tailscale
    pre_clone_scripts:
      - name: Install and connect Tailscale
        script: |
          #!/usr/bin/env bash
          set -euo pipefail
          set +x
          : "${TAILSCALE_OAUTH_CLIENT_SECRET:?Add this Secret to the tailscale group}"

          HOMEBREW_NO_AUTO_UPDATE=1 brew install tailscale
          sudo brew services start tailscale

          # Wait for the daemon to create its socket before connecting.
          for _ in $(seq 1 30); do
            [ -S /var/run/tailscaled.socket ] && break
            sleep 1
          done

          # Ephemeral: the node is removed automatically if the build is
          # cancelled or times out before the publishing logout runs.
          sudo tailscale up \
            --auth-key="${TAILSCALE_OAUTH_CLIENT_SECRET}?ephemeral=true&preauthorized=true" \
            --advertise-tags=tag:ci \
            --hostname="codemagic-${CM_BUILD_ID}" \
            --accept-dns=true \
            --timeout=60s

    scripts:
      - name: Access private resources
        script: |
          # ... your steps that use hosts on the tailnet

    publishing:
      scripts:
        # Publishing scripts run even when the build fails.
        - name: Disconnect Tailscale
          script: sudo tailscale logout || true
{{< /highlight >}}
{{</markdown>}}
{{< /tab >}}

{{< /tabpane >}}

## Resolving tailnet hostnames

MagicDNS names aren't always picked up by the build machine's system resolver. If a tailnet hostname doesn't resolve, look up its Tailscale IP address and pass it to your tool directly. For example, this script step in the `scripts` section of your workflow uses `curl --resolve` to reach a device named `api-server` on port `8080`:

{{< highlight yaml "style=paraiso-dark">}}
    scripts:
      - name: Call an API on the tailnet
        script: |
          ip=$(sudo tailscale ip -4 api-server)
          curl --resolve "api-server:8080:${ip}" http://api-server:8080/health
{{< /highlight >}}

Run `sudo tailscale status` to list the devices the build machine can see on the tailnet.
