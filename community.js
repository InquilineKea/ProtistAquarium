"use strict";

// Each bacterial marker represents a small patch of cells. All fluxes are
// relative indices; these are ecological roles, not genus-specific kinetics.
const Community = (() => {
  const {min, max, cos, sin, atan, abs, PI} = Math;
  const bounded = x => max(0, min(1, x));
  const groups = [
    {name: "Polynucleobacter", group: "Free-living bacterium", role: "Carbon recycler", color: "#a0e8e3", r: 1.65,
      source: "dissolved organic carbon", action: "Taking up organics",
      info: "Small planktonic bacteria take up dissolved organic compounds. When a ciliate eats them, some of that carbon passes back into the grazing food web."},
    {name: "Flavobacterium", group: "Particle-associated bacterium", role: "Decomposer", color: "#ffcb69", r: 2.65,
      source: "organic particles and dissolved carbon", action: "Breaking down debris",
      info: "These yellow rods are modeled as colonizers of organic particles. Their activity speeds up decay and releases dissolved organic matter near the remains of cells and plants."},
    {name: "Synechococcus", group: "Cyanobacterium", role: "Oxygen producer", color: "#6af6ac", r: 2.05,
      source: "light and mineral nutrients", action: "Photosynthesizing",
      info: "A tiny photosynthetic bacterium, not a eukaryotic alga. In the light it consumes nutrients and releases oxygen. Grazers can pass this production up the food web."},
    {name: "Nitrosomonas", group: "Biofilm bacterium", role: "Ammonia oxidizer", color: "#efa1b9", r: 2.1, benthic: true,
      source: "ammonia oxidation", action: "Forming nitrite",
      info: "In oxygenated patches of the bed, these bacteria gain energy by oxidizing ammonia to nitrite. Look for them near decomposing material where ammonium accumulates."},
    {name: "Nitrospira", group: "Biofilm bacterium", role: "Nitrite oxidizer", color: "#bcabff", r: 2.4, benthic: true,
      source: "nitrite oxidation", action: "Forming nitrate",
      info: "These spiral cells represent nitrite-oxidizing members of Nitrospira. They use oxygen to turn nitrite into nitrate, returning nitrogen to the pond's available mineral pool."}
  ];
  for (const s of groups) {
    s.bacterium = true;
    s.diet = [];
  }
  const [plankton, recycler, cyano, ammonia, nitrite] = groups;
  const debris = {name: "Detritus", detritus: true, color: "#deb066", r: 4, diet: []};
  const bear = {
    name: "Hypsibius", group: "Tardigrade (water bear)", role: "Rare microanimal", animal: true,
    color: "#f9d397", r: 127, bottom: true, diet: ["Navicula", "Closterium", "Chlorella", "Spirogyra"],
    info: "One freshwater water bear lives in this pond. This is an animal with four pairs of clawed legs, a muscular pharynx and piercing stylets, not a single cell. It crawls along the bed, punctures algal cells and draws out their contents."
  };

  function choose(rand) {
    const f = rand();
    return f < 0.38 ? plankton : f < 0.63 ? recycler : f < 0.84 ? cyano : f < 0.92 ? ammonia : nitrite;
  }

  function processPatch(p, w, i, sunlight, dt) {
    const oxygen = w.o[i] / (w.o[i] + 0.13);
    const biomass = p.mass;
    let rate, flux;
    if (p.s === cyano) {
      rate = w.production(i, sunlight);
      flux = w.fix(i, dt * 0.1 * biomass * rate, 1.1);
      const loss = min(w.o[i], biomass * (1 - Math.exp(-dt * 0.008)));
      p.mass += 0.92 * flux - loss;
      w.o[i] -= loss;
      w.release(i, loss);
      w.carbon[i] += 0.08 * flux;
    } else if (p.s === ammonia || p.s === nitrite) {
      const source = p.s === ammonia ? w.ammonium : w.nitrite;
      const out = p.s === ammonia ? w.nitrite : w.n;
      const cost = p.s === ammonia ? 1.5 : 0.5;
      rate = oxygen * source[i] / (source[i] + 0.027);
      flux = min(source[i] * -Math.expm1(-dt * 0.28 * biomass * oxygen / (source[i] + 0.027)), w.o[i] / cost);
      source[i] -= flux;
      out[i] += flux;
      w.o[i] = max(0, w.o[i] - cost * flux);
      if (p.s === ammonia) w.alk[i] -= 2 * flux;
      // Their small yield of fixed carbon is limited by the same phosphate
      // pool as primary producers; the reaction itself transfers only N.
      if (w.phosphate[i] > 0) p.mass += w.fix(i, 0.055 * flux, 0);
    } else {
      if (p.s === recycler && p.substrate && !p.substrate.dead) {
        const amount = dt * oxygen;
        p.substrate.age += amount * 0.7;
        const released = p.substrate.mass * -Math.expm1(-amount * 0.11);
        p.substrate.mass -= released;
        w.carbon[i] += released;
      }
      rate = oxygen * w.carbon[i] / (w.carbon[i] + 0.045);
      flux = min(w.o[i], w.carbon[i] * -Math.expm1(-dt * 0.15 * biomass * oxygen / (w.carbon[i] + 0.045)));
      w.carbon[i] -= flux;
      w.o[i] -= 0.59 * flux;
      p.mass += 0.41 * flux;
      w.release(i, 0.59 * flux);
    }
    if (p.attached) {
      const secreted = p.mass * -Math.expm1(-0.002 * dt);
      p.mass -= secreted;
      w.eps[i] += secreted;
    }
    p.activity = rate > 0.04 ? (p.s === recycler && !p.substrate ? "Taking up organics" : p.s.action) : "Resource limited";
    p.rate = rate;
    p.growth = bounded(p.mass / 0.074 - 1);
    p.cells = Math.round(p.mass * 1e5 / 0.074);
  }

  function createBear(x, ground) {
    return {s: bear, r: bear.r, x, y: ground(x) - 0.58 * bear.r, a: 0, phase: 0, age: 0,
      activity: "Exploring the bed", energy: 0.76, meals: 0, direction: 1, stride: 0,
      turn: 0, gut: 0, bite: 0, swim: 0, chase: null, ext: 1};
  }

  function forage(c, world, ground) {
    let distance = 440, target = null;
    for (const item of world.cells) {
      if (item.dead || !bear.diet.includes(item.s.name)) continue;
      const d = abs(item.x - c.x);
      if (d < distance && ground(item.x) - item.y < 126) { target = item; distance = d; }
    }
    for (const plant of world.plants) {
      if (plant.s.name !== "Spirogyra" || plant.points.length < 4) continue;
      const d = abs(plant.x - c.x);
      if (d < distance) { target = plant; distance = d; }
    }
    return target;
  }

  function walk(c, world, dt, width, ground) {
    c.age += dt;
    c.gut = max(0, c.gut - dt);
    c.bite = max(0, c.bite - dt);
    const bed = ground(c.x);
    const i = world.water.cell(c.x, c.y);
    const available = min(1, world.water.o[i] / 0.38);
    const respiration = min(c.mass, world.water.o[i], 0.003 * dt * available);
    c.mass -= respiration;
    world.water.o[i] -= respiration;
    world.water.release(i, respiration);
    c.energy = bounded(c.energy + dt * (c.gut > 0 ? 0.018 : -0.0017));
    if (c.gut || c.chase?.dead) c.chase = null;
    if (!c.gut && (!c.chase || world.tick % 15 === 0)) c.chase = forage(c, world, ground);
    const p = c.chase;
    const distance = p ? abs(p.x - c.x) : Infinity;
    if (p && distance > 8) c.direction = p.x > c.x ? 1 : -1;
    if (c.x < 175) c.direction = 1;
    if (c.x > width - 175) c.direction = -1;
    const reach = c.r * 0.93;
    if (p && distance <= reach + 23 && available > 0.21) {
      if (p.plant) {
        const portion = world.shed(p, 0.8);
        c.mass += portion;
        world.feeding.record(world.time, p, c, portion);
        world.water.plantMask(world.plants);
      } else {
        c.mass += world.die(p, c);
        world.totals.hunted++;
      }
      c.lastMeal = p.s.name;
      c.bite = 2.1; c.gut = 10; c.meals++; c.chase = null;
      world.record(c, "pierced " + c.lastMeal);
    }
    c.swim = c.bite ? 0 : (p ? 19 : 10) * (0.38 + 0.62 * c.energy) * available;
    c.x += c.direction * c.swim * dt;
    c.stride += dt * c.swim / 8;
    const left = ground(c.x - 62), right = ground(c.x + 62);
    const floorY = min(bed, (left + right) / 2);
    c.y = min(ground(c.x) - 12, c.y + (floorY - 0.56 * c.r - c.y) * min(1, dt * 5));
    c.a = atan((right - left) / 124) + (c.direction < 0 ? PI : 0);
    c.activity = c.bite ? "Piercing " + c.lastMeal : c.gut ? "Digesting " + c.lastMeal :
      available < 0.21 ? "Resting" : p ? "Approaching " + p.s.name : "Exploring the bed";
  }

  return {groups, debris, recycler, cyano, bear, choose, processPatch, createBear, walk};
})();

if (typeof module !== "undefined") module.exports = Community;
