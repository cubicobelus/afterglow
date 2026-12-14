// Touch controls: left half moves (floating stick), right half jumps, small buttons for the rest.
// It drives the game through Input.down / Input.pressed, so the engine needs no change.
const TouchUI = (() => {
  const A = App.state, B = Input.bind;
  const DEAD = 12;
  // A quick tap is hard to stretch on glass, so a jump counts as held for at least this long (ms); holding still goes higher.
  const T = { active: false, minJump: 160 };
  let jumpUntil = 0;
  const touches = new Map(); // identifier -> { role, ox, x }
  let fsTried = false, lastT = 0, lastL = null, lastTouch = 0, camSeeded = false;
  const hintGone = { move: false, jump: false };

  const el = (tag, cls, html, parent) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (html) e.innerHTML = html;
    (parent || document.body).appendChild(e);
    return e;
  };
  const root = el("div", "tui");
  const hintMove = el("div", "tui-hint tui-move", '<span>&#8249;</span><span>&#8250;</span>', root);
  const hintJump = el("div", "tui-hint tui-jump", "JUMP", root);
  const mk = (id, cls, html) => { const b = el("div", "tui-btn " + cls, html, root); b.dataset.btn = id; return b; };
  const bRestart = mk("restart", "tui-restart", '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 3v5h-5"/></svg>');
  const bPause = mk("pause", "tui-pause", '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>');
  const bView = mk("camera", "tui-view", '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="6"/><path d="M15 15l5.5 5.5"/></svg>');
  const bRec = mk("record", "tui-rec", "REC");
  const bSwap = mk("swap", "tui-swap", "SWAP");
  const portrait = el("div", "tui-portrait", "");
  const pc = el("canvas", "tui-portrait-art", "", portrait);
  // The sideways notice in the game's own pixel font, drawn small and scaled up whole.
  let pcSize = "";
  function drawPortrait() {
    const size = innerWidth + "x" + innerHeight;
    if (size === pcSize) return;
    pcSize = size;
    const w = 180, h = Math.round(w * innerHeight / innerWidth), x = pc.getContext("2d");
    pc.width = w; pc.height = h;
    x.fillStyle = "#05060e"; x.fillRect(0, 0, w, h);
    Font.draw(x, "AFTERGLOW", w / 2, Math.round(h * 0.22), { scale: 2, color: "#ffe9a8", align: "center" });
    Font.draw(x, "YOUR PAST SELVES CAN HELP", w / 2, Math.round(h * 0.22) + 22, { scale: 1, color: "#aab8dd", align: "center", shadow: null });
    Font.draw(x, "TURN YOUR PHONE", w / 2, Math.round(h * 0.55), { scale: 1, color: "#ffe9a8", align: "center" });
    Font.draw(x, "SIDEWAYS", w / 2, Math.round(h * 0.55) + 12, { scale: 1, color: "#ffe9a8", align: "center" });
  }
  const btns = [bRestart, bPause, bView, bRec, bSwap];

  const press = (name) => { const c = B[name][0]; if (c) { if (!Input.down[c]) Input.pressed[c] = true; } };
  const setHeld = (name, v) => { const c = B[name][0]; if (c) Input.down[c] = v; };
  const tap = (name) => { const c = B[name][0]; if (c) Input.pressed[c] = true; };

  function sync() {
    let dx = 0, jump = false;
    for (const t of touches.values()) {
      if (t.role === "move") dx = t.x - t.ox;
      else if (t.role === "jump") jump = true;
    }
    setHeld("left", dx < -DEAD);
    setHeld("right", dx > DEAD);
    setHeld("jump", jump || performance.now() < jumpUntil);
  }
  function releaseAll() {
    touches.clear();
    sync();
    for (const b of btns) b.classList.remove("on");
  }

  // Same mapping as ui.js toCanvas().
  function slotAt(cx, cy) {
    const cv = document.getElementById("game"), r = cv.getBoundingClientRect();
    const x = (cx - r.left) * SCREEN_W / r.width, y = (cy - r.top) * SCREEN_H / r.height;
    // A thumb on or near either hint ring is moving or jumping, never picking a slot.
    for (const h of [hintMove, hintJump]) {
      const b = h.getBoundingClientRect(), rx = cx - (b.left + b.width / 2), ry = cy - (b.top + b.height / 2);
      if (rx * rx + ry * ry < (b.width * 0.8) * (b.width * 0.8)) return -1;
    }
    const s = Render.slots || [];
    // Each slot owns its column (gaps split halfway), from just above the bar to the bottom of the screen.
    for (let i = 0; i < s.length; i++) {
      const lo = i ? (s[i - 1].x + s[i - 1].w + s[i].x) / 2 : s[i].x, hi = i < s.length - 1 ? (s[i].x + s[i].w + s[i + 1].x) / 2 : s[i].x + s[i].w;
      if (x >= lo && x < hi && y >= s[i].y - 14) return i;
    }
    return -1;
  }

  function enterFs() {
    if (fsTried || document.fullscreenElement || document.webkitFullscreenElement) return;
    fsTried = true;
    const d = document.documentElement, f = d.requestFullscreen || d.webkitRequestFullscreen;
    try { const p = f && f.call(d); if (p && p.catch) p.catch(() => {}); } catch (e) { /* iPhones cannot */ }
  }

  const playing = () => A.state === "play" && !(T.active && innerHeight > innerWidth);

  window.addEventListener("touchstart", (e) => {
    if (!T.active && !camSeeded) {
      // Phones start in the close view unless the player has already picked one this load.
      camSeeded = true;
      if (!Render.cam.used) Render.cam.pref = true;
    }
    T.active = true;
    lastTouch = performance.now();
    Sfx.resume();
    if (!playing()) return; // menus use the synthesized mouse events
    if (e.cancelable) e.preventDefault();
    for (const t of e.changedTouches) {
      const b = t.target.closest && t.target.closest("[data-btn]");
      if (b) {
        touches.set(t.identifier, { role: "btn", b });
        b.classList.add("on");
        tap(b.dataset.btn);
        continue;
      }
      const slot = slotAt(t.clientX, t.clientY);
      if (slot >= 0) {
        touches.set(t.identifier, { role: "slot", at: performance.now() });
        if (G.sel !== slot) { G.sel = slot; Sfx.play("ui"); }
        continue;
      }
      if (t.clientX < innerWidth / 2) {
        // The ring is the centre: a thumb held left of it walks left, right of it walks right (sliding works too).
        const ring = hintMove.getBoundingClientRect();
        touches.set(t.identifier, { role: "move", ox: ring.left + ring.width / 2, x: t.clientX });
        hintGone.move = true;
      } else {
        touches.set(t.identifier, { role: "jump" });
        press("jump");
        jumpUntil = performance.now() + T.minJump;
        hintGone.jump = true;
      }
    }
    sync();
  }, { passive: false, capture: true });

  window.addEventListener("touchmove", (e) => {
    if (e.cancelable) e.preventDefault();
    for (const t of e.changedTouches) {
      const s = touches.get(t.identifier);
      if (s && s.role === "move") s.x = t.clientX;
    }
    sync();
  }, { passive: false, capture: true });

  const end = (e) => {
    for (const t of e.changedTouches) {
      const s = touches.get(t.identifier);
      if (s && s.b) s.b.classList.remove("on");
      touches.delete(t.identifier);
    }
    sync();
    if (e.type === "touchend") enterFs(); // fullscreen needs the finger to lift
  };
  window.addEventListener("touchend", end, { capture: true });
  window.addEventListener("touchcancel", end, { capture: true });
  window.addEventListener("blur", releaseAll);
  document.addEventListener("visibilitychange", releaseAll);
  // A key press switches back to keyboard play. Releasing only when touch was in use matters: releaseAll() lifts the
  // first left, right and jump keys, which would drop an arrow key the player is still holding.
  window.addEventListener("keydown", () => { if (!T.active) return; T.active = false; releaseAll(); }, true);
  for (const ev of ["contextmenu", "gesturestart", "dragstart"]) document.addEventListener(ev, (e) => { if (T.active) e.preventDefault(); });

  // Buttons stand in columns in the dark strips beside the game (phones). When the game fills the width (iPad), they
  // move into a row in the strip above it instead, so they never cover the level name or the play area.
  let layoutKey = "";
  function layout() {
    const r = document.getElementById("game").getBoundingClientRect();
    const rows = r.left < 56 && r.top >= 56;
    const key = rows + ":" + innerWidth + "x" + innerHeight;
    if (key === layoutKey) return;
    layoutKey = key;
    const place = (b, side, i) => {
      b.style.top = rows ? "calc(env(safe-area-inset-top) + 8px)" : "";
      b.style[side] = rows ? "calc(env(safe-area-inset-" + side + ") + " + (8 + i * 56) + "px)" : "";
    };
    place(bPause, "left", 0); place(bRestart, "left", 1);
    place(bView, "right", 0); place(bRec, "right", 1); place(bSwap, "right", 2);
  }

  const shown = (e, on, d) => { const v = on ? d || "flex" : "none"; if (e.style.display !== v) e.style.display = v; };
  function poll() {
    if (jumpUntil && T.active && A.state === "play") sync(); // lets the minimum hold run out between touch events
    const port = T.active && innerHeight > innerWidth;
    if (port && A.state === "play") { A.state = "pause"; A.sel = 0; }
    if (!T.active || A.state !== "play") { if (touches.size) releaseAll(); }
    // A new attempt (restart or new level) brings the hints back.
    if (G.L !== lastL || G.t < lastT) { hintGone.move = hintGone.jump = false; }
    lastL = G.L; lastT = G.t;
    layout();
    const on = T.active && A.state === "play" && !port;
    shown(root, T.active, "block");
    if (port) drawPortrait();
    shown(portrait, port);
    for (const b of btns) shown(b, on);
    shown(bSwap, on && !!(G.L && G.L.swap));
    shown(bRec, on && !!(G.L && G.L.echoes && G.L.echoes.length)); // first levels have no echoes to record
    const rec = !!G.rec;
    if (bRec.dataset.rec !== String(rec)) { bRec.dataset.rec = String(rec); bRec.textContent = rec ? "STOP" : "REC"; bRec.classList.toggle("live", rec); }
    const hints = on && !G.won; // at each level start and after idle seconds, every level
    // Hints return after four idle seconds, so a player who tapped twice and lost them is not left guessing.
    const now = performance.now();
    if (!on || touches.size) lastTouch = now;
    // Holding a slot for half a second clears its echo (recording again already replaces it).
    for (const t of touches.values()) {
      if (t.role === "slot" && !t.done && now - t.at > 500) { t.done = true; tap("clear"); }
    }
    bView.classList.toggle("lit", Render.cam.close);
    // A hidden hint starts fading back in after 3 idle seconds and is fully back at 5.
    const idle = now - lastTouch;
    for (const [h, key] of [[hintMove, "move"], [hintJump, "jump"]]) {
      if (hints && hintGone[key] && idle >= 5000) hintGone[key] = false;
      const o = !hints ? 0 : !hintGone[key] ? 1 : idle > 3000 ? (idle - 3000) / 2000 : 0;
      if (h.style.opacity !== String(o)) h.style.opacity = String(o);
    }
    requestAnimationFrame(poll);
  }
  requestAnimationFrame(poll);

  T.releaseAll = releaseAll;
  return T;
})();
