// Shape utilities — creature collision geometry lives here (second refactor, 2026-09-26).
// A creature instance only supplies a `collision` descriptor; interpreting it
// (which spine segments to use, where the circles are) is centralised here.

/**
 * The four capsule end points [ax, ay, bx, by] (spine segment 0 → segment
 * collision.end).
 * Not a capsule, or the matching spine nodes are missing → null (callers skip it;
 * do not throw here).
 */
export function capsuleEnds(c) {
    const col = c && c.collision;
    if (!col || col.shape !== 'capsule') return null;
    const S = c.segments;
    const end = col.end;
    if (!Array.isArray(S) || !S[0] || !S[end]) return null;
    return [S[0].x, S[0].y, S[end].x, S[end].y];
}

/** Body centre (spine midpoint when there is a spine, otherwise x/y) — used as the fallback
 *  separation direction when two bodies coincide exactly */
export function bodyCenter(c) {
    const e = capsuleEnds(c);
    if (e) return [(e[0] + e[2]) * 0.5, (e[1] + e[3]) * 0.5];
    return [c.x, c.y];
}
