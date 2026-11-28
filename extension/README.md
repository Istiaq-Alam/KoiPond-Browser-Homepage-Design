# Koi Pond — New Tab extension

A Manifest V3 extension that replaces the browser's new-tab page with the pond.
Everything is bundled: no server, no network, no permissions.

## What it can and cannot do

- **Can:** make every new tab (Ctrl/Cmd+T) open the pond, on Chrome, Chromium,
  Edge, Brave, Vivaldi, Opera and Firefox, on Windows, macOS and Linux.
- **Cannot:** change the browser's *homepage*, Home button or "on startup" pages.
  Browsers expose no general extension API for that. Use `install_homepage.py`
  (profile settings + policy) for those, or deploy the page URL by MDM policy.

## Load it locally

Chrome / Chromium / Edge / Brave / Vivaldi / Opera:

1. Open `chrome://extensions` (Edge: `edge://extensions`).
2. Turn on **Developer mode**.
3. **Load unpacked** and select this `extension/` folder.
4. Open a new tab. To go back to the normal page, disable the extension.

Firefox:

1. Open `about:debugging#/runtime/this-firefox`.
2. **Load Temporary Add-on…** and select `manifest.json` in this folder.
   Temporary add-ons disappear when Firefox restarts; use `web-ext run` or a
   signed build for regular use.

Safari: convert the folder with
`xcrun safari-web-extension-converter extension/`, open the generated project in
Xcode, then choose the extension under Safari → Settings → Extensions and set it
as the new-tab page option there.

## Package for a store

Zip the **contents** of this folder, not the folder itself:

```bash
cd extension
zip -r ../koi-pond-newtab-1.0.0.zip . -x 'README.md' '.DS_Store'
```

Stores need the manifest at the zip root. Bump `"version"` before every upload.

## Publish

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
