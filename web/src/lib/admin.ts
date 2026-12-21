// Client for the node-management API (server/admin.ts).
import { api } from './api';

export interface HelperFeatures { config: boolean; hosts: boolean; services: boolean; firewall: 'nft' | 'pf' | 'none'; guard: 'nft' | 'pf' | 'none' }
export interface HelperInfo { available: boolean; version: number | null; error?: string; managementCapable: boolean; features?: HelperFeatures; serviceManager?: string; configPath?: string; pubdom?: { server: boolean; resolver: boolean } }
/** How the helper is installed: setup-local.sh sets up a service only under systemd, elsewhere the helper alone. */
export const helperInstallCommand = (serviceManager?: string) => (!serviceManager || serviceManager === 'systemd' ? 'sudo ./deploy/setup-local.sh' : 'sudo ./deploy/install-upgrade-helper.sh');
/** Helper version with the public-domains verbs (server/admin.ts). */
export const PUBDOM_HELPER_VERSION = 11;
/** Helper version that installs and updates fips-pub-domains from its releases. */
export const PUBDOM_INSTALL_HELPER_VERSION = 12;
export interface PubdomInstallResult { ok: boolean; side?: string; version?: string; unit?: string; active?: boolean; setup?: string; restarted?: string[]; error?: string; detail?: string }
export interface PubdomResult { ok: boolean; changed?: boolean; restarted?: boolean; file?: string; error?: string; detail?: string }
/** Helper version with the exit-node verbs (server/admin.ts). */
export const EXIT_HELPER_VERSION = 14;
/** Helper version that installs and updates fips-exit, writes its settings and drives its other two units. */
export const EXIT_MANAGE_HELPER_VERSION = 15;
/** Helper version that writes ADVERT_MDNS (server/admin.ts). */
export const EXIT_MDNS_HELPER_VERSION = 16;
/** Helper version that writes OPERATOR (server/admin.ts). */
export const EXIT_OPERATOR_HELPER_VERSION = 19;
/** Helper version with exit-report, what fips-exit's read commands say (server/admin.ts). */
export const EXIT_REPORT_HELPER_VERSION = 21;
/** Helper version that writes UPLINK_MBIT; an older one refuses the line. */
export const EXIT_UPLINK_HELPER_VERSION = 22;
/** The fips-exit whose read commands take --json (server/exit.ts REPORT_SINCE). */
export const EXIT_REPORT_SINCE = '0.12.0';
/** What fips-exit's read commands say (server/exit.ts ExitReport), each whole or with why not. */
export type Reported<T> = { ok: true; value: T } | { ok: false; error: string };
export interface ExitTraffic { packets: number; bytes: number }
export interface ExitStatusReport {
  daemon: boolean; table: boolean; tun: { device: string; fromClients: ExitTraffic; toClients: ExitTraffic } | null;
  clients: number; countsWanted: boolean; counting: boolean; counts: { address: string; name: string | null; fromClient: number; toClient: number }[] | null;
  access: string; paid: { accounts: number | null; port: number | null; answering: boolean; page: string | null; why: string | null } | null;
}
export interface ExitMint { url: string; state: string; holds: number; underWay: number; sold: number; paidOut: number; invoices: boolean | null; chain: boolean | null; full: boolean }
export interface ExitWalletReport { mints: ExitMint[]; cap: number | null; sweepTo: string | null; sweepAbove: number | null }
export interface ExitOrder { order: string; state: string; created: number; buyer: string; offer: string; sat: number; paidSat: number; feeSat: number; package: string | null; mint: string; method: string }
export interface ExitPackage { package: string; standing: string; granted: number; usedIn: number; usedOut: number; until: number | null; members: string[]; label: string }
export interface ExitReportResult {
  /** Whether the wallet, orders and packages were asked for: ACCESS=paid when it was read. */
  paid: boolean; at: number;
  /** How old the reading was when the server answered it, in ms, by the server's clock. */
  age: number;
  /** The orders and packages are the first 500 at most (newest first); total says how many there were. */
  reports: { status?: Reported<ExitStatusReport>; wallet?: Reported<ExitWalletReport>; orders?: Reported<{ orders: ExitOrder[]; total: number }>; packages?: Reported<{ packages: ExitPackage[]; total: number }> };
}
/** What the advert's last run did, as fips-exit keeps it (server/exit.ts AdvertRun). */
export interface AdvertList { name: string; about: string; listAt: number; id: string; exits: string[]; namesThisExit: boolean }
export interface AdvertSays { uplinkMbit: number | null; upPermille: number | null; activePackages: number | null }
export interface AdvertRun {
  at: number; advertised: boolean; why: string | null; event: { id: string; npub: string | null; createdAt: number; expires: number; access: string; says: AdvertSays | null } | null;
  relays: Record<string, string>; lan: string | null; operator: { npub: string; answered: boolean; list: AdvertList | null; relays: Record<string, string> } | null;
}
export interface ExitClient { address: string; inner: string; name: string; served: boolean }
export interface ExitUnit { active: string; enabled: string }
export interface ExitConfig { path: string; base: string; values: Record<string, string>; other: string[]; error?: string }
export interface ExitState {
  installed: boolean; unit: ExitUnit | null; payd: ExitUnit | null; advert: ExitUnit | null; avahi: ExitUnit | null; announced: boolean; operatorLeft: boolean; version: string | null;
  clients: ExitClient[]; clientsFile: string; config: ExitConfig; canInstall: boolean; advertRun: AdvertRun | null; advertRunError?: string; error?: string;
}
/** One key of /etc/fips-exit/config as the page edits it (server/exit.ts EXIT_SETTINGS). */
export interface ExitSetting { key: string; section: 'network' | 'access' | 'paid' | 'advert'; label: string; help: string; placeholder?: string; choices?: string[]; readers: Array<'exit' | 'payd'> }
export interface ExitResult { ok: boolean; detail?: string; error?: string }
export interface ExitInstallResult { ok: boolean; version?: string; active?: boolean; restarted?: string[]; error?: string; detail?: string }
export interface ExitConfigResult { ok: boolean; changed?: boolean; restarted?: string[]; /** the advert was started at once (helper v16) */ advert?: boolean; restored?: boolean; /** units that did not come back up after the rollback either */ down?: string[]; keys?: string[]; error?: string; detail?: string }
export interface ConfigBackup { id: string; size: number; mtime: number }
export interface ApplyResult { ok: boolean; changed?: boolean; restarted?: boolean; backup_id?: string; rolled_back?: boolean; restored_healthy?: boolean; error?: string; journal?: string }
export type RuleSource = { kind: 'any' } | { kind: 'npub'; npub: string; label?: string; addr?: string } | { kind: 'prefix'; prefix: string; label?: string };
export interface FirewallRule { proto: 'tcp' | 'udp'; ports: string; sources: RuleSource[]; comment?: string; tag?: string }
export interface Dropin { name: string; content: string; size: number; mtime: number; managed: boolean }
export interface FirewallState {
  /** nftables (Linux) or pf (FreeBSD, macOS), and where the drop-ins live. */
  backend?: 'nft' | 'pf'; dropinDir?: string; dropinExt?: string;
  status: { unitActive: boolean; unitEnabled: string; tableLoaded: boolean; summary: { dropPackets: number; dropBytes: number; rules: number } | null; pfEnabled?: boolean; anchorReferenced?: boolean; anchor?: string; tun?: string; anchorTun?: string; staleInterface?: boolean } | { error: string };
  unit: { active: string; sub: string; unitFileState?: string; since?: number } | null;
  managedRules: FirewallRule[];
  dropins: Dropin[];
}
export interface DropinResult { ok: boolean; error?: string; detail?: string; reloaded?: boolean }

export const adminApi = {
  status: (refresh = false) => api.get<{ helper: HelperInfo; busy: string | null }>(`/api/admin/status${refresh ? '?refresh=1' : ''}`),
  config: () => api.get<{ yaml: string; base: string; backups: ConfigBackup[]; path: string }>('/api/admin/config'),
  backup: (id: string) => api.get<{ id: string; yaml: string }>(`/api/admin/config/backup?id=${encodeURIComponent(id)}`),
  apply: (yaml: string, restart: boolean, base: string) => api.post<ApplyResult>('/api/admin/config', { yaml, restart, base }),
  restore: (id: string) => api.post<ApplyResult>('/api/admin/config/restore', { id }),
  firewall: () => api.get<FirewallState>('/api/admin/firewall'),
  /** The last reading; null while the first is still under way (the server answers within 8 seconds). */
  exitReport: () => api.get<ExitReportResult | { reading: true }>('/api/admin/exit/report').then((r) => ('reading' in r ? null : r)),
  saveRules: (rules: FirewallRule[]) => api.post<DropinResult>('/api/admin/firewall/rules', { rules }),
  saveDropin: (name: string, content: string) => api.post<DropinResult>('/api/admin/firewall/dropin', { name, content }),
  deleteDropin: (name: string) => api.post<DropinResult>('/api/admin/firewall/dropin/delete', { name }),
  service: (unit: string, action: 'start' | 'stop' | 'restart' | 'reload' | 'enable' | 'disable') => api.post<{ ok: boolean; active: boolean; enabled: string }>('/api/admin/service', { unit, action }),
  address: (npub: string) => api.get<{ npub: string; address: string }>(`/api/admin/address?npub=${encodeURIComponent(npub)}`),
  // The exit node (docs/exit-node.md): the client list, through the helper.
  exitAdd: (who: string, name?: string) => api.post<ExitResult>('/api/admin/exit/client', { who, ...(name ? { name } : {}) }),
  exitRemove: (address: string) => api.post<ExitResult>('/api/admin/exit/client/remove', { who: address }),
  exitInstall: (tag?: string) => api.post<ExitInstallResult>('/api/admin/exit/install', tag ? { tag } : {}),
  exitUpdate: (tag?: string) => api.post<ExitInstallResult>('/api/admin/exit/update', tag ? { tag } : {}),
  exitConfig: (set: Record<string, string>, base: string) => api.post<ExitConfigResult>('/api/admin/exit/config', { set, base }),
  // Public domains (docs/public-domains.md): files through the helper, actions over the control sockets.
  pubdomZone: (file: string, content: string, base: string) => api.post<PubdomResult>('/api/admin/pubdom/zone', { file, content, base }),
  pubdomZoneDelete: (file: string) => api.post<PubdomResult>('/api/admin/pubdom/zone/delete', { file }),
  pubdomConfig: (side: 'server' | 'resolver', yaml: string, base: string, restart: boolean) => api.post<PubdomResult>('/api/admin/pubdom/config', { side, yaml, base, restart }),
  pubdomInstall: (side: 'server' | 'resolver', tag?: string) => api.post<PubdomInstallResult>('/api/admin/pubdom/install', { side, ...(tag ? { tag } : {}) }),
  pubdomUpdate: (tag?: string) => api.post<PubdomInstallResult>('/api/admin/pubdom/update', tag ? { tag } : {}),
  pubdomAction: <T = unknown>(side: 'server' | 'resolver', command: 'publish' | 'check-dns' | 'forget' | 'flush', domain?: string) => api.post<{ ok: boolean; result: T }>('/api/admin/pubdom/action', { side, command, ...(domain ? { domain } : {}) }),
};

/** 422 answers carry a structured result; surface it instead of a bare error string. */
export async function withResult<T>(p: Promise<T>): Promise<T> {
  try { return await p; }
  catch (e) {
    const err = e as Error & { status?: number; body?: unknown };
    if (err.status === 422 && err.body) return err.body as T;
    throw e;
  }
}
