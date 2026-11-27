import { THEME } from '../shared/legacy-assets.js';
import { mixHex, mulberry32 } from '../shared/math.js';

/**
 * Environment state (2026-09-26): weather is a **look**, not a gameplay feature.
 *
 * Division of responsibility:
 *   - This module owns "what the environment is and how it is transitioning"
 *     (state + transition + random stream).
 *   - Presets live in theme.js (the single source of truth for visuals); light
 *     and colour grading are applied in render/renderer.js; raindrop spawning
 *     and drawing live in features/weather.js (it contributes to the weather layer).
 *
 * Three deliberate constraints, all meant to avoid conflicts:
 *   1. **The default (clear) matches today's look frame for frame**: the clear
 *      preset has causticAlpha 1 and grade alpha 0, so with weather off this path
 *      is effectively not connected (see "weather default does not affect the
 *      picture" in tools/test-modules.mjs).
 *   2. **Transitions interpolate values, not indices**: presets are lerped over
 *      time (colours mixed in RGB), so adding "heavy rain" or "snow" later means
 *      adding a preset, not changing the state machine; 0→2 naturally passes
 *      through 1 (clear → overcast → rain).
 *   3. **Separate random stream**: weather never touches the shared Math.random —
 *      otherwise toggling weather would change the fish random sequence (looks
 *      subtly different, seeded fingerprints stop reproducing). A fixed-seed
 *      mulberry32 is used so even raindrop distribution is reproducible, which is
 *      what makes screenshots and tests meaningful.
 */
export function createEnvironment({ config, transition, seed = 0x9e3779b9 } = {}) {
    const T = THEME.weather || { order: ['clear'], transition: 3.5, rainFade: 1, clear: { causticAlpha: 1, grade: '#000000', gradeAlpha: 0, rain: null } };
    const order = T.order;
    const presetOf = i => T[order[Math.max(0, Math.min(order.length - 1, i))]] || T.clear;

    /* ---------- Day-phase channel (2026-09-26) ----------
     * "Light follows real time" is written in every frame by features/day-cycle.js.
     * It stores only **relative amounts** (multipliers / dimming ratios); this module
     * composes them with weather before handing the result to the renderer, so
     * 【the renderer needs no change at all】 and combinations such as "rain at night"
     * fall out naturally (two multiplies compose exactly into one, see composeGrade). */
    const NEUTRAL_DAY = Object.freeze({ causticMul: 1, dim: 0, grade: '#ffffff', lm: 1 });
    let day = NEUTRAL_DAY;
    function setDayPhase(next) {
        if (!next) { day = NEUTRAL_DAY; return day; }
        day = {
            causticMul: Number.isFinite(next.causticMul) ? next.causticMul : 1,
            dim: Number.isFinite(next.dim) ? next.dim : 0,
            grade: typeof next.grade === 'string' ? next.grade : '#ffffff',
            lm: Number.isFinite(next.lm) ? next.lm : 1
        };
        return day;
    }

    let index = Number(config?.weather) || 0;      // Current position (may be fractional mid-transition)
    let target = index;                            // Target index (integer)
    let rainAmount = presetOf(target).rain ? 1 : 0; // Rain amount 0–1 (its own fade curve)
    let clock = 0;

    /* Independent random stream: shared/math's mulberry32 with a fixed seed →
       reproducible raindrop distribution */
    const rng = mulberry32(seed);
    const range = (a, b) => a + rng() * (b - a);

    function setWeather(next) {
        let i = typeof next === 'string' ? order.indexOf(next) : Number(next);
        if (!Number.isFinite(i) || i < 0) i = 0;
        if (typeof next === 'string' && i < 0) throw new Error('Unknown weather: ' + next);
        target = Math.max(0, Math.min(order.length - 1, Math.round(i)));
        return target;
    }

    function update(dt) {
        if (!(dt > 0)) return;
        clock += dt;
        const trans = transition ?? T.transition ?? 3.5;
        const step = dt / Math.max(0.001, trans);
        if (index < target) index = Math.min(target, index + step);
        else if (index > target) index = Math.max(target, index - step);
        const wantRain = presetOf(target).rain ? 1 : 0;
        const rStep = dt / Math.max(0.001, T.rainFade ?? 1.1);
        if (rainAmount < wantRain) rainAmount = Math.min(wantRain, rainAmount + rStep);
        else if (rainAmount > wantRain) rainAmount = Math.max(wantRain, rainAmount - rStep);
    }

    /** Values in effect right now (interpolated between two presets) */
    function lerped() {
        const i0 = Math.floor(index), i1 = Math.min(order.length - 1, i0 + 1), f = index - i0;
        const a = presetOf(i0), b = presetOf(i1);
        return {
            causticAlpha: a.causticAlpha + (b.causticAlpha - a.causticAlpha) * f,
            grade: f <= 0 ? a.grade : mixHex(a.grade, b.grade, f),
            gradeAlpha: a.gradeAlpha + (b.gradeAlpha - a.gradeAlpha) * f,
            rain: presetOf(target).rain
        };
    }

    /* Two multiply grades are composed into a **single** one — the renderer draws
     * it once, so the composition has to be exact instead of drawing two passes
     * (two passes means two full-screen blends, and it becomes unclear what
     * dimmed the picture).
     *   Equivalent per-channel factor of one multiply grade: f = (1-a) + a·c
     *   Two layers stacked:                                  f = f_weather × f_day
     *   Solve for {color, alpha}: a' = 1-(1-a_w)(1-a_d) (combined opacity),
     *   then c' = (f - (1-a')) / a'.
     * With a_w = 0 (clear) or a_d = 0 (noon) this reduces exactly to the other
     * layer, so "clear + noon" matches today frame for frame. */
    const hex2rgb = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
    const rgb2hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
    function composeGrade(aw, cw, ad, cd) {
        if (aw <= 0.001 && ad <= 0.001) return { color: '#ffffff', alpha: 0 };
        const A = hex2rgb(cw), D = hex2rgb(cd);
        const f = [0, 1, 2].map(i => ((1 - aw) + aw * A[i]) * ((1 - ad) + ad * D[i]));
        const a = 1 - (1 - aw) * (1 - ad);
        if (a <= 0.001) return { color: '#ffffff', alpha: 0 };
        const c = f.map(v => (v - (1 - a)) / a);
        return { color: rgb2hex(c), alpha: a };
    }

    /**
     * Returns "how many raindrops should be on screen right now" (not "how many
     * to spawn this frame"). A drop's lifetime is decided by its own fall, so
     * maintaining a count is easier to control than an emission rate: perSec here
     * means "drops on screen at full rain", scaled by the rain fade.
     */
    function rainSpawnCount() {
        const r = presetOf(target).rain;
        if (!r || !r.streak || rainAmount <= 0) return 0;
        return Math.round((r.streak.perSec || 0) * rainAmount);
    }

    return {
        setWeather,
        update,
        get name() { return order[Math.round(target)]; },
        get index() { return index; },
        get targetIndex() { return target; },
        get settled() { return Math.abs(index - target) < 1e-3; },
        get rainAmount() { return rainAmount; },
        setDayPhase,
        /** Total light = weather attenuation × day-phase caustic multiplier × day-phase layer multiplier
         *  (all three are "how much light is left", multiplied together once) */
        get causticAlpha() { return lerped().causticAlpha * day.causticMul * day.lm; },
        /** Weather grade × day grade → one exactly composed grade (see composeGrade) */
        get grade() { return composeGrade(lerped().gradeAlpha, lerped().grade, day.dim, day.grade); },
        get dayPhase() { return day; },
        rainSpawnCount,
        rng, range,
        inspect: () => ({ name: order[Math.round(target)], index, target, rainAmount, settled: Math.abs(index - target) < 1e-3,
                          causticAlpha: lerped().causticAlpha * day.causticMul * day.lm,
                          grade: composeGrade(lerped().gradeAlpha, lerped().grade, day.dim, day.grade).color,
                          gradeAlpha: composeGrade(lerped().gradeAlpha, lerped().grade, day.dim, day.grade).alpha,
                          weatherCausticAlpha: lerped().causticAlpha,
                          day: { ...day },
                          clock, order: [...order] })
    };
}
