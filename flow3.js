"use strict";

// Staggered velocities: each wet voxel owns its low x, y and z faces.
// Dry bed voxels and a one-cell ghost layer impose zero normal velocity.
const Flow3 = (() => {
  const chamber = typeof module === "undefined" ? Chamber : require("./chamber.js");
  const {W, H, D, bed} = chamber;
  const {sin, cos, floor, min, max, PI} = Math;
  const nx = 64, ny = 36, nz = 20, Y = nx + 2, Z = Y * (ny + 2), count = Z * (nz + 2);
  const dx = W / nx, dz = D / nz, ratio = dx / dz, rr = ratio * ratio, passes = 32;
  const index = (x, y, z) => x + Y * y + Z * z;
  const field = () => new Float32Array(4 * count);
  const nodes = [], base = field(), weight = new Float32Array(count);
  for (let z = 1; z <= nz; z++) for (let y = 1; y <= ny; y++) for (let x = 1; x <= nx; x++) {
    if ((y - 0.5) * dx >= bed((x - 0.5) * dx, (z - 0.5) * dz)) continue;
    const i = index(x, y, z), j = 4 * i;
    nodes.push(i);
    base[j] = 18 * sin(2 * PI * (x - 1) / nx) * cos(PI * (y - 0.5) / ny);
    base[j + 1] = -18 * sin(PI * (y - 1) / ny) *
      (2 * H / W * cos(2 * PI * (x - 0.5) / nx) + 0.45 * H / D * cos(PI * (z - 0.5) / nz));
    base[j + 2] = 8.1 * sin(PI * (z - 1) / nz) * cos(PI * (y - 0.5) / ny);
    base[j + 3] = 1;
  }
  const wet = i => base[4 * i + 3];
  for (const i of nodes) weight[i] = 1 / (wet(i - 1) + wet(i + 1) + wet(i - Y) + wet(i + Y) +
    rr * (wet(i - Z) + wet(i + Z)));

  function forcing(tank) {
    const drive = field(), rolls = tank.rolls;
    const row = new Float32Array(2 * Y * (ny + 2));
    for (let y = 1; y <= ny; y++) for (let x = 1; x <= nx; x++) {
      const j = 2 * (x + y * Y), k = floor((x - 1) / 8), f = (x - 1) / 8 - k;
      const a = rolls[k], b = rolls[k + 1] || 0;
      row[j] = (a + f * (b - a)) * 400 * PI / H * cos(PI * (y - 0.5) / ny);
      row[j + 1] = (a - b) * sin(PI * (y - 1) / ny);
    }
    for (const i of nodes) {
      const j = 4 * i, k = 2 * (i % Z);
      drive[j] = base[j] * tank.current + row[k];
      drive[j + 1] = base[j + 1] * tank.current + row[k + 1];
      drive[j + 2] = base[j + 2] * tank.current;
      drive[j + 3] = 1;
    }
    function deposit(p, a, b, c, force, offset) {
      const x = 1 + floor((p.x + a * offset) / dx), y = 1 + floor((p.y + b * offset) / dx);
      const z = 1 + floor((p.z + c * offset) / dz);
      if (x < 1 || y < 1 || z < 1 || x > nx || y > ny || z > nz) return;
      const j = 4 * index(x, y, z);
      drive[j] += a * force; drive[j + 1] += b * force; drive[j + 2] += c * force;
    }
    for (const p of tank.cells) {
      if (p.dead || p.dormant || p.r < 10 || p.molt) continue;
      const a = cos(p.a) * cos(p.pitch), b = sin(p.a) * cos(p.pitch), c = sin(p.pitch);
      const force = min(160, p.r * 0.6) * (p.kind === 9 ? max(0, sin(p.beat)) : 1);
      const offset = max(26, p.r * 0.6);
      deposit(p, a, b, c, force, offset);
      deposit(p, a, b, c, -force, -offset);
    }
    for (const p of tank.bubbles) deposit(p, 0, -1, 0, 180 * Math.sqrt(p.gas), 0);
    return drive;
  }

  const divergence = (v, j) => v[j + 4] - v[j] + v[j + 4 * Y + 1] - v[j + 1] +
    ratio * (v[j + 4 * Z + 2] - v[j + 2]);
  function residual(v) {
    let ss = 0;
    for (const i of nodes) ss += divergence(v, 4 * i) ** 2;
    return Math.sqrt(ss / nodes.length) / dx;
  }

  // Damped, viscous predictor followed by a Neumann pressure projection.
  // Pressure is scaled by the timestep and x spacing. No inertial term.
  function solve(old, drive, iterations = passes) {
    const v = field(), rhs = new Float32Array(count);
    let p = new Float32Array(count), q = new Float32Array(count);
    for (const i of nodes) {
      for (let k = 0; k < 3; k++) {
        if (!wet(i - (k === 0 ? 1 : k === 1 ? Y : Z))) continue;
        const j = i * 4 + k;
        v[j] = 0.35 * old[j] + 0.35 * drive[j] + 0.05 * (old[j - 4] + old[j + 4] +
          old[j - 4 * Y] + old[j + 4 * Y] + old[j - 4 * Z] + old[j + 4 * Z]);
      }
    }
    for (const i of nodes) rhs[i] = divergence(v, 4 * i);
    for (let n = 0; n < iterations; n++) {
      for (const i of nodes) {
        const target = (p[i - 1] + p[i + 1] + p[i - Y] + p[i + Y] +
          rr * (p[i - Z] + p[i + Z]) - rhs[i]) * weight[i];
        q[i] = 0.2 * p[i] + 0.8 * target;
      }
      [p, q] = [q, p];
    }
    for (const i of nodes) {
      const j = 4 * i;
      if (wet(i - 1)) v[j] -= p[i] - p[i - 1];
      if (wet(i - Y)) v[j + 1] -= p[i] - p[i - Y];
      if (wet(i - Z)) v[j + 2] -= ratio * (p[i] - p[i - Z]);
    }
    return v;
  }

  function interpolate(v, x, y, z, k) {
    const X = floor(x), A = floor(y), B = floor(z);
    const i = 4 * index(X, A, B) + k, u = x - X, f = y - A, g = z - B;
    const blend = j => (v[j] * (1 - u) + v[j + 4] * u) * (1 - f) +
      (v[j + 4 * Y] * (1 - u) + v[j + 4 * Y + 4] * u) * f;
    return blend(i) * (1 - g) + blend(i + 4 * Z) * g;
  }
  function sample(v, p, out) {
    const x = min(nx - 1e-6, max(0, p.x / dx)) + 0.5;
    const y = min(ny - 1e-6, max(0, p.y / dx)) + 0.5;
    const z = min(nz - 1e-6, max(0, p.z / dz)) + 0.5;
    out.u = interpolate(v, x + 0.5, y, z, 0);
    out.v = interpolate(v, x, y + 0.5, z, 1);
    out.w = interpolate(v, x, y, z + 0.5, 2);
    return out;
  }

  const shader = `
const Y = ${Y}u; const Z = ${Z}u; const N = ${count}u;
const r = f32(${ratio});
@group(0) @binding(0) var<storage, read> old: array<vec4f>;
@group(0) @binding(1) var<storage, read> drive: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> v: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> p: array<f32>;
@group(0) @binding(4) var<storage, read_write> q: array<f32>;
@group(0) @binding(5) var<storage, read_write> result: array<vec4f>;
fn mask(i:u32) -> vec3f { return vec3f(drive[i-1u].w,drive[i-Y].w,drive[i-Z].w); }
@compute @workgroup_size(128) fn predict(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if (i>=N || drive[i].w==0.0) { return; }
  let around=old[i-1u]+old[i+1u]+old[i-Y]+old[i+Y]+old[i-Z]+old[i+Z];
  let w=0.35*old[i]+0.35*drive[i]+0.05*around;
  let n=mask(i)+vec3f(drive[i+1u].w,drive[i+Y].w,drive[i+Z].w);
  v[i]=vec4f(w.xyz*mask(i), 1.0/(n.x+n.y+r*r*n.z));
  p[i]=0.0;
}
@compute @workgroup_size(128) fn pressure(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if (i>=N || drive[i].w==0.0) { return; }
  let d=v[i+1u].x-v[i].x+v[i+Y].y-v[i].y+r*(v[i+Z].z-v[i].z);
  let h=p[i-1u]+p[i+1u]+p[i-Y]+p[i+Y]+r*r*(p[i-Z]+p[i+Z]);
  q[i]=0.2*p[i]+0.8*(h-d)*v[i].w;
}
@compute @workgroup_size(128) fn project(@builtin(global_invocation_id) id:vec3u) {
  let i=id.x;
  if (i>=N || drive[i].w==0.0) { return; }
  let grad=vec3f(p[i]-p[i-1u],p[i]-p[i-Y],r*(p[i]-p[i-Z]));
  result[i]=vec4f((v[i].xyz-grad)*mask(i),0.0);
}`;

  async function accelerate() {
    const device = await GridGPU.device();
    try {
      const {STORAGE, COPY_SRC, COPY_DST, MAP_READ} = GPUBufferUsage;
      const size = base.byteLength;
      const buffer = (usage, bytes = size) => device.createBuffer({size: bytes, usage});
      const old = buffer(STORAGE | COPY_DST), force = buffer(STORAGE | COPY_DST), v = buffer(STORAGE);
      const p = buffer(STORAGE, 4 * count), q = buffer(STORAGE, 4 * count);
      const output = buffer(STORAGE | COPY_SRC), read = buffer(MAP_READ | COPY_DST);
      const module = device.createShaderModule({code: shader});
      const bindings = device.createBindGroupLayout({entries: [0, 1, 2, 3, 4, 5].map(binding => ({
        binding, visibility: GPUShaderStage.COMPUTE, buffer: {type: binding < 2 ? "read-only-storage" : "storage"}
      }))});
      const layout = device.createPipelineLayout({bindGroupLayouts: [bindings]});
      const [predict, pressure, project] = await Promise.all(["predict", "pressure", "project"].map(entryPoint =>
        device.createComputePipelineAsync({layout, compute: {module, entryPoint}})));
      const groups = [[p, q], [q, p]].map(pair => device.createBindGroup({layout: bindings,
        entries: [old, force, v, ...pair, output].map((buffer, binding) => ({binding, resource: {buffer}}))}));
      let lost = false;
      device.lost.then(() => { lost = true; });
      device.onuncapturederror = () => { lost = true; };
      return {device, async solve(previous, drive) {
        if (lost) throw Error("3D GPU unavailable");
        device.queue.writeBuffer(old, 0, previous);
        device.queue.writeBuffer(force, 0, drive);
        const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
        function dispatch(pipeline, k) {
          pass.setPipeline(pipeline); pass.setBindGroup(0, groups[k % 2]);
          pass.dispatchWorkgroups(Math.ceil(count / 128));
        }
        dispatch(predict, 0);
        for (let j = 0; j < passes; j++) dispatch(pressure, j);
        dispatch(project, passes);
        pass.end();
        encoder.copyBufferToBuffer(output, 0, read, 0, size);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const next = new Float32Array(read.getMappedRange().slice(0));
        read.unmap();
        if (lost || !Number.isFinite(next[4 * nodes[0]])) throw Error("3D GPU failed");
        return next;
      }};
    } catch (error) {
      device.destroy();
      throw error;
    }
  }
  return {field, forcing, solve, accelerate, sample, residual, nodes, wet, Y, Z, nx, ny, nz};
})();

if (typeof module !== "undefined") module.exports = Flow3;
