# API

<!-- markdownlint-disable MD013 -->

The frontend uses a small JSON API you can script against as well. Changes, and reads marked *(admin)*, need the
admin role. **Every client of the main listener is a superadmin** (it is the local operator: loopback by default, or
whatever `FIPS_UI_HOST` exposes, so set `FIPS_UI_TOKEN` before binding elsewhere); over the mesh only npubs allowed
as admins or superadmins are (superadmin is admin plus the Node manager page, [mesh-access.md](mesh-access.md)). Everything under `/api/admin/` and `/api/upgrade/` is admin-only. `FIPS_UI_READ_ONLY=1` refuses
every change and also the admin reads that come with one (sync settings, followers, a pending config proposal, the
update state).

With `FIPS_UI_TOKEN` set, send `Authorization: Bearer <token>`, or `?token=<token>` where a header cannot be set
(an `EventSource`). `?refresh=1` on `/api/admin/status`, `/api/upgrade/status`, `/api/pubdom/releases`, `/api/exit/releases` and (for
admins) `/api/ui-update` asks again instead of answering from the cache.

Every answer carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Content-Security-Policy:
frame-ancestors 'none'`; API answers carry `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox`
instead, so that one opened as a page runs nothing.

**Node state**

```
GET  /api/health                      UI + daemon health, enabled features, who you are, fips-ui version
GET  /api/snapshot                    latest polled state (status, peers, links, transports, tree, sessions, …)
GET  /api/events                      SSE stream: `snapshot` every poll, `log` per log line
GET  /api/q/<show_command>?k=v        any read-only control-socket query, e.g. /api/q/show_stats_history?metric=srtt_ms&peer=home&window=1h
GET  /api/logs?lines=300              recent daemon log lines (parsed; at most 5000, &since=<time> with journald)
GET  /api/system                      host facts + service state
GET  /api/resolve?id=<name>           npub for an npub, hosts-file name or peer name
POST /api/connect                     {peer, address, transport}
POST /api/disconnect                  {peer}
POST /api/probe/start                 {peer} → {probe_id};  POST /api/probe/<id> (poll),  POST /api/probe/<id>/cancel
POST /api/service/<id>/<action>       start|stop|restart|reload for fips, fips-dns, fips-firewall, fips-gateway
```

**Names, access and fips-ui itself**

```
GET  /api/hosts                       hosts file: effective names, local entries, synced block (+ how it can be written, for admins)
POST /api/hosts                       {entries, base}: replace the local entries
GET  /api/hosts/sync                  sync settings, status and this node's role (admin);  POST {enabled, master (the upstream node), port, intervalMin}
POST /api/hosts/sync/run              sync now
GET  /api/hosts/followers             the nodes that sync from this one, with their subtrees (admin);  POST /api/hosts/followers/forget {npub}
GET  /api/access                      Web UI over the mesh: settings and status (admin), who you are;  POST saves them
GET  /api/ui-update                   newest fips-ui release; for admins (not read-only) also the update state;  POST /api/ui-update/install {tag}
```

**Node manager** (superadmin only, [fleet.md](fleet.md))

```
GET  /api/fleet                       the managed nodes with what each last answered (?refresh=1 probes them now);  POST {nodes: [{npub, label?, port?}], managers: [{npub, label?}]} saves the list
GET  /api/fleet/nodes/<npub>/api/…    that node's own API, forwarded (GET and POST, streams included; JSON and event streams only): the pages above shown for a managed node
POST /api/fleet/nodes/<npub>/sync-managers   make every manager (this node and the standbys) an admin on that node;  POST /api/fleet/sync-managers {npubs?} for the named nodes, or without it every reachable node that is out of sync
```

**Node management** (through the privileged helper, [node-management.md](node-management.md))

```
GET  /api/admin/status                the helper: version, features, paths
GET  /api/admin/config                fips.yaml (secrets redacted), its backups;  POST {yaml, restart, base} applies it
GET  /api/admin/config/backup?id=     one backup;  POST /api/admin/config/restore {id}
GET  /api/admin/config/proposal       a fips.yaml template merge waiting for review;  POST …/proposal/dismiss
GET  /api/admin/firewall              firewall state, managed rules, drop-ins
POST /api/admin/firewall/rules        {rules};  POST /api/admin/firewall/dropin {name, content};  POST …/dropin/delete {name}
POST /api/admin/service               {unit, action}: start|stop|restart|reload|enable|disable (no enable/disable on NixOS)
GET  /api/admin/address?npub=         the npub's fips0 address
POST /api/admin/log-access            let the UI read the daemon's log file (FreeBSD, macOS)
GET  /api/admin/security              the security scan: schedule, whether one runs, next run, the latest report ([security-scan.md](security-scan.md))
GET  /api/admin/security/history      score, grade and counts of the kept reports;  GET …/summary the latest score (for the Node manager)
POST /api/admin/security/scan         scan now (202, poll GET);  POST …/settings {enabled, every: day|week, weekday 0-6 (Sunday 0), hour 0-23}
POST /api/admin/security/ignore       {id, ignored}: leave a finding out of the score (true) or count it again
```

**Daemon upgrades and fresh installs** ([upgrade.md](upgrade.md))

```
GET  /api/upgrade/status              installed and running version, release, master branch, helper, toolchain, backups, job
POST /api/upgrade/jobs                {source: release|master, ref?, restart?, dryRun?, mergeConfig?}
GET  /api/upgrade/jobs/current        the current job and its log (?since=<seq>);  GET …/current/events (SSE);  POST …/current/cancel
POST /api/upgrade/rollback            {id}: restore a binaries backup;  GET /api/upgrade/backups
POST /api/upgrade/restart             restart the daemon
POST /api/upgrade/install-daemon      {tag?, peers?: ["npub1…@udp/host:port"], at most 16}: install fips on a machine without it
GET  /api/upgrade/toolchain/plan      what a source build needs and how to install it
```

**Exit node** ([exit-node.md](exit-node.md))

```
GET  /api/exit/state                  the exit node (fips-exit): installed, version, its units, the client list, the settings file
GET  /api/exit/settings               the settings the page edits: key, section, label, help, choices, which units read it
GET  /api/exit/releases               newest fips-exit release (admin)
POST /api/admin/exit/client           {who, name?}: allow a client, by npub or fips address (helper);  POST …/client/remove {who}
POST /api/admin/exit/config           {set: {KEY: value, "" removes}, base}: /etc/fips-exit/config (helper v15; ADVERT_MDNS v16; OPERATOR v19; UPLINK_MBIT v22)
POST /api/admin/exit/install          {tag?};  POST /api/admin/exit/update {tag?}  (helper v15, Linux with systemd, not NixOS)
GET  /api/admin/exit/report           what fips-exit's read commands say (--json): status, and with ACCESS=paid the wallet, orders and packages (helper v21, fips-exit 0.12.0)
```

**Public domains** ([public-domains.md](public-domains.md))

```
GET  /api/pubdom/state                what is installed and running, per side (resolver, server)
GET  /api/pubdom/<side>/<command>     read-only socket commands: resolver status|pins|log, server status|zones|txt|attestations|log (log?n=200 for that many lines)
GET  /api/pubdom/<side>/config-file   the side's configuration file (admin);  GET /api/pubdom/server/zone-file?file= a zone file (admin)
GET  /api/pubdom/releases             newest fips-pub-domains release (admin)
POST /api/admin/pubdom/zone           {file, content, base}: a zone file (helper);  POST …/zone/delete {file}
POST /api/admin/pubdom/config         {side, yaml, base, restart?}: a side's configuration (helper)
POST /api/admin/pubdom/install        {side, tag?};  POST /api/admin/pubdom/update {tag?}  (helper, systemd, not NixOS)
POST /api/admin/pubdom/action         {side, command, domain?}: resolver forget|flush, server publish|check-dns, over the control sockets (domain required for forget and check-dns)
```

`peer` accepts an npub, a name from the hosts file, or the display name of a known peer.
