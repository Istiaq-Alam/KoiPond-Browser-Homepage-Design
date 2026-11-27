/* Solo-fish share — **module scope** (not a constant inside the factory) so types.js can
 * import it directly, keeping "the solo share" defined in exactly one place (the
 * factory return value has a field of the same name for behavior/koi-fish).
 * 0.25 → 0.40 (2026-09-27, user feedback: "the fish basically stay in fixed
 * places"): school members only follow the school's trail, while the real
 * whole-pond roamers are the solo fish (they have their own "cruise bias with
 * memory"), so their share was raised. */
export const SOLO_RATIO = 0.40;

export function createSchools({ viewport, config }) {
const TRAIL_STEP = 7;
const TRAIL_MAX = 1250;
const QUEUE_LEN = 900;
const SCHOOL_COUNT  = 3;

const SCHOOL_HOMES = [[0.20, 0.31], [0.80, 0.31], [0.50, 0.70]];

/* NOTE: slow home drift (2026-09-27, option A chosen by the user)
 *
 * Problem: the three schools' homes were fixed, and the "avoid edges" branch
 * turns **toward home** instead of following the wall. Measured (80 fish / 150s /
 * 1280×800): school 0's centroid stayed within 15px of home, its activity radius
 * was only 14% of the pond width, and a single fish covered just 29% of the grid
 * in its lifetime; 97% of the pond's coverage came from the 24% solo fish. The
 * result looked like "the fish are always in the same places".
 *
 * Fix: let each home slowly orbit the pond centre (in normalised coordinates, so
 * it is an elliptical path on screen). The "three schools, three areas"
 * composition is preserved, while the whole pond is visited within a few
 * minutes. Rate: one full turn in about 15 minutes (≈0.4°/s) — faster looks like
 * marching, slower is imperceptible; the three schools have slightly different
 * rates (1.0/1.15/0.85), so their relative positions evolve instead of staying a
 * frozen composition.
 *
 * Math.random is deliberately avoided: drift must be reproducible (so before/after
 * measurements can be compared), and the fingerprint tool only covers fish
 * construction maths, which must not be disturbed by cruising parameters.
 */
const HOME_DRIFT_RATE = (Math.PI * 2) / 900;   // rad/s: one full turn in 15 minutes
const HOME_DRIFT_MUL  = [1.0, 1.15, 0.85];     // Rotation-rate multiplier per school

/** Live home: rotate the fixed home offset around the pond centre by homePhase. */
function liveHome(s) {
    const p = s.homePhase || 0;
    const c = Math.cos(p), sn = Math.sin(p);
    const ox = s.homeX - 0.5, oy = s.homeY - 0.5;
    return {
        x: (0.5 + ox * c - oy * sn) * viewport.width,
        y: (0.5 + ox * sn + oy * c) * viewport.height
    };
}

const SCHOOL_PERCEIVE_K   = 0.9;    // Perception radius = (own length + other length) * K
const SCHOOL_PERCEIVE_MIN = 70;     // Lower bound, so even small fish can see nearby schoolmates
const SEP_W     = 1.8;              // The three weights from murmur's tight-schooling-fish demo
const ALIGN_W   = 1.4;
const COH_W     = 1.6;
const MAX_STEER = 1.4;              // Overall cap (murmur uses maxForce 0.15, converted to this project's force scale)

// (Formation following replaced the "school-centre anchor"; the three LEADER_* constants are no longer needed)
// (Formation following replaced the "follow distance" approach; these two constants are no longer needed)
const schools = [];
let schoolAssignCounter = 0;   // Rotate school assignment to avoid random splits like 25/15/21
function buildSchools() {
    schools.length = 0;
    for (let i = 0; i < SCHOOL_COUNT; i++) {
        // Start evenly around the pond centre in three directions, heading along the
        // tangent → three schools are already going their own way at startup.
        const h = SCHOOL_HOMES[i % SCHOOL_HOMES.length];
        schools.push({
            homeX: h[0], homeY: h[1],
            x: viewport.width * h[0], y: viewport.height * h[1],
            heading: Math.random() * Math.PI * 2,

            formHeading: 0,
            // Facing a wall, both tangents are equivalent; a fixed side per school
            // decides the direction, otherwise it jitters randomly.
            side: Math.random() < 0.5 ? 1 : -1,

            speed: 0.24 + Math.random() * 0.13,
            turnBias: 0,
            biasTimer: 2 + Math.random() * 3,

            homePhase: 0,                                        // Drift phase (radians)
            homeDriftMul: HOME_DRIFT_MUL[i % HOME_DRIFT_MUL.length]
        });
        const s0 = schools[schools.length - 1];

        s0.formHeading = s0.heading;
        s0.trail = [{ x: s0.x, y: s0.y, a: 0 }];   // Path history (the basis of the follow queue)
        s0.arc = 0;
        s0.arcLive = 0;
        s0.curSpeed = s0.speed;
    }
}

const EDGE_MARGIN = 178;
function edgeUrgency(px, py) {
    const d = Math.min(px, py, viewport.width - px, viewport.height - py);
    if (d >= EDGE_MARGIN) return 0;
    return Math.min(1, (EDGE_MARGIN - d) / EDGE_MARGIN);
}

function edgeNormal(x, y) {
    const dl = x, dr = viewport.width - x, dt2 = y, db = viewport.height - y;
    const m = Math.min(dl, dr, dt2, db);
    if (m > EDGE_MARGIN * 1.5) return null;
    if (m === dl) return { x: 1, y: 0 };
    if (m === dr) return { x: -1, y: 0 };
    if (m === dt2) return { x: 0, y: 1 };
    return { x: 0, y: -1 };
}

function trailPoint(s, back) {
    const T = s.trail;
    const n = T ? T.length : 0;
    if (n < 2) return null;
    const want = (s.arcLive !== undefined ? s.arcLive : s.arc) - back;
    if (want <= T[0].a) {
        const dx = T[1].x - T[0].x, dy = T[1].y - T[0].y;
        const m = Math.hypot(dx, dy) || 1;
        return { x: T[0].x, y: T[0].y, tx: dx / m, ty: dy / m, ok: false };
    }
    for (let i = n - 1; i > 0; i--) {
        if (T[i - 1].a <= want && want <= T[i].a) {
            const seg = Math.max(1e-6, T[i].a - T[i - 1].a);
            const t = (want - T[i - 1].a) / seg;
            const dx = T[i].x - T[i - 1].x, dy = T[i].y - T[i - 1].y;
            const m = Math.hypot(dx, dy) || 1;
            return { x: T[i - 1].x + dx * t, y: T[i - 1].y + dy * t,
                     tx: dx / m, ty: dy / m, ok: true };
        }
    }
    return null;
}

function updateSchools(dt) {
    const dtMult = dt * 60;
    for (let i = 0; i < schools.length; i++) {
        const s = schools[i];
        // Homes orbit slowly (see the HOME_DRIFT_* notes at the top of the file)
        s.homePhase = (s.homePhase || 0) + HOME_DRIFT_RATE * s.homeDriftMul * dt;
        // Cruise bias with memory: makes the leader swim arcs instead of straight lines
        s.biasTimer -= dt;
        if (s.biasTimer <= 0) {

            s.turnBias = (Math.random() - 0.5) * 0.0012;
            s.biasTimer = 4 + Math.random() * 7;
        }

        const look = 240 + s.speed * 140;
        const px = s.x + Math.cos(s.heading) * look;
        const py = s.y + Math.sin(s.heading) * look;
        let turn = s.turnBias;
        let turnLimit = 0.012;                      // Normal cruising: conservative, follow an arc
        const urgent = edgeUrgency(px, py);

        if (urgent <= 0 && s.escapeLock) { s.escapeLock = false; s.side = -s.side; }
        if (urgent > 0) {
            s.escapeLock = true;
            const n = edgeNormal(s.x, s.y);
            if (n) {

                const h = liveHome(s);
                const toH = Math.atan2(h.y - s.y, h.x - s.x);
                const want = toH + s.side * 0.85;
                const delta = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
                turn += delta * (0.75 + urgent * 0.85);
                // Only allow faster turning while avoiding an edge, otherwise it turns too twitchily
                turnLimit = 0.012 + urgent * 0.046;
            }
        }

        s.heading += Math.max(-turnLimit, Math.min(turnLimit, turn));
        // Smoothly followed formation heading: when the leader turns sharply the
        // school follows its path, not its instantaneous heading.
        s.formHeading += Math.atan2(Math.sin(s.heading - s.formHeading), Math.cos(s.heading - s.formHeading)) * Math.min(1, dt * 1.25);

        s.surgePhase = (s.surgePhase || 0) + dt * 0.45;
        const surge = 0.84 + 0.30 * (0.5 + 0.5 * Math.sin(s.surgePhase));
        s.x += Math.cos(s.heading) * s.speed * surge * dtMult;
        s.y += Math.sin(s.heading) * s.speed * surge * dtMult;
        s.curSpeed = s.speed * surge;      // The leader's **actual** speed, used as feed-forward by school members
        // Record path history: sample by arc length and drop points that are too old
        if (!s.trail) { s.trail = [{ x: s.x, y: s.y, a: 0 }]; s.arc = 0; }

        let tail = s.trail[s.trail.length - 1];
        let mv = Math.hypot(s.x - tail.x, s.y - tail.y);
        s.arcLive = tail.a + mv;
        if (mv >= TRAIL_STEP) {
            s.arc += mv;
            s.trail.push({ x: s.x, y: s.y, a: s.arc });
            while (s.trail.length > 2 && s.arc - s.trail[0].a > TRAIL_MAX) s.trail.shift();
            s.arcLive = s.arc;
        }
        s.x = Math.max(20, Math.min(viewport.width  - 20, s.x));
        s.y = Math.max(20, Math.min(viewport.height - 20, s.y));
    }
}

return { schools, buildSchools, updateSchools, trailPoint, QUEUE_LEN, SOLO_RATIO, SCHOOL_COUNT, SCHOOL_PERCEIVE_K, SCHOOL_PERCEIVE_MIN, SEP_W, ALIGN_W, COH_W, MAX_STEER, nextSchool: () => schoolAssignCounter++ % SCHOOL_COUNT };
}
