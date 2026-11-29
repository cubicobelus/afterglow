"use strict";

// Makes the solution map (js/solmap.js) from the scripted solutions: every recording of a solution, numbered in the order it is made,
// with where its echo rests. tests/index.html compares a fresh map with SOLMAP after each solution and fails a level whose map is stale.
// To rebuild the file, open tests/solmap.html and save its text as js/solmap.js (or in the headless runner, return SolMapGen.fileText()).
// Rows: [number, kind, x, y, face, gravity, flags, redo, path]; flags: 1 fork twin, 2 replaced; redo is the number of the recording that
// replaced it (0 if none); path only for a tide.
const SolMapGen = (() => {
  const origTick = Game.tick;
  const known = new WeakSet();
  let active = false, recs = [], num = 0, lastNum = {}, lastRec = {};

  // Watches every tick for new echoes while a solution runs.
  Game.tick = function () {
    origTick.apply(this, arguments);
    if (!active) return;
    // twins (keys ending in ~) come after the echo they were forked from
    const keys = Object.keys(G.echoes).sort((a, b) => (a.endsWith("~") ? 1 : 0) - (b.endsWith("~") ? 1 : 0));
    for (const k of keys) {
      const e = G.echoes[k];
      if (known.has(e)) continue;
      known.add(e);
      const twin = k.endsWith("~");
      let n;
      if (twin) n = lastNum[k.slice(0, -1)] || num;
      else { n = ++num; lastNum[k] = n; }
      const rec = { n, twin, e, kind: e.kind, redo: 0 };
      // a slot that is recorded again keeps its earlier recording, so the map can show it
      if (!twin && lastRec[k]) lastRec[k].redo = n;
      if (!twin) lastRec[k] = rec;
      recs.push(rec);
    }
  };

  // Call right after Bot.load(i), before the solution runs.
  function begin() {
    active = true; recs = []; num = 0; lastNum = {}; lastRec = {};
  }

  // Call once the solution has won: the rows of the map for this level.
  function rows() {
    active = false;
    const alive = new Set(Object.values(G.echoes));
    const out = [];
    for (const r of recs) {
      const e = r.e, last = e.trace[e.trace.length - 1];
      const flags = (r.twin ? 1 : 0) | (alive.has(e) ? 0 : 2);
      const arr = [r.n, r.kind, Math.round(last.x), Math.round(last.y), last.f, last.g, flags, r.redo];
      if (r.kind === "tide" && e.trace.length > 1) {
        const path = [];
        let prev = null;
        for (let j = 0; j < e.trace.length; j += 8) {
          const q = [Math.round(e.trace[j].x), Math.round(e.trace[j].y)];
          if (!prev || prev[0] !== q[0] || prev[1] !== q[1]) path.push(q);
          prev = q;
        }
        path.push([Math.round(last.x), Math.round(last.y)]);
        arr.push(path);
      }
      out.push(arr);
    }
    return out;
  }

  // The whole file's text, made by running every solution.
  function fileText() {
    const out = [], bad = [];
    for (let i = 0; i < LEVELS.length; i++) {
      const name = LEVELS[i].name;
      if (!SOLUTIONS[name]) { bad.push(name + ": no solution"); continue; }
      try {
        Bot.load(i);
        begin();
        SOLUTIONS[name]();
        Bot.run(2);
        if (!G.won) { active = false; bad.push(name + ": not won"); continue; }
        out.push("  " + JSON.stringify(name) + ": " + JSON.stringify(rows()));
      } catch (err) {
        active = false;
        bad.push(name + ": " + err.message);
      }
    }
    return '"use strict";\n\n// Every recording of the scripted solution, numbered in the order it is made, with where its echo rests.\n' +
      "// Rows: [number, kind, x, y, face, gravity, flags, redo, path]; flags: 1 fork twin, 2 replaced; redo is the number of the recording that replaced it (0 if none); path only for a tide.\n" +
      "// Made by a script from tests/solutions*.js (tests/mkmaps.js); tests/index.html fails a level whose map here is out of date.\n" +
      "const SOLMAP = {\n" + out.join(",\n") + "\n};\n" + (bad.length ? "// PROBLEMS: " + bad.join(" | ") + "\n" : "");
  }

  // Says what is wrong with the stored map of a level, or "" when it matches the rows a fresh run made.
  function stale(name, fresh) {
    const have = typeof SOLMAP !== "undefined" ? SOLMAP[name] : undefined;
    if (!have) return "STALE solution map: js/solmap.js has no entry";
    return JSON.stringify(have) === JSON.stringify(fresh) ? "" : "STALE solution map: js/solmap.js differs from a fresh run";
  }

  return { begin, rows, fileText, stale };
})();
