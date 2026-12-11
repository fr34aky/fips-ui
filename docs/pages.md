# The pages

<!-- markdownlint-disable MD013 -->

What each page of the dashboard shows and does. Which of them work on which system is in
[systems.md](systems.md).

![overview](screenshots/overview.png)

| Page | What you get |
| ---- | ------------ |
| **Overview** | Identity (npub, IPv6, node address), role in the tree, mesh-size / peers / depth / traffic / loss tiles with sparklines, uplink quality, systemd unit health, forwarding counters, transports, and which local services are exposed on `fips0` and how the fips firewall treats them. |
| **Peers** | Sortable, filterable table of authenticated peers (by name and npub) with role, RTT, loss, ETX, goodput and traffic. Click a peer for a detail panel with 10-minute RTT / loss / throughput charts, tree coordinates, Noise counters and a link to name it. **Connect** (npub or hostname, address, transport) and **Disconnect** with confirmation. |
| **Topology** | The spanning tree drawn from the root down through the ancestry to this node and its children, with crosslink peers on the side. Coordinates, tree state and protocol counters. |
| **Metrics** | Time series from the daemon's history rings: every node-level metric, one metric compared across peers, or all metrics for one peer. 10 min / 1 h at 1 s resolution, 6 h / 24 h at 1 min. |
| **Network** | Transports (with interface presence for interface-bound ones), links per transport, end-to-end sessions, native datagram flows and listeners. |
| **Internals** | Every protocol counter family (searchable), routing state (pending lookups, retries, congestion), Bloom filters with fill meters, coordinate and identity caches. |
| **Logs** | Live `journalctl -u fips` with level filter, search, pause, and target highlighting. |
| **Diagnostics** | Staged reachability probes (bloom → discovery → path → session → RTT) against any npub or hosts-file name, with path visualisation and a run history. |
| **Access** | **Web UI over the mesh**: other FIPS nodes open this dashboard, authorised by npub with viewer or admin roles and no password, because the mesh authenticates every connection's source address ([mesh-access.md](mesh-access.md)). The **hosts file** editor: names for npubs, resolved as `<name>.fips` and shown next to npubs everywhere in the UI, with each name's web UI access ([hosts.md](hosts.md)); optionally synced from another node over the mesh, in a tree of master, distribution and follower nodes that each node shows ([hosts-sync.md](hosts-sync.md)). Also peer ACL state, firewall exposure of local listeners and identity file facts. |
| **Gateway** | `fips-gateway` pool utilisation and mappings when the gateway socket is present. |
| **Exit node** | Where the node runs [fips-exit](https://github.com/fr34aky/fips-exit): whether the service runs, and the mesh clients (phones running fips2go, other nodes) allowed to send their internet traffic out through this node, each with its mesh address and tunnel address. Admins allow a client by npub or address, remove one, and start or stop the service. **Who runs it** shows the operator the adverts name, signed with their own Nostr key, and until when; an admin gets the event to sign and gives it back signed. See [exit-node.md](exit-node.md). |
| **Public domains** | Where the node runs [fips-pub-domains](https://github.com/fr34aky/fips-pub-domains): the domains this node serves over fips (names, relays, when the claim was published, the DNS record to add, who attested it) and the domains its resolver has verified, read from their control sockets. Admins install and update both from the GitHub releases, start and stop their units, add and edit zone files as a table, edit both configurations, publish now, check the DNS record, forget a pin and flush caches ([public-domains.md](public-domains.md)). |
| **Configuration** | Edit `fips.yaml` (`/etc/fips`, `/usr/local/etc/fips` on FreeBSD and macOS, `/var/lib/fips` on NixOS) with live YAML validation, a diff of your changes and backups. Secrets stay redacted and are restored on save; applying restarts the daemon and rolls back automatically if it does not stay up. Offers template merges from daemon upgrades that need review. See [node-management.md](node-management.md). |
| **Firewall** | Enable, start, stop and reload `fips-firewall`, see drop counters, add inbound rules for specific npubs, hosts-file names, prefixes or anyone, one-click "allow" for a filtered listener, and raw editing of other drop-ins. Every change is validated with `nft -c` before it is written. |
| **Security** | A daily scan of the machine (Linux): every listening service and whether the host firewall lets it in from the LAN and from the mesh, pending and security updates, known vulnerabilities from the distribution's own tools, reboots updates wait for, and SSH, kernel, account and fips file settings, scored 0-100 with a fix for each finding and a trend over the last 12 scans; a finding can be switched out of the score. Read-only; through the helper ([security-scan.md](security-scan.md)). Admins only. |
| **Upgrade** | Install the latest fips release (checksum-verified) or build any ref from source with cargo, with backups and rollback; afterwards `fips.yaml` is merged with the new version's template ([upgrade.md](upgrade.md)). Root steps go through a tiny helper you install once from a shell. On a machine without fips it **installs fips** itself, with a persistent identity and bootstrap peers ([install.md](install.md#installing-the-fips-daemon)). Also updates **fips-ui itself** to its newest release, shown next to the version in the sidebar ([self-update.md](self-update.md)). |
| **Node manager** | Other fips nodes whose fips-ui this one reaches over the mesh: reachability, daemon and fips-ui versions, available updates, helper version, security grade, and whether every manager is listed as an admin there; standby managers for the day this node is lost ([fleet.md](fleet.md)). Superadmins only. |

Dark and light themes, responsive down to phone width, no external fonts or CDNs.

![security](screenshots/security.png)

![exit node](screenshots/exit-node.png)
