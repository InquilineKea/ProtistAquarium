"use strict";

// Equal-volume vertical sections. Each has its own flow solver; the third
// axis is a conservative mixing operator, not a 3D pressure projection.
const PondVolume = (() => {
  const pond = typeof module === "undefined" ? Pond : require("./pond.js");
  const lake = typeof module === "undefined" ? Limnology : require("./limnology.js");
  const {abs, min, max} = Math;
  const modes = [1, 3, 12];
  const interval = 12;
  const fields = [...lake.pools, "cue", "alarm", "pom"];
  const mineral = {dic: "C", n: "N", ammonium: "N", nitrite: "N", phosphate: "P"};

  function transfer(a, b, key, amount) {
    a.boundary("depth", key, -amount);
    b.boundary("depth", key, amount);
  }

  function book(a, b, key, amount) {
    if (key === "carbon" || key === "pom") {
      lake.input(a, "depth", -amount);
      lake.input(b, "depth", amount);
    } else if (mineral[key]) transfer(a.budget, b.budget, mineral[key], amount);
    else if (key === "pollutant") transfer(a.pollution.balance, b.pollution.balance, "chemical", amount);
    else if (key === "dye") {
      a.basin.dye.share -= amount;
      b.basin.dye.share += amount;
    }
  }

  function carry(a, b, p) {
    transfer(a.balance, b.balance, "plastic", 1);
    transfer(a.balance, b.balance, "polymerPg", p.massPg);
    transfer(a.balance, b.balance, "chemical", p.bound);
    b.particles.push(p);
    p.depthTick = a.world.tick;
  }

  class Volume {
    constructor(size = 1, seed = 909) {
      if (!modes.includes(size)) throw RangeError("Unknown section count");
      this.size = size;
      this.seed = seed;
      this.rand = pond.random(seed ^ 0x724103);
      this.layers = [];
      this.tick = this.cursor = 0;
      this.mixing = 1;
      this.crossings = this.plasticCrossings = this.peak = 0;
      this.arrivals = [];
      this.scratch = new Float64Array(pond.NX * pond.NY);
      this.addSection();
    }

    addSection() {
      const j = this.layers.length;
      if (j >= this.size) return;
      const w = new pond.World(this.seed + 7919 * j, j, this.size === 12);
      if (this.size > 1) w.volume = this;
      this.layers.push(w);
      return w;
    }

    marker(source) {
      for (const w of this.layers) {
        const water = w.water;
        if (w !== source) water.dye.fill(0);
        if (!water.solutes.includes(water.dye)) water.solutes.push(water.dye);
        w.basin.dye = {...source.basin.dye, share: Number(w === source), section: source.section};
      }
    }

    mix() {
      const layers = this.layers, previous = this.scratch;
      const mobile = fields.slice();
      if (layers[0].basin.dye) mobile.push("dye");
      if (layers.some(w => w.pollution.chemicalActive)) {
        mobile.push("pollutant");
        for (const w of layers) w.pollution.activate();
      }
      const sites = layers[0].water.wet;
      for (const key of mobile) {
        const fraction = this.mixing * (key === "pom" ? 0.045 : 0.12);
        previous.fill(0);
        for (let k = 1; k < layers.length; k++) {
          const a = layers[k - 1], b = layers[k], left = a.water[key], right = b.water[key];
          let amount = 0;
          // Subtract the previous face flux to sample all gradients at the
          // same time. A fresh pulse can travel only one section per update.
          for (let j = 0; j < sites.length; j++) {
            const i = sites[j];
            const flux = (left[i] - previous[i] - right[i]) * fraction;
            previous[i] = flux;
            left[i] -= flux;
            right[i] += flux;
            amount += flux;
          }
          book(a, b, key, amount);
        }
      }
    }

    destination(a, c) {
      if ((!c.s.speed && !c.dispersal) || c.s.bottom || (c.s.anchor && !c.dispersal) ||
          c.mate || c.heldBy || c.held || c.caught || c.carrier || c.infection ||
          c.cyst || c.digesting || c.stun > 0 || c.wrap || c.division || c.transit > a.tick) return;
      const dir = this.rand() < 0.5 ? -1 : 1;
      const b = this.layers[a.section + dir];
      if (!b || b.cells.length >= b.limits.cells ||
          b.pollution.particles.length + c.plastic > b.pollution.limit) return;
      const i = a.water.cell(c.x, c.y);
      const improvement = b.water.o[i] - a.water.o[i];
      const risk = a.water.alarm[i] - b.water.alarm[i];
      const escape = !!(c.fear || c.pursuer);
      const chance = 0.004 + (escape ? 0.15 : 0) + (c.dispersal ? 0.09 : 0) +
        min(0.24, max(0, improvement - 0.05) * 0.65 + max(0, risk) * 0.2);
      if (this.rand() >= this.mixing * chance * c.motor) return;
      if (b.water.o[i] < 0.12 && improvement < 0 && !c.s.oxygenBand) return;
      return {b, why: escape ? "Evasion" : improvement > 0.05 ? "Oxygen gradient" :
        c.dispersal ? "Stalk dispersal" : risk > 0.01 ? "Hunter cue" : "Roaming"};
    }

    migrate() {
      for (const a of this.layers) {
        const residents = [];
        for (const c of a.cells) {
          const trip = this.destination(a, c);
          if (!trip) { residents.push(c); continue; }
          const {b, why} = trip;
          if (c.pursuer) a.contacts.release(c.pursuer, "The prey crossed into another section.");
          a.contacts.disengage(c, 0);
          c.fear = c.refuge = c.leaf = c.patch = c.foodAngle = c.landing = null;
          c.section = b.section;
          c.transit = a.tick + interval * 3;
          c.sx = c.sy = c.patches = 0;
          const mass = lake.organic(c);
          lake.input(a, "depth", -mass);
          lake.input(b, "depth", mass);
          a.counts[c.s.name]--; b.counts[c.s.name]++;
          b.cells.push(c);
          if (c.plastic) {
            a.pollution.particles = a.pollution.particles.filter(p => {
              if (p.host !== c) return true;
              carry(a.pollution, b.pollution, p);
              this.plasticCrossings++;
              return false;
            });
          }
          this.crossings++;
          this.arrivals.unshift({c, from: a.section, to: b.section, time: a.time, why});
          if (this.arrivals.length > 32) this.arrivals.pop();
        }
        a.cells = residents;
        const load = a.pollution;
        if (load.particles.length) load.particles = load.particles.filter(p => {
          if (p.bed || p.host || p.depthTick === a.tick || this.rand() >= 0.12 * this.mixing) return true;
          const b = this.layers[a.section + (this.rand() < 0.5 ? -1 : 1)]?.pollution;
          if (!b || b.particles.length >= b.limit) return true;
          carry(load, b, p);
          this.plasticCrossings++;
          return false;
        });
      }
      for (const w of this.layers) {
        const target = w.tardigrade.chase;
        if (target?.id && target.section !== w.section) w.tardigrade.chase = null;
        for (const c of w.individuals()) {
          if (c.chase?.id && c.chase.section !== w.section) w.contacts.disengage(c, 0);
          if (c.fear && c.fear.section !== w.section) c.fear = c.refuge = null;
        }
      }
    }

    exchange() {
      if (this.size === 1 || !this.mixing) return;
      this.mix();
      this.migrate();
      let dye = 0;
      for (const w of this.layers) {
        w.budget.check(lake.inventory(w));
        w.pollution.check(true);
        if (w.basin.dye) {
          w.basin.sample(false);
          for (const r of w.basin.rows) dye += r.dye;
        }
        this.peak = max(this.peak, w.budget.peak, w.pollution.balance.peak);
      }
      if (this.layers[0].basin.dye && !(abs(1 - dye) < 1e-9)) throw Error("Unbalanced volume tracer");
    }

    // All sections share one GPU queue. Without hardware acceleration, the
    // optional CPU worker handles the front section and the others run here.
    step(engine, deadline = Infinity) {
      if (this.layers.length < this.size) return false;
      while (this.cursor < this.size) {
        if (this.size > 1 && engine?.gpu) {
          if (!engine.stepSection(this.layers, this.cursor)) return false;
        } else if (!this.cursor && engine) {
          if (!engine.step()) return false;
        } else this.layers[this.cursor].step();
        this.cursor++;
        if (this.cursor < this.size && performance.now() >= deadline) return false;
      }
      this.cursor = 0;
      if (++this.tick % interval === 0) this.exchange();
      return true;
    }
  }
  return {Volume, modes, interval};
})();

if (typeof module !== "undefined") module.exports = PondVolume;
