"use strict";

// engine.js: input, physics, echoes and world rules. No drawing in here.

const TILE = 20, DT = 1 / 60;
// The screen is always 640 x 360. A room is normally the same size (32 x 18 tiles); a big room is drawn scaled down to fit.
const SCREEN_W = 640, SCREEN_H = 360;
let COLS = 32, ROWS = 18, W = COLS * TILE, H = ROWS * TILE;
function setRoomSize(cols, rows) {
  COLS = cols; ROWS = rows; W = COLS * TILE; H = ROWS * TILE;
}
const PW = 12, PH = 16;
const RUN = 140, JUMP = 460, GRAV = 1500, MAXFALL = 620;
const ACC_G = 1500, DEC_G = 1800, ACC_A = 950, DEC_A = 520;
const COYOTE = 0.1, JUMP_BUF = 0.12;
const GLOW_R = 108, LAMP_R = 100, FLIP_R = 72, PHASE_R = 64;
const MIN_REC = 20;
const RAMP = 24;
const PED_W = 26, PED_H = 4; // spawn slab
const STEP = 5;              // small ledges up to this tall are stepped onto without a jump
const SPRING_V = 600, SPRING_V_HELD = 720; // bounce speeds (about 120 and 173 px high)
const GUST_R = 72, GUST_ACC = 900, GUST_V = 170, GUST_GROUND = 90, WIND_DECAY = 300;
// Newer echoes (see the lab): each is a zone around an echo at rest, like glow, flip and gust.
const CALM_R = 80;                        // silences every other echo power inside it
const FLOAT_R = 72, FLOAT_G = 0.4, FLOAT_FALL = 170; // low gravity
const PULL_R = 96, PULL_VX = 220, PULL_K = 36, PULL_C = 9, PULL_G = 0.15; // draws you in and holds you near its centre
const SLOW_R = 88, SLOW_RATE = 0.3;       // other echoes, blades, clock doors and cargo platforms run slowly inside it
const SHRINK_R = 64, SHRINK_K = 0.5;      // you become half size inside it
const VINE_H = 120, VINE_UP = 100, VINE_DOWN = 60; // a column that grows up from the echo; hold jump to climb
const BEAM_W = 5, BEAM_BOUNCES = 8;       // half thickness of a light beam, and how many mirrors it can turn on
const SHIFT_R = 110;                      // inside this ring the level shows its other side
const FORK_DELAY = 150;                   // a fork echo has a twin that follows this many ticks later
const BRANCH_L = 120, BRANCH_H = 6;       // a bough that grows sideways from the echo's feet, the way it faced
const ROPE_L = 120, ROPE_MAX = 1.35, ROPE_PUMP = 6, FLING_DECAY = 30; // a rope hanging under the echo; how far it swings (radians) and how hard you pump it
const PORTAL_IN = 3;                      // a portal is entered when you overlap its body by more than this
// Things the level itself does (no echo needed): see the later tiers.
const DRAFT_V = 130, DRAFT_ACC = 2600, DRAFT_W = 40, DRAFT_H = 140; // a column of bubbles that lifts you
const ROOT_T = 40, ROOT_GONE = 180;       // a root ledge crumbles after this long underfoot and grows back after this long
const TIMED_P = 300;                      // a timed door is shut for half of every cycle of this many ticks
const MOVER_H = 8;                        // thickness of a moving platform (one way, like a ledge)
const BLADE_R = 3;                        // half thickness of a rotating blade

const KINDS = {
  shade: { name: "SHADE", color: "#8fb4ff", blurb: "HOLDS PLATES AND IS SOLID TO STAND ON." },
  glow: { name: "GLOW", color: "#ffc857", blurb: "CARRIES LIGHT. FAINT SHADOW PLANKS TURN SOLID IN IT AND THORNS WITHER." },
  phase: { name: "PHASE", color: "#c78bff", blurb: "CRYSTAL FADES AWAY AROUND IT." },
  flip: { name: "FLIP", color: "#4fe3c1", blurb: "REVERSES GRAVITY AROUND IT." },
  tide: { name: "TIDE", color: "#ff8f8f", blurb: "REPLAYS ITS PATH BACK AND FORTH FOREVER, WAITING WHERE YOU WAITED." },
  spring: { name: "SPRING", color: "#a6e86a", blurb: "BOUNCES YOU HIGH. HOLD JUMP FOR A BIGGER BOUNCE." },
  gust: { name: "GUST", color: "#dff3ff", blurb: "BLOWS A WIND IN THE DIRECTION IT WAS FACING." },
  calm: { name: "CALM", color: "#e3dcff", blurb: "SILENCES EVERY OTHER ECHO POWER AROUND IT: LIGHT, WIND, GRAVITY, GLASS AND SPRINGS." },
  mirror: { name: "MIRROR", color: "#ff9fd6", blurb: "REPLAYS YOUR PATH FLIPPED LEFT TO RIGHT, STARTING ON THE OTHER SIDE OF THE ROOM." },
  float: { name: "FLOAT", color: "#8ec9ff", blurb: "GRAVITY IS A THIRD AS STRONG AROUND IT. JUMPS GO FAR AND FALLS ARE SLOW." },
  pull: { name: "PULL", color: "#ff9b5e", blurb: "DRAWS YOU TOWARD ITSELF, LIKE A WELL." },
  slow: { name: "SLOW", color: "#7f98ff", blurb: "INSIDE ITS RING TIME RUNS SLOW: OTHER ECHOES, BLADES, CLOCK DOORS AND CARGO PLATFORMS ALL CRAWL." },
  shrink: { name: "SHRINK", color: "#f7f09a", blurb: "YOU ARE HALF SIZE INSIDE ITS RING. SMALL GAPS OPEN." },
  vine: { name: "VINE", color: "#4fd68a", blurb: "GROWS A COLUMN UPWARD WHEN IT STOPS. HOLD JUMP TO CLIMB IT, LET GO TO SLIDE." },
  beam: { name: "BEAM", color: "#f4ff7a", blurb: "SHOOTS A RAY OF LIGHT THE WAY IT FACED UNTIL IT HITS A WALL OR ANOTHER ECHO. IT OPENS GATES, WITHERS THORNS AND LIGHTS PLANKS ALL ALONG ITS LENGTH." },
  reflector: { name: "REFLECTOR", color: "#cfe7ff", blurb: "A MIRROR. FACING RIGHT IT IS A SLASH, FACING LEFT A BACKSLASH. A BEAM THAT HITS IT TURNS A CORNER, WHETHER IT CAME FROM AN ECHO OR FROM THE WALL." },
  fork: { name: "FORK", color: "#8fd0ff", blurb: "ONE RECORDING MAKES TWO ECHOES: THE FIRST, AND A TWIN THAT REPEATS IT A FEW SECONDS LATER." },
  shift: { name: "SHIFT", color: "#8b5cff", blurb: "INSIDE ITS RING THE ROOM SHOWS ITS OTHER SIDE: GOLD BLOCKS VANISH AND DARK BLOCKS APPEAR." },
  branch: { name: "BRANCH", color: "#d2a25c", blurb: "GROWS A BOUGH SIDEWAYS FROM ITS FEET WHEN IT STOPS, THE WAY IT WAS FACING. YOU CAN WALK ON IT." },
  swing: { name: "SWING", color: "#f0d9a8", blurb: "HANGS A ROPE BELOW ITSELF WHEN IT STOPS. JUMP INTO IT TO HANG ON, LEFT AND RIGHT TO SWING, JUMP TO LET GO." },
  portal: { name: "PORTAL", color: "#ff5fd2", blurb: "PORTALS COME IN PAIRS. WALK INTO ONE AND YOU COME OUT OF THE OTHER, STILL MOVING. A PORTAL HOLDS NO PLATE." },
};
// Slots always appear in this order, whatever order a level lists its echoes in, so the numbers on the keys
// never spell out the order you should record in.
const KIND_ORDER = ["shade", "glow", "phase", "flip", "tide", "spring", "gust", "calm", "mirror", "float", "pull", "slow", "shrink", "vine", "beam", "reflector", "fork", "shift", "branch", "swing", "portal"];
const PLATE_COLORS = { a: "#4fd1ff", b: "#ffb347", c: "#ff6fae", d: "#9cff6f" };

// Settings the player can change (the UI loads and saves these).
const Settings = { music: 0.6, sfx: 0.9, shake: true };

// ---------------------------------------------------------------- input
const DEFAULT_BIND = {
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  jump: ["Space", "ArrowUp", "KeyW"],
  record: ["KeyE", "KeyK", "Mouse0"],
  swap: ["KeyQ", "ShiftLeft", "ShiftRight"],
  restart: ["KeyR"],
  clear: ["KeyX"],
  hint: ["KeyH"],
  pause: ["Escape", "KeyP"],
  fullscreen: ["KeyF"],
};

const Input = (() => {
  const down = {}, pressed = {};
  const GAME_KEYS = ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"];
  const bind = JSON.parse(JSON.stringify(DEFAULT_BIND));
  const any = (codes) => codes.some((c) => down[c]);
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", (e) => {
      if (!down[e.code]) pressed[e.code] = true;
      down[e.code] = true;
      if (GAME_KEYS.includes(e.code)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => { down[e.code] = false; });
    window.addEventListener("blur", () => { for (const k in down) down[k] = false; });
  }
  return {
    down, pressed, bind,
    left: () => any(bind.left),
    right: () => any(bind.right),
    jump: () => any(bind.jump),
    hit(code) { const v = !!pressed[code]; pressed[code] = false; return v; },
    hitAny(codes) { let v = false; for (const c of codes) { if (pressed[c]) { v = true; pressed[c] = false; } } return v; },
    hitBind(name) { return this.hitAny(bind[name]); },
    clear() { for (const k in pressed) pressed[k] = false; },
    resetBind() { for (const k in DEFAULT_BIND) bind[k] = DEFAULT_BIND[k].slice(); },
  };
})();

const SFX = (name, arg) => { if (typeof Sfx !== "undefined") Sfx.play(name, arg); };

// Short readable name for a key code, for hints and the key settings.
function keyName(code) {
  if (!code) return "NONE";
  const map = { Mouse0: "CLICK", Space: "SPACE", ArrowLeft: "LEFT", ArrowRight: "RIGHT", ArrowUp: "UP", ArrowDown: "DOWN", ShiftLeft: "SHIFT", ShiftRight: "SHIFT", Escape: "ESC", Enter: "ENTER", Backspace: "BKSP", Tab: "TAB", ControlLeft: "CTRL", ControlRight: "CTRL", AltLeft: "ALT", AltRight: "ALT" };
  if (map[code]) return map[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "NUM" + code.slice(6);
  return code.toUpperCase();
}

// ---------------------------------------------------------------- geometry
function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectDist2(px, py, r) {
  const nx = Math.max(r.x, Math.min(px, r.x + r.w));
  const ny = Math.max(r.y, Math.min(py, r.y + r.h));
  return (nx - px) * (nx - px) + (ny - py) * (ny - py);
}

// ---------------------------------------------------------------- world state
const G = {
  L: null, t: 0, p: null, echoes: {}, rec: null, sel: 0,
  lights: [], flips: [], phases: [], winds: [], drafts: [], calms: [], floats: [], pulls: [], slows: [], shrinks: [], vines: [], shifts: [], beamRects: [], beams: [], branches: [], ropes: [],
  dead: false, deadT: 0, won: false, winT: 0,
  deaths: 0, time: 0, timing: false, recCount: 0, swapCd: 0, lanternsGot: 0, notice: null,
  particles: [], shake: 0, onWin: null,
};

function makeGrid() {
  const a = Array.from({ length: ROWS }, () => Array(COLS).fill("."));
  const g = {
    // Moving platforms and rotating blades are listed beside the tiles. A platform is w tiles wide and its top edge runs
    // between tile (c0, r0) and tile (c1, r1); o.sp is its speed in px/s, o.dwell the ticks it waits at each end and o.ph
    // how far into its cycle it starts. A blade turns about the centre of tile (c, r); len is its half length in px,
    // turns the revolutions per 10 seconds (negative the other way) and ph the starting angle in quarter turns.
    movers: [], blades: [],
    mover(c0, r0, c1, r1, w, o) { g.movers.push(Object.assign({ c0, r0, c1, r1, w, sp: 40, dwell: 40, ph: 0 }, o)); return g; },
    blade(c, r, len, turns, ph) { g.blades.push({ c, r, len, turns: turns || 2.5, ph: ph || 0 }); return g; },
    set(c, r, ch) { if (c >= 0 && c < COLS && r >= 0 && r < ROWS) a[r][c] = ch; return g; },
    fill(c0, r0, c1, r1, ch) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) g.set(c, r, ch); return g; },
    // Walls on three sides, a ceiling and a floor three rows thick (surface at row 15). A big room's floor is five rows thick
    // (surface at row 22 of 27), so that the slot bar, drawn over the bottom of the scaled room, covers only floor.
    floorRow: ROWS > 18 ? ROWS - 5 : ROWS - 3,
    base() { g.fill(0, 0, COLS - 1, 0, "#").fill(0, 0, 0, ROWS - 1, "#").fill(COLS - 1, 0, COLS - 1, ROWS - 1, "#").fill(0, g.floorRow, COLS - 1, ROWS - 1, "#"); return g; },
    pit(c0, c1) { return g.fill(c0, g.floorRow, c1, ROWS - 1, "."); },
    rows() { return a.map((r) => r.join("")); },
  };
  return g;
}

// Accepts a level index into LEVELS, or a level definition (used by the mechanic tests).
function parseLevel(which) {
  const idx = typeof which === "number" ? which : -1;
  const def = typeof which === "number" ? LEVELS[which] : which;
  setRoomSize(def.cols || 32, def.rows || 18);
  const g = makeGrid();
  def.build(g);
  const rows = g.rows();
  const L = {
    idx, def, name: def.name, chapter: def.chapter, dark: !!def.dark,
    echoes: (def.echoes || []).slice().sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b)), recMax: def.recMax || 10, swap: !!def.swap, hint: def.hint || "", clockOpen: def.clockOpen || 0,
    rows, walls: [], doorTiles: [], plates: [], planks: [], crystals: [], spikes: [], thorns: [], lamps: [],
    oneways: [], gates: [], lanterns: [], halves: [], vents: [], emitters: [], shiftL: [], shiftD: [],
    updrafts: [], mushrooms: [], roots: [], timed: [], movers: [], blades: [],
    spawn: { x: 40, y: 100 }, exit: null, doorOpen: {}, hasDoor: {}, hasLamp: {},
  };
  // A level may list a kind more than once. The first slot of a kind is keyed by its name, later ones as name2, name3.
  const seen = {};
  L.slotKeys = L.echoes.map((k) => { seen[k] = (seen[k] || 0) + 1; return seen[k] === 1 ? k : k + seen[k]; });
  L.slotNum = L.echoes.map((k, i) => L.slotKeys[i] === k ? 1 : Number(L.slotKeys[i].slice(k.length)));
  L.dupKinds = new Set(L.echoes.filter((k) => L.echoes.filter((x) => x === k).length > 1));
  let ex0 = 1e9, ey0 = 1e9, ex1 = -1, ey1 = -1;
  for (let r = 0; r < ROWS; r++) {
    let run = -1;
    for (let c = 0; c <= COLS; c++) {
      const ch = c < COLS ? rows[r][c] : ".";
      const x = c * TILE, y = r * TILE;
      if (ch === "#") {
        if (run < 0) run = c;
        continue;
      }
      if (run >= 0) {
        L.walls.push({ x: run * TILE, y, w: (c - run) * TILE, h: TILE });
        run = -1;
      }
      if (c >= COLS) continue;
      if (ch === "%") L.crystals.push({ x, y });
      else if (ch === "~") L.planks.push({ x, y });
      else if (ch === "e" || ch === "w" || ch === "n" || ch === "s") L.emitters.push({ x: x + 10, y: y + 10, dx: ch === "e" ? 1 : ch === "w" ? -1 : 0, dy: ch === "s" ? 1 : ch === "n" ? -1 : 0, tx: c, ty: r });
      else if (ch === "+") L.shiftL.push({ x, y });
      else if (ch === "*") L.shiftD.push({ x, y });
      else if (ch === "<" || ch === ">") L.vents.push({ x: x + 10, y: y + 10, dir: ch === ">" ? 1 : -1, tx: c, ty: r });
      else if (ch === "u") L.updrafts.push({ x: x + TILE / 2 - DRAFT_W / 2, y: y + TILE - DRAFT_H, w: DRAFT_W, h: DRAFT_H, tx: c, ty: r });
      else if (ch === "m") L.mushrooms.push({ kind: "spring", fixed: true, x, y: y + 6, w: TILE, h: MOVER_H, tx: c, ty: r, restT: 99, silenced: false, dx: 0, dy: 0, bounceT: 0 });
      else if (ch === "r") L.roots.push({ kind: "root", x, y, w: TILE, h: 6, tx: c, ty: r, dx: 0, dy: 0, goneT: 0, grp: null });
      else if (ch === "T" || ch === "U") L.timed.push({ x, y, w: TILE, h: TILE, door: true, tx: c, ty: r, kind: ch });
      else if (ch === "_") { L.walls.push({ x, y: y + 10, w: TILE, h: 10 }); L.halves.push({ x, y: y + 10, top: false }); }
      else if (ch === "-") { L.walls.push({ x, y, w: TILE, h: 10 }); L.halves.push({ x, y, top: true }); }
      else if (ch === "^") L.spikes.push({ x: x + 3, y: y + 11, w: 14, h: 9, dir: 1, tx: c, ty: r });
      else if (ch === "v") L.spikes.push({ x: x + 3, y, w: 14, h: 9, dir: -1, tx: c, ty: r });
      else if (ch === "t") L.thorns.push({ x: x + 1, y: y + 8, w: 18, h: 12, cx: x + 10, cy: y + 14, tx: c, ty: r, lit: false, wither: 0 });
      else if (ch >= "a" && ch <= "d") L.plates.push({ id: ch, x: x + 2, y: y + 14, w: 16, h: 6, ceil: false, pressed: false, amt: 0 });
      else if (ch >= "1" && ch <= "4") L.plates.push({ id: "abcd"[Number(ch) - 1], x: x + 2, y, w: 16, h: 6, ceil: true, pressed: false, amt: 0 });
      else if (ch >= "5" && ch <= "8") L.plates.push({ id: "abcd"[Number(ch) - 5], x: x + 2, y: y + 14, w: 16, h: 6, ceil: false, sensor: true, pressed: false, amt: 0 });
      else if (ch >= "A" && ch <= "D") {
        const id = ch.toLowerCase();
        L.doorTiles.push({ id, x, y, w: TILE, h: TILE, door: true, amt: 0, tx: c, ty: r });
        L.hasDoor[id] = true;
      } else if (ch === "=") L.oneways.push({ x, y, w: TILE, h: 6, ow: true, src: null });
      else if (ch === "G") L.gates.push({ x, y, w: TILE, h: TILE, door: true, amt: 0, tx: c, ty: r, open: false });
      else if (ch === "o") L.lanterns.push({ x: x + 10, y: y + 10, tx: c, ty: r, got: false });
      else if (ch === "L") L.lamps.push({ x: x + 10, y: y + 10, tx: c, ty: r });
      else if (ch >= "P" && ch <= "S") {
        const id = "abcd"[ch.charCodeAt(0) - 80];
        L.lamps.push({ x: x + 10, y: y + 10, tx: c, ty: r, switchId: id });
        L.hasLamp[id] = true;
      }
      else if (ch === "@") {
        // The spawn stands on a small gray slab: a solid step PED_H tall.
        L.ped = { x: x + TILE / 2 - PED_W / 2, y: y + TILE - PED_H, w: PED_W, h: PED_H };
        L.spawn = { x: x + (TILE - PW) / 2, y: y + TILE - PED_H - PH };
      }
      else if (ch === "X") {
        ex0 = Math.min(ex0, x); ey0 = Math.min(ey0, y); ex1 = Math.max(ex1, x + TILE); ey1 = Math.max(ey1, y + TILE);
      }
    }
  }
  if (ex1 > 0) L.exit = { x: ex0, y: ey0, w: ex1 - ex0, h: ey1 - ey0 };
  if (L.ped) L.walls.push(L.ped);
  // Neighbouring root tiles are one ledge: they give way together.
  for (const r of L.roots) {
    const left = L.roots.find((q) => q.ty === r.ty && q.tx === r.tx - 1);
    r.grp = left ? left.grp : { members: [], standT: 0 };
    r.grp.members.push(r);
  }
  // Neighbouring clock door tiles of one kind in a column are one door: they keep one clock, so a slow ring on part of the
  // door slows all of it.
  L.timedAt = {};
  for (const d of L.timed) {
    const up = L.timed.find((q) => q.kind === d.kind && q.tx === d.tx && q.ty === d.ty - 1);
    d.grp = up ? up.grp : { clk: 0, members: [] };
    d.grp.members.push(d);
    L.timedAt[d.ty * COLS + d.tx] = d;
  }
  L.timedGroups = [...new Set(L.timed.map((d) => d.grp))];
  L.movers = g.movers.map((m) => {
    const x0 = m.c0 * TILE, y0 = m.r0 * TILE, x1 = m.c1 * TILE, y1 = m.r1 * TILE;
    const travel = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / m.sp * 60));
    return { kind: "mover", x: x0, y: y0, px: x0, py: y0, w: m.w * TILE, h: MOVER_H, dx: 0, dy: 0, x0, y0, x1, y1, travel, dwell: m.dwell, cycle: 2 * (travel + m.dwell), ph: m.ph, clk: 0 };
  });
  L.blades = g.blades.map((b) => ({ x: b.c * TILE + TILE / 2, y: b.r * TILE + TILE / 2, len: b.len, w: b.turns * Math.PI * 2 / 600, a0: b.ph * Math.PI / 2, tx: b.c, ty: b.r, clk: 0 }));
  return L;
}

// Where a moving platform is, a given number of ticks into the attempt: it waits at one end, glides to the other, waits, and back.
function moverAt(m, t) {
  const k = (t + m.ph) % m.cycle;
  let s;
  if (k < m.dwell) s = 0;
  else if (k < m.dwell + m.travel) s = (k - m.dwell) / m.travel;
  else if (k < 2 * m.dwell + m.travel) s = 1;
  else s = 1 - (k - 2 * m.dwell - m.travel) / m.travel;
  return { x: m.x0 + (m.x1 - m.x0) * s, y: m.y0 + (m.y1 - m.y0) * s };
}

// A timed door (T or U) is shut for half of every cycle; T starts shut and U starts open. A level can make its T doors open
// for less of the cycle (clockOpen ticks, at the end of it). Each door keeps its own clock, which a slow ring holds back.
function timedShut(kind, t) {
  const k = t % TIMED_P;
  if (kind === "T") return k < TIMED_P - ((G.L && G.L.clockOpen) || TIMED_P / 2);
  return k >= TIMED_P / 2;
}
function doorShut(d) { return timedShut(d.kind, d.grp.clk); }

function bladeAngle(b) { return b.a0 + b.w * b.clk; }

// Blades, clock doors and cargo platforms run at SLOW_RATE while a slow ring (not calmed) covers the given point.
function slowedAt(x, y) {
  for (const z of G.slows) if (inZone(z, x, y) && !calmedAt(x, y)) return true;
  return false;
}

function bladeHit(b, p) {
  const a = bladeAngle(b), ca = Math.cos(a), sa = Math.sin(a);
  const x0 = p.x + 2 - BLADE_R, y0 = p.y + 2 - BLADE_R, x1 = p.x + p.w - 2 + BLADE_R, y1 = p.y + p.h - 2 + BLADE_R;
  for (let d = -b.len; d <= b.len; d += 4) {
    const x = b.x + ca * d, y = b.y + sa * d;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true;
  }
  return false;
}

// ---------------------------------------------------------------- particles
function emit(o) {
  if (G.particles.length > 500) return;
  G.particles.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, life: 0.5, max: 0.5, size: 2, grav: 0, color: "#fff", add: false }, o));
}

function burst(x, y, n, color, speed, life, size, grav) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.35 + Math.random() * 0.65);
    const l = life * (0.6 + Math.random() * 0.4);
    emit({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l, size, grav: grav || 0, color });
  }
}

function updateParticles() {
  const ps = G.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    p.life -= DT;
    if (p.life <= 0) { ps.splice(i, 1); continue; }
    p.vy += p.grav * DT;
    p.x += p.vx * DT;
    p.y += p.vy * DT;
  }
  if (G.shake > 0) G.shake = Math.max(0, G.shake - 0.4);
}

// ---------------------------------------------------------------- fields (light, gravity, phase)
// A calm ring silences every power for whatever is inside it, and nothing outside it.
function calmedAt(x, y) {
  for (const c of G.calms) if ((x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) <= c.r * c.r) return true;
  return false;
}
const NO_ZONES = { flips: [], winds: [], drafts: [], floats: [], pulls: [], shrinks: [], vines: [], ropes: [] };

function litRect(r) {
  for (const l of G.lights) {
    if (rectDist2(l.x, l.y, r) <= l.r * l.r && !calmedAt(r.x + r.w / 2, r.y + r.h / 2)) return true;
  }
  for (const b of G.beamRects) {
    if (r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y && !calmedAt(r.x + r.w / 2, r.y + r.h / 2)) return true;
  }
  return false;
}

function litPoint(x, y) {
  for (const l of G.lights) {
    const dx = x - l.x, dy = y - l.y;
    if (dx * dx + dy * dy <= l.r * l.r && !calmedAt(x, y)) return true;
  }
  for (const b of G.beamRects) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && !calmedAt(x, y)) return true;
  }
  return false;
}

function inPhase(r) {
  for (const f of G.phases) {
    if (rectDist2(f.x, f.y, r) <= f.r * f.r && !calmedAt(r.x + r.w / 2, r.y + r.h / 2)) return true;
  }
  return false;
}

// A cell of a gold or dark block is "shifted" when it lies inside a shift ring and outside every calm ring.
function shiftedCell(r) {
  for (const f of G.shifts) {
    if (rectDist2(f.x, f.y, r) <= f.r * f.r && !calmedAt(r.x + r.w / 2, r.y + r.h / 2)) return true;
  }
  return false;
}

// A ray of light: runs along one axis until it meets a wall, a shut door or gate, or an echo, and turns a corner at each
// reflector. Returns the thin rectangles it covers and the points it passes through.
function traceBeam(x, y, dx, dy, skip, reflectors) {
  const L = G.L, rects = [], pts = [{ x, y }];
  let sx = x, sy = y, lastRef = -1;
  const blocked = (px, py) => {
    const c = Math.floor(px / TILE), r = Math.floor(py / TILE);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
    const ch = L.rows[r][c];
    if (ch === "#") return true;
    if (ch === "G") return true;
    if (ch >= "A" && ch <= "D" && !L.doorOpen[ch.toLowerCase()]) return true;
    if ((ch === "T" || ch === "U") && doorShut(L.timedAt[r * COLS + c])) return true;
    for (const h of L.halves) if (px >= h.x && px < h.x + TILE && py >= h.y && py < h.y + 10) return true;
    for (const k in G.echoes) {
      const e = G.echoes[k];
      if (e === skip || e.kind === "reflector") continue;
      if (px >= e.x && px <= e.x + PW && py >= e.y && py <= e.y + PH) return true;
    }
    return false;
  };
  const flush = (ex, ey) => {
    rects.push({ x: Math.min(sx, ex) - BEAM_W, y: Math.min(sy, ey) - BEAM_W, w: Math.abs(ex - sx) + 2 * BEAM_W, h: Math.abs(ey - sy) + 2 * BEAM_W });
    pts.push({ x: ex, y: ey });
  };
  let bounces = 0;
  for (let step = 0; step < 400; step++) {
    // did we run into a reflector (a 16 by 16 box around its centre)?
    let hit = -1;
    for (let i = 0; i < reflectors.length; i++) {
      if (i === lastRef) continue;
      if (Math.abs(x - reflectors[i].x) <= 8 && Math.abs(y - reflectors[i].y) <= 8) { hit = i; break; }
    }
    if (hit >= 0) {
      const rf = reflectors[hit];
      flush(rf.x, rf.y);
      sx = x = rf.x; sy = y = rf.y;
      // a slash turns (dx, dy) into (-dy, -dx); a backslash into (dy, dx)
      if (rf.face >= 0) { const ndx = -dy, ndy = -dx; dx = ndx; dy = ndy; } else { const ndx = dy, ndy = dx; dx = ndx; dy = ndy; }
      lastRef = hit;
      if (++bounces > BEAM_BOUNCES) break;
      x += dx * 2; y += dy * 2;
      continue;
    }
    if (lastRef >= 0 && (Math.abs(x - reflectors[lastRef].x) > 9 || Math.abs(y - reflectors[lastRef].y) > 9)) lastRef = -1;
    if (blocked(x + dx * 2, y + dy * 2)) { flush(x + dx * 3, y + dy * 3); return { rects, pts }; }
    x += dx * 2; y += dy * 2;
  }
  flush(x, y);
  return { rects, pts };
}

function computeFields() {
  const L = G.L;
  // Switch lamps burn only while their plate is held.
  G.lights = L.lamps.filter((l) => !l.switchId || L.doorOpen[l.switchId]).map((l) => ({ x: l.x, y: l.y, r: LAMP_R }));
  G.flips = [];
  G.phases = [];
  G.winds = [];
  G.calms = [];
  G.floats = [];
  G.pulls = [];
  G.slows = [];
  G.shrinks = [];
  G.vines = [];
  G.shifts = [];
  G.branches = [];
  G.ropes = [];
  G.beamRects = [];
  G.beams = [];
  // Echo powers switch on only once the echo has come to rest, growing in over a short ramp.
  const power = (echo) => (echo.moving ? 0 : Math.min(1, (echo.restT + 1) / RAMP));
  // A calm echo silences every other power inside its ring (calm itself is not silenced).
  for (const k in G.echoes) {
    const e = G.echoes[k], pw = power(e);
    if (e.kind === "calm" && pw > 0) G.calms.push({ x: e.x + PW / 2, y: e.y + PH / 2, r: CALM_R * pw });
  }
  const calmed = (x, y) => G.calms.some((c) => (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) <= c.r * c.r);
  for (const k in G.echoes) {
    const e = G.echoes[k], pw = power(e);
    const cx = e.x + PW / 2, cy = e.y + PH / 2;
    e.silenced = e.kind !== "calm" && calmed(cx, cy);
    if (pw <= 0) continue;
    if (e.kind === "glow") G.lights.push({ x: cx, y: cy, r: GLOW_R * pw, echo: true });
    else if (e.kind === "flip") G.flips.push({ x: cx, y: cy, r: FLIP_R * pw });
    else if (e.kind === "phase") G.phases.push({ x: cx, y: cy, r: PHASE_R * pw });
    else if (e.kind === "gust") G.winds.push({ x: cx, y: cy, r: GUST_R * pw, dir: e.face >= 0 ? 1 : -1 });
    else if (e.kind === "float") G.floats.push({ x: cx, y: cy, r: FLOAT_R * pw });
    else if (e.kind === "pull") G.pulls.push({ x: cx, y: cy, r: PULL_R * pw });
    else if (e.kind === "slow") G.slows.push({ x: cx, y: cy, r: SLOW_R * pw });
    else if (e.kind === "shrink") G.shrinks.push({ x: cx, y: cy, r: SHRINK_R * pw });
    else if (e.kind === "shift") G.shifts.push({ x: cx, y: cy, r: SHIFT_R * pw });
    else if (e.kind === "vine" && e.restT > 12) {
      // the column grows from the feet of the echo, and stops under a ceiling
      const base = e.y + PH, grown = Math.min(VINE_H, (e.restT - 12) * 1.3);
      let top = base - grown;
      for (const w of L.walls) {
        if (cx > w.x && cx < w.x + w.w && w.y + w.h <= base - 4 && w.y + w.h > top) top = w.y + w.h;
      }
      G.vines.push({ x: cx, base, top, echo: e });
    } else if (e.kind === "branch" && e.restT > 12 && !e.silenced) {
      // a bough grows from the feet of the echo the way it faced, and stops at a wall
      const y = e.y + PH, d = e.face >= 0 ? 1 : -1;
      let len = Math.min(BRANCH_L, (e.restT - 12) * 1.6);
      for (const w of L.walls) {
        if (w.y >= y + BRANCH_H || w.y + w.h <= y) continue;
        const gap = d > 0 ? w.x - cx : cx - (w.x + w.w);
        if (gap >= 0 && gap < len) len = gap;
      }
      if (len > 1) G.branches.push({ x: d > 0 ? cx : cx - len, y, w: len, h: BRANCH_H, d, echo: e });
    } else if (e.kind === "swing" && e.restT > 12 && !e.silenced) {
      // a rope hangs from the feet of the echo, down to the floor if that is nearer
      const ay = e.y + PH;
      let len = Math.min(ROPE_L, (e.restT - 12) * 5);
      for (const w of L.walls) if (cx > w.x && cx < w.x + w.w && w.y >= ay && w.y - ay < len) len = w.y - ay;
      if (len > 8) G.ropes.push({ x: cx, y: ay, len, echo: e });
    }
  }
  // Light beams: from beam echoes at rest and from emitters in the walls, bent by reflector echoes at rest.
  const reflectors = [];
  for (const k in G.echoes) {
    const e = G.echoes[k];
    if (e.kind === "reflector" && !e.moving && !calmed(e.x + PW / 2, e.y + PH / 2)) reflectors.push({ x: e.x + PW / 2, y: e.y + PH / 2, face: e.face });
  }
  const addBeam = (b) => { G.beams.push(b); for (const r of b.rects) G.beamRects.push(r); };
  for (const k in G.echoes) {
    const e = G.echoes[k];
    if (e.kind !== "beam" || e.moving || e.restT < 6 || calmed(e.x + PW / 2, e.y + PH / 2)) continue;
    const d = e.face >= 0 ? 1 : -1;
    addBeam(traceBeam(e.x + PW / 2 + d * 8, e.y + PH / 2, d, 0, e, reflectors));
  }
  for (const em of L.emitters) addBeam(traceBeam(em.x + em.dx * 10, em.y + em.dy * 10, em.dx, em.dy, null, reflectors));
  for (const v of L.vents) G.winds.push({ x: v.x, y: v.y, r: GUST_R, dir: v.dir, vent: true });
  G.drafts = L.updrafts;
  for (const m of L.mushrooms) m.silenced = calmed(m.x + TILE / 2, m.y);
  // A gate is one object: touching gate tiles open together when light falls on any of them.
  if (!L.gateGroups) {
    L.gateGroups = [];
    const seen = new Set();
    const at = (tx, ty) => L.gates.find((o) => o.tx === tx && o.ty === ty);
    for (const g0 of L.gates) {
      if (seen.has(g0)) continue;
      const grp = [], stack = [g0];
      seen.add(g0);
      while (stack.length) {
        const g1 = stack.pop();
        grp.push(g1);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = at(g1.tx + dx, g1.ty + dy);
          if (n && !seen.has(n)) { seen.add(n); stack.push(n); }
        }
      }
      L.gateGroups.push(grp);
    }
  }
  for (const grp of L.gateGroups) {
    const open = grp.some((gt) => litRect(gt));
    for (const gt of grp) gt.open = open;
  }
}

const inZone = (z, x, y) => (x - z.x) * (x - z.x) + (y - z.y) * (y - z.y) <= z.r * z.r;

// ---------------------------------------------------------------- echoes
function makeEcho(kind, trace, key) {
  // A mirror puppet replays the path flipped left to right about the middle of the room.
  if (kind === "mirror") trace = trace.map((t) => ({ x: W - PW - t.x, y: t.y, f: -t.f, s: t.s, g: t.g }));
  const s = trace[0];
  return { kind, key: key || kind, trace, x: s.x, y: s.y, px: s.x, py: s.y, dx: 0, dy: 0, face: s.f, st: s.s, g: s.g, frozen: null, i: 0, clk: 0, moving: true, restT: 0 };
}

function placeEchoes() {
  for (const k in G.echoes) {
    const e = G.echoes[k];
    const s = e.trace[0];
    e.frozen = null;
    e.x = e.px = s.x; e.y = e.py = s.y; e.dx = e.dy = 0;
    e.face = s.f; e.st = s.s; e.g = s.g; e.i = 0; e.clk = 0; e.moving = true; e.restT = 0;
  }
}

function updateEchoes() {
  for (const k in G.echoes) {
    const e = G.echoes[k];
    e.px = e.x; e.py = e.y;
    // Each echo has its own clock. It runs one tick per tick, except inside a slow ring (other echoes only).
    const c = Math.floor(e.clk);
    let rate = 1;
    if (e.kind !== "slow" && !e.frozen) {
      const ecx = e.x + PW / 2, ecy = e.y + PH / 2;
      for (const z of G.slows) if (inZone(z, ecx, ecy) && !calmedAt(ecx, ecy)) { rate = SLOW_RATE; break; }
    }
    if (e.frozen) {
      e.x = e.frozen.x; e.y = e.frozen.y;
      e.moving = false;
    } else if (e.kind === "tide" && e.trace.length > 1) {
      // Tide plays its path forward, then backward, forever: smooth, never snapping back to the start.
      const n = e.trace.length, period = 2 * (n - 1), k2 = c % period;
      const fwd = k2 < n;
      const i = fwd ? k2 : period - k2;
      const s = e.trace[i];
      e.x = s.x; e.y = s.y; e.face = fwd ? s.f : -s.f; e.st = s.s; e.g = s.g; e.i = i;
      e.moving = true;
    } else {
      const i = Math.min(c, e.trace.length - 1);
      const s = e.trace[i];
      e.x = s.x; e.y = s.y; e.face = s.f; e.st = s.s; e.g = s.g; e.i = i;
      e.moving = c < e.trace.length - 1;
    }
    e.clk += rate;
    e.dx = e.x - e.px;
    e.dy = e.y - e.py;
    e.restT = e.moving ? 0 : e.restT + 1;
    if (e.bounceT > 0) e.bounceT--;
  }
}

// ---------------------------------------------------------------- attempt / recording flow
function restartAttempt() {
  const L = G.L, s = L.spawn;
  G.t = 0;
  G.dead = false;
  G.deadT = 0;
  G.p = { x: s.x, y: s.y, w: PW, h: PH, vx: 0, vy: 0, windV: 0, pullV: 0, onGround: false, face: 1, coy: 0, buf: 0, jumping: false, stand: null, g: 1, sq: 0, rope: null, ropeCd: 0, flingV: 0, portalLock: null };
  placeEchoes();
  for (const m of L.movers) { m.clk = 0; const q = moverAt(m, 0); m.x = m.px = q.x; m.y = m.py = q.y; m.dx = m.dy = 0; }
  for (const b of L.blades) b.clk = 0;
  for (const d of L.timedGroups) d.clk = 0;
  for (const r of L.roots) { r.grp.standT = 0; r.goneT = 0; }
  computeFields();
}

// Moving platforms, blades and clock doors each keep a clock that starts with the attempt, so they are in the same place on
// every attempt and an echo recorded on a platform is still on it when it replays. A slow ring holds their clocks back.
function updateMovers() {
  const L = G.L;
  for (const m of L.movers) {
    m.px = m.x; m.py = m.y;
    const q = moverAt(m, m.clk);
    m.x = q.x; m.y = q.y;
    m.dx = m.x - m.px; m.dy = m.y - m.py;
    m.clk += slowedAt(m.x + m.w / 2, m.y + MOVER_H / 2) ? SLOW_RATE : 1;
  }
  for (const m of L.mushrooms) if (m.bounceT > 0) m.bounceT--;
}

function cancelRec() {
  const r = G.rec;
  if (!r) return;
  G.rec = null;
  if (r.prev) G.echoes[r.key] = r.prev;
  if (r.prevTwin) G.echoes[r.key + "~"] = r.prevTwin;
}

function startRec() {
  const L = G.L;
  const kind = L.echoes[G.sel], key = L.slotKeys[G.sel];
  if (!kind) return;
  const prev = G.echoes[key], prevTwin = G.echoes[key + "~"];
  delete G.echoes[key];
  delete G.echoes[key + "~"];
  G.rec = { kind, key, trace: [], prev, prevTwin };
  restartAttempt();
  SFX("recStart");
}

// A tide that barely moves would just be a second shade, so it has to travel at least this far.
const TIDE_MIN_TRAVEL = 40;
function travelled(trace) {
  let far = 0;
  for (const s of trace) far = Math.max(far, Math.hypot(s.x - trace[0].x, s.y - trace[0].y));
  return far;
}

function stopRec() {
  const r = G.rec;
  if (!r) return;
  G.rec = null;
  if (r.kind === "tide" && r.trace.length >= MIN_REC && travelled(r.trace) < TIDE_MIN_TRAVEL) {
    if (r.prev) G.echoes[r.key] = r.prev;
    if (r.prevTwin) G.echoes[r.key + "~"] = r.prevTwin;
    G.notice = { text: "A TIDE HAS TO TRAVEL", t: 150 };
    SFX("nope");
    restartAttempt();
    return;
  }
  if (r.trace.length >= MIN_REC) {
    G.echoes[r.key] = makeEcho(r.kind, r.trace, r.key);
    // A fork has a twin: the same recording, started FORK_DELAY ticks later.
    if (r.kind === "fork") {
      const wait = [];
      for (let i = 0; i < FORK_DELAY; i++) wait.push(r.trace[0]);
      G.echoes[r.key + "~"] = makeEcho("fork", wait.concat(r.trace), r.key + "~");
    }
    G.recCount++;
    SFX("recStop", r.kind);
    const s0 = G.L.spawn;
    burst(s0.x + PW / 2, s0.y + PH / 2, 16, KINDS[r.kind].color, 80, 0.6, 2, -20);
  } else {
    if (r.prev) G.echoes[r.key] = r.prev;
    if (r.prevTwin) G.echoes[r.key + "~"] = r.prevTwin;
    SFX("cancel");
  }
  restartAttempt();
}

function clearSelected() {
  const key = G.L.slotKeys[G.sel];
  if (key && G.echoes[key] && !G.rec) {
    delete G.echoes[key];
    delete G.echoes[key + "~"];
    SFX("cancel");
    restartAttempt();
  }
}

function doSwap() {
  const L = G.L, p = G.p;
  const kind = L.echoes[G.sel], key = L.slotKeys[G.sel];
  const e = key && G.echoes[key];
  if (!e || G.swapCd > 0 || (G.rec && G.rec.key === key)) { SFX("nope"); return; }
  const probe = { x: e.x, y: e.y, w: PW, h: PH };
  for (const s of buildSolids(probe, false)) {
    if (overlap(probe, s)) { SFX("nope"); return; }
  }
  const old = { x: p.x, y: p.y };
  burst(p.x + PW / 2, p.y + PH / 2, 14, KINDS[kind].color, 90, 0.5, 2, 0);
  burst(e.x + PW / 2, e.y + PH / 2, 14, "#ffffff", 90, 0.5, 2, 0);
  p.x = e.x; p.y = e.y; p.vx = 0; p.vy = 0; p.stand = null; p.onGround = false; p.coy = 0;
  e.frozen = { x: old.x, y: old.y };
  e.moving = false;
  e.restT = Math.max(e.restT, RAMP); // its power should be at full strength where it lands
  G.swapCd = 12;
  SFX("swap");
}

function kill() {
  if (G.dead || G.won) return;
  const p = G.p;
  G.dead = true;
  G.deadT = 0;
  G.deaths++;
  cancelRec();
  burst(p.x + PW / 2, p.y + PH / 2, 26, "#ffe9b0", 150, 0.7, 2, 200);
  G.shake = 7;
  SFX("die");
}

function win() {
  if (G.won || G.dead) return;
  G.won = true;
  G.winT = 0;
  SFX("win");
  burst(G.p.x + PW / 2, G.p.y + PH / 2, 30, "#fff3b0", 120, 1, 2, -30);
  if (G.onWin) G.onWin();
}

// ---------------------------------------------------------------- solids and player step
function buildSolids(p, withEchoes, g) {
  const L = G.L, out = [];
  for (const w of L.walls) out.push(w);
  for (const d of L.doorTiles) if (!L.doorOpen[d.id]) out.push(d);
  for (const gt of L.gates) if (!gt.open) out.push(gt);
  for (const d of L.timed) if (doorShut(d)) out.push(d);
  if (g !== undefined) {
    for (const o of L.oneways) {
      if (g > 0 ? p.y + p.h <= o.y + 4 : p.y >= o.y + o.h - 4) out.push(o);
    }
    for (const b of G.branches) {
      if (g > 0 ? p.y + p.h <= b.y + 4 : p.y >= b.y + b.h - 4) out.push({ x: b.x, y: b.y, w: b.w, h: b.h, ow: true, src: null });
    }
    // Moving platforms, mushrooms and roots are one way like a ledge, and the player rides what they stand on.
    for (const list of [L.movers, L.mushrooms, L.roots]) {
      for (const m of list) {
        if (m.goneT > 0) continue;
        if (g > 0 ? p.y + p.h <= m.y + 4 : p.y >= m.y + m.h - 4) out.push({ x: m.x, y: m.y, w: m.w, h: m.h, ow: true, src: m });
      }
    }
  }
  const pad = 36;
  for (const pl of L.planks) {
    if (pl.x > p.x - pad - TILE && pl.x < p.x + p.w + pad && pl.y > p.y - pad - TILE && pl.y < p.y + p.h + pad) {
      for (let i = 0; i < 5; i++) {
        const s = { x: pl.x + i * 4, y: pl.y, w: 4, h: 6 };
        if (litRect(s)) out.push(s);
      }
    }
  }
  // Gold blocks are solid unless a shift ring is on them; dark blocks only exist inside one. Like crystal, they come in cells and
  // crush whatever they form around.
  for (const list of [L.shiftL, L.shiftD]) {
    const dark = list === L.shiftD;
    for (const c of list) {
      if (c.x > p.x - pad - TILE && c.x < p.x + p.w + pad && c.y > p.y - pad - TILE && c.y < p.y + p.h + pad) {
        for (let cy = 0; cy < 5; cy++) {
          for (let cx = 0; cx < 5; cx++) {
            const s = { x: c.x + cx * 4, y: c.y + cy * 4, w: 4, h: 4, crystal: true };
            if (shiftedCell(s) === dark) out.push(s);
          }
        }
      }
    }
  }
  for (const c of L.crystals) {
    if (c.x > p.x - pad - TILE && c.x < p.x + p.w + pad && c.y > p.y - pad - TILE && c.y < p.y + p.h + pad) {
      for (let cy = 0; cy < 5; cy++) {
        for (let cx = 0; cx < 5; cx++) {
          const s = { x: c.x + cx * 4, y: c.y + cy * 4, w: 4, h: 4, crystal: true };
          if (!inPhase(s)) out.push(s);
        }
      }
    }
  }
  if (withEchoes) {
    for (const k in G.echoes) {
      const e = G.echoes[k];
      const ok = g > 0 ? p.y + p.h <= e.y + 4 : p.y >= e.y + PH - 4;
      if (ok) out.push({ x: e.x, y: e.y, w: PW, h: PH, ow: true, src: e });
    }
  }
  return out;
}

// A rope from a swing echo. Jump or fall into it to hang on; you swing about the echo's feet like a pendulum, left and right
// pump it (only so far: it never goes past ROPE_MAX from straight down), and jump lets go with the speed you had.
// Returns true while the player is on a rope, so the normal step is skipped.
function swingStep(p, dir, jumpPressed, g, Z) {
  if (p.ropeCd > 0) p.ropeCd--;
  let r = p.rope;
  if (r && !Z.ropes.some((q) => q.echo === r.echo)) r = p.rope = null; // the rope went away (silenced, or recorded again)
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  if (!r) {
    if (p.onGround || p.ropeCd > 0 || g < 0) return false;
    // anywhere along the rope, even right at the echo it hangs from (you slide down to the end)
    const q = Z.ropes.find((q) => Math.abs(cx - q.x) < 8 && cy > q.y - 10 && cy < q.y + q.len + 4);
    if (!q) return false;
    const len = Math.max(24, Math.min(q.len, cy - q.y));
    const th = Math.asin(Math.max(-1, Math.min(1, (cx - q.x) / len)));
    // keep the speed along the swing
    const vt = (p.vx + p.windV + p.pullV) * Math.cos(th) - p.vy * Math.sin(th);
    r = p.rope = { echo: q.echo, x: q.x, y: q.y, len, th, w: vt / len, full: q.len };
    p.windV = p.pullV = p.flingV = 0; p.jumping = false; p.stand = null; p.onGround = false;
    SFX("plateOn");
  }
  if (jumpPressed) {
    // let go: fly off along the swing with a little lift
    // the part of the throw above running speed is kept apart, like wind, so steering in the air does not brake it
    const vt = r.w * r.len, vx = vt * Math.cos(r.th);
    p.vx = Math.max(-RUN, Math.min(RUN, vx));
    p.flingV = vx - p.vx;
    p.vy = -vt * Math.sin(r.th) - 220;
    p.rope = null; p.ropeCd = 18; p.buf = 0; p.coy = 0;
    if (dir) p.face = dir;
    SFX("jump");
    return true;
  }
  const slid = Math.min(r.full, r.len + 2); // you slide down to the end of the rope
  const a = -(GRAV / slid) * Math.sin(r.th) + dir * ROPE_PUMP * Math.cos(r.th);
  r.w = (r.w + a * DT) * 0.997;
  let th = r.th + r.w * DT;
  if (Math.abs(th) > ROPE_MAX) { th = Math.sign(th) * ROPE_MAX; r.w = 0; }
  const blocked = (len) => {
    const box = { x: r.x + Math.sin(th) * len - p.w / 2, y: r.y + Math.cos(th) * len - p.h / 2, w: p.w, h: p.h };
    return buildSolids(box, false, 1).some((o) => !o.ow && overlap(box, o));
  };
  // Sliding down is what pushes you into a wall beside the rope: then you stop sliding but keep swinging. Only a swing into the
  // wall knocks you back. (Before, the rope kept getting longer while every step was refused, and you hung frozen against the wall.)
  const len = !blocked(slid) ? slid : !blocked(r.len) ? r.len : -1;
  if (len < 0) {
    r.w = -0.3 * r.w; // swung into a wall: knocked back
  } else {
    r.len = len; r.th = th;
    p.x = r.x + Math.sin(th) * len - p.w / 2; p.y = r.y + Math.cos(th) * len - p.h / 2;
  }
  const vt = r.w * r.len;
  p.vx = vt * Math.cos(r.th); p.vy = -vt * Math.sin(r.th);
  if (dir) p.face = dir;
  p.onGround = false;
  return true;
}

// Portals come in pairs by slot: the first and second of a level, then the third and fourth. Walking into one at rest puts you
// in the other with the speed you had. You can go back once you have stepped out of the one you arrived in.
function portalPartner(e) {
  const m = e.key.match(/^portal(\d*)$/);
  if (!m) return null;
  const n = m[1] ? Number(m[1]) : 1;
  const want = n % 2 ? n + 1 : n - 1;
  return G.echoes[want === 1 ? "portal" : "portal" + want] || null;
}
const portalOn = (e) => !!e && e.kind === "portal" && !e.moving && e.restT > 12 && !e.silenced;

function stepPortals() {
  const p = G.p;
  const inside = (e) => overlap({ x: p.x + PORTAL_IN, y: p.y + PORTAL_IN, w: p.w - 2 * PORTAL_IN, h: p.h - 2 * PORTAL_IN }, { x: e.x, y: e.y, w: PW, h: PH });
  if (p.portalLock && !(G.echoes[p.portalLock] && inside(G.echoes[p.portalLock]))) p.portalLock = null;
  for (const k in G.echoes) {
    const e = G.echoes[k];
    if (!portalOn(e) || k === p.portalLock || !inside(e)) continue;
    const to = portalPartner(e);
    if (!portalOn(to)) continue;
    burst(p.x + p.w / 2, p.y + p.h / 2, 14, KINDS.portal.color, 90, 0.5, 2, 0);
    p.x = to.x + (PW - p.w) / 2; p.y = to.y + PH - p.h;
    p.stand = null; p.onGround = false; p.rope = null;
    p.portalLock = to.key;
    burst(p.x + p.w / 2, p.y + p.h / 2, 14, "#ffffff", 90, 0.5, 2, 0);
    SFX("swap");
    return;
  }
}

function playerState(p) {
  if (!p.onGround) return p.vy * p.g < 0 ? 2 : 3;
  return Math.abs(p.vx) > 20 ? 1 : 0;
}

function stepPlayer() {
  const L = G.L, p = G.p;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const Z = calmedAt(cx, cy) ? NO_ZONES : G;
  let g = 1;
  for (const f of Z.flips) {
    const dx = cx - f.x, dy = cy - f.y;
    if (dx * dx + dy * dy <= f.r * f.r) g = -1;
  }
  if (g !== p.g) {
    p.g = g;
    SFX("flip");
    burst(cx, cy, 10, "#4fe3c1", 70, 0.5, 2, 0);
  }

  // A shrink ring makes you half size. You grow back only where there is room, so a gap that was only open to the small you
  // does not squash you.
  {
    const small = p.w < PW;
    const want = Z.shrinks.some((z) => inZone(z, cx, cy));
    const fit = (nw, nh) => ({ x: p.x + (p.w - nw) / 2, y: g > 0 ? p.y + p.h - nh : p.y, w: nw, h: nh });
    if (want && !small) {
      const r = fit(PW * SHRINK_K, PH * SHRINK_K);
      p.x = r.x; p.y = r.y; p.w = r.w; p.h = r.h;
      SFX("flip");
      burst(cx, cy, 8, KINDS.shrink.color, 60, 0.4, 2, 0);
    } else if (!want && small) {
      const r = fit(PW, PH);
      if (!buildSolids(r, false, g).some((o) => !o.ow && overlap(r, o))) { p.x = r.x; p.y = r.y; p.w = r.w; p.h = r.h; }
    }
  }

  // Crystal or a door that has just formed again around the player crushes them. Pushing them out instead would slide them
  // through the wall (out of the bottom of it, into the floor, or up into a ceiling above a doorway).
  for (const s of buildSolids(p, false, g)) {
    if ((s.crystal || s.door) && overlap({ x: p.x + 1, y: p.y + 1, w: p.w - 2, h: p.h - 2 }, s)) { kill(); return; }
  }

  const dir = (Input.right() ? 1 : 0) - (Input.left() ? 1 : 0);
  const jumpHeld = Input.jump();
  const jumpPressed = Input.hitBind("jump");
  if (swingStep(p, dir, jumpPressed, g, Z)) return;

  let acc = p.onGround ? (dir ? ACC_G : DEC_G) : (dir ? ACC_A : DEC_A);
  if (dir && p.vx * dir < 0) acc *= 1.7;
  const target = dir * RUN;
  if (p.vx < target) p.vx = Math.min(target, p.vx + acc * DT);
  else if (p.vx > target) p.vx = Math.max(target, p.vx - acc * DT);
  if (dir) p.face = dir;

  // Wind from a gust echo adds a sideways drift on top of your own running.
  let windTarget = 0;
  for (const w of Z.winds) {
    const dx = cx - w.x, dy = cy - w.y;
    if (dx * dx + dy * dy <= w.r * w.r) windTarget += w.dir * GUST_V;
  }
  windTarget = Math.max(-GUST_V, Math.min(GUST_V, windTarget));
  // On the ground the wind only helps or hinders while you move, and never beats your running speed.
  if (p.onGround) windTarget = dir === 0 ? 0 : Math.max(-GUST_GROUND, Math.min(GUST_GROUND, windTarget));
  const wacc = windTarget !== 0 ? GUST_ACC : (p.onGround ? GUST_ACC : WIND_DECAY);
  if (p.windV < windTarget) p.windV = Math.min(windTarget, p.windV + wacc * DT);
  else if (p.windV > windTarget) p.windV = Math.max(windTarget, p.windV - wacc * DT);

  // A pull draws you toward its centre and holds you near it. It is strongest in the middle of its ring and weak at the rim, and
  // gentler while you steer, so you can always walk out of it.
  let pullTarget = 0, pulled = false;
  for (const z of Z.pulls) {
    if (!inZone(z, cx, cy)) continue;
    pulled = true;
    const dxp = z.x - cx, dyp = z.y - cy, dist = Math.hypot(dxp, dyp);
    const mag = Math.min(Math.abs(dxp) * 4, PULL_VX * (1 - 0.6 * dist / z.r));
    pullTarget += Math.sign(dxp) * mag * (dir ? 0.4 : 1);
  }
  pullTarget = Math.max(-PULL_VX, Math.min(PULL_VX, pullTarget));
  if (p.pullV < pullTarget) p.pullV = Math.min(pullTarget, p.pullV + 1400 * DT);
  else if (p.pullV > pullTarget) p.pullV = Math.max(pullTarget, p.pullV - 1400 * DT);

  p.buf = jumpPressed ? JUMP_BUF : Math.max(0, p.buf - DT);
  p.coy = p.onGround ? COYOTE : Math.max(0, p.coy - DT);
  // On a vine, jump climbs and letting go slides, so a jump press is not a jump.
  const vine = Z.vines.find((v) => Math.abs(cx - v.x) < 9 && p.y + p.h > v.top && p.y < v.base);
  if (!vine && p.buf > 0 && p.coy > 0) {
    p.vy = -JUMP * g;
    p.buf = 0; p.coy = 0; p.jumping = true; p.onGround = false; p.stand = null;
    p.sq = -0.25;
    SFX("jump");
    burst(p.x + p.w / 2, p.y + (g > 0 ? p.h : 0), 5, "#cfd8e8", 40, 0.3, 2, 0);
  }
  if (p.jumping) {
    if (p.vy * g >= 0) p.jumping = false;
    else if (!jumpHeld) { p.vy *= 0.45; p.jumping = false; }
  }
  let gr = GRAV;
  if (!p.onGround && Math.abs(p.vy) < 80 && jumpHeld) gr *= 0.65;
  const floating = Z.floats.some((z) => inZone(z, cx, cy));
  if (floating) gr *= FLOAT_G;
  if (pulled) gr *= PULL_G;
  p.vy += gr * g * DT;
  // A draft of bubbles lifts you toward the top of its column (a jump inside it still goes as high as it would).
  if (Z.drafts.some((d) => cx >= d.x && cx <= d.x + d.w && cy >= d.y && cy <= d.y + d.h) && p.vy > -DRAFT_V) p.vy = Math.max(-DRAFT_V, p.vy - DRAFT_ACC * DT);
  for (const z of Z.pulls) {
    if (!inZone(z, cx, cy)) continue;
    // a spring toward the centre height, with damping, so you settle there instead of swinging through
    p.vy += ((z.y - cy) * PULL_K - p.vy * PULL_C) * DT;
  }
  // Terminal speed applies to falling only, so strong bounces are not clipped.
  const along = p.vy * g;
  const maxFall = floating ? FLOAT_FALL : MAXFALL;
  if (along > maxFall) p.vy = maxFall * g;
  else if (along < -900) p.vy = -900 * g;
  if (vine) { p.vy = (jumpHeld ? -VINE_UP : VINE_DOWN) * g; p.jumping = false; p.buf = 0; }

  const prevStand = p.stand;
  if (prevStand) {
    p.x += prevStand.dx; p.y += prevStand.dy;
    // An echo ignores walls but you do not: if the ride would push you into one (a jump into a low ceiling), let go
    // instead of being shoved through it onto the far side.
    const probe = buildSolids(p, false, g);
    if (probe.some((o) => !o.ow && overlap(p, o))) { p.x -= prevStand.dx; p.y -= prevStand.dy; }
  }
  p.stand = null;

  const solids = buildSolids(p, true, g);
  // Resolve the echo you were standing on first, so overlapping echoes never steal the rider.
  if (prevStand) {
    const k = solids.findIndex((s) => s.src === prevStand);
    if (k > 0) solids.unshift(solids.splice(k, 1)[0]);
  }
  // Walls have the last word. Echoes that carry or land you go first, so two echoes at the same height under a
  // ceiling cannot leave you embedded in it (or pop you up through it).
  solids.sort((a, b) => (b.ow ? 1 : 0) - (a.ow ? 1 : 0));

  // what is left of a throw from a rope fades in the air and stops on landing
  if (p.flingV) p.flingV = p.onGround ? 0 : Math.sign(p.flingV) * Math.max(0, Math.abs(p.flingV) - FLING_DECAY * DT);
  const evx = p.vx + p.windV + p.pullV + p.flingV;
  p.x += evx * DT;
  if (evx !== 0) {
    for (const s of solids) {
      if (s.ow) continue;
      if (!overlap(p, s)) continue;
      const rise = p.y + p.h - s.y;
      if (g > 0 && p.onGround && rise > 0 && rise <= STEP) {
        const up = { x: p.x, y: s.y - p.h, w: p.w, h: p.h };
        if (!solids.some((o) => !o.ow && overlap(up, o))) { p.y = up.y; continue; }
      }
      // A player already overlapping a wall by a pixel or two vertically (pressed into a ceiling, say) must be pushed out
      // vertically. Pushing sideways would move them to the far end of the whole wall.
      const xPen = evx > 0 ? p.x + p.w - s.x : s.x + s.w - p.x;
      const yPen = Math.min(p.y + p.h - s.y, s.y + s.h - p.y);
      if (yPen < xPen) continue;
      p.x = evx > 0 ? s.x - p.w : s.x + s.w;
      p.flingV = 0;
    }
  }

  const vyBefore = p.vy;
  p.y += p.vy * DT;
  let hitDown = false, hitUp = false, bounced = null;
  for (const s of solids) {
    if (!overlap(p, s)) continue;
    if (s.ow) {
      if (g > 0 ? p.vy >= 0 : p.vy <= 0) {
        if (g > 0) p.y = s.y - p.h; else p.y = s.y + s.h;
        if (s.src && s.src.kind === "spring" && s.src.restT >= 6 && !s.src.silenced) {
          // Landing on a resting spring throws you back up (higher if jump is held).
          p.vy = -g * (jumpHeld ? SPRING_V_HELD : SPRING_V);
          p.jumping = false;
          bounced = s.src;
          continue;
        }
        if (g > 0) hitDown = true; else hitUp = true;
        p.vy = 0;
        // Keep riding the echo you were already on if two overlap.
        if (!p.stand || s.src === prevStand) p.stand = s.src;
      }
      continue;
    }
    // Push out of the wall the short way. Choosing by velocity alone threw a rider that an echo had pressed a pixel
    // into a ceiling up onto the far side of it, through the whole slab.
    const upPush = p.y + p.h - s.y, downPush = s.y + s.h - p.y;
    const goUp = upPush < downPush || (upPush === downPush && (p.vy > 0 || (p.vy === 0 && g > 0)));
    if (goUp) { p.y = s.y - p.h; hitDown = true; }
    else { p.y = s.y + s.h; hitUp = true; }
    p.vy = 0;
  }
  const wasGround = p.onGround;
  p.onGround = g > 0 ? hitDown : hitUp;
  if (p.onGround && !wasGround && Math.abs(vyBefore) > 140) {
    p.sq = 0.28;
    SFX("land");
    burst(p.x + p.w / 2, p.y + (g > 0 ? p.h : 0), 6, "#cfd8e8", 50, 0.3, 2, 0);
  }
  if (bounced) {
    bounced.bounceT = 14;
    p.sq = -0.4;
    SFX("spring");
    burst(p.x + p.w / 2, p.y + (g > 0 ? p.h : 0), 8, KINDS.spring.color, 80, 0.4, 2, 0);
  }
  p.sq *= 0.82;

  p.x = Math.max(0, Math.min(W - p.w, p.x));

  // Crushed by something that solidified around the player.
  for (const s of solids) {
    if ((s.crystal || s.door) && overlap({ x: p.x + 1, y: p.y + 1, w: p.w - 2, h: p.h - 2 }, s)) { kill(); return; }
  }

  if (p.onGround && Math.abs(p.vx) > 70 && G.t % 7 === 0) {
    emit({ x: p.x + p.w / 2 - p.face * 4, y: p.y + (g > 0 ? p.h : 0) - 1, vx: -p.face * 14, vy: -g * 10, life: 0.3, max: 0.3, size: 2, color: "#aab7c9" });
  }
}

function updatePlates() {
  const L = G.L;
  const bodies = [];
  if (!G.dead) bodies.push(G.p);
  // A portal is a hole, not a body: it holds no plate.
  for (const k in G.echoes) if (G.echoes[k].kind !== "portal") bodies.push(G.echoes[k]);
  // A mirror puppet that is being recorded is already standing on the other side of the room, and presses plates.
  if (G.rec && G.rec.kind === "mirror" && !G.dead) bodies.push({ x: W - G.p.x - G.p.w, y: G.p.y, w: G.p.w, h: G.p.h });
  const count = {}, pressed = {};
  for (const pl of L.plates) count[pl.id] = (count[pl.id] || 0) + 1;
  for (const pl of L.plates) {
    let on = false;
    if (pl.sensor) on = litRect(pl); // light sensors are pressed by light, not by weight
    else {
      for (const b of bodies) {
        if (b.x < pl.x + pl.w && b.x + (b.w || PW) > pl.x && b.y < pl.y + pl.h && b.y + (b.h || PH) > pl.y) { on = true; break; }
      }
    }
    if (on && !pl.pressed) { SFX("plateOn"); burst(pl.x + 8, pl.y + 3, 6, PLATE_COLORS[pl.id], 50, 0.4, 2, 0); }
    if (!on && pl.pressed) SFX("plateOff");
    pl.pressed = on;
    if (on) pressed[pl.id] = (pressed[pl.id] || 0) + 1;
  }
  for (const id in count) {
    const open = pressed[id] === count[id];
    if (open !== !!L.doorOpen[id]) {
      L.doorOpen[id] = open;
      if (L.hasDoor[id]) SFX("door");
    }
  }
}

function handleActions() {
  const L = G.L;
  if (Input.hitBind("restart")) {
    if (G.rec) { cancelRec(); SFX("cancel"); }
    restartAttempt();
  }
  const n = L.echoes.length;
  // The selected slot is both what E records and what Q swaps with, so it can change while recording.
  // Keys 1 to 9 and 0 pick the first ten slots; Tab steps to the next slot, for levels with more than ten.
  for (let i = 0; i < n; i++) {
    const d = i < 9 ? String(i + 1) : i === 9 ? "0" : null;
    if (d && (Input.hit("Digit" + d) || Input.hit("Numpad" + d))) { G.sel = i; SFX("ui"); }
  }
  if (n > 1 && Input.hit("Tab")) { G.sel = (G.sel + 1) % n; SFX("ui"); }
  if (!G.rec && Input.hitBind("clear")) clearSelected();
  if (n && Input.hitBind("record")) {
    if (G.rec) stopRec();
    else startRec();
  }
  if (L.swap && Input.hitBind("swap")) doSwap();
}

// The level clock waits for the first real input: moving, a fresh press of a control key, or picking a slot.
// A key still held from the menu does not count.
function controlInput() {
  if (Input.left() || Input.right()) return true;
  for (const n of ["jump", "record", "swap", "restart", "clear"]) if (Input.bind[n].some((c) => Input.pressed[c])) return true;
  for (let i = 0; i <= 9; i++) if (Input.pressed["Digit" + i] || Input.pressed["Numpad" + i]) return true;
  return false;
}

function tick() {
  const L = G.L;
  if (!L) return;
  if (G.won) { G.winT++; updateParticles(); return; }
  if (G.dead) {
    G.deadT++;
    if (G.deadT >= 40) restartAttempt();
    updateParticles();
    return;
  }
  if (!G.timing && controlInput()) G.timing = true;
  if (G.timing) G.time += DT;
  if (G.swapCd > 0) G.swapCd--;
  if (G.notice && G.notice.t > 0) G.notice.t--;
  handleActions();
  if (G.dead) return;
  updateEchoes();
  updateMovers();
  computeFields();
  updatePlates();
  stepPlayer();
  if (G.dead) { updateParticles(); return; }
  stepPortals();

  const p = G.p;
  // A root ledge gives way once you have stood on it for a while, and grows back later.
  for (const r of L.roots) if (r.goneT > 0) r.goneT--;
  for (const r of L.roots) {
    const grp = r.grp;
    if (grp.members[0] !== r || r.goneT > 0) continue;
    if (p.stand && grp.members.includes(p.stand)) {
      if (++grp.standT >= ROOT_T) {
        grp.standT = 0;
        for (const q of grp.members) { q.goneT = ROOT_GONE; burst(q.x + TILE / 2, q.y + 4, 6, "#7a5a36", 50, 0.5, 2, 160); }
        SFX("crumble");
      }
    } else if (grp.standT > 0) grp.standT--;
  }
  for (const b of L.blades) {
    if (bladeHit(b, p)) { kill(); updateParticles(); return; }
  }
  if (p.y > H + 24 || p.y + p.h < -24) { kill(); updateParticles(); return; }
  for (const sp of L.spikes) {
    if (overlap({ x: p.x + 2, y: p.y + 2, w: p.w - 4, h: p.h - 4 }, sp)) { kill(); updateParticles(); return; }
  }
  for (const th of L.thorns) {
    // A beam withers a thorn wherever it visibly crosses it, not only through its middle.
    const lit = litPoint(th.cx, th.cy) || G.beamRects.some((b) => th.x < b.x + b.w && th.x + th.w > b.x && th.y < b.y + b.h && th.y + th.h > b.y && !calmedAt(th.cx, th.cy));
    if (lit && !th.lit) { SFX("wither"); burst(th.cx, th.cy - 4, 5, "#9fe3a0", 40, 0.5, 2, 0); }
    th.lit = lit;
    if (!lit && overlap({ x: p.x + 2, y: p.y + 2, w: p.w - 4, h: p.h - 4 }, th)) { kill(); updateParticles(); return; }
  }
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  // A lantern only counts on a real run, not while an echo is being recorded.
  for (const ln of L.lanterns) {
    if (!G.rec && !ln.got && Math.abs(pcx - ln.x) < 11 && Math.abs(pcy - ln.y) < 13) {
      ln.got = true;
      G.lanternsGot++;
      burst(ln.x, ln.y, 18, "#ffe08a", 90, 0.8, 2, -30);
      SFX("lantern");
    }
  }
  if (L.exit) {
    const ex = L.exit;
    if (pcx > ex.x && pcx < ex.x + ex.w && pcy > ex.y && pcy < ex.y + ex.h) win();
  }
  if (G.rec) {
    G.rec.trace.push({ x: p.x, y: p.y, f: p.face, s: playerState(p), g: p.g });
    if (G.rec.trace.length >= L.recMax * 60) {
      stopRec();
      updateParticles();
      return;
    }
  }
  for (const b of L.blades) b.clk += slowedAt(b.x, b.y) ? SLOW_RATE : 1;
  for (const grp of L.timedGroups) grp.clk += grp.members.some((d) => slowedAt(d.x + TILE / 2, d.y + TILE / 2)) ? SLOW_RATE : 1;
  G.t++;
  updateParticles();
}

// ---------------------------------------------------------------- public API
const Game = {
  load(which) {
    G.L = parseLevel(which);
    G.echoes = {};
    G.rec = null;
    G.sel = 0;
    G.deaths = 0;
    G.time = 0;
    G.timing = false;
    G.recCount = 0;
    G.lanternsGot = 0;
    G.won = false;
    G.winT = 0;
    G.swapCd = 0;
    G.notice = null;
    G.particles.length = 0;
    G.shake = 0;
    restartAttempt();
    Input.clear();
  },
  tick,
  restartAttempt,
};
