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

export function createClock({ viewport, config }) {
let clockTime = '', clockDate = '', clockStamp = '';
let zoneFormatter = null, zoneFormatterKey = '';
function refreshClockText() {
    const d = new Date();
    // Include format and time zone in the stamp so either change updates the
    // text immediately instead of waiting for the next minute.
    const timezone = config && typeof config.clockTimezone === 'string' ? config.clockTimezone : '';
    const use24 = !config || Number(config.clockFormat) !== 0;
    const stamp = d.getFullYear() + '/' + d.getMonth() + '/' + d.getDate() + ' ' + d.getHours() + ':' + d.getMinutes()
        + '|' + (timezone || 'local') + (use24 ? ' 24' : ' 12');
    if (stamp === clockStamp) return;          // Recompute once a minute instead of formatting every frame
    clockStamp = stamp;

    // Local time is the default; a configured IANA zone uses DST-aware browser
    // formatting, and its date line follows the same zone as the time.
    let hours = d.getHours(), minutes = d.getMinutes(), day = d.getDate();
    let monthName = '', weekdayName = '';
    if (timezone) {
        if (timezone !== zoneFormatterKey) {
            zoneFormatterKey = timezone;
            try {
                zoneFormatter = new Intl.DateTimeFormat('en-US', {
                    timeZone: timezone, month: 'long', day: 'numeric', weekday: 'long',
                    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
                });
            } catch (e) { zoneFormatter = null; }
        }
        if (zoneFormatter) {
            const parts = {};
            for (const part of zoneFormatter.formatToParts(d)) parts[part.type] = part.value;
            if (parts.hour !== undefined && parts.minute !== undefined) {
                hours = Number(parts.hour) % 24;
                minutes = Number(parts.minute);
                day = Number(parts.day);
                monthName = parts.month;
                weekdayName = parts.weekday;
            }
        }
    }

    const mm = String(minutes).padStart(2, '0');
    let hh = String(hours).padStart(2, '0');
    let suffix = '';
    if (!use24) {
        hh = String(hours % 12 || 12);
        suffix = hours < 12 ? ' AM' : ' PM';
    }
    clockTime = hh + ':' + mm + suffix;
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    clockDate = monthName && weekdayName
        ? monthName + ' ' + day + '  ' + weekdayName
        : months[d.getMonth()] + ' ' + d.getDate() + '  ' + weekdays[d.getDay()];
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
