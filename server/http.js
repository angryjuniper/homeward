// Serves the TV page and the small API behind it.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROOT } from './config.js';

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const ARTWORK_TYPES = ['.png', '.jpg', '.webp'];
const MAX_BODY = 4096;
const TV_ROOT = path.join(ROOT, 'tv');
// Pages opened in the TV's browser can reach device functions, so nothing third-party may load.
const PAGE_POLICY = "default-src 'self'; object-src 'none'; frame-ancestors 'self'";

export function sendFile(res, root, name, csp = PAGE_POLICY) {
  const file = path.join(root, path.normalize(`/${name}`));
  const type = TYPES[path.extname(file)];
  let data;
  try {
    data = type && fs.readFileSync(file);
  } catch {
    // falls through to 404
  }
  if (!data) return sendJson(res, 404, { error: 'Not found' });
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Security-Policy': csp });
  res.end(data);
}

export function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new Error('Request too large');
  }
  return text ? JSON.parse(text) : {};
}

function artworkFor(id, root) {
  const extension = ARTWORK_TYPES.find((ext) => fs.existsSync(path.join(root, id + ext)));
  return extension ? `/artwork/${id}${extension}` : null;
}

/** Logos aren't part of the project (see tv/logos/README.md), so any of them can be missing. */
function logoFor(id, root) {
  const file = path.join(root, `${id}.svg`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

/**
 * @param {object} options
 * @param {(id: string) => Promise<void>} options.open opens an app on the TV
 * @param {() => object} options.status
 * @param {() => string|null} options.notice a message for the page to show when it opens
 * @param {(page: object) => void} options.onHello called when the TV page loads
 * @param {(speed: object) => void} options.onSpeed called with timings when `measure` is on
 * @param {boolean} [options.measure] ask the page to time itself
 * @param {(req, res, pathname: string) => boolean} [options.extra] extra routes, used by the simulator
 */
export function createServer({ config, open, status, notice, onHello, onSpeed, measure = false, extra, artworkRoot = path.join(ROOT, 'artwork'), logoRoot = path.join(TV_ROOT, 'logos') }) {
  const describe = (id) => {
    const { name, look } = config.apps[id];
    const artwork = artworkFor(id, artworkRoot);
    const logo = look.logo && !artwork ? logoFor(id, logoRoot) : null;
    return { id, name, look, artwork, logo };
  };
  /** The page with its data, styles and script already inside, so the TV can draw it without asking for more. */
  const homePage = () => {
    const data = {
      home: config.home.map(describe),
      library: config.library.map(describe),
      now: Date.now(),
      timeZone: config.timeZone,
      measure,
      notice: notice(),
    };
    const json = JSON.stringify(data).replace(/</g, '\\u003c'); // so nothing in it can end the script element
    const read = (name) => fs.readFileSync(path.join(TV_ROOT, name), 'utf8');
    const style = read('style.css');
    // app.js imports only nav.js, so the two can simply be joined.
    const script = read('nav.js').replace(/^export /gm, '') + read('app.js').replace(/^import .* from '\.\/nav\.js';\n/m, '');
    const html = read('index.html')
      .replace(/(id="data">)/, (tag) => tag + json)
      .replace('<style>', (tag) => tag + style)
      .replace('<script type="module">', (tag) => tag + script);
    const hash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
    return { html, policy: `${PAGE_POLICY}; style-src 'self' ${hash(style)}; script-src 'self' ${hash(script)}` };
  };

  let requestedAt = 0; // when the TV last asked for the page
  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://homeward');
      if (extra?.(req, res, pathname)) return;

      if (req.method === 'GET') {
        if (pathname === '/') {
          requestedAt = Date.now();
          const { html, policy } = homePage();
          res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store', 'Content-Security-Policy': policy });
          return res.end(html);
        }
        if (pathname === '/api/status') return sendJson(res, 200, status());
        if (pathname.startsWith('/artwork/')) return sendFile(res, artworkRoot, pathname.slice('/artwork/'.length));
        return sendFile(res, TV_ROOT, decodeURIComponent(pathname));
      }

      // Browsers won't send a custom header cross-site without permission, so this stops other
      // websites open on the network from opening apps on the TV.
      if (req.method !== 'POST' || !req.headers['x-homeward']) return sendJson(res, 403, { error: 'Not allowed' });

      if (pathname === '/api/hello') {
        const { userAgent, width, height, pixelRatio, timing } = await readJson(req);
        const loadMs = Date.now() - requestedAt;
        onHello({ userAgent: String(userAgent), width, height, pixelRatio, loadMs, timing, at: new Date().toISOString() });
        return sendJson(res, 200, {});
      }
      if (pathname === '/api/speed') {
        const speed = await readJson(req);
        onSpeed(Object.fromEntries(['presses', 'medianMs', 'worstMs', 'frames', 'late'].map((key) => [key, Math.round(speed[key])])));
        return sendJson(res, 200, {});
      }
      const id = /^\/api\/open\/([\w-]+)$/.exec(pathname)?.[1];
      if (!id || ![...config.home, ...config.library].includes(id)) return sendJson(res, 404, { error: 'Not found' });
      try {
        await open(id);
        return sendJson(res, 200, {});
      } catch (error) {
        return sendJson(res, 502, { error: error.message });
      }
    } catch (error) {
      if (!res.headersSent) sendJson(res, 400, { error: error.message });
    }
  });
}
