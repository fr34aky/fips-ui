# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Exit node page: the *Last advert* card shows, under *It says*, what the
  advert's last run said of the exit itself: the uplink, how much of the
  last 30 days it was up, and the band its active packages are in (5+,
  10+, 25+ …; only bought ones, never under 5), as `fips-exit-pay find`
  shows them. fips-exit 0.18.0 keeps them in the run's state; before it,
  the row is not there. The exit node docs say how active packages are
  counted, and why by band.

## [0.22.0] - 2026-12-13

### Added

- Exit node page: `UPLINK_MBIT`, the exit's uplink in Mbit/s, which
  fips-exit 0.17.0 says in its advert, as the operator's word (its
  reputation's phase 4: fips2go and `fips-exit-pay find` show it beside how
  much of the last 30 days the exit was up, which fips-exit measures
  itself). 1 to 100000; saving it runs the advert at once while its timer
  runs, and is refused where the installed fips-exit does not read it.
  Needs helper v22: run `sudo ./deploy/setup-local.sh`.

## [0.21.1] - 2026-12-12

### Fixed

- Web UI over the mesh: opening a node under a hosts-file name such as
  `home.fips:8321` redirects to `<its npub>.fips:8321` instead of loading a
  page whose every request is refused (since 0.21.0 the mesh listener
  accepts only the node's own names). The API still refuses such names, so
  the DNS-rebinding fix stands: a page served under a rebound name gets only
  a redirect to another origin, which it cannot read.

### Changed

- CI: `actions/checkout` 7.0.1, `actions/setup-node` 7.2.0,
  `actions/upload-artifact` 7.0.2 and `actions/download-artifact` 8.0.2,
  their current major versions. `nix-community/cache-nix-action` stays at
  6.1.3: 7.0.2 fails to restore its own cache with Determinate Nix 3.25
  (nix-community/cache-nix-action#372). The comment beside each pinned SHA
  names only its version (`# v7.0.1`), which Dependabot updates along with
  the SHA; with a date after the version, it had left the old version there
  or garbled it. `DeterminateSystems/nix-installer-action` keeps
  `# main, <date>`: it follows `main`, not a release.

## [0.21.0] - 2026-12-12

### Added

- Exit node: **what the exit does**, for admins, from fips-exit's read
  commands (`--json`, fips-exit 0.12.0 on) through helper v21's
  `exit-report`, every 30 seconds while the page is open. On any exit what
  it has carried, and with `CLIENT_COUNTS=on` what each client moved. With
  `ACCESS=paid` a **Selling access** card: the payment service, the wallet
  at each mint with what `WALLET_CAP` and `SWEEP_TO` say, the packages and
  the newest orders. It changes nothing; money is taken out from a shell.
  Run `sudo ./deploy/setup-local.sh` for helper v21.
- Exit node: **Run by**. `OPERATOR`, under Being found, is the npub of the
  organization that runs the exit (fips-exit 0.11.0 on); saving it runs the
  advert at once. It needs helper v19, which takes nothing but an npub for
  it: run `sudo ./deploy/setup-local.sh`. Saving an npub is refused where
  the installed script does not read the key.
- Exit node: **Last advert**, for every role: what the advert's last run
  did, from the file fips-exit 0.12.0 keeps
  (`/var/lib/fips-exit/advert.json`, `FIPS_EXIT_ADVERT_STATE`). Whether it
  went out and why not, what each relay said, the local network and, with
  `OPERATOR`, the organization's newest list: whether it names this exit,
  and per relay whether the relay has it. Where it does not name the exit,
  the `fips-exit-pay operator` command that makes a list that does, for the
  organization to sign.

### Changed

- CI: the actions in `.github/workflows/` are pinned to full commit SHAs, of
  the versions they ran before (a comment names each version and its date),
  so a tag moved upstream cannot change what CI runs.
  `DeterminateSystems/nix-installer-action`, which followed `main`, is pinned
  to its head of 2026-12-10. Dependabot (`.github/dependabot.yml`) proposes
  their updates, in one pull request a week.

### Fixed

- Upgrade: a new fips that does not come back after the restart is rolled
  back by itself. Where the daemon ran before the upgrade and the new one
  does not answer within 120 seconds, or another version answers, the job
  puts back the backup it took, restarts the service and waits for the
  previous version to answer; a restart that fails with no daemon answering
  afterwards (on Windows, a service that does not start again) is rolled
  back the same way. Until now the job only failed, and a node upgraded
  from a Node manager stayed off the mesh, where nothing could reach it to
  roll it back. The job says how the rollback went and, where it failed too,
  the command to run on the node. Nothing is rolled back without a restart,
  in a dry run, or where no daemon ran before the upgrade.
- Helper v20: `install` and `rollback` check every binary before they
  replace any, so one that does not run (a `fips-gateway`, say) no longer
  leaves a mix of old and new binaries. Run `sudo ./deploy/setup-local.sh`
  to install it.

### Security

- Web UI over the mesh accepts as `Host` only this node's own names: its
  fips0 address, `<its npub>.fips` and the public domains it serves itself.
  Since 0.3.0 it accepted any `<name>.fips`, and a hosts-file name means
  whatever the visitor's file says at the moment. A hosts-sync master,
  whose entries win over a follower's own, could map `wiki` to its own
  node, serve a page at `wiki.fips:8321` and then map `wiki` to this node:
  the page's requests reached this node with the visitor's npub and a
  matching `Origin`, so it could make changes as that visitor, an admin
  perhaps. Open a node by its npub name or its address instead. The
  `FIPS_UI_ALLOWED_HOSTS` example (docs, NixOS module) no longer suggests a
  `.fips` name, which whoever writes the hosts file can point elsewhere.
- Upgrade: a release that publishes no checksum file for this system is
  refused, before anything is downloaded, and the page's Install button for
  it is off. It was installed unverified, while every other install fips-ui
  makes (fresh fips installs, fips-pub-domains, fips-exit) already refused
  one.
- The Node manager passes back only JSON and event streams from a managed
  node (`/api/fleet/nodes/<npub>/api/…`); anything else is refused with an
  error. Until now a node could answer with a page of its own, which then
  ran in the manager's origin. A link the node put on its own pages (a
  relative release-notes address on the Upgrade page) was enough for that
  page to change the manager's access list: root on the manager through the
  helper, and admin on every node it manages.
- Every API answer, a managed node's forwarded ones included, is sent with
  `X-Content-Type-Options: nosniff` and `Content-Security-Policy:
  default-src 'none'; frame-ancestors 'none'; sandbox`, so that one opened
  as a page runs nothing. Every answer, the frontend's pages included, is
  sent with `X-Frame-Options: DENY` and `frame-ancestors 'none'`: no other
  site can show the dashboard in a frame.
- Release and commit links whose address comes from a node or from GitHub
  (Upgrade, Exit node, Public domains, the fips-ui update card and badge)
  are links only to `https://github.com/`; any other address is shown as
  text.

## [0.20.0] - 2026-12-11

### Removed

- Exit node: **Who runs it** (0.19.0), as fips-exit 0.9.0 takes the
  operator's tag out of its adverts again: it tied the operator's own Nostr
  identity, in public, to a machine that carries strangers' traffic. Helper
  v18 is v16's verbs again, without `exit-operator-print` and
  `exit-operator-take`, numbered past v17 so that the page asks a node
  with v17 to run `sudo ./deploy/setup-local.sh`. While
  `/etc/fips-exit/operator.json` is on the node, the Exit node page says
  that a fips-exit 0.8.0 names that operator in each advert: update
  fips-exit to 0.9.0 and delete the file.

## [0.19.0] - 2026-12-11

### Added

- Exit node: **Who runs it**, fips-exit 0.8.0's operator (its Web of Trust,
  phase 1). The operator signs, with their own Nostr key and their own
  signer, an event saying that they run this exit until a date; each advert
  then carries it, and fips2go and `fips-exit-pay find` show the exit as run
  by that npub. The card shows who is named and until when, and from 30 days
  before that date that it is time to sign again. An admin gets the event to
  sign (`fips-exit operator --days N`), signs it elsewhere (Amber through
  `fips-exit-pay sign`, `nak`, a bunker, an extension), and pastes it back;
  fips-exit checks and keeps it, and the advert runs at once. The operator's
  secret key never reaches the node. Needs helper v17 (`exit-operator-print`,
  `exit-operator-take`): run `sudo ./deploy/setup-local.sh` once. With an
  older fips-exit the card says to update it.

## [0.18.0] - 2026-11-30

### Added

- Exit node settings: **On the local network** (`ADVERT_MDNS`), fips-exit
  0.7.0's advert on the node's own LAN by mDNS, through Avahi, where fips2go
  0.16.0 and `fips-exit-pay find` find the exit with no relay and no internet.
  The relays may then be left empty. Saving `on` asks the installed `fips-exit`
  script whether it reads the key, and refuses where it does not (before 0.7.0
  the key is ignored, and with no relays there would be no advert at all).
  A change runs the advert at once while its timer runs, so the exit is
  announced, or taken off the network, now rather than at the next hourly run.
  With it on, the page shows whether `avahi-daemon` runs; fips-ui does not
  install or start it. With it off, the page says so while an earlier
  announcement is still there. Writing `on` or `off` needs helper v16: run
  `sudo ./deploy/setup-local.sh` once. With an older helper only the default
  can be chosen, which removes the line.
- Exit node settings: a choice the file has in a form the page does not offer
  (written from a shell) is shown as the file has it, not as the default.

## [0.17.1] - 2026-11-30

### Fixed

- Exit node settings: the advert's relays take `default`, the list fips-exit
  0.3.0 carries itself (a relay on the mesh first, then public relays that
  fips2go and `fips-exit-pay find` also look in), alone or together with
  relays of your own. The page refused it as "not a relay address". Saving
  asks the installed `fips-exit` script what `default` stands for and how many
  relays it publishes to, and counts as it does (`default` expanded, each relay
  once; 12 from 0.3.0, 8 before), so a list it would refuse at every advert is
  refused here instead; an older script, without a list, refuses `default`.
  The relays themselves are checked as fips-exit checks them (host, port, and
  `ws://<npub>.fips` for a relay on the mesh). The empty field no longer shows
  example relays: empty means no advert.
- Exit node page: **Check now** next to the newest release asks GitHub at once.
  A release published since the last check (up to six hours earlier) showed
  only after that wait, or after a restart of fips-ui.

### Documentation

- The repository is mirrored on Nostr (ngit), and `docs/nostr-mirror.md`
  says how it is kept in step and how pull requests opened there reach
  GitHub's CI: `scripts/mirror-ngit-prs.sh` pushes them to a fork.

## [0.17.0] - 2026-11-29

### Added

- The Exit node page manages fips-exit itself, not only its client list
  (helper v15; run `sudo ./deploy/setup-local.sh` once):
  - **Install** fips-exit on a Linux node with systemd that does not have it.
    The newest release is downloaded from GitHub and checked against its
    `SHA256SUMS`, then installed where fips-exit's `install.sh` puts it, and
    started.
  - **Update** to a newer release. The services that run are restarted.
  - **Settings**: `/etc/fips-exit/config` as a form, with the network,
    access, selling and advert settings. Only the changed lines are
    rewritten; comments and keys the page does not know stay. The units
    that read a changed key are restarted, and if one does not come back
    up the previous file is put back.
  - Start, stop and boot for the payment service (`fips-exit-payd`) and the
    advert's timer.

## [0.16.1] - 2026-11-29

### Fixed

- `setup-local.sh` finds a Node installed with nvm on Debian and Ubuntu.
  nvm sets itself up at the end of `~/.bashrc`, which the login shell the
  script asks for node leaves early, so it stopped with "node not found"
  unless the binary was passed by hand. When PATH has no node, or only one
  too old (a distribution's 18 next to nvm's 24), it now loads `nvm.sh`
  from `$NVM_DIR`, `~/.nvm`, `~/.config/nvm` or the Homebrew and Arch nvm
  packages, and takes nvm's default Node. The "too old" error now says to
  pass a newer node as the second argument.

### Changed

- `npm run install:all`, `build`, `dev` (and `dev:server`, `dev:web`),
  `start` and `test` stop at once with a clear message when Node is older
  than 22.18 (or 23.0 to 23.5), naming the version found and where to get a
  current one, instead of failing deep inside Vite with `does not provide an
  export named 'styleText'` (`scripts/check-node.cjs`).

### Documentation

- A short README: what fips-ui is, an install, what it does in a line
  each, the projects it works with and a table of the documentation. The
  rest moved to pages of their own: `docs/pages.md` (every page),
  `docs/systems.md` (requirements, what works on which system),
  `docs/configuration.md` (the environment variables), `docs/api.md` and
  `docs/security-model.md`; running as a dedicated account is in
  `docs/install.md`, the project layout in `CONTRIBUTING.md`.
- The dedicated-account steps create the account's home, which fips-ui's
  settings need, and say how to point the unit at a current Node.
- `FIPS_UI_TOKEN` goes into the service's settings file on every system,
  not only `/etc/default/fips-ui`; the security model states the
  browser-origin checks as the server applies them.

## [0.16.0] - 2026-11-25

### Added

- **Exit node** page, where the node runs
  [fips-exit](https://github.com/fr34aky/fips-exit): the service's state and
  the mesh clients allowed to send their internet traffic out through this
  node, each with its mesh address and its address inside the tunnel. Admins
  allow a client by npub or fips address, remove one, and start, stop, enable
  or disable the service. Reads need no privilege; changes go through the
  helper's new `exit-add` and `exit-remove` (helper v14: run
  `sudo ./deploy/setup-local.sh` once), which run `fips-exit add` and
  `remove` with a checked fips address and a one-word name
  (`GET /api/exit/state`, `POST /api/admin/exit/client`,
  `POST /api/admin/exit/client/remove`). See `docs/exit-node.md`.

## [0.15.0] - 2026-11-12

### Added

- Security page: a switch per finding leaves it out of the score, e.g. a port
  that is open on purpose; it stays listed under **Ignored** and counts again
  when switched on. The switch applies to the whole history, so the trend stays
  comparable, and to the grade the Node manager shows. The ignored ids are kept
  with the scan schedule (`POST /api/admin/security/ignore`).

### Changed

- The security scan runs daily by default, at 03:00; the schedule offers
  **Daily** at an hour or **Weekly** on a weekday. A schedule saved by an
  earlier version stays weekly; a node that never saved one scans daily from
  now on.

## [0.14.2] - 2026-11-05

### Fixed

- Works with a fips daemon from 2026-10-26 on, where the IPv6 adapter answers
  for itself on a socket beside the control socket (`control-ipv6tun.sock`):
  the TUN name, state and effective IPv6 MTU, and `show_listening_sockets`.
  Against such a daemon the Overview flashed `listening: unknown command:
  show_listening_sockets` every few seconds, the "Listening on fips0" panels
  were empty, the node name in the header lost its TUN device, and mesh
  access and the security scan did not learn the TUN name. The adapter socket
  is asked where it exists (override: `FIPS_IPV6TUN_SOCKET`) and the control
  socket otherwise, so older daemons keep working; where neither answers the
  Overview says so instead of showing a TUN that is not there.

## [0.14.1] - 2026-10-24

### Fixed

- The **Security** menu item shows on every Linux node for admins. Where the
  helper is older than v13 the page says how to install it; the item was
  hidden there, so nothing told you the page existed.
- `deploy/setup-local.sh` rebuilds the frontend when the checkout changed
  since it was last built. After `git pull` and `setup-local.sh` (to install a
  new helper) a node kept serving the previous frontend, e.g. without the
  Security page. `npm run build` now records the `web/` tree it was built from
  in `web/dist/.build-source`; the rebuild runs as the UI user after the helper
  is installed and replaces the old frontend only when it succeeds.
- The Security page names the right fix: `install-upgrade-helper.sh` on Linux
  without systemd, and python3 and `ss` where a v13 helper cannot scan.

## [0.14.0] - 2026-10-24

### Added

- **Security** page (admins): a weekly scan of the machine, through a new
  read-only helper command (`security-scan`, helper v13, Linux). It lists every
  listening service with what the host firewall (nftables, ufw, firewalld or
  iptables) does with a new connection from the LAN and from the mesh, pending
  and security updates and known vulnerabilities from the distribution's own
  tools (apt and debsecan, dnf updateinfo, pacman with arch-audit, zypper),
  reboots and restarts updates wait for, and SSH, kernel, account and fips file
  settings. Findings are scored 0-100 with a grade and a fix for each; the
  newest 12 reports are kept for a trend. Scans run on a chosen weekday and
  hour (a missed one runs when fips-ui is back) or with **Scan now**
  ([docs/security-scan.md](docs/security-scan.md)).
- Node manager: a **Security** column with each managed node's grade and score.

## [0.13.0] - 2026-10-13

### Added

- Role `superadmin` for Web UI over the mesh: admin, plus the upcoming Node
  manager page on a node that manages other nodes. The local listener is now
  superadmin; admin keeps exactly its former rights.
- **Node manager** page (superadmins): a list of other fips nodes whose fips-ui
  this one reaches over the mesh, probed every 30 seconds for reachability,
  daemon and fips-ui versions, available updates, the helper version and
  whether every manager is listed as an admin there. Standby managers can be
  named for the day this node is lost ([docs/fleet.md](docs/fleet.md)).
- **Open** a managed node from the Node manager: every page of this dashboard
  (peers, logs, configuration, firewall, access, upgrade, …) shown for that
  node, through this node's backend, which forwards the node's own API over
  the mesh. The sidebar says which node is open and leads back.
- **Sync managers**: one click makes every manager (this node and the
  standbys) an admin on a managed node, or on all nodes that lack one; nobody
  is removed or demoted there. A node told to update its fips-ui, or to
  install fips, is shown as *restarting* until it answers again.

### Fixed

- Right after fips-ui starts, a public domain whose zone names this node by its
  npub is accepted as soon as fips-ui knows its own npub, not up to 15 seconds
  later.

## [0.12.1] - 2026-10-09

### Fixed

- The dashboard under a public domain: a zone that names this node by its own
  npub (rather than `self`) counts as this node's name too, so e.g.
  `home.example.org` with `home: npub1…` (this node) is accepted.

## [0.12.0] - 2026-10-09

### Added

- **The dashboard under a public domain**: over the mesh fips-ui accepts as
  `Host` the public domain names this node's own fips-pub-domains server answers
  with this node (target `self`, including `*` entries) for zones whose claim is
  published, so `ui.example.org` works like `<name>.fips`. Names pointing to
  other nodes or left to ordinary DNS stay refused, also under a wildcard.

### Fixed

- Copy buttons work when the dashboard is opened over the mesh: plain http on a
  fips0 address has no Clipboard API, so they fall back to the copy command (and
  show the value to copy by hand if that fails too). They are always visible on
  touch screens.
- The copy button next to a hosts-file name copies the npub behind it, not the
  name; the Peers page's DNS row no longer builds a name from the daemon's
  shortened peer label (`npub1ab...cdef.fips`).
- On NixOS the helper refuses to install or update fips-pub-domains with a clear
  message, instead of failing on the read-only system paths.

## [0.11.0] - 2026-10-08

### Added

- **Public domains**: install the resolver or the domain server from
  fips-pub-domains' GitHub releases (helper v12: the archive verified
  against its `SHA256SUMS`, binaries, unit, `fips-pubdomd setup` or the
  server's zones directory, firewall drop-in and `server.yaml`), update
  both when a newer release is out, and start, stop, restart, enable or
  disable their units from a service card. Admins with such a helper see
  the page before anything is installed.

## [0.10.1] - 2026-10-08

### Fixed

- The zone editor on a server still running from `--zone` flags (no
  `server.yaml`) says what to do — run `fips-pubdom-server init` and
  restart — instead of "did not report its zones directory".

### Changed

- Build dependency `source-map-js` 1.2.2 (advisory GHSA for 1.2.1; build-time only).

## [0.10.0] - 2026-10-08

### Added

- The **Public domains** page acts as well as shows (helper v11): admins
  add, edit and remove zone files as a table of names (or as the file),
  edit `server.yaml` and `config.yaml`, publish now, check the DNS
  record, forget a pin, flush the resolver's caches and start a stopped
  unit; everyone can list who attested a domain on the relays. Files
  are checked with the fips-pub-domains binaries' own `validate`
  commands before they are written and refused if they changed since
  the editor read them. Needs fips-pub-domains 0.2.8 for the
  attestations listing and the resolver's `validate config`.

- A **Public domains** page, shown when the node runs
  [fips-pub-domains](https://github.com/fr34aky/fips-pub-domains)' domain server
  or resolver (their control sockets, or their configuration on disk): the
  domains served over fips with their names, relays, publication state and the
  DNS record to add; the resolver's state and the domains it has verified; each
  process's last log lines. Read-only; editing and the actions come with the
  next helper version ([docs/public-domains.md](docs/public-domains.md)).

## [0.9.0] - 2026-10-04

### Added

- The followers list labels a node that stopped syncing from this node but now
  syncs below another one as **moved under** that node, instead of overdue, and
  counts it once in the tree.

- **NixOS**: a flake with a fips-ui package and a NixOS module
  (`services.fips-ui`), to use next to upstream fips' `services.fips`. The
  helper (v10) knows NixOS: it edits `/var/lib/fips/fips.yaml`, keeps upstream's
  file modes, leaves the firewall and boot-time unit settings to the NixOS
  configuration, and refuses to install fips binaries; the Upgrade page and the
  self-update point to the flake instead. A NixOS VM test (both modules, smoke
  test) runs in CI.

### Changed

- The release workflow's changelog commit also sets `package.json` to the
  released version (the version of builds without git history, such as Nix).

### Fixed

- fips-ui's self-update refused a checkout that follows `main` past the release
  tag (the release workflow commits the changelog after tagging): a checkout
  that already contains the release is now built and restarted instead.

## [0.8.0] - 2026-09-27

### Added

- **Sync hierarchy**: a node that syncs its hosts names shows where they come
  from (`A (top) › B (parent) › this node`), and a master's followers list is a
  tree of every node syncing below it, directly or further down. Each sync
  request reports the sender's own subtree (header `x-fips-ui-subtree`, at most
  128 nodes), so no extra requests are made; nodes that stop syncing drop out.
  `npm test` runs the new unit tests, also in CI.
- **Sync roles**: each node shows its role in the sync tree: **master node**
  (the origin of the names), **distribution node** (syncs from another node and
  passes the names on) or **follower**; the breadcrumb and the tree label nodes
  the same way. The setting is now "Sync names from another node", and the node
  synced from is called the upstream node.

- **Installing fips from scratch** (helper v9, verb `daemon-install`): on a
  machine without the fips daemon, `deploy/setup-local.sh` offers to install the
  newest fips release, and the Upgrade page shows an **Install fips** card. The
  helper downloads the official release itself (the .deb on Debian/Ubuntu, the
  tarball's installer on other Linux with systemd, the FreeBSD, pfSense or macOS
  package), checks it against the release's checksums, and before the first
  start sets a persistent identity and the chosen bootstrap peers (optionally
  the public test node) in `fips.yaml`. fips-ui then restarts into the `fips`
  group. `deploy/install-fips.sh` does the step on its own.
- Smoke tests for fresh installs, through `setup-local.sh` and through the
  Upgrade page, on Linux (.deb and tarball), FreeBSD and macOS.

### Changed

- **Releases are tags**: pushing a `vX.Y.Z` tag on `main` runs the smoke tests
  and publishes the GitHub release, with the `[Unreleased]` changelog section as
  its notes (`.github/workflows/release.yml`). Not every merged change is a
  release anymore.
- fips-ui's version comes from the git tag of its checkout (`0.8.0`, or
  `0.8.0+3` for commits after it) instead of `package.json`, which is no longer
  bumped for releases.

### Fixed

- Version comparison of the self-update: a pre-release sorts before its release
  and a `+build` suffix is ignored.

## [0.7.1] - 2026-09-27

### Added

- **`deploy/setup-local.sh` on FreeBSD, pfSense and macOS**: besides a systemd
  unit it now installs an rc.d service (FreeBSD, run by daemon(8)), a boot
  script (pfSense) or a LaunchDaemon (macOS, experimental), with the helper, the
  `fips` group and a health check, as on Linux.
- **Smoke tests in CI** (`.github/workflows/smoke.yml`, `scripts/smoke-test.mjs`):
  every pull request installs fips-ui next to the newest fips daemon release on
  Ubuntu with systemd (via `setup-local.sh`), Debian, Fedora, Arch and Alpine
  (containers, run by hand), FreeBSD 15.1 (`setup-local.sh` in a VM), macOS
  (`setup-local.sh`) and Windows, and checks the API, the helper, and that the
  service restarts fips-ui after it dies. pfSense and OpenWrt are not covered.
- **Installation guide per system** (`docs/install.md`): Linux, FreeBSD, pfSense,
  macOS, OpenRC/OpenWrt and Windows.

### Changed

- fips-ui restarts itself after a self-update under any supervisor that sets
  `FIPS_UI_SUPERVISED=1` (the services `setup-local.sh` installs), not only
  under systemd.

### Fixed

- `setup-local.sh` ignores greetings a login shell prints (FreeBSD's fortune
  tips) when it looks for node.

## [0.7.0] - 2026-09-27

### Added

- **Node management beyond Linux/systemd** (helper v8): the configuration editor,
  service buttons and hosts file work on FreeBSD (rc.d), pfSense (its boot
  script) and, experimentally, macOS (launchd), with the same backup, health
  check and automatic rollback. The helper reports what the system supports and
  the pages adapt; per-OS paths (`/usr/local/etc/fips`).
- **pf firewall** on FreeBSD (and experimentally macOS): the Firewall page manages
  a pf anchor that mirrors the Linux baseline (default deny on the FIPS
  interface), with rules and drop-ins in `pf.d`, checked with `pfctl -n`;
  "Enable" adds a marked block to `/etc/pf.conf` and turns pf on at boot.
- **Web UI over the mesh on FreeBSD**: the spoofing guard as a pf anchor with the
  same canary check. Tested end to end in a FreeBSD VM peered over the mesh.
- The Logs page offers to make a root-only daemon log readable for the fips
  group (FreeBSD).

### Fixed

- The helper installer wrote the sudoers rule to `/etc/sudoers.d` on FreeBSD,
  where sudo from pkg reads `/usr/local/etc/sudoers.d`.
- Service status showed fips as inactive on FreeBSD (root-only pid file); it now
  falls back to the daemon's own answer.
- **pfSense upgrades**: fips-ui treated pfSense like FreeBSD and would have
  installed the FreeBSD package, which does not work there (it never starts at
  boot). pfSense is now detected, and only the pfSense package for its ABI is
  installed (`ce2.8`, `ce2.9-plus26` or `plus26`); a release without one is
  refused. Source builds are not offered on pfSense. Helper v7 restarts fips
  through pfSense's boot script (`rc.d/fips.sh`).
- Restarting fips through an rc.d script (FreeBSD, pfSense) could hang the
  upgrade: daemon(8) kept the helper's output pipe open. The script's output now
  goes through a file. pfSense upgrades require helper v7.

### Documentation

- README brought up to date (features, requirements, what works on which system,
  settings, security, API, project layout) with an overview of the docs; new
  `docs/hosts.md` (hosts-file editor, names next to npubs, web UI access per
  name) and `docs/self-update.md`; followers section in `docs/hosts-sync.md`.

### Upgrading

- Install from the Upgrade page, then install helper v8: `sudo ./deploy/setup-local.sh`
  (Linux with systemd) or `sudo ./deploy/install-upgrade-helper.sh` (FreeBSD,
  pfSense, macOS; needs `bash`, `sudo` and `python3` with PyYAML).

## [0.6.0] - 2026-09-27

### Added

- **Followers on the master**: the hosts card of a master lists the nodes that
  sync their names from it (by name and npub), with the last sync (flagged when
  overdue), the number of names, their interval and fips-ui version. Followers
  identify their sync with a header; older followers are recognised too.
- **Loop protection for hosts sync**: a node answers a sync with its upstream
  chain (itself, its master, that master's master, …); a follower that finds
  itself in the chain refuses the sync and keeps its names, so names cannot go
  round in a circle (A ↔ B or longer cycles). Chains are limited to 16 nodes.

## [0.5.4] - 2026-09-27

### Fixed

- fips-ui's self-update on Windows: `npm` is `npm.cmd` there and is now started
  through the shell, and node's directory is prepended to `Path` (not added as a
  second `PATH` variable).
- The fips.yaml template step of daemon upgrades is skipped on systems where the
  helper cannot apply configuration (macOS, FreeBSD, Windows) instead of leaving
  a proposal nothing there can apply.

## [0.5.3] - 2026-09-27

### Fixed

- Updating fips-ui from the Upgrade page failed silently at `npm ci` when node
  comes from nvm, mise or a tarball: the service starts node by its absolute
  path, and `npm` (next to it) was not on the service's PATH. The updater now
  puts node's directory first on PATH for its commands, and the job log says why
  a command could not start or was stopped. `deploy/setup-local.sh` also adds
  node's directory to the service's PATH.

### Upgrading

- Nodes on 0.5.2 or older run the previous updater: update them once from a
  shell (`git pull && npm ci --prefix web && npm run build`, then restart
  fips-ui), or re-run `sudo ./deploy/setup-local.sh` first, which fixes the
  service's PATH so the Update button works.

## [0.5.2] - 2026-09-27

### Fixed

- The names synced from a master had no Status column (direct peer, this node,
  not a direct peer) and no header row; they now show the same columns as the
  local entries.

## [0.5.1] - 2026-09-27

### Fixed

- Updating fips-ui from the Upgrade page failed with `tsc: not found` when the
  dependencies changed: the service runs with `NODE_ENV=production`, in which
  `npm ci` leaves out the build tools. They are now always installed, and
  reinstalled whenever they are missing. Nodes still on 0.4.0/0.5.0 run the old
  updater: update them once from a shell (`git pull && npm ci --prefix web &&
  npm run build`, then restart fips-ui).

## [0.5.0] - 2026-09-27

### Added

- **fips.yaml follows the template across daemon upgrades** (release and source
  builds): after the new daemon runs, the changes of the upstream template
  (`packaging/common/fips.yaml`) between the old and the new version are merged
  into this node's fips.yaml with a 3-way merge, on the redacted file so secrets
  stay with the helper. Your own edits stay. A clean merge is applied with a
  backup, restart and automatic rollback; a merge with conflicts (or a rolled
  back one) waits on the Configuration page for review. Deprecation warnings the
  new daemon logs about the configuration are reported in the job. Option on the
  Upgrade page: "Update fips.yaml to the new template" (on by default).

### Upgrading

- Install from the Upgrade page (fips-ui card) or `git pull && npm run build`
  and restart fips-ui.

## [0.4.0] - 2026-09-27

### Added

- **fips-ui updates itself**: the server looks up the newest fips-ui release on
  GitHub every 6 hours; a newer one shows as "vX available" next to the version
  in the sidebar. On the Upgrade page admins see the release notes and **Update**:
  the git checkout is fast-forwarded to the release tag (refused when it has
  local changes or commits not in the release), dependencies are reinstalled if
  they changed, the UI is rebuilt (rolled back if that fails) and the service
  restarts by itself under systemd. A newer privileged helper is reported, since
  only `sudo ./deploy/setup-local.sh` can install it.
- **Hosts-file sync from a master node** (Access → Hosts file): followers fetch
  the master's names over the mesh every few minutes and keep them in a marked
  block at the end of their hosts file; local entries stay, and on a duplicate
  name the master wins. The master only grants followers the viewer role. While
  the master is offline the last names stay and retries back off to once a day.
  See `docs/hosts-sync.md`.
- **Web UI over the mesh**: a "From hosts file…" dropdown next to the npub field
  picks a hosts-file name (entries already allowed and this node are left out),
  and the field suggests hosts names while typing.
- **Hosts file table**: a "Web UI" column shows each name's web UI access (not
  allowed, viewer, admin) and admins change it right there; granting admin asks
  for confirmation. The Access card and the table share one copy of the list.
- With names synced from a master, the hosts card lists the synced names first
  and folds the node's own entries into a "Local entries (N)" line (opened on
  request, while editing, or from an "add a name…" link; remembered per browser).

### Upgrading

- Update this time from a shell (`git pull && npm run build`, then restart
  fips-ui); from 0.4.0 on, new releases can be installed from the Upgrade page.

## [0.3.0] - 2026-09-27

### Added

- **Hosts file editor** on the Access page: add and remove names for npubs in the
  FIPS hosts file (`<name>.fips`), with comments, order and line endings kept and
  a refusal when the file changed meanwhile. The daemon picks changes up on its
  next lookup. On Linux with systemd it is written through the helper (new verb
  `hosts-apply`, helper v6, previous file kept as a backup); on other systems
  directly when the UI may write the file (`%ProgramData%\fips\hosts` on
  Windows, `/usr/local/etc/fips/hosts` or `/etc/fips/hosts` on macOS and
  FreeBSD). Peer details link to it ("add a name…").
- **Names next to npubs** throughout the UI: the header, overview, peers,
  topology, sessions, identity cache, diagnostics, peer ACL, firewall rules and
  the mesh-access list show the hosts-file name together with the shortened npub.
  The daemon's placeholder names for unnamed peers ("npub1ab...cdef") are no
  longer shown as names.

### Changed

- Web UI over the mesh accepts any `<name>.fips` address, so visitors can use a
  name from their own hosts file. A bare name without `.fips` is still refused.
- When the server refuses the browser (for example an address it does not
  accept), the page shows the reason instead of "Cannot reach the FIPS UI server".
- Listener tables (Overview, Access, Firewall) scroll when long and show how
  many listeners the mesh can reach.
- README screenshots show the current pages, including the Services card.

### Upgrading

- Re-run `sudo ./deploy/setup-local.sh` to install helper v6 (needed for the
  hosts-file editor on Linux) and restart the service.

## [0.2.0] - 2026-09-26

### Added

- **Configuration** page: edit `/etc/fips/fips.yaml` with YAML validation,
  a diff view and backups. Secret values are redacted by the helper and
  restored on save; applying restarts the daemon, waits for it to stay
  healthy, and restores the previous file automatically if it does not.
- **Firewall** page: control `fips-firewall` (enable, start, stop, reload,
  disable), see the drop counter, manage inbound rules for npubs, hosts-file
  names, `fd00::/8` prefixes or anyone, allow a filtered listener in one
  click, and edit other drop-ins. All changes are validated with `nft -c`
  against the full ruleset before being written.
- Service buttons work through the helper, without polkit rules.
- **Web UI over the mesh**: a second listener on this node's fips0 address,
  admitting only allowed npubs with viewer or admin roles. The mesh
  authenticates the source address of every connection, so no password is
  involved; the UI also opens its port in the firewall for exactly those
  npubs. Managed on the Access page; see `docs/mesh-access.md`.
- Helper v5 (`mesh-guard`) on top of v4's `config-*`, `firewall-status`, `dropin-*` and `service`
  verbs. Re-run `deploy/setup-local.sh` to install it.
- Multi-OS support for the dashboard: service state, service actions and the
  Logs page now work with systemd, OpenRC, OpenWrt's procd, macOS launchd,
  FreeBSD rc.d and the Windows Service Control Manager, reading logs from
  journald, logread, the macOS unified log or the daemon's log file. The
  control endpoint may be a TCP port (Windows' default `21210`) or
  `host:port` as well as a Unix socket. The detected platform is shown at
  startup and in `/api/health`. New settings: `FIPS_UI_SERVICE_MANAGER`,
  `FIPS_UI_SERVICE_<NAME>`, `FIPS_UI_LOG_FILE`.

### Changed

- `/api/service/<name>/<action>` takes the portable service id (`fips`,
  `fips-gateway`, …); the old `fips.service` form is still accepted.

## [0.1.3] - 2026-09-26

### Changed

- Node.js requirement corrected to 22.18+, 23.6+ or 24+: earlier versions
  only strip TypeScript behind a flag. `deploy/setup-local.sh` enforces it.
- Job and backup ids are UTC, millisecond-resolution and counter-suffixed, so
  two jobs in the same second get distinct ids and ordering survives DST.

### Fixed

- Oversized bodies on the main API got a connection reset instead of a 413.
- Deterministic GitHub errors (404 for a rev that is not on master, or no
  releases) were retried every minute and exhausted the anonymous limit; they
  are now cached as long as successes.
- The three GitHub calls behind the upgrade status ran sequentially, so an
  unreachable GitHub stalled the page for up to 45 s; they now run together.
- When the helper could not restart the service, the job waited two minutes
  for a daemon that was never restarted and then blamed the daemon; the
  restart step now fails immediately with the helper's message.
- Rollback discarded the helper's result; the safety backup taken before a
  rollback is now shown so a bad rollback can itself be undone.
- A non-boolean `dryRun` could skip the installer precheck yet perform a real
  install; the request is normalised once.
- Stage dirs, downloads and partial files accumulated forever under the work
  dir; a successful install removes its stage dir, and the newest three stage
  dirs and two artifacts are kept.
- A revision with a suffix (`-dirty`) defeated the staging check because the
  version parser did not capture it. The full token is now kept everywhere so
  a dirty and a clean build of the same commit are no longer conflated.
- Non-boolean `dryRun`/`restart` values are rejected with 400 rather than
  coerced. A 413 now closes the connection so a kept-alive socket is not left
  mid-body. GitHub 403/429 answers honour `retry-after` and suggest a token.

## [0.1.2] - 2026-09-26

### Fixed

- Regression in 0.1.1: `systemctl show --timestamp=unix` is rejected by
  systemd older than 251, which left the Services card empty there. The
  flag is now probed once and the monotonic fallback actually runs.
- Regression in 0.1.1: rebuilding a ref that was already built (dry run
  then real run, or a retry) failed at staging because cargo does not relink
  fresh binaries. Staged binaries are now validated by the revision they
  report against the commit that was built, which also catches leftovers.
- GitHub negative caching only worked for the first minute; an expired
  error entry no longer blocks a fresh one.
- A stale hashed asset URL fell through to `index.html` and was served with
  a one-year immutable cache header; missing assets now return 404 and the
  SPA fallback is never marked immutable.
- A tab that had launched an earlier job did not follow a newer job started
  elsewhere; the newer server-side job now supersedes it.
- A refused start (helper missing) was briefly published as a job and then
  withdrawn, which the page reported as a backend restart. The slot is now
  reserved without publishing until the job actually launches.
- Reconnecting event streams probed the full snapshot route to detect an
  expired token; they now use a cheap `HEAD` request.
- The Upgrade page used its own modal instead of the shared component.
- `GET /api/logs?lines=<non-number>` produced `journalctl -n NaN` and an
  empty result; the value is validated.
- Oversized upgrade request bodies caused a connection reset instead of a
  413 response.

## [0.1.1] - 2026-09-26

### Added

- The UI reports its own version: `uiVersion` in `/api/health`, in the startup
  log, and at the bottom of the sidebar.

### Security

- Mutating API requests now require `content-type: application/json`, a
  same-site `Origin` when the browser sends one, and no `cross-site`
  `Sec-Fetch-Site`; every API request must address the UI by an allowed
  hostname (loopback, the bind address, or `FIPS_UI_ALLOWED_HOSTS`). This
  closes cross-site request forgery and DNS-rebinding against a token-less
  loopback instance, which previously could have been made to disconnect
  peers, stop the service, or start a root-level upgrade.

### Fixed

- A missing or unreadable file under `web/dist` (for example mid-build)
  crashed the server through an unhandled stream error; it now answers 404
  or 500 for that request.
- A bare branch name typed into the build box resolved to the never-updated
  local branch from clone time and silently built stale code; refs are now
  resolved against `origin/<ref>` first.
- Binaries left in the shared cargo target directory by an earlier build of
  a different ref could be staged and installed next to a new `fips`; only
  binaries produced by the current build are staged.
- On Windows an install with "restart" unchecked left the service stopped;
  it is always started again after a swap, with a note.
- Service "since" times drifted by the time spent suspended; systemd's
  `--timestamp=unix` output is used, with a monotonic-clock fallback.
- The Upgrade page's GitHub polling exceeded the anonymous rate limit and
  retried failures immediately; answers are cached for ten minutes and
  failures for a minute or until the limit resets.
- The toolchain plan was still probed on every status poll, and the helper
  self-test ran twice per job.
- After a backend restart mid-job, the job panel retried two failing
  requests every three seconds forever; a 404 now ends the job as unknown.
- `node server/upgrade.ts` did nothing on Node 22 and 23 because its
  entry-point check relied on a Node 24.2 feature.

- A malformed line from the control socket (a JSON scalar or `null`) crashed
  the whole server from inside the socket's data handler; it is now reported
  as a transport error for that one query.
- Two upgrade jobs could start concurrently, because the "already running"
  guard ran before an `await`; the slot is now claimed synchronously.
- A non-numeric `FIPS_UI_POLL_MS` produced a NaN interval that fired every
  millisecond; numeric settings are validated and clamped, with a warning.
- A user-supplied git ref could begin with `-` and be parsed as a git option;
  refs must now start with an alphanumeric character and are passed after `--`.
- Service "since" times on the Overview never showed because systemd's
  localized timestamps did not parse; monotonic timestamps are used instead.
- `FIPS_BIN_DIR` and `FIPS_UI_BACKUPS` were honoured by the backend but
  stripped by sudo before reaching the helper; the sudoers rule now forwards
  exactly those two variables. Re-run `deploy/install-upgrade-helper.sh` to
  pick this up on an existing install.
- Rust toolchains installed with rustup were invisible under systemd's minimal
  `PATH`; tool discovery and builds now also look in `~/.cargo/bin`,
  `/usr/local/bin` and `/opt/homebrew/bin`.
- Cancelling an upgrade during the download had no effect until the download
  finished; in-process work is now aborted too, and any failure after a
  cancel request reports as cancelled rather than failed.
- The job panel's Dismiss button did nothing because the panel fell back to
  the server's last job.
- The Upgrade page's 15-second status poll spawned about 25 processes and one
  sudo helper check every time. Slow probes are now cached for ten minutes and
  re-run only on the Refresh button or when a job ends.

## [0.1.0] - 2026-09-26

Initial release, developed and verified against FIPS `0.6.0-dev`.

### Added

- Zero-dependency Node backend (`server/`) that speaks the daemon's
  control-socket protocol directly, proxies every documented read-only
  `show_*` query through an allow-list at `/api/q/<command>`, and polls
  a fixed set of them while a browser is connected, fanning the result
  out over Server-Sent Events at `/api/events`. Peer identifiers in
  requests may be an npub, a name from `/etc/fips/hosts`, or a known
  peer's display name.
- Journal following: `journalctl -u fips` parsed into level, target and
  message, seeded with recent lines and streamed live.
- Systemd awareness: unit state for `fips`, `fips-dns`, `fips-firewall`
  and `fips-gateway`, with optional restart/start actions behind
  `FIPS_UI_ALLOW_SERVICE_CONTROL=1`.
- Frontend (`web/`, Vite + React + Tailwind + uPlot) with dark and
  light themes, responsive to phone width, no external fonts or CDNs:
  - **Overview**: identity, tree role, mesh size / peers / depth /
    traffic / loss tiles with sparklines, uplink quality, service
    health, forwarding counters, transports, and the local listeners
    exposed on `fips0` with their firewall classification.
  - **Peers**: filterable table, detail panel with per-peer RTT, loss
    and throughput history, connect dialog (npub or hostname, address,
    transport) and disconnect with confirmation.
  - **Topology**: the spanning tree from the root through the
    ancestry to this node and its children, crosslinks aside.
  - **Metrics**: node history, one metric across peers, or all metrics
    for one peer, from 10 minutes at 1 s to 24 hours at 1 min.
  - **Network**: transports with interface presence, links, sessions,
    native datagram flows.
  - **Internals**: every counter family, routing state, Bloom filters,
    coordinate and identity caches.
  - **Logs**, **Diagnostics** (staged reachability probes),
    **Access** (ACL, firewall exposure, hosts file) and **Gateway**.
  - **Upgrade**: install the latest checksum-verified GitHub release
    or build any ref from source, with backups and rollback.
- Privilege model for upgrades: the only root-capable code is
  `scripts/fips-ui-helper`, installed together with a single-command
  sudoers rule by `deploy/install-upgrade-helper.sh`. The web process
  never prompts for or handles a sudo password.
- Deployment: `deploy/fips-ui.service` and `deploy/setup-local.sh`,
  which checks preconditions, installs the helper, installs the unit
  with a drop-in for the local user, node binary and checkout, and
  verifies health. Optional bearer-token auth (`FIPS_UI_TOKEN`) and
  read-only mode (`FIPS_UI_READ_ONLY=1`).

[Unreleased]: https://github.com/fr34aky/fips-ui/compare/v0.22.0...HEAD
[0.22.0]: https://github.com/fr34aky/fips-ui/compare/v0.21.1...v0.22.0
[0.21.1]: https://github.com/fr34aky/fips-ui/compare/v0.21.0...v0.21.1
[0.21.0]: https://github.com/fr34aky/fips-ui/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/fr34aky/fips-ui/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/fr34aky/fips-ui/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/fr34aky/fips-ui/compare/v0.17.1...v0.18.0
[0.17.1]: https://github.com/fr34aky/fips-ui/compare/v0.17.0...v0.17.1
[0.17.0]: https://github.com/fr34aky/fips-ui/compare/v0.16.1...v0.17.0
[0.16.1]: https://github.com/fr34aky/fips-ui/compare/v0.16.0...v0.16.1
[0.16.0]: https://github.com/fr34aky/fips-ui/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/fr34aky/fips-ui/compare/v0.14.3...v0.15.0
[0.14.2]: https://github.com/fr34aky/fips-ui/compare/v0.14.1...v0.14.2
[0.14.1]: https://github.com/fr34aky/fips-ui/compare/v0.14.0...v0.14.1
[0.14.0]: https://github.com/fr34aky/fips-ui/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/fr34aky/fips-ui/compare/v0.12.1...v0.13.0
[0.12.1]: https://github.com/fr34aky/fips-ui/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/fr34aky/fips-ui/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/fr34aky/fips-ui/compare/v0.10.1...v0.11.0
[0.10.1]: https://github.com/fr34aky/fips-ui/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/fr34aky/fips-ui/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/fr34aky/fips-ui/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/fr34aky/fips-ui/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/fr34aky/fips-ui/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/fr34aky/fips-ui/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/fr34aky/fips-ui/compare/v0.5.4...v0.6.0
[0.5.4]: https://github.com/fr34aky/fips-ui/compare/v0.5.3...v0.5.4
[0.5.3]: https://github.com/fr34aky/fips-ui/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/fr34aky/fips-ui/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/fr34aky/fips-ui/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/fr34aky/fips-ui/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/fr34aky/fips-ui/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/fr34aky/fips-ui/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/fr34aky/fips-ui/compare/v0.1.3...v0.2.0
[0.1.3]: https://github.com/fr34aky/fips-ui/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/fr34aky/fips-ui/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/fr34aky/fips-ui/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/fr34aky/fips-ui/releases/tag/v0.1.0
