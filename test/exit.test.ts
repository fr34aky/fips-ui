import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { ipv6Bytes, fipsAddress, innerIpv4, parseClients, EXIT_NAME_RE, EXIT_SETTINGS, checkSetting, parseConfig, quoteValue, readConfig, readersOf, renderConfig } from '../server/exit.ts';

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
