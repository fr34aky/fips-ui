# FIPS UI

A web dashboard to **watch and manage a [FIPS](https://github.com/jmcorgan/fips) mesh node**, from a browser on
the node or from other FIPS nodes over the mesh. It runs on Linux, NixOS, FreeBSD, pfSense, macOS and Windows.

![overview](docs/screenshots/overview.png)

## Install

On Linux with systemd, with Node.js 22.18+, 23.6+ or 24+ and git:

```sh
git clone https://github.com/fr34aky/fips-ui.git && cd fips-ui
npm run install:all && npm run build
sudo ./deploy/setup-local.sh      # the helper and a service; offers to install fips when it is missing
```

Then browse to `http://127.0.0.1:8321`; from another machine through an SSH tunnel
(`ssh -L 8321:127.0.0.1:8321 node`), or over the mesh once **Access → Web UI over the mesh** is on.

Other systems (NixOS, FreeBSD, pfSense, macOS, OpenRC, OpenWrt, Windows) and each distribution's
prerequisites: [docs/install.md](docs/install.md).

## What it does

- **Watches the node:** identity, peers, the spanning tree, metrics over 24 hours, transports and sessions,
  protocol internals, the live log, reachability probes against any npub or name, and `fips-gateway`'s pool.
- **Manages it:** connects and disconnects peers, edits `fips.yaml` (secrets redacted, rolled back if the
  daemon does not stay up), the fips firewall and the fips services, through a small helper installed once
  from a shell. The web UI never asks for a sudo password.
- **Upgrades fips** from a release or from source, with backups and rollback; installs it on a machine
  without it; and updates **fips-ui itself**.
- **Over the mesh:** other FIPS nodes open the dashboard, authorised by npub as viewers or admins, with no
  password.
- **Names:** edits the FIPS hosts file, shows names next to npubs everywhere, and syncs them between nodes in
  a tree below a master node.
- **Security scan** of the machine (Linux): what listens and who may reach it, updates, known
  vulnerabilities and settings, scored 0-100 with a fix for each finding.
- **Node manager:** other nodes' fips-ui, managed from this one, with standby managers.
- **Exit node** and **Public domains** pages where the node runs fips-exit or fips-pub-domains.

Every page in full: [docs/pages.md](docs/pages.md).

## Works with

| Project | What it gives the dashboard |
| ------- | --------------------------- |
| [fips](https://github.com/jmcorgan/fips) | The node it shows, through the daemon's control socket. |
| [fips2go](https://github.com/fr34aky/fips2go) | FIPS on Android. The phone can sync its Mesh names from this node, and open the dashboard over the mesh. |
| [fips-exit](https://github.com/fr34aky/fips-exit) | Exit nodes: the Exit node page installs and updates fips-exit, edits who may use this node's exit, and its settings. |
| [fips-pub-domains](https://github.com/fr34aky/fips-pub-domains) | Public domain names over fips: the Public domains page installs and runs it. |

## Documentation

| Document | Covers |
| -------- | ------ |
| [docs/install.md](docs/install.md) | Installing and running fips-ui as a service on Linux, NixOS, FreeBSD, pfSense, macOS and Windows |
| [docs/systems.md](docs/systems.md) | Requirements, and what works on which system |
| [docs/pages.md](docs/pages.md) | Every page of the dashboard |
| [docs/configuration.md](docs/configuration.md) | The environment variables |
| [docs/security-model.md](docs/security-model.md) | What can change the node, who may, and what keeps others out |
| [docs/api.md](docs/api.md) | The JSON API, every endpoint |
| [docs/mesh-access.md](docs/mesh-access.md) | Web UI over the mesh: why no login is needed, roles, the spoofing guard |
| [docs/hosts.md](docs/hosts.md) | The hosts-file editor, names next to npubs, web UI access per name |
| [docs/hosts-sync.md](docs/hosts-sync.md) | Syncing names between nodes: master, distribution and follower nodes, the hierarchy, loops, conflicts |
| [docs/node-management.md](docs/node-management.md) | The helper, the configuration editor and its redaction, firewall rules, services |
| [docs/upgrade.md](docs/upgrade.md) | Upgrading the fips daemon, the privilege model, the fips.yaml template merge |
| [docs/self-update.md](docs/self-update.md) | fips-ui updating itself |
| [docs/security-scan.md](docs/security-scan.md) | The security scan: what it checks, the score, ignoring findings, the schedule |
| [docs/fleet.md](docs/fleet.md) | The Node manager: other nodes' fips-ui instances managed from this one over the mesh, standby managers for recovery |
| [docs/exit-node.md](docs/exit-node.md) | The Exit node page: fips-exit's install and update, its services, client list and settings |
| [docs/public-domains.md](docs/public-domains.md) | The Public domains page: fips-pub-domains' resolver and domain server, zones, installing and updating them |
| [docs/nostr-mirror.md](docs/nostr-mirror.md) | The repository on Nostr (ngit): keeping the mirror in step, pull requests opened there |

## Development

```sh
npm run dev                  # API on :8321 with auto-reload, Vite on :5173 with proxy
npm test                     # unit tests
node scripts/smoke-test.mjs  # checks a running instance
```

The server has no dependencies and no build step: Node runs its TypeScript directly. The code layout is in
[CONTRIBUTING.md](CONTRIBUTING.md#project-layout).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, [PR-REVIEW.md](PR-REVIEW.md) for the review
checklist every PR goes through, and [CHANGELOG.md](CHANGELOG.md) for what changed between releases.
Every pull request runs smoke tests that install fips-ui on Linux (systemd, Debian, Fedora, Arch, Alpine),
FreeBSD, macOS, Windows and a NixOS VM (`.github/workflows/smoke.yml`); `node scripts/smoke-test.mjs` runs the same checks
against a local installation.

## License

MIT. FIPS itself is © its authors, MIT licensed.
