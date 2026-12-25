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
  // Shape, half-length (micrometers), preferred signal and swimming speed.
  // Representative ecological guilds, not a species identification key.
  const catalog = [
    ["Limnohabitans", "rod", 0.94, "carbon", 23, "#69e2ef", "Tracks carbon-rich water around algae and litter."],
    ["Spirillum", "spiral", 3.4, "oxygen", 44, "#9adfff", "A large corkscrew swimmer that seeks an oxygen band."],
    ["Magnetospirillum", "magnet", 2.5, "magnetic", 32, "#f6c283", "Magnetic inclusions align the cell with a field. Reversals help it stay near a low-oxygen band."],
    ["Caulobacter", "stalk", 1.25, "carbon", 22, "#e7b4ff", "A mobile swarmer settles and becomes a stalked surface resident.", "settle"],
    ["Gallionella", "ribbon", 2.7, "fixed", 0, "#d99765", "Twisted ochre stalks mark a low-oxygen interface. Iron chemistry is not resolved.", "bed"],
    ["Beggiatoa", "thread", 6, "sulfur", 6, "#eeeacf", "Gliding white filaments follow the oxygen and sulfide transition at the bed.", "bed"],
    ["Thiothrix", "thread", 4.8, "sulfur", 0, "#c5dae1", "Anchored sulfur oxidizers form pale tufts on submerged surfaces.", "bed"],
    ["Sphaerotilus", "sheath", 5.5, "fixed", 0, "#e6b881", "A clear sheath holds a chain of rods in an organic-rich film.", "bed"],
    ["Oscillatoria", "thread", 6.5, "light", 7, "#52d4ad", "Cyanobacterial threads glide over illuminated sediment.", "mat"],
    ["Nostoc", "beads", 5.8, "fixed", 0, "#8fd77e", "Beaded cyanobacterial chains embedded in a gelatinous mat.", "mat"],
    ["Anabaena", "beads", 5.1, "fixed", 0, "#b4d56d", "A chain with occasional enlarged heterocysts. Nitrogen fixation is not modeled.", "mat"],
    ["Microcystis", "cluster", 2.4, "float", 0, "#a6df59", "Buoyant colonies of small cyanobacteria share a gelatinous envelope.", "sun"],
    ["Planktothrix", "thread", 5.4, "float", 0, "#9eb869", "Thin photosynthetic filaments drift and rise in the water column.", "sun"],
    ["Snowella", "cluster", 2.1, "float", 0, "#75d197", "Small round photosynthetic cells cluster in mucilage.", "sun"],
    ["Rhodopseudomonas", "rod", 1.4, "light", 19, "#f391ae", "A purple bacterium favoring lit, oxygen-poor water. Light supplements organic uptake.", "purple"],
    ["Chlorobium", "rod", 0.91, "fixed", 0, "#91bb61", "Green sulfur bacteria use light near the reduced sediment boundary.", "green"],
    ["Actinobacteria", "curve", 0.43, "passive", 0, "#d8f3e3", "Minute curved cells with low encounter efficiency for grazers."],
    ["Aquaspirillum", "spiral", 2.2, "oxygen", 33, "#b1c1ff", "Helical swimmers reverse and tumble across oxygen gradients."],
    ["Chromatium", "coccus", 1.8, "sulfur", 21, "#ef97cf", "Pigmented swimmers track illuminated sulfide-rich boundaries.", "green"],
    ["Pseudanabaena", "sheath", 3.7, "light", 4, "#6ac99f", "Slender cyanobacterial filaments glide along the mat surface.", "mat"],
    ["Bdellovibrio", "curve", 0.75, "prey", 53, "#ffb889", "A small predatory swimmer intercepts neighboring rods. The model transfers a fraction of prey carbon on contact, not a resolved infection cycle."]
  ];
  for (const [name, form, r, taxis, speed, color, info, habitat] of catalog) {
    const solar = habitat === "mat" || habitat === "sun";
    const benthic = habitat === "mat" || habitat === "bed" || habitat === "green" && !speed;
    const sulfur = habitat === "green" || taxis === "sulfur";
    const role = taxis === "prey" ? "Bacterial predator" : solar ? "Oxygen producer" : sulfur ? "Sulfur oxidizer" : "Carbon recycler";
    groups.push({name, group: solar ? "Cyanobacterium" : benthic ? "Mat bacterium" : "Water-column bacterium",
      role, r, taxis, speed, form, color, info, niche: habitat, benthic, solar, sulfur,
      habitat: benthic ? "Bed" : habitat === "sun" ? "Sunlit water" : habitat === "settle" ? "Attached" :
        habitat === "purple" || habitat === "green" ? "Oxygen boundary" : "Water column",
      source: taxis === "prey" ? "rod-shaped bacteria" : solar ? "light and nutrients" : sulfur ? "sulfide" : "dissolved organics",
      action: solar ? "Photosynthesizing" : sulfur ? "Oxidizing sulfide" : "Consuming organics"});
  }
  const forms = ["curve", "rod", "coccus", "coccus", "spiral"];
  for (const [j, s] of groups.entries()) {
    if (j < 5) {
      s.form = forms[j];
      s.r = [0.69, 1.55, 0.85, 0.74, 1.29][j];
      s.taxis = s.benthic ? "fixed" : "passive";
      s.speed = 0;
    }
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
    if (f < 0.46) return f < 0.14 ? plankton : f < 0.26 ? recycler : f < 0.36 ? cyano : f < 0.41 ? ammonia : nitrite;
    return groups[5 + Math.floor((f - 0.46) / 0.54 * catalog.length)];
  }

  function processPatch(p, w, i, sunlight, dt) {
    const oxygen = w.o[i] / (w.o[i] + 0.13);
    const biomass = p.mass;
    let rate, flux;
    if (p.s.taxis === "prey") {
      rate = p.handling > 0 ? 1 : 0;
    } else if (p.s.sulfur) {
      const lightDriven = p.s.niche === "green";
      const supply = lightDriven ? sunlight / (1 + 8 * w.o[i]) : oxygen;
      rate = supply * w.sulfide[i] / (w.sulfide[i] + 0.012);
      const oxidized = min(w.sulfide[i], dt * 0.12 * biomass * rate, lightDriven ? Infinity : w.o[i] / 2);
      w.sulfide[i] -= oxidized;
      if (!lightDriven) w.o[i] -= 2 * oxidized;
      p.mass += w.fix(i, 0.22 * oxidized, 0);
    } else if (p.s === cyano || p.s.solar) {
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
      const photo = p.s.niche === "purple" ? sunlight / (1 + 8 * w.o[i]) : 0;
      rate = (oxygen + photo) * w.carbon[i] / (w.carbon[i] + 0.045);
      const assimilated = w.carbon[i] * -Math.expm1(-dt * 0.06 * biomass * photo / (w.carbon[i] + 0.045));
      w.carbon[i] -= assimilated;
      p.mass += assimilated;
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
    if (p.s.taxis === "prey") p.activity = p.handling > 0 ? "Processing prey" : "Searching for rods";
    p.rate = rate;
    p.growth = bounded(p.mass / 0.074 - 1);
    p.cells = Math.round(p.mass * 1e5 / 0.074);
  }

  function createBear(x, ground) {
    return {s: bear, r: bear.r, x, y: ground(x) - 0.58 * bear.r, a: 0, phase: 0, age: 0,
      activity: "Exploring the bed", energy: 0.76, meals: 0, direction: 1, stride: 0,
      turn: 0, gut: 0, bite: 0, swim: 0, chase: null, ext: 1,
      dormant: false, molt: 0, molts: 0, laid: 0, eggs: [], nextMolt: 2};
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
    if (available < 0.12) c.dormant = true;
    if (available > 0.6) c.dormant = false;
    // One focal adult per section. Eggs are a separate resting stock;
    // no hatchlings or free replacement adults are introduced.
    for (const egg of c.eggs) {
      egg.age += dt;
      if (egg.age >= 90) world.water.pom[world.water.cell(egg.x, egg.y)] += egg.mass;
    }
    if (c.eggs.length && c.eggs[0].age >= 90) c.eggs = c.eggs.filter(egg => egg.age < 90);
    if (c.dormant) {
      c.swim = 0; c.chase = null; c.activity = "Low-oxygen dormancy";
      return;
    }
    const respiration = min(c.mass, world.water.o[i], 0.003 * dt * available);
    c.mass -= respiration;
    world.water.o[i] -= respiration;
    world.water.release(i, respiration);
    c.energy = bounded(c.energy + dt * (c.gut > 0 ? 0.018 : -0.0017));
    if (!c.molt && !c.gut && c.meals >= c.nextMolt && c.mass > 1.58 && c.energy > 0.55) {
      c.molt = 4;
      c.chase = null;
      world.record(c, "began molting");
    }
    if (c.molt) {
      c.molt = max(0, c.molt - dt * available);
      c.swim = 0; c.activity = "Molting";
      if (!c.molt) {
        c.molts++;
        c.nextMolt = c.meals + 2;
        c.mass -= 0.18;
        world.water.pom[i] += 0.03;
        for (let j = -1; j <= 1; j++) {
          const x = c.x + 36 * j;
          c.eggs.push({x, y: ground(x) - 16, age: 0, mass: 0.05});
          c.laid++;
        }
        world.record(c, "shed its cuticle and laid three eggs");
      }
      return;
    }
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
