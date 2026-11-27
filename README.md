# 摸鱼 (Mō Yú) — Koi Pond Browser Homepage

A quiet koi pond you can put on your browser's home page. It keeps moving while you
do something else.

![Koi pond preview](preview.gif)

## What this is

This is an interactive koi pond (锦鲤池) rendered on a single full-screen canvas.
The light, colour and falling petals follow your real clock: bright at noon, warm at
dusk, cool and dim at night. Move the cursor to ripple the water, click to feed the
koi, and they scatter when you come too close.

It is a static page. No server, no build step, no network access and no accounts are
needed — everything (scripts, pond art, light texture, baked leaf/petal sprites and
the pre-compiled bundle) is inside this folder, so it also works offline.

## Features

- **Real daylight** — light direction, colour and brightness follow your actual
  clock, so the pond matches the time on your desktop.
- **A pond that keeps happening** — every minute or so a leaf or a petal drifts down
  on its own; it lands, ripples, startles the fish, and they gather to look at it.
- **Weather** — clear or rain, with a slow transition and rain rings on the water.
- **Interactive** — cursor ripples, shy fish that avoid the pointer, click to feed.
- **Clock** — an optional time/date line submerged in the top-right corner.
- **In-page settings** — a gear in the bottom-left opens controls for fish count,
  size, speed, night dimming, caustics, weather and more. Values are saved in the
  browser's `localStorage` and survive reloads.

## Requirements

- A modern browser (Chrome/Chromium, Edge, Firefox, Safari, Brave, Opera…).
- WebGL2 is used for the GPU caustics/ripple path when available. Without it the
  page falls back to the Canvas renderer and still works.
- Nothing else. Opening `index.html` directly from disk is supported on purpose.

## Quick start

1. Download or clone this repository.
2. Open `index.html` in a browser (double-clicking it is fine).
3. Click the gear in the bottom-left to adjust the pond, if you want to.
4. Optional: press `F11` for fullscreen.

## Set it as your browser homepage

### Step 1 — get the page's local URL

The homepage field needs a URL, not a file picker. Copy the full path to
`index.html` and turn it into a `file://` URL.

On Linux/macOS, from this folder:

```bash
printf 'file://%s/index.html\n' "$PWD"
```

On Windows, the URL looks like:

```
file:///C:/Users/you/Documents/KoiPond-Browser-Homepage-Design/index.html
```

Example for this checkout:

```
file:///media/spyder/Secondary-Disk/Github/KoiPond-Browser-Homepage-Design/index.html
```

Keep the folder where it is afterwards: moving or renaming it breaks the URL and you
will have to update it in each browser.

### Chrome, Chromium, Edge, Brave, Opera, Vivaldi

1. Open the settings page:
   - Chrome/Chromium/Brave/Opera/Vivaldi: `chrome://settings/onStartup`
   - Edge: `edge://settings/startHomeNTP`
2. Select **Open a specific page or set of pages**.
3. Choose **Add a new page** and paste the `file://` URL.
4. Optional, for the Home button: open `chrome://settings/appearance` (Edge:
   `edge://settings/appearance`), enable **Show home button**, and enter the same
   URL.

These browsers cannot replace the **New Tab page** itself without an extension. The
startup page and the Home button are native; if you want the pond on every new tab,
install a new-tab-redirect extension and point it at the same URL.

### Firefox

1. Open **Settings → Home and startup**.
2. Under **Homepage and new windows**, choose **Custom URLs…** and paste the `file://`
   URL.

This covers startup and new windows. Firefox only allows *Firefox Home* or *Blank
Page* for new tabs, so the pond cannot be the new-tab page there without an advanced
`autoconfig` setup or an `http(s)` URL (see the alternatives below).

### Safari (macOS)

1. Open **Settings → General**.
2. Enter the `file://` URL in **Homepage**.
3. Set **New windows open with** and/or **New tabs open with** to **Homepage**.

### If your browser refuses a `file://` homepage

Some setups do not allow local files as a start page, and Firefox's new tabs cannot
use one at all. Two alternatives give you a normal `http://` URL:

**Serve the folder locally** (needs the server running when the browser starts):

```bash
cd /path/to/KoiPond-Browser-Homepage-Design
python3 -m http.server 8000
# then use http://localhost:8000/ as the homepage
```

To start it automatically at login on Linux, add a desktop autostart entry or a
systemd user service that runs the command above in this folder.

**Host it** on any static host (GitHub Pages works because `index.html` is at the
repository root). This also gives you one URL that works on every browser and device,
at the cost of needing a network connection.

## URL options

| URL | Effect |
| --- | --- |
| `index.html` | Normal pond, light follows real time |
| `index.html?weather=rain` | Start with rain |
| `index.html?weather=clear` | Start clear |
| `index.html?debug` | Expose the app object as `window.__pondDebug` for inspection |

## Settings

Open the gear in the bottom-left corner:

- Show Clock
- Light Follows Real Time (+ Night Dimming)
- Falling Leaves & Petals
- Enable Light Caustics
- Enable Feeding on Click
- Fish Avoid Cursor (Shy)
- Number of Koi
- Fish Size / Fish Speed
- Water Color Hue
- Ripple Strength
- Weather: Clear / Rain

Settings are stored per browser profile. **Reset to defaults** reloads the page and
clears them.

## Troubleshooting

- **Blank page when opened from disk.** `index.html` loads `src/app.bundle.js`, a
  pre-compiled plain script, because Chromium blocks ES modules over `file://`. If
  that file is missing (for example after a bad merge), rebuild it:
  `npx --yes esbuild src/app.js --bundle --format=iife --target=es2018 --outfile=src/app.bundle.js`.
- **Homepage stopped working.** The folder was moved or renamed; regenerate the
  `file://` URL with the command in Step 1 and update the browser setting.
- **Heavy CPU/GPU use.** Lower **Number of Koi** and/or switch to Clear weather. The
  page is intentionally uncapped in a plain browser; in Wallpaper Engine the host's
  FPS limiter is honoured automatically.
- **Leaves/petals never appear.** The baked sprites under `assets/idle/` are missing
  or the path is wrong; the page logs the missing filenames and deliberately does not
  draw placeholder shapes.

## Project layout

```
index.html            entry page: canvas, styles, scripts, compiled bundle
style.css             full-screen layout and loading background
theme.js              visual tokens: colours, light, water, clock, UI palette
koishape.js           single source of truth for koi body/fin/eye geometry
watergl.js            WebGL caustics and ripple generators
preview.gif           the preview above
project.json          Wallpaper Engine / Workshop metadata
assets/               pond background, light texture, baked idle sprites
src/
  app.js              composition root (wired into src/app.bundle.js)
  app.bundle.js       compiled IIFE build loaded by index.html
  builtins.js         list of built-in creatures and features
  core/               settings, loop, layer table, environment/weather state
  pond/               fish types, breeds, schools, behaviour, collisions, food
  features/           clock, feeding, custom fish, weather, idle leaves, day cycle
  render/             renderer, background, water surface, caustics, ripples
  platform/           host property bridge (Wallpaper Engine / Lively) + desktop bridge
  storage/            localStorage settings and repository
  ui/                 settings panel and overlay
tools/                bundle + offline sprite baking scripts
```

## Development

Edit anything under `src/`, then rebuild the bundle that `index.html` actually loads:

```bash
npx --yes esbuild src/app.js --bundle --format=iife --target=es2018 --outfile=src/app.bundle.js
```

Or install esbuild once and use the project script: `npm install esbuild --no-save && node tools/bundle.js`.

Idle leaf/petal sprites are pre-processed offline so the page never calls
`getImageData` on a `file://` image (which Chromium blocks). After changing
`assets/idle/*.webp`:

```bash
npm install sharp --no-save
node tools/bake-idle-sprites.js
```

The design notes that used to live in the source comments — why the light is
modulated instead of displaced, why ripples scale with radius, why the weather grade
is composited into a single pass — are now written in English next to the code that
implements them.
