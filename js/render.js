"use strict";

// render.js: all drawing. Backgrounds and tiles are baked once per level; everything else is drawn per frame.
const Render = (() => {
  const TAU = Math.PI * 2;

  function mulberry(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash(a, b) {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function parse(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, a) {
    const c = parse(hex);
    return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";
  }

  // Lighten (f > 0) or darken (f < 0) a hex colour.
  function tint(hex, f) {
    const c = parse(hex).map((v) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)))));
    return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  }

  function mkCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  // ------------------------------------------------------------ camera
  // WIDE shows the whole room. CLOSE shows a window of it at a whole-number zoom (CAM_ZOOM screen pixels per room pixel),
  // which follows the player with a little lag, and keeps its offset in whole room pixels so nothing is drawn between pixels.
  // Levels open WIDE. The toggle key switches to CLOSE (k eases 0 to 1, drawn without smoothing so pixels stay sharp); the choice
  // holds for later levels until the game is reloaded, and a level opened while it is CLOSE starts wide and eases in after CAM_WAIT ticks.
  const CAM_ZOOM = 2, CAM_DZ_X = 16, CAM_DZ_Y = 10, CAM_EASE = 0.12, CAM_WAIT = 150, CAM_IN = 24, CAM_OUT = 18;
  const cam = { close: false, k: 0, wait: 0, pref: false, used: false, x: 0, y: 0, ox: 0, oy: 0, sx: 0, sy: 0, sw: W, sh: H };
  function camSet() {
    const vw = SCREEN_W / CAM_ZOOM, vh = SCREEN_H / CAM_ZOOM;
    cam.ox = Math.max(0, Math.min(W - vw, Math.round(cam.x - vw / 2)));
    cam.oy = Math.max(0, Math.min(H - vh, Math.round(cam.y - vh / 2)));
    // The part of the room on screen, between the whole room (k 0) and the close window (k 1).
    const e = cam.k * cam.k * (3 - 2 * cam.k);
    cam.sx = cam.ox * e; cam.sy = cam.oy * e;
    cam.sw = W + (vw - W) * e; cam.sh = H + (vh - H) * e;
  }
  function camSnap() { cam.x = G.p.x + PW / 2; cam.y = G.p.y + PH / 2; }
  function camReset() {
    cam.close = false; cam.k = 0;
    cam.wait = cam.pref ? CAM_WAIT : 0;
    camSnap(); camSet();
  }
  function camToggle() { cam.wait = 0; cam.close = !cam.close; cam.pref = cam.close; cam.used = true; }
  // One step per game tick: the window stays put while the player is inside the dead zone, then eases after them.
  function camStep() {
    if (cam.wait > 0 && --cam.wait === 0) cam.close = true;
    const tx = G.p.x + PW / 2, ty = G.p.y + PH / 2;
    if (G.t <= 1 || cam.k === 0) { cam.x = tx; cam.y = ty; }
    const dx = tx - cam.x, dy = ty - cam.y;
    if (Math.abs(dx) > CAM_DZ_X) cam.x += (dx - Math.sign(dx) * CAM_DZ_X) * CAM_EASE;
    if (Math.abs(dy) > CAM_DZ_Y) cam.y += (dy - Math.sign(dy) * CAM_DZ_Y) * CAM_EASE;
    cam.k = cam.close ? Math.min(1, cam.k + 1 / CAM_IN) : Math.max(0, cam.k - 1 / CAM_OUT);
    camSet();
  }

  // The darkness layer and the scaled-down world are the size of the room, so they are made again when the room size changes.
  let darkCanvas = mkCanvas(W, H), darkCtx = darkCanvas.getContext("2d");
  let roomCanvas = null, roomCtx = null;
  function fitRoom() {
    if (darkCanvas.width !== W || darkCanvas.height !== H) { darkCanvas = mkCanvas(W, H); darkCtx = darkCanvas.getContext("2d"); }
    if (W !== SCREEN_W || H !== SCREEN_H || cam.k > 0) {
      if (!roomCanvas || roomCanvas.width !== W || roomCanvas.height !== H) { roomCanvas = mkCanvas(W, H); roomCtx = roomCanvas.getContext("2d"); }
    }
  }
  const vignette = mkCanvas(SCREEN_W, SCREEN_H);
  {
    const x = vignette.getContext("2d");
    const g = x.createRadialGradient(SCREEN_W / 2, SCREEN_H / 2, SCREEN_H * 0.35, SCREEN_W / 2, SCREEN_H / 2, SCREEN_H * 0.95);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.5)");
    x.fillStyle = g;
    x.fillRect(0, 0, SCREEN_W, SCREEN_H);
  }

  // A 5x5 emblem per echo kind, so kinds can be told apart without relying on colour.
  const EMBLEMS = {
    shade: ["..#..", ".###.", "#####", ".###.", "..#.."],
    glow: ["#.#.#", ".###.", "#####", ".###.", "#.#.#"],
    phase: ["#####", "#...#", "#...#", "#...#", "#####"],
    flip: ["..#..", ".###.", ".....", ".###.", "..#.."],
    tide: [".#.#.", "#.#.#", ".....", ".#.#.", "#.#.#"],
    spring: ["..#..", ".###.", "#.#.#", "..#..", "..#.."],
    gust: ["###..", ".....", "#####", ".....", "###.."],
    calm: [".###.", "#...#", "#.#.#", "#...#", ".###."],
    mirror: ["#...#", "##.##", "#.#.#", "##.##", "#...#"],
    pull: ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
    slow: ["#####", ".###.", "..#..", ".###.", "#####"],
    vine: ["..#..", ".#...", "..#..", ".#...", "..#.."],
    beam: ["#....", "#.###", "#####", "#.###", "#...."],
    reflector: ["....#", "...#.", "..#..", ".#...", "#...."],
    fork: ["#...#", "#...#", ".#.#.", "..#..", "..#.."],
    shift: ["##...", "###..", "#.#.#", "..###", "...##"],
    branch: ["#....", "##...", "#####", "...#.", "....#"],
    swing: ["#####", "..#..", "..#..", "..#..", ".###."],
    portal: ["##.##", "#...#", ".....", "#...#", "##.##"],
  };

  // ------------------------------------------------------------ baking
  function solidAt(L, c, r) {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
    return L.rows[r][c] === "#";
  }

  // Distance (in tiles, 8-way) from each wall tile to the nearest open tile. Wall deep inside a solid mass fades toward dark rock.
  function rockDepth(L) {
    const dist = [];
    const q = [];
    for (let r = 0; r < ROWS; r++) {
      dist.push(new Array(COLS).fill(-1));
      for (let c = 0; c < COLS; c++) if (L.rows[r][c] !== "#") { dist[r][c] = 0; q.push([c, r]); }
    }
    for (let i = 0; i < q.length; i++) {
      const [c, r] = q[i];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nc = c + dx, nr = r + dy;
          if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS || dist[nr][nc] >= 0) continue;
          dist[nr][nc] = dist[r][c] + 1;
          q.push([nc, nr]);
        }
      }
    }
    return dist;
  }

  // Plain dark rock for wall three or more tiles from open space: no brick, a few grain flecks and the odd crack.
  function drawRockTile(x, c, r, pal) {
    const px = c * TILE, py = r * TILE;
    x.fillStyle = tint(pal.wall, -0.18);
    x.fillRect(px, py, TILE, TILE);
    x.fillStyle = rgba(pal.mortar, 0.88);
    x.fillRect(px, py, TILE, TILE);
    x.fillStyle = rgba(pal.wallLo, 0.35 + hash(c, r) * 0.2);
    x.fillRect(px + Math.floor(hash(c * 3, r) * 10), py + Math.floor(hash(c, r * 3) * 10), 7 + Math.floor(hash(r, c) * 6), 5);
    for (let i = 0; i < 3; i++) {
      const sx = Math.floor(hash(c * 7 + i, r * 3) * 18) + 1, sy = Math.floor(hash(c * 5, r * 11 + i) * 18) + 1;
      x.fillStyle = rgba(pal.wallHi, 0.1);
      x.fillRect(px + sx, py + sy, 1, 1);
    }
    if (hash(c * 13, r * 7) > 0.8) {
      x.fillStyle = rgba(pal.wallHi, 0.08);
      const cx = px + 4 + Math.floor(hash(c, r) * 8), cy = py + 3 + Math.floor(hash(r, c) * 6);
      x.fillRect(cx, cy, 5, 1); x.fillRect(cx + 4, cy + 1, 4, 1); x.fillRect(cx + 7, cy + 2, 1, 5);
    }
  }

  function drawWallTile(x, L, c, r, pal, theme, depth) {
    if (depth >= 3) { drawRockTile(x, c, r, pal); return; }
    drawBrickTile(x, L, c, r, pal, theme);
    if (depth === 2) {
      x.fillStyle = rgba(pal.mortar, 0.55);
      x.fillRect(c * TILE, r * TILE, TILE, TILE);
    }
  }

  function drawBrickTile(x, L, c, r, pal, theme) {
    const px = c * TILE, py = r * TILE;
    const up = solidAt(L, c, r - 1), dn = solidAt(L, c, r + 1), lf = solidAt(L, c - 1, r), rt = solidAt(L, c + 1, r);
    const deep = up && dn && lf && rt;
    const v = hash(c, r) * 0.1 - 0.05;
    x.fillStyle = tint(pal.wall, deep ? -0.18 + v : v);
    x.fillRect(px, py, TILE, TILE);
    // brick pattern
    x.fillStyle = pal.mortar;
    x.globalAlpha = deep ? 0.55 : 0.9;
    x.fillRect(px, py + 9, TILE, 1);
    x.fillRect(px, py + 19, TILE, 1);
    x.fillRect(px + 10, py, 1, 9);
    x.fillRect(px, py + 10, 1, 9);
    x.globalAlpha = 1;
    // speckles
    for (let i = 0; i < 4; i++) {
      const sx = Math.floor(hash(c * 7 + i, r * 3) * 18) + 1, sy = Math.floor(hash(c * 5, r * 11 + i) * 18) + 1;
      x.fillStyle = hash(c + i, r * 9) > 0.5 ? rgba(pal.wallHi, 0.35) : rgba(pal.mortar, 0.5);
      x.fillRect(px + sx, py + sy, hash(c, r + i) > 0.6 ? 2 : 1, 1);
    }
    // exposed edges
    if (!up) { x.fillStyle = pal.wallHi; x.fillRect(px, py, TILE, 2); x.fillStyle = tint(pal.wallHi, 0.25); x.fillRect(px, py, TILE, 1); }
    if (!dn) { x.fillStyle = pal.wallLo; x.fillRect(px, py + 17, TILE, 3); }
    if (!lf) { x.fillStyle = tint(pal.wallHi, -0.1); x.fillRect(px, py, 1, TILE); }
    if (!rt) { x.fillStyle = pal.wallLo; x.fillRect(px + 19, py, 1, TILE); }
    if (theme === "cellar" && !up) {
      x.fillStyle = pal.moss;
      let cx = px;
      while (cx < px + TILE) {
        const w = 2 + Math.floor(hash(cx, r) * 5), h = 2 + Math.floor(hash(r, cx) * 3);
        if (hash(cx, r * 3) > 0.35) x.fillRect(cx, py, w, h);
        cx += w + 1;
      }
      if (hash(c, r) > 0.7) x.fillRect(px + Math.floor(hash(r, c) * 16), py + 2, 1, 5);
    }
    if (theme === "tideworks") {
      // copper rivets, and a wet sheen on top edges
      if (hash(c, r) > 0.3) { x.fillStyle = "#c98a5a"; x.fillRect(px + 2, py + 2, 2, 2); x.fillRect(px + 16, py + 2, 2, 2); }
      if (!up && hash(c * 5, r) > 0.45) { x.fillStyle = "rgba(127,224,230,0.4)"; x.fillRect(px + 3, py + 2, 12, 1); }
    }
    if (theme === "gallery" && hash(c * 3, r) > 0.8) {
      x.fillStyle = rgba(pal.accent, 0.5);
      x.fillRect(px + 4, py + 4, 1, 1);
      x.fillRect(px + 5, py + 5, 1, 1);
    }
    if (theme === "mirror" && hash(c * 5, r * 3) > 0.72) {
      // a glint across the glass
      x.fillStyle = "rgba(255,255,255,0.22)";
      for (let i = 0; i < 6; i++) x.fillRect(px + 4 + i * 2, py + 14 - i * 2, 2, 1);
    }
    if (theme === "shallows") {
      // pale sandstone with a wet sheen, and little coral on the ledges
      if (!up && hash(c * 5, r) > 0.4) { x.fillStyle = "rgba(210,255,250,0.4)"; x.fillRect(px + 3, py + 2, 12, 1); }
      if (!up && hash(c * 3, r * 7) > 0.65) {
        x.fillStyle = "#ff9fb0";
        x.fillRect(px + 5, py - 2, 1, 3); x.fillRect(px + 7, py - 4, 1, 5); x.fillRect(px + 9, py - 2, 1, 3);
        x.fillStyle = "#ffd0d8"; x.fillRect(px + 7, py - 5, 1, 1);
      }
    }
    if (theme === "wreck") {
      // old timber: planks and nails instead of brick, rust on the edges
      x.fillStyle = "rgba(0,0,0,0.28)";
      x.fillRect(px, py + 6, TILE, 1);
      x.fillRect(px, py + 13, TILE, 1);
      x.fillStyle = "rgba(255,200,140,0.12)";
      x.fillRect(px + 2, py + 3, 9, 1);
      x.fillRect(px + 8, py + 9, 9, 1);
      x.fillRect(px + 3, py + 16, 8, 1);
      x.fillStyle = "#c98a5a";
      if (hash(c, r) > 0.4) { x.fillRect(px + 2, py + 2, 1, 1); x.fillRect(px + 17, py + 2, 1, 1); }
      if (!up && hash(c * 7, r) > 0.5) { x.fillStyle = "rgba(190,90,40,0.5)"; x.fillRect(px + 4, py + 2, 3, 5); }
    }
    if (theme === "garden") {
      // moss on top, vines hanging from the underside
      if (!up) {
        x.fillStyle = "#4d9a58";
        for (let i = 0; i < TILE; i += 2) if (hash(c * 11 + i, r) > 0.3) x.fillRect(px + i, py, 2, 2 + Math.floor(hash(i, c + r) * 3));
      }
      if (!dn && hash(c * 3, r * 13) > 0.45) {
        x.fillStyle = "#2f7a46";
        const vx = px + 3 + Math.floor(hash(c, r * 2) * 12), vl = 5 + Math.floor(hash(r, c) * 8);
        x.fillRect(vx, py + TILE, 1, vl);
        x.fillStyle = "#8be39a"; x.fillRect(vx - 1, py + TILE + vl - 2, 3, 2);
      }
    }
    if (theme === "trench") {
      // dark rock with cracks that glow faintly
      if (hash(c * 5, r * 7) > 0.78) {
        x.fillStyle = rgba(pal.accent, 0.55);
        x.fillRect(px + 4, py + 3, 1, 5); x.fillRect(px + 5, py + 8, 1, 4); x.fillRect(px + 4, py + 12, 1, 3);
      }
      if (!up && hash(c * 3, r) > 0.7) { x.fillStyle = rgba(pal.accent, 0.35); x.fillRect(px + 2, py + 2, 5, 1); }
    }
    if (theme === "foundation") {
      // huge blocks with gold inlay along the edges
      if (!up) { x.fillStyle = rgba(pal.accent, 0.5); x.fillRect(px, py + 2, TILE, 1); }
      if (hash(c * 3, r * 5) > 0.7) { x.fillStyle = rgba(pal.accent, 0.4); x.fillRect(px + 8, py + 6, 4, 1); x.fillRect(px + 9, py + 5, 2, 3); }
    }
  }

  function drawSpike(x, sp) {
    const tx = sp.tx * TILE, ty = sp.ty * TILE;
    const up = sp.dir === 1;
    x.fillStyle = "#2a2e38";
    x.fillRect(tx + 1, up ? ty + 17 : ty, 18, 3);
    for (let i = 0; i < 3; i++) {
      const bx = tx + 2 + i * 6;
      x.fillStyle = "#9aa4b5";
      x.beginPath();
      if (up) { x.moveTo(bx, ty + 17); x.lineTo(bx + 3, ty + 8); x.lineTo(bx + 6, ty + 17); } else { x.moveTo(bx, ty + 3); x.lineTo(bx + 3, ty + 12); x.lineTo(bx + 6, ty + 3); }
      x.closePath();
      x.fill();
      x.fillStyle = "#e2e8f2";
      x.beginPath();
      if (up) { x.moveTo(bx + 1, ty + 16); x.lineTo(bx + 3, ty + 9); x.lineTo(bx + 3, ty + 16); } else { x.moveTo(bx + 1, ty + 4); x.lineTo(bx + 3, ty + 11); x.lineTo(bx + 3, ty + 4); }
      x.closePath();
      x.fill();
    }
  }

  function bakeTiles(L) {
    const pal = CHAPTERS[L.chapter].pal, theme = CHAPTERS[L.chapter].theme;
    const c = mkCanvas(W, H), x = c.getContext("2d");
    const depth = rockDepth(L);
    for (let r = 0; r < ROWS; r++) {
      for (let col = 0; col < COLS; col++) {
        if (L.rows[r][col] === "#") drawWallTile(x, L, col, r, pal, theme, depth[r][col]);
      }
    }
    for (const h of L.halves) {
      x.fillStyle = tint(pal.wall, 0.02);
      x.fillRect(h.x, h.y, TILE, 10);
      x.fillStyle = pal.mortar;
      x.globalAlpha = 0.8;
      x.fillRect(h.x, h.y + (h.top ? 9 : 0), TILE, 1);
      x.fillRect(h.x + 10, h.y + 1, 1, 8);
      x.globalAlpha = 1;
      x.fillStyle = pal.wallHi;
      x.fillRect(h.x, h.top ? h.y : h.y, TILE, 2);
      x.fillStyle = pal.wallLo;
      x.fillRect(h.x, h.top ? h.y + 7 : h.y + 7, TILE, 3);
    }
    for (const sp of L.spikes) drawSpike(x, sp);
    drawOneWays(x, L, pal);
    return c;
  }

  function bakeBackground(L) {
    const th = CHAPTERS[L.chapter], pal = th.pal;
    const c = mkCanvas(W, H), x = c.getContext("2d");
    const rng = mulberry(9100 + L.idx * 131);
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, pal.bg1);
    g.addColorStop(1, pal.bg2);
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);

    if (th.theme === "cellar") {
      for (let i = -1; i < 7; i++) {
        const x0 = i * 110 + 10;
        x.fillStyle = "rgba(0,0,0,0.22)";
        x.beginPath();
        x.moveTo(x0, H); x.lineTo(x0, 120); x.arc(x0 + 45, 120, 45, Math.PI, TAU); x.lineTo(x0 + 90, H);
        x.closePath(); x.fill();
        x.strokeStyle = rgba(pal.accent, 0.1);
        x.lineWidth = 2;
        x.beginPath(); x.arc(x0 + 45, 120, 49, Math.PI, TAU); x.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const px = 60 + i * 170;
        x.fillStyle = "rgba(255,255,255,0.035)";
        x.fillRect(px, 0, 16, H);
        x.fillRect(px - 3, 0, 22, 8);
        x.fillRect(px - 3, H - 8, 22, 8);
      }
      for (let i = 0; i < 9; i++) {
        const cx = Math.floor(rng() * W), len = 30 + Math.floor(rng() * 70);
        x.fillStyle = "rgba(160,190,200,0.14)";
        x.fillRect(cx, 0, 1, len);
        for (let k = 3; k < len; k += 4) x.fillRect(cx - 1, k, 3, 1);
      }
    } else if (th.theme === "tideworks") {
      const gear = (gx, gy, r, teeth, rot) => {
        x.save();
        x.translate(gx, gy);
        x.rotate(rot);
        x.fillStyle = "rgba(0,0,0,0.26)";
        x.beginPath();
        for (let i = 0; i <= teeth * 4; i++) {
          const ang = (i / (teeth * 4)) * TAU, rad = (i % 4 < 2) ? r + 8 : r;
          if (i === 0) x.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad); else x.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        x.closePath();
        x.fill();
        x.fillStyle = "rgba(201,138,90,0.1)";
        x.beginPath(); x.arc(0, 0, r * 0.38, 0, TAU); x.fill();
        x.strokeStyle = "rgba(150,170,185,0.1)";
        x.lineWidth = 3;
        for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(k * TAU / 4) * r * 0.9, Math.sin(k * TAU / 4) * r * 0.9); x.stroke(); }
        x.restore();
      };
      gear(90, 110, 46, 10, 0.2);
      gear(300, 64, 30, 8, 0.5);
      gear(530, 150, 58, 12, 0.1);
      gear(210, 300, 40, 9, 0.35);
      x.fillStyle = "rgba(201,138,90,0.2)";
      x.fillRect(0, 36, W, 8);
      x.fillRect(150, 0, 7, H);
      x.fillRect(396, 0, 7, H);
      x.fillStyle = "rgba(201,138,90,0.32)";
      for (let k = 40; k < W; k += 96) x.fillRect(k, 33, 5, 14);
      for (let k = 60; k < H; k += 80) { x.fillRect(147, k, 13, 4); x.fillRect(393, k + 20, 13, 4); }
      const wg = x.createLinearGradient(0, H - 90, 0, H);
      wg.addColorStop(0, "rgba(201,138,90,0)");
      wg.addColorStop(1, "rgba(201,138,90,0.12)");
      x.fillStyle = wg;
      x.fillRect(0, H - 90, W, 90);
    } else if (th.theme === "gallery") {
      for (let i = 0; i < 5; i++) {
        const fx = 30 + i * 130 + Math.floor(rng() * 20), fy = 36 + Math.floor(rng() * 30), fw = 64, fh = 120;
        x.fillStyle = "rgba(255,255,255,0.045)";
        x.fillRect(fx, fy, fw, fh);
        x.strokeStyle = rgba(pal.wallHi, 0.4);
        x.lineWidth = 4;
        x.strokeRect(fx, fy, fw, fh);
        x.strokeStyle = "rgba(255,255,255,0.09)";
        x.lineWidth = 6;
        x.beginPath(); x.moveTo(fx + 10, fy + fh - 6); x.lineTo(fx + fw - 14, fy + 8); x.stroke();
        x.lineWidth = 2;
        x.beginPath(); x.moveTo(fx + 24, fy + fh - 6); x.lineTo(fx + fw - 2, fy + 28); x.stroke();
      }
      for (let i = 0; i < 16; i++) {
        const sx = rng() * W, sy = H - rng() * 90, sh = 10 + rng() * 28;
        x.fillStyle = rgba(pal.accent, 0.12 + rng() * 0.1);
        x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + 6, sy - sh); x.lineTo(sx + 12, sy); x.closePath(); x.fill();
      }
    } else if (th.theme === "mirror") {
      // big lenses ringed with light, a faint centre line, and a floor that shines
      const lenses = [[110, 120, 62], [W * 0.5, 210, 84], [W - 120, 110, 56]];
      for (const [lx, ly, lr] of lenses) {
        const lg = x.createRadialGradient(lx, ly, lr * 0.1, lx, ly, lr);
        lg.addColorStop(0, "rgba(255,230,245,0.1)");
        lg.addColorStop(1, rgba(pal.accent, 0.03));
        x.fillStyle = lg;
        x.beginPath(); x.arc(lx, ly, lr, 0, TAU); x.fill();
        x.strokeStyle = rgba(pal.wallHi, 0.38);
        x.lineWidth = 4;
        x.beginPath(); x.arc(lx, ly, lr, 0, TAU); x.stroke();
        for (let k = 1; k <= 4; k++) {
          x.strokeStyle = rgba(pal.accent, 0.2 - k * 0.03);
          x.lineWidth = 2;
          x.beginPath(); x.arc(lx, ly, lr + k * 14, 0, TAU); x.stroke();
        }
        x.strokeStyle = "rgba(255,255,255,0.2)";
        x.lineWidth = 3;
        x.beginPath(); x.arc(lx, ly, lr * 0.78, Math.PI * 1.1, Math.PI * 1.45); x.stroke();
        x.lineWidth = 1;
        x.beginPath(); x.arc(lx, ly, lr * 0.62, Math.PI * 1.15, Math.PI * 1.35); x.stroke();
      }
      x.fillStyle = rgba(pal.accent, 0.1);
      for (let yy = 0; yy < H; yy += 8) x.fillRect(W / 2 - 1, yy, 2, 4);
      const fl = x.createLinearGradient(0, H - 110, 0, H);
      fl.addColorStop(0, rgba(pal.accent, 0));
      fl.addColorStop(1, rgba(pal.accent, 0.14));
      x.fillStyle = fl;
      x.fillRect(0, H - 110, W, 110);
      for (let i = 0; i < 40; i++) {
        x.fillStyle = rgba(pal.accent, 0.12 + rng() * 0.12);
        x.fillRect(Math.floor(rng() * W), Math.floor(rng() * H), 1, 1);
      }
    } else if (th.theme === "shallows") {
      // light falling from the surface, a rippling ceiling of water, coral and a sandy haze at the bottom
      for (let i = 0; i < 6; i++) {
        const bx = 10 + i * 110 + Math.floor(rng() * 30);
        x.fillStyle = "rgba(190,255,245,0.06)";
        x.beginPath(); x.moveTo(bx, 0); x.lineTo(bx + 46, 0); x.lineTo(bx + 130, H); x.lineTo(bx + 30, H); x.closePath(); x.fill();
      }
      for (let k = 0; k < W; k += 4) {
        const sy = 8 + Math.sin(k * 0.05) * 3 + Math.sin(k * 0.13) * 1.5;
        x.fillStyle = "rgba(220,255,250,0.28)";
        x.fillRect(k, Math.round(sy), 4, 2);
        x.fillStyle = "rgba(220,255,250,0.08)";
        x.fillRect(k, Math.round(sy) + 3, 4, 8 + (k % 12));
      }
      for (let i = 0; i < 10; i++) {
        const cx = Math.floor(rng() * W), ch = 30 + rng() * 60;
        x.strokeStyle = "rgba(255,150,170," + (0.12 + rng() * 0.1) + ")";
        x.lineWidth = 3;
        x.beginPath(); x.moveTo(cx, H); x.lineTo(cx, H - ch); x.stroke();
        x.beginPath(); x.moveTo(cx, H - ch * 0.5); x.lineTo(cx - 12, H - ch * 0.8); x.moveTo(cx, H - ch * 0.7); x.lineTo(cx + 12, H - ch); x.stroke();
      }
      const sd = x.createLinearGradient(0, H - 100, 0, H);
      sd.addColorStop(0, "rgba(240,220,160,0)");
      sd.addColorStop(1, "rgba(240,220,160,0.18)");
      x.fillStyle = sd;
      x.fillRect(0, H - 100, W, 100);
    } else if (th.theme === "wreck") {
      // the ribs of a big ship, a leaning mast, portholes and hanging chains
      for (let i = 0; i < 7; i++) {
        const cx = 40 + i * 100;
        x.strokeStyle = "rgba(0,0,0,0.3)";
        x.lineWidth = 9;
        x.beginPath(); x.arc(cx, H + 60, 230, Math.PI * 1.12, Math.PI * 1.88); x.stroke();
        x.strokeStyle = rgba(pal.wallHi, 0.1);
        x.lineWidth = 2;
        x.beginPath(); x.arc(cx - 2, H + 60, 233, Math.PI * 1.12, Math.PI * 1.88); x.stroke();
      }
      x.strokeStyle = "rgba(0,0,0,0.32)";
      x.lineWidth = 12;
      x.beginPath(); x.moveTo(60, -10); x.lineTo(300, H + 10); x.stroke();
      x.lineWidth = 6;
      x.beginPath(); x.moveTo(30, 90); x.lineTo(200, 40); x.stroke();
      for (let i = 0; i < 4; i++) {
        const px = 360 + i * 70, py = 90 + (i % 2) * 14;
        x.fillStyle = "rgba(0,0,0,0.35)";
        x.beginPath(); x.arc(px, py, 17, 0, TAU); x.fill();
        x.strokeStyle = rgba(pal.accent, 0.3);
        x.lineWidth = 3;
        x.beginPath(); x.arc(px, py, 17, 0, TAU); x.stroke();
        x.fillStyle = rgba(pal.accent, 0.08);
        x.beginPath(); x.arc(px, py, 12, 0, TAU); x.fill();
      }
      for (let i = 0; i < 5; i++) {
        const cx = 30 + Math.floor(rng() * (W - 60)), len = 40 + Math.floor(rng() * 90);
        x.fillStyle = "rgba(190,150,110,0.22)";
        for (let k = 0; k < len; k += 5) x.fillRect(cx, k, 2, 3);
      }
    } else if (th.theme === "garden") {
      // kelp, drifting spores and a green glow from above
      const gl = x.createLinearGradient(0, 0, 0, 120);
      gl.addColorStop(0, "rgba(170,255,170,0.12)");
      gl.addColorStop(1, "rgba(170,255,170,0)");
      x.fillStyle = gl;
      x.fillRect(0, 0, W, 120);
      for (let i = 0; i < 16; i++) {
        const bx = Math.floor(rng() * W), top = 80 + rng() * 180, wv = 10 + rng() * 14;
        x.strokeStyle = "rgba(70,170,100," + (0.14 + rng() * 0.12) + ")";
        x.lineWidth = 5 + Math.floor(rng() * 5);
        x.lineCap = "round";
        x.beginPath(); x.moveTo(bx, H); x.bezierCurveTo(bx + wv, H - top * 0.4, bx - wv, H - top * 0.7, bx + wv * 0.5, H - top); x.stroke();
        x.lineWidth = 3;
        x.beginPath(); x.moveTo(bx + wv * 0.3, H - top * 0.55); x.lineTo(bx + wv * 1.6, H - top * 0.65); x.stroke();
      }
      x.lineCap = "butt";
      for (let i = 0; i < 40; i++) {
        x.fillStyle = rgba(pal.accent, 0.18 + rng() * 0.25);
        x.fillRect(Math.floor(rng() * W), Math.floor(rng() * H), 1, 1);
      }
    } else if (th.theme === "trench") {
      // black water with a teal glow: rock spires, plumes from vents in the floor, drifting jellyfish and specks of light
      for (let i = 0; i < 8; i++) {
        const sx = Math.floor(rng() * W), sh = 50 + rng() * 110, sw = 26 + rng() * 44;
        x.fillStyle = "rgba(0,0,0,0.5)";
        x.beginPath(); x.moveTo(sx - sw, H); x.lineTo(sx, H - sh); x.lineTo(sx + sw, H); x.closePath(); x.fill();
        x.beginPath(); x.moveTo(sx - sw, 0); x.lineTo(sx, sh * 0.5); x.lineTo(sx + sw, 0); x.closePath(); x.fill();
      }
      for (let i = 0; i < 3; i++) {
        const px = 90 + i * 220 + Math.floor(rng() * 40);
        const pg = x.createLinearGradient(0, H, 0, 40);
        pg.addColorStop(0, rgba(pal.accent, 0.2));
        pg.addColorStop(1, rgba(pal.accent, 0));
        x.fillStyle = pg;
        x.beginPath(); x.moveTo(px - 8, H); x.lineTo(px - 22, 40); x.lineTo(px + 22, 40); x.lineTo(px + 8, H); x.closePath(); x.fill();
      }
      for (let i = 0; i < 4; i++) {
        const jx = 60 + i * 150 + Math.floor(rng() * 50), jy = 50 + Math.floor(rng() * 120), jr = 12 + Math.floor(rng() * 8);
        const jg = x.createRadialGradient(jx, jy, 1, jx, jy, jr * 3);
        jg.addColorStop(0, rgba(pal.accent, 0.3));
        jg.addColorStop(1, rgba(pal.accent, 0));
        x.fillStyle = jg;
        x.fillRect(jx - jr * 3, jy - jr * 3, jr * 6, jr * 6);
        x.fillStyle = rgba(pal.accent, 0.35);
        x.beginPath(); x.arc(jx, jy, jr, Math.PI, TAU); x.fill();
        x.strokeStyle = rgba(pal.accent, 0.28);
        x.lineWidth = 1;
        for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(jx + k * 4, jy); x.quadraticCurveTo(jx + k * 6 + 3, jy + jr, jx + k * 4, jy + jr * 2.2); x.stroke(); }
      }
      for (let i = 0; i < 60; i++) {
        x.fillStyle = (i % 4 ? rgba(pal.accent, 0.12 + rng() * 0.3) : "rgba(255,120,220," + (0.1 + rng() * 0.25) + ")");
        x.fillRect(Math.floor(rng() * W), Math.floor(rng() * H), rng() < 0.2 ? 2 : 1, 1);
      }
    } else if (th.theme === "foundation") {
      // great arches, golden light from below, a rune circle on the far wall
      for (let i = 0; i < 4; i++) {
        const ax = -20 + i * 190;
        x.fillStyle = "rgba(0,0,0,0.28)";
        x.beginPath(); x.moveTo(ax, H); x.lineTo(ax, 140); x.arc(ax + 80, 140, 80, Math.PI, TAU); x.lineTo(ax + 160, H); x.closePath(); x.fill();
        x.strokeStyle = rgba(pal.accent, 0.18);
        x.lineWidth = 3;
        x.beginPath(); x.arc(ax + 80, 140, 84, Math.PI, TAU); x.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const bx = 60 + i * 150;
        x.fillStyle = "rgba(255,220,120,0.05)";
        x.beginPath(); x.moveTo(bx, H); x.lineTo(bx + 60, H); x.lineTo(bx + 130, 0); x.lineTo(bx + 70, 0); x.closePath(); x.fill();
      }
      x.strokeStyle = rgba(pal.accent, 0.14);
      x.lineWidth = 2;
      for (let r2 = 30; r2 <= 70; r2 += 20) { x.beginPath(); x.arc(W / 2, 110, r2, 0, TAU); x.stroke(); }
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        x.beginPath(); x.moveTo(W / 2 + Math.cos(a) * 70, 110 + Math.sin(a) * 70); x.lineTo(W / 2 + Math.cos(a) * 82, 110 + Math.sin(a) * 82); x.stroke();
      }
      const fg = x.createLinearGradient(0, H - 120, 0, H);
      fg.addColorStop(0, rgba(pal.accent, 0));
      fg.addColorStop(1, rgba(pal.accent, 0.16));
      x.fillStyle = fg;
      x.fillRect(0, H - 120, W, 120);
    } else if (th.theme === "afterglow") {
      // After the ending: the lit lamp seen from inside its own light. Rings of the beam and drifting embers, sized to the room.
      const sky = x.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#1a1250");
      sky.addColorStop(0.4, "#4a2878");
      sky.addColorStop(0.75, "#d8587a");
      sky.addColorStop(1, "#ff8f6a");
      x.fillStyle = sky;
      x.fillRect(0, 0, W, H);
      const cx = W * 0.78, cy = H * 0.18;
      for (let r2 = H * 0.1; r2 < W; r2 += H * 0.09) {
        x.strokeStyle = rgba(pal.accent, Math.max(0.015, 0.09 - r2 / W * 0.08));
        x.lineWidth = 2;
        x.beginPath(); x.arc(cx, cy, r2, 0, TAU); x.stroke();
      }
      const lg = x.createRadialGradient(cx, cy, 2, cx, cy, H * 0.3);
      lg.addColorStop(0, "rgba(255,230,200,0.35)");
      lg.addColorStop(1, "rgba(255,230,200,0)");
      x.fillStyle = lg;
      x.fillRect(0, 0, W, H);
      for (let i = 0; i < W / 6; i++) {
        x.fillStyle = rgba(pal.accent, 0.08 + rng() * 0.18);
        x.fillRect(Math.floor(rng() * W), Math.floor(rng() * H), rng() < 0.2 ? 2 : 1, 1);
      }
      const fg = x.createLinearGradient(0, H * 0.65, 0, H);
      fg.addColorStop(0, "rgba(10,4,14,0)");
      fg.addColorStop(1, "rgba(10,4,14,0.2)");
      x.fillStyle = fg;
      x.fillRect(0, H * 0.65, W, H * 0.35);
      // a far skyline of towers against the horizon glow
      x.fillStyle = "rgba(30,10,44,0.5)";
      for (let k = 0; k < W; k += 22) {
        const th2 = 14 + Math.floor(rng() * 40);
        x.fillRect(k, H - th2 - 10, 14 + Math.floor(rng() * 10), th2 + 10);
      }
    } else {
      for (let i = 0; i < 110; i++) {
        const sx = Math.floor(rng() * W), sy = Math.floor(rng() * H * 0.8), a = 0.2 + rng() * 0.6;
        x.fillStyle = "rgba(255,255,255," + a + ")";
        x.fillRect(sx, sy, rng() < 0.15 ? 2 : 1, 1);
      }
      // The moon sits somewhere different in each room: a spot picked from the level index, kept in open sky and clear of the HUD text.
      let mx = 500, my = 70;
      {
        const slots = [];
        for (let yy = 52; yy <= 118; yy += 22) for (let xx = 140; xx <= Math.min(540, W - 100); xx += 40) slots.push([xx, yy]);
        const start = Math.floor(hash(L.idx * 7 + 3, 11) * slots.length), stride = 7;
        for (let k = 0; k < slots.length; k++) {
          const sl = slots[(start + k * stride) % slots.length];
          let clear = true;
          for (let ty = Math.floor((sl[1] - 30) / TILE); ty <= Math.floor((sl[1] + 30) / TILE) && clear; ty++) {
            for (let tx = Math.floor((sl[0] - 30) / TILE); tx <= Math.floor((sl[0] + 30) / TILE); tx++) if (solidAt(L, tx, ty)) { clear = false; break; }
          }
          if (clear) { mx = sl[0]; my = sl[1]; break; }
        }
      }
      const mg = x.createRadialGradient(mx, my, 4, mx, my, 60);
      mg.addColorStop(0, "rgba(255,248,214,0.35)");
      mg.addColorStop(1, "rgba(255,248,214,0)");
      x.fillStyle = mg;
      x.fillRect(mx - 70, my - 70, 140, 140);
      x.fillStyle = "#f4ecc8";
      x.beginPath(); x.arc(mx, my, 22, 0, TAU); x.fill();
      x.fillStyle = "rgba(180,170,140,0.5)";
      x.beginPath(); x.arc(mx - 7, my - 6, 5, 0, TAU); x.arc(mx + 8, my + 8, 4, 0, TAU); x.arc(mx + 10, my - 10, 3, 0, TAU); x.fill();
      const sea = x.createLinearGradient(0, 230, 0, H);
      sea.addColorStop(0, "rgba(10,20,60,0)");
      sea.addColorStop(1, "rgba(5,10,30,0.7)");
      x.fillStyle = sea;
      x.fillRect(0, 230, W, H - 230);
      x.fillStyle = "rgba(255,255,255,0.06)";
      for (let i = 0; i < 18; i++) x.fillRect(Math.floor(rng() * W), 250 + Math.floor(rng() * 100), 10 + Math.floor(rng() * 30), 1);
      // distant tower silhouettes with buttresses, a stair turret and a few lit windows
      for (let i = 0; i < 3; i++) {
        const tw = 54 + Math.floor(rng() * 16), tx0 = 50 + i * 210 + Math.floor(rng() * 40), top = 160 + Math.floor(rng() * 40);
        x.fillStyle = "rgba(0,0,12,0.3)";
        x.fillRect(tx0, top, tw, H - top);
        // battlements
        for (let k = 0; k < tw; k += 12) x.fillRect(tx0 + k, top - 8, 7, 8);
        // buttresses leaning against the shaft
        x.beginPath(); x.moveTo(tx0 - 16, H); x.lineTo(tx0, top + 50); x.lineTo(tx0, H); x.closePath(); x.fill();
        x.beginPath(); x.moveTo(tx0 + tw + 16, H); x.lineTo(tx0 + tw, top + 50); x.lineTo(tx0 + tw, H); x.closePath(); x.fill();
        // a narrow stair turret with a pointed roof on one side
        const sx = i % 2 ? tx0 - 14 : tx0 + tw - 2;
        x.fillRect(sx, top + 20, 16, H - top - 20);
        x.beginPath(); x.moveTo(sx - 2, top + 20); x.lineTo(sx + 8, top - 2); x.lineTo(sx + 18, top + 20); x.closePath(); x.fill();
        // windows
        x.fillStyle = "rgba(255,226,150,0.28)";
        for (let k = 0; k < 3; k++) if (rng() > 0.25) x.fillRect(tx0 + 10 + (k % 2) * 28, top + 22 + k * 34, 4, 8);
        x.fillStyle = "rgba(255,226,150,0.18)";
        for (let k = 0; k < 4; k++) x.fillRect(sx + 6, top + 36 + k * 30, 2, 5);
      }
    }
    return c;
  }

  function bake(L) {
    fitRoom();
    L.bg = bakeBackground(L);
    L.tiles = bakeTiles(L);
    L.motes = [];
    const rng = mulberry(500 + L.idx);
    for (let i = 0; i < 34; i++) L.motes.push({ x: rng() * W, y: rng() * H, s: 0.3 + rng() * 0.7, ph: rng() * TAU });
  }

  // ------------------------------------------------------------ characters
  function drawFlame(ctx, x, y, t, color, core, lean, size) {
    const k = size || 1;
    const f = Math.sin(t * 0.37 + x) > 0.2 ? 1 : 0;
    const f2 = Math.sin(t * 0.23 + 1.7) > 0 ? 1 : 0;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x - 2 * k + lean), Math.round(y - 3 * k), Math.round(4 * k), Math.round(3 * k));
    ctx.fillRect(Math.round(x - 1 * k + lean * 1.5), Math.round(y - (4 + f) * k), Math.round(2 * k), Math.round((1 + f) * k + k));
    if (f2) ctx.fillRect(Math.round(x + lean * 2), Math.round(y - 6 * k), Math.max(1, Math.round(k)), Math.max(1, Math.round(k)));
    ctx.fillStyle = core;
    ctx.fillRect(Math.round(x - 1 * k + lean * 0.5), Math.round(y - 3 * k), Math.round(2 * k), Math.round(2 * k));
  }

  function glowAt(ctx, x, y, r, color, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, a));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // x,y: top-left of the hitbox. o: face, st, g, t, sq, vx, cloak, cloakDark, eye, flame, core, alpha, outline
  function drawActor(ctx, x, y, o) {
    const g = o.g || 1;
    const t = o.t || 0;
    ctx.save();
    if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
    ctx.translate(Math.round(x + PW / 2), Math.round(g > 0 ? y + PH : y));
    ctx.scale(1, g);
    if (o.k) ctx.scale(o.k, o.k);
    const sq = o.sq || 0;
    let sx = 1 + sq * 0.5, sy = 1 - sq * 0.5;
    if (o.st === 3) { sx = 0.95; sy = 1.06; }
    ctx.scale(sx, sy);
    const fo = o.face >= 0 ? 1 : -1;
    const run = o.st === 1;
    const ph = Math.floor(t / 5) % 2;
    const bob = run ? (ph ? 1 : 0) : (Math.sin(t * 0.06) > 0.5 ? 1 : 0);
    const lean = Math.max(-1, Math.min(1, Math.round(-(o.vx || 0) / 70)));

    const body = (col, grow) => {
      ctx.fillStyle = col;
      const gr = grow || 0;
      ctx.fillRect(-6 - gr, -9 - gr - bob * 0, 12 + gr * 2, 7 + gr);
      ctx.fillRect(-5 - gr, -11 - gr - bob, 10 + gr * 2, 3 + gr);
      ctx.fillRect(-5 - gr, -15 - gr - bob, 10 + gr * 2, 5 + gr);
      ctx.fillRect(-4 - gr, -16 - gr - bob, 8 + gr * 2, 1);
    };
    if (o.outline) body(o.outline, 1);
    body(o.cloak);
    ctx.fillStyle = o.cloakDark;
    ctx.fillRect(-6, -3, 12, 1);
    ctx.fillRect(-6, -9, 2, 6);
    if (o.emblem) {
      const pat = EMBLEMS[o.emblem];
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (pat[r][c] === "#") ctx.fillRect(-2 + c, -8 + r - Math.round(bob * 0), 1, 1);
    }
    // feet
    const lift = run ? 2 : 0;
    ctx.fillStyle = o.cloakDark;
    ctx.fillRect(-4, -2 - (ph ? lift : 0), 3, 2);
    ctx.fillRect(1, -2 - (ph ? 0 : lift), 3, 2);
    // face
    ctx.fillStyle = "#07090f";
    ctx.fillRect(-3 + fo, -14 - bob, 7, 4);
    ctx.fillStyle = o.eye;
    if (!o.eyesClosed && (t % 230) > 7) {
      ctx.fillRect(-2 + fo, -13 - bob, 2, 2);
      ctx.fillRect(1 + fo, -13 - bob, 2, 2);
    } else {
      ctx.fillRect(-2 + fo, -12 - bob, 2, 1);
      ctx.fillRect(1 + fo, -12 - bob, 2, 1);
    }
    drawFlame(ctx, 0, -17 - bob, t, o.flame, o.core, lean, 1);
    ctx.restore();
  }

  const PLAYER_LOOK = { cloak: "#e9e2d0", cloakDark: "#b9b19a", eye: "#fff8d6", flame: "#ffb347", core: "#fff3b0", outline: "#0a0c14" };

  function actorLook(kind) {
    const k = KINDS[kind];
    return { cloak: rgbaSolid(k.color, 0.5), cloakDark: rgbaSolid(k.color, 0.28), eye: "#ffffff", flame: k.color, core: "#ffffff", emblem: kind };
  }

  function rgbaSolid(hex, a) { return rgba(hex, a); }

  // ------------------------------------------------------------ world pieces
  function drawPlate(ctx, pl, t) {
    const col = PLATE_COLORS[pl.id];
    pl.amt += ((pl.pressed ? 1 : 0) - pl.amt) * 0.3;
    const d = Math.round(pl.amt * 3);
    ctx.save();
    if (pl.ceil) { ctx.translate(0, pl.y * 2 + 6); ctx.scale(1, -1); }
    ctx.fillStyle = "#1c2029";
    ctx.fillRect(pl.x - 2, pl.y + 3, pl.w + 4, 3);
    ctx.fillStyle = "#333a48";
    ctx.fillRect(pl.x - 1, pl.y + 2, pl.w + 2, 1);
    ctx.fillStyle = tint(col, pl.pressed ? 0.2 : -0.35);
    ctx.fillRect(pl.x, pl.y + d, pl.w, 3 - d + 1);
    ctx.fillStyle = tint(col, pl.pressed ? 0.7 : 0.1);
    ctx.fillRect(pl.x + 1, pl.y + d, pl.w - 2, 1);
    if (pl.sensor) {
      // a light sensor: a small eye on the plate that opens when lit
      ctx.fillStyle = "#0c0f16";
      ctx.fillRect(pl.x + 5, pl.y + d, 6, 3);
      ctx.fillStyle = pl.pressed ? "#ffffff" : tint(col, -0.2);
      ctx.fillRect(pl.x + 7, pl.y + d, 2, 2);
    }
    ctx.restore();
    if (pl.pressed) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      glowAt(ctx, pl.x + pl.w / 2, pl.y + 2, 22, col, 0.35);
      ctx.restore();
    }
  }

  // Group tiles into straight runs so a door or gate draws as one object.
  // Vertical runs claim first, then horizontal runs of 2+, then single tiles (vertical).
  function buildRuns(tiles, sameGroup, flat) {
    const at = new Map();
    for (const q of tiles) at.set(q.tx + "," + q.ty, q);
    const claimed = new Set();
    const runs = [];
    const get = (tx, ty) => at.get(tx + "," + ty);
    const free = (q) => q && !claimed.has(q);
    const take = (list, horiz) => { for (const q of list) claimed.add(q); runs.push({ tiles: list, horiz, amt: list[0].amt || 0 }); };
    const sorted = tiles.slice().sort((p, q) => p.tx - q.tx || p.ty - q.ty);
    for (const q of sorted) {
      if (claimed.has(q)) continue;
      const prev = get(q.tx, q.ty - 1);
      if (free(prev) && sameGroup(prev, q)) continue;
      const list = [q];
      let n = get(q.tx, q.ty + 1);
      while (free(n) && sameGroup(list[list.length - 1], n)) { list.push(n); n = get(n.tx, n.ty + 1); }
      if (list.length > 1) take(list, false);
    }
    const byRow = tiles.slice().sort((p, q) => p.ty - q.ty || p.tx - q.tx);
    for (const q of byRow) {
      if (claimed.has(q)) continue;
      const list = [q];
      let n = get(q.tx + 1, q.ty);
      while (free(n) && sameGroup(list[list.length - 1], n)) { list.push(n); n = get(n.tx + 1, n.ty); }
      take(list, list.length > 1 || (!!flat && flat(q)));
    }
    return runs;
  }

  function getRuns(L) {
    const c = L._runCache;
    if (c && c.doors === L.doorTiles && c.gates === L.gates && c.nd === L.doorTiles.length && c.ng === L.gates.length) return c;
    // A lone door or gate tile set in a floor or ceiling (wall on both sides) is a hatch: draw it lying down.
    const solid = (tx, ty) => ((L.rows[ty] || "")[tx] || "#") === "#";
    const flatHatch = (q) => solid(q.tx - 1, q.ty) && solid(q.tx + 1, q.ty) && !(solid(q.tx, q.ty - 1) && solid(q.tx, q.ty + 1));
    const nc = {
      doors: L.doorTiles, gates: L.gates, nd: L.doorTiles.length, ng: L.gates.length,
      doorRuns: buildRuns(L.doorTiles, (p, q) => p.id === q.id, flatHatch),
      gateRuns: buildRuns(L.gates, () => true, flatHatch),
    };
    L._runCache = nc;
    return nc;
  }

  // One frame, one set of bars; the bars retract as one piece (up for vertical, left for horizontal).
  function drawRun(ctx, run, edge, barLo, barHi, crossCol, sun) {
    const q0 = run.tiles[0], n = run.tiles.length, horiz = run.horiz;
    const x = q0.x, y = q0.y, len = n * TILE;
    const vis = Math.round(len * (1 - run.amt));
    ctx.fillStyle = "#1a1d26";
    if (horiz) { ctx.fillRect(x, y, len, 3); ctx.fillRect(x, y + 17, len, 3); }
    else { ctx.fillRect(x, y, 3, len); ctx.fillRect(x + 17, y, 3, len); }
    ctx.fillStyle = edge;
    ctx.globalAlpha = 0.25 + run.amt * 0.5;
    if (horiz) { ctx.fillRect(x, y, len, 1); ctx.fillRect(x, y + 19, len, 1); }
    else { ctx.fillRect(x, y, 1, len); ctx.fillRect(x + 19, y, 1, len); }
    ctx.globalAlpha = 1;
    if (vis <= 0) return;
    ctx.fillStyle = barLo;
    for (let i = 0; i < 3; i++) { if (horiz) ctx.fillRect(x, y + 4 + i * 5, vis, 3); else ctx.fillRect(x + 4 + i * 5, y, 3, vis); }
    ctx.fillStyle = barHi;
    for (let i = 0; i < 3; i++) { if (horiz) ctx.fillRect(x, y + 4 + i * 5, vis, 1); else ctx.fillRect(x + 4 + i * 5, y, 1, vis); }
    if (crossCol) {
      ctx.fillStyle = crossCol;
      for (let i = 0; i < n; i++) {
        const o = i * TILE + 8, w = Math.min(2, vis - o);
        if (w <= 0) break;
        if (horiz) ctx.fillRect(x + o, y + 3, w, 14); else ctx.fillRect(x + 3, y + o, 14, w);
      }
    }
    if (sun && vis > 12) {
      const cx = horiz ? x + vis / 2 : x + 10, cy = horiz ? y + 10 : y + vis / 2;
      const rx = Math.round(cx), ry = Math.round(cy);
      ctx.fillStyle = "#ffd27a";
      ctx.fillRect(rx - 2, ry - 2, 4, 4);
      ctx.fillRect(rx - 1, ry - 4, 2, 8);
      ctx.fillRect(rx - 4, ry - 1, 8, 2);
    }
  }

  function drawDoorRun(ctx, run, L) {
    const id = run.tiles[0].id;
    run.amt += ((L.doorOpen[id] ? 1 : 0) - run.amt) * 0.12;
    for (const d of run.tiles) d.amt = run.amt;
    const col = PLATE_COLORS[id];
    drawRun(ctx, run, col, "#4a5160", "#7c8598", tint(col, -0.1), false);
  }

  // A light gate: iron bars with a sun mark that lift while light falls on them.
  function drawGateRun(ctx, run) {
    let open = false;
    for (const g of run.tiles) if (g.open) open = true;
    run.amt += ((open ? 1 : 0) - run.amt) * 0.12;
    for (const g of run.tiles) g.amt = run.amt;
    drawRun(ctx, run, "#ffd27a", "#5a5446", "#a89d80", null, true);
  }

  // The lantern: built like the wall lamps (iron frame, warm glass, the same flame) so it shares their look, but it has
  // a carry handle and gold trim, floats with a glow and a few rising sparks, and has no post, so the two read apart.
  function drawLantern(ctx, ln, t) {
    if (ln.got) return;
    const bob = Math.sin(t * 0.06 + ln.tx) * 2;
    const x = Math.round(ln.x), y = Math.round(ln.y + bob);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowAt(ctx, x, y, 24, "#fff0b8", 0.3 + 0.08 * Math.sin(t * 0.1));
    ctx.restore();
    ctx.fillStyle = "#1b1e27";
    ctx.fillRect(x - 2, y - 10, 4, 1);         // handle
    ctx.fillRect(x - 2, y - 9, 1, 2);
    ctx.fillRect(x + 1, y - 9, 1, 2);
    ctx.fillRect(x - 4, y - 7, 8, 2);          // cap
    ctx.fillRect(x - 4, y + 3, 8, 2);          // base
    ctx.fillStyle = "rgba(255,225,160,0.5)";   // glass
    ctx.fillRect(x - 3, y - 5, 6, 8);
    ctx.fillStyle = "#2a2f3c";
    ctx.fillRect(x - 4, y - 5, 1, 8);
    ctx.fillRect(x + 3, y - 5, 1, 8);
    ctx.fillStyle = "#d9a441";                 // gold trim
    ctx.fillRect(x - 4, y - 7, 8, 1);
    ctx.fillRect(x - 4, y + 4, 8, 1);
    drawFlame(ctx, x, y + 1, t + ln.tx * 13, "#ffb347", "#fff3b0", 0, 1.2);
    // sparks
    for (let i = 0; i < 3; i++) {
      const p = ((t * 0.018 + i / 3 + ln.tx * 0.37) % 1 + 1) % 1;
      ctx.globalAlpha = Math.max(0, 1 - p) * 0.9;
      ctx.fillStyle = i === 1 ? "#ffd35a" : "#fff6c8";
      ctx.fillRect(Math.round(x + Math.sin(i * 2.3 + p * 7) * 5), Math.round(y - 8 - p * 8), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  function drawOneWays(x, L, pal) {
    for (const o of L.oneways) {
      x.fillStyle = pal.wallLo;
      x.fillRect(o.x, o.y + 2, TILE, 4);
      x.fillStyle = pal.wallHi;
      x.fillRect(o.x, o.y, TILE, 3);
      x.fillStyle = tint(pal.wallHi, 0.4);
      x.fillRect(o.x, o.y, TILE, 1);
      x.fillStyle = pal.mortar;
      x.fillRect(o.x + 3, o.y + 3, 1, 1);
      x.fillRect(o.x + 16, o.y + 3, 1, 1);
    }
  }

  function drawPlanks(ctx, L, t) {
    const pal = CHAPTERS[L.chapter].pal;
    for (const pl of L.planks) {
      if (!pl.a) pl.a = [0, 0, 0, 0, 0];
      for (let i = 0; i < 5; i++) {
        const s = { x: pl.x + i * 4, y: pl.y, w: 4, h: 6 };
        const lit = litRect(s);
        pl.a[i] += ((lit ? 1 : 0) - pl.a[i]) * 0.25;
        const a = pl.a[i];
        if (a > 0.05) {
          ctx.globalAlpha = Math.min(1, a);
          ctx.fillStyle = "#c79a5c";
          ctx.fillRect(s.x, s.y, 4, 6);
          ctx.fillStyle = "#f3d59c";
          ctx.fillRect(s.x, s.y, 4, 1);
          ctx.fillStyle = "#8a6334";
          ctx.fillRect(s.x, s.y + 5, 4, 1);
          if ((pl.x / TILE + i) % 2 === 0) { ctx.fillStyle = "#a47a44"; ctx.fillRect(s.x + 1, s.y + 2, 2, 1); }
          ctx.globalAlpha = 1;
        }
      }
      // Unlit boards stay readable as a ghost: a faint fill, a dashed top edge and a slow shimmer.
      for (let i = 0; i < 5; i++) {
        const gone = 1 - Math.min(1, pl.a[i] * 2);
        if (gone <= 0) continue;
        const sx = pl.x + i * 4;
        ctx.fillStyle = rgba(pal.accent, 0.13 * gone);
        ctx.fillRect(sx, pl.y, 4, 6);
        ctx.fillStyle = rgba(pal.accent, (0.5 + 0.2 * Math.sin(t * 0.06 + (pl.x + sx) * 0.08)) * gone);
        ctx.fillRect(sx, pl.y, 3, 1);
        ctx.fillStyle = rgba(pal.accent, 0.3 * gone);
        ctx.fillRect(sx, pl.y + 5, 3, 1);
      }
    }
  }

  function drawCrystals(ctx, L, t) {
    const pal = CHAPTERS[L.chapter].pal;
    const tones = [rgba("#a56bff", 0.78), rgba("#c79bff", 0.78), rgba("#8a52e0", 0.78)];
    for (const c of L.crystals) {
      let solid = 0;
      for (let cy = 0; cy < 5; cy++) {
        for (let cx = 0; cx < 5; cx++) {
          const cell = { x: c.x + cx * 4, y: c.y + cy * 4, w: 4, h: 4 };
          if (inPhase(cell)) continue;
          solid++;
          ctx.fillStyle = tones[(cx + cy * 2 + Math.floor(c.x / TILE)) % 3];
          ctx.fillRect(cell.x, cell.y, 4, 4);
        }
      }
      if (solid === 25) {
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(c.x + 1, c.y + 1, 2, 8);
        ctx.fillRect(c.x + 3, c.y + 1, 6, 1);
        if (Math.floor(t * 0.02 + c.x * 0.1 + c.y) % 9 === 0) { ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.fillRect(c.x + 12, c.y + 12, 2, 2); }
      }
    }
  }

  function drawThorns(ctx, L, t) {
    for (const th of L.thorns) {
      th.wither += ((th.lit ? 1 : 0) - th.wither) * 0.07;
      const w = th.wither;
      const baseX = th.tx * TILE, baseY = th.ty * TILE + TILE;
      for (let i = 0; i < 4; i++) {
        const sx = baseX + 2 + i * 5;
        const hgt = (14 - w * 8) * (0.8 + hash(th.tx + i, th.ty) * 0.4);
        const sway = Math.sin(t * 0.05 + i + th.tx) * (2 - w * 1.5);
        ctx.strokeStyle = w > 0.5 ? "#7b8a68" : "#3a1f3f";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, baseY);
        ctx.quadraticCurveTo(sx + sway, baseY - hgt * 0.5, sx + sway * 1.6 + (i % 2 ? 2 : -2) * (1 - w), baseY - hgt);
        ctx.stroke();
        if (w < 0.6) {
          ctx.fillStyle = "#b02a5a";
          ctx.fillRect(Math.round(sx + sway * 1.6 + (i % 2 ? 2 : -2)), Math.round(baseY - hgt - 1), 2, 2);
          ctx.fillRect(Math.round(sx + sway * 0.8 - 3), Math.round(baseY - hgt * 0.5), 2, 1);
        } else {
          ctx.fillStyle = "#e9ecd0";
          ctx.fillRect(Math.round(sx + sway * 1.2), Math.round(baseY - hgt), 2, 2);
        }
      }
    }
  }

  function drawLamp(ctx, lamp, t, dark, on) {
    const x = lamp.x, y = lamp.y;
    ctx.fillStyle = "#1b1e27";
    ctx.fillRect(x - 1, y + 2, 2, 8);
    ctx.fillRect(x - 5, y + 8, 10, 2);
    ctx.fillRect(x - 4, y - 6, 8, 2);
    ctx.fillStyle = on ? "rgba(255,225,160,0.35)" : "rgba(160,170,190,0.18)";
    ctx.fillRect(x - 3, y - 4, 6, 8);
    ctx.fillStyle = "#2a2f3c";
    ctx.fillRect(x - 4, y - 4, 1, 8);
    ctx.fillRect(x + 3, y - 4, 1, 8);
    if (lamp.switchId) {
      // a switch lamp wears its plate's colour on the frame
      ctx.fillStyle = PLATE_COLORS[lamp.switchId];
      ctx.fillRect(x - 4, y - 6, 8, 1);
      ctx.fillRect(x - 5, y + 8, 10, 1);
    }
    if (on) drawFlame(ctx, x, y + 2, t + lamp.tx * 13, "#ffb347", "#fff3b0", 0, 1.2);
    else { ctx.fillStyle = "#3a3f4d"; ctx.fillRect(x - 1, y + 3, 2, 2); }
  }

  function drawExit(ctx, L, t) {
    const ex = L.exit;
    if (!ex) return;
    const cx = ex.x + ex.w / 2;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowAt(ctx, cx, ex.y + ex.h / 2, 64, "#fff0b0", 0.22 + Math.sin(t * 0.05) * 0.04);
    ctx.restore();
    const pal = CHAPTERS[L.chapter].pal;
    ctx.fillStyle = pal.wallHi;
    ctx.fillRect(ex.x - 2, ex.y + 6, 3, ex.h - 6);
    ctx.fillRect(ex.x + ex.w - 1, ex.y + 6, 3, ex.h - 6);
    ctx.fillRect(ex.x, ex.y + 2, ex.w, 4);
    ctx.fillStyle = tint(pal.wallHi, 0.3);
    ctx.fillRect(ex.x - 2, ex.y + 6, 1, ex.h - 6);
    ctx.fillRect(ex.x, ex.y + 2, ex.w, 1);
    const inner = ctx.createLinearGradient(0, ex.y + 6, 0, ex.y + ex.h);
    inner.addColorStop(0, "#fff7d0");
    inner.addColorStop(1, "#ffd27a");
    ctx.fillStyle = inner;
    ctx.globalAlpha = 0.8 + Math.sin(t * 0.07) * 0.1;
    ctx.fillRect(ex.x + 1, ex.y + 6, ex.w - 2, ex.h - 6);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 5; i++) {
      const a = t * 0.04 + i * 1.3;
      const mx = cx + Math.sin(a) * (ex.w / 2 - 4), my = ex.y + ex.h - ((t * 0.5 + i * 11) % (ex.h - 8)) - 2;
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.fillRect(Math.round(mx), Math.round(my), 2, 2);
    }
  }

  // Faint cues that stay visible in the dark: plank outlines, thorn glints, plates and doors.
  function drawDarkHints(ctx, L, t) {
    const pal = CHAPTERS[L.chapter].pal;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const pl of L.planks) {
      for (let i = 0; i < 5; i++) {
        const gone = 1 - Math.min(1, (pl.a ? pl.a[i] : 0) * 2);
        if (gone <= 0) continue;
        const sx = pl.x + i * 4;
        ctx.fillStyle = rgba(pal.accent, 0.3 * gone);
        ctx.fillRect(sx, pl.y, 4, 6);
        ctx.fillStyle = rgba(pal.accent, (0.75 + 0.2 * Math.sin(t * 0.06 + (pl.x + sx) * 0.08)) * gone);
        ctx.fillRect(sx, pl.y, 3, 1);
        ctx.fillStyle = rgba(pal.accent, 0.35 * gone);
        ctx.fillRect(sx, pl.y + 5, 3, 1);
      }
    }
    ctx.fillStyle = rgba(pal.accent, 0.3);
    for (const th of L.thorns) {
      if (th.lit) continue;
      if (Math.sin(t * 0.07 + th.tx * 1.7) > 0.2) {
        ctx.fillStyle = "rgba(255,70,100,0.9)";
        ctx.fillRect(th.cx - 4, th.cy - 7, 1, 1);
        ctx.fillRect(th.cx + 3, th.cy - 9, 1, 1);
      }
    }
    for (const pl of L.plates) glowAt(ctx, pl.x + pl.w / 2, pl.y + 3, 11, PLATE_COLORS[pl.id], 0.32);
    for (const d of L.doorTiles) {
      ctx.fillStyle = rgba(PLATE_COLORS[d.id], L.doorOpen[d.id] ? 0.8 : 0.45);
      ctx.fillRect(d.x + 9, d.y + 9, 2, 2);
    }
    ctx.restore();
  }

  function drawZones(ctx, t) {
    ctx.save();
    for (const f of G.flips) {
      const g = ctx.createRadialGradient(f.x, f.y, f.r * 0.2, f.x, f.y, f.r);
      g.addColorStop(0, "rgba(79,227,193,0.04)");
      g.addColorStop(0.85, "rgba(79,227,193,0.16)");
      g.addColorStop(1, "rgba(79,227,193,0.0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(79,227,193,0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.lineDashOffset = -t * 0.3;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r - 0.5, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 1.3, rr = f.r * (0.2 + 0.7 * ((i * 0.37) % 1));
        const px = f.x + Math.cos(a) * rr * 0.9, span = f.r * 1.4;
        const py = f.y + f.r * 0.8 - (((t * 1.6 + i * 23) % span));
        if ((px - f.x) ** 2 + (py - f.y) ** 2 < f.r * f.r * 0.9) {
          ctx.fillStyle = "rgba(190,255,238,0.75)";
          ctx.fillRect(Math.round(px), Math.round(py), 1, 3);
        }
      }
    }
    for (const w of G.winds) {
      ctx.strokeStyle = "rgba(223,243,255,0.45)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.lineDashOffset = -t * 0.3 * w.dir;
      ctx.beginPath(); ctx.arc(w.x, w.y, w.r - 0.5, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      // streaks drifting the way the wind blows
      for (let i = 0; i < 12; i++) {
        const lane = ((i * 37) % 100) / 100;
        const py = w.y - w.r * 0.8 + lane * w.r * 1.6;
        const half = Math.sqrt(Math.max(0, w.r * w.r - (py - w.y) * (py - w.y)));
        const span = half * 2 || 1;
        const px = w.x - half + ((((t * 1.3 + i * 31) * w.dir) % span) + span) % span;
        ctx.fillStyle = "rgba(235,248,255," + (0.35 + 0.3 * lane) + ")";
        ctx.fillRect(Math.round(px), Math.round(py), 4, 1);
      }
    }
    for (const f of G.phases) {
      ctx.strokeStyle = "rgba(199,139,255,0.5)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.lineDashOffset = t * 0.25;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 6; i++) {
        const a = t * 0.02 + i * (TAU / 6);
        ctx.fillStyle = "rgba(230,200,255,0.8)";
        ctx.fillRect(Math.round(f.x + Math.cos(a) * f.r), Math.round(f.y + Math.sin(a) * f.r), 2, 2);
      }
    }
    drawNewZones(ctx, t);
    ctx.restore();
  }

  // The zones of the newer echoes: calm, pull, slow, and the column of a vine.
  function ring(ctx, z, color, dash, off) {
    ctx.strokeStyle = rgba(color, 0.55);
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.lineDashOffset = off;
    ctx.beginPath(); ctx.arc(z.x, z.y, z.r - 0.5, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    const g = ctx.createRadialGradient(z.x, z.y, z.r * 0.3, z.x, z.y, z.r);
    g.addColorStop(0, rgba(color, 0.02));
    g.addColorStop(1, rgba(color, 0.12));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.fill();
  }

  function drawNewZones(ctx, t) {
    for (const z of G.calms) {
      ring(ctx, z, KINDS.calm.color, [1, 3], t * 0.1);
      // soft dots settling toward the centre
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU, f = 1 - (((t * 0.006) + i * 0.1) % 1);
        ctx.fillStyle = rgba(KINDS.calm.color, 0.5 * f);
        ctx.fillRect(Math.round(z.x + Math.cos(a) * z.r * f), Math.round(z.y + Math.sin(a) * z.r * f), 1, 1);
      }
    }
    for (const z of G.pulls) {
      ring(ctx, z, KINDS.pull.color, [3, 3], t * 0.25);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + t * 0.004, f = 1 - (((t * 0.014) + i * 0.083) % 1);
        ctx.fillStyle = rgba(KINDS.pull.color, 0.35 + 0.5 * (1 - f));
        ctx.fillRect(Math.round(z.x + Math.cos(a) * z.r * f), Math.round(z.y + Math.sin(a) * z.r * f), 2, 1);
      }
    }
    for (const z of G.slows) {
      ring(ctx, z, KINDS.slow.color, [2, 6], t * 0.05);
      for (let i = 0; i < 6; i++) {
        const a = t * 0.006 + (i / 6) * TAU;
        ctx.fillStyle = rgba(KINDS.slow.color, 0.75);
        ctx.fillRect(Math.round(z.x + Math.cos(a) * z.r), Math.round(z.y + Math.sin(a) * z.r), 2, 2);
      }
    }
    for (const z of G.shifts) {
      ring(ctx, z, KINDS.shift.color, [4, 3], t * 0.15);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU - t * 0.01;
        ctx.fillStyle = (i % 2 ? "rgba(255,230,150,0.7)" : "rgba(150,110,255,0.8)");
        ctx.fillRect(Math.round(z.x + Math.cos(a) * z.r), Math.round(z.y + Math.sin(a) * z.r), 2, 2);
      }
    }
    for (const b of G.beams) {
      // a beam of light: a wide soft band, a bright core, and a flare where it ends
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const r of b.rects) {
        ctx.fillStyle = "rgba(244,255,122,0.14)";
        ctx.fillRect(r.x - 2, r.y - 2, r.w + 4, r.h + 4);
        ctx.fillStyle = "rgba(255,255,200,0.55)";
        const horizontal = r.w > r.h;
        if (horizontal) ctx.fillRect(r.x + BEAM_W, r.y + BEAM_W - 1, r.w - 2 * BEAM_W, 2);
        else ctx.fillRect(r.x + BEAM_W - 1, r.y + BEAM_W, 2, r.h - 2 * BEAM_W);
      }
      const end = b.pts[b.pts.length - 1];
      glowAt(ctx, end.x, end.y, 14, "#f4ff7a", 0.35);
      for (let i = 1; i < b.pts.length - 1; i++) glowAt(ctx, b.pts[i].x, b.pts[i].y, 10, "#ffffff", 0.3);
      ctx.restore();
    }
    for (const b of G.branches) {
      // a bough: a bark-coloured board with a lighter top, a knot or two and leaves along the underside
      const x0 = Math.round(b.x), w = Math.round(b.w), y = Math.round(b.y);
      ctx.fillStyle = "#6b4a28";
      ctx.fillRect(x0, y, w, b.h);
      ctx.fillStyle = KINDS.branch.color;
      ctx.fillRect(x0, y, w, 2);
      ctx.fillStyle = "#4a3018";
      for (let x = x0 + 9; x < x0 + w - 3; x += 23) ctx.fillRect(x, y + 3, 2, 2);
      ctx.fillStyle = "#4fd68a";
      for (let x = x0 + 4, n = 0; x < x0 + w - 2; x += 11, n++) {
        const sway = Math.round(Math.sin(t * 0.05 + n) * 1);
        ctx.fillRect(x + sway, y + b.h, 3, 2);
        if (n % 2) ctx.fillRect(x + 1 + sway, y + b.h + 2, 1, 2);
      }
    }
    for (const r of G.ropes) {
      // a rope from the feet of the echo: straight down, or to the player who hangs on it
      const p = G.p, held = p && p.rope && p.rope.echo === r.echo;
      const ex = held ? p.x + p.w / 2 : r.x, ey = held ? p.y + 2 : r.y + r.len;
      ctx.strokeStyle = "rgba(60,40,20,0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = KINDS.swing.color;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.setLineDash([]);
      if (!held) { ctx.fillStyle = KINDS.swing.color; ctx.fillRect(Math.round(ex) - 2, Math.round(ey) - 1, 4, 3); }
    }
    for (const v of G.vines) {
      // a climbing stem with leaves along it, growing from the feet of the echo
      const h = v.base - v.top;
      if (h < 3) continue;
      ctx.fillStyle = rgba("#2f8f5a", 0.95);
      ctx.fillRect(Math.round(v.x) - 1, Math.round(v.top), 2, Math.round(h));
      ctx.fillStyle = KINDS.vine.color;
      for (let y = v.base - 6, n = 0; y > v.top; y -= 9, n++) {
        const side = n % 2 ? 1 : -1, sway = Math.round(Math.sin(t * 0.04 + n) * 1);
        ctx.fillRect(Math.round(v.x) + (side > 0 ? 1 : -4) + sway, Math.round(y), 3, 2);
        ctx.fillRect(Math.round(v.x) + (side > 0 ? 3 : -5) + sway, Math.round(y) - 1, 2, 1);
      }
      ctx.fillStyle = "#d9ffe6";
      ctx.fillRect(Math.round(v.x) - 1, Math.round(v.top) - 1, 2, 2);
    }
  }

  // Gold blocks and dark blocks. Each is drawn in 4 pixel cells like the crystal, so the edge of a shift ring cuts them cleanly.
  function drawShiftBlocks(ctx, L, t) {
    const draw = (list, dark) => {
      for (const c of list) {
        for (let cy = 0; cy < 5; cy++) {
          for (let cx = 0; cx < 5; cx++) {
            const cell = { x: c.x + cx * 4, y: c.y + cy * 4, w: 4, h: 4 };
            const solid = shiftedCell(cell) === dark;
            const v = hash(c.x / 20 * 5 + cx, c.y / 20 * 3 + cy);
            if (solid) {
              ctx.fillStyle = dark ? (v > 0.5 ? "#3a2a6e" : "#2d2058") : (v > 0.5 ? "#d9bf78" : "#c8ad62");
              ctx.fillRect(cell.x, cell.y, 4, 4);
              if (cy === 0) { ctx.fillStyle = dark ? "#8b5cff" : "#fff0b8"; ctx.fillRect(cell.x, cell.y, 4, 1); }
            } else {
              // where it is not, a faint outline says where it is, or would be
              ctx.fillStyle = dark ? "rgba(139,92,255,0.12)" : "rgba(255,225,140,0.1)";
              if (cx === 0 || cx === 4 || cy === 0 || cy === 4) ctx.fillRect(cell.x, cell.y, 4, 4);
            }
          }
        }
      }
    };
    draw(L.shiftL, false);
    draw(L.shiftD, true);
  }

  // A light emitter in the wall: a small turret with a bright mouth where the beam leaves.
  function drawEmitter(ctx, em, t) {
    ctx.fillStyle = "#232834";
    ctx.fillRect(em.x - 8, em.y - 8, 16, 16);
    ctx.fillStyle = "#4a5266";
    ctx.fillRect(em.x - 8, em.y - 8, 16, 1);
    ctx.fillStyle = "#11141c";
    ctx.fillRect(em.x - 6, em.y - 6, 12, 12);
    const pulse = 0.6 + 0.4 * Math.sin(t * 0.15);
    ctx.fillStyle = "rgba(255,247,170," + pulse + ")";
    ctx.fillRect(em.x - 2 + em.dx * 5, em.y - 2 + em.dy * 5, 4, 4);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowAt(ctx, em.x + em.dx * 8, em.y + em.dy * 8, 14, "#f4ff7a", 0.3);
    ctx.restore();
  }

  // A wind vent: a small grille with chevrons that point the way it blows.
  function drawVent(ctx, v, t) {
    ctx.fillStyle = "#222733";
    ctx.fillRect(v.x - 7, v.y - 5, 14, 10);
    ctx.fillStyle = "#4a5266";
    ctx.fillRect(v.x - 7, v.y - 5, 14, 1);
    ctx.fillStyle = "#11141c";
    for (let i = 0; i < 3; i++) ctx.fillRect(v.x - 5, v.y - 3 + i * 3, 10, 1);
    ctx.fillStyle = "rgba(235,248,255," + (0.5 + 0.3 * Math.sin(t * 0.1)) + ")";
    const d = v.dir;
    for (let i = 0; i < 2; i++) {
      const ax = v.x + d * (9 + i * 5 + ((t * 0.3) % 5));
      ctx.fillRect(Math.round(ax - d), v.y - 3, 1, 6);
      ctx.fillRect(Math.round(ax), v.y - 2, 1, 4);
      ctx.fillRect(Math.round(ax + d), v.y - 1, 1, 2);
    }
  }

  // A column of rising bubbles over a grille in the floor. A calm ring over its base quiets it.
  function drawUpdraft(ctx, d, t) {
    const base = d.y + d.h, still = calmedAt(d.x + d.w / 2, base - 10);
    const k = still ? 0.3 : 1;
    ctx.save();
    const g = ctx.createLinearGradient(0, d.y, 0, base);
    g.addColorStop(0, "rgba(190,255,250,0)");
    g.addColorStop(1, "rgba(190,255,250," + 0.22 * k + ")");
    ctx.fillStyle = g;
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.strokeStyle = "rgba(225,255,252," + 0.6 * k + ")";
    ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const lane = (i * 7) % 9, bx = d.x + 5 + lane * 3.7 + Math.sin(t * 0.07 + i * 1.7) * 2;
      const span = d.h + 20, by = base - ((t * (0.9 + (i % 3) * 0.35) + i * 29) % span);
      if (by < d.y - 4) continue;
      const fade = Math.max(0, Math.min(1, (by - d.y) / 30));
      ctx.globalAlpha = fade * k;
      const r = 1 + (i % 3);
      ctx.beginPath(); ctx.arc(Math.round(bx), Math.round(by), r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#1c2a30";
    ctx.fillRect(d.x + 8, base - 4, d.w - 16, 4);
    ctx.fillStyle = "#4c6a72";
    ctx.fillRect(d.x + 8, base - 4, d.w - 16, 1);
    ctx.fillStyle = "#0a1418";
    for (let i = 0; i < 3; i++) ctx.fillRect(d.x + 11 + i * 6, base - 3, 3, 2);
    ctx.restore();
  }

  // A cargo platform on a track. It hangs from two short chains and its track is drawn faintly so you can see where it goes. Planks and iron bands,
  // so it stands out from the stone around it.
  function drawMover(ctx, m, t, L) {
    const pal = CHAPTERS[L.chapter].pal;
    ctx.save();
    ctx.strokeStyle = rgba(pal.wallHi, 0.18);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(m.x0 + m.w / 2, m.y0 + 4); ctx.lineTo(m.x1 + m.w / 2, m.y1 + 4); ctx.stroke();
    ctx.setLineDash([]);
    const x = Math.round(m.x), y = Math.round(m.y);
    ctx.fillStyle = "#9aa4b5";
    for (const cx of [x + 5, x + m.w - 6]) for (let k = 1; k <= 3; k++) { ctx.fillRect(cx, y - k * 4, 1, 2); ctx.fillRect(cx - 1, y - k * 4 + 1, 3, 1); }
    ctx.fillStyle = "#4a3320";
    ctx.fillRect(x, y + 3, m.w, m.h - 3);
    ctx.fillStyle = "#8a6334";
    ctx.fillRect(x, y, m.w, 4);
    ctx.fillStyle = "#c79a5c";
    ctx.fillRect(x, y, m.w, 1);
    ctx.fillStyle = "#2f2014";
    for (let px = x + 10; px < x + m.w - 2; px += 10) ctx.fillRect(px, y + 1, 1, m.h - 1);
    ctx.fillStyle = "#aab4c6";
    ctx.fillRect(x, y + 2, 3, m.h - 2);
    ctx.fillRect(x + m.w - 3, y + 2, 3, m.h - 2);
    ctx.fillStyle = "#e3e9f4";
    ctx.fillRect(x, y + 2, 3, 1);
    ctx.fillRect(x + m.w - 3, y + 2, 3, 1);
    ctx.restore();
  }

  // A mushroom with a spotted cap that squashes when you land on it.
  function drawMushroom(ctx, m, t) {
    const cx = m.x + TILE / 2, base = m.ty * TILE + TILE;
    const sq = m.bounceT > 0 ? Math.sin((m.bounceT / 14) * Math.PI) : 0;
    const still = m.silenced;
    ctx.save();
    ctx.fillStyle = still ? "#8d8a86" : "#e8dcc4";
    ctx.fillRect(cx - 2, m.y + 6, 4, base - m.y - 6);
    ctx.fillStyle = still ? "#6e6b68" : "#c9bb9a";
    ctx.fillRect(cx + 1, m.y + 6, 1, base - m.y - 6);
    const capH = 8 - Math.round(sq * 3), capW = 18 + Math.round(sq * 3);
    ctx.fillStyle = still ? "#7c6a72" : "#d6455d";
    ctx.beginPath(); ctx.ellipse(cx, m.y + 8, capW / 2, capH, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = still ? "#9a8a92" : "#f26b80";
    ctx.beginPath(); ctx.ellipse(cx - 2, m.y + 7, capW / 2 - 3, capH - 3, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = still ? "#c9c1c5" : "#fff1e6";
    ctx.fillRect(cx - 5, m.y + 8 - Math.round(capH * 0.6), 2, 2);
    ctx.fillRect(cx + 2, m.y + 8 - Math.round(capH * 0.45), 2, 2);
    ctx.fillRect(cx - 1, m.y + 8 - Math.round(capH * 0.85), 1, 1);
    ctx.restore();
  }

  // A ledge of roots. It shakes while it holds you and gives way; where it was, a faint outline waits for it to grow back.
  function drawRoot(ctx, r, t) {
    const grp = r.grp;
    ctx.save();
    if (r.goneT > 0) {
      const back = r.goneT < 30 ? (30 - r.goneT) / 30 : 0;
      ctx.fillStyle = "rgba(160,120,70," + (0.12 + 0.3 * back) + ")";
      ctx.fillRect(r.x, r.y, TILE, 4);
      ctx.restore();
      return;
    }
    const shake = grp.standT > 6 ? Math.round(Math.sin(t * 1.9 + r.tx) * Math.min(1.5, (grp.standT - 6) / 12)) : 0;
    const x = r.x + shake, y = r.y;
    ctx.fillStyle = "#4a3320";
    ctx.fillRect(x, y + 1, TILE, 5);
    ctx.fillStyle = "#6e4e2c";
    ctx.fillRect(x, y, TILE, 3);
    ctx.fillStyle = "#9a7444";
    ctx.fillRect(x, y, TILE, 1);
    ctx.fillStyle = "#2f2014";
    ctx.fillRect(x + 3 + (r.tx % 3), y + 3, 5, 1);
    ctx.fillRect(x + 12, y + 4, 4, 1);
    ctx.fillStyle = "#3f6b3a";
    if (hash(r.tx, r.ty) > 0.4) ctx.fillRect(x + 5, y - 1, 3, 1);
    ctx.fillStyle = "#4a3320";
    ctx.fillRect(x + 4, y + 6, 1, 3 + (r.tx % 3));
    ctx.fillRect(x + 13, y + 6, 1, 2 + (r.ty % 3));
    ctx.restore();
  }

  // A door that opens and shuts on a clock: T starts shut (amber), U starts open (blue). It flickers just before it changes.
  function drawTimed(ctx, d, t) {
    const shut = doorShut(d), cyc = d.grp.clk % TIMED_P;
    const turn = d.kind === "T" ? TIMED_P - ((G.L && G.L.clockOpen) || TIMED_P / 2) : TIMED_P / 2;
    const left = cyc < turn ? turn - cyc : TIMED_P - cyc;
    const warn = left < 28 && Math.floor(left / 4) % 2 === 0;
    const col = d.kind === "T" ? "#ffb347" : "#6fd0ff";
    ctx.save();
    const on = shut !== warn; // flickers to its next state just before the change
    // Built like the plate doors (dark iron rails, iron bars) so it shares their look; its colour sits on the rail edge
    // and a band across the bars. Rails only on the outer sides, so a wide block of clock door reads as one door.
    const at = (G.L && G.L.timedAt) || {}, same = (dx) => { const q = at[d.ty * COLS + d.tx + dx]; return q && q.kind === d.kind; };
    const edgeL = !same(-1), edgeR = !same(1);
    ctx.fillStyle = "#1a1d26";
    if (edgeL) ctx.fillRect(d.x, d.y, 3, TILE);
    if (edgeR) ctx.fillRect(d.x + 17, d.y, 3, TILE);
    ctx.fillStyle = col;
    ctx.globalAlpha = on ? 0.8 : 0.35;
    if (edgeL) ctx.fillRect(d.x, d.y, 1, TILE);
    if (edgeR) ctx.fillRect(d.x + 19, d.y, 1, TILE);
    ctx.globalAlpha = 1;
    if (on) {
      const x0 = edgeL ? d.x + 4 : d.x, x1 = edgeR ? d.x + 16 : d.x + TILE;
      for (let bx = edgeL ? 4 : 0; bx < (edgeR ? 16 : TILE); bx += 5) {
        ctx.fillStyle = "#4a5160"; ctx.fillRect(d.x + bx, d.y, 3, TILE);
        ctx.fillStyle = "#7c8598"; ctx.fillRect(d.x + bx, d.y, 1, TILE);
      }
      ctx.fillStyle = tint(col, -0.1);
      ctx.fillRect(x0, d.y + 9, x1 - x0, 2);
      ctx.globalCompositeOperation = "lighter";
      glowAt(ctx, d.x + 10, d.y + 10, 14, col, 0.08);
    }
    ctx.restore();
  }

  // A blade turning about a hub. It glows at the tips so it can be seen in the dark.
  function drawBlade(ctx, b, t) {
    const a = bladeAngle(b), ca = Math.cos(a), sa = Math.sin(a);
    ctx.save();
    ctx.lineCap = "butt";
    ctx.strokeStyle = "rgba(20,24,34,0.9)";
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(b.x - ca * b.len, b.y - sa * b.len); ctx.lineTo(b.x + ca * b.len, b.y + sa * b.len); ctx.stroke();
    ctx.strokeStyle = "#aab4c6";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(b.x - ca * b.len, b.y - sa * b.len); ctx.lineTo(b.x + ca * b.len, b.y + sa * b.len); ctx.stroke();
    ctx.strokeStyle = "#eef3ff";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(b.x - ca * b.len, b.y - sa * b.len); ctx.lineTo(b.x + ca * b.len, b.y + sa * b.len); ctx.stroke();
    ctx.fillStyle = "#ff5d7a";
    for (const s of [-1, 1]) {
      const ex = b.x + ca * b.len * s, ey = b.y + sa * b.len * s;
      ctx.fillRect(Math.round(ex) - 2, Math.round(ey) - 2, 4, 4);
    }
    ctx.fillStyle = "#2b3040";
    ctx.beginPath(); ctx.arc(b.x, b.y, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = "#7d889e";
    ctx.beginPath(); ctx.arc(b.x, b.y, 2, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    for (const s of [-1, 1]) glowAt(ctx, b.x + ca * b.len * s, b.y + sa * b.len * s, 12, "#ff5d7a", 0.28);
    ctx.restore();
  }

  // A small rune plate under the spawn point. Echoes fade in here at the start of every attempt.
  function drawPedestal(ctx, L, t) {
    const pal = CHAPTERS[L.chapter].pal, ped = L.ped, sp = L.spawn;
    const cx = Math.round(sp.x + PW / 2), fy = ped.y;
    // Echo keys can be "shade2", so ask each echo for its kind.
    const kinds = Object.values(G.echoes).map((e) => e.kind);
    // a plain gray slab
    ctx.fillStyle = "#4b515e";
    ctx.fillRect(ped.x, ped.y, ped.w, ped.h);
    ctx.fillStyle = "#8a92a3";
    ctx.fillRect(ped.x, ped.y, ped.w, 2);
    ctx.fillStyle = "#b4bccb";
    ctx.fillRect(ped.x, ped.y, ped.w, 1);
    ctx.fillStyle = "#363b46";
    ctx.fillRect(ped.x, ped.y + ped.h - 1, ped.w, 1);
    ctx.fillStyle = "#6c7384";
    ctx.fillRect(ped.x, ped.y + 2, 1, ped.h - 3);
    const color = kinds.length ? KINDS[kinds[Math.floor(t / 70) % kinds.length]].color : pal.accent;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (kinds.length && G.t < 22) {
      const a = 1 - G.t / 22;
      ctx.fillStyle = rgba(color, 0.35 * a);
      ctx.fillRect(cx - 5, fy - 26 * (1 - a * 0.4), 10, 26 * (1 - a * 0.4));
    }
    ctx.restore();
  }

  function drawEcho(ctx, e, t) {
    const k = KINDS[e.kind];
    const look = actorLook(e.kind);
    const rec = G.rec;
    const emerge = Math.min(1, G.t / 14);
    if (e.kind === "tide") {
      // a faint dotted line along the path it shuttles back and forth on
      ctx.fillStyle = rgba(k.color, 0.3);
      for (let i = 0; i < e.trace.length; i += 4) {
        const s = e.trace[i];
        ctx.fillRect(Math.round(s.x + PW / 2), Math.round(s.y + (s.g < 0 ? 0 : PH)), 1, 1);
      }
    }
    if (e.kind === "spring" && !e.moving) {
      const b = e.bounceT > 0 ? (14 - e.bounceT) : 0;
      ctx.save();
      ctx.strokeStyle = rgba(k.color, e.bounceT > 0 ? 0.8 * (e.bounceT / 14) : 0.0);
      ctx.beginPath(); ctx.ellipse(e.x + PW / 2, e.y + (e.g < 0 ? PH : 0), 8 + b, 2 + b * 0.3, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (e.moving) {
      for (let n = 4; n >= 1; n--) {
        const idx = Math.max(0, e.i - n * 3);
        const s = e.trace[idx];
        drawActor(ctx, s.x, s.y, Object.assign({ face: s.f, st: s.s, g: s.g, t, sq: 0, vx: 0, alpha: 0.12 * (5 - n) / 4 }, look));
      }
    } else {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.08);
      ctx.save();
      ctx.strokeStyle = rgba(k.color, 0.35 + pulse * 0.3);
      ctx.lineWidth = 1;
      const fy = e.g < 0 ? e.y : e.y + PH;
      ctx.beginPath(); ctx.ellipse(e.x + PW / 2, fy, 9 + pulse * 2, 3, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    drawActor(ctx, e.x, e.y, Object.assign({ face: e.face, st: e.st, g: e.g, t, sq: 0, vx: e.dx * 60, alpha: 0.85 * emerge, eyesClosed: false }, look));
    if (e.silenced && !e.moving) {
      // a small grey cross: a calm echo has silenced this one
      ctx.fillStyle = "rgba(200,205,230,0.8)";
      const cx = Math.round(e.x + PW / 2), cy = Math.round(e.y - 6);
      ctx.fillRect(cx - 2, cy - 2, 1, 1); ctx.fillRect(cx + 2, cy - 2, 1, 1);
      ctx.fillRect(cx - 1, cy - 1, 1, 1); ctx.fillRect(cx + 1, cy - 1, 1, 1);
      ctx.fillRect(cx, cy, 1, 1);
      ctx.fillRect(cx - 1, cy + 1, 1, 1); ctx.fillRect(cx + 1, cy + 1, 1, 1);
      ctx.fillRect(cx - 2, cy + 2, 1, 1); ctx.fillRect(cx + 2, cy + 2, 1, 1);
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowAt(ctx, e.x + PW / 2, e.y + (e.g < 0 ? PH + 2 : -3), 16, k.color, 0.28);
    ctx.restore();
    if (e.kind === "reflector") drawMirrorSlash(ctx, e.x + PW / 2, e.y + PH / 2, e.face >= 0, e.moving ? 0.5 : 1);
    if (e.kind === "portal" && portalOn(e)) {
      const on = portalOn(portalPartner(e)), pulse = 0.5 + 0.5 * Math.sin(t * 0.12);
      ctx.save();
      ctx.strokeStyle = rgba(k.color, on ? 0.6 + 0.3 * pulse : 0.3);
      ctx.lineWidth = on ? 2 : 1;
      if (!on) ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.ellipse(e.x + PW / 2, e.y + PH / 2, 9, 12, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (G.L.dupKinds.has(e.kind) && G.L.slotKeys.indexOf(e.key) >= 0) {
      // several echoes of one kind: number them like the slots in the bar
      Font.draw(ctx, String(G.L.slotKeys.indexOf(e.key) + 1), e.x + PW / 2, e.y - 24, { scale: 1, color: k.color, align: "center", shadow: null });
    }
    if (G.L.swap && G.L.slotKeys[G.sel] === e.key && !(rec && rec.key === e.key)) {
      Font.draw(ctx, touchOn() ? "SWAP" : keyName(Input.bind.swap[0]), e.x + PW / 2, e.y - 17, { scale: 1, color: k.color, align: "center", alpha: 0.7 + 0.3 * Math.sin(t * 0.1) });
    }
  }

  // While recording, a dashed ring shows how far the echo's power will reach where you stop.
  function drawRecPreview(ctx, t) {
    const p = G.p, k = KINDS[G.rec.kind];
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2, d = p.face >= 0 ? 1 : -1;
    if (G.rec.kind === "beam") {
      ctx.save();
      ctx.strokeStyle = rgba(k.color, 0.35 + 0.1 * Math.sin(t * 0.2));
      ctx.setLineDash([3, 4]);
      ctx.lineDashOffset = -t * 0.5 * d;
      ctx.beginPath(); ctx.moveTo(cx + d * 8, cy); ctx.lineTo(cx + d * 140, cy); ctx.stroke();
      ctx.restore();
    } else if (G.rec.kind === "reflector") {
      drawMirrorSlash(ctx, cx, cy, d >= 0, 0.5);
    } else if (G.rec.kind === "branch" || G.rec.kind === "swing") {
      // where the bough or the rope will be
      const fy = p.y + p.h;
      ctx.save();
      ctx.strokeStyle = rgba(k.color, 0.35 + 0.1 * Math.sin(t * 0.2));
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      if (G.rec.kind === "branch") { ctx.moveTo(cx, fy + 2); ctx.lineTo(cx + d * BRANCH_L, fy + 2); } else { ctx.moveTo(cx, fy); ctx.lineTo(cx, fy + ROPE_L); }
      ctx.stroke();
      ctx.restore();
    }
  }

  // The mirror of a reflector: a slash when it faces right, a backslash when it faces left.
  function drawMirrorSlash(ctx, cx, cy, slash, a) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.strokeStyle = "#e8f3ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (slash) { ctx.moveTo(cx - 8, cy + 8); ctx.lineTo(cx + 8, cy - 8); } else { ctx.moveTo(cx - 8, cy - 8); ctx.lineTo(cx + 8, cy + 8); }
    ctx.stroke();
    ctx.strokeStyle = "rgba(160,215,255,0.6)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (slash) { ctx.moveTo(cx - 7, cy + 9); ctx.lineTo(cx + 9, cy - 7); } else { ctx.moveTo(cx - 9, cy - 7); ctx.lineTo(cx + 7, cy + 9); }
    ctx.stroke();
    ctx.restore();
  }

  function drawRecRing(ctx, t) {
    const r = { glow: GLOW_R, phase: PHASE_R, flip: FLIP_R, gust: GUST_R, calm: CALM_R, pull: PULL_R, slow: SLOW_R, shift: SHIFT_R }[G.rec.kind];
    if (!r) return;
    const p = G.p, k = KINDS[G.rec.kind];
    const cx = p.x + PW / 2, cy = p.y + PH / 2;
    ctx.save();
    ctx.strokeStyle = rgba(k.color, 0.4 + 0.12 * Math.sin(t * 0.12));
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.lineDashOffset = -t * 0.2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    if (G.rec.kind === "gust") {
      const d = p.face >= 0 ? 1 : -1;
      ctx.fillStyle = rgba(k.color, 0.55);
      for (let i = 0; i < 3; i++) {
        // a chevron whose point leads: tall at the back, a single pixel at the front
        const ax = cx + d * (14 + i * 9 + ((t * 0.5) % 9)), ay = cy - 2;
        ctx.fillRect(Math.round(ax - 2 * d), Math.round(ay), 1, 5);
        ctx.fillRect(Math.round(ax - d), Math.round(ay + 1), 1, 3);
        ctx.fillRect(Math.round(ax), Math.round(ay + 2), 1, 1);
      }
    }
    ctx.restore();
  }

  function drawPlayer(ctx, t) {
    const p = G.p;
    if (G.dead) return;
    if (G.rec) { drawRecRing(ctx, t); drawRecPreview(ctx, t); }
    let look = Object.assign({}, PLAYER_LOOK);
    if (G.rec) {
      const k = KINDS[G.rec.kind];
      look.flame = k.color;
      look.core = "#ffffff";
      if (Math.floor(t / 20) % 2 === 0) look.eye = k.color;
    }
    let a = 1;
    if (G.won) a = Math.max(0, 1 - G.winT / 40);
    if (G.rec) {
      const tr = G.rec.trace, ghost = actorLook(G.rec.kind);
      for (let n = 4; n >= 1; n--) {
        const s = tr[tr.length - 1 - n * 3];
        if (s) drawActor(ctx, s.x, s.y, Object.assign({ face: s.f, st: s.s, g: s.g, t, sq: 0, vx: 0, alpha: 0.1 * (5 - n) / 4 }, ghost));
      }
    }
    if (G.rec && G.rec.kind === "mirror") {
      // where the puppet will stand: the other side of the room, moving the other way
      drawActor(ctx, W - PW - p.x, p.y, Object.assign({ face: -p.face, st: playerState(p), g: p.g, t, sq: 0, vx: -p.vx, alpha: 0.35 }, actorLook("mirror")));
    }
    const k = p.h < PH ? p.h / PH : 0;
    drawActor(ctx, p.x + p.w / 2 - PW / 2, p.g > 0 ? p.y + p.h - PH : p.y, Object.assign({ face: p.face, st: playerState(p), g: p.g, t, sq: p.sq, vx: p.vx, alpha: a, k }, look));
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glowAt(ctx, p.x + PW / 2, p.y + (p.g < 0 ? PH + 2 : -3), 22, look.flame, 0.22 * a);
    ctx.restore();
  }

  function drawParticles(ctx) {
    for (const p of G.particles) {
      const a = Math.max(0, Math.min(1, p.life / p.max));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawDarkness(ctx, L, t) {
    const d = darkCtx;
    d.globalCompositeOperation = "source-over";
    d.clearRect(0, 0, W, H);
    d.fillStyle = "rgba(3,4,12,0.9)";
    d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = "destination-out";
    // Solid ground and walls sit in a lighter dark (about 80% instead of 90%), so they can be told from the empty air.
    d.fillStyle = "rgba(0,0,0,0.111)";
    for (const w of L.walls) d.fillRect(w.x, w.y, w.w, w.h);
    for (const o of L.oneways) d.fillRect(o.x, o.y, o.w, o.h);
    const holes = L.exit ? G.lights.concat([{ x: L.exit.x + L.exit.w / 2, y: L.exit.y + L.exit.h / 2, r: 54 }]) : G.lights;
    for (const l of holes) {
      const fl = 1 + Math.sin(t * 0.11 + l.x) * 0.015;
      const r = l.r * fl;
      const g = d.createRadialGradient(l.x, l.y, r * 0.15, l.x, l.y, r);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(0.7, "rgba(0,0,0,0.85)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      d.fillStyle = g;
      d.fillRect(l.x - r, l.y - r, r * 2, r * 2);
    }
    // A lantern you have not found shows through the dark a little, so it can be spotted.
    for (const ln of L.lanterns) {
      if (ln.got) continue;
      const g = d.createRadialGradient(ln.x, ln.y, 0, ln.x, ln.y, 26);
      g.addColorStop(0, "rgba(0,0,0,0.27)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      d.fillStyle = g;
      d.fillRect(ln.x - 26, ln.y - 26, 52, 52);
    }
    d.globalCompositeOperation = "source-over";
    ctx.drawImage(darkCanvas, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of G.lights) glowAt(ctx, l.x, l.y, l.r * 0.9, "#ffcf7a", 0.1);
    ctx.restore();
  }

  // ------------------------------------------------------------ world
  function world(screen, T) {
    const L = G.L;
    if (!L.bg) bake(L);
    fitRoom();
    // A big room is drawn at its own size, then scaled down onto the screen.
    const big = W !== SCREEN_W || H !== SCREEN_H || cam.k > 0;
    const ctx = big ? roomCtx : screen;
    const t = T;
    const pal = CHAPTERS[L.chapter].pal;
    ctx.save();
    if (G.shake > 0 && Settings.shake) ctx.translate(Math.round((Math.random() - 0.5) * G.shake), Math.round((Math.random() - 0.5) * G.shake));
    ctx.drawImage(L.bg, 0, 0);
    if (CHAPTERS[L.chapter].theme === "beacon") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const a = t * 0.012;
      ctx.fillStyle = "rgba(255,240,180,0.045)";
      ctx.beginPath();
      ctx.moveTo(560, 50);
      ctx.lineTo(560 + Math.cos(a) * 700 - Math.sin(a) * 60, 50 + Math.sin(a) * 700 + Math.cos(a) * 60);
      ctx.lineTo(560 + Math.cos(a) * 700 + Math.sin(a) * 60, 50 + Math.sin(a) * 700 - Math.cos(a) * 60);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const bubbles = ["tideworks", "shallows", "garden", "trench"].includes(CHAPTERS[L.chapter].theme);
    for (const m of L.motes) {
      let x, y;
      if (bubbles) {
        x = m.x + Math.sin(t * 0.03 * m.s + m.ph) * 4;
        y = ((m.y - t * 0.35 * m.s) % H + H) % H;
      } else {
        x = (m.x + Math.sin(t * 0.01 * m.s + m.ph) * 14 + t * 0.05 * m.s) % W;
        y = (m.y + Math.cos(t * 0.008 * m.s + m.ph) * 8 + H) % H;
      }
      ctx.fillStyle = rgba(pal.accent, 0.12 + 0.12 * Math.sin(t * 0.03 + m.ph));
      ctx.fillRect(Math.round(x), Math.round(y), bubbles && m.s > 0.7 ? 2 : 1, bubbles && m.s > 0.7 ? 2 : 1);
    }
    ctx.drawImage(L.tiles, 0, 0);
    drawPedestal(ctx, L, t);
    for (const pl of L.plates) drawPlate(ctx, pl, t);
    drawCrystals(ctx, L, t);
    drawShiftBlocks(ctx, L, t);
    drawPlanks(ctx, L, t);
    drawThorns(ctx, L, t);
    const lampOn = (l) => !l.switchId || !!L.doorOpen[l.switchId];
    for (const lamp of L.lamps) drawLamp(ctx, lamp, t, L.dark, lampOn(lamp));
    drawExit(ctx, L, t);
    for (const v of L.vents) drawVent(ctx, v, t);
    for (const em of L.emitters) drawEmitter(ctx, em, t);
    const runs = getRuns(L);
    for (const r of runs.doorRuns) drawDoorRun(ctx, r, L);
    for (const r of runs.gateRuns) drawGateRun(ctx, r);
    for (const d of L.updrafts) drawUpdraft(ctx, d, t);
    for (const r of L.roots) drawRoot(ctx, r, t);
    for (const m of L.mushrooms) drawMushroom(ctx, m, t);
    for (const m of L.movers) drawMover(ctx, m, t, L);
    for (const ln of L.lanterns) drawLantern(ctx, ln, t);
    if (L.dark) {
      drawDarkness(ctx, L, t);
      drawDarkHints(ctx, L, t);
    } else {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const l of L.lamps) if (lampOn(l)) glowAt(ctx, l.x, l.y, 46, "#ffb860", 0.16);
      ctx.restore();
    }
    // Hazards that shine by themselves are drawn over the darkness.
    for (const d of L.timed) drawTimed(ctx, d, t);
    for (const b of L.blades) drawBlade(ctx, b, t);
    drawZones(ctx, t);
    for (const k in G.echoes) drawEcho(ctx, G.echoes[k], t);
    drawPlayer(ctx, t);
    drawParticles(ctx);
    ctx.restore();
    if (big) {
      screen.save();
      screen.imageSmoothingEnabled = cam.k === 0;
      if (cam.k > 0) screen.drawImage(roomCanvas, cam.sx, cam.sy, cam.sw, cam.sh, 0, 0, SCREEN_W, SCREEN_H);
      else screen.drawImage(roomCanvas, 0, 0, SCREEN_W, SCREEN_H);
      screen.restore();
    }
    screen.drawImage(vignette, 0, 0);
  }

  // ------------------------------------------------------------ solution map
  // The level with every echo of the scripted solution placed where it ends up, numbered in the order it is recorded.
  // rows: [number, kind, x, y, face, gravity, flag, path] from SOLMAP; flag 1 is a fork twin, 0 a tide with its path.
  function solutionMap(screen, rows, T) {
    const saveEch = G.echoes, saveDead = G.dead, saveRec = G.rec;
    const fake = {};
    const used = {};
    rows.forEach((r, i) => {
      if (r[6] & 2) return; // an earlier recording that was replaced is only marked, not placed
      const kind = r[1];
      used[kind] = (used[kind] || 0) + 1;
      const key = kind === "portal" ? (used[kind] === 1 ? "portal" : "portal" + used[kind]) : "m" + i;
      const e = makeEcho("shade", [{ x: r[2], y: r[3], f: r[4], s: 0, g: r[5] }], key);
      e.kind = kind; e.moving = false; e.restT = 999; e.clk = 1e9;
      fake[key] = e;
    });
    G.echoes = fake; G.dead = true; G.rec = null;
    computeFields();
    const saveK = cam.k;
    cam.k = 0;
    world(screen, T);
    cam.k = saveK;
    G.echoes = saveEch; G.dead = saveDead; G.rec = saveRec;
    computeFields();
    const L = G.L, s = SCREEN_W / W;
    screen.save();
    screen.textBaseline = "alphabetic";
    rows.forEach((r) => {
      const k = KINDS[r[1]], path = r[8], old = r[6] & 2;
      if (path && path.length > 1) {
        screen.strokeStyle = rgba(k.color, 0.7);
        screen.lineWidth = 1;
        screen.setLineDash([3, 3]);
        screen.beginPath();
        path.forEach((q, j) => { const px = (q[0] + PW / 2) * s, py = (q[1] + (r[5] < 0 ? 0 : PH)) * s; if (j) screen.lineTo(px, py); else screen.moveTo(px, py); });
        screen.stroke();
        screen.setLineDash([]);
      }
      const up = r[5] >= 0;
      const bx = Math.round((r[2] + PW / 2) * s), by = Math.round((up ? r[3] - 12 : r[3] + PH + 12) * s + (up ? -4 : 4));
      if (old) {
        // replaced by a later recording of the same slot: a faded marker where its echo stood
        const fx = Math.round((r[2] + PW / 2) * s), fy = Math.round((r[3] + (up ? PH : 0)) * s);
        screen.strokeStyle = rgba(k.color, 0.6);
        screen.lineWidth = 1;
        screen.setLineDash([2, 2]);
        screen.beginPath(); screen.ellipse(fx, fy, 8, 3, 0, 0, TAU); screen.stroke();
        screen.setLineDash([]);
        screen.globalAlpha = 0.55;
      }
      screen.fillStyle = "rgba(5,6,14,0.85)";
      screen.beginPath(); screen.arc(bx, by, 7, 0, TAU); screen.fill();
      screen.strokeStyle = k.color;
      screen.lineWidth = 1.5;
      if (old) screen.setLineDash([2, 2]);
      screen.beginPath(); screen.arc(bx, by, 7, 0, TAU); screen.stroke();
      screen.setLineDash([]);
      const txt = String(r[0]);
      Font.draw(screen, txt, bx - Math.floor(Font.width(txt, 1) / 2), by - 3, { scale: 1, color: "#ffffff", shadow: null });
      screen.globalAlpha = 1;
    });
    screen.restore();
    // a legend along the bottom: number and kind, in the kind's colour
    const items = rows.filter((r) => !(r[6] & 1)).map((r) => ({ t: r[0] + " " + KINDS[r[1]].name + (r[6] & 2 && r[7] ? " (REDONE AS " + r[7] + ")" : ""), c: KINDS[r[1]].color }));
    const lines = [];
    let cur = [], w = 0;
    for (const it of items) {
      const iw = Font.width(it.t, 1) + 12;
      if (w + iw > SCREEN_W - 16 && cur.length) { lines.push(cur); cur = []; w = 0; }
      cur.push(it); w += iw;
    }
    if (cur.length) lines.push(cur);
    const bh = lines.length * 10 + 16;
    screen.fillStyle = "rgba(5,6,14,0.8)";
    screen.fillRect(0, SCREEN_H - bh, SCREEN_W, bh);
    lines.forEach((ln, li) => {
      let x = 8;
      for (const it of ln) { Font.draw(screen, it.t, x, SCREEN_H - bh + 12 + li * 10, { scale: 1, color: it.c, shadow: null }); x += Font.width(it.t, 1) + 12; }
    });
    Font.draw(screen, "SOLUTION: ECHOES IN THE ORDER YOU RECORD THEM", 8, SCREEN_H - bh + 2, { scale: 1, color: "rgba(255,233,168,0.8)", shadow: null });
  }

  // ------------------------------------------------------------ HUD
  function slotIcon(ctx, x, y, kind, t, on) {
    const k = KINDS[kind];
    const pat = EMBLEMS[kind];
    ctx.fillStyle = on ? k.color : rgba(k.color, 0.45);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (pat[r][c] === "#") ctx.fillRect(x - 5 + c * 2, y - 5 + r * 2, 2, 2);
  }

  function drawLanternIcon(ctx, x, y, got) {
    x = Math.round(x); y = Math.round(y);
    const iron = got ? "#1b1e27" : "rgba(160,168,185,0.35)";
    ctx.fillStyle = iron;
    ctx.fillRect(x - 1, y - 6, 2, 1);
    ctx.fillRect(x - 3, y - 5, 6, 1);
    ctx.fillRect(x - 3, y - 4, 1, 6);
    ctx.fillRect(x + 2, y - 4, 1, 6);
    ctx.fillRect(x - 3, y + 2, 6, 1);
    ctx.fillStyle = got ? "rgba(255,225,160,0.55)" : "rgba(20,24,34,0.9)";
    ctx.fillRect(x - 2, y - 4, 4, 6);
    if (got) {
      ctx.fillStyle = "#d9a441"; ctx.fillRect(x - 3, y - 5, 6, 1); ctx.fillRect(x - 3, y + 2, 6, 1);
      ctx.fillStyle = "#ffb347"; ctx.fillRect(x - 1, y - 2, 2, 3);
      ctx.fillStyle = "#fff3b0"; ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  // Two arrows pointing opposite ways: the swap ability. (x, y) is the centre; 9 by 7 pixels.
  function drawSwapIcon(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x - 4, y - 2, 7, 1);
    ctx.fillRect(x + 2, y - 3, 1, 3);
    ctx.fillRect(x + 3, y - 2, 1, 1);
    ctx.fillRect(x - 2, y + 2, 7, 1);
    ctx.fillRect(x - 2, y + 1, 1, 3);
    ctx.fillRect(x - 3, y + 2, 1, 1);
  }

  // In CLOSE, an arrow at the screen edge for every echo (and the exit) that is out of view, pointing the way to it.
  function edgeArrows(ctx) {
    const targets = [];
    for (const k in G.echoes) { const e = G.echoes[k]; targets.push({ x: e.x + PW / 2, y: e.y + PH / 2, kind: e.kind, color: KINDS[e.kind].color }); }
    const ex = G.L.exit;
    if (ex) targets.push({ x: ex.x + ex.w / 2, y: ex.y + ex.h / 2, kind: null, color: "#fff0b0" });
    const cx = SCREEN_W / 2, cy = 165, hw = 306, hh = 143; // the arrows keep clear of the title line and the echo bar
    for (const t of targets) {
      const sx = (t.x - cam.ox) * CAM_ZOOM, sy = (t.y - cam.oy) * CAM_ZOOM;
      if (sx >= 0 && sx < SCREEN_W && sy >= 0 && sy < SCREEN_H) continue;
      const dx = sx - cx, dy = sy - cy, m = Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
      const px = Math.round(cx + dx / m), py = Math.round(cy + dy / m), len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
      ctx.beginPath();
      ctx.moveTo(px + ux * 7, py + uy * 7);
      ctx.lineTo(px - ux * 4 - uy * 6, py - uy * 4 + ux * 6);
      ctx.lineTo(px - ux * 4 + uy * 6, py - uy * 4 - ux * 6);
      ctx.closePath();
      ctx.fillStyle = t.color; ctx.fill();
      ctx.strokeStyle = "rgba(6,8,16,0.85)"; ctx.lineWidth = 1; ctx.stroke();
      const ix = Math.round(px - ux * 15), iy = Math.round(py - uy * 15);
      if (t.kind) slotIcon(ctx, ix, iy, t.kind, 0, true);
      else { ctx.fillStyle = t.color; ctx.fillRect(ix - 3, iy - 5, 6, 10); ctx.fillStyle = "rgba(6,8,16,0.85)"; ctx.fillRect(ix - 1, iy - 3, 2, 8); }
    }
  }

  // Slot boxes as drawn last frame, in screen units, so touch taps can pick one without repeating the layout.
  const slots = [];
  const touchOn = () => typeof TouchUI !== "undefined" && TouchUI.active;

  function hud(ctx, T, num) {
    if (cam.k >= 1) edgeArrows(ctx);
    slots.length = 0;
    const L = G.L;
    const title = num + "  " + L.name;
    Font.draw(ctx, title, 8, 6, { scale: 1, color: "#e8e2d0" });
    if (G.timing) {
      // the level clock, small, beside the name; it appears with the first input
      const t = G.time, m = Math.floor(t / 60), sec = Math.floor(t % 60), tenth = Math.floor((t * 10) % 10);
      Font.draw(ctx, m + ":" + (sec < 10 ? "0" : "") + sec + "." + tenth, 8 + Font.width(title, 1) + 10, 6, { scale: 1, color: "rgba(200,210,235,0.6)", shadow: null });
    }
    if (L.swap) {
      // swap is an ability some levels switch on, not an echo, so it gets its own chip away from the echo slots
      const label = touchOn() ? "SWAP" : "SWAP " + keyName(Input.bind.swap[0]);
      const w = 20 + label.length * 6;
      ctx.fillStyle = "rgba(6,8,16,0.75)";
      ctx.fillRect(8, 18, w, 13);
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 1;
      ctx.strokeRect(8.5, 18.5, w - 1, 12);
      drawSwapIcon(ctx, 18, 24, "#ffffff");
      Font.draw(ctx, label, 28, 21, { scale: 1, color: "#ffffff", shadow: null });
    }
    if (L.echoes.length) {
      // Up to eight slots fit with their names; more than that get narrow slots with a short name, or only the icon.
      const n = L.echoes.length;
      let compact = n > 8;
      let gap = compact ? 2 : n > 5 ? 3 : 6, bw = compact ? Math.floor((SCREEN_W - 12 - (n - 1) * gap) / n) : n > 5 ? 72 : 76;
      // Touch draws the bar at 2x (sharp whole pixels, bigger targets): full slots when they fit, otherwise narrow
      // icon slots, and 1x only when even those would be too thin. It also lifts the bar clear of the home-indicator strip.
      let zoom = 1;
      // only when the game is drawn small (phones); on a tablet the plain bar is already a good size to touch
      if (touchOn() && document.getElementById("game").getBoundingClientRect().width < SCREEN_W * 1.5) {
        if (n * bw + (n - 1) * gap <= (SCREEN_W - 16) / 2) zoom = 2;
        else {
          const w = Math.floor(((SCREEN_W - 16) / 2 - (n - 1) * 2) / n);
          if (w >= 26) { compact = true; gap = 2; bw = Math.min(w, 60); zoom = 2; }
        }
      }
      const total = n * bw + (n - 1) * gap, bottom = SCREEN_H - 6 - (touchOn() ? 6 : 0);
      const x0 = Math.round(-total / 2), y0 = -24;
      ctx.save();
      ctx.translate(SCREEN_W / 2, bottom);
      ctx.scale(zoom, zoom);
      for (let i = 0; i < n; i++) {
        const kind = L.echoes[i], k = KINDS[kind], key = L.slotKeys[i];
        const x = x0 + i * (bw + gap);
        slots.push({ x: SCREEN_W / 2 + x * zoom, y: bottom + y0 * zoom, w: bw * zoom, h: 24 * zoom });
        const sel = G.sel === i;
        const recording = G.rec && G.rec.key === key;
        const have = !!G.echoes[key];
        const label = k.name + (L.dupKinds.has(kind) ? " " + L.slotNum[i] : "");
        ctx.fillStyle = "rgba(6,8,16,0.72)";
        ctx.fillRect(x, y0, bw, 24);
        ctx.strokeStyle = sel ? k.color : "rgba(255,255,255,0.18)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y0 + 0.5, bw - 1, 23);
        if (sel) { ctx.fillStyle = rgba(k.color, 0.14); ctx.fillRect(x + 1, y0 + 1, bw - 2, 22); }
        const sc = recording ? (Math.floor(T / 15) % 2 ? "#ff6b6b" : "#ffb0b0") : have ? k.color : "#6b7385";
        const keyLabel = touchOn() ? "" : i < 9 ? String(i + 1) : i === 9 ? "0" : "";
        if (compact) {
          // the name's colour says the state: red while recording, the echo's colour when ready, grey when empty
          slotIcon(ctx, x + Math.round(bw / 2), y0 + 8, kind, T, have || recording);
          if (keyLabel) Font.draw(ctx, keyLabel, x + 2, y0 + 2, { scale: 1, color: "#9fa7b8", shadow: null });
          // the whole name when it fits (wide touch slots), else a short one
          const num = L.dupKinds.has(kind) ? L.slotNum[i] : "", full = k.name + num;
          if (bw >= 30) Font.draw(ctx, Font.width(full, 1) <= bw - 4 ? full : k.name.slice(0, bw >= 44 ? 4 : 3) + num, x + Math.round(bw / 2), y0 + 15, { scale: 1, color: sc, shadow: null, align: "center" });
          continue;
        }
        // A long name (REFLECTOR) moves in a little with its icon; if it still runs past the box, the name is shortened.
        let ix = x + 14, lx = x + 24, lab = label;
        if (Font.width(lab, 1) > bw - 26) {
          ix = x + 13; lx = x + 20;
          const suf = label.slice(k.name.length);
          let nm = k.name;
          while (nm.length > 3 && Font.width(nm + suf, 1) > x + bw - 2 - lx) nm = nm.slice(0, -1);
          lab = nm + suf;
        }
        slotIcon(ctx, ix, y0 + 13, kind, T, have || recording);
        Font.draw(ctx, keyLabel, x + 4, y0 + 3, { scale: 1, color: "#9fa7b8", shadow: null });
        Font.draw(ctx, lab, lx, y0 + 4, { scale: 1, color: sel ? "#ffffff" : "#b6bdcc", shadow: null });
        const status = recording ? "REC" : have ? "READY" : "EMPTY";
        Font.draw(ctx, status, lx, y0 + 14, { scale: 1, color: sc, shadow: null });
      }
      ctx.restore();
      if (G.rec) {
        const frac = G.rec.trace.length / (L.recMax * 60);
        const bwid = 200, bx = Math.round((SCREEN_W - bwid) / 2);
        ctx.fillStyle = "rgba(6,8,16,0.7)";
        ctx.fillRect(bx - 1, 5, bwid + 2, 7);
        ctx.fillStyle = frac > 0.8 ? "#ff6b6b" : KINDS[G.rec.kind].color;
        ctx.fillRect(bx, 6, Math.round(bwid * frac), 5);
        Font.draw(ctx, touchOn() ? "RECORDING" : "RECORDING  " + keyName(Input.bind.record[0]) + (Input.bind.record.includes("Mouse0") ? " OR CLICK" : "") + " TO STOP", SCREEN_W / 2, 15, { scale: 1, color: "#ffd0d0", align: "center" });
      }
      if (G.notice && G.notice.t > 0) {
        const a = Math.min(1, G.notice.t / 30);
        Font.draw(ctx, G.notice.text, SCREEN_W / 2, bottom - 24 * zoom - 24, { scale: 1, color: "#ffb0b0", align: "center", alpha: a });
      }
      const kn = (name) => keyName(Input.bind[name][0]);
      // The clear hint only appears once there is an echo to clear.
      const keys = kn("record") + " " + (G.rec ? "STOP" : "RECORD") + "   " + kn("restart") + " RESTART" + (L.swap ? "   " + kn("swap") + " SWAP" : "") + (Object.keys(G.echoes).length ? "   " + kn("clear") + " CLEAR" : "") + "   " + kn("camera") + " VIEW";
      if (!touchOn()) {
        // a faint strip behind the line so it reads over busy level art
        const kw = Font.width(keys, 1);
        ctx.fillStyle = "rgba(6,8,16,0.45)";
        ctx.fillRect(Math.round(SCREEN_W / 2 - kw / 2) - 4, SCREEN_H - 43, kw + 8, 11);
      }
      if (!touchOn()) Font.draw(ctx, keys, SCREEN_W / 2, SCREEN_H - 41, { scale: 1, color: "rgba(220,226,240,0.55)", align: "center", shadow: null });
    } else if (!touchOn()) {
      Font.draw(ctx, keyName(Input.bind.restart[0]) + " RESTART   " + keyName(Input.bind.camera[0]) + " VIEW", SCREEN_W / 2, SCREEN_H - 14, { scale: 1, color: "rgba(220,226,240,0.45)", align: "center", shadow: null });
    }
    if (!touchOn()) Font.draw(ctx, keyName(Input.bind.pause[0]) + " MENU", SCREEN_W - 8, 6, { scale: 1, color: "rgba(220,226,240,0.45)", align: "right", shadow: null });
    if (L.lanterns.length) drawLanternIcon(ctx, SCREEN_W - 14, 37, G.lanternsGot > 0);
  }

  return { world, hud, slots, cam, camReset, camStep, camToggle, solutionMap, bake, drawSwapIcon, drawActor, drawFlame, glowAt, drawLanternIcon, slotIcon, EMBLEMS, PLAYER_LOOK, rgba, tint, mulberry, hash };
})();
