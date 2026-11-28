import { onSettingsChange, readSettings, writeSettings } from '../storage/settings-store.js';
import { ensureTopStack, releaseTopStack } from './top-stack.js';

/**
 * Shortcuts under the search bar: a compact liquid-glass dock of icon-only
 * links in a grid, plus a small inline editor for adding one.
 *
 * ── Why icon-only ──
 * The pond is the page; labels under every tile would turn the dock into a
 * second navigation bar. The name still exists as title / aria-label, so hover
 * and screen readers get it without spending pixels on it.
 *
 * ── Why inline SVG, cached favicons and letter tiles ──
 * The page is deliberately offline (file://, Wallpaper Engine, extension), so
 * the five defaults ship as inline marks. Custom links try the favicon service
 * and recent history tries the browser's cached favicon first; a coloured
 * initial derived from the address remains the fallback when both fail.
 *
 * ── Where it lives ──
 * Appended to the top stack, so it sits exactly one gap under the search bar
 * and grows downwards with the column. Stored in the same settings object as
 * everything else (localStorage), which means "Reset to defaults" restores the
 * five built-ins and other windows update through the storage event.
 */

const MAX_SHORTCUTS = 24;
const MAX_NAME = 24;
const SETTINGS_KEY = 'shortcuts';

const YOUTUBE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="#FF0033" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8Z"/>' +
    '<path fill="#fff" d="M9.6 15.6V8.4L15.8 12 9.6 15.6Z"/></svg>';

const GMAIL_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="#4285F4" d="M2 18.5V6.2l4 3V19H3.5A1.5 1.5 0 0 1 2 18.5Z"/>' +
    '<path fill="#34A853" d="M22 18.5V6.2l-4 3V19h2.5a1.5 1.5 0 0 0 1.5-1.5Z"/>' +
    '<path fill="#FBBC04" d="M2 6.2 12 13.6 22 6.2V4.5A1.5 1.5 0 0 0 20.5 3H20l-8 5.9L4 3h-.5A1.5 1.5 0 0 0 2 4.5v1.7Z"/>' +
    '<path fill="#EA4335" d="M2 4.5A1.5 1.5 0 0 1 3.5 3H4l8 5.9L20 3h.5A1.5 1.5 0 0 1 22 4.5v1.7l-10 7.4L2 6.2V4.5Z"/></svg>';

const DRIVE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<defs><clipPath id="koi-drive-triangle"><path d="M12 3 1.6 21h20.8Z"/></clipPath></defs>' +
    '<g clip-path="url(#koi-drive-triangle)">' +
    '<rect x="0" y="0" width="12" height="24" fill="#4285F4"/>' +
    '<rect x="12" y="0" width="12" height="24" fill="#FBBC04"/>' +
    '<path fill="#0F9D58" d="M0 16.6 12 24l12-7.4V24H0Z"/>' +
    '</g></svg>';

const GEMINI_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<defs><linearGradient id="koi-gemini-gradient" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">' +
    '<stop stop-color="#4B90FF"/><stop offset="1" stop-color="#9B72CB"/></linearGradient></defs>' +
    '<path fill="url(#koi-gemini-gradient)" d="M12 2c.62 4.9 2.6 7.38 7.5 8-4.9.62-6.88 3.1-7.5 8-.62-4.9-2.6-7.38-7.5-8 4.9-.62 6.88-3.1 7.5-8Z"/>' +
    '<path fill="url(#koi-gemini-gradient)" opacity=".72" d="M19 14.2c.28 2.2 1.2 3.3 3.2 3.7-2 .4-2.92 1.5-3.2 3.7-.28-2.2-1.2-3.3-3.2-3.7 2-.4 2.92-1.5 3.2-3.7Z"/></svg>';

const MEET_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="#00897B" d="M3 7.5A2.5 2.5 0 0 1 5.5 5h8A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 16.5v-9Z"/>' +
    '<path fill="#00AC47" d="M16 10.4 20.7 7.6c.7-.4 1.3.05 1.3.8v7.2c0 .75-.6 1.2-1.3.8L16 13.6v-3.2Z"/></svg>';

const PLUS_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
    'stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M8 2.5v11M2.5 8h11"/></svg>';

const CLOSE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" fill="none" stroke="currentColor" ' +
    'stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="m3 3 6 6M9 3l-6 6"/></svg>';

const DEFAULTS = [
    { name: 'YouTube', url: 'https://www.youtube.com/', icon: YOUTUBE_ICON },
    { name: 'Gmail', url: 'https://mail.google.com/', icon: GMAIL_ICON },
    { name: 'Drive', url: 'https://drive.google.com/', icon: DRIVE_ICON },
    { name: 'Gemini', url: 'https://gemini.google.com/', icon: GEMINI_ICON },
    { name: 'Google Meet', url: 'https://meet.google.com/', icon: MEET_ICON }
];

const DEFAULT_ICONS = {};
DEFAULTS.forEach(item => { DEFAULT_ICONS[item.url] = item.icon; });

/* Custom links borrow the site's favicon; the coloured initial underneath is
 * the offline fallback. Only the hostname is sent, and only when there is a
 * connection to try. Change this URL to use another favicon service. */
const FAVICON_ENDPOINT = 'https://www.google.com/s2/favicons?sz=64&domain=';

function attachFavicon(mark, url, sources) {
    let candidates;
    if (Array.isArray(sources)) {
        candidates = sources.filter(Boolean);
    } else {
        if (navigator.onLine === false) return;
        let host = '';
        try { host = new URL(url).hostname; } catch (e) { return; }
        if (!host) return;
        candidates = [FAVICON_ENDPOINT + encodeURIComponent(host)];
    }
    if (!candidates.length) return;

    const img = document.createElement('img');
    img.className = 'koi-shortcut-favicon';
    img.alt = '';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    let next = 0;
    const tryNext = () => {
        if (next >= candidates.length) {
            img.remove();
            mark.classList.remove('has-favicon');   // the letter becomes visible again
            return;
        }
        img.src = candidates[next++];
    };
    img.addEventListener('load', () => {
        img.classList.add('loaded');
        mark.classList.add('has-favicon');
    });
    img.addEventListener('error', tryNext);
    mark.appendChild(img);
    tryNext();
}

/* ── Recently browsed ──
 * Browser history is a privileged API: only the extension build can read it.
 * The page simply leaves the row hidden when chrome/browser.history is absent,
 * so the dock still works as a plain shortcut list on the website. */
const RECENT_LIMIT = 6;
const RECENT_FETCH = 24;
const RECENT_DAYS = 7;

function historyApi() {
    const root = typeof globalThis === 'undefined' ? null : globalThis;
    if (!root) return null;
    if (root.chrome && root.chrome.history && typeof root.chrome.history.search === 'function') return root.chrome.history;
    if (root.browser && root.browser.history && typeof root.browser.history.search === 'function') return root.browser.history;
    return null;
}

/** Callback and promise forms, so Chrome and Firefox both work. */
function searchHistory(api) {
    const query = {
        text: '',
        startTime: Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000,
        maxResults: RECENT_FETCH
    };
    return new Promise(resolve => {
        let settled = false;
        const finish = list => {
            if (settled) return;
            settled = true;
            resolve(Array.isArray(list) ? list : []);
        };
        try {
            const result = api.search(query, finish);
            if (result && typeof result.then === 'function') result.then(finish, () => finish([]));
        } catch (e) {
            finish([]);
        }
    });
}

function originOf(url) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        return parsed.origin;
    } catch (e) {
        return '';
    }
}

/** One entry per site, newest first, http(s) only. */
function recentFromHistory(list) {
    const seen = new Set();
    const sites = [];
    list
        .filter(entry => entry && typeof entry.url === 'string' && originOf(entry.url))
        .sort((a, b) => (b.lastVisitTime || 0) - (a.lastVisitTime || 0))
        .forEach(entry => {
            const origin = originOf(entry.url);
            if (seen.has(origin)) return;
            seen.add(origin);
            const host = new URL(entry.url).hostname.replace(/^www\./, '');
            sites.push({
                name: sanitizeName(entry.title || host, entry.url),
                url: entry.url
            });
        });
    return sites;
}

/** Chromium's cached favicon for a visited URL, if this is the extension. */
function cachedFaviconSource(url) {
    try {
        const root = typeof globalThis === 'undefined' ? null : globalThis;
        const runtime = root && root.chrome && root.chrome.runtime;
        if (runtime && typeof runtime.getURL === 'function') {
            return runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=64');
        }
    } catch (e) { /* not an extension context */ }
    return '';
}

/**
 * History icons come from the browser's own cache first, then the site's
 * /favicon.ico. Nothing about the visit is sent to a third-party service.
 */
function siteFaviconSources(url) {
    try {
        const parsed = new URL(url);
        const sources = [cachedFaviconSource(url), parsed.origin + '/favicon.ico'];
        if (parsed.protocol === 'http:') sources.push('https://' + parsed.host + '/favicon.ico');
        return sources.filter((source, index) => source && sources.indexOf(source) === index);
    } catch (e) {
        return [];
    }
}

const CSS = `
#koi-shortcuts {
    /* ── Placement ──
       Exact visible gap between the search bar and this dock, in one number.
       The parent column's own gap is subtracted from it, so changing this is
       all that is needed (the top stack's gap is tuned in src/ui/top-stack.js). */
    --koi-shortcut-gap: 30px;
    margin-top: calc(var(--koi-shortcut-gap) - var(--koi-stack-gap, 0px));
    --koi-shortcut-size: 44px;

    /* A dock, not a second bar: as wide as its tiles, capped by the column. */
    width: max-content;
    max-width: 100%;
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    border-radius: 24px;
    background:
        radial-gradient(120% 170% at 12% -40%, rgba(255,255,255,0.30), rgba(255,255,255,0) 58%),
        linear-gradient(140deg, rgba(235,250,241,0.13), rgba(232,244,236,0.035) 46%, rgba(7,32,33,0.22)),
        rgba(18,58,55,0.22);
    box-shadow:
        0 16px 38px rgba(0,14,15,0.26),
        0 2px 8px rgba(0,14,15,0.14),
        inset 0 1px 0 rgba(255,255,255,0.40),
        inset 0 -1px 0 rgba(0,0,0,0.16);
    -webkit-backdrop-filter: blur(14px) saturate(130%);
    backdrop-filter: blur(14px) saturate(130%);
    opacity: 0;
    transform: translateY(-5px);
    transition:
        opacity 0.4s ease,
        transform 0.45s cubic-bezier(0.2, 0.9, 0.25, 1);
}
#koi-shortcuts.in { opacity: 1; transform: none; }
#koi-shortcuts.editing { width: min(340px, 100%); }

.koi-shortcut-grid {
    display: grid;
    /* The column count is set per render (up to 6); auto-fit cannot resolve
       against the dock's max-content width and collapses to one column. */
    grid-template-columns: repeat(var(--koi-shortcut-cols, 1), var(--koi-shortcut-size, 44px));
    justify-content: center;
    gap: 6px;
}
.koi-shortcut-grid[hidden],
.koi-shortcut-form[hidden] { display: none; }
.koi-shortcut-cell {
    position: relative;
    width: var(--koi-shortcut-size, 44px);
    height: var(--koi-shortcut-size, 44px);
}

/* Second row: sites from the browser's history, separated by a hairline. */
.koi-recent {
    width: 100%;
    display: flex;
    justify-content: center;
    gap: 6px;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255,255,255,0.12);
}
.koi-recent[hidden] { display: none; }
#koi-shortcuts.editing .koi-recent { display: none; }
.koi-recent-cell {
    width: var(--koi-shortcut-size, 44px);
    height: var(--koi-shortcut-size, 44px);
}
.koi-shortcut.koi-recent-link { cursor: pointer; touch-action: auto; }

.koi-shortcut {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid transparent;
    border-radius: 14px;
    background: rgba(255,255,255,0.045);
    color: var(--koi-ink, #f1efdf);
    text-decoration: none;
    cursor: grab;
    /* The dock is draggable with mouse, pen and touch; this stops the browser
       from turning a touch drag into a scroll/cancel. */
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    transition: background 0.18s ease, border-color 0.18s ease,
                transform 0.18s ease, box-shadow 0.18s ease;
}
#koi-shortcuts.dragging,
#koi-shortcuts.dragging .koi-shortcut { cursor: grabbing; }
.koi-shortcut-cell.koi-drag-source { opacity: 0.26; }
.koi-shortcut-cell.koi-drag-source .koi-shortcut {
    background: rgba(255,255,255,0.03);
    border-color: rgba(255,255,255,0.14);
}
.koi-drag-ghost {
    position: fixed;
    z-index: 70;
    margin: 0;
    pointer-events: none;
    opacity: 0.96;
    filter: drop-shadow(0 14px 24px rgba(0,14,15,0.36));
    transform-origin: 50% 50%;
    will-change: transform;
}
.koi-drag-ghost .koi-shortcut {
    background: rgba(255,255,255,0.17);
    border-color: rgba(255,255,255,0.30);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.30);
}
.koi-drag-ghost .koi-shortcut-remove { display: none; }
.koi-shortcut:hover {
    background: rgba(255,255,255,0.12);
    border-color: rgba(255,255,255,0.20);
    box-shadow: 0 6px 14px rgba(0,14,15,0.18), inset 0 1px 0 rgba(255,255,255,0.26);
    transform: translateY(-2px);
}
.koi-shortcut:active { transform: translateY(0) scale(0.97); }
.koi-shortcut:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}
.koi-shortcut svg { width: 24px; height: 24px; display: block; }
.koi-shortcut-mark {
    position: relative;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
}
.koi-shortcut-letter {
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 9px;
    background: linear-gradient(160deg,
        hsla(var(--koi-shortcut-h, 168), 62%, 66%, 0.55),
        hsla(var(--koi-shortcut-h, 168), 55%, 38%, 0.45));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.26);
    color: #f7fbf7;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1;
    transition: opacity 0.18s ease;
}
/* The favicon fades in over the letter once the network fetch succeeds; if it
   never does (offline, blocked, missing), the letter stays as the fallback. */
.koi-shortcut-mark.has-favicon .koi-shortcut-letter { opacity: 0; }
.koi-shortcut-favicon {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: 7px;
    opacity: 0;
    transition: opacity 0.2s ease;
}
.koi-shortcut-favicon.loaded { opacity: 1; }

/* The remove control only exists on hover/focus: at rest the dock is icons. */
.koi-shortcut-remove {
    position: absolute;
    top: -5px;
    right: -5px;
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 50%;
    background: rgba(8,28,29,0.86);
    color: rgba(247,251,247,0.88);
    cursor: pointer;
    opacity: 0;
    transform: scale(0.8);
    pointer-events: none;
    transition: opacity 0.15s ease, transform 0.15s ease, background 0.15s ease;
}
.koi-shortcut-remove svg { width: 9px; height: 9px; display: block; }
.koi-shortcut-cell:hover .koi-shortcut-remove,
.koi-shortcut-remove:focus-visible {
    opacity: 1;
    transform: none;
    pointer-events: auto;
}
.koi-shortcut-remove:hover { background: rgba(203,124,140,0.92); color: #fff; }
.koi-shortcut-remove:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 1px;
}

.koi-shortcut-add {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px dashed rgba(255,255,255,0.26);
    border-radius: 14px;
    background: transparent;
    color: rgba(240,248,243,0.66);
    cursor: pointer;
    transition: color 0.18s ease, border-color 0.18s ease,
                background 0.18s ease, transform 0.18s ease;
}
.koi-shortcut-add:hover {
    color: #f7fbf7;
    border-color: rgba(255,255,255,0.46);
    background: rgba(255,255,255,0.08);
    transform: translateY(-2px);
}
.koi-shortcut-add:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}
.koi-shortcut-add svg { width: 16px; height: 16px; display: block; }

.koi-shortcut-form { display: grid; gap: 8px; }
.koi-shortcut-field {
    width: 100%;
    height: 38px;
    box-sizing: border-box;
    padding: 0 12px;
    border: 1px solid rgba(255,255,255,0.24);
    border-radius: 12px;
    background: linear-gradient(180deg, rgba(255,255,255,0.13), rgba(255,255,255,0.04));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(0,0,0,0.12);
    color: #f7fbf7;
    font: 13.5px/1.2 var(--koi-font, system-ui, sans-serif);
    outline: 0;
    color-scheme: dark;
    transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.koi-shortcut-field::placeholder { color: rgba(236,246,239,0.52); opacity: 1; }
.koi-shortcut-field:focus {
    border-color: rgba(231,238,220,0.56);
    box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.36),
        0 0 0 3px rgba(216,135,150,0.12);
}
.koi-shortcut-field[aria-invalid="true"] { border-color: rgba(216,135,150,0.66); }
.koi-shortcut-error {
    margin: 0;
    color: #f0b7c0;
    font: 12px/1.3 var(--koi-font, system-ui, sans-serif);
}
.koi-shortcut-error:empty { display: none; }

.koi-shortcut-actions { display: flex; justify-content: flex-end; gap: 6px; }
.koi-shortcut-actions button {
    height: 34px;
    padding: 0 14px;
    border-radius: 17px;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
}
.koi-shortcut-cancel {
    border: 1px solid transparent;
    background: transparent;
    color: rgba(236,246,239,0.66);
}
.koi-shortcut-cancel:hover { color: #f7fbf7; background: rgba(255,255,255,0.08); }
.koi-shortcut-save {
    border: 1px solid rgba(232,168,180,0.62);
    background: linear-gradient(180deg, rgba(233,160,173,0.94), rgba(203,124,140,0.90));
    box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.50),
        inset 0 -1px 0 rgba(60,24,34,0.18);
    color: var(--koi-accent-ink, #34252b);
    font-weight: 600;
}
.koi-shortcut-save:hover { filter: brightness(1.06); }
.koi-shortcut-actions button:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}

@media (max-width: 480px) {
    #koi-shortcuts { --koi-shortcut-size: 40px; padding: 7px; border-radius: 21px; }
    .koi-shortcut-grid { gap: 5px; }
    .koi-recent { gap: 5px; margin-top: 6px; padding-top: 6px; }
    .koi-shortcut { border-radius: 12px; }
    .koi-shortcut svg { width: 22px; height: 22px; }
}
@media (prefers-reduced-motion: reduce) {
    #koi-shortcuts { transition: none; transform: none; }
    .koi-shortcut, .koi-shortcut-add, .koi-shortcut-remove,
    .koi-shortcut-favicon, .koi-shortcut-letter { transition: none; }
}
`;

/** A name is display text; keep it short, single-spaced and never empty. */
function sanitizeName(raw, url) {
    let name = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
    if (!name) {
        try {
            name = new URL(url).hostname.replace(/^www\./, '');
        } catch (e) {
            name = url;
        }
        name = name.slice(0, MAX_NAME);
    }
    return name;
}

/** Accepts "example.com" as https://example.com/; only http(s) is allowed. */
function normalizeUrl(raw) {
    let value = String(raw == null ? '' : raw).trim();
    if (!value) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = 'https://' + value;
    try {
        const parsed = new URL(value);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        return parsed.href;
    } catch (e) {
        return '';
    }
}

/** A stable hue per site, so the same link always gets the same tile colour. */
function hueFor(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 360;
    return hash;
}

function loadItems(settings) {
    const source = settings || readSettings();
    const stored = source[SETTINGS_KEY];
    if (!Array.isArray(stored)) {
        return DEFAULTS.map(item => ({ name: item.name, url: item.url }));
    }
    const items = [];
    for (const entry of stored) {
        if (!entry || typeof entry !== 'object') continue;
        const url = normalizeUrl(entry.url);
        if (!url) continue;
        items.push({ name: sanitizeName(entry.name, url), url });
        if (items.length >= MAX_SHORTCUTS) break;
    }
    return items;
}

export function createShortcuts() {
    if (typeof document === 'undefined') return () => {};
    if (window.__koiShortcuts) return window.__koiShortcuts.dispose;

    const style = document.createElement('style');
    style.id = 'koi-shortcuts-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    const box = document.createElement('div');
    box.id = 'koi-shortcuts';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Shortcuts');

    const grid = document.createElement('div');
    grid.className = 'koi-shortcut-grid';

    const recentRow = document.createElement('div');
    recentRow.className = 'koi-recent';
    recentRow.hidden = true;
    recentRow.setAttribute('role', 'navigation');
    recentRow.setAttribute('aria-label', 'Recently browsed');

    const form = document.createElement('form');
    form.className = 'koi-shortcut-form';
    form.hidden = true;
    form.setAttribute('novalidate', '');
    form.innerHTML =
        '<input id="koi-shortcut-name" class="koi-shortcut-field" type="text" name="name" ' +
            'placeholder="Name" aria-label="Shortcut name" autocomplete="off" maxlength="' + MAX_NAME + '">' +
        '<input id="koi-shortcut-url" class="koi-shortcut-field" type="text" name="url" ' +
            'placeholder="example.com" aria-label="Shortcut address" autocomplete="off" ' +
            'spellcheck="false" inputmode="url">' +
        '<p class="koi-shortcut-error" role="status" aria-live="polite"></p>' +
        '<div class="koi-shortcut-actions">' +
            '<button type="button" class="koi-shortcut-cancel">Cancel</button>' +
            '<button type="submit" class="koi-shortcut-save">Add</button>' +
        '</div>';

    box.appendChild(grid);
    box.appendChild(recentRow);
    box.appendChild(form);
    (ensureTopStack() || document.body).appendChild(box);

    const nameInput = form.querySelector('#koi-shortcut-name');
    const urlInput = form.querySelector('#koi-shortcut-url');
    const errorEl = form.querySelector('.koi-shortcut-error');
    const cancelBtn = form.querySelector('.koi-shortcut-cancel');
    const addButton = { current: null };

    let items = loadItems();
    let editing = false;
    let dragState = null;
    let suppressClick = false;
    let recent = [];
    let recentToken = 0;

    function setError(text) {
        errorEl.textContent = text || '';
        if (text) urlInput.setAttribute('aria-invalid', 'true');
        else urlInput.removeAttribute('aria-invalid');
    }

    function persist() {
        const result = writeSettings({ [SETTINGS_KEY]: items });
        return !!result;
    }

    function tileFor(item) {
        const cell = document.createElement('div');
        cell.className = 'koi-shortcut-cell';
        cell.dataset.name = item.name;
        cell.dataset.url = item.url;

        const link = document.createElement('a');
        link.className = 'koi-shortcut';
        link.href = item.url;
        link.title = item.name;
        link.draggable = false;
        link.setAttribute('aria-label', item.name);
        link.addEventListener('pointerdown', event => beginDrag(event, cell, link));

        const known = DEFAULT_ICONS[item.url];
        if (known) {
            const mark = document.createElement('span');
            mark.className = 'koi-shortcut-icon';
            mark.innerHTML = known;
            link.appendChild(mark);
        } else {
            const mark = document.createElement('span');
            mark.className = 'koi-shortcut-mark';
            const letter = document.createElement('span');
            letter.className = 'koi-shortcut-letter';
            letter.setAttribute('aria-hidden', 'true');
            letter.style.setProperty('--koi-shortcut-h', String(hueFor(item.url)));
            letter.textContent = (item.name.match(/[a-z0-9]/i) || [item.name.charAt(0) || '?'])[0].toUpperCase();
            mark.appendChild(letter);
            attachFavicon(mark, item.url);
            link.appendChild(mark);
        }

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'koi-shortcut-remove';
        remove.setAttribute('aria-label', 'Remove ' + item.name);
        remove.title = 'Remove ' + item.name;
        remove.innerHTML = CLOSE_ICON;
        remove.addEventListener('click', () => {
            const index = items.indexOf(item);
            if (index < 0) return;
            items = items.slice(0, index).concat(items.slice(index + 1));
            persist();
            render();
        });

        cell.appendChild(link);
        cell.appendChild(remove);
        return cell;
    }

    function addTile() {
        const cell = document.createElement('div');
        cell.className = 'koi-shortcut-cell koi-add-cell';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'koi-shortcut-add';
        button.setAttribute('aria-label', 'Add a shortcut');
        button.title = 'Add a shortcut';
        button.innerHTML = PLUS_ICON;
        button.addEventListener('click', openForm);
        addButton.current = button;
        cell.appendChild(button);
        return cell;
    }

    function render() {
        grid.textContent = '';
        items.forEach(item => grid.appendChild(tileFor(item)));
        const hasAdd = items.length < MAX_SHORTCUTS;
        if (hasAdd) grid.appendChild(addTile());
        else addButton.current = null;
        const cells = items.length + (hasAdd ? 1 : 0);
        grid.style.setProperty('--koi-shortcut-cols', String(Math.max(1, Math.min(cells, 6))));
        renderRecent();
    }

    /* ── Recently browsed row ── */

    function recentTile(site) {
        const cell = document.createElement('div');
        cell.className = 'koi-recent-cell';

        const link = document.createElement('a');
        link.className = 'koi-shortcut koi-recent-link';
        link.href = site.url;
        link.title = site.name;
        link.draggable = false;
        link.setAttribute('aria-label', 'Open ' + site.name);

        const mark = document.createElement('span');
        mark.className = 'koi-shortcut-mark';
        const letter = document.createElement('span');
        letter.className = 'koi-shortcut-letter';
        letter.setAttribute('aria-hidden', 'true');
        letter.style.setProperty('--koi-shortcut-h', String(hueFor(site.url)));
        letter.textContent = (site.name.match(/[a-z0-9]/i) || [site.name.charAt(0) || '?'])[0].toUpperCase();
        mark.appendChild(letter);
        attachFavicon(mark, site.url, siteFaviconSources(site.url));
        link.appendChild(mark);

        cell.appendChild(link);
        return cell;
    }

    function renderRecent() {
        const taken = new Set();
        items.forEach(item => {
            const origin = originOf(item.url);
            if (origin) taken.add(origin);
        });
        const sites = recent
            .filter(site => !taken.has(originOf(site.url)))
            .slice(0, RECENT_LIMIT);

        recentRow.textContent = '';
        if (!sites.length) {
            recentRow.hidden = true;
            return;
        }
        sites.forEach(site => recentRow.appendChild(recentTile(site)));
        recentRow.hidden = false;
    }

    function refreshRecent() {
        const api = historyApi();
        if (!api) return;                 // plain page: no history access, keep the row hidden
        const token = ++recentToken;
        searchHistory(api).then(list => {
            if (token !== recentToken) return;
            recent = recentFromHistory(list);
            renderRecent();
        });
    }

    function onVisibility() {
        if (document.visibilityState === 'visible') refreshRecent();
    }

    /* ── Drag to reorder ──
     * Pointer events rather than HTML5 drag-and-drop: the latter never fires on
     * touch. A 6px threshold keeps a normal click a click; after that a clone
     * follows the pointer while the real cell is moved through the grid, so the
     * other tiles reflow live. On release the DOM order becomes the saved order. */

    function beginDrag(event, cell, link) {
        if (editing || dragState) return;
        if (event.button !== 0 || event.isPrimary === false) return;
        dragState = {
            cell, link,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
            ghost: null,
            startOrder: items.map(item => item.url)
        };
        window.addEventListener('pointermove', onDragMove, { passive: false });
        window.addEventListener('pointerup', onDragEnd);
        window.addEventListener('pointercancel', onDragCancel);
    }

    function startDrag(event) {
        const drag = dragState;
        const rect = drag.cell.getBoundingClientRect();
        drag.moved = true;
        drag.cell.classList.add('koi-drag-source');
        box.classList.add('dragging');

        const ghost = drag.cell.cloneNode(true);
        ghost.classList.add('koi-drag-ghost');
        ghost.classList.remove('koi-drag-source');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.left = rect.left + 'px';
        ghost.style.top = rect.top + 'px';
        ghost.style.width = rect.width + 'px';
        ghost.style.height = rect.height + 'px';
        ghost.style.transform = 'translate(0px, 0px) scale(1.07)';
        document.body.appendChild(ghost);
        drag.ghost = ghost;

        try { drag.link.setPointerCapture(drag.pointerId); } catch (e) { /* pointer already gone */ }
    }

    function onDragMove(event) {
        const drag = dragState;
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (!drag.moved) {
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (Math.sqrt(dx * dx + dy * dy) < 6) return;
            startDrag(event);
        }
        event.preventDefault();
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (drag.ghost) {
            drag.ghost.style.transform = 'translate(' + dx + 'px, ' + dy + 'px) scale(1.07)';
        }
        reorderAt(event.clientX, event.clientY);
    }

    function reorderAt(x, y) {
        const drag = dragState;
        const under = document.elementFromPoint(x, y);
        if (!under || !under.closest) return;
        const target = under.closest('.koi-shortcut-cell');
        if (!target || target === drag.cell || target.contains(drag.cell)) return;
        if (!grid.contains(target)) return;

        // The add tile always stays last: dropping on it appends before it.
        if (target.classList.contains('koi-add-cell')) {
            grid.insertBefore(drag.cell, target);
            return;
        }
        const rect = target.getBoundingClientRect();
        const after = (x - (rect.left + rect.width / 2)) +
                      (y - (rect.top + rect.height / 2)) > 0;
        grid.insertBefore(drag.cell, after ? target.nextSibling : target);
    }

    function cleanupDragListeners(drag) {
        window.removeEventListener('pointermove', onDragMove);
        window.removeEventListener('pointerup', onDragEnd);
        window.removeEventListener('pointercancel', onDragCancel);
        try { drag.link.releasePointerCapture(drag.pointerId); } catch (e) { /* already released */ }
    }

    function onDragEnd(event) {
        const drag = dragState;
        if (!drag || event.pointerId !== drag.pointerId) return;
        cleanupDragListeners(drag);
        if (!drag.moved) {
            dragState = null;
            return;                       // a plain click still navigates
        }

        if (drag.ghost) drag.ghost.remove();
        drag.cell.classList.remove('koi-drag-source');
        box.classList.remove('dragging');
        suppressClick = true;
        window.setTimeout(() => { suppressClick = false; }, 80);

        const ordered = Array.from(grid.querySelectorAll('.koi-shortcut-cell:not(.koi-add-cell)'))
            .map(cell => ({ name: cell.dataset.name, url: cell.dataset.url }));
        const changed = ordered.length === drag.startOrder.length &&
            ordered.some((entry, index) => entry.url !== drag.startOrder[index]);
        dragState = null;

        if (changed) {
            items = ordered
                .map(entry => ({ name: sanitizeName(entry.name, entry.url), url: normalizeUrl(entry.url) }))
                .filter(entry => entry.url);
            persist();
            render();
        }
    }

    function onDragCancel() {
        const drag = dragState;
        if (!drag) return;
        cleanupDragListeners(drag);
        if (drag.ghost) drag.ghost.remove();
        drag.cell.classList.remove('koi-drag-source');
        box.classList.remove('dragging');
        dragState = null;
        render();                          // restore the saved order
    }

    box.addEventListener('click', event => {
        if (!suppressClick) return;
        const link = event.target.closest && event.target.closest('.koi-shortcut');
        if (!link) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
    }, true);
    box.addEventListener('dragstart', event => {
        if (event.target.closest && event.target.closest('.koi-shortcut')) event.preventDefault();
    });

    function openForm() {
        if (editing || items.length >= MAX_SHORTCUTS) return;
        editing = true;
        box.classList.add('editing');
        grid.hidden = true;
        form.hidden = false;
        setError('');
        nameInput.value = '';
        urlInput.value = '';
        window.requestAnimationFrame(() => nameInput.focus());
    }

    function closeForm(focusAdd) {
        if (!editing) return;
        editing = false;
        box.classList.remove('editing');
        form.hidden = true;
        grid.hidden = false;
        setError('');
        if (focusAdd && addButton.current) addButton.current.focus();
    }

    function submit() {
        const url = normalizeUrl(urlInput.value);
        if (!url) {
            setError('Enter a valid http or https address.');
            urlInput.focus();
            return;
        }
        if (items.some(item => item.url === url)) {
            setError('That shortcut is already here.');
            urlInput.focus();
            return;
        }
        items = items.concat([{ name: sanitizeName(nameInput.value, url), url }]).slice(0, MAX_SHORTCUTS);
        persist();
        render();
        closeForm(true);
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        submit();
    });
    cancelBtn.addEventListener('click', () => closeForm(true));

    form.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            event.preventDefault();
            closeForm(true);
        }
    });

    function onOutsidePointer(event) {
        if (!editing) return;
        if (!box.contains(event.target)) closeForm(false);
    }
    document.addEventListener('pointerdown', onOutsidePointer);

    const offStorage = onSettingsChange(settings => {
        if (dragState && dragState.moved) return;   // do not pull the grid out from under a drag
        items = loadItems(settings);
        render();
    });

    document.addEventListener('visibilitychange', onVisibility);
    render();
    refreshRecent();
    window.requestAnimationFrame(() => box.classList.add('in'));

    function dispose() {
        offStorage();
        document.removeEventListener('pointerdown', onOutsidePointer);
        document.removeEventListener('visibilitychange', onVisibility);
        box.remove();
        style.remove();
        releaseTopStack();
        delete window.__koiShortcuts;
    }

    window.__koiShortcuts = {
        element: box,
        get items() { return items.map(item => ({ ...item })); },
        open: openForm,
        close: closeForm,
        dispose
    };
    return dispose;
}
