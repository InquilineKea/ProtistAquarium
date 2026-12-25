"use strict";

// Rotifers use the pond's digestive and oxygen ledger, but have a separate
// population, a retractable corona and a funded embryo rather than fission.
const Rotifers = (() => {
  const {cos, sin, min, max} = Math;
  const limit = 24;
  const kinds = [
    {name: "Brachionus", group: "Loricate rotifer", role: "Suspension feeder", color: "#ffcf83",
      r: 76, speed: 21, count: 6, habitat: "Open water", corona: true, spiny: true, filtersPOM: true,
      diet: ["Chlorella", "Chlamydomonas", "Scenedesmus", "Cyclotella", "Bodo", "Bacteria", "Fine detritus"],
      info: "A beating crown draws small particles toward the mouth. The muscular mastax grinds food inside the lorica. Exposure to Asplanchna cues during egg formation can give the next generation longer protective spines."},
    {name: "Polyarthra", group: "Paddle rotifer", role: "Selective grazer", color: "#a7e7ef",
      r: 54, speed: 29, count: 4, habitat: "Open water", corona: true, paddles: true, jumper: true,
      diet: ["Cryptomonas", "Chlamydomonas", "Chilomonas", "Bodo", "Ectrogella", "Mallomonas"],
      info: "A tiny rotifer with twelve feathered paddles in four bundles. It selects small swimmers but folds its crown and sweeps the paddles back to escape a threat. A second attack during recovery is harder to evade."},
    {name: "Asplanchna", group: "Predatory rotifer", role: "Rotifer hunter", color: "#ffad9a",
      r: 133, speed: 30, count: 2, habitat: "Open water", hunter: true, jaws: true,
      diet: ["Brachionus", "Polyarthra", "Paramecium", "P. bursaria", "Frontonia", "Tetrahymena", "Halteria", "Colpoda"],
      info: "A transparent, sac-shaped hunter. Its grasping jaws pull in ciliates and other rotifers. Wide spines can prevent swallowing. It carries a developing young animal internally and releases a chemical cue that drifts downstream."}
  ];
  for (const s of kinds) s.animal = s.rotifer = true;

  function initialize(c) {
    c.spines = c.exposure = c.eggSpines = c.eggAge = c.withdraw = 0;
    c.crown = 1;
  }

  function prepare(c, world, i, dt) {
    const w = world.water;
    if (c.s.jaws && world.tick % 6 === 0) {
      // The source is a whole animal, not a point in a single 24 um voxel.
      const reach = Math.ceil(c.r / w.dx);
      for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
        const j = i + y * w.nx + x;
        const distance = Math.hypot(x, y) * w.dx;
        if (w.open[j] && Math.abs(j % w.nx - i % w.nx) <= reach && distance <= c.r) {
          w.alarm[j] += 6 * dt * 0.32 * (1 - 0.5 * distance / c.r);
        }
      }
    }
    if (c.s.spiny) {
      const cue = w.alarm[i] / (0.012 + w.alarm[i]);
      c.exposure += (cue - c.exposure) * -Math.expm1(-dt / (cue > c.exposure ? 2 : 28));
    }
    c.withdraw = max(0, c.withdraw - dt);
    const closed = c.withdraw || c.burst || c.heldBy || c.fear || c.atp < 0.12;
    c.crown += ((closed ? 0 : 1) - c.crown) * -Math.expm1(-dt * (closed ? 24 : 3.2));
    if (!c.s.corona || closed || c.gut > 0 || world.tick % 2 !== 0) return;
    const x = cos(c.a), y = sin(c.a), d = 0.85 * c.r;
    const f = (c.s.spiny ? 74 : 32) * c.motor * c.crown;
    // A swimming filter feeder cannot exert a net force on the water.
    w.impulse(c.x + d * x, c.y + d * y, -x * f, -y * f, c.r + 18);
    w.impulse(c.x - d * x, c.y - d * y, x * f, y * f, c.r + 18);
  }

  function deflect(world, hunter, prey) {
    if (!prey.s.spiny || prey.r * (1 + 1.35 * prey.spines) <= hunter.r * 0.82) return false;
    world.contacts.disengage(hunter, 5);
    hunter.repelUntil = hunter.age + 0.9;
    hunter.a += Math.PI;
    world.contacts.note("defenses", prey, hunter, "foiled", "The lorica and spines exceeded the hunter's gape.");
    world.ripple(prey.x, prey.y, "#ffd590", prey.r + 42);
    return true;
  }

  function develop(world, c, dt, rate, inherit) {
    if (c.heldBy || c.held || c.atp < 0.2) return;
    if (!c.broodC) {
      if (c.energy < 0.94 || c.cycleAge < 21 || world.rotifers.length >= limit) return;
      c.eggSpines = c.s.spiny ? c.exposure : 0;
      c.broodC = 0.48 + 0.09 * c.eggSpines;
      c.energy -= c.broodC;
      world.record(c, c.s.jaws ? "began brooding" : "formed an egg");
    }
    c.eggAge = min(1, c.eggAge + dt * rate * c.atp / (c.s.jaws ? 25 : 15));
    if (c.eggAge < 1 || world.rotifers.length >= limit) return;
    const child = world.add(c.s.name, c.x - c.r * cos(c.a), c.y - c.r * sin(c.a),
      c.fullRadius / c.s.r, c.a + Math.PI, null);
    inherit(world, c, child);
    child.body = 0.21 + 0.09 * c.eggSpines;
    child.energy = c.broodC - child.body;
    child.spines = c.eggSpines;
    child.r = child.fullRadius * Math.sqrt(child.body / (0.18 + 0.003 * child.fullRadius));
    c.broodC = c.eggSpines = c.eggAge = c.cycleAge = 0;
    world.contacts.note("hatches", c, child, "produced", child.spines > 0.3 ?
      "Maternal exposure produced a more heavily spined juvenile." : "The young rotifer now feeds independently.");
    world.record(c, c.s.jaws ? "gave birth" : "hatched a daughter");
  }

  return {kinds, limit, initialize, prepare, deflect, develop};
})();

if (typeof module !== "undefined") module.exports = Rotifers;
