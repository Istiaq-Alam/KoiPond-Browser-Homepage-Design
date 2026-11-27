import { THEME } from '../shared/legacy-assets.js';
import { onSettingsChange } from '../storage/settings-store.js';
import { ensureTopStack, releaseTopStack } from './top-stack.js';

/**
 * "Good morning, <name>" — the heading that sits above the search bar.
 *
 * ── Where the name comes from ──
 * A web page cannot read the desktop's user name (the browser never exposes it),
 * so the name is a saved setting (`userName`), edited in the gear panel. With no
 * name saved the greeting still reads naturally: "Good morning".
 *
 * ── The phrases ──
 * Grouped by the part of the day, so the words always agree with the clock in
 * the pond: no "Good night" at 09:00. One phrase is picked at random per visit,
 * and a new one is picked when the part of the day changes (and every few
 * minutes) so the page does not say the same thing forever. The same phrase is
 * never repeated twice in a row.
 *
 * ── Styling ──
 * Deliberately the clock's design, not the UI panel's: same font, weight,
 * colour, light-direction shadow **and** the pale cyan reflection the clock
 * draws just behind its glyphs (clock.js), so the heading looks like it
 * belongs to the water rather than floating on top of it.
 *
 * ── Why a <p> and not the page's <h1> ──
 * index.html carries the document's single, static <h1> (visually hidden: the page
 * is canvas). "Good morning, <name>" is a greeting, not the page's topic, and it
 * changes every few minutes — an h1 that a search engine reads as "Sweet dreams,
 * Spyder" is worse than none. It only looks like a heading.
 *
 * ── Two lines ──
 * Long phrases ("The pond is quiet tonight, <name>") break onto a second line
 * instead of being cut off: the box is capped at ~24 characters, so short
 * greetings stay on one line and long ones split at the best word. A hard
 * two-line cap keeps an unusually long name from growing the heading further.
 */

const PHRASES = {
    morning: [
        'Good morning',
        'Rise and shine',
        'Morning, the koi are awake',
        'A fresh start'
    ],
    afternoon: [
        'Good afternoon',
        'How do you do',
        'Hello again',
        'Hope your day is going well'
    ],
    evening: [
        'Good evening',
        'Welcome home',
        'How was your day',
        'Time to slow down'
    ],
    night: [
        'Good night',
        'Still up',
        'Sweet dreams',
        'The pond is quiet tonight'
    ]
};

/* Evening and night are split where the pond's light is already dark, so the
 * wording matches what is on screen. Morning starts at 05:00 for the same
 * reason: dawn light, morning words. */
function bandOf(hour) {
    if (hour >= 5 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 17) return 'afternoon';
    if (hour >= 17 && hour < 21) return 'evening';
    return 'night';
}

const ROTATE_MS = 3 * 60 * 1000;   // a new phrase every few minutes, not every minute
const TICK_MS = 60 * 1000;

const CSS = `
#koi-greeting {
    margin: 0;
    max-width: 100%;
    font-weight: 600;
    font-size: clamp(17px, 4.2vmin, 40px);
    line-height: 1.18;
    letter-spacing: 0;          /* the clock does not track its glyphs */
    text-align: center;
    max-width: min(100%, 24ch);  /* long phrases break onto a second line */
    text-wrap: balance;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
}
@media (max-width: 720px) {
    #koi-greeting { font-size: clamp(15px, 5.2vmin, 24px); }
}
`;

export function createGreeting({ config }) {
    if (typeof document === 'undefined') return () => {};
    if (window.__koiGreeting) return window.__koiGreeting.dispose;

    const clock = THEME.clock || {};

    const style = document.createElement('style');
    style.id = 'koi-greeting-style';
    style.textContent = CSS;
    document.head.appendChild(style);

    const el = document.createElement('p');
    el.id = 'koi-greeting';
    // Read the clock's look rather than copying hex values, so a theme change
    // reaches both the heading and the clock at once.
    el.style.fontFamily = clock.font || '';
    el.style.color = clock.color || '';

    const stack = ensureTopStack() || document.body;
    stack.insertBefore(el, stack.firstChild);

    let name = typeof config.userName === 'string' ? config.userName.trim() : '';
    let band = '';
    let phrase = '';
    let lastRotate = 0;
    let ticking = null;

    const nowHour = () => {
        const d = new Date();
        return d.getHours() + d.getMinutes() / 60;
    };

    function pick(nextBand) {
        const list = PHRASES[nextBand] || PHRASES.morning;
        let choice = list[Math.floor(Math.random() * list.length)];
        // Avoid saying the same thing twice running when there is a choice.
        if (list.length > 1 && choice === phrase) {
            choice = list[(list.indexOf(choice) + 1) % list.length];
        }
        phrase = choice;
        lastRotate = Date.now();
    }

    /** The clock's shadow: same colour, blur and light direction, so both agree.
     *  The clock also paints a pale cyan copy of its glyphs a hair further along
     *  the light direction (clock.js `rf`); without it the heading reads as flat
     *  UI text sitting on the pond next to a clock that sits in it. */
    function applyShadow() {
        const short = Math.min(window.innerWidth, window.innerHeight);
        const dir = (THEME.light && THEME.light.dir) || [1, 1];
        const off = short * (clock.shadowOffset || 0);
        const blur = short * (clock.shadowBlur || 0);
        const rf = short * 0.0022;      // same reflection offset as clock.js
        const shift = v => (-v).toFixed(1) + 'px ';
        const dark = shift(dir[0] * off) + shift(dir[1] * off) +
            blur.toFixed(1) + 'px ' + (clock.shadow || 'rgba(8,34,36,') + (clock.shadowAlpha ?? 0.62) + ')';
        // First shadow paints on top, matching the canvas order (cyan, then the
        // blurred dark shadow, then the glyph itself).
        const reflection = shift(dir[0] * rf) + shift(dir[1] * rf) + '0 rgba(150,220,215,0.20)';
        el.style.textShadow = dark + ', ' + reflection;
    }

    function render(rotate) {
        const hour = nowHour();
        const nextBand = bandOf(hour);
        if (nextBand !== band) {
            band = nextBand;
            pick(band);
        } else if (rotate && Date.now() - lastRotate >= ROTATE_MS) {
            pick(band);
        }
        const text = name ? phrase + ', ' + name : phrase;
        if (el.textContent !== text) el.textContent = text;
        applyShadow();
    }

    render(false);

    ticking = window.setInterval(() => render(true), TICK_MS);

    function setName(next) {
        name = typeof next === 'string' ? next.trim() : '';
        render(false);
    }

    const offStorage = onSettingsChange(settings => {
        setName(settings && typeof settings.userName === 'string' ? settings.userName : '');
    });

    /* ── A name saved in THIS window ──
     * The storage event only fires in other windows, so a name typed into the
     * gear panel — or entered in the first-run welcome — never reached the
     * heading until a reload. Both call applyUserProperties(), the entry point
     * that writes `config`; wrapping it (exactly as settings-panel.js does)
     * keeps the visible greeting in step the moment the name is saved. */
    const host = window.wallpaperPropertyListener;
    const prevApply = host && host.applyUserProperties;
    if (prevApply) {
        host.applyUserProperties = function (props) {
            prevApply(props);
            if (props && props.userName && typeof props.userName.value === 'string') {
                setName(props.userName.value);
            }
        };
    }

    /* Tabs in the background do not need to repaint; one refresh on return is
     * enough to correct a phrase that went stale while the page was hidden. */
    function onVisible() { if (!document.hidden) render(true); }
    document.addEventListener('visibilitychange', onVisible);

    function dispose() {
        if (prevApply) host.applyUserProperties = prevApply;
        window.clearInterval(ticking);
        offStorage();
        document.removeEventListener('visibilitychange', onVisible);
        el.remove();
        style.remove();
        releaseTopStack();
        delete window.__koiGreeting;
    }

    window.__koiGreeting = {
        element: el,
        set name(value) { setName(value); },
        get name() { return name; },
        refresh: () => render(false),
        dispose
    };
    return dispose;
}
