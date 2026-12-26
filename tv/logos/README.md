# App logos

The logos belong to the companies behind the apps, so they aren't included. Without them each tile shows the app's
name, and everything else works the same. To use logos, add them to this folder yourself. Git ignores them.

## Adding a logo

1. Open the source in the table below and download the raw SVG file.
2. Save it here under the name in the first column.
3. Open it in a text editor and make two changes, unless the table says *keep*:
   - **viewBox:** replace the `viewBox` in the `<svg ...>` tag. This trims the empty space around the logo.
   - **Colour:** delete every `fill="..."` and `style="..."`, then add `fill="<colour>"` to the `<svg ...>` tag.
4. Press Home on the TV, or reload the simulator, to see it. No restart is needed.

For example, `plex.svg` starts like this before and after:

```
<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
<svg role="img" viewBox="0 6.41 24 11.18" fill="#ebaf00" xmlns="http://www.w3.org/2000/svg">
```

| Save as | Source | viewBox | Colour |
|---|---|---|---|
| `jellyfin.svg` | [Jellyfin](https://github.com/jellyfin/jellyfin-ux/blob/master/logos/SVG/jellyfin-horizontal--color-on-dark.svg) | keep | keep |
| `apple-tv.svg` | [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/appletv.svg) | `0 6.12 24 11.75` | `#fff` |
| `crunchyroll.svg` | [selfh.st icons](https://github.com/selfhst/icons/blob/main/svg/crunchyroll.svg) | `0 3.3 512 505.2` | `#fff` |
| `disney-plus.svg` | [selfh.st icons](https://github.com/selfhst/icons/blob/main/svg/disney-plus-light.svg) | `0 117.2 512 277.6` | `#fff` |
| `hbo-max.svg` | [selfh.st icons](https://github.com/selfhst/icons/blob/main/svg/hbo-max.svg) | `0 71.5 512 369` | `#fff` |
| `hulu.svg` | [selfh.st icons](https://github.com/selfhst/icons/blob/main/svg/hulu.svg) | `0 171.6 512 168.9` | `#04160d` |
| `netflix.svg` | [Gil Barbara's logos](https://github.com/gilbarbara/logos/blob/main/logos/netflix.svg) | keep | `#e50914` |
| `youtube.svg` | [Gil Barbara's logos](https://github.com/gilbarbara/logos/blob/main/logos/youtube.svg) | `0 0 512 114.5` | keep |
| `prime-video.svg` | [theSVG](https://github.com/glincker/thesvg/blob/main/public/icons/prime-video/default.svg) | keep | `#fff` |
| `peacock.svg` | [theSVG](https://github.com/glincker/thesvg/blob/main/public/icons/peacock/default.svg) | keep | keep |
| `paramount-plus.svg` | [theSVG](https://github.com/glincker/thesvg/blob/main/public/icons/paramount/default.svg) | `0 0 117.4 27` | `#fff` |
| `espn.svg` | [theSVG](https://github.com/glincker/thesvg/blob/main/public/icons/espn/default.svg) | `0.6 0.3 553.3 136.7` | `#fff` |
| `youtube-tv.svg` | [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/youtubetv.svg) | `0 9.79 24 4.41` | `#0f0f0f` |
| `plex.svg` | [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/plex.svg) | `0 6.41 24 11.18` | `#ebaf00` |
| `tubi.svg` | [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/tubi.svg) | `0 8.56 24 6.88` | `#ffff13` |
| `pluto-tv.svg` | [theSVG](https://github.com/glincker/thesvg/blob/main/public/icons/plutotv/default.svg) | `329 564 1834 1369` | `#fef401` |
| `fandango.svg` | [selfh.st icons](https://github.com/selfhst/icons/blob/main/svg/fandango.svg) | keep | keep |
| `starz.svg` | [Simple Icons](https://github.com/simple-icons/simple-icons/blob/develop/icons/starz.svg) | `0 9.28 24 5.43` | `#fff` |
| `amc-plus.svg` | [Custom Brand Icons](https://github.com/elax46/custom-brand-icons/blob/main/icon-svg/amc.svg) | `2 6.83 20 10.34` | `#fff` |
| `discovery-plus.svg` | [Custom Brand Icons](https://github.com/elax46/custom-brand-icons/blob/main/icon-svg/discovery-plus.svg) | `2 3.57 20 16.86` | `#fff` |
| `pbs.svg` | [Custom Brand Icons](https://github.com/elax46/custom-brand-icons/blob/main/icon-svg/pbs.svg) | `2 2 20 20` | `#fff` |

For `pluto-tv.svg`, also delete the first `<rect ... rx="370" .../>`, which is a black background.

If you installed with `deploy/to-container.sh`, run it again to copy the logos to the container.

## Any other logo

- Name it after the app's id in `server/apps.json`, and use an SVG that has a `viewBox`.
- Colours must be in `fill` attributes. The page's security rules ignore `<style>` blocks and `style` attributes.
- `look.logo` in `server/apps.json` is the logo's width, as a percentage of the tile. An app needs it for its logo
  to be shown.
- To cover the whole tile with a picture instead, see `artwork/README.md`.

Only use files you trust, because they become part of the page.

## Permission

The collections have their own licences, but those cover the drawings, not the trademarks. Showing logos on your own TV
is one thing; check each brand's guidelines before you publish them or share a copy of this project that includes them.
