/* Options page: the installed version, and a way to notice a newer build.
 *
 * ── What this can and cannot do ──
 * An unpacked extension has no update channel: it has no update_url, so Chrome
 * never polls for a new one, chrome.runtime.onUpdateAvailable never fires for
 * it, and a page is not allowed to replace the files on disk. There is no API
 * that would let a button here install anything, so the button does the honest
 * half: it reads the repository's version.json (one request, nothing about the
 * user is sent) and reports whether the repository is ahead.
 *
 * A store install needs neither the button nor a click — the browser updates it
 * on its own — which is why the copy on the page says so.
 */
(() => {
    const UPDATE_URL = 'https://raw.githubusercontent.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/main/version.json';
    const HOW_TO_UPDATE = 'https://github.com/Istiaq-Alam/KoiPond-Browser-Homepage-Design/blob/main/extension/README.md#updating';
    const TIMEOUT_MS = 8000;

    const versionEl = document.getElementById('koi-version');
    const button = document.getElementById('koi-check-update');
    const status = document.getElementById('koi-update-status');
    if (!versionEl || !button || !status) return;

    const manifest = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest)
        ? chrome.runtime.getManifest()
        : null;
    const installed = manifest && manifest.version ? String(manifest.version) : '';
    versionEl.textContent = installed ? 'v' + installed : 'unknown';
    if (!installed) { button.hidden = true; return; }

    /** 1.2.10 > 1.2.9: compare number by number, not as strings. */
    function isNewer(candidate, current) {
        const a = String(candidate).split('.').map(n => parseInt(n, 10) || 0);
        const b = String(current).split('.').map(n => parseInt(n, 10) || 0);
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const x = a[i] || 0, y = b[i] || 0;
            if (x !== y) return x > y;
        }
        return false;
    }

    function showLatest(latest) {
        status.textContent = 'v' + latest + ' is available. ';
        const link = document.createElement('a');
        link.href = HOW_TO_UPDATE;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'How to update';
        status.appendChild(link);
    }

    button.addEventListener('click', async () => {
        button.disabled = true;
        status.textContent = 'Checking…';

        // raw.githubusercontent.com is cached aggressively; the query keeps a
        // just-published version from being read stale, and the abort keeps a
        // blocked network from leaving the page on "Checking…" forever.
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
        try {
            const response = await fetch(UPDATE_URL + '?t=' + Date.now(), {
                cache: 'no-store',
                signal: controller.signal
            });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            const latest = data && typeof data.version === 'string' ? data.version.trim() : '';
            if (!latest) throw new Error('version.json has no version');
            if (isNewer(latest, installed)) showLatest(latest);
            else status.textContent = "You're on the latest version (v" + installed + ').';
        } catch (error) {
            status.textContent = "Couldn't reach the update server. An unpacked copy can still be "
                + 'refreshed by re-running the installer, then clicking Reload on its card in '
                + 'chrome://extensions.';
        } finally {
            window.clearTimeout(timer);
            button.disabled = false;
        }
    });
})();
