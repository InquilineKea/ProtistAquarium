"use strict";

const Pond = (() => {
  const lake = typeof module === "undefined" ? Limnology : require("./limnology.js");
  const life = typeof module === "undefined" ? CellLife : require("./physiology.js");
  const community = typeof module === "undefined" ? Community : require("./community.js");
  const micro = typeof module === "undefined" ? Microcosm : require("./microcosm.js");
  const behavior = typeof module === "undefined" ? Strategies : require("./strategies.js");
  const expand = typeof module === "undefined" ? freshwater : require("./freshwater.js");
  const contacts = typeof module === "undefined" ? Encounters : require("./encounters.js");
  const cycles = typeof module === "undefined" ? LifeCycles : require("./lifeCycles.js");
  const succession = typeof module === "undefined" ? Succession : require("./succession.js");
  const rotifers = typeof module === "undefined" ? Rotifers : require("./rotifers.js");
  const trophic = typeof module === "undefined" ? Trophic : require("./trophic.js");
  const pollution = typeof module === "undefined" ? Pollution : require("./pollution.js");
  const basin = typeof module === "undefined" ? Watershed : require("./watershed.js");
  const {limits} = basin;
  const {groups: microbes, debris, bear} = community;
  const TAU = Math.PI * 2;
  const W = basin.width, H = 2160, DX = 24;
  const NX = W / DX, NY = H / DX, SIZE = NX * NY;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const {sin, cos, sqrt, exp, atan2, floor} = Math;

  function random(seed) {
    const next = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    Object.defineProperty(next, "state", {get: () => seed >>> 0});
    return next;
  }

  // A cross-section of the bed, shared by the renderer, attachment sites and water mask.
  function bed(x) {
    const t = x - 3000;
    return 1850 + 55 * cos(t / 158) + 23 * sin(t / 79) + 9 * sin(t / 27)
      + 4 * sin(t / 11) + 2 * sin(t / 4) - 138 * exp(-(((t - 595) / 191) ** 2))
      - 174 * exp(-(((t + 687) / 173) ** 2)) - 655 * exp(-(((t + 1630) / 294) ** 2))
      - 741 * exp(-(((t - 1860) / 327) ** 2)) - 330 * exp(-(((t - 2620) / 130) ** 2))
      - 430 * exp(-(((t + 2640) / 246) ** 2))
      - 565 * exp(-(((x - 6820) / 540) ** 2)) - 295 * exp(-(((x - 7560) / 305) ** 2))
      - 635 * exp(-(((x - 10100) / 257) ** 2)) - 402 * exp(-(((x - 11040) / 514) ** 2))
      - 747 * exp(-(((x - 11960) / 340) ** 2));
  }
  const height = Float32Array.from({length: W + 1}, (_, x) => bed(x));
  const ground = x => height[clamp(Math.round(x), 0, W)];

  // Radius, self-propulsion, starting abundance and diet are illustrative, not measurements.
  const types = {};
  function taxon(name, group, role, color, r, speed, count, diet, info, extras = {}) {
    types[name] = {name, group, role, color, r, speed, count, diet: [...diet], info, ...extras};
  }
  const bacteria = ["Bacteria"];
  const small = ["Chlamydomonas", "Cryptomonas", "Chlorella"];
  taxon("Vorticella", "Peritrich ciliate", "Filter feeder", "#80f0ef", 41, 0, 23, [...bacteria, "Fine detritus"],
    "A wreath of cilia sweeps bacteria toward the mouth. Touch the water nearby with Stir: a contractile fiber called the spasmoneme coils the stalk, then slowly uncoils.", {anchor: true});
  taxon("Paramecium", "Slipper ciliate", "Grazer", "#ffc18d", 86, 19, 18, [...bacteria, "Chlorella"],
    "Rows of cilia drive a spiraling swim and sweep particles into an oral groove. A threatened cell can discharge trichocysts to repel a generalist. Didinium is a specialist and can overcome this defense.", {trichocysts: true});
  taxon("Volvox", "Colonial green alga", "Producer", "#adf672", 75, 5, 13, [],
    "Thousands of flagellated cells can cooperate on the surface of a hollow sphere. The smaller spheres inside are daughter colonies, not food. Coordinated beats roll the colony toward light.", {photo: 1, tax: 0.55, colony: true});
  taxon("Amoeba", "Lobose amoeba", "Engulfer", "#d6b4ff", 71, 7, 13, [...small, ...bacteria, "Navicula", "Colpoda"],
    "Lobes of cytoplasm extend around prey, enclosing it in a food vacuole. The flexible outline changes continuously as cytoplasm flows toward the advancing pseudopods.", {bottom: true});
  taxon("Euglena", "Euglenid", "Mixotroph", "#b0ef52", 49, 23, 22, [],
    "A red eyespot shades a light sensor as the cell rolls. A long flagellum pulls it forward. In dim water the cell can supplement photosynthesis by taking up dissolved organic matter.", {photo: 0.84, tax: 0.65, uptake: true});
  taxon("Stentor", "Trumpet ciliate", "Filter feeder", "#73b4fc", 62, 0, 12, [...bacteria, ...small, "Colpoda", "Fine detritus"],
    "A spiral of beating membranelles collects food. Repeated mild disturbances raise the threshold for contraction. Compare a series of gentle taps with a strong stir, then leave the cell undisturbed to recover.", {anchor: true, habituates: true});
  taxon("Actinosphaerium", "Heliozoan", "Ambush predator", "#ffdf84", 44, 1, 12, [...small, "Euglena", "Colpoda"],
    "Stiff rays called axopodia radiate around a foamy cell. Small swimmers that brush against a ray can be trapped and carried inward. The many clear bubbles are vacuoles.", {rays: true});
  taxon("Didinium", "Raptorial ciliate", "Predator", "#ff977b", 46, 25, 7, ["Paramecium", "P. bursaria"],
    "Two ciliary belts turn this barrel-shaped hunter. When the projecting oral cone hits a slipper ciliate, extrusomes hold the prey and the mouth stretches to swallow it. A strong disturbance can interrupt capture.", {hunter: true, specialist: true});
  taxon("Navicula", "Pennate diatom", "Producer", "#ffce6c", 44, 3, 26, [],
    "Two patterned silica valves enclose golden chloroplasts. A slit called the raphe lets the cell glide on surfaces. The heavier frustule tends to settle out of the water.", {photo: 1, sink: 2.8});
  taxon("Micrasterias", "Desmid", "Producer", "#90e489", 47, 0, 14, [],
    "A narrow bridge connects two ornate, mirror-image semicells. After division each offspring retains an old half and grows a new lobed half. There are no flagella.", {photo: 1, sink: 1.4});
  taxon("Chlamydomonas", "Green alga", "Producer", "#9cfe8a", 17, 18, 36, [],
    "Two forward flagella beat in a breaststroke. An eyespot helps orient a cup-shaped chloroplast toward favorable light. This small swimmer feeds several larger protists.", {photo: 1, tax: 0.8});
  taxon("Chlorella", "Green alga", "Producer", "#c6f779", 9, 0, 62, [],
    "A nonmotile cell carried by currents. Some Chlorella relatives can live inside ciliates, exchanging photosynthetic products for shelter and nutrients.", {photo: 1});
  taxon("Cryptomonas", "Cryptophyte", "Producer", "#f1a282", 21, 16, 28, [],
    "Two unequal flagella emerge from a small furrow. Accessory pigments help this alga collect light below the surface. Its cells are food for grazers and predatory ciliates.", {photo: 1, tax: 0.24});
  taxon("Blepharisma", "Heterotrich ciliate", "Grazer", "#ff91ba", 63, 21, 12, [...bacteria, ...small],
    "Pigment granules tint the cell pink. The oral groove is fringed by a long row of membranelles. Unlike the green swimmers, it tends to retreat from bright light.", {tax: -0.45});
  taxon("Lacrymaria", "Raptorial ciliate", "Predator", "#89e0ff", 35, 7, 9, [...small, "Colpoda", "Euplotes"],
    "The hunting tip darts out on a long, flexible neck. Repeated extensions let it search a large patch of water while the cell body stays almost still.", {neck: true, hunter: true});
  taxon("Euplotes", "Hypotrich ciliate", "Grazer", "#ffb579", 32, 14, 17, [...bacteria, "Chlorella", "Navicula"],
    "Bundles of cilia called cirri act like little legs on the bottom. A curved feeding zone sweeps up bacteria and small algae from the sediment.", {bottom: true});
  taxon("Arcella", "Testate amoeba", "Engulfer", "#e9a74c", 39, 4, 11, [...bacteria, "Chlorella", "Navicula"],
    "A brown organic shell, or test, encloses the cell. Pseudopods emerge from the opening beneath the dome, anchoring the amoeba as it creeps over sediment.", {bottom: true});
  taxon("Ceratium", "Dinoflagellate", "Producer", "#ffad68", 49, 10, 13, [],
    "Long horns project from an armor of cellulose plates. One flagellum lies around the waist and another trails behind, producing a slowly turning swim.", {photo: 1, tax: 0.37});
  taxon("Colpoda", "Colpodean ciliate", "Grazer", "#9ae0da", 27, 20, 22, bacteria,
    "A kidney-shaped bacterivore. When food runs out this ciliate can round up inside a resting cyst and resume feeding when conditions improve.", {cysts: true});
  taxon("Bursaria", "Bursariomorph ciliate", "Predator", "#fdac99", 79, 12, 6, ["Colpoda", "Paramecium", "Euplotes", ...small],
    "A deep, pouch-like oral cavity occupies much of this large ciliate. Beating membranelles draw in smaller protists, which are enclosed in digestive vacuoles.", {hunter: true});
  taxon("Closterium", "Desmid", "Producer", "#bddd5d", 54, 1, 15, [],
    "Two long chloroplasts curve around a central nucleus. Tiny crystals move in vacuoles at the tips. Mucilage secreted near the ends helps this desmid glide.", {photo: 1, sink: 1.8});
  taxon("P. bursaria", "Symbiotic ciliate", "Mixotroph", "#91e7af", 53, 15, 10, [...bacteria, "Chlorella"],
    "Paramecium bursaria can retain Chlorella from a meal. The partners export photosynthate to the host and are shared between daughters. Prolonged darkness or low reserves favor digestion of the partners.", {photo: 0.51, tax: 0.25, host: true, trichocysts: true});
  taxon("Tetrahymena", "Pear-shaped ciliate", "Bacterial grazer", "#79f0d5", 26, 31, 35, bacteria,
    "A small ciliate with an oral apparatus on one side. It turns toward dense patches of bacteria, sweeps them into food vacuoles and digests several meals at once. It can itself be captured by Dileptus and larger ciliates.", {grazer: true});
  taxon("Halteria", "Jumping ciliate", "Bacterial grazer", "#ffdba0", 19, 9, 16, [...bacteria, "Chlorella"],
    "Long bundles of cilia project like spokes around its waist. Stir next to one or approach it with a predator: a coordinated stroke sends it leaping through the water.", {jumper: true});
  taxon("Coleps", "Armored ciliate", "Scavenger", "#e9bf84", 33, 16, 14, ["Detritus", ...bacteria, "Chlorella"],
    "Rows of mineralized plates form a flexible barrel. Coleps homes in on fragments of dead organisms, scavenging before bacterial decomposers finish breaking them down.", {scavenger: true});
  taxon("Dileptus", "Proboscis ciliate", "Predator", "#ee9fd2", 63, 15, 6, ["Tetrahymena", "Halteria", "Colpoda", "Cryptomonas"],
    "A flexible proboscis sweeps ahead of the cell. Contact can immobilize prey, which are then drawn toward the mouth at the base of the proboscis. A jumping Halteria may escape before contact.", {hunter: true, trunk: true});
  taxon("Dinobryon", "Colonial golden alga", "Mixotroph", "#f5ca55", 53, 6, 10, bacteria,
    "Each golden cell lives in a transparent vase called a lorica. Daughter cells build branching colonies. Flagella propel the colony, which photosynthesizes and also catches bacteria.", {photo: 0.72, tax: 0.26, lorica: true});
  taxon("Spirostomum", "Giant heterotrich ciliate", "Filter feeder", "#d9efa4", 140, 12, 5, [...bacteria, "Chlorella"],
    "This elongated ciliate can contract its entire body in response to a mechanical stimulus. Its spiral surface rows tighten as it shortens, displacing water around the cell.", {contractile: true});
  for (const name of ["Stentor", "Bursaria", "Lacrymaria", "Actinosphaerium"]) {
    types[name].diet.push("Tetrahymena", "Halteria");
  }
  const original = Object.keys(types).length;
  expand(taxon, types);
  taxon("Ectrogella", "Diatom-associated oomycete", "Algal parasitoid", "#ffac99", 10, 23, 5,
    ["Navicula", "Cyclotella", "Pinnularia", "Asterionella"],
    "A freshwater oomycete model. Free swimmers seek diatoms, then attach and draw on host reserves. A mature feeding stage can release new swimmers. The host list is illustrative, not a species-level record.",
    {parasite: true, flags: 2, trailing: true});
  for (const name of ["Stentor", "Frontonia", "Actinosphaerium"]) types[name].diet.push("Ectrogella");
  types.Tetrahymena.matingTypes = 7;
  types.Paramecium.matingTypes = 2;
  types.Volvox.brooding = true;
  const species = Object.values(types);
  for (const s of rotifers.kinds) types[s.name] = s;
  const additions = species.slice(original);
  for (const s of species) {
    basin.seed(s);
    s.diatom = !!s.photo && /diatom/i.test(s.group);
    s.green = !!s.photo && /green alga|desmid/i.test(s.group);
    s.habitat = s.nano ? "Nanograzers" : s.parasite ? "Diatom hosts" : s.anchor ? "Attached" : s.bottom ? "Bed" : s.oxygenBand ? "Oxygen boundary" :
      s.photo && !s.sink ? "Sunlit water" : "Water column";
    s.filmGrazer = !!(s.bottom && s.diet.includes("Bacteria"));
    s.leafGrazer = !!(s.woodland || s.filmGrazer || s.grazer);
    s.filtersPOM = s.diet.includes("Fine detritus");
  }
  function eats(s, prey) {
    if (s.nano && prey.bacterium && prey.r > 2.6) return false;
    return s.diet.includes(prey.bacterium ? "Bacteria" : prey.name);
  }

  const flora = {
    Vallisneria: {name: "Vallisneria", group: "Rooted flowering plant", role: "Ribbon meadow", color: "#98e593",
      info: "Ribbon-shaped leaves offer cover and obstruct flow. In sunlight some of the oxygen produced in the shoot travels into porewater at the roots, supporting aerobic sediment reactions."},
    Duckweed: {name: "Duckweed", group: "Floating flowering plant", role: "Producer", color: "#b6f583",
      info: "Duckweed floats on the surface. Its fronds shade the water while dangling roots take up nutrients and shelter microbial films. Look below a raft to see how shade affects nearby algae."},
    Hornwort: {name: "Hornwort", group: "Submerged flowering plant", role: "Producer", color: "#82df9a",
      info: "Whorls of forked leaves split the current into slow pockets. This rootless plant takes up nutrients through its shoots and releases oxygen in light. Its leaves make a refuge for grazing microbes."},
    Spirogyra: {name: "Spirogyra", group: "Filamentous green alga", role: "Producer", color: "#b6d974",
      info: "Chains of cells contain ribbon-like spiral chloroplasts. Tangled filaments slow the current near the bed and trap organic particles. Like the plants, they respire even after dark."}
  };

  function vegetation() {
    const result = [], rand = random(477);
    const plant = (name, x, y, length, lean) => {
      const points = [], n = Math.ceil(length / 17);
      for (let j = 0; j <= n; j++) {
        const u = j / n;
        points.push({x: x + lean * u + 15 * sin(u * 6 + x) * u, y: y + length * u * (name === "Duckweed" ? 1 : -1)});
      }
      result.push({s: flora[name], x, y, points, phase: rand() * TAU, vitality: 0.78, plant: true,
        rate: 0, growth: 0, original: points.length, lean: lean / n, age: 0, shed: 0});
    };
    for (let i = 0; i < 16; i++) {
      const x = 120 + i * 373 + rand() * 130;
      plant("Duckweed", x, 25, 240 + rand() * 440, rand() * 180 - 90);
    }
    for (let x of [132, 533, 963, 1250, 1708, 2028, 2273, 3698, 3965, 4358, 4762, 5156, 5499, 5855]) {
      for (let k = 0; k < 4; k++) {
        const px = x + rand() * 110 - 55;
        const center = Math.abs(x - 3000) < 810;
        const length = center ? 216 + rand() * 256 : 314 + rand() * 534;
        plant("Hornwort", px, ground(px) + 13, length, (rand() - 0.5) * (center ? 163 : 347));
      }
    }
    for (let j = 0; j < 45; j++) {
      const x = 6150 + (j % 15) * 112 + rand() * 45;
      plant("Vallisneria", x, ground(x) + 3, 460 + rand() * 540, (rand() - 0.5) * 345);
    }
    for (let j = 0; j < 9; j++) {
      const x = 8070 + j * 221;
      plant("Duckweed", x, 25, 220 + rand() * 490, rand() * 230 - 115);
    }
    for (const x of [6160, 7800, 8110, 9690, 10440, 11400, 11730]) {
      for (let j = 0; j < 4; j++) plant("Hornwort", x + j * 20, ground(x + j * 20), 240 + rand() * 608, rand() * 290 - 145);
    }
    for (let i = 0; i < 80; i++) {
      const x = 85 + rand() * (W - 170);
      plant("Spirogyra", x, ground(x) + 3, 50 + rand() * 124, rand() * 105 - 53);
    }
    return result;
  }

  function sample(a, x, y) {
    x = clamp(x, 0, NX - 1.001);
    y = clamp(y, 0, NY - 1.001);
    const i = floor(x) + floor(y) * NX;
    x -= floor(x);
    y -= floor(y);
    return (a[i] * (1 - x) + a[i + 1] * x) * (1 - y)
      + (a[i + NX] * (1 - x) + a[i + NX + 1] * x) * y;
  }

  class Water extends lake.Column {
    constructor() {
      super(NX, NY, DX);
      for (const key of ["u", "v", "u2", "v2", "fx", "fy", "weight", "canopy", "shade"]) {
        this[key] = new Float32Array(SIZE);
      }
      this.open = new Uint8Array(SIZE);
      this.forceVersion = 0;
      this.wet = [];
      for (let y = 1; y < NY - 1; y++) {
        for (let x = 1; x < NX - 1; x++) {
          const i = x + y * NX;
          const depth = (y + 0.5) * DX / ground((x + 0.5) * DX);
          if (depth < 1) {
            this.open[i] = 1;
            this.wet.push(i);
            this.o[i] = 0.95 - 0.37 * depth;
            this.n[i] = 0.32 + 0.46 * depth ** 4 + 0.12 * sin(x * 0.14);
            this.carbon[i] = 0.04 + 0.31 * depth ** 5;
            this.ammonium[i] = 0.015 + 0.13 * depth ** 5;
            this.nitrite[i] = 0.006 + 0.035 * depth ** 5;
          }
        }
      }
      for (const i of this.wet) {
        this.weight[i] = 1.72 / (this.open[i - 1] + this.open[i + 1] +
          this.open[i - NX] + this.open[i + NX] || 1);
      }
      this.boundaries();
      basin.currents(this);
    }

    plantMask(plants) {
      this.forceVersion++;
      this.canopy.fill(0);
      this.shade.fill(0);
      for (const p of plants) {
        for (const point of p.points) {
          const i = this.cell(point.x, point.y);
          point.i = i;
          this.canopy[i] = Math.min(1, this.canopy[i] + 0.7);
          this.canopy[i - 1] += 0.16;
          this.canopy[i + 1] += 0.16;
        }
        if (p.s === flora.Duckweed) {
          const j = this.cell(p.x, 25);
          for (let d = -6; d <= 6; d++) this.canopy[j + d] += 1.6;
        }
      }
      for (const i of this.wet) {
        this.shade[i] = Math.min(0.8, this.shade[i - NX] * 0.985 + this.canopy[i] * 0.14);
      }
    }

    cell(x, y) {
      let i = clamp(floor(x / DX), 1, NX - 2) + NX * clamp(floor(y / DX), 1, NY - 2);
      while (!this.open[i] && i >= 2 * NX) i -= NX;
      return i;
    }

    flow(x, y, target) {
      target.u = sample(this.u, x / DX, y / DX - 0.5);
      target.v = sample(this.v, x / DX - 0.5, y / DX);
    }

    intakeAt(c, out) {
      const x = cos(c.a), y = sin(c.a);
      let inward = 0, across = 0;
      // Sample the solved field, including neighbors, across the oral disc.
      for (let j = -1; j <= 1; j++) {
        this.flow(c.x + c.r * (1.1 * x - 0.55 * j * y), c.y + c.r * (1.1 * y + 0.55 * j * x), out);
        inward -= x * out.u + y * out.v;
        across += Math.abs(x * out.v - y * out.u);
      }
      out.inward = inward / 3;
      out.across = across / 3;
      out.load = clamp((0.55 * out.across - out.inward) / 55, 0, 1);
      out.delivery = (0.25 + 1.5 * Math.max(0, out.inward) / (24 + Math.abs(out.inward))) /
        (1 + out.across / 85);
      return out;
    }

    pump(c) {
      if (!c.intake || c.dead || c.dispersal || c.ext <= 0.85 || c.heldBy || c.stun > 0) return;
      const m = c.r * 0.76, ux = cos(c.a), uy = sin(c.a);
      const strength = (c.s.pump ?? 71) * c.motor * (c.zooids ? c.zooids / 3 : 1);
      this.impulse(c.x + m * ux, c.y + m * uy, -ux * strength, -uy * strength, c.r + 51);
    }

    rotation(c, shape = (c.s.colony && !c.s.sink) || c.s.rays || c.s.name === "Chlorella" ? 0 : 0.58) {
      // Jeffery rotation of a small ellipsoid in the local rate-of-strain field.
      const x = c.x / DX, y = c.y / DX, h = 0.5;
      const ux = sample(this.u, x + h, y - h) - sample(this.u, x - h, y - h);
      const uy = sample(this.u, x, y) - sample(this.u, x, y - 1);
      const vx = sample(this.v, x, y) - sample(this.v, x - 1, y);
      const vy = sample(this.v, x - h, y + h) - sample(this.v, x - h, y - h);
      return ((vx - uy) + shape * ((vx + uy) * cos(2 * c.a) + (vy - ux) * sin(2 * c.a))) / (2 * DX);
    }

    impulse(x, y, ax, ay, radius, spin = 0) {
      this.forceVersion++;
      const cx = x / DX, cy = y / DX, r = radius / DX;
      for (let j = Math.max(1, floor(cy - r)); j <= Math.min(NY - 2, cy + r); j++) {
        for (let k = Math.max(1, floor(cx - r)); k <= Math.min(NX - 2, cx + r); k++) {
          const i = k + j * NX;
          if (!this.open[i]) continue;
          const dx = (k + 0.5 - cx) / r, dy = (j + 0.5 - cy) / r;
          const w = 1 - dx * dx - dy * dy;
          if (w <= 0) continue;
          if (this.open[i - 1]) this.fx[i] = clamp(this.fx[i] + (ax - spin * dy) * w * w, -360, 360);
          if (this.open[i - NX]) this.fy[i] = clamp(this.fy[i] + (ay + spin * dx) * w * w, -360, 360);
        }
      }
    }

    project() {
      // Face velocities on a staggered grid. Relax each wet cell's flux imbalance;
      // faces adjoining a wall remain closed even during stirring.
      const {u, v, open, wet, weight} = this;
      for (let pass = 0; pass < 18; pass++) {
        for (let k = 0; k < wet.length; k++) {
          const i = wet[k];
          const p = weight[i] * (u[i + 1] - u[i] + v[i + NX] - v[i]);
          u[i] += p * open[i - 1];
          u[i + 1] -= p * open[i + 1];
          v[i] += p * open[i - NX];
          v[i + NX] -= p * open[i + NX];
        }
      }
    }

    stirForce(a, time) {
      if (a && time - a.t < 0.65) {
        const weight = Math.min(1, (0.65 - time + a.t) * 4);
        this.impulse(a.x, a.y, a.dx * weight, a.dy * weight, 189, a.spin * weight);
      }
    }

    solve(world) {
      // Quasi-steady screened Stokes approximation: (drag - mu Laplacian) u
      // + grad(p) = f. Start from rest, not the previous velocity. No inertia.
      const {fx, fy, wet, open, canopy} = this;
      this.u.fill(0); this.v.fill(0);
      const mu = 0.32 * 1.024 ** (21 - world.waterTemperature);
      for (let pass = 0; pass < 5; pass++) {
        const {u, v, u2, v2} = this;
        for (let k = 0; k < wet.length; k++) {
          const i = wet[k];
          const mobility = 1 / (1 + 4 * mu + 3.6 * canopy[i]);
          u2[i] = open[i - 1] * mobility * (fx[i] + mu * (u[i - 1] + u[i + 1] + u[i - NX] + u[i + NX]));
          v2[i] = open[i - NX] * mobility * (fy[i] + mu * (v[i - 1] + v[i + 1] + v[i - NX] + v[i + NX]));
        }
        this.u = u2; this.u2 = u;
        this.v = v2; this.v2 = v;
      }
      fx.fill(0); fy.fill(0);
      this.project();
      const current = world.current * world.climate.mix;
      for (const i of wet) {
        this.u[i] += current * (this.psi[i + NX] - this.psi[i] + world.basin.drift * this.jetU[i]);
        this.v[i] += current * (this.psi[i] - this.psi[i + 1] + world.basin.drift * this.jetV[i]);
      }
    }
  }

  // The first field of view is a deliberately varied patch, not a separate scene.
  const opening = [
    ["Volvox", 305, 272, 1.07, -0.5], ["Paramecium", 695, 304, 1.27, -0.51],
    ["Amoeba", 488, 523, 1.05, 0.42], ["Actinosphaerium", 1161, 237, 1.06],
    ["Vorticella", 992, 443, 1.14, -0.22], ["Vorticella", 1105, 484, 0.85, 0.32],
    ["Vorticella", 923, 544, 0.69, -0.35], ["Stentor", 172, 462, 1.08, 0.36],
    ["Euglena", 936, 212, 0.93, 2.49], ["Euglena", 347, 439, 0.77, -2.36],
    ["Navicula", 116, 308, 0.9, -0.97], ["Navicula", 524, 171, 0.77, 0.4],
    ["Navicula", 671, 652, 0.87, -0.34], ["Micrasterias", 772, 532, 0.99, -0.53],
    ["Blepharisma", 1288, 410, 0.99, -2.5], ["Chlamydomonas", 845, 372, 0.91],
    ["Chlamydomonas", 592, 418, 0.74], ["Chlamydomonas", 376, 612, 1.07],
    ["Cryptomonas", 664, 492, 0.92], ["Cryptomonas", 1180, 552, 1],
    ["Closterium", 1318, 175, 0.82, 0.5], ["Colpoda", 162, 146, 0.8],
    ["Euplotes", 541, 677, 0.96], ["Ceratium", 262, 531, 0.73, -0.33],
    ["Tetrahymena", 820, 277, 1.12, 0.75], ["Tetrahymena", 590, 558, 0.85, 2.5],
    ["Halteria", 437, 326, 0.94], ["Dinobryon", 1058, 136, 0.8, -1.18]
  ];
  const BUCKET = 160, COLS = Math.ceil(W / BUCKET);
  const STEP = 1 / 30;

  class World {
    constructor(seed = 909, section = 0, dense = false) {
      this.rand = random(seed);
      this.heredity = random(seed ^ 0x14ac789);
      this.water = new Water();
      this.section = section;
      this.limits = dense ? {...limits, patches: 8400, food: 11200, patchGrowth: 9600, plastic: 4200} : limits;
      this.basin = new basin.Basin(this, ground, lake);
      this.micro = new micro.Bed(this.water, random(seed ^ 0x35ef19), ground, dense);
      this.pollution = new pollution.Load(this, random(seed ^ 0x42dc1a), ground, lake);
      this.plants = vegetation();
      this.tardigrade = community.createBear(1650, ground);
      this.water.plantMask(this.plants);
      this.cells = [];
      this.rotifers = [];
      this.food = [];
      this.ripples = [];
      this.events = [];
      this.archive = [];
      this.contacts = new contacts.Network(this);
      this.feeding = new trophic.Meals();
      this.history = [];
      this.totals = {born: 0, hunted: 0, lost: 0, filtered: 0, scavenged: 0, rotifersEaten: 0};
      this.bins = Array.from({length: COLS * Math.ceil(H / BUCKET)}, () => []);
      this.counts = Object.fromEntries(species.map(s => [s.name, 0]));
      this.time = this.tick = 0;
      this.id = section * 1000000;
      this.current = this.richness = this.light = this.sun = this.aeration = this.osmosis = 1;
      this.temperature = 21;
      this.climate = new succession.Climate();
      this.seasonal = false;
      this.yearSeconds = 240;
      this.rate = 1;
      this.q10 = 2;
      this.photoperiod = 14;
      this.daySeconds = 180;
      this.closed = false;
      this.cycle = false;
      this.immigration = true;
      if (!section) for (const [name, x, y, size, angle] of opening) {
        const c = this.add(name, x + 2280, y + 1130, size, angle);
        c.featured = true;
        c.energy = 0.78;
      }
      for (const s of species) {
        if (!s.rare) while (this.counts[s.name] < s.west) this.scatter(s, false);
      }
      for (const s of species) {
        if (!s.rare) while (this.counts[s.name] < s.count) this.scatter(s, true);
      }
      for (let j = 0; j < this.limits.patches; j++) this.sow();
      for (const s of rotifers.kinds) {
        for (let j = 0; j < s.count; j++) this.scatter(s);
      }
      // Introduce the new founders last so the reference community and
      // bacterial shading pattern stay comparable for an unchanged seed.
      for (const s of species) if (s.rare) this.scatter(s);
      lake.initialize(this);
      this.water.solve(this);
      this.census();
    }

    get waterTemperature() {
      return clamp(this.temperature + 7 * this.climate.warmth, 4, 34);
    }

    individuals() {
      return this.cells.concat(this.rotifers);
    }

    abundance(s) {
      return s.rotifer ? this.rotifers.filter(c => c.s === s && !c.dead).length : this.counts[s.name];
    }

    scatter(s, east = s.eastOnly || this.rand() < 0.5) {
      let x, y;
      for (let tries = 0; tries < 48; tries++) {
        x = east ? basin.position(s, this.rand) : 96 + this.rand() * (W / 2 - 192);
        const base = ground(x);
        y = s.oxygenBand || s.glide ? base - s.r - 25 : s.woodland ? base - 60 - this.rand() * 310 :
          (s.nano && s.bottom || s.name === "Difflugia") ? base - s.r - 5 : s.anchor || s.bottom ? base - (65 + this.rand() * 190) :
          97 + this.rand() * (base - 205) * (s.habitat === "Sunlit water" ? 0.62 : 1);
        if (!this.section && !this.tick && Math.abs(x - 3000) < 797 && y > 1190 && s.r > 10) continue;
        if (this.cells.every(c => (c.x - x) ** 2 + (c.y - y) ** 2 > ((c.r + s.r) * 1.18) ** 2)) break;
      }
      return this.add(s.name, x, y, 0.68 + this.rand() * 0.47, undefined, "immigration");
    }

    add(name, x, y, scale = 1, angle = this.rand() * TAU, source = "introduced") {
      const s = types[name], r = s.r * scale;
      if (s.rotifer && this.rotifers.length >= rotifers.limit) return null;
      x = clamp(x, r + 28, W - r - 28);
      const base = ground(x);
      y = clamp(y, r + 28, base - r - 3);
      const c = {
        s, x, y, r, a: angle, id: ++this.id, phase: this.rand() * TAU, age: 0, gen: 1,
        energy: 0.42 + this.rand() * 0.44, u: 0, v: 0, turn: 0, meals: 0, gut: 0, flash: 0,
        rest: 0, recoil: 0, ext: 1, activity: "Drifting", chase: null,
        plastic: 0, plasticArea: 0, contactStress: 0, lastZone: basin.zone(x), crossings: 0,
        leaf: null, fear: null, refuge: null, pursuit: null, held: null, heldBy: null,
        patch: null, revisits: 0, failedDiet: null, cautionUntil: 0, poorSite: 0, departure: null,
        section: this.section, transit: 0,
        sx: 0, sy: 0, patches: 0, touched: false, foodAngle: null, caught: null,
        lastMeal: "", lastGraze: false, cyst: false, mate: null, infection: null, carrier: null,
        // Reserve optional slots in the same order for every swimmer. A common
        // object layout keeps mixed-species updates fast in the large pond.
        featured: false, digesting: false, memory: undefined, turnSide: undefined,
        lag: undefined, bands: undefined, nextBands: undefined, vacuoles: undefined, pulses: undefined,
        edge: undefined, nextEdge: undefined, wrap: undefined, tilt: undefined, length: undefined,
        ax: undefined, ay: undefined, reach: undefined, probe: undefined, direction: undefined, reverseAt: undefined,
        encounter: undefined, pursuer: undefined, pursuitTime: undefined, avoidPrey: undefined,
        retryAt: undefined, yieldUntil: undefined, repelUntil: undefined, firedAt: undefined,
        scraped: undefined, handling: undefined, drain: undefined, plasticUntil: undefined,
        matingType: undefined, readyAt: undefined, exchanges: undefined, load: undefined,
        withdraw: undefined, eggAge: undefined, eggSpines: undefined, exposure: undefined,
        spines: undefined, crown: undefined, parent: undefined, since: undefined,
        quarry: s.nano ? {} : null, bend: 0, signalAt: 0, refractory: 0, relayed: 0,
        grains: 0, shell: 0, nextGrain: 0, zooids: s.name === "Epistylis" || s.branched ? 2 : 0,
        repair: 0, valve: 1, test: 0, bias: 0,
        clearance: s.bottom ? Math.max(r, base - y) : 0
      };
      life.initialize(c);
      if (s.glide) {
        c.a = angle;
        c.direction = cos(angle) < 0 ? -1 : 1;
        c.reverseAt = 3 + this.rand() * 7;
      }
      c.body = 0.18 + 0.003 * r;
      cycles.initialize(this, c);
      if (s.rotifer) rotifers.initialize(c);
      if (source) lake.input(this, source, lake.organic(c));
      c.burst = c.stun = c.startle = 0;
      if (s.trunk) c.probe = 0;
      if (s.anchor) {
        c.tilt = Math.abs(angle) < 0.6 ? angle : this.rand() * 0.74 - 0.37;
        c.length = clamp(base - y, r * 1.65, s.rigid ? 4 * r : s.name === "Stentor" ? 236 : 363);
        c.ax = clamp(x - sin(c.tilt) * c.length * 0.64, 30, W - 30);
        c.ay = ground(c.ax);
        c.length = clamp(c.ay - y, r * 1.65, s.rigid ? 4 * r : s.name === "Stentor" ? 236 : 363);
        this.anchor(c, 0);
      }
      if (s.rotifer) this.rotifers.push(c);
      else {
        this.cells.push(c);
        this.counts[name]++;
      }
      return c;
    }

    provision(c, reserve) {
      lake.input(this, "introduced", reserve - c.energy);
      c.energy = reserve;
    }

    particle(x, y, detritus = false, type = microbes[0], internalMass, source = "feeding") {
      if (this.food.length >= this.limits.food) {
        if (internalMass) this.water.pom[this.water.cell(x, y)] += internalMass;
        return;
      }
      const s = detritus ? debris : type;
      x = clamp(x, 26, W - 26);
      y = clamp(y, 26, ground(x) - 5);
      const phase = this.rand() * TAU;
      const p = {x, y, u: 0, v: 0, s, r: s.r, a: phase, phase, age: 0, rate: 0, growth: 0,
        activity: "Drifting", attached: false, life: (detritus ? 10 : s.benthic ? 130 : 65) * (0.6 + this.rand())};
      p.mass = internalMass ?? (detritus ? 0.16 : 0.074);
      if (!detritus) {
        p.cells = Math.round(p.mass * 1e5 / 0.074);
        micro.seed(p, this.micro.count, this.micro.rand, ground, W);
      }
      if (internalMass === undefined) lake.input(this, source, p.mass);
      this.food.push(p);
      return p;
    }

    sow() {
      const x = 35 + this.rand() * (W - 70);
      const s = community.choose(this.rand);
      const y = s.benthic ? ground(x) - 6 - this.rand() * 16 : 32 + (ground(x) - 40) * (1 - this.rand() ** 1.32);
      this.particle(x, y, false, s, undefined, "upstream patches");
    }

    feed(x, y) {
      y = Math.min(y, ground(x) - 25);
      for (let j = 0; j < 72; j++) {
        const d = this.rand() ** 0.62 * 85, a = this.rand() * TAU;
        this.particle(x + d * cos(a), y + d * sin(a), j % 7 === 0, microbes[j % 3]);
      }
      this.ripple(x, y, "#ffe192", 86);
    }

    plume(x, y) {
      // Dissolved organic matter is food, not a decorative tracer.
      const w = this.water;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        w.carbon[w.cell(x + j * DX, y + k * DX)] += (j ? 1 : 2) * (k ? 1 : 2) / 8;
      }
      lake.input(this, "organic plume", 2);
      this.ripple(x, y, "#ffd887", 54);
    }

    flake(x, y, mass = 2) {
      if (!(mass > 0 && Number.isFinite(mass))) return;
      lake.input(this, "food flakes", mass);
      const w = this.water;
      for (let k = 0; k < 16; k++) {
        const px = x + (this.rand() - 0.5) * 68, py = y + (this.rand() - 0.5) * 40;
        w.pom[w.cell(px, py)] += mass / 32;
        this.particle(px, py, true, debris, mass / 32);
      }
      this.ripple(x, y, "#edac66", 60);
    }

    offer(c) {
      // Place real prey nearby rather than crediting a meal. Capture can fail.
      if (!c || c.dead || c.plant || c.dispersal || !c.s.diet.length) return false;
      const name = c.s.diet[0];
      const d = c.r * (c.s.neck ? 2 : c.s.rays || c.s.suctor ? 1.58 : c.edge ? 1.12 : c.s.anchor ? 1.22 : 0.86);
      const x = c.x + d * cos(c.a), y = c.y + d * sin(c.a);
      if (c.s === bear) {
        if (this.cells.length >= limits.cells) return false;
        const px = c.x + c.direction * c.r;
        this.add(name, px, ground(px) - 60, 0.82);
      } else if (name === "Detritus") {
        if (this.food.length >= this.limits.food) return false;
        this.particle(x, y, true);
      } else if (name === "Bacteria") {
        if (this.food.length > this.limits.food - 24) return false;
        for (let j = 0; j < 24; j++) this.particle(x + 37 * (this.rand() - 0.5), y + 37 * (this.rand() - 0.5),
          false, c.s.nano && j % 2 ? microbes[5] : microbes[0]);
      } else {
        if (!types[name].rotifer && this.cells.length >= limits.cells) return false;
        if (!this.add(name, x, y, 0.78, c.a + Math.PI)) return false;
      }
      this.ripple(x, y, "#f4e287", 45);
      return name;
    }

    census() {
      this.climate.sample(this);
      this.basin.sample();
      let producers = 0, predators = 0, oxygen = 0, carbon = 0;
      for (const c of this.cells) {
        if (c.s.hunter || c.s.rays) predators++;
        else if (c.s.photo) producers++;
      }
      const w = this.water;
      for (const i of w.wet) { oxygen += w.o[i]; carbon += w.carbon[i]; }
      const patches = Object.fromEntries(microbes.map(s => [s.name, 0]));
      let samples = 0;
      for (const p of this.food) if (p.s.bacterium && !p.dead) {
        patches[p.s.name]++;
        samples += p.samples;
      }
      this.history.push({time: this.time, producers, predators, patches, samples, grazers: this.cells.length - producers - predators,
        oxygen: oxygen / w.wet.length, carbon: carbon / w.wet.length, ...this.totals});
      if (this.history.length > 181) this.history.shift();
    }

    stir(x, y, dx, dy, pulse) {
      y = Math.min(y, ground(x) - 18);
      if (pulse && ground(x) - y < 180) {
        this.climate.silt += (1 - this.climate.silt) * 0.055;
        this.pollution.lift(x, y);
        this.basin.disturb(x, y);
        const w = this.water;
        for (let j = -4; j <= 4; j++) {
          let i = w.cell(x + j * DX, H);
          const k = i + NX;
          if (!w.sediment[k]) continue;
          this.micro.erode(this, this.micro.column(x + j * DX, w), 0.25);
          i = w.cell(x + j * DX, y - 36);
          // Porewater exchanges in both directions; erosion only lifts solids.
          const lift = 0.42 * w.mud[k];
          w.mud[k] -= lift;
          w.mud[i] += lift;
          for (const field of [...w.solutes, w.pom]) {
            const delta = 0.24 * (field[k] - field[i]);
            field[k] -= delta; field[i] += delta;
          }
        }
      }
      this.stirrer = {x, y, dx: clamp(dx * 8, -200, 200), dy: clamp(dy * 8, -200, 200), spin: pulse ? 770 : 175, t: this.time};
      if (pulse) this.ripple(x, y, "#9aeee4", 184);
      for (const c of this.individuals()) {
        if ((x - c.x) ** 2 + (y - c.y) ** 2 >= 235 ** 2) continue;
        if (c.s.rotifer) c.withdraw = 0.82;
        if (c.s.anchor || c.s.contractile) this.contacts.disturb(c, pulse ? 1 : 0.39);
        if (c.s.jumper) this.jump(c, x, y);
        if (pulse && (c.held || c.caught || c.wrap > 0)) this.contacts.release(c, "A disturbance broke contact.");
        if (pulse && c.mate) cycles.separate(this, c, false);
      }
    }

    ripple(x, y, color, radius) {
      this.ripples.push({x, y, color, radius, t: this.time});
    }

    record(c, text) {
      this.events.unshift({time: this.time, text: c.s.name + " " + text, c, x: c.x, y: c.y});
      if (this.events.length > 32) this.events.pop();
    }

    contract(c) {
      if (c.s.rigid && !c.s.colony) return;
      if (!c.dispersal && c.recoil <= 0 && c.ext > 0.88) {
        c.recoil = 0.5 + this.rand() * 0.48;
        if (c.s.name === "Vorticella" || c.s.contractile || c.s.relay) {
          c.refractory = this.time + 3.2;
          c.signalAt = 0;
          // A short mechanical pulse travels locally, not an instantaneous
          // recursive contraction of an entire colony.
          for (const q of this.cells) {
            if (q === c || q.dead || q.dispersal || q.signalAt || q.refractory > this.time ||
                !(q.s.contractile || q.s.name === "Vorticella" || q.s.relay)) continue;
            const d = Math.hypot(q.x - c.x, q.y - c.y);
            if (d < (c.s.contractile ? 217 : 128)) q.signalAt = this.time + 0.08 + d / 760;
          }
        }
        if (c.s.contractile) {
          const dx = cos(c.a), dy = sin(c.a);
          for (const sign of [-1, 1]) {
            this.water.impulse(c.x + sign * dx * c.r * 0.68, c.y + sign * dy * c.r * 0.68,
              -sign * 114 * dx, -sign * 114 * dy, 92);
          }
        }
        this.record(c, "contracted");
      }
    }

    injure(c) {
      if (!c.s.habituates || c.dead || c.repair) return;
      const removed = 0.24 * c.body;
      c.body -= removed;
      this.water.pom[this.water.cell(c.x, c.y)] += removed;
      c.repair = 1;
      this.contract(c);
      this.record(c, "lost its oral crown");
    }

    jump(c, x, y) {
      if (c.startle > 0 || c.stun > 0 || c.heldBy || c.atp < 0.12) return;
      c.a = atan2(c.y - y, c.x - x);
      c.burst = 0.31;
      c.startle = c.s.paddles ? 2.7 : 1.15;
      c.atp -= 0.07;
      this.record(c, "jumped away");
    }

    anchor(c, dt) {
      if (c.s.habituates) c.habituation *= exp(-dt / 36);
      c.recoil -= dt;
      c.ext += ((c.recoil > 0 ? 0.05 : 1) - c.ext) * Math.min(1, dt * (c.recoil > 0 ? 22 : 1.42));
      const tilt = c.tilt + 0.075 * sin(this.time * 1.26 + c.phase) + clamp(c.u * 0.007, -0.35, 0.35);
      c.a = tilt - Math.PI / 2;
      const extension = c.s.rigid ? 1 : c.ext;
      c.x = c.ax + sin(tilt) * c.length * 0.64 * extension;
      c.y = c.ay - c.r * 0.85 - (c.length - c.r * 0.85) * extension;
      c.y = Math.min(c.y, ground(c.x) - c.r * 0.7);
      if (c.s.suctor) {
        c.activity = "Tentacles extended";
        return;
      }
      c.activity = c.ext < 0.4 ? "Contracted" : c.ext < 0.89 ? "Extending" : "Filter feeding";
      if (c.ext > 0.89 && c.age - c.ignoredAt < 1.4) c.activity = "Ignoring a familiar tap";
      if (this.tick % 2 === 0 && dt) this.water.pump(c);
    }

    comparePumps(a, b) {
      // Freeze geometry and motor effort. Borrow only the read-only terrain
      // and drag maps; never consume the live solver's accumulated forces.
      const probe = Object.create(this.water);
      for (const key of ["fx", "fy", "u", "v", "u2", "v2"]) probe[key] = new Float32Array(NX * NY);
      const still = {current: 0, climate: this.climate, basin: this.basin, waterTemperature: this.waterTemperature};
      const read = pair => {
        probe.pump(a);
        if (pair) probe.pump(b);
        probe.solve(still);
        return probe.intakeAt(a, {}).inward;
      };
      return {alone: read(false), together: read(true), time: this.time};
    }

    index() {
      for (const list of this.bins) list.length = 0;
      for (const list of [this.cells, this.rotifers, this.food]) {
        for (const p of list) this.bins[floor(p.x / BUCKET) + floor(p.y / BUCKET) * COLS].push(p);
      }
    }

    sense(c) {
      const {x, y, s, r} = c;
      const range = s.paddles ? 245 : s.hunter ? 224 : s.scavenger ? 188 : r + 96;
      let nearest = range ** 2, risk = ((s.paddles ? 210 : r + 81) * c.vigilance) ** 2, victim, threat;
      let partner, pairDist = range ** 2;
      const receptive = cycles.receptive(c);
      let sx = 0, sy = 0, touched = false, foodX = 0, foodY = 0;
      let patches = 0;
      const x1 = Math.max(0, floor((x - range) / BUCKET));
      const x2 = Math.min(COLS - 1, floor((x + range) / BUCKET));
      const y1 = Math.max(0, floor((y - range) / BUCKET));
      const y2 = Math.min(Math.ceil(H / BUCKET) - 1, floor((y + range) / BUCKET));
      for (let j = y1; j <= y2; j++) {
        for (let i = x1; i <= x2; i++) {
          for (const p of this.bins[j * COLS + i]) {
            if (p === c || p.dead || p.carrier || (p.s === debris && !s.scavenger) || p.cyst || p.digesting ||
                (p.heldBy && p.heldBy !== c)) continue;
            const dx = p.x - x, dy = p.y - y, d = dx * dx + dy * dy;
            if (d > range * range) continue;
            if (receptive && p.s === s && p.matingType !== c.matingType && d < pairDist && cycles.receptive(p)) {
              partner = p; pairDist = d;
            }
            if (s.parasite && (p.infection || p.division)) continue;
            const sheltered = p.id && s.hunter && contacts.inCover(this.water, p);
            const avoiding = p.id && p.id === c.avoidPrey && c.age < c.retryAt;
            const edible = !sheltered && !avoiding && eats(s, p.s) && (!s.hunter || p.r <= r * (s.specialist ? 3 : 1.6));
            if (p.s.bacterium) patches++;
            if ((s.grazer || s.seeker) && p.s.bacterium) {
              foodX += dx / (d + 550); foodY += dy / (d + 550);
            }
            const accessible = !s.anchor || dx * cos(c.a) + dy * sin(c.a) > -0.23 * r;
            let score = s.scavenger && p.s === debris ? d * 0.035 : d;
            if (s.nano && p.s.bacterium && edible) score = micro.closest(p, x, y, ground, c.quarry);
            if (p.id && edible) {
              if (s.corona || (s.jaws && p.s.rotifer)) score *= 0.43;
              if (s.hunter) {
                if (c.failedDiet === p.s && c.age < c.cautionUntil && c.energy > 0.25) score *= 6;
                // Remember a moving target; favor affordable handling times.
                const load = p.r / r;
                score *= (p === c.pursuit ? 0.47 : 1) * (0.72 + 0.28 * load / (s.specialist ? 2 : 1));
              }
              if (p.armor) score *= 1 + 2 * p.armor;
              if (s.host && p.s === types.Chlorella) score *= 0.18 + 0.45 * c.symbionts;
            }
            if (edible && accessible && score < nearest && c.gut <= 0 && c.mealBags.length < 6) {
              nearest = score;
              victim = p;
            }
            if (!p.id) continue;
            const enemy = eats(p.s, s) && p.gut <= 0 && !p.withdraw && !p.dispersal && !p.heldBy && !p.mate && p.atp > 0.05 &&
              !(p.avoidPrey === c.id && p.age < p.retryAt) && !(p.s.hunter && contacts.inCover(this.water, c));
            if (enemy && d < risk) { threat = p; risk = d; }
            if (s.anchor && !s.suctor && !p.s.anchor && p.r > 25 && d < (r + p.r * 0.83) ** 2) {
              touched = true;
              if (!c.touched && this.time >= c.rest) {
                this.contacts.disturb(c, 0.58);
                c.rest = this.time + 6;
              }
            }
            const gap = (r + p.r) * 0.86;
            if (!edible && !enemy && d < gap * gap) {
              const repel = 0.82 * (1 - sqrt(d) / gap);
              sx -= dx * repel; sy -= dy * repel;
            }
          }
        }
      }
      c.sx = sx; c.sy = sy; c.touched = touched;
      c.patches = patches;
      if (s.grazer || s.seeker) c.foodAngle = foodX || foodY ? atan2(foodY, foodX) : null;
      if (threat && threat !== c.fear) c.attacks++;
      c.fear = threat;
      if (s.leafGrazer) c.leaf = this.basin.forage(c);
      if (partner) cycles.pair(this, c, partner);
      if (c.mate) { c.chase = null; return; }
      c.refuge = contacts.refuge(this.water, c, threat);
      if (c.caught?.dead || threat) c.caught = null;
      const keep = c.wrap > 0 && c.chase && !c.chase.dead && !c.chase.heldBy && !c.chase.cyst;
      const target = c.caught || (keep ? c.chase : victim);
      c.chase = this.contacts.select(c, c.withdraw || c.age < c.yieldUntil || c.age < c.repelUntil ? null : target, threat);
    }

    eat(c, p, sampleIndex) {
      if (p.dead || (p.heldBy && p.heldBy !== c) || this.contacts.reject(c, p)) return;
      let meal;
      if (c.s.nano && p.points && p.samples > 1) {
        const k = sampleIndex ?? 31 - Math.clz32(p.live);
        meal = micro.bite(p, k);
        if (!meal) return;
        this.feeding.record(this.time, p, c, meal);
      } else meal = this.die(p, c);
      if (c.s.nano && p.s.bacterium) this.micro.bites++;
      const retained = c.s.host && p.s === types.Chlorella && c.symbionts < 0.99;
      if (retained) {
        const partner = Math.min(0.18 - c.partnerC, 0.32 * meal);
        meal -= partner;
        c.partnerC += partner;
        c.symbionts = c.partnerC / 0.18;
        this.contacts.note("partners", c, p, "retained algae from",
          `${partner.toFixed(3)} C joined the symbionts. The remaining ingestible portion enters a food vacuole.`);
      } else if (p.id) {
        this.contacts.note("captures", c, p, "caught", `${meal.toFixed(3)} C entered digestion. The uneaten fraction became detritus.`);
      }
      c.meals++;
      life.ingest(c, p, meal);
      behavior.meal(this, c, p);
      c.lastGraze = !!(p.s.photo && !retained);
      if (c.lastGraze) this.water.cue[this.water.cell(p.x, p.y)] += 1;
      if (c.s.digestiveCyst) {
        c.digesting = true;
        c.swim = 0;
        this.record(c, "formed a digestive cyst");
      }
      if (p.s.rotifer) this.totals.rotifersEaten++;
      else if (p.id) this.totals.hunted++;
      else if (p.s.detritus) this.totals.scavenged++;
      else this.totals.filtered++;
      c.flash = 1;
      c.lastMeal = p.s.name;
      if (p.id || c.s.anchor || p.s.detritus || c.s.grazer) {
        this.record(c, (p.s.detritus ? "scavenged " : p.id ? "ate " : "filtered ") + p.s.name);
      }
    }

    grazeField(c, dt) {
      if (!c.s.filtersPOM && !c.s.filmGrazer) return;
      if (c.gut > 0 || c.motor < 0.1 || c.mealBags.length >= 6 || c.dispersal || c.ext < 0.85 ||
          c.wrap > 0 || c.held || c.heldBy || c.caught || c.stun > 0) return;
      if (c.s.corona && (c.crown < 0.8 || c.fear || c.burst)) return;
      const w = this.water, filter = c.s.filtersPOM;
      const x = c.x + 0.73 * c.r * cos(c.a);
      if (!filter && ground(c.x) - c.y > c.r + 28) return;
      const i = w.cell(x, filter ? c.y + 0.73 * c.r * sin(c.a) : ground(x) - 1);
      const pool = filter ? w.pom : w.biofilm;
      const site = !filter && w.sediment[i + NX] ? i + NX : i;
      const stock = pool[site];
      if (stock < 0.006) return;
      // Attached matrix limits access. Surface feeders scrape it away first,
      // exposing biomass to the next grazer rather than creating more food.
      const cover = filter ? 0 : lake.core.monod(w.eps[site], 0.025);
      const hazard = c.motor * (c.intake?.delivery ?? 1) * (filter ? 0.85 : 0.27) * lake.core.monod(stock, 0.08);
      if (this.rand() >= lake.core.fraction(hazard, dt)) return;
      const stripped = Math.min(w.eps[site], cover * 0.024);
      if (stripped) {
        w.eps[site] -= stripped;
        w.pom[site] += stripped;
        c.scraped = (c.scraped || 0) + stripped;
      }
      const taken = Math.min(c.s.nano ? 0.008 : 0.053, 0.55 * stock) * (1 - 0.81 * cover);
      pool[site] -= taken;
      if (!filter) this.micro.scrape(this.micro.column(x, w), taken + stripped);
      c.lastGraze = false;
      const name = filter ? "Fine detritus" : "Biofilm";
      const portion = {s: {name, detritus: filter, color: filter ? "#deb066" : "#65e6b0"}};
      this.feeding.record(this.time, portion, c, taken);
      life.ingest(c, portion, taken);
      c.lastMeal = name;
      if (filter) c.poorSite = 0;
      c.meals++;
      c.flash = 1;
      if (filter) this.totals.scavenged++;
      else this.totals.filtered++;
    }

    die(c, predator, reason = "Recycled") {
      if (c.dead) return 0;
      if (c.shell || c.grains) {
        this.micro.column(c.x, this.water).grains += c.shell + c.grains;
        c.grains = c.shell = 0;
      }
      if (c.mate) cycles.separate(this, c, false);
      if (c.carrier || c.infection) cycles.detach(c);
      if (c.id) this.contacts.unlink(c);
      const mass = lake.organic(c);
      const taken = predator ? mass * (c.id ? 0.76 : 1) : 0;
      if (predator) this.feeding.record(this.time, c, predator, taken);
      c.dead = true;
      this.pollution.lost(c, predator);
      c.fate = predator ? "Eaten by " + predator.s.name : "Returned to detritus";
      if (!c.id) {
        if (!predator) this.water.pom[this.water.cell(c.x, c.y)] += mass;
        return taken;
      }
      cycles.ended(this, c, predator, reason);
      if (!c.s.rotifer) this.counts[c.s.name]--;
      if (!predator) {
        if (!c.s.rotifer) this.totals.lost++;
        this.record(c, "died");
      }
      const fragments = predator ? 1 : 6;
      for (let i = 0; i < fragments; i++) {
        this.particle(c.x + (this.rand() - 0.5) * c.r, c.y + (this.rand() - 0.5) * c.r, true, debris, (mass - taken) / fragments);
      }
      return taken;
    }

    disperse(c, dt, rate) {
      // A daughter Vorticella first separates as a swimming telotroch.
      const seeking = c.dispersal > 3.5;
      c.dispersal += dt;
      c.a += dt * (0.81 * sin(c.dispersal * 2 + c.phase) + this.water.rotation(c));
      if (seeking) {
        if (!c.landing || (this.tick + c.id) % 6 === 0) c.landing = behavior.site(this.water, c);
        const target = atan2(Math.max(6, ground(c.x) - c.r - c.y), c.landing.x - c.x);
        c.a += clamp(atan2(sin(target - c.a), cos(target - c.a)), -dt * 3, dt * 3);
      }
      c.swim = 48 * c.motor * rate;
      c.x = clamp(c.x + dt * (cos(c.a) * c.swim + c.u), c.r + 26, W - c.r - 26);
      const bed = ground(c.x);
      c.y = clamp(c.y + dt * (sin(c.a) * c.swim + c.v), c.r + 26, bed - c.r);
      c.activity = seeking ? "Seeking substrate" : c.departure ? "Leaving old stalk" : "Swimming daughter";
      if (seeking && c.y >= bed - c.r * 1.14 &&
          (c.dispersal > 16 || (c.landing.score > 0.42 && Math.abs(c.x - c.landing.x) < 32))) {
        c.dispersal = 0;
        c.ax = c.x; c.ay = bed; c.ext = 0.05; c.swim = 0;
        c.length = c.r * (4 + this.rand() * 2.6);
        c.landing = c.departure = null;
        this.contacts.note("settlements", c, null, "attached to the bed", "Pumping resumes as the new stalk extends.");
        this.record(c, "settled on the bed");
      }
    }

    // Keep the victim's inventory in one place until feeding completes.
    // A lost contact or a dead predator frees it without duplicating biomass.
    capture(c, p, dt) {
      const specialist = c.s.specialist;
      if (c.held && (c.held.dead || c.held.cyst || c.fear || c.atp < 0.05 || c.held.burst)) {
        this.contacts.release(c, c.fear ? "A threat interrupted feeding." : "The grip failed before ingestion.");
        return false;
      }
      if (!c.held && p && !p.heldBy && !p.burst && !p.cyst && !p.digesting && !c.fear &&
          c.gut <= 0 && c.atp >= 0.05 && c.mealBags.length < 6 && !(c.s.hunter && contacts.inCover(this.water, p))) {
        const dx = p.x - c.x, dy = p.y - c.y;
        const along = dx * cos(c.a) + dy * sin(c.a);
        const reach = (c.s.suctor ? 1.82 : 0.88) * c.r + p.r * 0.72;
        const facing = c.s.jaws ? c.crown > 0.8 && along > 0.32 * Math.hypot(dx, dy) :
          specialist ? along >= -0.1 * p.r : !(c.s.suctor || c.s.frontal) || along > 0;
        if (dx * dx + dy * dy < reach * reach && facing) {
          if (c.s.jaws && rotifers.deflect(this, c, p)) return false;
          if (p.held || p.pursuit) this.contacts.release(p, "The hunter became prey.");
          if (p.mate) cycles.separate(this, p, false);
          c.held = p; p.heldBy = c;
          c.drain = 0;
          c.handling = c.s.jaws ? 1.25 + 2.4 * p.r / c.r : specialist ? 0.85 + 1.2 * p.r / c.r : c.s.siphon;
          this.contacts.note("grip", c, p, "gripped", "No biomass has changed hands yet. A disturbance can break contact.");
        }
      }
      if (!c.held) return false;
      c.chase = c.held;
      c.activity = (c.s.jaws ? "Grasping " : specialist ? "Swallowing " : c.s.suctor ? "Drawing in " : "Piercing ") + c.held.s.name;
      c.swim = 0;
      c.drain += dt * c.motor / c.handling;
      if (specialist || c.s.jaws) {
        const held = c.held;
        c.a = atan2(held.y - c.y, held.x - c.x);
        const d = c.r * (0.73 - 0.54 * c.drain);
        const f = Math.min(1, dt * 1.1 * c.motor);
        held.x = clamp(held.x + (c.x + d * cos(c.a) - held.x) * f, held.r + 25, W - held.r - 25);
        held.y = clamp(held.y + (c.y + d * sin(c.a) - held.y) * f, held.r + 25, ground(held.x) - held.r);
      }
      if (c.drain >= 1) {
        const prey = c.held;
        prey.heldBy = null; c.held = null;
        this.eat(c, prey);
      }
      return true;
    }

    move(c, dt, rate) {
      const {s, x, y, r} = c;
      const enemy = c.fear && !c.fear.dead ? c.fear : null;
      if (c.dispersal) { this.disperse(c, dt, rate); return; }
      if (c.heldBy && !c.heldBy.dead && !c.heldBy.cyst) {
        c.swim = 0; c.activity = "Held by " + c.heldBy.s.name;
        return;
      }
      c.heldBy = null;
      if (c.stun > 0) {
        c.stun -= dt; c.swim = 0; c.activity = "Held by Dileptus";
        return;
      }
      this.contacts.pursue(c, dt);
      let p = c.chase && !c.chase.dead ? c.chase : null;
      if (p && (p.cyst || p.digesting || p.carrier || (p.heldBy && p.heldBy !== c) ||
          (!c.held && s.hunter && p.id && contacts.inCover(this.water, p)))) p = null;
      if (p && !c.withdraw && this.contacts.repel(c, p)) p = null;
      if (s.nano && p?.points) micro.closest(p, c.x, c.y, ground, c.quarry);
      if ((s.siphon || s.specialist || s.jaws) && this.capture(c, p, dt)) return;
      if (s.jumper) {
        c.startle -= dt;
        c.burst = Math.max(0, c.burst - dt);
        if (enemy) this.jump(c, enemy.x, enemy.y);
      }
      if (s.contractile) {
        if (enemy || Math.hypot(c.u, c.v) > 66) this.contract(c);
        c.recoil -= dt;
        c.ext += ((c.recoil > 0 ? 0.36 : 1) - c.ext) * Math.min(1, dt * (c.recoil > 0 ? 25 : 1.65));
      }
      if (s.anchor) {
        if (Math.abs(c.u) + Math.abs(c.v) > 90) this.contacts.disturb(c, 1);
        else if (this.rand() < dt * 0.013) this.contacts.disturb(c, 0.35);
        this.anchor(c, dt);
      } else {
        if (s.speed) {
          const i = this.water.cell(x, y);
          const aerotactic = s.name === "Paramecium" || s.name === "P. bursaria";
          const signal = s.oxygenBand ? -Math.abs(this.water.o[i] - s.oxygenBand) :
            s.osmotroph ? this.water.carbon[i] : s.tax ? this.water.light[i] * s.tax : aerotactic ? this.water.o[i] - y / H * 0.05 :
            this.water.carbon[i] + (c.patches || 0) * 0.045;
          const delta = signal - (c.memory ?? signal);
          c.memory = signal - delta * exp(-dt / 0.85);
          if (!s.bottom && this.rand() < lake.core.fraction(0.11 * exp(clamp(-6 * delta, -2, 2)), dt)) {
            c.a += c.motor * (this.rand() - 0.5) * Math.PI;
          }
          const rotational = 0.022 * (20 / Math.max(12, r)) ** 3;
          c.a += (this.rand() - 0.5) * sqrt(24 * rotational * dt)
            + dt * c.motor * 0.34 * sin(this.time * 1.6 + c.phase);
        }
        if (!s.bottom) c.a += dt * this.water.rotation(c);
        let speed = s.speed * c.pace * rate * (0.82 + 0.22 * sin(this.time * 1.3 + c.phase));
        let target;
        c.activity = s.bottom ? "Creeping" : s.photo && c.production > 0.14 ? "Photosynthesizing" :
          s.rays ? "Waiting for prey" : s.speed ? "Swimming" : "Drifting";
        if (s.uptake && c.production < 0.18) c.activity = "Absorbing organics";
        if (c.burst > 0) {
          speed = (s.paddles ? 770 : 355) * c.burst / 0.31;
          c.activity = s.paddles ? "Paddle escape" : "Escape jump";
        } else if (c.age < c.repelUntil || c.age < c.yieldUntil) {
          speed *= 1.35;
          c.activity = c.age < c.repelUntil ? "Repelled by prey" : "Yielding to another hunter";
        } else if (enemy && s.speed > 5) {
          target = c.refuge ? atan2(c.refuge.y - y, c.refuge.x - x) : atan2(y - enemy.y, x - enemy.x);
          speed *= 1.85;
          c.activity = c.refuge ? "Darting into cover" : "Evading " + enemy.s.name;
        } else if (s.oxygenBand && Math.abs(c.oxygen - s.oxygenBand) > 0.055) {
          target = c.oxygen > s.oxygenBand ? Math.PI / 2 : -Math.PI / 2;
          c.activity = "Seeking oxygen boundary";
        } else if (c.leaf && !c.leaf.dead && c.gut <= 0 && !c.wrap && !p?.id) {
          target = atan2(c.leaf.y - y, c.leaf.x - x);
          c.activity = "Approaching leaf film";
        } else if (s.nano && p?.points) {
          target = atan2(c.quarry.y - y, c.quarry.x - x);
          speed *= Math.hypot(c.quarry.x - x, c.quarry.y - y) < 3 * r ? 0.44 : 1.13;
          c.activity = s.collar ? "Filtering through a collar" : "Tracking a bacterial cell";
        } else if (c.patch && (target = behavior.search(c, dt)) != null) {
          speed *= c.patch.returning ? 1.18 : 0.72;
        } else if ((s.grazer || s.seeker) && c.foodAngle != null) {
          target = c.foodAngle;
          c.activity = "Tracking bacteria";
        } else if (p && (s.corona || s.parasite || s.hunter || s.bottom || s.scavenger || s.algalGrazer || (s.host && p.id) || c.energy < 0.7)) {
          const lead = c.pursuit && p.swim ? Math.min(0.65, c.pursuitTime * 0.4) * p.swim : 0;
          target = atan2(p.y - y + lead * sin(p.a), p.x - x + lead * cos(p.a));
          speed *= s.hunter ? 1.7 : 1.12;
          c.activity = "Seeking " + p.s.name;
        } else if (s.brooding) {
          const w = this.water;
          const dx = sin(c.a) * r, dy = -cos(c.a) * r;
          const difference = w.light[w.cell(x - dx, y - dy)] - w.light[w.cell(x + dx, y + dy)];
          c.bias += (clamp(4 * difference, -1, 1) - c.bias) * dt * 3;
          c.a += c.bias * c.motor * dt;
          if (Math.abs(c.bias) > 0.09) c.activity = "Steering toward light";
        } else if (s.tax && this.sun > 0.12) {
          const delta = s.tax * (y / H - (1 - this.sun) * 0.45 - 0.12);
          c.a -= clamp(delta, -0.44, 0.44) * cos(c.a) * dt;
        }
        if (target != null && !c.reverse) {
          const diff = atan2(sin(target - c.a), cos(target - c.a));
          c.a += c.motor * clamp(diff, -3.9 * dt, 3.9 * dt);
        }
        if (c.edge) life.deform(c, p, dt, this.water, ground);
        if (s.name === "Paramecium" || s.name === "P. bursaria") {
          const noseX = x + r * cos(c.a), noseY = y + r * sin(c.a);
          const blocked = noseY > ground(noseX) - 5 || noseX < 30 || noseX > W - 30 || noseY < 30;
          if ((blocked || enemy) && c.avoid <= 0) {
            c.reverse = 0.57;
            c.avoid = 2.4;
            c.turnSide = this.rand() < 0.5 ? -1 : 1;
          }
          c.avoid -= dt;
          if (c.reverse > 0) {
            c.reverse = Math.max(0, c.reverse - dt);
            speed = -s.speed * 1.52 * rate;
            if (c.reverse < 0.3) c.a += c.turnSide * dt * 5.4;
            c.activity = "Reversing cilia";
          }
        }
        if (s.neck) {
          const aim = p && c.gut <= 0 && !enemy;
          const dx = aim ? p.x - x : 0, dy = aim ? p.y - y : 0;
          const reach = c.gut > 0 || enemy ? 0.82 * r : aim ?
            clamp(dx * cos(c.a) + dy * sin(c.a), 0.84 * r, 4.3 * r) : r * (2.52 + 1.68 * sin(2.8 * c.age + c.phase));
          const bend = aim ? clamp(dy * cos(c.a) - dx * sin(c.a), -1.7 * r, 1.7 * r) :
            c.gut > 0 || enemy ? 0 : 1.42 * r * sin(c.age * 4.1 + c.phase);
          const effort = Math.min(1, dt * c.motor * (c.gut > 0 ? 23 : 10));
          c.reach = (c.reach || r) + (reach - (c.reach || r)) * effort;
          c.bend += (bend - c.bend) * effort;
          if (!enemy && c.gut <= 0) {
            speed *= aim ? 0.52 : 0.16;
            c.activity = aim ? "Aiming the hunting tip" : "Sweeping the neck";
          }
        }
        if (s.trunk) c.probe = 0.56 * sin(c.age * 3.3 + c.phase);
        if (s.contractile && c.ext < 0.83) c.activity = "Contracted";
        if (s.colony && s.speed) c.a += dt * 0.19 * c.motor;
        if (s.turbine && !enemy && !p && !c.leaf) {
          c.a += dt * (2.5 + sin(c.age)) * c.motor;
          c.activity = "Spiraling through patches";
        }
        if (s.cirri) {
          speed *= 0.54 + 0.54 * sin(c.beat * 0.58);
          if (!p && !enemy) c.activity = "Stepping on cirri";
        }
        if (s.glide) {
          if (c.age >= c.reverseAt || (x < r + 32 && c.direction < 0) || (x > W - r - 32 && c.direction > 0)) {
            c.direction *= -1;
            c.reverseAt = c.age + 3 + this.rand() * 7;
          }
          c.a = atan2(ground(x + r) - ground(x - r), 2 * r);
          speed *= c.direction;
          c.activity = "Gliding on the bed";
        }
        if (c.gut > 1.2) speed *= 0.5;
        if (s.rotifer && !c.burst) speed *= 0.18 + 0.82 * c.crown;
        speed *= c.motor;
        c.swim = speed;
        const drift = s.bottom ? 0.09 : 1;
        c.x += dt * (cos(c.a) * speed + drift * c.u + (c.sx || 0));
        c.y += dt * (sin(c.a) * speed + drift * c.v + (c.sy || 0) +
          (s.float ? -2.4 : s.sink ? lake.settling(r * 0.22, 4.7 * s.sink, this.waterTemperature) : 0));
        if (s.bottom) {
          c.clearance += dt * (r * 1.08 - c.clearance) * 0.052;
          c.y += dt * (ground(c.x) - c.clearance - c.y) * 1.6;
        }
        if (this.tick % 2 === 0 && speed !== 0 && !s.bottom) {
          // Opposed body/propulsor forces: flagellates pull, most ciliates push.
          const sign = s.corona || (s.tax > 0 && !s.group.includes("ciliate")) ? -1 : 1;
          const ux = cos(c.a), uy = sin(c.a), f = speed * 0.68 * sign;
          const d = Math.max(15, r * 0.65);
          this.water.impulse(x + d * ux, y + d * uy, ux * f, uy * f, r * 0.6 + 27);
          this.water.impulse(x - d * ux, y - d * uy, -ux * f, -uy * f, r * 0.6 + 27);
        }
        if ((s.grazer || s.nano && s.collar) && this.tick % 2 === 0) {
          const ux = cos(c.a), uy = sin(c.a), pump = (s.nano ? 4 : 13) * c.motor;
          this.water.impulse(x + 0.55 * r * ux, y + 0.55 * r * uy, -ux * pump, -uy * pump, 44);
          this.water.impulse(x - 0.55 * r * ux, y - 0.55 * r * uy, ux * pump, uy * pump, 44);
        }
        if (!c.reverse && ((c.x < r + 27 && cos(c.a) < 0) || (c.x > W - r - 27 && cos(c.a) > 0))) c.a = Math.PI - c.a;
        c.x = clamp(c.x, r + 25, W - r - 25);
        const limit = ground(c.x) - r * 0.88 - 3;
        if (!c.reverse && ((c.y < r + 27 && sin(c.a) < 0) || (c.y > limit && sin(c.a) > 0))) c.a = -c.a;
        c.y = clamp(c.y, r + 25, limit);
      }
      if (!s.siphon && !s.specialist && !s.jaws && p && !p.heldBy && !p.burst && !p.cyst && !p.digesting && !enemy && !c.reverse &&
          c.gut <= 0 && c.ext > 0.8 && c.atp > 0.05 && c.mealBags.length < 6) {
        const point = s.nano && p.points ? c.quarry : p;
        const dx = point.x - c.x, dy = point.y - c.y;
        const along = dx * cos(c.a) + dy * sin(c.a);
        const across = Math.abs(dy * cos(c.a) - dx * sin(c.a));
        let hit = dx * dx + dy * dy < ((s.rays ? r * 1.82 : r * 0.71) + p.r * 0.66) ** 2;
        if (s.grazer) hit = along > -0.32 * r && along < r && across < r * 0.69;
        if (s.corona) hit = !c.burst && c.crown > 0.8 && along > 0.16 * r && along < 1.18 * r + p.r && across < r * 0.54;
        if (s.contractile) hit = along > 0 && along < r && across < r * 0.22;
        if (s.trunk) {
          const lateral = dy * cos(c.a) - dx * sin(c.a);
          const contact = along > r * 0.55 && along < r * 2.28 && Math.abs(lateral - (along - r * 0.55) * c.probe) < p.r + 0.13 * r;
          if (p === c.caught || contact) {
            c.caught = p;
            p.stun = 0.3;
            const f = Math.min(1, dt * 5);
            p.x += (c.x + 0.52 * r * cos(c.a) - p.x) * f;
            p.y = Math.min(ground(p.x) - p.r, p.y + (c.y + 0.52 * r * sin(c.a) - p.y) * f);
            c.activity = "Drawing prey inward";
          }
          hit = along > -0.2 * r && along <= r * 0.79 && across < r * 0.51;
          if (hit) c.caught = null;
        }
        if (s.anchor) hit = along > -0.23 * r && along < 1.18 * r + p.r && across < r * (s.collar ? 0.48 : 0.94);
        if (s.neck) hit = Math.hypot(along - c.reach, dy * cos(c.a) - dx * sin(c.a) - c.bend) < 0.31 * r + p.r;
        if (s.nano) hit = along > -0.2 * r && along < r * (s.collar ? 1.64 : s.snout ? 1.36 : 1) + p.r &&
          across < r * (s.row ? 1.04 : 0.62) + p.r;
        if (c.edge) {
          const radius = life.radiusAt(c, atan2(dy, dx) - c.a);
          const near = Math.hypot(dx, dy) <= radius + p.r + c.wrap * r * 0.65;
          c.wrap = clamp(c.wrap + dt * (near ? 0.93 * c.motor : -2), 0, 1);
          if (c.wrap > 0) c.activity = "Enclosing " + p.s.name;
          hit = c.wrap >= 1;
          if (hit) c.wrap = 0;
        }
        if (hit && p.s.bacterium) {
          // Type-II encounter hazard, followed by the explicit mouth handling time.
          const stock = c.patches || 1;
          const selectivity = p.r < 0.5 ? 0.43 : 1;
          hit = this.rand() < lake.core.fraction(23 * stock / (stock + 2.8) * c.motor * (c.intake?.delivery ?? 1) * selectivity, dt);
        }
        if (hit && s.parasite) cycles.attach(this, c, p);
        else if (hit) this.eat(c, p, c.quarry?.index);
      } else if (c.edge) c.wrap = 0;
      if (c.gut > 0 && !s.anchor && !c.reverse && !enemy && !c.burst) c.activity = c.lastMeal ? "Digesting " + c.lastMeal : "Rejecting a defended raft";
      if (c.age < c.plasticUntil && !enemy && !c.burst) c.activity = "Handling plastic";
      if (s.rotifer && c.withdraw && !c.burst) c.activity = "Crown withdrawn";
      if (c.atp < 0.1) c.activity = "Energy stress";
    }

    divide(c) {
      const {s} = c;
      const daughter = s.name === "Vorticella";
      const a = c.a + (s.anchor || s.colony ? (c.side || 1) * Math.PI / 2 : 0);
      const shift = c.r * (s.anchor && !daughter ? 2.9 : 1.22);
      const x = c.x + shift * cos(a), y = c.y + shift * sin(a);
      const child = this.add(s.name, x, y, c.fullRadius / s.r, a, null);
      if (s.name === "Difflugia") { child.shell = c.grains; c.grains = 0; }
      if (s.name === "Arcella") c.test = 0;
      if (s.diatom) {
        // One sibling keeps the large valve; the other inherits the small
        // one. A size-restoring stage resets the lineage at the threshold.
        const restore = c.valve <= 0.68;
        const initial = c.fullRadius / c.valve;
        child.valve = restore ? 1 : c.valve * 0.91;
        child.fullRadius = initial * child.valve;
        if (restore) this.record(child, "restored valve size");
      }
      if (c.zooids) c.zooids = child.zooids = 2;
      cycles.inherit(this, c, child);
      child.energy = c.energy *= 0.5;
      child.body = c.body *= 0.5;
      child.atp = c.atp;
      child.mito.potential = c.mito.potential;
      child.waterLoad = c.waterLoad;
      child.partnerC = c.partnerC *= 0.5;
      child.symbionts = c.symbionts = c.partnerC / 0.18;
      child.armor = c.armor;
      child.defense = c.defense;
      child.r = child.fullRadius * (s.colony ? 0.42 : 0.72);
      if (!s.colony) c.r = c.fullRadius * 0.72;
      c.division = c.cycleAge = 0;
      c.flash = child.flash = 1;
      if (daughter) {
        child.dispersal = STEP;
        child.x = clamp(x, child.r + 27, W - child.r - 27);
        child.y = clamp(y, child.r + 27, ground(child.x) - child.r);
        child.a = a;
        child.activity = "Swimming daughter";
      }
      this.totals.born++;
      this.record(c, s.colony ? "released a daughter colony" : daughter ? "released a telotroch" : "divided");
      return child;
    }

    live(c, dt, rate) {
      const {s} = c, w = this.water;
      c.age += dt;
      c.flash = Math.max(0, c.flash - dt * 1.6);
      c.gut -= dt;
      const i = w.cell(c.x, c.y);
      w.flow(c.x, c.y, c);
      if (c.signalAt && this.time >= c.signalAt) {
        c.signalAt = 0;
        if (!c.dispersal && c.ext > 0.88 && c.recoil <= 0 && c.atp > 0.15) {
          c.relayed++; this.micro.waves++;
          this.contract(c);
        }
      }
      if (!c.carrier && ((this.tick + c.id) % 3 === 0 || c.age === dt)) this.sense(c);
      const rests = s.cysts || s.grazer || s.lobose || s.name === "Amoeba" || s.name === "Didinium";
      if (rests && !c.cyst && (w.o[i] < 0.09 || (c.energy < 0.19 && !c.chase && !c.mealBags.length))) {
        if (c.mate) cycles.separate(this, c, false);
        if (c.heldBy) this.contacts.release(c.heldBy, "The prey encysted.");
        if (c.pursuit || c.held) this.contacts.release(c, "The predator encysted.");
        c.cyst = true; c.swim = 0;
        c.since = this.time;
        this.record(c, "formed a resting cyst");
      }
      if (c.cyst) {
        c.activity = "Resting cyst";
        c.respiration = c.assimilation = c.mito.synthesis = 0;
        c.x = clamp(c.x + c.u * dt, c.r + 26, W - c.r - 26);
        c.y = clamp(c.y + (c.v + lake.settling(0.53 * c.r, 9, this.waterTemperature)) * dt, c.r + 26, ground(c.x) - c.r);
        if (this.time - c.since >= 3 && c.chase && w.o[this.water.cell(c.x, c.y)] > 0.32) {
          c.cyst = false;
          c.oxygenDebt = 0;
          this.record(c, "emerged from a cyst");
        }
        return;
      }
      if (c.intake) {
        if (c.dispersal) c.intake.load = 0;
        else w.intakeAt(c, c.intake);
      }
      life.metabolize(c, dt, rate, w, i, w.light[i]);
      life.actuate(c, dt, rate, this.osmosis);
      if (c.repair) {
        const made = Math.min(c.repair, dt * c.atp * rate / 12, Math.max(0, c.energy - 0.08) / 0.08);
        c.repair -= made;
        c.energy -= made * 0.08;
        c.body += made * 0.08;
        c.motor *= (1 - c.repair) ** 2;
        if (!c.repair) this.record(c, "regenerated its oral crown");
      }
      if (s.rotifer) rotifers.prepare(c, this, i, dt);
      this.contacts.signal(c, dt, i);
      if (s.name === "Vorticella") behavior.reassess(this, c, dt);
      c.cycleAge += dt;
      if (s.name === "Difflugia" && c.grains < 12 && c.age >= c.nextGrain && c.atp > 0.3 &&
          !c.heldBy && !c.fear && ground(c.x) - c.y < c.r + 31) {
        const site = this.micro.column(c.x + cos(c.a) * c.r, w);
        if (site.grains > 0) {
          site.grains--; c.grains++; this.micro.collected++;
          c.atp -= 0.018; c.nextGrain = c.age + 1.5;
        }
      }
      if (c.zooids && c.zooids < 5 && c.meals >= (c.zooids - 1) * 2 && c.energy > 0.56 && c.atp > 0.38) {
        c.zooids++;
        c.energy -= 0.045; c.body += 0.045; c.atp -= 0.025;
        this.record(c, "grew a new feeding branch");
      }
      const mature = s.parasite ? 0.046 : 0.18 + 0.003 * c.fullRadius;
      const growth = Math.min(Math.max(0, mature - c.body), c.energy, dt * c.atp * 0.009);
      c.body += growth; c.energy -= growth;
      c.r = Math.min(c.fullRadius, c.fullRadius * sqrt(c.body / mature));
      if (c.digesting && c.mealBags.length) {
        c.activity = "Digestive cyst";
        return;
      }
      c.digesting = false;
      if (c.mate) cycles.conjugate(this, c, dt, rate, ground);
      else if (c.carrier) cycles.infect(this, c, dt, rate, ground);
      else this.move(c, dt, rate);
      if (c.repair) c.activity = "Rebuilding oral crown";
      if (c.infection && !c.heldBy) c.activity = "Hosting " + c.infection.s.name;
      if (c.leaf && this.tick % 6 === 0) this.basin.crop(c, c.leaf, life);
      if (this.tick % 6 === 0 && (s.filtersPOM || s.filmGrazer)) this.grazeField(c, 6 * dt);
      if (c.oxygenDebt > 14 || c.age > 420 + c.phase * 45) {
        this.die(c, null, c.oxygenDebt > 14 ? "ATP depletion" : "Senescence");
      } else if (s.rotifer) {
        rotifers.develop(this, c, dt, rate, cycles.inherit);
      } else if (c.mate || c.infection || s.parasite) {
        return;
      } else if (s.brooding && c.division && !c.heldBy) {
        cycles.brood(this, c, dt, rate);
      } else if (c.division && !c.heldBy && !c.held) {
        c.division = Math.min(1, c.division + dt * rate * c.atp / (s.colony ? 8 : 4));
        c.activity = s.colony ? "Daughter development" : c.division < 0.42 ? "Nuclear division" : "Cytokinesis";
        if (s.name === "Arcella" && c.test < 1) {
          const made = Math.min(1 - c.test, dt * rate * c.atp / 3.2, c.energy / 0.055);
          c.energy = Math.max(0, c.energy - 0.055 * made);
          c.body += 0.055 * made;
          c.test += made;
          c.division = Math.min(c.division, 0.25 + 0.75 * c.test);
          c.activity = "Secreting a daughter shell";
        }
        if (c.division >= 1 && this.cells.length < limits.cells) this.divide(c);
      } else if (this.tick % 30 === 0 && !c.division && !c.dispersal && !c.heldBy && !c.held && c.atp > 0.55 && c.energy > 1 && c.cycleAge > 27 &&
          (s.name !== "Difflugia" || c.grains >= 12) &&
          this.cells.length < limits.cells && this.counts[s.name] < 1.5 * s.count && this.rand() < lake.core.fraction(0.11 * rate, 1)) {
        c.division = STEP;
        c.side = this.rand() < 0.5 ? 1 : -1;
        this.record(c, s.colony ? "began daughter development" : "began division");
      }
    }

    drift(p, dt) {
      const w = this.water;
      w.flow(p.x, p.y, p);
      p.age += dt;
      const rot = p.phase + p.age * 2.7;
      const dead = p.s === debris;
      if (p.s.taxis === "prey" && this.tick % 6 === 0) {
        const local = this.bins[floor(p.x / BUCKET) + floor(p.y / BUCKET) * COLS];
        micro.hunt(this, p, local, 6 * dt);
      }
      if (p.s === community.recycler && (!p.substrate || p.substrate.dead) && this.tick % 6 === 0) {
        const local = this.bins[floor(p.x / BUCKET) + floor(p.y / BUCKET) * COLS];
        p.substrate = local.find(q => q.s === debris && !q.dead && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < 42 ** 2);
      }
      const bottom = ground(p.x) - p.y < 26;
      p.attached = (!!p.s.benthic || p.s.niche === "settle" && p.age > 4) && (bottom || w.canopy[w.cell(p.x, p.y)] > 0.5);
      if (!p.s.speed) p.a = p.attached ? p.phase : p.a + dt * (0.64 + 0.5 * cos(rot));
      if (!dead) micro.motion(this, p, dt, ground);
      // Uniform independent kicks have variance 2*D*dt per axis.
      const kick = sqrt(24 * (dead ? 0.05 : 0.45) * dt);
      if (p.substrate && !p.substrate.dead) {
        p.x = clamp(p.substrate.x + 4 * cos(p.phase), 25, W - 25);
        p.y = clamp(p.substrate.y + 4 * sin(p.phase), 25, ground(p.x) - 3);
      } else if (p.attached && bottom && p.swim) {
        const gap = ground(p.x) - p.y;
        p.x = clamp(p.x + p.vx * dt, 25, W - 25);
        p.y = ground(p.x) - gap;
      } else if (!p.attached) {
        const sink = dead ? lake.settling(3 * p.r, 34, this.waterTemperature) : p.s.benthic ? 9 : p.s.taxis === "float" ? -1.3 : 0.24;
        p.x = clamp(p.x + (p.u + (p.vx || 0)) * dt + (this.rand() - 0.5) * kick, 25, W - 25);
        p.y = clamp(p.y + (p.v + sink + (p.vy || 0)) * dt + (this.rand() - 0.5) * kick, 25, ground(p.x) - 3);
      }
      const i = p.attached && bottom && p.s.sulfur ? this.micro.column(p.x, w).sediment : w.cell(p.x, p.y);
      if (dead) {
        const hydrolyzed = p.mass * lake.core.fraction(0.051 * this.rate, dt);
        p.mass -= hydrolyzed;
        w.carbon[i] += hydrolyzed;
      } else if (this.tick % 6 === 0) {
        community.processPatch(p, w, i, w.light[i], (this.tick ? 6 : 1) * dt * this.rate);
        if (p.attached && !bottom) {
          const toFilm = p.mass * lake.core.fraction(0.025, 6 * dt);
          p.mass -= toFilm;
          w.biofilm[i] += toFilm;
          p.cells = Math.round(p.mass * 1e5 / 0.074);
          p.growth = clamp(p.mass / 0.074 - 1, 0, 1);
        }
      }
      if (p.age > p.life) {
        const film = p.attached ? 0.46 * p.mass : 0;
        w.biofilm[i] += film;
        w.pom[i] += p.mass - film;
        p.dead = true;
        p.fate = "Recycled into the water";
      } else if (!dead && this.tick % 30 === 0 && p.growth >= 1 && this.food.length < this.limits.patchGrowth) {
        p.mass *= 0.5;
        p.cells = Math.round(p.mass * 1e5 / 0.074);
        this.particle(p.x + sin(rot) * 7, p.y + cos(rot) * 7, false, p.s, p.mass);
        p.growth = 0;
      }
    }

    shed(plant, eaten = 0) {
      const mass = plant.mass / plant.points.length;
      plant.mass -= mass;
      const tip = plant.points.pop();
      plant.shed++;
      this.particle(tip.x, tip.y, true, debris, mass * (1 - eaten));
      return mass * eaten;
    }

    grow(dt) {
      const w = this.water;
      let changed = false;
      for (const plant of this.plants) {
        let sum = 0;
        plant.age += dt;
        const floating = plant.s === flora.Duckweed;
        const rooted = plant.s === flora.Vallisneria;
        const root = rooted ? w.cell(plant.x, H) + NX : 0;
        for (const pt of plant.points) {
          const i = pt.i;
          const light = floating ? this.sun : Math.min(this.sun, w.light[i]);
          const prod = w.production(i, light) * plant.vitality;
          const fixed = w.fix(i, dt * this.rate * prod * 0.077, floating ? 0.15 : rooted ? 0.93 : 1.13);
          if (rooted) w.o[root] += fixed * 0.2;
          const respiration = Math.min(w.o[i], plant.mass, 0.005 * dt * this.rate);
          plant.mass += 0.88 * fixed - respiration;
          w.carbon[i] += 0.12 * fixed;
          w.o[i] -= respiration;
          w.release(i, respiration);
          sum += prod;
        }
        plant.rate = sum / plant.points.length;
        plant.vitality = clamp(plant.vitality + dt * (plant.rate - 0.12) * 0.021, 0.25, 1);
        const pts = plant.points, tip = pts[pts.length - 1];
        const net = plant.rate - 0.116;
        plant.growth = clamp(plant.growth + dt * net * (net < 0 ? 0.31 : 0.23), -1, 1);
        if (plant.growth >= 1 && pts.length < plant.original * 1.48) {
          const x = clamp(tip.x + plant.lean + 3 * sin(plant.phase + pts.length * 0.4), 32, W - 32);
          const y = tip.y + (floating ? 17 : -17);
          if (y > 36 && y < ground(x) - 8) {
            pts.push({x, y});
            changed = true;
          }
          plant.growth = 0;
        } else if (plant.growth <= -1 && pts.length > Math.max(3, plant.original * 0.45)) {
          this.shed(plant);
          plant.growth = 0;
          changed = true;
        }
      }
      if (changed) w.plantMask(this.plants);
    }

    step(prepared = null) {
      if (prepared && (prepared.tick !== this.tick + 1 || prepared.tick % 2)) throw Error("Out-of-order water update");
      this.tick++;
      this.time = this.tick * STEP;
      this.climate.force(this, STEP);
      const rate = this.rate = lake.core.q10(this.q10, this.waterTemperature, 21);
      // 30 Hz kinematics, 15 Hz force balance, 5 Hz chemistry and 1 Hz
      // demographic hazard sampling. No wall time enters the headless core.
      if (prepared) {
        // Keep live arrays and solute references stable for the agents and UI.
        for (const [key, values] of Object.entries(prepared.grid)) {
          if (key !== "fx" && key !== "fy" && key !== "canopy") this.water[key].set(values);
        }
        this.water.fx.fill(0);
        this.water.fy.fill(0);
      } else if (this.tick % 2 === 0) {
        this.water.stirForce(this.stirrer, this.time);
        this.water.solve(this);
      }
      if (this.tick % 6 === 0) {
        this.climate.bed(this, 6 * STEP);
        if (prepared) {
          this.water.seasons(this);
          this.water.n2Gas = prepared.n2Gas;
          for (const flux of prepared.fluxes) this.budget.boundary(...flux);
        } else this.water.advance(this, 6 * STEP);
        this.pollution.advance(6 * STEP);
        this.basin.advance(6 * STEP);
        this.micro.advance(this, 6 * STEP);
        this.grow(6 * STEP);
      }
      this.index();
      for (let j = this.cells.length - 1; j >= 0; j--) {
        if (!this.cells[j].dead) this.live(this.cells[j], STEP, rate);
      }
      for (let j = this.rotifers.length - 1; j >= 0; j--) {
        if (!this.rotifers[j].dead) this.live(this.rotifers[j], STEP, rate);
      }
      community.walk(this.tardigrade, this, STEP, W, ground);
      for (let j = this.food.length - 1; j >= 0; j--) {
        if (!this.food[j].dead) this.drift(this.food[j], STEP);
      }
      this.cells = this.cells.filter(c => !c.dead);
      this.rotifers = this.rotifers.filter(c => !c.dead);
      this.food = this.food.filter(p => !p.dead);
      this.ripples = this.ripples.filter(r => this.time - r.t < 0.85);
      if (!this.closed && this.food.length < 3000 * this.richness * (this.limits.patches / limits.patches) && this.rand() < 0.9) {
        for (let j = 0; j < 5; j++) this.sow();
      }
      if (!this.closed && this.immigration && this.tick % 60 === 0 && this.cells.length < limits.immigration) {
        const s = species.find(type => !this.counts[type.name]) || species[floor(this.rand() * species.length)];
        if (this.counts[s.name] < 0.78 * s.count) this.record(this.scatter(s), "arrived from upstream");
      }
      if (this.tick % 30 === 0) this.census();
      this.budget.check(lake.inventory(this));
      this.pollution.check(this.tick % 6 === 0);
    }
  }
  return {W, H, DX, NX, NY, STEP, TAU, ground, clamp, random, types, species, additions, flora, microbes, bear, eats, rotifers, Water, World};
})();

if (typeof module !== "undefined") module.exports = Pond;
