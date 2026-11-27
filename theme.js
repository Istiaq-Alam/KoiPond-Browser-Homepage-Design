/* ===========================================================================
 * Theme tokens — the **single source of truth** for visuals
 * ===========================================================================
 * Why this file exists:
 *   Water colour, light direction, shadow colour, scale sheen, ripple colour and UI
 *   palette used to be scattered across 55 hex values and 67 rgba values in
 *   script.js, and the editor (editor.html) had yet another UI palette.
 *   Any later panel or feature would copy one of them and slowly drift — the
 *   symptom is "the same pond, but different pages do not look like one product".
 *
 * Usage:
 *   - canvas code: read THEME.xxx directly (script.js already aliases it at the top)
 *   - HTML/CSS pages: call applyThemeCssVars(), then use variables such as var(--koi-accent)
 *
 * Conventions:
 *   - Only **visual identity** belongs here: colour, light, material, UI palette.
 *   - No geometry/animation magic numbers (the fish body curve is in koishape.js;
 *     physics parameters live with their own algorithms).
 *   - Strings ending in `+` are "base colours"; callers append alpha, e.g.
 *     THEME.fish.shadow + '0.24)'.
 * =========================================================================== */
const THEME = {
    /* ---------- Water ---------- */
    water: {
        tint: '#1d5c5e',            // Deep-water absorption colour: every "deeper = bluer-green" shift is based on it
        farTop: 'rgba(7,28,32,0.20)',   // Far-field (top of frame) darkening: top
        farMid: 'rgba(7,28,32,0.06)',   // Middle
        farSpan: 0.45,                  // Share of the height covered by the darkening (0.45 = top 45%)
        /* ---------- Ripples ----------
         * NOTE: the cross-section was not guessed and not right on the first try:
         * tools/ripple_ref.py measured the user's reference image three times before
         * it matched (the first two attempts failed on "how to subtract the
         * background", see ★★ below).
         * Result (brightness deviation relative to the **local water surface**; ring
         * centre/radius fitted):
         *      Δr = -40         Δr = 0              Δr = +35        (λ ≈ 80px)
         *      inner dark band  bright ridge        outer dark band
         *      -2.4%           +32% (lit side +50%) -2.8%
         *      FWHM ~31px      FWHM 26px            FWHM ~9px
         *   → bright:dark ≈ 12:1 — the ring is **mostly "one bright line"**, with faint
         *     dark edges on both sides, not three equal bands. Ridge FWHM ≈ 0.3λ; the
         *     two dark bands are λ/2 from the ridge.
         *   ★★ Lesson from the two wrong measurements (the same trap): dark-band depth
         *     is extremely sensitive to how the background is subtracted.
         *     1. Using the far field as baseline → bright:dark 10:1;
         *     2. fitting a cubic over the whole span as baseline → the polynomial
         *        bulges with the ridge, flattening the ridge to +16 and exaggerating
         *        the dark band to −8.6 (1.9:1);
         *     3. fitting the background from **both sides outside the ring**
         *        (r<266 and r>400) → bright +32% / dark −2.5% (12:1).
         *     ③ agrees with direct brightness readings, so it is trustworthy. */
        ripple: {
            /* The highlight uses a **slightly warm white**, not pure white: pure white
             * on blue-green water reads as "more green", while a touch of warmth reads
             * as "light". */
            crest: 'rgba(255,251,242,',
            trough: 'rgba(22,52,54,',        // Dark band: near-neutral dark cyan, not so dark it looks black
            /* ★★ Wavelength must be proportional to the **current radius**, never a
             *   fixed px value. In the reference image the ridge FWHM 26px / radius
             *   324 = **8%** — a ring is always a "thin line". With a fixed λ=80px,
             *   R=324 gives 8% (good), but R=130 becomes 25% of the radius — small
             *   ripples smear into fog (measured: click ripples looked like breath on
             *   glass, not water rings). λ = lamRatio × R keeps the reference
             *   proportion at any size. */
            lamRatio: 0.25,                  // λ = lamRatio × radius (the ring's scale, not line width)
            /* NOTE: the next three are **line width**, do not confuse them with
             *   lamRatio. What the user wants is "not the width of the whole ripple,
             *   but the width of one edge" — each line itself must be thin. The
             *   profile is Hann, so FWHM equals the half-width (same convention as a
             *   triangle). */
            ridgeFrac: 0.20,                 // Ridge half-width = ridgeFrac × λ → FWHM ≈ 0.05R (was 0.075R, 33% narrower)
            flankFrac: 0.13,                 // Dark band half-width = flankFrac × λ
            /* Centre distance from dark band to ridge (× λ). 0.5 = the old hard-coded λ/2.
             * NOTE: tuned so the dark band's inner edge just meets the ridge's outer
             * edge (0.20+0.13=0.33 ≈ 0.34): the two Hann tails overlap, so bright→dark
             * is one continuous transition with no clean-water gap between them. */
            flankOffset: 0.34,
            ridgeAmp: 1.00,                  // Ridge amplitude
            flankAmp: 1.00,                  // Dark band amplitude (overall strength comes from troughAlpha)
            /* NOTE: every ridge needs dark bands on **both sides** — the reference
             * image has them on both sides (−2.4% / −2.8%). The old code only put a
             * trough **inside** the ridge, so the order outward was dark-bright-dark-
             * bright → the outermost ring landed on a ridge, reading as "bright-dark-
             * bright" at a glance. */
            crests: 1,                       // The reference image has a single ridge (beyond it only a weak −5 tail)
            /* Ridge / dark-band strength. NOTE: these numbers were derived by measuring
             * **our own rendered output** with tools/probe_ripple_profile.mjs, targeting
             * +32% bright / −2.5% dark relative to the water.
             * They are not on the same scale: the ridge uses screen (each 1.0 alpha
             * adds ≈(255−water)), while the dark band uses source-over dark
             * (each 1.0 alpha only removes ≈(water−trough) ≈ 52) — at equal alpha the
             * ridge changes 2.8× more. So a 12:1 visual ratio only needs about 4.7:1
             * in alpha. */
            /* Brightness: NOTE: set from the reference image's **raw rays**, not fitted
             *   values. Raw readings on the lit side: bright +45% / dark −4~−7%. The
             *   old 0.52/0.22 only produced +32%/−3.4%, and the user said "the light is
             *   too weak and the dark is too weak". These values match the raw
             *   readings. */
            crestAlpha: 0.78,                // Ridge strength (→ about +45% on the lit side)
            troughAlpha: 0.45,               // Dark band strength (→ about −7% on the lit side)
            /* ---------- Angular envelope ----------
             * ★★ Measured from the reference image's raw rays (reading greyscale along
             * each, not fitting); this is what "light direction" looks like:
             *      lit side (0° from light)  : dark(−40,−4%) → 【bright(−8,+45%)】 → dark(+22,−7%)
             *      45° from light            : same structure, slightly weaker
             *      90° from light            : 【disappears entirely】 (±1%, basically invisible)
             *      shadow side (180° from light): 【no bright line】, only a shallow dark band (+13~+49,−1.7%)
             *   → the bright line exists **only on the lit side**; on the shadow side the
             *     ring exists **as a shadow**.
             *   NOTE: therefore there are two envelopes, not one:
             *       ridge arcFloor = 0      : max(0,cosΔ)^arcPower — clean zero on the shadow side
             *       dark flankFloor = 0.35  : keep 35% — the shadow side closes the circle with shadow
             *   ★★ A trap we hit: raising the ridge floor to 0.22 to fix "half the ring
             *      is missing" made the whole ring equally bright → user: "it does not
             *      show the light direction, and it does not show the shadow side
             *      either". The floor may only be added to the **dark band**, never the
             *      **bright line** — the ring's closure comes from shadow, its light
             *      readability comes from the bright line, and those two cannot share
             *      one knob. */
            arcPower: 2.0,                   // Bright line: cosΔ^2 — smoothly reaches zero at 90° (no hard edge)
            arcFloor: 0.0,                   // NOTE: how much bright line remains on the shadow side: 0 (measured 0)
            flankFloor: 0.35,                // NOTE: how much dark band remains on the shadow side: 35% (measured −1.7% / lit −7%)
            arcStops: 24,                    // How many stops approximate it (more = smoother)
            arcJitter: 0.20,                 // Per-ripple angular jitter (otherwise all rings look identical)
            /* Two kinds of fading, both needed:
             *   larger spread  → the ring stays clearer as it expands; smaller → fades faster as it grows
             *   lightDistDim is how much extra to dim on the "far from light" side — it
             *   must line up with water.farTop, otherwise distant water is dark while its
             *   ripples are fully bright, which looks fake at a glance */
            spread: 520,
            /* "Distance from light": projected along the **global light direction**, so
             * farther away fades more (not just screen-top vs bottom). 0.5 = the shadow
             * end is half as bright as the lit end. */
            lightDistDim: 0.5,
            speed: [105, 55],                // Wavefront speed px/s (must reach 300–400px)
            /* Lifetime in seconds + fade curve. NOTE: in the reference image the ring is
             * still bright at radius 324px, while the old (1-age/life)^1.2 was down to
             * 0.26 at age/life=0.68 — it lost energy before it expanded. Now it holds
             * then drops at the end: fade = 1 − (age/life)^fadePower. */
            life: [1.5, 0.7],
            fadePower: 2.5,
            /* ---------- Count control ----------
             * There used to be 7 separate ripples.push call sites, tying frequency to
             * event frequency: a high-polling mouse sends 100+ mousemoves per second,
             * and a 10% chance means 10 ripples per second. Everything now funnels
             * through spawnRipple(), which throttles in one place. */
            /* The reference image has a single ring — ripples must be **sparse** to look
             * like water. Cap reduced from 24 to 16. */
            maxLive: 16,                     // Max simultaneous ripples (over the cap, drop the oldest)
            mergeAge: 0.20,                  // Only compare against "just spawned" ripples (seconds)
            mergePower: 0.30,                // Strength within this amount
            mergeDist: 14,                   // Distance within this amount → do not spawn again (px)
        }
    },

    /* ---------- Light ---------- */
    light: {
        dir: [-0.62, -0.78],        // Global light direction (shadows and shading follow it); lit from top-left
        texture: 'assets/light-water-ribbons-v2.webp',   // Lossless WebP (pixel-identical to PNG)
        /* The texture is RGBA and carries brightness in alpha, so it can only be
         * "lightly tinted", never filled with multiply. This one's RGB is already pale
         * blue-white (not warm), so tinting must be lighter and more neutral — the
         * previous warm cream would tint the pond yellow. */
        tint: null,   // This image's RGB is already pale blue-white; the tint step would lower alpha (see script.js)
        desaturate: 0.25,           // The texture has green stripes; without removing them it looks like algae
        reps: 6,                    // Stack with lighter to raise alpha (this image's alpha is thinner)
        /* NOTE: blade count controls **coverage**; density belongs to the mottled mask
         *   below — two different knobs. With blade count reduced to 2, positions are
         *   random and it is easy for both to land off-screen, which measured as
         *   +0.0 full-screen brightness difference (light simply gone). So keep enough
         *   blades for coverage, and reduce mask blob count to make it sparser (more
         *   empty space). */
        blades: 4,
        size: [0.3, 0.35],         // [base, random range] × frame long edge
        drift: [0.16, 0.18],        // Drift speed (must be visibly moving)
        spin: 0.060,                // Spin amount
        alpha: [0.3, 0.38],        // Per-blade opacity [base, random range]
        patchBlobs: 24,             // Fewer blobs → more empty space (sparser)
        patchPeak: 1.0,            // Full at blob centres: bright where bright, still plenty of empty space (density via blob count, not peak)
        patchRadius: [0.09, 0.13],
        layerAlpha: 0.4            // Final strength of the whole light layer on the water (the biggest knob)
    },

    /* ---------- Weather (2026-09-26) ----------
     * Presets only adjust **things that already exist**: caustic strength
     * (causticAlpha) plus one full-screen grade (grade). No new draw system — the
     * top-down "water feel" comes from modulating light, not from adding particles
     * to the screen (KB rule: water feel comes from light modulation, not geometric
     * displacement). Rain ring profiles are not here either: they reuse the same
     * water.ripple parameters (see the rain profile in render/ripples.js), only
     * dimmer and with the dark bands off.
     * Warning: the GPU caustics path only respects alpha (the GPU branch does not
     * support pattern scaling), so presets must be expressed through alpha + grade and
     * cannot rely on knobs like "make the light patches bigger/choppier" that only
     * exist on the CPU path. */
    weather: {
        order: ['clear', 'rain'],                // Index ↔ host property value (WPE combo / Lively dropdown are numeric)
                                                 // Only two states (user decision): to add "overcast/heavy rain/snow", add an entry to order and a preset below
        transition: 3.5,                         // Transition time (seconds): the sky changes gradually, not instantly
        rainFade: 1.1,                           // Rain amount fade in/out (seconds)
        /* grade uses multiply: darker value dims harder, alpha is "how much". Clear must be alpha 0 */
        clear:    { causticAlpha: 1.00, grade: '#ffffff', gradeAlpha: 0.00, rain: null },
        /* Raindrops are "small pits", not "big rings": small, dense, visible all round.
         * arcFloor 0.45 is the key — cursor ripples use 0 (only the lit side lights up,
         * like a moonlit arc), and raindrops using 0 become "meteor tails"; 0.45 gives a
         * small round pit lit on all sides. */
        rain:     { causticAlpha: 0.28, grade: '#95a4ac', gradeAlpha: 0.78,
                    /* The cap is set by **cost**, not taste. Measured on real hardware (actual
                     * per-frame update+draw time, 1920×1080):
                     *   clear 6.5ms → rain (130 streaks / 96 pits) 9.5–10.8ms ⇒ about 0.02ms per particle
                     * The Wallpaper Engine host currently runs at **30fps** ⇒ 33ms per frame,
                     * far from the limit, so this prioritises look with about 200 streaks /
                     * 180 pits (estimated WORK ≈13ms, 60% headroom).
                     * Measure with: node tools/perf.mjs (see docs/perf.md); re-measure after
                     * changes instead of estimating. */
                    /* Rain pits (impact-driven, so there is no rate here — only size
                     * distribution and pool cap) */
                    rain: { power: [0.07, 0.24], maxLive: 180,
                            speed: [42, 18], life: [0.75, 0.48], crestAlpha: 0.72,
                            /* NOTE: ridgeFrac must be larger: with the cursor-ripple rule
                             * λ∝R, at R=20px the ring is only 1px wide and antialiasing
                             * erases it 1:1 (measured: "the ring exists but is invisible").
                             * Rain rings need ~5px width to be readable. */
                            ridgeFrac: 0.50,
                            arcFloor: 0.55, arcJitter: 0.40, troughAlpha: 0,
                            /* Streaks: the rain in the air. perSec here = streaks on screen
                             * at full rain (see environment.rainSpawnCount).
                             * At 30fps it is set by "how far it moves per frame":
                             * speed/30 must be less than the streak length, otherwise it
                             * looks like a dashed line. 520~760 ÷ 30 = 17~25px per frame
                             * < streak length 28~56 ⇒ continuous. At 60fps there is more
                             * room. */
                            streak: { perSec: 200, maxLive: 210, len: [28, 56], speed: [520, 760],
                                      width: 1.4, slope: [-0.26, -0.26], alpha: [0.14, 0.36] } } }
    },

    /* ---------- Idle events: leaves / petals (wired in 2026-09-26) ----------
     * "Small things that happen on their own while nobody is interacting". All values
     * come from the signed-off version of
     * experiments/idle-events-mock/on-real-pond.html (the user reviewed and approved
     * it), tuned there for 1280×800, so these are absolute pixels, the same convention
     * as water.ripple.
     *
     * Why a separate block (instead of inside weather): they are **two different
     * things** — weather is "environment state" (sky transition, rain fade), idle
     * events are "occasional small events". Mixing them would make "turn off weather"
     * also turn off falling leaves. */
    idleDrift: {
        seed: 0x51ed270b,            // NOTE: its own random stream (mulberry32). Never touches shared Math.random — the fish sequence/fingerprint must not change
        /* Per-item timing (seconds) = base + random(0..jitter). NOTE: this is a
         *   **permanent wallpaper**, not a short animation: the old values
         *   3.4+1.8 / 2.6+1.4 came from the experiment page and totalled ≈32 items per
         *   minute — user feedback: "drops too frequently". Now together ≈1 item per
         *   minute (average interval just over 60s), with the random range widened 2–3×
         *   so it does not feel like a timer: some minutes nothing, sometimes two close
         *   together — but minGap prevents two at the same moment. Tune this first;
         *   `cap` is only a guard rail (hardly ever reached at this density). */
        rate: { leaf: [80, 140], petal: [60, 100] },  // Leaves 80–220s; petals 60–160s (together ≈1 per minute)
        /* Minimum separation between two items. Why: leaves and petals are two
         * independent timers, so occasionally both fire at the same instant — measured
         * minimum gap 0.2s, which looks like a "double yolk", while "occasional and
         * casual" wants **one at a time**. A blocked timer is not lost; it fires as soon
         * as it is allowed. */
        minGap: 20,
        cap: 4,                      // On-screen cap: after thinning it is not a "density knob", just a guard rail
        /* Asset display size (long edge px) + per-item size multiplier */
        sprite: { leaf: 30, petal: 26, sizeMul: [0.72, 1.30] },
        fall: {
            vy: [34, 66],            // Fall speed px/s
            sway: [0.7, 1.6],        // Lateral sway frequency (× sin)
            swayAmp: 22,             // Lateral sway equivalent advance (px/s)
            spin: [-1.4, 1.4],       // Spin (rad/s)
            flip: [1.1, 2.3]         // Flip (rad/s): squash with |cos| so a turning leaf does not look like a sticker
        },
        land: [0.30, 0.88],          // Landing vertical range (fraction of height), different each time → no "same line every entry"
        /* In the water: fainter the deeper it sinks, but still visible at the bottom
         * (fade is the proportion removed, alphaMin is what remains) */
        sink: { rate: [0.10, 0.18], fade: 0.55, alphaMin: 0.45, squash: 0.30, drift: 0.14, swirl: 0.6 },
        life: [9, 17],               // Float lifetime (seconds), then fades out over fadeOut seconds
        fadeOut: 1.6,
        /* Landing ripple: its own profile (derived from water.ripple).
         * A landing object is bigger than a raindrop and smaller than the cursor —
         * power sits between the two. */
        ripple: { power: { leaf: 0.42, petal: 0.32 }, maxLive: 20,
                  speed: [34, 14], life: [0.85, 0.55], crestAlpha: 0.60,
                  ridgeFrac: 0.34, arcFloor: 0.30, arcJitter: 0.35, troughAlpha: 0 },
        /* Cause and effect: startle (uses the real engine's "avoid cursor" branch) → after delay seconds, gather (inserts invisible attractors into foods) */
        startle: { radius: 150, hold: 0.42 },
        gather: { delay: 0.9, seconds: 8, radiusMul: 1.8 }
    },

    /* ---------- Light "phases" (light follows real time, wired in 2026-09-26) ----------
     * features/day-cycle.js samples this every frame and writes it into the **day-phase
     * channel** of core/environment.js, where it is multiplied with weather before
     * being handed to the renderer (so the renderer needs no change).
     *
     * Three rules (signed off):
     *   1. **12:00 = today's baseline (identity transform)**: grade white×0,
     *      causticMul 1, light direction azBase. Any time of day can be compared
     *      frame-for-frame with "today", and "turn this feature off" has a clear
     *      landing point.
     *   2. **Everything is relative** (multipliers / dim ratios), not absolute — that
     *      is what makes combinations like "rain at night" work.
     *   3. **Light direction moves through half a turn** (azAmp 0.5): over a full turn
     *      some angles put the light directly below/right, making shadows point in
     *      strange directions (user decision: half a turn).
     *
     * key hours (h) must increase and cover 0–24; values are interpolated linearly.
     * Measured (60 minutes of virtual time): full-screen average brightness noon 104
     * → night 63 (1.64×); light direction swings within ±90° of 232°. */
    dayPhase: {
        azBase: 232,              // Light direction at 12:00 (matches P.az in watergl.js)
        azPerHour: 15,            // Degrees per hour (full turn = 360/day)
        azAmp: 0.5,               // NOTE: only half a turn (±90°)
        elevNight: 30,            // Ripple light elevation: drops to this at night; noon = WaterGL's current baseline (keeps 12:00 an identity)
        ease: 0.3,                // Easing rate (convergence per second → time constant about 3s). See features/day-cycle.js
        nightDim: 1.0,            // Night dimming multiplier (the nightDim host property overrides it; 1.0 = the current look)
        keys: [
            { h: 0.0,  grade: '#2a3c5e', dim: 0.50, causticMul: 0.22, lm: 0.70 },
            { h: 4.5,  grade: '#2a3c5e', dim: 0.50, causticMul: 0.22, lm: 0.70 },
            { h: 6.0,  grade: '#e8a97f', dim: 0.30, causticMul: 0.45, lm: 0.85 },
            { h: 7.5,  grade: '#ffd3a8', dim: 0.16, causticMul: 0.70, lm: 0.95 },
            { h: 10.0, grade: '#ffffff', dim: 0.04, causticMul: 0.95, lm: 1.00 },
            { h: 12.0, grade: '#ffffff', dim: 0.00, causticMul: 1.00, lm: 1.00 },   // NOTE: baseline
            { h: 15.0, grade: '#fff6e8', dim: 0.04, causticMul: 0.98, lm: 1.00 },
            { h: 17.5, grade: '#ffcf9a', dim: 0.18, causticMul: 0.80, lm: 0.95 },
            { h: 19.0, grade: '#ff9a5c', dim: 0.30, causticMul: 0.55, lm: 0.88 },
            { h: 20.5, grade: '#3f5480', dim: 0.44, causticMul: 0.32, lm: 0.78 },
            { h: 22.5, grade: '#2a3c5e', dim: 0.50, causticMul: 0.22, lm: 0.70 },
            { h: 24.0, grade: '#2a3c5e', dim: 0.50, causticMul: 0.22, lm: 0.70 }
        ]
    },

    /* ---------- Fish ---------- */
    fish: {
        shadow: 'rgba(14,50,46,',        // Pond-floor shadow (alpha appended)
        outline: 'rgba(52,74,62,0.16)',  // Very thin body outline
        sheen: 'rgba(255,252,232,',      // Metallic sheen (bright-skinned Ogon/Kujaku)
        finEdge: 'rgba(186,206,196,0.30)',  // Tail fin rays
        spotHi: 'rgba(255,255,255,0.10)',   // Watercolour highlight on patches
        eye: 'rgba(44,36,29,0.72)',         // Eye
        eyeHi: 'rgba(255,255,255,0.54)',    // Eye highlight
        waterLine: 'rgba(10,30,28,'         // Shadow side of custom fish (alpha appended)
    },

    /* ---------- Pond time/date ----------
     * Position uses "anchor + margins"; anchor may be top-left/top-center/top-right/
     * bottom-left/bottom-center/bottom-right. */
    clock: {
        show: true,
        anchor: 'top-right',
        marginX: 0.05,          // Relative to frame width
        marginY: 0.105,        // Leaves room for the "custom fish" entry in the top-right corner // relative to frame height
        timeSize: 0.075,        // Relative to the frame's **short edge**
        dateSize: 0.34,         // Multiplier relative to the time font size
        color: 'rgba(244,252,248,0.94)',   // Warm white with a blue-green cast: like water reflection, not UI text
        shadow: 'rgba(8,34,36,',           // Shadow base colour (alpha appended)
        shadowAlpha: 0.62,
        shadowBlur: 0.040,      // Relative to short edge: blurred enough to look like underwater darkness, not an outline
        shadowOffset: 0.012,    // Relative to short edge: offset along the **global light direction**, same light as the fish shadows
        gap: 0.35,              // Date/time spacing (relative to time font size)
        font: 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif'
    },

    /* ---------- UI (editor / future settings panel and splash page should all use this) ---------- */
    ui: {
        /* NOTE: pond theme (redone 2026-09). It used to be a "generic dark grey UI" —
         *   #12181c base + opaque grey panels + grey pills, hierarchy carried by tiny
         *   lightness differences, unrelated to the pond.
         *   Now it is two ideas: **underwater + water surface**. The window base is deep
         *   water, floating cards are translucent water surface (with a lit top edge),
         *   the accent colour is reserved for primary actions and selected states, and
         *   grouping marks use lily-pad green.
         *   Also: the editor canvas is now **transparent**, so it sits on the pond
         *   instead of being a black box. */
        // Lily-pad paper feel: deep pond water as the base, warm paper only as a very thin layer of material, never a white card.
        bg: '#173b39',
        water: '#28574f',
        waterHi: '#4a7667',
        bank: '#123331',
        pad: '#536c4d',
        padHi: '#71865c',
        paper: '#e8dfc7',                  // Warm rice-paper colour, only for low-opacity panel overlays
        panel: 'rgba(232,223,199,0.11)',
        line: 'rgba(227,222,196,0.26)',
        ink: '#f1efdf',
        dim: '#b4c0a9',
        accent: '#d88796',                 // Lotus pink: the only primary action / selected state
        accentInk: '#34252b',
        canvas: 'transparent',             // Transparent canvas → sits on the pond
        raise: 'rgba(239,231,208,0.10)',   // Button rest state
        raiseHi: 'rgba(239,231,208,0.18)'  // Button hover state
    }
};

/* Publish the UI tokens as CSS variables with the --koi-* prefix so HTML/CSS pages
 * can use var(--koi-accent) directly.
 * Why publish the JS theme to CSS as well: otherwise "the editor is dark blue-grey
 * and the wallpaper is ink green" is bound to happen — each side writes its own hex
 * values and nobody owns the other. */
function applyThemeCssVars(root) {
    const el = root || document.documentElement;
    if (!el || !el.style) return;
    const u = THEME.ui;
    el.style.setProperty('--koi-bg', u.bg);
    el.style.setProperty('--koi-panel', u.panel);
    el.style.setProperty('--koi-line', u.line);
    el.style.setProperty('--koi-ink', u.ink);
    el.style.setProperty('--koi-dim', u.dim);
    el.style.setProperty('--koi-accent', u.accent);
    el.style.setProperty('--koi-canvas', u.canvas);
    el.style.setProperty('--koi-raise', u.raise);
    el.style.setProperty('--koi-raise-hi', u.raiseHi);
    /* New tokens from the pond theme (older code can ignore them and fall back to its own colours) */
    if (u.water)     el.style.setProperty('--koi-water', u.water);
    if (u.waterHi)   el.style.setProperty('--koi-water-hi', u.waterHi);
    if (u.bank)      el.style.setProperty('--koi-bank', u.bank);
    if (u.pad)       el.style.setProperty('--koi-pad', u.pad);
    if (u.padHi)     el.style.setProperty('--koi-pad-hi', u.padHi);
    if (u.paper)     el.style.setProperty('--koi-paper', u.paper);
    if (u.accentInk) el.style.setProperty('--koi-accent-ink', u.accentInk);
    el.style.setProperty('--koi-font', 'system-ui, "Microsoft YaHei", sans-serif');
}
