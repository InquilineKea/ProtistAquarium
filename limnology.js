"use strict";

const Limnology = (() => {
  const core = typeof module === "undefined" ? Multiscale : require("./multiscale.js");
  const {Budget, Transport, fraction, monod} = core;
  const {min, max, exp, sqrt, sin, PI} = Math;
  // Reduced stoichiometry: one unit of organic C always carries the same
  // quota of N and P. This also transports DON/DOP and particulate N/P.
  const N = 0.16, P = 0.015;
  const pools = ["o", "dic", "alk", "ammonium", "nitrite", "n", "phosphate", "carbon", "sulfide"];

  function organic(c) {
    if (!c.id) return c.mass;
    let mass = c.body + c.energy + c.partnerC + c.broodC;
    for (const bag of c.mealBags) mass += bag.remaining;
    return mass;
  }

  function input(world, reason, mass) {
    if (!world.budget) return;
    world.budget.boundary(reason, "C", mass);
    world.budget.boundary(reason, "N", mass * N);
    world.budget.boundary(reason, "P", mass * P);
  }

  function inventory(world) {
    const w = world.water;
    let bio = world.tardigrade.mass, carbon = 0, nitrogen = w.n2Gas, phosphorus = 0;
    for (const egg of world.tardigrade.eggs) bio += egg.mass;
    for (const c of world.cells) if (!c.dead) bio += organic(c);
    for (const c of world.rotifers) if (!c.dead) bio += organic(c);
    for (const p of world.food) if (!p.dead) bio += p.mass;
    for (const plant of world.plants) bio += plant.mass;
    for (const l of world.basin.leaves) bio += l.mass + l.film + l.fungus;
    const nodes = w.transport.nodes;
    for (let j = 0; j < nodes.length; j++) {
      const i = nodes[j];
      carbon += w.dic[i];
      nitrogen += w.n[i] + w.ammonium[i] + w.nitrite[i];
      phosphorus += w.phosphate[i];
      bio += w.carbon[i] + w.pom[i] + w.eps[i] + w.biofilm[i];
    }
    return {C: carbon + bio, N: nitrogen + N * bio, P: phosphorus + P * bio};
  }

  function initialize(world) {
    for (const plant of world.plants) plant.mass = 0.28 * plant.points.length;
    world.tardigrade.mass = 1.4;
    world.budget = new Budget(inventory(world));
    world.water.equilibrate(world);
  }

  // DIC/alkalinity in mmol/L and meq/L; simplified freshwater carbonate
  // system with water autoionization. Solve electroneutrality in log(H+).
  function equilibriumConstants(temperature) {
    const k1 = 10 ** (-6.35 + 0.006 * (temperature - 25));
    const k2 = 10 ** (-10.33 + 0.009 * (temperature - 25));
    const kw = 10 ** (-14 + 0.033 * (temperature - 25));
    return {k1, k2, kw};
  }

  function carbonate(dic, alk, temperature, guess = 7.6, constants = equilibriumConstants(temperature)) {
    const {k1, k2, kw} = constants;
    let ph = guess, low = 2, high = 13;
    for (let j = 0; j < 16; j++) {
      const h = exp(-ph * Math.LN10);
      const b = k1 * h, c = k1 * k2, den = h * h + b + c;
      const z = (b + 2 * c) / den;
      const residual = dic * z + 1000 * (kw / h - h) - alk;
      if (Math.abs(residual) < 1e-10) break;
      const slope = Math.LN10 * (dic * ((b + 4 * c) / den - z * z) + 1000 * (kw / h + h));
      if (residual > 0) high = ph;
      else low = ph;
      const next = ph - residual / slope;
      ph = next > low && next < high ? next : (low + high) / 2;
    }
    return ph;
  }

  const viscosity = temperature => 0.001 * 1.024 ** (21 - temperature);

  // Stokes terminal velocity in micrometers/s, with radius in micrometers.
  function settling(radius, densityContrast, temperature) {
    return 2 * densityContrast * 9.81 * radius * radius * 1e-6 / (9 * viscosity(temperature));
  }

  class Column {
    constructor(nx, ny, dx) {
      this.nx = nx; this.ny = ny; this.dx = dx;
      for (const key of [...pools, "pom", "eps", "biofilm", "ph", "co2", "nh3", "light", "shadow", "psi",
        "mud", "pollutant", "plastics", "turbidity", "dye"]) {
        this[key] = new Float64Array(nx * ny);
      }
      this.cue = new Float64Array(nx * ny);
      this.alarm = new Float64Array(nx * ny);
      this.solutes = [...pools.map(k => this[k]), this.cue, this.alarm];
      this.sediment = new Uint8Array(nx * ny);
      this.n2Gas = 0;
    }

    boundaries() {
      const {nx, ny, open, sediment} = this;
      const mask = open.slice(), mobility = Float64Array.from(mask);
      this.surface = [];
      for (let x = 1; x < nx - 1; x++) {
        this.surface.push(nx + x);
        let y = 1;
        while (open[x + y * nx]) y++;
        const thickness = min(ny - 1 - y, max(1, Math.round(0.13 * y)));
        for (let j = 0; j < thickness; j++) {
          const i = x + (y + j) * nx;
          mask[i] = sediment[i] = 1;
          mobility[i] = 0.2;
          this.o[i] = 0.28 * exp(-j * 0.83);
          this.carbon[i] = 0.24 + 0.045 * j;
          this.pom[i] = 0.52 + 0.12 * j;
          this.biofilm[i] = 0.12;
          this.n[i] = 0.16;
          this.ammonium[i] = 0.17;
        }
      }
      this.transport = new Transport(nx, mask, mobility);
      for (const i of this.transport.nodes) {
        this.dic[i] = sediment[i] ? 1.98 : 1.74;
        this.alk[i] = 1.67;
        this.phosphate[i] = sediment[i] ? 0.09 : 0.038;
        this.ph[i] = 7.6;
      }
      // A streamfunction specified at cell corners, zero on solid boundaries.
      // Its discrete curl is divergence-free even on the uneven bed.
      for (const i of this.wet) {
        if (open[i - 1] && open[i - nx] && open[i - nx - 1]) {
          const x = i % nx, y = Math.floor(i / nx);
          const depth = this.surfaceDepth(x);
          this.psi[i] = 58 * sin(12 * PI * (x - 1) / (nx - 2)) * sin(PI * (y - 1) / depth) ** 2;
        }
      }
    }

    surfaceDepth(x) {
      let y = 1;
      while (this.open[x + y * this.nx]) y++;
      return y - 1;
    }

    collectShadow(world, shadow) {
      const {dx} = this;
      shadow.fill(0);
      for (const l of world.basin.leaves) {
        for (let k = -4; k <= 4; k++) {
          shadow[this.cell(l.x + k * dx, l.y + k * dx * sin(l.a))] += 0.44 * l.mass / l.initial;
        }
      }
      for (const c of world.cells) if (!c.dead && c.s.photo) shadow[this.cell(c.x, c.y)] += 0.17 * organic(c);
      for (const p of world.food) {
        if (!p.dead && (p.s.detritus || p.s.role === "Oxygen producer")) shadow[this.cell(p.x, p.y)] += p.mass * 0.32;
      }
    }

    seasons(world) {
      this.coolSeason = world.seasonal ? world.climate.mix - 1 - 0.22 * world.climate.warmth : 0;
      this.warmSeason = 0.4 * world.climate.warmth;
    }

    equilibrate(world, shadowReady = false) {
      const {nx, shadow, light, dx} = this;
      if (!shadowReady) this.collectShadow(world, shadow);
      this.seasons(world);
      const temp = world.waterTemperature;
      const dust = 3.4 * world.climate.silt / 72;
      const constants = equilibriumConstants(temp), {k1, k2} = constants;
      const invKa = 10 ** (0.09018 + 2729.92 / (273.15 + temp));
      for (const i of this.transport.nodes) {
        const top = i < 2 * nx ? world.sun : light[i - nx];
        const haze = dust + 0.15 * this.mud[i] + shadow[i] + 0.17 * this.pom[i];
        this.turbidity[i] = haze;
        light[i] = top * exp(-0.00052 * dx - haze - 0.073 * this.canopy[i] - 0.12 * this.eps[i]);
        const ph = carbonate(this.dic[i], this.alk[i], temp, this.ph[i], constants);
        this.ph[i] = ph;
        const h = exp(-ph * Math.LN10);
        this.co2[i] = this.dic[i] * h * h / (h * h + k1 * h + k1 * k2);
        this.nh3[i] = this.ammonium[i] / (1 + invKa * h);
      }
    }

    fix(i, request, oxygenYield = 1) {
      const available = this.n[i] + this.ammonium[i];
      const amount = min(request, this.dic[i], available / N, this.phosphate[i] / P);
      if (amount <= 0) return 0;
      const nitrate = min(this.n[i], amount * N * this.n[i] / available);
      const ammonium = min(this.ammonium[i], amount * N - nitrate);
      this.n[i] -= nitrate;
      this.ammonium[i] -= ammonium;
      this.phosphate[i] = max(0, this.phosphate[i] - amount * P);
      this.dic[i] -= amount;
      this.alk[i] += nitrate - ammonium;
      this.o[i] += amount * oxygenYield;
      return amount;
    }

    release(i, amount) {
      this.dic[i] += amount;
      this.ammonium[i] += N * amount;
      this.alk[i] += N * amount;
      this.phosphate[i] += P * amount;
    }

    production(i, light) {
      return light / (1 + 4 * this.pollutant[i]) * monod(this.dic[i], 0.25) * min(monod(this.n[i] + this.ammonium[i], 0.14),
        monod(this.phosphate[i], 0.006));
    }

    exchange(world, dt) {
      if (world.closed) return;
      const temp = world.waterTemperature;
      const oxygenSat = 0.94 * exp(-0.019 * (temp - 21));
      const carbonSat = 0.016 * exp(-0.028 * (temp - 21));
      const air = fraction(0.48 * world.aeration, dt);
      let gas = 0;
      for (const i of this.surface) {
        this.o[i] += (oxygenSat - this.o[i]) * air;
        const flux = (carbonSat - this.co2[i]) * air;
        this.dic[i] += flux;
        gas += flux;
      }
      const inlet = this.surface[0], dose = world.richness * dt * 0.032;
      this.n[inlet] += dose;
      this.phosphate[inlet] += dose * P / N;
      world.budget.boundary("air", "C", gas);
      world.budget.boundary("inlet", "N", dose);
      world.budget.boundary("inlet", "P", dose * P / N);
    }

    react(world, dt) {
      const thermal = dt * world.rate;
      const hydrolysis = fraction(0.047, thermal), slough = fraction(0.005, thermal);
      const decay = fraction(0.009, thermal), persistence = exp(-0.12 * thermal);
      for (const i of this.transport.nodes) {
        this.cue[i] *= persistence;
        this.alarm[i] *= persistence;
        const benthic = this.sediment[i];
        const dissolved = this.pom[i] * hydrolysis, eroded = this.eps[i] * slough;
        this.pom[i] -= dissolved;
        this.eps[i] -= eroded;
        this.carbon[i] += dissolved + eroded;
        if (!benthic && this.biofilm[i] === 0 && this.sulfide[i] < 1e-12) continue;
        const oxygen = this.o[i], oxic = monod(oxygen, 0.065);
        const available = this.carbon[i] * fraction(0.04 + 0.52 * this.biofilm[i], thermal);
        const respired = min(available * oxic, oxygen);
        const anoxic = available - respired;
        const gas = min(anoxic * 0.8, this.n[i]);
        const denit = gas / 0.8;
        const reduced = benthic ? 0.36 * max(0, anoxic - denit) : 0;
        const consumed = respired + denit + reduced;
        this.carbon[i] -= consumed;
        this.n[i] -= gas;
        this.n2Gas += gas;
        this.alk[i] += gas;
        const dead = this.biofilm[i] * decay;
        this.biofilm[i] += consumed * 0.18 - dead;
        this.eps[i] += consumed * 0.05;
        this.pom[i] += dead;
        this.release(i, consumed * 0.77);
        this.sulfide[i] += 0.35 * reduced;
        const oxidized = min((oxygen - respired) / 2, this.sulfide[i] * fraction(0.45 * oxic, thermal));
        this.sulfide[i] -= oxidized;
        this.o[i] = oxygen - respired - 2 * oxidized;
      }
    }

    transportFields(world, dt, solutes = this.solutes) {
      const {transport, nx, dx} = this;
      const carryingMud = world.pollution.mudAdded > 0;
      const mobile = [...solutes, this.pom];
      if (carryingMud) mobile.push(this.mud);
      transport.advect(mobile, this.u, this.v, dt / dx);
      transport.diffuse(solutes, 0.28 * dt);
      const fall = min(1, settling(12, 34, world.waterTemperature) * dt / dx);
      const fallMud = min(1, settling(2, 1500, world.waterTemperature) * dt / dx);
      for (let k = this.wet.length - 1; k >= 0; k--) {
        const i = this.wet[k], amount = fall * this.pom[i];
        this.pom[i] -= amount;
        this.pom[i + nx] += amount;
        if (carryingMud) {
          const fines = fallMud * this.mud[i];
          this.mud[i] -= fines;
          this.mud[i + nx] += fines;
        }
      }
    }

    advance(world, dt) {
      this.transportFields(world, dt);
      this.equilibrate(world);
      this.exchange(world, dt);
      this.react(world, dt);
    }
  }

  return {core, N, P, pools, organic, input, inventory, initialize, carbonate, equilibriumConstants, viscosity, settling, Column};
})();

if (typeof module !== "undefined") module.exports = Limnology;
