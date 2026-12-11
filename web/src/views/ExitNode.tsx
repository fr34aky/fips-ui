import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Plus, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { Card, Chip, ConfirmDialog, Empty, ErrorNote, KV, Skeleton, StatusChip, copyText, useToast } from '../components/ui';
import { adminApi, withResult, EXIT_HELPER_VERSION, EXIT_MANAGE_HELPER_VERSION, EXIT_MDNS_HELPER_VERSION, EXIT_OPERATOR_HELPER_VERSION, OPERATOR_SINCE, helperInstallCommand, type ExitConfigResult, type ExitInstallResult, type ExitResult, type ExitSetting, type ExitState, type ExitUnit } from '../lib/admin';
import type { PubdomReleases as Releases } from '../lib/types';
import { api, usePoll } from '../lib/api';
import { fmtAgo } from '../lib/format';

/**
 * The exit node (fips-exit): which mesh clients may send their internet traffic out through this node, its
 * settings, and the release installed. Everyone with access sees it; an admin changes it through the privileged
 * helper, which also installs and updates fips-exit from its GitHub releases.
 */
export function ExitNode({ readOnly, nodeManagement }: { readOnly: boolean; nodeManagement: boolean }) {
  const toast = useToast();
  const admin = !readOnly;
  const st = usePoll(() => api.get<ExitState>('/api/exit/state'), [], 10000);
  const status = usePoll(() => (admin ? adminApi.status() : Promise.resolve(null)), [admin], 30000);
  const releases = usePoll(() => (admin ? api.get<Releases>('/api/exit/releases') : Promise.resolve(null)), [admin], 600000);
  const helper = status.data?.helper;
  const helperOk = !!helper?.available && (helper.version ?? 0) >= EXIT_HELPER_VERSION;
  const manageOk = !!helper?.managementCapable && (helper.version ?? 0) >= EXIT_MANAGE_HELPER_VERSION;
  const [who, setWho] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { address: string; name: string }>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const refreshAll = () => { st.refresh(); releases.refresh(); };
  // The backend keeps the newest release for six hours; Check now asks GitHub at once, and its answer is shown until
  // the poll brings a newer one.
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<Releases | null>(null);
  const checkReleases = async () => {
    setChecking(true);
    try { setChecked(await api.get<Releases>('/api/exit/releases?refresh=1')); }
    catch (e) { toast('err', (e as Error).message); }
    finally { setChecking(false); }
  };
  const newest = checked && (!releases.data || checked.checkedAt >= releases.data.checkedAt) ? checked : releases.data;

  const run = async (fn: () => Promise<ExitResult | unknown>, okMsg: string) => {
    setBusy(true); setLastError(null);
    try {
      const r = (await fn()) as ExitResult;
      if (r && typeof r === 'object' && 'ok' in r && !r.ok) { setLastError(r.error ?? 'Rejected'); toast('err', r.error ?? 'Rejected'); return false; }
      toast('ok', okMsg); st.refresh(); return true;
    } catch (e) { setLastError((e as Error).message); toast('err', (e as Error).message); return false; }
    finally { setBusy(false); }
  };
  const add = async () => { if (await run(() => adminApi.exitAdd(who.trim(), name.trim() || undefined), 'Client added')) { setWho(''); setName(''); } };
  const svc = (unit: string, action: 'start' | 'stop' | 'restart' | 'enable' | 'disable') => run(() => adminApi.service(unit, action), `${unit}: ${action} done`);

  const s = st.data;
  if (st.error && !s) return <ErrorNote>{st.error}</ErrorNote>;
  if (!s) return <Skeleton className="h-40 w-full" />;
  const helperNote = (what: string) => admin && status.data && !manageOk && (
    (helper?.version ?? 0) >= EXIT_MANAGE_HELPER_VERSION
      ? <ErrorNote>{what} needs the privileged helper, which is installed but not usable: {helper?.error ?? 'it reports no node management'}.</ErrorNote>
      : <ErrorNote>{what} needs helper v{EXIT_MANAGE_HELPER_VERSION} (installed: {helper?.version ? `v${helper.version}` : 'none'}). Run <code>{helperInstallCommand(helper?.serviceManager)}</code> on the node.</ErrorNote>
  );
  if (!s.installed) {
    const canInstall = admin && nodeManagement && s.canInstall;
    return (
      <div className="grid gap-4 fade-in">
        {canInstall && helperNote('Installing fips-exit from here')}
        {canInstall && manageOk ? <InstallCard releases={newest} onDone={refreshAll} /> : (
          <Card title="Exit node">
            <Empty>
              <div className="max-w-md">
                <p className="mb-2"><code>fips-exit</code> is not installed on this node.</p>
                <p className="text-xs">An exit node carries the internet traffic of chosen mesh clients, such as phones running fips2go, out through this machine's connection. Install <a className="underline" href="https://github.com/fr34aky/fips-exit" target="_blank" rel="noreferrer">fips-exit</a> on the node to manage it here{admin && !s.canInstall ? '; installing it from this page needs Linux with systemd' : ''}.</p>
              </div>
            </Empty>
          </Card>
        )}
      </div>
    );
  }
  const active = s.unit?.active === 'active';
  const canChange = admin && helperOk;
  const nameOk = !name.trim() || /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(name.trim());
  return (
    <div className="grid gap-4 fade-in">
      <p className="text-ink-2 text-sm max-w-3xl">Mesh clients on the list send their internet traffic to this node, which forwards it from its own address like a VPN server would. A client reaches the public internet only: not this host, not another client, not this network. Whoever runs this node can see that traffic.</p>
      {st.error && <ErrorNote>{st.error}</ErrorNote>}
      {s.error && <ErrorNote>The client list could not be read: {s.error}</ErrorNote>}
      {lastError && <div className="card px-4 py-3 text-sm" style={{ borderColor: 'rgba(208,59,59,0.5)' }}><div className="text-crit font-medium whitespace-pre-wrap">{lastError}</div></div>}
      {admin && status.data && !helperOk ? helperNote('Changing the exit node') : helperNote('Editing the settings, updating fips-exit and starting its payment service or advert')}

      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card title="Service" actions={<button className="btn ghost icon sm" onClick={refreshAll} title="Refresh"><RefreshCw size={14} /></button>}>
          <KV items={[
            ['fips-exit', s.unit ? <StatusChip value={s.unit.active} /> : <Chip tone="neutral">not a systemd unit</Chip>],
            ['At boot', s.unit ? <span>{s.unit.enabled}</span> : '–'],
            ['Clients', <span>{s.clients.filter((c) => c.served).length}</span>],
            ['Client list', <span className="mono text-xs">{s.clientsFile}</span>],
          ]} />
          {canChange && s.unit && (
            <div className="flex flex-wrap gap-2 mt-3">
              {active
                ? <><button className="btn sm" disabled={busy} onClick={() => svc('fips-exit', 'restart')}>Restart</button><button className="btn sm" disabled={busy} onClick={() => svc('fips-exit', 'stop')}>Stop</button></>
                : <button className="btn sm primary" disabled={busy} onClick={() => svc('fips-exit', 'start')}>Start</button>}
              {s.unit.enabled === 'enabled'
                ? <button className="btn sm ghost" disabled={busy} onClick={() => svc('fips-exit', 'disable')}>Do not start at boot</button>
                : <button className="btn sm ghost" disabled={busy} onClick={() => svc('fips-exit', 'enable')}>Start at boot</button>}
            </div>
          )}
          {!active && <p className="text-xs text-ink-3 mt-3">While the service is stopped no client is served. The list is kept and applied when it starts.</p>}
          <Release version={s.version} releases={newest} admin={admin} canUpdate={admin && manageOk} onDone={refreshAll} checking={checking} onCheck={checkReleases} />
        </Card>

        <Card title={`Clients (${s.clients.length})`} pad={false}>
          {!s.clients.length ? <Empty>No client is allowed yet.</Empty> : (
            <div className="overflow-x-auto"><table className="data"><thead><tr><th>Name</th><th>Mesh address</th><th>Tunnel IPv4</th><th></th></tr></thead><tbody>
              {s.clients.map((c) => (
                <tr key={c.address}>
                  <td>{c.name || <span className="text-ink-3">–</span>}{!c.served && <Chip tone="warn" className="ml-2" title="An earlier client has the same tunnel address; the exit does not serve this one. Remove one of them.">not served</Chip>}</td>
                  <td className="mono text-xs">{c.address}</td>
                  <td className="mono text-xs">{c.inner}</td>
                  <td className="text-right">{canChange && <button className="btn ghost icon sm" disabled={busy} title={`Remove ${c.name || c.address}`} onClick={() => setConfirm({ address: c.address, name: c.name })}><Trash2 size={14} /></button>}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
          {canChange && (
            <form className="flex flex-wrap items-end gap-2 p-4 border-t border-line" onSubmit={(e) => { e.preventDefault(); if (who.trim() && nameOk && !busy) void add(); }}>
              <label className="grid gap-1 grow min-w-[16rem]"><span className="text-xs text-ink-3">Client: npub or mesh address (fd…)</span>
                <input className="input mono text-xs" value={who} onChange={(e) => setWho(e.target.value)} placeholder="npub1…" spellCheck={false} autoComplete="off" /></label>
              <label className="grid gap-1 w-44"><span className="text-xs text-ink-3">Name (optional)</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="alice-phone" maxLength={40} spellCheck={false} autoComplete="off" /></label>
              <button className="btn sm primary" type="submit" disabled={busy || !who.trim() || !nameOk}><Plus size={14} /> Allow</button>
              {!nameOk && <span className="text-xs text-crit w-full">The name is one word: letters, digits, dot, dash or underscore.</span>}
            </form>
          )}
        </Card>
      </div>
      <p className="text-xs text-ink-3 max-w-3xl">On a fips2go phone the npub to allow is shown under Overview → Internet route → This phone; the phone then adds this node's npub as its exit node. A change here applies at once, without restarting anything.</p>

      {admin && <Settings state={s} canEdit={manageOk} helperVersion={helper?.version ?? 0} installCommand={helperInstallCommand(helper?.serviceManager)} busy={busy} onService={svc} onSaved={() => st.refresh()} />}

      <Operator state={s} canEdit={admin && manageOk} helperVersion={helper?.version ?? 0} installCommand={helperInstallCommand(helper?.serviceManager)} busy={busy} setBusy={setBusy} onTaken={() => st.refresh()} />

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} danger busy={busy} title="Remove this client?" confirmLabel="Remove"
        body={<p className="text-sm">{confirm?.name ? <><b>{confirm.name}</b> (<span className="mono text-xs">{confirm.address}</span>)</> : <span className="mono text-xs">{confirm?.address}</span>} is cut off at once: its open connections through this node stop.</p>}
        onConfirm={async () => { const c = confirm; if (c && (await run(() => adminApi.exitRemove(c.address), 'Client removed'))) setConfirm(null); }} />
    </div>
  );
}

/**
 * Who runs the exit (fips-exit's docs/web-of-trust.md, phase 1): the operator signs, with their own Nostr key and
 * their own signer, an event that says they run this exit until a date, and each advert then carries it; fips2go
 * and fips-exit-pay show the exit as run by that npub, confirmed until then. `fips-exit operator` prints the event
 * and takes it back signed, checking it as a client will: the page drives both through the helper. The operator's
 * secret key never comes here.
 */
function Operator({ state, canEdit, helperVersion, installCommand, busy, setBusy, onTaken }: { state: ExitState; canEdit: boolean; helperVersion: number; installCommand: string; busy: boolean; setBusy: (busy: boolean) => void; onTaken: () => void }) {
  // The page's busy state: the backend takes one change at a time, so a take beside a restart would be refused.
  const toast = useToast();
  const [days, setDays] = useState('182');
  const [event, setEvent] = useState<string | null>(null);
  const [signed, setSigned] = useState('');
  const [error, setError] = useState<string | null>(null);
  const advertRuns = state.advert?.active === 'active';
  const op = state.operator;
  const daysOk = /^[1-9][0-9]{0,2}$/.test(days) && Number(days) <= 366;
  const until = op ? new Date(op.until * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const print = async () => {
    setBusy(true); setError(null);
    try {
      const r = await adminApi.exitOperatorPrint(Number(days));
      if (r.ok && r.event) setEvent(r.event); else setError(r.error ?? 'fips-exit printed no event');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const take = async () => {
    setBusy(true); setError(null);
    try {
      const r = await adminApi.exitOperatorTake(signed.trim());
      if (!r.ok) { setError(r.error ?? 'Not taken'); return; }
      toast(r.advert ? 'ok' : 'info', r.advert ? 'Kept: the advert runs now and names you' : "Kept, but the advert's timer is not running: no advert names you until it is started");
      setSigned(''); setEvent(null); onTaken();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const copy = async () => {
    if (!event) return;
    const copied = await copyText(event);
    toast(copied ? 'ok' : 'err', copied ? 'Copied' : 'Select it and copy it by hand');
  };
  return (
    <Card title="Who runs it" hint="Your Nostr npub in each advert, with your signature: fips2go and fips-exit-pay show the exit as run by you.">
      <KV items={[
        ['Named', op ? <span className="mono text-xs break-all">{op.npub}</span> : <span className="text-ink-3">nobody</span>],
        ...(op ? [['Until', <span>{until}{op.standing === 'soon' && <Chip tone="warn" className="ml-2">sign again soon</Chip>}{op.standing === 'over' && <Chip tone="crit" className="ml-2">not in the adverts</Chip>}</span>] as [string, ReactNode]] : []),
      ]} />
      {op?.standing === 'soon' && <p className="text-xs text-ink-2 mt-2">It runs out within 30 days: sign again before then, or the adverts stop naming you.</p>}
      {op?.standing === 'over' && <p className="text-xs text-ink-2 mt-2">It runs out before an advert made now would, so the adverts name nobody: sign again.</p>}
      {state.operatorError && <ErrorNote>{state.operatorError}</ErrorNote>}
      {op && op.standing !== 'over' && !advertRuns && <p className="text-xs text-ink-2 mt-2">The advert's timer is not running: no advert is published, so no client sees who runs this exit until it is started (Settings).</p>}
      {canEdit && !state.takesOperator && <p className="text-xs text-ink-3 mt-3">Naming who runs it needs fips-exit {OPERATOR_SINCE} or newer: update fips-exit first.</p>}
      {canEdit && state.takesOperator && helperVersion < EXIT_OPERATOR_HELPER_VERSION && <p className="text-xs text-ink-3 mt-3">Naming who runs it needs helper v{EXIT_OPERATOR_HELPER_VERSION}: run <code>{installCommand}</code> on the node.</p>}
      {canEdit && state.takesOperator && helperVersion >= EXIT_OPERATOR_HELPER_VERSION && (
        <div className="grid gap-3 mt-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 w-28"><span className="text-xs text-ink-3">For days (1 to 366)</span>
              <input className="input" value={days} onChange={(e) => setDays(e.target.value.trim())} inputMode="numeric" maxLength={3} /></label>
            <button className="btn sm" disabled={busy || !daysOk} onClick={() => void print()}>{op ? 'The event to sign again' : 'The event to sign'}</button>
          </div>
          {event && <div className="grid gap-2">
            <p className="text-xs text-ink-2">Sign this event with your own Nostr key, with whatever you sign Nostr events with: Amber on a phone through fips-exit's <code>fips-exit-pay sign</code> (a QR code to scan), <code>nak</code>, a NIP-46 bunker or a browser extension. Then paste what it gives back below.</p>
            <pre className="mono text-xs whitespace-pre-wrap break-all bg-surface-2 rounded-lg p-3">{event}</pre>
            <div><button className="btn sm ghost" onClick={() => void copy()}>Copy</button></div>
          </div>}
          <label className="grid gap-1"><span className="text-xs text-ink-3">The signed event (JSON)</span>
            <textarea className="input mono text-xs" rows={4} value={signed} onChange={(e) => setSigned(e.target.value)} spellCheck={false} placeholder='{"id": "…", "pubkey": "…", "sig": "…", …}' /></label>
          <div><button className="btn sm primary" disabled={busy || !signed.trim()} onClick={() => void take()}>Take it back</button></div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <p className="text-xs text-ink-3">fips-exit checks it as a client will, for this exit, and keeps it in <code>/etc/fips-exit/operator.json</code>. To end it sooner, delete that file; the last advert naming you runs out within three hours.</p>
        </div>
      )}
    </Card>
  );
}

const cmpVersion = (a: string, b: string) => { const x = a.split(/[.-]/), y = b.split(/[.-]/); for (let i = 0; i < 3; i++) { const d = (Number(x[i]) || 0) - (Number(y[i]) || 0); if (d) return d; } return 0; };

function ResultNote({ r }: { r: { ok: boolean; error?: string; detail?: string } | null }) {
  if (!r || r.ok) return null;
  return <div className="mt-2"><ErrorNote><div>{r.error}</div>{r.detail && <pre className="mt-1 text-xs whitespace-pre-wrap">{r.detail}</pre>}</ErrorNote></div>;
}

/** The version installed, the newest release, and the update to it. */
function Release({ version, releases, admin, canUpdate, onDone, checking, onCheck }: { version: string | null; releases: Releases | null; admin: boolean; canUpdate: boolean; onDone: () => void; checking: boolean; onCheck: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<ExitInstallResult | null>(null);
  const latest = releases?.latest ?? null;
  // A daemon without --version was built from a checkout before releases existed: the release is the update.
  const newer = !!latest && (!version || cmpVersion(latest.version, version) > 0);
  const update = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await withResult(adminApi.exitUpdate(latest?.tag));
      setResult(r);
      if (r.ok) { toast('ok', `fips-exit ${r.version} installed${r.restarted?.length ? `, ${r.restarted.join(' and ')} restarted` : ''}`); onDone(); }
      else toast('err', r.error ?? 'Update failed');
    } catch (e) { toast('err', (e as Error).message); }
    finally { setBusy(false); setConfirm(false); }
  };
  return (
    <div className="mt-4 pt-3 border-t border-line">
      <KV items={[
        ['Installed', version ? <span className="mono">{version}</span> : <span className="text-ink-3" title="fips-exitd does not say its version: it was built before fips-exit had releases">built from source</span>],
        ['Newest release', latest ? <span className="flex items-center gap-2 flex-wrap"><a className="mono underline" href={latest.url} target="_blank" rel="noreferrer">{latest.version}</a>{newer ? <Chip tone="accent" dot={false}>{version ? 'newer' : 'release'}</Chip> : <span className="text-xs text-ink-3">up to date</span>}</span>
          : releases?.error ? <span className="text-xs text-warn">{releases.error}</span> : admin ? <Skeleton className="h-4 w-24" /> : <span className="text-ink-3">—</span>],
      ]} />
      {admin && <div className="flex flex-wrap items-center gap-2 mt-3">
        {newer && canUpdate && <button className="btn sm primary" disabled={busy} onClick={() => setConfirm(true)}>{busy ? 'Updating…' : `${version ? 'Update to' : 'Install release'} ${latest!.version}`}</button>}
        <button className="btn sm" disabled={checking || busy} onClick={onCheck}><RefreshCw size={13} />{checking ? 'Checking…' : 'Check now'}</button>
        <span className="text-xs text-ink-3">{releases?.checkedAt ? `checked ${fmtAgo(releases.checkedAt)}` : 'not checked yet'}</span>
      </div>}
      <ResultNote r={result} />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} busy={busy} title={`Update fips-exit to ${latest?.version}?`} confirmLabel="Update"
        body={<p>The release archive is downloaded from GitHub ({releases?.repo}) and verified against its SHA256SUMS. Then <code>fips-exitd</code>, <code>fips-exit-payd</code>, the script and the units are replaced, and the services that run are restarted: clients lose their connections for a moment. The client list and the settings are not touched.</p>}
        onConfirm={update} />
    </div>
  );
}

/** fips-exit is not on the node: what installing it does, and the button. */
function InstallCard({ releases, onDone }: { releases: Releases | null; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<ExitInstallResult | null>(null);
  const latest = releases?.latest ?? null;
  const run = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await withResult(adminApi.exitInstall(latest?.tag));
      setResult(r);
      if (r.ok) { toast('ok', `fips-exit ${r.version} installed${r.active ? ' and running' : ''}`); onDone(); }
      else toast('err', r.error ?? 'Install failed');
    } catch (e) { toast('err', (e as Error).message); }
    finally { setBusy(false); setConfirm(false); }
  };
  return (
    <Card title="Install the exit node" hint={`fips-exit ${latest ? latest.version : ''} from GitHub (${releases?.repo ?? 'fr34aky/fips-exit'})`} actions={<button className="btn sm primary" disabled={busy || !latest} onClick={() => setConfirm(true)}>{busy ? 'Installing…' : `Install${latest ? ` ${latest.version}` : ''}`}</button>}>
      <div className="text-sm text-ink-2 grid gap-2 max-w-3xl">
        <p><a className="underline" href="https://github.com/fr34aky/fips-exit" target="_blank" rel="noreferrer">fips-exit</a> lets mesh clients you list, such as phones running fips2go, send their internet traffic out through this machine's connection, like a VPN server. It can also be found on Nostr and sell access. It needs fips running here, and Python 3, iproute2 and nftables.</p>
        <p className="text-xs">What happens: the release archive for this machine is downloaded and verified against its SHA256SUMS. <code>fips-exitd</code>, <code>fips-exit-payd</code> and the <code>fips-exit</code> script go to <code>/usr/local/sbin</code>, the units to <code>/etc/systemd/system</code>, as fips-exit's <code>install.sh</code> puts them. <code>fips-exit.service</code> is enabled and started; it serves nobody until you allow a client here. The payment service and the advert stay off until you turn them on.</p>
        {releases?.error && <ErrorNote>{releases.error}</ErrorNote>}
        <ResultNote r={result} />
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} busy={busy} title={`Install fips-exit ${latest?.version ?? ''}?`} confirmLabel="Install"
        body={<p>The exit starts at once with an empty client list, and sets its routes, NAT and firewall rules on this machine. It takes a minute.</p>}
        onConfirm={run} />
    </Card>
  );
}

const SECTIONS: { id: ExitSetting['section']; title: string; hint: string }[] = [
  { id: 'network', title: 'Network', hint: 'An empty field takes fips-exit\'s default, shown greyed.' },
  { id: 'access', title: 'Access', hint: '' },
  { id: 'paid', title: 'Selling access', hint: 'Read by the payment service, fips-exit-payd, when ACCESS is paid.' },
  { id: 'advert', title: 'Being found', hint: 'The advert that fips2go and fips-exit-pay find exits by: on Nostr, and on the local network.' },
];

/** /etc/fips-exit/config as a form: every key the page knows, the units that read them, and save. */
function Settings({ state, canEdit, helperVersion, installCommand, busy, onService, onSaved }: { state: ExitState; canEdit: boolean; helperVersion: number; installCommand: string; busy: boolean; onService: (unit: string, action: 'start' | 'stop' | 'restart' | 'enable' | 'disable') => void; onSaved: () => void }) {
  const toast = useToast();
  const schema = usePoll(() => api.get<ExitSetting[]>('/api/exit/settings'), [], 3600_000);
  const cfg = state.config;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [base, setBase] = useState(cfg.base);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<ExitConfigResult | null>(null);
  const dirty = Object.keys(draft).filter((k) => draft[k] !== (cfg.values[k] ?? ''));
  // The form follows the file until something is typed; once it is, the hash stays that of the file it was typed
  // over, so a file changed meanwhile (from a shell) is refused rather than overwritten.
  useEffect(() => { if (!dirty.length) setBase(cfg.base); }, [cfg.base, dirty.length]);
  const value = (k: string) => draft[k] ?? cfg.values[k] ?? '';
  const set = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const specs = useMemo(() => schema.data ?? [], [schema.data]);
  const byKey = useMemo(() => new Map(specs.map((x) => [x.key, x])), [specs]);
  const readers = new Set(dirty.flatMap((k) => byKey.get(k)?.readers ?? []));
  const restarts = [...(readers.has('exit') && state.unit?.active === 'active' ? ['fips-exit'] : []), ...(readers.has('payd') && state.payd?.active === 'active' ? ['fips-exit-payd'] : [])];
  const paid = value('ACCESS') === 'paid';

  const save = async () => {
    setSaving(true); setResult(null);
    try {
      const r = await withResult(adminApi.exitConfig(Object.fromEntries(dirty.map((k) => [k, value(k)])), base));
      setResult(r);
      if (r.ok) { toast('ok', r.changed === false ? 'Nothing changed' : `Settings saved${r.restarted?.length ? `, ${r.restarted.join(' and ')} restarted` : ''}${r.advert ? ', the advert runs now' : ''}`); setDraft({}); onSaved(); }
      else toast('err', r.error ?? 'Not saved');
    } catch (e) { toast('err', (e as Error).message); setResult({ ok: false, error: (e as Error).message }); }
    finally { setSaving(false); setConfirm(false); }
  };

  if (schema.error && !schema.data) return <ErrorNote>{schema.error}</ErrorNote>;
  if (!schema.data) return <Skeleton className="h-40 w-full" />;
  // An older helper refuses a new line for ADVERT_MDNS: only the default (no line) can be chosen until it is updated.
  const mdnsLocked = helperVersion < EXIT_MDNS_HELPER_VERSION;
  // fips-exit reads ADVERT_MDNS in any case.
  const mdnsOn = value('ADVERT_MDNS').toLowerCase() === 'on';
  const field = (x: ExitSetting) => {
    const v = value(x.key), changed = dirty.includes(x.key);
    const locked = x.key === 'ADVERT_MDNS' && mdnsLocked;
    const input = x.choices
      ? <select className="input" value={v} disabled={!canEdit || saving} onChange={(e) => set(x.key, e.target.value)}>
          <option value="">{`default (${x.choices[0]})`}</option>
          {x.choices.map((c) => <option key={c} value={c} disabled={locked && c !== v}>{c}</option>)}
          {v && !x.choices.includes(v) && <option value={v} disabled>{`${v} (as the file has it)`}</option>}
        </select>
      : <input className={`input ${/RELAYS|MINTS|CIDRS|UPSTREAMS|PACKAGES|SWEEP_TO|WAN|_IF/.test(x.key) ? 'mono text-xs' : ''}`} value={v} disabled={!canEdit || saving} placeholder={x.placeholder ?? ''} onChange={(e) => set(x.key, e.target.value)} spellCheck={false} autoComplete="off" />;
    return (
      <label key={x.key} className="grid gap-1 content-start">
        <span className="text-xs text-ink-3 flex items-center gap-2">{x.label} <span className="mono">{x.key}</span>{changed && <Chip tone="accent" dot={false}>changed</Chip>}</span>
        {input}
        <span className="text-xs text-ink-3">{x.help}</span>
        {locked && canEdit && <span className="text-xs text-ink-3">Choosing on or off needs helper v{EXIT_MDNS_HELPER_VERSION}: run <code>{installCommand}</code> on the node.</span>}
      </label>
    );
  };
  const unitRow = (label: string, unit: string, u: ExitUnit | null, why: string) => (
    <div className="flex flex-wrap items-center gap-2 text-sm mt-1">
      <span className="text-ink-2">{label}</span>
      {u ? <><StatusChip value={u.active} /><span className="text-xs text-ink-3">{u.enabled === 'enabled' ? 'starts at boot' : `${u.enabled} at boot`}</span></> : <Chip tone="neutral">not installed</Chip>}
      {canEdit && u && <span className="flex gap-2 ml-auto">
        {u.active === 'active'
          ? <button className="btn sm" disabled={busy} onClick={() => onService(unit, 'stop')}>Stop</button>
          : <button className="btn sm primary" disabled={busy} onClick={() => onService(unit, 'start')}>Start</button>}
        {u.enabled === 'enabled'
          ? <button className="btn sm ghost" disabled={busy} onClick={() => onService(unit, 'disable')}>Do not start at boot</button>
          : <button className="btn sm ghost" disabled={busy} onClick={() => onService(unit, 'enable')}>Start at boot</button>}
      </span>}
      <span className="text-xs text-ink-3 w-full">{why}</span>
    </div>
  );
  return (
    <Card title="Settings" hint={cfg.path} actions={canEdit && <div className="flex gap-2">
      {dirty.length > 0 && <button className="btn sm ghost" disabled={saving} onClick={() => { setDraft({}); setResult(null); }}><RotateCcw size={14} /> Discard</button>}
      <button className="btn sm primary" disabled={saving || !dirty.length} onClick={() => (restarts.length ? setConfirm(true) : void save())}>{saving ? 'Saving…' : 'Save'}</button>
    </div>}>
      {cfg.error && <ErrorNote>{cfg.path} could not be read: {cfg.error}</ErrorNote>}
      <ResultNote r={result} />
      {result?.restored && <p className="text-xs text-ink-3 mt-1">The previous settings are back in place{result.down?.length ? <>, but <b>{result.down.join(' and ')}</b> did not come back up with them either: see its journal (Logs)</> : ' and running'}.</p>}
      <div className="grid gap-6 mt-1">
        {SECTIONS.map((sec) => {
          const items = specs.filter((x) => x.section === sec.id);
          const folded = sec.id === 'paid' && !paid && !items.some((x) => value(x.key));
          return (
            <section key={sec.id} className="grid gap-3">
              <div><h3 className="text-sm font-medium">{sec.title}</h3>{sec.hint && <p className="text-xs text-ink-3">{sec.hint}</p>}</div>
              {folded ? <p className="text-xs text-ink-3">Set <span className="mono">ACCESS</span> to paid above to sell packages for Cashu tokens, Lightning or bitcoin. Read fips-exit's <a className="underline" href="https://github.com/fr34aky/fips-exit/blob/main/docs/selling-access.md" target="_blank" rel="noreferrer">Selling access</a> first: the wallet holds real money, and its seed is in <code>/var/lib/fips-exit-payd/seed</code>.</p>
                : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map(field)}</div>}
              {sec.id === 'paid' && !folded && unitRow('Payment service', 'fips-exit-payd', state.payd, 'fips-exit-payd sells the packages over the mesh; it runs only when ACCESS is paid.')}
              {sec.id === 'advert' && unitRow('Advert', 'fips-exit-advert', state.advert, 'The timer publishes the advert to the relays, and announces it on the local network, two minutes after it starts, then every hour.')}
              {sec.id === 'advert' && mdnsOn && <div className="flex flex-wrap items-center gap-2 text-sm mt-1">
                <span className="text-ink-2">Avahi</span>
                {state.avahi ? <StatusChip value={state.avahi.active} /> : <Chip tone="warn">not installed</Chip>}
                <span className="text-xs text-ink-3 w-full">{state.avahi?.active === 'active'
                  ? 'avahi-daemon answers for the announcement on the local network.'
                  : state.avahi?.active === 'unknown'
                    ? 'Whether avahi-daemon runs could not be read. The announcement on the local network needs it.'
                    : <>The announcement on the local network needs Avahi{state.avahi ? '\'s daemon running' : ' installed and running (its daemon is avahi-daemon)'}. Until then {value('ADVERT_RELAYS') ? 'the advert goes to the relays alone' : 'there is no advert at all, since no relays are set'}; the advert's journal says why.</>}</span>
              </div>}
              {sec.id === 'advert' && !mdnsOn && state.announced && <p className="text-xs text-ink-3 mt-1">
                An earlier advert is still announced on the local network (<code>/etc/avahi/services/fips-exit.service</code>): the advert's next run takes it away{state.advert?.active === 'active' ? '.' : <>. Its timer is stopped, so that run waits until it is started (a run also publishes to the relays set above).</>}
              </p>}
            </section>
          );
        })}
      </div>
      {cfg.other.length > 0 && <p className="text-xs text-ink-3 mt-4">Also in the file, kept as they are: <span className="mono">{cfg.other.join(', ')}</span>. Edit those from a shell.</p>}
      {canEdit && <p className="text-xs text-ink-3 mt-2">Saving writes only the changed lines; comments and other lines stay. The units that read a changed key are restarted if they run. If one does not come back up, the previous file is put back.</p>}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} busy={saving} title="Save and restart?" confirmLabel="Save"
        body={<p>{restarts.join(' and ')} read{restarts.length === 1 ? 's' : ''} {dirty.length === 1 ? 'this setting' : 'these settings'} when {restarts.length === 1 ? 'it starts' : 'they start'} and will be restarted.{restarts.includes('fips-exit') ? ' Clients lose their connections for a moment.' : ''}</p>}
        onConfirm={save} />
    </Card>
  );
}
