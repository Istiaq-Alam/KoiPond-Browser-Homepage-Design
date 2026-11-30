import { onSettingsChange, writeSettings } from '../storage/settings-store.js';
import { ensureTopStack, releaseTopStack } from './top-stack.js';

// Logos are inline so the bar works offline, on file://, and without a favicon
// request. The picker shows these marks only; names live in titles/aria-labels.
const GOOGLE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.86c2.26-2.08 3.58-5.14 3.58-8.86z"/>' +
    '<path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.86-3c-1.08.72-2.45 1.16-4.09 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"/>' +
    '<path fill="#FBBC05" d="M5.27 14.3a7.2 7.2 0 0 1 0-4.6V6.61H1.29a12 12 0 0 0 0 10.78l3.98-3.09z"/>' +
    '<path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"/></svg>';
const BING_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#0078D4" aria-hidden="true" focusable="false">' +
    '<path d="m5.71 3l3.593 1.264v12.645l5.061-2.919l-2.48-1.165l-1.566-3.897l7.974 2.802v4.073l-8.984 5.183l-3.595-2z"/></svg>';
const DUCKDUCKGO_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#DE5833" aria-hidden="true" focusable="false">' +
    '<path d="M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12 12-5.37 12-12S18.63 0 12 0zm0 .984C18.083.984 23.016 5.916 23.016 12S18.084 23.016 12 23.016.984 18.084.984 12C.984 5.917 5.916.984 12 .984zm0 .938C6.434 1.922 1.922 6.434 1.922 12c0 4.437 2.867 8.205 6.85 9.55-.237-.82-.776-2.753-1.6-6.052-1.184-4.741-2.064-8.606 2.379-9.813.047-.011.064-.064.03-.093-.514-.467-1.382-.548-2.233-.38a.06.06 0 0 1-.07-.058c0-.011 0-.023.011-.035.205-.286.572-.507.822-.64a1.843 1.843 0 0 0-.607-.335c-.059-.022-.059-.12-.006-.144.006-.006.012-.012.024-.012 1.749-.233 3.586.292 4.49 1.448.011.011.023.017.035.023 2.968.635 3.509 4.837 3.328 5.998a9.607 9.607 0 0 0 2.346-.576c.746-.286 1.008-.222 1.101-.053.1 1.193-.018.513-.28.81-.496.567-1.393 1.01-2.974 1.137-.546.044-1.029.024-1.445.006-.789-.035-1.339-.059-1.633.39-.192.298-.041.998 1.487 1.22 1.09.157 2.078.047 2.798-.034.643-.07 1.073-.118 1.172.069.21.402-.996 1.207-3.066 1.224-.158 0-.315-.006-.467-.011-1.283-.065-2.227-.414-2.816-.735a.094.094 0 0 1-.035-.017c-.105-.059-.31.045-.188.267.07.134.444.478 1.004.776-.058.466.087 1.184.338 2l.088-.016c.041-.009.087-.019.134-.025.507-.082.775.012.926.175.717-.536 1.913-1.294 2.03-1.154.583.694.66 2.332.53 2.99-.004.012-.017.024-.04.035-.274.117-1.783-.296-1.783-.511-.059-1.075-.26-1.173-.493-1.225h-.156c.006.006.012.018.018.03l.052.12c.093.257.24 1.063.13 1.26-.112.199-.835.297-1.284.303-.443.006-.543-.158-.637-.408-.07-.204-.103-.675-.103-.95a.857.857 0 0 1 .012-.216c-.134.058-.333.193-.397.281-.017.262-.017.682.123 1.149.07.221-1.518 1.164-1.74.99-.227-.181-.634-1.952-.459-2.67-.187.017-.338.075-.42.191-.367.508.093 2.933.582 3.248.257.169 1.54-.553 2.176-1.095.105.145.305.158.553.158.326-.012.782-.06 1.103-.158.192.45.423.972.613 1.388 4.47-1.032 7.803-5.037 7.803-9.82 0-5.566-4.512-10.078-10.078-10.078zm1.791 5.646c-.42 0-.678.146-.795.332-.023.047.047.094.094.07.14-.075.357-.161.701-.156.328.006.516.09.67.159l.023.01c.041.017.088-.03.059-.065-.134-.18-.332-.35-.752-.35zm-5.078.198a1.24 1.24 0 0 0-.522.082c-.454.169-.67.526-.67.76 0 .051.112.057.141.011.081-.123.21-.31.617-.478.408-.17.73-.146.951-.094.047.012.083-.041.041-.07a.989.989 0 0 0-.558-.211zm5.434 1.423a.651.651 0 0 0-.655.647.652.652 0 0 0 1.307 0 .646.646 0 0 0-.652-.647zm.283.262h.008a.17.17 0 0 1 .17.17c0 .093-.077.17-.17.17a.17.17 0 0 1-.17-.17c0-.09.072-.165.162-.17zm-5.358.076a.752.752 0 0 0-.758.758c0 .42.338.758.758.758s.758-.337.758-.758a.756.756 0 0 0-.758-.758zm.328.303h.01c.112 0 .2.089.2.2 0 .11-.088.197-.2.197a.195.195 0 0 1-.197-.198c0-.107.082-.194.187-.199z"/></svg>';
const YAHOO_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#6001D2" aria-hidden="true" focusable="false">' +
    '<path d="M3.2 4.2h4.5l4.3 7.2 4.3-7.2h4.5l-6.6 10.4v5.2h-4.4v-5.2z"/>' +
    '<circle cx="20.1" cy="17.6" r="1.35"/>' +
    '<path d="M18.85 4.2h2.5v8.2h-2.5z"/></svg>';
const CHEVRON_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m2.5 4.5 3.5 3.5 3.5-3.5"/></svg>';
const SEARCH_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4.4 4.4"/></svg>';

const ENGINES = [
    { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=', icon: GOOGLE_ICON },
    { id: 'bing', name: 'Bing', url: 'https://www.bing.com/search?q=', icon: BING_ICON },
    { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=', icon: DUCKDUCKGO_ICON },
    { id: 'yahoo', name: 'Yahoo', url: 'https://search.yahoo.com/search?p=', icon: YAHOO_ICON }
];
const ENGINE_MAP = {};
ENGINES.forEach(engine => { ENGINE_MAP[engine.id] = engine; });

// Autocomplete sources. These are the undocumented endpoints the engines' own
// search boxes call: no key, but no CORS headers either, and the extension's
// Manifest V3 policy forbids loading remote scripts. So the bar picks its road
// at runtime — fetch with host permissions inside the extension page, JSONP
// (a <script> tag) on the plain website, which has no such policy.
//
// Bing's own osjson endpoint answers 204 to everything now; Yahoo's suggestions
// come from Bing's index, so Bing uses that source to stay on the engine the
// user picked. The response shapes differ per engine, hence the parser:
//   Google  [query, ["suggestion", ...], ...]
//   Yahoo   { q, r: [{ k: "suggestion" }, ...] }
//   DDG     [{ phrase: "suggestion" }, ...] (also strings)
const SUGGEST_LIMIT = 8;
const SUGGEST_DELAY = 160;
const SUGGEST_TIMEOUT = 4000;

function suggestLanguage() {
    const tag = (typeof navigator !== 'undefined' && (navigator.language || '')) || 'en';
    return tag.split('-')[0] || 'en';
}

const SUGGEST_SOURCES = {
    google: {
        url: query => 'https://suggestqueries.google.com/complete/search?client=firefox&ie=utf-8&oe=utf-8&hl=' +
            suggestLanguage() + '&q=' + encodeURIComponent(query),
        parse: payload => (payload && Array.isArray(payload[1]) ? payload[1] : [])
    },
    bing: {
        url: query => 'https://search.yahoo.com/sugg/gossip/gossip-us-ura/?output=sd1&nresults=10&command=' +
            encodeURIComponent(query),
        parse: payload => (payload && Array.isArray(payload.r) ? payload.r.map(entry => entry && entry.k) : [])
    },
    duckduckgo: {
        // Fixed callback name: DuckDuckGo ignores any other and answers plain JSON.
        callbackName: 'autocompleteCallback',
        url: query => 'https://duckduckgo.com/ac/?type=list&q=' + encodeURIComponent(query),
        // type=list answers OpenSearch shape; without it DDG sends [{ phrase }].
        parse: payload => {
            if (!Array.isArray(payload)) return [];
            if (Array.isArray(payload[1])) return payload[1];
            return payload.map(entry => (entry && entry.phrase) || (typeof entry === 'string' ? entry : ''));
        }
    },
    yahoo: {
        url: query => 'https://search.yahoo.com/sugg/gossip/gossip-us-ura/?output=sd1&nresults=10&command=' +
            encodeURIComponent(query),
        parse: payload => (payload && Array.isArray(payload.r) ? payload.r.map(entry => entry && entry.k) : [])
    }
};

function isExtensionPage() {
    return typeof location !== 'undefined' &&
        /^(chrome|moz|ms-browser|safari-web)-extension:$/.test(location.protocol);
}

const CAN_FETCH_SUGGESTIONS = isExtensionPage();

let jsonpSeq = 0;

/** Load a JSONP suggestion feed; returns a handle whose cancel() drops it. */
function openJsonp(url, callbackName, onResult) {
    if (typeof document === 'undefined') return { cancel: () => {} };
    const name = callbackName || '__koiSuggest' + (++jsonpSeq);
    const script = document.createElement('script');
    let finished = false;
    let timer = 0;

    function teardown() {
        window.clearTimeout(timer);
        script.remove();
        try { delete window[name]; } catch (error) { window[name] = undefined; }
    }
    function finish(payload) {
        if (finished) return;
        finished = true;
        teardown();
        onResult(payload);
    }

    window[name] = payload => finish(payload);
    timer = window.setTimeout(() => finish(null), SUGGEST_TIMEOUT);
    script.onerror = () => finish(null);
    script.async = true;
    script.src = url + '&callback=' + encodeURIComponent(name);
    document.head.appendChild(script);
    return { cancel: () => { if (!finished) { finished = true; teardown(); } } };
}

async function fetchSuggestions(source, query, signal) {
    const response = await fetch(source.url(query), {
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json, text/javascript;q=0.9, */*;q=0.8' }
    });
    if (!response.ok) return [];
    const body = await response.text();
    // A 1-byte or blank body (the engines do this for some inputs) is not JSON.
    if (!body.trim()) return [];
    // Hand back the raw payload, exactly like the JSONP path: deliver() parses
    // it once. Parsing here too fed the parser its own output ([] for Google).
    return JSON.parse(body);
}

const CSS = `
#koi-search {
    /* Position belongs to #koi-top-stack, which also holds the greeting above it;
       the form only owns its own size, so the two cannot drift apart. */
    position: relative;
    /* The backdrop-filter below makes this form its own stacking context, so
       the suggestion panel's z-index only counts *inside* the bar. The shortcuts
       dock sits after it in the column and would paint over the open panel;
       raising the bar keeps its dropdown above the dock. */
    z-index: 5;
    width: 100%;
    height: 56px;
    display: flex;
    align-items: center;
    padding: 6px;
    box-sizing: border-box;
    border: 1px solid rgba(255, 255, 255, 0.30);
    border-radius: 28px;
    /* Liquid glass: a lit upper-left face, a transparent middle, and a darker
       water-toned lower edge. Inline gradients keep it independent of any image. */
    background:
        radial-gradient(130% 180% at 10% -40%, rgba(255,255,255,0.38), rgba(255,255,255,0) 55%),
        linear-gradient(115deg, rgba(235,250,241,0.15), rgba(232,244,236,0.04) 42%, rgba(7,32,33,0.24)),
        rgba(18,58,55,0.28);
    box-shadow:
        0 20px 48px rgba(0,14,15,0.30),
        0 3px 10px rgba(0,14,15,0.18),
        inset 0 1px 0 rgba(255,255,255,0.46),
        inset 0 -1px 0 rgba(0,0,0,0.18);
    -webkit-backdrop-filter: blur(18px) saturate(135%);
    backdrop-filter: blur(18px) saturate(135%);
    color: var(--koi-ink, #f1efdf);
    font: 16px/1.2 var(--koi-font, system-ui, sans-serif);
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
#koi-search:focus-within {
    border-color: rgba(231,238,220,0.58);
    box-shadow:
        0 24px 55px rgba(0,14,15,0.34),
        0 3px 12px rgba(0,14,15,0.20),
        inset 0 1px 0 rgba(255,255,255,0.56),
        inset 0 -1px 0 rgba(0,0,0,0.20),
        0 0 0 3px rgba(216,135,150,0.12);
}
.koi-search-engine { position: relative; flex: none; display: flex; align-items: center; }
#koi-search-engine-toggle {
    height: 44px;
    min-width: 50px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0 7px;
    border: 0;
    border-radius: 22px;
    background: transparent;
    color: var(--koi-ink, #f1efdf);
    cursor: pointer;
    font: inherit;
    transition: background 0.18s ease;
}
#koi-search-engine-toggle:hover { background: rgba(255,255,255,0.11); }
#koi-search-engine-toggle:focus-visible { outline: 2px solid var(--koi-accent, #d88796); outline-offset: 2px; }
.koi-engine-icon, .koi-engine-icon svg { width: 24px; height: 24px; display: block; }
.koi-search-caret { width: 12px; height: 12px; display: block; opacity: 0.68; transition: transform 0.18s ease; }
.koi-search-caret svg { width: 12px; height: 12px; display: block; }
#koi-search-engine-toggle[aria-expanded="true"] .koi-search-caret { transform: rotate(180deg); }
.koi-search-divider {
    width: 1px;
    height: 24px;
    flex: none;
    margin: 0 2px;
    background: rgba(255,255,255,0.20);
    box-shadow: 1px 0 0 rgba(0,0,0,0.10);
}
#koi-search-input {
    flex: 1;
    min-width: 0;
    width: 100%;
    height: 100%;
    padding: 0 10px;
    border: 0;
    outline: 0;
    background: transparent;
    color: #f7fbf7;
    font: inherit;
    letter-spacing: 0.005em;
    text-shadow: 0 1px 8px rgba(0,0,0,0.24);
    color-scheme: dark;
}
#koi-search-input::placeholder { color: rgba(236,246,239,0.64); opacity: 1; }
#koi-search-input::-webkit-search-cancel-button,
#koi-search-input::-webkit-search-decoration { -webkit-appearance: none; appearance: none; }
#koi-search-submit {
    width: 44px;
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid rgba(255,255,255,0.22);
    border-radius: 50%;
    background: linear-gradient(180deg, rgba(255,255,255,0.20), rgba(255,255,255,0.07));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.32), 0 2px 8px rgba(0,0,0,0.16);
    color: var(--koi-ink, #f1efdf);
    cursor: pointer;
    transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
}
#koi-search-submit:hover {
    background: linear-gradient(180deg, rgba(216,135,150,0.34), rgba(216,135,150,0.16));
    border-color: rgba(216,135,150,0.50);
    transform: scale(1.03);
}
#koi-search-submit:active { transform: scale(0.97); }
#koi-search-submit:focus-visible { outline: 2px solid var(--koi-accent, #d88796); outline-offset: 2px; }
#koi-search-submit svg { width: 20px; height: 20px; display: block; }
#koi-search-engine-menu {
    position: absolute;
    top: calc(100% + 10px);
    left: -2px;
    z-index: 2;
    display: none;
    flex-direction: column;
    gap: 4px;
    padding: 6px;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 22px;
    background:
        radial-gradient(130% 160% at 10% -40%, rgba(255,255,255,0.34), rgba(255,255,255,0) 58%),
        linear-gradient(145deg, rgba(235,250,241,0.16), rgba(7,32,33,0.30)),
        rgba(18,58,55,0.54);
    box-shadow:
        0 16px 38px rgba(0,14,15,0.34),
        inset 0 1px 0 rgba(255,255,255,0.44),
        inset 0 -1px 0 rgba(0,0,0,0.18);
    -webkit-backdrop-filter: blur(20px) saturate(140%);
    backdrop-filter: blur(20px) saturate(140%);
}
#koi-search-engine-menu.open { display: flex; }
.koi-engine-choice {
    width: 38px;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 50%;
    background: transparent;
    color: var(--koi-ink, #f1efdf);
    cursor: pointer;
    transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}
.koi-engine-choice:hover { background: rgba(255,255,255,0.13); transform: translateY(-1px); }
.koi-engine-choice:focus-visible { outline: 2px solid var(--koi-accent, #d88796); outline-offset: 1px; }
.koi-engine-choice[aria-checked="true"] {
    background: rgba(216,135,150,0.22);
    border-color: rgba(216,135,150,0.52);
    box-shadow: 0 0 18px rgba(216,135,150,0.14), inset 0 1px 0 rgba(255,255,255,0.22);
}
.koi-engine-choice svg { width: 22px; height: 22px; display: block; }

/* Suggestions: the same liquid glass as the bar — lit crown, clear body, dark
   water at the base — so the dropdown reads as the bar's own surface. */
#koi-search-suggest {
    position: absolute;
    top: calc(100% + 10px);
    left: 0;
    right: 0;
    z-index: 3;
    display: none;
    flex-direction: column;
    gap: 2px;
    max-height: min(46vh, 372px);
    padding: 6px;
    box-sizing: border-box;
    /* The row area scrolls, not the panel, so the attribution line below stays
       visible however long the list gets. */
    overflow: hidden;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 22px;
    background:
        radial-gradient(130% 160% at 10% -40%, rgba(255,255,255,0.34), rgba(255,255,255,0) 58%),
        linear-gradient(145deg, rgba(235,250,241,0.16), rgba(7,32,33,0.30)),
        rgba(18,58,55,0.54);
    box-shadow:
        0 16px 38px rgba(0,14,15,0.34),
        inset 0 1px 0 rgba(255,255,255,0.44),
        inset 0 -1px 0 rgba(0,0,0,0.18);
    -webkit-backdrop-filter: blur(20px) saturate(140%);
    backdrop-filter: blur(20px) saturate(140%);
    animation: koi-suggest-in 0.16s ease-out;
}
#koi-search-suggest.open { display: flex; }
#koi-search-suggest-list {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
}
#koi-search-suggest-list::-webkit-scrollbar { width: 8px; }
#koi-search-suggest-list::-webkit-scrollbar-thumb {
    border-radius: 8px;
    background: rgba(255,255,255,0.20);
}
/* Attribution, not a choice: a quiet hairline the glass fades into. */
.koi-suggest-source {
    flex: none;
    margin-top: 2px;
    padding: 7px 12px 3px;
    border-top: 1px solid rgba(255,255,255,0.12);
    color: rgba(236,246,239,0.54);
    font-size: 11px;
    letter-spacing: 0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-shadow: 0 1px 6px rgba(0,0,0,0.18);
}
@keyframes koi-suggest-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
}
.koi-suggest-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 12px;
    box-sizing: border-box;
    border: 1px solid transparent;
    border-radius: 16px;
    background: transparent;
    color: var(--koi-ink, #f1efdf);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease;
}
.koi-suggest-item:hover,
.koi-suggest-item[aria-selected="true"] {
    border-color: rgba(216,135,150,0.40);
    background: linear-gradient(180deg, rgba(216,135,150,0.26), rgba(216,135,150,0.14));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.20);
}
.koi-suggest-icon { flex: none; display: flex; opacity: 0.58; }
.koi-suggest-icon svg { width: 15px; height: 15px; display: block; }
.koi-suggest-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-shadow: 0 1px 6px rgba(0,0,0,0.22);
}
.koi-suggest-match { font-weight: 600; color: #ffffff; }

@media (max-width: 600px) {
    #koi-search { height: 48px; padding: 4px; border-radius: 24px; }
    #koi-search-engine-toggle { height: 40px; min-width: 44px; padding: 0 5px; }
    .koi-engine-icon, .koi-engine-icon svg { width: 21px; height: 21px; }
    #koi-search-input { padding: 0 6px; font-size: 15px; }
    #koi-search-submit { width: 38px; height: 38px; }
    #koi-search-submit svg { width: 18px; height: 18px; }
    #koi-search-engine-menu { top: calc(100% + 8px); }
    #koi-search-suggest { top: calc(100% + 8px); padding: 5px; border-radius: 20px; }
    .koi-suggest-item { padding: 8px 10px; font-size: 15px; }
}
@media (max-width: 380px) {
    #koi-search-input { font-size: 14px; }
    .koi-search-divider { display: none; }
}
@media (max-height: 620px) {
    #koi-search { height: 48px; padding: 4px; border-radius: 24px; }
    #koi-search-engine-toggle { height: 40px; }
}
@media (max-height: 560px) {
    #koi-search { height: 42px; }
    #koi-search-engine-toggle { height: 34px; min-width: 42px; }
    #koi-search-submit { width: 34px; height: 34px; }
    #koi-search-submit svg { width: 17px; height: 17px; }
    #koi-search-suggest { max-height: 38vh; }
}
@media (prefers-reduced-motion: reduce) {
    #koi-search, #koi-search-engine-toggle, .koi-search-caret,
    #koi-search-submit, .koi-engine-choice, .koi-suggest-item { transition: none; }
    #koi-search-suggest { animation: none; }
}
`;

export function createSearchBar({ config }) {
    if (typeof document === 'undefined') return () => {};
    if (window.__koiSearchBar) return window.__koiSearchBar.dispose;
    if (typeof applyThemeCssVars === 'function') applyThemeCssVars();

    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    const form = document.createElement('form');
    form.id = 'koi-search';
    form.setAttribute('role', 'search');

    const engineWrap = document.createElement('div');
    engineWrap.className = 'koi-search-engine';

    const toggle = document.createElement('button');
    toggle.id = 'koi-search-engine-toggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-haspopup', 'menu');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'koi-search-engine-menu');

    const iconSlot = document.createElement('span');
    iconSlot.className = 'koi-engine-icon';
    const caret = document.createElement('span');
    caret.className = 'koi-search-caret';
    caret.innerHTML = CHEVRON_ICON;
    toggle.appendChild(iconSlot);
    toggle.appendChild(caret);

    const menu = document.createElement('div');
    menu.id = 'koi-search-engine-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Search engine');

    const choices = {};
    ENGINES.forEach(engine => {
        const choice = document.createElement('button');
        choice.type = 'button';
        choice.className = 'koi-engine-choice';
        choice.setAttribute('role', 'menuitemradio');
        choice.setAttribute('aria-checked', 'false');
        choice.setAttribute('aria-label', engine.name);
        choice.title = engine.name;
        choice.innerHTML = engine.icon;
        choice.addEventListener('click', () => {
            setEngine(engine.id, true);
            closeMenu(true);
        });
        menu.appendChild(choice);
        choices[engine.id] = choice;
    });

    engineWrap.appendChild(toggle);
    engineWrap.appendChild(menu);

    const divider = document.createElement('span');
    divider.className = 'koi-search-divider';

    const input = document.createElement('input');
    input.id = 'koi-search-input';
    input.type = 'search';
    input.name = 'q';
    input.placeholder = 'Search the web';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'Search the web');
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'koi-search-suggest-list');
    input.setAttribute('aria-expanded', 'false');

    const submit = document.createElement('button');
    submit.id = 'koi-search-submit';
    submit.type = 'submit';
    submit.title = 'Search';
    submit.setAttribute('aria-label', 'Search');
    submit.innerHTML = SEARCH_ICON;

    form.appendChild(engineWrap);
    form.appendChild(divider);
    form.appendChild(input);
    form.appendChild(submit);

    // ── Suggestions ──
    // A listbox under the bar, in the same glass. The query is sent to the
    // selected engine's own autocomplete endpoint; nothing is cached or kept.
    const suggest = document.createElement('div');
    suggest.id = 'koi-search-suggest';
    form.appendChild(suggest);

    // Rows scroll on their own so the attribution line stays pinned at the
    // bottom of the glass instead of scrolling away with them.
    const suggestList = document.createElement('div');
    suggestList.id = 'koi-search-suggest-list';
    suggestList.setAttribute('role', 'listbox');
    suggestList.setAttribute('aria-label', 'Search suggestions');
    suggest.appendChild(suggestList);

    // Attribution sits outside the listbox: it is context, not a choice, so it
    // is hidden from the combobox's options.
    const suggestSource = document.createElement('div');
    suggestSource.className = 'koi-suggest-source';
    suggestSource.setAttribute('aria-hidden', 'true');
    suggest.appendChild(suggestSource);

    const suggestState = {
        items: [],
        active: -1,
        timer: 0,
        token: 0,
        pending: null,
        controller: null
    };

    function runSearch(value) {
        const query = String(value === undefined ? input.value : value).trim();
        if (!query) { input.focus(); return; }
        closeSuggest();
        const engine = ENGINE_MAP[config.searchEngine] || ENGINES[0];
        window.location.assign(engine.url + encodeURIComponent(query));
    }

    function closeSuggest() {
        window.clearTimeout(suggestState.timer);
        suggestState.timer = 0;
        cancelSuggestRequest();
        suggestState.items = [];
        suggestState.active = -1;
        suggest.classList.remove('open');
        suggestList.textContent = '';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    }

    function cancelSuggestRequest() {
        if (suggestState.pending) {
            suggestState.pending.cancel();
            suggestState.pending = null;
        }
        if (suggestState.controller) {
            suggestState.controller.abort();
            suggestState.controller = null;
        }
    }

    function setActiveSuggestion(index) {
        const rows = suggestList.children;
        suggestState.active = index;
        Array.prototype.forEach.call(rows, (row, position) => {
            row.setAttribute('aria-selected', String(position === index));
        });
        if (index < 0 || !rows[index]) {
            input.removeAttribute('aria-activedescendant');
            return;
        }
        const row = rows[index];
        input.setAttribute('aria-activedescendant', row.id);
        // Keyboard selection should not scroll rows out of the glass.
        if (row.offsetTop < suggestList.scrollTop) {
            suggestList.scrollTop = row.offsetTop - 6;
        } else if (row.offsetTop + row.offsetHeight > suggestList.scrollTop + suggestList.clientHeight) {
            suggestList.scrollTop = row.offsetTop + row.offsetHeight - suggestList.clientHeight + 6;
        }
    }

    function renderSuggest(query, items) {
        suggestList.textContent = '';
        suggestState.items = items;
        suggestState.active = -1;
        if (!items.length) { closeSuggest(); return; }

        items.forEach((text, index) => {
            const row = document.createElement('button');
            row.type = 'button';
            row.id = 'koi-suggest-' + index;
            row.className = 'koi-suggest-item';
            row.setAttribute('role', 'option');
            row.setAttribute('aria-selected', 'false');
            row.tabIndex = -1;

            const glyph = document.createElement('span');
            glyph.className = 'koi-suggest-icon';
            glyph.innerHTML = SEARCH_ICON;

            const label = document.createElement('span');
            label.className = 'koi-suggest-label';
            const at = text.toLowerCase().indexOf(query.toLowerCase());
            if (at < 0) {
                label.textContent = text;
            } else {
                const match = document.createElement('strong');
                match.className = 'koi-suggest-match';
                match.textContent = text.slice(at, at + query.length);
                label.appendChild(document.createTextNode(text.slice(0, at)));
                label.appendChild(match);
                label.appendChild(document.createTextNode(text.slice(at + query.length)));
            }

            row.appendChild(glyph);
            row.appendChild(label);
            // Keep the caret in the input: no blur, so the panel stays open
            // until the click actually lands.
            row.addEventListener('pointerdown', event => event.preventDefault());
            row.addEventListener('pointerenter', () => setActiveSuggestion(index));
            row.addEventListener('click', () => {
                input.value = text;
                runSearch(text);
            });
            suggestList.appendChild(row);
        });

        const engine = ENGINE_MAP[config.searchEngine] || ENGINES[0];
        suggestSource.textContent = 'Suggestions from ' + engine.name;
        suggestList.scrollTop = 0;
        suggest.classList.add('open');
        input.setAttribute('aria-expanded', 'true');
    }

    function cleanSuggestions(items) {
        const seen = {};
        const cleaned = [];
        items.forEach(item => {
            const text = String(item || '').replace(/\s+/g, ' ').trim();
            const key = text.toLowerCase();
            if (!text || seen[key]) return;
            seen[key] = true;
            cleaned.push(text);
        });
        return cleaned.slice(0, SUGGEST_LIMIT);
    }

    function loadSuggest(query) {
        const engine = ENGINE_MAP[config.searchEngine] || ENGINES[0];
        const source = SUGGEST_SOURCES[engine.id] || SUGGEST_SOURCES.google;
        const token = ++suggestState.token;
        cancelSuggestRequest();

        function deliver(payload) {
            // A newer keystroke or engine change owns the panel now.
            if (token !== suggestState.token) return;
            suggestState.pending = null;
            suggestState.controller = null;
            if (input.value.trim() !== query) return;
            renderSuggest(query, cleanSuggestions(source.parse(payload) || []));
        }

        if (CAN_FETCH_SUGGESTIONS) {
            const controller = new AbortController();
            suggestState.controller = controller;
            fetchSuggestions(source, query, controller.signal)
                .then(deliver)
                .catch(error => {
                    if (error && error.name === 'AbortError') return;
                    deliver(null);
                });
        } else {
            suggestState.pending = openJsonp(source.url(query), source.callbackName, deliver);
        }
    }

    function scheduleSuggest() {
        const query = input.value.trim();
        window.clearTimeout(suggestState.timer);
        suggestState.timer = 0;
        if (!query) { closeSuggest(); return; }
        suggestState.timer = window.setTimeout(() => {
            suggestState.timer = 0;
            loadSuggest(query);
        }, SUGGEST_DELAY);
    }

    input.addEventListener('input', scheduleSuggest);
    input.addEventListener('focus', () => {
        // Coming back to a filled bar reopens what was already fetched.
        if (!input.value.trim() || suggestState.items.length) return;
        scheduleSuggest();
    });

    input.addEventListener('keydown', event => {
        const count = suggestList.children.length;
        if (event.key === 'ArrowDown') {
            if (!count) { scheduleSuggest(); return; }
            event.preventDefault();
            setActiveSuggestion(suggestState.active + 1 >= count ? 0 : suggestState.active + 1);
        } else if (event.key === 'ArrowUp') {
            if (!count) return;
            event.preventDefault();
            setActiveSuggestion(suggestState.active - 1 < 0 ? count - 1 : suggestState.active - 1);
        } else if (event.key === 'Escape') {
            if (!suggest.classList.contains('open')) return;
            event.preventDefault();
            closeSuggest();
        } else if (event.key === 'Tab') {
            closeSuggest();
        } else if (event.key === 'Enter') {
            const picked = suggestState.items[suggestState.active];
            if (!picked) return;
            event.preventDefault();
            input.value = picked;
            runSearch(picked);
        }
    });

    form.addEventListener('focusout', event => {
        if (event.relatedTarget && form.contains(event.relatedTarget)) return;
        closeSuggest();
    });

    function onSuggestOutside(event) {
        if (!suggest.classList.contains('open')) return;
        if (form.contains(event.target)) return;
        closeSuggest();
    }
    document.addEventListener('pointerdown', onSuggestOutside);
    // Above the canvas but below the greeting: one column keeps the spacing stable.
    (ensureTopStack() || document.body).appendChild(form);

    function setEngine(id, persist) {
        const engine = ENGINE_MAP[id] || ENGINES[0];
        config.searchEngine = engine.id;
        iconSlot.innerHTML = engine.icon;
        toggle.title = 'Search engine: ' + engine.name;
        toggle.setAttribute('aria-label', 'Search engine: ' + engine.name + '. Open engine picker');
        ENGINES.forEach(item => {
            choices[item.id].setAttribute('aria-checked', String(item.id === engine.id));
        });
        if (persist) writeSettings({ searchEngine: engine.id });
        // Suggestions belong to the engine, so refetch for the current text.
        if (input.value.trim()) scheduleSuggest(); else closeSuggest();
    }

    function openMenu() {
        closeSuggest();
        menu.classList.add('open');
        toggle.setAttribute('aria-expanded', 'true');
        const selected = choices[config.searchEngine] || choices[ENGINES[0].id];
        window.requestAnimationFrame(() => selected.focus());
    }

    function closeMenu(focusToggle) {
        if (!menu.classList.contains('open')) return;
        menu.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        if (focusToggle) toggle.focus();
    }

    toggle.addEventListener('click', () => {
        menu.classList.contains('open') ? closeMenu() : openMenu();
    });
    toggle.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu();
        }
    });

    menu.addEventListener('keydown', event => {
        const items = Array.from(menu.querySelectorAll('.koi-engine-choice'));
        const index = items.indexOf(document.activeElement);
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
            event.preventDefault();
            items[index < 0 ? 0 : (index + 1) % items.length].focus();
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
            event.preventDefault();
            items[index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length].focus();
        } else if (event.key === 'Home') {
            event.preventDefault();
            items[0].focus();
        } else if (event.key === 'End') {
            event.preventDefault();
            items[items.length - 1].focus();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            closeMenu(true);
        } else if (event.key === 'Tab') {
            closeMenu();
        }
    });

    function onOutsidePointer(event) {
        if (!menu.classList.contains('open')) return;
        if (engineWrap.contains(event.target)) return;
        closeMenu();
    }
    function onDocumentKey(event) {
        if (event.key === 'Escape' && menu.classList.contains('open')) closeMenu(true);
    }
    document.addEventListener('pointerdown', onOutsidePointer);
    document.addEventListener('keydown', onDocumentKey);

    form.addEventListener('submit', event => {
        event.preventDefault();
        runSearch(input.value);
    });

    const offStorage = onSettingsChange(settings => {
        if (settings && typeof settings.searchEngine === 'string') {
            setEngine(settings.searchEngine, false);
        } else {
            setEngine(ENGINES[0].id, false);
        }
    });

    setEngine(config.searchEngine, false);

    function dispose() {
        offStorage();
        closeSuggest();
        document.removeEventListener('pointerdown', onOutsidePointer);
        document.removeEventListener('pointerdown', onSuggestOutside);
        document.removeEventListener('keydown', onDocumentKey);
        form.remove();
        style.remove();
        releaseTopStack();
        delete window.__koiSearchBar;
    }
    window.__koiSearchBar = { open: openMenu, close: closeMenu, dispose };
    return dispose;
}
