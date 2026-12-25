"use strict";

const Succession = (() => {
  const {exp, sin, cos, PI, min, max, floor} = Math;
  const seasons = ["Spring", "Summer", "Autumn", "Winter"];
  const clamp = (x, a, b) => min(b, max(a, x));

  // Suspended and settled mineral fines sum to one; neither contains organic
  // matter. Bed stabilization responds more slowly than instantaneous light.
  function feedback(state, dt, irradiance, current, vegetation) {
    const {silt, cover} = state;
    const bedLight = 0.38 * irradiance * exp(-3.4 * silt);
    const support = vegetation * bedLight ** 4 / (bedLight ** 4 + 0.136 ** 4);
    const lift = 0.11 * current ** 2 / (1 + 40 * cover ** 3);
    const fall = 0.038 + 0.052 * cover;
    state.cover += (support - cover) * -Math.expm1(-dt / 5);
    state.silt += (lift / (lift + fall) - silt) * -Math.expm1(-dt * (lift + fall));
  }

  class Climate {
    constructor() {
      this.year = 0;
      this.silt = 0.04;
      this.cover = 0.82;
      this.dayLength = 14;
      this.warmth = 0;
      this.light = 1;
      this.mix = 1;
      this.season = "Steady";
      this.history = [];
    }

    force(world, dt) {
      if (world.seasonal) this.year += dt / world.yearSeconds;
      const phase = this.year % 1;
      this.season = world.seasonal ? seasons[floor(phase * 4)] : "Steady";
      const wave = world.seasonal ? sin(2 * PI * (phase - 0.125)) : 0;
      this.warmth = wave;
      this.dayLength = clamp(world.photoperiod + wave * 4, 0, 24);
      this.mix = world.seasonal ? 1 + 0.35 * cos(4 * PI * (phase - 0.125)) : 1;
      this.light = world.light * (1 + 0.22 * wave);
      const day = world.seasonal ? this.year * 8 : world.time / world.daySeconds;
      const distance = Math.abs(day - Math.round(day));
      const daylight = this.dayLength / 24;
      const duty = world.seasonal ? this.dayLength / 14 : 1;
      world.sun = this.light * (!world.cycle ? duty : daylight === 1 ? 1 :
        daylight === 0 || distance >= daylight / 2 ? 0 : cos(PI * distance / daylight));
    }

    forcing(world) {
      let live = 0, original = 0;
      for (const plant of world.plants) {
        if (plant.s.name !== "Hornwort" && plant.s.name !== "Vallisneria") continue;
        live += plant.points.length * plant.vitality;
        original += plant.original;
      }
      const average = world.seasonal || world.cycle ? this.dayLength / 14 : 1;
      return [this.light * average, world.current * this.mix, min(1, live / max(1, original * 0.62))];
    }

    bed(world, dt) {
      feedback(this, dt, ...this.forcing(world));
    }

    pulse(lift) {
      this.silt = lift ? 0.97 : 0.008;
    }

    // These traces are counterfactuals for the two-variable subsystem only.
    // Hold the measured plant support and forcing fixed in both branches.
    compare(world) {
      const clear = {silt: 0.008, cover: this.cover};
      const cloudy = {silt: 0.97, cover: this.cover};
      const traces = [];
      const inputs = this.forcing(world);
      for (let step = 0; step <= 600; step++) {
        if (step % 5 === 0) traces.push({time: step / 5, clear: clear.silt, cloudy: cloudy.silt});
        for (const scenario of [clear, cloudy]) {
          feedback(scenario, 0.2, ...inputs);
        }
      }
      return traces;
    }

    sample(world) {
      let diatoms = 0, greens = 0;
      for (const c of world.cells) {
        if (c.s.diatom) diatoms += c.body + c.energy;
        else if (c.s.green) greens += c.body + c.energy + c.broodC;
      }
      this.history.push({time: world.time, diatoms, greens, cover: this.cover, silt: this.silt, season: this.season});
      if (this.history.length > 721) this.history.shift();
    }
  }

  return {Climate, feedback, seasons};
})();

if (typeof module !== "undefined") module.exports = Succession;
