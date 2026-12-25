"use strict";

const Watershed = (() => {
  const {abs, cos, exp, floor, max, min, PI, sin} = Math;
  const span = 2000;
  const reaches = [
    {name: "Duckweed cove", color: "#c0dc73", depth: 350, focus: "Euglena",
      note: "Surface fronds shade the water. Look for small swimmers between the hanging roots."},
    {name: "Bell garden", color: "#74e4ce", depth: 1530, focus: "Vorticella",
      note: "Stalked ciliates pump particles toward their bells along the deep shelf."},
    {name: "Diatom shelf", color: "#f0c37a", depth: 940, focus: "Navicula",
      note: "A raised bed brings light close to the sediment. Diatoms glide through grazing tracks."},
    {name: "Ribbon marsh", color: "#8adb8a", depth: 810, focus: "Oxytricha",
      note: "Tall ribbon leaves slow local flow and shelter small prey. Roots deliver some photosynthetic oxygen to the sediment."},
    {name: "Leaf hollow", color: "#eea06a", depth: 1540, focus: "Colpidium",
      note: "Fallen leaves feed attached bacteria. Decomposition uses oxygen; ciliates crop the film."},
    {name: "Spring run", color: "#7acffa", depth: 1050, focus: "Urocentrum",
      note: "An oxygenated seep rises above the gravel. Closing exchanges turns off its oxygen supply, not the circulation."}
  ];
  const width = span * reaches.length;
  const zone = x => min(reaches.length - 1, max(0, floor(x / span)));
  const limits = {cells: 1500, immigration: 1400, food: 6800, patches: 3650, patchGrowth: 4650};
  const leaf = {name: "Leaf film", color: "#ebac62", bacterium: true};

  function seed(s) {
    s.west = s.eastOnly ? 0 : s.count;
    if (!s.eastOnly && s.count > 2) s.count += Math.round(s.count * (s.hunter ? 0.68 : 0.81));
  }

  function position(s, rand) {
    const x = rand();
    if (s.woodland || s.oxygenBand || s.scavenger) return 8140 + 1720 * x;
    if (s.marsh) return 6240 + 1550 * x;
    if (s.spring) return 10100 + 1750 * x;
    return 6120 + x * 5710;
  }

  class Basin {
    constructor(world, ground, lake) {
      this.world = world;
      this.ground = ground;
      this.lake = lake;
      this.drift = 0.52;
      this.rain = true;
      this.leaves = [];
      this.journeys = [];
      this.dye = null;
      this.peak = 0;
      this.fallClock = 0;
      this.leafId = 0;
      this.seep = [];
      const w = world.water;
      for (const i of w.wet) {
        const x = (i % w.nx + 0.5) * w.dx, y = (floor(i / w.nx) + 0.5) * w.dx;
        if (x > 8100 && x < 9900 && y > 0.68 * ground(x)) {
          w.o[i] *= 0.55;
          w.carbon[i] += 0.08;
        }
        if (abs(x - 11000) < 140 && ground(x) - y < 300) this.seep.push(i);
        if (x > 4200 && x < 5550 && w.sediment[i + w.nx]) w.biofilm[i] += 0.115;
      }
      for (let j = 0; j < 10; j++) {
        const x = 8150 + j * 184;
        this.addLeaf(x, j % 3 ? ground(x) - 23 : 460 + j * 110, 0.38);
      }
    }

    addLeaf(x, y = 68, colonized = 0) {
      if (this.leaves.length >= 40) return false;
      x = min(width - 145, max(145, x));
      const bed = this.ground(x) - 22;
      const id = ++this.leafId, mass = 3 + (id % 4) * 0.48;
      this.leaves.push({x, y: min(bed, max(42, y)), id, a: 0.35 * sin(id * 7),
        age: 0, mass, initial: mass, film: colonized, fungus: 0, settled: y >= bed - 2, bites: 0});
      this.lake.input(this.world, "leaf fall", mass + colonized);
      return true;
    }

    disturb(x, y) {
      for (const l of this.leaves) {
        if (l.settled && Math.hypot(l.x - x, l.y - y) < 235) {
          l.y -= 125;
          l.settled = false;
        }
      }
    }

    decay(l, dt) {
      const world = this.world, w = world.water;
      l.age += dt;
      if (!l.settled) {
        w.flow(l.x, l.y, l);
        l.a = 0.42 * sin(0.8 * l.age + l.id);
        l.x = max(130, min(width - 130, l.x + dt * (l.u + 9 * sin(l.a))));
        const bed = this.ground(l.x) - 22;
        l.y = min(bed, max(42, l.y + dt * (l.v + 24 + 7 * cos(l.age))));
        l.settled = l.y === bed;
      }
      const i = w.cell(l.x, l.y), temp = dt * world.rate;
      const leach = l.mass * -Math.expm1(-temp * (0.006 + 0.032 * exp(-l.age / 12)));
      l.mass -= leach;
      w.carbon[i] += leach;
      // Aerobic colonizers oxidize part of their uptake. The surviving
      // fraction is real grazeable carbon carried by the leaf, not the grid.
      const oxygen = w.o[i] / (0.12 + w.o[i]);
      // Hyphae invest leaf carbon in tissue, release soluble products and
      // consume oxygen. Turnover feeds the particulate pool.
      const decay = min(l.mass, temp * (0.004 + 0.085 * l.fungus) * oxygen, w.o[i] / 0.24);
      const turnover = l.fungus * -Math.expm1(-0.012 * temp);
      l.mass -= decay;
      l.fungus += 0.32 * decay - turnover;
      w.carbon[i] += 0.44 * decay;
      w.pom[i] += turnover;
      w.o[i] = max(0, w.o[i] - 0.24 * decay);
      w.release(i, 0.24 * decay);
      const used = min(l.mass, w.o[i] / 0.62, temp * (0.009 + 0.034 * l.film) * oxygen);
      const shed = l.film * -Math.expm1(-temp * 0.011);
      l.mass -= used;
      l.film += 0.38 * used - shed;
      w.pom[i] += shed;
      w.o[i] = max(0, w.o[i] - 0.62 * used);
      w.release(i, 0.62 * used);
      if (l.mass <= 0.09) {
        w.pom[i] += l.mass + l.film + l.fungus;
        l.mass = l.film = l.fungus = 0;
        l.dead = true;
      }
    }

    advance(dt) {
      const world = this.world, w = world.water;
      if (!world.closed) {
        const supply = -Math.expm1(-0.17 * dt);
        for (const i of this.seep) w.o[i] += (1.06 - w.o[i]) * supply;
        if (this.rain) {
          this.fallClock += dt * (world.climate.season === "Autumn" ? 3 : 1);
          if (this.fallClock >= 24) {
            this.fallClock -= 24;
            this.addLeaf(8180 + (this.leafId * 619) % 1620);
          }
        }
      }
      for (const l of this.leaves) this.decay(l, dt);
      this.leaves = this.leaves.filter(l => !l.dead);
    }

    forage(c) {
      if (c.gut > 0 || c.mealBags.length >= 6 || c.fear || c.heldBy || c.mate || c.cyst || c.wrap > 0) return null;
      let nearest = c.s.woodland ? 260 : 120, best;
      for (const l of this.leaves) {
        if (l.film < 0.012 || abs(l.x - c.x) > nearest) continue;
        const d = Math.hypot(l.x - c.x, l.y - c.y);
        if (d < nearest) { best = l; nearest = d; }
      }
      return best;
    }

    crop(c, l, life) {
      if (!c.s.leafGrazer || !l || l.dead || l.film < 0.012 || c.gut > 0 || c.heldBy || c.fear || c.cyst || c.mate ||
          c.held || c.wrap > 0 || c.dispersal || c.burst || c.stun > 0 || c.motor < 0.15 || c.mealBags.length >= 6) return;
      const dx = c.x - l.x, dy = c.y - l.y;
      const along = dx * cos(l.a) + dy * sin(l.a), across = dy * cos(l.a) - dx * sin(l.a);
      if ((along / (99 + c.r)) ** 2 + (across / (31 + c.r)) ** 2 > 1) return;
      const amount = min(l.film, c.s.woodland ? 0.049 : 0.027);
      l.film -= amount; l.bites++;
      const food = {s: leaf};
      life.ingest(c, food, amount);
      c.meals++; c.flash = 1; c.lastMeal = leaf.name; c.lastGraze = false;
      this.world.totals.filtered++;
      this.world.feeding.record(this.world.time, food, c, amount);
      this.world.record(c, `grazed leaf #${l.id}`);
    }

    // Tracer rides the actual transport operator, including porewater.
    // A pulse replaces only the previous marker, not any pond material.
    trace(j, direction) {
      const w = this.world.water;
      const side = j === 0 ? 1 : j === reaches.length - 1 ? -1 : direction < 0 ? -1 : 1;
      const x = (j + (side > 0 ? 1 : 0)) * span - side * 210, y = 244;
      if (!w.solutes.includes(w.dye)) w.solutes.push(w.dye);
      w.dye.fill(0);
      const i = w.cell(x, y);
      for (let k = -1; k <= 1; k++) for (let n = -1; n <= 1; n++) w.dye[i + k * w.nx + n] = 1 / 9;
      this.dye = {start: this.world.time, x, y, origin: j, destination: j + side};
      this.world.volume?.marker(this.world);
      this.drift = side;
      this.sample(false);
      return this.dye;
    }

    crossing(object, j, name, plastic = false) {
      if (object.lastZone !== undefined && object.lastZone !== j) {
        this.journeys.unshift({time: this.world.time, from: object.lastZone, to: j, id: object.id, name, plastic});
        if (this.journeys.length > 120) this.journeys.pop();
        object.crossings = (object.crossings || 0) + 1;
      }
      object.lastZone = j;
    }

    sample(track = true) {
      const world = this.world, w = world.water;
      const rows = reaches.map(() => ({cells: 0, taxa: new Map(), oxygen: 0, light: 0, volume: 0, rotifers: 0,
        dye: 0, plastic: 0, chemical: 0, leaves: 0, film: 0, bacteria: 0, litter: 0}));
      let peak = 0, peakSite = 0;
      for (const i of w.transport.nodes) {
        const row = rows[zone((i % w.nx + 0.5) * w.dx)];
        row.dye += w.dye[i]; row.chemical += w.pollutant[i];
        if (w.dye[i] > peak) { peak = w.dye[i]; peakSite = i; }
        if (!w.open[i]) continue;
        row.oxygen += w.o[i]; row.light += w.light[i]; row.volume++;
      }
      for (const row of rows) {
        row.oxygen /= row.volume;
        row.light /= row.volume;
      }
      for (const p of world.pollution.particles) {
        const j = zone((p.host || p).x), row = rows[j];
        row.plastic++; row.chemical += p.bound;
        if (track) this.crossing(p, j, p.shape, true);
      }
      for (const l of this.leaves) {
        const r = rows[zone(l.x)];
        r.leaves++; r.film += l.film; r.litter += l.mass;
      }
      for (const p of world.food) if (!p.dead && p.s.bacterium) rows[zone(p.x)].bacteria++;
      for (const c of world.individuals()) {
        if (c.dead) continue;
        const j = zone(c.x), row = rows[j];
        if (c.s.rotifer) row.rotifers++;
        else {
          row.cells++;
          row.taxa.set(c.s, 1 + (row.taxa.get(c.s) || 0));
        }
        if (track) this.crossing(c, j, c.s.name);
      }
      if (this.dye) {
        this.dye.x = (peakSite % w.nx + 0.5) * w.dx;
        this.dye.y = (floor(peakSite / w.nx) + 0.5) * w.dx;
        const error = abs((this.dye.share ?? 1) - rows.reduce((sum, r) => sum + r.dye, 0));
        if (!(error < 1e-9)) throw Error(`Unbalanced tracer: ${error}`);
        this.peak = max(this.peak, error);
      }
      this.rows = rows;
    }
  }

  // Curl of a streamfunction with zero boundary values, separate from
  // the short recirculation cells. Surface flow returns below the jet.
  function currents(w) {
    const {nx, dx} = w;
    const stream = new Float32Array(w.open.length);
    for (const i of w.wet) {
      if (!w.open[i - nx] || !w.open[i - 1] || !w.open[i - nx - 1]) continue;
      const x = (i % nx) * dx, y = (floor(i / nx) - 1) * dx;
      if (y < 864) stream[i] = 320 * sin(PI * y / 864) ** 2 * min(1, (x - dx) / 1150, (width - dx - x) / 1150);
      // A localized pair of vortices drives the spring plume upward.
      const d = (x - 11000) / 165;
      if (abs(d) < 3.5) w.psi[i] += 92 * d * exp(-d * d - ((y - 1010) / 430) ** 2);
    }
    w.jetU = new Float32Array(w.open.length);
    w.jetV = new Float32Array(w.open.length);
    for (const i of w.wet) {
      w.jetU[i] = stream[i + nx] - stream[i];
      w.jetV[i] = stream[i] - stream[i + 1];
    }
  }

  return {Basin, reaches, zone, width, span, limits, seed, position, currents};
})();

if (typeof module !== "undefined") module.exports = Watershed;
