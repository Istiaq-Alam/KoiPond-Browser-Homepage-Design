/* ===========================================================================
 * WaterGL — WebGL generator for caustics and ripples
 * ---------------------------------------------------------------------------
 * Why it is wired this way: the wallpaper's ctx already draws **caustics** and
 * **ripples** on top of the fish (render() does drawCausticsEx → far tint →
 * ripples[].draw → overlay). So the canvas does not need to be split into layers —
 * replacing only these two draw functions with "WebGL renders an image, then
 * drawImage composites it back into the same pipeline" leaves the pond, fish, food,
 * clock and water surface undisturbed. The risk surface is therefore small, and two
 * switches (useGpuCaustics / useGpuRipples) revert the whole thing.
 *
 * Parameters = the baseline the user signed off on (see the knowledge base entry
 * projects/koi-wallpaper-WebGL-experiment-baseline-parameters):
 *   caustics  CausticTriTwist: netScale 1.8  netPow 11  netGain 0.90  netSpeed 0.25
 *   ripples   analytic ring: light azimuth 232°, elevation 55°, steepness 1.05,
 *             highlight sharpness 250, ks 0.90, kd 0.40
 *             λ = 0.25R, ridge σ=0.16λ, troughs at ±0.50λ (σ=0.18λ, depth 0.45)
 *   renderScale 0.5 (half resolution, measured 68% saving)
 *
 * Algorithm source: the three caustic methods are from "Intermediate Shader
 * Tutorial 26, Water 03", ultimately from shadertoy MdKXDm / MdlXz8.
 * =========================================================================== */
const WaterGL = (function () {
    let gl = null, ok = false, why = '', attempted = false;
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);

    /* ---------- Baseline parameters (change these to change the look) ---------- */
    const P = {
        rs: 0.5,                 // Render scale (half resolution)
        // —— Caustics ——
        /* NOTE: cGain was reduced from the experiment page's 0.90 to 0.32 (measured:
         * at 0.90 calm water was +9%, at 0.45 +5%, at 0.32 ≈ +2). The experiment page
         * was tuned on a **flat-colour water surface**; moved onto the pond photo it
         * raised calm water brightness by 9% overall (96.0→104.8) and made the whole
         * surface grey and muddy. The user had turned caustics off entirely because
         * "the light looked worse", so this is tuned to "do not change the pond's
         * overall brightness"; raise cGain if you want it more obvious. */
        cScale: 1.8, cPow: 11.0, cGain: 0.32, cSpeed: 0.25,
        // —— Ripples ——
        az: 232, elev: 55, steep: 1.05, shiny: 250, ks: 0.90, kd: 0.40,
        lamRatio: 0.25,
        ridgeA: 0.16, ridgeB: 0.50, ridgeC: 0.18, ridgeD: 0.45,
        // —— Colours (match water.ripple in theme.js) ——
        crest: [1.00, 0.984, 0.949],
        trough: [0.086, 0.204, 0.212]
    };
    /* NOTE: light direction is **computed every time**, not fixed at load.
     * It used to be `const LIGHT_H = [...]`, computed once at load, so changing P.az
     * afterwards had no effect on ripple highlights (the same trap as LIGHT_DX in
     * ripples.js/fish-renderer.js/clock.js). Allowing P.az to change at run time is
     * what lets "light follows real time" (experiments/day-phase) reach the ripples. */
    const lightH = () => { const r = P.az * Math.PI / 180; return [Math.cos(r), Math.sin(r)]; };

    /* ---------- Shaders ---------- */
    const VS = `#version 300 es
in vec2 aPos; out vec2 vUV;
void main(){ vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

    /* Caustics: CausticTriTwist (layered twisting trig functions). time participates
     * as the third dimension of the vector, so the pattern **animates by itself**
     * with no extra drift. */
    const FS_CAUSTIC = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 outColor;
uniform vec2  uRes;
uniform float uTime, uScale, uPow, uGain;
void main(){
    vec2 uv = vec2(vUV.x, 1.0 - vUV.y) * uRes;
    vec2 p = mod(uv / uRes.y * uScale * 6.28318, 6.28318) - 250.0;
    vec2 i = p; float c = 1.0; float inten = 0.005;
    for (int n = 0; n < 5; n++) {
        float t = uTime * (1.0 - (3.5 / float(n + 1)));
        i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
        c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
    }
    c /= 5.0;
    c = 1.17 - pow(c, 1.4);
    float v = pow(abs(c), uPow) * uGain;
    outColor = vec4(vec3(1.0), clamp(v, 0.0, 1.0));      // Outputs only the light to add; colour comes from compositing
}`;

    /* Ripples: analytic ring — the radial profile (ridge plus two troughs) is
     * evaluated, then lit as a normal using the light direction.
     * uPass 0 = bright ridge (screen compositing), 1 = dark bands on both sides
     * (source-over darkening). Coordinates are relative to the ring centre in px,
     * already scaled by renderScale. */
    const FS_RIPPLE = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 outColor;
uniform vec2  uRes, uCenter, uLightH;
uniform float uR, uLam, uAmp, uSteep, uShiny, uKs, uKd, uElev;
uniform float uRidgeA, uRidgeB, uRidgeC, uRidgeD;
uniform int   uPass;
uniform vec3  uColor;

/* Waveform profile: one ridge plus shallow troughs on both sides (same as the experiment page) */
float ridge(float u){
    float a = exp(-(u / uRidgeA) * (u / uRidgeA));
    float b = exp(-((u - uRidgeB) / uRidgeC) * ((u - uRidgeB) / uRidgeC));
    float c = exp(-((u + uRidgeB) / uRidgeC) * ((u + uRidgeB) / uRidgeC));
    return a - uRidgeD * (b + c);
}
float dridge(float u){
    float a = -2.0 * u / (uRidgeA * uRidgeA) * exp(-(u / uRidgeA) * (u / uRidgeA));
    float b = -2.0 * (u - uRidgeB) / (uRidgeC * uRidgeC) * exp(-((u - uRidgeB) / uRidgeC) * ((u - uRidgeB) / uRidgeC));
    float c = -2.0 * (u + uRidgeB) / (uRidgeC * uRidgeC) * exp(-((u + uRidgeB) / uRidgeC) * ((u + uRidgeB) / uRidgeC));
    return a - uRidgeD * (b + c);
}
const float DMAX = 2.42;      // Peak of |dridge| (used for normalisation)

void main(){
    vec2 pos = vec2(vUV.x, 1.0 - vUV.y) * uRes;
    vec2 d = pos - uCenter;
    float dist = length(d) + 1e-4;
    float u = (dist - uR) / uLam;
    if (abs(u) > 1.7) { outColor = vec4(0.0); return; }

    /* Ring strength: time + spread attenuation (same as the Canvas2D version) */
    float prof = ridge(u);
    /* NOTE: the bright ridge must be **narrowed**. Using the full Gaussian
     * (σ=0.16λ) brightens the whole area around the ring, measured as a "wide bright
     * halo" — places that should be dark (inside the ring, r≈105~120) were lifted by
     * +16~+26. Raising to a power narrows the bright band; the dark bands stay as
     * they are (they are the shallow troughs on both sides). */
    float band = (uPass == 0) ? pow(max(prof, 0.0), 2.6)
                              : pow(max(-prof, 0.0), 1.2) * (uRidgeD / 0.45);

    /* Normal lighting: the slope along the radius, projected onto the global light direction */
    vec2 rhat = d / dist;
    float slope = uSteep * dridge(u) / DMAX;
    vec3 n = normalize(vec3(-slope * rhat, 1.0));
    vec3 L = normalize(vec3(uLightH * cos(uElev), sin(uElev)));
    float ndl = max(dot(n, L), 0.0);
    vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));
    float spec = pow(max(dot(n, Hv), 0.0), uShiny);
    float shade = uKd * ndl + uKs * spec;

    /* Angular envelope: same as the Canvas2D version — visible on the lit side, fading
     * on the shadow side (dark bands keep a little) */
    float cosA = dot(rhat, uLightH);
    float env = (uPass == 0) ? max(cosA, 0.0) : (0.35 + 0.65 * max(cosA, 0.0));

    /* Add one step of strength to the dark-band pass: its shade comes mostly from
     * diffuse light (much weaker than the specular), and measured it could not match
     * the original Canvas2D dark band (the inner side stayed +6~9 brighter). */
    float boost = (uPass == 0) ? 1.0 : 1.9;
    float a = clamp(band * shade * env * uAmp * 3.4 * boost, 0.0, 1.0);
    outColor = vec4(uColor, a);
}`;

    /* ---------- Setup ----------
     * NOTE: the two WebGL contexts (one for caustics, one for ripples) **cannot
     * share buffers or programs** — vertex buffers and shader programs are bound to
     * their own context. The first version used a single shared quadBuf, and the
     * ripple pass simply drew nothing (without an error, the hardest kind to find). */
    function makeCtx(canvas, fsSrc, uniforms) {
        let g = null;
        try { g = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false }); }
        catch (e) { g = null; }
        if (!g) { why = 'WebGL2 is not available'; return null; }
        const mk = (type, src) => {
            const s = g.createShader(type);
            g.shaderSource(s, src); g.compileShader(s);
            if (!g.getShaderParameter(s, g.COMPILE_STATUS)) why = gl_src_info(src) + g.getShaderInfoLog(s);
            return s;
        };
        const pr = g.createProgram();
        const vs = mk(g.VERTEX_SHADER, VS), fs = mk(g.FRAGMENT_SHADER, fsSrc);
        g.attachShader(pr, vs); g.attachShader(pr, fs);
        g.linkProgram(pr);
        g.deleteShader(vs); g.deleteShader(fs);
        if (!g.getProgramParameter(pr, g.LINK_STATUS)) why = g.getProgramInfoLog(pr);
        const qb = g.createBuffer();
        g.bindBuffer(g.ARRAY_BUFFER, qb);
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), g.STATIC_DRAW);
        const loc = {};
        uniforms.forEach(n => { loc[n] = g.getUniformLocation(pr, n); });
        return { g, pr, qb, loc };
    }
    function gl_src_info(src) {
        const lines = String(src).split('\n').slice(0, 6).join(' | ');
        return 'Shader compilation failed (first lines: ' + lines.slice(0, 120) + ') ';
    }
    function drawQuad(ctx, setU) {
        const { g, pr, qb } = ctx;
        g.useProgram(pr);
        g.bindBuffer(g.ARRAY_BUFFER, qb);
        const a = g.getAttribLocation(pr, 'aPos');
        g.enableVertexAttribArray(a);
        g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
        setU(g, ctx.loc);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    }

    const CAUS_U = ['uRes', 'uTime', 'uScale', 'uPow', 'uGain'];
    const RIP_U = ['uRes', 'uCenter', 'uLightH', 'uR', 'uLam', 'uAmp', 'uSteep', 'uShiny',
                   'uKs', 'uKd', 'uElev', 'uRidgeA', 'uRidgeB', 'uRidgeC', 'uRidgeD', 'uPass', 'uColor'];
    const causCanvas = document.createElement('canvas');
    const ripCanvas = document.createElement('canvas');
    let ctxCaus = null, ctxRip = null;

    function init() {
        if (attempted) return ok && !ctxCaus?.g.isContextLost() && !ctxRip?.g.isContextLost();
        attempted = true;
        ctxCaus = makeCtx(causCanvas, FS_CAUSTIC, CAUS_U);
        ctxRip = makeCtx(ripCanvas, FS_RIPPLE, RIP_U);
        ok = !!(ctxCaus && ctxRip) && !why;
        return ok;
    }

    /* ---------- Public: caustics ---------- */
    function causticsCanvas(w, h, time) {
        if (!init()) return null;
        const W = Math.max(2, Math.round(w * P.rs)), H = Math.max(2, Math.round(h * P.rs));
        if (causCanvas.width !== W || causCanvas.height !== H) { causCanvas.width = W; causCanvas.height = H; }
        const g = ctxCaus.g;
        g.viewport(0, 0, W, H);
        g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
        drawQuad(ctxCaus, (gg, u) => {
            gg.uniform2f(u.uRes, W, H);
            gg.uniform1f(u.uTime, time * P.cSpeed);
            gg.uniform1f(u.uScale, P.cScale);
            gg.uniform1f(u.uPow, P.cPow);
            gg.uniform1f(u.uGain, P.cGain);
        });
        return causCanvas;
    }

    /* ---------- Public: one ripple layer (bright ridge and dark band each render a
     * pass, with different compositing) ---------- */
    function rippleCanvas(r, pass) {
        if (!init()) return null;
        const lam = Math.max(2, r.radius * P.lamRatio);
        const size = Math.ceil((r.radius + lam * 1.8) * 2);
        const W = Math.max(4, Math.round(size * P.rs)), H = W;
        if (ripCanvas.width !== W || ripCanvas.height !== H) { ripCanvas.width = W; ripCanvas.height = H; }
        const g = ctxRip.g;
        g.viewport(0, 0, W, H);
        g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
        drawQuad(ctxRip, (gg, u) => {
            gg.uniform2f(u.uRes, W, H);
            gg.uniform2f(u.uCenter, W / 2, H / 2);
            const LH = lightH();
            gg.uniform2f(u.uLightH, LH[0], LH[1]);
            gg.uniform1f(u.uR, r.radius * P.rs);
            gg.uniform1f(u.uLam, lam * P.rs);
            gg.uniform1f(u.uAmp, (typeof r.intensity === 'function') ? r.intensity() : 1);
            gg.uniform1f(u.uSteep, P.steep);
            gg.uniform1f(u.uShiny, P.shiny);
            gg.uniform1f(u.uKs, P.ks);
            gg.uniform1f(u.uKd, P.kd);
            gg.uniform1f(u.uElev, P.elev * Math.PI / 180);
            gg.uniform1f(u.uRidgeA, P.ridgeA);
            gg.uniform1f(u.uRidgeB, P.ridgeB);
            gg.uniform1f(u.uRidgeC, P.ridgeC);
            gg.uniform1f(u.uRidgeD, P.ridgeD);
            gg.uniform1i(u.uPass, pass);
            const col = pass === 0 ? P.crest : P.trough;
            gg.uniform3f(u.uColor, col[0], col[1], col[2]);
        });
        return { canvas: ripCanvas, x: r.x - size / 2, y: r.y - size / 2, size: size };
    }

    function dispose() {
        for (const ctx of [ctxCaus, ctxRip]) {
            if (!ctx) continue;
            ctx.g.deleteBuffer(ctx.qb); ctx.g.deleteProgram(ctx.pr);
        }
        ctxCaus = ctxRip = null;
        causCanvas.width = causCanvas.height = ripCanvas.width = ripCanvas.height = 1;
        ok = false; attempted = false; why = '';
    }

    return {
        dispose,
        P,
        get ready() { return ok; },
        get error() { return why; },
        init,
        causticsCanvas,
        rippleCanvas
    };
})();
