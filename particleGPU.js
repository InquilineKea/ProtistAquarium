"use strict";

// One instanced draw for suspended specks and low-magnification food.
// Detailed specimens, plastics and selection stay in the original canvas.
const ParticleGPU = (() => {
  const shader = `
struct Camera {
  origin: vec2f, size: vec2f, scale: f32, time: f32, opacity: f32, dust: f32
}
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) offset: vec2f,
  @location(1) color: vec4f,
  @location(2) shape: vec2f
}
@group(0) @binding(0) var<uniform> camera: Camera;
@vertex fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) index: u32,
                  @location(0) position: vec4f, @location(1) color: vec4f) -> Vertex {
  var xy = position.xy;
  var angle = position.w;
  var radius = position.z * camera.scale;
  var extent = radius;
  var alpha = color.w;
  if (f32(index) < camera.dust) {
    xy += vec2f(10.0*sin(camera.time*0.39+angle),9.0*cos(camera.time*0.3+angle));
    angle = 0.0;
    extent = 0.0;
    alpha *= camera.opacity;
  } else if (position.z < 0.0) {
    radius = -radius * 0.4;
    extent = radius * 1.5;
  } else {
    radius *= 0.5;
  }
  let center = (xy-camera.origin)*camera.scale;
  let side = vec2f(f32(corner & 1u), f32(corner >> 1u))*2.0-1.0;
  let offset = side*(vec2f(extent,0.0)+radius+0.6);
  let axis = vec2f(cos(angle), sin(angle));
  let pixel = center+axis*offset.x+vec2f(-axis.y,axis.x)*offset.y;
  let clip = (pixel/camera.size*2.0-1.0)*vec2f(1.0,-1.0);
  return Vertex(vec4f(clip,0.0,1.0),offset,vec4f(color.rgb,alpha),vec2f(extent,radius));
}
@fragment fn fragment(v: Vertex) -> @location(0) vec4f {
  let delta = vec2f(max(abs(v.offset.x)-v.shape.x,0.0), v.offset.y);
  let coverage = clamp(v.shape.y+0.5-length(delta),0.0,1.0)*min(1.0,2.0*v.shape.y);
  let alpha = v.color.w*coverage;
  return vec4f(v.color.rgb*alpha,alpha);
}`;

  class Layer {
    constructor(view, foodLimit = Watershed.limits.food) {
      this.view = view;
      this.foodLimit = foodLimit;
      this.frames = 0;
      this.colors = new Map();
    }

    async start() {
      const gpu = await GridGPU.device();
      if (this.closed) { gpu.destroy(); return; }
      this.device = gpu;
      gpu.lost.then(() => this.stop());
      gpu.onuncapturederror = () => this.stop();
      const format = navigator.gpu.getPreferredCanvasFormat();
      const buffer = (size, usage) => gpu.createBuffer({size, usage: usage | GPUBufferUsage.COPY_DST});
      this.canvas = document.createElement("canvas");
      this.context = this.canvas.getContext("webgpu");
      this.context.configure({device: gpu, format, alphaMode: "premultiplied"});
      const module = gpu.createShaderModule({code: shader});
      const blend = {srcFactor: "one", dstFactor: "one-minus-src-alpha"};
      this.pipeline = await gpu.createRenderPipelineAsync({
        layout: "auto", primitive: {topology: "triangle-strip"},
        vertex: {module, entryPoint: "vertex", buffers: [{arrayStride: 32, stepMode: "instance",
          attributes: [0, 1].map(shaderLocation => ({shaderLocation, offset: 16 * shaderLocation, format: "float32x4"}))}]},
        fragment: {module, entryPoint: "fragment", targets: [{format, blend: {color: blend, alpha: blend}}]}
      });
      if (this.closed) return;
      this.camera = buffer(32, GPUBufferUsage.UNIFORM);
      this.bindings = gpu.createBindGroup({layout: this.pipeline.getBindGroupLayout(0),
        entries: [{binding: 0, resource: {buffer: this.camera}}]});
      const dust = this.view.dust;
      const data = new Float32Array(dust.length * 8);
      dust.forEach((p, i) => {
        data.set([p.x, p.y, p.r, p.phase], 8 * i);
        data.set(p.phase < 2 ? [0.8, 1, 0.78, 0.31] : p.phase > 5 ? [1, 0.88, 0.65, 0.38] :
          [0.58, 0.94, 1, 0.4], 8 * i + 4);
      });
      this.food = new Float32Array(this.foodLimit * 16 * 8);
      this.instances = buffer(data.byteLength + this.food.byteLength, GPUBufferUsage.VERTEX);
      gpu.queue.writeBuffer(this.instances, 0, data);
      this.ready = true;
    }

    stop() {
      if (this.closed) return;
      this.closed = true;
      this.ready = false;
      this.context?.unconfigure();
      this.device?.destroy();
    }

    draw(world) {
      if (!this.ready) return false;
      const {view, canvas, food, device} = this;
      const {width, height} = view.canvas;
      if (!width || !height || Math.max(width, height) > device.limits.maxTextureDimension2D) return false;
      try {
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width; canvas.height = height;
        }
        const dust = view.dust.length;
        let count = 0;
        const point = {};
        for (const p of world.food) {
          if ((p.points && p.r * view.z > 6.5) || !view.visible(p, 42)) continue;
          if (!this.colors.has(p.s)) {
            this.colors.set(p.s, p.s.color.slice(1).match(/../g).map(s => parseInt(s, 16) / 255));
          }
          const rgb = this.colors.get(p.s);
          const n = p.points ? world.micro.count : 1;
          for (let k = 0; k < n; k++) {
            if (p.points && !(p.live & (1 << k))) continue;
            const q = p.points ? Microcosm.position(p, k, Pond.ground, point) : p;
            const j = count++ * 8;
            food[j] = q.x; food[j + 1] = q.y; food[j + 2] = p.points ? -p.r : p.r; food[j + 3] = q.a;
            food[j + 4] = rgb[0]; food[j + 5] = rgb[1]; food[j + 6] = rgb[2];
            food[j + 7] = p.r > 3 ? 0.48 : 0.8;
          }
        }
        const opacity = (view.layer === "Natural" ? 1 : 0.45) * Math.min(1, 0.31 + world.sun * 0.81);
        device.queue.writeBuffer(this.camera, 0, new Float32Array([
          view.x0, view.y0, width, height, view.z * view.dpr, world.time, opacity, dust
        ]));
        if (count) device.queue.writeBuffer(this.instances, dust * 32, food, 0, count * 8);
        const cmd = device.createCommandEncoder();
        const pass = cmd.beginRenderPass({colorAttachments: [{view: this.context.getCurrentTexture().createView(),
          clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store"}]});
        pass.setPipeline(this.pipeline);
        pass.setBindGroup(0, this.bindings);
        pass.setVertexBuffer(0, this.instances);
        pass.draw(4, dust + count);
        pass.end();
        device.queue.submit([cmd.finish()]);
        this.frames++;
        return true;
      } catch {
        this.stop();
        return false;
      }
    }
  }
  return Layer;
})();
