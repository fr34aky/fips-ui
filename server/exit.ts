// The exit node (fr34aky/fips-exit): a daemon `fips-exitd` and a control script `fips-exit` that let listed
// mesh clients send their internet traffic out through this node. fips-ui shows what is set up and, for admins,
// changes the client list and the settings, and installs and updates the exit from its GitHub releases. Reads
// need no privilege (the list and the settings are world-readable files); writes go through the privileged
// helper, which runs `fips-exit add` / `remove`, writes /etc/fips-exit/config and installs a checked release
// (server/admin.ts).
//
// The inner IPv4 address shown next to a client is derived here by the same formula the daemon, the script and
// fips2go use; it is display only, and test/exit.test.ts holds it to the same vectors.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import net from 'node:net';
import { PLATFORM } from './platform.ts';
import { releaseWatch } from './github.ts';
import { binaryVersion } from './pubdom.ts';

export const EXIT_SCRIPT = process.env.FIPS_EXIT_SCRIPT ?? '/usr/local/sbin/fips-exit';
export const EXIT_DAEMON = process.env.FIPS_EXIT_DAEMON ?? '/usr/local/sbin/fips-exitd';
export const EXIT_CLIENTS = process.env.FIPS_EXIT_CLIENTS ?? '/etc/fips-exit/clients';
export const EXIT_CONFIG = process.env.FIPS_EXIT_CONFIG ?? '/etc/fips-exit/config';
/** The operator's signed event, which fips-exit 0.8.0 kept and named in each advert; 0.9.0 reads it no more. */
export const EXIT_OPERATOR = process.env.FIPS_EXIT_OPERATOR ?? '/etc/fips-exit/operator.json';
export const EXIT_UNIT = 'fips-exit';
/** The units fips-exit installs, as the helper's `service` verb names them, and their systemd unit files. */
export const EXIT_UNITS = { exit: 'fips-exit.service', payd: 'fips-exit-payd.service', advert: 'fips-exit-advert.timer' } as const;
/** Fixed on purpose: the helper installs from here as root, and nothing a caller sets reaches it through sudo. */
export const EXIT_RELEASE_REPO = 'fr34aky/fips-exit';
/** A client's name in the list: what `fips-exit add` takes as one argument and the helper checks again. */
export const EXIT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;

export interface ExitClient {
  /** The client's fips address, as written in the list. */
  address: string;
  /** Its IPv4 address inside the tunnel. */
  inner: string;
  name: string;
  /** False for a line whose inner address an earlier client already has: the exit does not serve it. */
  served: boolean;
}
export interface ExitUnit { active: string; enabled: string }
export interface ExitConfig {
  path: string;
  /** sha256 of the file's bytes, or 'none' when there is no file: what the helper's --base must match. */
  base: string;
  /** What each key is set to, as fips-exit reads the file (the last line of a key wins). */
  values: Record<string, string>;
  /** Keys in the file that the page does not edit; they are kept as they are. */
  other: string[];
  error?: string;
}
export interface ExitState {
  installed: boolean;
  /** The service, where systemd runs it: active state and whether it starts at boot. */
  unit: ExitUnit | null;
  /** The payment service and the advert's timer, when their units are installed. */
  payd: ExitUnit | null;
  advert: ExitUnit | null;
  /** avahi-daemon, which announces the advert on the local network (ADVERT_MDNS=on): null when systemd knows no such
   * unit, `unknown` when its state could not be read. */
  avahi: ExitUnit | null;
  /** Whether the advert's Avahi service file is there: it stays announced until the advert's next run takes it away. */
  announced: boolean;
  /** Whether {@link EXIT_OPERATOR} is still there: a fips-exit 0.8.0 names that operator in each advert, and no
   * later one reads it, so it is to be deleted. */
  operatorLeft: boolean;
  /** `fips-exitd --version`; null for a daemon built before it had one (or none at all). */
  version: string | null;
  clients: ExitClient[];
  clientsFile: string;
  config: ExitConfig;
  /** Whether the helper can install fips-exit here: Linux with systemd (its units), and not NixOS. */
  canInstall: boolean;
  /** What the advert's last run did ({@link EXIT_ADVERT_STATE}); null before fips-exit 0.12.0, or before a run. */
  advertRun: AdvertRun | null;
  /** Why that file is there but could not be read, or is not such a record. */
  advertRunError?: string;
  /** Why the list could not be read, if it could not. */
  error?: string;
}

/** The organization's newest list as the advert's run found it on the relays. */
export interface AdvertList { name: string; about: string; listAt: number; id: string; exits: string[]; namesThisExit: boolean }
/** What an advert said of the exit itself, each null where not said: the uplink the operator gives (Mbit/s), how
 * much of the last 30 days it was up (per mille), and the band its live paid packages are in, by its lower bound. */
export interface AdvertSays { uplinkMbit: number | null; upPermille: number | null; activePackages: number | null }
/** What `active` may say: fips-exit's ACTIVE_BANDS. */
export const ACTIVE_BANDS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000];
/** What a run of `fips-exit advert` did: written by fips-exit as root, read here as another program's file. */
export interface AdvertRun {
  at: number;
  /** Whether the advert went anywhere: to a relay, or announced on the local network. */
  advertised: boolean;
  /** Why there was no advert, or what stopped the run. */
  why: string | null;
  /** The advert: `npub` is the exit's, the advert's key (FIPS_KEY), which need not be the node's. `says`: what it
   * said of the exit itself, null before fips-exit {@link ADVERT_SAYS_SINCE}. */
  event: { id: string; npub: string | null; createdAt: number; expires: number; access: string; says: AdvertSays | null } | null;
  /** Each relay, and what it said: `accepted`, or why not. */
  relays: Record<string, string>;
  /** `announced`, what keeps it from being seen on the local network, or null with ADVERT_MDNS off. */
  lan: string | null;
  /** With OPERATOR set: the organization, its newest list, and what each relay had or was given. */
  operator: { npub: string; answered: boolean; list: AdvertList | null; relays: Record<string, string> } | null;
}

/** A string from the file, control characters as spaces, cut to `most` characters (code points, as fips-exit counts). */
const text = (v: unknown, most = 300): string | null => (typeof v === 'string' ? Array.from(v.replace(/[\x00-\x1f\x7f]/g, ' ')).slice(0, most).join('') : null);
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null);
/** A relay -> what it said map: at most 24 relays, each said in at most 300 characters. */
const said = (v: unknown): Record<string, string> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).slice(0, 24).flatMap(([relay, s]) => { const r = text(relay, 512), w = text(s); return r && w !== null ? [[r, w]] : []; }));
};

/** {@link AdvertRun} from the file's text, or null for one that is not such a file. Every field is checked: whatever
 * else is in the file, or is not of its kind, is left out rather than shown. */
export function parseAdvertRun(raw: string): AdvertRun | null {
  let v: Record<string, unknown>;
  try { v = JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v) || count(v.at) === null || typeof v.advertised !== 'boolean') return null;
  const e = v.event as Record<string, unknown> | null;
  const event = e && typeof e === 'object' && typeof e.id === 'string' && /^[0-9a-f]{64}$/.test(e.id) && count(e.created_at) !== null && count(e.expires) !== null
    ? { id: e.id, npub: typeof e.npub === 'string' && MESH_NPUB_RE.test(e.npub) ? e.npub : null, createdAt: e.created_at as number, expires: e.expires as number, access: text(e.access, 20) ?? '', says: null as AdvertSays | null } : null;
  if (event) {
    const s = e!.says as Record<string, unknown> | null | undefined;
    // Each figure only within its bounds, as clients read them: one that is not is left out.
    const within = (x: unknown, ok: (n: number) => boolean) => { const n = count(x); return n !== null && ok(n) ? n : null; };
    event.says = s && typeof s === 'object' && !Array.isArray(s)
      ? { uplinkMbit: within(s.uplink_mbit, (n) => n >= 1 && n <= MAX_UPLINK_MBIT), upPermille: within(s.up_permille, (n) => n <= 1000), activePackages: within(s.active_packages, (n) => ACTIVE_BANDS.includes(n)) }
      : null;
  }
  const o = v.operator as Record<string, unknown> | null;
  let operator: AdvertRun['operator'] = null;
  if (o && typeof o === 'object' && typeof o.npub === 'string' && MESH_NPUB_RE.test(o.npub)) {
    const l = o.list as Record<string, unknown> | null;
    const list = l && typeof l === 'object' && typeof l.id === 'string' && /^[0-9a-f]{64}$/.test(l.id) && count(l.list_at) !== null && typeof l.names_this_exit === 'boolean' && Array.isArray(l.exits)
      ? { name: text(l.name, 40) ?? '', about: text(l.about, 200) ?? '', listAt: l.list_at as number, id: l.id, exits: (l.exits as unknown[]).filter((x): x is string => typeof x === 'string' && MESH_NPUB_RE.test(x)).slice(0, 100), namesThisExit: l.names_this_exit } : null;
    operator = { npub: o.npub, answered: o.answered === true, list, relays: said(o.relays) };
  }
  return { at: v.at as number, advertised: v.advertised, why: text(v.why), event, relays: said(v.relays), lan: text(v.lan), operator };
}

/** The advert's last run: none where fips-exit keeps no file (before 0.12.0, or before its first run), and why
 * not where the file is there but cannot be read or is not such a record. */
export async function advertRun(path = EXIT_ADVERT_STATE): Promise<{ run: AdvertRun | null; error?: string }> {
  try {
    const st = await fs.promises.stat(path);
    if (!st.isFile()) return { run: null, error: `${path} is not a file` };
    if (st.size > 64 * 1024) return { run: null, error: `${path} is larger than 64 KiB, which no run writes` };
    const run = parseAdvertRun(await fs.promises.readFile(path, 'utf8'));
    return run ? { run } : { run: null, error: `${path} is not a record of a run of fips-exit advert` };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return err.code === 'ENOENT' ? { run: null } : { run: null, error: `${path}: ${err.code ?? err.message}` };
  }
}

// ------------------------------------------------------------------------------------------- settings

export type SettingSection = 'network' | 'access' | 'paid' | 'advert';
/** Which programs read a key when they start: the units the helper restarts (if they run) after it changed. */
type Reader = 'exit' | 'payd';
export interface SettingSpec {
  key: string; section: SettingSection; label: string; help: string; placeholder?: string;
  choices?: string[]; readers: Reader[];
  /** Why a value is not one this key takes, or null. The value is already free of the characters no key takes. */
  check?: (v: string) => string | null;
}

const words = (v: string) => v.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
const ifname = (v: string) => /^[A-Za-z0-9._@-]{1,15}$/.test(v) ? null : 'an interface name: up to 15 letters, digits, dot, dash, underscore or @';
const digitsIn = (lo: number, hi: number, what: string) => (v: string) => /^[0-9]{1,15}$/.test(v) && +v >= lo && +v <= hi ? null : `${what}, ${lo} to ${hi}`;
const urls = (schemes: string[], max: number, what: string) => (v: string) => {
  const list = words(v);
  if (list.length > max) return `at most ${max} ${what}`;
  const bad = list.find((u) => !schemes.some((s) => u.startsWith(s) && u.length > s.length) || u.length > 256);
  return bad ? `${bad} is not a ${what.replace(/s$/, '')} address (${schemes.join(' or ')}…)` : null;
};
/** fips-exit's limit on the relays an advert goes to (MAX_RELAYS in its script; 8 before 0.3.0). */
const ADVERT_MAX_RELAYS = 12;
/** The first fips-exit that reads `default` in ADVERT_RELAYS as the list it carries itself. */
export const ADVERT_DEFAULT_SINCE = '0.3.0';
/** The first fips-exit that announces its advert on the local network (ADVERT_MDNS=on). */
export const ADVERT_MDNS_SINCE = '0.7.0';
/** The unit that announces it there, and the service file of Avahi's that the script writes for it. */
export const AVAHI_UNIT = 'avahi-daemon.service';
export const AVAHI_FILE = process.env.FIPS_EXIT_AVAHI_FILE ?? '/etc/avahi/services/fips-exit.service';
/** The first fips-exit that names the organization running the exit (OPERATOR) and carries its list. */
export const OPERATOR_SINCE = '0.11.0';
/** The first fips-exit that says the exit's uplink (UPLINK_MBIT) in its advert, beside how much it was up. */
export const UPLINK_SINCE = '0.17.0';
/** The fastest uplink an advert may say, in Mbit/s: fips-exit's MAX_UPLINK_MBIT. */
export const MAX_UPLINK_MBIT = 100_000;
/** The first fips-exit that keeps what its advert said of the exit in the run's state, and says its active packages. */
export const ADVERT_SAYS_SINCE = '0.18.0';
/** The first fips-exit whose read commands take --json, which the helper's exit-report runs. */
export const REPORT_SINCE = '0.12.0';
/** What the advert's last run did, kept by fips-exit (0.12.0 on) for anyone to read: it is all public. */
export const EXIT_ADVERT_STATE = process.env.FIPS_EXIT_ADVERT_STATE ?? '/var/lib/fips-exit/advert.json';
const RELAY_RE = /^(wss?):\/\/([A-Za-z0-9.-]{1,253})(?::(\d{1,5}))?(\/[!-~]*)?$/;
const HOST_LABEL_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const MESH_NPUB_RE = /^npub1[02-9ac-hj-np-z]{58}$/;
/**
 * A relay URL as fips-exit's parse_relay takes one: the relay it names however it is written (`wss|host|port|path`,
 * what fips-exit counts each relay once by), or why it takes none. A relay on the mesh is ws://<npub>.fips.
 */
export function relayOf(url: string): { relay: string } | { why: string } {
  const m = RELAY_RE.exec(url);
  if (!m) return { why: `${url} is neither a relay address (wss://… or ws://…) nor default` };
  const tls = m[1] === 'wss', host = m[2].toLowerCase(), port = m[3] ? +m[3] : tls ? 443 : 80;
  if (!host.split('.').every((label) => HOST_LABEL_RE.test(label))) return { why: `${url}: not a host name` };
  if (port < 1 || port > 65535) return { why: `${url}: the port is out of range` };
  if (host.endsWith('.fips') && !MESH_NPUB_RE.test(host.slice(0, -'.fips'.length))) return { why: `${url}: a relay on the mesh is ws://<npub>.fips` };
  if (host.endsWith('.fips') && tls) return { why: `${url}: a relay on the mesh is ws://, not wss:// (fips already encrypts)` };
  return { relay: [m[1], host, port, m[4] ?? '/'].join('|') };
}
/** ADVERT_RELAYS on its own: relay URLs and `default`. What `default` stands for is the installed script's (checkForInstalled). */
function relays(v: string): string | null {
  const named = words(v).filter((w) => w !== 'default').map(relayOf);
  const bad = named.find((r) => 'why' in r);
  if (bad) return (bad as { why: string }).why;
  return new Set(named.map((r) => (r as { relay: string }).relay)).size > ADVERT_MAX_RELAYS ? `at most ${ADVERT_MAX_RELAYS} relays` : null;
}
function cidrs(v: string): string | null {
  for (const w of words(v)) {
    const [addr, len, more] = w.split('/');
    const fam = net.isIP(addr ?? '');
    const max = fam === 4 ? 32 : 128;
    if (!fam || more !== undefined || (len !== undefined && !(/^[0-9]{1,3}$/.test(len) && +len <= max))) return `${w} is not a network (192.0.2.0/24, 2001:db8::/32)`;
  }
  return null;
}

/**
 * The settings the page edits, from fips-exit's docs (running-an-exit.md, accounts.md, selling-access.md,
 * being-found.md). Anything else in the file (FIPS_FIREWALL, FIPS_KEY, a key of a newer fips-exit) is kept as it
 * is; the helper refuses a new line for any key not here. Not TUN either: fips-exitd's device is fipsexit0 whatever
 * the file says. fips-exit and its payment service check the values
 * again when they start, and the helper puts the file back if a restart then fails.
 */
export const EXIT_SETTINGS: SettingSpec[] = [
  { key: 'WAN', section: 'network', label: 'Uplink interface', placeholder: 'the default route\'s', help: 'Where the clients\' traffic leaves this machine.', readers: ['exit'], check: ifname },
  { key: 'MESH_IF', section: 'network', label: 'Mesh interface', placeholder: 'fips0', help: 'fips\'s TUN.', readers: ['exit', 'payd'], check: ifname },
  { key: 'BLOCK_CIDRS', section: 'network', label: 'Also blocked', placeholder: 'none', help: 'Networks no client may reach, IPv4 or IPv6, beyond the private ranges that are always blocked.', readers: ['exit'], check: cidrs },
  { key: 'DNS_UPSTREAMS', section: 'network', label: 'DNS resolvers', placeholder: 'the host\'s (/etc/resolv.conf)', help: 'Where the clients\' lookups are forwarded; "off" for no DNS at all.', readers: ['exit'],
    check: (v) => v === 'off' ? null : words(v).find((a) => !net.isIP(a)) ? 'IP addresses, or off' : null },
  { key: 'ACCESS', section: 'access', label: 'Who is carried', choices: ['allow-list', 'paid'], help: 'allow-list: the clients on the list. paid: those, and whoever bought a package from the payment service.', readers: ['exit', 'payd'],
    check: (v) => ['allow-list', 'paid'].includes(v) ? null : 'allow-list or paid' },
  { key: 'CLIENT_COUNTS', section: 'access', label: 'Count per client', choices: ['off', 'on'], help: 'The bytes carried from and to each client on the list, in the daemon\'s memory only. Tell the people whose devices are counted.', readers: ['exit'],
    check: (v) => ['on', 'off'].includes(v) ? null : 'on or off' },
  { key: 'PRICE_MSAT_PER_GB', section: 'paid', label: 'Price per GB (msat)', placeholder: '2000000', help: 'What a gigabyte costs, in millisatoshi.', readers: ['payd'], check: digitsIn(1, 1e12, 'millisatoshi') },
  { key: 'PACKAGES', section: 'paid', label: 'Packages', placeholder: '1gb:1GB:1500:30', help: 'id:size:sat:days, up to 8, space separated.', readers: ['payd'],
    check: (v) => { const p = words(v); return p.length > 8 ? 'at most 8 packages' : p.find((x) => !/^[A-Za-z0-9._-]{1,20}:[0-9A-Za-z.]+:[0-9]+:[0-9]+$/.test(x)) ? 'id:size:sat:days, for instance 1gb:1GB:1500:30' : null; } },
  { key: 'MINTS', section: 'paid', label: 'Mints', placeholder: 'https://mint.example.org', help: 'The Cashu mints whose tokens are taken, up to 4. Only mints you trust: the money is held there.', readers: ['payd'], check: urls(['https://', 'http://'], 4, 'mints') },
  { key: 'PAY_PORT', section: 'paid', label: 'Payment port', placeholder: '5170', help: 'Where the payment service answers, on this node\'s fips address.', readers: ['exit', 'payd'], check: digitsIn(1024, 65535, 'a port') },
  { key: 'WALLET_CAP', section: 'paid', label: 'Wallet cap (sat)', help: 'The most the wallet holds; above it no package is sold.', readers: ['payd'], check: digitsIn(0, 1e14, 'satoshi') },
  { key: 'SWEEP_TO', section: 'paid', label: 'Pay out to', placeholder: 'you@wallet.example', help: 'A Lightning address, a BOLT12 offer or a BIP-353 name the wallet pays its takings to.', readers: ['payd'],
    check: (v) => /\s/.test(v) || v.length > 2000 ? 'one address or offer, without spaces' : null },
  { key: 'SWEEP_ABOVE', section: 'paid', label: 'Pay out above (sat)', help: 'What the wallet keeps before it pays out.', readers: ['payd'], check: digitsIn(0, 1e14, 'satoshi') },
  { key: 'CHANNEL_MINTS', section: 'paid', label: 'Channel mints', help: 'Mints for payment channels; only a payment service built with channels takes them.', readers: ['payd'], check: urls(['https://', 'http://'], 4, 'mints') },
  { key: 'ADVERT_RELAYS', section: 'advert', label: 'Relays', placeholder: 'none: not on Nostr', help: `The Nostr relays the advert is published to, up to ${ADVERT_MAX_RELAYS} (8 before fips-exit ${ADVERT_DEFAULT_SINCE}). default stands for fips-exit's own list (from ${ADVERT_DEFAULT_SINCE} on): the relays fips2go and fips-exit-pay look in, a relay on the mesh first. Alone or together with relays of your own. Start the advert timer below.`, readers: [], check: relays },
  { key: 'ADVERT_MDNS', section: 'advert', label: 'On the local network', choices: ['off', 'on'], help: `on: the advert is also announced on this machine's local network by mDNS, through Avahi (avahi-daemon must run), where fips2go (0.16.0 on) and fips-exit-pay find it with no relay and no internet. Relays may then be left empty. Needs fips-exit ${ADVERT_MDNS_SINCE} or newer. The advert announces it, and takes it away once this is off: saving runs the advert at once while its timer below runs, else at the timer's next start.`, readers: [],
    check: (v) => ['on', 'off'].includes(v) ? null : 'on or off' },
  { key: 'ADVERT_NAME', section: 'advert', label: 'Name', help: 'Up to 40 characters.', readers: ['payd'], check: (v) => v.length > 40 ? 'at most 40 characters' : null },
  { key: 'ADVERT_ABOUT', section: 'advert', label: 'About', help: 'A line about the exit, up to 200 characters.', readers: ['payd'], check: (v) => v.length > 200 ? 'at most 200 characters' : null },
  { key: 'COUNTRY', section: 'advert', label: 'Country', placeholder: 'CH', help: 'Where the exit\'s traffic leaves: two capital letters (ISO 3166).', readers: ['payd'], check: (v) => /^[A-Z]{2}$/.test(v) ? null : 'two capital letters, such as CH' },
  { key: 'OPERATOR', section: 'advert', label: 'Run by', placeholder: 'npub1… of the organization', help: `The npub of the organization that runs this exit. fips2go and fips-exit-pay show the exit as run by it where its own signed list of its exits names this one too; each advert carries that list to the relays that lack it. Empty: run by nobody. Needs fips-exit ${OPERATOR_SINCE} or newer. Saving runs the advert at once while its timer runs.`, readers: [], check: (v) => MESH_NPUB_RE.test(v) ? null : 'an npub: npub1 and 58 more letters and digits' },
  { key: 'UPLINK_MBIT', section: 'advert', label: 'Uplink (Mbit/s)', placeholder: '100', help: `How fast the exit's uplink is, in Mbit/s, 1 to ${MAX_UPLINK_MBIT}: your word, said in the advert. fips2go and fips-exit-pay show it as what the exit says of itself, beside how much of the last 30 days it was up, which fips-exit measures by its own hourly runs. Empty: not said. Needs fips-exit ${UPLINK_SINCE} or newer. Saving runs the advert at once while its timer runs.`, readers: [],
    check: (v) => /^[1-9][0-9]{0,5}$/.test(v) && Number(v) <= MAX_UPLINK_MBIT ? null : `a whole number of Mbit/s, 1 to ${MAX_UPLINK_MBIT}` },
];
const SPEC = new Map(EXIT_SETTINGS.map((s) => [s.key, s]));

/** What a value of the file says, as fips-exit's config_value reads it: between leading quotes, else before a `#`. */
function configValue(raw: string): string {
  const t = raw.trim();
  const q = t[0];
  const closing = q === '"' || q === "'" ? t.indexOf(q, 1) : -1;
  if (closing > 0) return t.slice(1, closing);
  return t.split('#')[0].trim().replace(/^"+|"+$/g, '');
}
function lineKey(line: string): string | null {
  const i = line.indexOf('=');
  const key = (i < 0 ? line : line.slice(0, i)).trim();
  return key && !key.startsWith('#') && i >= 0 ? key : null;
}

/** The file's settings as fips-exit reads them: KEY=value lines, `#` comments, the last line of a key winning. */
export function parseConfig(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) { const k = lineKey(line); if (k) out[k] = configValue(line.slice(line.indexOf('=') + 1)); }
  return out;
}

/** A value as one line of the file: bare when it is plain, else in double quotes (never containing one). */
export function quoteValue(v: string): string { return /^[A-Za-z0-9._:/@+-]+$/.test(v) ? v : `"${v}"`; }

/** Why a value cannot be set for `key`, or null. Characters no reader of the file agrees on are refused for all. */
export function checkSetting(key: string, value: string): string | null {
  const spec = SPEC.get(key);
  if (!spec) return `${key} is not a setting this page edits`;
  if (value === '') return null;
  if (/[\u0000-\u001f\u007f"\\$`]/.test(value)) return `${key}: no quotes, backslashes, $, backticks or line breaks`;
  if (value.length > 4000) return `${key}: too long`;
  const why = spec.check?.(value) ?? null;
  return why && `${key}: ${why}`;
}

/** The fips-exit script's own MAX_RELAYS and DEFAULT_RELAYS (null before 0.3.0, which has no list), as written in it. */
export function scriptRelays(script: string): { max: number | null; defaults: string[] | null } {
  const max = /^MAX_RELAYS = (\d+)$/m.exec(script);
  // The form fips-exit's own test reads the list in (payd/proto): one quoted URL per line, up to a line `]`.
  const start = script.indexOf('\nDEFAULT_RELAYS = [');
  const end = start < 0 ? -1 : script.indexOf('\n]', start);
  const defaults = end < 0 ? null : script.slice(start, end).split('\n').flatMap((line) => /^\s*"([^"]+)"/.exec(line)?.[1] ?? []);
  return { max: max ? +max[1] : null, defaults };
}

/** The installed fips-exit script's text (world-readable), or null. */
export const readExitScript = (): Promise<string | null> => fs.promises.readFile(EXIT_SCRIPT, 'utf8').catch(() => null);

/** Whether the fips-exit script reads ADVERT_MDNS (0.7.0 on): no older one names it. */
export const scriptTakesMdns = (script: string): boolean => /\bADVERT_MDNS\b/.test(script);
/** Whether the fips-exit script reads OPERATOR (0.11.0 on), the one with the organization's list: 0.8.0 named an
 * operator too, from a file of its own, and no script between them reads the key. */
export const scriptTakesOperator = (script: string): boolean => /\bOPERATOR_LIST_D\b/.test(script);
/** Whether the fips-exit script reads UPLINK_MBIT (0.17.0 on): no older one has its bound. */
export const scriptTakesUplink = (script: string): boolean => /\bMAX_UPLINK_MBIT\b/.test(script);
/** Whether the fips-exit script's read commands take --json (0.12.0 on): no older one has as_json. */
export const scriptTakesJson = (script: string): boolean => /\bas_json\b/.test(script);

/**
 * Why ADVERT_RELAYS, ADVERT_MDNS, OPERATOR or UPLINK_MBIT in `set` is more than the fips-exit installed does, or null.
 * The script reads the keys at every advert, so the script is asked (`script`, called only when ADVERT_RELAYS,
 * OPERATOR or UPLINK_MBIT is set or ADVERT_MDNS is on): whether it reads OPERATOR (0.11.0 on), whether it reads
 * UPLINK_MBIT (0.17.0 on), whether it reads ADVERT_MDNS at all (0.7.0 on; an older one ignores it, and with no relays has no advert),
 * whether it has a list for `default` (0.3.0 on; an older one takes the word for a relay), and how many relays it
 * takes, counted as it counts them: `default` expanded, each relay once.
 */
export async function checkForInstalled(set: Record<string, string>, script: () => Promise<string | null>): Promise<string | null> {
  const list = words(set.ADVERT_RELAYS ?? '');
  const mdns = set.ADVERT_MDNS === 'on';
  const operator = !!set.OPERATOR;
  const uplink = !!set.UPLINK_MBIT;
  if (!list.length && !mdns && !operator && !uplink) return null;
  const text = await script();
  if (uplink && text === null) return `UPLINK_MBIT: ${EXIT_SCRIPT} cannot be read, so whether it says the uplink is not known`;
  if (uplink && !scriptTakesUplink(text!)) return `UPLINK_MBIT: needs fips-exit ${UPLINK_SINCE} or newer, and the one installed does not read it: update fips-exit first`;
  if (operator && text === null) return `OPERATOR: ${EXIT_SCRIPT} cannot be read, so whether it names the organization is not known`;
  if (operator && !scriptTakesOperator(text!)) return `OPERATOR: needs fips-exit ${OPERATOR_SINCE} or newer, and the one installed does not read it: update fips-exit first`;
  if (mdns && text === null) return `ADVERT_MDNS: ${EXIT_SCRIPT} cannot be read, so whether it announces on the local network is not known`;
  if (mdns && !scriptTakesMdns(text!)) return `ADVERT_MDNS: needs fips-exit ${ADVERT_MDNS_SINCE} or newer, and the one installed does not read it: update fips-exit first`;
  if (!list.length) return null;
  if (text === null) return list.includes('default') ? `ADVERT_RELAYS: ${EXIT_SCRIPT} cannot be read, so whether it takes default is not known` : null;
  const { max, defaults } = scriptRelays(text);
  if (list.includes('default') && !defaults) return `ADVERT_RELAYS: default needs fips-exit ${ADVERT_DEFAULT_SINCE} or newer, and the one installed has no list of its own: update fips-exit first, or name the relays`;
  const all = new Set(list.flatMap((w) => (w === 'default' ? defaults ?? [] : [w])).flatMap((url) => { const r = relayOf(url); return 'relay' in r ? [r.relay] : []; }));
  if (max !== null && all.size > max) return `ADVERT_RELAYS: the fips-exit installed publishes to at most ${max} relays, and this is ${all.size}${list.includes('default') ? ` (default is ${defaults!.length} of them)` : ''}`;
  return null;
}

/**
 * The file with `set` applied, everything else as it was: a key set to '' loses its lines; otherwise its last line
 * is rewritten in place (its earlier ones, which fips-exit ignores, are dropped) or a line is appended.
 */
export function renderConfig(text: string, set: Record<string, string>): string {
  const lines = text === '' ? [] : text.replace(/\n$/, '').split('\n');
  for (const [key, value] of Object.entries(set)) {
    const at = lines.flatMap((l, i) => (lineKey(l) === key ? [i] : []));
    const keep = value === '' ? -1 : at.length ? at[at.length - 1] : -1;
    if (keep >= 0) lines[keep] = `${key}=${quoteValue(value)}`;
    for (const i of at.reverse()) if (i !== keep) lines.splice(i, 1);
    if (value !== '' && keep < 0) lines.push(`${key}=${quoteValue(value)}`);
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/** The units that read a changed key when they start, in the order the helper restarts them. */
export function readersOf(keys: string[]): Array<'fips-exit' | 'fips-exit-payd'> {
  const r = new Set(keys.flatMap((k) => SPEC.get(k)?.readers ?? []));
  return [...(r.has('exit') ? ['fips-exit' as const] : []), ...(r.has('payd') ? ['fips-exit-payd' as const] : [])];
}

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/** The settings file, read as the page and the helper's --base need it. */
export async function readConfig(path = EXIT_CONFIG): Promise<ExitConfig & { text: string }> {
  try {
    const b = await fs.promises.readFile(path);
    const text = b.toString('utf8'), values = parseConfig(text);
    return { path, base: sha256(b), text, values, other: Object.keys(values).filter((k) => !SPEC.has(k)) };
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return { path, base: 'none', text: '', values: {}, other: [], ...(err.code === 'ENOENT' ? {} : { error: err.message }) };
  }
}

/** The newest fips-exit release (server/github.ts: cached six hours, a minute after an error). */
export const latestRelease = releaseWatch(EXIT_RELEASE_REPO, 'fips-exit');

/** The 16 bytes of an IPv6 address, or null if `text` is not one. */
export function ipv6Bytes(text: string): Uint8Array | null {
  if (!net.isIPv6(text) || text.includes('%') || text.includes('.')) return null;
  const [head, tail] = text.split('::');
  const groups = (s: string | undefined) => (s ? s.split(':') : []);
  const left = groups(head), right = tail === undefined ? [] : groups(tail);
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const all = [...left, ...Array(fill).fill('0'), ...right];
  if (all.length !== 8) return null;
  const out = new Uint8Array(16);
  all.forEach((g, i) => { const v = parseInt(g, 16); out[i * 2] = v >> 8; out[i * 2 + 1] = v & 0xff; });
  return out;
}

/** A fips address (fd00::/8) in the form the tools print it, or null. */
export function fipsAddress(text: string): string | null {
  const b = ipv6Bytes(text.trim());
  return b && b[0] === 0xfd ? text.trim().toLowerCase() : null;
}

/** The inner IPv4 address of a fips address: 100.64.0.0/10 with the low 22 bits of address bytes 1..3. */
export function innerIpv4(address: Uint8Array): string {
  const bits = ((address[1] << 16) | (address[2] << 8) | address[3]) & 0x3fffff;
  const v = (0x64400000 | bits) >>> 0;
  return [v >>> 24, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff].join('.');
}

/**
 * The client list, as the daemon reads it: `<fips address> [name]` per line, `#` comments, lines that are not a
 * fips address skipped. A client whose inner address an earlier line has is listed but not served.
 */
export function parseClients(text: string): ExitClient[] {
  const out: ExitClient[] = [];
  const byInner = new Map<string, string>();
  for (const raw of text.split('\n')) {
    const fields = raw.split('#')[0].trim().split(/\s+/).filter(Boolean);
    if (!fields.length) continue;
    const bytes = ipv6Bytes(fields[0]);
    if (!bytes || bytes[0] !== 0xfd) continue;
    const address = fields[0].toLowerCase();
    if (out.some((c) => c.address === address)) continue;
    const inner = innerIpv4(bytes);
    const other = byInner.get(inner);
    if (other === undefined) byInner.set(inner, address);
    out.push({ address, inner, name: fields.slice(1).join(' '), served: other === undefined });
  }
  return out;
}

/** Whether the helper can install fips-exit here: Linux with systemd (its units), and not NixOS. */
const canInstallHere = () => PLATFORM.os === 'linux' && PLATFORM.serviceManager === 'systemd' && !fs.existsSync('/etc/NIXOS');

/** Whether fips-exit is on this node, and whether it could be installed: the page and its menu entry exist then. */
export function detect(): { installed: boolean; canInstall: boolean } {
  return { installed: PLATFORM.os === 'linux' && fs.existsSync(EXIT_SCRIPT) && fs.existsSync(EXIT_DAEMON), canInstall: canInstallHere() };
}

/** A unit's state; null when it is not installed, or (unless `unknown` is asked for) when that cannot be read. */
function unitState(unit: string = EXIT_UNITS.exit, unknown = false): Promise<ExitUnit | null> {
  const unread = unknown ? { active: 'unknown', enabled: 'unknown' } : null;
  if (PLATFORM.serviceManager !== 'systemd') return Promise.resolve(unread);
  return new Promise((resolve) => {
    execFile('systemctl', ['show', unit, '-p', 'ActiveState', '-p', 'UnitFileState', '-p', 'LoadState'], { timeout: 5000 }, (err, out) => {
      if (err) return resolve(unread);
      const kv = Object.fromEntries(out.split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
      resolve(kv.LoadState === 'not-found' ? null : { active: kv.ActiveState || 'unknown', enabled: kv.UnitFileState || 'unknown' });
    });
  });
}

/** Viewers get the settings' keys only: the file names payout addresses and mints, and a viewer may be on the mesh. */
export async function state(admin = false): Promise<ExitState> {
  const { installed, canInstall } = detect();
  const { text: _text, ...read } = await readConfig();
  const values = admin ? Object.fromEntries(Object.entries(read.values).filter(([k]) => SPEC.has(k))) : {};
  const config = { ...read, values };
  const none = { installed, unit: null, payd: null, advert: null, avahi: null, announced: false, operatorLeft: false, version: null, clients: [], clientsFile: EXIT_CLIENTS, config, canInstall, advertRun: null };
  if (!installed) return none;
  const [unit, payd, advert, avahi, version, kept] = await Promise.all([unitState(), unitState(EXIT_UNITS.payd), unitState(EXIT_UNITS.advert), unitState(AVAHI_UNIT, true), binaryVersion(EXIT_DAEMON), advertRun()]);
  const base = { ...none, unit, payd, advert, avahi, announced: fs.existsSync(AVAHI_FILE), operatorLeft: fs.existsSync(EXIT_OPERATOR), version, advertRun: kept.run, ...(kept.error ? { advertRunError: kept.error } : {}) };
  try {
    const text = await fs.promises.readFile(EXIT_CLIENTS, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return ''; throw e; });
    return { ...base, clients: parseClients(text) };
  } catch (e) {
    return { ...base, error: (e as Error).message };
  }
}

// ------------------------------------------------------------------------------------------- reports

/** What fips-exit's read commands say with --json (0.12.0 on), through the helper's exit-report (v21): each read
 * as another program's answer, whole or not at all, so that no sum is shown from half of what was said. */
export type ExitReportName = 'status' | 'accounts' | 'wallet' | 'orders' | 'packages';
export type Reported<T> = { ok: true; value: T } | { ok: false; error: string };
export interface ExitTraffic { packets: number; bytes: number }
export interface ExitStatusReport {
  daemon: boolean; table: boolean;
  tun: { device: string; fromClients: ExitTraffic; toClients: ExitTraffic } | null;
  clients: number; countsWanted: boolean; counting: boolean;
  /** What each client moved, where the daemon counts (CLIENT_COUNTS=on): from it, and to it, in bytes. */
  counts: { address: string; name: string | null; fromClient: number; toClient: number }[] | null;
  access: string;
  paid: { accounts: number | null; port: number | null; answering: boolean; page: string | null; why: string | null } | null;
}
export interface ExitMint { url: string; state: string; holds: number; underWay: number; sold: number; paidOut: number; invoices: boolean | null; chain: boolean | null; full: boolean }
export interface ExitWalletReport { mints: ExitMint[]; cap: number | null; sweepTo: string | null; sweepAbove: number | null }
export interface ExitOrder { order: string; state: string; created: number; buyer: string; offer: string; sat: number; paidSat: number; feeSat: number; package: string | null; mint: string; method: string }
export interface ExitPackage { package: string; standing: string; granted: number; usedIn: number; usedOut: number; until: number | null; members: string[]; label: string }
export interface ExitAccount { account: string; granted: number; usedIn: number; usedOut: number; until: number | null }
/** A list as the helper passes it on: the first 500 at most (packages newest first), and how many there were. */
export interface ExitOrders { orders: ExitOrder[]; total: number }
export interface ExitPackages { packages: ExitPackage[]; total: number }
export interface ExitAccounts { accounts: ExitAccount[]; total: number }
export interface ExitReport {
  status?: Reported<ExitStatusReport>; accounts?: Reported<ExitAccounts>; wallet?: Reported<ExitWalletReport>;
  orders?: Reported<ExitOrders>; packages?: Reported<ExitPackages>;
}

/** Not as fips-exit says it: the whole report is refused. */
class Unread extends Error {}
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Unread(); return v as Obj; };
const arr = (v: unknown, most = 2000): unknown[] => { if (!Array.isArray(v) || v.length > most) throw new Unread(); return v; };
/** A sum: bytes, sat or a count. A grant can be far above 2^53 (time sold as bytes too many to use up). */
const n = (v: unknown): number => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Unread(); return v; };
const nOrNull = (v: unknown): number | null => (v === null ? null : n(v));
const bool = (v: unknown): boolean => { if (typeof v !== 'boolean') throw new Unread(); return v; };
const boolOrNull = (v: unknown): boolean | null => (v === null ? null : bool(v));
const str = (v: unknown, most = 300): string => { const s = text(v, most); if (s === null) throw new Unread(); return s; };
const strOrNull = (v: unknown, most = 300): string | null => (v === null || v === undefined ? null : str(v, most));
const traffic = (v: unknown): ExitTraffic => { const o = obj(v); return { packets: n(o.packets), bytes: n(o.bytes) }; };
/** How many there were, as the helper says it beside a list it cut: at least as many as it passed on. */
const total = (v: unknown, list: unknown[]): number => { if (v === undefined) return list.length; const t = n(v); if (!Number.isInteger(t) || t < list.length) throw new Unread(); return t; };

const REPORT_PARSERS: { [K in ExitReportName]: (v: unknown, count: unknown) => NonNullable<ExitReport[K]> extends Reported<infer T> ? T : never } = {
  status: (v) => {
    const o = obj(v);
    const tun = o.tun === null ? null : (() => { const x = obj(o.tun); return { device: str(x.device, 16), fromClients: traffic(x.from_clients), toClients: traffic(x.to_clients) }; })();
    const counts = o.counts === null ? null : arr(o.counts).map((c) => { const x = obj(c); return { address: str(x.address, 45), name: strOrNull(x.name, 40), fromClient: n(x.from_client), toClient: n(x.to_client) }; });
    const paid = o.paid === null ? null : (() => { const x = obj(o.paid); return { accounts: nOrNull(x.accounts), port: nOrNull(x.port), answering: bool(x.answering), page: strOrNull(x.page, 200), why: strOrNull(x.why) }; })();
    return { daemon: bool(o.daemon), table: bool(o.table), tun, clients: n(o.clients), countsWanted: bool(o.counts_wanted), counting: bool(o.counting), counts, access: str(o.access, 20), paid };
  },
  accounts: (v, count) => { const list = arr(obj(v).accounts); return { accounts: list.map((a) => { const x = obj(a); return { account: str(x.account, 64), granted: n(x.granted), usedIn: n(x.used_in), usedOut: n(x.used_out), until: nOrNull(x.until) }; }), total: total(count, list) }; },
  wallet: (v) => {
    const o = obj(v);
    const mints = arr(o.mints, 64).map((m) => { const x = obj(m); return { url: str(x.url, 256), state: str(x.state, 16), holds: n(x.holds), underWay: n(x.under_way), sold: n(x.sold), paidOut: n(x.paid_out), invoices: boolOrNull(x.invoices), chain: boolOrNull(x.chain), full: bool(x.full) }; });
    return { mints, cap: nOrNull(o.cap), sweepTo: strOrNull(o.sweep_to, 2048), sweepAbove: nOrNull(o.sweep_above) };
  },
  orders: (v, count) => { const list = arr(obj(v).orders); return { orders: list.map((r) => { const x = obj(r); return { order: str(x.order, 64), state: str(x.state, 16), created: n(x.created), buyer: str(x.buyer, 128), offer: str(x.offer, 64), sat: n(x.sat), paidSat: n(x.paid_sat), feeSat: n(x.fee_sat), package: strOrNull(x.package, 64), mint: str(x.mint, 256), method: str(x.method, 16) }; }), total: total(count, list) }; },
  packages: (v, count) => { const list = arr(obj(v).packages); return { packages: list.map((r) => { const x = obj(r); return { package: str(x.package, 64), standing: str(x.standing, 16), granted: n(x.granted), usedIn: n(x.used_in), usedOut: n(x.used_out), until: nOrNull(x.until), members: arr(x.members, 256).map((m) => str(m, 128)), label: str(x.label, 200) }; }), total: total(count, list) }; },
};
export const EXIT_REPORT_NAMES = Object.keys(REPORT_PARSERS) as ExitReportName[];

/** The helper's exit-report answer, each report read whole or said to be unreadable; names not asked are left out. */
export function parseExitReport(answer: unknown, asked: ExitReportName[]): ExitReport {
  const reports = (answer && typeof answer === 'object' && !Array.isArray(answer) ? (answer as Obj).reports : null) as Obj | null;
  const out: ExitReport = {};
  for (const name of asked) {
    const r = reports && typeof reports === 'object' ? reports[name] as Obj | undefined : undefined;
    let one: Reported<unknown>;
    if (!r || typeof r !== 'object') one = { ok: false, error: 'the helper said nothing of it' };
    else if (r.ok !== true) one = { ok: false, error: text(r.error) ?? 'it failed' };
    else {
      try { one = { ok: true, value: REPORT_PARSERS[name](r.value, r.total) }; }
      catch (e) { if (!(e instanceof Unread)) throw e; one = { ok: false, error: `fips-exit ${name} --json said something fips-ui does not read` }; }
    }
    (out as Record<string, Reported<unknown>>)[name] = one;
  }
  return out;
}
