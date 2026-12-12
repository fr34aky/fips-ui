import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { EXIT_REPORT_NAMES, parseExitReport, scriptTakesJson, type ExitReportName } from '../server/exit.ts';

// What fips-exit 0.12.0's read commands say with --json, as its own tests hold them to (test/test_advert.py), with the
// payment service's own words (payd: a package is live, used-up, over or revoked; an order open, paid, more or ended).
const STATUS = {
  daemon: true, table: true, clients: 2, counts_wanted: true, counting: true,
  tun: { device: 'fipsexit0', from_clients: { packets: 10, bytes: 1000 }, to_clients: { packets: 20, bytes: 3000 } },
  counts: [{ address: 'fd77::7', name: 'phone', from_client: 1200, to_client: 3400 }, { address: 'fd77::8', name: null, from_client: 0, to_client: 0 }],
  access: 'paid', paid: { accounts: 2, port: 5170, answering: true, page: 'http://npub1exit.fips:5170/', why: null },
};
const WALLET = {
  mints: [
    { url: 'https://mint.example.org', state: 'reached', holds: 1564, under_way: 0, sold: 2064, paid_out: 500, invoices: true, chain: true, full: false },
    { url: 'https://b.example', state: 'away', holds: 0, under_way: 64, sold: 0, paid_out: 0, invoices: false, chain: false, full: true },
    { url: 'https://old.example', state: 'reached', holds: 7, under_way: 0, sold: 7, paid_out: 0, invoices: true, chain: null, full: false },
  ],
  cap: 500000, sweep_to: 'me@example.org', sweep_above: 20000,
};
const ORDERS = { orders: [
  { order: 'o0123456789abcdef', state: 'paid', created: 1800000000, buyer: 'fd77::7', offer: '1gb', sat: 1500, paid_sat: 1500, fee_sat: 1, package: 'p0123456789abcdef', mint: 'https://mint.example.org', method: 'cashu' },
  { order: 'o1123456789abcdef', state: 'open', created: 1800000060, buyer: 'npub1abc', offer: 'small', sat: 64, paid_sat: 0, fee_sat: 0, package: null, mint: 'https://mint.example.org', method: 'bolt11' },
  { order: 'o2123456789abcdef', state: 'more', created: 1800000120, buyer: 'fd77::8', offer: '1gb', sat: 1500, paid_sat: 1500, fee_sat: 0, package: 'p1123456789abcdef', mint: 'https://mint.example.org', method: 'onchain' },
] };
const PACKAGES = { packages: [
  { package: 'p0123456789abcdef', standing: 'live', granted: 1000000000, used_in: 300, used_out: 200, until: 1800086400, members: ['fd77::7', 'fd77::8'], label: 'a gift' },
  { package: 'p1123456789abcdef', standing: 'over', granted: 5000, used_in: 0, used_out: 0, until: null, members: [], label: '' },
] };
const ACCOUNTS = { accounts: [{ account: 'p0123456789abcdef', granted: 1000000000, used_in: 300, used_out: 200, until: 1800086400 }] };
const ALL: Record<ExitReportName, unknown> = { status: STATUS, accounts: ACCOUNTS, wallet: WALLET, orders: ORDERS, packages: PACKAGES };
const answer = (values: Partial<Record<ExitReportName, unknown>>) => ({ ok: true, reports: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { ok: true, value: v }])) });

test('fips-exit\'s reports are read as it says them', () => {
  const r = parseExitReport(answer(ALL), EXIT_REPORT_NAMES);
  assert.deepEqual(r.status, { ok: true, value: {
    daemon: true, table: true, clients: 2, countsWanted: true, counting: true, access: 'paid',
    tun: { device: 'fipsexit0', fromClients: { packets: 10, bytes: 1000 }, toClients: { packets: 20, bytes: 3000 } },
    counts: [{ address: 'fd77::7', name: 'phone', fromClient: 1200, toClient: 3400 }, { address: 'fd77::8', name: null, fromClient: 0, toClient: 0 }],
    paid: { accounts: 2, port: 5170, answering: true, page: 'http://npub1exit.fips:5170/', why: null },
  } });
  assert.deepEqual(r.wallet, { ok: true, value: { cap: 500000, sweepTo: 'me@example.org', sweepAbove: 20000, mints: [
    { url: 'https://mint.example.org', state: 'reached', holds: 1564, underWay: 0, sold: 2064, paidOut: 500, invoices: true, chain: true, full: false },
    { url: 'https://b.example', state: 'away', holds: 0, underWay: 64, sold: 0, paidOut: 0, invoices: false, chain: false, full: true },
    { url: 'https://old.example', state: 'reached', holds: 7, underWay: 0, sold: 7, paidOut: 0, invoices: true, chain: null, full: false },
  ] } });
  assert.deepEqual(r.orders, { ok: true, value: { orders: [
    { order: 'o0123456789abcdef', state: 'paid', created: 1800000000, buyer: 'fd77::7', offer: '1gb', sat: 1500, paidSat: 1500, feeSat: 1, package: 'p0123456789abcdef', mint: 'https://mint.example.org', method: 'cashu' },
    { order: 'o1123456789abcdef', state: 'open', created: 1800000060, buyer: 'npub1abc', offer: 'small', sat: 64, paidSat: 0, feeSat: 0, package: null, mint: 'https://mint.example.org', method: 'bolt11' },
    { order: 'o2123456789abcdef', state: 'more', created: 1800000120, buyer: 'fd77::8', offer: '1gb', sat: 1500, paidSat: 1500, feeSat: 0, package: 'p1123456789abcdef', mint: 'https://mint.example.org', method: 'onchain' },
  ], total: 3 } });
  assert.deepEqual(r.packages, { ok: true, value: { packages: [
    { package: 'p0123456789abcdef', standing: 'live', granted: 1000000000, usedIn: 300, usedOut: 200, until: 1800086400, members: ['fd77::7', 'fd77::8'], label: 'a gift' },
    { package: 'p1123456789abcdef', standing: 'over', granted: 5000, usedIn: 0, usedOut: 0, until: null, members: [], label: '' },
  ], total: 2 } });
  assert.deepEqual(r.accounts, { ok: true, value: { accounts: [{ account: 'p0123456789abcdef', granted: 1000000000, usedIn: 300, usedOut: 200, until: 1800086400 }], total: 1 } });
  // An allow-list exit: no payment service, and the status says so.
  const plain = parseExitReport(answer({ status: { ...STATUS, access: 'allow-list', paid: null, counting: false, counts: null } }), ['status']);
  assert.equal(plain.status!.ok && plain.status!.value.paid, null);
  assert.deepEqual(Object.keys(plain), ['status'], 'only what was asked');
});

test('a report not as fips-exit says it is not shown at all, and the others still are', () => {
  const odd = (v: unknown) => parseExitReport(answer({ ...ALL, wallet: v }), EXIT_REPORT_NAMES);
  for (const wallet of [
    { ...WALLET, mints: [{ ...WALLET.mints[0], holds: -1 }] },
    { ...WALLET, mints: [{ ...WALLET.mints[0], holds: '1564' }] },
    { ...WALLET, mints: [{ ...WALLET.mints[0], full: 'no' }] },
    { ...WALLET, mints: 'none' },
    null, [], 'wallet',
  ]) {
    const r = odd(wallet);
    assert.deepEqual(r.wallet, { ok: false, error: 'fips-exit wallet --json said something fips-ui does not read' }, JSON.stringify(wallet));
    assert.equal(r.orders!.ok, true); assert.equal(r.status!.ok, true);
  }
  // A package sold by time has a grant too large to use up, far above 2^53: still a package.
  const time = parseExitReport(answer({ packages: { packages: [{ ...PACKAGES.packages[0], granted: 2 ** 62 }] } }), ['packages']);
  assert.equal(time.packages!.ok && time.packages!.value.packages[0].granted, 2 ** 62);
  // What failed in fips-exit is said as it said it; what the helper did not say is said too.
  const failed = parseExitReport({ ok: true, reports: { status: { ok: true, value: STATUS }, wallet: { ok: false, error: 'the payment service does not answer\u001b[2J' } } }, ['status', 'wallet', 'orders']);
  assert.deepEqual(failed.wallet, { ok: false, error: 'the payment service does not answer [2J' });
  assert.deepEqual(failed.orders, { ok: false, error: 'the helper said nothing of it' });
  assert.deepEqual(parseExitReport(null, ['status']).status, { ok: false, error: 'the helper said nothing of it' });
});

test('a list the helper cut says how many there were, and no fewer than it holds', () => {
  const cut = (total: unknown) => parseExitReport({ ok: true, reports: { packages: { ok: true, value: PACKAGES, total } } }, ['packages']).packages!;
  const whole = parseExitReport(answer({ packages: PACKAGES }), ['packages']).packages!;
  assert.ok(whole.ok);
  assert.deepEqual(cut(5000), { ok: true, value: { packages: whole.value.packages, total: 5000 } });
  for (const total of [1, 2.5, -3, '5000', null]) assert.equal(cut(total).ok, false, String(total));
});

test('only a script whose read commands take --json is asked', () => {
  assert.equal(scriptTakesJson('def cmd_status(as_json=False):\n'), true);
  assert.equal(scriptTakesJson('def cmd_status():\n    OPERATOR_LIST_D = 1\n'), false);
});

const python = spawnSync('python3', ['-c', '']).status === 0;
test('the helper runs fips-exit\'s read commands with --json, and says each failure apart', { skip: !python && 'no python3' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fips-ui-report-'));
  try {
    const script = path.join(dir, 'fips-exit');
    fs.writeFileSync(script, `#!/bin/sh
case "$1 $2" in
  "status --json") echo '${JSON.stringify(STATUS)}' ;;
  "wallet --json") echo "fips-exit: the payment service does not answer on /run/fips-exit-payd/admin.sock" >&2; exit 1 ;;
  "orders --json") echo 'not json' ;;
  "packages --json") python3 -c 'import json; print(json.dumps({"packages": [${JSON.stringify(PACKAGES.packages[0])} | {"package": f"p{i:016x}"} for i in range(600)]}))' ;;
  *) echo "what: $*" >&2; exit 2 ;;
esac
`, { mode: 0o755 });
    fs.mkdirSync(path.join(dir, 'bin'));
    const helper = (...args: string[]) => spawnSync('bash', [new URL('../scripts/fips-ui-helper', import.meta.url).pathname, 'exit-report', ...args], {
      encoding: 'utf8', env: { ...process.env, FIPS_UI_HELPER_TEST: '1', FIPS_BIN_DIR: path.join(dir, 'bin'), FIPS_SERVICE: 'none', FIPS_EXIT_SCRIPT: script },
    });
    const r = helper('status', 'wallet', 'orders', 'packages');
    assert.equal(r.status, 0, r.stderr);
    const read = parseExitReport(JSON.parse(r.stdout), ['status', 'wallet', 'orders', 'packages']);
    assert.equal(read.status!.ok, true);
    assert.deepEqual(read.wallet, { ok: false, error: 'the payment service does not answer on /run/fips-exit-payd/admin.sock' });
    assert.deepEqual(read.orders, { ok: false, error: 'fips-exit orders --json did not answer with JSON' });
    // Every package there has been: the first 500 are passed on, and how many there were.
    assert.equal(read.packages!.ok && read.packages!.value.packages.length, 500);
    assert.equal(read.packages!.ok && read.packages!.value.total, 600);
    assert.equal(read.packages!.ok && read.packages!.value.packages[499].package, `p${(499).toString(16).padStart(16, '0')}`);
    assert.deepEqual(helper('accounts').stdout.trim(), JSON.stringify({ ok: true, reports: { accounts: { ok: false, error: 'what: accounts --json' } } }));
    // Nothing else is run as root: no other word, none twice, at least one.
    for (const args of [['status', 'status'], ['status;id'], ['list'], ['--json'], []]) {
      const bad = helper(...args);
      assert.equal(bad.status, 1, args.join(' ')); assert.equal(bad.stdout, '');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
