---
description: How to connect Codemagic workflows to an OpenVPN server
title: OpenVPN
weight: 2
---

[OpenVPN](https://openvpn.net/) is a VPN that connects clients to a private network through a VPN server, such as OpenVPN Access Server. When a Codemagic build machine connects to your OpenVPN server, the build can reach private resources such as internal APIs, package registries or test servers on their internal IP addresses without exposing them to the internet.

This guide shows how to connect Linux and macOS build machines to your OpenVPN server at the start of a build and disconnect it when the build finishes.

## Prerequisites

1. Configure your OpenVPN server to use split tunneling, so that only traffic for your private network goes through the VPN. In OpenVPN Access Server, go to **Configuration** > **VPN Settings** and set **Should client Internet traffic be routed through the VPN?** to **No**. If all traffic is routed through the VPN, the build machine can lose its connection to Codemagic's services.
2. Create a user for your builds, for example `cicd-client`, and download a client profile (`.ovpn` file) that connects without prompting for a username or password. In OpenVPN Access Server, enable **Allow Auto-login** for the user under **User Management** > **User Permissions**, and create the profile under **User Profiles** with the **Autologin** option checked.
3. Base64 encode the profile, for example with `cat client.ovpn | base64 | pbcopy` on macOS. See [Storing binary files](/yaml-basic-configuration/configuring-environment-variables/#storing-binary-files) for the commands on other operating systems.
4. In Codemagic, add the encoded profile as an environment variable named `OVPN_CONFIG` in a group called `openvpn`, and mark it as **Secret**. See [Configuring environment variables](/yaml-basic-configuration/configuring-environment-variables/) for details.

{{<notebox>}}
**Note:** The client profile contains the certificate and private key used to connect to your OpenVPN server. Store it only as a Codemagic Secret and do **NOT** commit it to your repository.
{{</notebox>}}

## Workflow configuration

The workflow installs the OpenVPN client and connects in `pre_clone_scripts`, so the VPN is available before the repository is cloned. This lets you clone repositories that are only reachable through the VPN.

Writing files to the clone directory in pre-clone scripts makes cloning fail, so the profile is written to `~/vpn` instead.

Select the tab for the operating system of your build machine:

{{< tabpane >}}

{{< tab header="Linux" >}}
{{<markdown>}}
On Linux machines, OpenVPN is installed with `apt-get`.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  openvpn-linux:
    name: OpenVPN on Linux
    instance_type: linux_x4
    environment:
      groups:
        # Add OVPN_CONFIG as a Secret in this group.
        - openvpn
    pre_clone_scripts:
      - name: Install and connect OpenVPN
        script: |
          sudo apt-get update
          sudo apt-get install -y openvpn

          mkdir -p ~/vpn
          echo "$OVPN_CONFIG" | base64 -d > ~/vpn/client.ovpn

          sudo openvpn --config ~/vpn/client.ovpn --daemon --log ~/vpn/openvpn.log

          # Wait for the tunnel to come up before the build continues.
          for _ in $(seq 1 30); do
            if sudo grep -q "Initialization Sequence Completed" ~/vpn/openvpn.log 2>/dev/null; then
              echo "Connected to OpenVPN."
              exit 0
            fi
            sleep 1
          done
          echo "OpenVPN didn't connect within 30 seconds:"
          sudo cat ~/vpn/openvpn.log
          exit 1

    scripts:
      - name: Access private resources
        script: |
          # ... your steps that use hosts on the private network

    publishing:
      scripts:
        # Publishing scripts run even when the build fails.
        - name: Disconnect OpenVPN
          script: sudo pkill openvpn || true
{{< /highlight >}}
{{</markdown>}}
{{< /tab >}}

{{< tab header="macOS" >}}
{{<markdown>}}
On macOS machines, OpenVPN is installed with Homebrew.

{{< highlight yaml "style=paraiso-dark">}}
workflows:
  openvpn-macos:
    name: OpenVPN on macOS
    instance_type: mac_mini_m6
    environment:
      groups:
        # Add OVPN_CONFIG as a Secret in this group.
        - openvpn
    pre_clone_scripts:
      - name: Install and connect OpenVPN
        script: |
          HOMEBREW_NO_AUTO_UPDATE=1 brew install openvpn

          mkdir -p ~/vpn
          echo "$OVPN_CONFIG" | base64 -d > ~/vpn/client.ovpn

          sudo openvpn --config ~/vpn/client.ovpn --daemon --log ~/vpn/openvpn.log

          # Wait for the tunnel to come up before the build continues.
          for _ in $(seq 1 30); do
            if sudo grep -q "Initialization Sequence Completed" ~/vpn/openvpn.log 2>/dev/null; then
              echo "Connected to OpenVPN."
              exit 0
            fi
            sleep 1
          done
          echo "OpenVPN didn't connect within 30 seconds:"
          sudo cat ~/vpn/openvpn.log
          exit 1

    scripts:
      - name: Access private resources
        script: |
          # ... your steps that use hosts on the private network

    publishing:
      scripts:
        # Publishing scripts run even when the build fails.
        - name: Disconnect OpenVPN
          script: sudo pkill openvpn || true
{{< /highlight >}}
{{</markdown>}}
{{< /tab >}}

{{< /tabpane >}}

## Checking the connection

Resources behind the VPN are reached on their internal IP addresses. For example, this script step in the `scripts` section of your workflow calls an API at the private IP address `10.0.1.25` on port `8080`:

{{< highlight yaml "style=paraiso-dark">}}
    scripts:
      - name: Call an API on the private network
        script: curl --fail --max-time 30 http://10.0.1.25:8080/health
{{< /highlight >}}

If the request times out, check the OpenVPN log in `~/vpn/openvpn.log` with `sudo cat ~/vpn/openvpn.log`, and make sure your OpenVPN server allows the user to reach that address.
