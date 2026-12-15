"use strict";

// ui.js: screens, menus, settings, save data and the main loop.
const App = (() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const params = new URLSearchParams(location.search);
  const UNLOCK_ALL = params.has("unlock");
  // Touch mode (js/touch.js) swaps key names in the text for taps.
  const touchOn = () => typeof TouchUI !== "undefined" && TouchUI.active;

  // ---------------------------------------------------------------- save
  const SAVE_KEY = "afterglow.save";
  const SETTINGS_KEY = "afterglow.settings";
  // Saves are keyed by level index. If LEVELS names or order change, bump this and add ORDERS[n]; tests/mechanics.js (save order) checks it.
  const SAVE_VERSION = 22;
  let save = { done: [], best: {}, stars: {}, lanterns: {}, seen: {} };
  let hadSave = false;
  // A save that is damaged or edited by hand loads with its broken parts emptied rather than stopping the game.
  const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
  function cleanSave(s) {
    if (!isObj(s)) return null;
    if (!Array.isArray(s.done)) s.done = isObj(s.done) ? Object.keys(s.done).reduce((a, k) => { if (s.done[k]) a[k] = true; return a; }, []) : [];
    for (const k of ["best", "stars", "lanterns", "seen"]) if (!isObj(s[k])) s[k] = {};
    for (const i in s.best) if (typeof s.best[i] !== "number" || !isFinite(s.best[i])) delete s.best[i];
    for (const i in s.stars) if (!Array.isArray(s.stars[i])) delete s.stars[i];
    if (s.v !== undefined && typeof s.v !== "number") delete s.v;
    return s;
  }
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const s = raw ? cleanSave(JSON.parse(raw)) : null;
    if (s) { save = Object.assign(save, s); hadSave = true; }
  } catch (e) { /* storage unavailable or not JSON */ }
  // Two tabs of the game share one save. Each write first takes in what the other tab has stored (progress only ever
  // grows: done, stars and lanterns add up, the best time is the lower), so neither tab wipes the other's results.
  function mergeSave(o) {
    if (!o || o.v !== save.v) return false;
    let changed = false;
    o.done.forEach((d, i) => { if (d && !save.done[i]) { save.done[i] = true; changed = true; } });
    for (const i in o.best) if (save.best[i] === undefined || o.best[i] < save.best[i]) { save.best[i] = o.best[i]; changed = true; }
    for (const i in o.stars) {
      const a = save.stars[i] || [], m = o.stars[i].map((v, k) => !!v || !!a[k]);
      if (m.some((v, k) => v !== !!a[k])) { save.stars[i] = m; changed = true; }
    }
    for (const k of ["lanterns", "seen"]) for (const i in o[k]) if (o[k][i] && !save[k][i]) { save[k][i] = true; changed = true; }
    return changed;
  }
  function storedSave() {
    try { const raw = localStorage.getItem(SAVE_KEY); return raw ? cleanSave(JSON.parse(raw)) : null; } catch (e) { return null; }
  }
  function persist() {
    mergeSave(storedSave());
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
  }
  // Results won in another tab show up here at once.
  window.addEventListener("storage", (e) => { if (e.key === SAVE_KEY && e.newValue) { try { mergeSave(cleanSave(JSON.parse(e.newValue))); } catch (err) { /* ignore */ } } });
  // Saves are keyed by level number, so when the level list changes the old result has to follow its level by name.
  if (hadSave && (!save.v || save.v < SAVE_VERSION)) {
    const ORDERS = {
      1: ["FIRST STEPS", "THE PLATE", "BOOST", "STEPPING STONE", "LAMPLIGHT", "THORN HALL", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "TRAPDOOR", "UPDRAFT", "CEILING PLATE", "HIGH PLATE", "TWO KEYS", "TWIN ECHOES", "LANTERN LIFT",
        "FERRY", "LIFT", "SLUICE", "TRAMPOLINE", "BOUNCE COURSE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "HIGH WATER",
        "BREEZE", "LOW TUNNEL", "TAILWIND", "LEAPFROG", "SECOND WIND", "TAXI", "DELIVERY", "LANTERN WIND", "SAIL", "THE BEACON"],
      2: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "TWO KEYS", "GHOST GLASS", "CHANDELIER", "HALL OF MIRRORS",
        "FERRY", "LIFT", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STACKED SPRINGS", "PUMP ROOM",
        "BREEZE", "SAIL", "LEAPFROG", "SECOND WIND", "TAXI", "AFTERIMAGE", "CHORUS", "THE BEACON"],
      3: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "TWO KEYS", "GHOST GLASS", "CHANDELIER", "HALL OF MIRRORS",
        "FERRY", "LIFT", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STACKED SPRINGS", "SLINGSHOT", "PUMP ROOM",
        "BREEZE", "SAIL", "GALLOP", "LEAPFROG", "SECOND WIND", "WAYPOINT", "AFTERIMAGE", "CHORUS", "THE BEACON"],
      4: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "TWO KEYS", "GHOST GLASS", "THREE PANES", "CHANDELIER", "HALL OF MIRRORS",
        "FERRY", "LIFT", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STACKED SPRINGS", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "SECOND WIND", "STAY BEHIND", "APEX", "WAYPOINT", "UPSIDE DOWN", "TWO BANKS", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "AFTERIMAGE", "CHORUS", "THE BEACON"],
      5: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STEP UP", "STAIRCASE", "LAMPLIGHT", "LIGHT STEP", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "TWO KEYS", "GHOST GLASS", "THREE PANES", "FOUR PANES", "CHANDELIER", "HALL OF MIRRORS",
        "FERRY", "LIFT", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STACKED SPRINGS", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "SECOND WIND", "STAY BEHIND", "APEX", "WAYPOINT", "UPSIDE DOWN", "WATCHTOWER", "GLASS CEILING", "TWO BANKS", "NIGHT TRAIN",
        "BREEZE", "STONE AND SAIL", "SAIL", "GALLOP", "CLOCKWORK", "UP AND OVER", "TWO UPDRAFTS", "AFTERIMAGE", "CHORUS"],
      6: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STEP UP", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "WAYPOINT", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      7: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      8: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      9: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "EYE", "GATEHOUSE", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      10: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "RELAY", "GATEHOUSE", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      11: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      12: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "LANTERN RISE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      13: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "UPDRAFT", "CEILING PLATE", "GHOST GLASS", "THREE PANES", "HALL OF MIRRORS",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      14: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE", "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS", "SKYLIGHT",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "FERRY LIGHT", "SLUICE", "STAGECOACH", "SLINGSHOT", "PUMP ROOM",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      15: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE", "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS", "SKYLIGHT",
        "FERRY", "TRAMPOLINE", "SKYHOOK", "TWO STAGES", "SLUICE", "STAGECOACH", "FERRY LIGHT", "SLINGSHOT", "PUMP ROOM", "LONG CROSSING",
        "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "NIGHT TRAIN",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS"],
      16: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE", "RELAY", "SWITCHBOARD",
        "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE", "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS",
        "SKYLIGHT", "TRAMPOLINE", "SKYHOOK", "STAGECOACH", "SLINGSHOT", "FERRY", "TWO STAGES", "SLUICE", "FERRY LIGHT", "PUMP ROOM", "LONG CROSSING",
        "BREEZE", "SAIL", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS", "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN",
        "GLASS CEILING", "NIGHT TRAIN", "SHALLOWS TEMP", "WRECK TEMP", "GARDEN TEMP", "TRENCH TEMP", "FOUNDATION TEMP"],
      // v17: the first 100-level build (pushed as 2cb1300).
      17: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE",
        "RELAY", "SWITCHBOARD", "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE",
        "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS", "SKYLIGHT", "TRAMPOLINE", "SKYHOOK", "STAGECOACH", "SLINGSHOT",
        "FERRY", "TWO STAGES", "SLUICE", "FERRY LIGHT", "PUMP ROOM", "LONG CROSSING", "BREEZE", "SAIL",
        "STILL AIR", "SLACK WATER", "GALLOP", "WEATHERVANE", "UP AND OVER", "AFTERIMAGE", "CHORUS", "WINDFALL",
        "REFLECTION", "OTHER SIDE", "LEAPFROG", "STAY BEHIND", "APEX", "UPSIDE DOWN", "GLASS CEILING", "STEP THROUGH",
        "NIGHT TRAIN", "OVER THE WALL", "SHAFT", "TURRET", "WELLSPRING", "HATCH", "OPEN DOOR", "GRAZE",
        "STAIRWELL", "SURFACE LIGHT", "TWO TIERS", "PULSE", "GRAPPLE", "SLOW BOAT", "CRANE", "DELIVERY",
        "HOIST", "THE LONG HAUL", "BOUNCE WELL", "WINDLASS", "SALVAGE", "DOCKSIDE", "SPROUT", "ROOTWALK",
        "SPORE LIFT", "HANGING VINE", "SPORE WIND", "TWO VINES", "TREETOP", "GREEN DARK", "ESCALATOR", "CANOPY",
        "PAIR", "CLOSET", "SLIDING DOORS", "TURNSTILE", "THE GRINDER", "TRIPLE", "THORN PAIR", "CLOCK TOWER",
        "DEEP END", "FOUR CORNERS", "THRESHOLD", "NIGHT STAIRS", "THE SPAN", "KEYSTONE", "ARCHWAY", "LAMP HALL",
        "GILDED GLASS", "UNDERTOW", "THE FIRST LIGHT", "GOLDEN HOUR"],
      18: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE", "RELAY",
        "SWITCHBOARD", "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE", "LOOKING GLASS",
        "HALF OPEN", "HALL OF MIRRORS", "SKYLIGHT", "TRAMPOLINE", "SKYHOOK", "STAGECOACH", "SLINGSHOT", "FERRY", "TWO STAGES",
        "SLUICE", "FERRY LIGHT", "PUMP ROOM", "LONG CROSSING", "BREEZE", "SAIL", "STILL AIR", "SLACK WATER", "GALLOP", "WEATHERVANE",
        "UP AND OVER", "AFTERIMAGE", "CHORUS", "WINDFALL", "REFLECTION", "OTHER SIDE", "LEAPFROG", "STAY BEHIND", "APEX",
        "UPSIDE DOWN", "GLASS CEILING", "STEP THROUGH", "NIGHT TRAIN", "OVER THE WALL", "SHAFT", "TURRET", "HATCH", "OPEN DOOR",
        "GRAZE", "STAIRWELL", "SURFACE LIGHT", "TWO TIERS", "PERISCOPE", "PULSE", "GRAPPLE", "SAFETY NET", "ROPE", "CRANE",
        "BOUNCE WELL", "HAUL ACROSS", "RIGGING", "FLING", "SALVAGE", "DOCKSIDE", "SPROUT", "BOUGH", "HANGING VINE", "ROOT BRIDGE",
        "TRELLIS", "GREEN DARK", "TREETOP", "ESCALATOR", "KNOT", "CANOPY", "PAIR", "CLOSET", "MILLSTONE", "TURNSTILE", "THORN PAIR",
        "LONG SHUTTER", "THE GRINDER", "CLOCK TOWER", "DEEP END", "FOUR CORNERS", "THRESHOLD", "NIGHT STAIRS", "WAY BACK",
        "KEYSTONE", "THE SPAN", "GOLD SEAL", "GILDED GLASS", "UNDERTOW", "THE FIRST LIGHT", "GOLDEN HOUR"],
      19: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE",
        "RELAY", "SWITCHBOARD", "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE",
        "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS", "AFTERIMAGE", "TRAMPOLINE", "SKYHOOK", "STAGECOACH", "SLINGSHOT",
        "FERRY", "TWO STAGES", "SLUICE", "FERRY LIGHT", "PUMP ROOM", "LONG CROSSING", "BREEZE", "WINDFALL", "STILL AIR",
        "SLACK WATER", "GALLOP", "WEATHERVANE", "UP AND OVER", "DOLDRUMS", "SAIL", "CHORUS", "REFLECTION", "OTHER SIDE",
        "LEAPFROG", "STAY BEHIND", "APEX", "GLASS CEILING", "STEP THROUGH", "PASSENGER", "THE LENS", "OVER THE WALL", "SHAFT",
        "TURRET", "HATCH", "OPEN DOOR", "GRAZE", "STAIRWELL", "SURFACE LIGHT", "TWO TIERS", "PERISCOPE", "PULSE", "GRAPPLE",
        "SAFETY NET", "ROPE", "CRANE", "BOUNCE WELL", "HAUL ACROSS", "RIGGING", "FLING", "SALVAGE", "DOCKSIDE", "SPROUT",
        "BOUGH", "HANGING VINE", "ROOT BRIDGE", "TRELLIS", "GREEN DARK", "HUSH", "ESCALATOR", "KNOT", "CANOPY", "PAIR",
        "CLOSET", "MILLSTONE", "TURNSTILE", "THORN PAIR", "LONG SHUTTER", "THE GRINDER", "CLOCK TOWER", "DEEP END",
        "FOUR CORNERS", "THRESHOLD", "NIGHT STAIRS", "WAY BACK", "KEYSTONE", "THE SPAN", "GOLD SEAL", "GILDED GLASS",
        "UNDERTOW", "THE FIRST LIGHT", "GOLDEN HOUR", "THE LONG WAY", "GOLD LEAF", "SECOND THOUGHTS", "THE OTHER HALF",
        "EVERY ECHO"],
      // v20: the Wreck as it was before CRANE and BOUNCE WELL were cut.
      20: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE", "GATEHOUSE",
        "RELAY", "SWITCHBOARD", "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD", "CEILING PLATE",
        "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS", "AFTERIMAGE", "TRAMPOLINE", "SKYHOOK", "STAGECOACH", "SLINGSHOT",
        "FERRY", "TWO STAGES", "SLUICE", "FERRY LIGHT", "PUMP ROOM", "LONG CROSSING", "BREEZE", "WINDFALL", "STILL AIR",
        "SLACK WATER", "GALLOP", "WEATHERVANE", "UP AND OVER", "DOLDRUMS", "SAIL", "CHORUS", "REFLECTION", "OTHER SIDE",
        "LEAPFROG", "STAY BEHIND", "APEX", "GLASS CEILING", "STEP THROUGH", "PASSENGER", "THE LENS", "OVER THE WALL",
        "SHAFT", "TURRET", "HATCH", "OPEN DOOR", "GRAZE", "STAIRWELL", "SURFACE LIGHT", "TWO TIERS", "PERISCOPE", "PULSE",
        "GRAPPLE", "SAFETY NET", "ROPE", "CRANE", "BOUNCE WELL", "HAUL ACROSS", "RIGGING", "FLING", "SALVAGE", "DOCKSIDE",
        "SPROUT", "BOUGH", "HANGING VINE", "ROOT BRIDGE", "TRELLIS", "GREEN DARK", "HUSH", "ESCALATOR", "KNOT", "CANOPY",
        "PAIR", "CLOSET", "MILLSTONE", "TURNSTILE", "THORN PAIR", "LONG SHUTTER", "THE GRINDER", "CLOCK TOWER", "DEEP END",
        "FOUR CORNERS", "THRESHOLD", "NIGHT STAIRS", "WAY BACK", "KEYSTONE", "THE SPAN", "GOLD SEAL", "GILDED GLASS",
        "UNDERTOW", "THE FIRST LIGHT", "GOLDEN HOUR", "THE LONG WAY", "GOLD LEAF", "SECOND THOUGHTS", "THE OTHER HALF",
        "CROSSCURRENT", "HANDOFF", "BLIND SPOT", "LATE ARRIVAL", "STILL WATER", "EVERY ECHO"],
      // v21: tier one before GATEHOUSE and SUNKEN GATE swapped places.
      21: ["FIRST STEPS", "THE PLATE", "STEPPING STONE", "TWIN PLATES", "STAIRCASE", "LAMPLIGHT", "SUNKEN GATE",
        "GATEHOUSE", "RELAY", "SWITCHBOARD", "GLASS WALL", "UNDER GLASS", "THREE PANES", "GHOST GLASS", "OVERHEAD",
        "CEILING PLATE", "LOOKING GLASS", "HALF OPEN", "HALL OF MIRRORS", "AFTERIMAGE", "TRAMPOLINE", "SKYHOOK",
        "STAGECOACH", "SLINGSHOT", "FERRY", "TWO STAGES", "SLUICE", "FERRY LIGHT", "PUMP ROOM", "LONG CROSSING",
        "BREEZE", "WINDFALL", "STILL AIR", "SLACK WATER", "GALLOP", "WEATHERVANE", "UP AND OVER", "DOLDRUMS", "SAIL",
        "CHORUS", "REFLECTION", "OTHER SIDE", "LEAPFROG", "STAY BEHIND", "APEX", "GLASS CEILING", "STEP THROUGH",
        "PASSENGER", "THE LENS", "OVER THE WALL", "SHAFT", "TURRET", "HATCH", "OPEN DOOR", "GRAZE", "STAIRWELL",
        "SURFACE LIGHT", "TWO TIERS", "PERISCOPE", "PULSE", "GRAPPLE", "SAFETY NET", "ROPE", "RIGGING",
        "HAND OVER HAND", "HAUL ACROSS", "FLING", "BALLAST", "SALVAGE", "DOCKSIDE", "SPROUT", "BOUGH", "HANGING VINE",
        "ROOT BRIDGE", "TRELLIS", "GREEN DARK", "HUSH", "ESCALATOR", "KNOT", "CANOPY", "PAIR", "CLOSET", "MILLSTONE",
        "TURNSTILE", "THORN PAIR", "LONG SHUTTER", "THE GRINDER", "CLOCK TOWER", "DEEP END", "FOUR CORNERS",
        "THRESHOLD", "NIGHT STAIRS", "WAY BACK", "KEYSTONE", "THE SPAN", "GOLD SEAL", "GILDED GLASS", "UNDERTOW",
        "THE FIRST LIGHT", "GOLDEN HOUR", "THE LONG WAY", "GOLD LEAF", "SECOND THOUGHTS", "THE OTHER HALF",
        "CROSSCURRENT", "HANDOFF", "BLIND SPOT", "LATE ARRIVAL", "STILL WATER", "EVERY ECHO"],
    };
    // Same name but a different puzzle now: the old result no longer applies.
    const REDESIGNED = {
      1: { "THE BEACON": true, "SLUICE": true, "SAIL": true, "SWITCHBOARD": true },
      2: { "PUMP ROOM": true, "THE BEACON": true, "AFTERIMAGE": true, "SAIL": true, "SWITCHBOARD": true },
      3: { "SAIL": true, "SWITCHBOARD": true },
      4: { "SAIL": true, "SWITCHBOARD": true },
      5: { "SWITCHBOARD": true },
      6: {},
      7: {},
      8: {},
      9: {},
      10: {},
      11: {},
      12: {},
      13: {},
      14: { "LOOKING GLASS": true, "SKYLIGHT": true },
      15: {},
      16: {},
      17: { "GREEN DARK": true, "THE GRINDER": true, "LONG CROSSING": true, "PULSE": true, "OVER THE WALL": true, "FOUR CORNERS": true, "STILL AIR": true, "SLACK WATER": true, "SAIL": true, "WAY BACK": true, "THE FIRST LIGHT": true, "CRANE": true, "CLOSET": true, "DEEP END": true, "SALVAGE": true, "GOLDEN HOUR": true, "DOCKSIDE": true },
      18: { "STILL AIR": true, "SLACK WATER": true, "SAIL": true, "OVER THE WALL": true, "WAY BACK": true, "THE FIRST LIGHT": true, "CRANE": true, "CLOSET": true, "DEEP END": true, "SALVAGE": true, "GOLDEN HOUR": true, "DOCKSIDE": true },
      19: { "DOCKSIDE": true },
      20: { "DOCKSIDE": true },
      21: {},
    };
    // The level is the same but its lantern moved, so the old pickup no longer counts.
    // Value: the save version in which the lantern moved; older saves lose that pickup.
    const LANTERN_MOVED = { "TRAMPOLINE": 6, "SUNKEN GATE": 8, "UNDER GLASS": 15 };
    const from = save.v || 1;
    const order = ORDERS[from] || ORDERS[2];
    const redesigned = Object.assign(from < 14 ? { "HALL OF MIRRORS": true } : {}, REDESIGNED[from] || REDESIGNED[2]); // rebuilt in v14
    const where = {};
    LEVELS.forEach((l, i) => { where[l.name] = i; });
    const moved = { v: SAVE_VERSION, done: [], best: {}, stars: {}, lanterns: {}, seen: save.seen || {} };
    order.forEach((name, oi) => {
      const ni = redesigned[name] ? undefined : where[name];
      if (ni === undefined) return;
      if (save.done && save.done[oi]) moved.done[ni] = true;
      if (save.best && save.best[oi] !== undefined) moved.best[ni] = save.best[oi];
      if (save.stars && save.stars[oi]) moved.stars[ni] = save.stars[oi];
      if (save.lanterns && save.lanterns[oi] && !(LANTERN_MOVED[name] > from)) moved.lanterns[ni] = save.lanterns[oi];
    });
    save = moved;
    persist();
  }
  // A save from a newer version of the game (an old copy still cached) keeps its number, so the newer game can still
  // read it the right way later.
  if (!(save.v > SAVE_VERSION)) save.v = SAVE_VERSION;
  // A best time that shows the same as par earns the time star; saves from before that rule get it here.
  let parFixed = false;
  LEVELS.forEach((l, i) => {
    const b = save.best[i];
    if (!l.par || b === undefined || Math.floor(b) > l.par.t) return;
    const s = save.stars[i] || [true, false, false];
    if (!s[1]) { s[1] = true; save.stars[i] = s; parFixed = true; }
  });
  if (parFixed) persist();
  const isDone = (i) => !!save.done[i];
  // A bonus level (`bonus: N` in its definition) sits outside the main path: the level before it in the list does not
  // unlock it, the level after it does not wait for it, and it opens once N stars are earned in its tier.
  const mainPrev = (i) => { for (let j = i - 1; j >= 0; j--) if (!LEVELS[j].bonus) return j; return -1; };
  const mainNext = (i) => { for (let j = i + 1; j < LEVELS.length; j++) if (!LEVELS[j].bonus) return j; return -1; };
  const tierStars = (t) => tierLevels[t].reduce((n, i) => n + (LEVELS[i].bonus ? 0 : starsOf(i)), 0);
  const isUnlocked = (i) => {
    if (UNLOCK_ALL || i === 0) return true;
    const L = LEVELS[i];
    if (L.bonus) return isDone(i) || tierStars(L.chapter) >= L.bonus;
    return isDone(mainPrev(i)) || isDone(i);
  };
  const firstOpen = () => {
    for (let i = 0; i < LEVELS.length; i++) if (!LEVELS[i].bonus && !isDone(i)) return i;
    return 0;
  };

  function applySettings() {
    Sfx.setVolumes(Settings.music, Settings.sfx);
  }
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.music === "number") Settings.music = Math.max(0, Math.min(1, s.music));
      if (typeof s.sfx === "number") Settings.sfx = Math.max(0, Math.min(1, s.sfx));
      if (typeof s.shake === "boolean") Settings.shake = s.shake;
      if (s.keys) for (const k in DEFAULT_BIND) {
        const codes = Array.isArray(s.keys[k]) ? s.keys[k].filter((c) => typeof c === "string" && c) : [];
        if (codes.length) Input.bind[k] = codes.slice(0, 3);
      }
      // Saved settings from before click and K were added: an untouched record key picks up the new defaults.
      if (s.keys && Array.isArray(s.keys.record) && s.keys.record.length === 1 && s.keys.record[0] === "KeyE") Input.bind.record = DEFAULT_BIND.record.slice();
    }
  } catch (e) { /* ignore */ }
  applySettings();
  function persistSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ music: Settings.music, sfx: Settings.sfx, shake: Settings.shake, keys: Input.bind })); } catch (e) { /* ignore */ }
  }

  const levelNum = LEVELS.map((l, i) => {
    let n = 0;
    for (let k = 0; k <= i; k++) if (LEVELS[k].chapter === l.chapter) n++;
    return String(l.chapter + 1) + "-" + n;
  });
  const tierLevels = CHAPTERS.map((c, t) => LEVELS.map((l, i) => i).filter((i) => LEVELS[i].chapter === t));
  // A tier sits on the page its chapter names, or by default five tiers to a page.
  const pageOfTier = (t) => (CHAPTERS[t].page !== undefined ? CHAPTERS[t].page : Math.floor(t / TIERS_PER_PAGE));
  const tiersOnPage = (p) => CHAPTERS.map((c, t) => t).filter((t) => pageOfTier(t) === p);
  const pageOf = (i) => pageOfTier(LEVELS[i].chapter);
  const lastPage = () => PAGES.length - 1;
  const pageHasLevels = (p) => LEVELS.some((l, i) => pageOf(i) === p);
  const firstOfPage = (p) => LEVELS.findIndex((l, i) => pageOf(i) === p);
  // A page is open once its first level is, so finishing the last level of the page before it is what opens it.
  const pageOpen = (p) => p === 0 || (pageHasLevels(p) ? isUnlocked(firstOfPage(p)) : UNLOCK_ALL);
  const lastOpenPage = () => { let k = 0; for (let p = 0; p <= lastPage(); p++) if (pageOpen(p)) k = p; return k; };
  const tierKinds = CHAPTERS.map((c, t) => tierLevels[t].map((i) => LEVELS[i].unlock).filter(Boolean));
  const totalLanterns = LEVELS.filter((l) => levelHasLantern(l)).length;

  // Built at the level's own size (big rooms put lanterns below row 18), then the room size is put back.
  function levelHasLantern(def) {
    const c = COLS, r = ROWS;
    setRoomSize(def.cols || 32, def.rows || 18);
    const g = makeGrid();
    def.build(g);
    setRoomSize(c, r);
    return g.rows().some((row) => row.includes("o"));
  }
  const lanternLevels = LEVELS.map((l) => levelHasLantern(l));
  // The diary screen lists, page by page and in level order, every lantern that holds a diary line.
  const diaryEntries = (p) => LEVELS.map((l, i) => i).filter((i) => lanternLevels[i] && LEVELS[i].diary && pageOf(i) === p);
  const diaryFound = () => LEVELS.filter((l, i) => lanternLevels[i] && l.diary && save.lanterns[i]).length;
  const diaryTotal = () => LEVELS.filter((l, i) => lanternLevels[i] && l.diary).length;

  // ---------------------------------------------------------------- state
  const A = {
    state: "title", T: 0, idx: 0, sel: 0, hits: [], settingsBack: "title",
    fade: 1, fadeTarget: 0, fadeCb: null, cards: [], cardT: 0, introT: 0, hintT: 0, hintForce: 0,
    result: null, selLevel: 0, page: 0, diaryPage: 0, syncSel: 0, endT: 0, story: null, storyNext: -1, rebind: null, resetArm: 0, toast: null, turnPage: 0, turnT: 0, glowPage: -1, glowT: 0,
    mouse: { x: -1, y: -1 },
  };

  function fadeTo(cb) {
    A.fadeTarget = 1;
    A.fadeCb = cb;
  }

  const fmtTime = (s) => {
    const m = Math.floor(s / 60), r = Math.floor(s % 60);
    return m + ":" + (r < 10 ? "0" : "") + r;
  };
  // a run's time to the hundredth (results and best times; the live clock shows tenths, par whole seconds)
  const hundredths = (s) => Math.floor(s * 100 + 1e-6) / 100;
  const fmtExact = (s) => {
    const c = Math.round(hundredths(s) * 100), m = Math.floor(c / 6000), r = Math.floor(c / 100) % 60, h = c % 100;
    return m + ":" + (r < 10 ? "0" : "") + r + "." + (h < 10 ? "0" : "") + h;
  };

  const starsOf = (i) => {
    const s = save.stars[i];
    return s ? s.filter(Boolean).length : 0;
  };
  const gameLevels = LEVELS.length;
  const totalStars = () => LEVELS.reduce((n, l, i) => n + starsOf(i), 0);
  const totalLanternsGot = () => Object.keys(save.lanterns).filter((k) => save.lanterns[k] && lanternLevels[k]).length;

  // ---------------------------------------------------------------- cards
  // Cards show once ever: a tier card on its first level, and an echo card on the level that unlocks it.
  const ABILITIES = {
    swap: { name: "SWAP", color: "#ffffff", emblem: null },
  };

  function cardsFor(i) {
    const def = LEVELS[i], list = [];
    const t = def.chapter;
    if (tierLevels[t][0] === i && !save.seen["tier" + t]) list.push({ type: "tier", tier: t, key: "tier" + t });
    if (def.unlock && !save.seen["echo_" + def.unlock]) list.push({ type: "echo", kind: def.unlock, key: "echo_" + def.unlock });
    return list;
  }

  // ---------------------------------------------------------------- flow
  function startLevel(i, instant, skipCards) {
    const go = () => {
      A.idx = i;
      Game.load(i);
      Render.camReset(LEVELS[i]);
      Sfx.setMood(CHAPTERS[LEVELS[i].chapter].mood);
      A.introT = 0;
      A.hintT = 0;
      A.hintForce = 0;
      A.askedHint = false;
      A.cards = skipCards ? [] : cardsFor(i);
      if (A.cards.length) {
        A.state = "chapter";
        A.cardT = 0;
        Sfx.play("card");
      } else {
        A.state = "play";
      }
      A.sel = 0;
    };
    if (instant) go(); else fadeTo(go);
  }

  function nextCard() {
    const c = A.cards.shift();
    if (c) { save.seen[c.key] = true; persist(); }
    if (A.cards.length) { A.cardT = 0; Sfx.play("card"); } else { A.state = "play"; Input.clear(); }
  }

  G.onWin = () => {
    const i = A.idx, def = LEVELS[i];
    const t = G.time;
    const prevBest = save.best[i];
    const newBest = prevBest === undefined || t < prevBest;
    const par = def.par || { t: 9999, r: 99 };
    // compare whole seconds, as the clock shows them: 1:20.7 on a 1:20 par earns the star
    const earned = [true, Math.floor(t) <= par.t, G.recCount <= par.r];
    const old = save.stars[i] || [false, false, false];
    save.stars[i] = earned.map((v, k) => v || !!old[k]);
    save.done[i] = true;
    if (newBest) save.best[i] = hundredths(t);
    const gotLantern = G.lanternsGot > 0;
    if (gotLantern) save.lanterns[i] = true;
    persist();
    // The lantern that completes the set also shows the last diary line.
    const lastLantern = gotLantern && totalLanterns > 0 && totalLanternsGot() === totalLanterns;
    A.result = { time: t, deaths: G.deaths, echoes: G.recCount, newBest, earned, lantern: gotLantern, lastLantern, par };
  };

  function goSelect() {
    fadeTo(() => { A.state = "select"; A.selLevel = Math.min(A.idx, LEVELS.length - 1); A.syncSel = A.selLevel; A.page = pageOf(A.selLevel); });
  }

  function goTitle() {
    fadeTo(() => { A.state = "title"; A.sel = 0; });
  }

  // ---------------------------------------------------------------- menus
  function menu(items, hits, cx, y0, step) {
    items.forEach((it, i) => {
      const y = y0 + i * step;
      const on = A.sel === i;
      const w = Font.width(it.label, 2);
      const col = it.disabled ? "#5b6275" : on ? "#ffe9a8" : "#aab2c5";
      Font.draw(ctx, (on ? "> " : "  ") + it.label, cx - w / 2 - 6, y, { scale: 2, color: col });
      hits.push({ x: cx - w / 2 - 20, y: y - 4, w: w + 40, h: 22, i, act: it.act });
    });
  }

  function navMenu(items) {
    if (Input.hitAny(["ArrowUp", "KeyW"])) { A.sel = (A.sel + items.length - 1) % items.length; Sfx.play("ui"); }
    if (Input.hitAny(["ArrowDown", "KeyS"])) { A.sel = (A.sel + 1) % items.length; Sfx.play("ui"); }
    const it = items[A.sel];
    if (it && it.adjust) {
      if (Input.hitAny(["ArrowLeft", "KeyA"])) { it.adjust(-1); Sfx.play("ui"); }
      if (Input.hitAny(["ArrowRight", "KeyD"])) { it.adjust(1); Sfx.play("ui"); }
    }
    if (Input.hitAny(["Enter", "Space"])) {
      if (it && !it.disabled) { Sfx.play("ok"); it.act(); }
    }
  }

  const soundLabel = () => "SOUND " + (Sfx.isMuted() ? "OFF" : "ON");
  const toggleSound = () => { Sfx.toggleMute(); };

  function openSettings(back) {
    A.settingsBack = back;
    A.state = "settings";
    A.sel = 0;
  }

  function titleItems() {
    const any = save.done.some(Boolean);
    return [
      { label: any ? "CONTINUE" : "PLAY", act: () => startLevel(any ? Math.min(firstOpen(), LEVELS.length - 1) : 0) },
      { label: "LEVELS", act: () => { fadeTo(() => { A.state = "select"; A.selLevel = Math.min(firstOpen(), LEVELS.length - 1); A.syncSel = A.selLevel; A.page = pageOf(A.selLevel); }); } },
      // The diary shows up once the first line in it has been found.
      ...(diaryFound() ? [{ label: "DIARY", act: () => { fadeTo(() => { A.state = "diary"; A.diaryPage = 0; }); } }] : []),
      { label: "SETTINGS", act: () => openSettings("title") },
    ];
  }

  // How to lose the browser bars, shown on the title screen while the page is not already full screen or installed.
  const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  function fsTip() {
    const mm = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
    if (navigator.standalone || document.fullscreenElement || document.webkitFullscreenElement || mm("(display-mode: standalone)") || mm("(display-mode: fullscreen)")) return null;
    return isIos ? ["FOR FULLSCREEN: SHARE, THEN ADD TO HOME SCREEN", "OR TAP THE PAGE ICON IN THE ADDRESS BAR AND HIDE TOOLBAR"] : ["FOR FULLSCREEN: BROWSER MENU, THEN ADD TO HOME SCREEN"];
  }

  // The first screen on a fresh load that is not full screen yet. Browsers only allow full screen from a click or key,
  // so the press that starts the game also asks for it: most players never see the game boxed inside the tab.
  // Esc (or clicking the bottom line) plays in the window. Not shown in a frame (portals have their own full screen
  // button), on iPhones and iPads (pages cannot go full screen), when installed, or under test automation
  // (?start shows it anyway).
  const coarse = () => !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  function wantsStart() {
    if (/[?&]start\b/.test(location.search)) return true;
    if (navigator.webdriver || isIos) return false;
    try { if (window.self !== window.top) return false; } catch (e) { return false; }
    const mm = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
    return !(navigator.standalone || document.fullscreenElement || document.webkitFullscreenElement || mm("(display-mode: standalone)") || mm("(display-mode: fullscreen)"));
  }

  function leaveStart(full) {
    if (full) enterFullscreen();
    Sfx.play("ok");
    A.state = "title";
    A.sel = 0;
    Input.clear();
  }

  function drawStart() {
    drawTitleScene();
    Font.draw(ctx, TITLE, 200, 30, { scale: 5, color: "#ffe9a8", align: "center" });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    Render.glowAt(ctx, 200, 50, 120, "#ffb347", 0.12);
    ctx.restore();
    Font.draw(ctx, "YOUR PAST SELVES CAN HELP", 200, 78, { scale: 1, color: "#aab8dd", align: "center" });
    const pulse = 0.75 + 0.25 * Math.sin(A.T * 0.06);
    Font.draw(ctx, coarse() ? "TAP TO PLAY" : "CLICK TO PLAY", 200, 146, { scale: 2, color: "rgba(255,233,168," + pulse + ")", align: "center" });
    if (!coarse()) Font.draw(ctx, "OR PRESS ENTER", 200, 170, { scale: 1, color: "#aab8dd", align: "center" });
    Font.draw(ctx, "THE GAME GOES FULLSCREEN", 200, coarse() ? 170 : 184, { scale: 1, color: "rgba(200,210,235,0.6)", align: "center" });
    if (!coarse()) Font.draw(ctx, "ESC: PLAY IN THE WINDOW", 200, SCREEN_H - 22, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
    Font.draw(ctx, "A GAME BY CUBICOBELUS", SCREEN_W - 8, SCREEN_H - 12, { scale: 1, color: "rgba(200,210,235,0.45)", align: "right" });
  }

  const hasSolMap = () => typeof SOLMAP !== "undefined" && !!(SOLMAP[LEVELS[A.idx].name] || []).length;

  // Hints may hold {record} and {swap}: the player's own keys for those actions.
  const hintText = (h) => h.replace(/{record}/g, () => keyName(Input.bind.record[0])).replace(/{swap}/g, () => keyName(Input.bind.swap[0]));

  function pauseItems() {
    return [
      { label: "RESUME", act: () => { A.state = "play"; } },
      // Touch has on-screen buttons for restart, clear and view, so its menu stays short.
      ...(touchOn() ? (G.L && G.L.hint ? [{ label: "HINT", act: () => { A.state = "play"; A.hintForce = 480; A.askedHint = true; } }] : [])
        : [{ label: "RESTART LEVEL", act: () => startLevel(A.idx) }]),
      ...(hasSolMap() ? [{ label: "SOLUTION MAP", act: () => { A.state = "solmap"; } }] : []),
      { label: "SETTINGS", act: () => openSettings("pause") },
      { label: "LEVELS", act: goSelect },
    ];
  }

  function completeItems() {
    // The ending plays after the last level of page two; page three comes after it. The last level of page three just finishes.
    const nxt = mainNext(A.idx), ends = LEVELS[A.idx].name === ENDING.after, last = nxt < 0 || ends;
    const inter = !last && LEVELS[A.idx].name === INTERLUDE.after;
    const story = (spec, next) => fadeTo(() => { A.state = "ending"; A.story = spec; A.storyNext = next; A.endT = 0; Sfx.play("card"); });
    return [
      { label: last ? "FINISH" : inter ? "CONTINUE" : "NEXT LEVEL", act: () => { if (ends) story(ENDING, -1); else if (last) goSelect(); else if (inter) story(INTERLUDE, nxt); else startLevel(nxt); } },
      { label: "RETRY", act: () => startLevel(A.idx) },
      { label: "LEVELS", act: goSelect },
    ];
  }

  // The text screens lead on to the next page. The first time a page is earned a short scene turns to it; after that
  // the interlude goes straight into page two and the ending lands on the level select, so replays stay quick.
  function endStory() {
    if (A.fadeTarget === 1) return;
    if (A.story === INTERLUDE && A.storyNext >= 0) {
      if (save.seen.page1) startLevel(A.storyNext); else beginPageTurn(1);
    } else if (A.story === ENDING && pageHasLevels(2)) {
      if (save.seen.page2) openPage(2, false); else beginPageTurn(2);
    } else goTitle();
  }
  function beginPageTurn(p) {
    save.seen["page" + p] = true;
    persist();
    fadeTo(() => { A.state = "pageturn"; A.turnPage = p; A.turnT = 0; Sfx.play(p === 1 ? "swap" : "lantern"); });
  }
  // Opens the level select on a page with its first level chosen; a fresh unlock makes the tab glow and its padlock pop off.
  function openPage(p, glow) {
    fadeTo(() => {
      A.state = "select";
      A.page = p;
      A.selLevel = Math.max(0, firstOfPage(p));
      A.syncSel = A.selLevel;
      A.glowPage = glow ? p : -1;
      A.glowT = glow ? 130 : 0;
      if (glow) Sfx.play("ok");
    });
  }
  function finishPageTurn() {
    if (A.fadeTarget === 1) return;
    openPage(A.turnPage, true);
  }

  // Erases every saved time, star, lantern and setting, as if the game had never been opened here.
  function wipeAllData() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(SETTINGS_KEY);
      localStorage.removeItem("afterglow.muted");
    } catch (e) { /* storage unavailable */ }
    save.done = [];
    save.best = {};
    save.stars = {};
    save.lanterns = {};
    save.seen = {};
    Settings.music = 0.6;
    Settings.sfx = 0.9;
    Settings.shake = true;
    Input.resetBind();
    Sfx.setMuted(false);
    applySettings();
    A.resetArm = 0;
    A.selLevel = 0;
    Sfx.play("cancel");
    fadeTo(() => { A.state = "title"; A.sel = 0; });
  }

  const resetArmed = () => A.resetArm > 0 && A.T - A.resetArm < 360;

  const steps = (v) => Math.round(v * 10);
  function settingsItems() {
    return [
      { label: "MUSIC", type: "slider", get: () => Settings.music, adjust: (d) => { Settings.music = Math.max(0, Math.min(1, Math.round((Settings.music + d * 0.1) * 10) / 10)); applySettings(); persistSettings(); }, act: () => {} },
      { label: "EFFECTS", type: "slider", get: () => Settings.sfx, adjust: (d) => { Settings.sfx = Math.max(0, Math.min(1, Math.round((Settings.sfx + d * 0.1) * 10) / 10)); applySettings(); persistSettings(); Sfx.play("ok"); }, act: () => {} },
      { label: "SCREEN SHAKE", type: "toggle", get: () => Settings.shake, adjust: () => { Settings.shake = !Settings.shake; persistSettings(); }, act: () => { Settings.shake = !Settings.shake; persistSettings(); } },
      { label: "SOUND", type: "toggle", get: () => !Sfx.isMuted(), adjust: toggleSound, act: toggleSound },
      { label: "FULLSCREEN", type: "toggle", get: () => !!fsElement(), fsToggle: true, adjust: () => {}, act: () => {} },
      ...(touchOn() ? [] : [{ label: "KEYS", type: "link", act: () => { A.state = "keys"; A.sel = 0; A.rebind = null; } }]),
      { label: resetArmed() ? "SURE? PRESS AGAIN" : "RESET ALL DATA", type: "danger", act: () => { if (resetArmed()) wipeAllData(); else A.resetArm = A.T; } },
      { label: "BACK", type: "link", act: () => { A.state = A.settingsBack; A.sel = 0; } },
    ];
  }

  const KEY_ROWS = [
    ["left", "MOVE LEFT"], ["right", "MOVE RIGHT"], ["jump", "JUMP"], ["record", "RECORD"], ["swap", "SWAP"],
    ["restart", "RESTART"], ["clear", "CLEAR"], ["hint", "HINT"], ["pause", "MENU"], ["fullscreen", "FULLSCREEN"], ["camera", "VIEW"],
  ];

  function keyItems() {
    const items = KEY_ROWS.map(([name, label]) => ({ label, name, act: () => { A.rebind = name; } }));
    items.push({ label: "RESET KEYS", act: () => { Input.resetBind(); persistSettings(); } });
    items.push({ label: "BACK", act: () => { A.state = "settings"; A.sel = 5; } });
    return items;
  }

  // The next key pressed becomes the binding. Digits and Enter are reserved for echo slots and menus.
  function captureRebind() {
    for (const code in Input.pressed) {
      if (!Input.pressed[code]) continue;
      Input.pressed[code] = false;
      if (code === "Escape") { A.rebind = null; return; }
      if (code === "Enter" || code.startsWith("Digit") || code.startsWith("Numpad")) { Sfx.play("nope"); return; }
      const name = A.rebind;
      const oldFirst = Input.bind[name][0];
      for (const k in Input.bind) {
        if (k === name) continue;
        const idx = Input.bind[k].indexOf(code);
        if (idx >= 0) {
          Input.bind[k].splice(idx, 1);
          if (!Input.bind[k].length && oldFirst) Input.bind[k].push(oldFirst);
        }
      }
      Input.bind[name] = [code];
      persistSettings();
      A.rebind = null;
      Sfx.play("ok");
      return;
    }
  }

  // ---------------------------------------------------------------- update
  function update() {
    A.T++;
    if (A.fadeTarget === 1 && A.fade < 1) A.fade = Math.min(1, A.fade + 0.07);
    else if (A.fadeTarget === 1 && A.fade >= 1) {
      const cb = A.fadeCb;
      A.fadeCb = null;
      A.fadeTarget = 0;
      if (cb) cb();
      Input.clear();
    } else if (A.fadeTarget === 0 && A.fade > 0) A.fade = Math.max(0, A.fade - 0.05);
    if (A.fadeTarget === 1) return;

    switch (A.state) {
      case "title": {
        navMenu(titleItems());
        break;
      }
      case "diary": {
        const turn = Input.hitAny(["ArrowRight", "KeyD", "KeyE", "PageDown"]) ? 1 : Input.hitAny(["ArrowLeft", "KeyA", "KeyQ", "PageUp"]) ? -1 : 0;
        const jump = Input.hitAny(["Digit1", "Numpad1"]) ? 0 : Input.hitAny(["Digit2", "Numpad2"]) ? 1 : Input.hitAny(["Digit3", "Numpad3"]) ? 2 : -1;
        const np = jump >= 0 ? jump : Math.max(0, Math.min(lastPage(), A.diaryPage + turn));
        if (np !== A.diaryPage) { A.diaryPage = np; Sfx.play("ui"); }
        if (Input.hitAny(["Escape", "Backspace", "Enter", "Space"])) goTitle();
        break;
      }
      case "settings": {
        navMenu(settingsItems());
        if (A.sel !== 6) A.resetArm = 0; // moving off the reset item cancels it
        if (Input.hitAny(["Escape", "Backspace"])) { A.state = A.settingsBack; A.sel = 0; }
        break;
      }
      case "keys": {
        if (A.rebind) { captureRebind(); break; }
        navMenu(keyItems());
        if (Input.hitAny(["Escape", "Backspace"])) { A.state = "settings"; A.sel = 5; }
        break;
      }
      case "select": {
        // Each tier is a row; move along it with left and right, between tiers with up and down. Q and E (or the page keys)
        // turn the page; a page with no levels yet only shows its empty rows.
        if (A.selLevel !== A.syncSel) { A.syncSel = A.selLevel; A.page = pageOf(A.selLevel); }
        const turn = Input.hitAny(["KeyE", "PageDown"]) ? 1 : Input.hitAny(["KeyQ", "PageUp"]) ? -1 : 0;
        const jump = Input.hitAny(["Digit1", "Numpad1"]) ? 0 : Input.hitAny(["Digit2", "Numpad2"]) ? 1 : Input.hitAny(["Digit3", "Numpad3"]) ? 2 : -1;
        if (turn || jump >= 0) {
          const np = jump >= 0 ? jump : Math.max(0, Math.min(lastOpenPage(), A.page + turn));
          if (jump >= 0 && jump <= lastPage() && !pageOpen(jump)) Sfx.play("nope");
          else if (np !== A.page && np <= lastPage()) {
            A.page = np;
            Sfx.play("ui");
            const first = firstOfPage(np);
            if (first >= 0) { A.selLevel = first; A.syncSel = first; }
          }
          break;
        }
        if (A.glowT > 0) A.glowT--;
        if (!pageHasLevels(A.page) || !pageOpen(A.page)) {
          if (Input.hitAny(["Escape", "Backspace"])) goTitle();
          break;
        }
        const cur = A.selLevel, t = LEVELS[cur].chapter, pos = tierLevels[t].indexOf(cur);
        let next = cur;
        if (Input.hitAny(["ArrowRight", "KeyD"])) next = tierLevels[t][Math.min(tierLevels[t].length - 1, pos + 1)];
        if (Input.hitAny(["ArrowLeft", "KeyA"])) next = tierLevels[t][Math.max(0, pos - 1)];
        const stepTier = (d) => {
          let nt = t;
          for (let k = 0; k < CHAPTERS.length; k++) {
            nt = (nt + d + CHAPTERS.length) % CHAPTERS.length;
            if (tierLevels[nt].length) return nt;
          }
          return t;
        };
        // On a one-tier page (two rows of five) up and down move between the rows first.
        const solo = tiersOnPage(pageOfTier(t)).length === 1, len = tierLevels[t].length;
        if (Input.hitAny(["ArrowDown", "KeyS"])) {
          if (solo && pos + 5 < len) next = tierLevels[t][pos + 5];
          else { const nt = stepTier(1); next = tierLevels[nt][Math.min(solo ? pos % 5 : pos, tierLevels[nt].length - 1)]; }
        }
        if (Input.hitAny(["ArrowUp", "KeyW"])) {
          if (solo && pos >= 5) next = tierLevels[t][pos - 5];
          else { const nt = stepTier(-1); next = tierLevels[nt][Math.min(pos, tierLevels[nt].length - 1)]; }
        }
        if (next !== cur) { A.selLevel = next; Sfx.play("ui"); }
        if (Input.hitAny(["Enter", "Space"])) {
          if (isUnlocked(A.selLevel)) { Sfx.play("ok"); startLevel(A.selLevel); } else Sfx.play("nope");
        }
        if (Input.hitAny(["Escape", "Backspace"])) goTitle();
        break;
      }
      case "chapter": {
        A.cardT++;
        if (A.cardT > 30 && Input.hitAny(["Enter", "Space"])) nextCard();
        break;
      }
      case "play": {
        A.introT++;
        A.hintT++;
        if (Input.hitBind("hint")) { A.hintForce = 480; A.askedHint = true; }
        if (Input.hitBind("camera")) Render.camToggle();
        if (A.hintForce > 0) A.hintForce--;
        if (Input.hitBind("pause")) { A.state = "pause"; A.sel = 0; Sfx.play("ui"); break; }
        Game.tick();
        Render.camStep();
        if (G.won && G.winT > 55 && A.state === "play") {
          A.state = "complete";
          A.sel = 0;
        }
        break;
      }
      case "pause": {
        navMenu(pauseItems());
        if (Input.hitBind("pause")) A.state = "play";
        break;
      }
      case "solmap": {
        if (Input.hitAny(["Enter", "Space", "Backspace"]) || Input.hitBind("pause")) { A.state = "pause"; Sfx.play("ui"); }
        break;
      }
      case "complete": {
        navMenu(completeItems());
        break;
      }
      case "ending": {
        A.endT++;
        if (A.endT > 60 && Input.hitAny(["Enter", "Space", "Escape"])) endStory();
        break;
      }
      case "pageturn": {
        A.turnT++;
        if (A.turnT > 60 && Input.hitAny(["Enter", "Space", "Escape"])) finishPageTurn();
        else if (A.turnT >= (A.turnPage === 1 ? 300 : 230)) finishPageTurn();
        break;
      }
    }
  }

  // ---------------------------------------------------------------- scenes
  const stars = [];
  {
    const rng = Render.mulberry(42);
    for (let i = 0; i < 120; i++) stars.push({ x: rng() * SCREEN_W, y: rng() * SCREEN_H * 0.75, p: rng() * 6, s: rng() < 0.15 ? 2 : 1 });
  }

  // The lighthouse as the title scene paints it. The page-two scene draws it again in teal for the reflection.
  function drawTowerShape(c, body, glass) {
    c.fillStyle = body;
    c.beginPath();
    c.moveTo(430, 262); c.lineTo(446, 150); c.lineTo(494, 150); c.lineTo(510, 262);
    c.closePath(); c.fill();
    c.fillRect(440, 136, 60, 14);
    c.fillRect(448, 100, 44, 36);
    c.fillStyle = glass;
    c.fillRect(454, 108, 32, 22);
    c.fillStyle = body;
    c.fillRect(468, 108, 4, 22);
    c.beginPath(); c.moveTo(444, 100); c.lineTo(470, 80); c.lineTo(496, 100); c.closePath(); c.fill();
  }

  function drawTitleScene() {
    const t = A.T;
    const g = ctx.createLinearGradient(0, 0, 0, SCREEN_H);
    g.addColorStop(0, "#050827");
    g.addColorStop(0.7, "#1d3566");
    g.addColorStop(1, "#2c4a80");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    for (const s of stars) {
      ctx.fillStyle = "rgba(255,255,255," + (0.35 + 0.45 * Math.sin(t * 0.03 + s.p)) + ")";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.fillStyle = "#f4ecc8";
    ctx.beginPath(); ctx.arc(588, 56, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,248,214,0.12)";
    ctx.beginPath(); ctx.arc(588, 56, 34, 0, Math.PI * 2); ctx.fill();
    // sea
    ctx.fillStyle = "#0a1535";
    ctx.fillRect(0, 262, SCREEN_W, SCREEN_H - 262);
    for (let i = 0; i < 26; i++) {
      const wy = 266 + (i * 7) % 90, wx = (i * 83 + t * (0.15 + (i % 3) * 0.1)) % (SCREEN_W + 40) - 20;
      ctx.fillStyle = "rgba(160,190,255," + (0.07 + (i % 4) * 0.02) + ")";
      ctx.fillRect(wx, wy, 14 + (i % 5) * 6, 1);
    }
    // beam
    const lx = 470, ly = 112;
    const a = t * 0.012;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const dir of [0, Math.PI]) {
      ctx.fillStyle = "rgba(255,240,180,0.07)";
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.cos(a + dir) * 900 - Math.sin(a + dir) * 90, ly + Math.sin(a + dir) * 140 * 0.5 + Math.cos(a + dir) * 20 - 40);
      ctx.lineTo(lx + Math.cos(a + dir) * 900 + Math.sin(a + dir) * 90, ly + Math.sin(a + dir) * 140 * 0.5 + 40);
      ctx.closePath();
      ctx.fill();
    }
    Render.glowAt(ctx, lx, ly, 90, "#ffe2a0", 0.35);
    ctx.restore();
    drawTowerShape(ctx, "#0b0f24", "#ffd88a");
    // rocks
    ctx.fillStyle = "#070a1a";
    ctx.beginPath();
    ctx.moveTo(360, SCREEN_H); ctx.lineTo(380, 262); ctx.lineTo(420, 256); ctx.lineTo(520, 256); ctx.lineTo(560, 270); ctx.lineTo(590, SCREEN_H);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, SCREEN_H); ctx.lineTo(0, 296); ctx.lineTo(70, 288); ctx.lineTo(150, 300); ctx.lineTo(210, SCREEN_H);
    ctx.closePath(); ctx.fill();
    // the spirit and an echo looking at the light
    Render.drawActor(ctx, 100, 272, Object.assign({ face: 1, st: 0, g: 1, t, sq: 0, vx: 0 }, Render.PLAYER_LOOK));
    const kinds = KIND_ORDER.slice(0, 7);
    const ek = kinds[Math.floor(t / 90) % kinds.length];
    const ecol = KINDS[ek].color;
    Render.drawActor(ctx, 126, 273, { face: 1, st: 0, g: 1, t, sq: 0, vx: 0, alpha: 0.7, cloak: Render.rgba(ecol, 0.5), cloakDark: Render.rgba(ecol, 0.28), eye: "#ffffff", flame: ecol, core: "#ffffff", emblem: ek });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    Render.glowAt(ctx, 106, 252, 26, "#ffb347", 0.25);
    Render.glowAt(ctx, 132, 252, 26, ecol, 0.25);
    ctx.restore();
  }

  // A dark, quiet water surface for a page that is still closed.
  function drawCalmWater(x, y, w, h) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#0b2230");
    g.addColorStop(1, "#050f1a");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < 22; i++) {
      const wy = y + 6 + ((i * 29) % (h - 12)), len = 40 + (i % 5) * 18;
      const wx = x + ((i * 97 + A.T * (0.1 + (i % 3) * 0.06)) % (w + len)) - len;
      const x1 = Math.max(x, wx), x2 = Math.min(x + w, wx + len);
      ctx.fillStyle = "rgba(127,208,192," + (0.05 + (i % 4) * 0.02) + ")";
      if (x2 > x1) ctx.fillRect(x1, wy + Math.round(Math.sin(A.T * 0.03 + i)), x2 - x1, 1);
    }
  }

  // The reflection is the tower painted once, then copied a row at a time with each row nudged sideways by a slow wave.
  let towerCv = null;
  function towerReflection() {
    if (towerCv) return towerCv;
    towerCv = document.createElement("canvas");
    towerCv.width = 120; towerCv.height = 200;
    const c = towerCv.getContext("2d");
    c.translate(-410, -70);
    drawTowerShape(c, "#1d6f7c", "#b8fff0");
    return towerCv;
  }

  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  // A new page begins. Page two sinks the view below the waterline of the night scene so the tower hangs upside down in
  // the water; page three lets the lit lamp swell with warm light.
  function drawPageTurn() {
    const T = A.turnT, two = A.turnPage === 1, pal = CHAPTERS[two ? 5 : 10].pal;
    // The titles sit where they miss the tower: under its reflection on page two, in the open sky on page three.
    const title = (p, n, name, cx, y) => {
      const a = clamp01((T - n) / 40), b = clamp01((T - n - 25) / 40);
      ctx.globalAlpha = a;
      Font.draw(ctx, p, cx, y, { scale: 2, color: "#aab7c4", align: "center" });
      ctx.globalAlpha = b;
      Font.draw(ctx, name, cx, y + 32, { scale: 4, color: pal.accent, align: "center" });
      ctx.globalAlpha = 1;
    };
    if (two) {
      const ease = (v) => v * v * (3 - 2 * v);
      const sink = 250 * ease(clamp01(T / 190)), mix = ease(clamp01((T - 20) / 100));
      ctx.save();
      ctx.translate(0, -sink);
      drawTitleScene();
      const g = ctx.createLinearGradient(0, 262, 0, 640);
      g.addColorStop(0, "#14707a");
      g.addColorStop(0.25, "#0d4a5c");
      g.addColorStop(1, "#031219");
      ctx.globalAlpha = mix;
      ctx.fillStyle = g;
      ctx.fillRect(0, 262, SCREEN_W, 380);
      const cv = towerReflection();
      ctx.globalAlpha = mix;
      for (let sy = 0; sy < 200; sy += 2) {
        const dx = Math.sin(sy * 0.2 + A.T * 0.05) * (1 + sy * 0.03);
        ctx.drawImage(cv, 0, sy, 120, 2, 410 + dx, 450 - sy, 120, 2);
      }
      ctx.globalAlpha = mix;
      for (let i = 0; i < 40; i++) {
        const wy = 268 + (i * 41) % 340, len = 20 + (i % 5) * 14, wx = (i * 83 + A.T * (0.2 + (i % 3) * 0.1)) % (SCREEN_W + 80) - 40;
        ctx.fillStyle = "rgba(127,240,224," + (0.06 + (i % 4) * 0.025) + ")";
        ctx.fillRect(wx, wy, len, 1);
      }
      ctx.fillStyle = "rgba(190,255,245,0.45)";
      ctx.fillRect(0, 262, SCREEN_W, 1);
      ctx.restore();
      ctx.globalAlpha = 1;
      dim(0.3 * clamp01((T - 150) / 40));
      title("PAGE TWO", 170, "THE REFLECTION", SCREEN_W / 2, 214);
    } else {
      drawTitleScene();
      const k = clamp01(T / 110);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      Render.glowAt(ctx, 470, 112, 100 + 180 * k, "#ffb860", 0.25 + 0.25 * k);
      Render.glowAt(ctx, 470, 112, 40 + 60 * k, "#fff4d0", 0.5 * k);
      const w = ctx.createLinearGradient(0, 120, 0, SCREEN_H);
      w.addColorStop(0, "rgba(255,190,110,0)");
      w.addColorStop(1, "rgba(255,170,90," + (0.12 * k) + ")");
      ctx.fillStyle = w;
      ctx.fillRect(0, 120, SCREEN_W, SCREEN_H - 120);
      ctx.restore();
      dim(0.3 * clamp01((T - 60) / 40));
      title("PAGE THREE", 80, "THE AFTERGLOW", 220, 60);
    }
    if (T > 60 && Math.floor(A.T / 30) % 2 === 0) Font.draw(ctx, touchOn() ? "TAP TO GO ON" : "PRESS ENTER", SCREEN_W / 2, SCREEN_H - 20, { scale: 1, color: "rgba(154,163,187,0.6)", align: "center" });
  }

  function drawPlainBg() {
    const g = ctx.createLinearGradient(0, 0, 0, SCREEN_H);
    g.addColorStop(0, "#0a0e22");
    g.addColorStop(1, "#18284a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    for (const s of stars) {
      ctx.fillStyle = "rgba(255,255,255," + (0.15 + 0.25 * Math.sin(A.T * 0.03 + s.p)) + ")";
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
  }

  function drawTitle(hits) {
    drawTitleScene();
    Font.draw(ctx, TITLE, 200, 30, { scale: 5, color: "#ffe9a8", align: "center" });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    Render.glowAt(ctx, 200, 50, 120, "#ffb347", 0.12);
    ctx.restore();
    Font.draw(ctx, "YOUR PAST SELVES CAN HELP", 200, 78, { scale: 1, color: "#aab8dd", align: "center" });
    menu(titleItems(), hits, 200, 150, 28);
    const tip = touchOn() ? fsTip() : null;
    if (tip) tip.forEach((ln, i) => Font.draw(ctx, ln, 200, SCREEN_H - 22 - (tip.length - 1 - i) * 12, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" }));
    else Font.draw(ctx, touchOn() ? "TAP TO CHOOSE" : "ARROWS OR WASD + ENTER   " + keyName(Input.bind.fullscreen[0]) + " FULLSCREEN", 200, SCREEN_H - 22, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
    Font.draw(ctx, "A GAME BY CUBICOBELUS", SCREEN_W - 8, SCREEN_H - 12, { scale: 1, color: "rgba(200,210,235,0.45)", align: "right" });
    const sx = totalStars(), lx = totalLanternsGot();
    if (sx || lx) Font.draw(ctx, "STARS " + sx + "/" + (gameLevels * 3) + "   LANTERNS " + lx + "/" + totalLanterns, 200, 96, { scale: 1, color: "#ffd35a", align: "center" });
  }

  // The diary: one page per page of levels. A found line shows in full, a missing one as question marks beside its level,
  // so the screen doubles as a list of where the lanterns are still hiding.
  function drawDiary(hits) {
    drawPlainBg();
    Font.draw(ctx, "DIARY", SCREEN_W / 2, 10, { scale: 3, color: "#ffe9a8", align: "center" });
    let tx = 12;
    PAGES.forEach((pg, k) => {
      const on = A.diaryPage === k, label = "PAGE " + (k + 1), w = Font.width(label, 1);
      const over = A.mouse.x >= tx - 4 && A.mouse.x < tx + w + 4 && A.mouse.y >= 4 && A.mouse.y < 20;
      if (on) {
        ctx.fillStyle = "rgba(255,233,168,0.14)";
        ctx.fillRect(tx - 4, 4, w + 8, 16);
        ctx.strokeStyle = "rgba(255,233,168,0.7)";
        ctx.lineWidth = 1;
        ctx.strokeRect(tx - 3.5, 4.5, w + 7, 15);
      }
      Font.draw(ctx, label, tx, 8, { scale: 1, color: on ? "#ffe9a8" : over ? "#c9d2ea" : "#6d7690", shadow: null });
      if (over && !on) { ctx.fillStyle = "rgba(201,210,234,0.6)"; ctx.fillRect(tx, 17, w, 1); }
      hits.push({ x: tx - 4, y: 4, w: w + 8, h: 16, i: 90 + k, act: () => { A.diaryPage = k; } });
      tx += w + 14;
    });
    Font.draw(ctx, PAGES[A.diaryPage].name, 12, 24, { scale: 1, color: "#ffe9a8", shadow: null });
    Font.draw(ctx, "FOUND " + diaryFound() + "/" + diaryTotal(), SCREEN_W - 10, 10, { scale: 1, color: "#ffd35a", align: "right" });
    const list = diaryEntries(A.diaryPage);
    let y = 52;
    if (!list.length) Font.draw(ctx, "NOTHING IS WRITTEN HERE YET.", SCREEN_W / 2, 150, { scale: 1, color: "#7c859b", align: "center" });
    list.forEach((i) => {
      const def = LEVELS[i], got = !!save.lanterns[i];
      Font.draw(ctx, levelNum[i], 40, y, { scale: 1, color: got ? CHAPTERS[def.chapter].pal.accent : "#4d5468", shadow: null });
      Render.drawLanternIcon(ctx, 82, y + 4, got);
      if (got) {
        Font.wrap(def.diary, 520, 1).forEach((l, k) => Font.draw(ctx, l, 96, y + k * 10, { scale: 1, color: "#e8dcb0", shadow: null }));
        y += Font.wrap(def.diary, 520, 1).length * 10 + 8;
      } else {
        Font.draw(ctx, "?  ?  ?", 96, y, { scale: 1, color: "#4d5468", shadow: null });
        y += 18;
      }
    });
    if (A.diaryPage === lastPage() && totalLanterns > 0 && totalLanternsGot() === totalLanterns) {
      Font.draw(ctx, LAST_LANTERN, SCREEN_W / 2, Math.max(y + 10, 300), { scale: 1, color: "#fff3b0", align: "center" });
    }
    if (!touchOn()) Font.draw(ctx, "LEFT AND RIGHT TURN THE PAGE   ESC BACK", SCREEN_W / 2, SCREEN_H - 16, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
    const bw = Font.width("BACK", 1), bx = SCREEN_W - 14 - bw, over = A.mouse.x >= bx - 6 && A.mouse.x < bx + bw + 6 && A.mouse.y >= SCREEN_H - 22 && A.mouse.y < SCREEN_H - 4;
    Font.draw(ctx, "BACK", bx, SCREEN_H - 16, { scale: 1, color: over ? "#ffe9a8" : "#aab2c5", shadow: null });
    hits.push({ x: bx - 6, y: SCREEN_H - 22, w: bw + 12, h: 18, i: 99, act: goTitle });
  }

  function slider(x, y, v, on) {
    for (let k = 0; k < 10; k++) {
      ctx.fillStyle = k < steps(v) ? (on ? "#ffe9a8" : "#9fa7b8") : "rgba(255,255,255,0.14)";
      ctx.fillRect(x + k * 9, y, 7, 10);
    }
  }

  function drawSettings(hits) {
    drawPlainBg();
    Font.draw(ctx, "SETTINGS", SCREEN_W / 2, 22, { scale: 3, color: "#ffe9a8", align: "center" });
    settingsItems().forEach((it, i) => {
      const y = 80 + i * 29, on = A.sel === i;
      const col = it.type === "danger" && resetArmed() ? "#ff8f8f" : on ? "#ffe9a8" : "#aab2c5";
      Font.draw(ctx, (on ? "> " : "  ") + it.label, 150, y, { scale: 2, color: col });
      if (it.type === "slider") slider(380, y + 2, it.get(), on);
      else if (it.type === "toggle") Font.draw(ctx, it.get() ? "ON" : "OFF", 380, y, { scale: 2, color: it.get() ? "#8fe39a" : "#ff8f8f" });
      hits.push({ x: 140, y: y - 4, w: 360, h: 24, i, act: it.act });
    });
    Font.draw(ctx, resetArmed() ? "THIS ERASES ALL TIMES, STARS, LANTERNS AND SETTINGS" : (touchOn() ? "" : "UP AND DOWN PICK   LEFT AND RIGHT CHANGE   ESC BACK"), SCREEN_W / 2, SCREEN_H - 24, { scale: 1, color: resetArmed() ? "#ff8f8f" : "rgba(200,210,235,0.5)", align: "center" });
  }

  function drawKeys(hits) {
    drawPlainBg();
    Font.draw(ctx, "KEYS", SCREEN_W / 2, 14, { scale: 3, color: "#ffe9a8", align: "center" });
    keyItems().forEach((it, i) => {
      const y = 48 + i * 22, on = A.sel === i;
      Font.draw(ctx, (on ? "> " : "  ") + it.label, 160, y, { scale: 1, color: on ? "#ffe9a8" : "#aab2c5" });
      if (it.name) {
        const waiting = A.rebind === it.name;
        Font.draw(ctx, waiting ? "PRESS A KEY" : Input.bind[it.name].map(keyName).join(" / "), 380, y, { scale: 1, color: waiting ? "#ff8f8f" : "#ffffff" });
      }
      hits.push({ x: 150, y: y - 4, w: 340, h: 18, i, act: it.act });
    });
    Font.draw(ctx, A.rebind ? "PRESS THE NEW KEY   ESC CANCELS" : "ENTER TO CHANGE A KEY   ESC BACK", SCREEN_W / 2, SCREEN_H - 22, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
  }

  function drawStarPips(x, y, i, size, gap) {
    const s = save.stars[i] || [false, false, false];
    for (let k = 0; k < 3; k++) {
      const px = x + k * (size + gap);
      ctx.fillStyle = s[k] ? "#ffd35a" : "rgba(255,255,255,0.12)";
      ctx.fillRect(px, y, size, size);
      if (s[k]) { ctx.fillStyle = "#fff3b0"; ctx.fillRect(px, y, size, 1); }
    }
  }

  // One level tile, 40 x 46: number, three star pips centred, the swap icon bottom left and the lantern bottom right.
  function drawTile(i, x, y, pal, lock) {
    const tw = 40, th = 46, sel = A.selLevel === i, open = isUnlocked(i);
    ctx.fillStyle = open ? "rgba(20,28,56,0.92)" : "rgba(14,16,28,0.9)";
    ctx.fillRect(x, y, tw, th);
    ctx.strokeStyle = sel ? "#ffe9a8" : open ? pal.accent : "#2b3042";
    ctx.lineWidth = sel ? 2 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);
    Font.draw(ctx, levelNum[i], x + 5, y + 5, { scale: 1, color: open ? "#ffffff" : "#4d5468", shadow: null });
    if (open) drawStarPips(x + 5, y + 20, i, 8, 3);
    if (!open) lock(x, y, "#4d5468");
    if (lanternLevels[i]) Render.drawLanternIcon(ctx, x + tw - 9, y + th - 8, !!save.lanterns[i]);
    if (LEVELS[i].swap) Render.drawSwapIcon(ctx, x + 9, y + th - 9, open ? "#ffffff" : "#4d5468");
  }

  // A page with a single tier (page three) shows its levels as two rows of five tiles, each the normal tile drawn at twice the size.
  function drawBigTier(hits, t, lock) {
    const pal = CHAPTERS[t].pal, lv = tierLevels[t], k = 2, bw = 40 * k, bh = 46 * k, bg = 16;
    const bx0 = Math.round((SCREEN_W - 5 * bw - 4 * bg) / 2), by0 = 42 + Math.round((268 - 2 * bh - bg) / 2);
    lv.forEach((i, n) => {
      const x = bx0 + (n % 5) * (bw + bg), y = by0 + Math.floor(n / 5) * (bh + bg);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(k, k);
      ctx.imageSmoothingEnabled = false;
      drawTile(i, 0, 0, pal, lock);
      ctx.restore();
      hits.push({ x, y, w: bw, h: bh, level: i });
    });
  }

  function drawSelect(hits) {
    drawPlainBg();
    Font.draw(ctx, "LEVELS", SCREEN_W / 2, 10, { scale: 3, color: "#ffe9a8", align: "center" });
    // Page tabs, top left. Q and E (or the page keys) turn the page.
    // One row of tabs with the current page's name under it. The current tab sits in a box; the one under the mouse
    // is underlined, so the tabs read as something to click.
    let tx = 12;
    PAGES.forEach((pg, k) => {
      const on = A.page === k, ty = 8, label = "PAGE " + (k + 1), open = pageOpen(k);
      // A closed page carries a little padlock after its label. When the page has only just opened the tab glows and
      // the padlock pops off and fades.
      const glowing = A.glowPage === k && A.glowT > 0, tw0 = Font.width(label, 1), full = tw0 + (open && !glowing ? 0 : 9);
      const over = A.mouse.x >= tx - 4 && A.mouse.x < tx + full + 4 && A.mouse.y >= ty - 4 && A.mouse.y < ty + 12;
      if (glowing) {
        const pulse = 0.5 + 0.5 * Math.sin(A.glowT * 0.25), fade = Math.min(1, A.glowT / 40);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = fade * (0.25 + 0.3 * pulse);
        ctx.fillStyle = "#ffe9a8";
        ctx.fillRect(tx - 7, ty - 7, full + 14, 22);
        ctx.restore();
      }
      if (on) {
        ctx.fillStyle = "rgba(255,233,168,0.14)";
        ctx.fillRect(tx - 4, ty - 4, full + 8, 16);
        ctx.strokeStyle = "rgba(255,233,168,0.7)";
        ctx.lineWidth = 1;
        ctx.strokeRect(tx - 3.5, ty - 3.5, full + 7, 15);
      }
      Font.draw(ctx, label, tx, ty, { scale: 1, color: !open ? "#3f465c" : on ? "#ffe9a8" : over ? "#c9d2ea" : "#6d7690", shadow: null });
      if (!open || glowing) {
        const t = glowing ? 130 - A.glowT : 0, px = tx + tw0 + 3, py = ty - 1 - (t > 20 ? (t - 20) * 0.25 : 0);
        ctx.save();
        ctx.globalAlpha = glowing ? Math.max(0, 1 - Math.max(0, t - 20) / 40) : 1;
        ctx.fillStyle = ctx.strokeStyle = glowing ? "#ffe9a8" : "#4d5468";
        ctx.fillRect(px, py + 5, 5, 4);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(px + 2.5, py + 5, 2, Math.PI, 0); ctx.stroke();
        ctx.restore();
      }
      if (over && !on && open) { ctx.fillStyle = "rgba(201,210,234,0.6)"; ctx.fillRect(tx, ty + 9, tw0, 1); }
      const hx = tx - 4;
      tx += full + 14;
      hits.push({ x: hx, y: ty - 4, w: full + 8, h: 16, i: 90 + k, locked: !open, act: () => { A.page = k; if (pageHasLevels(k)) { const f = firstOfPage(k); A.selLevel = f; A.syncSel = f; } } });
    });
    const pageShut = !pageOpen(A.page);
    Font.draw(ctx, pageShut ? "???" : PAGES[A.page].name, 12, 24, { scale: 1, color: pageShut ? "#3f465c" : "#ffe9a8", shadow: null });
    if (pageShut) {
      drawCalmWater(12, 42, SCREEN_W - 24, SCREEN_H - 100);
      Font.draw(ctx, A.page === 1 ? "FINISH PAGE ONE TO CROSS THE WATER" : "FINISH PAGE TWO TO SEE THE AFTERGLOW", SCREEN_W / 2, 150, { scale: 1, color: "#9fb8c0", align: "center" });
      if (!touchOn()) Font.draw(ctx, "ARROWS MOVE   Q E 1 2 3 OR CLICK FOR PAGES   ESC BACK", SCREEN_W / 2, SCREEN_H - 20, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
      return;
    }
    const pageTiers = tiersOnPage(A.page), soloTier = pageTiers.length === 1 && tierLevels[pageTiers[0]].length ? pageTiers[0] : -1;
    const lock = (x, y, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(x + 15, y + 22, 10, 8);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x + 20, y + 22, 3.5, Math.PI, 0); ctx.stroke();
    };
    if (soloTier >= 0) drawBigTier(hits, soloTier, lock);
    else {
      const tw = 40, th = 46, x0 = 150, gap = 3;
      const bonusX = x0 + 9 * (tw + gap) + 16;
      ctx.fillStyle = "rgba(200,210,235,0.12)";
      ctx.fillRect(bonusX - 9, 42, 1, (TIERS_PER_PAGE - 1) * 54 + th);
      tiersOnPage(A.page).forEach((t, row) => {
        const y = 42 + row * 54;
        const pal = CHAPTERS[t].pal;
        Font.draw(ctx, CHAPTERS[t].name, 12, y + 4, { scale: 1, color: pal.accent, alpha: tierLevels[t].length ? 1 : 0.6 });
        // A planned tier shows its missing levels as empty slots (nine levels and a bonus) until they exist.
        const ghosts = () => {
          const have = tierLevels[t].filter((i) => !LEVELS[i].bonus).length, hasBonus = tierLevels[t].some((i) => LEVELS[i].bonus);
          for (let n = have; n < 10; n++) {
            if (n === 9 && hasBonus) continue;
            const x = n === 9 ? bonusX : x0 + n * (tw + gap);
            ctx.fillStyle = "rgba(14,16,28,0.6)";
            ctx.fillRect(x, y, tw, th);
            ctx.strokeStyle = "#232838";
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);
            Font.draw(ctx, (t + 1) + "-" + (n + 1), x + 5, y + 5, { scale: 1, color: "#3a4054", shadow: null });
            lock(x, y, "#3a4054");
          }
        };
        if (!tierLevels[t].length) { ghosts(); return; }
        tierKinds[t].forEach((kind, k) => {
          if (Render.EMBLEMS[kind]) Render.slotIcon(ctx, 18 + k * 18, y + 26, kind, 0, true);
          else Render.drawSwapIcon(ctx, 22 + k * 18, y + 26, "#ffffff");
        });
        tierLevels[t].forEach((i, n) => {
          // Bonus levels stand apart in a column of their own at the right.
          const x = LEVELS[i].bonus ? bonusX : x0 + n * (tw + gap);
          drawTile(i, x, y, pal, lock);
          hits.push({ x, y, w: tw, h: th, level: i });
        });
        if (tierLevels[t].length < 10) ghosts();
      });
    }
    let line;
    if (!pageHasLevels(A.page)) {
      line = PAGES[A.page].name + "   LEVELS COMING SOON";
    } else {
      const L = LEVELS[A.selLevel];
      line = levelNum[A.selLevel] + "  " + L.name;
      if (!isUnlocked(A.selLevel)) line += L.bonus ? "   BONUS: " + tierStars(L.chapter) + "/" + L.bonus + " STARS IN " + CHAPTERS[L.chapter].name : "   LOCKED";
      else {
        if (L.bonus) line += "   BONUS";
        if (save.best[A.selLevel] !== undefined) line += "   BEST " + fmtExact(save.best[A.selLevel]);
        if (L.par) line += "   PAR " + fmtTime(L.par.t) + " / " + L.par.r + " ECHO" + (L.par.r === 1 ? "" : "ES");
      }
    }
    Font.draw(ctx, line, SCREEN_W / 2, SCREEN_H - 38, { scale: 1, color: "#e8e2d0", align: "center" });
    Font.draw(ctx, "STARS " + totalStars() + "/" + (gameLevels * 3) + "   LANTERNS " + totalLanternsGot() + "/" + totalLanterns, SCREEN_W - 10, 10, { scale: 1, color: "#ffd35a", align: "right" });
    if (!touchOn()) Font.draw(ctx, "ARROWS MOVE   ENTER PLAY   Q E 1 2 3 OR CLICK FOR PAGES   ESC BACK", SCREEN_W / 2, SCREEN_H - 20, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
  }

  function drawCard() {
    const c = A.cards[0];
    ctx.fillStyle = "#05060e";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const a = Math.min(1, A.cardT / 30);
    ctx.globalAlpha = a;
    if (c.type === "tier") {
      const ch = CHAPTERS[c.tier];
      Font.draw(ctx, "TIER " + (c.tier + 1), SCREEN_W / 2, 90, { scale: 1, color: "#8d96ad", align: "center" });
      Font.draw(ctx, ch.name, SCREEN_W / 2, 112, { scale: 4, color: ch.pal.accent, align: "center" });
      Font.draw(ctx, ch.line, SCREEN_W / 2, 170, { scale: 1, color: "#d9deec", align: "center" });
      (ch.story || []).forEach((l, i) => Font.draw(ctx, l, SCREEN_W / 2, 202 + i * 13, { scale: 1, color: "#9aa5c0", align: "center" }));
    } else {
      const info = c.kind === "swap" ? ABILITIES.swap : KINDS[c.kind];
      const color = info.color;
      Font.draw(ctx, c.kind === "swap" ? "NEW ABILITY, NOT AN ECHO" : "NEW ECHO", SCREEN_W / 2, 60, { scale: 1, color: "#8d96ad", align: "center" });
      const pat = Render.EMBLEMS[c.kind];
      if (pat) {
        ctx.fillStyle = color;
        for (let r = 0; r < 5; r++) for (let k = 0; k < 5; k++) if (pat[r][k] === "#") ctx.fillRect(SCREEN_W / 2 - 25 + k * 10, 84 + r * 10, 10, 10);
      } else {
        ctx.save();
        ctx.translate(SCREEN_W / 2, 108);
        ctx.scale(6, 6);
        Render.drawSwapIcon(ctx, 0, 0, color);
        ctx.restore();
      }
      Font.draw(ctx, info.name, SCREEN_W / 2, 150, { scale: 4, color, align: "center" });
      const blurb = c.kind === "swap" ? (touchOn() ? "TAP SWAP" : "PRESS " + keyName(Input.bind.swap[0])) + " TO TRADE PLACES WITH THE SELECTED ECHO, OF ANY KIND. IT TAKES YOUR SPOT. ONLY SOME LEVELS SWITCH IT ON: THEY SHOW THE SWAP SIGN IN THE LEVEL SELECT AND NEXT TO THE LEVEL NAME." : info.blurb;
      Font.wrap(blurb, 420, 1).forEach((l, i) => Font.draw(ctx, l, SCREEN_W / 2, 200 + i * 12, { scale: 1, color: "#ffe9a8", align: "center" }));
    }
    if (A.cardT > 30 && Math.floor(A.T / 30) % 2 === 0) Font.draw(ctx, touchOn() ? "TAP TO GO ON" : "PRESS ENTER", SCREEN_W / 2, 300, { scale: 1, color: "#9aa3bb", align: "center" });
    ctx.globalAlpha = 1;
  }

  // Under a menu (pause, level complete) the level is drawn bare: no hud, title or hint showing through the dim.
  function drawPlay(under) {
    Render.world(ctx, A.T);
    if (under) {
      if (G.won) { ctx.fillStyle = "rgba(255,244,200," + Math.min(0.55, G.winT / 90) + ")"; ctx.fillRect(0, 0, SCREEN_W, SCREEN_H); }
      return;
    }
    Render.hud(ctx, A.T, levelNum[A.idx]);
    if (A.introT < 120) {
      const a = A.introT < 20 ? A.introT / 20 : Math.max(0, 1 - (A.introT - 70) / 50);
      if (a > 0) {
        Font.draw(ctx, levelNum[A.idx], SCREEN_W / 2, 96, { scale: 2, color: "#9aa3bb", align: "center", alpha: a });
        Font.draw(ctx, LEVELS[A.idx].name, SCREEN_W / 2, 118, { scale: 4, color: "#ffe9a8", align: "center", alpha: a });
        if (LEVELS[A.idx].swap) Font.draw(ctx, "SWAP ON: " + (touchOn() ? "THE SWAP BUTTON" : keyName(Input.bind.swap[0])) + " TRADES PLACES WITH THE SELECTED ECHO", SCREEN_W / 2, 150, { scale: 1, color: "#ffffff", align: "center", alpha: a });
      }
    }
    const L = G.L;
    // Hints pop up on their own only in the first tier and on levels that unlock an echo; elsewhere you ask for one.
    const autoHint = !!L.def.unlock || !!L.def.autoHint || L.chapter === 0;
    const hintOn = A.hintForce > 0 || (autoHint && A.hintT > 90 && A.hintT < 90 + 720 && L.hint);
    if (hintOn && L.hint) {
      const lines = Font.wrap(hintText(touchOn() && L.touchHint ? L.touchHint : L.hint), 380, 1);
      const h = lines.length * 10 + 8, w = 392;
      const fadeIn = Math.min(1, (A.hintT - 90) / 20), fadeOut = A.hintForce > 0 ? 1 : Math.max(0, Math.min(1, (90 + 720 - A.hintT) / 30));
      const a = A.hintForce > 0 ? 1 : Math.min(fadeIn, fadeOut);
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(5,6,14,0.78)";
      ctx.fillRect((SCREEN_W - w) / 2, 28, w, h);
      lines.forEach((l, i) => Font.draw(ctx, l, SCREEN_W / 2, 32 + i * 10, { scale: 1, color: "#ffe9a8", align: "center", shadow: null }));
      ctx.globalAlpha = 1;
    } else if (L.hint && !touchOn() && (A.hintT >= 90 + 720 || (!autoHint && A.hintT > 90))) {
      Font.draw(ctx, keyName(Input.bind.hint[0]) + " HINT", SCREEN_W - 8, 18, { scale: 1, color: "rgba(220,226,240,0.35)", align: "right", shadow: null });
    }
    // A player stuck on one level is pointed at the help once: a hint after five minutes (unless one was asked for),
    // the solution map after ten. The clock is this visit's play time, so pauses do not count and a restart does not reset it.
    if (!hintOn && !G.won) {
      const NUDGE_HINT = 5 * 3600, NUDGE_MAP = 10 * 3600, NUDGE_LEN = 480;
      let msg = null, t0 = 0;
      if (hasSolMap() && A.hintT >= NUDGE_MAP && A.hintT < NUDGE_MAP + NUDGE_LEN) {
        msg = touchOn() ? "STUCK? THE MENU HAS A SOLUTION MAP" : "STUCK? THE " + keyName(Input.bind.pause[0]) + " MENU HAS A SOLUTION MAP"; t0 = NUDGE_MAP;
      } else if (L.hint && !A.askedHint && A.hintT >= NUDGE_HINT && A.hintT < NUDGE_HINT + NUDGE_LEN) {
        msg = touchOn() ? "STUCK? THE MENU HAS A HINT" : "STUCK? PRESS " + keyName(Input.bind.hint[0]) + " FOR A HINT"; t0 = NUDGE_HINT;
      }
      if (msg) {
        const k = A.hintT - t0, w = Font.width(msg, 1) + 16;
        ctx.globalAlpha = Math.min(1, k / 20, (NUDGE_LEN - k) / 30);
        ctx.fillStyle = "rgba(5,6,14,0.78)";
        ctx.fillRect(Math.round((SCREEN_W - w) / 2), 28, w, 16);
        Font.draw(ctx, msg, SCREEN_W / 2, 32, { scale: 1, color: "#ffe9a8", align: "center", shadow: null });
        ctx.globalAlpha = 1;
      }
    }
    if (G.won) {
      ctx.fillStyle = "rgba(255,244,200," + Math.min(0.55, G.winT / 90) + ")";
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
  }

  function dim(a) {
    ctx.fillStyle = "rgba(4,5,12," + a + ")";
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  }

  function drawPause(hits) {
    drawPlay(true);
    dim(0.7);
    Font.draw(ctx, "PAUSED", SCREEN_W / 2, 70, { scale: 4, color: "#ffe9a8", align: "center" });
    Font.draw(ctx, levelNum[A.idx] + "  " + LEVELS[A.idx].name, SCREEN_W / 2, 110, { scale: 1, color: "#c9d0e2", align: "center" });
    menu(pauseItems(), hits, SCREEN_W / 2, 140, 28);
    if (!touchOn()) Font.draw(ctx, keyName(Input.bind.pause[0]) + " TO RESUME   " + keyName(Input.bind.fullscreen[0]) + " FULLSCREEN", SCREEN_W / 2, SCREEN_H - 24, { scale: 1, color: "rgba(200,210,235,0.5)", align: "center" });
  }

  function drawComplete(hits) {
    drawPlay(true);
    dim(0.7);
    const r = A.result || { time: 0, deaths: 0, echoes: 0, newBest: false, earned: [true, false, false], lantern: false, par: { t: 0, r: 0 } };
    const def = LEVELS[A.idx];
    Font.draw(ctx, "LEVEL COMPLETE", SCREEN_W / 2, 50, { scale: 4, color: "#ffe9a8", align: "center" });
    Font.draw(ctx, levelNum[A.idx] + "  " + def.name, SCREEN_W / 2, 90, { scale: 1, color: "#c9d0e2", align: "center" });
    // three stars: finished, under par time, within par echoes
    const labels = ["FINISHED", "PAR " + fmtTime(r.par.t), "PAR " + r.par.r + " ECHO" + (r.par.r === 1 ? "" : "ES")];
    for (let k = 0; k < 3; k++) {
      const cx = SCREEN_W / 2 - 110 + k * 110;
      ctx.fillStyle = r.earned[k] ? "#ffd35a" : "rgba(255,255,255,0.14)";
      ctx.fillRect(cx - 9, 108, 18, 18);
      if (r.earned[k]) { ctx.fillStyle = "#fff3b0"; ctx.fillRect(cx - 9, 108, 18, 3); }
      Font.draw(ctx, labels[k], cx, 132, { scale: 1, color: r.earned[k] ? "#ffe9a8" : "#7c859b", align: "center" });
    }
    Font.draw(ctx, "TIME " + fmtExact(r.time) + "     ECHOES " + r.echoes + "     DEATHS " + r.deaths, SCREEN_W / 2, 152, { scale: 1, color: "#ffffff", align: "center" });
    if (r.newBest) Font.draw(ctx, "NEW BEST", SCREEN_W / 2, 168, { scale: 1, color: "#8fe39a", align: "center" });
    let menuY = 212;
    if (lanternLevels[A.idx]) {
      Render.drawLanternIcon(ctx, SCREEN_W / 2 - 38, 187, r.lantern || !!save.lanterns[A.idx]);
      Font.draw(ctx, r.lantern ? "LANTERN FOUND" : save.lanterns[A.idx] ? "LANTERN HAD" : "LANTERN MISSED", SCREEN_W / 2 - 26, 183, { scale: 1, color: r.lantern ? "#ffd35a" : "#7c859b" });
      // The keeper's diary line that this lantern holds.
      if (def.diary && (r.lantern || save.lanterns[A.idx])) {
        const lines = Font.wrap(def.diary, 440, 1);
        lines.forEach((l, i) => Font.draw(ctx, l, SCREEN_W / 2, 199 + i * 10, { scale: 1, color: "#e8dcb0", align: "center" }));
        menuY = 212 + lines.length * 10 + 4;
      }
      if (r.lastLantern) {
        const y = menuY - 10;
        Font.draw(ctx, "EVERY LANTERN FOUND", SCREEN_W / 2, y, { scale: 1, color: "#ffd35a", align: "center" });
        Font.wrap(LAST_LANTERN, 440, 1).forEach((l, i) => Font.draw(ctx, l, SCREEN_W / 2, y + 12 + i * 10, { scale: 1, color: "#fff3b0", align: "center" }));
        menuY += 12 + Font.wrap(LAST_LANTERN, 440, 1).length * 10 + 4;
      }
    }
    menu(completeItems(), hits, SCREEN_W / 2, menuY, 26);
  }

  function drawEnding() {
    drawTitleScene();
    dim(0.55);
    const spec = A.story || ENDING, final = spec === ENDING;
    const a = Math.min(1, A.endT / 90);
    ctx.globalAlpha = a;
    Font.draw(ctx, spec.title, SCREEN_W / 2, 40, { scale: 3, color: "#ffe9a8", align: "center" });
    spec.lines.forEach((l, i) => Font.draw(ctx, l, SCREEN_W / 2, 96 + i * 14, { scale: 1, color: "#e5e9f5", align: "center" }));
    if (final) {
      Font.draw(ctx, "THANK YOU FOR PLAYING", SCREEN_W / 2, 252, { scale: 1, color: "#ffe9a8", align: "center" });
      Font.draw(ctx, "STARS " + totalStars() + "/" + (gameLevels * 3) + "   LANTERNS " + totalLanternsGot() + "/" + totalLanterns, SCREEN_W / 2, 268, { scale: 1, color: "#ffd35a", align: "center" });
      if (totalLanterns > 0 && totalLanternsGot() === totalLanterns) Font.draw(ctx, LAST_LANTERN, SCREEN_W / 2, 286, { scale: 1, color: "#fff3b0", align: "center" });
    }
    if (A.endT > 60 && Math.floor(A.T / 30) % 2 === 0) Font.draw(ctx, touchOn() ? "TAP TO GO ON" : "PRESS ENTER", SCREEN_W / 2, SCREEN_H - 30, { scale: 1, color: "#9aa3bb", align: "center" });
    ctx.globalAlpha = 1;
  }

  function render() {
    A.hits = [];
    ctx.imageSmoothingEnabled = false;
    switch (A.state) {
      case "title": drawTitle(A.hits); break;
      case "start": drawStart(); break;
      case "settings": drawSettings(A.hits); break;
      case "diary": drawDiary(A.hits); break;
      case "keys": drawKeys(A.hits); break;
      case "select": drawSelect(A.hits); break;
      case "chapter": drawCard(); break;
      case "play": drawPlay(); break;
      case "pause": drawPause(A.hits); break;
      case "solmap": Render.solutionMap(ctx, SOLMAP[LEVELS[A.idx].name], A.T); break;
      case "complete": drawComplete(A.hits); break;
      case "ending": drawEnding(); break;
      case "pageturn": drawPageTurn(); break;
    }
    if (A.toast && A.T - A.toast.t < 240) {
      const a = Math.min(1, (240 - (A.T - A.toast.t)) / 40);
      const w = Font.width(A.toast.text, 1) + 20;
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(5,6,14,0.85)";
      ctx.fillRect((SCREEN_W - w) / 2, SCREEN_H - 27, w, 18);
      Font.draw(ctx, A.toast.text, SCREEN_W / 2, SCREEN_H - 22, { scale: 1, color: "#ffe9a8", align: "center", shadow: null });
      ctx.globalAlpha = 1;
    }
    drawEscRing(ctx);
    tintStrips();
    if (A.fade > 0) {
      ctx.fillStyle = "rgba(0,0,0," + A.fade + ")";
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    // A hand over anything that can be clicked, worked out every frame so it follows screen changes under a still mouse.
    const m = A.mouse, over = A.hits.some((h) => (h.act || h.level !== undefined) && m.x >= h.x && m.x < h.x + h.w && m.y >= h.y && m.y < h.y + h.h);
    const cur = A.state === "play" ? "none" : over || A.state === "start" ? "pointer" : "";
    if (canvas.style.cursor !== cur) canvas.style.cursor = cur;
  }

  // ---------------------------------------------------------------- pointer
  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * SCREEN_W / r.width, y: (e.clientY - r.top) * SCREEN_H / r.height };
  }

  canvas.addEventListener("mousemove", (e) => {
    const p = toCanvas(e);
    A.mouse = p;
    for (const h of A.hits) {
      if (p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h) {
        if (h.level !== undefined) A.selLevel = h.level; else if (!A.rebind) A.sel = h.i;
      }
    }
  });

  canvas.addEventListener("mousedown", (e) => {
    Sfx.resume();
    const p = toCanvas(e);
    if (A.state === "start") { if (e.button === 0) leaveStart(!(p.y > SCREEN_H - 36 && !coarse())); return; }
    for (const h of A.hits) {
      if (p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h) {
        if (A.fadeTarget === 1 || A.rebind) return;
        if (h.locked) { Sfx.play("nope"); return; }
        if (h.level !== undefined) {
          A.selLevel = h.level;
          if (isUnlocked(h.level)) { Sfx.play("ok"); startLevel(h.level); } else Sfx.play("nope");
        } else if (h.act) {
          A.sel = h.i;
          Sfx.play("ok");
          const clicked = menuItemFor(A.state, h.i);
          if (clicked && clicked.fs) enterFullscreen();
          else if (clicked && clicked.fsToggle) toggleFullscreen();
          h.act();
        }
        return;
      }
    }
    // A click records and stops too, for keyboards that cannot register SCREEN_W, D and E together.
    if (A.state === "play" && e.button === 0) Input.pressed.Mouse0 = true;
    if (A.state === "solmap") { A.state = "pause"; Sfx.play("ui"); }
    if (A.state === "chapter" && A.cardT > 30) nextCard();
    if (A.state === "ending" && A.endT > 60) endStory();
    if (A.state === "pageturn" && A.turnT > 60) finishPageTurn();
  });

  // On the start screen a click in the strips beside the game counts too.
  document.addEventListener("mousedown", (e) => { if (A.state === "start" && e.button === 0 && e.target !== canvas) { Sfx.resume(); leaveStart(true); } });

  // ---------------------------------------------------------------- fullscreen
  // Browsers only allow fullscreen from a key press or click, so it is requested straight from the event handlers.
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;

  // Chrome and Edge can hand Esc to the page while fullscreen, so one tap of Esc leaves fullscreen like F does.
  // When the lock works (Chrome, Edge), a tap of Esc stays the game's (pause, back) and the browser leaves fullscreen
  // when Esc is held. Elsewhere Esc leaves fullscreen, and leaving it mid-level pauses.
  let escLocked = false;
  function lockEsc() {
    try {
      if (navigator.keyboard && navigator.keyboard.lock) return navigator.keyboard.lock(["Escape"]).then(() => { escLocked = true; }).catch(() => { /* not allowed */ });
    } catch (e) { /* not supported */ }
    return Promise.resolve();
  }

  function unlockEsc() {
    try {
      escLocked = false;
      if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock();
    } catch (e) { /* not supported */ }
  }

  function enterFullscreen() {
    if (fsElement()) return;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      const p = req.call(el);
      if (p && p.then) {
        p.then(() => lockEsc()).then(() => {
          const f = keyName(Input.bind.fullscreen[0]);
          A.toast = { text: escLocked ? "HOLD ESC OR PRESS " + f + " TO LEAVE FULLSCREEN" : "PRESS " + f + " OR ESC TO LEAVE FULLSCREEN", t: A.T };
        }).catch(() => { /* refused: stay windowed */ });
      }
    } catch (e) { /* refused: stay windowed */ }
  }

  function exitFullscreen() {
    try {
      const ex = document.exitFullscreen || document.webkitExitFullscreen;
      const p = ex.call(document);
      if (p && p.catch) p.catch(() => { /* ignore */ });
    } catch (e) { /* ignore */ }
  }

  function toggleFullscreen() {
    if (!fsElement()) enterFullscreen(); else exitFullscreen();
  }

  // The menu item under the cursor for the screens that have a fullscreen entry. Called from the key and click
  // handlers themselves, because browsers only allow fullscreen straight from a user action.
  function menuItemFor(state, i) {
    const items = state === "title" ? titleItems() : state === "pause" ? pauseItems() : state === "settings" ? settingsItems() : null;
    return items ? items[i] : null;
  }

  // Holding Esc in fullscreen fills a small ring of dots at the top middle; when it is full the game leaves fullscreen
  // itself (before the browser's own, longer hold), so the player can see how long to hold.
  const ESC_HOLD = 900, ESC_SHOW = 150;
  let escDownAt = 0;
  window.addEventListener("keyup", (e) => { if (e.code === "Escape") escDownAt = 0; });
  window.addEventListener("blur", () => { escDownAt = 0; });
  function drawEscRing(ctx) {
    if (!escDownAt || !fsElement()) { escDownAt = 0; return; }
    const held = performance.now() - escDownAt;
    if (held >= ESC_HOLD) { escDownAt = 0; exitFullscreen(); return; }
    if (held < ESC_SHOW) return;
    const k = (held - ESC_SHOW) / (ESC_HOLD - ESC_SHOW), n = 12, cx = SCREEN_W / 2, cy = 16;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i / n * Math.PI * 2;
      ctx.fillStyle = i < Math.ceil(k * n) ? "#ffe9a8" : "rgba(200,210,235,0.3)";
      ctx.fillRect(Math.round(cx + Math.cos(a) * 7) - 1, Math.round(cy + Math.sin(a) * 7) - 1, 2, 2);
    }
  }

  window.addEventListener("keydown", (e) => {
    Sfx.resume();
    if (e.code === "Escape" && !e.repeat && escLocked && fsElement()) escDownAt = performance.now();
    if (e.repeat || A.rebind) return;
    if (A.state === "start") {
      // Only a plain key starts: browser shortcuts (Ctrl+R, F5, F12), modifiers and media keys are left alone.
      if (e.code === "Escape") leaveStart(false);
      else if (!e.ctrlKey && !e.metaKey && !e.altKey && /^(Key|Digit|Arrow|Numpad)|^(Space|Enter)$/.test(e.code)) leaveStart(true);
      return;
    }
    // M mutes on every screen, unless the player has bound M to a game action.
    if (e.code === "KeyM" && !Object.values(Input.bind).some((codes) => codes.includes("KeyM"))) { toggleSound(); return; }
    if (Input.bind.fullscreen.includes(e.code)) { toggleFullscreen(); return; }
    if (e.code === "Escape" && fsElement() && !escLocked) {
      Input.pressed.Escape = false;
      exitFullscreen();
      return;
    }
    if (A.fadeTarget !== 1 && (e.code === "Enter" || e.code === "Space" || e.code === "NumpadEnter")) {
      const it = menuItemFor(A.state, A.sel);
      if (it && it.fs) enterFullscreen();
      else if (it && it.fsToggle) toggleFullscreen();
    }
  });

  // Scales are worked out in real screen pixels (a 125% Windows display is 1.25 of them per CSS pixel). A whole number
  // keeps every game pixel the same size, so the scale snaps down to one when that loses less than a tenth of the room.
  function fit() {
    const dpr = window.devicePixelRatio || 1, w = window.innerWidth * dpr, h = window.innerHeight * dpr;
    let s = Math.min(w / SCREEN_W, h / SCREEN_H);
    if (s >= 1 && Math.floor(s) / s >= 0.9) s = Math.floor(s);
    canvas.style.width = (SCREEN_W * s / dpr) + "px";
    canvas.style.height = (SCREEN_H * s / dpr) + "px";
  }
  window.addEventListener("resize", fit);
  fit();
  if (wantsStart()) A.state = "start";

  // In a window the game sits in a box. The strips around it take the scene's own sky, darkened, so they read as part
  // of the picture instead of black bars. The page style is only touched when the colours change.
  const dimHex = (h, k) => "rgb(" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * k)).join(",") + ")";
  const PLAY_STATES = ["play", "pause", "complete", "chapter", "solmap"];
  const PLAIN_STATES = ["settings", "diary", "keys", "select"];
  let stripBg = "";
  function tintStrips() {
    let top = "#050827", bot = "#2c4a80"; // the title sky
    if (PLAY_STATES.includes(A.state) && LEVELS[A.idx]) { const p = CHAPTERS[LEVELS[A.idx].chapter].pal; top = p.bg1; bot = p.bg2; }
    else if (PLAIN_STATES.includes(A.state)) { top = "#0a0e22"; bot = "#18284a"; }
    const bg = "linear-gradient(" + dimHex(top, 0.6) + "," + dimHex(bot, 0.6) + ")";
    if (bg !== stripBg) { stripBg = bg; document.body.style.background = bg; }
  }

  // Leaving fullscreen with Esc never reaches the game, so pause instead of losing the moment.
  function onFullscreenChange() {
    fit();
    if (!fsElement()) unlockEsc();
    if (!fsElement() && A.state === "play" && !G.won) { A.state = "pause"; A.sel = 0; }
  }
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);

  // ---------------------------------------------------------------- loop
  let last = performance.now(), acc = 0, frameErrors = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    // A thrown error must not end the loop: before this, one bad frame froze the screen on a half-painted picture.
    try {
      while (acc >= DT) {
        if (!window.__manual) update();
        acc -= DT;
      }
      render();
    } catch (e) {
      acc = 0;
      if (frameErrors++ < 5) console.error(e);
    }
    requestAnimationFrame(frame);
  }

  const startIdx = params.has("level") ? Math.max(0, Math.min(LEVELS.length - 1, Number(params.get("level")) || 0)) : -1;
  if (startIdx >= 0) startLevel(startIdx, true);
  A.fade = 0;
  requestAnimationFrame(frame);

  return { SAVE_VERSION, state: A, startLevel, update, render, save, isUnlocked, levelNum };
})();
