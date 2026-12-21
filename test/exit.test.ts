import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { ipv6Bytes, fipsAddress, innerIpv4, parseClients, EXIT_NAME_RE, EXIT_SETTINGS, checkForInstalled, checkSetting, advertRun, parseAdvertRun, scriptRelays, scriptTakesMdns, scriptTakesOperator, scriptTakesUplink, parseConfig, quoteValue, readConfig, readersOf, renderConfig } from '../server/exit.ts';

const inner = (a: string) => innerIpv4(ipv6Bytes(a)!);

test('the inner address follows the formula fips-exit and fips2go share', () => {
  // The vectors of fips-exit's daemon test, fips2go's shim and its exit container.
  assert.equal(inner('fdab:cdef::'), '100.107.205.239');
  assert.equal(inner('fdff:ffff::'), '100.127.255.255');
  assert.equal(inner('fd00::'), '100.64.0.0');
  assert.equal(inner('fd11:2233:4455:6677::1'), '100.81.34.51');
  assert.equal(inner('fd99:8877:6655:4433::2'), '100.89.136.119');
});

test('an IPv6 address is expanded, and anything else is not one', () => {
  assert.deepEqual([...ipv6Bytes('fd11:2233:4455:6677:8899:aabb:ccdd:eeff')!], [0xfd, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
  assert.deepEqual([...ipv6Bytes('fd00::1')!].slice(-2), [0, 1]);
  assert.deepEqual([...ipv6Bytes('::')!], Array(16).fill(0));
  for (const bad of ['', 'fd00', 'fd00:::1', '1.2.3.4', 'fe80::1%eth0', '::ffff:1.2.3.4', 'fd00::g', 'npub1xyz']) assert.equal(ipv6Bytes(bad), null, bad);
});

test('only an fd address is a client', () => {
  assert.equal(fipsAddress(' FD11:2233::1 '), 'fd11:2233::1');
  assert.equal(fipsAddress('2001:db8::1'), null);
  assert.equal(fipsAddress('fc00::1'), null);
});

test('the client list is read as the daemon reads it', () => {
  const list = parseClients([
    '# fips-exit clients: <fips address> [name]. Edit with fips-exit add/remove.',
    'fd11:2233:4455:6677::1 alice-phone',
    '',
    'fd99:8877:6655:4433::2   bob # his laptop',
    'not-an-address x',
    '2001:db8::1 outsider',
    'fd11:2233:4455:6677::1 alice again',
  ].join('\n'));
  assert.deepEqual(list, [
    { address: 'fd11:2233:4455:6677::1', inner: '100.81.34.51', name: 'alice-phone', served: true },
    { address: 'fd99:8877:6655:4433::2', inner: '100.89.136.119', name: 'bob', served: true },
  ]);
  assert.deepEqual(parseClients(''), []);
});

test('a second client with the same inner address is listed as not served', () => {
  // 22 bits: these two differ only above them. The first keeps the address, as in the daemon.
  const list = parseClients('fd11:2233::1 first\nfd51:2233::2 second\n');
  assert.equal(list[0].inner, list[1].inner);
  assert.deepEqual(list.map((c) => c.served), [true, false]);
});

test('a client name is one plain word', () => {
  for (const ok of ['alice-phone', 'pixel9', 'a', 'Home.NAS_2']) assert.ok(EXIT_NAME_RE.test(ok), ok);
  for (const bad of ['', '-rf', 'two words', 'x'.repeat(41), 'a;b', 'a\nb', '$(id)', '../x']) assert.ok(!EXIT_NAME_RE.test(bad), bad);
});

test('the settings are read as fips-exit reads them', () => {
  const c = parseConfig([
    '# a comment = not a key',
    'WAN=eth0',
    'ADVERT_NAME="An exit # with a hash"',
    "ADVERT_ABOUT='single quoted'",
    'ACCESS=paid # sells',
    '  MESH_IF = fips1  ',
    'WAN=eth1',
    'NOT A LINE',
  ].join('\n'));
  assert.deepEqual(c, { WAN: 'eth1', ADVERT_NAME: 'An exit # with a hash', ADVERT_ABOUT: 'single quoted', ACCESS: 'paid', MESH_IF: 'fips1' });
});

test('a change rewrites only its own line, and everything else stays', () => {
  const text = '# hand-written\nWAN=eth0\nFIPS_KEY=/etc/fips/other.key\nWAN=eth1 # the later one wins\nACCESS=paid\n';
  assert.equal(renderConfig(text, { WAN: 'enp3s0' }), '# hand-written\nFIPS_KEY=/etc/fips/other.key\nWAN=enp3s0\nACCESS=paid\n');
  assert.equal(renderConfig(text, { ACCESS: '' }), '# hand-written\nWAN=eth0\nFIPS_KEY=/etc/fips/other.key\nWAN=eth1 # the later one wins\n');
  assert.equal(renderConfig(text, { ADVERT_NAME: 'my exit' }), text + 'ADVERT_NAME="my exit"\n');
  assert.equal(renderConfig('', { COUNTRY: 'CH' }), 'COUNTRY=CH\n');
  assert.equal(renderConfig('A=1', {}), 'A=1\n');
  // What is written reads back as what was set.
  const set = { ADVERT_ABOUT: "Zurich, 1 Gbit/s; it's fast", MINTS: 'https://a.example https://b.example', WAN: 'eth0' };
  const back = parseConfig(renderConfig(text, set));
  for (const [k, v] of Object.entries(set)) assert.equal(back[k], v, k);
  assert.equal(quoteValue('wss://nos.lol'), 'wss://nos.lol');
  assert.equal(quoteValue('a b'), '"a b"');
});

test('values are checked before the helper sees them', () => {
  for (const [k, v] of [['WAN', 'eth0'], ['ACCESS', 'paid'], ['CLIENT_COUNTS', 'on'], ['BLOCK_CIDRS', '192.0.2.0/24, 2001:db8::/32 10.1.2.3'], ['DNS_UPSTREAMS', 'off'], ['DNS_UPSTREAMS', '9.9.9.9 2620:fe::fe'],
    ['PRICE_MSAT_PER_GB', '2000000'], ['PACKAGES', '1gb:1GB:1500:30 10gb:10GB:12000:90'], ['MINTS', 'https://mint.example.org'], ['PAY_PORT', '5170'], ['COUNTRY', 'CH'],
    ['ADVERT_RELAYS', 'wss://relay.damus.io wss://nos.lol'], ['ADVERT_NAME', "Andre's exit"], ['SWEEP_TO', 'me@wallet.example'], ['WAN', '']]) assert.equal(checkSetting(k, v), null, `${k}=${v}`);
  for (const [k, v] of [['FIPS_KEY', '/etc/shadow'], ['LD_PRELOAD', '/tmp/x.so'], ['TUN', 'exit0'], ['ADVERT_NAME', 'a"b'], ['ADVERT_NAME', 'a$(id)'], ['ADVERT_ABOUT', 'two\nlines'], ['ADVERT_ABOUT', 'back\\slash'],
    ['ACCESS', 'open'], ['CLIENT_COUNTS', 'yes'], ['WAN', 'eth 0'], ['WAN', 'a-very-long-interface'], ['BLOCK_CIDRS', '10.0.0.0/33'], ['BLOCK_CIDRS', 'lan'], ['DNS_UPSTREAMS', 'dns.example'],
    ['PRICE_MSAT_PER_GB', '0'], ['PAY_PORT', '80'], ['PACKAGES', '1gb'], ['MINTS', 'ftp://m.example'], ['MINTS', 'https://a https://b https://c https://d https://e'], ['COUNTRY', 'ch'],
    ['ADVERT_RELAYS', 'https://relay.example'], ['ADVERT_NAME', 'x'.repeat(41)], ['SWEEP_TO', 'two words']]) assert.notEqual(checkSetting(k, v), null, `${k}=${v}`);
});

const MESH_RELAY = 'ws://npub1lx2m36mtzpvae7caw6tphqzhuyufg82y63p8lvd8n6nvkdkw0thq08hdpz.fips';
// The lines of fips-exit 0.3.0's script that say what ADVERT_RELAYS takes, and of 0.2.0's (no list of its own).
const SCRIPT_030 = `MAX_PACKAGES = 8
MAX_RELAYS = 12
# Where an advert goes when ADVERT_RELAYS says \`default\`, and what
DEFAULT_RELAYS = [
    "${MESH_RELAY}",
    "wss://nos.lol",
    "wss://offchain.pub",
    "wss://relay.snort.social",
    "wss://relay.nostr.net",
    "wss://nostr.bitcoiner.social",
    "wss://relay.primal.net",
]
MAX_LIFETIME = 31 * 86400
`;
const SCRIPT_020 = 'MAX_PACKAGES = 8\nMAX_RELAYS = 8\nMAX_LIFETIME = 31 * 86400\n';
const own = (n: number) => Array.from({ length: n }, (_, i) => `wss://r${i}.example`);

test('the advert\'s relays are checked as fips-exit\'s parse_relay checks them', () => {
  for (const v of ['default', `default ${MESH_RELAY}`, 'wss://relay.example, default', 'ws://relay.example:8080/nostr', own(12).join(' '),
    // the same relay twice counts once, as fips-exit counts it
    [...own(12), 'wss://R0.example:443/'].join(' ')]) assert.equal(checkSetting('ADVERT_RELAYS', v), null, v);
  for (const v of ['Default', 'defaults', 'default:', own(13).join(' '), MESH_RELAY.replace('ws://', 'wss://'), 'ws://npub1short.fips',
    'wss://bad_host.example', 'wss://a..example', 'wss://a.example:70000', 'WSS://relay.example', 'https://relay.example']) assert.notEqual(checkSetting('ADVERT_RELAYS', v), null, v);
});

test('the script installed says what default stands for and how many relays it takes', async () => {
  assert.deepEqual(scriptRelays(SCRIPT_030), { max: 12, defaults: [MESH_RELAY, 'wss://nos.lol', 'wss://offchain.pub', 'wss://relay.snort.social', 'wss://relay.nostr.net', 'wss://nostr.bitcoiner.social', 'wss://relay.primal.net'] });
  assert.deepEqual(scriptRelays(SCRIPT_020), { max: 8, defaults: null });
  const check = (v: string, script: string | null) => checkForInstalled({ ADVERT_RELAYS: v }, () => Promise.resolve(script));
  // 0.3.0: default is seven of the twelve; a relay of the list named again is the same relay.
  for (const v of ['default', `default ${own(5).join(' ')}`, `default ${own(5).join(' ')} wss://nos.lol ${MESH_RELAY}`, own(12).join(' ')]) assert.equal(await check(v, SCRIPT_030), null, v);
  assert.match((await check(`default ${own(6).join(' ')}`, SCRIPT_030))!, /at most 12 relays, and this is 13 \(default is 7 of them\)/);
  // 0.2.0: no default, and eight relays.
  assert.match((await check('default', SCRIPT_020))!, /default needs fips-exit 0\.3\.0 or newer/);
  assert.equal(await check(own(8).join(' '), SCRIPT_020), null);
  assert.match((await check(own(9).join(' '), SCRIPT_020))!, /at most 8 relays, and this is 9$/);
  // A script that cannot be read: default is not taken on trust; named relays have had their own check.
  assert.match((await check('default', null))!, /cannot be read/);
  assert.equal(await check(own(3).join(' '), null), null);
  // Nothing else, and no relay list at all, reads the script.
  let reads = 0;
  for (const set of [{ ADVERT_RELAYS: '' }, { ADVERT_NAME: 'default' }, { WAN: 'eth0' }, { ADVERT_MDNS: 'off' }, { ADVERT_MDNS: '' }]) assert.equal(await checkForInstalled(set, () => { reads++; return Promise.resolve(SCRIPT_020); }), null);
  assert.equal(reads, 0);
});

// What fips-exit 0.7.0's script reads the key with; no script before it names ADVERT_MDNS.
const SCRIPT_070 = `${SCRIPT_030}    lan = config.get("ADVERT_MDNS", "off").lower()\n`;

test('the advert on the local network is on or off, and only a script that reads it is told so', async () => {
  for (const v of ['on', 'off', '']) assert.equal(checkSetting('ADVERT_MDNS', v), null, v);
  for (const v of ['On', 'yes', '1', 'true', 'on off']) assert.notEqual(checkSetting('ADVERT_MDNS', v), null, v);
  assert.deepEqual(readersOf(['ADVERT_MDNS']), [], 'read at each advert, by the script: nothing to restart');
  assert.equal(scriptTakesMdns(SCRIPT_070), true);
  assert.equal(scriptTakesMdns(SCRIPT_030), false);
  const check = (set: Record<string, string>, script: string | null) => checkForInstalled(set, () => Promise.resolve(script));
  // 0.7.0: alone, with no relays, or beside default.
  assert.equal(await check({ ADVERT_MDNS: 'on' }, SCRIPT_070), null);
  assert.equal(await check({ ADVERT_MDNS: 'on', ADVERT_RELAYS: '' }, SCRIPT_070), null);
  assert.equal(await check({ ADVERT_MDNS: 'on', ADVERT_RELAYS: 'default' }, SCRIPT_070), null);
  // Before 0.7.0 the key is ignored, and with no relays there is no advert at all: refused, not saved to do nothing.
  assert.match((await check({ ADVERT_MDNS: 'on' }, SCRIPT_030))!, /^ADVERT_MDNS: needs fips-exit 0\.7\.0 or newer/);
  assert.match((await check({ ADVERT_MDNS: 'on', ADVERT_RELAYS: 'default' }, SCRIPT_030))!, /^ADVERT_MDNS: needs fips-exit 0\.7\.0/);
  assert.match((await check({ ADVERT_MDNS: 'on' }, null))!, /^ADVERT_MDNS: .* cannot be read/);
  // Turned off, it is taken back by any script that ever announced: nothing to ask.
  assert.equal(await check({ ADVERT_MDNS: 'off' }, SCRIPT_020), null);
  // The relays are still counted beside it.
  assert.match((await check({ ADVERT_MDNS: 'on', ADVERT_RELAYS: `default ${own(6).join(' ')}` }, SCRIPT_070))!, /at most 12 relays, and this is 13/);
});

// What fips-exit 0.11.0's script names its list by; 0.8.0 had an operator of its own, and no list.
const SCRIPT_0110 = `${SCRIPT_070}OPERATOR_LIST_D = "fips-exit-operator-list"\n    operator = config.get("OPERATOR", "")\n`;
const SCRIPT_080 = `${SCRIPT_070}OPERATOR = "/etc/fips-exit/operator.json"\n`;
const ORG = 'npub1lx2m36mtzpvae7caw6tphqzhuyufg82y63p8lvd8n6nvkdkw0thq08hdpz';

test('the organization running the exit is an npub, and only a script with its list is told it', async () => {
  assert.equal(checkSetting('OPERATOR', ORG), null);
  assert.equal(checkSetting('OPERATOR', ''), null, 'empty: run by nobody');
  for (const v of ['npub1short', ORG.replace('npub', 'nsec'), `${ORG} ${ORG}`, ORG.toUpperCase(), `${ORG}b`]) assert.notEqual(checkSetting('OPERATOR', v), null, v);
  assert.deepEqual(readersOf(['OPERATOR']), [], 'read at each advert, by the script: nothing to restart');
  assert.equal(scriptTakesOperator(SCRIPT_0110), true);
  assert.equal(scriptTakesOperator(SCRIPT_080), false, '0.8.0 named its own operator, from a file');
  assert.equal(scriptTakesOperator(SCRIPT_070), false);
  const check = (set: Record<string, string>, script: string | null) => checkForInstalled(set, () => Promise.resolve(script));
  assert.equal(await check({ OPERATOR: ORG }, SCRIPT_0110), null);
  assert.match((await check({ OPERATOR: ORG }, SCRIPT_080))!, /^OPERATOR: needs fips-exit 0\.11\.0 or newer/);
  assert.match((await check({ OPERATOR: ORG, ADVERT_RELAYS: 'default' }, SCRIPT_070))!, /^OPERATOR: needs fips-exit 0\.11\.0/);
  assert.match((await check({ OPERATOR: ORG }, null))!, /^OPERATOR: .* cannot be read/);
  // Emptied, any script is fine: one that never read it names nobody anyway.
  let reads = 0;
  assert.equal(await checkForInstalled({ OPERATOR: '' }, () => { reads++; return Promise.resolve(SCRIPT_020); }), null);
  assert.equal(reads, 0);
});

// What fips-exit 0.17.0's script bounds the uplink by; 0.11.0 has no such setting.
const SCRIPT_0170 = `${SCRIPT_0110}MAX_UPLINK_MBIT = 100_000\n        uplink = config.get("UPLINK_MBIT", "").strip() or None\n`;

test('the uplink is a whole number of Mbit/s, and only a script that says it is told it', async () => {
  for (const v of ['1', '100', '100000']) assert.equal(checkSetting('UPLINK_MBIT', v), null, v);
  assert.equal(checkSetting('UPLINK_MBIT', ''), null, 'empty: not said');
  for (const v of ['0', '0100', '100001', '1000000', '+100', '1e3', '100 Mbit', '1.5', '-1']) assert.notEqual(checkSetting('UPLINK_MBIT', v), null, v);
  assert.deepEqual(readersOf(['UPLINK_MBIT']), [], 'read at each advert, by the script: nothing to restart');
  assert.equal(scriptTakesUplink(SCRIPT_0170), true);
  assert.equal(scriptTakesUplink(SCRIPT_0110), false);
  const check = (set: Record<string, string>, script: string | null) => checkForInstalled(set, () => Promise.resolve(script));
  assert.equal(await check({ UPLINK_MBIT: '100' }, SCRIPT_0170), null);
  assert.match((await check({ UPLINK_MBIT: '100' }, SCRIPT_0110))!, /^UPLINK_MBIT: needs fips-exit 0\.17\.0 or newer/);
  assert.match((await check({ UPLINK_MBIT: '100', OPERATOR: ORG }, SCRIPT_0110))!, /^UPLINK_MBIT: needs fips-exit 0\.17\.0/);
  assert.match((await check({ UPLINK_MBIT: '100' }, null))!, /^UPLINK_MBIT: .* cannot be read/);
  let reads = 0;
  assert.equal(await checkForInstalled({ UPLINK_MBIT: '' }, () => { reads++; return Promise.resolve(SCRIPT_020); }), null);
  assert.equal(reads, 0, 'emptied: nothing to ask');
});

/** The helper's own check of a new settings file, run as it runs it: exit 0 to install, 3 with the reasons. */
function helperCheck(lines: string[]): { status: number | null; out: string } {
  const helper = fs.readFileSync(new URL('../scripts/fips-ui-helper', import.meta.url), 'utf8');
  const py = /^read -r -d '' EXIT_CONFIG_PY <<'PY' \|\| true\n([\s\S]*?)\nPY$/m.exec(helper)![1];
  const keys = /^EXIT_KEYS='([A-Z0-9_ ]+)'$/m.exec(helper)![1];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fips-ui-helper-'));
  try {
    fs.writeFileSync(`${dir}/check.py`, py); fs.writeFileSync(`${dir}/new`, lines.join('\n') + '\n'); fs.writeFileSync(`${dir}/old`, '');
    const r = spawnSync('python3', ['-I', `${dir}/check.py`, `${dir}/new`, `${dir}/old`, keys], { encoding: 'utf8' });
    return { status: r.status, out: r.stdout };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('the helper takes an npub for OPERATOR, and nothing else', { skip: spawnSync('python3', ['-c', '']).status !== 0 && 'no python3' }, () => {
  assert.equal(helperCheck([`OPERATOR=${ORG}`]).status, 0);
  assert.equal(helperCheck([`OPERATOR="${ORG}"`]).status, 0);
  assert.equal(helperCheck(['OPERATOR=']).status, 3, 'emptied, the page removes the line rather than write it');
  for (const v of ['npub1short', ORG.replace('npub', 'nsec'), 'default']) {
    const r = helperCheck([`OPERATOR=${v}`]);
    assert.equal(r.status, 3, v); assert.match(r.out, /OPERATOR: an npub/);
  }
  assert.equal(helperCheck(['ADVERT_NAME=htpc', `OPERATOR=${ORG}`]).status, 0);
});

test('the helper takes a whole number of Mbit/s for UPLINK_MBIT, and nothing else', { skip: spawnSync('python3', ['-c', '']).status !== 0 && 'no python3' }, () => {
  for (const v of ['1', '100', '"250"', '100000']) assert.equal(helperCheck([`UPLINK_MBIT=${v}`]).status, 0, v);
  for (const v of ['0', '0100', '100001', '1e3', '"100 Mbit"', '+100', '1.5']) {
    const r = helperCheck([`UPLINK_MBIT=${v}`]);
    assert.equal(r.status, 3, v); assert.match(r.out, /UPLINK_MBIT: Mbit\/s, 1 to 100000/);
  }
  assert.equal(helperCheck(['ADVERT_NAME=htpc', `OPERATOR=${ORG}`, 'UPLINK_MBIT=100']).status, 0);
});

const ID = 'ab'.repeat(32);
const RUN = {
  at: 1765400000, advertised: true, why: null,
  event: { id: ID, npub: ORG, created_at: 1765400000, expires: 1765410800, access: 'paid' },
  relays: { 'wss://relay.example': 'accepted', 'ws://npub1x.fips': 'not tried: no address' },
  lan: 'announced',
  operator: { npub: ORG, answered: true, list: { name: 'Example', about: 'exits', list_at: 1765300000, id: ID, exits: [ORG], names_this_exit: true }, relays: { 'wss://relay.example': 'has it' } },
};

test('the advert\'s last run is read field by field, and nothing else of the file is shown', () => {
  const r = parseAdvertRun(JSON.stringify(RUN))!;
  assert.deepEqual(r, {
    at: 1765400000, advertised: true, why: null,
    event: { id: ID, npub: ORG, createdAt: 1765400000, expires: 1765410800, access: 'paid', says: null },
    relays: RUN.relays, lan: 'announced',
    operator: { npub: ORG, answered: true, list: { name: 'Example', about: 'exits', listAt: 1765300000, id: ID, exits: [ORG], namesThisExit: true }, relays: { 'wss://relay.example': 'has it' } },
  });
  // A run with nothing to advertise: no event, no relays, no operator.
  assert.deepEqual(parseAdvertRun(JSON.stringify({ at: 1, advertised: false, why: 'no relays', event: null, relays: {}, lan: null, operator: null })),
    { at: 1, advertised: false, why: 'no relays', event: null, relays: {}, lan: null, operator: null });
  // Not a run at all.
  for (const raw of ['', 'nope', '[]', 'null', '{}', JSON.stringify({ ...RUN, at: -1 }), JSON.stringify({ ...RUN, advertised: 'yes' })]) assert.equal(parseAdvertRun(raw), null, raw);
  // What is not of its kind is left out: a bad event id, a list whose exits are not npubs, words that are not text.
  const odd = parseAdvertRun(JSON.stringify({ ...RUN, event: { ...RUN.event, id: 'x' }, relays: { a: 'accepted', b: 7 }, lan: 3,
    operator: { ...RUN.operator, list: { ...RUN.operator.list, exits: [ORG, 'nsec1', 5] } } }))!;
  assert.equal(odd.event, null); assert.deepEqual(odd.relays, { a: 'accepted' }); assert.equal(odd.lan, null);
  assert.equal(parseAdvertRun(JSON.stringify({ ...RUN, event: { ...RUN.event, npub: 'npub1short' } }))!.event!.npub, null, 'an event without the exit\'s npub is still shown');
  assert.deepEqual(odd.operator!.list!.exits, [ORG]);
  assert.equal(parseAdvertRun(JSON.stringify({ ...RUN, operator: { ...RUN.operator, npub: 'npub1short' } }))!.operator, null);
  // Control characters become spaces, and long words are cut.
  const loud = parseAdvertRun(JSON.stringify({ ...RUN, why: `a\u001b[31mb${'x'.repeat(500)}` }))!;
  assert.equal(loud.why!.length, 300); assert.match(loud.why!, /^a \[31mb/);
  // Counted in characters, as fips-exit counts the name's 40: an emoji is not cut in half.
  const name = `${'n'.repeat(39)}\u{1F30D}x`;
  assert.equal(parseAdvertRun(JSON.stringify({ ...RUN, operator: { ...RUN.operator, list: { ...RUN.operator.list, name } } }))!.operator!.list!.name, `${'n'.repeat(39)}\u{1F30D}`);
});

test('what the advert said of the exit is read figure by figure, each only within its bounds', () => {
  const says = (s: unknown) => parseAdvertRun(JSON.stringify({ ...RUN, event: { ...RUN.event, says: s } }))!.event!.says;
  // Before fips-exit 0.18.0 there is none: no row is shown.
  assert.equal(parseAdvertRun(JSON.stringify(RUN))!.event!.says, null);
  assert.deepEqual(says({ uplink_mbit: 100, up_permille: 995, active_packages: 25 }), { uplinkMbit: 100, upPermille: 995, activePackages: 25 });
  assert.deepEqual(says({ uplink_mbit: null, up_permille: null, active_packages: null }), { uplinkMbit: null, upPermille: null, activePackages: null });
  // Out of bounds, not a band, not a whole number: left out, the others kept.
  assert.deepEqual(says({ uplink_mbit: 0, up_permille: 1001, active_packages: 7 }), { uplinkMbit: null, upPermille: null, activePackages: null });
  assert.deepEqual(says({ uplink_mbit: 100001, up_permille: 99.5, active_packages: '25' }), { uplinkMbit: null, upPermille: null, activePackages: null });
  assert.deepEqual(says({ uplink_mbit: 100000, up_permille: 0, active_packages: 10000 }), { uplinkMbit: 100000, upPermille: 0, activePackages: 10000 });
  for (const odd of [7, 'all', [100]]) assert.equal(says(odd), null, JSON.stringify(odd));
});

test('a run kept is read, none is none, and one that cannot be read says why', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fips-ui-advert-'));
  try {
    assert.deepEqual(await advertRun(`${dir}/advert.json`), { run: null }, 'before 0.12.0, or before a run');
    fs.writeFileSync(`${dir}/advert.json`, JSON.stringify(RUN));
    assert.equal((await advertRun(`${dir}/advert.json`)).run!.at, RUN.at);
    fs.writeFileSync(`${dir}/advert.json`, '{"at": "soon"}');
    assert.match((await advertRun(`${dir}/advert.json`)).error!, /not a record of a run/);
    fs.writeFileSync(`${dir}/advert.json`, ' '.repeat(64 * 1024 + 1));
    assert.match((await advertRun(`${dir}/advert.json`)).error!, /larger than 64 KiB/);
    assert.match((await advertRun(dir)).error!, /is not a file/);
    if (process.getuid?.() !== 0) {
      fs.writeFileSync(`${dir}/advert.json`, JSON.stringify(RUN)); fs.chmodSync(`${dir}/advert.json`, 0o000);
      assert.match((await advertRun(`${dir}/advert.json`)).error!, /EACCES/);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a changed key restarts the units that read it', () => {
  assert.deepEqual(readersOf(['ADVERT_RELAYS']), []);
  assert.deepEqual(readersOf(['WAN', 'CLIENT_COUNTS']), ['fips-exit']);
  assert.deepEqual(readersOf(['PACKAGES']), ['fips-exit-payd']);
  assert.deepEqual(readersOf(['PRICE_MSAT_PER_GB', 'ACCESS']), ['fips-exit', 'fips-exit-payd']);
});

test('the helper writes the keys the page edits, and no others', () => {
  const helper = fs.readFileSync(new URL('../scripts/fips-ui-helper', import.meta.url), 'utf8');
  const keys = /^EXIT_KEYS='([A-Z0-9_ ]+)'$/m.exec(helper)?.[1].split(' ');
  assert.deepEqual(keys?.sort(), EXIT_SETTINGS.map((s) => s.key).sort());
});

test('the settings file is read with the hash the helper compares', async () => {
  const dir = fs.mkdtempSync(new URL('./.tmp-exit-', import.meta.url).pathname);
  try {
    const none = await readConfig(`${dir}/config`);
    assert.equal(none.base, 'none'); assert.deepEqual(none.values, {}); assert.equal(none.error, undefined);
    fs.writeFileSync(`${dir}/config`, 'ADVERT_NAME=htpc\nFIPS_KEY=/k\n');
    const c = await readConfig(`${dir}/config`);
    assert.equal(c.base, createHash('sha256').update('ADVERT_NAME=htpc\nFIPS_KEY=/k\n').digest('hex'));
    assert.deepEqual(c.other, ['FIPS_KEY']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
