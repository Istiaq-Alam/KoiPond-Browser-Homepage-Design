/**
 * Settings storage for the standalone app (2026-09-26).
 *
 * Why localStorage instead of adding an IPC layer:
 *   The settings window and the wallpaper window are **same-origin**, so
 *   localStorage is already shared; and the `storage` event is a **same-origin
 *   broadcast across windows** — so the wallpaper window receives changes live
 *   without any IPC (custom fish sync uses this channel too).
 *   Result: WE / Lively use the host properties panel, the standalone app uses
 *   this, and **both end up writing into the same config**, so neither gameplay
 *   nor rendering needs a conditional branch (one config is the single source of
 *   truth).
 *
 * Values are a flat **property-name → value** object (keys exactly match the host
 * property names):
 *   { dayCycle: true, nightDim: 0.8, fishCount: 60, ... }
 * so they can be fed straight into platform/properties.js, which already handles
 * types, ranges and rounding.
 */
export const SETTINGS_KEY = 'koi.settings.v1';

export function readSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        const o = raw ? JSON.parse(raw) : null;
        return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch (e) { return {}; }
}

/** Merge-write (pass only the changed keys); returns the full settings, or null on failure. */
export function writeSettings(patch) {
    try {
        const next = { ...readSettings(), ...(patch || {}) };
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        return next;
    } catch (e) { return null; }
}

/** Clear = back to factory defaults (defaults live in core/settings.js and in project.json values). */
export function clearSettings() {
    try { localStorage.removeItem(SETTINGS_KEY); return true; } catch (e) { return false; }
}

/**
 * Listen for changes written by another window (the storage event only fires for
 * writes from **other** windows, so the current window must apply its own change
 * itself).
 */
export function onSettingsChange(cb) {
    const handler = e => { if (e.key === SETTINGS_KEY) cb(readSettings()); };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
}
