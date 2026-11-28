/* ===========================================================================
 * The **single source of truth** for koi shape
 * ===========================================================================
 * The wallpaper renderer (script.js) and the custom-fish editor (editor.html)
 * must use the same shape code. Two copies drift apart — and once they drift, the
 * position the user paints in the editor no longer matches the position rendered
 * on the wallpaper, and that kind of bug is very hard to spot in a screenshot as
 * "the two curves disagree".
 *
 * bw: 0 = snout, 1 = tail peduncle; returns the **normalised half-width** (0..1).
 * =========================================================================== */
const KOI_SHAPE = (function () {
    function smooth01(t) { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

    /* Top-down koi half-width profile. The head section is an **elliptical arc**
     * w = sqrt(1-((c-bw)/c)^2), c = 0.38: width grows like a square root, so the
     * outline is round. Linear growth would give two straight lines meeting at a
     * point = a wedge-shaped head. Only the rear half tapers into the peduncle, so
     * front and back are clearly asymmetric — a symmetric ellipse draws a cucumber,
     * not a fish. */
    const PROFILE = [
        [0.000, 0.000], [0.045, 0.470], [0.090, 0.646], [0.140, 0.775],
        [0.200, 0.881], [0.270, 0.957], [0.340, 0.994], [0.380, 1.000],
        [0.500, 0.970], [0.640, 0.860], [0.760, 0.700], [0.880, 0.490],
        [0.940, 0.325], [1.000, 0.215]
    ];

    function koiWidth(bw) {
        // Must use Catmull-Rom through the control points, not per-segment smoothstep:
        // smoothstep has **zero derivative at every knot**, so 13 control points leave
        // 13 flat shoulders on the outline and the curve looks segmented = geometric.
        // Catmull-Rom is genuinely C1 continuous.
        bw = bw < 0 ? 0 : (bw > 1 ? 1 : bw);
        let n = PROFILE.length, i = 0;
        while (i < n - 2 && bw > PROFILE[i + 1][0]) i++;
        let p0 = PROFILE[i > 0 ? i - 1 : 0];
        let p1 = PROFILE[i];
        let p2 = PROFILE[i + 1];
        let p3 = PROFILE[i + 2 < n ? i + 2 : n - 1];
        let t = (bw - p1[0]) / (p2[0] - p1[0]);
        let t2 = t * t, t3 = t2 * t;
        let v = 0.5 * (2 * p1[1]
                     + (-p0[1] + p2[1]) * t
                     + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
                     + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
        return v < 0 ? 0 : (v > 1.06 ? 1.06 : v);
    }

    /* Body sides start this far back from the snout; the front is closed by a
     * half-ellipse (see the body outline in script.js). Exposed explicitly so the
     * editor draws exactly the area the wallpaper fills. */
    const FRONT = 0.045;

    /* Adjustable parts. 1.0 = the original koi; these are all **multipliers**, not
     * absolute values, so the default fish exactly matches a real koi's shape and
     * moving no slider produces no surprises. */
    const DEFAULTS = {
        bodyLen: 1.00,   // Body length (share of the spine used by the body)
        bodyH:   1.00,   // Body height (overall lateral width)
        headW:   1.00,   // Head width (applies only to bw < 0.40)
        tailW:   1.00,   // Peduncle (applies only to bw > 0.60)
        tailFin: 1.00,   // Tail fin size
        fin:     1.00,   // Pectoral fin size
        eye:     1.00    // Eye size
    };

    function clampShape(s) {
        const o = {};
        for (const k in DEFAULTS) {
            let v = (s && typeof s[k] === "number" && isFinite(s[k])) ? s[k] : DEFAULTS[k];
            o[k] = Math.max(0.35, Math.min(2.20, v));
        }
        return o;
    }

    /* Fold part multipliers into the half-width curve.
     * NOTE: both weights must use smoothstep transitions, never hard segments:
     * a hard split leaves a corner at the switch point, visible as a ridge on the
     * outline. */
    function shapeWidth(bw, s) {
        let w = koiWidth(bw);
        if (!s) return w;
        const hw = smooth01(bw / 0.40);            // 1→0: stronger weight toward the head
        const tw = smooth01((bw - 0.60) / 0.40);   // 0→1: stronger weight toward the peduncle
        let k = 1;
        k *= 1 + (s.headW - 1) * (1 - hw);
        k *= 1 + (s.tailW - 1) * tw;
        return w * k;
    }

    /* Body parameter mapping shared by editor and renderer:
     *   u ∈ [0,1]  (texture horizontal)  →  bw = FRONT + (1-FRONT)*u      (along the body)
     *   v ∈ [-1,1] (texture vertical)    →  lateral offset = v * shapeWidth(bw)  (normalised, then × maxHalf)
     * Both sides use this, so painting lines up. */
    function bwAtU(u) { return FRONT + (1 - FRONT) * u; }
    function uAtBw(bw) { return (bw - FRONT) / (1 - FRONT); }

    /* Polyline → smooth closed curve (midpoint method).
     * Both the wallpaper and the editor need it: without it, dozens of sample
     * points connect as a polyline, and the snout cap becomes a pentagon (which is
     * exactly what the editor showed at one point). */
    function traceClosedSmooth(g, pts) {
        const n = pts.length;
        if (n < 3) return;
        g.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
        for (let i = 0; i < n; i++) {
            const c = pts[i], q = pts[(i + 1) % n];
            g.quadraticCurveTo(c[0], c[1], (c[0] + q[0]) / 2, (c[1] + q[1]) / 2);
        }
        g.closePath();
    }

    /* ---------- Shape rules for tail fin / pectoral fins / eyes ----------
     * Same reasoning as the body outline: the editor must draw **the whole fish**,
     * and the wallpaper must grow the same parts, so these control points can only
     * exist in one place. Only the body outline used to be extracted, so the
     * editor showed a bare body — users could not see the tail fin/pectoral
     * fins/eyes and therefore could not tell what the sliders changed. */
    function tailFinLen(maxHalf, shape) { return maxHalf * 1.58 * (shape ? shape.tailFin : 1); }
    function pectoralFinLen(maxHalf, shape) { return maxHalf * 1.25 * (shape ? shape.fin : 1); }
    function eyeRadius(maxHalf, shape) {
        return Math.max(0.75, maxHalf * 0.105 * (shape ? shape.eye : 1));
    }

    /* Tail fin: origin at the **end of the peduncle**, +x pointing behind the tail.
     * The root width must equal the peduncle half-width, otherwise it detaches from
     * the body (the old "extra segment" pitfall). */
    function tailFinPath(g, tl, pedW) {
        g.beginPath();
        g.moveTo(0, -pedW);
        g.quadraticCurveTo(tl * 0.34, -tl * 0.34 - pedW * 0.35, tl * 0.88, -tl * 0.54);
        g.quadraticCurveTo(tl * 1.02, -tl * 0.48, tl * 0.72, -tl * 0.08);
        g.quadraticCurveTo(tl * 0.63, 0, tl * 0.72, tl * 0.08);      // Concave fork
        g.quadraticCurveTo(tl * 1.02, tl * 0.48, tl * 0.88, tl * 0.54);
        g.quadraticCurveTo(tl * 0.34, tl * 0.34 + pedW * 0.35, 0, pedW);
        g.closePath();
    }
    /* Pectoral fin: origin at the fin root, +x pointing toward the tip */
    function pectoralFinPath(g, fl) {
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(fl * 0.55, -fl * 0.32, fl, -fl * 0.06);
        g.quadraticCurveTo(fl * 0.55, fl * 0.36, 0, 0);
        g.closePath();
    }

    /* Where the parts sit on the body (the editor must use the same positioning when
     * drawing them, otherwise it will not match the wallpaper) */
    const EYE = { bw: 0.085, lat: 0.62, hi: 0.34, hiOff: -0.28 };
    const PECTORAL = { bw: 0.26, lat: 0.78, spread: 0.72, flapFreq: 1.7, flapAmp: 0.10 };
    const TAIL = { anglePhase: 0.26, rayCount: 3, raySpread: 0.34 };

    return { smooth01, PROFILE, koiWidth, FRONT, DEFAULTS, clampShape, shapeWidth, bwAtU, uAtBw,
             tailFinLen, pectoralFinLen, eyeRadius, tailFinPath, pectoralFinPath,
             EYE, PECTORAL, TAIL, traceClosedSmooth };
})();
