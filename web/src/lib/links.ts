// Links whose address comes from elsewhere: a release or commit page from GitHub, or anything a managed node
// answers through the Node manager. No imports, so that test/links.test.ts can load this file under Node.

/** Where the release and commit pages the server looks up are (api.github.com answers with these). */
export const GITHUB: readonly string[] = ['github.com'];

/**
 * `url` as a link target, or null when it is to be shown as text. Only an absolute https: URL qualifies, and
 * with `hosts` only one on those hosts. A relative URL would open a page in this dashboard's own origin (a managed
 * node could point at its own answers through the proxy), and javascript:, data: and the like never qualify.
 */
export function remoteHref(url: unknown, hosts?: readonly string[]): string | null {
  if (typeof url !== 'string') return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; } // no base: a relative URL does not parse
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (hosts && !hosts.includes(u.hostname)) return null;
  return u.href;
}
