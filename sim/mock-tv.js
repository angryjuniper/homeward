// A stand-in for the TV's SmartCast API, including the awkward behaviour reported from real sets:
// Vizio's home showing after power-on and Home, a delay before a launched app appears, one stray
// "home" reading while powering off, and an API that can vanish in standby.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import https from 'node:https';

const tls = (name) => fs.readFileSync(new URL(`./tls/${name}`, import.meta.url));
export const VIZIO_HOME = { NAME_SPACE: 4, APP_ID: '1', MESSAGE: '{"app":"home","bundle":"bundles/home"}' };
const STANDBY = { NAME_SPACE: 345, APP_ID: '707', MESSAGE: 'dtv-system://power' };

export class MockTv extends EventEmitter {
  constructor({ token = 'sim-token', pin = '1234', launchDelayMs = 400, powerOffMs = 300 } = {}) {
    super();
    Object.assign(this, { token, pin, launchDelayMs, powerOffMs });
    this.on_ = false;
    this.app = STANDBY;
    this.asleep = false; // when true the API doesn't answer, as in deep standby
    this.brokenApps = new Set(); // "nameSpace/appId" launches that are accepted but never open
    this.launches = [];
    this.versions = { firmware: '5.720.10.1-1', conjure: '128.1.9.3', home: '26.09.01.21' };
    this.server = https.createServer({ key: tls('test-key.pem'), cert: tls('test-cert.pem') }, (req, res) => this.#handle(req, res));
  }

  async listen(port = 0) {
    await new Promise((resolve) => this.server.listen(port, '127.0.0.1', resolve));
    this.port = this.server.address().port;
    return this;
  }

  close() {
    clearTimeout(this.launchTimer);
    clearTimeout(this.powerTimer);
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(resolve));
  }

  #show(app) {
    this.app = app;
    this.emit('change');
  }

  get isOn() {
    return this.on_;
  }

  pressPower() {
    clearTimeout(this.launchTimer);
    clearTimeout(this.powerTimer);
    if (this.on_) {
      this.#show(VIZIO_HOME); // still reports "on" for a moment
      this.powerTimer = setTimeout(() => {
        this.on_ = false;
        this.#show(STANDBY);
      }, this.powerOffMs);
    } else {
      this.on_ = true;
      this.asleep = false;
      this.#show(VIZIO_HOME);
    }
  }

  /** As a real one does: turns the TV off if it's on, then installs. */
  installUpdate(versions) {
    if (this.on_) this.pressPower();
    Object.assign(this.versions, versions);
  }

  pressHome() {
    if (!this.on_) return;
    clearTimeout(this.launchTimer);
    this.#show(VIZIO_HOME);
  }

  launch(app) {
    this.launches.push(app);
    if (this.brokenApps.has(`${app.NAME_SPACE}/${app.APP_ID}`)) return;
    clearTimeout(this.launchTimer);
    this.launchTimer = setTimeout(() => this.on_ && this.#show(app), this.launchDelayMs);
  }

  async #handle(req, res) {
    if (this.asleep) return; // never answers
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = text ? JSON.parse(text) : {};
    const reply = (extra = {}, result = 'SUCCESS', status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ STATUS: { RESULT: result, DETAIL: result }, ...extra }));
    };

    switch (`${req.method} ${req.url}`) {
      case 'GET /state/device/power_mode':
        return reply({ ITEMS: [{ CNAME: 'power_mode', VALUE: this.on_ ? 1 : 0 }] });
      case 'GET /state/device/deviceinfo': {
        const { firmware, ...BINARIES } = this.versions;
        return reply({ ITEMS: [{ VALUE: { MODEL_NAME: 'SIMULATED', SYSTEM_INFO: { VERSION: firmware }, BINARIES } }] });
      }
      case 'PUT /pairing/start':
        this.pairing = { deviceId: body.DEVICE_ID, token: 4321 };
        return reply({ ITEM: { PAIRING_REQ_TOKEN: 4321, CHALLENGE_TYPE: 1 } });
      case 'PUT /pairing/pair':
        if (body.RESPONSE_VALUE !== this.pin || body.PAIRING_REQ_TOKEN !== this.pairing?.token || body.DEVICE_ID !== this.pairing.deviceId) {
          return reply({}, 'CHALLENGE_INCORRECT');
        }
        return reply({ ITEM: { AUTH_TOKEN: this.token } });
    }
    if (req.headers.auth !== this.token) return reply({}, 'REQUIRES_PAIRING', 403);
    switch (`${req.method} ${req.url}`) {
      case 'GET /app/current':
        return reply({ ITEM: { TYPE: 'T_APP_V1', VALUE: this.app } });
      case 'PUT /app/launch':
        this.launch(body.VALUE);
        return reply();
      default:
        return reply({}, 'URI_NOT_FOUND', 404);
    }
  }
}
