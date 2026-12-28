"use strict";

const Habitat = (() => {
  const {W, H, TAU, DX, NX, NY, ground, clamp, random, flora} = Pond;
  const {radial, paint, line, oval} = Specimens;
  const {sin, cos, PI, floor, abs} = Math;
  const fields = {
    Oxygen: ["o", 0, 1, "#da6147", "#47f4fc"],
    Light: ["light", 0, 1, "#152343", "#ffef94"],
    pH: ["ph", 6.3, 9, "#e99855", "#8eafff"],
    DIC: ["dic", 0.9, 2.4, "#243c64", "#d4ee95"],
    "Free CO2": ["co2", 0, 0.16, "#0e374a", "#f9a877"],
    Ammonium: ["ammonium", 0, 0.23, "#182b54", "#ff89a8"],
    "Free NH3": ["nh3", 0, 0.006, "#123355", "#ed7693"],
    Nitrite: ["nitrite", 0, 0.055, "#162c52", "#ffd05b"],
    Nitrate: ["n", 0, 0.7, "#b15147", "#b1ee58"],
    Phosphate: ["phosphate", 0, 0.09, "#143856", "#96eca0"],
    "DOM": ["carbon", 0, 0.34, "#182952", "#f8cb65"],
    "POM": ["pom", 0, 0.53, "#172747", "#ffb463"],
    Sulfide: ["sulfide", 0, 0.055, "#14253c", "#f3dd53"],
    "Biofilm": ["biofilm", 0, 0.14, "#162443", "#65e6b0"],
    "Grazer cues": ["cue", 0, 0.055, "#102846", "#ffb278"],
    "Hunter cues": ["alarm", 0, 0.05, "#082738", "#ff976d"],
    Turbidity: ["turbidity", 0, 0.22, "#0a2940", "#f2bc74"],
    Pollutant: ["pollutant", 0, 0.18, "#102838", "#ff695f"],
    Microplastics: ["plastics", 0, 3, "#071624", "#ff88cc"],
    Dye: ["dye", 0, 0.002, "#0a2844", "#ffe650"],
    "EPS": ["eps", 0, 0.045, "#142c54", "#96f060"]
  };

  function layer(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    return canvas.getContext("2d");
  }

  function haze() {
    const g = layer(W / 3, H / 3), rand = random(212);
    const image = g.createImageData(W / 3, H / 3);
    const grid = Float32Array.from({length: 512 * 256}, () => rand() - 0.5);
    function noise(x, y) {
      const i = (floor(x) & 511) + (floor(y) & 255) * 512;
      x -= floor(x); y -= floor(y);
      x *= x * (3 - 2 * x); y *= y * (3 - 2 * y);
      return (grid[i] * (1 - x) + grid[i + 1] * x) * (1 - y) +
        (grid[i + 512] * (1 - x) + grid[i + 513] * x) * y;
    }
    for (let j = 0; j < H / 3; j++) {
      for (let i = 0; i < W / 3; i++) {
        const k = (i + W / 3 * j) * 4, d = j / (H / 3);
        const fog = noise(i / 97, j / 65) + 0.48 * noise(i / 42, j / 35) +
          0.24 * noise(i / 17, j / 13) + 0.11 * noise(i / 4, j / 4);
        const u = (i + j * 0.36 + fog * 4) / 25;
        const beam = noise(u, j / 290) + 0.48 * noise(u * 2.5, j / 346) + 0.15 * noise(u * 9, 2);
        const f = Math.max(0, (1.41 - d * 1.33) * (0.85 + 0.46 * fog + beam * 0.43));
        image.data[k] = 3 + 5 * f + 3 * fog;
        image.data[k + 1] = 13 + 49 * f + 6 * fog;
        image.data[k + 2] = 23 + 46 * f + 7 * fog;
        image.data[k + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
    g.scale(1 / 3, 1 / 3);
    const tint = g.createLinearGradient(0, 0, W, 0);
    for (const [j, r] of Watershed.reaches.entries()) {
      tint.addColorStop((j + 0.5) / Watershed.reaches.length, r.color + (j === 4 ? "24" : "0e"));
    }
    g.fillStyle = tint;
    g.fillRect(0, 0, W, H);
    const colors = ["#70ffce", "#a5fc94", "#51d9e5", "#eddf94"];
    for (let i = 0; i < 6400; i++) {
      const x = rand() * W, y = rand() * H, r = 2 + 54 * rand() ** 6;
      const col = colors[i % 4];
      paint(g, oval(x, y, r), radial(g, x, y, r, [[0, col + "23"], [0.62, col + "10"], [1, col + "00"]]));
    }
    return g.canvas;
  }

  function sediment() {
    const g = layer(W, 1280), rand = random(736);
    g.translate(0, -880);
    const p = new Path2D();
    p.moveTo(0, H);
    for (let x = 0; x <= W; x += 2) p.lineTo(x, ground(x));
    p.lineTo(W, H); p.closePath();
    paint(g, p, "#081618", "#50734d80", 8);
    for (let i = 0; i < 30600; i++) {
      const x = rand() * W, depth = rand() ** 1.75 * 224;
      const y = ground(x) + depth;
      const size = 2.2 + 24 * rand() ** 3;
      const hue = 49 + floor(rand() * 113), l = 7 + floor(19 * rand() + 8 * Math.max(0, 1 - depth / 34));
      const a = x > 10000 ? `hsl(${185 + rand() * 30},24%,${l + 9}%)` :
        x > 8000 ? `hsl(${30 + rand() * 30},45%,${l}%)` : `hsl(${hue},32%,${l}%)`;
      const stone = oval(x, y, size, size * (0.42 + rand() * 0.41), rand() * PI);
      paint(g, stone, radial(g, x - size * 0.18, y - size * 0.68, size * 1.29, [
        [0, a], [0.63, "#142c27"], [1, "#041115"]
      ]), "#7faa6a2b", 0.64);
    }
    for (let j = 0; j < 920; j++) {
      const xx = rand() * W, yy = ground(xx) + rand() * 22 - 9;
      const tint = 52 + rand() * 102;
      for (let k = 0; k < 38; k++) {
        const x = xx + rand() * 66 - 33, y = yy + rand() * 23 - 8;
        const h = 7 + rand() ** 1.6 * (18 + 18 * sin(xx / 68));
        const dx = (rand() - 0.5) * 17;
        g.strokeStyle = `hsla(${tint + rand() * 25},50%,${26 + rand() * 44}%,${rand() * 0.51})`;
        g.lineWidth = 0.6 + rand() * 1.7;
        g.beginPath(); g.moveTo(x, y);
        g.quadraticCurveTo(x - 6, y - h * 0.6, x + dx, y - h);
        g.stroke();
        paint(g, oval(x + dx, y - h, 1.8 * rand()), "#d3e78056");
      }
    }
    for (let i = 0; i < 104000; i++) {
      const x = rand() * W, d = rand() ** 2 * 160;
      g.fillStyle = i % 2 ? "#dbda8960" : "#0413179c";
      g.fillRect(x, ground(x) + d - 15, rand() * 2.9, rand() * 2.2);
    }
    g.save(); g.clip(p);
    for (let x = 0; x < W; x += 2) {
      const y = ground(x);
      const grad = g.createLinearGradient(0, y, 0, y + 172);
      grad.addColorStop(0, "#020d1200"); grad.addColorStop(0.6, "#020c12bc"); grad.addColorStop(1, "#020b10fb");
      g.fillStyle = grad; g.fillRect(x, y, 2, H - y);
    }
    g.restore();
    return g.canvas;
  }

  function blade(g, x, y, dx, dy, width, color, edge) {
    const p = new Path2D();
    p.moveTo(x, y);
    p.quadraticCurveTo(x + dx * 0.31 - width, y + dy * 0.67, x + dx, y + dy);
    p.quadraticCurveTo(x + dx * 0.65 + width, y + dy * 0.51, x, y);
    paint(g, p, color, edge, 0.8);
  }

  function drawPlant(g, plant, w, time, zoom) {
    const {s, points, phase, vitality} = plant;
    const floating = s === flora.Duckweed, spiral = s === flora.Spirogyra;
    g.save();
    g.globalAlpha = 0.36 + vitality * 0.58;
    if (floating) {
      for (let i = -2; i <= 2; i++) {
        const x = plant.x + i * 61;
        paint(g, oval(x, 27, 63, 21, sin(i + phase) * 0.25),
          radial(g, x, 13, 62, [[0,"#a7de60"], [1,"#2f6946"]]), "#badd7c", 1.8);
        for (let j = -3; j <= 3; j++) line(g, x - 33, 28, x + 31, 28 + j * 4, "#bee9827c");
      }
    }
    let prev = points[0];
    for (let i = 1; i < points.length; i++) {
      const p = points[i], u = i / points.length;
      const dx = (clamp(w.u[p.i], -31, 31) * 0.27 + 8 * sin(phase + u * 2.3 + time * 0.77)) * u;
      const x = p.x + dx, y = p.y;
      if (s === flora.Vallisneria) {
        const breadth = 15 * Math.min(1, 9 * (1 - u) + 0.14) * (0.75 + 0.22 * sin(u * 12 + phase));
        line(g, prev.x, prev.y, x, y, "#265942", breadth + 2);
        line(g, prev.x, prev.y, x, y, "#77ad5cad", breadth);
        line(g, prev.x, prev.y, x, y, "#d4f383a6", 1.1);
        if (zoom > 0.7) {
          for (const d of [-0.32, 0.32]) line(g, prev.x + breadth * d, prev.y, x + breadth * d, y, "#caff8f61", 0.9);
        }
      } else if (spiral) {
        line(g, prev.x, prev.y, x, y, "#4f8c4a99", 7.5);
        line(g, prev.x, prev.y, x, y, "#93b05caa", 5);
        g.beginPath(); g.moveTo(prev.x, prev.y);
        g.bezierCurveTo(prev.x + 9, prev.y - 7, x - 9, y + 6, x, y);
        g.strokeStyle = "#ddff75"; g.lineWidth = 1.3; g.stroke();
        line(g, x - 3, y, x + 3, y, "#def090b5");
      } else if (floating) {
        for (let j = -2; j <= 2; j++) {
          const d = j * 13;
          line(g, prev.x + d, prev.y, x + d, y, "#96c37290", j === 0 ? 4 : 1.2);
          if (i % 3 === 0) line(g, x + d, y, x + d + 9 * sin(i + j), y + 28, "#a7c08a7f", 0.95);
        }
      } else {
        line(g, prev.x, prev.y, x, y, "#265743", 6);
        line(g, prev.x - 1, prev.y, x - 1, y, "#8fbb718d", 1.5);
        if (i % 2 === 0 || i === points.length - 1) {
          for (let k = -3; k <= 3; k++) {
            const a = k * 0.42 + 0.14 * sin(i * 19 + phase + time * 0.8);
            const len = (39 + 21 * sin(i * 29 + k * 3 + phase)) * (1.25 - u * 0.45);
            const bx = sin(a) * len, by = -cos(a) * len;
            const hue = 103 + 34 * sin(k + i + phase);
            const light = 19 + 9 * u + 7 * cos(i + k * 8 + phase);
            blade(g, x, y, bx, by, 3.2, `hsl(${hue},41%,${light}%)`, "#b5de6d77");
            if (zoom > 0.39) {
              for (const side of [-1, 1]) {
                blade(g, x + bx * 0.51, y + by * 0.51, bx * 0.63 + side * 10, by * 0.76,
                  1.4, `hsla(${hue},48%,${light + 9}%,.88)`, "#b1d76061");
              }
            }
          }
        }
      }
      prev = {x, y};
    }
    g.restore();
  }

  function litter(g, leaf) {
    const ratio = leaf.mass / leaf.initial;
    const rand = random(182 + leaf.id);
    g.save();
    g.translate(leaf.x, leaf.y);
    g.rotate(leaf.a);
    g.scale(0.72 + 0.28 * ratio, 0.5 + 0.5 * ratio);
    const blade = new Path2D("M-102,0 C-53,-42 -14,-38 34,-18 L33,-23 Q80,-14 104,2 Q52,6 27,23 L19,17 Q-5,43 -57,27 L-53,21 Q-85,18 -102,0Z");
    paint(g, blade, radial(g, -27, -15, 123, [[0, "#c48a4cda"], [1, "#533115d9"]]), "#edb76c9e", 1.7);
    line(g, -125, 1, 95, 1, "#ffce849e", 2.3);
    for (let j = -4; j < 4; j++) {
      const x = j * 20;
      for (const sign of [-1, 1]) line(g, x, 1, x + 17, sign * (24 - 0.16 * abs(x)), "#ffcc848a", 1.2);
    }
    g.clip(blade);
    const branching = random(leaf.id * 431);
    for (let j = 0; j < Math.min(24, 190 * leaf.fungus); j++) {
      let x = branching() * 142 - 71, y = 0;
      for (let n = 0; n < 7; n++) {
        const next = x + 10 * (branching() - 0.4), b = y + (j % 2 ? 4 : -4);
        line(g, x, y, next, b, "#fceecfae", 0.8);
        if (n % 2) line(g, next, b, next - 7, b + 3, "#fceecf9d", 0.56);
        x = next; y = b;
      }
    }
    for (let j = 0; j < 32 * (1 - ratio); j++) {
      paint(g, oval(rand() * 180 - 90, rand() * 60 - 30, 2 + 10 * rand(), 6 * rand()), "#131e1dc4", "#efd3996a", 0.8);
    }
    for (let j = 0; j < 150 * leaf.film; j++) {
      paint(g, oval(188 * rand() - 94, 69 * rand() - 34, 3.1, 1.3, rand() * PI), "#dded90", "#7c975e", 0.6);
    }
    g.restore();
  }

  class View {
    constructor(canvas) {
      this.canvas = canvas;
      this.g = canvas.getContext("2d", {alpha: false});
      this.home();
      this.labels = true; this.layer = "Natural"; this.quality = "auto";
      this.field = layer(NX, NY);
      this.image = this.field.createImageData(NX, NY);
      this.back = haze();
      this.bed = sediment();
      const rand = random(531);
      this.dust = Array.from({length: 20600}, () => {
        const x = rand() * W;
        return {x, y: rand() * ground(x), r: 0.34 + rand() ** 3 * 1.83, phase: rand() * TAU};
      });
      this.resize();
    }

    home() {
      this.cx = window.innerWidth < 690 ? 3100 : 3000;
      this.cy = 1540;
      this.mag = 1;
    }

    resize() {
      this.width = window.innerWidth; this.height = window.innerHeight;
      // Preserve model coordinates; limit framebuffer pixel work only. A retina
      // phone otherwise draws four times as many pixels even with a tiny view.
      const native = Math.min(2, window.devicePixelRatio || 1);
      const balanced = Math.min(native, this.width < 690 ? 1.35 : 2, Math.sqrt(3200000 / (this.width * this.height)));
      this.dpr = this.quality === "high" ? native : this.quality === "low" ? Math.min(1, balanced) : balanced;
      this.canvas.width = this.width * this.dpr;
      this.canvas.height = this.height * this.dpr;
      this.base = Math.max(this.width / 1720, this.height / (this.width < 690 ? 982 : 831));
      this.constrain();
    }

    constrain() {
      this.mag = clamp(this.mag, Math.max(this.width / W, this.height / H) / this.base, 32);
      this.z = this.mag * this.base;
      const rx = this.width / (2 * this.z), ry = this.height / (2 * this.z);
      this.cx = clamp(this.cx, rx, W - rx);
      this.cy = clamp(this.cy, ry, H - ry);
      this.x0 = this.cx - rx; this.x1 = this.cx + rx;
      this.y0 = this.cy - ry; this.y1 = this.cy + ry;
    }

    world(x, y) { return {x: this.x0 + x / this.z, y: this.y0 + y / this.z}; }
    screen(x, y) { return {x: (x - this.x0) * this.z, y: (y - this.y0) * this.z}; }
    visible(p, m) { return p.x >= this.x0 - m && p.x <= this.x1 + m && p.y >= this.y0 - m && p.y <= this.y1 + m; }

    overview(canvas, world) {
      const g = canvas.getContext("2d");
      g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      g.drawImage(this.back, 0, 0, W, H);
      g.drawImage(this.bed, 0, 880);
      for (const plant of world.plants) {
        const end = plant.points[plant.points.length - 1];
        line(g, plant.x, plant.y, end.x, end.y, plant.s.color + "8b", 16);
      }
      for (const l of world.basin.leaves) paint(g, oval(l.x, l.y, 105, 30, l.a), "#e79f5e");
      for (const c of world.individuals()) {
        paint(g, oval(c.x, c.y, clamp(c.r * 0.44, 8, 25)), c.s.color);
      }
      const bear = world.tardigrade;
      paint(g, oval(bear.x, bear.y, 62, 35, bear.a), "#ffd392", "#fff3ce", 10);
      g.lineWidth = 23;
      g.strokeStyle = "#e3ffbb";
      g.fillStyle = "#d6ffb21a";
      g.fillRect(this.x0, this.y0, this.x1 - this.x0, this.y1 - this.y0);
      g.strokeRect(this.x0, this.y0, this.x1 - this.x0, this.y1 - this.y0);
    }

    static get fields() { return fields; }

    overlay(w) {
      const g = this.g;
      if (this.layer === "Flow") {
        const gap = Math.max(23, 43 / this.z);
        const v = {};
        g.beginPath();
        for (let y = Math.ceil(this.y0 / gap) * gap; y < this.y1; y += gap) {
          for (let x = Math.ceil(this.x0 / gap) * gap; x < this.x1; x += gap) {
            if (ground(x) <= y) continue;
            w.flow(x, y, v);
            const d = Math.hypot(v.u, v.v);
            if (d < 0.21) continue;
            const len = Math.min(0.72, 0.1 + d * 0.029) * gap;
            const dx = v.u / d * len, dy = v.v / d * len;
            g.moveTo(x, y); g.lineTo(x + dx, y + dy);
            g.lineTo(x + 0.72 * dx - 0.17 * dy, y + 0.72 * dy + 0.17 * dx);
            g.moveTo(x + dx, y + dy);
            g.lineTo(x + 0.72 * dx + 0.17 * dy, y + 0.72 * dy - 0.17 * dx);
          }
        }
        g.strokeStyle = "#a3fff0b8"; g.lineWidth = 1.3 / this.z; g.stroke();
      } else if (fields[this.layer]) {
        const [key, lo, hi, from, to] = fields[this.layer];
        const rgb = hex => hex.slice(1).match(/../g).map(s => parseInt(s, 16));
        const start = rgb(from), end = rgb(to), data = this.image.data, values = w[key];
        for (const i of w.transport.nodes) {
          const v = clamp((values[i] - lo) / (hi - lo), 0, 1);
          for (let k = 0; k < 3; k++) data[i * 4 + k] = start[k] + v * (end[k] - start[k]);
          data[i * 4 + 3] = w.sediment[i] ? 187 : 134;
        }
        this.field.putImageData(this.image, 0, 0);
        g.drawImage(this.field.canvas, 0, 0, NX * DX, NY * DX);
      }
    }

    feedingLinks(world) {
      const g = this.g;
      g.save();
      for (const c of [...world.individuals(), world.tardigrade]) {
        const prey = c.mate || c.carrier || c.chase;
        if (!prey || prey.dead || c.gut > 0 || c.cyst || c.dispersal || c.fear || c.ext < 0.8 || !this.visible(c, 240)) continue;
        const dx = prey.x - c.x, dy = prey.y - c.y, d = Math.hypot(dx, dy);
        if (d < 1) continue;
        const contact = c.mate || c.carrier || c.held || c.caught || c.wrap > 0;
        const tint = c.mate ? "#96ffe4" : c.carrier ? "#ffac99" : contact ? "#ffe99a" : prey.s.bacterium ? "#95fbd0" : prey.id ? "#ff987b" : "#ffda70";
        const x = c.x + dx * 0.55, y = c.y + dy * 0.55;
        const ux = 7 * dx / (d * this.z), uy = 7 * dy / (d * this.z);
        g.setLineDash(contact ? [] : [4 / this.z, 5 / this.z]);
        g.lineDashOffset = -world.time * 13 / this.z;
        line(g, c.x, c.y, prey.x, prey.y, tint, (contact ? 3 : 1.5) / this.z);
        g.setLineDash([]);
        line(g, x, y, x - ux + 0.55 * uy, y - uy - 0.55 * ux, tint, 1.6 / this.z);
        line(g, x, y, x - ux - 0.55 * uy, y - uy + 0.55 * ux, tint, 1.6 / this.z);
        paint(g, oval(prey.x, prey.y, (prey.r || 13) + 4 / this.z), null, tint, 1.3 / this.z);
      }
      g.restore();
    }

    draw(world, selected, hover, pointer, mode) {
      const {g, width, height, dpr, z, x0, y0} = this;
      const {time: t, water: w} = world;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.save(); g.scale(z, z); g.translate(-x0, -y0);
      g.drawImage(this.back, 0, 0, W, H);
      g.lineJoin = "round"; g.lineCap = "round";
      if (this.y0 < 100) {
        g.fillStyle = "#83ffe06b"; g.fillRect(0, 0, W, 25);
        for (let i = 0; i < 7; i++) {
          g.beginPath();
          for (let x = x0; x < this.x1 + 8; x += 7) g.lineTo(x, 24 + 4 * sin(0.043 * x + t + i * 0.3) + i);
          g.strokeStyle = "#c9ffef73"; g.stroke();
        }
      }
      const batched = this.particles?.draw(world);
      if (!batched) {
        const paths = [new Path2D(), new Path2D(), new Path2D()];
        for (const p of this.dust) {
          if (!this.visible(p, 28)) continue;
          const x = p.x + 10 * sin(p.phase + t * 0.39), y = p.y + 9 * cos(p.phase * 2 + t * 0.31);
          const path = paths[p.phase < 2 ? 0 : p.phase > 5 ? 1 : 2];
          path.moveTo(x + p.r, y); path.arc(x, y, p.r, 0, TAU);
        }
        ["#ccffc74e", "#ffe69c62", "#95eff666"].forEach((color, i) => { g.fillStyle = color; g.fill(paths[i]); });
      }
      for (const plant of world.plants) {
        if (plant.x > this.x0 - 300 && plant.x < this.x1 + 300) {
          drawPlant(g, plant, w, t, z);
          if (z > 0.9) for (const pt of plant.points) if (this.visible(pt, 15)) Specimens.surface(g, w, pt);
        }
      }
      if (this.y1 > 880) g.drawImage(this.bed, 0, 880);
      if (this.y1 > 820) Specimens.mat(g, world, this.x0, this.x1, z);
      for (const l of world.basin.leaves) if (this.visible(l, 135)) litter(g, l);
      if (this.layer === "Natural" && world.climate.silt > 0.07) {
        g.fillStyle = `rgba(147,117,64,${world.climate.silt * 0.4})`;
        g.fillRect(0, 0, W, H);
      }
      if (this.layer === "Natural" && world.pollution.stats.suspended > 0.001) {
        const pixels = this.image.data;
        pixels.fill(0);
        for (const i of w.wet) {
          if (w.mud[i] < 0.001) continue;
          const j = i * 4;
          pixels[j] = 189; pixels[j + 1] = 151; pixels[j + 2] = 92;
          pixels[j + 3] = 175 * (1 - Math.exp(-1.3 * w.mud[i]));
        }
        this.field.putImageData(this.image, 0, 0);
        g.drawImage(this.field.canvas, 0, 0, W, H);
      }
      if (world.sun < 0.85) {
        g.fillStyle = `rgba(1,8,32,${(0.85 - world.sun) * 0.69})`;
        g.fillRect(0, 0, W, H);
      }
      this.overlay(w);
      if (batched) {
        g.save();
        g.resetTransform();
        g.drawImage(this.particles.canvas, 0, 0);
        g.restore();
      }
      for (const p of world.food) {
        if (!this.visible(p, 42)) continue;
        if (p.points) {
          if (!batched || p.r * z > 6.5) Specimens.cohort(g, p, t, z);
          continue;
        }
        if (batched) continue;
        const a = p.a, d = p.r;
        const x = cos(a) * d, y = sin(a) * d;
        line(g, p.x - x, p.y - y, p.x + x, p.y + y, p.s.color + "bd", d);
      }
      const visible = [];
      for (const c of [...world.individuals(), world.tardigrade]) {
        if (!this.visible(c, c.s.anchor ? 380 : c.r * (c.s.neck ? 5 : 2.5))) {
          if (c.eggs?.some(e => this.visible(e, 21))) Specimens.draw(g, c, t, z);
          continue;
        }
        visible.push(c);
        if (!c.carrier) Specimens.draw(g, c, t, z);
      }
      for (const c of visible) if (c.carrier) Specimens.draw(g, c, t, z);
      for (const p of world.pollution.particles) {
        if (this.visible(p.host || p, 140)) Specimens.plastic(g, p, z, this.layer === "Microplastics");
      }
      if (this.layer === "Food web") this.feedingLinks(world);
      for (const r of world.ripples) {
        const f = (t - r.t) / 0.85;
        g.globalAlpha = (1 - f) ** 2 * 0.85;
        paint(g, oval(r.x, r.y, r.radius * (0.16 + 0.84 * f)), null, r.color, 1.5 / z);
        g.globalAlpha = 1;
      }
      if (pointer && mode !== "inspect") {
        const pt = this.world(pointer.x, pointer.y);
        paint(g, oval(pt.x, pt.y, mode === "stir" ? 96 : mode === "feed" ? 65 : 33), "#dcffc014", "#e3ffb680", 1 / z);
      }
      g.restore();
      const shade = g.createLinearGradient(0, 0, 0, height);
      shade.addColorStop(0, "#010c13ac"); shade.addColorStop(0.19, "#020d1100");
      shade.addColorStop(0.75, "#020d1100"); shade.addColorStop(1, "#010a10dc");
      g.fillStyle = shade; g.fillRect(0, 0, width, height);
      this.annotate(visible, selected, hover);
    }

    annotate(visible, selected, hover) {
      const {g, width, height, z} = this;
      const used = [], seen = new Set();
      const mobile = width < 690;
      const labels = [selected, hover];
      if (this.labels && z > 0.29) {
        labels.push(...visible.filter(c => c.r > 39 && (c.featured || c.r * z > 43)));
      }
      g.font = `italic ${mobile ? 14 : 16}px Georgia, serif`;
      g.textBaseline = "middle";
      for (const c of labels) {
        if (!c || c.dead || seen.has(c.s.name)) continue;
        const active = c === selected || c === hover;
        if (!active && used.length >= (mobile ? 3 : 5)) continue;
        const center = c.plant ? c.points[floor(c.points.length / 2)] : c;
        const pt = this.screen(center.x, center.y), r = c.plant ? 28 : c.r * z;
        if (pt.x < 0 || pt.x > width || pt.y < 0 || pt.y > height) continue;
        if (active) {
          g.setLineDash([4, 6]);
          paint(g, oval(pt.x, pt.y, r * 1.17 + 9), null, "#daffaabd", 1.4);
          g.setLineDash([]);
        }
        const string = c.s.name, len = g.measureText(string).width;
        const left = pt.x > width * 0.74 || (c.s.name === "Paramecium" && !mobile);
        const side = left ? -1 : 1;
        const off = Math.max(r * (c.s.rays ? 1.46 : 0.69), 13);
        const x = pt.x + side * off, y = pt.y - off;
        const end = x + side * 24, top = y - 26, tx = end + side * 15;
        const l = left ? tx - len : tx;
        if (l < 9 || l + len > width - 9 || top < 91 || top > height - 99) continue;
        if (!active && (used.some(b => abs(b.top - top) < 45 && l < b.l + b.len + 54 && l + len + 54 > b.l) ||
          visible.some(o => o !== c && Math.hypot((o.x - center.x) * z + pt.x - l - len / 2, (o.y - center.y) * z + pt.y - top) < o.r * z * 0.83 + 23))) continue;
        seen.add(string); used.push({top, l, len});
        g.strokeStyle = "#e1f2e482"; g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(end, top); g.lineTo(tx - side * 6, top); g.stroke();
        paint(g, oval(x, y, 2.25), c.s.color);
        g.shadowColor = "#010b10"; g.shadowBlur = 5;
        g.fillStyle = active ? "#efffc9" : "#ebf6ed";
        g.fillText(string, l, top - 1);
        g.shadowBlur = 0;
      }
    }
  }
  return View;
})();
