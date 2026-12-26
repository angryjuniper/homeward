---
name: Homeward
summary: >
  Homeward replaces the ad-filled home screen on a Vizio SmartCast TV with a clean one you control.
  A small server on your home network keeps an eye on the TV. When Vizio's home appears, the server tells
  the TV to open Homeward's page in its own built-in browser. Choosing a tile opens the real app.
  Nothing is installed on the TV and its firmware is untouched, so stopping the server brings
  Vizio's home straight back.
---

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo-light.svg" alt="" height="44">
  </picture>
  Homeward
</h1>

A clean, ad-free home screen for Vizio SmartCast TVs, with optional Jellyfin support.

An independent hobby project. Not made, endorsed or supported by VIZIO or any streaming service.

![Moving between apps, opening the library and starting Jellyfin with the remote](docs/images/demo.webp)

*Recorded in the included simulator, at the page's real speed.*

- Shows only the apps you choose, with the rest in a library one press away
- Comes back by itself after Home is pressed or the TV is turned on
- Changes nothing in the TV's firmware
- Plain JavaScript on Node.js, with no packages to install
- Includes a simulated TV, so you can try it and develop without a real one

## Screenshots

| Home | Library |
|---|---|
| ![Eight app tiles with Jellyfin highlighted](docs/images/home.webp) | ![Fifteen more apps under the heading Library](docs/images/library.webp) |
| **Opening an app** | **When something goes wrong** |
| ![The app's name filling the screen while it opens](docs/images/opening.webp) | ![A message saying that Jellyfin didn't open and why](docs/images/message.webp) |

Tiles show names until you [add logos](tv/logos/README.md).

## How it works

```
 Remote: Home ──> TV shows Vizio's home
                        │
 Homeward server ───────┤  asks the TV what is showing, several times a second
                        │  sees Vizio's home, tells the TV to open Homeward's page
                        v
                  TV shows Homeward ──> choose a tile ──> the server tells the TV to open that app
```

The server talks to the TV over SmartCast, the same local network interface that phone remotes use. You pair
once with a PIN shown on the TV. The page itself is an ordinary web page, opened by the TV's web launcher.

**What it can't do:** the Home button always opens Vizio's home first, and Homeward replaces it about 2 to 4
seconds later. [Making the switch less visible](#making-the-switch-less-visible) helps.

## Compatibility

| | |
|---|---|
| Tested on | One TV: P65Q9-J01, firmware 5.720.10.1-1 (Chromium 128) |
| May work on | Other SmartCast TVs with the web launcher. App launch codes can differ between models |
| Server | Any always-on machine on the same network with Node.js 22 or newer |
| Jellyfin | Optional. Needs [jellyfin-plugin-vizio](https://github.com/jsutcliff/jellyfin-plugin-vizio) |

The main-screen apps in the example settings have been opened on that TV. The library apps have not all been checked.

## Try it without a TV

```sh
npm run sim          # then open http://127.0.0.1:8787/sim/ and press Power
npm run chromium128  # optional, in a second terminal: the same page in the TV's browser version (Linux, macOS)
```

![The simulator: a TV showing the home screen, beside a clickable remote](docs/images/simulator.webp)

The simulator runs the real server. Only the TV and Jellyfin are pretend. `npm run record` uses it to remake the
pictures on this page.

## Set it up

It runs on anything that is always on and on the same network as the TV: a Raspberry Pi, a NAS, a home server or a
spare computer. It needs Node.js 22 or newer, about 90 MB of memory and very little processor time.

**[The install guide](docs/INSTALL.md) has the full steps** for a
[Raspberry Pi or Linux machine](docs/INSTALL.md#raspberry-pi-or-linux), [Docker](docs/INSTALL.md#docker),
[Proxmox](docs/INSTALL.md#proxmox) and a [Mac or Windows computer](docs/INSTALL.md#mac-or-windows). It also explains why a
[cloud server](docs/INSTALL.md#cloud-server) is rarely a good idea.

> [!IMPORTANT]
> Homeward was developed and is used in a Proxmox container. The Raspberry Pi, Mac, Windows and cloud steps were
> researched but **haven't been tested yet**. The guide says what was tested and how.

To try it from any computer first, reserve a fixed address for the TV in your router and work through these in order.
Each does a little more than the last. The address is an example.

```sh
npm run probe -- 192.168.1.50        # reads the TV's version details; changes nothing
cp config.example.json config.json   # then edit the TV and Jellyfin addresses
npm run pair                         # the TV shows a PIN
npm run try                          # opens the page once; press Home to leave it
npm start                            # the full experience
```

Not using Jellyfin? Remove `"jellyfin"` from `home` in `config.json`.

If something doesn't work, see [Help](docs/HELP.md).

## Using the remote

- **Down** from the bottom row opens the library. **Back** returns to the main screen.
- **Vizio Home**, at the end of the library, opens Vizio's own home and leaves it alone until you open
  an app from it, turn the TV off, or 15 minutes pass.

## Settings

Everything is in `config.json`:

| Setting | Meaning |
|---|---|
| `tv.host` | The TV's address |
| `server.port` | Port for the page, 8787 by default |
| `server.publicUrl` | The page's address as the TV sees it. Worked out automatically if `null` |
| `jellyfin.launchUrl` | The plugin's launch link, by network address rather than `localhost` |
| `timeZone` | For the clock, such as `Europe/London`. The server's own if `null` |
| `notifyUrl` | Where to send a note after a TV update, such as an [ntfy](https://ntfy.sh) topic |
| `home`, `library` | Which apps appear, in order. `server/apps.json` lists them |
| `apps` | Your own apps, or corrections, in the same form as `server/apps.json` |

Tiles show app names until you add logos, which belong to their owners and aren't included.
`tv/logos/README.md` explains where to get each one. To replace a whole tile, add an image to `artwork/`.

## Making the switch less visible

If you run a DNS blocker such as AdGuard Home or Pi-hole, point the TV at it and block these for the TV only:

```
images.vizio.com
prod.video.smartcasttv.com
```

Vizio's home then loads as mostly blank boxes, so the switch is much harder to notice. Don't block
`osu.vudip.vizio.com`, which serves the TV's updates.

## When Vizio updates the TV

Leave automatic updates on. After an update the server leaves Vizio's home up for two minutes, so you can see any
message, then opens its own page and checks that it loaded. If it didn't, Vizio's home stays until the TV
is next turned on. The outcome is in the log, at `/api/status`, and sent to `notifyUrl` if you set one.

Anyone who knows a public ntfy topic's name can read it, so pick one that is hard to guess.

## Security

Run it only on a trusted home network and never expose its port to the internet. Anyone who can reach the port
can open the listed apps on the TV, so limit it to the TV and your own devices if you have a firewall.
The pairing token stays in `data/auth.json` on the server and is never sent to the page.

## Development

```sh
npm run chromium128 -- --install-only   # once, so the browser tests can run
npm run chromium87 -- --install-only    # optional: the oldest engine supported
npm test
```

| Folder | Contents |
|---|---|
| `server/` | Talks to the TV, serves the page, watches for Home and for updates |
| `tv/` | The page the TV shows |
| `sim/` | The simulated TV and Jellyfin |
| `test/` | Tests, including the page in real browsers |
| `deploy/`, `compose.yaml` | Files for running it permanently |
| `docs/INSTALL.md`, `docs/HELP.md` | Installing it on different machines, and fixing problems |
| `docs/PLAN.md` | Design decisions, measurements and what is still untested |

### Versions

Releases follow [Semantic Versioning](https://semver.org) and are listed in `CHANGELOG.md`. While the version starts
with 0, a minor release may change settings.

- **Patch** (0.1.x): fixes
- **Minor** (0.x.0): new features, or changes to `config.json`
- **Major**: from 1.0.0, changes that break an existing setup

To release, add the version to `CHANGELOG.md` and commit it, then run:

```sh
npm version patch   # or minor, or major: runs the tests, updates package.json, commits and tags
git push --follow-tags
```

## Credits

The code is under the [MIT License](LICENSE). See `NOTICE.md` for the font and the projects whose research made
this possible. VIZIO and SmartCast are trademarks of their owner, used here only to say which TVs this works with.
