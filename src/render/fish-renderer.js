import { THEME, KOI_SHAPE } from '../shared/legacy-assets.js';
import { shadeColor, varyHexColor, hexRgba, mixHex, traceSmooth } from '../shared/math.js';
import { drawSkinOnBody } from './fish-skin.js';
/* Light direction is read **every frame**, not destructured at load time.
 * It used to be `const [lx(), ly()] = THEME.light.dir`, fixed at load, so when
 * the light direction turned at run time nothing moved (shadows, ripples and
 * clock offset all ignored it) — the classic "I changed it and nothing happened".
 * This is a prerequisite for "light follows real time" (experiments/day-phase).
 * Note: THEME.light.dir must stay a **unit vector** — several places use it for
 * projections and offsets. */
const lx = () => THEME.light.dir[0];
const ly = () => THEME.light.dir[1];
const WATER_TINT = THEME.water.tint;
const koiWidth = KOI_SHAPE.koiWidth;
const traceClosedSmooth = KOI_SHAPE.traceClosedSmooth;

export function createFishRenderer({ config }) {
const FISH_SCALES = false;
// ---- Per-fish scratch ------------------------------------------------------
// drawFish() runs for every fish on every frame and used to rebuild the same
// things each time: the 71-point outline was traced about six times per fish
// (base fill, clip, outline, absorption, skin base), the gradient stops were
// recomputed with mixHex/shadeColor, and the spine/shadow buffers were fresh
// arrays. None of that changes at 60 Hz, so it is kept per fish. A WeakMap
// leaves the creature objects alone and lets an entry die with its fish.
const BODY_STEPS = 32;      // outline resolution along each flank
const SHADOW_STEPS = 11;    // spine samples under the shadow band
const renderCache = new WeakMap();
function cacheOf(fish) {
    let c = renderCache.get(fish);
    if (c) return c;
    c = {
        cum: new Array(fish.numSegments).fill(0),   // arc length at each spine point
        wave: null, wnx: null, wny: null,           // displaced spine + its normals
        pts: [],                                    // outline points, filled in place
        shPX: [], shPY: [], shPNX: [], shPNY: [], shPW: [],
        palette: null,                              // colour strings derived from the fish colour
        bodyGrad: null, bodyX: 0, bodyY: 0, bodyW: 0,
        skinGrad: null, skinX: 0, skinY: 0, skinW: 0,
        sheenGrad: null, sheenKey: '',
        shadowStyles: null, shadowTail: '', shadowKey: ''
    };
    for (let i = 0; i < (BODY_STEPS + 1) * 2 + 5; i++) c.pts.push([0, 0]);
    for (let i = 0; i <= SHADOW_STEPS; i++) {
        c.shPX.push(0); c.shPY.push(0); c.shPNX.push(0); c.shPNY.push(0); c.shPW.push(0);
    }
    renderCache.set(fish, c);
    return c;
}
function drawFish(ctx) {
        const cache = cacheOf(this);
        let dropAlpha = 1;

        if (this.drop) {
            const p = Math.min(1, this.drop.t / this.drop.dur);
            const sink = 1 - p * (2 - p);                 // easeOutQuad: slows down as it drops
            const c = this.segments[0];
            const sc = 1 + 0.85 * sink;
            ctx.save();
            ctx.translate(c.x, c.y);
            ctx.scale(sc, sc);
            ctx.translate(-c.x, -c.y);
            dropAlpha = 0.30 + 0.70 * (1 - sink);
        } else {
            dropAlpha = 1;
        }
        let fs = config.fishSize * this.sizeMul;
        ctx.globalAlpha = (0.62 + this.depth * 0.38) * dropAlpha;   // Fainter when far away = water depth

        let segs = this.segments;
        if (this.waveEnv > 0) {
            const NL = this.numSegments - 1;
            if (!cache.wave) {
                cache.wave = new Array(this.numSegments);
                for (let i = 0; i < this.numSegments; i++) cache.wave[i] = { x: 0, y: 0 };
                cache.wnx = new Array(this.numSegments);
                cache.wny = new Array(this.numSegments);
            }
            segs = cache.wave;
            for (let i = 0; i < this.numSegments; i++) {
                segs[i].x = this.segments[i].x; segs[i].y = this.segments[i].y;
            }
            // Compute normals from the **real spine** first, then displace (computing
            // while displacing would pollute the direction of later segments).
            const wnx = cache.wnx, wny = cache.wny;
            for (let i = 1; i < this.numSegments; i++) {
                const dx = this.segments[i].x - this.segments[i - 1].x;
                const dy = this.segments[i].y - this.segments[i - 1].y;
                const d = Math.hypot(dx, dy) || 1;
                wnx[i] = -dy / d; wny[i] = dx / d;
            }
            for (let i = 1; i < this.numSegments; i++) {
                const u = i / NL;
                const off = Math.sin(this.swimCycle * this.waveFreq - u * this.waveLen)
                          * this.waveEnv * u * u;
                segs[i].x += wnx[i] * off;
                segs[i].y += wny[i] * off;
            }
        }
        // --- Sample the spine by arc length: gives a point plus tangent/normal at any position ---
        const cum = cache.cum;
        cum[0] = 0;
        let total = 0;
        for (let i = 1; i < segs.length; i++) {
            total += Math.hypot(segs[i].x - segs[i - 1].x, segs[i].y - segs[i - 1].y);
            cum[i] = total;
        }
        if (total < 2) total = 2;
        const BODY_SPAN = 0.78 * (this.shape ? this.shape.bodyLen : 1);   // Share of the spine used by the body
        // The spine is determined only by the real head trail. The tail fin oscillates
        // separately below; adding another sine lateral shift to the whole spine here
        // would combine with segment history during turns and make the body curl into
        // a C around the head.
        function at(u) {
            let d = u * total, i = 1;
            while (i < cum.length - 1 && cum[i] < d) i++;
            let segLen = Math.max(0.0001, cum[i] - cum[i - 1]);
            let t = (d - cum[i - 1]) / segLen;
            let a = segs[i - 1], b = segs[i];
            let tx = b.x - a.x, ty = b.y - a.y, m = Math.hypot(tx, ty) || 1;
            return {
                x: a.x + (b.x - a.x) * t,
                y: a.y + (b.y - a.y) * t,
                tx: tx / m, ty: ty / m,
                nx: -ty / m, ny: tx / m
            };
        }

        const W = this.shape
            ? (bw => KOI_SHAPE.shapeWidth(bw, this.shape))
            : KOI_SHAPE.koiWidth;

        let maxHalf = total * 0.78 * 0.168 * (this.shape ? this.shape.bodyH : 1);

        // --- Body outline ---
        // The snout must be **closed with its own half-ellipse arc**.
        // The previous approach let both sides meet at the same spine point (because
        // W(0)=0), which is always a sharp tip — no profile table can fix that. A
        // round head needs a "face".
        const N = BODY_STEPS, pts = cache.pts;
        let pi = 0;
        const FRONT = 0.045;                  // Body sides start this far back from the snout
        let nose = at(FRONT * BODY_SPAN);
        let noseW = W(FRONT) * maxHalf;
        let capDepth = noseW * 0.95;          // How far the cap extends forward (≈ a semicircle)

        for (let i = 0; i <= N; i++) {        // Left side: snout → tail
            let bw = FRONT + (1 - FRONT) * (i / N);
            let p = at(bw * BODY_SPAN), w = W(bw) * maxHalf;
            const q = pts[pi++]; q[0] = p.x + p.nx * w; q[1] = p.y + p.ny * w;
        }
        for (let i = N; i >= 0; i--) {        // Right side: tail → snout
            let bw = FRONT + (1 - FRONT) * (i / N);
            let p = at(bw * BODY_SPAN), w = W(bw) * maxHalf;
            const q = pts[pi++]; q[0] = p.x - p.nx * w; q[1] = p.y - p.ny * w;
        }
        for (let j = 1; j <= 5; j++) {        // Snout half-ellipse: right-front → straight-front → left-front
            let a = -Math.PI / 2 + Math.PI * (j / 6);
            let lat = Math.sin(a) * noseW;
            let fwd = Math.cos(a) * capDepth;
            const q = pts[pi++];
            q[0] = nose.x + nose.nx * lat - nose.tx * fwd;
            q[1] = nose.y + nose.ny * lat - nose.ty * fwd;
        }
        // One Path2D for the whole frame: the outline used to be re-traced for
        // every fill/clip/stroke below (six times per fish).
        const outline = new Path2D();
        traceClosedSmooth(outline, pts);

        // --- Pond-floor shadow ---
        // NOTE: do not use the body outline as the shadow. A hard body-shaped
        // silhouette reads as "another fish lying underneath this one", which is
        // exactly the bug in the previous version. The right way is a **thick,
        // round-capped dark band along the spine**, stacked three times with
        // increasing width and decreasing opacity to fake a blur; the shape is a
        // blurred streak, not another fish. It is also offset opposite the global
        // light direction (light from top-left → shadow to bottom-right), and deeper
        // fish cast farther, larger, softer shadows.

        let deep = 1 - this.depth;                       // 0 = near the surface, 1 = on the bottom
        let off = maxHalf * (0.75 + (1 - deep) * 1.35);
        let shX = -lx() * off, shY = -ly() * off;
        let shBase = 0.24 * (0.78 + 0.22 * this.depth);

        ctx.save();
        ctx.translate(shX, shY);
        ctx.lineJoin = 'round';
        {
            // Sample the profile along the body's arc length: the left/right offset at
            // each point is the body's half-width there.
            const NSH = SHADOW_STEPS;
            const PX = cache.shPX, PY = cache.shPY, PNX = cache.shPNX, PNY = cache.shPNY, PW = cache.shPW;

            for (let k = 0; k <= NSH; k++) {
                const bw = FRONT + (1 - FRONT) * (k / NSH);
                const p = at(bw * BODY_SPAN);
                PX[k] = p.x; PY[k] = p.y; PNX[k] = p.nx; PNY[k] = p.ny;
                PW[k] = W(bw) * maxHalf;
            }
            const noseS = at(FRONT * BODY_SPAN);
            const noseW0 = W(FRONT) * maxHalf;
            // Three layers: outer is the penumbra, inner is the umbra. pad grows nearer
            // the surface (more diffuse).
            const PADS = [0.8, 4.2, 7.6];
            const AMPS = [0.90, 0.56, 0.28];
            // The three shadow band alphas depend only on depth.
            if (cache.shadowKey !== String(this.depth)) {
                cache.shadowStyles = AMPS.map(a => THEME.fish.shadow + (shBase * a).toFixed(3) + ')');
                cache.shadowTail = THEME.fish.shadow + (shBase * 0.34).toFixed(3) + ')';
                cache.shadowKey = String(this.depth);
            }
            for (let s2 = 0; s2 < 3; s2++) {
                const pad = PADS[s2] * (1.15 - deep * 0.28);
                ctx.beginPath();
                for (let k = 0; k <= NSH; k++) {
                    const w = PW[k] + pad;
                    const x = PX[k] - PNX[k] * w, y = PY[k] - PNY[k] * w;
                    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
                }
                for (let k = NSH; k >= 0; k--) {
                    const w = PW[k] + pad;
                    ctx.lineTo(PX[k] + PNX[k] * w, PY[k] + PNY[k] * w);
                }

                const nw = noseW0 + pad;
                const cd = nw * 0.95;
                for (let j = 1; j <= 5; j++) {
                    const a2 = Math.PI / 2 - Math.PI * (j / 6);   // Sweep from the +n side to the -n side
                    ctx.lineTo(noseS.x + noseS.nx * Math.sin(a2) * nw - noseS.tx * Math.cos(a2) * cd,
                               noseS.y + noseS.ny * Math.sin(a2) * nw - noseS.ty * Math.cos(a2) * cd);
                }
                ctx.closePath();
                ctx.fillStyle = cache.shadowStyles[s2];
                ctx.fill();
            }
            // Tail fin: a translucent membrane, shadow very faint. The shape opens from
            // the narrow peduncle into a small fan instead of being an equal-width stick.
            const tp2 = at(BODY_SPAN);
            const pedW = W(1.0) * maxHalf;   // Peduncle half-width; the fin lobes open from it
            ctx.beginPath();
            ctx.moveTo(tp2.x - tp2.nx * pedW, tp2.y - tp2.ny * pedW);
            ctx.lineTo(tp2.x + tp2.tx * maxHalf * 1.35 - tp2.nx * pedW * 1.5,
                       tp2.y + tp2.ty * maxHalf * 1.35 - tp2.ny * pedW * 1.5);
            ctx.lineTo(tp2.x + tp2.tx * maxHalf * 1.35 + tp2.nx * pedW * 1.5,
                       tp2.y + tp2.ty * maxHalf * 1.35 + tp2.ny * pedW * 1.5);
            ctx.closePath();
            ctx.fillStyle = cache.shadowTail;
            ctx.fill();
        }
        ctx.restore();

        // --- Body colour: a linear gradient along the global light direction.
        // It used to be flat fill plus a very wide grey outline, so the whole fish
        // was a grey blob with no volume.
        let lit = at(0.44 * BODY_SPAN);
        let gw = maxHalf * 1.15;
        // Depth absorption: water absorbs red first, so **the colour itself must
        // change**. Tinting cyan over the fish is "fog"; pushing the colour toward
        // the water colour is "absorption" — they look completely different.
        // Colour work is per fish, not per frame: the depth-attenuated stops and
        // the fin tints change only when the fish changes colour or depth.
        const paletteKey = this.color + '|' + this.depth;
        if (!cache.palette || cache.palette.key !== paletteKey) {
            const ab2 = mixHex(this.color, WATER_TINT, (1 - this.depth) * 0.52);
            const con2 = 0.45 + 0.55 * this.depth;   // Deeper = weaker light/dark contrast (distance haze)
            cache.palette = {
                key: paletteKey,
                con: con2,
                stops: [
                    shadeColor(ab2, 0.34 * con2),     // Lit side
                    ab2,
                    shadeColor(ab2, -0.14 * con2),
                    shadeColor(ab2, -0.30 * con2)     // Shadow side
                ],
                finFill: hexRgba(varyHexColor(this.color, 0.55), 0.30),
                finEdge: hexRgba(varyHexColor(this.color, 0.68), 0.24),
                tailFill: hexRgba(varyHexColor(this.color, 0.58), 0.50),
                tailEdge: hexRgba(varyHexColor(this.color, 0.72), 0.38)
            };
            cache.bodyGrad = cache.skinGrad = null;      // stops changed
        }
        const palette = cache.palette;
        const con = palette.con;
        // Gradients live in user space, so a cached one follows the current
        // transform (adaptive resolution included) and can be reused until the
        // fish has actually moved far enough for the shift to be visible.
        let bodyGrad = cache.bodyGrad;
        if (!bodyGrad
            || Math.abs(cache.bodyX - lit.x) > 1.5 || Math.abs(cache.bodyY - lit.y) > 1.5
            || Math.abs(cache.bodyW - gw) > 0.75) {
            bodyGrad = ctx.createLinearGradient(
                lit.x + lx() * gw, lit.y + ly() * gw,
                lit.x - lx() * gw, lit.y - ly() * gw);
            bodyGrad.addColorStop(0.00, palette.stops[0]);
            bodyGrad.addColorStop(0.40, palette.stops[1]);
            bodyGrad.addColorStop(0.78, palette.stops[2]);
            bodyGrad.addColorStop(1.00, palette.stops[3]);
            cache.bodyGrad = bodyGrad;
            cache.bodyX = lit.x; cache.bodyY = lit.y; cache.bodyW = gw;
        }
        if (this.skinReady && this.skin && this.skin.naturalWidth) {

            ctx.save();
            ctx.clip(outline);                // Clip to the outline built above

            const keepA = ctx.globalAlpha;
            ctx.globalAlpha = 1;
            // Lay the nose colour under the whole silhouette first (so antialiased
            // seams between texture slices do not show the background).
            ctx.fillStyle = this.noseColor || '#ffffff';
            ctx.fill(outline);
            // Snout cap and body both use the texture (see the notes in drawSkinOnBody)
            drawSkinOnBody(ctx, at, BODY_SPAN, W, maxHalf, this.skin, nose, noseW, capDepth);
            ctx.globalAlpha = keepA;
            ctx.restore();

            let lg = cache.skinGrad;
            if (!lg
                || Math.abs(cache.skinX - lit.x) > 1.5 || Math.abs(cache.skinY - lit.y) > 1.5
                || Math.abs(cache.skinW - gw) > 0.75) {
                lg = ctx.createLinearGradient(
                    lit.x + lx() * gw, lit.y + ly() * gw,
                    lit.x - lx() * gw, lit.y - ly() * gw);
                lg.addColorStop(0.00, 'rgba(255,253,240,' + (0.30 * con).toFixed(3) + ')');
                lg.addColorStop(0.42, 'rgba(255,253,240,0)');
                lg.addColorStop(0.80, 'rgba(10,30,28,' + (0.16 * con).toFixed(3) + ')');
                lg.addColorStop(1.00, 'rgba(10,30,28,' + (0.30 * con).toFixed(3) + ')');
                cache.skinGrad = lg;
                cache.skinX = lit.x; cache.skinY = lit.y; cache.skinW = gw;
            }
            ctx.fillStyle = lg;
            ctx.fill(outline);
            // Deep-water absorption: custom fish must follow the water colour too,
            // otherwise it looks pasted into the pond.
            ctx.globalAlpha = (1 - this.depth) * 0.34;   // Makes up for no longer fading body colour with alpha
            ctx.fillStyle = WATER_TINT;
            ctx.fill(outline);
            ctx.globalAlpha = 1;
        } else {
            ctx.fillStyle = bodyGrad;
            ctx.fill(outline);
        }

        // --- All shading and patterns inside the body are clipped to the outline ---
        ctx.save();
        ctx.clip(outline);

        // Keep only a thin outline. lineWidth = maxHalf*1.10 used to smear the fish into a grey pancake
        ctx.strokeStyle = THEME.fish.outline;
        ctx.lineWidth = maxHalf * 0.22;
        ctx.stroke(outline);

        // Patterns: irregular dorsal patches, not thick colour bars brushed along the
        // spine. On a Kohaku the red patches need white shoulders and a white
        // peduncle to look light and real.
        for (let k = 0; k < this.spotRanges.length; k++) {
            let rg = this.spotRanges[k];
            let u0 = rg[0], u1 = rg[1], mid = (u0 + u1) * 0.5;
            let steps = 18, left = [], right = [];
            for (let i = 0; i <= steps; i++) {
                let u = u0 + (u1 - u0) * (i / steps);
                let p = at(u), local = W(u / BODY_SPAN) * maxHalf;
                let taper = 0.50 + 0.50 * Math.sin(Math.PI * i / steps);
                // Used to be i*2.7: five oscillations over 12 samples → the patch edge was a gear
                let wobble = 0.90 + 0.10 * Math.sin(i * 0.85 + k * 1.9);
                // The patch must be narrow (leaving white shoulders and peduncle) and
                // not centred on the spine, otherwise it looks like a red rectangle.
                let half = local * Math.min(0.72, rg[3] || 0.5) * taper * wobble;
                let off = Math.sin(i * 0.34 + k * 2.4) * local * 0.13;   // One period makes a single patch; two make a bow tie
                let a1 = Math.max(-local * 0.94, Math.min(local * 0.94, off + half));
                let a2 = Math.max(-local * 0.94, Math.min(local * 0.94, off - half));
                left.push([p.x + p.nx * a1, p.y + p.ny * a1]);
                right.push([p.x + p.nx * a2, p.y + p.ny * a2]);
            }
            // Both sides must be smooth. The right half used to be a series of lineTo
            // calls, leaving a polyline on the red patch = geometric look.
            let spotPts = left.concat(right.slice().reverse());
            ctx.beginPath();
            traceSmooth(ctx, spotPts);
            ctx.closePath();
            ctx.fillStyle = rg[2];
            ctx.fill();
            // Only a very faint watercolour highlight on the patch, no hard outline.
            let mp = at(mid);
            ctx.beginPath();
            ctx.arc(mp.x - mp.nx * maxHalf * 0.16, mp.y - mp.ny * maxHalf * 0.16, maxHalf * 0.23, 0, Math.PI * 2);
            ctx.fillStyle = THEME.fish.spotHi;
            ctx.fill();
        }

        // --- Scales (ajime / matsuba) ---
        // NOTE: the shape was rewritten. It used to be **13 arcs crossing the body plus
        // 4 longitudinal lines per side** — two orthogonal sets of lines is a **fishing
        // net**, which users immediately read as "not scales". Real koi scales are
        // **rows of offset scales**: columns are visible across the body, while
        // lengthwise there are only short edges where scales offset each other, never a
        // long line running the whole body.
        // NOTE: scales must also **follow the light**: scale edges brighten on the lit
        // side and darken on the shadow side. Uniform white plus uniform dark made it
        // look printed on.
        // NOTE: head, belly and tail must fade — those areas are bright on a real fish
        // (especially the belly).

        const SCALE_MIN_HALF = 14;
        if (FISH_SCALES && this.net > 0.012 && maxHalf >= SCALE_MIN_HALF) {
            const ROWS = 13;
            const rowGap = (BODY_SPAN / (ROWS + 1)) * total;       // Column spacing (px)
            ctx.lineWidth = Math.max(0.4, maxHalf * 0.030);
            for (let ci = 1; ci <= ROWS; ci++) {
                const fr = ci / (ROWS + 1);
                const p = at(fr * BODY_SPAN), wv = W(fr) * maxHalf;
                if (wv < 1.5) continue;
                const m = Math.max(3, Math.round(wv / (maxHalf * 0.24)));   // Scales in this column
                const stagger = (ci % 2) ? 0.5 : 0;                          // Offset alternate columns by half a scale
                const headTail = Math.min(1, Math.min(ci, ROWS + 1 - ci) / 2.5);
                for (let sgn = -1; sgn <= 1; sgn += 2) {
                    for (let j = 0; j < m; j++) {
                        const f0 = (j + stagger) / m, f1 = (j + 1 + stagger) / m;
                        if (f1 > 1.06) continue;
                        const fm = (f0 + f1) * 0.5;
                        const ax = p.x + p.nx * wv * f0 * sgn, ay = p.y + p.ny * wv * f0 * sgn;
                        const bx = p.x + p.nx * wv * f1 * sgn, by = p.y + p.ny * wv * f1 * sgn;
                        const qx = p.x + p.nx * wv * fm * sgn - p.tx * rowGap * 0.38;
                        const qy = p.y + p.ny * wv * fm * sgn - p.ty * rowGap * 0.38;

                        const rel = ((ax + bx) * 0.5 - p.x) * lx() + ((ay + by) * 0.5 - p.y) * ly();
                        const lit = Math.max(0, Math.min(1, 0.5 + (rel / Math.max(1, wv)) * 1.1));
                        const a = this.net * headTail * (1 - fm * 0.55)
                                * (0.25 + 0.95 * lit) * (0.40 + 0.60 * this.depth);
                        if (a < 0.008) continue;
                        ctx.strokeStyle = 'rgba(' + (lit > 0.5 ? '255,252,244,' : '58,48,36,')
                                        + (lit > 0.5 ? a : a * 0.9).toFixed(3) + ')';
                        ctx.beginPath();
                        ctx.moveTo(ax, ay);
                        ctx.quadraticCurveTo(qx, qy, bx, by);
                        ctx.stroke();
                    }
                }
            }
        }

        // --- Metallic sheen: "bright skin" varieties such as Ogon/Kujaku ---
        if (this.sheen > 0.012) {
            ctx.beginPath();
            for (let i2 = 0; i2 <= 22; i2++) {
                let u = (i2 / 22) * BODY_SPAN;
                let p = at(u), wv = W(i2 / 22) * maxHalf;
                let px = p.x + p.nx * wv * 0.30, py = p.y + p.ny * wv * 0.30;
                if (i2 === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            // Sheen must fade at both ends with one highlight in the middle. A
            // solid equal-width stroke becomes a "white belt".
            let s0 = at(0.06 * BODY_SPAN), s1 = at(0.94 * BODY_SPAN);
            let sg = cache.sheenGrad;
            const sheenKey = String(this.sheen);
            if (!sg || cache.sheenKey !== sheenKey
                || Math.abs(cache.sheenX0 - s0.x) > 2 || Math.abs(cache.sheenY0 - s0.y) > 2
                || Math.abs(cache.sheenX1 - s1.x) > 2 || Math.abs(cache.sheenY1 - s1.y) > 2) {
                sg = ctx.createLinearGradient(s0.x, s0.y, s1.x, s1.y);
                sg.addColorStop(0.00, THEME.fish.sheen + '0)');
                sg.addColorStop(0.30, THEME.fish.sheen + (this.sheen * 0.80).toFixed(3) + ')');
                sg.addColorStop(0.64, THEME.fish.sheen + (this.sheen * 0.92).toFixed(3) + ')');
                sg.addColorStop(1.00, THEME.fish.sheen + '0)');
                cache.sheenGrad = sg;
                cache.sheenKey = sheenKey;
                cache.sheenX0 = s0.x; cache.sheenY0 = s0.y;
                cache.sheenX1 = s1.x; cache.sheenY1 = s1.y;
            }
            ctx.strokeStyle = sg;
            ctx.lineWidth = maxHalf * 0.24;
            ctx.lineCap = 'round';
            ctx.stroke();
        }

        // --- Red belly edge: the Asagi signature (blue-grey back + red belly rim) ---
        if (this.edge) {
            ctx.beginPath();
            for (let i2 = 0; i2 <= 20; i2++) {
                let u = (i2 / 20) * BODY_SPAN;
                let p = at(u), wv = W(i2 / 20) * maxHalf;
                let px = p.x - p.nx * wv * 0.86, py = p.y - p.ny * wv * 0.86;
                if (i2 === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.strokeStyle = this.edge;
            ctx.globalAlpha = 0.55;
            ctx.lineWidth = maxHalf * 0.20;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        // --- Red lips (Kuchibeni): a common Kohaku feature; a small patch is enough ---
        if (this.kuchi) {
            let kp = at(FRONT * 0.75);
            let kw = W(FRONT) * maxHalf;
            ctx.beginPath();
            ctx.ellipse(kp.x - kp.tx * kw * 0.62, kp.y - kp.ty * kw * 0.62,
                        maxHalf * 0.30, maxHalf * 0.19, Math.atan2(kp.ty, kp.tx), 0, Math.PI * 2);
            ctx.fillStyle = this.kuchi;
            ctx.fill();
        }
        ctx.restore();

        // --- Pectoral fins: two translucent membranes, gently fanning with the swim cycle ---
        const P0 = KOI_SHAPE.PECTORAL;
        let pf = at(P0.bw * BODY_SPAN);
        let pfW = W(P0.bw) * maxHalf;
        for (let sgn = -1; sgn <= 1; sgn += 2) {
            // Start slightly inside the body surface. A fin rooted outside the body
            // does not look attached.
            let bx = pf.x + pf.nx * pfW * P0.lat * sgn;
            let by = pf.y + pf.ny * pfW * P0.lat * sgn;
            // Direction: (+tx,+ty) points toward the tail. The old code used -tx/-ty,
            // i.e. toward the head, so both fins covered the body forward as a grey
            // film — that was the root cause of "fins not attached to the belly".
            const P = KOI_SHAPE.PECTORAL;
            let ang = Math.atan2(pf.ty, pf.tx) + sgn * P.spread
                    + Math.sin(this.swimCycle * P.flapFreq) * P.flapAmp;
            let fl = KOI_SHAPE.pectoralFinLen(maxHalf, this.shape);
            ctx.save();
            ctx.translate(bx, by);
            ctx.rotate(ang);
            KOI_SHAPE.pectoralFinPath(ctx, fl);
            ctx.fillStyle = palette.finFill;
            ctx.fill();
            ctx.strokeStyle = palette.finEdge;
            ctx.lineWidth = 0.9;
            ctx.stroke();
            ctx.restore();
        }

        // --- Tail fin: two curved lobes with a concave fork, not a triangular point ---
        let tp = at(BODY_SPAN);
        // The tail fin root can no longer be a single point.
        // The peduncle ends with half-width W(1.0)=0.34, while the tail fin used to
        // moveTo(0,0) and grow from **one point** — the point could not meet the
        // cross-section, which made it look detached. The old workaround was a
        // body-coloured round-capped stub to cover it, and that stub stuck out
        // 0.45*maxHalf past the body, becoming "an extra body segment".
        // The fix: the root width matches the peduncle width exactly, so the two
        // parts join naturally with no patch.
        let pedW = W(1.0) * maxHalf;

        let tAng = Math.atan2(tp.ty, tp.tx)
                 + Math.sin(this.swimCycle * this.waveFreq - this.waveLen) * KOI_SHAPE.TAIL.anglePhase;
        let tl = KOI_SHAPE.tailFinLen(maxHalf, this.shape);
        ctx.save();
        ctx.translate(tp.x, tp.y);
        ctx.rotate(tAng);
        // Shape rules live in koishape.js — the editor draws the same fish, so there
        // cannot be two sets of control points.
        KOI_SHAPE.tailFinPath(ctx, tl, pedW);
        ctx.fillStyle = palette.tailFill;
        ctx.fill();
        ctx.strokeStyle = palette.tailEdge;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = THEME.fish.finEdge;
        ctx.lineWidth = 0.8;
        for (let i2 = -3; i2 <= 3; i2++) {
            if (i2 === 0) continue;
            let a2 = (i2 / 3) * 0.34;
            ctx.beginPath();
            ctx.moveTo(tl * 0.08, 0);
            ctx.quadraticCurveTo(tl * 0.55, tl * Math.sin(a2) * 0.20,
                                 tl * 0.84 * Math.cos(a2), tl * 0.84 * Math.sin(a2) * 0.58);
            ctx.stroke();
        }
        ctx.restore();

        // --- Eyes: a pair of small dark dots with a highlight on each side of the head ---
        const E = KOI_SHAPE.EYE;
        let ep = at(E.bw * BODY_SPAN);
        let ew = W(E.bw) * maxHalf;
        let er = KOI_SHAPE.eyeRadius(maxHalf, this.shape);
        for (let sgn = -1; sgn <= 1; sgn += 2) {
            let ex = ep.x + ep.nx * ew * E.lat * sgn;
            let ey = ep.y + ep.ny * ew * E.lat * sgn;
            ctx.beginPath();
            ctx.arc(ex, ey, er, 0, Math.PI * 2);
            ctx.fillStyle = THEME.fish.eye;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(ex + er * E.hiOff, ey + er * E.hiOff, er * E.hi, 0, Math.PI * 2);
            ctx.fillStyle = THEME.fish.eyeHi;
            ctx.fill();
        }

        // --- Depth absorption ---
        // Water absorbs red first, so fish in deeper water read as bluish-green.
        // Lowering globalAlpha alone is not enough — that looks like a ghost, while
        // a blue-green shift looks like being underwater.
        ctx.globalAlpha = (1 - this.depth) * 0.10;
        ctx.fillStyle = WATER_TINT;
        ctx.fill(outline);

        ctx.globalAlpha = 1;
        if (this.drop) ctx.restore();          // Undo the scale used for the release animation
    }

return { drawFish };
}
