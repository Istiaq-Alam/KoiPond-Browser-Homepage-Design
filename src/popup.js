// The toolbar popup is a second window onto the same customizer and the same
// `koi.settings.v1` localStorage entry as the pond page. Reusing the panel keeps
// the website gear, the popup and the extension Options page in sync.
import { createSettings } from './core/settings.js';
import { readSettings } from './storage/settings-store.js';
import { createSettingsPanel } from './ui/settings-panel.js';

const config = { ...createSettings(), ...readSettings() };
createSettingsPanel({ config });

const panel = document.getElementById('koi-settings-panel');
const mount = document.getElementById('koi-popup-settings');
if (panel && mount) mount.appendChild(panel);
if (window.__koiSettingsPanel) window.__koiSettingsPanel.open();
