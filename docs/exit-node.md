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
  local network, and (admins) the settings in `/etc/fips-exit/config`;
- **Last advert**: what the advert's last run did (fips-exit 0.12.0 on): whether it went out, what each relay
  said, whether it is announced on the local network, and who runs the exit (below).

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
- **What the exit does** (fips-exit 0.12.0 on, helper v21): what it has carried, what each client moved,
  and when it sells access, the payment service, the wallet, the packages and the orders (below).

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
| Being found | `ADVERT_RELAYS`, `ADVERT_MDNS` (`off` or `on`), `ADVERT_NAME`, `ADVERT_ABOUT`, `COUNTRY`, `OPERATOR` (an npub), `UPLINK_MBIT` (Mbit/s) |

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

### Run by

`OPERATOR` (fips-exit 0.11.0 on) is the npub of an organization that runs the exit and wants to be known for
it ([Run by an organization](https://github.com/fr34aky/fips-exit/blob/main/docs/being-found.md#run-by-an-organization)).
The advert names it, and fips2go and `fips-exit-pay find` show the exit as run by it where the organization's
own signed list of its exits names this exit too; each advert carries that list to the relays that lack it.
Empty, the exit is run by nobody. Like the relays it is read at each advert, so a change runs the advert at once
if its timer runs. Saving an npub asks the installed script whether it reads the key, and refuses where it does
not: 0.8.0 named an operator of its own, from a file, and 0.9.0 and 0.10.0 read no operator at all.

### The uplink

`UPLINK_MBIT` (fips-exit 0.17.0 on) says how fast the exit's uplink is, in Mbit/s, 1 to 100000: the operator's
word, in the advert ([The exit's own figures](https://github.com/fr34aky/fips-exit/blob/main/docs/reputation.md#the-exits-own-figures-4a)).
fips2go and `fips-exit-pay find` show it as what the exit says of itself, beside how much of the last 30 days the
exit was up, which fips-exit measures by its own hourly runs and needs no setting. Empty, the uplink is not said.
Read at each advert, so a change runs the advert at once if its timer runs; saving a number asks the installed
script whether it reads the key, and refuses where it does not.

### Active packages

An exit that sells (fips-exit 0.18.0 on) also says in its advert how many packages bought there are live, with
no setting: its payment service counts them. Only packages somebody paid for count, by an order or a payment
channel; those given away under *Packages* do not, until a buyer tops one up. The advert says the band the
count is in, by its lower bound (5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000), never the count
itself, and nothing under 5: it is published again every hour, and one that went from 0 to 1 would show anyone
watching the relays when a buyer bought. So an exit with 3 live packages says nothing, and one with 30 says
25+. fips2go and `fips-exit-pay find` show it beside the uplink and *up*.

The **Last advert** card shows, under *It says*, what the advert's last run said of the exit itself: the
uplink, how much of the last 30 days it was up, and the band of its active packages, as `fips-exit-pay find`
shows them (fips-exit 0.18.0 on; before it, the row is not there).

The **Last advert** card shows what the advert's last run found: the organization's name, its newest list
and its date, whether that list names this exit, and per relay whether the relay has the list, was given it,
or refused it. Where the list does not name this exit, the card gives the command that makes one that does:
the exits already on it and this one (`fips-exit-pay operator <npub> --exits "…" > list.json`), to be signed by
the organization in any Nostr signer, keeping its date, and published with `fips-exit-pay operator --publish`.
`--exits` names every exit on the list, and a new list replaces the old, so the command is offered only from a
list the run found. Where no relay answered, the card says so and offers none. Where the relays answered but
none has a list, the card says to check first, with `fips-exit-pay operator <npub>`, for one held elsewhere,
and gives the command for a first list. A list that already names 100 exits, the most a list takes, gets no
command. The exit's npub in the command is the advert's own (fips-exit's `FIPS_KEY`), from the run, which need
not be the node's. To admins the card also says when `OPERATOR` has changed since the run. fips-ui never holds
the organization's key, and does not sign or publish the list.

![Run by: the organization's list does not name this exit, and the command that makes one that does](screenshots/exit-node-run-by-list.png)

The card reads `/var/lib/fips-exit/advert.json`, which fips-exit (0.12.0 on) writes after each run of the
advert, world-readable: everything in it is in the advert or was said by the relays. The backend reads it
field by field, and leaves out whatever is not of its kind. Before 0.12.0, or before the first run, there is
no file, and the card says there is no run to show; a file that cannot be read, or is not such a record, is
said as such.

![Last advert: what each relay said of the advert and of the organization's list](screenshots/exit-node-last-advert.png)

The card reads `/var/lib/fips-exit/advert.json`, which fips-exit (0.12.0 on) writes after each run of the
advert, world-readable: everything in it is in the advert or was said by the relays. The backend reads it
field by field, and leaves out whatever is not of its kind. Before 0.12.0, or before the first run, the card
says there is no run to show; the advert's journal then has the same.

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

## What the exit does

For admins, the page reads what fips-exit's read commands say, `fips-exit <command> --json` (0.12.0 on),
through the helper (v21), every 30 seconds while it is open:

- `status`, on any exit: the bytes carried since fips-exitd started, from the clients and to them, in the
  Service card, and with `CLIENT_COUNTS=on` what each client on the list moved, in its row. Where the
  setting is on but fips-exitd started without it, the page says to restart fips-exit.
- With `ACCESS=paid`, a **Selling access** card: the payment service's page, whether it answers, and why
  not; the wallet at each mint (what it holds, what is under way, what was sold and paid out, which
  payments the mint takes, and whether it is full at `WALLET_CAP`), with what `WALLET_CAP`, `SWEEP_TO` and
  `SWEEP_ABOVE` say; the newest 100 packages (live, used-up, over or revoked: what is left, used, until
  when, and their members), a package sold by time showing no limit of bytes; and the newest 50 orders,
  with their buyers' addresses.

Nothing there changes anything. Taking money out of the wallet (`fips-exit wallet token`, `pay`, `sweep`)
is done from a shell, as fips-exit's [Selling access](https://github.com/fr34aky/fips-exit/blob/main/docs/selling-access.md)
describes. Each report is shown whole or not at all: one that fips-exit could not give (the payment
service not answering, say) or that is not as fips-exit 0.12.0 says it is shown as an error, and the
others still are. Overlapping reads share one run of the helper, and a reading at most 10 seconds old is
not run again. The server answers within 8 seconds, as a manager's proxy waits 10: a slower reading goes
on by itself, and the page shows the last one meanwhile, saying from when once it is two minutes old or
a reading failed. With an older fips-exit or helper the page says which to update.

![Selling access: the payment service, the wallet, the packages and the orders](screenshots/exit-node-selling-access.png)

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

**Helper v18** has v16's verbs. v17 (fips-ui 0.19.0) also had `exit-operator-print` and
`exit-operator-take`, for fips-exit 0.8.0's operator, which fips-exit 0.9.0 took out again; v18 is numbered
past it so that a node with v17 is asked to run `sudo ./deploy/setup-local.sh`.

**Helper v21** adds `exit-report <status|accounts|wallet|orders|packages>...`, which runs
`fips-exit <command> --json` as root for each name given (each at most once, nothing else) and answers each
command's JSON, or why it failed. It reads only: it takes no lock, and changes nothing.

**Helper v19** adds `OPERATOR` to the keys `exit-config-apply` writes, and takes nothing but an npub for it.
With an older helper `OPERATOR` can only be emptied, which removes its line, and the backend refuses an npub.

**Helper v22** adds `UPLINK_MBIT`, and takes nothing but a whole number from 1 to 100000 for it. With an older
helper it can only be emptied, and the backend refuses a number.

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
GET  /api/exit/state                  {installed, unit, payd, advert, avahi: {active, enabled} | null, version, clients: [{address, inner, name, served}], clientsFile, config: {path, base, values, other, error?}, canInstall, advertRun, error?}
                                      advertRun: {at, advertised, why, event: {id, createdAt, expires, access} | null, relays: {url: said}, lan: string | null,
                                                  operator: {npub, answered, list: {name, about, listAt, id, exits, namesThisExit} | null, relays: {url: said}} | null} | null
GET  /api/exit/settings               [{key, section, label, help, placeholder?, choices?, readers}]
GET  /api/exit/releases               {repo, latest: {tag, version, url, publishedAt} | null, error?}   (admin; ?refresh=1)
POST /api/admin/exit/client           {who, name?}   who: an npub or a fips address
POST /api/admin/exit/client/remove    {who}
POST /api/admin/exit/config           {set: {KEY: value}, base}   "" removes a key; base: the config's sha256 from /api/exit/state
POST /api/admin/exit/install          {tag?}
POST /api/admin/exit/update           {tag?}
POST /api/admin/service               {unit: "fips-exit" | "fips-exit-payd" | "fips-exit-advert", action}
GET  /api/admin/exit/report           {paid, at, age, reports: {status, wallet?, orders?, packages?}} | {reading: true}   (admin; helper v21, fips-exit 0.12.0)
                                      each report {ok: true, value} or {ok: false, error}; wallet, orders and packages with ACCESS=paid;
                                      orders and packages the first 500 (newest first) with their total; answered within 8 s
```

The reads are open to every role, except the releases, which are a request to GitHub, and the settings'
values, which `/api/exit/state` gives admins only (the file names payout addresses and mints), and what the exit
does, which is read as root and says what it holds and who bought: admins only, 409 while the helper is older
than v21 or fips-exit older than 0.12.0. The writes need the
admin role, are refused on a read-only instance, and answer 409 while the installed helper is older than
v14 (the clients and `fips-exit`), v15 (the rest) or, for `ADVERT_MDNS`, v16, for `OPERATOR`, v19 and, for `UPLINK_MBIT`, v22. A rejected setting answers 400 with the reason; a
config, install or update the helper refused answers 422 with `error` and `detail` (the unit's journal).
