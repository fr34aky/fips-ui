// The one GitHub request fips-ui makes unauthenticated: a repository's newest release. The self-update check and
// the public-domains install share it, so the token, the timeout and the rate-limit hint live here once.
export interface GhRelease { tag_name?: string; html_url?: string; published_at?: string; body?: string }

export async function fetchLatestRelease(repo: string): Promise<GhRelease> {
  const headers: Record<string, string> = { 'user-agent': 'fips-ui', accept: 'application/vnd.github+json' };
  if (process.env.FIPS_UI_GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.FIPS_UI_GITHUB_TOKEN}`;
  const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}${r.status === 403 ? ' (rate limit? set FIPS_UI_GITHUB_TOKEN)' : ''}`);
  return r.json() as Promise<GhRelease>;
}

export interface Release { tag: string; version: string; url: string; publishedAt: string }
export interface Releases { repo: string; latest: Release | null; error?: string; checkedAt: number }
const RELEASE_TTL_MS = 6 * 3600_000, RELEASE_ERROR_TTL_MS = 60_000;

/**
 * A repository's newest release (vX.Y.Z only), checked at most every six hours (a minute after an error) unless
 * forced, and one request at a time. `what` names the project in the error the page shows.
 */
export function releaseWatch(repo: string, what: string): (force?: boolean, fetchJson?: (repo: string) => Promise<unknown>) => Promise<Releases> {
  let releases: Releases | null = null;
  let pending: Promise<Releases> | null = null;
  return (force = false, fetchJson = fetchLatestRelease) => {
    const ttl = releases?.error ? RELEASE_ERROR_TTL_MS : RELEASE_TTL_MS;
    if (!force && releases && Date.now() - releases.checkedAt < ttl) return Promise.resolve(releases);
    pending ??= (async () => {
      try {
        const j = await fetchJson(repo) as GhRelease;
        if (!j.tag_name || !/^v\d+\.\d+\.\d+$/.test(j.tag_name)) throw new Error(`unexpected release tag ${JSON.stringify(j.tag_name)}`);
        releases = { repo, latest: { tag: j.tag_name, version: j.tag_name.slice(1), url: j.html_url ?? `https://github.com/${repo}/releases`, publishedAt: j.published_at ?? '' }, checkedAt: Date.now() };
      } catch (e) {
        // 404: the repository has published no release (yet); anything else is a failed check.
        const msg = (e as Error).message;
        releases = { repo, latest: releases?.latest ?? null, error: /answered 404/.test(msg) ? `${what} has no release on GitHub yet` : `could not check for a new ${what} release: ${msg}`, checkedAt: Date.now() };
      } finally { pending = null; }
      return releases!;
    })();
    return pending;
  };
}
