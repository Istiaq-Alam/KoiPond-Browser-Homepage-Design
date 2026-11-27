export function createFood({  }) {
const PELLET_SPRITES = [];
(function buildPelletSprites() {
    const S = 32;
    for (let v = 0; v < 5; v++) {
        const c = document.createElement('canvas');
        c.width = c.height = S;
        const g = c.getContext('2d');
        // Jitter each corner → irregular quadrilateral
        const pad = 5.5 + Math.random() * 3.5;
        const jit = () => (Math.random() - 0.5) * 7;
        const pts = [
            [pad + jit(), pad + jit()],
            [S - pad + jit(), pad + jit()],
            [S - pad + jit(), S - pad + jit()],
            [pad + jit(), S - pad + jit()]
        ];
        // Light brown: lit from top-left, slightly darker to the bottom-right
        const grd = g.createLinearGradient(0, 0, S, S);
        grd.addColorStop(0.00, '#cfb089');
        grd.addColorStop(0.55, '#b8946a');
        grd.addColorStop(1.00, '#9c7952');
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < 4; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.closePath();
        g.fillStyle = grd;
        g.fill();
        // Stroke the same colour with a round join: this sands off the sharp
        // corners so it reads as a pellet rather than a block of colour.
        g.lineJoin = 'round';
        g.lineWidth = 3.4;
        g.strokeStyle = grd;
        g.stroke();
        // A small highlight so it does not look flat
        g.beginPath();
        g.ellipse(S * 0.38, S * 0.33, S * 0.13, S * 0.085, -0.5, 0, Math.PI * 2);
        g.fillStyle = 'rgba(244,232,212,0.45)';
        g.fill();
        PELLET_SPRITES.push(c);
    }
})();

class Food {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.radius = 1.9 + Math.random() * 1.4;   // Pellets in one handful vary in size
        this.sprite = PELLET_SPRITES[(Math.random() * PELLET_SPRITES.length) | 0];
        this.spin = Math.random() * Math.PI * 2;   // Each pellet has its own orientation
        this.life = 1000;
        this.pop = 1;                              // Splash bounce on landing

        this.sink = 0;
        this.sinkRate = 0.10 + Math.random() * 0.08;
        const a = Math.random() * Math.PI * 2;
        this.dvx = Math.cos(a) * (0.10 + Math.random() * 0.18);   // Each pellet drifts in its own direction
        this.dvy = Math.sin(a) * (0.06 + Math.random() * 0.12);
        this.swirl = Math.random() * Math.PI * 2;                 // Swirl phase
    }
    update(dt) {
        let dtMult = dt * 60;
        this.life -= 1 * dtMult;
        if (this.pop > 0) this.pop = Math.max(0, this.pop - dt * 4.5);
        if (this.sink < 1) {
            this.sink = Math.min(1, this.sink + dt * this.sinkRate);
            // Water drift plus a little swirl, so it looks suspended in the water
            // instead of pinned in place.
            this.swirl += dt * 0.6;
            this.x += (this.dvx + Math.cos(this.swirl) * 0.06) * dtMult;
            this.y += (this.dvy + Math.sin(this.swirl * 0.8) * 0.05) * dtMult;
        }
    }
    draw(ctx) {
        // Shrink as it runs out instead of popping out of existence
        let fade = this.life < 90 ? Math.max(0, this.life / 90) : 1;
        let deep = this.sink;

        let d = this.radius * 2.0 * (1 + this.pop * 0.55) * (0.55 + 0.45 * fade) * (1 - deep * 0.30);
        // Fainter the deeper it sinks (the water absorbs it) but never fully gone —
        // fish can still see pellets on the bottom.
        ctx.save();
        ctx.globalAlpha = fade * (1 - deep * 0.55);
        ctx.translate(this.x, this.y);
        ctx.rotate(this.spin);
        ctx.drawImage(this.sprite, -d / 2, -d / 2, d, d);
        ctx.restore();
    }
}

return { Food };
}
