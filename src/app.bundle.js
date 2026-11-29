(() => {
  // src/pond/breeds.js
  var KOI_BREEDS = [
    // patches: several colour patches; each = { segs:[consecutive segment numbers], color, pw: relative body width (0–0.72) }
    //   A single patch looks like a sticker; two or three patches of different
    //   sizes and slightly different colours are what make it read as a koi.
    // net   scale-net strength (ajime / matsuba — the biggest texture differentiator)
    // sheen metallic lustre (bright-skinned varieties such as Ogon / Kujaku)
    // kuchi red lips (common on Kohaku)   edge red rim along the belly (the Asagi signature)
    {
      name: "Kohaku",
      body: "#f6f3ea",
      w: 0.25,
      net: 0.055,
      kuchi: "#e0562a",
      patches: [
        { segs: [1, 2], color: "#e0562a", pw: 0.6 },
        { segs: [6, 7], color: "#e34f24", pw: 0.46 }
      ]
    },
    {
      name: "Taisho Sanke",
      body: "#f6f3ea",
      w: 0.15,
      net: 0.055,
      patches: [
        { segs: [2, 3], color: "#dc4a20", pw: 0.58 },
        { segs: [4, 5], color: "#2a241c", pw: 0.28 },
        { segs: [7, 8], color: "#2a241c", pw: 0.22 }
      ]
    },
    {
      name: "Showa Sanke",
      body: "#3b352b",
      w: 0.09,
      net: 0.075,
      sheen: 0.14,
      patches: [
        { segs: [1, 2, 3], color: "#eae5d8", pw: 0.6 },
        { segs: [5, 6], color: "#d8441c", pw: 0.5 }
      ]
    },
    {
      name: "Shiro Bekko",
      body: "#f6f3ea",
      w: 0.11,
      net: 0.06,
      patches: [
        { segs: [2, 3], color: "#2a241c", pw: 0.4 },
        { segs: [6, 7], color: "#2a241c", pw: 0.34 }
      ]
    },
    {
      name: "Ogon",
      body: "#eab842",
      w: 0.14,
      net: 0.1,
      sheen: 0.3,
      patches: []
    },
    {
      name: "Kujaku",
      body: "#e0a83c",
      w: 0.08,
      net: 0.17,
      sheen: 0.26,
      patches: [{ segs: [3, 4, 5], color: "#d2571e", pw: 0.48 }]
    },
    {
      name: "Asagi",
      body: "#9db8c8",
      w: 0.08,
      net: 0.15,
      edge: "#c0483a",
      patches: []
    },
    {
      name: "Hi",
      body: "#dd5322",
      w: 0.1,
      net: 0.05,
      sheen: 0.15,
      patches: []
    }
  ];
  var ids = ["kohaku", "taisho-sanke", "showa-sanke", "shiro-bekko", "ogon", "kujaku", "asagi", "hi"];
  KOI_BREEDS.forEach((b, i) => {
    b.id = ids[i];
  });

  // src/pond/schools.js
  var SOLO_RATIO = 0.4;
  function createSchools({ viewport, config }) {
    const TRAIL_STEP = 7;
    const TRAIL_MAX = 1250;
    const QUEUE_LEN = 900;
    const SCHOOL_COUNT = 3;
    const SCHOOL_HOMES = [[0.2, 0.31], [0.8, 0.31], [0.5, 0.7]];
    const HOME_DRIFT_RATE = Math.PI * 2 / 900;
    const HOME_DRIFT_MUL = [1, 1.15, 0.85];
    function liveHome(s) {
      const p = s.homePhase || 0;
      const c = Math.cos(p), sn = Math.sin(p);
      const ox = s.homeX - 0.5, oy = s.homeY - 0.5;
      return {
        x: (0.5 + ox * c - oy * sn) * viewport.width,
        y: (0.5 + ox * sn + oy * c) * viewport.height
      };
    }
    const SCHOOL_PERCEIVE_K = 0.9;
    const SCHOOL_PERCEIVE_MIN = 70;
    const SEP_W = 1.8;
    const ALIGN_W = 1.4;
    const COH_W = 1.6;
    const MAX_STEER = 1.4;
    const schools = [];
    let schoolAssignCounter = 0;
    function buildSchools() {
      schools.length = 0;
      for (let i = 0; i < SCHOOL_COUNT; i++) {
        const h = SCHOOL_HOMES[i % SCHOOL_HOMES.length];
        schools.push({
          homeX: h[0],
          homeY: h[1],
          x: viewport.width * h[0],
          y: viewport.height * h[1],
          heading: Math.random() * Math.PI * 2,
          formHeading: 0,
          // Facing a wall, both tangents are equivalent; a fixed side per school
          // decides the direction, otherwise it jitters randomly.
          side: Math.random() < 0.5 ? 1 : -1,
          speed: 0.24 + Math.random() * 0.13,
          turnBias: 0,
          biasTimer: 2 + Math.random() * 3,
          homePhase: 0,
          // Drift phase (radians)
          homeDriftMul: HOME_DRIFT_MUL[i % HOME_DRIFT_MUL.length]
        });
        const s0 = schools[schools.length - 1];
        s0.formHeading = s0.heading;
        s0.trail = [{ x: s0.x, y: s0.y, a: 0 }];
        s0.arc = 0;
        s0.arcLive = 0;
        s0.curSpeed = s0.speed;
      }
    }
    const EDGE_MARGIN = 178;
    function edgeUrgency(px, py) {
      const d = Math.min(px, py, viewport.width - px, viewport.height - py);
      if (d >= EDGE_MARGIN) return 0;
      return Math.min(1, (EDGE_MARGIN - d) / EDGE_MARGIN);
    }
    function edgeNormal(x, y) {
      const dl = x, dr = viewport.width - x, dt2 = y, db = viewport.height - y;
      const m = Math.min(dl, dr, dt2, db);
      if (m > EDGE_MARGIN * 1.5) return null;
      if (m === dl) return { x: 1, y: 0 };
      if (m === dr) return { x: -1, y: 0 };
      if (m === dt2) return { x: 0, y: 1 };
      return { x: 0, y: -1 };
    }
    function trailPoint(s, back) {
      const T = s.trail;
      const n = T ? T.length : 0;
      if (n < 2) return null;
      const want = (s.arcLive !== void 0 ? s.arcLive : s.arc) - back;
      if (want <= T[0].a) {
        const dx = T[1].x - T[0].x, dy = T[1].y - T[0].y;
        const m = Math.hypot(dx, dy) || 1;
        return { x: T[0].x, y: T[0].y, tx: dx / m, ty: dy / m, ok: false };
      }
      for (let i = n - 1; i > 0; i--) {
        if (T[i - 1].a <= want && want <= T[i].a) {
          const seg = Math.max(1e-6, T[i].a - T[i - 1].a);
          const t = (want - T[i - 1].a) / seg;
          const dx = T[i].x - T[i - 1].x, dy = T[i].y - T[i - 1].y;
          const m = Math.hypot(dx, dy) || 1;
          return {
            x: T[i - 1].x + dx * t,
            y: T[i - 1].y + dy * t,
            tx: dx / m,
            ty: dy / m,
            ok: true
          };
        }
      }
      return null;
    }
    function updateSchools(dt) {
      const dtMult = dt * 60;
      for (let i = 0; i < schools.length; i++) {
        const s = schools[i];
        s.homePhase = (s.homePhase || 0) + HOME_DRIFT_RATE * s.homeDriftMul * dt;
        s.biasTimer -= dt;
        if (s.biasTimer <= 0) {
          s.turnBias = (Math.random() - 0.5) * 12e-4;
          s.biasTimer = 4 + Math.random() * 7;
        }
        const look = 240 + s.speed * 140;
        const px = s.x + Math.cos(s.heading) * look;
        const py = s.y + Math.sin(s.heading) * look;
        let turn = s.turnBias;
        let turnLimit = 0.012;
        const urgent = edgeUrgency(px, py);
        if (urgent <= 0 && s.escapeLock) {
          s.escapeLock = false;
          s.side = -s.side;
        }
        if (urgent > 0) {
          s.escapeLock = true;
          const n = edgeNormal(s.x, s.y);
          if (n) {
            const h = liveHome(s);
            const toH = Math.atan2(h.y - s.y, h.x - s.x);
            const want = toH + s.side * 0.85;
            const delta = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
            turn += delta * (0.75 + urgent * 0.85);
            turnLimit = 0.012 + urgent * 0.046;
          }
        }
        s.heading += Math.max(-turnLimit, Math.min(turnLimit, turn));
        s.formHeading += Math.atan2(Math.sin(s.heading - s.formHeading), Math.cos(s.heading - s.formHeading)) * Math.min(1, dt * 1.25);
        s.surgePhase = (s.surgePhase || 0) + dt * 0.45;
        const surge = 0.84 + 0.3 * (0.5 + 0.5 * Math.sin(s.surgePhase));
        s.x += Math.cos(s.heading) * s.speed * surge * dtMult;
        s.y += Math.sin(s.heading) * s.speed * surge * dtMult;
        s.curSpeed = s.speed * surge;
        if (!s.trail) {
          s.trail = [{ x: s.x, y: s.y, a: 0 }];
          s.arc = 0;
        }
        let tail = s.trail[s.trail.length - 1];
        let mv = Math.hypot(s.x - tail.x, s.y - tail.y);
        s.arcLive = tail.a + mv;
        if (mv >= TRAIL_STEP) {
          s.arc += mv;
          s.trail.push({ x: s.x, y: s.y, a: s.arc });
          while (s.trail.length > 2 && s.arc - s.trail[0].a > TRAIL_MAX) s.trail.shift();
          s.arcLive = s.arc;
        }
        s.x = Math.max(20, Math.min(viewport.width - 20, s.x));
        s.y = Math.max(20, Math.min(viewport.height - 20, s.y));
      }
    }
    return { schools, buildSchools, updateSchools, trailPoint, QUEUE_LEN, SOLO_RATIO, SCHOOL_COUNT, SCHOOL_PERCEIVE_K, SCHOOL_PERCEIVE_MIN, SEP_W, ALIGN_W, COH_W, MAX_STEER, nextSchool: () => schoolAssignCounter++ % SCHOOL_COUNT };
  }

  // src/pond/types.js
  var KOI_TYPE = {
    id: "koi",
    name: "Koi",
    segmentSpacing: 5,
    shape: null,
    speedMultiplier: 1,
    turnRadius: 2.5,
    soloRatio: SOLO_RATIO,
    collisionRadius: 0.115,
    collisionEnd: 9,
    breeds: KOI_BREEDS
  };
  function createFishTypes() {
    const types = /* @__PURE__ */ new Map();
    function register(definition) {
      const d = { ...KOI_TYPE, ...definition };
      if (!/^[a-z][a-z0-9-]*$/.test(d.id) || types.has(d.id)) throw new Error("Invalid or duplicate fish type: " + d.id);
      for (const key of ["segmentSpacing", "speedMultiplier", "turnRadius", "collisionRadius"]) {
        if (!Number.isFinite(d[key]) || d[key] <= 0) throw new Error("Invalid fish parameter: " + key);
      }
      if (!Number.isFinite(d.soloRatio) || d.soloRatio < 0 || d.soloRatio > 1) throw new Error("Invalid soloRatio");
      if (!Number.isInteger(d.collisionEnd) || d.collisionEnd < 1 || d.collisionEnd > 11) throw new Error("Invalid collisionEnd");
      if (!Array.isArray(d.breeds) || !d.breeds.length || d.breeds.some((b) => !b.id || !(b.w > 0))) throw new Error("Invalid breeds");
      if (d.draw !== void 0 && typeof d.draw !== "function") throw new Error("Invalid fish renderer");
      d.shape = d.shape ? Object.freeze({ ...d.shape }) : null;
      d.breeds = Object.freeze(d.breeds.map((b) => Object.freeze({ ...b })));
      types.set(d.id, Object.freeze(d));
    }
    register(KOI_TYPE);
    return {
      register,
      get(id) {
        if (!types.has(id)) throw new Error("Unknown fish type: " + id);
        return types.get(id);
      },
      list: () => [...types.values()]
    };
  }

  // src/core/settings.js
  var DEFAULT_SETTINGS = {
    // Master switch for the extension's new-tab experience. Off shows a small
    // paused page so the switch can always be turned back on; Chrome does not
    // allow an extension to re-enable itself after disabling itself.
    extensionEnabled: true,
    // Nobody calls wallpaperPropertyListener in a plain browser, so the defaults
    // have to look right on their own. The time this was set to 0, the page was
    // nothing but an empty pond — the host pushes real values, but a default is
    // still what a browser user sees.
    fishCount: 80,
    useGpuCaustics: true,
    useGpuRipples: true,
    waterHue: 195,
    fishSpeed: 1.5,
    enableCaustics: true,
    enableFeeding: true,
    shyFish: true,
    fishSize: 1.45,
    rippleStrength: 1,
    // Weather (2026-09-26): 0 = clear, 1 = rain (overcast was dropped by user
    // decision). This is a **numeric index** because both the WPE combo and the
    // Lively dropdown hand back numbers, not strings.
    // The default of 0 reproduces today's frame-for-frame look (see the notes in
    // core/environment.js).
    weather: 0,
    // Idle events (2026-09-26): leaves and petals when nobody is interacting.
    // On by default — it changes no existing behaviour (its own random stream,
    // its own ripple pool) and only adds a few things to the weather layer.
    idleEvents: true,
    // Clock: the time/date line in the top-right of the pond. On by default
    // because it belongs with "light follows real time". Anyone who does not
    // want text on their wallpaper can turn it off in the host properties panel
    // or the in-page settings panel (it only stops drawing; nothing is unloaded).
    showClock: true,
    // Clock format: 1 = 24-hour (13:30), 0 = 12-hour (1:30 PM). The default keeps
    // the original 24-hour look; change it in the in-page settings panel or host.
    clockFormat: 1,
    // Time zone for the clock: '' follows the desktop's local time; any IANA
    // zone (for example 'Asia/Tokyo') shows that zone's time and date instead.
    clockTimezone: "",
    // Name used by the greeting heading above the search bar. A browser page
    // cannot read the desktop's user name, so this stays empty until it is typed
    // in the settings panel; the greeting then simply drops the name.
    userName: "",
    // Web search engine used by the top search bar. The bar supplies the picker;
    // unknown saved values fall back to Google without breaking the page.
    searchEngine: "google",
    // Day phases (2026-09-26): make sky colour and light direction follow the
    // real clock. **On by default** (user decision) — it agrees with the clock in
    // the pond (at 22:07 the water really does look like night). Turn it off in
    // the host panel if you prefer a fixed look.
    dayCycle: true,
    // Frame-rate cap (0 = unlimited). Pushed by the host: WE sends it through
    // applyGeneralProperties({fps}); see core/loop.js and platform/properties.js.
    fps: 0,
    // Lowest fraction of full resolution the adaptive renderer may drop to
    // (0.2–1, 0 = use the device profile's own floor). The renderer measures
    // frame pace and trades sharpness for speed down to this bound, so lowering
    // it is how a slow machine gets a smoother pond at the cost of some blur.
    qualityFloor: 0,
    // Night dimming multiplier (0–1.3, 1.0 = the current look). "Too dark at
    // night" is the biggest taste disagreement around this feature, so it gets
    // its own fine-grained control.
    nightDim: 1
  };
  function createSettings() {
    return { ...DEFAULT_SETTINGS };
  }

  // src/core/loop.js
  function createLoop({ update, draw, paused = () => false, fpsLimit = () => 0 }) {
    let request = null, last = 0, running = false;
    function tick(now) {
      if (!running) return;
      if (!last) {
        last = now;
        if (!paused()) {
          update(0);
          draw();
        }
        request = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1e3));
      const limit = Math.max(0, Number(fpsLimit()) || 0);
      if (limit > 0 && dt < 1 / limit) {
        request = requestAnimationFrame(tick);
        return;
      }
      last = now;
      if (!paused()) {
        update(dt);
        draw();
      }
      if (running) request = requestAnimationFrame(tick);
    }
    return {
      start() {
        if (running) return;
        running = true;
        last = 0;
        request = requestAnimationFrame(tick);
      },
      stop() {
        running = false;
        if (request !== null) cancelAnimationFrame(request);
        request = null;
        last = 0;
      }
    };
  }

  // src/core/layers.js
  var LAYERS = Object.freeze([
    { id: "floor", target: "under", desc: "Pond floor and bottom texture" },
    { id: "hud", target: "under", desc: 'Interface layer "under the water" (clock/subtitles)' },
    { id: "food", target: "under", desc: "Food pellets" },
    { id: "creatures", target: "under", desc: "Fish and other creatures (sorted by depth)" },
    { id: "surface", target: "main", desc: "Water displacement and refraction" },
    { id: "light", target: "main", desc: "Caustics and light" },
    { id: "farTint", target: "main", desc: "Far-field tint (darkens the distance)" },
    { id: "weather", target: "main", desc: "Foreground particles: rain, leaves, petals" },
    { id: "ripples", target: "main", desc: "Cursor ripples" },
    { id: "ui", target: "main", desc: "Overlay UI (names, entry buttons)" }
  ]);
  var LAYER_IDS = new Set(LAYERS.map((l) => l.id));
  function createLayerSet() {
    const lists = new Map(LAYERS.map((l) => [l.id, []]));
    function add(layerId, draw) {
      if (!lists.has(layerId)) throw new Error("Unknown draw layer: " + layerId);
      if (typeof draw !== "function") throw new Error("Layer draw must be a function");
      lists.get(layerId).push(draw);
      return () => {
        const list = lists.get(layerId);
        const i = list.indexOf(draw);
        if (i >= 0) list.splice(i, 1);
      };
    }
    return {
      add,
      /** Walk one layer in its fixed order (called by the renderer every frame) */
      draw(layerId, ctx) {
        const list = lists.get(layerId);
        if (!list) throw new Error("Unknown draw layer: " + layerId);
        for (let i = 0; i < list.length; i++) list[i](ctx);
      },
      count: (layerId) => (lists.get(layerId) || []).length,
      layerIds: () => [...LAYER_IDS],
      /** Self-check: every layer is in the table and every target is valid */
      inspect: () => LAYERS.map((l) => ({ ...l, contributors: lists.get(l.id).length }))
    };
  }

  // src/shared/legacy-assets.js
  var { THEME, KOI_SHAPE, WaterGL } = globalThis.KoiShared;

  // src/shared/math.js
  function shadeColor(hex, amt) {
    let n = parseInt(hex.slice(1), 16);
    let r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    if (amt >= 0) {
      r += (255 - r) * amt;
      g += (255 - g) * amt;
      b += (255 - b) * amt;
    } else {
      r *= 1 + amt;
      g *= 1 + amt;
      b *= 1 + amt;
    }
    return "rgb(" + Math.round(r) + "," + Math.round(g) + "," + Math.round(b) + ")";
  }
  function varyHexColor(hex, amt) {
    let n = parseInt(hex.slice(1), 16);
    let r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    if (amt >= 0) {
      r += (255 - r) * amt;
      g += (255 - g) * amt;
      b += (255 - b) * amt;
    } else {
      r *= 1 + amt;
      g *= 1 + amt;
      b *= 1 + amt;
    }
    const part = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
    return "#" + part(r) + part(g) + part(b);
  }
  function hexRgba(hex, alpha) {
    let n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + alpha + ")";
  }
  function mixHex(a, b, t) {
    let na = parseInt(a.slice(1), 16), nb = parseInt(b.slice(1), 16);
    let r = Math.round((na >> 16 & 255) + ((nb >> 16 & 255) - (na >> 16 & 255)) * t);
    let g = Math.round((na >> 8 & 255) + ((nb >> 8 & 255) - (na >> 8 & 255)) * t);
    let bl = Math.round((na & 255) + ((nb & 255) - (na & 255)) * t);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
  }
  function traceSmooth(ctx, pts) {
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      let mx = (pts[i][0] + pts[i + 1][0]) / 2;
      let my = (pts[i][1] + pts[i + 1][1]) / 2;
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    let last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
  function distanceSq(a, b) {
    let dx = a.x - b.x;
    let dy = a.y - b.y;
    return dx * dx + dy * dy;
  }
  function mulberry32(a) {
    return function() {
      a |= 0;
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // src/core/environment.js
  function createEnvironment({ config, transition, seed = 2654435769 } = {}) {
    const T = THEME.weather || { order: ["clear"], transition: 3.5, rainFade: 1, clear: { causticAlpha: 1, grade: "#000000", gradeAlpha: 0, rain: null } };
    const order = T.order;
    const presetOf = (i) => T[order[Math.max(0, Math.min(order.length - 1, i))]] || T.clear;
    const NEUTRAL_DAY = Object.freeze({ causticMul: 1, dim: 0, grade: "#ffffff", lm: 1 });
    let day = NEUTRAL_DAY;
    function setDayPhase(next) {
      if (!next) {
        day = NEUTRAL_DAY;
        return day;
      }
      day = {
        causticMul: Number.isFinite(next.causticMul) ? next.causticMul : 1,
        dim: Number.isFinite(next.dim) ? next.dim : 0,
        grade: typeof next.grade === "string" ? next.grade : "#ffffff",
        lm: Number.isFinite(next.lm) ? next.lm : 1
      };
      return day;
    }
    let index = Number(config == null ? void 0 : config.weather) || 0;
    let target = index;
    let rainAmount = presetOf(target).rain ? 1 : 0;
    let clock = 0;
    const rng = mulberry32(seed);
    const range = (a, b) => a + rng() * (b - a);
    function setWeather(next) {
      let i = typeof next === "string" ? order.indexOf(next) : Number(next);
      if (!Number.isFinite(i) || i < 0) i = 0;
      if (typeof next === "string" && i < 0) throw new Error("Unknown weather: " + next);
      target = Math.max(0, Math.min(order.length - 1, Math.round(i)));
      return target;
    }
    function update(dt) {
      var _a, _b;
      if (!(dt > 0)) return;
      clock += dt;
      const trans = (_a = transition != null ? transition : T.transition) != null ? _a : 3.5;
      const step = dt / Math.max(1e-3, trans);
      if (index < target) index = Math.min(target, index + step);
      else if (index > target) index = Math.max(target, index - step);
      const wantRain = presetOf(target).rain ? 1 : 0;
      const rStep = dt / Math.max(1e-3, (_b = T.rainFade) != null ? _b : 1.1);
      if (rainAmount < wantRain) rainAmount = Math.min(wantRain, rainAmount + rStep);
      else if (rainAmount > wantRain) rainAmount = Math.max(wantRain, rainAmount - rStep);
    }
    function lerped() {
      const i0 = Math.floor(index), i1 = Math.min(order.length - 1, i0 + 1), f = index - i0;
      const a = presetOf(i0), b = presetOf(i1);
      return {
        causticAlpha: a.causticAlpha + (b.causticAlpha - a.causticAlpha) * f,
        grade: f <= 0 ? a.grade : mixHex(a.grade, b.grade, f),
        gradeAlpha: a.gradeAlpha + (b.gradeAlpha - a.gradeAlpha) * f,
        rain: presetOf(target).rain
      };
    }
    const hex2rgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
    const rgb2hex = (a) => "#" + a.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
    function composeGrade(aw, cw, ad, cd) {
      if (aw <= 1e-3 && ad <= 1e-3) return { color: "#ffffff", alpha: 0 };
      const A = hex2rgb(cw), D = hex2rgb(cd);
      const f = [0, 1, 2].map((i) => (1 - aw + aw * A[i]) * (1 - ad + ad * D[i]));
      const a = 1 - (1 - aw) * (1 - ad);
      if (a <= 1e-3) return { color: "#ffffff", alpha: 0 };
      const c = f.map((v) => (v - (1 - a)) / a);
      return { color: rgb2hex(c), alpha: a };
    }
    function rainSpawnCount() {
      const r = presetOf(target).rain;
      if (!r || !r.streak || rainAmount <= 0) return 0;
      return Math.round((r.streak.perSec || 0) * rainAmount);
    }
    return {
      setWeather,
      update,
      get name() {
        return order[Math.round(target)];
      },
      get index() {
        return index;
      },
      get targetIndex() {
        return target;
      },
      get settled() {
        return Math.abs(index - target) < 1e-3;
      },
      get rainAmount() {
        return rainAmount;
      },
      setDayPhase,
      /** Total light = weather attenuation × day-phase caustic multiplier × day-phase layer multiplier
       *  (all three are "how much light is left", multiplied together once) */
      get causticAlpha() {
        return lerped().causticAlpha * day.causticMul * day.lm;
      },
      /** Weather grade × day grade → one exactly composed grade (see composeGrade) */
      get grade() {
        return composeGrade(lerped().gradeAlpha, lerped().grade, day.dim, day.grade);
      },
      get dayPhase() {
        return day;
      },
      rainSpawnCount,
      rng,
      range,
      inspect: () => ({
        name: order[Math.round(target)],
        index,
        target,
        rainAmount,
        settled: Math.abs(index - target) < 1e-3,
        causticAlpha: lerped().causticAlpha * day.causticMul * day.lm,
        grade: composeGrade(lerped().gradeAlpha, lerped().grade, day.dim, day.grade).color,
        gradeAlpha: composeGrade(lerped().gradeAlpha, lerped().grade, day.dim, day.grade).alpha,
        weatherCausticAlpha: lerped().causticAlpha,
        day: { ...day },
        clock,
        order: [...order]
      })
    };
  }

  // src/core/device-profile.js
  function createDeviceProfile(win = window) {
    const nav = win.navigator || {};
    const connection = nav.connection || {};
    const dpr = win.devicePixelRatio || 1;
    const memory = Number(nav.deviceMemory) || 0;
    const cores = Number(nav.hardwareConcurrency) || 0;
    const saveData = !!connection.saveData;
    const slowNetwork = /^(slow-)?2g$/.test(String(connection.effectiveType || ""));
    const coarse = !!(win.matchMedia && win.matchMedia("(pointer: coarse)").matches);
    const compact = Math.min(win.innerWidth || 1920, win.innerHeight || 1080) < 720;
    let score = 3;
    if (memory && memory <= 2) score -= 2;
    else if (memory && memory <= 4) score -= 1;
    if (cores && cores <= 2) score -= 2;
    else if (cores && cores <= 4) score -= 1;
    if (saveData || slowNetwork) score -= 2;
    if (dpr >= 2.5) score -= 1;
    if (coarse) score -= 1;
    if (compact) score -= 1;
    const tier = score >= 3 ? "high" : score >= 1 ? "mid" : "low";
    const tiers = {
      high: { dprCap: 2, quality: 1, minQuality: 0.6, fpsCap: 0 },
      mid: { dprCap: 1.75, quality: 1, minQuality: 0.5, fpsCap: 0 },
      // A pond is ambient, so it does not need every refresh. 30 is chosen
      // deliberately: the loop drops whole frames, so a cap between 30 and 60
      // on a 60 Hz panel would still land on 30 — better to say so. 0 means
      // "run at the monitor's rate".
      low: { dprCap: 1.25, quality: 0.8, minQuality: 0.5, fpsCap: 30 }
    };
    return {
      tier,
      score,
      signals: { memory, cores, dpr, saveData, slowNetwork, coarse, compact },
      ...tiers[tier]
    };
  }

  // src/core/feature-registry.js
  function createFeatureRegistry({ context, layers, input }) {
    const features = /* @__PURE__ */ new Map();
    function register({ id, create, enabled = true, title }) {
      if (!/^[a-zA-Z][\w-]*$/.test(String(id || ""))) throw new Error("Invalid feature id: " + id);
      if (features.has(id)) throw new Error("Duplicate feature: " + id);
      if (typeof create !== "function") throw new Error("Feature needs a create(ctx): " + id);
      const instance = create(context) || {};
      const detach = [];
      if (instance.layers) {
        for (const [layerId, draw] of Object.entries(instance.layers)) detach.push(layers.add(layerId, draw));
      }
      if (instance.interactions) {
        for (const [name, handler] of Object.entries(instance.interactions)) detach.push(input.register(name, handler));
      }
      const entry = { id, title: title || id, instance, enabled: enabled !== false, detach };
      features.set(id, entry);
      if (typeof instance.setEnabled === "function") instance.setEnabled(entry.enabled);
      return () => unregister(id);
    }
    function unregister(id) {
      var _a, _b;
      const entry = features.get(id);
      if (!entry) return false;
      entry.detach.forEach((fn) => fn());
      (_b = (_a = entry.instance).dispose) == null ? void 0 : _b.call(_a);
      features.delete(id);
      return true;
    }
    function setEnabled(id, on) {
      var _a, _b;
      const entry = features.get(id);
      if (!entry) throw new Error("Unknown feature: " + id);
      entry.enabled = !!on;
      (_b = (_a = entry.instance).setEnabled) == null ? void 0 : _b.call(_a, entry.enabled);
    }
    function get(id) {
      var _a;
      return (_a = features.get(id)) == null ? void 0 : _a.instance;
    }
    function isEnabled(id) {
      const e = features.get(id);
      if (!e) return false;
      return e.enabled;
    }
    function updater() {
      return (dt) => {
        for (const e of features.values()) {
          const active = e.enabled || e.instance.settleWhileDisabled === true;
          if (active && typeof e.instance.update === "function") e.instance.update(dt);
        }
      };
    }
    function dispose() {
      [...features.keys()].forEach(unregister);
    }
    return {
      register,
      unregister,
      setEnabled,
      get,
      isEnabled,
      updater,
      dispose,
      has: (id) => features.has(id),
      list: () => [...features.keys()],
      inspect: () => [...features.values()].map((e) => ({ id: e.id, enabled: e.enabled }))
    };
  }

  // src/pond/creature-registry.js
  function createCreatureRegistry({ types }) {
    const kinds = /* @__PURE__ */ new Map();
    function register({ id, create, title, exports = {} }) {
      if (!/^[a-z][a-z0-9-]*$/.test(String(id || ""))) throw new Error("Invalid creature kind id: " + id);
      if (kinds.has(id)) throw new Error("Duplicate creature kind: " + id);
      if (typeof create !== "function") throw new Error("Creature kind needs a create(): " + id);
      kinds.set(id, Object.freeze({ id, title: title || id, create, exports: Object.freeze({ ...exports }) }));
      return () => kinds.delete(id);
    }
    function spawn(typeId, opts = {}) {
      const type = types.get(typeId);
      const kindId = type.creature || "koi-fish";
      const kind = kinds.get(kindId);
      if (!kind) throw new Error(`Fish type "${typeId}" needs creature kind "${kindId}" \u2014 register it first`);
      const creature = kind.create(type, opts);
      if (!creature || typeof creature.update !== "function" || typeof creature.draw !== "function") {
        throw new Error(`Creature kind "${kindId}" must return an object with update(dt) and draw(ctx)`);
      }
      if (!Number.isFinite(creature.depth)) throw new Error(`Creature kind "${kindId}" must set a numeric depth`);
      if (creature.collision && typeof creature.translate !== "function") {
        throw new Error(`Creature kind "${kindId}" declares collision but has no translate(dx, dy)`);
      }
      return creature;
    }
    return {
      register,
      spawn,
      has: (id) => kinds.has(id),
      /** Extra exports from a kind (e.g. koi exposes the Koi class so custom fish can extend it) */
      exports: (id) => {
        var _a;
        return ((_a = kinds.get(id)) == null ? void 0 : _a.exports) || {};
      },
      kindOf: (typeId) => types.get(typeId).creature || "koi-fish",
      list: () => [...kinds.keys()]
    };
  }

  // src/pond/population.js
  function createPopulation({ list, registry, config, stockTypeId = "koi", onAfterSync = () => {
  } }) {
    function spawnStock() {
      const creature = registry.spawn(stockTypeId, { origin: "stock" });
      creature.origin = "stock";
      return creature;
    }
    function syncStock() {
      const stock = list.filter((e) => e.origin === "stock");
      while (stock.length < config.fishCount) stock.push(spawnStock());
      stock.length = Math.min(stock.length, config.fishCount);
      const others = list.filter((e) => e.origin !== "stock");
      list.splice(0, list.length, ...stock, ...others);
      onAfterSync();
    }
    function spawn(typeId, opts = {}) {
      const creature = registry.spawn(typeId, { origin: opts.origin || "spawned", ...opts });
      list.push(creature);
      return creature;
    }
    function countBy(origin) {
      return list.filter((e) => e.origin === origin).length;
    }
    return { syncStock, spawn, countBy, counts: () => ({ stock: countBy("stock"), spawned: countBy("spawned"), custom: countBy("custom"), total: list.length }) };
  }

  // src/pond/shape.js
  function capsuleEnds(c) {
    const col = c && c.collision;
    if (!col || col.shape !== "capsule") return null;
    const S = c.segments;
    const end = col.end;
    if (!Array.isArray(S) || !S[0] || !S[end]) return null;
    return [S[0].x, S[0].y, S[end].x, S[end].y];
  }
  function bodyCenter(c) {
    const e = capsuleEnds(c);
    if (e) return [(e[0] + e[2]) * 0.5, (e[1] + e[3]) * 0.5];
    return [c.x, c.y];
  }

  // src/pond/collisions.js
  function createCollisions({ kois, config }) {
    function segSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
      const ux = bx - ax, uy = by - ay;
      const vx = dx - cx, vy = dy - cy;
      const wx = ax - cx, wy = ay - cy;
      const a = ux * ux + uy * uy, b = ux * vx + uy * vy, c = vx * vx + vy * vy;
      const d = ux * wx + uy * wy, e = vx * wx + vy * wy;
      const D = a * c - b * b;
      let sc, tc;
      if (D < 1e-9) {
        sc = 0;
        tc = c > 1e-9 ? e / c : 0;
      } else {
        sc = (b * e - c * d) / D;
        tc = (a * e - b * d) / D;
      }
      sc = Math.max(0, Math.min(1, sc));
      tc = Math.max(0, Math.min(1, tc));
      tc = c > 1e-9 ? Math.max(0, Math.min(1, (b * sc + e) / c)) : 0;
      sc = a > 1e-9 ? Math.max(0, Math.min(1, (b * tc - d) / a)) : 0;
      const px = ax + ux * sc, py = ay + uy * sc;
      const qx = cx + vx * tc, qy = cy + vy * tc;
      return { d: Math.hypot(px - qx, py - qy), nx: px - qx, ny: py - qy };
    }
    function pointSegDist(px, py, ax, ay, bx, by) {
      const ux = bx - ax, uy = by - ay;
      const L = ux * ux + uy * uy;
      let t = L > 1e-9 ? ((px - ax) * ux + (py - ay) * uy) / L : 0;
      t = Math.max(0, Math.min(1, t));
      const qx = ax + ux * t, qy = ay + uy * t;
      return { d: Math.hypot(px - qx, py - qy), nx: px - qx, ny: py - qy };
    }
    const COLLIDE_RELAX = 14;
    function contact(A, B) {
      const ca = A.collision, cb = B.collision;
      if (!ca || !cb) return null;
      const ea = capsuleEnds(A), eb = capsuleEnds(B);
      if (ca.shape === "capsule" && cb.shape === "capsule") {
        if (!ea || !eb) return null;
        return segSegDist(...ea, ...eb);
      }
      if (ca.shape === "capsule" && cb.shape === "circle") {
        if (!ea) return null;
        return pointSegDist(B.x, B.y, ...ea);
      }
      if (ca.shape === "circle" && cb.shape === "capsule") {
        if (!eb) return null;
        const r = pointSegDist(A.x, A.y, ...eb);
        return { d: r.d, nx: -r.nx, ny: -r.ny };
      }
      if (ca.shape === "circle" && cb.shape === "circle") {
        return { d: Math.hypot(A.x - B.x, A.y - B.y), nx: A.x - B.x, ny: A.y - B.y };
      }
      return null;
    }
    function resolveFishCollisions(dt) {
      if (kois.length < 2) return;
      const relax = Math.min(1, 1 - Math.exp(-COLLIDE_RELAX * dt));
      for (let iter = 0; iter < 8; iter++)
        for (let i = 0; i < kois.length; i++) {
          const A = kois[i];
          const ca = A.collision;
          if (!ca) continue;
          const ra = ca.r, halfA = ca.half || 0;
          for (let j = i + 1; j < kois.length; j++) {
            const B = kois[j];
            const cb = B.collision;
            if (!cb) continue;
            const reach = (halfA + (cb.half || 0)) * 2 + ra + cb.r;
            const hx = A.x - B.x, hy = A.y - B.y;
            if (hx * hx + hy * hy > reach * reach) continue;
            const res = contact(A, B);
            if (!res) continue;
            let dMin = res.d, nx, ny;
            if (dMin > 1e-4) {
              nx = res.nx / dMin;
              ny = res.ny / dMin;
            } else {
              const [ax, ay] = bodyCenter(A);
              const [bx, by] = bodyCenter(B);
              let ex = ax - bx, ey = ay - by;
              let el = Math.hypot(ex, ey);
              if (el < 1e-4) {
                ex = -Math.sin(A.heading || 0);
                ey = Math.cos(A.heading || 0);
                el = 1;
              }
              nx = ex / el;
              ny = ey / el;
              dMin = 0;
            }
            const overlap = ra + cb.r - dMin;
            if (overlap <= 0) continue;
            const corr = overlap * relax;
            const mA = A.sizeMul, mB = B.sizeMul, ms = mA + mB;
            const wA = mB / ms, wB = mA / ms;
            A.translate(nx * corr * wA, ny * corr * wA);
            B.translate(-nx * corr * wB, -ny * corr * wB);
          }
        }
    }
    return { resolveFishCollisions };
  }

  // src/pond/food.js
  function createFood({}) {
    const PELLET_SPRITES = [];
    (function buildPelletSprites() {
      const S = 32;
      for (let v = 0; v < 5; v++) {
        const c = document.createElement("canvas");
        c.width = c.height = S;
        const g = c.getContext("2d");
        const pad = 5.5 + Math.random() * 3.5;
        const jit = () => (Math.random() - 0.5) * 7;
        const pts = [
          [pad + jit(), pad + jit()],
          [S - pad + jit(), pad + jit()],
          [S - pad + jit(), S - pad + jit()],
          [pad + jit(), S - pad + jit()]
        ];
        const grd = g.createLinearGradient(0, 0, S, S);
        grd.addColorStop(0, "#cfb089");
        grd.addColorStop(0.55, "#b8946a");
        grd.addColorStop(1, "#9c7952");
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < 4; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.closePath();
        g.fillStyle = grd;
        g.fill();
        g.lineJoin = "round";
        g.lineWidth = 3.4;
        g.strokeStyle = grd;
        g.stroke();
        g.beginPath();
        g.ellipse(S * 0.38, S * 0.33, S * 0.13, S * 0.085, -0.5, 0, Math.PI * 2);
        g.fillStyle = "rgba(244,232,212,0.45)";
        g.fill();
        PELLET_SPRITES.push(c);
      }
    })();
    class Food {
      constructor(x, y) {
        this.x = x;
        this.y = y;
        this.radius = 1.9 + Math.random() * 1.4;
        this.sprite = PELLET_SPRITES[Math.random() * PELLET_SPRITES.length | 0];
        this.spin = Math.random() * Math.PI * 2;
        this.life = 1e3;
        this.pop = 1;
        this.sink = 0;
        this.sinkRate = 0.1 + Math.random() * 0.08;
        const a = Math.random() * Math.PI * 2;
        this.dvx = Math.cos(a) * (0.1 + Math.random() * 0.18);
        this.dvy = Math.sin(a) * (0.06 + Math.random() * 0.12);
        this.swirl = Math.random() * Math.PI * 2;
      }
      update(dt) {
        let dtMult = dt * 60;
        this.life -= 1 * dtMult;
        if (this.pop > 0) this.pop = Math.max(0, this.pop - dt * 4.5);
        if (this.sink < 1) {
          this.sink = Math.min(1, this.sink + dt * this.sinkRate);
          this.swirl += dt * 0.6;
          this.x += (this.dvx + Math.cos(this.swirl) * 0.06) * dtMult;
          this.y += (this.dvy + Math.sin(this.swirl * 0.8) * 0.05) * dtMult;
        }
      }
      draw(ctx) {
        let fade = this.life < 90 ? Math.max(0, this.life / 90) : 1;
        let deep = this.sink;
        let d = this.radius * 2 * (1 + this.pop * 0.55) * (0.55 + 0.45 * fade) * (1 - deep * 0.3);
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

  // src/pond/simulation.js
  function createSimulation({ kois, foods, schoolSystem, resolveFishCollisions, extraUpdate = () => {
  } }) {
    return { update(dt) {
      schoolSystem.updateSchools(dt);
      for (let i = foods.length - 1; i >= 0; i--) {
        foods[i].update(dt);
        if (foods[i].life <= 0) foods.splice(i, 1);
      }
      for (const entity of kois) entity.update(dt);
      extraUpdate(dt);
      resolveFishCollisions(dt);
    } };
  }

  // src/render/fish-skin.js
  function noseColorOf(img) {
    try {
      const c = document.createElement("canvas");
      c.width = 6;
      c.height = 24;
      const x = c.getContext("2d");
      x.drawImage(img, 0, 0, 6, img.naturalHeight, 0, 0, 6, 24);
      const d = x.getImageData(0, 0, 6, 24).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 40) continue;
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
        n++;
      }
      if (!n) return "#ffffff";
      return "rgb(" + Math.round(r / n) + "," + Math.round(g / n) + "," + Math.round(b / n) + ")";
    } catch (e) {
      return "#ffffff";
    }
  }
  function buildSmoothNormals(at, N, win) {
    const px = new Float64Array(N + 1), py = new Float64Array(N + 1);
    const sx = new Float64Array(N + 1), sy = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const p = at(i / N);
      px[i] = p.x;
      py[i] = p.y;
    }
    for (let i = 0; i <= N; i++) {
      let ax = 0, ay = 0, c = 0;
      for (let k = -win; k <= win; k++) {
        const j = i + k < 0 ? 0 : i + k > N ? N : i + k;
        ax += px[j];
        ay += py[j];
        c++;
      }
      sx[i] = ax / c;
      sy[i] = ay / c;
    }
    const nx = new Float64Array(N + 1), ny = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const a = i - 2 < 0 ? 0 : i - 2, b = i + 2 > N ? N : i + 2;
      const dx = sx[b] - sx[a], dy = sy[b] - sy[a];
      const m = Math.hypot(dx, dy) || 1;
      nx[i] = -dy / m;
      ny[i] = dx / m;
    }
    return function(u) {
      const f = u <= 0 ? 0 : u >= 1 ? N : u * N;
      const i = Math.floor(f), t = f - i, j = i + 1 > N ? N : i + 1;
      return { nx: nx[i] + (nx[j] - nx[i]) * t, ny: ny[i] + (ny[j] - ny[i]) * t };
    };
  }
  function drawSkinOnBody(ctx, at, BS, W, maxHalf, img, nose, noseW, capDepth) {
    const TW = img.naturalWidth, TH = img.naturalHeight;
    const K = 40;
    const OVER_MIN_PX = 1.4, OVER_MAX_T = 8;
    const nrm = buildSmoothNormals(at, 200, 6);
    if (nose) {
      const XCAP = Math.min(TW, 14), NC = 4;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(nose.x - nose.nx * noseW, nose.y - nose.ny * noseW);
      for (let j = 1; j <= 5; j++) {
        const a = -Math.PI / 2 + Math.PI * (j / 6);
        ctx.lineTo(
          nose.x + nose.nx * Math.sin(a) * noseW - nose.tx * Math.cos(a) * capDepth,
          nose.y + nose.ny * Math.sin(a) * noseW - nose.ty * Math.cos(a) * capDepth
        );
      }
      ctx.closePath();
      ctx.clip();
      for (let i2 = 0; i2 < NC; i2++) {
        const r0 = i2 / NC, r1 = (i2 + 1) / NC;
        const x0 = XCAP * r0, x1 = XCAP * r1;
        const f0 = 1 - r0, f1 = 1 - r1;
        const Ax = nose.x - nose.nx * noseW - nose.tx * f0 * capDepth, Ay = nose.y - nose.ny * noseW - nose.ty * f0 * capDepth;
        const Bx = nose.x - nose.nx * noseW - nose.tx * f1 * capDepth, By = nose.y - nose.ny * noseW - nose.ty * f1 * capDepth;
        const Cx = nose.x + nose.nx * noseW - nose.tx * f0 * capDepth, Cy = nose.y + nose.ny * noseW - nose.ty * f0 * capDepth;
        const yA = 0, yC = TH;
        const ax = (Bx - Ax) / (x1 - x0), ay = (By - Ay) / (x1 - x0);
        const bx = (Cx - Ax) / (yC - yA), by = (Cy - Ay) / (yC - yA);
        const ox = Ax - ax * x0 - bx * yA, oy = Ay - ay * x0 - by * yA;
        ctx.save();
        ctx.transform(ax, ay, bx, by, ox, oy);
        ctx.drawImage(img, x0, 0, x1 - x0, TH, x0, 0, x1 - x0, TH);
        ctx.restore();
      }
      ctx.restore();
    }
    for (let i = 0; i < K; i++) {
      const u0 = i / K, u1 = (i + 1) / K;
      const bw0 = KOI_SHAPE.bwAtU(u0), bw1 = KOI_SHAPE.bwAtU(u1);
      const p0 = at(bw0 * BS), p1 = at(bw1 * BS);
      const n0 = nrm(bw0 * BS), n1 = nrm(bw1 * BS);
      const w0 = W(bw0) * maxHalf, w1 = W(bw1) * maxHalf;
      let mnx = n0.nx + n1.nx, mny = n0.ny + n1.ny;
      const mn = Math.hypot(mnx, mny) || 1;
      mnx /= mn;
      mny /= mn;
      const wm = w0 > w1 ? w0 : w1;
      const Ax = p0.x - mnx * wm, Ay = p0.y - mny * wm;
      const Bx = p1.x - mnx * wm, By = p1.y - mny * wm;
      const Cx = p0.x + mnx * wm, Cy = p0.y + mny * wm;
      const xA = u0 * TW, xB = u1 * TW, yA = 0, yC = TH;
      const ax = (Bx - Ax) / (xB - xA), ay = (By - Ay) / (xB - xA);
      const bx = (Cx - Ax) / (yC - yA), by = (Cy - Ay) / (yC - yA);
      const ox = Ax - ax * xA - bx * yA, oy = Ay - ay * xA - by * yA;
      ctx.save();
      ctx.transform(ax, ay, bx, by, ox, oy);
      const ov = Math.min(OVER_MAX_T, OVER_MIN_PX / Math.max(0.05, Math.abs(ax)));
      const sx0 = Math.max(0, xA - ov), sx1 = Math.min(TW, xB + ov);
      if (sx1 > sx0) ctx.drawImage(img, sx0, 0, sx1 - sx0, TH, sx0, 0, sx1 - sx0, TH);
      ctx.restore();
    }
  }

  // src/render/fish-renderer.js
  var lx = () => THEME.light.dir[0];
  var ly = () => THEME.light.dir[1];
  var WATER_TINT = THEME.water.tint;
  var koiWidth = KOI_SHAPE.koiWidth;
  var traceClosedSmooth = KOI_SHAPE.traceClosedSmooth;
  function createFishRenderer({ config }) {
    const FISH_SCALES = false;
    const BODY_STEPS = 32;
    const SHADOW_STEPS = 11;
    const renderCache = /* @__PURE__ */ new WeakMap();
    function cacheOf(fish) {
      let c = renderCache.get(fish);
      if (c) return c;
      c = {
        cum: new Array(fish.numSegments).fill(0),
        // arc length at each spine point
        wave: null,
        wnx: null,
        wny: null,
        // displaced spine + its normals
        pts: [],
        // outline points, filled in place
        shPX: [],
        shPY: [],
        shPNX: [],
        shPNY: [],
        shPW: [],
        palette: null,
        // colour strings derived from the fish colour
        bodyGrad: null,
        bodyX: 0,
        bodyY: 0,
        bodyW: 0,
        skinGrad: null,
        skinX: 0,
        skinY: 0,
        skinW: 0,
        sheenGrad: null,
        sheenKey: "",
        shadowStyles: null,
        shadowTail: "",
        shadowKey: ""
      };
      for (let i = 0; i < (BODY_STEPS + 1) * 2 + 5; i++) c.pts.push([0, 0]);
      for (let i = 0; i <= SHADOW_STEPS; i++) {
        c.shPX.push(0);
        c.shPY.push(0);
        c.shPNX.push(0);
        c.shPNY.push(0);
        c.shPW.push(0);
      }
      renderCache.set(fish, c);
      return c;
    }
    function drawFish(ctx) {
      const cache = cacheOf(this);
      let dropAlpha = 1;
      if (this.drop) {
        const p = Math.min(1, this.drop.t / this.drop.dur);
        const sink = 1 - p * (2 - p);
        const c = this.segments[0];
        const sc = 1 + 0.85 * sink;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(sc, sc);
        ctx.translate(-c.x, -c.y);
        dropAlpha = 0.3 + 0.7 * (1 - sink);
      } else {
        dropAlpha = 1;
      }
      let fs = config.fishSize * this.sizeMul;
      ctx.globalAlpha = (0.62 + this.depth * 0.38) * dropAlpha;
      let segs = this.segments;
      if (this.waveEnv > 0) {
        const NL = this.numSegments - 1;
        if (!cache.wave) {
          cache.wave = new Array(this.numSegments);
          for (let i = 0; i < this.numSegments; i++) cache.wave[i] = { x: 0, y: 0 };
          cache.wnx = new Array(this.numSegments);
          cache.wny = new Array(this.numSegments);
        }
        segs = cache.wave;
        for (let i = 0; i < this.numSegments; i++) {
          segs[i].x = this.segments[i].x;
          segs[i].y = this.segments[i].y;
        }
        const wnx = cache.wnx, wny = cache.wny;
        for (let i = 1; i < this.numSegments; i++) {
          const dx = this.segments[i].x - this.segments[i - 1].x;
          const dy = this.segments[i].y - this.segments[i - 1].y;
          const d = Math.hypot(dx, dy) || 1;
          wnx[i] = -dy / d;
          wny[i] = dx / d;
        }
        for (let i = 1; i < this.numSegments; i++) {
          const u = i / NL;
          const off2 = Math.sin(this.swimCycle * this.waveFreq - u * this.waveLen) * this.waveEnv * u * u;
          segs[i].x += wnx[i] * off2;
          segs[i].y += wny[i] * off2;
        }
      }
      const cum = cache.cum;
      cum[0] = 0;
      let total = 0;
      for (let i = 1; i < segs.length; i++) {
        total += Math.hypot(segs[i].x - segs[i - 1].x, segs[i].y - segs[i - 1].y);
        cum[i] = total;
      }
      if (total < 2) total = 2;
      const BODY_SPAN = 0.78 * (this.shape ? this.shape.bodyLen : 1);
      function at(u) {
        let d = u * total, i = 1;
        while (i < cum.length - 1 && cum[i] < d) i++;
        let segLen = Math.max(1e-4, cum[i] - cum[i - 1]);
        let t = (d - cum[i - 1]) / segLen;
        let a = segs[i - 1], b = segs[i];
        let tx = b.x - a.x, ty = b.y - a.y, m = Math.hypot(tx, ty) || 1;
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          tx: tx / m,
          ty: ty / m,
          nx: -ty / m,
          ny: tx / m
        };
      }
      const W = this.shape ? ((bw) => KOI_SHAPE.shapeWidth(bw, this.shape)) : KOI_SHAPE.koiWidth;
      let maxHalf = total * 0.78 * 0.168 * (this.shape ? this.shape.bodyH : 1);
      const N = BODY_STEPS, pts = cache.pts;
      let pi = 0;
      const FRONT = 0.045;
      let nose = at(FRONT * BODY_SPAN);
      let noseW = W(FRONT) * maxHalf;
      let capDepth = noseW * 0.95;
      for (let i = 0; i <= N; i++) {
        let bw = FRONT + (1 - FRONT) * (i / N);
        let p = at(bw * BODY_SPAN), w = W(bw) * maxHalf;
        const q = pts[pi++];
        q[0] = p.x + p.nx * w;
        q[1] = p.y + p.ny * w;
      }
      for (let i = N; i >= 0; i--) {
        let bw = FRONT + (1 - FRONT) * (i / N);
        let p = at(bw * BODY_SPAN), w = W(bw) * maxHalf;
        const q = pts[pi++];
        q[0] = p.x - p.nx * w;
        q[1] = p.y - p.ny * w;
      }
      for (let j = 1; j <= 5; j++) {
        let a = -Math.PI / 2 + Math.PI * (j / 6);
        let lat = Math.sin(a) * noseW;
        let fwd = Math.cos(a) * capDepth;
        const q = pts[pi++];
        q[0] = nose.x + nose.nx * lat - nose.tx * fwd;
        q[1] = nose.y + nose.ny * lat - nose.ty * fwd;
      }
      const outline = new Path2D();
      traceClosedSmooth(outline, pts);
      let deep = 1 - this.depth;
      let off = maxHalf * (0.75 + (1 - deep) * 1.35);
      let shX = -lx() * off, shY = -ly() * off;
      let shBase = 0.24 * (0.78 + 0.22 * this.depth);
      ctx.save();
      ctx.translate(shX, shY);
      ctx.lineJoin = "round";
      {
        const NSH = SHADOW_STEPS;
        const PX = cache.shPX, PY = cache.shPY, PNX = cache.shPNX, PNY = cache.shPNY, PW = cache.shPW;
        for (let k = 0; k <= NSH; k++) {
          const bw = FRONT + (1 - FRONT) * (k / NSH);
          const p = at(bw * BODY_SPAN);
          PX[k] = p.x;
          PY[k] = p.y;
          PNX[k] = p.nx;
          PNY[k] = p.ny;
          PW[k] = W(bw) * maxHalf;
        }
        const noseS = at(FRONT * BODY_SPAN);
        const noseW0 = W(FRONT) * maxHalf;
        const PADS = [0.8, 4.2, 7.6];
        const AMPS = [0.9, 0.56, 0.28];
        if (cache.shadowKey !== String(this.depth)) {
          cache.shadowStyles = AMPS.map((a) => THEME.fish.shadow + (shBase * a).toFixed(3) + ")");
          cache.shadowTail = THEME.fish.shadow + (shBase * 0.34).toFixed(3) + ")";
          cache.shadowKey = String(this.depth);
        }
        for (let s2 = 0; s2 < 3; s2++) {
          const pad = PADS[s2] * (1.15 - deep * 0.28);
          ctx.beginPath();
          for (let k = 0; k <= NSH; k++) {
            const w = PW[k] + pad;
            const x = PX[k] - PNX[k] * w, y = PY[k] - PNY[k] * w;
            if (k === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          for (let k = NSH; k >= 0; k--) {
            const w = PW[k] + pad;
            ctx.lineTo(PX[k] + PNX[k] * w, PY[k] + PNY[k] * w);
          }
          const nw = noseW0 + pad;
          const cd = nw * 0.95;
          for (let j = 1; j <= 5; j++) {
            const a2 = Math.PI / 2 - Math.PI * (j / 6);
            ctx.lineTo(
              noseS.x + noseS.nx * Math.sin(a2) * nw - noseS.tx * Math.cos(a2) * cd,
              noseS.y + noseS.ny * Math.sin(a2) * nw - noseS.ty * Math.cos(a2) * cd
            );
          }
          ctx.closePath();
          ctx.fillStyle = cache.shadowStyles[s2];
          ctx.fill();
        }
        const tp2 = at(BODY_SPAN);
        const pedW2 = W(1) * maxHalf;
        ctx.beginPath();
        ctx.moveTo(tp2.x - tp2.nx * pedW2, tp2.y - tp2.ny * pedW2);
        ctx.lineTo(
          tp2.x + tp2.tx * maxHalf * 1.35 - tp2.nx * pedW2 * 1.5,
          tp2.y + tp2.ty * maxHalf * 1.35 - tp2.ny * pedW2 * 1.5
        );
        ctx.lineTo(
          tp2.x + tp2.tx * maxHalf * 1.35 + tp2.nx * pedW2 * 1.5,
          tp2.y + tp2.ty * maxHalf * 1.35 + tp2.ny * pedW2 * 1.5
        );
        ctx.closePath();
        ctx.fillStyle = cache.shadowTail;
        ctx.fill();
      }
      ctx.restore();
      let lit = at(0.44 * BODY_SPAN);
      let gw = maxHalf * 1.15;
      const paletteKey = this.color + "|" + this.depth;
      if (!cache.palette || cache.palette.key !== paletteKey) {
        const ab2 = mixHex(this.color, WATER_TINT, (1 - this.depth) * 0.52);
        const con2 = 0.45 + 0.55 * this.depth;
        cache.palette = {
          key: paletteKey,
          con: con2,
          stops: [
            shadeColor(ab2, 0.34 * con2),
            // Lit side
            ab2,
            shadeColor(ab2, -0.14 * con2),
            shadeColor(ab2, -0.3 * con2)
            // Shadow side
          ],
          finFill: hexRgba(varyHexColor(this.color, 0.55), 0.3),
          finEdge: hexRgba(varyHexColor(this.color, 0.68), 0.24),
          tailFill: hexRgba(varyHexColor(this.color, 0.58), 0.5),
          tailEdge: hexRgba(varyHexColor(this.color, 0.72), 0.38)
        };
        cache.bodyGrad = cache.skinGrad = null;
      }
      const palette = cache.palette;
      const con = palette.con;
      let bodyGrad = cache.bodyGrad;
      if (!bodyGrad || Math.abs(cache.bodyX - lit.x) > 1.5 || Math.abs(cache.bodyY - lit.y) > 1.5 || Math.abs(cache.bodyW - gw) > 0.75) {
        bodyGrad = ctx.createLinearGradient(
          lit.x + lx() * gw,
          lit.y + ly() * gw,
          lit.x - lx() * gw,
          lit.y - ly() * gw
        );
        bodyGrad.addColorStop(0, palette.stops[0]);
        bodyGrad.addColorStop(0.4, palette.stops[1]);
        bodyGrad.addColorStop(0.78, palette.stops[2]);
        bodyGrad.addColorStop(1, palette.stops[3]);
        cache.bodyGrad = bodyGrad;
        cache.bodyX = lit.x;
        cache.bodyY = lit.y;
        cache.bodyW = gw;
      }
      if (this.skinReady && this.skin && this.skin.naturalWidth) {
        ctx.save();
        ctx.clip(outline);
        const keepA = ctx.globalAlpha;
        ctx.globalAlpha = 1;
        ctx.fillStyle = this.noseColor || "#ffffff";
        ctx.fill(outline);
        drawSkinOnBody(ctx, at, BODY_SPAN, W, maxHalf, this.skin, nose, noseW, capDepth);
        ctx.globalAlpha = keepA;
        ctx.restore();
        let lg = cache.skinGrad;
        if (!lg || Math.abs(cache.skinX - lit.x) > 1.5 || Math.abs(cache.skinY - lit.y) > 1.5 || Math.abs(cache.skinW - gw) > 0.75) {
          lg = ctx.createLinearGradient(
            lit.x + lx() * gw,
            lit.y + ly() * gw,
            lit.x - lx() * gw,
            lit.y - ly() * gw
          );
          lg.addColorStop(0, "rgba(255,253,240," + (0.3 * con).toFixed(3) + ")");
          lg.addColorStop(0.42, "rgba(255,253,240,0)");
          lg.addColorStop(0.8, "rgba(10,30,28," + (0.16 * con).toFixed(3) + ")");
          lg.addColorStop(1, "rgba(10,30,28," + (0.3 * con).toFixed(3) + ")");
          cache.skinGrad = lg;
          cache.skinX = lit.x;
          cache.skinY = lit.y;
          cache.skinW = gw;
        }
        ctx.fillStyle = lg;
        ctx.fill(outline);
        ctx.globalAlpha = (1 - this.depth) * 0.34;
        ctx.fillStyle = WATER_TINT;
        ctx.fill(outline);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = bodyGrad;
        ctx.fill(outline);
      }
      ctx.save();
      ctx.clip(outline);
      ctx.strokeStyle = THEME.fish.outline;
      ctx.lineWidth = maxHalf * 0.22;
      ctx.stroke(outline);
      for (let k = 0; k < this.spotRanges.length; k++) {
        let rg = this.spotRanges[k];
        let u0 = rg[0], u1 = rg[1], mid = (u0 + u1) * 0.5;
        let steps = 18, left = [], right = [];
        for (let i = 0; i <= steps; i++) {
          let u = u0 + (u1 - u0) * (i / steps);
          let p = at(u), local = W(u / BODY_SPAN) * maxHalf;
          let taper = 0.5 + 0.5 * Math.sin(Math.PI * i / steps);
          let wobble = 0.9 + 0.1 * Math.sin(i * 0.85 + k * 1.9);
          let half = local * Math.min(0.72, rg[3] || 0.5) * taper * wobble;
          let off2 = Math.sin(i * 0.34 + k * 2.4) * local * 0.13;
          let a1 = Math.max(-local * 0.94, Math.min(local * 0.94, off2 + half));
          let a2 = Math.max(-local * 0.94, Math.min(local * 0.94, off2 - half));
          left.push([p.x + p.nx * a1, p.y + p.ny * a1]);
          right.push([p.x + p.nx * a2, p.y + p.ny * a2]);
        }
        let spotPts = left.concat(right.slice().reverse());
        ctx.beginPath();
        traceSmooth(ctx, spotPts);
        ctx.closePath();
        ctx.fillStyle = rg[2];
        ctx.fill();
        let mp = at(mid);
        ctx.beginPath();
        ctx.arc(mp.x - mp.nx * maxHalf * 0.16, mp.y - mp.ny * maxHalf * 0.16, maxHalf * 0.23, 0, Math.PI * 2);
        ctx.fillStyle = THEME.fish.spotHi;
        ctx.fill();
      }
      const SCALE_MIN_HALF = 14;
      if (FISH_SCALES && this.net > 0.012 && maxHalf >= SCALE_MIN_HALF) {
        const ROWS = 13;
        const rowGap = BODY_SPAN / (ROWS + 1) * total;
        ctx.lineWidth = Math.max(0.4, maxHalf * 0.03);
        for (let ci = 1; ci <= ROWS; ci++) {
          const fr = ci / (ROWS + 1);
          const p = at(fr * BODY_SPAN), wv = W(fr) * maxHalf;
          if (wv < 1.5) continue;
          const m = Math.max(3, Math.round(wv / (maxHalf * 0.24)));
          const stagger = ci % 2 ? 0.5 : 0;
          const headTail = Math.min(1, Math.min(ci, ROWS + 1 - ci) / 2.5);
          for (let sgn = -1; sgn <= 1; sgn += 2) {
            for (let j = 0; j < m; j++) {
              const f0 = (j + stagger) / m, f1 = (j + 1 + stagger) / m;
              if (f1 > 1.06) continue;
              const fm = (f0 + f1) * 0.5;
              const ax = p.x + p.nx * wv * f0 * sgn, ay = p.y + p.ny * wv * f0 * sgn;
              const bx = p.x + p.nx * wv * f1 * sgn, by = p.y + p.ny * wv * f1 * sgn;
              const qx = p.x + p.nx * wv * fm * sgn - p.tx * rowGap * 0.38;
              const qy = p.y + p.ny * wv * fm * sgn - p.ty * rowGap * 0.38;
              const rel = ((ax + bx) * 0.5 - p.x) * lx() + ((ay + by) * 0.5 - p.y) * ly();
              const lit2 = Math.max(0, Math.min(1, 0.5 + rel / Math.max(1, wv) * 1.1));
              const a = this.net * headTail * (1 - fm * 0.55) * (0.25 + 0.95 * lit2) * (0.4 + 0.6 * this.depth);
              if (a < 8e-3) continue;
              ctx.strokeStyle = "rgba(" + (lit2 > 0.5 ? "255,252,244," : "58,48,36,") + (lit2 > 0.5 ? a : a * 0.9).toFixed(3) + ")";
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.quadraticCurveTo(qx, qy, bx, by);
              ctx.stroke();
            }
          }
        }
      }
      if (this.sheen > 0.012) {
        ctx.beginPath();
        for (let i2 = 0; i2 <= 22; i2++) {
          let u = i2 / 22 * BODY_SPAN;
          let p = at(u), wv = W(i2 / 22) * maxHalf;
          let px = p.x + p.nx * wv * 0.3, py = p.y + p.ny * wv * 0.3;
          if (i2 === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        let s0 = at(0.06 * BODY_SPAN), s1 = at(0.94 * BODY_SPAN);
        let sg = cache.sheenGrad;
        const sheenKey = String(this.sheen);
        if (!sg || cache.sheenKey !== sheenKey || Math.abs(cache.sheenX0 - s0.x) > 2 || Math.abs(cache.sheenY0 - s0.y) > 2 || Math.abs(cache.sheenX1 - s1.x) > 2 || Math.abs(cache.sheenY1 - s1.y) > 2) {
          sg = ctx.createLinearGradient(s0.x, s0.y, s1.x, s1.y);
          sg.addColorStop(0, THEME.fish.sheen + "0)");
          sg.addColorStop(0.3, THEME.fish.sheen + (this.sheen * 0.8).toFixed(3) + ")");
          sg.addColorStop(0.64, THEME.fish.sheen + (this.sheen * 0.92).toFixed(3) + ")");
          sg.addColorStop(1, THEME.fish.sheen + "0)");
          cache.sheenGrad = sg;
          cache.sheenKey = sheenKey;
          cache.sheenX0 = s0.x;
          cache.sheenY0 = s0.y;
          cache.sheenX1 = s1.x;
          cache.sheenY1 = s1.y;
        }
        ctx.strokeStyle = sg;
        ctx.lineWidth = maxHalf * 0.24;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      if (this.edge) {
        ctx.beginPath();
        for (let i2 = 0; i2 <= 20; i2++) {
          let u = i2 / 20 * BODY_SPAN;
          let p = at(u), wv = W(i2 / 20) * maxHalf;
          let px = p.x - p.nx * wv * 0.86, py = p.y - p.ny * wv * 0.86;
          if (i2 === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = this.edge;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = maxHalf * 0.2;
        ctx.lineCap = "round";
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (this.kuchi) {
        let kp = at(FRONT * 0.75);
        let kw = W(FRONT) * maxHalf;
        ctx.beginPath();
        ctx.ellipse(
          kp.x - kp.tx * kw * 0.62,
          kp.y - kp.ty * kw * 0.62,
          maxHalf * 0.3,
          maxHalf * 0.19,
          Math.atan2(kp.ty, kp.tx),
          0,
          Math.PI * 2
        );
        ctx.fillStyle = this.kuchi;
        ctx.fill();
      }
      ctx.restore();
      const P0 = KOI_SHAPE.PECTORAL;
      let pf = at(P0.bw * BODY_SPAN);
      let pfW = W(P0.bw) * maxHalf;
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        let bx = pf.x + pf.nx * pfW * P0.lat * sgn;
        let by = pf.y + pf.ny * pfW * P0.lat * sgn;
        const P = KOI_SHAPE.PECTORAL;
        let ang = Math.atan2(pf.ty, pf.tx) + sgn * P.spread + Math.sin(this.swimCycle * P.flapFreq) * P.flapAmp;
        let fl = KOI_SHAPE.pectoralFinLen(maxHalf, this.shape);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ang);
        KOI_SHAPE.pectoralFinPath(ctx, fl);
        ctx.fillStyle = palette.finFill;
        ctx.fill();
        ctx.strokeStyle = palette.finEdge;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
      }
      let tp = at(BODY_SPAN);
      let pedW = W(1) * maxHalf;
      let tAng = Math.atan2(tp.ty, tp.tx) + Math.sin(this.swimCycle * this.waveFreq - this.waveLen) * KOI_SHAPE.TAIL.anglePhase;
      let tl = KOI_SHAPE.tailFinLen(maxHalf, this.shape);
      ctx.save();
      ctx.translate(tp.x, tp.y);
      ctx.rotate(tAng);
      KOI_SHAPE.tailFinPath(ctx, tl, pedW);
      ctx.fillStyle = palette.tailFill;
      ctx.fill();
      ctx.strokeStyle = palette.tailEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeStyle = THEME.fish.finEdge;
      ctx.lineWidth = 0.8;
      for (let i2 = -3; i2 <= 3; i2++) {
        if (i2 === 0) continue;
        let a2 = i2 / 3 * 0.34;
        ctx.beginPath();
        ctx.moveTo(tl * 0.08, 0);
        ctx.quadraticCurveTo(
          tl * 0.55,
          tl * Math.sin(a2) * 0.2,
          tl * 0.84 * Math.cos(a2),
          tl * 0.84 * Math.sin(a2) * 0.58
        );
        ctx.stroke();
      }
      ctx.restore();
      const E = KOI_SHAPE.EYE;
      let ep = at(E.bw * BODY_SPAN);
      let ew = W(E.bw) * maxHalf;
      let er = KOI_SHAPE.eyeRadius(maxHalf, this.shape);
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        let ex = ep.x + ep.nx * ew * E.lat * sgn;
        let ey = ep.y + ep.ny * ew * E.lat * sgn;
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.fillStyle = THEME.fish.eye;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + er * E.hiOff, ey + er * E.hiOff, er * E.hi, 0, Math.PI * 2);
        ctx.fillStyle = THEME.fish.eyeHi;
        ctx.fill();
      }
      ctx.globalAlpha = (1 - this.depth) * 0.1;
      ctx.fillStyle = WATER_TINT;
      ctx.fill(outline);
      ctx.globalAlpha = 1;
      if (this.drop) ctx.restore();
    }
    return { drawFish };
  }

  // src/render/background.js
  function createBackground({ viewport, invalidate }) {
    const pondBackground = new Image();
    let pondBackgroundReady = false;
    pondBackground.onload = () => {
      pondBackgroundReady = true;
      invalidate();
    };
    pondBackground.src = "assets/pond-background-v7.webp";
    function drawLilyPad(g, x, y, r, rot, pal) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      function padPath(scale, sx, sy) {
        g.beginPath();
        let segs = 52;
        for (let i = 0; i <= segs; i++) {
          let a = i / segs * Math.PI * 2;
          let notch = Math.abs((a + Math.PI) % (Math.PI * 2) - Math.PI);
          let rr = r * scale;
          if (notch < 0.44) rr *= 0.26 + 0.74 * (notch / 0.44);
          rr *= 1 + 0.035 * Math.sin(a * 7 + rot * 3);
          let px = Math.cos(a) * rr + sx, py = Math.sin(a) * rr * 0.95 + sy;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath();
      }
      padPath(1.02, r * 0.05, r * 0.08);
      g.fillStyle = "rgba(39,72,50,0.17)";
      g.fill();
      padPath(1, 0, 0);
      let lg = g.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.08, 0, 0, r * 1.06);
      lg.addColorStop(0, pal[0]);
      lg.addColorStop(0.62, pal[1]);
      lg.addColorStop(1, pal[2]);
      g.fillStyle = lg;
      g.fill();
      g.strokeStyle = pal[3];
      g.globalAlpha = 0.42;
      g.lineWidth = Math.max(0.8, r * 0.014);
      for (let v = 0; v < 11; v++) {
        let va = v / 15 * Math.PI * 2 + 0.22;
        let n2 = Math.abs((va + Math.PI) % (Math.PI * 2) - Math.PI);
        if (n2 < 0.52) continue;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.cos(va) * r * 0.9, Math.sin(va) * r * 0.86);
        g.stroke();
      }
      padPath(1, 0, 0);
      g.strokeStyle = pal[4];
      g.globalAlpha = 0.38;
      g.lineWidth = Math.max(0.8, r * 0.017);
      g.stroke();
      g.beginPath();
      g.ellipse(-r * 0.28, -r * 0.32, r * 0.24, r * 0.13, -0.62, 0, Math.PI * 2);
      g.fillStyle = "rgba(255,255,255,0.12)";
      g.fill();
      g.restore();
    }
    function drawLotus(g, x, y, r, rot) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      for (let ring = 0; ring < 3; ring++) {
        let n = ring === 0 ? 8 : ring === 1 ? 6 : 5;
        let rr = r * (ring === 0 ? 1 : ring === 1 ? 0.66 : 0.37);
        for (let i = 0; i < n; i++) {
          let a = i / n * Math.PI * 2 + ring * 0.42;
          g.save();
          g.rotate(a);
          g.beginPath();
          g.ellipse(rr * 0.6, 0, rr * 0.56, rr * 0.21, 0, 0, Math.PI * 2);
          g.fillStyle = ring === 0 ? "rgba(203,112,139,0.76)" : ring === 1 ? "rgba(235,159,177,0.82)" : "rgba(249,190,201,0.88)";
          g.fill();
          g.restore();
        }
      }
      g.beginPath();
      g.arc(0, 0, r * 0.23, 0, Math.PI * 2);
      g.fillStyle = "#e6c66a";
      g.fill();
      g.beginPath();
      g.arc(-r * 0.06, -r * 0.06, r * 0.11, 0, Math.PI * 2);
      g.fillStyle = "rgba(255,255,255,0.38)";
      g.fill();
      g.restore();
    }
    function drawPondBackground(g, w, h) {
      let scale = Math.max(w / pondBackground.naturalWidth, h / pondBackground.naturalHeight);
      let sourceW = w / scale, sourceH = h / scale;
      let sourceX = (pondBackground.naturalWidth - sourceW) * 0.5;
      let sourceY = (pondBackground.naturalHeight - sourceH) * 0.5;
      g.drawImage(pondBackground, sourceX, sourceY, sourceW, sourceH, 0, 0, w, h);
      let waterVeil = g.createLinearGradient(0, 0, w, h);
      waterVeil.addColorStop(0, "rgba(22,82,79,0.08)");
      waterVeil.addColorStop(1, "rgba(10,57,57,0.13)");
      g.fillStyle = waterVeil;
      g.fillRect(0, 0, w, h);
    }
    function buildPond(w, h) {
      let c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      let g = c.getContext("2d");
      let R = mulberry32(20260924);
      if (pondBackgroundReady) {
        drawPondBackground(g, w, h);
        return c;
      }
      let water = g.createLinearGradient(0, 0, w * 0.4, h);
      water.addColorStop(0, "#2a8073");
      water.addColorStop(0.35, "#1e7a6f");
      water.addColorStop(0.72, "#106b64");
      water.addColorStop(1, "#0d5c58");
      g.fillStyle = water;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5; i++) {
        let dx = R() * w, dy = R() * h, dr = 130 + R() * 260;
        let dg = g.createRadialGradient(dx, dy, 0, dx, dy, dr);
        dg.addColorStop(0, "rgba(76,116,96,0.22)");
        dg.addColorStop(0.6, "rgba(88,124,104,0.09)");
        dg.addColorStop(1, "rgba(90,126,98,0)");
        g.fillStyle = dg;
        g.fillRect(dx - dr, dy - dr, dr * 2, dr * 2);
      }
      for (let i = 0; i < 5; i++) {
        let dx = R() * w, dy = R() * h, dr = 90 + R() * 180;
        let dg = g.createRadialGradient(dx, dy, 0, dx, dy, dr);
        dg.addColorStop(0, "rgba(150,190,150,0.18)");
        dg.addColorStop(1, "rgba(196,214,166,0)");
        g.fillStyle = dg;
        g.fillRect(dx - dr, dy - dr, dr * 2, dr * 2);
      }
      for (let i = 0; i < 9; i++) {
        let px = R() * w, py = R() * h, pr = 26 + R() * 78;
        g.save();
        g.filter = "blur(" + (8 + R() * 14).toFixed(0) + "px)";
        g.beginPath();
        g.ellipse(px, py, pr, pr * (0.5 + R() * 0.5), R() * Math.PI, 0, Math.PI * 2);
        g.fillStyle = R() < 0.78 ? "rgba(64,100,78,0.11)" : "rgba(122,142,108,0.08)";
        g.fill();
        g.restore();
      }
      for (let i = 0; i < 64; i++) {
        let py = R() * h, px = R() * w, len = 22 + R() * 74;
        let tilt = (R() - 0.5) * 0.5;
        g.beginPath();
        g.moveTo(px, py);
        for (let k = 1; k <= 6; k++) {
          g.lineTo(px + len * k / 6, py + tilt * (len * k) / 6 + Math.sin(k * 1.1 + px * 0.01) * 2.6);
        }
        g.strokeStyle = R() < 0.5 ? "rgba(244,250,235,0.075)" : "rgba(91,132,111,0.035)";
        g.lineWidth = 0.65 + R() * 0.9;
        g.stroke();
      }
      for (let i = 0; i < 14; i++) {
        let edge = Math.floor(R() * 4);
        let ex, ey, ang;
        if (edge === 0) {
          ex = R() * w;
          ey = -10;
          ang = Math.PI / 2;
        } else if (edge === 1) {
          ex = w + 10;
          ey = R() * h;
          ang = Math.PI;
        } else if (edge === 2) {
          ex = R() * w;
          ey = h + 10;
          ang = -Math.PI / 2;
        } else {
          ex = -10;
          ey = R() * h;
          ang = 0;
        }
        ang += (R() - 0.5) * 0.9;
        let len = h * (0.08 + R() * 0.2);
        g.save();
        g.translate(ex, ey);
        g.rotate(ang);
        let bw = h * (4e-3 + R() * 8e-3);
        g.beginPath();
        g.moveTo(0, -bw);
        g.quadraticCurveTo(len * 0.5, -bw * 2.6, len, -bw * 1.4);
        g.quadraticCurveTo(len * 0.5, bw * 2.8, 0, bw);
        g.closePath();
        let lg2 = g.createLinearGradient(0, 0, len, 0);
        lg2.addColorStop(0, "rgba(58,96,48,0.94)");
        lg2.addColorStop(1, "rgba(104,150,72,0.90)");
        g.fillStyle = lg2;
        g.fill();
        g.restore();
      }
      let PADS = [
        ["#86ad6d", "#668e55", "#4e7447", "rgba(204,224,175,0.42)", "rgba(57,105,58,0.55)"],
        ["#94b979", "#71975e", "#55794d", "rgba(214,230,185,0.40)", "rgba(64,110,61,0.52)"],
        ["#78a365", "#5e8753", "#496f48", "rgba(193,216,166,0.40)", "rgba(52,96,55,0.52)"]
      ];
      let padSpots = [
        [0.04, 0.09, 0.095],
        [0.26, 0.04, 0.064],
        [0.94, 0.12, 0.084],
        [0.06, 0.69, 0.078],
        [0.91, 0.68, 0.092],
        [0.64, 0.95, 0.068],
        [0.15, 0.91, 0.06],
        [0.98, 0.43, 0.053]
      ];
      for (let i = 0; i < padSpots.length; i++) {
        let sp = padSpots[i];
        drawLilyPad(
          g,
          sp[0] * w,
          sp[1] * h,
          sp[2] * Math.min(w, h),
          R() * Math.PI * 2,
          PADS[Math.floor(R() * PADS.length)]
        );
      }
      let lotusSpots = [[0.1, 0.28], [0.86, 0.34], [0.2, 0.94], [0.66, 0.06]];
      for (let i = 0; i < lotusSpots.length; i++) {
        drawLotus(
          g,
          lotusSpots[i][0] * w,
          lotusSpots[i][1] * h,
          Math.min(w, h) * 0.032,
          R() * Math.PI * 2
        );
      }
      for (let i = 0; i < 14; i++) {
        let px = R() * w, py = R() * h, pr = 3 + R() * 5.5, pa = R() * Math.PI * 2;
        g.save();
        g.translate(px, py);
        g.rotate(pa);
        g.beginPath();
        g.moveTo(-pr, 0);
        g.quadraticCurveTo(-pr * 0.1, -pr * 0.72, pr, 0);
        g.quadraticCurveTo(-pr * 0.1, pr * 0.72, -pr, 0);
        g.closePath();
        g.fillStyle = R() < 0.55 ? "rgba(242,182,201,0.62)" : "rgba(198,170,112,0.55)";
        g.fill();
        g.restore();
      }
      let vig = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4, w / 2, h / 2, Math.max(w, h) * 0.8);
      vig.addColorStop(0, "rgba(60,90,66,0)");
      vig.addColorStop(1, "rgba(56,86,62,0.18)");
      g.fillStyle = vig;
      g.fillRect(0, 0, w, h);
      return c;
    }
    return { buildPond, dispose() {
      pondBackground.onload = null;
    } };
  }

  // src/render/water-surface.js
  function createWaterSurface({ ctx, underCanvas, viewport, time }) {
    const WATER_MARGIN = 56;
    const WATER_STRIPS = 16;
    const WATER_WARP_AMP = 1.8;
    function drawWaterSurface() {
      const sh = viewport.height / WATER_STRIPS;
      const t = time.elapsed;
      const breathe = 1 + 0.25 * Math.sin(t * 0.19);
      for (let i = 0; i < WATER_STRIPS; i++) {
        const y = i * sh;
        const dx = Math.sin(y * 32e-4 + t * 0.55) * WATER_WARP_AMP * breathe;
        ctx.drawImage(
          underCanvas,
          WATER_MARGIN + dx,
          y,
          viewport.width,
          sh + 1.2,
          0,
          y,
          viewport.width,
          sh + 1.2
        );
      }
    }
    return { draw: drawWaterSurface };
  }

  // src/render/caustics.js
  function createCaustics({ config, viewport, time }) {
    const WATER_MARGIN = 56;
    const causticTexture = new Image();
    let causticTextureReady = false;
    const causticWarm = document.createElement("canvas");
    const causticMask = document.createElement("canvas");
    let causticFeather = null;
    causticTexture.onload = () => {
      causticTextureReady = true;
      causticWarm.width = causticTexture.naturalWidth;
      causticWarm.height = causticTexture.naturalHeight;
      let wg = causticWarm.getContext("2d");
      wg.filter = "saturate(" + THEME.light.desaturate + ")";
      wg.globalCompositeOperation = "lighter";
      for (let rp = 0; rp < THEME.light.reps; rp++) wg.drawImage(causticTexture, 0, 0);
      wg.globalCompositeOperation = "source-over";
      wg.filter = "none";
      if (THEME.light.tint) {
        wg.globalCompositeOperation = "source-atop";
        wg.fillStyle = THEME.light.tint;
        wg.fillRect(0, 0, causticWarm.width, causticWarm.height);
        wg.globalCompositeOperation = "source-over";
      }
      const FW = 0.08;
      const W0 = causticWarm.width, H0 = causticWarm.height;
      if (!causticFeather || causticFeather.width !== W0 || causticFeather.height !== H0) {
        causticFeather = document.createElement("canvas");
        causticFeather.width = W0;
        causticFeather.height = H0;
        const fg = causticFeather.getContext("2d");
        fg.fillStyle = "#fff";
        fg.fillRect(0, 0, W0, H0);
        fg.globalCompositeOperation = "destination-out";
        const wx = W0 * FW, wy = H0 * FW;
        const band = (x, y, w, h, gx0, gy0, gx1, gy1) => {
          const gr = fg.createLinearGradient(gx0, gy0, gx1, gy1);
          gr.addColorStop(0, "rgba(0,0,0,1)");
          gr.addColorStop(1, "rgba(0,0,0,0)");
          fg.fillStyle = gr;
          fg.fillRect(x, y, w, h);
        };
        band(0, 0, wx, H0, 0, 0, wx, 0);
        band(W0 - wx, 0, wx, H0, W0, 0, W0 - wx, 0);
        band(0, 0, W0, wy, 0, 0, 0, wy);
        band(0, H0 - wy, W0, wy, 0, H0, 0, H0 - wy);
      }
      wg.globalCompositeOperation = "destination-in";
      wg.drawImage(causticFeather, 0, 0);
      wg.globalCompositeOperation = "source-over";
      causticMask.width = causticWarm.width;
      causticMask.height = causticWarm.height;
      let mg = causticMask.getContext("2d");
      mg.drawImage(causticWarm, 0, 0);
      mg.globalCompositeOperation = "lighter";
      mg.fillStyle = "rgba(132,132,132,1)";
      mg.fillRect(0, 0, causticMask.width, causticMask.height);
    };
    causticTexture.src = THEME.light.texture;
    const CAUSTIC_BLADES = THEME.light.blades;
    let causticBlades = null;
    function buildCausticBlades() {
      const R = mulberry32(20261105);
      const base = Math.max(viewport.width, viewport.height);
      const out = [];
      for (let i = 0; i < CAUSTIC_BLADES; i++) {
        out.push({
          cx: (R() * 1.8 - 0.4) * viewport.width,
          // Allowed to drift off-screen so edges never cut off abruptly
          cy: (R() * 1.8 - 0.4) * viewport.height,
          rot: R() * Math.PI * 2,
          spin: (R() - 0.5) * THEME.light.spin,
          // NOTE: size is the only control over "how wide the light is". The light
          // strip texture is already wide, and tiling it too large blurs into a
          // cloud; measured, 0.30–0.50 is close to 1:1 and keeps the light as
          // strips rather than blobs.
          size: base * (THEME.light.size[0] + R() * THEME.light.size[1]),
          amp: base * (0.16 + R() * 0.18),
          // Drift radius (used to be 0.10–0.23, which moved too slowly)
          ph: R() * Math.PI * 2,
          sp: THEME.light.drift[0] + R() * THEME.light.drift[1],
          al: THEME.light.alpha[0] + R() * THEME.light.alpha[1]
        });
      }
      return out;
    }
    const PATCH_BLOBS = THEME.light.patchBlobs;
    const PATCH_PEAK = THEME.light.patchPeak;
    const USE_CAUSTIC_PATCH = true;
    function buildCausticPatch(w, h) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, w);
      c.height = Math.max(1, h);
      const g = c.getContext("2d");
      const R = mulberry32(20261105);
      const base = Math.max(w, h);
      for (let i = 0; i < PATCH_BLOBS; i++) {
        const x = R() * w, y = R() * h;
        const r = base * (THEME.light.patchRadius[0] + R() * THEME.light.patchRadius[1]);
        const a = PATCH_PEAK * (0.35 + R() * 0.65);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, "rgba(255,255,255," + a.toFixed(3) + ")");
        gr.addColorStop(0.4, "rgba(255,255,255," + (a * 0.5).toFixed(3) + ")");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      return c;
    }
    let causticScratch = null;
    let causticPatch = null;
    function ensureCausticScratch() {
      const w = Math.max(1, Math.round(viewport.width + WATER_MARGIN * 2));
      const h = Math.max(1, Math.round(viewport.height));
      if (!causticScratch || causticScratch.c.width !== w || causticScratch.c.height !== h) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        causticScratch = { c, g: c.getContext("2d") };
        const padP = Math.round(Math.max(w, h) * 0.3);
        causticPatch = buildCausticPatch(w + padP * 2, h + padP * 2);
        causticBlades = buildCausticBlades();
      }
      return causticScratch;
    }
    function drawCausticsEx(g, baseAlpha, extraScale, offsetX) {
      if (config.useGpuCaustics && typeof WaterGL !== "undefined" && WaterGL.init()) {
        const wc = WaterGL.causticsCanvas(viewport.width, viewport.height, time.elapsed);
        if (wc) {
          g.save();
          g.globalCompositeOperation = "screen";
          g.globalAlpha = baseAlpha;
          g.drawImage(wc, offsetX === void 0 ? 0 : offsetX, 0, viewport.width, viewport.height);
          g.restore();
          return;
        }
      }
      if (!causticTextureReady) return;
      if (!causticBlades) causticBlades = buildCausticBlades();
      const t = time.elapsed;
      const k = extraScale || 1;
      const sc = ensureCausticScratch();
      const sg = sc.g;
      const SW = sc.c.width, SH = sc.c.height;
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.globalAlpha = 1;
      sg.globalCompositeOperation = "source-over";
      sg.clearRect(0, 0, SW, SH);
      sg.globalCompositeOperation = "screen";
      for (let i = 0; i < causticBlades.length; i++) {
        const B = causticBlades[i];
        const s = B.size * k;
        const x = B.cx + WATER_MARGIN + Math.cos(t * B.sp + B.ph) * B.amp;
        const y = B.cy + Math.sin(t * B.sp * 1.37 + B.ph) * B.amp;
        sg.save();
        sg.translate(x, y);
        sg.rotate(B.rot + t * B.spin);
        sg.globalAlpha = B.al;
        const asp = causticWarm.height / causticWarm.width;
        sg.drawImage(causticWarm, -s * 0.5, -s * asp * 0.5, s, s * asp);
        sg.restore();
      }
      if (USE_CAUSTIC_PATCH) {
        sg.globalCompositeOperation = "destination-in";
        sg.globalAlpha = 1;
        const PW = causticPatch.width, PH = causticPatch.height;
        const pad = Math.max(SW, SH) * 0.3;
        const dx = Math.sin(t * 0.17) * pad * 0.85;
        const dy = Math.cos(t * 0.13) * pad * 0.85;
        const breathe = 1 + 0.1 * Math.sin(t * 0.075);
        sg.save();
        sg.translate(SW * 0.5 + dx, SH * 0.5 + dy);
        sg.scale(breathe, breathe);
        sg.drawImage(causticPatch, -PW * 0.5, -PH * 0.5, PW, PH);
        sg.restore();
      }
      g.save();
      g.globalCompositeOperation = "screen";
      g.globalAlpha = baseAlpha;
      g.drawImage(sc.c, offsetX === void 0 ? -WATER_MARGIN : offsetX, 0, SW, SH);
      g.restore();
    }
    return { draw: drawCausticsEx, dispose() {
      causticTexture.onload = null;
      causticWarm.width = causticWarm.height = causticMask.width = causticMask.height = 1;
      causticScratch = causticPatch = causticFeather = null;
    } };
  }

  // src/render/renderer.js
  function createRenderer({ canvas, viewport, config, time, kois, foods, ripples, layers, environment, profile }) {
    const ctx = canvas.getContext("2d");
    const underCanvas = document.createElement("canvas");
    const uctx = underCanvas.getContext("2d");
    const margin = 56;
    let pondScene, farGradient;
    const dprCap = profile ? profile.dprCap : 2;
    const QUALITY_MIN = profile ? profile.minQuality : 0.55;
    let quality = profile ? profile.quality : 1;
    function qualityFloor() {
      const v = Number(config.qualityFloor);
      return Number.isFinite(v) && v > 0 ? Math.min(1, Math.max(0.2, v)) : QUALITY_MIN;
    }
    let lastDrawAt = 0, lastTuneAt = 0, periodEma = 0;
    function applyCanvasSize() {
      const dpr = Math.min(dprCap, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(viewport.width * dpr * quality));
      canvas.height = Math.max(1, Math.round(viewport.height * dpr * quality));
      ctx.setTransform(dpr * quality, 0, 0, dpr * quality, 0, 0);
    }
    function tuneQuality(now) {
      const floor = qualityFloor();
      if (quality < floor) {
        quality = floor;
        applyCanvasSize();
      }
      if (lastDrawAt) periodEma = periodEma ? periodEma * 0.85 + (now - lastDrawAt) * 0.15 : now - lastDrawAt;
      lastDrawAt = now;
      if (now - lastTuneAt < 600) return;
      lastTuneAt = now;
      const cap = config.fps || profile && profile.fpsCap || 0;
      const target = cap > 0 ? 1e3 / cap : 1e3 / 60;
      if (periodEma > target * 1.6 && quality > floor) {
        quality = Math.max(floor, quality * 0.8);
        applyCanvasSize();
      } else if (periodEma < target * 1.05 && quality < 1) {
        quality = Math.min(1, quality * 1.08);
        applyCanvasSize();
      }
    }
    const drawOrder = [];
    const background = createBackground({ viewport, invalidate() {
      if (viewport.width && viewport.height) pondScene = background.buildPond(viewport.width + margin * 2, viewport.height);
    } });
    const surface = createWaterSurface({ ctx, underCanvas, viewport, time });
    const caustics = createCaustics({ config, viewport, time });
    function resize() {
      viewport.width = window.innerWidth;
      viewport.height = window.innerHeight;
      applyCanvasSize();
      underCanvas.width = viewport.width + margin * 2;
      underCanvas.height = viewport.height;
      pondScene = background.buildPond(underCanvas.width, viewport.height);
      farGradient = ctx.createLinearGradient(0, 0, 0, viewport.height * THEME.water.farSpan);
      farGradient.addColorStop(0, THEME.water.farTop);
      farGradient.addColorStop(0.55, THEME.water.farMid);
      farGradient.addColorStop(1, "rgba(7,28,32,0)");
    }
    window.addEventListener("resize", resize);
    resize();
    const detach = [
      layers.add("floor", (g) => {
        if (pondScene) g.drawImage(pondScene, -margin, 0);
      }),
      // Food: reverse order to match the first version (most recently dropped is drawn first)
      layers.add("food", (g) => {
        for (let i = foods.length - 1; i >= 0; i--) foods[i].draw(g);
      }),
      layers.add("creatures", (g) => {
        for (let i = 0; i < kois.length; i++) drawOrder[i] = kois[i];
        drawOrder.length = kois.length;
        drawOrder.sort((a, b) => a.depth - b.depth);
        for (const fish of drawOrder) fish.draw(g);
      }),
      layers.add("surface", () => surface.draw()),
      // Light: the environment supplies a multiplier (overcast/rain dim it).
      // NOTE: the GPU caustics path only respects alpha, so weather must be
      // expressed through alpha; extraScale is only understood by the CPU branch.
      layers.add("light", (g) => {
        if (!config.enableCaustics) return;
        const k = environment ? environment.causticAlpha : 1;
        caustics.draw(g, THEME.light.layerAlpha * k, 1, 0);
      }),
      layers.add("farTint", (g) => {
        g.fillStyle = farGradient;
        g.fillRect(0, 0, viewport.width, viewport.height * THEME.water.farSpan);
        const grade = environment ? environment.grade : null;
        if (grade && grade.alpha > 1e-3) {
          g.save();
          g.globalCompositeOperation = "multiply";
          g.globalAlpha = grade.alpha;
          g.fillStyle = grade.color;
          g.fillRect(0, 0, viewport.width, viewport.height);
          g.restore();
        }
      }),
      layers.add("ripples", (g) => ripples.draw(g))
    ];
    return {
      draw() {
        const { width, height } = viewport;
        tuneQuality(performance.now());
        if (!pondScene) ctx.clearRect(0, 0, width, height);
        ctx.lineCap = ctx.lineJoin = "round";
        uctx.setTransform(1, 0, 0, 1, margin, 0);
        uctx.clearRect(-margin, 0, underCanvas.width, underCanvas.height);
        uctx.lineCap = uctx.lineJoin = "round";
        for (const layer of LAYERS) layers.draw(layer.id, layer.target === "under" ? uctx : ctx);
      },
      dispose() {
        window.removeEventListener("resize", resize);
        detach.forEach((fn) => fn());
        background.dispose();
        caustics.dispose();
        WaterGL.dispose();
        underCanvas.width = underCanvas.height = 1;
        pondScene = null;
        drawOrder.length = 0;
      }
    };
  }

  // src/render/ripples.js
  var lx2 = () => THEME.light.dir[0];
  var ly2 = () => THEME.light.dir[1];
  var Ripple = class {
    /** Default profile = the cursor-ripple one (THEME.water.ripple); raindrops pass their own (derived from the same parameters). */
    constructor(x, y, power, profile, deps) {
      const T = this.T = profile || THEME.water.ripple;
      this.viewport = deps && deps.viewport || { width: 1, height: 1 };
      this.config = deps && deps.config || {};
      this.x = x;
      this.y = y;
      this.power = power;
      this.age = 0;
      this.dead = false;
      this.life = T.life[0] + power * T.life[1];
      this.speed = T.speed[0] + power * T.speed[1];
      this.seed = (x * 0.0131 + y * 0.0217 + power * 1.7) % (Math.PI * 2);
    }
    update(dt) {
      this.age += dt;
      if (this.age >= this.life) this.dead = true;
    }
    get radius() {
      return this.speed * this.age;
    }
    get fade() {
      const T = this.T;
      return 1 - Math.pow(Math.min(1, this.age / this.life), T.fadePower);
    }
    intensity() {
      const T = this.T;
      const spread = T.spread / (this.radius + T.spread);
      const L = Math.max(1, Math.hypot(this.viewport.width, this.viewport.height) * 0.5);
      const proj = ((this.x - this.viewport.width * 0.5) * lx2() + (this.y - this.viewport.height * 0.5) * ly2()) / L;
      const lightDist = 1 - T.lightDistDim * (1 - proj) * 0.5;
      return this.fade * spread * Math.max(0, lightDist);
    }
    draw(ctx) {
      const T = this.T;
      const R = this.radius;
      if (R < 2) return;
      if (this.useGpu !== false && this.config.useGpuRipples && typeof WaterGL !== "undefined" && WaterGL.init()) {
        const a0 = this.intensity();
        if (a0 < 0.035) return;
        const crest = WaterGL.rippleCanvas(this, 0);
        if (crest) {
          ctx.save();
          ctx.globalCompositeOperation = "screen";
          ctx.globalAlpha = T.crestAlpha;
          ctx.drawImage(crest.canvas, crest.x, crest.y, crest.size, crest.size);
          ctx.restore();
        }
        const trough = T.troughAlpha > 0 ? WaterGL.rippleCanvas(this, 1) : null;
        if (trough) {
          ctx.save();
          ctx.globalCompositeOperation = "source-over";
          ctx.globalAlpha = T.troughAlpha;
          ctx.drawImage(trough.canvas, trough.x, trough.y, trough.size, trough.size);
          ctx.restore();
        }
        return;
      }
      const lam = R * T.lamRatio;
      const hwRidge = lam * T.ridgeFrac;
      const hwFlank = lam * T.flankFrac;
      const a = this.intensity();
      if (a < 0.035) return;
      rippleGeomCheck();
      const ridges = [], flanks = [];
      let rmin = Infinity, rmax = 0;
      for (let k = 0; k < T.crests; k++) {
        const rc = R - k * lam;
        if (rc < 3) break;
        const damp = 1 / (1 + k * 0.45);
        const ar = T.ridgeAmp * damp, af = T.flankAmp * damp;
        ridges.push([rc, hwRidge, ar]);
        rmin = Math.min(rmin, rc - hwRidge);
        rmax = Math.max(rmax, rc + hwRidge);
        for (let s = -1; s <= 1; s += 2) {
          const rt = rc + s * lam * T.flankOffset;
          if (rt > 3) {
            flanks.push([rt, hwFlank, af]);
            rmin = Math.min(rmin, rt - hwFlank);
            rmax = Math.max(rmax, rt + hwFlank);
          }
        }
      }
      if (!ridges.length) return;
      const rin = Math.max(0, rmin - 2);
      const rout = rmax + 2;
      const size = Math.ceil(rout * 2) + 4;
      const sc = ensureRippleScratch(size, this.viewport);
      if (!sc) return;
      const g = sc.g, S = sc.c.width, cx = S / 2, cy = S / 2;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, S, S);
      rippleProfile(g, S, rin, rout, ridges, T);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = rippleArcGradient(g, cx, cy, rout, T.crest, T.crestAlpha * a, this.seed, T.arcFloor, T);
      g.fillRect(0, 0, S, S);
      g.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.drawImage(sc.c, 0, 0, S, S, this.x - cx, this.y - cy, S, S);
      ctx.restore();
      if (flanks.length && T.troughAlpha > 0) {
        g.clearRect(0, 0, S, S);
        rippleProfile(g, S, rin, rout, flanks, T);
        g.globalCompositeOperation = "source-in";
        g.fillStyle = rippleArcGradient(g, cx, cy, rout, T.trough, T.troughAlpha * a, this.seed, T.flankFloor, T);
        g.fillRect(0, 0, S, S);
        g.globalCompositeOperation = "source-over";
        ctx.drawImage(sc.c, 0, 0, S, S, this.x - cx, this.y - cy, S, S);
      }
    }
  };
  function rippleArcGradient(g, cx, cy, rout, head, full, seed, floor, profile) {
    const T = profile || THEME.water.ripple;
    const floorA = Math.max(0, Math.min(0.9, floor));
    const env = (d) => {
      let c = Math.cos(d);
      if (c < 0) c = 0;
      return floorA + (1 - floorA) * Math.pow(c, T.arcPower);
    };
    const a0 = Math.atan2(ly2(), lx2());
    if (typeof g.createConicGradient === "function") {
      const N = Math.max(12, T.arcStops | 0);
      const gr = g.createConicGradient(a0, cx, cy);
      for (let i = 0; i <= N; i++) {
        const f = i / N;
        let e = env(f * Math.PI * 2) * (1 + T.arcJitter * Math.sin(f * Math.PI * 6 + seed));
        if (e < 0) e = 0;
        gr.addColorStop(f, head + Math.min(1, full * e).toFixed(4) + ")");
      }
      return gr;
    }
    const x0 = cx - lx2() * rout, y0 = cy - ly2() * rout;
    const x1 = cx + lx2() * rout, y1 = cy + ly2() * rout;
    const gl = g.createLinearGradient(x0, y0, x1, y1);
    gl.addColorStop(0, head + Math.min(1, full * floorA).toFixed(4) + ")");
    gl.addColorStop(0.5, head + Math.min(1, full * floorA).toFixed(4) + ")");
    for (let i = 1; i <= 5; i++) {
      const t = 0.5 + 0.5 * i / 5;
      gl.addColorStop(t, head + Math.min(1, full * env(Math.acos(Math.max(-1, Math.min(1, 2 * t - 1))))).toFixed(4) + ")");
    }
    return gl;
  }
  var HANN_D = [-1, -2 / 3, -1 / 3, 0, 1 / 3, 2 / 3, 1];
  var HANN_V = [0, 0.25, 0.75, 1, 0.75, 0.25, 0];
  function rippleProfile(g, S, rin, rout, bands, profile) {
    const T = profile || THEME.water.ripple;
    const cx = S / 2, cy = S / 2, span = Math.max(1, rout - rin);
    const stops = [[0, 0]];
    for (let i = 0; i < bands.length; i++) {
      const r = bands[i][0], hw = bands[i][1], amp = bands[i][2] === void 0 ? 1 : bands[i][2];
      const o = (v) => (v - rin) / span;
      for (let k = 0; k < HANN_D.length; k++) {
        const v = o(r + HANN_D[k] * hw);
        if (v > 0 && v < 1) stops.push([v, amp * HANN_V[k]]);
      }
    }
    stops.push([1, 0]);
    stops.sort((a, b) => a[0] - b[0]);
    const rg = g.createRadialGradient(cx, cy, rin, cx, cy, rout);
    for (let i = 0; i < stops.length; i++) {
      rg.addColorStop(Math.max(0, Math.min(1, stops[i][0])), "rgba(255,255,255," + stops[i][1] + ")");
    }
    g.fillStyle = rg;
    g.beginPath();
    g.arc(cx, cy, rout, 0, Math.PI * 2);
    g.fill();
  }
  var rippleGeomWarned = false;
  function rippleGeomCheck() {
    const T = THEME.water.ripple;
    if (rippleGeomWarned) return;
    const gap = T.flankOffset - T.flankFrac - T.ridgeFrac;
    if (gap > 0.05 || gap < -0.3) {
      rippleGeomWarned = true;
      console.warn("[koi] Ripple geometry: bright ridge and dark band " + (gap > 0 ? "leave a gap of " + gap.toFixed(2) : "overlap by " + (-gap).toFixed(2)) + "\u03BB (flankOffset " + T.flankOffset + " \u2212 flankFrac " + T.flankFrac + " \u2212 ridgeFrac " + T.ridgeFrac + ") \u2014 they should just meet (within \xB10.05\u03BB).");
    }
  }
  var rippleScratch = null;
  function ensureRippleScratch(size, viewport) {
    const max = Math.ceil(Math.max(viewport.width, viewport.height) * 1.7);
    if (size > max) return null;
    if (!rippleScratch) {
      const c = document.createElement("canvas");
      rippleScratch = { c, g: c.getContext("2d"), size: 0 };
    }
    if (rippleScratch.c.width < size) {
      rippleScratch.c.width = size;
      rippleScratch.c.height = size;
    }
    return rippleScratch;
  }
  function createRipples({ config, viewport }) {
    const ripples = [];
    function spawnRipple(x, y, power) {
      const T = THEME.water.ripple;
      while (ripples.length >= T.maxLive) ripples.shift();
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        if (r.age > T.mergeAge) break;
        const dx = r.x - x, dy = r.y - y;
        if (Math.abs(r.power - power) < T.mergePower && dx * dx + dy * dy < T.mergeDist * T.mergeDist) return;
      }
      ripples.push(new Ripple(x, y, power, void 0, { viewport, config }));
    }
    return { ripples, spawnRipple, update(dt) {
      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].update(dt);
        if (ripples[i].dead) ripples.splice(i, 1);
      }
    }, draw(g) {
      for (let i = ripples.length - 1; i >= 0; i--) ripples[i].draw(g);
    } };
  }
  function createRainRipples({ viewport, config, profile }) {
    const P = profile || THEME.water.ripple;
    const list = [];
    const cap = P.maxLive || 140;
    return {
      get count() {
        return list.length;
      },
      get cap() {
        return cap;
      },
      spawn(x, y, power) {
        while (list.length >= cap) list.shift();
        const r = new Ripple(x, y, power, P, { viewport, config });
        r.useGpu = false;
        list.push(r);
      },
      update(dt) {
        for (let i = list.length - 1; i >= 0; i--) {
          list[i].update(dt);
          if (list[i].dead) list.splice(i, 1);
        }
      },
      draw(g) {
        for (let i = list.length - 1; i >= 0; i--) list[i].draw(g);
      },
      clear() {
        list.length = 0;
      }
    };
  }

  // src/storage/repository.js
  function createRepository() {
    return {
      getRaw(key) {
        try {
          return localStorage.getItem(key);
        } catch (e) {
          return null;
        }
      },
      read(key, fallback = null) {
        try {
          const raw = localStorage.getItem(key);
          return raw ? JSON.parse(raw) : fallback;
        } catch (e) {
          return fallback;
        }
      },
      write(key, value) {
        try {
          localStorage.setItem(key, JSON.stringify(value));
          return true;
        } catch (e) {
          return false;
        }
      }
    };
  }

  // src/input/input-router.js
  function createInputRouter(mouse) {
    const actions = /* @__PURE__ */ new Map();
    let mode = "feed";
    return {
      move(x, y) {
        mouse.x = x;
        mouse.y = y;
        mouse.active = true;
      },
      leave() {
        mouse.active = false;
      },
      register(name, action) {
        if (actions.has(name)) throw new Error("Duplicate input mode: " + name);
        actions.set(name, action);
        return () => actions.delete(name);
      },
      setMode(name) {
        if (!actions.has(name)) throw new Error("Unknown input mode: " + name);
        mode = name;
      },
      activate(x, y) {
        var _a;
        (_a = actions.get(mode)) == null ? void 0 : _a(x, y);
      },
      dispose() {
        actions.clear();
        mouse.active = false;
      }
    };
  }

  // src/input/browser-input.js
  function attachBrowserInput(router, canvas) {
    const move = (e) => router.move(e.clientX, e.clientY);
    const leave = () => router.leave();
    const click = (e) => {
      if (!e.defaultPrevented && e.target === canvas) router.activate(e.clientX, e.clientY);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseout", leave);
    window.addEventListener("click", click);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseout", leave);
      window.removeEventListener("click", click);
    };
  }

  // src/platform/desktop-bridge.js
  function attachDesktopBridge(router) {
    var _a, _b;
    window.__koiGeom = window.__koiGeom || { vx: 0, vy: 0, vw: 0, vh: 0, btn: null };
    let downBefore = false;
    const bridge = (sx, sy, down, feed) => {
      const g = window.__koiGeom, k = g.vw > 0 ? window.innerWidth / g.vw : 1;
      const x = (sx - g.vx) * k, y = (sy - g.vy) * k;
      router.move(x, y);
      if (down && !downBefore && feed !== false) router.activate(x, y);
      downBefore = down;
    };
    const previous = window.__koiMouse;
    window.__koiMouse = bridge;
    const invoke = (_b = (_a = window.__TAURI__) == null ? void 0 : _a.core) == null ? void 0 : _b.invoke;
    if (invoke) invoke("koi_geom").then((raw) => {
      const g = typeof raw === "string" ? JSON.parse(raw) : raw;
      if ((g == null ? void 0 : g.btn) && g.vw) window.__koiGeom = g;
    }).catch(() => {
    });
    return () => {
      if (window.__koiMouse === bridge) window.__koiMouse = previous;
    };
  }

  // src/storage/settings-store.js
  var SETTINGS_KEY = "koi.settings.v1";
  function readSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      const o = raw ? JSON.parse(raw) : null;
      return o && typeof o === "object" && !Array.isArray(o) ? o : {};
    } catch (e) {
      return {};
    }
  }
  function writeSettings(patch) {
    try {
      const next = { ...readSettings(), ...patch || {} };
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      return next;
    } catch (e) {
      return null;
    }
  }
  function clearSettings() {
    try {
      localStorage.removeItem(SETTINGS_KEY);
      return true;
    } catch (e) {
      return false;
    }
  }
  function onSettingsChange(cb) {
    const handler = (e) => {
      if (e.key === SETTINGS_KEY) cb(readSettings());
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }

  // src/platform/properties.js
  function asProperties(flat) {
    const out = {};
    for (const [k, v] of Object.entries(flat || {})) out[k] = { value: v };
    return out;
  }
  function canonicalTimeZone(value) {
    if (typeof value !== "string") return null;
    const zone = value.trim();
    if (!zone) return "";
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
    } catch (e) {
      return null;
    }
  }
  function attachProperties(config, syncKois) {
    const previous = window.wallpaperPropertyListener, previousLively = window.livelyPropertyListener;
    window.__koiHosted = !!(previous && typeof previous.applyUserProperties === "function");
    const numeric = { fishCount: [0, 300], fishSpeed: [0, 5], fishSize: [0.1, 5], rippleStrength: [0, 5], waterHue: [0, 360], weather: [0, 1], nightDim: [0, 1.3], clockFormat: [0, 1], qualityFloor: [0, 1] };
    const applyUserProperties = (properties) => {
      for (const [key, property] of Object.entries(properties || {})) {
        if (!(key in config) || !property || !("value" in property)) continue;
        let value = property.value;
        if (numeric[key]) {
          value = Number(value);
          if (!Number.isFinite(value)) continue;
          const [min, max] = numeric[key];
          value = Math.max(min, Math.min(max, value));
          if (key === "fishCount" || key === "weather" || key === "clockFormat") value = Math.round(value);
        } else if (typeof config[key] === "boolean") {
          if (typeof value !== "boolean") continue;
        } else if (typeof config[key] === "string") {
          if (typeof value !== "string") continue;
          if (key === "clockTimezone") {
            value = canonicalTimeZone(value);
            if (value === null) continue;
          }
        } else continue;
        config[key] = value;
        if (key === "fishCount") syncKois();
        if (key === "waterHue") document.body.style.backgroundColor = "hsl(" + value + ",75%,18%)";
      }
    };
    const applyGeneralProperties = (properties) => {
      const fps = Number(properties && properties.fps);
      if (Number.isFinite(fps) && fps >= 0) config.fps = fps;
    };
    window.wallpaperPropertyListener = { applyUserProperties, applyGeneralProperties };
    window.livelyPropertyListener = (name, value) => applyUserProperties({ [name]: { value } });
    applyUserProperties(asProperties(readSettings()));
    const offStore = onSettingsChange((next) => applyUserProperties(asProperties(next)));
    return () => {
      window.wallpaperPropertyListener = previous;
      window.livelyPropertyListener = previousLively;
      offStore();
    };
  }

  // src/ui/settings-panel.js
  var FALLBACK_TIMEZONES = [
    "UTC",
    "America/New_York",
    "America/Chicago",
    "America/Denver",
    "America/Los_Angeles",
    "America/Sao_Paulo",
    "Europe/London",
    "Europe/Paris",
    "Europe/Berlin",
    "Europe/Moscow",
    "Asia/Dubai",
    "Asia/Kolkata",
    "Asia/Shanghai",
    "Asia/Tokyo",
    "Asia/Seoul",
    "Asia/Singapore",
    "Australia/Sydney",
    "Pacific/Auckland"
  ];
  var TIMEZONE_OPTIONS = (() => {
    let zones = [];
    try {
      if (Intl.supportedValuesOf) zones = Intl.supportedValuesOf("timeZone");
    } catch (e) {
    }
    if (!zones.length) zones = FALLBACK_TIMEZONES.slice();
    if (!zones.includes("UTC")) zones.unshift("UTC");
    return [{ value: "", label: "Local time" }].concat(
      zones.map((zone) => ({ value: zone, label: zone }))
    );
  })();
  var FIELDS = [
    { key: "userName", type: "text", label: "Your Name", placeholder: "Shown in the greeting" },
    { key: "showClock", type: "bool", label: "Show Clock" },
    { key: "clockFormat", type: "select", label: "Clock Format", options: [{ value: 1, label: "24-hour (13:30)" }, { value: 0, label: "12-hour (1:30 PM)" }] },
    { key: "clockTimezone", type: "select", valueType: "string", label: "Clock Time Zone", options: TIMEZONE_OPTIONS },
    { key: "dayCycle", type: "bool", label: "Light Follows Real Time" },
    { key: "nightDim", type: "range", label: "Night Dimming", min: 0, max: 1.3, step: 0.01, sub: true },
    { key: "idleEvents", type: "bool", label: "Falling Leaves & Petals" },
    { key: "enableCaustics", type: "bool", label: "Enable Light Caustics" },
    { key: "enableFeeding", type: "bool", label: "Enable Feeding on Click" },
    { key: "shyFish", type: "bool", label: "Fish Avoid Cursor (Shy)" },
    // 0 = the floor the device profile picked; anything above it is a promise
    // "never get blurrier than this", so dragging left buys speed, right sharpness.
    { key: "qualityFloor", type: "range", label: "Quality Floor (0 = device auto)", min: 0, max: 1, step: 0.05 },
    { key: "fishCount", type: "range", label: "Number of Koi", min: 10, max: 200, step: 1 },
    { key: "fishSize", type: "range", label: "Fish Size Multiplier", min: 0.5, max: 3, step: 0.01 },
    { key: "fishSpeed", type: "range", label: "Fish Speed Multiplier", min: 0.5, max: 3, step: 0.01 },
    { key: "waterHue", type: "range", label: "Water Color Hue", min: 0, max: 360, step: 1 },
    { key: "rippleStrength", type: "range", label: "Ripple Strength", min: 0.1, max: 5, step: 0.01 },
    { key: "weather", type: "select", label: "Weather", options: [{ value: 0, label: "Clear" }, { value: 1, label: "Rain" }] }
  ];
  var CSS = `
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
  var GEAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 13a1.7 1.7 0 0 0 .35 1.9l.05.05a2 2 0 1 1-2.9 2.9l-.05-.05a1.7 1.7 0 0 0-1.9-.35 1.7 1.7 0 0 0-1 1.55V19a2 2 0 1 1-4 0v-.08a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.9.35l-.05.05a2 2 0 1 1-2.9-2.9l.05-.05a1.7 1.7 0 0 0 .35-1.9 1.7 1.7 0 0 0-1.55-1H5a2 2 0 1 1 0-4h.08A1.7 1.7 0 0 0 6.63 8.2a1.7 1.7 0 0 0-.35-1.9l-.05-.05a2 2 0 1 1 2.9-2.9l.05.05a1.7 1.7 0 0 0 1.9.35H11a1.7 1.7 0 0 0 1-1.55V2a2 2 0 1 1 4 0v.08a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.9-.35l.05-.05a2 2 0 1 1 2.9 2.9l-.05.05a1.7 1.7 0 0 0-.35 1.9V8a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.08a1.7 1.7 0 0 0-1.52 1z"/></svg>';
  function createSettingsPanel({ config }) {
    if (typeof document === "undefined") return () => {
    };
    if (window.__koiSettingsPanel) return window.__koiSettingsPanel.dispose;
    if (typeof applyThemeCssVars === "function") applyThemeCssVars();
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    const gear = document.createElement("button");
    gear.id = "koi-settings-gear";
    gear.type = "button";
    gear.title = "Settings";
    gear.innerHTML = GEAR_SVG;
    document.body.appendChild(gear);
    const panel = document.createElement("div");
    panel.id = "koi-settings-panel";
    const title = document.createElement("h2");
    title.textContent = "Pond Settings";
    panel.appendChild(title);
    document.body.appendChild(panel);
    const controls = {};
    FIELDS.forEach((spec) => {
      const configKey = spec.key;
      const row = document.createElement("div");
      row.className = "row" + (spec.type === "bool" ? " bool" : "") + (spec.sub ? " sub" : "");
      const lab = document.createElement("label");
      lab.className = "title";
      lab.textContent = spec.label;
      let input;
      if (spec.type === "bool") {
        input = document.createElement("input");
        input.type = "checkbox";
        row.appendChild(lab);
        row.appendChild(input);
      } else if (spec.type === "range") {
        input = document.createElement("input");
        input.type = "range";
        input.min = spec.min;
        input.max = spec.max;
        input.step = spec.step;
        row.appendChild(lab);
        row.appendChild(input);
      } else if (spec.type === "text") {
        input = document.createElement("input");
        input.type = "text";
        input.placeholder = spec.placeholder || "";
        input.autocomplete = "off";
        row.appendChild(lab);
        row.appendChild(input);
      } else {
        input = document.createElement("select");
        spec.options.forEach((o) => {
          const opt = document.createElement("option");
          opt.value = o.value;
          opt.textContent = o.label;
          input.appendChild(opt);
        });
        row.appendChild(lab);
        row.appendChild(input);
      }
      panel.appendChild(row);
      controls[configKey] = { input, spec };
      function commit() {
        let v = spec.type === "bool" ? input.checked : spec.type === "text" ? input.value : spec.type === "select" && spec.valueType === "string" ? input.value : Number(input.value);
        writeSettings({ [configKey]: v });
        if (window.wallpaperPropertyListener) {
          window.wallpaperPropertyListener.applyUserProperties({ [configKey]: { value: v } });
        }
        if (configKey === "dayCycle") updateSubRows();
      }
      input.addEventListener("input", commit);
      input.addEventListener("change", commit);
    });
    function updateSubRows() {
      const dayCycleOn = config.dayCycle !== false;
      panel.querySelectorAll(".row.sub").forEach((r) => {
        r.style.opacity = dayCycleOn ? "" : "0.4";
      });
    }
    function refresh() {
      for (const key in controls) {
        const { input, spec } = controls[key];
        const v = config[key];
        if (v === void 0) continue;
        if (spec.type === "bool") input.checked = !!v;
        else {
          input.value = v;
          if (spec.type === "select" && input.value !== String(v) && v !== "") {
            const opt = document.createElement("option");
            opt.value = v;
            opt.textContent = v;
            input.appendChild(opt);
            input.value = v;
          }
        }
      }
      updateSubRows();
    }
    function open() {
      panel.classList.add("open");
      refresh();
    }
    function close() {
      panel.classList.remove("open");
    }
    function toggle() {
      panel.classList.contains("open") ? close() : open();
    }
    gear.addEventListener("click", toggle);
    const resetBtn = document.createElement("button");
    const actions = document.createElement("div");
    actions.className = "actions";
    resetBtn.type = "button";
    resetBtn.textContent = "Reset to defaults";
    resetBtn.addEventListener("click", () => {
      clearSettings();
      location.reload();
    });
    actions.appendChild(resetBtn);
    panel.appendChild(actions);
    refresh();
    const prevApply = window.wallpaperPropertyListener && window.wallpaperPropertyListener.applyUserProperties;
    if (window.wallpaperPropertyListener && prevApply) {
      window.wallpaperPropertyListener.applyUserProperties = function(props) {
        prevApply(props);
        if (panel.classList.contains("open")) refresh();
      };
    }
    function dispose() {
      gear.remove();
      panel.remove();
      style.remove();
      delete window.__koiSettingsPanel;
    }
    window.__koiSettingsPanel = { open, close, toggle, dispose };
    try {
      if (new URLSearchParams(location.search).get("settings") === "1") {
        window.requestAnimationFrame(open);
      }
    } catch (e) {
    }
    return dispose;
  }

  // src/ui/top-stack.js
  var CSS2 = `
#koi-top-stack {
    /* The column's gap is a variable so children can compensate against it and
       expose an exact spacing of their own (the shortcuts dock does this). */
    --koi-stack-gap: clamp(10px, 1.6vh, 16px);
    /* Where the whole block (greeting + search + shortcuts) starts vertically.
       Keep it as one value so the three stay together; the usual column gap
       (with the shortcuts dock's own compensation) handles the spaces inside. */
    --koi-stack-top: clamp(72px, 21vh, 400px);
    position: fixed;
    top: var(--koi-stack-top);
    left: 50%;
    transform: translateX(-50%);
    z-index: 12;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--koi-stack-gap);
    width: min(620px, 52vw);
    box-sizing: border-box;
    pointer-events: none;   /* the column itself must not eat pond clicks */
}
#koi-top-stack > * { pointer-events: auto; }

/* Below the clock: phones, small/medium windows, and square-ish or portrait
   windows where a centred bar would reach under the clock's date line. */
@media (max-width: 1100px), (min-width: 721px) and (max-aspect-ratio: 14 / 9) {
    #koi-top-stack {
        --koi-stack-gap: 8px;
        /* Follow the same ~quarter-height placement, but never start higher
           than the point that clears the clock on narrow/square windows. */
        --koi-stack-top: max(clamp(72px, 21vh, 400px),
                              calc(10.5vh + 12.7vmin + 10px));
        top: var(--koi-stack-top);
        gap: var(--koi-stack-gap);
        width: min(620px, calc(100vw - 24px));
    }
}
@media (max-width: 380px) {
    #koi-top-stack { width: calc(100vw - 16px); }
}
/* Short, wide windows tighten the internal gaps to keep the block compact. */
@media (max-height: 560px) and (min-width: 1101px) {
    #koi-top-stack { --koi-stack-gap: 8px; gap: var(--koi-stack-gap); }
}
`;
  function ensureTopStack() {
    if (typeof document === "undefined") return null;
    const existing = document.getElementById("koi-top-stack");
    if (existing) return existing;
    const style = document.createElement("style");
    style.id = "koi-top-stack-style";
    style.textContent = CSS2;
    document.head.appendChild(style);
    const stack = document.createElement("div");
    stack.id = "koi-top-stack";
    document.body.appendChild(stack);
    return stack;
  }
  function releaseTopStack() {
    if (typeof document === "undefined") return;
    const stack = document.getElementById("koi-top-stack");
    if (stack && stack.children.length === 0) stack.remove();
    const style = document.getElementById("koi-top-stack-style");
    if (style && !document.getElementById("koi-top-stack")) style.remove();
  }

  // src/ui/greeting.js
  var PHRASES = {
    morning: [
      "Good morning",
      "Rise and shine",
      "Morning, the koi are awake",
      "A fresh start"
    ],
    afternoon: [
      "Good afternoon",
      "How do you do",
      "Hello again",
      "Hope your day is going well"
    ],
    evening: [
      "Good evening",
      "Welcome home",
      "How was your day",
      "Time to slow down"
    ],
    night: [
      "Good night",
      "Still up",
      "Sweet dreams",
      "The pond is quiet tonight"
    ]
  };
  function bandOf(hour) {
    if (hour >= 5 && hour < 12) return "morning";
    if (hour >= 12 && hour < 17) return "afternoon";
    if (hour >= 17 && hour < 21) return "evening";
    return "night";
  }
  var ROTATE_MS = 3 * 60 * 1e3;
  var TICK_MS = 60 * 1e3;
  var CSS3 = `
#koi-greeting {
    margin: 0;
    max-width: 100%;
    font-weight: 600;
    font-size: clamp(17px, 4.2vmin, 40px);
    line-height: 1.18;
    letter-spacing: 0;          /* the clock does not track its glyphs */
    text-align: center;
    max-width: min(100%, 24ch);  /* long phrases break onto a second line */
    text-wrap: balance;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
}
@media (max-width: 720px) {
    #koi-greeting { font-size: clamp(15px, 5.2vmin, 24px); }
}
`;
  function createGreeting({ config }) {
    if (typeof document === "undefined") return () => {
    };
    if (window.__koiGreeting) return window.__koiGreeting.dispose;
    const clock = THEME.clock || {};
    const style = document.createElement("style");
    style.id = "koi-greeting-style";
    style.textContent = CSS3;
    document.head.appendChild(style);
    const el = document.createElement("p");
    el.id = "koi-greeting";
    el.style.fontFamily = clock.font || "";
    el.style.color = clock.color || "";
    const stack = ensureTopStack() || document.body;
    stack.insertBefore(el, stack.firstChild);
    let name = typeof config.userName === "string" ? config.userName.trim() : "";
    let band = "";
    let phrase = "";
    let lastRotate = 0;
    let ticking = null;
    const nowHour = () => {
      const d = /* @__PURE__ */ new Date();
      return d.getHours() + d.getMinutes() / 60;
    };
    function pick(nextBand) {
      const list = PHRASES[nextBand] || PHRASES.morning;
      let choice = list[Math.floor(Math.random() * list.length)];
      if (list.length > 1 && choice === phrase) {
        choice = list[(list.indexOf(choice) + 1) % list.length];
      }
      phrase = choice;
      lastRotate = Date.now();
    }
    function applyShadow() {
      var _a;
      const short = Math.min(window.innerWidth, window.innerHeight);
      const dir = THEME.light && THEME.light.dir || [1, 1];
      const off = short * (clock.shadowOffset || 0);
      const blur = short * (clock.shadowBlur || 0);
      const rf = short * 22e-4;
      const shift = (v) => (-v).toFixed(1) + "px ";
      const dark = shift(dir[0] * off) + shift(dir[1] * off) + blur.toFixed(1) + "px " + (clock.shadow || "rgba(8,34,36,") + ((_a = clock.shadowAlpha) != null ? _a : 0.62) + ")";
      const reflection = shift(dir[0] * rf) + shift(dir[1] * rf) + "0 rgba(150,220,215,0.20)";
      el.style.textShadow = dark + ", " + reflection;
    }
    function render(rotate) {
      const hour = nowHour();
      const nextBand = bandOf(hour);
      if (nextBand !== band) {
        band = nextBand;
        pick(band);
      } else if (rotate && Date.now() - lastRotate >= ROTATE_MS) {
        pick(band);
      }
      const text = name ? phrase + ", " + name : phrase;
      if (el.textContent !== text) el.textContent = text;
      applyShadow();
    }
    render(false);
    ticking = window.setInterval(() => render(true), TICK_MS);
    function setName(next) {
      name = typeof next === "string" ? next.trim() : "";
      render(false);
    }
    const offStorage = onSettingsChange((settings) => {
      setName(settings && typeof settings.userName === "string" ? settings.userName : "");
    });
    const host = window.wallpaperPropertyListener;
    const prevApply = host && host.applyUserProperties;
    if (prevApply) {
      host.applyUserProperties = function(props) {
        prevApply(props);
        if (props && props.userName && typeof props.userName.value === "string") {
          setName(props.userName.value);
        }
      };
    }
    function onVisible() {
      if (!document.hidden) render(true);
    }
    document.addEventListener("visibilitychange", onVisible);
    function dispose() {
      if (prevApply) host.applyUserProperties = prevApply;
      window.clearInterval(ticking);
      offStorage();
      document.removeEventListener("visibilitychange", onVisible);
      el.remove();
      style.remove();
      releaseTopStack();
      delete window.__koiGreeting;
    }
    window.__koiGreeting = {
      element: el,
      set name(value) {
        setName(value);
      },
      get name() {
        return name;
      },
      refresh: () => render(false),
      dispose
    };
    return dispose;
  }

  // src/ui/search-bar.js
  var GOOGLE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.86c2.26-2.08 3.58-5.14 3.58-8.86z"/><path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.9l-3.86-3c-1.08.72-2.45 1.16-4.09 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.27 14.3a7.2 7.2 0 0 1 0-4.6V6.61H1.29a12 12 0 0 0 0 10.78l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"/></svg>';
  var BING_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#0078D4" aria-hidden="true" focusable="false"><path d="m5.71 3l3.593 1.264v12.645l5.061-2.919l-2.48-1.165l-1.566-3.897l7.974 2.802v4.073l-8.984 5.183l-3.595-2z"/></svg>';
  var DUCKDUCKGO_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#DE5833" aria-hidden="true" focusable="false"><path d="M12 0C5.37 0 0 5.37 0 12s5.37 12 12 12 12-5.37 12-12S18.63 0 12 0zm0 .984C18.083.984 23.016 5.916 23.016 12S18.084 23.016 12 23.016.984 18.084.984 12C.984 5.917 5.916.984 12 .984zm0 .938C6.434 1.922 1.922 6.434 1.922 12c0 4.437 2.867 8.205 6.85 9.55-.237-.82-.776-2.753-1.6-6.052-1.184-4.741-2.064-8.606 2.379-9.813.047-.011.064-.064.03-.093-.514-.467-1.382-.548-2.233-.38a.06.06 0 0 1-.07-.058c0-.011 0-.023.011-.035.205-.286.572-.507.822-.64a1.843 1.843 0 0 0-.607-.335c-.059-.022-.059-.12-.006-.144.006-.006.012-.012.024-.012 1.749-.233 3.586.292 4.49 1.448.011.011.023.017.035.023 2.968.635 3.509 4.837 3.328 5.998a9.607 9.607 0 0 0 2.346-.576c.746-.286 1.008-.222 1.101-.053.1 1.193-.018.513-.28.81-.496.567-1.393 1.01-2.974 1.137-.546.044-1.029.024-1.445.006-.789-.035-1.339-.059-1.633.39-.192.298-.041.998 1.487 1.22 1.09.157 2.078.047 2.798-.034.643-.07 1.073-.118 1.172.069.21.402-.996 1.207-3.066 1.224-.158 0-.315-.006-.467-.011-1.283-.065-2.227-.414-2.816-.735a.094.094 0 0 1-.035-.017c-.105-.059-.31.045-.188.267.07.134.444.478 1.004.776-.058.466.087 1.184.338 2l.088-.016c.041-.009.087-.019.134-.025.507-.082.775.012.926.175.717-.536 1.913-1.294 2.03-1.154.583.694.66 2.332.53 2.99-.004.012-.017.024-.04.035-.274.117-1.783-.296-1.783-.511-.059-1.075-.26-1.173-.493-1.225h-.156c.006.006.012.018.018.03l.052.12c.093.257.24 1.063.13 1.26-.112.199-.835.297-1.284.303-.443.006-.543-.158-.637-.408-.07-.204-.103-.675-.103-.95a.857.857 0 0 1 .012-.216c-.134.058-.333.193-.397.281-.017.262-.017.682.123 1.149.07.221-1.518 1.164-1.74.99-.227-.181-.634-1.952-.459-2.67-.187.017-.338.075-.42.191-.367.508.093 2.933.582 3.248.257.169 1.54-.553 2.176-1.095.105.145.305.158.553.158.326-.012.782-.06 1.103-.158.192.45.423.972.613 1.388 4.47-1.032 7.803-5.037 7.803-9.82 0-5.566-4.512-10.078-10.078-10.078zm1.791 5.646c-.42 0-.678.146-.795.332-.023.047.047.094.094.07.14-.075.357-.161.701-.156.328.006.516.09.67.159l.023.01c.041.017.088-.03.059-.065-.134-.18-.332-.35-.752-.35zm-5.078.198a1.24 1.24 0 0 0-.522.082c-.454.169-.67.526-.67.76 0 .051.112.057.141.011.081-.123.21-.31.617-.478.408-.17.73-.146.951-.094.047.012.083-.041.041-.07a.989.989 0 0 0-.558-.211zm5.434 1.423a.651.651 0 0 0-.655.647.652.652 0 0 0 1.307 0 .646.646 0 0 0-.652-.647zm.283.262h.008a.17.17 0 0 1 .17.17c0 .093-.077.17-.17.17a.17.17 0 0 1-.17-.17c0-.09.072-.165.162-.17zm-5.358.076a.752.752 0 0 0-.758.758c0 .42.338.758.758.758s.758-.337.758-.758a.756.756 0 0 0-.758-.758zm.328.303h.01c.112 0 .2.089.2.2 0 .11-.088.197-.2.197a.195.195 0 0 1-.197-.198c0-.107.082-.194.187-.199z"/></svg>';
  var YAHOO_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#6001D2" aria-hidden="true" focusable="false"><path d="M3.2 4.2h4.5l4.3 7.2 4.3-7.2h4.5l-6.6 10.4v5.2h-4.4v-5.2z"/><circle cx="20.1" cy="17.6" r="1.35"/><path d="M18.85 4.2h2.5v8.2h-2.5z"/></svg>';
  var CHEVRON_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m2.5 4.5 3.5 3.5 3.5-3.5"/></svg>';
  var SEARCH_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.4"/><path d="m15.8 15.8 4.4 4.4"/></svg>';
  var ENGINES = [
    { id: "google", name: "Google", url: "https://www.google.com/search?q=", icon: GOOGLE_ICON },
    { id: "bing", name: "Bing", url: "https://www.bing.com/search?q=", icon: BING_ICON },
    { id: "duckduckgo", name: "DuckDuckGo", url: "https://duckduckgo.com/?q=", icon: DUCKDUCKGO_ICON },
    { id: "yahoo", name: "Yahoo", url: "https://search.yahoo.com/search?p=", icon: YAHOO_ICON }
  ];
  var ENGINE_MAP = {};
  ENGINES.forEach((engine) => {
    ENGINE_MAP[engine.id] = engine;
  });
  var SUGGEST_LIMIT = 8;
  var SUGGEST_DELAY = 160;
  var SUGGEST_TIMEOUT = 4e3;
  function suggestLanguage() {
    const tag = typeof navigator !== "undefined" && (navigator.language || "") || "en";
    return tag.split("-")[0] || "en";
  }
  var SUGGEST_SOURCES = {
    google: {
      url: (query) => "https://suggestqueries.google.com/complete/search?client=firefox&ie=utf-8&oe=utf-8&hl=" + suggestLanguage() + "&q=" + encodeURIComponent(query),
      parse: (payload) => payload && Array.isArray(payload[1]) ? payload[1] : []
    },
    bing: {
      url: (query) => "https://search.yahoo.com/sugg/gossip/gossip-us-ura/?output=sd1&nresults=10&command=" + encodeURIComponent(query),
      parse: (payload) => payload && Array.isArray(payload.r) ? payload.r.map((entry) => entry && entry.k) : []
    },
    duckduckgo: {
      // Fixed callback name: DuckDuckGo ignores any other and answers plain JSON.
      callbackName: "autocompleteCallback",
      url: (query) => "https://duckduckgo.com/ac/?type=list&q=" + encodeURIComponent(query),
      // type=list answers OpenSearch shape; without it DDG sends [{ phrase }].
      parse: (payload) => {
        if (!Array.isArray(payload)) return [];
        if (Array.isArray(payload[1])) return payload[1];
        return payload.map((entry) => entry && entry.phrase || (typeof entry === "string" ? entry : ""));
      }
    },
    yahoo: {
      url: (query) => "https://search.yahoo.com/sugg/gossip/gossip-us-ura/?output=sd1&nresults=10&command=" + encodeURIComponent(query),
      parse: (payload) => payload && Array.isArray(payload.r) ? payload.r.map((entry) => entry && entry.k) : []
    }
  };
  function isExtensionPage() {
    return typeof location !== "undefined" && /^(chrome|moz|ms-browser|safari-web)-extension:$/.test(location.protocol);
  }
  var CAN_FETCH_SUGGESTIONS = isExtensionPage();
  var jsonpSeq = 0;
  function openJsonp(url, callbackName, onResult) {
    if (typeof document === "undefined") return { cancel: () => {
    } };
    const name = callbackName || "__koiSuggest" + ++jsonpSeq;
    const script = document.createElement("script");
    let finished = false;
    let timer = 0;
    function teardown() {
      window.clearTimeout(timer);
      script.remove();
      try {
        delete window[name];
      } catch (error) {
        window[name] = void 0;
      }
    }
    function finish(payload) {
      if (finished) return;
      finished = true;
      teardown();
      onResult(payload);
    }
    window[name] = (payload) => finish(payload);
    timer = window.setTimeout(() => finish(null), SUGGEST_TIMEOUT);
    script.onerror = () => finish(null);
    script.async = true;
    script.src = url + "&callback=" + encodeURIComponent(name);
    document.head.appendChild(script);
    return { cancel: () => {
      if (!finished) {
        finished = true;
        teardown();
      }
    } };
  }
  async function fetchSuggestions(source, query, signal) {
    const response = await fetch(source.url(query), {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { Accept: "application/json, text/javascript;q=0.9, */*;q=0.8" }
    });
    if (!response.ok) return [];
    const body = await response.text();
    if (!body.trim()) return [];
    return source.parse(JSON.parse(body));
  }
  var CSS4 = `
#koi-search {
    /* Position belongs to #koi-top-stack, which also holds the greeting above it;
       the form only owns its own size, so the two cannot drift apart. */
    position: relative;
    /* The backdrop-filter below makes this form its own stacking context, so
       the suggestion panel's z-index only counts *inside* the bar. The shortcuts
       dock sits after it in the column and would paint over the open panel;
       raising the bar keeps its dropdown above the dock. */
    z-index: 5;
    width: 100%;
    height: 56px;
    display: flex;
    align-items: center;
    padding: 6px;
    box-sizing: border-box;
    border: 1px solid rgba(255, 255, 255, 0.30);
    border-radius: 28px;
    /* Liquid glass: a lit upper-left face, a transparent middle, and a darker
       water-toned lower edge. Inline gradients keep it independent of any image. */
    background:
        radial-gradient(130% 180% at 10% -40%, rgba(255,255,255,0.38), rgba(255,255,255,0) 55%),
        linear-gradient(115deg, rgba(235,250,241,0.15), rgba(232,244,236,0.04) 42%, rgba(7,32,33,0.24)),
        rgba(18,58,55,0.28);
    box-shadow:
        0 20px 48px rgba(0,14,15,0.30),
        0 3px 10px rgba(0,14,15,0.18),
        inset 0 1px 0 rgba(255,255,255,0.46),
        inset 0 -1px 0 rgba(0,0,0,0.18);
    -webkit-backdrop-filter: blur(18px) saturate(135%);
    backdrop-filter: blur(18px) saturate(135%);
    color: var(--koi-ink, #f1efdf);
    font: 16px/1.2 var(--koi-font, system-ui, sans-serif);
    transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
#koi-search:focus-within {
    border-color: rgba(231,238,220,0.58);
    box-shadow:
        0 24px 55px rgba(0,14,15,0.34),
        0 3px 12px rgba(0,14,15,0.20),
        inset 0 1px 0 rgba(255,255,255,0.56),
        inset 0 -1px 0 rgba(0,0,0,0.20),
        0 0 0 3px rgba(216,135,150,0.12);
}
.koi-search-engine { position: relative; flex: none; display: flex; align-items: center; }
#koi-search-engine-toggle {
    height: 44px;
    min-width: 50px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0 7px;
    border: 0;
    border-radius: 22px;
    background: transparent;
    color: var(--koi-ink, #f1efdf);
    cursor: pointer;
    font: inherit;
    transition: background 0.18s ease;
}
#koi-search-engine-toggle:hover { background: rgba(255,255,255,0.11); }
#koi-search-engine-toggle:focus-visible { outline: 2px solid var(--koi-accent, #d88796); outline-offset: 2px; }
.koi-engine-icon, .koi-engine-icon svg { width: 24px; height: 24px; display: block; }
.koi-search-caret { width: 12px; height: 12px; display: block; opacity: 0.68; transition: transform 0.18s ease; }
.koi-search-caret svg { width: 12px; height: 12px; display: block; }
#koi-search-engine-toggle[aria-expanded="true"] .koi-search-caret { transform: rotate(180deg); }
.koi-search-divider {
    width: 1px;
    height: 24px;
    flex: none;
    margin: 0 2px;
    background: rgba(255,255,255,0.20);
    box-shadow: 1px 0 0 rgba(0,0,0,0.10);
}
#koi-search-input {
    flex: 1;
    min-width: 0;
    width: 100%;
    height: 100%;
    padding: 0 10px;
    border: 0;
    outline: 0;
    background: transparent;
    color: #f7fbf7;
    font: inherit;
    letter-spacing: 0.005em;
    text-shadow: 0 1px 8px rgba(0,0,0,0.24);
    color-scheme: dark;
}
#koi-search-input::placeholder { color: rgba(236,246,239,0.64); opacity: 1; }
#koi-search-input::-webkit-search-cancel-button,
#koi-search-input::-webkit-search-decoration { -webkit-appearance: none; appearance: none; }
#koi-search-submit {
    width: 44px;
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid rgba(255,255,255,0.22);
    border-radius: 50%;
    background: linear-gradient(180deg, rgba(255,255,255,0.20), rgba(255,255,255,0.07));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.32), 0 2px 8px rgba(0,0,0,0.16);
    color: var(--koi-ink, #f1efdf);
    cursor: pointer;
    transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
}
#koi-search-submit:hover {
    background: linear-gradient(180deg, rgba(216,135,150,0.34), rgba(216,135,150,0.16));
    border-color: rgba(216,135,150,0.50);
    transform: scale(1.03);
}
#koi-search-submit:active { transform: scale(0.97); }
#koi-search-submit:focus-visible { outline: 2px solid var(--koi-accent, #d88796); outline-offset: 2px; }
#koi-search-submit svg { width: 20px; height: 20px; display: block; }
#koi-search-engine-menu {
    position: absolute;
    top: calc(100% + 10px);
    left: -2px;
    z-index: 2;
    display: none;
    flex-direction: column;
    gap: 4px;
    padding: 6px;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 22px;
    background:
        radial-gradient(130% 160% at 10% -40%, rgba(255,255,255,0.34), rgba(255,255,255,0) 58%),
        linear-gradient(145deg, rgba(235,250,241,0.16), rgba(7,32,33,0.30)),
        rgba(18,58,55,0.54);
    box-shadow:
        0 16px 38px rgba(0,14,15,0.34),
        inset 0 1px 0 rgba(255,255,255,0.44),
        inset 0 -1px 0 rgba(0,0,0,0.18);
    -webkit-backdrop-filter: blur(20px) saturate(140%);
    backdrop-filter: blur(20px) saturate(140%);
}
#koi-search-engine-menu.open { display: flex; }
.koi-engine-choice {
    width: 38px;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 50%;
    background: transparent;
    color: var(--koi-ink, #f1efdf);
    cursor: pointer;
    transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
}
.koi-engine-choice:hover { background: rgba(255,255,255,0.13); transform: translateY(-1px); }
.koi-engine-choice:focus-visible { outline: 2px solid var(--koi-accent, #d88796); outline-offset: 1px; }
.koi-engine-choice[aria-checked="true"] {
    background: rgba(216,135,150,0.22);
    border-color: rgba(216,135,150,0.52);
    box-shadow: 0 0 18px rgba(216,135,150,0.14), inset 0 1px 0 rgba(255,255,255,0.22);
}
.koi-engine-choice svg { width: 22px; height: 22px; display: block; }

/* Suggestions: the same liquid glass as the bar \u2014 lit crown, clear body, dark
   water at the base \u2014 so the dropdown reads as the bar's own surface. */
#koi-search-suggest {
    position: absolute;
    top: calc(100% + 10px);
    left: 0;
    right: 0;
    z-index: 3;
    display: none;
    flex-direction: column;
    gap: 2px;
    max-height: min(46vh, 372px);
    padding: 6px;
    box-sizing: border-box;
    /* The row area scrolls, not the panel, so the attribution line below stays
       visible however long the list gets. */
    overflow: hidden;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 22px;
    background:
        radial-gradient(130% 160% at 10% -40%, rgba(255,255,255,0.34), rgba(255,255,255,0) 58%),
        linear-gradient(145deg, rgba(235,250,241,0.16), rgba(7,32,33,0.30)),
        rgba(18,58,55,0.54);
    box-shadow:
        0 16px 38px rgba(0,14,15,0.34),
        inset 0 1px 0 rgba(255,255,255,0.44),
        inset 0 -1px 0 rgba(0,0,0,0.18);
    -webkit-backdrop-filter: blur(20px) saturate(140%);
    backdrop-filter: blur(20px) saturate(140%);
    animation: koi-suggest-in 0.16s ease-out;
}
#koi-search-suggest.open { display: flex; }
#koi-search-suggest-list {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
}
#koi-search-suggest-list::-webkit-scrollbar { width: 8px; }
#koi-search-suggest-list::-webkit-scrollbar-thumb {
    border-radius: 8px;
    background: rgba(255,255,255,0.20);
}
/* Attribution, not a choice: a quiet hairline the glass fades into. */
.koi-suggest-source {
    flex: none;
    margin-top: 2px;
    padding: 7px 12px 3px;
    border-top: 1px solid rgba(255,255,255,0.12);
    color: rgba(236,246,239,0.54);
    font-size: 11px;
    letter-spacing: 0.015em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-shadow: 0 1px 6px rgba(0,0,0,0.18);
}
@keyframes koi-suggest-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
}
.koi-suggest-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 12px;
    box-sizing: border-box;
    border: 1px solid transparent;
    border-radius: 16px;
    background: transparent;
    color: var(--koi-ink, #f1efdf);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background 0.14s ease, border-color 0.14s ease;
}
.koi-suggest-item:hover,
.koi-suggest-item[aria-selected="true"] {
    border-color: rgba(216,135,150,0.40);
    background: linear-gradient(180deg, rgba(216,135,150,0.26), rgba(216,135,150,0.14));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.20);
}
.koi-suggest-icon { flex: none; display: flex; opacity: 0.58; }
.koi-suggest-icon svg { width: 15px; height: 15px; display: block; }
.koi-suggest-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-shadow: 0 1px 6px rgba(0,0,0,0.22);
}
.koi-suggest-match { font-weight: 600; color: #ffffff; }

@media (max-width: 600px) {
    #koi-search { height: 48px; padding: 4px; border-radius: 24px; }
    #koi-search-engine-toggle { height: 40px; min-width: 44px; padding: 0 5px; }
    .koi-engine-icon, .koi-engine-icon svg { width: 21px; height: 21px; }
    #koi-search-input { padding: 0 6px; font-size: 15px; }
    #koi-search-submit { width: 38px; height: 38px; }
    #koi-search-submit svg { width: 18px; height: 18px; }
    #koi-search-engine-menu { top: calc(100% + 8px); }
    #koi-search-suggest { top: calc(100% + 8px); padding: 5px; border-radius: 20px; }
    .koi-suggest-item { padding: 8px 10px; font-size: 15px; }
}
@media (max-width: 380px) {
    #koi-search-input { font-size: 14px; }
    .koi-search-divider { display: none; }
}
@media (max-height: 620px) {
    #koi-search { height: 48px; padding: 4px; border-radius: 24px; }
    #koi-search-engine-toggle { height: 40px; }
}
@media (max-height: 560px) {
    #koi-search { height: 42px; }
    #koi-search-engine-toggle { height: 34px; min-width: 42px; }
    #koi-search-submit { width: 34px; height: 34px; }
    #koi-search-submit svg { width: 17px; height: 17px; }
    #koi-search-suggest { max-height: 38vh; }
}
@media (prefers-reduced-motion: reduce) {
    #koi-search, #koi-search-engine-toggle, .koi-search-caret,
    #koi-search-submit, .koi-engine-choice, .koi-suggest-item { transition: none; }
    #koi-search-suggest { animation: none; }
}
`;
  function createSearchBar({ config }) {
    if (typeof document === "undefined") return () => {
    };
    if (window.__koiSearchBar) return window.__koiSearchBar.dispose;
    if (typeof applyThemeCssVars === "function") applyThemeCssVars();
    const style = document.createElement("style");
    style.textContent = CSS4;
    document.head.appendChild(style);
    const form = document.createElement("form");
    form.id = "koi-search";
    form.setAttribute("role", "search");
    const engineWrap = document.createElement("div");
    engineWrap.className = "koi-search-engine";
    const toggle = document.createElement("button");
    toggle.id = "koi-search-engine-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-haspopup", "menu");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", "koi-search-engine-menu");
    const iconSlot = document.createElement("span");
    iconSlot.className = "koi-engine-icon";
    const caret = document.createElement("span");
    caret.className = "koi-search-caret";
    caret.innerHTML = CHEVRON_ICON;
    toggle.appendChild(iconSlot);
    toggle.appendChild(caret);
    const menu = document.createElement("div");
    menu.id = "koi-search-engine-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Search engine");
    const choices = {};
    ENGINES.forEach((engine) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = "koi-engine-choice";
      choice.setAttribute("role", "menuitemradio");
      choice.setAttribute("aria-checked", "false");
      choice.setAttribute("aria-label", engine.name);
      choice.title = engine.name;
      choice.innerHTML = engine.icon;
      choice.addEventListener("click", () => {
        setEngine(engine.id, true);
        closeMenu(true);
      });
      menu.appendChild(choice);
      choices[engine.id] = choice;
    });
    engineWrap.appendChild(toggle);
    engineWrap.appendChild(menu);
    const divider = document.createElement("span");
    divider.className = "koi-search-divider";
    const input = document.createElement("input");
    input.id = "koi-search-input";
    input.type = "search";
    input.name = "q";
    input.placeholder = "Search the web";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", "Search the web");
    input.setAttribute("enterkeyhint", "search");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", "koi-search-suggest-list");
    input.setAttribute("aria-expanded", "false");
    const submit = document.createElement("button");
    submit.id = "koi-search-submit";
    submit.type = "submit";
    submit.title = "Search";
    submit.setAttribute("aria-label", "Search");
    submit.innerHTML = SEARCH_ICON;
    form.appendChild(engineWrap);
    form.appendChild(divider);
    form.appendChild(input);
    form.appendChild(submit);
    const suggest = document.createElement("div");
    suggest.id = "koi-search-suggest";
    form.appendChild(suggest);
    const suggestList = document.createElement("div");
    suggestList.id = "koi-search-suggest-list";
    suggestList.setAttribute("role", "listbox");
    suggestList.setAttribute("aria-label", "Search suggestions");
    suggest.appendChild(suggestList);
    const suggestSource = document.createElement("div");
    suggestSource.className = "koi-suggest-source";
    suggestSource.setAttribute("aria-hidden", "true");
    suggest.appendChild(suggestSource);
    const suggestState = {
      items: [],
      active: -1,
      timer: 0,
      token: 0,
      pending: null,
      controller: null
    };
    function runSearch(value) {
      const query = String(value === void 0 ? input.value : value).trim();
      if (!query) {
        input.focus();
        return;
      }
      closeSuggest();
      const engine = ENGINE_MAP[config.searchEngine] || ENGINES[0];
      window.location.assign(engine.url + encodeURIComponent(query));
    }
    function closeSuggest() {
      window.clearTimeout(suggestState.timer);
      suggestState.timer = 0;
      cancelSuggestRequest();
      suggestState.items = [];
      suggestState.active = -1;
      suggest.classList.remove("open");
      suggestList.textContent = "";
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }
    function cancelSuggestRequest() {
      if (suggestState.pending) {
        suggestState.pending.cancel();
        suggestState.pending = null;
      }
      if (suggestState.controller) {
        suggestState.controller.abort();
        suggestState.controller = null;
      }
    }
    function setActiveSuggestion(index) {
      const rows = suggestList.children;
      suggestState.active = index;
      Array.prototype.forEach.call(rows, (row2, position) => {
        row2.setAttribute("aria-selected", String(position === index));
      });
      if (index < 0 || !rows[index]) {
        input.removeAttribute("aria-activedescendant");
        return;
      }
      const row = rows[index];
      input.setAttribute("aria-activedescendant", row.id);
      if (row.offsetTop < suggestList.scrollTop) {
        suggestList.scrollTop = row.offsetTop - 6;
      } else if (row.offsetTop + row.offsetHeight > suggestList.scrollTop + suggestList.clientHeight) {
        suggestList.scrollTop = row.offsetTop + row.offsetHeight - suggestList.clientHeight + 6;
      }
    }
    function renderSuggest(query, items) {
      suggestList.textContent = "";
      suggestState.items = items;
      suggestState.active = -1;
      if (!items.length) {
        closeSuggest();
        return;
      }
      items.forEach((text, index) => {
        const row = document.createElement("button");
        row.type = "button";
        row.id = "koi-suggest-" + index;
        row.className = "koi-suggest-item";
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", "false");
        row.tabIndex = -1;
        const glyph = document.createElement("span");
        glyph.className = "koi-suggest-icon";
        glyph.innerHTML = SEARCH_ICON;
        const label = document.createElement("span");
        label.className = "koi-suggest-label";
        const at = text.toLowerCase().indexOf(query.toLowerCase());
        if (at < 0) {
          label.textContent = text;
        } else {
          const match = document.createElement("strong");
          match.className = "koi-suggest-match";
          match.textContent = text.slice(at, at + query.length);
          label.appendChild(document.createTextNode(text.slice(0, at)));
          label.appendChild(match);
          label.appendChild(document.createTextNode(text.slice(at + query.length)));
        }
        row.appendChild(glyph);
        row.appendChild(label);
        row.addEventListener("pointerdown", (event) => event.preventDefault());
        row.addEventListener("pointerenter", () => setActiveSuggestion(index));
        row.addEventListener("click", () => {
          input.value = text;
          runSearch(text);
        });
        suggestList.appendChild(row);
      });
      const engine = ENGINE_MAP[config.searchEngine] || ENGINES[0];
      suggestSource.textContent = "Suggestions from " + engine.name;
      suggestList.scrollTop = 0;
      suggest.classList.add("open");
      input.setAttribute("aria-expanded", "true");
    }
    function cleanSuggestions(items) {
      const seen = {};
      const cleaned = [];
      items.forEach((item) => {
        const text = String(item || "").replace(/\s+/g, " ").trim();
        const key = text.toLowerCase();
        if (!text || seen[key]) return;
        seen[key] = true;
        cleaned.push(text);
      });
      return cleaned.slice(0, SUGGEST_LIMIT);
    }
    function loadSuggest(query) {
      const engine = ENGINE_MAP[config.searchEngine] || ENGINES[0];
      const source = SUGGEST_SOURCES[engine.id] || SUGGEST_SOURCES.google;
      const token = ++suggestState.token;
      cancelSuggestRequest();
      function deliver(payload) {
        if (token !== suggestState.token) return;
        suggestState.pending = null;
        suggestState.controller = null;
        if (input.value.trim() !== query) return;
        renderSuggest(query, cleanSuggestions(source.parse(payload) || []));
      }
      if (CAN_FETCH_SUGGESTIONS) {
        const controller = new AbortController();
        suggestState.controller = controller;
        fetchSuggestions(source, query, controller.signal).then(deliver).catch((error) => {
          if (error && error.name === "AbortError") return;
          deliver(null);
        });
      } else {
        suggestState.pending = openJsonp(source.url(query), source.callbackName, deliver);
      }
    }
    function scheduleSuggest() {
      const query = input.value.trim();
      window.clearTimeout(suggestState.timer);
      suggestState.timer = 0;
      if (!query) {
        closeSuggest();
        return;
      }
      suggestState.timer = window.setTimeout(() => {
        suggestState.timer = 0;
        loadSuggest(query);
      }, SUGGEST_DELAY);
    }
    input.addEventListener("input", scheduleSuggest);
    input.addEventListener("focus", () => {
      if (!input.value.trim() || suggestState.items.length) return;
      scheduleSuggest();
    });
    input.addEventListener("keydown", (event) => {
      const count = suggestList.children.length;
      if (event.key === "ArrowDown") {
        if (!count) {
          scheduleSuggest();
          return;
        }
        event.preventDefault();
        setActiveSuggestion(suggestState.active + 1 >= count ? 0 : suggestState.active + 1);
      } else if (event.key === "ArrowUp") {
        if (!count) return;
        event.preventDefault();
        setActiveSuggestion(suggestState.active - 1 < 0 ? count - 1 : suggestState.active - 1);
      } else if (event.key === "Escape") {
        if (!suggest.classList.contains("open")) return;
        event.preventDefault();
        closeSuggest();
      } else if (event.key === "Tab") {
        closeSuggest();
      } else if (event.key === "Enter") {
        const picked = suggestState.items[suggestState.active];
        if (!picked) return;
        event.preventDefault();
        input.value = picked;
        runSearch(picked);
      }
    });
    form.addEventListener("focusout", (event) => {
      if (event.relatedTarget && form.contains(event.relatedTarget)) return;
      closeSuggest();
    });
    function onSuggestOutside(event) {
      if (!suggest.classList.contains("open")) return;
      if (form.contains(event.target)) return;
      closeSuggest();
    }
    document.addEventListener("pointerdown", onSuggestOutside);
    (ensureTopStack() || document.body).appendChild(form);
    function setEngine(id, persist) {
      const engine = ENGINE_MAP[id] || ENGINES[0];
      config.searchEngine = engine.id;
      iconSlot.innerHTML = engine.icon;
      toggle.title = "Search engine: " + engine.name;
      toggle.setAttribute("aria-label", "Search engine: " + engine.name + ". Open engine picker");
      ENGINES.forEach((item) => {
        choices[item.id].setAttribute("aria-checked", String(item.id === engine.id));
      });
      if (persist) writeSettings({ searchEngine: engine.id });
      if (input.value.trim()) scheduleSuggest();
      else closeSuggest();
    }
    function openMenu() {
      closeSuggest();
      menu.classList.add("open");
      toggle.setAttribute("aria-expanded", "true");
      const selected = choices[config.searchEngine] || choices[ENGINES[0].id];
      window.requestAnimationFrame(() => selected.focus());
    }
    function closeMenu(focusToggle) {
      if (!menu.classList.contains("open")) return;
      menu.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
      if (focusToggle) toggle.focus();
    }
    toggle.addEventListener("click", () => {
      menu.classList.contains("open") ? closeMenu() : openMenu();
    });
    toggle.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        openMenu();
      }
    });
    menu.addEventListener("keydown", (event) => {
      const items = Array.from(menu.querySelectorAll(".koi-engine-choice"));
      const index = items.indexOf(document.activeElement);
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        items[index < 0 ? 0 : (index + 1) % items.length].focus();
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        items[index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length].focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0].focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === "Tab") {
        closeMenu();
      }
    });
    function onOutsidePointer(event) {
      if (!menu.classList.contains("open")) return;
      if (engineWrap.contains(event.target)) return;
      closeMenu();
    }
    function onDocumentKey(event) {
      if (event.key === "Escape" && menu.classList.contains("open")) closeMenu(true);
    }
    document.addEventListener("pointerdown", onOutsidePointer);
    document.addEventListener("keydown", onDocumentKey);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      runSearch(input.value);
    });
    const offStorage = onSettingsChange((settings) => {
      if (settings && typeof settings.searchEngine === "string") {
        setEngine(settings.searchEngine, false);
      } else {
        setEngine(ENGINES[0].id, false);
      }
    });
    setEngine(config.searchEngine, false);
    function dispose() {
      offStorage();
      closeSuggest();
      document.removeEventListener("pointerdown", onOutsidePointer);
      document.removeEventListener("pointerdown", onSuggestOutside);
      document.removeEventListener("keydown", onDocumentKey);
      form.remove();
      style.remove();
      releaseTopStack();
      delete window.__koiSearchBar;
    }
    window.__koiSearchBar = { open: openMenu, close: closeMenu, dispose };
    return dispose;
  }

  // src/ui/shortcuts.js
  var MAX_SHORTCUTS = 24;
  var MAX_NAME = 24;
  var SETTINGS_KEY2 = "shortcuts";
  var YOUTUBE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#FF0033" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8Z"/><path fill="#fff" d="M9.6 15.6V8.4L15.8 12 9.6 15.6Z"/></svg>';
  var GMAIL_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M2 18.5V6.2l4 3V19H3.5A1.5 1.5 0 0 1 2 18.5Z"/><path fill="#34A853" d="M22 18.5V6.2l-4 3V19h2.5a1.5 1.5 0 0 0 1.5-1.5Z"/><path fill="#FBBC04" d="M2 6.2 12 13.6 22 6.2V4.5A1.5 1.5 0 0 0 20.5 3H20l-8 5.9L4 3h-.5A1.5 1.5 0 0 0 2 4.5v1.7Z"/><path fill="#EA4335" d="M2 4.5A1.5 1.5 0 0 1 3.5 3H4l8 5.9L20 3h.5A1.5 1.5 0 0 1 22 4.5v1.7l-10 7.4L2 6.2V4.5Z"/></svg>';
  var DRIVE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><defs><clipPath id="koi-drive-triangle"><path d="M12 3 1.6 21h20.8Z"/></clipPath></defs><g clip-path="url(#koi-drive-triangle)"><rect x="0" y="0" width="12" height="24" fill="#4285F4"/><rect x="12" y="0" width="12" height="24" fill="#FBBC04"/><path fill="#0F9D58" d="M0 16.6 12 24l12-7.4V24H0Z"/></g></svg>';
  var GEMINI_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><defs><linearGradient id="koi-gemini-gradient" x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse"><stop stop-color="#4B90FF"/><stop offset="1" stop-color="#9B72CB"/></linearGradient></defs><path fill="url(#koi-gemini-gradient)" d="M12 2c.62 4.9 2.6 7.38 7.5 8-4.9.62-6.88 3.1-7.5 8-.62-4.9-2.6-7.38-7.5-8 4.9-.62 6.88-3.1 7.5-8Z"/><path fill="url(#koi-gemini-gradient)" opacity=".72" d="M19 14.2c.28 2.2 1.2 3.3 3.2 3.7-2 .4-2.92 1.5-3.2 3.7-.28-2.2-1.2-3.3-3.2-3.7 2-.4 2.92-1.5 3.2-3.7Z"/></svg>';
  var MEET_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#00897B" d="M3 7.5A2.5 2.5 0 0 1 5.5 5h8A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 16.5v-9Z"/><path fill="#00AC47" d="M16 10.4 20.7 7.6c.7-.4 1.3.05 1.3.8v7.2c0 .75-.6 1.2-1.3.8L16 13.6v-3.2Z"/></svg>';
  var PLUS_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M8 2.5v11M2.5 8h11"/></svg>';
  var CLOSE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="m3 3 6 6M9 3l-6 6"/></svg>';
  var DEFAULTS = [
    { name: "YouTube", url: "https://www.youtube.com/", icon: YOUTUBE_ICON },
    { name: "Gmail", url: "https://mail.google.com/", icon: GMAIL_ICON },
    { name: "Drive", url: "https://drive.google.com/", icon: DRIVE_ICON },
    { name: "Gemini", url: "https://gemini.google.com/", icon: GEMINI_ICON },
    { name: "Google Meet", url: "https://meet.google.com/", icon: MEET_ICON }
  ];
  var DEFAULT_ICONS = {};
  DEFAULTS.forEach((item) => {
    DEFAULT_ICONS[item.url] = item.icon;
  });
  var FAVICON_ENDPOINT = "https://www.google.com/s2/favicons?sz=64&domain=";
  function attachFavicon(mark, url, sources) {
    let candidates;
    if (Array.isArray(sources)) {
      candidates = sources.filter(Boolean);
    } else {
      if (navigator.onLine === false) return;
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch (e) {
        return;
      }
      if (!host) return;
      candidates = [FAVICON_ENDPOINT + encodeURIComponent(host)];
    }
    if (!candidates.length) return;
    const img = document.createElement("img");
    img.className = "koi-shortcut-favicon";
    img.alt = "";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    let next = 0;
    const tryNext = () => {
      if (next >= candidates.length) {
        img.remove();
        mark.classList.remove("has-favicon");
        return;
      }
      img.src = candidates[next++];
    };
    img.addEventListener("load", () => {
      img.classList.add("loaded");
      mark.classList.add("has-favicon");
    });
    img.addEventListener("error", tryNext);
    mark.appendChild(img);
    tryNext();
  }
  var RECENT_LIMIT = 6;
  var RECENT_FETCH = 24;
  var RECENT_DAYS = 7;
  function historyApi() {
    const root = typeof globalThis === "undefined" ? null : globalThis;
    if (!root) return null;
    if (root.chrome && root.chrome.history && typeof root.chrome.history.search === "function") return root.chrome.history;
    if (root.browser && root.browser.history && typeof root.browser.history.search === "function") return root.browser.history;
    return null;
  }
  function searchHistory(api) {
    const query = {
      text: "",
      startTime: Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1e3,
      maxResults: RECENT_FETCH
    };
    return new Promise((resolve) => {
      let settled = false;
      const finish = (list) => {
        if (settled) return;
        settled = true;
        resolve(Array.isArray(list) ? list : []);
      };
      try {
        const result = api.search(query, finish);
        if (result && typeof result.then === "function") result.then(finish, () => finish([]));
      } catch (e) {
        finish([]);
      }
    });
  }
  function originOf(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      return parsed.origin;
    } catch (e) {
      return "";
    }
  }
  function recentFromHistory(list) {
    const seen = /* @__PURE__ */ new Set();
    const sites = [];
    list.filter((entry) => entry && typeof entry.url === "string" && originOf(entry.url)).sort((a, b) => (b.lastVisitTime || 0) - (a.lastVisitTime || 0)).forEach((entry) => {
      const origin = originOf(entry.url);
      if (seen.has(origin)) return;
      seen.add(origin);
      const host = new URL(entry.url).hostname.replace(/^www\./, "");
      sites.push({
        name: sanitizeName(entry.title || host, entry.url),
        url: entry.url
      });
    });
    return sites;
  }
  function cachedFaviconSource(url) {
    try {
      const root = typeof globalThis === "undefined" ? null : globalThis;
      const runtime = root && root.chrome && root.chrome.runtime;
      if (runtime && typeof runtime.getURL === "function") {
        return runtime.getURL("/_favicon/?pageUrl=" + encodeURIComponent(url) + "&size=64");
      }
    } catch (e) {
    }
    return "";
  }
  function siteFaviconSources(url) {
    try {
      const parsed = new URL(url);
      const sources = [cachedFaviconSource(url), parsed.origin + "/favicon.ico"];
      if (parsed.protocol === "http:") sources.push("https://" + parsed.host + "/favicon.ico");
      return sources.filter((source, index) => source && sources.indexOf(source) === index);
    } catch (e) {
      return [];
    }
  }
  var CSS5 = `
#koi-shortcuts {
    /* \u2500\u2500 Placement \u2500\u2500
       Exact visible gap between the search bar and this dock, in one number.
       The parent column's own gap is subtracted from it, so changing this is
       all that is needed (the top stack's gap is tuned in src/ui/top-stack.js). */
    --koi-shortcut-gap: 30px;
    margin-top: calc(var(--koi-shortcut-gap) - var(--koi-stack-gap, 0px));
    --koi-shortcut-size: 44px;

    /* A dock, not a second bar: as wide as its tiles, capped by the column. */
    width: max-content;
    max-width: 100%;
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    border-radius: 24px;
    background:
        radial-gradient(120% 170% at 12% -40%, rgba(255,255,255,0.30), rgba(255,255,255,0) 58%),
        linear-gradient(140deg, rgba(235,250,241,0.13), rgba(232,244,236,0.035) 46%, rgba(7,32,33,0.22)),
        rgba(18,58,55,0.22);
    box-shadow:
        0 16px 38px rgba(0,14,15,0.26),
        0 2px 8px rgba(0,14,15,0.14),
        inset 0 1px 0 rgba(255,255,255,0.40),
        inset 0 -1px 0 rgba(0,0,0,0.16);
    -webkit-backdrop-filter: blur(14px) saturate(130%);
    backdrop-filter: blur(14px) saturate(130%);
    opacity: 0;
    transform: translateY(-5px);
    transition:
        opacity 0.4s ease,
        transform 0.45s cubic-bezier(0.2, 0.9, 0.25, 1);
}
#koi-shortcuts.in { opacity: 1; transform: none; }
#koi-shortcuts.editing { width: min(340px, 100%); }

.koi-shortcut-grid {
    display: grid;
    /* The column count is set per render (up to 6); auto-fit cannot resolve
       against the dock's max-content width and collapses to one column. */
    grid-template-columns: repeat(var(--koi-shortcut-cols, 1), var(--koi-shortcut-size, 44px));
    justify-content: center;
    gap: 6px;
}
.koi-shortcut-grid[hidden],
.koi-shortcut-form[hidden] { display: none; }
.koi-shortcut-cell {
    position: relative;
    width: var(--koi-shortcut-size, 44px);
    height: var(--koi-shortcut-size, 44px);
}

/* Second row: sites from the browser's history, separated by a hairline. */
.koi-recent {
    width: 100%;
    display: flex;
    justify-content: center;
    gap: 6px;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255,255,255,0.12);
}
.koi-recent[hidden] { display: none; }
#koi-shortcuts.editing .koi-recent { display: none; }
.koi-recent-cell {
    width: var(--koi-shortcut-size, 44px);
    height: var(--koi-shortcut-size, 44px);
}
.koi-shortcut.koi-recent-link { cursor: pointer; touch-action: auto; }

.koi-shortcut {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px solid transparent;
    border-radius: 14px;
    background: rgba(255,255,255,0.045);
    color: var(--koi-ink, #f1efdf);
    text-decoration: none;
    cursor: grab;
    /* The dock is draggable with mouse, pen and touch; this stops the browser
       from turning a touch drag into a scroll/cancel. */
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    transition: background 0.18s ease, border-color 0.18s ease,
                transform 0.18s ease, box-shadow 0.18s ease;
}
#koi-shortcuts.dragging,
#koi-shortcuts.dragging .koi-shortcut { cursor: grabbing; }
.koi-shortcut-cell.koi-drag-source { opacity: 0.26; }
.koi-shortcut-cell.koi-drag-source .koi-shortcut {
    background: rgba(255,255,255,0.03);
    border-color: rgba(255,255,255,0.14);
}
.koi-drag-ghost {
    position: fixed;
    z-index: 70;
    margin: 0;
    pointer-events: none;
    opacity: 0.96;
    filter: drop-shadow(0 14px 24px rgba(0,14,15,0.36));
    transform-origin: 50% 50%;
    will-change: transform;
}
.koi-drag-ghost .koi-shortcut {
    background: rgba(255,255,255,0.17);
    border-color: rgba(255,255,255,0.30);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.30);
}
.koi-drag-ghost .koi-shortcut-remove { display: none; }
.koi-shortcut:hover {
    background: rgba(255,255,255,0.12);
    border-color: rgba(255,255,255,0.20);
    box-shadow: 0 6px 14px rgba(0,14,15,0.18), inset 0 1px 0 rgba(255,255,255,0.26);
    transform: translateY(-2px);
}
.koi-shortcut:active { transform: translateY(0) scale(0.97); }
.koi-shortcut:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}
.koi-shortcut svg { width: 24px; height: 24px; display: block; }
.koi-shortcut-mark {
    position: relative;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
}
.koi-shortcut-letter {
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 9px;
    background: linear-gradient(160deg,
        hsla(var(--koi-shortcut-h, 168), 62%, 66%, 0.55),
        hsla(var(--koi-shortcut-h, 168), 55%, 38%, 0.45));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.26);
    color: #f7fbf7;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1;
    transition: opacity 0.18s ease;
}
/* The favicon fades in over the letter once the network fetch succeeds; if it
   never does (offline, blocked, missing), the letter stays as the fallback. */
.koi-shortcut-mark.has-favicon .koi-shortcut-letter { opacity: 0; }
.koi-shortcut-favicon {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: 7px;
    opacity: 0;
    transition: opacity 0.2s ease;
}
.koi-shortcut-favicon.loaded { opacity: 1; }

/* The remove control only exists on hover/focus: at rest the dock is icons. */
.koi-shortcut-remove {
    position: absolute;
    top: -5px;
    right: -5px;
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid rgba(255,255,255,0.28);
    border-radius: 50%;
    background: rgba(8,28,29,0.86);
    color: rgba(247,251,247,0.88);
    cursor: pointer;
    opacity: 0;
    transform: scale(0.8);
    pointer-events: none;
    transition: opacity 0.15s ease, transform 0.15s ease, background 0.15s ease;
}
.koi-shortcut-remove svg { width: 9px; height: 9px; display: block; }
.koi-shortcut-cell:hover .koi-shortcut-remove,
.koi-shortcut-remove:focus-visible {
    opacity: 1;
    transform: none;
    pointer-events: auto;
}
.koi-shortcut-remove:hover { background: rgba(203,124,140,0.92); color: #fff; }
.koi-shortcut-remove:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 1px;
}

.koi-shortcut-add {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px dashed rgba(255,255,255,0.26);
    border-radius: 14px;
    background: transparent;
    color: rgba(240,248,243,0.66);
    cursor: pointer;
    transition: color 0.18s ease, border-color 0.18s ease,
                background 0.18s ease, transform 0.18s ease;
}
.koi-shortcut-add:hover {
    color: #f7fbf7;
    border-color: rgba(255,255,255,0.46);
    background: rgba(255,255,255,0.08);
    transform: translateY(-2px);
}
.koi-shortcut-add:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}
.koi-shortcut-add svg { width: 16px; height: 16px; display: block; }

.koi-shortcut-form { display: grid; gap: 8px; }
.koi-shortcut-field {
    width: 100%;
    height: 38px;
    box-sizing: border-box;
    padding: 0 12px;
    border: 1px solid rgba(255,255,255,0.24);
    border-radius: 12px;
    background: linear-gradient(180deg, rgba(255,255,255,0.13), rgba(255,255,255,0.04));
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(0,0,0,0.12);
    color: #f7fbf7;
    font: 13.5px/1.2 var(--koi-font, system-ui, sans-serif);
    outline: 0;
    color-scheme: dark;
    transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.koi-shortcut-field::placeholder { color: rgba(236,246,239,0.52); opacity: 1; }
.koi-shortcut-field:focus {
    border-color: rgba(231,238,220,0.56);
    box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.36),
        0 0 0 3px rgba(216,135,150,0.12);
}
.koi-shortcut-field[aria-invalid="true"] { border-color: rgba(216,135,150,0.66); }
.koi-shortcut-error {
    margin: 0;
    color: #f0b7c0;
    font: 12px/1.3 var(--koi-font, system-ui, sans-serif);
}
.koi-shortcut-error:empty { display: none; }

.koi-shortcut-actions { display: flex; justify-content: flex-end; gap: 6px; }
.koi-shortcut-actions button {
    height: 34px;
    padding: 0 14px;
    border-radius: 17px;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
}
.koi-shortcut-cancel {
    border: 1px solid transparent;
    background: transparent;
    color: rgba(236,246,239,0.66);
}
.koi-shortcut-cancel:hover { color: #f7fbf7; background: rgba(255,255,255,0.08); }
.koi-shortcut-save {
    border: 1px solid rgba(232,168,180,0.62);
    background: linear-gradient(180deg, rgba(233,160,173,0.94), rgba(203,124,140,0.90));
    box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.50),
        inset 0 -1px 0 rgba(60,24,34,0.18);
    color: var(--koi-accent-ink, #34252b);
    font-weight: 600;
}
.koi-shortcut-save:hover { filter: brightness(1.06); }
.koi-shortcut-actions button:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}

@media (max-width: 480px) {
    #koi-shortcuts { --koi-shortcut-size: 40px; padding: 7px; border-radius: 21px; }
    .koi-shortcut-grid { gap: 5px; }
    .koi-recent { gap: 5px; margin-top: 6px; padding-top: 6px; }
    .koi-shortcut { border-radius: 12px; }
    .koi-shortcut svg { width: 22px; height: 22px; }
}
@media (prefers-reduced-motion: reduce) {
    #koi-shortcuts { transition: none; transform: none; }
    .koi-shortcut, .koi-shortcut-add, .koi-shortcut-remove,
    .koi-shortcut-favicon, .koi-shortcut-letter { transition: none; }
}
`;
  function sanitizeName(raw, url) {
    let name = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
    if (!name) {
      try {
        name = new URL(url).hostname.replace(/^www\./, "");
      } catch (e) {
        name = url;
      }
      name = name.slice(0, MAX_NAME);
    }
    return name;
  }
  function normalizeUrl(raw) {
    let value = String(raw == null ? "" : raw).trim();
    if (!value) return "";
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = "https://" + value;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      return parsed.href;
    } catch (e) {
      return "";
    }
  }
  function hueFor(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 360;
    return hash;
  }
  function loadItems(settings) {
    const source = settings || readSettings();
    const stored = source[SETTINGS_KEY2];
    if (!Array.isArray(stored)) {
      return DEFAULTS.map((item) => ({ name: item.name, url: item.url }));
    }
    const items = [];
    for (const entry of stored) {
      if (!entry || typeof entry !== "object") continue;
      const url = normalizeUrl(entry.url);
      if (!url) continue;
      items.push({ name: sanitizeName(entry.name, url), url });
      if (items.length >= MAX_SHORTCUTS) break;
    }
    return items;
  }
  function createShortcuts() {
    if (typeof document === "undefined") return () => {
    };
    if (window.__koiShortcuts) return window.__koiShortcuts.dispose;
    const style = document.createElement("style");
    style.id = "koi-shortcuts-style";
    style.textContent = CSS5;
    document.head.appendChild(style);
    const box = document.createElement("div");
    box.id = "koi-shortcuts";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "Shortcuts");
    const grid = document.createElement("div");
    grid.className = "koi-shortcut-grid";
    const recentRow = document.createElement("div");
    recentRow.className = "koi-recent";
    recentRow.hidden = true;
    recentRow.setAttribute("role", "navigation");
    recentRow.setAttribute("aria-label", "Recently browsed");
    const form = document.createElement("form");
    form.className = "koi-shortcut-form";
    form.hidden = true;
    form.setAttribute("novalidate", "");
    form.innerHTML = '<input id="koi-shortcut-name" class="koi-shortcut-field" type="text" name="name" placeholder="Name" aria-label="Shortcut name" autocomplete="off" maxlength="' + MAX_NAME + '"><input id="koi-shortcut-url" class="koi-shortcut-field" type="text" name="url" placeholder="example.com" aria-label="Shortcut address" autocomplete="off" spellcheck="false" inputmode="url"><p class="koi-shortcut-error" role="status" aria-live="polite"></p><div class="koi-shortcut-actions"><button type="button" class="koi-shortcut-cancel">Cancel</button><button type="submit" class="koi-shortcut-save">Add</button></div>';
    box.appendChild(grid);
    box.appendChild(recentRow);
    box.appendChild(form);
    (ensureTopStack() || document.body).appendChild(box);
    const nameInput = form.querySelector("#koi-shortcut-name");
    const urlInput = form.querySelector("#koi-shortcut-url");
    const errorEl = form.querySelector(".koi-shortcut-error");
    const cancelBtn = form.querySelector(".koi-shortcut-cancel");
    const addButton = { current: null };
    let items = loadItems();
    let editing = false;
    let dragState = null;
    let suppressClick = false;
    let recent = [];
    let recentToken = 0;
    function setError(text) {
      errorEl.textContent = text || "";
      if (text) urlInput.setAttribute("aria-invalid", "true");
      else urlInput.removeAttribute("aria-invalid");
    }
    function persist() {
      const result = writeSettings({ [SETTINGS_KEY2]: items });
      return !!result;
    }
    function tileFor(item) {
      const cell = document.createElement("div");
      cell.className = "koi-shortcut-cell";
      cell.dataset.name = item.name;
      cell.dataset.url = item.url;
      const link = document.createElement("a");
      link.className = "koi-shortcut";
      link.href = item.url;
      link.title = item.name;
      link.draggable = false;
      link.setAttribute("aria-label", item.name);
      link.addEventListener("pointerdown", (event) => beginDrag(event, cell, link));
      const known = DEFAULT_ICONS[item.url];
      if (known) {
        const mark = document.createElement("span");
        mark.className = "koi-shortcut-icon";
        mark.innerHTML = known;
        link.appendChild(mark);
      } else {
        const mark = document.createElement("span");
        mark.className = "koi-shortcut-mark";
        const letter = document.createElement("span");
        letter.className = "koi-shortcut-letter";
        letter.setAttribute("aria-hidden", "true");
        letter.style.setProperty("--koi-shortcut-h", String(hueFor(item.url)));
        letter.textContent = (item.name.match(/[a-z0-9]/i) || [item.name.charAt(0) || "?"])[0].toUpperCase();
        mark.appendChild(letter);
        attachFavicon(mark, item.url);
        link.appendChild(mark);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "koi-shortcut-remove";
      remove.setAttribute("aria-label", "Remove " + item.name);
      remove.title = "Remove " + item.name;
      remove.innerHTML = CLOSE_ICON;
      remove.addEventListener("click", () => {
        const index = items.indexOf(item);
        if (index < 0) return;
        items = items.slice(0, index).concat(items.slice(index + 1));
        persist();
        render();
      });
      cell.appendChild(link);
      cell.appendChild(remove);
      return cell;
    }
    function addTile() {
      const cell = document.createElement("div");
      cell.className = "koi-shortcut-cell koi-add-cell";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "koi-shortcut-add";
      button.setAttribute("aria-label", "Add a shortcut");
      button.title = "Add a shortcut";
      button.innerHTML = PLUS_ICON;
      button.addEventListener("click", openForm);
      addButton.current = button;
      cell.appendChild(button);
      return cell;
    }
    function render() {
      grid.textContent = "";
      items.forEach((item) => grid.appendChild(tileFor(item)));
      const hasAdd = items.length < MAX_SHORTCUTS;
      if (hasAdd) grid.appendChild(addTile());
      else addButton.current = null;
      const cells = items.length + (hasAdd ? 1 : 0);
      grid.style.setProperty("--koi-shortcut-cols", String(Math.max(1, Math.min(cells, 6))));
      renderRecent();
    }
    function recentTile(site) {
      const cell = document.createElement("div");
      cell.className = "koi-recent-cell";
      const link = document.createElement("a");
      link.className = "koi-shortcut koi-recent-link";
      link.href = site.url;
      link.title = site.name;
      link.draggable = false;
      link.setAttribute("aria-label", "Open " + site.name);
      const mark = document.createElement("span");
      mark.className = "koi-shortcut-mark";
      const letter = document.createElement("span");
      letter.className = "koi-shortcut-letter";
      letter.setAttribute("aria-hidden", "true");
      letter.style.setProperty("--koi-shortcut-h", String(hueFor(site.url)));
      letter.textContent = (site.name.match(/[a-z0-9]/i) || [site.name.charAt(0) || "?"])[0].toUpperCase();
      mark.appendChild(letter);
      attachFavicon(mark, site.url, siteFaviconSources(site.url));
      link.appendChild(mark);
      cell.appendChild(link);
      return cell;
    }
    function renderRecent() {
      const taken = /* @__PURE__ */ new Set();
      items.forEach((item) => {
        const origin = originOf(item.url);
        if (origin) taken.add(origin);
      });
      const sites = recent.filter((site) => !taken.has(originOf(site.url))).slice(0, RECENT_LIMIT);
      recentRow.textContent = "";
      if (!sites.length) {
        recentRow.hidden = true;
        return;
      }
      sites.forEach((site) => recentRow.appendChild(recentTile(site)));
      recentRow.hidden = false;
    }
    function refreshRecent() {
      const api = historyApi();
      if (!api) return;
      const token = ++recentToken;
      searchHistory(api).then((list) => {
        if (token !== recentToken) return;
        recent = recentFromHistory(list);
        renderRecent();
      });
    }
    function onVisibility() {
      if (document.visibilityState === "visible") refreshRecent();
    }
    function beginDrag(event, cell, link) {
      if (editing || dragState) return;
      if (event.button !== 0 || event.isPrimary === false) return;
      dragState = {
        cell,
        link,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
        ghost: null,
        startOrder: items.map((item) => item.url)
      };
      window.addEventListener("pointermove", onDragMove, { passive: false });
      window.addEventListener("pointerup", onDragEnd);
      window.addEventListener("pointercancel", onDragCancel);
    }
    function startDrag(event) {
      const drag = dragState;
      const rect = drag.cell.getBoundingClientRect();
      drag.moved = true;
      drag.cell.classList.add("koi-drag-source");
      box.classList.add("dragging");
      const ghost = drag.cell.cloneNode(true);
      ghost.classList.add("koi-drag-ghost");
      ghost.classList.remove("koi-drag-source");
      ghost.setAttribute("aria-hidden", "true");
      ghost.style.left = rect.left + "px";
      ghost.style.top = rect.top + "px";
      ghost.style.width = rect.width + "px";
      ghost.style.height = rect.height + "px";
      ghost.style.transform = "translate(0px, 0px) scale(1.07)";
      document.body.appendChild(ghost);
      drag.ghost = ghost;
      try {
        drag.link.setPointerCapture(drag.pointerId);
      } catch (e) {
      }
    }
    function onDragMove(event) {
      const drag = dragState;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (!drag.moved) {
        const dx2 = event.clientX - drag.startX;
        const dy2 = event.clientY - drag.startY;
        if (Math.sqrt(dx2 * dx2 + dy2 * dy2) < 6) return;
        startDrag(event);
      }
      event.preventDefault();
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (drag.ghost) {
        drag.ghost.style.transform = "translate(" + dx + "px, " + dy + "px) scale(1.07)";
      }
      reorderAt(event.clientX, event.clientY);
    }
    function reorderAt(x, y) {
      const drag = dragState;
      const under = document.elementFromPoint(x, y);
      if (!under || !under.closest) return;
      const target = under.closest(".koi-shortcut-cell");
      if (!target || target === drag.cell || target.contains(drag.cell)) return;
      if (!grid.contains(target)) return;
      if (target.classList.contains("koi-add-cell")) {
        grid.insertBefore(drag.cell, target);
        return;
      }
      const rect = target.getBoundingClientRect();
      const after = x - (rect.left + rect.width / 2) + (y - (rect.top + rect.height / 2)) > 0;
      grid.insertBefore(drag.cell, after ? target.nextSibling : target);
    }
    function cleanupDragListeners(drag) {
      window.removeEventListener("pointermove", onDragMove);
      window.removeEventListener("pointerup", onDragEnd);
      window.removeEventListener("pointercancel", onDragCancel);
      try {
        drag.link.releasePointerCapture(drag.pointerId);
      } catch (e) {
      }
    }
    function onDragEnd(event) {
      const drag = dragState;
      if (!drag || event.pointerId !== drag.pointerId) return;
      cleanupDragListeners(drag);
      if (!drag.moved) {
        dragState = null;
        return;
      }
      if (drag.ghost) drag.ghost.remove();
      drag.cell.classList.remove("koi-drag-source");
      box.classList.remove("dragging");
      suppressClick = true;
      window.setTimeout(() => {
        suppressClick = false;
      }, 80);
      const ordered = Array.from(grid.querySelectorAll(".koi-shortcut-cell:not(.koi-add-cell)")).map((cell) => ({ name: cell.dataset.name, url: cell.dataset.url }));
      const changed = ordered.length === drag.startOrder.length && ordered.some((entry, index) => entry.url !== drag.startOrder[index]);
      dragState = null;
      if (changed) {
        items = ordered.map((entry) => ({ name: sanitizeName(entry.name, entry.url), url: normalizeUrl(entry.url) })).filter((entry) => entry.url);
        persist();
        render();
      }
    }
    function onDragCancel() {
      const drag = dragState;
      if (!drag) return;
      cleanupDragListeners(drag);
      if (drag.ghost) drag.ghost.remove();
      drag.cell.classList.remove("koi-drag-source");
      box.classList.remove("dragging");
      dragState = null;
      render();
    }
    box.addEventListener("click", (event) => {
      if (!suppressClick) return;
      const link = event.target.closest && event.target.closest(".koi-shortcut");
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    }, true);
    box.addEventListener("dragstart", (event) => {
      if (event.target.closest && event.target.closest(".koi-shortcut")) event.preventDefault();
    });
    function openForm() {
      if (editing || items.length >= MAX_SHORTCUTS) return;
      editing = true;
      box.classList.add("editing");
      grid.hidden = true;
      form.hidden = false;
      setError("");
      nameInput.value = "";
      urlInput.value = "";
      window.requestAnimationFrame(() => nameInput.focus());
    }
    function closeForm(focusAdd) {
      if (!editing) return;
      editing = false;
      box.classList.remove("editing");
      form.hidden = true;
      grid.hidden = false;
      setError("");
      if (focusAdd && addButton.current) addButton.current.focus();
    }
    function submit() {
      const url = normalizeUrl(urlInput.value);
      if (!url) {
        setError("Enter a valid http or https address.");
        urlInput.focus();
        return;
      }
      if (items.some((item) => item.url === url)) {
        setError("That shortcut is already here.");
        urlInput.focus();
        return;
      }
      items = items.concat([{ name: sanitizeName(nameInput.value, url), url }]).slice(0, MAX_SHORTCUTS);
      persist();
      render();
      closeForm(true);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submit();
    });
    cancelBtn.addEventListener("click", () => closeForm(true));
    form.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeForm(true);
      }
    });
    function onOutsidePointer(event) {
      if (!editing) return;
      if (!box.contains(event.target)) closeForm(false);
    }
    document.addEventListener("pointerdown", onOutsidePointer);
    const offStorage = onSettingsChange((settings) => {
      if (dragState && dragState.moved) return;
      items = loadItems(settings);
      render();
    });
    document.addEventListener("visibilitychange", onVisibility);
    render();
    refreshRecent();
    window.requestAnimationFrame(() => box.classList.add("in"));
    function dispose() {
      offStorage();
      document.removeEventListener("pointerdown", onOutsidePointer);
      document.removeEventListener("visibilitychange", onVisibility);
      box.remove();
      style.remove();
      releaseTopStack();
      delete window.__koiShortcuts;
    }
    window.__koiShortcuts = {
      element: box,
      get items() {
        return items.map((item) => ({ ...item }));
      },
      open: openForm,
      close: closeForm,
      dispose
    };
    return dispose;
  }

  // src/ui/first-run.js
  var ONBOARDED_KEY = "onboarded-v2";
  var MAX_NAME2 = 24;
  var CARD_HOLD_MS = 260;
  var REVEAL_MS = 1e3;
  var BACKDROP_GRACE_MS = 600;
  var CSS6 = `
#koi-welcome {
    position: fixed;
    inset: 0;
    z-index: 60;                 /* above the gear (20) and the top stack (12) */
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    box-sizing: border-box;
    background: radial-gradient(120% 120% at 50% 0%, rgba(9,38,38,0.30), rgba(3,14,15,0.60) 72%);
    -webkit-backdrop-filter: blur(9px) saturate(115%);
    backdrop-filter: blur(9px) saturate(115%);
    opacity: 0;
    transition: opacity 0.3s ease;
    /* Click-through until it is actually visible: the first click of a session
     * belongs to the page that was just opened, not to an unseen dialog. */
    pointer-events: none;
}
#koi-welcome.in { opacity: 1; pointer-events: auto; }
#koi-welcome.revealing {
    opacity: 1;
    pointer-events: none;
    animation: koi-welcome-retract 0.95s cubic-bezier(0.33, 0.66, 0.24, 1) forwards;
}
#koi-welcome.leaving { pointer-events: none; }
/* The ring runs just ahead of the edge, like a ripple leaving a drop. */
#koi-welcome.revealing::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 46%;
    width: 14vmin;
    height: 14vmin;
    border-radius: 50%;
    border: 2px solid rgba(230, 245, 240, 0.42);
    transform: translate(-50%, -50%);
    pointer-events: none;
    animation: koi-welcome-ring 1.05s ease-out forwards;
}
@keyframes koi-welcome-retract {
    from { clip-path: circle(150% at 50% 46%); }
    to { clip-path: circle(0% at 50% 46%); }
}
@keyframes koi-welcome-ring {
    from { width: 12vmin; height: 12vmin; opacity: 0.5; border-width: 2px; }
    to { width: 220vmax; height: 220vmax; opacity: 0; border-width: 1px; }
}

#koi-welcome-card {
    position: relative;
    overflow: hidden;
    width: min(408px, 100%);
    max-width: 100%;
    box-sizing: border-box;
    padding: 28px 26px 22px;
    border: 1px solid rgba(255, 255, 255, 0.30);
    border-radius: 28px;
    /* Deeper than the search bar's glass on purpose: the card floats over water
     * that can be bright at noon, and sheer glass let the header sink into it.
     * The light still comes from the top-left, so it reads as the same material. */
    background:
        radial-gradient(120% 140% at 12% -30%, rgba(255,255,255,0.20), rgba(255,255,255,0) 54%),
        linear-gradient(168deg, rgba(30, 80, 73, 0.76), rgba(11, 40, 39, 0.86) 58%, rgba(6, 24, 25, 0.90));
    box-shadow:
        0 30px 70px rgba(0, 14, 15, 0.50),
        0 4px 14px rgba(0, 14, 15, 0.26),
        0 0 0 1px rgba(255, 255, 255, 0.06),
        inset 0 1px 0 rgba(255, 255, 255, 0.36),
        inset 0 -1px 0 rgba(0, 0, 0, 0.26),
        inset 0 34px 64px -44px rgba(255, 255, 255, 0.22);
    -webkit-backdrop-filter: blur(16px) saturate(132%);
    backdrop-filter: blur(16px) saturate(132%);
    color: var(--koi-ink, #f1efdf);
    font: 15px/1.5 var(--koi-font, system-ui, sans-serif);
    text-align: left;
    /* Entrance: the card drops in from above the centre line and settles, the
     * way something lowered into water finds its level. It starts partly
     * transparent and slightly small so the drop reads as depth, not a slide. */
    opacity: 0;
    transform: translateY(-34px) scale(0.972);
    /* Fast off the mark, then a short settle: the card should land, not float. */
    transition:
        opacity 0.26s ease,
        transform 0.46s cubic-bezier(0.2, 0.92, 0.24, 1);
    will-change: transform, opacity;
}

/* Caustics: the bright mesh light makes on a pond floor, drifting slowly across
 * the glass. Two ring layers at different scales run against each other, so the
 * pattern never repeats in step, and the whole thing is screen-blended at low
 * opacity \u2014 it should be felt more than seen. The layer is oversized and clipped
 * by the card's rounded box, so no edge of it ever shows. */
#koi-welcome-card::before {
    content: '';
    position: absolute;
    inset: -55%;
    z-index: 0;
    pointer-events: none;
    background:
        repeating-radial-gradient(circle at 34% 30%, rgba(232, 255, 248, 0.22) 0 1px, rgba(232, 255, 248, 0) 1px 9px),
        repeating-radial-gradient(circle at 70% 68%, rgba(255, 255, 255, 0.16) 0 1.5px, rgba(255, 255, 255, 0) 1.5px 13px),
        repeating-radial-gradient(circle at 52% 48%, rgba(198, 246, 240, 0.14) 0 2px, rgba(198, 246, 240, 0) 2px 19px);
    background-size: 124px 98px, 168px 142px, 238px 196px;
    mix-blend-mode: screen;
    /* Faint: over a deep card the caustics are texture, not a wash over the
     * header. Screen-blending them at full strength was half the blur. */
    opacity: 0.26;
    filter: blur(0.4px);
    animation: koi-welcome-caustic 22s ease-in-out infinite;
    will-change: transform;
}
@keyframes koi-welcome-caustic {
    0%   { transform: translate3d(-3%, -2%, 0) rotate(0deg) scale(1.04); }
    50%  { transform: translate3d(2.5%, 3%, 0) rotate(4deg) scale(1.1); }
    100% { transform: translate3d(-3%, -2%, 0) rotate(0deg) scale(1.04); }
}
#koi-welcome.in #koi-welcome-card { opacity: 1; transform: none; }
#koi-welcome.leaving #koi-welcome-card {
    opacity: 0;
    transform: translateY(-10px) scale(1.03);
    transition: opacity 0.26s ease, transform 0.32s ease;
}

/* The contents follow the card by a few frames, so the drop has an inside too. */
#koi-welcome .eyebrow,
#koi-welcome h2,
#koi-welcome .sub,
#koi-welcome-input,
#koi-welcome .actions {
    position: relative;
    z-index: 1;                  /* above the caustic layer */
    opacity: 0;
    transform: translateY(-6px);
    transition: opacity 0.28s ease, transform 0.34s cubic-bezier(0.2, 0.92, 0.24, 1);
}
#koi-welcome.in .eyebrow { opacity: 1; transform: none; transition-delay: 0.02s; }
#koi-welcome.in h2 { opacity: 1; transform: none; transition-delay: 0.05s; }
#koi-welcome.in .sub { opacity: 1; transform: none; transition-delay: 0.08s; }
#koi-welcome.in #koi-welcome-input { opacity: 1; transform: none; transition-delay: 0.11s; }
#koi-welcome.in .actions { opacity: 1; transform: none; transition-delay: 0.14s; }
#koi-welcome.leaving .eyebrow,
#koi-welcome.leaving h2,
#koi-welcome.leaving .sub,
#koi-welcome.leaving #koi-welcome-input,
#koi-welcome.leaving .actions {
    opacity: 0;
    transition: opacity 0.2s ease;
}

#koi-welcome .eyebrow {
    /* A badge, not a floating line: its own darker chip gives the tinted caps a
     * floor to sit on, so they stay readable whatever the pond is doing behind. */
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 4px 11px 4px 9px;
    border: 1px solid rgba(255, 255, 255, 0.20);
    border-radius: 999px;
    background: rgba(6, 26, 27, 0.46);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.15em;
    line-height: 1.5;
    text-transform: uppercase;
    color: #f4c4cd;
    white-space: nowrap;
}
#koi-welcome .eyebrow::before {
    content: '';
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--koi-accent, #d88796);
    box-shadow: 0 0 8px rgba(216, 135, 150, 0.75);
}
#koi-welcome h2 {
    margin: 14px 0 0;
    font-size: 23px;
    line-height: 1.24;
    font-weight: 600;
    letter-spacing: -0.005em;
    color: #f9fbf6;
    text-shadow: 0 1px 2px rgba(0, 12, 13, 0.38), 0 10px 26px rgba(0, 12, 13, 0.35);
}
#koi-welcome .sub {
    margin: 9px 0 20px;
    font-size: 13.5px;
    line-height: 1.5;
    color: rgba(226, 238, 230, 0.84);
}

#koi-welcome-input {
    width: 100%;
    height: 48px;
    box-sizing: border-box;
    padding: 0 16px;
    border: 1px solid rgba(255, 255, 255, 0.26);
    border-radius: 24px;
    background: linear-gradient(180deg, rgba(255,255,255,0.14), rgba(255,255,255,0.04));
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.30),
        inset 0 -1px 0 rgba(0, 0, 0, 0.14);
    color: #f7fbf7;
    font: inherit;
    font-size: 16px;              /* 16px keeps iOS from zooming on focus */
    letter-spacing: 0.005em;
    outline: 0;
    color-scheme: dark;
    transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
}
#koi-welcome-input::placeholder { color: rgba(228, 240, 232, 0.58); opacity: 1; }
#koi-welcome-input:focus {
    border-color: rgba(231, 238, 220, 0.58);
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.40),
        inset 0 -1px 0 rgba(0, 0, 0, 0.16),
        0 0 0 3px rgba(216, 135, 150, 0.14);
}

#koi-welcome .actions { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }
#koi-welcome-enter {
    height: 46px;
    border-radius: 23px;
    border: 1px solid rgba(232, 168, 180, 0.62);
    background: linear-gradient(180deg, rgba(233, 160, 173, 0.94), rgba(203, 124, 140, 0.90));
    box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.50),
        inset 0 -1px 0 rgba(60, 24, 34, 0.18),
        0 8px 22px rgba(0, 14, 15, 0.30);
    color: var(--koi-accent-ink, #34252b);
    font: inherit;
    font-weight: 600;
    letter-spacing: 0.01em;
    cursor: pointer;
    transition: filter 0.18s ease, transform 0.12s ease;
}
#koi-welcome-enter:hover { filter: brightness(1.07); }
#koi-welcome-enter:active { transform: scale(0.985); }
#koi-welcome-skip {
    align-self: center;
    padding: 6px 12px;
    border: 0;
    border-radius: 16px;
    background: transparent;
    color: rgba(230, 242, 234, 0.72);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: color 0.18s ease, background 0.18s ease;
}
#koi-welcome-skip:hover { color: #f7fbf7; background: rgba(255, 255, 255, 0.08); }
#koi-welcome button:focus-visible {
    outline: 2px solid var(--koi-accent, #d88796);
    outline-offset: 2px;
}

/* An empty name is not an error worth scolding \u2014 one small nudge, then it settles. */
#koi-welcome-card.nudge { animation: koi-welcome-nudge 0.32s ease; }
@keyframes koi-welcome-nudge {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-4px); }
    60% { transform: translateX(3px); }
    85% { transform: translateX(-2px); }
}

@media (max-height: 460px) {
    #koi-welcome-card { padding: 20px 20px 16px; border-radius: 22px; }
    #koi-welcome h2 { font-size: 19px; }
    #koi-welcome .sub { margin-bottom: 12px; }
}

@media (prefers-reduced-motion: reduce) {
    #koi-welcome, #koi-welcome-card { transition: opacity 0.18s linear; }
    #koi-welcome-card { transform: none; }
    #koi-welcome .eyebrow,
    #koi-welcome h2,
    #koi-welcome .sub,
    #koi-welcome-input,
    #koi-welcome .actions { transform: none; transition: opacity 0.18s linear; transition-delay: 0s !important; }
    #koi-welcome.revealing { animation: none; opacity: 0; transition: opacity 0.3s linear; }
    #koi-welcome.revealing::after { display: none; }
    #koi-welcome-card::before { animation: none; opacity: 0.35; }
    #koi-welcome-card.nudge { animation: none; }
}
`;
  function sanitize(raw) {
    return String(raw == null ? "" : raw).replace(/\s+/g, " ").trim().slice(0, MAX_NAME2);
  }
  function createFirstRun({ config }) {
    if (typeof document === "undefined") return () => {
    };
    if (window.__koiFirstRun) return window.__koiFirstRun.dispose;
    try {
      if (new URLSearchParams(location.search).get("settings") === "1") return () => {
      };
    } catch (e) {
    }
    if (window.__koiHosted) return () => {
    };
    const saved = readSettings();
    const existingName = typeof config.userName === "string" ? config.userName.trim() : "";
    if (saved[ONBOARDED_KEY] === true || existingName) return () => {
    };
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const style = document.createElement("style");
    style.id = "koi-welcome-style";
    style.textContent = CSS6;
    document.head.appendChild(style);
    const scrim = document.createElement("div");
    scrim.id = "koi-welcome";
    scrim.setAttribute("role", "dialog");
    scrim.setAttribute("aria-modal", "true");
    scrim.setAttribute("aria-labelledby", "koi-welcome-title");
    scrim.setAttribute("aria-describedby", "koi-welcome-sub");
    const card = document.createElement("form");
    card.id = "koi-welcome-card";
    card.setAttribute("novalidate", "");
    card.innerHTML = '<span class="eyebrow">Welcome to the pond</span><h2 id="koi-welcome-title">What should we call you?</h2><p class="sub" id="koi-welcome-sub">The koi will greet you by name. You can change it later in settings.</p><input id="koi-welcome-input" type="text" name="name" placeholder="Your name" aria-label="Your name" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="go" maxlength="' + MAX_NAME2 + '"><div class="actions"><button type="submit" id="koi-welcome-enter">Enter the pond</button><button type="button" id="koi-welcome-skip">Just the pond</button></div><p class="sr-only" id="koi-welcome-live" role="status" aria-live="polite"></p>';
    scrim.appendChild(card);
    document.body.appendChild(scrim);
    const input = card.querySelector("#koi-welcome-input");
    const enter = card.querySelector("#koi-welcome-enter");
    const skip = card.querySelector("#koi-welcome-skip");
    const live = card.querySelector("#koi-welcome-live");
    const previousFocus = document.activeElement;
    let done = false;
    let nudgeTimer = null;
    function save(name) {
      writeSettings({ userName: name, [ONBOARDED_KEY]: true });
      config.userName = name;
      if (window.wallpaperPropertyListener) {
        window.wallpaperPropertyListener.applyUserProperties({ userName: { value: name } });
      }
    }
    function settleGreeting() {
      const greeting = document.getElementById("koi-greeting");
      if (!greeting) return;
      if (reduceMotion) return;
      const lift = 10;
      greeting.style.transition = "none";
      greeting.style.opacity = "0";
      greeting.style.transform = "translateY(" + lift + "px)";
      window.requestAnimationFrame(() => {
        greeting.style.transition = "opacity 0.85s ease 0.12s, transform 0.95s cubic-bezier(0.2, 0.8, 0.25, 1) 0.12s";
        greeting.style.opacity = "1";
        greeting.style.transform = "translateY(0)";
        window.setTimeout(() => {
          greeting.style.transition = "";
          greeting.style.opacity = "";
          greeting.style.transform = "";
        }, 1200);
      });
    }
    function finish(name) {
      if (done) return;
      done = true;
      save(name);
      card.classList.add("leaving");
      scrim.classList.add("leaving");
      const start = reduceMotion ? 80 : CARD_HOLD_MS;
      window.setTimeout(() => {
        scrim.classList.add("revealing");
        settleGreeting();
        window.setTimeout(remove, reduceMotion ? 380 : REVEAL_MS);
      }, start);
    }
    function remove() {
      scrim.remove();
      style.remove();
      delete window.__koiFirstRun;
      if (previousFocus && typeof previousFocus.focus === "function") {
        try {
          previousFocus.focus({ preventScroll: true });
        } catch (e) {
        }
      }
    }
    function nudge() {
      live.textContent = "Type a name, or choose Just the pond.";
      card.classList.remove("nudge");
      void card.offsetWidth;
      card.classList.add("nudge");
      window.clearTimeout(nudgeTimer);
      nudgeTimer = window.setTimeout(() => card.classList.remove("nudge"), 360);
      input.focus();
    }
    card.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = sanitize(input.value);
      if (!name) {
        nudge();
        return;
      }
      finish(name);
    });
    skip.addEventListener("click", () => finish(""));
    let openedAt = 0;
    let press = null;
    scrim.addEventListener("pointerdown", (event) => {
      if (event.target !== scrim) {
        press = null;
        return;
      }
      press = performance.now() - openedAt < BACKDROP_GRACE_MS ? null : { x: event.clientX, y: event.clientY };
    });
    scrim.addEventListener("pointerup", (event) => {
      const start = press;
      press = null;
      if (!start || event.target !== scrim) return;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
      finish("");
    });
    scrim.addEventListener("pointercancel", () => {
      press = null;
    });
    scrim.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish("");
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [input, enter, skip].filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      scrim.classList.add("in");
      openedAt = performance.now();
      window.setTimeout(() => {
        try {
          input.focus({ preventScroll: true });
        } catch (e) {
        }
      }, reduceMotion ? 40 : 240);
    }));
    function dispose() {
      window.clearTimeout(nudgeTimer);
      scrim.remove();
      style.remove();
      delete window.__koiFirstRun;
    }
    window.__koiFirstRun = {
      get open() {
        return document.getElementById("koi-welcome") !== null;
      },
      finish,
      dispose
    };
    return dispose;
  }

  // src/ui/extension-switch.js
  var OFF_CLASS = "koi-extension-off";
  var CSS7 = `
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
  function installExtensionSwitch() {
    const enabled = readSettings().extensionEnabled !== false;
    if (!enabled) {
      window.__koiPaused = true;
      document.documentElement.classList.add(OFF_CLASS);
      const style = document.createElement("style");
      style.textContent = CSS7;
      document.head.appendChild(style);
      const screen = document.createElement("main");
      screen.id = "koi-extension-off";
      screen.innerHTML = '<section class="koi-off-card"><span class="koi-off-kicker">Koi Pond</span><h1>The pond is off.</h1><p>The extension is still installed, so this page can bring it back. Turn it on again whenever you want the pond to return.</p><button type="button">Turn on the pond</button></section>';
      document.body.appendChild(screen);
      const button = screen.querySelector("button");
      button.addEventListener("click", () => {
        writeSettings({ extensionEnabled: true });
        location.reload();
      });
    }
    onSettingsChange((settings) => {
      if (settings.extensionEnabled !== false !== enabled) location.reload();
    });
  }

  // src/pond/behavior.js
  function createBehavior({ config, viewport, time, kois, foods, mouse, spawnRipple, schoolSystem }) {
    const { schools, trailPoint, QUEUE_LEN, SOLO_RATIO: SOLO_RATIO2, SCHOOL_COUNT, SCHOOL_PERCEIVE_K, SCHOOL_PERCEIVE_MIN, SEP_W, ALIGN_W, COH_W, MAX_STEER } = schoolSystem;
    const FOOD_DETECT_RADIUS_SQ = 230400;
    const EAT_RADIUS = 20;
    const EAT_RADIUS_SQ = 400;
    const FEAR_RADIUS_SQ = 4e4;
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
        if (d < 1e-3) continue;
        const otherLength = (other.numSegments - 1) * other.segmentSpacing * config.fishSize * other.sizeMul;
        const personalSpace = (ownLength + otherLength) * 0.6;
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
      if (sepLength > 1e-3) {
        forceX += sepX / sepLength * SEP_W;
        forceY += sepY / sepLength * SEP_W;
      }
      if (neighborCount > 0) {
        const alignLength = Math.hypot(alignX, alignY);
        if (alignLength > 1e-3) {
          forceX += alignX / alignLength * ALIGN_W;
          forceY += alignY / alignLength * ALIGN_W;
        }
        const cohesionX = centerX / neighborCount - this.x;
        const cohesionY = centerY / neighborCount - this.y;
        const cohesionLength = Math.hypot(cohesionX, cohesionY);
        if (cohesionLength > 1e-3) {
          forceX += cohesionX / cohesionLength * COH_W;
          forceY += cohesionY / cohesionLength * COH_W;
        }
      }
      const turnFrom = (fx, fy, cap) => {
        const len = Math.hypot(fx, fy);
        if (len < 1e-3) return 0;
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
        this.speed = 0;
        if (!this.drop.splashed && p >= 0.55) {
          this.drop.splashed = true;
          const c = this.segments[0];
          const rs = config.rippleStrength;
          spawnRipple(c.x, c.y, 3.2 * rs);
        }
        if (p >= 1) {
          this.drop = null;
          this.speed = 2.4;
        }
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
      const minimumTurnRadius = bodyLength * this.type.turnRadius;
      const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      let desiredTurnRate = 0;
      let desiredSpeed = effectiveBaseSpeed;
      let behavior = "cruise";
      let wantHeading = null;
      const flock = this.computeFlockInfluence();
      const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
      const safeMargin = Math.max(50, bodyLength * 1);
      const probeDistance = Math.max(minimumTurnRadius * 1.15, this.speed * 60 * 0.9);
      let inwardX = 0, inwardY = 0, threat = 0;
      const consider = (room, comp, ix, iy) => {
        if (comp <= 0.02) return;
        const t = (room - safeMargin) / (comp * probeDistance);
        if (t < 1) {
          const w = 1 - Math.max(0, t);
          if (w > threat) {
            threat = w;
            inwardX = ix;
            inwardY = iy;
          }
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
        behavior = "edge";
        let inwardHeading = Math.atan2(inwardY, inwardX);
        wantHeading = inwardHeading;
        desiredTurnRate = clamp(wrapAngle(inwardHeading - this.heading) * 3, -1.45, 1.45);
        desiredSpeed = effectiveBaseSpeed * (1 - edgeThreat * 0.2);
      } else if (foodWins) {
        behavior = "food";
        let foodHeading = Math.atan2(target.y - this.y, target.x - this.x);
        wantHeading = foodHeading;
        desiredTurnRate = clamp(wrapAngle(foodHeading - this.heading) * 2.6, -1.45, 1.45);
        const fd = Math.sqrt(minDistSq);
        const near = clamp((fd - 14) / 110, 0.34, 1);
        desiredSpeed = effectiveBaseSpeed * 2.2 * near;
        if (minDistSq < EAT_RADIUS_SQ || this.bodyTouchesFood(target)) {
          foods.splice(foods.indexOf(target), 1);
          this.fedTimer = 51;
        }
      } else if (config.shyFish && mouse.active && distanceSq(this, mouse) < FEAR_RADIUS_SQ) {
        behavior = "flee";
        let fleeHeading = Math.atan2(this.y - mouse.y, this.x - mouse.x);
        wantHeading = fleeHeading;
        desiredTurnRate = clamp(wrapAngle(fleeHeading - this.heading) * 2.7, -1.35, 1.35);
        desiredSpeed = effectiveBaseSpeed * 2.8;
      } else if (this.schoolId >= 0 && schools[this.schoolId]) {
        behavior = "school";
        const s = schools[this.schoolId];
        const arcNow = s.arcLive !== void 0 ? s.arcLive : s.arc;
        const avail = Math.max(80, arcNow - (s.trail && s.trail.length ? s.trail[0].a : 0));
        const queueLen = Math.min(avail, QUEUE_LEN);
        const wantBack = (0.05 + 0.9 * this.schoolFrac) * QUEUE_LEN;
        const back = Math.min(wantBack, Math.max(30, avail - 30));
        const tp = trailPoint(s, back + Math.sin(time.elapsed * 0.35 + this.slotPhase) * 16);
        const fwd = s.curSpeed || s.speed;
        let tx = this.x, ty = this.y;
        if (tp) {
          const pnx = -tp.ty, pny = tp.tx;
          const side = this.schoolSide + Math.cos(time.elapsed * 0.29 + this.slotPhase) * 10;
          tx = tp.x + pnx * side;
          ty = tp.y + pny * side;
        }
        const kp = 8e-3;
        const fwdX = tp ? tp.tx : Math.cos(s.heading);
        const fwdY = tp ? tp.ty : Math.sin(s.heading);
        const dvx = fwdX * fwd + (tx - this.x) * kp;
        const dvy = fwdY * fwd + (ty - this.y) * kp;
        const dvLen = Math.hypot(dvx, dvy);
        if (dvLen > 1e-3) {
          const wantH = Math.atan2(dvy, dvx);
          wantHeading = wantH;
          desiredTurnRate = clamp(wrapAngle(wantH - this.heading) * 2.2, -1.2, 1.2);
          const err = Math.hypot(tx - this.x, ty - this.y);
          const catchUp = Math.min(2.6, 1 + err / 90);
          desiredSpeed = Math.min(dvLen, fwd * catchUp);
        }
      } else {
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
      }
      this.lastBehavior = behavior;
      if (behavior !== "edge") {
        if (behavior === "school") {
          desiredTurnRate += flock.sepTurn * 0.3;
        } else {
          const flockWeight = behavior === "food" ? 0.6 : behavior === "flee" ? 0.45 : 1;
          desiredTurnRate += flock.turn * flockWeight;
        }
      }
      let pivot = false;
      if (wantHeading !== null && behavior !== "school") {
        pivot = Math.abs(wrapAngle(wantHeading - this.heading)) > 2.39;
      }
      if (pivot) this.pivotTimer = 0.8;
      else if (this.pivotTimer > 0) {
        this.pivotTimer -= dt;
        pivot = true;
      }
      if (pivot) {
        desiredTurnRate = clamp(wrapAngle(wantHeading - this.heading) * 2.6, -2.6, 2.6);
        desiredSpeed = Math.min(desiredSpeed, effectiveBaseSpeed * 0.36);
      }
      this.lastPivot = pivot;
      const speedPerSecond = Math.max(this.speed, effectiveBaseSpeed * 0.42) * 60;
      let turnRadius = minimumTurnRadius;
      if (pivot) turnRadius = minimumTurnRadius * 0.05;
      else if (behavior === "food") turnRadius = minimumTurnRadius * 0.26;
      else if (this.schoolId >= 0) turnRadius = minimumTurnRadius * 0.32;
      const fastAct = behavior === "food" || behavior === "flee";
      const maxTurnRate = Math.min(
        pivot ? 2.6 : fastAct ? 1.6 : 1.15,
        speedPerSecond / turnRadius
      );
      const turnAcceleration = pivot ? 7 : 2.6;
      desiredTurnRate = clamp(desiredTurnRate, -maxTurnRate, maxTurnRate);
      this.turnRate += clamp(desiredTurnRate - this.turnRate, -turnAcceleration * dt, turnAcceleration * dt);
      this.turnRate = clamp(this.turnRate, -maxTurnRate, maxTurnRate);
      this.heading = wrapAngle(this.heading + this.turnRate * dt);
      let speedResponse = desiredSpeed > this.speed ? 1.8 : 1.15;
      if (pivot) speedResponse = 3.5;
      if (behavior === "food" || behavior === "flee") speedResponse = 4.5;
      this.speed += (desiredSpeed - this.speed) * Math.min(1, speedResponse * dt);
      let speedCap = effectiveBaseSpeed * 3.2;
      let speedFloor = effectiveBaseSpeed * 0.42;
      if (this.schoolId >= 0 && schools[this.schoolId]) {
        const ls = schools[this.schoolId].speed;
        speedCap = Math.max(speedCap, ls * 2.6);
        speedFloor = Math.min(speedFloor, ls * 0.55);
      }
      this.speed = clamp(this.speed, speedFloor, speedCap);
      this.vx = Math.cos(this.heading) * this.speed;
      this.vy = Math.sin(this.heading) * this.speed;
      this.x += this.vx * dtMult;
      this.y += this.vy * dtMult;
      if (this.x < 0) {
        this.x = 0;
        this.heading = Math.atan2(Math.sin(this.heading), Math.abs(Math.cos(this.heading)));
        this.turnRate = 0;
      }
      if (this.x > viewport.width) {
        this.x = viewport.width;
        this.heading = Math.atan2(Math.sin(this.heading), -Math.abs(Math.cos(this.heading)));
        this.turnRate = 0;
      }
      if (this.y < 0) {
        this.y = 0;
        this.heading = Math.atan2(Math.abs(Math.sin(this.heading)), Math.cos(this.heading));
        this.turnRate = 0;
      }
      if (this.y > viewport.height) {
        this.y = viewport.height;
        this.heading = Math.atan2(-Math.abs(Math.sin(this.heading)), Math.cos(this.heading));
        this.turnRate = 0;
      }
      this.vx = Math.cos(this.heading) * this.speed;
      this.vy = Math.sin(this.heading) * this.speed;
      this.swimCycle += (1.45 + this.speed * 60 * 0.075) * dt;
      this.angle = this.heading;
      this.segments[0].x = this.x;
      this.segments[0].y = this.y;
      let currentSpacing = this.segmentSpacing * config.fishSize * this.sizeMul;
      const MAX_JOINT_TURN = 0.17;
      const MAX_JOINT_RATE = 3.5;
      const maxJointTurn = MAX_JOINT_TURN;
      const maxJointStep = MAX_JOINT_RATE * dt;
      let prevAngle = this.bodyAngle;
      let firstJointAngle = null;
      if (!this.jointAngles) this.jointAngles = [];
      for (let i = 1; i < this.numSegments; i++) {
        let prev = this.segments[i - 1];
        let curr = this.segments[i];
        let dx = prev.x - curr.x;
        let dy = prev.y - curr.y;
        let dist = Math.sqrt(dx * dx + dy * dy);
        let a = dist > 1e-3 ? Math.atan2(dy, dx) : prevAngle !== null ? prevAngle : this.angle + Math.PI;
        if (prevAngle !== null) {
          let d = Math.atan2(Math.sin(a - prevAngle), Math.cos(a - prevAngle));
          a = prevAngle + Math.max(-maxJointTurn, Math.min(maxJointTurn, d));
        }
        curr.x = prev.x - Math.cos(a) * currentSpacing;
        curr.y = prev.y - Math.sin(a) * currentSpacing;
        const pa = this.jointAngles[i];
        if (pa !== void 0) {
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

  // src/pond/creatures/koi-fish.js
  function createKoiCreature({ config, viewport, time, kois, foods, mouse, spawnRipple, schoolSystem, drawFish }) {
    const { schools, trailPoint, QUEUE_LEN, SOLO_RATIO: SOLO_RATIO2, SCHOOL_COUNT, SCHOOL_PERCEIVE_K, SCHOOL_PERCEIVE_MIN, SEP_W, ALIGN_W, COH_W, MAX_STEER } = schoolSystem;
    class Koi {
      constructor(type, opts = {}) {
        this.type = type;
        this.typeId = type.id;
        this.segmentSpacing = this.type.segmentSpacing;
        this.origin = opts.origin || "spawned";
        this.custom = opts.custom === true;
        this.drop = null;
        this.shape = this.type.shape ? KOI_SHAPE.clampShape(this.type.shape) : null;
        this.skin = null;
        this.skinReady = false;
        this.name = "";
        this.x = Math.random() * viewport.width;
        this.y = Math.random() * viewport.height;
        this.vx = (Math.random() - 0.5) * 1;
        this.vy = (Math.random() - 0.5) * 1;
        this.baseSpeed = (0.4 + Math.random() * 0.4) * this.type.speedMultiplier;
        this.maxForce = 0.03;
        this.pickBreed();
        this.depth = Math.random();
        this.sizeMul = 0.4 + this.depth * 0.56;
        this.segments = [];
        this.numSegments = 12;
        for (let i = 0; i < this.numSegments; i++) {
          this.segments.push({ x: this.x, y: this.y });
        }
        this.angle = Math.atan2(this.vy, this.vx);
        this.heading = this.angle;
        this.turnRate = 0;
        this.speed = Math.hypot(this.vx, this.vy);
        this.bodyAngle = this.heading + Math.PI;
        const bodyLen = (this.numSegments - 1) * this.segmentSpacing * config.fishSize * this.sizeMul;
        this.waveFreq = 1 + Math.random() * 0.55;
        this.waveLen = 4.3 + Math.random() * 2.3;
        this.waveEnv = bodyLen * (0.07 + Math.random() * 0.06);
        this.collHalf = bodyLen * 0.5;
        this.collR = bodyLen * this.type.collisionRadius;
        this.collision = { shape: "capsule", half: this.collHalf, r: this.collR, end: this.type.collisionEnd };
        this.burstRate = 0.3 + Math.random() * 0.35;
        this.burstPhase = Math.random() * Math.PI * 2;
        this.turnBias = 0;
        this.turnBiasTarget = (Math.random() - 0.5) * 0.2;
        this.turnBiasTimer = 1.5 + Math.random() * 2.5;
        this.cruisePhase = Math.random() * Math.PI * 2;
        this.schoolId = Math.random() < this.type.soloRatio ? -1 : schoolSystem.nextSchool();
        this.schoolFrac = Math.random();
        this.schoolSide = (Math.random() - 0.5) * 110;
        this.slotPhase = Math.random() * Math.PI * 2;
        this.swimCycle = Math.random() * Math.PI * 2;
        this.fedTimer = 0;
        if (this.schoolId >= 0 && schools[this.schoolId] && schools[this.schoolId].trail) {
          const sc0 = schools[this.schoolId];
          const av0 = Math.max(80, (sc0.arcLive !== void 0 ? sc0.arcLive : sc0.arc) - sc0.trail[0].a);
          const ql0 = Math.min(av0, QUEUE_LEN);
          const tp0 = trailPoint(sc0, (0.05 + 0.9 * this.schoolFrac) * ql0);
          if (tp0) {
            this.x = tp0.x + -tp0.ty * this.schoolSide;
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
          if (r <= acc) {
            pick = breeds[k];
            break;
          }
        }
        this.applyBreed(pick);
      }
      applyBreed(pick) {
        this.breedId = pick.id || "custom-palette";
        this.breed = pick.name;
        const tint = (Math.random() - 0.5) * 0.18;
        this.color = varyHexColor(pick.body, tint);
        this.net = (pick.net || 0) * (0.75 + Math.random() * 0.5);
        this.sheen = (pick.sheen || 0) * (0.8 + Math.random() * 0.4);
        this.kuchi = pick.kuchi ? varyHexColor(pick.kuchi, tint * 0.6) : null;
        this.edge = pick.edge ? varyHexColor(pick.edge, tint * 0.6) : null;
        const BODY_SPAN = 0.78, NSEG = 11;
        this.spotRanges = [];
        const patches = pick.patches || [];
        for (let k = 0; k < patches.length; k++) {
          const pt = patches[k];
          const segs = pt.segs || [];
          if (!segs.length) continue;
          const u0 = Math.min(BODY_SPAN, segs[0] / NSEG);
          const u1 = Math.min(BODY_SPAN, (segs[segs.length - 1] + 1) / NSEG);
          this.spotRanges.push([
            u0,
            u1,
            varyHexColor(pt.color, tint * 0.6),
            pt.pw || 0.5
          ]);
        }
        if (!patches.length && pick.heads && pick.heads.length) {
          const u0 = Math.min(BODY_SPAN, pick.heads[0] / NSEG);
          const u1 = Math.min(BODY_SPAN, (pick.heads[pick.heads.length - 1] + 1) / NSEG);
          this.spotRanges.push([u0, u1, varyHexColor(pick.spot || "#ffffff", tint * 0.6), 0.52]);
        }
      }
      /** Collision push: move the whole body (all segments together, otherwise the fish is stretched) */
      translate(dx, dy) {
        this.x += dx;
        this.y += dy;
        const S = this.segments;
        for (let i = 0; i < S.length; i++) {
          S[i].x += dx;
          S[i].y += dy;
        }
      }
    }
    Object.assign(Koi.prototype, createBehavior({ config, viewport, time, kois, foods, mouse, spawnRipple, schoolSystem }));
    Koi.prototype.draw = function(ctx) {
      (this.type.draw || drawFish).call(this, ctx);
    };
    return { create: (type, opts) => new Koi(type, opts), Koi };
  }

  // src/features/clock.js
  var lx3 = () => THEME.light.dir[0];
  var ly3 = () => THEME.light.dir[1];
  function createClock({ viewport, config }) {
    let clockTime = "", clockDate = "", clockStamp = "";
    let zoneFormatter = null, zoneFormatterKey = "";
    function refreshClockText() {
      const d = /* @__PURE__ */ new Date();
      const timezone = config && typeof config.clockTimezone === "string" ? config.clockTimezone : "";
      const use24 = !config || Number(config.clockFormat) !== 0;
      const stamp = d.getFullYear() + "/" + d.getMonth() + "/" + d.getDate() + " " + d.getHours() + ":" + d.getMinutes() + "|" + (timezone || "local") + (use24 ? " 24" : " 12");
      if (stamp === clockStamp) return;
      clockStamp = stamp;
      let hours = d.getHours(), minutes = d.getMinutes(), day = d.getDate();
      let monthName = "", weekdayName = "";
      if (timezone) {
        if (timezone !== zoneFormatterKey) {
          zoneFormatterKey = timezone;
          try {
            zoneFormatter = new Intl.DateTimeFormat("en-US", {
              timeZone: timezone,
              month: "long",
              day: "numeric",
              weekday: "long",
              hour: "2-digit",
              minute: "2-digit",
              hourCycle: "h23"
            });
          } catch (e) {
            zoneFormatter = null;
          }
        }
        if (zoneFormatter) {
          const parts = {};
          for (const part of zoneFormatter.formatToParts(d)) parts[part.type] = part.value;
          if (parts.hour !== void 0 && parts.minute !== void 0) {
            hours = Number(parts.hour) % 24;
            minutes = Number(parts.minute);
            day = Number(parts.day);
            monthName = parts.month;
            weekdayName = parts.weekday;
          }
        }
      }
      const mm = String(minutes).padStart(2, "0");
      let hh = String(hours).padStart(2, "0");
      let suffix = "";
      if (!use24) {
        hh = String(hours % 12 || 12);
        suffix = hours < 12 ? " AM" : " PM";
      }
      clockTime = hh + ":" + mm + suffix;
      const months = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December"
      ];
      const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      clockDate = monthName && weekdayName ? monthName + " " + day + "  " + weekdayName : months[d.getMonth()] + " " + d.getDate() + "  " + weekdays[d.getDay()];
    }
    function drawClock(g) {
      const T = THEME.clock;
      if (!T.show) return;
      refreshClockText();
      const short = Math.min(viewport.width, viewport.height);
      const tSize = short * T.timeSize;
      const dSize = tSize * T.dateSize;
      const gap = tSize * T.gap;
      const [vert, horiz] = T.anchor.split("-");
      const mx = viewport.width * T.marginX, my = viewport.height * T.marginY;
      g.save();
      g.textBaseline = "middle";
      g.textAlign = horiz === "left" ? "left" : horiz === "right" ? "right" : "center";
      const cx = horiz === "left" ? mx : horiz === "right" ? viewport.width - mx : viewport.width / 2;
      const blockH = tSize + gap + dSize;
      const top = vert === "top" ? my : viewport.height - my - blockH;
      const timeY = top + tSize / 2;
      const dateY = top + tSize + gap + dSize / 2;
      const off = short * T.shadowOffset;
      g.shadowColor = T.shadow + T.shadowAlpha + ")";
      g.shadowBlur = short * T.shadowBlur;
      g.shadowOffsetX = -lx3() * off;
      g.shadowOffsetY = -ly3() * off;
      const rf = short * 22e-4;
      g.save();
      g.shadowColor = "transparent";
      g.fillStyle = "rgba(150,220,215,0.20)";
      g.font = "600 " + Math.round(tSize) + "px " + T.font;
      g.fillText(clockTime, cx - lx3() * rf, timeY - ly3() * rf);
      g.font = "400 " + Math.round(dSize) + "px " + T.font;
      g.fillText(clockDate, cx - lx3() * rf, dateY - ly3() * rf);
      g.restore();
      g.fillStyle = T.color;
      g.font = "600 " + Math.round(tSize) + "px " + T.font;
      g.fillText(clockTime, cx, timeY);
      g.font = "400 " + Math.round(dSize) + "px " + T.font;
      g.fillText(clockDate, cx, dateY);
      g.restore();
    }
    return { draw: drawClock };
  }

  // src/features/feeding.js
  function createFeeding({ config, foods, Food, spawnRipple }) {
    function feedAt(x, y) {
      if (config.enableFeeding) {
        const N = 20;
        const MAX_FOOD = 240;
        const startIdx = foods.length;
        for (let i = 0; i < N && foods.length < MAX_FOOD; i++) {
          let a = Math.random() * Math.PI * 2;
          let d = 8 + Math.pow(Math.random(), 0.6) * 48;
          const fx = x + Math.cos(a) * d;
          const fy = y + Math.sin(a) * d * 0.85;
          foods.push(new Food(fx, fy));
        }
        for (let i = startIdx; i < foods.length; i++) {
          foods[i].pop = 0.4 + Math.random() * 0.6;
        }
      }
      spawnRipple(x, y, 1.5 * config.rippleStrength);
    }
    return { feedAt };
  }

  // src/features/custom-fish.js
  function createCustomFish({ Koi, koiType, kois, config, viewport, spawnRipple, repository }) {
    const listeners = [];
    function listen(n, fn) {
      window.addEventListener(n, fn);
      listeners.push([n, fn]);
    }
    let customDefs = [];
    const customKoiById = /* @__PURE__ */ new Map();
    class CustomKoi extends Koi {
      constructor(def) {
        super(koiType, { custom: true, origin: "custom" });
        this.custom = true;
        this.customId = def.id;
        this.sizeMul = 0.5 + this.depth * 0.44;
        this.spotRanges = [];
        this.net = 0;
        this.sheen = 0;
        this.kuchi = null;
        this.edge = null;
        this.applyCustomDef(def);
      }
      applyCustomDef(def) {
        this.shape = KOI_SHAPE.clampShape(def.shape);
        this.name = def.name || "";
        this.color = def.color || "#ffffff";
        if (def.skin && def.skin !== this.skinSrc) {
          this.skinSrc = def.skin;
          const im = new Image();
          im.onload = () => {
            this.skin = im;
            this.skinReady = true;
            this.noseColor = noseColorOf(im);
          };
          im.src = def.skin;
        }
      }
    }
    function syncCustomFish() {
      for (let i = kois.length - 1; i >= 0; i--) {
        const k = kois[i];
        if (k.custom && !customDefs.some((d) => d && d.id === k.customId)) {
          kois.splice(i, 1);
          customKoiById.delete(k.customId);
        }
      }
      customDefs.slice(0, 6).forEach((d) => {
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
    const RELEASE_KEY = "koi.custom.release.v1";
    let lastReleaseRaw = "";
    function releaseFish(k) {
      if (!k) return;
      const cx = viewport.width * 0.5, cy = viewport.height * 0.5;
      for (let i = 0; i < k.segments.length; i++) {
        k.segments[i].x = cx;
        k.segments[i].y = cy;
      }
      k.x = cx;
      k.y = cy;
      k.heading = Math.random() * Math.PI * 2;
      k.angle = k.heading;
      k.speed = 0;
      k.depth = Math.max(0.45, k.depth);
      k.drop = { t: 0, dur: 1.05, splashed: false };
      spawnRipple(cx, cy, 0.8 * config.rippleStrength);
    }
    function checkRelease() {
      let raw = null;
      try {
        raw = repository.getRaw(RELEASE_KEY);
      } catch (e) {
        return;
      }
      if (!raw || raw === lastReleaseRaw) return;
      lastReleaseRaw = raw;
      let msg = null;
      try {
        msg = JSON.parse(raw);
      } catch (e) {
        return;
      }
      if (!msg || !msg.id || Date.now() - msg.t > 15e3) return;
      releaseFish(customKoiById.get(msg.id));
    }
    listen("storage", (e) => {
      if (e.key === RELEASE_KEY) {
        loadCustomFishFromStore();
        checkRelease();
      }
    });
    function loadCustomFishFromStore() {
      try {
        const raw = repository.getRaw("koi.custom.fish.v1");
        lastCustomRaw = raw;
        const parsed = raw && JSON.parse(raw);
        customDefs = Array.isArray(parsed == null ? void 0 : parsed.list) ? parsed.list.filter((d) => d && typeof d.id === "string") : [];
      } catch (e) {
        customDefs = [];
      }
      syncCustomFish();
    }
    listen("storage", (e) => {
      if (e.key === "koi.custom.fish.v1") loadCustomFishFromStore();
    });
    const poll = setInterval(() => {
      try {
        if (repository.getRaw("koi.custom.fish.v1") !== lastCustomRaw) loadCustomFishFromStore();
      } catch (e) {
      }
      checkRelease();
    }, 2e3);
    return { syncCustomFish, loadCustomFishFromStore, releaseFish, dispose() {
      clearInterval(poll);
      for (const [n, f] of listeners) window.removeEventListener(n, f);
      for (let i = kois.length - 1; i >= 0; i--) if (kois[i].custom) kois.splice(i, 1);
      customKoiById.clear();
    } };
  }

  // src/ui/overlay.js
  function createOverlay({ kois, mouse }) {
    function customBtnRectCss() {
      const g = window.__koiGeom;
      if (!g || !g.btn || !g.vw) return null;
      const k = window.innerWidth / g.vw;
      return {
        x: (g.btn.x - g.vx) * k,
        y: (g.btn.y - g.vy) * k,
        w: g.btn.w * k,
        h: g.btn.h * k
      };
    }
    function drawRoundRect(g, x, y, w, h, r) {
      g.beginPath();
      if (g.roundRect) {
        g.roundRect(x, y, w, h, r);
        return;
      }
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    }
    function drawCustomOverlay(g) {
      if (mouse.active) {
        g.textAlign = "center";
        g.textBaseline = "middle";
        for (let i = 0; i < kois.length; i++) {
          const k = kois[i];
          if (!k.custom || !k.name) continue;
          const hx = k.segments[0].x, hy = k.segments[0].y;
          const d = Math.hypot(mouse.x - hx, mouse.y - hy);
          if (d > 160) continue;
          const a = Math.min(1, (160 - d) / 70);
          g.font = "600 15px system-ui,sans-serif";
          const w = g.measureText(k.name).width + 22;
          const by = hy - 56;
          g.globalAlpha = a * 0.85;
          g.fillStyle = "rgba(8,20,18,0.62)";
          drawRoundRect(g, hx - w / 2, by, w, 25, 12.5);
          g.fill();
          g.globalAlpha = a * 0.95;
          g.fillStyle = "#eef7f2";
          g.fillText(k.name, hx, by + 13);
          g.globalAlpha = 1;
        }
      }
      const r = customBtnRectCss();
      if (!r || !mouse.active) return;
      const pad = 54;
      const dx = Math.max(r.x - mouse.x, 0, mouse.x - (r.x + r.w));
      const dy = Math.max(r.y - mouse.y, 0, mouse.y - (r.y + r.h));
      const dist = Math.hypot(dx, dy);
      if (dist > pad) return;
      g.globalAlpha = 0.3 + 0.7 * (1 - dist / pad);
      g.fillStyle = "rgba(10,26,24,0.66)";
      drawRoundRect(g, r.x, r.y, r.w, r.h, r.h / 2);
      g.fill();
      g.strokeStyle = "rgba(210,235,225,0.42)";
      g.lineWidth = 1.2;
      g.stroke();
      g.fillStyle = "#eaf5ef";
      g.font = "600 " + Math.round(r.h * 0.4) + "px system-ui,sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("+ Custom Fish", r.x + r.w / 2, r.y + r.h / 2 + 0.5);
      g.globalAlpha = 1;
    }
    return { draw: drawCustomOverlay };
  }

  // src/render/rain-streaks.js
  function createRainStreaks({ viewport, streak = {}, rng = Math.random }) {
    const cap = Math.max(1, streak.maxLive || 140);
    const lenR = streak.len || [10, 26];
    const speedR = streak.speed || [620, 900];
    const width = streak.width || 1.25;
    const slopeR = streak.slope || [-0.26, -0.26];
    const alphaR = streak.alpha || [0.1, 0.3];
    const pool = new Array(cap);
    const pick = (r) => r[0] + rng() * (r[1] - r[0]);
    for (let i = 0; i < cap; i++) pool[i] = { x: 0, y: 0, len: 0, vy: 0, slope: 0, a: 0, target: 0, live: false };
    let created = 0, impacts = 0;
    function respawn(s, anywhere) {
      const far = rng();
      s.len = pick(lenR) * (0.55 + 0.75 * far);
      s.vy = pick(speedR) * (0.55 + 0.75 * far);
      s.slope = pick(slopeR);
      s.a = pick(alphaR) * (0.45 + 0.9 * far);
      s.x = rng() * viewport.width * 1.25 - viewport.width * 0.125;
      s.target = viewport.height * (0.05 + 0.95 * rng());
      s.y = anywhere ? rng() * s.target : -s.len - rng() * viewport.height * 0.3;
      s.live = true;
      created++;
    }
    return {
      get count() {
        return pool.reduce((n, s) => n + (s.live ? 1 : 0), 0);
      },
      get cap() {
        return cap;
      },
      get created() {
        return created;
      },
      get impacts() {
        return impacts;
      },
      /** Bring the count up to target (spawn missing ones; extra ones are left to land on their own) */
      fill(target) {
        let live = this.count;
        for (let i = 0; i < cap && live < target; i++) {
          if (!pool[i].live) {
            respawn(pool[i], true);
            live++;
          }
        }
      },
      /**
       * @param dt seconds
       * @param target how many should be on screen now (0 = clear weather / feature
       *        off, so they retire as they land instead of looping forever)
       * @param onImpact callback when a streak hits the water (spawns a ring there)
       */
      update(dt, target = cap, onImpact) {
        for (let i = 0; i < cap; i++) {
          const s = pool[i];
          if (!s.live) continue;
          s.y += s.vy * dt;
          s.x += s.vy * s.slope * dt;
          if (s.y >= s.target) {
            if (onImpact) {
              onImpact(s.x, s.target);
              impacts++;
            }
            if (this.count > target) s.live = false;
            else respawn(s, false);
          }
          if (s.x < -viewport.width * 0.25) s.x += viewport.width * 1.5;
        }
      },
      draw(g) {
        const wasOp = g.globalCompositeOperation, wasA = g.globalAlpha;
        g.globalCompositeOperation = "screen";
        g.lineCap = "round";
        g.lineWidth = width;
        g.strokeStyle = "rgba(228,245,249,1)";
        for (let i = 0; i < cap; i++) {
          const s = pool[i];
          if (!s.live) continue;
          g.globalAlpha = s.a;
          g.beginPath();
          g.moveTo(s.x, s.y);
          g.lineTo(s.x - s.slope * s.len * 1, s.y - s.len);
          g.stroke();
        }
        g.globalAlpha = wasA;
        g.globalCompositeOperation = wasOp;
      },
      clear() {
        for (let i = 0; i < cap; i++) pool[i].live = false;
      },
      inspect: () => ({ cap, created, impacts, count: pool.reduce((n, s) => n + (s.live ? 1 : 0), 0) })
    };
  }

  // src/features/weather.js
  function createWeather({ config, viewport, environment }) {
    const T = THEME.water.ripple;
    const rain = THEME.weather && THEME.weather.rain && THEME.weather.rain.rain || {};
    const profile = Object.freeze({
      ...T,
      ...rain.life ? { life: rain.life } : {},
      ...rain.speed ? { speed: rain.speed } : {},
      ...rain.crestAlpha !== void 0 ? { crestAlpha: rain.crestAlpha } : {},
      ...rain.troughAlpha !== void 0 ? { troughAlpha: rain.troughAlpha } : {},
      ...rain.maxLive ? { maxLive: rain.maxLive } : {}
    });
    const field = createRainRipples({ viewport, config, profile });
    const streaks = createRainStreaks({ viewport, streak: rain.streak || {}, rng: environment.rng });
    let enabled = true;
    let spawned = 0;
    function onImpact(x, y) {
      const p = rain.power || [0.1, 0.25];
      field.spawn(x, y, environment.range(p[0], p[1]));
      spawned++;
    }
    return {
      /** Host properties (wallpaperPropertyListener / livelyPropertyListener) only write config;
       *  the sync happens here every frame. */
      /** When disabled, rain still has to finish (see settleWhileDisabled in core/feature-registry.js) */
      settleWhileDisabled: true,
      update(dt) {
        const want = enabled ? Number(config.weather) || 0 : 0;
        if (want !== environment.targetIndex) environment.setWeather(want);
        environment.update(dt);
        const wantStreaks = enabled ? environment.rainSpawnCount() : 0;
        streaks.fill(wantStreaks);
        streaks.update(dt, wantStreaks, enabled ? onImpact : null);
        field.update(dt);
      },
      layers: {
        // Rings first (water surface), then streaks (air) — both on the
        // weather layer, with the layer table untouched.
        weather: (g) => {
          field.draw(g);
          streaks.draw(g);
        }
      },
      setEnabled(on) {
        enabled = !!on;
        environment.setWeather(enabled ? Number(config.weather) || 0 : 0);
      },
      dispose() {
        field.clear();
        streaks.clear();
      },
      inspect: () => ({ field, streaks, spawned, enabled, profile })
    };
  }

  // src/render/idle-sprites.js
  var IDLE_ASSET_FILES = {
    leaf: [
      "assets/idle/leaf-1.baked.png",
      "assets/idle/leaf-2.baked.png",
      "assets/idle/leaf-3.baked.png",
      "assets/idle/leaf-4.baked.png"
    ],
    petal: [
      "assets/idle/petal-1.baked.png",
      "assets/idle/petal-2.baked.png",
      "assets/idle/petal-3.baked.png",
      "assets/idle/petal-4.baked.png"
    ]
  };
  function createIdleSprites({ base = "" } = {}) {
    const groups = { leaf: [], petal: [] };
    let expected = 0, loaded = 0;
    const failedFiles = [];
    function prep(url) {
      return new Promise((resolve) => {
        const im = new Image();
        im.onerror = () => {
          failedFiles.push(url);
          resolve(null);
        };
        im.onload = () => {
          const c = document.createElement("canvas");
          c.width = im.naturalWidth;
          c.height = im.naturalHeight;
          c.getContext("2d").drawImage(im, 0, 0);
          loaded++;
          resolve({ c, w: c.width, h: c.height, src: url });
        };
        im.src = base + url;
      });
    }
    function load() {
      const jobs = [];
      for (const kind of Object.keys(IDLE_ASSET_FILES)) {
        for (const url of IDLE_ASSET_FILES[kind]) {
          expected++;
          jobs.push(prep(url).then((s) => {
            if (s) groups[kind].push(s);
          }));
        }
      }
      return Promise.all(jobs);
    }
    return {
      groups,
      load,
      get ready() {
        return expected > 0 && loaded + failedFiles.length >= expected;
      },
      get failed() {
        return failedFiles.length;
      },
      failedFiles,
      /** Every asset is ready and none is missing — the feature uses this to decide whether to spawn */
      get complete() {
        return expected > 0 && loaded === expected && failedFiles.length === 0;
      },
      inspect: () => ({
        expected,
        loaded,
        failed: failedFiles.length,
        failedFiles: [...failedFiles],
        leaf: groups.leaf.length,
        petal: groups.petal.length,
        sizes: groups.leaf.concat(groups.petal).map((s) => s.w + "x" + s.h)
      }),
      dispose() {
        groups.leaf.length = 0;
        groups.petal.length = 0;
      }
    };
  }

  // src/features/idle-drift.js
  function createIdleDrift({ config, viewport, foods, input, mouse, kois }) {
    const P = THEME.idleDrift || {};
    const rng = mulberry32(P.seed || 1374496523);
    const range = (r) => r[0] + rng() * (r[1] - r[0]);
    const pick = (arr) => arr[Math.floor(rng() * arr.length) % arr.length];
    const R = P.ripple || {};
    const profile = Object.freeze({
      ...THEME.water.ripple,
      ...R.maxLive !== void 0 ? { maxLive: R.maxLive } : {},
      ...R.speed ? { speed: R.speed } : {},
      ...R.life ? { life: R.life } : {},
      ...R.crestAlpha !== void 0 ? { crestAlpha: R.crestAlpha } : {},
      ...R.ridgeFrac !== void 0 ? { ridgeFrac: R.ridgeFrac } : {},
      ...R.arcFloor !== void 0 ? { arcFloor: R.arcFloor } : {},
      ...R.arcJitter !== void 0 ? { arcJitter: R.arcJitter } : {},
      ...R.troughAlpha !== void 0 ? { troughAlpha: R.troughAlpha } : {}
    });
    const field = createRainRipples({ viewport, config, profile });
    const sprites = createIdleSprites({});
    sprites.load();
    const items = [];
    const holds = [];
    const gathers = [];
    const timers = { leaf: 0, petal: 0 };
    let enabled = config.idleEvents !== false;
    let spawned = 0, landed = 0, startled = 0, gathered = 0;
    let sinceSpawn = 1e9;
    const kinds = ["leaf", "petal"];
    function drop(kind, x) {
      if (items.length >= (P.cap || 12)) return null;
      const petal = kind === "petal";
      const arr = sprites.groups[kind] || [];
      if (!arr.length) return null;
      const F = P.fall || {};
      const it = {
        kind,
        petal,
        x: x !== void 0 ? x : range([0.06, 0.94]) * viewport.width,
        y: -36,
        vy: range(F.vy || [34, 66]),
        t: rng() * 6,
        rot: rng() * Math.PI * 2,
        spin: range(F.spin || [-1.4, 1.4]),
        flip: rng() * Math.PI * 2,
        flipSpd: range(F.flip || [1.1, 2.3]),
        sway: range(F.sway || [0.7, 1.6]),
        sizeMul: range(P.sprite && P.sprite.sizeMul || [1, 1]),
        spr: pick(arr),
        land: range(P.land || [0.3, 0.88]) * viewport.height,
        state: "fall",
        sink: 0,
        sinkRate: range(P.sink && P.sink.rate || [0.1, 0.18]),
        life: range(P.life || [9, 17]),
        swirl: rng() * 6.28,
        driftA: rng() * 6.28
      };
      items.push(it);
      spawned++;
      return it;
    }
    function onLand(it) {
      landed++;
      const power = R.power && R.power[it.kind] || 0.36;
      field.spawn(it.x, it.y, power);
      const near = nearby(it.x, it.y, P.startle && P.startle.radius || 150);
      if (near > 0) {
        input.move(it.x, it.y);
        holds.push({ x: it.x, y: it.y, left: P.startle && P.startle.hold || 0.42 });
        startled += near;
      }
      const g = P.gather || {};
      const around = nearby(it.x, it.y, (P.startle && P.startle.radius || 150) * (g.radiusMul || 1.8));
      if (around > 0) gathers.push({ x: it.x, y: it.y, left: g.delay || 0.9 });
    }
    function nearby(x, y, radius) {
      if (!Array.isArray(kois) || !radius) return 0;
      let n = 0;
      const r2 = radius * radius;
      for (let i = 0; i < kois.length; i++) {
        const dx = kois[i].x - x, dy = kois[i].y - y;
        if (dx * dx + dy * dy < r2) n++;
      }
      return n;
    }
    function bait(x, y, seconds) {
      const b = {
        x,
        y,
        life: seconds,
        sink: 0,
        sinkRate: 0,
        pop: 0,
        swirl: rng() * 6.28,
        dvx: 0,
        dvy: 0,
        /* life is decremented and cleaned up by simulation in one place (each frame:
         * `foods[i].update(dt); life<=0 → splice`).
         * NOTE: do **not** splice here yourself: that would shift indices during the
         * engine's reverse iteration and could delete a real pellet. */
        update(dt) {
          this.life -= dt;
        },
        draw() {
        }
      };
      foods.push(b);
      gathered++;
      return b;
    }
    let assetErrorReported = false;
    function assetsOk() {
      if (sprites.complete) return true;
      if (!assetErrorReported && sprites.ready) {
        assetErrorReported = true;
        console.error(
          "[koi] idle-event assets missing, spawning stopped (this is an error, not a fallback):",
          sprites.failedFiles.join(", ")
        );
      }
      return false;
    }
    function stepItems(dt) {
      for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.t += dt;
        if (it.state === "fall") {
          it.flip += it.flipSpd * dt;
          it.x += Math.sin(it.t * it.sway) * (P.fall && P.fall.swayAmp || 22) * dt;
          it.y += it.vy * dt;
          const land = Math.min(it.land, viewport.height * 0.94);
          if (it.y >= land) {
            it.state = "float";
            it.y = land;
            onLand(it);
          }
        } else {
          const S = P.sink || {};
          it.life -= dt;
          if (it.sink < 1) {
            it.sink = Math.min(1, it.sink + dt * it.sinkRate);
            it.swirl += dt * (S.swirl || 0.6);
            it.x += (Math.cos(it.driftA) * (S.drift || 0.14) + Math.cos(it.swirl) * 0.06) * 60 * dt;
            it.y += (Math.sin(it.driftA) * 0.09 + Math.sin(it.swirl * 0.8) * 0.05) * 60 * dt;
          }
          if (it.life <= 0) {
            const out = P.fadeOut || 1.6;
            it.sink = Math.min(1, it.sink + dt * 0.6);
            if (it.life <= -out) {
              items.splice(i, 1);
              continue;
            }
          }
        }
      }
    }
    function drawItem(g, it) {
      const S = P.sink || {};
      const out = P.fadeOut || 1.6;
      const fade = it.life < out ? Math.max(0, it.life / out) : 1;
      const deep = it.state === "fall" ? 0 : it.sink;
      g.save();
      g.translate(it.x, it.y);
      g.rotate(it.rot + it.t * 0.7);
      g.globalAlpha = fade * (1 - deep * (S.fade !== void 0 ? S.fade : 0.55));
      g.scale(0.35 + 0.65 * Math.abs(Math.cos(it.flip)), 1 - deep * (S.squash !== void 0 ? S.squash : 0.3));
      const k = it.sizeMul;
      g.drawImage(it.spr.c, -it.spr.w * k / 2, -it.spr.h * k / 2, it.spr.w * k, it.spr.h * k);
      g.restore();
    }
    function stepHolds(dt) {
      for (let i = holds.length - 1; i >= 0; i--) {
        const h = holds[i];
        h.left -= dt;
        if (h.left > 0) continue;
        holds.splice(i, 1);
        const moved = mouse && (mouse.x === null || Math.abs(mouse.x - h.x) > 2 || Math.abs(mouse.y - h.y) > 2);
        if (!moved) input.leave();
      }
    }
    function stepGathers(dt) {
      for (let i = gathers.length - 1; i >= 0; i--) {
        const g = gathers[i];
        g.left -= dt;
        if (g.left > 0) continue;
        gathers.splice(i, 1);
        bait(g.x, g.y, P.gather && P.gather.seconds || 8);
      }
    }
    return {
      /** When switched off, items in the air still land and items in the water still sink (no leftovers) */
      settleWhileDisabled: true,
      /** Manually drop one item (for tests and later "gust" features) */
      drop,
      update(dt) {
        const want = enabled && config.idleEvents !== false && assetsOk();
        sinceSpawn += dt;
        if (want) {
          const gapOk = sinceSpawn >= (P.minGap || 0);
          for (const kind of kinds) {
            timers[kind] -= dt;
            if (timers[kind] <= 0) {
              if (gapOk) {
                if (drop(kind)) sinceSpawn = 0;
                const r = P.rate && P.rate[kind] || [3, 1.5];
                timers[kind] = r[0] + rng() * r[1];
              } else {
                timers[kind] = 0;
              }
            }
          }
        }
        stepItems(dt);
        stepHolds(dt);
        stepGathers(dt);
        field.update(dt);
      },
      layers: {
        // In the layer table, weather means "foreground particles such as rain/leaves/petals" — no new layer was added
        weather: (g) => {
          field.draw(g);
          for (let i = 0; i < items.length; i++) drawItem(g, items[i]);
        }
      },
      setEnabled(on) {
        enabled = !!on;
      },
      dispose() {
        items.length = 0;
        holds.length = 0;
        gathers.length = 0;
        field.clear();
        sprites.dispose();
      },
      inspect: () => ({
        enabled,
        host: config.idleEvents !== false,
        cap: P.cap || 12,
        count: items.length,
        spawned,
        landed,
        startled,
        gathered,
        sinceSpawn,
        pending: { holds: holds.length, gathers: gathers.length },
        field,
        sprites
      })
    };
  }

  // src/features/day-cycle.js
  var clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
  var hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  var rgbHex = (a) => "#" + a.map((v) => Math.round(clamp01(v / 255) * 255).toString(16).padStart(2, "0")).join("");
  function createDayCycle({ config, environment }) {
    const P = THEME.dayPhase || {};
    const keys = (P.keys || []).slice().sort((a, b) => a.h - b.h);
    const baseAz = (Math.atan2(THEME.light.dir[1], THEME.light.dir[0]) * 180 / Math.PI % 360 + 360) % 360;
    const baseElev = WaterGL && WaterGL.P && Number.isFinite(WaterGL.P.elev) ? WaterGL.P.elev : 55;
    const elevNight = Number.isFinite(P.elevNight) ? P.elevNight : 30;
    const ease = Number.isFinite(P.ease) ? P.ease : 0.3;
    let on = true;
    let pinned = null;
    let reported = "";
    const CUR = { causticMul: null, dim: null, lm: null, az: null, rgb: null };
    const realHour = () => {
      const d = /* @__PURE__ */ new Date();
      return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    };
    const dayness = (h) => clamp01(1 - Math.abs(h - 12) / 9);
    function sample(h) {
      let a = keys[0], b = keys[keys.length - 1];
      for (let i = 0; i < keys.length - 1; i++) {
        if (h >= keys[i].h && h <= keys[i + 1].h) {
          a = keys[i];
          b = keys[i + 1];
          break;
        }
      }
      const f = b.h === a.h ? 0 : clamp01((h - a.h) / (b.h - a.h));
      const A = hexRgb(a.grade), B = hexRgb(b.grade);
      return {
        causticMul: a.causticMul + (b.causticMul - a.causticMul) * f,
        dim: a.dim + (b.dim - a.dim) * f,
        lm: a.lm + (b.lm - a.lm) * f,
        rgb: [0, 1, 2].map((i) => A[i] + (B[i] - A[i]) * f),
        az: baseAz + (h - 12) * (P.azPerHour || 15) * (P.azAmp === void 0 ? 0.5 : P.azAmp)
      };
    }
    function easeTo(t, dt) {
      const f = clamp01(dt * ease);
      if (CUR.dim === null) {
        CUR.causticMul = t.causticMul;
        CUR.dim = t.dim;
        CUR.lm = t.lm;
        CUR.az = t.az;
        CUR.rgb = t.rgb.slice();
        return;
      }
      const k = f;
      CUR.causticMul += (t.causticMul - CUR.causticMul) * k;
      CUR.dim += (t.dim - CUR.dim) * k;
      CUR.lm += (t.lm - CUR.lm) * k;
      let d = t.az - CUR.az;
      if (d > 180) d -= 360;
      else if (d < -180) d += 360;
      CUR.az += d * k;
      for (let i = 0; i < 3; i++) CUR.rgb[i] += (t.rgb[i] - CUR.rgb[i]) * k;
    }
    function write(hour) {
      environment.setDayPhase({
        causticMul: CUR.causticMul,
        dim: CUR.dim,
        lm: CUR.lm,
        grade: rgbHex(CUR.rgb)
      });
      const r = CUR.az * Math.PI / 180;
      THEME.light.dir[0] = Math.cos(r);
      THEME.light.dir[1] = Math.sin(r);
      if (WaterGL && WaterGL.P) {
        WaterGL.P.az = CUR.az;
        WaterGL.P.elev = elevNight + (baseElev - elevNight) * dayness(hour);
      }
    }
    function restore() {
      environment.setDayPhase(null);
      const r = baseAz * Math.PI / 180;
      THEME.light.dir[0] = Math.cos(r);
      THEME.light.dir[1] = Math.sin(r);
      if (WaterGL && WaterGL.P) {
        WaterGL.P.az = baseAz;
        WaterGL.P.elev = baseElev;
      }
    }
    return {
      update(dt) {
        var _a;
        const want = on && config.dayCycle !== false;
        const dimMul = Number.isFinite(Number(config.nightDim)) ? Number(config.nightDim) : (_a = P.nightDim) != null ? _a : 1;
        const hour = want ? pinned === null ? realHour() : pinned : 12;
        const t = sample(hour);
        t.dim = clamp01(t.dim * dimMul);
        t.lm = 1 - (1 - t.lm) * dimMul;
        easeTo(t, dt);
        write(hour);
        reported = hour;
      },
      /** Preview/test: pin the hour (may be fractional); pass null to follow the real clock */
      setClock(hours) {
        pinned = Number.isFinite(hours) ? (hours % 24 + 24) % 24 : null;
        return pinned;
      },
      setEnabled(next) {
        on = !!next;
      },
      dispose() {
        restore();
      },
      inspect: () => ({
        on,
        host: config.dayCycle !== false,
        nightDim: Number(config.nightDim),
        pinned,
        hour: reported,
        realHour: realHour(),
        baseAz,
        baseElev,
        azAmp: P.azAmp === void 0 ? 0.5 : P.azAmp,
        cur: { ...CUR, rgb: CUR.rgb ? rgbHex(CUR.rgb) : null },
        lightDir: [THEME.light.dir[0], THEME.light.dir[1]],
        waterAz: WaterGL && WaterGL.P ? WaterGL.P.az : null,
        waterElev: WaterGL && WaterGL.P ? WaterGL.P.elev : null,
        day: environment.dayPhase
      })
    };
  }

  // src/builtins.js
  function registerBuiltins({ creatures, features, context }) {
    const koiKind = createKoiCreature({
      config: context.config,
      viewport: context.viewport,
      time: context.time,
      kois: context.kois,
      foods: context.foods,
      mouse: context.mouse,
      spawnRipple: context.spawnRipple,
      schoolSystem: context.schoolSystem,
      drawFish: context.drawFish
    });
    creatures.register({ id: "koi-fish", title: "Koi", create: koiKind.create, exports: koiKind });
    features.register({ id: "clock", title: "Clock", create: () => {
      const clock = createClock({ viewport: context.viewport, config: context.config });
      let on = true;
      return {
        // Draws only when both are on: the feature switch (setFeature) × the host
        // property / settings-panel value config.showClock. Like other features it
        // reads config every frame — reading it once at creation would require a
        // wallpaper restart after moving the panel slider.
        layers: { hud: (g) => {
          if (on && context.config.showClock !== false) clock.draw(g);
        } },
        setEnabled(next) {
          on = !!next;
        }
        // Same as the first version: turning it off just stops drawing, it does not unload
      };
    } });
    features.register({ id: "feeding", title: "Feeding", create: () => {
      const feeding = createFeeding({ config: context.config, foods: context.foods, Food: context.Food, spawnRipple: context.spawnRipple });
      return {
        interactions: { feed: feeding.feedAt },
        setEnabled(next) {
          context.config.enableFeeding = !!next;
        }
      };
    } });
    features.register({ id: "customFish", title: "Custom Fish", create: () => {
      const make = () => createCustomFish({
        Koi: koiKind.Koi,
        koiType: context.types.get("koi"),
        kois: context.kois,
        config: context.config,
        viewport: context.viewport,
        spawnRipple: context.spawnRipple,
        repository: context.repository
      });
      let inst = make();
      return {
        loadCustomFishFromStore: (...a) => inst == null ? void 0 : inst.loadCustomFishFromStore(...a),
        syncCustomFish: (...a) => inst == null ? void 0 : inst.syncCustomFish(...a),
        setEnabled(on) {
          if (!on) {
            inst == null ? void 0 : inst.dispose();
            inst = null;
          } else if (!inst) {
            inst = make();
            inst.loadCustomFishFromStore();
          }
        },
        dispose() {
          inst == null ? void 0 : inst.dispose();
          inst = null;
        }
      };
    } });
    features.register({ id: "weather", title: "Weather", create: () => createWeather({
      config: context.config,
      viewport: context.viewport,
      environment: context.environment
    }) });
    features.register({ id: "idleDrift", title: "Leaves & Petals", create: () => createIdleDrift({
      config: context.config,
      viewport: context.viewport,
      foods: context.foods,
      input: context.input,
      mouse: context.mouse,
      kois: context.kois
    }) });
    features.register({ id: "dayCycle", title: "Light Follows Real Time", create: () => createDayCycle({
      config: context.config,
      environment: context.environment
    }) });
    features.register({ id: "overlay", title: "Overlay", create: () => {
      const overlay = createOverlay({ kois: context.kois, mouse: context.mouse });
      return { layers: { ui: (g) => overlay.draw(g) } };
    } });
    return { creatures, features };
  }

  // src/app.js
  installExtensionSwitch();
  function createPondApp(canvas) {
    var _a, _b;
    const config = createSettings();
    const profile = createDeviceProfile();
    const types = createFishTypes();
    const viewport = { width: innerWidth, height: innerHeight };
    const time = { elapsed: 0 };
    const kois = [], foods = [];
    const mouse = { x: null, y: null, active: false };
    const repository = createRepository();
    const ripples = createRipples({ config, viewport });
    const { spawnRipple } = ripples;
    const schoolSystem = createSchools({ config, viewport });
    schoolSystem.buildSchools();
    for (let i = 0; i < 3600; i++) schoolSystem.updateSchools(1 / 60);
    const { drawFish } = createFishRenderer({ config });
    const { Food } = createFood({});
    const creatures = createCreatureRegistry({ types });
    const layers = createLayerSet();
    const environment = createEnvironment({ config });
    const router = createInputRouter(mouse);
    const context = {
      config,
      viewport,
      time,
      kois,
      foods,
      mouse,
      spawnRipple,
      repository,
      Food,
      types,
      creatures,
      layers,
      input: router,
      schoolSystem,
      drawFish,
      environment
    };
    const features = createFeatureRegistry({ context, layers, input: router });
    registerBuiltins({ creatures, features, context });
    const population = createPopulation({
      list: kois,
      registry: creatures,
      config,
      onAfterSync: () => {
        var _a2, _b2;
        return (_b2 = (_a2 = features.get("customFish")) == null ? void 0 : _a2.syncCustomFish) == null ? void 0 : _b2.call(_a2);
      }
    });
    population.syncStock();
    (_b = (_a = features.get("customFish")) == null ? void 0 : _a.loadCustomFishFromStore) == null ? void 0 : _b.call(_a);
    const { resolveFishCollisions } = createCollisions({ kois, config });
    const simulation = createSimulation({ kois, foods, schoolSystem, resolveFishCollisions, extraUpdate: features.updater() });
    const cleanup = [
      attachBrowserInput(router, canvas),
      attachDesktopBridge(router),
      attachProperties(config, population.syncStock),
      // Gear + panel on screen: the only way to touch settings when there is no
      // WE/Lively and no standalone app (see src/ui/settings-panel.js).
      createSettingsPanel({ config }),
      // Greeting heading first: it creates the top-centre column the search bar
      // then joins, so the heading always sits above the bar.
      createGreeting({ config }),
      // A real DOM search bar above the canvas keeps text crisp and keyboard
      // support native; its engine choice is saved with the other settings.
      createSearchBar({ config }),
      // Directly under the bar: the same top-stack column owns the spacing.
      createShortcuts(),
      // Last, so the greeting it animates already exists: asks for a name once,
      // then retracts like a ripple and leaves the pond with a named greeting.
      createFirstRun({ config })
    ];
    const renderer = createRenderer({ canvas, viewport, config, time, kois, foods, ripples, layers, environment, profile });
    const loop = createLoop({
      paused: () => !!window.__koiPaused,
      // Frame cap pushed by the host (WE) wins (0 = unlimited); on hardware
      // the profile called weak, fall back to its cap instead of running flat
      // out at the monitor's refresh rate.
      fpsLimit: () => config.fps || profile.fpsCap,
      update(dt) {
        time.elapsed += dt;
        simulation.update(dt);
        ripples.update(dt);
      },
      draw: renderer.draw
    });
    return {
      start: loop.start,
      stop: loop.stop,
      registerFishType: types.register,
      registerCreatureKind: creatures.register,
      spawnFish(typeId = "koi", opts) {
        return population.spawn(typeId, opts);
      },
      registerInteraction: router.register,
      setInteraction: router.setMode,
      registerFeature: features.register,
      setFeature: (name, enabled) => features.setEnabled(name, enabled),
      /**
       * Switch weather. config.weather is the **single source of truth** (the host
       * property writes it too), so this must write it back as well — otherwise the
       * weather feature's per-frame sync would overwrite a call that only changed the
       * environment state (config would still hold the old value).
       */
      setWeather: (v) => {
        const i = environment.setWeather(v);
        config.weather = i;
        return i;
      },
      dispose() {
        loop.stop();
        renderer.dispose();
        features.dispose();
        router.dispose();
        cleanup.forEach((fn) => fn());
      },
      inspect: () => ({
        config,
        viewport,
        time,
        kois,
        foods,
        ripples: ripples.ripples,
        profile,
        Koi: creatures.exports("koi-fish").Koi,
        router,
        schoolSystem,
        types,
        creatures,
        features,
        layers,
        population,
        environment,
        counts: population.counts()
      })
    };
  }
  var app = createPondApp(document.getElementById("wallpaper-canvas"));
  var params = new URLSearchParams(location.search);
  if (params.has("debug")) window.__pondDebug = app;
  if (params.has("weather")) {
    const v = params.get("weather");
    try {
      app.setWeather(v);
    } catch (e) {
      console.warn("[koi] unknown weather parameter, ignored:", v);
    }
  }
  app.start();
})();
