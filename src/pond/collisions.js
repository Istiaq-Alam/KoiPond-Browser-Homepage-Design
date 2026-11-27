// Collisions — driven only by each instance's `collision` descriptor, with no
// assumption that the other body is a 12-segment koi (second refactor, 2026-09-26).
//   capsule (a spine segment + body half-width): long bodies such as fish
//   circle: small creatures or props such as turtles, snails, floating objects
//   no collision declared: excluded (lotus, dragonflies — things that should not be pushed)
// Koi-to-koi maths is **line-for-line identical** to the first version (same
// segSegDist + 8 relaxation rounds + split by body size).
import { capsuleEnds, bodyCenter } from './shape.js';

export function createCollisions({ kois, config }) {
function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
    const ux = bx - ax, uy = by - ay;
    const vx = dx - cx, vy = dy - cy;
    const wx = ax - cx, wy = ay - cy;
    const a = ux * ux + uy * uy, b = ux * vx + uy * vy, c = vx * vx + vy * vy;
    const d = ux * wx + uy * wy, e = vx * wx + vy * wy;
    const D = a * c - b * b;
    let sc, tc;
    if (D < 1e-9) { sc = 0; tc = c > 1e-9 ? e / c : 0; }
    else { sc = (b * e - c * d) / D; tc = (a * e - b * d) / D; }
    sc = Math.max(0, Math.min(1, sc));
    tc = Math.max(0, Math.min(1, tc));
    tc = c > 1e-9 ? Math.max(0, Math.min(1, (b * sc + e) / c)) : 0;
    sc = a > 1e-9 ? Math.max(0, Math.min(1, (b * tc - d) / a)) : 0;
    const px = ax + ux * sc, py = ay + uy * sc;
    const qx = cx + vx * tc, qy = cy + vy * tc;
    return { d: Math.hypot(px - qx, py - qy), nx: px - qx, ny: py - qy };
}

/** Closest distance from a point to a segment (circle ↔ capsule) */
function pointSegDist(px, py, ax, ay, bx, by) {
    const ux = bx - ax, uy = by - ay;
    const L = ux * ux + uy * uy;
    let t = L > 1e-9 ? ((px - ax) * ux + (py - ay) * uy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + ux * t, qy = ay + uy * t;
    return { d: Math.hypot(px - qx, py - qy), nx: px - qx, ny: py - qy };
}

const COLLIDE_RELAX = 14;      // Convergence rate (1/s)

/**
 * Closest distance and normal for one pair of creatures; null if either shape is
 * unsupported. Normal convention: nx/ny points toward A (same as the first
 * version — derived from px - qx).
 */
function contact(A, B) {
    const ca = A.collision, cb = B.collision;
    if (!ca || !cb) return null;
    const ea = capsuleEnds(A), eb = capsuleEnds(B);
    if (ca.shape === 'capsule' && cb.shape === 'capsule') {
        if (!ea || !eb) return null;
        return segSegDist(...ea, ...eb);
    }
    if (ca.shape === 'capsule' && cb.shape === 'circle') {
        if (!ea) return null;
        return pointSegDist(B.x, B.y, ...ea);
    }
    if (ca.shape === 'circle' && cb.shape === 'capsule') {
        if (!eb) return null;
        const r = pointSegDist(A.x, A.y, ...eb);
        return { d: r.d, nx: -r.nx, ny: -r.ny };   // Flipped, so the normal still points toward A
    }
    if (ca.shape === 'circle' && cb.shape === 'circle') {
        return { d: Math.hypot(A.x - B.x, A.y - B.y), nx: A.x - B.x, ny: A.y - B.y };
    }
    return null;
}

function resolveFishCollisions(dt) {
    if (kois.length < 2) return;

    const relax = Math.min(1, 1 - Math.exp(-COLLIDE_RELAX * dt));
    // 8 iterations: pairwise relaxation pushes A into C, and dense areas need
    // several rounds of cascading to converge.
    for (let iter = 0; iter < 8; iter++)
    for (let i = 0; i < kois.length; i++) {
        const A = kois[i];
        const ca = A.collision;
        if (!ca) continue;
        const ra = ca.r, halfA = ca.half || 0;
        for (let j = i + 1; j < kois.length; j++) {
            const B = kois[j];
            const cb = B.collision;
            if (!cb) continue;

            const reach = (halfA + (cb.half || 0)) * 2 + ra + cb.r;
            const hx = A.x - B.x, hy = A.y - B.y;
            if (hx * hx + hy * hy > reach * reach) continue;

            const res = contact(A, B);
            if (!res) continue;
            let dMin = res.d, nx, ny;
            if (dMin > 1e-4) {
                nx = res.nx / dMin; ny = res.ny / dMin;
            } else {
                // Exact overlap: separate along the two body axes (centre points when
                // there is no spine)
                const [ax, ay] = bodyCenter(A);
                const [bx, by] = bodyCenter(B);
                let ex = ax - bx, ey = ay - by;
                let el = Math.hypot(ex, ey);
                if (el < 1e-4) { ex = -Math.sin(A.heading || 0); ey = Math.cos(A.heading || 0); el = 1; }
                nx = ex / el; ny = ey / el;
                dMin = 0;
            }
            const overlap = ra + cb.r - dMin;
            if (overlap <= 0) continue;
            const corr = overlap * relax;
            // Split by body size: big fish move less, small fish give way more
            const mA = A.sizeMul, mB = B.sizeMul, ms = mA + mB;
            const wA = mB / ms, wB = mA / ms;

            A.translate( nx * corr * wA,  ny * corr * wA);
            B.translate(-nx * corr * wB, -ny * corr * wB);
        }
    }
}

return { resolveFishCollisions };
}
