import { distanceSq } from '../shared/math.js';

export function createBehavior({ config, viewport, time, kois, foods, mouse, spawnRipple, schoolSystem }) {
const { schools, trailPoint, QUEUE_LEN, SOLO_RATIO, SCHOOL_COUNT, SCHOOL_PERCEIVE_K, SCHOOL_PERCEIVE_MIN, SEP_W, ALIGN_W, COH_W, MAX_STEER } = schoolSystem;
const FOOD_DETECT_RADIUS_SQ = 230400;
const EAT_RADIUS = 20;          // Eat radius (px). Only the squared value used to be here; body tests need the raw value too.
const EAT_RADIUS_SQ = 400;
const FEAR_RADIUS_SQ = 40000;
function computeFlockInfluence() {
        let sepX = 0, sepY = 0, alignX = 0, alignY = 0;
        let centerX = 0, centerY = 0, neighborCount = 0;
        let pushX = 0, pushY = 0, separationPressure = 0;
        const ownLength = (this.numSegments - 1) * this.segmentSpacing * config.fishSize * this.sizeMul;

        for (let i = 0; i < kois.length; i++) {
            const other = kois[i];
            if (other === this) continue;
            const dx = this.x - other.x, dy = this.y - other.y;
            const d = Math.hypot(dx, dy);
            if (d < 0.001) continue;

            const otherLength = (other.numSegments - 1) * other.segmentSpacing * config.fishSize * other.sizeMul;

            const personalSpace = (ownLength + otherLength) * 0.60;
            const perception = Math.max(SCHOOL_PERCEIVE_MIN, (ownLength + otherLength) * SCHOOL_PERCEIVE_K);
            if (d > perception) continue;

            if (d < personalSpace) {
                const pressure = 1 - d / personalSpace;
                const nx = dx / d, ny = dy / d;

                sepX += nx * pressure;
                sepY += ny * pressure;
                separationPressure = Math.max(separationPressure, pressure);
            }

            if (this.schoolId >= 0 && this.schoolId === other.schoolId) {
                neighborCount++;
                alignX += other.vx;
                alignY += other.vy;
                centerX += other.x;
                centerY += other.y;
            }
        }

        let forceX = 0, forceY = 0;
        const sepLength = Math.hypot(sepX, sepY);
        if (sepLength > 0.001) {
            forceX += sepX / sepLength * SEP_W;
            forceY += sepY / sepLength * SEP_W;
        }
        if (neighborCount > 0) {
            const alignLength = Math.hypot(alignX, alignY);
            if (alignLength > 0.001) {                 // Alignment: follow the average heading of the school
                forceX += alignX / alignLength * ALIGN_W;
                forceY += alignY / alignLength * ALIGN_W;
            }
            const cohesionX = centerX / neighborCount - this.x;
            const cohesionY = centerY / neighborCount - this.y;
            const cohesionLength = Math.hypot(cohesionX, cohesionY);
            if (cohesionLength > 0.001) {              // Cohesion: steer toward the centroid of nearby schoolmates
                forceX += cohesionX / cohesionLength * COH_W;
                forceY += cohesionY / cohesionLength * COH_W;
            }
        }

        const turnFrom = (fx, fy, cap) => {
            const len = Math.hypot(fx, fy);
            if (len < 0.001) return 0;
            const h = Math.atan2(fy, fx);
            return Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading)) * Math.min(cap, len) * 1.25;
        };
        return {
            turn: turnFrom(forceX, forceY, MAX_STEER),
            sepTurn: turnFrom(sepX / (sepLength || 1) * SEP_W, sepY / (sepLength || 1) * SEP_W, MAX_STEER),
            pushX,
            pushY,
            pressure: separationPressure
        };
    }

function bodyTouchesFood(f) {
        const S = this.segments;
        // Test radius = body half-width plus a little reach for the mouth.
        // Using EAT_RADIUS + collR (= 28px) instead made food "touch the body" at
        // 25px in front of the nose, which looked like pellets vanishing rather
        // than the fish swimming over to eat them.
        const rr = this.collR + 11;
        const n = Math.min(10, S.length);
        for (let i = 0; i < n; i++) {
            const dx = f.x - S[i].x, dy = f.y - S[i].y;
            if (dx * dx + dy * dy < rr * rr) return true;
        }
        return false;
    }

function update(dt) {
        const collisionLength = (this.numSegments - 1) * this.segmentSpacing * config.fishSize * this.sizeMul;
        this.collHalf = collisionLength * 0.5;
        this.collR = collisionLength * this.type.collisionRadius;
        let dtMult = dt * 60;

        if (this.drop) {
            this.drop.t += dt;
            const p = this.drop.t / this.drop.dur;
            this.speed = 0;                                  // No swimming while dropping in
            if (!this.drop.splashed && p >= 0.55) {
                this.drop.splashed = true;
                const c = this.segments[0];
                const rs = config.rippleStrength;
                // A single large ripple (no longer three stacked rings)
                spawnRipple(c.x, c.y, 3.2 * rs);
            }
            if (p >= 1) { this.drop = null; this.speed = 2.4; }   // Dart forward after entry instead of hovering in place
        }
        if (this.fedTimer > 0) this.fedTimer -= dtMult;

        let target = null;
        let minDistSq = Infinity;
        if (this.fedTimer <= 0) {
            for (let i = 0; i < foods.length; i++) {
                let dSq = distanceSq(this, foods[i]);
                if (dSq < minDistSq) {
                    minDistSq = dSq;
                    target = foods[i];
                }
            }
        }

        let effectiveBaseSpeed = this.baseSpeed * config.fishSpeed;
        const bodyLength = (this.numSegments - 1) * this.segmentSpacing * config.fishSize * this.sizeMul;
        // A koi normally turns on a radius of about 2.5 body lengths; only at
        // higher speed is it allowed to tighten the arc.
        const minimumTurnRadius = bodyLength * this.type.turnRadius;
        const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        let desiredTurnRate = 0;
        let desiredSpeed = effectiveBaseSpeed;
        let behavior = 'cruise';
        let wantHeading = null;   // Direction this behaviour wants to go (needed for turning in place)
        const flock = this.computeFlockInfluence();

        const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
        const safeMargin = Math.max(50, bodyLength * 1.0);
        const probeDistance = Math.max(minimumTurnRadius * 1.15, this.speed * 60 * 0.9);
        let inwardX = 0, inwardY = 0, threat = 0;
        const consider = (room, comp, ix, iy) => {
            if (comp <= 0.02) return;                  // Moving away from this wall → no collision, no threat
            const t = (room - safeMargin) / (comp * probeDistance);
            if (t < 1) {
                const w = 1 - Math.max(0, t);
                if (w > threat) { threat = w; inwardX = ix; inwardY = iy; }
            }
        };
        consider(viewport.width - this.x, fx, -1, 0);
        consider(this.x, -fx, 1, 0);
        consider(viewport.height - this.y, fy, 0, -1);
        consider(this.y, -fy, 0, 1);
        let edgeThreat = clamp(threat, 0, 1);

        const wantsFood = !!target && minDistSq < FOOD_DETECT_RADIUS_SQ;
        const foodWins = wantsFood && edgeThreat < 0.5;
        if (edgeThreat > 0.04 && !foodWins) {
            behavior = 'edge';
            let inwardHeading = Math.atan2(inwardY, inwardX);
            wantHeading = inwardHeading;
            desiredTurnRate = clamp(wrapAngle(inwardHeading - this.heading) * 3.0, -1.45, 1.45);
            desiredSpeed = effectiveBaseSpeed * (1.0 - edgeThreat * 0.20);
        } else if (foodWins) {
            behavior = 'food';
            let foodHeading = Math.atan2(target.y - this.y, target.x - this.x);
            wantHeading = foodHeading;
            desiredTurnRate = clamp(wrapAngle(foodHeading - this.heading) * 2.6, -1.45, 1.45);

            const fd = Math.sqrt(minDistSq);

            const near = clamp((fd - 14) / 110, 0.34, 1);
            desiredSpeed = effectiveBaseSpeed * 2.20 * near;   // Sprint for food (was 1.70)

            if (minDistSq < EAT_RADIUS_SQ || this.bodyTouchesFood(target)) {
                foods.splice(foods.indexOf(target), 1);

                this.fedTimer = 51;
            }

        } else if (config.shyFish && mouse.active && distanceSq(this, mouse) < FEAR_RADIUS_SQ) {
            behavior = 'flee';
            let fleeHeading = Math.atan2(this.y - mouse.y, this.x - mouse.x);
            wantHeading = fleeHeading;
            desiredTurnRate = clamp(wrapAngle(fleeHeading - this.heading) * 2.7, -1.35, 1.35);
            desiredSpeed = effectiveBaseSpeed * 2.80;   // Startled dash (was 2.15)
        } else if (this.schoolId >= 0 && schools[this.schoolId]) {

            behavior = 'school';
            const s = schools[this.schoolId];

            const arcNow = (s.arcLive !== undefined ? s.arcLive : s.arc);
            const avail = Math.max(80, arcNow - (s.trail && s.trail.length ? s.trail[0].a : 0));
            const queueLen = Math.min(avail, QUEUE_LEN);

            const wantBack = (0.05 + 0.9 * this.schoolFrac) * QUEUE_LEN;
            const back = Math.min(wantBack, Math.max(30, avail - 30));
            const tp = trailPoint(s, back
                                     + Math.sin(time.elapsed * 0.35 + this.slotPhase) * 16);
            const fwd = s.curSpeed || s.speed;
            let tx = this.x, ty = this.y;
            if (tp) {
                const pnx = -tp.ty, pny = tp.tx;          // Path normal = the school's lateral thickness
                const side = this.schoolSide
                           + Math.cos(time.elapsed * 0.29 + this.slotPhase) * 10;
                tx = tp.x + pnx * side;
                ty = tp.y + pny * side;
            }

            const kp = 0.008;
            const fwdX = tp ? tp.tx : Math.cos(s.heading);
            const fwdY = tp ? tp.ty : Math.sin(s.heading);
            const dvx = fwdX * fwd + (tx - this.x) * kp;
            const dvy = fwdY * fwd + (ty - this.y) * kp;
            const dvLen = Math.hypot(dvx, dvy);
            if (dvLen > 0.001) {
                const wantH = Math.atan2(dvy, dvx);
                wantHeading = wantH;
                desiredTurnRate = clamp(wrapAngle(wantH - this.heading) * 2.2, -1.20, 1.20);

                const err = Math.hypot(tx - this.x, ty - this.y);
                const catchUp = Math.min(2.6, 1 + err / 90);
                desiredSpeed = Math.min(dvLen, fwd * catchUp);
            }
        } else {
            // Cruise bias with memory: hold a slight bend to one side for a while,
            // then ease over to the other side.
            this.turnBiasTimer -= dt;
            if (this.turnBiasTimer <= 0) {
                this.turnBiasTarget = (Math.random() - 0.5) * 0.26;
                this.turnBiasTimer = 1.8 + Math.random() * 3.2;
            }
            this.turnBias += (this.turnBiasTarget - this.turnBias) * Math.min(1, dt / 1.25);
            desiredTurnRate = this.turnBias;
            this.cruisePhase += dt * 0.42;

            this.burstPhase += dt * this.burstRate;
            desiredSpeed = effectiveBaseSpeed * (0.78 + 0.34 * (0.5 + 0.5 * Math.sin(this.burstPhase)));
            // Anything reaching here is a solo fish (schoolId = -1); school members are all in the branch above.
        }

        this.lastBehavior = behavior;   // Diagnostics: inspect each fish's branch from the console/--eval at any time
        // Behaviour priority is still decided by the branches above; flock forces
        // only make local corrections.
        // Keep 60% separation while chasing food: they can crowd a pellet without
        // their bodies passing through each other.
        if (behavior !== 'edge') {
            if (behavior === 'school') {
                // School members only take separation: direction and alignment come
                // from the formation target point (see computeFlockInfluence).
                desiredTurnRate += flock.sepTurn * 0.30;
            } else {
                const flockWeight = behavior === 'food' ? 0.60 : behavior === 'flee' ? 0.45 : 1.0;
                desiredTurnRate += flock.turn * flockWeight;
            }
        }

        let pivot = false;

        if (wantHeading !== null && behavior !== 'school') {

            pivot = Math.abs(wrapAngle(wantHeading - this.heading)) > 2.39;
        }

        if (pivot) this.pivotTimer = 0.8;
        else if (this.pivotTimer > 0) { this.pivotTimer -= dt; pivot = true; }
        if (pivot) {
            desiredTurnRate = clamp(wrapAngle(wantHeading - this.heading) * 2.6, -2.6, 2.6);
            desiredSpeed = Math.min(desiredSpeed, effectiveBaseSpeed * 0.36);
        }
        this.lastPivot = pivot;      // Diagnostics: see which fish are turning in place at any time

        // Turn rate and speed both have inertia; vx/vy are no longer overwritten directly here.
        const speedPerSecond = Math.max(this.speed, effectiveBaseSpeed * 0.42) * 60;

        // NOTE: test on schoolId, not on behavior — the 'school' behavior branch was
        // removed, so testing behavior would give school members back the 2.5-body
        // turn radius and they could no longer follow the leader.

        let turnRadius = minimumTurnRadius;
        if (pivot) turnRadius = minimumTurnRadius * 0.05;          // Turning in place: shrink the radius as far as possible
        else if (behavior === 'food') turnRadius = minimumTurnRadius * 0.26;
        else if (this.schoolId >= 0) turnRadius = minimumTurnRadius * 0.32;

        const fastAct = (behavior === 'food' || behavior === 'flee');
        const maxTurnRate = Math.min(pivot ? 2.6 : (fastAct ? 1.6 : 1.15),
                                     speedPerSecond / turnRadius);
        const turnAcceleration = pivot ? 7.0 : 2.6;                // A turn-around needs enough turn acceleration
        desiredTurnRate = clamp(desiredTurnRate, -maxTurnRate, maxTurnRate);
        this.turnRate += clamp(desiredTurnRate - this.turnRate, -turnAcceleration * dt, turnAcceleration * dt);
        this.turnRate = clamp(this.turnRate, -maxTurnRate, maxTurnRate);
        this.heading = wrapAngle(this.heading + this.turnRate * dt);

        let speedResponse = desiredSpeed > this.speed ? 1.8 : 1.15;
        // Slow down fast when turning around: the time constant drops from ~0.9s to
        // ~0.29s, otherwise the speed cannot come down inside the 0.8s window.
        if (pivot) speedResponse = 3.5;

        if (behavior === 'food' || behavior === 'flee') speedResponse = 4.5;
        this.speed += (desiredSpeed - this.speed) * Math.min(1, speedResponse * dt);
        // The cap must allow the new multipliers (2.8), otherwise fleeing from the
        // cursor gets clamped at 2.2× and cannot speed up.
        let speedCap = effectiveBaseSpeed * 3.2;
        let speedFloor = effectiveBaseSpeed * 0.42;
        if (this.schoolId >= 0 && schools[this.schoolId]) {

            // Following a trail does not need wide speed changes: cap at 1.5× so
            // fish do not sprint just to grab a spot.
            const ls = schools[this.schoolId].speed;
            speedCap = Math.max(speedCap, ls * 2.6);   // School members still only go up to 2.6× the leader
            speedFloor = Math.min(speedFloor, ls * 0.55);
        }
        this.speed = clamp(this.speed, speedFloor, speedCap);
        this.vx = Math.cos(this.heading) * this.speed;
        this.vy = Math.sin(this.heading) * this.speed;
        this.x += this.vx * dtMult;
        this.y += this.vy * dtMult;
        // No flock.push here: overlap removal is handled entirely by resolveFishCollisions()

        // Fallback, not the everyday boundary strategy: if a browser hitch pushes
        // the fish off-canvas, immediately reflect the outward component.
        if (this.x < 0) { this.x = 0; this.heading = Math.atan2(Math.sin(this.heading), Math.abs(Math.cos(this.heading))); this.turnRate = 0; }
        if (this.x > viewport.width) { this.x = viewport.width; this.heading = Math.atan2(Math.sin(this.heading), -Math.abs(Math.cos(this.heading))); this.turnRate = 0; }
        if (this.y < 0) { this.y = 0; this.heading = Math.atan2(Math.abs(Math.sin(this.heading)), Math.cos(this.heading)); this.turnRate = 0; }
        if (this.y > viewport.height) { this.y = viewport.height; this.heading = Math.atan2(-Math.abs(Math.sin(this.heading)), Math.cos(this.heading)); this.turnRate = 0; }
        this.vx = Math.cos(this.heading) * this.speed;
        this.vy = Math.sin(this.heading) * this.speed;

        // Swim speed is mostly expressed through tail-beat frequency; tail
        // amplitude is not exaggerated with speed.
        this.swimCycle += (1.45 + this.speed * 60 * 0.075) * dt;
        this.angle = this.heading;

        this.segments[0].x = this.x;
        this.segments[0].y = this.y;

        let currentSpacing = this.segmentSpacing * config.fishSize * this.sizeMul;   // Without sizeMul, big fish only get fatter, not longer

        // Segment following must **limit each segment's turn relative to the previous
        // segment**. It used to fix only distance, with direction taken from the
        // previous frame's old positions — when the head turned sharply, or a frame's
        // dt jumped so far that the head moved more than the segment spacing, the
        // following segments landed on the opposite side and folded the fish in half
        // (cos = -1 was actually observed).

        const MAX_JOINT_TURN = 0.17;                   // Space: maximum angle between adjacent segments (geometric)
        const MAX_JOINT_RATE = 3.5;                    // Time: maximum turn per second for one joint
        const maxJointTurn = MAX_JOINT_TURN;
        const maxJointStep = MAX_JOINT_RATE * dt;
        // NOTE: persist the starting angle so the first joint is limited too (it used to be null here,
        // which left the first joint unconstrained)
        let prevAngle = this.bodyAngle;
        let firstJointAngle = null;   // NOTE: store the angle of the **first** joint, not the last
        if (!this.jointAngles) this.jointAngles = [];
        for (let i = 1; i < this.numSegments; i++) {
            let prev = this.segments[i - 1];
            let curr = this.segments[i];

            let dx = prev.x - curr.x;
            let dy = prev.y - curr.y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            let a = dist > 0.001
                ? Math.atan2(dy, dx)
                : (prevAngle !== null ? prevAngle : this.angle + Math.PI);

            if (prevAngle !== null) {
                let d = Math.atan2(Math.sin(a - prevAngle), Math.cos(a - prevAngle));
                a = prevAngle + Math.max(-maxJointTurn, Math.min(maxJointTurn, d));
            }
            curr.x = prev.x - Math.cos(a) * currentSpacing;
            curr.y = prev.y - Math.sin(a) * currentSpacing;

            const pa = this.jointAngles[i];
            if (pa !== undefined) {
                const d2 = Math.atan2(Math.sin(a - pa), Math.cos(a - pa));
                a = pa + Math.max(-maxJointStep, Math.min(maxJointStep, d2));
            }
            this.jointAngles[i] = a;
            if (i === 1) firstJointAngle = a;
            prevAngle = a;
        }

        if (firstJointAngle !== null) this.bodyAngle = firstJointAngle;

    }

return { computeFlockInfluence, bodyTouchesFood, update };
}
