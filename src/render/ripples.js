import { THEME, WaterGL } from '../shared/legacy-assets.js';
/* Light direction is read **every frame**, not destructured at load time.
 * It used to be `const [lx(), ly()] = THEME.light.dir`, fixed at load, so when
 * the light direction turned at run time nothing moved (shadows, ripples and
 * clock offset all ignored it) — the classic "I changed it and nothing happened".
 * This is a prerequisite for "light follows real time" (experiments/day-phase).
 * Note: THEME.light.dir must stay a **unit vector** — several places use it for
 * projections and offsets. */
const lx = () => THEME.light.dir[0];
const ly = () => THEME.light.dir[1];

class Ripple {

    /** Default profile = the cursor-ripple one (THEME.water.ripple); raindrops pass their own (derived from the same parameters). */
    constructor(x, y, power, profile, deps) {
        const T = this.T = profile || THEME.water.ripple;
        // Dependencies are injected rather than captured in a closure, so the same
        // class serves both cursor ripples and the raindrop field.
        this.viewport = (deps && deps.viewport) || { width: 1, height: 1 };
        this.config = (deps && deps.config) || {};
        this.x = x; this.y = y;
        this.power = power;
        this.age = 0;
        this.dead = false;
        this.life = T.life[0] + power * T.life[1];
        this.speed = T.speed[0] + power * T.speed[1];
        // NOTE: wavelength is not fixed here: λ = lamRatio × current radius (see draw()),
        // so a ring always stays a thin line.
        // NOTE: amp / spread attenuation is no longer needed — this is a painted ring,
        // not a physical height field. Keeping it would suggest it adjusts ripple
        // strength when it would only affect unused data outside fade.
        // Angular-envelope jitter seed: different per ripple so rings are not identical.
        this.seed = (x * 0.0131 + y * 0.0217 + power * 1.7) % (Math.PI * 2);
    }
    update(dt) {
        this.age += dt;
        if (this.age >= this.life) this.dead = true;
    }
    get radius() { return this.speed * this.age; }

    get fade() {
        const T = this.T;
        return 1 - Math.pow(Math.min(1, this.age / this.life), T.fadePower);
    }

    intensity() {
        const T = this.T;
        const spread = T.spread / (this.radius + T.spread);

        const L = Math.max(1, Math.hypot(this.viewport.width, this.viewport.height) * 0.5);
        const proj = ((this.x - this.viewport.width * 0.5) * lx() + (this.y - this.viewport.height * 0.5) * ly()) / L;
        const lightDist = 1 - T.lightDistDim * (1 - proj) * 0.5;
        return this.fade * spread * Math.max(0, lightDist);
    }
    draw(ctx) {
        const T = this.T;
        const R = this.radius;
        if (R < 2) return;

        // Raindrops are forced onto the Canvas path: the GPU path is reserved for
        // lead-role cursor ripples, and hundreds of rain rings would exhaust its
        // budget (and the GPU branch does not support the lightweight profile).
        // See createRainRipples().
        if (this.useGpu !== false && this.config.useGpuRipples && typeof WaterGL !== 'undefined' && WaterGL.init()) {
            const a0 = this.intensity();
            if (a0 < 0.035) return;
            const crest = WaterGL.rippleCanvas(this, 0);
            if (crest) {
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                ctx.globalAlpha = T.crestAlpha;
                ctx.drawImage(crest.canvas, crest.x, crest.y, crest.size, crest.size);
                ctx.restore();
            }
            const trough = T.troughAlpha > 0 ? WaterGL.rippleCanvas(this, 1) : null;
            if (trough) {
                ctx.save();
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = T.troughAlpha;
                ctx.drawImage(trough.canvas, trough.x, trough.y, trough.size, trough.size);
                ctx.restore();
            }
            return;
        }
        const lam = R * T.lamRatio;               // NOTE: λ ∝ radius, so the thin-ring ratio holds at any size
        const hwRidge = lam * T.ridgeFrac;        // Bright ridge half-width (the profile is Hann, so FWHM = half-width)
        const hwFlank = lam * T.flankFrac;        // Dark band half-width (same)
        const a = this.intensity();
        if (a < 0.035) return;

        rippleGeomCheck();
        const ridges = [], flanks = [];
        let rmin = Infinity, rmax = 0;
        for (let k = 0; k < T.crests; k++) {
            const rc = R - k * lam;
            if (rc < 3) break;
            const damp = 1 / (1 + k * 0.45);
            const ar = T.ridgeAmp * damp, af = T.flankAmp * damp;
            ridges.push([rc, hwRidge, ar]);
            rmin = Math.min(rmin, rc - hwRidge); rmax = Math.max(rmax, rc + hwRidge);
            for (let s = -1; s <= 1; s += 2) {        // NOTE: both sides need a dark band (there used to be only the inner one)
                const rt = rc + s * lam * T.flankOffset;
                if (rt > 3) {
                    flanks.push([rt, hwFlank, af]);
                    rmin = Math.min(rmin, rt - hwFlank); rmax = Math.max(rmax, rt + hwFlank);
                }
            }
        }
        if (!ridges.length) return;
        const rin = Math.max(0, rmin - 2);
        const rout = rmax + 2;
        const size = Math.ceil(rout * 2) + 4;
        const sc = ensureRippleScratch(size, this.viewport);
        if (!sc) return;
        const g = sc.g, S = sc.c.width, cx = S / 2, cy = S / 2;

        // ---- Pass 1: bright ridges (screen add) ----
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'source-over';
        g.clearRect(0, 0, S, S);
        rippleProfile(g, S, rin, rout, ridges, T);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = rippleArcGradient(g, cx, cy, rout, T.crest, T.crestAlpha * a, this.seed, T.arcFloor, T);
        g.fillRect(0, 0, S, S);
        g.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(sc.c, 0, 0, S, S, this.x - cx, this.y - cy, S, S);
        ctx.restore();

        // ---- Pass 2: dark bands on both sides, same envelope ----
        if (flanks.length && T.troughAlpha > 0) {          // Rain profile has troughAlpha=0, so this pass is skipped entirely (half the cost)
            g.clearRect(0, 0, S, S);
            rippleProfile(g, S, rin, rout, flanks, T);
            g.globalCompositeOperation = 'source-in';
            g.fillStyle = rippleArcGradient(g, cx, cy, rout, T.trough, T.troughAlpha * a, this.seed, T.flankFloor, T);
            g.fillRect(0, 0, S, S);
            g.globalCompositeOperation = 'source-over';
            ctx.drawImage(sc.c, 0, 0, S, S, this.x - cx, this.y - cy, S, S);
        }
    }
}

function rippleArcGradient(g, cx, cy, rout, head, full, seed, floor, profile) {
    const T = profile || THEME.water.ripple;
    const floorA = Math.max(0, Math.min(0.9, floor));
    const env = (d) => {                              // d = angle away from the light (radians)
        let c = Math.cos(d);
        if (c < 0) c = 0;                             // Dark bands and bright lines share a shape, only the floor differs
        return floorA + (1 - floorA) * Math.pow(c, T.arcPower);
    };
    const a0 = Math.atan2(ly(), lx());
    if (typeof g.createConicGradient === 'function') {
        const N = Math.max(12, T.arcStops | 0);
        const gr = g.createConicGradient(a0, cx, cy);
        for (let i = 0; i <= N; i++) {
            const f = i / N;                          // Progress around the full circle
            let e = env(f * Math.PI * 2) * (1 + T.arcJitter * Math.sin(f * Math.PI * 6 + seed));
            if (e < 0) e = 0;
            gr.addColorStop(f, head + Math.min(1, full * e).toFixed(4) + ')');
        }
        return gr;
    }

    const x0 = cx - lx() * rout, y0 = cy - ly() * rout;
    const x1 = cx + lx() * rout, y1 = cy + ly() * rout;
    const gl = g.createLinearGradient(x0, y0, x1, y1);
    gl.addColorStop(0, head + Math.min(1, full * floorA).toFixed(4) + ')');
    gl.addColorStop(0.5, head + Math.min(1, full * floorA).toFixed(4) + ')');
    for (let i = 1; i <= 5; i++) {
        const t = 0.5 + 0.5 * i / 5;
        gl.addColorStop(t, head + Math.min(1, full * env(Math.acos(Math.max(-1, Math.min(1, 2 * t - 1))))).toFixed(4) + ')');
    }
    return gl;
}

const HANN_D = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
const HANN_V = [0, 0.25, 0.75, 1, 0.75, 0.25, 0];
function rippleProfile(g, S, rin, rout, bands, profile) {
    const T = profile || THEME.water.ripple;
    const cx = S / 2, cy = S / 2, span = Math.max(1, rout - rin);
    const stops = [[0, 0]];
    for (let i = 0; i < bands.length; i++) {
        const r = bands[i][0], hw = bands[i][1], amp = bands[i][2] === undefined ? 1 : bands[i][2];
        const o = (v) => (v - rin) / span;
        for (let k = 0; k < HANN_D.length; k++) {
            const v = o(r + HANN_D[k] * hw);
            if (v > 0 && v < 1) stops.push([v, amp * HANN_V[k]]);
        }
    }
    stops.push([1, 0]);
    stops.sort((a, b) => a[0] - b[0]);
    const rg = g.createRadialGradient(cx, cy, rin, cx, cy, rout);
    for (let i = 0; i < stops.length; i++) {
        rg.addColorStop(Math.max(0, Math.min(1, stops[i][0])), 'rgba(255,255,255,' + stops[i][1] + ')');
    }
    g.fillStyle = rg;
    g.beginPath();
    g.arc(cx, cy, rout, 0, Math.PI * 2);
    g.fill();
}

let rippleGeomWarned = false;
function rippleGeomCheck() {
    const T = THEME.water.ripple;
    if (rippleGeomWarned) return;

    const gap = T.flankOffset - T.flankFrac - T.ridgeFrac;
    if (gap > 0.05 || gap < -0.30) {
        rippleGeomWarned = true;
        console.warn('[koi] Ripple geometry: bright ridge and dark band ' + (gap > 0 ? 'leave a gap of ' + gap.toFixed(2) : 'overlap by ' + (-gap).toFixed(2)) +
                     'λ (flankOffset ' + T.flankOffset + ' − flankFrac ' + T.flankFrac + ' − ridgeFrac ' + T.ridgeFrac +
                     ') — they should just meet (within ±0.05λ).');
    }
}

let rippleScratch = null;
function ensureRippleScratch(size, viewport) {
    const max = Math.ceil(Math.max(viewport.width, viewport.height) * 1.7);
    if (size > max) return null;
    if (!rippleScratch) {
        const c = document.createElement('canvas');
        rippleScratch = { c: c, g: c.getContext('2d'), size: 0 };
    }
    if (rippleScratch.c.width < size) {
        rippleScratch.c.width = size;
        rippleScratch.c.height = size;
    }
    return rippleScratch;
}

export function createRipples({ config, viewport }) {
const ripples = [];
function spawnRipple(x, y, power) {
    const T = THEME.water.ripple;
    // 1. Total cap: when full, drop the **oldest** ripple (it is already the
    //    faintest and closest to disappearing).
    while (ripples.length >= T.maxLive) ripples.shift();
    // 2. Merge suppression at the same spot: skip a new ripple when a recent one
    //    has similar strength and almost the same position.
    for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        if (r.age > T.mergeAge) break;
        const dx = r.x - x, dy = r.y - y;
        if (Math.abs(r.power - power) < T.mergePower &&
            dx * dx + dy * dy < T.mergeDist * T.mergeDist) return;
    }
    ripples.push(new Ripple(x, y, power, undefined, { viewport, config }));   // NOTE: this must be a real push
}


return { ripples, spawnRipple, update(dt) { for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].update(dt); if (ripples[i].dead) ripples.splice(i, 1); } }, draw(g) { for (let i = ripples.length - 1; i >= 0; i--) ripples[i].draw(g); } };
}

/**
 * Raindrop field (2026-09-26): **the same Ripple class and the same profile
 * parameters as cursor ripples** (its profile is derived by theme.weather.*.rain
 * from THEME.water.ripple) — so rain and water surface are "the same water" and
 * there are never two kinds of rings. Only three differences:
 *   1. Its own array + its own cap (no amount of rain can crowd out cursor ripples).
 *   2. Forced onto the Canvas path (does not take GPU ripple capacity).
 *   3. Its own random stream, supplied by the caller (weather uses environment.rng
 *      and never touches the shared Math.random).
 * Which layer draws it is up to the caller: weather contributes to the weather
 * layer, and the layer table decides whether that is above or below cursor ripples.
 */
export function createRainRipples({ viewport, config, profile }) {
    const P = profile || THEME.water.ripple;
    const list = [];
    const cap = P.maxLive || 140;
    return {
        get count() { return list.length; },
        get cap() { return cap; },
        spawn(x, y, power) {
            while (list.length >= cap) list.shift();      // Drop the oldest (faintest) when over the cap
            const r = new Ripple(x, y, power, P, { viewport, config });
            r.useGpu = false;                             // Raindrops never take the GPU path
            list.push(r);
        },
        update(dt) {
            for (let i = list.length - 1; i >= 0; i--) { list[i].update(dt); if (list[i].dead) list.splice(i, 1); }
        },
        draw(g) { for (let i = list.length - 1; i >= 0; i--) list[i].draw(g); },
        clear() { list.length = 0; }
    };
}
