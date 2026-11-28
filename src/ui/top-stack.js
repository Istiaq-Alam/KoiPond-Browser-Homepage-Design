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
 * The whole block now sits in the open water below the top edge — roughly a
 * fifth of the viewport down — rather than hugging the top. The recent-sites
 * row adds height under the dock, so the extra room is reserved here. On narrow and
 * square-ish viewports it is pushed further down only if the clock needs the
 * room:
 *   top = max(24.5% of the height,
 *             marginY + the time/gap/date block + a small gap)
 * The date line scales with the short edge, so the clearance term is
 *   marginY (10.5% of the height) + (0.075 × short edge × 1.69) + 10px.
 * The 14/9 aspect threshold is the measured point where a 620px bar stops
 * reaching the clock's left edge.
 */
const CSS = `
#koi-top-stack {
    /* The column's gap is a variable so children can compensate against it and
       expose an exact spacing of their own (the shortcuts dock does this). */
    --koi-stack-gap: clamp(10px, 1.6vh, 16px);
    /* Where the whole block (greeting + search + shortcuts) starts vertically.
       Keep it as one value so the three stay together; the usual column gap
       (with the shortcuts dock's own compensation) handles the spaces inside. */
    --koi-stack-top: clamp(72px, 21vh, 400px);
    position: fixed;
    top: var(--koi-stack-top);
    left: 50%;
    transform: translateX(-50%);
    z-index: 12;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--koi-stack-gap);
    width: min(620px, 52vw);
    box-sizing: border-box;
    pointer-events: none;   /* the column itself must not eat pond clicks */
}
#koi-top-stack > * { pointer-events: auto; }

/* Below the clock: phones, small/medium windows, and square-ish or portrait
   windows where a centred bar would reach under the clock's date line. */
@media (max-width: 1100px), (min-width: 721px) and (max-aspect-ratio: 14 / 9) {
    #koi-top-stack {
        --koi-stack-gap: 8px;
        /* Follow the same ~quarter-height placement, but never start higher
           than the point that clears the clock on narrow/square windows. */
        --koi-stack-top: max(clamp(72px, 21vh, 400px),
                              calc(10.5vh + 12.7vmin + 10px));
        top: var(--koi-stack-top);
        gap: var(--koi-stack-gap);
        width: min(620px, calc(100vw - 24px));
    }
}
@media (max-width: 380px) {
    #koi-top-stack { width: calc(100vw - 16px); }
}
/* Short, wide windows tighten the internal gaps to keep the block compact. */
@media (max-height: 560px) and (min-width: 1101px) {
    #koi-top-stack { --koi-stack-gap: 8px; gap: var(--koi-stack-gap); }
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
