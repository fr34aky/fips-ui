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
/** The operator's signed event, kept by `fips-exit operator` (0644, root's): who runs this exit, for its adverts. */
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
  /** `fips-exitd --version`; null for a daemon built before it had one (or none at all). */
  version: string | null;
  clients: ExitClient[];
  clientsFile: string;
  config: ExitConfig;
  /** Whether the helper can install fips-exit here: Linux with systemd (its units), and not NixOS. */
  canInstall: boolean;
  /** Who signed that they run this exit, as `fips-exit operator` kept it; null when nobody is named. */
  operator: ExitOperator | null;
  /** Why the operator's file could not be read, if it could not. */
  operatorError?: string;
  /** Whether the fips-exit installed has `fips-exit operator` (from {@link OPERATOR_SINCE} on); asked for admins only. */
  takesOperator: boolean;
  /** Why the list could not be read, if it could not. */
  error?: string;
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

// ------------------------------------------------------------------------------------------- operator
// Who runs the exit (fips-exit's docs/web-of-trust.md, phase 1): the operator signs, with their own Nostr key and
// their own signer, an event that says they run this exit until a date; `fips-exit operator` prints it and takes it
// back signed, checks it as a client will, and keeps it in /etc/fips-exit/operator.json. Each advert then carries
// their key, the dates and their signature. The page shows what is kept and drives the two steps through the
// helper; the operator's secret key never comes here.

/** The first fips-exit with `fips-exit operator`. */
export const OPERATOR_SINCE = '0.8.0';
/** Whether the fips-exit script has `fips-exit operator` (0.8.0 on): no older one names OPERATOR_D_TAG. */
export const scriptTakesOperator = (script: string): boolean => /\bOPERATOR_D_TAG\b/.test(script);
/** As fips-exit's script: from 30 days before the event runs out, each advert says to sign again; one that runs out
 * before an advert made now would (an advert holds three hours) names nobody. */
export const OPERATOR_WARN_SECS = 30 * 86400;
const ADVERT_TTL_SECS = 3 * 3600;
/** As fips-exit's MAX_OPERATOR and MAX_SKEW: an event holds for 366 days at most, and is not signed ahead of the clock. */
const OPERATOR_MAX_SECS = 366 * 86400;
const MAX_SKEW_SECS = 600;
const OPERATOR_KIND = 30078;
const OPERATOR_D_TAG = 'fips-exit-operator';
/** At most what is read of the file, and what the helper takes back: as fips-exit's OPERATOR_MAX_BYTES. */
export const OPERATOR_MAX_BYTES = 64 * 1024;

export interface ExitOperator {
  /** The operator's npub (NIP-19), from the event's pubkey. */
  npub: string;
  /** Unix seconds until which they say they run it: the event's NIP-40 expiration. */
  until: number;
  /** ok; soon: within 30 days, sign again; over: it runs out before an advert made now would, so none names them.
   * An event the adverts cannot carry at all (another exit's, altered, dates out of bounds) is no operator, and
   * `operatorError` says why. */
  standing: 'ok' | 'soon' | 'over';
}

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function polymod(values: number[]): number {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = (((chk & 0x1ffffff) << 5) ^ v) >>> 0;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk = (chk ^ gen[i]) >>> 0;
  }
  return chk;
}

/** The npub (NIP-19, bech32) of a key given as 64 hex digits. */
export function npubOf(hex: string): string {
  const values: number[] = [];
  let acc = 0, bits = 0;
  for (let i = 0; i < hex.length; i += 2) {
    acc = ((acc << 8) | parseInt(hex.slice(i, i + 2), 16)) & 0xfff;
    bits += 8;
    while (bits >= 5) { bits -= 5; values.push((acc >>> bits) & 31); }
  }
  if (bits) values.push((acc << (5 - bits)) & 31);
  const hrp = [...'npub'].map((c) => c.charCodeAt(0));
  const check = polymod([...hrp.map((c) => c >>> 5), 0, ...hrp.map((c) => c & 31), ...values, 0, 0, 0, 0, 0, 0]) ^ 1;
  for (let i = 0; i < 6; i++) values.push((check >>> (5 * (5 - i))) & 31);
  return 'npub1' + values.map((v) => BECH32[v]).join('');
}

const isHex = (v: unknown, digits: number): v is string => typeof v === 'string' && v.length === digits && /^[0-9a-f]+$/.test(v);

/**
 * Who the kept event names, checked as fips-exit's `operator_of` checks it before an advert carries it: the event
 * `fips-exit operator` prints, for this exit (`exitNpub`, fips's own npub, which is the exit's key), its id the hash
 * of what it says, and dates in bounds. All but the signature, which node:crypto cannot check (BIP-340): fips-exit
 * checked it when it took the event back, and only root writes the file. With `exitNpub` unknown (fips not
 * answering), whose exit it names is not checked. A reason when the adverts name nobody for it.
 */
export function readOperator(text: string, now: number, exitNpub?: string): { operator: ExitOperator } | { reason: string } {
  let event: unknown;
  try { event = JSON.parse(text); } catch { return { reason: 'not JSON' }; }
  if (!event || typeof event !== 'object' || Array.isArray(event)) return { reason: 'not a Nostr event (a JSON object)' };
  const { kind, content, tags, pubkey, created_at: createdAt, id, sig } = event as Record<string, unknown>;
  const same = (tag: unknown, words: string[]) => Array.isArray(tag) && tag.length === words.length && tag.every((w, i) => w === words[i]);
  if (kind !== OPERATOR_KIND || content !== '' || !Array.isArray(tags) || tags.length !== 3 || !same(tags[0], ['d', OPERATOR_D_TAG])
    || !Array.isArray(tags[1]) || tags[1].length !== 2 || tags[1][0] !== 'p' || !isHex(tags[1][1], 64)
    || !Array.isArray(tags[2]) || tags[2].length !== 2 || tags[2][0] !== 'expiration' || typeof tags[2][1] !== 'string' || !/^[1-9][0-9]{0,15}$/.test(tags[2][1])) {
    return { reason: 'not the event `fips-exit operator` prints: its kind, tags or content differ' };
  }
  const exit = tags[1][1] as string, expiration = tags[2][1] as string;
  if (exitNpub && npubOf(exit) !== exitNpub) return { reason: 'signed for another exit, not this one (its p tag names another key: was this node given a new identity?)' };
  if (!isHex(pubkey, 64) || !isHex(sig, 128) || !isHex(id, 64) || typeof createdAt !== 'number' || !Number.isSafeInteger(createdAt) || createdAt < 0) {
    return { reason: 'not signed: no pubkey, id or sig in lower-case hex, or no created_at' };
  }
  if (pubkey === exit) return { reason: "signed with this exit's own key: the operator signs with theirs" };
  const signed = `[0,"${pubkey}",${createdAt},${OPERATOR_KIND},[["d","${OPERATOR_D_TAG}"],["p","${exit}"],["expiration","${expiration}"]],""]`;
  if (createHash('sha256').update(signed).digest('hex') !== id) return { reason: 'its id is not the hash of what it says' };
  const until = Number(expiration);
  if (until <= createdAt) return { reason: 'it ends before it was signed' };
  if (createdAt > now + MAX_SKEW_SECS) return { reason: 'it was signed ahead of this clock' };
  if (until - createdAt > OPERATOR_MAX_SECS) return { reason: 'it holds for longer than 366 days' };
  const standing = until < now + ADVERT_TTL_SECS ? 'over' : until - now <= OPERATOR_WARN_SECS ? 'soon' : 'ok';
  return { operator: { npub: npubOf(pubkey), until, standing } };
}

/** The operator's file: who it names, or why the adverts name nobody; nobody and nothing to say when there is none.
 * `exitNpub` is asked only when there is a file. */
async function operatorKept(now: number, exitNpub: () => Promise<string | undefined>): Promise<{ operator: ExitOperator | null; operatorError?: string }> {
  let text: string;
  try {
    const handle = await fs.promises.open(EXIT_OPERATOR, 'r');
    try {
      const { size } = await handle.stat();
      if (size > OPERATOR_MAX_BYTES) return { operator: null, operatorError: `${EXIT_OPERATOR} is larger than one event: the adverts name nobody until it is signed again` };
      text = (await handle.readFile()).subarray(0, OPERATOR_MAX_BYTES).toString('utf8');
    } finally { await handle.close(); }
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return err.code === 'ENOENT' ? { operator: null } : { operator: null, operatorError: `${EXIT_OPERATOR}: ${err.message}` };
  }
  const read = readOperator(text, now, await exitNpub().catch(() => undefined));
  return 'operator' in read ? read : { operator: null, operatorError: `${EXIT_OPERATOR}: ${read.reason}: the adverts name nobody until it is signed again` };
}

// Whether the installed script has `fips-exit operator`, kept while the script is the same file (mtime and size): the
// state is polled, and the script is over 100 KiB.
let takesOperatorSeen: { key: string; takes: boolean } | null = null;
async function installedTakesOperator(): Promise<boolean> {
  const st = await fs.promises.stat(EXIT_SCRIPT).catch(() => null);
  if (!st) return false;
  const key = `${st.mtimeMs}:${st.size}:${st.ino}`;
  if (takesOperatorSeen?.key !== key) {
    const script = await readExitScript();
    takesOperatorSeen = { key, takes: script !== null && scriptTakesOperator(script) };
  }
  return takesOperatorSeen.takes;
}

/**
 * Why ADVERT_RELAYS or ADVERT_MDNS in `set` is more than the fips-exit installed does, or null. The script reads the
 * keys at every advert, so the script is asked (`script`, called only when ADVERT_RELAYS is set or ADVERT_MDNS is
 * on): whether it reads ADVERT_MDNS at all (0.7.0 on; an older one ignores it, and with no relays has no advert),
 * whether it has a list for `default` (0.3.0 on; an older one takes the word for a relay), and how many relays it
 * takes, counted as it counts them: `default` expanded, each relay once.
 */
export async function checkForInstalled(set: Record<string, string>, script: () => Promise<string | null>): Promise<string | null> {
  const list = words(set.ADVERT_RELAYS ?? '');
  const mdns = set.ADVERT_MDNS === 'on';
  if (!list.length && !mdns) return null;
  const text = await script();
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

/** Viewers get the settings' keys only: the file names payout addresses and mints, and a viewer may be on the mesh.
 * `exitNpub` is fips's own npub, the exit's key, to check the operator's event against. */
export async function state(admin = false, exitNpub: () => Promise<string | undefined> = async () => undefined): Promise<ExitState> {
  const { installed, canInstall } = detect();
  const { text: _text, ...read } = await readConfig();
  const values = admin ? Object.fromEntries(Object.entries(read.values).filter(([k]) => SPEC.has(k))) : {};
  const config = { ...read, values };
  const none = { installed, unit: null, payd: null, advert: null, avahi: null, announced: false, version: null, clients: [], clientsFile: EXIT_CLIENTS, config, canInstall, operator: null, takesOperator: false };
  if (!installed) return none;
  const [unit, payd, advert, avahi, version, kept, takesOperator] = await Promise.all([unitState(), unitState(EXIT_UNITS.payd), unitState(EXIT_UNITS.advert), unitState(AVAHI_UNIT, true), binaryVersion(EXIT_DAEMON), operatorKept(Math.floor(Date.now() / 1000), exitNpub), admin ? installedTakesOperator() : false]);
  const base = { ...none, unit, payd, advert, avahi, announced: fs.existsSync(AVAHI_FILE), version, ...kept, takesOperator };
  try {
    const text = await fs.promises.readFile(EXIT_CLIENTS, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return ''; throw e; });
    return { ...base, clients: parseClients(text) };
  } catch (e) {
    return { ...base, error: (e as Error).message };
  }
}
