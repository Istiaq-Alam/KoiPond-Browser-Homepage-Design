import { KOI_SHAPE } from '../shared/legacy-assets.js';
import { noseColorOf } from '../render/fish-skin.js';

export function createCustomFish({ Koi, koiType, kois, config, viewport, spawnRipple, repository }) {
const listeners = [];
function listen(n, fn) { window.addEventListener(n, fn); listeners.push([n, fn]); }
let customDefs = [];
const customKoiById = new Map();

class CustomKoi extends Koi {
    constructor(def) {
        // 2026-09-26: creature construction signature changed to (type, opts).
        // A custom fish is "koi body + custom appearance", so it explicitly
        // inherits the koi kind and declares origin='custom' (the population
        // system uses origin to decide what is managed by fishCount).
        super(koiType, { custom: true, origin: 'custom' });
        this.custom = true;
        this.customId = def.id;
        this.sizeMul = 0.50 + this.depth * 0.44;   // The custom fish is the star, so make it bigger
        // Turn off patches/scales/red lips/belly edge — whatever the user paints is what shows
        this.spotRanges = [];
        this.net = 0; this.sheen = 0; this.kuchi = null; this.edge = null;
        this.applyCustomDef(def);
    }
    applyCustomDef(def) {
        this.shape = KOI_SHAPE.clampShape(def.shape);
        this.name = def.name || '';
        this.color = def.color || '#ffffff';
        if (def.skin && def.skin !== this.skinSrc) {
            this.skinSrc = def.skin;
            const im = new Image();
            // Keep using the old texture while decoding so there is no white flash
            im.onload = () => {
                this.skin = im; this.skinReady = true;
                this.noseColor = noseColorOf(im);
            };
            im.src = def.skin;
        }
    }
}

function syncCustomFish() {
    for (let i = kois.length - 1; i >= 0; i--) {
        const k = kois[i];
        if (k.custom && !customDefs.some(d => d && d.id === k.customId)) {
            kois.splice(i, 1); customKoiById.delete(k.customId);
        }
    }
    customDefs.slice(0, 6).forEach(d => {          // Cap at 6 so custom fish do not take over the pond
        if (!d || !d.id) return;
        let k = customKoiById.get(d.id);
        if (!k) {
            k = new CustomKoi(d);
            customKoiById.set(d.id, k);
            kois.push(k);
        } else {
            k.applyCustomDef(d);
        }
    });
}

let lastCustomRaw = null;

const RELEASE_KEY = 'koi.custom.release.v1';
let lastReleaseRaw = '';

function releaseFish(k) {
    if (!k) return;
    const cx = viewport.width * 0.5, cy = viewport.height * 0.5;
    for (let i = 0; i < k.segments.length; i++) { k.segments[i].x = cx; k.segments[i].y = cy; }
    k.x = cx; k.y = cy;
    k.heading = Math.random() * Math.PI * 2;
    k.angle = k.heading;
    k.speed = 0;
    k.depth = Math.max(0.45, k.depth);      // Do not sink to the bottom and vanish as soon as it enters
    k.drop = { t: 0, dur: 1.05, splashed: false };
    // A very faint hint at the entry point first (the main ripples follow in update as it drops)
    spawnRipple(cx, cy, 0.8 * config.rippleStrength);
}

function checkRelease() {
    let raw = null;
    try { raw = repository.getRaw(RELEASE_KEY); } catch (e) { return; }
    if (!raw || raw === lastReleaseRaw) return;
    lastReleaseRaw = raw;
    let msg = null;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    // Do not run a stale release command (otherwise every wallpaper refresh would throw the fish in again)
    if (!msg || !msg.id || Date.now() - msg.t > 15000) return;
    releaseFish(customKoiById.get(msg.id));
}

listen('storage', e => {
    if (e.key === RELEASE_KEY) { loadCustomFishFromStore(); checkRelease(); }
});

function loadCustomFishFromStore() {
    try {
        const raw = repository.getRaw('koi.custom.fish.v1');
        lastCustomRaw = raw;
        const parsed = raw && JSON.parse(raw);
        customDefs = Array.isArray(parsed?.list) ? parsed.list.filter(d => d && typeof d.id === 'string') : [];
    } catch (e) {
        customDefs = [];      // Unavailable storage or corrupt content must never take the whole pond down
    }
    syncCustomFish();
}

// Auto-sync after the editor saves: same-origin storage event across windows
listen('storage', e => {
    if (e.key === 'koi.custom.fish.v1') loadCustomFishFromStore();
});

const poll = setInterval(() => {
    try {
        if (repository.getRaw('koi.custom.fish.v1') !== lastCustomRaw) loadCustomFishFromStore();
    } catch (e) {  }
    checkRelease();
}, 2000);

return { syncCustomFish, loadCustomFishFromStore, releaseFish, dispose() { clearInterval(poll); for (const [n, f] of listeners) window.removeEventListener(n, f); for (let i = kois.length - 1; i >= 0; i--) if (kois[i].custom) kois.splice(i, 1); customKoiById.clear(); } };
}
