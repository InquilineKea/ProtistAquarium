"use strict";

// One material ledger per bacterial cohort. Samples have persistent positions
// and headings, not separate carbon stores or camera-dependent lifetimes.
const Microcosm = (() => {
  const community = typeof module === "undefined" ? Community : require("./community.js");
  const {abs, atan2, cos, exp, floor, hypot, max, min, PI, sin, sqrt} = Math;
  const stride = 5;
  const clamp = (v, a, b) => max(a, min(b, v));
  const wrap = a => atan2(sin(a), cos(a));

  function seed(p, count, rand, ground, width) {
    p.width = width;
    p.points = new Float32Array(count * stride);
    p.live = (1 << count) - 1;
    p.samples = count;
    p.swim = p.tumbles = p.signal = 0;
    p.vx = p.vy = 0;
    for (let k = 0; k < count; k++) {
      const j = k * stride, a = p.phase + k * 2.39996;
      const r = k ? (p.s.benthic ? 12 : 27) * sqrt(k / count) : 0;
      const x = p.x + r * cos(a);
      p.points[j] = x - p.x;
      p.points[j + 1] = clamp(p.y + r * sin(a), 24, ground(x) - 1) - p.y;
      p.points[j + 2] = k ? rand() * 2 * PI : p.a;
    }
  }

  function cue(s, w, i) {
    switch (s.taxis) {
      case "carbon": return w.carbon[i] / (w.carbon[i] + 0.12);
      case "light": return w.light[i] / (s.niche === "purple" ? 1 + 6 * w.o[i] : 1);
      case "oxygen": return -abs(w.o[i] - 0.38);
      case "magnetic": return -abs(w.o[i] - 0.16);
      case "sulfur": return w.sulfide[i] / (0.02 + w.sulfide[i]) - abs(w.o[i] - 0.09);
      default: return 0;
    }
  }

  // Compare nearby cues at 5 Hz. Falling signal shortens runs. A previous
  // heading field gives weak alignment only in crowded water cells.
  function steer(world, p, dt, ground) {
    const {s, x, y} = p, w = world.water, m = world.micro, rand = m.rand;
    const bed = p.attached && s.sulfur && ground(x) - y < 26;
    const i = bed ? m.column(x, w).sediment : w.cell(x, y), sign = m.field;
    const sample = (dx, dy) => cue(s, w, bed ? m.column(x + dx, w).sediment : w.cell(x + dx, y + dy));
    const gx = sample(w.dx, 0) - sample(-w.dx, 0);
    const gy = sample(0, w.dx) - sample(0, -w.dx);
    const signal = cue(s, w, i), delta = signal - p.signal;
    p.signal = signal;
    const turn = m.navigation ? clamp(9 * delta, -1.8, 1.8) : 0;
    if (s.taxis === "prey" && p.hunt && !p.hunt.dead && !p.handling) {
      p.a = atan2(p.hunt.y - y, p.hunt.x - x);
    } else if (s.taxis === "magnetic" && sign && m.navigation) {
      const pole = sign > 0 ? PI * 0.37 : -PI * 0.63;
      const reverse = w.o[i] < 0.16 ? PI : 0;
      p.a += wrap(pole + reverse - p.a) * min(1, dt * 4.5);
    } else if (p.attached) {
      if (m.navigation && abs(gx) > 0.004) p.a = gx < 0 ? PI : 0;
      p.a = (cos(p.a) < 0 ? PI : 0) + atan2(ground(x + 6) - ground(x - 6), 12);
    } else {
      if (rand() < 1 - exp(-dt * 0.86 * exp(-turn))) {
        p.a += (rand() - 0.5) * 4.8;
        p.tumbles++;
      }
      if (m.navigation) p.a += wrap(atan2(gy, gx) - p.a) * min(0.83, 14 * hypot(gx, gy));
      if (m.density[i] > 2) p.a += 0.17 * wrap(atan2(m.y[i], m.x[i]) - p.a);
      if (y <= 30 && sin(p.a) < 0 || y > ground(x) - 8 && sin(p.a) > 0) p.a = -p.a;
      if (x <= 30 && cos(p.a) < 0 || x >= w.nx * w.dx - 30 && cos(p.a) > 0) p.a = PI - p.a;
    }
    p.swim = p.handling ? 0 : s.speed * (0.52 + 0.48 * min(1, p.rate)) * world.rate;
    p.vx = cos(p.a) * p.swim;
    p.vy = sin(p.a) * p.swim;
  }

  function motion(world, p, dt, ground) {
    const {s, points} = p, m = world.micro, rand = m.rand;
    const settled = p.attached && !s.benthic || p.substrate && !p.substrate.dead;
    if (s.speed && !settled && (world.tick % 6 === 0 || p.age <= dt)) steer(world, p, 6 * dt, ground);
    if (settled) p.swim = p.vx = p.vy = 0;
    // Stagger direction choices over six ticks, integrating all points at
    // 30 Hz. A bounded relative excursion keeps shared chemistry local.
    for (let k = 0; k < points.length / stride; k++) {
      if (!(p.live & (1 << k))) continue;
      const j = k * stride;
      if ((world.tick + k) % 6 === 0) {
        let a = points[j + 2];
        if (p.swim) {
          const align = s.taxis === "magnetic" || p.attached ? 0.85 : 0.37;
          a += align * wrap(p.a - a) + (rand() - 0.5) * (p.attached ? 0.18 : 0.66);
          if (!p.attached && s.taxis !== "magnetic" && rand() < 0.13) a += (rand() - 0.5) * 3;
        } else if (!p.attached) a += (rand() - 0.5) * 0.7;
        points[j + 2] = a;
        const kick = p.attached ? 0 : sqrt(24 * 0.34 / (s.r * 6 * dt));
        points[j + 3] = (cos(a) * p.swim - p.vx) * 0.57 + (rand() - 0.5) * kick;
        points[j + 4] = (sin(a) * p.swim - p.vy) * 0.57 + (rand() - 0.5) * kick;
      }
      for (let axis = 0; axis < 2; axis++) {
        const pos = points[j + axis];
        const pull = max(0, abs(pos) - (p.attached ? 10 : 24)) * Math.sign(pos) * 3.6;
        points[j + axis] = clamp(pos + dt * (points[j + 3 + axis] - pull), -32, 32);
      }
    }
  }

  function position(p, k, ground, out) {
    const j = k * stride;
    out.x = clamp(p.x + p.points[j], 23, p.width - 23);
    out.y = clamp(p.y + p.points[j + 1], 23, ground(out.x) - 1);
    out.a = p.points[j + 2];
    out.r = p.r;
    out.phase = p.phase + k * 2.4;
    out.s = p.s;
    return out;
  }

  function closest(p, x, y, ground, out) {
    let best = Infinity, index = -1;
    for (let k = 0; k < p.points.length / stride; k++) {
      if (!(p.live & (1 << k))) continue;
      position(p, k, ground, out);
      const d = (x - out.x) ** 2 + (y - out.y) ** 2;
      if (d < best) { best = d; index = k; }
    }
    if (index >= 0) position(p, index, ground, out);
    out.index = index;
    return best;
  }

  function bite(p, k) {
    if (k < 0 || !(p.live & (1 << k))) return 0;
    const meal = p.mass / p.samples;
    p.mass -= meal;
    p.live &= ~(1 << k);
    p.samples--;
    p.cells = Math.round(p.mass * 1e5 / 0.074);
    p.growth = clamp(p.mass / 0.074 - 1, 0, 1);
    return meal;
  }

  function hunt(world, p, nearby, dt) {
    p.handling = max(0, (p.handling || 0) - dt);
    if (p.handling) return;
    let distance = 99 ** 2, target;
    for (const q of nearby) {
      if (q.dead || q.s.form !== "rod") continue;
      const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      if (d < distance) { target = q; distance = d; }
    }
    p.hunt = target;
    if (!target || distance > 39 ** 2) return;
    const hit = {};
    if (closest(target, p.x, p.y, world.micro.ground, hit) > (p.r + target.r + 1.2) ** 2) return;
    const consumed = bite(target, hit.index);
    if (!target.samples) {
      target.dead = true;
      target.fate = "Eaten by " + p.s.name;
    }
    world.feeding.record(world.time, target, p, consumed);
    p.mass += 0.48 * consumed;
    world.water.pom[world.water.cell(p.x, p.y)] += 0.52 * consumed;
    p.handling = 3.2;
    p.hunt = null;
    world.micro.predation++;
  }

  class Bed {
    constructor(w, rand, ground, dense) {
      this.rand = rand;
      this.ground = ground;
      this.navigation = true;
      this.field = 1;
      this.count = dense ? 9 : 16;
      this.x = new Float32Array(w.o.length);
      this.y = new Float32Array(w.o.length);
      this.density = new Uint16Array(w.o.length);
      this.columns = [];
      this.shed = this.bites = this.scars = this.waves = this.collected = this.predation = 0;
      for (let j = 1; j < w.nx - 1; j++) {
        const x = (j + 0.5) * w.dx, i = j + w.nx * w.surfaceDepth(j);
        const crest = 0.35 + 0.23 * sin(j * 0.42) + 0.22 * sin(j * 0.115) + 0.18 * rand();
        const sediment = i + w.nx;
        // Heterogeneity by rearranging existing organic material, not adding C.
        const mat = min(w.pom[sediment], max(0, crest) * 0.22);
        w.pom[sediment] -= mat;
        w.biofilm[sediment] += mat * 0.72;
        w.eps[sediment] += mat * 0.28;
        this.columns[j] = {x, i, sediment, grains: 8 + floor(10 * rand()), scar: 0, exchange: 0,
          green: 0.05 + 0.42 * max(0, crest)};
      }
    }

    column(x, w) {
      return this.columns[clamp(floor(x / w.dx), 1, w.nx - 2)];
    }

    scrape(column, mass) {
      if (mass <= 0) return;
      column.scar = min(1, column.scar + mass * 16);
      this.scars++;
    }

    erode(world, col, fraction) {
      const w = world.water, {i, sediment, x} = col;
      const gel = w.eps[sediment] * fraction, cells = w.biofilm[sediment] * fraction;
      w.eps[sediment] -= gel;
      w.biofilm[sediment] -= cells;
      col.green *= 1 - fraction;
      w.pom[i] += gel;
      if (cells > 0.004 && world.food.length < world.limits.food) {
        world.particle(x, this.ground(x) - 29, false, community.recycler, cells);
        this.shed++;
      } else w.pom[i] += cells;
      this.scrape(col, gel + cells);
    }

    advance(world, dt) {
      const w = world.water;
      this.x.fill(0); this.y.fill(0); this.density.fill(0);
      for (const p of world.food) if (p.s.speed && !p.dead && !p.attached && p.s.bacterium) {
        const i = w.cell(p.x, p.y);
        this.x[i] += cos(p.a); this.y[i] += sin(p.a); this.density[i]++;
      }
      for (let j = 1; j < w.nx - 1; j++) {
        const col = this.columns[j], {i, sediment: k} = col;
        col.scar *= exp(-dt / 16);
        // Surface phototrophs compete with dark organic turnover for a
        // share of the film. The fraction partitions the existing stock.
        const film = w.biofilm[k];
        const supply = w.production(i, w.light[i]) / (1 + 5 * w.carbon[i]);
        const pioneer = dt * 0.034 * supply * (1 - col.scar);
        col.green = clamp(col.green + (1 - col.green) * pioneer -
          col.green * dt * (0.005 + 0.025 * w.carbon[k]), 0, 1);
        const fixed = w.fix(i, dt * world.rate * 0.12 * film * col.green * supply, 1.05);
        w.biofilm[k] += 0.86 * fixed;
        w.eps[k] += 0.14 * fixed;
        // EPS reduces exchange into the film. Slender gaps act as channels.
        col.exchange = 1 / (1 + 18 * w.eps[k] + 2 * w.biofilm[k]);
        for (const pool of [w.o, w.carbon, w.sulfide]) {
          const flux = (pool[i] - pool[k]) * dt * 0.22 * col.exchange;
          pool[i] -= flux; pool[k] += flux;
        }
        if (j > 1) {
          const neighbor = this.columns[j - 1].sediment;
          const spread = dt * 0.054 * (w.biofilm[k] - w.biofilm[neighbor]);
          w.biofilm[k] -= spread; w.biofilm[neighbor] += spread;
        }
        const shear = hypot(w.u[i], w.v[i]);
        if (shear > 42 && w.biofilm[k] > 0.06 && this.rand() < min(1, (shear - 42) * dt / 50)) {
          this.erode(world, col, 0.16);
        }
      }
    }
  }

  return {Bed, seed, motion, position, closest, stride, cue, bite, hunt};
})();

if (typeof module !== "undefined") module.exports = Microcosm;
