# Changelog

Versions follow [Semantic Versioning](https://semver.org).

## 0.2.0 - 2026-12-26

- Install guide for Raspberry Pi, Linux, Docker, Proxmox, Mac, Windows and cloud servers, saying which were tested
- Help page for fixing common problems
- `compose.yaml` for Docker
- The systemd service finds Node.js wherever it is installed
- Logo and browser icon
- Screenshots and an animation in the README, remade with `npm run record`
- The tests say so when the browser can't start, instead of hanging

No settings changed. To update an existing Linux install, also copy `deploy/homeward.service` to `/etc/systemd/system/`
again and run `sudo systemctl daemon-reload`.

## 0.1.0 - 2026-12-26

First release, running on a real P65Q9-J01.

- Home screen with your chosen apps and a library
- Returns by itself after Home is pressed or the TV is turned on
- Opens Jellyfin through jellyfin-plugin-vizio
- Watches for TV updates and checks that the page still loads after each one
- Tiles show app names, or logos you add yourself; see `tv/logos/README.md`
- Simulated TV and Jellyfin for trying it out and testing
- systemd service and an install script for Proxmox containers, which also copies your own logos and artwork
- MIT License
