"use strict";

// Only non-inventory fields cross the f32 boundary. The worker transports
// conserved species in f64 with the same face fluxes and sweeps as Node.
const GridGPU = (() => {
  const tracers = ["o", "sulfide", "cue", "alarm"];
  const optical = ["light", "turbidity", "ph", "co2", "nh3"];

  function kernels(nx, ny) {
    return `
const X = ${nx}u;
const N = ${nx * ny}u;
const P = 8u * N;
struct Node {
  wet: f32, weight: f32, mobility: f32, pad: f32,
  base: vec2f, jet: vec2f
}
@group(0) @binding(0) var<storage, read> geom: array<Node>;
@group(0) @binding(1) var<storage, read> src: array<f32>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@group(0) @binding(3) var<storage, read_write> scratch: array<f32>;

// Screened viscous solve from rest. The fifth sweep ends in out.
fn relax(i: u32, phase: u32) {
  if (i >= N) { return; }
  let mu = src[P];
  let mobility = geom[i].wet / (1.0 + 4.0 * mu + 3.6 * src[2u*N+i]);
  for (var axis = 0u; axis < 2u; axis++) {
    let j = i + axis*N;
    var value = 0.0;
    if (mobility > 0.0 && geom[i-select(1u, X, axis==1u)].wet > 0.0) {
      var sum = 0.0;
      if (phase == 1u) { sum = out[j-1u]+out[j+1u]+out[j-X]+out[j+X]; }
      if (phase == 2u) { sum = scratch[j-1u]+scratch[j+1u]+scratch[j-X]+scratch[j+X]; }
      value = mobility * (src[j]+mu*sum);
    }
    if (phase == 1u) { scratch[j] = value; } else { out[j] = value; }
  }
}
@compute @workgroup_size(128) fn start(@builtin(global_invocation_id) id: vec3u) { relax(id.x,0u); }
@compute @workgroup_size(128) fn forward(@builtin(global_invocation_id) id: vec3u) { relax(id.x,1u); }
@compute @workgroup_size(128) fn backward(@builtin(global_invocation_id) id: vec3u) { relax(id.x,2u); }

// Each staggered face has exactly one owner per checkerboard half-sweep.
fn project(k: u32, color: u32, damping: f32) {
  let i = 2u*k + (((2u*k)/X + color) & 1u);
  if (i >= N || geom[i].wet == 0.0) { return; }
  let p = damping * geom[i].weight * (out[i+1u]-out[i]+out[N+i+X]-out[N+i]);
  out[i] += p*geom[i-1u].wet;
  out[i+1u] -= p*geom[i+1u].wet;
  out[N+i] += p*geom[i-X].wet;
  out[N+i+X] -= p*geom[i+X].wet;
}
@compute @workgroup_size(128) fn red(@builtin(global_invocation_id) id: vec3u) { project(id.x,0u,1.0); }
@compute @workgroup_size(128) fn black(@builtin(global_invocation_id) id: vec3u) { project(id.x,1u,1.0); }
@compute @workgroup_size(128) fn finishRed(@builtin(global_invocation_id) id: vec3u) { project(id.x,0u,1.0/1.72); }
@compute @workgroup_size(128) fn finishBlack(@builtin(global_invocation_id) id: vec3u) { project(id.x,1u,1.0/1.72); }
@compute @workgroup_size(128) fn current(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= N) { return; }
  let velocity = src[P+1u]*(geom[i].base + src[P+2u]*geom[i].jet);
  out[i] += velocity.x;
  out[N+i] += velocity.y;
}

// Gather the same upwind flux on either side of each face. A strong-flow
// tick requiring multiple CFL substeps is handled by the worker instead.
fn flux(a: u32, b: u32, speed: f32) -> f32 {
  return speed * select(src[b], src[a], speed > 0.0);
}
@compute @workgroup_size(128) fn advect(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= N) { return; }
  let q = (3u+id.y)*N+i;
  let j = (2u+id.y)*N+i;
  if (geom[i].mobility == 0.0) { out[j] = 0.0; return; }
  let x = flux(q-1u,q,out[i])-flux(q,q+1u,out[i+1u]);
  let y = flux(q-X,q,out[N+i])-flux(q,q+X,out[N+i+X]);
  let value = max(0.0,src[q] + src[P+3u]*(x+y));
  scratch[j] = value;
  out[j] = value;
}

// Split backward Euler. At lambda=.056 the Jacobi contraction factor is
// at most .101, so ten parallel iterations per axis reach f32 precision.
fn diffuse(i: u32, j: u32, stride: u32, odd: bool) {
  let m = geom[i].mobility;
  if (m == 0.0) { return; }
  let l = geom[i-stride].mobility;
  let r = geom[i+stride].mobility;
  let a = src[P+4u] * 2.0*m*l/(m+l);
  let b = src[P+4u] * 2.0*m*r/(m+r);
  let rhs = scratch[j];
  if (odd) {
    scratch[j+4u*N] = (rhs+a*out[j-stride]+b*out[j+stride])/(1.0+a+b);
  } else {
    out[j] = (rhs+a*scratch[j+4u*N-stride]+b*scratch[j+4u*N+stride])/(1.0+a+b);
  }
}
${[1, nx].map((stride, axis) => [true, false].map(odd => `
@compute @workgroup_size(128) fn sweep${axis}${Number(odd)}(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < N) { diffuse(id.x,(2u+id.y)*N+id.x,${stride}u,${odd}); }
}`).join("")).join("")}
@compute @workgroup_size(128) fn transverse(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= N) { return; }
  let j = (2u+id.y)*N+id.x;
  scratch[j] = out[j];
}

// One workgroup per vertical column. Prefix sums of optical depth include
// biomass, suspended material, foliage and the sediment cap.
var<workgroup> depth: array<f32,128>;
@compute @workgroup_size(128)
fn light(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) y: u32) {
  let i = group.x + X*y;
  let valid = i < N && geom[i].mobility > 0.0;
  var haze = 0.0;
  var d = 0.0;
  if (valid) {
    haze = src[P] + 0.15*src[i] + src[N+i] + 0.17*src[2u*N+i];
    d = src[P+1u] + haze + 0.073*src[3u*N+i] + 0.12*src[4u*N+i];
  }
  depth[y] = d;
  for (var s = 1u; s < 128u; s *= 2u) {
    workgroupBarrier();
    if (y >= s) { d += depth[y-s]; }
    workgroupBarrier();
    depth[y] = d;
  }
  if (!valid) {
    if (i < N) { for (var k=0u; k<5u; k++) { out[k*N+i] = 0.0; } }
    return;
  }
  out[i] = src[P+2u]*exp(-d);
  out[N+i] = haze;
  let dic = src[5u*N+i];
  let alk = src[6u*N+i];
  let k1 = src[P+3u];
  let k2 = src[P+4u];
  let kw = src[P+5u];
  var lo = 2.0;
  var hi = 13.0;
  for (var n=0; n<20; n++) {
    let ph = (lo+hi)*0.5;
    let h = exp(-2.302585093*ph);
    let base = dic*(k1*h+2.0*k1*k2)/(h*h+k1*h+k1*k2)+1000.0*(kw/h-h);
    if (base > alk) { hi = ph; } else { lo = ph; }
  }
  let ph = (lo+hi)*0.5;
  let h = exp(-2.302585093*ph);
  out[2u*N+i] = ph;
  out[3u*N+i] = dic*h*h/(h*h+k1*h+k1*k2);
  out[4u*N+i] = src[7u*N+i]/(1.0+src[P+6u]*h);
}`;
  }

  async function device() {
    let adapter = await navigator.gpu?.requestAdapter({powerPreference: "high-performance"});
    if (!adapter || adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter) {
      adapter = await navigator.gpu?.requestAdapter();
    }
    if (!adapter || adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter) {
      throw Error("No hardware WebGPU adapter");
    }
    const info = adapter.info || {};
    const label = info.description || [info.vendor, info.architecture].filter(Boolean).join(" ") || "Hardware GPU";
    return adapter.requestDevice({label});
  }

  class Compute {
    constructor(gpu, w) {
      this.gpu = gpu;
      const n = this.n = w.nx * w.ny;
      if (w.nx % 2 || w.ny > 128) throw Error("Unsupported grid dimensions");
      const data = new Float32Array(8 * n);
      for (let i = 0; i < n; i++) {
        data[i * 8 + 2] = w.transport.mobility[i];
        if (!w.open[i]) continue;
        data[i * 8] = 1;
        data[i * 8 + 1] = w.weight[i];
        data[i * 8 + 4] = w.psi[i + w.nx] - w.psi[i];
        data[i * 8 + 5] = w.psi[i] - w.psi[i + 1];
        data[i * 8 + 6] = w.jetU[i];
        data[i * 8 + 7] = w.jetV[i];
      }
      this.input = new Float32Array(8 * n + 8);
      this.transported = Object.fromEntries(tracers.map(key => [key, new Float32Array(n)]));
      const {STORAGE, COPY_SRC, COPY_DST, MAP_READ} = GPUBufferUsage;
      const buffer = (size, usage) => gpu.createBuffer({size, usage});
      const geom = buffer(data.byteLength, STORAGE | COPY_DST);
      gpu.queue.writeBuffer(geom, 0, data);
      this.src = buffer(this.input.byteLength, STORAGE | COPY_DST);
      this.out = buffer(6 * n * 4, STORAGE | COPY_SRC);
      this.read = buffer(6 * n * 4, MAP_READ | COPY_DST);
      const scratch = buffer(10 * n * 4, STORAGE);
      this.layout = gpu.createBindGroupLayout({entries: [0, 1, 2, 3].map(binding => ({
        binding, visibility: GPUShaderStage.COMPUTE, buffer: {type: binding < 2 ? "read-only-storage" : "storage"}
      }))});
      this.bindings = gpu.createBindGroup({layout: this.layout,
        entries: [geom, this.src, this.out, scratch].map((buffer, binding) => ({binding, resource: {buffer}}))});
      this.pipelines = {};
    }

    async init(w) {
      const {gpu} = this;
      const module = gpu.createShaderModule({code: kernels(w.nx, w.ny)});
      const layout = gpu.createPipelineLayout({bindGroupLayouts: [this.layout]});
      const stages = ["start", "forward", "backward", "red", "black", "finishRed", "finishBlack", "current", "advect",
        "sweep01", "sweep00", "transverse", "sweep11", "sweep10", "light"];
      await Promise.all(stages.map(async entryPoint => {
        this.pipelines[entryPoint] = await gpu.createComputePipelineAsync({layout, compute: {module, entryPoint}});
      }));
    }

    async run(w, inputs, params, outputs, encode) {
      const {gpu, n, input} = this;
      inputs.forEach((key, i) => input.set(w[key], i * n));
      gpu.queue.writeBuffer(this.src, 0, input, 0, inputs.length * n);
      gpu.queue.writeBuffer(this.src, 8 * n * 4, new Float32Array(params));
      const cmd = gpu.createCommandEncoder(), pass = cmd.beginComputePass();
      pass.setBindGroup(0, this.bindings);
      encode((name, groups = Math.ceil(n / 128), rows = 1) => {
        pass.setPipeline(this.pipelines[name]);
        pass.dispatchWorkgroups(groups, rows);
      });
      pass.end();
      const bytes = outputs.length * n * 4;
      cmd.copyBufferToBuffer(this.out, 0, this.read, 0, bytes);
      gpu.queue.submit([cmd.finish()]);
      await this.read.mapAsync(GPUMapMode.READ, 0, bytes);
      try {
        const vals = new Float32Array(this.read.getMappedRange(0, bytes));
        for (let i = 0; i < vals.length; i++) if (!Number.isFinite(vals[i])) throw Error("Invalid GPU result");
        outputs.forEach((key, j) => (this.transported[key] || w[key]).set(vals.subarray(n * j, n * (j + 1))));
      } finally {
        this.read.unmap();
      }
    }

    acceptTransport(w, dt) {
      const {u, v, nx, dx} = w;
      const limit = 0.86 * dx / dt;
      for (const i of w.wet) {
        const out = Math.max(0, -u[i]) + Math.max(0, -v[i]) + Math.max(0, u[i + 1]) + Math.max(0, v[i + nx]);
        if (out > limit) return false;
      }
      for (const key of tracers) w[key].set(this.transported[key]);
      return true;
    }

    flow(w, env, dt) {
      const chemical = dt > 0;
      const input = ["fx", "fy", "canopy"], output = ["u", "v"];
      if (chemical) { input.push(...tracers); output.push(...tracers); }
      const params = [0.32 * 1.024 ** (21 - env.waterTemperature), env.current * env.climate.mix,
        env.basin.drift, dt / w.dx, 0.28 * dt];
      return this.run(w, input, params, output, dispatch => {
        dispatch("start");
        for (let i = 0; i < 2; i++) { dispatch("forward"); dispatch("backward"); }
        const half = Math.ceil(this.n / 256);
        for (let i = 0; i < 18; i++) { dispatch("red", half); dispatch("black", half); }
        // Finish without over-relaxation to damp the alternating residual.
        for (let i = 0; i < 2; i++) { dispatch("finishRed", half); dispatch("finishBlack", half); }
        dispatch("current");
        if (!chemical) return;
        const batch = name => dispatch(name, Math.ceil(this.n / 128), tracers.length);
        batch("advect");
        for (const axis of [0, 1]) {
          if (axis) batch("transverse");
          for (let j = 0; j < 5; j++) { batch(`sweep${axis}1`); batch(`sweep${axis}0`); }
        }
      });
    }

    optics(w, env) {
      const t = env.waterTemperature, {k1, k2, kw} = Limnology.equilibriumConstants(t);
      return this.run(w, ["mud", "shadow", "pom", "canopy", "eps", "dic", "alk", "ammonium"],
        [3.4 * env.climate.silt / 72, 0.00052 * w.dx, env.sun, k1, k2, kw, 10 ** (0.09018 + 2729.92 / (273.15 + t))],
        optical, dispatch => dispatch("light", w.nx));
    }
  }

  return {device, Compute, tracers, optical};
})();
