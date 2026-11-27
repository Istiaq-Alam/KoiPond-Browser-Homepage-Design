import { THEME, WaterGL } from '../shared/legacy-assets.js';

/**
 * The "phase" of the light — light follows real time (wired in 2026-09-26).
 *
 * In one line: the pond's sky colour and light direction follow the **real
 * clock**, so the scene agrees with the clock line in the pond (when the clock
 * says 22:07, the water really does look like night).
 *
 * ── It only touches light, nothing else ──
 * It writes just three things, all through existing channels:
 *   1. The **day-phase channel** in core/environment.js (relative amounts: caustic
 *      multiplier / dimming / grade / layer multiplier) — environment composes
 *      them exactly with weather before handing them to the renderer, so the
 *      renderer needed no change.
 *   2. THEME.light.dir (light direction) — consumers (fish shadows, clock shadow,
 *      ripples) were already changed to read it every frame.
 *   3. WaterGL.P.az / elev (the direction and elevation of the GPU ripple
 *      highlight) — so there is still only one source of light.
 * Fish construction maths, behaviour, water and events are **untouched**, and the
 * same-seed fingerprint does not change.
 *
 * ── Three decisions (signed off by the user) ──
 *   - On by default (config.dayCycle); anyone who does not like it can switch it
 *     off in the host panel.
 *   - The light direction moves through **half a turn** (theme.dayPhase.azAmp = 0.5):
 *     over a full turn some angles put the light directly below, which makes
 *     shadows point in strange directions.
 *   - Night brightness is **the current version** (dim 0.50 / causticMul 0.22 in the
 *     keys); use the nightDim host property to taste.
 *
 * ── Two implementation details that must hold (both learned the hard way) ──
 *   - **Read host properties every frame**, not once at construction — otherwise
 *     a change in the panel only takes effect after a wallpaper restart (the first
 *     version of idleDrift made exactly this mistake).
 *   - **Ease in the "light value" domain, not the "time of day" domain**: in real-time
 *     mode, waking from sleep can jump the clock by hours. Easing the hour over the
 *     shortest path would read 22:30 → 10:00 as "11.5 hours forward", and the
 *     transition would actually walk through midnight (darker first, then
 *     brighter — like fast-forward). Value-domain easing has one direction: the
 *     current colour/brightness approaches the target.
 */

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbHex = a => '#' + a.map(v => Math.round(clamp01(v / 255) * 255).toString(16).padStart(2, '0')).join('');

export function createDayCycle({ config, environment }) {
    const P = THEME.dayPhase || {};
    const keys = (P.keys || []).slice().sort((a, b) => a.h - b.h);
    /* Baseline = "today's look": derive the azimuth from the theme's current light
     * direction rather than hard-coding 232, which would introduce a 0.5° error at
     * 12:00 — and the "identical at 12:00" promise has to hold literally. The
     * ripple elevation likewise starts from WaterGL's current value. */
    /* Normalise to 0–360: watergl's P.az uses 0–360 (232°), while atan2 returns
     * -128.5° (the same direction). Without normalising, anyone reading the
     * number (and future code) gets confused. */
    const baseAz = ((Math.atan2(THEME.light.dir[1], THEME.light.dir[0]) * 180 / Math.PI) % 360 + 360) % 360;
    const baseElev = (WaterGL && WaterGL.P && Number.isFinite(WaterGL.P.elev)) ? WaterGL.P.elev : 55;
    const elevNight = Number.isFinite(P.elevNight) ? P.elevNight : 30;
    const ease = Number.isFinite(P.ease) ? P.ease : 0.3;

    let on = true;                 // setFeature switch
    let pinned = null;             // Tests/preview: pin the hour (null = follow the real clock)
    let reported = '';             // Diagnostics: the hour last written out
    /* Easing state (null = not initialised yet → first update snaps into place) */
    const CUR = { causticMul: null, dim: null, lm: null, az: null, rgb: null };

    const realHour = () => {
        const d = new Date();
        return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    };
    const dayness = h => clamp01(1 - Math.abs(h - 12) / 9);      // 1 at noon, 0 at night

    /** Hour → relative amounts for that hour (linear interpolation between keyframes) */
    function sample(h) {
        let a = keys[0], b = keys[keys.length - 1];
        for (let i = 0; i < keys.length - 1; i++) {
            if (h >= keys[i].h && h <= keys[i + 1].h) { a = keys[i]; b = keys[i + 1]; break; }
        }
        const f = b.h === a.h ? 0 : clamp01((h - a.h) / (b.h - a.h));
        const A = hexRgb(a.grade), B = hexRgb(b.grade);
        return {
            causticMul: a.causticMul + (b.causticMul - a.causticMul) * f,
            dim: a.dim + (b.dim - a.dim) * f,
            lm: a.lm + (b.lm - a.lm) * f,
            rgb: [0, 1, 2].map(i => A[i] + (B[i] - A[i]) * f),
            az: baseAz + (h - 12) * (P.azPerHour || 15) * (P.azAmp === undefined ? 0.5 : P.azAmp)
        };
    }

    /** Value-domain easing (a large dt means "snap into place") */
    function easeTo(t, dt) {
        const f = clamp01(dt * ease);
        if (CUR.dim === null) {
            CUR.causticMul = t.causticMul; CUR.dim = t.dim; CUR.lm = t.lm; CUR.az = t.az; CUR.rgb = t.rgb.slice();
            return;
        }
        const k = f;
        CUR.causticMul += (t.causticMul - CUR.causticMul) * k;
        CUR.dim += (t.dim - CUR.dim) * k;
        CUR.lm += (t.lm - CUR.lm) * k;
        let d = t.az - CUR.az;
        if (d > 180) d -= 360; else if (d < -180) d += 360;      // Take the shortest arc, not the long way round
        CUR.az += d * k;
        for (let i = 0; i < 3; i++) CUR.rgb[i] += (t.rgb[i] - CUR.rgb[i]) * k;
    }

    /** Write the current values into the real channels (mutate the light direction in
     *  place: zero per-frame allocation, and nobody keeps a stale array reference) */
    function write(hour) {
        environment.setDayPhase({
            causticMul: CUR.causticMul, dim: CUR.dim, lm: CUR.lm, grade: rgbHex(CUR.rgb)
        });
        const r = CUR.az * Math.PI / 180;
        THEME.light.dir[0] = Math.cos(r);
        THEME.light.dir[1] = Math.sin(r);
        if (WaterGL && WaterGL.P) {
            WaterGL.P.az = CUR.az;
            WaterGL.P.elev = elevNight + (baseElev - elevNight) * dayness(hour);
        }
    }

    /** Restore "today's look" (used both when switched off and on dispose) */
    function restore() {
        environment.setDayPhase(null);
        const r = baseAz * Math.PI / 180;
        THEME.light.dir[0] = Math.cos(r);
        THEME.light.dir[1] = Math.sin(r);
        if (WaterGL && WaterGL.P) { WaterGL.P.az = baseAz; WaterGL.P.elev = baseElev; }
    }

    return {
        update(dt) {
            /* Both switches must be on for the day phase: the feature switch
             * (setFeature) × the host property (config.dayCycle).
             * Off = the target returns to the 12:00 baseline (not "freeze the current
             * sky") — the same rule as the weather switch. */
            const want = on && config.dayCycle !== false;
            const dimMul = Number.isFinite(Number(config.nightDim)) ? Number(config.nightDim) : (P.nightDim ?? 1);
            const hour = want ? (pinned === null ? realHour() : pinned) : 12;
            const t = sample(hour);
            t.dim = clamp01(t.dim * dimMul);
            t.lm = 1 - (1 - t.lm) * dimMul;          // lm is a whole-layer multiplier, so scale by how much it dims
            easeTo(t, dt);
            write(hour);
            reported = hour;
        },
        /** Preview/test: pin the hour (may be fractional); pass null to follow the real clock */
        setClock(hours) {
            pinned = Number.isFinite(hours) ? ((hours % 24) + 24) % 24 : null;
            return pinned;
        },
        setEnabled(next) { on = !!next; },
        dispose() { restore(); },
        inspect: () => ({
            on, host: config.dayCycle !== false,
            nightDim: Number(config.nightDim),
            pinned, hour: reported,
            realHour: realHour(),
            baseAz, baseElev, azAmp: P.azAmp === undefined ? 0.5 : P.azAmp,
            cur: { ...CUR, rgb: CUR.rgb ? rgbHex(CUR.rgb) : null },
            lightDir: [THEME.light.dir[0], THEME.light.dir[1]],
            waterAz: WaterGL && WaterGL.P ? WaterGL.P.az : null,
            waterElev: WaterGL && WaterGL.P ? WaterGL.P.elev : null,
            day: environment.dayPhase
        })
    };
}
