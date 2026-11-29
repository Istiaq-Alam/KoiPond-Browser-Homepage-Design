/**
 * On-screen settings panel — the gear that was missing.
 *
 * project.json already declares the same real properties, platform/properties.js already
 * knows how to apply them, and storage/settings-store.js already persists them in
 * localStorage (its own comment says: "the standalone app has no host panel, so the
 * settings window writes to localStorage"). What did not exist was that window:
 * without Wallpaper Engine/Lively there was no way to change a single setting. This
 * panel is that missing piece, but it lives INSIDE the same page as the wallpaper
 * (not in a separate window as the original design assumed) — which is why, besides
 * persisting with writeSettings(), it applies each change immediately by calling
 * window.wallpaperPropertyListener.applyUserProperties(), the same entry point used
 * by WE and Lively (the native 'storage' event used by onSettingsChange only fires
 * in OTHER windows, never the current one).
 *
 * With a host (WE/Lively) its values still win: applyUserProperties is wrapped (not
 * replaced) so the panel stays in sync whichever way a change arrives.
 */
import { readSettings, writeSettings, clearSettings } from '../storage/settings-store.js';

// The full IANA list keeps the setting honest across DST changes (fixed UTC
// offsets would be wrong twice a year). Older browsers without supportedValuesOf
// fall back to a short list of common zones; Local time is always first.
const FALLBACK_TIMEZONES = [
	'UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
	'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow',
	'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Seoul',
	'Asia/Singapore', 'Australia/Sydney', 'Pacific/Auckland'
];
const TIMEZONE_OPTIONS = (() => {
	let zones = [];
	try {
		if (Intl.supportedValuesOf) zones = Intl.supportedValuesOf('timeZone');
	} catch (e) { /* use the fallback list below */ }
	if (!zones.length) zones = FALLBACK_TIMEZONES.slice();
	if (!zones.includes('UTC')) zones.unshift('UTC');
	return [{ value: '', label: 'Local time' }].concat(
		zones.map(zone => ({ value: zone, label: zone }))
	);
})();

const FIELDS = [
	{ key: 'userName', type: 'text', label: 'Your Name', placeholder: 'Shown in the greeting' },
	{ key: 'showClock', type: 'bool', label: 'Show Clock' },
	{ key: 'clockFormat', type: 'select', label: 'Clock Format', options: [{ value: 1, label: '24-hour (13:30)' }, { value: 0, label: '12-hour (1:30 PM)' }] },
	{ key: 'clockTimezone', type: 'select', valueType: 'string', label: 'Clock Time Zone', options: TIMEZONE_OPTIONS },
	{ key: 'dayCycle', type: 'bool', label: 'Light Follows Real Time' },
	{ key: 'nightDim', type: 'range', label: 'Night Dimming', min: 0, max: 1.3, step: 0.01, sub: true },
	{ key: 'idleEvents', type: 'bool', label: 'Falling Leaves & Petals' },
	{ key: 'enableCaustics', type: 'bool', label: 'Enable Light Caustics' },
	{ key: 'enableFeeding', type: 'bool', label: 'Enable Feeding on Click' },
	{ key: 'shyFish', type: 'bool', label: 'Fish Avoid Cursor (Shy)' },
	// 0 = the floor the device profile picked; anything above it is a promise
	// "never get blurrier than this", so dragging left buys speed, right sharpness.
	{ key: 'qualityFloor', type: 'range', label: 'Quality Floor (0 = device auto)', min: 0, max: 1, step: 0.05 },
	{ key: 'fishCount', type: 'range', label: 'Number of Koi', min: 10, max: 200, step: 1 },
	{ key: 'fishSize', type: 'range', label: 'Fish Size Multiplier', min: 0.5, max: 3, step: 0.01 },
	{ key: 'fishSpeed', type: 'range', label: 'Fish Speed Multiplier', min: 0.5, max: 3, step: 0.01 },
	{ key: 'waterHue', type: 'range', label: 'Water Color Hue', min: 0, max: 360, step: 1 },
	{ key: 'rippleStrength', type: 'range', label: 'Ripple Strength', min: 0.1, max: 5, step: 0.01 },
	{ key: 'weather', type: 'select', label: 'Weather', options: [{ value: 0, label: 'Clear' }, { value: 1, label: 'Rain' }] }
];

const CSS = `
#koi-settings-gear {
    position: fixed; left: 16px; bottom: 16px; z-index: 20;
    width: 36px; height: 36px; border-radius: 50%;
    border: 1px solid var(--koi-line, rgba(227,222,196,0.26));
    cursor: pointer;
    background: var(--koi-bg, #173b39);
    display: flex; align-items: center; justify-content: center;
    color: var(--koi-ink, #f1efdf);
    box-shadow: 0 2px 10px rgba(0,0,0,0.35);
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}
#koi-settings-gear:hover { border-color: var(--koi-accent, #d88796); color: var(--koi-accent, #d88796); transform: scale(1.06); }
#koi-settings-gear svg { width: 19px; height: 19px; display: block; overflow: visible; }
#koi-settings-panel {
    position: fixed; left: 16px; bottom: 60px; z-index: 20;
    width: 280px; max-height: calc(100vh - 90px); overflow-y: auto;
    background: var(--koi-bg, #173b39);
    border: 1px solid var(--koi-line, rgba(227,222,196,0.26));
    border-radius: 10px;
    padding: 14px 14px 10px;
    color: var(--koi-ink, #f1efdf);
    font: 13px/1.4 var(--koi-font, system-ui, sans-serif);
    box-shadow: 0 8px 28px rgba(0,0,0,0.35);
    display: none;
}
#koi-settings-panel.open { display: block; }
#koi-settings-panel h2 {
    font-size: 13px; letter-spacing: 0.04em; text-transform: uppercase;
    color: var(--koi-accent, #d88796); margin: 0 0 10px; font-weight: 600;
}
#koi-settings-panel .row { margin: 10px 0; }
#koi-settings-panel .row.bool { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
#koi-settings-panel label.title { display: block; color: var(--koi-dim, #b4c0a9); margin-bottom: 4px; font-size: 12px; }
#koi-settings-panel .row.bool label.title { margin-bottom: 0; }
#koi-settings-panel input[type=range] { width: 100%; accent-color: var(--koi-accent, #d88796); }
#koi-settings-panel input[type=text] {
    width: 100%; box-sizing: border-box; background: var(--koi-panel, rgba(232,223,199,0.11));
    color: var(--koi-ink, #f1efdf); border: 1px solid var(--koi-line, rgba(227,222,196,0.26));
    border-radius: 5px; padding: 4px 6px; font: inherit;
}
#koi-settings-panel input[type=text]::placeholder { color: var(--koi-dim, #b4c0a9); }
#koi-settings-panel select {
    width: 100%; background: var(--koi-panel, rgba(232,223,199,0.11));
    color: var(--koi-ink, #f1efdf); border: 1px solid var(--koi-line, rgba(227,222,196,0.26));
    border-radius: 5px; padding: 4px 6px; font: inherit;
    /* Without this the DROPDOWN (not the closed <select>) is painted by the browser
       with its default light theme -> light text on a white background, unreadable.
       color-scheme tells the browser to use its dark palette for native controls of
       this element (it affects the popup, which cannot be styled with normal CSS). */
    color-scheme: dark;
}
#koi-settings-panel select option {
    background: var(--koi-bg, #173b39);
    color: var(--koi-ink, #f1efdf);
}
#koi-settings-panel input[type=checkbox] {
    appearance: none; width: 34px; height: 20px; border-radius: 10px;
    background: var(--koi-raise, rgba(239,231,208,0.10));
    border: 1px solid var(--koi-line, rgba(227,222,196,0.26));
    position: relative; cursor: pointer; flex: none;
}
#koi-settings-panel input[type=checkbox]::after {
    content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px;
    border-radius: 50%; background: var(--koi-dim, #b4c0a9); transition: left 0.15s ease, background 0.15s ease;
}
#koi-settings-panel input[type=checkbox]:checked { background: var(--koi-accent, #d88796); }
#koi-settings-panel input[type=checkbox]:checked::after { left: 16px; background: var(--koi-accent-ink, #34252b); }
#koi-settings-panel .actions { margin-top: 12px; text-align: right; }
#koi-settings-panel .actions button {
    background: transparent; border: 1px solid var(--koi-line, rgba(227,222,196,0.26));
    color: var(--koi-dim, #b4c0a9); border-radius: 5px; padding: 4px 10px; font: inherit; cursor: pointer;
}
#koi-settings-panel .actions button:hover { color: var(--koi-ink, #f1efdf); border-color: var(--koi-accent, #d88796); }
`;

const GEAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">' +
	'<circle cx="12" cy="12" r="3"/>' +
	'<path d="M19.4 13a1.7 1.7 0 0 0 .35 1.9l.05.05a2 2 0 1 1-2.9 2.9l-.05-.05a1.7 1.7 0 0 0-1.9-.35 1.7 1.7 0 0 0-1 1.55V19a2 2 0 1 1-4 0v-.08a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.9.35l-.05.05a2 2 0 1 1-2.9-2.9l.05-.05a1.7 1.7 0 0 0 .35-1.9 1.7 1.7 0 0 0-1.55-1H5a2 2 0 1 1 0-4h.08A1.7 1.7 0 0 0 6.63 8.2a1.7 1.7 0 0 0-.35-1.9l-.05-.05a2 2 0 1 1 2.9-2.9l.05.05a1.7 1.7 0 0 0 1.9.35H11a1.7 1.7 0 0 0 1-1.55V2a2 2 0 1 1 4 0v.08a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.9-.35l.05-.05a2 2 0 1 1 2.9 2.9l-.05.05a1.7 1.7 0 0 0-.35 1.9V8a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.08a1.7 1.7 0 0 0-1.52 1z"/>' +
	'</svg>';

export function createSettingsPanel({ config }) {
	if (typeof document === 'undefined') return () => {};
	if (window.__koiSettingsPanel) return window.__koiSettingsPanel.dispose;

	if (typeof applyThemeCssVars === 'function') applyThemeCssVars();

	const style = document.createElement('style');
	style.textContent = CSS;
	document.head.appendChild(style);

	const gear = document.createElement('button');
	gear.id = 'koi-settings-gear';
	gear.type = 'button';
	gear.title = 'Settings';
	gear.innerHTML = GEAR_SVG;
	document.body.appendChild(gear);

	const panel = document.createElement('div');
	panel.id = 'koi-settings-panel';
	const title = document.createElement('h2');
	title.textContent = 'Pond Settings';
	panel.appendChild(title);
	document.body.appendChild(panel);

	const controls = {};
	FIELDS.forEach(spec => {
		const configKey = spec.key;
		const row = document.createElement('div');
		row.className = 'row' + (spec.type === 'bool' ? ' bool' : '') + (spec.sub ? ' sub' : '');

		const lab = document.createElement('label');
		lab.className = 'title';
		lab.textContent = spec.label;

		let input;
		if (spec.type === 'bool') {
			input = document.createElement('input');
			input.type = 'checkbox';
			row.appendChild(lab);
			row.appendChild(input);
		} else if (spec.type === 'range') {
			input = document.createElement('input');
			input.type = 'range';
			input.min = spec.min; input.max = spec.max; input.step = spec.step;
			row.appendChild(lab);
			row.appendChild(input);
		} else if (spec.type === 'text') {
			input = document.createElement('input');
			input.type = 'text';
			input.placeholder = spec.placeholder || '';
			input.autocomplete = 'off';
			row.appendChild(lab);
			row.appendChild(input);
		} else {
			input = document.createElement('select');
			spec.options.forEach(o => {
				const opt = document.createElement('option');
				opt.value = o.value; opt.textContent = o.label;
				input.appendChild(opt);
			});
			row.appendChild(lab);
			row.appendChild(input);
		}
		panel.appendChild(row);
		controls[configKey] = { input, spec };

		function commit() {
			let v = spec.type === 'bool' ? input.checked
				: spec.type === 'text' ? input.value
				: spec.type === 'select' && spec.valueType === 'string' ? input.value
				: Number(input.value);
			writeSettings({ [configKey]: v });
			if (window.wallpaperPropertyListener) {
				window.wallpaperPropertyListener.applyUserProperties({ [configKey]: { value: v } });
			}
			// "Falling leaves & petals" only makes sense if dayCycle is not hiding it;
			// there is no real field dependency here, but the nightDim sub-slider is kept
			// visually dimmed when dayCycle is off (nightDim is only noticeable at night,
			// and without dayCycle it never becomes night).
			if (configKey === 'dayCycle') updateSubRows();
		}
		input.addEventListener('input', commit);
		input.addEventListener('change', commit);
	});

	function updateSubRows() {
		const dayCycleOn = config.dayCycle !== false;
		panel.querySelectorAll('.row.sub').forEach(r => { r.style.opacity = dayCycleOn ? '' : '0.4'; });
	}

	function refresh() {
		for (const key in controls) {
			const { input, spec } = controls[key];
			const v = config[key];
			if (v === undefined) continue;
			if (spec.type === 'bool') input.checked = !!v;
			else {
				input.value = v;
				// A host may set a valid alias that is not in this browser's list; keep
				// it visible instead of silently falling back to the first option.
				if (spec.type === 'select' && input.value !== String(v) && v !== '') {
					const opt = document.createElement('option');
					opt.value = v; opt.textContent = v;
					input.appendChild(opt);
					input.value = v;
				}
			}
		}
		updateSubRows();
	}

	function open() { panel.classList.add('open'); refresh(); }
	function close() { panel.classList.remove('open'); }
	function toggle() { panel.classList.contains('open') ? close() : open(); }
	gear.addEventListener('click', toggle);

	const resetBtn = document.createElement('button');
	const actions = document.createElement('div');
	actions.className = 'actions';
	resetBtn.type = 'button';
	resetBtn.textContent = 'Reset to defaults';
	resetBtn.addEventListener('click', () => {
		clearSettings();
		location.reload();
	});
	actions.appendChild(resetBtn);
	panel.appendChild(actions);

	// Apply saved values the first time the panel is opened (in case the panel was
	// built before attachProperties read localStorage — in practice it was already
	// applied in app.js; this just refreshes the controls with the real values).
	refresh();

	// Keep the panel in sync regardless of where a change comes from (WE, Lively,
	// this panel, or another tab writing localStorage).
	const prevApply = window.wallpaperPropertyListener && window.wallpaperPropertyListener.applyUserProperties;
	if (window.wallpaperPropertyListener && prevApply) {
		window.wallpaperPropertyListener.applyUserProperties = function (props) {
			prevApply(props);
			if (panel.classList.contains('open')) refresh();
		};
	}

	function dispose() {
		gear.remove(); panel.remove(); style.remove();
		delete window.__koiSettingsPanel;
	}
	window.__koiSettingsPanel = { open, close, toggle, dispose };
	// The extension toolbar and Options page link here with ?settings=1, so the
	// user lands directly in the same customizer as the bottom-left gear.
	try {
		if (new URLSearchParams(location.search).get('settings') === '1') {
			window.requestAnimationFrame(open);
		}
	} catch (e) { /* about:blank or a host without URLSearchParams */ }
	return dispose;
}
