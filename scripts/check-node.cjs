// The npm pre-hook of install:all, build, dev, dev:server, dev:web, start and test: stops them with a clear message
// when Node is too old, instead of a stack trace from deep inside Vite or Node's TypeScript loader. CommonJS and plain syntax on purpose, so the
// check itself runs on any old Node (Debian 12 and Ubuntu 24.04 ship 18). Same rule as deploy/setup-local.sh and
// "engines" in package.json: Node strips TypeScript without a flag from 22.18 and 23.6, and in every 24+.
var parts = process.versions.node.split('.');
var maj = Number(parts[0]);
var min = Number(parts[1]);
if (!(maj >= 24 || (maj === 23 && min >= 6) || (maj === 22 && min >= 18))) {
  console.error('fips-ui needs Node.js 22.18+, 23.6+ or 24+; this is ' + process.version + ' (' + process.execPath + ').');
  console.error('Distribution packages are often older (Debian 12 and Ubuntu 24.04 ship 18): install a current Node');
  console.error('from nodesource.com, or with nvm or mise. Then delete web/node_modules and run npm run install:all again.');
  console.error('See "Requirements" in docs/systems.md, and docs/install.md for each system.');
  process.exit(1);
}
