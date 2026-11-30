# Release Notes

## v1.3.2 — 30 November 2026

A bug-fix release for the browser extension: search suggestions work again, and
the Chromium install now survives a browser restart.

### Fixed

- **Search-bar suggestions were always empty in the extension.** Typing in the
  search bar never opened the suggestions panel. The extension fetched the
  autocomplete JSON and ran the engine's parser on it, then the delivery code
  parsed the result a second time — so Google's parser received its own empty
  output (`[]`) and nothing was shown. The fetch path now hands back the raw
  payload and it is parsed exactly once, the same way the JSONP path already
  worked. Suggestions appear again for Google, Bing, DuckDuckGo and Yahoo.
- **The extension vanished after restarting Chromium.** The installer used
  Chromium's `--load-extension` flag, which only lasts for that one browser
  session: the next launch had no extension and the new tab fell back to the
  default page. For Chromium on Linux and macOS the installer now packs the
  build into a signed CRX with Chromium itself and registers it in the per-user
  External Extensions folder. Chromium installs it on the next start and keeps
  it installed across restarts, and the koi-pond new tab stays in place.

### Changed

- The CRX packer reuses the signing key saved beside the staged build, so
  upgrading keeps the same extension ID and Chromium replaces the previous
  version instead of adding a second one.
- Before registering the packed CRX, the installer checks that its extension ID
  and the `version` inside its manifest match the build it just staged, so a
  stale or corrupt package is never installed silently.
- `--uninstall-extension` now also removes the CRX, its signing key, the
  external-extension registration and the staged folder; the extension card
  disappears on the next browser restart. Both READMEs, the landing page install
  steps and the installer's usage text were updated to match the new flow.
- The persistent automatic install is Chromium-only. Chrome, Edge, Brave,
  Vivaldi and Firefox still use the existing one-session load or their extension
  store, because those browsers do not reliably accept per-user external
  extensions. Chrome 137+ also requires one **Load unpacked** confirmation.

### Upgrade

- **Chromium (Linux/macOS):** re-run the installer and restart Chromium. The
  new build replaces 1.3.1 under the same extension ID.
- **Other browsers:** unzip `koi-pond-browser-homepage-1.3.2.zip` over the old
  folder and reload it from the extensions page (or click **Reload** on the
  card).

### Package

`dist/koi-pond-browser-homepage-1.3.2.zip` — 44 files, 4.9 MB
SHA-256: `c7b35ea558ecde314b04d78323857270429c25210d7356e4c93f0444e015e984`

### Verified

- Chromium 156 on Linux: typing `koi` opens the suggestion panel with 8 rows
  and the first result is `koi`.
- Install → restart Chromium → `chrome://newtab` loads the koi pond →
  uninstall restores the default new tab. Reinstalling keeps the same
  extension ID.
- `python3 -m py_compile install_homepage.py tools/build-extension.py` passes.

Not covered: Windows, macOS and Firefox installs were not run in this release
check, and the UI changes were verified headlessly, not by hand.

No new permissions, no new dependencies, and no data leaves the browser.
