import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const AUTH_FILE = path.join(ROOT, 'data', 'auth.json');
export const VERSIONS_FILE = path.join(ROOT, 'data', 'tv-versions.json');

const BUILT_IN_APPS = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'apps.json'), 'utf8'));

export function loadConfig(file = path.join(ROOT, 'config.json')) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    throw new Error(`No config at ${file}. Copy config.example.json to config.json and edit it.`);
  }
  try {
    return resolveConfig(JSON.parse(raw));
  } catch (error) {
    throw new Error(`Problem in ${file}: ${error.message}`);
  }
}

export function resolveConfig(input) {
  const apps = { ...BUILT_IN_APPS, ...input.apps };
  const config = {
    tv: { port: 7345, ...input.tv },
    server: { port: 8787, publicUrl: null, ...input.server },
    jellyfin: { launchUrl: null, ...input.jellyfin },
    timeZone: input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
    takeover: input.takeover ?? {},
    updates: input.updates ?? {},
    notifyUrl: input.notifyUrl || null,
    apps,
    home: input.home ?? [],
    library: input.library ?? [],
  };
  if (!config.tv.host) throw new Error('"tv.host" is missing');
  if (!config.home.length) throw new Error('"home" needs at least one app');
  const listed = [...config.home, ...config.library];
  for (const id of listed) {
    if (!Object.hasOwn(apps, id)) throw new Error(`unknown app "${id}"`);
    if (listed.indexOf(id) !== listed.lastIndexOf(id)) throw new Error(`"${id}" is listed twice`);
  }
  if (listed.includes('jellyfin') && !URL.canParse(config.jellyfin.launchUrl ?? '')) {
    throw new Error('"jellyfin.launchUrl" must be the plugin\'s launch link');
  }
  if (config.notifyUrl && !URL.canParse(config.notifyUrl)) throw new Error('"notifyUrl" must be a web address');
  return config;
}

/** The plugin builds the TV's address from the one used to call it, so "localhost" would break it. */
export function jellyfinWarning(config) {
  if (!config.jellyfin.launchUrl) return null;
  const { hostname } = new URL(config.jellyfin.launchUrl);
  const isLoopback = (host) => host === 'localhost' || host === '[::1]' || host.startsWith('127.');
  if (!isLoopback(hostname) || isLoopback(config.tv.host)) return null;
  return `jellyfin.launchUrl uses "${hostname}", which the TV can't open. Use the server's LAN address.`;
}

export function readAuth(file = AUTH_FILE) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function writeAuth(auth, file = AUTH_FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(auth, null, 2), { mode: 0o600 });
}
