/**
 * The top-centre column: greeting heading on top, search bar underneath.
 *
 * Why one container instead of positioning each element on its own:
 *   the heading and the bar have to stay a fixed distance apart, and the gap
 *   between them changes with the screen height. Two independent `top` values
 *   drift apart as soon as either one is tuned. One flex column owns the
 *   position, and each child only owns its own height.
 *
 * ── Staying clear of the clock ──
 * The pond clock is drawn **on the canvas** at the top-right. Its date line
 * scales with the *short edge* (clock.dateSize), so the clock is only ~20% of
 * the width on a wide window but ~32% on a square-ish one — which is exactly
 * where the centred bar would run underneath it.
 *
 * So on narrow and square-ish viewports the column starts below the clock:
 *   top = marginY (10.5% of the height) + the time/gap/date block
 *         (0.075 × the short edge × 1.69) + a small gap.
 * Wide windows (the normal desktop case) keep the column at the top, because
 * the clock is then far enough to the right. The 14/9 aspect threshold is the
 * measured point where a 620px bar stops reaching the clock's left edge.
 */
const CSS = `
#koi-top-stack {
    position: fixed;
    top: clamp(12px, 3.6vh, 34px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 12;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(10px, 1.6vh, 16px);
    width: min(620px, 52vw);
    box-sizing: border-box;
    pointer-events: none;   /* the column itself must not eat pond clicks */
}
#koi-top-stack > * { pointer-events: auto; }

/* Below the clock: phones, small/medium windows, and square-ish or portrait
   windows where a centred bar would reach under the clock's date line. */
@media (max-width: 1100px), (min-width: 721px) and (max-aspect-ratio: 14 / 9) {
    #koi-top-stack {
        top: calc(10.5vh + 12.7vmin + 10px);
        gap: 8px;
        width: min(620px, calc(100vw - 24px));
    }
}
@media (max-width: 380px) {
    #koi-top-stack { width: calc(100vw - 16px); }
}
/* Short, wide windows keep the top placement, so the column starts higher. */
@media (max-height: 560px) and (min-width: 1101px) {
    #koi-top-stack { top: 8px; gap: 8px; }
}
`;

export function ensureTopStack() {
    if (typeof document === 'undefined') return null;
    const existing = document.getElementById('koi-top-stack');
    if (existing) return existing;
    const style = document.createElement('style');
    style.id = 'koi-top-stack-style';
    style.textContent = CSS;
    document.head.appendChild(style);
    const stack = document.createElement('div');
    stack.id = 'koi-top-stack';
    document.body.appendChild(stack);
    return stack;
}

/** Remove the container once both the greeting and the bar are gone. */
export function releaseTopStack() {
    if (typeof document === 'undefined') return;
    const stack = document.getElementById('koi-top-stack');
    if (stack && stack.children.length === 0) stack.remove();
    const style = document.getElementById('koi-top-stack-style');
    if (style && !document.getElementById('koi-top-stack')) style.remove();
}
