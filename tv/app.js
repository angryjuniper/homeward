import { COLUMNS, move } from './nav.js';

const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const REPEAT_MS = 110; // slows a held arrow to a pace the eye can follow
const GLOW_DELAY_MS = 220; // waits for the tile to settle, since the TV can't do both smoothly at once
const GLOW_FADE_MS = 450;
const GLOW_STRENGTH = 0.42;
const GROUND = '#08090b'; // as --ground in style.css
const APP_TIMEOUT_MS = 12000; // the TV closes this page when an app opens, so still being here means it didn't
const LAST_APP = 'last-app';

const $ = (selector, root = document) => root.querySelector(selector);
const pages = $('.pages');
const curtain = $('.curtain');
const notice = $('.notice');
const canvas = $('.glow').getContext('2d', { alpha: false });

const data = JSON.parse($('#data').textContent); // the server fills this in, which saves a round trip
const clockOffset = data.now - Date.now();
const tiles = {}; // { home: [element], library: [element] }
let at = { page: 'home', index: 0 };
let opening = false;
let rows; // how the library scrolls; measured once, because measuring while moving is slow

const appAt = ({ page, index }) => data[page][index];

async function post(path, body = {}) {
  const response = await fetch(path, { method: 'POST', headers: { 'X-Homeward': '1' }, body: JSON.stringify(body) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
}

/* Tiles */

/** Black or white, whichever is readable on `hex`. */
function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#0f0f0f' : '#ffffff';
}

function paint(element, { name, artwork, logo, look }) {
  if (artwork) {
    element.style.backgroundImage = `url("${artwork}")`;
    return element.replaceChildren();
  }
  element.style.backgroundImage = `linear-gradient(165deg, ${look.from}, ${look.to})`;
  const mark = document.createElement('div');
  mark.className = 'mark';
  if (logo) {
    mark.innerHTML = logo; // a local file from tv/logos
    mark.style.setProperty('--logo', `${look.logo}%`);
  }
  if (look.word || !logo) {
    const word = document.createElement('span');
    word.textContent = look.word || name;
    word.style.color = look.ink || inkOn(look.from);
    word.style.fontWeight = look.weight || 700;
    word.style.letterSpacing = `${look.track ?? -0.02}em`;
    word.style.fontSize = `${look.size || 1}em`;
    mark.append(word);
  }
  element.replaceChildren(mark);
}

function createTile(app, position) {
  const tile = document.createElement('button');
  tile.className = 'tile';
  tile.dataset.id = app.id;
  tile.tabIndex = -1;
  tile.setAttribute('aria-label', app.name);
  const card = document.createElement('div');
  card.className = 'card';
  paint(card, app);
  tile.append(card);
  tile.addEventListener('click', () => {
    focus(position);
    open();
  });
  return tile;
}

function render(page) {
  tiles[page] = data[page].map((app, index) => createTile(app, { page, index }));
  $(`[data-page="${page}"] .grid`).replaceChildren(...tiles[page]);
}

/** Drawn just after home appears, or as soon as it's needed. */
function renderLibrary() {
  if (tiles.library) return;
  render('library');
  measureRows();
}

/* Focus */

let glowTimer;
let glowFrame;
let glowing = null; // the [red, green, blue] now on screen

function drawGlow(color) {
  glowing = color;
  const { width, height } = canvas.canvas;
  const rgb = color.map(Math.round).join();
  const light = canvas.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, `rgba(${rgb},${GLOW_STRENGTH})`);
  light.addColorStop(1, `rgba(${rgb},0)`);
  canvas.setTransform(1, 0, 0, 1, 0, 0);
  canvas.fillStyle = GROUND;
  canvas.fillRect(0, 0, width, height);
  canvas.setTransform(width * 0.95, 0, 0, height * 0.92, width / 2, height * 1.12); // rises from below the screen
  canvas.fillStyle = light;
  canvas.fillRect(-1, -2, 2, 2);
}

function glow(hex) {
  const to = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  clearTimeout(glowTimer);
  cancelAnimationFrame(glowFrame);
  if (!glowing) return drawGlow(to);
  glowTimer = setTimeout(() => {
    const from = glowing;
    const start = performance.now();
    let odd = false;
    const step = () => {
      const progress = Math.min(1, (performance.now() - start) / GLOW_FADE_MS);
      odd = !odd; // every other frame is plenty for a slow fade
      if (odd || progress === 1) drawGlow(from.map((value, i) => value + (to[i] - value) * progress));
      if (progress < 1) glowFrame = requestAnimationFrame(step);
    };
    step();
  }, GLOW_DELAY_MS);
}

function measureRows() {
  const count = Math.ceil(tiles.library.length / COLUMNS.library);
  const pitch = count > 1 ? tiles.library[COLUMNS.library].offsetTop - tiles.library[0].offsetTop : 0;
  const visible = pitch ? Math.max(1, Math.floor($('.viewport').clientHeight / pitch)) : count;
  rows = { count, pitch, visible };
}

function scrollLibrary() {
  const row = at.page === 'library' ? Math.floor(at.index / COLUMNS.library) : 0;
  const top = Math.max(0, Math.min(row - rows.visible + 1, rows.count - rows.visible));
  $('.viewport .grid').style.transform = `translateY(${-top * rows.pitch}px)`;
}

function focus(position) {
  if (position.page === 'library') renderLibrary();
  tiles[at.page][at.index].classList.remove('focused');
  at = position;
  pages.classList.toggle('library', at.page === 'library');
  if (rows) scrollLibrary();
  tiles[at.page][at.index].classList.add('focused');
  tiles[at.page][at.index].focus({ preventScroll: true }); // for screen readers
  glow(appAt(at).look.glow);
}

/* Opening apps */

let noticeTimer;
function say(message) {
  notice.textContent = message;
  notice.classList.add('on');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('on'), 6000);
}

async function open() {
  if (opening) return;
  opening = true;
  const app = appAt(at);
  const tile = tiles[at.page][at.index];
  localStorage.setItem(LAST_APP, app.id);
  notice.classList.remove('on');
  tile.classList.add('pressed');
  paint(curtain, app);
  void curtain.offsetWidth; // start the transition from the freshly painted state
  curtain.classList.add('on');

  const reopen = (message) => {
    curtain.classList.remove('on');
    tile.classList.remove('pressed');
    opening = false;
    say(message);
  };
  try {
    await post(`/api/open/${app.id}`);
    setTimeout(() => reopen(`${app.name} didn't open. Try again.`), APP_TIMEOUT_MS);
  } catch (error) {
    reopen(`${app.name} didn't open. ${error.message}.`);
  }
}

/* Remote */

let lastMove = 0;
document.addEventListener('keydown', (event) => {
  const direction = KEYS[event.key];
  const back = event.key === 'Backspace' || event.key === 'Escape';
  if (!direction && !back && event.key !== 'Enter') return;
  event.preventDefault();
  if (opening) return;

  if (direction) {
    if (event.repeat && event.timeStamp - lastMove < REPEAT_MS) return;
    lastMove = event.timeStamp;
    focus(move(at, direction, { home: data.home.length, library: data.library.length }));
  } else if (event.repeat) {
    // a held OK or Back counts once
  } else if (back) {
    focus({ page: 'home', index: at.page === 'home' ? 0 : homeIndex() });
  } else {
    open();
  }
});

/* Start */

const homeIndex = () => Math.max(0, data.home.findIndex((app) => app.id === localStorage.getItem(LAST_APP)));

function tickClock() {
  // The TV's own clock can be wrong, so follow the server's.
  const format = { hour: 'numeric', minute: '2-digit', timeZone: data.timeZone };
  $('.clock').textContent = new Date(Date.now() + clockOffset).toLocaleTimeString('en-US', format);
}

/** Milliseconds from the start of loading to each step. */
function loadTiming() {
  const [page] = performance.getEntriesByType('navigation');
  const files = performance.getEntriesByType('resource').map(({ responseEnd }) => responseEnd);
  const steps = { asked: page.requestStart, page: page.responseEnd, files: Math.max(0, ...files), ready: performance.now() };
  return Object.fromEntries(Object.entries(steps).map(([step, ms]) => [step, Math.round(ms)]));
}

render('home');
$('.hint').hidden = !data.library.length;
focus({ page: 'home', index: homeIndex() });
if (data.notice) say(data.notice);
tickClock();
setInterval(tickClock, 5000);

// Everything else waits until the TV has drawn the page.
requestAnimationFrame(() =>
  setTimeout(() => {
    const timing = loadTiming();
    renderLibrary();
    addEventListener('resize', () => (measureRows(), scrollLibrary()));
    document.body.dataset.ready = 'true';
    post('/api/hello', {
      userAgent: navigator.userAgent,
      width: innerWidth,
      height: innerHeight,
      pixelRatio: devicePixelRatio,
      timing,
    }).catch(() => {});
  }),
);
if (data.measure) import('/measure.js').then(({ measure }) => measure((speed) => post('/api/speed', speed)));
