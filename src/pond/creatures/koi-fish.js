import { KOI_SHAPE } from '../../shared/legacy-assets.js';
import { varyHexColor } from '../../shared/math.js';
import { createBehavior } from '../behavior.js';

/**
 * Koi — the default creature kind ('koi-fish'). Moved from pond/fish.js to
 * pond/creatures/ in the second refactor (2026-09-26), and the "only one entity
 * exists" assumption was removed: the type is resolved by the registry and passed
 * in, and this kind declares its own collision contract and translate().
 * Body maths, patterns and the behaviour mixin are **kept line for line**
 * (behaviour was not allowed to change in this refactor).
 */
export function createKoiCreature({ config, viewport, time, kois, foods, mouse, spawnRipple, schoolSystem, drawFish }) {
const { schools, trailPoint, QUEUE_LEN, SOLO_RATIO, SCHOOL_COUNT, SCHOOL_PERCEIVE_K, SCHOOL_PERCEIVE_MIN, SEP_W, ALIGN_W, COH_W, MAX_STEER } = schoolSystem;
class Koi {
    constructor(type, opts = {}) {
        this.type = type;
        this.typeId = type.id;
        this.segmentSpacing = this.type.segmentSpacing;
        // origin decides "who owns it": stock = managed by the fish-count setting,
        // spawned = added manually, custom = user-made fish.
        // (The first version inferred "is this a stock fish" from `!custom`, so any
        // new creature was culled by the fish-count setting — see population.js.)
        this.origin = opts.origin || 'spawned';
        // Fields only custom fish use (all null/false on a default koi; no existing branch is affected)
        this.custom = opts.custom === true;
        this.drop = null;         // Release animation state: {t, dur, splashed} (see releaseFish)
        this.shape = this.type.shape ? KOI_SHAPE.clampShape(this.type.shape) : null;        // Part multipliers (see DEFAULTS in koishape.js)
        this.skin = null;         // Texture painted by the user (HTMLImageElement)
        this.skinReady = false;
        this.name = '';
        this.x = Math.random() * viewport.width;
        this.y = Math.random() * viewport.height;
        this.vx = (Math.random() - 0.5) * 1;
        this.vy = (Math.random() - 0.5) * 1;
        this.baseSpeed = (0.4 + Math.random() * 0.4) * this.type.speedMultiplier;
        this.maxForce = 0.03;

        this.pickBreed();
        // Size and depth variation: without this the pond looks copy-pasted
        this.depth = Math.random();
        // Shrink the whole fish by about 17% while keeping small and large fish clearly distinguishable.
        this.sizeMul = 0.40 + this.depth * 0.56;

        this.segments = [];
        this.numSegments = 12;
        for (let i = 0; i < this.numSegments; i++) {
            this.segments.push({ x: this.x, y: this.y });
        }
        this.angle = Math.atan2(this.vy, this.vx);
        // Motion controller: no waypoints or paths. heading/turnRate/speed are the
        // only motion state; vx/vy are compatibility values derived from them for
        // existing drawing and distance logic.
        this.heading = this.angle;
        this.turnRate = 0;
        this.speed = Math.hypot(this.vx, this.vy);

        this.bodyAngle = this.heading + Math.PI;

        const bodyLen = (this.numSegments - 1) * this.segmentSpacing * config.fishSize * this.sizeMul;
        this.waveFreq = 1.00 + Math.random() * 0.55;         // Tail-beat frequency
        this.waveLen  = 4.3 + Math.random() * 2.3;           // Phase difference along the body (≈ wavelength)
        this.waveEnv  = bodyLen * (0.070 + Math.random() * 0.060);   // Lateral amplitude at the tail (about 0.07–0.13 body lengths)
        // Collision body: one capsule (spine segments 0–9) plus body half-width. A
        // long body cannot be approximated with a circle.
        this.collHalf = bodyLen * 0.5;
        this.collR    = bodyLen * this.type.collisionRadius;
        // Collision contract (second refactor): the collision system only reads this
        // descriptor and no longer assumes a 12-segment koi.
        this.collision = { shape: 'capsule', half: this.collHalf, r: this.collR, end: this.type.collisionEnd };
        this.burstRate = 0.30 + Math.random() * 0.35;        // (4) Rhythm of intermittent swimming
        this.burstPhase = Math.random() * Math.PI * 2;
        this.turnBias = 0;
        this.turnBiasTarget = (Math.random() - 0.5) * 0.20;
        this.turnBiasTimer = 1.5 + Math.random() * 2.5;
        this.cruisePhase = Math.random() * Math.PI * 2;
        // 25% swim solo; the rest are assigned to one of 3 schools. Different schools
        // only keep their distance from each other, they do not cohere.
        // Assignment rotates instead of being random: random assignment produced
        // 25/15/21 in practice, making the three schools differ by 2× and read as one
        // big school and two small ones.
        this.schoolId = Math.random() < this.type.soloRatio ? -1 : (schoolSystem.nextSchool());

        this.schoolFrac = Math.random();
        this.schoolSide = (Math.random() - 0.5) * 110;
        this.slotPhase  = Math.random() * Math.PI * 2;
        this.swimCycle = Math.random() * Math.PI * 2;
        this.fedTimer = 0;

        if (this.schoolId >= 0 && schools[this.schoolId] && schools[this.schoolId].trail) {
            const sc0 = schools[this.schoolId];
            const av0 = Math.max(80, (sc0.arcLive !== undefined ? sc0.arcLive : sc0.arc) - sc0.trail[0].a);
            const ql0 = Math.min(av0, QUEUE_LEN);
            const tp0 = trailPoint(sc0, (0.05 + 0.9 * this.schoolFrac) * ql0);
            if (tp0) {
                this.x = tp0.x + (-tp0.ty) * this.schoolSide;
                this.y = tp0.y + tp0.tx * this.schoolSide;
                this.heading = Math.atan2(tp0.ty, tp0.tx);
                this.angle = this.heading;
                this.vx = Math.cos(this.heading) * this.speed;
                this.vy = Math.sin(this.heading) * this.speed;
                for (let i = 0; i < this.numSegments; i++) {
                    this.segments[i].x = this.x;
                    this.segments[i].y = this.y;
                }
            }
        }
    }

    /** Pick a breed at random by weight (Kohaku/Ogon/Kujaku…).
     *  This used to have "neon" and "monochrome" theme branches (the upstream
     *  fishTheme property). They were removed by user decision: this pond is a
     *  low-saturation realistic scene, neon/greyscale belongs to another product,
     *  and the default was already this one, so the dropdown did nothing for users. */
    pickBreed() {
        const breeds = this.type.breeds;
        let r = Math.random() * breeds.reduce((sum, b) => sum + b.w, 0), acc = 0, pick = breeds[0];
        for (let k = 0; k < breeds.length; k++) {
            acc += breeds[k].w;
            if (r <= acc) { pick = breeds[k]; break; }
        }
        this.applyBreed(pick);
    }

    applyBreed(pick) {
        this.breedId = pick.id || 'custom-palette';
        this.breed = pick.name;
        const tint = (Math.random() - 0.5) * 0.18;
        this.color = varyHexColor(pick.body, tint);

        // Pattern features
        this.net = (pick.net || 0) * (0.75 + Math.random() * 0.5);      // Scale-net strength also varies per fish
        this.sheen = (pick.sheen || 0) * (0.8 + Math.random() * 0.4);
        this.kuchi = pick.kuchi ? varyHexColor(pick.kuchi, tint * 0.6) : null;
        this.edge = pick.edge ? varyHexColor(pick.edge, tint * 0.6) : null;

        // NOTE: this must match BODY_SPAN in Koi.draw exactly.
        // It used to be 0.86 here while draw used 0.78 — every patch's u range
        // shifted toward the tail, and parts beyond the body were clipped by the
        // outline, which read as "the patches are in the wrong place".
        const BODY_SPAN = 0.78, NSEG = 11;
        this.spotRanges = [];
        const patches = pick.patches || [];
        for (let k = 0; k < patches.length; k++) {
            const pt = patches[k];
            const segs = pt.segs || [];
            if (!segs.length) continue;
            // Segment numbers → u range. Each patch keeps its own width and colour
            // (a slight colour difference looks more natural).
            const u0 = Math.min(BODY_SPAN, segs[0] / NSEG);
            const u1 = Math.min(BODY_SPAN, (segs[segs.length - 1] + 1) / NSEG);
            this.spotRanges.push([
                u0, u1,
                varyHexColor(pt.color, tint * 0.6),
                pt.pw || 0.5
            ]);
        }
        // Support the old heads form (still used by the neon/monochrome themes)
        if (!patches.length && pick.heads && pick.heads.length) {
            const u0 = Math.min(BODY_SPAN, pick.heads[0] / NSEG);
            const u1 = Math.min(BODY_SPAN, (pick.heads[pick.heads.length - 1] + 1) / NSEG);
            this.spotRanges.push([u0, u1, varyHexColor(pick.spot || '#ffffff', tint * 0.6), 0.52]);
        }
    }

    /** Collision push: move the whole body (all segments together, otherwise the fish is stretched) */
    translate(dx, dy) {
        this.x += dx; this.y += dy;
        const S = this.segments;
        for (let i = 0; i < S.length; i++) { S[i].x += dx; S[i].y += dy; }
    }
}

Object.assign(Koi.prototype, createBehavior({ config, viewport, time, kois, foods, mouse, spawnRipple, schoolSystem }));
Koi.prototype.draw = function(ctx) { (this.type.draw || drawFish).call(this, ctx); };

// create is the entry point used by the registry; Koi is only exposed for existing
// features that need to inherit the koi body (custom fish). New creatures should
// write their own creature kind instead of extending this class.
return { create: (type, opts) => new Koi(type, opts), Koi };
}
