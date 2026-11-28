# Koi Pond Browser Extension

A quiet koi pond you can put on your browser's home page. It keeps moving while you
do something else.

![Koi pond extension new tab with search, shortcut icons and recently visited sites](preview.gif)

## What this is

This is an interactive koi pond rendered on a single full-screen canvas.
The light, colour and falling petals follow your real clock: bright at noon, warm at
dusk, cool and dim at night. Move the cursor to ripple the water, click to feed the
koi, and they scatter when you come too close.

It is a static page. No server, build step or account is needed — everything
(scripts, pond art, light texture, baked leaf/petal sprites and the pre-compiled
bundle) is inside this folder, so it also works offline. The only optional
network requests are site favicons for shortcuts and the extension's recent row.

## Features

- **Real daylight** — light direction, colour and brightness follow your actual
  clock, so the pond matches the time on your desktop.
- **A pond that keeps happening** — every minute or so a leaf or a petal drifts down
  on its own; it lands, ripples, startles the fish, and they gather to look at it.
- **Weather** — clear or rain, with a slow transition and rain rings on the water.
- **Interactive** — cursor ripples, shy fish that avoid the pointer, click to feed.
- **Clock** — an optional time/date line submerged in the top-right corner.
- **Greeting** — a heading above the search bar that greets you by name and
  changes with the time of day ("Good morning", "How was your day"…). Set the
  name in the settings panel under **Your Name**.
- **Web search** — a liquid-glass bar at the top centre with a logo-only picker
  for Google, Bing, DuckDuckGo and Yahoo. The choice is remembered between visits.
- **Shortcuts** — a compact glass dock under the search bar with icon-only links
  (YouTube, Gmail, Drive, Gemini, Google Meet by default). Add your own with the
  `+` tile, drag tiles to reorder them, and custom links use the site's favicon
  with a coloured initial as the offline fallback. In the extension, a second row
  shows up to six sites from the last week of browsing history (sites already in
  the shortcuts are skipped). The plain page hides that row because browsers do
  not expose history to websites. Saved with the other settings.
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

## Install the New Tab extension (recommended)

The extension is the primary way to run the pond: it replaces every new tab,
works offline, needs no local server and installs on Chrome, Edge, Brave,
Vivaldi, Opera and Firefox.

### From the release package

1. Download `koi-pond-newtab-<version>.zip` from the repository's Releases page
   (or build it yourself with `python3 tools/build-extension.py`; the zip is in
   `dist/`).
2. Unzip it into a folder you will keep, for example `~/KoiPondExtension`. The
   browser loads the files from this folder, so do not use a temp folder.
3. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on
   **Developer mode** in the top-right.
4. Click **Load unpacked** and select the unzipped folder — the one that directly
   contains `manifest.json`.
5. Open a new tab (`Ctrl+T` / `Cmd+T`).

Chrome will ask to read your browsing history. It is used only for the
recent-sites row; nothing is stored or sent anywhere. Sites that are already
shortcuts are skipped, and the row hides when history is unavailable.

Firefox: unzip the same package, open
`about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on…** and
pick `manifest.json`. Temporary add-ons disappear on restart; use the published
listing or `web-ext sign` for a permanent install. Safari needs the Xcode
conversion described in [`extension/README.md`](extension/README.md).

Full update, uninstall, troubleshooting and privacy notes are in
[`extension/README.md`](extension/README.md), which is also included in the
release zip.

### With the installer

```bash
python3 install_homepage.py --extension
```

It uses the build in `dist/koi-pond-newtab/`, stages a copy in a stable folder
and prints the load steps. Run `python3 install_homepage.py` without flags to
choose between the extension and the local homepage (the extension is the
default). The extension is the main target; the local homepage and
`install-homepage.sh` below are the fallback for browsers that cannot install a
new-tab extension.

After publishing, set `EXTENSION_STORE_URL` near the top of
`install_homepage.py` to the public listing. The installer will then open the
one-click Chrome Web Store install instead of the unpacked steps.

## One-command installer (Linux, local homepage)

`install-homepage.sh` automates the manual steps in the next section. The Python
installer does the same with `python3 install_homepage.py --homepage` on Linux,
macOS and Windows. It scans the machine for supported browsers, lets you pick
one, copies the page to a stable
folder, serves it on a loopback-only port, sets the homepage and Home button in that
browser's own profile settings and points new tabs at the pond. Homepage and Home
button remain ordinary settings you can change at any time. Chromium-family
browsers have no user setting for a custom new-tab URL, so the installer adds one
minimal policy key (`NewTabPageLocation`) for that page only. It deliberately does
not touch the "on startup" setting, so "open the previous tabs" keeps working.
Firefox has no new-tab policy; the installer points you at the *New Tab Override*
extension there.

```bash
./install-homepage.sh
```

Requirements are `python3`, `curl` and `sudo`. `figlet` and `lolcat` are optional
and only affect the banner; the ANSI Shadow figlet font is bundled in
`assets/fonts/`. `sudo` is used for the new-tab policy and to clear policy files
left by older installer versions. Without `sudo`, the homepage still installs but
new tabs keep the browser's normal page.

### Picker controls

The browser picker opens on the alternate screen. Keyboard, mouse and wheel all
work:

| Input | Action |
| --- | --- |
| `Up` / `Down`, `j` / `k`, mouse wheel | Move the highlight |
| `Enter`, `Space`, left click on a row | Select the browser |
| `q` | Quit without changing anything |

When stdin is not a terminal (CI, piped input) or `--browser` is passed, the
installer falls back to the numbered prompt.

### What it changes

| Item | Location |
| --- | --- |
| Page copy | `~/.local/share/koi-pond` |
| Local server | `http://127.0.0.1:8787/`, started by `~/.config/systemd/user/koi-pond.service` |
| Chromium-family settings | `<profile>/Preferences`: `homepage`, `homepage_is_newtabpage`, `browser.show_home_button` |
| Chromium-family new tab | `/etc/<browser>/policies/managed/koi-pond.json`: `NewTabPageLocation` only |
| Firefox settings | `<profile>/prefs.js`: `browser.startup.homepage` |

Only those keys are written; every other preference, including your "On startup"
choice, stays as it was. A copy of the file is kept next to it as
`Preferences.koi-backup` or `prefs.js.koi-backup` so the uninstaller can put the
previous homepage back. The installer edits the default or most recently used
profile.

Chrome, Chromium and Edge have no user setting for a custom new-tab URL; the
supported way is the managed `NewTabPageLocation` policy. The installer writes a
single-key policy file, so the homepage, Home button and startup setting stay
editable, but the new-tab URL itself cannot be changed in Settings while the
installer is in place. Because a policy is present, the browser may show a
"managed by your organisation" notice on its policy page or menu. Firefox offers no
new-tab policy at all; use the *New Tab Override* extension there, which the
installer cannot configure for you.

Quit the browser completely before installing: if it is running, the installer
leaves the profile untouched and asks you to rerun it. The server binds to
`127.0.0.1` only and is not exposed to your network. If the port is taken, the
installer picks the next free one and writes that URL into the profile.

### Uninstall

```bash
./install-homepage.sh --uninstall
```

The uninstaller shows a plan and asks for confirmation. It stops the server,
removes `koi-pond.service` or the background process, deletes the install folder
(only when its installer marker is present), restores the previous homepage and
Home button from the backups (only if they still point at the pond — a homepage you
changed yourself is left alone), and removes the Koi Pond new-tab policy and any
policy left by an older version. Restart the browser afterwards so the normal new
tab page returns.

### Common options

| Option | Meaning |
| --- | --- |
| `-b, --browser ID` | Skip the picker (`chromium`, `microsoft-edge`, `firefox`, …) |
| `-p, --port N` | First port to try (default `8787`) |
| `-d, --install-dir DIR` | Where to copy the page |
| `--uninstall` | Remove everything the installer created and restore the homepage |
| `--dry-run` | Print every action without changing anything |
| `-y, --yes` | Skip the confirmation prompts |
| `-h, --help` | Usage |

Re-running the installer updates the page copy and sets the homepage in the chosen
browser again and refreshes the new-tab policy; other browsers' profiles and
policies are left alone. It also replaces a broad policy left by an older version
with the single new-tab key.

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

When setting it by hand, these browsers cannot replace the **New Tab page** itself
without an extension. The startup page and the Home button are native; if you want
the pond on every new tab, install a new-tab-redirect extension and point it at the
same URL, or set the `NewTabPageLocation` policy (the installer above does the
latter with a one-key policy file).

### Firefox

1. Open **Settings → Home and startup**.
2. Under **Homepage and new windows**, choose **Custom URLs…** and paste the `file://`
   URL.

This covers startup and new windows. Firefox only allows *Firefox Home* or *Blank
Page* for new tabs and offers no policy for that page, so the pond cannot be the
new-tab page there. The installer configures the homepage only — your startup
setting is untouched — and points at the *New Tab Override* extension for new tabs.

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
- Clock Format: 24-hour (`13:30`) or 12-hour (`1:30 PM`)
- Clock Time Zone: local time or any IANA zone (for example `Asia/Tokyo`)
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

The clock time zone changes only the time and date line; the pond's daylight still
follows your real local time. Settings are stored per browser profile. **Reset to
defaults** reloads the page and clears them.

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
  ui/                 settings panel, search bar and overlay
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

## Credits

The original pond design is by **Rezaye Rabbi (RzX)**, released under the MIT License
(Copyright (c) 2026 Rezaye Rabbi (RzX)). The full license text is in the
[`CREDITS`](CREDITS) file.
