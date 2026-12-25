"use strict";

// Reduced cell model. Stores and fluxes use relative units, not molar concentrations.
const CellLife = (() => {
  const {PI, cos, sin, exp, max, min, sqrt, atan2, floor} = Math;
  const TAU = PI * 2;
  const fraction = x => max(0, min(1, x));
  const sites = 48;
  const angles = Float64Array.from({length: sites}, (_, j) => TAU * j / sites);

  function initialize(c) {
    const {s, phase} = c;
    c.atp = 0.81;
    c.oxygen = 0.8;
    c.oxygenDebt = 0;
    c.production = c.respiration = c.assimilation = 0;
    c.mito = s.rotifer ? null : {potential: 0.76, synthesis: 0, restrictedUntil: 0};
    c.damage = c.streaming = c.repairs = c.fusions = 0;
    c.powerhouses = c.mito && !s.colony && (s.group.includes("ciliate") || s.lobose || s.name === "Amoeba") ?
      [0, 1, 2].map(j => ({phase: phase + j * TAU / 3, potential: 0.76, wear: 0})) : null;
    c.waterLoad = 0;
    c.intake = s.anchor && !s.suctor ? {inward: 0, across: 0, load: 0, delivery: 1} : null;
    c.swim = 0;
    c.motor = 1;
    c.beat = phase;
    c.reverse = c.avoid = 0;
    c.mealBags = [];
    c.cycleAge = c.division = c.dispersal = 0;
    c.fullRadius = c.r;
    c.ciliated = s.group.includes("ciliate") && !s.suctor;
    c.partnerC = s.host ? 0.15 : 0;
    c.symbionts = c.partnerC / 0.18;
    c.defense = s.trichocysts ? 1 : 0;
    c.habituation = c.nextStimulus = 0;
    c.armor = c.partnerSugar = c.exudate = 0;
    if (c.ciliated) {
      // Coupled bands represent groups of cilia. The same phases drive the
      // swimming/feeding force and the strokes drawn on the cell surface.
      const count = s.anchor ? 24 : 32;
      const lag = TAU * (s.anchor ? 3 : 5) / count;
      c.lag = lag;
      c.bands = Float64Array.from({length: count}, (_, k) => phase + lag * k);
      c.nextBands = new Float64Array(count);
    }
    if (c.ciliated || s.lobose || s.name === "Amoeba") {
      c.vacuoles = [phase / TAU];
      if (s.name === "Paramecium" || s.name === "P. bursaria") c.vacuoles.push((phase / TAU + 0.48) % 1);
      c.pulses = 0;
    }
    if (s.name === "Amoeba" || s.lobose) {
      c.edge = Float32Array.from(angles, a => 0.88 + 0.14 * sin(5 * a + phase) + 0.09 * cos(3 * a));
      c.nextEdge = new Float32Array(sites);
      c.wrap = 0;
    }
  }

  function ingest(c, prey, yieldC) {
    const big = !!prey.id;
    const size = big ? min(1, prey.r / c.r) : 0;
    const groove = c.s.name === "Paramecium" || c.s.name === "P. bursaria";
    c.mealBags.push({
      name: prey.s.name, color: prey.s.color || "#ffe697", progress: 0,
      duration: big ? 5 + 8 * size : 3.9, yieldC, remaining: yieldC, big,
      ph: 7.1, fused: false, transit: groove ? 1 : 0, dock: 0
    });
    // Mouth recovery is separate from intracellular digestion.
    c.gut = big ? 1.8 + 5.8 * size : c.s.nano ? 0.28 : c.s.grazer ? 0.43 : 0.74;
  }

  function digest(c, dt, rate, w, i) {
    let assimilated = 0;
    for (let k = c.mealBags.length - 1; k >= 0; k--) {
      const bag = c.mealBags[k];
      if (bag.transit > 0) {
        bag.transit = max(0, bag.transit - dt * rate * c.motor * 3.4);
        continue;
      }
      const before = bag.progress;
      const step = dt * rate / (bag.duration * (1 + 6 * c.plasticArea / (c.r * c.r)));
      if (!c.mito) {
        // Rotifers retain a gut transit time, not a protist phagosome.
        bag.progress = min(1, before + step * (0.35 + 0.79 * c.atp));
      } else if (!bag.fused) {
        const pumping = fraction(c.atp / 0.52);
        const drop = min(bag.ph - 4.8, 10 * step * pumping);
        c.atp = max(0, c.atp - 0.006 * drop);
        bag.ph = min(7.1, bag.ph - drop + 1.2 * step * (1 - pumping));
        // Acidification and motor transport are both necessary for fusion.
        bag.dock = min(1, bag.dock + step * 5.8 * pumping / (1 + c.damage));
        bag.fused = bag.ph <= 5.4 && bag.dock >= 1;
        if (bag.fused) c.fusions++;
        bag.progress = bag.fused ? 0.18 : 0.18 * min(1, (7.1 - bag.ph) / 1.7);
      } else {
        bag.progress = min(1, before + step * fraction(c.atp / 0.48));
        bag.ph += (6.9 - bag.ph) * min(1, 2.8 * step);
      }
      // Only the fraction processed since the last tick leaves this bag.
      const absorbed = max(0, bag.progress - max(0.18, before)) / 0.82;
      const flux = 0.84 * bag.yieldC * absorbed;
      assimilated += flux;
      bag.remaining -= flux;
      if (bag.progress >= 1) {
        w.carbon[i] += bag.remaining;
        c.mealBags.splice(k, 1);
      }
    }
    c.assimilation = assimilated / dt;
    return assimilated;
  }

  // Respiratory work first charges a finite gradient. ATP synthase can
  // draw on that gradient briefly after oxygen or substrate runs out.
  function respire(c, dt, rate, available, demand) {
    const m = c.mito;
    if (!m) {
      c.atp = fraction(c.atp + 24 * (available - demand));
      return available;
    }
    const capacity = 0.20;
    const burn = min(available * min(1, 5 * (1 - m.potential)), capacity * (1 - m.potential) / 24);
    const charged = m.potential * capacity + 24 * burn;
    const leak = min(charged, dt * rate * 0.004 * m.potential);
    const made = min(charged - leak, dt * rate * 0.5 * m.potential * (1.24 - c.atp), 1 - c.atp + 24 * demand);
    m.synthesis = made / dt;
    m.potential = fraction((charged - leak - made) / capacity);
    c.atp = fraction(c.atp + made - 24 * demand);
    return burn;
  }

  function beat(c, dt, rate, power) {
    const clock = dt * rate * power;
    c.beat += 16 * clock;
    if (!c.bands) { c.motor = power; return; }
    const a = c.bands, b = c.nextBands, n = a.length;
    let thrust = 0;
    const load = min(0.34, Math.hypot(c.u, c.v) * 0.002);
    for (let j = 0; j < n; j++) {
      const left = a[j === 0 ? n - 1 : j - 1], right = a[(j + 1) % n];
      const coupled = sin(left - a[j] + c.lag) + sin(right - a[j] - c.lag);
      b[j] = a[j] + clock * (16 * (1 - load + 0.025 * sin(j * 13 + c.phase)) + 6 * coupled);
      const stroke = sin(b[j]);
      // Effective strokes extend away from the surface; recovery strokes fold back.
      thrust += stroke > 0 ? stroke : 0.27 * stroke;
    }
    c.bands = b; c.nextBands = a;
    c.motor = power * max(0, thrust * PI / (0.73 * n));
  }

  function metabolize(c, dt, rate, w, i, light) {
    const {s} = c;
    c.oxygen = w.o[i];
    const capacity = (s.photo || 0) * (s.host ? c.symbionts : 1) * (c.infection ? 0.45 - 0.34 * c.infection.load : 1);
    const season = s.diatom ? w.coolSeason : s.green ? w.warmSeason : 0;
    c.production = capacity ? capacity * w.production(i, light) * (1 + season) : 0;
    let sugar = c.production ? w.fix(i, 0.032 * c.production * dt * rate, 1.15) : 0;
    if (s.host) {
      // Living algal carbon is distinct from both the host and its meals.
      const growth = min(sugar * 0.32, max(0, 0.18 - c.partnerC));
      const recycling = c.partnerC * -Math.expm1(-dt * rate *
        (0.001 + (light < 0.06 ? 0.011 : 0) + (c.energy < 0.24 ? 0.032 : 0)));
      c.partnerC += growth - recycling;
      c.symbionts = c.partnerC / 0.18;
      c.partnerSugar = (sugar - growth) / dt;
      sugar += 0.8 * recycling - growth;
      w.carbon[i] += 0.2 * recycling;
    } else if (s.photo) {
      // Algal exudates support the same local DOM pool used by heterotrophs.
      const released = sugar * (s.colony ? 0.16 : 0.09);
      w.carbon[i] += released;
      sugar -= released;
      c.exudate = released / dt;
    }
    const uptake = s.uptake ? min(w.carbon[i], dt * (s.osmotroph ? 0.024 : 0.012 * max(0, 1 - light)) *
      w.carbon[i] / (0.14 + w.carbon[i])) : 0;
    const food = digest(c, dt, rate, w, i);
    const work = s.speed ? min(2, Math.abs(c.swim) / s.speed) : c.intake ?
      c.ext * min(1, c.motor) * (1 + 0.75 * c.intake.load) * (c.zooids ? c.zooids / 3 : 1) : 0;
    const demand = dt * rate * (0.0033 + 0.0018 * work + 0.00045 * c.mealBags.length +
      0.0018 * max(0, c.adaptation - 1) + 0.001 * c.damage +
      (c.division || c.mate ? 0.002 : 0) + (c.pursuit ? 0.002 : 0) + (c.held ? 0.0025 : 0) +
      0.0008 * c.symbionts + 0.0006 * max(0, c.vigilance - 1));
    const aerobic = w.o[i] / (w.o[i] + (s.oxygenHalf ?? 0.145) / c.adaptation);
    if (c.contactStress) c.contactStress *= Math.exp(-dt / 9);
    const stress = 1 / (1 + 12 * w.nh3[i] + 8 * w.sulfide[i] + 7 * w.pollutant[i] + 2 * c.contactStress);
    let capacityATP = dt * 0.0113 * rate * aerobic * stress * (1.45 - 1.05 * c.atp);
    if (c.mito) {
      const load = (1 - stress) + max(0, 0.25 - aerobic) + max(0, c.waterLoad - 0.5) * 0.12;
      if (load > 0.15) c.exposureTime += dt;
      const repair = min(c.damage, dt * rate * 0.014 * c.atp, c.atp / 0.12);
      c.atp -= repair * 0.12;
      c.repairs += repair;
      c.damage = fraction(c.damage - repair + dt * rate * (0.049 * load + 0.00008 * c.age));
      c.streaming += dt * rate * c.atp / (1 + c.damage);
      if (c.powerhouses) {
        let wear = 0;
        for (const m of c.powerhouses) {
          m.wear = fraction(m.wear + dt * (0.21 * c.damage * (1 + 0.45 * sin(m.phase)) - 0.2 * c.atp * m.wear));
          m.phase += dt * 0.56 * c.atp * (1 - m.wear);
          m.potential += min(1, dt * 6) * (c.mito.potential * (1 - m.wear) - m.potential);
          wear += m.wear;
        }
        capacityATP *= 1 - 0.22 * wear;
      }
    }
    const substrate = min(max(0, c.energy), w.o[i] / 1.32);
    const available = c.mito && c.age < c.mito.restrictedUntil ? 0 : min(substrate, capacityATP);
    const burned = respire(c, dt, rate, available, demand);
    c.respiration = burned / dt;
    c.oxygenDebt = max(0, c.oxygenDebt + dt * (c.atp < 0.055 ? 1 : -1.5));
    const stores = c.energy + sugar + uptake + food - burned;
    c.energy = min(1.24, stores);
    w.release(i, burned);
    w.o[i] = max(0, w.o[i] - 1.32 * burned);
    w.carbon[i] += max(0, stores - c.energy) - uptake;

  }

  function actuate(c, dt, rate, osmosis = 1) {
    if (c.vacuoles) {
      // Passive entry continues during ATP shortage. Each complex collects
      // water from the same cytosol and discharges only when full.
      const count = c.vacuoles.length;
      c.waterLoad += dt * 0.44 * max(0, osmosis - 0.55 * c.waterLoad);
      const flow = min(c.waterLoad, dt * rate * 0.79 * fraction(c.atp / 0.38));
      for (let j = 0; j < count; j++) {
        const collected = min(1 - c.vacuoles[j], flow, c.atp / 0.009);
        c.vacuoles[j] += collected;
        c.waterLoad = max(0, c.waterLoad - collected / count);
        c.atp = max(0, c.atp - 0.009 * collected);
        if (c.vacuoles[j] >= 1 && c.atp >= 0.005) {
          c.pulses++;
          c.vacuoles[j] = 0;
          c.atp -= 0.005;
        }
      }
    }
    const power = fraction(c.atp / 0.53) * (c.dispersal ? 1 : c.ext) * (1 - c.division * 0.6) /
      (1 + 4 * c.plasticArea / (c.r * c.r) + 0.7 * c.contactStress + 0.65 * c.waterLoad + 0.32 * (c.intake?.load || 0));
    beat(c, dt, rate, power);
  }

  function radiusAt(c, angle) {
    const f = ((angle / TAU) % 1 + 1) % 1 * sites;
    const j = floor(f) % sites, u = f - floor(f);
    return c.r * (c.edge[j] * (1 - u) + c.edge[(j + 1) % sites] * u);
  }

  function deform(c, prey, dt, water, ground) {
    const old = c.edge, next = c.nextEdge;
    const theta = prey ? atan2(prey.y - c.y, prey.x - c.x) - c.a : 0;
    const sensor = {};
    let area = 0;
    for (let j = 0; j < sites; j++) {
      const a = angles[j], dir = a + c.a, ux = cos(dir), uy = sin(dir);
      const x = c.x + ux * c.r * old[j], y = c.y + uy * c.r * old[j];
      water.flow(x, y, sensor);
      const traction = ((sensor.u - c.u) * ux + (sensor.v - c.v) * uy) / c.r;
      const tension = old[(j + 1) % sites] + old[(j + sites - 1) % sites] - 2 * old[j];
      const lobes = 0.13 * sin(5 * a + c.phase + c.age * 0.67) + 0.087 * cos(3 * a - c.age * 0.45) + 0.06 * sin(8 * a + c.age);
      const facing = cos(a - theta);
      const cup = exp(9 * (facing - 1)) * (0.77 - c.wrap * 0.79 * exp(42 * (facing - 1)));
      const goal = 0.88 + c.motor * (lobes + (prey ? cup : 0.13 * cos(a)));
      const wall = max(0, y - ground(x)) / c.r;
      next[j] = max(0.42, min(1.8, old[j] + dt * (3 * (goal - old[j]) + 4.2 * tension + 0.24 * traction - 8 * wall)));
      area += next[j] * next[j];
    }
    // Restore the cross-sectional area after local protrusion and retraction.
    const pressure = 0.91 * sqrt(sites / area);
    for (let j = 0; j < sites; j++) next[j] *= pressure;
    c.edge = next; c.nextEdge = old;
  }

  return {initialize, ingest, metabolize, actuate, deform, radiusAt};
})();

if (typeof module !== "undefined") module.exports = CellLife;
