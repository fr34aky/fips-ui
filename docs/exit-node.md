# Exit node

<!-- markdownlint-disable MD013 -->

[fips-exit](https://github.com/fr34aky/fips-exit) turns a Linux fips node into an **exit node**: mesh
clients on its list send their internet traffic to it over the mesh, and it forwards that traffic from
its own address, as a VPN server would. The clients are phones running
[fips2go](https://github.com/fr34aky/fips2go) (Overview → Internet route) or other fips nodes.

![The Exit node page](screenshots/exit-node.png)

When fips-ui finds `fips-exit` on the node (`/usr/local/sbin/fips-exit` and `fips-exitd`), an **Exit
node** page appears in the sidebar. It is there for an admin on a node without fips-exit too, when fips-ui
could install it here (Linux with systemd, not NixOS). Viewers see:

- whether the `fips-exit` service is running and whether it starts at boot;
- the version installed and the newest release (admins);
- the client list: each client's name, its mesh address, and its IPv4 address inside the tunnel. A
  client marked **not served** has the same tunnel address as an earlier one on the list (the address
  is derived from 22 bits of the mesh address, so this is possible though rare); the exit serves the
  first and leaves the second out until one of them is removed;
- whether the payment service and the advert run, whether Avahi runs where the advert is announced on the
  local network, and (admins) the settings in `/etc/fips-exit/config`.

Admins also get:

- **Install** fips-exit on a node without it, and **update** it when a newer release is out (below).
- **Allow** a client, by npub or by mesh address (`fd…`), with an optional one-word name. On a fips2go
  phone the npub to enter is shown under Overview → Internet route → *This phone*. The change applies at
  once; nothing restarts.
- **Remove** a client. It is cut off at once.
- **Start**, **stop**, **restart** the service, and whether it starts at boot; the same for the payment
  service (`fips-exit-payd`) and the advert's timer (`fips-exit-advert.timer`, which publishes two minutes
  after it starts and then hourly, and announces the advert on the local network with `ADVERT_MDNS=on`).
- **Settings**: the keys fips-exit's own docs describe, as a form (below).

![Settings, and an update on offer](screenshots/exit-node-settings.png)

## Installing and updating

fips-ui installs fips-exit from its [releases](https://github.com/fr34aky/fips-exit/releases). These are the
exit built for Linux on x86_64 and aarch64, `fips-exit-<version>-<target>.tar.gz`, with a `SHA256SUMS`.
The helper downloads the archive for this machine and checks it against `SHA256SUMS`. It also checks that
the archive's `fips-exitd --version` is the release's version. Then it installs:

| What | Where |
| ---- | ----- |
| `fips-exitd`, `fips-exit-payd`, the `fips-exit` script | `/usr/local/sbin`, root's, 0755, each replaced atomically |
| `fips-exit.service`, `fips-exit-payd.service`, `fips-exit-advert.service`, `fips-exit-advert.timer` | `/etc/systemd/system` |
| the group `fips-exit` (the payment service reaches the daemon's socket through it) | created if missing |

This is what fips-exit's `install.sh` puts there. **Install** then enables and starts `fips-exit.service`,
which serves nobody until a client is allowed; the payment service and the advert stay off. It refuses to
start when Python 3, iproute2 (`ip`) or nftables (`nft`) is missing, or fips is not a systemd service here.
**Update** replaces the same files and restarts whichever of `fips-exit` and `fips-exit-payd` was running.
Clients lose their connections for a moment. The client list and the settings are not touched.

The newest release is asked of GitHub at most every six hours; **Check now**, next to it, asks at once.

A daemon built from a checkout before fips-exit had releases does not say its version. The page shows it
as *built from source* and offers the newest release in its place.

The repository is fixed (`fr34aky/fips-exit`): nothing a caller sends reaches the helper's choice of where to
download from.

## Settings

The form edits `/etc/fips-exit/config`, the file fips-exit and its payment service read, with the keys
fips-exit's [Running an exit](https://github.com/fr34aky/fips-exit/blob/main/docs/running-an-exit.md#clients-and-settings),
[Selling access](https://github.com/fr34aky/fips-exit/blob/main/docs/selling-access.md) and
[Being found](https://github.com/fr34aky/fips-exit/blob/main/docs/being-found.md) pages describe:

| Section | Keys |
| ------- | ---- |
| Network | `WAN`, `MESH_IF`, `BLOCK_CIDRS`, `DNS_UPSTREAMS` |
| Access | `ACCESS` (`allow-list` or `paid`), `CLIENT_COUNTS` |
| Selling access | `PRICE_MSAT_PER_GB`, `PACKAGES`, `MINTS`, `PAY_PORT`, `WALLET_CAP`, `SWEEP_TO`, `SWEEP_ABOVE`, `CHANNEL_MINTS` |
| Being found | `ADVERT_RELAYS`, `ADVERT_MDNS` (`off` or `on`), `ADVERT_NAME`, `ADVERT_ABOUT`, `COUNTRY` |

An empty field takes fips-exit's default and removes the key's line. Saving rewrites only the lines of the
keys that changed. Comments, blank lines and keys the page does not edit stay as they are; the page lists
the latter. They include `FIPS_FIREWALL` and `FIPS_KEY`, which name files the script reads as root, so
those are edited from a shell, and `TUN`, which fips-exitd does not follow (its device is `fipsexit0`).

The units that read a changed key when they start are restarted, if they run: `fips-exit` for the network
and access keys and `PAY_PORT`, `fips-exit-payd` for the selling keys, the advert's name and country, and
`ACCESS`. The relays are read at each advert, by the `fips-exit` script. `ADVERT_RELAYS` takes `default`,
the list fips-exit carries itself from 0.3.0 on (the relays fips2go and `fips-exit-pay find` look in, a relay
on the mesh first), alone or together with relays of your own; an empty field means no advert on Nostr.
Saving asks the installed script what `default` stands for and how many relays it publishes to (its
`DEFAULT_RELAYS` and `MAX_RELAYS`), and counts as it does: `default` expanded, each relay once. An older
script has no list, so `default` is refused there rather than published nowhere.

`ADVERT_MDNS=on` (fips-exit 0.7.0 on) also announces the advert on this machine's local network by mDNS,
through Avahi, where fips2go (0.16.0 on) and `fips-exit-pay find` find it with no relay and no internet; the
relays may then be left empty
([On the local network](https://github.com/fr34aky/fips-exit/blob/main/docs/being-found.md#on-the-local-network)).
It too is read at each advert, and a change to it is saved and then applied by running the advert at once,
if its timer runs; a stopped timer stays stopped, and the change waits for its next start. Saving `on` asks the
installed script whether it reads the key, and refuses where it does not: an older script ignores it, and
with no relays would have no advert at all. With it on, the page shows whether `avahi-daemon` runs; without it
the advert goes to the relays alone, or nowhere when none are set, and the advert's journal says why. fips-ui
does not install or start Avahi. With it off, the page says so while the advert's file for Avahi
(`/etc/avahi/services/fips-exit.service`) is still there: the exit stays announced until the advert's next
run takes the file away.

![Being found: the advert on Nostr and on the local network, with Avahi running](screenshots/exit-node-advert.png)

If a restarted unit does not come back up (fips-exit-payd refuses a price or a package it cannot take, say),
the previous file is put back and the units are
restarted with it; the page shows the unit's last journal lines, and says so if a unit did not come back
up with the previous file either. The payment service exiting cleanly because `ACCESS` is no longer `paid`
is not a failure. A save waits while a fips upgrade runs.

The values are checked twice. The web backend checks them against what each key takes (an interface name,
networks, a port, relays as fips-exit reads them or `default`, two capital letters for the country). The helper then checks every new
or changed line: it must be `KEY=value` for one of the keys above, with a plain value or one in double
quotes holding no `"`, `\`, `$` or backtick. That keeps the file one that fips-exit's script, its payment
service and systemd's `EnvironmentFile=` all read the same way. Since systemd hands the file to fips-exitd
(root) as its environment, nothing outside the list can be added: no `LD_PRELOAD`, no `PATH`. A file
changed from a shell since the page read it is refused, not overwritten. The previous file is kept under
the helper's config backups (`/var/lib/fips-ui/config-backups/exit-config@<time>`, the newest 20).

Selling access moves real money. The wallet's seed is `/var/lib/fips-exit-payd/seed`, which fips-ui never
reads. Read fips-exit's [Selling access](https://github.com/fr34aky/fips-exit/blob/main/docs/selling-access.md)
before setting `ACCESS=paid`.

## Who runs it

From fips-exit 0.8.0, an exit's adverts can say who runs it: the operator signs, with their own Nostr key,
an event saying that they run this exit until a date, and each advert then carries their key, the dates and
their signature (fips-exit's [Web of Trust](https://github.com/fr34aky/fips-exit/blob/main/docs/web-of-trust.md),
phase 1). fips2go and `fips-exit-pay find` check the signature and show the exit as *run by* that npub,
confirmed until that date, with the name from the operator's Nostr profile. An exit that writes a key it
holds no signature for is shown as *operator not confirmed*, without the key.

The card **Who runs it** shows who is named, until when, and, from 30 days before that date, that it is
time to sign again; once the date is closer than an advert lasts (three hours), the adverts name nobody.
It checks the kept event as fips-exit does before an advert carries it, all but the signature (fips-exit
checked that when it took the event back): an event signed for another exit's key (after the node was given
a new identity, or a file copied from elsewhere), altered, or with dates out of bounds names nobody, and the
card says why. It also says when the advert's timer is not running, since then no advert is published at
all. Everyone with access sees it: the same is in every advert. An admin:

1. chooses for how many days (182 unless changed; at most 366) and asks for **the event to sign**, which
   `fips-exit operator --days N` makes for this exit;
2. signs it elsewhere, with the operator's own key: Amber on a phone through fips-exit's
   `fips-exit-pay sign` (it shows a QR code), `nak`, a NIP-46 bunker or a browser extension;
3. pastes the signed event and **takes it back**: `fips-exit operator -` checks it as a client will (this
   exit, a signature that holds, not the exit's own key, dates in bounds) and keeps it in
   `/etc/fips-exit/operator.json`. The advert then runs at once, while its timer runs.

![Who runs it: the operator named until a date near enough to sign again, and the event to sign](screenshots/exit-node-operator.png)

The operator's secret key never reaches the node or the page. Signing again replaces the event. Deleting
`/etc/fips-exit/operator.json` stops this exit naming them, within three hours; it does not stop whoever
holds the exit's key from copying the signature out of an advert until the date it names, so an operator
who may hand the exit over signs for fewer days.

## What it changes on the node

Reading is unprivileged: the client list (`/etc/fips-exit/clients`) and the settings
(`/etc/fips-exit/config`) are world-readable, the service state comes from `systemctl show`, and the version
from `fips-exitd --version`. Changes go through the privileged helper (see [upgrade.md](upgrade.md) for that
model). **Helper v14** has the client verbs:

```text
fips-ui-helper exit-add <fd-address> [name]    runs: fips-exit add <fd-address> [name]
fips-ui-helper exit-remove <fd-address>        runs: fips-exit remove <fd-address>
```

and accepts `fips-exit` as a unit for its `service` verb. The helper checks what it is given before it
runs anything as root: the address must be a fips address, the name one word of letters, digits, dot,
dash or underscore, at most 40 characters. An npub typed in the page is turned into its address by the
web backend (`fipsctl address`); the helper only ever sees the address. `fips-exit` itself then saves
the list and applies the routes, NAT and firewall rules, as it does from a shell.

**Helper v15** adds the rest:

```text
fips-ui-helper exit-install [vX.Y.Z]                                 install a release, enable and start fips-exit
fips-ui-helper exit-update [vX.Y.Z]                                  replace an installed exit with a release
fips-ui-helper exit-config-apply --base <sha256|none> [--restart fips-exit,fips-exit-payd]   <- the file on stdin
```

and `fips-exit-payd` and `fips-exit-advert` (its timer) as units for `service`.

**Helper v16** adds `ADVERT_MDNS` to the keys `exit-config-apply` writes, and `--advert`, with which it
starts the advert's unit once the file is written, if the advert's timer runs (without waiting for it, and
without starting a stopped timer). With an older helper only the default can be chosen for `ADVERT_MDNS`,
which removes its line, and the backend refuses `on` and `off`.

**Helper v17** adds who runs the exit:

```text
fips-ui-helper exit-operator-print [--days N]   runs: fips-exit operator [--days N]   (N from 1 to 366)
fips-ui-helper exit-operator-take               runs: fips-exit operator -            <- the signed event on stdin (64 KiB at most)
```

fips-exit makes the event, checks the signed one and keeps it; the helper passes on only a number of days,
or the event, bounded, and then starts the advert's unit as `--advert` does. A refusal, fips-exit's or of
an event that is empty or too large, is `{"ok": false, "error"}`. The backend refuses both while
the installed `fips-exit` is older than 0.8.0 (it has no `operator`).

After updating fips-ui, run `sudo ./deploy/setup-local.sh` once to install the helper. Until then the page
shows the state and says what is missing.

## What an operator should know

The page manages the exit. What an exit node means for the machine and its network is fips-exit's
subject, and its [Running an exit](https://github.com/fr34aky/fips-exit/blob/main/docs/running-an-exit.md#what-the-operator-and-the-client-should-know)
page says it plainly: the operator sees the clients' traffic, the internet sees the
exit's address, and a client reaches the public internet only (not this host, another client, or the
exit's own LAN).

The tunnel address shown per client is computed in the page's backend by the formula fips-exit and
fips2go share. It is for display; the exit derives its own.

## API

```text
GET  /api/exit/state                  {installed, unit, payd, advert, avahi: {active, enabled} | null, version, clients: [{address, inner, name, served}], clientsFile, config: {path, base, values, other, error?}, canInstall, operator: {npub, until, standing: ok | soon | over} | null, operatorError?, takesOperator (admins), error?}
GET  /api/exit/settings               [{key, section, label, help, placeholder?, choices?, readers}]
GET  /api/exit/releases               {repo, latest: {tag, version, url, publishedAt} | null, error?}   (admin; ?refresh=1)
POST /api/admin/exit/client           {who, name?}   who: an npub or a fips address
POST /api/admin/exit/client/remove    {who}
POST /api/admin/exit/config           {set: {KEY: value}, base}   "" removes a key; base: the config's sha256 from /api/exit/state
POST /api/admin/exit/install          {tag?}
POST /api/admin/exit/update           {tag?}
POST /api/admin/exit/operator/print   {days?}   -> {ok, event, detail}: the event for the operator to sign, or 422 {ok: false, error}
POST /api/admin/exit/operator/take    {event}   the signed event, as JSON text -> {ok, detail, advert} or 422 {ok: false, error}
POST /api/admin/service               {unit: "fips-exit" | "fips-exit-payd" | "fips-exit-advert", action}
```

The reads are open to every role, except the releases, which are a request to GitHub, and the settings'
values, which `/api/exit/state` gives admins only (the file names payout addresses and mints). The writes need the
admin role, are refused on a read-only instance, and answer 409 while the installed helper is older than
v14 (the clients and `fips-exit`), v15 (the rest) or, for `ADVERT_MDNS`, v16, or, for the operator, v17 (and while
`fips-exit` is older than 0.8.0). A rejected setting answers 400 with the reason; a
config, install or update the helper refused answers 422 with `error` and `detail` (the unit's journal), and a signed
event fips-exit refused answers 422 with its reason as `error`.
