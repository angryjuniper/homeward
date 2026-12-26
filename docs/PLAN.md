# Plan

Target: Vizio P65Q9-J01, firmware 5.720.10.1-1. Updated 2026-12-26.

## Decisions

**Build our own rather than fork.** The first version of this plan recommended adopting
[free-my-vizio](https://github.com/andyboulle/free-my-vizio). The Jellyfin tile, the hidden library and
simulation-first development would each have meant reworking it, and what remains is small. Its
research is still the basis for how this project talks to the TV.

**Build for Chrome 128.** The TV's browser identifies itself as Chrome 128 (web engine Conjure 128.1.9.3, firmware
5.720.10.1-1). The same model [reported Chrome 87 in 2022](https://github.com/selwin/python-user-agents/issues/121), so
Vizio's updates do raise the engine. Tests run in 128, in 87 as a floor, and in a current Chromium.

**Paint once, then only move and fade.** The TV's processor is the limit, not its engine. Tiles are drawn in
advance and scaled by the graphics chip, and a test fails if moving the focus ever causes layout. Measured in
Chromium 128 with a 6x slower processor, redrawing per button press fell from about 30 ms to 1 ms, and page
load from about 240 ms to 135 ms. On the TV itself, full-screen see-through layers were the real cost: making the
glow one solid layer that changes after the tile settles raised fast navigation from 37 to 47 fps.

**Leave Vizio's updates on, and watch for them.** No off switch turned up, security fixes aren't labelled, and
updates can't be rolled back. `server/updates.js` steps aside after an update, checks that our page still
loads, and otherwise leaves Vizio's home in place.

**No root, no firmware changes.** Everything uses the TV's own pairing and web launcher.

## Limits that can't be designed away

- Home always opens Vizio's home first. On the real TV ours is ready 2.4-3.6 s
  later. The server's share is about 0.5 s; the TV's browser then takes 1-2 s just to ask for the page.
- The server must be running. Without it the TV behaves as it did before.
- The TV has no way to list installed apps, so the library is a chosen list. The Vizio Home tile
  reaches everything else.

## Making the flash less visible

Blocking the TV's lookups of `images.vizio.com` and `prod.video.smartcasttv.com` (with AdGuard, for the TV only)
leaves Vizio's home with blank boxes, which makes the flash almost unnoticeable. App launching, Netflix and YouTube
playback still work. Leave `osu.vudip.vizio.com` alone: it serves the TV's updates.

## What the simulation can't tell us

| Unknown | Why it matters | Settled by |
|---|---|---|
| Library app launch codes | They come from another model's catalog; the eight home apps are confirmed | Opening each app |
| Behaviour after hours in standby | Some TVs drop off the network | `npm start`, overnight |
| Jellyfin playback formats and HDR | Depends on the TV's browser | Playing real files |

## Trial on the TV

Before starting, reserve a fixed IP address for the TV in the router, and use Quick Start rather than
Eco mode if the TV offers the choice.

| Step | Check | Result |
|---|---|---|
| `probe` | Prints model and web engine version | P65Q9-J01, Conjure 128.1.9.3 |
| `pair` | TV shows a PIN; token saved | Works |
| `try` | Page fills the screen, nothing cut off at the edges | |
| `try` | Arrows, OK and Back work; note the printed timings | Buttons answer in 20 ms; 47-55 fps |
| `try` | `http://<server>:8787/api/status` shows Chrome 128 | Chrome 128, 1280x720 at 1.5x |
| `try` | Jellyfin opens signed in | |
| `try` | Apple TV, Crunchyroll, Disney+, HBO Max, Hulu, Netflix and YouTube each open | The TV switches app for each. Netflix needed a start-up message |
| `start` | Our page returns after Home; note how long Vizio's home shows | 2.4-3.6 s |
| `start` | Our page returns after power-on, both after 5 minutes and after a night off | Works after 30 seconds; longer untested |
| `start` | A film in Jellyfin and in one other app plays without interruption | |
| `start` | HDMI inputs are left alone | |
| `start` | After Vizio's next update: its message is visible, then our page returns | |

## After the trial

1. Fix what the trial finds, and copy any differences into the simulated TV so tests cover them.
2. Run the server at boot. Done: `deploy/`.
3. Reduce tracking: turn off Viewing Data and turn on Limit Ad Tracking in the TV's settings. A 2026 study
   reportedly found a Vizio TV still sending data after opting out
   ([coverage](https://tech.yahoo.com/cybersecurity/articles/researchers-turned-off-tracking-vizio-150843694.html)),
   so DNS blocking is worth considering. Block one domain at a time; blocking `vizio.com` outright may
   break apps.

## If the TV disappoints

A streaming box that sends its audio to the TV avoids Vizio's home altogether. The Roku Streambar isn't a
substitute: it plays sound only through its own speakers.
