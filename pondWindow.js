"use strict";

// A local refinement of a paused pond. The window is a working copy, never
// a second inventory. Commit the differences once, when leaving the lens.
const PondWindow = (() => {
  const pond = typeof module === "undefined" ? Pond : require("./pond.js");
  const lake = typeof module === "undefined" ? Limnology : require("./limnology.js");
  const chamber = typeof module === "undefined" ? Chamber : require("./chamber.js");
  const micro = typeof module === "undefined" ? Microcosm : require("./microcosm.js");
  const cycles = typeof module === "undefined" ? LifeCycles : require("./lifeCycles.js");
  const life = typeof module === "undefined" ? CellLife : require("./physiology.js");
  const {min, max, floor} = Math;
  const kinds = new Map(chamber.species.slice(0, 5).map(s => [s.name, s]));
  const supported = s => kinds.has(s.name);
  const available = c => c && supported(c.s) && !c.dead && !c.plastic && !c.mate && !c.heldBy &&
    !c.held && !c.cyst && !c.infection && !c.division && !c.stun && !c.carrier && !c.broodC &&
    !c.partnerC && (c.id || c.samples);

  function open(world, chosen, sample = -1) {
    if (!available(chosen) || !(chosen.id ? world.cells : world.food).includes(chosen)) return;
    if (!chosen.id && sample < 0) sample = 31 - Math.clz32(chosen.live);
    if (!chosen.id && !(chosen.live & 1 << sample)) return;
    const t = new chamber.Tank(909 + world.tick + world.section * 7919, {window: true, grid: true,
      current: world.current, light: world.sun});
    const left = pond.clamp(chosen.x - chamber.W / 2, 0, pond.W - chamber.W);
    const w = world.water, groups = [];
    t.slots = max(0, world.limits.cells - world.cells.length);
    t.serial = 13000000;
    let focus;
    function include(p) {
      const s = kinds.get(p.s.name);
      const origin = groups.length;
      const group = {p, alive: [], initial: []};
      groups.push(group);
      for (let k = 0; k < (p.id ? 1 : p.points.length / micro.stride); k++) {
        if (!p.id && !(p.live & 1 << k)) continue;
        const q = p.id ? p : micro.position(p, k, pond.ground, {});
        const z = p.windowDepth ?? (chamber.D * (0.15 + 0.7 * t.rand()));
        const x = q.x - left, y = q.y * chamber.bed(x, z) / pond.ground(q.x);
        const c = t.spawn(s, {x, y, z});
        c.origin = origin;
        c.a = q.a; c.age = p.age;
        c.mass = p.id ? p.body + p.energy : p.mass / p.samples;
        if (!p.id) c.quota = p.s.benthic ? 0.005 : 0.0045;
        else {
          c.id = p.id; c.lineage = p.lineage; c.gen = p.gen; c.parent = p.parent;
          c.born = p.born; c.pace = p.pace; c.meals = p.meals; c.offspring = p.offspring;
          c.quota = p.body + 0.56;
          c.gut.mass = lake.organic(p) - c.mass;
        }
        c.sample = k;
        group.initial.push(c);
        if (p === chosen && (p.id || k === sample)) focus = c;
      }
    }
    include(chosen);
    for (const p of [...world.cells, ...world.food]) {
      if (p === chosen || p.x < left || p.x > left + chamber.W || !available(p)) continue;
      if (t.cells.length + (p.samples || 1) <= 1200) include(p);
    }
    // Map each depth slab to a distinct nearby column in the 2D patch.
    // Pool only the matching amounts of available C/N/P for photosynthesis.
    const sites = new Set();
    for (let j = 0; j < t.water.length; j++) {
      const x = left + 40 + 200 * (j % 16) + floor(j / 144) * 30;
      const y = (floor(j / 16) % 9 + 0.5) * pond.ground(x) / 9;
      const i = w.cell(x, y), a = t.water[j];
      a.pondIndex = i;
      if (sites.has(i)) throw Error("Overlapping pond samples");
      sites.add(i);
      a.mass = w.carbon[i]; a.oxygen = w.o[i];
      a.quota = min(0.012, w.dic[i], w.phosphate[i] / lake.P, (w.n[i] + w.ammonium[i]) / lake.N);
      t.minerals.mass += a.quota;
    }
    const reserve = t.minerals.mass;
    t.initial = t.inventory().total;
    t.mark(focus);
    return {tank: t, world, focus, groups, reserve, left, tick: world.tick, closed: false};
  }

  function commit(win, selection = win.focus) {
    const {world, tank, groups, left, reserve} = win;
    if (win.closed || world.tick !== win.tick) throw Error("Pond window is stale");
    const inventory = tank.inventory();
    if (Math.abs(inventory.total - tank.initial) > 1e-8) throw Error("Unbalanced pond window");
    win.closed = true;
    if (!tank.tick) return {cell: groups[selection?.origin ?? 0].p, sample: selection?.sample};
    const w = world.water;
    const mineralChange = tank.minerals.mass - reserve;
    for (const a of tank.water) {
      const i = a.pondIndex;
      w.carbon[i] = a.mass; w.o[i] = a.oxygen;
      if (mineralChange > 0) w.release(i, mineralChange / tank.water.length);
      else if (reserve) w.fix(i, -mineralChange * a.quota / reserve, 0);
    }
    w.pom[w.cell(left + chamber.W / 2, pond.ground(left + chamber.W / 2) - 30)] += tank.waste.mass;
    for (const c of tank.cells) groups[c.origin].alive.push(c);
    const out = {};
    const location = c => {
      const x = pond.clamp(left + c.x, 30, pond.W - 30);
      return {x, y: pond.clamp(c.y * pond.ground(x) / chamber.bed(c.x, c.z), 28, pond.ground(x) - 6)};
    };
    for (const {p, initial, alive} of groups) {
      if (!p.id) {
        p.mass = alive.reduce((sum, c) => sum + c.mass, 0);
        p.live = p.samples = 0;
        // Daughters rejoin the finite set of patch representatives. Keep
        // the selected survivor, even if its family outgrew the display cap.
        if (alive.includes(selection)) alive.unshift(...alive.splice(alive.indexOf(selection), 1));
        const capacity = p.points.length / micro.stride;
        for (const c of alive.slice(0, capacity)) {
          const k = c.sample != null && !(p.live & 1 << c.sample) ? c.sample : 31 - Math.clz32(~p.live & ((1 << capacity) - 1));
          const q = location(c);
          p.points.set([pond.clamp(q.x - p.x, -32, 32), pond.clamp(q.y - p.y, -32, 32), c.a, 0, 0], k * micro.stride);
          p.live |= 1 << k; p.samples++;
          if (c === selection) { out.cell = p; out.sample = k; }
        }
        p.cells = Math.round(p.mass * 1e5 / 0.074);
        p.growth = pond.clamp(p.mass / 0.074 - 1, 0, 1);
        if (!alive.length) { p.dead = true; p.fate = "Lost in the 3D window"; }
        continue;
      }
      if (!alive.length) {
        const cause = tank.archive.find(record => record.id === p.id)?.cause || "Lost in 3D";
        world.contacts.unlink(p);
        p.dead = true; p.fate = cause; p.age = initial[0].age;
        world.counts[p.s.name]--; world.totals.lost++;
        cycles.ended(world, p, null, cause);
        world.record(p, "was lost in the 3D window");
        continue;
      }
      for (const c of alive) {
        const q = location(c);
        const cell = c === alive[0] ? p : world.add(p.s.name, q.x, q.y, 1, c.a, null);
        if (cell !== p) {
          cycles.inherit(world, p, cell); world.totals.born++;
        }
        cell.x = q.x; cell.y = q.y; cell.a = c.a; cell.windowDepth = c.z;
        cell.age = c === initial[0] ? c.age : cell === p ? p.age + tank.time : c.age;
        cell.pace = c.pace;
        cell.body = min(cell.body, 0.85 * c.mass);
        cell.energy = c.mass - cell.body;
        cell.mealBags.length = 0;
        cell.meals = max(cell.meals, c.meals);
        if (c.lastMeal) cell.lastMeal = c.lastMeal;
        if (c.gut.mass) life.ingest(cell, {s: {name: cell.lastMeal || "3D meal"}}, c.gut.mass);
        if (c === selection) out.cell = cell;
      }
    }
    world.cells = world.cells.filter(c => !c.dead);
    world.food = world.food.filter(p => !p.dead);
    world.index();
    world.budget.check(lake.inventory(world));
    return out;
  }

  return {open, commit, supported, available};
})();

if (typeof module !== "undefined") module.exports = PondWindow;
