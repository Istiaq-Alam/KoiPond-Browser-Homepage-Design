# KoiPond-Browser-Homepage

A quiet koi pond on every new tab. The koi drift, petals fall, and the light
follows your real time of day. Search, shortcuts and a second row of recently
browsed sites sit in a liquid-glass dock over the pond.

The package built from this folder is the installable extension (Manifest V3).
It works offline; the only network requests are favicons for custom shortcuts
and recent sites, plus the search-suggestion request described under
[Privacy](#privacy).

## Install from a release package

1. Download `koi-pond-browser-homepage-<version>.zip` from the release page.
2. Unzip it into a folder you will keep, for example
   `~/KoiPond-Browser-Homepage` or
   `C:\Users\you\KoiPond-Browser-Homepage`. Do not run it from inside the zip
   or from a temporary folder — the browser loads the files from that path.
3. Open your browser's extensions page:
   - Chrome, Chromium, Brave, Vivaldi, Opera: `chrome://extensions`
   - Microsoft Edge: `edge://extensions`
4. Turn on **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the **unzipped folder** — the one that
   directly contains `manifest.json`. Selecting its parent folder gives
   "Manifest file is missing or unreadable".
6. Open a new tab (`Ctrl+T` / `Cmd+T`). The pond replaces the browser's normal
   new-tab page.

Chrome may ask to **read your browsing history**. The extension uses it only for
the recently-browsed row under the shortcuts. History is read on this device and
is never stored or sent anywhere. See [Privacy](#privacy).

### Automatic load from the Python installer

`python3 install_homepage.py --extension` first asks which installed browser
should receive the extension, then targets only that browser. Skip the picker
with `--browser`, for example:

```bash
python3 install_homepage.py --extension --browser microsoft-edge
```

Chromium gets a permanent install: the installer packs the staged folder into a
CRX and registers it in Chromium's per-user external extensions folder, so it is
installed at startup and stays installed after restarts. Restart Chromium once if
it was open during the install. Edge, Brave and Vivaldi can launch with the
staged folder already loaded (for that session). Google Chrome 137+ ignores
automatic unpacked loading for security; use the one-time **Load unpacked**
confirmation there. Firefox opens `about:debugging` for **Load Temporary
Add-on** instead.

## Website customizer

The same customizer is reachable in three places:

- the gear in the pond's **bottom-left** corner;
- the **toolbar icon** → popup (the full website customizer);
- the extension's **Options** page → "Open website customizer".

The toolbar popup and Options page have a **KoiPond on new tabs** switch at the
top. Turning it off pauses the pond on new tabs and shows a small off screen
with a **Turn on the pond** button. The extension stays installed while paused
because Chrome cannot re-enable an extension that disabled itself.

The page can also be opened directly at `index.html?settings=1`; when KoiPond
is on, the customizer opens automatically and the first-run welcome stays out of
the way.

It controls your name, clock and time zone, daylight, leaves/petals, caustics,
feeding, shy fish, fish count/size/speed, water hue, ripple strength and weather.
Values are stored in the extension's `localStorage`, so the popup and every pond
tab share them immediately.

### Firefox

1. Unzip the release the same way.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and choose `manifest.json` inside the
   unzipped folder.
4. Open a new tab.

Temporary add-ons disappear when Firefox restarts. For a permanent install, use
the published Firefox listing or sign the folder with `web-ext sign`. Firefox
will ask for the history permission for the recent-sites row.

### Safari

Convert the unzipped folder with
`xcrun safari-web-extension-converter <folder>`, open the generated project in
Xcode, then enable the extension in Safari → Settings → Extensions and allow it
to replace the new-tab page. Safari does not expose browsing history to
extensions, so the recent-sites row stays hidden there.

## First run

- The pond asks for your name once. It is used for the greeting and stored in
  the extension's own `localStorage`. You can change or clear it later in the
  customizer.
- **KoiPond on new tabs** at the top of the popup and Options page turns the
  pond page on or off. Off shows a paused screen with a turn-on button.
- The gear and toolbar popup expose the same controls; the Options page links
  to the customizer and has the master on/off switch.
- Shortcuts default to YouTube, Gmail, Drive, Gemini and Google Meet. Use the `+`
  tile to add a site, hover a tile to remove it, and drag to reorder.
- Under the shortcuts, the recent row shows up to six sites from the last seven
  days, one per site, newest first, using each site's cached browser favicon.
  Sites that are already shortcuts are skipped. If history is unavailable or
  empty, the row is hidden.
- The search engine picker (Google, Bing, DuckDuckGo, Yahoo) opens as a vertical
  menu beside the search bar.
- Typing in the search bar shows that engine's own suggestions in a liquid-glass
  dropdown under the bar. Arrow keys move, Enter searches the selected row, and
  Escape closes the list. Clicking a row searches it directly. The list needs a
  network connection; without one the bar simply searches what you typed.

## Updating

- **Store install:** updates arrive automatically. Chrome checks the store every
  few hours and swaps in the new version without asking you to do anything.
- **Unpacked install:** the extension cannot update itself. An unpacked copy has
  no `update_url`, so the browser never polls for a new version,
  `chrome.runtime.onUpdateAvailable` never fires for it, and a page is not
  allowed to replace files on disk — no button inside the extension can install
  an update. Updating stays two manual steps: get the new build and reload.
- **Checking for a new build:** the **Options** page (`chrome://extensions` →
  **Details** → **Extension options**, or the toolbar popup's footer) shows the
  installed version and has a **Check for updates** button. It reads
  `version.json` from this repository over one plain HTTPS request — nothing
  about you is sent — and reports either "You're on the latest version" or
  "vX.Y.Z is available" with a link to these steps. If the request fails, it
  says so and the rest of the page keeps working; the check is never automatic.
- **Applying an unpacked update:**

  1. Re-run the installer so the staged folder holds the new build:

     ```bash
     python3 install_homepage.py --extension
     ```

     Re-running it overwrites the same stable folder, which is why the extension
     ID — and every stored setting — stays the same.
  2. Open `chrome://extensions` and click **Reload** on the extension's card. A
     new tab is not enough if the old files are still cached.

- **The version number** is `"version"` in `manifest.json`; the Options page
  reads it at runtime. Every release bumps it, and
  `python3 tools/build-extension.py` rewrites `version.json` at the repository
  root from that same number. Both files are part of a release: bump the
  manifest, build, then commit the zip's version, `version.json` and the notes
  together, otherwise the update check compares against the old version.
- Your name, shortcuts and settings live in the extension's `localStorage` and
  survive updates as long as the extension is not removed.

## Uninstall

Use the installer's extension uninstaller (recommended):

```bash
python3 install_homepage.py --uninstall-extension
```

It shows the staged folder, opens `chrome://extensions` so you can remove the
card, and then deletes only folders carrying the installer marker.

Manual removal:

1. Open `chrome://extensions` (or `edge://extensions`).
2. Click **Remove** on the KoiPond-Browser-Homepage card.
3. Delete the staged folder.

Your normal new-tab page returns immediately. Removing the extension also
removes its saved name, shortcuts and settings.

## Troubleshooting

**"Manifest file is missing or unreadable"**
Select the folder that contains `manifest.json`, not the zip and not its parent.

**"This extension may have been corrupted"**
Click **Reload** on the card. If it persists, unzip the release again into a
fresh folder and load that.

**The new tab still shows the browser's page**
Check that the extension is enabled and that no other new-tab extension is
enabled at the same time.

**The pond is paused or the new tab is mostly empty**
Turn on **KoiPond on new tabs** in the toolbar popup or Options page. The paused
screen's **Turn on the pond** button does the same. This is different from the
extension's Chrome-level enabled switch; the in-extension switch leaves the
extension installed so it can be turned back on.

**The toolbar icon does not open the customizer**
Reload the extension on `chrome://extensions`. The popup needs the `popup.html`,
`popup.css` and `popup.js` files from the package; keep the folder intact.

**The recent row is empty**
History must contain http(s) visits from the last seven days. Sites that are
already in the shortcuts are skipped, and no history is available on the plain
web page — only in the extension. If Chrome did not get the history permission,
remove and re-add the extension and accept it.

**Some recent icons are letters**
Chrome had no cached favicon for that visit and the site did not serve
`/favicon.ico` (or it was blocked). The coloured initial is the intentional
fallback; the link still works. Reload the extension after updating so the
`favicon` permission is active.

**Search asks for a different engine**
Click the engine logo on the left of the search bar and choose one from the
vertical menu. The choice is remembered.

## Privacy

- **Browsing history** is read with the `history` permission only to build the
  recent-sites row. It is never stored, logged, or sent to a server.
- **Recent-site favicons** use Chromium's cached favicon API with the `favicon`
  permission, then the site's own `/favicon.ico`; no history URL is sent to a
  third-party favicon service.
- **Search suggestions** send the text being typed to the autocomplete endpoint
  of the selected engine (Google, DuckDuckGo, or Yahoo — Yahoo also supplies
  Bing's suggestions, since Bing's own endpoint no longer answers). Only the
  partial query is sent, nothing else, and no suggestion is stored. The requests
  are declared in the manifest's `host_permissions` and are dropped if they
  fail, so search keeps working offline.
- **Settings** (name, shortcuts, engine, pond options) are stored locally in the
  extension's `localStorage`.
- **Update check** (only when you press the button on the Options page): one
  HTTPS request for `version.json` in this repository, whose contents are just
  the released version number. Nothing about you or your browsing is sent, and
  nothing is stored while checking. The host is declared in the manifest's
  `host_permissions`; the extension never fetches anything on its own.
- No analytics, accounts, ads or remote code.

The store privacy questionnaire should say that browsing history is read
locally for the recent-sites feature, that the `favicon` permission only supplies
the cached site icons, and that nothing is collected or transmitted. For
`host_permissions`, note that the search hosts receive only the partial search
query and that `raw.githubusercontent.com` is used only to read the released
version number when the user presses **Check for updates**.

## Package contents

```
manifest.json
index.html
shared.js
popup.html
popup.css
popup.js
options.html
options.js
src/
assets/
icons/
README.md
```

Everything the page needs is bundled. The extension does not use a background
service worker or a remote server.

## Build from source (developers)

`extension/` holds only the hand-written manifest, icons, popup and this README.
Everything else is generated from the site at the repository root.

```bash
python3 tools/build-extension.py
```

That rebuilds `src/app.bundle.js` and `src/popup.bundle.js` when their sources
changed, writes `dist/koi-pond-browser-homepage/` and packs
`dist/koi-pond-browser-homepage-<version>.zip`.
`--no-zip` stages only, `--output DIR` writes elsewhere, and `--no-bundle` skips
esbuild.

The installer can stage the build for you and print the load steps for the
browser you choose:

```bash
python3 install_homepage.py --extension
```

Set `EXTENSION_STORE_URL` near the top of `install_homepage.py` after publishing
to offer the one-click store install to Chromium targets instead of the unpacked
instructions. Firefox targets use its temporary-add-on flow.

## Publish to the Chrome Web Store

1. Create a [Chrome Web Store developer account](https://chrome.google.com/webstore/devconsole)
   and pay the one-time registration fee.
2. Bump `"version"` in `extension/manifest.json`.
3. Run `python3 tools/build-extension.py`. It also rewrites `version.json` at the
   repository root, which is what the in-extension update check compares
   against — commit it with the release or the check keeps advertising the old
   version.
4. In the developer console choose **New item** and upload
   `dist/koi-pond-browser-homepage-<version>.zip` (not the unzipped parent
   folder). The manifest must be at the zip root; the build already does this.
5. Fill in the listing:
   - name **KoiPond-Browser-Homepage**;
   - summary and detailed description;
   - at least one 1280×800 or 640×400 screenshot; a small promo tile is optional;
   - category **Tools** or **Productivity**, language English.
6. Complete the privacy practices form. Declare the `history` and `favicon`
   permissions as used locally for the recent-sites row, and state that no data
   is collected, sold or transmitted.
7. Submit for review. After approval, copy the store URL into
   `EXTENSION_STORE_URL` so the installer offers a one-click install.
8. For updates, upload a new zip with a higher version; Google reviews updates
   before they roll out.

GitHub releases use the same zip plus `RELEASE-NOTES-<version>.md` from the
repository root as the release body, so the notes, the version and the packaged
build stay one release.

The same zip can be uploaded to the Edge Add-ons store; Firefox AMO uses the
unpacked folder with `web-ext sign`.

## Notes

- Unpacked extension IDs are derived from the folder path, so local
  `chrome-extension://<id>/` URLs differ per machine. Store installs get a
  stable ID.
- Removing the extension restores the browser's normal new-tab page immediately.
- If the extension was installed by the Python installer, the staged folder
  contains a small `.koi-extension` marker. Use `--uninstall-extension` so the
  installer can remove it safely.
