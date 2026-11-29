# Requirements and systems

<!-- markdownlint-disable MD013 -->

What fips-ui needs, and what works on which system. How to install it on each is in [install.md](install.md).

## Requirements

- Node.js 22.18+, 23.6+ or 24+ (the backend is TypeScript run directly by Node's unflagged type stripping; no build step for the server)
- A running `fips` daemon; the UI user must be in the **`fips`** group to reach `/run/fips/control.sock`
- `journalctl` access to the fips unit for the Logs page (membership in `systemd-journal`, or `adm` on Debian, or being the same user that runs the daemon)
- For node management: the privileged helper (`sudo ./deploy/setup-local.sh`, [install.md](install.md)), `bash`, `python3` with PyYAML for the configuration editor (Arch `python-yaml`, Debian/Ubuntu `python3-yaml`, Fedora `python3-pyyaml`), `nft` (Linux) or pf (FreeBSD, macOS) for the firewall
- `git` for fips-ui's self-update and for merging `fips.yaml` with the template after daemon upgrades

## Operating systems

The dashboard reads the daemon through its control socket and asks the local service manager and log system
for everything else, so the read-only pages work wherever FIPS runs:

| | Control endpoint | Service state and actions | Logs page |
|---|---|---|---|
| Linux, systemd | `/run/fips/control.sock` | systemctl | journald |
| Linux, OpenRC | `/run/fips/control.sock` | rc-service | `/var/log/fips/fips.log` or `/var/log/fips.log` |
| OpenWrt | `/run/fips/control.sock` | procd (ubus, `/etc/init.d/fips`) | logread |
| macOS | `/var/run/fips/control.sock` | launchd (`com.fips.daemon`) | `/var/log/fips/fips.log`, else unified log |
| NixOS | `/run/fips/control.sock` | systemd; installed with the flake's NixOS module ([install.md](install.md#nixos)) | journald |
| FreeBSD | `/var/run/fips/control.sock` | rc.d (`service fips`) | `/var/log/fips/fips.log` or `/var/log/fips.log` |
| Windows | TCP `127.0.0.1:21210` | Service Control Manager | `%ProgramData%\fips\logs\fips.log` |

What works beyond the read-only pages:

| Feature | Where |
| ------- | ----- |
| Configuration editor, service buttons, hosts file through the helper | Linux with systemd, NixOS, FreeBSD, pfSense; macOS experimental |
| Firewall | Linux (nftables), FreeBSD (pf); macOS experimental; not pfSense or NixOS (their own firewall) |
| Web UI over the mesh | Linux and NixOS (nftables guard), FreeBSD (pf guard); macOS experimental; not pfSense |
| Hosts-file editor | everywhere: through the helper where it runs, elsewhere directly when the UI may write the file |
| fips.yaml template merge after daemon upgrades | where the helper applies the configuration (skipped elsewhere) |
| Daemon upgrade | all of the above except NixOS, where the flake updates fips (tested on Linux) |
| Fresh fips install | Debian/Ubuntu (.deb), other Linux with systemd (tarball), FreeBSD, macOS; pfSense once upstream publishes its package |
| Public domains (install, update, units) | Linux with systemd (fips-pub-domains ships systemd units), not NixOS (its configuration installs them); the page reads their sockets everywhere |
| Security scan | Linux, through the helper (v13); on NixOS without the patch checks ([security-scan.md](security-scan.md)) |
| Exit node | where fips-exit runs, which is Linux; clients through the helper (v14); settings, install and update from its releases through helper v15 on Linux with systemd, not NixOS ([exit-node.md](exit-node.md)) |
| fips-ui self-update | everywhere from a git checkout; restarts itself under the services `setup-local.sh` installs; on NixOS through the flake |

`deploy/setup-local.sh` installs the helper and a service on Linux with systemd, FreeBSD, pfSense and macOS; NixOS uses the flake's module; installation per system, including OpenRC, OpenWrt and Windows, is in [install.md](install.md).
