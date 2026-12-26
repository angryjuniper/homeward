// Downloads an old Chromium and opens a page in it, to see what the TV would show:
//   node scripts/chromium.js 128   the TV's engine on firmware 5.720 (Conjure 128)
//   node scripts/chromium.js 87    the same model in 2022, kept as the oldest engine we support
// Both are out of date and insecure, so use them for local pages only.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/config.js';

const SNAPSHOTS = 'https://commondatastorage.googleapis.com/chromium-browser-snapshots';
const RELEASES = 'https://storage.googleapis.com/chrome-for-testing-public/128.0.6613.137';
const MAC_APP = 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
// version -> system -> [download, program inside it]
const BUILDS = {
  128: {
    'linux-x64': [`${RELEASES}/linux64/chrome-linux64.zip`, 'chrome-linux64/chrome'],
    'darwin-arm64': [`${RELEASES}/mac-arm64/chrome-mac-arm64.zip`, `chrome-mac-arm64/${MAC_APP}`],
    'darwin-x64': [`${RELEASES}/mac-x64/chrome-mac-x64.zip`, `chrome-mac-x64/${MAC_APP}`],
  },
  87: {
    'linux-x64': [`${SNAPSHOTS}/Linux_x64/812847/chrome-linux.zip`, 'chrome-linux/chrome'],
    'darwin-arm64': [`${SNAPSHOTS}/Mac/812851/chrome-mac.zip`, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'],
    'darwin-x64': [`${SNAPSHOTS}/Mac/812851/chrome-mac.zip`, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'],
  },
};
const folder = (version) => path.join(ROOT, '.cache', `chromium-${version}`);
const build = (version) => BUILDS[version]?.[`${process.platform}-${process.arch}`];

/** Path to that version's browser if it has been downloaded, or null. */
export function installedChromium(version) {
  const file = build(version) && path.join(folder(version), build(version)[1]);
  return file && fs.existsSync(file) ? file : null;
}

async function install(version) {
  if (!build(version)) throw new Error(`No Chromium ${version} build for this system. Use Linux (x64) or macOS.`);
  const [url] = build(version);
  console.log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  fs.mkdirSync(folder(version), { recursive: true });
  const zip = path.join(folder(version), 'chromium.zip');
  fs.writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  const { status } = spawnSync('unzip', ['-q', '-o', zip, '-d', folder(version)], { stdio: 'inherit' });
  fs.rmSync(zip);
  if (status !== 0) throw new Error('Could not unpack the download. Is "unzip" installed?');
}

if (process.argv[1] === import.meta.filename) {
  const [version, target = 'http://127.0.0.1:8787/sim/'] = process.argv.slice(2);
  if (!installedChromium(version)) await install(version);
  if (target !== '--install-only') {
    const profile = path.join(folder(version), 'profile');
    const options = [`--user-data-dir=${profile}`, '--no-first-run', `--app=${target}`];
    spawn(installedChromium(version), options, { stdio: 'inherit' });
  }
}
