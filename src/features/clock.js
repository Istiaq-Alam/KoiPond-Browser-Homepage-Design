import { THEME } from '../shared/legacy-assets.js';
/* Light direction is read **every frame**, not destructured at load time.
 * It used to be `const [lx(), ly()] = THEME.light.dir`, fixed at load, so when
 * the light direction turned at run time nothing moved (shadows, ripples and
 * clock offset all ignored it) — the classic "I changed it and nothing happened".
 * This is a prerequisite for "light follows real time" (experiments/day-phase).
 * Note: THEME.light.dir must stay a **unit vector** — several places use it for
 * projections and offsets. */
const lx = () => THEME.light.dir[0];
const ly = () => THEME.light.dir[1];

export function createClock({ viewport }) {
let clockTime = '', clockDate = '', clockStamp = '';
function refreshClockText() {
    const d = new Date();
    const stamp = d.getFullYear() + '/' + d.getMonth() + '/' + d.getDate() + ' ' + d.getHours() + ':' + d.getMinutes();
    if (stamp === clockStamp) return;          // Recompute once a minute instead of formatting every frame
    clockStamp = stamp;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    clockTime = hh + ':' + mm;
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    clockDate = months[d.getMonth()] + ' ' + d.getDate() + '  ' + weekdays[d.getDay()];
}

function drawClock(g) {
    const T = THEME.clock;
    if (!T.show) return;
    refreshClockText();
    const short = Math.min(viewport.width, viewport.height);
    const tSize = short * T.timeSize;
    const dSize = tSize * T.dateSize;
    const gap = tSize * T.gap;
    // anchor is written as [vertical]-[horizontal] (top-center = top + centred)
    const [vert, horiz] = T.anchor.split('-');
    const mx = viewport.width * T.marginX, my = viewport.height * T.marginY;

    g.save();
    g.textBaseline = 'middle';
    g.textAlign = horiz === 'left' ? 'left' : (horiz === 'right' ? 'right' : 'center');
    const cx = horiz === 'left' ? mx : (horiz === 'right' ? viewport.width - mx : viewport.width / 2);

    // Time on top, date below; the whole block's height is used for the vertical anchor
    const blockH = tSize + gap + dSize;
    const top = vert === 'top' ? my : viewport.height - my - blockH;
    const timeY = top + tSize / 2;
    const dateY = top + tSize + gap + dSize / 2;

    // Shadow offset along the global light direction plus blur — the same light
    // as the fish shadows, so the clock feels like it belongs in this scene
    const off = short * T.shadowOffset;
    g.shadowColor = T.shadow + T.shadowAlpha + ')';
    g.shadowBlur = short * T.shadowBlur;
    g.shadowOffsetX = -lx() * off;      // Light comes from top-left → shadow falls to bottom-right
    g.shadowOffsetY = -ly() * off;

    const rf = short * 0.0022;
    g.save();
    g.shadowColor = 'transparent';
    g.fillStyle = 'rgba(150,220,215,0.20)';
    g.font = '600 ' + Math.round(tSize) + 'px ' + T.font;
    g.fillText(clockTime, cx - lx() * rf, timeY - ly() * rf);
    g.font = '400 ' + Math.round(dSize) + 'px ' + T.font;
    g.fillText(clockDate, cx - lx() * rf, dateY - ly() * rf);
    g.restore();

    g.fillStyle = T.color;
    g.font = '600 ' + Math.round(tSize) + 'px ' + T.font;
    g.fillText(clockTime, cx, timeY);
    g.font = '400 ' + Math.round(dSize) + 'px ' + T.font;
    g.fillText(clockDate, cx, dateY);
    g.restore();
}

return { draw: drawClock };
}
