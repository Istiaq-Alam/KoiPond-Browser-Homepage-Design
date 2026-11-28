# Koi Pond — New Tab

A quiet koi pond on every new tab. The koi drift, petals fall, and the light
follows your real time of day. Search, shortcuts and a second row of recently
browsed sites sit in a liquid-glass dock over the pond.

The package built from this folder is the installable extension (Manifest V3).
It works offline; the only network requests are favicons for custom shortcuts
and recent sites.

## Install from a release package

1. Download `koi-pond-newtab-<version>.zip` from the release page.
2. Unzip it into a folder you will keep, for example `~/KoiPondExtension` or
   `C:\Users\you\KoiPondExtension`. Do not run it from inside the zip or from a
   temporary folder — the browser loads the files from that path.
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

### Chrome Web Store

When the Chrome Web Store listing is live, installing from the store is one
click and updates automatically. Keep only one copy enabled — remove the
unpacked version before installing the store version (and vice versa).

## First run

- The pond asks for your name once. It is used for the greeting and stored in
  the extension's own `localStorage`. You can change or clear it later under the
  gear in the bottom-left.
- The gear also controls fish count, speed, night dimming, caustics, weather and
  the clock.
- Shortcuts default to YouTube, Gmail, Drive, Gemini and Google Meet. Use the `+`
  tile to add a site, hover a tile to remove it, and drag to reorder.
- Under the shortcuts, the recent row shows up to six sites from the last seven
  days, one per site, newest first. Sites that are already shortcuts are
  skipped. If history is unavailable or empty, the row is hidden.
- The search engine picker (Google, Bing, DuckDuckGo, Yahoo) opens as a vertical
  menu beside the search bar.

## Updating

- **Store install:** updates arrive automatically.
- **Unpacked install:** unzip the new release over the same folder, then open
  `chrome://extensions` and click **Reload** on the extension's card. A new tab
  is not enough if the old files are still cached.
- Your name, shortcuts and settings live in the extension's `localStorage` and
  survive updates as long as the extension is not removed.

## Uninstall

1. Open `chrome://extensions` (or `edge://extensions`).
2. Click **Remove** on the Koi Pond card.
3. Delete the unzipped folder.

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

**The recent row is empty**
History must contain http(s) visits from the last seven days. Sites that are
already in the shortcuts are skipped, and no history is available on the plain
web page — only in the extension. If Chrome did not get the history permission,
remove and re-add the extension and accept it.

**Some recent icons are letters**
The site did not serve `/favicon.ico` (or it was blocked). The coloured initial
is the intentional fallback; the link still works.

**Search asks for a different engine**
Click the engine logo on the left of the search bar and choose one from the
vertical menu. The choice is remembered.

## Privacy

- **Browsing history** is read with the `history` permission only to build the
  recent-sites row. It is never stored, logged, or sent to a server.
- **Custom shortcut favicons** use Google's favicon service; only the hostname
  is sent. Recent-site favicons come from the site's own `/favicon.ico`.
- **Settings** (name, shortcuts, engine, pond options) are stored locally in the
  extension's `localStorage`.
- No analytics, accounts, ads or remote code.

The store privacy questionnaire should say that browsing history is read
locally for the recent-sites feature, and that nothing is collected or
transmitted.

## Package contents

```
manifest.json
index.html
shared.js
src/
assets/
icons/
README.md
```

Everything the page needs is bundled. The extension does not use a background
service worker or a remote server.

## Build from source (developers)

`extension/` holds only the hand-written manifest, icons and this README.
Everything else is generated from the site at the repository root.

```bash
python3 tools/build-extension.py
```

That rebuilds `src/app.bundle.js` when `src/` changed, writes
`dist/koi-pond-newtab/` and packs `dist/koi-pond-newtab-<version>.zip`.
`--no-zip` stages only, `--output DIR` writes elsewhere, and `--no-bundle` skips
esbuild.

The installer can stage the build for you and print the load steps:

```bash
python3 install_homepage.py --extension
```

Set `EXTENSION_STORE_URL` near the top of `install_homepage.py` after publishing
to offer the one-click store install instead of the unpacked instructions.

## Publish

1. Bump `"version"` in `extension/manifest.json`.
2. Run `python3 tools/build-extension.py`.
3. Upload `dist/koi-pond-newtab-<version>.zip` to the Chrome Web Store (and the
   same zip to the Edge Add-ons store; Firefox AMO uses the same folder).
4. Fill the listing, add screenshots, and declare the `history` permission in
   the privacy questionnaire as described above.

The zip has the manifest at its root, which is what the stores expect. Do not
upload the `dist/koi-pond-newtab/` folder as a zip of its parent.

## Notes

- Unpacked extension IDs are derived from the folder path, so local
  `chrome-extension://<id>/` URLs differ per machine. Store installs get a
  stable ID.
- Removing the extension restores the browser's normal new-tab page immediately.
- If the extension was installed by the Python installer, the staged folder
  contains a small `.koi-extension` marker. Remove the extension in the browser
  first, then delete the folder.
