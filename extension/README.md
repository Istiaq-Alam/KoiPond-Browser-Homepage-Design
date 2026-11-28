# Koi Pond — New Tab extension

A Manifest V3 extension that replaces the browser's new-tab page with the pond.
Everything is bundled: no server, no network, no permissions.

## What it can and cannot do

- **Can:** make every new tab (Ctrl/Cmd+T) open the pond, on Chrome, Chromium,
  Edge, Brave, Vivaldi, Opera and Firefox, on Windows, macOS and Linux.
- **Cannot:** change the browser's *homepage*, Home button or "on startup" pages.
  Browsers expose no general extension API for that. Use `install_homepage.py`
  (profile settings + policy) for those, or deploy the page URL by MDM policy.

## Build it

This folder is the extension **source**: the manifest, the store icons and this
README. Everything else is generated at build time: the new-tab page comes from
the site's own `index.html`, the scripts are re-bundled when anything under
`src/` changed, and the pond files are copied from the repository root. Edit the
design in the root files, then run:

```bash
python3 tools/build-extension.py
```

That writes:

- `dist/koi-pond-newtab/` — the unpacked extension, ready to load.
- `dist/koi-pond-newtab-<version>.zip` — the store upload, manifest at the root.

`--no-zip` stages only, `--output DIR` writes somewhere else, and `--no-bundle`
skips the esbuild step. The script checks the manifest, icon paths and required
files, fails if the generated page still has an inline script (Manifest V3
blocks those), and re-runs esbuild automatically when `src/` is newer than
`src/app.bundle.js`.

## Load it locally

Build first, then load `dist/koi-pond-newtab`.

Chrome / Chromium / Edge / Brave / Vivaldi / Opera:

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode**.
3. **Load unpacked** and select `dist/koi-pond-newtab`.
4. Open a new tab. To go back to the normal page, disable the extension.

Firefox:

1. Open `about:debugging#/runtime/this-firefox`.
2. **Load Temporary Add-on…** and select `dist/koi-pond-newtab/manifest.json`.
   Temporary add-ons disappear when Firefox restarts; use `web-ext run` or a
   signed build for regular use.

Safari: convert the built folder with
`xcrun safari-web-extension-converter dist/koi-pond-newtab/`, open the generated
project in Xcode, then choose the extension under Safari → Settings → Extensions
and set it as the new-tab page option there.

## Publish

Bump `"version"` in `manifest.json`, rebuild, and upload the zip from `dist/`.
Stores need the manifest at the zip root; the script already arranges that.

- **Chrome Web Store** — <https://chrome.google.com/webstore/devconsole>.
  One-time $5 developer registration. Upload the zip, fill the listing
  (name, 128×128 icon, at least one 1280×800 or 640×400 screenshot, description,
  category), complete the privacy questionnaire (this extension collects nothing
  and requests no permissions) and submit for review. Reviews typically take a
  few days.
- **Microsoft Edge Add-ons** — <https://partner.microsoft.com/dashboard/microsoftedge>.
  Free; the same Chromium zip works.
- **Firefox AMO** — <https://addons.mozilla.org/developers/>. Free; the manifest
  already carries the required `browser_specific_settings.gecko.id`. Upload the
  zip as a new add-on; AMO signs it.
- **Safari** — App Store Connect, after the Xcode conversion above.

## Notes

- The unpacked extension gets an ID derived from its folder path, so local
  `chrome-extension://<id>/` URLs differ per machine and per folder. Store
  installs get their own stable ID. Do not document a hard-coded extension URL.
- Removing the extension restores the browser's normal new-tab page immediately.
- The pond's own first-run dialog ("What should we call you?") appears on the
  first new tab; it stores the name in this extension's `localStorage`.
- If the browser shows "This extension may have been corrupted" after editing
  files, click **Reload** on `chrome://extensions`.
