// Stands in for a Jellyfin server running jellyfin-plugin-vizio. Like the plugin, it answers 200
// even when the launch fails, and builds the TV's URL from the address used to call it.
import http from 'node:http';
import { SmartCast } from '../server/smartcast.js';

export class MockJellyfin {
  constructor(mockTv) {
    this.failWith = null;
    this.tv = new SmartCast({ host: '127.0.0.1', port: mockTv.port, authToken: mockTv.token });
    this.server = http.createServer(async (req, res) => {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      if (req.url === '/Vizio/Launch') {
        let message = this.failWith;
        if (!message) {
          await this.tv.launchPage(`http://${req.headers.host}/web/`);
          message = 'Launched on the TV.';
        }
        return res.end(`<!doctype html><body><p>${message}</p><a href="">Launch again</a></body>`);
      }
      if (req.url.startsWith('/web/')) {
        return res.end('<!doctype html><title>Jellyfin</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#101010;color:#00a4dc;font:600 6vw sans-serif">Jellyfin (simulated)</body>');
      }
      res.statusCode = 404;
      res.end();
    });
  }

  async listen(port = 0) {
    await new Promise((resolve) => this.server.listen(port, '127.0.0.1', resolve));
    this.launchUrl = `http://127.0.0.1:${this.server.address().port}/Vizio/Launch`;
    return this;
  }

  close() {
    this.tv.close();
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(resolve));
  }
}
