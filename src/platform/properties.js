import { readSettings, onSettingsChange } from '../storage/settings-store.js';

/** Wrap { key: value } in the host-property shape ({ key: { value } }); both sources share the same applier below. */
function asProperties(flat) {
    const out = {};
    for (const [k, v] of Object.entries(flat || {})) out[k] = { value: v };
    return out;
}

/** Canonical IANA zone name, '' for local time, or null when the value is invalid. */
function canonicalTimeZone(value) {
    if (typeof value !== 'string') return null;
    const zone = value.trim();
    if (!zone) return '';
    try {
        return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
    } catch (e) {
        return null;
    }
}

export function attachProperties(config, syncKois) {
    const previous = window.wallpaperPropertyListener, previousLively = window.livelyPropertyListener;
    /* A desktop host is exactly the thing that injects a property listener before
     * our scripts load. The first-run welcome asks this before putting a modal on
     * screen: over Wallpaper Engine / Lively the page is the background, and a
     * modal over the user's icons would be a bug. */
    window.__koiHosted = !!(previous && typeof previous.applyUserProperties === 'function');
    const numeric = { fishCount: [0, 300], fishSpeed: [0, 5], fishSize: [0.1, 5], rippleStrength: [0, 5], waterHue: [0, 360], weather: [0, 1], nightDim: [0, 1.3], clockFormat: [0, 1], qualityFloor: [0, 1] };
    const applyUserProperties = properties => {
        for (const [key, property] of Object.entries(properties || {})) {
            if (!(key in config) || !property || !('value' in property)) continue;
            let value = property.value;
            if (numeric[key]) {
                value = Number(value);
                if (!Number.isFinite(value)) continue;
                const [min, max] = numeric[key];
                value = Math.max(min, Math.min(max, value));
                if (key === 'fishCount' || key === 'weather' || key === 'clockFormat') value = Math.round(value);
            } else if (typeof config[key] === 'boolean') {
                if (typeof value !== 'boolean') continue;
            } else if (typeof config[key] === 'string') {
                if (typeof value !== 'string') continue;
                if (key === 'clockTimezone') {
                    value = canonicalTimeZone(value);
                    if (value === null) continue;
                }
            } else continue;
            config[key] = value;
            if (key === 'fishCount') syncKois();
            if (key === 'waterHue') document.body.style.backgroundColor = 'hsl(' + value + ',75%,18%)';
        }
    };
    /* ── General properties (WE sends these on load and when the user changes
     * performance settings) ──
     * The official FPS Limiter requires the wallpaper to honour the user's frame
     * cap; without listening for this event we would be ignoring it. */
    const applyGeneralProperties = properties => {
        const fps = Number(properties && properties.fps);
        if (Number.isFinite(fps) && fps >= 0) config.fps = fps;
    };
    window.wallpaperPropertyListener = { applyUserProperties, applyGeneralProperties };
    window.livelyPropertyListener = (name, value) => applyUserProperties({ [name]: { value } });

    /* ── The standalone-app path (2026-09-26) ──
     * The desktop app has no host properties panel, so its settings window writes
     * values into localStorage. Apply them once at startup and listen for later
     * changes (the storage event is a same-origin broadcast across windows).
     * That way the settings panel and the WE/Lively panel go through the same
     * application logic instead of two diverging behaviours. */
    applyUserProperties(asProperties(readSettings()));
    const offStore = onSettingsChange(next => applyUserProperties(asProperties(next)));

    return () => {
        window.wallpaperPropertyListener = previous;
        window.livelyPropertyListener = previousLively;
        offStore();
    };
}
