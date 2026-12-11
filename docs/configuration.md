# Configuration

<!-- markdownlint-disable MD013 -->

Everything is via environment variables.

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `FIPS_UI_HOST` | `127.0.0.1` | Bind address. Only bind to a non-loopback address together with `FIPS_UI_TOKEN` or a reverse proxy that authenticates. |
| `FIPS_UI_PORT` | `8321` | Port. |
| `FIPS_UI_ALLOWED_HOSTS` | – | Comma-separated hostnames browsers may use to reach the UI, in addition to loopback and the bind address, e.g. `mynode.lan`. Requests with any other `Host` are refused (DNS-rebinding protection). Not a hosts-file name such as `mynode.fips`: whoever writes the hosts file can point it at another node first. Web UI over the mesh does not use the list: it accepts only the fips0 address, `<npub>.fips` and the public domains the node serves itself ([mesh-access.md](mesh-access.md#configuration)). |
| `FIPS_UI_ACCESS_FILE` | `~/.config/fips-ui/access.json` | Mesh access settings and allowed npubs, managed from the Access page. |
| `FIPS_UI_TOKEN` | – | When set, every API call needs `Authorization: Bearer <token>`; the UI prompts for it once and stores it in the browser. Put it in the service's settings file (mode 0600: `/etc/default/fips-ui` under systemd, the others in [install.md](install.md)'s table; `environmentFile` on NixOS), not in the unit file. |
| `FIPS_UI_READ_ONLY` | – | `1` disables every mutating action (connect, disconnect, probe, service control, upgrade). |
| `FIPS_UI_ALLOW_SERVICE_CONTROL` | – | Legacy: `1` enables service buttons through plain `systemctl` (polkit rule or root) when the helper is not installed. With helper v4 they work without it. |
| `FIPS_UI_POLL_MS` | `2000` | How often the backend polls the daemon while at least one browser is connected. |
| `FIPS_SOCKET` | auto | Control endpoint: a Unix socket path, a TCP port (Windows default `21210`), or `host:port`. |
| `FIPS_UI_SERVICE_MANAGER` | auto | Force `systemd`, `openrc`, `procd`, `launchd`, `rc` or `scm`. |
| `FIPS_UI_SERVICE_FIPS`, `FIPS_UI_SERVICE_FIPS_GATEWAY`, … | per OS | Native service name for each service if your packaging differs (e.g. a custom launchd label). |
| `FIPS_UI_LOG_FILE` | per OS | Read the daemon log from this file instead of the OS log system. |
| `FIPS_IPV6TUN_SOCKET` | beside `FIPS_SOCKET` | The IPv6 adapter's status socket (`control-ipv6tun.sock` beside the control socket; the control port plus 2 on Windows), which answers the TUN state and the listening panel on fips from 2026-10-26 on. Older daemons answer them on the control socket, which is used when the adapter socket is absent. |
| `FIPS_GATEWAY_SOCKET` | auto | Gateway control socket override. |
| `FIPS_UNIT` | `fips.service` | Journal unit to follow (systemd only). |
| `FIPS_HOSTS` | per OS | Hosts file ([hosts.md](hosts.md)). |
| `FIPS_PUBDOM_SOCKET`, `FIPS_PUBDOM_SERVER_SOCKET` | `/run/fips-pubdom/control.sock`, `/run/fips-pubdom-server/control.sock` | The public-domains resolver's and server's control sockets ([public-domains.md](public-domains.md)). |
| `FIPS_EXIT_SCRIPT`, `FIPS_EXIT_DAEMON`, `FIPS_EXIT_CLIENTS` | `/usr/local/sbin/fips-exit`, `/usr/local/sbin/fips-exitd`, `/etc/fips-exit/clients` | Where fips-exit is looked for, and its client list ([exit-node.md](exit-node.md)). |
| `FIPS_EXIT_ADVERT_STATE` | `/var/lib/fips-exit/advert.json` | What the advert's last run did, as fips-exit (0.12.0 on) keeps it ([exit-node.md](exit-node.md#run-by)). |
| `FIPS_UI_DROPIN_DIR` | `/etc/fips/fips.d` | The directory the fips firewall's nftables drop-ins are read from. |
| `FIPS_UI_HOSTS_SYNC_FILE` | `~/.config/fips-ui/hosts-sync.json` | Settings for syncing names from another node. |
| `FIPS_UI_HOSTS_FOLLOWERS_FILE` | `~/.config/fips-ui/hosts-followers.json` | On a master or distribution node: the nodes that sync from it. |
| `FIPS_UI_CONFIG_PROPOSAL_FILE` | `~/.config/fips-ui/config-proposal.json` | A fips.yaml template merge waiting for review. |
| `FIPS_UI_FLEET_FILE` | `~/.config/fips-ui/fleet.json` | The nodes this one manages and the standby managers ([fleet.md](fleet.md)). |
| `FIPS_UI_FLEET_POLL_MS` | `30000` | How often the managed nodes are probed. |
| `FIPS_UI_SECURITY_FILE` | `~/.config/fips-ui/security.json` | The security scan's schedule; its reports are kept in `security/` next to it ([security-scan.md](security-scan.md)). |
| `FIPS_UI_REPO` | `fr34aky/fips-ui` | Repository whose releases fips-ui installs for itself. |
| `FIPS_UI_STATIC` | `web/dist` | Directory with the built frontend. |
| `FIPS_UI_DEV_HOST` | `127.0.0.1` | `npm run dev` only: the address the Vite dev server binds. |

Upgrade-specific variables (`FIPS_UI_WORKDIR`, `FIPS_UI_GITHUB_TOKEN`, …) are listed in [upgrade.md](upgrade.md). `FIPS_UI_GITHUB_TOKEN` (a token without permissions) also lifts GitHub's 60-requests-per-hour limit for the release checks.
