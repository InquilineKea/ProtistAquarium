"use strict";

const Pollution = (() => {
  const {min, max, cos, sin, hypot, sqrt, PI} = Math;
  const clamp = (v, a, b) => max(a, min(v, b));
  // Full dimensions in micrometers, illustrative dry polymer densities in kg/m3.
  const shapes = {
    bead: {color: "#ff86c4", length: [1, 3], density: 945, drag: 1, retention: 14},
    fiber: {color: "#68ecff", length: [5, 15], density: 1380, drag: 1.65, retention: 31},
    shard: {color: "#ffae62", length: [2, 6], density: 1180, drag: 1.25, retention: 23}
  };
  function geometry(shape, random) {
    const {length: [lo, hi], density} = shapes[shape];
    const length = lo * (hi / lo) ** random();
    let width = length, volume = PI * length ** 3 / 6, surface = PI * length ** 2;
    if (shape === "fiber") {
      width = 0.5 + 0.7 * random();
      volume = PI * width ** 2 * length / 4;
      surface = PI * width * (length + width / 2);
    } else if (shape === "shard") {
      width = length * (0.5 + 0.35 * random());
      const thickness = width * 0.45;
      volume = length * width * thickness;
      surface = 2 * (length * width + thickness * (length + width));
    }
    const diameter = Math.cbrt(6 * volume / PI);
    const aspect = (length ** 2 - width ** 2) / (length ** 2 + width ** 2);
    return {length, width, diameter, aspect, massPg: volume * density / 1000, capacity: 0.001 * surface};
  }

  function dimensions(p) {
    const width = p.shape === "bead" ? "" : ` \u00d7 ${p.width.toFixed(1)}`;
    return `${p.length.toFixed(1)}${width} \u00b5m`;
  }

  const limit = 1200;
  const tag = c => c.s.name + (c.id ? ` #${c.id}` : "");
  const sources = {
    storm: ["Storm runoff", "Silt, organic matter, nutrients, dissolved pollution and mixed plastic."],
    mud: ["Silt cloud", "Mineral fines block light, settle to the bed and lift again when stirred."],
    nutrients: ["Nutrient runoff", "Nitrate, phosphate and dissolved organic matter feed producers and decomposers."],
    solute: ["Dissolved pollutant", "A generic stressor slows photosynthesis and reduces aerobic energy supply."],
    mixed: ["Mixed plastic", "Equal counts of tiny beads, thin fibers and irregular shards, not equal masses."],
    bead: ["Floating beads", "1\u20133 \u00b5m diameter. Slightly buoyant until surface fouling increases their density."],
    fiber: ["Synthetic fibers", "5\u201315 \u00b5m long, 0.5\u20131.2 \u00b5m wide. Thin strands turn in shear and can enter a mouth end-on."],
    shard: ["Dense fragments", "2\u20136 \u00b5m long. Larger chips tend to settle faster than smaller ones."]
  };

  class Load {
    constructor(world, random, ground, lake) {
      this.world = world;
      this.lake = lake;
      this.random = random;
      this.ground = ground;
      this.limit = world.limits.plastic || limit;
      this.offset = world.section * 1000000;
      this.chemicalActive = false;
      this.particles = [];
      this.history = [];
      this.serial = this.removed = this.swallowed = this.passed = this.egested = 0;
      this.mudAdded = this.chemicalAdded = this.decayed = this.filtered = this.cleared = 0;
      this.balance = new lake.core.Budget({plastic: 0, polymerPg: 0, chemical: 0, mud: 0});
      this.stats = {free: 0, bed: 0, inside: 0, polymerPg: 0, bound: 0, dissolved: 0, suspended: 0, deposit: 0};
    }

    note(text) {
      this.history.unshift({time: this.world.time, text});
      if (this.history.length > 48) this.history.pop();
    }

    dose(kind, x, y, scale = 1, radius = 240) {
      const world = this.world, w = world.water;
      if (!Object.hasOwn(sources, kind) || ![x, y, scale, radius].every(Number.isFinite) ||
          scale <= 0 || scale > 4 || radius < w.dx) return false;
      const storm = kind === "storm";
      const count = storm || kind === "mixed" || shapes[kind] ? Math.round(scale * 90) : 0;
      if (this.particles.length + count > this.limit) return false;
      x = clamp(x, 30, w.nx * w.dx - 30);
      y = clamp(y, 30, this.ground(x) - 12);
      const chemical = storm || kind === "solute" ? 54 * scale : 0;
      const mud = storm || kind === "mud" ? 240 * scale : 0;
      const nutrients = storm || kind === "nutrients" ? 32 * scale : 0;
      if (chemical || mud || nutrients) {
        const cells = [];
        let sum = 0;
        for (const i of w.wet) {
          const dx = (i % w.nx + 0.5) * w.dx - x;
          const dy = (Math.floor(i / w.nx) + 0.5) * w.dx - y;
          const weight = 1 - (dx * dx + dy * dy) / (radius * radius);
          if (weight > 0) { cells.push([i, weight]); sum += weight; }
        }
        if (!sum) return false;
        for (const [i, weight] of cells) {
          const f = weight / sum;
          w.pollutant[i] += f * chemical;
          w.mud[i] += f * mud;
          w.n[i] += f * nutrients;
          w.phosphate[i] += f * nutrients * 0.1;
          w.carbon[i] += f * nutrients * 2;
        }
        if (nutrients) {
          this.lake.input(world, "runoff", nutrients * 2);
          world.budget.boundary("runoff", "N", nutrients);
          world.budget.boundary("runoff", "P", nutrients * 0.1);
        }
        this.mudAdded += mud;
        this.chemicalAdded += chemical;
        if (chemical) this.activate();
      }
      let polymerPg = 0;
      for (let j = 0; j < count; j++) {
        const angle = 2 * Math.PI * this.random(), d = radius * sqrt(this.random());
        const px = clamp(x + d * cos(angle), 30, w.nx * w.dx - 30);
        const py = clamp(y + d * sin(angle), 30, this.ground(px) - 8);
        const shape = shapes[kind] ? kind : ["bead", "fiber", "shard"][j % 3];
        const size = geometry(shape, this.random);
        polymerPg += size.massPg;
        this.particles.push({id: this.offset + ++this.serial, shape, ...size, x: px, y: py, a: angle, coat: 0,
          host: null, bed: false, until: 0, bound: 0, transfers: 0});
      }
      this.balance.boundary(kind, "plastic", count);
      this.balance.boundary(kind, "polymerPg", polymerPg);
      this.balance.boundary(kind, "chemical", chemical);
      this.balance.boundary(kind, "mud", mud);
      this.note(`${sources[kind][0]} at ${(x / 1000).toFixed(2)} mm${count ? `: ${count} pieces` : ""}`);
      world.ripple(x, y, "#ffa4c8", radius);
      this.refresh();
      return true;
    }

    activate() {
      const w = this.world.water;
      this.chemicalActive = true;
      if (!w.solutes.includes(w.pollutant)) w.solutes.push(w.pollutant);
    }

    refresh() {
      this.world.water.equilibrate(this.world);
      this.world.budget.check(this.lake.inventory(this.world));
      this.check(true);
    }

    // Mechanical removal only reaches free particles and the water column.
    // Count adsorbed material leaving with the net as an export, too.
    clean(method) {
      const w = this.world.water;
      let chemical = 0, mud = 0, count = 0, polymerPg = 0;
      if (method === "filter") {
        for (const i of w.wet) {
          chemical += w.pollutant[i] * 0.5;
          mud += w.mud[i] * 0.5;
          w.pollutant[i] *= 0.5;
          w.mud[i] *= 0.5;
        }
        this.note("Filtered half of suspended silt and dissolved water-column pollutant.");
      } else if (method === "net") {
        this.particles = this.particles.filter(p => {
          if (p.host || p.bed) return true;
          chemical += p.bound; polymerPg += p.massPg; count++;
          return false;
        });
        this.note(`Netted ${count} free pieces. Bed and gut loads remain.`);
      } else return;
      this.removed += count;
      this.filtered += chemical;
      this.cleared += mud;
      this.balance.boundary(method, "plastic", -count);
      this.balance.boundary(method, "polymerPg", -polymerPg);
      this.balance.boundary(method, "chemical", -chemical);
      this.balance.boundary(method, "mud", -mud);
      this.refresh();
    }

    lift(x, y) {
      for (const p of this.particles) {
        if (!p.bed || hypot(x - p.x, y - p.y) > 235) continue;
        p.bed = false;
        p.y -= 60 + this.random() * 85;
      }
    }

    moveTo(p, host) {
      const old = p.host, {time} = this.world;
      const area = p.length * p.width;
      if (old) {
        old.plastic--;
        old.plasticArea = old.plastic ? old.plasticArea - area : 0;
        p.x = old.x; p.y = old.y;
      }
      p.bed = false;
      p.host = host;
      if (host) {
        host.plastic = (host.plastic || 0) + 1;
        host.plasticArea += area;
        p.until = time + shapes[p.shape].retention * (0.8 + 0.4 * this.random());
        if (old) {
          this.passed++; p.transfers++;
          this.note(`${p.shape} ${p.id}: ${tag(old)} to ${tag(host)} in prey`);
        } else {
          this.swallowed++;
          host.gut = max(host.gut, 0.2 + min(1.5, 4 * p.length / host.r));
          host.plasticUntil = host.age + host.gut;
          host.lastGraze = false;
          this.note(`${tag(host)} swallowed ${p.shape} ${p.id} (${dimensions(p)})`);
        }
      } else {
        p.until = time + 1.5;
        if (!old.dead) {
          this.egested++;
          p.coat = max(p.coat, 0.78);
          this.note(`${tag(old)} expelled ${p.shape} ${p.id}`);
        } else this.note(`${p.shape} ${p.id} released on death of ${tag(old)}`);
      }
    }

    lost(host, predator) {
      if (!host.plastic) return;
      for (const p of this.particles) if (p.host === host) this.moveTo(p, predator || null);
    }

    ingest(p, feeders, dt) {
      for (const c of feeders) {
        if (c.dead || c.gut > 0 || c.cyst || c.heldBy || c.dispersal || c.mate || c.fear || c.burst ||
            c.held || c.digesting || c.ext < 0.85 || c.crown < 0.8 || c.withdraw || c.motor < 0.15 ||
            p.width > c.r * 0.24 || p.length > c.r || c.plastic >= (c.s.rotifer ? 6 : 3)) continue;
        const reach = 0.63 * c.r;
        const dx = p.x - c.x - reach * cos(c.a), dy = p.y - c.y - reach * sin(c.a);
        const aperture = max(10, 0.57 * c.r);
        if (dx * dx + dy * dy > aperture * aperture) continue;
        // A strand can pass end-on but be rejected broadside. The smallest
        // particles are less readily intercepted by a large feeding crown.
        const span = p.width + (p.length - p.width) * Math.abs(sin(p.a - c.a));
        if (span > c.r * 0.24) continue;
        const capture = min(1, p.diameter / (0.05 * c.r));
        const hazard = (c.s.filtersPOM || c.s.corona ? 2.8 : 1.6) * c.motor * (c.intake?.delivery ?? 1) * (0.65 + p.coat) * capture;
        if (this.random() < -Math.expm1(-dt * hazard)) { this.moveTo(p, c); return; }
      }
    }

    advance(dt) {
      const world = this.world, w = world.water;
      if (this.chemicalActive) {
        const loss = -Math.expm1(-dt * 0.007);
        for (const i of w.transport.nodes) {
          const amount = w.pollutant[i] * loss;
          w.pollutant[i] -= amount;
          this.decayed += amount;
        }
      }
      if (!this.particles.length) return;
      const temp = world.waterTemperature;
      const stokes = this.lake.settling(0.5, 1, temp);
      // Stokes-Einstein in um^2/s for a 1 um sphere; apply shape drag below.
      const diffusion = 1.380649e-5 * (273.15 + temp) / (3 * PI * this.lake.viscosity(temp));
      const feeders = world.individuals().filter(c => c.s.corona || c.s.filtersPOM || c.s.diet.includes("Bacteria"));
      // Bin mouth footprints, preserving feeder order and the exact capture
      // test. A dense release no longer scans every grazer for every piece.
      const stride = Math.ceil(w.nx * w.dx / 120) + 2;
      const bucket = (x, y) => Math.floor(x / 120) + stride * Math.floor(y / 120);
      const mouths = new Map();
      if (this.particles.length > 128) for (const c of feeders) {
        const x = c.x + 0.63 * c.r * cos(c.a), y = c.y + 0.63 * c.r * sin(c.a);
        const r = max(10, 0.57 * c.r);
        for (let j = bucket(0, y - r); j <= bucket(0, y + r); j += stride) {
          for (let i = j + bucket(x - r, 0); i <= j + bucket(x + r, 0); i++) {
            if (!mouths.has(i)) mouths.set(i, []);
            mouths.get(i).push(c);
          }
        }
      }
      for (const p of this.particles) {
        const shape = shapes[p.shape];
        if (p.host && world.time >= p.until) this.moveTo(p, null);
        const pos = p.host || p;
        const i = w.cell(pos.x, pos.y);
        if (this.chemicalActive) {
          // Reversible sorption. Faster desorption in the gut; the released
          // stressor returns to the local dissolved pool rather than vanishing.
          const flux = p.host ? p.bound * Math.expm1(-0.15 * dt) :
            min(w.pollutant[i], (p.capacity * w.pollutant[i] / (0.1 + w.pollutant[i]) - p.bound) * -Math.expm1(-0.21 * dt));
          p.bound += flux;
          w.pollutant[i] -= flux;
          if (p.host) p.host.contactStress = min(1, (p.host.contactStress || 0) - 25 * flux);
        }
        if (p.host) continue;
        if (!p.bed) {
          w.flow(p.x, p.y, p);
          p.coat += (1 - p.coat) * -Math.expm1(-dt * (0.009 + 0.05 * w.carbon[i] / (0.05 + w.carbon[i])));
          const densityContrast = shape.density - 1000 + 110 * p.coat;
          const fall = stokes * densityContrast * p.diameter ** 2 / shape.drag;
          const D = diffusion / (p.diameter * shape.drag);
          // Box-Muller pair with per-axis variance 2 D dt, independent of zoom.
          const step = sqrt(-4 * D * dt * Math.log1p(-this.random()));
          const angle = 2 * PI * this.random();
          if (p.aspect) {
            p.a += dt * w.rotation(p, p.aspect) + (this.random() - 0.5) * sqrt(72 * D * dt) / p.length;
          }
          p.x = clamp(p.x + dt * p.u + step * cos(angle), 30, w.nx * w.dx - 30);
          const floor = this.ground(p.x) - 0.5 * (p.width + (p.length - p.width) * Math.abs(sin(p.a)));
          p.y = clamp(p.y + dt * (p.v + fall) + step * sin(angle), 30, floor);
          p.bed = p.y >= floor;
        }
        if (world.time >= p.until) {
          const nearby = mouths.size ? mouths.get(bucket(p.x, p.y)) : feeders;
          if (nearby) this.ingest(p, nearby, dt);
        }
      }
    }

    check(recount = false) {
      const w = this.world.water;
      if (!this.serial && !this.particles.length && !this.chemicalActive && !this.mudAdded && !this.balance.fluxes.depth) return;
      if (recount) {
        let dissolved = 0, suspended = 0, deposit = 0;
        for (const i of w.transport.nodes) {
          dissolved += w.pollutant[i];
          if (w.sediment[i]) deposit += w.mud[i]; else suspended += w.mud[i];
        }
        Object.assign(this.stats, {dissolved, suspended, deposit});
      }
      let bed = 0, inside = 0, bound = 0, polymerPg = 0;
      w.plastics.fill(0);
      for (const p of this.particles) {
        bound += p.bound;
        polymerPg += p.massPg;
        if (p.host) {
          if (p.host.dead) throw Error("Orphaned plastic");
          inside++;
        } else if (p.bed) bed++;
        const pos = p.host || p;
        w.plastics[w.cell(pos.x, pos.y)]++;
      }
      const free = this.particles.length - inside - bed;
      Object.assign(this.stats, {inside, free, bed, polymerPg, bound});
      const {dissolved, suspended, deposit} = this.stats;
      this.balance.check({plastic: inside + free + bed, polymerPg, chemical: dissolved + bound + this.decayed, mud: suspended + deposit});
    }
  }

  return {Load, sources, dimensions, shapes, limit};
})();

if (typeof module !== "undefined") module.exports = Pollution;
