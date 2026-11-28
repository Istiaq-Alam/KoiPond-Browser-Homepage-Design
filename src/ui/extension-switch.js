import { onSettingsChange, readSettings, writeSettings } from '../storage/settings-store.js';

const OFF_CLASS = 'koi-extension-off';

const CSS = `
html.${OFF_CLASS} body {
    background:
        radial-gradient(110% 90% at 20% 0%, rgba(33, 87, 79, 0.38), rgba(10, 31, 32, 0) 65%),
        #0a1f20 !important;
}
html.${OFF_CLASS} body > :not(#koi-extension-off) { display: none !important; }
#koi-extension-off {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background:
        radial-gradient(70% 65% at 50% 18%, rgba(44, 112, 99, 0.28), rgba(10, 31, 32, 0) 72%),
        linear-gradient(160deg, rgba(22, 64, 59, 0.35), rgba(7, 28, 29, 0.72));
    color: #f1efdf;
    font: 15px/1.5 var(--koi-font, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
}
.koi-off-card {
    width: min(380px, 100%);
    box-sizing: border-box;
    padding: 28px 26px 24px;
    border: 1px solid rgba(227, 222, 196, 0.24);
    border-radius: 22px;
    background:
        radial-gradient(120% 150% at 14% -36%, rgba(255, 255, 255, 0.15), rgba(255, 255, 255, 0) 56%),
        rgba(13, 45, 43, 0.78);
    box-shadow:
        0 28px 70px rgba(0, 14, 15, 0.38),
        inset 0 1px 0 rgba(255, 255, 255, 0.28);
    text-align: left;
}
.koi-off-kicker {
    display: block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: #d88796;
}
#koi-extension-off h1 {
    margin: 8px 0 0;
    font-size: 24px;
    line-height: 1.2;
    font-weight: 600;
    color: #f7fbf7;
}
#koi-extension-off p {
    margin: 10px 0 20px;
    color: #b4c0a9;
    font-size: 13.5px;
    line-height: 1.5;
}
#koi-extension-off button {
    min-height: 42px;
    padding: 0 18px;
    border: 1px solid rgba(232, 168, 180, 0.62);
    border-radius: 21px;
    background: linear-gradient(180deg, rgba(233, 160, 173, 0.94), rgba(203, 124, 140, 0.90));
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.50);
    color: #34252b;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}
#koi-extension-off button:hover { filter: brightness(1.06); }
#koi-extension-off button:focus-visible {
    outline: 2px solid #d88796;
    outline-offset: 3px;
}
@media (prefers-reduced-motion: reduce) {
    #koi-extension-off button { transition: none; }
}
`;

/** Reads the master switch and paints the paused page when it is off. */
export function installExtensionSwitch() {
    const enabled = readSettings().extensionEnabled !== false;

    if (!enabled) {
        // Stop the render loop before the app starts; the class hides the DOM
        // that the app creates below this module's CSS.
        window.__koiPaused = true;
        document.documentElement.classList.add(OFF_CLASS);

        const style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);

        const screen = document.createElement('main');
        screen.id = 'koi-extension-off';
        screen.innerHTML =
            '<section class="koi-off-card">' +
                '<span class="koi-off-kicker">Koi Pond</span>' +
                '<h1>The pond is off.</h1>' +
                '<p>The extension is still installed, so this page can bring it back. ' +
                    'Turn it on again whenever you want the pond to return.</p>' +
                '<button type="button">Turn on the pond</button>' +
            '</section>';
        document.body.appendChild(screen);

        const button = screen.querySelector('button');
        button.addEventListener('click', () => {
            writeSettings({ extensionEnabled: true });
            location.reload();
        });
    }

    // The popup and Options page live in another window, so their toggle
    // arrives here as a storage event. Reload only when the master switch flips.
    onSettingsChange(settings => {
        if ((settings.extensionEnabled !== false) !== enabled) location.reload();
    });
}
