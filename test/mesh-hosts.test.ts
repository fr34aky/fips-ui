// The names a browser may use for this node over the mesh: only those that cannot point at another node first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meshCanonicalUrl, meshHostAllowed } from '../server/access.ts';
import { hostMatches, selfHostnames } from '../server/pubdom.ts';

const OWN = { npub: 'npub1k3aerhf3f4ed9mrlu2zcusx3yruvzqyeut0kz5we5xd023jfgl0s8wcl6n', address: 'fd97:1a2b:3c4d::5e6f' };
const OTHER = 'npub12yu4dny6chzwghtq68ygmkyj7ugz93e403skz3y075mykjsheg7sp0yyzz';

test('its fips0 address and <its npub>.fips, in any case and textual form', () => {
  for (const h of [`${OWN.npub}.fips`, `${OWN.npub.toUpperCase()}.FIPS`, `${OWN.npub}.fips.`, OWN.address, 'FD97:1A2B:3C4D:0:0:0:0:5E6F', '[fd97:1a2b:3c4d::5e6f]', 'fd97:1a2b:3c4d:0000:0000:0000:0000:5e6f']) {
    assert.ok(meshHostAllowed(h, OWN), h);
  }
});

test('any other .fips name is refused, a hosts-file alias of this node included', () => {
  // 'home' may well map to this node's npub in its hosts file (or a visitor's): a hosts-sync master can map it to
  // its own node first, serve a page there, and then map it here.
  for (const h of ['home.fips', 'wiki.fips', `${OTHER}.fips`, `x.${OWN.npub}.fips`, `${OWN.npub}.fips.evil.com`, `${OWN.npub}`, 'fips']) {
    assert.ok(!meshHostAllowed(h, OWN), h);
  }
});

test('other addresses, a port left on and no identity are refused', () => {
  for (const h of ['fd97:1a2b:3c4d::5e70', '::1', '127.0.0.1', 'localhost', `${OWN.npub}.fips:8321`, `[${OWN.address}]:8321`, '']) {
    assert.ok(!meshHostAllowed(h, OWN), h);
  }
  assert.ok(!meshHostAllowed(null, OWN));
  assert.ok(!meshHostAllowed(`${OWN.npub}.fips`, null), 'nothing before the node knows its own identity');
  assert.ok(!meshHostAllowed('ui.example.org', null, () => true), 'not even a served domain');
});

test('the public domains it serves itself, and no LAN name', () => {
  const served = selfHostnames({ zones: [{ domain: 'example.org', claim_published_at: 1, last_error: null, names: [{ label: 'ui', target: 'self' }, { label: 'shop', target: OTHER }] }] }, OWN.npub);
  // What server/index.ts passes: the served domains only. FIPS_UI_ALLOWED_HOSTS is not used over the mesh: a LAN
  // name means what the visitor's resolver says, which whoever runs that network can point here after a page.
  const extra = (h: string) => hostMatches(h, served);
  for (const h of ['ui.example.org', 'UI.Example.org.']) assert.ok(meshHostAllowed(h, OWN, extra), h);
  for (const h of ['shop.example.org', 'example.org', 'mynode.lan', 'MyNode.LAN', 'mynode', 'home.fips']) assert.ok(!meshHostAllowed(h, OWN, extra), h);
});

test('a page opened under another name is sent to <its npub>.fips, same port and path', () => {
  assert.equal(meshCanonicalUrl(OWN.npub, 8321, '/'), `http://${OWN.npub}.fips:8321/`);
  assert.equal(meshCanonicalUrl(OWN.npub, 8321, '/peers?x=1'), `http://${OWN.npub}.fips:8321/peers?x=1`);
  assert.equal(meshCanonicalUrl(OWN.npub, 80, '/'), `http://${OWN.npub}.fips/`);
  // Nothing without a valid identity or port, and never a path that could read as another host.
  for (const [npub, port, path] of [[null, 8321, '/'], ['home', 8321, '/'], [`${OWN.npub}.evil`, 8321, '/'], [OWN.npub, undefined, '/'], [OWN.npub, 0, '/'], [OWN.npub, 70000, '/'], [OWN.npub, 8321, '//evil.com/'], [OWN.npub, 8321, 'evil.com']] as const) {
    assert.equal(meshCanonicalUrl(npub, port, path), null, `${npub} ${port} ${path}`);
  }
});
