// Remakes the pictures in docs/images from the simulator: npm run record
// Needs the TV's engine: npm run chromium128 -- --install-only
// Tiles show app names here even if you have added logos or artwork, because those belong to their owners.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../server/config.js';
import { startSimulator } from '../sim/run.js';
import { openBrowser, sleep, until } from '../test/browser.js';
import { installedChromium } from './chromium.js';

const FRAME_MS = 1000 / 30;
const OUT = path.join(ROOT, 'docs', 'images');

/**
 * Runs inside the page, before its own code. Replaces its clock with one that only moves when step() is called, so
 * every frame is captured at the right moment however long capturing takes. The page's own animations are unchanged.
 */
function holdClock() {
  let now = 0;
  let id = 0;
  const timers = new Map();
  let frames = new Map();
  const started = new WeakMap();
  performance.now = () => now;
  window.setTimeout = (run, ms = 0) => (timers.set(++id, { run, due: now + ms }), id);
  window.setInterval = () => 0; // only the clock uses it
  window.clearTimeout = (key) => timers.delete(key);
  window.requestAnimationFrame = (run) => (frames.set(++id, run), id);
  window.cancelAnimationFrame = (key) => frames.delete(key);
  Date.prototype.toLocaleTimeString = () => '8:30 PM';
  window.step = (ms) => {
    // Hold animations that began since the last step at their first moment, then move everything on together.
    const hold = () => {
      for (const animation of document.getAnimations()) {
        if (started.has(animation)) continue;
        animation.pause();
        started.set(animation, now);
      }
    };
    hold();
    now += ms;
    for (const [key, { run, due }] of timers) if (due <= now) (timers.delete(key), run());
    const running = frames;
    frames = new Map();
    for (const run of running.values()) run(now);
    hold();
    for (const animation of document.getAnimations()) {
      const at = now - started.get(animation);
      if (at >= animation.effect.getComputedTiming().endTime) animation.finish();
      else animation.currentTime = at;
    }
  };
}

/** Also runs inside the page first: drops any logos and artwork from the data the server put there. */
function namesOnly() {
  const strip = () => {
    const element = document.querySelector('#data');
    if (!element) return;
    const data = JSON.parse(element.textContent);
    for (const app of [...data.home, ...data.library]) app.logo = app.artwork = null;
    element.textContent = JSON.stringify(data);
  };
  document.addEventListener('readystatechange', strip, { once: true });
}

/* Animated WebP: the browser encodes each frame, and this puts them in one file. */

const uint = (value, bytes) => Buffer.from(Array.from({ length: bytes }, (_, i) => (value >>> (8 * i)) & 255));
const chunk = (name, body) => Buffer.concat([Buffer.from(name), uint(body.length, 4), body, Buffer.alloc(body.length % 2)]);

/** The picture itself, without the file header and colour profile around it. */
function picture(webp) {
  const parts = [];
  for (let at = 12; at < webp.length; ) {
    const size = webp.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (['ALPH', 'VP8 ', 'VP8L'].includes(webp.toString('latin1', at, at + 4))) parts.push(webp.subarray(at, end));
    at = end;
  }
  return Buffer.concat(parts);
}

function animate(frames, width, height) {
  const size = [uint(width - 1, 3), uint(height - 1, 3)];
  const body = Buffer.concat([
    Buffer.from('WEBP'),
    chunk('VP8X', Buffer.concat([uint(2, 4), ...size])), // 2: animated
    chunk('ANIM', Buffer.concat([uint(0xff000000, 4), uint(0, 2)])), // 0: loops forever
    ...frames.map(({ webp, ms }) =>
      chunk('ANMF', Buffer.concat([uint(0, 6), ...size, uint(ms, 3), uint(2, 1), picture(webp)])), // 2: replaces the last frame
    ),
  ]);
  return Buffer.concat([Buffer.from('RIFF'), uint(body.length, 4), body]);
}

/* Recording */

const chromium = installedChromium(128);
if (!chromium) throw new Error('Get the browser first: npm run chromium128 -- --install-only');
const capture = async (page, quality) =>
  Buffer.from((await page.send('Page.captureScreenshot', { format: 'webp', quality })).data, 'base64');
const save = (name, data) => {
  fs.writeFileSync(path.join(OUT, name), data);
  console.log(`${name}  ${Math.round(data.length / 1024)} KB`);
};

/** Opens the page with its clock held. */
async function openHeld(options) {
  const sim = await startSimulator({ port: 0 });
  const browser = await openBrowser(chromium, options);
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${holdClock})();(${namesOnly})();` });
  await browser.goto(sim.url);
  await until(() => browser.evaluate('typeof step === "function" && (step(20), Boolean(document.body?.dataset.ready))'), 'the page');
  const step = (ms) => browser.evaluate(`step(${ms})`);
  return {
    sim,
    browser,
    step,
    async settle(ms = 1500) {
      for (let at = 0; at < ms; at += 50) await step(50);
    },
    close: async () => (await browser.close(), await sim.close()),
  };
}

async function stills() {
  const page = await openHeld({ width: 1280, height: 720 });
  const { browser, sim, settle } = page;
  const shot = async (name) => (await settle(), save(`${name}.webp`, await capture(browser, 90)));
  await shot('home');
  await browser.press('ArrowDown', 'ArrowDown', 'ArrowRight');
  await shot('library');
  await browser.press('Backspace');
  await settle();
  sim.jellyfin.failWith = "Couldn't reach the TV";
  await browser.press('Enter');
  await until(async () => (await page.step(20), browser.evaluate(`Boolean(document.querySelector('.notice.on'))`)), 'the message');
  await shot('message');
  sim.jellyfin.failWith = null;
  await browser.press('Enter');
  await shot('opening');
  await page.close();
}

async function demo() {
  const scale = 0.75;
  const page = await openHeld({ width: 1280, height: 720, scale });
  await page.settle();
  const frames = [];
  const film = async (ms) => {
    for (let left = Math.round(ms / FRAME_MS); left > 0; left--) {
      const webp = await capture(page.browser, 68);
      const last = frames.at(-1);
      if (last?.webp.equals(webp)) last.count++;
      else frames.push({ webp, count: 1 });
      await page.step(FRAME_MS);
    }
  };
  await film(900);
  for (const [key, ms] of [
    ['ArrowRight', 420], ['ArrowRight', 420], ['ArrowRight', 800],
    ['ArrowDown', 700], ['ArrowLeft', 420], ['ArrowLeft', 900],
    ['ArrowDown', 1100], ['ArrowRight', 420], ['ArrowDown', 420], ['ArrowRight', 1000],
    ['Backspace', 1200], ['Enter', 1300],
  ]) {
    await page.browser.press(key);
    await film(ms);
  }
  await page.close();
  let shown = 0;
  let written = 0;
  const timed = frames.map(({ webp, count }) => {
    shown += count * FRAME_MS;
    const ms = Math.round(shown) - written; // rounding never adds up to a drift
    written += ms;
    return { webp, ms };
  });
  save('demo.webp', animate(timed, 1280 * scale, 720 * scale));
  console.log(`demo: ${(written / 1000).toFixed(1)} s, ${frames.length} different frames`);
}

/** The simulator itself, in real time. */
async function simulator() {
  const sim = await startSimulator({ port: 0, tvOptions: { launchDelayMs: 300 } });
  const browser = await openBrowser(chromium, { width: 1320, height: 644 });
  await browser.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${namesOnly})();` });
  await browser.goto(`${sim.url}sim/`);
  await until(() => browser.evaluate(`location.pathname === '/sim/' && document.readyState === 'complete'`), 'the simulator');
  await browser.evaluate(`document.querySelector('[data-press="power"]').click()`);
  await until(() => browser.evaluate(`Boolean(document.querySelector('iframe')?.contentDocument?.body?.dataset.ready)`), 'the page');
  await browser.evaluate(`document.querySelector('[data-key="ArrowRight"]').click()`);
  await sleep(1500);
  save('simulator.webp', await capture(browser, 88));
  await browser.close();
  await sim.close();
}

fs.mkdirSync(OUT, { recursive: true });
await Promise.all([stills(), demo(), simulator()]);
