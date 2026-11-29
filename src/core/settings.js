export const DEFAULT_SETTINGS = {
    // Master switch for the extension's new-tab experience. Off shows a small
    // paused page so the switch can always be turned back on; Chrome does not
    // allow an extension to re-enable itself after disabling itself.
    extensionEnabled: true,

    // Nobody calls wallpaperPropertyListener in a plain browser, so the defaults
    // have to look right on their own. The time this was set to 0, the page was
    // nothing but an empty pond — the host pushes real values, but a default is
    // still what a browser user sees.
    fishCount: 80,

    useGpuCaustics: true,
    useGpuRipples: true,
    waterHue: 195,
    fishSpeed: 1.5,

    enableCaustics: true,
    enableFeeding: true,
    shyFish: true,
    fishSize: 1.45,
    rippleStrength: 1.0,

    // Weather (2026-09-26): 0 = clear, 1 = rain (overcast was dropped by user
    // decision). This is a **numeric index** because both the WPE combo and the
    // Lively dropdown hand back numbers, not strings.
    // The default of 0 reproduces today's frame-for-frame look (see the notes in
    // core/environment.js).
    weather: 0,

    // Idle events (2026-09-26): leaves and petals when nobody is interacting.
    // On by default — it changes no existing behaviour (its own random stream,
    // its own ripple pool) and only adds a few things to the weather layer.
    idleEvents: true,

    // Clock: the time/date line in the top-right of the pond. On by default
    // because it belongs with "light follows real time". Anyone who does not
    // want text on their wallpaper can turn it off in the host properties panel
    // or the in-page settings panel (it only stops drawing; nothing is unloaded).
    showClock: true,
    // Clock format: 1 = 24-hour (13:30), 0 = 12-hour (1:30 PM). The default keeps
    // the original 24-hour look; change it in the in-page settings panel or host.
    clockFormat: 1,
    // Time zone for the clock: '' follows the desktop's local time; any IANA
    // zone (for example 'Asia/Tokyo') shows that zone's time and date instead.
    clockTimezone: '',

    // Name used by the greeting heading above the search bar. A browser page
    // cannot read the desktop's user name, so this stays empty until it is typed
    // in the settings panel; the greeting then simply drops the name.
    userName: '',

    // Web search engine used by the top search bar. The bar supplies the picker;
    // unknown saved values fall back to Google without breaking the page.
    searchEngine: 'google',

    // Day phases (2026-09-26): make sky colour and light direction follow the
    // real clock. **On by default** (user decision) — it agrees with the clock in
    // the pond (at 22:07 the water really does look like night). Turn it off in
    // the host panel if you prefer a fixed look.
    dayCycle: true,
    // Frame-rate cap (0 = unlimited). Pushed by the host: WE sends it through
    // applyGeneralProperties({fps}); see core/loop.js and platform/properties.js.
    fps: 0,
    // Lowest fraction of full resolution the adaptive renderer may drop to
    // (0.2–1, 0 = use the device profile's own floor). The renderer measures
    // frame pace and trades sharpness for speed down to this bound, so lowering
    // it is how a slow machine gets a smoother pond at the cost of some blur.
    qualityFloor: 0,
    // Night dimming multiplier (0–1.3, 1.0 = the current look). "Too dark at
    // night" is the biggest taste disagreement around this feature, so it gets
    // its own fine-grained control.
    nightDim: 1.0
};

export function createSettings() { return { ...DEFAULT_SETTINGS }; }
