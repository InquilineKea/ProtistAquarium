"use strict";

const Pollution = (() => {
  const {min, max, cos, sin, exp, hypot, sqrt} = Math;
  const clamp = (v, a, b) => max(a, min(v, b));
  const shapes = {
    bead: {color: "#ff86c4", size: 3, drift: -6, coat: 11, retention: 14},
    fiber: {color: "#68ecff", size: 5, drift: 1, coat: 5, retention: 31},
    shard: {color: "#ffae62", size: 7, drift: 13, coat: 4, retention: 23}
  };
  const limit = 1200;
  const tag = c => c.s.name + (c.id ? ` #${c.id}` : "");
  const sources = {
    storm: ["Storm runoff", "Silt, organic matter, nutrients, dissolved pollution and mixed plastic."],
    mud: ["Silt cloud", "Mineral fines block light, settle to the bed and lift again when stirred."],
    nutrients: ["Nutrient runoff", "Nitrate, phosphate and dissolved organic matter feed producers and decomposers."],
    solute: ["Dissolved pollutant", "A generic stressor slows photosynthesis and reduces aerobic energy supply."],
    mixed: ["Mixed plastic", "Buoyant beads, slow fibers and sinking shards can enter the food web."],
    bead: ["Floating beads", "Small beads rise until surface fouling makes them sink."],
    fiber: ["Synthetic fibers", "Slow-settling strands are retained longer after ingestion."],
    shard: ["Dense fragments", "Larger chips sink toward benthic grazers."]
  };

  class Load {
    constructor(world, random, ground, lake) {
      this.world = world;
      this.lake = lake;
      this.random = random;
      this.ground = ground;
      this.particles = [];
      this.history = [];
      this.serial = this.removed = this.swallowed = this.passed = this.egested = 0;
      this.mudAdded = this.chemicalAdded = this.decayed = this.filtered = this.cleared = 0;
      this.balance = new lake.core.Budget({plastic: 0, chemical: 0, mud: 0});
      this.stats = {free: 0, bed: 0, inside: 0, bound: 0, dissolved: 0, suspended: 0, deposit: 0};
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
      if (this.particles.length + count > limit) return false;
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
        if (chemical && !w.solutes.includes(w.pollutant)) w.solutes.push(w.pollutant);
      }
      for (let j = 0; j < count; j++) {
        const angle = 2 * Math.PI * this.random(), d = radius * sqrt(this.random());
        const px = clamp(x + d * cos(angle), 30, w.nx * w.dx - 30);
        const py = clamp(y + d * sin(angle), 30, this.ground(px) - 8);
        const shape = shapes[kind] ? kind : ["bead", "fiber", "shard"][j % 3];
        this.particles.push({id: ++this.serial, shape, x: px, y: py, a: angle, coat: 0,
          host: null, bed: false, until: 0, bound: 0, transfers: 0});
      }
      this.balance.boundary(kind, "plastic", count);
      this.balance.boundary(kind, "chemical", chemical);
      this.balance.boundary(kind, "mud", mud);
      this.note(`${sources[kind][0]} at ${(x / 1000).toFixed(2)} mm${count ? `: ${count} pieces` : ""}`);
      world.ripple(x, y, "#ffa4c8", radius);
      this.refresh();
      return true;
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
      let chemical = 0, mud = 0, count = 0;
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
          chemical += p.bound; count++;
          return false;
        });
        this.note(`Netted ${count} free pieces. Bed and gut loads remain.`);
      } else return;
      this.removed += count;
      this.filtered += chemical;
      this.cleared += mud;
      this.balance.boundary(method, "plastic", -count);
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
      if (old) {
        old.plastic--;
        p.x = old.x; p.y = old.y;
      }
      p.bed = false;
      p.host = host;
      if (host) {
        host.plastic = (host.plastic || 0) + 1;
        p.until = time + shapes[p.shape].retention * (0.8 + 0.4 * this.random());
        if (old) {
          this.passed++; p.transfers++;
          this.note(`${p.shape} ${p.id}: ${tag(old)} to ${tag(host)} in prey`);
        } else {
          this.swallowed++;
          host.gut = max(host.gut, p.shape === "fiber" ? 1.7 : 0.85);
          host.plasticUntil = host.age + host.gut;
          host.lastGraze = false;
          this.note(`${tag(host)} swallowed ${p.shape} ${p.id}`);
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
      const width = shapes[p.shape].size;
      for (const c of feeders) {
        if (c.dead || c.gut > 0 || c.cyst || c.heldBy || c.dispersal || c.mate || c.fear || c.burst ||
            c.held || c.digesting || c.ext < 0.85 || c.crown < 0.8 || c.withdraw || c.motor < 0.15 ||
            width > c.r * 0.24 || c.plastic >= (c.s.rotifer ? 6 : 3)) continue;
        const reach = 0.63 * c.r;
        const dx = p.x - c.x - reach * cos(c.a), dy = p.y - c.y - reach * sin(c.a);
        const aperture = max(10, 0.57 * c.r);
        if (dx * dx + dy * dy > aperture * aperture) continue;
        const hazard = (c.s.filtersPOM || c.s.corona ? 2.8 : 1.6) * c.motor * (0.65 + p.coat);
        if (this.random() < -Math.expm1(-dt * hazard)) { this.moveTo(p, c); return; }
      }
    }

    advance(dt) {
      const world = this.world, w = world.water;
      if (this.chemicalAdded) {
        const loss = -Math.expm1(-dt * 0.007);
        for (const i of w.transport.nodes) {
          const amount = w.pollutant[i] * loss;
          w.pollutant[i] -= amount;
          this.decayed += amount;
        }
      }
      if (!this.particles.length) return;
      const feeders = world.individuals().filter(c => c.s.corona || c.s.filtersPOM || c.s.diet.includes("Bacteria"));
      for (const p of this.particles) {
        const shape = shapes[p.shape];
        if (p.host && world.time >= p.until) this.moveTo(p, null);
        const pos = p.host || p;
        const i = w.cell(pos.x, pos.y);
        if (this.chemicalAdded) {
          // Reversible sorption. Faster desorption in the gut; the released
          // stressor returns to the local dissolved pool rather than vanishing.
          const flux = p.host ? p.bound * Math.expm1(-0.15 * dt) :
            min(w.pollutant[i], (0.025 * w.pollutant[i] / (0.1 + w.pollutant[i]) - p.bound) * -Math.expm1(-0.21 * dt));
          p.bound += flux;
          w.pollutant[i] -= flux;
          if (p.host) p.host.contactStress = min(1, (p.host.contactStress || 0) - 25 * flux);
        }
        if (p.host) continue;
        if (!p.bed) {
          w.flow(p.x, p.y, p);
          p.coat += (1 - p.coat) * -Math.expm1(-dt * (0.009 + 0.05 * w.carbon[i] / (0.05 + w.carbon[i])));
          p.x = clamp(p.x + dt * p.u, 30, w.nx * w.dx - 30);
          const floor = this.ground(p.x) - 7;
          p.y = clamp(p.y + dt * (p.v + shape.drift + p.coat * shape.coat), 30, floor);
          p.a += dt * (0.15 + 0.025 * p.u);
          p.bed = p.y >= floor;
        }
        if (world.time >= p.until) this.ingest(p, feeders, dt);
      }
    }

    check(recount = false) {
      const w = this.world.water;
      if (!this.serial && !this.chemicalAdded && !this.mudAdded) return;
      if (recount) {
        let dissolved = 0, suspended = 0, deposit = 0;
        for (const i of w.transport.nodes) {
          dissolved += w.pollutant[i];
          if (w.sediment[i]) deposit += w.mud[i]; else suspended += w.mud[i];
        }
        Object.assign(this.stats, {dissolved, suspended, deposit});
      }
      let bed = 0, inside = 0, bound = 0;
      w.plastics.fill(0);
      for (const p of this.particles) {
        bound += p.bound;
        if (p.host) {
          if (p.host.dead) throw Error("Orphaned plastic");
          inside++;
        } else if (p.bed) bed++;
        const pos = p.host || p;
        w.plastics[w.cell(pos.x, pos.y)]++;
      }
      const free = this.particles.length - inside - bed;
      Object.assign(this.stats, {inside, free, bed, bound});
      const {dissolved, suspended, deposit} = this.stats;
      this.balance.check({plastic: inside + free + bed, chemical: dissolved + bound + this.decayed, mud: suspended + deposit});
    }
  }

  return {Load, sources, shapes, limit};
})();

if (typeof module !== "undefined") module.exports = Pollution;
