# KoiPond-Browser-Homepage

A quiet koi pond for your browser's new tab. It keeps moving while you do
something else.

![Koi pond extension new tab with search, shortcut icons and recently visited sites](assets/preview.gif)

## Project page

[The landing page](https://istiaq-alam.github.io/KoiPond-Browser-Homepage-Design/)
is what GitHub Pages serves at the root (`index.html`), for sharing and for the
portfolio listing: the preview image with an **Install the extension** button,
the one-line commands for macOS/Linux and Windows, and a short feature list.

The pond itself lives at `pond.html`, so the new tab never shows an install
prompt or any project chrome. `pond.html` is the page the extension build derives     
its own `index.html` from, and the page Wallpaper Engine loads. The old
`preview.html` address redirects to the root, and the landing page is not copied
into the extension zip.

## Install

The KoiPond-Browser-Homepage extension is the main product. You do **not** need
to clone the repository or download a release zip: the command below downloads
only the installer, which fetches the current project files, stages the
extension, and removes its temporary copy.

### macOS or Linux

```bash
curl -fsSL https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/raw/refs/heads/main/install_homepage.py -o /tmp/koi-install.py && python3 /tmp/koi-install.py --extension
```

### Windows

Open **Windows PowerShell** and run:

```powershell
irm https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/raw/refs/heads/main/install_homepage.py -OutFile "$env:TEMP\koi-install.py"; py -3 "$env:TEMP\koi-install.py" --extension
```

If the `py` launcher is not installed, use `python` instead of `py -3`.

The installer asks which installed browser should receive the extension, then
downloads the current source into a temporary folder, builds the extension from
the committed bundle, and stages it in a stable folder:

| System | Staged extension |
| --- | --- |
| Linux | `~/.local/share/koi-pond-browser-homepage` |
| macOS | `~/Library/Application Support/KoiPond-Browser-Homepage` |
| Windows | `%LOCALAPPDATA%\KoiPond-Browser-Homepage` |

### Load the extension

- **Chromium:** nothing to click. The installer packs the staged build and
  registers it in Chromium's per-user external extensions folder, so it is
  installed at startup and stays installed after the browser restarts. Open a
  new tab with `Ctrl+T` / `Cmd+T`. If Chromium was open during the install,
  close and reopen it once.
- **Chrome, Edge, Brave, Vivaldi, Opera:** open `chrome://extensions` (Edge:
  `edge://extensions`), turn on **Developer mode**, click **Load unpacked**, and
  choose the staged folder above. Open a new tab with `Ctrl+T` / `Cmd+T`.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, choose
  **Load Temporary Add-on…**, and select `manifest.json` in the staged folder.
  Temporary add-ons disappear when Firefox restarts; use a signed build for a
  permanent install.

The installer targets only the browser you choose. To skip the picker, pass its
id with `--browser`:

```bash
python3 install_homepage.py --extension --browser microsoft-edge
```

Available ids are `google-chrome`, `chromium`, `microsoft-edge`, `brave`,
`vivaldi` and `firefox`.

Chromium's automatic install uses its own CRX packer (no signing tool or
administrator rights), keeps the signing key next to the staged folder, and
reuses it, so re-running the installer replaces the same extension instead of
adding a second card. Edge, Brave and Vivaldi can open with the staged
extension already loaded for that browser session. Google Chrome 137+ requires
one **Load unpacked** confirmation for security reasons; the installer opens
that browser's panel for the step. Firefox opens `about:debugging` for **Load
Temporary Add-on**. For a permanent one-click install in every browser, publish
to the Chrome Web Store as described below.

The browser will ask to read your browsing history. It is used only for the
recent-sites row; nothing is stored or sent anywhere. Sites already in your
shortcuts are skipped, and the row hides when history is unavailable. More
detail on updates, privacy, Firefox and Safari is in
[`extension/README.md`](extension/README.md).

The extension icon opens the **website customizer** (the same panel as the gear
in the page's bottom-left). The extension's **Options** page links to it too.
The popup and Options page also have a **KoiPond on new tabs** switch at the top.
Turning it off pauses the pond and shows a small off screen; **Turn on the pond**
brings it back. Chrome keeps the extension installed while paused, because an
extension cannot re-enable itself after disabling itself.

To choose between the extension and the local homepage interactively, remove
`--extension` from the command. The extension is the default. When the Chrome
Web Store listing is available, the installer can open that listing too;
otherwise use the unpacked steps above.

### Update the extension

- **Store install:** updates arrive on their own; Chrome checks the store every
  few hours and swaps in the new version.
- **Chromium automatic install:** re-run the installer, then restart Chromium.
  It packs the new build with the same signing key, so Chromium replaces the old
  version and your name, shortcuts and settings survive.
- **Unpacked install:** the extension cannot update itself — an unpacked copy has
  no update channel, so nothing inside it can install a newer build. Re-run the
  installer and reload the card:

  ```bash
  python3 install_homepage.py --extension
  ```

  then open `chrome://extensions` and click **Reload** on the extension's card.
  Re-running the installer overwrites the same staged folder, so the extension
  keeps its ID and your name, shortcuts and settings survive.
- **Checking for a new build:** the extension's **Options** page shows the
  installed version and has a **Check for updates** button. It reads
  `version.json` from this repository (one request, nothing about you is sent)
  and says either "You're on the latest version" or which version is available.
  It never checks on its own.

Each release bumps `"version"` in `extension/manifest.json` and rebuilds
`version.json`, so the installed version in Options always matches the release
name. Full detail: [`extension/README.md#updating`](extension/README.md#updating).

### Uninstall the extension

The installer includes an extension uninstaller that matches the install flow.
It deletes only the folder carrying the installer marker, the packed CRX and
its signing key, and Chromium's external-extension registration; the card then
disappears when the browser restarts. For a manual/marketplace card it opens the
extension panel and waits while you remove it:

If you already have the repository:

```bash
python3 install_homepage.py --uninstall-extension
```

Or download the installer and run the same mode without a checkout:

```bash
curl -fsSL https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/raw/refs/heads/main/install_homepage.py -o /tmp/koi-install.py && python3 /tmp/koi-install.py --uninstall-extension
```

On Windows, use the PowerShell download command above and replace
`--extension` with `--uninstall-extension`. Use `--dry-run` to preview it. If you
installed manually, remove the card in `chrome://extensions` and delete the
unzipped folder.

### Requirements

- **Python 3.8 or newer.** Check with `python3 --version` (macOS/Linux) or
  `py -3 --version` (Windows). Install it from
  [python.org](https://www.python.org/downloads/) if needed.
- **Internet access for the first run.** The installer fetches the project from
  GitHub. The installer needs no Git, Node.js or unzip tools.
- **`curl` on macOS/Linux** (preinstalled on macOS and most Linux distributions)
  or **PowerShell** on Windows. On a minimal Linux install without curl, install
  curl first.
- A modern Chromium browser or Firefox. The extension mode needs no administrator
  rights.

### Manual install from a release package

If you prefer to manage the files yourself and a release has been published,
download `koi-pond-browser-homepage-<version>.zip` from the
[Releases page](https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/releases),
unzip it into a folder you will keep, then use **Load unpacked** (Chrome,
Chromium, Edge, Brave or Vivaldi) or **Load Temporary Add-on…** (Firefox) as
described above. The browser loads from that folder, so do not delete or move it
afterwards.

The zip can also be built locally:

```bash
python3 tools/build-extension.py
```

It writes `dist/koi-pond-browser-homepage/` and
`dist/koi-pond-browser-homepage-<version>.zip`.

## What this is

An interactive koi pond rendered on a single full-screen canvas. The light,
colour and falling petals follow your real clock: bright at noon, warm at dusk,
cool and dim at night. Move the cursor to ripple the water, click to feed the
koi, and they scatter when you come too close.

Everything (scripts, pond art, light texture, baked leaf/petal sprites and the
pre-compiled bundle) is included, so the page works offline. The only optional
network requests are favicon lookups for custom shortcuts, the extension's
recent row, the search bar's suggestions, and the Options page's update check
when you press it — the text you are typing is sent
to the selected engine's own autocomplete endpoint, and the bar searches exactly
what you typed if that request fails.

## Features

- **Real daylight** — light direction, colour and brightness follow your actual
  clock, so the pond matches the time on your desktop.
- **A pond that keeps happening** — every minute or so a leaf or a petal drifts
  down on its own; it lands, ripples, startles the fish, and they gather to look
  at it.
- **Weather** — clear or rain, with a slow transition and rain rings on the
  water.
- **Interactive** — cursor ripples, shy fish that avoid the pointer, click to
  feed.
- **Clock** — an optional time/date line in the top-right corner.
- **Greeting** — a heading above the search bar that greets you by name and
  changes with the time of day. Set the name under **Your Name** in settings.
- **Web search** — a liquid-glass bar at the top centre with a vertical
  logo-only picker for Google, Bing, DuckDuckGo and Yahoo. Typing shows live
  suggestions from the chosen engine in a glass dropdown over the dock. The
  choice is remembered between visits.
- **Shortcuts** — a compact glass dock under the search bar with icon-only links
  (YouTube, Gmail, Drive, Gemini, Google Meet by default). Add your own with the
  `+` tile, drag tiles to reorder them, and custom links use a favicon lookup
  with a coloured initial as the offline fallback. In the extension, a second row
  shows up to six sites from the last week of browsing history, using each
  site's cached browser favicon; sites already in the shortcuts are skipped. The
  plain page hides that row because browsers do not expose history to websites.
- **Runs on the device it is on** — on first paint the page reads what it can
  about the machine (memory, cores, pixel density, pointer, data saver) and
  picks a render resolution and frame cap to match, then keeps measuring frame
  pace and adjusts resolution up or down while you use it. **Quality Floor** in
  settings sets how far that adjustment may go: `0` follows the device profile,
  and dragging it up to `1` keeps the pond sharp at the cost of speed. The pond
  itself never changes — same fish, same weather, same effects.
- **In-page settings** — a gear in the bottom-left opens controls for fish count,
  size, speed, night dimming, caustics, weather and more. The extension toolbar
  icon opens the same customizer, and the Options page links to it. Values are
  saved in the browser's `localStorage` and survive reloads.

## Try the page without installing

Open `pond.html` directly in a browser, or serve the folder locally:

```bash
python3 -m http.server 8000
# http://localhost:8000/pond.html
```

This shows the pond, search and shortcuts. The recent-sites row is
extension-only because a normal web page cannot read browser history.

## Local homepage (optional)

Use this mode if you want the pond as a browser homepage or Home button, or if
you need a non-extension fallback (for example a permanent Firefox or Safari
setup). Run the same installer command for your system and replace
`--extension` with `--homepage`:

```bash
# macOS / Linux
curl -fsSL https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/raw/refs/heads/main/install_homepage.py -o /tmp/koi-install.py && python3 /tmp/koi-install.py --homepage
```

For Windows, use the PowerShell command above but replace `--extension` with
`--homepage`.

The installer scans for supported browsers, copies the page to a stable folder,
starts a loopback-only server, and sets the homepage and Home button in the chosen
browser's profile. It leaves the "On startup" setting alone, so "open the previous
tabs" keeps working. Quit the browser completely before installing.

| Item | What the installer does |
| --- | --- |
| Page copy | Linux: `~/.local/share/koi-pond`; macOS: `~/Library/Application Support/KoiPond`; Windows: `%LOCALAPPDATA%\KoiPond` |
| Server | `http://127.0.0.1:8787/`, started at login by systemd (Linux), a LaunchAgent (macOS) or a per-user Run key (Windows) |
| Chromium homepage | Sets `homepage`, `homepage_is_newtabpage` and `browser.show_home_button` in the browser profile |
| Chromium new tab | Adds only the `NewTabPageLocation` policy key; Chromium has no user setting for a custom new-tab URL |
| Firefox | Sets `browser.startup.homepage`; Firefox has no new-tab policy, so use *New Tab Override* for new tabs |

On Linux and macOS, the new-tab policy needs administrator access, so the
installer may ask for `sudo`. Windows writes a per-user registry value and needs
no admin. A minimal policy may make the browser show a "managed" notice; the
homepage and most settings remain editable. Firefox new tabs cannot be redirected
by policy.

### Uninstall the local homepage

Download the installer again (or reuse the file in `/tmp`) and replace
`--extension` with `--uninstall`:

```bash
curl -fsSL https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/raw/refs/heads/main/install_homepage.py -o /tmp/koi-install.py && python3 /tmp/koi-install.py --uninstall
```

The uninstaller stops the server, removes the install folder when it has the
installer marker, restores the previous homepage and Home button when they still
point at the pond, and removes the Koi Pond policy. Restart the browser
afterwards. The extension has its own uninstaller:
`python3 install_homepage.py --uninstall-extension`.

### Picker controls

The browser picker uses the keyboard and, where the terminal supports it, the
mouse:

| Input | Action |
| --- | --- |
| `Up` / `Down`, `j` / `k`, mouse wheel | Move the highlight |
| `Enter`, `Space`, left click | Select |
| `q` | Quit without changing anything |

Extension mode uses the same picker. When there is no terminal, it uses the
first detected browser; pass `--browser` to choose explicitly. In homepage mode
the picker is also used before the install plan is shown.

### Installer options

| Option | Meaning |
| --- | --- |
| `--extension` | Stage the KoiPond-Browser-Homepage extension (default) |
| `--homepage` | Install the local homepage and server |
| `-b, --browser ID` | Skip the picker (`google-chrome`, `chromium`, `microsoft-edge`, `brave`, `vivaldi`, `firefox`) |
| `-p, --port N` | First port to try (default `8787`) |
| `-d, --install-dir DIR` | Where to copy the local page |
| `--uninstall` | Remove the local homepage install, server and policies |
| `--uninstall-extension` | Remove the staged extension and open the extension panel |
| `--no-open` | Do not open the browser after staging the extension |
| `--dry-run` | Print every action without changing anything |
| `-y, --yes` | Skip the final confirmation |
| `-h, --help` | Show usage |

### Manual homepage setup

If you do not want to run the installer:

1. Open the page directly with its `file://` URL, or run
   `python3 -m http.server 8000` in the project folder and use
   `http://localhost:8000/`.
2. In Chrome, Edge, Brave or Vivaldi, set the startup page and Home button to
   that URL. New tabs still need the extension or the `NewTabPageLocation`
   policy.
3. In Firefox, set **Homepage and new windows** to the URL. New tabs need
   *New Tab Override*.
4. In Safari, set **Settings → General → Homepage** and choose Homepage for new
   windows or tabs.

## URL options

| URL | Effect |
| --- | --- |
| `pond.html` | Normal pond, light follows real time |
| `pond.html?weather=rain` | Start with rain |
| `pond.html?weather=clear` | Start clear |
| `pond.html?debug` | Expose the app object as `window.__pondDebug` for inspection |
| `pond.html?settings=1` | Open the website customizer immediately (when KoiPond is on) |

## Settings

Open the gear in the bottom-left corner or the extension's toolbar icon to use
the website customizer. The extension's Options page links to the same
customizer and has the **KoiPond on new tabs** master switch at the top, as does
the popup.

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

- **`python3: command not found` or `py` is missing.** Install Python 3.8+ and
  reopen the terminal. On Windows, try `python` instead of `py -3`.
- **The installer cannot download the project.** Check the internet connection or
  proxy, then rerun the command. The GitHub URL must be reachable.
- **Chrome still shows its own new tab.** Make sure the extension is enabled,
  reload it on `chrome://extensions`, and open a new tab. If it was just loaded,
  the browser may need a restart.
- **The pond is paused.** Open the toolbar popup or the extension's Options page
  and turn on **KoiPond on new tabs**. The paused screen's **Turn on the pond**
  button does the same thing.
- **The recent-sites row is empty.** It needs the browsing-history permission and
  some history for the last seven days. It is intentionally hidden on the plain
  page and when the extension cannot read history.
- **Blank page when opened from disk.** `pond.html` loads
  `src/app.bundle.js`, a pre-compiled script. If it is missing, rebuild it:
  `npx --yes esbuild src/app.js --bundle --format=iife --target=es2018 --outfile=src/app.bundle.js`.
- **Homepage stopped working.** The install folder was moved or renamed, or the
  local server is not running. Rerun the homepage installer.
- **Heavy CPU/GPU use.** Lower **Number of Koi** and/or switch to Clear weather.
  The page is intentionally uncapped in a normal browser; in Wallpaper Engine
  the host's FPS limiter is honoured automatically.
- **Leaves/petals never appear.** The baked sprites under `assets/idle/` are
  missing. The page logs the missing filenames and deliberately does not draw
  placeholder shapes.

## Project layout

```
index.html              landing page at the GitHub Pages root (install button)
pond.html               pond entry page: canvas, styles, scripts, compiled bundle
style.css               full-screen layout and loading background
theme.js                visual tokens: colours, light, water, clock, UI palette
koishape.js             single source of truth for koi body/fin/eye geometry
watergl.js              WebGL caustics and ripple generators
assets/favicon.ico      site icon
assets/preview.gif      the preview above
project.json            Wallpaper Engine / Workshop metadata
assets/                 pond background, light texture, baked idle sprites
install_homepage.py     cross-platform installer (extension or local homepage)
extension/              manifest, icons, popup/options pages and extension README
src/
  app.js                composition root (wired into src/app.bundle.js)
  app.bundle.js         compiled IIFE build loaded by pond.html
  popup.js              extension popup entry (wired into src/popup.bundle.js)
  popup.bundle.js       compiled customizer loaded by popup.html
  builtins.js           list of built-in creatures and features
  core/                 settings, loop, layer table, environment/weather state
  pond/                 fish types, breeds, schools, behaviour, collisions, food
  features/             clock, feeding, custom fish, weather, idle leaves, day cycle
  render/               renderer, background, water surface, caustics, ripples
  platform/             host property bridge (Wallpaper Engine / Lively) + desktop bridge
  storage/              localStorage settings and repository
  ui/                   settings panel, search bar and overlay
tools/                  bundle, extension build and offline sprite baking scripts
```

## Development

Edit anything under `src/`, then rebuild the bundles that the page and the
extension popup actually load:

```bash
npx --yes esbuild src/app.js --bundle --format=iife --target=es2018 --outfile=src/app.bundle.js
npx --yes esbuild src/popup.js --bundle --format=iife --target=es2018 --outfile=src/popup.bundle.js
```

Or install esbuild once and use the project script:
`npm install esbuild --no-save && node tools/bundle.js`.

Build the release package with:

```bash
python3 tools/build-extension.py
```

## Publish to the Chrome Web Store

1. Create a [Chrome Web Store developer account](https://chrome.google.com/webstore/devconsole)
   and pay the one-time registration fee.
2. Bump `"version"` in `extension/manifest.json`, then run
   `python3 tools/build-extension.py`.
3. In the developer console choose **New item** and upload
   `dist/koi-pond-browser-homepage-<version>.zip`. The manifest must be at the
   zip root; the build already lays it out that way.
4. Fill in the listing: name **KoiPond-Browser-Homepage**, summary, detailed
   description, at least one 1280×800 or 640×400 screenshot, and the category.
5. Complete the privacy practices form. Declare the `history` and `favicon`
   permissions as local-only for the recent-sites row and say that no data is
   collected, sold or transmitted.
6. Submit for review. After approval, put the store URL in
   `EXTENSION_STORE_URL` in `install_homepage.py` so the installer can offer a
   one-click install.
7. For updates, upload a new zip with a higher version; each update is reviewed.

The same zip can go to the Edge Add-ons store. Firefox AMO uses the unpacked
folder and `web-ext sign`; see
[`extension/README.md`](extension/README.md#publish-to-the-chrome-web-store) for
the full checklist.

Idle leaf/petal sprites are pre-processed offline so the page never calls
`getImageData` on a `file://` image (which Chromium blocks). After changing
`assets/idle/*.webp`:

```bash
npm install sharp --no-save
node tools/bake-idle-sprites.js
```

The design notes for the light model, ripples, weather grade and renderer passes
are written next to the code that implements them.

## Credits

The original pond design is by **Rezaye Rabbi (RzX)**, released under the MIT
License (Copyright (c) 2026 Rezaye Rabbi (RzX)). The full license text is in the
[`CREDITS`](CREDITS) file.
