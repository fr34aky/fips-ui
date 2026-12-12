// The frontend's rule for links whose address comes from a managed node or a release lookup (web/src/lib/links.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GITHUB, remoteHref } from '../web/src/lib/links.ts';

test('remoteHref: absolute https: URLs only', () => {
  assert.equal(remoteHref('https://github.com/fr34aky/fips-ui/releases/tag/v0.20.0'), 'https://github.com/fr34aky/fips-ui/releases/tag/v0.20.0');
  assert.equal(remoteHref('https://example.org/x?y=1#z'), 'https://example.org/x?y=1#z');
  for (const u of [
    // Relative: would open a page of this dashboard's own origin, e.g. a managed node's answer through the proxy.
    '/api/fleet/nodes/npub1xxx/api/notes', 'api/notes', '//evil.example/x', '?x=1', '#top', '',
    'javascript:alert(1)', ' javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x',
    'http://github.com/fr34aky/fips-ui', 'file:///etc/passwd', 'ftp://github.com/x', 'blob:https://github.com/x',
    'https://user:pass@github.com/x', 'https://', 'not a url',
  ]) assert.equal(remoteHref(u), null, u);
  for (const v of [undefined, null, 42, {}, ['https://github.com/']]) assert.equal(remoteHref(v), null, String(v));
});

test('remoteHref: release and commit pages held to github.com', () => {
  assert.equal(remoteHref('https://github.com/jmcorgan/fips/commit/abc', GITHUB), 'https://github.com/jmcorgan/fips/commit/abc');
  assert.equal(remoteHref('https://GitHub.com/x', GITHUB), 'https://github.com/x');
  for (const u of ['https://github.com.evil.example/x', 'https://evil.example/github.com', 'https://gist.github.com/x', 'https://github.com@evil.example/x', 'http://github.com/x', '/releases'])
    assert.equal(remoteHref(u, GITHUB), null, u);
});
