const stage = document.querySelector('.stage');
const log = document.querySelector('.log');
const broken = document.querySelector('.broken');
const brokenLauncher = document.querySelector('.broken-launcher');
let shown;
let logged = '';

const press = (name) => fetch(`/sim/${name}`, { method: 'POST' }).then(update);

function fake(title, note) {
  const element = document.createElement('div');
  element.className = 'fake';
  const small = document.createElement('small');
  small.textContent = note;
  element.append(title, small);
  return element;
}

function draw({ on, app, name }) {
  const key = on ? JSON.stringify(app) : 'off';
  if (key === shown) return;
  shown = key;
  stage.classList.toggle('dark', !on);
  if (!on) return stage.replaceChildren();
  if (app.NAME_SPACE === 4 && app.APP_ID === '17') {
    const frame = document.createElement('iframe');
    frame.src = app.MESSAGE;
    frame.addEventListener('load', () => frame.focus());
    return stage.replaceChildren(frame);
  }
  if (app.NAME_SPACE === 4 && app.APP_ID === '1') {
    const stock = document.createElement('div');
    stock.className = 'stock';
    stock.innerHTML = "Vizio's own home (simulated)<div>Sponsored</div><div>Recommended</div>";
    return stage.replaceChildren(stock);
  }
  stage.replaceChildren(fake(name || 'App', 'simulated app'));
}

async function update() {
  const state = await (await fetch('/sim/state')).json();
  draw(state);
  broken.checked = state.jellyfinBroken;
  brokenLauncher.checked = state.launcherBroken;
  const lines = state.events.map(({ at, type, detail }) => `${new Date(at).toLocaleTimeString()}  ${type}: ${detail}`);
  if (lines.join() === logged) return;
  logged = lines.join();
  log.replaceChildren(
    ...lines.reverse().map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }),
  );
}

function sendKey(key) {
  const frame = stage.querySelector('iframe');
  try {
    // Only our own page can be reached this way; click into the simulated Jellyfin to use it.
    frame.contentDocument.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  } catch {
    // another origin, or no web page showing
  }
}

function onKey(event) {
  const name = { h: 'home', p: 'power' }[event.key.toLowerCase()];
  if (name) press(name);
  else if (event.target.ownerDocument === document && /^(Arrow|Enter|Backspace)/.test(event.key)) {
    event.preventDefault();
    sendKey(event.key);
  }
}

document.addEventListener('keydown', onKey);
stage.addEventListener('load', (event) => event.target.contentDocument?.addEventListener('keydown', onKey), true);
document.body.addEventListener('click', ({ target }) => {
  if (target.dataset.press) press(target.dataset.press);
  if (target.dataset.key) sendKey(target.dataset.key);
  if (target.matches('button')) target.blur();
});
broken.addEventListener('change', () => press('break-jellyfin'));
brokenLauncher.addEventListener('change', () => press('break-launcher'));
setInterval(update, 150);
update();
