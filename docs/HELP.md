# Help

## Look at the log first

It says what the TV is doing and what went wrong.

| Installed with | Command |
|---|---|
| Raspberry Pi, Linux | `journalctl -u homeward -n 50` |
| Docker | `docker compose logs --tail 50` |
| Proxmox | `pct exec 114 -- journalctl -u homeward -n 50` |
| Mac or Windows | It's in the window where you started it. On a Mac that starts it by itself: `/tmp/homeward.log` |

Normal use looks like this: `tv vizio-home`, `takeover opening our home`, `tv ours`, `page ready …`.

`http://<server>:8787/api/status` shows the same information in a browser.

## It won't start

| Message | What to do |
|---|---|
| `No config at …` | Copy `config.example.json` to `config.json` in the project folder |
| `Problem in … config.json` | The rest of the message names the mistake. A missing or extra comma is the usual one |
| `Not paired with the TV yet` | Pair first: `node server/pair.js`, run the way your [install section](INSTALL.md) shows |
| `No network yet` | Normal for a few seconds at start-up. If it stays, check the machine's network |
| `EADDRINUSE` | Something else uses port 8787. Change `server.port`, or in Docker the first number in `ports` |
| `EACCES` or `permission denied` about `data` | The user running Homeward must own `data/`. Docker: `sudo chown 1000 data`. Linux: `sudo chown -R homeward: data` |
| `node: No such file or directory`, or a syntax error | Node.js is missing or older than 22. Check with `node --version` |

## It can't reach the TV

`TV not reachable`, or `tv unreachable` in the log:

1. Is the TV on? Some TVs leave the network when off. If yours offers **Quick Start** and **Eco mode**, choose Quick Start.
2. Has the TV's address changed? Reserve it in the router and check `tv.host`.
3. Are both on the same network, and not a guest one?
4. Test it with `node server/probe.js 192.168.1.50`, using your TV's address. It should print the model.

`pairing needed or PIN incorrect`, or `tv needs-pairing`: pair again, then restart Homeward.

## Vizio's home stays on the screen

- **The log says `takeover`, but the page never appears.** The TV can't open Homeward's address. Look for `Serving http://…`
  in the log and open that address on your phone, on the same Wi-Fi.
  - If the phone can't open it either, a firewall is probably blocking port 8787.
  - In Docker, `server.publicUrl` must be the Docker machine's address, not one starting with 172.
- **The log says `paused`.** That's on purpose, and the message says why:
  - You opened **Vizio Home** from the library. It ends when you open an app, turn the TV off, or after 15 minutes.
  - The TV has just been updated. It waits two minutes so you can see any message.
  - It took over five times in a minute, so something keeps closing the page. It tries again after five minutes.
- **There is nothing new in the log.** Homeward has stopped, or the computer running it is asleep.

**Vizio's home shows for 2 to 4 seconds first.** That's normal and can't be removed, but it can be made
[less visible](../README.md#making-the-switch-less-visible).

## An app doesn't open

- **One app:** launch codes can differ between TV models. Open the app once from Vizio's own home, in case it needs
  installing or signing in to. If it still fails, please open an issue with the app's name and your TV's model.
- **Jellyfin:** the message on the screen says what failed.
  - *didn't answer*: check `jellyfin.launchUrl`. It must use the Jellyfin server's network address, not `localhost`.
  - *plugin is not installed*: install [jellyfin-plugin-vizio](https://github.com/jsutcliff/jellyfin-plugin-vizio).

## Other questions

**The clock is wrong.** Set `timeZone` in `config.json`, such as `"Europe/London"`, and restart.

**The tiles show names, not logos.** Logos belong to their owners, so they aren't included.
[Add them yourself](../tv/logos/README.md).

**How do I remove it?** Stop it as your [install section](INSTALL.md) shows. The TV goes straight back to Vizio's
home, because nothing was installed on it. Then delete the project folder, and undo any DNS changes you made.

**I moved it to another machine.** Copy `config.json` and the `data` folder, and there is no need to pair again. Update
`publicUrl` if you set it. Don't leave two copies running, or they will compete for the TV.

## Asking for help

[Open an issue](https://github.com/angryjuniper/homeward/issues) with your TV's model and firmware (from
`node server/probe.js`), how you installed Homeward, and the last lines of the log.

**Never post `data/auth.json`.** It lets anyone on your network control the TV. Check `config.json` for private
addresses before sharing it, especially `notifyUrl`.
