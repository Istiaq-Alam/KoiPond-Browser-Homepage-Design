// The toolbar popup is a second window onto the same customizer and the same
// `koi.settings.v1` localStorage entry as the pond page. Reusing the panel keeps
// the website gear, the popup and the extension Options page in sync.
import { createSettings } from './core/settings.js';
import { readSettings, writeSettings } from './storage/settings-store.js';
import { createSettingsPanel } from './ui/settings-panel.js';

function initMasterToggle() {
    const toggle = document.getElementById('koi-extension-enabled');
    if (!toggle) return;

    const sync = () => {
        toggle.checked = readSettings().extensionEnabled !== false;
        toggle.setAttribute('aria-checked', String(toggle.checked));
    };
    sync();

    toggle.addEventListener('change', () => {
        const next = writeSettings({ extensionEnabled: toggle.checked });
        if (!next) toggle.checked = !toggle.checked;
        toggle.setAttribute('aria-checked', String(toggle.checked));
    });
}

initMasterToggle();

const mount = document.getElementById('koi-popup-settings');
if (mount) {
    const config = { ...createSettings(), ...readSettings() };
    createSettingsPanel({ config });
    const panel = document.getElementById('koi-settings-panel');
    if (panel) mount.appendChild(panel);
    if (window.__koiSettingsPanel) window.__koiSettingsPanel.open();
}
