"use strict";

// Times, compatibility classes and trait values are illustrative. All
// material stays in the host, parasite, brood or existing recycling pools.
const LifeCycles = (() => {
  const {min, max, sin, cos, atan2, hypot} = Math;
  const bound = x => min(1.22, max(0.78, x));
  const distance = (a, b) => hypot(a.x - b.x, a.y - b.y);
  const stages = ["Gonidia", "Cleavage", "Inversion", "Daughter expansion", "Ready to release"];
  const stage = c => stages[Math.min(4, Math.floor(c.division * 4))];

  function initialize(world, c) {
    const rand = world.heredity, {s} = c;
    c.broodC = 0;
    c.lineage = c.id;
    c.born = world.time;
    c.birthSection = world.section;
    c.offspring = 0;
    c.attacks = 0;
    c.exposureTime = 0;
    c.adaptation = 0.78 + 0.44 * (c.phase / (2 * Math.PI));
    c.pace = s.speed ? 0.88 + 0.24 * rand() : 1;
    c.vigilance = s.speed ? 0.85 + 0.30 * rand() : 1;
    if (s.matingTypes) {
      c.matingType = 1 + Math.floor(rand() * s.matingTypes);
      c.readyAt = 17;
      c.exchanges = 0;
    }
    if (s.parasite) {
      c.load = 0;
      c.body = 0.046;
      c.energy = 0.14;
    }
  }

  function inherit(world, parent, child) {
    child.lineage = parent.lineage;
    child.parent = parent.id;
    child.gen = parent.gen + 1;
    parent.offspring++;
    child.adaptation = bound(parent.adaptation + 0.035 * Math.sin(child.phase + parent.phase));
    const vary = trait => bound(trait + (world.heredity() - 0.5) * 0.035);
    if (parent.s.speed) {
      child.pace = vary(parent.pace);
      child.vigilance = vary(parent.vigilance);
    }
    if (parent.matingType) child.matingType = parent.matingType;
  }

  function receptive(c) {
    return c.matingType && c.age >= c.readyAt && !c.mate && !c.cyst && !c.division &&
      !c.heldBy && !c.stun && !c.dead && c.gut <= 0 && !c.mealBags.length &&
      c.atp > 0.35 && c.energy > 0.23 && c.energy < 0.91;
  }

  function pair(world, c, p) {
    if (!receptive(c) || !receptive(p) || c.s !== p.s || c.matingType === p.matingType ||
        c.fear || p.fear || c.patches > 2 || p.patches > 2 || distance(c, p) > (c.r + p.r) * 1.08) return;
    c.mate = p; p.mate = c;
    c.chase = p.chase = null;
    c.exchange = p.exchange = 0;
    c.activity = p.activity = "Pair formation";
    world.contacts.note("pairing", c, p, "paired with", "Compatible mating types. Both suspend feeding during nuclear exchange.");
  }

  function separate(world, c, complete) {
    const p = c.mate;
    if (!p) return;
    if (complete) {
      // Reciprocal mixing preserves the pair mean for each behavioral trait.
      for (const key of ["pace", "vigilance"]) {
        const delta = (p[key] - c[key]) * (0.25 + 0.5 * world.heredity());
        c[key] += delta;
        p[key] -= delta;
      }
      c.exchanges++; p.exchanges++;
      c.lastMate = p.id; p.lastMate = c.id;
      world.contacts.note("exchanges", c, p, "exchanged traits with", "Both cells survive. No daughter or additional biomass was created.");
    } else {
      world.contacts.note("interrupted", c, p, "separated from", "Contact ended before the exchange was complete.");
    }
    for (const a of [c, p]) {
      a.mate = null;
      a.exchange = 0;
      a.readyAt = a.age + (complete ? 65 : 9);
      a.activity = "Separating";
    }
    c.a = atan2(c.y - p.y, c.x - p.x);
    p.a = c.a + Math.PI;
  }

  function conjugate(world, c, dt, rate, ground) {
    const p = c.mate;
    if (p.dead || p.heldBy || c.heldBy || p.stun || c.stun || c.fear || p.fear ||
        min(c.atp, p.atp) < 0.13 || min(c.oxygen, p.oxygen) < 0.12) {
      separate(world, c, false);
      return;
    }
    c.swim = 0;
    // Visit the pair once, not once per partner.
    if (c.id > p.id) return;
    const normal = atan2(p.y - c.y, p.x - c.x);
    c.a = p.a = normal + Math.PI / 2;
    const pull = max(0, distance(c, p) - (c.r + p.r) * 0.49) * min(0.5, 2 * dt);
    c.x += pull * cos(normal); p.x -= pull * cos(normal);
    c.y += pull * sin(normal); p.y -= pull * sin(normal);
    c.y = min(c.y, ground(c.x) - c.r);
    p.y = min(p.y, ground(p.x) - p.r);
    c.exchange = p.exchange = min(1, c.exchange + dt * rate * min(c.motor, p.motor) / 6);
    c.activity = p.activity = c.exchange < 0.3 ? "Pair formation" : c.exchange < 0.78 ? "Nuclear exchange" : "Nuclear reorganization";
    if (c.exchange >= 1) separate(world, c, true);
  }

  function attach(world, c, host) {
    if (host.infection || host.heldBy || host.division || !c.s.diet.includes(host.s.name)) return;
    host.infection = c;
    c.carrier = host;
    c.chase = null;
    c.swim = 0;
    c.load = 0;
    c.activity = "Attached to " + host.s.name;
    world.contacts.note("infections", c, host, "attached to", "The free swimmer is now a feeding stage. The diatom loses reserves and fixes less carbon.");
  }

  function detach(c) {
    if (c.infection) {
      c.infection.carrier = null;
      c.infection.load = 0;
      c.infection.activity = "Dislodged";
      c.infection = null;
    }
    if (c.carrier) {
      c.carrier.infection = null;
      c.carrier = null;
      c.load = 0;
    }
  }

  function infect(world, c, dt, rate, ground) {
    const host = c.carrier;
    c.a = host.a;
    c.x = host.x + 0.24 * host.r * cos(host.a);
    c.y = min(ground(c.x) - 2, host.y + 0.24 * host.r * sin(host.a));
    const taken = min(host.energy, 0.019 * dt * rate * c.motor);
    host.energy -= taken;
    c.body += taken * 0.8;
    world.water.carbon[world.water.cell(c.x, c.y)] += taken * 0.2;
    c.load = min(1, c.load + taken / 0.22);
    c.r = c.fullRadius * (1 + 0.7 * c.load);
    c.activity = c.load < 1 ? "Drawing host reserves" : "Mature sporangium";
    if (c.load < 1 && host.energy > 0.001) return;
    if (c.load === 1 && world.cells.length < world.limits.cells) {
      const child = world.add(c.s.name, c.x + c.r * 2, c.y, 1, c.a + Math.PI, null);
      inherit(world, c, child);
      child.energy = c.energy *= 0.5;
      child.body = c.body *= 0.5;
      world.totals.born++;
      world.contacts.note("dispersal", c, child, "released", "Two mobile cohorts share the sporangium's biomass. The spent host returns to detritus.");
    } else if (c.load === 1) return;
    else world.contacts.note("interrupted", c, host, "exhausted", "The host ran out of reserves before the parasite matured.");
    detach(c);
    c.r = c.fullRadius;
    c.activity = "Dispersing";
    world.die(host, null, "Host depleted by " + c.s.name);
  }

  // Gonidia are funded by the mother's reserves, not by a visual timer.
  // The parent's body returns to detritus when the daughters emerge.
  function brood(world, c, dt, rate) {
    const quota = 0.8;
    const funded = min(max(0, c.energy - 0.09), dt * rate * c.atp * 0.055, max(0, quota - c.broodC));
    c.energy -= funded;
    c.broodC += funded;
    c.division = max(0.001, min(1, c.broodC / quota));
    c.activity = stage(c);
    if (c.division < 1 || world.cells.length >= world.limits.cells) return;
    const mass = c.broodC / 2;
    c.broodC = 0;
    for (const side of [-1, 1]) {
      const a = c.a + side * Math.PI / 2;
      const child = world.add(c.s.name, c.x + c.r * cos(a), c.y + c.r * sin(a), c.fullRadius / c.s.r, a, null);
      inherit(world, c, child);
      child.body = 0.4 * mass;
      child.energy = 0.6 * mass;
      child.r = child.fullRadius * Math.sqrt(child.body / (0.18 + 0.003 * child.fullRadius));
      world.totals.born++;
      world.contacts.note("broods", c, child, "released daughter", "The juvenile has its own carbon stores and inherited swimming traits.");
    }
    world.die(c, null, "Released daughters");
    c.fate = "Released two daughter colonies";
  }

  // Keep completed lives, not references to an entire graph of former prey.
  function ended(world, c, predator, reason) {
    const cause = predator ? `Eaten by ${predator.s.name}${predator.id ? " #" + predator.id : ""}` : reason;
    world.archive.push({id: c.id, name: c.s.name, gen: c.gen, lineage: c.lineage, parent: c.parent,
      born: c.born, age: c.age, section: world.section, birthSection: c.birthSection, meals: c.meals,
      exposureTime: c.exposureTime, damage: c.damage, repairs: c.repairs,
      lastMeal: c.lastMeal, attacks: c.attacks, pace: c.pace, vigilance: c.vigilance, adaptation: c.adaptation,
      offspring: c.offspring, ended: world.time, cause});
    if (world.archive.length > 1600) world.archive.splice(0, 160);
  }

  return {initialize, inherit, ended, receptive, pair, separate, conjugate, attach, detach, infect, brood, stage};
})();

if (typeof module !== "undefined") module.exports = LifeCycles;
