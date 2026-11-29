/**
 * First-run welcome — the one-time "what should we call you?" modal.
 *
 * ── Why it exists ──
 * A web page cannot read the desktop user's name (the browser never exposes it),
 * so the greeting used to be bare ("Good morning") unless someone found the gear
 * and typed a name into the panel. Asking once, at the first visit, is the only
 * moment where asking is welcome; afterwards the name is just a saved setting.
 *
 * ── When it shows ──
 *   · no `onboarded` flag in localStorage,
 *   · no name already saved (a host property or an older session may have one),
 *   · no desktop host: over a Wallpaper Engine / Lively desktop the page *is* the
 *     background, and a modal drawn over the user's icons would be a bug, not a
 *     welcome (platform/properties.js sets __koiHosted).
 * Dismissing without a name still sets the flag, so it never nags twice; the gear
 * panel keeps the same field, and "Reset to defaults" clears the flag with the
 * rest of the settings, which is a deliberate way to see this screen again.
 *
 * ── Only a deliberate dismissal counts ──
 * The overlay is in the DOM (invisible) while the pond paints, so it used to eat
 * the first click of the session — the one that focuses a fresh new tab — and
 * treat it as "skip", retiring onboarding before the card was ever visible. It
 * now stays click-through until it has faded in, and a click on the backdrop is
 * ignored for a short grace period and only counts if it is a still press that
 * starts and ends on the backdrop. Escape and "Just the pond" stay immediate:
 * those are things someone does on purpose.
 *
 * ── The look ──
 * The search bar's glass, but a deeper pour: same layered gradient, inset
 * highlight and saturate, darkened enough that small text keeps its contrast
 * over bright noon water. The header is a badge rather than a line of tinted
 * 11px caps floating on the glass, which is what used to wash out.
 *
 * ── The transition ──
 * Opening: the card drops from above the centre line into place and its contents
 * follow a few frames behind, so it arrives instead of appearing.
 * Submitting does not just hide the modal. The card lifts and fades while the
 * scrim it sits on retracts as a circle (clip-path) from the centre outwards,
 * with a single thin ripple ring running ahead of it — the blur leaves the pond
 * like a drop of water clearing, and the greeting fades up underneath already
 * carrying the name. Under prefers-reduced-motion all of it collapses to a plain
 * cross-fade.
 */
import { readSettings, writeSettings } from '../storage/settings-store.js';

/* Bumped from 'onboarded': the old key could be written by an accidental click on
 * an invisible overlay, which left people who never saw this card with no way to
 * get it back short of resetting every setting. A new key gives those installs
 * one clean welcome and then never asks again. */
const ONBOARDED_KEY = 'onboarded-v2';
const MAX_NAME = 24;
const CARD_HOLD_MS = 260;    // card fade before the scrim starts retracting
const REVEAL_MS = 1000;      // must outlast the clip-path + ring animations
const BACKDROP_GRACE_MS = 600;   // ignore backdrop clicks this soon after it appears

const CSS = `
#koi-welcome {
    position: fixed;
    inset: 0;
    z-index: 60;                 /* above the gear (20) and the top stack (12) */
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    box-sizing: border-box;
    background: radial-gradient(120% 120% at 50% 0%, rgba(9,38,38,0.30), rgba(3,14,15,0.60) 72%);
    -webkit-backdrop-filter: blur(9px) saturate(115%);
    backdrop-filter: blur(9px) saturate(115%);
    opacity: 0;
    transition: opacity 0.3s ease;
    /* Click-through until it is actually visible: the first click of a session
     * belongs to the page that was just opened, not to an unseen dialog. */
    pointer-events: none;
}
#koi-welcome.in { opacity: 1; pointer-events: auto; }
#koi-welcome.revealing {
    opacity: 1;
    pointer-events: none;
    animation: koi-welcome-retract 0.95s cubic-bezier(0.33, 0.66, 0.24, 1) forwards;
}
#koi-welcome.leaving { pointer-events: none; }
/* The ring runs just ahead of the edge, like a ripple leaving a drop. */
#koi-welcome.revealing::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 46%;
    width: 14vmin;
    height: 14vmin;
    border-radius: 50%;
    border: 2px solid rgba(230, 245, 240, 0.42);
    transform: translate(-50%, -50%);
    pointer-events: none;
    animation: koi-welcome-ring 1.05s ease-out forwards;
}
@keyframes koi-welcome-retract {
    from { clip-path: circle(150% at 50% 46%); }
    to { clip-path: circle(0% at 50% 46%); }
}
@keyframes koi-welcome-ring {
    from { width: 12vmin; height: 12vmin; opacity: 0.5; border-width: 2px; }
    to { width: 220vmax; height: 220vmax; opacity: 0; border-width: 1px; }
}

#koi-welcome-card {
    position: relative;
    overflow: hidden;
    width: min(408px, 100%);
    max-width: 100%;
    box-sizing: border-box;
    padding: 28px 26px 22px;
    border: 1px solid rgba(255, 255, 255, 0.30);
    border-radius: 28px;
    /* Deeper than the search bar's glass on purpose: the card floats over water
     * that can be bright at noon, and sheer glass let the header sink into it.
     * The light still comes from the top-left, so it reads as the same material. */
    background:
        radial-gradient(120% 140% at 12% -30%, rgba(255,255,255,0.20), rgba(255,255,255,0) 54%),
        linear-gradient(168deg, rgba(30, 80, 73, 0.76), rgba(11, 40, 39, 0.86) 58%, rgba(6, 24, 25, 0.90));
    box-shadow:
        0 30px 70px rgba(0, 14, 15, 0.50),
        0 4px 14px rgba(0, 14, 15, 0.26),
        0 0 0 1px rgba(255, 255, 255, 0.06),
        inset 0 1px 0 rgba(255, 255, 255, 0.36),
        inset 0 -1px 0 rgba(0, 0, 0, 0.26),
        inset 0 34px 64px -44px rgba(255, 255, 255, 0.22);
    -webkit-backdrop-filter: blur(16px) saturate(132%);
    backdrop-filter: blur(16px) saturate(132%);
    color: var(--koi-ink, #f1efdf);
    font: 15px/1.5 var(--koi-font, system-ui, sans-serif);
    text-align: left;
    /* Entrance: the card drops in from above the centre line and settles, the
     * way something lowered into water finds its level. It starts partly
     * transparent and slightly small so the drop reads as depth, not a slide. */
    opacity: 0;
    transform: translateY(-34px) scale(0.972);
    /* Fast off the mark, then a short settle: the card should land, not float. */
    transition:
        opacity 0.26s ease,
        transform 0.46s cubic-bezier(0.2, 0.92, 0.24, 1);
    will-change: transform, opacity;
}

/* Caustics: the bright mesh light makes on a pond floor, drifting slowly across
 * the glass. Two ring layers at different scales run against each other, so the
 * pattern never repeats in step, and the whole thing is screen-blended at low
 * opacity — it should be felt more than seen. The layer is oversized and clipped
 * by the card's rounded box, so no edge of it ever shows. */
#koi-welcome-card::before {
    content: '';
    position: absolute;
    inset: -55%;
    z-index: 0;
    pointer-events: none;
    background:
        repeating-radial-gradient(circle at 34% 30%, rgba(232, 255, 248, 0.22) 0 1px, rgba(232, 255, 248, 0) 1px 9px),
        repeating-radial-gradient(circle at 70% 68%, rgba(255, 255, 255, 0.16) 0 1.5px, rgba(255, 255, 255, 0) 1.5px 13px),
        repeating-radial-gradient(circle at 52% 48%, rgba(198, 246, 240, 0.14) 0 2px, rgba(198, 246, 240, 0) 2px 19px);
    background-size: 124px 98px, 168px 142px, 238px 196px;
    mix-blend-mode: screen;
    /* Faint: over a deep card the caustics are texture, not a wash over the
     * header. Screen-blending them at full strength was half the blur. */
    opacity: 0.26;
    filter: blur(0.4px);
    animation: koi-welcome-caustic 22s ease-in-out infinite;
    will-change: transform;
}
@keyframes koi-welcome-caustic {
    0%   { transform: translate3d(-3%, -2%, 0) rotate(0deg) scale(1.04); }
    50%  { transform: translate3d(2.5%, 3%, 0) rotate(4deg) scale(1.1); }
    100% { transform: translate3d(-3%, -2%, 0) rotate(0deg) scale(1.04); }
}
#koi-welcome.in #koi-welcome-card { opacity: 1; transform: none; }
#koi-welcome.leaving #koi-welcome-card {
    opacity: 0;
    transform: translateY(-10px) scale(1.03);
    transition: opacity 0.26s ease, transform 0.32s ease;
}

/* The contents follow the card by a few frames, so the drop has an inside too. */
#koi-welcome .eyebrow,
#koi-welcome h2,
#koi-welcome .sub,
#koi-welcome-input,
#koi-welcome .actions {
    position: relative;
    z-index: 1;                  /* above the caustic layer */
    opacity: 0;
    transform: translateY(-6px);
    transition: opacity 0.28s ease, transform 0.34s cubic-bezier(0.2, 0.92, 0.24, 1);
}
#koi-welcome.in .eyebrow { opacity: 1; transform: none; transition-delay: 0.02s; }
#koi-welcome.in h2 { opacity: 1; transform: none; transition-delay: 0.05s; }
#koi-welcome.in .sub { opacity: 1; transform: none; transition-delay: 0.08s; }
#koi-welcome.in #koi-welcome-input { opacity: 1; transform: none; transition-delay: 0.11s; }
#koi-welcome.in .actions { opacity: 1; transform: none; transition-delay: 0.14s; }
#koi-welcome.leaving .eyebrow,
#koi-welcome.leaving h2,
#koi-welcome.leaving .sub,
#koi-welcome.leaving #koi-welcome-input,
#koi-welcome.leaving .actions {
    opacity: 0;
    transition: opacity 0.2s ease;
}

#koi-welcome .eyebrow {
    /* A badge, not a floating line: its own darker chip gives the tinted caps a
     * floor to sit on, so they stay readable whatever the pond is doing behind. */
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 4px 11px 4px 9px;
    border: 1px solid rgba(255, 255, 255, 0.20);
    border-radius: 999px;
    background: rgba(6, 26, 27, 0.46);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.15em;
    line-height: 1.5;
    text-transform: uppercase;
    color: #f4c4cd;
    white-space: nowrap;
}
#koi-welcome .eyebrow::before {
    content: '';
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--koi-accent, #d88796);
    box-shadow: 0 0 8px rgba(216, 135, 150, 0.75);
}
#koi-welcome h2 {
    margin: 14px 0 0;
    font-size: 23px;
    line-height: 1.24;
    font-weight: 600;
    letter-spacing: -0.005em;
    color: #f9fbf6;
    text-shadow: 0 1px 2px rgba(0, 12, 13, 0.38), 0 10px 26px rgba(0, 12, 13, 0.35);
}
#koi-welcome .sub {
    margin: 9px 0 20px;
    font-size: 13.5px;
    line-height: 1.5;
    color: rgba(226, 238, 230, 0.84);
}

#koi-welcome-input {
    width: 100%;
    height: 48px;
    box-sizing: border-box;
    padding: 0 16px;
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: 24px;
    background: linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0.04));
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.30),
        inset 0 -1px 0 rgba(0, 0, 0, 0.14);
    color: #f7fbf7;
    font: inherit;
    font-size: 16px;              /* 16px keeps iOS from zooming on focus */
    letter-spacing: 0.005em;
    outline: 0;
    color-scheme: dark;
    transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
}
#koi-welcome-input::placeholder { color: rgba(228, 240, 232, 0.58); opacity: 1; }
#koi-welcome-input:focus {
    border-color: rgba(231, 238, 220, 0.58);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.40),
        inset 0 -1px 0 rgba(0, 0, 0, 0.16),
        0 0 0 3px rgba(216, 135, 150, 0.14);
}

#koi-welcome .actions { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }
#koi-welcome-enter {
    height: 46px;
    border-radius: 23px;
    border: 1px solid rgba(232, 168, 180, 0.62);
    background: linear-gradient(180deg, rgba(233, 160, 173, 0.94), rgba(203, 124, 140, 0.90));
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.50),
        inset 0 -1px 0 rgba(60, 24, 34, 0.18),
        0 8px 22px rgba(0, 14, 15, 0.30);
    color: var(--koi-accent-ink, #34252b);
    font: inherit;
    font-weight: 600;
    letter-spacing: 0.01em;
    cursor: pointer;
    transition: filter 0.18s ease, transform 0.12s ease;
}
#koi-welcome-enter:hover { filter: brightness(1.07); }
#koi-welcome-enter:active { transform: scale(0.985); }
#koi-welcome-skip {
    align-self: center;
    padding: 6px 12px;
    border: 0;
    border-radius: 16px;
    background: transparent;
    color: rgba(230, 242, 234, 0.72);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: color 0.18s ease, background 0.18s ease;
}
#koi-welcome-skip:hover { color: #f7fbf7; background: rgba(255, 255, 255, 0.08); }
#koi-welcome button:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}

/* An empty name is not an error worth scolding — one small nudge, then it settles. */
#koi-welcome-card.nudge { animation: koi-welcome-nudge 0.32s ease; }
@keyframes koi-welcome-nudge {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-4px); }
    60% { transform: translateX(3px); }
    85% { transform: translateX(-2px); }
}

@media (max-height: 460px) {
    #koi-welcome-card { padding: 20px 20px 16px; border-radius: 22px; }
    #koi-welcome h2 { font-size: 19px; }
    #koi-welcome .sub { margin-bottom: 12px; }
}

@media (prefers-reduced-motion: reduce) {
    #koi-welcome, #koi-welcome-card { transition: opacity 0.18s linear; }
    #koi-welcome-card { transform: none; }
    #koi-welcome .eyebrow,
    #koi-welcome h2,
    #koi-welcome .sub,
    #koi-welcome-input,
    #koi-welcome .actions { transform: none; transition: opacity 0.18s linear; transition-delay: 0s !important; }
    #koi-welcome.revealing { animation: none; opacity: 0; transition: opacity 0.3s linear; }
    #koi-welcome.revealing::after { display: none; }
    #koi-welcome-card::before { animation: none; opacity: 0.35; }
    #koi-welcome-card.nudge { animation: none; }
}
`;

/** A name is display text, so the only job here is to keep it short and clean. */
function sanitize(raw) {
    return String(raw == null ? '' : raw)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_NAME);
}

export function createFirstRun({ config }) {
    if (typeof document === 'undefined') return () => {};
    if (window.__koiFirstRun) return window.__koiFirstRun.dispose;
    // Opened explicitly for the customizer (?settings=1): do not cover the panel
    // with the welcome dialog. A normal new tab still asks once.
    try {
        if (new URLSearchParams(location.search).get('settings') === '1') return () => {};
    } catch (e) { /* host without URLSearchParams */ }
    // Over a desktop wallpaper (Wallpaper Engine / Lively) this page is the
    // background itself; a modal on top of the user's desktop would be a bug.
    if (window.__koiHosted) return () => {};

    const saved = readSettings();
    const existingName = typeof config.userName === 'string' ? config.userName.trim() : '';
    if (saved[ONBOARDED_KEY] === true || existingName) return () => {};

    const reduceMotion = window.matchMedia
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const style = document.createElement('style');
    style.id = 'koi-welcome-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    const scrim = document.createElement('div');
    scrim.id = 'koi-welcome';
    scrim.setAttribute('role', 'dialog');
    scrim.setAttribute('aria-modal', 'true');
    scrim.setAttribute('aria-labelledby', 'koi-welcome-title');
    scrim.setAttribute('aria-describedby', 'koi-welcome-sub');

    const card = document.createElement('form');
    card.id = 'koi-welcome-card';
    card.setAttribute('novalidate', '');
    card.innerHTML =
        '<span class="eyebrow">Welcome to the pond</span>' +
        '<h2 id="koi-welcome-title">What should we call you?</h2>' +
        '<p class="sub" id="koi-welcome-sub">The koi will greet you by name. You can change it later in settings.</p>' +
        '<input id="koi-welcome-input" type="text" name="name" placeholder="Your name" ' +
            'aria-label="Your name" autocomplete="nickname" autocapitalize="words" ' +
            'spellcheck="false" enterkeyhint="go" maxlength="' + MAX_NAME + '">' +
        '<div class="actions">' +
            '<button type="submit" id="koi-welcome-enter">Enter the pond</button>' +
            '<button type="button" id="koi-welcome-skip">Just the pond</button>' +
        '</div>' +
        '<p class="sr-only" id="koi-welcome-live" role="status" aria-live="polite"></p>';

    scrim.appendChild(card);
    document.body.appendChild(scrim);

    const input = card.querySelector('#koi-welcome-input');
    const enter = card.querySelector('#koi-welcome-enter');
    const skip = card.querySelector('#koi-welcome-skip');
    const live = card.querySelector('#koi-welcome-live');
    const previousFocus = document.activeElement;
    let done = false;
    let nudgeTimer = null;

    /* One path for both buttons: the saved value, the live config, and every other
     * in-page listener (the greeting) update through the same entry point the gear
     * panel and the WE/Lively host use, so the two can never disagree. */
    function save(name) {
        writeSettings({ userName: name, [ONBOARDED_KEY]: true });
        config.userName = name;
        if (window.wallpaperPropertyListener) {
            window.wallpaperPropertyListener.applyUserProperties({ userName: { value: name } });
        }
    }

    /* The greeting arrives with the name instead of already sitting there behind
     * the glass: invisible while the scrim retracts, then it fades up with the
     * pond. Reduced motion gets the same result without the movement. */
    function settleGreeting() {
        const greeting = document.getElementById('koi-greeting');
        if (!greeting) return;
        if (reduceMotion) return;
        const lift = 10;
        greeting.style.transition = 'none';
        greeting.style.opacity = '0';
        greeting.style.transform = 'translateY(' + lift + 'px)';
        window.requestAnimationFrame(() => {
            greeting.style.transition = 'opacity 0.85s ease 0.12s, transform 0.95s cubic-bezier(0.2, 0.8, 0.25, 1) 0.12s';
            greeting.style.opacity = '1';
            greeting.style.transform = 'translateY(0)';
            window.setTimeout(() => {
                greeting.style.transition = '';
                greeting.style.opacity = '';
                greeting.style.transform = '';
            }, 1200);
        });
    }

    function finish(name) {
        if (done) return;
        done = true;
        save(name);

        card.classList.add('leaving');
        scrim.classList.add('leaving');

        const start = reduceMotion ? 80 : CARD_HOLD_MS;
        window.setTimeout(() => {
            scrim.classList.add('revealing');
            settleGreeting();
            window.setTimeout(remove, reduceMotion ? 380 : REVEAL_MS);
        }, start);
    }

    function remove() {
        scrim.remove();
        style.remove();
        delete window.__koiFirstRun;
        if (previousFocus && typeof previousFocus.focus === 'function') {
            try { previousFocus.focus({ preventScroll: true }); } catch (e) { /* element is gone */ }
        }
    }

    function nudge() {
        live.textContent = 'Type a name, or choose Just the pond.';
        card.classList.remove('nudge');
        void card.offsetWidth;              // restart the animation
        card.classList.add('nudge');
        window.clearTimeout(nudgeTimer);
        nudgeTimer = window.setTimeout(() => card.classList.remove('nudge'), 360);
        input.focus();
    }

    card.addEventListener('submit', event => {
        event.preventDefault();
        const name = sanitize(input.value);
        // Nothing typed: a nudge, not a refusal — the skip button is right there.
        if (!name) { nudge(); return; }
        finish(name);
    });
    // Skips and dismissals save no name at all: the button promises "Just the
    // pond", so whatever happens to be typed must not slip into the greeting.
    skip.addEventListener('click', () => finish(''));

    /* Backdrop click closes it (the scrim is the overlay itself, never the card),
     * but only when the click means it: not during the grace window, and not if
     * the press dragged (that is a text selection or a stray gesture). */
    let openedAt = 0;
    let press = null;
    scrim.addEventListener('pointerdown', event => {
        if (event.target !== scrim) { press = null; return; }
        press = performance.now() - openedAt < BACKDROP_GRACE_MS
            ? null
            : { x: event.clientX, y: event.clientY };
    });
    scrim.addEventListener('pointerup', event => {
        const start = press;
        press = null;
        if (!start || event.target !== scrim) return;
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
        finish('');
    });
    scrim.addEventListener('pointercancel', () => { press = null; });

    // Keep Tab inside the dialog while it is open, and let Escape skip.
    scrim.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); finish(''); return; }
        if (event.key !== 'Tab') return;
        const focusable = [input, enter, skip].filter(el => el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault(); first.focus();
        }
    });

    // Wait for a painted pond: the glass has to have something to blur, otherwise
    // the first visit opens on deep water with a plain frosted box on top.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        scrim.classList.add('in');
        openedAt = performance.now();
        window.setTimeout(() => {
            try { input.focus({ preventScroll: true }); } catch (e) { /* not focusable yet */ }
        }, reduceMotion ? 40 : 240);
    }));

    function dispose() {
        window.clearTimeout(nudgeTimer);
        scrim.remove();
        style.remove();
        delete window.__koiFirstRun;
    }

    window.__koiFirstRun = {
        get open() { return document.getElementById('koi-welcome') !== null; },
        finish,
        dispose
    };
    return dispose;
}
