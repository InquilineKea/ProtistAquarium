"use strict";

// A separate, closed observation volume. Each resident owns its biomass;
// there are no display-only bacterial cohorts in this model.
const Chamber = (() => {
  const pond = typeof module === "undefined" ? Pond : require("./pond.js");
  const lake = typeof module === "undefined" ? Limnology : require("./limnology.js");
  const fluid = () => typeof module === "undefined" ? Flow3 : require("./flow3.js");
  const {abs, cos, sin, exp, min, max, floor, hypot, sqrt, PI} = Math;
  const {clamp, TAU} = pond;
  const W = 3200, H = 1800, D = 960, dt = 0.05;
  const bed = (x, z) => H - 130 + 46 * sin(x / 215 + z / 210) + 32 * cos(x / 87 - z / 155);
  const distance = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
  const stock = (mass = 0) => ({mass, tag: 0});
  // All organic stocks carry the pond's N:P quotas. The mineral store
  // bundles the matching DIC, dissolved N and phosphate equivalents.
  function move(from, to, request) {
    const amount = min(from.mass, max(0, request));
    if (!amount) return 0;
    const tag = from.tag * (amount / from.mass);
    from.mass -= amount;
    from.tag -= tag;
    to.mass += amount;
    to.tag += tag;
    return amount;
  }

  const species = [
    ["Limnohabitans", "Bacteria", 2, 28, 0.006, 210, "#9ef0e5", [], "Motile rods trade growth for faster searches along local carbon gradients."],
    ["Flavobacterium", "Bacteria", 2.6, 9, 0.008, 155, "#f9ca6c", [], "Rods on the leaf can attach and share the products of fungal decay."],
    ["Chlamydomonas", "Algae", 10, 52, 0.032, 155, "#bafa86", [], "Upward swimming concentrates cells. Excess local density drives a sinking plume."],
    ["Spumella", "Flagellates", 6, 66, 0.038, 34, "#7ef4dc", [0, 1], "A flagellate follows nearby rods and ingests one cell per capture."],
    ["Tetrahymena", "Ciliates", 28, 94, 0.14, 22, "#ffc18d", [0, 1, 2, 3], "Oral cilia collect smaller cells. A meal remains in the gut until assimilated."],
    ["Chaetonotus", "Gastrotrich", 74, 57, 0.35, 5, "#e6efbf", [0, 1, 3], "Ventral cilia glide over grains. Paired adhesive tubes anchor it between runs."],
    ["Plectus", "Nematode", 160, 51, 0.48, 4, "#f6c88c", [0, 1], "An undulating sediment dweller pumps bacteria through its muscular pharynx."],
    ["Philodina", "Bdelloid", 125, 40, 0.61, 4, "#f2ae90", [0, 1, 2, 3], "Alternates creeping with foot attachment. The extended double crown filters suspended cells."],
    ["Cyclops", "Copepod", 198, 33, 1.4, 4, "#b3cdff", [3, 4, 5, 7], "An ambush hunter lunges toward nearby grazers. A hydra can intercept it."],
    ["Daphnia", "Water flea", 284, 86, 2.2, 2, "#ffe79c", [0, 1, 2, 3], "Antenna strokes drive a hop and sink cycle. The beating heart responds to oxygen. Food funds a brood."],
    ["Hydra", "Polyp", 304, 0, 2.8, 1, "#8ce8b1", [8, 9], "A polyp rooted to the bed. Tentacle contact triggers retraction and digestion. Surplus tissue can form a bud."]
  ].map(([name, group, r, speed, quota, count, color, diet, note], kind) =>
    ({name, group, r, speed, quota, count, color, diet, note, kind}));

  // Finite volumes for dissolved organics and oxygen. Paired transfers
  // exchange both water parcels' labels even at equal concentrations.
  const nx = 16, ny = 9, nz = 5, plane = nx * ny;
  const site = (x, y, z) => clamp(floor(nx * x / W), 0, nx - 1) +
    nx * clamp(floor(ny * y / H), 0, ny - 1) + plane * clamp(floor(nz * z / D), 0, nz - 1);
  const at = p => site(p.x, p.y, p.z);
  const feeding = c => c.stage === "Nauplius" ? [0, 1, 2, 3] : c.stage === "Copepodite" ? [2, 3, 4] : c.s.diet;
  const brooding = c => c.kind === 10 ? ["Bud initiation", "Elongation", "Tentacle formation", "Separation"] :
    ["Cleavage", "Germ band", "Organ formation", "Ready to hatch"];
  const embryo = c => !c.brood.mass ? "No brood" : !c.development ? "Provisioning" :
    brooding(c)[min(3, floor(c.development * 4))];
  const pools = c => [c, c.gut, c.brood, c.partner, c.epibiont].filter(Boolean);

  // Each segment endpoint is also used for rendering. An animal passing
  // between the arms is not caught merely for entering the crown's radius.
  function extend(c) {
    const arms = c.arms ??= Array.from({length: 9}, () => Array.from({length: 13}, () => ({})));
    const t = c.beat * 0.11, reach = 1 - 0.65 * clamp((c.handling - 6) / 4, 0, 1);
    for (let j = 0; j < arms.length; j++) {
      const az = j * TAU / arms.length + c.phase;
      const length = c.r * reach * (0.99 + 0.19 * sin(t + j * 2.25)) / 12;
      const arm = arms[j];
      Object.assign(arm[0], {x: c.x, y: c.y - 0.75 * c.r, z: c.z});
      for (let n = 1; n <= 12; n++) {
        const a = 0.25 + (j % 3) * 0.46 + 0.33 * sin(t + j + n * 0.45);
        const p = arm[n - 1], q = arm[n];
        q.x = clamp(p.x + length * sin(a) * cos(az), 0, W);
        q.y = max(0, p.y - length * cos(a));
        q.z = clamp(p.z + length * sin(a) * sin(az), 0, D);
      }
    }
    return arms;
  }

  function touches(c, prey) {
    const r2 = (prey.r * 0.67 + 0.035 * c.r) ** 2;
    for (const arm of c.arms || extend(c)) for (let j = 1; j < arm.length; j++) {
      const p = arm[j - 1], q = arm[j], x = q.x - p.x, y = q.y - p.y, z = q.z - p.z;
      const f = clamp(((prey.x - p.x) * x + (prey.y - p.y) * y + (prey.z - p.z) * z) /
        (x * x + y * y + z * z || 1), 0, 1);
      if ((p.x + f * x - prey.x) ** 2 + (p.y + f * y - prey.y) ** 2 + (p.z + f * z - prey.z) ** 2 < r2) return true;
    }
    return false;
  }
  function exchange(a, b, f) {
    for (const key of ["mass", "tag", "oxygen"]) {
      const delta = (a[key] - b[key]) * f;
      a[key] -= delta;
      b[key] += delta;
    }
  }

  class Tank {
    constructor(seed = 909, options = {}) {
      this.seed = seed;
      this.rand = pond.random(seed);
      this.time = this.tick = this.serial = 0;
      this.light = options.light ?? 1;
      this.current = options.current ?? 1;
      this.velocity = options.grid ? fluid().field() : null;
      this.solves = 0;
      this.collective = true;
      this.cells = [];
      this.archive = [];
      this.events = [];
      this.bubbles = [];
      this.grains = [];
      this.peak = this.plume = 0;
      this.counts = {divisions: 0, meals: 0, sleeps: 0, wakes: 0, deaths: 0, vents: 0, molts: 0};
      this.water = Array.from({length: plane * nz}, (_, j) => ({
        ...stock(0.006), oxygen: max(0, (options.oxygen ?? 0.89) - 0.04 * floor((j % plane) / nx)),
        school: 0, vx: 0, vz: 0
      }));
      this.minerals = stock(44);
      this.waste = stock(1);
      this.leaf = {...stock(18), x: 860, y: 1500, z: 475};
      this.fungus = {...stock(0.35), branches: [], tips: [{x: 0, y: 0, a: 0}, {x: 0, y: 0, a: PI}]};
      this.swarmer = stock();
      this.leaf.tag = this.label = this.leaf.mass;
      this.source = "Leaf litter";
      this.rolls = new Float64Array(8);
      for (let j = 0; j < 310; j++) {
        const x = this.rand() * W, z = this.rand() * D;
        const kind = j % 5, r = (kind === 2 ? 10 : 24) + this.rand() * 38;
        this.grains.push({x, z, kind, r, y: bed(x, z) + (this.rand() - 0.35) * 84, angle: this.rand() * PI});
      }
      if (options.window) {
        this.window = true;
        this.leaf.mass = this.leaf.tag = this.label = this.minerals.mass = this.waste.mass = this.fungus.mass = 0;
        for (const w of this.water) w.mass = 0;
        this.initial = 0;
        return;
      }
      for (const s of species) {
        for (let j = 0; j < s.count; j++) {
          const near = s.kind < 2 || s.kind === 3 || (s.kind >= 4 && s.kind <= 7);
          const p = near && (j % 3 || s.kind === 1) ?
            {x: 860 + (this.rand() - 0.5) * 690, y: 1500 + (this.rand() - 0.5) * 174, z: 475 + (this.rand() - 0.5) * 190} :
            {x: 100 + this.rand() * 3000, y: 110 + this.rand() * 1340, z: 50 + this.rand() * 860};
          if (s.kind === 2) p.y *= 0.48;
          if (s.kind === 9) Object.assign(p, {x: j ? 2240 : 993, y: j ? 805 : 465, z: j ? 630 : 360});
          if (s.kind === 10) Object.assign(p, {x: 2700, z: 440});
          if (s.kind === 8 && !j) Object.assign(p, {x: 2450, y: 1250, z: 455});
          const c = this.spawn(s, p);
          if (c.partner) move(this.minerals, c.partner, 0.28);
          if (c.epibiont) move(this.waste, c.epibiont, 0.032);
        }
      }
      this.initial = this.inventory().total;
    }

    spawn(s, p, parent) {
      const id = ++this.serial;
      const pace = parent ? clamp(parent.pace + (this.rand() - 0.5) * 0.085, 0.57, 1.48) : 0.75 + this.rand() * 0.5;
      const phase = this.rand() * TAU;
      const c = {s, id, kind: s.kind, name: s.name, x: p.x, y: p.y, z: p.z, phase, pace,
        mass: parent ? 0 : s.quota * (0.9 + this.rand() * 0.77), tag: 0, gut: stock(), brood: stock(),
        a: phase, pitch: this.rand() - 0.5, roll: phase, r: s.r, age: 0, born: this.time,
        parent: parent?.id, gen: parent ? parent.gen + 1 : 1, lineage: parent?.lineage ?? id,
        offspring: 0, meals: 0, heart: 0, beat: 0, handling: 0, starved: 0, molt: 0, molts: 0,
        attached: false, dormant: false, activity: "Drifting", oxygen: 0, target: null};
      c.quota = parent?.quota ?? s.quota;
      c.development = 0;
      c.stage = !parent || s.kind < 5 ? "Adult" : s.kind === 8 ? "Nauplius" : "Juvenile";
      if (s.kind === 8) { c.epibiont = stock(); c.filtered = 0; c.nextFilter = 0; }
      if (s.kind === 10) { c.partner = stock(); c.sugar = 0; }
      this.confine(c);
      if (s.kind === 10) { c.y = bed(c.x, c.z) - c.r; extend(c); }
      if (s.kind === 5 || s.kind === 6) c.y = bed(c.x, c.z) - 0.17 * c.r;
      this.cells.push(c);
      return c;
    }

    confine(c) {
      const r = c.r;
      c.x = clamp(c.x, r, W - r);
      c.z = clamp(c.z, 0.42 * r, D - 0.42 * r);
      c.y = clamp(c.y, 0.55 * r, bed(c.x, c.z) - (c.kind === 5 || c.kind === 6 ? 0.17 : 0.55) * r);
    }

    event(c, text) {
      this.events.unshift({time: this.time, id: c.id, x: c.x, y: c.y, z: c.z,
        text: `${c.name} #${c.id} ${text}`});
      if (this.events.length > 120) this.events.pop();
    }

    retire(c, cause) {
      c.dead = true;
      this.archive.push({id: c.id, name: c.name, parent: c.parent, lineage: c.lineage, gen: c.gen,
        pace: c.pace, age: c.age, born: c.born, ended: this.time, cause, meals: c.meals, offspring: c.offspring});
      if (this.archive.length > 2200) this.archive.splice(0, 200);
    }

    split(c) {
      if (this.cells.length >= 1600 || c.dead || c.dormant || this.window && c.kind >= 2 && !this.slots) return;
      if (this.window && c.kind >= 2) this.slots--;
      const kids = [];
      for (const side of [-1, 1]) {
        const child = this.spawn(c.s, c, c);
        child.origin = c.origin;
        child.x += side * c.r * cos(c.a);
        child.y += side * c.r * sin(c.a);
        this.confine(child);
        for (const key of ["gut", "brood"]) move(c[key], child[key], c[key].mass / (side < 0 ? 2 : 1));
        move(c, child, c.mass / (side < 0 ? 2 : 1));
        kids.push(child.id);
      }
      c.offspring += 2;
      this.retire(c, "Divided");
      this.counts.divisions++;
      this.event(c, `divided into #${kids.join(" and #")}`);
    }

    consume(c, prey) {
      if (!c || !prey || c.dead || prey.dead || c.dormant || c.handling > 0 || !feeding(c).includes(prey.kind)) return false;
      const reach = (c.kind === 7 ? 0.83 : c.kind === 6 ? 0.23 : 0.54) * c.r + prey.r;
      if (c.kind === 10 ? !touches(c, prey) : distance(c, prey) > reach * reach) return false;
      if (prey.attached && prey.kind === 1 && c.kind !== 5 && c.kind !== 6) return false;
      for (const pool of pools(prey)) move(pool, c.gut, pool.mass);
      prey.eatenBy = c.id;
      this.retire(prey, `Eaten by ${c.name} #${c.id}`);
      c.meals++;
      this.counts.meals++;
      c.handling = c.kind === 10 ? 18 : c.kind === 8 ? 6 : c.kind === 9 ? 0.43 : 1.35;
      c.lastMeal = prey.name;
      c.target = null;
      if (c.kind >= 5 || prey.kind >= 3) this.event(c, `caught ${prey.name} #${prey.id}`);
      return true;
    }

    // The horizontal gradient of surface-weighted algal density sets a
    // streamfunction. Its curl drives downward flow in loaded columns
    // with compensating return currents in neighboring columns.
    currents() {
      const density = new Float64Array(this.rolls.length);
      for (const w of this.water) w.school = w.vx = w.vz = 0;
      for (const c of this.cells) if (!c.dead && !c.dormant && c.kind === 2) {
        density[floor(c.x / 400)] += c.mass * (1 - c.y / H);
        const w = this.water[at(c)];
        w.school++;
        w.vx += cos(c.a);
        w.vz += sin(c.pitch);
      }
      this.plume = 0;
      for (let i = 0; i < density.length; i++) {
        const target = this.collective ? clamp(98 * (density[i] - (density[i - 1] ?? density[i])), -64, 64) : 0;
        this.rolls[i] = this.collective ? this.rolls[i] * 0.78 + 0.22 * target : 0;
        this.plume = max(this.plume, abs(this.rolls[i]));
      }
    }

    flow(p, v) {
      if (this.velocity) return fluid().sample(this.velocity, p, v);
      const X = PI * p.x / W, Y = PI * p.y / H, Z = PI * p.z / D;
      const i = clamp(floor(p.x / 400), 0, 7), f = p.x / 400 - i;
      const a = this.rolls[i], b = this.rolls[i + 1] || 0;
      const swirl = 18 * this.current;
      v.u = swirl * sin(2 * X) * cos(Y) + (a + f * (b - a)) * 400 * PI / H * cos(Y);
      v.v = sin(Y) * (a - b - swirl * (2 * H / W * cos(2 * X) + 0.45 * H / D * cos(Z)));
      v.w = 0.45 * swirl * sin(Z) * cos(Y);
      return v;
    }

    steer(c) {
      const k = c.kind, w = this.water[at(c)], t = this.time + c.phase;
      c.attached = k === 10 || (k === 1 && this.onLeaf(c)) ||
        (k === 5 && sin(t * 1.75) > 0.65) || (k === 7 && sin(t * 0.8) > -0.4);
      if (c.dormant) { c.activity = "Dormant"; return; }
      const diff = (a, b) => Math.atan2(sin(a - b), cos(a - b));
      let heading = c.a + 0.65 * (this.rand() - 0.5), pitch = 0.8 * c.pitch + (this.rand() - 0.5) * 0.37;
      if (k < 2) {
        const sample = (dx, dy, dz) => this.water[site(c.x + dx, c.y + dy, c.z + dz)].mass;
        const dx = sample(200, 0, 0) - sample(-200, 0, 0);
        const dy = sample(0, 200, 0) - sample(0, -200, 0);
        const dz = sample(0, 0, 192) - sample(0, 0, -192);
        if (hypot(dx, dy, dz) > 0.003) {
          heading = Math.atan2(dy, dx);
          pitch = Math.atan2(dz, hypot(dx, dy));
        } else if (this.rand() < 0.16) heading = TAU * this.rand();
        c.activity = c.attached ? "Attached to litter" : "Following dissolved carbon";
      } else if (k === 2) {
        heading = this.light > 0.15 ? -PI / 2 + sin(t) * 0.54 : PI / 2;
        if (this.collective && w.school > 1) {
          heading += 0.58 * w.vx / w.school;
          pitch += 0.19 * w.vz / w.school;
        }
        c.activity = this.light > 0.15 ? "Phototaxis" : "Sinking";
      } else {
        let best = (k === 8 ? 310 : k === 10 ? 610 : k === 9 ? 180 : 130) ** 2;
        let target = null;
        const diet = feeding(c);
        for (const q of this.cells) {
          if (q.dead || !diet.includes(q.kind)) continue;
          if (q.attached && q.kind === 1 && k !== 5 && k !== 6) continue;
          const d = k === 10 ? distance({x: c.x, y: c.y - c.r * 0.8, z: c.z}, q) : distance(c, q);
          if (d < best) { best = d; target = q; }
        }
        c.target = target;
        if (target && !c.attached) {
          heading = Math.atan2(target.y - c.y, target.x - c.x);
          pitch = Math.atan2(target.z - c.z, hypot(target.x - c.x, target.y - c.y));
        }
        c.activity = c.handling ? "Digesting " + c.lastMeal : c.attached ?
          k === 10 ? "Tentacles extended" : k === 7 ? "Filtering" : "Anchored" :
          k === 6 ? "Pumping" : k === 9 ? "Filtering" : target ? "Seeking " + target.name : "Cruising";
      }
      c.a += clamp(diff(heading, c.a), -1.2, 1.2);
      c.pitch = clamp(pitch, -1.35, 1.35);
    }

    onLeaf(p) {
      return this.leaf.mass > 0.02 && ((p.x - 860) / 345) ** 2 + ((p.y - 1500) / 100) ** 2 + ((p.z - 475) / 115) ** 2 < 1;
    }

    swim(c) {
      const k = c.kind, t = this.time + c.phase;
      c.age += dt;
      c.handling = max(0, c.handling - dt);
      c.molt = max(0, c.molt - dt);
      c.beat += dt * (0.8 + c.oxygen) * (k === 9 ? 11 : 6);
      if (k === 9) c.heart += dt * (6 + 14 * c.oxygen);
      if (k === 10) {
        extend(c);
        if (!c.handling) for (const q of this.cells) {
          if ((q.kind === 8 || q.kind === 9) && distance(c, q) < 1100 ** 2 && this.consume(c, q)) break;
        }
      } else if (c.target && !c.target.dead && (k !== 7 || c.attached)) this.consume(c, c.target);
      if (c.attached) return;
      this.flow(c, c);
      const thermal = k < 2 ? 0.42 : 0;
      let speed = c.s.speed * c.pace * min(1, c.oxygen * 3);
      if (k === 8) speed *= (c.stage === "Nauplius" ? 0.85 : c.target && !c.target.dead ? 7 : 0.17) /
        (1 + 4 * c.epibiont.mass);
      if (k === 9) speed *= 0.18 + 3 * max(0, sin(c.beat)) ** 4;
      if (k === 6) c.a += 0.14 * sin(t * 9);
      if (c.dormant || c.molt || k === 8 && c.handling) speed = 0;
      const slip = k === 5 || k === 6 ? 0.08 : 1;
      if (c.x <= c.r && cos(c.a) < 0 || c.x >= W - c.r && cos(c.a) > 0) c.a = PI - c.a;
      if (c.z <= c.r && c.pitch < 0 || c.z >= D - c.r && c.pitch > 0) c.pitch *= -1;
      if (c.y < c.r && sin(c.a) < 0 || c.y > bed(c.x, c.z) - c.r && sin(c.a) > 0) c.a *= -1;
      c.x += dt * (speed * cos(c.pitch) * cos(c.a) + c.u * slip) + thermal * (this.rand() - 0.5);
      c.y += dt * (speed * cos(c.pitch) * sin(c.a) + c.v * slip + (k === 9 ? 19 : 0)) + thermal * (this.rand() - 0.5);
      c.z += dt * (speed * sin(c.pitch) + c.w * slip) + thermal * (this.rand() - 0.5);
      c.roll += dt * speed * 0.013;
      this.confine(c);
      if (k === 5 || k === 6) {
        c.y = bed(c.x, c.z) - 0.17 * c.r;
        for (const g of this.grains) {
          if (abs(g.x - c.x) < g.r && abs(g.z - c.z) < g.r)
            c.y = min(c.y, g.y - g.r * 0.65 - c.r * 0.17);
        }
      }
    }

    partners(c, w, h) {
      if (c.partner?.mass) {
        const p = c.partner;
        const fixed = move(this.minerals, p, h * p.mass * 0.14 * this.light * exp(-c.y / 1100));
        w.oxygen += fixed * 1.4;
        c.sugar += move(p, c, fixed * 0.72 + max(0, p.mass - 0.38));
        w.oxygen -= move(p, this.minerals, min(w.oxygen, h * p.mass * 0.006));
      }
      if (!c.epibiont || c.molt) return;
      const e = c.epibiont;
      if (e.mass < 0.001 && this.swarmer.mass >= 0.009) {
        move(this.swarmer, e, 0.012);
        this.event(c, "acquired a stalked ciliate after molt");
      }
      if (!e.mass) return;
      w.oxygen -= move(e, this.minerals, min(w.oxygen, h * e.mass * 0.011));
      if (this.time < c.nextFilter || w.oxygen < 0.1 || e.mass > 0.075) return;
      const mouth = {x: c.x - cos(c.a) * 0.28 * c.r + sin(c.a) * 0.52 * c.r,
        y: c.y - sin(c.a) * 0.28 * c.r - cos(c.a) * 0.52 * c.r, z: c.z};
      const q = this.cells.find(p => p.kind < 2 && !p.dead && !p.attached && distance(p, mouth) < 85 ** 2);
      if (!q) return;
      move(q, e, 0.64 * q.mass);
      move(q, this.waste, q.mass);
      this.retire(q, `Filtered by epibiont on #${c.id}`);
      c.nextFilter = this.time + 1.5; c.filtered++;
      this.event(c, `carried a ciliate that caught ${q.name} #${q.id}`);
    }

    develop(c, h, aerobic) {
      const {quota, kind: k} = c, bud = k === 10, fee = (bud ? 0.65 : 0.55) * quota;
      if (c.stage === "Adult" && c.age > 4 && c.mass > quota && c.brood.mass < fee)
        move(c, c.brood, min(c.mass - quota, fee - c.brood.mass, h * quota * 0.042));
      if (c.brood.mass >= fee - 1e-12) {
        c.development = min(1, c.development + h * aerobic / (bud ? 16 : k === 9 ? 12 : 8));
        if (c.development >= 1 && this.cells.length < 1600) {
          const child = this.spawn(c.s, c, c);
          child.x += (c.x > W / 2 ? -1 : 1) * c.r * 1.2;
          move(c.brood, child, c.brood.mass);
          if (bud) move(c.partner, child.partner, c.partner.mass * 0.25);
          child.r *= k === 8 ? 0.35 : 0.77;
          this.confine(child);
          if (bud) { child.y = bed(child.x, child.z) - child.r; extend(child); }
          c.development = 0; c.offspring++;
          this.event(c, `${bud ? "budded" : "released"} ${child.stage.toLowerCase()} #${child.id}`);
        }
      }
      if (c.stage === "Juvenile" && c.age > 9 && c.mass > 0.77 * quota) c.stage = "Adult";
      if (k !== 8 && k !== 9) return;
      const juvenile = c.stage === "Nauplius" || c.stage === "Copepodite";
      const due = juvenile ? c.stage === "Nauplius" ? 6 : 16 : (c.molts + 1) * 26;
      if (c.age < due || c.mass < quota * (juvenile ? 0.52 + 0.06 * c.molts : 0.8) || aerobic < 0.3) return;
      if (juvenile) c.stage = c.stage === "Nauplius" ? "Copepodite" : "Adult";
      c.molts++; this.counts.molts++; c.molt = 1.6;
      move(c, this.waste, 0.035 * quota);
      if (c.epibiont) {
        move(c.epibiont, this.swarmer, c.epibiont.mass * 0.6);
        move(c.epibiont, this.waste, c.epibiont.mass);
      }
      this.event(c, `shed its cuticle / ${c.stage}`);
    }

    metabolize(c, h) {
      const w = this.water[at(c)], {quota} = c, k = c.kind;
      if (k === 8 || k === 10) this.partners(c, w, h);
      c.oxygen = w.oxygen;
      const aerobic = w.oxygen / (0.15 + w.oxygen);
      const cost = h * quota * (k < 2 ? 0.023 : k < 5 ? 0.009 : 0.002) *
        (c.dormant ? 0.08 : 0.58 + 0.42 * c.pace ** 2);
      if (k < 2) {
        const gain = h * quota * (c.dormant ? 0.05 : 0.157) * aerobic * w.mass / (0.028 + w.mass);
        move(w, c, gain);
        const sleep = c.dormant ? c.mass < 0.86 * quota || w.oxygen < 0.25 : c.mass < 0.61 * quota || w.oxygen < 0.07;
        if (sleep !== c.dormant) {
          c.dormant = sleep;
          this.counts[sleep ? "sleeps" : "wakes"]++;
          this.event(c, sleep ? "entered dormancy" : "resumed swimming");
        }
      } else if (k === 2) {
        const production = h * quota * 0.04 * this.light * exp(-c.y / 1100);
        w.oxygen += move(this.minerals, c, production) * 1.4;
      } else {
        // Refining a pond cell changes its mass scale, not its mouth size.
        const throughput = min(quota * 0.22, max(c.s.quota * 0.22, c.gut.mass * 0.6));
        const meal = min(c.gut.mass, h * throughput * aerobic);
        move(c.gut, c, 0.78 * meal);
        move(c.gut, this.waste, 0.22 * meal);
      }
      const used = move(c, this.minerals, min(w.oxygen / 1.2, cost * aerobic));
      w.oxygen = max(0, w.oxygen - 1.2 * used);
      c.starved = c.mass < quota * 0.46 || w.oxygen < 0.025 ? c.starved + h : max(0, c.starved - h);
      const scale = c.stage === "Nauplius" ? 0.42 : c.stage === "Copepodite" ? 0.73 : 1;
      c.r = c.s.r * scale * clamp(Math.cbrt(c.mass / quota), 0.77, 1.25);
      this.confine(c);
      if (k === 10) c.y = bed(c.x, c.z) - c.r;
      if (c.starved > (c.dormant ? 24 : 12)) {
        for (const pool of pools(c)) move(pool, this.waste, pool.mass);
        this.retire(c, "Resource depletion");
        this.event(c, "returned to detritus");
        this.counts.deaths++;
      } else if (k < 5 && c.mass >= 2 * quota && c.age > 2) {
        this.split(c);
      } else if (k >= 5) {
        this.develop(c, h, aerobic);
      }
    }

    recycle(h) {
      const l = this.leaf, f = this.fungus, w = this.water[at(l)];
      const decay = min(l.mass, h * (0.003 * l.mass + 0.095 * f.mass) * w.oxygen / (0.2 + w.oxygen));
      move(l, f, 0.29 * decay);
      move(l, w, 0.71 * decay);
      const respiration = move(f, this.minerals, min(w.oxygen, h * f.mass * 0.015));
      w.oxygen = max(0, w.oxygen - respiration);
      move(f, this.waste, h * 0.005 * f.mass);
      if (!this.window) move(this.waste, w, h * this.waste.mass * 0.034);
      if (decay && f.branches.length < 440) {
        const n = f.tips.length;
        for (let j = 0; j < n; j++) {
          const tip = f.tips[j], a = tip.a + 0.75 * (this.rand() - 0.5);
          const x = tip.x + 7 * cos(a), y = tip.y + 7 * sin(a);
          if ((x / 340) ** 2 + (y / 88) ** 2 > 1) { tip.a += PI * 0.8; continue; }
          f.branches.push([tip.x, tip.y, x, y]);
          Object.assign(tip, {x, y, a});
          if (f.tips.length < 21 && this.rand() < 0.12) f.tips.push({x, y, a: a + 1.12});
        }
      }
      for (let i = 0; i < this.water.length; i++) {
        const a = this.water[i], row = floor(i / nx) % ny;
        if (!row && !this.window) a.oxygen += h * 0.066 * (0.97 - a.oxygen);
        if (i % nx) exchange(a, this.water[i - 1], h * 0.037);
        if (row) exchange(a, this.water[i - nx], h * 0.037);
        if (i >= plane) exchange(a, this.water[i - plane], h * 0.037);
        if (a.oxygen > 1.08 && this.bubbles.length < 60) {
          const gas = min(0.14, a.oxygen - 1);
          a.oxygen -= gas;
          this.bubbles.push({x: (i % nx + 0.5) * W / nx, y: (row + 0.5) * H / ny, z: (floor(i / plane) + 0.5) * D / nz, gas});
        }
      }
    }

    rise() {
      for (let i = this.bubbles.length - 1; i >= 0; i--) {
        const b = this.bubbles[i], w = this.water[at(b)];
        const dissolved = min(b.gas, dt * 0.04 * max(0, 1 - w.oxygen));
        b.gas -= dissolved;
        w.oxygen += dissolved;
        this.flow(b, b);
        b.x += dt * b.u;
        b.z += dt * b.w;
        b.y += dt * (b.v - 470 * sqrt(b.gas));
        for (let j = 0; j < i; j++) {
          const q = this.bubbles[j];
          if (distance(q, b) < 1200) { q.gas += b.gas; b.gas = 0; break; }
        }
        if (b.y <= 0 || !b.gas) {
          if (b.y <= 0) this.counts.vents++;
          this.bubbles.splice(i, 1);
        }
      }
    }

    step(prepared) {
      if (this.velocity && this.tick % 5 === 0) {
        const grid = fluid();
        this.velocity = prepared || grid.solve(this.velocity, grid.forcing(this));
        this.solves++;
      }
      this.time = ++this.tick * dt;
      const update = this.tick % 5 === 1;
      if (update) { this.currents(); this.recycle(dt * 5); }
      const n = this.cells.length;
      for (let i = 0; i < n; i++) {
        const c = this.cells[i];
        if (c.dead) continue;
        if (update) {
          this.metabolize(c, dt * 5);
          if (c.dead) continue;
          this.steer(c);
        }
        this.swim(c);
      }
      this.rise();
      this.cells = this.cells.filter(c => !c.dead);
      if (update) {
        const {total, tag} = this.inventory();
        this.peak = max(this.peak, abs(total - this.initial), abs(tag - this.label));
        if (!(this.peak < 1e-8)) throw Error("Chamber material imbalance");
      }
    }

    inventory() {
      const groups = {};
      let total = 0, tag = 0;
      const add = (name, p) => {
        if (!(p.tag >= -1e-12 && p.mass >= p.tag - 1e-12)) throw Error("Invalid tracer share");
        const group = groups[name] ??= stock();
        total += p.mass; tag += p.tag;
        group.mass += p.mass; group.tag += p.tag;
      };
      add("Leaf", this.leaf); add("Fungi", this.fungus); add("Detritus", this.waste);
      add("DIC + minerals", this.minerals);
      add("Free epibionts", this.swarmer);
      for (const w of this.water) add("Dissolved organics", w);
      for (const c of this.cells) if (!c.dead) {
        add(c.s.group, c); add("Digestion", c.gut); add("Broods", c.brood);
        if (c.partner) add("Symbiotic algae", c.partner);
        if (c.epibiont) add("Attached ciliates", c.epibiont);
      }
      return {total, tag, groups, N: total * lake.N, P: total * lake.P};
    }

    mark(source) {
      if (!source?.mass || source.dead) return false;
      for (const p of [this.leaf, this.fungus, this.minerals, this.waste, ...this.water]) p.tag = 0;
      this.swarmer.tag = 0;
      for (const c of this.cells) for (const pool of pools(c)) pool.tag = 0;
      this.label = source.tag = source.mass;
      this.source = source.id ? `${source.name} #${source.id}` : source === this.leaf ? "Leaf litter" :
        source === this.fungus ? "Fungal tissue" : "DIC + minerals";
      return true;
    }
  }

  return {Tank, species, bed, W, H, D, dt, move, at, distance, site, extend, touches, embryo, feeding};
})();

if (typeof module !== "undefined") module.exports = Chamber;
