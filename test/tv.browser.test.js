// Drives the TV page in real browsers, at both screen sizes seen on SmartCast TVs.
// Get the TV's engine with `npm run chromium128 -- --install-only`, and the same for chromium87. Set MODERN_CHROMIUM to the path of
// a current Chrome or Chromium to test that too. Set SHOTS to a folder to save screenshots.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { installedChromium } from '../scripts/chromium.js';
import { startSimulator } from '../sim/run.js';
import { openBrowser, sleep, until } from './browser.js';

const BROWSERS = {
  'Chromium 128': installedChromium(128),
  'Chromium 87': installedChromium(87),
  'current Chromium': process.env.MODERN_CHROMIUM,
};
const SCREENS = [
  { width: 1280, height: 720, scale: 1.5 },
  { width: 1920, height: 1080, scale: 1 },
];

describe('TV page', { concurrency: true }, () => {
  for (const [name, executable] of Object.entries(BROWSERS)) {
    for (const screen of SCREENS) {
      test(`${name} at ${screen.width}x${screen.height}`, { skip: !executable && 'not installed' }, async (t) => {
        const sim = await startSimulator({ port: 0, tvOptions: { launchDelayMs: 1500 } });
        let page;
        t.after(async () => (await page?.close(), await sim.close())); // also if the browser doesn't start
        page = await openBrowser(executable, screen);
        const shot = async (label) => {
          if (!process.env.SHOTS) return;
          await sleep(1000); // let transitions finish
          await page.screenshot(path.join(process.env.SHOTS, `${name.replace(' ', '-')}-${screen.width}-${label}.png`));
        };
        const load = async () => {
          await page.goto(sim.url);
          await until(() => page.evaluate('Boolean(document.body && document.body.dataset.ready)'), 'the page');
        };
        /** The one tile drawn as focused, or a list if that isn't exactly one. */
        const focused = () =>
          page.evaluate(`(() => {
            const lit = Array.from(document.querySelectorAll('.tile')).filter(
              (tile) => tile.matches('.focused') && getComputedStyle(tile.querySelector('.card'), '::after').opacity > 0.9);
            return lit.length === 1 ? lit[0].dataset.id : lit.map((tile) => tile.dataset.id);
          })()`);
        const focusIs = (id) => until(async () => (await focused()) === id, `${id} to be highlighted`, 2000);
        /** Ids of tiles that are cut off by, or outside, the 3% every TV may crop. */
        const cropped = (section) =>
          page.evaluate(`Array.from(document.querySelectorAll('[data-page="${section}"] .tile')).filter((tile) => {
            const { left, top, right, bottom } = tile.getBoundingClientRect();
            return left < innerWidth * 0.03 || top < innerHeight * 0.03 || right > innerWidth * 0.97 || bottom > innerHeight * 0.97;
          }).map((tile) => tile.dataset.id)`);
        const overflowing = () =>
          page.evaluate(`Array.from(document.querySelectorAll('.tile')).filter((tile) => {
            const { firstElementChild: first, lastElementChild: last } = tile.querySelector('.mark');
            const width = last.getBoundingClientRect().right - first.getBoundingClientRect().left;
            return !(width > 0 && width < tile.getBoundingClientRect().width * 0.88);
          }).map((tile) => tile.dataset.id)`);

        await load();
        await focusIs('jellyfin');
        await sleep(400);
        assert.deepEqual(await cropped('home'), []);
        assert.deepEqual(await overflowing(), []);
        await shot('home');

        // Moving must only transform and fade what is already painted, or it stutters on the TV.
        await page.send('Performance.enable');
        const layouts = async () => (await page.send('Performance.getMetrics')).metrics.find(({ name }) => name === 'LayoutCount').value;
        const before = await layouts();
        await page.press('ArrowRight', 'ArrowDown');
        await focusIs('hulu');
        await sleep(300);
        assert.equal((await layouts()) - before, 0, 'moving the focus caused layout');
        await page.press('ArrowDown');
        await focusIs('peacock');
        await sleep(700);
        assert.deepEqual(await cropped('library'), []);
        await shot('library');
        await page.press('Backspace');
        await focusIs('jellyfin');

        // A failed launch explains itself and gives control back.
        sim.jellyfin.failWith = "Couldn't reach the TV: simulated";
        await page.press('Enter');
        await until(() => page.evaluate(`document.querySelector('.notice.on')?.textContent`), 'the message');
        assert.match(await page.evaluate(`document.querySelector('.notice').textContent`), /^Jellyfin didn't open\. .*simulated\.$/);
        await shot('failure');
        await page.press('ArrowRight');
        await focusIs('apple-tv');

        // A launch covers the screen at once, and the app is remembered for next time.
        await page.press('Enter');
        await until(() => page.evaluate(`Boolean(document.querySelector('.curtain.on'))`), 'the curtain');
        await until(() => sim.tv.launches.some(({ NAME_SPACE, APP_ID }) => NAME_SPACE === 3 && APP_ID === '4'), 'the launch');
        await page.press('ArrowRight');
        assert.equal(await focused(), 'apple-tv', 'focus moved during a launch');
        await shot('opening');
        await load();
        await focusIs('apple-tv');

        const status = await (await fetch(`${sim.url}api/status`)).json();
        assert.equal(status.page.width, screen.width);
        const unexpected = page.errors.filter((error) => !/502/.test(error)); // the failure provoked above
        assert.deepEqual(unexpected, []);
      });
    }
  }
});
