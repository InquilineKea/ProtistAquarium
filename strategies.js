"use strict";

// Short-lived responses to actual meals and failed encounters. The patch is
// a local search center, not a map of food the cell has never encountered.
const Strategies = (() => {
  const {abs, atan2, hypot, min, max} = Math;

  function meal(world, c, prey) {
    if (c.s.name === "Vorticella") c.poorSite = 0;
    if (c.s.hunter && c.failedDiet && prey.id) {
      if (c.failedDiet !== prey.s && c.age < c.cautionUntil && c.energy > 0.25) {
        world.contacts.note("switches", c, prey, "switched prey to", `A recent encounter with ${c.failedDiet.name} failed. The new prey was ingested.`);
        world.record(c, `switched from ${c.failedDiet.name} to ${prey.s.name}`);
      }
      c.failedDiet = null;
    }
    if (!prey.s.bacterium || !c.s.speed || c.s.hunter || c.s.bottom) return;
    const patch = c.patch;
    const same = patch && c.age < patch.until && hypot(prey.x - patch.x, prey.y - patch.y) <= 48;
    if (same && patch.returning) {
      c.revisits++;
      world.contacts.note("revisits", c, null, "fed on return", "After moving away, the grazer ate bacteria within 48 micrometers of its previous meal site.");
      world.record(c, "fed again at a revisited patch");
    }
    const hits = same ? min(5, patch.hits + 1) : 1;
    c.patch = {x: prey.x, y: prey.y, hits, until: c.age + 5 + 3 * hits, returning: false, empty: 0};
  }

  function miss(c, prey) {
    if (!prey?.id || !c.s.hunter || c.s.specialist || c.s.anchor) return;
    c.failedDiet = prey.s;
    c.cautionUntil = c.age + 14;
  }

  function search(c, dt) {
    const p = c.patch;
    if (!p) return null;
    const d = hypot(c.x - p.x, c.y - p.y);
    if (c.age >= p.until || d > 340 || p.empty > 1.6) {
      c.patch = null;
      return null;
    }
    if (c.fear || c.burst || c.reverse || c.gut > 0 || c.chase || c.leaf || c.patches >= 3) return null;
    const angle = atan2(p.y - c.y, p.x - c.x);
    if (d > 48) {
      p.returning = true;
      c.activity = "Returning to feeding patch";
      return angle;
    }
    if (!c.patches) p.empty += dt;
    c.activity = "Searching around last meal";
    return angle + (c.id % 2 ? 1 : -1) * 1.25;
  }

  function reassess(world, c, dt) {
    if (c.dispersal || c.division || c.heldBy || c.cyst) return;
    const poor = !c.mealBags.length && c.gut <= 0;
    c.poorSite = max(0, c.poorSite + dt * (poor ? 1 : -2));
    if (c.poorSite < 12 || c.energy > 0.51 || c.atp < 0.35) return;
    c.poorSite = 0;
    c.dispersal = dt;
    c.atp -= 0.13;
    c.a = c.phase % Math.PI - Math.PI;
    c.ext = 1;
    c.chase = null;
    c.departure = {x: c.ax, y: c.ay};
    world.contacts.note("departures", c, null, "left its stalk", "Low reserves and sustained food shortage triggered a swimming stage.");
  }

  function site(w, c) {
    // Compare nearby exposed bed with conditioned, oxygenated surfaces.
    let best = -Infinity, target = c.x;
    for (let j = -3; j <= 3; j++) {
      const x = max(c.r + 26, min(w.nx * w.dx - c.r - 26, c.x + j * w.dx));
      const column = Math.floor(x / w.dx);
      const i = column + w.surfaceDepth(column) * w.nx, bed = i + w.nx;
      const film = w.biofilm[bed] + w.eps[bed];
      const score = w.o[i] + 0.55 * film / (0.1 + film) - 0.008 * hypot(w.u[i], w.v[i]) -
        0.026 * abs(j) - (c.departure && abs(c.departure.x - x) < 65 ? 0.7 : 0);
      if (score > best) { best = score; target = x; }
    }
    return {x: target, score: best};
  }

  return {meal, miss, search, reassess, site};
})();

if (typeof module !== "undefined") module.exports = Strategies;
