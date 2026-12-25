"use strict";

// Classic scripts keep double-click launch working. The worker builds its own
// water grid, never a second population or a second random-number stream.
if (typeof document === "undefined") {
  importScripts("multiscale.js", "limnology.js", "physiology.js", "community.js", "microcosm.js",
    "freshwater.js", "rotifers.js", "trophic.js", "pollution.js", "lifeCycles.js",
    "succession.js", "watershed.js", "strategies.js", "encounters.js", "pond.js", "gridGPU.js");
}

const PondEngine = (() => {
  const workerURL = typeof document === "undefined" ? null : document.currentScript.src;
  const dt = 6 * Pond.STEP;
  const mobile = [...Limnology.pools, "cue", "alarm"];
  const chemistry = [...mobile, "pom", "eps", "biofilm", "mud", "pollutant", "dye", "shadow", ...GridGPU.optical];
  const buffers = job => Object.values(job.grid).map(a => a.buffer);

  // Predict just the forcing for the next water tick. Nothing visible is
  // advanced until the whole result is committed at that tick's boundary.
  function snapshot(world, grid = {}, lead = 1) {
    const w = world.water, tick = world.tick + lead;
    const next = Object.create(world);
    next.climate = Object.create(world.climate);
    for (let j = 1; j <= lead; j++) {
      next.time = (world.tick + j) * Pond.STEP;
      next.climate.force(next, Pond.STEP);
    }
    if (tick % 6 === 0) next.climate.bed(next, dt);
    const {mix, silt, warmth} = next.climate;
    const env = {
      time: next.time, waterTemperature: next.waterTemperature, sun: next.sun,
      rate: Limnology.core.q10(world.q10, next.waterTemperature, 21),
      climate: {mix, silt, warmth}, current: world.current, basin: {drift: world.basin.drift},
      seasonal: world.seasonal, closed: world.closed, aeration: world.aeration, richness: world.richness,
      pollution: {mudAdded: world.pollution.mudAdded}, stirrer: world.stirrer && {...world.stirrer}
    };
    for (const key of ["fx", "fy", "canopy", "u", "v"]) {
      grid[key] ??= new Float32Array(w.open.length);
      if (key !== "u" && key !== "v") grid[key].set(w[key]);
    }
    if (tick % 6 === 0) {
      for (const key of chemistry) {
        grid[key] ??= new Float64Array(w.open.length);
        if ((!GridGPU.optical.includes(key) || key === "ph") && key !== "shadow") grid[key].set(w[key]);
      }
      w.collectShadow(world, grid.shadow);
    }
    const solutes = [...mobile];
    for (const key of ["pollutant", "dye"]) if (w.solutes.includes(w[key])) solutes.push(key);
    return {tick, grid, env, solutes, n2Gas: w.n2Gas, fluxes: []};
  }

  class Solver {
    constructor() {
      this.water = new Pond.Water();
    }

    async accelerate() {
      const gpu = this.device = await GridGPU.device();
      gpu.lost.then(() => { if (this.device === gpu) this.failed = true; });
      gpu.onuncapturederror = () => { if (this.device === gpu) this.failed = true; };
      this.compute = new GridGPU.Compute(gpu, this.water);
      await this.compute.init(this.water);
    }

    async solve(job) {
      const {water: w, compute} = this;
      const {grid, tick, env, solutes} = job;
      const chemical = tick % 6 === 0;
      if (this.failed) throw Error("WebGPU device lost");
      w.fx.set(grid.fx); w.fy.set(grid.fy); w.canopy.set(grid.canopy);
      w.stirForce(env.stirrer, env.time);
      if (chemical) {
        for (const key of chemistry) w[key] = grid[key];
        w.n2Gas = job.n2Gas;
      }
      if (compute) await compute.flow(w, env, chemical ? dt : 0);
      else w.solve(env);
      grid.u.set(w.u); grid.v.set(w.v);
      if (chemical) {
        job.gpuTransport = !!compute && compute.acceptTransport(w, dt);
        const fields = solutes.filter(key => !job.gpuTransport || !GridGPU.tracers.includes(key));
        w.transportFields(env, dt, fields.map(key => w[key]));
        if (compute) await compute.optics(w, env);
        else w.equilibrate(env, true);
        const budget = {boundary: (...flux) => job.fluxes.push(flux)};
        w.exchange({...env, budget}, dt);
        w.react(env, dt);
        job.n2Gas = w.n2Gas;
      }
      if (this.failed) throw Error("WebGPU device lost");
      return job;
    }
  }

  if (!workerURL) {
    const solver = new Solver();
    self.onmessage = async ({data}) => {
      if (data.init) {
        let reason = "";
        if (data.gpu) {
          try { await solver.accelerate(); }
          catch (error) {
            solver.device?.destroy();
            solver.device = null;
            solver.failed = false;
            solver.compute = null;
            reason = error.message;
          }
        }
        self.postMessage({ready: true, gpu: !!solver.compute, adapter: solver.device?.label, reason});
        return;
      }
      try {
        await solver.solve(data);
        self.postMessage(data, buffers(data));
      } catch (error) {
        self.postMessage({error: error.message});
      }
    };
    return;
  }

  class Engine {
    constructor(world, changed, mode = "auto") {
      this.world = world;
      this.changed = changed;
      this.epoch = 0;
      this.configure(mode);
    }

    invalidate() {
      this.result = null;
      this.revision++;
    }

    configure(mode) {
      const epoch = ++this.epoch;
      this.worker?.terminate();
      this.local?.device?.destroy();
      clearTimeout(this.timer);
      this.result = this.worker = this.local = this.target = null;
      this.mode = mode;
      this.adapter = "";
      this.reason = "";
      this.ready = this.gpu = this.pending = false;
      this.completed = this.gpuTransport = this.localSteps = this.revision = 0;
      this.sections = new Set();
      this.elapsed = 0;
      this.pool = [];
      if (mode === "cpu") return;
      const fail = message => {
        if (this.epoch !== epoch) return;
        const retry = this.gpu && this.worker;
        this.configure(retry ? "worker" : "cpu");
        this.reason = message;
        this.changed();
      };
      const receive = data => {
        if (this.epoch !== epoch) return;
        clearTimeout(this.timer);
        if (data.error) { fail(data.error); return; }
        if (data.ready) {
          this.ready = true;
          this.gpu = data.gpu;
          this.adapter = data.adapter || "";
          if (data.reason) this.reason = data.reason;
          this.changed();
        } else {
          this.pending = false;
          if (!this.gpu || !this.world.volume) this.pool[Number(data.tick % 6 === 0)] = data.grid;
          if (data.revision === this.revision && data.tick === this.target.tick + 1 && data.section === this.target.section) {
            this.result = data;
            this.elapsed = performance.now() - this.started;
          }
        }
      };
      this.fail = fail;
      this.receive = receive;
      this.timer = setTimeout(() => fail("Water engine startup timed out"), 10000);
      // Chromium blocks file: worker scripts. Use the identical asynchronous
      // GPU kernels locally when possible, or the synchronous reference path.
      if (location.protocol !== "file:" && typeof Worker === "function") {
        try {
          const worker = this.worker = new Worker(workerURL);
          worker.onmessage = e => receive(e.data);
          worker.onerror = () => fail("Water worker unavailable");
          worker.onmessageerror = () => fail("Invalid worker message");
          worker.postMessage({init: true, gpu: mode === "auto"});
          return;
        } catch {
          this.worker?.terminate();
          this.worker = null;
        }
      }
      if (mode !== "auto" || !navigator.gpu) { fail("Worker unavailable"); return; }
      const local = this.local = new Solver();
      local.accelerate().then(() => {
        if (epoch !== this.epoch) local.device.destroy();
        else receive({ready: true, gpu: true, adapter: local.device.label});
      }).catch(error => fail(error.message));
    }

    prepare(lead = 1, target = this.world) {
      if (!this.ready || this.pending || this.result || (target.tick + lead) % 2 !== 0) return;
      const slot = Number((target.tick + lead) % 6 === 0);
      this.started = performance.now();
      this.target = target;
      const job = snapshot(target, this.pool[slot], lead);
      job.section = target.section;
      this.pool[slot] = undefined;
      job.revision = this.revision;
      this.pending = true;
      this.sentRevision = job.revision;
      this.sentTick = job.tick;
      const fail = this.fail;
      this.timer = setTimeout(() => fail("Water update timed out"), 3000);
      if (this.worker) {
        try { this.worker.postMessage(job, buffers(job)); }
        catch (error) { fail(error.message); }
      } else {
        this.local.solve(job).then(this.receive).catch(error => fail(error.message));
      }
    }

    // The next section is independent until the even-tick volume exchange.
    // Overlap its readback with this section's agents using one GPU device.
    stepSection(layers, index) {
      const w = layers[index];
      if (w.tick % 2 === 0) {
        w.step();
        if (index === layers.length - 1) this.prepare(1, layers[0]);
        return true;
      }
      if (this.pending) return false;
      const job = this.result;
      this.result = null;
      if (!job || job.section !== index || job.tick !== w.tick + 1) {
        this.prepare(1, w);
        return false;
      }
      if (index + 1 < layers.length) this.prepare(1, layers[index + 1]);
      w.step(job);
      // Only now can this section's arrays be transferred to another job.
      this.pool[Number(job.tick % 6 === 0)] = job.grid;
      this.completed++;
      this.sections.add(index);
      if (job.gpuTransport) this.gpuTransport++;
      return true;
    }

    step() {
      // One request in flight. A user edit supersedes it; never overwrite
      // newly added material, discard a stir or advance a paused aquarium.
      if (this.pending && (this.sentRevision === this.revision || this.sentTick <= this.world.tick)) return false;
      const result = this.result;
      this.result = null;
      // Swimmer and feeding forces are deposited on even ticks. Overlap a
      // flow-only solve with the intervening odd tick, unless a contraction
      // changes the forces. Chemical ticks must see the latest cell fluxes.
      const early = this.worker && this.ready && this.world.tick % 2 === 0 && this.world.tick % 6 !== 4;
      const forces = this.world.water.forceVersion;
      if (early) this.prepare(2);
      this.world.step(result);
      if (early && forces !== this.world.water.forceVersion) this.invalidate();
      if (result) {
        this.completed++;
        this.sections.add(0);
        if (result.gpuTransport) this.gpuTransport++;
      } else if (this.world.tick % 2 === 0) this.localSteps++;
      this.prepare();
      return true;
    }
  }
  return {Engine, snapshot, Solver};
})();
