// Upgrades: the checksum file a release must publish, the automatic rollback of a version that does not come back,
// and the helper's install_binaries, which checks every binary before it replaces any.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Job, UpgradeManager, WindowsInstaller, autoRollback, releaseFiles, type GhRelease, type Installer, type InstallResult } from '../server/upgrade.ts';

// ---- releaseFiles -------------------------------------------------------------------------------------------------

const LINUX = { os: 'linux' as const, arch: 'x86_64', assetPattern: /^fips-.*-linux-x86_64\.tar\.gz$/, checksumFile: 'checksums-linux.txt', pfsense: null };
const asset = (name: string) => ({ name, size: 1, browser_download_url: `https://example.invalid/${name}` });
const release = (...names: string[]): GhRelease => ({ tag_name: 'v0.5.0', name: '', published_at: '', html_url: '', prerelease: false, body: '', assets: names.map(asset) });

test('a release is installed with its checksum file', () => {
  const r = releaseFiles(release('fips-0.5.0-linux-x86_64.tar.gz', 'checksums-linux.txt', 'checksums-macos.txt'), LINUX);
  assert.equal(r.asset.name, 'fips-0.5.0-linux-x86_64.tar.gz');
  assert.equal(r.sums.name, 'checksums-linux.txt');
});

test('a release without the checksum file for this system is refused', () => {
  assert.throws(() => releaseFiles(release('fips-0.5.0-linux-x86_64.tar.gz'), LINUX), /publishes no checksums-linux\.txt.*cannot be verified/);
  // Another system's file does not verify this artifact.
  assert.throws(() => releaseFiles(release('fips-0.5.0-linux-x86_64.tar.gz', 'checksums-macos.txt'), LINUX), /publishes no checksums-linux\.txt/);
});

test('a release without an artifact for this system is refused, on pfSense without falling back to FreeBSD', () => {
  assert.throws(() => releaseFiles(release('checksums-linux.txt'), LINUX), /no artifact for linux\/x86_64/);
  const pf = { os: 'freebsd' as const, arch: 'amd64', assetPattern: /^fips-.*-pfsense-ce2\.8-amd64\.pkg$/, checksumFile: 'checksums-freebsd.txt', pfsense: { abi: 'FreeBSD:15:amd64', tag: 'ce2.8' } };
  assert.throws(() => releaseFiles(release('fips-0.5.0-freebsd-amd64.pkg', 'checksums-freebsd.txt'), pf), /no pfSense package for FreeBSD:15:amd64/);
  assert.equal(releaseFiles(release('fips-0.5.0-pfsense-ce2.8-amd64.pkg', 'checksums-freebsd.txt'), pf).asset.name, 'fips-0.5.0-pfsense-ce2.8-amd64.pkg');
});

// ---- automatic rollback ----------------------------------------------------------------------------------------

test('what is rolled back by itself', () => {
  assert.equal(autoRollback({ failed: 'confirm', backupId: 'b', daemonAnswers: false, ranBefore: true }), true);
  // No daemon ran before (stopped, or failing on a bug the new version may fix): the old binaries bring nothing back.
  assert.equal(autoRollback({ failed: 'confirm', backupId: 'b', daemonAnswers: false, ranBefore: false }), false);
  // Another version answering is not the version installed: rolled back too.
  assert.equal(autoRollback({ failed: 'confirm', backupId: 'b', daemonAnswers: true, ranBefore: true }), true);
  assert.equal(autoRollback({ failed: 'restart', backupId: 'b', daemonAnswers: false, ranBefore: true }), true);
  // The old daemon still runs after a failed restart: the node is reachable, the failure is reported.
  assert.equal(autoRollback({ failed: 'restart', backupId: 'b', daemonAnswers: true, ranBefore: true }), false);
  // No daemon ran before the upgrade (stopped, or no service to restart): nothing to bring back.
  assert.equal(autoRollback({ failed: 'restart', backupId: 'b', daemonAnswers: false, ranBefore: false }), false);
  assert.equal(autoRollback({ failed: 'confirm', backupId: undefined, daemonAnswers: false, ranBefore: true }), false);
});

type Running = { version: string; rev: string; revFull: string; pid: number } | null;
const OLD: Running = { version: '0.1.0', rev: '1111111', revFull: '1111111', pid: 42 };

/**
 * An upgrade job whose confirm (or restart) just failed, on a manager with a stand-in installer and daemon: the
 * daemon answers with `answering` until the installer rolls back, then with `back`. Nothing here reaches the
 * helper, sudo or a control socket.
 */
function failedUpgrade(o: { rollback?: () => Promise<InstallResult>; back?: Running; answering?: Running; backupId?: string; backupVersion?: string }) {
  const dir = mkdtempSync(join(tmpdir(), 'fips-ui-upgrade-'));
  const mgr = new UpgradeManager({ workDir: dir, helperPath: join(dir, 'no-helper'), backupsDir: join(dir, 'backups'), controlSocket: join(dir, 'no.sock') });
  let rolledBack = 0;
  const installer: Installer = {
    kind: 'stand-in',
    check: async () => ({ available: true }),
    install: async () => ({}),
    rollback: async () => { const r = await (o.rollback ?? (async () => ({ restarted: true, pre_rollback_backup: 'PRE' })))(); rolledBack++; return r; },
    restart: async () => '',
    listBackups: async () => [{ id: 'B1', createdAt: 0, version: o.backupVersion ?? 'fips 0.1.0 (rev 1111111)', files: ['fips'] }],
  };
  (mgr as unknown as { installer: Installer }).installer = installer;
  mgr.runningVersion = async () => (rolledBack ? (o.back === undefined ? OLD : o.back) : (o.answering ?? null));
  const job = new Job('release', { source: 'release' });
  job.defineSteps([['install', 'Install'], ['restart', 'Restart'], ['confirm', 'Confirm'], ['config', 'fips.yaml']]);
  job.result.backupId = 'backupId' in o ? o.backupId : 'B1';
  job.result.runningVersion = '0.2.0 (rev 2222222)';
  const run = (failed: 'restart' | 'confirm', ranBefore = true) => (mgr as unknown as { rollBackUnconfirmed(j: Job, e: unknown, f: string, r: boolean): Promise<Error> })
    .rollBackUnconfirmed(job, new Error('daemon did not answer on the control socket within 120 s after restart'), failed, ranBefore);
  return { job, run, rollbacks: () => rolledBack };
}

const step = (job: Job, name: string) => job.steps.find((s) => s.name === name);

test('a version that does not come back is rolled back, and the old daemon awaited', async () => {
  const { job, run, rollbacks } = failedUpgrade({});
  const e = await run('confirm');
  assert.equal(rollbacks(), 1);
  assert.match(e.message, /^daemon did not answer.*; rolled back to backup B1, and 0\.1\.0 \(rev 1111111\) runs again$/);
  assert.deepEqual(job.result.rolledBack, { backupId: 'B1', ok: true });
  assert.equal(job.result.runningVersion, '0.1.0 (rev 1111111)');
  assert.deepEqual(job.steps.map((s) => s.name), ['install', 'restart', 'confirm', 'rollback', 'config']);
  assert.equal(step(job, 'rollback')?.state, 'done');
  assert.equal(step(job, 'config')?.state, 'skipped');
});

test('a rollback that fails too says so, with the command for the node', async () => {
  const { job, run } = failedUpgrade({ rollback: async () => { throw new Error('fips-ui-helper exited with 1'); } });
  const e = await run('confirm');
  assert.match(e.message, /the automatic rollback to backup B1 failed too \(fips-ui-helper exited with 1\)\. On the node: .*B1/);
  assert.equal(job.result.rolledBack?.ok, false);
  assert.equal(job.result.runningVersion, undefined, 'no stale version from the failed confirm');
  assert.equal(step(job, 'rollback')?.state, 'failed');
});

test('the rollback is confirmed only by the backed-up version answering', async () => {
  // Restored on disk, but what answers is still another revision.
  const other = failedUpgrade({ back: { version: '0.2.0', rev: '2222222', revFull: '2222222', pid: 43 } });
  assert.match((await other.run('confirm')).message, /failed too \(daemon reports 0\.2\.0 \(rev 2222222\), expected 0\.1\.0 \(rev 1111111\)\)/);
  // The helper could not restart the service after restoring the backup.
  const down = failedUpgrade({ rollback: async () => ({ restarted: false, pre_rollback_backup: 'PRE' }), back: null });
  assert.match((await down.run('confirm')).message, /failed too \(the installer could not restart the service.*the backup is restored on disk and the daemon is not answering/);
});

test('a failed restart with the old daemon still up, or no backup, is not rolled back', async () => {
  const up = failedUpgrade({ answering: OLD });
  const e = await up.run('restart');
  assert.equal(up.rollbacks(), 0);
  assert.equal(e.message, 'daemon did not answer on the control socket within 120 s after restart');
  assert.equal(up.job.result.rolledBack, undefined);
  assert.equal(step(up.job, 'rollback'), undefined);
  const none = failedUpgrade({ backupId: undefined });
  await none.run('confirm');
  assert.equal(none.rollbacks(), 0);
  // A failed restart with nothing answering is rolled back, unless nothing ran before the upgrade either.
  const dead = failedUpgrade({});
  await dead.run('restart');
  assert.equal(dead.rollbacks(), 1);
  assert.equal(dead.job.result.rolledBack?.ok, true);
  const stopped = failedUpgrade({});
  await stopped.run('restart', false);
  assert.equal(stopped.rollbacks(), 0);
  assert.equal(stopped.job.result.rolledBack, undefined);
});

test('the backup\'s VERSION line is compared the way the daemon\'s answer is rendered', async () => {
  // `fips --version` of a dirty build says "(rev 1a2b3c4, dirty)"; the daemon's answer is read as rev 1a2b3c4-dirty.
  const dirty = failedUpgrade({ backupVersion: 'fips 0.6.0 (rev 1a2b3c4, dirty)\ntarget: x86_64-unknown-linux-gnu', back: { version: '0.6.0', rev: '1a2b3c4', revFull: '1a2b3c4-dirty', pid: 44 } });
  assert.match((await dirty.run('confirm')).message, /rolled back to backup B1, and 0\.6\.0 \(rev 1a2b3c4-dirty\) runs again$/);
  assert.equal(dirty.job.result.rolledBack?.ok, true);
  // A VERSION file that says nothing usable: whatever comes back is taken.
  const unknown = failedUpgrade({ backupVersion: 'unknown' });
  await unknown.run('confirm');
  assert.equal(unknown.job.result.rolledBack?.ok, true);
});

test('a failed confirm is not rolled back when no daemon ran before the upgrade', async () => {
  const { job, run, rollbacks } = failedUpgrade({});
  const e = await run('confirm', false);
  assert.equal(rollbacks(), 0);
  assert.equal(e.message, 'daemon did not answer on the control socket within 120 s after restart');
  assert.equal(job.result.rolledBack, undefined);
});

// ---- Windows: a service that does not start again --------------------------------------------------------------

test('Windows: a service that does not start after the swap is reported with the backup, not thrown', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fips-ui-win-'));
  const bin = join(dir, 'bin'), stage = join(dir, 'stage');
  mkdirSync(bin); mkdirSync(stage);
  program(join(bin, 'fips.exe'), 'fips 0.1.0 (rev 1111111)');
  program(join(stage, 'fips.exe'), 'fips 0.2.0 (rev 2222222)');
  const win = new WindowsInstaller(bin, join(dir, 'backups'), ['fips.exe'], 'fips');
  // Stand-ins for sc.exe: the stop works, the start fails.
  const sc = win as unknown as { stopService(j: Job): Promise<void>; startService(j: Job): Promise<void> };
  sc.stopService = async () => {};
  sc.startService = async () => { throw new Error('sc start fips failed: [SC] StartService FAILED 1053'); };
  const job = new Job('release', { source: 'release', restart: false });
  const r = await win.install(job, stage, false);
  assert.equal(r.restarted, false);
  assert.match(r.restart_failed ?? '', /StartService FAILED 1053/);
  assert.ok(r.backup_id && readdirSync(join(dir, 'backups')).includes(r.backup_id), 'the backup it took is named');
  assert.equal(spawnSync(join(bin, 'fips.exe'), ['--version'], { encoding: 'utf8' }).stdout.trim(), 'fips 0.2.0 (rev 2222222)');
});

test('an install whose service did not start again is rolled back, even with the restart option off', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fips-ui-upgrade-'));
  const mgr = new UpgradeManager({ workDir: dir, helperPath: join(dir, 'no-helper'), backupsDir: join(dir, 'backups'), controlSocket: join(dir, 'no.sock') });
  let phase: 'before' | 'down' | 'back' = 'before';
  const calls: string[] = [];
  const installer = (r: InstallResult): Installer => ({
    kind: 'stand-in',
    check: async () => ({ available: true }),
    install: async () => { calls.push('install'); phase = 'down'; return r; },
    rollback: async (_j, id) => { calls.push(`rollback ${id}`); phase = 'back'; return { restarted: true, pre_rollback_backup: 'PRE' }; },
    restart: async () => '',
    listBackups: async () => [{ id: 'B1', createdAt: 0, version: 'fips 0.1.0 (rev 1111111)', files: ['fips.exe'] }],
  });
  mgr.runningVersion = async () => (phase === 'before' ? OLD : phase === 'back' ? { ...OLD!, pid: 43 } : null);
  const newJob = () => { const j = new Job('release', { source: 'release', restart: false }); j.defineSteps([['install', 'Install'], ['restart', 'Restart'], ['confirm', 'Confirm'], ['config', 'fips.yaml']]); return j; };

  // Windows: started again whatever the option, and the start failed.
  (mgr as unknown as { installer: Installer }).installer = installer({ backup_id: 'B1', restarted: false, restart_failed: 'sc start fips failed: 1053' });
  const job = newJob();
  await assert.rejects(mgr.installStaged(job, join(dir, 'stage'), 'v0.2.0'), /^Error: sc start fips failed: 1053; binaries are installed and the daemon is not answering.*; rolled back to backup B1, and 0\.1\.0 \(rev 1111111\) runs again$/);
  assert.deepEqual(calls, ['install', 'rollback B1']);
  assert.equal(job.result.rolledBack?.ok, true);

  // The helper with the option off: nothing restarted, nothing to confirm, nothing rolled back.
  phase = 'before'; calls.length = 0;
  (mgr as unknown as { installer: Installer }).installer = installer({ backup_id: 'B2', restarted: false });
  const off = newJob();
  await mgr.installStaged(off, join(dir, 'stage'), 'v0.2.0');
  assert.deepEqual(calls, ['install']);
  assert.equal(off.steps.find((s) => s.name === 'restart')?.state, 'skipped');
});

// ---- the helper's install_binaries -----------------------------------------------------------------------------

/** install_binaries and what it calls, taken from the helper and run on scratch directories as this user. */
function installBinaries(bin: string, src: string): { status: number | null; err: string } {
  const helper = readFileSync(new URL('../scripts/fips-ui-helper', import.meta.url), 'utf8');
  const runs = helper.split('\n').find((l) => l.startsWith('runs() {'));
  const start = helper.indexOf('\ninstall_binaries() {');
  const fn = helper.slice(start, helper.indexOf('\n}\n', start) + 3);
  assert.ok(runs && start > 0, 'install_binaries and runs found in the helper');
  const dir = mkdtempSync(join(tmpdir(), 'fips-ui-helper-'));
  writeFileSync(join(dir, 'run.sh'), [
    'set -euo pipefail',
    `log() { printf '%s\\n' "$*" >&2; }`, `die() { log "error: $*"; exit 1; }`,
    'BIN_DIR=$1; BINARIES=(fips fipsctl fipstop fips-gateway)', runs, fn, 'install_binaries "$2"', '',
  ].join('\n'));
  const r = spawnSync('bash', [join(dir, 'run.sh'), bin, src], { encoding: 'utf8' });
  return { status: r.status, err: r.stderr };
}

function program(path: string, line: string | null): void {
  writeFileSync(path, line === null ? '#!/bin/sh\nexit 1\n' : `#!/bin/sh\necho "${line}"\n`);
  chmodSync(path, 0o755);
}
const versions = (bin: string) => readdirSync(bin).sort().map((b) => spawnSync(join(bin, b), ['--version'], { encoding: 'utf8' }).stdout.trim());

test('the helper replaces no binary when one of them does not run', { skip: spawnSync('bash', ['-c', 'true']).status !== 0 && 'no bash' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'fips-ui-binaries-'));
  const bin = join(dir, 'bin'), stage = join(dir, 'stage');
  mkdirSync(bin); mkdirSync(stage);
  for (const b of ['fips', 'fipsctl', 'fipstop', 'fips-gateway']) { program(join(bin, b), `${b} 0.1.0`); program(join(stage, b), `${b} 0.2.0`); }
  program(join(stage, 'fips-gateway'), null);
  const bad = installBinaries(bin, stage);
  assert.equal(bad.status, 1);
  assert.match(bad.err, /fips-gateway does not execute .*nothing was replaced/);
  assert.deepEqual(versions(bin), ['fips 0.1.0', 'fips-gateway 0.1.0', 'fipsctl 0.1.0', 'fipstop 0.1.0']);
  assert.deepEqual(readdirSync(bin).filter((f) => f.startsWith('.')), [], 'no copies left behind');

  program(join(stage, 'fips-gateway'), 'fips-gateway 0.2.0');
  const ok = installBinaries(bin, stage);
  assert.equal(ok.status, 0, ok.err);
  assert.deepEqual(versions(bin), ['fips 0.2.0', 'fips-gateway 0.2.0', 'fipsctl 0.2.0', 'fipstop 0.2.0']);
});
